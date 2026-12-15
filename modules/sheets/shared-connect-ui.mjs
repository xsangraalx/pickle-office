/* A single UI for the existing owner-only, in-memory Sheets reader. */
export function installSharedSheetsConnect(win){
  if(win.OfficeSheetsConnect)return win.OfficeSheetsConnect;
  const doc=win.document;
  const box=doc.createElement('span');box.className='office-sheets-connect';box.hidden=true;
  box.style.cssText='display:inline-flex;align-items:center;gap:5px;min-width:0;flex-wrap:wrap';
  const btn=doc.createElement('button');btn.type='button';btn.className='ws-restore';
  btn.style.cssText='font:inherit;font-size:11px;font-weight:700;white-space:nowrap;padding:5px 8px;border:1px solid var(--av-line,#ded6df);border-radius:9px;background:var(--av-control,#f4edf8);color:var(--av-link,#594175);cursor:pointer';
  const output=doc.createElement('span');output.setAttribute('role','status');output.style.cssText='font-size:11px;max-width:18em';
  box.append(btn,output);
  let busyHost=null,lastOwner=null,wasReady=false;
  // Tab-scoped marker that this tab authorized recently (uid + expiry only,
  // never the token). Lets a fresh page tell "moved buildings" apart from
  // "never connected / truly expired" and reconnect on the first tap.
  const MARK_KEY='pickle:sheets-authorized-until';
  const readMark=()=>{try{const m=JSON.parse(win.sessionStorage.getItem(MARK_KEY)??'null');
    return m&&typeof m.uid==='string'&&m.until>Date.now()?m:null;}catch{return null;}};
  const writeMark=uid=>{try{win.sessionStorage.setItem(MARK_KEY,
    JSON.stringify({uid,until:Date.now()+45*60e3}));}catch{}};
  const clearMark=()=>{try{win.sessionStorage.removeItem(MARK_KEY);}catch{}};
  const mobile=win.matchMedia('(max-width:680px)');
  function target(){
    if(win.OfficeSheets?.hasRevenue?.()&&doc.documentElement.classList.contains('revenue-route'))return doc.querySelector('#revenue-sheet-connect');
    const homePoniq=(mobile.matches && doc.querySelector('#av-home-tasks')?.dataset.current!=='poniq')
      ? null : doc.querySelector('body.office-home #av-home-tasks:not([hidden]) #ht-poniq .ht-head');
    if(win.location.hash==='#sns'&&win.OfficeSheets?.hasSnsRoster?.())return doc.querySelector('#view-sns .learn-head');
    return doc.querySelector('#poniqBoard[open] > header')||
      doc.querySelector('#studioBoard.is-open:not([hidden]) .p-head')||
      doc.querySelector('body.office-hq #hq-lite .hq-top')||
      homePoniq||
      doc.querySelector('body.office-home #ws:not([hidden]) .ws-tools')||
      doc.querySelector('.topbar .top-right');
  }
  function render({focus=false}={}){
    const host=win.OfficeSheets, owner=host?.getPrincipal?.();
    if(owner!==lastOwner){lastOwner=owner;wasReady=false;output.textContent='';}
    const ready=owner&&host?.isAuthorized?.()===true;
    if(ready){wasReady=true;output.textContent='';writeMark(owner);}
    else if(owner&&readMark()?.uid===owner)wasReady=true;
    const parent=target(), show=!!(parent&&owner&&!ready&&typeof host?.authorizeFromClick==='function');
    box.hidden=!show;box.style.display=show?'inline-flex':'none';
    if(show&&box.parentNode!==parent)parent.append(box);
    btn.disabled=busyHost===host;
    btn.textContent=btn.disabled?'연결 중…':wasReady?'구글시트 다시 연결':'구글시트 읽기 연결';
    btn.title='포니크 일정 등 기존 비공개 구글시트 읽기 연결';
    if(focus&&show&&!btn.disabled)btn.focus({preventScroll:true});
    return show;
  }
  btn.onclick=()=>{
    const host=win.OfficeSheets, owner=host?.getPrincipal?.();
    if(!owner||busyHost===host||host.isAuthorized?.())return;
    busyHost=host;output.textContent='';render();
    let pending;
    try{pending=host.authorizeFromClick();}catch(e){pending=Promise.reject(e);}
    Promise.resolve(pending).then(()=>{
      if(win.OfficeSheets!==host||host.getPrincipal()!==owner||!host.isAuthorized?.())return;
      wasReady=true;win.dispatchEvent(new Event('pickle:sheets-authorized'));
    },()=>{
      if(win.OfficeSheets===host&&host.getPrincipal()===owner)output.textContent='연결을 완료하지 못했어요. 다시 시도해 주세요.';
    }).finally(()=>{if(busyHost===host)busyHost=null;render();});
  };
  const api=Object.freeze({show:()=>render({focus:true}),render});
  win.OfficeSheetsConnect=api;
  for(const type of ['pickle:sheets-ready','hashchange','focus','pageshow'])win.addEventListener(type,render);
  win.addEventListener('pickle:auth-cleared',()=>{clearMark();render();});
  // Building moves open a new page with an empty in-memory lease. If this tab
  // authorized within the lease window, reconnect on the first user gesture
  // (GIS popup needs one) instead of making the owner hunt for the button.
  // If that fails, the single shared button below remains the fallback.
  let gestureTried=false;
  const onGesture=e=>{
    if(gestureTried||e.target===btn)return;
    const host=win.OfficeSheets, owner=host?.getPrincipal?.();
    if(!owner||host.isAuthorized?.()||readMark()?.uid!==owner)return;
    gestureTried=true;
    let pending;
    try{pending=host.authorizeFromClick();}catch{return;}
    Promise.resolve(pending).then(()=>{
      if(win.OfficeSheets===host&&host.getPrincipal()===owner&&host.isAuthorized?.()){
        wasReady=true;writeMark(owner);
        win.dispatchEvent(new Event('pickle:sheets-authorized'));render();
      }
    },()=>{render();});
  };
  doc.addEventListener('pointerdown',onGesture,{capture:true});
  doc.addEventListener('keydown',onGesture,{capture:true});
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
