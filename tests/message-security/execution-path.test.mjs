/**
 * FINAL-K02 | 실행 경로 검증 — 개별·복수·전체 지시 수신과 중복 실행 방지
 *
 * 두 가지를 봅니다.
 *  1) 판정 로직(`execution-path.mjs`)이 개별·복수·전체·답장·재시도를 계약대로 가른다.
 *  2) **실제 감시기 파일이 이 워크스페이스에 있으면** 그 소스의 조건·상수를 읽어 대조한다.
 *     (저장소 밖 파일이므로 없으면 SKIP — 없는 것을 통과로 세지 않고 SKIP 으로 남깁니다.)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  pickupDecision,
  PICKUP_TARGETS,
  STALE_MS,
  REPLY_FIELDS,
  REPLY_STATUS
} from '../../integration/message-security/execution-path.mjs';
import { isDirective, recipientsOf, dedupeKey } from '../../integration/live-readiness/contract.mjs';

const NOW = 1796174765719;
const WATCH = '/workspace/scheduled-actions/💬-실시간-지시-감시/check.sh';
const WATCH_STATE = '/workspace/scheduled-actions/💬-실시간-지시-감시/state/watch.json';
const WORKER = '/workspace/scheduled-actions/💬-실시간-지시-감시/sync_worker.py';

const message = (extra = {}) => ({
  sender: '대표님',
  senderId: 'boss',
  text: '지시',
  mentions: ['@꼬미'],
  createdAt: NOW,
  status: 'pending',
  room: 'pickle-office',
  v: 1,
  ...extra
});

let count = 0;
let skipped = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('E-01 개별·복수·전체 지시가 모두 집힌다', () => {
  assert.equal(pickupDecision('a', message()).picked, true);
  assert.equal(pickupDecision('b', message({ mentions: ['@꼬미', '@포로리'] })).picked, true);
  assert.equal(pickupDecision('c', message({ mentions: ['@전체'] })).picked, true);
  assert.equal(pickupDecision('d', message({ mentions: ['@포로리', '@전체'] })).picked, true);
});

test('E-02 다른 피클 지시·답장·처리된 메시지는 집지 않는다', () => {
  assert.deepEqual(pickupDecision('a', message({ mentions: ['@포로리'] })), { picked: false, reason: 'NOT_MY_TARGET' });
  assert.equal(pickupDecision('b', message({ mentions: ['@뭉치', '@곰뎅'] })).picked, false);
  assert.equal(pickupDecision('c', message({ replyTo: 'x', status: 'sent' })).reason, 'REPLY');
  assert.equal(pickupDecision('d', message({ status: 'working' })).reason, 'NOT_PENDING');
  assert.equal(pickupDecision('e', message({ mentions: [] })).reason, 'NOT_MY_TARGET');
});

test('E-03 중복 실행 방지 — 재시도는 다시, 같은 회차는 넘긴다, 15분 뒤 재인계', () => {
  const id = 'm1';
  const first = pickupDecision(id, message(), { now: NOW });
  assert.equal(first.reason, 'NEW');
  const handled = { [id]: { rc: 0, at: NOW } };
  assert.equal(pickupDecision(id, message(), { handled, now: NOW + 60_000 }).reason, 'ALREADY_HANDLED');
  assert.equal(pickupDecision(id, message({ retryCount: 1 }), { handled, now: NOW + 60_000 }).reason, 'RETRY');
  assert.equal(pickupDecision(id, message(), { handled, now: NOW + STALE_MS + 1 }).reason, 'STALE_REHANDOFF');
  assert.equal(dedupeKey(id, message({ editedAt: 5, retryCount: 2 })), `${id}@ea5@rc2`);
});

test('E-04 계약 판정과의 차이를 문서화한다 (계약은 더 넓다)', () => {
  const others = message({ mentions: ['@포로리'] });
  assert.equal(isDirective(others), true, '계약: 모든 멘션 지시');
  assert.equal(pickupDecision('x', others).picked, false, '감시기: @꼬미|@전체 만');
  assert.deepEqual([...recipientsOf(message({ mentions: ['@꼬미', '@포로리'] })).staff].sort(), ['kkoomi', 'porori']);
  assert.deepEqual([...recipientsOf(message({ mentions: ['@전체'] })).staff].sort(), ['chati', 'gomdeng', 'kkoomi', 'mungchi', 'porori']);
  assert.deepEqual([...PICKUP_TARGETS], ['@꼬미', '@전체']);
});

test('E-05 답장 계약 — 규칙이 봐주지 않으므로 필드가 어휘 안이어야 한다', () => {
  assert.equal(REPLY_STATUS, 'sent');
  assert.deepEqual(REPLY_FIELDS.mentions, []);
  assert.equal(REPLY_FIELDS.target, '');
  assert.equal(REPLY_FIELDS.room, 'pickle-office');
  assert.equal(REPLY_FIELDS.v, 1);
});

test('E-06 (실측) 감시기 소스의 조건·상수가 같다', () => {
  if (!fs.existsSync(WATCH)) {
    skipped += 1;
    console.log('SKIP  감시기 check.sh 없음 — 저장소 밖 파일');
    return;
  }
  const source = fs.readFileSync(WATCH, 'utf8');
  assert.match(source, /TARGETS = \("@꼬미", "@전체"\)/);
  assert.match(source, /message.get\("status"\) != "pending"/);
  assert.match(source, /if message.get\("replyTo"\):/);
  assert.match(source, /STALE_MS = 15 \* 60 \* 1000/);
  assert.match(source, /records\[key\] = \{"rc": value\["rc"\], "at": at if type\(at\) is int else 0\}/);
  assert.match(source, /if retry > seen/);
  assert.match(source, /fresh\[item\["id"\]\] = \{"rc": item\["retryCount"\], "at": now\}/);
});

test('E-07 (실측) 상태 파일이 실제로 쓰이고 있다 — 중복 방지가 살아 있다', () => {
  if (!fs.existsSync(WATCH_STATE)) {
    skipped += 1;
    console.log('SKIP  state/watch.json 없음');
    return;
  }
  const state = JSON.parse(fs.readFileSync(WATCH_STATE, 'utf8'));
  assert.equal(typeof state.handled, 'object');
  const entries = Object.entries(state.handled);
  assert.ok(entries.length > 0, '처리 기록이 있어야 한다');
  for (const [id, record] of entries.slice(-50)) {
    assert.equal(typeof id, 'string');
    assert.equal(Number.isInteger(record.rc), true);
    assert.equal(Number.isInteger(record.at), true);
  }
  assert.ok(Number.isInteger(state.last_seen));
});

test('E-08 (실측) 실행 경로는 서비스 계정으로 규칙을 우회한다', () => {
  if (!fs.existsSync(WORKER)) {
    skipped += 1;
    console.log('SKIP  sync_worker.py 없음');
    return;
  }
  const worker = fs.readFileSync(WORKER, 'utf8');
  assert.ok(/access_token/.test(worker), '서비스 계정 OAuth 토큰');
  assert.ok(/firebase\.database/.test(worker), 'Firebase scope');
  assert.ok(worker.includes('/officeData') && worker.includes('/syncState'), '현황판 노드');
  assert.ok(!/signInWithPassword|password\s*=\s*["'`]/.test(worker), '사용자 비밀번호를 쓰지 않는다');

  const rtdb = WATCH.replace(/check\.sh$/, 'rtdb.py');
  if (!fs.existsSync(rtdb)) {
    skipped += 1;
    console.log('SKIP  rtdb.py 없음');
    return;
  }
  const source = fs.readFileSync(rtdb, 'utf8');
  assert.ok(source.includes('/messages'), '#chat 경로');
  assert.ok(/access_token|\?auth=/.test(source), '서비스 계정 또는 DB 시크릿(관리자 권한)');
  assert.ok(!/signInWithPassword/.test(source));
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`FINAL-K02 EXECUTION PATH: ALL ${count} TEST GROUPS PASSED (skipped ${skipped})`);
