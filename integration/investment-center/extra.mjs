/**
 * INVESTMENT-CENTER 7-6 | 추가 투자관리
 *
 * 관심 종목 · 투자 일지 · 배당금 캘린더 · 연도별 목표 자산 · 종목 선택→버핏 분석 요청 · 중요 공시 알림.
 *
 * **자동 매수/매도 기능은 만들지 않습니다.** (아래 `TRADING` 상수는 항상 false)
 * 모든 항목은 저장된 것만 보여 주고, 없으면 미연결입니다. 배당·공시를 추측해 채우지 않습니다.
 */

import { createAnalysisRequestQueue } from './reports.mjs';

export const TRADING = Object.freeze({
  enabled: false,
  autoOrder: false,
  brokerConnected: false,
  note: '매매·주문 기능은 이 모듈에 없습니다. 종목 선택은 분석 요청까지만 합니다.'
});

function normalizeDate(value) {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

/** 관심 종목 — 시트 관심종목 블록(schema.watchlist) + 사용자가 추가한 항목. */
export function buildWatchlist({ sheet = null, extra = [] } = {}) {
  const fromSheet = (sheet?.watchlist ?? []).map(row => ({
    ticker: row.ticker,
    name: row.name,
    price: Number.isFinite(row.price) ? row.price : null,
    quantity: Number.isFinite(row.qty) ? row.qty : null,
    source: 'sheet_watchlist'
  }));
  const merged = [...fromSheet, ...(Array.isArray(extra) ? extra : [])];
  const seen = new Set();
  const unique = merged.filter(item => {
    const key = `${item.ticker ?? ''}|${item.name ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return {
    status: unique.length ? 'OK' : 'NOT_CONNECTED',
    count: unique.length,
    items: unique,
    note: '시트 오른쪽 관심종목 블록을 그대로 읽습니다.'
  };
}

/** 투자 일지 — 기록된 것만. */
export function buildJournal(entries = []) {
  const items = (Array.isArray(entries) ? entries : [])
    .map(entry => ({
      id: entry.id ?? null,
      at: normalizeDate(entry.at),
      ticker: entry.ticker ?? null,
      title: entry.title ?? null,
      decision: entry.decision ?? null,
      reason: entry.reason ?? null,
      source: entry.source ?? null
    }))
    .filter(entry => entry.at !== null)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return { status: items.length ? 'OK' : 'NOT_CONNECTED', count: items.length, items };
}

/**
 * 배당금 캘린더 — 배당 일정·지급 내역이 들어온 것만.
 * 예상 배당을 계산해 채우지 않습니다(주당 배당·배당락 규칙은 원본 자료가 있어야 함).
 */
export function buildDividendCalendar({ events = [], dividends = null } = {}) {
  const items = (Array.isArray(events) ? events : [])
    .map(event => ({
      ticker: event.ticker ?? null,
      name: event.name ?? null,
      exDate: normalizeDate(event.exDate),
      payDate: normalizeDate(event.payDate),
      amount: Number.isFinite(event.amount) ? event.amount : null,
      currency: event.currency ?? 'krw',
      source: event.source ?? null,
      status: event.status ?? 'confirmed'
    }))
    .filter(event => event.exDate || event.payDate)
    .sort((a, b) => Date.parse(a.payDate ?? a.exDate) - Date.parse(b.payDate ?? b.exDate));

  const received = Array.isArray(dividends?.entries)
    ? dividends.entries.map(entry => ({
      ticker: entry.ticker ?? null,
      name: entry.name ?? null,
      at: normalizeDate(entry.at),
      amount: Number.isFinite(entry.amount) ? entry.amount : null,
      source: entry.source ?? dividends?.source ?? null
    }))
    : [];

  return {
    status: (items.length || received.length) ? 'OK' : 'NOT_CONNECTED',
    upcoming: items,
    received,
    totalReceived: Number.isFinite(dividends?.total) ? dividends.total : null,
    note: '예상 배당은 원본 일정이 있을 때만 표시합니다.'
  };
}

/** 연도별 목표 자산 — 사용자가 정한 값만. */
export function buildYearlyTargets(targets = []) {
  const items = (Array.isArray(targets) ? targets : [])
    .filter(target => Number.isInteger(target.year))
    .map(target => ({
      year: target.year,
      target: Number.isFinite(target.amount) ? target.amount : null,
      actual: Number.isFinite(target.actual) ? target.actual : null,
      rate: Number.isFinite(target.actual) && Number.isFinite(target.amount) && target.amount !== 0
        ? Math.round((target.actual / target.amount) * 1000) / 10
        : null,
      source: target.source ?? null
    }))
    .sort((a, b) => a.year - b.year);
  return { status: items.length ? 'OK' : 'NOT_CONNECTED', items };
}

/** 중요 공시 알림 — 공시 원본이 준 중요도만. */
export function buildDisclosureAlerts(disclosures = []) {
  const items = (Array.isArray(disclosures) ? disclosures : [])
    .filter(item => item?.important === true || ['high', 'critical'].includes(item?.importance))
    .map(item => ({
      ticker: item.ticker ?? null,
      company: item.company ?? null,
      title: item.title ?? null,
      at: normalizeDate(item.at),
      source: item.source ?? null,
      url: item.url ?? null,
      official: item.source === 'DART' || item.source === 'KIND' || item.source === 'IR'
    }))
    .sort((a, b) => Date.parse(b.at ?? 0) - Date.parse(a.at ?? 0));
  return { status: items.length ? 'OK' : 'NOT_CONNECTED', items };
}

/** 7-6 묶음 + 분석 요청 큐. */
export function createExtraInvesting({
  sheet = null,
  getSheet = null,
  journalEntries = [],
  dividendEvents = [],
  dividends = null,
  yearlyTargets = [],
  disclosures = [],
  clock = () => Date.now(),
  sink = null
} = {}) {
  const analysisRequests = createAnalysisRequestQueue({ clock, sink });
  return Object.freeze({
    trading: TRADING,
    watchlist: () => buildWatchlist({ sheet: typeof getSheet === 'function' ? getSheet() : sheet }),
    journal: () => buildJournal(journalEntries),
    dividendCalendar: () => buildDividendCalendar({ events: dividendEvents, dividends }),
    yearlyTargets: () => buildYearlyTargets(yearlyTargets),
    disclosureAlerts: () => buildDisclosureAlerts(disclosures),
    requestAnalysis: input => analysisRequests.request(input),
    analysisRequests: () => analysisRequests.list()
  });
}
