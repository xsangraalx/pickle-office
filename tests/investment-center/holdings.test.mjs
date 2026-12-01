/**
 * INVESTMENT-CENTER 7-1 · 7-2 | 투자 현황 요약과 보유 종목
 */
import assert from 'node:assert/strict';

import { parseSheet, emptySheet } from '../../integration/investment-center/schema.mjs';
import { buildHoldingsView } from '../../integration/investment-center/holdings.mjs';
import { buildSummaryView, buildPerformanceView } from '../../integration/investment-center/performance.mjs';
import { createQuoteProvider, QUOTE_MODE } from '../../integration/investment-center/quotes.mjs';
import { DEMO_SHEET_VALUES } from '../../integration/functional-upgrade/preview/preview-data.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const READ_AT = '2026-12-01T09:05:00.000Z';
const sheet = parseSheet(DEMO_SHEET_VALUES, { readAt: READ_AT });

test('HD-01 보유 종목은 시트에 있는 종목만 낸다(임의 고정 없음)', () => {
  const view = buildHoldingsView({ sheet });
  assert.equal(view.status, 'OK');
  assert.deepEqual(view.rows.map(row => row.name), ['예시전자', '예시화학']);
  assert.deepEqual(view.rows.map(row => row.ticker), ['KRX:000001', 'KRX:000002']);
  assert.equal(view.rows.some(row => row.name.includes('삼성')), false);
});

test('HD-02 현재가·평균매입·수량·금액·손익·수익률·비중·배당을 담는다', () => {
  const view = buildHoldingsView({ sheet });
  const first = view.rows[0];
  assert.equal(first.price, 75000);
  assert.equal(first.priceSource, 'sheet:주식수익률');
  assert.equal(first.priceAsOf, READ_AT);
  assert.equal(first.avgCost, 70000);
  assert.equal(first.quantity, 30);
  assert.equal(first.cost, 2100000);
  assert.equal(first.value, 2250000);
  assert.equal(first.pnl, 150000);
  assert.equal(first.rate, 7.14);
  assert.equal(first.weight, 67.57);
  assert.equal(first.dividend, null, '배당 열이 없으면 null');
  assert.equal(first.chart, null);
  assert.equal(first.disclosures, null);
  assert.equal(first.reports, null);
});

test('HD-03 시뮬레이션은 실제 보유 합계에 섞지 않는다', () => {
  const view = buildHoldingsView({ sheet });
  assert.equal(view.totals.value, 3_330_000);
  assert.equal(view.totals.cost, 3_300_000);
  assert.equal(view.totals.count, 2);
  assert.equal(view.simulated.length, 1);
  assert.equal(view.simulated[0].name, '예시바이오');
  assert.equal(view.rows.every(row => row.name !== '예시바이오'), true);
});

test('HD-04 평가금액이 없으면 가격×수량으로 계산하고 derived 표시', () => {
  const rows = [
    ['종목명', '티거', '매입가', '수량', '현재가(자동)', '매입금액', '평가금액', '평가손익', '수익률'],
    ['예시종목', 'KRX:999999', '1,000', '10', '1,200', '10,000', '', '']
  ];
  const parsed = parseSheet(rows, { readAt: READ_AT });
  const view = buildHoldingsView({ sheet: parsed });
  const row = view.rows[0];
  assert.equal(row.value, 12000);
  assert.equal(row.pnl, 2000);
  assert.equal(row.derived.value, true);
  assert.equal(row.derived.pnl, true);
  assert.equal(row.weight, 100);
});

test('HD-05 시세·차트·공시·보고서는 연결됐을 때만 붙는다', async () => {
  const quotes = createQuoteProvider({ mode: QUOTE_MODE.DEMO, clock: () => Date.parse('2026-12-02T00:10:00+09:00') });
  await quotes.getQuote('KRX:000001');
  const charts = new Map([['KRX:000001', { series: [{ at: '12-01', value: 74000 }], source: 'demo' }]]);
  const disclosures = new Map([['KRX:000001', [{ title: '예시 공시' }]]]);
  const reports = new Map([['KRX:000001', [{ id: 'r1', title: '예시 보고' }]]]);
  const view = buildHoldingsView({ sheet, quotes, charts, disclosures, reports });
  const first = view.rows[0];
  assert.equal(first.quoteStatus, 'stale', '마지막 정상값은 stale 로 표시합니다');
  assert.equal(first.quote.synthetic, true);
  assert.equal(first.chart.series.length, 1);
  assert.equal(first.disclosures.length, 1);
  assert.equal(first.reports.length, 1);
  const second = view.rows[1];
  assert.equal(second.quoteStatus, 'not_connected');
});

test('HD-06 시트가 없거나 비면 미연결/빈 값', () => {
  const none = buildHoldingsView({ sheet: emptySheet('NOT_CONNECTED') });
  assert.equal(none.status, 'NOT_CONNECTED');
  assert.deepEqual(none.rows, []);
  assert.equal(buildHoldingsView({}).status, 'NOT_CONNECTED');
});

test('SM-01 투자 현황 요약은 평가액·원금·손익·수익률·연간 목표를 담는다', () => {
  const holdingsView = buildHoldingsView({ sheet });
  const performance = buildPerformanceView({
    holdingsView,
    sheet,
    flows: { deposits: 12_000_000, withdrawals: 1_000_000, netContributions: 11_000_000 },
    dividends: { total: 96_000 },
    targets: { annualReturn: 2_000_000, annualAsset: 20_000_000, year: 2027, monthsElapsed: 11 },
    history: { points: [{ period: '2026-11', value: 1_350_000 }], previousValue: 3_150_000 }
  });
  const summary = buildSummaryView({ holdingsView, performance });
  assert.equal(summary.status, 'OK');
  assert.equal(summary.totals.value, 3_330_000);
  assert.equal(summary.totals.cost, 3_300_000);
  assert.equal(summary.totals.pnl, 30_000);
  assert.equal(summary.totals.cumulativeRate, 0.91);
  assert.equal(summary.totals.dayPnl, null, '시세가 없으면 당일 손익을 만들지 않음');
  assert.equal(summary.totals.dayPnlStatus, 'quote_not_connected');
  assert.equal(summary.annualTarget.status, 'OK');
  assert.equal(summary.monthlyTrend.status, 'OK');
  assert.match(summary.source, /주식수익률/);
  assert.equal(summary.asOf, READ_AT);
});

test('SM-02 당일 평가손익은 시세가 있을 때만 계산한다', async () => {
  const quotes = createQuoteProvider({
    mode: QUOTE_MODE.LIVE,
    approved: true,
    clock: () => Date.parse('2026-12-02T00:10:00+09:00'),
    fetchQuote: async symbol => ({ symbol, price: 1, change: 100, changeRate: 1, delay: 'realtime', asOf: '2026-12-01T09:00:00.000Z', source: 'free' })
  });
  await quotes.getQuote('KRX:000001');
  await quotes.getQuote('KRX:000002');
  const holdingsView = buildHoldingsView({ sheet, quotes });
  const summary = buildSummaryView({ holdingsView });
  assert.equal(summary.totals.dayPnl, 100 * 30 + 100 * 10);
  assert.equal(summary.totals.dayPnlStatus, 'ok');
});

test('SM-03 시트가 없으면 요약도 미연결이고 숫자를 만들지 않는다', () => {
  const summary = buildSummaryView({ holdingsView: buildHoldingsView({ sheet: emptySheet('NOT_CONNECTED') }) });
  assert.equal(summary.status, 'NOT_CONNECTED');
  assert.equal(summary.totals.value, null);
  assert.equal(summary.totals.cumulativeRate, null);
  assert.equal(summary.annualTarget.status, 'NOT_CONNECTED');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`INVESTMENT-HOLDINGS-SUMMARY: ALL ${count} TEST GROUPS PASSED`);
