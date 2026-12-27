using System;
using System.Drawing;

namespace PocketView {
    // 唯一的自由度是视频宽度。先在完整网页坐标里按比例限幅，再扣除裁边。
    static class Aspect {
        static int Place(int start,int oldSize,int size,int low,int high,int direction) {
            int pos;
            if(direction<0) pos=start+oldSize-size;
            else if(direction>0) pos=start;
            else if(Math.Abs(start-low)<=3) pos=low;
            else if(Math.Abs(start+oldSize-high)<=3) pos=high-size;
            else pos=start+(oldSize-size)/2;
            return Math.Max(low,Math.Min(high-size,pos));
        }
        static int Limit(int start,int length,int low,int high,int direction) {
            if(direction<0) return start+length-low;
            if(direction>0) return high-start;
            return high-low;
        }
        static Rectangle SizeAt(Rectangle view,Rectangle area,int dpi,double ratio,double request,int sx,int sy,bool auto) {
            int trim=2*((dpi+95)/96);
            double min=Math.Max(252,156*ratio)*dpi/96.0;
            double maxWidth=Limit(view.Left,view.Width,area.Left,area.Right,sx)+trim;
            double maxHeight=Limit(view.Top,view.Height,area.Top,area.Bottom,sy)+trim;
            if(auto) {
                maxWidth=Math.Max(min,Math.Floor(maxWidth*.88));
                maxHeight=Math.Max(min/ratio,Math.Floor(maxHeight*.90));
            }
            double cap=Math.Min(Math.Min(area.Width+trim,maxWidth),Math.Min(area.Height+trim,maxHeight)*ratio);
            double width=Math.Min(cap,Math.Max(min,request));
            int w=(int)Math.Round(width)-trim,h=(int)Math.Round(width/ratio)-trim;
            if(w<=0 || h<=0) return view;
            return new Rectangle(Place(view.X,view.Width,w,area.Left,area.Right,sx),
                                 Place(view.Y,view.Height,h,area.Top,area.Bottom,sy),w,h);
        }
        internal static Rectangle Fit(Rectangle view,Rectangle area,int dpi,double ratio,int longSide) {
            return SizeAt(view,area,dpi,ratio,longSide*Math.Min(1,ratio),0,0,true);
        }
        internal static Rectangle Resize(Rectangle view,Rectangle area,int dpi,double ratio,string side,int dx,int dy) {
            int sx=side.Contains("w")?-1:side.Contains("e")?1:0;
            int sy=side.Contains("n")?-1:side.Contains("s")?1:0;
            int trim=2*((dpi+95)/96);
            if(sx*dx==0 && sy*dy==0) return view;
            // 单边拖动只取该轴。角点把鼠标位移投影到等比例缩放的对角线上。
            double width;
            if(sy==0) width=view.Width+trim+sx*dx;
            else if(sx==0) width=(view.Height+trim+sy*dy)*ratio;
            else width=view.Width+trim+(sx*dx*ratio+sy*dy)*ratio/(ratio*ratio+1);
            return SizeAt(view,area,dpi,ratio,width,sx,sy,false);
        }
    }
}
