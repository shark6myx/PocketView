using System;
using System.Drawing;
using System.Diagnostics;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace PocketView {
    sealed partial class Bridge {
        [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr hwnd,int index,int value);
        [DllImport("user32.dll")] static extern bool SetLayeredWindowAttributes(IntPtr hwnd,int key,byte alpha,int flags);
        [DllImport("dwmapi.dll")] static extern int DwmFlush();
        const int Layered=0x80000;
        const int FirstFrameTimeout=80;
        Surface surface;
        PreviewFrames frames;
        bool faded;
        Rectangle displayed;

        // 不能分开提交窗口区域、上/下圆角条带和中心图像。合成器可能在任意两次
        // 调用之间显示一帧。先在一张预乘透明位图上完成裁剪和描边，再一起提交。
        sealed class Surface : NativeWindow, IDisposable {
            [StructLayout(LayoutKind.Sequential)]
            struct BitmapHeader {
                public int size,width,height;
                public ushort planes,bits;
                public int compression,bytes,xppm,yppm,colors,important;
            }
            [StructLayout(LayoutKind.Sequential,Pack=1)]
            struct Blend {public byte op,flags,alpha,format;}
            [DllImport("user32.dll")] static extern bool UpdateLayeredWindow(IntPtr win,IntPtr screen,ref Point position,ref Size size,
                IntPtr source,ref Point origin,int colorKey,ref Blend blend,int flags);
            [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr win,int cmd);
            [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
            [DllImport("gdi32.dll")] static extern IntPtr CreateDIBSection(IntPtr dc,ref BitmapHeader header,uint usage,out IntPtr bits,IntPtr section,uint offset);
            [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc,IntPtr handle);
            [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
            IntPtr dc,dib,previous;
            Bitmap buffer;
            bool shown;
            public Surface() {
                // WS_POPUP，置顶工具窗。鼠标穿透，预览不抢焦点。
                CreateHandle(new CreateParams{Style=unchecked((int)0x80000000),ExStyle=Layered|0x8000000|0x80|0x20|8});
            }
            bool Reserve(Size size) {
                if(buffer!=null && buffer.Width>=size.Width && buffer.Height>=size.Height) return true;
                // 按块扩容，拖边时复用同一块像素内存。
                int w=(size.Width+127)&~127,h=(size.Height+127)&~127;
                if(buffer!=null) {w=Math.Max(w,buffer.Width);h=Math.Max(h,buffer.Height);}
                if(w<=0 || h<=0 || (long)w*h>12000000) return false;
                ReleaseBuffer();
                dc=CreateCompatibleDC(IntPtr.Zero);
                if(dc==IntPtr.Zero) return false;
                var header=new BitmapHeader{size=Marshal.SizeOf(typeof(BitmapHeader)),width=w,height=-h,planes=1,bits=32};
                IntPtr pixels;
                dib=CreateDIBSection(dc,ref header,0,out pixels,IntPtr.Zero,0);
                if(dib==IntPtr.Zero) return false;
                previous=SelectObject(dc,dib);
                if(previous==IntPtr.Zero) return false;
                buffer=new Bitmap(w,h,4*w,PixelFormat.Format32bppPArgb,pixels);
                return true;
            }
            bool fast;
            public bool Draw(Bitmap image,Rectangle box,Rectangle view,int diameter,int hz) {
                if(image==null || !Reserve(view.Size)) return false;
                long start=Stopwatch.GetTimestamp();
                if(!PaintFrame(buffer,image,box,view.Size,diameter,fast)) return false;
                // 大窗或较慢的机器上，如果一次缩放已耗尽一帧预算，后续优先保持窗口动画节奏。
                if(Stopwatch.GetTimestamp()-start>Stopwatch.Frequency/hz) fast=true;
                var pos=view.Location;
                var size=view.Size;
                var zero=Point.Empty;
                var blend=new Blend{alpha=255,format=1};
                if(!UpdateLayeredWindow(Handle,IntPtr.Zero,ref pos,ref size,dc,ref zero,0,ref blend,2)) return false;
                if(!shown) {ShowWindow(Handle,4);shown=true;}
                return true;
            }
            void ReleaseBuffer() {
                if(buffer!=null) {buffer.Dispose();buffer=null;}
                if(previous!=IntPtr.Zero) SelectObject(dc,previous);
                if(dib!=IntPtr.Zero) DeleteObject(dib);
                if(dc!=IntPtr.Zero) DeleteDC(dc);
                previous=dib=dc=IntPtr.Zero;
            }
            public void Dispose() {
                DestroyHandle();
                ReleaseBuffer();
            }
        }

        bool BeginSurface(Rectangle view) {
            if(surface!=null) return true;
            int flags=GetWindowLong(target,-20);
            if((flags&Layered)!=0 || !clipped) return false;
            try {surface=new Surface();}
            catch(ExternalException) {return false;}
            frames=new PreviewFrames(this,crop);
            if(!Present(view,FirstFrameTimeout)) {EndSurface();return false;}
            DwmFlush();
            if(!SameWindow() || SetWindowLong(target,-20,flags|Layered)==0) {EndSurface();return false;}
            faded=true;
            if(!SetLayeredWindowAttributes(target,0,1,2)) {EndSurface();return false;}
            return true;
        }
        bool Present(Rectangle view,int waitMs=0) {
            if(surface==null || frames==null) return false;
            try {
                if(!surface.Draw(frames.Next(waitMs),frames.Box,view,Diameter(Dpi),FrameClock.Target(monitorHz))) return false;
                displayed=view;
                return true;
            } catch(ExternalException) {return false;}
              catch(OutOfMemoryException) {return false;}
        }
        // 保持已经提交的完整预览。自动适配在起点改一次 Edge 尺寸，拖边在松手时改一次。
        void ResizeBehind(Rectangle outer,Rectangle original,Rectangle goal,Rectangle preview,bool animate) {
            bool keep=false;
            try {
                if(!SameWindow() || IsIconic(target)) return;
                if(frames!=null) {frames.Dispose();frames=null;}
                if(original!=goal) {
                    SetWindowPos(target,IntPtr.Zero,outer.X+goal.X-original.X,outer.Y+goal.Y-original.Y,
                        outer.Width+goal.Width-original.Width,outer.Height+goal.Height-original.Height,0x14);
                    RefreshPhone();
                }
                if(surface==null) return;
                DwmFlush();
                RefreshPhone();
                if(!SameWindow() || IsIconic(target) || !clipped) return;
                frames=new PreviewFrames(this,crop);
                // 拖动结束也等新画面就绪再交回 Edge，避免用固定的延时猜测布局时间。
                if(!animate) {frames.Next(FirstFrameTimeout);return;}
                keep=Present(preview,FirstFrameTimeout);
            } finally {if(!keep) EndSurface();}
        }
        void EndSurface() {
            if(frames!=null) {frames.Dispose();frames=null;}
            if(faded && SameWindow()) {
                SetLayeredWindowAttributes(target,0,255,2);
                SetWindowLong(target,-20,GetWindowLong(target,-20)&~Layered);
                DwmFlush();
            }
            faded=false;
            if(surface!=null) {surface.Dispose();surface=null;}
        }
    }
}
