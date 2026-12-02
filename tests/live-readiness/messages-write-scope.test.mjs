/**
 * FINAL-K02 | 메시지 단위 쓰기 권한 규칙안 검사 (2026-12-02 꼬미 협업 반영)
 *
 *  1) 부모 `/messages/.write` 를 없애고 `/messages/$msgId/.write` 로 내린다
 *  2) 신규 생성 — 허용 3계정 + `senderId:'boss'` + `authorUid === auth.uid`
 *  3) 수정·삭제 — 작성자 본인(`data.authorUid === auth.uid`)만
 *  4) `authorUid` 없는 기존 메시지는 보존(수정·삭제 불가)
 *  5) `sender`↔`senderId` 짝은 스키마 정합성 검사일 뿐 — 직원 발신자는 서비스 계정 경로로 분리
 *  6) `DELETE /messages.json`(대화 전체 삭제)은 부모 쓰기 제거로 차단
 *  7) 규칙 JSON 과 로컬 검사기가 같은 표에서 나온다(드리프트 없음)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  IMMUTABLE_MESSAGE_FIELDS,
  buildMessagesWriteExpression,
  buildMessagesWriteScopeFragment,
  buildMessagesWriteScopeProposal,
  checkClearAll,
  checkWriteScope
} from '../../integration/live-readiness/rules.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const EMAILS = ['<ALLOWED_EMAIL_1>', '<ALLOWED_EMAIL_2>', '<ALLOWED_EMAIL_3>'];
const OWNER_UID = 'uid-owner-0001';
const OTHER_UID = 'uid-owner-0002';
const authFor = (email, uid, overrides = {}) => ({ email, uid, emailVerified: true, allowedEmails: EMAILS, ...overrides });

const AUTH = authFor(EMAILS[0], OWNER_UID);
const AUTH_SECOND = authFor(EMAILS[1], OTHER_UID);
const OUTSIDER = authFor('<NOT_ALLOWED_EMAIL>', 'uid-outsider');
const NOW = 1796175600000;

const message = (overrides = {}) => ({
  sender: '대표님',
  senderId: 'boss',
  target: '@꼬미',
  mentions: ['@꼬미'],
  text: '@꼬미 예시 지시',
  createdAt: NOW,
  createdAtISO: '2026-12-02T09:40:00.000Z',
  status: 'pending',
  room: 'pickle-office',
  v: 1,
  authorUid: OWNER_UID,
  ...overrides
});

/* ---------------- 1. 생성 ---------------- */
test('W-01 허용 계정은 authorUid 를 남겨 새 지시를 쓸 수 있다', () => {
  const result = checkWriteScope({ auth: AUTH, existing: null, next: message() });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.reason, 'CREATE_BY_ALLOWED');
});

test('W-02 authorUid 가 없거나 남의 UID 면 거부한다', () => {
  const missing = message();
  delete missing.authorUid;
  assert.equal(checkWriteScope({ auth: AUTH, existing: null, next: missing }).reason, 'AUTHOR_UID_MISMATCH');
  assert.equal(checkWriteScope({ auth: AUTH, existing: null, next: message({ authorUid: OTHER_UID }) }).reason, 'AUTHOR_UID_MISMATCH');
});

test('W-03 브라우저는 직원 이름(senderId)으로 쓰지 못한다 — 직원은 워커 경로', () => {
  const staff = message({ sender: '꼬미', senderId: 'kkoomi', authorUid: OWNER_UID });
  const result = checkWriteScope({ auth: AUTH, existing: null, next: staff });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'BROWSER_SENDER_MUST_BE_BOSS');
});

test('W-04 허용 밖 계정·미인증은 거부한다', () => {
  assert.equal(checkWriteScope({ auth: OUTSIDER, existing: null, next: message() }).reason, 'EMAIL_NOT_ALLOWED');
  assert.equal(checkWriteScope({ auth: authFor(EMAILS[0], OWNER_UID, { emailVerified: false }), existing: null, next: message() }).reason, 'UNAUTHENTICATED');
  assert.equal(checkWriteScope({ auth: null, existing: null, next: message() }).reason, 'UNAUTHENTICATED');
  assert.equal(checkWriteScope({ auth: authFor(EMAILS[0], ''), existing: null, next: message() }).reason, 'UID_MISSING');
});

test('W-05 필드 어휘·길이는 규칙과 같은 표로 검사한다', () => {
  const badStatus = checkWriteScope({ auth: AUTH, existing: null, next: message({ status: 'hacked' }) });
  assert.equal(badStatus.ok, false);
  assert.equal(badStatus.reason, 'FIELD_INVALID');
  const badTarget = checkWriteScope({ auth: AUTH, existing: null, next: message({ target: '@엉뚱', mentions: ['@엉뚱'] }) });
  assert.equal(badTarget.ok, false);
  const tooLong = checkWriteScope({ auth: AUTH, existing: null, next: message({ text: 'x'.repeat(5001) }) });
  assert.equal(tooLong.ok, false);
  assert.ok(tooLong.failures.some(failure => failure.field === 'text'));
  assert.equal(checkWriteScope({ auth: AUTH, existing: null, next: message({ createdAt: 'now' }) }).reason, 'CREATED_AT_REQUIRED');
});

/* ---------------- 2. 수정 ---------------- */
test('W-06 작성자는 자기 메시지의 상태·재시도를 바꿀 수 있다', () => {
  const existing = message({ status: 'error', errorReason: '일시 오류', retryCount: 0 });
  const next = { ...existing, status: 'pending', retryCount: 1, retriedAt: NOW, errorReason: '' };
  assert.equal(checkWriteScope({ auth: AUTH, existing, next }).ok, true);
  assert.equal(checkWriteScope({ auth: AUTH, existing, next: { ...existing, status: 'received', assignedTo: 'kkoomi' } }).ok, true);
});

test('W-07 남의 메시지는 수정할 수 없다', () => {
  const existing = message({ authorUid: OTHER_UID });
  const result = checkWriteScope({ auth: AUTH, existing, next: { ...existing, status: 'done' } });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'NOT_AUTHOR');
});

test('W-08 authorUid 없는 기존 메시지(레거시)는 보존된다', () => {
  const legacy = message();
  delete legacy.authorUid;
  assert.equal(checkWriteScope({ auth: AUTH, existing: legacy, next: { ...legacy, status: 'done' } }).reason, 'NOT_AUTHOR');
  assert.equal(checkWriteScope({ auth: AUTH_SECOND, existing: legacy, next: null }).reason, 'NOT_AUTHOR');
});

test('W-09 발신자·생성 시각·authorUid 는 생성 후 바꿀 수 없다', () => {
  const existing = message();
  for (const field of IMMUTABLE_MESSAGE_FIELDS) {
    const next = { ...existing, [field]: field === 'createdAt' ? NOW + 1 : (field === 'authorUid' ? OTHER_UID : (field === 'senderId' ? 'kkoomi' : '꼬미')) };
    const result = checkWriteScope({ auth: AUTH, existing, next });
    assert.equal(result.ok, false, field);
    assert.equal(result.reason, 'IMMUTABLE_FIELD', field);
    assert.equal(result.detail.field, field);
  }
});

/* ---------------- 3. 삭제 ---------------- */
test('W-10 작성자는 자기 메시지를 지울 수 있고, 남의 메시지는 못 지운다', () => {
  assert.equal(checkWriteScope({ auth: AUTH, existing: message(), next: null }).reason, 'DELETE_BY_AUTHOR');
  assert.equal(checkWriteScope({ auth: AUTH_SECOND, existing: message(), next: null }).reason, 'NOT_AUTHOR');
});

test('W-11 대화 전체 삭제는 부모 쓰기 제거로 차단된다', () => {
  assert.equal(checkClearAll().ok, false);
  assert.equal(checkClearAll().reason, 'PARENT_WRITE_REMOVED');
});

/* ---------------- 4. 규칙 JSON ---------------- */
test('W-12 생성된 규칙 조각 — 부모 write 없음, $msgId write 있음', () => {
  const fragment = buildMessagesWriteScopeFragment();
  assert.equal('.write' in fragment, false, '부모 /messages/.write 는 없어야 한다');
  assert.equal(fragment['.read'], 'auth != null && auth.token.email_verified === true && (auth.token.email === \'<ALLOWED_EMAIL_1>\' || auth.token.email === \'<ALLOWED_EMAIL_2>\' || auth.token.email === \'<ALLOWED_EMAIL_3>\')');
  assert.deepEqual(fragment['.indexOn'], ['createdAt']);
  assert.equal(typeof fragment.$msgId['.write'], 'string');
  assert.match(fragment.$msgId['.write'], /!data\.exists\(\)/);
  assert.match(fragment.$msgId['.write'], /newData\.child\('authorUid'\)\.val\(\) === auth\.uid/);
  assert.match(fragment.$msgId['.write'], /data\.child\('authorUid'\)\.val\(\) === auth\.uid/);
  assert.equal(fragment.$msgId.authorUid['.validate'].includes('auth.uid'), true);
  assert.equal(fragment.$msgId.senderId['.validate'].includes('data.exists()'), true, 'senderId 는 불변');
  assert.equal(fragment.$msgId.text['.validate'].includes('5000'), true);
});

test('W-13 커밋된 제안 JSON 이 생성기와 같다(드리프트 없음)', () => {
  const file = path.join(repo, 'integration/live-readiness/rules/messages-write-scope.proposal.json');
  const onDisk = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(onDisk, JSON.parse(JSON.stringify(buildMessagesWriteScopeProposal())));
  assert.equal('.write' in onDisk.rules.messages, false);
});

test('W-14 표현식은 자리표시자만 쓴다(실제 이메일·UID 없음)', () => {
  const fragment = buildMessagesWriteScopeFragment();
  const text = JSON.stringify(fragment);
  assert.ok(!/@gmail\.com/.test(text), '실제 이메일 금지');
  assert.ok(!/uid-[0-9]/.test(text), '실제 UID 금지');
  assert.match(buildMessagesWriteExpression(), /<ALLOWED_EMAIL_1>/);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`FINAL-K02 MESSAGES WRITE SCOPE: ALL ${count} TEST GROUPS PASSED`);
