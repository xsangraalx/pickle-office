/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 허용 계정 정책 승계 + 로그인 판정
 *
 * 확인하는 것
 *  - 허용 목록이 `index.html`(운영 대시보드)과 **같은 값**인가(두 곳이 갈라지면 로그인이 어긋난다)
 *  - 해시 앞 32자만으로 비교하는가, 이메일 원문은 결과에 남지 않는가
 *  - 비로그인·미허용·이메일 미검증·만료·다른 프로젝트 토큰을 **모두 거부**하는가
 *  - 해시 수단이 없을 때 **열지 않고 닫는가**(index.html 의 fail-open 과 다른 점)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ALLOWED_EMAIL_SHA256_PREFIX,
  ALLOWLIST_SOURCE,
  FIREBASE_PROJECT_ID
} from '../../integration/access-control/config.mjs';
import {
  ACCESS_CODE,
  createAllowlist,
  createOwnerScope,
  evaluatePrincipal,
  toContractCode
} from '../../integration/access-control/policy.mjs';
import { hashEmailSync, hashPrefix, normalizeEmail } from '../../integration/access-control/hash.mjs';
import { isRegisteredErrorCode } from '../../contracts/shared-contract.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
const PROJECT = FIREBASE_PROJECT_ID;
const ALLOWED_EMAIL = 'allowed.owner@example.test';
const ALLOWED_HASH = hashEmailSync(ALLOWED_EMAIL);

const user = (overrides = {}) => ({ uid: 'uid-allowed-1', email: ALLOWED_EMAIL, emailVerified: true, ...overrides });
const claims = (overrides = {}) => ({
  iss: `https://securetoken.google.com/${PROJECT}`,
  aud: PROJECT,
  sub: 'uid-allowed-1',
  iat: Math.floor(NOW / 1000) - 30,
  exp: Math.floor(NOW / 1000) + 3600,
  email: ALLOWED_EMAIL,
  email_verified: true,
  ...overrides
});

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('AC-01 허용 목록이 index.html 과 같은 값이다(승계 확인)', () => {
  const html = fs.readFileSync(path.join(repo, ALLOWLIST_SOURCE.file), 'utf8');
  const match = /const ALLOWED_EMAIL_SHA256 = \[([^\]]*)\];/.exec(html);
  assert.ok(match, 'index.html 에서 허용 목록을 찾지 못했습니다');
  const values = match[1].split(',').map((item) => item.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
  assert.deepEqual(values, [...ALLOWED_EMAIL_SHA256_PREFIX], '허용 목록이 index.html 과 다릅니다');
  assert.equal(values.length, 3);
  for (const value of values) assert.match(value, /^[0-9a-f]{32}$/, 'SHA-256 앞 32자 hex 여야 합니다');
});

test('AC-02 허용 목록에 이메일 원문·UID 가 없다', () => {
  const serialized = JSON.stringify(ALLOWED_EMAIL_SHA256_PREFIX);
  assert.equal(/@/.test(serialized), false);
  for (const value of ALLOWED_EMAIL_SHA256_PREFIX) assert.equal(value.length, 32);
});

test('AC-03 잘못된 허용 목록은 만들어지지 않는다', () => {
  for (const bad of [[], ['zz'.repeat(16)], ['abc'], [123], null]) {
    assert.throws(() => createAllowlist(bad), /INVALID_ALLOWLIST/);
  }
});

test('AC-04 해시 앞 32자·전체 64자 모두 비교한다', () => {
  const list = createAllowlist([ALLOWED_HASH.slice(0, 32)]);
  assert.equal(list.has(ALLOWED_HASH), true, '64자 전체 해시도 통과해야 합니다');
  assert.equal(list.has(ALLOWED_HASH.slice(0, 32)), true);
  assert.equal(list.has('bb'.repeat(32)), false);
  assert.equal(list.has(''), false);
  assert.equal(list.has(null), false);
  assert.equal(list.has('short'), false);
});

test('AC-05 정상 계정 — 통과하되 이메일 원문을 돌려주지 않는다', () => {
  const list = createAllowlist([ALLOWED_HASH.slice(0, 32)]);
  const result = evaluatePrincipal({
    user: user(), claims: claims(), allowlist: list, projectId: PROJECT, now: NOW
  });
  assert.equal(result.ok, true, result.code);
  assert.equal(result.code, ACCESS_CODE.OK);
  assert.equal(result.principal.uid, 'uid-allowed-1');
  assert.equal(result.principal.emailHashPrefix, ALLOWED_HASH.slice(0, 32));
  assert.equal('email' in result.principal, false, '이메일 원문은 principal 에 없어야 합니다');
  assert.equal(result.principal.expiresAt, claims().exp * 1000);
});

test('AC-06 비로그인 — TOKEN_MISSING 으로 거부', () => {
  for (const empty of [null, {}, { uid: '' }, { uid: '   ' }]) {
    const result = evaluatePrincipal({ user: empty, claims: claims(), projectId: PROJECT, now: NOW });
    assert.equal(result.ok, false);
    assert.equal(result.code, ACCESS_CODE.TOKEN_MISSING);
  }
});

test('AC-07 허용 목록 밖 계정 — EMAIL_NOT_ALLOWED', () => {
  const list = createAllowlist([ALLOWED_HASH.slice(0, 32)]);
  const result = evaluatePrincipal({
    user: user({ email: 'stranger@example.test' }),
    claims: claims({ email: 'stranger@example.test' }),
    allowlist: list, projectId: PROJECT, now: NOW
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, ACCESS_CODE.EMAIL_NOT_ALLOWED);
});

test('AC-08 이메일 미검증 계정 — EMAIL_NOT_VERIFIED', () => {
  const list = createAllowlist([ALLOWED_HASH.slice(0, 32)]);
  const result = evaluatePrincipal({
    user: user({ emailVerified: false }),
    claims: claims({ email_verified: false }),
    allowlist: list, projectId: PROJECT, now: NOW
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, ACCESS_CODE.EMAIL_NOT_VERIFIED);
  // 클레임이 없고 User 객체만 false 여도 거부
  const result2 = evaluatePrincipal({
    user: user({ emailVerified: false }), claims: null, allowlist: list, projectId: PROJECT, now: NOW
  });
  assert.equal(result2.code, ACCESS_CODE.EMAIL_NOT_VERIFIED);
});

test('AC-09 만료·다른 프로젝트·다른 발급자 — 거부', () => {
  const list = createAllowlist([ALLOWED_HASH.slice(0, 32)]);
  const expired = evaluatePrincipal({
    user: user(), claims: claims({ exp: Math.floor(NOW / 1000) - 3600 }), allowlist: list, projectId: PROJECT, now: NOW
  });
  assert.equal(expired.code, ACCESS_CODE.TOKEN_EXPIRED);
  const wrongAud = evaluatePrincipal({
    user: user(), claims: claims({ aud: 'other-project' }), allowlist: list, projectId: PROJECT, now: NOW
  });
  assert.equal(wrongAud.code, ACCESS_CODE.AUDIENCE_MISMATCH);
  const wrongIss = evaluatePrincipal({
    user: user(), claims: claims({ iss: 'https://securetoken.google.com/other-project' }), allowlist: list, projectId: PROJECT, now: NOW
  });
  assert.equal(wrongIss.code, ACCESS_CODE.ISSUER_MISMATCH);
});

test('AC-10 해시 수단이 없으면 연다(fail-open) 대신 닫는다', () => {
  const list = createAllowlist([ALLOWED_HASH.slice(0, 32)]);
  const result = evaluatePrincipal({
    user: user(), claims: claims(), allowlist: list, projectId: PROJECT, now: NOW, canHash: false
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, ACCESS_CODE.HASH_UNAVAILABLE);
});

test('AC-11 이메일이 아예 없으면 거부', () => {
  const list = createAllowlist([ALLOWED_HASH.slice(0, 32)]);
  const result = evaluatePrincipal({
    user: { uid: 'u-1', email: '', emailVerified: true },
    claims: claims({ email: '' }), allowlist: list, projectId: PROJECT, now: NOW
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, ACCESS_CODE.EMAIL_NOT_ALLOWED);
});

test('AC-12 거부 코드는 계약에 등록된 코드로만 밖에 나간다', () => {
  const codes = Object.values(ACCESS_CODE);
  for (const code of codes) {
    const mapped = toContractCode(code);
    if (mapped === null) continue;
    assert.equal(isRegisteredErrorCode(mapped), true, `${code} → ${mapped} 가 계약 코드가 아닙니다`);
  }
  assert.equal(toContractCode(ACCESS_CODE.EMAIL_NOT_ALLOWED), 'EMAIL_NOT_ALLOWED');
  assert.equal(toContractCode(ACCESS_CODE.OWNER_SCOPE_DENIED), 'UID_NOT_ALLOWED');
  assert.equal(toContractCode(ACCESS_CODE.OK), null);
  assert.equal(toContractCode('NOT_A_CODE'), 'INTERNAL_ERROR');
});

test('AC-13 이메일 정규화·해시 접두사 규칙', () => {
  assert.equal(normalizeEmail('  Owner@Example.TEST '), 'owner@example.test');
  assert.equal(hashPrefix('a'.repeat(64)), 'a'.repeat(32));
  assert.equal(hashPrefix('abc'), null);
});

test('AC-14 소유자 스코프는 설정 전 아무도 통과시키지 않는다', () => {
  const scope = createOwnerScope();
  assert.equal(scope.configured, false);
  assert.equal(scope.allows({ uid: 'any', emailHashPrefix: ALLOWED_HASH.slice(0, 32) }), false);
  const uidScope = createOwnerScope({ uid: 'owner-uid' });
  assert.equal(uidScope.allows({ uid: 'owner-uid' }), true);
  assert.equal(uidScope.allows({ uid: 'other-uid' }), false);
  /* 2026-12-03 확정 — 소유자는 UID 단일. 이메일 해시로는 스코프가 설정되지도, 통과하지도 않는다. */
  const hashScope = createOwnerScope({ emailHashPrefix: ALLOWED_HASH.slice(0, 32) });
  assert.equal(hashScope.configured, false);
  assert.equal(hashScope.allows({ uid: 'x', emailHashPrefix: ALLOWED_HASH.slice(0, 32) }), false);
  assert.equal(createOwnerScope({ uid: 'owner-uid' }).allows({ uid: 'x', emailHashPrefix: ALLOWED_HASH.slice(0, 32) }), false);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`VILLAGE-ACCESS-ALLOWLIST: ALL ${count} TEST GROUPS PASSED`);
