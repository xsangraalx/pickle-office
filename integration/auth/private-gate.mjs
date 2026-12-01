/**
 * MASTER-INTEGRATION | 비공개 접근 게이트 (세션 = 검증된 ID 토큰)
 *
 * 흐름
 *   브라우저: Google 로그인(Firebase Auth) → ID 토큰
 *        │  HTTPS (Authorization: Bearer …)
 *        ▼
 *   서버/워커: verifyIdToken(서명·발급자·대상·만료·이메일·허용 목록)
 *        │  통과한 주체만
 *        ▼
 *   이 게이트: 만료 시각에 묶인 동기 authorize() → Data 브리지 비공개 경로
 *
 * 원칙
 *  - 화면 숨김은 인증이 아닙니다. 이 게이트를 통과하지 못하면 **값 자체를 만들지 않습니다.**
 *  - 인증 실패 시 공개 스냅샷으로 조용히 내려가지 않습니다(그건 값이 없는 게 아니라 '모름'과 섞입니다).
 *    대신 `AUTH_REQUIRED` 상태와 이유 코드만 돌려줍니다.
 *  - 네트워크를 스스로 부르지 않습니다. 토큰·키는 호출자가 넘깁니다.
 */

import { AUTH_CODE, createSessionGate, verifyIdToken } from './id-token.mjs';

export const GATE_VERSION = '1.0.0';

export function createPrivateAccess({
  projectId,
  allowedEmailHashes = [],
  keys = null,
  now = () => Date.now(),
  clockSkewSec = 60,
  ttlMs = null
} = {}) {
  const gate = createSessionGate({ now, ttlMs });
  let lastCode = AUTH_CODE.AUTH_REQUIRED;

  function signIn(token, options = {}) {
    const verification = verifyIdToken({
      token,
      projectId,
      keys: options.keys ?? keys,
      now: now(),
      clockSkewSec,
      allowedEmailHashes,
      includeEmail: options.includeEmail === true
    });
    if (!verification.ok) {
      gate.revoke();
      lastCode = verification.code;
      return verification;
    }
    gate.activate(verification);
    lastCode = null;
    return verification;
  }

  return Object.freeze({
    signIn,
    signOut: gate.revoke,
    authorize: gate.authorize,
    session: gate.current,
    status() {
      return Object.freeze({
        authenticated: gate.authorize(),
        code: gate.authorize() ? null : lastCode,
        version: GATE_VERSION
      });
    }
  });
}

/**
 * 비공개 스냅샷을 게이트 뒤에서만 만듭니다.
 * @param {{snapshot:function, contractView?:function}} bridge Data 브리지
 * @param {object} access createPrivateAccess 결과
 * @param {{clock?:function}} [options]
 */
export function privateSnapshot(bridge, access, { clock = () => Date.now() } = {}) {
  if (!access || typeof access.authorize !== 'function' || access.authorize() !== true) {
    return Object.freeze({
      status: 'AUTH_REQUIRED',
      code: AUTH_CODE.AUTH_REQUIRED,
      snapshot: null,
      requestedAt: new Date(clock()).toISOString()
    });
  }
  const snapshot = bridge.snapshot({ audience: 'private' });
  return Object.freeze({
    status: 'OK',
    code: null,
    snapshot,
    requestedAt: new Date(clock()).toISOString()
  });
}

/**
 * 공개 스냅샷은 게이트와 무관하게 값이 없어야 합니다(이중 경계 확인용).
 * 공개 경로에 값이 하나라도 있으면 `PUBLIC_LEAK` 으로 알립니다.
 */
export function publicBoundaryReport(bridge) {
  const snapshot = bridge.snapshot({ audience: 'public' });
  const leaks = [];
  const visit = (node, path) => {
    if (node === null || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      const here = `${path}.${key}`;
      if (key === 'demo' || key === 'connection' || key === 'contract') continue;
      if (key === 'data' && value !== null) leaks.push(here);
      if ((key === 'value' || key === 'amount' || key === 'progress') && value !== null) leaks.push(here);
      visit(value, here);
    }
  };
  visit(snapshot, '$');
  return Object.freeze({ ok: leaks.length === 0, leaks, audience: 'public' });
}
