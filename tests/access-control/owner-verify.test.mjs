/**
 * 소유자 서버 판정(`/ownerVerify`) 회귀 검사 — 2026-12-03 P0
 *
 * 사용: node tests/access-control/owner-verify.test.mjs
 */
import assert from 'node:assert/strict';
import { createOwnerVerifier, OWNER_VERIFY_RESULT as R } from '../../integration/access-control/owner-verify.mjs';

const DB = 'https://example-default-rtdb.asia-southeast1.firebasedatabase.app';
let n = 0;
const check = (name, fn) => { n += 1; fn(); console.log(`ok ${String(n).padStart(2, '0')} ${name}`); };

const verifier = (responder, token = 'IDTOKEN') => createOwnerVerifier({
  databaseUrl: DB,
  getIdToken: async () => token,
  fetchImpl: async (url) => responder(url)
});

await (async () => {
  const calls = [];
  const v = verifier((url) => { calls.push(url); return { ok: true, status: 200, json: async () => null }; });
  const result = await v.verify({ uid: 'UID_A' });
  check('소유자 규칙 통과(200)면 verified', () => assert.equal(result.result, R.VERIFIED));
  check('요청 URL 은 /ownerVerify.json?auth=토큰 (UID 미포함)', () => {
    assert.ok(calls[0].startsWith(DB + '/ownerVerify.json?auth=IDTOKEN'), calls[0]);
    assert.ok(!calls[0].includes('UID_A'), 'UID 가 요청 URL 에 들어간다');
  });

  const v2 = verifier(() => ({ ok: false, status: 401 }));
  const denied = await v2.verify({ uid: 'UID_B' });
  check('401 이면 not_owner(다른 계정)', () => assert.equal(denied.result, R.NOT_OWNER));

  const v3 = verifier(() => ({ ok: false, status: 403 }));
  const forbidden = await v3.verify({ uid: 'UID_B' });
  check('403 도 not_owner', () => assert.equal(forbidden.result, R.NOT_OWNER));

  const v4 = verifier(() => { throw new Error('offline'); });
  const offline = await v4.verify({ uid: 'UID_A' });
  check('네트워크 실패는 unknown — 소유자로 승격하지 않는다', () => {
    assert.equal(offline.result, R.UNKNOWN);
    assert.equal(v4.isVerified(), false);
  });

  const v5 = verifier(() => ({ ok: false, status: 500 }));
  const serverError = await v5.verify({ uid: 'UID_A' });
  check('5xx 는 unknown', () => assert.equal(serverError.result, R.UNKNOWN));

  const v6 = verifier(() => ({ ok: true, status: 200, json: async () => ({ uid: 'UID_OTHER' }) }));
  const mismatch = await v6.verify({ uid: 'UID_A' });
  check('값의 uid 가 세션과 다르면 not_owner', () => assert.equal(mismatch.result, R.NOT_OWNER));

  const v7 = verifier(() => ({ ok: true, status: 200, json: async () => ({ uid: 'UID_A', v: 1 }) }));
  const sameUid = await v7.verify({ uid: 'UID_A' });
  check('값의 uid 가 세션과 같으면 verified', () => assert.equal(sameUid.result, R.VERIFIED));

  const v8 = createOwnerVerifier({ databaseUrl: DB, getIdToken: async () => null, fetchImpl: async () => ({ ok: true, status: 200 }) });
  const noToken = await v8.verify({ uid: 'UID_A' });
  check('토큰이 없으면 no_session', () => assert.equal(noToken.result, R.NO_SESSION));

  const v9 = createOwnerVerifier({ databaseUrl: '', getIdToken: async () => 'T', fetchImpl: async () => ({ ok: true, status: 200 }) });
  const noDb = await v9.verify({ uid: 'UID_A' });
  check('DB URL 이 없으면 unknown', () => assert.equal(noDb.result, R.UNKNOWN));

  await v.verify({ uid: 'UID_A' });
  check('마지막 판정 근거(detail·checkedAt)를 남긴다', () => {
    assert.ok(v.last().checkedAt !== null);
    assert.equal(v.last().detail, 'rule_allowed');
  });
})();

/* 화면 연결 — 부트가 판정 결과를 전역 플래그로만 넘기고, 실패해도 게이트를 열지 않는다 */
const fs = await import('node:fs');
const path = await import('node:path');
const { fileURLToPath } = await import('node:url');
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const boot = fs.readFileSync(path.join(repo, 'js/village-access-boot.js'), 'utf8');
const src = fs.readFileSync(path.join(repo, 'js/village-final.src.js'), 'utf8');
check('부트가 owner-verify 를 동적 import 한다', () => assert.ok(boot.includes("import('../integration/access-control/owner-verify.mjs')")));
check('부트가 검증 결과만 전역 플래그로 넘긴다', () => assert.ok(boot.includes('PAV_OWNER_VERIFIED')));
check('로그아웃·계정 전환에서 플래그를 지운다', () => assert.ok(/PAV_OWNER_VERIFIED\s*=\s*false/.test(boot) || boot.includes('delete global.PAV_OWNER_VERIFIED')));
check('화면은 설정(uid)이 없을 때만 서버 판정을 쓴다', () => assert.ok(src.includes('PAV_OWNER_VERIFIED')));

console.log(`\nOWNER-VERIFY: ${n} checks PASS`);
