import {GROUPBUY_STAGES} from './groupbuy-sheet.mjs';

const STYLE=`
.gb-center{display:grid;gap:14px;min-width:0;background:#fbf2ea;border-radius:22px;padding:18px 14px;color:#3d2c22}
.gb-center h3,.gb-center h4,.gb-center p{margin:0}
.gb-center h3{font-size:24px;letter-spacing:-.02em}
.gb-center .gb-head,.gb-center .gb-tools{display:flex;align-items:center;gap:10px;justify-content:space-between;flex-wrap:wrap}
.gb-center .gb-tools button{border:1px solid #e8d5c4;background:#fff;border-radius:999px;padding:7px 12px;font:inherit;font-size:12px;color:#8a5a3b;cursor:pointer}
.gb-center .gb-status{font-size:12px;color:#9a7a63}
.gb-center .gb-row{border:1px solid #f0e2d4;background:#fffdfa;border-radius:18px;box-shadow:0 2px 10px rgba(160,100,60,.06);overflow:hidden}
.gb-center .gb-row summary{padding:14px 16px;cursor:pointer;list-style:none;display:grid;gap:9px}
.gb-center .gb-row summary::-webkit-details-marker{display:none}
.gb-center .gb-card-top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.gb-center .gb-product{font-size:16px;font-weight:750;line-height:1.35;overflow-wrap:anywhere}
.gb-center .gb-dday{flex:none;background:#c66b4a;color:#fff;border-radius:999px;padding:3px 10px;font-size:12px;font-weight:750}
.gb-center .gb-dday[data-tone=muted]{background:#e9dccf;color:#8a6a52}
.gb-center .gb-meta{font-size:12px;color:#9a7a63}
.gb-center .gb-chip{justify-self:start;border-radius:999px;padding:3px 10px;font-size:12px;font-weight:650;background:#f3e7da;color:#8a6a52}
.gb-center .gb-chip[data-done=true]{background:#e3efe0;color:#4c7a4f}
.gb-center .gb-steps{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));list-style:none;margin:2px 0 0;padding:0;position:relative}
.gb-center .gb-steps::before{content:"";position:absolute;left:12.5%;right:12.5%;top:13px;height:2px;background:#eadbc9}
.gb-center .gb-step{display:grid;justify-items:center;gap:4px;position:relative;font-size:12px;color:#a08b76}
.gb-center .gb-step i{width:26px;height:26px;border-radius:50%;border:2px solid #e3d2bf;background:#fff;display:grid;place-items:center;font-style:normal;font-size:12px;font-weight:750;color:#b49a7d;z-index:1}
.gb-center .gb-step[data-state=done]{color:#8a5a3b}
.gb-center .gb-step[data-state=done] i{background:#c66b4a;border-color:#c66b4a;color:#fff}
.gb-center .gb-step[data-state=current]{color:#c66b4a;font-weight:750}
.gb-center .gb-step[data-state=current] i{border-color:#c66b4a;color:#c66b4a;box-shadow:0 0 0 3px #f7e3d7}
.gb-center .gb-nextbar{display:flex;align-items:center;gap:8px;background:#fdf0e6;border-radius:12px;padding:9px 12px;font-size:13px;color:#7c4a2d}
.gb-center .gb-nextbar b{color:#c66b4a;white-space:nowrap}
.gb-center .gb-nextbar span{overflow-wrap:anywhere}
.gb-center .gb-detail{border-top:1px solid #f0e2d4;padding:12px 16px;display:grid;gap:8px}
.gb-center .gb-detail ol{display:flex;flex-wrap:wrap;gap:6px;list-style:none;margin:0;padding:0}
.gb-center .gb-detail li{font-size:11px;border:1px solid #eadbc9;border-radius:999px;padding:4px 8px;color:#8a6a52}
.gb-center .gb-detail li[data-done=true]{background:#e3efe0;color:#4c7a4f;border-color:#cfe0cb}
.gb-center .gb-facts{display:grid;grid-template-columns:minmax(5em,auto) minmax(0,1fr);gap:4px 8px;margin:0;font-size:12px}
.gb-center .gb-facts dt,.gb-center .gb-facts dd{margin:0;overflow-wrap:anywhere}
.gb-center .gb-facts dt{font-weight:650;color:#8a5a3b}
.gb-center .gb-links{display:flex;gap:10px;flex-wrap:wrap}
.gb-center a{color:#b85c38;font-size:12px}
.gb-tiles{display:grid;gap:8px}
.gb-kpis{grid-template-columns:repeat(4,minmax(0,1fr))}
.gb-tile{border:1px solid #f0e2d4;background:#fffdfa;border-radius:16px;padding:12px 6px;display:grid;justify-items:center;gap:3px;box-shadow:0 2px 8px rgba(160,100,60,.05)}
.gb-tile::before{content:attr(data-icon);width:38px;height:38px;border-radius:50%;display:grid;place-items:center;background:#fbe9dc;color:#c66b4a;font-size:17px}
.gb-tile span{font-size:12px;color:#8a6a52;text-align:center}
.gb-tile b{font-size:22px;line-height:1.1}
.gb-tile b em{font-style:normal;font-size:13px;color:#9a7a63}
.gb-kpi{cursor:pointer;font:inherit;color:inherit}
.gb-kpi[aria-pressed=true]{border-color:#c66b4a;background:#fdf1ea;box-shadow:inset 0 0 0 1px #c66b4a}
.gb-sec{display:grid;gap:10px}
.gb-sec>h4,.gb-cal>h4{font-size:18px;letter-spacing:-.01em}
.gb-filter-note,.gb-empty{font-size:12px;color:#9a7a63}
.gb-cal{display:grid;gap:12px}
.gb-week{display:grid;gap:7px;border:1px solid #f0e2d4;border-radius:16px;padding:14px;background:#fffdfa;box-shadow:0 2px 8px rgba(160,100,60,.05)}
.gb-week-title{font-weight:700;font-size:13px;color:#8a5a3b}
.gb-days{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));text-align:center;font-size:12px;color:#9a7a63}
.gb-days .gb-today{font-weight:800;color:#c66b4a}
.gb-gantt{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:2px}
.gb-bar{border:0;border-radius:999px;background:#c66b4a;color:#fff;padding:7px 10px;font:inherit;font-size:12px;font-weight:650;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer;min-width:0}
.gb-fold{display:grid;gap:10px}
.gb-fold>summary{cursor:pointer;font-weight:700;font-size:15px;padding:14px 16px;background:#fffdfa;border:1px solid #f0e2d4;border-radius:16px;list-style:none;display:flex;justify-content:space-between;align-items:center}
.gb-fold>summary::-webkit-details-marker{display:none}
.gb-fold>summary::after{content:"보기 ▾";font-size:12px;color:#9a7a63;font-weight:600}
.gb-fold[open]>summary::after{content:"접기 ▴"}
@media(max-width:650px){.gb-center{padding:14px 10px;border-radius:18px}.gb-tile{padding:10px 2px}.gb-tile::before{width:32px;height:32px;font-size:15px}.gb-tile span{font-size:11px}.gb-tile b{font-size:19px}.gb-center .gb-product{font-size:15px}.gb-bar{font-size:11px;padding:6px 7px}}
`;
export function mountGroupbuy(root,{onRefresh=null}={}){
 if(!root?.ownerDocument)throw TypeError('groupbuy_root_required');
 const doc=root.ownerDocument;
 const node=(tag,txt,cls)=>{const e=doc.createElement(tag);if(txt!=null)e.textContent=txt;if(cls)e.className=cls;return e;};
 const wrap=node('section',null,'gb-center'),style=node('style',STYLE);
 let state={rows:null,status:'unlinked'},disposed=false;
 const expanded=new Set();
 // Fold open state must survive re-renders; recreating closed <details>
 // shrinks the page and the browser clamps scroll back to the top.
 const folds={always:false,done:false};let filter='all';
 root.replaceChildren(style,wrap);
 function formula(rows){
  return rows.map(r=>r?.id).filter(x=>typeof x==='string');
 }
 function safeUrl(input){
  try{const u=new URL(input);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}
 }
 function facts(detail,row){
  const list=node('dl',null,'gb-facts');
  const add=(title,value)=>{if(value!=null&&value!=='')list.append(node('dt',title),node('dd',value));};
  if(row.sourceNo)add('원장 번호',row.sourceNo);
  if(row.round)add('회차',row.round);
  if(row.keywords)add('키워드',row.keywords);
  if(row.benefits)add('공구 혜택',row.benefits);
  if(row.provided)add('제공 내역',row.provided);
  if(row.type)add('유형',row.type);
  if(row.rate!=null)add('수수료율',row.rate);
  const won=v=>v==null?'미입력':new Intl.NumberFormat('ko-KR').format(v)+'원';
  add('판매가격',won(row.salePrice));
  add('판매수량',row.saleQty==null?'미입력':new Intl.NumberFormat('ko-KR').format(row.saleQty)+'개');
  add('정산금액',won(row.settlement));
  if(row.crm)add('CRM','공구 후 링크 유지');
  add('원고 준비',row.draftReady?'확인 · 배포와 별개':'미확인');
  if(row.photo)add('사진 촬영일',row.photo);
  if(row.startNote)add('시작 원장 표기',row.startNote);
  if(row.endNote)add('종료 원장 표기',row.endNote);
  if(row.intervalUnclear)add('일정','시작·종료일 순서 확인 필요');
  detail.append(list);
  const urls=node('div',null,'gb-links');
  for(const [title,raw] of [['가이드 링크',row.guide],['판매 링크',row.sale],['공구 후 CRM 링크',row.crm]]){
   const href=safeUrl(raw);if(!href)continue;
   const a=node('a',title);a.href=href;a.target='_blank';a.rel='noopener noreferrer';urls.append(a);
  }
  if(urls.childNodes.length)detail.append(urls);
 }
 function item(row){
  const card=node('details',null,'gb-row');card.dataset.gbId=row.id;card.open=expanded.has(row.id);
  card.ontoggle=()=>{if(card.open)expanded.add(row.id);else expanded.delete(row.id);};
  const summary=node('summary');
  const period=[row.start??'시작 미확인',row.always?'상시':row.end??'종료 미확인'].join(' ~ ');
  const todayIso=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const dday=row.cancelled?'취소':row.closed?'종료':row.always?'상시':!row.end?'종료일 미정':
   row.end===todayIso?'D-Day':'D-'+Math.round((Date.parse(row.end)-Date.parse(todayIso))/86400000);
  const round=row.round?' · '+row.round:row.sourceNo?' · #'+row.sourceNo:'';
  const top=node('div',null,'gb-card-top');
  const badge=node('span',dday,'gb-dday');
  if(row.closed||row.cancelled||row.always||!row.end)badge.dataset.tone='muted';
  top.append(node('b',row.product+round,'gb-product'),badge);
  // Receipt/stage flags are true only when the ledger confirms them;
  // a blank cell is unconfirmed, never shown as not received.
  const received=row.stages?.[2]===true;
  const chip=node('span',received?'✓ 수령 완료':'수령 미확인','gb-chip');
  chip.dataset.done=String(received);
  const stepDefs=[['수령',received],['사진촬영',row.stages?.[3]===true],['원고',row.draftReady===true],['발행',row.stages?.[4]===true]];
  // Only highlight the step right after the last confirmed one: a blank
  // 사진촬영 cell must not mark '사진촬영' current on an already published row.
  const lastStepDone=stepDefs.reduce((last,[,done],i)=>done?i:last,-1);
  const currentIdx=stepDefs.findIndex(([,done],i)=>i>lastStepDone&&!done);
  const steps=node('ol',null,'gb-steps');
  stepDefs.forEach(([label,done],i)=>{
   const li=node('li',null,'gb-step');
   li.dataset.state=done?'done':i===currentIdx?'current':'todo';
   li.append(node('i',done?'✓':String(i+1)),node('span',label));
   steps.append(li);
  });
  const nextText=row.end===todayIso?'마감 안내':(['협의 확인','확정 확인','제품 수령 확인','사진 촬영','원고 배포','마감·정산 확인'][row.currentStageIndex]??row.currentStage??'진행 중');
  const nextbar=node('div',null,'gb-nextbar');
  nextbar.append(node('b','→ 다음 행동'),node('span',nextText));
  summary.append(top,node('span',(row.channel||'채널 미확인')+' · '+period,'gb-meta'),chip,steps,nextbar);
  const detail=node('div',null,'gb-detail');
  const detailSteps=node('ol');
  GROUPBUY_STAGES.forEach((stage,i)=>{
   const li=node('li',stage+' · '+(row.stages?.[i]?'확인':'미확인'));
   li.dataset.done=String(row.stages?.[i]===true);detailSteps.append(li);
  });
  detail.append(detailSteps);facts(detail,row);card.append(summary,detail);return card;
 }
 function draw(){
  if(disposed)return;
  // Keep the reader where they are across a genuine data refresh:
  // rebuilding the list must not throw scroll back to the top.
  const win=doc.defaultView,scrollY=win?.scrollY??0;
  wrap.replaceChildren();
  const head=node('div',null,'gb-head'),tools=node('div',null,'gb-tools');
  head.append(node('h3','공동구매 관리'));
  if(typeof onRefresh==='function'){
   const refresh=node('button','원본 새로고침');refresh.type='button';refresh.disabled=state.status==='loading';
   refresh.onclick=()=>onRefresh();tools.append(refresh);
  }
  const valid=Array.isArray(state.rows);
  const rows=valid?state.rows:[];
  head.append(tools);wrap.append(head);
  const status=({
   loading:'원장 조회 중',ready:'원본 시트 연결',stale:'조회 실패 · 마지막 정상 결과 유지',
   error:'원장 조회 실패',unlinked:'공동구매 원본 미연결',owner_required:'소유자 확인 후 표시됩니다.'
  })[state.status]??'연결 상태 미확인';
  const row=node('p',status,'gb-status');row.setAttribute('role','status');
  if(Number.isFinite(state.observedAt)&&state.observedAt>0){
   row.append(' · '+new Intl.DateTimeFormat('ko-KR',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Seoul'}).format(new Date(state.observedAt))+' KST');
  }
  wrap.append(row);
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const addDays=(iso,n)=>new Date(Date.parse(iso+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
  const weekEnd=addDays(today,6);
  const active=rows.filter(r=>!r.closed&&!r.cancelled);
  const done=rows.filter(r=>r.closed||r.cancelled);
  const period=active.filter(r=>!r.always);
  const always=active.filter(r=>r.always);
  const dueToday=period.filter(r=>r.end===today).length;
  const dueWeek=period.filter(r=>r.end&&r.end>=today&&r.end<=weekEnd).length;
  const needAction=active.filter(r=>Number.isInteger(r.currentStageIndex)&&r.currentStageIndex>=0).length;
  const tiles=node('div',null,'gb-tiles gb-kpis');
  const tile=(label,value,key,icon)=>{const t=node('button',null,'gb-tile gb-kpi');t.type='button';t.dataset.icon=icon;t.setAttribute('aria-pressed',String(filter===key));const num=node('b');const m=/^(\d+)(건)$/.exec(value);if(m)num.append(m[1],node('em',' '+m[2]));else num.textContent=value;t.append(node('span',label),num);t.onclick=()=>{filter=filter===key?'all':key;draw();wrap.querySelector('#gb-todo')?.scrollIntoView({behavior:'smooth',block:'start'});};tiles.append(t);};
  tile('오늘 마감',valid?dueToday+'건':'미연동','today','◷');
  tile('이번 주 마감',valid?dueWeek+'건':'미연동','week','▦');
  tile('진행 중',valid?active.length+'건':'미연동','active','▤');
  tile('다음 행동 필요',valid?needAction+'건':'미연동','action','!');
  wrap.append(tiles);
  if(!valid||!['ready','stale'].includes(state.status)){
   if(valid&&['ready','stale'].includes(state.status))wrap.append(node('p','표시할 공동구매가 없습니다.'));
  }else{
   const nextAction2=r=>r.end===today?'마감 안내':(['협의 확인','확정 확인','제품 수령 확인','사진 촬영','원고 배포','마감·정산 확인'][r.currentStageIndex]??'진행 중');
   const todoSec=node('section',null,'gb-sec');todoSec.id='gb-todo';
   const inFilter=r=>filter==='all'?true:filter==='today'?r.end===today:filter==='week'?(r.end&&r.end>=today&&r.end<=weekEnd):filter==='action'?(Number.isInteger(r.currentStageIndex)&&r.currentStageIndex>=0):true;
   const todo=[...period].filter(inFilter).sort((a,b)=>{
     const rank=r=>r.end===today?0:(r.end&&r.end<=weekEnd?1:(!r.end?2:3));
     return rank(a)-rank(b)||(a.end||'9999').localeCompare(b.end||'9999')||a.sheetRow-b.sheetRow;});
   todoSec.append(node('h4','지금 할 일 '+todo.length+'건'));
   if(filter!=='all')todoSec.append(node('p','KPI 필터 적용 중 · 같은 타일을 다시 누르면 전체 보기','gb-filter-note'));
   if(!todo.length)todoSec.append(node('p','해당하는 공구가 없습니다.','gb-empty'));
   for(const r of todo)todoSec.append(item(r));
   wrap.append(todoSec);
   const cal=node('section',null,'gb-cal');cal.id='gb-calendar';
   const dow=(new Date(today+'T00:00:00Z').getUTCDay()+6)%7;
   const monday=addDays(today,-dow);
   cal.append(node('h4','2주 일정 · '+monday+' ~ '+addDays(monday,13)));
   const nextAction=r=>r.end===today?'마감 안내':(['협의 확인','확정 확인','제품 수령 확인','사진 촬영','원고 배포','마감·정산 확인'][r.currentStageIndex]??'진행 중');
   const dday=r=>!r.end?'종료일 미정':r.end===today?'D-Day':'D-'+Math.round((Date.parse(r.end)-Date.parse(today))/86400000);
   for(let w=0;w<2;w++){
    const weekStart=addDays(monday,w*7),weekEnd2=addDays(weekStart,6);
    const block=node('div',null,'gb-week');
    block.append(node('p',(w+1)+'주차 '+weekStart+' ~ '+weekEnd2,'gb-week-title'));
    const head=node('div',null,'gb-days');
    ['월','화','수','목','금','토','일'].forEach((d,i)=>{const iso=addDays(weekStart,i);const c=node('span',d+' '+Number(iso.slice(8)),iso===today?'gb-today':'');head.append(c);});
    block.append(head);
    const inWeek=period.filter(r=>r.start&&r.end&&r.start<=weekEnd2&&r.end>=weekStart)
      .sort((a,b)=>a.end.localeCompare(b.end)||a.sheetRow-b.sheetRow);
    if(!inWeek.length)block.append(node('p','이 주 기간 공구가 없습니다.','gb-empty'));
    for(const r of inWeek){
     const grid=node('div',null,'gb-gantt');
     const from=Math.max(0,Math.round((Date.parse(r.start)-Date.parse(weekStart))/86400000));
     const to=Math.min(6,Math.round((Date.parse(r.end)-Date.parse(weekStart))/86400000));
     const bar=node('button',r.product+' · '+dday(r),'gb-bar');bar.type='button';bar.style.background=['#c66b4a','#e0a184','#93a98b','#c9b18c'][Math.abs(r.sheetRow)%4];
     bar.style.gridColumn=(from+1)+' / '+(to+2);
     bar.title=r.product+' '+r.start+' ~ '+r.end;
     bar.onclick=()=>{if(!wrap.querySelector('[data-gb-id="'+CSS.escape(r.id)+'"]')){filter='all';draw();}const el=wrap.querySelector('[data-gb-id="'+CSS.escape(r.id)+'"]');if(el){el.open=true;expanded.add(r.id);el.scrollIntoView({behavior:'smooth',block:'center'});}};
     grid.append(bar);block.append(grid);
    }
    cal.append(block);
   }
   wrap.append(cal);
   const alwaysFold=node('details',null,'gb-fold');alwaysFold.id='gb-always';
   alwaysFold.open=folds.always;
   alwaysFold.ontoggle=()=>{folds.always=alwaysFold.open;};
   alwaysFold.append(node('summary','∞ 상시 공구 '+always.length+'건'));
   for(const r of [...always].sort((a,b)=>a.sheetRow-b.sheetRow))alwaysFold.append(item(r));
   wrap.append(alwaysFold);
   const fold=node('details',null,'gb-fold');
   fold.open=folds.done;
   fold.ontoggle=()=>{folds.done=fold.open;};
   fold.append(node('summary','▤ 종료·취소 '+done.length+'건'));
   const doneSorted=[...done].sort((a,b)=>(b.end||'').localeCompare(a.end||'')||b.sheetRow-a.sheetRow);
   for(const r of doneSorted)fold.append(item(r));
   wrap.append(fold);
  }
  if(win&&scrollY>0&&Math.abs(win.scrollY-scrollY)>1)win.scrollTo(0,scrollY);
 }
 function render(next={}) {
  if(disposed)return;
  // The host re-renders on a 3s timer with the same state object.
  // Rebuilding the DOM then closes folds and jumps scroll, so skip
  // draws where nothing actually changed.
  if(next.rows===state.rows&&next.status===state.status&&next.observedAt===state.observedAt)return;
  state={...state,...next};
  if(state.status==='owner_required'){
   state={rows:null,observedAt:null,status:'owner_required'};expanded.clear();folds.always=false;folds.done=false;
  }
  const ids=new Set(Array.isArray(state.rows)?formula(state.rows):[]);
  for(const id of expanded)if(!ids.has(id))expanded.delete(id);
  draw();
 }
 function cleanup(){disposed=true;expanded.clear();state={rows:null};root.replaceChildren();}
 draw();
 return Object.freeze({render,cleanup,destroy:cleanup});
}
