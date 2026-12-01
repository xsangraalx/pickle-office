/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 포로리 화면 연결(어댑터)
 *
 * `village-s0.html` 이 기대하는 `authState()` 모양과 `privateSnapshot` 을 그대로 제공하는지 확인합니다.
 * 특히 **잠금 상태에서 비공개 스냅샷을 만들지 않는지**(bridge 를 부르지 않는지)를 고정합니다.
 */
import assert from 'node:assert/strict';

import { createVillageAccessControl } from '../../integration/access-control/access-control.mjs';
import { createVillageAuthAdapter, facadeState, publishWindow } from '../../integration/access-control/village-adapter.mjs';
import { createAllowlist } from '../../integration/access-control/policy.mjs';
import { FIREBASE_PUBLIC_CONFIG } from '../../integration/access-control/config.mjs';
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
    onAuthStateChanged(cb) { listeners.push(cb); return () => {}; },
    setPersistence() { return Promise.resolve(); },
    signOut() { auth.currentUser = null; return Promise.resolve(); },
    emit(user) { auth.currentUser = user; for (const cb of [...listeners]) cb(user); }
  };
  return auth;
}

function makeUser(id = 'uid-owner') {
  return {
    uid: id,
    email: ALLOWED_EMAIL,
    emailVerified: true,
    getIdTokenResult: async () => ({
      claims: {
        iss: `https://securetoken.google.com/${PROJECT}`,
        aud: PROJECT,
        sub: id,
        exp: Math.floor(NOW / 1000) + 3600,
        email: ALLOWED_EMAIL,
        email_verified: true
      }
    }),
    getIdToken: async () => 'id-token'
  };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

function setup(options = {}) {
  const auth = makeAuth();
  const document = createFakeDocument();
  const access = createVillageAccessControl({
    auth,
    allowlist,
    owner: options.owner === undefined ? { uid: 'uid-owner' } : options.owner,
    document,
    storage: createFakeStorage(),
    localStorage: createFakeStorage(),
    now: () => NOW,
    createEvent: createFakeEvent()
  });
  access.start();
  const adapter = createVillageAuthAdapter({ access });
  return { access, auth, adapter, document };
}

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('AD-01 authState 가 포로리 파사드와 같은 모양이다', async () => {
  const { auth, adapter } = setup();
  const locked = adapter.authState();
  assert.equal(locked.state, 'signed_out');
  assert.equal(locked.signedIn, false);
  assert.equal(locked.hasPrivate, false);
  assert.equal(Array.isArray(locked.privateKeys), true);
  assert.equal(typeof locked.clearCount, 'number');

  auth.emit(makeUser());
  await tick();
  const open = adapter.authState();
  assert.equal(open.state, 'signed_in');
  assert.equal(open.signedIn, true);
  assert.equal(open.uid, 'uid-owner');
  assert.equal(open.account.emailHashPrefix, ALLOWED_HASH.slice(0, 32));
  assert.equal('email' in open, false, '이메일 원문이 화면 상태에 들어가면 안 됩니다');
});

test('AD-02 상태 이름 매핑(거부·오류는 잠금으로 보인다)', () => {
  assert.equal(facadeState('signed_in'), 'signed_in');
  assert.equal(facadeState('pending'), 'pending');
  assert.equal(facadeState('expired'), 'expired');
  assert.equal(facadeState('denied'), 'signed_out');
  assert.equal(facadeState('error'), 'signed_out');
});

test('AD-03 onAuthChange 가 상태 변화를 전달하고 해제된다', async () => {
  const { auth, adapter } = setup();
  const seen = [];
  const off = adapter.onAuthChange((state) => seen.push(state.state));
  auth.emit(makeUser());
  await tick();
  assert.deepEqual(seen, ['pending', 'signed_in']);
  off();
  auth.emit(null);
  await tick();
  assert.equal(seen.length, 2, '해제 뒤에는 호출되지 않습니다');
});

test('AD-04 잠금 상태에서는 비공개 스냅샷을 만들지 않는다(bridge 미호출)', () => {
  const { adapter } = setup();
  let bridgeCalls = 0;
  const bridge = { snapshot() { bridgeCalls += 1; return { secret: true }; } };
  const view = adapter.privateSnapshot(bridge);
  assert.equal(view.status, 'AUTH_REQUIRED');
  assert.equal(view.snapshot, null);
  assert.equal(bridgeCalls, 0, '로그인 전에는 브리지를 부르지 않습니다');
  assert.equal(adapter.authorize(), false);
});

test('AD-05 로그인 뒤에는 게이트를 통과한 스냅샷만 돌려준다', async () => {
  const { auth, adapter } = setup();
  auth.emit(makeUser());
  await tick();
  const bridge = { snapshot: (options) => ({ audience: options.audience, items: [1, 2] }) };
  const view = adapter.privateSnapshot(bridge);
  assert.equal(view.status, 'OK');
  assert.deepEqual(view.snapshot, { audience: 'private', items: [1, 2] });
});

test('AD-06 영역 판정·목록을 그대로 위임한다', async () => {
  const { auth, adapter } = setup();
  await tick();
  assert.equal(adapter.canAccess('mandalart').allowed, false, '로그인 전');
  auth.emit(makeUser());
  await tick();
  assert.equal(adapter.canAccess('mandalart').allowed, true);
  assert.equal(adapter.canAccess('stocks').area, 'investment');
  assert.ok(adapter.areas().includes('mandalart'));
  assert.deepEqual([...adapter.privateAreas()], ['mandalart', 'revenue', 'investment', 'lifehouse']);
});

test('AD-07 window 노출(publishWindow)로 파사드가 import 없이 쓸 수 있다', () => {
  const { adapter } = setup();
  const target = {};
  const published = publishWindow(adapter, target);
  assert.equal(published, adapter);
  assert.equal(target.VillageAccess.authState().state, 'signed_out');
  assert.equal(typeof target.VillageAccess.canAccess, 'function');
});

test('AD-08 어댑터가 없으면 만들지 않는다(설정 오류를 조용히 넘기지 않음)', () => {
  assert.throws(() => createVillageAuthAdapter({}), /ACCESS_CONTROL_REQUIRED/);
  assert.throws(() => createVillageAuthAdapter({ access: {} }), /ACCESS_CONTROL_REQUIRED/);
});

test('AD-09 로그아웃 시 pickle:auth-cleared 가 화면(document)으로 간다', async () => {
  const { auth, adapter, document } = setup();
  auth.emit(makeUser());
  await tick();
  await adapter.signOut();
  const types = document.events.map((event) => event.type);
  assert.ok(types.includes('pickle:auth-cleared'), '포로리 화면이 듣는 이벤트 이름이어야 합니다');
  assert.equal(document.events.at(-1).detail.reason, 'signed_out');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`VILLAGE-ACCESS-ADAPTER: ALL ${count} TEST GROUPS PASSED`);
