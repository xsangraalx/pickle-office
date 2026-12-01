
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

import {
  createTaskStore
} from "../../modules/office/tasks.mjs";

import {
  createHandoffStore
} from "../../modules/office/handoff.mjs";

let internal;
const taskStore = createTaskStore({ bindInternalMutations: value => { internal = value; } });

// TEST ONLY. Not production authentication.
const contexts = {
  porori: Symbol("test-porori"),
  kkomi: Symbol("test-kkomi"),
  gomdeng: Symbol("test-gomdeng"),
  owner: Symbol("test-owner")
};

const handoffs = createHandoffStore({
  taskStore,
  applyHandoff: internal.applyHandoff,
  authorizeAction: async ({ context }) => {
    const actorId = Object.keys(contexts)
      .find(key => contexts[key] === context);

    return {
      allowed: Boolean(actorId),
      actorId: actorId ?? "unknown"
    };
  }
});

const events = [];

handoffs.subscribe(event => events.push(event));

function createTask() {
  const task = taskStore.create({
    title: "TEST-ONLY handoff task",
    assigneeId: "porori",
    priority: "high",
    goalIds: ["M04"],
    dueAt: "2027-01-01T00:00:00Z"
  });

  taskStore.transition(task.id, "ready");
  taskStore.transition(task.id, "in_progress");
  taskStore.addEvidence(task.id, "TEST-EVIDENCE");

  return taskStore.get(task.id);
}

function payload(taskId, overrides = {}) {
  return {
    taskId,
    toStaffId: "kkomi",
    reason: "quota_exhausted",
    evidenceRef: "TEST-QUOTA-REPORT",
    progressSummary: "TEST completed initial work",
    nextAction: "TEST continue remaining work",
    completedSteps: ["TEST step 1"],
    remainingSteps: ["TEST step 2"],
    fileRefs: ["TEST-file.mjs"],
    branch: "test-only-branch",
    commit: "test-only-commit",
    ...overrides
  };
}

// 1. Authorization adapter required.
assert.throws(
  () => createHandoffStore({ taskStore, applyHandoff: internal.applyHandoff }),
  /AUTHORIZATION_ADAPTER_REQUIRED/
);

// 2. Initial state.
assert.equal(handoffs.summary().total, 0);

const task = createTask();

// 3. Unauthorized request.
await assert.rejects(
  handoffs.request(
    payload(task.id),
    contexts.gomdeng
  ),
  /HANDOFF_NOT_AUTHORIZED/
);

// 4. Create valid handoff.
const request = await handoffs.request(
  payload(task.id),
  contexts.porori
);

assert.equal(request.status, "pending");
assert.equal(request.fromStaffId, "porori");
assert.equal(request.toStaffId, "kkomi");

assert.equal(
  taskStore.get(task.id).assigneeId,
  "porori"
);

// 5. Duplicate pending handoff protection.
await assert.rejects(
  handoffs.request(
    payload(task.id),
    contexts.porori
  ),
  /PENDING_HANDOFF_EXISTS/
);

// 6. Sender cannot accept own request.
await assert.rejects(
  handoffs.decide(request.id, {
    status: "accepted"
  }, contexts.porori),
  /HANDOFF_NOT_AUTHORIZED/
);

// 7. Recipient accepts.
await handoffs.decide(request.id, {
  status: "accepted"
}, contexts.kkomi);

const transferred = taskStore.get(task.id);

assert.equal(transferred.assigneeId, "kkomi");
assert.equal(transferred.id, task.id);
assert.equal(transferred.status, task.status);

// 8. Preserve task metadata and history.
assert.deepEqual(
  transferred.goalIds,
  task.goalIds
);

assert.deepEqual(
  transferred.evidenceRefs,
  task.evidenceRefs
);

assert.equal(transferred.dueAt, task.dueAt);
assert.equal(transferred.priority, task.priority);

assert.equal(
  transferred.history.length,
  task.history.length + 1
);

assert.equal(
  transferred.history.at(-1).handoffId,
  request.id
);

// 9. Duplicate acceptance protection.
await assert.rejects(
  handoffs.decide(request.id, {
    status: "accepted"
  }, contexts.kkomi),
  /HANDOFF_ALREADY_CLOSED/
);

// 10. Decline workflow.
const declineTask = createTask();

const decline = await handoffs.request(
  payload(declineTask.id),
  contexts.porori
);

await assert.rejects(
  handoffs.decide(decline.id, {
    status: "declined"
  }, contexts.kkomi),
  /DECISION_NOTE_REQUIRED/
);

await handoffs.decide(decline.id, {
  status: "declined",
  note: "TEST unavailable"
}, contexts.kkomi);

assert.equal(
  taskStore.get(declineTask.id).assigneeId,
  "porori"
);

// 11. Owner can request and cancel.
const cancelTask = createTask();

const cancel = await handoffs.request(
  payload(cancelTask.id, {
    reason: "owner_request"
  }),
  contexts.owner
);

await handoffs.decide(cancel.id, {
  status: "cancelled",
  note: "TEST owner cancellation"
}, contexts.owner);

assert.equal(
  handoffs.get(cancel.id).status,
  "cancelled"
);

// 12. Reject transfer of approval-pending task.
const approvalTask = createTask();

taskStore.transition(approvalTask.id, "review");
taskStore.transition(
  approvalTask.id,
  "approval_pending"
);

await assert.rejects(
  handoffs.request(
    payload(approvalTask.id),
    contexts.porori
  ),
  /TASK_NOT_TRANSFERABLE/
);

// 13. Reject same assignee.
const validationTask = createTask();

await assert.rejects(
  handoffs.request(
    payload(validationTask.id, {
      toStaffId: "porori"
    }),
    contexts.porori
  ),
  /SAME_ASSIGNEE/
);

// 14. Reject missing next action.
await assert.rejects(
  handoffs.request(
    payload(validationTask.id, {
      nextAction: ""
    }),
    contexts.porori
  ),
  /NEXT_ACTION_REQUIRED/
);

// 15. Reject missing evidence.
await assert.rejects(
  handoffs.request(
    payload(validationTask.id, {
      evidenceRef: ""
    }),
    contexts.porori
  ),
  /HANDOFF_EVIDENCE_REQUIRED/
);

// 16. Reject missing progress summary.
await assert.rejects(
  handoffs.request(
    payload(validationTask.id, {
      progressSummary: ""
    }),
    contexts.porori
  ),
  /PROGRESS_SUMMARY_REQUIRED/
);

// 17. Reject invalid recipient.
await assert.rejects(
  handoffs.request(
    payload(validationTask.id, {
      toStaffId: "invalid"
    }),
    contexts.porori
  ),
  /INVALID_RECIPIENT/
);

// 18. Invalidate changed task snapshot.
const changedTask = createTask();

const changed = await handoffs.request(
  payload(changedTask.id),
  contexts.porori
);

taskStore.addEvidence(
  changedTask.id,
  "TEST-NEW-EVIDENCE"
);

const invalidated = await handoffs.decide(
  changed.id,
  { status: "accepted" },
  contexts.kkomi
);

assert.equal(
  invalidated.status,
  "invalidated"
);

assert.equal(
  taskStore.get(changedTask.id).assigneeId,
  "porori"
);

// 19. New request after invalidation.
const renewed = await handoffs.request(
  payload(changedTask.id),
  contexts.porori
);

assert.equal(renewed.status, "pending");

// 20. Concurrent acceptance protection.
const concurrentTask = createTask();

const concurrent = await handoffs.request(
  payload(concurrentTask.id),
  contexts.porori
);

const first = handoffs.decide(
  concurrent.id,
  { status: "accepted" },
  contexts.kkomi
);

await assert.rejects(
  handoffs.decide(concurrent.id, {
    status: "accepted"
  }, contexts.kkomi),
  /HANDOFF_ACTION_IN_PROGRESS/
);

await first;

// 21. Concurrent request protection.
const concurrentRequestTask = createTask();

const firstRequest = handoffs.request(
  payload(concurrentRequestTask.id),
  contexts.porori
);

await assert.rejects(
  handoffs.request(
    payload(concurrentRequestTask.id),
    contexts.porori
  ),
  /HANDOFF_ACTION_IN_PROGRESS/
);

await firstRequest;

// 22. Snapshot isolation.
const snapshot = handoffs.get(request.id);

snapshot.status = "pending";

assert.equal(
  handoffs.get(request.id).status,
  "accepted"
);

// 23. No duplicated task records.
assert.equal(
  taskStore.list().filter(
    item => item.id === task.id
  ).length,
  1
);

// 24. Summary correctness.
const summary = handoffs.summary();

assert.equal(summary.total, 7);
assert.equal(summary.byStatus.accepted, 2);
assert.equal(summary.byStatus.declined, 1);
assert.equal(summary.byStatus.cancelled, 1);
assert.equal(summary.byStatus.invalidated, 1);
assert.equal(summary.byStatus.pending, 2);

// 25. Event delivery.
assert.equal(events.length, 12);

console.log("OFFICE-06: ALL TESTS PASSED");
