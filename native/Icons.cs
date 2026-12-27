using System;
using System.IO;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
class Icons {
    static void Main() {
        int[] sizes={16,32,48,128};
        using(var ico=new BinaryWriter(File.Create("build/PocketView.ico"))) {
            ico.Write((short)0);ico.Write((short)1);ico.Write((short)sizes.Length);
            int offset=6+16*sizes.Length;
            foreach (int s in sizes) {
                using(var bmp=new Bitmap(s,s))
                using(var g=Graphics.FromImage(bmp))
                using(var path=new GraphicsPath())
                using(var dark=new SolidBrush(Color.FromArgb(13,37,48)))
                using(var color=new SolidBrush(Color.FromArgb(85,232,197))) {
                    g.ScaleTransform(s/128f,s/128f);
                    g.SmoothingMode=SmoothingMode.AntiAlias;
                    path.AddArc(1,1,52,52,180,90);path.AddArc(75,1,52,52,270,90);
                    path.AddArc(75,75,52,52,0,90);path.AddArc(1,75,52,52,90,90);path.CloseFigure();
                    g.FillPath(dark,path);
                    g.FillRectangle(color,23,26,82,76);
                    g.FillRectangle(dark,32,35,64,58);
                    g.FillPolygon(color,new Point[]{new Point(55,45),new Point(55,83),new Point(84,64)});
                    string file="extension/icon"+s+".png";
                    bmp.Save(file,ImageFormat.Png);
                    int len=(int)new FileInfo(file).Length;
                    ico.Write((byte)s);ico.Write((byte)s);ico.Write((short)0);
                    ico.Write((short)1);ico.Write((short)32);ico.Write(len);ico.Write(offset);offset+=len;
                }
            }
            foreach(int s in sizes) ico.Write(File.ReadAllBytes("extension/icon"+s+".png"));
        }
    }
}
