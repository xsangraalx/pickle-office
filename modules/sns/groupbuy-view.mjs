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
.gb-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px}
.gb-tile{border:1px solid var(--line,#e4e9df);background:var(--paper,#fff);border-radius:10px;padding:10px 12px;display:grid;gap:2px}
.gb-tile b{font-size:20px}.gb-tile span{font-size:12px;color:var(--muted,#52634f)}
.gb-badge{display:inline-block;border:1px solid #d8c9a3;background:#faf3df;border-radius:999px;padding:1px 7px;font-size:11px}
.gb-fold>summary{cursor:pointer;font-weight:650;padding:8px 2px}
.gb-fold{display:grid;gap:8px}
@media(max-width:650px){.gb-center .gb-row summary{grid-template-columns:minmax(0,1fr) auto;gap:3px 7px;padding:8px}.gb-center .gb-row summary .gb-product{grid-column:1/-1}.gb-center .gb-row summary span{font-size:11px}.gb-center .gb-row summary em{justify-self:end}}
`;
export function mountGroupbuy(root,{onRefresh=null}={}){
 if(!root?.ownerDocument)throw TypeError('groupbuy_root_required');
 const doc=root.ownerDocument;
 const node=(tag,txt,cls)=>{const e=doc.createElement(tag);if(txt!=null)e.textContent=txt;if(cls)e.className=cls;return e;};
 const wrap=node('section',null,'gb-center'),style=node('style',STYLE);
 let state={rows:null,status:'unlinked'},disposed=false;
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
  if(row.type)add('유형',row.type);
  if(row.rate!=null)add('수수료율',row.rate);
  const won=v=>v==null?'미입력':new Intl.NumberFormat('ko-KR').format(v)+'원';
  add('판매가격',won(row.salePrice));
  add('판매수량',row.saleQty==null?'미입력':new Intl.NumberFormat('ko-KR').format(row.saleQty)+'개');
  add('정산금액',won(row.settlement));
  if(row.crm)add('CRM','공구 후 링크 유지');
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
  const period=[row.start??'시작 미확인',row.always?'상시':row.end??'종료 미확인'].join(' ~ ');
  const todayIso=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const dday=row.cancelled?'취소':row.closed?'종료':row.always?'상시':!row.end?'종료일 미정':
   row.end===todayIso?'D-Day':'D-'+Math.round((Date.parse(row.end)-Date.parse(todayIso))/86400000);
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
    node('span',period+' · '+dday),current,progress,node('span','상세'));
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
  head.append(tools);wrap.append(head);
  const status=({
   loading:'원장 조회 중',ready:'원본 시트 연결',stale:'조회 실패 · 마지막 정상 결과 유지',
   error:'원장 조회 실패',unlinked:'공동구매 원본 미연결',owner_required:'소유자 확인 후 표시됩니다.'
  })[state.status]??'연결 상태 미확인';
  const row=node('p',status,null);row.setAttribute('role','status');
  if(Number.isFinite(state.observedAt)&&state.observedAt>0){
   row.append(' · '+new Intl.DateTimeFormat('ko-KR',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Seoul'}).format(new Date(state.observedAt))+' KST');
  }
  wrap.append(row);
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const weekEnd=new Date(Date.parse(today+'T00:00:00Z')+6*86400000).toISOString().slice(0,10);
  const active=rows.filter(r=>!r.closed&&!r.cancelled);
  const done=rows.filter(r=>r.closed||r.cancelled);
  const dueWeek=active.filter(r=>r.end&&r.end>=today&&r.end<=weekEnd).length;
  const settled=rows.filter(r=>r.settlement!=null);
  const tiles=node('div',null,'gb-tiles');
  const tile=(label,value)=>{const t=node('div',null,'gb-tile');t.append(node('span',label),node('b',value));tiles.append(t);};
  tile('진행 중 공구',valid?active.length+'건':'미연동');
  tile('이번 주 마감',valid?dueWeek+'건':'미연동');
  tile('정산금액 합계',settled.length?new Intl.NumberFormat('ko-KR').format(settled.reduce((a,r)=>a+r.settlement,0))+'원':'미입력');
  tile('종료·취소',valid?done.length+'건':'미연동');
  wrap.append(tiles);
  if(!valid||!['ready','stale'].includes(state.status)){
   if(valid&&['ready','stale'].includes(state.status))wrap.append(node('p','표시할 공동구매가 없습니다.'));
  }else{
   wrap.append(node('h4','진행 중 공구 '+active.length+'건'));
   const sorted=[...active].sort((a,b)=>(a.end||'9999').localeCompare(b.end||'9999')||a.sheetRow-b.sheetRow);
   if(!sorted.length)wrap.append(node('p','진행 중인 공동구매가 없습니다.'));
   for(const r of sorted)wrap.append(item(r));
   const fold=node('details',null,'gb-fold');
   fold.append(node('summary','종료·취소 공구 '+done.length+'건 보기'));
   const doneSorted=[...done].sort((a,b)=>(b.end||'').localeCompare(a.end||'')||b.sheetRow-a.sheetRow);
   for(const r of doneSorted)fold.append(item(r));
   wrap.append(fold);
   const edu=node('details',null,'gb-fold');
   const eduState=state.education??{rows:null,status:'unlinked'};
   const eduRows=Array.isArray(eduState.rows)?eduState.rows:[];
   edu.append(node('summary','교육 블로그 자동화'+(eduRows.length?' '+eduRows.length+'건':'')));
   if(eduRows.length){
    const byCompany=new Map(),byStatus=new Map();
    for(const r of eduRows){
     if(r.company)byCompany.set(r.company,(byCompany.get(r.company)??0)+1);
     const st=r.status||'상태 미입력';byStatus.set(st,(byStatus.get(st)??0)+1);
    }
    const fmt=m=>[...m.entries()].sort((a,b)=>b[1]-a[1]).map(([k,v])=>k+' '+v+'건').join(' · ');
    edu.append(node('p','업체별 '+fmt(byCompany)+' / 상태별 '+fmt(byStatus)+' · 공구 판매 실적과 합치지 않습니다.'));
    for(const r of eduRows){
     const card=node('details',null,'gb-row');
     const summary=node('summary');
     summary.append(node('b',r.title||r.keyword||r.id,'gb-product'),
       node('span',r.company||'업체 미입력'),
       node('span',[r.account,r.keyword].filter(Boolean).join(' · ')||'계정·키워드 미입력'),
       node('span',r.status||'상태 미입력','gb-current'),
       node('span',r.published?'발행 '+r.published:r.planned?'예정 '+r.planned:'일정 미입력'),
       node('span','상세'));
     const detail=node('div',null,'gb-detail');
     const list=node('dl',null,'gb-facts');
     const add=(title,value)=>{if(value)list.append(node('dt',title),node('dd',value));};
     add('콘텐츠 ID',r.id);add('업체명',r.company);add('운영계정',r.account);
     add('메인 키워드',r.keyword);add('발행 상태',r.status);
     add('발행 예정일',r.planned);add('실제 발행일',r.published);
     detail.append(list);
     const urls=node('div',null,'gb-links');
     for(const [title,raw] of [['발행 글',r.url],['제휴 링크',r.affiliate]]){
      const href=safeUrl(raw);if(!href)continue;
      const a=node('a',title);a.href=href;a.target='_blank';a.rel='noopener noreferrer';urls.append(a);
     }
     if(urls.childNodes.length)detail.append(urls);
     card.append(summary,detail);edu.append(card);
    }
   }else if(eduState.status==='error'){
    edu.append(node('p','교육 자동화 원장을 읽지 못했습니다. 원본 새로고침 후에도 같으면 원장 등록 상태를 확인해 주세요.'));
   }else{
    edu.append(node('p','연결 없음 · 교육 자동화 원장(콘텐츠관리 탭)이 등록된 원장 목록에서 확인되지 않았습니다.'));
   }
   wrap.append(edu);
  }
 }
 function render(next={}) {
  if(disposed)return;
  state={...state,...next};
  if(state.status==='owner_required'){
   state={rows:null,observedAt:null,status:'owner_required'};expanded.clear();
  }
  const ids=new Set(Array.isArray(state.rows)?formula(state.rows):[]);
  for(const id of expanded)if(!ids.has(id))expanded.delete(id);
  draw();
 }
 function cleanup(){disposed=true;expanded.clear();state={rows:null};root.replaceChildren();}
 draw();
 return Object.freeze({render,cleanup,destroy:cleanup});
}
