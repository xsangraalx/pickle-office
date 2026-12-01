/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 로그아웃·만료·계정 전환 시 비공개 상태 제거
 *
 * 지워야 하는 것: 메모리 값, 등록된 정리(열린 창·브리지 dispose), 저장소의 우리 키, DOM 의 [data-private],
 * 그리고 `pickle:auth-cleared` 이벤트. 남기면 안 되는 것: 이메일·토큰·UID 원문(로그·반환값 포함).
 */
import assert from 'node:assert/strict';

import { clearPrivateState, createPrivateRegistry } from '../../integration/access-control/clear-private.mjs';
import { AUTH_CLEARED_EVENT, STORAGE_NAMESPACE } from '../../integration/access-control/config.mjs';
import { createFakeDocument, createFakeEvent, createFakeStorage } from './fake-dom.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('CP-01 메모리 값과 정리 함수를 모두 지운다', () => {
  const registry = createPrivateRegistry();
  let disposed = 0;
  registry.set('mandalart', { goals: 64 });
  registry.set('revenue', { month: 1200000 });
  registry.onClear(() => { disposed += 1; });

  assert.equal(registry.size, 2);
  const report = clearPrivateState({ registry, reason: 'signed_out' });
  assert.equal(report.clearedKeys, 2);
  assert.deepEqual([...report.clearedKeyNames].sort(), ['mandalart', 'revenue']);
  assert.equal(report.ranCleanups, 1);
  assert.equal(disposed, 1, '브리지 dispose·모달 닫기가 실행되어야 합니다');
  assert.equal(registry.get('mandalart'), null, '지운 값은 되살아나지 않습니다');
  assert.equal(registry.size, 0);
});

test('CP-02 정리 함수는 한 번만 실행되고 등록도 해제된다', () => {
  const registry = createPrivateRegistry();
  let disposed = 0;
  registry.onClear(() => { disposed += 1; });
  clearPrivateState({ registry, reason: 'token_expired' });
  clearPrivateState({ registry, reason: 'manual' });
  assert.equal(disposed, 1);
});

test('CP-03 저장소에서는 우리 이름 공간만 지운다', () => {
  const storage = createFakeStorage({
    [`${STORAGE_NAMESPACE}private.mandalart`]: '{"goals":64}',
    [`${STORAGE_NAMESPACE}access`]: 'signed_in',
    'pav.prefs': '{"labels":true}',
    'unrelated': 'keep'
  });
  const localStorage = createFakeStorage({ [`${STORAGE_NAMESPACE}cache`]: 'x', 'pav.ws': '{}' });
  const report = clearPrivateState({ storage, localStorage, reason: 'signed_out' });
  assert.deepEqual([...report.clearedStorageKeys].sort(), [
    `${STORAGE_NAMESPACE}access`,
    `${STORAGE_NAMESPACE}cache`,
    `${STORAGE_NAMESPACE}private.mandalart`
  ]);
  assert.deepEqual(storage.dump(), { 'pav.prefs': '{"labels":true}', unrelated: 'keep' });
  assert.deepEqual(localStorage.dump(), { 'pav.ws': '{}' });
});

test('CP-04 DOM 의 [data-private] 노드를 제거한다', () => {
  const document = createFakeDocument();
  const privateA = document.createElement('div');
  privateA.setAttribute('data-private', 'true');
  privateA.textContent = '만다라트 실제 목표';
  const privateB = document.createElement('section');
  privateB.setAttribute('data-private', '');
  const keep = document.createElement('div');
  keep.setAttribute('data-public', 'true');
  document.body.appendChild(privateA);
  document.body.appendChild(privateB);
  document.body.appendChild(keep);

  const report = clearPrivateState({ document, reason: 'signed_out', createEvent: createFakeEvent() });
  assert.equal(report.removedNodes, 2);
  assert.equal(document.querySelectorAll('[data-private]').length, 0);
  assert.equal(document.body.children.includes(keep), true, '공개 노드는 남습니다');
});

test('CP-05 pickle:auth-cleared 이벤트를 보낸다(이유 포함)', () => {
  const document = createFakeDocument();
  const report = clearPrivateState({ document, reason: 'token_expired', createEvent: createFakeEvent() });
  assert.equal(report.dispatched, true);
  assert.equal(document.events.length, 1);
  assert.equal(document.events[0].type, AUTH_CLEARED_EVENT);
  assert.equal(document.events[0].detail.reason, 'token_expired');
});

test('CP-06 반환값·키 이름에 값이 담기지 않는다', () => {
  const registry = createPrivateRegistry();
  registry.set('mandalart', { owner: 'someone@example.test', token: 'eyJhbGciOiJSUzI1NiJ9.payload.signature' });
  const report = clearPrivateState({ registry, reason: 'signed_out' });
  const serialized = JSON.stringify(report);
  assert.equal(/@/.test(serialized), false, '이메일이 로그·반환값에 남으면 안 됩니다');
  assert.equal(/eyJ/.test(serialized), false, '토큰이 남으면 안 됩니다');
  assert.deepEqual([...report.clearedKeyNames], ['mandalart']);
});

test('CP-07 두 번 불러도 안전하고 두 번째는 지울 것이 없다', () => {
  const registry = createPrivateRegistry();
  registry.set('revenue', 1);
  const first = clearPrivateState({ registry, reason: 'signed_out' });
  const second = clearPrivateState({ registry, reason: 'signed_out' });
  assert.equal(first.clearedKeys, 1);
  assert.equal(second.clearedKeys, 0);
  assert.equal(second.ranCleanups, 0);
});

test('CP-08 저장소·DOM 이 없어도(사생활 보호 모드) 게이트를 멈추지 않는다', () => {
  const registry = createPrivateRegistry();
  registry.set('x', 1);
  const report = clearPrivateState({ registry, reason: 'manual' });
  assert.equal(report.ok, true);
  assert.equal(report.clearedKeys, 1);
  assert.equal(report.dispatched, false);
});

test('CP-09 정리 함수가 던져도 나머지를 계속 지운다', () => {
  const registry = createPrivateRegistry();
  let second = 0;
  registry.onClear(() => { throw new Error('dispose failed'); });
  registry.onClear(() => { second += 1; });
  const report = clearPrivateState({ registry, reason: 'manual' });
  assert.equal(second, 1);
  assert.equal(report.ok, true);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`VILLAGE-ACCESS-CLEAR: ALL ${count} TEST GROUPS PASSED`);
