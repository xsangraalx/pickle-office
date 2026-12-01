import assert from "node:assert/strict";

import {
  createStaffStatusStore
} from "../../modules/office/staff-status.mjs";

let currentTime = Date.parse(
  "2026-12-01T00:00:00.000Z"
);

const store = createStaffStatusStore({
  staleAfterMs: 30 * 60 * 1000,
  clock: () => currentTime
});

const events = [];

const unsubscribe = store.subscribe(
  event => events.push(event)
);

// 1. Initial status must remain unknown.
assert.equal(store.list().length, 4);
assert.equal(store.summary().byStatus.unknown, 4);

assert.equal(
  store.get("porori").effectiveStatus,
  "unknown"
);

// 2. Synthetic agent report.
const working = store.reportStatus("porori", {
  status: "working",
  source: "agent_report",
  evidenceRef: "TEST-ONLY-REPORT-001",
  currentTaskId: "TEST-HQ-001",
  buildingId: "hq"
});

assert.equal(working.reportedStatus, "working");
assert.equal(working.effectiveStatus, "working");
assert.equal(working.animationHint, "desk_work");
assert.equal(working.isStale, false);
assert.equal(store.summary().byStatus.working, 1);

// 3. Reject duplicate and outdated reports.
assert.throws(
  () => store.reportStatus("porori", {
    status: "idle",
    source: "agent_report",
    evidenceRef: "TEST-DUPLICATE",
    reportedAt: new Date(currentTime).toISOString()
  }),
  /OUTDATED_STATUS_REPORT/
);

// 4. Staleness boundary.
currentTime += 29 * 60 * 1000;

assert.equal(
  store.get("porori").effectiveStatus,
  "working"
);

currentTime += 60 * 1000;

const stale = store.get("porori");

assert.equal(stale.reportedStatus, "working");
assert.equal(stale.effectiveStatus, "unknown");
assert.equal(stale.animationHint, "neutral");
assert.equal(stale.isStale, true);
assert.equal(store.summary().staleCount, 1);

// 5. Explicit quota exhaustion report.
const exhausted = store.reportStatus("porori", {
  status: "quota_exhausted",
  source: "agent_report",
  evidenceRef: "TEST-ONLY-REPORT-002"
});

assert.equal(
  exhausted.effectiveStatus,
  "quota_exhausted"
);

assert.equal(
  exhausted.animationHint,
  "return_home"
);

// 6. Reject missing evidence.
assert.throws(
  () => store.reportStatus("gomdeng", {
    status: "working",
    source: "agent_report"
  }),
  /STATUS_EVIDENCE_REQUIRED/
);

// 7. Reject invalid staff.
assert.throws(
  () => store.reportStatus("invalid_staff", {}),
  /STAFF_NOT_FOUND/
);

// 8. Reject invalid status.
assert.throws(
  () => store.reportStatus("gomdeng", {
    status: "fake_status",
    source: "agent_report",
    evidenceRef: "TEST"
  }),
  /INVALID_STAFF_STATUS/
);

// 9. Reject invalid source.
assert.throws(
  () => store.reportStatus("gomdeng", {
    status: "working",
    source: "unverified_source",
    evidenceRef: "TEST"
  }),
  /INVALID_STATUS_SOURCE/
);

// 10. Reject future reports.
assert.throws(
  () => store.reportStatus("gomdeng", {
    status: "working",
    source: "agent_report",
    evidenceRef: "TEST",
    reportedAt: new Date(
      currentTime + 60000
    ).toISOString()
  }),
  /FUTURE_STATUS_REPORT/
);

// 11. Reject invalid timestamps.
assert.throws(
  () => store.reportStatus("gomdeng", {
    status: "working",
    source: "agent_report",
    evidenceRef: "TEST",
    reportedAt: "invalid"
  }),
  /INVALID_REPORT_TIMESTAMP/
);

// 12. Snapshot isolation.
const snapshot = store.get("porori");
snapshot.reportedStatus = "idle";

assert.equal(
  store.get("porori").reportedStatus,
  "quota_exhausted"
);

// 13. Event delivery and unsubscribe.
assert.equal(events.length, 2);

unsubscribe();

store.reportStatus("gomdeng", {
  status: "reviewing",
  source: "agent_report",
  evidenceRef: "TEST-ONLY-REPORT-003"
});

assert.equal(events.length, 2);

// 14. Independent store isolation.
assert.equal(
  createStaffStatusStore()
    .summary().byStatus.unknown,
  4
);

// 15. Invalid configuration.
assert.throws(
  () => createStaffStatusStore({
    staleAfterMs: 0
  }),
  /INVALID_STALE_THRESHOLD/
);

console.log("OFFICE-02: ALL TESTS PASSED");
