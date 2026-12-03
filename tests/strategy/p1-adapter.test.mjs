/**
 * VILLAGE-NIGHT-G → VILLAGE-V1.2-P1 계약 어댑터 검사 (2026-12-03)
 *  - 5분류/8상태 → P1 4분류/5상태, 결정 결과 5종 → 4종 매핑이 빠짐없이 정의됐는가
 *  - 전략이 null 로 둔 값(순이익 등)을 P1 기본값으로 채우지 않는가
 *  - 자문 9항목이 P1 신호 계약(severity·summary)으로 바뀌는가
 *  - 자유 지표는 옮기되 원장·시뮬레이터 투영은 보류(ok:false)로 남는가
 *  - 순환 import 가 없는가(strategy/index.mjs 는 어댑터를 export 하지 않는다)
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildStrategyView } from "../../modules/strategy/index.mjs";
import {
  CATEGORY_TO_P1_KIND,
  OUTCOME_TO_P1,
  STATUS_TO_P1,
  buildP1Bridge,
  toP1Advisory,
  toP1DecisionInput,
  toP1OpportunityInput,
  toP1Opportunities,
  toP1Freedom
} from "../../modules/strategy/p1-adapter.mjs";
import { OPPORTUNITY_STATUS as P1_STATUS, DECISION_OUTCOME as P1_OUTCOME, OPPORTUNITY_KIND as P1_KIND } from "../../modules/p1/constants.mjs";
import { OPPORTUNITY_CATEGORIES, OPPORTUNITY_STATUS, DECISION_OUTCOME } from "../../modules/strategy/constants.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log("ok " + String(passed).padStart(2, "0") + " " + name);
}

const NOW = Date.parse("2026-12-03T13:00:00+09:00");

const dataset = {
  opportunities: [
    {
      id: "op-1", title: "공동구매 제안 A", category: "group_buy", status: "reviewing", origin: "actual",
      expected_revenue: 2_000_000, initial_cost: 500_000, estimated_hours: 10, recurring_potential: "medium",
      probability: 0.6, due: "2026-12-31", owner: "kkomi", source_link: "https://example.com/a",
      evidence: [{ kind: "sheet", ref: "3. 공동구매 12행" }]
    },
    {
      id: "op-2", title: "제휴 아이디어", category: "partnership", status: "accepted", origin: "actual",
      expected_revenue: 1_000_000, initial_cost: 0, estimated_hours: 5, probability: 0.5,
      source_link: "https://example.com/b", evidence: [{ kind: "email", ref: "제안 메일" }]
    },
    {
      id: "op-3", title: "AI 신규 사업 아이디어", category: "new_business_idea", status: "inbox", origin: "ai_recommended",
      expected_revenue: null, initial_cost: null, estimated_hours: null, probability: null
    }
  ],
  decisions: [
    {
      id: "d-1", title: "가격 인상 결정", origin: "actual", decided_at: "2026-11-01", decided_by: "owner",
      background: "원가 상승", evidence: [{ kind: "episode", ref: "2026-11-01" }],
      outcome: "success", expected_result: "매출 10% 증가", actual_result: "8% 증가",
      opportunity_id: "op-1", linked_goal_id: "M01-01-01",
      review_30: { note: "회고 완료", recorded_at: "2026-12-01" }
    },
    {
      id: "d-2", title: "판단 보류 결정", origin: "actual", decided_at: "2026-11-20", decided_by: "owner",
      background: "자료 부족", evidence: [{ kind: "episode", ref: "2026-11-20" }],
      outcome: "unknown", expected_result: null, actual_result: null
    },
    {
      id: "d-3", title: "AI 제안 — 배송사 변경", origin: "ai_proposal",
      background: "규칙 엔진 제안", outcome: "pending", expected_result: "배송비 10% 절감"
    }
  ]
};

const strategy = buildStrategyView(dataset, { now: NOW, scope: "owner" });
const bridge = buildP1Bridge(strategy, { now: NOW });

test("분류 5종이 모두 P1 4분류로 매핑된다", () => {
  for (const category of OPPORTUNITY_CATEGORIES) {
    assert.ok(CATEGORY_TO_P1_KIND[category], `${category} 매핑이 있어야 한다`);
    assert.ok(Object.values(P1_KIND).includes(CATEGORY_TO_P1_KIND[category]));
  }
  assert.equal(CATEGORY_TO_P1_KIND.partnership, P1_KIND.NEW_BUSINESS, "제휴는 P1 전용 분류가 없다");
});

test("상태 8종이 모두 P1 5상태로 매핑된다", () => {
  for (const status of Object.values(OPPORTUNITY_STATUS)) {
    assert.ok(STATUS_TO_P1[status], `${status} 매핑이 있어야 한다`);
    assert.ok(Object.values(P1_STATUS).includes(STATUS_TO_P1[status]));
  }
});

test("결정 결과 5종이 모두 P1 4종으로 매핑되고 unknown 은 pending 이다", () => {
  for (const outcome of Object.values(DECISION_OUTCOME)) {
    assert.ok(OUTCOME_TO_P1[outcome], `${outcome} 매핑이 있어야 한다`);
    assert.ok(Object.values(P1_OUTCOME).includes(OUTCOME_TO_P1[outcome]));
  }
  assert.equal(OUTCOME_TO_P1.unknown, P1_OUTCOME.PENDING, "판단 보류는 적중률 분모에 넣지 않는다");
});

test("기회 — P1 계약 필드로 바뀌고 순위·큐는 전략 계산을 그대로 쓴다", () => {
  const op1 = bridge.opportunities.items.find(item => item.id === "op-1");
  assert.ok(op1);
  assert.equal(op1.kind, P1_KIND.GROUP_BUY);
  assert.equal(op1.status, P1_STATUS.REVIEW);
  assert.equal(op1.expectedRevenue, 2_000_000);
  assert.equal(op1.netProfit, 1_500_000);
  assert.equal(op1.hourlyYield, 150_000);
  assert.equal(op1.score, strategy.opportunities.items.find(item => item.id === "op-1").score);
  assert.ok(Array.isArray(bridge.opportunities.ranked));
  assert.ok(Array.isArray(bridge.opportunities.queue));
  assert.equal(bridge.opportunities.totals.count, 3);
  /* 순위는 전략이 계산한 순서 그대로 — P1 compareOpportunities 로 재계산하지 않는다. */
  assert.deepEqual(
    bridge.opportunities.ranked.map(item => item.id),
    strategy.opportunities.ranked.map(item => item.id)
  );
  assert.equal(bridge.opportunities.ranked[0].rank, 1);
});

test("기회 — 제휴는 '신규 사업'으로 표시하되 원래 이름을 라벨에 남긴다", () => {
  const op2 = bridge.opportunities.items.find(item => item.id === "op-2");
  assert.equal(op2.kind, P1_KIND.NEW_BUSINESS);
  assert.equal(op2.kindLabel, "제휴·협업");
});

test("기회 — 값이 없으면 P1 기본값으로 순이익을 만들지 않는다", () => {
  const op3 = bridge.opportunities.items.find(item => item.id === "op-3");
  assert.equal(op3.expectedRevenue, null, "값이 없으면 0 으로 채우지 않는다");
  assert.equal(op3.netProfit, null, "전략이 null 로 둔 순이익은 null 그대로");
  assert.equal(op3.hourlyYield, null);
  assert.equal(op3.dataState, "partial");
  const input = toP1OpportunityInput({ category: "group_buy", expectedRevenue: null, initialCost: null });
  assert.equal(input.extraDummy, undefined);
  assert.equal("cost" in input, false, "비용이 없으면 넘기지 않는다");
});

test("결정 — 회고·적중률은 P1 규칙으로 계산되고 unknown 은 pending, AI 제안은 화면에서 제외한다", () => {
  assert.equal(bridge.decisions.items.length, 2, "AI 제안은 결정 화면으로 넘기지 않는다");
  assert.equal(bridge.decisions.aiProposalCount, 1);
  const d1 = bridge.decisions.items.find(item => item.id === "d-1");
  const d2 = bridge.decisions.items.find(item => item.id === "d-2");
  assert.equal(d1.outcome, P1_OUTCOME.SUCCESS);
  assert.equal(d1.outcomeLabel, "의도대로");
  assert.equal(d2.outcome, P1_OUTCOME.PENDING);
  assert.equal(bridge.decisions.scores.total, 2);
  assert.equal(bridge.decisions.scores.settled, 1, "판단 보류는 분모에서 빠진다");
  assert.equal(bridge.decisions.scores.success, 1);
  assert.equal(bridge.decisions.scores.successRate, 100);
  assert.ok(Array.isArray(bridge.decisions.dueReviews));
});

test("자문 — 9개 항목이 P1 신호 계약(severity·summary)으로 바뀐다", () => {
  assert.ok(bridge.advisory.signals.length > 0);
  for (const signal of bridge.advisory.signals) {
    assert.ok(["risk", "warn", "info"].includes(signal.severity), `${signal.severity} 는 P1 심각도가 아니다`);
    assert.equal(typeof signal.title, "string");
    assert.equal(typeof signal.detail, "string");
  }
  const { risk, warn, info } = bridge.advisory.summary;
  assert.equal(risk + warn + info, bridge.advisory.signals.length);
  assert.ok(bridge.advisory.topActions.every(item => item.severity !== "info"));
  assert.ok(bridge.advisory.aiAdvisor.status);
});

test("자유 — 지표 7종은 옮기되 값이 없으면 null, 원장·투영은 보류(ok:false)", () => {
  const keys = Object.keys(bridge.freedom.metrics ?? {});
  assert.deepEqual(keys.sort(), [
    "hourlyProfit", "livingCoverage", "monthlyNetProfit", "recurringShare",
    "salaryReplacement", "targetAchievement", "weeklyCoreHours"
  ].sort());
  assert.equal(bridge.freedom.projection.ok, false);
  assert.ok(String(bridge.freedom.projection.reason).length > 0);
  assert.deepEqual(bridge.freedom.projection.timeline, [], "0에서 시작하는 그래프를 만들지 않는다");
  assert.ok(bridge.freedom.freedomIndex);
  if (bridge.freedom.metrics.monthlyNetProfit.value === null) {
    assert.equal(bridge.freedom.freedomIndex.state, "NOT_CONNECTED");
  }
  const empty = toP1Freedom(null);
  assert.equal(empty.dataIntegration, "NOT_CONNECTED");
});

/* ---- 곰뎅 조건부 PASS 결함 3건 · 주의 3건 회귀 (2026-12-03 13:50) ---- */

test("결함1 회귀 — 전략 decisions.links 를 평탄화해 연결 정보를 잃지 않는다", () => {
  const d1 = bridge.decisions.items.find(item => item.id === "d-1");
  assert.equal(d1.linkedOpportunityId, "op-1", "links.opportunityId 가 linkedOpportunityId 로 와야 한다");
  assert.equal(d1.linkedGoalId, "M01-01-01", "links.goalId 가 linkedGoalId 로 와야 한다");
  const input = toP1DecisionInput({
    id: "d-x", title: "링크만 있는 결정", decidedAt: "2026-11-01",
    links: { opportunityId: "op-9", goalId: "M02-02-02" }
  });
  assert.equal(input.opportunity_id, "op-9");
  assert.equal(input.linked_goal_id, "M02-02-02");
});

test("결함2 회귀 — 기록된 회고(note)는 '필요'로 재계산되지 않는다", () => {
  const d1 = bridge.decisions.items.find(item => item.id === "d-1");
  assert.equal(d1.reviews[30].note, "회고 완료", "전략 reviews.30.note 가 보존되어야 한다");
  assert.equal(d1.reviews[30].recordedAt, "2026-12-01");
  assert.equal(d1.reviews[30].due, false, "완료한 회고는 필요로 되돌리지 않는다");
  assert.equal(d1.reviews[30].overdueDays, 0);
  assert.equal(bridge.decisions.dueReviews.length, 0, "완료 회고는 dueReviews 에 들어가지 않는다");
  const input = toP1DecisionInput({ id: "d-y", title: "t", decidedAt: "2026-11-01", reviews: { 30: { note: "완료", recordedAt: "2026-12-01" } } });
  assert.deepEqual(input.review_30, { note: "완료", recorded_at: "2026-12-01" });
  assert.equal(input.review_90, null, "기록 없는 회고는 넘기지 않는다");
});

test("결함3 회귀 — aiAdvisor 상태 토큰이 P1 LINK 로 변환된다", () => {
  assert.equal(bridge.advisory.aiAdvisor.status, "NOT_CONNECTED", "not_connected → NOT_CONNECTED");
  const partial = toP1Advisory({ items: [], aiAdvisor: { status: "partial", reason: "일부 연결" } });
  assert.equal(partial.aiAdvisor.status, "manual");
  const missing = toP1Advisory({ items: [] });
  assert.equal(missing.aiAdvisor.status, "NOT_CONNECTED");
});

test("주의1 회귀 — 전략이 점수를 못 낸 null 은 P1 기본 가중치로 만들지 않는다", () => {
  const op3 = bridge.opportunities.items.find(item => item.id === "op-3");
  assert.equal(op3.score, null);
  assert.equal(strategy.opportunities.items.find(item => item.id === "op-3").score, null, "전략 원본 점수도 null");
  /* 전략이 비용을 null 로 둔 경우 P1 기본값 0 이 남지 않아야 합니다(전략=원본). */
  const raw = toP1Opportunities([{
    id: "op-raw", title: "비용 미입력", category: "group_buy", status: "reviewing",
    expectedRevenue: 500_000, initialCost: null, estimatedHours: 2, score: null, overdue: false
  }], { now: NOW });
  assert.equal(raw.items[0].cost, null, "비용 누락을 0 으로 남기지 않는다");
  assert.equal(raw.items[0].score, null, "점수 미산정을 기본 가중치로 만들지 않는다");
});

test("주의2 회귀 — 전략 마감 경과(overdue) 판정을 그대로 전달한다", () => {
  const view = buildStrategyView({
    opportunities: [{
      id: "op-late", title: "마감 지난 제안", category: "ad_sponsorship", status: "reviewing", origin: "actual",
      expected_revenue: 100_000, initial_cost: 0, estimated_hours: 2, due: "2026-11-01",
      evidence: [{ kind: "email", ref: "제안 메일" }]
    }],
    decisions: []
  }, { now: NOW, scope: "owner" });
  const out = buildP1Bridge(view, { now: NOW });
  assert.equal(view.opportunities.items[0].overdue, true);
  assert.equal(out.opportunities.items[0].overdue, true, "P1 규칙(진행 중만)으로 다시 계산하지 않는다");
});

test("주의3 회귀 — 전략 순위·큐가 없으면 P1 규칙으로 재계산하지 않고 빈 배열", () => {
  const withoutRanks = {
    ...strategy,
    opportunities: { ...strategy.opportunities, ranked: undefined, queue: undefined }
  };
  const out = buildP1Bridge(withoutRanks, { now: NOW });
  assert.deepEqual(out.opportunities.ranked, [], "compareOpportunities 로 대체하지 않는다");
  assert.deepEqual(out.opportunities.queue, [], "opportunityQueue 로 대체하지 않는다");
});

test("합계 — 값이 있는 건만 더하고, 몇 건이 값 있는지 함께 남긴다", () => {
  const t = bridge.opportunities.totals;
  assert.equal(t.count, 3);
  assert.equal(t.expectedRevenueKnown, 2);
  assert.equal(t.expectedRevenue, 3_000_000);
  assert.equal(t.netProfitKnown, 2);
  assert.equal(t.hoursKnown, 2);
  assert.ok(bridge.privacy, "소유자/뷰어 구분 표시를 함께 넘긴다");
  assert.equal(bridge.privacy.scope, "owner");
});

test("브리지는 화면을 마운트하지 않고, 전략 index 는 어댑터를 export 하지 않는다(순환 없음)", () => {
  const index = fs.readFileSync(path.join(repo, "modules/strategy/index.mjs"), "utf8");
  assert.equal(index.includes("p1-adapter"), false);
  const adapter = fs.readFileSync(path.join(repo, "modules/strategy/p1-adapter.mjs"), "utf8");
  /* 'amountsVisible' 같은 단어에 걸리지 않도록 마운트 모듈 import·호출만 검사합니다. */
  assert.equal(/p1\/mount|mountPanel|mountSection/.test(adapter), false, "어댑터는 마운트를 하지 않는다");
});

console.log("\nSTRATEGY-P1-ADAPTER: ALL " + passed + " TESTS PASSED");
