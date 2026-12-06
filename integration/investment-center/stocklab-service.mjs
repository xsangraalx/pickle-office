/**
 * INVESTMENT-CENTER v3.2 | 장부 서비스 — 시세/장부 분리 계약의 한 지점
 *
 * 두 파트를 **하나의 계약**으로 묶습니다.
 *  - 포로리 파트(`v32/`): 자연어 파서 · 거래/보유 계산 · 무료 시세 어댑터 · 스크리너
 *  - 채티 파트(`trade-ledger.mjs` · `private-ledger-store.mjs` · `ledger-service.mjs`): 검증된 수수료·세금 엔진,
 *    소유자 전용 낙관적 동시성 저장소(ETag `If-Match`), 실패 시 닫히는(fail-closed) 쓰기
 *
 * 저장 위치(분리 계약)
 *  - 개인 장부   : `investmentPrivate/{uid}/ledger`   ← 소유자 uid 만 읽기·쓰기 (RTDB 규칙으로 강제)
 *  - 이전 스냅샷 : `investmentPrivate/{uid}/ledger/opening` (같은 소유자 노드의 자식, 선택)
 *  - 시세·공시·뉴스 캐시 : `village/stockLab/*`        ← 워커가 쓰고 화면은 읽기만
 *
 * 원칙
 *  - 값이 없으면 null. 수수료율 검증표가 없으면 수수료를 **만들지 않습니다**(FEE_POLICY_UNKNOWN).
 *  - 화면·서비스는 네트워크를 직접 부르지 않습니다. 저장소(`store`)는 주입받습니다.
 *  - 이 서비스는 주문을 보내지 않습니다.
 */

import { createStockLab } from './v32/index.mjs';
import {
  ISSUE,
  TRADE_SIDE,
  TRADE_STATUS,
  applyTradeChange,
  buildLedger,
  normalizeTrade
} from './v32/trades.mjs';
import { INTENT, parseInstruction } from './v32/parser.mjs';
import { calculateTrade } from './trade-ledger.mjs';

/** 개인 장부 노드 — 화면·문서·규칙이 같은 문자열을 씁니다. */
export const LEDGER_PATH_TEMPLATE = 'investmentPrivate/{uid}/ledger';
export const LEDGER_ROOT = 'investmentPrivate';

/** 시세·공시 캐시(읽기 전용) — 워커가 쓰고 화면은 읽습니다. */
export const CACHE_PATHS = Object.freeze({
  root: 'village/stockLab',
  quotes: 'village/stockLab/quotes',
  feed: 'village/stockLab/feed',
  swing: 'village/stockLab/swing',
  rates: 'village/stockLab/rates',
  meta: 'village/stockLab/meta'
});

export function ledgerPath(uid) {
  const value = String(uid ?? '').trim();
  if (!value) throw new Error('UID_REQUIRED');
  return `investmentPrivate/${encodeURIComponent(value)}/ledger`;
}

export function openingPath(uid) {
  return `${ledgerPath(uid)}/opening`;
}

export const SERVICE_STATUS = Object.freeze({
  OK: 'OK',
  NOT_MIGRATED: 'NOT_MIGRATED',
  EMPTY: 'EMPTY',
  LOCKED: 'LOCKED',
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  RULES_NOT_DEPLOYED: 'RULES_NOT_DEPLOYED',
  STORAGE_UNAVAILABLE: 'STORAGE_UNAVAILABLE',
  CONCURRENT_UPDATE: 'CONCURRENT_UPDATE'
});

/** 수수료율 검증표가 없을 때 남기는 사유(수수료를 0 으로 만들지 않는다). */
export const FEE_POLICY_UNKNOWN = 'FEE_POLICY_UNKNOWN';

function numeric(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.replace(/[,\s₩원%]/g, ''));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * 채티 검증 엔진에 넘길 최소 필드로 바꿉니다.
 * 시장·상품·증권사가 비어 있으면 `calculateTrade` 가 정책을 못 찾아 실패합니다(의도된 fail-closed).
 */
function toLedgerTrade(trade) {
  return {
    id: trade.id,
    date: trade.date,
    side: trade.side,
    symbol: trade.symbol ?? trade.ticker ?? null,
    quantity: numeric(trade.quantity),
    price: numeric(trade.price),
    market: trade.market ?? null,
    product: trade.product ?? null,
    broker: trade.broker ?? null,
    currency: trade.currency ?? 'KRW',
    feeOverride: Number.isFinite(trade.feeOverride) ? trade.feeOverride : undefined,
    taxOverride: Number.isFinite(trade.taxOverride) ? trade.taxOverride : undefined,
    sequence: Number.isFinite(trade.sequence) ? trade.sequence : 0
  };
}

/**
 * 거래 한 건의 수수료·세금을 검증 엔진으로 정산합니다.
 * 정책이 없으면 `fee` 는 들어온 값 그대로(없으면 null) 이고 사유를 남깁니다.
 * @param {object} trade
 * @param {Array<object>} policies  검증된 수수료율 표(`village/stockLab/rates` 에서 읽은 값)
 */
export function settleTrade(trade, policies = []) {
  const list = Array.isArray(policies) ? policies.filter(policy => policy && typeof policy === 'object') : [];
  if (list.length === 0) {
    return {
      trade: { ...trade },
      settled: false,
      issue: { code: FEE_POLICY_UNKNOWN, note: '수수료율 검증표가 없어 수수료를 추정하지 않았습니다.' }
    };
  }
  try {
    const settled = calculateTrade(toLedgerTrade(trade), list);
    return {
      trade: {
        ...trade,
        fee: settled.fee + settled.tax,
        feeBreakdown: { fee: settled.fee, tax: settled.tax, policyId: settled.policyId },
        net: settled.net
      },
      settled: true,
      issue: null
    };
  } catch (error) {
    return {
      trade: { ...trade },
      settled: false,
      issue: { code: FEE_POLICY_UNKNOWN, note: String(error?.message ?? error) }
    };
  }
}

/** 이름 → 종목코드. **확인된 곳(장부·관심·시세 캐시)에 있는 이름만** 돌려줍니다. */
export function resolveTicker(name, directory = {}) {
  const target = String(name ?? '').replace(/\s+/g, '').trim();
  if (!target) return null;
  const entries = [];
  for (const item of directory.holdings ?? []) entries.push({ name: item?.name, ticker: item?.ticker });
  for (const item of directory.watchlist ?? []) entries.push({ name: item?.name, ticker: item?.ticker });
  for (const [ticker, quote] of Object.entries(directory.quotes ?? {})) entries.push({ name: quote?.name, ticker });
  for (const item of directory.items ?? []) entries.push({ name: item?.name, ticker: item?.ticker });
  for (const entry of entries) {
    if (!entry?.name || !/^\d{6}$/.test(String(entry.ticker ?? ''))) continue;
    if (String(entry.name).replace(/\s+/g, '') === target) return String(entry.ticker);
  }
  return null;
}

/**
 * 장부 서비스.
 *
 * @param {object} options
 * @param {{load:Function, save:Function}} options.store  `private-ledger-store.mjs` 형태
 *        (`load()` → {trades, version}, `save(trades, version)` → 실패 시 throw)
 * @param {Function} [options.readOpening]  () => Promise<Array> — 이전 스냅샷(없으면 [])
 * @param {Array} [options.policies]        검증된 수수료율 표
 * @param {object} [options.quotes]          ticker → 시세(워커 저장값)
 * @param {object|null} [options.feed]
 * @param {object|null} [options.swing]      스크리너 입력
 * @param {Array} [options.watchlist]
 * @param {Function} [options.clock]
 */
export function createStockLabService({
  store = null,
  readOpening = null,
  policies = [],
  quotes = {},
  feed = null,
  swing = null,
  watchlist = [],
  opening = [],
  clock = () => Date.now()
} = {}) {
  if (store && (typeof store.load !== 'function' || typeof store.save !== 'function')) {
    throw new Error('STORE_CONTRACT_INVALID');
  }

  let ledgerTrades = [];
  let ledgerOpening = Array.isArray(opening) ? [...opening] : [];
  let version = null;
  let status = store ? SERVICE_STATUS.EMPTY : SERVICE_STATUS.LOCKED;
  let lastError = null;
  let queue = Promise.resolve();
  /** 캐시(시세·공시·후보 입력)는 워커가 쓰고 화면은 읽기만 합니다. 새로 고칠 때 여기만 바뀝니다. */
  let market = { quotes: quotes ?? {}, feed: feed ?? null, swing: swing ?? null };
  let ratePolicies = Array.isArray(policies) ? policies : [];

  function swingItems() {
    const source = market.swing;
    if (Array.isArray(source)) return source;
    if (Array.isArray(source?.items)) return source.items;
    return null;
  }

  function lab() {
    return createStockLab({
      migration: null,
      trades: ledgerTrades,
      watchlist,
      quotes: market.quotes,
      feed: market.feed,
      swing: market.swing,
      now: clock()
    });
  }

  function rebuildOpening() {
    // 이전 스냅샷은 `{ticker,name,quantity,cost}` 목록입니다. 없으면 비어 있습니다.
    ledgerOpening = (Array.isArray(ledgerOpening) ? ledgerOpening : []).filter(row => row && (row.ticker || row.name));
    return ledgerOpening;
  }

  /**
   * 장부가 비었는지는 **거래와 이전 스냅샷을 함께** 보고 정합니다.
   * 초기 보유(opening)만 있는 상태는 빈 장부(EMPTY)가 아니라 정상 보유 화면입니다.
   */
  function settleStatus() {
    if (!store) {
      status = SERVICE_STATUS.LOCKED;
      return status;
    }
    if (status === SERVICE_STATUS.OK || status === SERVICE_STATUS.EMPTY) {
      status = (ledgerTrades.length || ledgerOpening.length) ? SERVICE_STATUS.OK : SERVICE_STATUS.EMPTY;
    }
    return status;
  }

  /** 시작 보유를 얹은 lab — createStockLab 은 migration 객체만 받으므로 같은 모양으로 넘깁니다. */
  function labWithOpening() {
    if (ledgerOpening.length === 0) return lab();
    return createStockLab({
      migration: { holdings: ledgerOpening, trades: [], readAt: null },
      trades: ledgerTrades,
      watchlist,
      quotes: market.quotes,
      feed: market.feed,
      swing: market.swing,
      now: clock()
    });
  }

  function snapshotState() {
    return { trades: ledgerTrades.map(trade => ({ ...trade })), version, status };
  }

  async function reload() {
    if (!store) {
      status = SERVICE_STATUS.LOCKED;
      return snapshotState();
    }
    try {
      const loaded = await store.load();
      ledgerTrades = Array.isArray(loaded?.trades) ? loaded.trades : [];
      /* 저장소가 노드 전체를 읽으므로 `opening` 도 함께 옵니다 — 별도 읽기가 실패해도 초기 보유가 남습니다. */
      if (Array.isArray(loaded?.opening)) ledgerOpening = loaded.opening;
      version = loaded?.version ?? null;
      status = (ledgerTrades.length || ledgerOpening.length) ? SERVICE_STATUS.OK : SERVICE_STATUS.EMPTY;
      lastError = null;
    } catch (error) {
      const message = String(error?.message ?? error);
      lastError = message;
      if (/Owner authentication required/.test(message)) status = SERVICE_STATUS.AUTH_REQUIRED;
      else if (/Private storage unavailable: 40[13]/.test(message)) status = SERVICE_STATUS.RULES_NOT_DEPLOYED;
      else if (/Concurrent update/.test(message)) status = SERVICE_STATUS.CONCURRENT_UPDATE;
      else status = SERVICE_STATUS.STORAGE_UNAVAILABLE;
      ledgerTrades = [];
      version = null;
    }
    return snapshotState();
  }

  async function load() {
    await reload();
    if (typeof readOpening === 'function') {
      try {
        const rows = await readOpening();
        /* 빈 응답으로 이미 확인된 초기 보유를 지우지 않습니다(같은 노드를 두 번 읽는 보조 경로). */
        if (Array.isArray(rows) && rows.length) ledgerOpening = rows;
      } catch (error) {
        lastError = lastError ?? String(error?.message ?? error);
      }
    }
    rebuildOpening();
    settleStatus();
    return snapshotState();
  }

  /** 저장은 항상 "지금 읽은 버전" 위에서 합니다(다른 기기 저장을 덮지 않음). */
  function persist(nextTrades, expectedVersion) {
    const run = async () => {
      if (!store) throw Object.assign(new Error('PRIVATE_STORAGE_REQUIRED'), { code: 'PRIVATE_STORAGE_REQUIRED' });
      try {
        await store.save(nextTrades, expectedVersion);
        ledgerTrades = nextTrades.map(trade => ({ ...trade }));
        const reloaded = typeof store.load === 'function' ? await store.load() : null;
        version = reloaded?.version ?? null;
        status = (ledgerTrades.length || ledgerOpening.length) ? SERVICE_STATUS.OK : SERVICE_STATUS.EMPTY;
        return { ok: true, trades: ledgerTrades.map(trade => ({ ...trade })), version };
      } catch (error) {
        const message = String(error?.message ?? error);
        if (/Concurrent update/.test(message)) {
          status = SERVICE_STATUS.CONCURRENT_UPDATE;
          throw Object.assign(new Error('다른 기기에서 먼저 저장했습니다. 새로 고친 뒤 다시 시도해 주세요.'), { code: 'CONCURRENT_UPDATE' });
        }
        status = SERVICE_STATUS.STORAGE_UNAVAILABLE;
        throw Object.assign(new Error(message), { code: 'SAVE_FAILED' });
      }
    };
    queue = queue.then(run, run);
    return queue;
  }

  function currentView() {
    const view = labWithOpening();
    return {
      lab: view,
      summary: view.getSummary(),
      holdings: view.getHoldings(),
      feed: view.getFeed(),
      swing: view.getSwing()
    };
  }

  function issues(result) {
    return [...(result?.issues ?? [])];
  }
  /**
   * 자연어 한 줄 입력.
   * @param {string} text
   */
  async function record(text) {
    const view = labWithOpening();
    const before = view.getState().trades.map(trade => trade.id);
    const result = view.input(text);
    const applied = (result.events ?? []).filter(event => event.type === 'trade_added' || event.type === 'trade_updated' || event.type === 'trade_canceled');
    let save = null;
    if (applied.length > 0) {
      const nextTrades = view.getState().trades;
      const settledTrades = [];
      const settleIssues = [];
      for (const trade of nextTrades) {
        if (before.includes(trade.id)) { settledTrades.push(trade); continue; }
        const settled = settleTrade(trade, ratePolicies);
        settledTrades.push(settled.trade);
        if (settled.issue) settleIssues.push({ ...settled.issue, tradeId: trade.id });
      }
      save = await persist(settledTrades, version);
      return {
        parsed: result.parsed,
        applied,
        questions: result.questions ?? [],
        issues: [...issues(result), ...settleIssues],
        save
      };
    }
    return {
      parsed: result.parsed,
      applied: [],
      questions: result.questions ?? [],
      issues: issues(result),
      save: null
    };
  }

  /**
   * 손으로 적는 거래 한 건(수동 폼).
   * @param {{date?:string, ticker?:string, name?:string, side:string, quantity:number, price:number, fee?:number|null, broker?:string, market?:string, product?:string, note?:string}} input
   */
  async function addTrade(input = {}) {
    const { trade, issues: normalized } = normalizeTrade({
      ticker: input.ticker,
      name: input.name,
      side: input.side,
      date: input.date,
      quantity: input.quantity,
      price: input.price,
      fee: input.fee ?? null,
      note: input.note ?? null
    }, { now: clock(), source: 'manual' });
    const merged = {
      ...trade,
      broker: input.broker ?? null,
      market: input.market ?? null,
      product: input.product ?? null,
      sequence: Number.isFinite(input.sequence) ? input.sequence : clock()
    };
    const duplicate = ledgerTrades.find(row => row.id === merged.id && (row.status ?? TRADE_STATUS.ACTIVE) === TRADE_STATUS.ACTIVE);
    if (duplicate) {
      return { ok: false, questions: [{ code: ISSUE.DUPLICATE_TRADE, question: '같은 거래가 이미 기록되어 있어 건너뛰었어요.', tradeId: merged.id }], trade: merged, issues: normalized, save: null };
    }
    // 매도는 보유 수량을 넘을 수 없습니다(장부를 다시 계산해 확인).
    if (merged.side === TRADE_SIDE.SELL) {
      const check = buildLedger(ledgerTrades, { opening: ledgerOpening }).positions.find(row => row.ticker === merged.ticker);
      if (!check || check.quantity < merged.quantity) {
        return {
          ok: false,
          questions: [{ code: ISSUE.OVERSOLD, question: `${merged.name ?? '이 종목'} 보유 수량(${check?.quantity ?? 0}주)보다 많이 매도할 수 없어요.`, held: check?.quantity ?? 0, requested: merged.quantity }],
          trade: merged,
          issues: normalized,
          save: null
        };
      }
    }
    const settled = settleTrade(merged, ratePolicies);
    const save = await persist([...ledgerTrades, settled.trade], version);
    return {
      ok: true,
      trade: settled.trade,
      issues: [...normalized, ...(settled.issue ? [settled.issue] : [])],
      questions: [],
      save
    };
  }

  /** 거래 수정 — 원본은 superseded 로 남기고 새 행을 더합니다(이력 보존). */
  async function editTrade(tradeId, patch = {}) {
    const result = applyTradeChange(ledgerTrades, { tradeId, action: 'update', patch, now: clock() });
    if (!result.changed) {
      return { ok: false, code: 'TRADE_NOT_FOUND', questions: [{ code: 'TRADE_NOT_FOUND', question: '수정할 거래를 찾지 못했어요.' }], issues: result.issues, save: null };
    }
    const settled = settleTrade(result.changed, ratePolicies);
    const nextTrades = result.trades.map(trade => (trade.id === settled.trade.id ? settled.trade : trade));
    const save = await persist(nextTrades, version);
    return { ok: true, trade: settled.trade, questions: [], issues: [...result.issues, ...(settled.issue ? [settled.issue] : [])], save };
  }

  /** 거래 취소 — 상태만 canceled 로 바꿉니다(행은 남습니다). */
  async function cancelTrade(tradeId) {
    const result = applyTradeChange(ledgerTrades, { tradeId, action: 'cancel', now: clock() });
    if (!result.changed) {
      return { ok: false, code: 'TRADE_NOT_FOUND', questions: [{ code: 'TRADE_NOT_FOUND', question: '취소할 거래를 찾지 못했어요.' }], issues: result.issues, save: null };
    }
    const save = await persist(result.trades, version);
    return { ok: true, trade: result.changed, questions: [], issues: result.issues, save };
  }

  /** 화면이 쓰는 3탭 데이터 — 저장소를 건드리지 않는 순수 조회입니다. */
  function views() {
    const { summary, holdings, feed: feedView, swing: swingView } = currentView();
    return { summary, holdings, feed: feedView, swing: swingView, swingItems: swingItems(), status, version };
  }

  /** 시세·공시·후보 입력·수수료율 표를 갈아 끼웁니다(저장소 읽기 없음). */
  function setMarketData({ quotes: nextQuotes, feed: nextFeed, swing: nextSwing, policies: nextPolicies } = {}) {
    market = {
      quotes: nextQuotes ?? market.quotes,
      feed: nextFeed !== undefined ? nextFeed : market.feed,
      swing: nextSwing !== undefined ? nextSwing : market.swing
    };
    if (Array.isArray(nextPolicies)) ratePolicies = nextPolicies;
    return views();
  }

  /** 검증 폼(`trade-form.mjs`)이 넘기는 전체 목록을 한 번에 저장합니다. */
  async function replaceAll(nextTrades = []) {
    const mapped = (Array.isArray(nextTrades) ? nextTrades : []).map(row => {
      const ticker = row.ticker ?? row.symbol ?? null;
      const settled = settleTrade({ ...row, ticker }, ratePolicies);
      return {
        ...settled.trade,
        schema: settled.trade.schema ?? 'STOCK-LAB-3.2',
        status: settled.trade.status ?? TRADE_STATUS.ACTIVE,
        source: settled.trade.source ?? 'manual'
      };
    });
    return persist(mapped, version);
  }

  /** 자연어 문장을 저장 없이 해석만 — 화면이 "이렇게 기록할까요?"를 먼저 보여 줄 때 씁니다. */
  function parse(text) {
    const view = labWithOpening();
    return parseInstruction(text, {
      holdings: view.getHoldings().rows,
      watchlist,
      trades: view.getState().trades,
      closedTrades: [],
      now: clock()
    });
  }

  return Object.freeze({
    status: () => status,
    lastError: () => lastError,
    version: () => version,
    load,
    reload,
    views,
    setMarketData,
    swingItems,
    parse,
    record,
    addTrade,
    editTrade,
    cancelTrade,
    replaceAll,
    policies: () => ratePolicies.map(policy => ({ ...policy })),
    trades: () => ledgerTrades.map(trade => ({ ...trade })),
    opening: () => ledgerOpening.map(row => ({ ...row })),
    isSettled: trade => Boolean(trade?.feeBreakdown?.policyId),
    intent: INTENT
  });
}
