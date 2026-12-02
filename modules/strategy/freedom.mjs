/**
 * Pickle AI Village — VILLAGE-NIGHT-G | 4. 경제적 자유 시뮬레이터
 *
 * 계산은 **꼬미 K3 모듈**(`integration/daily-ops/freedom-simulator.mjs`)을 그대로 씁니다.
 * 이 파일은 그 위에 얹는 얇은 어댑터입니다.
 *
 * 꼬미 모듈이 내는 값
 *   월급 대체율 · 생활비 충당률 · 시간당 수익 · 실제값/가정값 구분(dataBasis)
 * 이 어댑터가 더하는 값
 *   월 사업 순이익 · 반복 수익 비중 · 2031 목표 달성률 · 주 20시간 진행
 *   보수적·기본·성장 3개 시나리오(가정값 명시)
 *   `revenue-freedom.json` 입력 검증(실제/가정/시나리오 구역 분리)
 *
 * 규칙
 *  - 값이 없으면 0 이 아니라 null + `미연동` 입니다(꼬미 모듈과 같은 원칙).
 *  - 실제값과 가정값을 섞어 하나의 숫자로 부르지 않습니다. 화면에도 `basis` 를 같이 냅니다.
 *  - 확인되지 않은 수치를 채우지 않습니다. 비어 있으면 비었다고 말합니다.
 */

import { calculateFreedomMetrics } from "../../integration/daily-ops/freedom-simulator.mjs";
import {
  FREEDOM_TARGET,
  LINK,
  METRIC_STATE,
  ORIGIN,
  SCENARIO,
  SCENARIO_ASSUMPTION_NOTICE,
  SCENARIO_LABEL,
  SCENARIO_ORDER,
  SCENARIO_PRESETS,
  isFiniteNumber,
  isPlainObject,
  kstDateKey,
  parseDateKey,
  percent,
  round,
  textOrNull
} from "./constants.mjs";

export const SCHEMA_VERSION = "1.0.0";
export const DELEGATED_TO = "integration/daily-ops/freedom-simulator.mjs#calculateFreedomMetrics";
export const REVENUE_FREEDOM_MIN_VERSION = "1.0.0";

export const FREEDOM_ERROR = Object.freeze({
  DOCUMENT_INVALID: "REVENUE_FREEDOM_DOCUMENT_INVALID",
  MONTH_INVALID: "REVENUE_FREEDOM_MONTH_INVALID",
  MONTH_DUPLICATE: "REVENUE_FREEDOM_MONTH_DUPLICATE",
  AMOUNT_INVALID: "REVENUE_FREEDOM_AMOUNT_INVALID",
  BASIS_UNDECLARED: "REVENUE_FREEDOM_BASIS_UNDECLARED",
  SCENARIO_INVALID: "REVENUE_FREEDOM_SCENARIO_INVALID",
  NOT_PROVIDED: "REVENUE_FREEDOM_NOT_PROVIDED"
});

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const AMOUNT_KEYS = ["revenue", "directCost", "commonCost", "employmentIncome", "recurringRevenue"];
const ASSUMPTION_KEYS = ["livingExpenseMonthly", "targetSalaryMonthly", "hoursWorkedMonthly", "weeklyCoreHours", "simulatedBusinessNet"];

/* ------------------------------------------------------------------ *
 * revenue-freedom.json — 문서 검증
 * ------------------------------------------------------------------ */

function normalizeMonths(rows, errors) {
  const items = [];
  const seen = new Set();
  if (rows === undefined || rows === null) return items;
  if (!Array.isArray(rows)) {
    errors.push({ code: FREEDOM_ERROR.DOCUMENT_INVALID, path: "$.actual.months" });
    return items;
  }
  rows.forEach((row, index) => {
    const path = `$.actual.months[${index}]`;
    if (!isPlainObject(row)) {
      errors.push({ code: FREEDOM_ERROR.MONTH_INVALID, path });
      return;
    }
    const period = textOrNull(row.period);
    if (period === null || !MONTH_PATTERN.test(period)) {
      errors.push({ code: FREEDOM_ERROR.MONTH_INVALID, path: `${path}.period`, detail: period });
      return;
    }
    if (seen.has(period)) {
      errors.push({ code: FREEDOM_ERROR.MONTH_DUPLICATE, path: `${path}.period`, detail: period });
      return;
    }
    seen.add(period);
    const state = row.state === "expected" || row.state === "예상" ? "expected" : "confirmed";
    const amounts = {};
    for (const key of AMOUNT_KEYS) {
      const value = row[key] ?? null;
      if (value !== null && (!isFiniteNumber(value) || value < 0)) {
        errors.push({ code: FREEDOM_ERROR.AMOUNT_INVALID, path: `${path}.${key}`, detail: value });
      }
      amounts[key] = isFiniteNumber(value) ? value : null;
    }
    items.push(Object.freeze({
      period,
      state,
      revenue: amounts.revenue,
      directCost: amounts.directCost,
      commonCost: amounts.commonCost,
      employmentIncome: amounts.employmentIncome,
      recurringRevenue: amounts.recurringRevenue,
      /* 비용이 확인되지 않으면 순이익을 만들지 않습니다(매출을 순이익으로 부르지 않음). */
      netProfit: isFiniteNumber(row.netProfit)
        ? row.netProfit
        : isFiniteNumber(amounts.revenue) && isFiniteNumber(amounts.directCost) && isFiniteNumber(amounts.commonCost)
          ? amounts.revenue - amounts.directCost - amounts.commonCost
          : null
    }));
  });
  return items.sort((a, b) => a.period.localeCompare(b.period));
}

/**
 * `revenue-freedom.json` 검증.
 *
 * 문서 모양(권장)
 * {
 *   "schemaVersion": "1.0.0",
 *   "asOf": "2026-12-03",
 *   "source": "월별 원장(설명)",
 *   "actual": { "months": [{ period, revenue, directCost, commonCost, employmentIncome, recurringRevenue, state }] },
 *   "assumptions": { "livingExpenseMonthly": 0, "targetSalaryMonthly": 0, "hoursWorkedMonthly": 0, "simulatedBusinessNet": 0 },
 *   "scenarios": { "conservative": { monthlyGrowthPct, monthlyCostIncrease, hoursChangePct }, ... },
 *   "targets": { "year": 2031, "monthlyNetProfit": 10000000, "weeklyCoreHours": 20 }
 * }
 *
 * 모든 숫자는 `actual`·`assumptions`·`scenarios` 중 한 구역에만 있어야 합니다.
 * 최상위에 맨 숫자를 두면 `BASIS_UNDECLARED` 로 거부합니다(실제/가정 혼합 방지).
 */
export function validateRevenueFreedomDocument(input) {
  const errors = [];
  const warnings = [];
  let doc = input;
  if (typeof input === "string") {
    try {
      doc = JSON.parse(input);
    } catch (error) {
      return { ok: false, errors: [{ code: FREEDOM_ERROR.DOCUMENT_INVALID, path: "$", detail: "JSON 파싱 실패" }], warnings, data: null };
    }
  }
  if (!isPlainObject(doc)) {
    return { ok: false, errors: [{ code: FREEDOM_ERROR.DOCUMENT_INVALID, path: "$" }], warnings, data: null };
  }

  for (const [key, value] of Object.entries(doc)) {
    if (typeof value === "number") {
      errors.push({ code: FREEDOM_ERROR.BASIS_UNDECLARED, path: `$.${key}`, detail: value });
    }
  }

  const actualRaw = isPlainObject(doc.actual) ? doc.actual : {};
  const months = normalizeMonths(actualRaw.months, errors);
  const assumptionsRaw = isPlainObject(doc.assumptions) ? doc.assumptions : {};
  const assumptions = {};
  for (const key of ASSUMPTION_KEYS) {
    const value = assumptionsRaw[key] ?? null;
    if (value !== null && (!isFiniteNumber(value) || value < 0)) {
      errors.push({ code: FREEDOM_ERROR.AMOUNT_INVALID, path: `$.assumptions.${key}`, detail: value });
      assumptions[key] = null;
    } else {
      assumptions[key] = isFiniteNumber(value) ? value : null;
    }
  }

  const scenarios = {};
  const scenarioRaw = isPlainObject(doc.scenarios) ? doc.scenarios : {};
  for (const key of SCENARIO_ORDER) {
    const preset = SCENARIO_PRESETS[key];
    const given = isPlainObject(scenarioRaw[key]) ? scenarioRaw[key] : {};
    const merged = {
      monthlyGrowthPct: given.monthlyGrowthPct ?? preset.monthlyGrowthPct,
      monthlyCostIncrease: given.monthlyCostIncrease ?? preset.monthlyCostIncrease,
      hoursChangePct: given.hoursChangePct ?? preset.hoursChangePct,
      note: textOrNull(given.note) ?? preset.note,
      origin: given.monthlyGrowthPct !== undefined || given.monthlyCostIncrease !== undefined
        ? ORIGIN.ASSUMPTION
        : ORIGIN.ASSUMPTION
    };
    for (const field of ["monthlyGrowthPct", "monthlyCostIncrease", "hoursChangePct"]) {
      if (!isFiniteNumber(merged[field])) {
        errors.push({ code: FREEDOM_ERROR.SCENARIO_INVALID, path: `$.scenarios.${key}.${field}`, detail: merged[field] });
      }
    }
    scenarios[key] = Object.freeze(merged);
  }

  const targetsRaw = isPlainObject(doc.targets) ? doc.targets : {};
  const targets = Object.freeze({
    year: isFiniteNumber(targetsRaw.year) ? targetsRaw.year : FREEDOM_TARGET.year,
    monthlyNetProfit: isFiniteNumber(targetsRaw.monthlyNetProfit) ? targetsRaw.monthlyNetProfit : FREEDOM_TARGET.monthlyNetProfit,
    weeklyCoreHours: isFiniteNumber(targetsRaw.weeklyCoreHours) ? targetsRaw.weeklyCoreHours : FREEDOM_TARGET.weeklyCoreHours
  });
  if (targets.monthlyNetProfit !== FREEDOM_TARGET.monthlyNetProfit) {
    warnings.push({ code: "TARGET_DIFFERS", path: "$.targets.monthlyNetProfit", detail: targets.monthlyNetProfit });
  }

  const asOf = textOrNull(doc.asOf);
  if (asOf !== null && parseDateKey(asOf) === null) {
    errors.push({ code: FREEDOM_ERROR.DOCUMENT_INVALID, path: "$.asOf", detail: asOf });
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    data: Object.freeze({
      schemaVersion: textOrNull(doc.schemaVersion) ?? REVENUE_FREEDOM_MIN_VERSION,
      asOf,
      source: textOrNull(doc.source),
      actual: Object.freeze({ months: Object.freeze(months) }),
      assumptions: Object.freeze(assumptions),
      scenarios: Object.freeze(scenarios),
      targets
    })
  };
}

/** 월별 원장 → 꼬미 모듈이 먹는 `revenueCurrent` 모양. 상태가 confirmed 인 달만 기준으로 씁니다. */
export function revenueCurrentFromMonths(months) {
  const confirmed = months.filter(month => month.state === "confirmed");
  const basis = (confirmed.length > 0 ? confirmed : months).slice(-3);
  if (basis.length === 0) {
    return Object.freeze({ revenueCurrent: Object.freeze({ status: "unconfirmed" }), revenuePrevious: null, basisMonths: Object.freeze([]) });
  }
  const netOf = month => (isFiniteNumber(month.netProfit)
    ? month.netProfit
    : isFiniteNumber(month.revenue) && isFiniteNumber(month.directCost) && isFiniteNumber(month.commonCost)
      ? month.revenue - month.directCost - month.commonCost
      : null);
  const valueOf = (month, key) => (key === "netProfit" ? netOf(month) : month[key]);
  const avg = key => {
    const values = basis.map(month => valueOf(month, key)).filter(isFiniteNumber);
    if (values.length === 0) return null;
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  };
  const latest = basis[basis.length - 1];
  const previous = basis.length > 1 ? basis[basis.length - 2] : null;
  const stamp = `${basis[0].period}~${latest.period}`;
  const make = month => Object.freeze({
    status: "connected",
    month: stamp,
    actualAmount: round(month.revenue, 0),
    netProfit: round(netOf(month), 0),
    recurringRevenue: isFiniteNumber(month.recurringRevenue) ? round(month.recurringRevenue, 0) : null,
    byIncomeType: Object.freeze({
      business: round(netOf(month), 0),
      earned: isFiniteNumber(month.employmentIncome) ? round(month.employmentIncome, 0) : null,
      investment: null
    }),
    byChannel: Object.freeze([]),
    revenueBasis: "net_profit"
  });
  return Object.freeze({
    revenueCurrent: make({
      revenue: avg("revenue"),
      netProfit: avg("netProfit"),
      recurringRevenue: avg("recurringRevenue"),
      employmentIncome: avg("employmentIncome")
    }),
    revenuePrevious: previous ? make(previous) : null,
    basisMonths: Object.freeze(basis.map(month => month.period))
  });
}

/* ------------------------------------------------------------------ *
 * 시나리오 계산 — 단순·설명 가능한 월 선형 모델
 * net(t) = net0 × (1 + growth/100)^t − costIncrease × t
 * ------------------------------------------------------------------ */

export function projectScenario({ net0, startHours, scenario, months = 60, target = FREEDOM_TARGET.monthlyNetProfit, weeklyTarget = FREEDOM_TARGET.weeklyCoreHours, basis = ORIGIN.ACTUAL }) {
  if (!isFiniteNumber(net0)) {
    return Object.freeze({
      ok: false,
      state: METRIC_STATE.NOT_CONNECTED,
      label: "미연동",
      reason: "월 사업 순이익 기준값이 없어 시나리오를 계산하지 않습니다.",
      basis,
      timeline: Object.freeze([]),
      reachedMonth: null
    });
  }
  const growth = scenario.monthlyGrowthPct ?? 0;
  const costIncrease = scenario.monthlyCostIncrease ?? 0;
  const hoursChangePct = scenario.hoursChangePct ?? 0;
  const timeline = [];
  let reachedMonth = null;
  let monthAtWeeklyTarget = null;
  for (let t = 0; t <= months; t += 1) {
    const net = net0 * ((1 + growth / 100) ** t) - costIncrease * t;
    const hours = isFiniteNumber(startHours) ? startHours * ((1 + hoursChangePct / 100) ** t) : null;
    const weekly = isFiniteNumber(hours) ? hours / 4.345 : null;
    if (reachedMonth === null && net >= target) reachedMonth = t;
    if (monthAtWeeklyTarget === null && isFiniteNumber(weekly) && weekly <= weeklyTarget) monthAtWeeklyTarget = t;
    if (t % 6 === 0 || t === months) {
      timeline.push(Object.freeze({
        month: t,
        netProfit: round(net, 0),
        monthlyHours: isFiniteNumber(hours) ? round(hours, 1) : null,
        weeklyHours: isFiniteNumber(weekly) ? round(weekly, 2) : null,
        hourlyProfit: isFiniteNumber(hours) && hours > 0 ? round(net / hours, 0) : null,
        reached: net >= target
      }));
    }
  }
  const end = timeline[timeline.length - 1];
  return Object.freeze({
    ok: true,
    state: METRIC_STATE.OK,
    basis,
    assumptions: Object.freeze({
      startNetProfit: net0,
      monthlyGrowthPct: growth,
      monthlyCostIncrease: costIncrease,
      hoursChangePct,
      startMonthlyHours: isFiniteNumber(startHours) ? round(startHours, 1) : null,
      months,
      target,
      note: SCENARIO_ASSUMPTION_NOTICE
    }),
    timeline: Object.freeze(timeline),
    reachedMonth,
    reachedAt: reachedMonth === null ? null : monthKeyFrom(months, reachedMonth),
    weekTargetMonth: monthAtWeeklyTarget,
    endNetProfit: end?.netProfit ?? null,
    endHourlyProfit: end?.hourlyProfit ?? null,
    shortfall: reachedMonth === null ? round(target - (end?.netProfit ?? 0), 0) : 0
  });
}

function monthKeyFrom(_months, offset) {
  const base = new Date(Date.parse(`${kstDateKey(Date.now())}T00:00:00Z`));
  const target = new Date(base.getTime() + offset * 30 * 86400000);
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, "0")}`;
}

/* ------------------------------------------------------------------ *
 * 전체 시뮬레이션
 * ------------------------------------------------------------------ */

/**
 * @param {object} context
 *  revenueFreedom  validateRevenueFreedomDocument().data 또는 원문
 *  months          월별 원장(직접 주입). revenueFreedom.actual.months 보다 우선.
 *  revenueCurrent  이미 정규화된 daily-ops revenue 모양
 *  mandalartGoals  [{ target }] — 꼬미 모듈이 첫 양수 target 을 목표로 씀
 *  livingExpenseMonthly / targetSalaryMonthly / hoursWorkedMonthly / weeklyCoreHours / simulatedBusinessNet
 *  scenarios       { conservative: {...}, ... } 덮어쓰기
 *  target          { monthlyNetProfit, weeklyCoreHours }
 *  scope           "owner" | "viewer" — 금액 노출 여부
 */
export function buildFreedomSimulation(context = {}) {
  let document = null;
  let documentErrors = [];
  if (context.revenueFreedom !== undefined && context.revenueFreedom !== null) {
    const parsed = validateRevenueFreedomDocument(context.revenueFreedom);
    document = parsed.data;
    documentErrors = parsed.errors;
  }

  const months = Array.isArray(context.months) && context.months.length > 0
    ? normalizeMonths(context.months, documentErrors)
    : document?.actual?.months ?? [];
  const fromMonths = revenueCurrentFromMonths(months);
  const revenueCurrent = context.revenueCurrent ?? fromMonths.revenueCurrent;
  const revenuePrevious = context.revenuePrevious ?? fromMonths.revenuePrevious;

  const fileAssumptions = document?.assumptions ?? {};
  const assumptionsIn = {
    targetSalaryMonthly: firstNumber(context.targetSalaryMonthly, fileAssumptions.targetSalaryMonthly),
    livingExpenseMonthly: firstNumber(context.livingExpenseMonthly, fileAssumptions.livingExpenseMonthly),
    hoursWorkedMonthly: firstNumber(context.hoursWorkedMonthly, fileAssumptions.hoursWorkedMonthly,
      isFiniteNumber(context.weeklyCoreHours) ? context.weeklyCoreHours * 4.345 : null,
      isFiniteNumber(fileAssumptions.weeklyCoreHours) ? fileAssumptions.weeklyCoreHours * 4.345 : null),
    simulatedBusinessNet: firstNumber(context.simulatedBusinessNet, fileAssumptions.simulatedBusinessNet)
  };

  const delegated = calculateFreedomMetrics({
    revenueCurrent,
    mandalartGoals: context.mandalartGoals ?? [],
    assumptions: assumptionsIn
  });

  const owner = context.scope !== "viewer";
  const net = delegated.calculated.businessNetProfit;
  const recurring = delegated.calculated.recurringRevenue;
  const sales = isFiniteNumber(revenueCurrent?.actualAmount) ? revenueCurrent.actualAmount : null;
  const targetNet = firstNumber(context.target?.monthlyNetProfit, document?.targets?.monthlyNetProfit, FREEDOM_TARGET.monthlyNetProfit);
  const targetWeekly = firstNumber(context.target?.weeklyCoreHours, document?.targets?.weeklyCoreHours, FREEDOM_TARGET.weeklyCoreHours);

  const rates = Object.freeze({
    salaryReplacement: owner ? delegated.calculated.salaryReplacementRate : null,
    livingCoverage: owner ? delegated.calculated.livingExpenseCoverageRate : null,
    targetAchievement: isFiniteNumber(net) ? percent(net, targetNet) : null,
    recurringShare: isFiniteNumber(recurring) && isFiniteNumber(sales) ? percent(recurring, sales) : null,
    hourlyProfit: delegated.calculated.hourlyProfit
  });

  const scenarioInput = {
    ...(document?.scenarios ?? {}),
    ...(isPlainObject(context.scenarios) ? context.scenarios : {})
  };
  const scenarios = {};
  const basisForScenario = delegated.dataBasis === "actual"
    ? ORIGIN.ACTUAL
    : delegated.dataBasis === "assumptions_only" ? ORIGIN.ASSUMPTION : ORIGIN.DERIVED;
  for (const key of SCENARIO_ORDER) {
    const preset = SCENARIO_PRESETS[key];
    const given = isPlainObject(scenarioInput[key]) ? scenarioInput[key] : {};
    scenarios[key] = Object.freeze({
      key,
      label: SCENARIO_LABEL[key],
      origin: ORIGIN.ASSUMPTION,
      projection: projectScenario({
        net0: net,
        startHours: assumptionsIn.hoursWorkedMonthly,
        scenario: {
          monthlyGrowthPct: given.monthlyGrowthPct ?? preset.monthlyGrowthPct,
          monthlyCostIncrease: given.monthlyCostIncrease ?? preset.monthlyCostIncrease,
          hoursChangePct: given.hoursChangePct ?? preset.hoursChangePct
        },
        target: targetNet,
        weeklyTarget: targetWeekly,
        basis: basisForScenario
      })
    });
  }

  const weeklyCoreHours = isFiniteNumber(assumptionsIn.hoursWorkedMonthly)
    ? round(assumptionsIn.hoursWorkedMonthly / 4.345, 1)
    : null;

  const anyAssumption = Object.values(assumptionsIn).some(isFiniteNumber);
  const dataBasis = delegated.dataBasis === "assumptions_only" && !anyAssumption
    ? "not_connected"
    : delegated.dataBasis;

  const netBasis = isFiniteNumber(delegated.actual.businessNetProfit)
    ? ORIGIN.ACTUAL
    : isFiniteNumber(delegated.assumptions.simulatedBusinessNet) ? ORIGIN.ASSUMPTION : null;

  const metric = (value, label, extra = {}) => (isFiniteNumber(value)
    ? Object.freeze({ value, state: METRIC_STATE.OK, label, ...extra })
    : Object.freeze({ value: null, state: METRIC_STATE.NOT_CONNECTED, label, ...extra }));

  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: "VILLAGE-NIGHT-G",
    delegatedTo: DELEGATED_TO,
    dataIntegration: revenueCurrent?.status === "connected" ? LINK.CONNECTED : LINK.NOT_CONNECTED,
    dataBasis,
    dataBasisLabel: dataBasis === "not_connected"
      ? "미연동 — 실제값도 가정값도 없습니다"
      : dataBasis === "actual"
        ? "실제값"
        : dataBasis === "actual_and_assumptions" ? "실제값 + 가정값" : "가정값만",
    dataPeriods: Object.freeze(fromMonths.basisMonths),
    revenueFreedom: Object.freeze({
      provided: document !== null,
      status: document !== null ? (documentErrors.length === 0 ? "parsed" : "parsed_with_errors") : "not_provided",
      asOf: document?.asOf ?? null,
      source: document?.source ?? null,
      errors: Object.freeze(documentErrors)
    }),
    actual: Object.freeze({ ...delegated.actual }),
    assumptions: Object.freeze({ ...delegated.assumptions }),
    metrics: Object.freeze({
      monthlyNetProfit: metric(net, "월 사업 순이익", { basis: netBasis }),
      salaryReplacement: metric(rates.salaryReplacement, "월급 대체율", { unit: "%" }),
      livingCoverage: metric(rates.livingCoverage, "생활비 충당률", { unit: "%" }),
      recurringShare: metric(rates.recurringShare, "반복 수익 비중", { unit: "%" }),
      hourlyProfit: metric(rates.hourlyProfit, "시간당 수익", { unit: "원" }),
      targetAchievement: metric(rates.targetAchievement, "2031 목표 달성률", { unit: "%", target: targetNet }),
      weeklyCoreHours: metric(weeklyCoreHours, "주 핵심 업무 시간", { unit: "시간", target: targetWeekly })
    }),
    targets: Object.freeze({ year: document?.targets?.year ?? FREEDOM_TARGET.year, monthlyNetProfit: targetNet, weeklyCoreHours: targetWeekly }),
    scenarios: Object.freeze(scenarios),
    scenarioOrder: SCENARIO_ORDER,
    notice: SCENARIO_ASSUMPTION_NOTICE,
    privacy: Object.freeze({ amountsVisible: owner, scope: owner ? "owner" : "viewer" })
  });
}

function firstNumber(...values) {
  for (const value of values) if (isFiniteNumber(value)) return value;
  return null;
}

/** 공개 투영 — 금액·비율 없이 상태와 개수만. */
export function buildFreedomPublicView(view) {
  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: "VILLAGE-NIGHT-G",
    dataIntegration: view.dataIntegration,
    dataBasis: view.dataBasis,
    scenarioKeys: view.scenarioOrder,
    scenarioStates: Object.freeze(Object.fromEntries(
      view.scenarioOrder.map(key => [key, view.scenarios[key].projection.state])
    )),
    metricKeys: Object.freeze(Object.keys(view.metrics)),
    valuesExposed: false
  });
}
