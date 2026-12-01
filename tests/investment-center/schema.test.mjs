/**
 * INVESTMENT-CENTER | `주식수익률` 탭 스키마 어댑터
 * 실제 탭 모양(합성 값)으로 파싱·합계·미연결을 검증합니다.
 */
import assert from 'node:assert/strict';

import {
  parseNumber,
  parseTicker,
  columnKeyOf,
  parseSheet,
  summarizeBlocks,
  emptySheet,
  headerBlocksOf,
  SHEET_TAB
} from '../../integration/investment-center/schema.mjs';
import { DEMO_SHEET_VALUES } from '../../integration/functional-upgrade/preview/preview-data.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('SC-01 숫자·퍼센트·괄호 음수를 읽고 빈 칸은 null', () => {
  assert.deepEqual(parseNumber('1,234'), { value: 1234, percent: false });
  assert.deepEqual(parseNumber('-38.97%'), { value: -38.97, percent: true });
  assert.deepEqual(parseNumber('(1,000)'), { value: -1000, percent: false });
  assert.deepEqual(parseNumber('₩2,000'), { value: 2000, percent: false });
  assert.equal(parseNumber(''), null);
  assert.equal(parseNumber('-'), null);
  assert.equal(parseNumber(null), null);
  assert.equal(parseNumber('메모'), null);
  assert.deepEqual(parseNumber(42), { value: 42, percent: false });
});

test('SC-02 종목 코드는 문자열 그대로, 열 이름은 별칭을 흡수한다', () => {
  assert.equal(parseTicker('KRX:005380'), 'KRX:005380');
  assert.equal(parseTicker('000660'), '000660');
  assert.equal(parseTicker('  '), null);
  assert.equal(columnKeyOf('종목명'), 'name');
  assert.equal(columnKeyOf('티거'), 'ticker');
  assert.equal(columnKeyOf('현재가(자동)'), 'price');
  assert.equal(columnKeyOf('매도 가격'), 'sellPrice');
  assert.equal(columnKeyOf('모르는 열'), null);
});

test('SC-03 한 줄에 두 블록(보유 + 관심종목)이 있어도 나눈다', () => {
  const blocks = headerBlocksOf(
    ['', '종목명', '티거', '매입가', '수량', '현재가(자동)', '매입금액', '평가금액', '평가손익', '수익률', '', '', '', '종목명', '티거', '매입가', '수량', '현재가(자동)'],
    3
  );
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].kind, 'holding');
  assert.equal(blocks[1].kind, 'watchlist');
  assert.equal(blocks[1].startCol, 13);
});

test('SC-04 블록 4개(실보유·관심·시뮬레이션·실현)를 찾고 종목을 모은다', () => {
  const parsed = parseSheet(DEMO_SHEET_VALUES, { readAt: '2026-12-01T09:05:00.000Z' });
  assert.equal(parsed.tab, SHEET_TAB);
  assert.deepEqual(parsed.blocks.map(block => block.kind), ['holding', 'watchlist', 'holding', 'realized']);
  assert.deepEqual(parsed.blocks.map(block => block.scope), ['actual', 'actual', 'simulation', 'actual']);
  assert.equal(parsed.holdings.filter(row => row.scope === 'actual').length, 2);
  assert.equal(parsed.holdings.filter(row => row.scope === 'simulation').length, 1);
  assert.equal(parsed.realized.length, 3);
  assert.equal(parsed.watchlist.length, 1);
  const first = parsed.holdings[0];
  assert.equal(first.name, '예시전자');
  assert.equal(first.ticker, 'KRX:000001');
  assert.equal(first.qty, 30);
  assert.equal(first.cost, 2_100_000);
  assert.equal(first.rate, 7.14);
});

test('SC-05 시트 합계 줄과 실현수익 합계 줄을 읽는다', () => {
  const parsed = parseSheet(DEMO_SHEET_VALUES, { readAt: null });
  const actualTotals = parsed.blocks[0].totals;
  assert.deepEqual(actualTotals, { c6: 3_300_000, c7: 3_330_000, c8: 30_000 });
  assert.equal(parsed.labeledTotals.length, 1);
  assert.equal(parsed.labeledTotals[0].label, '실현수익');
  assert.equal(parsed.labeledTotals[0].values[0].value, 1_450_000);
});

test('SC-06 실제 보유만 합계에 넣고 시뮬레이션은 따로 센다', () => {
  const summary = summarizeBlocks(parseSheet(DEMO_SHEET_VALUES));
  assert.equal(summary.status, 'connected');
  assert.deepEqual(summary.counts, { holdings: 2, simulated: 1, realized: 3, watchlist: 1 });
  assert.equal(summary.totals.cost.value, 3_300_000);
  assert.equal(summary.totals.value.value, 3_330_000);
  assert.equal(summary.totals.pnl.value, 30_000);
  assert.equal(summary.totals.pnl.derived, true, '계산으로 채운 합계는 derived 로 표시');
});

test('SC-07 값이 빠진 줄은 이유를 남긴다(0 으로 채우지 않음)', () => {
  const parsed = parseSheet(DEMO_SHEET_VALUES);
  assert.equal(parsed.issues.some(issue => issue.code === 'QUANTITY_MISSING'), true);
  const row = parsed.holdings.find(holding => holding.name === '예시화학');
  assert.equal(row.dividend, null, '배당 열이 없으면 null');
  assert.equal(row.currency, null);
});

test('SC-08 열 순서가 바뀌어도 이름으로 읽는다', () => {
  const values = [
    ['수량', '종목명', '현재가(자동)', '매입가', '티거', '평가금액'],
    ['7', '예시종목', '12,000', '10,000', 'KRX:999999', '84,000']
  ];
  const parsed = parseSheet(values, { readAt: '2026-12-01T00:00:00.000Z' });
  assert.equal(parsed.holdings.length, 1);
  assert.equal(parsed.holdings[0].qty, 7);
  assert.equal(parsed.holdings[0].price, 12000);
  assert.equal(parsed.holdings[0].ticker, 'KRX:999999');
});

test('SC-09 시트가 없으면 미연결(0 아님)', () => {
  const empty = emptySheet('NOT_CONNECTED');
  assert.equal(empty.status, 'NOT_CONNECTED');
  assert.deepEqual(empty.holdings, []);
  assert.equal(summarizeBlocks(empty).status, 'empty');
  assert.equal(summarizeBlocks(empty).totals.cost.value, null);
});

test('SC-10 배열이 아니면 거절한다', () => {
  assert.throws(() => parseSheet(null), /SHEET_VALUES_REQUIRED/);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`INVESTMENT-SCHEMA: ALL ${count} TEST GROUPS PASSED`);
