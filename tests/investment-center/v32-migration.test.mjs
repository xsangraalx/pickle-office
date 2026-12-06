/**
 * INVESTMENT-CENTER v3.2 | 초기 데이터 이전·§6 대조 테스트
 *
 * 시트와 같은 열 배치(B2:J7 / A19:K34)를 합성 값으로 재현한다.
 * 실제 개인 값은 저장소에 두지 않는다.
 */
import assert from 'node:assert/strict';
import {
  EXCLUDED_SCOPES,
  MIGRATION_SCOPE,
  buildMigration,
  describeVerification,
  readHoldingsBlock,
  readRealizedBlock
} from '../../integration/investment-center/v32/migration.mjs';
import { ISSUE } from '../../integration/investment-center/v32/trades.mjs';

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log('PASS', name);
}

/* B2:J7 과 같은 모양 — A열은 범위 밖이라 시작 열은 B. */
const HOLDINGS = [
  ['이뚜꿀 보유주식', '실시간 현재가 반영', '', '', '', '', '', ''],
  ['종목명', '티거', '매입가', '수량', '현재가(자동)', '매입금액', '평가금액', '평가손익', '수익률'],
  ['테스트전자', 'KRX:000001', 10000, 10, 12000, 100000, 120000, 20000, 0.2],
  ['테스트화학', 'KRX:000002', 20000, 3, 15000, 60000, 45000, -15000, -0.25],
  ['', '', '', '', '', 160000, 165000, 5000, ''],
  ['', '', '', '', '', '', '', '', '']
];

/* A19:K34 와 같은 모양 — A열부터 11열. */
const REALIZED = [
  ['', '테스트 실현수익', '', '', '', '', '', '', '', -10300],
  ['', '종목명', '티거', '매입가', '수량', '매도 가격', '매입금액', '평가금액', '수수료', '평가손익', '수익률'],
  [46206, '테스트전자', 'KRX:000001', 10000, 5, 12000, 50000, 60000, '', 10000, 0.2],
  [46210, '테스트화학', 'KRX:000002', 20000, 3, 15000, 60000, 45000, 300, -15300, -0.255],
  [46211, '테스트중공업', 'KRX:000003', 5000, 10, 5000, 50000, 49500, '', -500, -0.01],
  ['', '테스트소재', 'KRX:000004', 1000, 100, 900, 100000, 90000, 500, -10500, -0.116667],
  [46217, '테스트기계', 'KRX:000005', 30000, 1, 36000, 30000, 36000, 200, 6000, 0.2],
  ['', '', '', '', '', '', '', '', '', '', '']
];

test('보유 블록 — 종목 2건과 합계 줄을 분리', () => {
  const block = readHoldingsBlock(HOLDINGS);
  assert.equal(block.holdings.length, 2);
  assert.equal(block.holdings[0].ticker, '000001');
  assert.equal(block.holdings[0].cost, 100000);
  assert.equal(block.recordedTotals.cost, 160000);
  assert.equal(block.recordedTotals.value, 165000);
});

test('실현 블록 — 거래 5건, 제목 줄 합계는 따로', () => {
  const block = readRealizedBlock(REALIZED);
  assert.equal(block.trades.length, 5);
  assert.equal(block.labeledTotals.length, 1);
  assert.equal(block.labeledTotals[0].values.at(-1).value, -10300);
});

test('거래일 직렬값이 날짜로 바뀐다', () => {
  const block = readRealizedBlock(REALIZED);
  assert.equal(block.trades[0].date, '2026-07-03');
  assert.equal(block.trades[3].date, null, 'A열이 빈 행은 null');
});

test('§6 — 수수료를 뺀 검증 손익이 따로 계산된다', () => {
  const block = readRealizedBlock(REALIZED);
  const chemical = block.trades.find(trade => trade.name === '테스트화학');
  assert.equal(chemical.realizedPnl, -15300);
  assert.equal(chemical.recorded.pnl, -15300);
});

test('§6 — 수수료가 매도금액에 내장된 행을 FEE_IN_PROCEEDS 로 표시', () => {
  const block = readRealizedBlock(REALIZED);
  const embedded = block.trades.find(trade => trade.name === '테스트중공업');
  assert.ok(embedded.flags.includes(ISSUE.FEE_IN_PROCEEDS));
  assert.equal(embedded.realizedPnl, -500);
});

test('§6 — 거래일 누락은 DATE_MISSING, 날짜를 만들지 않는다', () => {
  const block = readRealizedBlock(REALIZED);
  const missingDate = block.issues.find(issue => issue.code === ISSUE.DATE_MISSING);
  assert.ok(missingDate);
  assert.equal(missingDate.cell, 'A24');
});

test('§6 — 수익률 분모가 매도금액이면 K열 위치와 함께 잡는다', () => {
  const block = readRealizedBlock(REALIZED);
  const fixed = block.issues.filter(issue => issue.code === ISSUE.RATE_DENOMINATOR_FIXED);
  assert.ok(fixed.some(issue => issue.cell === 'K24'));
  const trade = block.trades.find(item => item.name === '테스트소재');
  assert.equal(trade.realizedReturn, -0.105);
  assert.equal(trade.recorded.returnRate, -0.116667);
});

test('§6 — 손익이 어긋난 행은 PNL_MISMATCH', () => {
  const block = readRealizedBlock(REALIZED);
  const mismatch = block.issues.find(issue => issue.code === ISSUE.PNL_MISMATCH);
  assert.ok(mismatch);
  assert.equal(mismatch.cell, 'J25');
  assert.equal(mismatch.detail.pnlDelta, 200);
});

test('이전 보고서 — 건수·합계·차이', () => {
  const report = buildMigration({ holdingsValues: HOLDINGS, realizedValues: REALIZED, readAt: '2026-12-04T08:40:00Z' });
  assert.equal(report.verification.counts.holdings, 2);
  assert.equal(report.verification.counts.trades, 5);
  assert.equal(report.verification.openingCost, 160000);
  assert.equal(report.verification.openingCostMatchesRecorded, true);
  assert.equal(report.verification.realized.recorded, -10300);
  assert.equal(report.verification.realized.verified, -10500);
  assert.equal(report.verification.realized.delta, -200);
  assert.equal(report.readAt, '2026-12-04T08:40:00Z');
});

test('이전 범위와 제외 대상을 값으로 남긴다', () => {
  const report = buildMigration({ holdingsValues: HOLDINGS, realizedValues: REALIZED });
  assert.equal(report.scope.holdings, MIGRATION_SCOPE.holdings);
  assert.equal(report.scope.realized, MIGRATION_SCOPE.realized);
  assert.deepEqual(report.excluded.map(item => item.scope), EXCLUDED_SCOPES.map(item => item.scope));
});

test('오류 셀 목록 — J·K·A 셀 주소가 남는다', () => {
  const report = buildMigration({ holdingsValues: HOLDINGS, realizedValues: REALIZED });
  for (const cell of ['I21', 'I23', 'A24', 'K24', 'J25', 'K25']) {
    assert.ok(report.verification.errorCells.includes(cell), cell);
  }
});

test('사람용 요약 — 차이 건수와 셀', () => {
  const report = buildMigration({ holdingsValues: HOLDINGS, realizedValues: REALIZED });
  const summary = describeVerification(report);
  assert.equal(summary.ok, false);
  assert.ok(summary.cells.includes('A24'));
  assert.equal(summary.realizedDelta, -200);
});

test('원본 값은 recorded 에 그대로 남는다', () => {
  const report = buildMigration({ holdingsValues: HOLDINGS, realizedValues: REALIZED });
  const trade = report.trades.find(item => item.name === '테스트소재');
  assert.equal(trade.recorded.cost, 100000);
  assert.equal(trade.recorded.proceeds, 90000);
  assert.equal(trade.recorded.fee, 500);
});

test('값이 비면 합계도 null (0 으로 채우지 않음)', () => {
  const report = buildMigration({ holdingsValues: HOLDINGS, realizedValues: [['', '', ''], ['', '종목명']] });
  assert.equal(report.verification.counts.trades, 0);
  assert.equal(report.verification.realized.verified, null);
});

test('입력을 바꾸지 않는다', () => {
  const holdings = JSON.stringify(HOLDINGS);
  const realized = JSON.stringify(REALIZED);
  buildMigration({ holdingsValues: HOLDINGS, realizedValues: REALIZED });
  assert.equal(JSON.stringify(HOLDINGS), holdings);
  assert.equal(JSON.stringify(REALIZED), realized);
});

console.log(`V32-MIGRATION: ALL ${count} TEST GROUPS PASSED`);
