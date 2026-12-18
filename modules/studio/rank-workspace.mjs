import {copyText} from './clipboard.mjs?v=20261207h';
import {groupExitKeywords} from './keyword-top3.mjs?v=20261217-grouped';
import {eligibleResponse,filterResponseRows,selectionFingerprint,buildResponsePrompts} from './rank-response.mjs?v=20261219-response1';

export const RANK_WORKSPACE_STYLE=`
.winter-studio .rank-workspace{display:grid;gap:12px;min-width:0;container-type:inline-size;--rw-bg:var(--av-bg,#f6f1ed);--rw-paper:var(--av-card,#fcf9f7);--rw-line:var(--av-line,#e6dcd6);--rw-ink:var(--av-ink,#302b34);--rw-muted:var(--av-muted,#756e78);--rw-active:var(--av-active,#7546b7);--rw-on:var(--av-on-active,#fff);--rw-soft:var(--av-lavender,#f0e8f8);color:var(--rw-ink)}
.winter-studio .rw-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.winter-studio .rw-stat{display:block;text-align:left;background:var(--rw-paper);border:1px solid var(--rw-line);padding:12px;border-radius:9px}.winter-studio .rw-stat span{display:block;color:var(--rw-muted);font-size:12px}.winter-studio .rw-stat strong{display:block;font-size:24px;font-weight:600;color:var(--rw-ink);font-variant-numeric:tabular-nums}.winter-studio .rw-stat[aria-pressed=true]{background:var(--rw-soft);border-color:var(--rw-active)}
.winter-studio .rw-columns{display:grid;grid-template-columns:minmax(0,1fr) 240px;gap:12px;align-items:start}.winter-studio .rw-list,.winter-studio .rw-detail,.winter-studio .rw-prompt{min-width:0;background:var(--rw-paper);border:1px solid var(--rw-line);border-radius:10px;overflow:hidden}.winter-studio .rw-list-top,.winter-studio .rw-filters,.winter-studio .rw-pages{display:flex;align-items:center;gap:8px;justify-content:space-between;flex-wrap:wrap;padding:10px 12px;border-bottom:1px solid var(--rw-line);font-size:12px}.winter-studio .rw-filters input{flex:1;min-width:130px;padding:8px 10px;background:var(--rw-bg);border:1px solid var(--rw-line);border-radius:7px;color:var(--rw-ink)}
.winter-studio .rank-workspace select{max-width:100%;background:var(--rw-paper);color:var(--rw-ink);border:1px solid var(--rw-line);border-radius:7px;padding:8px;font-size:12px}.winter-studio .rw-scroll{max-height:420px;min-height:120px;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin}.winter-studio .rw-scroll:focus-visible{outline:2px solid var(--rw-active);outline-offset:-2px}.winter-studio .rw-table{table-layout:fixed;width:100%;border-collapse:separate;border-spacing:0;font-size:12px}.winter-studio .rw-table th{position:sticky;top:0;z-index:1;text-align:left;background:var(--rw-bg);font-weight:500;color:var(--rw-muted)}.winter-studio .rw-table td,.winter-studio .rw-table th{padding:9px 5px;vertical-align:middle;border-bottom:1px solid var(--rw-line)}.winter-studio .rw-table th:first-child{width:37px}.winter-studio .rw-table th:nth-child(3){width:98px}.winter-studio .rw-table th:nth-child(4){width:75px}.winter-studio .rw-table th:nth-child(5){width:96px}.winter-studio .rw-table tr.rw-selected{background:var(--rw-soft)}
.winter-studio .rw-check{display:inline-flex;align-items:center;justify-content:center;min-width:28px;min-height:28px;gap:6px}.winter-studio .rank-workspace input[type=checkbox]{accent-color:var(--rw-active);width:16px;height:16px;margin:0}.winter-studio .rw-table button.rw-keyword{background:transparent;border:0;padding:0;text-align:left;color:var(--rw-ink);font-size:13px;font-weight:600;overflow-wrap:anywhere}.winter-studio .rw-table small{display:block;color:var(--rw-muted);margin:3px 0 0;font-size:11px}.winter-studio .rw-position{font-variant-numeric:tabular-nums;white-space:nowrap}.winter-studio .rw-pages{border:0;border-top:1px solid var(--rw-line);font-size:12px}.winter-studio .rw-pages>div{display:flex;align-items:center;gap:8px}.winter-studio .rw-pages button{padding:5px 9px;font-size:12px}
.winter-studio .rw-detail{position:sticky;top:8px;padding:14px;display:grid;gap:10px}.winter-studio .rw-detail h4{font-size:15px}.winter-studio .rw-detail dl{margin:0;display:grid;gap:7px;font-size:12px}.winter-studio .rw-detail dl>div{display:flex;justify-content:space-between;gap:8px;border-bottom:1px solid var(--rw-line);padding-bottom:7px}.winter-studio .rw-detail dt{color:var(--rw-muted)}.winter-studio .rw-detail dd{margin:0;text-align:right}.winter-studio .rw-detail a{padding:0;border:0;background:transparent;color:var(--rw-active);font-size:12px}.winter-studio .rw-batch{display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:space-between;background:var(--rw-soft);padding:12px;border-radius:9px}.winter-studio .rw-batch>div,.winter-studio .rw-prompt-head,.winter-studio .rw-prompt-actions,.winter-studio .rw-prompt-tabs{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.winter-studio .rw-batch .rw-selection{display:block}.winter-studio .rw-selection small{display:block;margin-top:4px}.winter-studio .rank-workspace .rw-primary{background:var(--rw-active);color:var(--rw-on);border-color:var(--rw-active)}
.winter-studio .rw-prompt{padding:14px;display:grid;gap:10px}.winter-studio .rw-prompt-head,.winter-studio .rw-prompt-actions{justify-content:space-between}.winter-studio .rw-prompt textarea{width:100%;min-height:190px;max-height:420px;resize:vertical;border:1px solid var(--rw-line);border-radius:7px;padding:12px;background:var(--rw-bg);color:var(--rw-ink);font:inherit;font-size:13px;line-height:1.65;box-sizing:border-box}.winter-studio .rw-prompt-tabs button[aria-pressed=true]{background:var(--rw-soft)}.winter-studio .rw-empty{padding:24px;color:var(--rw-muted);font-size:13px}.winter-studio .rw-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@container (max-width:850px){.winter-studio .rw-columns{grid-template-columns:minmax(0,1fr) 210px}}
@container (max-width:650px){.winter-studio .rw-columns{grid-template-columns:1fr}.winter-studio .rw-detail{position:static}.winter-studio .rw-detail dl{grid-template-columns:1fr 1fr;gap:8px}.winter-studio .rw-scroll{max-height:350px}.winter-studio .rw-table,.winter-studio .rw-table tbody{display:block}.winter-studio .rw-table thead{display:none}.winter-studio .rw-table tr{display:grid;grid-template-columns:33px minmax(0,1fr) 100px;gap:3px 6px;padding:8px 8px 8px 0;border-bottom:1px solid var(--rw-line)}.winter-studio .rw-table td{display:block;padding:0;border:0}.winter-studio .rw-table td:first-child{grid-row:1/3;align-self:center}.winter-studio .rw-table td:nth-child(2){grid-column:2;grid-row:1}.winter-studio .rw-table td:nth-child(3){grid-column:3;grid-row:1;text-align:right}.winter-studio .rw-table td:nth-child(4){display:none}.winter-studio .rw-table td:nth-child(5){grid-column:2/4;grid-row:2}.winter-studio .rw-filters input{flex-basis:100%;font-size:16px}.winter-studio .rw-filters select{flex:1;min-width:0}.winter-studio .rw-stats{gap:5px}.winter-studio .rw-stat{padding:9px}.winter-studio .rw-stat strong{font-size:22px}.winter-studio .rw-stat span{font-size:11px}.winter-studio .rw-batch>div:last-child{width:100%}.winter-studio .rw-batch .rw-primary{flex:1}.winter-studio .rw-prompt textarea{font-size:16px}}
@media(pointer:coarse){.winter-studio .rank-workspace button,.winter-studio .rank-workspace select,.winter-studio .rw-check{min-height:44px}.winter-studio .rw-table .rw-keyword{min-height:28px}}
`;

/* UI-only state. No localStorage, background jobs, ledger writes or AI dispatch. */
export function renderRankWorkspace(parent,{state,channel,getData,canUse,win=window,onOpenDraft=()=>{},onOpenCrm=()=>{}}){
  const doc=parent.ownerDocument;
  const node=(p,tag,text,cls)=>{const e=doc.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;p.append(e);return e;};
  const button=(p,text,fn,cls)=>{const b=node(p,'button',text,cls);b.type='button';b.onclick=fn;return b;};
  const section=node(parent,'section',null,'rank-workspace');
  section.setAttribute('aria-label','3위 이탈 키워드 선택과 요청문');
  node(section,'style',RANK_WORKSPACE_STYLE);
  const data=()=>canUse()?getData():[];
  const allRows=()=>data().flatMap(d=>d.rows??[]);
  const scope=()=>data().filter(d=>channel==='전체'||d.channel===channel);
  const rows=()=>scope().flatMap(d=>d.rows??[]);
  const chosen=()=>allRows().filter(r=>state.selected.has(r.id)&&eligibleResponse(r));
  const currentStamp=()=>selectionFingerprint(chosen(),state.mode);
  // Drop recovered/removed keywords only for a channel with a proven new batch.
  for(const d of data())if(d.view?.ranking){
    const live=new Set((d.rows??[]).filter(eligibleResponse).map(r=>r.id));
    for(const id of state.selected){try{if(JSON.parse(id)[0]===d.view.account&&!live.has(id))state.selected.delete(id);}catch{state.selected.delete(id);}}
  }
  const valid=scope().filter(d=>d.view?.ranking);
  const stats=node(section,'div',null,'rw-stats');
  const metrics=[];
  for(const [g,label] of [['new','신규 3위 이탈'],['pending','지속 이탈'],['recovered','3위 재진입']]){
    const b=button(stats,'',()=>{state.filter=g;state.page=0;filter.value=g;paintRows();},'rw-stat');
    node(b,'span',label);node(b,'strong',valid.length?valid.reduce((n,d)=>n+(d.view.ranking.counts[g]??0),0)+'개':'미연결');metrics.push([g,b]);
  }
  const readNote=node(section,'small');
  readNote.textContent=valid.length?valid.map(d=>`${d.channel} ${d.view.ranking.measuredAt} KST${d.stale?' / 직전 정상 조회':''}${d.sample?' / 합성 데모':''}`).join(' / '):'현재 계정의 검증된 순위 자료가 없습니다. 상단 원장 읽기 연결 또는 원본 새로고침을 이용하세요.';
  if(valid.length&&valid.length<scope().length)node(section,'small','일부 계정 미연결 / 연결된 계정만 집계했습니다.');
  const columns=node(section,'div',null,'rw-columns');
  const list=node(columns,'section',null,'rw-list');
  const filters=node(list,'div',null,'rw-filters');
  const search=node(filters,'input');search.type='search';search.value=state.query;search.placeholder='키워드 검색';search.setAttribute('aria-label','이탈 키워드 검색');
  const select=(p,label,choices,value)=>{const s=node(p,'select');s.setAttribute('aria-label',label);for(const [v,t] of choices){const o=node(s,'option',t);o.value=v;}s.value=value;return s;};
  const filter=select(filters,'이탈 상태',[['open','전체 미회복'],['new','신규 이탈'],['pending','지속 이탈'],['recovered','재진입'],['unrequested','미요청 확인'],['selected','선택한 항목']],state.filter);
  const sort=select(filters,'정렬 기준',[['new','신규 이탈 우선'],['rank','현재 순위 가까운 순'],['old','이탈 오래된 순']],state.sort);
  const listTop=node(list,'div',null,'rw-list-top');
  const pageLabel=node(listTop,'label',null,'rw-check');const pageCheck=node(pageLabel,'input');pageCheck.type='checkbox';pageCheck.setAttribute('aria-label','현재 페이지 키워드 선택');node(pageLabel,'span','이 페이지 선택');
  const result=node(listTop,'span');
  const scroll=node(list,'div',null,'rw-scroll');scroll.setAttribute('role','region');scroll.setAttribute('aria-label','키워드 목록 내부 스크롤');scroll.setAttribute('tabindex','0');
  const table=node(scroll,'table',null,'rw-table');const head=node(table,'thead'),hrow=node(head,'tr');
  for(const t of ['선택','키워드','이탈 전→현재','이탈일','원고 / 대응'])node(hrow,'th',t);
  const body=node(table,'tbody');
  const pages=node(list,'div',null,'rw-pages'),pageText=node(pages,'span'),pageBtns=node(pages,'div');
  const prev=button(pageBtns,'이전',()=>{state.page--;paintRows();scroll.scrollTop=0;});
  const pageNum=node(pageBtns,'span');const next=button(pageBtns,'다음',()=>{state.page++;paintRows();scroll.scrollTop=0;});
  const detail=node(columns,'aside',null,'rw-detail');detail.setAttribute('aria-label','선택 키워드 상세');
  const batch=node(section,'div',null,'rw-batch');
  const selectedLabel=node(batch,'div',null,'rw-selection');selectedLabel.setAttribute('role','status');selectedLabel.setAttribute('aria-live','polite');
  const actions=node(batch,'div');
  const clear=button(actions,'선택 해제',()=>{state.selected.clear();paintRows();});
  const fast=button(actions,'바로 복사',()=>copy(true));
  const generate=button(actions,'요청문 만들기',()=>makePrompts(),'rw-primary');
  const prompt=node(section,'section',null,'rw-prompt');prompt.setAttribute('aria-label','AI에게 전달할 요청문');
  const promptHead=node(prompt,'div',null,'rw-prompt-head');node(promptHead,'h4','AI에게 전달할 요청문');
  const mode=select(promptHead,'요청 유형',[['revise','보유 원고 보완'],['new','신규 원고 작성 (선택 건만)']],state.mode);
  const promptTabs=node(prompt,'div',null,'rw-prompt-tabs');
  const area=node(prompt,'textarea');area.value=state.prompts[state.promptChannel]??'';area.placeholder='키워드를 선택하고 요청문 만들기를 눌러 주세요.';area.setAttribute('aria-label','수정 가능한 AI 전달 요청문');
  area.oninput=()=>{if(state.promptChannel&&state.stamp)state.prompts[state.promptChannel]=area.value;};
  const promptActions=node(prompt,'div',null,'rw-prompt-actions');const notice=node(promptActions,'small',state.status);notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');
  const copyButton=button(promptActions,'요청문 복사',()=>copy(false),'rw-primary');
  const pause=node(prompt,'small');node(prompt,'small','복사는 AI 접수가 아닙니다. 복사한 요청문을 담당 AI에게 붙여넣어 주세요.');
  function filtered(){return filterResponseRows(rows(),{filter:state.filter,query:state.query,sort:state.sort,selected:state.selected});}
  function drawDetail(row){
    detail.replaceChildren();
    if(!row){node(detail,'small','키워드를 눌러 상세 내용을 확인하세요.');return;}
    state.activeId=row.id;
    node(detail,'small',row.channel+' / '+({new:'신규 이탈',pending:'지속 이탈',recovered:'재진입'}[row.group]));node(detail,'h4',row.keyword);
    const dl=node(detail,'dl');for(const [label,value] of [['이탈 전',row.from+'위'],['현재',row.rank+'위'],['이탈일',row.exitAt.slice(0,10)],['원고 상태',row.draftState||'미확인'],['AI 요청',row.requestState||'미확인']]){const d=node(dl,'div');node(d,'dt',label);node(d,'dd',value);}
    if(row.url){const a=node(detail,'a','대표 콘텐츠 열기');a.href=row.url;a.target='_blank';a.rel='noopener noreferrer';}
    if(row.sourceUrl){const a=node(detail,'a','순위 원장 열기');a.href=row.sourceUrl;a.target='_blank';a.rel='noopener noreferrer';}
    if(row.recommendation)node(detail,'p','원장 추천: '+row.recommendation);
    const peers=groupExitKeywords(rows().filter(r=>r.channel===row.channel)).find(g=>g.members.some(r=>r.id===row.id));
    if(peers?.members.length>1){node(detail,'small','같은 글 검토 후보');node(detail,'p',peers.members.filter(r=>r.id!==row.id).map(r=>r.keyword).join(', '));}
    for(const candidate of row.candidates??[])button(detail,'원고 후보 '+candidate.workId,()=>onOpenDraft(row.channel,candidate.workId));
    node(detail,'small','제목 일치와 유사 표현은 후보입니다. 검색 의도와 실제 원고를 확인하세요.');
    button(detail,'관련 CRM 확인',()=>onOpenCrm(row.channel));
  }
  function paintRows(){
    if(!canUse())return;
    const found=filtered();state.page=Math.max(0,Math.min(state.page,Math.ceil(found.length/50)-1));
    const visible=found.slice(state.page*50,state.page*50+50);body.replaceChildren();
    for(const row of visible){
      const tr=node(body,'tr',null,state.selected.has(row.id)?'rw-selected':'');const cell=node(tr,'td'),label=node(cell,'label',null,'rw-check'),check=node(label,'input');
      check.type='checkbox';check.checked=state.selected.has(row.id);check.disabled=!eligibleResponse(row);check.setAttribute('aria-label',row.keyword+' 선택');
      check.onchange=()=>{if(!canUse()||!eligibleResponse(row))return;check.checked?state.selected.add(row.id):state.selected.delete(row.id);paintRows();};
      const keyword=node(tr,'td');button(keyword,row.keyword,()=>drawDetail(row),'rw-keyword');node(keyword,'small',row.channel+' / '+({new:'신규 이탈',pending:'지속 이탈',recovered:'재진입'}[row.group]));
      node(tr,'td',row.from+'위 → '+row.rank+'위','rw-position');node(tr,'td',row.exitAt.slice(5,10));
      node(tr,'td',row.draftState||(row.candidates?.length?'원고 후보 '+row.candidates.length+'건':'원고 미확인'));
    }
    if(!visible.length){const cell=node(node(body,'tr'),'td');cell.colSpan=5;node(cell,'p',valid.length?'조건에 맞는 키워드가 없습니다.':'순위 원장 미연결 / 예시 데이터로 대체하지 않습니다.','rw-empty');}
    const selectable=visible.filter(eligibleResponse);pageCheck.disabled=!selectable.length;pageCheck.checked=selectable.length>0&&selectable.every(r=>state.selected.has(r.id));pageCheck.indeterminate=!pageCheck.checked&&selectable.some(r=>state.selected.has(r.id));
    pageCheck.onchange=()=>{if(!canUse())return;for(const r of selectable)pageCheck.checked?state.selected.add(r.id):state.selected.delete(r.id);paintRows();};
    result.textContent=found.length+'개 / 50개씩 표시';pageText.textContent=found.length?`${state.page*50+1}–${state.page*50+visible.length} / ${found.length}개`:'0개';pageNum.textContent=(found.length?state.page+1:0)+' / '+Math.ceil(found.length/50);prev.disabled=state.page===0;next.disabled=(state.page+1)*50>=found.length;
    for(const [g,b] of metrics)b.setAttribute('aria-pressed',String(g===state.filter));
    paintSelection(visible);
  }
  function paintSelection(visible=filtered().slice(state.page*50,state.page*50+50)){
    const selected=chosen();selectedLabel.replaceChildren();
    const labels=['뷰티','리빙'].map(c=>{const n=selected.filter(r=>r.channel===c).length;return n?c+' '+n+'개':null;}).filter(Boolean);
    node(selectedLabel,'strong',labels.length?labels.join(' / ')+' 선택':'선택한 키워드 없음');
    const visibleIds=new Set(visible.map(r=>r.id));const outside=selected.filter(r=>!visibleIds.has(r.id)).length;
    node(selectedLabel,'small',labels.length?'검색 의도 검토 후 원고 구성'+(outside?' / 현재 페이지 밖 '+outside+'개':''):'체크박스로 요청할 키워드를 선택하세요.');
    generate.disabled=fast.disabled=clear.disabled=!selected.length;
    const dirty=state.stamp!==null&&state.stamp!==currentStamp();copyButton.disabled=!state.stamp||dirty||!selected.length;
    if(dirty)notice.textContent='선택, 순위 또는 요청 유형이 바뀌었습니다. 요청문을 다시 만들어 주세요.';
    pause.textContent=state.mode==='new'?'선택한 건만 1회 신규 작성 / 정기 신규 생성 중단 유지':'정기 신규 생성 중단 유지 / 보유 원고 보완 요청';
  }
  function showPrompt(c){
    state.promptChannel=c;area.value=state.prompts[c]??'';
    for(const child of promptTabs.children)child.setAttribute('aria-pressed',String(child.getAttribute('data-response-channel')===c));
  }
  function paintPromptTabs(){
    promptTabs.replaceChildren();for(const c of Object.keys(state.prompts)){const b=button(promptTabs,c+' 요청문',()=>showPrompt(c));b.setAttribute('data-response-channel',c);}
    if(!state.prompts[state.promptChannel])state.promptChannel=Object.keys(state.prompts)[0]??null;
    if(state.promptChannel)showPrompt(state.promptChannel);
  }
  function makePrompts(){
    if(!canUse())return false;const selected=chosen();if(!selected.length)return false;
    state.prompts=buildResponsePrompts(selected,{mode:state.mode});state.stamp=currentStamp();state.status='요청문 생성됨 / '+selected.length+'개 키워드';
    if(Object.hasOwn(state.prompts,channel))state.promptChannel=channel;
    paintPromptTabs();notice.textContent=state.status;paintSelection();return true;
  }
  async function copy(all){
    if(!canUse()||all&&!makePrompts())return;
    if(!state.stamp||state.stamp!==currentStamp()||!chosen().length){notice.textContent='선택 항목을 확인하고 요청문을 다시 만들어 주세요.';return;}
    const text=all?Object.values(state.prompts).join('\n\n========\n\n'):area.value;
    const stamp=state.stamp;const outcome=await copyText(win,text);
    if(!canUse()||stamp!==currentStamp())return;
    state.status=outcome==='copied'?'클립보드에 복사했습니다. 담당 AI에게 붙여넣어 주세요.':'자동 복사를 사용할 수 없습니다. 요청문을 직접 선택해 복사해 주세요.';
    notice.textContent=state.status;if(outcome!=='copied'){area.focus?.();area.select?.();}
  }
  search.oninput=()=>{state.query=search.value;state.page=0;paintRows();scroll.scrollTop=0;};
  filter.onchange=()=>{state.filter=filter.value;state.page=0;paintRows();scroll.scrollTop=0;};
  sort.onchange=()=>{state.sort=sort.value;state.page=0;paintRows();scroll.scrollTop=0;};
  mode.onchange=()=>{state.mode=mode.value;paintSelection();};
  paintRows();paintPromptTabs();drawDetail(rows().find(r=>r.id===state.activeId)||filtered()[0]);
  return section;
}
