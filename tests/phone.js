const {chromium}=require('playwright');
const {execFileSync}=require('child_process');
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const url='https://www.douyin.com/video/test-pocket';
const dir=require('./isolated')('phone-extension',['https://www.douyin.com/*']);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function native(what){
  const s=JSON.parse(execFileSync('python',['tests/window.py',what],{encoding:'utf8'}));
  console.log(what,JSON.stringify(s));return s;
}
async function run(){
  const ctx=await chromium.launchPersistentContext('',{channel:'msedge',headless:false,viewport:null,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--no-first-run','--disable-sync',
    '--disable-background-networking','--no-default-browser-check','--disable-features=msEdgeFirstRunExperience,msEdgeRamp,msEdgeWelcomePage',
    '--window-size=1120,835','--mute-audio','--autoplay-policy=no-user-gesture-required'],ignoreDefaultArgs:['--disable-extensions']});
  try {
    const p=ctx.pages()[0],w=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:5000});
    await ctx.route('**/*',route=>route.request().url()===url ? route.fulfill({path:'tests/fixture.html',contentType:'text/html'}) : route.abort());
    const home=await ctx.newPage();
    await home.goto('about:blank');
    await home.setContent('<style>body{background:#223454}</style>');
    await w.evaluate(async()=>chrome.windows.update((await chrome.windows.getCurrent()).id,{state:'maximized'}));
    await p.goto(url);await p.bringToFront();
    await p.waitForFunction(()=>movie.videoWidth&&!movie.paused);
    await p.evaluate(()=>{
      document.title='PocketView-Phone-Fixture';window.seq=0;
      for(const dir of ['next','prev']){
        const node=document.createElement('button');
        node.dataset.e2e='video-switch-'+dir+'-arrow';
        node.onclick=()=>{window.seq+=dir==='next'?1:-1;flip(seq!==0);history.replaceState({},'',location.pathname+'?test='+seq)};
        document.body.append(node);
      }
    });
    await w.evaluate(async url=>{const [t]=await chrome.tabs.query({url});await queue(()=>start(t))},url);
    await wait(800);
    const stats=async()=>({media:await p.evaluate(()=>({paused:movie.paused,position:movie.currentTime,seq,width:innerWidth,height:innerHeight})),
      muted:await w.evaluate(async()=>(await chrome.tabs.get(state.tab)).mutedInfo.muted)});
    let s=native('photo');
    assert.equal(s.shape,3);
    assert.ok(s.clip.every((n,i)=>Math.abs(n-s.view[i])<=3));
    await p.mouse.move(125,115);await p.mouse.wheel(0,120);await p.mouse.wheel(0,120);
    await wait(1200);let q=await stats();console.log('Next',q);
    assert.equal(q.media.seq,1);assert.ok(q.media.width>q.media.height);
    await p.mouse.wheel(0,-120);await wait(1200);
    q=await stats();console.log('Previous',q);
    assert.equal(q.media.seq,0);assert.ok(q.media.width<q.media.height);
    s=native('moveLT');
    assert.deepEqual(s.clip.slice(0,2),s.area.slice(0,2));
    s=native('moveMid');
    const prev=s.view;
    s=native('resize');assert.ok(s.view[2]-prev[2]>70);
    s=native('moveRB');
    assert.deepEqual(s.clip.slice(2),s.area.slice(2));
    const saved=s.view;
    await p.keyboard.press('Escape');await wait(600);
    s=native('photoBall');assert.ok(s.ball && s.iconic);
    q=await stats();console.log('Held',q);
    assert.ok(q.muted && q.media.paused);
    await p.evaluate(()=>movie.play().catch(()=>{}));await wait(200);
    assert.ok((await stats()).media.paused);
    s=native('dragball');assert.ok(s.iconic && s.ball[0]===s.area[0]);
    native('clickball');await wait(650);
    s=native('read');assert.ok(!s.iconic && !s.ball);assert.ok(s.clip.every((n,i)=>Math.abs(n-s.view[i])<=3));
    assert.ok(s.view.every((x,i)=>Math.abs(x-saved[i])<=2));
    const restored=await stats();console.log('Restored',restored);
    assert.ok(!restored.muted && !restored.media.paused && restored.media.position>q.media.position);
    await p.evaluate(()=>movie.pause());
    await w.evaluate(async()=>{await chrome.tabs.update(state.tab,{muted:true});await queue(()=>toggle(state,true))});
    await wait(480);native('clickball');await wait(600);
    q=await stats();console.log('Initially paused and muted',q);
    assert.ok(q.muted && q.media.paused);
    await w.evaluate(()=>queue(()=>returnToBrowser(state)));
    await wait(450);s=native('read');
    assert.ok(!s.ball && !s.iconic && s.shape!==3);
    console.log('PASS phone');
  } finally {await ctx.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
