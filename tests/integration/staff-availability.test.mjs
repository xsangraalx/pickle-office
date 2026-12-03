/**
 * VILLAGE-V1.2-P 6 — 토큰 소진 직원 관리 (2026-12-03 지시 반영: 메시지 기반 복귀 제거 · 미확인은 unknown)
 *  - 확인된 소진 직원만 @전체·신규 배정에서 빠진다.
 *  - 단순 무응답은 소진으로 승격하지 않는다.
 *  - **메시지(회신)는 복귀 근거가 아니다** — 실제 산출물 근거(recoveredAt/recoveryBasis)만 복귀로 인정한다.
 *  - 근거가 없으면 '확인 안 됨'(unknown)으로 둔다. 소진으로 단정하지 않는다.
 *  - 산출물 커밋 같은 복귀 근거가 있으면 '소진'으로 계속 표시하지 않는다(꼬미·곰뎅 2026-12-03).
 */
import assert from 'node:assert/strict';
import {
  AVAILABILITY, availabilityLabel, availabilityOf, exhaustedHistory, exhaustedRecords, isEvidenceRecovered,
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
    assert.equal(availabilityOf(record), AVAILABILITY.AVAILABLE);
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

test('메시지 기반 복귀는 하지 않는다 — 소진 이후 회신이 있어도 unknown 이다', () => {
  const since = '2026-12-03T09:00:00+09:00';
  setExhausted('gomdeng', { name: '곰뎅', since, basis: '테스트 — 확인된 소진' });
  const snap = staffAvailability({
    messages: [
      { senderId: 'gomdeng', createdAt: Date.parse(since) + 60_000, text: '복귀했습니다' }
    ]
  });
  assert.equal(snap.byStaff.gomdeng.recovered, false, '회신은 복귀 근거가 아니다');
  assert.equal(snap.byStaff.gomdeng.state, AVAILABILITY.QUOTA_EXHAUSTED, '명시적으로 확인된 소진은 유지된다');
  assert.equal(snap.byStaff.gomdeng.lastMessageAt, Date.parse(since) + 60_000, '회신 시각은 참고값으로만 남는다');
  setExhausted('gomdeng', null);
});

test('복귀 근거가 없는 이력은 소진이 아니라 확인 안 됨(unknown)이다', () => {
  setExhausted('porori', { name: '포로리', since: '2026-12-03T09:00:00+09:00', basis: '테스트' });
  setExhausted('porori', null);
  const records = [{ staffId: 'porori', name: '포로리', since: '2026-12-03T09:00:00+09:00', basis: '과거 확인' }];
  const snap = staffAvailability({ messages: [], records });
  assert.equal(snap.byStaff.porori.state, AVAILABILITY.UNKNOWN);
  assert.equal(snap.byStaff.porori.reason, 'TOKEN_STATE_UNVERIFIED');
  assert.equal(snap.byStaff.porori.recovered, false);
  assert.equal(availabilityLabel(snap.byStaff.porori), '확인 안 됨');
  assert.equal(snap.exhausted.includes('porori'), false, '미확인 직원을 소진으로 단정해 빼지 않는다');
});

test('복귀 근거가 있으면 미확인·소진이 아니라 정상이다', () => {
  const records = [{
    staffId: 'gomdeng', name: '곰뎅', since: '2026-12-02T20:00:00+09:00',
    recoveredAt: '2026-12-03T04:30:04+09:00', recoveryBasis: '커밋 155f912'
  }];
  const snap = staffAvailability({ messages: [], records });
  assert.equal(snap.byStaff.gomdeng.state, AVAILABILITY.AVAILABLE);
  assert.equal(snap.byStaff.gomdeng.reason, 'RESET_CONFIRMED_EVIDENCE');
  assert.equal(availabilityLabel(snap.byStaff.gomdeng), '정상');
});

test('basis 만으로는 지금 소진을 만들지 않는다 — confirmed 가 필요하다', () => {
  const records = [{ staffId: 'kkomi', name: '꼬미', since: '2026-12-03T00:20:00+09:00', basis: '대표님 지시' }];
  assert.equal(availabilityOf(records[0]), AVAILABILITY.UNKNOWN);
  assert.equal(availabilityOf({ ...records[0], confirmed: true }), AVAILABILITY.QUOTA_EXHAUSTED);
});

test('복귀 근거가 있는 직원도 새로 소진이 확인되면 소진으로 바뀐다', () => {
  /* 곰뎅은 산출물 근거로 복귀 상태 — 새 확인은 그 근거를 덮는다(과거 복귀가 지금 상태를 가리지 않게). */
  setExhausted('gomdeng', { name: '곰뎅', basis: '테스트 — 다시 소진 확인' });
  const record = exhaustedHistory().find(item => item.staffId === 'gomdeng');
  assert.equal(record.recoveredAt, null, '새 소진 확인은 이전 복귀 시각을 지운다');
  assert.equal(availabilityOf(record), AVAILABILITY.QUOTA_EXHAUSTED);
  assert.ok(exhaustedRecords().some(item => item.staffId === 'gomdeng'));
  setExhausted('gomdeng', null);
  resetExhausted();
  assert.equal(availabilityOf(exhaustedHistory().find(item => item.staffId === 'gomdeng')), AVAILABILITY.AVAILABLE, '기본 이력은 다시 근거로 복귀');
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
  assert.equal(availabilityLabel({ state: AVAILABILITY.UNKNOWN }), '확인 안 됨');
  assert.equal(availabilityLabel({ state: AVAILABILITY.QUOTA_EXHAUSTED }), '토큰 소진 확인 · 복귀 미확인');
});

resetExhausted();
console.log('\nSTAFF-AVAILABILITY: ALL ' + passed + ' TESTS PASSED');
