/**
 * VILLAGE-V1.1-K | 수익관리센터 읽기 전용 정규화 모듈
 *
 * - 월별 목표, 실제 달성, 달성률, 남은 금액, 예상/확정/실입금액, 채널별·유형별(근로·사업·투자) 구분
 * - 원본 시트·수식 수정 없이 읽기 전용 값만 KRW 정수로 정규화(단위 혼선 방지)
 * - 확인되지 않은 항목은 null/'unconfirmed'로 유지
 */

function toNumOrNull(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
}

export function normalizeRevenueCenter(raw = {}) {
  const monthlyGoal = toNumOrNull(raw.monthlyGoal);
  const actualAmount = toNumOrNull(raw.actualAmount);
  const achievementRate =
    monthlyGoal && monthlyGoal > 0 && actualAmount != null
      ? Math.round((actualAmount / monthlyGoal) * 1000) / 10
      : null;
  const remainingToGoal =
    monthlyGoal != null && actualAmount != null
      ? Math.max(0, monthlyGoal - actualAmount)
      : null;

  const byIncomeType = {
    earned: toNumOrNull(raw.byIncomeType?.earned),         // 근로수익
    business: toNumOrNull(raw.byIncomeType?.business),     // 사업수익
    investment: toNumOrNull(raw.byIncomeType?.investment), // 투자수익
  };

  return {
    unit: 'KRW',
    status: raw.status === 'connected' ? 'connected' : 'unconfirmed',
    month: raw.month || null,
    monthlyGoal,
    actualAmount,
    achievementRate,
    remainingToGoal,
    expectedRevenue: toNumOrNull(raw.expectedRevenue),
    confirmedRevenue: toNumOrNull(raw.confirmedRevenue),
    actualDeposit: toNumOrNull(raw.actualDeposit),
    byChannel: Array.isArray(raw.byChannel) ? raw.byChannel : [],
    byIncomeType,
  };
}
