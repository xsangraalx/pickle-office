/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 이메일 해시 (브라우저·Node 공용)
 *
 * 왜 해시인가: 공개 저장소·공개 번들에 이메일 원문을 두지 않기 위해서입니다.
 * 비교는 항상 `sha256(normalize(email))` 의 **앞 32자**로 하고, 64자 전체 해시도 받습니다.
 *
 * 실패 시 정책: **닫습니다(fail-closed).** `index.html` 은 해시 기능이 없으면 `true`(열림)로
 * 떨어지지만, 이 모듈은 `HASH_UNAVAILABLE` 로 거부합니다(화면 숨김을 인증으로 쓰지 않기 위한 최소선).
 */

import { emailHash as nodeEmailHash, normalizeEmail as nodeNormalizeEmail } from '../auth/id-token.mjs';

export const HASH_PREFIX_LENGTH = 32;

export function normalizeEmail(email) {
  return nodeNormalizeEmail(email);
}

/** 동기 해시(Node 전용 경로). 브라우저 번들에서는 `hashEmailWeb` 을 씁니다. */
export function hashEmailSync(email) {
  return nodeEmailHash(email);
}

/** 앞 32자(화면·allowlist 비교 형식). */
export function hashPrefix(emailHash) {
  return typeof emailHash === 'string' && emailHash.length >= HASH_PREFIX_LENGTH
    ? emailHash.slice(0, HASH_PREFIX_LENGTH)
    : null;
}

/**
 * WebCrypto 로 이메일 해시를 만듭니다(브라우저·Node 20 공용, 추가 의존성 0).
 * @param {string} email
 * @param {{subtle?: object}} [env] 기본값은 `globalThis.crypto`
 * @returns {Promise<string|null>} 64자 hex, 실패 시 null(호출자가 거부 판단)
 */
export async function hashEmailWeb(email, env = globalThis.crypto) {
  const normalized = normalizeEmail(email);
  if (normalized === '') return null;
  const subtle = env && env.subtle;
  if (!subtle || typeof subtle.digest !== 'function') return null;
  try {
    const bytes = new TextEncoder().encode(normalized);
    const digest = await subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}
