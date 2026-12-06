/**
 * INVESTMENT-CENTER | 진입점 (버핏 CIO · 주식연구소)
 *
 * 기존 Google Sheets `주식수익률` 탭을 원본으로 읽어 7-1~7-6 을 만들고,
 * 같은 데이터를 3D/웹 인테리어(4구역 · 9오브젝트)에 매핑합니다.
 *
 * 원칙
 *  - 값이 없으면 `미연결`/`미확인`/`—`. **임의 시세·수익률을 만들지 않습니다.**
 *  - 데모(`dataMode:'demo'`)는 값마다 `synthetic:true` 로 표시하고, 실데이터(`live`)는 승인 계정만.
 *  - 매매·주문 기능 없음.
 */

import { parseSheet, emptySheet, summarizeBlocks, SHEET_TAB } from './schema.mjs';
import { createQuoteProvider, quoteBoard, QUOTE_MODE, QUOTE_STATUS, delayLabel } from './quotes.mjs';
import { buildHoldingsView } from './holdings.mjs';
import { buildSummaryView, buildPerformanceView, realizedFromSheet } from './performance.mjs';
import { buildMarketView, MARKET_SYMBOLS } from './market.mjs';
import { createReportStore, createAnalysisRequestQueue, REPORT_TYPE, REPORT_LABELS } from './reports.mjs';
import { createExtraInvesting, TRADING } from './extra.mjs';
import {
  INTERIOR_OBJECTS,
  INTERIOR_VERSION,
  ZONES,
  ZONE,
  clickPayload,
  resolveObjectData,
  scenePlacement,
  objectById,
  objectsByZone,
  INTERIOR_OBJECT_EVENT
} from './interior/interior-model.mjs';
import { renderInterior, renderObjectLegend } from './interior/interior-render.mjs';
import { INVESTMENT_CENTER_VERSION, INVESTMENT_CENTER_TASK } from '../functional-upgrade/VERSION.mjs';

export {
  parseSheet,
  emptySheet,
  summarizeBlocks,
  SHEET_TAB,
  createQuoteProvider,
  quoteBoard,
  QUOTE_MODE,
  QUOTE_STATUS,
  delayLabel,
  buildHoldingsView,
  buildSummaryView,
  buildPerformanceView,
  realizedFromSheet,
  buildMarketView,
  MARKET_SYMBOLS,
  createReportStore,
  REPORT_TYPE,
  REPORT_LABELS,
  createExtraInvesting,
  TRADING,
  INTERIOR_OBJECTS,
  INTERIOR_VERSION,
  ZONES,
  ZONE,
  clickPayload,
  resolveObjectData,
  scenePlacement,
  objectById,
  objectsByZone,
  INTERIOR_OBJECT_EVENT,
  renderInterior,
  renderObjectLegend,
  INVESTMENT_CENTER_VERSION,
  INVESTMENT_CENTER_TASK
};

export const DATA_MODE = Object.freeze({ LIVE: 'live', DEMO: 'demo' });

export function createInvestmentCenter({
  dataMode = DATA_MODE.DEMO,
  approved = false,
  sheetValues = null,
  sheetReadAt = null,
  sheetSource = null,
  quoteProvider = null,
  charts = null,
  disclosures = null,
  perSymbolReports = null,
  flows = null,
  dividends = null,
  targets = null,
  history = null,
  mandalaKpi = null,
  indexQuotes = {},
  indexSeries = {},
  marketExtras = {},
  reports = [],
  journalEntries = [],
  dividendEvents = [],
  yearlyTargets = [],
  stockDisclosures = [],
  clock = () => Date.now()
} = {}) {
  if (!Object.values(DATA_MODE).includes(dataMode)) throw new Error('DATA_MODE_INVALID');
  if (typeof clock !== 'function') throw new Error('INVALID_CLOCK');

  const quotes = quoteProvider ?? createQuoteProvider({
    mode: dataMode === DATA_MODE.DEMO ? QUOTE_MODE.DEMO : QUOTE_MODE.LIVE,
    approved: dataMode === DATA_MODE.DEMO ? true : approved,
    clock
  });
  const reportStore = createReportStore({ items: reports, clock });
  const extra = createExtraInvesting({
    getSheet: () => sheet,
    journalEntries,
    dividendEvents,
    dividends,
    yearlyTargets,
    disclosures: stockDisclosures,
    clock
  });

  let sheet = sheetValues
    ? parseSheet(sheetValues, { readAt: sheetReadAt ?? new Date(clock()).toISOString() })
    : emptySheet('NOT_CONNECTED');
  let sheetMeta = { source: sheetSource, readAt: sheet?.readAt ?? null };

  /** 실데이터는 승인 계정에서만 개인 값이 나갑니다. 데모는 승인 없이 합성값. */
  function canReadPersonal() {
    if (dataMode === DATA_MODE.DEMO) return true;
    return approved === true;
  }

  function holdingsView() {
    if (!canReadPersonal()) {
      return {
        status: 'LOCKED',
        tab: SHEET_TAB,
        rows: [],
        totals: null,
        issues: [{ code: 'APPROVAL_REQUIRED' }],
        note: '개인 보유종목은 승인 계정에서만 표시됩니다.'
      };
    }
    return buildHoldingsView({
      sheet,
      quotes: dataMode === DATA_MODE.DEMO ? null : quotes,
      charts,
      disclosures,
      reports: perSymbolReports
    });
  }

  function tag(view) {
    return view ? { ...view, dataMode, synthetic: dataMode === DATA_MODE.DEMO } : view;
  }

  function performanceView() {
    const performance = buildPerformanceView({
      holdingsView: holdingsView(),
      sheet: canReadPersonal() ? sheet : null,
      flows,
      dividends,
      targets,
      history,
      mandalaKpi
    });
    return tag(performance);
  }

  function summaryView() {
    return tag(buildSummaryView({ holdingsView: holdingsView(), performance: performanceView() }));
  }

  function marketView() {
    return tag(buildMarketView({
      indexQuotes,
      series: indexSeries,
      calendar: marketExtras.calendar ?? null,
      news: marketExtras.news ?? null,
      disclosures: marketExtras.disclosures ?? null,
      risks: marketExtras.risks ?? null,
      marketState: marketExtras.marketState ?? null,
      asOf: marketExtras.asOf ?? null
    }));
  }

  function reportsView() {
    return {
      status: reportStore.status,
      author: 'buffett',
      authorNote: '예약 직원(CIO) — 조회·자문만. 매매 권한 없음.',
      counts: reportStore.counts(),
      byType: Object.values(REPORT_TYPE).map(type => ({
        type,
        label: REPORT_LABELS[type],
        items: reportStore.list({ type, limit: 10 })
      })),
      dataMode,
      synthetic: dataMode === DATA_MODE.DEMO
    };
  }

  function interiorContext() {
    return {
      market: marketView(),
      holdings: holdingsView(),
      performance: performanceView(),
      reports: reportStore,
      staff: { buffett: { status: 'reserved', statusLabel: '자문 대기(예약 직원)' } },
      approved: canReadPersonal()
    };
  }

  function getInterior({ asOf = null } = {}) {
    const context = interiorContext();
    return {
      version: INTERIOR_VERSION,
      html: renderInterior({ ...context, asOf }),
      legend: renderObjectLegend({ approved: context.approved }),
      objects: INTERIOR_OBJECTS.map(object => ({
        id: object.id,
        label: object.label,
        zone: object.zone,
        data: { ...object.data },
        view: { ...object.view },
        requiresApproval: object.requiresApproval,
        resolved: resolveObjectData(object, context)
      })),
      zones: ZONES,
      approved: context.approved,
      dataMode
    };
  }

  function click(objectId, { at = new Date(clock()).toISOString() } = {}) {
    return clickPayload(objectId, { approved: canReadPersonal(), at });
  }

  /** 시세 갱신 — 실패해도 마지막 정상 값은 남습니다(quote provider). */
  async function refreshQuotes(symbols = []) {
    const list = symbols.length ? symbols : MARKET_SYMBOLS.map(symbol => symbol.ticker);
    return quoteBoard(quotes, list);
  }

  function loadSheet(values, { readAt = null, source = null } = {}) {
    sheet = values ? parseSheet(values, { readAt: readAt ?? new Date(clock()).toISOString() }) : emptySheet('NOT_CONNECTED');
    sheetMeta = { source, readAt: sheet.readAt ?? null };
    return summarizeBlocks(sheet);
  }

  return Object.freeze({
    version: INVESTMENT_CENTER_VERSION,
    task: INVESTMENT_CENTER_TASK,
    dataMode,
    approved,
    trading: TRADING,
    sheetTab: SHEET_TAB,
    sheetStatus: () => ({
      tab: SHEET_TAB,
      status: sheet?.readAt ? 'connected' : 'NOT_CONNECTED',
      readAt: sheet?.readAt ?? null,
      source: sheetMeta.source,
      blocks: sheet?.blocks ?? [],
      issues: sheet?.issues ?? [],
      summary: canReadPersonal() ? summarizeBlocks(sheet) : null
    }),
    loadSheet,
    getOverview: summaryView,
    getSummary: summaryView,
    getHoldings: holdingsView,
    getPerformance: performanceView,
    getMarket: marketView,
    getReports: reportsView,
    getReport: id => reportStore.get(id),
    markReportRead: id => reportStore.markRead(id),
    getExtra: () => ({
      watchlist: extra.watchlist(),
      journal: extra.journal(),
      dividendCalendar: extra.dividendCalendar(),
      yearlyTargets: extra.yearlyTargets(),
      disclosureAlerts: extra.disclosureAlerts(),
      trading: extra.trading,
      dataMode
    }),
    requestAnalysis: input => extra.requestAnalysis(input),
    analysisRequests: () => extra.analysisRequests(),
    getInterior,
    click,
    refreshQuotes,
    quotes: () => quotes.describe(),
    staffLink: () => ({ staffId: 'buffett', role: 'CIO', kind: 'reserved', canExecute: false, department: '주식연구소' })
  });
}
