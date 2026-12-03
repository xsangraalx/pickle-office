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
 *   꼬미 V1.2 형식(`year2026` + `freedom2027Base`) 자동 인식·정규화
 *
 * 규칙
 *  - 값이 없으면 0 이 아니라 null + `미연동` 입니다(꼬미 모듈과 같은 원칙).
 *  - 실제값과 가정값을 섞어 하나의 숫자로 부르지 않습니다. 화면에도 `basis` 를 같이 냅니다.
 *  - 확인되지 않은 수치를 채우지 않습니다. 비어 있으면 비었다고 말합니다.
 *  - V1.2 의 `year2026.actual` 은 근로+금융+사업 **총액**이라 순이익이 아닙니다.
 *    월 순이익으로 옮기지 않고, 확인되지 않은 비용·반복 수익은 null 로 남깁니다.
 *  - 파일이 이미 계산해 둔 비율(충당률)은 재계산하지 않고 `fileMetrics` 로 따로 냅니다
 *    (정의가 다를 수 있어 이 모듈의 지표와 섞지 않습니다).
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

export const SCHEMA_VERSION = "1.1.0";
export const DELEGATED_TO = "integration/daily-ops/freedom-simulator.mjs#calculateFreedomMetrics";
export const REVENUE_FREEDOM_MIN_VERSION = "1.0.0";
export const REVENUE_FREEDOM_V12_VERSION = "1.2.0";

/** `revenue-freedom.json` 이 받는 두 가지 문서 형식. 형식은 자동으로 알아냅니다. */
export const REVENUE_FREEDOM_FORMAT = Object.freeze({
  NIGHT_G: "night_g_1_0",
  KKOMI_V12: "kkomi_v1_2"
});

export const REVENUE_FREEDOM_FORMAT_LABEL = Object.freeze({
  [REVENUE_FREEDOM_FORMAT.NIGHT_G]: "VILLAGE-NIGHT-G 표준(actual·assumptions)",
  [REVENUE_FREEDOM_FORMAT.KKOMI_V12]: "꼬미 V1.2(year2026·freedom2027Base)"
});

export const FREEDOM_ERROR = Object.freeze({
  DOCUMENT_INVALID: "REVENUE_FREEDOM_DOCUMENT_INVALID",
  MONTH_INVALID: "REVENUE_FREEDOM_MONTH_INVALID",
  MONTH_DUPLICATE: "REVENUE_FREEDOM_MONTH_DUPLICATE",
  AMOUNT_INVALID: "REVENUE_FREEDOM_AMOUNT_INVALID",
  BASIS_UNDECLARED: "REVENUE_FREEDOM_BASIS_UNDECLARED",
  SCENARIO_INVALID: "REVENUE_FREEDOM_SCENARIO_INVALID",
  NOT_PROVIDED: "REVENUE_FREEDOM_NOT_PROVIDED"
});

/** 값이 null 인 이유 — 오류가 아니라 "확인되지 않았다"는 경고입니다. */
export const FREEDOM_WARNING = Object.freeze({
  V12_TOTAL_NOT_NET: "REVENUE_FREEDOM_V12_TOTAL_NOT_NET",
  V12_MONTHS_NOT_SEPARATED: "REVENUE_FREEDOM_V12_MONTHS_NOT_SEPARATED",
  V12_COMPONENT_EXCEEDS_TOTAL: "REVENUE_FREEDOM_V12_COMPONENT_EXCEEDS_TOTAL",
  V12_BASE_GOAL_NOT_NET: "REVENUE_FREEDOM_V12_BASE_GOAL_NOT_NET",
  V12_EXPLICIT_OVERRIDES: "REVENUE_FREEDOM_V12_EXPLICIT_OVERRIDES",
  V12_EMPTY: "REVENUE_FREEDOM_V12_EMPTY"
});

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const AMOUNT_KEYS = ["revenue", "directCost", "commonCost", "employmentIncome", "recurringRevenue"];
const ASSUMPTION_KEYS = ["livingExpenseMonthly", "targetSalaryMonthly", "hoursWorkedMonthly", "weeklyCoreHours", "simulatedBusinessNet"];
const V12_YEAR_FIELDS = Object.freeze(["goal", "actual", "rate", "novActual", "decActual", "earnedIncome", "investmentIncome", "expectedRevenue", "confirmedRevenue", "actualDeposit"]);
const V12_BASE_FIELDS = Object.freeze(["baseBusinessNetGoal", "livingPlusFixed", "coverageRateExcludingBrand", "recent3mCoverageRate"]);
const V12_NOTE_TOTAL = "근로소득·금융소득·사업 수익의 합계입니다. 순이익이 아니며 비용·반복 수익은 이 파일에 없습니다.";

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
 * 문서 형식 판별 — 문자열(JSON)도 받습니다.
 *  - `year2026` 또는 `freedom2027Base` 객체가 있으면 꼬미 V1.2
 *  - 아니면 VILLAGE-NIGHT-G 표준(actual·assumptions)
 * 판별할 수 없으면 null.
 */
export function detectRevenueFreedomFormat(input) {
  let doc = input;
  if (typeof input === "string") {
    try {
      doc = JSON.parse(input);
    } catch (error) {
      return null;
    }
  }
  if (!isPlainObject(doc)) return null;
  if (isPlainObject(doc.year2026) || isPlainObject(doc.freedom2027Base)) {
    return REVENUE_FREEDOM_FORMAT.KKOMI_V12;
  }
  return REVENUE_FREEDOM_FORMAT.NIGHT_G;
}

function readDeclaredAmounts(raw, path, fields, errors) {
  const out = {};
  for (const field of fields) {
    const value = raw[field] ?? null;
    if (value !== null && (!isFiniteNumber(value) || value < 0)) {
      errors.push({ code: FREEDOM_ERROR.AMOUNT_INVALID, path: `${path}.${field}`, detail: value });
      out[field] = null;
    } else {
      out[field] = isFiniteNumber(value) ? value : null;
    }
  }
  return out;
}

/**
 * 꼬미 V1.2 문서(`year2026` + `freedom2027Base`) 해석.
 *
 * 여기서 지키는 것
 *  - `year2026.actual` 은 근로+금융+사업 **총액**입니다. 순이익도, 사업 매출도 아닙니다.
 *    그래서 월별 원장으로 나눠 넣지 않고 참고값(`reference`)으로만 둡니다.
 *  - `novActual`·`decActual` 도 같은 총액 기준이라 소득 구분·비용이 없습니다.
 *    월 순이익을 만들 재료가 아니므로 `actual.months` 를 합성하지 않습니다.
 *  - `baseBusinessNetGoal` 은 2027 기준 **목표값**입니다. 현재 순이익이나 시뮬레이션
 *    기준값(`simulatedBusinessNet`)으로 바꾸지 않습니다.
 *  - `livingPlusFixed` 만 `livingExpenseMonthly` 기준값으로 매핑합니다(생활비 충당률의 분모).
 *  - 파일이 이미 계산해 둔 충당률은 재계산하지 않고 `fileMetrics` 로만 전달합니다.
 */
function normalizeV12Document(doc, errors, warnings) {
  const yearRaw = isPlainObject(doc.year2026) ? doc.year2026 : {};
  const baseRaw = isPlainObject(doc.freedom2027Base) ? doc.freedom2027Base : {};
  const year = readDeclaredAmounts(yearRaw, "$.year2026", V12_YEAR_FIELDS, errors);
  const base = readDeclaredAmounts(baseRaw, "$.freedom2027Base", V12_BASE_FIELDS, errors);

  if (V12_YEAR_FIELDS.every(key => year[key] === null) && V12_BASE_FIELDS.every(key => base[key] === null)) {
    warnings.push({ code: FREEDOM_WARNING.V12_EMPTY, path: "$", detail: "year2026·freedom2027Base 에 읽을 값이 없습니다." });
  }

  warnings.push({
    code: FREEDOM_WARNING.V12_TOTAL_NOT_NET,
    path: "$.year2026.actual",
    detail: "연간 총액(근로+금융+사업)은 순이익이 아니므로 월 순이익으로 쓰지 않습니다."
  });
  if (year.novActual !== null || year.decActual !== null) {
    warnings.push({
      code: FREEDOM_WARNING.V12_MONTHS_NOT_SEPARATED,
      path: "$.year2026.novActual",
      detail: "월 값도 소득 구분·비용이 없어 월별 순이익을 만들지 않습니다(null 유지)."
    });
  }

  let businessRevenueRemainder = null;
  if (isFiniteNumber(year.actual) && isFiniteNumber(year.earnedIncome) && isFiniteNumber(year.investmentIncome)) {
    const remainder = year.actual - year.earnedIncome - year.investmentIncome;
    if (remainder >= 0) {
      businessRevenueRemainder = Object.freeze({
        value: round(remainder, 0),
        basis: ORIGIN.DERIVED,
        label: "사업 매출 차액(참고)",
        note: "연간 총액에서 근로소득·금융소득을 뺀 차액입니다. 비용이 확인되지 않아 순이익이 아니며, 이 모듈은 이 값을 계산에 쓰지 않습니다."
      });
    } else {
      warnings.push({
        code: FREEDOM_WARNING.V12_COMPONENT_EXCEEDS_TOTAL,
        path: "$.year2026",
        detail: `근로소득+금융소득(${year.earnedIncome + year.investmentIncome})이 총액(${year.actual})보다 큽니다. 차액을 만들지 않았습니다.`
      });
    }
  }

  const rateValue = isFiniteNumber(year.rate)
    ? year.rate
    : (isFiniteNumber(year.actual) && isFiniteNumber(year.goal) && year.goal > 0 ? percent(year.actual, year.goal) : null);

  if (isFiniteNumber(base.baseBusinessNetGoal)) {
    warnings.push({
      code: FREEDOM_WARNING.V12_BASE_GOAL_NOT_NET,
      path: "$.freedom2027Base.baseBusinessNetGoal",
      detail: "2027 기준 목표값입니다. 현재 사업 순이익·시뮬레이션 기준값으로 쓰지 않습니다."
    });
  }

  const reference = Object.freeze({
    format: REVENUE_FREEDOM_FORMAT.KKOMI_V12,
    formatLabel: REVENUE_FREEDOM_FORMAT_LABEL[REVENUE_FREEDOM_FORMAT.KKOMI_V12],
    year2026: Object.freeze({
      ...year,
      rate: rateValue,
      rateSource: isFiniteNumber(year.rate) ? "file" : (rateValue === null ? null : "derived"),
      businessRevenueRemainder,
      basis: ORIGIN.ACTUAL,
      label: "2026 연간 누계",
      note: V12_NOTE_TOTAL
    }),
    freedom2027Base: Object.freeze({
      baseBusinessNetGoal: Object.freeze({
        value: base.baseBusinessNetGoal,
        basis: ORIGIN.GOAL,
        label: "2027 기준 사업 순이익 목표",
        note: "현재 사업 순이익이 아니라 2027 기준 목표값입니다. 시뮬레이션 기준값으로 쓰지 않습니다."
      }),
      livingPlusFixed: Object.freeze({
        value: base.livingPlusFixed,
        basis: ORIGIN.ASSUMPTION,
        label: "2027 생활비+고정비 기준값",
        note: "생활비 충당률의 분모로 쓰는 기준값입니다(가정값)."
      }),
      coverageRateExcludingBrand: Object.freeze({
        value: base.coverageRateExcludingBrand,
        unit: "%",
        basis: ORIGIN.ACTUAL,
        label: "생활비 충당률(브랜드 제외)",
        note: "파일(꼬미)이 계산한 값입니다. 브랜드를 제외한 기준이라 이 모듈의 생활비 충당률과 정의가 다릅니다."
      }),
      recent3mCoverageRate: Object.freeze({
        value: base.recent3mCoverageRate,
        unit: "%",
        basis: ORIGIN.ACTUAL,
        label: "최근 3개월 생활비 충당률",
        note: "파일(꼬미)이 계산한 값입니다."
      }),
      basis: ORIGIN.ACTUAL,
      label: "2027 기준값"
    })
  });

  const mapping = Object.freeze([
    Object.freeze({ target: "reference.year2026", source: "year2026", basis: ORIGIN.ACTUAL, applied: true, note: "연간 누계는 참고값으로만 냅니다. 순이익이 아닙니다." }),
    Object.freeze({ target: "assumptions.livingExpenseMonthly", source: "freedom2027Base.livingPlusFixed", basis: ORIGIN.ASSUMPTION, applied: isFiniteNumber(base.livingPlusFixed), note: "생활비+고정비 기준값을 충당률 분모로 씁니다." }),
    Object.freeze({ target: "reference.freedom2027Base.baseBusinessNetGoal", source: "freedom2027Base.baseBusinessNetGoal", basis: ORIGIN.GOAL, applied: false, note: "참고 목표값입니다. 현재 순이익·시뮬레이션 기준값으로 쓰지 않습니다." }),
    Object.freeze({ target: "fileMetrics.coverageExcludingBrand", source: "freedom2027Base.coverageRateExcludingBrand", basis: ORIGIN.ACTUAL, applied: false, note: "파일 계산값을 그대로 냅니다. 재계산하지 않습니다." }),
    Object.freeze({ target: "fileMetrics.recent3mCoverage", source: "freedom2027Base.recent3mCoverageRate", basis: ORIGIN.ACTUAL, applied: false, note: "파일 계산값을 그대로 냅니다. 재계산하지 않습니다." }),
    Object.freeze({ target: null, source: "year2026.actual", basis: ORIGIN.ACTUAL, applied: false, note: "근로+금융+사업 총액입니다. 월 순이익·사업 매출로 옮기지 않습니다." }),
    Object.freeze({ target: null, source: "year2026.novActual·decActual", basis: ORIGIN.ACTUAL, applied: false, note: "소득 구분·비용이 없어 월별 순이익을 만들지 않습니다(null 유지)." }),
    Object.freeze({ target: null, source: "year2026.actualDeposit", basis: ORIGIN.ACTUAL, applied: false, note: "연간 입금액입니다. 월별 매출로 옮기지 않습니다." })
  ]);

  return Object.freeze({ reference, mapping, livingExpenseMonthly: base.livingPlusFixed });
}

/**
 * `revenue-freedom.json` 검증·정규화. 두 형식을 모두 받습니다.
 *
 * 형식 1 — VILLAGE-NIGHT-G 표준(권장)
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
 * 형식 2 — 꼬미 V1.2 (자동 인식)
 * {
 *   "year2026": { goal, actual, rate, novActual, decActual, earnedIncome, investmentIncome, expectedRevenue, confirmedRevenue, actualDeposit },
 *   "freedom2027Base": { baseBusinessNetGoal, livingPlusFixed, coverageRateExcludingBrand, recent3mCoverageRate }
 * }
 *   → `livingPlusFixed` 만 `assumptions.livingExpenseMonthly` 로 매핑합니다.
 *     나머지는 `reference`/`fileMetrics` 로만 내고 계산에 섞지 않습니다.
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

  const format = detectRevenueFreedomFormat(doc);
  const v12 = format === REVENUE_FREEDOM_FORMAT.KKOMI_V12 ? normalizeV12Document(doc, errors, warnings) : null;

  const actualRaw = isPlainObject(doc.actual) ? doc.actual : {};
  const months = normalizeMonths(actualRaw.months, errors);
  const assumptionsRaw = isPlainObject(doc.assumptions) ? doc.assumptions : {};
  if (v12 && Object.keys(assumptionsRaw).length > 0) {
    warnings.push({
      code: FREEDOM_WARNING.V12_EXPLICIT_OVERRIDES,
      path: "$.assumptions",
      detail: "V1.2 형식에 명시된 assumptions 가 있으면 그 값을 우선합니다."
    });
  }
  const assumptions = {};
  for (const key of ASSUMPTION_KEYS) {
    const declared = assumptionsRaw[key] ?? null;
    const fallback = declared === null && v12 && key === "livingExpenseMonthly" ? v12.livingExpenseMonthly : null;
    const value = declared ?? fallback;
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
    format,
    errors,
    warnings,
    data: Object.freeze({
      schemaVersion: textOrNull(doc.schemaVersion) ?? (format === REVENUE_FREEDOM_FORMAT.KKOMI_V12 ? REVENUE_FREEDOM_V12_VERSION : REVENUE_FREEDOM_MIN_VERSION),
      format,
      formatLabel: REVENUE_FREEDOM_FORMAT_LABEL[format],
      asOf,
      source: textOrNull(doc.source),
      actual: Object.freeze({ months: Object.freeze(months) }),
      assumptions: Object.freeze(assumptions),
      scenarios: Object.freeze(scenarios),
      targets,
      reference: v12?.reference ?? null,
      mapping: v12?.mapping ?? Object.freeze([])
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
  let documentWarnings = [];
  if (context.revenueFreedom !== undefined && context.revenueFreedom !== null) {
    const parsed = validateRevenueFreedomDocument(context.revenueFreedom);
    document = parsed.data;
    documentErrors = parsed.errors;
    documentWarnings = parsed.warnings;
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

  /* 파일이 이미 계산해 둔 비율 — 재계산하지 않고 그대로 전달합니다(정의가 다를 수 있음). */
  const fileReference = document?.reference ?? null;
  const fileBase = fileReference?.freedom2027Base ?? null;
  const fileMetric = (entry, label, extra = {}, requireOwner = false) => {
    const allowed = isFiniteNumber(entry?.value) && (!requireOwner || owner);
    if (allowed) {
      return Object.freeze({ value: entry.value, state: METRIC_STATE.OK, label, basis: entry.basis, ...extra });
    }
    return Object.freeze({
      value: null,
      state: METRIC_STATE.NOT_CONNECTED,
      label,
      basis: entry?.basis ?? null,
      ...(requireOwner && !owner ? { restricted: true } : {}),
      ...extra
    });
  };
  const fileMetrics = Object.freeze({
    yearAchievementRate: fileMetric(
      fileReference?.year2026 ? { value: fileReference.year2026.rate, basis: fileReference.year2026.basis } : null,
      "2026 연간 달성률",
      { unit: "%", source: "year2026.rate" }
    ),
    coverageExcludingBrand: fileMetric(fileBase?.coverageRateExcludingBrand, "생활비 충당률(브랜드 제외)", { source: "freedom2027Base.coverageRateExcludingBrand" }, true),
    recent3mCoverage: fileMetric(fileBase?.recent3mCoverageRate, "최근 3개월 생활비 충당률", { source: "freedom2027Base.recent3mCoverageRate" }, true)
  });

  const metrics = Object.freeze({
    monthlyNetProfit: metric(net, "월 사업 순이익", { basis: netBasis }),
    salaryReplacement: metric(rates.salaryReplacement, "월급 대체율", { unit: "%" }),
    livingCoverage: metric(rates.livingCoverage, "생활비 충당률", { unit: "%" }),
    recurringShare: metric(rates.recurringShare, "반복 수익 비중", { unit: "%" }),
    hourlyProfit: metric(rates.hourlyProfit, "시간당 수익", { unit: "원" }),
    targetAchievement: metric(rates.targetAchievement, "2031 목표 달성률", { unit: "%", target: targetNet }),
    weeklyCoreHours: metric(weeklyCoreHours, "주 핵심 업무 시간", { unit: "시간", target: targetWeekly })
  });

  /* 비어 있는 지표는 왜 비었는지 같이 냅니다(0 으로 채우지 않았다는 것을 화면이 설명할 수 있게). */
  const isV12 = document?.format === REVENUE_FREEDOM_FORMAT.KKOMI_V12;
  const noNet = isV12
    ? "V1.2 파일에는 월 사업 순이익이 없습니다(연간 총액만 있고 비용이 없습니다)."
    : "월 사업 순이익 기준값이 없습니다.";
  const gapReason = {
    monthlyNetProfit: noNet,
    salaryReplacement: isFiniteNumber(assumptionsIn.targetSalaryMonthly) ? noNet : "월급 목표액(가정값)이 없습니다.",
    livingCoverage: isFiniteNumber(assumptionsIn.livingExpenseMonthly) ? noNet : "생활비 기준값이 없습니다.",
    recurringShare: "반복 수익이 확인되지 않았습니다.",
    hourlyProfit: isFiniteNumber(assumptionsIn.hoursWorkedMonthly) ? noNet : "월 핵심 업무 시간이 없습니다.",
    weeklyCoreHours: "주 핵심 업무 시간이 없습니다."
  };
  const gaps = Object.freeze(Object.keys(gapReason)
    .filter(key => !isFiniteNumber(metrics[key].value))
    .map(key => Object.freeze({ metric: key, label: metrics[key].label, reason: gapReason[key] })));

  const revenueConnected = revenueCurrent?.status === "connected";
  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: "VILLAGE-NIGHT-G",
    delegatedTo: DELEGATED_TO,
    dataIntegration: revenueConnected ? LINK.CONNECTED : (document !== null ? LINK.PARTIAL : LINK.NOT_CONNECTED),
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
      format: document?.format ?? null,
      formatLabel: document?.formatLabel ?? null,
      asOf: document?.asOf ?? null,
      source: document?.source ?? null,
      errors: Object.freeze(documentErrors),
      warnings: Object.freeze(documentWarnings),
      mapping: document?.mapping ?? Object.freeze([])
    }),
    reference: fileReference,
    fileMetrics,
    actual: Object.freeze({ ...delegated.actual }),
    assumptions: Object.freeze({ ...delegated.assumptions }),
    metrics,
    gaps,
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
    fileMetricKeys: Object.freeze(Object.keys(view.fileMetrics)),
    format: view.revenueFreedom?.format ?? null,
    valuesExposed: false
  });
}
