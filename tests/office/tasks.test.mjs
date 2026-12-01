import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

import {
  createTaskStore
} from "../../modules/office/tasks.mjs";

const store = createTaskStore();
const events = [];

store.subscribe(event => events.push(event));

const task = store.create({
  title: "OFFICE-01 module test",
  assigneeId: "gomdeng",
  priority: "high",
  goalIds: ["M04"]
});

assert.equal(task.status, "pending");
assert.equal(store.list().length, 1);
assert.equal(store.summary().total, 1);

store.transition(task.id, "ready");
store.transition(task.id, "in_progress");
store.addEvidence(task.id, "TEST-ONLY-001");
store.transition(task.id, "review");
store.transition(task.id, "approval_pending");

assert.equal(
  store.get(task.id).status,
  "approval_pending"
);

assert.equal(
  store.get(task.id).evidenceRefs.length,
  1
);

assert.throws(
  () => store.transition(task.id, "completed"),
  /INVALID_STATUS_TRANSITION/
);

assert.throws(
  () => store.create({
    title: "Invalid employee",
    assigneeId: "unknown"
  }),
  /INVALID_ASSIGNEE/
);

assert.throws(
  () => store.create({
    title: "Invalid date",
    assigneeId: "gomdeng",
    dueAt: "invalid"
  }),
  /INVALID_DUE_DATE/
);

const snapshot = store.get(task.id);
snapshot.title = "External modification";

assert.notEqual(
  store.get(task.id).title,
  snapshot.title
);

assert.equal(
  store.list({ assigneeId: "gomdeng" }).length,
  1
);

assert.equal(
  store.list({ assigneeId: "porori" }).length,
  0
);

assert.equal(events.length, 6);

console.log("OFFICE-01: ALL TESTS PASSED");
