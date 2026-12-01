/**
 * MASTER-INTEGRATION | AI 직원 지시→실행→결과 흐름 검증 (합성 메시지)
 *
 * RTDB `#chat` 계약(`docs/chat-room.md`)을 코드로 고정합니다. 실제 방에는 쓰지 않습니다.
 */
import assert from 'node:assert/strict';
import {
  MESSAGE_STATUS,
  normalizeMessageStatus,
  canTransition,
  isPickable,
  messageKey,
  shouldPick,
  transition,
  buildReply,
  describeExecution,
  auditExecution,
  canSyncTransition,
  staleSyncRequests,
  EXECUTION_TO_TASK_HINT
} from '../../integration/execution/task-flow.mjs';

const NOW = Date.UTC(2026, 11, 1, 3, 0, 0);

const instruction = (overrides = {}) => ({
  id: 'msg-1',
  sender: '대표님',
  senderId: 'boss',
  target: '@꼬미',
  mentions: ['@꼬미'],
  text: '@꼬미 오늘 마감 두 건 상태만 알려줘',
  createdAt: NOW - 60000,
  status: 'pending',
  replyTo: '',
  ...overrides
});

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('FLOW-01 상태 정규화와 전이표', () => {
  assert.equal(normalizeMessageStatus('done'), MESSAGE_STATUS.ANSWERED);
  assert.equal(normalizeMessageStatus('failed'), MESSAGE_STATUS.ERROR);
  assert.equal(normalizeMessageStatus('running'), MESSAGE_STATUS.WORKING);
  assert.equal(normalizeMessageStatus(''), MESSAGE_STATUS.PENDING);
  assert.equal(normalizeMessageStatus(undefined), MESSAGE_STATUS.PENDING);
  assert.equal(normalizeMessageStatus('weird'), null);

  assert.equal(canTransition('pending', 'received'), true);
  assert.equal(canTransition('received', 'working'), true);
  assert.equal(canTransition('working', 'answered'), true);
  assert.equal(canTransition('working', 'error'), true);
  assert.equal(canTransition('error', 'pending'), true, '재시도');
  assert.equal(canTransition('pending', 'answered'), false);
  assert.equal(canTransition('answered', 'working'), false);
  assert.equal(canTransition('sent', 'working'), false);
  assert.equal(canTransition('weird', 'working'), false);
});

test('FLOW-02 감시 조건 — pending + 답장 아님 + 대상 멘션', () => {
  assert.equal(isPickable(instruction()), true);
  assert.equal(isPickable(instruction({ status: '' })), true, '빈 상태는 pending');
  assert.equal(isPickable(instruction({ mentions: ['@전체'] })), true);
  assert.equal(isPickable(instruction({ replyTo: 'other' })), false);
  assert.equal(isPickable(instruction({ mentions: ['@곰뎅'] })), false);
  assert.equal(isPickable(instruction({ status: 'working' })), false);
  assert.equal(isPickable(instruction({ senderId: 'kkoomi' })), true, 'senderId 는 보지 않음');
  assert.equal(isPickable(instruction({ mentions: [] })), false);
  assert.equal(isPickable(null), false);
});

test('FLOW-03 커서 — 같은 메시지 반복 처리 방지, 수정·재시도는 새 지시', () => {
  const first = instruction();
  const key = messageKey(first);
  assert.equal(key, 'msg-1@ea0@rc0');
  const seen = { 'msg-1': key };
  assert.equal(shouldPick(first, seen), false);
  assert.equal(shouldPick(instruction({ editedAt: NOW }), seen), true, '수정되면 다시 집는다');
  assert.equal(shouldPick(instruction({ retryCount: 1 }), seen), true, '재시도면 다시 집는다');
  assert.equal(shouldPick(first, { 'msg-1': { at: 0, rc: 0 } }), false, '구 커서 형식도 호환');
  assert.equal(shouldPick(first, {}), true);
  assert.equal(shouldPick({ id: null, status: 'pending', mentions: ['@꼬미'] }, {}), false);
});

test('FLOW-04 전체 실행 체인과 답장', () => {
  let message = instruction();
  for (const next of ['received', 'working']) {
    const step = transition(message, next, { now: NOW });
    assert.equal(step.ok, true, next);
    message = step.message;
  }
  assert.equal(message.status, 'working');
  assert.equal(message.startedAt, NOW);

  const early = buildReply({ instruction: message, staffId: 'kkoomi', text: '곧 알려드릴게요', now: NOW });
  assert.equal(early.ok, false);
  assert.equal(early.code, 'EXECUTION_REPLY_BEFORE_TERMINAL', '끝나기 전 답장 금지');

  const done = transition(message, 'answered', { now: NOW + 5000 });
  assert.equal(done.ok, true);
  assert.equal(done.message.status, 'answered');

  const reply = buildReply({ instruction: done.message, staffId: 'kkoomi', text: '마감 2건 중 1건 완료, 1건 진행 중입니다.', now: NOW + 6000 });
  assert.equal(reply.ok, true);
  assert.equal(reply.reply.status, 'sent');
  assert.equal(reply.reply.replyTo, 'msg-1');
  assert.equal(reply.reply.senderId, 'kkoomi');
  assert.equal(reply.reply.sender, '꼬미');
  assert.equal(reply.reply.mentions.length, 0);
  assert.ok(reply.reply.createdAtISO.endsWith('Z'));
});

test('FLOW-05 오류는 원인 코드와 함께, 재시도는 pending 복귀', () => {
  const working = transition(transition(instruction(), 'received').message, 'working').message;
  const noReason = transition(working, 'error');
  assert.equal(noReason.ok, false);
  assert.equal(noReason.code, 'EXECUTION_REPLY_BEFORE_TERMINAL');
  const failed = transition(working, 'error', { now: NOW, errorReason: 'SHEET_TIMEOUT' });
  assert.equal(failed.ok, true);
  assert.equal(failed.message.errorReason, 'SHEET_TIMEOUT');
  const retried = transition(failed.message, 'pending', { now: NOW + 1000 });
  assert.equal(retried.ok, true);
  assert.equal(retried.message.retryCount, 1);
  assert.equal(retried.message.retriedAt, NOW + 1000);
  assert.equal(retried.message.errorReason, '');
});

test('FLOW-06 예약 직원·모르는 직원은 실행 주체가 아니다', () => {
  const answered = { ...instruction(), status: 'answered' };
  assert.equal(buildReply({ instruction: answered, staffId: 'buffett', text: '리서치 결과입니다' }).code, 'EXECUTION_TARGET_UNKNOWN');
  assert.equal(buildReply({ instruction: answered, staffId: 'stranger', text: '결과' }).code, 'EXECUTION_TARGET_UNKNOWN');
  assert.equal(buildReply({ instruction: answered, staffId: 'chati', text: '결과' }).ok, true, '화면 ID 별칭 허용');
  assert.equal(buildReply({ instruction: answered, staffId: 'kkomi', text: '' }).code, 'EXECUTION_REPLY_BEFORE_TERMINAL');
});

test('FLOW-07 실행 감사 — 답장 없는 완료·원인 없는 오류·멈춘 작업', () => {
  const messages = [
    instruction({ id: 'a', status: 'answered' }),
    instruction({ id: 'b', status: 'error' }),
    instruction({ id: 'c', status: 'working', startedAt: NOW - 3600000 }),
    instruction({ id: 'd', status: 'answered' }),
    { ...instruction({ id: 'e' }), replyTo: 'd', status: 'sent', senderId: 'kkoomi' },
    instruction({ id: 'f', status: 'mystery' })
  ];
  const report = auditExecution(messages, { now: NOW });
  assert.equal(report.total, 6);
  const codes = report.findings.map(item => `${item.id}:${item.code}`).sort();
  assert.deepEqual(codes, [
    'a:EXECUTION_ANSWERED_WITHOUT_REPLY',
    'b:EXECUTION_ERROR_WITHOUT_REASON',
    'c:EXECUTION_STALE_WORKING',
    'f:EXECUTION_STATUS_UNKNOWN'
  ]);
  assert.equal(report.instructions, 5);
  assert.equal(report.replies, 1);
});

test('FLOW-08 동기화 요청 상태와 20분 멈춤 정리', () => {
  assert.equal(canSyncTransition('pending', 'running'), true);
  assert.equal(canSyncTransition('running', 'success'), true);
  assert.equal(canSyncTransition('running', 'error'), true);
  assert.equal(canSyncTransition('success', 'running'), false);
  const requests = [
    { id: 'r1', status: 'running', startedAt: NOW - 21 * 60000 },
    { id: 'r2', status: 'running', startedAt: NOW - 5 * 60000 },
    { id: 'r3', status: 'pending', startedAt: NOW - 60 * 60000 }
  ];
  assert.deepEqual(staleSyncRequests(requests, { now: NOW }), ['r1']);
});

test('FLOW-09 화면 요약은 상태·담당만 보여 준다', () => {
  const described = describeExecution({ status: 'working', assignedTo: 'kkoomi' });
  assert.equal(described.label, '작업 중');
  assert.equal(described.assignedName, '꼬미');
  assert.equal(describeExecution({ status: 'done' }).label, '완료');
  assert.equal(describeExecution({ status: 'sent', replyTo: 'x' }).hasReply, true);
  assert.equal(describeExecution({ status: 'weird' }).status, 'unknown');
});

test('FLOW-10 실행 상태 → Office 업무 상태 참고 매핑', () => {
  assert.deepEqual(EXECUTION_TO_TASK_HINT, {
    pending: 'pending',
    received: 'ready',
    working: 'in_progress',
    answered: 'review',
    error: 'blocked'
  });
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`EXECUTION-LINK: ALL ${count} TEST GROUPS PASSED`);
