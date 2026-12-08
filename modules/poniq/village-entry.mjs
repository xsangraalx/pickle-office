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
    body.append(nav, message);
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
