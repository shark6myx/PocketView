const {chromium}=require('playwright');
const path=require('path'),fs=require('fs'),assert=require('assert/strict');
const headed=!!process.env.HEADED;
const url='https://www.bilibili.com/video/test-pocket';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const dir=require('./isolated')('edge-extension',['https://www.bilibili.com/*','https://www.douyin.com/*']);
async function test() {
  const ctx=await chromium.launchPersistentContext('',{
    channel:'msedge',headless:!headed,viewport:null,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--no-first-run','--disable-sync','--disable-background-networking',
    '--no-default-browser-check','--disable-features=msEdgeFirstRunExperience,msEdgeRamp,msEdgeWelcomePage',
    '--autoplay-policy=no-user-gesture-required','--window-size=1100,800','--mute-audio'],
    ignoreDefaultArgs:['--disable-extensions']
  });
  try {
    const p=ctx.pages()[0];
    const w=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:6000});
    assert.equal(w.url(),'chrome-extension://ekjiepakccoakbbhmgngpjnfdkjahgjf/worker.js');
    ctx.on('console',msg=>{if(msg.type()==='warning'||msg.type()==='error')console.log('Edge:',msg.text().slice(0,180))});
    ctx.on('weberror',e=>console.log('error',String(e.error())));
    // Intercept locally. No traffic from either actual site is used by this test.
    await ctx.route('**/*',route=>route.request().url()===url ? route.fulfill({path:'tests/fixture.html',contentType:'text/html'}) : route.abort());
    await ctx.newPage();
    await p.goto(url);
    await p.bringToFront();
    await p.waitForFunction(()=>movie.videoWidth>0 && !movie.paused);
    const state=async()=>w.evaluate(async()=>{
      await serial;
      if(!state) return null;
      const t=await chrome.tabs.get(state.tab);
      const win=await chrome.windows.get(state.win);
      return {folded:state.folded,tab:t.id,muted:t.mutedInfo,window:win.state,top:win.alwaysOnTop,winId:win.id,width:win.width,height:win.height,port:!!port};
    });
    const click=async()=>w.evaluate(async url=>{
      const [t]=await chrome.tabs.query({url});
      await queue(()=>start(t));
    },url);
    const stats=()=>p.evaluate(()=>({w:innerWidth,h:innerHeight,paused:movie.paused,ratio:movie.videoWidth/movie.videoHeight,
      current:movie.currentTime,source:movie.srcObject===stream,pop:movie.matches(':popover-open'),title:document.title,toolbar:!!document.getElementById('pocketview-toolbar')}));
    const base=await w.evaluate(async url=>(await chrome.tabs.query({url}))[0],url);
    console.log('Initial',await stats());
    await click();await sleep(900);
    let s=await state(),v=await stats();
    console.log('Portrait',s,v);
    if(headed) assert.ok(s?.top && s?.port,'native host and pin');
    assert.ok(s);assert.equal(s.tab,base.id);assert.notEqual(s.winId,base.windowId);
    assert.ok(v.pop && v.toolbar && v.source && !v.paused);
    if(headed) assert.ok(Math.abs(v.w/v.h-9/16)<.03);
    await p.mouse.move(75,26);await sleep(200);
    await p.screenshot({path:'build/portrait.png'});
    await p.evaluate(()=>flip(true));await sleep(1450);
    await p.mouse.move(80,30);await sleep(300);
    v=await stats();console.log('Landscape',await state(),v);
    await p.screenshot({path:'build/landscape.png'});
    assert.ok(Math.abs(v.w/v.h-16/9)<.05);
    if(headed) {
      await w.evaluate(()=>chrome.windows.update(state.win,{width:780,height:640,left:100,top:105}));
      await sleep(550);
      const resized=await p.evaluate(()=>[movie.clientWidth,movie.clientHeight,innerWidth,innerHeight,getComputedStyle(movie).objectFit,screenX,screenY]);
      console.log('Resized/moved',resized);
      assert.equal(resized[0],resized[2]);
      assert.equal(resized[1],resized[3]);
      assert.equal(resized[4],'cover');
      assert.ok(Math.abs(resized[5]-100)<15 && Math.abs(resized[6]-105)<15);
      await p.mouse.move(resized[2]-197,27);
      await p.mouse.click(resized[2]-197,27);await sleep(650);
      v=await stats();
      console.log('Refit',v.w,v.h);
      assert.ok(Math.abs(v.w/v.h-16/9)<.04);
      await p.evaluate(()=>{
        const old=movie, replacement=document.createElement('video');
        old.pause();replacement.id='movie';old.replaceWith(replacement);flip(false);
        replacement.srcObject=stream;
        return replacement.play();
      });
      await sleep(1400);
      v=await stats();
      console.log('Replaced player',v);
      assert.ok(v.pop && !v.paused && Math.abs(v.w/v.h-9/16)<.03);
      await p.mouse.move(v.w-48,26);
    }
    await p.mouse.click(v.w-48,26);await sleep(850);
    s=await state();v=await stats();console.log('Fold',s,v);
    assert.ok(s.folded && s.muted.muted && v.paused);
    await p.evaluate(()=>{movie.play().catch(()=>{})});await sleep(200);
    assert.ok((await stats()).paused,'auto restart blocked');
    await w.evaluate(()=>queue(()=>toggle(state,false)));await sleep(500);
    s=await state();v=await stats();console.log('Restore',s,v);
    assert.ok(!s.folded && !s.muted.muted && !v.paused);
    await p.evaluate(()=>movie.pause());
    await w.evaluate(async()=>{await chrome.tabs.update(state.tab,{muted:true});await queue(()=>toggle(state,true))});
    await sleep(350);
    await w.evaluate(()=>queue(()=>toggle(state,false)));await sleep(400);
    assert.ok((await state()).muted.muted && (await stats()).paused,'previous state retained');
    console.log('Previously paused + muted preserved');
    await p.mouse.move(v.w-126,28);await p.mouse.click(v.w-126,28);await sleep(650);
    const back=await w.evaluate(async url=>(await chrome.tabs.query({url}))[0],url);
    console.log('Return',await state(),await stats());
    assert.equal(back.windowId,base.windowId);assert.equal(back.index,base.index);
    assert.equal(await state(),null);assert.ok(!(await stats()).pop && !(await stats()).toolbar);
    console.log('PASS');
  } finally {await ctx.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
