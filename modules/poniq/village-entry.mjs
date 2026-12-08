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

  function drawUnavailable(index = 0) {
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
    const refresh=make('button','새로고침',body,'pq-refresh');refresh.type='button';refresh.onclick=()=>{if(session())drawUnavailable(index);else goBack();};
    const section=(title)=>{const el=make('section','',body,'pq-card');make('h3',title,el);return el;};
    const row=(parent,label,value)=>{const el=make('div','',parent,'pq-row');make('span',label,el);make('strong',value,el);};
    if(index===0){
      const tasks=section('확인할 업무');make('p','업무 원본 미연결',tasks);
      const pipeline=section('출시 파이프라인');const steps=make('div','',pipeline,'pq-steps');
      ['발주·생산','배대지·수입','3PL','상세·등록','판매·리뷰'].forEach(label=>make('span',label,steps));
      row(pipeline,'선적 상태','미확인');row(pipeline,'3PL 상태','미확인');
      const products=section('입고 예정 제품');make('p','제품별 수량·입고·판매 상태 미확인',products);
    }else if(index===1){
      const summary=section('제품 운영 현황');['판매 제품','입고 예정','판매 가능 재고','리뷰 목표'].forEach(label=>row(summary,label,'미확인'));
      ['발주·생산','선적·통관·입고','3PL 물류','상세페이지·상품 등록','판매·재고·리뷰'].forEach(label=>{const el=section(label);make('p','미확인',el);});
    }else{
      const summary=section('소싱 현황');['검토 중','샘플 확인','도입 확정'].forEach(label=>row(summary,label,'미확인'));
      const candidates=section('소싱 후보 제품');make('p','소싱 원본 미연결',candidates);
    }
    message.textContent='원본 미연결 · 실제 현황 확인 불가';
    body.append(message);
  }

  function open() {
    if (!session() || typeof dialog.showModal !== 'function') return false;
    if (dialog.open) return true;
    const uid = session();
    mapControl = dialog.ownerDocument.querySelector('[data-flat-b="poniq"]');
    dialog.showModal();
    unsubscribe = access().onAuthChange(() => {
      if (session() !== uid && dialog.open) goBack();
    });
    drawUnavailable();
    return true;
  }

  dialog.querySelector('[data-poniq-back]').addEventListener('click', goBack);
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); goBack(); });
  dialog.addEventListener('close', () => { if (!dialog.open) clear(); });
  return { open };
}
