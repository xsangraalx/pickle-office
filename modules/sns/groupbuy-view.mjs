import {GROUPBUY_STAGES} from './groupbuy-sheet.mjs';

const STYLE=`
.gb-center{display:grid;gap:10px;min-width:0}.gb-center h3,.gb-center h4,.gb-center p{margin:0}
.gb-center .gb-head,.gb-center .gb-tools{display:flex;align-items:center;gap:10px;justify-content:space-between;flex-wrap:wrap}
.gb-center .gb-row{border:1px solid var(--line,#e4e9df);background:var(--paper,#fff);border-radius:10px}
.gb-center .gb-row summary{padding:9px 11px;cursor:pointer;list-style:none;display:grid;align-items:center;gap:9px;grid-template-columns:minmax(0,2fr) minmax(0,1fr) minmax(0,1.45fr) minmax(0,1fr) minmax(0,.6fr) auto}
.gb-center .gb-row summary::-webkit-details-marker{display:none}
.gb-center .gb-row summary>*{min-width:0;overflow-wrap:anywhere}
.gb-center .gb-row summary span,.gb-center small{font-size:12px;color:var(--muted,#52634f)}
 .gb-center .gb-row summary b{font-size:13px;font-weight:650}
.gb-center .gb-progress{display:grid;gap:3px;min-width:54px}
.gb-center .gb-segments{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:2px;width:100%}
.gb-center .gb-segment{height:5px;border-radius:5px;background:var(--line,#e6e8e5)}
.gb-center .gb-segment[data-state=done]{background:var(--gb-sage,#7fa188)}
.gb-center .gb-segment[data-state=current]{background:var(--gb-purple,#8a73a3)}
.gb-center .gb-current[data-current=true]{font-weight:700;color:var(--gb-purple,#705684)}
.gb-center .gb-detail{border-top:1px solid var(--line,#e4e9df);padding:11px;display:grid;gap:8px}
.gb-center .gb-detail ol{display:flex;flex-wrap:wrap;gap:6px;list-style:none;margin:0;padding:0}
.gb-center .gb-detail li{font-size:11px;border:1px solid #e4e9df;border-radius:7px;padding:4px 6px}
.gb-center .gb-detail li[data-done=true]{background:#e0ece0;color:#35513f}
.gb-center .gb-facts{display:grid;grid-template-columns:minmax(5em,auto) minmax(0,1fr);gap:4px 8px;margin:0;font-size:12px}
.gb-center .gb-facts dt,.gb-center .gb-facts dd{margin:0;overflow-wrap:anywhere}
.gb-center .gb-facts dt{font-weight:600}
.gb-center .gb-links{display:flex;gap:10px;flex-wrap:wrap}
.gb-center a,.gb-center button{color:#345342}
@media(max-width:650px){.gb-center .gb-row summary{grid-template-columns:minmax(0,1fr) auto;gap:3px 7px;padding:8px}.gb-center .gb-row summary .gb-product{grid-column:1/-1}.gb-center .gb-row summary span{font-size:11px}.gb-center .gb-row summary em{justify-self:end}}
`;
export function mountGroupbuy(root,{onRefresh=null}={}){
 if(!root?.ownerDocument)throw TypeError('groupbuy_root_required');
 const doc=root.ownerDocument;
 const node=(tag,txt,cls)=>{const e=doc.createElement(tag);if(txt!=null)e.textContent=txt;if(cls)e.className=cls;return e;};
 const wrap=node('section',null,'gb-center'),style=node('style',STYLE);
 let includeClosed=false,state={rows:null,status:'unlinked'},disposed=false;
 const expanded=new Set();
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
  if(row.rate!=null)add('수수료율',row.rate);
  add('원고 준비',row.draftReady?'확인 · 배포와 별개':'미확인');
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
  const card=node('details',null,'gb-row');card.open=expanded.has(row.id);
  card.ontoggle=()=>{if(card.open)expanded.add(row.id);else expanded.delete(row.id);};
  const summary=node('summary');
  const period=[row.start??'시작 미확인',row.end??'종료 미확인'].join(' ~ ');
  const round=row.round?' · '+row.round:row.sourceNo?' · #'+row.sourceNo:'';
  const current=node('span',row.currentStage||'단계 미확인','gb-current');
  current.dataset.current=String(Number.isInteger(row.currentStageIndex)&&row.currentStageIndex>=0);
  const progress=node('span',null,'gb-progress'),bar=node('span',null,'gb-segments');
  bar.setAttribute('aria-hidden','true');
  GROUPBUY_STAGES.forEach((label,i)=>{
   const seg=node('span',null,'gb-segment'),done=row.stages?.[i]===true;
   seg.dataset.state=done?'done':row.currentStageIndex===i?'current':'unknown';
   seg.title=label+' · '+(done?'확인':row.currentStageIndex===i?'현재':'미확인');
   bar.append(seg);
  });
  progress.append(bar,node('span',Number.isInteger(row.completed)&&row.completed>0?'확인 '+row.completed+'/6':'진행 미확인'));
  summary.append(node('b',row.product+round,'gb-product'),node('span',row.channel||'채널 미확인'),
    node('span',period),current,progress,node('span','상세'));
  const detail=node('div',null,'gb-detail');
  const steps=node('ol');
  GROUPBUY_STAGES.forEach((stage,i)=>{
   const li=node('li',stage+' · '+(row.stages?.[i]?'확인':'미확인'));
   li.dataset.done=String(row.stages?.[i]===true);steps.append(li);
  });
  detail.append(steps);facts(detail,row);card.append(summary,detail);return card;
 }
 function draw(){
  if(disposed)return;
  wrap.replaceChildren();
  const head=node('div',null,'gb-head'),tools=node('div',null,'gb-tools');
  head.append(node('h3','공동구매 관리'));
  if(typeof onRefresh==='function'){
   const refresh=node('button','원본 새로고침');refresh.type='button';refresh.disabled=state.status==='loading';
   refresh.onclick=()=>onRefresh();tools.append(refresh);
  }
  const valid=Array.isArray(state.rows);
  const rows=valid?state.rows:[];
  const closed=rows.filter(r=>r.closed).length;
  if(closed){
   const toggle=node('button',includeClosed?'마감 숨기기':'마감 '+closed+'건 보기');
   toggle.type='button';toggle.setAttribute('aria-pressed',String(includeClosed));
   toggle.onclick=()=>{includeClosed=!includeClosed;draw();};tools.append(toggle);
  }
  head.append(tools);wrap.append(head);
  const status=({
   loading:'원장 조회 중',ready:'원본 시트 연결',stale:'조회 실패 · 마지막 정상 결과 유지',
   error:'원장 조회 실패',unlinked:'공동구매 원본 미연결',owner_required:'소유자 확인 후 표시됩니다.'
  })[state.status]??'연결 상태 미확인';
  const row=node('p',status,null);row.setAttribute('role','status');
  if(Number.isFinite(state.observedAt)&&state.observedAt>0){
   row.append(' · '+new Intl.DateTimeFormat('ko-KR',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Seoul'}).format(new Date(state.observedAt))+' KST');
  }
  if(valid)row.append(' · 미마감 '+rows.filter(r=>!r.closed&&!r.cancelled).length+'건');
  wrap.append(row);
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const bucket=r=>r.closed?5:r.cancelled?4:r.end&&r.end<today?3:r.start&&r.start>today?1:
    r.start&&r.start<=today&&r.end&&r.end>=today?0:2;
  const show=rows.filter(r=>!r.closed||includeClosed);
  show.sort((a,b)=>bucket(a)-bucket(b)||
    (bucket(a)===3?(b.end||'').localeCompare(a.end||''):(a.start||'9999').localeCompare(b.start||'9999'))||
    a.sheetRow-b.sheetRow);
  if(!show.length&&valid&&['ready','stale'].includes(state.status))wrap.append(node('p','표시할 공동구매가 없습니다.'));
  else {
   let grouped=false;
   for(const r of show){
    if(!grouped&&bucket(r)===3){wrap.append(node('h4','종료일 경과 · 마감 미확인'));grouped=true;}
    wrap.append(item(r));
   }
  }
 }
 function render(next={}) {
  if(disposed)return;
  state={...state,...next};
  if(state.status==='owner_required'){
   state={rows:null,observedAt:null,status:'owner_required'};expanded.clear();includeClosed=false;
  }
  const ids=new Set(Array.isArray(state.rows)?formula(state.rows):[]);
  for(const id of expanded)if(!ids.has(id))expanded.delete(id);
  draw();
 }
 function cleanup(){disposed=true;expanded.clear();state={rows:null};root.replaceChildren();}
 draw();
 return Object.freeze({render,cleanup,destroy:cleanup});
}
