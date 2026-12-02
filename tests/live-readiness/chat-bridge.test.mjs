/**
 * FINAL-K01 | 채팅 지시 ↔ 감시·회신 연결
 *  - 준비(전송 전)는 기존 chat bridge 그대로 + 계약 검사
 *  - 집기·시작·답장·마감의 거부 조건(중복 실행·오대상·중복 답장)
 *  - 전체 흐름 1회 실행과 실패 경로
 */
import assert from 'node:assert/strict';

import { createLiveChatBridge, deliveryPlan } from '../../integration/live-readiness/chat-bridge-live.mjs';
import { createTaskStore } from '../../modules/office/tasks.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const NOW = 1796171177042;
const clock = () => NOW;
const msg = overrides => ({
  sender: '대표님',
  senderId: 'boss',
  target: '@꼬미',
  mentions: ['@꼬미'],
  text: '@꼬미 예시 지시',
  createdAt: NOW,
  createdAtISO: '2026-12-02T00:26:17.042Z',
  status: 'pending',
  room: 'pickle-office',
  v: 1,
  ...overrides
});
const session = { authenticated: true, isOwner: true };

test('B-01 준비는 기존 chat bridge 를 쓰고 계약 검사를 더한다', () => {
  const stores = { taskStore: createTaskStore({ clock: () => Date.parse('2026-12-02T00:10:00+09:00') }) };
  const live = createLiveChatBridge({ office: stores, clock });

  const prepared = live.prepare({ scope: 'staff', id: 'kkomi', sender: session, text: '주간 보고 정리해 줘' });
  assert.equal(prepared.ok, true);
  assert.equal(prepared.sent, false, '전송은 기존 방 담당');
  assert.equal(prepared.message.senderId, 'boss');
  assert.equal(prepared.message.target, '@꼬미');
  assert.deepEqual(prepared.message.mentions, ['@꼬미']);
  assert.equal(prepared.message.status, 'pending');
  assert.equal(prepared.validation.ok, true);
  assert.equal(stores.taskStore.list().length, 0, 'createTask=false 면 업무를 만들지 않음');

  const refused = live.prepare({ scope: 'staff', id: 'kkomi', sender: {}, text: 'x' });
  assert.equal(refused.ok, false, '세션이 없으면 만들지 않음');

  assert.equal(live.capabilities.newChatEngine, false);
  assert.equal(live.capabilities.senderFromSessionOnly, true);
  assert.equal(live.capabilities.duplicateReplyGuard, true);
  assert.equal(live.capabilities.modifiesOriginalMessage, false);
});

test('B-02 집기는 대상·상태·중복을 확인한다', () => {
  const live = createLiveChatBridge({ clock });
  const target = msg();
  const claimed = live.claim({ id: 'm1', message: target, staffId: 'kkoomi' });
  assert.equal(claimed.ok, true);
  assert.deepEqual(claimed.patch, { status: 'received', assignedTo: 'kkoomi' });

  assert.equal(live.claim({ id: 'm1', message: target, staffId: 'kkoomi' }).reason, 'DUPLICATE_CLAIM');
  assert.equal(live.claim({ id: 'm2', message: target, staffId: 'porori' }).reason, 'WRONG_RECIPIENT');
  assert.equal(live.claim({ id: 'm3', message: { ...target, status: 'received' }, staffId: 'kkoomi' }).reason, 'NOT_PENDING');
  assert.equal(live.claim({ id: 'm4', message: { ...target, replyTo: 'abc' }, staffId: 'kkoomi' }).reason, 'NOT_A_DIRECTIVE');
  assert.equal(live.claim({ id: 'm5', message: { ...target, mentions: [], target: '' }, staffId: 'kkoomi' }).reason, 'NOT_PENDING');
  assert.equal(live.claim({ id: 'm6', message: { ...target, senderId: 'hacker' }, staffId: 'kkoomi' }).reason, 'INVALID_MESSAGE');

  const all = live.claim({ id: 'm7', message: msg({ mentions: ['@전체'], target: '@전체' }), staffId: 'mungchi' });
  assert.equal(all.ok, true, '뭉치도 @전체 지시는 받는다(채팅 전달)');
});

test('B-03 시작은 내가 집은 건만 허용한다', () => {
  const live = createLiveChatBridge({ clock });
  assert.equal(live.start({ id: 'm', message: { status: 'received', assignedTo: 'kkoomi' }, staffId: 'kkoomi' }).ok, true);
  assert.equal(live.start({ id: 'm', message: { status: 'received', assignedTo: 'porori' }, staffId: 'kkoomi' }).reason, 'ASSIGNED_TO_OTHER');
  assert.equal(live.start({ id: 'm', message: { status: 'pending' }, staffId: 'kkoomi' }).reason, 'NOT_RECEIVED');
  assert.equal(live.start({ id: 'm', message: { status: 'received' }, staffId: 'nobody' }).reason, 'WRONG_RECIPIENT');
});

test('B-04 답장은 계약 모양을 지키고 중복을 만들지 않는다', () => {
  const live = createLiveChatBridge({ clock });
  const original = msg({ status: 'done' });
  const built = live.reply({ id: 'm1', original, staffId: 'kkoomi', text: '정리했습니다' });
  assert.equal(built.ok, true);
  assert.equal(built.message.status, 'sent');
  assert.equal(built.message.replyTo, 'm1');
  assert.equal(built.message.senderId, 'kkoomi');
  assert.equal(built.message.sender, '꼬미');
  assert.equal(built.message.target, '', '계약 표기 — 레거시 "대표님" 아님');
  assert.deepEqual(built.message.mentions, []);
  assert.equal(built.message.room, 'pickle-office');
  assert.equal(built.message.v, 1);

  assert.equal(live.reply({ id: 'm1', original, staffId: 'kkoomi', text: '또' }).reason, 'ALREADY_REPLIED');
  assert.equal(live.reply({ id: 'm2', original, staffId: 'porori', text: 'x' }).reason, 'WRONG_RECIPIENT');
  assert.equal(live.reply({ id: 'm3', original, staffId: 'kkoomi', text: '   ' }).reason, 'TEXT_REQUIRED');
  assert.equal(live.reply({ id: 'm4', original, staffId: 'kkoomi', text: 'x'.repeat(5001) }).reason, 'TEXT_TOO_LONG');

  // 서버에 이미 답장이 있는 경우(다른 실행이 먼저 남김)
  const snapshot = { m5: { ...original }, r1: { replyTo: 'm5', status: 'sent' } };
  const duplicate = live.reply({ id: 'm5', original, staffId: 'kkoomi', text: '또', messages: snapshot });
  assert.equal(duplicate.reason, 'ALREADY_REPLIED');
  assert.equal(duplicate.replyId, 'r1');
});

test('B-05 마감은 성공/오류 두 가지이고 사유는 한 줄로 다듬는다', () => {
  const live = createLiveChatBridge({ clock });
  assert.deepEqual(live.finish({ ok: true }), { ok: true, patch: { status: 'done' } });
  const failed = live.finish({ ok: false, errorReason: '  레뷰 로그인\n세션 만료 — 재로그인 필요  ' });
  assert.equal(failed.ok, true);
  assert.equal(failed.patch.status, 'error');
  assert.equal(failed.patch.errorReason, '레뷰 로그인 세션 만료 — 재로그인 필요');
  assert.equal(live.finish({ ok: false, errorReason: '   ' }).reason, 'ERROR_REASON_REQUIRED');
  const long = live.finish({ ok: false, errorReason: 'x'.repeat(400) });
  assert.equal(long.patch.errorReason.length, 300);
});

test('B-06 전체 흐름은 실행 1회·답장 1건·원문 불변이다', async () => {
  const live = createLiveChatBridge({ clock });
  const original = msg();
  const frozen = JSON.parse(JSON.stringify(original));
  let runs = 0;

  const first = await live.handle({
    id: 'm1', message: original, staffId: 'kkoomi',
    perform: async () => { runs += 1; return { text: '완료했습니다' }; }
  });
  assert.equal(first.executed, true);
  assert.equal(first.ok, true);
  assert.deepEqual(first.patches.map(patch => patch.status), ['received', 'working', 'done']);
  assert.equal(first.reply.replyTo, 'm1');
  assert.equal(runs, 1);
  assert.deepEqual(original, frozen, '원문 메시지는 수정하지 않음');

  const second = await live.handle({ id: 'm1', message: original, staffId: 'kkoomi', perform: async () => { runs += 1; } });
  assert.equal(second.executed, false);
  assert.equal(second.reason, 'DUPLICATE_CLAIM');
  assert.equal(runs, 1, '중복 실행 없음');

  const wrong = await live.handle({ id: 'm2', message: original, staffId: 'porori', perform: async () => { runs += 1; } });
  assert.equal(wrong.executed, false);
  assert.equal(wrong.reason, 'WRONG_RECIPIENT');
  assert.equal(runs, 1, '오대상은 실행하지 않음');
});

test('B-07 실행 실패·답장 실패는 완료가 아니라 error 로 마감한다', async () => {
  const live = createLiveChatBridge({ clock });
  const threw = await live.handle({
    id: 'm1', message: msg(), staffId: 'kkoomi',
    perform: async () => { throw new Error('시트 접근 실패'); }
  });
  assert.equal(threw.executed, true);
  assert.equal(threw.ok, false);
  assert.equal(threw.patches.at(-1).status, 'error');
  assert.equal(threw.patches.at(-1).errorReason, '시트 접근 실패');

  const live2 = createLiveChatBridge({ clock });
  const noReply = await live2.handle({ id: 'm2', message: msg(), staffId: 'kkoomi', perform: async () => ({ text: '  ' }) });
  assert.equal(noReply.ok, false);
  assert.equal(noReply.patches.at(-1).status, 'error');
  assert.match(noReply.patches.at(-1).errorReason, /TEXT_REQUIRED/);
});

test('B-08 직원별 수신 계획이 오대상을 막는다', () => {
  const plan = deliveryPlan(msg());
  assert.equal(plan.anyone, true);
  assert.equal(plan.staff.kkoomi.receive, true);
  assert.equal(plan.staff.porori.receive, false);
  assert.equal(plan.staff.porori.reason, 'BYSTANDER');

  const all = deliveryPlan(msg({ mentions: ['@전체'], target: '@전체' }));
  assert.equal(Object.values(all.staff).every(item => item.receive), true);

  const reply = deliveryPlan(msg({ replyTo: 'abc' }));
  assert.equal(reply.anyone, false);
  assert.equal(reply.reason, 'REPLY');

  const closed = deliveryPlan(msg({ status: 'done' }));
  assert.equal(closed.anyone, false);
  assert.equal(closed.reason, 'NOT_PENDING');

  const noMention = deliveryPlan(msg({ mentions: [], target: '' }));
  assert.equal(noMention.reason, 'NO_MENTION');
  assert.equal(Object.values(noMention.staff).every(item => item.receive === false), true);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`FINAL-K01 CHAT BRIDGE: ALL ${count} TEST GROUPS PASSED`);
