// Read-only agency view. Host supplies verified direct-sheet values; no persistent storage.
const clean=v=>String(v??'').trim();
const status=v=>clean(v).replace(/\s/g,'');
export function dateKey(v,year){
 const s=clean(v); let m=/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})\.?$/.exec(s);
 if(!m){const a=/^(\d{1,2})[-./](\d{1,2})\.?$/.exec(s);if(!a||!year)return null;m=[s,year,a[1],a[2]];}
 const [y,mo,d]=m.slice(1).map(Number),dt=new Date(Date.UTC(y,mo-1,d));
 return dt.getUTCFullYear()===y&&dt.getUTCMonth()===mo-1&&dt.getUTCDate()===d?dt.toISOString().slice(0,10):null;
}
export function agencyModel(input,month,asOf=new Date(Date.now()+9*3600000).toISOString().slice(0,10)){
 if(!input||!Array.isArray(input.publications)||!Array.isArray(input.carrot)||!Array.isArray(input.drafts))return null;
 const year=2026, today=asOf, events=[],seen=new Set(),counts=new Map(),issues=[];
 for(const [kind,rows] of [['블로그',input.publications],['당근',input.carrot]]){
  for(const r of rows){const id=clean(r.id),key=kind+':'+id;if(!id)continue;if(seen.has(key)){issues.push('중복 ID '+key);continue;}seen.add(key);
   const st=status(r.status),done=st==='발행완료',planned=['예약완료','발행예정','예약발행'].includes(st);
   const date=dateKey(r.date,year);if(!date||(!done&&!planned))continue;if(done&&date>today){issues.push('미래 발행완료 '+key);continue;}
   events.push({id,kind,date,done,title:clean(r.title),url:r.url});
   if(kind==='블로그'&&/^\d+$/.test(id)){const round=Math.ceil(Number(id)/10);if(round>0)counts.set(round,(counts.get(round)||0)+(done?1:0));}
  }
 }
 const monthly=events.filter(e=>e.date.startsWith(month));
 const rounds=[...counts].sort((a,b)=>a[0]-b[0]).map(([round,used])=>({round,used,settlement:input.settlements?.find(s=>s.round===round)||null}));
 return {events:monthly,blog:monthly.filter(e=>e.kind==='블로그'&&e.done).length,carrot:monthly.filter(e=>e.kind==='당근'&&e.done).length,rounds,issues};
}
// Derived tasks only: stable IDs, no writes or duplicate persistent records.
export function agencySettlementComplete(note){
 const s=clean(note);
 if(/입금\s*(예정|대기|확인\s*필요|미완료)|미입금|정산\s*(예정|대기|미완료)/.test(s))return false;
 return /^(입금|정산)\s*완료(?:\s|\(|$)/.test(s)||/^\d{4}-\d{2}-\d{2}\s+입금\s+[\d,]+\s*원(?:\s|\(|$)/.test(s);
}
export function agencySettlementTasks(model){
 return (model?.rounds||[]).filter(r=>r.used===10&&!agencySettlementComplete(r.settlement?.status)).map(r=>({id:'agency-dawon-2026-settlement-'+r.round,round:r.round,title:'다원손해사정 '+r.round+'차 '+(/청구\s*완료/.test(r.settlement?.status||'')?'입금 확인':'정산 확인'),status:'pending'}));
}
export function renderAgencyCalendar(root,input,state,redraw,{mode='overview'}={}){
 const doc=root.ownerDocument;
 const el=(p,t,s,cls)=>{const n=doc.createElement(t);if(s!=null)n.textContent=s;if(cls)n.className=cls;p.append(n);return n;};
 const btn=(p,s,fn)=>{const n=el(p,'button',s);n.type='button';n.onclick=fn;return n;};
 const box=el(root,'section',null,'agency-calendar');
 el(box,'style',`.agency-calendar{display:grid;gap:12px;color:#4c4035}.agency-kpis,.agency-layout{display:grid;gap:10px;grid-template-columns:repeat(3,minmax(0,1fr))}.agency-layout{grid-template-columns:minmax(0,1.5fr) minmax(0,1fr)}.agency-calendar article{background:#fffdf9;border:1px solid #e5dcd1;border-radius:12px;padding:12px;min-width:0}.agency-calendar h3,.agency-calendar h4{margin:0 0 8px}.agency-kpis strong{display:block;font-size:24px;margin:6px 0}.agency-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px}.agency-grid button{min-width:0;min-height:65px;background:#fffdf9;border:1px solid #e5dcd1;border-radius:5px;text-align:left;padding:4px;color:#4c4035}.agency-grid button[aria-pressed=true]{outline:2px solid #a77e51}.agency-grid span{display:block;font-size:11px;border-radius:4px;padding:2px;overflow:hidden}.agency-blog{background:#dce9d5;color:#355b38}.agency-carrot{background:#f8dfca;color:#8a542d}.agency-toolbar{display:flex;justify-content:space-between;align-items:center;gap:5px;flex-wrap:wrap}.agency-calendar progress{width:100%;accent-color:#76976b}.agency-calendar small{display:block;margin:5px 0}.agency-side{display:grid;gap:10px;align-content:start}@media(max-width:700px){.agency-layout{grid-template-columns:1fr}.agency-kpis strong{font-size:17px}.agency-kpis article{padding:7px}.agency-grid button{min-height:48px;padding:2px}.agency-grid span{font-size:9px}}`);
 el(box,'style',`
.winter-studio .agency-calendar .agency-grid{display:grid!important;grid-template-columns:repeat(7,minmax(0,1fr))!important;grid-auto-flow:row!important;gap:3px!important;margin:0!important;width:100%;min-width:0}
.winter-studio .agency-calendar .agency-grid>button{display:block!important;width:100%!important;min-width:0!important;max-width:100%;box-sizing:border-box;white-space:nowrap;overflow:hidden;font-size:12px;padding:4px!important;min-height:48px}
.winter-studio .agency-calendar .agency-grid>div{display:block!important;margin:0!important;min-width:0}
.winter-studio .agency-calendar .agency-grid>small{text-align:center;margin:0;padding:4px 0}
.winter-studio .agency-calendar .agency-grid .agency-count{display:none}
@media(max-width:700px){.winter-studio .agency-calendar .agency-grid .agency-item{display:none}.winter-studio .agency-calendar .agency-grid .agency-count{display:block;text-align:center;white-space:nowrap;font-variant-numeric:tabular-nums}}
.winter-studio .agency-calendar .agency-toolbar{display:flex!important;flex-wrap:wrap;gap:4px;margin:0 0 6px!important}
.winter-studio .agency-calendar .agency-toolbar button{min-height:28px;padding:4px 9px;font-size:12px}
.winter-studio .agency-calendar .agency-kpis{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.winter-studio .agency-calendar .agency-kpis[hidden]{display:none!important}.winter-studio .agency-calendar .agency-kpis article{padding:8px;min-width:0}
.winter-studio .agency-calendar .agency-kpis small{font-size:11px;line-height:1.35}
.winter-studio .agency-calendar .agency-kpis strong{font-size:19px}
.winter-studio .agency-calendar .agency-layout{display:grid!important;min-width:0}
.winter-studio .agency-calendar .agency-side{display:grid!important;min-width:0}
@media(max-width:700px){.winter-studio:has(.agency-calendar){gap:6px!important}.winter-studio:has(.agency-calendar)>nav,.winter-studio:has(.agency-calendar)>.studio-channels{position:static!important;margin:0!important;padding:0!important;gap:4px!important}.winter-studio:has(.agency-calendar)>nav button,.winter-studio:has(.agency-calendar)>.studio-channels button{padding:6px 2px!important;min-height:32px!important;font-size:12px!important}.winter-studio:has(.agency-calendar)>.st-toolbar{margin:0!important}.winter-studio .agency-calendar{gap:7px}.winter-studio .agency-calendar article{padding:8px}.winter-studio .agency-calendar .agency-grid>button{min-height:42px}.winter-studio .agency-calendar .agency-layout{grid-template-columns:minmax(0,1fr)!important}}
`);
 const model=agencyModel(input,state.month), current=model?.rounds.find(r=>r.used<10)||model?.rounds.at(-1);
 el(box,'h3',mode==='publication'?'다원손해사정 · 발행 관리':'다원손해사정 · 대행 운영관리');
 if(!model)el(box,'small','구글시트 직접 조회 미연결 · 실적 및 정산 미확인');
 const kpis=el(box,'div',null,'agency-kpis');if(mode==='publication')kpis.hidden=true;
 for(const [label,value,max] of [['월 블로그 발행 목표',model?.blog,10],['계약 소진',current?.used,10],['당근 새소식 · 정산 제외',model?.carrot,null]]){const c=el(kpis,'article');el(c,'small',label);el(c,'strong',value==null?'미확인':value+(max?' / '+max:'회'));if(max&&value!=null){const p=el(c,'progress');p.max=max;p.value=Math.min(value,max);}}
 const layout=el(box,'div',null,'agency-layout'),cal=el(layout,'article'),bar=el(cal,'div',null,'agency-toolbar');
 const shift=n=>{const [y,m]=state.month.split('-').map(Number);state.month=new Date(Date.UTC(y,m-1+n,1)).toISOString().slice(0,7);state.day=state.month+'-01';redraw();};
 btn(bar,'‹',()=>shift(-1)).setAttribute('aria-label','이전 달');el(bar,'h4',state.month.replace('-','년 ')+'월');btn(bar,'›',()=>shift(1)).setAttribute('aria-label','다음 달');
 const filters=el(cal,'div',null,'agency-toolbar');for(const f of ['전체','블로그','당근']){const b=btn(filters,f,()=>{state.filter=f;redraw();});b.setAttribute('aria-pressed',String(state.filter===f));}
 const grid=el(cal,'div',null,'agency-grid');for(const d of ['일','월','화','수','목','금','토'])el(grid,'small',d);
 const [y,m]=state.month.split('-').map(Number);for(let i=0;i<new Date(Date.UTC(y,m-1,1)).getUTCDay();i++)el(grid,'div');
 const visible=(model?.events||[]).filter(e=>state.filter==='전체'||e.kind===state.filter);
 for(let d=1;d<=new Date(Date.UTC(y,m,0)).getUTCDate();d++){
  const key=state.month+'-'+String(d).padStart(2,'0');
  const b=btn(grid,String(d),()=>{state.day=key;redraw();});b.setAttribute('aria-pressed',String(state.day===key));
  const events=visible.filter(e=>e.date===key),counts=[];
  for(const [kind,style,short] of [['블로그','agency-blog','블'],['당근','agency-carrot','당']]){
   const total=events.filter(e=>e.kind===kind).length;if(!total)continue;
   counts.push(kind+' '+total+'건');el(b,'span',short+total,style+' agency-count').setAttribute('aria-hidden','true');
  }
  for(const e of events)el(b,'span',e.kind+(e.done?' ✓':' ·'),(e.kind==='블로그'?'agency-blog':'agency-carrot')+' agency-item').setAttribute('aria-hidden','true');
  b.setAttribute('aria-label',key+(counts.length?' · '+counts.join(' · '):model?' · 일정 없음':' · 원본 미연결'));
 }
 el(cal,'small','블로그(블): 유료 계약 · 당근(당): 무료 서비스 · ✓ 발행 완료');
 const side=el(layout,'div',null,'agency-side'),detail=el(side,'article');el(detail,'h4',state.day+' 일정');
 const selected=visible.filter(e=>e.date===state.day);if(!selected.length)el(detail,'small',model?'확인된 일정 없음':'원본 미연결');for(const e of selected)el(detail,'p',e.kind+' · '+(e.title||e.id)+' · '+(e.done?'발행 완료':'예정'));
 const settle=el(side,'article');el(settle,'h4','대행비 정산 관리');
 if(!model?.rounds.length)el(settle,'small','계약 차수 및 입금 기록 미확인');
 for(const r of model?.rounds||[]){el(settle,'p',r.round+'차 ('+((r.round-1)*10+1)+'~'+r.round*10+'회) · '+r.used+'/10');el(settle,'small',r.settlement?.status|| (r.used===10?'청구 가능 · 정산 기록 확인 필요':'진행 중'));if(r.settlement?.amount!=null)el(settle,'small',Number(r.settlement.amount).toLocaleString('ko-KR')+'원');const p=el(settle,'progress');p.max=10;p.value=r.used;}
 if(mode==='publication'){const history=el(box,'article');el(history,'h4','월간 발행 이력');if(!model)el(history,'small','원본 조회 연결 후 표시됩니다.');else if(!visible.length)el(history,'small','확인된 발행 일정 없음');for(const e of [...visible].sort((a,b)=>a.date.localeCompare(b.date)))el(history,'p',e.date+' · '+e.kind+' · '+(e.title||e.id)+' · '+(e.done?'발행 완료':'예정'));}
 if(model?.issues.length)el(box,'small','원본 기록 확인 필요');
}

export function renderAgencyDrafts(root,input,state,redraw){
 const doc=root.ownerDocument;
 const el=(p,t,s)=>{const n=doc.createElement(t);if(s!=null)n.textContent=s;p.append(n);return n;};
 const box=el(root,'section');box.className='st-block';
 el(box,'h3','다원손해사정 · 원고 관리');
 const bar=el(box,'div');bar.className='st-actions';
 for(const kind of ['블로그','당근']){const b=el(bar,'button',kind);b.type='button';b.setAttribute('aria-pressed',String((state.draftKind||'블로그')===kind));b.onclick=()=>{state.draftKind=kind;state.draftStatus='미발행';redraw();};}
 if(!input){el(box,'p','구글시트 직접 조회 미연결');return;}
 const rows=(state.draftKind==='당근'?input.carrot:input.drafts)||[];
 const select=el(box,'select');select.setAttribute('aria-label','원고 상태');
 for(const s of ['미발행','전체',...new Set(rows.map(r=>r.status).filter(Boolean))]){const o=el(select,'option',s);o.value=s;}
 select.value=state.draftStatus||'미발행';select.onchange=()=>{state.draftStatus=select.value;redraw();};
 const query=el(box,'input');query.type='search';query.placeholder='원고 ID 또는 제목 검색';query.value=state.draftQuery||'';query.onchange=()=>{state.draftQuery=query.value;redraw();};
 const filtered=rows.filter(r=>(select.value==='전체'||(select.value==='미발행'&&!/발행\s*완료/.test(r.status))||r.status===select.value)&&String(r.id+' '+r.title).includes(query.value));
 el(box,'small','확인된 원고 '+filtered.length+'건');
 for(const r of filtered){const card=el(box,'article');card.className='st-card';el(card,'strong',r.title||r.id);el(card,'small',r.id+' · '+(r.status||'상태 미확인'));const d=el(card,'details');el(d,'summary','원고 본문');const p=el(d,'p',r.body||'본문 미확인');p.style.whiteSpace='pre-wrap';const b=el(card,'button','본문 복사');b.disabled=!r.body;b.onclick=async()=>{try{await doc.defaultView.navigator.clipboard.writeText(r.body);b.textContent='복사 완료';}catch{b.textContent='복사 실패 · 본문 직접 선택';}};}
}
