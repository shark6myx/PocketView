using System;
using System.Collections.Generic;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

namespace PocketView {
    // 小窗始终是原来的 Edge 弹窗。只显示渲染子窗口覆盖的区域，不嵌入其他进程。
    sealed partial class Bridge {
        [StructLayout(LayoutKind.Sequential)]
        struct RECT {
            public int left,top,right,bottom;
            public Rectangle Box {get {return Rectangle.FromLTRB(left,top,right,bottom);}}
        }
        [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h,out RECT r);
        [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h,EnumProc fn,IntPtr arg);
        [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr h);
        [DllImport("user32.dll")] static extern int SetWindowRgn(IntPtr h,IntPtr region,bool draw);
        [DllImport("user32.dll")] static extern int GetWindowRgn(IntPtr h,IntPtr region);
        [DllImport("user32.dll")] static extern int GetWindowRgnBox(IntPtr h,out RECT r);
        [DllImport("gdi32.dll")] static extern IntPtr CreateRoundRectRgn(int l,int t,int r,int b,int ew,int eh);
        [DllImport("gdi32.dll")] static extern IntPtr CreateRectRgn(int l,int t,int r,int b);
        [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr obj);
        [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h,int attr,out int value,int size);
        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h,int attr,ref int value,int size);

        FloatBall ball;
        IntPtr originalRegion, renderer;
        bool held, clipped, savedRegion, dirty, released;
        Rectangle crop,lastView,dragOuter,dragView;
        int dragDpi, attempts, cropDpi;
        const int RimPixels=1;
        readonly FrameClock motion;
        int monitorHz, successfulMoves;
        Rectangle fromView,toView;
        double dragRatio;
        int lastDrag;
        int longSide,alignTicks;
        readonly Dictionary<int,int> effects=new Dictionary<int,int>();
        // Windows 11 的云母背景和高亮描边由 DWM 单独绘制，不受窗口区域裁剪。
        void Suppress(int attr,int value) {
            int old;
            if(DwmGetWindowAttribute(target,attr,out old,4)!=0 || old==value) return;
            if(DwmSetWindowAttribute(target,attr,ref value,4)==0 && !effects.ContainsKey(attr))
                effects.Add(attr,old);
        }
        string dragMode;
        int Dpi {get {return Math.Max(96,(int)GetDpiForWindow(target));}}
        static int Unit(int n,int dpi) {return (int)Math.Round(n*dpi/96.0);}
        static int Inset(int dpi) {return (dpi+95)/96;}
        static int Diameter(int dpi) {return Unit(48,dpi)-2*Inset(dpi);}
        static Rectangle RectOf(IntPtr h) {
            RECT r;
            return GetWindowRect(h,out r)? r.Box:Rectangle.Empty;
        }
        static bool ValidView(Rectangle r,Rectangle outer) {
            return r.Width>=140 && r.Height>=84 && outer.Contains(r) && r.Width>=outer.Width*.8 && outer.Height-r.Height<=550;
        }
        Rectangle Content(Rectangle outer) {
            Rectangle r=RendererBounds(outer);
            if(!r.IsEmpty) {
                // Edge 的渲染子窗口有时比网页的像素范围大一行。只收进暗边，
                // 同一套坐标用于圆角、拖动与贴边，避免显示器缩放时露出白线。
                int inset=Inset(Dpi);
                r.Inflate(-inset,-inset);
            }
            return r;
        }
        Rectangle RendererBounds(Rectangle outer) {
            if(renderer!=IntPtr.Zero && IsWindowVisible(renderer)) {
                Rectangle r=RectOf(renderer);
                if(ValidView(r,outer)) return r;
            }
            renderer=IntPtr.Zero;
            Rectangle best=Rectangle.Empty;
            EnumChildWindows(target,delegate(IntPtr h,IntPtr arg){
                if(!IsWindowVisible(h)) return true;
                var sb=new StringBuilder(80);
                GetClassName(h,sb,sb.Capacity);
                if(sb.ToString()!="Chrome_RenderWidgetHostHWND") return true;
                Rectangle r=RectOf(h);
                if(ValidView(r,outer) && r.Width*r.Height>best.Width*best.Height) {renderer=h;best=r;}
                return true;
            },IntPtr.Zero);
            return best;
        }
        void RestoreClip() {
            if(SameWindow()) foreach(var effect in effects) {
                int original=effect.Value;
                DwmSetWindowAttribute(target,effect.Key,ref original,4);
            }
            effects.Clear();
            if(savedRegion && SameWindow()) {
                if(SetWindowRgn(target,originalRegion,true)!=0) originalRegion=IntPtr.Zero;
            }
            if(originalRegion!=IntPtr.Zero) DeleteObject(originalRegion);
            originalRegion=IntPtr.Zero;
            clipped=false;savedRegion=false;
        }
        void RefreshPhone(bool notify=true) {
            if(released || IsIconic(target)) return;
            Rectangle outer=RectOf(target),view=Content(outer);
            if(view.IsEmpty) {
                if(++attempts==5 && clipped) {RestoreClip();Report();}
                return;
            }
            attempts=0;
            lastView=view;
            view.Offset(-outer.X,-outer.Y);
            RECT region;
            int dpi=Dpi;
            bool changed=!clipped || crop!=view || cropDpi!=dpi;
            if(!dirty && !changed && GetWindowRgnBox(target,out region)==3 && region.Box==crop) return;
            if(!savedRegion) {
                originalRegion=CreateRectRgn(0,0,0,0);
                if(originalRegion!=IntPtr.Zero && GetWindowRgn(target,originalRegion)==0) {
                    DeleteObject(originalRegion);originalRegion=IntPtr.Zero;
                }
                savedRegion=true;
            }
            int d=Diameter(dpi);
            IntPtr rgn=CreateRoundRectRgn(view.Left,view.Top,view.Right+1,view.Bottom+1,d,d);
            if(rgn==IntPtr.Zero) return;
            // 成功后区域的所有权归 Windows。失败时仍归本进程。
            if(SetWindowRgn(target,rgn,true)==0) {DeleteObject(rgn);return;}
            Suppress(38,1);  // DWMWA_SYSTEMBACKDROP_TYPE, DWMSBT_NONE
            if(!effects.ContainsKey(2)) {
                int off=1;
                // DWMWA_NCRENDERING_POLICY 为只写属性。离开时恢复系统默认策略。
                if(DwmSetWindowAttribute(target,2,ref off,4)==0) effects.Add(2,0);
            }
            crop=view;cropDpi=dpi;clipped=true;dirty=false;
            if(changed && notify) Report();
        }

        void HandlePacket(Dictionary<string,string> msg) {
            string op;
            if(!msg.TryGetValue("op",out op) || released) return;
            if(op=="release") {motion.Stop();ResetPhone();return;}
            if(op=="held") {
                held=true;dragMode=null;motion.Stop();EndSurface();
                if(IsIconic(target)) ShowBall();
                return;
            }
            if(op=="live") {held=false;HideBall();dirty=true;RefreshPhone();return;}
            if(held || IsIconic(target)) return;
            if(op=="layout") {motion.Stop();EndSurface();dirty=true;RefreshPhone();Align();alignTicks=3;return;}
            if(!clipped) return;
            if(op=="fit") {
                string raw,instant;int ratio;
                if(dragMode==null && msg.TryGetValue("ratio",out raw) && int.TryParse(raw,out ratio) && ratio>=25000 && ratio<=400000)
                    Fit(ratio/100000.0,msg.TryGetValue("instant",out instant) && instant=="1");
            } else if(op=="begin") {
                string mode;
                if(!msg.TryGetValue("mode",out mode) || !System.Text.RegularExpressions.Regex.IsMatch(mode,@"\A(move|n|s|e|w|nw|ne|se|sw)\z")) return;
                motion.Stop();EndSurface();alignTicks=0;
                dragOuter=RectOf(target);dragView=Content(dragOuter);
                dragDpi=Dpi;
                dragMode=dragView.IsEmpty?null:mode;
                string raw;int ratio;
                dragRatio=msg.TryGetValue("ratio",out raw) && int.TryParse(raw,out ratio) && ratio>=25000 && ratio<=400000
                    ?ratio/100000.0:dragView.Width/(double)Math.Max(1,dragView.Height);
                lastDrag=Environment.TickCount;
            } else if((op=="drag" || op=="end") && dragMode!=null) {
                int dx,dy;string x,y;
                if(!msg.TryGetValue("x",out x) || !msg.TryGetValue("y",out y) ||
                   !Int32.TryParse(x,out dx) || !Int32.TryParse(y,out dy) ||
                   dx < -32768 || dy < -32768 || dx>32768 || dy>32768) return;
                MoveBy(Unit(dx,dragDpi),Unit(dy,dragDpi),op=="end");
                if(op=="end") {
                    bool resized=dragMode!="move";
                    dragMode=null;
                    if(resized) Align(3);
                }
            }
        }
        // 在预览后面把实际播放器换成新比例，动画只改变取景范围。
        void Fit(double ratio,bool instant) {
            alignTicks=0;
            Rectangle outer=RectOf(target),v=Content(outer);
            if(v.IsEmpty) return;
            int dpi=Dpi,extra=2*Inset(dpi);
            if(!motion.Enabled) longSide=Math.Max(v.Width,v.Height)+extra;
            Screen display=Screen.FromRectangle(v);
            var goal=Aspect.Fit(v,display.WorkingArea,dpi,ratio,longSide);
            if(motion.Enabled && Math.Abs(goal.Width-toView.Width)<=2 && Math.Abs(goal.Height-toView.Height)<=2 && !instant) return;
            bool restart=motion.Enabled && surface!=null;
            motion.Stop();
            if(Math.Abs(goal.Width-v.Width)<=2 && Math.Abs(goal.Height-v.Height)<=2) {
                if(!restart) return;
                goal=v;
            }
            fromView=restart?displayed:v;
            monitorHz=FrameClock.Refresh(display.DeviceName);
            successfulMoves=0;
            if(!BeginSurface(fromView,goal) || instant) {
                if(surface!=null) Present(goal);
                ResizeBehind(outer,v,goal,goal,false);Align();return;
            }
            ResizeBehind(outer,v,goal,fromView,true);
            if(surface==null || link==IntPtr.Zero || !SameWindow()) {EndSurface();return;}
            // Edge 在非整数缩放下会把实际内容区四舍五入一两个像素。
            toView=lastView;
            motion.Start(monitorHz);
        }
        static int Interpolate(int a,int b,double progress) {
            return a+(int)Math.Round((b-a)*progress);
        }
        void Animate(double t) {
            if(held || released || !SameWindow() || IsIconic(target)) {motion.Stop();EndSurface();return;}
            double k=t*t*(3-2*t);
            int x=Interpolate(fromView.X,toView.X,k),y=Interpolate(fromView.Y,toView.Y,k);
            int w=Interpolate(fromView.Width,toView.Width,k),h=Interpolate(fromView.Height,toView.Height,k);
            if(Present(new Rectangle(x,y,w,h))) successfulMoves++;
            if(t>=1) {
                double elapsed=motion.Milliseconds;
                var stats=new {op="animation",refresh=monitorHz,target=FrameClock.Target(monitorHz),
                    ticks=motion.Updates,updates=successfulMoves,ms=Math.Round(elapsed,2),still=buffered};
                motion.Stop();EndSurface();Align();Send(stats);
            }
        }
        void MoveBy(int dx,int dy,bool finish) {
            Rectangle next=dragView;
            if(dragMode=="move") {
                next.Offset(dx,dy);
                if(finish) next=Edges.Snap(next,Unit(24,dragDpi));
            } else {
                Rectangle area=Screen.FromRectangle(dragView).WorkingArea;
                next=Aspect.Resize(dragView,area,dragDpi,dragRatio,dragMode,dx,dy);
                lastDrag=Environment.TickCount;
                if(surface==null && next!=dragView) BeginSurface(dragView,area);
                if(surface!=null) Present(next);
                if(finish) ResizeBehind(dragOuter,dragView,next,next,false);
                return;
            }
            if(next.Location==lastView.Location) return;
            SetWindowPos(target,IntPtr.Zero,dragOuter.Left+next.Left-dragView.Left,dragOuter.Top+next.Top-dragView.Top,0,0,0x15);
            RefreshPhone();
        }
        void Align(int margin=0) {
            if(!clipped || dragMode!=null || lastView.IsEmpty) return;
            Rectangle box=RectOf(target);
            Rectangle snap=Edges.Snap(lastView,margin>0?margin:Unit(24,Dpi));
            if(snap.Location!=lastView.Location) {
                SetWindowPos(target,IntPtr.Zero,box.X+snap.X-lastView.X,box.Y+snap.Y-lastView.Y,0,0,0x15);
                RefreshPhone();
            }
        }
        void ShowBall() {
            if(released || !held || (ball!=null && ball.Visible)) return;
            if(ball==null) {
                ball=new FloatBall(delegate {
                    if(held && SameWindow()) Send(new {op="restore"});
                });
            }
            ball.Reveal(lastView,Dpi);
        }
        void HideBall() {
            if(ball!=null && ball.Visible) ball.Hide();
        }
        void ResetPhone() {
            EndSurface();
            released=true;dragMode=null;
            if(ball!=null) {ball.Dispose();ball=null;}
            RestoreClip();
        }
    }

    static class Edges {
        public static Rectangle Snap(Rectangle rect,int margin) {
            var area=Screen.FromRectangle(rect).WorkingArea;
            int right=area.Right-rect.Width,bottom=area.Bottom-rect.Height;
            if(rect.X<=area.X+margin) rect.X=area.X;
            else if(rect.X>=right-margin) rect.X=right;
            if(rect.Y<=area.Y+margin) rect.Y=area.Y;
            else if(rect.Y>=bottom-margin) rect.Y=bottom;
            return rect;
        }
    }
}
