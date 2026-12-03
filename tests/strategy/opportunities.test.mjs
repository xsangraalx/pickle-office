/**
 * VILLAGE-NIGHT-G | 사업 기회 관리센터 검사
 * 사용: node tests/strategy/opportunities.test.mjs
 *
 * 실제 제안 데이터는 쓰지 않습니다. 모든 값은 합성입니다.
 */
import assert from "node:assert/strict";
import {
  OPPORTUNITY_ERROR,
  OPPORTUNITY_WARNING,
  dueLabel,
  normalizeOpportunities,
  opportunityQueue,
  partitionByOrigin,
  pipelineSummary,
  rankOpportunities,
  recentOpportunities
} from "../../modules/strategy/opportunities.mjs";
import { OPPORTUNITY_CATEGORY, OPPORTUNITY_STATUS, ORIGIN } from "../../modules/strategy/constants.mjs";

const TODAY = "2026-12-03";
const NOW = Date.parse("2026-12-03T00:00:00Z");

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log("PASS", name);
}

const actual = {
  id: "op-actual",
  title: "합성 공구 제안",
  category: OPPORTUNITY_CATEGORY.GROUP_BUY,
  origin: ORIGIN.ACTUAL,
  status: OPPORTUNITY_STATUS.IN_PROGRESS,
  expected_revenue: 2_000_000,
  initial_cost: 100_000,
  estimated_hours: 10,
  recurring_potential: "low",
  probability: 0.8,
  due: "2026-12-05",
  owner: "kkoomi",
  source_link: "https://example.test/offer/1"
};

const ai = {
  id: "op-ai",
  title: "합성 AI 아이디어",
  category: OPPORTUNITY_CATEGORY.NEW_BUSINESS_IDEA,
  origin: ORIGIN.AI_RECOMMENDED,
  status: OPPORTUNITY_STATUS.REVIEWING,
  expected_revenue: null,
  initial_cost: null,
  estimated_hours: null,
  recurring_potential: "high",
  memo: "규칙 엔진이 제안한 아이디어"
};

test("실제 제안과 AI 추천을 나눠 담는다", () => {
  const result = normalizeOpportunities([actual, ai], { now: NOW, today: TODAY });
  assert.equal(result.ok, true);
  const groups = partitionByOrigin(result.items);
  assert.equal(groups.actual.length, 1);
  assert.equal(groups.aiRecommended.length, 1);
  assert.equal(groups.actual[0].ownerStaffId, "kkomi", "별칭 kkoomi → kkomi");
  assert.equal(groups.aiRecommended[0].originLabel, "AI 추천");
});

test("실제 제안은 근거(원본 링크/참조)가 없으면 거부한다", () => {
  const result = normalizeOpportunities([{ ...actual, source_link: null, evidence: [] }], { now: NOW, today: TODAY });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.code === OPPORTUNITY_ERROR.EVIDENCE_REQUIRED));
});

test("AI 추천에는 외부 원본 링크를 붙일 수 없다", () => {
  const result = normalizeOpportunities([{ ...ai, source_link: "https://example.test/x" }], { now: NOW, today: TODAY });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.code === OPPORTUNITY_ERROR.SOURCE_LINK_NOT_ALLOWED));
});

test("값이 없으면 0 이 아니라 null 이고 점수에서 빠진다", () => {
  const [, recommended] = normalizeOpportunities([actual, ai], { now: NOW, today: TODAY }).items;
  assert.equal(recommended.expectedRevenue, null);
  assert.equal(recommended.netProfit, null);
  assert.equal(recommended.hourlyYield, null);
  assert.equal(recommended.score, null, "반복 가능성만으로 점수를 만들지 않는다");
  assert.equal(recommended.dataState, "partial");
});

test("비교 점수 — 시간당 이익·순이익·반복·확률 가중", () => {
  const [item] = normalizeOpportunities([actual], { now: NOW, today: TODAY }).items;
  assert.equal(item.netProfit, 1_900_000);
  assert.equal(item.hourlyYield, 190_000);
  assert.equal(item.roi, 1900);
  assert.ok(item.score > 60 && item.score <= 100, `score=${item.score}`);
});

test("순위는 점수순이고 거절·완료는 빠진다", () => {
  const declined = { ...actual, id: "op-declined", status: OPPORTUNITY_STATUS.DECLINED, title: "거절된 제안" };
  const items = normalizeOpportunities([actual, ai, declined], { now: NOW, today: TODAY }).items;
  const ranked = rankOpportunities(items);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].id, "op-actual");
  assert.equal(ranked[0].rank, 1);
  assert.ok(ranked[1].reasons.includes("AI 추천 — 실제 제안 아님"));
});

test("파이프라인 합계는 실제/AI 추천을 따로 낸다", () => {
  const items = normalizeOpportunities([actual, ai], { now: NOW, today: TODAY }).items;
  const summary = pipelineSummary(items, { now: NOW, today: TODAY });
  assert.equal(summary.total.count, 2);
  assert.equal(summary.actual.expectedRevenueSum, 2_000_000);
  assert.equal(summary.aiRecommended.expectedRevenueSum, 0);
  assert.equal(summary.aiRecommended.expectedRevenueKnown, 0, "비어 있는 값을 0 으로 세지 않는다");
  assert.equal(summary.byCategory.group_buy.count, 1);
  assert.equal(summary.byCategory.new_business_idea.aiRecommended, 1);
});

test("마감 임박·지남을 구분한다", () => {
  const items = normalizeOpportunities([
    { ...actual, id: "op-soon", due: "2026-12-04" },
    { ...actual, id: "op-late", due: "2026-12-01" }
  ], { now: NOW, today: TODAY }).items;
  assert.equal(items[0].daysLeft, 1);
  assert.equal(items[0].overdue, false);
  assert.equal(items[1].overdue, true);
  assert.equal(dueLabel(items[0], TODAY), "D-1");
  assert.equal(dueLabel(items[1], TODAY), "마감 2일 지남");
  const queue = opportunityQueue(items, { now: NOW, today: TODAY });
  assert.equal(queue[0].id, "op-late", "지난 것이 먼저");
});

test("담당자 별칭과 목표 ID 를 검사한다", () => {
  const result = normalizeOpportunities([
    { ...actual, id: "op-owner", owner: "porori", linked_goal_id: "M27-01-03" }
  ], { now: NOW, today: TODAY });
  assert.equal(result.ok, true);
  assert.equal(result.items[0].ownerStaffId, "porori");
  const bad = normalizeOpportunities([
    { ...actual, id: "op-goal", linked_goal_id: "M27-1-3" }
  ], { now: NOW, today: TODAY });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some(error => error.code === OPPORTUNITY_ERROR.GOAL_ID_INVALID));
  const unknown = normalizeOpportunities([{ ...actual, id: "op-unknown", owner: "외부업체" }], { now: NOW, today: TODAY });
  assert.ok(unknown.warnings.some(warning => warning.code === OPPORTUNITY_WARNING.OWNER_UNKNOWN));
});

test("화면에는 열린 것 + 최근 닫힌 것만 — 수년치 이력을 매번 그리지 않는다", () => {
  const items = normalizeOpportunities([
    { ...actual, id: "open-old", due: "2025-01-10", status: "in_progress" },
    { ...actual, id: "closed-recent", due: "2026-11-20", status: "done" },
    { ...actual, id: "closed-old", due: "2025-02-01", status: "done" }
  ], { now: NOW, today: TODAY }).items;
  const recent = recentOpportunities(items, { today: TODAY, days: 120 });
  assert.deepEqual(recent.map(item => item.id).sort(), ["closed-recent", "open-old"]);
});

test("모든 분류를 받는다 (5종)", () => {
  const categories = Object.values(OPPORTUNITY_CATEGORY);
  assert.equal(categories.length, 5);
  const result = normalizeOpportunities(categories.map((category, index) => ({
    ...actual,
    id: `op-cat-${index}`,
    category
  })), { now: NOW, today: TODAY });
  assert.equal(result.ok, true);
  assert.equal(new Set(result.items.map(item => item.category)).size, 5);
});

console.log(`strategy/opportunities: ALL ${count} TEST GROUPS PASSED`);
