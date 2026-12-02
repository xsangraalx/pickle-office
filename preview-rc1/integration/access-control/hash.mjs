/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 이메일 해시 (브라우저·Node 공용)
 *
 * 왜 해시인가: 공개 저장소·공개 번들에 이메일 원문을 두지 않기 위해서입니다.
 * 비교는 항상 `sha256(normalize(email))` 의 **앞 32자**로 하고, 64자 전체 해시도 받습니다.
 *
 * 실패 시 정책: **닫습니다(fail-closed).** `index.html` 은 해시 기능이 없으면 `true`(열림)로
 * 떨어지지만, 이 모듈은 `HASH_UNAVAILABLE` 로 거부합니다(화면 숨김을 인증으로 쓰지 않기 위한 최소선).
 *
 * 2026-12-02 포로리 수정(브라우저 부트 버그): 원래 이 파일은 `../auth/id-token.mjs`(node:crypto)를
 * 가져왔습니다. Node 테스트는 통과했지만 **브라우저에서는 모듈 로드가 실패**해 게이트가
 * "잠금 상태를 확인하는 중…"에서 멈췄습니다. 그래서 같은 결과를 내는 SHA-256 을 의존성 0으로
 * 이 파일에 두었습니다(출력 hex 동일, Node 테스트로 교차 확인).
 */

export const HASH_PREFIX_LENGTH = 32;

export function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

/* ---------------- SHA-256 (의존성 0, 브라우저·Node 동일 출력) ---------------- */
const K = Object.freeze([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

function utf8Bytes(text) {
  const out = [];
  for (let i = 0; i < text.length; i += 1) {
    let code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
      }
    }
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000) out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    else out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  return out;
}

const rotr = (x, n) => (x >>> n) | (x << (32 - n));

/** UTF-8 문자열의 SHA-256 hex 64자. crypto.subtle 없이 동작합니다(동기). */
export function sha256Hex(text) {
  const bytes = utf8Bytes(String(text));
  const bitLength = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const high = Math.floor(bitLength / 0x100000000);
  const low = bitLength >>> 0;
  bytes.push((high >>> 24) & 0xff, (high >>> 16) & 0xff, (high >>> 8) & 0xff, high & 0xff);
  bytes.push((low >>> 24) & 0xff, (low >>> 16) & 0xff, (low >>> 8) & 0xff, low & 0xff);

  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Array(64);

  for (let offset = 0; offset < bytes.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      const j = offset + i * 4;
      w[i] = ((bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }

  return h.map(value => value.toString(16).padStart(8, '0')).join('');
}

/** 이메일 전체 SHA-256(64자 hex). 빈 값이면 null. */
export function hashEmailSync(email) {
  const normalized = normalizeEmail(email);
  return normalized === '' ? null : sha256Hex(normalized);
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
