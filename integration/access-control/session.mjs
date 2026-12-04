/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 세션 — 기존 Firebase 로그인 재사용 + 토큰 수명 감시
 *
 * 1) `resolveFirebaseSession`
 *    - `index.html` 이 이미 만든 Firebase 앱이 있으면 **그 앱과 `firebase.auth()` 를 그대로** 씁니다.
 *      (같은 출처 + 같은 프로젝트 + `LOCAL` 지속성 = 두 페이지가 같은 로그인 세션을 공유. 재로그인 없음)
 *    - 없으면 같은 공개 설정으로 새로 초기화합니다(값은 `config.mjs`, 비밀 없음).
 *    - 다른 프로젝트의 앱이 잡혀 있으면 **거부**합니다(엉뚱한 프로젝트 토큰으로 판정하는 사고 방지).
 *
 * 2) `createSessionWatcher`
 *    - `onAuthStateChanged` 만 믿지 않고, 클레임(`getIdTokenResult`)의 만료·이메일 검증까지 확인합니다.
 *    - 만료 전에 조용히 갱신을 시도하고, 실패하면 `expired` 로 닫습니다.
 *    - 확인 도중 사용자가 바뀌면(계정 전환) **이전 결과는 버립니다**.
 */

import { FIREBASE_PUBLIC_CONFIG, SESSION } from './config.mjs';
import { ACCESS_STATE, CLEAR_REASON, evaluatePrincipal } from './policy.mjs';

const isObject = (value) => value !== null && typeof value === 'object';

export function resolveFirebaseSession({ firebase, config = FIREBASE_PUBLIC_CONFIG } = {}) {
  if (!isObject(firebase) || typeof firebase.initializeApp !== 'function' || typeof firebase.auth !== 'function') {
    throw new Error('FIREBASE_SDK_REQUIRED');
  }
  if (!isObject(config) || typeof config.projectId !== 'string' || config.projectId === '') {
    throw new Error('FIREBASE_CONFIG_REQUIRED');
  }

  const apps = Array.isArray(firebase.apps) ? firebase.apps : [];
  let app = null;
  let reused = false;

  if (apps.length > 0) {
    app = apps[0];
    reused = true;
    const projectId = app && app.options ? app.options.projectId : null;
    if (projectId && projectId !== config.projectId) throw new Error('PROJECT_MISMATCH');
  } else {
    app = firebase.initializeApp(config);
  }

  const auth = firebase.auth();
  if (!isObject(auth) || typeof auth.onAuthStateChanged !== 'function') throw new Error('FIREBASE_AUTH_REQUIRED');

  let persistence = null;
  const Persistence = firebase.auth && firebase.auth.Auth ? firebase.auth.Auth.Persistence : null;
  if (typeof auth.setPersistence === 'function' && Persistence && typeof Persistence.LOCAL === 'string') {
    try {
      persistence = Promise.resolve(auth.setPersistence(Persistence.LOCAL)).then(() => true).catch(() => false);
    } catch {
      persistence = Promise.resolve(false);
    }
  } else {
    persistence = Promise.resolve(false);
  }

  return Object.freeze({
    app,
    auth,
    reused,
    persistence: SESSION.persistence,
    persistenceApplied: persistence
  });
}

const withTimeout = (promise, ms, code) => {
  if (!Number.isFinite(ms) || ms <= 0) return Promise.resolve(promise);
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(code));
    }, ms);
    Promise.resolve(promise).then(
      (value) => { if (!settled) { settled = true; clearTimeout(timer); resolve(value); } },
      (error) => { if (!settled) { settled = true; clearTimeout(timer); reject(error); } }
    );
  });
};

/**
 * @param {object} options
 * @param {object} options.auth Firebase Auth(compat)
 * @param {function} [options.evaluate] 기본 `evaluatePrincipal`
 * @param {object} [options.allowlist]
 * @param {string} [options.projectId]
 * @param {function} [options.onState] `{state, code, principal, reason}` 마다 호출
 * @param {function} [options.now]
 * @param {function} [options.signOut] 강제 로그아웃 구현(기본 auth.signOut)
 */
export function createSessionWatcher({
  auth,
  evaluate = evaluatePrincipal,
  allowlist = null,
  projectId = FIREBASE_PUBLIC_CONFIG.projectId,
  onState = () => {},
  now = () => Date.now(),
  refreshSkewMs = SESSION.refreshSkewMs,
  tokenTimeoutMs = SESSION.tokenTimeoutMs,
  signOut = (target) => (target && typeof target.signOut === 'function' ? target.signOut() : Promise.resolve())
} = {}) {
  if (!isObject(auth) || typeof auth.onAuthStateChanged !== 'function') throw new Error('FIREBASE_AUTH_REQUIRED');

  let snapshot = Object.freeze({
    state: ACCESS_STATE.SIGNED_OUT,
    code: null,
    principal: null,
    reason: null,
    changedAt: now(),
    expiresAt: null,
    clearCount: 0
  });
  let unsubscribe = null;
  let refreshTimer = null;
  let stopped = false;
  let lastPrincipal = null;
  let generation = 0;

  function emit(next) {
    const merged = Object.freeze({ ...snapshot, ...next, changedAt: now() });
    const changed = merged.state !== snapshot.state
      || merged.code !== snapshot.code
      || (merged.principal && merged.principal.uid) !== (snapshot.principal && snapshot.principal.uid)
      || merged.reason !== snapshot.reason;
    snapshot = merged;
    if (changed) {
      try { onState(snapshot); } catch { /* 구독자 오류가 게이트를 멈추지 않는다 */ }
    }
    return snapshot;
  }

  function clearRefreshTimer() {
    if (refreshTimer !== null) {
      clearTimeout(refreshTimer);
      refreshTimer = null;
    }
  }

  function closed(state, code, reason) {
    generation += 1;
    clearRefreshTimer();
    lastPrincipal = null;
    return emit({
      state,
      code,
      reason,
      principal: null,
      expiresAt: null,
      clearCount: snapshot.clearCount + 1
    });
  }

  function scheduleRefresh(principal) {
    clearRefreshTimer();
    if (!principal || !Number.isFinite(principal.expiresAt)) return;
    const delay = Math.max(5_000, principal.expiresAt - now() - refreshSkewMs);
    refreshTimer = setTimeout(() => { void refreshNow(); }, delay);
    if (typeof refreshTimer === 'object' && refreshTimer && typeof refreshTimer.unref === 'function') refreshTimer.unref();
  }

  async function handle(user) {
    if (stopped) return snapshot;
    const mine = generation + 1;
    generation = mine;

    if (!user) {
      if (snapshot.state === ACCESS_STATE.SIGNED_OUT && snapshot.principal === null) return snapshot;
      return closed(ACCESS_STATE.SIGNED_OUT, null, CLEAR_REASON.SIGN_OUT);
    }

    emit({ state: ACCESS_STATE.PENDING, code: null, reason: null });

    let claims = null;
    try {
      const result = typeof user.getIdTokenResult === 'function'
        ? await withTimeout(user.getIdTokenResult(), tokenTimeoutMs, 'TOKEN_TIMEOUT')
        : null;
      claims = result && isObject(result.claims) ? result.claims : null;
    } catch (error) {
      if (generation !== mine || stopped) return snapshot;
      const code = error && error.message === 'TOKEN_TIMEOUT' ? 'TOKEN_TIMEOUT' : 'TOKEN_UNAVAILABLE';
      try { await signOut(auth); } catch { /* 무시 */ }
      return closed(ACCESS_STATE.ERROR, code, CLEAR_REASON.SESSION_REVOKED);
    }

    // 확인하는 동안 사용자가 바뀌었으면(계정 전환·로그아웃) 이 결과는 버린다.
    if (generation !== mine || stopped) return snapshot;
    if (typeof auth.currentUser !== 'undefined' && auth.currentUser !== user) return snapshot;

    const decision = evaluate({ user, claims, allowlist, projectId, now: now() });

    if (!decision.ok) {
      try { await signOut(auth); } catch { /* 무시 */ }
      const state = decision.code === 'TOKEN_EXPIRED' || decision.code === 'TOKEN_UNAVAILABLE'
        ? ACCESS_STATE.EXPIRED
        : ACCESS_STATE.DENIED;
      return closed(state, decision.code, state === ACCESS_STATE.EXPIRED ? CLEAR_REASON.TOKEN_EXPIRED : CLEAR_REASON.DENIED);
    }

    // 계정이 바뀌었으면 이전 계정의 비공개 값부터 지운다.
    const switched = lastPrincipal !== null && lastPrincipal.uid !== decision.principal.uid;
    lastPrincipal = decision.principal;
    emit({
      state: ACCESS_STATE.SIGNED_IN,
      code: null,
      reason: switched ? CLEAR_REASON.ACCOUNT_SWITCH : null,
      principal: decision.principal,
      expiresAt: decision.principal.expiresAt,
      clearCount: switched ? snapshot.clearCount + 1 : snapshot.clearCount
    });
    scheduleRefresh(decision.principal);
    return snapshot;
  }

  async function refreshNow() {
    if (stopped || snapshot.state !== ACCESS_STATE.SIGNED_IN) return snapshot;
    const user = typeof auth.currentUser !== 'undefined' ? auth.currentUser : null;
    if (!user) return closed(ACCESS_STATE.SIGNED_OUT, null, CLEAR_REASON.SIGN_OUT);
    const mine = generation;
    const stillCurrent = () => !stopped && generation === mine && auth.currentUser === user;
    try {
      if (typeof user.getIdToken === 'function') await withTimeout(user.getIdToken(true), tokenTimeoutMs, 'TOKEN_TIMEOUT');
    } catch {
      return stillCurrent()
        ? closed(ACCESS_STATE.EXPIRED, 'TOKEN_EXPIRED', CLEAR_REASON.TOKEN_EXPIRED)
        : snapshot;
    }
    return stillCurrent() ? handle(user) : snapshot;
  }

  return Object.freeze({
    state() {
      return snapshot;
    },
    start() {
      stopped = false;
      const current = typeof auth.currentUser !== 'undefined' ? auth.currentUser : null;
      void handle(current);
      unsubscribe = auth.onAuthStateChanged((user) => { void handle(user); });
      return snapshot;
    },
    stop() {
      stopped = true;
      generation += 1;
      clearRefreshTimer();
      if (typeof unsubscribe === 'function') unsubscribe();
      unsubscribe = null;
    },
    /** 만료 확인(주기·가시성 변화 때 호출). 만료면 닫는다. */
    checkExpiry() {
      if (snapshot.state !== ACCESS_STATE.SIGNED_IN) return snapshot;
      if (Number.isFinite(snapshot.expiresAt) && snapshot.expiresAt <= now()) {
        return closed(ACCESS_STATE.EXPIRED, 'TOKEN_EXPIRED', CLEAR_REASON.TOKEN_EXPIRED);
      }
      return snapshot;
    },
    /** 지금 갱신을 시도한다(탭이 다시 보일 때). 실패하면 닫는다. */
    refreshNow,
    /** 로그아웃 — 세션을 닫고 Firebase 로그아웃까지 수행. */
    async signOutNow() {
      try { await signOut(auth); } catch { /* 무시 */ }
      return closed(ACCESS_STATE.SIGNED_OUT, null, CLEAR_REASON.SIGN_OUT);
    },
    /** 외부에서 세션 폐기(다른 탭 로그아웃 등). */
    revoke(reason = CLEAR_REASON.SESSION_REVOKED) {
      return closed(ACCESS_STATE.SIGNED_OUT, null, reason);
    }
  });
}
