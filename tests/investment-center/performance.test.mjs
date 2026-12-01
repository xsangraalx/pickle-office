/**
 * INVESTMENT-CENTER 7-3 | 수익률 · 투자 목표
 *  - 입출금과 투자수익 분리
 *  - 실현/미실현 분리, 미실현 이익 중복 집계 금지
 *  - 배당 별도, 값이 없으면 null
 */
import assert from 'node:assert/strict';

import { parseSheet, emptySheet } from '../../integration/investment-center/schema.mjs';
import { buildHoldingsView } from '../../integration/investment-center/holdings.mjs';
import { buildPerformanceView, realizedFromSheet } from '../../integration/investment-center/performance.mjs';
import { DEMO_SHEET_VALUES } from '../../integration/functional-upgrade/preview/preview-data.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const sheet = parseSheet(DEMO_SHEET_VALUES, { readAt: '2026-12-01T09:05:00.000Z' });
const holdingsView = buildHoldingsView({ sheet });

test('PF-01 실현손익은 시트 합계 줄에서 오고 수수료는 거래별로 반영된다', () => {
  const realized = realizedFromSheet(sheet);
  assert.equal(realized.value, 1_450_000);
  assert.equal(realized.source, 'sheet_labeled_total');
  assert.equal(realizedFromSheet(emptySheet()), null);
});

test('PF-02 실현·미실현·배당을 분리하고 실현+미실현을 연간 수익으로 쓰지 않는다', () => {
  const view = buildPerformanceView({
    holdingsView,
    sheet,
    dividends: { total: 96_000, source: 'demo' },
    flows: { deposits: 12_000_000, withdrawals: 1_000_000, netContributions: 11_000_000 },
    targets: { annualReturn: 2_000_000, year: 2027, monthsElapsed: 11 }
  });
  assert.equal(view.realized.value, 1_450_000);
  assert.equal(view.unrealized.value, 30_000);
  assert.equal(view.dividends.total, 96_000);
  assert.equal(view.investmentReturn, 1_546_000, '실현 + 배당');
  assert.equal(view.annualReturn, 1_546_000, '연간 수익 = 실현 기준');
  assert.notEqual(view.annualReturn, 1_450_000 + 30_000, '미실현을 더하지 않습니다');
  assert.equal(view.reconciliation.realizedPlusUnrealized, 1_480_000, '검산용으로만 표시');
  assert.match(view.reconciliation.note, /중복 집계 금지/);
  assert.match(view.annualReturnRule, /미실현 제외/);
});

test('PF-03 입출금은 수익률 분모로만 쓰고 수익에 더하지 않는다', () => {
  const view = buildPerformanceView({
    holdingsView,
    sheet,
    dividends: { total: 96_000 },
    flows: { deposits: 12_000_000, withdrawals: 1_000_000, netContributions: 11_000_000 }
  });
  assert.equal(view.flows.netContributions, 11_000_000);
  assert.equal(view.investmentReturn, 1_546_000, '입금액이 수익에 섞이지 않음');
  assert.equal(view.cumulativeReturnRate, 14.05);
});

test('PF-04 순투입금이 없으면 수익률을 만들지 않는다', () => {
  const view = buildPerformanceView({ holdingsView, sheet, dividends: { total: 96_000 } });
  assert.equal(view.flows.netContributions, null);
  assert.equal(view.cumulativeReturnRate, null);
  assert.equal(view.flows.status, 'NOT_CONNECTED');
});

test('PF-05 연간 목표·달성률과 월 수익률', () => {
  const view = buildPerformanceView({
    holdingsView,
    sheet,
    dividends: { total: 96_000 },
    flows: { netContributions: 11_000_000 },
    targets: { annualReturn: 2_000_000, annualAsset: 20_000_000, year: 2027, monthsElapsed: 11 }
  });
  assert.equal(view.annualTarget.target, 2_000_000);
  assert.equal(view.annualTarget.achieved, 1_546_000);
  assert.equal(view.annualTarget.rate, 77.3);
  assert.equal(view.monthlyReturnRate, 1.28);
  assert.equal(view.asset.yearlyTarget, 20_000_000);
});

test('PF-06 자산 성장은 이전 값이 있을 때만 계산한다', () => {
  const view = buildPerformanceView({ holdingsView, sheet, history: { previousValue: 3_150_000 } });
  assert.equal(view.asset.value, 3_330_000);
  assert.equal(view.asset.growth, 5.71);
  const unknown = buildPerformanceView({ holdingsView, sheet });
  assert.equal(unknown.asset.growth, null);
});

test('PF-07 만다라트 투자 KPI 는 전달된 값만(목표·KPI 생성 없음)', () => {
  const withKpi = buildPerformanceView({ holdingsView, sheet, mandalaKpi: { goalId: 'M27-07-02', title: '예시 목표', target: 2_000_000, measured: 1_546_000, progress: 77.3, source: 'demo' } });
  assert.equal(withKpi.mandalaKpi.status, 'OK');
  assert.equal(withKpi.mandalaKpi.goalId, 'M27-07-02');
  const without = buildPerformanceView({ holdingsView, sheet });
  assert.equal(without.mandalaKpi.status, 'NOT_CONNECTED');
  assert.equal(without.mandalaKpi.progress, undefined);
});

test('PF-08 월별 추이·배당·시트 미연결 상태를 정직하게 표시', () => {
  const view = buildPerformanceView({ holdingsView, sheet });
  assert.equal(view.monthlyTrend.status, 'NOT_CONNECTED');
  assert.equal(view.dividends.status, 'NOT_CONNECTED');
  assert.equal(view.dividends.total, null);
  const withHistory = buildPerformanceView({ holdingsView, sheet, history: { points: [{ period: '2026-11', value: 1_350_000 }], source: 'demo' } });
  assert.equal(withHistory.monthlyTrend.status, 'OK');
  assert.equal(withHistory.monthlyTrend.points.length, 1);
});

test('PF-09 시트가 없으면 실현손익도 null(0 아님)', () => {
  const view = buildPerformanceView({ holdingsView: buildHoldingsView({ sheet: emptySheet() }), sheet: null });
  assert.equal(view.realized.value, null);
  assert.equal(view.realized.status, 'NOT_CONNECTED');
  assert.equal(view.investmentReturn, null);
  assert.equal(view.annualReturn, null);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`INVESTMENT-PERFORMANCE: ALL ${count} TEST GROUPS PASSED`);
