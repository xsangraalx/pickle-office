/**
 * P0 보안 회귀 — 비공개 캐시와 로그인 세션의 분리 (2026-12-03 Codex 후속)
 * 사용: node tests/integration/private-cache-session.test.mjs
 *
 * 지키려는 것
 *  1. 인증 확인 전에는 캐시를 읽지 않는다(로그아웃 상태에서 이전 값이 새지 않는다).
 *  2. 캐시 키는 UID 별로 분리된다(계정을 바꾸면 다른 사람 값이 재사용되지 않는다).
 *  3. 로그아웃·계정 전환(clear) 뒤에는 같은 계정이라도 다시 읽는다.
 *  4. 세션이 바뀐 뒤 도착한 지연 응답은 버린다(화면을 덮지 않는다).
 *  5. `pickle:auth-cleared`·`onAuthChange` 가 비공개 화면 초기화를 부른다(`pending` 은 유지).
 *  6. 부트가 늦게 떠도 가드가 다시 붙는다.
 */
import assert from 'node:assert/strict';

import { createPrivateDataReader, createPrivateSessionGuard, PRIVATE_PATHS } from '../../js/village-final.src.js';

let groups = 0;
function group(name, fn) {
  fn();
  groups += 1;
  console.log(`PASS ${name}`);
}
async function agroup(name, fn) {
  await fn();
  groups += 1;
  console.log(`PASS ${name}`);
}

/* --- 가짜 환경 --------------------------------------------------------- */

function makeSession(uid) {
  return { uid };
}

function makeWin({ uid = 'UID-A', body = { secret: 'A' } } = {}) {
  const calls = [];
  const win = {
    firebase: {
      auth: () => ({
        currentUser: uid ? { getIdToken: async () => `token-${uid}` } : null
      })
    },
    fetch: async (url) => {
      calls.push(url);
      return { ok: true, status: 200, json: async () => ({ ...body, servedFor: uid }) };
    }
  };
  return { win, calls };
}

function makeDeferredWin(uid) {
  const calls = [];
  let resolveNext = null;
  const win = {
    firebase: { auth: () => ({ currentUser: { getIdToken: async () => `token-${uid}` } }) },
    fetch: (url) => {
      calls.push(url);
      return new Promise((resolve) => {
        resolveNext = (body) => resolve({ ok: true, status: 200, json: async () => body });
      });
    }
  };
  return { win, calls, resolve: (body) => resolveNext(body) };
}

function makeDoc() {
  const handlers = new Map();
  return {
    addEventListener(name, fn) {
      if (!handlers.has(name)) handlers.set(name, []);
      handlers.get(name).push(fn);
    },
    dispatch(name, detail) {
      for (const fn of handlers.get(name) ?? []) fn({ type: name, detail });
    }
  };
}

function makeAccess(initial) {
  const listeners = [];
  let state = initial;
  return {
    authState: () => state,
    onAuthChange(fn) { listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; },
    emit(next) { state = next; for (const fn of [...listeners]) fn(next); },
    listeners
  };
}

/* --- 1. 인증 확인이 캐시보다 먼저 --------------------------------------- */
await agroup('1. 인증 확인 전에는 캐시를 읽지 않고 요청도 보내지 않는다', async () => {
  let session = makeSession('UID-A');
  const { win, calls } = makeWin({ uid: 'UID-A' });
  const reader = createPrivateDataReader({ win, principalOf: () => session, clock: () => 1 });

  const first = await reader.mandalart();
  assert.equal(first.status, 'ok');
  assert.equal(first.data.servedFor, 'UID-A');
  assert.equal(calls.length, 1);

  session = null; // 로그아웃 — 캐시에는 A 의 값이 남아 있다
  const blocked = await reader.mandalart();
  assert.equal(blocked.status, 'owner_required');
  assert.equal(blocked.code, 'AUTH_REQUIRED');
  assert.equal(calls.length, 1, '로그아웃 상태에서는 네트워크 요청도 나가지 않는다');
  assert.equal(blocked.data, undefined, '캐시 값이 어떤 형태로도 돌아오지 않는다');
});

/* --- 2. UID 별 캐시 분리 ------------------------------------------------ */
await agroup('2. 캐시 키는 UID 별로 분리된다 — 계정을 바꾸면 다른 사람 값을 쓰지 않는다', async () => {
  let session = makeSession('UID-A');
  const { win, calls } = makeWin({ uid: 'UID-A', body: { secret: 'A' } });
  // 두 번째 계정은 다른 값을 돌려주도록 fetch 를 감싼다.
  const baseFetch = win.fetch;
  win.fetch = async (url) => {
    if (session && session.uid === 'UID-B') {
      calls.push(url);
      return { ok: true, status: 200, json: async () => ({ secret: 'B', servedFor: 'UID-B' }) };
    }
    return baseFetch(url);
  };
  const reader = createPrivateDataReader({ win, principalOf: () => session });

  const a = await reader.mandalart();
  assert.equal(a.data.secret, 'A');

  session = makeSession('UID-B');
  const b = await reader.mandalart();
  assert.equal(b.data.secret, 'B', 'A 의 캐시가 B 에게 돌아가면 안 된다');
  assert.equal(calls.length, 2);
  assert.ok(reader.cacheKeys().includes(`UID-A|${PRIVATE_PATHS.mandalart}`));
  assert.ok(reader.cacheKeys().includes(`UID-B|${PRIVATE_PATHS.mandalart}`));
});

/* --- 3. 로그아웃·계정 전환 뒤 같은 계정도 다시 읽는다 ------------------- */
await agroup('3. clear() 뒤에는 같은 계정이라도 캐시를 쓰지 않고 다시 읽는다', async () => {
  const session = makeSession('UID-A');
  const { win, calls } = makeWin({ uid: 'UID-A' });
  const reader = createPrivateDataReader({ win, principalOf: () => session });

  await reader.mandalart();
  assert.equal(calls.length, 1);
  assert.equal(reader.cacheKeys().length, 1);

  const generationBefore = reader.generation();
  reader.clear();
  assert.equal(reader.cacheKeys().length, 0, 'clear() 는 캐시를 즉시 비운다');
  assert.equal(reader.generation(), generationBefore + 1);

  await reader.mandalart();
  assert.equal(calls.length, 2, 'clear() 뒤에는 다시 읽는다');
});

/* --- 4. 지연 응답 폐기 (세션 변경) -------------------------------------- */
await agroup('4. 세션이 바뀐 뒤 도착한 응답은 버리고 캐시에 넣지 않는다', async () => {
  let session = makeSession('UID-A');
  const deferred = makeDeferredWin('UID-A');
  const reader = createPrivateDataReader({ win: deferred.win, principalOf: () => session });

  const pending = reader.mandalart();          // A 의 요청이 떠 있는 상태
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(deferred.calls.length, 1);

  session = makeSession('UID-B');              // 그 사이 계정 전환
  deferred.resolve({ secret: 'LATE-A' });      // 늦게 A 의 응답 도착
  const late = await pending;

  assert.equal(late.status, 'discarded');
  assert.equal(late.code, 'SESSION_CHANGED');
  assert.equal(late.data, undefined, '늦은 응답은 화면으로도 나가지 않는다');
  assert.equal(reader.cacheKeys().length, 0, '늦은 응답은 캐시에 남지 않는다');
});

/* --- 4-b. 지연 응답 폐기 (같은 계정이라도 clear 이후) ------------------- */
await agroup('4-b. 같은 계정이라도 clear() 뒤 도착한 응답은 버린다(generation)', async () => {
  const session = makeSession('UID-A');
  const deferred = makeDeferredWin('UID-A');
  const reader = createPrivateDataReader({ win: deferred.win, principalOf: () => session });

  const pending = reader.mandalart();
  await new Promise((resolve) => setTimeout(resolve, 0));
  reader.clear();                               // 로그아웃 정리
  deferred.resolve({ secret: 'LATE-A' });
  const late = await pending;

  assert.equal(late.status, 'discarded');
  assert.equal(reader.cacheKeys().length, 0);
});

/* --- 5. 화면 초기화 연결 ------------------------------------------------- */
group('5. pickle:auth-cleared·onAuthChange 가 화면 초기화를 부른다(pending 은 유지)', () => {
  const doc = makeDoc();
  const access = makeAccess({ state: 'signed_in', signedIn: true, uid: 'UID-A' });
  const win = { VillageAccess: access, setTimeout: () => 0, clearTimeout: () => {} };
  const reasons = [];
  const guard = createPrivateSessionGuard({ doc, win, onReset: (reason) => reasons.push(reason) });

  assert.equal(guard.isBound(), true);

  guard.state();
  doc.dispatch('pickle:auth-cleared', { reason: 'signed_out' });
  assert.deepEqual(reasons, ['signed_out']);

  // pending(토큰 갱신)으로는 지우지 않는다
  access.emit({ state: 'pending', signedIn: false, uid: null });
  assert.deepEqual(reasons, ['signed_out']);

  // 만료
  access.emit({ state: 'expired', signedIn: false, uid: null });
  assert.deepEqual(reasons, ['signed_out', 'expired']);

  // 다시 로그인 후 계정 전환
  access.emit({ state: 'signed_in', signedIn: true, uid: 'UID-A' });
  access.emit({ state: 'signed_in', signedIn: true, uid: 'UID-B' });
  assert.deepEqual(reasons, ['signed_out', 'expired', 'account_switch']);
});

/* --- 6. 부트가 늦게 떠도 다시 붙는다 ------------------------------------ */
await agroup('6. VillageAccess 가 늦게 생겨도 가드가 다시 붙는다', async () => {
  const doc = makeDoc();
  const win = { setTimeout: (fn) => setTimeout(fn, 1), clearTimeout: (t) => clearTimeout(t) };
  const reasons = [];
  const guard = createPrivateSessionGuard({ doc, win, onReset: (reason) => reasons.push(reason), retryMs: 1, maxAttempts: 40 });

  assert.equal(guard.isBound(), false);
  const access = makeAccess({ state: 'signed_in', signedIn: true, uid: 'UID-A' });
  win.VillageAccess = access;
  await new Promise((resolve) => setTimeout(resolve, 25));

  assert.equal(guard.isBound(), true, '부트가 늦게 떠도 250ms 간격 재시도로 붙는다');
  access.emit({ state: 'signed_out', signedIn: false, uid: null });
  assert.deepEqual(reasons, ['signed_out']);
  guard.stop();
  assert.equal(guard.isBound(), false);
});

/* --- 7. 같은 UID 재로그인 — generation --- */
await agroup('7. 같은 UID 재로그인 — clear() 뒤 이전 캐시와 지연 응답을 쓰지 않는다', async () => {
  const session = makeSession('UID-A');
  const calls = [];
  let version = 1;
  let release = null;
  const win = {
    firebase: { auth: () => ({ currentUser: { getIdToken: async () => 'token-UID-A' } }) },
    fetch: (url) => {
      calls.push(url);
      return new Promise((resolve) => {
        release = (body) => resolve({ ok: true, status: 200, json: async () => body });
      });
    }
  };
  const reader = createPrivateDataReader({ win, principalOf: () => session });

  const first = reader.mandalart();
  await new Promise((resolve) => setTimeout(resolve, 0));
  release({ secret: 'A-v1', servedFor: 'UID-A' });
  assert.equal((await first).data.secret, 'A-v1');
  assert.equal(calls.length, 1);

  /* 로그아웃 → 같은 UID 로 재로그인. 화면 초기화(resetPrivateView)가 clear() 를 부른다. */
  reader.clear();
  version = 2;
  const again = reader.mandalart();
  await new Promise((resolve) => setTimeout(resolve, 0));
  release({ secret: 'A-v2', servedFor: 'UID-A' });
  const second = await again;
  assert.equal(second.data.secret, 'A-v2', '같은 UID 라도 clear() 뒤에는 이전 캐시를 쓰지 않는다');
  assert.equal(second.cached, false);
  assert.equal(calls.length, 2, '재로그인 뒤에는 네크워크로 다시 읽는다');

  /* 재로그인 직전에 떠 있던 요청은 늦게 와도 버린다. */
  const pendingSame = reader.dailyOps();
  await new Promise((resolve) => setTimeout(resolve, 0));
  reader.clear();
  release({ secret: 'A-late', servedFor: 'UID-A' });
  const late = await pendingSame;
  assert.equal(late.status, 'discarded');
  assert.equal(late.code, 'SESSION_CHANGED');
  assert.equal(late.data, undefined, '같은 UID 재로그인 뒤 늦은 응답은 화면에 나가지 않는다');
  assert.equal(reader.cacheKeys().length, 0);
  assert.equal(version, 2, '검사용 값은 바뀝지 않았다');
});

console.log(`PRIVATE-CACHE-SESSION: ALL ${groups} TEST GROUPS PASSED`);
