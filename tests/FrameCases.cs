using System;
using System.Drawing;
using System.Drawing.Imaging;
using PocketView;

// Exercise the actual compositor without a browser, a desktop recording or a native host.
static class FrameCases {
    static readonly Color Video=Color.FromArgb(0,140,145),Rim=Color.FromArgb(8,11,16);
    static int count;
    static void CheckPixel(Bitmap image,int x,int y,bool edge) {
        Color c=image.GetPixel(x,y);
        if(edge?c!=Rim:c.A!=255 || c.G<135 || c.R>4 || c.B<140)
            throw new Exception(String.Format("Frame {0}, ({1},{2}) was {3}",count,x,y,c));
    }
    static void Check(Bitmap buffer,Bitmap image,Rectangle box,int w,int h,int diameter,bool fast) {
        if(!Bridge.PaintFrame(buffer,image,box,new Size(w,h),diameter,fast)) throw new Exception("Draw failed");
        if(buffer.GetPixel(0,0).A!=0 || buffer.GetPixel(0,h-1).A!=0 ||
           buffer.GetPixel(w-1,0).A!=0 || buffer.GetPixel(w-1,h-1).A!=0) throw new Exception("Opaque corner");
        // Even a single missing scanline is a failure. Include each inner edge.
        for(int y=0;y<h;y++) CheckPixel(buffer,w/2,y,y==0 || y==h-1);
        for(int x=0;x<w;x++) CheckPixel(buffer,x,h/2,x==0 || x==w-1);
        count++;
    }
    static void Main() {
        using(var buffer=new Bitmap(960,960,PixelFormat.Format32bppPArgb))
        using(var source=new Bitmap(960,960,PixelFormat.Format32bppRgb))
        using(var frame=new SolidBrush(Rim))
        using(var fill=new SolidBrush(Video)) {
            // The previous frame must not show through when reusing a larger buffer.
            using(var g=Graphics.FromImage(buffer)) g.Clear(Color.Magenta);
            foreach(bool tall in new[]{true,false}) {
                var box=tall?new Rectangle(11,95,448,798):new Rectangle(11,95,799,447);
                using(var g=Graphics.FromImage(source)) {
                    g.Clear(Color.White);
                    g.FillRectangle(frame,box);
                    g.FillRectangle(fill,Rectangle.Inflate(box,-1,-1));
                }
                foreach(bool fast in new[]{false,true}) foreach(int diameter in new[]{46,56,68,92}) {
                    for(int i=0;i<=40;i++) {
                        double t=i/40.0,k=t*t*(3-2*t);
                        int w=box.Height+(int)Math.Round((box.Width-box.Height)*k);
                        int h=box.Width+(int)Math.Round((box.Height-box.Width)*k);
                        Check(buffer,source,box,w,h,diameter,fast);
                    }
                    Check(buffer,source,box,box.Width/2,box.Height/2,diameter,fast);
                    Check(buffer,source,box,box.Width*11/10,box.Height*11/10,diameter,fast);
                }
            }
        }
        Console.WriteLine("PASS {0} frames with transparent corners, a 1 px rim and no dark seams",count);
    }
}
