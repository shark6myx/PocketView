using System;
using System.Drawing;
using PocketView;

class AspectCases {
    static int count;
    static void Require(bool ok,string message) {
        if(!ok) throw new Exception(message);
    }
    static void Validate(Rectangle goal,Rectangle work,double ratio,int trim) {
        Require(work.Contains(goal) && goal.Width>0 && goal.Height>0,"Bounds "+goal);
        double err=Math.Abs(goal.Width+trim-(goal.Height+trim)*ratio);
        Require(err<=.501*(1+ratio),"Ratio "+ratio+" "+goal+" error "+err);
        count++;
    }
    static void Main() {
        foreach(int dpi in new[]{96,120,144,192}) {
            int trim=2*((dpi+95)/96);
            var work=new Rectangle(-2560,-40,2560,1380);
            foreach(double ratio in new[]{.25,.5625,.75,1,4.0/3,16.0/9,2.39,4.0}) {
                var origin=new Rectangle(work.X+920,work.Y+370,640,640);
                var centered=Aspect.Fit(origin,work,dpi,ratio,820);
                Validate(centered,work,ratio,trim);
                foreach(int x in new[]{centered.X,work.Left,work.Right-centered.Width})
                foreach(int y in new[]{centered.Y,work.Top,work.Bottom-centered.Height}) {
                    var v=new Rectangle(new Point(x,y),centered.Size);
                    foreach(string side in new[]{"w","e","n","s","nw","ne","sw","se"}) {
                        int sx=side.Contains("w")?-1:side.Contains("e")?1:0;
                        int sy=side.Contains("n")?-1:side.Contains("s")?1:0;
                        int prior=0;
                        foreach(int step in new[]{-3000,-140,-25,0,25,140,3000}) {
                            var r=Aspect.Resize(v,work,dpi,ratio,side,sx*step,sy*step);
                            Validate(r,work,ratio,trim);
                            Require(r.Width>=prior-1,"Direction");
                            prior=r.Width;
                            if(sx>0) Require(v.Left==r.Left,"Left edge");
                            if(sx<0) Require(v.Right==r.Right,"Right edge");
                            if(sy>0) Require(v.Top==r.Top,"Top edge");
                            if(sy<0) Require(v.Bottom==r.Bottom,"Bottom edge");
                            if(sx==0 && v.Right==work.Right) Require(r.Right==work.Right,"Right dock");
                            if(sy==0 && v.Top==work.Top) Require(r.Top==work.Top,"Top dock");
                        }
                    }
                }
            }
        }
        Console.WriteLine("PASS "+count+" geometry cases");
    }
}
