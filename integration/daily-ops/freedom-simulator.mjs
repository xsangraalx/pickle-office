/**
 * VILLAGE-V1.2-K (K3) | 경제적 자유 시뮬레이터 및 CEO 전략 자문 모듈
 *
 * - 기존 수익 자료(revenue.mjs) 및 확정 만다라트 목표값 기반 계산
 * - 실제값(actual)과 시뮬레이션 가정값(assumptions) 명확히 구분
 * - 수익 감소, 마감 임박, 키워드 순위 하락, 업무 병목, 사업 기회를 CEO 브리핑에 전달하는 순수 분석 모듈
 *   (기존 브리핑 자동화와 중복 실행하지 않음)
 */

function toNumOrNull(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function calculateFreedomMetrics({
  revenueCurrent = null,
  mandalartGoals = [],
  assumptions = {},
} = {}) {
  const isRevenueConnected = revenueCurrent && revenueCurrent.status === 'connected';

  // 실제값 (연결 실패 시 null 유지, 0원 처리 금지)
  const actualDeposit = isRevenueConnected ? toNumOrNull(revenueCurrent.actualDeposit ?? revenueCurrent.actualAmount) : null;
  const actualBusinessNet = isRevenueConnected
    ? toNumOrNull(revenueCurrent.netProfit ?? revenueCurrent.byIncomeType?.business)
    : null;
  const actualRecurring = isRevenueConnected ? toNumOrNull(revenueCurrent.recurringRevenue) : null;

  // 만다라트 확정 목표값 또는 가정값
  const mandalartTarget = (Array.isArray(mandalartGoals) ? mandalartGoals : [])
    .map((g) => toNumOrNull(g.target))
    .find((v) => v != null && v > 0) || null;

  const targetSalaryMonthly = toNumOrNull(assumptions.targetSalaryMonthly);
  const livingExpenseMonthly = toNumOrNull(assumptions.livingExpenseMonthly);
  const hoursWorkedMonthly = toNumOrNull(assumptions.hoursWorkedMonthly);
  const simulatedBusinessNet = toNumOrNull(assumptions.simulatedBusinessNet);

  const effectiveBusinessNet = actualBusinessNet ?? simulatedBusinessNet;
  const usesAssumptions = Boolean(
    simulatedBusinessNet != null || targetSalaryMonthly != null || livingExpenseMonthly != null || hoursWorkedMonthly != null,
  );

  const salaryReplacementRate =
    effectiveBusinessNet != null && targetSalaryMonthly && targetSalaryMonthly > 0
      ? Math.round((effectiveBusinessNet / targetSalaryMonthly) * 1000) / 10
      : null;

  const livingExpenseCoverageRate =
    effectiveBusinessNet != null && livingExpenseMonthly && livingExpenseMonthly > 0
      ? Math.round((effectiveBusinessNet / livingExpenseMonthly) * 1000) / 10
      : null;

  const hourlyProfit =
    effectiveBusinessNet != null && hoursWorkedMonthly && hoursWorkedMonthly > 0
      ? Math.round(effectiveBusinessNet / hoursWorkedMonthly)
      : null;

  return {
    dataBasis: isRevenueConnected ? (usesAssumptions ? 'actual_and_assumptions' : 'actual') : 'assumptions_only',
    actual: {
      revenueStatus: revenueCurrent?.status || 'unconfirmed',
      actualDeposit,
      businessNetProfit: actualBusinessNet,
      recurringRevenue: actualRecurring,
      mandalartTarget,
    },
    assumptions: {
      targetSalaryMonthly,
      livingExpenseMonthly,
      hoursWorkedMonthly,
      simulatedBusinessNet,
    },
    calculated: {
      salaryReplacementRate,
      livingExpenseCoverageRate,
      recurringRevenue: actualRecurring,
      businessNetProfit: effectiveBusinessNet,
      hourlyProfit,
    },
  };
}

/**
 * CEO 브리핑 전달용 전략 자문 신호 생성 (순수 분석 모듈)
 */
export function buildCeoAdvisorySignals({
  revenueCurrent = null,
  revenuePrevious = null,
  campaigns = [],
  keywordChallengeRanks = [],
  bottlenecks = [],
  opportunities = [],
} = {}) {
  const signals = [];

  if (
    revenueCurrent?.status === 'connected' &&
    revenuePrevious?.status === 'connected' &&
    typeof revenueCurrent.actualAmount === 'number' &&
    typeof revenuePrevious.actualAmount === 'number' &&
    revenueCurrent.actualAmount < revenuePrevious.actualAmount
  ) {
    signals.push({
      type: 'revenue_drop',
      severity: 'high',
      delta: revenueCurrent.actualAmount - revenuePrevious.actualAmount,
      message: '전월 대비 수익 감소가 감지되었습니다.',
    });
  }

  const urgentCampaigns = (Array.isArray(campaigns) ? campaigns : []).filter(
    (c) => !c.completed && typeof c.dday === 'number' && c.dday <= 1,
  );
  if (urgentCampaigns.length > 0) {
    signals.push({
      type: 'imminent_deadline',
      severity: 'high',
      count: urgentCampaigns.length,
      message: `마감 임박(D-1 이내) 체험단 ${urgentCampaigns.length}건 확인 필요`,
    });
  }

  const droppedRanks = (Array.isArray(keywordChallengeRanks) ? keywordChallengeRanks : []).filter(
    (k) => typeof k.rankDelta === 'number' && k.rankDelta <= -5,
  );
  if (droppedRanks.length > 0) {
    signals.push({
      type: 'keyword_rank_drop',
      severity: 'medium',
      count: droppedRanks.length,
      keywords: droppedRanks.slice(0, 5).map((k) => k.keyword),
      message: `키워드 챌린지 순위 5단계 이상 하락 ${droppedRanks.length}건`,
    });
  }

  for (const b of Array.isArray(bottlenecks) ? bottlenecks : []) {
    signals.push({ type: 'bottleneck', severity: b.severity || 'medium', message: b.message || String(b) });
  }

  for (const o of Array.isArray(opportunities) ? opportunities : []) {
    signals.push({ type: 'opportunity', severity: 'info', message: o.message || String(o) });
  }

  return signals;
}
