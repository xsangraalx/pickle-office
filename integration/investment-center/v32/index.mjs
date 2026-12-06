/**
 * INVESTMENT-CENTER v3.2 | 진입점
 *
 * 명세 v3.2 전체를 하나의 상태 객체로 묶습니다.
 *  - 이전 결과(시트에서 한 번만) + 이후 거래 기록 → 3탭 화면 데이터
 *  - 자연어 입력 → 파서 → 장부
 *  - 무료 시세/공시/뉴스 → 어댑터는 서버에서, 화면은 저장된 값만
 *  - 저장은 비공개 경로, 공개 산출물에는 개인 값 금지
 *
 * 네트워크 호출은 이 파일에서 하지 않습니다. `request` 를 주면 어댑터가 씁니다.
 */

import { buildMigration, describeVerification, MIGRATION_SCOPE } from './migration.mjs';
import {
  ISSUE,
  SCHEMA_VERSION,
  TRADE_SIDE,
  buildLedger,
  buildSummary,
  percent,
  pricePositions,
  roundTo
} from './trades.mjs';
import { INTENT, QUERY, applyInstruction, parseInstruction } from './parser.mjs';
import {
  BROWSER_DIRECT,
  createFreeQuoteFetcher,
  describeQuote,
  mergeFeed
} from './feeds.mjs';
import { DEFAULT_CRITERIA, screenSwingCandidates } from './screener.mjs';
import {
  SIZE_LIMITS,
  STORAGE_PATHS,
  buildPatch,
  buildSnapshot,
  estimateSizeBytes,
  publicStub,
  scanPersonalData
} from './store.mjs';
import { buildRevenueLink, describeRevenueLink } from './revenue-link.mjs';

export {
  MIGRATION_SCOPE,
  SCHEMA_VERSION,
  STORAGE_PATHS,
  SIZE_LIMITS,
  TRADE_SIDE,
  INTENT,
  QUERY,
  DEFAULT_CRITERIA,
  BROWSER_DIRECT,
  buildMigration,
  buildLedger,
  buildSummary,
  buildRevenueLink,
  describeRevenueLink,
  createFreeQuoteFetcher,
  describeQuote,
  mergeFeed,
  screenSwingCandidates,
  buildSnapshot,
  buildPatch,
  publicStub,
  scanPersonalData,
  estimateSizeBytes,
  applyInstruction,
  parseInstruction,
  describeVerification,
  percent
};

/**
 * @param {object} options
 * @param {object|null} [options.migration]   buildMigration(...) 결과(시트 1회 이전)
 * @param {Array} [options.trades]            이후 기록된 거래
 * @param {Array} [options.watchlist]
 * @param {object} [options.quotes]           ticker -> 시세(워커가 저장한 값)
 * @param {object|null} [options.feed]        mergeFeed(...) 결과
 * @param {number|string|null} [options.now]
 */
export function createStockLab({
  migration = null,
  trades = [],
  watchlist = [],
  quotes = {},
  feed = null,
  swing = null,
  now = null
} = {}) {
  const opening = (migration?.holdings ?? []).map(row => ({
    ticker: row.ticker,
    name: row.name,
    quantity: row.quantity,
    cost: row.cost
  }));
  const closedTrades = migration?.trades ?? [];

  let state = {
    opening,
    trades: [...trades],
    closedTrades,
    watchlist: [...watchlist]
  };

  function ledger() {
    return buildLedger(state.trades, { opening: state.opening });
  }

  function valuation() {
    return pricePositions(ledger().positions, quotes);
  }

  function summary() {
    const base = buildSummary({ ledger: ledger(), valuation: valuation() });
    const historyRealized = closedTrades.every(trade => Number.isFinite(trade.realizedPnl)) && closedTrades.length > 0
      ? roundTo(closedTrades.reduce((sum, trade) => sum + trade.realizedPnl, 0), 4)
      : 0;
    const historyCost = closedTrades.every(trade => Number.isFinite(trade.cost)) && closedTrades.length > 0
      ? roundTo(closedTrades.reduce((sum, trade) => sum + trade.cost, 0), 4)
      : 0;
    const realizedTotal = Number.isFinite(base.realizedPnl) ? roundTo(historyRealized + base.realizedPnl, 4) : (historyRealized || null);
    const realizedCost = historyCost + (Number.isFinite(ledger().realized.cost) ? ledger().realized.cost : 0);
    return {
      ...base,
      realizedPnl: realizedTotal,
      realizedReturnRate: realizedCost > 0 ? realizedTotal / realizedCost : null,
      realizedHistory: { pnl: historyRealized, costBasis: historyCost, count: closedTrades.length },
      realizedSinceMigration: { pnl: base.realizedPnl, costBasis: ledger().realized.cost, count: ledger().realized.count },
      investmentPnl: Number.isFinite(realizedTotal) && Number.isFinite(base.evaluationPnl)
        ? roundTo(realizedTotal + base.evaluationPnl, 4)
        : null
    };
  }

  /** ① 내 종목 — 종목별 표시 항목(§3①) */
  function holdingsView() {
    const priced = valuation();
    const rows = priced.rows.map(row => ({
      name: row.name,
      ticker: row.ticker,
      quantity: row.quantity,
      avgCost: row.avgCost,
      price: row.price,
      priceAsOf: row.priceAsOf,
      priceSource: row.priceSource,
      priceDelay: row.priceDelay,
      changeRate: quotes?.[row.ticker]?.changeRate ?? null,
      cost: row.cost,
      value: row.value,
      pnl: row.pnl,
      returnRate: row.returnRate,
      issueLine: null,        // 확인된 사실이 들어올 자리(뉴스·공시에서 채움)
      nextCheckLine: null,    // 앞으로 확인할 사항
      noteSource: 'none'
    }));
    const total = summary();
    return {
      tab: 'holdings',
      status: rows.length ? 'OK' : (migration ? 'EMPTY' : 'NOT_MIGRATED'),
      headline: {
        totalCost: total.totalCost,
        totalValue: total.totalValue,
        evaluationPnl: total.evaluationPnl,
        evaluationReturnRate: total.evaluationReturnRate,
        realizedPnl: total.realizedPnl,
        realizedReturnRate: total.realizedReturnRate,
        investmentPnl: total.investmentPnl,
        cumulativeReturnRate: total.cumulativeReturnRate,
        cumulativeReturnReason: total.cumulativeReturnReason
      },
      rows,
      quoteCoverage: priced.totals,
      issues: ledger().issues
    };
  }

  /** ③ 공시·뉴스 */
  function feedView() {
    if (!feed) return { tab: 'feed', status: 'NOT_COLLECTED', rows: [], counts: null };
    return { tab: 'feed', status: 'OK', ...feed };
  }

  /** ② 단타 후보 — 데이터가 넘어올 때만 판정 */
  function swingView() {
    if (!swing) {
      return {
        tab: 'swing',
        status: 'NOT_COLLECTED',
        criteria: DEFAULT_CRITERIA,
        picked: [],
        note: '후보 판정에 필요한 시가총액·거래대금·3년 실적·ATR 값이 아직 수집되지 않았습니다.'
      };
    }
    const result = screenSwingCandidates(swing.items ?? [], swing.criteria ?? {});
    return { tab: 'swing', status: 'OK', ...result };
  }

  /** 자연어 입력 — 명확하면 바로 반영, 아니면 질문만 돌려줍니다. */
  function input(text, { now: at = now } = {}) {
    const parsed = parseInstruction(text, {
      holdings: ledger().positions,
      watchlist: state.watchlist,
      trades: state.trades,
      closedTrades: state.closedTrades,
      now: at
    });
    const applied = applyInstruction(state, parsed, { now: at });
    state = applied.state;
    return {
      parsed,
      events: applied.events,
      questions: applied.questions,
      issues: applied.issues ?? [],
      next: parsed.intent === INTENT.QUERY ? { query: parsed.query } : null
    };
  }

  function snapshot({ updatedAt = null } = {}) {
    return buildSnapshot({
      holdings: ledger().positions,
      trades: state.trades,
      closedTrades: state.closedTrades,
      watchlist: state.watchlist,
      quotes,
      feed,
      meta: {
        migratedAt: migration?.readAt ?? null,
        quoteAsOf: Object.values(quotes ?? {})[0]?.asOf ?? null,
        quoteSource: Object.values(quotes ?? {})[0]?.source ?? null,
        updatedAt,
        revision: state.trades.length
      }
    });
  }

  function revenue() {
    const total = summary();
    const link = buildRevenueLink({
      realizedPnl: total.realizedPnl,
      realizedReturnRate: total.realizedReturnRate,
      asOf: Object.values(quotes ?? {})[0]?.asOf ?? null
    });
    return { link, display: describeRevenueLink({ revenueLink: link, evaluationPnl: total.evaluationPnl }) };
  }

  return Object.freeze({
    schema: SCHEMA_VERSION,
    migration: () => migration,
    verification: () => (migration ? describeVerification(migration) : { ok: false, message: '이전 미실행' }),
    getState: () => ({ ...state }),
    getSummary: summary,
    getHoldings: holdingsView,
    getFeed: feedView,
    getSwing: swingView,
    getRevenue: revenue,
    input,
    snapshot,
    patch: previous => buildPatch(previous, snapshot()),
    setTrades: next => { state = { ...state, trades: [...next] }; },
    setQuotes: () => ({ note: '시세는 워커가 저장한 값을 읽습니다. 이 객체는 조회만 합니다.' }),
    issues: () => [...ledger().issues, ...(migration?.verification?.errors ?? [])],
    describe: () => ({
      schema: SCHEMA_VERSION,
      migrated: Boolean(migration),
      holdings: ledger().positions.length,
      trades: state.trades.length,
      closedTrades: state.closedTrades.length,
      storage: STORAGE_PATHS.root,
      publicData: 'none',
      browserDirectQuotes: BROWSER_DIRECT.allowed,
      sheetSync: false
    })
  });
}
