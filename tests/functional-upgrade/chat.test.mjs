/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 실시간 지시 채팅 연결
 *  - 말하는 사람 선택 없음(세션에서만 발신자)
 *  - AI 직원 실제 ID·멘션 자동 식별
 *  - 캐릭터 클릭 → 직원, 건물 진입 → 부서
 */
import assert from 'node:assert/strict';

import {
  CHAT_STAFF,
  MENTION_ALL,
  resolveSender,
  chatStaffOf,
  mentionsForTarget,
  forBuilding,
  forCharacter,
  buildMessage,
  createChatDirectiveBridge,
  CHAT_ROOM
} from '../../integration/functional-upgrade/directives/chat-bridge.mjs';
import { createTaskStore } from '../../modules/office/tasks.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const clock = () => 1795912280142;

test('CH-01 발신자는 로그인 세션에서만 정해진다(선택 UI 없음)', () => {
  assert.equal(resolveSender({}).ok, false);
  assert.equal(resolveSender({}).reason, 'AUTHENTICATED_SESSION_REQUIRED');
  assert.deepEqual(
    (({ senderId, sender }) => ({ senderId, sender }))(resolveSender({ authenticated: true, isOwner: true })),
    { senderId: 'boss', sender: '대표님' }
  );
  const staff = resolveSender({ authenticated: true, staffId: 'kkomi' });
  assert.equal(staff.senderId, 'kkoomi', '계약 kkomi → 채팅 kkoomi');
  assert.equal(staff.sender, '꼬미');
  assert.equal(resolveSender({ authenticated: true, isOwner: false }).reason, 'SENDER_NOT_IDENTIFIED');
});

test('CH-02 AI 직원 실제 ID 와 멘션 어휘를 자동 식별한다', () => {
  assert.equal(chatStaffOf('chatty').mention, '@채티');
  assert.equal(chatStaffOf('chati').senderId, 'chati');
  assert.equal(chatStaffOf('kkoomi').sender, '꼬미');
  assert.equal(chatStaffOf('mungchi').mention, '@뭉치');
  assert.equal(chatStaffOf('buffett'), null, '예약 직원은 멘션 대상이 아님');
  assert.equal(chatStaffOf('nobody'), null);
  assert.deepEqual(Object.values(CHAT_STAFF).map(item => item.mention).sort(),
    ['@곰뎅', '@꼬미', '@채티', '@포로리', '@뭉치'].sort());
});

test('CH-03 캐릭터 클릭 → 직원 자동 선택', () => {
  const kkomi = forCharacter('kkoomi');
  assert.equal(kkomi.scope, 'staff');
  assert.equal(kkomi.staffId, 'kkomi');
  assert.deepEqual(kkomi.mentions, ['@꼬미']);
  const buffett = forCharacter('buffett');
  assert.equal(buffett.mentions.length, 0);
  assert.equal(buffett.target.reason, 'NO_EXECUTION_PERMISSION');
  assert.equal(forCharacter('nobody').target.reason, 'UNKNOWN_STAFF');
});

test('CH-04 건물 진입 → 부서 자동 선택과 멘션', () => {
  const hq = forBuilding('hq');
  assert.equal(hq.target.kind, 'department');
  // VILLAGE-V1.1-P — 채티 대신 뭉치가 지시 대상이다.
  assert.deepEqual(hq.mentions.sort(), ['@곰뎅', '@뭉치'].sort());
  const automation = forBuilding('automation');
  assert.deepEqual(automation.mentions, ['@꼬미']);
  const cafe = forBuilding('cafe');
  assert.deepEqual(cafe.mentions, []);
  assert.deepEqual(mentionsForTarget({ kind: 'all' }), [MENTION_ALL]);
});

test('CH-05 메시지는 기존 /messages 필드 그대로다', () => {
  const built = buildMessage({
    sender: { authenticated: true, isOwner: true },
    target: { kind: 'staff', staffIds: ['kkomi'] },
    text: '12월 콘텐츠 캘린더 정리해 줘',
    clock
  });
  assert.equal(built.ok, true);
  const message = built.message;
  assert.equal(message.senderId, 'boss');
  assert.equal(message.sender, '대표님');
  assert.equal(message.target, '@꼬미');
  assert.deepEqual(message.mentions, ['@꼬미']);
  assert.equal(message.text, '@꼬미 12월 콘텐츠 캘린더 정리해 줘');
  assert.equal(message.status, 'pending');
  assert.equal(message.room, CHAT_ROOM);
  assert.equal(message.v, 1);
  assert.equal(message.createdAt, 1795912280142);
  assert.equal(message.createdAtISO, '2026-11-29T00:31:20.142Z');
  assert.equal(message.replyTo, '');
});

test('CH-06 발신자·멘션·본문이 없으면 메시지를 만들지 않는다', () => {
  assert.equal(buildMessage({ sender: {}, target: { kind: 'staff', staffIds: ['kkomi'] }, text: 'x' }).reason, 'AUTHENTICATED_SESSION_REQUIRED');
  assert.equal(buildMessage({ sender: { authenticated: true, isOwner: true }, target: { kind: 'none' }, text: 'x' }).reason, 'NO_MENTION_TARGET');
  assert.equal(buildMessage({ sender: { authenticated: true, isOwner: true }, target: { kind: 'staff', staffIds: ['kkomi'] }, text: '  ' }).reason, 'TEXT_REQUIRED');
});

test('CH-07 준비(전송 전)와 업무 생성은 분리되어 있다', () => {
  const stores = { taskStore: createTaskStore({ clock: () => Date.parse('2026-12-02T00:10:00+09:00') }) };
  const bridge = createChatDirectiveBridge({ office: stores, clock });
  const prepared = bridge.prepare({ scope: 'building', id: 'automation', sender: { authenticated: true, isOwner: true }, text: '예시 지시', title: '예시 지시' });
  assert.equal(prepared.ok, true);
  assert.equal(prepared.sent, false, '전송은 기존 방이 합니다');
  assert.equal(prepared.task, null, 'createTask=false 면 업무를 만들지 않습니다');
  assert.equal(stores.taskStore.list().length, 0);

  const withTask = bridge.prepare({ scope: 'building', id: 'automation', sender: { authenticated: true, isOwner: true }, text: '예시 지시', title: '예시 지시', createTask: true });
  assert.equal(withTask.task.executed, true);
  assert.equal(stores.taskStore.list().length, 1);
  assert.equal(bridge.capabilities.speakerPicker, false);
  assert.equal(bridge.capabilities.newChatEngine, false);
  assert.equal(bridge.capabilities.senderFromSessionOnly, true);
  assert.equal(bridge.capabilities.transport, 'existing_rtdb_messages');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`VILLAGE-FUNCTIONAL-CHAT: ALL ${count} TEST GROUPS PASSED`);
