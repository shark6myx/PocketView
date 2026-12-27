using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Threading;

namespace PocketView {
    sealed partial class Bridge {
        [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr window,IntPtr dc,uint flags);
        // 一个源尺寸对应一个邮箱。后台写 back，UI 只读 front。改变尺寸或中断时
        // 废弃整个邮箱，慢到的旧帧不能覆盖新尺寸，也不能阻塞动画时钟。
        sealed class PreviewFrames : IDisposable {
            readonly Bridge owner;
            readonly object gate=new object();
            public readonly Rectangle Box;
            Bitmap front,back;
            volatile bool closed;
            bool busy,ready;
            public int Count {get;private set;}
            public PreviewFrames(Bridge owner,Rectangle box) {
                this.owner=owner;
                Box=box;
            }
            bool Matches() {
                RECT region;
                return owner.SameWindow() && !IsIconic(owner.target) &&
                    GetWindowRgnBox(owner.target,out region)==3 && region.Box==Box;
            }
            // Edge 的内容和扩展描边可能晚于 HWND 变化。等四边都到达新位置才接收。
            static bool Rim(Color c) {
                return Math.Abs(c.R-8)<=5 && Math.Abs(c.G-11)<=5 && Math.Abs(c.B-16)<=5;
            }
            bool Read(Bitmap image) {
                if(!Matches()) return false;
                using(var g=Graphics.FromImage(image)) {
                    g.Clear(Color.Black);
                    IntPtr dc=g.GetHdc();
                    try {
                        // PW_RENDERFULLCONTENT，只向已绑定、已裁剪的 Edge 弹窗请求绘制。
                        if(!PrintWindow(owner.target,dc,2)) return false;
                    } finally {g.ReleaseHdc(dc);}
                }
                int x=Box.Left+Box.Width/2,y=Box.Top+Box.Height/2;
                return Matches() && Rim(image.GetPixel(x,Box.Top)) && Rim(image.GetPixel(x,Box.Bottom-1)) &&
                    Rim(image.GetPixel(Box.Left,y)) && Rim(image.GetPixel(Box.Right-1,y));
            }
            void Capture(object state) {
                Bitmap image=(Bitmap)state;
                bool valid=false;
                try {
                    if(closed) return;
                    if(image==null) image=new Bitmap(Box.Right,Box.Bottom,PixelFormat.Format32bppRgb);
                    valid=Read(image);
                } catch(ExternalException) {
                } catch(OutOfMemoryException) {
                } finally {
                    lock(gate) {
                        if(closed) {if(image!=null) image.Dispose();}
                        else {back=image;ready=valid;}
                        busy=false;
                        Monitor.Pulse(gate);
                    }
                }
            }
            public Bitmap Next(int waitMs) {
                if(Box.Left<0 || Box.Top<0 || Box.Width<=4 || Box.Height<=4 ||
                    (long)Box.Right*Box.Bottom>12000000) return null;
                long deadline=Stopwatch.GetTimestamp()+waitMs*Stopwatch.Frequency/1000;
                lock(gate) {
                    while(!closed) {
                        if(ready) {
                            Bitmap old=front;front=back;back=old;
                            ready=false;Count++;
                            if(waitMs>0) break;
                        }
                        if(!busy) {
                            busy=ThreadPool.QueueUserWorkItem(Capture,back);
                            if(busy) back=null;
                        }
                        // 只在第一次取帧时短暂等候，之后复用最近一次完整结果。
                        if(front!=null || !busy || waitMs<=0) break;
                        int left=(int)((deadline-Stopwatch.GetTimestamp())*1000/Stopwatch.Frequency);
                        if(left<=0 || !Monitor.Wait(gate,left)) break;
                        if(!ready && !closed) Monitor.Wait(gate,3);
                    }
                    return front;
                }
            }
            public void Dispose() {
                lock(gate) {
                    closed=true;
                    if(front!=null) front.Dispose();
                    if(back!=null) back.Dispose();
                    front=back=null;
                }
            }
        }
    }
}
