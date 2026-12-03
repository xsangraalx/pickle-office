/**
 * VILLAGE-NIGHT-G | 경제적 자유 시뮬레이터 검사
 * 사용: node tests/strategy/freedom.test.mjs
 *
 * 확인하는 것
 *  - 꼬미 K3 계산을 그대로 쓰는가
 *  - 실제값·가정값이 섞이지 않는가
 *  - 6개 지표 + 3개 시나리오가 값 없으면 null 로 남는가
 *  - revenue-freedom.json 검증이 출처 미표기 숫자를 거부하는가
 *  - 꼬미 V1.2(year2026·freedom2027Base) 형식을 자동 인식·정규화하는가
 *  - V1.2의 연간 총액을 순이익으로 오인하지 않는가
 *
 * 이 파일의 모든 숫자는 합성값입니다(비공개 실제 수치 아님).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  DELEGATED_TO,
  FREEDOM_ERROR,
  FREEDOM_WARNING,
  REVENUE_FREEDOM_FORMAT,
  buildFreedomPublicView,
  buildFreedomSimulation,
  detectRevenueFreedomFormat,
  projectScenario,
  revenueCurrentFromMonths,
  validateRevenueFreedomDocument
} from "../../modules/strategy/freedom.mjs";
import { calculateFreedomMetrics } from "../../integration/daily-ops/freedom-simulator.mjs";
import { ORIGIN, SCENARIO_ORDER } from "../../modules/strategy/constants.mjs";

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log("PASS", name);
}

const months = [
  { period: "2026-09", revenue: 4_000_000, directCost: 1_000_000, commonCost: 300_000, employmentIncome: 0, recurringRevenue: 500_000, state: "confirmed" },
  { period: "2026-10", revenue: 3_000_000, directCost: 800_000, commonCost: 300_000, employmentIncome: 0, recurringRevenue: 400_000, state: "confirmed" },
  { period: "2026-11", revenue: 5_000_000, directCost: 1_200_000, commonCost: 300_000, employmentIncome: 0, recurringRevenue: 600_000, state: "confirmed" }
];

const assumptions = {
  livingExpenseMonthly: 2_500_000,
  targetSalaryMonthly: 4_000_000,
  hoursWorkedMonthly: 86.9
};

test("꼬미 K3 모듈을 그대로 위임해 쓴다", () => {
  assert.match(DELEGATED_TO, /freedom-simulator\.mjs#calculateFreedomMetrics/);
  const delegated = calculateFreedomMetrics({
    revenueCurrent: { status: "connected", netProfit: 2_000_000 },
    assumptions
  });
  assert.equal(delegated.calculated.salaryReplacementRate, 50);
  assert.equal(delegated.calculated.livingExpenseCoverageRate, 80);
  assert.equal(delegated.calculated.hourlyProfit, 23_015);
});

test("값이 없으면 전부 null + 미연동 (0원 처리 금지)", () => {
  const view = buildFreedomSimulation({});
  assert.equal(view.dataBasis, "not_connected");
  assert.equal(view.metrics.monthlyNetProfit.value, null);
  assert.equal(view.metrics.salaryReplacement.value, null);
  assert.equal(view.metrics.livingCoverage.value, null);
  assert.equal(view.metrics.targetAchievement.value, null);
  assert.equal(view.metrics.recurringShare.value, null);
  assert.equal(view.metrics.hourlyProfit.value, null);
  for (const key of SCENARIO_ORDER) {
    assert.equal(view.scenarios[key].projection.state, "NOT_CONNECTED");
    assert.ok(view.scenarios[key].projection.reason.includes("기준값이 없어"));
  }
});

test("월 원장 → 최근 3개월 평균, 월 순이익·6개 지표", () => {
  const view = buildFreedomSimulation({ months, ...assumptions, scope: "owner" });
  // 순이익 평균: (2,700,000 + 1,900,000 + 3,500,000) / 3 = 2,700,000
  assert.equal(view.metrics.monthlyNetProfit.value, 2_700_000);
  assert.equal(view.metrics.salaryReplacement.value, 67.5);
  assert.equal(view.metrics.livingCoverage.value, 108);
  assert.equal(view.metrics.hourlyProfit.value, 31_070);
  // 매출 평균 4,000,000 / 반복 500,000 → 12.5%
  assert.equal(view.metrics.recurringShare.value, 12.5);
  assert.equal(view.metrics.targetAchievement.value, 27);
  assert.equal(view.metrics.weeklyCoreHours.value, 20);
  assert.deepEqual([...view.dataPeriods], ["2026-09", "2026-10", "2026-11"]);
  assert.equal(view.dataBasis, "actual_and_assumptions");
});

test("예상(expected) 달은 실제 기준에서 뺀다", () => {
  const withExpected = [
    ...months,
    { period: "2026-12", revenue: 99_000_000, directCost: 0, commonCost: 0, recurringRevenue: 99_000_000, state: "expected" }
  ];
  const view = buildFreedomSimulation({ months: withExpected, scope: "owner" });
  assert.equal(view.metrics.monthlyNetProfit.value, 2_700_000, "예상 달은 평균에 넣지 않는다");
  assert.equal(view.dataPeriods.includes("2026-12"), false);
});

test("3개 시나리오 — 보수 < 기본 < 성장", () => {
  const view = buildFreedomSimulation({ months, ...assumptions, scope: "owner" });
  const end = key => view.scenarios[key].projection.endNetProfit;
  assert.ok(end("conservative") < end("base"));
  assert.ok(end("base") < end("growth"));
  for (const key of SCENARIO_ORDER) {
    const projection = view.scenarios[key].projection;
    assert.equal(projection.basis, ORIGIN.DERIVED, "실제+가정 기반");
    assert.equal(projection.timeline.length, 11, "0·6·12…60개월");
    assert.equal(projection.assumptions.target, 10_000_000);
    assert.ok(projection.assumptions.note.includes("가정값"));
  }
});

test("시나리오는 2031 목표 도달 시점과 부족분을 계산한다", () => {
  const projection = projectScenario({
    net0: 2_700_000,
    startHours: 86.9,
    scenario: { monthlyGrowthPct: 2.5, monthlyCostIncrease: 0, hoursChangePct: -1 },
    months: 60
  });
  assert.equal(projection.ok, true);
  assert.ok(projection.reachedMonth > 0 && projection.reachedMonth <= 60, `reachedMonth=${projection.reachedMonth}`);
  assert.equal(projection.shortfall, 0);
  assert.ok(projection.weekTargetMonth <= 1, "이미 주 20시간 이하(부동소수 오차 허용)");
  const slow = projectScenario({ net0: 500_000, startHours: 120, scenario: { monthlyGrowthPct: 1 }, months: 60 });
  assert.equal(slow.reachedMonth, null);
  assert.ok(slow.shortfall > 0);
});

test("revenue-freedom.json — 실제/가정/시나리오 구역을 검증한다", () => {
  const result = validateRevenueFreedomDocument({
    schemaVersion: "1.0.0",
    asOf: "2026-12-03",
    source: "합성 테스트",
    actual: { months },
    assumptions,
    scenarios: { base: { monthlyGrowthPct: 3, monthlyCostIncrease: 100_000, hoursChangePct: 0 } },
    targets: { year: 2031, monthlyNetProfit: 10_000_000, weeklyCoreHours: 20 }
  });
  assert.equal(result.ok, true);
  assert.equal(result.data.actual.months.length, 3);
  assert.equal(result.data.scenarios.base.monthlyGrowthPct, 3);
  assert.equal(result.data.scenarios.base.monthlyCostIncrease, 100_000);
  assert.equal(result.data.scenarios.conservative.monthlyGrowthPct, 1, "없는 시나리오는 기본 가정값");
});

test("출처를 밝히지 않은 맨 숫자는 거부한다", () => {
  const result = validateRevenueFreedomDocument({ monthlyNetProfit: 2_700_000, assumptions });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.code === FREEDOM_ERROR.BASIS_UNDECLARED));
});

test("중복 월·형식 오류·음수 금액을 거부한다", () => {
  const result = validateRevenueFreedomDocument({
    actual: {
      months: [
        { period: "2026-11", revenue: 1_000_000 },
        { period: "2026-11", revenue: 2_000_000 },
        { period: "2026-13", revenue: 3_000_000 },
        { period: "2026-10", revenue: -5 }
      ]
    }
  });
  assert.equal(result.ok, false);
  const codes = result.errors.map(error => error.code);
  assert.ok(codes.includes(FREEDOM_ERROR.MONTH_DUPLICATE));
  assert.ok(codes.includes(FREEDOM_ERROR.MONTH_INVALID));
  assert.ok(codes.includes(FREEDOM_ERROR.AMOUNT_INVALID));
});

test("문서를 넣으면 시뮬레이션이 그 값으로 계산하고 출처를 남긴다", () => {
  const view = buildFreedomSimulation({
    revenueFreedom: {
      asOf: "2026-12-03",
      source: "합성 테스트 원장",
      actual: { months },
      assumptions,
      scenarios: { growth: { monthlyGrowthPct: 6 } }
    },
    scope: "owner"
  });
  assert.equal(view.revenueFreedom.provided, true);
  assert.equal(view.revenueFreedom.status, "parsed");
  assert.equal(view.revenueFreedom.asOf, "2026-12-03");
  assert.equal(view.metrics.monthlyNetProfit.value, 2_700_000);
  assert.ok(view.scenarios.growth.projection.assumptions.monthlyGrowthPct === 6);
});

test("뷰어에게는 월급 대체율·생활비 충당률을 숨긴다", () => {
  const owner = buildFreedomSimulation({ months, ...assumptions, scope: "owner" });
  const viewer = buildFreedomSimulation({ months, ...assumptions, scope: "viewer" });
  assert.equal(owner.metrics.salaryReplacement.value, 67.5);
  assert.equal(viewer.metrics.salaryReplacement.value, null);
  assert.equal(viewer.metrics.livingCoverage.value, null);
  assert.equal(viewer.metrics.monthlyNetProfit.value, 2_700_000, "사업 순이익은 공개 범위");
  assert.equal(viewer.privacy.amountsVisible, false);
});

test("공개 투영은 금액·비율을 싣지 않는다", () => {
  const view = buildFreedomSimulation({ months, ...assumptions, scope: "owner" });
  const publicView = buildFreedomPublicView(view);
  const text = JSON.stringify(publicView);
  assert.equal(text.includes("2700000"), false);
  assert.equal(text.includes("67.5"), false);
  assert.equal(publicView.valuesExposed, false);
  assert.equal(publicView.dataBasis, "actual_and_assumptions");
});

test("월 원장 정규화 — 연결 상태 모양", () => {
  const { revenueCurrent, basisMonths } = revenueCurrentFromMonths(months);
  assert.equal(revenueCurrent.status, "connected");
  assert.equal(revenueCurrent.netProfit, 2_700_000);
  assert.equal(revenueCurrent.byIncomeType.business, 2_700_000);
  assert.deepEqual(basisMonths, ["2026-09", "2026-10", "2026-11"]);
});

/* ------------------------------------------------------------------ *
 * 꼬미 V1.2 형식 호환 — 합성 숫자만 사용
 * ------------------------------------------------------------------ */

const v12Document = {
  asOf: "2026-12-03",
  year2026: {
    goal: 12_000_000,
    actual: 9_000_000,
    rate: 75,
    novActual: 1_100_000,
    decActual: 120_000,
    earnedIncome: 5_000_000,
    investmentIncome: 1_000_000,
    expectedRevenue: null,
    confirmedRevenue: null,
    actualDeposit: null
  },
  freedom2027Base: {
    baseBusinessNetGoal: 4_000_000,
    livingPlusFixed: 3_000_000,
    coverageRateExcludingBrand: 62.5,
    recent3mCoverageRate: 30.1
  }
};

test("V1.2 형식(year2026·freedom2027Base)을 자동 인식한다", () => {
  assert.equal(detectRevenueFreedomFormat(v12Document), REVENUE_FREEDOM_FORMAT.KKOMI_V12);
  assert.equal(detectRevenueFreedomFormat(JSON.stringify(v12Document)), REVENUE_FREEDOM_FORMAT.KKOMI_V12);
  assert.equal(detectRevenueFreedomFormat({ actual: { months }, assumptions }), REVENUE_FREEDOM_FORMAT.NIGHT_G);
  assert.equal(detectRevenueFreedomFormat("not json"), null);
  assert.equal(detectRevenueFreedomFormat(null), null);

  const parsed = validateRevenueFreedomDocument(v12Document);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.format, REVENUE_FREEDOM_FORMAT.KKOMI_V12);
  assert.equal(parsed.data.format, REVENUE_FREEDOM_FORMAT.KKOMI_V12);
  assert.equal(parsed.data.schemaVersion, "1.2.0");
  assert.equal(parsed.data.actual.months.length, 0, "V1.2에는 월별 원장이 없습니다");
});

test("V1.2의 연간 총액을 순이익으로 쓰지 않는다(null 유지 + 경고)", () => {
  const view = buildFreedomSimulation({ revenueFreedom: v12Document, scope: "owner" });
  assert.equal(view.revenueFreedom.format, REVENUE_FREEDOM_FORMAT.KKOMI_V12);
  assert.equal(view.dataIntegration, "partial", "파일은 있지만 월별 실제값이 없습니다");
  assert.equal(view.dataBasis, "assumptions_only");
  assert.equal(view.metrics.monthlyNetProfit.value, null);
  assert.equal(view.metrics.livingCoverage.value, null);
  assert.equal(view.metrics.salaryReplacement.value, null);
  assert.equal(view.metrics.recurringShare.value, null);
  assert.deepEqual([...view.dataPeriods], []);
  for (const key of SCENARIO_ORDER) {
    assert.equal(view.scenarios[key].projection.state, "NOT_CONNECTED");
  }
  const codes = view.revenueFreedom.warnings.map(warning => warning.code);
  assert.ok(codes.includes(FREEDOM_WARNING.V12_TOTAL_NOT_NET));
  assert.ok(codes.includes(FREEDOM_WARNING.V12_MONTHS_NOT_SEPARATED));
  const livingGap = view.gaps.find(gap => gap.metric === "livingCoverage");
  assert.ok(livingGap.reason.includes("순이익"), "생활비 기준값은 있고 순이익이 없다고 말해야 합니다");
});

test("V1.2 정규화 — livingPlusFixed→생활비 기준값, baseBusinessNetGoal은 참고 목표값", () => {
  const parsed = validateRevenueFreedomDocument(v12Document);
  assert.equal(parsed.data.assumptions.livingExpenseMonthly, 3_000_000);
  assert.equal(parsed.data.assumptions.simulatedBusinessNet, null, "목표값을 현재 순이익으로 쓰지 않습니다");
  assert.equal(parsed.data.assumptions.targetSalaryMonthly, null);
  assert.equal(parsed.data.assumptions.hoursWorkedMonthly, null);

  const base = parsed.data.reference.freedom2027Base;
  assert.equal(base.baseBusinessNetGoal.value, 4_000_000);
  assert.equal(base.baseBusinessNetGoal.basis, "goal");
  assert.equal(base.livingPlusFixed.value, 3_000_000);
  assert.equal(base.livingPlusFixed.basis, "assumption");

  const applied = parsed.data.mapping.filter(entry => entry.applied).map(entry => entry.target);
  assert.ok(applied.includes("assumptions.livingExpenseMonthly"));
  assert.equal(parsed.data.mapping.find(entry => entry.source === "freedom2027Base.baseBusinessNetGoal").applied, false);

  const codes = parsed.warnings.map(warning => warning.code);
  assert.ok(codes.includes(FREEDOM_WARNING.V12_BASE_GOAL_NOT_NET));
});

test("V1.2 + 월 원장 → 같은 계산 경로로 지표를 계산한다", () => {
  const ledger = [
    { period: "2026-09", revenue: 4_200_000, directCost: 900_000, commonCost: 400_000, recurringRevenue: 600_000, state: "confirmed" },
    { period: "2026-10", revenue: 4_200_000, directCost: 900_000, commonCost: 400_000, recurringRevenue: 600_000, state: "confirmed" },
    { period: "2026-11", revenue: 4_200_000, directCost: 900_000, commonCost: 400_000, recurringRevenue: 600_000, state: "confirmed" }
  ];
  const view = buildFreedomSimulation({ revenueFreedom: v12Document, months: ledger, scope: "owner" });
  assert.equal(view.dataIntegration, "connected");
  assert.equal(view.dataBasis, "actual_and_assumptions");
  assert.equal(view.metrics.monthlyNetProfit.value, 2_900_000);
  // 2,900,000 / 3,000,000 = 96.7%
  assert.equal(view.metrics.livingCoverage.value, 96.7);
  assert.equal(view.metrics.salaryReplacement.value, null, "월급 목표액이 없으면 null");
  assert.equal(view.metrics.hourlyProfit.value, null, "업무 시간이 없으면 null");
  assert.equal(view.metrics.recurringShare.value, 14.3);
});

test("V1.2 파일이 계산한 비율은 fileMetrics로 따로 낸다(재계산·혼합 없음)", () => {
  const view = buildFreedomSimulation({ revenueFreedom: v12Document, scope: "owner" });
  assert.equal(view.fileMetrics.coverageExcludingBrand.value, 62.5);
  assert.equal(view.fileMetrics.recent3mCoverage.value, 30.1);
  assert.equal(view.fileMetrics.yearAchievementRate.value, 75);
  assert.equal(view.metrics.livingCoverage.value, null, "정의가 다른 파일 비율을 이 지표에 넣지 않습니다");

  const viewer = buildFreedomSimulation({ revenueFreedom: v12Document, scope: "viewer" });
  assert.equal(viewer.fileMetrics.coverageExcludingBrand.value, null);
  assert.equal(viewer.fileMetrics.coverageExcludingBrand.restricted, true);
  assert.equal(viewer.fileMetrics.yearAchievementRate.value, 75, "연간 달성률은 목표 달성률과 같이 공개 범위");
});

test("V1.2 차액은 참고로만 두고, 구성이 총액을 넘으면 만들지 않는다", () => {
  const parsed = validateRevenueFreedomDocument(v12Document);
  const remainder = parsed.data.reference.year2026.businessRevenueRemainder;
  assert.equal(remainder.value, 3_000_000);
  assert.equal(remainder.basis, "derived");
  assert.ok(remainder.note.includes("순이익이 아니"));

  const broken = validateRevenueFreedomDocument({
    year2026: { actual: 1_000_000, earnedIncome: 900_000, investmentIncome: 300_000 }
  });
  assert.equal(broken.ok, true);
  assert.equal(broken.data.reference.year2026.businessRevenueRemainder, null);
  assert.ok(broken.warnings.some(warning => warning.code === FREEDOM_WARNING.V12_COMPONENT_EXCEEDS_TOTAL));

  const negative = validateRevenueFreedomDocument({ freedom2027Base: { livingPlusFixed: -5 } });
  assert.equal(negative.ok, false);
  assert.ok(negative.errors.some(error => error.code === FREEDOM_ERROR.AMOUNT_INVALID));
});

test("V1.2 — 명시된 assumptions가 있으면 우선하고 경고를 남긴다", () => {
  const parsed = validateRevenueFreedomDocument({
    ...v12Document,
    assumptions: { livingExpenseMonthly: 3_500_000 }
  });
  assert.equal(parsed.data.assumptions.livingExpenseMonthly, 3_500_000);
  assert.ok(parsed.warnings.some(warning => warning.code === FREEDOM_WARNING.V12_EXPLICIT_OVERRIDES));
});

test("V1.2 — rate가 없으면 goal·actual로 계산하고 출처를 남긴다", () => {
  const parsed = validateRevenueFreedomDocument({
    year2026: { goal: 12_000_000, actual: 9_000_000 }
  });
  assert.equal(parsed.data.reference.year2026.rate, 75);
  assert.equal(parsed.data.reference.year2026.rateSource, "derived");
  assert.equal(validateRevenueFreedomDocument(v12Document).data.reference.year2026.rateSource, "file");
});

test("공개 투영은 V1.2 참고값도 싣지 않는다", () => {
  const view = buildFreedomSimulation({ revenueFreedom: v12Document, scope: "owner" });
  const publicView = buildFreedomPublicView(view);
  const text = JSON.stringify(publicView);
  assert.equal(text.includes("9000000"), false);
  assert.equal(text.includes("3000000"), false);
  assert.equal(text.includes("62.5"), false);
  assert.equal(publicView.format, REVENUE_FREEDOM_FORMAT.KKOMI_V12);
  assert.equal(publicView.fileMetricKeys.length, 3);
  assert.equal(publicView.valuesExposed, false);
});

test("저장소의 V1.2 합성 예시도 그대로 검증을 통과한다", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const raw = readFileSync(path.resolve(here, "../../modules/strategy/revenue-freedom.v12.example.json"), "utf8");
  const parsed = validateRevenueFreedomDocument(raw);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.format, REVENUE_FREEDOM_FORMAT.KKOMI_V12);
  assert.equal(parsed.data.assumptions.livingExpenseMonthly, 3_000_000);
  assert.equal(parsed.data.actual.months.length, 0);
  const example = JSON.parse(raw);
  assert.equal(parsed.data.reference.year2026.actual, example.year2026.actual);
});

console.log(`strategy/freedom: ALL ${count} TEST GROUPS PASSED`);
