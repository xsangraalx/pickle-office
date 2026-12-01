/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 세션 재사용 + 토큰 수명
 *
 *  - `index.html` 이 이미 만든 Firebase 앱을 그대로 쓰는가(재로그인 없음)
 *  - 다른 프로젝트 앱이 잡혀 있으면 거부하는가
 *  - 로그인 전·미허용·미검증 계정을 닫는가 / 만료·갱신 실패에 닫는가
 *  - 확인 도중 계정이 바뀌면 이전 결과를 버리는가(계정 전환)
 */
import assert from 'node:assert/strict';

import {
  createSessionWatcher,
  resolveFirebaseSession
} from '../../integration/access-control/session.mjs';
import { ACCESS_STATE } from '../../integration/access-control/policy.mjs';
import { createAllowlist } from '../../integration/access-control/policy.mjs';
import { hashEmailSync } from '../../integration/access-control/hash.mjs';
import { FIREBASE_PUBLIC_CONFIG } from '../../integration/access-control/config.mjs';

const PROJECT = FIREBASE_PUBLIC_CONFIG.projectId;
const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
const ALLOWED_EMAIL = 'allowed.owner@example.test';
const ALLOWED_HASH = hashEmailSync(ALLOWED_EMAIL);
const allowlist = createAllowlist([ALLOWED_HASH.slice(0, 32)]);

function makeFirebase({ apps = [], auth } = {}) {
  const state = { apps: [...apps], initialized: 0 };
  const authFn = () => auth;
  authFn.Auth = { Persistence: { LOCAL: 'local' } };
  const firebase = {
    apps: state.apps,
    initializeApp(config) {
      state.initialized += 1;
      const app = { options: { ...config } };
      state.apps.push(app);
      return app;
    },
    auth: authFn
  };
  return { firebase, state };
}

function makeAuth() {
  const listeners = [];
  const calls = { signOut: 0, persistence: [] };
  const auth = {
    currentUser: null,
    onAuthStateChanged(cb) {
      listeners.push(cb);
      return () => {
        const index = listeners.indexOf(cb);
        if (index >= 0) listeners.splice(index, 1);
      };
    },
    setPersistence(mode) {
      calls.persistence.push(mode);
      return Promise.resolve();
    },
    signOut() {
      calls.signOut += 1;
      auth.currentUser = null;
      return Promise.resolve();
    },
    emit(user) {
      auth.currentUser = user;
      for (const cb of [...listeners]) cb(user);
    },
    listenerCount: () => listeners.length
  };
  return { auth, calls, listeners };
}

function makeUser({ email = ALLOWED_EMAIL, verified = true, exp = Math.floor(NOW / 1000) + 3600, id = 'uid-1', claims = {}, token = null } = {}) {
  const user = {
    uid: id,
    email,
    emailVerified: verified,
    getIdTokenResult: async () => ({
      claims: {
        iss: `https://securetoken.google.com/${PROJECT}`,
        aud: PROJECT,
        sub: id,
        iat: Math.floor(NOW / 1000) - 10,
        exp,
        email,
        email_verified: verified,
        ...claims
      }
    }),
    getIdToken: async () => token || 'token'
  };
  return user;
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('S-01 index.html 이 만든 Firebase 앱·인증을 그대로 재사용한다', () => {
  const existing = { options: { projectId: PROJECT } };
  const { auth } = makeAuth();
  const { firebase, state } = makeFirebase({ apps: [existing], auth });
  const resolved = resolveFirebaseSession({ firebase, config: FIREBASE_PUBLIC_CONFIG });
  assert.equal(resolved.reused, true);
  assert.equal(resolved.app, existing);
  assert.equal(resolved.auth, auth);
  assert.equal(state.initialized, 0, '새로 initializeApp 하지 않습니다');
  assert.equal(resolved.persistence, 'local');
});

test('S-02 앱이 없으면 같은 공개 설정으로 초기화한다', () => {
  const { auth } = makeAuth();
  const { firebase, state } = makeFirebase({ apps: [], auth });
  const resolved = resolveFirebaseSession({ firebase, config: FIREBASE_PUBLIC_CONFIG });
  assert.equal(resolved.reused, false);
  assert.equal(state.initialized, 1);
  assert.equal(state.apps[0].options.projectId, PROJECT);
});

test('S-03 다른 프로젝트 앱이 잡혀 있으면 거부한다', () => {
  const { auth } = makeAuth();
  const { firebase } = makeFirebase({ apps: [{ options: { projectId: 'someone-else' } }], auth });
  assert.throws(() => resolveFirebaseSession({ firebase, config: FIREBASE_PUBLIC_CONFIG }), /PROJECT_MISMATCH/);
});

test('S-04 지속성은 기존 로그인과 같은 LOCAL 을 요청한다', async () => {
  const { auth, calls } = makeAuth();
  const { firebase } = makeFirebase({ apps: [{ options: { projectId: PROJECT } }], auth });
  const resolved = resolveFirebaseSession({ firebase, config: FIREBASE_PUBLIC_CONFIG });
  const applied = await resolved.persistenceApplied;
  assert.equal(applied, true);
  assert.deepEqual(calls.persistence, ['local']);
});

test('S-05 Firebase SDK 가 없으면 열지 않고 예외로 알린다', () => {
  assert.throws(() => resolveFirebaseSession({ firebase: undefined }), /FIREBASE_SDK_REQUIRED/);
  assert.throws(() => resolveFirebaseSession({ firebase: {}, config: FIREBASE_PUBLIC_CONFIG }), /FIREBASE_SDK_REQUIRED/);
});

test('S-06 로그인 전에는 signed_out 이고 아무것도 지우지 않는다', async () => {
  const { auth } = makeAuth();
  const seen = [];
  const watcher = createSessionWatcher({ auth, allowlist, projectId: PROJECT, now: () => NOW, onState: (s) => seen.push(s.state) });
  watcher.start();
  await tick();
  assert.equal(watcher.state().state, ACCESS_STATE.SIGNED_OUT);
  assert.equal(watcher.state().clearCount, 0);
  assert.deepEqual(seen, []);
});

test('S-07 허용 계정은 pending → signed_in 으로 열린다', async () => {
  const { auth } = makeAuth();
  const seen = [];
  const watcher = createSessionWatcher({ auth, allowlist, projectId: PROJECT, now: () => NOW, onState: (s) => seen.push(s.state) });
  watcher.start();
  auth.emit(makeUser());
  await tick();
  assert.deepEqual(seen, [ACCESS_STATE.PENDING, ACCESS_STATE.SIGNED_IN]);
  assert.equal(watcher.state().principal.uid, 'uid-1');
  assert.equal(watcher.state().principal.emailHashPrefix, ALLOWED_HASH.slice(0, 32));
  watcher.stop();
});

test('S-08 미허용 계정은 로그아웃시키고 denied 로 닫는다', async () => {
  const { auth, calls } = makeAuth();
  const watcher = createSessionWatcher({ auth, allowlist, projectId: PROJECT, now: () => NOW });
  watcher.start();
  auth.emit(makeUser({ email: 'stranger@example.test' }));
  await tick();
  assert.equal(watcher.state().state, ACCESS_STATE.DENIED);
  assert.equal(watcher.state().code, 'EMAIL_NOT_ALLOWED');
  assert.equal(watcher.state().reason, 'not_allowed');
  assert.equal(calls.signOut, 1, '즉시 로그아웃해야 합니다');
  assert.equal(watcher.state().principal, null);
  watcher.stop();
});

test('S-09 이메일 미검증 계정은 denied(EMAIL_NOT_VERIFIED)', async () => {
  const { auth, calls } = makeAuth();
  const watcher = createSessionWatcher({ auth, allowlist, projectId: PROJECT, now: () => NOW });
  watcher.start();
  auth.emit(makeUser({ verified: false }));
  await tick();
  assert.equal(watcher.state().state, ACCESS_STATE.DENIED);
  assert.equal(watcher.state().code, 'EMAIL_NOT_VERIFIED');
  assert.equal(calls.signOut, 1);
  watcher.stop();
});

test('S-10 확인 도중 계정이 바뀌면 이전 결과를 버린다', async () => {
  const { auth } = makeAuth();
  const decisions = [];
  const watcher = createSessionWatcher({ auth, allowlist, projectId: PROJECT, now: () => NOW, onState: (s) => decisions.push(s) });
  watcher.start();

  let releaseFirst;
  const slowUser = makeUser({ id: 'uid-slow' });
  slowUser.getIdTokenResult = () => new Promise((resolve) => { releaseFirst = resolve; });
  auth.emit(slowUser);
  await tick();
  assert.equal(watcher.state().state, ACCESS_STATE.PENDING);

  const fastUser = makeUser({ id: 'uid-fast' });
  auth.emit(fastUser);
  await tick();
  releaseFirst({ claims: { exp: Math.floor(NOW / 1000) + 3600, email: ALLOWED_EMAIL, email_verified: true } });
  await tick();
  assert.equal(watcher.state().principal.uid, 'uid-fast', '느린 이전 사용자의 결과가 덮어쓰면 안 됩니다');
  watcher.stop();
});

test('S-11 만료 시각이 지나면 스스로 닫는다(expired)', async () => {
  const { auth } = makeAuth();
  let now = NOW;
  const watcher = createSessionWatcher({ auth, allowlist, projectId: PROJECT, now: () => now });
  watcher.start();
  auth.emit(makeUser({ exp: Math.floor(NOW / 1000) + 600 }));
  await tick();
  assert.equal(watcher.state().state, ACCESS_STATE.SIGNED_IN);
  now = NOW + 700_000;
  const result = watcher.checkExpiry();
  assert.equal(result.state, ACCESS_STATE.EXPIRED);
  assert.equal(result.reason, 'token_expired');
  assert.equal(result.clearCount, 1);
  watcher.stop();
});

test('S-12 갱신 성공은 유지, 실패는 expired 로 닫는다', async () => {
  const { auth } = makeAuth();
  const watcher = createSessionWatcher({ auth, allowlist, projectId: PROJECT, now: () => NOW });
  watcher.start();
  const good = makeUser();
  auth.emit(good);
  await tick();
  assert.equal(watcher.state().state, ACCESS_STATE.SIGNED_IN);
  const kept = await watcher.refreshNow();
  assert.equal(kept.state, ACCESS_STATE.SIGNED_IN);

  good.getIdToken = async () => { throw new Error('network'); };
  const closed = await watcher.refreshNow();
  assert.equal(closed.state, ACCESS_STATE.EXPIRED);
  assert.equal(closed.reason, 'token_expired');
  watcher.stop();
});

test('S-13 클레임 조회가 멈추면 열지 않고 error 로 닫는다', async () => {
  const { auth } = makeAuth();
  const watcher = createSessionWatcher({ auth, allowlist, projectId: PROJECT, now: () => NOW, tokenTimeoutMs: 20 });
  watcher.start();
  const stuck = makeUser();
  stuck.getIdTokenResult = () => new Promise(() => {});
  auth.emit(stuck);
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(watcher.state().state, ACCESS_STATE.ERROR);
  assert.equal(watcher.state().code, 'TOKEN_TIMEOUT');
  watcher.stop();
});

test('S-14 로그아웃하면 구독이 해제되고 상태가 재설정된다', async () => {
  const { auth, calls } = makeAuth();
  const watcher = createSessionWatcher({ auth, allowlist, projectId: PROJECT, now: () => NOW });
  watcher.start();
  auth.emit(makeUser());
  await tick();
  const signedOut = await watcher.signOutNow();
  assert.equal(signedOut.state, ACCESS_STATE.SIGNED_OUT);
  assert.equal(signedOut.clearCount, 1);
  assert.equal(calls.signOut, 1);
  watcher.stop();
  assert.equal(auth.listenerCount(), 0);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`VILLAGE-ACCESS-SESSION: ALL ${count} TEST GROUPS PASSED`);
