// 仅由工具栏或快捷键启动。整个会话只管理一个用户选中的标签页。
const HOST = 'local.pocketview.bridge';
const allowed = url => /^https:\/\/(?:[a-z0-9-]+\.)*(?:douyin\.com|bilibili\.com)(?:\/|$)/i.test(url || '');
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
let state, port, resizeTimer, serial = Promise.resolve();
let motionReady=false;
function queue(job) {
  serial = serial.then(job).catch(err => console.warn('随看',err.message));
  return serial;
}
async function save(next) {
  state = next;
  if (state) await chrome.storage.session.set({pocket:state});
  else await chrome.storage.session.remove('pocket');
}
function send(s,op,data={}) {
  return chrome.tabs.sendMessage(s.tab,{op,...data},{frameId:0});
}
function native(s,op,data={}) {
  if(!s || state!==s || !port) return;
  try { port.postMessage({op,...data}); } catch { /* onDisconnect handles native fallback */ }
}
async function hint(tabId,message) {
  await chrome.action.setBadgeText({tabId,text:message?'!':''}).catch(()=>{});
  await chrome.action.setTitle({tabId,title:message || '随看 · 切换小窗 (Alt+Shift+V)'}).catch(()=>{});
}
async function check(s) {
  const t = await chrome.tabs.get(s.tab).catch(()=>null);
  return t?.windowId === s.win ? t : null;
}
function disconnect() {
  motionReady=false;
  if (port) { const old=port; port=null; old.disconnect(); }
}
function connect(s) {
  disconnect();
  const p = chrome.runtime.connectNative(HOST);
  port = p;
  p.onMessage.addListener(async msg => {
    if (port!==p || state!==s) return;
    if (msg.op==='status') {
      motionReady=!!(msg.motion && msg.phone);
      if(msg.frame) msg.zoom=await chrome.tabs.getZoom(s.tab).catch(()=>1);
      if(port!==p || state!==s) return;
      send(s,'status',msg).catch(()=>{});
      if(s.folded) native(s,'held');
    }
    if (msg.op==='toggle') queue(()=>state===s && toggle(s,!s.folded));
    if (msg.op==='restore') queue(()=>state===s && s.folded && toggle(s,false));
    if (msg.op==='minimized') queue(()=>syncMinimize(s));
  });
  p.onDisconnect.addListener(()=>{
    void chrome.runtime.lastError;
    if (port!==p) return;
    port=null;
    motionReady=false;
    send(s,'status',{pin:false,hotkey:false,phone:false}).catch(()=>{});
  });
  // 短暂的随机标题只用来定位这一个 Edge 窗口，匹配后立即复原。
  const token=crypto.randomUUID().replaceAll('-','');
  send(s,'mark',{token}).then(()=>{
    if (port===p) p.postMessage({op:'bind',token});
    else send(s,'unmark').catch(()=>{});
  }).catch(()=>{});
}

function box(ratio,screen,longSide) {
  const r=Math.max(.25,Math.min(4,ratio||16/9));
  const long=Math.min(Math.max(300,longSide||640), screen.w*.88*Math.max(1,1/r), (screen.h-100)*.91*Math.max(1,r));
  return {w:Math.round(long*Math.min(1,r)), h:Math.round(long/Math.max(1,r))};
}
function anchor(left,top,width,height,area) {
  return {left:Math.max(area.x,Math.min(Math.round(left),area.x+area.w-width)),
    top:Math.max(area.y,Math.min(Math.round(top),area.y+area.h-height))};
}
async function fit(s,info,initial=false) {
  if (state!==s || s.folded || !info?.ratio) return;
  const w=await chrome.windows.get(s.win);
  if(w.state!=='normal') return;
  const r=info.ratio;
  if (!initial && motionReady && port) {
    native(s,'fit',{ratio:String(Math.round(Math.max(.25,Math.min(4,r))*100000)),instant:info.reduceMotion?'1':'0'});
    return;
  }
  const zoom=await chrome.tabs.getZoom(s.tab);
  const innerW=Math.round(info.w*zoom), innerH=Math.round(info.h*zoom);
  const borderW=Math.max(0,Math.min(60,w.width-innerW));
  const borderH=Math.max(0,Math.min(230,w.height-innerH));
  const dim=box(r,info.area,initial ? 640 : Math.max(innerW,innerH));
  const width=dim.w+borderW, height=dim.h+borderH;
  const pos=anchor(w.left+w.width-width,w.top,width,height,info.area);
  if (Math.abs(w.width-width)>1 || Math.abs(w.height-height)>1) {
    await chrome.windows.update(s.win,{width,height,...pos});
  }
  native(s,'layout');
}

async function start(tab) {
  await hint(tab.id,'');
  if (state?.tab===tab.id) return state.folded ? toggle(state,false) : returnToBrowser(state);
  if (!allowed(tab.url)) {
    await hint(tab.id,'请在抖音或哔哩哔哩视频页使用随看');
    return;
  }
  if (state) {
    await hint(tab.id,'已有小窗，请先在小窗点「回网页」');
    await toggle(state,false);
    await chrome.windows.update(state.win,{focused:true});
    return;
  }
  await chrome.scripting.executeScript({target:{tabId:tab.id},files:['player.js']});
  const info=await send({tab:tab.id},'probe');
  if (!info?.ratio) {await hint(tab.id,'请先播放一段视频并退出全屏');return;}
  const a=info.area, d=box(info.ratio,a,640);
  const width=d.w+16, height=d.h+85;
  const pos=anchor(a.x+a.w-width-24,a.y+Math.round(a.h*.1),width,height,a);
  const home=await chrome.windows.get(tab.windowId);
  const {left,top,width:homeW,height:homeH}=home;
  const bounds=home.state==='maximized' ? {state:'maximized'} :
    {left,top,width:homeW,height:homeH};
  const s={tab:tab.id,home:tab.windowId,index:tab.index,pinned:tab.pinned,folded:false,bounds};
  // 单标签窗口离开后会自动关闭，回网页时为它重建普通窗口。
  const w=await chrome.windows.create({tabId:tab.id,type:'popup',focused:true,width,height,...pos});
  s.win=w.id;
  await save(s);
  try {
    const ok=await send(s,'enter');
    if (!ok) throw new Error('网页播放器无法进入小窗');
    connect(s);
    await wait(230);
    await fit(s,await send(s,'measure'),true);
  } catch(e) {
    await returnToBrowser(s);
    throw e;
  }
}

async function unmute(s) {
  if (s.mutedByUs) {
    const t=await chrome.tabs.get(s.tab).catch(()=>null);
    if (t?.mutedInfo?.extensionId===chrome.runtime.id)
      await chrome.tabs.update(s.tab,{muted:false});
    s.mutedByUs=false;
  }
}
async function toggle(s,fold,external=false) {
  if (state!==s || !s) return;
  const tab=await check(s);
  if (!tab) return clear(s);
  if (fold && !s.folded) {
    s.mutedByUs=!tab.mutedInfo?.muted;
    if(s.mutedByUs) await chrome.tabs.update(s.tab,{muted:true});
    try {
      const answer=await send(s,'hold');
      if (!answer?.ok) throw new Error('未能确认暂停，请返回原网页');
      s.folded=true;
      await save(s);
      if (!external) await chrome.windows.update(s.win,{state:'minimized'});
      native(s,'held');
    } catch(e) {
      s.folded=false;
      native(s,'live');
      await send(s,'resume').catch(()=>{});
      await unmute(s);
      await save(s);
      throw e;
    }
  } else if (!fold && s.folded) {
    if (!external) await chrome.windows.update(s.win,{state:'normal',focused:true});
    if((await chrome.windows.get(s.win)).state==='minimized') return;
    native(s,'live');
    const ready=await send(s,'resume').catch(()=>false);
    if(!ready) return clear(s);
    await unmute(s);
    s.folded=false;
    await save(s);
  }
}
async function syncMinimize(s) {
  if (!s || state!==s) return;
  const win=await chrome.windows.get(s.win).catch(()=>null);
  if(win && (win.state==='minimized')!==s.folded)
    await toggle(s,win.state==='minimized',true);
}
async function clear(s) {
  if(state!==s) return;
  native(s,'release');
  disconnect();
  clearTimeout(resizeTimer);
  await unmute(s).catch(()=>{});
  await send(s,'leave').catch(()=>{});
  await save(null);
}
async function returnToBrowser(s) {
  if (!await check(s)) return clear(s);
  if (s.folded) await toggle(s,false);
  await clear(s);
  const home=await chrome.windows.get(s.home,{populate:true}).catch(()=>null);
  let dest;
  if(home?.type==='normal') {
    dest=home.id;
    await chrome.tabs.move(s.tab,{windowId:dest,index:Math.min(s.index,home.tabs.length)});
    if(home.state==='minimized') await chrome.windows.update(dest,{state:'normal'});
  } else {
    const normal={type:'normal',tabId:s.tab,focused:true};
    const w=await chrome.windows.create({...normal,...s.bounds}).catch(()=>chrome.windows.create(normal));
    dest=w.id;
  }
  await chrome.tabs.update(s.tab,{active:true,pinned:s.pinned});
  await chrome.windows.update(dest,{focused:true});
}

chrome.action.onClicked.addListener(tab=>queue(()=>start(tab).catch(e=>hint(tab.id,'随看 · '+e.message))));
chrome.runtime.onMessage.addListener((msg,sender)=>{
  const s=state;
  if (!s || sender.tab?.id!==s.tab || sender.frameId!==0) return;
  if(msg.op==='leaving') {
    native(s,'release');
    queue(()=>state===s && returnToBrowser(s));
    return;
  }
  if(!s.folded && sender.tab.windowId===s.win) {
    if(msg.op==='begin' && /^(move|n|e|w|s|nw|ne|se|sw)$/.test(msg.mode))
      native(s,'begin',{mode:msg.mode,ratio:String(Math.round((msg.ratio||0)*100000))});
    if((msg.op==='drag' || msg.op==='end') && Number.isInteger(msg.x) && Number.isInteger(msg.y))
      native(s,msg.op,{x:String(msg.x),y:String(msg.y)});
  }
  if (msg.op==='fold') queue(()=>toggle(s,true));
  if (msg.op==='back') queue(()=>state===s && returnToBrowser(s));
  if (msg.op==='ratio') {
    clearTimeout(resizeTimer);
    resizeTimer=setTimeout(()=>queue(async()=>{
      if(state===s) await fit(s,await send(s,'measure'));
    }),24);
  }
});
chrome.tabs.onRemoved.addListener(id=>queue(()=>state?.tab===id && clear(state)));
chrome.tabs.onAttached.addListener((id,info)=>queue(()=>{
  if(state?.tab===id && info.newWindowId!==state.win) return clear(state);
}));
chrome.windows.onBoundsChanged.addListener(w=>{
  if(w.id===state?.win) queue(()=>syncMinimize(state));
});
chrome.windows.onFocusChanged.addListener(id=>{
  if(id===state?.win) queue(()=>syncMinimize(state));
});
chrome.tabs.onUpdated.addListener((id,change)=>{
  if(change.status!=='complete') return;
  queue(async()=>{
    const s=state;
    if(s?.tab!==id || !await check(s)) return;
    if (await send(s,'measure').catch(()=>null)) return;
    // 完整导航使之前的播放器失效，退出小窗，不向新页面注入脚本。
    await returnToBrowser(s);
  });
});
queue(async()=>{
  const s=(await chrome.storage.session.get('pocket')).pocket;
  if(!s) return;
  state=s;
  if (await check(s) && await send(s,'measure').catch(()=>null)) {
    connect(s);
    await syncMinimize(s);
  } else await clear(s);
});
