
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

import {
  createTaskStore
} from "../../modules/office/tasks.mjs";

import {
  createStaffStatusStore
} from "../../modules/office/staff-status.mjs";

import {
  createApprovalStore
} from "../../modules/office/approvals.mjs";

import {
  createNotificationStore
} from "../../modules/office/notifications.mjs";

import {
  createBriefingService
} from "../../modules/office/briefing.mjs";

import {
  createHandoffStore
} from "../../modules/office/handoff.mjs";

import {
  createActivityLog
} from "../../modules/office/activity-log.mjs";

import {
  createVillageBridge
} from "../../modules/office/village-bridge.mjs";

let offset = 0;

const clock = () => Date.now() + offset;

let internal;
const taskStore = createTaskStore({ bindInternalMutations: value => { internal = value; } });

const staffStore = createStaffStatusStore({
  clock
});

const notificationStore =
  createNotificationStore({ clock });

const ownerContext = Symbol("TEST-OWNER");

const staffContexts = {
  porori: Symbol("TEST-PORORI"),
  kkomi: Symbol("TEST-KKOMI"),
  gomdeng: Symbol("TEST-GOMDENG")
};

// TEST ONLY. No production authentication.
const approvalStore = createApprovalStore({
  taskStore,
  applyApprovalDecision: internal.applyApprovalDecision,

  authorizeDecision: async ({ context }) => ({
    allowed: context === ownerContext,

    actorId: context === ownerContext
      ? "owner"
      : "unknown"
  })
});

const handoffStore = createHandoffStore({
  taskStore,
  applyHandoff: internal.applyHandoff,
  clock,

  authorizeAction: async ({ context }) => {
    const staffId = Object.keys(
      staffContexts
    ).find(id =>
      staffContexts[id] === context
    );

    return {
      allowed:
        Boolean(staffId) ||
        context === ownerContext,

      actorId:
        context === ownerContext
          ? "owner"
          : staffId ?? "unknown"
    };
  }
});

const activityLog = createActivityLog({
  clock
});

const briefingService =
  createBriefingService({
    taskStore,
    staffStore,
    approvalStore,
    notificationStore,
    clock
  });

const dependencies = {
  taskStore,
  staffStore,
  approvalStore,
  notificationStore,
  briefingService,
  handoffStore,
  activityLog,
  clock
};

const bridge = createVillageBridge(
  dependencies
);

const updates = [];

const unsubscribe = bridge.subscribe(
  event => updates.push(event)
);

function createTask(overrides = {}) {
  return taskStore.create({
    title: "TEST-PRIVATE-TITLE",
    description: "TEST-PRIVATE-DESCRIPTION",
    assigneeId: "porori",
    priority: "high",
    goalIds: ["M04"],
    ...overrides
  });
}

function workingTask(overrides = {}) {
  const task = createTask(overrides);

  taskStore.transition(
    task.id, "ready"
  );

  taskStore.transition(
    task.id, "in_progress"
  );

  return taskStore.get(task.id);
}

// 1. Required dependencies.
assert.throws(
  () => createVillageBridge(),
  /TASK_STORE_REQUIRED/
);

// 2. Initial state.
assert.equal(
  bridge.getDiagnostics().started,
  false
);

assert.equal(
  bridge.getCharacters().length,
  4
);

assert.ok(
  bridge.getCharacters().every(
    item =>
      item.effectiveStatus === "unknown"
  )
);

// 3. Start and idempotent subscription.
assert.equal(bridge.start(), true);
assert.equal(bridge.start(), false);

assert.equal(
  bridge.getDiagnostics()
    .subscriptionCount,
  5
);

// 4. Task creation integration.
const task = workingTask();

assert.equal(
  activityLog.list({
    type: "task.created",
    taskId: task.id
  }).length,
  1
);

// 5. Status transition integration.
assert.equal(
  activityLog.list({
    type: "task.status_changed",
    taskId: task.id
  }).length,
  2
);

// 6. Task evidence integration.
taskStore.addEvidence(
  task.id,
  "TEST-EVIDENCE"
);

assert.equal(
  activityLog.list({
    type: "task.evidence_added",
    taskId: task.id
  }).length,
  1
);

// 7. Blocked task notification.
taskStore.transition(
  task.id, "blocked"
);

assert.equal(
  notificationStore.list({
    type: "task_blocked"
  }).length,
  1
);

// 8. Notification activity integration.
assert.ok(
  activityLog.list({
    type: "notification.created"
  }).length >= 1
);

// 9. No recursive notification generation.
assert.equal(
  notificationStore.list().length,
  1
);

// 10. Reported staff status.
staffStore.reportStatus("porori", {
  status: "working",
  source: "agent_report",
  evidenceRef: "TEST-STAFF-REPORT",
  reportedAt: new Date(clock()).toISOString(),
  currentTaskId: task.id,
  buildingId: "hq"
});

let character = bridge.getCharacters()
  .find(item =>
    item.staffId === "porori"
  );

assert.equal(
  character.effectiveStatus,
  "working"
);

assert.equal(
  character.animationHint,
  "desk_work"
);

assert.equal(character.buildingId, "hq");

assert.equal(
  character.animationIsEvidence,
  false
);

// 11. Quota exhausted notification.
offset += 1000;

staffStore.reportStatus("porori", {
  status: "quota_exhausted",
  source: "agent_report",
  evidenceRef: "TEST-QUOTA",
  reportedAt: new Date(clock()).toISOString()
});

assert.equal(
  notificationStore.list({
    type: "quota_exhausted"
  }).length,
  1
);

character = bridge.getCharacters()
  .find(item =>
    item.staffId === "porori"
  );

assert.equal(
  character.animationHint,
  "return_home"
);

// 12. Unresolved quota alert deduplication.
offset += 1000;

staffStore.reportStatus("porori", {
  status: "quota_exhausted",
  source: "agent_report",
  evidenceRef: "TEST-QUOTA-REPEAT",
  reportedAt: new Date(clock()).toISOString()
});

assert.equal(
  notificationStore.list({
    type: "quota_exhausted"
  }).length,
  1
);

// 13. Approval request integration.
const approvalTask = workingTask({
  assigneeId: "gomdeng"
});

taskStore.addEvidence(
  approvalTask.id,
  "TEST-APPROVAL-EVIDENCE"
);

taskStore.transition(
  approvalTask.id, "review"
);

taskStore.transition(
  approvalTask.id,
  "approval_pending"
);

const approval = approvalStore.request({
  taskId: approvalTask.id,
  requestedBy: "gomdeng",
  category: "task_completion",
  description: "TEST approval",
  additionalCost: 0
});

assert.equal(
  notificationStore.list({
    type: "approval_request"
  }).length,
  1
);

// 14. Approval and task completion.
await approvalStore.decide(
  approval.id,
  { status: "approved" },
  ownerContext
);

assert.equal(
  taskStore.get(approvalTask.id).status,
  "completed"
);

assert.equal(
  activityLog.list({
    type: "task.completed",
    taskId: approvalTask.id
  }).length,
  1
);

assert.equal(
  notificationStore.list({
    type: "task_completed"
  }).length,
  1
);

// 15. Completion attribution.
const completion = activityLog.list({
  type: "task.completed",
  taskId: approvalTask.id
})[0];

assert.equal(
  completion.staffId,
  "gomdeng"
);

assert.equal(completion.actorId, null);

const approvalActivity = activityLog.list({
  type: "approval.decided",
  taskId: approvalTask.id
})[0];

assert.equal(
  approvalActivity.actorId,
  "owner"
);

// 16. Handoff request integration.
const handoff = await handoffStore.request({
  taskId: task.id,
  toStaffId: "kkomi",
  reason: "quota_exhausted",
  evidenceRef: "TEST-HANDOFF",
  progressSummary: "TEST progress",
  nextAction: "TEST continue"
}, staffContexts.porori);

assert.equal(
  activityLog.list({
    type: "handoff.requested",
    taskId: task.id
  }).length,
  1
);

// 17. Handoff acceptance integration.
await handoffStore.decide(
  handoff.id,
  { status: "accepted" },
  staffContexts.kkomi
);

assert.equal(
  taskStore.get(task.id).assigneeId,
  "kkomi"
);

assert.equal(
  activityLog.list({
    type: "task.handoff_applied",
    taskId: task.id
  }).length,
  1
);

assert.equal(
  activityLog.list({
    type: "handoff.accepted",
    taskId: task.id
  }).length,
  1
);

// 18. No fabricated staff status
// after task reassignment.
const kkomi = bridge.getCharacters()
  .find(item =>
    item.staffId === "kkomi"
  );

assert.equal(
  kkomi.effectiveStatus,
  "unknown"
);

// 19. Deadline check.
const overdue = workingTask({
  dueAt: new Date(
    clock() - 86400000
  ).toISOString()
});

const deadlineResult =
  bridge.checkDeadlines();

assert.ok(
  deadlineResult.overdueCount >= 1
);

assert.equal(
  notificationStore.list({
    type: "task_overdue"
  }).filter(item =>
    item.taskId === overdue.id
  ).length,
  1
);

// 20. Deadline notification deduplication.
bridge.checkDeadlines();

assert.equal(
  notificationStore.list({
    type: "task_overdue"
  }).filter(item =>
    item.taskId === overdue.id
  ).length,
  1
);

// 21. Integrated snapshot.
const snapshot = bridge.getSnapshot();

assert.equal(
  snapshot.bridge.mode,
  "local_prototype"
);

assert.equal(
  snapshot.bridge.liveAgentConnection,
  false
);

assert.equal(
  snapshot.summary.pendingHandoffs,
  0
);

assert.equal(
  snapshot.summary.pendingApprovals,
  0
);

// 22. Unknown business metrics.
assert.equal(
  snapshot.dataIntegration.businessMetrics,
  null
);

assert.equal(
  snapshot.dataIntegration.personalMetrics,
  null
);

// 23. Private field exclusion.
const serialized = JSON.stringify(
  snapshot
);

assert.ok(
  !serialized.includes("TEST-PRIVATE")
);

assert.ok(
  !serialized.includes("TEST-EVIDENCE")
);

// 24. Snapshot isolation.
snapshot.characters[0].effectiveStatus =
  "invalid";

assert.ok(
  bridge.getCharacters().every(
    item =>
      item.effectiveStatus !== "invalid"
  )
);

// 25. Read-only snapshot and briefing.
const activityBefore =
  activityLog.list().length;

const notificationsBefore =
  notificationStore.list().length;

bridge.getSnapshot();
bridge.getSnapshot();
bridge.getBriefing();
bridge.getBriefing();

assert.equal(
  activityLog.list().length,
  activityBefore
);

assert.equal(
  notificationStore.list().length,
  notificationsBefore
);

// 26. Stale status fallback.
offset += 31 * 60 * 1000;

character = bridge.getCharacters()
  .find(item =>
    item.staffId === "porori"
  );

assert.equal(
  character.effectiveStatus,
  "unknown"
);

assert.equal(
  character.animationHint,
  "neutral"
);

assert.equal(
  character.buildingId,
  null
);

// 27. No bridge processing errors.
assert.equal(
  bridge.getDiagnostics()
    .retainedErrorCount,
  0
);

// 28. Stop removes subscriptions.
assert.equal(bridge.stop(), true);
assert.equal(bridge.stop(), false);

assert.equal(
  bridge.getDiagnostics()
    .subscriptionCount,
  0
);

const stoppedCount =
  activityLog.list().length;

createTask();

assert.equal(
  activityLog.list().length,
  stoppedCount
);

// 29. Deadline checks require start.
assert.throws(
  () => bridge.checkDeadlines(),
  /BRIDGE_NOT_STARTED/
);

// 30. Restart does not duplicate listeners.
bridge.start();

const restartedTask = createTask();

assert.equal(
  activityLog.list({
    type: "task.created",
    taskId: restartedTask.id
  }).length,
  1
);

assert.equal(
  bridge.getDiagnostics()
    .subscriptionCount,
  5
);

// 31. UI update events.
assert.ok(updates.length > 0);

assert.ok(
  updates.every(event =>
    event.type === "village.updated"
  )
);

// 32. UI unsubscribe.
unsubscribe();

const updateCount = updates.length;

createTask();

assert.equal(
  updates.length,
  updateCount
);

// 33. Final diagnostics.
assert.equal(
  bridge.getDiagnostics()
    .retainedErrorCount,
  0
);

// 34. Clean shutdown.
bridge.stop();

assert.equal(
  bridge.getDiagnostics().started,
  false
);

console.log(
  "OFFICE-08: ALL TESTS PASSED"
);
