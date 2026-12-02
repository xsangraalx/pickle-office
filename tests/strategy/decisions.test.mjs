/**
 * VILLAGE-NIGHT-G | 의사결정 기록장 검사
 * 사용: node tests/strategy/decisions.test.mjs
 *
 * 과거 결정을 만들어내지 않는지가 이 검사의 핵심입니다.
 * 실제 개인 기록은 쓰지 않습니다(합성).
 */
import assert from "node:assert/strict";
import {
  DECISION_ERROR,
  DECISION_WARNING,
  decisionAccuracy,
  dueReviews,
  normalizeDecisions,
  proposalFromAdvice
} from "../../modules/strategy/decisions.mjs";
import { DECISION_ORIGIN, DECISION_OUTCOME } from "../../modules/strategy/constants.mjs";

const NOW = Date.parse("2026-12-03T00:00:00Z");
const TODAY = "2026-12-03";
const OPTIONS = { now: NOW, today: TODAY };

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log("PASS", name);
}

const actual = {
  id: "d-1",
  title: "합성 결정: 반자동화로 전환",
  origin: DECISION_ORIGIN.ACTUAL,
  decided_at: "2026-11-01",
  decided_by: "owner",
  background: "플랫폼 약관 위험",
  evidence: [{ kind: "episode", ref: "memory/episodes/sample" }],
  alternatives: [
    { option: "계속 자동화", pros: "속도", cons: "제재 위험", rejected_because: "위험 우선" },
    "부분 자동화"
  ],
  expected_result: "제재 위험 감소",
  outcome: DECISION_OUTCOME.PENDING
};

test("실제 결정은 배경·대안·근거·회고 일정을 함께 만든다", () => {
  const result = normalizeDecisions([actual], OPTIONS);
  assert.equal(result.ok, true);
  const item = result.items[0];
  assert.equal(item.originLabel, "실제 결정");
  assert.equal(item.alternatives.length, 2);
  assert.equal(item.alternatives[0].rejectedBecause, "위험 우선");
  assert.equal(item.reviews[30].dueAt, "2026-12-01");
  assert.equal(item.reviews[90].dueAt, "2027-01-30");
  assert.equal(item.reviews[30].due, true, "12/1 회고가 12/3 현재 밀림");
  assert.equal(item.reviews[30].overdueDays, 2);
  assert.equal(item.reviewDue, true);
  assert.equal(item.dataState, "OK");
});

test("실제 결정에 결정일이 없으면 거부한다", () => {
  const result = normalizeDecisions([{ ...actual, decided_at: null }], OPTIONS);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.code === DECISION_ERROR.DATE_REQUIRED));
});

test("실제 결정에 근거가 없으면 거부한다 — 과거 결정을 지어내지 않는다", () => {
  const result = normalizeDecisions([{ ...actual, evidence: [] }], OPTIONS);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.code === DECISION_ERROR.EVIDENCE_REQUIRED));
});

test("AI 제안은 결정일·실제 결과를 가질 수 없다", () => {
  const proposal = { ...actual, origin: DECISION_ORIGIN.AI_PROPOSAL, decided_at: null, evidence: [], actual_result: null };
  const withDate = normalizeDecisions([{ ...proposal, decided_at: "2026-11-20" }], OPTIONS);
  assert.equal(withDate.ok, false);
  assert.ok(withDate.errors.some(error => error.code === DECISION_ERROR.PROPOSAL_HAS_DATE));

  const withResult = normalizeDecisions([{ ...proposal, actual_result: "잘 됐다" }], OPTIONS);
  assert.equal(withResult.ok, false);
  assert.ok(withResult.errors.some(error => error.code === DECISION_ERROR.PROPOSAL_HAS_RESULT));

  const clean = normalizeDecisions([proposal], OPTIONS);
  assert.equal(clean.ok, true, "결정일·결과가 없으면 AI 제안으로 통과");
});

test("자문 제안을 결정 기록으로 승격해도 'AI 제안'으로만 남는다", () => {
  const created = proposalFromAdvice({
    id: "advice-hold-1",
    title: "합성 중단 제안",
    rationale: "시간당 이익이 낮음",
    expectedResult: "시간 회수"
  });
  assert.equal(created.ok, true);
  assert.equal(created.record.origin, DECISION_ORIGIN.AI_PROPOSAL);
  const result = normalizeDecisions([created.record], OPTIONS);
  assert.equal(result.ok, true);
  assert.equal(result.items[0].origin, DECISION_ORIGIN.AI_PROPOSAL);
  assert.equal(result.items[0].decidedAt, null);
  assert.equal(decisionAccuracy(result.items).actual, 0, "승격만으로 실제 결정이 생기지 않는다");
});

test("회고는 실제 결정만 대상으로 한다", () => {
  const proposal = { ...actual, id: "d-ai", origin: DECISION_ORIGIN.AI_PROPOSAL, decided_at: null, evidence: [] };
  const items = normalizeDecisions([actual, proposal], OPTIONS).items;
  const due = dueReviews(items);
  assert.equal(due.length, 1);
  assert.equal(due[0].decisionId, "d-1");
});

test("적중률 — 결과가 기록된 실제 결정만 분모", () => {
  const items = normalizeDecisions([
    { ...actual, id: "d-ok", outcome: DECISION_OUTCOME.SUCCESS, decided_at: "2026-11-20" },
    { ...actual, id: "d-fail", outcome: DECISION_OUTCOME.FAIL, decided_at: "2026-11-20" },
    { ...actual, id: "d-pending", outcome: DECISION_OUTCOME.PENDING, decided_at: "2026-11-20" },
    { ...actual, id: "d-ai", origin: DECISION_ORIGIN.AI_PROPOSAL, decided_at: null, evidence: [] }
  ], OPTIONS).items;
  const accuracy = decisionAccuracy(items);
  assert.equal(accuracy.actual, 3);
  assert.equal(accuracy.aiProposal, 1);
  assert.equal(accuracy.settled, 2);
  assert.equal(accuracy.success, 1);
  assert.equal(accuracy.successRate, 50);
});

test("대안이 비면 경고하고, 결과가 비면 경고한다 (기록 누락을 숨기지 않음)", () => {
  const result = normalizeDecisions([{
    ...actual,
    id: "d-sparse",
    alternatives: [],
    expected_result: null
  }], OPTIONS);
  assert.equal(result.ok, true);
  assert.ok(result.warnings.some(warning => warning.code === DECISION_WARNING.NO_ALTERNATIVES));
  assert.ok(result.warnings.some(warning => warning.code === DECISION_WARNING.NO_EXPECTED_RESULT));
});

test("회고 기록이 있으면 밀린 것으로 세지 않는다", () => {
  const result = normalizeDecisions([{
    ...actual,
    review_30: { note: "예상대로 위험 감소", recorded_at: "2026-12-01" },
    review_90: { note: null }
  }], OPTIONS);
  const item = result.items[0];
  assert.equal(item.reviews[30].due, false);
  assert.equal(item.reviews[30].note, "예상대로 위험 감소");
  assert.equal(item.reviews[90].due, false, "90일은 아직 도래 전");
});

test("연결(업무·자료·목표)을 보존한다", () => {
  const result = normalizeDecisions([{
    ...actual,
    task_ids: ["task-1", "task-2"],
    opportunity_id: "op-1",
    linked_goal_id: "M27-03-02",
    material_refs: ["doc:revenue-sheet-diagnosis"]
  }], OPTIONS);
  const links = result.items[0].links;
  assert.deepEqual([...links.taskIds], ["task-1", "task-2"]);
  assert.equal(links.opportunityId, "op-1");
  assert.equal(links.goalId, "M27-03-02");
  assert.deepEqual([...links.materialRefs], ["doc:revenue-sheet-diagnosis"]);
});

test("잘못된 목표 ID 는 오류", () => {
  const result = normalizeDecisions([{ ...actual, linked_goal_id: "M27-A03-02" }], OPTIONS);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.code === DECISION_ERROR.GOAL_ID_INVALID));
});

console.log(`strategy/decisions: ALL ${count} TEST GROUPS PASSED`);
