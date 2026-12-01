/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 접근 판정 (순수 함수 — 네트워크·DOM·저장 없음)
 *
 * 두 단계
 *  1) **로그인 + 허용 계정**: Firebase ID 토큰 클레임(서명 검증은 서버/`integration/auth`)의
 *     `email_verified`·`aud`·`iss`·`exp`·이메일 해시 허용목록을 확인합니다.
 *  2) **소유자 스코프**: 허용 계정이어도 개인 전용 영역(만다라트·수익·주식·Life House)은
 *     소유자 UID/해시만 통과합니다.
 *
 * 원칙
 *  - 화면 숨김은 인증이 아닙니다. 이 판정은 **값을 만들지 않을지**를 정합니다.
 *  - 애매하면 전부 **거부**합니다(해시 불가·클레임 없음·소유자 미설정).
 *  - 개인정보를 돌려주지 않습니다. principal 에는 이메일 원문이 없고 UID·해시 앞자리·만료만 있습니다.
 */

import { ALLOWED_EMAIL_SHA256_PREFIX, AREA_ALIASES, OWNER_SCOPE_PLACEHOLDER, PRIVATE_AREA_IDS, SHARED_AREA_IDS } from './config.mjs';
import { HASH_PREFIX_LENGTH, hashEmailSync, hashPrefix, normalizeEmail } from './hash.mjs';

const nodeHash = hashEmailSync;

/** 이 모듈의 거부·상태 코드(계약 코드와 별개). 계약 코드로 바꾸려면 `toContractCode` 를 씁니다. */
export const ACCESS_CODE = Object.freeze({
  OK: 'OK',
  TOKEN_MISSING: 'TOKEN_MISSING',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  TOKEN_TIMEOUT: 'TOKEN_TIMEOUT',
  TOKEN_UNAVAILABLE: 'TOKEN_UNAVAILABLE',
  SUBJECT_MISSING: 'SUBJECT_MISSING',
  EMAIL_NOT_ALLOWED: 'EMAIL_NOT_ALLOWED',
  EMAIL_NOT_VERIFIED: 'EMAIL_NOT_VERIFIED',
  HASH_UNAVAILABLE: 'HASH_UNAVAILABLE',
  ISSUER_MISMATCH: 'ISSUER_MISMATCH',
  AUDIENCE_MISMATCH: 'AUDIENCE_MISMATCH',
  INVALID_ALLOWLIST: 'INVALID_ALLOWLIST',
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  OWNER_SCOPE_UNCONFIGURED: 'OWNER_SCOPE_UNCONFIGURED',
  OWNER_SCOPE_DENIED: 'OWNER_SCOPE_DENIED',
  UNKNOWN_AREA: 'UNKNOWN_AREA'
});

/** 접근 상태(화면용). 포로리 파사드의 `authState().state` 와 이름을 맞춥니다. */
export const ACCESS_STATE = Object.freeze({
  SIGNED_OUT: 'signed_out',
  PENDING: 'pending',
  SIGNED_IN: 'signed_in',
  DENIED: 'denied',
  EXPIRED: 'expired',
  ERROR: 'error'
});

export const CLEAR_REASON = Object.freeze({
  SIGN_OUT: 'signed_out',
  TOKEN_EXPIRED: 'token_expired',
  SESSION_REVOKED: 'session_revoked',
  ACCOUNT_SWITCH: 'account_switch',
  DENIED: 'not_allowed',
  MANUAL: 'manual'
});

/** 계약에 등록된 코드로만 밖에 나갑니다(계약 코드 목록을 늘리지 않음). */
const CONTRACT_CODE_MAP = Object.freeze({
  [ACCESS_CODE.OK]: null,
  [ACCESS_CODE.TOKEN_MISSING]: 'AUTH_REQUIRED',
  [ACCESS_CODE.TOKEN_EXPIRED]: 'TOKEN_EXPIRED',
  [ACCESS_CODE.TOKEN_TIMEOUT]: 'AUTH_REQUIRED',
  [ACCESS_CODE.TOKEN_UNAVAILABLE]: 'AUTH_REQUIRED',
  [ACCESS_CODE.SUBJECT_MISSING]: 'SUBJECT_MISSING',
  [ACCESS_CODE.EMAIL_NOT_ALLOWED]: 'EMAIL_NOT_ALLOWED',
  [ACCESS_CODE.EMAIL_NOT_VERIFIED]: 'EMAIL_NOT_VERIFIED',
  [ACCESS_CODE.HASH_UNAVAILABLE]: 'EMAIL_NOT_ALLOWED',
  [ACCESS_CODE.ISSUER_MISMATCH]: 'ISSUER_MISMATCH',
  [ACCESS_CODE.AUDIENCE_MISMATCH]: 'AUDIENCE_MISMATCH',
  [ACCESS_CODE.INVALID_ALLOWLIST]: 'INTERNAL_ERROR',
  [ACCESS_CODE.AUTH_REQUIRED]: 'AUTH_REQUIRED',
  [ACCESS_CODE.OWNER_SCOPE_UNCONFIGURED]: 'AUTH_REQUIRED',
  [ACCESS_CODE.OWNER_SCOPE_DENIED]: 'UID_NOT_ALLOWED',
  [ACCESS_CODE.UNKNOWN_AREA]: 'INTERNAL_ERROR'
});

export function toContractCode(code) {
  if (code === null || code === undefined) return null;
  return Object.hasOwn(CONTRACT_CODE_MAP, code) ? CONTRACT_CODE_MAP[code] : 'INTERNAL_ERROR';
}

const HEX = /^[0-9a-f]+$/i;

/**
 * 허용 목록 — 해시 앞 32자(또는 64자 전체)만 받습니다.
 * 형식이 틀리면 만들어지지 않습니다(잘못된 목록으로 열리는 사고 방지).
 */
export function createAllowlist(prefixes = ALLOWED_EMAIL_SHA256_PREFIX) {
  if (!Array.isArray(prefixes) || prefixes.length === 0) throw new Error(ACCESS_CODE.INVALID_ALLOWLIST);
  const normalized = prefixes.map((value) => {
    const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
    if ((text.length !== HASH_PREFIX_LENGTH && text.length !== 64) || !HEX.test(text)) {
      throw new Error(ACCESS_CODE.INVALID_ALLOWLIST);
    }
    return text;
  });
  const set = new Set(normalized);
  return Object.freeze({
    size: set.size,
    prefixes: Object.freeze([...set]),
    has(emailHash) {
      if (typeof emailHash !== 'string' || emailHash === '') return false;
      const value = emailHash.trim().toLowerCase();
      const prefix = value.length >= HASH_PREFIX_LENGTH ? value.slice(0, HASH_PREFIX_LENGTH) : null;
      if (prefix === null) return false;
      for (const candidate of set) {
        if (candidate.length === HASH_PREFIX_LENGTH ? candidate === prefix : candidate === value) return true;
      }
      return false;
    }
  });
}

/**
 * 소유자 스코프 — 개인 전용 영역의 2단계 관문.
 * UID 와 이메일 해시 중 **설정된 것 하나만 맞아도** 통과합니다. 설정이 하나도 없으면 통과 불가.
 */
export function createOwnerScope({ uid = OWNER_SCOPE_PLACEHOLDER.uid, emailHashPrefix = OWNER_SCOPE_PLACEHOLDER.emailHashPrefix } = {}) {
  const cleanUid = typeof uid === 'string' && uid.trim() !== '' ? uid.trim() : null;
  const cleanHash = typeof emailHashPrefix === 'string' && emailHashPrefix.trim() !== ''
    ? emailHashPrefix.trim().toLowerCase()
    : null;
  const configured = cleanUid !== null || cleanHash !== null;
  return Object.freeze({
    configured,
    hasUid: cleanUid !== null,
    hasEmailHash: cleanHash !== null,
    status() {
      return Object.freeze({ configured, hasUid: cleanUid !== null, hasEmailHash: cleanHash !== null });
    },
    allows(principal) {
      if (!configured || !principal || typeof principal !== 'object') return false;
      if (cleanUid !== null && principal.uid === cleanUid) return true;
      if (cleanHash !== null && typeof principal.emailHashPrefix === 'string') {
        const prefix = principal.emailHashPrefix.toLowerCase();
        return cleanHash.length === HASH_PREFIX_LENGTH ? prefix === cleanHash : prefix.startsWith(cleanHash);
      }
      return false;
    }
  });
}

/**
 * 로그인한 사용자의 클레임을 판정합니다.
 *
 * @param {object} input
 * @param {{uid?:string,email?:string,emailVerified?:boolean}} [input.user] Firebase User(요약)
 * @param {object} [input.claims] `getIdTokenResult().claims`
 * @param {object} [input.allowlist] `createAllowlist()` 결과
 * @param {string} [input.projectId]
 * @param {number} [input.now]
 * @param {number} [input.skewSec=60]
 * @param {string|null} [input.emailHash] 미리 계산한 해시(없으면 동기 해시 사용)
 * @param {boolean} [input.canHash=true] 해시 수단이 있는지(브라우저에서 subtle 없음 등)
 */
export function evaluatePrincipal({
  user = null,
  claims = null,
  allowlist = null,
  projectId,
  now = Date.now(),
  skewSec = 60,
  emailHash = null,
  canHash = true
} = {}) {
  if (!user || typeof user !== 'object' || typeof user.uid !== 'string' || user.uid.trim() === '') {
    return Object.freeze({ ok: false, code: ACCESS_CODE.TOKEN_MISSING, principal: null });
  }
  if (typeof projectId !== 'string' || projectId.trim() === '') {
    return Object.freeze({ ok: false, code: ACCESS_CODE.AUDIENCE_MISMATCH, principal: null });
  }

  const source = claims && typeof claims === 'object' ? claims : {};
  const expiresAt = Number.isFinite(source.exp) ? source.exp : null;
  const issuedAt = Number.isFinite(source.iat) ? source.iat : null;
  const nowSec = Math.floor(now / 1000);
  const skew = Number.isFinite(skewSec) ? Math.max(0, skewSec) : 60;

  if (expiresAt !== null && nowSec > expiresAt + skew) {
    return Object.freeze({ ok: false, code: ACCESS_CODE.TOKEN_EXPIRED, principal: null });
  }
  if (typeof source.iss === 'string' && source.iss !== `https://securetoken.google.com/${projectId}`) {
    return Object.freeze({ ok: false, code: ACCESS_CODE.ISSUER_MISMATCH, principal: null });
  }
  if (typeof source.aud === 'string' && source.aud !== projectId) {
    return Object.freeze({ ok: false, code: ACCESS_CODE.AUDIENCE_MISMATCH, principal: null });
  }
  if (issuedAt !== null && issuedAt > nowSec + skew) {
    return Object.freeze({ ok: false, code: ACCESS_CODE.TOKEN_UNAVAILABLE, principal: null });
  }

  // 이메일 확인 — 클레임을 우선하고, 없으면 User 객체 값(둘 다 없으면 거부).
  const verified = typeof source.email_verified === 'boolean' ? source.email_verified : user.emailVerified === true;
  if (verified !== true) {
    return Object.freeze({ ok: false, code: ACCESS_CODE.EMAIL_NOT_VERIFIED, principal: null });
  }

  const email = normalizeEmail(source.email || user.email);
  if (email === '') {
    return Object.freeze({ ok: false, code: ACCESS_CODE.EMAIL_NOT_ALLOWED, principal: null });
  }
  if (!canHash) {
    return Object.freeze({ ok: false, code: ACCESS_CODE.HASH_UNAVAILABLE, principal: null });
  }

  let hash = emailHash;
  if (typeof hash !== 'string' || hash === '') {
    try {
      hash = nodeHash(email);
    } catch {
      hash = null;
    }
  }
  if (typeof hash !== 'string' || hash.length < HASH_PREFIX_LENGTH) {
    return Object.freeze({ ok: false, code: ACCESS_CODE.HASH_UNAVAILABLE, principal: null });
  }

  const list = allowlist || createAllowlist();
  if (!list.has(hash)) {
    return Object.freeze({ ok: false, code: ACCESS_CODE.EMAIL_NOT_ALLOWED, principal: null });
  }

  const principal = Object.freeze({
    uid: user.uid,
    emailHashPrefix: hashPrefix(hash),
    emailVerified: true,
    issuedAt,
    expiresAt: expiresAt === null ? null : expiresAt * 1000
  });

  return Object.freeze({ ok: true, code: ACCESS_CODE.OK, principal });
}

/** 정규화된 영역 이름. 별칭(stocks→investment, life→lifehouse) 흡수. */
export function normalizeArea(area) {
  if (typeof area !== 'string') return null;
  const key = area.trim().toLowerCase();
  if (key === '') return null;
  if (AREA_ALIASES[key]) return AREA_ALIASES[key];
  if (PRIVATE_AREA_IDS.includes(key) || SHARED_AREA_IDS.includes(key)) return key;
  return null;
}

export function isPrivateArea(area) {
  const key = normalizeArea(area);
  return key !== null && PRIVATE_AREA_IDS.includes(key);
}

/**
 * 2단계 접근 판정 — 영역 단위.
 * @param {string} area
 * @param {{principal?:object|null, ownerScope?:object|null, state?:string}} context
 */
export function canAccessArea(area, { principal = null, ownerScope = null, state = ACCESS_STATE.SIGNED_IN } = {}) {
  const key = normalizeArea(area);
  if (key === null) return Object.freeze({ allowed: false, code: ACCESS_CODE.UNKNOWN_AREA, area: null, private: false });
  if (state !== ACCESS_STATE.SIGNED_IN || !principal) {
    return Object.freeze({ allowed: false, code: ACCESS_CODE.AUTH_REQUIRED, area: key, private: PRIVATE_AREA_IDS.includes(key) });
  }
  if (!PRIVATE_AREA_IDS.includes(key)) {
    return Object.freeze({ allowed: true, code: ACCESS_CODE.OK, area: key, private: false });
  }
  if (!ownerScope || typeof ownerScope.allows !== 'function') {
    return Object.freeze({ allowed: false, code: ACCESS_CODE.OWNER_SCOPE_UNCONFIGURED, area: key, private: true });
  }
  if (!ownerScope.configured) {
    return Object.freeze({ allowed: false, code: ACCESS_CODE.OWNER_SCOPE_UNCONFIGURED, area: key, private: true });
  }
  return ownerScope.allows(principal)
    ? Object.freeze({ allowed: true, code: ACCESS_CODE.OK, area: key, private: true })
    : Object.freeze({ allowed: false, code: ACCESS_CODE.OWNER_SCOPE_DENIED, area: key, private: true });
}

/** 허용 계정에 열린 영역 목록(개인 전용은 소유자만 포함). */
export function allowedAreas({ principal = null, ownerScope = null, state = ACCESS_STATE.SIGNED_IN } = {}) {
  const all = [...SHARED_AREA_IDS, ...PRIVATE_AREA_IDS];
  return Object.freeze(all.filter((area) => canAccessArea(area, { principal, ownerScope, state }).allowed));
}

