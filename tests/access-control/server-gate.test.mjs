/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 서버 측 검증과의 일관성 (기존 MASTER-INTEGRATION 인증 모듈 재사용)
 *
 * 화면 판정(이 과업)과 서버 판정(`integration/auth/id-token.mjs`·`private-gate.mjs`)이
 * **같은 토큰·같은 허용 목록**에서 같은 결론을 내는지 확인합니다.
 * 실제 토큰·실제 키는 쓰지 않고, 테스트용 RSA 키로 Firebase ID 토큰과 같은 형식을 만듭니다.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import {
  emailHash,
  importJwks,
  verifyIdToken,
  AUTH_CODE
} from '../../integration/auth/id-token.mjs';
import {
  createPrivateAccess,
  privateSnapshot,
  publicBoundaryReport
} from '../../integration/auth/private-gate.mjs';
import { createAllowlist, evaluatePrincipal } from '../../integration/access-control/policy.mjs';
import { FIREBASE_PUBLIC_CONFIG } from '../../integration/access-control/config.mjs';

const PROJECT = FIREBASE_PUBLIC_CONFIG.projectId;
const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
const ALLOWED_EMAIL = 'allowed.owner@example.test';
const ALLOWED_HASH = emailHash(ALLOWED_EMAIL);

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-kid', use: 'sig', alg: 'RS256' };
const keys = importJwks({ keys: [jwk] });

const b64 = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value), 'utf8')
  .toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function sign(payload) {
  const header = b64({ alg: 'RS256', kid: 'test-kid', typ: 'JWT' });
  const body = b64(payload);
  const signature = crypto.sign('RSA-SHA256', Buffer.from(`${header}.${body}`, 'utf8'), privateKey)
    .toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${header}.${body}.${signature}`;
}

const claims = (overrides = {}) => ({
  iss: `https://securetoken.google.com/${PROJECT}`,
  aud: PROJECT,
  sub: 'uid-allowed-1',
  iat: Math.floor(NOW / 1000) - 30,
  exp: Math.floor(NOW / 1000) + 3600,
  auth_time: Math.floor(NOW / 1000) - 60,
  email: ALLOWED_EMAIL,
  email_verified: true,
  ...overrides
});

const allowlistPrefix = createAllowlist([ALLOWED_HASH.slice(0, 32)]);

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('SG-01 서버 검증기는 같은 토큰을 통과시킨다(허용 목록 32자)', () => {
  const token = sign(claims());
  const verified = verifyIdToken({
    token, projectId: PROJECT, keys, now: NOW, allowedEmailHashes: [ALLOWED_HASH.slice(0, 32)]
  });
  assert.equal(verified.ok, true, verified.code);
  assert.equal(verified.principal.uid, 'uid-allowed-1');
});

test('SG-02 화면 판정과 서버 판정이 같은 결론을 낸다', () => {
  const cases = [
    { label: '허용 계정', payload: claims(), serverOk: true, clientOk: true },
    { label: '미허용 계정', payload: claims({ email: 'stranger@example.test' }), serverOk: false, clientOk: false },
    { label: '이메일 미검증', payload: claims({ email_verified: false }), serverOk: false, clientOk: false },
    { label: '만료 토큰', payload: claims({ exp: Math.floor(NOW / 1000) - 3600 }), serverOk: false, clientOk: false },
    { label: '다른 대상(aud)', payload: claims({ aud: 'other-project' }), serverOk: false, clientOk: false }
  ];
  for (const item of cases) {
    const server = verifyIdToken({
      token: sign(item.payload), projectId: PROJECT, keys, now: NOW, allowedEmailHashes: [ALLOWED_HASH.slice(0, 32)]
    });
    const client = evaluatePrincipal({
      user: { uid: item.payload.sub, email: item.payload.email || '', emailVerified: item.payload.email_verified === true },
      claims: item.payload,
      allowlist: allowlistPrefix,
      projectId: PROJECT,
      now: NOW
    });
    assert.equal(server.ok, item.serverOk, `${item.label}: 서버 판정`);
    assert.equal(client.ok, item.clientOk, `${item.label}: 화면 판정`);
  }
});

test('SG-03 같은 서명 키로 검증된 주체만 비공개 스냅샷을 만든다', () => {
  let clock = NOW;
  const access = createPrivateAccess({
    projectId: PROJECT,
    allowedEmailHashes: [ALLOWED_HASH.slice(0, 32)],
    keys,
    now: () => clock
  });
  const bridge = {
    snapshot: (options) => ({ audience: options.audience, mandalart: options.audience === 'private' ? { goals: 64 } : null })
  };

  const locked = privateSnapshot(bridge, access);
  assert.equal(locked.status, 'AUTH_REQUIRED');
  assert.equal(locked.snapshot, null, '로그인 전에는 값이 없습니다');

  const denied = access.signIn(sign(claims({ email: 'stranger@example.test' })));
  assert.equal(denied.ok, false);
  assert.equal(denied.code, AUTH_CODE.EMAIL_NOT_ALLOWED);
  assert.equal(privateSnapshot(bridge, access).snapshot, null);

  const allowed = access.signIn(sign(claims()));
  assert.equal(allowed.ok, true, allowed.code);
  const open = privateSnapshot(bridge, access);
  assert.equal(open.status, 'OK');
  assert.deepEqual(open.snapshot, { audience: 'private', mandalart: { goals: 64 } });

  // 로그아웃하면 즉시 닫힌다
  access.signOut();
  assert.equal(access.authorize(), false);
  assert.equal(privateSnapshot(bridge, access).status, 'AUTH_REQUIRED');

  // 만료 시각이 지나면 스스로 닫힌다
  assert.equal(access.signIn(sign(claims())).ok, true);
  clock = NOW + 2 * 3600 * 1000;
  assert.equal(access.authorize(), false);
  assert.equal(privateSnapshot(bridge, access).status, 'AUTH_REQUIRED');
});

test('SG-04 공개 경로에는 값이 없다(이중 경계)', () => {
  const bridge = {
    snapshot: (options) => ({
      audience: options.audience,
      demo: null,
      connection: { status: 'pending' },
      contract: { version: '1.0.0' },
      data: options.audience === 'private' ? { value: 1 } : null,
      buildings: [{ id: 'hq', value: null, amount: null, progress: null }]
    })
  };
  const report = publicBoundaryReport(bridge);
  assert.equal(report.ok, true, JSON.stringify(report.leaks));
});

test('SG-05 화면 판정 실패 코드도 서버 코드 체계와 어긋나지 않는다', () => {
  const list = createAllowlist([ALLOWED_HASH.slice(0, 32)]);
  const clientDenied = evaluatePrincipal({
    user: { uid: 'x', email: 'stranger@example.test', emailVerified: true },
    claims: claims({ email: 'stranger@example.test' }),
    allowlist: list, projectId: PROJECT, now: NOW
  });
  const serverDenied = verifyIdToken({
    token: sign(claims({ email: 'stranger@example.test' })),
    projectId: PROJECT, keys, now: NOW, allowedEmailHashes: [ALLOWED_HASH.slice(0, 32)]
  });
  assert.equal(clientDenied.code, serverDenied.code, '거부 이유가 같아야 운영 점검이 쉽습니다');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`VILLAGE-ACCESS-SERVER: ALL ${count} TEST GROUPS PASSED`);
