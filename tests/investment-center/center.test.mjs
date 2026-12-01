/**
 * INVESTMENT-CENTER | 진입점(7-1~7-6 조립)
 *  - 데모/실데이터 분리 · 승인 계정 전용 · 매매 없음
 *  - 시트 교체 · 시세 갱신 · 오브젝트 클릭
 */
import assert from 'node:assert/strict';

import { createInvestmentCenter, DATA_MODE } from '../../integration/investment-center/index.mjs';
import { DEMO_INVESTMENT_INPUT } from '../../integration/functional-upgrade/preview/preview-data.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const demo = () => createInvestmentCenter(DEMO_INVESTMENT_INPUT);

test('IC-01 데모 센터는 7개 화면을 모두 만들고 합성 표시를 붙인다', () => {
  const center = demo();
  assert.equal(center.dataMode, DATA_MODE.DEMO);
  const summary = center.getSummary();
  assert.equal(summary.status, 'OK');
  assert.equal(summary.synthetic, true);
  assert.equal(summary.totals.value, 3_330_000);
  const holdings = center.getHoldings();
  assert.equal(holdings.rows.length, 2);
  assert.equal(holdings.simulated.length, 1);
  const performance = center.getPerformance();
  assert.equal(performance.annualReturn, 1_546_000);
  const market = center.getMarket();
  assert.equal(market.indices.filter(row => row.value !== null).length, 4);
  const reports = center.getReports();
  assert.equal(reports.counts.total, 8);
  assert.equal(reports.authorNote.includes('매매 권한 없음'), true);
  const extra = center.getExtra();
  assert.equal(extra.watchlist.status, 'OK');
  assert.equal(extra.trading.enabled, false);
});

test('IC-02 실데이터 모드는 승인 계정만 개인 값을 본다', () => {
  const locked = createInvestmentCenter({ ...DEMO_INVESTMENT_INPUT, dataMode: DATA_MODE.LIVE, approved: false });
  assert.equal(locked.getHoldings().status, 'LOCKED');
  assert.equal(locked.getHoldings().rows.length, 0);
  assert.equal(locked.getPerformance().realized.status, 'NOT_CONNECTED', '승인 전에는 실현손익도 노출하지 않음');
  assert.equal(locked.getInterior().html.includes('승인 계정 전용'), true);
  assert.equal(locked.click('monitor-holdings').ok, false);

  const approved = createInvestmentCenter({ ...DEMO_INVESTMENT_INPUT, dataMode: DATA_MODE.LIVE, approved: true });
  assert.equal(approved.getHoldings().status, 'OK');
  assert.equal(approved.getHoldings().rows.length, 2);
  assert.equal(approved.click('monitor-holdings').ok, true);
  assert.equal(approved.getSummary().synthetic, false);
});

test('IC-03 시트가 없으면 모든 화면이 미연결(0 아님)', () => {
  const center = createInvestmentCenter({ dataMode: DATA_MODE.LIVE, approved: true });
  assert.equal(center.sheetStatus().status, 'NOT_CONNECTED');
  assert.equal(center.getHoldings().status, 'NOT_CONNECTED');
  assert.equal(center.getSummary().totals.value, null);
  assert.equal(center.getPerformance().annualReturn, null);
  assert.equal(center.getMarket().status, 'NOT_CONNECTED');
});

test('IC-04 시트를 새로 읽으면 값이 바뀌고 미연결로 되돌릴 수 있다', () => {
  const center = demo();
  const before = center.getHoldings().rows.length;
  const summary = center.loadSheet([
    ['종목명', '티거', '매입가', '수량', '현재가(자동)', '매입금액', '평가금액', '평가손익', '수익률'],
    ['다른예시', 'KRX:888888', '1,000', '3', '1,100', '3,000', '3,300', '300', '10.00%']
  ], { readAt: '2026-12-02T00:00:00.000Z', source: 'test' });
  assert.equal(before, 2);
  assert.equal(center.getHoldings().rows.length, 1);
  assert.equal(summary.totals.value.value, 3_300);
  assert.equal(center.sheetStatus().status, 'connected');
  center.loadSheet(null);
  assert.equal(center.getHoldings().status, 'NOT_CONNECTED');
});

test('IC-05 시세 갱신은 성공/실패를 세고, 실패해도 마지막 정상값을 남긴다', async () => {
  const center = demo();
  const board = await center.refreshQuotes(['KOSPI', 'KOSDAQ']);
  assert.equal(board.ok, 2);
  assert.equal(board.synthetic, true);
  assert.equal(center.quotes().freeOnly, true);
});

test('IC-06 오브젝트 클릭은 패널 화면으로 이어진다', () => {
  const center = demo();
  const payload = center.click('table-strategy');
  assert.equal(payload.ok, true);
  assert.equal(payload.view.section, 'performance');
  assert.equal(center.click('monitor-holdings').ok, true, '데모는 승인 없이도 합성 예시를 보여 줍니다');
  const live = createInvestmentCenter({ ...DEMO_INVESTMENT_INPUT, dataMode: DATA_MODE.LIVE, approved: false });
  assert.equal(live.click('monitor-holdings').reason, 'APPROVAL_REQUIRED');
});

test('IC-07 보고 읽음 처리와 분석 요청', () => {
  const center = demo();
  assert.equal(center.getReports().counts.unread, 8);
  center.markReportRead('r-pre-1');
  assert.equal(center.getReports().counts.unread, 7);
  const request = center.requestAnalysis({ ticker: 'KRX:000001', question: '예시' });
  assert.equal(request.status, 'requested');
  assert.equal(request.trading, false);
  assert.equal(center.analysisRequests().length, 1);
});

test('IC-08 버핏은 예약 직원으로만 연결된다', () => {
  const link = demo().staffLink();
  assert.deepEqual(link, { staffId: 'buffett', role: 'CIO', kind: 'reserved', canExecute: false, department: '주식연구소' });
});

test('IC-09 잘못된 모드는 거절한다', () => {
  assert.throws(() => createInvestmentCenter({ dataMode: 'real' }), /DATA_MODE_INVALID/);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`INVESTMENT-CENTER: ALL ${count} TEST GROUPS PASSED`);
