/**
 * FINAL-K01 | 규칙 호환성 매트릭스 (2026-12-02 대표님·포로리 협의 반영)
 *
 *  1) 첨부 전용 `text: ""` 허용
 *  2) `PATCH`(상태·재시도·수정)·`DELETE`(한 건·방 전체) 호환
 *  3) 대표님이 허용 3계정 중 어느 계정으로 로그인해도 `senderId==="boss"` 발신
 *  + 사칭·어휘 위반은 거부(규칙과 같은 판정)
 */
import assert from 'node:assert/strict';

import { checkPatch, checkNewMessage } from '../../integration/live-readiness/rules.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const EMAILS = ['<ALLOWED_EMAIL_1>', '<ALLOWED_EMAIL_2>', '<ALLOWED_EMAIL_3>'];
const ctxFor = email => ({ auth: { email, emailVerified: true }, allowedEmails: EMAILS });
const ALLOWED = EMAILS.map(ctxFor);
const OUTSIDER = ctxFor('<NOT_ALLOWED_EMAIL>');

const NOW = 1796171177042;
const fullMessage = overrides => ({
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

test('X-01 대표님은 허용 3계정 어느 것으로 로그인해도 boss 로 보낼 수 있다', () => {
  for (const [index, ctx] of ALLOWED.entries()) {
    const result = checkNewMessage(fullMessage(), ctx);
    assert.equal(result.ok, true, `계정 ${index + 1}`);
  }
});

test('X-02 허용 목록 밖 계정은 boss 발신을 거부한다', () => {
  const result = checkNewMessage(fullMessage(), OUTSIDER);
  assert.equal(result.ok, false);
  assert.ok(result.failures.some(failure => failure.field === 'senderId'));
});

test('X-03 이름과 ID 가 어긋난 사칭은 거부한다', () => {
  const spoof = checkNewMessage(fullMessage({ senderId: 'kkoomi' }), ALLOWED[0]);
  assert.equal(spoof.ok, false);
  assert.ok(spoof.failures.some(failure => failure.field === 'sender'));
  const spoof2 = checkNewMessage(fullMessage({ sender: '꼬미', senderId: 'boss' }), ALLOWED[0]);
  assert.equal(spoof2.ok, false);
});

test('X-04 직원 발신과 모르는 화자 ID', () => {
  assert.equal(checkNewMessage(fullMessage({ senderId: 'kkoomi', sender: '꼬미' }), ALLOWED[0]).ok, true);
  assert.equal(checkNewMessage(fullMessage({ senderId: 'mungchi', sender: '뭉치' }), ALLOWED[0]).ok, true);
  const unknown = checkNewMessage(fullMessage({ senderId: 'hacker', sender: '해커' }), ALLOWED[0]);
  assert.equal(unknown.ok, false);
  assert.ok(unknown.failures.some(failure => failure.field === 'senderId'));
  assert.ok(unknown.failures.some(failure => failure.field === 'sender'));
});

test('X-05 본문 길이·target·멘션·상태 어휘', () => {
  assert.equal(checkNewMessage(fullMessage({ text: 'x'.repeat(5000) }), ALLOWED[0]).ok, true);
  assert.equal(checkNewMessage(fullMessage({ text: 'x'.repeat(5001) }), ALLOWED[0]).ok, false);
  assert.equal(checkNewMessage(fullMessage({ target: '' }), ALLOWED[0]).ok, true);
  assert.equal(checkNewMessage(fullMessage({ target: '@전체', mentions: ['@전체'] }), ALLOWED[0]).ok, true);
  assert.equal(checkNewMessage(fullMessage({ target: '@엉뚱' }), ALLOWED[0]).ok, false);
  assert.equal(checkNewMessage(fullMessage({ mentions: ['@엉뚱'] }), ALLOWED[0]).ok, false);
  assert.equal(checkNewMessage(fullMessage({ status: 'hacked' }), ALLOWED[0]).ok, false);
  for (const status of ['pending', 'received', 'working', 'answered', 'done', 'error', 'sent', 'seen', 'running', 'failed']) {
    assert.equal(checkPatch({ status }, ALLOWED[0]).ok, true, status);
  }
});

test('X-06 첨부 전용 메시지(text:"")를 허용한다', () => {
  const attachmentOnly = fullMessage({
    text: '',
    mentions: [],
    target: '',
    attachmentsV: 1,
    attachments: [{ name: '현황판.png', type: 'image/webp', size: 184320, kind: 'image', dataUrl: 'data:image/webp;base64,AAAA' }]
  });
  assert.equal(checkNewMessage(attachmentOnly, ALLOWED[0]).ok, true);
  assert.equal(checkPatch({ attachments: [{ name: 'a.pdf', type: 'application/pdf', size: 92160, kind: 'file', dataUrl: 'data:application/pdf;base64,BBBB' }] }, ALLOWED[0]).ok, true);
  assert.equal(checkPatch({ attachments: [{ name: 'a', type: 'x', size: 1, kind: 'video', dataUrl: 'data:x' }] }, ALLOWED[0]).ok, false, 'kind 어휘');
});

test('X-07 상태 PATCH (received·working·error) 와 재시도 PATCH', () => {
  assert.equal(checkPatch({ status: 'received', assignedTo: 'kkoomi' }, ALLOWED[0]).ok, true);
  assert.equal(checkPatch({ status: 'working' }, ALLOWED[0]).ok, true);
  assert.equal(checkPatch({ status: 'error', errorReason: '레뷰 로그인 세션 만료' }, ALLOWED[0]).ok, true);
  assert.equal(checkPatch({ status: 'error', errorReason: 'x'.repeat(301) }, ALLOWED[0]).ok, false);
  assert.equal(checkPatch({ status: 'received', assignedTo: 'boss' }, ALLOWED[0]).ok, false, 'assignedTo 는 직원만');
  const retry = { status: 'pending', retryCount: 2, retriedAt: NOW, errorReason: '' };
  assert.equal(checkPatch(retry, ALLOWED[0]).ok, true);
  assert.equal(checkPatch({ retryCount: -1 }, ALLOWED[0]).ok, false);
  assert.equal(checkPatch({ retryCount: 101 }, ALLOWED[0]).ok, false);
});

test('X-08 수정 PATCH 와 완료 표시', () => {
  const edit = { text: '@곰뎅 고친 지시', target: '@곰뎅', mentions: ['@곰뎅'], editedAt: NOW, editedAtISO: '2026-12-02T00:30:00.000Z' };
  assert.equal(checkPatch(edit, ALLOWED[1]).ok, true);
  assert.equal(checkPatch({ completedAtISO: '2026-12-02T00:40:00.000Z' }, ALLOWED[1]).ok, true, '기존 데이터에 있던 추가 필드');
});

test('X-09 삭제는 검사하지 않는다(한 건·방 전체)', () => {
  assert.equal(checkPatch(null, ALLOWED[0]).ok, true);
  assert.equal(checkPatch(undefined, ALLOWED[0]).ok, true);
  // 규칙도 삭제에는 .validate 를 평가하지 않는다 → 방 전체 DELETE /messages.json 도 .write 로만 판정
});

test('X-10 레거시 메시지(target:"대표님")의 상태 PATCH 도 통과한다', () => {
  const legacyReply = { sender: '꼬미', senderId: 'kkoomi', target: '대표님', mentions: [], text: '답장', createdAt: NOW, status: 'sent', replyTo: 'abc', room: 'pickle-office', v: 1 };
  // 레거시 값은 새로 쓰지 않지만, 새 값만 검사하는지 확인(기존 필드는 patch 에 없음)
  assert.equal(checkPatch({ status: 'done' }, ALLOWED[0]).ok, true);
  assert.equal(checkPatch({ errorReason: '' }, ALLOWED[0]).ok, true);
  assert.equal(legacyReply.target, '대표님', '기존 데이터는 수정하지 않음(참고용)');
});

test('X-11 새 메시지 필수 필드가 빠지면 거부한다', () => {
  const missing = checkNewMessage({ sender: '대표님', senderId: 'boss' }, ALLOWED[0]);
  assert.equal(missing.ok, false);
  assert.deepEqual(missing.missing.sort(), ['createdAt', 'room', 'status', 'text', 'v']);
});

test('X-12 모르는 필드는 규칙도 막지 않는다(추가 필드 호환)', () => {
  assert.equal(checkPatch({ someFutureField: { nested: true } }, ALLOWED[0]).ok, true);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`FINAL-K01 RULES COMPAT: ALL ${count} TEST GROUPS PASSED`);
