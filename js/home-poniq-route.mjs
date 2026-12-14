// Same-document navigation only; authority and token life stay in OfficeSheets.
const KEY='pickleHomePoniq';
const tabs=new Set(['overview','board','operations','channels','documents','suppliers','sourcing']);
export function poniqDestination(href,base,direct) {
  try {
    const next=new URL(href,base), old=new URL(direct), keys=[...next.searchParams.keys()];
    if(next.origin!==old.origin||next.pathname!==old.pathname||next.hash||keys.some(k=>k!=='building'&&k!=='poniqTab')||
       new Set(keys).size!==keys.length||next.searchParams.get('building')!=='poniq')return null;
    const tab=next.searchParams.get('poniqTab')??'overview';
    return tabs.has(tab)?{href:next.href,tab}:null;
  }catch{return null;}
}
export function installHomePoniq(win,{direct,loadPanel}) {
  const doc=win.document, dialog=doc.getElementById('poniqBoard'), history=win.history;
  if(!dialog||typeof dialog.showModal!=='function')return;
  let loading=null, board=null, opener=null, navigation=0, sectionOnBack=null, waiting=null;
  const sourceMenu=doc.getElementById('office-sidebar');
  const mountMenu=()=>{
    if(dialog.querySelector('[data-home-poniq-menu]')||!sourceMenu)return;
    const menu=sourceMenu.cloneNode(true);
    menu.removeAttribute('id');menu.dataset.homePoniqMenu='';
    menu.querySelector('[data-space="pensive"]')?.remove();
    for(const link of menu.querySelectorAll('[data-space]')){
      if(link.dataset.space==='poniq')link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
    const disclosure=menu.querySelector('details');
    if(disclosure)disclosure.open=!win.matchMedia('(max-width:760px)').matches;
    dialog.prepend(menu);
  };
  const signedUid=()=>{
    const login=win.OfficeAuth?.current?.();
    return login?.uid||login?.raw?.uid||null;
  };
  const owner=()=>{
    const uid=signedUid();
    return uid&&win.OfficeSheets?.getPrincipal?.()===uid?uid:null;
  };
  const auth=()=>{
    try{return win.firebase?.auth?.();}catch{return null;}
  };
  const access=()=>({
    authState:()=>{const uid=owner();return uid?{state:'signed_in',uid}:{state:'signed_out'};},
    authorize:()=>!!owner(),
    onAuthChange:fn=>auth()?.onAuthStateChanged?.(fn)
  });
  const focused=()=>{if(opener?.isConnected)opener.focus({preventScroll:true});};
  const returnToMap=()=>{
    win.OfficeSheetsConnect?.render?.();
    if(history.state?.[KEY])history.back();
    else focused();
  };
  const getPanel=()=>{
    if(board)return Promise.resolve(board);
    if(!loading)loading=Promise.resolve().then(loadPanel).then(({bindPoniqEntry})=>{
      mountMenu();
      board=bindPoniqEntry(dialog,{access,returnToMap,v5:true,verifyOwner:uid=>owner()===uid});
      return board;
    }).finally(()=>{loading=null;});
    return loading;
  };
  async function route(dest,{anchor,push=false}={}){
    const uid=owner(), here=win.location.href, rev=++navigation;
    if(!uid)return;
    try{
      const panel=await getPanel();
      if(rev!==navigation||owner()!==uid||(push&&win.location.href!==here))return;
      if(!panel.open(dest.tab)){if(push)win.location.assign(dest.href);return;}
      if(push){
        opener=anchor;
        const state=history.state;
        history.pushState({...state,[KEY]:true},'',dest.href);
      }
      win.OfficeSheetsConnect?.render?.();
    }catch{if(push&&rev===navigation&&owner()===uid&&win.location.href===here)win.location.assign(dest.href);}
  }
  const resume=()=>{
    const entry=waiting;
    if(!entry)return;
    if(signedUid()!==entry.uid||win.location.href!==entry.from){waiting=null;return;}
    if(owner()===entry.uid){
      waiting=null;
      void route(entry.dest,{anchor:entry.anchor,push:true});
    }else if(win.OfficeSheetsConnectionStatus!=='checking'){
      // Let the existing settings/error panel handle a failed bootstrap.
      // No full-page fallback or login popup just for a failed owner check.
      waiting=null;
      queueMicrotask(()=>{if(signedUid()===entry.uid&&win.location.href===entry.from)
        doc.getElementById('office-sheets-account-setup')?.scrollIntoView?.({block:'nearest'});});
    }
  };
  for(const name of ['pickle:sheets-ready','pickle:sheets-connection'])win.addEventListener(name,resume);
  for(const name of ['pickle:auth-cleared','hashchange','pagehide'])win.addEventListener(name,()=>{waiting=null;});
  doc.addEventListener('click',e=>{
    if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
    const a=e.target?.closest?.('a[href]');
    if(!a||a.hasAttribute('download')||(a.target&&a.target!=='_self'))return;
    if(owner()&&dialog.open&&a.closest?.('[data-home-poniq-menu]')){
      const section=a.getAttribute('href');
      if(/^#(?:home|board|sns|learning)$/.test(section??'')){
        e.preventDefault();
        if(win.location.hash!==section)sectionOnBack=section;
        returnToMap();
        return;
      }
    }
    const dest=poniqDestination(a.href,win.location.href,direct);
    if(!dest)return;
    if(!owner()){
      const uid=signedUid();
      if(!uid||win.OfficeSheetsConnectionStatus!=='checking')return;
      e.preventDefault();
      waiting={uid,dest,anchor:a,from:win.location.href};
      return;
    }
    waiting=null;
    e.preventDefault();
    if(!dialog.open)void route(dest,{anchor:a,push:true});
  });
  win.addEventListener('popstate',e=>{
    waiting=null;navigation++;
    const dest=e.state?.[KEY]?poniqDestination(win.location.href,win.location.href,direct):null;
    if(dest){void route(dest);return;}
    board?.close();
    win.OfficeSheetsConnect?.render?.();
    const section=sectionOnBack;sectionOnBack=null;
    if(section&&win.location.hash!==section){win.location.hash=section;}
    else focused();
  });
}

const styles=new Map();
function style(url){
  if(styles.has(url))return styles.get(url);
  const next=new Promise((resolve,reject)=>{
    const el=document.createElement('link');el.rel='stylesheet';el.href=url;
    el.onload=resolve;el.onerror=()=>{el.remove();reject(Error('PONIQ style unavailable'));};
    document.head.append(el);
  }).catch(error=>{styles.delete(url);throw error;});
  styles.set(url,next);
  return next;
}
if(typeof window!=='undefined')installHomePoniq(window,{
  direct:new URL('../village.html',import.meta.url).href,
  loadPanel:async()=>{
    const [panel]=await Promise.all([
      import('../modules/poniq/village-entry.mjs?v=20261214-read-retry'),
      style(new URL('../modules/poniq/business-panel.css?v=20261209-progress',import.meta.url).href),
      style(new URL('../modules/poniq/v5.css?v=20261212-v5-overview',import.meta.url).href)
    ]);
    return panel;
  }
});
