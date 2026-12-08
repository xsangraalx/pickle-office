import {stages} from './studio-daangn.mjs?v=20261207h';
import {ownerTransport,channels,channelView,agencyRows,blogItems} from './source.mjs?v=20261207h';
import {createLedgerClient,ledgerIntent} from './ledger.mjs?v=20261207h';
import {copyText} from './clipboard.mjs?v=20261207h';

/* 자동화 스튜디오 패널 — 한눈에 보기 / 원고 관리 / 발행 관리 (+ 대행).
 *
 * 데이터는 두 갈래로만 들어옵니다.
 *   · 실데이터: 기존 노드(/officeData/sns · /officeData/office · /officeData/sns/studio)를
 *     소유자로 확인된 세션에서 읽은 값 (page-source.mjs)
 *   · 합성 데모: ?demo=1 에서만 (demo-fixture.mjs) — 화면에 `합성 데모`로 표시
 * 값이 없으면 0을 만들지 않고 `미확인`으로 적습니다.
 */
const TAB_LABELS=['한눈에 보기','원고 관리','발행 관리'];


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
const COPY_FAILED='원고를 복사하지 못했습니다. 본문을 직접 선택해 주세요.';
const COPY_EMPTY='복사할 원고 본문이 연결되지 않았습니다.';
const COPY_DONE='원고 본문을 클립보드에 복사했습니다.';

export function mountStudio(root,{win=window,transport=ownerTransport,verifiedLedger=null,now=Date.now}={}){
  let limit=10, menu='한눈에 보기',channel='리빙',source=null,status='',version=0,stopped=false,session;
  let ledger;
  const outcomes=new Map();
  const doc=root.ownerDocument;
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
    button.onclick=()=>{limit=10;choose(name);draw();};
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
  function sourceChip(){
    if(!source)return null;
    const chip=freshnessChip(source.freshness,{sample:source.sample===true,observedAt:source.observedAt});
    const el=pill(root,'span',chip.text,chip.tone);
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
  function manuscriptBlock(){
    const series=source?.manuscripts?.series;
    if(!series?.length)return;
    const keys=['뷰티','리빙','생건','생활건강'];
    const mine=series.filter(entry=>{
      const x=String(entry.channel||entry.name||'');
      return keys.some(key=>x.includes(key)) && (channel==='생건'?x.includes('생활건강')||x.includes('생건'):x.includes(channel));
    });
    if(!mine.length)return;
    const box=node(root,'section');box.className='st-block';
    const asOf=typeof source?.manuscripts?.asOf==='string'?source.manuscripts.asOf:null;
    node(box,'h4','원고 현황 · 시트 집계'+(asOf?' · '+asOf+' 기준':''));
    for(const entry of mine){
      const line=node(box,'div');
      line.className='st-ms';
      node(line,'strong',entry.name);
      node(line,'span',`발행 ${entry.published==null?'미확인':entry.published+'건'}`);
      /* 시트 집계에 '보유' 필드가 없는 채널은 비우고, 아래 note(보유 61건 구성)로 근거를 보인다. */
      if(entry.ready!=null)node(line,'span',`보유 ${entry.ready}건`);
      if(entry.hold!=null)node(line,'span',`보류 ${entry.hold}건`);
      if(entry.readyNow!=null)node(line,'span',`즉시 발행 ${entry.readyNow}건`);
      /* 시트 집계의 세부 설명(예: 보유 61건 구성) — 수치 옆에 근거를 같이 둔다. */
      if(entry.note)node(box,'p',entry.note.length>140?entry.note.slice(0,140)+'…':entry.note);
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
  function agency(){
    const rows=agencyRows(source);
    const details=node(root,'details');node(details,'summary','대행 5단계');
    const ol=node(details,'ol');
    for(const step of stages){
      const count=rows?.filter(r=>r.stage===step).length;
      node(ol,'li',step+' · '+(count==null?'미확인':(source.daangnStudio.partial===false?'':'확인분 ')+count+'건'));
    }
    const visible=(rows||[]).filter(row=>menu==='한눈에 보기' ||
      (menu==='발행 관리'?stages.indexOf(row.stage)>=3:stages.indexOf(row.stage)<3));
    if(!visible.length)node(root,'p',rows?'이 메뉴에서 확인된 대행 업무 없음':'대행 원본 미확인 · /officeData/sns/studio 의 daangn 행이 필요합니다');
    for(const row of visible){
      const card=node(root,'article');
      card.className='st-card';
      const head=node(card,'div');head.className='st-card-head';
      node(head,'strong',row.title);
      pill(head,'span',row.stage,'stage');
      node(card,'p','원본 '+row.originalStage+' · 확인 '+row.stage);
      const files=node(card,'div');files.className='st-actions';
      copyControl(files,row);
      file(files,'원고',row.draft);file(files,'이미지',row.imageUrl);file(files,'시트',row.sheetRowUrl);
      node(card,'p','다음 행동 · '+({'제작 대기':'원고 준비','원고·이미지 준비':'파일 확인','검수 대기':'검수','발행 준비 완료':'발행 확인','발행 완료':'게시물 확인'}[row.stage]));
      folderLine(card,row);
      node(card,'small','최근 결과 · '+(row.publishedOn?'발행 '+row.publishedOn:'미확인'));
      if(row.publishedUrl)file(card,'게시물',row.publishedUrl);
    }
  }
  /* 발행관리 카드 — 원고 본문 복사 버튼 + 원고 폴더 이름/위치 */
  function workCard(row){
    const card=node(root,'article');
    card.className='st-card';
    const head=node(card,'div');head.className='st-card-head';
    node(head,'strong',row.title);
    pill(head,'span',row.state,'stage');
    const actions=node(card,'div');actions.className='st-actions';
    copyControl(actions,row);
    file(actions,'원고 문서',row.draft);
    file(actions,'이미지',row.image);
    file(actions,'시트',row.sheet);
    if(row.post)file(actions,'게시물',row.post);
    folderLine(card,row);
    if(row.date)node(card,'time',row.date);
  }
  function works(view){
    const publication=menu==='발행 관리';
    node(root,'h4',publication?'발행 목록':'원고 목록');
    const items=blogItems(source,channel,view,typeof now==='function'?now():now);
    const rows=items.filter(r=>!publication || ['검수 완료','발행 준비 완료','발행 예정','발행 완료'].includes(r.state));
    if(!rows.length && items.length){node(root,'p','이 단계에서 확인된 원고 없음');return;}
    if(!rows.length){

      const gap=node(root,'p');gap.className='st-empty';
      node(gap,'strong','원고 단위 기록 0건(미적재)');
      node(gap,'small',publication
        ? ' — 개별 원고 원본을 확인할 수 없어 발행 단계 개별 카드가 없습니다. 위 원고 현황 숫자는 시트 집계입니다.'
        : ' — 개별 원고 원본을 확인할 수 없어 개별 원고 카드가 없습니다. 위 원고 현황 숫자는 시트 집계이며, 카드 0건은 원고가 없다는 뜻이 아닙니다.');
      return;
    }
    for(const row of rows)workCard(row);
  }
  function daily(view){
    const figure=node(root,'figure');

    const stale=!view.metricDelayed ? ''
      : view.feedThrough ? ` · 지표 ${String(view.feedThrough).slice(5)} 이후 미수집(빈 칸은 0이 아니라 미확인)`
      : ` · 지표 수집 시각 미확인 · 주간 창 ${String(view.weekEnd||'').slice(5)} 종료(지난 주 0은 미확인)`;
    node(figure,'figcaption','최근 5일 · KST · 발행(RSS) · 방문자(확정일)'+stale);
    const max=Math.max(1,...view.days.map(d=>d.visitors??0));
    for(const d of view.days){
      const line=node(figure,'div');node(line,'time',d.date);
      node(line,'span','발행 '+(d.published===null?'미확인':d.published+'건'));
      node(line,'span','방문자 '+(d.visitors===null?'미확인':d.visitors.toLocaleString('ko-KR')+'명'));
      if(d.visitors!==null){const bar=node(line,'meter');bar.max=max;bar.value=d.visitors;bar.setAttribute('aria-label',d.date+' 방문자');}
    }
    const links=source?.sheetLinks;
    if(links){
      const box=node(root,'div');box.className='st-actions';
      for(const entry of Object.values(links)){
        if(!entry?.url)continue;
        if(entry.tabs?.length){
          for(const tab of entry.tabs)file(box,(entry.label||'시트')+' · '+tab.name,tab.url);
        }else file(box,entry.label||'시트',entry.url);
      }
    }
  }
  function ranks(view){
    if(!view.ranking){
      node(root,'p','순위 원본(키워드별 이력) 미연결 · 주제별 참여 수량만 표시합니다');
      return;
    }
    node(root,'small','순위 추적 '+view.ranking.account+' · '+view.ranking.measuredAt);
    const wrap=node(root,'div');wrap.className='rank-scroll';
    const table=node(wrap,'table'), header=node(node(table,'thead'),'tr');
    for(const title of ['키워드','이전 → 현재','원고 상태','다음 행동','최근 실제 이벤트'])node(header,'th',title);
    const body=node(table,'tbody');
    for(const r of view.rows.slice(0,limit)){
      const tr=node(body,'tr'),key=node(tr,'td');node(key,'strong',r.keyword);
      if(r.url)file(key,'원본 글',r.url);
      const rank=node(tr,'td',(r.previous??'미확인')+' → '+r.rank+'위');
      node(rank,'small','이탈 '+r.exitAt);
      const draft=node(tr,'td',r.draftState||'원고 미확인');
      node(draft,'small',r.group==='new'?'순위 원본 · 신규 이탈':'순위 원본 · 이탈 지속');
      const next=node(tr,'td');
      const action={'미요청':'보완 요청 검토','접수':'실행 확인','실행 중':'회신 확인','회신':'결과 검수'};
      node(next,'strong',action[r.requestState]||'요청 이력 확인');
      node(next,'small','원본 요청 상태 · '+(r.requestState||'미확인'));
      const intent=ledgerIntent(r);
      const prior=intent && outcomes.get(intent.key);
      const button=node(next,'button',prior?'기존 기록 조회':'보완 요청');
      button.disabled=!intent || !ledger?.available();
      if(button.disabled){
        node(next,'small',intent?'인증된 원장 연결 미확인':'원본 업무 ID·리비전 미확인');
        if(intent){
          const manual=node(next,'details');
          node(manual,'summary','비공개 원장 수동 확인');
          node(manual,'code',intent.key);
          node(manual,'small','담당자가 기존 기록을 확인하세요. 자동 접수 전입니다.');
        }
      }else button.onclick=async()=>{
        const seq=version;
        button.disabled=true;
        const result=await ledger.perform(r,Boolean(prior));
        if(seq===version && session.active()){outcomes.set(intent.key,result);draw();}
      };
      if(prior)node(next,'small',prior);
      node(tr,'td',r.event?r.event.at+' · '+r.event.kind:'미확인');
    }
    if(!view.rows.length)node(root,'p','확인된 이탈 없음');
    if(view.rows.length>limit){const more=node(root,'button','10개 더 보기');more.onclick=()=>{limit+=10;draw();};}
    const recovered=node(root,'details');node(recovered,'summary','회복 · '+view.recovered.length+'건');
    for(const r of view.recovered)node(recovered,'p',r.keyword+' · '+r.rank+'위');
    if(view.ranking.historyUrl)file(root,'순위 원본',view.ranking.historyUrl);
  }
  function draw(){
    if(stopped)return;
    root.replaceChildren();
    /* 같은 요소가 패널 여백·스크롤 클래스를 이미 갖고 있을 수 있어 덮어쓰지 않고 더한다. */
    if(root.classList&&!root.classList.contains('winter-studio'))root.classList.add('winter-studio');
    else if(!root.classList)root.className='winter-studio';
    const nav=node(root,'nav');nav.setAttribute('aria-label','스튜디오 메뉴');
    for(const name of TAB_LABELS)tab(nav,name,name===menu,v=>{menu=v;});
    const selector=node(root,'div');selector.className='studio-channels';selector.setAttribute('role','group');selector.setAttribute('aria-label','채널');
    for(const name of [...Object.keys(channels),'대행'])tab(selector,name,name===channel,v=>{channel=v;});
    if(!session?.active()){
      node(root,'p','소유자 확인 후 열 수 있습니다.');
      node(root,'small','마을 로그인(대표 계정)으로 소유자 확인이 끝나면 기존 실데이터 노드를 읽습니다.');
      return;
    }
    const refresh=node(root,'button','원본 새로고침');
    refresh.type='button';refresh.disabled=loading;
    refresh.onclick=()=>{if(!stopped && !loading && session.active())reset(true);};
    if(loading){node(root,'p','원본 조회 중');return;}
    if(status){node(root,'p',status);return;}
    if(channel==='대행'){
      if(source?.sample)sourceChip();
      node(root,'small','대행 원본 갱신 · '+(source?.daangnStudio?.observedLabel||'미확인'));
      agency();return;
    }
    const view=channelView(source,channel,typeof now==='function'?now():now);
    const head=node(root,'div');head.className='st-title';
    node(head,'h3',channel+' · '+view.account);
    sourceChip();
    if(menu==='한눈에 보기'){
      challengeBlock();manuscriptBlock();daily(view);ranks(view);
    } else {
      manuscriptBlock();works(view);
    }
  }
  let timer,loading=false;
  function reset(refreshOnly=false){
    const seq=++version;clearTimeout(timer);source=null;status='';if(refreshOnly!==true){session=transport(win);outcomes.clear();}
    const current=session;loading=current.active();
    if(refreshOnly!==true)ledger=createLedgerClient(()=>!stopped && session===current && current.active(),verifiedLedger);draw();
    if(session.active())timer=setTimeout(async()=>{
      try{const data=await session.read();if(seq===version && session.active())source=data;}
      catch{if(seq===version)status='원본 조회 불가 · 소유자 확인과 /officeData/sns 연결을 확인해 주세요';}
      if(seq===version){loading=false;draw();}
    },0);
  }
  reset();
  const unsubscribe=win.VillageAccess?.onAuthChange?.(reset);
  win.document.addEventListener('pav:owner-checked',reset);
  const cleanup=()=>{stopped=true;version++;clearTimeout(timer);if(toastTimer)clearTimeout(toastTimer);source=null;root.replaceChildren();
    if(typeof unsubscribe==='function')unsubscribe();win.document.removeEventListener('pav:owner-checked',reset);win.removeEventListener('pagehide',cleanup);};
  win.addEventListener('pagehide',cleanup);
  return cleanup;
}
