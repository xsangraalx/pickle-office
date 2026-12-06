/**
 * INVESTMENT-CENTER v3.2 | 거래·보유·검증 계산식 테스트
 *
 * 합성 값만 쓴다 — 실제 개인 투자 데이터는 저장소에 두지 않는다.
 */
import assert from 'node:assert/strict';
import {
  ISSUE,
  TRADE_SIDE,
  TRADE_STATUS,
  applyTradeChange,
  buildLedger,
  buildSummary,
  compareRecorded,
  computeRealized,
  normalizeDate,
  normalizeTicker,
  percent,
  pricePositions,
  ratioOf,
  tradeId
} from '../../integration/investment-center/v32/trades.mjs';

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log('PASS', name);
}

const OPENING = [{ ticker: '000001', name: '테스트전자', quantity: 10, cost: 10000 }];
const buy = (over = {}) => ({ id: 'b1', ticker: '000001', name: '테스트전자', side: TRADE_SIDE.BUY, date: '2026-12-01', quantity: 10, price: 1100, fee: 0, gross: 11000, cost: 11000, status: TRADE_STATUS.ACTIVE, ...over });
const sell = (over = {}) => ({ id: 's1', ticker: '000001', name: '테스트전자', side: TRADE_SIDE.SELL, date: '2026-12-02', quantity: 5, price: 1200, fee: 100, gross: 6000, proceeds: 6000, status: TRADE_STATUS.ACTIVE, ...over });

test('§6 수수료를 뺀 실현손익', () => {
  const result = computeRealized({ quantity: 10, price: 1000, sellPrice: 1200, fee: 300 });
  assert.equal(result.cost, 10000);
  assert.equal(result.proceeds, 12000);
  assert.equal(result.pnl, 1700);
  assert.equal(result.returnRate, 0.17);
});

test('수수료가 없으면 feeKnown=false 이고 손익은 수수료 0으로 계산', () => {
  const result = computeRealized({ quantity: 10, price: 1000, sellPrice: 1200, fee: null });
  assert.equal(result.feeKnown, false);
  assert.equal(result.pnl, 2000);
});

test('기록된 순매도금액이 있으면 그것을 매도금액으로 쓴다', () => {
  const result = computeRealized({ quantity: 10, price: 1000, sellPrice: 1200, fee: null, netProceeds: 11900 });
  assert.equal(result.grossProceeds, 12000);
  assert.equal(result.proceeds, 11900);
  assert.equal(result.pnl, 1900);
});

test('§6 J열 오류 — 수수료 누락을 PNL_MISMATCH 로 잡는다', () => {
  const computed = computeRealized({ quantity: 10, price: 1000, sellPrice: 1200, fee: 300, netProceeds: 12000 });
  const comparison = compareRecorded({ recordedPnl: 2000, recordedReturn: 0.2, recordedProceeds: 12000, computed });
  assert.ok(comparison.flags.includes(ISSUE.PNL_MISMATCH));
  assert.equal(comparison.detail.pnlDelta, 300);
  assert.equal(comparison.verified.pnl, 1700);
});

test('§6 K열 오류 — 수익률 분모가 매도금액이면 RATE_DENOMINATOR_FIXED', () => {
  const computed = computeRealized({ quantity: 10, price: 1000, sellPrice: 900, fee: 0, netProceeds: 9000 });
  const comparison = compareRecorded({ recordedPnl: -1000, recordedReturn: -0.111111, recordedProceeds: 9000, computed });
  assert.ok(comparison.flags.includes(ISSUE.RATE_DENOMINATOR_FIXED));
  assert.equal(comparison.verified.returnRate, -0.1);
});

test('수수료가 매도금액에 섞여 있으면 FEE_IN_PROCEEDS', () => {
  const computed = computeRealized({ quantity: 10, price: 1000, sellPrice: 1200, fee: null, netProceeds: 11900 });
  const comparison = compareRecorded({ recordedPnl: 1900, recordedReturn: 0.19, recordedProceeds: 11900, computed });
  assert.ok(comparison.flags.includes(ISSUE.FEE_IN_PROCEEDS));
  assert.equal(comparison.detail.proceedsDelta, -100);
});

test('값이 없으면 계산도 null (0 으로 채우지 않음)', () => {
  const result = computeRealized({ quantity: null, price: 1000, sellPrice: 1200 });
  assert.equal(result.cost, null);
  assert.equal(result.pnl, null);
  assert.equal(result.returnRate, null);
});

test('보유 계산 — 시작 보유 + 추가 매수 평균단가', () => {
  const ledger = buildLedger([buy()], { opening: OPENING });
  const position = ledger.positions[0];
  assert.equal(position.quantity, 20);
  assert.equal(position.cost, 21000);
  assert.equal(position.avgCost, 1050);
});

test('매도 시 실현손익과 잔여 보유 계산', () => {
  const ledger = buildLedger([buy(), sell()], { opening: OPENING });
  const entry = ledger.entries.find(item => item.side === TRADE_SIDE.SELL);
  assert.equal(entry.costPart, 5250);
  assert.equal(entry.realizedPnl, 650);
  assert.equal(ledger.positions[0].quantity, 15);
  assert.equal(ledger.positions[0].cost, 15750);
  assert.equal(ledger.realized.pnl, 650);
  assert.equal(ledger.realized.returnRate, ratioOf(650, 5250));
});

test('보유보다 많이 매도하면 OVERSOLD 로 남는다', () => {
  const ledger = buildLedger([sell({ quantity: 999 })], { opening: OPENING });
  assert.ok(ledger.issues.some(issue => issue.code === ISSUE.OVERSOLD));
});

test('취소된 거래는 장부에서 빠진다(이력은 보존)', () => {
  const trades = [buy(), sell({ status: TRADE_STATUS.CANCELED })];
  const ledger = buildLedger(trades, { opening: OPENING });
  assert.equal(ledger.positions[0].quantity, 20);
  assert.equal(ledger.realized.count, 0);
});

test('전량 매도하면 보유 목록에서 빠진다', () => {
  const ledger = buildLedger([sell({ quantity: 10, fee: 0 })], { opening: OPENING });
  assert.equal(ledger.positions.length, 0);
  assert.equal(ledger.realized.pnl, 2000);
});

test('시세가 없으면 평가금액·손익은 null', () => {
  const ledger = buildLedger([], { opening: OPENING });
  const priced = pricePositions(ledger.positions, {});
  assert.equal(priced.rows[0].value, null);
  assert.equal(priced.rows[0].pnl, null);
  assert.equal(priced.totals.value, null);
});

test('시세가 있으면 평가손익과 수익률을 계산', () => {
  const ledger = buildLedger([], { opening: OPENING });
  const priced = pricePositions(ledger.positions, { '000001': { price: 1100, asOf: '2026-12-04T06:30:00.000Z', source: 'test', delay: 'realtime' } });
  assert.equal(priced.rows[0].value, 11000);
  assert.equal(priced.rows[0].pnl, 1000);
  assert.equal(priced.totals.pnl, 1000);
  assert.equal(priced.totals.returnRate, 0.1);
});

test('상단 지표 — 실현과 평가를 구분하고 누적수익률은 계산하지 않는다', () => {
  const ledger = buildLedger([sell()], { opening: OPENING });
  const priced = pricePositions(ledger.positions, { '000001': { price: 1100, asOf: '2026-12-04T06:30:00.000Z', source: 'test', delay: 'realtime' } });
  const summary = buildSummary({ ledger, valuation: priced });
  assert.equal(summary.realizedPnl, 900);
  assert.equal(summary.evaluationPnl, 500);
  assert.equal(summary.investmentPnl, 1400);
  assert.equal(summary.cumulativeReturnRate, null);
  assert.equal(summary.cumulativeReturnReason, 'CAPITAL_FLOW_UNKNOWN');
});

test('거래 수정은 원본을 SUPERSEDED 로 남기고 새 행을 만든다', () => {
  const before = [buy({ id: 'x1' })];
  const result = applyTradeChange(before, { tradeId: 'x1', action: 'update', patch: { quantity: 7 }, now: 1 });
  assert.equal(result.trades.length, 2);
  assert.equal(result.trades[0].status, TRADE_STATUS.SUPERSEDED);
  assert.equal(result.changed.quantity, 7);
  assert.equal(result.changed.supersedes, 'x1');
});

test('거래 취소는 상태만 바꾼다', () => {
  const before = [buy({ id: 'x1' })];
  const result = applyTradeChange(before, { tradeId: 'x1', action: 'cancel', now: 1 });
  assert.equal(result.trades[0].status, TRADE_STATUS.CANCELED);
  assert.equal(result.trades[0].quantity, 10);
});

test('없는 거래를 수정하면 TRADE_NOT_FOUND', () => {
  const result = applyTradeChange([], { tradeId: 'nope', action: 'cancel' });
  assert.equal(result.issues[0].code, 'TRADE_NOT_FOUND');
});

test('날짜 직렬값과 표기를 모두 YYYY-MM-DD 로', () => {
  assert.equal(normalizeDate(46206), '2026-07-03');
  assert.equal(normalizeDate('2026.7.3'), '2026-07-03');
  assert.equal(normalizeDate('2026년 7월 3일'), '2026-07-03');
  assert.equal(normalizeDate('2026-02-30'), null);
  assert.equal(normalizeDate(''), null);
});

test('종목 코드는 6자리만, KRX: 접두어 허용', () => {
  assert.equal(normalizeTicker('KRX:005930'), '005930');
  assert.equal(normalizeTicker('5930'), null);
  assert.equal(normalizeTicker(null), null);
});

test('같은 거래는 같은 ID — 중복 입력 방지', () => {
  const a = tradeId({ ticker: '000001', side: 'buy', date: '2026-12-01', quantity: 5, price: 1000 });
  const b = tradeId({ ticker: '000001', side: 'buy', date: '2026-12-01', quantity: 5, price: 1000 });
  const c = tradeId({ ticker: '000001', side: 'buy', date: '2026-12-01', quantity: 6, price: 1000 });
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test('퍼센트 변환', () => {
  assert.equal(percent(0.12345), 12.35);
  assert.equal(percent(null), null);
});

test('계산은 입력을 바꾸지 않는다', () => {
  const trades = [buy(), sell()];
  const before = JSON.stringify(trades);
  buildLedger(trades, { opening: OPENING });
  assert.equal(JSON.stringify(trades), before);
});

console.log(`V32-TRADES: ALL ${count} TEST GROUPS PASSED`);
