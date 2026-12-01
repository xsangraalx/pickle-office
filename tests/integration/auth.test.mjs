/**
 * MASTER-INTEGRATION | 서버 측 인증 검증 (합성 키·합성 토큰만)
 *
 * 실제 Google 계정·실제 비밀키는 쓰지 않습니다. 테스트용 RSA 키를 만들어
 * Firebase ID 토큰과 같은 형식으로 서명하고, 검증기가 **서명·발급자·대상·만료·
 * 이메일 검증·허용 목록**을 모두 확인하는지 고정합니다.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  AUTH_CODE,
  emailHash,
  isAllowedEmailHash,
  importJwks,
  verifyIdToken,
  createSessionGate,
  normalizeEmail,
  FIREBASE_JWKS_URL
} from '../../integration/auth/id-token.mjs';
import { createPrivateAccess, privateSnapshot, publicBoundaryReport } from '../../integration/auth/private-gate.mjs';
import { createVillageDataBridge } from '../../modules/data/village-bridge.mjs';
import { createSyntheticDataset } from '../../modules/data/validation.mjs';

const PROJECT = 'demo-project';
const NOW = Date.UTC(2026, 11, 1, 3, 0, 0); // 2026-12-01 12:00 KST
const EMAIL = 'Owner@Example.Test';
const ALLOWED = emailHash(EMAIL);

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-kid', use: 'sig', alg: 'RS256' };
const keys = importJwks({ keys: [jwk] });

const b64 = value => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value), 'utf8')
  .toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function sign(payload, { kid = 'test-kid', alg = 'RS256', key = privateKey } = {}) {
  const header = b64({ alg, kid, typ: 'JWT' });
  const body = b64(payload);
  const signature = alg === 'none' ? '' : crypto.sign('RSA-SHA256', Buffer.from(`${header}.${body}`, 'utf8'), key).toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${header}.${body}.${signature}`;
}

const baseClaims = () => ({
  iss: `https://securetoken.google.com/${PROJECT}`,
  aud: PROJECT,
  sub: 'uid-1234567890',
  iat: Math.floor(NOW / 1000) - 30,
  exp: Math.floor(NOW / 1000) + 3600,
  auth_time: Math.floor(NOW / 1000) - 60,
  email: EMAIL,
  email_verified: true
});

const verify = (token, overrides = {}) => verifyIdToken({
  token,
  projectId: PROJECT,
  keys,
  now: NOW,
  allowedEmailHashes: [ALLOWED],
  ...overrides
});

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('AUTH-01 정상 토큰 — 서명·클레임·이메일 허용', () => {
  const result = verify(sign(baseClaims()));
  assert.equal(result.ok, true, result.code ?? '');
  assert.equal(result.code, null);
  assert.equal(result.principal.uid, 'uid-1234567890');
  assert.equal(result.principal.emailHash, ALLOWED);
  assert.equal(result.principal.emailVerified, true);
  assert.equal(result.principal.expiresAt, baseClaims().exp);
  assert.equal('email' in result.principal, false, '기본은 이메일 원문을 돌려주지 않음');
});

test('AUTH-02 includeEmail 을 켤 때만 원문을 돌려준다', () => {
  const result = verify(sign(baseClaims()), { includeEmail: true });
  assert.equal(result.ok, true);
  assert.equal(result.principal.email, 'owner@example.test');
});

test('AUTH-03 32자 접두사 해시도 허용 목록으로 인정한다', () => {
  assert.equal(ALLOWED.length, 64);
  assert.equal(isAllowedEmailHash(EMAIL.toLowerCase(), [ALLOWED.slice(0, 32)]), true);
  assert.equal(isAllowedEmailHash('other@example.test', [ALLOWED.slice(0, 32)]), false);
  const result = verify(sign(baseClaims()), { allowedEmailHashes: [ALLOWED.slice(0, 32)] });
  assert.equal(result.ok, true);
  assert.equal(normalizeEmail(' Owner@Example.Test '), 'owner@example.test');
});

test('AUTH-04 토큰 없음·형식 오류', () => {
  assert.equal(verify('').code, AUTH_CODE.TOKEN_MISSING);
  assert.equal(verify(undefined).code, AUTH_CODE.TOKEN_MISSING);
  assert.equal(verify('abc').code, AUTH_CODE.TOKEN_MALFORMED);
  assert.equal(verify('a.b.c').code, AUTH_CODE.TOKEN_MALFORMED);
  assert.equal(verify(sign(baseClaims()), { projectId: '' }).code, AUTH_CODE.TOKEN_INVALID);
});

test('AUTH-05 alg none·HS256 거부', () => {
  assert.equal(verify(sign(baseClaims(), { alg: 'none' })).code, AUTH_CODE.ALG_NOT_ALLOWED);
  const header = b64({ alg: 'HS256', kid: 'test-kid', typ: 'JWT' });
  const body = b64(baseClaims());
  const mac = crypto.createHmac('sha256', 'secret').update(`${header}.${body}`).digest('base64url');
  assert.equal(verify(`${header}.${body}.${mac}`).code, AUTH_CODE.ALG_NOT_ALLOWED);
});

test('AUTH-06 모르는 kid·서명 변조 거부', () => {
  assert.equal(verify(sign(baseClaims(), { kid: 'other-kid' })).code, AUTH_CODE.KID_UNKNOWN);
  const token = sign(baseClaims());
  const [header, body, signature] = token.split('.');
  const tamperedPayload = b64({ ...baseClaims(), sub: 'attacker' });
  assert.equal(verify(`${header}.${tamperedPayload}.${signature}`).code, AUTH_CODE.TOKEN_INVALID);
  assert.equal(verify(`${header}.${body}.${signature.slice(0, -4)}AAAA`).code, AUTH_CODE.TOKEN_INVALID);
  assert.equal(verifyIdToken({ token, projectId: PROJECT, keys: null, now: NOW, allowedEmailHashes: [ALLOWED] }).code, AUTH_CODE.JWKS_UNAVAILABLE);
});

test('AUTH-07 만료·미래 발급·발급자·대상 불일치', () => {
  const expired = sign({ ...baseClaims(), iat: Math.floor(NOW / 1000) - 7200, exp: Math.floor(NOW / 1000) - 600 });
  assert.equal(verify(expired).code, AUTH_CODE.TOKEN_EXPIRED);
  const future = sign({ ...baseClaims(), iat: Math.floor(NOW / 1000) + 600 });
  assert.equal(verify(future).code, AUTH_CODE.TOKEN_NOT_YET_VALID);
  assert.equal(verify(sign({ ...baseClaims(), iss: 'https://securetoken.google.com/other' })).code, AUTH_CODE.ISSUER_MISMATCH);
  assert.equal(verify(sign({ ...baseClaims(), aud: 'other-project' })).code, AUTH_CODE.AUDIENCE_MISMATCH);
  assert.equal(verify(sign({ ...baseClaims(), exp: 'tomorrow' })).code, AUTH_CODE.TOKEN_INVALID);
  assert.equal(verify(sign({ ...baseClaims(), sub: '' })).code, AUTH_CODE.SUBJECT_MISSING);
  assert.equal(verify(sign({ ...baseClaims(), sub: 'x'.repeat(200) })).code, AUTH_CODE.SUBJECT_MISSING);
});

test('AUTH-08 이메일 미검증·허용 목록 밖 계정 거부', () => {
  assert.equal(verify(sign({ ...baseClaims(), email_verified: false })).code, AUTH_CODE.EMAIL_NOT_VERIFIED);
  assert.equal(verify(sign({ ...baseClaims(), email_verified: 'true' })).code, AUTH_CODE.EMAIL_NOT_VERIFIED);
  assert.equal(verify(sign({ ...baseClaims(), email: 'stranger@example.test' })).code, AUTH_CODE.EMAIL_NOT_ALLOWED);
  assert.equal(verify(sign(baseClaims()), { allowedEmailHashes: [] }).code, AUTH_CODE.EMAIL_NOT_ALLOWED);
  assert.equal(verify(sign({ ...baseClaims(), email: undefined })).code, AUTH_CODE.EMAIL_NOT_ALLOWED);
});

test('AUTH-09 세션 게이트 — 검증된 주체·만료 시각에 묶인다', () => {
  let clock = NOW;
  const gate = createSessionGate({ now: () => clock });
  assert.equal(gate.authorize(), false, '처음엔 닫혀 있음');
  assert.equal(gate.activate({ ok: false, code: AUTH_CODE.TOKEN_INVALID }), false);
  assert.equal(gate.authorize(), false);
  assert.equal(gate.activate({ ok: true, principal: { uid: 'u', expiresAt: Math.floor(NOW / 1000) + 60 } }), true);
  assert.equal(gate.authorize(), true);
  assert.equal(gate.current().principal.uid, 'u');
  clock = NOW + 61 * 1000;
  assert.equal(gate.authorize(), false, '토큰 만료 뒤에는 닫힌다');
  gate.activate({ ok: true, principal: { uid: 'u', expiresAt: Math.floor(NOW / 1000) + 3600 } });
  gate.revoke();
  assert.equal(gate.authorize(), false);
});

test('AUTH-10 비공개 게이트 — 인증 전에는 값 자체를 만들지 않는다', () => {
  const bridge = createVillageDataBridge({ dataset: createSyntheticDataset(2027), now: NOW });
  const access = createPrivateAccess({ projectId: PROJECT, allowedEmailHashes: [ALLOWED], keys, now: () => NOW });

  const before = privateSnapshot(bridge, access, { clock: () => NOW });
  assert.equal(before.status, 'AUTH_REQUIRED');
  assert.equal(before.code, AUTH_CODE.AUTH_REQUIRED);
  assert.equal(before.snapshot, null);
  assert.equal(access.status().authenticated, false);

  assert.equal(access.signIn(sign(baseClaims())).ok, true);
  assert.equal(access.status().authenticated, true);
  const after = privateSnapshot(bridge, access, { clock: () => NOW });
  assert.equal(after.status, 'OK');
  assert.ok(after.snapshot);

  access.signOut();
  assert.equal(privateSnapshot(bridge, access, { clock: () => NOW }).status, 'AUTH_REQUIRED');

  const denied = createPrivateAccess({ projectId: PROJECT, allowedEmailHashes: [ALLOWED], keys, now: () => NOW });
  assert.equal(denied.signIn(sign({ ...baseClaims(), email: 'stranger@example.test' })).code, AUTH_CODE.EMAIL_NOT_ALLOWED);
  assert.equal(denied.status().code, AUTH_CODE.EMAIL_NOT_ALLOWED);
  assert.equal(denied.authorize(), false);

  const expiredAccess = createPrivateAccess({ projectId: PROJECT, allowedEmailHashes: [ALLOWED], keys, now: () => NOW + 7200 * 1000 });
  assert.equal(expiredAccess.signIn(sign(baseClaims())).code, AUTH_CODE.TOKEN_EXPIRED);
});

test('AUTH-11 공개 경계 — 인증과 무관하게 공개 스냅샷에는 값이 없다', () => {
  const bridge = createVillageDataBridge({
    dataset: createSyntheticDataset(2027),
    now: NOW,
    authorize: () => true,
    connections: { blog: 'connected' },
    blogReport: { published: 12 }
  });
  const report = publicBoundaryReport(bridge);
  assert.equal(report.ok, true, JSON.stringify(report.leaks));
  assert.equal(report.leaks.length, 0);
});

test('AUTH-12 공개키 주소는 고정 공개 URL 이다(비밀 아님)', () => {
  assert.equal(FIREBASE_JWKS_URL, 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`PRIVATE-AUTH: ALL ${count} TEST GROUPS PASSED`);
