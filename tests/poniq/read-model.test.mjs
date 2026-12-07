/**
 * 📦 포니크 사업관 읽기 모델 테스트 (2026-12-07)
 *
 *  · 미입고 물량을 재고로 세지 않는지
 *  · 값이 없을 때 0 이 아니라 미연동/확인 필요로 남는지
 *  · 4,000개 단일 표기(과거 오기)가 다시 나오지 않는지
 *  · 공개 스냅샷에 비공개 키(단가·잔금·시트 ID)가 들어오면 거부되는지
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import {
  FORBIDDEN_KEY_PATTERNS,
  STAGES,
  buildPoniqView,
  deriveProduct,
  validatePublicSnapshot
} from '../../modules/poniq/read-model.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const snapshot = JSON.parse(fs.readFileSync(path.join(here, '../../modules/poniq/snapshot.example.json'), 'utf8'));

test('예시 스냅샷은 공개 검증을 통과한다', () => {
  const result = validatePublicSnapshot(snapshot);
  assert.equal(result.ok, true, result.errors.join(', '));
});

test('단가·잔금·시트 ID 같은 비공개 키가 있으면 스냅샷을 거부한다', () => {
  for (const key of ['unitPrice', 'balanceCny', 'sheetId', 'spreadsheetId', 'trackingNo']) {
    const bad = { ...snapshot, extra: { [key]: 1 } };
    const result = validatePublicSnapshot(bad);
    assert.equal(result.ok, false, `${key} 는 거부돼야 한다`);
  }
  assert.ok(FORBIDDEN_KEY_PATTERNS.includes('unitprice'));
});

test('3PL 입고 전 물량은 재고가 아니라 이동 중으로 계산한다', () => {
  const view = buildPoniqView(snapshot, { now: '2026-12-07T17:00:00+09:00' });
  const lashes = view.products.filter(p => p.track === 'launch');
  assert.equal(lashes.length, 4);
  for (const p of lashes) {
    assert.equal(p.quantities.received, 0);
    assert.equal(p.quantities.onHand, 0);
    assert.equal(p.quantities.inTransit, 500);
    assert.match(p.stockLabel, /입고 재고 0개/);
    assert.match(p.stockLabel, /이동 중 500개/);
  }
  const orderedTotal = lashes.reduce((a, p) => a + p.quantities.ordered, 0);
  const onHandTotal = lashes.reduce((a, p) => a + p.quantities.onHand, 0);
  assert.equal(orderedTotal, 2000);
  assert.equal(onHandTotal, 0);
});

test('재고 KPI 는 0개를 실제 값으로 쓰되 이동 중 물량을 재고로 붙이지 않는다', () => {
  const view = buildPoniqView(snapshot, { now: '2026-12-07T17:00:00+09:00' });
  assert.equal(view.kpis.stock.status, 'connected');
  assert.equal(view.kpis.stock.value, '0개');
  assert.match(view.kpis.stock.note, /이동 중 2,000개\(재고 아님\)/);
});

test('발주 KPI 는 속눈썹/뷰러를 분리하고 4,000개 단일 표기를 하지 않는다', () => {
  const view = buildPoniqView(snapshot, { now: '2026-12-07T17:00:00+09:00' });
  assert.equal(view.kpis.order.value, '속눈썹 2,000 · 뷰러 2,000');
  assert.ok(!/^4,000/.test(view.kpis.order.value));
});

test('런칭 진행률은 고정값이 아니라 단계 완료 수에서 계산한다', () => {
  const view = buildPoniqView(snapshot, { now: '2026-12-07T17:00:00+09:00' });
  assert.equal(view.kpis.launchProgress.value, '20%');
  assert.match(view.kpis.launchProgress.note, /1\/5단계/);
  assert.deepEqual(view.stages.map(s => s.state), ['done', 'active', 'pending', 'pending', 'pending']);
});

test('양산이 확인되지 않은 사은품은 1단계 진행 중으로 두고 확인 필요로 표시한다', () => {
  const view = buildPoniqView(snapshot, { now: '2026-12-07T17:00:00+09:00' });
  const gift = view.products.find(p => p.track === 'gift');
  assert.equal(gift.stage.index, 0);
  assert.equal(gift.stage.state, 'active');
  assert.equal(gift.quantities.produced, null);
  assert.equal(gift.needsCheck, true);
  assert.equal(gift.nextAction, '양산 완료 여부 확인');
});

test('스냅샷이 없으면 전부 미연동이고 0 을 만들지 않는다', () => {
  const view = buildPoniqView(null, { now: '2026-12-07T17:00:00+09:00' });
  assert.equal(view.status, 'not_connected');
  assert.equal(view.connection.label, '미연결');
  for (const k of Object.values(view.kpis)) {
    assert.equal(k.value, '미연동');
    assert.equal(k.status, 'not_connected');
  }
});

test('읽기 실패는 미연동과 구분해 연동 오류로 표시한다', () => {
  const view = buildPoniqView(null, { now: '2026-12-07T17:00:00+09:00', error: true });
  assert.equal(view.status, 'error');
  assert.equal(view.connection.label, '연동 오류');
  assert.equal(view.kpis.stock.value, '연동 오류');
});

test('스냅샷이 오래되면 값을 유지하되 오래됨으로 표시한다', () => {
  const view = buildPoniqView(snapshot, { now: '2026-12-09T12:00:00+09:00', staleAfterHours: 24 });
  assert.equal(view.connection.freshness, 'stale');
  assert.equal(view.connection.freshnessLabel, '오래됨');
  assert.equal(view.connection.observedAt, snapshot.observedAt);
  assert.equal(view.kpis.stock.value, '0개');
});

test('입고 수량이 확인되지 않으면 재고는 0 이 아니라 미연동이고 단계는 확인 필요다', () => {
  const p = deriveProduct({
    id: 'X', model: 'X', track: 'launch', orderedQty: 100, producedQty: 100,
    forwarderOutQty: 100, receivedQty: null, soldQty: null
  });
  assert.equal(p.quantities.onHand, null);
  assert.equal(p.stockLabel, '입고 확인 미연동');
  assert.equal(p.needsCheck, true);

  const view = buildPoniqView({
    schemaVersion: 'poniq-public-1.0',
    observedAt: '2026-12-07T16:52:00+09:00',
    source: { title: 't' },
    products: [{ id: 'A', model: 'A', track: 'launch', orderedQty: 100, producedQty: 100, forwarderOutQty: 100, receivedQty: null, soldQty: null }]
  }, { now: '2026-12-07T17:00:00+09:00' });
  assert.equal(view.kpis.stock.status, 'not_connected');
  assert.equal(view.kpis.stock.value, '미연동');
});

test('판매 기록이 없으면 매출 KPI 는 0원이 아니라 미연동이다', () => {
  const view = buildPoniqView(snapshot, { now: '2026-12-07T17:00:00+09:00' });
  assert.equal(view.kpis.sales.value, '미연동');
  assert.equal(view.kpis.sales.status, 'not_connected');
});

test('단계 정의는 기획 v2 의 5단계 고정 순서다', () => {
  assert.deepEqual(STAGES.map(s => s.id), ['order', 'import', 'threepl', 'listing', 'sales']);
});
