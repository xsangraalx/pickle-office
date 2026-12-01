/**
 * MASTER-INTEGRATION | 로그아웃·인증 만료 시 비공개 화면·메모리 제거 검증
 *
 * 실제 인증을 켜지 않는다. 게이트가 세션을 만들지 않고, 주어진 세션·만료 신호에 대해
 * 비공개 값이 남지 않는지만 확인한다.
 */
import assert from 'node:assert/strict';
import {
  AUTH_STATE,
  AUTH_CLEAR_REASON,
  createAuthLifecycleGate
} from '../../integration/session/auth-lifecycle.mjs';

const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
let clockValue = NOW;
const clock = () => clockValue;

const queued = [];

queued.push(['default state is signed_out with no private values', () => {
  const gate = createAuthLifecycleGate({ clock });
  const state = gate.state();
  assert.equal(state.state, AUTH_STATE.SIGNED_OUT);
  assert.equal(state.signedIn, false);
  assert.equal(state.hasPrivate, false);
  assert.equal(gate.getPrivate('mandalart'), null);
}]);

queued.push(['private values are rejected while signed out', () => {
  const gate = createAuthLifecycleGate({ clock });
  assert.throws(() => gate.setPrivate('briefing', { private: true }), /AUTH_REQUIRED/);
  assert.equal(gate.getPrivate('briefing'), null);
}]);

queued.push(['signed-in session keeps private values in memory only', () => {
  const gate = createAuthLifecycleGate({ clock });
  gate.setSession({ uid: 'uid-demo-1', expiresAt: NOW + 60_000 });
  gate.setPrivate('briefing', { private: true });
  assert.equal(gate.state().signedIn, true);
  assert.equal(gate.getPrivate('briefing').private, true);
  assert.deepEqual(gate.state().privateKeys, ['briefing']);
}]);

queued.push(['sign out clears private memory and notifies listeners', () => {
  const cleared = [];
  const gate = createAuthLifecycleGate({ clock, onClear: info => cleared.push(info) });
  const seen = [];
  gate.subscribe(view => seen.push(view.state));

  gate.setSession({ uid: 'uid-demo-1' });
  gate.setPrivate('mandalart', { goals: 64 });
  const after = gate.signOut();

  assert.equal(after.state, AUTH_STATE.SIGNED_OUT);
  assert.equal(after.signedIn, false);
  assert.equal(after.hasPrivate, false);
  assert.deepEqual(after.privateKeys, []);
  assert.equal(gate.getPrivate('mandalart'), null);
  assert.equal(cleared.length, 1);
  assert.equal(cleared[0].clearedKeys, 1);
  assert.deepEqual(seen, [AUTH_STATE.SIGNED_IN, AUTH_STATE.SIGNED_OUT]);
}]);

queued.push(['expiry clears uid, expiry and private values', () => {
  const gate = createAuthLifecycleGate({ clock });
  gate.setSession({ uid: 'uid-demo-1', expiresAt: NOW + 1_000 });
  gate.setPrivate('revenue', { month: '2026-12' });
  clockValue = NOW + 5_000;

  const after = gate.checkExpiry();
  assert.equal(after.state, AUTH_STATE.EXPIRED);
  assert.equal(after.reason, AUTH_CLEAR_REASON.TOKEN_EXPIRED);
  assert.equal(after.uid, null);
  assert.equal(after.expiresAt, null);
  assert.equal(after.hasPrivate, false);
  assert.equal(gate.getPrivate('revenue'), null);
}]);

queued.push(['expired session cannot be set back without a new session', () => {
  const gate = createAuthLifecycleGate({ clock });
  gate.setSession({ uid: 'uid-demo-1', expiresAt: NOW - 1_000 });
  assert.equal(gate.state().state, AUTH_STATE.EXPIRED);
  assert.throws(() => gate.setPrivate('x', 1), /AUTH_REQUIRED/);

  gate.setSession({ uid: 'uid-demo-2', expiresAt: NOW + 60_000 });
  assert.equal(gate.state().state, AUTH_STATE.SIGNED_IN);
  assert.equal(gate.state().uid, 'uid-demo-2');
}]);

queued.push(['invalid session is rejected without changing state', () => {
  const gate = createAuthLifecycleGate({ clock });
  assert.throws(() => gate.setSession({ uid: '' }), /INVALID_SESSION/);
  assert.throws(() => gate.setSession({}), /INVALID_SESSION/);
  assert.equal(gate.state().state, AUTH_STATE.SIGNED_OUT);
}]);

queued.push(['explicit expire carries the reason and clears memory', () => {
  const gate = createAuthLifecycleGate({ clock });
  gate.setSession({ uid: 'uid-demo-1' });
  gate.setPrivate('officeBriefing', { items: 3 });
  const after = gate.expire(AUTH_CLEAR_REASON.SESSION_REVOKED);
  assert.equal(after.state, AUTH_STATE.EXPIRED);
  assert.equal(after.reason, AUTH_CLEAR_REASON.SESSION_REVOKED);
  assert.equal(after.hasPrivate, false);
  assert.equal(gate.getPrivate('officeBriefing'), null);
}]);

let count = 0;
for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`AUTH-LIFECYCLE: ALL ${count} TEST GROUPS PASSED`);
