/**
 * INVESTMENT-CENTER v3.2 | 비공개 저장 · 공개 가드 · 수익관리센터 연동 · 단타 필터 테스트
 */
import assert from 'node:assert/strict';
import {
  SIZE_LIMITS,
  STORAGE_PATHS,
  assertPrivatePath,
  assertPublicSafe,
  buildPatch,
  buildSnapshot,
  estimateSizeBytes,
  publicStub,
  scanPersonalData
} from '../../integration/investment-center/v32/store.mjs';
import { buildRevenueLink, describeRevenueLink } from '../../integration/investment-center/v32/revenue-link.mjs';
import { DEFAULT_CRITERIA, STAGE, annotateCandidate, screenSwingCandidates } from '../../integration/investment-center/v32/screener.mjs';
import { createStockLab } from '../../integration/investment-center/v32/index.mjs';

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log('PASS', name);
}

test('저장 경로는 /village 아래 비공개 노드', () => {
  assert.equal(STORAGE_PATHS.root, 'village/stockLab');
  assert.ok(STORAGE_PATHS.trades.startsWith('village/stockLab/'));
  assert.equal(assertPrivatePath('village/stockLab/trades'), 'village/stockLab/trades');
});

test('공개 경로·파일 경로는 저장 경로로 쓰지 않는다', () => {
  assert.throws(() => assertPrivatePath('public/trades'), /PRIVATE_PATH_REQUIRED/);
  assert.throws(() => assertPrivatePath('village/stockLab/trades.json'), /STORAGE_PATH_MUST_BE_NODE/);
});

test('개인 값 스캔 — 보유·수량·손익 키를 찾는다', () => {
  const scan = scanPersonalData({ rows: [{ quantity: 3 }], holdings: [] });
  assert.equal(scan.ok, false);
  assert.ok(scan.hits.some(hit => hit.includes('quantity')));
  assert.ok(scan.hits.some(hit => hit.includes('holdings')));
});

test('공개 산출물에는 개인 값이 있으면 던진다', () => {
  assert.throws(() => assertPublicSafe({ trades: [] }), /PERSONAL_DATA_IN_PUBLIC_ARTIFACT/);
  const stub = publicStub({ hasData: true, updatedAt: '2026-12-04T00:00:00Z' });
  assert.equal(stub.mode, 'private-gated');
  assert.equal(stub.hasData, true);
});

test('스냅샷은 화면 계약 모양을 지킨다', () => {
  const snapshot = buildSnapshot({ holdings: [{ ticker: '000001' }], meta: { migratedAt: '2026-12-04T08:40:00Z' } });
  assert.equal(snapshot.schema, 'STOCK-LAB-3.2');
  assert.equal(snapshot.meta.migratedAt, '2026-12-04T08:40:00Z');
  assert.equal(snapshot.meta.sheetSync, false);
  assert.deepEqual(snapshot.quotes, {});
});

test('변경분만 쓰기 — 바뀐 노드만, 사라진 노드는 null', () => {
  const patch = buildPatch(
    { a: 1, b: { x: 1 }, c: 'old' },
    { a: 1, b: { x: 2 }, d: [1] }
  );
  assert.deepEqual(Object.keys(patch).sort(), ['b', 'c', 'd']);
  assert.equal(patch.c, null);
  assert.deepEqual(patch.b, { x: 2 });
});

test('저장 크기 상한 값이 있다', () => {
  assert.ok(estimateSizeBytes({ a: 'x' }) > 0);
  assert.ok(SIZE_LIMITS.total > SIZE_LIMITS.trades);
});

test('수익관리센터 — 실현손익만 READY', () => {
  const link = buildRevenueLink({ realizedPnl: 12345.6, realizedReturnRate: 0.05, asOf: '2026-12-04T08:40:00Z' });
  assert.equal(link.status, 'READY');
  assert.equal(link.amount, 12346);
  assert.equal(link.includesUnrealized, false);
  assert.equal(link.excludes.evaluationPnl, true);
  assert.equal(link.ledgerRow.금액, 12346);
  assert.equal(link.ledgerRow.구분, '매출');
});

test('수익관리센터 — 손실은 표시만, 원장 자동 기록 없음', () => {
  const link = buildRevenueLink({ realizedPnl: -5000 });
  assert.equal(link.direction, '손실');
  assert.equal(link.ledgerRow, null);
  assert.match(link.note, /손실/);
});

test('수익관리센터 — 실현이 검증되지 않으면 만들지 않는다', () => {
  const link = buildRevenueLink({ realizedPnl: null });
  assert.equal(link.status, 'NOT_READY');
  assert.equal(link.amount, null);
});

test('화면 표시 — 실현과 평가를 합친 합계를 만들지 않는다', () => {
  const link = buildRevenueLink({ realizedPnl: 1000 });
  const display = describeRevenueLink({ revenueLink: link, evaluationPnl: 700 });
  assert.equal(display.total, null);
  assert.equal(display.lines.length, 2);
  assert.equal(display.lines[1].key, 'evaluation');
});

test('단타 필터 — 조건을 모두 넘은 종목만, 최대 5개', () => {
  const items = [
    { ticker: '000001', name: '테스트전자', marketCap: 1000000000000, avgTradeValue20d: 20000000000, profits: [1, 2, 3], atrRate: 0.03 },
    { ticker: '000002', name: '작은회사', marketCap: 100000000000, avgTradeValue20d: 20000000000, profits: [1, 2, 3], atrRate: 0.03 },
    { ticker: '000003', name: '데이터없음', marketCap: null, avgTradeValue20d: null, profits: null, atrRate: null },
    { ticker: '000004', name: '관리종목', marketCap: 1000000000000, avgTradeValue20d: 20000000000, profits: [1, 2, 3], atrRate: 0.03, adminIssue: true }
  ];
  const result = screenSwingCandidates(items);
  assert.equal(result.picked.length, 1);
  assert.equal(result.picked[0].ticker, '000001');
  assert.equal(result.counts.rejected, 3);
  assert.equal(result.counts.missingData, 1);
  assert.equal(result.picked[0].stage, STAGE.WATCH);
});

test('단타 필터 — 기준은 조정 가능', () => {
  const items = [{ ticker: '000002', name: '작은회사', marketCap: 100000000000, avgTradeValue20d: 5000000000, profits: [1, 2, 3], atrRate: 0.03 }];
  assert.equal(screenSwingCandidates(items).picked.length, 0);
  const relaxed = screenSwingCandidates(items, { minMarketCap: 10000000000, minAvgTradeValue20d: 1000000000 });
  assert.equal(relaxed.picked.length, 1);
  assert.equal(DEFAULT_CRITERIA.maxCandidates, 5);
});

test('단타 후보 — 단계·가격대 메모를 사용자가 적는다', () => {
  const [candidate] = screenSwingCandidates([{ ticker: '000001', name: '테스트전자', marketCap: 1000000000000, avgTradeValue20d: 20000000000, profits: [1, 2, 3], atrRate: 0.03 }]).picked;
  const annotated = annotateCandidate(candidate, { stage: STAGE.BREAKOUT_WATCH, priceBand: '12,000~12,300', stopLossNote: '11,700 이탈' });
  assert.equal(annotated.stage, STAGE.BREAKOUT_WATCH);
  assert.equal(annotated.priceBand, '12,000~12,300');
});

test('facade — 이전·거래·시세를 묶어 3탭 데이터를 만든다', () => {
  const migration = {
    readAt: '2026-12-04T08:40:00Z',
    holdings: [{ ticker: '000001', name: '테스트전자', quantity: 10, cost: 100000 }],
    trades: [{ ticker: '000001', name: '테스트전자', quantity: 5, price: 12000, cost: 50000, proceeds: 60000, realizedPnl: 10000, realizedReturn: 0.2, realizedPnl2: null }]
  };
  const lab = createStockLab({
    migration,
    quotes: { '000001': { price: 12000, asOf: '2026-12-04T08:42:00Z', source: 'naver_finance', delay: 'realtime' } }
  });
  const holdings = lab.getHoldings();
  assert.equal(holdings.rows.length, 1);
  assert.equal(holdings.headline.totalCost, 100000);
  assert.equal(holdings.headline.totalValue, 120000);
  assert.equal(holdings.headline.evaluationPnl, 20000);
  assert.equal(holdings.headline.realizedPnl, 10000);
  assert.equal(holdings.headline.cumulativeReturnRate, null);
  assert.equal(lab.getFeed().status, 'NOT_COLLECTED');
  assert.equal(lab.getSwing().status, 'NOT_COLLECTED');
});

test('facade — 자연어 매수 후 보유가 늘어난다', () => {
  const lab = createStockLab({ migration: { readAt: null, holdings: [{ ticker: '000001', name: '테스트전자', quantity: 10, cost: 100000 }], trades: [] } });
  const result = lab.input('테스트전자 11,000원에 10주 매수했어.', { now: Date.parse('2026-12-04T09:00:00Z') });
  assert.equal(result.parsed.intent, 'trade_buy');
  assert.equal(lab.getState().trades.length, 1);
  assert.equal(lab.getHoldings().rows[0].quantity, 20);
  assert.equal(lab.getHoldings().rows[0].avgCost, 10500);
});

test('facade — 이전이 없으면 NOT_MIGRATED', () => {
  const lab = createStockLab({});
  assert.equal(lab.getHoldings().status, 'NOT_MIGRATED');
  assert.equal(lab.verification().ok, false);
  assert.equal(lab.describe().sheetSync, false);
});

console.log(`V32-STORE: ALL ${count} TEST GROUPS PASSED`);
