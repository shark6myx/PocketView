using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;

namespace PocketView {
    sealed partial class Bridge {
        const int RimPixels=1;
        [DllImport("gdi32.dll")] static extern IntPtr CreateRoundRectRgn(int l,int t,int r,int b,int ew,int eh);
        [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr obj);
        // 静止小窗和预览共用物理像素坐标及 Windows 的圆角栅格规则。
        static IntPtr Shape(Rectangle r,int diameter) {
            return CreateRoundRectRgn(r.Left,r.Top,r.Right+1,r.Bottom+1,diameter,diameter);
        }
        static Region Rounded(Rectangle r,int diameter) {
            IntPtr shape=Shape(r,diameter);
            if(shape==IntPtr.Zero) return null;
            try {return Region.FromHrgn(shape);}
            finally {DeleteObject(shape);}
        }
        internal static bool PaintFrame(Bitmap buffer,Bitmap image,Rectangle box,Size view,int diameter,bool fast) {
            var outer=new Rectangle(Point.Empty,view);
            var dest=Rectangle.Inflate(outer,-RimPixels,-RimPixels);
            if(image==null || dest.Width<1 || dest.Height<1 || buffer.Width<view.Width || buffer.Height<view.Height) return false;
            box.Inflate(-RimPixels,-RimPixels);
            // 缩放滤波会采样相邻像素。留一圈视频像素作缓冲，避免把网页描边混进画面。
            bool exact=box.Size==dest.Size;
            if(!exact) box.Inflate(-1,-1);
            double scale=Math.Min((double)box.Width/dest.Width,(double)box.Height/dest.Height);
            var src=new RectangleF((float)(box.Left+(box.Width-dest.Width*scale)/2),
                (float)(box.Top+(box.Height-dest.Height*scale)/2),
                (float)(dest.Width*scale),(float)(dest.Height*scale));
            using(var outline=Rounded(outer,diameter))
            using(var video=Rounded(dest,diameter-2*RimPixels))
            using(var rim=new SolidBrush(Color.FromArgb(8,11,16)))
            using(var g=Graphics.FromImage(buffer)) {
                if(outline==null || video==null) return false;
                g.CompositingMode=CompositingMode.SourceCopy;
                g.InterpolationMode=exact || fast?InterpolationMode.NearestNeighbor:InterpolationMode.HighQualityBilinear;
                g.PixelOffsetMode=PixelOffsetMode.Half;
                g.DrawImage(image,dest,src.X,src.Y,src.Width,src.Height,GraphicsUnit.Pixel);
                using(var outside=new Region(outer)) {
                    outside.Exclude(outline);
                    g.FillRegion(Brushes.Transparent,outside);
                }
                outline.Exclude(video);
                g.FillRegion(rim,outline);
            }
            return true;
        }
    }
}
