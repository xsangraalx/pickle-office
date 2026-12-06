/**
 * INVESTMENT-CENTER 7-4 | 시장분석
 *
 * 지수·환율·경제 일정·뉴스·공시·위험 요인을 **출처와 기준시각과 함께** 담습니다.
 * 값이 없으면 `미연결`이고, 어느 것도 계산으로 지어내지 않습니다.
 *
 * 무료 범위: 지수/환율은 지연 시세, 공시는 DART·KIND·공식 IR 공개 자료.
 * 실시간 보장 없음 — 각 줄의 `delay` 와 `asOf` 로 구분합니다.
 */

import { QUOTE_DELAY, QUOTE_STATUS, delayLabel } from './quotes.mjs';

export const MARKET_SYMBOLS = Object.freeze([
  Object.freeze({ id: 'kospi', label: '코스피', ticker: 'KOSPI', currency: 'POINT' }),
  Object.freeze({ id: 'kosdaq', label: '코스닥', ticker: 'KOSDAQ', currency: 'POINT' }),
  Object.freeze({ id: 'nasdaq', label: '나스닥', ticker: 'NASDAQ', currency: 'POINT' }),
  Object.freeze({ id: 'usdkrw', label: '원·달러', ticker: 'USDKRW', currency: 'KRW' })
]);

export const DISCLOSURE_SOURCE = Object.freeze({
  DART: 'DART',
  KIND: 'KIND',
  IR: '공식 IR',
  OTHER: '기타'
});

function entry(status, extra = {}) {
  return { status, ...extra };
}

/**
 * 지수·환율 줄 — 시세 provider 결과를 그대로 옮깁니다(없으면 미연결).
 */
export function buildIndexRows(indexQuotes = {}) {
  return MARKET_SYMBOLS.map(symbol => {
    const quote = indexQuotes[symbol.ticker] ?? null;
    if (!quote) {
      return {
        id: symbol.id,
        label: symbol.label,
        ticker: symbol.ticker,
        status: QUOTE_STATUS.NOT_CONNECTED,
        value: null,
        change: null,
        changeRate: null,
        delay: QUOTE_DELAY.UNKNOWN,
        delayLabel: delayLabel(QUOTE_DELAY.UNKNOWN),
        asOf: null,
        source: null,
        chip: null
      };
    }
    return {
      id: symbol.id,
      label: symbol.label,
      ticker: symbol.ticker,
      status: quote.status ?? QUOTE_STATUS.OK,
      value: Number.isFinite(quote.price) ? quote.price : (Number.isFinite(quote.value) ? quote.value : null),
      change: Number.isFinite(quote.change) ? quote.change : null,
      changeRate: Number.isFinite(quote.changeRate) ? quote.changeRate : null,
      delay: quote.delay ?? QUOTE_DELAY.UNKNOWN,
      delayLabel: delayLabel(quote.delay ?? QUOTE_DELAY.UNKNOWN),
      asOf: quote.asOf ?? null,
      source: quote.source ?? null,
      synthetic: quote.synthetic === true,
      error: quote.error ?? null
    };
  });
}

/** 지수 미니 차트 — 시리즈를 준 경우에만. */
export function attachSeries(rows, seriesByTicker = {}) {
  return rows.map(row => ({ ...row, series: Array.isArray(seriesByTicker[row.ticker]) ? seriesByTicker[row.ticker] : null }));
}

export function buildMarketView({
  indexQuotes = {},
  series = {},
  calendar = null,
  news = null,
  disclosures = null,
  risks = null,
  marketState = null,
  asOf = null
} = {}) {
  const indices = attachSeries(buildIndexRows(indexQuotes), series);
  const hasAnyIndex = indices.some(row => row.status !== QUOTE_STATUS.NOT_CONNECTED);

  return {
    status: hasAnyIndex ? 'PARTIAL' : 'NOT_CONNECTED',
    asOf,
    indices,
    marketState: marketState
      ? {
        status: marketState.status ?? 'OK',
        label: marketState.label ?? null,
        kospi: marketState.kospi ?? null,
        nasdaq: marketState.nasdaq ?? null,
        asOf: marketState.asOf ?? null,
        source: marketState.source ?? null
      }
      : entry('NOT_CONNECTED', { label: '장 상태 미확인' }),
    calendar: Array.isArray(calendar)
      ? entry('OK', { items: calendar.slice(0, 10).map(item => ({ date: item.date ?? null, title: item.title ?? null, importance: item.importance ?? null, source: item.source ?? null })) })
      : entry('NOT_CONNECTED', { items: [] }),
    news: Array.isArray(news)
      ? entry('OK', { items: news.slice(0, 8).map(item => ({ title: item.title ?? null, publisher: item.publisher ?? null, at: item.at ?? null, url: item.url ?? null })) })
      : entry('NOT_CONNECTED', { items: [] }),
    disclosures: Array.isArray(disclosures)
      ? entry('OK', { items: disclosures.slice(0, 10).map(item => ({
        title: item.title ?? null,
        company: item.company ?? null,
        ticker: item.ticker ?? null,
        source: DISCLOSURE_SOURCE[item.source] ?? item.source ?? null,
        at: item.at ?? null,
        url: item.url ?? null,
        official: item.source === 'DART' || item.source === 'KIND' || item.source === 'IR'
      })) })
      : entry('NOT_CONNECTED', { items: [] }),
    risks: Array.isArray(risks)
      ? entry('OK', { items: risks.map(item => ({ title: item.title ?? null, level: item.level ?? null, note: item.note ?? null, basis: item.basis ?? null })) })
      : entry('NOT_CONNECTED', { items: [] }),
    note: '지수·환율은 무료 지연 시세이며 실시간이 아닙니다. 공시는 DART·KIND·공식 IR 자료만 씁니다.'
  };
}
