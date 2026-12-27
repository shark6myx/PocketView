using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace PocketView {
    sealed partial class Bridge {
        [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr hwnd,int index,int value);
        [DllImport("user32.dll")] static extern bool SetLayeredWindowAttributes(IntPtr hwnd,int key,byte alpha,int flags);
        [DllImport("dwmapi.dll")] static extern int DwmFlush();
        [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr window);
        [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr window,IntPtr dc);
        [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr window,uint op);
        [DllImport("gdi32.dll")] static extern int SelectClipRgn(IntPtr dc,IntPtr region);
        [DllImport("gdi32.dll")] static extern bool BitBlt(IntPtr dest,int x,int y,int w,int h,IntPtr src,int sx,int sy,int rop);
        [DllImport("dwmapi.dll")] static extern int DwmRegisterThumbnail(IntPtr dest,IntPtr src,out IntPtr link);
        [DllImport("dwmapi.dll")] static extern int DwmUnregisterThumbnail(IntPtr link);
        [DllImport("dwmapi.dll")] static extern int DwmUpdateThumbnailProperties(IntPtr link,ref Preview settings);
        [StructLayout(LayoutKind.Sequential)]
        struct Preview {
            public int flags;
            public RECT dest,src;
            public byte alpha;
            public int visible,client;
        }
        // 动画在本进程的无标题工具窗合成。DWM 只取原窗口内的视频矩形。
        sealed class Surface : Form {
            public Surface() {
                AutoScaleMode=AutoScaleMode.None;
                FormBorderStyle=FormBorderStyle.None;
                StartPosition=FormStartPosition.Manual;
                BackColor=Color.FromArgb(8,11,16);
                TopMost=true;
            }
            protected override CreateParams CreateParams {
                get {var cp=base.CreateParams;cp.ExStyle=(cp.ExStyle&~0x40000)|0x80|0x8000000|8;return cp;}
            }
            protected override bool ShowWithoutActivation {get{return true;}}
            protected override void WndProc(ref Message m) {
                if(m.Msg==0x84) {m.Result=new IntPtr(-1);return;}
                base.WndProc(ref m);
            }
        }
        Surface surface;
        IntPtr link;
        const int Bands=7;
        readonly IntPtr[] ends=new IntPtr[2*Bands];
        bool faded;
        Rectangle sourceBox,displayed;
        bool buffered;
        const int Layered=0x80000;
        static RECT BoundsOf(Rectangle r) {return new RECT {left=r.Left,top=r.Top,right=r.Right,bottom=r.Bottom};}
        static Rectangle Contain(Rectangle r,double ratio) {
            int w=Math.Min(r.Width,(int)Math.Round(r.Height*ratio));
            int h=Math.Min(r.Height,(int)Math.Round(r.Width/ratio));
            return new Rectangle(r.X+(r.Width-w)/2,r.Y+(r.Height-h)/2,w,h);
        }
        bool BeginSurface(Rectangle view,Rectangle bounds) {
            if(surface!=null) {
                if(!surface.Bounds.Contains(bounds)) surface.Bounds=Rectangle.Union(surface.Bounds,bounds);
                return Present(view);
            }
            int flags=GetWindowLong(target,-20);
            if((flags&Layered)!=0) return false;
            surface=new Surface();
            surface.Bounds=Rectangle.Union(view,bounds);
            sourceBox=crop;
            if(DwmRegisterThumbnail(surface.Handle,target,out link)!=0 || !Present(view)) {
                EndSurface();return false;
            }
            surface.Show();
            surface.Update();
            DwmFlush();
            if(SetWindowLong(target,-20,flags|Layered)==0) {EndSurface();return false;}
            faded=true;
            if(!SetLayeredWindowAttributes(target,0,1,2)) {EndSurface();return false;}
            return true;
        }
        bool Present(Rectangle view) {
            if(surface==null || link==IntPtr.Zero) return false;
            displayed=view;
            int d=Diameter(Dpi);
            view.Offset(-surface.Left,-surface.Top);
            var dest=view;
            const int rim=RimPixels;
            dest.Inflate(-rim,-rim);
            if(dest.Width<=0 || dest.Height<=0) return false;
            // 对完整的新画面做居中等比裁切。逐帧放开裁切，目标矩形始终被视频填满。
            var source=sourceBox;
            source.Inflate(-rim,-rim);
            var src=Contain(source,(double)dest.Width/dest.Height);
            IntPtr clip=CreateRoundRectRgn(view.Left,view.Top,view.Right+1,view.Bottom+1,d,d);
            if(clip==IntPtr.Zero) return false;
            if(SetWindowRgn(surface.Handle,clip,true)==0) {DeleteObject(clip);return false;}
            // DWM 将缩略图叠到原生区域上方。上下圆角用窄条裁出，避免动起来变成直角。
            int radius=Math.Min(d/2-rim,dest.Height/3);
            if(radius<Bands) return DrawPiece(link,src,dest,dest);
            for(int i=0;i<Bands;i++) {
                int start=i*radius/Bands, stop=(i+1)*radius/Bands;
                double y=radius-(start+stop)*.5;
                int cut=radius-(int)Math.Round(Math.Sqrt(radius*radius-y*y));
                var piece=new Rectangle(dest.X+cut,dest.Y+start,dest.Width-2*cut,stop-start);
                for(int j=0;j<2;j++) {
                    int k=i*2+j;
                    if(ends[k]==IntPtr.Zero && DwmRegisterThumbnail(surface.Handle,target,out ends[k])!=0) return false;
                    if(!DrawPiece(ends[k],src,dest,piece)) return false;
                    piece.Y=dest.Bottom-stop;
                }
            }
            return DrawPiece(link,src,dest,Rectangle.Inflate(dest,0,-radius));
        }
        static bool DrawPiece(IntPtr thumb,Rectangle src,Rectangle dest,Rectangle part) {
            double x=(double)src.Width/dest.Width,y=(double)src.Height/dest.Height;
            var tile=Rectangle.FromLTRB(src.X+(int)Math.Round((part.Left-dest.Left)*x),
                src.Y+(int)Math.Round((part.Top-dest.Top)*y),src.X+(int)Math.Round((part.Right-dest.Left)*x),
                src.Y+(int)Math.Round((part.Bottom-dest.Top)*y));
            if(tile.Height<1) {tile.Height=1;tile.Y=Math.Min(tile.Y,src.Bottom-1);}
            var props=new Preview{flags=15,src=BoundsOf(tile),dest=BoundsOf(part),visible=1,alpha=255};
            return DwmUpdateThumbnailProperties(thumb,ref props)==0;
        }
        void ClearLinks() {
            if(link!=IntPtr.Zero) {DwmUnregisterThumbnail(link);link=IntPtr.Zero;}
            for(int i=0;i<ends.Length;i++) if(ends[i]!=IntPtr.Zero) {
                DwmUnregisterThumbnail(ends[i]);ends[i]=IntPtr.Zero;
            }
        }
        bool HoldFrame(Rectangle view) {
            if(surface==null || link==IntPtr.Zero) return false;
            DwmFlush();
            // 仅在本进程的预览完全可见时短暂保留圆角内最后一帧。若有遮挡则继续实时合成。
            if(!surface.Bounds.Contains(view) || !Screen.FromRectangle(view).Bounds.Contains(view)) return false;
            int limit=64;
            for(IntPtr other=GetWindow(surface.Handle,3);other!=IntPtr.Zero;other=GetWindow(other,3)) {
                if(--limit==0) return false;
                if(IsWindowVisible(other) && !IsIconic(other) && RectOf(other).IntersectsWith(view)) return false;
            }
            if((long)surface.Width*surface.Height>12000000) return false;
            var still=new Bitmap(surface.Width,surface.Height,System.Drawing.Imaging.PixelFormat.Format32bppRgb);
            var src=GetDC(IntPtr.Zero);
            var region=CreateRectRgn(0,0,0,0);
            bool copied=false;
            try {
                using(var g=Graphics.FromImage(still)) {
                    var dc=g.GetHdc();
                    try {
                        if(GetWindowRgn(surface.Handle,region)==3 && SelectClipRgn(dc,region)==3)
                            copied=BitBlt(dc,view.Left-surface.Left,view.Top-surface.Top,view.Width,view.Height,src,view.Left,view.Top,0x40CC0020);
                    }
                    finally {g.ReleaseHdc(dc);}
                }
            } finally {DeleteObject(region);ReleaseDC(IntPtr.Zero,src);}
            if(!copied) {still.Dispose();return false;}
            surface.BackgroundImage=still;
            surface.Refresh();
            DwmFlush();
            ClearLinks();
            return true;
        }
        // 自动变形在起点换底层窗口大小，手动拖动在松手时换。两者只改变一次 Edge 的大小。
        void ResizeBehind(Rectangle outer,Rectangle original,Rectangle goal,Rectangle preview,bool animate) {
            bool keep=false;
            try {
                if(!SameWindow() || IsIconic(target)) return;
                buffered=HoldFrame(preview);
                if(original!=goal) {
                    SetWindowPos(target,IntPtr.Zero,outer.X+goal.X-original.X,outer.Y+goal.Y-original.Y,
                        outer.Width+goal.Width-original.Width,outer.Height+goal.Height-original.Height,0x14);
                    RefreshPhone();
                }
                if(surface==null) return;
                System.Threading.Thread.Sleep(20);
                DwmFlush();
                RefreshPhone();
                if(!animate || !clipped) return;
                sourceBox=crop;
                if(link==IntPtr.Zero && DwmRegisterThumbnail(surface.Handle,target,out link)!=0) return;
                if(!Present(preview)) return;
                DwmFlush();
                if(surface.BackgroundImage!=null) {
                    var still=surface.BackgroundImage;
                    surface.BackgroundImage=null;
                    surface.Refresh();
                    still.Dispose();
                }
                keep=true;
            } finally {if(!keep) EndSurface();}
        }
        void EndSurface() {
            if(faded && SameWindow()) {
                SetLayeredWindowAttributes(target,0,255,2);
                SetWindowLong(target,-20,GetWindowLong(target,-20)&~Layered);
                DwmFlush();
            }
            faded=false;
            if(surface!=null) surface.Hide();
            ClearLinks();
            if(surface!=null) {
                var still=surface.BackgroundImage;
                surface.Dispose();surface=null;
                if(still!=null) still.Dispose();
            }
        }
    }
}
