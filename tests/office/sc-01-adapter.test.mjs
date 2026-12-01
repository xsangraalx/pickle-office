/**
 * SC-01 / OFFICE-CONTRACT-ADAPTER 회귀 테스트
 * 합성 데이터만 사용한다. 실제 업무·개인정보·인증정보 없음.
 *
 * 검증 범위
 *  - 목표 ID: M27-01-01 형식, 2028+ 연도 확장, 레지스트리 소속, 명시적 거부, 레거시 보존
 *  - 이벤트 카탈로그: 단일 계약 카탈로그, 미등록/출처 불일치/예약 이벤트 진단
 *  - 알림 해소: 승인 완료·거절·수정 요청·무효화, 사용량 검증된 복귀, 재발, stale 방지
 *  - 정상 처리 후 pending 0 · degraded false
 */

import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

import { createTaskStore } from "../../modules/office/tasks.mjs";
import { createStaffStatusStore } from "../../modules/office/staff-status.mjs";
import { createApprovalStore } from "../../modules/office/approvals.mjs";
import { createNotificationStore } from "../../modules/office/notifications.mjs";
import { createBriefingService } from "../../modules/office/briefing.mjs";
import { createHandoffStore } from "../../modules/office/handoff.mjs";
import { createActivityLog } from "../../modules/office/activity-log.mjs";
import { createVillageBridge } from "../../modules/office/village-bridge.mjs";
import { createOfficeSystem, createPublicVillageView } from "../../modules/office/office-system.mjs";
import { createGoalRegistry } from "../../modules/office/goals.mjs";
import { catalog, CONTRACT_VERSION } from "../../contracts/shared-contract.mjs";

let offset = 0;
const clock = () => Date.now() + offset;

const ownerContext = Symbol("TEST-OWNER");
const staffContexts = { porori: Symbol("P"), kkomi: Symbol("K"), gomdeng: Symbol("G"), chatty: Symbol("C") };

const GOAL_REGISTRY = createGoalRegistry({
  version: "2027.1",
  approvedAt: "2026-12-01T00:00:00.000Z",
  ids: ["M27-01-01", "M28-01-01", "M27-02-03"],
  evidenceRef: "synthetic:registry"
});

function buildSystem({ goalRegistry = GOAL_REGISTRY, staleAfterMs = 30 * 60 * 1000 } = {}) {
  const office = createOfficeSystem({
    authorizeDecision: async ({ context }) => ({
      allowed: context === ownerContext,
      actorId: context === ownerContext ? "owner" : "unknown"
    }),
    authorizeAction: async ({ context }) => {
      const staffId = Object.keys(staffContexts).find(id => staffContexts[id] === context);
      return {
        allowed: Boolean(staffId) || context === ownerContext,
        actorId: context === ownerContext ? "owner" : (staffId ?? "unknown")
      };
    },
    clock,
    goalRegistry
  });

  const staffStore = createStaffStatusStore({ clock, staleAfterMs });
  const notificationStore = createNotificationStore({ clock });
  const activityLog = createActivityLog({ clock, goalRegistry });
  const briefingService = createBriefingService({
    taskStore: office.taskStore,
    staffStore,
    approvalStore: office.approvalStore,
    notificationStore,
    clock
  });

  const bridge = createVillageBridge({
    taskStore: office.taskStore,
    staffStore,
    approvalStore: office.approvalStore,
    notificationStore,
    briefingService,
    handoffStore: office.handoffStore,
    activityLog,
    clock,
    goalRegistry
  });

  bridge.start();

  return {
    ...office,
    staffStore,
    notificationStore,
    activityLog,
    bridge
  };
}

const createTask = (system, overrides = {}) => system.taskStore.create({
  title: "TEST-PRIVATE-TITLE",
  description: "TEST-PRIVATE-DESCRIPTION",
  assigneeId: "porori",
  priority: "normal",
  goalIds: ["M27-01-01"],
  ...overrides
});

const toApprovalPending = (system, overrides = {}) => {
  const task = createTask(system, overrides);
  system.taskStore.transition(task.id, "ready");
  system.taskStore.transition(task.id, "in_progress");
  system.taskStore.addEvidence(task.id, "synthetic:evidence:1");
  system.taskStore.transition(task.id, "review");
  system.taskStore.transition(task.id, "approval_pending");
  return system.taskStore.get(task.id);
};

const unresolved = (system, type) =>
  system.notificationStore.list({ unresolvedOnly: true }).filter(n => n.type === type);

// ---------- 1. 계약 카탈로그 ----------
{
  const x = catalog();
  assert.equal(x.direct.length, 17);
  assert.equal(x.derived.length, 1);
  assert.equal(x.reserved.length, 4);

  const system = buildSystem();
  const diag = system.bridge.getDiagnostics();
  assert.equal(diag.contract.contractVersion, CONTRACT_VERSION);
  assert.deepEqual(diag.contract.eventCatalog, { direct: 17, derived: 1, reserved: 4 });
  assert.equal(diag.contract.goalRegistry, "connected");
}

// ---------- 2. 목표 ID ----------
{
  const system = buildSystem();

  // 2.1 계약 형식 수용 + 노출 경로 보존
  const task = createTask(system, { goalIds: ["M27-01-01", "M27-01-01"] });
  assert.deepEqual(task.goalIds, ["M27-01-01"]);

  const snapshot = system.bridge.getSnapshot();
  const exposed = snapshot.tasks.find(item => item.id === task.id);
  assert.deepEqual(exposed.goalIds, ["M27-01-01"]);

  // 2.2 2028년 이후 연도 확장
  const future = createTask(system, { goalIds: ["M28-01-01"] });
  assert.deepEqual(future.goalIds, ["M28-01-01"]);

  // 2.3 레지스트리에 없는 목표는 명시적 거부
  assert.throws(() => createTask(system, { goalIds: ["M27-01-02"] }), /UNKNOWN_GOAL_ID/);
  assert.throws(() => createTask(system, { goalIds: ["M27-01-01", "M29-01-01"] }), /UNKNOWN_GOAL_ID/);

  // 2.4 형식 위반은 명시적 거부 (자동 삭제 없음)
  assert.throws(() => createTask(system, { goalIds: ["M99"] }), /INVALID_GOAL_ID/);
  assert.throws(() => createTask(system, { goalIds: ["M27-9-1"] }), /INVALID_GOAL_ID/);
  assert.throws(() => createTask(system, { goalIds: "M27-01-01" }), /INVALID_GOAL_IDS/);

  // 2.5 기존(M01~M08) 목표 ID는 레거시로 보존, 자동 변환·삭제 없음
  const legacy = createTask(system, { goalIds: ["M04", "M04-01"] });
  assert.deepEqual(legacy.goalIds, ["M04", "M04-01"]);
  const legacyExposed = system.bridge.getSnapshot().tasks.find(item => item.id === legacy.id);
  assert.deepEqual(legacyExposed.goalIds, ["M04", "M04-01"]);

  // 2.6 레지스트리 미연결 시 형식만 검사하고 상태를 진단에 남긴다
  const noRegistry = buildSystem({ goalRegistry: null });
  assert.equal(noRegistry.bridge.getDiagnostics().contract.goalRegistry, "not_connected");
  assert.deepEqual(createTask(noRegistry, { goalIds: ["M27-01-01"] }).goalIds, ["M27-01-01"]);
  assert.throws(() => createTask(noRegistry, { goalIds: ["M99"] }), /INVALID_GOAL_ID/);
}

// ---------- 3. 이벤트 카탈로그 진단 ----------
{
  const stubListeners = {};
  const errorsSeen = [];
  const activity = createActivityLog({ clock });
  const deps = {
    taskStore: {
      get: () => null,
      list: () => [],
      subscribe: fn => { stubListeners.office_01 = fn; return () => {}; }
    },
    staffStore: {
      get: () => null,
      list: () => [],
      subscribe: fn => { stubListeners.office_02 = fn; return () => {}; }
    },
    approvalStore: {
      get: () => null,
      list: () => [],
      subscribe: fn => { stubListeners.office_03 = fn; return () => {}; }
    },
    notificationStore: {
      create: input => ({ id: "stub", ...input }),
      list: () => [],
      resolve: () => {},
      subscribe: fn => { stubListeners.office_04 = fn; return () => {}; }
    },
    briefingService: { generate: () => ({}) },
    handoffStore: {
      list: () => [],
      subscribe: fn => { stubListeners.office_06 = fn; return () => {}; }
    },
    activityLog: activity,
    clock
  };

  const bridge = createVillageBridge(deps);
  bridge.start();

  const nowIso = new Date(clock()).toISOString();
  const fire = (source, event) => stubListeners[source](event);

  fire("office_01", { type: "task.unknown_type", task: { id: "synthetic-1" }, timestamp: nowIso });
  fire("office_01", { type: "approval.requested", approval: { id: "synthetic-2" }, timestamp: nowIso });
  fire("office_02", { type: "source.checked", staff: { id: "synthetic-3" }, timestamp: nowIso });
  // 파생 이벤트는 store 발행 대상이 아니므로 비활성으로 거부된다.
  fire("office_01", { type: "task.completed", task: { id: "synthetic-5", status: "completed", assigneeId: "gomdeng" }, timestamp: nowIso });
  fire("office_03", { type: "approval.decided", approval: { id: "synthetic-4", status: "approved" }, timestamp: nowIso });

  const diag = bridge.getDiagnostics();
  const codes = diag.errors.map(e => e.errorCode);

  assert.ok(codes.includes("EVENT_TYPE_NOT_REGISTERED"));
  assert.ok(codes.includes("SOURCE_TYPE_MISMATCH"));
  assert.ok(codes.includes("EVENT_NOT_ACTIVE"));
  assert.equal(diag.pendingCount, 0);
  assert.equal(diag.degraded, false);

  // 진단에는 원문 payload가 남지 않는다.
  const serialized = JSON.stringify(diag.errors);
  assert.ok(!serialized.includes("synthetic-1"));
  assert.ok(!serialized.includes("TEST-PRIVATE"));
  assert.deepEqual(errorsSeen, []);
}

// ---------- 4. 승인 알림 해소 ----------
{
  // 4.1 승인 완료
  const system = buildSystem();
  const task = toApprovalPending(system);
  const approval = system.approvalStore.request({
    taskId: task.id,
    requestedBy: "porori",
    category: "task_completion",
    description: "TEST",
    evidenceRefs: ["synthetic:evidence:1"]
  });

  assert.equal(unresolved(system, "approval_request").length, 1);

  await system.approvalStore.decide(approval.id, { status: "approved", note: "TEST" }, ownerContext);
  assert.equal(unresolved(system, "approval_request").length, 0);
  assert.equal(system.approvalStore.get(approval.id).status, "approved");

  // 4.2 거절
  const rejectSystem = buildSystem();
  const rejectTask = toApprovalPending(rejectSystem);
  const rejectApproval = rejectSystem.approvalStore.request({
    taskId: rejectTask.id,
    requestedBy: "porori",
    category: "task_completion",
    description: "TEST",
    evidenceRefs: ["synthetic:evidence:1"]
  });
  await rejectSystem.approvalStore.decide(rejectApproval.id, { status: "rejected", note: "TEST" }, ownerContext);
  assert.equal(unresolved(rejectSystem, "approval_request").length, 0);

  // 4.3 수정 요청
  const revisionSystem = buildSystem();
  const revisionTask = toApprovalPending(revisionSystem);
  const revisionApproval = revisionSystem.approvalStore.request({
    taskId: revisionTask.id,
    requestedBy: "porori",
    category: "task_completion",
    description: "TEST",
    evidenceRefs: ["synthetic:evidence:1"]
  });
  await revisionSystem.approvalStore.decide(revisionApproval.id, { status: "revision_requested", note: "TEST" }, ownerContext);
  assert.equal(unresolved(revisionSystem, "approval_request").length, 0);

  // 4.4 무효화
  const invalidSystem = buildSystem();
  const invalidTask = toApprovalPending(invalidSystem);
  invalidSystem.approvalStore.request({
    taskId: invalidTask.id,
    requestedBy: "porori",
    category: "task_completion",
    description: "TEST",
    evidenceRefs: ["synthetic:evidence:1"]
  });
  invalidSystem.taskStore.transition(invalidTask.id, "in_progress");
  assert.equal(invalidSystem.approvalStore.list({ status: "invalidated" }).length, 1);
  assert.equal(unresolved(invalidSystem, "approval_request").length, 0);

  // 4.5 해소 후 재발은 새 알림 1건
  const recurrence = buildSystem();
  const firstTask = toApprovalPending(recurrence);
  const firstApproval = recurrence.approvalStore.request({
    taskId: firstTask.id,
    requestedBy: "porori",
    category: "task_completion",
    description: "TEST",
    evidenceRefs: ["synthetic:evidence:1"]
  });
  await recurrence.approvalStore.decide(firstApproval.id, { status: "approved", note: "TEST" }, ownerContext);

  const secondTask = toApprovalPending(recurrence, { goalIds: ["M27-02-03"] });
  recurrence.approvalStore.request({
    taskId: secondTask.id,
    requestedBy: "porori",
    category: "task_completion",
    description: "TEST",
    evidenceRefs: ["synthetic:evidence:1"]
  });

  const allApprovalAlerts = recurrence.notificationStore.list().filter(n => n.type === "approval_request");
  assert.equal(allApprovalAlerts.length, 2);
  assert.equal(unresolved(recurrence, "approval_request").length, 1);
}

// ---------- 5. 사용량 알림 해소 ----------
{
  const report = (system, staffId, status, source) => {
    offset += 1000;
    system.staffStore.reportStatus(staffId, {
      status,
      source,
      evidenceRef: `synthetic:status:${offset}`
    });
  };

  // 5.1 검증된 정상 복귀 → 해소
  const verified = buildSystem();
  report(verified, "kkomi", "quota_exhausted", "verified_connector");
  assert.equal(unresolved(verified, "quota_exhausted").length, 1);
  report(verified, "kkomi", "working", "verified_connector");
  assert.equal(unresolved(verified, "quota_exhausted").length, 0);

  // 5.2 대표 확인(user_confirmed)도 해소 근거
  const confirmed = buildSystem();
  report(confirmed, "kkomi", "quota_exhausted", "agent_report");
  report(confirmed, "kkomi", "idle", "user_confirmed");
  assert.equal(unresolved(confirmed, "quota_exhausted").length, 0);

  // 5.3 자기보고(agent_report)만으로는 해소하지 않음
  const agentOnly = buildSystem();
  report(agentOnly, "kkomi", "quota_exhausted", "agent_report");
  report(agentOnly, "kkomi", "working", "agent_report");
  assert.equal(unresolved(agentOnly, "quota_exhausted").length, 1);

  // 5.4 stale 상태는 복귀 근거가 아님 (unknown으로 강등된 뒤 tick해도 해소되지 않음)
  const stale = buildSystem({ staleAfterMs: 60 * 1000 });
  report(stale, "kkomi", "quota_exhausted", "agent_report");
  offset += 120 * 1000;
  stale.bridge.tick();
  assert.equal(stale.staffStore.get("kkomi").isStale, true);
  assert.equal(stale.staffStore.get("kkomi").effectiveStatus, "unknown");
  assert.equal(unresolved(stale, "quota_exhausted").length, 1);

  // 5.5 해소 후 재소진은 새 알림 1건
  const recurrence = buildSystem();
  report(recurrence, "kkomi", "quota_exhausted", "verified_connector");
  report(recurrence, "kkomi", "working", "verified_connector");
  report(recurrence, "kkomi", "quota_exhausted", "verified_connector");
  assert.equal(recurrence.notificationStore.list().filter(n => n.type === "quota_exhausted").length, 2);
  assert.equal(unresolved(recurrence, "quota_exhausted").length, 1);
}

// ---------- 6. 정상 처리 상태·공개 경계 ----------
{
  const system = buildSystem();
  const task = toApprovalPending(system);
  const approval = system.approvalStore.request({
    taskId: task.id,
    requestedBy: "porori",
    category: "task_completion",
    description: "TEST",
    evidenceRefs: ["synthetic:evidence:1"]
  });
  await system.approvalStore.decide(approval.id, { status: "approved", note: "TEST" }, ownerContext);

  const diag = system.bridge.getDiagnostics();
  assert.equal(diag.pendingCount, 0);
  assert.equal(diag.degraded, false);
  assert.equal(diag.errors.length, 0);

  const records = system.activityLog.list({});
  const keys = records.map(item => `${item.source}|${item.sourceEventId}`);
  assert.equal(keys.length, new Set(keys).size);

  const publicView = createPublicVillageView(system.bridge).getSnapshot();
  const serialized = JSON.stringify(publicView);
  assert.equal(publicView.mode, "local_prototype");
  assert.ok(publicView.characters.every(item => item.effectiveStatus === "unknown"));
  assert.ok(!serialized.includes("TEST-PRIVATE-TITLE"));
  assert.ok(!serialized.includes("approval"));
  assert.ok(!serialized.includes("goalIds"));
}

// ---------- 7. 활동 요약의 계약 목표 집계 ----------
{
  const system = buildSystem();
  createTask(system, { goalIds: ["M27-01-01", "M27-01-01", "M04"] });

  const summary = system.activityLog.summary({ period: "daily", referenceTime: clock() });
  assert.equal(summary.totalActivities, system.activityLog.list({}).length);
  assert.equal(summary.byGoal["M27-01"].relatedActivities, 1);
  assert.equal(summary.byGoal["M04"].relatedActivities, 1);
}

console.log("PASS SC-01 contract adapter assertions");