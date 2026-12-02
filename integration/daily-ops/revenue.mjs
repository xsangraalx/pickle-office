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
  const isError = raw.fetchFailed === true || raw.status === 'error';
  const isConnected = !isError && raw.status === 'connected';
  const status = isError ? 'error' : (isConnected ? 'connected' : 'unconfirmed');

  const monthlyGoal = isConnected ? toNumOrNull(raw.monthlyGoal) : null;
  const actualAmount = isConnected ? toNumOrNull(raw.actualAmount) : null;
  const achievementRate =
    monthlyGoal && monthlyGoal > 0 && actualAmount != null
      ? Math.round((actualAmount / monthlyGoal) * 1000) / 10
      : null;
  const remainingToGoal =
    monthlyGoal != null && actualAmount != null
      ? Math.max(0, monthlyGoal - actualAmount)
      : null;

  const byIncomeType = {
    earned: isConnected ? toNumOrNull(raw.byIncomeType?.earned) : null,         // 근로수익
    business: isConnected ? toNumOrNull(raw.byIncomeType?.business) : null,     // 사업수익
    investment: isConnected ? toNumOrNull(raw.byIncomeType?.investment) : null, // 투자수익
  };

  const month = raw.month || null;
  const parsedYear = raw.year ?? (month && /^\d{4}/.test(String(month)) ? Number(String(month).slice(0, 4)) : null);

  return {
    unit: 'KRW',
    revenueBasis: raw.revenueBasis === 'net_profit' ? 'net_profit' : (raw.revenueBasis === 'gross' ? 'gross' : 'unconfirmed'),
    status,
    neverShowZeroOnFailure: true,
    errorMessage: isError ? (raw.errorMessage || 'revenue_fetch_failed') : null,
    year: parsedYear,
    month,
    monthlyGoal,
    actualAmount,
    achievementRate,
    remainingToGoal,
    expectedRevenue: isConnected ? toNumOrNull(raw.expectedRevenue) : null,
    confirmedRevenue: isConnected ? toNumOrNull(raw.confirmedRevenue) : null,
    actualDeposit: isConnected ? toNumOrNull(raw.actualDeposit) : null,
    netProfit: isConnected ? toNumOrNull(raw.netProfit) : null,
    grossSales: isConnected ? toNumOrNull(raw.grossSales) : null,
    byChannel: isConnected && Array.isArray(raw.byChannel) ? raw.byChannel : [],
    byIncomeType,
  };
}

/**
 * 연/월 선택형 수익관리센터 데이터 정규화 (조회 실패 시 0원 표시 금지)
 */
export function normalizeRevenueCenterByPeriod(records = [], { year = null, month = null, fetchFailed = false, errorMessage = null } = {}) {
  if (fetchFailed) {
    return {
      selectedYear: year,
      selectedMonth: month,
      availableYears: [],
      availableMonths: [],
      current: normalizeRevenueCenter({ status: 'error', fetchFailed: true, errorMessage, year, month }),
      neverShowZeroOnFailure: true,
    };
  }

  const normalizedList = (Array.isArray(records) ? records : []).map((r) => normalizeRevenueCenter(r));
  const availableMonths = [...new Set(normalizedList.map((r) => r.month).filter(Boolean))].sort();
  const availableYears = [...new Set(normalizedList.map((r) => r.year).filter((y) => y != null))].sort();

  const targetMonth = month || availableMonths[availableMonths.length - 1] || null;
  const targetYear = year ?? (targetMonth ? Number(String(targetMonth).slice(0, 4)) : availableYears[availableYears.length - 1] ?? null);

  const matched = normalizedList.find((r) => (targetMonth ? r.month === targetMonth : r.year === targetYear));

  return {
    selectedYear: targetYear,
    selectedMonth: targetMonth,
    availableYears,
    availableMonths,
    current: matched || normalizeRevenueCenter({ status: 'unconfirmed', year: targetYear, month: targetMonth }),
    neverShowZeroOnFailure: true,
  };
}
