/**
 * VILLAGE-V1.2-P1 | 수익관리센터(경제적 자유) 검사 — 꼬미 K3 재사용 확인 포함
 * 사용: node tests/p1/freedom.test.mjs
 */
import assert from "node:assert/strict";
import {
  normalizeMonths,
  revenueCurrentFromMonths,
  buildFreedomView,
  buildFreedomPublicView,
  freedomIndexOf,
  projectToTarget,
  inputsFromTimeView,
  DELEGATED_TO
} from "../../modules/p1/revenue-freedom.mjs";
import { calculateFreedomMetrics } from "../../integration/daily-ops/freedom-simulator.mjs";
import { syntheticMonths, ownerContext, NOW } from "./fixtures.mjs";

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log("PASS", name);
}

test("꼬미 K3 모듈을 그대로 위임해 쓴다", () => {
  assert.match(DELEGATED_TO, /freedom-simulator\.mjs@760485c/);
  const delegated = calculateFreedomMetrics({
    revenueCurrent: { status: "connected", netProfit: 2_000_000 },
    assumptions: { targetSalaryMonthly: 4_000_000, livingExpenseMonthly: 2_500_000, hoursWorkedMonthly: 100 }
  });
  assert.equal(delegated.calculated.salaryReplacementRate, 50);
  assert.equal(delegated.calculated.livingExpenseCoverageRate, 80);
  assert.equal(delegated.calculated.hourlyProfit, 20_000);
});

test("월 원장 정규화 — 형식 오류·중복은 오류로", () => {
  const ok = normalizeMonths(syntheticMonths());
  assert.equal(ok.ok, true);
  assert.equal(ok.items.length, 2);
  const bad = normalizeMonths([
    { period: "2026-13", revenue: 1 },
    { period: "2026-11", revenue: -1 },
    { period: "2026-11", revenue: 1 },
    { period: "2026-11", revenue: 2 }
  ]);
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some(error => error.code === "MONTH_INVALID"));
  assert.ok(bad.errors.some(error => error.code === "AMOUNT_INVALID"));
  assert.ok(bad.errors.some(error => error.code === "MONTH_DUPLICATE"));
});

test("월 원장 → revenueCurrent (평균·이전 달)", () => {
  const months = normalizeMonths(syntheticMonths());
  const current = revenueCurrentFromMonths(months.items);
  assert.equal(current.revenueCurrent.status, "connected");
  assert.equal(current.revenueCurrent.netProfit, 3_200_000);
  assert.equal(current.revenueCurrent.actualAmount, 4_650_000);
  assert.equal(current.revenueCurrent.byIncomeType.earned, 3_000_000);
  assert.equal(current.revenuePrevious.netProfit, 2_800_000);
  assert.deepEqual(current.basisMonths, ["2026-10", "2026-11"]);
});

test("자유 지표 — 대체율·충당률·목표·시간당·반복 비중", () => {
  const view = buildFreedomView({}, ownerContext({ months: syntheticMonths() }));
  assert.equal(view.dataIntegration, "manual");
  assert.equal(view.metrics.monthlyNetProfit.value, 3_200_000);
  assert.equal(Math.round(view.metrics.salaryReplacement.value), 107);
  assert.equal(view.metrics.livingCoverage.value, 128);
  assert.equal(view.metrics.targetAchievement.value, 32);
  assert.equal(view.metrics.hourlyProfit.value, 26_667);
  assert.equal(view.metrics.recurringShare.value, 22.6);
  assert.equal(view.basis.salaryBasis, "실제 근로소득");
  assert.equal(view.dataBasis, "actual_and_assumptions");
});

test("값이 없으면 0 이 아니라 null + 미연동", () => {
  const view = buildFreedomView({}, { now: NOW });
  assert.equal(view.dataIntegration, "NOT_CONNECTED");
  assert.equal(view.metrics.monthlyNetProfit.value, null);
  assert.equal(view.metrics.monthlyNetProfit.state, "NOT_CONNECTED");
  assert.equal(view.metrics.salaryReplacement.value, null);
  assert.equal(view.projection.ok, false);
  assert.equal(view.projection.label, "미연동");
});

test("생활비·근로소득은 소유자에게만", () => {
  const guest = buildFreedomView({}, { ...ownerContext({ months: syntheticMonths() }), scope: "guest", viewer: null, channel: null });
  assert.equal(guest.metrics.livingCoverage.value, null);
  assert.equal(guest.metrics.salaryReplacement.value, null);
  assert.equal(guest.basis.livingCostShown, false);
  assert.equal(guest.privacy.guard, "OWNER_ONLY");
});

test("자유 지수 — 없는 항목은 가중치에서 뺀다", () => {
  const index = freedomIndexOf({ livingCoverage: 50, targetAchievement: 25, recurringShare: 20, salaryReplacement: null });
  assert.equal(index.parts.salaryReplacement, null);
  assert.equal(index.coverage, 0.7);
  assert.ok(index.value > 0 && index.value < 50);
  assert.equal(freedomIndexOf({}).state, "NOT_CONNECTED");
});

test("2031 목표 시뮬레이션 — 도달 개월·미달 여유", () => {
  const reached = projectToTarget({ businessNetProfit: 5_000_000 }, { monthlyGrowthPct: 2 }, "actual");
  assert.equal(reached.ok, true);
  assert.ok(Number.isInteger(reached.reachedMonth));
  assert.ok(reached.reachedMonth > 0 && reached.reachedMonth <= 60);
  assert.ok(reached.assumptions.note.includes("가정"));
  const miss = projectToTarget({ businessNetProfit: 1_000_000 }, { monthlyGrowthPct: 0.1 }, "assumptions");
  assert.equal(miss.basis, "assumptions");
  assert.equal(miss.reachedMonth, null);
  assert.ok(miss.shortfall > 0);
});

test("시간 가계부 연결 — 주 20시간 진행", () => {
  const inputs = inputsFromTimeView({ weekKey: "2026-W49", weekly: { hours: { coreWork: 26 } } });
  assert.equal(inputs.weeklyCoreHours, 26);
  const view = buildFreedomView({}, ownerContext({ months: syntheticMonths(), weeklyCoreHours: 26 }));
  assert.equal(view.metrics.weeklyCoreHours.value, 26);
  assert.equal(view.metrics.weeklyCoreHours.remaining, 0);
});

test("공개 투영 — 금액·비율 없음", () => {
  const view = buildFreedomView({}, ownerContext({ months: syntheticMonths() }));
  const published = buildFreedomPublicView(view);
  const text = JSON.stringify(published);
  assert.equal(published.valuesExposed, false);
  assert.ok(!text.includes("3200000"));
  assert.ok(!text.includes("106"));
  assert.equal(published.state, "partial");
});

console.log(`freedom: ALL ${count} TEST GROUPS PASSED`);
