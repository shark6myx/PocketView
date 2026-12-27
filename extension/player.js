(() => {
  if (globalThis.__pocketView) return;
  globalThis.__pocketView=true;
  let current, layer, shield, root, menu, poll, labelTimer, oldTitle, tag, lastRatio=0;
  let active=false, held=false, wasPlaying=false, previous, marker, markerTimer, signal;
  const byId=id=>root.getElementById(id);
  const douyin=/(^|\.)douyin\.com$/i.test(location.hostname);
  let phone=false, gesture, pendingFrame, wheelStamp=0, wheelDelta=0, wheelLock=0, checkSwitch;
  const activeCard='[data-e2e="feed-active-video"]';
  const cardSelector=activeCard+',[data-e2e="feed-video"],.sliderVideo,.dySwiperSlide,.feed-item';
  let showComments=false, comments, nativeToggle, pendingComments=0,commentScope;
  const correctedRows=new Map();
  let outgoing,frameTimeout,frame;
  const post=(op,data={})=>chrome.runtime.sendMessage({op,...data}).catch(()=>{if(active) leave()});
  const videos=()=>Array.from(document.querySelectorAll('video'));
  const ratio=v=>v?.videoHeight ? v.videoWidth/v.videoHeight : 0;
  function best() {
    let best=null, max=0;
    for(const v of videos()) {
      if (!ratio(v) || v.readyState<1 || v.error) continue;
      const b=v.getBoundingClientRect(), c=getComputedStyle(v);
      const w=Math.min(innerWidth,b.right)-Math.max(0,b.left);
      const h=Math.min(innerHeight,b.bottom)-Math.max(0,b.top);
      if (w<40 || h<40 || c.visibility==='hidden' || Number(c.opacity)===0) continue;
      const score=w*h/(innerWidth*innerHeight) + (douyin && v.readyState>=2 && v.closest(activeCard)?5:0)
        + (!v.paused&&!v.ended ? 2 : 0)
        + (!v.muted && !v.paused && v.volume>0 ? .45 : 0);
      if(score>max) { max=score; best=v; }
    }
    return best;
  }
  function measure(v) {
    return {ratio:ratio(v),w:innerWidth,h:innerHeight,reduceMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,area:{x:screen.availLeft||0,y:screen.availTop||0,
      w:screen.availWidth,h:screen.availHeight}};
  }
  function notice(text) {
    const n=document.createElement('div');
    n.textContent=text;
    n.style.cssText='all:initial;position:fixed;z-index:2147483647;left:50%;top:10%;transform:translateX(-50%);background:#112434;color:white;padding:14px 20px;border-radius:12px;font:15px Microsoft YaHei UI;pointer-events:none';
    document.documentElement.append(n);
    setTimeout(()=>n.remove(),3200);
  }
  function unmark() {
    clearTimeout(markerTimer);
    if (marker && document.title===marker) document.title=oldTitle;
    marker=null;
  }
  function mark(token) {
    unmark(); oldTitle=document.title;
    marker='PV-'+token;
    document.title=marker;
    markerTimer=setTimeout(unmark,3000);
  }
  // 通过浏览器的顶层展示原 video，不克隆媒体、不改 src、不跨文档搬运。
  const full='position:fixed!important;inset:0!important;margin:0!important;padding:0!important;border:none!important;box-sizing:border-box!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;min-width:0!important;min-height:0!important;transform:none!important;translate:none!important;rotate:none!important;scale:none!important;overflow:hidden!important;opacity:1!important;visibility:visible!important;display:block!important;transition:none!important;animation:none!important;';
  function liftControls() {
    if(layer.matches(':popover-open')) layer.hidePopover();
    layer.showPopover();
  }
  // 复用当前播放器自己的弹幕节点和时钟。只临时显示，不复制文本或请求额外接口。
  function playerScope() {
    if(!current?.isConnected) return null;
    if(!douyin) return current.closest('.bpx-player-container,.bilibili-player,#bilibili-player');
    // 推荐流用多张轮播卡预加载。部分卡把 .danmu 放在 .xgplayer 旁边。
    const card=current.closest(cardSelector);
    if(card) {
      const active=document.querySelector(activeCard);
      if(active && !active.contains(current)) return null;
      return current.closest(activeCard)||card;
    }
    return current.closest('[data-e2e="video-player"],.video-detail-container,.slider-video,.playerContainer')
      || current.closest('.basePlayerContainer,.xgplayer,.douyin-player');
  }
  function commentSource(scope) {
    if(!scope) return null;
    if(!douyin) return scope.querySelector('.bpx-player-row-dm-wrap')||
      scope.querySelector('.bpx-player-dm-mask-wrap,.bilibili-player-video-danmaku');
    const selector='.danmu,.xgplayer-danmu,.xgplayer-danmaku,[data-e2e="danmu-layer"],[data-e2e="danmaku-layer"]';
    const direct=current.closest('.xgplayer')?.querySelector(selector);
    if(direct && scope.contains(direct)) return direct;
    const known=scope.querySelector(selector);
    if(known) return known;
    // 未知类名只接受实际弹幕行的父容器，不能把输入框或发送按钮提到顶层。
    const parent=scope.querySelector('[data-danmu-id]')?.parentElement;
    return parent && parent!==scope && !parent.querySelector('video,input,button,textarea,[contenteditable]')?parent:null;
  }
  function toggleState(el) {
    if(el instanceof HTMLInputElement) return el.checked;
    const value=el.getAttribute('aria-checked')??el.getAttribute('aria-pressed');
    if(value==='true'||value==='false') return value==='true';
    const name=el.getAttribute('aria-label')||el.title;
    if(/^(打开|开启|显示)弹幕$/.test(name)) return false;
    if(/^(关闭|隐藏)弹幕$/.test(name)) return true;
    return null;
  }
  function restoreToggle() {
    if(nativeToggle?.isConnected && toggleState(nativeToggle)===true) nativeToggle.click();
    nativeToggle=null;
  }
  function prepareComments(scope) {
    if(!scope || nativeToggle?.isConnected) return;
    const control=scope.querySelector(douyin?
      '[data-e2e="danmaku-container"] input[type=checkbox],[data-e2e="danmaku-container"] [role=switch],'+
      '[data-e2e="danmu-switch"],[data-e2e="danmaku-switch"],[aria-label="开启弹幕"],[aria-label="打开弹幕"],[title="开启弹幕"],[title="打开弹幕"]':
      '.bpx-player-dm-switch input.bui-danmaku-switch-input,input.bui-danmaku-switch-input');
    if(control && !control.matches(':disabled,[aria-disabled=true]') && toggleState(control)===false) {
      nativeToggle=control;
      control.click();
    }
  }
  function fitRows() {
    if(!comments||!douyin) return;
    // 切小窗时已经起跑的弹幕沿用大网页的 left，可能要数秒才进入画面。
    // 保留网站原有的 transform 动画，只将这一批仍在屏幕外的行平移到右缘。
    const rows=Array.from(comments.querySelectorAll(':scope > [data-danmu-id]'));
    const width=innerWidth;
    for(const [row,offset] of correctedRows) {
      if(!comments.contains(row) || row.style.left!==offset.start || row.style.translate!==offset.value) {
        if(row.style.translate===offset.value) row.style.removeProperty('translate');
        correctedRows.delete(row);
      }
    }
    const waiting=[];
    for(const row of rows) {
      if(correctedRows.has(row) || row.style.translate) continue;
      const left=parseFloat(row.style.left);
      if(left>width+12 && row.getBoundingClientRect().left>width) waiting.push([row,left]);
    }
    if(waiting.length) {
      const delta=width-24-Math.min(...waiting.map(v=>v[1]));
      for(const [row] of waiting) {
        row.style.translate=delta+'px 0';
        correctedRows.set(row,{start:row.style.left,value:row.style.translate});
      }
    }
  }
  function detachComments() {
    for(const [row,offset] of correctedRows)
      if(row.style.translate===offset.value) row.style.removeProperty('translate');
    correctedRows.clear();
    if(comments) {
      if(comments.matches(':popover-open')) comments.hidePopover();
      comments.removeAttribute('popover');
      comments.removeAttribute('data-pocket-comments');
      comments=null;
    }
  }
  function disableComments() {
    showComments=false;pendingComments=0;
    detachComments();
    restoreToggle();commentScope=null;
    if(root) setCommentsButton(false);
  }
  function setCommentsButton(on,waiting=false) {
    const b=byId('comments');
    b.setAttribute('aria-pressed',String(on));
    b.textContent=waiting?'等待中':on?'弹幕开':'弹幕关';
    b.title=waiting?'等待当前视频加载弹幕，点击取消':on?'关闭小窗弹幕':'显示网站原生弹幕';
  }
  function syncComments() {
    if(!showComments || !current || held) return;
    const scope=playerScope();
    if(scope!==commentScope) {
      detachComments();
      commentScope=scope;
      if(!douyin) restoreToggle();
      pendingComments=0;
    }
    prepareComments(scope);
    const node=commentSource(scope);
    if(node===comments && node?.matches(':popover-open')) {fitRows();return;}
    detachComments();
    if(!node || node.hasAttribute('popover') || node.contains(current)) {
      if(!pendingComments) {
        pendingComments=performance.now();setCommentsButton(true,true);
      } else if(pendingComments>0 && performance.now()-pendingComments>3000) {
        pendingComments=-1;tip('暂无弹幕，换片后将自动重试');
      }
      return;
    }
    pendingComments=0;
    try {
      comments=node;
      node.setAttribute('data-pocket-comments',menu?.dataset.zone==='top'?'top':'');
      node.popover='manual';node.showPopover();
      setCommentsButton(true);
      fitRows();liftControls();
    } catch {
      disableComments();tip('此页面无法显示弹幕');
    }
  }
  function toggleComments() {
    if(showComments) {disableComments();return;}
    showComments=true;setCommentsButton(true);syncComments();
  }
  function release() {
    detachComments();
    if(!current) return;
    const v=current;
    if(v.matches(':popover-open')) v.hidePopover();
    if(previous===null) v.removeAttribute('popover'); else v.setAttribute('popover',previous);
    v.removeAttribute('data-pocket-video');
    current=null;
  }
  // 只在换片时保留当前帧，避免站点先清空 video 再解码下一条时露出黑底。
  // 仅在本页面显示，不读取像素、不导出视频内容。
  function clearFrame() {
    clearTimeout(frameTimeout);
    outgoing?.remove();outgoing=null;
  }
  function keepFrame(v) {
    if(!v || v.readyState<2 || !v.videoWidth || v.mediaKeys || !phone) return;
    clearFrame();
    const canvas=document.createElement('canvas');
    const scale=Math.min(1,1280/Math.max(v.videoWidth,v.videoHeight));
    canvas.width=Math.round(v.videoWidth*scale);canvas.height=Math.round(v.videoHeight*scale);
    canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none';
    try {canvas.getContext('2d').drawImage(v,0,0,canvas.width,canvas.height)} catch {return;}
    byId('shell').prepend(canvas);outgoing=canvas;
    frameTimeout=setTimeout(clearFrame,1100);
  }
  function frameReady(v) {
    if(!outgoing || v!==current || v.readyState<2) return;
    const old=outgoing;
    const done=()=>{if(old===outgoing && v===current) clearFrame()};
    if(!v.paused && v.requestVideoFrameCallback) v.requestVideoFrameCallback(done);
    else requestAnimationFrame(done);
  }
  function select(v) {
    if(!v || v===current) return;
    release();
    current=v; previous=v.getAttribute('popover');
    v.setAttribute('data-pocket-video',phone?'phone':'');
    v.popover='manual'; v.showPopover();
    if(layer) liftControls();
    syncComments();
    frameReady(v);
    paint();
  }
  const paths={
    fit:'M4 9V5H9M15 5H20V9M20 15V19H15M9 19H4V15M8 10H16V14H8Z',
    play:'M6 4L19 12 6 20Z', pause:'M8 5V19M16 5V19',
    sound:'M3 9H7L12 5V19L7 15H3ZM16 8Q20 12 16 16M19 5Q26 12 19 19',
    muted:'M3 9H7L12 5V19L7 15H3ZM16 9L22 15M22 9L16 15',
    fold:'M4 18H20M12 4V13M7 9L12 14 17 9',
    back:'M11 5H5Q3 5 3 7V18Q3 20 5 20H18Q20 20 20 18V13M13 3H21V11M21 3L11 13'
  };
  function icon(type) {
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="'+(type==='play'?'currentColor':'none')+
      '" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+
      (type==='pause'?3:2)+'"><path d="'+paths[type]+'"/></svg>';
  }
  function touchGlass(el,mode) {
    el.addEventListener('pointerdown',e=>{
      if(!e.isTrusted || !e.isPrimary || e.button!==0 || held || gesture) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      gesture={id:e.pointerId,x:e.screenX,y:e.screenY,moved:false,dx:0,dy:0,ratio:ratio(current)};
      hideMenu();
      if(phone) post('begin',{mode,ratio:ratio(current)});
    });
    el.addEventListener('pointermove',e=>{
      const g=gesture;
      if(!g || g.id!==e.pointerId) return;
      g.dx=Math.round(e.screenX-g.x);
      g.dy=Math.round(e.screenY-g.y);
      if(!g.moved && Math.abs(g.dx)+Math.abs(g.dy)<4) return;
      g.moved=true;
      if(!phone || pendingFrame) return;
      pendingFrame=requestAnimationFrame(()=>{
        pendingFrame=null;
        if(gesture===g) post('drag',{x:g.dx,y:g.dy});
      });
    });
    function finish(e) {
      const g=gesture;
      if(!g || g.id!==e.pointerId) return;
      gesture=null;
      cancelAnimationFrame(pendingFrame);pendingFrame=null;
      if(phone) post('end',{x:g.moved?g.dx:0,y:g.moved?g.dy:0});
      if(phone && current && Math.abs(g.ratio-ratio(current))>.003) post('ratio');
      if(e.type==='pointerup' && !g.moved && !held && mode==='move' && current)
        current.paused ? play() : current.pause();
    }
    for(const kind of ['pointerup','pointercancel','lostpointercapture']) el.addEventListener(kind,finish);
  }
  function wheel(e) {
    if(!active || held || !e.isTrusted || e.ctrlKey || e.metaKey || !e.deltaY || Math.abs(e.deltaX)>Math.abs(e.deltaY)) return;
    e.preventDefault();e.stopImmediatePropagation();
    trackPointer(e);
    const now=performance.now(), delta=e.deltaY*(e.deltaMode===1?24:e.deltaMode===2?innerHeight:1);
    if(now-wheelStamp>190 || Math.sign(wheelDelta)!==Math.sign(delta)) wheelDelta=0;
    wheelStamp=now;
    if(now<wheelLock || gesture) return;
    wheelDelta+=delta;
    if(Math.abs(wheelDelta)<36) return;
    const dir=wheelDelta>0?'next':'prev';
    wheelDelta=0;wheelLock=now+680;
    const scope=current?.closest(activeCard)||playerScope()||current?.closest('.xgplayer');
    const selector='[data-e2e="video-switch-'+dir+'-arrow"],[data-e2e="video-switch-'+dir+'"],.xgplayer-playswitch-'+dir;
    const list=Array.from(document.querySelectorAll(selector));
    const arrow=scope?.querySelector(selector) || list.find(el=>el.getClientRects().length) || list[0];
    if(arrow?.matches('.disabled,[disabled],[aria-disabled="true"]')) {
      tip(dir==='next'?'暂时没有下一条':'暂时没有上一条');return;
    }
    const old=current,src=old?.currentSrc,href=location.href,time=old?.currentTime;
    keepFrame(old);
    const still=outgoing;
    setTimeout(()=>{
      if(still && outgoing===still && old===current && old.isConnected && src===old.currentSrc &&
        !old.paused && old.readyState>=2 && old.currentTime>time) clearFrame();
    },220);
    if(arrow) arrow.click();
    else {
      const down=dir==='next',key=down?'ArrowDown':'ArrowUp',code=down?40:38;
      for(const type of ['keydown','keyup']) (current||document.body).dispatchEvent(new KeyboardEvent(type,{
        key,code:key,keyCode:code,which:code,bubbles:true,cancelable:true,composed:true
      }));
    }
    clearTimeout(checkSwitch);
    checkSwitch=setTimeout(()=>{
      if(active && !held && href===location.href && old===current && src===current?.currentSrc)
        tip(document.querySelector('.douyin_login_new_class')?.clientWidth?
          '请回网页处理抖音登录提示':'当前页面没有切换视频，请检查播放列表');
    },2600);
  }
  function sizeRim() {
    if(!phone || !frame || !layer) return;
    const rim=root.querySelector('.rim'),dpr=devicePixelRatio;
    const px=n=>n/dpr+'px';
    // Edge 在分数缩放下会向下取整渲染子窗口的上沿，网页合成时则四舍五入。
    // 按子窗口的真实范围画边框，避免下沿因网页高度的取整再差一行。
    const {width,height,top,scale,radius,border}=frame;
    const start=Math.ceil(top/scale-1e-4);
    const dy=Math.max(0,Math.min(1,Math.round(start*scale+1e-4)-top));
    const box=layer.getBoundingClientRect();
    rim.style.top=px(-dy);
    rim.style.width=Math.abs(width-box.width*dpr)<2?px(width):'100%';
    rim.style.height=Math.abs(height-box.height*dpr)<2?px(height):'100%';
    rim.style.borderRadius=px(radius);
    rim.style.borderWidth=px(border+.01);
  }
  function controls() {
    tag=document.createElement('style');
    // 抖音在窄窗仍保留桌面页面的最小宽高，视口滚动条会盖在所有 popover 之上。
    // 仅隐藏这两个滚动条，保留站点滚动行为。退出时移除整张临时样式表。
    tag.textContent='html:root,html:root body{scrollbar-width:none!important;scrollbar-gutter:auto!important}'+
      'html:root::-webkit-scrollbar,html:root body::-webkit-scrollbar{display:none!important;width:0!important;height:0!important}'+
      'html body video[data-pocket-video]:popover-open,video[data-pocket-video]:popover-open{'+full+
      'object-fit:contain!important;object-position:center!important;background:#06090e!important;clip-path:none!important}'+
      'html body video[data-pocket-video=phone]:popover-open{object-fit:cover!important}'+
      'video[data-pocket-video]::backdrop{background:#06090e!important}'+
      '[data-pocket-comments]:popover-open{'+full.replace('opacity:1!important;','')+
        'top:12px!important;bottom:12px!important;height:auto!important;'+
        'background:transparent!important;pointer-events:none!important;box-shadow:none!important;color:inherit!important}'+
      '[data-pocket-comments=top]:popover-open{top:52px!important}'+
      '[data-pocket-comments]::backdrop{background:transparent!important;pointer-events:none!important}';
    document.documentElement.append(tag);
    // 换片时站点可能先移除旧 video，稍后才插入新 video。间隙内遮住原网页。
    shield=document.createElement('div');
    shield.setAttribute('aria-hidden','true');
    shield.style.cssText=full+'background:#06090e!important;z-index:2147483647!important;pointer-events:none!important;';
    document.documentElement.append(shield);
    layer=document.createElement('div');
    layer.id='pocketview-toolbar';
    layer.popover='manual';
    layer.style.cssText=full+'background:transparent!important;pointer-events:none!important;color-scheme:dark!important;';
    root=layer.attachShadow({mode:'closed'});
    root.innerHTML='<style>'+
      '*{box-sizing:border-box;font:13px "Segoe UI","Microsoft YaHei UI",sans-serif;color:#fff}'+
      '#glass,.rim{position:absolute;inset:0}#glass,[data-side]{pointer-events:auto;touch-action:none;user-select:none}'+
      '#glass{cursor:pointer}.phone #glass{cursor:grab}.phone #glass:active{cursor:grabbing}'+
      '.rim,[data-side]{display:none}.phone .rim,.phone [data-side]{display:block}'+
      '.rim{border-radius:24px;border:3px solid #080b10;pointer-events:none}'+
      '[data-side]{position:absolute}main{position:absolute;inset:0}'+
      'header,footer{display:flex;align-items:center;gap:7px;padding:12px 15px;position:absolute;left:0;right:0;pointer-events:none;opacity:0;visibility:hidden}'+
      'main[data-zone=top] header,main[data-zone=bottom] footer{visibility:visible;opacity:1;transition:opacity .13s ease-out}'+
      'button,input{pointer-events:none}main[data-zone=top] header button,main[data-zone=bottom] footer :is(button,input){pointer-events:auto}'+
      '@media(prefers-reduced-motion:reduce){header,footer{transition:none!important}}'+
      'header{top:0;padding-bottom:31px;background:linear-gradient(#040913a8,transparent)}'+
      'footer{bottom:0;padding-top:30px;padding-bottom:17px;background:linear-gradient(transparent,#040913cf)}'+
      'button{cursor:pointer;border:0;display:flex;align-items:center;gap:5px;justify-content:center;padding:0 11px;border-radius:16px;height:32px;background:#17222fc9;white-space:nowrap}'+
      'button:hover{background:#294054}button:focus-visible{outline:2px solid #69ffe4}'+
      '#fold{background:#66ebcf;color:#09352d;font-weight:600}button svg{color:inherit;flex-shrink:0}#fold:hover{background:#a2f9eb}'+
      '#status{margin-right:auto;font-size:12px;font-weight:600;text-shadow:0 1px 4px black}'+
      '#status:before{content:"";display:inline-block;width:7px;height:7px;border-radius:50%;background:#efbd7d;margin:0 6px 1px 0}'+
      '#status.on:before{background:#66ebcf}#fit{width:32px;padding:0}footer button{background:none;width:31px;padding:0}'+
      '#comments{flex:none;border:1px solid #ffffff66;width:58px;height:27px;background:#0a1928a8;color:#eef3f6;font-size:12px}'+
      '#comments[aria-pressed=true]{background:#65e8cb;color:#092f28;border-color:transparent;font-weight:600}'+
      '#comments:hover{border-color:#72f1d8}'+
      'input{accent-color:#68f4d7;min-width:32px;margin:0 2px;flex:1;cursor:pointer;height:18px}'+
      '#time{font-variant-numeric:tabular-nums;white-space:nowrap;font-size:12px}'+
      '#tip{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background:#142537e8;padding:9px 14px;border-radius:12px;white-space:nowrap}'+
      '@media(max-width:365px){#time{display:none}}'+
      '@media(max-width:315px){header,footer{padding-inline:12px;gap:4px}button{padding:0 8px}#fit{display:none}}'+
      '@media(max-width:245px){#status{display:none}header{justify-content:flex-end}button{padding:0 5px;font-size:12px}}'+
      '</style><section id="shell"><div id="glass"></div><main><header><span id="status">随看</span>'+
      '<button id="fit" title="按当前视频比例调整窗口" aria-label="适配窗口">'+icon('fit')+'</button>'+
      '<button id="back" title="放回原浏览器窗口">'+icon('back')+'回网页</button>'+
      '<button id="fold" title="暂停、静音并最小化">'+icon('fold')+'收起</button></header>'+
      '<footer><button id="play" aria-label="播放或暂停"></button><span id="time"></span>'+
      '<input type="range" id="seek" aria-label="进度" min="0" max="1000" value="0">'+
      '<button id="comments" aria-label="弹幕"></button>'+
      '<button id="mute" aria-label="静音开关"></button></footer></main><span hidden id="tip"></span><div class="rim"></div></section>';
    document.documentElement.append(layer);
    menu=root.querySelector('main');
    touchGlass(byId('glass'),'move');
    for(const edge of ['n','e','s','w','ne','se','sw','nw']) {
      const el=document.createElement('div');
      el.dataset.side=edge;el.style.cursor=edge+'-resize';
      const vertical=edge==='w'||edge==='e',horizontal=edge==='s'||edge==='n';
      const dist=(side,opposite)=>edge.includes(side)?'0':edge.includes(opposite)?'auto':'22px';
      el.style.inset=[dist('n','s'),dist('e','w'),dist('s','n'),dist('w','e')].join(' ');
      if(!horizontal) el.style.width=vertical?'9px':'22px';
      if(!vertical) el.style.height=horizontal?'9px':'22px';
      byId('shell').append(el);touchGlass(el,edge);
    }
    for (const name of ['click','pointerdown','pointerup','dblclick','keydown']) layer.addEventListener(name,e=>e.stopPropagation());
    byId('fit').onclick=()=>{hideMenu();post('ratio')};
    byId('fold').onclick=()=>post('fold');
    byId('back').onclick=()=>post('back');
    setCommentsButton(false);
    byId('comments').onclick=toggleComments;
    byId('play').onclick=()=>current && (current.paused ? play() : current.pause());
    byId('mute').onclick=()=>{if(current){current.muted=!current.muted; paint()}};
    byId('seek').oninput=e=>{
      if (current && isFinite(current.duration)) current.currentTime=current.duration*e.target.value/1000;
    };
  }
  function tip(text) {
    byId('tip').textContent=text; byId('tip').hidden=false;
    clearTimeout(labelTimer);
    labelTimer=setTimeout(()=>{if(root) byId('tip').hidden=true},2500);
  }
  function hideMenu() {
    if(menu) delete menu.dataset.zone;
    if(comments?.dataset.pocketComments==='top') comments.dataset.pocketComments='';
  }
  function trackPointer(e) {
    if(!active || !menu || held || gesture || !e.isTrusted) return;
    const x=e.clientX,y=e.clientY,h=innerHeight;
    if(x<0 || y<0 || x>=innerWidth || y>=h) return hideMenu();
    // 靠近哪一侧就只显示该侧，窄小横窗也留出中间的纯画面区域。
    const band=Math.min(h*.34,Math.max(54,Math.min(76,h*.15)));
    const zone=y<band?'top':y>=h-band?'bottom':null;
    if(zone===null) {
      if(menu.dataset.zone) hideMenu();
    } else if(menu.dataset.zone!==zone) {
      menu.dataset.zone=zone;
      if(comments) comments.dataset.pocketComments=zone==='top'?'top':'';
    }
  }
  const time=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
  function button(id,type,label) {
    const btn=byId(id);
    if(btn.dataset.type!==type) {
      btn.dataset.type=type; btn.innerHTML=icon(type); btn.title=label;
    }
  }
  function paint() {
    if(!current || !root) return;
    const v=current, r=ratio(v);
    if (r && Math.abs(r-lastRatio)>.003) {
      if(lastRatio) {hideMenu();post('ratio')}
      lastRatio=r;
    }
    button('play',v.paused?'play':'pause',v.paused?'播放':'暂停');
    button('mute',v.muted?'muted':'sound',v.muted?'取消静音':'静音');
    const seek=byId('seek');
    seek.disabled=!isFinite(v.duration)||!v.duration;
    if(!seek.disabled && !seek.matches(':active')) seek.value=1000*v.currentTime/v.duration;
    const stamp=time(v.currentTime)+(seek.disabled?'':' / '+time(v.duration));
    if(byId('time').textContent!==stamp) byId('time').textContent=stamp;
  }
  function play() {
    if(!current || held) return;
    current.play().catch(()=>{if(active) tip('请点击播放继续')});
  }
  function guard(e) {
    if (held && e.target instanceof HTMLMediaElement) e.target.pause();
  }
  function tick() {
    if(!chrome.runtime?.id) return leave();
    if (held) return;
    const next=best();
    if (next && next!==current && next.readyState>=2 && (!current?.isConnected || current.paused || current.ended || !ratio(current) ||
        (douyin && next.closest(activeCard) && !current.closest(activeCard))))
      select(next);
    if(current?.isConnected && !current.matches(':popover-open') && current.popover==='manual'){
      detachComments();current.showPopover();liftControls();
    }
    syncComments();
    paint();
  }
  function enter() {
    if(active) return true;
    const v=best();
    if(!v) return false;
    signal=new AbortController();
    const listen=(name,fn)=>document.addEventListener(name,fn,{signal:signal.signal,capture:true});
    try {
      active=true;
      controls(); select(v);
      listen('resize',e=>{if(e.target===current && !held) {frameReady(current);paint()}});
      listen('loadedmetadata',e=>{if(e.target===current && !held) paint()});
      if(douyin) window.addEventListener('wheel',wheel,{capture:true,passive:false,signal:signal.signal});
      window.addEventListener('pagehide',()=>{post('leaving');leave()},{signal:signal.signal});
      listen('pointermove',trackPointer);
      listen('pointerdown',trackPointer);
      listen('pointerout',e=>{if(!e.relatedTarget) hideMenu()});
      window.addEventListener('blur',hideMenu,{signal:signal.signal});
      window.addEventListener('resize',()=>{hideMenu();sizeRim()},{signal:signal.signal});
      listen('play',guard);
      listen('playing',e=>{
        guard(e);
        if(!held && e.target instanceof HTMLVideoElement) {
          if(!current?.isConnected || e.target.closest(activeCard)) tick();
          if(e.target===current) frameReady(current);
        }
      });
      listen('keydown',e=>{
        if(e.code==='Escape' && !e.repeat){e.stopImmediatePropagation();e.preventDefault();post('fold')}
      });
      poll=setInterval(tick,360);
      return true;
    } catch {leave();return false}
  }
  function leave() {
    active=false; held=false; lastRatio=0;
    phone=false;frame=null;gesture=null;wheelDelta=0;wheelLock=0;
    clearTimeout(checkSwitch);cancelAnimationFrame(pendingFrame);pendingFrame=null;
    signal?.abort(); unmark();clearFrame();
    clearInterval(poll);clearTimeout(labelTimer);
    disableComments();release(); layer?.remove(); shield?.remove(); tag?.remove(); root=null; layer=null;shield=null;menu=null;
  }
  chrome.runtime.onMessage.addListener((m,_sender,reply)=>{
    switch(m.op) {
      case 'probe': {
        const v=best();
        if(document.fullscreenElement || document.pictureInPictureElement || !v) {
          notice(v?'请先退出全屏或浏览器画中画':'先播放视频，再点随看');
          reply(null);
        } else reply(measure(v));
        break;
      }
      case 'enter': reply(enter());break;
      case 'measure': reply(active?measure(current):null);break;
      case 'mark': mark(m.token);reply(true);break;
      case 'unmark': unmark();reply(true);break;
      case 'status':
        unmark();
        if(root) {
          phone=!!m.phone;
          current?.setAttribute('data-pocket-video',phone?'phone':'');
          byId('shell').classList.toggle('phone',phone);
          frame=m.frame?{...m.frame,scale:devicePixelRatio/(m.zoom||1)}:null;
          sizeRim();
          byId('status').textContent=m.pin?(douyin?'抖音':'哔哩哔哩'):'未置顶';
          byId('status').className=m.pin?'on':'';
          byId('fold').title=m.hotkey?'暂停、静音并收起  Ctrl+Alt+H':'暂停、静音并收起  Esc';
        }
        reply(true);break;
      case 'hold':
        if(!active) {reply({ok:false});break}
        if(!held) wasPlaying=!!current && !current.paused && !current.ended;
        gesture=null;
        held=true;
        clearFrame();
        hideMenu();
        document.querySelectorAll('video,audio').forEach(v=>{if(!v.paused)v.pause()});
        reply({ok:!current || current.paused});break;
      case 'resume':
        if(active && held) {
          held=false;
          if(!current?.isConnected) select(best());
          if(wasPlaying && current?.isConnected) play();
        }
        reply(true);break;
      case 'leave': leave();reply(true);break;
    }
  });
})();
