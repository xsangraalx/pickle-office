/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 잠금 화면
 *
 * 로그인 전에는 화면 전체를 덮는 잠금 패널이 있어야 하고, 상태마다 문구/버튼이 달라야 합니다.
 * 패널을 못 그리는 환경에서는 `false` 를 돌려주어 호출자가 잠금 유지를 판단하게 합니다.
 */
import assert from 'node:assert/strict';

import { createDomGate } from '../../integration/access-control/dom-gate.mjs';
import { GATE_TEXT } from '../../integration/access-control/config.mjs';
import { createFakeDocument } from './fake-dom.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const findText = (node) => {
  const parts = [];
  const walk = (current) => {
    if (!current) return;
    if (typeof current.textContent === 'string' && current.textContent) parts.push(current.textContent);
    for (const child of current.children || []) walk(child);
  };
  walk(node);
  return parts.join(' | ');
};

test('DG-01 로그인 전 잠금 패널을 화면 전체에 붙인다', () => {
  const document = createFakeDocument();
  const gate = createDomGate({ document });
  assert.equal(gate.show('signed_out'), true);
  const root = document.getElementById('village-access-gate');
  assert.ok(root, '잠금 패널이 body 에 붙어야 합니다');
  assert.equal(document.body.children.includes(root), true);
  assert.equal(root.getAttribute('role'), 'dialog');
  assert.equal(root.style.position, 'fixed');
  assert.equal(root.style['z-index'], '2147483000');
  assert.match(findText(root), /승인된 Google 계정만/);
  assert.match(findText(root), /Google 계정으로 로그인/);
});

test('DG-02 확인 중에는 로그인 버튼을 숨기고 안내만 보여 준다', () => {
  const document = createFakeDocument();
  const gate = createDomGate({ document });
  gate.show('pending');
  const { button, note } = gate._nodes();
  assert.equal(button.hidden, true);
  assert.equal(note.textContent, GATE_TEXT.checking);
});

test('DG-03 거부·만료·오류 문구가 서로 다르고 버튼이 다시 뜬다', () => {
  const document = createFakeDocument();
  const gate = createDomGate({ document });
  gate.show('denied', 'EMAIL_NOT_ALLOWED');
  let nodes = gate._nodes();
  assert.match(nodes.note.textContent, /접근할 수 없습니다/);
  assert.match(nodes.note.textContent, /EMAIL_NOT_ALLOWED/);
  assert.equal(nodes.button.hidden, false);

  gate.update('expired', 'TOKEN_EXPIRED');
  nodes = gate._nodes();
  assert.match(nodes.note.textContent, /만료/);
  assert.equal(nodes.button.textContent, '다시 로그인');

  gate.update('error', 'TOKEN_TIMEOUT');
  nodes = gate._nodes();
  assert.match(nodes.note.textContent, /잠금을 유지/);
  assert.equal(nodes.button.textContent, '다시 로그인');
});

test('DG-04 로그인 버튼을 누르면 주입한 로그인 함수가 불린다', async () => {
  const document = createFakeDocument();
  let called = 0;
  const gate = createDomGate({ document, onSignIn: async () => { called += 1; } });
  gate.show('signed_out');
  const { button } = gate._nodes();
  await button.dispatch('click');
  assert.equal(called, 1);
});

test('DG-05 통과하면 패널이 사라지고 허용 표시가 남는다', () => {
  const document = createFakeDocument();
  const gate = createDomGate({ document });
  gate.show('signed_out');
  gate.hide();
  assert.equal(document.getElementById('village-access-gate'), null);
  assert.equal(document.documentElement.getAttribute('data-village-access'), 'allowed');
});

test('DG-06 상태 속성으로도 잠금을 알 수 있다(운영 점검용)', () => {
  const document = createFakeDocument();
  const gate = createDomGate({ document });
  gate.show('denied');
  assert.equal(document.documentElement.getAttribute('data-village-access'), 'denied');
});

test('DG-07 DOM 이 없으면 false 를 돌려준다(호출자가 잠금 유지 판단)', () => {
  const gate = createDomGate({ document: null });
  assert.equal(gate.show('signed_out'), false);
  assert.equal(gate.mounted, false);
});

test('DG-08 잠금 문구에 이메일·토큰·UID 를 넣지 않는다', () => {
  const serialized = JSON.stringify(GATE_TEXT);
  assert.equal(/@/.test(serialized), false);
  assert.equal(/eyJ/.test(serialized), false);
  const document = createFakeDocument();
  const gate = createDomGate({ document });
  gate.show('denied', 'EMAIL_NOT_ALLOWED');
  const text = findText(document.getElementById('village-access-gate'));
  assert.equal(/@/.test(text), false);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`VILLAGE-ACCESS-DOM: ALL ${count} TEST GROUPS PASSED`);
