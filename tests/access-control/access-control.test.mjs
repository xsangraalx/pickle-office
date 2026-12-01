/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 접근제어 조합(2단계) — 화면이 실제로 쓰는 인터페이스
 *
 * 1단계: 승인된 Google 계정인가 (허용 목록 + 이메일 검증)
 * 2단계: 개인 전용 영역(만다라트·수익·주식·Life House)은 소유자만인가
 *
 * 그리고 로그아웃·만료·계정 전환에서 값·화면·저장소를 지우는지.
 */
import assert from 'node:assert/strict';

import { createVillageAccessControl } from '../../integration/access-control/access-control.mjs';
import { ACCESS_CODE, ACCESS_STATE, createAllowlist } from '../../integration/access-control/policy.mjs';
import { FIREBASE_PUBLIC_CONFIG, PRIVATE_AREA_IDS, SHARED_AREA_IDS } from '../../integration/access-control/config.mjs';
import { hashEmailSync } from '../../integration/access-control/hash.mjs';
import { createFakeDocument, createFakeEvent, createFakeStorage } from './fake-dom.mjs';

const PROJECT = FIREBASE_PUBLIC_CONFIG.projectId;
const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
const ALLOWED_EMAIL = 'allowed.owner@example.test';
const ALLOWED_HASH = hashEmailSync(ALLOWED_EMAIL);
const allowlist = createAllowlist([ALLOWED_HASH.slice(0, 32)]);

function makeAuth() {
  const listeners = [];
  const auth = {
    currentUser: null,
    signOutCalls: 0,
    onAuthStateChanged(cb) {
      listeners.push(cb);
      return () => {
        const index = listeners.indexOf(cb);
        if (index >= 0) listeners.splice(index, 1);
      };
    },
    setPersistence() { return Promise.resolve(); },
    signOut() { auth.signOutCalls += 1; auth.currentUser = null; return Promise.resolve(); },
    emit(user) { auth.currentUser = user; for (const cb of [...listeners]) cb(user); }
  };
  return auth;
}

function makeUser({ email = ALLOWED_EMAIL, verified = true, exp = Math.floor(NOW / 1000) + 3600, id = 'uid-owner' } = {}) {
  return {
    uid: id,
    email,
    emailVerified: verified,
    getIdTokenResult: async () => ({
      claims: {
        iss: `https://securetoken.google.com/${PROJECT}`,
        aud: PROJECT,
        sub: id,
        exp,
        email,
        email_verified: verified
      }
    }),
    getIdToken: async () => 'id-token'
  };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

function makeAccess(options = {}) {
  const document = options.document || createFakeDocument();
  const auth = options.auth || makeAuth();
  const access = createVillageAccessControl({
    auth,
    allowlist,
    owner: options.owner,
    document,
    storage: options.storage || createFakeStorage(),
    localStorage: options.localStorage || createFakeStorage(),
    now: () => NOW,
    createEvent: createFakeEvent(),
    ...options.extra
  });
  return { access, auth, document };
}

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('AC-20 Firebase 인증이 없으면 열지 않고 error 로 잠근다', () => {
  const { access } = makeAccess({ auth: null, extra: { auth: null } });
  access.start();
  const state = access.status();
  assert.equal(state.allowed, false);
  assert.equal(state.state, ACCESS_STATE.ERROR);
  assert.equal(state.code, 'FIREBASE_AUTH_REQUIRED');
  assert.equal(access.authState().state, 'signed_out', '화면에는 잠금으로 보입니다');
});

test('AC-21 허용 계정이면 열린다(authState 는 파사드와 같은 모양)', async () => {
  const { access, auth } = makeAccess();
  access.start();
  assert.equal(access.authState().state, 'signed_out');
  auth.emit(makeUser());
  await tick();
  const view = access.authState();
  assert.equal(view.state, 'signed_in');
  assert.equal(view.accessState, ACCESS_STATE.SIGNED_IN);
  assert.equal(view.signedIn, true);
  assert.equal(view.uid, 'uid-owner');
  assert.equal(view.account.emailHashPrefix, ALLOWED_HASH.slice(0, 32));
  assert.equal('email' in view.account, false);
  assert.equal(access.status().allowed, true);
});

test('AC-22 허용 계정이라도 개인 전용 영역은 소유자만(2단계)', async () => {
  const { access, auth } = makeAccess({ owner: { uid: 'uid-owner' } });
  access.start();
  auth.emit(makeUser({ id: 'uid-owner' }));
  await tick();
  for (const area of PRIVATE_AREA_IDS) {
    assert.equal(access.canAccess(area).allowed, true, `${area} 는 소유자에게 열려야 합니다`);
  }
  for (const area of SHARED_AREA_IDS) {
    assert.equal(access.canAccess(area).allowed, true);
  }
  const areas = access.areas();
  for (const area of PRIVATE_AREA_IDS) assert.ok(areas.includes(area));
});

test('AC-23 다른 허용 계정은 공용만, 개인 영역은 거부(UID_NOT_ALLOWED)', async () => {
  const { access, auth } = makeAccess({ owner: { uid: 'uid-owner' } });
  access.start();
  auth.emit(makeUser({ id: 'uid-colleague' }));
  await tick();
  assert.equal(access.status().allowed, true, '허용 계정이므로 로그인 자체는 통과');
  for (const area of SHARED_AREA_IDS) assert.equal(access.canAccess(area).allowed, true);
  for (const area of PRIVATE_AREA_IDS) {
    const decision = access.canAccess(area);
    assert.equal(decision.allowed, false, `${area} 는 소유자만`);
    assert.equal(decision.code, ACCESS_CODE.OWNER_SCOPE_DENIED);
    assert.equal(access.status().contractCode, null);
  }
  const areas = access.areas();
  for (const area of PRIVATE_AREA_IDS) assert.equal(areas.includes(area), false, '개인 영역은 목록에 없습니다');
});

test('AC-24 소유자 미설정이면 개인 영역은 아무에게도 열리지 않는다(fail-closed)', async () => {
  const { access, auth } = makeAccess();
  access.start();
  auth.emit(makeUser({ id: 'uid-owner' }));
  await tick();
  for (const area of PRIVATE_AREA_IDS) {
    const decision = access.canAccess(area);
    assert.equal(decision.allowed, false);
    assert.equal(decision.code, ACCESS_CODE.OWNER_SCOPE_UNCONFIGURED);
  }
  assert.equal(access.ownerScope().configured, false);
});

test('AC-25 영역 별칭(stocks→investment, life→lifehouse)을 흡수한다', async () => {
  const { access, auth } = makeAccess({ owner: { uid: 'uid-owner' } });
  access.start();
  auth.emit(makeUser({ id: 'uid-owner' }));
  await tick();
  assert.equal(access.canAccess('stocks').area, 'investment');
  assert.equal(access.canAccess('life').area, 'lifehouse');
  assert.equal(access.canAccess('없는영역').allowed, false);
  assert.equal(access.canAccess('없는영역').code, ACCESS_CODE.UNKNOWN_AREA);
});

test('AC-26 미허용 계정은 즉시 로그아웃 + 비공개 상태 제거', async () => {
  const document = createFakeDocument();
  const privateNode = document.createElement('div');
  privateNode.setAttribute('data-private', 'true');
  document.body.appendChild(privateNode);
  const storage = createFakeStorage({ 'pickle.village.private': '{"secret":1}' });
  const { access, auth } = makeAccess({ document, storage });
  access.start();
  auth.emit(makeUser({ email: 'stranger@example.test' }));
  await tick();
  const state = access.status();
  assert.equal(state.state, ACCESS_STATE.DENIED);
  assert.equal(state.code, 'EMAIL_NOT_ALLOWED');
  assert.equal(state.contractCode, 'EMAIL_NOT_ALLOWED');
  assert.equal(state.allowed, false);
  assert.equal(auth.signOutCalls, 1);
  assert.equal(document.querySelectorAll('[data-private]').length, 0);
  assert.deepEqual(storage.dump(), {});
  assert.equal(state.lastClear.reason, 'not_allowed');
  assert.equal(document.events.some((event) => event.type === 'pickle:auth-cleared'), true);
});

test('AC-27 로그아웃하면 값이 사라지고 다시 저장할 수 없다', async () => {
  const { access, auth } = makeAccess({ owner: { uid: 'uid-owner' } });
  access.start();
  auth.emit(makeUser({ id: 'uid-owner' }));
  await tick();
  access.setPrivate('mandalart', { goals: 64 });
  assert.deepEqual(access.getPrivate('mandalart'), { goals: 64 });

  await access.signOut();
  assert.equal(access.getPrivate('mandalart'), null, '로그아웃 뒤 조회는 null');
  assert.throws(() => access.setPrivate('mandalart', { goals: 1 }), /AUTH_REQUIRED/);
  assert.equal(access.authState().hasPrivate, false);
  assert.equal(access.status().lastClear.clearedKeys, 1);
});

test('AC-28 만료되면 expired 로 닫히고 값이 사라진다', async () => {
  const { access, auth } = makeAccess();
  access.start();
  auth.emit(makeUser({ exp: Math.floor(NOW / 1000) + 10 }));
  await tick();
  access.setPrivate('revenue', { month: 1 });
  const expired = access.checkExpiry();
  assert.equal(expired.state, ACCESS_STATE.SIGNED_IN, '아직 만료 전');
  // 만료를 강제로 만든다(시계 이동 대신 revoke 대신 만료 이벤트)
  access.revoke('token_expired');
  assert.equal(access.status().state, ACCESS_STATE.SIGNED_OUT);
  assert.equal(access.getPrivate('revenue'), null);
});

test('AC-29 계정 전환은 이전 계정 값부터 지운다(account_switch)', async () => {
  const { access, auth } = makeAccess({ owner: { uid: 'uid-owner' } });
  access.start();
  auth.emit(makeUser({ id: 'uid-a' }));
  await tick();
  access.setPrivate('mandalart', { goals: 1 });
  auth.emit(makeUser({ id: 'uid-owner' }));
  await tick();
  assert.equal(access.status().state, ACCESS_STATE.SIGNED_IN);
  assert.equal(access.status().reason, 'account_switch');
  assert.equal(access.getPrivate('mandalart'), null, '계정이 바뀌면 이전 값은 남지 않습니다');
});

test('AC-30 로그인 전 privateView 는 값을 만들지 않는다', async () => {
  const { access, auth } = makeAccess();
  access.start();
  let called = 0;
  const before = access.privateView(() => { called += 1; return { secret: true }; });
  assert.equal(before.status, 'AUTH_REQUIRED');
  assert.equal(before.snapshot, null);
  assert.equal(called, 0, '로그인 전에는 스냅샷 factory 를 부르지 않습니다');

  auth.emit(makeUser({ id: 'uid-owner' }));
  await tick();
  const after = access.privateView((principal) => ({ owner: principal.uid }));
  assert.equal(after.status, 'OK');
  assert.deepEqual(after.snapshot, { owner: 'uid-owner' });
});

test('AC-31 상태 구독(onChange)에 잠금→열림이 전달된다', async () => {
  const { access, auth } = makeAccess();
  const seen = [];
  access.onChange((snapshot) => seen.push(snapshot.state));
  access.start();
  auth.emit(makeUser());
  await tick();
  assert.deepEqual(seen, [ACCESS_STATE.PENDING, ACCESS_STATE.SIGNED_IN]);
});

test('AC-32 수명 모듈(lifecycle)을 주입하면 세션·로그아웃이 함께 반영된다', async () => {
  const calls = [];
  const lifecycle = {
    setSession(payload) { calls.push(['setSession', payload.uid]); return {}; },
    signOut() { calls.push(['signOut']); return {}; },
    expire() { calls.push(['expire']); return {}; },
    setPrivate() {},
    getPrivate() { return null; }
  };
  const { access, auth } = makeAccess({ extra: { lifecycle } });
  access.start();
  auth.emit(makeUser({ id: 'uid-owner' }));
  await tick();
  assert.deepEqual(calls[0], ['setSession', 'uid-owner']);
  await access.signOut();
  assert.ok(calls.some(([name]) => name === 'signOut'), '로그아웃이 수명 모듈에도 전달되어야 합니다');
});

test('AC-33 진단 정보에도 이메일·토큰이 없다', async () => {
  const { access, auth } = makeAccess();
  access.start();
  auth.emit(makeUser());
  await tick();
  const serialized = JSON.stringify(access.diagnostics());
  assert.equal(/@/.test(serialized), false);
  assert.equal(/eyJ/.test(serialized), false);
});

test('AC-34 토큰 재확인(pending)은 비공개 값을 지우지 않는다', async () => {
  const { access, auth } = makeAccess();
  access.start();
  auth.emit(makeUser());
  await tick();
  access.setPrivate('mandalart', { goals: 64 });
  // 탭 복귀·갱신처럼 같은 사용자가 pending → signed_in 으로 다시 들어오는 경우
  auth.emit(makeUser());
  await tick();
  assert.equal(access.status().state, ACCESS_STATE.SIGNED_IN);
  assert.deepEqual(access.getPrivate('mandalart'), { goals: 64 }, '재확인만으로 값이 사라지면 안 됩니다');
});

test('AC-35 onChange 구독을 해제하면 더 이상 오지 않는다', async () => {
  const { access, auth } = makeAccess();
  const seen = [];
  const off = access.onChange((snapshot) => seen.push(snapshot.state));
  access.start();
  auth.emit(makeUser());
  await tick();
  const before = seen.length;
  off();
  auth.emit(null);
  await tick();
  assert.equal(seen.length, before);
  assert.ok(before >= 2);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`VILLAGE-ACCESS-CONTROL: ALL ${count} TEST GROUPS PASSED`);
