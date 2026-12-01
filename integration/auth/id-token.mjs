/**
 * MASTER-INTEGRATION | Firebase ID 토큰 **서버 측** 검증 (추가 비용 0원)
 *
 * 목적: 브라우저가 보낸 Google 로그인(Firebase Auth) ID 토큰을 서버가 직접 검증합니다.
 * 화면 숨김은 인증이 아닙니다. 이 모듈은 UI 와 무관하게 토큰의 서명·발급자·대상·만료·
 * 이메일 검증 여부·허용 목록을 확인하고, 통과한 주체(principal)만 돌려줍니다.
 *
 * 왜 이 방식인가
 *  - Firebase Auth 는 이미 쓰고 있고 추가 비용이 없습니다(Spark).
 *  - 토큰 검증에 필요한 공개키는 Google 이 공개 JWKS 로 제공합니다(무료, 키 교체 자동).
 *  - node:crypto 만 쓰므로 새 패키지·유료 API 가 없습니다.
 *
 * 하지 않는 것
 *  - 토큰을 만들어 발급하지 않습니다(발급은 Firebase Auth).
 *  - 네트워크를 스스로 호출하지 않습니다. JWKS 는 `fetchJwks` 로 넘겨받습니다.
 *  - 이메일 원문을 기본으로 돌려주지 않습니다(해시만). 필요한 곳에서만 명시적으로 켭니다.
 */

import crypto from 'node:crypto';

export const TOKEN_VERSION = '1.0.0';

/** Firebase ID 토큰의 공개키(JWKS). 공개 URL 이며 비밀이 아닙니다. */
export const FIREBASE_JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

export const AUTH_CODE = Object.freeze({
  TOKEN_MISSING: 'TOKEN_MISSING',
  TOKEN_MALFORMED: 'TOKEN_MALFORMED',
  TOKEN_INVALID: 'TOKEN_INVALID',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  TOKEN_NOT_YET_VALID: 'TOKEN_NOT_YET_VALID',
  ALG_NOT_ALLOWED: 'ALG_NOT_ALLOWED',
  KID_UNKNOWN: 'KID_UNKNOWN',
  ISSUER_MISMATCH: 'ISSUER_MISMATCH',
  AUDIENCE_MISMATCH: 'AUDIENCE_MISMATCH',
  SUBJECT_MISSING: 'SUBJECT_MISSING',
  EMAIL_NOT_VERIFIED: 'EMAIL_NOT_VERIFIED',
  EMAIL_NOT_ALLOWED: 'EMAIL_NOT_ALLOWED',
  JWKS_UNAVAILABLE: 'JWKS_UNAVAILABLE',
  AUTH_REQUIRED: 'AUTH_REQUIRED'
});

const b64urlToBuffer = value => Buffer.from(String(value).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const decodeJson = value => {
  try {
    return JSON.parse(b64urlToBuffer(value).toString('utf8'));
  } catch {
    return null;
  }
};

/** 이메일 정규화(대소문자·앞뒤 공백). 저장·비교는 항상 이 값으로 합니다. */
export function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

/** SHA-256 전체 해시(hex 64자). 화면은 앞 32자만 들고 있습니다(코드 규칙). */
export function emailHash(email) {
  const normalized = normalizeEmail(email);
  return normalized === '' ? null : crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

/**
 * 해시 허용 목록과 비교합니다. 화면·규칙의 32자 접두사와 64자 전체 해시를 모두 받습니다.
 * @param {string} email
 * @param {Iterable<string>} hashes
 */
export function isAllowedEmailHash(email, hashes) {
  const full = emailHash(email);
  if (full === null) return false;
  for (const candidate of hashes) {
    if (typeof candidate !== 'string') continue;
    const value = candidate.trim().toLowerCase();
    if (value.length === 64 ? value === full : value.length === 32 ? full.startsWith(value) : false) return true;
  }
  return false;
}

/**
 * JWKS(JSON Web Key Set) 문자열을 kid → KeyObject 로 바꿉니다.
 * @param {string|object} jwks
 */
export function importJwks(jwks) {
  let parsed = jwks;
  if (typeof jwks === 'string') {
    try {
      parsed = JSON.parse(jwks);
    } catch {
      return null;
    }
  }
  if (!parsed || !Array.isArray(parsed.keys) || parsed.keys.length === 0) return null;
  const keys = new Map();
  for (const jwk of parsed.keys) {
    if (!jwk || typeof jwk !== 'object' || jwk.kty !== 'RSA' || typeof jwk.kid !== 'string') continue;
    if (jwk.alg && jwk.alg !== 'RS256') continue;
    try {
      keys.set(jwk.kid, crypto.createPublicKey({ key: jwk, format: 'jwk' }));
    } catch {
      // 읽을 수 없는 키는 건너뜁니다(전체를 죽이지 않음).
    }
  }
  return keys.size ? keys : null;
}

/**
 *서명·클레임을 검증합니다. 예외를 던지지 않고 `{ ok, code }` 를 돌려줍니다.
 *
 * @param {object} options
 * @param {string} options.token        `Authorization: Bearer <token>` 의 토큰
 * @param {string} options.projectId    Firebase 프로젝트 ID (예: 발급자·대상)
 * @param {Map|object|string} options.keys  importJwks 결과(또는 JWKS 원문)
 * @param {number} [options.now]        현재 epoch ms (테스트 고정용)
 * @param {number} [options.clockSkewSec=60]
 * @param {string[]} [options.allowedEmailHashes]  비어 있으면 EMAIL_NOT_ALLOWED
 * @param {boolean} [options.includeEmail=false]
 */
export function verifyIdToken({
  token,
  projectId,
  keys,
  now = Date.now(),
  clockSkewSec = 60,
  allowedEmailHashes = [],
  includeEmail = false
} = {}) {
  if (typeof token !== 'string' || token.trim() === '') return { ok: false, code: AUTH_CODE.TOKEN_MISSING };
  if (typeof projectId !== 'string' || projectId.trim() === '') return { ok: false, code: AUTH_CODE.TOKEN_INVALID };

  const parts = token.trim().split('.');
  if (parts.length !== 3) return { ok: false, code: AUTH_CODE.TOKEN_MALFORMED };

  const header = decodeJson(parts[0]);
  const payload = decodeJson(parts[1]);
  if (!header || !payload) return { ok: false, code: AUTH_CODE.TOKEN_MALFORMED };

  if (header.alg !== 'RS256') return { ok: false, code: AUTH_CODE.ALG_NOT_ALLOWED };
  if (typeof header.kid !== 'string' || header.kid === '') return { ok: false, code: AUTH_CODE.KID_UNKNOWN };

  const keyMap = keys instanceof Map ? keys : importJwks(keys);
  if (!keyMap) return { ok: false, code: AUTH_CODE.JWKS_UNAVAILABLE };
  const publicKey = keyMap.get(header.kid);
  if (!publicKey) return { ok: false, code: AUTH_CODE.KID_UNKNOWN };

  const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');
  let verified = false;
  try {
    verified = crypto.verify('RSA-SHA256', signingInput, publicKey, b64urlToBuffer(parts[2]));
  } catch {
    verified = false;
  }
  if (!verified) return { ok: false, code: AUTH_CODE.TOKEN_INVALID };

  const nowSec = Math.floor(now / 1000);
  const skew = Number.isFinite(clockSkewSec) ? Math.max(0, clockSkewSec) : 60;

  if (payload.iss !== `https://securetoken.google.com/${projectId}`) return { ok: false, code: AUTH_CODE.ISSUER_MISMATCH };
  if (payload.aud !== projectId) return { ok: false, code: AUTH_CODE.AUDIENCE_MISMATCH };

  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) return { ok: false, code: AUTH_CODE.TOKEN_INVALID };
  if (nowSec > payload.exp + skew) return { ok: false, code: AUTH_CODE.TOKEN_EXPIRED };
  if (typeof payload.iat !== 'number' || !Number.isFinite(payload.iat)) return { ok: false, code: AUTH_CODE.TOKEN_INVALID };
  if (payload.iat > nowSec + skew) return { ok: false, code: AUTH_CODE.TOKEN_NOT_YET_VALID };

  if (typeof payload.sub !== 'string' || payload.sub.trim() === '' || payload.sub.length > 128) {
    return { ok: false, code: AUTH_CODE.SUBJECT_MISSING };
  }

  if (payload.email_verified !== true) return { ok: false, code: AUTH_CODE.EMAIL_NOT_VERIFIED };

  const allowed = Array.isArray(allowedEmailHashes) ? allowedEmailHashes : [];
  if (allowed.length === 0 || !isAllowedEmailHash(payload.email, allowed)) {
    return { ok: false, code: AUTH_CODE.EMAIL_NOT_ALLOWED };
  }

  const principal = {
    uid: payload.sub,
    emailHash: emailHash(payload.email),
    emailVerified: true,
    authTime: typeof payload.auth_time === 'number' ? payload.auth_time : null,
    issuedAt: payload.iat,
    expiresAt: payload.exp
  };
  if (includeEmail) principal.email = normalizeEmail(payload.email);

  return Object.freeze({ ok: true, code: null, principal: Object.freeze(principal) });
}

/**
 * JWKS 를 받아오는 기본 구현(무료 공개 URL). 네트워크 실패는 `null` 로 답합니다.
 * 서버(워커)에서만 씁니다. 브라우저 코드에서는 부르지 않습니다.
 */
export async function fetchJwks(url = FIREBASE_JWKS_URL, { fetchImpl = globalThis.fetch, timeoutMs = 8000 } = {}) {
  if (typeof fetchImpl !== 'function') return null;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const response = await fetchImpl(url, { signal: controller?.signal });
    if (!response || !response.ok) return null;
    const body = await response.text();
    return importJwks(body) ? body : null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * 검증된 주체에만 열리는 동기 `authorize()` 게이트.
 *
 * Data 브리지의 `authorize` 는 동기 콜백입니다. 그래서 토큰 검증(비동기)을 먼저 끝내고
 * **그 주체·그 만료 시각에 묶인** 콜백만 넘깁니다. 토큰이 없거나 만료되면 즉시 false 입니다.
 * boolean `authenticated: true` 같은 값은 인증으로 받지 않습니다.
 */
export function createSessionGate({ now = () => Date.now(), ttlMs = null } = {}) {
  let session = null;

  return Object.freeze({
    /** @param {{ok:boolean, code:string|null, principal?:object}} verification */
    activate(verification) {
      if (!verification || verification.ok !== true || !verification.principal) {
        session = null;
        return false;
      }
      const at = now();
      const expiresAt = Number.isFinite(verification.principal.expiresAt)
        ? verification.principal.expiresAt * 1000
        : at + (Number.isFinite(ttlMs) ? ttlMs : 0);
      session = Object.freeze({
        principal: verification.principal,
        activatedAt: new Date(at).toISOString(),
        expiresAt: Number.isFinite(expiresAt) ? expiresAt : at
      });
      return true;
    },
    authorize() {
      if (!session) return false;
      return now() < session.expiresAt;
    },
    current() {
      return session ? { ...session } : null;
    },
    revoke() {
      session = null;
    }
  });
}
