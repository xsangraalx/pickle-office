const screens = ['한눈에 보기', '기존 사업 운영', '신규 소싱 검토'];

export function bindPoniqEntry(dialog, { access, returnToMap }) {
  const body = dialog.querySelector('[data-poniq-body]');
  let unsubscribe, mapControl;
  const session = () => {
    const api = access();
    const auth = api?.authState();
    return api?.authorize() && auth?.state === 'signed_in' ? auth.uid : null;
  };

  function clear() {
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

  function drawUnavailable(index = 0, filter = '전체') {
    body.replaceChildren();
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
        drawUnavailable(i);
        body.querySelectorAll('nav button')[i]?.focus();
      };
      nav.append(tab);
    });
    const message = doc.createElement('p');
    message.textContent = '운영 자료 미연결. 실제 업무·재고·소싱 정보는 표시되지 않습니다.';
    message.setAttribute('role', 'status');
    const make=(tag,txt,parent,cls)=>{const e=doc.createElement(tag);if(txt)e.textContent=txt;if(cls)e.className=cls;parent.append(e);return e;};
    body.append(nav);
    const refresh=make('button','새로고침',body,'pq-refresh');refresh.type='button';refresh.disabled=true;refresh.title='구글시트 연결 후 사용 가능';
    const section=(title)=>{const el=make('section','',body,'pq-card');make('h3',title,el);return el;};
    const row=(parent,label,value)=>{const el=make('div','',parent,'pq-row');make('span',label,el);make('strong',value,el);};
    if(index===0){
      const tasks=section('지금 할 일');make('p','업무 원본 미연결',tasks);
      const pipeline=section('출시 진행 현황');const progress=make('div','',pipeline,'pq-progress');make('div','—%',progress,'pq-ring');const info=make('div','',progress);make('strong','— / — 완료',info);make('p','현재 단계 미확인',info);make('p','완료 확인된 업무만 집계',info);
      const steps=make('div','',pipeline,'pq-steps');['제조·샘플','통관·물류','판매 준비','광고·리뷰','첫 판매'].forEach(label=>{const step=make('span',label,steps);make('small','— / —',step);});
      const products=section('제품별 재고');const detail=make('button','상세 보기 ›',products,'pq-filter');detail.onclick=()=>drawUnavailable(1);row(products,'제품군 / 입고 예정 / 판매 가능','미확인');make('p','입고 예정은 판매 가능 재고에 포함하지 않습니다.',products);
      const sourcing=section('신규 소싱 검토');const candidate=make('button','후보 보기 ›',sourcing,'pq-filter');candidate.onclick=()=>drawUnavailable(2);
      const history=make('details','',body,'pq-card');make('summary','완료 이력 · 건물 정보',history);make('p','구글시트 미연결',history);
    }else if(index===1){
      const summary=section('제품 운영 현황');['판매 제품','입고 예정','판매 가능 재고','리뷰 목표'].forEach(label=>row(summary,label,'미확인'));
      Object.entries({'발주·생산':['제품별 발주 수량','생산 상태','잔금 일정'],'선적·통관·입고':['출고일','입항일','통관 상태','입고 예정일'],'3PL 물류':['계약 상태','입고 수량','출고 가능 여부'],'상세페이지·상품 등록':['디자인 진행 상태','스마트스토어 등록'],'판매·재고·리뷰':['판매량','가용 재고','리뷰 달성률']}).forEach(([label,fields])=>{const el=section(label);fields.forEach(f=>row(el,f,'미확인'));});
    }else{
      const summary=section('소싱 현황');['검토 중','샘플 확인','도입 확정'].forEach(label=>row(summary,label,'미확인'));
      const candidates=section('소싱 후보 제품');const filters=make('div','',candidates,'pq-steps');['전체','검토 중','샘플 확인','도입 확정'].forEach(label=>{const b=make('button',label,filters,'pq-filter');b.type='button';b.setAttribute('aria-pressed',String(filter===label));b.onclick=()=>session()?drawUnavailable(index,label):goBack();});make('p','구글시트 연결 후 제품별 카드 표시',candidates);['공급업체','제품 단가','최소 발주 수량','예상 판매가','예상 마진율','샘플 진행 상태','다음 할 일'].forEach(f=>row(candidates,f,'미확인'));const actions=make('div','',candidates,'pq-steps');['견적서','제품 자료','원본 시트'].forEach(label=>{const b=make('button',label,actions,'pq-filter');b.disabled=true;});
    }
    message.textContent='구글시트 미연결 · 실제 현황 확인 불가';
    body.append(message);
  }

  function open(initialTab = 'overview') {
    if (!session() || typeof dialog.showModal !== 'function') return false;
    if (dialog.open) return true;
    const uid = session();
    mapControl = dialog.ownerDocument.querySelector('[data-flat-b="poniq"]');
    dialog.showModal();
    unsubscribe = access().onAuthChange(() => {
      if (session() !== uid && dialog.open) goBack();
    });
    const selected=['overview','operations','sourcing'].indexOf(initialTab);
    drawUnavailable(Math.max(0,selected));
    return true;
  }

  dialog.querySelector('[data-poniq-back]').addEventListener('click', goBack);
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); goBack(); });
  dialog.addEventListener('close', () => { if (!dialog.open) clear(); });
  return { open };
}
