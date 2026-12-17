/* A single UI for the existing owner-only, in-memory Sheets reader. */
export function installSharedSheetsConnect(win){
  if(win.OfficeSheetsConnect)return win.OfficeSheetsConnect;
  const doc=win.document;
  const box=doc.createElement('span');box.className='office-sheets-connect';box.hidden=true;
  box.style.cssText='display:inline-flex;align-items:center;gap:5px;min-width:0;margin-left:auto;flex-wrap:wrap';
  const btn=doc.createElement('button');btn.type='button';btn.className='ws-restore';
  btn.style.cssText='font:inherit;font-size:11px;font-weight:700;white-space:nowrap;padding:5px 8px;border:1px solid var(--av-line,#ded6df);border-radius:9px;background:var(--av-control,#f4edf8);color:var(--av-link,#594175);cursor:pointer';
  const output=doc.createElement('span');output.setAttribute('role','status');output.style.cssText='font-size:11px;max-width:18em';
  box.append(btn,output);
  let busyHost=null,lastOwner=null,wasReady=false,prevReady=false;
  // Marker that this browser authorized recently (uid + expiry only, never
  // the token). It only picks the button label ("다시 연결" after a real
  // grant vs first-time "읽기 연결"); the lease itself lives in the
  // reader's tab-session store. Written only when a grant succeeds, so
  // renders never extend it past the lease it mirrors.
  const MARK_KEY='pickle:sheets-authorized-until';
  const markStores=()=>[win.localStorage,win.sessionStorage].filter(Boolean);
  const readMark=()=>{for(const store of markStores()){
      try{const m=JSON.parse(store.getItem(MARK_KEY)??'null');
        if(m&&typeof m.uid==='string'&&m.until>Date.now())return m;}catch{}}
    return null;};
  const writeMark=uid=>{const value=JSON.stringify({uid,until:Date.now()+44*60e3});
    for(const store of markStores()){try{store.setItem(MARK_KEY,value);}catch{}}};
  const clearMark=()=>{for(const store of markStores()){try{store.removeItem(MARK_KEY);}catch{}}};
  const mobile=win.matchMedia('(max-width:680px)');
  function target(){
    if(win.OfficeSheets?.hasRevenue?.()&&doc.documentElement.classList.contains('revenue-route'))return doc.querySelector('#revenue-sheet-connect');
    const homePoniq=(mobile.matches && doc.querySelector('#av-home-tasks')?.dataset.current!=='poniq')
      ? null : doc.querySelector('body.office-home #av-home-tasks:not([hidden]) #ht-poniq .ht-head');
    if(win.location.hash==='#sns'&&win.OfficeSheets?.hasSnsRoster?.())return doc.querySelector('#view-sns .learn-head');
    if(win.location.hash==='#groupbuy')return doc.querySelector('#view-groupbuy .learn-head');
    return doc.querySelector('#poniqBoard[open] > header')||
      doc.querySelector('#studioBoard.is-open:not([hidden]) .p-head')||
      doc.querySelector('body.office-hq #hq-lite .hq-top')||
      homePoniq||
      doc.querySelector('body.office-home #ws:not([hidden]) .ws-tools')||
      doc.querySelector('.topbar .top-right');
  }
  // Keep the header's own trailing action (close / back) at the far right:
  // appending after it pushed the studio close button into the middle.
  function place(parent){
    if(box.parentNode===parent)return;
    const last=parent.lastElementChild;
    if(last&&last!==box&&last.matches?.('.xbtn,[data-close-sheet],[data-poniq-back]'))parent.insertBefore(box,last);
    else parent.append(box);
  }
  function render({focus=false}={}){
    const host=win.OfficeSheets, owner=host?.getPrincipal?.();
    if(owner!==lastOwner){lastOwner=owner;wasReady=false;prevReady=false;output.textContent='';}
    const ready=!!(owner&&host?.isAuthorized?.()===true);
    if(ready&&!prevReady){wasReady=true;output.textContent='';writeMark(owner);}
    prevReady=ready;
    if(!ready&&owner&&readMark()?.uid===owner)wasReady=true;
    const parent=target(), show=!!(parent&&owner&&!ready&&typeof host?.authorizeFromClick==='function');
    box.hidden=!show;box.style.display=show?'inline-flex':'none';
    if(show)place(parent);
    btn.disabled=busyHost===host;
    btn.textContent=btn.disabled?'연결 중…':wasReady?'구글시트 다시 연결':'구글시트 읽기 연결';
    btn.title='포니크 일정 등 기존 비공개 구글시트 읽기 연결';
    if(focus&&show&&!btn.disabled)btn.focus({preventScroll:true});
    return show;
  }
  function startAuthorize(host,owner){
    if(busyHost===host)return;
    busyHost=host;output.textContent='';render();
    let pending;
    try{pending=host.authorizeFromClick();}catch(e){pending=Promise.reject(e);}
    Promise.resolve(pending).then(()=>{
      if(win.OfficeSheets!==host||host.getPrincipal()!==owner||!host.isAuthorized?.())return;
      wasReady=true;prevReady=true;writeMark(owner);
      win.dispatchEvent(new Event('pickle:sheets-authorized'));
    },()=>{
      if(win.OfficeSheets===host&&host.getPrincipal()===owner)output.textContent='연결을 완료하지 못했어요. 다시 시도해 주세요.';
    }).finally(()=>{if(busyHost===host)busyHost=null;render();});
  }
  btn.onclick=()=>{
    const host=win.OfficeSheets, owner=host?.getPrincipal?.();
    if(!owner||host.isAuthorized?.())return;
    startAuthorize(host,owner);
  };
  // No any-tap auto authorize: in in-app webviews the GIS popup becomes
  // a full-page account chooser that never returns, so an ordinary tap
  // must not hijack the screen. The tab-session lease restores silently
  // after building moves; only the explicit button starts a grant.
  const api=Object.freeze({show:()=>render({focus:true}),render});
  win.OfficeSheetsConnect=api;
  for(const type of ['pickle:sheets-ready','hashchange','focus'])win.addEventListener(type,render);
  win.addEventListener('pageshow',()=>render());
  win.addEventListener('pickle:auth-cleared',()=>{clearMark();render();});
  mobile.addEventListener('change',render);
  doc.addEventListener('visibilitychange',render);
  doc.addEventListener('pav:studio-board',()=>queueMicrotask(render));
  const observer=new MutationObserver(()=>render());
  for(const selector of ['body','#poniqBoard','#studioBoard']){
    const el=doc.querySelector(selector);
    if(el)observer.observe(el,{attributes:true,attributeFilter:['class','open','hidden']});
  }
  // Status-only check (no read, token refresh, new window or network call).
  const timer=win.setInterval(()=>{if(doc.visibilityState==='visible')render();},60000);
  win.addEventListener('pagehide',e=>{if(!e.persisted){observer.disconnect();win.clearInterval(timer);}},{once:true});
  render();
  return api;
}
