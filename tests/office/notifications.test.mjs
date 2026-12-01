import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

import {
  createNotificationStore
} from "../../modules/office/notifications.mjs";

let currentTime = Date.parse(
  "2026-12-01T00:00:00.000Z"
);

const store = createNotificationStore({
  clock: () => currentTime
});

const events = [];

const unsubscribe = store.subscribe(
  event => events.push(event)
);

const base = {
  type: "system_error",
  title: "TEST-ONLY system error",
  source: "test_monitor",
  evidenceRef: "TEST-EVIDENCE-001",
  dedupeKey: "TEST-ERROR-001"
};

// 1. Initial state.
assert.equal(store.summary().total, 0);
assert.equal(store.summary().unread, 0);

// 2. Create urgent notification.
const error = store.create(base);

assert.equal(error.priority, "urgent");
assert.equal(error.readAt, null);
assert.equal(error.resolvedAt, null);

// 3. Duplicate notification protection.
const duplicate = store.create(base);

assert.equal(duplicate.id, error.id);
assert.equal(store.summary().total, 1);
assert.equal(events.length, 1);

// 4. Different source must not collide.
const otherSource = store.create({
  ...base,
  source: "test_monitor_2"
});

assert.notEqual(otherSource.id, error.id);

// 5. Approval request priority.
currentTime += 1000;

const approval = store.create({
  type: "approval_request",
  title: "TEST-ONLY approval",
  source: "office_approvals",
  evidenceRef: "TEST-APPROVAL-001",
  dedupeKey: "TEST-APPROVAL-001",
  approvalId: "TEST-APPROVAL-ID"
});

assert.equal(approval.priority, "high");

// 6. General notification priority.
currentTime += 1000;

const general = store.create({
  type: "general",
  title: "TEST-ONLY general",
  source: "test_agent",
  evidenceRef: "TEST-INFO-001",
  dedupeKey: "TEST-INFO-001"
});

assert.equal(general.priority, "low");

// 7. Priority sorting.
assert.deepEqual(
  store.list().map(item => item.priority),
  ["urgent", "urgent", "high", "low"]
);

// 8. Prevent critical priority downgrade.
assert.throws(
  () => store.create({
    ...base,
    priority: "low"
  }),
  /PRIORITY_DOWNGRADE_PROHIBITED/
);

// 9. Mark as read.
store.markRead(error.id);

assert.ok(store.get(error.id).readAt);
assert.equal(store.get(error.id).resolvedAt, null);
assert.equal(store.summary().unread, 3);
assert.equal(store.summary().unresolved, 4);

// 10. Repeated read is idempotent.
const beforeReadEvents = events.length;

store.markRead(error.id);

assert.equal(events.length, beforeReadEvents);

// 11. Resolution note is required.
assert.throws(
  () => store.resolve(error.id, ""),
  /RESOLUTION_NOTE_REQUIRED/
);

// 12. Resolve notification.
store.resolve(
  error.id,
  "TEST-ONLY recovery confirmed"
);

assert.ok(store.get(error.id).resolvedAt);
assert.equal(store.summary().unresolved, 3);

// 13. Repeated resolution is idempotent.
const beforeResolveEvents = events.length;

store.resolve(error.id, "TEST duplicate");

assert.equal(events.length, beforeResolveEvents);

// 14. Recurrence after resolution.
currentTime += 1000;

const recurrence = store.create(base);

assert.notEqual(recurrence.id, error.id);
assert.equal(store.summary().total, 5);
assert.equal(store.summary().unresolved, 4);

// 15. Missing evidence protection.
assert.throws(
  () => store.create({
    ...base,
    evidenceRef: ""
  }),
  /NOTIFICATION_EVIDENCE_REQUIRED/
);

// 16. Missing dedupe key protection.
assert.throws(
  () => store.create({
    ...base,
    dedupeKey: ""
  }),
  /DEDUPE_KEY_REQUIRED/
);

// 17. Invalid notification type.
assert.throws(
  () => store.create({
    ...base,
    type: "fake_type"
  }),
  /INVALID_NOTIFICATION_TYPE/
);

// 18. Missing source protection.
assert.throws(
  () => store.create({
    ...base,
    source: ""
  }),
  /NOTIFICATION_SOURCE_REQUIRED/
);

// 19. Invalid priority protection.
assert.throws(
  () => store.create({
    ...base,
    priority: "fake_priority"
  }),
  /INVALID_NOTIFICATION_PRIORITY/
);

// 20. Snapshot isolation.
const snapshot = store.get(error.id);

snapshot.title = "External modification";

assert.notEqual(
  store.get(error.id).title,
  snapshot.title
);

// 21. Filter unresolved urgent alerts.
assert.equal(
  store.list({
    priority: "urgent",
    unresolvedOnly: true
  }).length,
  2
);

// 22. Mark all as read.
assert.equal(store.markAllRead(), 4);
assert.equal(store.summary().unread, 0);
assert.equal(store.summary().unresolved, 4);

// 23. Unread filter.
assert.equal(
  store.list({ unreadOnly: true }).length,
  0
);

// 24. Event count and unsubscribe.
assert.equal(events.length, 11);

unsubscribe();

store.resolve(
  approval.id,
  "TEST-ONLY approval handled"
);

assert.equal(events.length, 11);

// 25. Independent store isolation.
assert.equal(
  createNotificationStore().summary().total,
  0
);

// 26. Unknown notification.
assert.throws(
  () => store.markRead("missing"),
  /NOTIFICATION_NOT_FOUND/
);

console.log("OFFICE-04: ALL TESTS PASSED");
