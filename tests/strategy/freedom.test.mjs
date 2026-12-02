/**
 * VILLAGE-NIGHT-G | 경제적 자유 시뮬레이터 검사
 * 사용: node tests/strategy/freedom.test.mjs
 *
 * 확인하는 것
 *  - 꼬미 K3 계산을 그대로 쓰는가
 *  - 실제값·가정값이 섞이지 않는가
 *  - 6개 지표 + 3개 시나리오가 값 없으면 null 로 남는가
 *  - revenue-freedom.json 검증이 출처 미표기 숫자를 거부하는가
 */
import assert from "node:assert/strict";
import {
  DELEGATED_TO,
  FREEDOM_ERROR,
  buildFreedomPublicView,
  buildFreedomSimulation,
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

console.log(`strategy/freedom: ALL ${count} TEST GROUPS PASSED`);
