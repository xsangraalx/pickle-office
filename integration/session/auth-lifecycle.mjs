/**
 * MASTER-INTEGRATION | 인증 세션 수명 관리 — **연결 준비 단계**
 *
 * 목적: 로그아웃·인증 만료 때 비공개 화면과 메모리에서 비공개 값을 즉시 지우는 규약을
 * 코드로 고정해 둔다(대표님 지시 7항목). 실제 인증 연결·Firebase 규칙 변경·Apps Script
 * 배포는 사용자 승인 전이므로 이 모듈은 **스스로 세션을 만들지 않는다**:
 *
 *  - 기본 상태는 언제나 `signed_out` 이다. 세션을 주지 않으면 비공개 값은 만들어지지도, 남지도 않는다.
 *  - `setSession()` 은 이미 발급된 세션(예: 기존 Google 로그인)을 받아 기억할 뿐, 로그인을 수행하지 않는다.
 *  - `expire()`·`signOut()` 은 비공개 메모리를 지우고 구독자(화면)에게 알린다.
 *  - 네트워크·저장(localStorage/RTDB)·DOM 접근이 없다. 값은 프로세스 메모리에만 있고 지우면 사라진다.
 *
 * 비밀값(토큰·비밀번호·키)은 이 모듈에 넣지 않는다. 세션 만료 판단에 필요한 것은
 * `expiresAt`(ISO 문자열 또는 epoch ms)과 `uid`(식별자)뿐이다.
 */

export const AUTH_STATE = Object.freeze({
  SIGNED_OUT: 'signed_out',
  PENDING: 'pending',
  SIGNED_IN: 'signed_in',
  EXPIRED: 'expired'
});

export const AUTH_CLEAR_REASON = Object.freeze({
  SIGN_OUT: 'signed_out',
  TOKEN_EXPIRED: 'token_expired',
  SESSION_REVOKED: 'session_revoked',
  MANUAL: 'manual'
});

const isFiniteTime = (value) => {
  if (value === null || value === undefined) return null;
  const ms = typeof value === 'number' ? value : Date.parse(String(value));
  return Number.isFinite(ms) ? ms : null;
};

export function createAuthLifecycleGate({ clock = () => Date.now(), onClear } = {}) {
  const listeners = new Set();
  const privateStore = new Map();

  let state = AUTH_STATE.SIGNED_OUT;
  let uid = null;
  let expiresAt = null;
  let reason = null;
  let changedAt = clock();
  let clearCount = 0;

  function snapshot() {
    return Object.freeze({
      state,
      signedIn: state === AUTH_STATE.SIGNED_IN,
      uid,
      reason,
      changedAt,
      expiresAt,
      hasPrivate: privateStore.size > 0,
      privateKeys: Object.freeze([...privateStore.keys()]),
      clearCount
    });
  }

  function emit() {
    const view = snapshot();
    for (const fn of listeners) {
      try { fn(view); } catch (_) { /* 구독자 오류는 게이트를 멈추지 않는다 */ }
    }
    return view;
  }

  /** 비공개 메모리를 지운다. 지운 뒤에는 어떤 경로로도 값을 되살릴 수 없다. */
  function clearPrivate(nextState, nextReason) {
    const had = privateStore.size;
    privateStore.clear();
    state = nextState;
    reason = nextReason;
    uid = null;
    expiresAt = null;
    changedAt = clock();
    clearCount += 1;
    if (typeof onClear === 'function') {
      try { onClear({ state, reason, clearedKeys: had }); } catch (_) { /* noop */ }
    }
    return emit();
  }

  return Object.freeze({
    /** 세션 시작(이미 인증된 세션을 넘겨받는 경로). 로그인을 수행하지 않는다. */
    setSession({ uid: nextUid, expiresAt: nextExpiry = null } = {}) {
      if (typeof nextUid !== 'string' || nextUid.trim() === '') {
        throw new Error('INVALID_SESSION');
      }
      const ms = isFiniteTime(nextExpiry);
      const now = clock();
      if (ms !== null && ms <= now) {
        return clearPrivate(AUTH_STATE.EXPIRED, AUTH_CLEAR_REASON.TOKEN_EXPIRED);
      }
      state = AUTH_STATE.SIGNED_IN;
      uid = nextUid;
      expiresAt = ms;
      reason = null;
      changedAt = now;
      return emit();
    },

    /** 인증 진행 중 표시(값 없음). 세션이 오기 전까지 비공개 값은 금지. */
    markPending() {
      if (state === AUTH_STATE.SIGNED_IN) return snapshot();
      state = AUTH_STATE.PENDING;
      reason = null;
      changedAt = clock();
      return emit();
    },

    /** 만료. 기본 사유는 토큰 만료이며, 비공개 메모리와 uid 를 함께 지운다. */
    expire(nextReason = AUTH_CLEAR_REASON.TOKEN_EXPIRED) {
      return clearPrivate(AUTH_STATE.EXPIRED, nextReason);
    },

    signOut() {
      return clearPrivate(AUTH_STATE.SIGNED_OUT, AUTH_CLEAR_REASON.SIGN_OUT);
    },

    /** 만료 시각을 지나면 스스로 만료 처리한다(주기 호출용). */
    checkExpiry(now = clock()) {
      if (state !== AUTH_STATE.SIGNED_IN || expiresAt === null) return snapshot();
      if (expiresAt <= now) return clearPrivate(AUTH_STATE.EXPIRED, AUTH_CLEAR_REASON.TOKEN_EXPIRED);
      return snapshot();
    },

    /** 비공개 값 보관 — 로그인 상태에서만 허용한다. */
    setPrivate(key, value) {
      if (state !== AUTH_STATE.SIGNED_IN) throw new Error('AUTH_REQUIRED');
      privateStore.set(String(key), value);
      return snapshot();
    },

    /** 비공개 값 조회 — 로그인 상태가 아니면 언제나 null. */
    getPrivate(key) {
      if (state !== AUTH_STATE.SIGNED_IN) return null;
      return privateStore.has(String(key)) ? privateStore.get(String(key)) : null;
    },

    clearPrivateCache() {
      return clearPrivate(state === AUTH_STATE.SIGNED_IN ? AUTH_STATE.SIGNED_OUT : state, AUTH_CLEAR_REASON.MANUAL);
    },

    state: snapshot,
    subscribe(fn) {
      if (typeof fn !== 'function') throw new Error('INVALID_LISTENER');
      listeners.add(fn);
      return () => listeners.delete(fn);
    }
  });
}
