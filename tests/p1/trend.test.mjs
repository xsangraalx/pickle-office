/**
 * VILLAGE-V1.2-P1 | 자동화 스튜디오(트렌드 레이더) 검사 — 꼬미 K2 재사용
 * 사용: node tests/p1/trend.test.mjs
 */
import assert from "node:assert/strict";
import { buildTrendView, buildTrendPublicView, DELEGATED_TO } from "../../modules/p1/trend-radar.mjs";
import { buildTrendRadar } from "../../integration/daily-ops/trend-radar.mjs";
import { syntheticTrends } from "./fixtures.mjs";

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log("PASS", name);
}

test("꼬미 K2 모듈을 그대로 쓴다", () => {
  assert.match(DELEGATED_TO, /trend-radar\.mjs@760485c/);
  const radar = buildTrendRadar({ trends: syntheticTrends(), nowIso: "2026-12-03T00:00:00Z" });
  assert.equal(radar.totalCount, 2, "모르는 분야는 버린다");
  assert.ok(radar.items.every(item => item.opportunityScore >= 0));
});

test("확인되지 않은 수치는 null + 미확인", () => {
  const view = buildTrendView({ trends: syntheticTrends(), nowIso: "2026-12-03T00:00:00Z" });
  const beauty = view.items.find(item => item.category === "beauty");
  assert.equal(beauty.searchVolume, null);
  assert.equal(beauty.engagementRate, null);
  assert.deepEqual(beauty.unconfirmed, ["검색량", "참여율"]);
  assert.equal(beauty.verified, false);
  assert.equal(view.totals.unconfirmedMetrics, 2);
});

test("키챌·CRM·발행 이력 연결", () => {
  const view = buildTrendView({
    trends: syntheticTrends(),
    keywordChallengeRanks: [{ keyword: "합성 키워드", currentRank: 8, rankDelta: -7, needsReinforcement: true }],
    crmItems: [{ keyword: "합성 키워드", reward: 22000 }],
    contents: [{ keyword: "합성 키워드", title: "합성 글" }],
    nowIso: "2026-12-03T00:00:00Z"
  });
  const beauty = view.items.find(item => item.category === "beauty");
  assert.equal(beauty.keywordChallenge.currentRank, 8);
  assert.equal(beauty.estimatedCrmReward, 22000);
  assert.equal(beauty.publishedCount, 1);
  assert.ok(beauty.opportunityScore > 0);
});

test("분야 → 발행 계정, AI 는 계정 미정", () => {
  const view = buildTrendView({ trends: syntheticTrends(), nowIso: "2026-12-03T00:00:00Z" });
  assert.equal(view.byField.beauty.accountId, "xsangraalx");
  assert.equal(view.byField.living.accountId, "mirca1004");
  assert.equal(view.byField.parenting.accountId, "tatu1545");
  assert.equal(view.byField.ai.accountId, null);
  assert.equal(view.byField.parenting.state, "NOT_CONNECTED");
});

test("발행 후보 — 초안, 계정 미정은 숨기지 않는다", () => {
  const view = buildTrendView({
    trends: syntheticTrends(),
    mandalartGoalIds: ["M27-01-01", "M27-02-03"],
    nowIso: "2026-12-03T00:00:00Z"
  });
  assert.ok(view.candidates.length >= 2);
  const ai = view.candidates.find(item => item.category === "ai");
  assert.equal(ai.accountId, null);
  assert.equal(ai.accountState, "NOT_CONNECTED");
  assert.equal(ai.dispatch.status, "draft");
  assert.deepEqual(ai.goalCandidates, ["M27-01-01", "M27-02-03"]);
});

test("분야별 상위 2개까지만 후보", () => {
  const many = Array.from({ length: 5 }, (_, index) => ({
    id: `T${index}`, category: "beauty", keyword: `합성${index}`, source: "manual", observedAt: "2026-12-01"
  }));
  const view = buildTrendView({ trends: many, nowIso: "2026-12-03T00:00:00Z" });
  assert.equal(view.candidates.filter(item => item.category === "beauty").length, 2);
});

test("데이터가 없으면 미연동", () => {
  const view = buildTrendView({});
  assert.equal(view.dataIntegration, "NOT_CONNECTED");
  assert.equal(view.collection.label, "미연동");
  assert.equal(view.items.length, 0);
  assert.equal(view.candidates.length, 0);
});

test("공개 투영 — 키워드·계정 없음", () => {
  const view = buildTrendView({ trends: syntheticTrends(), nowIso: "2026-12-03T00:00:00Z" });
  const published = buildTrendPublicView(view);
  const text = JSON.stringify(published);
  assert.equal(published.valuesExposed, false);
  assert.ok(!text.includes("합성 키워드"));
  assert.ok(!text.includes("xsangraalx"));
});

console.log(`trend: ALL ${count} TEST GROUPS PASSED`);
