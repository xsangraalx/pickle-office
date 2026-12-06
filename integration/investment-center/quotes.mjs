/**
 * INVESTMENT-CENTER | 시세 어댑터 (무료 시세 범위 · 지연 구분 · 마지막 정상값)
 *
 * 원칙(요구사항 7-10)
 *  - 무료로 제공되는 범위만 씁니다. 실시간/지연/종가를 **값마다** 표시합니다.
 *  - 모든 값에 `source` 와 `asOf`(기준시각)가 붙습니다.
 *  - 갱신 실패 시 **마지막 정상 값 + 오류 상태**를 함께 줍니다(값을 지우지 않음).
 *  - **임의 시세를 만들지 않습니다.** `demo` 모드는 합성임을 값마다 표시합니다.
 *  - 실데이터는 승인 계정에서만. 아니면 `blocked` 이고 값은 없습니다.
 *
 * 이 모듈은 네트워크를 직접 호출하지 않습니다. 호출자가 `fetchQuote` 를 주면 그것만 씁니다.
 */

export const QUOTE_MODE = Object.freeze({ LIVE: 'live', DEMO: 'demo', OFF: 'off' });
export const QUOTE_DELAY = Object.freeze({
  REALTIME: 'realtime',
  DELAYED: 'delayed',
  CLOSE: 'close',
  UNKNOWN: 'unknown'
});
export const QUOTE_STATUS = Object.freeze({
  OK: 'ok',
  STALE: 'stale',
  ERROR: 'error',
  BLOCKED: 'blocked',
  NOT_CONNECTED: 'not_connected'
});

const DELAY_LABEL = Object.freeze({
  realtime: '실시간',
  delayed: '지연',
  close: '종가',
  unknown: '시세 구분 미확인'
});

export function delayLabel(delay) {
  return DELAY_LABEL[delay] ?? DELAY_LABEL.unknown;
}

function validateQuote(quote) {
  if (!quote || typeof quote !== 'object') throw new Error('QUOTE_INVALID');
  if (!Number.isFinite(quote.price) || quote.price <= 0) throw new Error('QUOTE_PRICE_INVALID');
  if (!Object.values(QUOTE_DELAY).includes(quote.delay)) throw new Error('QUOTE_DELAY_INVALID');
  if (!Number.isFinite(Date.parse(quote.asOf))) throw new Error('QUOTE_ASOF_INVALID');
  if (typeof quote.source !== 'string' || quote.source.trim() === '') throw new Error('QUOTE_SOURCE_REQUIRED');
  return quote;
}

/** 데모 시세 — 합성임을 숨기지 않습니다. 숫자는 고정값이고 실데이터로 오인될 수 없습니다. */
export function demoQuote(symbol, { asOf = '2026-01-05T07:30:00.000Z', source = 'demo_fixture' } = {}) {
  return {
    symbol,
    price: 10000,
    change: 0,
    changeRate: 0,
    delay: QUOTE_DELAY.CLOSE,
    asOf,
    source,
    synthetic: true
  };
}

/**
 * @param {object} options
 * @param {'live'|'demo'|'off'} [options.mode]
 * @param {boolean} [options.approved]   승인 계정 여부(실데이터 게이트)
 * @param {(symbol:string) => Promise<object>|object} [options.fetchQuote]
 * @param {function} [options.clock]
 * @param {number} [options.staleAfterMs]
 */
export function createQuoteProvider({
  mode = QUOTE_MODE.OFF,
  approved = false,
  fetchQuote = null,
  clock = () => Date.now(),
  staleAfterMs = 15 * 60 * 1000
} = {}) {
  if (!Object.values(QUOTE_MODE).includes(mode)) throw new Error('QUOTE_MODE_INVALID');
  if (typeof clock !== 'function') throw new Error('INVALID_CLOCK');
  const cache = new Map();
  const errors = [];

  function gate() {
    if (mode === QUOTE_MODE.DEMO) return { allowed: true, synthetic: true };
    if (mode === QUOTE_MODE.LIVE) {
      return approved ? { allowed: true, synthetic: false } : { allowed: false, reason: 'APPROVAL_REQUIRED' };
    }
    return { allowed: false, reason: 'QUOTE_OFF' };
  }

  /** 마지막 정상 값 — 실패해도 지우지 않습니다. */
  function lastGood(symbol) {
    const entry = cache.get(symbol);
    if (!entry) return null;
    return { ...entry.quote, status: QUOTE_STATUS.STALE, staleSince: entry.quote.asOf };
  }

  async function getQuote(symbol) {
    const key = String(symbol ?? '').trim();
    if (!key) return { symbol: null, status: QUOTE_STATUS.ERROR, error: 'SYMBOL_REQUIRED', quote: null };
    const gateResult = gate();
    if (!gateResult.allowed) {
      return { symbol: key, status: QUOTE_STATUS.BLOCKED, error: gateResult.reason, quote: null, delayLabel: delayLabel(QUOTE_DELAY.UNKNOWN), source: null, asOf: null };
    }
    if (gateResult.synthetic) {
      const quote = demoQuote(key);
      cache.set(key, { quote, at: clock() });
      return { ...quote, status: QUOTE_STATUS.OK, delayLabel: delayLabel(quote.delay) };
    }
    try {
      const raw = typeof fetchQuote === 'function' ? await fetchQuote(key) : null;
      const quote = validateQuote(raw);
      cache.set(key, { quote, at: clock() });
      return { ...quote, status: QUOTE_STATUS.OK, delayLabel: delayLabel(quote.delay), synthetic: false };
    } catch (error) {
      const reason = typeof error?.message === 'string' ? error.message : 'QUOTE_FETCH_FAILED';
      errors.push({ symbol: key, reason, at: new Date(clock()).toISOString() });
      const cached = lastGood(key);
      if (cached) {
        return { ...cached, delayLabel: delayLabel(cached.delay), error: reason };
      }
      return { symbol: key, status: QUOTE_STATUS.ERROR, error: reason, quote: null, source: null, asOf: null, delayLabel: delayLabel(QUOTE_DELAY.UNKNOWN) };
    }
  }

  /** 캐시가 오래됐으면 stale 로 강등(값은 유지). */
  function freshnessOf(symbol, now = clock()) {
    const entry = cache.get(symbol);
    if (!entry) return QUOTE_STATUS.NOT_CONNECTED;
    const observed = Date.parse(entry.quote.asOf);
    if (!Number.isFinite(observed)) return QUOTE_STATUS.ERROR;
    return now - observed > staleAfterMs ? QUOTE_STATUS.STALE : QUOTE_STATUS.OK;
  }

  return Object.freeze({
    mode,
    approved,
    getQuote,
    freshnessOf,
    lastGood,
    errors: () => errors.map(error => ({ ...error })),
    describe: () => ({
      mode,
      approved,
      freeOnly: true,
      realtimeGuaranteed: false,
      note: '무료 시세는 실시간을 보장하지 않습니다. 값마다 지연 구분과 기준시각을 표시합니다.'
    })
  });
}

/** 시세 묶음 — 화면 상단 전광판/티커용. 실패한 종목도 상태와 함께 남깁니다. */
export async function quoteBoard(provider, symbols) {
  const unique = [...new Set((symbols ?? []).map(String).filter(Boolean))];
  const rows = [];
  for (const symbol of unique) {
    rows.push(await provider.getQuote(symbol));
  }
  return {
    requested: unique.length,
    ok: rows.filter(row => row.status === QUOTE_STATUS.OK).length,
    stale: rows.filter(row => row.status === QUOTE_STATUS.STALE).length,
    failed: rows.filter(row => row.status === QUOTE_STATUS.ERROR || row.status === QUOTE_STATUS.BLOCKED).length,
    rows,
    synthetic: rows.some(row => row.synthetic === true)
  };
}
