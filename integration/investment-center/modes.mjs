/**
 * INVESTMENT-CENTER v3.2 | 단타 후보 두 버전 (§3②)
 *
 * 화면의 `[당일 단타 | 1주 스윙]` 토글 뒤에 있는 판정기입니다.
 *  - `day`   당일 단타 : 거래대금 급증 + 시가 지지/돌파 + 당일 뉴스, 목표 +2~4% / 손절 -1.5~2%
 *  - `swing` 1주 스윙 : 5일·20일선 눌림목 + 거래량 1.5배↑ + DART·실적 재료, 목표 +5~10% / 손절 -3~5%
 *
 * 원칙(명세 §3·§9)
 *  - 값이 없으면 후보로 올리지 않습니다. 빠진 항목은 `missing` 으로 이유를 남깁니다(추정 금지).
 *  - 안전장치: 관리종목 · 유상증자 · 적자 공시 종목은 두 버전 모두에서 자동 제외합니다(DART 필터).
 *  - 이 모듈은 시세를 조회하지도, 주문을 보내지도 않습니다. 판정만 합니다.
 *  - 기준선(목표/손절)은 **화면 표시용 참고 범위**이며, 가격이 있을 때만 그 가격에서 계산합니다.
 */

import { DEFAULT_CRITERIA, STAGE } from './v32/screener.mjs';

export const MODE = Object.freeze({ DAY: 'day', SWING: 'swing' });

/** 화면 토글·기준선 문구의 단일 출처. */
export const MODE_META = Object.freeze({
  [MODE.DAY]: Object.freeze({
    id: MODE.DAY,
    label: '당일 단타',
    focus: '거래대금 급증 · 시가 지지/돌파 · 당일 뉴스',
    bands: Object.freeze({ target: '+2~4%', stop: '-1.5~2%' }),
    targetRange: Object.freeze([0.02, 0.04]),
    stopRange: Object.freeze([0.015, 0.02])
  }),
  [MODE.SWING]: Object.freeze({
    id: MODE.SWING,
    label: '1주 스윙',
    focus: '5일·20일선 눌림목 · 거래량 1.5배↑ · DART/실적 재료',
    bands: Object.freeze({ target: '+5~10%', stop: '-3~5%' }),
    targetRange: Object.freeze([0.05, 0.10]),
    stopRange: Object.freeze([0.03, 0.05])
  })
});

/** DART 안전장치 — 사유 코드가 아니라 화면 문구가 아니라 판정 근거입니다. */
export const SAFETY = Object.freeze({
  ADMIN_ISSUE: 'adminIssue',
  RIGHTS_OFFERING: 'rightsOffering',
  DEFICIT_DISCLOSURE: 'deficitDisclosure'
});

export const SAFETY_LABELS = Object.freeze({
  [SAFETY.ADMIN_ISSUE]: '관리종목',
  [SAFETY.RIGHTS_OFFERING]: '유상증자',
  [SAFETY.DEFICIT_DISCLOSURE]: '적자 공시'
});

/** 주문 기능이 없다는 안내 — 모든 결과에 함께 실어 화면이 빠뜨릴 수 없게 합니다. */
export const ORDER_NOTICE = '주문 기능이 없습니다 — 기록·판정만 하고 증권사로 주문을 보내지 않습니다.';

export const DAY_CRITERIA = Object.freeze({
  minMarketCap: 300000000000,        // 3,000억
  minTradeValueToday: 30000000000,   // 300억
  surgeRatio: 3,                     // 오늘 거래대금 ≥ 20일 평균 × 3
  requireOpeningSupport: true,       // 시가 지지 또는 돌파
  requireTodayNews: true,
  maxCandidates: 5
});

export const SWING_CRITERIA = Object.freeze({
  ...DEFAULT_CRITERIA,
  minVolumeRatio: 1.5,               // 거래량 1.5배↑
  pullbackBandRate: 0.05,            // 20일선 위 0~+5% 눌림목 구간
  requireMaterial: true,              // DART·실적 재료
  maxCandidates: 5
});

function numeric(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.replace(/[,\s₩원%]/g, ''));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function round(value, digits = 0) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function formatPercent(value, digits = 1) {
  if (!Number.isFinite(value)) return null;
  return `${value > 0 ? '+' : ''}${round(value, digits)}%`;
}

/**
 * 안전장치 판정 — DART 플래그가 true 인 종목은 이유와 함께 제외합니다.
 * @param {object} item
 * @returns {{excluded:boolean, reasons:string[]}}
 */
export function safetyVerdict(item) {
  const reasons = [];
  for (const [key, label] of Object.entries(SAFETY_LABELS)) {
    if (item?.[key] === true) reasons.push(label);
  }
  return { excluded: reasons.length > 0, reasons };
}

/**
 * 참고 기준선 — 확인된 현재가가 있을 때만 계산합니다(가격을 만들지 않음).
 * @param {object} item
 * @param {string} mode
 */
export function referenceBand(item, mode) {
  const meta = MODE_META[mode] ?? MODE_META[MODE.SWING];
  const price = numeric(item?.price);
  if (price === null || price <= 0) return null;
  const [targetLow, targetHigh] = meta.targetRange;
  const [stopLow, stopHigh] = meta.stopRange;
  return {
    basisPrice: price,
    target: [round(price * (1 + targetLow), 1), round(price * (1 + targetHigh), 1)],
    stop: [round(price * (1 - stopHigh), 1), round(price * (1 - stopLow), 1)],
    targetText: `${formatPercent(targetLow * 100)}~${formatPercent(targetHigh * 100)}`,
    stopText: `${formatPercent(-stopHigh * 100)}~${formatPercent(-stopLow * 100)}`,
    derived: true,
    note: '현재가에서 계산한 참고 범위입니다. 매매 신호가 아닙니다.'
  };
}

/* ------------------------------------------------------------------ *
 * 당일 단타
 * ------------------------------------------------------------------ */

function evaluateDay(item, criteria) {
  const missing = [];
  const reasons = [];
  const marketCap = numeric(item?.marketCap);
  const tradeValueToday = numeric(item?.tradeValueToday);
  const avgTradeValue20d = numeric(item?.avgTradeValue20d);
  const openingPrice = numeric(item?.open);
  const price = numeric(item?.price);
  const prevClose = numeric(item?.prevClose);

  if (marketCap === null) missing.push('marketCap');
  if (tradeValueToday === null) missing.push('tradeValueToday');
  if (avgTradeValue20d === null) missing.push('avgTradeValue20d');
  if (openingPrice === null) missing.push('open');
  if (price === null) missing.push('price');
  if (typeof item?.todayNews !== 'boolean') missing.push('todayNews');

  if (marketCap !== null && marketCap < criteria.minMarketCap) reasons.push('시가총액 기준 미달');
  if (tradeValueToday !== null && tradeValueToday < criteria.minTradeValueToday) reasons.push('당일 거래대금 기준 미달');
  if (tradeValueToday !== null && avgTradeValue20d !== null && avgTradeValue20d > 0) {
    const ratio = tradeValueToday / avgTradeValue20d;
    if (ratio < criteria.surgeRatio) reasons.push(`거래대금 급증 미달(×${round(ratio, 1)})`);
  }

  let openingSupport = null;
  if (openingPrice !== null && price !== null) {
    if (price < openingPrice) {
      reasons.push('시가 이탈');
    } else if (prevClose === null || openingPrice >= prevClose) {
      openingSupport = '시가 지지';
    } else if (price >= prevClose) {
      openingSupport = '시가 돌파';
    } else {
      reasons.push('시가 지지·돌파 아님');
    }
  }

  if (criteria.requireTodayNews && item?.todayNews === false) reasons.push('당일 뉴스 없음');

  const eligible = missing.length === 0 && reasons.length === 0;
  return {
    ticker: item?.ticker ?? null,
    name: item?.name ?? null,
    eligible,
    reasons,
    missing: [...new Set(missing)],
    openingSupport,
    metrics: {
      marketCap,
      tradeValueToday,
      avgTradeValue20d,
      surgeRatio: tradeValueToday !== null && avgTradeValue20d ? round(tradeValueToday / avgTradeValue20d, 2) : null,
      price,
      open: openingPrice,
      prevClose,
      todayNews: typeof item?.todayNews === 'boolean' ? item.todayNews : null
    }
  };
}

/* ------------------------------------------------------------------ *
 * 1주 스윙
 * ------------------------------------------------------------------ */

function evaluateSwing(item, criteria) {
  const missing = [];
  const reasons = [];
  const marketCap = numeric(item?.marketCap);
  const avgTradeValue20d = numeric(item?.avgTradeValue20d);
  const volumeRatio = numeric(item?.volumeRatio);
  const ma5 = numeric(item?.ma5);
  const ma20 = numeric(item?.ma20);
  const price = numeric(item?.price);
  const atrRate = numeric(item?.atrRate);
  const profits = Array.isArray(item?.profits) ? item.profits.map(numeric) : null;

  if (marketCap === null) missing.push('marketCap');
  if (avgTradeValue20d === null) missing.push('avgTradeValue20d');
  if (volumeRatio === null) missing.push('volumeRatio');
  if (ma5 === null) missing.push('ma5');
  if (ma20 === null) missing.push('ma20');
  if (price === null) missing.push('price');
  if (atrRate === null) missing.push('atrRate');
  if (!profits || profits.length < criteria.minProfitYears || profits.some(value => value === null)) missing.push('profits');
  if (typeof item?.dartMaterial !== 'boolean') missing.push('dartMaterial');

  if (marketCap !== null && marketCap < criteria.minMarketCap) reasons.push('시가총액 기준 미달');
  if (avgTradeValue20d !== null && avgTradeValue20d < criteria.minAvgTradeValue20d) reasons.push('20일 평균 거래대금 미달');
  if (profits && profits.length >= criteria.minProfitYears && profits.every(value => value !== null) && profits.some(value => value < 0)) {
    reasons.push('최근 3년 연속 흑자 아님');
  }
  if (atrRate !== null) {
    const [low, high] = criteria.atrRateRange;
    if (atrRate < low) reasons.push('변동성(ATR) 낮음');
    if (atrRate > high) reasons.push('변동성(ATR) 높음');
  }
  if (volumeRatio !== null && volumeRatio < criteria.minVolumeRatio) reasons.push('거래량 1.5배 미달');
  if (criteria.requireMaterial && item?.dartMaterial === false) reasons.push('DART·실적 재료 없음');

  let pullback = null;
  if (price !== null && ma20 !== null && ma20 > 0) {
    const distance = (price - ma20) / ma20;
    if (distance < 0) {
      reasons.push('20일선 아래(눌림목 아님)');
    } else if (distance > criteria.pullbackBandRate) {
      reasons.push(`20일선에서 ${round(distance * 100, 1)}% 이탈(눌림목 아님)`);
    } else {
      pullback = {
        distanceFromMa20: round(distance, 4),
        aboveMa5: ma5 === null ? null : price >= ma5
      };
    }
  }

  const eligible = missing.length === 0 && reasons.length === 0;
  return {
    ticker: item?.ticker ?? null,
    name: item?.name ?? null,
    eligible,
    reasons,
    missing: [...new Set(missing)],
    pullback,
    metrics: {
      marketCap,
      avgTradeValue20d,
      volumeRatio,
      ma5,
      ma20,
      price,
      atrRate,
      profits,
      dartMaterial: typeof item?.dartMaterial === 'boolean' ? item.dartMaterial : null
    }
  };
}

/* ------------------------------------------------------------------ *
 * 공통 진입점
 * ------------------------------------------------------------------ */

function selectionReason(mode, metrics) {
  const parts = [];
  if (mode === MODE.DAY) {
    if (metrics.surgeRatio !== null) parts.push(`거래대금 ×${metrics.surgeRatio}`);
    if (metrics.tradeValueToday !== null) parts.push(`당일 ${Math.round(metrics.tradeValueToday / 100000000)}억`);
    if (metrics.marketCap !== null) parts.push(`시총 ${Math.round(metrics.marketCap / 100000000)}억`);
  } else {
    if (metrics.volumeRatio !== null) parts.push(`거래량 ×${round(metrics.volumeRatio, 1)}`);
    if (metrics.avgTradeValue20d !== null) parts.push(`20일 평균 ${Math.round(metrics.avgTradeValue20d / 100000000)}억`);
    if (metrics.atrRate !== null) parts.push(`ATR ${round(metrics.atrRate * 100, 1)}%`);
  }
  return parts.join(' · ') || null;
}

/**
 * 두 버전 판정.
 * @param {Array<object>} items  판정 입력(워커가 수집한 값). 필드가 없으면 후보로 올리지 않습니다.
 * @param {{mode?:string, criteria?:object, limit?:number}} [options]
 */
export function screenByMode(items = [], { mode = MODE.DAY, criteria = {}, limit = null } = {}) {
  const selected = MODE_META[mode] ? mode : MODE.DAY;
  const rules = selected === MODE.DAY
    ? { ...DAY_CRITERIA, ...criteria }
    : { ...SWING_CRITERIA, ...criteria };
  const maxCandidates = Number.isFinite(limit) ? limit : rules.maxCandidates;

  const evaluated = [];
  const excluded = [];
  for (const item of Array.isArray(items) ? items : []) {
    const verdict = safetyVerdict(item);
    if (verdict.excluded) {
      excluded.push({ ticker: item?.ticker ?? null, name: item?.name ?? null, reasons: verdict.reasons });
      continue;
    }
    evaluated.push(selected === MODE.DAY ? evaluateDay(item, rules) : evaluateSwing(item, rules));
  }

  const picked = evaluated
    .filter(entry => entry.eligible)
    .sort((a, b) => {
      if (selected === MODE.DAY) {
        return (b.metrics.surgeRatio ?? 0) - (a.metrics.surgeRatio ?? 0);
      }
      return (b.metrics.volumeRatio ?? 0) - (a.metrics.volumeRatio ?? 0);
    })
    .slice(0, maxCandidates)
    .map(entry => {
      const source = (Array.isArray(items) ? items : []).find(item => (item?.ticker ?? null) === entry.ticker) ?? null;
      return {
        ticker: entry.ticker,
        name: entry.name,
        stage: selected === MODE.DAY ? (entry.openingSupport === '시가 돌파' ? STAGE.BREAKOUT_WATCH : STAGE.WATCH) : STAGE.PULLBACK_WAIT,
        selectionReason: selectionReason(selected, entry.metrics),
        openingSupport: entry.openingSupport ?? null,
        pullback: entry.pullback ?? null,
        metrics: entry.metrics,
        price: entry.metrics.price ?? null,
        priceAsOf: source?.priceAsOf ?? null,
        priceSource: source?.priceSource ?? null,
        priceDelay: source?.priceDelay ?? null,
        referenceBand: referenceBand(source ?? entry.metrics, selected),
        newsLine: typeof source?.newsLine === 'string' ? source.newsLine : null,
        materialLine: typeof source?.materialLine === 'string' ? source.materialLine : null
      };
    });

  return {
    mode: selected,
    meta: MODE_META[selected],
    criteria: rules,
    picked,
    evaluated,
    rejected: evaluated.filter(entry => !entry.eligible),
    safetyExcluded: excluded,
    counts: {
      input: evaluated.length + excluded.length,
      picked: picked.length,
      rejected: evaluated.filter(entry => !entry.eligible).length,
      safetyExcluded: excluded.length,
      missingData: evaluated.filter(entry => entry.missing.length > 0).length
    },
    notice: ORDER_NOTICE,
    note: '지연 시세를 실시간 매매 신호로 표시하지 않습니다. 단계·가격대·손절 메모는 대표님이 직접 적습니다.'
  };
}

/** 토글 값 검증 — 화면이 잘못된 값을 보내도 당일 단타로 되돌립니다. */
export function normalizeMode(value) {
  return MODE_META[value] ? value : MODE.DAY;
}

/** 두 버전의 기준선 문구(토글 라벨에 붙일 때). */
export function modeSummary(mode) {
  const meta = MODE_META[normalizeMode(mode)];
  return {
    id: meta.id,
    label: meta.label,
    focus: meta.focus,
    target: meta.bands.target,
    stop: meta.bands.stop,
    text: `목표 ${meta.bands.target} / 손절 ${meta.bands.stop}`
  };
}
