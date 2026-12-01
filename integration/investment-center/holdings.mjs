/**
 * INVESTMENT-CENTER 7-2 | 보유 종목
 *
 * 종목은 **`주식수익률` 탭에 있는 그대로** 나옵니다. 특정 종목을 코드에 고정하지 않습니다.
 * 시트에 없는 종목을 만들지 않고, 값이 비면 그 자리를 `미연결`/`—` 로 둡니다.
 */

import { SHEET_TAB } from './schema.mjs';

const DERIVED = Object.freeze({ derived: true });

function round(value, digits = 0) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function rateOf(pnl, cost) {
  if (!Number.isFinite(pnl) || !Number.isFinite(cost) || cost === 0) return null;
  return round((pnl / cost) * 100, 2);
}

/**
 * @param {object} options
 * @param {object} options.sheet      parseSheet(...) 결과
 * @param {object|null} [options.quotes]  createQuoteProvider(...) 결과
 * @param {Map<string, object>} [options.charts]      티커 → {series:[{at,value}], source, asOf}
 * @param {Map<string, object>} [options.disclosures] 티커 → 공시 목록
 * @param {Map<string, object>} [options.reports]     티커 → 버핏 보고 목록
 */
export function buildHoldingsView({
  sheet,
  quotes = null,
  charts = null,
  disclosures = null,
  reports = null,
  includeQuotes = true
} = {}) {
  if (!sheet || !Array.isArray(sheet.holdings) || sheet.status === 'NOT_CONNECTED') {
    return { status: 'NOT_CONNECTED', tab: SHEET_TAB, rows: [], simulated: [], totals: null, issues: sheet?.issues ?? [{ code: 'SHEET_NOT_CONNECTED' }] };
  }
  if (sheet.holdings.length === 0) {
    return { status: 'EMPTY', tab: SHEET_TAB, rows: [], totals: null, issues: sheet.issues ?? [] };
  }

  const actual = sheet.holdings.filter(holding => holding.scope === 'actual' || holding.scope === undefined);
  if (actual.length === 0) {
    return { status: 'EMPTY', tab: SHEET_TAB, rows: [], simulated: [], totals: null, issues: sheet.issues ?? [] };
  }
  const baseRows = actual.map(holding => {
    const price = holding.price;
    const value = Number.isFinite(holding.value)
      ? holding.value
      : (Number.isFinite(price) && Number.isFinite(holding.qty) ? price * holding.qty : null);
    const pnl = Number.isFinite(holding.pnl)
      ? holding.pnl
      : (Number.isFinite(value) && Number.isFinite(holding.cost) ? value - holding.cost : null);
    return {
      name: holding.name,
      ticker: holding.ticker,
      label: holding.label,
      currency: holding.currency ?? 'krw',
      quantity: holding.qty,
      avgCost: holding.avgCost,
      price,
      priceSource: Number.isFinite(holding.price) ? `sheet:${SHEET_TAB}` : null,
      priceAsOf: sheet.readAt ?? null,
      cost: holding.cost,
      value,
      pnl,
      rate: Number.isFinite(holding.rate) ? holding.rate : rateOf(pnl, holding.cost),
      dividend: holding.dividend,
      derived: {
        value: !Number.isFinite(holding.value) && Number.isFinite(value),
        pnl: !Number.isFinite(holding.pnl) && Number.isFinite(pnl),
        rate: !Number.isFinite(holding.rate)
      },
      chart: charts?.get?.(holding.ticker) ?? null,
      disclosures: disclosures?.get?.(holding.ticker) ?? null,
      reports: reports?.get?.(holding.ticker) ?? null,
      quote: null,
      quoteStatus: quotes ? 'pending' : 'not_connected'
    };
  });

  // 시세가 있으면 '현재가'만 갱신하고, 시트의 평가금액·손익은 그대로 남겨 비교 가능하게 둡니다.
  if (includeQuotes && quotes) {
    for (const row of baseRows) {
      const quote = quotes.lastGood?.(row.ticker) ?? null;
      row.quote = quote;
      row.quoteStatus = quote ? quote.status : 'not_connected';
    }
  }

  const totalValueKnown = baseRows.every(row => Number.isFinite(row.value));
  const totalCostKnown = baseRows.every(row => Number.isFinite(row.cost));
  const totalValue = totalValueKnown ? baseRows.reduce((sum, row) => sum + row.value, 0) : null;
  const totalCost = totalCostKnown ? baseRows.reduce((sum, row) => sum + row.cost, 0) : null;
  const totalPnl = totalValue !== null && totalCost !== null ? totalValue - totalCost : null;

  const rows = baseRows.map(row => ({
    ...row,
    weight: Number.isFinite(totalValue) && totalValue !== 0 && Number.isFinite(row.value)
      ? round((row.value / totalValue) * 100, 2)
      : null,
    weightDerived: Number.isFinite(totalValue) && totalValue !== 0
  }));

  return {
    status: 'OK',
    tab: SHEET_TAB,
    readAt: sheet.readAt ?? null,
    rows,
    // 시뮬레이션·다른 구성원 블록은 실제 보유와 섞지 않고 따로 보여 줍니다.
    simulated: sheet.holdings.filter(holding => holding.scope === 'simulation').map(holding => ({
      name: holding.name, ticker: holding.ticker, quantity: holding.qty, avgCost: holding.avgCost,
      price: holding.price, value: holding.value, pnl: holding.pnl, rate: holding.rate, label: holding.label
    })),
    totals: {
      cost: Number.isFinite(totalCost) ? totalCost : null,
      value: Number.isFinite(totalValue) ? totalValue : null,
      pnl: Number.isFinite(totalPnl) ? totalPnl : null,
      rate: rateOf(totalPnl, totalCost),
      count: rows.length,
      ...(totalCost !== null && totalValue !== null ? DERIVED : {})
    },
    issues: sheet.issues ?? [],
    note: '시트 값 우선. 시세가 연결되지 않아도 시트의 현재가(자동) 열 값을 그대로 표시합니다.'
  };
}
