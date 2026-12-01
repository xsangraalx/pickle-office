/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 잠금 화면(DOM)
 *
 * 운영 화면(AI Village)은 **로그인 전에는 들어갈 수 없어야** 합니다. 이 모듈은 그 입구를 그립니다.
 *  - 화면 전체를 덮는 잠금 패널 + Google 로그인 버튼 + 상태 문구
 *  - `pending`·`signed_out`·`denied`·`expired`·`error` 마다 문구/버튼이 다름
 *  - 통과하면 잠금 패널을 제거
 *
 * 값은 절대 넣지 않습니다(제목·안내·상태 코드만). DOM 은 주입받아 테스트에서 가짜로 대체합니다.
 */

import { GATE_TEXT } from './config.mjs';
import { ACCESS_STATE } from './policy.mjs';

const GATE_ID = 'village-access-gate';
const DISMISSED = 'village-access-gate-dismissed';

function setStyles(element, styles) {
  if (!element || !element.style) return;
  for (const [property, value] of Object.entries(styles)) {
    try {
      if (typeof element.style.setProperty === 'function') element.style.setProperty(property, value);
      else element.style[property] = value;
    } catch { /* 무시 */ }
  }
}

function el(document, tag, styles = null) {
  const node = document.createElement(tag);
  if (styles) setStyles(node, styles);
  return node;
}

const STYLE = Object.freeze({
  overlay: {
    position: 'fixed', inset: '0', 'z-index': '2147483000',
    display: 'flex', 'align-items': 'center', 'justify-content': 'center',
    background: '#FBF7EF', color: '#2B2A26', padding: '24px',
    'font-family': '"Pretendard","Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif'
  },
  card: {
    width: '100%', 'max-width': '420px', background: '#FFFFFF',
    border: '1px solid #E7E0D2', 'border-radius': '18px', padding: '26px 22px',
    'box-shadow': '0 18px 48px rgba(43,42,38,0.12)', 'text-align': 'center'
  },
  badge: {
    display: 'inline-block', 'font-size': '11px', 'font-weight': '700',
    color: '#8A5A12', background: '#FFF7E8', border: '1px solid #E7CFA0',
    'border-radius': '999px', padding: '3px 10px', 'margin-bottom': '14px'
  },
  title: { 'font-size': '17px', 'font-weight': '800', 'line-height': '1.45', margin: '0 0 10px' },
  description: { 'font-size': '12.5px', 'line-height': '1.65', color: '#6B6658', margin: '0 0 14px' },
  note: { 'font-size': '12px', 'line-height': '1.55', color: '#8A5A12', 'min-height': '18px', margin: '0 0 14px' },
  button: {
    width: '100%', padding: '12px 16px', 'border-radius': '12px', border: '0',
    background: '#2B2A26', color: '#FFFFFF', 'font-size': '13.5px', 'font-weight': '700', cursor: 'pointer'
  },
  secondary: { 'font-size': '11px', color: '#9A9486', 'margin-top': '14px', 'line-height': '1.5' }
});

const MESSAGE = Object.freeze({
  signed_out: GATE_TEXT.signedOut,
  pending: GATE_TEXT.checking,
  denied: GATE_TEXT.denied,
  expired: GATE_TEXT.expired,
  error: GATE_TEXT.error
});

export function createDomGate({ document = globalThis.document, text = GATE_TEXT, onSignIn = null } = {}) {
  let root = null;
  let note = null;
  let button = null;
  let titleNode = null;
  let state = 'signed_out';

  function build() {
    if (!document || typeof document.createElement !== 'function' || !document.body) return false;
    if (root) return true;

    root = el(document, 'div', STYLE.overlay);
    root.id = GATE_ID;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', text.title);

    const card = el(document, 'div', STYLE.card);
    const badge = el(document, 'span', STYLE.badge);
    badge.textContent = '승인된 계정 전용';
    titleNode = el(document, 'h1', STYLE.title);
    titleNode.textContent = text.title;
    const description = el(document, 'p', STYLE.description);
    description.textContent = text.description;
    note = el(document, 'p', STYLE.note);
    note.setAttribute('role', 'status');
    button = el(document, 'button', STYLE.button);
    button.setAttribute('type', 'button');
    button.textContent = text.signIn;
    button.addEventListener('click', async () => {
      if (typeof onSignIn !== 'function') return;
      button.setAttribute('disabled', 'disabled');
      try { await onSignIn(); } catch { /* 상태가 곧 다시 그려진다 */ }
      button.removeAttribute?.('disabled');
    });
    const secondary = el(document, 'p', STYLE.secondary);
    secondary.textContent = '사무실 대시보드(index.html)에서 로그인했다면 이 화면도 자동으로 열립니다.';

    card.appendChild(badge);
    card.appendChild(titleNode);
    card.appendChild(description);
    card.appendChild(note);
    card.appendChild(button);
    card.appendChild(secondary);
    root.appendChild(card);
    document.body.appendChild(root);
    return true;
  }

  function paint(nextState, code) {
    state = nextState;
    if (!root) return;
    const message = MESSAGE[nextState] || text.signedOut;
    if (note) note.textContent = code ? `${message} (${code})` : message;
    if (button) {
      const showButton = nextState !== ACCESS_STATE.PENDING;
      button.hidden = !showButton;
      button.textContent = nextState === ACCESS_STATE.EXPIRED || nextState === ACCESS_STATE.ERROR ? '다시 로그인' : text.signIn;
    }
    if (document && document.documentElement && typeof document.documentElement.setAttribute === 'function') {
      document.documentElement.setAttribute('data-village-access', nextState);
    }
  }

  return Object.freeze({
    get id() { return GATE_ID; },
    get mounted() { return root !== null; },
    get state() { return state; },
    /** 잠금 패널을 붙입니다(이미 있으면 그대로). 실패하면 false — 호출자는 잠금 유지로 해석해야 합니다. */
    show(nextState = 'signed_out', code = null) {
      if (!build()) return false;
      root.hidden = false;
      paint(nextState, code);
      return true;
    },
    /** 통과 시 잠금 패널을 제거합니다. */
    hide() {
      if (!root) return;
      root.hidden = true;
      try {
        if (typeof root.remove === 'function') root.remove();
        else if (root.parentNode && typeof root.parentNode.removeChild === 'function') root.parentNode.removeChild(root);
      } catch { /* 무시 */ }
      root = null;
      note = null;
      button = null;
      titleNode = null;
      if (document && document.documentElement && typeof document.documentElement.setAttribute === 'function') {
        document.documentElement.setAttribute('data-village-access', 'allowed');
      }
    },
    /** 상태에 맞춰 문구만 갱신(잠금 유지). */
    update(nextState, code = null) {
      if (!root) return this.show(nextState, code);
      paint(nextState, code);
      return true;
    },
    destroy() {
      this.hide();
    },
    /** 테스트·진단용 */
    _nodes() {
      return Object.freeze({ root, note, button, titleNode, dismissedKey: DISMISSED });
    }
  });
}
