export const steps=['자료 준비','원고 제작','검수·저장','발행 관리','후속 작업'];
const accents=['#6dc9ff','#b598ff','#4dd9c0','#ffbc76','#f595c4'];
const colors={
  곰뎅:['#263f68','#a8cbff'],채티:['#19445a','#98e2ff'],꼬미:['#403562','#d6c2ff'],
  뮤즈:['#54304d','#ffbbdf'],포로리:['#204749','#9de8db'],뭉치:['#51402e','#ffd9a0']
};
export function classify(row){
  const group=/공구|공동구매/.test(row.kind||'')||row.schedules.some(s=>s.kind==='공구 오픈');
  const follow=[];
  if(group||row.carouselRequired)follow.push(['캐러셀 제작','곰뎅',row.carouselDone||!!row.insta]);
  if(group||row.instagramRequired)follow.push(['인스타 업로드','뮤즈',!!row.insta]);
  if(row.inpockRequired)follow.push(['인포크 링크 등록',row.inpockOwner||'미정',row.inpockDone]);
  const left=follow.filter(t=>!t[2]);
  const posted=row.state==='발행 완료';
  const index=posted?(left.length?4:-1):({
    '자료 대기':0,'원고 확인':0,'작성 중':1,'검수 대기':2,'검수 완료':2,
    '발행 준비 완료':3,'발행 예정':3,'보류':-1,'저장 완료':-1
  })[row.state]??0;
  const inventory=!posted&&(['저장 완료','검수 완료'].includes(row.state)||row.stock)
    &&!row.schedules.length&&!row.publishRequested;
  const bucket=posted&&!left.length?'완료':row.state==='보류'?'보류':inventory?'재고':'진행 대상';
  const state=index===4?'잔여 '+left.length+'개':row.state;
  const owner=index===4?left[0][1]:row.owner||['꼬미','채티','꼬미','미정'][index]||'미정';
  const action=index===4?left[0][0]:({
    '자료 대기':'자료 확보','원고 확인':'원장 확인','작성 중':'원고 작성','검수 대기':'검수 필요',
    '검수 완료':'저장 확인','발행 예정':'예약 확인','발행 준비 완료':'발행 확인','발행 완료':'게시물 보기'
  })[state]||state;
  const tags=(row.kind||'').replace(/공구/g,'공동구매').split(/[·,\s/+]+/).filter(Boolean);
  if(group&&!tags.includes('공동구매'))tags.push('공동구매');
  if(!tags.length)tags.push('미분류');
  return {...row,index,bucket,state,owner,action,tags,follow,posted,
    check:['자료 대기','원고 확인','검수 대기'].includes(state)};
}

function el(parent,tag,cls,text){
  const x=parent.ownerDocument.createElement(tag);
  x.className=cls;
  if(text!=null)x.textContent=text;
  parent.append(x);
  return x;
}
function button(p,cls,text,click,on){
  const b=el(p,'button',cls,text);
  b.type='button'; b.onclick=click;
  if(on!=null)b.setAttribute('aria-pressed',String(on));
  return b;
}
function chip(p,name){
  const b=el(p,'span','wb-chip',name);
  const [background,color]=Object.hasOwn(colors,name)?colors[name]:['#344158','#ccd5e5'];
  Object.assign(b.style,{background,color});
}
export function renderBoard(root,items,filter,open,today,partial){
  const wrap=el(root,'div','wb');
  const controls=el(wrap,'div','wb-controls');
  const select=el(controls,'select','');
  select.setAttribute('aria-label','콘텐츠 유형');
  for(const value of new Set(['전체 유형',...items.flatMap(r=>r.tags)])){
    const opt=el(select,'option','',value);
    opt.value=value;
  }
  select.hidden=select.children.length<=1;
  select.value=filter.type||'전체 유형';
  if(!select.value){filter.type='';select.value='전체 유형';}
  const q=el(controls,'input','');
  q.type='search'; q.placeholder='원고 ID · 제목 · 담당자 검색';q.value=filter.q;
  q.setAttribute('aria-label','원고 검색');
  const update=()=>{filter.step=-1;paint();};
  q.oninput=()=>{filter.q=q.value;update();};
  select.onchange=()=>{filter.type=select.value==='전체 유형'?'':select.value;update();};
  button(controls,'','초기화',()=>{filter.mode='진행 대상';q.value=filter.q=filter.type='';select.value='전체 유형';update();});
  const result=el(wrap,'div','');
  function paint(limit=30){
    result.replaceChildren();
    const all=items.filter(r=>(!filter.type||r.tags.includes(filter.type))&&
      [r.title,r.workId,r.owner,r.channel,r.action,r.state].join(' ').toLowerCase().includes(filter.q.trim().toLowerCase()));
    const active=all.filter(r=>r.bucket==='진행 대상');
    const count=n=>partial&&!items.length?'—':n;
    const matches=(r,m)=>m==='전체 이력'||m===r.bucket||
      (m==='내 확인 필요'&&r.check)||(m==='오늘 완료'&&r.bucket==='완료'&&r.date===today)||
      (m==='미발행'&&!r.posted||m==='오늘 발행 예정'&&!r.posted&&r.bucket==='진행 대상'&&r.schedules.some(s=>s.kind==='발행'&&s.date===today));
    const summary=el(result,'div','wb-summary');
    const tabs=(p,names)=>names.forEach(m=>{
      const b=button(p,'',m,()=>{filter.mode=m;filter.step=-1;paint();},filter.mode===m&&filter.step<0);
      el(b,'b','',count(all.filter(r=>matches(r,m)).length));
    });
    tabs(summary,['내 확인 필요','오늘 발행 예정','오늘 완료']);
    const board=el(result,'div','wb-stages');
    steps.forEach((name,i)=>{
      const n=active.filter(r=>r.index===i).length;
      const b=button(board,'',null,()=>{filter.step=filter.step===i?-1:i;filter.mode='진행 대상';paint();},filter.step===i);
      b.setAttribute('style','--accent:'+accents[i]);
      const label=el(b,'span','wb-label');
      el(label,'b','','0'+(i+1));el(label,'span','',name);
      const nums=el(b,'span','wb-nums');
      el(nums,'strong','',count(n));
      const pct=active.length?Math.round(n*100/active.length):0;
      el(nums,'small','',active.length?'진행 대상의 '+pct+'%':'');
      el(el(b,'span','wb-bar'),'i','').style.width=pct+'%';
    });
    const nav=el(result,'div','wb-tabs');
    tabs(nav,['진행 대상','미발행','재고','완료','보류','전체 이력']);
    const shown=all.filter(r=>matches(r,filter.mode)&&(filter.step<0||r.index===filter.step));
    if(filter.step>=0||partial)el(nav,'small','',(partial?'조회된 원장 기준 ':'')+(steps[filter.step]||''));
    if(!shown.length){el(result,'div','wb-empty',partial&&!items.length?'원장 연결 상태를 확인해 주세요.':'조건에 맞는 원고가 없습니다.');return;}
    const table=el(result,'div','wb-table');
    const header=el(table,'div','wb-line wb-head');
    for(const h of ['원고 ID / 제목',...steps,'담당 AI','주요 일정','다음 행동'])el(header,'span','',h);
    for(const r of shown.slice(0,limit)){
      const b=button(table,'wb-line wb-item',null,()=>open(r,b));
      b.setAttribute('aria-haspopup','dialog');
      const title=el(b,'span','wb-title');
      el(title,'code','',r.workId);el(title,'small','',r.channel+' / '+r.tags.join(' · '));
      el(title,'strong','',r.title);title.title=r.title;
      steps.forEach((name,i)=>{
        const skip=(i===4&&!r.follow.length)||(i>=3&&r.bucket==='재고')||r.bucket==='보류';
        const current=i===r.index&&r.bucket==='진행 대상';
        const done=!skip&&(r.posted||i<r.index||r.bucket==='재고');
        const slot=el(b,'span','wb-slot');
        const value=current?r.state:skip?'—':done?'✓':'○';
        el(slot,'span',current?r.check?'warn':'live':skip?'skip':done?'done':'',value);
        slot.setAttribute('aria-label',name+' '+value);
      });
      el(b,'span','wb-owner',r.owner);
      el(b,'span','wb-date '+r.schedule.tone,r.schedule.text);
      el(b,'span','wb-action',r.bucket==='진행 대상'?r.action:r.bucket);
    }
    if(shown.length>limit)button(result,'wb-more','30건 더 보기',()=>paint(limit+30));
  }
  paint();
}

export function drawer(root,r,trigger){
  const dialog=el(root,'dialog','wb-drawer');
  const close=()=>dialog.close();
  dialog.onkeydown=e=>{if(e.key==='Escape')e.stopPropagation();};
  dialog.onclose=()=>{dialog.remove();trigger.focus?.({preventScroll:true});};
  dialog.onclick=e=>{if(e.target===dialog&&e.clientX<dialog.getBoundingClientRect().left)close();};
  const top=el(dialog,'div','wb-top');
  el(top,'code','',r.workId);el(top,'span','',r.channel+' / '+r.tags.join(' · '));
  button(top,'','닫기 ×',close);
  el(dialog,'h2','',r.title);
  el(dialog,'small',r.schedule.tone,'주요 일정　'+r.schedule.text);
  const highlight=el(dialog,'div','wb-highlight');
  el(highlight,'strong','',r.state);
  el(highlight,'div','',r.bucket==='재고'?'발행 일정 미지정':r.index===4?r.follow.filter(t=>!t[2]).map(t=>t[0]).join(' → '):r.action);
  const tasks=['자료 및 조건 확인','원고·이미지 제작','시트·드라이브 저장','블로그 게시 확인'].map((name,i)=>{
    const done=r.posted||i<r.index||r.bucket==='재고'&&i<3;
    const current=r.index===i&&r.bucket==='진행 대상';
    return [name,current?r.owner:['꼬미','채티','꼬미','미정'][i],done?'완료':current?r.state:'대기'];
  });
  if(r.bucket==='재고')tasks.pop();
  for(const [name,who,done] of r.follow)tasks.push([name,who,done?'완료':r.action===name?'진행 필요':'대기']);
  const label=el(dialog,'h3','','작업 상세');
  el(label,'small','','완료 '+tasks.filter(t=>t[2]==='완료').length+' / '+tasks.length);
  const grid=el(dialog,'table','wb-tasks');
  const tr=el(el(grid,'thead',''),'tr','');
  for(const h of ['항목','담당자','진행현황'])el(tr,'th','',h);
  const body=el(grid,'tbody','');
  for(const [name,who,status] of tasks){
    const tone=status==='완료'?'done':status==='대기'?'wait':r.check?'warn':'live';
    const row=el(body,'tr',tone);
    el(row,'td','',name);chip(el(row,'td',''),who);
    el(row,'td','',status);
  }
  dialog.showModal();
  return dialog;
}

export const boardCSS=`
#studioBoard #studioClose{background:#263449;color:#fff;border:1px solid #475569}
#studioClose svg{width:17px;height:17px}
.winter-studio:has(.wb){gap:12px;min-width:0;grid-template-columns:minmax(0,1fr)}
.wb,.wb-intro,.wb-drawer{font:14px/1.5 system-ui,sans-serif;letter-spacing:-.25px;color:#edf4ff;min-width:0}
.wb *,.wb-drawer *{box-sizing:border-box}
.wb button,.wb-drawer .wb-top button,.wb-controls :is(input,select){font:inherit;color:inherit;border:1px solid #33455e;border-radius:9px;background:#172339;padding:8px 12px;cursor:pointer}
.wb button:hover,.wb button[aria-pressed=true]{background:#213c57;color:#bce5ff;border-color:#518fc0}
.wb small,.wb-drawer small,.wb-top,.wb-action{color:#a6b9d5;font-size:12px}
.wb-heading,.wb-controls,.wb-summary,.wb-tabs,.wb-top,.wb-label,.wb-nums{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.wb-heading strong{font-size:19px;margin-right:auto}
.wb-intro>small{color:#ffc27b;display:block;margin:7px 0}
.wb-controls{justify-content:flex-end;font-size:13px}
.wb-heading>span{display:flex;gap:5px;align-items:center;flex-wrap:wrap}
.wb-heading>span .st-pill{font-size:11px}
@media(min-width:1051px){
 .winter-studio:has(.wb)>.st-toolbar{justify-content:flex-end}
 .winter-studio:has(.wb)>nav{grid-column:1;grid-row:1;width:calc(100% - 310px)!important}
 .winter-studio:has(.wb)>.st-toolbar{grid-column:1;grid-row:1;justify-self:end}
 .winter-studio:has(.wb)>.studio-channels{max-width:100%!important}
}
.winter-studio .wb-drawer [hidden]{display:none!important}
.winter-studio .wb-drawer details summary{padding:4px 8px}
.winter-studio .wb-drawer details{padding:8px}
.winter-studio .wb-drawer button.st-btn{margin:4px 3px 0 0}
.wb-intro [hidden]{display:none!important}
.wb-controls input[type=search]{min-width:100px;width:260px;cursor:text}
.wb-summary,.wb-tabs{margin:14px 0;font-size:13px}
.wb :is(.wb-summary,.wb-tabs) button{background:transparent;border-color:transparent;padding:6px 10px;color:#b2c1d7}
.wb :is(.wb-summary,.wb-tabs) button:is(:hover,[aria-pressed=true]){background:#213957;color:#93d7ff}
.wb-summary button:first-child{color:#ffc277}
.wb-summary b,.wb-tabs b{margin-left:10px;font-size:15px}
.wb-tabs small{margin-left:auto}
.wb-stages{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px}
.wb-stages button{padding:17px;text-align:left;min-width:0;background:linear-gradient(115deg,color-mix(in srgb,var(--accent) 10%,#172236),#19243a);border-radius:14px}
.wb-stages button:is(:hover,[aria-pressed=true]){border-color:var(--accent)}
.wb-label{font-weight:700;font-size:15px}
.wb-label b{color:var(--accent);font: bold 14px monospace}
.wb-nums{justify-content:space-between;margin:8px 0}
.wb-nums strong{font-size:30px}
.wb-bar,.wb-bar i{height:5px;border-radius:8px;background:#30415b;display:block}
.wb-bar i{background:var(--accent)}
.wb-table{border:1px solid #2d405b;border-radius:14px;background:#111d31;overflow:hidden}
.wb-line{display:grid;grid-template-columns:23% repeat(5,9%) 8% 13% 11%;align-items:center;text-align:center}
.wb-head{padding:13px 0;background:#1b2a42;color:#afc0dc;font-size:12px}
.wb-line>span:first-child{text-align:left;padding-left:16px}
.wb button.wb-item{width:100%;padding:13px 0;background:transparent;border:0;border-top:1px solid #26374e;border-radius:0;font-size:13px}
.wb button.wb-item:hover{background:#1a304a}
.wb button.wb-item:focus-visible{outline:2px solid #70c7ff;outline-offset:-3px}
.wb-title{min-width:0;overflow-wrap:anywhere}
.wb-title code,.wb-top code{color:#92bffe;margin-right:8px;font-size:12px}
.wb-title strong{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:3px;font-size:14px}
.wb-slot{position:relative;min-width:0}
.wb-slot:before{content:'';height:2px;background:#30415c;position:absolute;inset:50% 0 auto}
.wb-slot:nth-child(2):before{left:50%}
.wb-slot:nth-child(6):before{right:50%}
.wb-slot span{display:inline-block;position:relative;min-width:26px;padding:4px 7px;background:#203049;color:#a6b6cf;border-radius:20px;font-size:12px;word-break:keep-all}
.wb-slot .skip{background:#111d31}
.wb-slot .done{background:#153c40;color:#60e5cb}
.wb-slot .live{background:#143d62;color:#8cd7ff}
.wb-slot .warn{background:#473224;color:#ffc277}
.wb .soon,.wb-drawer .soon{color:#ffbf74}
.wb .over,.wb-drawer .over{color:#ff8b97}
.wb-date,.wb-action,.wb-owner{overflow-wrap:anywhere;word-break:keep-all;padding:0 5px}
.wb-empty,.wb-more{display:block;margin:20px auto;text-align:center}
.wb-drawer::backdrop{background:#030814bc}
.winter-studio dialog.wb-drawer{background:#17233b;color:#edf4ff;position:fixed;inset:0 0 0 auto;margin:0;width:min(560px,100%);height:100dvh;max-height:100%;max-width:100%;overflow:auto;overscroll-behavior:contain;box-sizing:border-box;padding:26px;border:1px solid #32445d;border-radius:18px 0 0 18px;box-shadow:-10px 0 60px #03091766}
.wb-top button,.wb-drawer h3 small{margin-left:auto}
.wb-drawer h2{font-size:21px;line-height:1.4;overflow-wrap:anywhere;margin:16px 0 8px}
.wb-drawer h3{display:flex;align-items:center;font-size:16px;margin:20px 0 12px}
.wb-highlight{background:#0e192d;padding:16px;border-radius:12px;margin:20px 0}
.wb-highlight strong{display:block;color:#7ad1ff;margin-bottom:5px}
.winter-studio .wb-tasks{width:100%;border:1px solid #36475e;border-radius:10px;border-collapse:separate;border-spacing:0;table-layout:fixed;overflow:hidden;text-align:left}
.winter-studio .wb-tasks :is(th,td){background:transparent;border:0;border-bottom:1px solid #304159;padding:13px 12px;color:#e8eef7;text-align:left;white-space:normal;word-break:keep-all;overflow-wrap:anywhere;font-size:14px}
.winter-studio .wb-tasks :is(th,td):nth-child(n+2){border-left:1px solid #304159;width:24%;font-size:13px}
.winter-studio .wb-tasks th{background:#202f49;color:#c1cde0}
.winter-studio .wb-tasks tr:last-child td{border-bottom:0}
.wb-chip{display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;align-self:center;width:max-content;line-height:1.4;border-radius:30px;padding:4px 13px;font-size:13px;font-weight:600}
.wb-tasks tr.live{background:#1b304d}
.wb-tasks tr.done{--tone:#57ddbf}.wb-tasks tr.live{--tone:#81d1ff}.wb-tasks tr.warn{--tone:#ffc277}
.winter-studio .wb-tasks td:last-child{color:var(--tone,#a7bad5)}
.wb-tasks td:last-child:before{content:'';display:inline-block;background:currentColor;width:7px;height:7px;border-radius:50%;margin:0 7px 2px 0}
.wb-drawer details{margin:18px 0;padding:14px 0;border-block:1px solid #33455e}
.wb-drawer summary{cursor:pointer}
.wb-drawer details>*{margin:6px 0;overflow-wrap:anywhere}
.wb-drawer details small{display:block}
.wb-drawer textarea{display:block;width:100%;background:#0e192d;color:#fff;border:1px solid #405576;border-radius:10px;padding:12px;min-height:82px;font:inherit;margin-bottom:10px}
.wb-drawer pre{white-space:pre-wrap;overflow-wrap:anywhere}
@media(max-width:1050px){
 .wb-stages{gap:6px}.wb-stages button{padding:10px}.wb-nums small{display:none}
 .wb-summary,.wb-tabs{gap:2px}.wb-slot span{padding:4px;font-size:11px}
}
@media(max-width:850px){
 .wb-controls input[type=search]{width:0;flex:1}
 .wb-summary,.wb-tabs{font-size:12px;gap:3px}
 .wb :is(.wb-summary,.wb-tabs) button{padding:4px 5px}
 .wb-tabs b,.wb-summary b{margin-left:4px;font-size:12px}
 .wb-stages button{padding:8px 4px;border-radius:8px}
 .wb-label{display:block;text-align:center;font-size:11px;word-break:keep-all}
 .wb-label b{display:block;margin:0 auto 4px;font-size:11px}
 .wb-nums{justify-content:center;margin:3px 0}.wb-nums strong{font-size:20px}
 .wb-line{grid-template-columns:repeat(5,minmax(0,1fr));row-gap:10px}
 .wb-head span:first-child,.wb-head span:nth-child(n+7){display:none}
 .wb-head{font-size:11px;padding:9px 0}
 .wb-line .wb-title{grid-column:1/5;grid-row:1}
 .wb-line .wb-owner{grid-column:5;grid-row:1}
 .wb-slot{grid-row:2}
 .wb-date,.wb-action{grid-row:3;font-size:12px}
 .wb-date{grid-column:1/4;text-align:left;padding-left:16px}
 .wb-action{grid-column:4/6;text-align:right;padding-right:12px}
 .wb-tabs small{display:none}
 .winter-studio dialog.wb-drawer{padding:16px 14px 36px;border-radius:0}
 .winter-studio .wb-tasks :is(th,td),.winter-studio .wb-tasks :is(th,td):nth-child(n+2){padding:11px 6px;font-size:12px}
 .wb-chip{padding:4px 8px;font-size:12px}
 .wb-tasks td:last-child:before{margin-right:4px;width:5px;height:5px}
 .wb-top{flex-wrap:nowrap}
}
`;
