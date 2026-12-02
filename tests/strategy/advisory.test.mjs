/**
 * VILLAGE-NIGHT-G | AI CEO 전략 자문 검사
 * 사용: node tests/strategy/advisory.test.mjs
 *
 * 확인하는 것
 *  - 9개 항목이 항상 같은 순서로 있다
 *  - 브리핑을 다시 실행하지 않는다(이미 만든 결과만 소비)
 *  - 꼬미 K3 신호 모듈을 재사용한다
 *  - 같은 입력이면 두 번 계산하지 않는다
 *  - 토큰 소진·재배정, 만다라트 다음 행동, 보류·중단 제안이 규칙대로 나온다
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  K_MODULE_PATH,
  buildAdvisoryPublicView,
  buildStrategyAdvisory,
  createAdvisoryService,
  digestOf,
  fromBriefing,
  syntheticBriefing
} from "../../modules/strategy/advisory.mjs";
import {
  ADVISORY_SECTION_ORDER,
  ADVICE_SEVERITY,
  FREEDOM_TARGET,
  ORIGIN
} from "../../modules/strategy/constants.mjs";

const NOW = Date.parse("2026-12-03T00:00:00Z");
const TODAY = "2026-12-03";

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log("PASS", name);
}

const briefing = syntheticBriefing({ date: TODAY });

const opportunity = {
  id: "op-1",
  title: "합성 기회",
  categoryLabel: "공동구매 제안",
  open: true,
  origin: ORIGIN.ACTUAL,
  due: "2026-12-05",
  daysLeft: 2,
  hourlyYield: 50_000,
  netProfit: 500_000,
  recurringLabel: "낮음",
  score: 70,
  ownerStaffId: "kkomi",
  evidence: [{ kind: "sheet", ref: "sheet:sample" }]
};

const baseInput = () => ({
  now: NOW,
  today: TODAY,
  briefing,
  staff: [
    { staffId: "kkomi", effectiveStatus: "quota_exhausted", activeTaskCount: 3, displayName: "꼬미" },
    { staffId: "porori", effectiveStatus: "working", activeTaskCount: 1, displayName: "포로리" },
    { staffId: "chatty", effectiveStatus: "idle", activeTaskCount: 0, displayName: "채티" }
  ],
  tasks: [
    { id: "t-1", title: "합성 위임 업무", status: "ready", assigneeId: "kkomi", dueAt: "2026-12-04" },
    { id: "t-2", title: "합성 반복 업무", status: "ready", assigneeId: "chatty", repetitive: true, minutesPerRun: 30, runsPerWeek: 5 },
    { id: "t-3", title: "합성 막힌 업무", status: "blocked", assigneeId: "porori", waitingDays: 4 }
  ],
  opportunities: [opportunity],
  decisions: [{
    id: "d-1",
    title: "합성 실제 결정",
    origin: ORIGIN.ACTUAL,
    reviewDue: true,
    reviews: { 30: { due: true, overdueDays: 5 }, 90: { due: false, overdueDays: 0 } },
    evidence: [{ kind: "episode", ref: "memory/episodes/sample" }]
  }],
  goals: [
    { goalId: "M27-01-01", title: "합성 목표 A", progress: null },
    { goalId: "M27-01-02", title: "합성 목표 B", progress: 40, dueAt: "2026-12-10" }
  ],
  revenue: {
    dataIntegration: "connected",
    dataBasis: "actual",
    metrics: {
      monthlyNetProfit: { value: 2_000_000 },
      targetAchievement: { value: 20 },
      recurringShare: { value: 10 }
    }
  },
  campaigns: [{ id: "c1", title: "합성 캠페인", completed: false, dday: 1 }],
  keywordChallengeRanks: [{ keyword: "합성키워드", rankDelta: -7 }]
});

test("9개 항목이 항상 같은 순서로 있다", () => {
  const view = buildStrategyAdvisory(baseInput());
  assert.deepEqual(Object.keys(view.sections), [...ADVISORY_SECTION_ORDER]);
  assert.equal(Object.keys(view.sections).length, 9);
});

test("브리핑은 이미 만든 결과만 소비하고 다시 실행하지 않는다", () => {
  const view = buildStrategyAdvisory(baseInput());
  assert.equal(view.briefing.consumed, true);
  assert.equal(view.briefing.builderCalled, false);
  assert.equal(view.briefing.source, "existing_briefing_result");
  const source = readFileSync(new URL("../../modules/strategy/advisory.mjs", import.meta.url), "utf8");
  assert.equal(/from\s+["'][^"']*briefing\.mjs["']/.test(source), false, "브리핑 빌더를 import 하지 않는다");
});

test("브리핑 결과 → 자문 입력 변환", () => {
  const mapped = fromBriefing(briefing);
  assert.equal(mapped.consumed, true);
  assert.equal(mapped.ownerItems.length, 3, "오늘 할 일·승인·검수");
  assert.equal(mapped.deadlineItems.length, 1);
  assert.equal(mapped.delegateItems.length, 1);
  assert.equal(fromBriefing(null).consumed, false);
});

test("꼬미 K3 신호 모듈을 그대로 재사용한다", () => {
  const view = buildStrategyAdvisory(baseInput());
  assert.ok(view.kSignals.length >= 2, "수익 감소·마감 임박·키워드 하락 중 최소 2건");
  assert.ok(view.kSignals.every(item => item.module === K_MODULE_PATH));
  assert.ok(view.kSignals.some(item => item.code === "K_IMMINENT_DEADLINE"));
  assert.ok(view.kSignals.some(item => item.code === "K_KEYWORD_RANK_DROP"));
  assert.equal(view.dataBasis.kModule, K_MODULE_PATH);
});

test("토큰 소진 — 재배정안을 제안하되 실행하지 않는다", () => {
  const view = buildStrategyAdvisory(baseInput());
  const token = view.sections.token_and_reassignment;
  const item = token.find(entry => entry.title.includes("토큰 소진"));
  assert.ok(item, "토큰 소진 항목");
  assert.equal(item.severity, ADVICE_SEVERITY.RISK);
  assert.equal(item.origin, ORIGIN.AI_RECOMMENDED);
  assert.equal(item.value.target, "chatty", "대기 업무가 가장 적은 직원");
  assert.ok(item.detail.includes("채티"));
  assert.equal(item.executable, false);
});

test("재배정 대상이 없으면 사용자 판단을 요청한다", () => {
  const input = baseInput();
  input.staff = [{ staffId: "kkomi", effectiveStatus: "quota_exhausted", activeTaskCount: 3, displayName: "꼬미" }];
  const view = buildStrategyAdvisory(input);
  const item = view.sections.token_and_reassignment.find(entry => entry.title.includes("토큰 소진"));
  assert.ok(item.detail.includes("재배정할 여유 직원이 없습니다"));
  assert.equal(item.value.target, null);
});

test("만다라트 — 측정 없는 목표에 지표를 붙이라고 하고, 마감 임박은 다르게 본다", () => {
  const view = buildStrategyAdvisory(baseInput());
  const items = view.sections.mandalart_next_actions;
  const unmeasured = items.find(item => item.id.includes("M27-01-01"));
  assert.ok(unmeasured.detail.includes("측정 지표"));
  assert.equal(unmeasured.severity, ADVICE_SEVERITY.WARN);
  const near = items.find(item => item.id.includes("M27-01-02"));
  assert.ok(near.detail.includes("7일 남았습니다"));
});

test("마감 임박 — 브리핑·일정·기회·회고를 한 섹션에 모은다", () => {
  const view = buildStrategyAdvisory(baseInput());
  const keys = view.sections.imminent_deadlines.map(item => item.id);
  assert.ok(keys.some(key => key.startsWith("imminent_deadlines:briefing")));
  assert.ok(keys.some(key => key.startsWith("imminent_deadlines:opportunity")));
  assert.ok(keys.some(key => key.startsWith("imminent_deadlines:decision_review")));
});

test("반복 업무 — 절감 시간이 없으면 계산하지 않는다고 말한다", () => {
  const input = baseInput();
  input.tasks = [{ id: "t-r", title: "합성 반복", status: "ready", assigneeId: "chatty", repetitive: true }];
  const view = buildStrategyAdvisory(input);
  const item = view.sections.repetitive_work_candidates[0];
  assert.equal(item.value.monthlyHours, null);
  assert.ok(item.detail.includes("계산하지 않았습니다"));
});

test("보류·중단 — 마감이 오래 지난 실제 기회만 제안한다", () => {
  const input = baseInput();
  input.opportunities = [
    { ...opportunity, id: "op-stale", daysLeft: -10 },
    { ...opportunity, id: "op-ai", origin: ORIGIN.AI_RECOMMENDED, daysLeft: -10, hourlyYield: null }
  ];
  const view = buildStrategyAdvisory(input);
  const suggestions = view.sections.hold_or_stop.map(item => item.id);
  assert.ok(suggestions.includes("hold_or_stop:opportunity:op-stale"));
  assert.ok(suggestions.includes("hold_or_stop:opportunity:op-ai"), "AI 추천도 별도 표기로 제안");
});

test("같은 입력이면 두 번 계산하지 않는다", () => {
  const service = createAdvisoryService({ now: () => NOW });
  const first = service.run(baseInput());
  const second = service.run(baseInput());
  assert.equal(first.execution.mode, "computed");
  assert.equal(second.execution.mode, "reused");
  assert.equal(service.stats().computations, 1);
  const changed = service.run({ ...baseInput(), tasks: [] });
  assert.equal(changed.execution.mode, "computed");
  assert.equal(service.stats().computations, 2);
});

test("입력 서명은 키 순서에 흔들리지 않는다", () => {
  assert.equal(digestOf({ a: 1, b: [2, 3] }), digestOf({ b: [2, 3], a: 1 }));
  assert.notEqual(digestOf({ a: 1 }), digestOf({ a: 2 }));
});

test("수익 목표 미달·반복 수익 부족을 수익화 기회에 넣는다", () => {
  const view = buildStrategyAdvisory(baseInput());
  const items = view.sections.revenue_opportunities;
  assert.ok(items.some(item => item.title.includes(`2031 목표의 20%`)));
  assert.ok(items.some(item => item.title.includes("반복 수익 비중")));
  assert.ok(items.some(item => item.title.includes("[실제 제안]")));
  assert.equal(FREEDOM_TARGET.monthlyNetProfit, 10_000_000);
});

test("AI 자문은 호출하지 않고 요청서만 남긴다", () => {
  const view = buildStrategyAdvisory(baseInput());
  assert.equal(view.aiAdvisor.status, "not_connected");
  assert.equal(view.aiAdvisor.request.task, "CEO_STRATEGY_ADVISORY");
  assert.ok(view.aiAdvisor.request.constraints.includes("비용 0원"));
});

test("공개 투영에는 제목·금액이 없다", () => {
  const view = buildStrategyAdvisory(baseInput());
  const publicView = buildAdvisoryPublicView(view);
  const text = JSON.stringify(publicView);
  assert.equal(text.includes("합성 기회"), false);
  assert.equal(text.includes("500000"), false);
  assert.equal(publicView.valuesExposed, false);
  assert.equal(publicView.summary.total, view.summary.total);
});

test("입력이 비어도 9개 섹션과 미연동 상태를 낸다", () => {
  const view = buildStrategyAdvisory({ now: NOW, today: TODAY });
  assert.equal(view.summary.total, 0);
  assert.equal(view.dataBasis.briefing, "not_connected");
  assert.equal(view.briefing.consumed, false);
  assert.equal(Object.keys(view.sections).length, 9);
});

console.log(`strategy/advisory: ALL ${count} TEST GROUPS PASSED`);
