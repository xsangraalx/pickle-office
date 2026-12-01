
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

import {
  createActivityLog
} from "../../modules/office/activity-log.mjs";

const currentTime = Date.parse(
  "2026-12-02T03:00:00Z"
);

const clock = () => currentTime;

const log = createActivityLog({ clock });

const events = [];

const unsubscribe = log.subscribe(
  event => events.push(event)
);

function payload(overrides = {}) {
  return {
    sourceEventId: "TEST-EVENT-001",
    source: "office_01",
    type: "task.completed",
    actorId: "owner",
    staffId: "gomdeng",
    taskId: "TEST-TASK-001",
    projectId: "TEST-PROJECT",
    goalIds: ["M04", "M04-01", "M03"],
    evidenceType: "module_event",
    evidenceRef: "TEST-EVIDENCE",
    occurredAt: "2026-12-01T01:00:00Z",
    ...overrides
  };
}

// 1. Empty state.
assert.equal(log.list().length, 0);

assert.equal(
  log.summary().uniqueCompletedTasks,
  0
);

// 2. Valid activity.
const first = log.record(payload());

assert.equal(first.staffId, "gomdeng");
assert.equal(first.actorId, "owner");
assert.equal(first.type, "task.completed");

// 3. Exact duplicate is idempotent.
const duplicate = log.record(payload());

assert.equal(first.id, duplicate.id);
assert.equal(log.list().length, 1);
assert.equal(events.length, 1);

// 4. Conflicting event ID.
assert.throws(
  () => log.record(payload({
    staffId: "porori"
  })),
  /EVENT_ID_CONFLICT/
);

// 5. Missing source event ID.
assert.throws(
  () => log.record(payload({
    sourceEventId: ""
  })),
  /SOURCE_EVENT_ID_REQUIRED/
);

// 6. Missing evidence.
assert.throws(
  () => log.record(payload({
    evidenceRef: ""
  })),
  /ACTIVITY_EVIDENCE_REQUIRED/
);

// 7. Invalid activity type.
assert.throws(
  () => log.record(payload({
    type: "invalid"
  })),
  /INVALID_ACTIVITY_TYPE/
);

// 8. Invalid source.
assert.throws(
  () => log.record(payload({
    source: "invalid"
  })),
  /INVALID_ACTIVITY_SOURCE/
);

// 9. Source and event type mismatch.
assert.throws(
  () => log.record(payload({
    source: "office_02"
  })),
  /SOURCE_TYPE_MISMATCH/
);

// 10. Invalid evidence type.
assert.throws(
  () => log.record(payload({
    evidenceType: "estimated"
  })),
  /INVALID_EVIDENCE_TYPE/
);

// 11. Invalid staff.
assert.throws(
  () => log.record(payload({
    staffId: "invalid"
  })),
  /INVALID_STAFF_ID/
);

// 12. Invalid actor.
assert.throws(
  () => log.record(payload({
    actorId: "invalid"
  })),
  /INVALID_ACTOR_ID/
);

// 13. Completion requires task ID.
assert.throws(
  () => log.record(payload({
    taskId: ""
  })),
  /ACTIVITY_TASK_ID_REQUIRED/
);

// 14. Completion requires staff attribution.
assert.throws(
  () => log.record(payload({
    staffId: null
  })),
  /COMPLETION_STAFF_REQUIRED/
);

// 15. Invalid goal ID.
assert.throws(
  () => log.record(payload({
    goalIds: ["M99"]
  })),
  /INVALID_GOAL_ID/
);

// 16. Future timestamp.
assert.throws(
  () => log.record(payload({
    occurredAt: "2027-01-01T00:00:00Z"
  })),
  /FUTURE_ACTIVITY/
);

// 17. Timestamp requires timezone.
assert.throws(
  () => log.record(payload({
    occurredAt: "2026-12-01T10:00:00"
  })),
  /INVALID_TIMESTAMP/
);

// 18. Different event, same completed task.
log.record(payload({
  sourceEventId: "TEST-EVENT-002",
  occurredAt: "2026-12-01T02:00:00Z"
}));

const dec1 = Date.parse(
  "2026-12-01T03:00:00Z"
);

const daily = log.summary({
  period: "daily",
  referenceTime: dec1
});

assert.equal(daily.totalActivities, 2);
assert.equal(daily.uniqueCompletedTasks, 1);
assert.equal(daily.duplicateCompletionEvents, 1);

// 19. Parent goal deduplication.
assert.equal(
  daily.byGoal.M04.completedTasks,
  1
);

assert.equal(
  daily.byGoal.M03.completedTasks,
  1
);

assert.equal(
  daily.byGoal.M04.relatedActivities,
  2
);

// 20. Staff attribution.
assert.equal(
  daily.byStaff.gomdeng.completedTasks,
  1
);

assert.equal(
  daily.byStaff.porori.completedTasks,
  0
);

// 21. Repeated completion next day.
log.record(payload({
  sourceEventId: "TEST-EVENT-003",
  occurredAt: "2026-12-02T01:00:00Z"
}));

const dec2 = log.summary({
  period: "daily"
});

assert.equal(dec2.totalActivities, 1);
assert.equal(dec2.uniqueCompletedTasks, 0);
assert.equal(dec2.duplicateCompletionEvents, 1);

// 22. Korean midnight boundary.
log.record(payload({
  sourceEventId: "TEST-BOUNDARY-001",
  taskId: "TEST-TASK-002",
  occurredAt: "2026-11-30T14:59:59Z"
}));

log.record(payload({
  sourceEventId: "TEST-BOUNDARY-002",
  taskId: "TEST-TASK-003",
  occurredAt: "2026-11-30T15:00:00Z"
}));

const november = log.summary({
  period: "monthly",
  referenceTime: Date.parse(
    "2026-11-30T12:00:00Z"
  )
});

const december = log.summary({
  period: "monthly"
});

assert.equal(
  november.uniqueCompletedTasks,
  1
);

assert.equal(
  december.uniqueCompletedTasks,
  2
);

// 23. Weekly boundary starts Monday.
const weekly = log.summary({
  period: "weekly"
});

assert.equal(
  weekly.range.from,
  "2026-11-29T15:00:00.000Z"
);

assert.equal(
  weekly.range.to,
  "2026-12-06T15:00:00.000Z"
);

assert.equal(
  weekly.uniqueCompletedTasks,
  3
);

// 24. System activity is not staff work.
log.record({
  sourceEventId: "TEST-SYSTEM-001",
  source: "system_monitor",
  type: "system.error",
  actorId: "system",
  evidenceType: "verified_connector",
  evidenceRef: "TEST-ERROR",
  occurredAt: "2026-12-02T02:00:00Z"
});

assert.equal(
  log.summary().unattributedActivities,
  1
);

// 25. Filtering.
assert.equal(
  log.list({
    taskId: "TEST-TASK-001"
  }).length,
  3
);

assert.equal(
  log.list({
    type: "system.error"
  }).length,
  1
);

assert.equal(
  log.list({
    staffId: "gomdeng"
  }).length,
  5
);

// 26. Invalid date range.
assert.throws(
  () => log.list({
    from: "2026-12-02T00:00:00Z",
    to: "2026-12-01T00:00:00Z"
  }),
  /INVALID_DATE_RANGE/
);

// 27. Invalid period.
assert.throws(
  () => log.summary({
    period: "yearly"
  }),
  /INVALID_PERIOD/
);

// 28. Unapproved fields are not retained.
const safe = log.record(payload({
  sourceEventId: "TEST-SAFE-001",
  type: "task.evidence_added",
  privateBody: "TEST-PRIVATE-BODY",
  token: "TEST-PRIVATE-TOKEN",
  rawPayload: {
    url: "TEST-PRIVATE-URL"
  }
}));

const serialized = JSON.stringify(safe);

assert.ok(
  !serialized.includes("TEST-PRIVATE")
);

// 29. Snapshot isolation.
const snapshot = log.get(first.id);

snapshot.staffId = "porori";

assert.equal(
  log.get(first.id).staffId,
  "gomdeng"
);

// 30. No fabricated performance metrics.
const performance = log.summary();

assert.equal(
  performance.performanceMetrics
    .revenueContribution,
  null
);

assert.equal(
  performance.byStaff.gomdeng
    .timeSavedMinutes,
  null
);

assert.equal(
  performance.byGoal.M04
    .goalAchievementRate,
  null
);

// 31. Append-only API.
assert.equal(log.delete, undefined);
assert.equal(log.update, undefined);
assert.equal(log.clear, undefined);

// 32. Event delivery.
assert.equal(events.length, 7);

unsubscribe();

log.record(payload({
  sourceEventId: "TEST-UNSUBSCRIBE-001",
  type: "task.created"
}));

assert.equal(events.length, 7);

// 33. Independent store.
const independent = createActivityLog({
  clock
});

assert.equal(
  independent.list().length,
  0
);

// 34. Read-only summary generation.
const before = JSON.stringify(log.list());

log.summary();
log.summary({ period: "weekly" });
log.summary({ period: "monthly" });

assert.equal(
  JSON.stringify(log.list()),
  before
);

console.log("OFFICE-07: ALL TESTS PASSED");
