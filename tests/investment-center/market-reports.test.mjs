/**
 * INVESTMENT-CENTER 7-4 · 7-5 · 7-6 | 시장분석 · 버핏 보고 · 추가 투자관리
 */
import assert from 'node:assert/strict';

import { buildMarketView, MARKET_SYMBOLS, buildIndexRows } from '../../integration/investment-center/market.mjs';
import { createReportStore, createAnalysisRequestQueue, REPORT_TYPE } from '../../integration/investment-center/reports.mjs';
import { createExtraInvesting, buildWatchlist, buildJournal, buildDividendCalendar, buildYearlyTargets, buildDisclosureAlerts, TRADING } from '../../integration/investment-center/extra.mjs';
import { QUOTE_DELAY, QUOTE_STATUS } from '../../integration/investment-center/quotes.mjs';
import { parseSheet } from '../../integration/investment-center/schema.mjs';
import { DEMO_SHEET_VALUES, DEMO_REPORTS } from '../../integration/functional-upgrade/preview/preview-data.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('MK-01 지수 4종은 연결이 없으면 값 없이 미연결이다', () => {
  const view = buildMarketView();
  assert.equal(view.status, 'NOT_CONNECTED');
  assert.deepEqual(view.indices.map(row => row.ticker), MARKET_SYMBOLS.map(symbol => symbol.ticker));
  for (const row of view.indices) {
    assert.equal(row.status, QUOTE_STATUS.NOT_CONNECTED);
    assert.equal(row.value, null);
    assert.equal(row.delayLabel, '시세 구분 미확인');
  }
  assert.equal(view.calendar.status, 'NOT_CONNECTED');
  assert.equal(view.news.status, 'NOT_CONNECTED');
  assert.equal(view.disclosures.status, 'NOT_CONNECTED');
});

test('MK-02 지수·환율은 지연 구분과 기준시각·출처를 값마다 표시', () => {
  const rows = buildIndexRows({
    KOSPI: { price: 2548.31, change: 12.4, changeRate: 0.49, delay: QUOTE_DELAY.CLOSE, asOf: '2026-12-01T06:30:00.000Z', source: 'free_provider', status: 'ok' },
    USDKRW: { price: 1382.5, change: -4.2, changeRate: -0.3, delay: QUOTE_DELAY.DELAYED, asOf: '2026-12-01T06:30:00.000Z', source: 'free_provider', status: 'ok' }
  });
  const kospi = rows.find(row => row.ticker === 'KOSPI');
  assert.equal(kospi.value, 2548.31);
  assert.equal(kospi.changeRate, 0.49);
  assert.equal(kospi.delayLabel, '종가');
  assert.equal(kospi.asOf, '2026-12-01T06:30:00.000Z');
  assert.equal(kospi.source, 'free_provider');
  const fx = rows.find(row => row.ticker === 'USDKRW');
  assert.equal(fx.delayLabel, '지연');
  const view = buildMarketView({ indexQuotes: { KOSPI: { price: 2548.31, change: 1, changeRate: 0.04, delay: 'close', asOf: '2026-12-01T06:30:00.000Z', source: 'free' } } });
  assert.equal(view.status, 'PARTIAL');
});

test('MK-03 공시는 기관 표시와 공식 여부를 함께 준다', () => {
  const view = buildMarketView({
    disclosures: [
      { title: '예시 공시', company: '예시전자', source: 'DART', at: '2026-12-01T00:00:00.000Z' },
      { title: '예시 뉴스성 공시', company: '예시화학', source: 'OTHER', at: '2026-12-01T00:00:00.000Z' }
    ],
    risks: [{ title: '환율', level: 'medium' }]
  });
  assert.equal(view.disclosures.status, 'OK');
  assert.equal(view.disclosures.items[0].official, true);
  assert.equal(view.disclosures.items[1].official, false);
  assert.equal(view.risks.items[0].level, 'medium');
});

test('RP-01 보고 저장소는 필수 항목·종류를 검증한다', () => {
  assert.throws(() => createReportStore({ items: [{ type: REPORT_TYPE.PRE_MARKET, title: 'x', at: '2026-12-01T00:00:00.000Z' }] }), /REPORT_ID_REQUIRED/);
  assert.throws(() => createReportStore({ items: [{ id: 'a', type: 'nonsense', title: 'x', at: '2026-12-01T00:00:00.000Z' }] }), /REPORT_TYPE_INVALID/);
  assert.throws(() => createReportStore({ items: [{ id: 'a', type: 'weekly', title: 'x', at: 'nope' }] }), /REPORT_AT_INVALID/);
});

test('RP-02 8종 보고를 종류·종목으로 조회하고 읽음 처리한다', () => {
  const store = createReportStore({ items: DEMO_REPORTS, clock: () => Date.parse('2026-12-02T00:10:00+09:00') });
  assert.equal(store.status, 'OK');
  assert.equal(store.counts().total, 8);
  assert.equal(store.list({ type: REPORT_TYPE.PRE_MARKET }).length, 1);
  assert.equal(store.list({ type: REPORT_TYPE.PRE_MARKET })[0].typeLabel, '장전 보고');
  assert.equal(store.bySymbol('KRX:000001').length, 2);
  assert.equal(store.counts().unread, 8);
  const read = store.markRead('r-pre-1');
  assert.equal(read.marked, true);
  assert.equal(store.counts().unread, 7);
  assert.equal(store.get('r-pre-1').unread, false);
  assert.equal(store.get('nope'), null);
  assert.equal(store.markRead('nope').marked, false);
});

test('RP-03 분석 요청은 기록만 하고 매매하지 않는다', () => {
  const delivered = [];
  const queue = createAnalysisRequestQueue({ clock: () => Date.parse('2026-12-02T00:10:00+09:00'), sink: item => delivered.push(item) });
  const request = queue.request({ ticker: 'KRX:000001', name: '예시전자', question: '실적 리뷰' });
  assert.equal(request.status, 'requested');
  assert.equal(request.executed, false);
  assert.equal(request.trading, false);
  assert.equal(queue.tradingEnabled, false);
  assert.equal(delivered.length, 1);
  assert.equal(queue.request({}).status, 'refused');
  assert.equal(queue.list().length, 1);
});

test('EX-01 관심 종목은 시트 관심종목 블록에서 온다', () => {
  const sheet = parseSheet(DEMO_SHEET_VALUES, { readAt: null });
  const watchlist = buildWatchlist({ sheet });
  assert.equal(watchlist.status, 'OK');
  assert.equal(watchlist.items[0].name, '예시소재');
  assert.equal(watchlist.items[0].source, 'sheet_watchlist');
  assert.equal(buildWatchlist({}).status, 'NOT_CONNECTED');
});

test('EX-02 투자 일지는 기록된 것만 최신순', () => {
  const journal = buildJournal([
    { id: 'j1', at: '2026-11-20T00:00:00.000Z', ticker: 'A', title: '이전', decision: '관망' },
    { id: 'j2', at: '2026-11-30T00:00:00.000Z', ticker: 'B', title: '최근', decision: '매수 검토' },
    { id: 'j3', at: '없는날짜', title: '버림' }
  ]);
  assert.equal(journal.status, 'OK');
  assert.deepEqual(journal.items.map(item => item.id), ['j2', 'j1']);
  assert.equal(buildJournal([]).status, 'NOT_CONNECTED');
});

test('EX-03 배당 캘린더는 일정과 지급 내역을 나누고 예상 배당을 만들지 않는다', () => {
  const calendar = buildDividendCalendar({
    events: [{ ticker: 'A', name: '예시', exDate: '2026-12-15', payDate: '2026-12-28', amount: null, source: 'demo' }],
    dividends: { total: 96000, entries: [{ ticker: 'A', name: '예시', at: '2026-11-27', amount: 96000 }] }
  });
  assert.equal(calendar.status, 'OK');
  assert.equal(calendar.upcoming.length, 1);
  assert.equal(calendar.upcoming[0].amount, null, '예상 배당을 채우지 않습니다');
  assert.equal(calendar.received.length, 1);
  assert.equal(calendar.totalReceived, 96000);
  assert.equal(buildDividendCalendar({}).status, 'NOT_CONNECTED');
});

test('EX-04 연도별 목표 자산과 중요 공시 알림', () => {
  const targets = buildYearlyTargets([{ year: 2026, amount: 15000000, actual: 14200000 }, { year: 2027, amount: 20000000 }]);
  assert.equal(targets.items[0].rate, 94.7);
  assert.equal(targets.items[1].rate, null);
  const alerts = buildDisclosureAlerts([
    { ticker: 'A', title: '중요', at: '2026-12-01T00:00:00.000Z', source: 'DART', important: true },
    { ticker: 'B', title: '보통', at: '2026-12-01T00:00:00.000Z', source: 'DART' }
  ]);
  assert.equal(alerts.items.length, 1);
  assert.equal(alerts.items[0].official, true);
});

test('EX-05 추가 투자관리 묶음에는 매매 기능이 없다', () => {
  const extra = createExtraInvesting({ getSheet: () => parseSheet(DEMO_SHEET_VALUES), journalEntries: [], dividendEvents: [], yearlyTargets: [] });
  assert.equal(extra.trading.enabled, false);
  assert.equal(extra.trading.autoOrder, false);
  assert.equal(TRADING.brokerConnected, false);
  assert.match(extra.trading.note, /매매·주문 기능은 이 모듈에 없습니다/);
  const request = extra.requestAnalysis({ ticker: 'KRX:000001' });
  assert.equal(request.trading, false);
  assert.equal(extra.analysisRequests().length, 1);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`INVESTMENT-MARKET-REPORTS-EXTRA: ALL ${count} TEST GROUPS PASSED`);
