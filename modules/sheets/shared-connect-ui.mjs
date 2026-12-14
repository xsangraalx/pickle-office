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
    if(ready){wasReady=true;output.textContent='';}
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
  for(const type of ['pickle:sheets-ready','pickle:auth-cleared','hashchange','focus','pageshow'])win.addEventListener(type,render);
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
