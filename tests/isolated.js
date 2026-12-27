// Use our temporary host name even when the main PocketView installation is running.
const fs=require('fs'),path=require('path');
module.exports=function copyExtension(name,origins=[]){
  const dir=path.resolve('build/'+name);
  fs.cpSync('extension',dir,{recursive:true});
  if(origins.length) {
    const m=JSON.parse(fs.readFileSync(dir+'/manifest.json'));
    m.host_permissions=origins;
    fs.writeFileSync(dir+'/manifest.json',JSON.stringify(m,null,2));
  }
  const host=process.env.PV_TEST_HOST;
  if(host) {
    if(!/^local\.pocketview\.test_[a-f0-9]+$/.test(host)) throw Error('Invalid test host name');
    const js=dir+'/worker.js';
    let source=fs.readFileSync(js,'utf8').replace('local.pocketview.bridge',host);
    // Keep the test popup clear of an existing always-on-top player on the right.
    if(process.env.PV_TEST_LEFT==='yes') {
      source=source.replace('a.x+a.w-width-24','a.x')
        .replace("native(s,'layout');","await chrome.windows.update(s.win,{left:info.area.x});native(s,'layout');");
    }
    fs.writeFileSync(js,source);
  } else if(process.env.HEADED) throw Error('Use native-edge.ps1 for native tests');
  return dir;
};
