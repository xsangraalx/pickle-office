import assert from "node:assert/strict";
import { createDataRegistry } from "../../modules/data/registry.mjs";

const registry = createDataRegistry();
const events = [];
registry.subscribe(event => events.push(event));

assert.equal(registry.list().length, 6);
assert.equal(registry.summary().byStatus.unknown, 6);
assert.equal(registry.summary().byStatus.available, 0);

const initial = registry.get("crm_dashboard");
assert.equal(initial.status, "unknown");
assert.equal(initial.lastSuccessAt, null);
assert.equal(initial.accessMode, "read_only");

// Synthetic test only.
// Does not represent a real connection.
registry.recordCheck("crm_dashboard", { status: "available" });
assert.equal(
  registry.get("crm_dashboard").status,
  "available"
);
assert.ok(
  registry.get("crm_dashboard").lastSuccessAt
);

registry.recordCheck("crm_dashboard", {
  status: "error",
  errorCode: "ACCESS_DENIED"
});
assert.equal(
  registry.get("crm_dashboard").errorCode,
  "ACCESS_DENIED"
);

registry.recordCheck("crm_dashboard", {
  status: "error",
  errorCode: "UNRECOGNIZED_PRIVATE_ERROR"
});
assert.equal(
  registry.get("crm_dashboard").errorCode,
  "UNKNOWN_ERROR"
);

assert.throws(
  () => registry.register({
    id: "crm_dashboard",
    name: "Duplicate",
    type: "google_sheets"
  }),
  /DUPLICATE_SOURCE_ID/
);

assert.throws(
  () => registry.recordCheck("missing", { status: "available" }),
  /SOURCE_NOT_FOUND/
);

assert.throws(
  () => registry.recordCheck("crm_dashboard", { status: "fake_success" }),
  /INVALID_SOURCE_STATUS/
);

const snapshot = registry.get("crm_dashboard");
snapshot.name = "External modification";
assert.notEqual(
  registry.get("crm_dashboard").name,
  snapshot.name
);

assert.equal(
  registry.list({ buildingId: "revenue" }).length,
  2
);
assert.equal(events.length, 3);

assert.equal(
  createDataRegistry().summary().byStatus.unknown,
  6
);

console.log("DATA-01: ALL TESTS PASSED");
