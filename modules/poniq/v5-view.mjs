// V5 visuals from the design handoff. Render only the existing owner bridge's
// runtime projection; no fixture, write API, backup, or browser persistence.
export const v5Tabs = ['overview','board','operations','channels','documents','suppliers','sourcing'];
const nav = [
  ['overview','◫','한눈에 보기','요약'],['board','▦','출시 단계 보드','업무'],
  ['operations','◉','제품 · 판매 관리','제품'],['channels','↗','판매 채널','판매'],
  ['documents','▤','포니크 문서함','문서']
];
const stages=['제조·샘플','통관·물류','판매 준비','광고·리뷰','첫 판매'];
const lanes=['진행 전','진행 중','확인 필요'];
const money=n=>Number.isFinite(n)?n.toLocaleString('ko-KR')+'원':null;
const qty=n=>Number.isFinite(n)?n.toLocaleString('ko-KR')+'개':null;
const entries=x=>Array.isArray(x)?x:[];
const lane=t=>t.status==='예정'?'진행 전':t.status==='진행 중'?'진행 중':'확인 필요';
const openTasks=tasks=>tasks.filter(t=>!['완료','취소'].includes(t.status));
const saleStages=['통관·물류','판매 준비','광고·리뷰','첫 판매'];
const dueLabels={overdue:'기한 지남',today:'오늘 마감',upcoming:'예정 마감',undated:'마감 미정',unknown:'날짜 확인 필요'};
const kstToday=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function dueBucket(value,today=kstToday()){
  const text=String(value??'').trim();
  if(!text)return 'undated';
  const m=text.match(/^(\d{4})[-/.]\s*(\d{1,2})[-/.]\s*(\d{1,2})\.?$/);
  if(!m)return 'unknown';
  const key=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
  const date=new Date(key+'T00:00:00Z');
  if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==key)return 'unknown';
  return key<today?'overdue':key===today?'today':'upcoming';
}
export function saleChecklist(tasks,filters={},today=kstToday()){
  return openTasks(entries(tasks)).filter(t=>saleStages.includes(t.stage)&&
    (!filters.stage||filters.stage===t.stage)&&
    (!filters.owner||filters.owner===(t.owner||'담당 미정'))&&
    (!filters.due||filters.due===dueBucket(t.due,today))&&
    (!filters.status||filters.status===(t.status||'상태 미확인')));
}
const sortedOwners=tasks=>[...new Set(tasks.map(t=>t.owner).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ko'));
const ownerClass=(owner,owners)=>owner?'sale-owner-'+(owners.indexOf(owner)%6):'sale-owner-empty';
export function groupOperations(tasks,recent){
  const followUps=openTasks(entries(tasks)).filter(t=>t.stage==='제조·샘플');
  const checks=[],done=[];
  for(const item of [...entries(recent)].reverse()){
    (String(item.finishedAt??'').trim()?done:checks).push(item);
  }
  return {followUps,checks,done};
}
function safeLink(v) {
  try { const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null; }
  catch { return null; }
}
export function renderPoniqV5(body, {data, index, filter, change, refresh, canRefresh, busy, status, observed}) {
  const doc=body.ownerDocument;
  const page=v5Tabs[index]||'overview', active=page==='suppliers'||page==='sourcing'?'operations':page;
  const title=nav.find(([p])=>p===page)?.[2] ||
    (page==='suppliers'?'제조사 · 비용 상세':'신규 소싱 검토');
  const make=(parent,tag,cls,txt)=>{
    const e=doc.createElement(tag); if(cls)e.className=cls; if(txt!=null)e.textContent=txt; parent.append(e);return e;
  };
  const click=(parent,text,fn,cls='btn')=>{const b=make(parent,'button',cls,text);b.type='button';b.onclick=fn;return b;};
  const go=(parent,text,target,cls)=>click(parent,text,()=>change(v5Tabs.indexOf(target)),cls);
  const root=make(body,'div','pqv5 shell'+(page==='overview'?' pq-overview':'')+(data?'':' is-unlinked'));
  const aside=make(root,'aside','sidebar');
  const brand=make(aside,'div','brand');make(brand,'div','mark','p');
  make(make(brand,'div','brandname','poniq'),'small',null,'LAUNCH DESK');
  make(aside,'div','navlabel','WORKSPACE');
  const menu=(parent,cls,mobile)=>{
    const n=make(parent,'nav',cls);n.setAttribute('aria-label',mobile?'포니크 모바일 메뉴':'포니크 메뉴');
    for(const [key,icon,label,short] of nav){
      const b=go(n,null,key,key===active?'active':'');
      b.className=key===active?'active':'';
      if(key===active)b.setAttribute('aria-current','page');
      const i=make(b,'span','icon',icon);i.setAttribute('aria-hidden','true');
      make(b,'span',null,mobile?short:label);
    }
  };
  menu(aside,'nav',false);
  const foot=make(aside,'div','sidefoot');make(foot,'b',null,'poniq / Launch Desk');
  make(foot,'div',null,'기존 비공개 원장 · 읽기 전용');
  const main=make(root,'main','main');
  const top=make(main,'div','topline');
  const compact=page==='overview';
  if(compact){make(top,'h1','overview-title','포니크 출시, 한 화면에서');}
  else{const crumb=make(top,'div','crumb');make(crumb,'span','mobiletop','poniq');make(crumb,'b',null,title);}
  const rb=click(make(top,'div','actions'),busy?'조회 중…':'↻ 새로고침',refresh,'btn soft pq-refresh');
  rb.disabled=!canRefresh||busy;rb.title='비공개 구글시트 원본을 다시 조회합니다.';
  const hero=compact?make(main,'div','overview-source'):make(main,'header','hero');
  const desc={
    board:['Operations',title,'업무를 검색하고 상태·담당자·마감일을 확인하세요. 업무 수정은 기존 원장에서 진행합니다.'],
    operations:['Product economics',title,'발주 수량과 물류 현황을 확인하세요.'],
    suppliers:['Sourcing & landed cost',title,'원장에서 확인된 공급가와 최소 수량만 표시합니다.'],
    sourcing:['Sourcing',title,'원장에 등록된 제품·샘플 후보를 확인하세요.'],
    channels:['Go to market',title,'판매 준비와 광고·리뷰 관련 출시 업무를 확인하세요.'],
    documents:['Poniq archive',title,'출시 업무에 등록된 자료 링크를 한곳에서 엽니다.']
  }[page];
  if(!compact){const intro=make(hero,'div');make(intro,'div','eyebrow',desc[0]);make(intro,'h1',null,desc[1]);make(intro,'p',null,desc[2]);}
  const stamp=make(hero,'span','updated','마지막 원장 수집 · '+(data?observed:'미확인'));
  stamp.dataset.focus='stamp';
  make(compact?hero:main,'p','note',status || (data?'구글시트 원본 · 읽기 전용':'구글시트 원본 미연결')).setAttribute('role','status');
  const launch=data?.launch, tasks=entries(launch?.tasks), pending=openTasks(tasks);
  const pill=(parent,label)=>make(parent,'span','pill '+({'완료':'p-done','진행 중':'p-progress','확인 필요':'p-check','보류':'p-check'}[label]||'p-before'),label||'상태 미확인');
  const empty=(parent,connected,msg)=>make(parent,'p','empty',connected?msg:'원본 미연결');
  const section=(parent,label,cls='card')=>{const c=make(parent,'article',cls);const h=make(c,'div','sectionhead');make(h,'h2',null,label);return [c,h];};
  const row=(parent,label,meta)=>{
    const r=make(parent,'div','minirow');make(r,'strong',null,label); if(meta)make(r,'small',null,meta);return r;
  };
  const link=(parent,label,url)=>{
    if(!safeLink(url))return;
    const a=make(parent,'a','btn small',label);a.href=safeLink(url);a.target='_blank';a.rel='noopener noreferrer';
  };
  const meta=t=>[t.stage,t.owner,t.due?'마감 '+t.due:'마감 미정'].filter(Boolean).join(' · ');
  const taskRow=(parent,t)=>{
    const item=make(parent,'div','minirow taskline');
    make(item,'strong','taskline-title',t.name);
    const detail=make(item,'div','taskline-details');
    if(t.stage)make(detail,'span','taskline-stage',t.stage);
    const ownerLabel=make(detail,'span','taskline-person');
    make(ownerLabel,'span','taskline-key','담당 ');
    make(ownerLabel,'span',null,t.owner||'미정');
    const dueLabel=make(detail,'span','taskline-due');
    make(dueLabel,'span','taskline-key','마감 ');
    make(dueLabel,'span',null,t.due||'미정');
    pill(item,t.status);
  };
  const table=(parent,head,rows)=>{
    const wrap=make(parent,'div','tablewrap');const t=make(wrap,'table');const headers=make(make(t,'thead'),'tr');
    for(const label of head){make(headers,'th',null,label).scope='col';}
    const tb=make(t,'tbody');
    for(const values of rows){const r=make(tb,'tr');values.forEach(v=>make(r,'td',null,v??'미확인'));}
    return wrap;
  };
  const source=data?.sourcing2026, candidates=entries(source?.products).filter(x=>!['보류','취소','반려'].includes(x.decision));
  if(page==='board') link(top.querySelector('.actions'),'업무 원장 열기',data?.sourceLinks?.launch);
  if(page==='overview'){
    const stats=make(main,'div','grid stats');
    for(const [label,value,sub] of [
      ['완료 / 전체',launch?launch.done+' / '+launch.active:'—','취소 업무 제외'],
      ['진행 중',launch?pending.filter(t=>lane(t)==='진행 중').length:'—','현재 진행 중인 업무'],
      ['확인 필요',launch?pending.filter(t=>lane(t)==='확인 필요').length:'—','보류·상태 미확인 포함'],
      ['발주 수량',qty(data?.orderTotal)??'—','판매 가능 재고와 별도']
    ]){const c=make(stats,'article','card stat');make(c,'div','stathead',label);make(c,'div','statnum',value);make(c,'div','statnote',sub);}
    const [progress]=section(main,'출시 흐름','card overview-flow');
    const flow=make(progress,'div','overview-flow-body');
    const prog=make(flow,'div','progresswrap'), ring=make(prog,'div','ring');
    const pct=launch?.progressPct;ring.dataset.label=Number.isFinite(pct)?pct+'%':'—';
    if(Number.isFinite(pct))ring.style.setProperty('--pct',String(Math.min(100,Math.max(0,pct))));
    ring.setAttribute('aria-hidden','true');
    make(prog,'b',null,launch?launch.done+' / '+launch.active+' 완료':'— / — 완료');
    const timeline=make(flow,'div','timeline');
    const current=stages.find(s=>{const x=entries(launch?.byStage).find(a=>a.stage===s);return x&&x.done<x.total;});
    for(const s of stages){const x=entries(launch?.byStage).find(a=>a.stage===s);const step=make(timeline,'div','step '+(x&&x.done===x.total?'done':s===current?'current':''));
      make(step,'div','dot');make(step,'b',null,s);make(step,'small',null,x?x.done+' / '+x.total:launch?'기록 없음':'—');
    }
    const [focus,fh]=section(main,'먼저 확인할 업무','card focus overview-focus');go(fh,'전체 보드','board','btn small soft');
    const focusItems=[...pending].sort((a,b)=>(lanes.indexOf(lane(b))-lanes.indexOf(lane(a)))||String(a.due||'9999').localeCompare(String(b.due||'9999'))).slice(0,4);
    if(!focusItems.length)empty(focus,launch,'미완료 업무 없음');
    else{
      const today=kstToday(), saleOwners=sortedOwners(saleChecklist(tasks,{},today));
      const owners=[...saleOwners,...sortedOwners(pending).filter(owner=>!saleOwners.includes(owner))];
      const headers=['업무명','분류','담당자','마감','상태'];
      const wrap=make(focus,'div','sale-tablewrap');
      const grid=make(wrap,'table','sale-table overview-table');
      grid.setAttribute('aria-label','먼저 확인할 업무');
      const head=make(make(grid,'thead'),'tr');
      for(const label of headers)make(head,'th',null,label).scope='col';
      const rows=make(grid,'tbody');
      const tag=(parent,label,cls)=>make(parent,'span','overview-chip '+cls,label);
      for(const t of focusItems){
        const r=make(rows,'tr');
        const [name,stage,owner,due,state]=headers.map((label,i)=>{
          const cell=make(r,'td');
          if(i>0)make(cell,'span','overview-field',label).setAttribute('aria-hidden','true');
          return cell;
        });
        make(name,'strong',null,t.name);
        tag(stage,t.stage||'미분류','sale-stage');
        tag(owner,t.owner||'담당 미정',ownerClass(t.owner,owners));
        const bucket=dueBucket(t.due,today);
        const dueTag=tag(due,bucket==='undated'?dueLabels.undated:t.due,'sale-due overview-due-'+bucket);
        if(bucket!=='undated')make(dueTag,'small',null,dueLabels[bucket]);
        pill(state,t.status);
      }
    }
    const lower=make(main,'div','grid cols');
    const [stock,sh]=section(lower,'제품별 재고 스냅샷');go(sh,'제품 보기','operations','btn small');
    if(entries(data?.products).length){
      table(stock,['제품 / SKU','발주 수량','판매 가능 재고'],data.products.map(t=>[t.model,qty(t.orderedQty),'재고 원장 미연결'])).classList.add('pq-stock-snapshot');
    } else empty(stock,data,'제품별 발주 수량을 확인할 수 없습니다.');
    make(stock,'p','footerhint','발주 수량은 실입고 및 판매 가능 재고와 별개입니다.');
    const [orders]=section(lower,'현재 발주 요약');row(orders,'원장 기준 발주 수량',qty(data?.orderTotal)||'미확인');
    for(const v of entries(data?.logistics?.recent).slice(-3).reverse())row(orders,v.content,v.finishedAt||v.startedAt);
    if(launch){const done=make(main,'details','card');make(done,'summary',null,'완료 이력');for(const t of tasks.filter(t=>t.status==='완료'))taskRow(done,t);}
  } else if(page==='board'){
    make(main,'p','note','완료된 업무는 보드에서 숨기고 출시 집계에는 포함합니다. 취소 업무는 집계에서 제외합니다.');
    const ctl=make(main,'div','toolbar');ctl.style.marginBottom='14px';
    const search=make(ctl,'input','search');search.type='search';search.placeholder='업무명, 담당자 검색';search.setAttribute('aria-label','업무 검색');
    const sc=make(ctl,'select','select');sc.setAttribute('aria-label','업무 영역');
    let criteria=typeof filter==='object'&&filter!==null?filter:{q:'',stage:''};
    search.value=criteria.q||'';
    for(const k of ['',...new Set(pending.map(t=>t.stage).filter(Boolean))]){const opt=make(sc,'option',null,k||'모든 업무 영역');opt.value=k;}
    sc.value=criteria.stage||'';
    const board=make(main,'div','board');
    const populate=()=>{
      board.replaceChildren();
      const q=(criteria.q||'').trim().toLowerCase();
      for(const name of lanes){
        const l=make(board,'div','lane'), head=make(l,'div','lanehead',name);
        const shown=pending.filter(t=>lane(t)===name&&(!criteria.stage||t.stage===criteria.stage)&&(!q||[t.name,t.owner,t.stage].some(v=>String(v??'').toLowerCase().includes(q))));
        make(head,'span','count',launch?shown.length:'—');
        for(const t of shown){
          const c=make(l,'article','taskcard');
          make(c,'h3',null,t.name);
          link(c,'관련 자료 열기',t.link);
          const info=make(c,'div','taskmeta');
          if(t.stage)make(info,'span','tag',t.stage);
          make(info,'span',null,t.due?'마감 '+t.due:'마감 미정');
          const end=make(c,'div','taskmeta');
          make(end,'span',null,t.owner||'담당 미정');
          pill(end,t.status);
        }
        if(!shown.length)empty(l,launch,'표시할 업무 없음');
      }
    };
    const modify=()=>{criteria.q=search.value;criteria.stage=sc.value;change(index,criteria,{redraw:false});populate();};
    search.oninput=modify;sc.onchange=modify;click(ctl,'초기화',()=>{search.value='';sc.value='';modify();},'btn small');
    populate();
  } else if(page==='operations'){
    const sub=make(main,'div','pq-product-nav');make(sub,'label',null,'제품 · 발주 상세');
    const subButtons=make(sub,'div','toolbar');go(subButtons,'공급처 · 비용 상세','suppliers','btn small soft');go(subButtons,'신규 소싱 검토','sourcing','btn small');
    make(main,'p','note','발주 수량은 입고·판매 가능 재고가 아닙니다. 원가·판매가·순이익은 마진 계산 시트의 계획값입니다.');
    const [inventory]=section(main,'속눈썹 발주 · 제품별 손익 참고');
    const orderRows=entries(data?.products);
    if(orderRows.length){
      const wrap=table(inventory,['제품 / SKU','발주 수량','실입고','판매 수량','판매 가능 재고','예상 원가 / 개','계획 판매가','예상 순이익 / 개','예상 순이익률'],
        orderRows.map(p=>[p.model,qty(p.orderedQty),'미연동','미연동','미연동',money(p.estimatedUnitCost),money(p.plannedPrice),money(p.estimatedProfit),Number.isFinite(p.estimatedProfitPct)?p.estimatedProfitPct+'%':null]));
      wrap.classList.add('product-table');
      wrap.tabIndex=0;
      wrap.setAttribute('aria-label','제품별 발주와 계획 손익 표 · 필요한 경우 좌우로 스크롤');
    }else empty(inventory,data,'제품별 발주 기록을 확인할 수 없습니다.');
    const totals=make(main,'div','grid stats product-totals');
    for(const [label,value] of [['총 발주 수량',qty(data?.orderTotal)??'—'],['총 판매 수량','미연동'],['판매 가능 재고','미연동'],
      ['손익 계획 확인',data?orderRows.filter(p=>Number.isFinite(p.estimatedProfit)).length+'개 SKU':'—']]){
      const c=make(totals,'article','card stat');make(c,'div','stathead',label);make(c,'div','statnum',value);
    }
    const [log]=section(main,'발주·생산·물류','card ops-timeline');
    const {followUps,checks,done}=groupOperations(tasks,data?.logistics?.recent);
    const block=(parent,label,total)=>{
      const h=make(parent,'div','ops-heading');
      make(h,'h3',null,label);
      if(total!=null)make(h,'span','ops-count',total+'건');
    };
    const event=(parent,v,isDone)=>{
      const r=make(parent,'li','ops-event');
      const contents=make(r,'div','ops-content');
      const source=String(v.content??'').trim();
      const parts=source.split(/ (?:—|→) /,2);
      const title=parts.length>1&&parts[0].length>=5 ? parts[0] : source;
      make(contents,'strong',null,title||'기록 내용 미확인');
      // The remainder comes from the original note, with no truncation.
      if(title!==source)make(contents,'p',null,source.slice(title.length+3));
      const meta=make(r,'div','ops-meta');
      make(meta,'span','ops-date',isDone ? v.finishedAt : v.startedAt ? v.startedAt+' 기록' : '일자 미확인');
      pill(meta,isDone?'완료':'확인 필요').textContent=isDone?'완료':'완료 미확인';
    };
    if(!data){
      empty(log,false,'');
    }else{
      block(log,'지금 할 일',launch?followUps.length:null);
      const openRows=make(log,'div','ops-open');
      followUps.forEach(t=>taskRow(openRows,t));
      if(!followUps.length)empty(openRows,launch,'남은 제조·샘플 업무가 없습니다.');
      const review=make(log,'div','ops-review');
      block(review,'완료 확인이 필요한 물류 기록',checks.length);
      if(checks.length){
        const list=make(review,'ul','ops-list');
        checks.forEach(v=>event(list,v,false));
      }else empty(review,!!data.logistics,'완료 확인이 필요한 기록이 없습니다.');
      if(done.length){
        const archive=make(log,'details','ops-archive');
        const summary=make(archive,'summary',null);
        make(summary,'span',null,'완료 이력');
        make(summary,'span','ops-count',done.length+'건');
        const list=make(archive,'ul','ops-list');
        done.forEach(v=>event(list,v,true));
      }
    }
  } else if(page==='suppliers'||page==='sourcing'){
    go(main,'제품 관리로 돌아가기','operations','btn small soft');
    const [c,h]=section(main,page==='suppliers'?'확인된 공급가 · 최소 발주 수량':'2026년 소싱 대상 리스트');
    if(page==='suppliers')go(h,'신규 소싱 검토','sourcing','btn small');
    if(page==='sourcing'){
      const picks=make(c,'div','tabs');
      for(const label of ['전체','검토 중','샘플 확인','도입 확정']){
        const b=click(picks,label,()=>change(index,label),'tab '+(filter===label?'active':''));
        b.setAttribute('aria-pressed',String(filter===label));
      }
    }
    link(h,'소싱 원장 열기',data?.sourceLinks?.sourcing);
    const matching=page==='suppliers'||filter==='전체'?candidates:candidates.filter(t=>t.filter===filter);
    if(matching.length)table(c,['제품','단계','공급가','최소 수량','예상 마진율'],matching.map(t=>[t.name,t.stage||null,money(t.supplyPriceKrw),qty(t.moq),Number.isFinite(t.expectedMarginPct)?t.expectedMarginPct+'%':null]));
    else empty(c,source?.status==='connected','표시할 제품 후보 없음');
    if(page==='suppliers')make(c,'p','note','제조사별 견적·3PL 비용은 현재 연결 원장에서 확인되지 않아 표시하지 않습니다.');
    if(page==='sourcing'&&(filter==='전체'||filter==='샘플 확인')){
      const [samples]=section(main,'샘플 후보');
      for(const v of entries(source?.samples))row(samples,v.name,[v.stage,v.status].filter(Boolean).join(' · '));
      if(!entries(source?.samples).length)empty(samples,source?.status==='connected','등록된 샘플 후보 없음');
    }
    if(page==='sourcing'&&data?.newSourcing){
      const [legacy]=section(main,'기존 속눈썹 소싱 탭');
      const rows=entries(data.newSourcing.items).filter(t=>!['보류','취소','반려'].includes(t.status)&&(filter==='전체'||t.status===filter));
      rows.forEach(t=>row(legacy,t.name,t.status));
      if(!rows.length)empty(legacy,true,'표시할 기존 후보 없음');
    }
  } else if(page==='channels'){
    const [c]=section(main,'채널별 준비 상태');empty(c,false,'');
    const [check,checkHead]=section(main,'판매 시작 전 확인','card sale-check');
    const badge=make(checkHead,'span','sale-count');badge.setAttribute('role','status');
    if(!launch){
      empty(check,false,'');
    }else{
      const today=kstToday(), sale=saleChecklist(tasks,{},today);
      const owners=sortedOwners(sale);
      let chosen=typeof filter==='object'&&filter!==null?{...filter}:{};
      const toolbar=make(check,'div','sale-filters');
      const selectors={};
      const unique=(a)=>[...new Set(a)].map(x=>[x,x]);
      const dimensions=[
        ['stage','분류',unique(sale.map(t=>t.stage))],
        ['owner','담당자',unique([...owners,...(sale.some(t=>!t.owner)?['담당 미정']:[])])],
        ['due','마감',Object.entries(dueLabels)],
        ['status','상태',unique(sale.map(t=>t.status||'상태 미확인'))]
      ];
      for(const [key,label,list] of dimensions){
        const field=make(toolbar,'label','sale-filter');
        make(field,'span',null,label);
        const select=make(field,'select','select');
        select.setAttribute('data-sale-filter',key);
        const selected=chosen[key]||'';
        const options=[['','전체'],...list];
        if(selected&&!options.some(([v])=>v===selected))options.push([selected,selected]);
        for(const [v,text] of options){const option=make(select,'option',null,text);option.value=v;}
        select.value=selected;selectors[key]=select;
      }
      const reset=click(toolbar,'초기화',()=>{
        chosen={};Object.values(selectors).forEach(el=>{el.value='';});commit();
      },'btn small');
      const wrap=make(check,'div','sale-tablewrap');
      const grid=make(wrap,'table','sale-table');grid.setAttribute('aria-label','판매 시작 전 남은 업무');
      const heads=['업무명','분류','담당자','마감','상태'];
      const tr=make(make(grid,'thead'),'tr');
      for(const h of heads){make(tr,'th',null,h).scope='col';}
      const rows=make(grid,'tbody'), message=make(check,'p','empty');
      function commit(){
        change(index,chosen,{redraw:false});
        paint();
      }
      const filterChip=(parent,label,key,value,cls)=>{
        const chip=click(parent,label,()=>{
          selectors[key].value=chosen[key]===value?'':value;
          chosen[key]=selectors[key].value;commit();selectors[key].focus();
        },'sale-chip '+cls);
        chip.setAttribute('aria-pressed',String(chosen[key]===value));
        chip.title='이 항목으로 필터링';
      };
      function paint(){
        const matched=saleChecklist(tasks,chosen,today);
        badge.textContent=(Object.values(chosen).some(Boolean)?'필터 결과 ':'남은 업무 ')+matched.length+'건';
        reset.disabled=!Object.values(chosen).some(Boolean);
        rows.replaceChildren();
        wrap.hidden=!matched.length;message.hidden=!!matched.length;
        message.textContent=sale.length?'선택한 조건에 맞는 남은 업무가 없습니다.':'남은 판매 준비 업무가 없습니다.';
        for(const t of matched){
          const r=make(rows,'tr');
          const fields=heads.map(h=>{const td=make(r,'td');td.dataset.label=h;return td;});
          make(fields[0],'strong',null,t.name);
          filterChip(fields[1],t.stage,'stage',t.stage,'sale-stage');
          const o=t.owner||'담당 미정';
          const color=ownerClass(t.owner,owners);
          filterChip(fields[2],o,'owner',o,color);
          const bucket=dueBucket(t.due,today);
          filterChip(fields[3],t.due||'미정','due',bucket,'sale-due '+(bucket==='overdue'?'sale-overdue':''));
          const state=t.status||'상태 미확인';
          filterChip(fields[4],state,'status',state,state==='진행 중'?'p-progress':state==='보류'?'p-check':'p-before');
        }
      }
      for(const [key,select] of Object.entries(selectors))select.onchange=()=>{chosen[key]=select.value;commit();};
      paint();
    }
  } else {
    const cards=make(main,'div','grid docgrid');
    const docs=new Map();
    for(const t of tasks){const url=safeLink(t.link);if(t.status!=='취소'&&url&&!docs.has(url))docs.set(url,t);}
    for(const [url,t] of docs){const c=make(cards,'article','card doc');make(c,'div','docico','▤');
      const d=make(c,'div');link(d,t.name,url);make(d,'p',null,t.stage||'출시 업무');}
    if(!docs.size)empty(main,launch,'출시 업무에 연결된 자료 링크 없음');
    if(data?.sourceLinks?.launch||data?.sourceLinks?.sourcing){
      const [c]=section(main,'연결된 구글시트 원장');
      link(c,'출시 업무 원장 열기',data?.sourceLinks?.launch);
      link(c,'소싱 원장 열기',data?.sourceLinks?.sourcing);
    }
  }
  menu(main,'navbottom',true);
}
