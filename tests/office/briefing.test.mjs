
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

// UTC Nov 30, 23:00 = KST Dec 1, 08:00.
let currentTime = Date.parse(
  "2026-11-30T23:00:00.000Z"
);

const clock = () => currentTime;

let internal;
const taskStore = createTaskStore({ bindInternalMutations: value => { internal = value; } });

const staffStore = createStaffStatusStore({
  clock
});

const approvalStore = createApprovalStore({
  taskStore,
  applyApprovalDecision: internal.applyApprovalDecision,
  authorizeDecision: async () => ({
    allowed: false,
    actorId: "unknown"
  })
});

const notificationStore =
  createNotificationStore({ clock });

const briefing = createBriefingService({
  taskStore,
  staffStore,
  approvalStore,
  notificationStore,
  clock
});

// 1. Required dependencies.
assert.throws(
  () => createBriefingService(),
  /TASK_STORE_REQUIRED/
);

// 2. Empty state and KST date.
const empty = briefing.generate();

assert.equal(empty.date, "2026-12-01");
assert.equal(empty.timeZone, "Asia/Seoul");
assert.equal(empty.summary.activeTasks, 0);
assert.equal(empty.summary.unknownStaff, 4);
assert.equal(empty.topPriorities.length, 0);

// 3. No fabricated business metrics.
assert.equal(
  empty.businessMetrics.monthlyRevenue,
  null
);

assert.equal(
  empty.personalMetrics.mandalartProgress,
  null
);

// 4. Create approval-pending task.
const approvalTask = taskStore.create({
  title: "TEST-ONLY approval task",
  assigneeId: "porori",
  priority: "high"
});

taskStore.transition(approvalTask.id, "ready");
taskStore.transition(
  approvalTask.id, "in_progress"
);

taskStore.addEvidence(
  approvalTask.id,
  "TEST-HQ-EVIDENCE"
);

taskStore.transition(approvalTask.id, "review");
taskStore.transition(
  approvalTask.id, "approval_pending"
);

const approval = approvalStore.request({
  taskId: approvalTask.id,
  requestedBy: "porori"
});

// 5. Duplicate alert for same approval.
notificationStore.create({
  type: "approval_request",
  title: "TEST-ONLY approval notification",
  source: "test_approvals",
  evidenceRef: "TEST-APPROVAL",
  dedupeKey: "TEST-APPROVAL",
  approvalId: approval.id,
  taskId: approvalTask.id
});

// 6. Create overdue task.
const overdue = taskStore.create({
  title: "TEST-ONLY overdue task",
  assigneeId: "kkomi",
  dueAt: "2026-11-30T22:00:00.000Z"
});

// 7. Create task due today in Korea.
const dueToday = taskStore.create({
  title: "TEST-ONLY due today",
  assigneeId: "gomdeng",
  dueAt: "2026-12-01T10:00:00.000Z"
});

// 8. Create task due tomorrow in Korea.
taskStore.create({
  title: "TEST-ONLY due tomorrow",
  assigneeId: "gomdeng",
  dueAt: "2026-12-01T15:00:00.000Z"
});

// 9. Create urgent unresolved alert.
const urgent = notificationStore.create({
  type: "system_error",
  title: "TEST-ONLY urgent error",
  source: "test_monitor",
  evidenceRef: "TEST-ERROR",
  dedupeKey: "TEST-ERROR"
});

// Reading an alert must not remove its priority.
notificationStore.markRead(urgent.id);

// 10. Blocked task.
const blocked = taskStore.create({
  title: "TEST-ONLY blocked task",
  assigneeId: "chatty"
});

taskStore.transition(blocked.id, "ready");
taskStore.transition(blocked.id, "blocked");

// 11. Staff report.
staffStore.reportStatus("porori", {
  status: "working",
  source: "agent_report",
  evidenceRef: "TEST-STAFF-REPORT",
  currentTaskId: approvalTask.id
});

const result = briefing.generate();

// 12. Summary correctness.
assert.equal(result.summary.activeTasks, 5);
assert.equal(result.summary.pendingApprovals, 1);
assert.equal(result.summary.urgentNotifications, 1);
assert.equal(result.summary.overdueTasks, 1);
assert.equal(result.summary.dueTodayTasks, 2);
assert.equal(result.summary.blockedTasks, 1);
assert.equal(result.summary.unknownStaff, 3);
assert.equal(result.summary.unreadNotifications, 1);

// 13. Top 3 priority ordering.
assert.deepEqual(
  result.topPriorities.map(item => item.type),
  [
    "urgent_notification",
    "approval_pending",
    "task_overdue"
  ]
);

// 14. Deduplication across modules.
const approvalPriority =
  result.topPriorities.find(
    item => item.taskId === approvalTask.id
  );

assert.ok(approvalPriority);

assert.ok(
  approvalPriority.relatedTypes.includes(
    "important_notification"
  )
);

assert.ok(
  approvalPriority.relatedTypes.includes(
    "high_priority_task"
  )
);

assert.equal(
  result.topPriorities.filter(
    item => item.taskId === approvalTask.id
  ).length,
  1
);

assert.equal(result.summary.priorityItems, 5);
assert.equal(result.additionalPriorityCount, 2);

// 15. KST date boundary.
assert.ok(
  result.dueTodayTasks.some(
    item => item.id === dueToday.id
  )
);

assert.ok(
  result.dueTodayTasks.some(
    item => item.id === overdue.id
  )
);

// 16. Department summary.
const porori = result.departments.find(
  item => item.staffId === "porori"
);

assert.equal(porori.effectiveStatus, "working");
assert.equal(porori.activeTaskCount, 1);

// 17. Resolved alerts no longer take priority.
notificationStore.resolve(
  urgent.id,
  "TEST-ONLY recovery"
);

const afterResolution = briefing.generate();

assert.equal(
  afterResolution.summary.urgentNotifications,
  0
);

assert.equal(
  afterResolution.topPriorities[0].type,
  "approval_pending"
);

// 18. Closed tasks are excluded.
taskStore.transition(overdue.id, "cancelled");

const afterCancellation = briefing.generate();

assert.equal(
  afterCancellation.summary.overdueTasks,
  0
);

assert.equal(
  afterCancellation.summary.activeTasks,
  4
);

// 19. Stale staff reports remain unknown.
currentTime += 30 * 60 * 1000;

const stale = briefing.generate();

assert.equal(
  stale.departments.find(
    item => item.staffId === "porori"
  ).effectiveStatus,
  "unknown"
);

// 20. Snapshot isolation.
result.topPriorities[0].title = "Modified";

assert.notEqual(
  notificationStore.get(urgent.id).title,
  "Modified"
);

// 21. Briefing generation must not mutate stores.
const before = JSON.stringify({
  tasks: taskStore.list(),
  staff: staffStore.list(),
  approvals: approvalStore.list(),
  notifications: notificationStore.list()
});

briefing.generate();
briefing.generate();

const after = JSON.stringify({
  tasks: taskStore.list(),
  staff: staffStore.list(),
  approvals: approvalStore.list(),
  notifications: notificationStore.list()
});

assert.equal(before, after);

// 22. Midnight boundary in Korea.
currentTime = Date.parse(
  "2026-12-01T14:59:59.000Z"
);

assert.equal(
  briefing.generate().date,
  "2026-12-01"
);

currentTime += 1000;

assert.equal(
  briefing.generate().date,
  "2026-12-02"
);

// 23. Invalid clock protection.
const invalidClockService =
  createBriefingService({
    taskStore,
    staffStore,
    approvalStore,
    notificationStore,
    clock: () => NaN
  });

assert.throws(
  () => invalidClockService.generate(),
  /INVALID_CLOCK_VALUE/
);

// 24. More than three urgent alerts.
for (let i = 0; i < 4; i++) {
  notificationStore.create({
    type: "system_error",
    title: `TEST-ONLY urgent ${i}`,
    source: "test_monitor",
    evidenceRef: `TEST-URGENT-${i}`,
    dedupeKey: `TEST-URGENT-${i}`
  });
}

const overflow = briefing.generate();

assert.equal(
  overflow.summary.urgentNotifications,
  4
);

assert.equal(
  overflow.topPriorities.length,
  3
);

assert.ok(
  overflow.topPriorities.every(
    item => item.type === "urgent_notification"
  )
);

assert.ok(
  overflow.additionalPriorityCount >= 1
);

console.log("OFFICE-05: ALL TESTS PASSED");
