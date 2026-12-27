using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace PocketView {
    sealed class FloatBall : Form {
        [StructLayout(LayoutKind.Sequential,Pack=1)]
        struct Blend {public byte op,flags,alpha,format;}
        [DllImport("user32.dll")] static extern bool UpdateLayeredWindow(IntPtr win,IntPtr screen,ref Point position,ref Size size,
            IntPtr source,ref Point origin,int colorKey,ref Blend blend,int flags);
        [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr hdc);
        [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc,IntPtr h);
        [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);
        [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int w,int he,uint flags);
        readonly Action restore;
        readonly ToolTip hint=new ToolTip();
        Point anchor,start;
        bool pressed,dragged,hover,placed;
        int scale;
        public FloatBall(Action callback) {
            restore=callback;
            Text="随看 · 暂停悬浮球";
            AccessibleName="随看，已暂停并静音，点击恢复";
            AutoScaleMode=AutoScaleMode.None;
            FormBorderStyle=FormBorderStyle.None;
            StartPosition=FormStartPosition.Manual;
            TopMost=true;Cursor=Cursors.Hand;
            hint.SetToolTip(this,"已暂停并静音  ·  单击恢复，拖动贴边");
        }
        protected override CreateParams CreateParams {
            // 独立工具窗，不让 WinForms 为它生成隐藏的普通所有者窗口。
            get {var cp=base.CreateParams;cp.ExStyle=(cp.ExStyle&~0x40000)|0x80000|0x80|0x8000000|8;return cp;}
        }
        protected override bool ShowWithoutActivation {get{return true;}}
        public void Reveal(Rectangle video,int dpi) {
            scale=dpi;
            int side=(int)Math.Round(68*dpi/96.0);
            if(video.IsEmpty) video=Screen.PrimaryScreen.WorkingArea;
            var rect=new Rectangle(placed?Location:new Point(video.Right-side,video.Top),new Size(side,side));
            Bounds=Edges.Snap(rect,24*dpi/96);
            pressed=false;hover=false;
            Draw();
            Show();
            Draw();
            Pin();
        }
        internal void Pin() {
            SetWindowPos(Handle,new IntPtr(-1),0,0,0,0,0x213);
        }
        void Draw() {
            using(var bmp=new Bitmap(Width,Height,PixelFormat.Format32bppPArgb)) {
                using(var g=Graphics.FromImage(bmp)) {
                    g.SmoothingMode=SmoothingMode.AntiAlias;
                    g.ScaleTransform(Width/68f,Height/68f);
                    for(int i=0;i<5;i++) using(var p=new SolidBrush(Color.FromArgb(12+i*5,0,12,23)))
                        g.FillEllipse(p,1+i,2+i,66-i*2,66-i*2);
                    using(var body=new LinearGradientBrush(new Point(14,6),new Point(48,62),
                        Color.FromArgb(36,78,87),Color.FromArgb(8,22,37))) g.FillEllipse(body,4,4,60,60);
                    using(var glow=new LinearGradientBrush(new Point(14,6),new Point(53,60),
                        Color.FromArgb(164,255,234),Color.FromArgb(34,179,168)))
                    using(var ring=new Pen(glow,hover?3f:1.7f)) {
                        g.DrawEllipse(ring,5,5,58,58);
                        g.FillEllipse(glow,12,12,44,44);
                    }
                    using(var ink=new SolidBrush(Color.FromArgb(10,38,47)))
                    using(var path=new GraphicsPath()) {
                        path.AddBezier(28,25,28,23,29,22,31,23);
                        path.AddLine(31,23,45,32);
                        path.AddBezier(45,32,47,33,47,35,45,36);
                        path.AddLine(45,36,31,45);
                        path.AddBezier(31,45,29,46,28,45,28,43);
                        path.CloseFigure();g.FillPath(ink,path);
                        g.FillEllipse(ink,43,43,22,22);
                    }
                    using(var line=new Pen(Color.White,1.65f)) {
                        line.StartCap=LineCap.Round;line.EndCap=LineCap.Round;
                        g.DrawEllipse(line,44,44,20,20);
                        g.FillPolygon(Brushes.White,new Point[]{new Point(48,52),new Point(50,52),new Point(53,49),new Point(53,59),new Point(50,56),new Point(48,56)});
                        g.DrawLine(line,56,52,60,56);g.DrawLine(line,56,56,60,52);
                    }
                }
                IntPtr dc=CreateCompatibleDC(IntPtr.Zero),handle=bmp.GetHbitmap(Color.FromArgb(0));
                IntPtr previous=SelectObject(dc,handle);
                try {
                    Point origin=Point.Empty,pos=Location;Size size=Size;
                    var blend=new Blend{alpha=255,format=1};
                    UpdateLayeredWindow(Handle,IntPtr.Zero,ref pos,ref size,dc,ref origin,0,ref blend,2);
                } finally {SelectObject(dc,previous);DeleteObject(handle);DeleteDC(dc);}
            }
        }
        protected override void OnMouseDown(MouseEventArgs e) {
            base.OnMouseDown(e);
            if(e.Button!=MouseButtons.Left) return;
            anchor=Cursor.Position;start=Location;pressed=true;dragged=false;Capture=true;
        }
        protected override void OnMouseMove(MouseEventArgs e) {
            base.OnMouseMove(e);
            if(!pressed || !Capture) return;
            int dx=Cursor.Position.X-anchor.X,dy=Cursor.Position.Y-anchor.Y;
            if(Math.Abs(dx)+Math.Abs(dy)>5*scale/96) dragged=true;
            if(dragged) Location=new Point(start.X+dx,start.Y+dy);
        }
        protected override void OnMouseUp(MouseEventArgs e) {
            base.OnMouseUp(e);
            if(e.Button!=MouseButtons.Left || !pressed) return;
            pressed=false;Capture=false;
            if(dragged) {Bounds=Edges.Snap(Bounds,24*scale/96);placed=true;Pin();}
            else if(ClientRectangle.Contains(e.Location)) restore();
        }
        protected override void OnMouseEnter(EventArgs e) {base.OnMouseEnter(e);hover=true;if(Visible)Draw();}
        protected override void OnMouseLeave(EventArgs e) {base.OnMouseLeave(e);hover=false;if(Visible)Draw();}
        protected override void Dispose(bool disposing) {if(disposing)hint.Dispose();base.Dispose(disposing);}
    }
}
