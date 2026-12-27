// Reproduce nested players, virtualized feed cards and a decode gap without fetching media.
const {chromium}=require('playwright');
const {spawn,execFileSync}=require('child_process');
const assert=require('node:assert/strict');
const dir=require('./isolated')('recommend-extension',['https://www.douyin.com/*']);
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const url='https://www.douyin.com/?recommend=1&from_nav=1';
async function run(){
  const ctx=await chromium.launchPersistentContext('',{channel:'msedge',headless:false,viewport:null,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--no-first-run','--disable-sync',
    '--disable-background-networking','--no-default-browser-check','--disable-features=msEdgeFirstRunExperience,msEdgeRamp,msEdgeWelcomePage',
    '--window-size=1160,815','--mute-audio','--autoplay-policy=no-user-gesture-required'],ignoreDefaultArgs:['--disable-extensions']});
  try{
    const p=ctx.pages()[0],w=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:5000});
    await ctx.route('**/*',route=>route.request().url()===url?route.fulfill({path:'tests/fixture.html',contentType:'text/html'}):route.abort());
    await ctx.newPage();await p.goto(url);await p.bringToFront();
    await p.waitForFunction(()=>movie.videoWidth&&!movie.paused);
    await p.evaluate(()=>{
      document.title='PocketView-Phone-Fixture';
      document.body.style.background='#ff3030';
      document.head.insertAdjacentHTML('beforeend','<style>html{overflow:auto;scrollbar-gutter:stable;scrollbar-width:thin;scrollbar-color:#272933 #161823}body{min-width:920px;min-height:860px;place-content:start}::-webkit-scrollbar{width:10px;height:10px}</style>');
      ctx.fillText=()=>{};ctx.fill=()=>{};
      ctx.createLinearGradient=()=>({addColorStop(){}});
      const fill=ctx.fillRect.bind(ctx);
      ctx.fillRect=(...args)=>{ctx.fillStyle='#008c91';fill(...args)};
      draw();
      const a=movie.parentNode;
      a.dataset.e2e='feed-active-video';a.id='first';
      const b=document.createElement('section');b.id='second';b.hidden=true;b.dataset.e2e='feed-video';
      b.innerHTML='<div class="danmu" id="inactive"></div>';a.before(b);
      const wrap=document.createElement('div');
      wrap.className='xgplayer';wrap.style.height='100%';
      a.append(wrap);wrap.append(movie);
      window.addDm=(parent,cls,id)=>{
        const layer=document.createElement('div');layer.className=cls;layer.id=id;
        layer.innerHTML='<span data-danmu-id="example" style="position:absolute;top:0;left:918px;color:#008c91;white-space:nowrap;font:20px/24px Microsoft YaHei UI">示例弹幕</span>';
        parent.append(layer);
      };
      for(const d of ['next','prev']) {
        const arrow=document.createElement('button');arrow.dataset.e2e='video-switch-'+d+'-arrow';document.body.append(arrow);
        arrow.onclick=()=>{
          const wide=d==='next', from=wide?a:b, to=wide?b:a;
          const node=document.querySelector('video');
          node.pause();node.remove();
          from.hidden=true;from.dataset.e2e='feed-video';to.hidden=false;to.dataset.e2e='feed-active-video';
          to.innerHTML='<div class="basePlayerContainer" style="height:100%"><div class="xgplayer" style="height:100%"></div></div>';
          setTimeout(()=>{
            flip(wide);draw();const newVideo=document.createElement('video');
            to.querySelector('.xgplayer').append(newVideo);newVideo.srcObject=stream;newVideo.play();
          },150);
          setTimeout(()=>addDm(to,wide?'danmu':'unknown-row-container',wide?'dm2':'dm3'),430);
        };
      }
    });
    await w.evaluate(async url=>{const [t]=await chrome.tabs.query({url});await queue(()=>start(t))},url);
    await wait(980);
    const dim=()=>p.evaluate(()=>[innerWidth,innerHeight]);
    const press=async()=>{
      const [x,y]=await dim();await p.mouse.move(x-82,y-33);await wait(200);
      await p.mouse.click(x-82,y-33);await wait(280);
    };
    const current=()=>p.evaluate(()=>document.querySelector('[data-pocket-comments]:popover-open')?.id || null);
    const checkWindow=async(header=false)=>{
      const info=await p.evaluate(()=>{
        const html=document.documentElement, node=document.querySelector('[data-pocket-comments]:popover-open');
        return {bars:[innerWidth-html.clientWidth,innerHeight-html.clientHeight],extra:[html.scrollWidth-innerWidth,html.scrollHeight-innerHeight],
          first:node.firstElementChild.getBoundingClientRect().top};
      });
      const {rim}=JSON.parse(execFileSync('python',['tests/window.py','pixels'],{encoding:'utf8'}));
      console.log('Small window',info,'rim',rim);
      assert.ok(info.extra.every(n=>n>0),'Site needs both scrollbars');
      assert.deepEqual(info.bars,[0,0],'No viewport scrollbar gutters');
      assert.ok(Math.abs(info.first-(header?52:12))<1,'Top comment clears the rim and controls');
      assert.deepEqual(rim,[[1,1],[1,1],[1,1],[1,1]]);
    };
    await press();await wait(3300);
    assert.equal(await current(),null,'Inactive card ignored');
    await p.evaluate(()=>addDm(first,'danmu','dm1'));
    await wait(780);assert.equal(await current(),'dm1');
    assert.ok(await p.evaluate(()=>dm1.firstElementChild.getBoundingClientRect().x<innerWidth));
    await checkWindow();
    await p.mouse.move(120,20);await wait(180);await checkWindow(true);
    await p.mouse.move(120,140);await wait(180);await checkWindow();
    await press();assert.equal(await current(),null);
    assert.ok(await p.evaluate(()=>!dm1.hasAttribute('popover') && !dm1.firstElementChild.style.translate));
    await press();assert.equal(await current(),'dm1');
    await wait(2500);
    console.log('PASS late layer, stale row origin, inactive card and restore');
    for(const down of [true,false]) {
      const [width,height]=await dim();
      await p.mouse.move(width/2,height/2);await wait(300);
      const child=spawn('python',['tests/frames.py',down?'next':'previous','--verify'],{stdio:['ignore','pipe','inherit']});
      child.stdout.on('data',buf=>{
        console.log(buf.toString());
        if(buf.toString().includes('READY')) p.mouse.wheel(0,down?120:-120);
      });
      const code=await new Promise(resolve=>child.on('close',resolve));await wait(520);
      assert.equal(await current(),down?'dm2':'dm3');
      const [x,y]=await dim();
      console.log('New video',await current(),x,y);
      assert.ok(Math.abs(x/y-(down?16/9:9/16))<.02);
      assert.equal(code,0);
      await checkWindow();
    }
    await w.evaluate(()=>queue(()=>returnToBrowser(state)));await wait(300);
    assert.equal(await current(),null);
    assert.deepEqual(await p.evaluate(()=>{const css=getComputedStyle(document.documentElement);
      return [css.scrollbarWidth,css.scrollbarGutter,document.querySelector('[data-pocket-comments]')===null]}),['thin','stable',true]);
    console.log('PASS replacement, gap, aspect change, comment rebind');
  }finally {await ctx.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
