/**
 * INVESTMENT-CENTER v3.2 | 거래·보유 스키마와 검증 계산식
 *
 * 명세 v3.2 §5(거래 기록·수정·취소), §6(기존 데이터 오류 재계산), §9(저장·구분)을 코드로 고정합니다.
 *
 * 원칙
 *  - **거래(trade)가 원본**이고 보유(holding)는 활성 거래에서 계산합니다. 시트는 이전 원본일 뿐입니다.
 *  - 값이 없으면 `null`. 0 으로 채우지 않습니다(§6: 미확인 거래일·수수료 임의 생성 금지).
 *  - 모든 계산은 순수 함수이며 입력을 바꾸지 않습니다.
 *  - 실현손익과 평가손익은 **절대 더해서 '총수익'으로 표시하지 않습니다**(§9 수익관리센터는 실현만).
 */

export const SCHEMA_VERSION = 'STOCK-LAB-3.2';

export const TRADE_SIDE = Object.freeze({ BUY: 'buy', SELL: 'sell' });

export const TRADE_STATUS = Object.freeze({
  ACTIVE: 'active',
  CANCELED: 'canceled',
  SUPERSEDED: 'superseded'
});

export const TRADE_SOURCE = Object.freeze({
  MIGRATION: 'migration',
  NATURAL_INPUT: 'natural',
  MANUAL: 'manual'
});

/** 검증·이전에서 남기는 사유 코드. 화면 문구가 아니라 데이터입니다. */
export const ISSUE = Object.freeze({
  TICKER_MISSING: 'TICKER_MISSING',
  NAME_MISSING: 'NAME_MISSING',
  DATE_MISSING: 'DATE_MISSING',
  QUANTITY_MISSING: 'QUANTITY_MISSING',
  PRICE_MISSING: 'PRICE_MISSING',
  FEE_MISSING: 'FEE_MISSING',
  FEE_IN_PROCEEDS: 'FEE_IN_PROCEEDS',
  PNL_MISMATCH: 'PNL_MISMATCH',
  RATE_DENOMINATOR_FIXED: 'RATE_DENOMINATOR_FIXED',
  TOTAL_RANGE_FIXED: 'TOTAL_RANGE_FIXED',
  DUPLICATE_TRADE: 'DUPLICATE_TRADE',
  OVERSOLD: 'OVERSOLD',
  UNKNOWN_STOCK: 'UNKNOWN_STOCK',
  NEGATIVE_QUANTITY: 'NEGATIVE_QUANTITY'
});

/** 종목 코드는 6자리 숫자 문자열(앞자리 0 유지). 아니면 null. */
export function normalizeTicker(raw) {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim().replace(/^(KRX|KOSPI|KOSDAQ)\s*:/i, '');
  return /^\d{6}$/.test(text) ? text : null;
}

function numeric(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.replace(/[,\s₩원%]/g, ''));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function roundTo(value, digits = 0) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** 비율(0.1234) → 퍼센트(12.34). 값이 없으면 null. */
export function percent(ratio, digits = 2) {
  if (!Number.isFinite(ratio)) return null;
  return roundTo(ratio * 100, digits);
}

export function ratioOf(numerator, denominator, digits = 6) {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) return null;
  return roundTo(numerator / denominator, digits);
}

/* ------------------------------------------------------------------ *
 * 거래 ID — 같은 거래는 언제 다시 넣어도 같은 ID(중복 입력 방지)
 * ------------------------------------------------------------------ */

function fnv1a(text) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** 중복 판정 키 — 날짜·구분·코드·수량·가격이 같으면 같은 거래로 봅니다. */
export function tradeKey({ ticker, side, date, quantity, price }) {
  const code = normalizeTicker(ticker) ?? 'unknown';
  const day = typeof date === 'string' && date ? date : 'undated';
  const qty = Number.isFinite(quantity) ? Number(quantity) : 'qty?';
  const unit = Number.isFinite(price) ? Number(price) : 'price?';
  return `${code}|${side}|${day}|${qty}|${unit}`;
}

export function tradeId(parts) {
  return `t${fnv1a(tradeKey(parts)).toString(16).padStart(8, '0')}`;
}

/* ------------------------------------------------------------------ *
 * 거래 정규화
 * ------------------------------------------------------------------ */

/**
 * 입력 한 건을 거래 레코드로 만듭니다. 값이 모자라면 `issues` 에 남기고
 * 가능한 값만 채웁니다(억지로 만들지 않음).
 */
export function normalizeTrade(raw = {}, { now = null, source = TRADE_SOURCE.NATURAL_INPUT } = {}) {
  const issues = [];
  const side = raw.side === TRADE_SIDE.BUY || raw.side === TRADE_SIDE.SELL ? raw.side : null;
  if (side === null) throw new Error('TRADE_SIDE_REQUIRED');

  const ticker = normalizeTicker(raw.ticker);
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : null;
  const quantity = numeric(raw.quantity);
  const price = numeric(raw.price);
  const fee = numeric(raw.fee);
  const date = normalizeDate(raw.date);

  if (ticker === null) issues.push({ code: ISSUE.TICKER_MISSING });
  if (name === null) issues.push({ code: ISSUE.NAME_MISSING });
  if (!Number.isFinite(quantity) || quantity <= 0) issues.push({ code: ISSUE.QUANTITY_MISSING });
  if (!Number.isFinite(price) || price <= 0) issues.push({ code: ISSUE.PRICE_MISSING });
  if (date === null) issues.push({ code: ISSUE.DATE_MISSING });

  const gross = Number.isFinite(quantity) && Number.isFinite(price) ? quantity * price : null;
  const trade = {
    schema: SCHEMA_VERSION,
    id: tradeId({ ticker, side, date, quantity: Number.isFinite(quantity) ? quantity : null, price: Number.isFinite(price) ? price : null }),
    ticker,
    name,
    side,
    date,
    quantity: Number.isFinite(quantity) ? quantity : null,
    price: Number.isFinite(price) ? price : null,
    fee,
    gross,
    cost: side === TRADE_SIDE.BUY ? gross : null,
    proceeds: side === TRADE_SIDE.SELL ? gross : null,
    source,
    status: TRADE_STATUS.ACTIVE,
    recorded: raw.recorded ?? null,
    note: typeof raw.note === 'string' ? raw.note : null,
    createdAt: raw.createdAt ?? (now === null ? null : new Date(now).toISOString()),
    updatedAt: null
  };
  return { trade, issues };
}

/** 날짜 표기 → `YYYY-MM-DD`. 숫자 직렬값은 Google Sheets 기준(1899-12-30)으로 해석. */
export function normalizeDate(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Google Sheets 직렬값 → UTC 날짜. 소수부(시각)는 버립니다.
    const days = Math.floor(raw);
    if (days < 1 || days > 200000) return null;
    const base = Date.UTC(1899, 11, 30);
    const ms = base + days * 86400000;
    return new Date(ms).toISOString().slice(0, 10);
  }
  const text = String(raw).trim();
  let match = text.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/);
  if (match) {
    const [, year, month, day] = match;
    const padded = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return isValidDay(padded) ? padded : null;
  }
  match = text.match(/^(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일$/);
  if (match) {
    const [, year, month, day] = match;
    const padded = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return isValidDay(padded) ? padded : null;
  }
  return null;
}

function isValidDay(value) {
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/* ------------------------------------------------------------------ *
 * §6 — 기록값과 검증 계산식의 비교
 * ------------------------------------------------------------------ */

/**
 * 실현 거래 한 건의 검증 계산.
 *  - 매입금액 = 단가 × 수량
 *  - 매도금액 = 매도단가 × 수량 (기록된 순매도금액이 있으면 그것을 씁니다 — 시트 산식이 수수료를 미리 차감한 경우)
 *  - 실현손익 = 매도금액 − 매입금액 − 수수료   ← J23 의 오류가 여기서 잡힙니다
 *  - 수익률 = 실현손익 ÷ 매입금액            ← K30·K31 의 분모 오류가 여기서 잡힙니다
 */
export function computeRealized({ quantity, price, sellPrice, fee = null, netProceeds = null } = {}) {
  const qty = numeric(quantity);
  const buyPrice = numeric(price);
  const salePrice = numeric(sellPrice);
  const feeValue = numeric(fee);
  const recordedNet = numeric(netProceeds);
  const cost = Number.isFinite(qty) && Number.isFinite(buyPrice) ? qty * buyPrice : null;
  const grossProceeds = Number.isFinite(qty) && Number.isFinite(salePrice) ? qty * salePrice : null;
  const proceeds = Number.isFinite(recordedNet) ? recordedNet : grossProceeds;
  const feeKnown = Number.isFinite(feeValue);
  const pnl = cost !== null && proceeds !== null ? proceeds - cost - (feeKnown ? feeValue : 0) : null;
  return {
    quantity: Number.isFinite(qty) ? qty : null,
    cost,
    grossProceeds,
    proceeds,
    fee: feeKnown ? feeValue : null,
    feeKnown,
    pnl,
    returnRate: ratioOf(pnl, cost)
  };
}

/**
 * 시트에 적힌 값과 검증 계산값을 대조합니다. 원본 값은 보존하고 차이만 기록합니다.
 * @param {object} input
 * @param {number|null} input.recordedPnl        시트의 평가손익(J열)
 * @param {number|null} input.recordedReturn     시트의 수익률(K열, 비율)
 * @param {number|null} input.recordedProceeds   시트 평가금액(H열) — 매도금액
 * @param {object} input.computed                computeRealized(...) 결과
 */
export function compareRecorded({ recordedPnl = null, recordedReturn = null, recordedProceeds = null, computed }) {
  const flags = [];
  const detail = {};

  if (computed?.feeKnown === false) flags.push(ISSUE.FEE_MISSING);

  // 매도금액이 '단가×수량' 과 다르면 수수료가 금액 안에 섞여 있는지 확인합니다.
  if (Number.isFinite(recordedProceeds) && Number.isFinite(computed?.grossProceeds)) {
    const delta = roundTo(recordedProceeds - computed.grossProceeds, 4);
    if (delta !== 0) {
      detail.proceedsDelta = delta;
      flags.push(ISSUE.FEE_IN_PROCEEDS);
    }
  }

  if (Number.isFinite(recordedPnl) && Number.isFinite(computed?.pnl)) {
    const delta = roundTo(recordedPnl - computed.pnl, 4);
    if (Math.abs(delta) >= 0.5) {
      detail.pnlDelta = delta;
      flags.push(ISSUE.PNL_MISMATCH);
    }
  }

  if (Number.isFinite(recordedReturn) && Number.isFinite(computed?.returnRate)) {
    const delta = recordedReturn - computed.returnRate;
    if (Math.abs(delta) > 1e-6) {
      detail.returnDelta = roundTo(delta, 8);
      detail.returnDeltaPp = percent(delta, 2);
      flags.push(ISSUE.RATE_DENOMINATOR_FIXED);
    }
  }

  return {
    recorded: {
      pnl: Number.isFinite(recordedPnl) ? recordedPnl : null,
      returnRate: Number.isFinite(recordedReturn) ? recordedReturn : null,
      proceeds: Number.isFinite(recordedProceeds) ? recordedProceeds : null
    },
    verified: {
      pnl: computed?.pnl ?? null,
      returnRate: computed?.returnRate ?? null,
      proceeds: computed?.proceeds ?? null
    },
    flags,
    detail
  };
}

/* ------------------------------------------------------------------ *
 * 보유 계산 — 활성 거래에서 평균단가·수량을 다시 만듭니다
 * ------------------------------------------------------------------ */

function sortTrades(trades) {
  return [...trades].sort((a, b) => {
    const left = a.date ?? '9999-12-31';
    const right = b.date ?? '9999-12-31';
    if (left !== right) return left < right ? -1 : 1;
    const leftAt = a.createdAt ?? '';
    const rightAt = b.createdAt ?? '';
    if (leftAt !== rightAt) return leftAt < rightAt ? -1 : 1;
    return String(a.id).localeCompare(String(b.id));
  });
}

/**
 * 거래 장부 — 보유(이동평균) · 실현손익 · 합계를 한 번에 계산합니다.
 * @param {Array<object>} trades
 * @param {{includeFeeInCost?: boolean}} [options]
 */
export function buildLedger(trades = [], { includeFeeInCost = true, opening = [] } = {}) {
  const active = sortTrades((trades ?? []).filter(trade => (trade?.status ?? TRADE_STATUS.ACTIVE) === TRADE_STATUS.ACTIVE));
  const state = new Map();   // ticker -> { ticker, name, quantity, cost }
  const entries = [];
  const issues = [];

  // 이전받은 시작 보유(시트 스냅샷)를 초기 상태로 놓습니다.
  for (const position of opening ?? []) {
    const key = position.ticker ?? position.name ?? 'unknown';
    state.set(key, {
      ticker: position.ticker ?? null,
      name: position.name ?? null,
      quantity: Number.isFinite(position.quantity) ? position.quantity : 0,
      cost: Number.isFinite(position.cost) ? position.cost : 0
    });
  }

  for (const trade of active) {
    const ticker = trade.ticker ?? trade.name ?? 'unknown';
    const position = state.get(ticker) ?? { ticker: trade.ticker ?? null, name: trade.name ?? null, quantity: 0, cost: 0 };
    const qty = Number.isFinite(trade.quantity) ? trade.quantity : 0;
    const unit = Number.isFinite(trade.price) ? trade.price : 0;
    const fee = Number.isFinite(trade.fee) ? trade.fee : 0;

    if (trade.side === TRADE_SIDE.BUY) {
      position.quantity += qty;
      position.cost += qty * unit + (includeFeeInCost ? fee : 0);
      if (trade.name && !position.name) position.name = trade.name;
      state.set(ticker, position);
      entries.push({ ...trade, costPart: qty * unit + (includeFeeInCost ? fee : 0), realizedPnl: null, realizedReturn: null });
      continue;
    }

    if (trade.side === TRADE_SIDE.SELL) {
      const averageCost = position.quantity > 0 ? position.cost / position.quantity : null;
      const costPart = averageCost === null ? null : averageCost * qty;
      if (position.quantity < qty) {
        issues.push({ code: ISSUE.OVERSOLD, id: trade.id, ticker: position.ticker, held: position.quantity, sold: qty });
      }
      const realizedPnl = costPart === null ? null : qty * unit - fee - costPart;
      if (costPart !== null) {
        position.quantity -= qty;
        position.cost -= costPart;
        if (Math.abs(position.quantity) < 1e-9) { position.quantity = 0; position.cost = 0; }
      } else {
        position.quantity -= qty;
      }
      state.set(ticker, position);
      entries.push({
        ...trade,
        costPart,
        realizedPnl,
        realizedReturn: ratioOf(realizedPnl, costPart)
      });
      continue;
    }

    issues.push({ code: 'SIDE_INVALID', id: trade.id });
  }

  const positions = [...state.values()]
    .filter(position => position.quantity !== 0)
    .map(position => ({
      ticker: position.ticker,
      name: position.name,
      quantity: position.quantity,
      cost: roundTo(position.cost, 4),
      avgCost: position.quantity > 0 ? roundTo(position.cost / position.quantity, 4) : null
    }));

  const sells = entries.filter(entry => entry.side === TRADE_SIDE.SELL && entry.realizedPnl !== null);
  const realizedCost = sells.reduce((sum, entry) => sum + (entry.costPart ?? 0), 0);
  const realizedPnl = sells.reduce((sum, entry) => sum + entry.realizedPnl, 0);
  const proceeds = sells.reduce((sum, entry) => sum + (Number.isFinite(entry.gross) ? entry.gross : 0), 0);
  const fees = sells.reduce((sum, entry) => sum + (Number.isFinite(entry.fee) ? entry.fee : 0), 0);

  return {
    schema: SCHEMA_VERSION,
    entries,
    positions,
    realized: {
      count: sells.length,
      proceeds,
      cost: roundTo(realizedCost, 4),
      fees,
      pnl: roundTo(realizedPnl, 4),
      returnRate: ratioOf(realizedPnl, realizedCost)
    },
    issues
  };
}

/**
 * 평가손익 — 시세가 있으면 현재가 기준, 없으면 값은 null(시트 값으로 대체하지 않음).
 * @param {Array<object>} positions  buildLedger().positions
 * @param {Map<string, object>|object} quotes  ticker -> {price, asOf, source, delay}
 */
export function pricePositions(positions = [], quotes = null) {
  const lookup = quotes instanceof Map ? quotes : new Map(Object.entries(quotes ?? {}));
  const rows = positions.map(position => {
    const quote = lookup.get(position.ticker) ?? null;
    const price = quote && Number.isFinite(quote.price) ? quote.price : null;
    const value = price === null ? null : price * position.quantity;
    const pnl = value === null || !Number.isFinite(position.cost) ? null : value - position.cost;
    return {
      ticker: position.ticker,
      name: position.name,
      quantity: position.quantity,
      avgCost: position.avgCost,
      cost: position.cost,
      price,
      priceAsOf: quote?.asOf ?? null,
      priceSource: quote?.source ?? null,
      priceDelay: quote?.delay ?? null,
      value,
      pnl,
      returnRate: ratioOf(pnl, position.cost)
    };
  });

  const complete = rows.length > 0 && rows.every(row => Number.isFinite(row.value));
  const totals = {
    cost: rows.every(row => Number.isFinite(row.cost)) && rows.length > 0 ? roundTo(rows.reduce((sum, row) => sum + row.cost, 0), 4) : null,
    value: complete ? roundTo(rows.reduce((sum, row) => sum + row.value, 0), 4) : null,
    pnl: null,
    returnRate: null,
    quoted: rows.filter(row => row.price !== null).length,
    total: rows.length
  };
  if (totals.cost !== null && totals.value !== null) {
    totals.pnl = roundTo(totals.value - totals.cost, 4);
    totals.returnRate = ratioOf(totals.pnl, totals.cost);
  }
  return { rows, totals };
}

/**
 * 화면 상단 지표 — §3 ①.
 * 전체 투자자산 누적수익률은 투자원금·입출금 정보가 없으면 **계산하지 않고 null** 로 둡니다(§3).
 * 실현손익과 평가손익은 각각 따로 주고, 합산값(`investmentPnl`)에는 `kind` 를 붙여 구분합니다.
 */
export function buildSummary({ ledger, valuation }) {
  const realized = ledger?.realized ?? { pnl: null, returnRate: null };
  const totals = valuation?.totals ?? { cost: null, value: null, pnl: null, returnRate: null };
  const combined = Number.isFinite(realized.pnl) && Number.isFinite(totals.pnl) ? roundTo(realized.pnl + totals.pnl, 4) : null;
  return {
    schema: SCHEMA_VERSION,
    totalCost: totals.cost,
    totalValue: totals.value,
    evaluationPnl: totals.pnl,
    evaluationReturnRate: totals.returnRate,
    realizedPnl: realized.pnl,
    realizedReturnRate: realized.returnRate,
    investmentPnl: combined,
    investmentPnlNote: combined === null ? null : '실현손익 + 평가손익(참고용 합산, 수익관리센터에는 실현손익만 연동)',
    cumulativeReturnRate: null,
    cumulativeReturnReason: 'CAPITAL_FLOW_UNKNOWN',
    equity: {
      realizedPnl: realized.pnl,
      evaluationPnl: totals.pnl,
      combined
    }
  };
}

/** 거래 수정·취소 — 원본 레코드는 남기고 상태만 바꿉니다(이력 보존). */
export function applyTradeChange(trades = [], { tradeId: targetId, action, patch = null, now = null } = {}) {
  const index = (trades ?? []).findIndex(trade => trade?.id === targetId);
  if (index === -1) return { trades: [...(trades ?? [])], changed: null, issues: [{ code: 'TRADE_NOT_FOUND', id: targetId }] };
  const before = trades[index];
  if (before.status !== TRADE_STATUS.ACTIVE) {
    return { trades: [...trades], changed: null, issues: [{ code: 'TRADE_NOT_ACTIVE', id: targetId, status: before.status }] };
  }
  const stamp = now === null ? before.updatedAt : new Date(now).toISOString();

  if (action === 'cancel') {
    const canceled = { ...before, status: TRADE_STATUS.CANCELED, updatedAt: stamp };
    const next = [...trades];
    next[index] = canceled;
    return { trades: next, changed: canceled, issues: [] };
  }

  if (action === 'update') {
    const merged = {
      ...before,
      quantity: Number.isFinite(patch?.quantity) ? patch.quantity : before.quantity,
      price: Number.isFinite(patch?.price) ? patch.price : before.price,
      fee: Number.isFinite(patch?.fee) ? patch.fee : before.fee,
      date: patch?.date !== undefined ? normalizeDate(patch.date) : before.date,
      note: patch?.note !== undefined ? patch.note : before.note,
      updatedAt: stamp,
      status: TRADE_STATUS.ACTIVE
    };
    merged.gross = Number.isFinite(merged.quantity) && Number.isFinite(merged.price) ? merged.quantity * merged.price : null;
    merged.cost = merged.side === TRADE_SIDE.BUY ? merged.gross : null;
    merged.proceeds = merged.side === TRADE_SIDE.SELL ? merged.gross : null;
    merged.id = tradeId(merged);
    merged.supersedes = before.id;
    const superseded = { ...before, status: TRADE_STATUS.SUPERSEDED, updatedAt: stamp };
    const next = [...trades];
    next[index] = superseded;
    next.push(merged);
    return { trades: next, changed: merged, issues: [] };
  }

  return { trades: [...trades], changed: null, issues: [{ code: 'ACTION_INVALID', action }] };
}
