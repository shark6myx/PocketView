using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Win32;
[assembly: AssemblyTitle("随看 · Edge 小窗")]
[assembly: AssemblyCompany("PocketView")]
[assembly: AssemblyProduct("PocketView")]
[assembly: AssemblyVersion("0.4.1.0")]
namespace PocketView {
    static class Program {
        [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
        [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
        public const string Id="ekjiepakccoakbbhmgngpjnfdkjahgjf";
        public const string Origin="chrome-extension://"+Id+"/";
        const string Host="local.pocketview.bridge";
        const string Key=@"Software\Microsoft\Edge\NativeMessagingHosts\"+Host;
        static readonly string Home=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PocketView");
        internal static readonly string Extension=Path.Combine(Home,"extension");
        static readonly string App=Path.Combine(Home,"PocketView.exe");
        static readonly string Manifest=Path.Combine(Home,"host.json");

        [STAThread]
        static void Main(string[] args) {
            if (args.Length!=0) {
                if(args[0]!=Origin) return;
                try { SetProcessDpiAwarenessContext(new IntPtr(-4)); }
                catch(EntryPointNotFoundException) { SetProcessDPIAware(); }
                using(var b=new Bridge()) b.Run();
                return;
            }
            SetProcessDPIAware();
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Setup());
        }
        public static bool Ready() {
            return File.Exists(App) && File.Exists(Manifest) && File.Exists(Path.Combine(Extension,"manifest.json")) && Registered();
        }
        static bool Registered() {
            using(RegistryKey k=Registry.CurrentUser.OpenSubKey(Key))
                return k!=null && String.Equals(k.GetValue("") as string,Manifest,StringComparison.OrdinalIgnoreCase);
        }
        public static void Install() {
            using(RegistryKey k=Registry.CurrentUser.OpenSubKey(Key))
                if(k!=null && !Registered()) throw new IOException("已存在指向其他位置的随看连接，请先检查原安装。");
            Directory.CreateDirectory(Extension);
            if(!String.Equals(Application.ExecutablePath,App,StringComparison.OrdinalIgnoreCase)) File.Copy(Application.ExecutablePath,App,true);
            Assembly asm=Assembly.GetExecutingAssembly();
            foreach (string name in asm.GetManifestResourceNames()) {
                using (Stream src=asm.GetManifestResourceStream(name))
                using (Stream dst=File.Create(Path.Combine(Extension,name))) src.CopyTo(dst);
            }
            var host=new {name=Host,description="PocketView for Microsoft Edge",path=App,type="stdio",allowed_origins=new[]{Origin}};
            File.WriteAllText(Manifest,new JavaScriptSerializer().Serialize(host),new UTF8Encoding(false));
            using(RegistryKey k=Registry.CurrentUser.CreateSubKey(Key)) k.SetValue("",Manifest);
        }
        public static void Remove() {
            if(Registered()) Registry.CurrentUser.DeleteSubKey(Key,false);
            foreach(string name in Assembly.GetExecutingAssembly().GetManifestResourceNames()) File.Delete(Path.Combine(Extension,name));
            File.Delete(Manifest);
            if(!String.Equals(Application.ExecutablePath,App,StringComparison.OrdinalIgnoreCase)) File.Delete(App);
            if(Directory.Exists(Extension) && Directory.GetFileSystemEntries(Extension).Length==0) Directory.Delete(Extension);
            if(Directory.Exists(Home) && Directory.GetFileSystemEntries(Home).Length==0) Directory.Delete(Home);
        }
    }
    sealed class Setup : Form {
        static readonly Color Ink=Color.FromArgb(13,37,48), Mint=Color.FromArgb(85,232,197),
          Slate=Color.FromArgb(79,101,111), Paper=Color.FromArgb(246,249,249);
        readonly float scale;
        Button install,copy,remove;
        Label status;
        public Setup() {
            using(Graphics g=CreateGraphics()) scale=g.DpiX/96f;
            Text="随看  ·  PocketView 0.4.1";
            Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            FormBorderStyle=FormBorderStyle.FixedSingle;
            MaximizeBox=false;
            StartPosition=FormStartPosition.CenterScreen;
            AutoScaleMode=AutoScaleMode.None;
            ClientSize=new Size(U(612),U(510));BackColor=Paper;DoubleBuffered=true;
            AddLabel("01",32,163,35,28,14,Color.FromArgb(17,126,110),true);
            AddLabel("准备本机组件",74,160,250,30,17,Ink,true);
            AddLabel("仅安装到当前用户，自动复制扩展文件夹路径。",74,191,348,24,13,Slate,false);
            install=AddButton("准备并复制路径",428,168,151,42,Ink,Color.White,Prepare);
            AddLabel("02",32,250,35,28,14,Color.FromArgb(17,126,110),true);
            AddLabel("在 Edge 加载扩展",74,247,300,30,17,Ink,true);
            AddLabel("打开「开发人员模式」→「加载解压缩的扩展」。",74,279,360,22,13,Slate,false);
            AddLabel("粘贴刚复制的路径，选择文件夹，再将随看固定到工具栏。",74,302,470,22,13,Slate,false);
            AddButton("打开扩展页",428,254,151,40,Color.FromArgb(215,238,233),Ink,OpenExtensions);
            AddLabel("03",32,361,35,28,14,Color.FromArgb(17,126,110),true);
            AddLabel("点击随看进入小窗，收起后点悬浮球恢复",74,358,485,30,17,Ink,true);
            AddLabel("Alt + Shift + V    切换小窗           Ctrl + Alt + H    收起或展开",74,392,500,25,14,Slate,false);
            status=AddLabel("",30,455,329,35,12,Slate,false);
            copy=AddButton("复制路径",366,456,103,32,Paper,Ink,CopyPath);
            remove=AddButton("移除组件",475,456,103,32,Paper,Slate,Uninstall);
            RefreshStatus();
        }
        int U(int n) {return (int)Math.Round(n*scale);}
        Font Ui(float size,bool bold) {return new Font("Microsoft YaHei UI",size*scale,bold?FontStyle.Bold:FontStyle.Regular,GraphicsUnit.Pixel);}
        Label AddLabel(string text,int x,int y,int w,int h,int size,Color color,bool bold) {
            var label=new Label{Text=text,TextAlign=ContentAlignment.MiddleLeft,Font=Ui(size,bold),
                Bounds=new Rectangle(U(x),U(y),U(w),U(h)),ForeColor=color,BackColor=Color.Transparent};
            Controls.Add(label);return label;
        }
        Button AddButton(string text,int x,int y,int w,int h,Color bg,Color fg,EventHandler callback) {
            var b=new Button{Text=text,Font=Ui(14,true),FlatStyle=FlatStyle.Flat,UseVisualStyleBackColor=false,BackColor=bg,ForeColor=fg,
                Cursor=Cursors.Hand,Bounds=new Rectangle(U(x),U(y),U(w),U(h))};
            b.FlatAppearance.BorderSize=0;
            using(var path=Round(0,0,U(w),U(h),U(9))) b.Region=new Region(path);
            b.Click+=callback;Controls.Add(b);return b;
        }
        static GraphicsPath Round(int x,int y,int w,int h,int r) {
            var p=new GraphicsPath();int d=r*2;
            p.AddArc(x,y,d,d,180,90);p.AddArc(x+w-d,y,d,d,270,90);
            p.AddArc(x+w-d,y+h-d,d,d,0,90);p.AddArc(x,y+h-d,d,d,90,90);p.CloseFigure();return p;
        }
        protected override void OnPaint(PaintEventArgs e) {
            base.OnPaint(e);
            Graphics g=e.Graphics;
            g.SmoothingMode=SmoothingMode.AntiAlias;
            g.ScaleTransform(scale,scale);
            using(var bg=new LinearGradientBrush(new Rectangle(0,0,612,134),Ink,Color.FromArgb(19,73,79),15f))
                g.FillRectangle(bg,0,0,612,134);
            using(var title=new Font("Microsoft YaHei UI",32,FontStyle.Bold,GraphicsUnit.Pixel))
            using(var desc=new Font("Microsoft YaHei UI",14,GraphicsUnit.Pixel))
            using(var sub=new Font("Segoe UI",14,FontStyle.Bold,GraphicsUnit.Pixel))
            using(var mint=new SolidBrush(Mint))
            using(var faint=new SolidBrush(Color.FromArgb(201,227,228)))
            using(var outline=new Pen(Color.FromArgb(100,203,192),2))
            using(var card=Round(387,43,126,72,10))
            using(var phone=Round(481,18,59,102,11))
            using(var ink=new SolidBrush(Ink)) {
                g.DrawString("随看",title,Brushes.White,29,26);
                g.DrawString("POCKETVIEW",sub,mint,117,45);
                g.DrawString("小窗看视频，随手开关弹幕，收起即暂停、静音。",desc,faint,32,83);
                g.DrawPath(outline,card);
                g.FillPolygon(faint,new Point[]{new Point(432,68),new Point(432,90),new Point(449,79)});
                g.FillPath(mint,phone);
                g.FillPolygon(ink,new Point[]{new Point(505,58),new Point(505,80),new Point(521,69)});
                g.FillRectangle(ink,501,109,20,3);
            }
            using(var line=new Pen(Color.FromArgb(222,230,232))) foreach(int y in new[]{234,341,438}) g.DrawLine(line,32,y,580,y);
        }
        void RefreshStatus() {
            bool ok=Program.Ready();
            copy.Enabled=ok;remove.Enabled=ok;
            status.Text=ok?"本机组件已就绪，请在 Edge 中确认扩展已启用。":"首次使用只需配置一次，无需管理员权限。";
            install.Text=ok?"更新并复制路径":"准备并复制路径";
        }
        void Prepare(object sender,EventArgs args) {
            try {
                Program.Install();RefreshStatus();CopyPath(sender,args);
            } catch(Exception e) {MessageBox.Show(this,"请先关闭随看小窗，再重试。\n"+e.Message,Text);}
        }
        void CopyPath(object sender,EventArgs args) {
            try { Clipboard.SetText(Program.Extension);status.Text="路径已复制，请在 Edge 中加载扩展。"; }
            catch { MessageBox.Show(this,Program.Extension,Text); }
        }
        void OpenExtensions(object sender,EventArgs args) {
            try { Process.Start(new ProcessStartInfo("msedge.exe","edge://extensions/"){UseShellExecute=true}); }
            catch {MessageBox.Show(this,"请在 Edge 地址栏输入 edge://extensions/ 。",Text);}
        }
        void Uninstall(object sender,EventArgs args) {
            if(MessageBox.Show(this,"请先在 Edge 中移除随看扩展，并关闭小窗。\n是否移除当前用户的随看组件？",Text,
                MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes) return;
            try {Program.Remove();RefreshStatus();} catch(Exception e) {MessageBox.Show(this,e.Message,Text);}
        }
    }
}
