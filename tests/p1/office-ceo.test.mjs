/**
 * VILLAGE-V1.2-P1 | 본사 오피스 & CEO 집무실 검사
 * 사용: node tests/p1/office-ceo.test.mjs
 */
import assert from "node:assert/strict";
import {
  normalizeOpportunities,
  compareOpportunities,
  normalizeDecisions,
  dueReviews,
  decisionScores,
  buildAdvisory,
  buildOfficeCeoView,
  buildOfficeCeoPublicView
} from "../../modules/p1/office-ceo.mjs";
import { buildP1View } from "../../modules/p1/index.mjs";
import { syntheticBundle, syntheticOpportunities, syntheticDecisions, syntheticMonths, NOW } from "./fixtures.mjs";

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log("PASS", name);
}

test("사업 기회 정규화 — 순이익·시간당 이익·점수", () => {
  const result = normalizeOpportunities(syntheticOpportunities(), { now: NOW });
  assert.equal(result.ok, true);
  const first = result.items.find(item => item.id === "O1");
  assert.equal(first.netProfit, 2_500_000);
  assert.equal(first.hourlyYield, 125_000);
  assert.equal(first.roi, 500);
  assert.ok(first.score > 0);
  const third = result.items.find(item => item.id === "O3");
  assert.equal(third.netProfit, null, "수익이 없으면 0 이 아니라 null");
  assert.equal(third.hourlyYield, null);
  assert.equal(third.dataState, "partial");
  assert.ok(result.warnings.some(warning => warning.code === "OPPORTUNITY_PARTIAL"));
});

test("사업 기회 정규화 — 잘못된 값은 오류로 남고 0 이 되지 않는다", () => {
  const result = normalizeOpportunities([
    { id: "X1", title: "합성", kind: "nope", expected_revenue: -5, estimated_hours: 0 },
    { id: "X2", title: "합성2", kind: "ad", expected_revenue: 10, estimated_hours: 1 },
    { id: "X2", title: "중복", kind: "ad", expected_revenue: 10, estimated_hours: 1 }
  ], { now: NOW });
  assert.equal(result.ok, false);
  const codes = result.errors.map(error => error.code);
  assert.ok(codes.includes("OPPORTUNITY_KIND_INVALID"));
  assert.ok(codes.includes("OPPORTUNITY_AMOUNT_INVALID"));
  assert.ok(codes.includes("OPPORTUNITY_HOURS_INVALID"));
  assert.ok(codes.includes("OPPORTUNITY_ID_DUPLICATE"));
});

test("비교 순위 — 점수 순, 원본 배열을 건드리지 않는다", () => {
  const items = syntheticOpportunities();
  const snapshot = JSON.stringify(items);
  const normalized = normalizeOpportunities(items, { now: NOW });
  const ranked = compareOpportunities(normalized.items);
  assert.equal(JSON.stringify(items), snapshot, "입력 배열 불변");
  assert.equal(ranked[0].id, "O1");
  assert.equal(ranked[0].rank, 1);
  assert.ok(ranked[0].reasons.includes("종합 1위"));
  assert.equal(ranked.at(-1).rank, ranked.length);
});

test("의사결정 기록 — 30일·90일 회고 시점 계산", () => {
  const result = normalizeDecisions(syntheticDecisions(), { now: NOW });
  assert.equal(result.ok, true);
  const d1 = result.items.find(item => item.id === "D1");
  assert.equal(d1.reviews[30].dueAt, "2026-11-29");
  assert.equal(d1.reviews[90].dueAt, "2027-01-28");
  assert.equal(d1.reviews[30].due, true);
  assert.ok(d1.reviews[30].overdueDays >= 4);
  const due = dueReviews(result.items);
  assert.ok(due.some(item => item.decisionId === "D1" && item.horizon === 30));
  const scores = decisionScores(result.items);
  assert.equal(scores.total, 2);
  assert.equal(scores.settled, 1);
  assert.equal(scores.successRate, 100);
});

test("의사결정 기록 — 날짜가 틀리면 오류", () => {
  const result = normalizeDecisions([{ id: "D9", title: "합성", decided_at: "2026-13-40" }], { now: NOW });
  assert.equal(result.ok, false);
  assert.equal(result.errors[0].code, "DECISION_DATE_INVALID");
});

test("AI 자문 — 수익 미연동이면 수익 판단을 비운다", () => {
  const advisory = buildAdvisory({ now: NOW });
  assert.ok(advisory.signals.some(item => item.code === "REVENUE_NOT_CONNECTED"));
  assert.equal(advisory.aiAdvisor.status, "NOT_CONNECTED");
  assert.ok(Array.isArray(advisory.aiAdvisor.request.constraints));
  assert.ok(advisory.topActions.length <= 3);
});

test("AI 자문 — 2031 목표 대비 부족은 위험 신호", () => {
  const advisory = buildAdvisory({
    now: NOW,
    revenue: {
      dataIntegration: "manual",
      metrics: { monthlyNetProfit: { value: 1_000_000 }, recurringShare: { value: 10 } }
    }
  });
  const gap = advisory.signals.find(item => item.code === "REVENUE_GAP");
  assert.ok(gap);
  assert.equal(gap.severity, "risk");
  assert.ok(advisory.signals.some(item => item.code === "LOW_RECURRING"));
});

test("AI 자문 — 꼬미 K3 신호(수익 감소)를 그대로 받아 쓴다", () => {
  const advisory = buildAdvisory({
    now: NOW,
    revenueCurrent: { status: "connected", actualAmount: 1_000_000 },
    revenuePrevious: { status: "connected", actualAmount: 2_000_000 }
  });
  const drop = advisory.signals.find(item => item.code === "K_REVENUE_DROP");
  assert.ok(drop, "K_REVENUE_DROP 이 있어야 한다");
  assert.equal(drop.severity, "risk");
  assert.equal(advisory.scope.kModule, "connected");
});

test("본사 오피스 뷰 — 값이 없으면 미연동", () => {
  const view = buildOfficeCeoView({}, { now: NOW });
  assert.equal(view.dataIntegration, "NOT_CONNECTED");
  assert.equal(view.opportunities.totals.count, 0);
  assert.equal(view.decisions.scores.successRate, null);
});

test("본사 오피스 공개 투영 — 제목·금액 없음", () => {
  const view = buildOfficeCeoView({}, {
    now: NOW,
    opportunities: syntheticOpportunities(),
    decisions: syntheticDecisions(),
    revenue: { dataIntegration: "manual", metrics: { monthlyNetProfit: { value: 1 } } }
  });
  const published = buildOfficeCeoPublicView(view);
  const text = JSON.stringify(published);
  assert.equal(published.valuesExposed, false);
  assert.ok(!text.includes("합성 공동구매"));
  assert.ok(!text.includes("3000000"));
  assert.equal(published.opportunities.state, "partial");
});

test("P1 전체 뷰 — 자유 시뮬레이터 결과가 자문에 연결된다", () => {
  const { dataset, context } = syntheticBundle();
  const view = buildP1View(dataset, context);
  const codes = view.views["office-ceo"].advisory.signals.map(item => item.code);
  assert.ok(!codes.includes("REVENUE_NOT_CONNECTED"), "월 원장이 있으면 미연동이 아니어야 한다");
  assert.ok(codes.includes("REVENUE_GAP") || codes.includes("REVENUE_ON_TRACK"));
  assert.ok(view.views.freedom.metrics.monthlyNetProfit.value > 0);
});

console.log(`office-ceo: ALL ${count} TEST GROUPS PASSED`);
