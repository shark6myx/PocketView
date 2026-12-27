using System;
using System.IO;
using System.Drawing;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;
class CheckSetup {
    [STAThread] static void Main(string[] args) {
        var assembly=Assembly.LoadFrom(Path.GetFullPath("dist/PocketView-0.4.1.exe"));
        if(assembly.GetManifestResourceNames().Length!=Directory.GetFiles("extension").Length)
            throw new Exception("Unexpected embedded resource count");
        foreach(string file in Directory.GetFiles("extension")) {
            using (var src=assembly.GetManifestResourceStream(Path.GetFileName(file)))
            using (var bytes=new MemoryStream()) {
                if(src==null) throw new Exception("Missing resource: "+file);
                src.CopyTo(bytes);
                if(!System.Linq.Enumerable.SequenceEqual(File.ReadAllBytes(file),bytes.ToArray())) throw new Exception(file);
            }
        }
        Console.WriteLine("Embedded resources match extension source, version "+assembly.GetName().Version);
        if(args.Length==1 && args[0]=="--resources-only") return;
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var form=(Form)Activator.CreateInstance(assembly.GetType("PocketView.Setup"))) {
            form.StartPosition=FormStartPosition.Manual; form.Location=new Point(-3000,-3000);form.ShowInTaskbar=false;form.Show();Application.DoEvents();
            using (var bmp=new Bitmap(form.Width,form.Height)) {
                form.DrawToBitmap(bmp,new Rectangle(0,0,form.Width,form.Height));
                bmp.Save("build/setup.png",System.Drawing.Imaging.ImageFormat.Png);
            }
        }
        if(Environment.GetEnvironmentVariable("PV_TEST_ASSETS_ONLY")=="yes") return;
        var program=assembly.GetType("PocketView.Program");
        const BindingFlags flags=BindingFlags.Static|BindingFlags.NonPublic;
        var temp=Path.GetFullPath("build/test-install");
        // Test an isolated copy of the setup routine without changing a pre-existing registration.
        using (var k=Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Edge\NativeMessagingHosts\local.pocketview.bridge")) {
            if(k!=null) {Console.WriteLine("Skip install test: existing registration");return;}
        }
        if(Directory.Exists(temp)) throw new Exception("Existing test directory");
        program.GetField("Home",flags).SetValue(null,temp);
        program.GetField("Extension",flags).SetValue(null,Path.Combine(temp,"extension"));
        program.GetField("Manifest",flags).SetValue(null,Path.Combine(temp,"host.json"));
        program.GetField("App",flags).SetValue(null,Path.Combine(temp,"PocketView.exe"));
        try {
            program.GetMethod("Install").Invoke(null,null);
            if(!(bool)program.GetMethod("Ready").Invoke(null,null)) throw new Exception("Ready");
            foreach(string file in Directory.GetFiles("extension")) {
                if(!System.Linq.Enumerable.SequenceEqual(File.ReadAllBytes(file),File.ReadAllBytes(Path.Combine(temp,"extension",Path.GetFileName(file))))) throw new Exception(file);
            }
            Console.WriteLine("Setup, registry and all embedded assets OK");
        } finally {
            program.GetMethod("Remove").Invoke(null,null);
        }
        if(Directory.Exists(temp)) throw new Exception("Uninstall");
        Console.WriteLine("Cleanup OK");
    }
}
