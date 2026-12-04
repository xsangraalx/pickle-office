/**
 * INVESTMENT-CENTER v3.2 | 단타 후보 필터 (§3②)
 *
 * 초기 필터(조정 가능)
 *  - 시가총액 5,000억원 이상
 *  - 최근 20일 평균 거래대금 100억원 이상
 *  - 최근 3년 연속 흑자
 *  - ATR 비율 2~5% 참고
 *  - 관리종목·거래정지 제외
 *
 * 값이 없으면 후보로 올리지 않습니다(추정 금지). 화면은 `missing` 으로 이유를 설명합니다.
 * 이 모듈은 시세를 조회하지 않습니다 — 판정만 합니다.
 */

export const DEFAULT_CRITERIA = Object.freeze({
  minMarketCap: 500000000000,     // 5,000억
  minAvgTradeValue20d: 10000000000, // 100억
  minProfitYears: 3,
  atrRateRange: Object.freeze([0.02, 0.05]),
  maxCandidates: 5
});

export const STAGE = Object.freeze({
  BREAKOUT_WATCH: '돌파 관찰',
  PULLBACK_WAIT: '눌림 대기',
  WATCH: '관찰'
});

function numeric(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * @param {Array<object>} items  {ticker,name,marketCap,avgTradeValue20d,profits:[최근3년],atrRate,adminIssue,tradingHalted}
 * @param {object} [criteria]
 */
export function screenSwingCandidates(items = [], criteria = {}) {
  const rules = { ...DEFAULT_CRITERIA, ...criteria };
  const evaluated = [];
  for (const item of items) {
    const missing = [];
    const marketCap = numeric(item?.marketCap);
    const tradeValue = numeric(item?.avgTradeValue20d);
    const atrRate = numeric(item?.atrRate);
    const profits = Array.isArray(item?.profits) ? item.profits.map(numeric) : null;

    if (item?.adminIssue === true || item?.tradingHalted === true) {
      evaluated.push({ ticker: item?.ticker ?? null, name: item?.name ?? null, eligible: false, reasons: ['관리종목·거래정지 제외'], missing: [] });
      continue;
    }
    if (marketCap === null) missing.push('marketCap');
    if (tradeValue === null) missing.push('avgTradeValue20d');
    if (atrRate === null) missing.push('atrRate');
    if (!profits || profits.length < rules.minProfitYears || profits.some(value => value === null)) missing.push('profits');

    const reasons = [];
    if (marketCap !== null && marketCap < rules.minMarketCap) reasons.push('시가총액 기준 미달');
    if (tradeValue !== null && tradeValue < rules.minAvgTradeValue20d) reasons.push('20일 평균 거래대금 미달');
    if (profits && profits.length >= rules.minProfitYears && profits.every(value => value !== null) && profits.some(value => value < 0)) {
      reasons.push('최근 3년 연속 흑자 아님');
    }
    if (atrRate !== null) {
      const [low, high] = rules.atrRateRange;
      if (atrRate < low) reasons.push('변동성(ATR) 낮음');
      if (atrRate > high) reasons.push('변동성(ATR) 높음');
    }

    const eligible = missing.length === 0 && reasons.length === 0;
    evaluated.push({
      ticker: item?.ticker ?? null,
      name: item?.name ?? null,
      eligible,
      reasons,
      missing,
      metrics: { marketCap, avgTradeValue20d: tradeValue, atrRate, profits }
    });
  }

  const picked = evaluated
    .filter(entry => entry.eligible)
    .sort((a, b) => (b.metrics.avgTradeValue20d ?? 0) - (a.metrics.avgTradeValue20d ?? 0))
    .slice(0, rules.maxCandidates)
    .map(entry => ({
      ...entry,
      stage: STAGE.WATCH,
      priceBand: null,
      stopLossNote: null,
      selectionReason: [
        `시총 ${Math.round(entry.metrics.marketCap / 100000000)}억`,
        `20일 평균 거래대금 ${Math.round(entry.metrics.avgTradeValue20d / 100000000)}억`,
        `ATR ${Math.round((entry.metrics.atrRate ?? 0) * 1000) / 10}%`
      ].join(' · ')
    }));

  return {
    criteria: rules,
    evaluated,
    picked,
    rejected: evaluated.filter(entry => !entry.eligible),
    counts: {
      input: evaluated.length,
      picked: picked.length,
      rejected: evaluated.filter(entry => !entry.eligible).length,
      missingData: evaluated.filter(entry => entry.missing.length > 0).length
    },
    note: '지연 시세를 실시간 매매 신호로 표시하지 않습니다. 단계·가격대·손절 메모는 사용자가 직접 적습니다.'
  };
}

/** 사용자가 단계·가격대를 적을 수 있게 기본값을 채웁니다. */
export function annotateCandidate(candidate, { stage = null, priceBand = null, stopLossNote = null } = {}) {
  return {
    ...candidate,
    stage: Object.values(STAGE).includes(stage) ? stage : candidate.stage,
    priceBand: priceBand ?? candidate.priceBand,
    stopLossNote: stopLossNote ?? candidate.stopLossNote
  };
}
