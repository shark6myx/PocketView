using System;
using System.Diagnostics;
using System.Windows.Forms;
using PocketView;

// Drive the same native message pump as the app, without changing the user's display mode.
sealed class ClockTest : NativeWindow {
    FrameClock clock;
    int last;
    double ratio;
    Exception failure;
    protected override void WndProc(ref Message m) {
        if(m.Msg!=FrameClock.Message) {base.WndProc(ref m);return;}
        double t=clock.Take(m.WParam);
        if(t==0) return;
        if(t<=ratio || t>1) failure=new Exception("Non-monotonic progress");
        ratio=t;
        if(t==1) {
            last=clock.Updates;
            Console.WriteLine("{0} native ticks, elapsed {1:0.0} ms",last,clock.Milliseconds);
            clock.Stop();
            Application.ExitThread();
        }
    }
    void Check(int refresh,int target) {
        Console.Write("Mode {0} Hz, target {1} fps: ",refresh,FrameClock.Target(refresh));
        if(FrameClock.Target(refresh)!=target) throw new Exception("Wrong tier");
        ratio=0;
        using(var timeout=new Timer {Interval=3000}) {
            timeout.Tick+=(sender,e)=>Application.ExitThread();
            timeout.Start();
            clock.Start(refresh);
            Application.Run();
        }
        if(failure!=null) throw failure;
        if(ratio!=1 || last<target/4 || last>target/3) throw new Exception("Clock timing");
    }
    [STAThread] static void Main() {
        ClockTest t=new ClockTest();
        t.CreateHandle(new CreateParams{Parent=new IntPtr(-3)});
        using(t.clock=new FrameClock(t.Handle)) {
            Console.WriteLine("Active primary monitor: {0} Hz",FrameClock.Refresh(Screen.PrimaryScreen.DeviceName));
            t.Check(0,60); t.Check(60,60); t.Check(119,60);
            t.Check(120,120); t.Check(144,120); t.Check(300,120);
        }
        t.DestroyHandle();
        Console.WriteLine("PASS");
    }
}
