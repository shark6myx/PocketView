// Optional public-site smoke test. No persistent profile, media downloads, or saved page content.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const dir=require('./isolated')('sites-extension',['https://www.bilibili.com/*','https://www.douyin.com/*']);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function run() {
  const cases=process.argv.slice(2);
  assert.ok(cases.length && cases.every(url=>/^https:\/\/www\.(bilibili|douyin)\.com\/video\//.test(url)),
    'Pass one or more public Bilibili or Douyin video URLs.');
  const ctx=await chromium.launchPersistentContext('',{
    channel:'msedge',headless:!process.env.HEADED,viewport:null,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--no-first-run','--disable-sync',
    '--no-default-browser-check','--disable-features=msEdgeFirstRunExperience,msEdgeRamp,msEdgeWelcomePage',
    '--window-size=1350,920','--mute-audio'],ignoreDefaultArgs:['--disable-extensions']
  });
  try {
    const w=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:6000});
    for (const url of cases){
      const p=await ctx.newPage();
      try {
        const stat=async()=>p.evaluate(()=>({size:[innerWidth,innerHeight],videos:[...document.querySelectorAll('video')].map(v=>({
          media:[v.videoWidth,v.videoHeight],display:[v.clientWidth,v.clientHeight],paused:v.paused,
          time:Math.round(v.currentTime*10)/10,top:v.matches(':popover-open'),ready:v.readyState
        })).slice(0,6),title:document.title.slice(0,50)}));
        console.log(url);
        const resp=await p.goto(url,{waitUntil:'domcontentloaded',timeout:18000});
        console.log('HTTP',resp?.status());
        await p.waitForFunction(()=>Array.from(document.querySelectorAll('video')).some(v=>v.videoWidth&&v.readyState>=2),{},{timeout:11000}).catch(()=>{});
        await wait(2200);
        const info=await stat();
        console.log('Initial',JSON.stringify(info));
        if (!info.videos.some(v=>v.media[0]>0)) {
          console.log('No playable video',await p.evaluate(()=>document.body.innerText.slice(0,80)));
          continue;
        }
        if (info.videos.every(v=>v.paused)) await p.evaluate(()=>[...document.querySelectorAll('video')].find(v=>v.videoWidth)?.play().catch(()=>{}));
        await wait(900);
        await w.evaluate(async host=>{
          const t=(await chrome.tabs.query({active:true})).find(t=>t.url?.includes(host));
          if(!t)throw Error('No tab');
          await queue(()=>start(t));
        },new URL(url).hostname);
        await wait(1500);
        console.log('Popup',JSON.stringify(await stat()),await w.evaluate(async()=>state && (await chrome.windows.get(state.win)).alwaysOnTop));
        await wait(1300);
        console.log('Advancing',JSON.stringify(await stat()));
        if (process.env.TEST_DANMAKU) {
          const inspect=()=>p.evaluate(()=>{
            const dm=document.querySelector('[data-pocket-comments]:popover-open');
            const bounds=dm?.getBoundingClientRect();
            const rows=dm?[...dm.querySelectorAll('.bili-danmaku-x-show,canvas,[role=comment]')]:[];
            const html=document.documentElement;
            return {open:!!dm, kind:dm?.className, size:bounds && [bounds.width,bounds.height],top:bounds?.top,
              bars:[innerWidth-html.clientWidth,innerHeight-html.clientHeight],
              site:document.querySelector('.bui-danmaku-switch-input')?.checked, items:dm?.childElementCount,
              visible:rows.filter(n=>{const b=n.getBoundingClientRect();return b.right>0 && b.left<innerWidth && b.bottom>0 && b.top<innerHeight && n.checkVisibility({opacityProperty:true,visibilityProperty:true})}).length};
          });
          const button=async()=>{
            const [x,y]=(await stat()).size;
            await p.mouse.move(x-82,y-33);await wait(150);await p.mouse.click(x-82,y-33);await wait(520);
          };
          const initial=await inspect();
          assert.ok(!initial.open);
          await button();
          const dm=await inspect();console.log('Comment layer',dm);assert.ok(dm.open);
          const viewport=(await stat()).size;
          assert.deepEqual(dm.bars,[0,0]);
          assert.ok(Math.abs(dm.size[0]-viewport[0])<1 && Math.abs(dm.top-12)<1 &&
            Math.abs(dm.size[1]+24-viewport[1])<1,'DM fits viewport between safe insets');
          let maxVisible=dm.visible;
          for(let step=0;step<10 && maxVisible===0;step++) {
            await wait(250);maxVisible=Math.max(maxVisible,(await inspect()).visible);
          }
          console.log('Peak sampled visible comments',maxVisible);
          await button();const off=await inspect();
          assert.ok(!off.open && off.site===initial.site);
          if(initial.site===true) {
            await p.evaluate(()=>document.querySelector('.bui-danmaku-switch-input').click());
            await wait(220);assert.equal((await inspect()).site,false);
            await button();assert.equal((await inspect()).site,true);
            await button();assert.equal((await inspect()).site,false);
            await p.evaluate(()=>document.querySelector('.bui-danmaku-switch-input').click());
            console.log('PASS restore native off');
          }
          console.log('PASS switch');
        }
        if(process.env.TEST_WHEEL && new URL(url).hostname==='www.douyin.com') {
          const original=new URL(p.url()).pathname;
          const switchOnce=async(dy,zone)=>{
            const [x,y]=(await stat()).size;
            if(zone==='top') await p.mouse.move(x-46,27);
            else await p.mouse.move(x/2,zone==='bottom'?y-33:y/2);
            await wait(180);
            await p.mouse.wheel(0,dy);
            const old=dy>0?original:null;
            await p.waitForFunction(({old,original})=>
              (old?location.pathname!==old:location.pathname===original)
                && [...document.querySelectorAll('video:popover-open')].some(v=>!v.paused && v.readyState>=2 && v.currentTime>0),
              {old,original},{timeout:7500});
            await wait(950);
            console.log(zone,dy>0?'DOWN':'UP',new URL(p.url()).pathname,JSON.stringify(await stat()));
            assert.ok((await stat()).videos.some(v=>v.top && !v.paused && v.time>0));
          };
          await switchOnce(120,'top');await switchOnce(-120,'bottom');
          await switchOnce(120,'middle');await switchOnce(-120,'middle');
          console.log('PASS wheel round trip');
        }
        if (await w.evaluate(()=>!!state)) {
          const size=(await stat()).size;
          await p.mouse.move(size[0]-46,27);
          await p.mouse.click(size[0]-46,27);await wait(820);
          const muted=await w.evaluate(async()=>state && (await chrome.tabs.get(state.tab)).mutedInfo);
          console.log('Fold',JSON.stringify(await stat()),muted);
          assert.ok(muted?.muted && (await stat()).videos.some(v=>v.top && v.paused));
          if(process.env.HEADED && !process.env.TEST_DANMAKU) {
            console.log(require('child_process').execFileSync('python',['tests/window.py','clickLiveBall'],{encoding:'utf8'}).trim());
          } else await w.evaluate(()=>queue(()=>toggle(state,false)));
          await wait(1200);
          console.log('Restore',JSON.stringify(await stat()));
          assert.ok((await stat()).videos.some(v=>v.top && !v.paused));
          assert.equal(await w.evaluate(async()=>(await chrome.tabs.get(state.tab)).mutedInfo.muted),false);
          await w.evaluate(()=>queue(()=>returnToBrowser(state)));await wait(850);
          console.log('Back',JSON.stringify(await stat()));
        }
      } catch(e) {console.log(e.message.slice(0,190));process.exitCode=1}
      finally {await p.close().catch(()=>{})}
    }
  } finally {await ctx.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
