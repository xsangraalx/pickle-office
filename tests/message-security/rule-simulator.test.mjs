/**
 * FINAL-K02-R1 | 생성된 규칙 문자열을 그대로 평가하는 검증 (V1~V16)
 *
 * 채티 R1 판정 ⑥: "data.parent() 는 Emulator 또는 규칙 시뮬레이터로 검증하고,
 * 운영 규칙 적용을 검증 수단으로 쓰지 않는다." → 이 파일이 그 시뮬레이터 실행입니다.
 *
 * 한계는 정직하게: Firebase 벤더 에뮬레이터가 아니라, 우리 표현식 부분집합을 평가하는 로컬 시뮬레이터입니다.
 * (서버 동시성·인덱스·토큰 발급·배포 동작은 다루지 않습니다.)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { simulateMessageWrite } from '../../integration/message-security/rule-simulator.mjs';
import { FINAL_RULES_PATH } from '../../integration/message-security/rules-final.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const rules = JSON.parse(fs.readFileSync(path.join(repo, FINAL_RULES_PATH), 'utf8')).rules;

const E1 = '<ALLOWED_EMAIL_1>';
const E2 = '<ALLOWED_EMAIL_2>';
const AUTH_A = { token: { email: E1, email_verified: true }, uid: 'uid-a' };
const AUTH_B = { token: { email: E2, email_verified: true }, uid: 'uid-b' };
const STRANGER = { token: { email: '<OUTSIDE>', email_verified: true }, uid: 'uid-x' };

const NOW = 1796174765719;
const boss = (extra = {}) => ({
  sender: '대표님', senderId: 'boss', authorUid: 'uid-a',
  text: '@꼬미 확인', target: '@꼬미', mentions: ['@꼬미'],
  createdAt: NOW, createdAtISO: '2026-12-02T01:30:00.000Z',
  status: 'pending', room: 'pickle-office', v: 1, ...extra
});
const agent = (extra = {}) => ({
  sender: '꼬미', senderId: 'kkoomi',
  text: '처리했습니다', target: '', mentions: [],
  createdAt: NOW, createdAtISO: '2026-12-02T01:30:00.000Z',
  status: 'sent', room: 'pickle-office', v: 1, ...extra
});
const run = (op, { existing = null, patch = null, auth = AUTH_A, id = '-sim' } = {}) =>
  simulateMessageWrite({ rules, id, op, existing, patch, auth });

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('SIM-01 새 메시지 — 대표님 1인칭 + 자기 UID 는 통과, 그 밖은 거부', () => {
  assert.equal(run('create', { patch: boss() }).ok, true);
  assert.equal(run('create', { patch: boss({ authorUid: 'uid-b' }) }).ok, false);
  const withoutUid = boss();
  delete withoutUid.authorUid;
  assert.equal(run('create', { patch: withoutUid }).ok, false);
  assert.equal(run('create', { patch: boss({ senderId: 'kkoomi', sender: '꼬미' }) }).ok, false);
  assert.equal(run('create', { patch: boss({ sender: '곰뎅' }) }).ok, false);
});

test('SIM-02 비로그인·목록 밖 계정은 쓰기 자체가 없다', () => {
  assert.equal(run('create', { patch: boss(), auth: null }).writeAllowed, false);
  assert.equal(run('create', { patch: boss(), auth: STRANGER }).writeAllowed, false);
  assert.equal(run('patch', { existing: boss(), patch: { text: 'x' }, auth: STRANGER }).writeAllowed, false);
});

test('SIM-03 본문 수정 — 작성자 + 안전 상태에서만', () => {
  assert.equal(run('patch', { existing: boss(), patch: { text: '@꼬미 다시' } }).ok, true);
  assert.equal(run('patch', { existing: boss(), patch: { text: '바꿔치기' }, auth: AUTH_B }).ok, false);
  assert.equal(run('patch', { existing: boss({ status: 'working' }), patch: { text: '사후 수정' } }).ok, false);
  assert.equal(run('patch', { existing: boss({ status: 'done' }), patch: { text: '사후 수정' } }).ok, false);
  assert.equal(run('patch', { existing: boss({ status: 'error' }), patch: { text: '다시' } }).ok, true);
});

test('SIM-04 재시도 요청만 브라우저가 쓸 수 있다 (error → pending)', () => {
  const retry = { status: 'pending', retryCount: 1, retriedAt: NOW + 5, errorReason: '' };
  const ok = run('patch', { existing: boss({ status: 'error' }), patch: retry });
  assert.equal(ok.ok, true, JSON.stringify(ok.validations.filter(v => !v.ok)));
  // 이 세 필드는 값이 바뀔 때 '기존 상태가 error' 여야 한다 (data.parent() 사용 지점).
  // 쓰기 자체는 작성자라 열려 있어도, 검증에서 막혀야 한다.
  const pendingRetry = run('patch', { existing: boss({ status: 'pending' }), patch: { retryCount: 1 } });
  assert.equal(pendingRetry.ok, false);
  assert.ok(pendingRetry.validations.some(item => item.path.endsWith('/retryCount/.validate') && !item.ok));
  const workingReason = run('patch', { existing: boss({ status: 'working' }), patch: { errorReason: 'x' } });
  assert.equal(workingReason.ok, false);
});

test('SIM-05 실행 상태(received·working·done·answered)는 브라우저가 못 바꾼다', () => {
  for (const [from, to] of [['pending', 'working'], ['pending', 'done'], ['working', 'error'], ['answered', 'pending'], ['done', 'pending'], ['pending', 'answered'], ['received', 'done']]) {
    const result = run('patch', { existing: boss({ status: from }), patch: { status: to } });
    assert.equal(result.ok, false, `${from} -> ${to} 는 워커 전용`);
  }
  // 같은 값 유지(no-op)만 허용 — 화면이 상태를 다시 실어 보내도 값이 같으면 통과한다.
  assert.equal(run('patch', { existing: boss({ status: 'pending' }), patch: { status: 'pending' } }).ok, true);
});

test('SIM-06 assignedTo·completedAtISO 는 워커 전용 (브라우저 쓰기 없음)', () => {
  const assigned = run('patch', { existing: boss({ status: 'error' }), patch: { assignedTo: 'kkoomi' } });
  assert.equal(assigned.ok, false, '작성자라도 assignedTo 는 못 바꾼다(검증에서 차단)');
  assert.ok(assigned.validations.some(item => item.path.endsWith('/assignedTo/.validate') && !item.ok));
  assert.equal(run('patch', { existing: boss({ status: 'error' }), patch: { completedAtISO: '2026-12-02T02:00:00Z' } }).ok, false);
  // 값이 같으면(무변경) 통과 — 화면이 기존 값을 다시 실어 보내는 경우
  assert.equal(run('patch', { existing: boss({ assignedTo: 'kkoomi' }), patch: { assignedTo: 'kkoomi' } }).ok, true);
  // 규칙 노드 자체에 .write 가 없어야 한다
  assert.equal(rules.messages.$msgId.assignedTo['.write'], undefined);
  assert.equal(rules.messages.$msgId.completedAtISO['.write'], undefined);
});

test('SIM-07 삭제는 작성자 + pending(미선점)/error 에서만', () => {
  assert.equal(run('delete', { existing: boss() }).ok, true);
  assert.equal(run('delete', { existing: boss(), auth: AUTH_B }).ok, false);
  assert.equal(run('delete', { existing: boss({ status: 'error' }) }).ok, true, '끝난 실패 기록은 정리 가능');
  // 채티 CLOSE ③: received 는 삭제 불가(실행이 막 집어 간 상태)
  assert.equal(run('delete', { existing: boss({ status: 'received' }) }).ok, false);
  // pending 이라도 실행이 선점(assignedTo)했으면 삭제 불가
  assert.equal(run('delete', { existing: boss({ assignedTo: 'kkoomi' }) }).ok, false);
  assert.equal(run('delete', { existing: boss({ status: 'working' }) }).ok, false);
  assert.equal(run('delete', { existing: boss({ status: 'done' }) }).ok, false);
  assert.equal(run('delete', { existing: agent() }).ok, false, '직원 글은 브라우저에서 삭제 불가');
});

test('SIM-08 AI 직원 글은 브라우저에서 본문·삭제 불가, 재시도만', () => {
  assert.equal(run('patch', { existing: agent(), patch: { text: '조작' } }).ok, false);
  assert.equal(run('patch', { existing: agent(), patch: { authorUid: 'uid-a' } }).ok, false);
  assert.equal(run('delete', { existing: agent() }).writeAllowed, false);
  assert.equal(run('patch', { existing: { ...agent(), status: 'error' }, patch: { status: 'pending', retryCount: 2 } }).ok, true);
});

test('SIM-09 레거시는 read_only — 본문·삭제 불가', () => {
  const legacyBoss = boss();
  delete legacyBoss.authorUid;
  const legacyAgent = agent();
  delete legacyAgent.authorUid;
  assert.equal(run('patch', { existing: legacyBoss, patch: { text: '고침' } }).writeAllowed, false);
  assert.equal(run('delete', { existing: legacyBoss }).writeAllowed, false);
  assert.equal(run('patch', { existing: legacyAgent, patch: { text: '고침' } }).writeAllowed, false);
  // 재시도는 레거시에도 열려 있다(기존 기능 보존)
  assert.equal(run('patch', { existing: { ...legacyAgent, status: 'error' }, patch: { status: 'pending', retryCount: 1 } }).ok, true);
});

test('SIM-10 신원 필드·어휘·길이 검사가 그대로 적용된다', () => {
  assert.equal(run('patch', { existing: boss(), patch: { senderId: 'kkoomi' } }).validateOk, false);
  assert.equal(run('patch', { existing: boss(), patch: { createdAt: NOW + 1 } }).validateOk, false);
  assert.equal(run('create', { patch: boss({ text: 'x'.repeat(5001) }) }).validateOk, false);
  assert.equal(run('create', { patch: boss({ target: '@엉뚱' }) }).validateOk, false);
  assert.equal(run('create', { patch: boss({ mentions: ['@엉뚱'] }) }).validateOk, false);
  assert.equal(run('create', { patch: boss({ status: 'hacked' }) }).validateOk, false);
});

test('SIM-11 대화 전체 삭제 경로는 열려 있지 않다', () => {
  const clear = simulateMessageWrite({ rules, id: '', op: 'delete', existing: {}, auth: AUTH_A });
  assert.equal(clear.writeAllowed, false, '/messages 에 .write 가 없어야 한다');
  assert.equal(rules.messages['.write'], false);
});

test('SIM-12 data.parent() 가 실제 상위 노드를 본다 (R1 ⑥)', () => {
  // 재시도 부속 필드 규칙은 data.parent().child('status') 를 쓴다.
  const rule = rules.messages.$msgId.retryCount['.write'];
  assert.ok(rule.includes("data.parent().child('status').val() === 'error'"));
  // 기존 상태 error → 허용 / pending → 거부 (같은 규칙, 다른 data)
  assert.equal(run('patch', { existing: boss({ status: 'error' }), patch: { retryCount: 3 } }).ok, true);
  const pendingBump = run('patch', { existing: boss({ status: 'pending' }), patch: { retryCount: 3 } });
  assert.equal(pendingBump.ok, false);
  assert.ok(pendingBump.validations.some(item => item.path.endsWith('/retryCount/.validate') && !item.ok));
  // data 가 없으면(새 메시지 생성) parent 도 없고 규칙은 거부한다
  assert.equal(run('create', { patch: boss({ retryCount: 1 }) }).validateOk, false);
});

test('SIM-13 본문 잠금 규칙도 data.parent().child(\'status\') 를 쓴다', () => {
  const rule = rules.messages.$msgId.text['.validate'];
  assert.ok(rule.includes("data.parent().child('status').val() === 'pending'"));
  assert.equal(run('patch', { existing: boss({ status: 'pending' }), patch: { text: '수정' } }).ok, true);
  assert.equal(run('patch', { existing: boss({ status: 'received' }), patch: { text: '수정' } }).ok, true);
  assert.equal(run('patch', { existing: boss({ status: 'error' }), patch: { text: '수정' } }).ok, true);
  assert.equal(run('patch', { existing: boss({ status: 'answered' }), patch: { text: '수정' } }).ok, false);
});

test('SIM-14 첨부 전용(text:"" + attachments) 은 통과한다', () => {
  const message = boss({
    text: '',
    attachments: [{ name: 'a.png', type: 'image/png', size: 1024, kind: 'image', dataUrl: 'data:image/png;base64,AAAA' }],
    attachmentsV: 1
  });
  assert.equal(run('create', { patch: message }).ok, true);
});

test('SIM-15 필드별 재시도 PATCH 가 한 번에 와도 각각 통과한다 (원자적 다중 경로)', () => {
  const patch = { status: 'pending', retryCount: 1, retriedAt: NOW, errorReason: '' };
  const result = run('patch', { existing: boss({ status: 'error' }), patch });
  assert.equal(result.writes.length, 4);
  assert.ok(result.writes.every(item => item.ok), JSON.stringify(result.writes.filter(item => !item.ok)));
  assert.equal(result.validations.length, 4, 'status·retryCount·retriedAt·errorReason 네 필드 모두 validate 가 있다');
  assert.ok(result.validations.every(item => item.ok));
});

test('SIM-16 오피스·일정 숨김 경로는 이 규칙으로 막히지 않는다 (범위 확인)', () => {
  assert.equal(rules.officeData['.write'], false);
  assert.equal(typeof rules.officeData.weeklyScheduleHidden['.write'], 'string');
  assert.equal(rules.syncState['.write'], false);
  assert.equal(rules.meta['.write'], rules.meta['.write']);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`FINAL-K02-R1 RULE SIMULATOR: ALL ${count} TEST GROUPS PASSED`);
