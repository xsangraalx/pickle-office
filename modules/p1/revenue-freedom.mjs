/**
 * Pickle AI Village — VILLAGE-V1.2-P1 | 수익관리센터 어댑터
 * Version: 0.1.0
 *
 * 계산은 **꼬미의 K3 모듈**(`integration/daily-ops/freedom-simulator.mjs`,
 * origin `760485c`)을 그대로 씁니다. 이 파일은 그 위에 얹는 얇은 어댑터입니다.
 *
 * 꼬미 모듈이 내는 값
 *   - salaryReplacementRate (월급 대체율)
 *   - livingExpenseCoverageRate (생활비 충당률)
 *   - hourlyProfit (시간당 수익)
 *   - dataBasis: actual / actual_and_assumptions / assumptions_only
 *  이 어댑터가 더하는 값
 *   - 목표 달성률(2031 월 1,000만 원) · 반복 수익 비중 · 2031 주 20시간 진행
 *   - 자유 지수(0~100) · 60개월 단순 시뮬레이션
 *   - 월별 원장 → `revenueCurrent` 모양 변환 (실제값과 가정값 구분 유지)
 *
 * 값이 없으면 null + `미연동` 입니다(0원 처리 금지 — 꼬미 모듈과 같은 원칙).
 */

import {
  calculateFreedomMetrics
} from "../../integration/daily-ops/freedom-simulator.mjs";
import {
  LINK,
  METRIC_STATE,
  FREEDOM_TARGET,
  isFiniteNumber,
  percent,
  round,
  kstDateKey
} from "./constants.mjs";
import { guardPrivate, PRIVATE_DOMAIN } from "./privacy.mjs";

export const SCHEMA_VERSION = "0.1.0";
export const TASK_ID = "P1-02";
export const DELEGATED_TO = "integration/daily-ops/freedom-simulator.mjs@760485c";

export const FREEDOM_ERROR = Object.freeze({
  MONTH_INVALID: "MONTH_INVALID",
  MONTH_DUPLICATE: "MONTH_DUPLICATE",
  AMOUNT_INVALID: "AMOUNT_INVALID"
});

/** 자유 지수 가중치 — 화면에 그대로 표기합니다. */
export const FREEDOM_WEIGHTS = Object.freeze({
  salaryReplacement: 0.3,
  livingCoverage: 0.3,
  targetAchievement: 0.2,
  recurringShare: 0.2
});

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const isMonth = value => typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

/**
 * 월별 원장 정규화. 수익 원장(modules/data/revenue.mjs)의 `monthly` 요약을
 * 그대로 받을 수 있게 필드 이름을 넓게 읽습니다.
 */
export function normalizeMonths(rows) {
  const errors = [];
  const items = [];
  const seen = new Set();
  const push = (code, path, detail = null) => errors.push({ code, path, detail });

  if (rows === undefined || rows === null) return { ok: true, errors, items };
  if (!Array.isArray(rows)) {
    push(FREEDOM_ERROR.MONTH_INVALID, "$.months");
    return { ok: false, errors, items };
  }

  rows.forEach((row, index) => {
    const path = `$.months[${index}]`;
    if (!isObject(row)) {
      push(FREEDOM_ERROR.MONTH_INVALID, path);
      return;
    }
    const period = row.period;
    if (!isMonth(period)) {
      push(FREEDOM_ERROR.MONTH_INVALID, `${path}.period`, period ?? null);
      return;
    }
    if (seen.has(period)) {
      push(FREEDOM_ERROR.MONTH_DUPLICATE, `${path}.period`, period);
      return;
    }
    seen.add(period);
    const amounts = {
      revenue: row.revenue ?? row.observedNonEmploymentRevenue ?? null,
      directCost: row.directCost ?? row.observedDirectCost ?? 0,
      commonCost: row.commonCost ?? row.observedCommonCost ?? 0,
      employmentIncome: row.employmentIncome ?? row.observedEmploymentIncome ?? null,
      recurringRevenue: row.recurringRevenue ?? null
    };
    let invalid = false;
    for (const [key, value] of Object.entries(amounts)) {
      if (value !== null && (!isFiniteNumber(value) || value < 0)) {
        push(FREEDOM_ERROR.AMOUNT_INVALID, `${path}.${key}`, value);
        invalid = true;
      }
    }
    if (invalid) return;
    const netProfit = isFiniteNumber(amounts.revenue)
      ? amounts.revenue - (amounts.directCost ?? 0) - (amounts.commonCost ?? 0)
      : null;
    items.push(Object.freeze({
      period,
      state: row.state === "expected" || row.state === "예상" ? "expected" : "confirmed",
      revenue: amounts.revenue,
      directCost: amounts.directCost,
      commonCost: amounts.commonCost,
      employmentIncome: amounts.employmentIncome,
      recurringRevenue: amounts.recurringRevenue,
      netProfit,
      recordCount: isFiniteNumber(row.recordCount) ? row.recordCount : null,
      complete: row.complete === true
    }));
  });

  return { ok: errors.length === 0, errors, items: items.sort((a, b) => a.period.localeCompare(b.period)) };
}

const avg = values => {
  const list = values.filter(isFiniteNumber);
  if (list.length === 0) return null;
  return list.reduce((sum, value) => sum + value, 0) / list.length;
};

/**
 * 월별 원장 → 꼬미 모듈이 먹는 `revenueCurrent` 모양.
 * 상태가 `connected` 인 원장만 실제값으로 넘깁니다.
 */
export function revenueCurrentFromMonths(months) {
  const confirmed = months.filter(month => month.state === "confirmed");
  const basis = (confirmed.length > 0 ? confirmed : months).slice(-3);
  if (basis.length === 0) {
    return Object.freeze({
      revenueCurrent: Object.freeze({ status: "unconfirmed" }),
      revenuePrevious: null,
      basisMonths: []
    });
  }
  const latest = basis[basis.length - 1];
  const previous = basis.length > 1 ? basis[basis.length - 2] : null;
  const net = avg(basis.map(month => month.netProfit));
  const recurring = avg(basis.map(month => month.recurringRevenue));
  const revenue = avg(basis.map(month => month.revenue));
  const employment = avg(basis.map(month => month.employmentIncome));
  const stamp = `${basis[0].period}~${latest.period}`;

  const make = (netProfit, actualAmount, recurringRevenue) => Object.freeze({
    status: "connected",
    month: stamp,
    actualAmount,
    netProfit,
    recurringRevenue,
    byIncomeType: Object.freeze({
      business: netProfit,
      earned: employment,
      investment: null
    }),
    byChannel: [],
    revenueBasis: "net_profit"
  });

  return Object.freeze({
    revenueCurrent: make(round(net, 0), round(revenue, 0), isFiniteNumber(recurring) ? round(recurring, 0) : null),
    revenuePrevious: previous ? make(previous.netProfit, previous.revenue, previous.recurringRevenue) : null,
    basisMonths: basis.map(month => month.period)
  });
}

/**
 * 자유 지수(0~100): 네 비율을 목표 수준에서 100 으로 자른 가중 평균.
 * 월급 대체율 100% · 생활비 충당률 100% · 목표 달성률 100% · 반복 수익 40% 가 만점.
 * 값이 없는 항목은 가중치에서 빼고 남은 가중치로 나눕니다(0 으로 깎지 않음).
 */
export function freedomIndexOf(rates) {
  const goals = [
    ["salaryReplacement", 100],
    ["livingCoverage", 100],
    ["targetAchievement", 100],
    ["recurringShare", 40]
  ];
  let weighted = 0;
  let used = 0;
  const parts = {};
  for (const [key, full] of goals) {
    const value = rates?.[key];
    const weight = FREEDOM_WEIGHTS[key];
    if (!isFiniteNumber(value)) {
      parts[key] = null;
      continue;
    }
    const capped = Math.max(0, Math.min(1, value / full));
    weighted += capped * weight;
    used += weight;
    parts[key] = round(capped * 100, 1);
  }
  return Object.freeze({
    value: used > 0 ? round((weighted / used) * 100, 1) : null,
    parts,
    coverage: round(used, 2),
    state: used > 0 ? (used < 0.6 ? METRIC_STATE.PARTIAL : METRIC_STATE.OK) : METRIC_STATE.NOT_CONNECTED
  });
}

/**
 * 2031 목표 시뮬레이션 — 단순·설명 가능한 월 선형 모델.
 *   net(t) = net0 × (1 + growth/100)^t − costIncrease × t
 * 꼬미 모듈의 실제값/가정값 구분을 지키기 위해, 기준값이 가정값이면
 * 결과에도 `basis: 'assumptions'` 로 표시합니다.
 */
export function projectToTarget(metrics, scenario = {}, basis = "actual") {
  const net0 = metrics?.businessNetProfit;
  const growth = scenario.monthlyGrowthPct ?? 0;
  const costIncrease = scenario.monthlyCostIncrease ?? 0;
  const months = Number.isInteger(scenario.months) && scenario.months > 0 ? scenario.months : 60;
  const target = scenario.target ?? FREEDOM_TARGET.monthlyNetProfit;
  const errors = [];
  if (scenario.monthlyGrowthPct !== undefined && !isFiniteNumber(scenario.monthlyGrowthPct)) {
    errors.push({ code: "SCENARIO_INVALID", path: "monthlyGrowthPct" });
  }
  if (scenario.monthlyCostIncrease !== undefined && !isFiniteNumber(scenario.monthlyCostIncrease)) {
    errors.push({ code: "SCENARIO_INVALID", path: "monthlyCostIncrease" });
  }
  if (!isFiniteNumber(net0)) {
    return Object.freeze({
      ok: false,
      state: METRIC_STATE.NOT_CONNECTED,
      label: "미연동",
      reason: "월 순이익 기준값이 없어 시뮬레이션을 계산하지 않습니다.",
      basis,
      timeline: [],
      reachedMonth: null,
      errors
    });
  }
  const timeline = [];
  let reachedMonth = null;
  for (let t = 0; t <= months; t++) {
    const value = net0 * ((1 + growth / 100) ** t) - costIncrease * t;
    if (reachedMonth === null && value >= target) reachedMonth = t;
    if (t % 6 === 0 || t === months) {
      timeline.push(Object.freeze({ month: t, value: round(value, 0), reached: value >= target }));
    }
  }
  const endValue = net0 * ((1 + growth / 100) ** months) - costIncrease * months;
  return Object.freeze({
    ok: true,
    state: METRIC_STATE.OK,
    basis,
    assumptions: Object.freeze({
      startNetProfit: net0,
      monthlyGrowthPct: growth,
      monthlyCostIncrease: costIncrease,
      months,
      target,
      note: "월 선형 가정입니다. 실제 매출·비용 변동과 다를 수 있습니다."
    }),
    timeline,
    reachedMonth,
    reachedAt: reachedMonth === null
      ? null
      : new Date(Date.parse(`${kstDateKey(Date.now())}T00:00:00Z`) + reachedMonth * 30 * 86400000)
        .toISOString()
        .slice(0, 7),
    shortfall: reachedMonth === null ? round(target - endValue, 0) : 0,
    errors
  });
}

/** 시간 가계부 주간 뷰 → 시뮬레이터 입력(모듈 직접 import 없이 값만). */
export function inputsFromTimeView(timeView) {
  if (!timeView) return Object.freeze({ weeklyCoreHours: null, monthlyHours: null });
  const weekly = timeView.weekly?.hours?.coreWork;
  return Object.freeze({
    weeklyCoreHours: isFiniteNumber(weekly) ? weekly : null,
    monthlyHours: isFiniteNumber(weekly) ? round(weekly * 4.345, 1) : null,
    monthKey: timeView.weekKey ?? null
  });
}

/**
 * 수익관리센터 뷰 — 패널이 쓰는 최종 묶음.
 *
 * context
 *   months          월별 원장 요약(없으면 revenueCurrent 를 그대로 씀)
 *   revenueCurrent  daily-ops revenue 모양(이미 정규화된 값)
 *   mandalartGoals  확정된 목표 배열(꼬미 모듈이 첫 양수 target 을 목표로 씀)
 *   livingCost, monthlyHours, weeklyCoreHours, targetSalaryMonthly  가정값
 *   scope/viewer/channel  소유자 여부(생활비·근로소득 노출)
 */
export function buildFreedomView(dataset = {}, context = {}) {
  const normalized = normalizeMonths(context.months ?? dataset.months ?? []);
  const fromMonths = revenueCurrentFromMonths(normalized.items);
  const revenueCurrent = context.revenueCurrent ?? fromMonths.revenueCurrent;
  const revenuePrevious = context.revenuePrevious ?? fromMonths.revenuePrevious;
  const owner = context.scope === "owner" || context.scope === "private"
    || guardPrivate(PRIVATE_DOMAIN.ASSET, { viewer: context.viewer, channel: context.channel }).ok;

  const timeInputs = inputsFromTimeView(context.timeView);
  const actualEmployment = isFiniteNumber(revenueCurrent?.byIncomeType?.earned)
    ? revenueCurrent.byIncomeType.earned
    : null;
  const assumptions = {
    targetSalaryMonthly: owner
      ? (context.targetSalaryMonthly ?? actualEmployment ?? null)
      : null,
    livingExpenseMonthly: owner ? (context.livingCost ?? dataset.livingCost ?? null) : null,
    hoursWorkedMonthly: context.monthlyHours ?? timeInputs.monthlyHours ?? null,
    simulatedBusinessNet: context.simulatedBusinessNet ?? null
  };

  const delegated = calculateFreedomMetrics({
    revenueCurrent,
    mandalartGoals: context.mandalartGoals ?? dataset.mandalartGoals ?? [],
    assumptions
  });

  const net = delegated.calculated.businessNetProfit;
  const recurring = delegated.calculated.recurringRevenue;
  const sales = isFiniteNumber(revenueCurrent?.actualAmount) ? revenueCurrent.actualAmount : null;
  const rates = {
    salaryReplacement: delegated.calculated.salaryReplacementRate,
    livingCoverage: delegated.calculated.livingExpenseCoverageRate,
    targetAchievement: isFiniteNumber(net) ? percent(net, FREEDOM_TARGET.monthlyNetProfit) : null,
    recurringShare: isFiniteNumber(recurring) && isFiniteNumber(sales) ? percent(recurring, sales) : null,
    hourlyProfit: delegated.calculated.hourlyProfit
  };
  const weeklyCoreHours = context.weeklyCoreHours ?? timeInputs.weeklyCoreHours ?? null;
  const scenarioBasis = delegated.dataBasis === "assumptions_only" ? "assumptions" : delegated.dataBasis;
  const connected = revenueCurrent?.status === "connected";

  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    delegatedTo: DELEGATED_TO,
    dataIntegration: connected ? (context.connection ?? LINK.MANUAL) : LINK.NOT_CONNECTED,
    dataBasis: delegated.dataBasis,
    dataPeriods: fromMonths.basisMonths.length > 0 ? fromMonths.basisMonths : (revenueCurrent?.month ? [String(revenueCurrent.month)] : []),
    actual: Object.freeze({ ...delegated.actual }),
    assumptions: Object.freeze({ ...delegated.assumptions }),
    rates: Object.freeze(rates),
    metrics: Object.freeze({
      monthlyNetProfit: isFiniteNumber(net)
        ? Object.freeze({ value: net, state: METRIC_STATE.OK })
        : Object.freeze({ value: null, state: METRIC_STATE.NOT_CONNECTED }),
      salaryReplacement: isFiniteNumber(rates.salaryReplacement)
        ? Object.freeze({ value: rates.salaryReplacement, state: METRIC_STATE.OK, label: "월급 대체율" })
        : Object.freeze({ value: null, state: METRIC_STATE.NOT_CONNECTED, label: "월급 대체율" }),
      livingCoverage: isFiniteNumber(rates.livingCoverage)
        ? Object.freeze({ value: rates.livingCoverage, state: METRIC_STATE.OK, label: "생활비 충당률" })
        : Object.freeze({ value: null, state: METRIC_STATE.NOT_CONNECTED, label: "생활비 충당률" }),
      targetAchievement: isFiniteNumber(rates.targetAchievement)
        ? Object.freeze({ value: rates.targetAchievement, state: METRIC_STATE.OK, target: FREEDOM_TARGET.monthlyNetProfit })
        : Object.freeze({ value: null, state: METRIC_STATE.NOT_CONNECTED, target: FREEDOM_TARGET.monthlyNetProfit }),
      recurringShare: isFiniteNumber(rates.recurringShare)
        ? Object.freeze({ value: rates.recurringShare, state: METRIC_STATE.OK })
        : Object.freeze({ value: null, state: METRIC_STATE.NOT_CONNECTED }),
      hourlyProfit: isFiniteNumber(rates.hourlyProfit)
        ? Object.freeze({ value: rates.hourlyProfit, state: METRIC_STATE.OK })
        : Object.freeze({ value: null, state: METRIC_STATE.NOT_CONNECTED }),
      weeklyCoreHours: isFiniteNumber(weeklyCoreHours)
        ? Object.freeze({
          value: round(weeklyCoreHours, 1),
          state: METRIC_STATE.OK,
          target: FREEDOM_TARGET.weeklyCoreHours,
          remaining: round(Math.max(0, FREEDOM_TARGET.weeklyCoreHours - weeklyCoreHours), 1)
        })
        : Object.freeze({ value: null, state: METRIC_STATE.NOT_CONNECTED, target: FREEDOM_TARGET.weeklyCoreHours })
    }),
    freedomIndex: freedomIndexOf(rates),
    projection: projectToTarget(delegated.calculated, context.scenario ?? {}, scenarioBasis),
    targets: FREEDOM_TARGET,
    basis: Object.freeze({
      months: fromMonths.basisMonths,
      livingCostShown: owner && isFiniteNumber(assumptions.livingExpenseMonthly),
      salaryBasis: assumptions.targetSalaryMonthly === null
        ? "미연동"
        : (context.targetSalaryMonthly != null ? "입력값" : "실제 근로소득"),
      hoursBasis: assumptions.hoursWorkedMonthly === null ? "미연동" : "입력값",
      note: "월 순이익은 근로소득을 뺀 사업 손익입니다. 실제값과 가정값을 섞지 않습니다."
    }),
    privacy: Object.freeze({
      domain: PRIVATE_DOMAIN.ASSET,
      guard: guardPrivate(PRIVATE_DOMAIN.ASSET, { viewer: context.viewer, channel: context.channel }).code
    }),
    errors: normalized.errors
  });
}

/** 공개 투영 — 금액·비율 없이 연결 상태만. */
export function buildFreedomPublicView(view) {
  const connected = view.dataIntegration !== LINK.NOT_CONNECTED;
  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    dataIntegration: view.dataIntegration,
    state: connected ? METRIC_STATE.PARTIAL : METRIC_STATE.NOT_CONNECTED,
    valuesExposed: false,
    metricKeys: Object.keys(view.metrics),
    targets: Object.freeze({ year: FREEDOM_TARGET.year, weeklyCoreHours: FREEDOM_TARGET.weeklyCoreHours })
  });
}
