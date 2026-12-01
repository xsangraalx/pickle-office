/**
 * VILLAGE-ACCESS-CONTROL-FINAL | AI Village 접근제어 조합
 *
 * 이 파일 하나가 화면(포로리 `village-s0.html`)에 주는 것:
 *   - 잠금 상태(`signed_out`/`pending`/`signed_in`/`denied`/`expired`/`error`)와 그 이유
 *   - `authState()` — 포로리 파사드의 `authState()` 와 같은 모양(그대로 위임 가능)
 *   - `canAccess(영역)` — 허용 계정 공용 영역 / 소유자 전용 영역(만다라트·수익·주식·Life House)
 *   - `privateView()` — 로그인 전에는 **값을 만들지 않고** `AUTH_REQUIRED, snapshot: null`
 *   - `clearPrivateState(reason)` — 로그아웃·만료·계정 전환 때 메모리·저장소·DOM·열린 창 정리
 *
 * 하지 않는 것
 *   - 페이지를 대신 만들어 주지 않습니다(잠금 화면 DOM 은 `dom-gate.mjs`, 부트는 `js/village-access-boot.js`).
 *   - Firebase 규칙을 바꾸지 않습니다(제안 조각만 `rules/`). 실제 차단은 규칙이 최종 담당합니다.
 *   - 이메일 원문·UID 원문을 화면이나 로그로 내보내지 않습니다(해시 앞자리만).
 */

import {
  ACCESS_CONTROL_VERSION,
  ALLOWED_EMAIL_SHA256_PREFIX,
  FIREBASE_PUBLIC_CONFIG,
  OWNER_SCOPE_PLACEHOLDER,
  PRIVATE_AREA_IDS
} from './config.mjs';
import { ACCESS_CODE, ACCESS_STATE, CLEAR_REASON, allowedAreas, canAccessArea, createAllowlist, createOwnerScope, toContractCode } from './policy.mjs';
import { createPrivateRegistry, clearPrivateState } from './clear-private.mjs';
import { createSessionWatcher } from './session.mjs';

/** 접근 상태 → 포로리 파사드의 상태 이름(`signed_out|pending|signed_in|expired`) */
function toFacadeState(state) {
  if (state === ACCESS_STATE.SIGNED_IN) return 'signed_in';
  if (state === ACCESS_STATE.PENDING) return 'pending';
  if (state === ACCESS_STATE.EXPIRED) return 'expired';
  return 'signed_out';
}

export function createVillageAccessControl({
  auth = null,
  config = FIREBASE_PUBLIC_CONFIG,
  allowlist = null,
  owner = OWNER_SCOPE_PLACEHOLDER,
  lifecycle = null,
  document = null,
  storage = null,
  localStorage = null,
  now = () => Date.now(),
  signIn = null,
  onStateChange = null,
  clearExtra = null,
  createEvent = undefined
} = {}) {
  const list = allowlist || createAllowlist(ALLOWED_EMAIL_SHA256_PREFIX);
  const scope = createOwnerScope(owner);
  const registry = createPrivateRegistry();

  let current = Object.freeze({
    state: auth ? ACCESS_STATE.SIGNED_OUT : ACCESS_STATE.ERROR,
    code: auth ? null : 'FIREBASE_AUTH_REQUIRED',
    principal: null,
    reason: null,
    changedAt: now(),
    expiresAt: null,
    clearCount: 0
  });
  let lastClear = null;
  let started = false;
  const listeners = new Set();
  if (typeof onStateChange === 'function') listeners.add(onStateChange);

  function notify() {
    const snapshot = view();
    for (const fn of [...listeners]) {
      try { fn(snapshot); } catch { /* 구독자 오류가 게이트를 멈추지 않는다 */ }
    }
  }

  function syncLifecycle(next) {
    if (!lifecycle) return;
    try {
      if (next.state === ACCESS_STATE.SIGNED_IN && next.principal) {
        lifecycle.setSession({ uid: next.principal.uid, expiresAt: next.principal.expiresAt });
      } else if (next.state === ACCESS_STATE.EXPIRED) {
        lifecycle.expire(next.reason === CLEAR_REASON.TOKEN_EXPIRED ? 'token_expired' : 'session_revoked');
      } else if (next.state === ACCESS_STATE.SIGNED_OUT || next.state === ACCESS_STATE.DENIED) {
        lifecycle.signOut();
      }
    } catch { /* 수명 모듈 오류가 게이트를 열지 않는다 */ }
  }

  let scopeStatus = scope.status();

  function clear(reason) {
    lastClear = clearPrivateState({
      registry,
      storage,
      localStorage,
      document,
      reason,
      now,
      createEvent,
      extra: clearExtra
    });
    scopeStatus = scope.status();
    return lastClear;
  }

  function apply(next) {
    const previous = current;
    const switched = next.state === ACCESS_STATE.SIGNED_IN && next.reason === CLEAR_REASON.ACCOUNT_SWITCH;
    current = Object.freeze({ ...next });

    /*
     * 지우는 순간은 세 가지뿐입니다.
     *  ① 계정이 바뀌었을 때(이전 계정 값부터)
     *  ② 열려 있다가 닫혔을 때(로그아웃·만료)
     *  ③ 거부·만료·오류로 잠겼을 때
     * `pending`(재확인·토큰 갱신)은 **지우지 않습니다** — 탭이 다시 보일 때마다 값이 날아가면 안 됩니다.
     */
    const shouldClear = switched
      || (previous.state === ACCESS_STATE.SIGNED_IN
        && next.state !== ACCESS_STATE.SIGNED_IN
        && next.state !== ACCESS_STATE.PENDING)
      || next.state === ACCESS_STATE.DENIED
      || next.state === ACCESS_STATE.EXPIRED
      || next.state === ACCESS_STATE.ERROR;

    if (shouldClear) {
      const reason = next.reason || (next.state === ACCESS_STATE.EXPIRED ? CLEAR_REASON.TOKEN_EXPIRED : CLEAR_REASON.SIGN_OUT);
      clear(next.state === ACCESS_STATE.DENIED ? CLEAR_REASON.DENIED : reason);
    }
    syncLifecycle(next);
    notify();
    return current;
  }

  const watcher = auth
    ? createSessionWatcher({
      auth,
      allowlist: list,
      projectId: config.projectId,
      now,
      onState: (state) => apply(state)
    })
    : null;

  function view() {
    const signedIn = current.state === ACCESS_STATE.SIGNED_IN;
    return Object.freeze({
      version: ACCESS_CONTROL_VERSION,
      state: current.state,
      code: current.code,
      contractCode: toContractCode(current.code),
      reason: current.reason,
      changedAt: current.changedAt,
      expiresAt: current.expiresAt,
      clearCount: current.clearCount,
      allowed: signedIn,
      account: current.principal ? Object.freeze({ uid: current.principal.uid, emailHashPrefix: current.principal.emailHashPrefix }) : null,
      owner: scopeStatus,
      lastClear
    });
  }

  /** 포로리 파사드 `authState()` 와 같은 모양(그대로 위임 가능). */
  function authState() {
    return Object.freeze({
      state: toFacadeState(current.state),
      accessState: current.state,
      signedIn: current.state === ACCESS_STATE.SIGNED_IN,
      uid: current.principal ? current.principal.uid : null,
      reason: current.reason,
      code: current.code,
      contractCode: toContractCode(current.code),
      changedAt: current.changedAt,
      expiresAt: current.expiresAt,
      hasPrivate: registry.size > 0,
      privateKeys: registry.keys(),
      clearCount: current.clearCount,
      account: current.principal ? Object.freeze({ emailHashPrefix: current.principal.emailHashPrefix }) : null
    });
  }

  return Object.freeze({
    version: ACCESS_CONTROL_VERSION,
    start() {
      if (started) return view();
      started = true;
      if (watcher) watcher.start();
      else apply({ ...current, state: ACCESS_STATE.ERROR, code: 'FIREBASE_AUTH_REQUIRED' });
      return view();
    },
    stop() {
      started = false;
      if (watcher) watcher.stop();
    },
    /** 현재 상태(전체 뷰). */
    status: view,
    /** 포로리 파사드 호환 뷰. */
    authState,
    onChange(fn) {
      if (typeof fn !== 'function') throw new Error('INVALID_LISTENER');
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
    async signIn() {
      if (!auth) return apply({ ...current, state: ACCESS_STATE.ERROR, code: 'FIREBASE_AUTH_REQUIRED' });
      if (typeof signIn !== 'function') throw new Error('SIGN_IN_HANDLER_REQUIRED');
      apply({ ...current, state: ACCESS_STATE.PENDING, code: null, reason: null });
      try {
        await signIn(auth);
      } catch (error) {
        const code = (error && error.code) || 'SIGN_IN_FAILED';
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          apply({ ...current, state: ACCESS_STATE.SIGNED_OUT, code: null });
          return view();
        }
        apply({ ...current, state: ACCESS_STATE.ERROR, code });
      }
      return view();
    },
    async signOut() {
      if (watcher) {
        // 세션을 먼저 닫으면 상태 변화가 clear 로 이어집니다(값 → 화면 → 저장소 순서).
        await watcher.signOutNow();
      } else {
        apply({ ...current, state: ACCESS_STATE.SIGNED_OUT, code: null, reason: CLEAR_REASON.SIGN_OUT });
      }
      if (current.state === ACCESS_STATE.SIGNED_IN) clear(CLEAR_REASON.SIGN_OUT);
      return view();
    },
    /** 만료 확인(주기 호출). 만료면 비공개 상태를 지우고 닫습니다. */
    checkExpiry() {
      if (watcher) watcher.checkExpiry();
      return view();
    },
    /** 탭이 다시 보일 때 토큰 갱신 시도. */
    async refresh() {
      if (watcher) await watcher.refreshNow();
      return view();
    },
    canAccess(area) {
      return canAccessArea(area, {
        principal: current.principal,
        ownerScope: scope,
        state: current.state
      });
    },
    areas() {
      return allowedAreas({ principal: current.principal, ownerScope: scope, state: current.state });
    },
    privateAreas() {
      return PRIVATE_AREA_IDS;
    },
    /** 로그인 전에는 값을 만들지 않습니다(`AUTH_REQUIRED` + `snapshot:null`). */
    privateView(factory) {
      if (current.state !== ACCESS_STATE.SIGNED_IN || !current.principal) {
        return Object.freeze({
          status: 'AUTH_REQUIRED',
          code: toContractCode(ACCESS_CODE.AUTH_REQUIRED),
          snapshot: null,
          requestedAt: new Date(now()).toISOString()
        });
      }
      if (typeof factory !== 'function') {
        return Object.freeze({
          status: 'OK',
          code: null,
          snapshot: null,
          requestedAt: new Date(now()).toISOString()
        });
      }
      return Object.freeze({
        status: 'OK',
        code: null,
        snapshot: factory(Object.freeze({ ...current.principal })),
        requestedAt: new Date(now()).toISOString()
      });
    },
    /** 비공개 값 보관 — 로그인 상태에서만. 만료·로그아웃 뒤에는 조회가 null 입니다. */
    setPrivate(key, value) {
      if (current.state !== ACCESS_STATE.SIGNED_IN) throw new Error('AUTH_REQUIRED');
      if (lifecycle && typeof lifecycle.setPrivate === 'function') {
        lifecycle.setPrivate(key, value);
        return registry.set(key, value);
      }
      return registry.set(key, value);
    },
    getPrivate(key) {
      if (current.state !== ACCESS_STATE.SIGNED_IN) return null;
      if (lifecycle && typeof lifecycle.getPrivate === 'function') {
        const value = lifecycle.getPrivate(key);
        if (value !== null) return value;
      }
      return registry.get(key);
    },
    onClear(fn) {
      return registry.onClear(fn);
    },
    clearPrivateState(reason = CLEAR_REASON.MANUAL) {
      return clear(reason);
    },
    /** 다른 탭 로그아웃 알림 등 — 세션을 닫고 비공개 상태를 지웁니다. */
    revoke(reason = CLEAR_REASON.SESSION_REVOKED) {
      if (watcher) watcher.revoke(reason);
      else apply({ ...current, state: ACCESS_STATE.SIGNED_OUT, code: null, reason });
      return view();
    },
    ownerScope() {
      return Object.freeze({ ...scopeStatus });
    },
    /** 테스트·진단용(값 없음). */
    diagnostics() {
      return Object.freeze({
        version: ACCESS_CONTROL_VERSION,
        state: current.state,
        code: current.code,
        allowlistSize: list.size,
        owner: scopeStatus,
        registryKeys: registry.keys(),
        clearCount: current.clearCount,
        started
      });
    }
  });
}
