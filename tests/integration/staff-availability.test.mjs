/**
 * VILLAGE-V1.2-P 6 — 토큰 소진 직원 관리 (2026-12-03 근거 기반 복귀 반영)
 *  - 확인된 소진 직원은 @전체·신규 배정에서 빠진다.
 *  - 단순 무응답은 소진으로 승격하지 않는다.
 *  - 소진 시각 이후 그 직원이 다시 회신하면 자동 복귀한다.
 *  - 산출물 커밋 같은 복귀 근거가 있으면 '소진'으로 계속 표시하지 않는다(꼬미·곰뎅 2026-12-03).
 *  - 확인할 수 없는 상태는 '확인 안 됨'으로 둔다.
 */
import assert from 'node:assert/strict';
import {
  AVAILABILITY, availabilityLabel, exhaustedHistory, exhaustedRecords, isEvidenceRecovered,
  resetExhausted, setExhausted, staffAvailability
} from '../../integration/daily-ops/staff-availability.mjs';
import { resolveTarget } from '../../js/village-final.src.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('ok ' + String(passed).padStart(2, '0') + ' ' + name);
}

resetExhausted();

test('기본값 — 꼬미·곰뎅은 복귀 근거(산출물 커밋)가 남아 있고 지금은 소진이 아니다', () => {
  const history = exhaustedHistory();
  for (const [staffId, expected] of [['kkomi', 'd8de4dd'], ['gomdeng', '155f912']]) {
    const record = history.find(item => item.staffId === staffId);
    assert.ok(record, `${staffId} 이력이 있어야 한다`);
    assert.ok(record.since);
    assert.ok(record.recoveredAt, `${staffId} 복귀 시각이 기록돼야 한다`);
    assert.ok(String(record.recoveryBasis).includes(expected), `${staffId} 복귀 근거에 ${expected} 가 있어야 한다`);
    assert.equal(isEvidenceRecovered(record), true);
  }
  assert.deepEqual(exhaustedRecords(), [], '복귀 근거가 있는 기록은 현재 소진 목록에 없는다');
});

test('복귀한 직원은 @전체에서 빠지지 않는다', () => {
  const out = resolveTarget({ type: 'all' });
  assert.deepEqual(out.mentions, ['@전체']);
  assert.equal(out.note, null);
});

test('확인된 소진 직원은 @전체에서 빠지고 직접 지정도 막힌다', () => {
  setExhausted('kkomi', { name: '꼬미', since: '2026-12-03T09:00:00+09:00', basis: '테스트 — 확인된 소진' });
  const all = resolveTarget({ type: 'all' });
  assert.equal(all.mentions.includes('@꼬미'), false);
  assert.match(String(all.note), /꼬미/);

  const direct = resolveTarget({ type: 'staff', ids: ['kkomi'] });
  assert.equal(direct.kind, 'none');
  assert.equal(direct.reason, 'QUOTA_EXHAUSTED');
  assert.match(String(direct.note), /토큰 소진/);
  setExhausted('kkomi', null);
});

test('무응답은 소진으로 승격하지 않는다', () => {
  const snap = staffAvailability({ messages: [], watching: { mungchi: { state: 'no_response' } } });
  assert.equal(snap.byStaff.mungchi.state, AVAILABILITY.NO_RESPONSE);
  assert.equal(snap.exhausted.includes('mungchi'), false);
});

test('소진 시각 이후 회신이 확인되면 자동 복귀한다', () => {
  const since = '2026-12-03T09:00:00+09:00';
  setExhausted('gomdeng', { name: '곰뎅', since, basis: '테스트 — 확인된 소진' });
  const snap = staffAvailability({ messages: [{ senderId: 'gomdeng', createdAt: Date.parse(since) + 60_000 }] });
  assert.equal(snap.byStaff.gomdeng.recovered, true);
  assert.equal(snap.byStaff.gomdeng.state, AVAILABILITY.AVAILABLE);
  assert.equal(snap.exhausted.includes('gomdeng'), false);
  setExhausted('gomdeng', null);
});

test('복귀 근거가 없는 기록은 계속 소진으로 표시하고 문구를 구분한다', () => {
  setExhausted('porori', { name: '포로리', since: '2026-12-03T09:00:00+09:00', basis: '테스트' });
  const snap = staffAvailability({ messages: [] });
  assert.equal(snap.byStaff.porori.state, AVAILABILITY.QUOTA_EXHAUSTED);
  assert.equal(snap.byStaff.porori.reason, 'TOKEN_EXHAUSTED');
  assert.equal(availabilityLabel(snap.byStaff.porori), '토큰 소진 · 복귀 대기');
  setExhausted('porori', null);
});

test('세션 안에서 소진 표시를 해제할 수 있다', () => {
  setExhausted('kkomi', { name: '꼬미', since: '2026-12-03T09:00:00+09:00', basis: '테스트' });
  assert.ok(exhaustedRecords().some(record => record.staffId === 'kkomi'));
  assert.ok(exhaustedHistory().some(record => record.staffId === 'kkomi'), '소진 중에는 이력에 남는다');
  setExhausted('kkomi', null);
  assert.equal(exhaustedRecords().some(record => record.staffId === 'kkomi'), false);
  /* null 은 세션 한정 해제 — 기본 이력까지 감춘다(새로고침하면 원래 근거로 돌아온다). */
  assert.equal(exhaustedHistory().some(record => record.staffId === 'kkomi'), false);
  resetExhausted();
  assert.ok(exhaustedHistory().some(record => record.staffId === 'kkomi' && record.recoveredAt));
});

test('확인할 수 없는 상태는 미확인으로 표시한다', () => {
  assert.equal(availabilityLabel(null), '확인 안 됨');
  assert.equal(availabilityLabel({ state: AVAILABILITY.AVAILABLE }), '정상');
  assert.equal(availabilityLabel({ state: AVAILABILITY.NO_RESPONSE }), '응답 지연(무응답)');
});

resetExhausted();
console.log('\nSTAFF-AVAILABILITY: ALL ' + passed + ' TESTS PASSED');
