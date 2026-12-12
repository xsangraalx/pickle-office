// Both hosts render the same result; no ad-hoc zero and no interactive state stored.
export function mountAgencySettlementPanels({hosts,bridge,getPrincipal,win=window,onSummary}){
  let epoch=0,session=getPrincipal(), flight=null, value=null, status='idle',closed=false;
  const time=new Intl.DateTimeFormat('ko-KR',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Seoul'});
  const stateText={idle:'대행 원장 미조회',loading:'대행 원장 조회 중',connect:'Google Sheets 읽기 연결 필요',failed:'대행 원장 조회 실패 · 확인 필요',owner:'소유자 확인 후 표시'};
  function render(){
    onSummary?.(session,value&&session&&getPrincipal()===session?{tasks:value.summary.tasks||[],stale:value.stale===true}:null);
    for(const host of hosts){
      const el=host.ownerDocument.createElement('p');el.setAttribute('role','status');
      const fresh=value&&session!=null&&getPrincipal()===session;
      if(host.id==="av-home-settlement")host.hidden=!(fresh&&value.summary.pending>0);
      el.textContent=fresh?[
        value.stale?'갱신 실패 · 마지막 정상값':null,
        value.summary.pending?'확인할 대행 정산 '+value.summary.pending+'건':'확인할 대행 정산 없음',
        '원본 조회 '+time.format(value.observedAt)
      ].filter(Boolean).join(' · '):stateText[session?status:'owner'];
      host.replaceChildren(el);
      if(fresh&&value.summary.tasks?.length){
        const list=host.ownerDocument.createElement('ul');
        list.setAttribute('aria-label','확인할 대행 정산');
        for(const task of value.summary.tasks){
          const item=host.ownerDocument.createElement('li');
          item.textContent=task.title;
          list.append(item);
        }
        host.append(list);
      }
    }
  }
  function syncAuth(){
    if(closed||getPrincipal()===session)return;
    session=getPrincipal();epoch++;bridge.clear();value=null;flight=null;status='idle';render();
  }
  async function refresh({force=false}={}){
    if(closed)return null;
    syncAuth();
    if(!session){render();return null;}
    if(flight)return flight;
    let version=epoch;
    status='loading';render();
    const op=Promise.resolve().then(()=>bridge.readSettlement({force})).then(r=>{
      if(epoch===version&&getPrincipal()===session){value=r;status='idle';render();}return r;
    },e=>{
      if(epoch===version&&getPrincipal()===session){
        if(e?.code==='access_denied'||e?.code==='owner_required'||e?.code==='session_changed')value=null;
        if(value)value={...value,stale:true};
        status=e?.code==='consent_required'?'connect':'failed';render();
      }return null;
    }).finally(()=>{if(flight===op)flight=null;});
    flight=op;return op;
  }
  function cleared(){epoch++;session=null;value=null;flight=null;status='idle';bridge.clear();render();}
  function release(){if(closed)return;closed=true;win?.removeEventListener?.('pickle:auth-cleared',cleared);win?.removeEventListener?.('pagehide',release);cleared();}
  win?.addEventListener?.('pickle:auth-cleared',cleared);
  win?.addEventListener?.('pagehide',release,{once:true});
  render();
  return {refresh,syncAuth,release};
}
