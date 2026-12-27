using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using System.Collections.Generic;
using System.Collections.Concurrent;
using System.Web.Script.Serialization;

namespace PocketView {
    // 由 Edge 按需启动，只允许操作匹配到的那个窗口。UI 操作在主线程执行。
    sealed partial class Bridge : NativeWindow, IDisposable {
        delegate bool EnumProc(IntPtr hwnd, IntPtr param);
        [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc fn,IntPtr arg);
        [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h,StringBuilder s,int n);
        [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h,StringBuilder s,int n);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
        [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h,int index);
        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int w,int he,uint flags);
        [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h,int id,uint mods,uint key);
        [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr h,int id);
        [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h,int msg,IntPtr w, IntPtr l);
        readonly JavaScriptSerializer json=new JavaScriptSerializer();
        readonly BinaryWriter output=new BinaryWriter(Console.OpenStandardOutput());
        readonly System.Windows.Forms.Timer timer=new System.Windows.Forms.Timer();
        readonly ConcurrentQueue<Dictionary<string,string>> pending=new ConcurrentQueue<Dictionary<string,string>>();
        volatile string match;
        IntPtr target;
        uint pid;
        bool hotkey, ownsPin, minimized;
        int tries;
        const int WM_END=0x8031, WM_BIND=0x8032, WM_PACKET=0x8033, WM_HOTKEY=0x312;
        const uint NoMoveNoSizeNoActivate=0x13;
        public Bridge() {
            CreateHandle(new CreateParams {Parent=new IntPtr(-3), Caption="PocketView bridge"});
            timer.Interval=85;
            timer.Tick+=Tick;
            motion=new FrameClock(Handle);
        }
        public void Run() {
            Thread t = new Thread(Read);
            t.IsBackground=true;
            t.Start();
            Application.Run();
        }
        void Read() {
            IntPtr handle=Handle;
            try {
                using(var input=new BinaryReader(Console.OpenStandardInput())) {
                    while(true) {
                        int len=input.ReadInt32();
                        if (len<1 || len>2048) break;
                        byte[] data=input.ReadBytes(len);
                        if(data.Length!=len) break;
                        var msg=json.Deserialize<Dictionary<string,string>>(Encoding.UTF8.GetString(data));
                        if(match==null) {
                            if(msg["op"]!="bind" || !System.Text.RegularExpressions.Regex.IsMatch(msg["token"],@"\A[0-9a-f]{32}\z")) break;
                            match="PV-"+msg["token"];
                            PostMessage(handle,WM_BIND,IntPtr.Zero,IntPtr.Zero);
                        } else if(pending.Count<128) {
                            pending.Enqueue(msg);
                            PostMessage(handle,WM_PACKET,IntPtr.Zero,IntPtr.Zero);
                        }
                    }
                }
            } catch(Exception) { }
            PostMessage(handle,WM_END,IntPtr.Zero,IntPtr.Zero);
        }
        void Send(object message) {
            try {
                byte[] bytes=Encoding.UTF8.GetBytes(json.Serialize(message));
                output.Write(bytes.Length);
                output.Write(bytes);
                output.Flush();
            } catch(IOException) {Application.ExitThread();}
        }
        bool SameWindow() {
            uint owner;
            return target!=IntPtr.Zero && GetWindowThreadProcessId(target,out owner)!=0 && owner==pid;
        }
        void Bind() {
            IntPtr found=IntPtr.Zero;
            uint owner=0;
            EnumWindows(delegate(IntPtr h, IntPtr arg){
                if(!IsWindowVisible(h)) return true;
                var sb=new StringBuilder(512);
                GetWindowText(h,sb,sb.Capacity);
                if(!sb.ToString().Contains(match)) return true;
                GetClassName(h,sb,sb.Capacity);
                if(!sb.ToString().StartsWith("Chrome_WidgetWin_",StringComparison.Ordinal)) return true;
                uint processId;
                GetWindowThreadProcessId(h,out processId);
                try {
                    using (Process edge=Process.GetProcessById((int)processId)) {
                        if(!String.Equals(edge.ProcessName,"msedge",StringComparison.OrdinalIgnoreCase)) return true;
                    }
                } catch {return true;}
                if(found!=IntPtr.Zero) {found=IntPtr.Zero;return false;}
                found=h; owner=processId;return true;
            },IntPtr.Zero);
            if(found==IntPtr.Zero && ++tries<25) return;
            target=found;pid=owner;
            if(SameWindow()) {
                bool wasTop=(GetWindowLong(target,-20)&8)!=0;
                if(!wasTop) ownsPin=SetWindowPos(target,new IntPtr(-1),0,0,0,0,NoMoveNoSizeNoActivate);
                minimized=IsIconic(target);
                RefreshPhone(false);
                alignTicks=3;
            } else timer.Stop();
            Report();
        }
        void Report() {
            // 只在裁剪区域或 DPI 变化时同步边框参数。尺寸使用实际物理像素。
            int cut=Inset(cropDpi);
            var frame=new {width=crop.Width+2*cut,height=crop.Height+2*cut,top=crop.Top-cut,
                           radius=Unit(48,cropDpi)/2.0,border=cut+RimPixels};
            Send(new {op="status",pin=SameWindow() && (GetWindowLong(target,-20)&8)!=0,
                      hotkey=hotkey,phone=clipped,motion=true,frame=clipped?frame:null});
        }
        void Tick(object sender,EventArgs e) {
            if(target==IntPtr.Zero) {Bind(); return;}
            if(!SameWindow()) {Application.ExitThread();return;}
            bool now=IsIconic(target);
            if(dragMode!=null && (now || (Environment.TickCount-lastDrag>900 && Control.MouseButtons==MouseButtons.None))) {
                dragMode=null;EndSurface();
            }
            if (minimized!=now) {
                minimized=now;
                Send(new {op="minimized",value=now});
                if(!now) { HideBall(); dirty=true; }
            }
            if(!now) {
                RefreshPhone();
                // 等 Edge 完成首次窗口尺寸校正，再按可见区域核对贴边位置。
                if(alignTicks>0 && --alignTicks==0 && !motion.Enabled && !released) Align();
            }
            else if(held) {
                if(ball==null || !ball.Visible) ShowBall();
                else if((GetWindowLong(ball.Handle,-20)&8)==0) ball.Pin();
            }
        }
        protected override void WndProc(ref Message m) {
            switch(m.Msg) {
                case FrameClock.Message:
                    double progress=motion.Take(m.WParam);
                    if(progress>0) Animate(progress);
                    return;
                case WM_BIND:
                    if(match==null) return;
                    hotkey=RegisterHotKey(Handle,1,0x4003,(uint)Keys.H); // MOD_NOREPEAT | CTRL | ALT
                    timer.Start(); Bind(); return;
                case WM_HOTKEY: if(hotkey) Send(new {op="toggle"});return;
                case WM_PACKET:
                    Dictionary<string,string> msg;
                    if(pending.TryDequeue(out msg) && SameWindow()) HandlePacket(msg);
                    return;
                case WM_END: Application.ExitThread();return;
            }
            base.WndProc(ref m);
        }
        public void Dispose() {
            timer.Dispose();
            motion.Dispose();
            ResetPhone();
            if(hotkey) UnregisterHotKey(Handle,1);
            if(ownsPin && SameWindow()) SetWindowPos(target,new IntPtr(-2),0,0,0,0,NoMoveNoSizeNoActivate);
            DestroyHandle();
        }
    }
}
