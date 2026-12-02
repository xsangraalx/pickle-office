/**
 * VILLAGE-NIGHT-G | 통합 뷰·공개 투영 검사
 * 사용: node tests/strategy/view.test.mjs
 */
import assert from "node:assert/strict";
import {
  MOUNT_MAP,
  buildStrategyPublicView,
  buildStrategyView,
  emptyStrategyView
} from "../../modules/strategy/view.mjs";
import { ADVISORY_SECTION_ORDER, OPPORTUNITY_CATEGORY, ORIGIN } from "../../modules/strategy/constants.mjs";

const NOW = Date.parse("2026-12-03T00:00:00Z");
const TODAY = "2026-12-03";

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log("PASS", name);
}

const dataset = () => ({
  opportunities: [
    {
      id: "op-a", title: "합성 실제 공구", category: OPPORTUNITY_CATEGORY.GROUP_BUY, origin: ORIGIN.ACTUAL,
      status: "in_progress", expected_revenue: 1_000_000, estimated_hours: 5, initial_cost: 0,
      due: "2026-12-05", owner: "kkomi", source_link: "https://example.test/a"
    },
    {
      id: "op-b", title: "합성 AI 아이디어", category: OPPORTUNITY_CATEGORY.NEW_BUSINESS_IDEA, origin: ORIGIN.AI_RECOMMENDED,
      status: "reviewing", memo: "규칙 제안"
    }
  ],
  decisions: [
    {
      id: "d-a", title: "합성 실제 결정", origin: "actual", decided_at: "2026-11-20",
      evidence: [{ kind: "episode", ref: "memory/episodes/sample" }], outcome: "pending"
    },
    {
      id: "d-b", title: "합성 AI 제안", origin: "ai_proposal"
    }
  ],
  months: [
    { period: "2026-11", revenue: 3_000_000, directCost: 500_000, commonCost: 300_000, recurringRevenue: 600_000, state: "confirmed" }
  ],
  briefing: {
    baseDate: TODAY,
    todayTodos: [{ id: "todo", title: "합성 할 일", dueDate: TODAY }],
    imminentDeadlines: [],
    reviewNeeded: [],
    pendingApprovals: [],
    incompleteTasks: []
  },
  goals: [{ goalId: "M27-02-01", title: "합성 목표", progress: null }],
  staff: [{ staffId: "kkomi", effectiveStatus: "working", activeTaskCount: 1 }]
});

test("4개 모듈을 한 뷰로 조립한다", () => {
  const view = buildStrategyView(dataset(), { now: NOW, today: TODAY, scope: "owner" });
  assert.equal(view.opportunities.items.length, 2);
  assert.equal(view.decisions.items.length, 2);
  assert.equal(Object.keys(view.advisory.sections).length, 9);
  assert.equal(view.freedom.metrics.monthlyNetProfit.value, 2_200_000);
  assert.equal(view.status.level, "OK");
});

test("실제/AI 추천 구분이 뷰 끝까지 유지된다", () => {
  const view = buildStrategyView(dataset(), { now: NOW, today: TODAY, scope: "owner" });
  assert.equal(view.separation.opportunities.actual, 1);
  assert.equal(view.separation.opportunities.aiRecommended, 1);
  assert.equal(view.separation.decisions.actual, 1);
  assert.equal(view.separation.decisions.aiProposal, 1);
  assert.ok(view.separation.advisory.aiRecommended >= 1);
  assert.equal(view.opportunities.actual[0].origin, ORIGIN.ACTUAL);
  assert.equal(view.opportunities.aiRecommended[0].origin, ORIGIN.AI_RECOMMENDED);
});

test("마운트 지도 — 새 건물을 만들지 않는다", () => {
  const view = buildStrategyView({}, { now: NOW });
  assert.equal(view.mount.hq.buildingId, "hq");
  assert.equal(view.mount.hqCeo.buildingId, "hq");
  assert.equal(view.mount.revenue.buildingId, "revenue");
  assert.deepEqual(Object.keys(MOUNT_MAP).sort(), ["hq", "hqCeo", "revenue"]);
});

test("공개 투영에는 제목·금액·결정 내용이 없다", () => {
  const view = buildStrategyView(dataset(), { now: NOW, today: TODAY, scope: "owner" });
  const publicView = buildStrategyPublicView(view);
  const text = JSON.stringify(publicView);
  for (const secret of ["합성 실제 공구", "합성 AI 아이디어", "합성 실제 결정", "1,000,000", "1000000", "2200000"]) {
    assert.equal(text.includes(secret), false, `노출: ${secret}`);
  }
  assert.equal(publicView.valuesExposed, false);
  assert.equal(publicView.separation.opportunities.actual, 1);
  assert.deepEqual(Object.keys(publicView.advisory.sections), [...ADVISORY_SECTION_ORDER]);
});

test("빈 데이터도 오류 없이 미연동으로 그린다", () => {
  const view = emptyStrategyView({ now: NOW, today: TODAY });
  assert.equal(view.status.level, "NOT_CONNECTED");
  assert.equal(view.opportunities.items.length, 0);
  assert.equal(view.freedom.dataBasis, "not_connected");
  assert.equal(view.advisory.summary.total, 0);
  const publicView = buildStrategyPublicView(view);
  assert.equal(publicView.valuesExposed, false);
});

test("브리핑을 넘기면 같은 브리핑을 다시 만들지 않고 자문에 쓴다", () => {
  const view = buildStrategyView(dataset(), { now: NOW, today: TODAY, scope: "owner" });
  assert.equal(view.advisory.briefing.consumed, true);
  assert.equal(view.advisory.briefing.builderCalled, false);
  assert.ok(view.advisory.sections.owner_must_do_today.some(item => item.title.includes("합성 할 일")));
});

test("오류가 있는 입력은 값이 아니라 오류로 남는다", () => {
  const view = buildStrategyView({
    opportunities: [{ id: "bad", title: "근거 없는 실제 제안", category: "group_buy", origin: "actual" }]
  }, { now: NOW, today: TODAY });
  assert.equal(view.opportunities.items.length, 0);
  assert.ok(view.opportunities.errors.some(error => error.code === "OPPORTUNITY_EVIDENCE_REQUIRED"));
  assert.equal(view.status.level, "NOT_CONNECTED", "잘못된 입력을 연결로 세지 않는다");
});

console.log(`strategy/view: ALL ${count} TEST GROUPS PASSED`);
