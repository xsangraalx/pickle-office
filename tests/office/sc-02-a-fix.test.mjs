/**
 * SC-02-A-FIX / INTEGRATION-BOUNDARY 회귀 테스트
 * 합성 데이터만 사용한다. 실제 업무·개인정보·인증정보·비공개 목표 데이터 없음.
 *
 *  SC-QA-04 승인 일시·증거·승인본 식별값이 없는 레지스트리는 검증 완료로 취급하지 않음
 *  SC-QA-05 임의의 has()/version 객체로 목표 검증 우회 불가
 *  SC-QA-06 레지스트리에 없는 기존 목표를 조용히 삭제하지 않고 미검증/불일치로 분류
 *  SC-QA-07 승인본 불일치 시 목표 검증·KPI만 차단, Office 일반 기능 유지
 *  SC-QA-08 스케줄러 시작 전·종료 후 실행 차단, 종료 타이머 콜백 재실행 차단, 재시작 유지
 */

import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

import { createStaffStatusStore } from "../../modules/office/staff-status.mjs";
import { createNotificationStore } from "../../modules/office/notifications.mjs";
import { createBriefingService } from "../../modules/office/briefing.mjs";
import { createActivityLog } from "../../modules/office/activity-log.mjs";
import { createVillageBridge } from "../../modules/office/village-bridge.mjs";
import { createOfficeSystem } from "../../modules/office/office-system.mjs";
import { createTickScheduler } from "../../modules/office/tick-scheduler.mjs";
import {
  createGoalRegistry,
  isGoalRegistry,
  isApprovedGoalRegistry,
  classifyGoalIds
} from "../../modules/office/goals.mjs";

let offset = 0;
const clock = () => Date.now() + offset;
const ownerContext = Symbol("TEST-OWNER");

const approvedRegistry = (version = "2027.1", approvalRef = "approval-1") => createGoalRegistry({
  version,
  approvedAt: "2026-12-01T00:00:00.000Z",
  ids: ["M27-01-01", "M27-02-03"],
  evidenceRef: "synthetic:evidence",
  approvalRef
});

function buildSystem({ registry = approvedRegistry(), activityRegistry = registry } = {}) {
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
  const activityLog = createActivityLog({ clock, goalRegistry: activityRegistry });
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
    goalRegistry: registry
  });

  bridge.start();

  return { registry, staffStore, notificationStore, activityLog, bridge, ...office };
}

const createTask = (system, goalIds) => system.taskStore.create({
  title: "TEST-PRIVATE-TITLE",
  assigneeId: "gomdeng",
  priority: "normal",
  goalIds
});

// ---------- SC-QA-04 승인 메타데이터 없는 레지스트리 ----------
{
  const bare = createGoalRegistry({ version: "2027.1", ids: ["M27-01-01"] });
  assert.ok(isGoalRegistry(bare), "이 모듈이 만든 객체이므로 레지스트리로는 인식");
  assert.ok(!isApprovedGoalRegistry(bare), "승인 일시·증거·승인본이 없으면 승인 아님");
  assert.equal(bare.approved, false);

  // 검증 대상으로 쓰이지 않는다.
  const classified = classifyGoalIds(["M27-01-01"], bare);
  assert.deepEqual(classified.verified, []);
  assert.deepEqual(classified.unverified, ["M27-01-01"]);

  const onlyEvidence = createGoalRegistry({
    version: "2027.1",
    ids: ["M27-01-01"],
    evidenceRef: "synthetic:evidence"
  });
  assert.ok(!isApprovedGoalRegistry(onlyEvidence), "승인 일시가 없으면 승인 아님");

  const full = approvedRegistry();
  assert.ok(isApprovedGoalRegistry(full));
  assert.equal(full.approvalRef, "approval-1");

  // 미승인 레지스트리로 시스템을 세우면 진단이 connected가 아니다.
  const system = buildSystem({ registry: bare });
  assert.equal(system.bridge.getDiagnostics().contract.goalRegistry, "unapproved");
  assert.equal(system.activityLog.contractState().goalRegistry, "unapproved");
  system.bridge.stop();
}

// ---------- SC-QA-05 임의 객체 주입 차단 ----------
{
  const fake = {
    version: "2027.1",
    approvalRef: "approval-1",
    approved: true,
    approvedAt: "2026-12-01T00:00:00.000Z",
    evidenceRef: "synthetic:evidence",
    has: () => true,
    list: () => ["M27-01-01"]
  };

  assert.ok(!isGoalRegistry(fake), "임의 has()/version 객체는 레지스트리가 아니다");
  assert.ok(!isApprovedGoalRegistry(fake));

  const classified = classifyGoalIds(["M27-01-01"], fake);
  assert.deepEqual(classified.verified, []);
  assert.deepEqual(classified.unverified, ["M27-01-01"]);

  // 업무 모듈도 임의 객체를 거부한다.
  assert.throws(
    () => createOfficeSystem({ clock, goalRegistry: fake }),
    /INVALID_GOAL_REGISTRY/
  );
  assert.throws(
    () => createActivityLog({ clock, goalRegistry: fake }),
    /INVALID_GOAL_REGISTRY/
  );
}

// ---------- SC-QA-06 레지스트리에 없는 기존 목표 보존 ----------
{
  // 6.1 업무 생성은 없는 목표를 명시적으로 거부한다.
  const system = buildSystem();
  assert.throws(() => createTask(system, ["M27-03-03"]), /UNKNOWN_GOAL_ID/);
  assert.throws(() => createTask(system, ["M27-09-09"]), /INVALID_GOAL_ID/);

  // 6.2 이미 저장된 목표가 새 승인본에 없더라도 분류에서 사라지지 않는다.
  const classified = classifyGoalIds(["M27-02-03", "M04", "not-a-goal"], system.registry);
  assert.deepEqual(classified.verified, ["M27-02-03"]);
  assert.deepEqual(classified.legacy, ["M04"]);
  assert.deepEqual(classified.invalid, ["not-a-goal"]);

  const shrunk = createGoalRegistry({
    version: "2027.1",
    approvedAt: "2026-12-01T00:00:00.000Z",
    ids: ["M27-01-01"],
    evidenceRef: "synthetic:evidence",
    approvalRef: "approval-1"
  });
  const reclassified = classifyGoalIds(["M27-02-03"], shrunk);
  assert.deepEqual(reclassified.verified, []);
  assert.deepEqual(reclassified.unverified, ["M27-02-03"], "레지스트리에서 빠진 목표는 미검증으로 남는다");
  system.bridge.stop();

  // 6.3 스냅샷도 삭제하지 않는다: 업무 저장소의 레지스트리와 노출 레지스트리가 달라도 보존된다.
  const store = createGoalRegistry({
    version: "2027.1",
    approvedAt: "2026-12-01T00:00:00.000Z",
    ids: ["M27-01-01", "M27-02-03"],
    evidenceRef: "synthetic:evidence",
    approvalRef: "approval-1"
  });
  const narrow = createGoalRegistry({
    version: "2027.1",
    approvedAt: "2026-12-01T00:00:00.000Z",
    ids: ["M27-01-01"],
    evidenceRef: "synthetic:evidence",
    approvalRef: "approval-1"
  });
  const mixed = buildSystem({ registry: narrow, activityRegistry: store });
  const mixedTask = mixed.taskStore.create({
    title: "TEST-PRIVATE-TITLE",
    assigneeId: "gomdeng",
    goalIds: ["M27-01-01"]
  });
  const mixedRow = mixed.bridge.getSnapshot().tasks.find(item => item.id === mixedTask.id);
  assert.deepEqual(mixedRow.goalIds, ["M27-01-01"]);
  assert.deepEqual(mixedRow.unverifiedGoalIds, []);

  const summary = mixed.activityLog.summary({ period: "daily", referenceTime: clock() });
  assert.deepEqual(summary.kpi.achievementRate, null);
  mixed.bridge.stop();
}

// ---------- SC-QA-07 승인본 불일치 ----------
{
  // 7.1 버전 불일치: 목표 검증·KPI 차단, Office 기능 유지
  const bridgeRegistry = approvedRegistry("2027.2", "approval-2");
  const system = buildSystem({ registry: bridgeRegistry, activityRegistry: approvedRegistry("2027.1", "approval-1") });

  const diag = system.bridge.getDiagnostics();
  const codes = diag.errors.map(item => item.errorCode);
  assert.ok(codes.includes("GOAL_REGISTRY_VERSION_MISMATCH"));
  assert.equal(diag.contract.goalRegistry, "blocked");

  const task = createTask(system, ["M27-01-01"]);
  const row = system.bridge.getSnapshot().tasks.find(item => item.id === task.id);
  assert.deepEqual(row.goalIds, [], "차단 시 검증 목표로 노출하지 않는다");
  assert.deepEqual(row.unverifiedGoalIds, ["M27-01-01"]);

  // Office 일반 기능은 그대로 동작한다.
  system.taskStore.transition(task.id, "ready");
  system.taskStore.transition(task.id, "in_progress");
  assert.equal(system.taskStore.get(task.id).status, "in_progress");
  system.bridge.stop();

  // 7.2 같은 버전·다른 승인본(데이터셋)
  const sameVersion = buildSystem({
    registry: approvedRegistry("2027.1", "approval-2"),
    activityRegistry: approvedRegistry("2027.1", "approval-1")
  });
  const codes2 = sameVersion.bridge.getDiagnostics().errors.map(item => item.errorCode);
  assert.ok(codes2.includes("GOAL_REGISTRY_APPROVAL_MISMATCH"));
  assert.equal(sameVersion.bridge.getDiagnostics().contract.goalRegistry, "blocked");
  sameVersion.bridge.stop();

  // 7.3 완전히 같은 승인본은 차단되지 않는다.
  const same = buildSystem();
  assert.equal(same.bridge.getDiagnostics().contract.goalRegistry, "connected");
  assert.equal(same.bridge.getDiagnostics().errors.length, 0);
  same.bridge.stop();
}

// ---------- SC-QA-08 스케줄러 경계 ----------
{
  let tickCalls = 0;
  let callback = null;
  const scheduler = createTickScheduler({
    bridge: { tick() { tickCalls++; } },
    intervalMs: 60000,
    setIntervalFn: fn => { callback = fn; return 1; },
    clearIntervalFn: () => {},
    isHidden: () => false
  });

  // 시작 전
  assert.deepEqual(scheduler.tickNow(), { ok: false, reason: "NOT_RUNNING" });
  assert.equal(tickCalls, 0);

  scheduler.start();
  assert.equal(scheduler.tickNow().ok, true);
  assert.equal(tickCalls, 1);

  const stale = callback;
  scheduler.stop();

  // 종료 후: 수동 실행 차단
  assert.deepEqual(scheduler.tickNow(), { ok: false, reason: "NOT_RUNNING" });
  assert.equal(tickCalls, 1);

  // 종료 후: 남아 있던 타이머 콜백 재실행 차단
  assert.deepEqual(stale(), { ok: false, reason: "NOT_RUNNING" });
  assert.equal(tickCalls, 1);

  // 정상 재시작 유지
  assert.equal(scheduler.start(), true);
  assert.equal(scheduler.tickNow().ok, true);
  assert.equal(tickCalls, 2);

  scheduler.stop();
  assert.equal(scheduler.start(), true);
  scheduler.dispose();
  assert.equal(scheduler.getState().running, false);
}

console.log("PASS SC-02-A-FIX boundary assertions");
