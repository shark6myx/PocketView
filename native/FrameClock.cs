using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

namespace PocketView {
    // 每次变形都重新查询小窗所在屏的当前模式。没有动画时不创建定时线程。
    sealed class FrameClock : IDisposable {
        [StructLayout(LayoutKind.Explicit,Size=220)]
        struct ModeW {
            [FieldOffset(68)] public ushort dmSize;
            [FieldOffset(184)] public int dmDisplayFrequency;
        }
        [DllImport("user32.dll",CharSet=CharSet.Unicode)]
        static extern bool EnumDisplaySettings(string device,int mode,ref ModeW settings);
        [DllImport("kernel32.dll",CharSet=CharSet.Unicode)]
        static extern IntPtr CreateWaitableTimerEx(IntPtr attr,string name,uint flags,uint access);
        [DllImport("kernel32.dll")] static extern bool SetWaitableTimer(IntPtr timer,ref long due,int period,IntPtr callback,IntPtr param,bool resume);
        [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h,uint timeout);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
        [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h,int message,IntPtr w,IntPtr l);
        internal const int Message=0x8041;
        sealed class Run {
            public int id, hz, frames, latest, count;
            public long start;
        }
        readonly IntPtr window;
        int serial;
        volatile Run current;
        public bool Enabled {get {return current!=null;}}
        public FrameClock(IntPtr h) { window=h; }
        public static int Refresh(string name) {
            var dm=new ModeW {dmSize=(ushort)Marshal.SizeOf(typeof(ModeW))};
            return EnumDisplaySettings(name,-1,ref dm)?dm.dmDisplayFrequency:0;
        }
        public static int Target(int refresh) {return refresh>=120?120:60;}
        public void Start(int refresh) {
            var run=new Run {id=++serial,hz=Target(refresh),start=Stopwatch.GetTimestamp()};
            run.frames=run.hz/3; // 两档都用 1/3 秒，分别安排 40 或 20 次更新。
            current=run;
            var thread=new Thread(()=>Schedule(run)){IsBackground=true,Name="PocketView frame clock"};
            thread.Start();
        }
        void Schedule(Run run) {
            IntPtr timer=CreateWaitableTimerEx(IntPtr.Zero,null,2,0x100002); // HIGH_RESOLUTION
            try {
                for(int frame=1;frame<=run.frames && current==run;frame++) {
                    long deadline=run.start+frame*Stopwatch.Frequency/run.hz;
                    long remaining=deadline-Stopwatch.GetTimestamp();
                    if(remaining>0) {
                        long due=-Math.Max(1L,remaining*10000000/Stopwatch.Frequency);
                        if(timer==IntPtr.Zero || !SetWaitableTimer(timer,ref due,0,IntPtr.Zero,IntPtr.Zero,false))
                            Thread.Sleep((int)Math.Max(1,-due/10000));
                        else WaitForSingleObject(timer,45);
                    }
                    if(current!=run) return;
                    // UI 忙时只消费最新一帧，绝不补发积压的中间尺寸。
                    if(Interlocked.Exchange(ref run.latest,frame)==0)
                        PostMessage(window,Message,new IntPtr(run.id),IntPtr.Zero);
                }
            } finally {if(timer!=IntPtr.Zero) CloseHandle(timer);}
        }
        public double Take(IntPtr token) {
            var run=current;
            if(run==null || run.id!=token.ToInt32()) return 0;
            int frame=Interlocked.Exchange(ref run.latest,0);
            if(frame>0) run.count++;
            return (double)frame/run.frames;
        }
        public int Updates {get {return current.count;}}
        public double Milliseconds {get {return (Stopwatch.GetTimestamp()-current.start)*1000.0/Stopwatch.Frequency;}}
        public void Stop() {current=null;}
        public void Dispose() {Stop();}
    }
}
