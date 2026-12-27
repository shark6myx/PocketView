const {chromium}=require('playwright');
const {execFileSync}=require('child_process');
const path=require('path'),assert=require('assert/strict');
const dir=require('./isolated')('shortcut-extension'),wait=ms=>new Promise(r=>setTimeout(r,ms));
const url='https://www.douyin.com/video/test-pocket';
const gesture=mode=>execFileSync('python',['tests/shortcut.py',mode],{encoding:'utf8'}).trim();
async function test(){
  const ctx=await chromium.launchPersistentContext('',{channel:'msedge',headless:false,viewport:null,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--no-first-run','--disable-sync',
      '--no-default-browser-check','--disable-features=msEdgeFirstRunExperience,msEdgeRamp,msEdgeWelcomePage',
      '--window-size=1100,800','--mute-audio','--autoplay-policy=no-user-gesture-required'],
    ignoreDefaultArgs:['--disable-extensions']});
  try {
    const p=ctx.pages()[0];
    const w=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:5000});
    await ctx.route('**/*',route=>route.request().url()===url ? route.fulfill({path:'tests/fixture.html',contentType:'text/html'}) : route.abort());
    await p.goto(url);await p.bringToFront();
    await p.waitForFunction(()=>movie.videoWidth && !movie.paused);
    await p.evaluate(()=>{document.title='PocketView-Shortcut-Fixture'});
    await wait(600);
    const before=await p.evaluate(()=>[outerWidth,outerHeight]);
    console.log('Permissions',await w.evaluate(()=>chrome.permissions.getAll()));
    const stateNow=async()=>w.evaluate(async()=>{
      await serial;
      if(!state) return null;
      const t=await chrome.tabs.get(state.tab);
      const win=await chrome.windows.get(state.win);
      return {folded:state.folded,muted:t.mutedInfo.muted,state:win.state,top:win.alwaysOnTop,port:!!port};
    });
    await p.keyboard.press('Alt+Shift+v');
    await wait(1200);
    let s=await stateNow();
    if(!s) {console.log(gesture('enter'));await wait(1300);s=await stateNow()}
    console.log('Opened',s);
    assert.ok(s?.top && s.port);
    const top=await p.evaluate(()=>[innerWidth,innerHeight,movie.currentTime]);
    console.log('Size',top);
    console.log(gesture('toggle')); await wait(750);s=await stateNow(); console.log('Fold',s);
    assert.ok(s.folded && s.muted && await p.evaluate(()=>movie.paused));
    console.log(gesture('toggle')); await wait(700);s=await stateNow(); console.log('Unfold',s);
    assert.ok(!s.folded && !s.muted && !await p.evaluate(()=>movie.paused));
    // Check the OS shortcut after the host has confirmed that RegisterHotKey succeeded.
    await p.bringToFront();await wait(320);
    console.log(gesture('keys'));await wait(850);
    s=await stateNow();console.log('Ctrl+Alt+H',s);
    assert.ok(s.folded && s.muted && await p.evaluate(()=>movie.paused));
    console.log(gesture('toggle'));await wait(710);
    await p.keyboard.press('Escape'); await wait(650);
    assert.ok((await stateNow()).folded);
    await w.evaluate(()=>chrome.windows.update(state.win,{state:'normal',focused:true}));await wait(650);
    s=await stateNow();console.log('Taskbar restore',s);
    assert.ok(!s.folded && !s.muted);
    await w.evaluate(()=>chrome.windows.update(state.win,{state:'minimized'})); await wait(850);
    s=await stateNow();console.log('Title bar minimize',s);
    assert.ok(s.folded && s.muted);
    console.log(gesture('toggle')); await wait(700);
    const dims=await p.evaluate(()=>[innerWidth,innerHeight]);
    await p.mouse.move(dims[0]-130,25);
    await p.mouse.click(dims[0]-130,25);await wait(950);
    console.log('Back to browser',await stateNow(), await p.evaluate(()=>[movie.paused,!!document.querySelector('video:popover-open'),movie.currentTime]));
    assert.equal(await stateNow(),null);
    const after=await p.evaluate(()=>[outerWidth,outerHeight]);
    console.log('Window dimensions',before,after);
    assert.ok(before.every((n,i)=>Math.abs(n-after[i])<10));
    console.log('PASS production manifest');
  } finally {await ctx.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
