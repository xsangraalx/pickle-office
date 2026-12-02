/**
 * VILLAGE-V1.2-P 6 — 토큰 소진 직원 관리
 *  - 확인된 소진 직원은 @전체·신규 배정에서 빠진다.
 *  - 단순 무응답은 소진으로 승격하지 않는다.
 *  - 소진 시각 이후 그 직원이 다시 회신하면 자동 복귀한다.
 */
import assert from 'node:assert/strict';
import {
  AVAILABILITY, exhaustedRecords, resetExhausted, setExhausted, staffAvailability
} from '../../integration/daily-ops/staff-availability.mjs';
import { resolveTarget } from '../../js/village-final.src.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('ok ' + String(passed).padStart(2, '0') + ' ' + name);
}

resetExhausted();

test('기본값 — 곰뎅은 토큰 소진으로 기록돼 있다', () => {
  const records = exhaustedRecords();
  const gomdeng = records.find(record => record.staffId === 'gomdeng');
  assert.ok(gomdeng);
  assert.ok(gomdeng.since);
  assert.match(String(gomdeng.basis), /토큰/);
});

test('@전체는 소진 직원을 빼고 나머지 셋에게 보낸다', () => {
  const out = resolveTarget({ type: 'all' });
  assert.deepEqual(out.mentions, ['@뭉치', '@포로리']);
  assert.match(String(out.note), /곰뎅/);
});

test('소진 직원을 직접 지정하면 대상이 되지 않고 이유를 남긴다', () => {
  const out = resolveTarget({ type: 'staff', ids: ['gomdeng'] });
  assert.equal(out.kind, 'none');
  assert.equal(out.reason, 'QUOTA_EXHAUSTED');
  assert.match(String(out.note), /토큰 소진/);
});

test('무응답은 소진으로 승격하지 않는다', () => {
  const snap = staffAvailability({ messages: [], watching: { mungchi: { state: 'no_response' } } });
  assert.equal(snap.byStaff.mungchi.state, AVAILABILITY.NO_RESPONSE);
  assert.equal(snap.exhausted.includes('mungchi'), false);
});

test('소진 시각 이후 회신이 확인되면 자동 복귀한다', () => {
  const since = Date.parse('2026-12-02T20:00:00+09:00');
  const snap = staffAvailability({ messages: [{ senderId: 'gomdeng', createdAt: since + 60_000 }] });
  assert.equal(snap.byStaff.gomdeng.recovered, true);
  assert.equal(snap.byStaff.gomdeng.state, AVAILABILITY.AVAILABLE);
  assert.equal(snap.exhausted.includes('gomdeng'), false);
  /* 화면은 회신을 본 순간 표를 해제하고, 그 뒤 @전체는 다시 네 명 전원이다. */
  setExhausted('gomdeng', null);
  setExhausted('kkomi', null);
  assert.deepEqual(resolveTarget({ type: 'all' }).mentions, ['@전체']);
  resetExhausted();
});

test('세션 안에서 소진 표시를 해제할 수 있다', () => {
  setExhausted('gomdeng', null);
  assert.equal(exhaustedRecords().some(record => record.staffId === 'gomdeng'), false);
  resetExhausted();
  assert.ok(exhaustedRecords().some(record => record.staffId === 'gomdeng'));
});

console.log('\nSTAFF-AVAILABILITY: ALL ' + passed + ' TESTS PASSED');
