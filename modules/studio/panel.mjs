import {renderAgencyCalendar,renderAgencyDrafts} from './agency-calendar.mjs?v=20261211-verified4';
import {stages} from './studio-daangn.mjs?v=20261207h';
import {ownerTransport,channels,channelView,agencyRows,blogItems} from './source.mjs?v=20261215-ranking';
import {createLedgerClient,ledgerIntent} from './ledger.mjs?v=20261207h';
import {copyText} from './clipboard.mjs?v=20261207h';
import {createStudioCrmPane} from './crm-pane.mjs';
import {studioReadFailure,retryStudioRead} from './studio-read-state.mjs';
import {groupExitKeywords} from './keyword-top3.mjs?v=20261217-grouped';
import {createResponseState,responseRows} from './rank-response.mjs?v=20261219-response2';
import {renderRankWorkspace} from './rank-workspace.mjs?v=20261219-response2';

/* 자동화 스튜디오 패널 — 한눈에 보기 / 원고 관리 / 발행 관리 (+ 대행).
 *
 * 데이터는 두 갈래로만 들어옵니다.
 *   · 실데이터: 기존 노드(/officeData/sns · /officeData/office · /officeData/sns/studio)를
 *     소유자로 확인된 세션에서 읽은 값 (page-source.mjs)
 *   · 합성 데모: ?demo=1 에서만 (demo-fixture.mjs) — 화면에 `합성 데모`로 표시
 * 값이 없으면 0을 만들지 않고 `미확인`으로 적습니다.
 */
const TAB_LABELS=['자동화 메인','한눈에 보기','순위 대응','발행 관리'];
const AUTO_STAGES=[['가이드수집','꼬미'],['원고·이미지','채티'],['시트·드라이브','꼬미'],['공구 캐러셀','곰뎅'],['인스타','뮤즈']];

export function mainSchedule(row,nowMs=Date.now()){
  const list=Array.isArray(row?.schedules)?row.schedules.filter(s=>s&&s.date):[];
  const open=list.filter(s=>!(row.state==='발행 완료'&&s.kind==='발행'));
  if(!open.length)return row?.state==='발행 완료'&&row.date?{text:'발행 '+row.date.slice(5).replace('-','/'),tone:'done'}:{text:'미정',tone:'none'};
  const s=[...open].sort((a,b)=>a.date<b.date?-1:1)[0];
  const due=Date.parse(s.date+'T23:59:59+09:00'),diff=due-nowMs;
  const label=s.kind+' '+s.date.slice(5).replace('-','/');
  if(row.state==='발행 예정')return {text:label+' · 예약 대기',tone:'ok'};
  if(diff<0)return {text:label+' · 기한 초과',tone:'over'};
  if(diff<=48*3600000)return {text:label+' · 임박',tone:'soon'};
  return {text:label,tone:'ok'};
}
export function progressOf(row,stage){
  if(row?.state==='발행 완료')return 100;
  const frac={'원고 확인':0,'작성 중':.4,'검수 대기':.6,'검수 완료':.8,'발행 준비 완료':.9,'발행 예정':.95}[row?.state]??0;
  return Math.round(((stage-1)+frac)/5*100);
}
const SETTALK_URL='https://chat.gonipro.app/a/yD5nJxXPBuR';


export function freshnessChip(freshness,{sample=false,observedAt=null}={}){
  if(sample)return {text:'합성 데모 · 실제 값 아님',tone:'sample',title:'합성 자료입니다 — 실제 원고·시트 값을 쓰지 않았습니다.'};
  const view=freshness&&typeof freshness==='object'?freshness:null;
  const sheet=typeof view?.sheetAt==='string'?view.sheetAt:null;
  const feed=typeof view?.feedAt==='string'?view.feedAt:null;
  const parts=[];
  parts.push('시트 '+(sheet||'미확인'));
  if(feed&&feed!==sheet)parts.push('지표 '+feed);
  const title=['시트 점검 '+(sheet||'미확인'),'공개 지표 '+(feed||'미확인')];
  if(typeof view?.challengeAt==='string')title.push('키챌 '+view.challengeAt);
  if(sheet||feed)return {text:'실데이터 · '+parts.join(' / '),tone:'live',title:title.join(' · ')};

  return {text:'원본 갱신 시각 미확인',tone:'live',title:title.join(' · ')};
}
const STUDIO_STYLE=`
.winter-studio{display:grid;gap:8px;min-width:0;color:#24352b;font-size:14px}
.winter-studio h3,.winter-studio h4,.winter-studio p{margin:0}
.winter-studio nav{display:grid;gap:6px;grid-template-columns:repeat(4,minmax(0,1fr))}
.winter-studio .auto-stages{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px}
.winter-studio .auto-stage{border:1px solid #d9ddd5;background:#f7f3ee;border-radius:10px;padding:10px 4px;text-align:center;font:inherit;cursor:pointer;min-width:0}
.winter-studio .auto-stage[aria-pressed=true]{background:#385441;color:#fff}
.winter-studio .auto-stage small{display:block}
.winter-studio textarea{width:100%;box-sizing:border-box;padding:9px;border:1px solid #d9ddd5;border-radius:8px;font:inherit}
.winter-studio pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f7f3ee;border-radius:8px;padding:9px;font:inherit;font-size:13px;margin:0}
@media(max-width:700px){.winter-studio .auto-stages{grid-template-columns:repeat(5,minmax(0,1fr));font-size:11px}}
.winter-studio .st-account{display:grid;gap:6px;min-width:0;border-top:1px solid #e2e5de;padding-block:10px}
.winter-studio .st-account>.st-title{display:flex;flex-wrap:wrap;align-items:center;gap:6px;justify-content:space-between}
.winter-studio .st-account h3{overflow-wrap:anywhere}
.winter-studio nav button{padding:10px 3px;border:1px solid #d9ddd5;border-radius:9px;background:#fff;color:#385441;font-size:14px;white-space:nowrap}
.winter-studio nav button[aria-pressed=true]{background:#385441;color:white}
.winter-studio .st-block,.winter-studio .st-card{background:#fff;border:1px solid #e2e5de;border-radius:10px;padding:9px;display:grid;gap:6px;min-width:0}
.winter-studio .st-card-head,.winter-studio .st-toolbar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.winter-studio .st-actions{display:flex;gap:6px;flex-wrap:wrap}
.winter-studio .st-btn{font-size:12px;padding:7px 9px;border:1px solid #d9ddd5;border-radius:7px}
.winter-studio small,.winter-studio summary{font-size:12px;color:#66736a}
.winter-studio .st-title h3{font-size:15px}
.winter-studio .st-card-head>*{min-width:0;overflow-wrap:anywhere}
.winter-studio :is(.st-card,.st-actions,.st-block) :is(p,strong,small,a){overflow-wrap:anywhere}
@media(max-width:700px){.winter-studio{gap:6px}.winter-studio .st-block,.winter-studio .st-card{padding:8px}.winter-studio nav button{font-size:13px;min-width:0;white-space:normal}.winter-studio .st-actions>.st-btn{max-width:100%;white-space:normal}}
.winter-studio .st-ms{display:grid;gap:6px}
.winter-studio .st-keywords{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:3px 6px;min-width:0}
.winter-studio .st-keywords li{font-size:12px;background:#f0eafa;color:#463359;border-radius:5px;padding:3px 6px;max-width:100%;box-sizing:border-box;overflow-wrap:anywhere}
.winter-studio .st-rank-compact{gap:5px}
.winter-studio .st-empty{color:#66736a;font-size:13px}
.winter-studio .st-toolbar .crm-entry{margin-inline-start:auto;background:#5e3e83;color:#fff;border-color:#5e3e83}

/* ── 다크 파이프라인 테마 (2026-12-21 시안: #0f172a/#1e293b/#263449/#334155, accent #38bdf8) ── */
.winter-studio{background:#0f172a;color:#f8fafc;padding:16px;border-radius:16px}
.winter-studio nav button{background:#1e293b;border-color:#334155;color:#94a3b8;border-radius:10px;font-weight:600}
.winter-studio nav button[aria-pressed=true]{background:linear-gradient(135deg,#0284c7,#2563eb);border-color:#38bdf8;color:#fff}
.winter-studio .st-block,.winter-studio .st-card{background:#1e293b;border-color:#334155;border-radius:14px;padding:14px}
.winter-studio .auto-stage{background:#263449;border-color:#334155;color:#f8fafc;border-radius:12px;padding:12px 4px}
.winter-studio .auto-stage[aria-pressed=true]{background:#263449;border-color:#38bdf8;color:#f8fafc;box-shadow:0 0 0 1px rgba(56,189,248,.35)}
.winter-studio .auto-stage small{color:#38bdf8;font-weight:700}
.winter-studio small,.winter-studio summary,.winter-studio .st-empty{color:#94a3b8}
.winter-studio .st-btn{background:#263449;border-color:#334155;color:#f8fafc;border-radius:10px;font-weight:600}
.winter-studio .st-btn:hover{border-color:#38bdf8}
.winter-studio .st-toolbar .crm-entry{background:linear-gradient(135deg,#0284c7,#2563eb);border-color:#38bdf8;color:#fff}
.winter-studio textarea,.winter-studio input[type=search],.winter-studio select{background:#0f172a!important;border:1px solid #334155!important;color:#f8fafc!important;border-radius:10px}
.winter-studio pre{background:#0f172a;color:#cbd5e1;border:1px solid #334155}
.winter-studio .st-keywords li{background:rgba(168,85,247,.18);color:#d8b4fe;border:1px solid rgba(168,85,247,.4)}
.winter-studio a{color:#38bdf8}
.winter-studio .st-account{border-top-color:#334155}
.winter-studio>.studio-channels{border-bottom-color:#334155}
.winter-studio>.studio-channels button{color:#94a3b8}
.winter-studio>.studio-channels button[aria-pressed=true]{background:#263449;border-color:#334155;color:#f8fafc}
.winter-studio [style*="background:#edf2eb"],.winter-studio [style*="background:#f7f3ee"],.winter-studio [style*="background:#fff"],.winter-studio [style*="background:#fff3e8"]{background:#263449!important;color:#f8fafc!important;border-color:#334155!important}
.winter-studio [style*="background:#f3e7dc"]{background:rgba(245,158,11,.18)!important;color:#fcd34d!important}
.winter-studio [style*="background:#f0eafa"]{background:rgba(168,85,247,.18)!important;color:#d8b4fe!important}
.winter-studio [style*="color:#385441"]{color:#38bdf8!important}
.winter-studio table th,.winter-studio table td{border-bottom-color:#334155}
.winter-studio{background:#0f172a!important;color:#f8fafc!important}
.winter-studio .st-block,.winter-studio .st-card{background:#1e293b!important;border:1px solid #334155!important;color:#f8fafc!important;box-shadow:none!important}
.winter-studio :is(h3,h4,strong,p,li,td,th,span,div){color:inherit}
.winter-studio .st-btn--primary{background:linear-gradient(135deg,#0284c7,#2563eb)!important;border-color:#38bdf8!important;color:#fff!important}
.winter-studio .st-btn:disabled{opacity:.55;cursor:default}
.winter-studio .st-tiles{display:grid;gap:8px;margin:8px 0}
.winter-studio .st-tile{background:#263449;border:1px solid #334155;border-radius:12px;padding:12px 6px;text-align:center;min-width:0;font:inherit;color:#f8fafc}
.winter-studio button.st-tile{cursor:pointer}
.winter-studio button.st-tile:hover{border-color:#38bdf8}
.winter-studio .st-tile small{display:block;font-size:12px;color:#94a3b8;word-break:keep-all}
.winter-studio .st-tile strong{display:block;font-size:24px;line-height:1.25;color:#38bdf8;margin-top:2px}
.winter-studio .auto-stages{gap:8px}
.winter-studio .auto-stage{display:grid;gap:5px;justify-items:start;text-align:left;padding:14px 12px;min-height:118px;align-content:start;word-break:keep-all}
.winter-studio .auto-stage .auto-step{font-size:11px;font-weight:700;letter-spacing:.06em;color:#94a3b8}
.winter-studio .auto-stage .auto-name{font-size:16px;font-weight:800;line-height:1.3;color:#f8fafc;word-break:keep-all}
.winter-studio .auto-stage .auto-owner{display:inline-block;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:700;background:rgba(56,189,248,.16);color:#7dd3fc;border:1px solid rgba(56,189,248,.45)}
.winter-studio .auto-stage .auto-count{font-size:12px;color:#94a3b8}
.winter-studio .auto-stage .auto-count b{color:#38bdf8;font-size:14px}
@media(max-width:900px){.winter-studio .auto-stages{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:560px){.winter-studio{padding:10px;border-radius:12px}.winter-studio .auto-stages{grid-template-columns:repeat(2,minmax(0,1fr))}.winter-studio .auto-stage{min-height:104px;padding:12px 10px}.winter-studio .auto-stage .auto-name{font-size:15px}.winter-studio .st-block,.winter-studio .st-card{padding:12px}.winter-studio nav{grid-template-columns:repeat(4,minmax(0,1fr))}.winter-studio nav button{font-size:12px;padding:9px 1px;white-space:nowrap}}
.winter-studio .st-pill{display:inline-block;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:700;background:rgba(56,189,248,.14);color:#7dd3fc;border:1px solid rgba(56,189,248,.4)}
.winter-studio .st-pill--warn{background:rgba(245,158,11,.16);color:#fcd34d;border-color:rgba(245,158,11,.45)}
.winter-studio .st-pill--live{background:rgba(34,197,94,.14);color:#86efac;border-color:rgba(34,197,94,.4)}
.winter-studio .st-chips{display:flex;flex-wrap:wrap;gap:6px}
.winter-studio .st-chip{background:#263449;border:1px solid #334155;color:#f8fafc;border-radius:999px;padding:5px 10px;font-size:12px}
.winter-studio .st-chip small{display:block;color:#94a3b8}
.winter-studio .st-toast{background:#263449;border:1px solid #38bdf8;color:#f8fafc;border-radius:10px;padding:10px 12px;font-size:13px}
.winter-studio .st-toast--warn{border-color:#f59e0b;color:#fcd34d}
.winter-studio .st-rank-line{font-size:13px;background:rgba(168,85,247,.16);color:#e9d5ff;border:1px solid rgba(168,85,247,.35);border-radius:8px;padding:7px 9px;overflow-wrap:anywhere}
.winter-studio input:not([type=checkbox]),.winter-studio select{background:#0f172a!important;border:1px solid #334155!important;color:#f8fafc!important;border-radius:10px;padding:8px}
.winter-studio ol,.winter-studio ul{color:#cbd5e1}
.winter-studio details{background:#263449;border:1px solid #334155;border-radius:10px;padding:8px 10px}

.winter-studio .auto-table-head,.winter-studio .auto-row{display:grid;grid-template-columns:minmax(0,2.2fr) .9fr .8fr .9fr 1.1fr;gap:8px;align-items:center;width:100%;box-sizing:border-box;text-align:left}
.winter-studio .auto-table-head{font-size:12px;color:#94a3b8;padding:4px 12px;font-weight:700}
.winter-studio .auto-row{background:transparent;border:0;color:inherit;font:inherit;cursor:pointer;padding:2px 0}
.winter-studio .auto-row .auto-title{font-weight:700;overflow-wrap:anywhere}
.winter-studio .owner-pill{display:inline-block;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:700;background:#E8EEFB;color:#1e3a5f}
.winter-studio .sched-over{color:#fca5a5;font-weight:800}.winter-studio .sched-soon{color:#fcd34d;font-weight:800}.winter-studio .sched-none{color:#94a3b8}
.winter-studio .auto-detail{display:grid;gap:10px;border-top:1px solid #334155;padding-top:10px}
.winter-studio .detail-3col{display:grid;grid-template-columns:52% 24% 24%;border:1px solid #334155;border-radius:10px;overflow:hidden}
.winter-studio .detail-3col>div{padding:8px 10px;border-bottom:1px solid #334155;min-width:0;overflow-wrap:anywhere}
.winter-studio .detail-3col .d-head{background:#263449;font-size:12px;font-weight:800;color:#94a3b8}
.winter-studio .progress{height:8px;background:#0f172a;border-radius:99px;overflow:hidden}.winter-studio .progress i{display:block;height:100%;background:linear-gradient(90deg,#0284c7,#38bdf8)}
@media(max-width:700px){.winter-studio .auto-table-head{display:none}.winter-studio .auto-row{grid-template-columns:minmax(0,1fr) auto;row-gap:4px}.winter-studio .detail-3col{grid-template-columns:44% 28% 28%}}
`;
const CHANNEL_STYLE=`
.winter-studio>.studio-channels{position:static!important;display:flex;flex-wrap:wrap;gap:5px;background:transparent;padding:4px 0 10px;border-bottom:1px solid var(--av-line,#e6dcd6)}
.winter-studio>.studio-channels button{padding:7px 11px;border:1px solid transparent;border-radius:7px;background:transparent;font:inherit;color:inherit}
.winter-studio>.studio-channels button[aria-pressed=true]{background:var(--av-card,#fcf9f7);border-color:var(--av-line,#e6dcd6);font-weight:600}
.winter-studio[data-studio-channel]:not([data-studio-channel=교육]):not([data-studio-channel=전체])>#studio-education,.winter-studio[data-studio-crm=true]>#studio-education{display:none!important}
.winter-studio[data-studio-menu=순위대응]>#studio-education,.winter-studio[data-studio-menu=자동화메인]>#studio-education{display:none!important}
@media(max-width:650px){.winter-studio>nav button{font-size:12px;padding:9px 2px}.winter-studio>.studio-channels button{font-size:13px;padding:8px}}
`;
const COPY_FAILED='원고를 복사하지 못했습니다. 본문을 직접 선택해 주세요.';
const COPY_EMPTY='복사할 원고 본문이 연결되지 않았습니다.';
const COPY_DONE='원고 본문을 클립보드에 복사했습니다.';

export function mountStudio(root,{win=window,transport=ownerTransport,verifiedLedger=null,now=Date.now,initialChannel='리빙',initialMenu='자동화 메인'}={}){
  const agencyToday=new Date((typeof now==='function'?now():now)+9*3600000).toISOString().slice(0,10);
  const agencyState={month:agencyToday.slice(0,7),day:agencyToday,filter:'전체'};
  let workFilter='전체',workQuery='',workLimit=20,autoStage=0,openWorkId=null;const instructionState=new Map();
  let menu=TAB_LABELS.includes(initialMenu)?initialMenu:'자동화 메인',status='',version=0,stopped=false,session;
  let activeChannel=[...Object.keys(channels),'대행','교육'].includes(initialChannel)?initialChannel:'리빙';
  const rankState=createResponseState(),rankProjection=new Map();
  const accounts=initialChannel==='대행'?['대행',...Object.keys(channels)]:[...Object.keys(channels),'대행'];
  const errors=new Map();
  let workAccount=null;
  let ledger;
  const outcomes=new Map(), feedCache=new Map(), inFlight=new Map();
  const selectedFeed=channel=>channel==='대행'&&typeof session?.readAgency==='function'?'agency':win.OfficeSheets?.hasChannel?.(channel)?channel:'studio';
  const doc=root.ownerDocument;
  const crm=createStudioCrmPane({win,getBridge:()=>session?.active()?win.OfficeSheets:null,redraw:draw,
    onOpenDraft(nextChannel,workId,workState){
      crm.close();activeChannel=nextChannel;workAccount=nextChannel;menu=workState==='발행 완료'?'발행 관리':'자동화 메인';
      workFilter='전체';workQuery=workId??'';workLimit=20;draw();
    }});
  function rankingData(){
    return ['뷰티','리빙'].map(channel=>{
      const slot=feedCache.get(selectedFeed(channel)),source=slot?.data;
      const stale=slot?.stale===true||source?.rankingStale===true;
      const cached=rankProjection.get(channel);
      if(cached&&cached.source===source&&cached.stale===stale)return cached;
      const view=source?channelView(source,channel,typeof now==='function'?now():now):null;
      const data={channel,source,stale,view,sample:source?.sample===true,
        rows:source?responseRows(channel,view,{items:blogItems(source,channel,view,typeof now==='function'?now():now),
          sourceUrl:source.sheetLinks?.[channel==='뷰티'?'beauty':'living']?.url??view?.ranking?.historyUrl,
          stale,sample:source.sample===true}):[]};
      rankProjection.set(channel,data);return data;
    });
  }
  function node(parent,tag,label){
    const el=doc.createElement(tag);
    if(label!=null)el.textContent=label;
    parent.append(el);return el;
  }
  function pill(parent,tag,label,modifier){
    const el=node(parent,tag,label);
    el.className='st-pill'+(modifier?' st-pill--'+modifier:'');
    return el;
  }
  function tab(parent,name,selected,choose){
    const button=node(parent,'button',name);button.type='button';
    button.setAttribute('aria-pressed',String(selected));
    button.onclick=()=>{workFilter='전체';workQuery='';workAccount=null;workLimit=20;choose(name);draw();};
  }
  function file(parent,title,url,primary){
    const control=node(parent,url?'a':'button',title);
    control.className='st-btn'+(primary?' st-btn--primary':'');
    if(url){control.href=url;control.target='_blank';control.rel='noopener noreferrer';}
    else {control.disabled=true;control.title='연결 미확인';}
    return control;
  }
  /* 토스트 — 성공·실패를 화면과 스크린리더에 함께 알린다. 몇 초 뒤 스스로 사라진다. */
  let toastTimer;
  function toast(message,tone){
    const box=node(root,'div',message);
    box.className='st-toast'+(tone?' st-toast--'+tone:'');
    box.setAttribute('role','status');box.setAttribute('aria-live','polite');
    if(toastTimer)clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>{try{box.remove();}catch{}},2600);
    return box;
  }
  function sourceChip(toolbar,source,channel){
    const evidence=source?.publicationEvidence?.[channels[channel]];
    if(evidence){
      const at=evidence.observedAt?new Date(evidence.observedAt).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"}):"시각 미확인";
      return pill(toolbar,"span",((evidence.stale||feedCache.get(channel)?.stale)?"조회 실패 · 마지막 조회 ":"원장 조회 ")+at,(evidence.stale||feedCache.get(channel)?.stale)?"warn":"live");
    }
    if(!source)return null;
    const chip=freshnessChip(source.freshness,{sample:source.sample===true,observedAt:source.observedAt});
    if(source.sample)return pill(toolbar,'span',chip.text,chip.tone);
    const legacyAt=source.freshness?.feedAt||source.freshness?.sheetAt;
    const el=pill(toolbar,'span',(legacyAt?'이전 저장본 · '+legacyAt:'이전 저장본 · 시각 미확인')+(!source.freshness?.sheetAt?' · 원본 시트 미확인':''),'warn');
    if(chip.title)el.title=chip.title;
    return el;
  }
  function challengeBlock(){
    const view=source?.challenge;
    if(!view)return;
    const box=node(root,'section');box.className='st-block';
    node(box,'h4','주제별 키워드 챌린지');
    const wrap=node(box,'div');wrap.className='st-chips';
    for(const topic of view.topics){
      const chip=node(wrap,'span',`${topic.topic} · ${topic.joined==null?'미수집':topic.joined.toLocaleString('ko-KR')+'개'}`);
      chip.className='st-chip';
      const detail=node(chip,'small',[topic.tracked!=null?`확인 ${topic.tracked}개`:'',topic.top3!=null?`1~3위 ${topic.top3}개`:'',topic.state||''].filter(Boolean).join(' · '));
      if(topic.asOf)detail.title='측정 '+topic.asOf;
    }
    if(view.window)node(box,'p','기준 · '+view.window);
  }
  function manuscriptBlock(root,source,channel){
    const series=source?.manuscripts?.series;
    if(!series?.length)return;
    const keys=['뷰티','리빙','생건','생활건강'];
    const mine=series.filter(entry=>{
      const x=String(entry.channel||entry.name||'');
      return keys.some(key=>x.includes(key)) && (channel==='생건'?x.includes('생활건강')||x.includes('생건'):x.includes(channel));
    });
    const detailed=mine.filter(e=>e.note||Number.isFinite(e.ready)||Number.isFinite(e.readyNow)||Number.isFinite(e.hold));
    if(!detailed.length)return;
    const box=node(root,'section');box.className='st-block';box.id='st-manuscripts-'+channel;
    node(box,'h4','원고 재고 상세');
    for(const entry of detailed){
      const line=node(box,'div');
      line.className='st-ms';
      node(line,'strong',entry.name);
      const detailMetrics=[['원고 재고',entry.ready],['즉시 발행',entry.readyNow],['보류',entry.hold]].filter(([,value])=>Number.isFinite(value));
      if(detailMetrics.length)tiles(line,detailMetrics);
      /* 시트 집계의 세부 설명(예: 보유 61건 구성) — 수치 옆에 근거를 같이 둔다. */
      if(entry.note)node(box,'small','집계 기준 · '+entry.note);
    }
  }
  /* 원고 복사 버튼 — 본문이 있을 때만 활성. 성공했을 때만 '복사됨'으로 바꾼다. */
  function copyControl(parent,row){
    const copy=node(parent,'button',row.body?'원고 복사':'원고 본문 미연결');
    copy.type='button';
    copy.className='st-btn'+(row.body?' st-btn--primary':'');
    copy.disabled=!row.body;
    if(row.body){
      copy.title='원고 본문 '+row.body.length.toLocaleString('ko-KR')+'자를 클립보드로 복사';
      copy.onclick=async()=>{
        copy.disabled=true;
        const result=await copyText(win,row.body);
        copy.disabled=false;
        if(result==='copied'){
          copy.textContent='복사됨 ✓';
          toast(COPY_DONE,'ok');
          setTimeout(()=>{try{copy.isConnected&&(copy.textContent='원고 복사');}catch{}},1800);
        }else{
          toast(result==='empty'?COPY_EMPTY:COPY_FAILED,'warn');
        }
      };
    }else{
      copy.title='원고 본문이 연결되지 않았습니다 — 원고 한 건 단위 기록(body)이 필요합니다';
    }
    return copy;
  }
  /* 원고 폴더 — 이름을 보여주고, 위치가 있으면 바로 연다. */
  function folderLine(parent,row){
    const line=node(parent,'p');line.className='st-folder';
    node(line,'span','원고 폴더 · ');
    if(row.folder?.url){
      const link=node(line,'a',row.folder.name||'드라이브 폴더 열기');
      link.href=row.folder.url;link.target='_blank';link.rel='noopener noreferrer';
      if(row.folder.name)link.title='원고 폴더 위치 열기';
    }else if(row.folder?.name){
      node(line,'strong',row.folder.name);
      node(line,'small',' · 위치 미연결');
    }else{
      node(line,'small','미연결');
    }
    if(row.body)node(line,'small',` · 본문 ${row.body.length.toLocaleString('ko-KR')}자`);
    return line;
  }
  function missingDetail(state,label){
    if(state==='error')return label+' 원본 조회 오류 · 권한 또는 연결 상태 확인 필요';
    if(state==='invalid'||state==='available')return label+' 원본 형식 확인 필요 · 유효한 기록을 표시할 수 없습니다';
    if(state==='empty')return label+' 원본에서 확인된 기록 없음';
    return label+' 개별 기록 미연결 · 시트 집계와 별개입니다';
  }
  function agency(root,source){
    const rows=agencyRows(source);
    const details=node(root,'section');details.className='st-block';node(details,'h4','대행 5단계');
    const ol=node(details,'ol');
    for(const step of stages){
      const count=rows?.length||source?.detailStatus?.agency==='empty'||(rows&&source?.daangnStudio?.partial===false)?rows?.filter(r=>r.stage===step).length:null;
      node(ol,'li',step+' · '+(count==null?'미확인':(source.daangnStudio.partial===false?'':'확인분 ')+count+'건'));
    }
    const visible=(rows||[]).filter(row=>menu==='한눈에 보기' ||
      (menu==='발행 관리'?stages.indexOf(row.stage)>=3:stages.indexOf(row.stage)<3));
    if(!visible.length)node(root,'p',rows?.length?'이 메뉴에서 확인된 대행 업무 없음':missingDetail(source?.detailStatus?.agency??(rows&&source?.daangnStudio?.partial===false?'empty':null),'대행'));
    for(const row of visible){
      const card=node(root,'article');
      card.className='st-card';
      const head=node(card,'div');head.className='st-card-head';
      node(head,'strong',row.title);
      pill(head,'span',row.stage,'stage');

      const files=node(card,'div');files.className='st-actions';
      copyControl(files,row);
      file(files,'원고',row.draft);file(files,'이미지',row.imageUrl);
      // A saved row number can move when the original sheet is reordered.
      // Open the verified tab only until the live row identity is available.
      let sheetTab=null;
      if(row.sheetRowUrl){
        const u=new URL(row.sheetRowUrl);
        const gid=u.searchParams.get('gid')??new URLSearchParams(u.hash.slice(1)).get('gid');
        if(/^\d+$/.test(gid??''))sheetTab=u.origin+u.pathname+'#gid='+gid;
      }
      file(files,'원본 시트 탭',sheetTab);
      node(card,'small','다음 행동 · '+({'제작 대기':'원고 준비','원고·이미지 준비':'파일 확인','검수 대기':'검수','발행 준비 완료':'발행 확인','발행 완료':'게시물 확인'}[row.stage]));
      folderLine(card,row);
      node(card,'small','최근 결과 · '+(row.publishedOn?'발행 '+row.publishedOn:'미확인'));
      if(row.publishedUrl)file(card,'게시물',row.publishedUrl);
    }
  }
  /* 발행관리 카드 — 원고 본문 복사 버튼 + 원고 폴더 이름/위치 */
  function workCard(row,parent=root){
    const card=node(parent,'article');
    card.className='st-card';
    const head=node(card,'div');head.className='st-card-head';
    node(head,'strong',row.title);
    pill(head,'span',row.state,'stage');
    const actions=node(card,'div');actions.className='st-actions';
    copyControl(actions,row);
    file(actions,'이미지 폴더',row.folder?.url);
    file(actions,'원본 시트',row.sheet);
    if(row.draft)file(actions,'원고 문서',row.draft);
    if(row.image)file(actions,'이미지',row.image);
    if(row.post)file(actions,'게시물',row.post);
    node(card,'small',row.workId||'');
    if(row.date)node(card,'time',row.date);
  }
  function selectedSheet(source,channel,publication){
    const key={리빙:'living',뷰티:'beauty',생건:'health'}[channel];
    const sourceSheet=key?source?.sheetLinks?.[key]:null;
    if(!sourceSheet)return null;
    const target=publication?'발행글_아카이브':'콘텐츠관리';
    const tab=Array.isArray(sourceSheet.tabs)?sourceSheet.tabs.find(entry=>entry?.name===target):null;
    for(const value of [tab?.url,sourceSheet.url]){
      if(typeof value!=='string')continue;
      try{
        const url=new URL(value);
        if(url.origin!=='https://docs.google.com'||url.username||url.password||
          !/^\/spreadsheets\/d\/[\w-]+\/edit$/.test(url.pathname)||
          !/^(?:\?gid=\d+)?$/.test(url.search)||!/^(?:#gid=\d+)?$/.test(url.hash)||
          (url.search&&url.hash))continue;
        return url.href;
      }catch{}
    }
    return null;
  }
  function works(root,source,channel,view){
    const publication=menu==='발행 관리';
    const items=blogItems(source,channel,view,typeof now==='function'?now():now);
    const states=publication?['검수 완료','발행 준비 완료','발행 예정','발행 완료']:['작성 중','검수 대기','검수 완료','발행 준비 완료','발행 예정','원고 확인'];
    const rows=items.filter(r=>publication?states.includes(r.state):r.state!=='발행 완료');
    const box=node(root,'section');box.className='st-block';
    const head=node(box,'div');head.className='st-card-head';node(head,'h4',publication?'발행 상태':'원고 상태');
    const original=selectedSheet(source,channel,publication);if(original)file(head,'원본 시트',original);
    const known=source?.detailStatus?.blog?.[view.account]==='empty'||items.length>0;
    const metrics=publication?['발행 준비 완료','발행 예정','발행 완료']:['작성 중','검수 대기','검수 완료'];
    tiles(box,metrics.map(k=>[k,known?rows.filter(r=>r.state===k).length:null]));
    if(items.length)node(box,'small','연결된 개별 원고 기준');
    const results=node(root,'section');results.className='st-block';
    function show(){
      results.replaceChildren();
      const q=(!workAccount||workAccount===channel?workQuery:'').trim().toLowerCase();
      const visible=rows.filter(r=>(workFilter==='전체'||r.state===workFilter)&&(!q||(r.title+' '+r.workId).toLowerCase().includes(q)));
      node(results,'h4',(publication?'발행 목록':'원고 목록')+' · '+(known?visible.length+'건':'미확인'));
      if(!visible.length){node(results,'small',known?'조건에 해당하는 연결 기록 없음':missingDetail(source?.detailStatus?.blog?.[view.account],publication?'발행':'원고'));return;}
      for(const row of visible.slice(0,workLimit))workCard(row,results);
      if(visible.length>workLimit){const more=node(results,'button','20개 더 보기');more.className='st-btn';more.onclick=()=>{workLimit+=20;show();};}
    }
    show();return show;
  }
  function tiles(parent,values,targetId=null){
    const grid=node(parent,'div');grid.className='st-tiles';grid.style.gridTemplateColumns='repeat('+values.length+',minmax(0,1fr))';
    for(const [label,value,target] of values){
      const dest=target||targetId;
      const tile=node(grid,dest?'button':'div');tile.className='st-tile';
      if(dest){tile.type='button';tile.title=label+' 목록으로 이동';tile.onclick=()=>{if(dest.startsWith('st-ranks-')){activeChannel=dest.slice('st-ranks-'.length);menu='순위 대응';draw();}else doc.getElementById?.(dest)?.scrollIntoView?.({behavior:'smooth',block:'start'});};}
      node(tile,'small',label);node(tile,'strong',value==null?'—':String(value));
    }
  }
  function daily(root,source,channel,view){
    const box=node(root,'section');box.className='st-block';box.id='st-daily-'+channel;node(box,'h4','최근 5일 발행 현황');
    tiles(box,view.days.slice(-5).map(d=>[String(d.date).slice(5).replace('-','.'),d.published]));
    const hasMissing=view.days.some(d=>d.published==null);
    const direct=source?.publicationEvidence?.[view.account];
    if(!direct&&!source?.sample)node(box,'small','이전 저장본 기준 · 최신 원장 직접 조회 아님');
    else if(view.metricDelayed||feedCache.get(channel)?.stale)node(box,'small','수집 지연 · 마지막으로 확인한 발행 건수');
    const dayList=node(box,'ul');dayList.className='st-keywords';
    for(const d of view.days.slice(-5))node(dayList,'li',d.date+' · '+(d.published==null?'미확인':d.published+'건 발행'));
    if(hasMissing){const iss=direct?.issues;const why=[iss?.unknownPublishDate?'발행일 미확인 '+iss.unknownPublishDate+'건':'',iss?.unverifiedPublication?'발행 URL 미확인 '+iss.unverifiedPublication+'건':'',iss?.invalidArchive?'아카이브 형식 확인 필요 '+iss.invalidArchive+'건':''].filter(Boolean).join(' · ');
      node(box,'small','빈 값은 미확인, 0은 확인된 발행 없음'+(why?' · '+why:''));}
  }
  function overviewMetrics(root,source,channel,view){
    const mine=(source?.manuscripts?.series||[]).filter(e=>{const x=String(e.channel||e.name||'');return channel==='생건'?/생건|생활건강/.test(x):x.includes(channel);});
    const sum=key=>mine.length&&mine.every(e=>Number.isFinite(e[key]))?mine.reduce((n,e)=>n+e[key],0):null;
    const fixRows=view.rows.filter(r=>/보완/.test(r.recommendation||'')||['작성 중','검수 대기','검수 완료'].includes(r.draftState)||['접수','실행 중'].includes(r.requestState));
    const fixKnown=view.rows.some(r=>r.recommendation||r.draftState||r.requestState);
    const values=[['3위 이탈',view.ranking?(channel==='생건'?view.rows.length:view.ranking.counts.new+view.ranking.counts.pending):null,'st-ranks-'+channel],['원고 재고',sum('ready'),'st-manuscripts-'+channel],['보완 진행',fixKnown?fixRows.length:null,'st-ranks-'+channel]].filter(([,value])=>Number.isFinite(value));
    const unavailable=[!view.ranking?'TOP 3 이탈 미연결':'',sum('ready')==null?'원고 재고 미확인':'',!fixKnown?'보완 진행 미확인 (추천방식·원고 상태 미연결)':''].filter(Boolean);
    const box=node(root,'section');box.className='st-block';
    if(values.length)tiles(box,values);
    if(unavailable.length)node(box,'small',unavailable.join(' · '));
  }
  function rankingRecommendations(root,source,channel){
    if(channel!=='리빙'&&channel!=='뷰티')return;
    const sourceRows=source?.rankingRecommendations;
    const section=node(root,'section');section.className='st-block';
    node(section,'h4','원장 발행 추천 상위 5개');
    if(!sourceRows?.length){node(section,'small','원본 추천 미확인');return;}
    node(section,'small',(source?.rankingStale?'직전 정상 조회 · ':'')+'추천 갱신 시각 미확인');
    const list=node(section,'ol');
    for(const r of sourceRows)node(list,'li',r.name+' · '+r.score+'점'+(r.action?' · '+r.action:''));
  }
  function rankGroupList(parent,rows){
    const groups=groupExitKeywords(rows);
    if(!groups.length){node(parent,'small','표시할 이탈 키워드 없음');return groups;}
    const list=node(parent,'ul');list.style.cssText='list-style:none;margin:0;padding:0;display:grid;gap:4px';
    for(const g of groups){
      const rep=g.representative, others=g.members.filter(r=>r!==rep);
      const line=node(list,'li');
      line.className='st-rank-line';
      const head=node(line,'strong',rep.keyword+' ('+(rep.from?rep.from+'위→':'')+rep.rank+'위)');
      if(others.length)node(line,'span',' · '+others.map(r=>r.keyword+' '+r.rank+'위').join(', '));
      const action=rep.recommendation||g.members.find(r=>r.recommendation)?.recommendation;
      if(action)node(line,'small',' · '+action);
      if(g.url){const a=node(line,'a',' 대표 콘텐츠');a.href=g.url;a.target='_blank';a.rel='noopener noreferrer';}
    }
    return groups;
  }
  function ranks(root,source,channel,view){
    if(!view.ranking)return;
    node(root,'small',(source?.rankingStale?'직전 정상 순위 · ':'순위 원본 확인 · ')+view.ranking.measuredAt+' KST');
    if(channel==='리빙'||channel==='뷰티'){
      const {counts,observed,total}=view.ranking;
      const summary=node(root,'section');summary.className='st-block';
      tiles(summary,[['신규 이탈',counts.new,'st-rank-new-'+channel],['지속 이탈',counts.pending,'st-rank-pending-'+channel],['재진입',counts.recovered,'st-rank-recovered-'+channel]]);
      node(summary,'small','순위 확인 '+observed+' / '+total+'개'+(observed<total?' · 미확인 순위는 이탈에 미포함':''));
      node(summary,'small','추출 기준 · 이전에 1~3위였던 키워드가 현재 4위 이하로 내려간 경우. 신규는 이번 확인에서 처음 이탈, 지속은 이전 확인에서도 이탈 상태, 재진입은 이번 확인에서 다시 1~3위. 순위 미확인 키워드는 제외합니다.');
    }
    const box=node(root,'section');box.className='st-block st-rank-compact';box.id='st-ranks-'+channel;
    node(box,'h4','TOP 3 이탈 키워드 · 의도 그룹');
    node(box,'small','같은 대표 콘텐츠를 공유하거나 표현이 유사한 키워드끼리 묶었습니다. 대표 키워드 · 보조 키워드 순서입니다.');
    const newRows=view.rows.filter(r=>r.group==='new'),pendingRows=view.rows.filter(r=>r.group==='pending');
    if(channel==='리빙'||channel==='뷰티'){
      const nb=node(box,'section');nb.id='st-rank-new-'+channel;node(nb,'h4','신규 이탈 · '+newRows.length+'건');rankGroupList(nb,newRows);
      const pb=node(box,'section');pb.id='st-rank-pending-'+channel;node(pb,'h4','지속 이탈 · '+pendingRows.length+'건');rankGroupList(pb,pendingRows);
    }else rankGroupList(box,view.rows);
    const missing=view.rows.filter(r=>r.draftState==='원고 없음');
    if(missing.length){
      const b=node(box,'button','미제작 키워드 목록 복사');b.type='button';b.className='st-btn';
      b.onclick=async()=>{const result=await copyText(win,missing.map(r=>r.keyword).join('\n'));toast(result==='copied'?'키워드 목록 복사 완료':'복사 실패',result==='copied'?'ok':'warn');};
    }
    if((channel==='리빙'||channel==='뷰티')){
      const recovered=node(root,'section');recovered.className='st-block';recovered.id='st-rank-recovered-'+channel;
      node(recovered,'h4','TOP 3 재진입 · '+(view.recovered?.length??0)+'건');
      if(view.recovered?.length)rankGroupList(recovered,view.recovered);
      else node(recovered,'small','표시할 재진입 키워드 없음');
    }
  }

  function stageOf(row){
    if(row.state==='발행 완료')return 5;
    if(row.state==='발행 예정'||row.state==='발행 준비 완료')return 5;
    if(row.state==='검수 완료')return 3;
    if(row.state==='검수 대기')return 2;
    return 2;
  }
  function automationMain(rootEl,source,channel,view){
    const items=blogItems(source,channel,view,typeof now==='function'?now():now);
    const q=(!workAccount||workAccount===channel?workQuery:'').trim().toLowerCase();
    const searched=items.filter(r=>!q||(r.title+' '+r.workId).toLowerCase().includes(q));
    const box=node(rootEl,'section');box.className='st-block';
    const head=node(box,'div');head.className='st-card-head';node(head,'h4','자동화 메인 · '+channel);
    const start=node(head,'button','+ 새 가이드 시작');start.type='button';start.className='st-btn st-btn--primary';
    const startBox=node(box,'div');startBox.hidden=true;
    const startInput=node(startBox,'textarea');startInput.placeholder='새 가이드 내용·링크를 입력하세요';startInput.rows=3;startInput.setAttribute('aria-label','새 가이드 내용');
    const startPreview=node(startBox,'pre');startPreview.hidden=true;
    const startActions=node(startBox,'div');startActions.className='st-actions';
    const startSend=node(startActions,'button','지시문 미리보기');startSend.type='button';startSend.className='st-btn st-btn--primary';
    const startCopy=node(startActions,'button','지시문 복사 (예비)');startCopy.type='button';startCopy.className='st-btn';startCopy.hidden=true;
    const guideText=()=>'@꼬미 새 가이드 시작 · '+channel+' 채널\n'+(startInput.value.trim()||'내용 미입력');
    start.onclick=()=>{startBox.hidden=!startBox.hidden;if(!startBox.hidden)startInput.focus();};
    startCopy.onclick=async()=>{const result=await copyText(win,guideText());toast(result==='copied'?'지시문 복사 완료':'복사 실패',result==='copied'?'ok':'warn');};
    startSend.onclick=async()=>{
      const text=guideText();
      if(startPreview.hidden){startPreview.textContent=text;startPreview.hidden=false;startSend.textContent='마을 채팅으로 직접 보내기';return;}
      if(!startInput.value.trim()){toast('새 가이드 내용을 입력해 주세요.','warn');startInput.focus();return;}
      if(typeof session?.sendInstruction!=='function'){
        const result=await copyText(win,text);startCopy.hidden=false;
        toast(result==='copied'?'직접 전달 연결이 없어 지시문을 복사했습니다.':'전달 실패 · 지시문 복사를 이용해 주세요.','warn');
        if(result==='copied')win.open?.(SETTALK_URL,'_blank','noopener');
        return;
      }
      startSend.disabled=true;startSend.textContent='전달 중…';
      try{
        const key='auto-guide-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
        const sent=await session.sendInstruction({key,owner:'꼬미',text,channel,kind:'guide'});
        startSend.textContent='전달됨 · '+sent.label;
        toast('꼬미에게 직접 전달했습니다 · '+sent.label,'ok');
      }catch{
        startSend.disabled=false;startSend.textContent='마을 채팅으로 직접 보내기';startCopy.hidden=false;
        toast('전달 실패 · 지시문 복사(예비)를 이용해 주세요.','warn');
      }
    };
    const stagesBox=node(box,'div');stagesBox.className='auto-stages';
    AUTO_STAGES.forEach(([name,owner],i)=>{
      const count=searched.filter(r=>stageOf(r)===i+1).length;
      const b=node(stagesBox,'button');b.type='button';b.className='auto-stage';b.setAttribute('aria-pressed',String(autoStage===i+1));
      const stepEl=node(b,'span','STEP '+(i+1));stepEl.className='auto-step';
      const nameEl=node(b,'strong',name);nameEl.className='auto-name';
      const ownerEl=node(b,'span',owner+' 담당');ownerEl.className='auto-owner';
      const countEl=node(b,'span');countEl.className='auto-count';
      const countNum=node(countEl,'b',String(count));node(countEl,'span','건');
      b.onclick=()=>{autoStage=autoStage===i+1?0:i+1;draw();};
    });
    node(box,'small','공구 건만 4단계 진행 · 일반·체험단 건은 건너뜀 · 티스토리는 개별 지시 1일 1건 이하');
    const need=searched.filter(r=>r.state==='원고 확인'||r.state==='검수 대기').length;
    const doing=searched.filter(r=>r.state!=='발행 완료').length;
    tiles(box,[['내 확인 필요',need],['진행 중',doing],['발행 완료',searched.filter(r=>r.state==='발행 완료').length]]);
    const visible=searched.filter(r=>!autoStage||stageOf(r)===autoStage);
    const list=node(rootEl,'section');list.className='st-block';
    node(list,'h4','원고 목록 · '+visible.length+'건 · 행을 누르면 상세');
    const thead=node(list,'div');thead.className='auto-table-head';
    for(const h of ['원고','채널 · 단계','담당자','상태','주요 일정'])node(thead,'span',h);
    if(!visible.length){node(list,'small',items.length?'조건에 해당하는 원고 없음':'연결된 개별 원고 미확인');return;}
    for(const row of visible.slice(0,workLimit)){
      const stage=stageOf(row),owner=AUTO_STAGES[stage-1][1];
      const card=node(list,'article');card.className='st-card';
      const sched=mainSchedule(row,typeof now==='function'?now():now);
      const rowBtn=node(card,'button');rowBtn.type='button';rowBtn.className='auto-row';
      rowBtn.setAttribute('aria-expanded',String(openWorkId===row.workId));
      const titleEl=node(rowBtn,'span',row.title);titleEl.className='auto-title';
      node(rowBtn,'span',channel+' · '+stage+'단계 '+AUTO_STAGES[stage-1][0]);
      const ownerEl=node(rowBtn,'span',(row.owner||owner)+'님');ownerEl.className='owner-pill';
      pill(rowBtn,'span',row.state,row.state==='발행 완료'?'live':row.state==='원고 확인'||row.state==='검수 대기'?'warn':'stage');
      const schedEl=node(rowBtn,'span',sched.text);schedEl.className='sched-'+sched.tone;
      const detail=node(card,'div');detail.className='auto-detail';detail.hidden=openWorkId!==row.workId;
      rowBtn.onclick=()=>{openWorkId=openWorkId===row.workId?null:row.workId;draw();};
      const grid=node(detail,'div');grid.className='detail-3col';
      for(const h of ['항목','담당자','진행현황']){const c=node(grid,'div',h);c.className='d-head';}
      AUTO_STAGES.forEach(([name,stageOwner],i)=>{
        const done=row.state==='발행 완료'||i+1<stage,current=i+1===stage&&row.state!=='발행 완료';
        node(grid,'div',(i+1)+'단계 '+name+(row.kind?' · '+row.kind:''));
        const oc=node(grid,'div');const op=node(oc,'span',stageOwner?stageOwner+'님':'담당자 미정');op.className='owner-pill';
        const pc=node(grid,'div');
        pill(pc,'span',done?'완료':current?row.state:'대기',done?'live':current?'warn':'stage');
        node(pc,'small',' '+(done?100:current?progressOf(row,stage):0)+'%');
      });
      const prog=node(detail,'div');prog.className='progress';const bar=node(prog,'i');bar.style.width=progressOf(row,stage)+'%';
      node(detail,'small','전체 진행률 '+progressOf(row,stage)+'% · 원고 '+(row.workId||'번호 미확인')+' · 주요 일정 '+sched.text);
      node(detail,'small','확인 사유 · '+(row.state==='원고 확인'?'원고 상태 확인 필요':row.state==='검수 대기'?'검수 필요':row.state==='발행 완료'?'발행 URL 회수·마감':'다음 단계 진행'));
      node(detail,'strong','발행 · 연동');
      if(row.post)file(detail,'발행 URL',row.post);else node(detail,'small','발행 URL 미연동 · 저장완료≠발행완료');
      if(row.date)node(detail,'small','발행일 '+row.date);
      if(row.insta)file(detail,'인스타그램',row.insta);
      node(detail,'strong','이력');
      const hist=[...(row.history||[]),...(row.date?[{at:row.date,label:'발행 완료'}]:[])];
      if(hist.length)for(const h of hist)node(detail,'small',(h.at?h.at+' · ':'')+h.label);
      else node(detail,'small','이력 미연동 · 원장에 이력이 기록되면 여기에 표시됩니다');
      const actions=node(detail,'div');actions.className='st-actions';
      copyControl(actions,row);
      file(actions,'이미지 폴더',row.folder?.url);file(actions,'원본 시트',row.sheet);
      if(row.draft)file(actions,'원고 문서',row.draft);
      if(row.image)file(actions,'이미지',row.image);
      const input=node(detail,'textarea');input.rows=2;input.placeholder='수정사항 입력 (비우면 기존 방향으로 재시작)';input.setAttribute('aria-label','수정사항');
      const preview=node(detail,'pre');preview.hidden=true;
      const send=node(detail,'button','수정사항 포함해 재시작 지시 보내기');send.type='button';send.className='st-btn st-btn--primary';
      const copyBtn=node(detail,'button','지시문 복사 (예비)');copyBtn.type='button';copyBtn.className='st-btn';copyBtn.hidden=true;
      const statusEl=node(detail,'small','');statusEl.hidden=true;
      const key='auto-'+row.workId+'-s'+stage;
      const build=()=>'@'+owner+' 원고 '+(row.workId||'번호 미확인')+' '+stage+'단계 '+AUTO_STAGES[stage-1][0]+' 여기서 재시작 부탁드립니다.\n채널: '+channel+'\n제목: '+row.title+'\n수정사항: '+(input.value.trim()||'없음')+'\n링크: '+[row.sheet,row.folder?.url,row.draft].filter(Boolean).join(' ') ;
      const paintStatus=st=>{
        if(!st)return;
        instructionState.set(key,st);
        statusEl.hidden=false;statusEl.textContent='지시 상태 · '+st.label+(st.duplicate?' · 중복 전송 방지됨':'');
        if(!['error','failed'].includes(st.status)){send.disabled=true;send.textContent='전달됨 · '+st.label;}
        else{send.disabled=false;send.textContent='재시작 지시 다시 보내기';}
      };
      const pollStatus=()=>{
        if(typeof session?.readInstruction!=='function')return;
        setTimeout(async()=>{
          if(stopped||!send.isConnected)return;
          try{const st=await session.readInstruction(key);if(st){paintStatus(st);
            if(st.status==='pending')pollStatus();}}catch{}
        },10000);
      };
      if(instructionState.has(key))paintStatus(instructionState.get(key));
      else if(typeof session?.readInstruction==='function'){
        session.readInstruction(key).then(st=>{if(st&&send.isConnected){paintStatus(st);if(st.status==='pending')pollStatus();}}).catch(()=>{});
      }
      copyBtn.onclick=async()=>{const result=await copyText(win,build());toast(result==='copied'?'지시문 복사 완료':'복사 실패',result==='copied'?'ok':'warn');};
      send.onclick=async()=>{
        const known=instructionState.get(key);
        if(known&&!['error','failed'].includes(known.status)){toast('같은 원고·단계 지시는 이미 전달됐습니다 · '+known.label,'warn');return;}
        if(preview.hidden){preview.textContent=build();preview.hidden=false;send.textContent='마을 채팅으로 직접 보내기';return;}
        preview.textContent=build();
        if(typeof session?.sendInstruction!=='function'){
          const result=await copyText(win,build());copyBtn.hidden=false;
          toast(result==='copied'?'직접 전달 연결이 없어 지시문을 복사했습니다.':'전달 실패 · 지시문 복사(예비)를 이용해 주세요.','warn');
          if(result==='copied')win.open?.(SETTALK_URL,'_blank','noopener');
          return;
        }
        send.disabled=true;send.textContent='전달 중…';
        try{
          const sent=await session.sendInstruction({key,owner,text:build(),workId:row.workId,stage,channel,kind:'restart'});
          paintStatus(sent);copyBtn.hidden=!sent.relayFailed;
          toast(sent.duplicate?'이미 전달된 지시입니다 · '+sent.label
            :sent.relayFailed?'마을 채팅에는 기록됐으나 뮤즈 릴레이가 실패했습니다 · 복사 예비 수단을 확인해 주세요.'
            :owner+'에게 직접 전달했습니다 · '+sent.label,sent.relayFailed?'warn':'ok');
          if(sent.status==='pending')pollStatus();
        }catch{
          send.disabled=false;send.textContent='마을 채팅으로 직접 보내기';copyBtn.hidden=false;
          statusEl.hidden=false;statusEl.textContent='지시 상태 · 전달 실패';
          toast('전달 실패 · 지시문 복사(예비)를 이용해 주세요.','warn');
        }
      };
    }
    if(visible.length>workLimit){const more=node(list,'button','20개 더 보기');more.className='st-btn';more.onclick=()=>{workLimit+=20;draw();};}
  }
  function renderAccount(parent,channel){
    const key=selectedFeed(channel), source=feedCache.get(key)?.data;
    const section=node(parent,'section');section.className='st-account';
    section.setAttribute('data-studio-account',channel);
    const title=node(section,'div');title.className='st-title';
    node(title,'h3',channel==='대행'?'대행':channel+' · '+channels[channel]);
    if(source&&(channel!=='대행'||source.sample))sourceChip(title,source,channel);
    const issue=errors.get(key);
    if(issue)node(section,'small',issue).setAttribute('role','status');
    if(!source){
      if(loading&&!issue)node(section,'small','원본 조회 중');
      return;
    }
    if(channel==='대행'){
      const at=Number.isFinite(source.agencyReadAt)?new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'short',timeStyle:'short'}).format(source.agencyReadAt):source.daangnStudio?.observedLabel;
      node(section,'small',(source.agencyDirectSheets?'대행 원본 확인 · ':'대행 원본 갱신 · ')+(at||'미확인'));
      if(source.agencyDirectStale||feedCache.get('agency')?.stale)node(section,'small','대행 원본 조회 실패 · 마지막 정상 데이터');
      if(typeof session.readAgency!=='function'&&!source.agencyDirectSheets){agency(section,source);return;}
      if(menu==='자동화 메인')renderAgencyDrafts(section,source.agencyDirectSheets,agencyState,draw);
      else renderAgencyCalendar(section,source.agencyDirectSheets,agencyState,draw,menu==='발행 관리'?{mode:'publication'}:undefined);
      return;
    }
    const view=channelView(source,channel,typeof now==='function'?now():now);
    if(menu==='자동화 메인'){automationMain(section,source,channel,view);return;}
    if(menu==='한눈에 보기'){
      overviewMetrics(section,source,channel,view);
      if(channel==='뷰티'||channel==='리빙'){
        const rankBox=node(section,'section');rankBox.className='st-block';rankBox.id='st-ranks-'+channel;
        node(rankBox,'h4','3위 이탈 대응');
        if(view.ranking)node(rankBox,'small','신규 '+view.rows.filter(r=>r.group==='new').length+'개 / 지속 '+view.rows.filter(r=>r.group==='pending').length+'개 / 재진입 '+view.recovered.length+'개');
        else node(rankBox,'small','검증된 순위 원장 미연결');
        const open=node(rankBox,'button','키워드 선택과 요청문 만들기');open.type='button';open.className='st-btn';open.onclick=()=>{activeChannel=channel;menu='순위 대응';draw();};
      }
      daily(section,source,channel,view);
      rankingRecommendations(section,source,channel);manuscriptBlock(section,source,channel);
    }else return works(section,source,channel,view);
  }
  function draw(){
    if(stopped)return;
    root.replaceChildren();
    /* 같은 요소가 패널 여백·스크롤 클래스를 이미 갖고 있을 수 있어 덮어쓰지 않고 더한다. */
    if(root.classList&&!root.classList.contains('winter-studio'))root.classList.add('winter-studio');
    else if(!root.classList)root.className='winter-studio';
    node(root,'style',STUDIO_STYLE+CHANNEL_STYLE);
    root.setAttribute('data-studio-channel',activeChannel);
    root.setAttribute('data-studio-menu',menu.replace(/\s/g,''));
    root.setAttribute('data-studio-crm',String(crm.isOpen()));
    const nav=node(root,'nav');nav.setAttribute('aria-label','스튜디오 메뉴');
    for(const name of TAB_LABELS)tab(nav,name,!crm.isOpen()&&name===menu,v=>{crm.close();menu=v;});
    if(crm.isOpen()){crm.render(root);return;}
    if(!session?.active()){
      rankState.clear();rankProjection.clear();
      node(root,'p','소유자 확인 후 열 수 있습니다.');

      return;
    }
    const toolbar=node(root,'div');toolbar.className='st-toolbar';
    const requiresConnect=accounts.some(channel=>selectedFeed(channel)!=='studio')&&win.OfficeSheets?.isAuthorized?.()===false;
    const refresh=node(toolbar,'button',requiresConnect?'원장 읽기 연결':'원본 새로고침');refresh.className='st-btn';
    refresh.type='button';refresh.disabled=loading;
    const crmEntry=node(toolbar,'button','CRM 관리');crmEntry.type='button';crmEntry.className='st-btn crm-entry';
    crmEntry.onclick=()=>{crm.open(activeChannel==='뷰티'?'뷰티':'리빙');draw();};
    refresh.onclick=async()=>{
      if(stopped || loading || !session.active())return;
      const current=session, bridge=win.OfficeSheets, sheet=accounts.some(channel=>selectedFeed(channel)!=='studio');
      const canContinue=()=>!stopped&&current===session&&current.active()&&bridge===win.OfficeSheets;
      refresh.disabled=true;
      try{
        await retryStudioRead({sheet,bridge,shared:win.OfficeSheetsConnect,canContinue,reload:()=>reset(true),showSetup:()=>{
          const setup=win.document.querySelector?.('#office-sheets-account-setup');
          if(!setup)return false;
          setup.open=true;setup.querySelector?.('button')?.focus?.();
          return true;
        }});
      }catch(e){if(canContinue()){status=studioReadFailure(e,{sheet}).message;draw();}}
      finally{refresh.disabled=false;}
    };
    const reason=({
      checking:'계정의 원장 연결 설정을 확인 중입니다.',
      config_denied:'원장 연결 설정에 접근할 수 없습니다.',
      config_invalid:'계정의 원장 연결 설정 형식을 확인해야 합니다.',
      config_unavailable:'계정 설정을 읽지 못했습니다. 연결 재시도를 이용해 주세요.',
      gis_unavailable:'Google 연결 모듈을 불러오지 못했습니다.',
      setup_unavailable:'원장 연결을 시작하지 못했습니다.',
      config_missing:'계정에 저장된 원장 연결 설정이 없습니다.'
    })[win.OfficeSheetsConnectionStatus];
    if(reason)node(root,'small',reason);
    if(status)node(root,'p',status).setAttribute('role','status');
    const channelTabs=node(root,'div');channelTabs.className='studio-channels';channelTabs.setAttribute('role','group');channelTabs.setAttribute('aria-label','담당 채널');
    for(const channel of ['전체',...accounts,'교육']){
      const b=node(channelTabs,'button',channel);b.type='button';b.setAttribute('aria-pressed',String(channel===activeChannel));
      b.onclick=()=>{activeChannel=channel;workAccount=null;workFilter='전체';workQuery='';workLimit=20;rankState.page=0;draw();};
    }
    if(menu==='순위 대응'){
      if(!['전체','뷰티','리빙'].includes(activeChannel)){node(root,'p','이 채널은 키워드챌린지 순위 대응 대상이 아닙니다. 자동화 메인과 발행 관리를 이용하세요.');return;}
      const key=activeChannel==='전체'?null:selectedFeed(activeChannel);
      if(key&&errors.has(key))node(root,'small',errors.get(key)).setAttribute('role','status');
      renderRankWorkspace(root,{state:rankState,channel:activeChannel,getData:rankingData,win,canUse:()=>!stopped&&session?.active(),
        onOpenDraft(channel,id){activeChannel=channel;menu='자동화 메인';workAccount=channel;workFilter='전체';workQuery=id;workLimit=20;draw();},
        onOpenCrm(channel){crm.open(channel);draw();}});
      return;
    }
    if(activeChannel==='교육'){node(root,'small','교육 블로그 원장은 기존 연결로 불러옵니다.');return;}
    let search;
    if(menu!=='한눈에 보기'){
      const box=node(root,'div');box.className='st-block';
      if(menu==='발행 관리'){const states=['검수 완료','발행 준비 완료','발행 예정','발행 완료'];
      const filters=node(box,'div');filters.className='st-actions';
      for(const k of ['전체',...states]){const btn=node(filters,'button',k);btn.type='button';btn.className='st-btn'+(workFilter===k?' st-btn--primary':'');btn.setAttribute('aria-pressed',String(workFilter===k));btn.onclick=()=>{workFilter=k;workLimit=20;draw();};}}
      search=node(box,'input');search.type='search';search.placeholder='블로그 원고 제목 또는 ID 검색';search.value=workQuery;search.style.cssText='width:100%;box-sizing:border-box;padding:10px;border:1px solid #d9ddd5;border-radius:8px';search.setAttribute('aria-label','원고 검색');

    }
    const redrawAccounts=accounts.filter(channel=>activeChannel==='전체'||channel===activeChannel).map(channel=>renderAccount(root,channel)).filter(fn=>typeof fn==='function');
    if(search)search.oninput=()=>{workQuery=search.value;workAccount=null;workLimit=20;if(menu==='자동화 메인'){const v=search.value,pos=search.selectionStart;draw();const n=root.querySelector?.('input[type=search]');if(n){n.focus();try{n.setSelectionRange(pos,pos);}catch{}}}else redrawAccounts.forEach(fn=>fn());};
  }
  let loading=false;
  function reset(mode=false){
    const force=mode===true, bridge=win.OfficeSheets;
    if(!force){
      session=transport(win);outcomes.clear();feedCache.clear();inFlight.clear();errors.clear();rankState.clear();rankProjection.clear();
    }
    const seq=++version,current=session;
    status='';
    const keys=[...new Set(accounts.map(selectedFeed))];
    const needed=keys.filter(key=>!inFlight.has(key)&&(force||!feedCache.has(key)));
    const stillCurrent=()=>!stopped&&session===current&&current.active()&&win.OfficeSheets===bridge;
    loading=current.active()&&(needed.length>0||inFlight.size>0);
    draw();
    if(!loading)return;
    const read=key=>key==='agency'?current.readAgency({force}):key==='studio'?current.read():bridge.readChannel(key,{force});
    for(const key of needed){
      errors.delete(key);
      const job=Promise.resolve().then(()=>stillCurrent()?read(key):null).then(data=>{
        if(!stillCurrent()||data==null)return;
        feedCache.set(key,{data,stale:false});errors.delete(key);
      },failure=>{
        if(!stillCurrent())return;
        const result=studioReadFailure(failure,{sheet:key!=='studio'});
        const cached=feedCache.get(key);
        if(cached&&!result.revoked)feedCache.set(key,{data:cached.data,stale:true});
        else feedCache.delete(key);
        errors.set(key,result.message);
      });
      inFlight.set(key,job);
      job.finally(()=>{if(inFlight.get(key)===job)inFlight.delete(key);});
    }
    Promise.allSettled([...inFlight.values()]).then(()=>{
      if(seq===version&&!stopped){loading=false;draw();}
    });
  }
  reset();
  const unsubscribe=win.VillageAccess?.onAuthChange?.(reset);
  win.document.addEventListener('pav:owner-checked',reset);
  win.addEventListener('pickle:sheets-ready',reset);
  const rereadAuthorized=()=>{if(session?.active())reset(true);else reset();};
  win.addEventListener('pickle:sheets-authorized',rereadAuthorized);
  win.addEventListener('pickle:sheets-connection',draw);
  const clearCrm=()=>{crm.clear();reset();};
  win.addEventListener('pickle:auth-cleared',clearCrm);
  const cleanup=()=>{stopped=true;version++;if(toastTimer)clearTimeout(toastTimer);feedCache.clear();errors.clear();inFlight.clear();rankState.clear();rankProjection.clear();crm.clear();root.replaceChildren();
    if(typeof unsubscribe==='function')unsubscribe();win.document.removeEventListener('pav:owner-checked',reset);win.removeEventListener('pagehide',onPageHide);win.removeEventListener('pickle:sheets-ready',reset);win.removeEventListener('pickle:sheets-authorized',rereadAuthorized);win.removeEventListener('pickle:sheets-connection',draw);win.removeEventListener('pickle:auth-cleared',clearCrm);};
  // BFCache restore must keep the mounted panel; only a real unload cleans up.
  const onPageHide=e=>{if(!e.persisted)cleanup();};
  win.addEventListener('pagehide',onPageHide);
  return cleanup;
}

