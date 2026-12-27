const {chromium}=require('playwright');
const {execFileSync}=require('child_process');
const assert=require('node:assert/strict');
const url='https://www.bilibili.com/video/pocketview-local';
const dir=require('./isolated')('transition-extension',['https://www.bilibili.com/*']);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const onLeft=process.env.PV_TEST_LEFT==='yes';
function borders(shot){
  const s=JSON.parse(execFileSync('python',['tests/window.py','pixels',...(shot?[shot]:[])],{encoding:'utf8'}));
  console.log('Pixels',s.maxRGB,'rim',JSON.stringify(s.rim),'clip',s.clip,'work area',s.area);
  assert.ok(s.maxRGB.every(n=>n<65),'No light line on the four sides');
  assert.deepEqual(s.rim,[[1,1],[1,1],[1,1],[1,1]],'Uniform one-pixel edge');
  return s;
}
async function run(){
  const ctx=await chromium.launchPersistentContext('',{channel:'msedge',headless:false,viewport:null,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--no-first-run','--disable-sync',
    '--disable-background-networking','--no-default-browser-check','--disable-features=msEdgeFirstRunExperience,msEdgeRamp,msEdgeWelcomePage',
    '--window-size=1160,815','--mute-audio','--autoplay-policy=no-user-gesture-required'],ignoreDefaultArgs:['--disable-extensions']});
  try {
    const p=ctx.pages()[0],w=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:5000});
    await ctx.route('**/*',route=>route.request().url()===url?route.fulfill({path:'tests/fixture.html',contentType:'text/html'}):route.abort());
    const home=await ctx.newPage();await home.goto('about:blank');await home.setContent('<title>PocketView-Backdrop</title><style>html,body{background:#172037;overflow:hidden;margin:0}</style>');
    if(process.env.TEST_FLASH) await w.evaluate(async()=>chrome.windows.update((await chrome.windows.getCurrent()).id,{state:'maximized'}));
    await p.goto(url);await p.bringToFront();
    await p.waitForFunction(()=>movie.videoWidth&&!movie.paused);
    await p.evaluate(()=>{
      document.title='PocketView-Phone-Fixture';
      const wrap=movie.parentElement;
      wrap.className='bpx-player-container';
      wrap.insertAdjacentHTML('beforeend','<div class="bpx-player-dm-switch"><input type="checkbox" class="bui-danmaku-switch-input"></div><div class="bpx-player-row-dm-wrap"><div class="bili-danmaku-x-show" style="position:absolute;left:10%;top:0;color:white;text-shadow:0 1px 3px black;font:600 17px Microsoft YaHei UI">这片晚霞好美</div><div style="position:absolute;right:10%;top:61%;color:#a4ffed;text-shadow:0 1px 3px #001;font:600 17px Microsoft YaHei UI">弹幕跟着画面一起播放</div></div>');
      window.samples=[];
      window.points=[];
      addEventListener('pointermove',e=>points.push([e.clientX,e.clientY,e.screenX,e.screenY,innerWidth,innerHeight]),true);
      addEventListener('resize',()=>samples.push([Math.round(performance.now()),innerWidth,innerHeight,screenX,outerWidth]));
    });
    await w.evaluate(async url=>{const [t]=await chrome.tabs.query({url});await queue(()=>start(t))},url);
    await sleep(1000);
    console.log('Native motion support',await w.evaluate(()=>motionReady),'OS prefers reduced motion',await p.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches));
    assert.ok(await w.evaluate(()=>motionReady));
    await w.evaluate(()=>{
      globalThis.animations=[];
      port.onMessage.addListener(m=>{if(m.op==='animation')animations.push(m)});
    });
    const dim=()=>p.evaluate(()=>[innerWidth,innerHeight]);
    const stretch=async(edge,delta,ratio)=>{
      const [w0,h0]=await dim();
      const dx=edge.length===1?5:14;
      const x=edge.includes('w')?(onLeft?w0-dx:dx):w0/2;
      const y=edge.includes('s')?h0-(edge.length===1?5:14):h0/2;
      await p.mouse.move(x,y);await sleep(60);await p.mouse.down();
      for(let i=1;i<=8;i++) {
        await p.mouse.move(x+(edge.includes('w')?(onLeft?1:-1)*delta*i/8:0),y+(edge.includes('s')?delta*i/8:0));
        await sleep(15);
      }
      await p.mouse.up();await sleep(350);
      const [w,h]=await dim();
      console.log('Stretch',edge,delta,w0,h0,'to',w,h);
      assert.ok((w-w0)*Math.sign(delta)>4 && (h-h0)*Math.sign(delta)>4,'Both dimensions follow');
      assert.ok(Math.abs(w-h*ratio)<4,'Player kept media aspect ratio');
      const s=borders(),side=onLeft?0:2;assert.ok(Math.abs(s.clip[side]-s.area[side])<4,'Dock retained');
    };
    const checkZone=async(x,y,expected)=>{
      await p.mouse.move(x,y);await sleep(210);
      const visible=await w.evaluate(async()=> (await chrome.scripting.executeScript({
        target:{tabId:state.tab},func:()=>{
          const r=chrome.dom.openOrClosedShadowRoot(document.getElementById('pocketview-toolbar'));
          return ['header','footer'].map(q=>{
            const css=getComputedStyle(r.querySelector(q));
            return css.visibility==='visible' && +css.opacity>.95;
          });
        }
      }))[0].result);
      console.log('Hover',x,y,'header/footer',visible);
      if(visible.some((v,i)=>expected[i]!==v)) console.log(await p.evaluate(()=>points.slice(-8)));
      assert.deepEqual(visible,expected);
    };
    const press=async()=>{
      const [width,height]=await dim();
      await checkZone(width-82,height-33,[false,true]);
      await p.mouse.click(width-82,height-33);await sleep(260);
    };
    const comment=()=>p.evaluate(()=>[!!document.querySelector('[data-pocket-comments]:popover-open'),document.querySelector('.bui-danmaku-switch-input').checked]);
    const trace=async(direction)=>{
      const before=await w.evaluate(()=>animations.length);
      await p.evaluate(r=>{samples.length=0;flip(r)},direction);await sleep(970);
      const x=await p.evaluate(()=>samples);
      const seq=x.map(([t,w,h,left,outer])=>[t-x[0][0],w,h,onLeft?left:left+outer]);
      console.log('Transition',JSON.stringify(seq));
      const stats=await w.evaluate(()=>animations.at(-1));
      console.log('Native animation',stats);
      assert.equal(await w.evaluate(()=>animations.length),before+1);
      assert.equal(stats.target,stats.refresh>=120?120:60);
      assert.ok(stats.updates>=stats.target/4);
      assert.ok(stats.sources>1,'The preview received fresh Edge frames');
      assert.ok(seq.length>0 && seq.length<=3,'Single Edge resize after preview');
      for(let i=1;i<seq.length;i++){
        const sign=direction?1:-1;
        assert.ok(sign*(seq[i][1]-seq[i-1][1])>=-2 && sign*(seq[i-1][2]-seq[i][2])>=-2,'No reversal');
      }
      const anchors=seq.map(s=>s[3]);assert.ok(Math.max(...anchors)-Math.min(...anchors)<=3,'anchored');
      const [width,height]=await dim();
      assert.ok(Math.abs(width/height-(direction?16/9:9/16))<.025);
      assert.deepEqual(await comment(),[true,true]);
    };
    await p.emulateMedia({reducedMotion:'no-preference'});
    const start=borders();
    if(process.env.TEST_FLASH) {
      await home.bringToFront();
      await home.evaluate(()=>{document.title='PocketView-Backdrop'});
      await w.evaluate(async()=>chrome.windows.update(state.home,{state:'maximized'}));
      await sleep(350);
      await p.bringToFront();
      await p.evaluate(()=>{
        document.body.style.background='#ff3030';
        ctx.fillText=()=>{};ctx.fill=()=>{};
        ctx.createLinearGradient=()=>({addColorStop(){}});
        const fill=ctx.fillRect.bind(ctx);
        ctx.fillRect=(...args)=>{ctx.fillStyle='#008c91';fill(...args)};
      });
      await p.mouse.move(125,160);await sleep(380);
      const drag=async()=>{
        const [width,height]=await dim(), startX=onLeft?width-5:5;
        await p.mouse.move(startX,height/2);await p.mouse.down();
        for(let i=1;i<=18;i++) {await p.mouse.move(startX+(onLeft?i:-i)*6,height/2);await sleep(12)}
        await p.mouse.up();
      };
      const reverse=()=>p.evaluate(()=>{
        flip(true);draw();
        setTimeout(()=>{flip(false);draw()},240);
      });
      for(const turn of ['wide','tall','reverse','drag']) {
        console.log('Check motion',turn);
        const before=await w.evaluate(()=>animations.length);
        const opts=['tests/frames.py',turn];
        if(process.env.TEST_FLASH==='sample') opts.push('--preview');
        if(process.env.TEST_FLASH==='verify') opts.push('--verify');
        const child=require('child_process').spawn('python',opts,{stdio:['ignore','pipe','inherit']});
        let action;
        child.stdout.on('data',buf=>{
          console.log(buf.toString());
          if(buf.toString().includes('READY')) action=turn==='drag'?drag():turn==='reverse'?reverse():
            p.evaluate(r=>{flip(r);draw()},turn==='wide');
        });
        assert.equal(await new Promise(resolve=>child.on('close',resolve)),0);
        await action;
        if(turn!=='drag') {
          const stats=await w.evaluate(()=>animations.at(-1));
          console.log(stats);
          assert.equal(await w.evaluate(()=>animations.length),before+1);
          assert.ok(stats.sources>1 && stats.updates>=stats.target/4);
        }
        const done=borders();
        if(turn==='reverse') assert.ok(done.clip.every((x,i)=>Math.abs(x-start.clip[i])<5));
        if(turn==='drag') assert.ok(done.clip[2]-done.clip[0]>start.clip[2]-start.clip[0]+90);
      }
      await w.evaluate(()=>queue(()=>returnToBrowser(state)));
      return;
    }
    const [pw,ph]=await dim();
    await checkZone(pw*.5,4,[true,false]);
    await checkZone(pw*.5,ph-31,[false,true]);
    await checkZone(pw*.5,ph*.5,[false,false]);
    borders('clean042');
    await p.mouse.click(pw*.5,ph*.5);
    await checkZone(pw*.5,ph*.45,[false,false]);
    assert.ok(await p.evaluate(()=>movie.paused));
    await p.mouse.click(pw*.5,ph*.5);
    await checkZone(92,25,[true,false]);
    await checkZone(-4,-4,[false,false]);
    assert.deepEqual(await comment(),[false,false]);
    await press();assert.deepEqual(await comment(),[true,true]);
    await checkZone(92,25,[true,false]);
    borders('portrait042');
    await trace(true);borders();
    const [width,height]=await dim();
    await checkZone(width-46,27,[true,false]);
    await checkZone(width*.5,height*.5,[false,false]);
    borders('comments042');
    await checkZone(width*.65,height-33,[false,true]);
    borders('landscape042');
    await trace(false);borders();
    await press();assert.deepEqual(await comment(),[false,false]);
    await p.evaluate(()=>{samples.length=0;flip(true);setTimeout(()=>flip(false),240)});
    await sleep(1150);const interrupted=await p.evaluate(()=>samples);
    console.log('Interrupted transition',interrupted.length,await dim());
    assert.ok(interrupted.length<=3);
    assert.ok(await w.evaluate(()=>animations.length===3 && animations[2].updates>10));
    const after=borders();
    assert.ok(after.clip.every((x,i)=>Math.abs(x-start.clip[i])<5),'size and dock preserved');
    for(const side of ['w','s','sw']) {
      await stretch(side,40,9/16);
      await stretch(side,-40,9/16);
    }
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.evaluate(()=>{samples.length=0;flip(true)});await sleep(800);
    const skipped=await p.evaluate(()=>samples.length);
    console.log('Reduced motion',skipped);
    assert.ok(skipped>0 && skipped<5);
    await stretch('s',48,16/9);await stretch('s',-48,16/9);
    await p.evaluate(()=>{flip(true);canvas.width=720;draw()});await sleep(620);
    await stretch('w',44,1);await stretch('w',-44,1);
    // Emulate an Edge render that never supplies the expected border. The
    // host must fall back to a single resize and leave the real player usable.
    await p.emulateMedia({reducedMotion:'no-preference'});
    const setRim=color=>w.evaluate(async color=>chrome.scripting.executeScript({
      target:{tabId:state.tab},args:[color],func:color=>{
        const root=chrome.dom.openOrClosedShadowRoot(document.getElementById('pocketview-toolbar'));
        root.querySelector('.rim').style.borderColor=color;
      }
    }),color);
    const beforeFallback=await w.evaluate(()=>animations.length);
    await setRim('#345678');await sleep(120);
    try {
      await p.evaluate(()=>{flip(false);draw()});await sleep(820);
      const [x,y]=await dim();
      assert.ok(Math.abs(x/y-9/16)<.025);
      assert.equal(await w.evaluate(()=>animations.length),beforeFallback);
    } finally {await setRim('')}
    await sleep(150);borders();
    await press();assert.deepEqual(await comment(),[true,true]);
    await trace(true);borders();
    console.log('PASS missing preview fallback and recovery');
    await w.evaluate(()=>queue(()=>returnToBrowser(state)));await sleep(300);
    assert.deepEqual(await comment(),[false,false]);
    assert.equal(await p.evaluate(()=>document.querySelector('.bpx-player-row-dm-wrap').hasAttribute('popover')),false);
    console.log('PASS transitions + native edge pixels + comment restore');
  }finally{await ctx.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
