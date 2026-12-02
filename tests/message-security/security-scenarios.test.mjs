/**
 * FINAL-K02 | 사칭·변조·삭제·상태전이 시나리오 (규칙과 같은 표에서 나온 판정기)
 *
 * 표의 두 축
 *  - 인증 주체: 브라우저 Google 로그인 3계정(작성자 UID) / 서비스 계정 워커(규칙 우회)
 *  - 대상: 새 메시지 / 대표님 글 / AI 직원 글 / 레거시(작성자 UID 없음)
 *
 * 판정은 `authorize()` — 생성된 규칙 문자열과 같은 상수·같은 검사표를 씁니다.
 * 규칙 문자열 자체의 형태는 `rules-final.test.mjs` 가 봅니다.
 */
import assert from 'node:assert/strict';

import {
  authorize,
  statusChangeAllowed,
  classifyMessage,
  auditLegacy,
  BROWSER_SENDER,
  AUTHOR_UID_POLICIES,
  LEGACY_POLICIES,
  WORKER_ONLY_FIELDS
} from '../../integration/message-security/rules-final.mjs';
import { canTransition } from '../../integration/live-readiness/contract.mjs';

const E1 = '<ALLOWED_EMAIL_1>';
const E2 = '<ALLOWED_EMAIL_2>';
const A = { email: E1, emailVerified: true, uid: 'uid-a' };
const B = { email: E2, emailVerified: true, uid: 'uid-b' };
const STRANGER = { email: '<OUTSIDE_ACCOUNT>', emailVerified: true, uid: 'uid-x' };
const UNVERIFIED = { email: E1, emailVerified: false, uid: 'uid-a' };

const now = 1796174765719;
const bossMessage = (extra = {}) => ({
  sender: BROWSER_SENDER.sender,
  senderId: BROWSER_SENDER.senderId,
  authorUid: A.uid,
  text: '@꼬미 테스트',
  target: '@꼬미',
  mentions: ['@꼬미'],
  createdAt: now,
  createdAtISO: new Date(now).toISOString(),
  status: 'pending',
  room: 'pickle-office',
  v: 1,
  ...extra
});
const agentMessage = (extra = {}) => ({
  sender: '꼬미',
  senderId: 'kkoomi',
  text: '처리했습니다',
  target: '',
  mentions: [],
  createdAt: now,
  createdAtISO: new Date(now).toISOString(),
  status: 'sent',
  room: 'pickle-office',
  v: 1,
  ...extra
});
const legacyBoss = () => {
  const message = bossMessage();
  delete message.authorUid;
  return message;
};

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);
const deny = (result, reason) => assert.equal(result.ok, false, JSON.stringify(result)) || assert.equal(result.reason, reason);
const allow = result => assert.equal(result.ok, true, JSON.stringify(result));

test('S-01 비로그인·미검증·목록 밖 계정은 아무것도 못 한다', () => {
  assert.equal(authorize({ op: 'create', auth: null, patch: bossMessage() }).reason, 'NOT_AUTHENTICATED');
  assert.equal(authorize({ op: 'create', auth: UNVERIFIED, patch: bossMessage() }).reason, 'EMAIL_NOT_VERIFIED');
  assert.equal(authorize({ op: 'create', auth: STRANGER, patch: bossMessage() }).reason, 'NOT_ALLOWED_ACCOUNT');
  assert.equal(authorize({ op: 'patch', auth: STRANGER, existing: agentMessage(), patch: { status: 'error' } }).ok, false);
  assert.equal(authorize({ op: 'delete', auth: STRANGER, existing: legacyBoss() }).ok, false);
});

test('S-02 허용 계정이 대표님 1인칭 + 자기 UID 로 새 글을 쓴다', () => {
  allow(authorize({ op: 'create', auth: A, patch: bossMessage() }));
  allow(authorize({ op: 'create', auth: B, patch: bossMessage({ authorUid: B.uid }) }));
  assert.equal(authorize({ op: 'create', auth: A, patch: bossMessage({ authorUid: B.uid }) }).reason, 'AUTHOR_UID_MISMATCH');
});

test('S-03 authorUid 없는 글은 거부된다 (화면 패치 선행 필요)', () => {
  const withoutUid = bossMessage();
  delete withoutUid.authorUid;
  assert.equal(authorize({ op: 'create', auth: A, patch: withoutUid }).reason, 'AUTHOR_UID_REQUIRED');
  allow(authorize({ op: 'create', auth: A, patch: withoutUid, authorUidPolicy: AUTHOR_UID_POLICIES.OPTIONAL }));
});

test('S-04 브라우저는 AI 직원 이름으로 발신할 수 없다 (사칭 차단)', () => {
  assert.equal(authorize({ op: 'create', auth: A, patch: bossMessage({ senderId: 'kkoomi', sender: '꼬미' }) }).reason, 'SENDER_NOT_BOSS');
  assert.equal(authorize({ op: 'create', auth: A, patch: bossMessage({ sender: '곰뎅' }) }).reason, 'SENDER_NAME_MISMATCH');
  // 이름·ID 짝만 맞춘 위조도 인증 축(authorUid=boss)이 아니면 통과하지 않는다
  assert.equal(authorize({ op: 'create', auth: A, patch: bossMessage({ senderId: 'gomdeng', sender: '곰뎅' }) }).reason, 'SENDER_NOT_BOSS');
});

test('S-05 본문·어휘 검사는 그대로 적용된다', () => {
  assert.equal(authorize({ op: 'create', auth: A, patch: bossMessage({ text: 'x'.repeat(5001) }) }).reason, 'FIELD_INVALID');
  assert.equal(authorize({ op: 'create', auth: A, patch: bossMessage({ status: 'working' }) }).reason, 'STATUS_NOT_CREATABLE');
  assert.equal(authorize({ op: 'create', auth: A, patch: bossMessage({ mentions: ['@엉뚱'] }) }).reason, 'FIELD_INVALID');
  assert.equal(authorize({ op: 'create', auth: A, patch: bossMessage({ target: '@엉뚱' }) }).reason, 'FIELD_INVALID');
});

test('S-06 작성자는 자기 글을 고치고 지울 수 있다', () => {
  allow(authorize({ op: 'patch', auth: A, existing: bossMessage(), patch: { text: '@꼬미 다시', mentions: ['@꼬미'], target: '@꼬미', editedAt: now + 1, editedAtISO: '2026-12-02T01:30:00Z' } }));
  allow(authorize({ op: 'delete', auth: A, existing: bossMessage() }));
});

test('S-07 다른 계정은 남의 글 본문을 고치거나 지울 수 없다 (변조·삭제 차단)', () => {
  assert.equal(authorize({ op: 'patch', auth: B, existing: bossMessage(), patch: { text: '바꿔치기' } }).reason, 'NOT_AUTHOR');
  assert.equal(authorize({ op: 'delete', auth: B, existing: bossMessage() }).reason, 'NOT_AUTHOR');
  assert.equal(authorize({ op: 'patch', auth: B, existing: bossMessage(), patch: { extra: true } }).reason, 'NOT_AUTHOR');
});

test('S-08 AI 직원이 쓴 글은 브라우저에서 본문·삭제 손대지 못한다', () => {
  // 전달된(sent) 직원 답장은 안전 상태가 아니라 본문 잠금이 먼저 걸린다.
  assert.equal(authorize({ op: 'patch', auth: A, existing: agentMessage(), patch: { text: '조작' } }).reason, 'NOT_SAFE_STATE');
  assert.equal(authorize({ op: 'delete', auth: A, existing: agentMessage() }).reason, 'DELETE_NOT_SAFE_STATE');
  assert.equal(authorize({ op: 'delete', auth: A, existing: bossMessage({ status: 'received' }) }).reason, 'DELETE_NOT_SAFE_STATE');
  assert.equal(authorize({ op: 'delete', auth: A, existing: bossMessage({ assignedTo: 'kkoomi' }) }).reason, 'DELETE_NOT_SAFE_STATE');
  allow(authorize({ op: 'delete', auth: A, existing: bossMessage({ status: 'error' }) }));
  // 안전 상태(error)의 직원 글이면 레시 정책(read_only)이 판정한다.
  assert.equal(authorize({ op: 'patch', auth: A, existing: agentMessage({ status: 'error' }), patch: { text: '조작' } }).reason, 'LEGACY_READ_ONLY');
  assert.equal(authorize({ op: 'delete', auth: A, existing: agentMessage({ status: 'error' }) }).reason, 'LEGACY_READ_ONLY');
  // (참고) 워커가 authorUid 를 남긴 직원 글이면 그 UID 계정이 소유자로 판정된다 —
  // 워커는 authorUid 를 쓰지 않으므로 실제로 생기지 않는 형태다.
});

test('S-09 브라우저 상태 쓰기는 재시도 요청 하나뿐이다 (채티 R1 ①)', () => {
  // 재시도는 작성자와 무관하게 동작한다(업무 실행 경로와 분리된 유일한 예외).
  allow(authorize({ op: 'patch', auth: B, existing: { ...agentMessage(), status: 'error' }, patch: { status: 'pending', retryCount: 1, retriedAt: now, errorReason: '' } }));
  // 실행 상태·배정·완료 시각은 브라우저에서 못 바꾼다.
  assert.equal(authorize({ op: 'patch', auth: B, existing: { ...agentMessage(), status: 'pending' }, patch: { status: 'received' } }).reason, 'STATUS_WRITE_IS_RETRY_ONLY');
  assert.equal(authorize({ op: 'patch', auth: B, existing: { ...agentMessage(), status: 'pending' }, patch: { status: 'done' } }).reason, 'STATUS_WRITE_IS_RETRY_ONLY');
  assert.equal(authorize({ op: 'patch', auth: B, existing: { ...agentMessage(), status: 'working' }, patch: { status: 'error' } }).reason, 'STATUS_WRITE_IS_RETRY_ONLY');
  assert.equal(authorize({ op: 'patch', auth: B, existing: { ...agentMessage(), status: 'error' }, patch: { assignedTo: 'kkoomi' } }).reason, 'WORKER_ONLY_FIELD');
  assert.equal(authorize({ op: 'patch', auth: B, existing: { ...agentMessage(), status: 'error' }, patch: { completedAtISO: '2026-12-02T02:00:00Z' } }).reason, 'WORKER_ONLY_FIELD');
  assert.equal(authorize({ op: 'patch', auth: B, existing: { ...agentMessage(), status: 'pending' }, patch: { retryCount: 1 } }).reason, 'RETRY_ONLY_FROM_ERROR');
  assert.deepEqual([...WORKER_ONLY_FIELDS], ['assignedTo', 'completedAtISO']);
});

test('S-10 재시도 경로만 열려 있다 (완료·진행 업무 사후 조작 불가)', () => {
  allow(authorize({ op: 'patch', auth: A, existing: { ...agentMessage(), status: 'error' }, patch: { status: 'pending', retryCount: 2 } }));
  assert.equal(authorize({ op: 'patch', auth: A, existing: { ...agentMessage(), status: 'done' }, patch: { status: 'working' } }).reason, 'STATUS_WRITE_IS_RETRY_ONLY');
  assert.equal(authorize({ op: 'patch', auth: A, existing: { ...agentMessage(), status: 'sent' }, patch: { status: 'working' } }).reason, 'STATUS_WRITE_IS_RETRY_ONLY');
  assert.equal(authorize({ op: 'patch', auth: A, existing: { ...agentMessage(), status: 'answered' }, patch: { status: 'pending' } }).reason, 'STATUS_WRITE_IS_RETRY_ONLY');
  assert.equal(authorize({ op: 'patch', auth: A, existing: agentMessage(), patch: { status: 'hacked' } }).reason, 'STATUS_WRITE_IS_RETRY_ONLY');
  // 값이 같으면 쓰지 않은 것으로 본다(화면이 상태를 함께 실어 보내는 경우).
  allow(authorize({ op: 'patch', auth: A, existing: agentMessage(), patch: { status: 'sent' } }));
});

test('S-11 상태 전이표는 계약 표를 포함한다(회귀 없음)', () => {
  const froms = ['pending', 'received', 'working', 'error', 'done', 'answered', 'sent'];
  const tos = ['pending', 'received', 'working', 'done', 'answered', 'error', 'sent'];
  for (const from of froms) {
    for (const to of tos) {
      if (!canTransition(from, to).ok) continue;
      assert.equal(statusChangeAllowed(from, to).ok, true, `${from} -> ${to} (계약 허용)은 K02 도 허용해야 한다`);
    }
  }
});

test('S-12 신원 필드·작성자 UID 는 바꿀 수 없다', () => {
  assert.equal(authorize({ op: 'patch', auth: A, existing: bossMessage(), patch: { senderId: 'kkoomi' } }).reason, 'IMMUTABLE_FIELD');
  assert.equal(authorize({ op: 'patch', auth: A, existing: bossMessage(), patch: { authorUid: B.uid } }).reason, 'AUTHOR_UID_MISMATCH');
  assert.equal(authorize({ op: 'patch', auth: A, existing: bossMessage(), patch: { createdAt: now + 5 } }).reason, 'IMMUTABLE_FIELD');
  assert.equal(authorize({ op: 'patch', auth: A, existing: bossMessage(), patch: { replyTo: 'fake' } }).reason, 'IMMUTABLE_FIELD');
});

test('S-13 처리 중·완료된 지시의 본문은 작성자도 못 바꾼다', () => {
  assert.equal(authorize({ op: 'patch', auth: A, existing: bossMessage({ status: 'working' }), patch: { text: '결과에 맞춰 고치기' } }).reason, 'NOT_SAFE_STATE');
  assert.equal(authorize({ op: 'patch', auth: A, existing: bossMessage({ status: 'done' }), patch: { text: '결과에 맞춰 고치기' } }).reason, 'NOT_SAFE_STATE');
  assert.equal(authorize({ op: 'patch', auth: A, existing: bossMessage({ status: 'answered' }), patch: { text: '결과에 맞춰 고치기' } }).reason, 'NOT_SAFE_STATE');
  allow(authorize({ op: 'patch', auth: A, existing: bossMessage({ status: 'error' }), patch: { text: '@꼬미 다시' } }));
});

test('S-14 레거시(작성자 UID 없음) — read_only 로 동결', () => {
  assert.equal(authorize({ op: 'patch', auth: B, existing: legacyBoss(), patch: { text: '@꼬미 고침' } }).reason, 'LEGACY_READ_ONLY');
  assert.equal(authorize({ op: 'delete', auth: B, existing: legacyBoss() }).reason, 'LEGACY_READ_ONLY');
  // 다른 정책으로 생성하면 예전 동작도 가능하다(옵션)
  allow(authorize({ op: 'patch', auth: B, existing: legacyBoss(), patch: { text: '@꼬미 고침' }, legacyPolicy: LEGACY_POLICIES.BROWSER_BOSS }));
  const legacyAgent = agentMessage();
  delete legacyAgent.authorUid;
  assert.equal(authorize({ op: 'patch', auth: A, existing: legacyAgent, patch: { text: '조작' } }).reason, 'NOT_SAFE_STATE');
  assert.equal(authorize({ op: 'patch', auth: A, existing: { ...legacyAgent, status: 'error' }, patch: { text: '조작' } }).reason, 'LEGACY_READ_ONLY');
  assert.equal(authorize({ op: 'delete', auth: A, existing: legacyAgent }).reason, 'DELETE_NOT_SAFE_STATE');
  // 재시도는 레거시에도 열려 있다(기존 기능 보존)
  allow(authorize({ op: 'patch', auth: A, existing: { ...legacyAgent, status: 'error' }, patch: { status: 'pending', retryCount: 1 } }));
});

test('S-15 레거시 정책 선택지가 그대로 동작한다', () => {
  const legacyAgent = agentMessage();
  delete legacyAgent.authorUid;
  const editable = { ...legacyAgent, status: 'error' };
  allow(authorize({ op: 'patch', auth: B, existing: editable, patch: { text: '조작' }, legacyPolicy: LEGACY_POLICIES.ALLOWLIST }));
  assert.equal(authorize({ op: 'patch', auth: B, existing: editable, patch: { text: '조작' }, legacyPolicy: LEGACY_POLICIES.READ_ONLY }).reason, 'LEGACY_READ_ONLY');
  assert.equal(authorize({ op: 'delete', auth: B, existing: legacyBoss(), legacyPolicy: LEGACY_POLICIES.OWNER_ONLY, ownerUid: 'uid-owner' }).reason, 'LEGACY_OWNER_ONLY');
  allow(authorize({ op: 'delete', auth: { ...B, uid: 'uid-owner' }, existing: legacyBoss(), legacyPolicy: LEGACY_POLICIES.OWNER_ONLY, ownerUid: 'uid-owner' }));
  // 본문 잠금은 정책과 별개다 — 이미 전달된(sent) 직원 답장은 어떤 정책에서도 본문을 못 고친다.
  assert.equal(authorize({ op: 'patch', auth: B, existing: legacyAgent, patch: { text: '조작' }, legacyPolicy: LEGACY_POLICIES.ALLOWLIST }).reason, 'NOT_SAFE_STATE');
});

test('S-16 대화 전체 삭제는 규칙에서 막힌다', () => {
  assert.equal(authorize({ op: 'clearAll', auth: A }).reason, 'ROOM_CLEAR_DISABLED');
  assert.equal(authorize({ op: 'clearAll', auth: null }).ok, false);
});

test('S-17 레거시 분류·감사는 본문 없이 개수만 센다', () => {
  const fixture = {
    a: bossMessage(),
    b: legacyBoss(),
    c: agentMessage(),
    d: { ...agentMessage(), senderId: 'porori', sender: '포로리' },
    e: { senderId: 'who', text: 'x'.repeat(5001) }
  };
  assert.equal(classifyMessage(fixture.a), 'owned');
  assert.equal(classifyMessage(fixture.b), 'legacy_browser_boss');
  assert.equal(classifyMessage(fixture.c), 'legacy_agent');
  assert.equal(classifyMessage(fixture.e), 'legacy_unknown_sender');
  const report = auditLegacy(fixture);
  assert.equal(report.total, 5);
  assert.equal(report.owned, 1);
  assert.equal(report.legacy_browser_boss, 1);
  assert.equal(report.legacy_agent, 2);
  assert.equal(report.legacy_unknown_sender, 1);
  assert.equal(report.withoutAuthorUid, 4);
  assert.equal(report.overLongText, 1);
  assert.equal('text' in report, false, '본문을 돌려주지 않는다');
});

test('S-18 첨부 전용(text:"") 메시지도 그대로 통과한다', () => {
  allow(authorize({
    op: 'create',
    auth: A,
    patch: bossMessage({
      text: '',
      attachments: [{ name: 'a.png', type: 'image/png', size: 1024, kind: 'image', dataUrl: 'data:image/png;base64,AAAA' }],
      attachmentsV: 1
    })
  }));
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`FINAL-K02 SECURITY SCENARIOS: ALL ${count} TEST GROUPS PASSED`);
