import {renderPoniqV5,v5Tabs} from './v5-view.mjs?v=20261214-poniq-compact';
function collected(value) {
  if (!value || !Number.isFinite(Date.parse(value))) return '미확인';
  return new Date(value).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+' KST';
}
const POLL_MS = 5 * 60_000;
const CONNECT = '구글시트 읽기 연결이 필요합니다. 새로고침 버튼으로 다시 연결할 수 있어요.';
const FAILURES = Object.freeze({
  access_denied:'현재 Google 계정에 출시 업무 원장 읽기 권한이 없어요.',
  sheet_shape:'출시 업무 원장의 열 구성이 달라 데이터를 표시할 수 없어요.',
  rate_limited:'Google 조회 한도에 도달했어요. 잠시 후 다시 시도해 주세요.',
  unexpected_response:'Google의 원장 응답이 예상과 달라 최신 내용을 확인하지 못했어요.',
  timeout:'Google 원장 응답이 지연됐어요. 잠시 후 다시 시도해 주세요.'
});
const SOURCING = Object.freeze({
  access_denied:'신규 소싱 원장 읽기 권한을 확인해 주세요.',
  sheet_shape:'신규 소싱 원장의 열 구성을 확인해 주세요.',
  rate_limited:'신규 소싱 원장 조회 한도에 도달했어요.',
  consent_required:'신규 소싱 원장을 갱신하려면 구글시트 다시 연결이 필요해요.'
});
const screens = ['한눈에 보기', '기존 사업 운영', '신규 소싱 검토'];

export function bindPoniqEntry(dialog, { access, returnToMap, v5 = false, verifyOwner }) {
  const body = dialog.querySelector('[data-poniq-body]');
  let unsubscribe, mapControl, snapshot, current, busy, status, tab = 0, chosen = '전체';
  const doc = dialog.ownerDocument, win = doc.defaultView;
  let timer, nextReadAt = 0;
  if (v5) dialog.setAttribute('data-poniq-v5','');
  const bridge = () => win.OfficeSheets;
  const owner = () => {
    const api = access(), auth = api?.authState?.(), provider = bridge();
    if (auth?.state !== 'signed_in' || !api.authorize?.() || !auth.uid ||
        !(typeof verifyOwner === 'function' ? verifyOwner(auth.uid) === true :
          (api.canAccess?.('mandalart')?.allowed === true ||
           (win.PAV_OWNER_VERIFIED === true && win.PAV_OWNER_VERIFY?.uid === auth.uid))) ||
        provider?.getPrincipal?.() !== auth.uid) return null;
    return auth.uid;
  };
  const items = value => Array.isArray(value) ? value.filter(x => x && typeof x === 'object') : [];
  const stages = ['제조·샘플','통관·물류','판매 준비','광고·리뷰','첫 판매'];
  function show() {
    if (!current || !dialog.open) return;
    const active = doc.activeElement;
    const key = (el) => el ? [el.tagName, el.className, el.textContent.trim()].join(' ') : '';
    const isSearch = v5 && active?.className === 'search';
    const activeSaleFilter = v5 ? active?.getAttribute?.('data-sale-filter') : null;
    const selection = isSearch ? [active.selectionStart,active.selectionEnd] : null;
    const boardScroll = v5 ? body.querySelector('.board')?.scrollLeft : undefined;
    const focusKey = body.contains(active) && /^(BUTTON|SUMMARY)$/.test(active?.tagName) ? key(active) : '';
    const historyOpen = body.querySelector('details')?.open;
    const scrollTop = dialog.scrollTop;
    draw(tab, chosen);
    if (historyOpen && body.querySelector('details')) body.querySelector('details').open = true;
    if (focusKey) [...body.querySelectorAll('button, summary')].find(el => key(el) === focusKey && !el.disabled)?.focus({preventScroll:true});
    if (boardScroll != null && body.querySelector('.board')) body.querySelector('.board').scrollLeft = boardScroll;
    if (selection) { const next=body.querySelector('.search'); next?.focus({preventScroll:true}); next?.setSelectionRange(...selection); }
    if (activeSaleFilter) [...body.querySelectorAll('[data-sale-filter]')]
      .find(el=>el.getAttribute('data-sale-filter')===activeSaleFilter)?.focus({preventScroll:true});
    dialog.scrollTop = scrollTop;
  }
  function stopTimer() {
    if (timer !== undefined) win.clearTimeout(timer);
    timer = undefined;
  }
  function poll() {
    stopTimer();
    if (!current || !dialog.open || doc.visibilityState !== 'visible' || busy || !owner()) return;
    if (bridge()?.isPoniqAuthorized?.() !== true) {
      const message = CONNECT + (snapshot ? ' 마지막 정상 데이터를 표시합니다.' : '');
      if (status !== message) { status = message; show(); }
      return;
    }
    const delay = nextReadAt - Date.now();
    if (delay > 0) timer = win.setTimeout(poll, delay);
    else void load();
  }
  async function load({ manual = false } = {}) {
    const run = current, uid = owner(), provider = bridge();
    if (!run || busy || !uid || typeof provider?.readPoniq !== 'function' ||
        (!manual && (doc.visibilityState !== 'visible' || provider.isPoniqAuthorized?.() !== true))) return;
    stopTimer();
    busy = true;
    const refreshButton = body.querySelector('.pq-refresh');
    if (refreshButton) refreshButton.disabled = true;
    if (manual || !snapshot) {
      status = manual ? '포니크 원본 갱신 중…' : '구글시트 원본 조회 중…';
      show();
    }
    try {
      if (manual && provider.isPoniqAuthorized?.() === false) {
        await provider.authorizePoniq();
        if(current===run&&owner()===uid&&provider===bridge()&&provider.isPoniqAuthorized?.()===true){
          win.OfficeSheetsConnect?.render?.();
          win.dispatchEvent(new Event('pickle:sheets-authorized'));
        }
      }
      if (current !== run || owner() !== uid || provider !== bridge()) return;
      const result = await provider.readPoniq({refresh:true, signal:run.signal});
      if (current !== run || owner() !== uid || provider !== bridge()) return;
      if (!result.stale || !snapshot) snapshot = result;
      // An explicit 403 or invalid sourcing sheet must remove old sourcing rows.
      if(result.sourcing2026?.status==='error'&&snapshot!==result){
        snapshot={...snapshot,sourcing2026:result.sourcing2026};
      }
      const sourceNote=result.sourcing2026?.status==='error'
        ? SOURCING[result.sourcing2026.error]??'신규 소싱 원장을 갱신하지 못했어요.' : '';
      status = [result.stale?'갱신 실패 · 마지막 정상 데이터를 표시합니다.':'',sourceNote].filter(Boolean).join(' ');
    } catch (err) {
      if (current !== run || owner() !== uid || provider !== bridge()) return;
      if (['access_denied','owner_required','session_changed'].includes(err?.code)) snapshot = null;
      status = (err?.code === 'consent_required' ? CONNECT : FAILURES[err?.code] ?? '구글시트 원본을 조회하지 못했습니다.') +
        (snapshot ? ' 마지막 정상 데이터를 표시합니다.' : '');
    } finally {
      if (current === run) {
        busy = false;
        nextReadAt = Date.now() + POLL_MS;
        show();
        poll();
      }
    }
  }
  function sharedAuthorized(){nextReadAt=0;poll();}
  function ownerChanged() {
    if (!current || !dialog.open) return;
    if (!owner()) { snapshot = null; stopTimer(); show(); return; }
    poll();
  }
  const session = () => {
    const api = access();
    const auth = api?.authState();
    return api?.authorize() && auth?.state === 'signed_in' ? auth.uid : null;
  };

  function resetAuthorization() { bridge()?.clearPoniq?.(); goBack(); }

  function clear() {
    stopTimer();
    nextReadAt = 0;
    current?.abort();
    current = null; busy = false; snapshot = null;
    dialog.ownerDocument.removeEventListener('pav:owner-checked', ownerChanged);
    dialog.ownerDocument.removeEventListener('pickle:auth-cleared', resetAuthorization);
    win.removeEventListener('pickle:sheets-ready',ownerChanged);
    win.removeEventListener('pickle:sheets-authorized',sharedAuthorized);
    win.removeEventListener('pickle:auth-cleared',resetAuthorization);
    doc.removeEventListener('visibilitychange',poll);
    win.removeEventListener('focus',poll);
    unsubscribe?.();
    unsubscribe = undefined;
    body.replaceChildren();
  }

  function goBack() {
    const control = mapControl;
    if (dialog.open) dialog.close();
    clear();
    returnToMap();
    requestAnimationFrame(() => requestAnimationFrame(() => control?.focus({ preventScroll: true })));
  }

  function draw(index = 0, filter = '전체') {
    tab = index; chosen = filter;
    const data = owner() ? snapshot : null;
    body.replaceChildren();
    if (v5) {
      const ownerReady = !!owner();
      renderPoniqV5(body,{data,index,filter,busy,observed:collected(data?.observedAt),
        status: ownerReady ? status : '대표 전용 · 소유자 확인이 필요합니다.',
        canRefresh: ownerReady && typeof bridge()?.readPoniq === 'function',
        refresh: () => load({manual:true}),
        change(next,filter='전체',{redraw=true}={}) {
          if(!session()) return goBack();
          if(!redraw){chosen=filter;return;}
          const same=next===tab;
          const y=dialog.scrollTop;
          draw(next,filter);
          dialog.scrollTop=same?y:0;
          if(!same) {
            const title=body.querySelector('h1');
            title?.setAttribute('tabindex','-1');
            title?.focus({preventScroll:true});
          }
        }
      });
      return;
    }
    const doc = dialog.ownerDocument;
    const nav = doc.createElement('nav');
    nav.setAttribute('aria-label', '포니크 화면');
    screens.forEach((label, i) => {
      const tab = doc.createElement('button');
      tab.type = 'button';
      tab.textContent = label;
      tab.setAttribute('aria-pressed', String(i === index));
      tab.onclick = () => {
        if (!session()) return goBack();
        draw(i);
        body.querySelectorAll('nav button')[i]?.focus();
      };
      nav.append(tab);
    });
    const make=(tag,txt,parent,cls)=>{const e=doc.createElement(tag);if(txt!=null)e.textContent=txt;if(cls)e.className=cls;parent.append(e);return e;};
    body.append(nav);
    const refresh=make('button','새로고침',body,'pq-refresh');
    refresh.type='button'; refresh.disabled=!owner() || typeof bridge()?.readPoniq !== 'function' || busy; refresh.onclick=()=>load({manual:true});
    const message=make('p',status || (data ? '구글시트 원장 · 마지막 수집: ' + collected(data.observedAt) :
      owner() || !bridge() ? '구글시트 원본 미연결' : '대표 전용 · 소유자 확인이 필요합니다.'),body);
    message.setAttribute('role','status');
    if (status && data) make('p','마지막 정상 수집: '+collected(data.observedAt),body);
    const section=(title)=>{const el=make('section','',body,'pq-card');make('h3',title,el);return el;};
    const row=(parent,label,value)=>{const el=make('div','',parent,'pq-row');make('span',label,el);make('strong',value ?? '미확인',el);};
    const launch=data?.launch, tasks=items(launch?.tasks), product=items(data?.products);
    const taskRow=(container,t)=>row(container,t.name ?? '업무명 미확인',
       [t.status||'상태 미확인',t.owner,t.due?'마감 '+t.due:'마감 미정'].filter(Boolean).join(' · '));
    if(index===0){
      const due=section('지금 할 일');
      const pending=tasks.filter(t=>!['완료','취소'].includes(t.status)).sort((a,b)=>String(a.due||'9999').localeCompare(String(b.due||'9999')));
      if(!pending.length) make('p',launch?'미완료 업무 없음':'업무 원본 미연결',due);
      pending.forEach(t=>taskRow(due,t));
      const pipeline=section('출시 진행 현황'), progress=make('div','',pipeline,'pq-progress');
      make('div',typeof launch?.progressPct==='number'?launch.progressPct+'%':'—%',progress,'pq-ring');
      const info=make('div','',progress);
      make('strong',launch?launch.done+' / '+launch.active+' 완료':'— / — 완료',info);
      make('p','취소 업무 제외',info);
      const steps=make('div','',pipeline,'pq-steps');
      const breakdown=items(launch?.byStage);
      [...new Set([...stages,...breakdown.map(t=>t.stage).filter(Boolean)])].forEach(label=>{
        const hit=breakdown.find(t=>t.stage===label);
        make('small',hit?hit.done+' / '+hit.total:launch?'기록 없음':'— / —',make('span',label,steps));
      });
      const products=section('제품별 재고');make('p','판매 가능 재고는 별도 연동 예정입니다.',products);
      make('button','기존 사업 운영 ›',products,'pq-filter').onclick=()=>draw(1);
      make('button','신규 소싱 검토 ›',section('신규 소싱 검토'),'pq-filter').onclick=()=>draw(2);
      const history=make('details','',body,'pq-card');make('summary','완료 이력',history);
      const done=tasks.filter(t=>t.status==='완료');
      done.forEach(t=>taskRow(history,t));
      if(!done.length) make('p',launch?'완료 기록 없음':'업무 원본 미연결',history);
    }else if(index===1){
      const orders=section('발주·생산');
      product.forEach(t=>row(orders,t.model ?? '모델 미확인',typeof t.orderedQty==='number'?t.orderedQty.toLocaleString('ko-KR')+'개 발주':null));
      if(!product.length) make('p',data?'모델별 발주 기록 없음':'발주 원본 미연결',orders);
      if (data?.orderTotal != null) row(orders,'원장 기준 발주 수량',data.orderTotal+'개');
      const production=tasks.filter(t=>t.stage==='제조·샘플'&&t.status!=='취소'&&t.status!=='완료');
      production.forEach(t=>taskRow(orders,t));
      const logistics=section('선적·통관·입고');
      const entries=items(data?.logistics?.recent);
      entries.slice().reverse().forEach(t=>row(logistics,t.content ?? '내용 미확인',t.finishedAt ? t.finishedAt+' 완료' : t.startedAt ? t.startedAt+' 기록 · 완료 미확인' : '일자 미확인'));
      if(!entries.length) make('p',data?'선적·통관·입고 기록 없음':'물류 원본 미연결',logistics);
      const stock=section('판매·재고');row(stock,'판매 가능 재고','별도 연동 예정');row(stock,'매출','별도 연동 예정');
    }else{
      const primary=data?.sourcing2026;
      const currentCandidates=section('2026년 소싱 대상 리스트');
      if(primary?.status!=='connected'){
        make('p',primary?.status==='error'?'별도 소싱 원장 갱신 실패 · 확인 필요':'별도 소싱 원장 미연동',currentCandidates);
      } else {
        const products=items(primary.products);
        row(currentCandidates,'제품 후보',typeof primary.count==='number'?primary.count+'건':null);
        row(currentCandidates,'샘플 후보',typeof primary.sampleCount==='number'?primary.sampleCount+'건':null);
        const won=v=>typeof v==='number'?v.toLocaleString('ko-KR')+'원':null;
        products.filter(t=>!['보류','취소','반려'].includes(t.decision) && (filter==='전체'||t.filter===filter)).forEach(t=>{
          row(currentCandidates,t.name || '제품명 미확인',t.stage || '단계 미확인');
          const detail=[t.supplyPriceKrw==null?null:'공급가 '+won(t.supplyPriceKrw),
            t.moq==null?null:'최소 수량 '+t.moq,
            t.expectedMarginPct==null?null:'예상 마진율 '+t.expectedMarginPct+'%',
            t.nextActionAt?'다음 조치일 '+t.nextActionAt:null].filter(Boolean);
          if(detail.length) make('p',detail.join(' · '),currentCandidates);
        });
        if(!products.length) make('p',primary.count===0?'등록된 제품 후보가 없습니다.':'제품 상세 기록을 확인할 수 없습니다.',currentCandidates);
        const samples=filter==='전체'||filter==='샘플 확인' ? items(primary.samples) : [];
        samples.forEach(t=>row(currentCandidates,t.name||t.productName||'샘플 후보',t.stage||t.status||null));
        const changed=collected(primary.file?.updatedAt);
        if(changed!=='미확인') make('p','원장 마지막 수정: '+changed,currentCandidates);
      }
      const candidates=section('기존 속눈썹 소싱 탭');
      const filters=make('div','',candidates,'pq-steps');
      for(const label of ['전체','검토 중','샘플 확인','도입 확정']){
        const b=make('button',label,filters,'pq-filter');b.type='button';b.setAttribute('aria-pressed',String(filter===label));
        b.onclick=()=>draw(index,label);
      }
      const source=data?.newSourcing;
      const matches=items(source?.items).filter(t=>!['보류','취소'].includes(t.status) && (filter==='전체'||t.status===filter));
      matches.forEach(t=>row(candidates,t.name ?? '제품명 미확인',t.status || '상태 미확인'));
      if(!matches.length) make('p',!source?'기존 소싱 탭 미연동':filter==='전체'&&source.count===0?
        '기존 속눈썹 소싱 탭에 등록된 후보가 없습니다.' : '이 조건으로 확인된 후보가 없습니다.',candidates);
    }
  }

  function open(initialTab = 'overview') {
    if (!session() || typeof dialog.showModal !== 'function') return false;
    if (dialog.open) return true;
    const uid = session();
    current = new AbortController();
    status = '';
    dialog.ownerDocument.addEventListener('pav:owner-checked', ownerChanged);
    dialog.ownerDocument.addEventListener('pickle:auth-cleared', resetAuthorization);
    win.addEventListener('pickle:sheets-ready',ownerChanged);
    win.addEventListener('pickle:sheets-authorized',sharedAuthorized);
    win.addEventListener('pickle:auth-cleared',resetAuthorization);
    doc.addEventListener('visibilitychange',poll);
    win.addEventListener('focus',poll);
    mapControl = dialog.ownerDocument.querySelector('[data-flat-b="poniq"]');
    dialog.showModal();
    unsubscribe = access().onAuthChange(() => {
      if (session() !== uid && dialog.open) resetAuthorization();
    });
    const selected=(v5?v5Tabs:['overview','operations','sourcing']).indexOf(initialTab);
    draw(Math.max(0,selected));
    poll();
    return true;
  }

  dialog.querySelector('[data-poniq-back]').addEventListener('click', goBack);
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); goBack(); });
  dialog.addEventListener('close', () => { if (!dialog.open) clear(); });
  return { open, close() { if (dialog.open) dialog.close(); clear(); } };
}
