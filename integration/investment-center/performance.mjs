/**
 * INVESTMENT-CENTER 7-1 · 7-3 | 투자 현황 요약과 수익률·투자 목표
 *
 * 회계 원칙(요구사항 7-3)
 *  - **입출금과 투자수익을 분리**합니다. 예금·출금은 수익률 분모(순투입)에만 들어갑니다.
 *  - **실현손익과 미실현손익을 분리**합니다. `investmentReturn`(실현 기준)에 미실현을 더하지 않습니다.
 *  - 배당은 실현수익에 포함하되 `dividends` 로 따로 보여 줍니다.
 *  - 미실현 이익을 연간 수익에 중복 집계하지 않습니다(`annualReturn` = 실현 기준).
 *  - 값이 없으면 null. 0 으로 채우지 않습니다.
 */

import { SHEET_TAB } from './schema.mjs';

const round = (value, digits = 0) => {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

function sumKnown(values) {
  if (values.length === 0) return null;
  if (values.some(value => !Number.isFinite(value))) return null;
  return values.reduce((a, b) => a + b, 0);
}

/** 시트 `실현수익` 합계 줄에서 실현손익 합계를 찾습니다(없으면 null). */
export function realizedFromSheet(sheet) {
  if (!sheet) return null;
  const labeled = (sheet.labeledTotals ?? []).find(entry => /실현/.test(entry.label));
  if (labeled && Array.isArray(labeled.values) && labeled.values.length > 0) {
    // 값이 여러 개면 가장 큰 금액을 합계로 봅니다(시트에서 합계는 단일 셀).
    const values = labeled.values.map(entry => entry.value).filter(Number.isFinite);
    if (values.length === 1) return { value: values[0], source: 'sheet_labeled_total' };
    const max = values.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), values[0]);
    return { value: max, source: 'sheet_labeled_total', ambiguous: true };
  }
  const rows = sheet.realized ?? [];
  if (rows.length === 0) return null;
  const pnl = sumKnown(rows.map(row => row.pnl));
  const fees = sumKnown(rows.map(row => (Number.isFinite(row.fee) ? row.fee : 0)));
  if (pnl === null) return null;
  return { value: pnl - (fees ?? 0), source: 'sheet_realized_rows', fees: fees ?? null };
}

/**
 * 7-1 투자 현황 요약.
 * @param {object} options
 * @param {object} options.holdingsView  buildHoldingsView() 결과
 * @param {object|null} [options.sheet]
 * @param {object|null} [options.performance]  buildPerformanceView() 결과(월별·목표)
 */
export function buildSummaryView({ holdingsView, performance = null, now = null } = {}) {
  if (!holdingsView || holdingsView.status !== 'OK') {
    return {
      status: holdingsView?.status ?? 'NOT_CONNECTED',
      tab: SHEET_TAB,
      totals: { value: null, cost: null, pnl: null, cumulativeRate: null, dayPnl: null },
      monthlyTrend: { status: 'NOT_CONNECTED', points: [] },
      annualTarget: { status: 'NOT_CONNECTED', target: null, achieved: null, rate: null },
      asOf: null,
      source: null
    };
  }

  const totals = holdingsView.totals;
  const rows = holdingsView.rows;
  const dayPnlKnown = rows.every(row => row.quote && Number.isFinite(row.quote.change) && Number.isFinite(row.quantity));
  const dayPnl = dayPnlKnown
    ? round(rows.reduce((sum, row) => sum + row.quote.change * row.quantity, 0))
    : null;

  return {
    status: 'OK',
    tab: SHEET_TAB,
    asOf: holdingsView.readAt ?? null,
    source: `Google Sheets ${SHEET_TAB}`,
    totals: {
      value: totals.value,
      cost: totals.cost,
      pnl: totals.pnl,
      cumulativeRate: totals.rate,
      dayPnl,
      dayPnlStatus: dayPnlKnown ? 'ok' : 'quote_not_connected',
      currency: 'krw'
    },
    monthlyTrend: performance?.monthlyTrend ?? { status: 'NOT_CONNECTED', points: [] },
    annualTarget: performance?.annualTarget ?? { status: 'NOT_CONNECTED', target: null, achieved: null, rate: null },
    realized: performance?.realized ?? null,
    unrealized: performance?.unrealized ?? null,
    notes: [
      '평가손익은 시트 기준입니다(시트 합계 줄 우선).',
      dayPnlKnown ? null : '당일 평가손익은 시세 연결 후에만 표시됩니다.'
    ].filter(Boolean)
  };
}

/**
 * 7-3 수익률 · 투자 목표.
 *
 * @param {object} options
 * @param {object} options.holdingsView
 * @param {object|null} [options.sheet]
 * @param {object|null} [options.flows]   {deposits, withdrawals, netContributions, source, asOf}
 * @param {object|null} [options.dividends] {total, currency, source, asOf, entries?}
 * @param {object|null} [options.targets]  {annualReturn, monthlyReturn, annualAsset, year}
 * @param {object|null} [options.history]  {points:[{period, value}]} 월별 추이
 * @param {object|null} [options.mandalaKpi] {goalId, title, target, measured, progress, source}
 */
export function buildPerformanceView({
  holdingsView,
  sheet = null,
  flows = null,
  dividends = null,
  targets = null,
  history = null,
  mandalaKpi = null
} = {}) {
  const realized = realizedFromSheet(sheet);
  const realizedValue = realized ? realized.value : null;
  const dividendTotal = Number.isFinite(dividends?.total) ? dividends.total : null;
  const unrealized = holdingsView?.status === 'OK' ? holdingsView.totals.pnl : null;

  // 실현 기준 수익 = 실현손익 + 배당 (수수료는 실현손익에 이미 반영)
  const investmentReturn = (realizedValue === null && dividendTotal === null)
    ? null
    : (realizedValue ?? 0) + (dividendTotal ?? 0);

  const netContributions = Number.isFinite(flows?.netContributions)
    ? flows.netContributions
    : (Number.isFinite(flows?.deposits) || Number.isFinite(flows?.withdrawals)
      ? (flows?.deposits ?? 0) - (flows?.withdrawals ?? 0)
      : null);

  const cumulativeReturnRate = (investmentReturn !== null && netContributions !== null && netContributions > 0)
    ? round((investmentReturn / netContributions) * 100, 2)
    : null;

  // 연간 수익 = 실현 기준(미실현 제외). 미실현은 별도 항목으로만.
  const annualReturn = investmentReturn;
  const annualTarget = Number.isFinite(targets?.annualReturn) ? targets.annualReturn : null;
  const achievement = (annualReturn !== null && annualTarget !== null && annualTarget !== 0)
    ? round((annualReturn / annualTarget) * 100, 1)
    : null;

  const assetValue = holdingsView?.status === 'OK' ? holdingsView.totals.value : null;
  const previousAsset = history?.previousValue ?? null;
  const assetGrowth = (assetValue !== null && Number.isFinite(previousAsset) && previousAsset !== 0)
    ? round(((assetValue - previousAsset) / previousAsset) * 100, 2)
    : null;

  return {
    status: holdingsView?.status === 'OK' || realizedValue !== null ? 'OK' : 'NOT_CONNECTED',
    currency: 'krw',
    asOf: holdingsView?.readAt ?? null,
    realized: {
      value: realizedValue,
      source: realized?.source ?? null,
      fees: realized?.fees ?? null,
      status: realizedValue === null ? 'NOT_CONNECTED' : 'OK'
    },
    unrealized: {
      value: unrealized,
      status: Number.isFinite(unrealized) ? 'OK' : 'NOT_CONNECTED',
      note: '평가손익(미실현)은 연간 수익에 더하지 않습니다.'
    },
    dividends: {
      total: dividendTotal,
      entries: Array.isArray(dividends?.entries) ? dividends.entries : null,
      source: dividends?.source ?? null,
      asOf: dividends?.asOf ?? null,
      status: dividendTotal === null ? 'NOT_CONNECTED' : 'OK'
    },
    flows: {
      deposits: Number.isFinite(flows?.deposits) ? flows.deposits : null,
      withdrawals: Number.isFinite(flows?.withdrawals) ? flows.withdrawals : null,
      netContributions,
      source: flows?.source ?? null,
      asOf: flows?.asOf ?? null,
      status: netContributions === null ? 'NOT_CONNECTED' : 'OK'
    },
    investmentReturn,
    cumulativeReturnRate,
    monthlyReturnRate: (investmentReturn !== null && Number.isFinite(targets?.monthsElapsed) && targets.monthsElapsed > 0 && netContributions !== null && netContributions > 0)
      ? round(((investmentReturn / targets.monthsElapsed) / netContributions) * 100, 2)
      : null,
    annualReturn,
    annualReturnRule: '실현손익 + 배당 (미실현 제외)',
    annualTarget: {
      target: annualTarget,
      achieved: annualReturn,
      rate: achievement,
      year: Number.isInteger(targets?.year) ? targets.year : null,
      status: annualTarget === null ? 'NOT_CONNECTED' : 'OK'
    },
    asset: {
      value: assetValue,
      previous: Number.isFinite(previousAsset) ? previousAsset : null,
      growth: assetGrowth,
      yearlyTarget: Number.isFinite(targets?.annualAsset) ? targets.annualAsset : null,
      status: assetValue === null ? 'NOT_CONNECTED' : 'OK'
    },
    monthlyTrend: {
      status: Array.isArray(history?.points) && history.points.length ? 'OK' : 'NOT_CONNECTED',
      points: Array.isArray(history?.points) ? history.points : [],
      source: history?.source ?? null,
      asOf: history?.asOf ?? null
    },
    mandalaKpi: mandalaKpi
      ? {
        goalId: mandalaKpi.goalId ?? null,
        title: mandalaKpi.title ?? null,
        target: Number.isFinite(mandalaKpi.target) ? mandalaKpi.target : null,
        measured: Number.isFinite(mandalaKpi.measured) ? mandalaKpi.measured : null,
        progress: Number.isFinite(mandalaKpi.progress) ? mandalaKpi.progress : null,
        source: mandalaKpi.source ?? null,
        status: 'OK'
      }
      : { status: 'NOT_CONNECTED', note: '만다라트 투자 KPI 는 목표 레지스트리 연결 후 표시됩니다.' },
    reconciliation: {
      // 실현 + 미실현 + 배당 ≠ 단일 '총수익' 으로 보여 주지 않기 위한 검산 메모.
      realizedPlusUnrealized: (realizedValue !== null && unrealized !== null) ? realizedValue + unrealized : null,
      note: '실현·미실현을 합친 값을 연간 수익으로 표시하지 않습니다(중복 집계 금지).'
    }
  };
}
