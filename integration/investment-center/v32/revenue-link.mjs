/**
 * INVESTMENT-CENTER v3.2 | 수익관리센터 연동 — **실현손익만**
 *
 * 명세 v3.2 §9: "수익관리센터에는 실현 투자손익만 연동하고 미실현 평가손익과 구분"
 *
 * 왜 그대로 원장에 넣지 않는가
 *  - 기존 수익 원장(DATA-05)은 금액이 음수면 `INVALID_AMOUNT` 로 격리합니다.
 *  - 그래서 **이익일 때만** 원장 행을 만들고, 손실은 표시용으로만 넘깁니다.
 *    (손실을 조용히 0 이나 매출로 바꾸지 않습니다.)
 */

export const LINK_SOURCE = 'investment_center';
export const LINK_LABEL = '투자 실현손익';

/**
 * @param {object} input
 * @param {number|null} input.realizedPnl   검증 계산된 실현손익 합계
 * @param {number|null} [input.realizedReturnRate]
 * @param {string|null} [input.asOf]
 * @param {string} [input.currency]
 */
export function buildRevenueLink({ realizedPnl = null, realizedReturnRate = null, asOf = null, currency = 'KRW' } = {}) {
  const known = Number.isFinite(realizedPnl);
  if (!known) {
    return {
      source: LINK_SOURCE,
      label: LINK_LABEL,
      status: 'NOT_READY',
      amount: null,
      reason: 'REALIZED_NOT_VERIFIED',
      includesUnrealized: false,
      ledgerRow: null
    };
  }
  const amount = Math.round(realizedPnl);
  const profit = amount >= 0;
  return {
    source: LINK_SOURCE,
    label: LINK_LABEL,
    status: 'READY',
    amount,
    returnRate: Number.isFinite(realizedReturnRate) ? realizedReturnRate : null,
    currency,
    asOf,
    direction: profit ? '수익' : '손실',
    realizedOnly: true,
    includesUnrealized: false,
    excludes: { evaluationPnl: true, cumulativeReturn: true },
    ledgerRow: profit
      ? {
        발생일: asOf ? String(asOf).slice(0, 10) : null,
        수익원: '기타',
        구분: '매출',
        금액: amount,
        확정상태: '확정',
        출처: '주식연구소',
        비고: '투자 실현손익(평가손익 제외)'
      }
      : null,
    note: profit
      ? '수익관리센터 원장에 실현손익 한 건으로 넣을 수 있습니다.'
      : '손실은 원장 규칙상 자동 기록하지 않고 수익관리센터에 손실로 표시합니다.'
  };
}

/** 화면 표시용 — 실현과 평가를 절대 합치지 않습니다. */
export function describeRevenueLink({ revenueLink, evaluationPnl = null }) {
  if (!revenueLink || revenueLink.status !== 'READY') {
    return { available: false, lines: [] };
  }
  const lines = [{
    key: 'realized',
    label: LINK_LABEL,
    amount: revenueLink.amount,
    note: '실현된 매매에서 확정된 손익'
  }];
  if (Number.isFinite(evaluationPnl)) {
    lines.push({
      key: 'evaluation',
      label: '평가손익(미실현)',
      amount: Math.round(evaluationPnl),
      note: '보유 중 평가 — 수익관리센터에 넣지 않음'
    });
  }
  return {
    available: true,
    total: null,        // 합산 금지
    totalReason: 'REALIZED_AND_UNREALIZED_SEPARATED',
    lines
  };
}
