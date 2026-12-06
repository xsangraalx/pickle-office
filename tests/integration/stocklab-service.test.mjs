/**
 * 장부 서비스 · 소유자 전용 저장소 테스트 — **합성 데이터만** 씁니다.
 * 실행: node tests/integration/stocklab-service.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CACHE_PATHS,
  FEE_POLICY_UNKNOWN,
  LEDGER_PATH_TEMPLATE,
  SERVICE_STATUS,
  createStockLabService,
  ledgerPath,
  openingPath,
  resolveTicker,
  settleTrade
} from '../../integration/investment-center/stocklab-service.mjs';
import { createPrivateLedgerStore } from '../../integration/investment-center/private-ledger-store.mjs';
import { createStockLab } from '../../integration/investment-center/v32/index.mjs';
import { buildThreeTabsView } from '../../integration/investment-center/three-tabs.mjs';

const DB = 'https://example-default-rtdb.firebaseio.com';

/** 메모리 저장소 — `private-ledger-store` 와 같은 계약(load/save + 버전). */
function memoryStore({ trades = [], failWith = null } = {}) {
  let version = 'v0';
  let rows = trades.map(row => ({ ...row }));
  return {
    async load() {
      if (failWith === 'load') throw new Error('Private storage unavailable: 401');
      return { trades: rows.map(row => ({ ...row })), version };
    },
    async save(next, expected) {
      if (failWith === 'save') throw new Error('Concurrent update; reload before saving');
      if (expected !== version) throw new Error('Concurrent update; reload before saving');
      rows = next.map(row => ({ ...row }));
      version = `v${Number(version.slice(1)) + 1}`;
      return { data: { trades: rows }, version };
    },
    peek: () => rows.map(row => ({ ...row })),
    version: () => version
  };
}

const feePolicy = { id: 'synthetic', market: 'KR', product: 'stock', broker: 'test', from: '2026-01-01', buyFeeBps: 10, sellFeeBps: 10, sellTaxBps: 20 };

/** RTDB 처럼 노드 전체를 교체(PUT)하고 ETag 를 매기는 가짜 서버 — 합성 값만 씁니다. */
function fakeRtdb({ node = null } = {}) {
  let state = node === null ? null : JSON.parse(JSON.stringify(node));
  let etag = 1;
  const tag = () => `"v${etag}"`;
  const reply = (status, body) => ({
    status,
    ok: status >= 200 && status < 300,
    headers: { get: name => (name === 'ETag' ? tag() : null) },
    json: async () => (body === null ? null : JSON.parse(JSON.stringify(body)))
  });
  return {
    async fetcher(url, init = {}) {
      const method = init.method ?? 'GET';
      if (method === 'GET') return reply(200, state);
      if (method === 'PUT') {
        if (init.headers['If-Match'] !== tag()) return reply(412, null);
        state = JSON.parse(init.body);
        etag += 1;
        return reply(200, state);
      }
      throw new Error('unsupported ' + method);
    },
    get node() { return state; }
  };
}

/** 초기 보유 3종목 모양(합성 종목코드) — 실제 보유 원문은 코드·테스트에 넣지 않습니다. */
const syntheticOpening = [
  { ticker: '111111', name: '합성자동차', quantity: 21, cost: 9_635_010 },
  { ticker: '222222', name: '합성전자우', quantity: 51, cost: 9_982_128 },
  { ticker: '333333', name: '합성반도체', quantity: 5, cost: 9_550_000 }
];

const ownerSession = async () => ({ ownerVerified: true, uid: 'uid-test', token: 'tok' });

test('저장 경로 — 개인 장부와 캐시가 분리되어 있다', () => {
  assert.equal(LEDGER_PATH_TEMPLATE, 'investmentPrivate/{uid}/ledger');
  assert.equal(ledgerPath('uid-test'), 'investmentPrivate/uid-test/ledger');
  assert.equal(openingPath('uid-test'), 'investmentPrivate/uid-test/ledger/opening');
  assert.throws(() => ledgerPath(''), /UID_REQUIRED/);
  assert.ok(CACHE_PATHS.quotes.startsWith('village/stockLab/'));
  assert.equal(CACHE_PATHS.quotes, 'village/stockLab/quotes');
  assert.ok(!CACHE_PATHS.quotes.includes('investmentPrivate'));
});

test('소유자 전용 저장소 — 인증이 없으면 아무것도 읽지 않는다(fail-closed)', async () => {
  const store = createPrivateLedgerStore({
    databaseURL: DB,
    getSession: async () => ({ ownerVerified: false, uid: 'uid-test', token: 't' }),
    fetcher: async () => { throw new Error('호출되면 안 됨'); }
  });
  await assert.rejects(() => store.load(), /Owner authentication required/);
});

test('소유자 전용 저장소 — 경로·토큰·ETag 헤더', async () => {
  const calls = [];
  const store = createPrivateLedgerStore({
    databaseURL: DB,
    getSession: async () => ({ ownerVerified: true, uid: 'uid-test', token: 'tok' }),
    fetcher: async (url, init) => {
      calls.push({ url: String(url), init });
      if (init.method === 'GET') {
        return { status: 200, ok: true, headers: { get: () => '"etag-1"' }, json: async () => ({ schemaVersion: 1, trades: [] }) };
      }
      return { status: 200, ok: true, headers: { get: () => '"etag-2"' }, json: async () => ({ schemaVersion: 1, trades: [] }) };
    }
  });
  const loaded = await store.load();
  assert.equal(loaded.version, '"etag-1"');
  assert.match(calls[0].url, /\/investmentPrivate\/uid-test\/ledger\.json\?auth=tok$/);
  assert.equal(calls[0].init.headers['X-Firebase-ETag'], 'true');

  await store.save([{ id: 'x' }], loaded.version);
  assert.equal(calls[1].init.method, 'PUT');
  assert.equal(calls[1].init.headers['If-Match'], '"etag-1"');
  assert.equal(calls[1].init.body, JSON.stringify({ schemaVersion: 1, trades: [{ id: 'x' }] }));
});

test('소유자 전용 저장소 — 다른 기기 저장(412)은 덮어쓰지 않고 알린다', async () => {
  const store = createPrivateLedgerStore({
    databaseURL: DB,
    getSession: async () => ({ ownerVerified: true, uid: 'uid-test', token: 'tok' }),
    fetcher: async (url, init) => (init.method === 'GET'
      ? { status: 200, ok: true, headers: { get: () => '"etag-1"' }, json: async () => ({ trades: [] }) }
      : { status: 412, ok: false, headers: { get: () => null }, json: async () => null })
  });
  const loaded = await store.load();
  await assert.rejects(() => store.save([], loaded.version), /Concurrent update/);
});

test('수수료 정산 — 검증표가 없으면 수수료를 만들지 않는다', () => {
  const trade = { id: 't1', date: '2026-12-01', side: 'buy', quantity: 10, price: 10000, ticker: '123456' };
  const none = settleTrade(trade, []);
  assert.equal(none.settled, false);
  assert.equal(none.issue.code, FEE_POLICY_UNKNOWN);
  assert.equal(none.trade.fee ?? null, null);

  const settled = settleTrade({ ...trade, market: 'KR', product: 'stock', broker: 'test' }, [feePolicy]);
  assert.equal(settled.settled, true);
  assert.equal(settled.trade.feeBreakdown.fee, 100);
  assert.equal(settled.trade.feeBreakdown.tax, 0);
  assert.equal(settled.trade.fee, 100);
  assert.equal(settled.trade.net, 100100);
});

test('이름 → 코드는 확인된 곳(장부·관심·시세)에 있는 이름만', () => {
  const directory = {
    holdings: [{ name: '테스트전자', ticker: '123456' }],
    watchlist: [{ name: '테스트화학', ticker: '654321' }],
    quotes: { 111111: { name: '테스트중공업' } }
  };
  assert.equal(resolveTicker('테스트전자', directory), '123456');
  assert.equal(resolveTicker('테스트 중공업', directory), '111111');
  assert.equal(resolveTicker('없는종목', directory), null);
});

test('서비스 — 저장소가 없으면 잠금 상태(값을 만들지 않음)', async () => {
  const service = createStockLabService();
  assert.equal(service.status(), SERVICE_STATUS.LOCKED);
  const views = service.views();
  assert.equal(views.holdings.rows.length, 0);
  await assert.rejects(() => service.addTrade({ side: 'buy', ticker: '123456', quantity: 1, price: 1000, date: '2026-12-01' }), /PRIVATE_STORAGE_REQUIRED/);
});

test('서비스 — 매수 기록 후 평단·평가액이 다시 계산된다', async () => {
  const store = memoryStore();
  const service = createStockLabService({ store, quotes: { 123456: { price: 11000, changeRate: 10, asOf: '2026-12-06T06:30:00.000Z', source: 'naver', delay: 'delayed' } } });
  await service.load();
  assert.equal(service.status(), SERVICE_STATUS.EMPTY);

  const result = await service.addTrade({ side: 'buy', ticker: '123456', name: '테스트전자', quantity: 10, price: 10000, date: '2026-12-01' });
  assert.equal(result.ok, true);
  assert.ok(result.issues.some(issue => issue.code === FEE_POLICY_UNKNOWN));

  const views = service.views();
  assert.equal(views.holdings.rows.length, 1);
  assert.equal(views.holdings.rows[0].quantity, 10);
  assert.equal(views.summary.totalCost, 100000);
  assert.equal(views.summary.totalValue, 110000);
  assert.equal(views.summary.evaluationPnl, 10000);

  const view = buildThreeTabsView({ summary: views.summary, holdings: views.holdings, feed: views.feed, status: views.status });
  assert.equal(view.holdings.cards.length, 1);
  assert.equal(view.holdings.metrics[0].text, '11만원');
});

test('서비스 — 같은 거래는 두 번 저장하지 않는다', async () => {
  const store = memoryStore();
  const service = createStockLabService({ store });
  await service.load();
  const input = { side: 'buy', ticker: '123456', name: '테스트전자', quantity: 10, price: 10000, date: '2026-12-01' };
  await service.addTrade(input);
  const again = await service.addTrade(input);
  assert.equal(again.ok, false);
  assert.equal(again.questions[0].code, 'DUPLICATE_TRADE');
  assert.equal(store.peek().length, 1);
});

test('서비스 — 보유보다 많은 매도는 거부한다', async () => {
  const store = memoryStore();
  const service = createStockLabService({ store });
  await service.load();
  await service.addTrade({ side: 'buy', ticker: '123456', name: '테스트전자', quantity: 5, price: 10000, date: '2026-12-01' });
  const oversell = await service.addTrade({ side: 'sell', ticker: '123456', name: '테스트전자', quantity: 9, price: 11000, date: '2026-12-02' });
  assert.equal(oversell.ok, false);
  assert.equal(oversell.questions[0].code, 'OVERSOLD');
  assert.equal(store.peek().length, 1);
});

test('서비스 — 매도하면 실현손익이 잡힌다', async () => {
  const store = memoryStore();
  const service = createStockLabService({ store });
  await service.load();
  await service.addTrade({ side: 'buy', ticker: '123456', name: '테스트전자', quantity: 10, price: 10000, date: '2026-12-01' });
  const sold = await service.addTrade({ side: 'sell', ticker: '123456', name: '테스트전자', quantity: 4, price: 12000, date: '2026-12-02' });
  assert.equal(sold.ok, true);
  const views = service.views();
  assert.equal(views.summary.realizedPnl, 8000);
  assert.equal(views.summary.realizedReturnRate, 0.2);
  assert.equal(views.holdings.rows[0].quantity, 6);
});

test('서비스 — 자연어 한 줄로 기록되고, 확인 안 된 종목은 질문으로 남는다', async () => {
  const store = memoryStore();
  const service = createStockLabService({ store });
  await service.load();
  await service.addTrade({ side: 'buy', ticker: '123456', name: '테스트전자', quantity: 10, price: 10000, date: '2026-12-01' });

  const ok = await service.record('테스트전자 5주 9,500원 매수');
  assert.equal(ok.applied.length, 1);
  assert.equal(store.peek().length, 2);

  const unknown = await service.record('듣도보도못한전자 3주 1,000원 매수');
  assert.equal(unknown.applied.length, 0);
  assert.ok(unknown.questions.some(question => question.missing?.includes('ticker')));
  assert.equal(store.peek().length, 2);
});

test('서비스 — 검증표가 있으면 수수료가 붙고 순액이 장부에 반영된다', async () => {
  const store = memoryStore();
  const service = createStockLabService({ store, policies: [feePolicy] });
  await service.load();
  const result = await service.addTrade({ side: 'buy', ticker: '123456', name: '테스트전자', quantity: 10, price: 10000, date: '2026-12-01', market: 'KR', product: 'stock', broker: 'test' });
  assert.equal(result.ok, true);
  assert.equal(result.trade.fee, 100);
  assert.equal(result.trade.feeBreakdown.policyId, 'synthetic');
  assert.equal(service.views().summary.totalCost, 100100);
});

test('서비스 — 동시 저장 충돌은 상태로 드러나고 덮어쓰지 않는다', async () => {
  const store = memoryStore({ failWith: 'save' });
  const service = createStockLabService({ store });
  await service.load();
  await assert.rejects(
    () => service.addTrade({ side: 'buy', ticker: '123456', name: '테스트전자', quantity: 1, price: 1000, date: '2026-12-01' }),
    error => error.code === 'CONCURRENT_UPDATE'
  );
  assert.equal(service.status(), SERVICE_STATUS.CONCURRENT_UPDATE);
});

test('서비스 — 읽기 401 은 "규칙 미반영" 으로 구분한다', async () => {
  const store = memoryStore({ failWith: 'load' });
  const service = createStockLabService({ store });
  await service.load();
  assert.equal(service.status(), SERVICE_STATUS.RULES_NOT_DEPLOYED);
  const view = buildThreeTabsView({ summary: {}, holdings: { rows: [] }, status: service.status() });
  assert.ok(view.holdings.banner.some(item => item.code === 'RULES_NOT_DEPLOYED'));
});

test('서비스 — 이전 스냅샷(opening)은 장부와 함께 계산되고 저장되지 않는다', async () => {
  const store = memoryStore();
  const service = createStockLabService({
    store,
    opening: [{ ticker: '123456', name: '테스트전자', quantity: 3, cost: 30000 }]
  });
  await service.load();
  const views = service.views();
  assert.equal(views.holdings.rows[0].quantity, 3);
  assert.equal(views.holdings.rows[0].avgCost, 10000);
  assert.equal(store.peek().length, 0, 'opening 은 장부 거래로 저장되지 않는다');
});

test('서비스 — 수정은 원본을 남기고 취소는 상태만 바꾼다', async () => {
  const store = memoryStore();
  const service = createStockLabService({ store });
  await service.load();
  const added = await service.addTrade({ side: 'buy', ticker: '123456', name: '테스트전자', quantity: 10, price: 10000, date: '2026-12-01' });
  const id = added.trade.id;

  const edited = await service.editTrade(id, { quantity: 12 });
  assert.equal(edited.ok, true);
  const rows = store.peek();
  assert.equal(rows.length, 2);
  assert.equal(rows.find(row => row.id === id).status, 'superseded');
  assert.equal(service.views().holdings.rows[0].quantity, 12);

  const canceled = await service.cancelTrade(edited.trade.id);
  assert.equal(canceled.ok, true);
  assert.equal(store.peek().find(row => row.id === edited.trade.id).status, 'canceled');
  assert.equal(service.views().holdings.rows.length, 0);
});

test('createStockLab 은 서비스가 넘기는 모양 그대로 동작한다', () => {
  const lab = createStockLab({ trades: [], quotes: {}, feed: null, swing: null });
  const view = lab.getHoldings();
  assert.equal(view.status, 'NOT_MIGRATED');
  assert.deepEqual(view.rows, []);
  assert.equal(lab.getFeed().status, 'NOT_COLLECTED');
});

test('검증 폼 저장 — symbol 을 ticker 로 옮기고 수수료를 정산한다', async () => {
  const store = memoryStore();
  const service = createStockLabService({ store, policies: [feePolicy] });
  await service.load();
  const result = await service.replaceAll([
    { id: 'f1', date: '2026-12-02', side: 'buy', symbol: '123456', quantity: 2, price: 5000, market: 'KR', product: 'stock', broker: 'test' }
  ]);
  assert.equal(result.ok, true);
  const rows = store.peek();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].ticker, '123456');
  assert.equal(rows[0].fee, 10);
  assert.equal(service.views().holdings.rows[0].quantity, 2);
});

test('시세·후보를 갈아 끼우면 저장소를 다시 읽지 않고 화면 값만 바뀐다', async () => {
  const store = memoryStore();
  const service = createStockLabService({ store });
  await service.load();
  await service.addTrade({ side: 'buy', ticker: '123456', name: '테스트전자', quantity: 1, price: 1000, date: '2026-12-01' });
  const before = service.views().summary.totalValue;
  assert.equal(before, null, '시세가 없으면 평가액 null');

  service.setMarketData({
    quotes: { 123456: { price: 1500, changeRate: 5, asOf: '2026-12-06T06:30:00.000Z', source: 'naver', delay: 'delayed' } },
    swing: { items: [{ ticker: '123456', name: '테스트전자' }] }
  });
  const after = service.views();
  assert.equal(after.summary.totalValue, 1500);
  assert.equal(after.swingItems.length, 1);
  assert.equal(store.peek().length, 1, '저장소는 그대로');
});

/* ------------------------------------------------------------------ *
 * 이전 스냅샷(opening) 보존 — 첫 저장이 초기 보유를 덮어쓰지 않아야 합니다.
 * ------------------------------------------------------------------ */

test('소유자 전용 저장소 — 읽기 전 전체 교체는 거부한다(형제 값 미확인)', async () => {
  const store = createPrivateLedgerStore({
    databaseURL: DB,
    getSession: ownerSession,
    fetcher: async () => { throw new Error('호출되면 안 됨'); }
  });
  await assert.rejects(() => store.save([], '"v1"'), /must be loaded before saving/);
});

test('소유자 전용 저장소 — load 는 opening 을 함께 돌려준다', async () => {
  const db = fakeRtdb({ node: { opening: syntheticOpening } });
  const store = createPrivateLedgerStore({ databaseURL: DB, getSession: ownerSession, fetcher: db.fetcher });
  const loaded = await store.load();
  assert.deepEqual(loaded.opening, syntheticOpening);
  assert.deepEqual(loaded.trades, []);
});

test('소유자 전용 저장소 — 저장(PUT)해도 opening 3종목이 그대로 남는다', async () => {
  const db = fakeRtdb({ node: { opening: syntheticOpening } });
  const store = createPrivateLedgerStore({ databaseURL: DB, getSession: ownerSession, fetcher: db.fetcher });
  const loaded = await store.load();
  const trade = { id: 't-new', date: '2026-12-06', side: 'buy', ticker: '444444', quantity: 1, price: 1000 };
  await store.save([trade], loaded.version);

  const node = db.node;
  assert.deepEqual(node.opening, syntheticOpening, '초기 보유 3종목이 100% 보존된다');
  assert.equal(node.opening.length, 3);
  assert.deepEqual(node.trades, [trade]);
  assert.equal(node.schemaVersion, 1);
});

test('소유자 전용 저장소 — 여섯 번 저장해도 opening 은 그대로다', async () => {
  const db = fakeRtdb({ node: { opening: syntheticOpening } });
  const store = createPrivateLedgerStore({ databaseURL: DB, getSession: ownerSession, fetcher: db.fetcher });
  let loaded = await store.load();
  const rows = [];
  for (let i = 1; i <= 6; i += 1) {
    rows.push({ id: `t${i}`, date: '2026-12-06', side: 'buy', ticker: '444444', quantity: 1, price: 1000 });
    await store.save([...rows], loaded.version);
    loaded = await store.load();
  }
  assert.deepEqual(db.node.opening, syntheticOpening);
  assert.equal(db.node.trades.length, 6);
});

test('서비스 — opening 만 있는 장부는 EMPTY 가 아니라 정상 보유(OK)다', async () => {
  const db = fakeRtdb({ node: { opening: syntheticOpening } });
  const store = createPrivateLedgerStore({ databaseURL: DB, getSession: ownerSession, fetcher: db.fetcher });
  const service = createStockLabService({
    store,
    quotes: {
      111111: { price: 470000, changeRate: 1, asOf: '2026-12-06T06:30:00.000Z', source: 'naver', delay: 'delayed' },
      222222: { price: 200000, changeRate: 1, asOf: '2026-12-06T06:30:00.000Z', source: 'naver', delay: 'delayed' },
      333333: { price: 1900000, changeRate: 1, asOf: '2026-12-06T06:30:00.000Z', source: 'naver', delay: 'delayed' }
    }
  });
  await service.load();
  assert.equal(service.status(), SERVICE_STATUS.OK, '초기 보유가 있으면 빈 장부가 아니다');
  assert.equal(service.opening().length, 3);

  const views = service.views();
  assert.equal(views.holdings.rows.length, 3);
  assert.equal(views.status, SERVICE_STATUS.OK);

  const view = buildThreeTabsView({
    summary: views.summary,
    holdings: views.holdings,
    feed: views.feed,
    status: views.status,
    trades: 0,
    opening: 3,
    session: { authenticated: true, ownerVerified: true }
  });
  assert.equal(view.holdings.cards.length, 3);
  assert.ok(!view.holdings.banner.some(item => item.code === 'EMPTY'), '빈 장부 경고가 뜨지 않는다');
  const baseline = view.holdings.banner.find(item => item.code === 'OPENING_BASELINE');
  assert.ok(baseline, '기준 안내 한 줄은 남는다');
  assert.equal(baseline.tone, 'info');
  assert.equal(view.holdings.empty, null);
});

test('서비스 — 첫 거래를 저장해도 opening 이 남고 평단이 합쳐진다', async () => {
  const db = fakeRtdb({ node: { opening: syntheticOpening } });
  const store = createPrivateLedgerStore({ databaseURL: DB, getSession: ownerSession, fetcher: db.fetcher });
  const service = createStockLabService({ store });
  await service.load();
  const result = await service.addTrade({ side: 'buy', ticker: '111111', name: '합성자동차', quantity: 2, price: 470000, date: '2026-12-06' });
  assert.equal(result.ok, true);

  assert.deepEqual(db.node.opening, syntheticOpening, '저장 후에도 초기 보유 3종목이 그대로다');
  const rows = service.views().holdings.rows;
  const car = rows.find(row => row.ticker === '111111');
  assert.equal(car.quantity, 23, '초기 21주 + 새 매수 2주');
  assert.equal(service.status(), SERVICE_STATUS.OK);
});

test('서비스 — 별도 opening 읽기가 실패해도 저장소가 준 초기 보유를 쓴다', async () => {
  const db = fakeRtdb({ node: { opening: syntheticOpening } });
  const store = createPrivateLedgerStore({ databaseURL: DB, getSession: ownerSession, fetcher: db.fetcher });
  const service = createStockLabService({
    store,
    readOpening: async () => { throw new Error('HTTP_401'); }
  });
  await service.load();
  assert.equal(service.opening().length, 3);
  assert.equal(service.status(), SERVICE_STATUS.OK);
  assert.equal(service.views().holdings.rows.length, 3);
});
