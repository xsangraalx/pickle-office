/**
 * INVESTMENT-CENTER v3.2 | 합성 데모 데이터 (화면 확인용)
 *
 * **실제 보유 종목·수량·금액이 아닙니다.** 저장소에도 쓰지 않습니다.
 *  - `preview/stocklab.html`(공개 미리보기)과 `?stocklab=demo` 가 이 값을 씁니다.
 *  - 메모리 저장소 위에서 장부 서비스가 그대로 돌기 때문에, 기록·수정·취소 동작도
 *    실제와 같은 경로로 확인할 수 있습니다(새로 고치면 처음 값으로 돌아갑니다).
 */

import { createStockLabService } from '../stocklab-service.mjs';
import { mergeFeed } from '../v32/feeds.mjs';

export const DEMO_BADGE = '합성 데모 — 실제 보유 종목이 아닙니다';

export function demoQuotes() {
  const asOf = '2026-12-05T06:30:00.000Z';
  return {
    123456: { ticker: '123456', name: '테스트전자', price: 72800, change: 2100, changeRate: 2.97, currency: 'KRW', exchange: 'KOSPI', asOf, marketStatus: 'CLOSE', delay: 'delayed', delayMinutes: 20, source: 'naver', synthetic: true },
    654321: { ticker: '654321', name: '테스트화학', price: 51400, change: -600, changeRate: -1.15, currency: 'KRW', exchange: 'KOSPI', asOf, marketStatus: 'CLOSE', delay: 'delayed', delayMinutes: 20, source: 'naver', synthetic: true },
    111111: { ticker: '111111', name: '테스트중공업', price: 21950, change: 350, changeRate: 1.62, currency: 'KRW', exchange: 'KOSDAQ', asOf, marketStatus: 'CLOSE', delay: 'delayed', delayMinutes: 20, source: 'naver', synthetic: true }
  };
}

export function demoTrades() {
  return [
    { schema: 'STOCK-LAB-3.2', id: 'demo-b1', ticker: '123456', name: '테스트전자', side: 'buy', date: '2026-11-20', quantity: 40, price: 68000, fee: 1080, gross: 2720000, cost: 2720000, proceeds: null, source: 'manual', status: 'active', recorded: null, note: '합성', createdAt: '2026-11-20T02:10:00.000Z', updatedAt: null },
    { schema: 'STOCK-LAB-3.2', id: 'demo-b2', ticker: '654321', name: '테스트화학', side: 'buy', date: '2026-11-24', quantity: 30, price: 53000, fee: 640, gross: 1590000, cost: 1590000, proceeds: null, source: 'manual', status: 'active', recorded: null, note: '합성', createdAt: '2026-11-24T02:10:00.000Z', updatedAt: null },
    { schema: 'STOCK-LAB-3.2', id: 'demo-b3', ticker: '111111', name: '테스트중공업', side: 'buy', date: '2026-11-27', quantity: 50, price: 20000, fee: 400, gross: 1000000, cost: 1000000, proceeds: null, source: 'manual', status: 'active', recorded: null, note: '합성', createdAt: '2026-11-27T02:10:00.000Z', updatedAt: null },
    { schema: 'STOCK-LAB-3.2', id: 'demo-s1', ticker: '123456', name: '테스트전자', side: 'sell', date: '2026-12-02', quantity: 10, price: 71500, fee: 430, gross: 715000, cost: null, proceeds: 715000, source: 'manual', status: 'active', recorded: null, note: '합성', createdAt: '2026-12-02T02:10:00.000Z', updatedAt: null }
  ];
}

export function demoFeed() {
  return mergeFeed({
    keywords: ['테스트전자', '테스트화학', '테스트중공업'],
    disclosures: [
      { rceptNo: 'demo-1', company: '테스트전자', reportName: '테스트전자 분기보고서 (2026.09)', submittedAt: '2026-12-05T00:40:00.000Z', url: null },
      { rceptNo: 'demo-2', company: '테스트중공업', reportName: '테스트중공업 단일판매·공급계약 체결', submittedAt: '2026-12-04T06:10:00.000Z', url: null }
    ],
    news: [
      { title: '외국인, 테스트전자 5거래일 연속 순매수', outlet: '테스트경제', publishedAt: '2026-12-05T01:20:00.000Z', url: null },
      { title: '테스트화학 4분기 영업이익 전망 상향', outlet: '테스트리서치', publishedAt: '2026-12-04T23:50:00.000Z', url: null },
      { title: '테스트전자 신규 라인 가동…업황 회복 기대', outlet: '테스트뉴스', publishedAt: '2026-12-04T22:30:00.000Z', url: null },
      { title: '[광고] 테스트전자 수익률 보장 리딩방', outlet: '광고', publishedAt: '2026-12-04T21:00:00.000Z', url: null }
    ]
  });
}

export function demoDirectory() {
  return { holdings: [{ name: '테스트전자', ticker: '123456' }, { name: '테스트화학', ticker: '654321' }], watchlist: [{ name: '테스트중공업', ticker: '111111' }], quotes: demoQuotes() };
}

/**
 * 후보 판정 입력(합성) — 값이 하나씩 빠진 종목도 넣어 `missing` 표시를 확인할 수 있습니다.
 */
export function demoStockItems() {
  const base = { marketCap: 4200000000000, avgTradeValue20d: 32000000000, atrRate: 0.031, profits: [1, 1, 1] };
  return [
    { ...base, ticker: '123456', name: '테스트전자', tradeValueToday: 210000000000, open: 71200, price: 72800, prevClose: 70700, todayNews: true, volumeRatio: 1.9, ma5: 72300, ma20: 70500, dartMaterial: true, priceAsOf: '2026-12-05T06:30:00.000Z', priceSource: 'naver', priceDelay: 'delayed' },
    { ...base, ticker: '654321', name: '테스트화학', tradeValueToday: 48000000000, open: 52600, price: 51400, prevClose: 52000, todayNews: true, volumeRatio: 1.6, ma5: 51800, ma20: 51200, dartMaterial: true, priceAsOf: '2026-12-05T06:30:00.000Z', priceSource: 'naver', priceDelay: 'delayed' },
    { ...base, ticker: '111111', name: '테스트중공업', tradeValueToday: 52000000000, open: 21500, price: 21950, prevClose: 21600, todayNews: false, volumeRatio: 1.2, ma5: 21300, ma20: 20400, dartMaterial: true },
    { ...base, ticker: '222222', name: '테스트건설', tradeValueToday: 190000000000, open: 8000, price: 8400, prevClose: 7900, todayNews: true, adminIssue: true, volumeRatio: 2.4, ma5: 8100, ma20: 8000, dartMaterial: false },
    { ticker: '333333', name: '테스트바이오', price: 33000, todayNews: true }
  ];
}

/** 메모리 저장소 — 새로 고치면 처음으로 돌아갑니다(저장 없음). */
function demoStore() {
  let version = 'v0';
  let rows = demoTrades();
  return {
    async load() { return { trades: rows.map(row => ({ ...row })), version }; },
    async save(next, expected) {
      if (expected !== version) throw new Error('Concurrent update; reload before saving');
      rows = next.map(row => ({ ...row }));
      version = `v${Number(version.slice(1)) + 1}`;
      return { data: { trades: rows }, version };
    }
  };
}

/** 데모용 장부 서비스 — 실제 서비스와 같은 경로(기록·수정·취소)를 씁니다. */
export function createDemoService() {
  return createStockLabService({
    store: demoStore(),
    quotes: demoQuotes(),
    feed: demoFeed(),
    swing: { items: demoStockItems() },
    watchlist: [{ name: '테스트중공업', ticker: '111111' }]
  });
}

export function demoSnapshot() {
  return { quotes: demoQuotes(), feed: demoFeed(), items: demoStockItems(), trades: demoTrades() };
}
