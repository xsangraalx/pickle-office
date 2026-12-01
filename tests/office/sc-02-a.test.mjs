/**
 * SC-02-A / OFFICE-INTEGRATION-FOUNDATION 회귀 테스트
 * 합성 데이터만 사용한다. 실제 업무·개인정보·인증정보 없음.
 *
 * 검증
 *  - 목표 레지스트리: 단일 주입, 외부 변경 차단, 버전 일치/불일치
 *  - goalIds / unverifiedGoalIds 분리, 미검증 목표 KPI 반영 차단
 *  - AI 업무 완료가 실제 목표 달성률을 바꾸지 않음
 *  - 공개 뷰: 계약 publicSnapshot 규격, 실제 데이터 미참조
 *  - tick 스케줄러: 60초 기본, 숨김 생략, 복귀 즉시 1회, 중복 방지, stop/재시작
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
import { createOfficeSystem } from "../../modules/office/office-system.mjs";
import { createContractPublicView } from "../../modules/office/contract-public-view.mjs";
import { createTickScheduler, DEFAULT_INTERVAL_MS } from "../../modules/office/tick-scheduler.mjs";
import { createGoalRegistry, isGoalRegistry } from "../../modules/office/goals.mjs";

let offset = 0;
const clock = () => Date.now() + offset;

const ownerContext = Symbol("TEST-OWNER");

function buildSystem({ registryVersion = "2027.1", bridgeRegistry = true, registryIds } = {}) {
  const registry = createGoalRegistry({
    version: registryVersion,
    approvedAt: "2026-12-01T00:00:00.000Z",
    ids: registryIds ?? ["M27-01-01", "M27-02-03"],
    evidenceRef: "synthetic:registry"
  });

  const office = createOfficeSystem({
    clock,
    goalRegistry: registry,
    authorizeDecision: async ({ context }) => ({
      allowed: context === ownerContext,
      actorId: context === ownerContext ? "owner" : "unknown"
    }),
    authorizeAction: async () => ({ allowed: true, actorId: "gomdeng" })
  });

  const staffStore = createStaffStatusStore({ clock });
  const notificationStore = createNotificationStore({ clock });
  const activityLog = createActivityLog({ clock, goalRegistry: registry });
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
    goalRegistry: bridgeRegistry ? registry : null
  });

  bridge.start();

  return { registry, staffStore, notificationStore, activityLog, bridge, ...office };
}

const createTask = (system, overrides = {}) => system.taskStore.create({
  title: "TEST-PRIVATE-TITLE",
  assigneeId: "gomdeng",
  priority: "normal",
  goalIds: ["M27-01-01"],
  ...overrides
});

// ---------- 1. 레지스트리: 동결·외부 변경 차단 ----------
{
  const source = ["M27-01-01", "M27-02-03"];
  const registry = createGoalRegistry({ version: "2027.1", ids: source, evidenceRef: "synthetic" });

  assert.ok(isGoalRegistry(registry));
  assert.ok(Object.isFrozen(registry));
  assert.equal(registry.version, "2027.1");
  assert.ok(registry.has("M27-01-01"));
  assert.ok(!registry.has("M27-03-03"));

  // 원본 배열을 바꿔도 레지스트리는 변하지 않는다.
  source.push("M27-03-03");
  assert.ok(!registry.has("M27-03-03"));

  // 노출된 목록을 바꿔도 내부는 그대로다.
  const listed = registry.list();
  listed.push("M27-04-04");
  assert.ok(!registry.has("M27-04-04"));

  assert.throws(() => createGoalRegistry({ version: "", ids: [] }), /INVALID_GOAL_REGISTRY_VERSION/);
  assert.throws(() => createGoalRegistry({ version: "v1", ids: "M27-01-01" }), /INVALID_GOAL_REGISTRY_IDS/);
}

// ---------- 2. 단일 주입·버전 일치 ----------
{
  const system = buildSystem();
  const diag = system.bridge.getDiagnostics();

  assert.equal(diag.contract.goalRegistry, "connected");
  assert.equal(diag.contract.goalRegistryVersion, "2027.1");
  assert.equal(system.activityLog.contractState().goalRegistryVersion, "2027.1");
  assert.equal(diag.errors.length, 0);
}

// ---------- 3. 버전 불일치 차단 ----------
{
  const system = buildSystem();
  // 활동 모듈과 다른 버전의 레지스트리를 브리지에 주입
  const other = createGoalRegistry({
    version: "2027.2",
    ids: ["M27-01-01"],
    evidenceRef: "synthetic:other"
  });

  const office = createOfficeSystem({
    clock,
    goalRegistry: other,
    authorizeDecision: async () => ({ allowed: true, actorId: "owner" }),
    authorizeAction: async () => ({ allowed: true, actorId: "gomdeng" })
  });
  const staffStore = createStaffStatusStore({ clock });
  const notificationStore = createNotificationStore({ clock });
  const activityLog = createActivityLog({ clock, goalRegistry: system.registry });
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
    goalRegistry: other
  });

  bridge.start();

  const codes = bridge.getDiagnostics().errors.map(item => item.errorCode);
  assert.ok(codes.includes("GOAL_REGISTRY_VERSION_MISMATCH"));
  bridge.stop();
}

// ---------- 4. goalIds / unverifiedGoalIds 분리 ----------
{
  const system = buildSystem();

  const verified = createTask(system, { goalIds: ["M27-01-01"] });
  const mixed = createTask(system, { goalIds: ["M27-01-01", "M04"] });

  const snapshot = system.bridge.getSnapshot();
  const verifiedRow = snapshot.tasks.find(item => item.id === verified.id);
  const mixedRow = snapshot.tasks.find(item => item.id === mixed.id);

  assert.deepEqual(verifiedRow.goalIds, ["M27-01-01"]);
  assert.deepEqual(verifiedRow.unverifiedGoalIds, []);

  // 레거시 목표는 보존되고, 검증 목표와 함께 goalIds에 남는다.
  assert.deepEqual(mixedRow.goalIds, ["M04", "M27-01-01"]);
  assert.deepEqual(mixedRow.unverifiedGoalIds, []);

  // 레지스트리 미연결 브리지는 계약 형식 목표를 미검증으로 분류한다.
  const unverifiedSystem = buildSystem({ bridgeRegistry: false });
  const task = createTask(unverifiedSystem, { goalIds: ["M27-01-01", "M04"] });
  const row = unverifiedSystem.bridge.getSnapshot().tasks.find(item => item.id === task.id);

  assert.deepEqual(row.goalIds, ["M04"]);
  assert.deepEqual(row.unverifiedGoalIds, ["M27-01-01"]);
  assert.equal(unverifiedSystem.bridge.getDiagnostics().contract.goalRegistry, "not_connected");
}

// ---------- 5. 미검증 목표 KPI 반영 차단 ----------
{
  const system = buildSystem();
  createTask(system, { goalIds: ["M27-01-01", "M27-02-03"] });

  const summary = system.activityLog.summary({ period: "daily", referenceTime: clock() });
  assert.deepEqual(summary.kpi.eligibleGoalIds, ["M27-01-01", "M27-02-03"]);
  assert.equal(summary.kpi.registry, "connected");
  assert.equal(summary.kpi.registryVersion, "2027.1");
  assert.equal(summary.kpi.achievementRate, null);

  const unverified = buildSystem();
  const bare = createActivityLog({ clock });
  bare.record({
    source: "office_01",
    type: "task.created",
    sourceEventId: "synthetic:1",
    evidenceType: "module_event",
    evidenceRef: "synthetic:1",
    taskId: "synthetic-task",
    goalIds: ["M27-01-01"],
    occurredAt: new Date(clock()).toISOString()
  });
  const bareSummary = bare.summary({ period: "daily", referenceTime: clock() });
  assert.deepEqual(bareSummary.kpi.excludedUnverifiedGoalIds, ["M27-01-01"]);
  assert.deepEqual(bareSummary.kpi.eligibleGoalIds, []);
  assert.equal(bareSummary.kpi.achievementRate, null);
  assert.equal(unverified.activityLog.contractState().goalRegistry, "connected");
}

// ---------- 6. AI 업무 완료가 목표 달성률을 바꾸지 않음 ----------
{
  const system = buildSystem();
  const task = createTask(system, { goalIds: ["M27-01-01"] });
  system.taskStore.transition(task.id, "ready");
  system.taskStore.transition(task.id, "in_progress");
  system.taskStore.addEvidence(task.id, "synthetic:evidence");
  system.taskStore.transition(task.id, "review");
  system.taskStore.transition(task.id, "approval_pending");

  const approval = system.approvalStore.request({
    taskId: task.id,
    requestedBy: "gomdeng",
    category: "task_completion",
    description: "TEST",
    evidenceRefs: ["synthetic:evidence"]
  });

  await system.approvalStore.decide(approval.id, { status: "approved", note: "TEST" }, ownerContext);
  assert.equal(system.taskStore.get(task.id).status, "completed");

  const summary = system.activityLog.summary({ period: "daily", referenceTime: clock() });
  assert.equal(summary.kpi.achievementRate, null);
  assert.equal(summary.uniqueCompletedTasks, 1);

  const briefing = system.bridge.getBriefing();
  assert.equal(briefing.personalMetrics.status, "not_connected");
  assert.equal(briefing.personalMetrics.mandalartProgress, null);

  const activityView = system.bridge.getSnapshot().activity;
  assert.equal(activityView.kpi.achievementRate, null);
}

// ---------- 7. 공개 뷰: 계약 규격·실제 데이터 미참조 ----------
{
  const system = buildSystem();
  createTask(system, { goalIds: ["M27-01-01"] });
  system.staffStore.reportStatus("gomdeng", {
    status: "working",
    source: "verified_connector",
    evidenceRef: "synthetic:status",
    buildingId: "hq"
  });

  const view = createContractPublicView().getSnapshot();
  const serialized = JSON.stringify(view);

  assert.deepEqual(Object.keys(view).sort(), ["characters", "contractVersion", "dataIntegration", "mode"]);
  assert.equal(view.contractVersion, "1.0.0");
  assert.equal(view.mode, "local_prototype");
  assert.equal(view.dataIntegration.status, "not_connected");
  assert.deepEqual(
    view.characters.map(item => item.staffId),
    ["chatty", "porori", "kkomi", "gomdeng"]
  );
  assert.ok(view.characters.every(item => item.effectiveStatus === "unknown"));
  assert.ok(view.characters.every(item => item.animationHint === "neutral"));

  for (const secret of ["TEST-PRIVATE-TITLE", "M27-01-01", "synthetic:status", "hq", "approval", "revenue"]) {
    assert.ok(!serialized.includes(secret), `public view leaked: ${secret}`);
  }
}

// ---------- 8. tick 스케줄러 ----------
{
  const system = buildSystem();
  const timers = [];
  let tickCalls = 0;
  const fakeBridge = {
    tick() {
      tickCalls++;
      return { pendingCount: 0 };
    }
  };

  let hidden = false;
  const scheduler = createTickScheduler({
    bridge: fakeBridge,
    intervalMs: 60000,
    setIntervalFn: (fn, ms) => {
      const entry = { fn, ms, cleared: false };
      timers.push(entry);
      return entry;
    },
    clearIntervalFn: entry => { entry.cleared = true; },
    isHidden: () => hidden
  });

  assert.equal(DEFAULT_INTERVAL_MS, 60000);
  assert.equal(scheduler.start(), true);
  assert.equal(scheduler.start(), false, "중복 시작은 무시");
  assert.equal(timers[0].ms, 60000);

  // 주기 실행
  timers[0].fn();
  assert.equal(tickCalls, 1);

  // 숨김 상태에서는 생략
  hidden = true;
  timers[0].fn();
  assert.equal(tickCalls, 1);
  assert.equal(scheduler.getState().skipped, 1);

  // 복귀 시 즉시 1회
  const resumed = scheduler.onVisibilityChange(false);
  assert.equal(resumed.ok, true);
  assert.equal(tickCalls, 2);

  // 중복 실행 방지
  const blockingBridge = createTickScheduler({
    bridge: {
      tick() {
        // tick 도중 다시 호출되는 상황을 흉내낸다.
        const inner = schedulerState.tickNow();
        assert.equal(inner.ok, false);
        assert.equal(inner.reason, "IN_PROGRESS");
      }
    },
    intervalMs: 60000,
    setIntervalFn: () => 1,
    clearIntervalFn: () => {},
    isHidden: () => false
  });

  var schedulerState = blockingBridge;
  blockingBridge.start();
  assert.equal(blockingBridge.tickNow().ok, true);

  // stop 후 재시작
  assert.equal(scheduler.stop(), true);
  assert.equal(timers[0].cleared, true);
  assert.equal(scheduler.stop(), false);
  assert.equal(scheduler.start(), true);

  // 브리지 오류는 errors로 집계되고 예외를 밖으로 던지지 않는다.
  const failing = createTickScheduler({
    bridge: { tick() { throw new Error("BRIDGE_NOT_STARTED"); } },
    intervalMs: 60000,
    setIntervalFn: () => 1,
    clearIntervalFn: () => {},
    isHidden: () => false
  });
  failing.start();
  assert.equal(failing.tickNow().ok, false);
  assert.equal(failing.getState().errors, 1);

  // 잘못된 인자
  assert.throws(() => createTickScheduler({}), /BRIDGE_REQUIRED/);
  assert.throws(() => createTickScheduler({ bridge: fakeBridge, intervalMs: 0 }), /INVALID_INTERVAL/);

  scheduler.stop();
  system.bridge.stop();
}

console.log("PASS SC-02-A integration foundation assertions");
