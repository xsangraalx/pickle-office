/**
 * FINAL-K01 | `/messages` 라이브 계약 검사
 *  - 화자·멘션·상태 어휘
 *  - 개별·복수·전체 수신 대상
 *  - 감시 조건(지시 판정)·중복 키·상태 전이
 *  - 한 건 검사(오류 vs 레거시 경고)
 *  - 묶음 감사(본문 미노출)
 */
import assert from 'node:assert/strict';

import {
  CHAT_STAFF,
  SENDER_IDS,
  MENTIONS,
  MENTION_ALL,
  STATUS,
  canonicalStatus,
  chatStaff,
  senderNameOf,
  senderIdOfName,
  mentionsOf,
  deriveTarget,
  recipientsOf,
  isDirective,
  isReply,
  dedupeKey,
  canTransition,
  validateMessage,
  audit,
  MAX_TEXT
} from '../../integration/live-readiness/contract.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const NOW = 1796171177042;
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

test('C-01 화자·멘션 어휘는 계약 표 그대로다', () => {
  assert.deepEqual(SENDER_IDS, ['boss', 'gomdeng', 'kkoomi', 'porori', 'mungchi', 'chati']);
  assert.deepEqual([...MENTIONS].sort(), ['@곰뎅', '@꼬미', '@채티', '@포로리', '@뭉치', '@전체'].sort());
  assert.equal(CHAT_STAFF.length, 5);
  assert.equal(chatStaff('chati').contractId, 'chatty', '채팅 chati ↔ 계약 chatty');
  assert.equal(chatStaff('kkoomi').contractId, 'kkomi');
  assert.equal(chatStaff('mungchi').taskExecution, false, '뭉치는 채팅 전용(업무 실행 권한 없음)');
  assert.equal(senderNameOf('boss'), '대표님');
  assert.equal(senderIdOfName('대표님'), 'boss');
  assert.equal(senderNameOf('nobody'), null);
  assert.equal(chatStaff('nobody'), null);
});

test('C-02 개별·복수·전체 수신 대상과 답장 제외', () => {
  assert.deepEqual([...recipientsOf(msg()).staff], ['kkoomi']);
  assert.deepEqual([...recipientsOf(msg({ mentions: ['@곰뎅', '@포로리'], target: '@곰뎅' })).staff].sort(), ['gomdeng', 'porori']);
  assert.equal(recipientsOf(msg({ mentions: ['@전체'], target: '@전체' })).staff.length, 5);
  assert.equal(recipientsOf(msg({ mentions: ['@전체', '@꼬미'], target: '@전체' })).staff.length, 5, '전체+개별은 중복 없이 전원');
  assert.deepEqual([...recipientsOf(msg({ mentions: [], target: '' })).staff], [], '멘션 없으면 아무도');
  assert.deepEqual([...recipientsOf(msg({ replyTo: 'abc', mentions: ['@꼬미'] })).staff], [], '답장은 수신 대상 아님');
  assert.equal(isReply(msg({ replyTo: 'abc' })), true);

  assert.equal(deriveTarget(['@곰뎅', '@포로리']), '@곰뎅');
  assert.equal(deriveTarget(['@꼬미', '@전체']), '@꼬미', '직원 멘션이 @전체보다 우선');
  assert.equal(deriveTarget(['@전체']), MENTION_ALL);
  assert.equal(deriveTarget([]), '');
});

test('C-03 지시 판정은 감시기와 같은 조건이다(발신자 무관)', () => {
  assert.equal(isDirective(msg()), true);
  assert.equal(isDirective(msg({ senderId: 'kkoomi', sender: '꼬미' })), true, '말하는 사람을 잘못 골라도 지시');
  assert.equal(isDirective(msg({ status: 'received' })), false);
  assert.equal(isDirective(msg({ replyTo: 'abc' })), false);
  assert.equal(isDirective(msg({ mentions: [], target: '' })), false);
  assert.equal(isDirective(msg({ mentions: ['@곰뎅'], target: '@곰뎅' })), true, '다른 직원 멘션도 지시(그 직원이 집는다)');
});

test('C-04 중복 방지 키는 수정·재시도에 반응한다', () => {
  const base = dedupeKey('id1', msg());
  assert.equal(base, 'id1@ea0@rc0');
  assert.notEqual(dedupeKey('id1', msg({ editedAt: NOW })), base);
  assert.notEqual(dedupeKey('id1', msg({ retryCount: 1 })), base);
  assert.equal(dedupeKey('id1', msg({ retryCount: 0, text: '다른 본문' })), base, '본문만 바뀌면(수정 시각 없이) 같은 키');
});

test('C-05 상태 전이는 표대로만 허용한다', () => {
  assert.equal(canTransition('', 'pending').ok, true);
  assert.equal(canTransition('pending', 'received').ok, true);
  assert.equal(canTransition('received', 'working').ok, true);
  assert.equal(canTransition('working', 'done').ok, true);
  assert.equal(canTransition('working', 'answered').ok, true);
  assert.equal(canTransition('working', 'error').ok, true);
  assert.equal(canTransition('error', 'pending').ok, true, '재시도');
  assert.equal(canTransition('done', 'pending').ok, false);
  assert.equal(canTransition('sent', 'working').ok, false);
  assert.equal(canTransition('pending', 'hacked').ok, false);
  assert.equal(canTransition('weird', 'pending').ok, false);
  assert.equal(canonicalStatus('running'), 'working');
  assert.equal(canonicalStatus('failed'), 'error');
  assert.equal(canonicalStatus('seen'), 'received');
  assert.equal(canonicalStatus('nonsense'), null);
  assert.equal(canonicalStatus(''), '');
});

test('C-06 계약을 어긴 새 메시지는 오류로 잡는다', () => {
  const perfect = validateMessage(msg(), { id: 'x', now: NOW });
  assert.equal(perfect.ok, true);
  assert.deepEqual(perfect.errors, []);

  const spoof = validateMessage(msg({ senderId: 'kkoomi', sender: '대표님' }), { now: NOW });
  assert.equal(spoof.ok, false);
  assert.ok(spoof.errors.some(error => error.code === 'SENDER_MISMATCH'));

  const unknown = validateMessage(msg({ senderId: 'hacker', sender: '해커' }), { now: NOW });
  assert.ok(unknown.errors.some(error => error.code === 'UNKNOWN_SENDER_ID'));

  const long = validateMessage(msg({ text: 'x'.repeat(MAX_TEXT + 1) }), { now: NOW });
  assert.ok(long.errors.some(error => error.code === 'TEXT_TOO_LONG'));

  const badTarget = validateMessage(msg({ target: '@엉뚱' }), { now: NOW });
  assert.ok(badTarget.errors.some(error => error.code === 'UNKNOWN_TARGET'));

  const badMention = validateMessage(msg({ mentions: ['@엉뚱'] }), { now: NOW });
  assert.ok(badMention.errors.some(error => error.code === 'UNKNOWN_MENTION'));

  const badStatus = validateMessage(msg({ status: 'hacked' }), { now: NOW });
  assert.ok(badStatus.errors.some(error => error.code === 'UNKNOWN_STATUS'));

  const noCreated = validateMessage({ ...msg(), createdAt: undefined }, { now: NOW });
  assert.ok(noCreated.errors.some(error => error.code === 'MISSING_CREATED_AT'));
});

test('C-07 라이브 레거시와 첨부 전용은 경고·허용으로 구분한다', () => {
  const legacyMentions = msg({ mentions: undefined });
  delete legacyMentions.mentions;
  const a = validateMessage(legacyMentions, { now: NOW });
  assert.equal(a.ok, true);
  assert.ok(a.warnings.some(warning => warning.code === 'LEGACY_NO_MENTIONS'));

  const legacyTarget = validateMessage(msg({ replyTo: 'abc', mentions: [], target: '대표님', status: 'sent' }), { now: NOW });
  assert.equal(legacyTarget.ok, true);
  assert.ok(legacyTarget.warnings.some(warning => warning.code === 'LEGACY_TARGET'));
  assert.equal(legacyTarget.normalized.target, '');

  const attachmentOnly = validateMessage(msg({
    mentions: [],
    target: '',
    text: '',
    attachments: [{ name: 'a.png', type: 'image/webp', size: 1000, kind: 'image', dataUrl: 'data:image/webp;base64,AAAA' }]
  }), { now: NOW });
  assert.equal(attachmentOnly.ok, true, '첨부 전용 text:"" 허용');

  const tooMany = validateMessage(msg({
    attachments: Array.from({ length: 4 }, () => ({ name: 'a', type: 'image/webp', size: 1, kind: 'image', dataUrl: 'data:x' }))
  }), { now: NOW });
  assert.ok(tooMany.errors.some(error => error.code === 'ATTACHMENT_COUNT'));

  const tooBig = validateMessage(msg({
    attachments: [{ name: 'a', type: 'image/webp', size: 2 * 1024 * 1024, kind: 'image', dataUrl: 'data:x' }]
  }), { now: NOW });
  assert.ok(tooBig.errors.some(error => error.code === 'ATTACHMENT_TOO_LARGE'));

  const stale = validateMessage(msg({ createdAt: NOW - 20 * 60 * 1000 }), { now: NOW });
  assert.ok(stale.warnings.some(warning => warning.code === 'STALE_PENDING'));
});

test('C-08 묶음 감사는 개수·코드만 돌려주고 본문을 담지 않는다', () => {
  const corpus = {
    a: msg({ text: 'SECRETBODY 하나', createdAt: NOW }),
    b: msg({ mentions: ['@전체'], target: '@전체', text: 'SECRETBODY 둘', createdAt: NOW + 1000, senderId: 'porori', sender: '포로리' }),
    c: msg({ status: 'sent', replyTo: 'a', mentions: [], target: '대표님', text: 'SECRETBODY 답장' }),
    d: msg({ status: 'sent', replyTo: 'missing', mentions: [], target: '', text: 'SECRETBODY 고아' }),
    e: (() => { const item = msg({ text: 'SECRETBODY 레거시' }); delete item.mentions; return item; })(),
    f: msg({ status: 'working', text: 'SECRETBODY 작업중' }),
    // 2초 안 같은 발신자·같은 본문
    g: msg({ text: 'SECRETBODY 중복', createdAt: NOW + 10000 }),
    h: msg({ text: 'SECRETBODY 중복', createdAt: NOW + 11000 })
  };
  const report = audit(corpus, { now: NOW + 20000 });
  assert.equal(report.total, 8);
  assert.equal(report.byStatus.pending, 5, 'a·b·e·g·h');
  assert.equal(report.legacy.orphanReplies, 1);
  assert.equal(report.legacy.missingMentions, 1);
  assert.equal(report.legacy.legacyTarget, 1);
  assert.equal(report.pending.length, 4, '멘션이 있는 pending 만 지시(e 제외)');
  assert.equal(report.pendingByRecipient.kkoomi, 4, 'a·g·h + @전체(b)');
  assert.equal(report.pendingByRecipient.porori, 1);
  assert.equal(report.anomalyCounts.DUPLICATE_SENDER_TEXT, 1);
  assert.ok(!JSON.stringify(report).includes('SECRETBODY'), '감사 결과에 본문이 없어야 함');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`FINAL-K01 CONTRACT: ALL ${count} TEST GROUPS PASSED`);
