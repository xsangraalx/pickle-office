import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

import {
  createTaskStore
} from "../../modules/office/tasks.mjs";

import {
  createApprovalStore
} from "../../modules/office/approvals.mjs";

let internal;
const taskStore = createTaskStore({ bindInternalMutations: value => { internal = value; } });

// Synthetic authorization adapter.
// TEST ONLY. Never deploy as real authentication.
const TEST_OWNER_CONTEXT = Symbol("test-owner");

const approvals = createApprovalStore({
  taskStore,
  applyApprovalDecision: internal.applyApprovalDecision,
  authorizeDecision: async ({ context }) => ({
    allowed: context === TEST_OWNER_CONTEXT,
    actorId: context === TEST_OWNER_CONTEXT
      ? "owner"
      : "unknown"
  })
});

const events = [];
approvals.subscribe(event => events.push(event));

function createPendingTask() {
  const task = taskStore.create({
    title: "TEST-ONLY approval workflow",
    assigneeId: "gomdeng"
  });

  taskStore.transition(task.id, "ready");
  taskStore.transition(task.id, "in_progress");
  taskStore.addEvidence(task.id, "TEST-EVIDENCE");
  taskStore.transition(task.id, "review");
  taskStore.transition(task.id, "approval_pending");

  return taskStore.get(task.id);
}

// 1. Authorization adapter is mandatory.
assert.throws(
  () => createApprovalStore({ taskStore, applyApprovalDecision: internal.applyApprovalDecision }),
  /AUTHORIZATION_ADAPTER_REQUIRED/
);

// 2. Initial state.
assert.equal(approvals.summary().total, 0);

const task = createPendingTask();

// 3. Approval request.
const request = approvals.request({
  taskId: task.id,
  requestedBy: "gomdeng"
});

assert.equal(request.status, "pending");
assert.equal(request.additionalCost, 0);
assert.equal(request.evidenceRefs.length, 1);

// 4. Duplicate request protection.
assert.throws(
  () => approvals.request({
    taskId: task.id,
    requestedBy: "gomdeng"
  }),
  /PENDING_APPROVAL_EXISTS/
);

// 5. Cost prohibition.
assert.throws(
  () => approvals.request({
    taskId: task.id,
    requestedBy: "gomdeng",
    additionalCost: 1
  }),
  /ADDITIONAL_COST_PROHIBITED/
);

// 6. Unauthorized decision protection.
await assert.rejects(
  approvals.decide(request.id, {
    status: "approved"
  }, "fake-owner"),
  /APPROVAL_NOT_AUTHORIZED/
);

assert.equal(
  taskStore.get(task.id).status,
  "approval_pending"
);

// 7. Direct status completion remains blocked.
assert.throws(
  () => taskStore.transition(task.id, "completed"),
  /INVALID_STATUS_TRANSITION/
);

// 8. Approved task completion.
await approvals.decide(request.id, {
  status: "approved",
  note: "TEST-ONLY approval"
}, TEST_OWNER_CONTEXT);

assert.equal(
  approvals.get(request.id).status,
  "approved"
);

assert.equal(
  taskStore.get(task.id).status,
  "completed"
);

assert.ok(taskStore.get(task.id).completedAt);

// 9. Duplicate decision protection.
await assert.rejects(
  approvals.decide(request.id, {
    status: "approved"
  }, TEST_OWNER_CONTEXT),
  /APPROVAL_ALREADY_DECIDED/
);

// 10. Revision workflow.
const revisionTask = createPendingTask();

const revision = approvals.request({
  taskId: revisionTask.id,
  requestedBy: "gomdeng"
});

await assert.rejects(
  approvals.decide(revision.id, {
    status: "revision_requested"
  }, TEST_OWNER_CONTEXT),
  /DECISION_NOTE_REQUIRED/
);

await approvals.decide(revision.id, {
  status: "revision_requested",
  note: "TEST-ONLY revision"
}, TEST_OWNER_CONTEXT);

assert.equal(
  taskStore.get(revisionTask.id).status,
  "in_progress"
);

// 11. Rejection workflow.
const rejectedTask = createPendingTask();

const rejected = approvals.request({
  taskId: rejectedTask.id,
  requestedBy: "gomdeng"
});

await approvals.decide(rejected.id, {
  status: "rejected",
  note: "TEST-ONLY rejection"
}, TEST_OWNER_CONTEXT);

assert.equal(
  taskStore.get(rejectedTask.id).status,
  "review"
);

// 12. Changed evidence invalidates approval.
const changedTask = createPendingTask();

const changed = approvals.request({
  taskId: changedTask.id,
  requestedBy: "gomdeng"
});

taskStore.addEvidence(
  changedTask.id,
  "TEST-NEW-EVIDENCE"
);

await assert.rejects(
  approvals.decide(changed.id, {
    status: "approved"
  }, TEST_OWNER_CONTEXT),
  /TASK_CHANGED_AFTER_REQUEST/
);

// 13. Requester mismatch.
const mismatchTask = createPendingTask();

assert.throws(
  () => approvals.request({
    taskId: mismatchTask.id,
    requestedBy: "porori"
  }),
  /REQUESTER_ASSIGNEE_MISMATCH/
);

// 14. Snapshot isolation.
const snapshot = approvals.get(request.id);
snapshot.status = "pending";

assert.equal(
  approvals.get(request.id).status,
  "approved"
);

// 15. Concurrent decision protection.
const concurrentTask = createPendingTask();

const concurrent = approvals.request({
  taskId: concurrentTask.id,
  requestedBy: "gomdeng"
});

const firstDecision = approvals.decide(
  concurrent.id,
  { status: "approved" },
  TEST_OWNER_CONTEXT
);

await assert.rejects(
  approvals.decide(concurrent.id, {
    status: "approved"
  }, TEST_OWNER_CONTEXT),
  /APPROVAL_DECISION_IN_PROGRESS/
);

await firstDecision;

// 16. Summary.
const summary = approvals.summary();

assert.equal(summary.total, 5);
assert.equal(summary.byStatus.approved, 2);
assert.equal(summary.byStatus.invalidated, 1);
assert.equal(summary.byStatus.revision_requested, 1);
assert.equal(summary.byStatus.rejected, 1);

// 17. Event delivery.
assert.equal(events.length, 10);

console.log("OFFICE-03: ALL TESTS PASSED");
