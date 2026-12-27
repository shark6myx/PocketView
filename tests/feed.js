// Test the recommendation feed with a temporary profile. No media or comment text is saved.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const dir=require('./isolated')('feed-extension',['https://www.douyin.com/*']);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function run() {
  const ctx=await chromium.launchPersistentContext('',{channel:'msedge',headless:false,viewport:null,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--no-first-run','--disable-sync',
    '--no-default-browser-check','--disable-features=msEdgeFirstRunExperience,msEdgeRamp,msEdgeWelcomePage',
    '--window-size=1360,910','--mute-audio'],ignoreDefaultArgs:['--disable-extensions']});
  try {
    const w=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:6000});
    const p=await ctx.newPage();
    await p.goto('https://www.douyin.com/?recommend=1&from_nav=1',{waitUntil:'domcontentloaded',timeout:22000});
    await p.waitForFunction(()=>document.querySelector('[data-e2e=feed-active-video] video')?.readyState>=2,null,{timeout:12000});
    const read=()=>p.evaluate(()=>{
      const card=document.querySelector('[data-e2e=feed-active-video]');
      const v=document.querySelector('video:popover-open')||card?.querySelector('video');
      const dm=card?.querySelector('.danmu'), lifted=document.querySelector('[data-pocket-comments]:popover-open');
      const rect=lifted?.getBoundingClientRect();
      const rows=lifted?[...lifted.querySelectorAll('[data-danmu-id]')]:[];
      const html=document.documentElement;
      return {size:[innerWidth,innerHeight],bars:[innerWidth-html.clientWidth,innerHeight-html.clientHeight],
        commentsY:rect?.top,firstY:rows.length?Math.min(...rows.map(n=>n.getBoundingClientRect().top)):null,
        media:[v?.videoWidth,v?.videoHeight],paused:v?.paused,top:v?.matches(':popover-open'),playingCard:card?.contains(v),
        oldSelector:!!v?.closest('.xgplayer')?.querySelector('.danmu'),inCard:!!dm,items:dm?.childElementCount,own:!!lifted&&card?.contains(lifted),open:!!lifted,rect:rect&&[rect.width,rect.height],
        visible:rows.filter(n=>{const r=n.getBoundingClientRect();return r.width>0&&r.height>0&&r.right>0&&r.left<innerWidth&&r.top<innerHeight&&r.bottom>0&&n.checkVisibility({opacityProperty:true,visibilityProperty:true})}).length, other:!!document.querySelector('[data-e2e=feed-video] [data-pocket-comments]')};
    });
    const press=async()=>{
      const {size:[x,y]}=await read();
      await p.mouse.move(x-82,y-33);await wait(230);await p.mouse.click(x-82,y-33);await wait(600);
    };
    const inspect=async label=>console.log(label,JSON.stringify(await read()));
    await wait(3000);
    // Dismiss only the optional sign-in suggestion in the disposable test profile.
    const close=p.locator('.douyin_login_new_class svg[viewBox="0 0 37 36"]').first();
    await close.waitFor({state:'visible',timeout:4000}).catch(()=>{});
    if(await close.isVisible()) {await close.click({timeout:2600});await wait(700);console.log('Dismissed optional sign-in');}
    if(await p.locator('.recommend-guide-mask').first().isVisible()){
      await p.mouse.move(560,365);await p.mouse.wheel(0,120);await wait(1400);
    }
    const pageInfo=()=>p.evaluate(()=>({
      login:!!document.querySelector('.douyin_login_new_class')?.clientWidth,
      guide:!!document.querySelector('.recommend-guide-mask')?.clientWidth,
      index:document.querySelector('[data-e2e=feed-active-video]')?.className?.match(/video_\d+/)?.[0],
      options:[...document.querySelectorAll('[data-e2e=video-switch-next-arrow]')].map(n=>n.className)
    }));
    console.log('Start page',await pageInfo());
    await p.keyboard.press('ArrowDown');await wait(1900);
    console.log('After native key',await pageInfo());
    await inspect('Before');
    await w.evaluate(async()=>{const t=(await chrome.tabs.query({active:true})).find(t=>t.url?.includes('douyin.com'));await queue(()=>start(t))});
    await wait(1300);await inspect('Popup');
    await press();await inspect('Enabled');
    const cases=[];
    let switches=0;
    for(let i=0;i<3;i++) {
      let result=await read();
      for(let j=0;j<9&&!result.visible;j++){await wait(270);result=await read()}
      console.log('Sample',i,JSON.stringify(result));cases.push(result);
      if(i===2) break;
      await p.evaluate(()=>{
        window.previousCard=document.querySelector('[data-e2e=feed-active-video]');
        window.previousMovie=previousCard?.querySelector('video');
        window.previousSrc=previousMovie?.currentSrc;
      });
      await p.mouse.move(result.size[0]/2,result.size[1]/2);await p.mouse.wheel(0,i===0?120:-120);
      await p.waitForFunction(()=>{const a=document.querySelector('[data-e2e=feed-active-video]');const v=a?.querySelector('video:popover-open');return a && v && (a!==previousCard||v!==previousMovie||v.currentSrc!==previousSrc)&&v.readyState>=2},null,{timeout:5900}).then(()=>switches++).catch(()=>console.log('No switch'));
      await wait(1000);console.log('After wheel',await pageInfo());
    }
    if((await read()).open) await press();
    await inspect('Off');
    assert.equal((await read()).open,false);
    await w.evaluate(()=>queue(()=>returnToBrowser(state)));await wait(500);
    await inspect('Return');
    assert.ok(cases.some(s=>s.own),'Could not attach current feed layer');
    assert.ok(cases.every(s=>!s.other && (!s.inCard||s.own)),'Wrong feed card');
    assert.ok(cases.every(s=>s.bars.every(n=>n===0)),'Unexpected scrollbar gap');
    assert.ok(cases.every(s=>!s.open || (s.commentsY>=11 && (s.firstY===null || s.firstY>=10))),'First row too close to edge');
    console.log('Peak visible elements',Math.max(...cases.map(s=>s.visible)));
    console.log('Switches',switches);
    assert.equal(switches,2,'Expected a round trip');
    assert.ok(cases.some(s=>s.visible>0),'No visible comments in these samples');
    console.log('PASS feed');
  } finally {await ctx.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
