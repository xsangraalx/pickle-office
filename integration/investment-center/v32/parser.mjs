/**
 * INVESTMENT-CENTER v3.2 | 자연어 통합 입력 파서 (§5)
 *
 * 목표: "테스트전자 27만원에 5주 매수했어" 같은 **이미 실행한 거래의 기록**을 일반 코드로 해석합니다.
 *  - 단순 입력·계산은 AI 없이 처리합니다(§5). 투자 분석이 필요한 질문만 `query` 로 넘깁니다.
 *  - 명확하면 바로 반영하고, **필수 정보가 빠졌거나 불명확할 때만** 질문을 만듭니다.
 *  - 매매 주문이 아닙니다. 증권사 주문·자동매매와 연결되지 않습니다.
 */

import {
  ISSUE,
  TRADE_SIDE,
  TRADE_STATUS,
  applyTradeChange,
  buildLedger,
  normalizeTrade
} from './trades.mjs';

export const INTENT = Object.freeze({
  BUY: 'trade_buy',
  SELL: 'trade_sell',
  ADJUST: 'adjust',
  CANCEL: 'cancel',
  WATCH_ADD: 'watch_add',
  WATCH_REMOVE: 'watch_remove',
  QUERY: 'query',
  UNKNOWN: 'unknown'
});

export const QUERY = Object.freeze({
  DISCLOSURES: 'disclosures',
  NEWS: 'news',
  SWING_CANDIDATES: 'swing_candidates',
  HOLDINGS_DIGEST: 'holdings_digest',
  ANALYSIS: 'analysis'
});

const UNIT = Object.freeze({ 억: 100000000, 만: 10000, 천: 1000 });
const TIME_WORDS = ['오늘', '어제', '아까', '방금', '지금', '조금', '좀', '나', '내가', '제가', '그', '이'];
const STOP_TOKENS = new Set([
  '해', '줘', '줘요', '주세요', '할게', '할래', '하자', '해줘', '부탁해', '기록', '입력', '추가', '삭제',
  '등록', '으로', '로', '에', '에서', '을', '를', '은', '는', '이', '가', '도', '만', '좀', '거래', '내', '제'
]);
const PARTICLE_TAIL = /(에서|으로|로|에|는|은|이|가|를|을|도|만|했어|했음|임|요)$/;

function parseRegionAmount(region) {
  // 한글 단위는 오른쪽 단위가 더해지는 곱으로 읽습니다: 2천만 = 2 × 1,000 × 10,000.
  const tokens = [];
  for (const match of String(region).matchAll(/(\d[\d,]*(?:\.\d+)?)|(억|만|천)/g)) {
    if (match[1] !== undefined) {
      const value = Number(String(match[1]).replace(/,/g, ''));
      if (Number.isFinite(value)) tokens.push({ kind: 'number', value });
    } else if (match[2]) {
      tokens.push({ kind: 'unit', value: UNIT[match[2]] });
    }
  }
  let total = 0;
  let pending = null;
  let matched = false;
  for (const token of tokens) {
    if (token.kind === 'number') {
      if (pending !== null) total += pending;
      pending = token.value;
      matched = true;
    } else {
      pending = (pending === null ? 1 : pending) * token.value;
      matched = true;
    }
  }
  if (pending !== null) total += pending;
  return matched ? Math.round(total) : null;
}

/** 금액 표기를 찾아 위치까지 돌려줍니다(종목명을 잘라내는 데도 씁니다). */
export function findPriceSpan(raw) {
  if (typeof raw !== 'string') return null;
  const source = raw.replace(/\s+(원|₩)/g, '$1');
  const wonIndex = source.search(/원|₩/);
  if (wonIndex > 0) {
    const tail = source.slice(0, wonIndex).match(/[\d,.억만천]*$/);
    const start = wonIndex - (tail ? tail[0].length : 0);
    const value = parseRegionAmount(tail ? tail[0] : '');
    if (value !== null) return { value, start, end: wonIndex + 1 };
  }
  const omitted = source.match(/(?:\d[\d,]*(?:\.\d+)?\s*(?:억|만|천)\s*)+/);
  if (omitted) {
    const value = parseRegionAmount(omitted[0]);
    if (value !== null) return { value, start: omitted.index ?? 0, end: (omitted.index ?? 0) + omitted[0].length };
  }
  return null;
}

/** 문장에서 '얼마'를 찾습니다. 없으면 null. */
export function parsePrice(text) {
  return findPriceSpan(text)?.value ?? null;
}

/** 문장에서 수량(주)을 찾습니다. */
export function parseQuantity(text) {
  if (typeof text !== 'string') return null;
  const match = text.match(/(\d[\d,]*(?:\.\d+)?)\s*주/);
  if (!match) return null;
  const value = Number(String(match[1]).replace(/,/g, ''));
  return Number.isFinite(value) ? value : null;
}

function normalizeText(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

function detectSide(text) {
  if (/매도|매각|팔았|팔아|팔|sell/i.test(text)) return TRADE_SIDE.SELL;
  if (/매수|매입|샀|사들|buy/i.test(text)) return TRADE_SIDE.BUY;
  return null;
}

function knownNames({ holdings = [], watchlist = [], closedTrades = [] } = {}) {
  const map = new Map();
  const add = item => {
    const name = String(item?.name ?? '').trim();
    if (!name) return;
    if (!map.has(name)) map.set(name, { name, ticker: item.ticker ?? null });
  };
  holdings.forEach(add);
  watchlist.forEach(add);
  closedTrades.forEach(add);
  return [...map.values()].sort((a, b) => b.name.length - a.name.length);
}

function matchKnownName(text, names) {
  const compact = text.replace(/\s+/g, '');
  for (const entry of names) {
    if (compact.includes(entry.name.replace(/\s+/g, ''))) return entry;
  }
  return null;
}

function stripName(raw) {
  let text = normalizeText(raw);
  for (const word of TIME_WORDS) {
    text = text.replace(new RegExp(`(^|\\s)${word}(\\s|$)`, 'g'), ' ');
  }
  text = text.replace(/(에|에서|로|으로|를|을|는|은|이|가|도|만)\s*$/g, '').trim();
  const tokens = text
    .split(' ')
    .map(token => token.replace(/[.。!?,]+$/g, '').replace(/(에|에서|로|으로|를|을|는|은|이|가|도|만)\s*$/g, '').trim())
    .filter(token => token.length > 0 && !STOP_TOKENS.has(token));
  if (tokens.length === 0) return null;
  let candidate = tokens[tokens.length - 1];
  while (PARTICLE_TAIL.test(candidate) && candidate.length > 2) {
    candidate = candidate.replace(PARTICLE_TAIL, '');
  }
  return candidate || null;
}

/** 문장 어디에도 없는 종목명을 뽑아 냅니다(금액·수량 구간을 잘라내고 앞쪽 명사). */
function extractName(text, names) {
  const matched = matchKnownName(text, names);
  if (matched) return matched.name;
  const span = findPriceSpan(text);
  const head = span && span.start > 0 ? text.slice(0, span.start) : text;
  const cleaned = head
    .replace(/(관심\s*종목|관심주|보유\s*종목)/g, ' ')
    .replace(/(매수|매도|매입|매각|샀|팔았|팔아|수정|취소|추가|삭제|빼|넣어|등록|기록)/g, ' ');
  return stripName(cleaned);
}

function todayOf(now, timezoneOffsetHours = 9) {
  const stamp = now === undefined || now === null ? Date.now() : now;
  const shifted = new Date(stamp + timezoneOffsetHours * 3600000);
  return shifted.toISOString().slice(0, 10);
}

function parseExplicitDate(text) {
  const match = text.match(/(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?/);
  if (match) {
    const [, year, month, day] = match;
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  return null;
}

function lastActiveTrade(trades, side = null) {
  const active = (trades ?? []).filter(trade => (trade?.status ?? TRADE_STATUS.ACTIVE) === TRADE_STATUS.ACTIVE);
  const filtered = side ? active.filter(trade => trade.side === side) : active;
  if (filtered.length === 0) return null;
  return [...filtered].sort((a, b) => {
    const left = `${a.date ?? ''}${a.createdAt ?? ''}`;
    const right = `${b.date ?? ''}${b.createdAt ?? ''}`;
    if (left !== right) return left < right ? 1 : -1;
    return String(b.id).localeCompare(String(a.id));
  })[0];
}

/**
 * 문장 하나를 해석합니다.
 * @param {string} raw
 * @param {object} [context]
 * @param {Array} [context.holdings]   현재 보유(종목명·코드)
 * @param {Array} [context.watchlist]
 * @param {Array} [context.trades]     진행 거래(수정·취소 대상 찾기)
 * @param {Array} [context.closedTrades]
 * @param {number|string} [context.now]
 * @param {string} [context.today]     YYYY-MM-DD (없으면 now 기준 KST)
 */
export function parseInstruction(raw, context = {}) {
  const text = normalizeText(raw);
  if (text === '') {
    return { raw: text, intent: INTENT.UNKNOWN, actions: [], missing: ['text'], question: '어떤 기록을 남길까요?', query: null, confidence: 0 };
  }

  const names = knownNames(context);
  const side = detectSide(text);
  const quantity = parseQuantity(text);
  const price = parsePrice(text);
  const today = context.today ?? todayOf(context.now);
  const explicitDate = parseExplicitDate(text);

  const wantsAdjust = /수정|고쳐|바꿔|정정/.test(text);
  const wantsCancel = /취소|무효|지워|삭제해/.test(text) && !/관심/.test(text);
  const wantsWatch = /관심\s*종목|관심주/.test(text);
  const watchRemove = /(빼|삭제|제거|해제|지워)/.test(text);

  // 1) 관심 종목
  if (wantsWatch) {
    const name = extractName(text, names);
    const entry = names.find(item => item.name === name) ?? null;
    return {
      raw: text,
      intent: watchRemove ? INTENT.WATCH_REMOVE : INTENT.WATCH_ADD,
      actions: [{ type: watchRemove ? INTENT.WATCH_REMOVE : INTENT.WATCH_ADD, name, ticker: entry?.ticker ?? null }],
      missing: name ? [] : ['name'],
      question: name ? null : '관심 종목에 넣을 종목명을 알려 주세요.',
      query: null,
      confidence: name ? 0.9 : 0.4
    };
  }

  // 2) 수정
  if (wantsAdjust) {
    const targetSide = side ?? null;
    const target = lastActiveTrade(context.trades, targetSide);
    const missing = [];
    if (!target) missing.push('target');
    if (!Number.isFinite(quantity)) missing.push('quantity');
    return {
      raw: text,
      intent: INTENT.ADJUST,
      actions: [{
        type: INTENT.ADJUST,
        targetId: target?.id ?? null,
        targetSide,
        quantity: Number.isFinite(quantity) ? quantity : null,
        price: Number.isFinite(price) ? price : null
      }],
      missing,
      question: missing.includes('target')
        ? '수정할 거래를 찾지 못했어요. 어떤 거래인지 알려 주세요.'
        : missing.includes('quantity') ? '수정할 수량을 알려 주세요(예: 15주).' : null,
      query: null,
      confidence: missing.length ? 0.5 : 0.85
    };
  }

  // 3) 취소
  if (wantsCancel) {
    const target = lastActiveTrade(context.trades, side);
    return {
      raw: text,
      intent: INTENT.CANCEL,
      actions: [{ type: INTENT.CANCEL, targetId: target?.id ?? null }],
      missing: target ? [] : ['target'],
      question: target ? null : '취소할 거래를 찾지 못했어요.',
      query: null,
      confidence: target ? 0.9 : 0.4
    };
  }

  // 4) 매매 기록
  if (side && (Number.isFinite(quantity) || Number.isFinite(price) || /기록|입력|추가/.test(text))) {
    const name = extractName(text, names);
    const known = names.find(item => item.name === name) ?? null;
    const missing = [];
    if (!Number.isFinite(quantity)) missing.push('quantity');
    if (!Number.isFinite(price)) missing.push('price');
    if (!name) missing.push('name');
    const needsTicker = !known && Boolean(name);
    if (needsTicker) missing.push('ticker');
    const question = missing.includes('quantity')
      ? '몇 주였나요?'
      : missing.includes('price')
        ? '체결 단가(1주당)를 알려 주세요.'
        : missing.includes('name')
          ? '어떤 종목인가요?'
          : missing.includes('ticker')
            ? `${name}의 6자리 종목 코드를 알려 주세요.`
            : null;
    return {
      raw: text,
      intent: side === TRADE_SIDE.BUY ? INTENT.BUY : INTENT.SELL,
      actions: [{
        type: side === TRADE_SIDE.BUY ? INTENT.BUY : INTENT.SELL,
        side,
        name,
        ticker: known?.ticker ?? null,
        quantity: Number.isFinite(quantity) ? quantity : null,
        price: Number.isFinite(price) ? price : null,
        date: explicitDate ?? (/어제/.test(text) ? shiftDay(today, -1) : today),
        dateAssumed: explicitDate === null
      }],
      missing,
      question,
      query: null,
      confidence: missing.length ? 0.55 : 0.95
    };
  }

  // 5) 질문 — AI 호출은 이 경우에만
  if (/[?？]$/.test(text) || /공시|뉴스|알려|찾아|후보|어때|어떻|있어|요약/.test(text)) {
    let type = QUERY.ANALYSIS;
    if (/단타|후보|관찰\s*종목/.test(text)) type = QUERY.SWING_CANDIDATES;
    else if (/공시/.test(text)) type = QUERY.DISCLOSURES;
    else if (/뉴스|기사/.test(text)) type = QUERY.NEWS;
    else if (/내\s*종목|보유\s*종목|수익률|손익/.test(text)) type = QUERY.HOLDINGS_DIGEST;
    return {
      raw: text,
      intent: INTENT.QUERY,
      actions: [{ type: INTENT.QUERY, query: type }],
      missing: [],
      question: null,
      query: { type, requiresAi: type !== QUERY.HOLDINGS_DIGEST, holdings: context.holdings?.map(item => item.ticker ?? item.name) ?? [] },
      confidence: 0.8
    };
  }

  return {
    raw: text,
    intent: INTENT.UNKNOWN,
    actions: [],
    missing: [],
    question: null,
    query: null,
    confidence: 0.1
  };
}

function shiftDay(day, delta) {
  const stamp = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(stamp)) return day;
  return new Date(stamp + delta * 86400000).toISOString().slice(0, 10);
}

/**
 * 파서 결과 → 거래 초안. 질문이 남아 있으면 초안을 만들지 않습니다.
 */
export function toTradeDraft(parsed, { now = null } = {}) {
  const action = parsed?.actions?.[0];
  if (!action || (parsed.intent !== INTENT.BUY && parsed.intent !== INTENT.SELL)) {
    return { draft: null, issues: [{ code: 'NOT_A_TRADE' }] };
  }
  if ((parsed.missing ?? []).length > 0) {
    return { draft: null, issues: parsed.missing.map(code => ({ code: String(code).toUpperCase() })) };
  }
  const { trade, issues } = normalizeTrade({
    ticker: action.ticker,
    name: action.name,
    side: action.side,
    date: action.date,
    quantity: action.quantity,
    price: action.price,
    fee: action.fee ?? null
  }, { now });
  return { draft: trade, issues };
}

/**
 * 해석 결과를 상태에 적용합니다. 상태는 불변이며 새 객체를 돌려줍니다.
 * @param {{holdings?:Array, trades?:Array, closedTrades?:Array, watchlist?:Array}} state
 * @param {object} parsed
 */
export function applyInstruction(state = {}, parsed, { now = null } = {}) {
  const next = {
    opening: [...(state.opening ?? [])],
    holdings: [...(state.holdings ?? [])],
    trades: [...(state.trades ?? [])],
    closedTrades: [...(state.closedTrades ?? [])],
    watchlist: [...(state.watchlist ?? [])]
  };
  const questions = [];
  const events = [];

  if (parsed.question) questions.push({ code: parsed.intent, question: parsed.question, missing: parsed.missing });

  const action = parsed.actions?.[0];
  if (!action) return { state: next, events, questions };

  if (parsed.intent === INTENT.BUY || parsed.intent === INTENT.SELL) {
    const { draft, issues } = toTradeDraft(parsed, { now });
    if (!draft) return { state: next, events, questions, issues };

    const duplicate = next.trades.find(trade => trade.id === draft.id && trade.status === TRADE_STATUS.ACTIVE);
    if (duplicate) {
      questions.push({ code: ISSUE.DUPLICATE_TRADE, question: '같은 거래가 이미 기록되어 있어 건너뛰었어요.', tradeId: draft.id });
      return { state: next, events, questions };
    }

    const ledgerBefore = buildLedger(next.trades, { opening: next.opening });
    const position = ledgerBefore.positions.find(item => item.ticker === draft.ticker) ?? null;

    if (draft.side === TRADE_SIDE.SELL && (!position || position.quantity < draft.quantity)) {
      questions.push({
        code: ISSUE.OVERSOLD,
        question: `${draft.name ?? '이 종목'} 보유 수량(${position?.quantity ?? 0}주)보다 많이 매도할 수 없어요. 수량을 확인해 주세요.`,
        held: position?.quantity ?? 0,
        requested: draft.quantity
      });
      return { state: next, events, questions };
    }

    next.trades.push(draft);
    events.push({ type: 'trade_added', trade: draft, assumedDate: action.dateAssumed === true });
    return { state: next, events, questions };
  }

  if (parsed.intent === INTENT.ADJUST || parsed.intent === INTENT.CANCEL) {
    if (!action.targetId) return { state: next, events, questions };
    const patch = parsed.intent === INTENT.ADJUST
      ? { quantity: action.quantity ?? undefined, price: action.price ?? undefined }
      : null;
    const result = applyTradeChange(next.trades, {
      tradeId: action.targetId,
      action: parsed.intent === INTENT.ADJUST ? 'update' : 'cancel',
      patch,
      now
    });
    next.trades = result.trades;
    if (result.changed) events.push({ type: parsed.intent === INTENT.ADJUST ? 'trade_updated' : 'trade_canceled', trade: result.changed });
    return { state: next, events, questions, issues: result.issues };
  }

  if (parsed.intent === INTENT.WATCH_ADD) {
    const exists = next.watchlist.some(item => (action.ticker && item.ticker === action.ticker) || item.name === action.name);
    if (!exists) next.watchlist.push({ name: action.name, ticker: action.ticker, addedAt: now === null ? null : new Date(now).toISOString() });
    events.push({ type: exists ? 'watch_exists' : 'watch_added', item: { name: action.name, ticker: action.ticker } });
    return { state: next, events, questions };
  }

  if (parsed.intent === INTENT.WATCH_REMOVE) {
    next.watchlist = next.watchlist.filter(item => !((action.ticker && item.ticker === action.ticker) || item.name === action.name));
    events.push({ type: 'watch_removed', item: { name: action.name, ticker: action.ticker } });
    return { state: next, events, questions };
  }

  return { state: next, events, questions };
}
