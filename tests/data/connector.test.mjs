import assert from "node:assert/strict";

import {
  createDataRegistry
} from "../../modules/data/registry.mjs";

import {
  createDataConnector
} from "../../modules/data/connector.mjs";

const currentTime = Date.parse(
  "2026-12-01T00:00:00.000Z"
);

const clock = () => currentTime;

const registry = createDataRegistry();

function mockError(code) {
  const error = new Error("TEST-ONLY");
  error.code = code;
  return error;
}

function makeConnector(adapter, options = {}) {
  return createDataConnector({
    registry,
    clock,
    adapters: {
      google_sheets: adapter
    },
    ...options
  });
}

// 1. Registry is mandatory.
assert.throws(
  () => createDataConnector(),
  /DATA_REGISTRY_REQUIRED/
);

// 2. Invalid timeout.
assert.throws(
  () => createDataConnector({
    registry,
    timeoutMs: 0
  }),
  /INVALID_TIMEOUT/
);

// 3. Invalid freshness threshold.
assert.throws(
  () => createDataConnector({
    registry,
    staleAfterMs: 0
  }),
  /INVALID_STALE_THRESHOLD/
);

// 4. No adapter configured.
const empty = createDataConnector({
  registry,
  clock
});

const unavailable = await empty.read(
  "crm_dashboard"
);

assert.equal(unavailable.ok, false);
assert.equal(
  unavailable.errorCode,
  "ADAPTER_NOT_CONFIGURED"
);

assert.equal(
  registry.get("crm_dashboard").status,
  "unknown"
);

// 5. Unknown source.
const missing = await empty.read(
  "missing_source"
);

assert.equal(
  missing.errorCode,
  "SOURCE_NOT_FOUND"
);

// 6. Successful read-only adapter.
let calls = 0;

const connector = makeConnector(
  async ({ source, signal, accessMode }) => {
    calls++;

    assert.equal(source.id, "crm_dashboard");
    assert.equal(accessMode, "read_only");
    assert.equal(signal.aborted, false);

    return {
      data: {
        testOnly: true,
        records: []
      },
      dataAsOf: new Date(
        currentTime - 60000
      ).toISOString()
    };
  }
);

const result = await connector.read(
  "crm_dashboard"
);

assert.equal(result.ok, true);
assert.equal(result.status, "available");
assert.equal(result.isStale, false);
assert.equal(result.errorCode, null);
assert.equal(result.data.testOnly, true);

assert.equal(
  registry.get("crm_dashboard").status,
  "available"
);

assert.ok(
  registry.get("crm_dashboard").lastSuccessAt
);

// 7. Read-only capability.
assert.equal(
  connector.capabilities().writeSupported,
  false
);

assert.equal(
  connector.capabilities().persistentStorage,
  false
);

assert.equal(
  typeof connector.write,
  "undefined"
);

// 8. Concurrent requests are deduplicated.
calls = 0;

const [first, second] = await Promise.all([
  connector.read("crm_dashboard"),
  connector.read("crm_dashboard")
]);

assert.equal(calls, 1);
assert.deepEqual(first, second);

// 9. Response isolation.
first.data.records.push("TEST-MODIFICATION");

assert.equal(second.data.records.length, 0);

// 10. Stale data.
const staleConnector = makeConnector(
  async () => ({
    data: { testOnly: true },
    dataAsOf: new Date(
      currentTime - 48 * 60 * 60 * 1000
    ).toISOString()
  })
);

const stale = await staleConnector.read(
  "revenue_overview"
);

assert.equal(stale.ok, true);
assert.equal(stale.status, "stale");
assert.equal(stale.isStale, true);

assert.equal(
  registry.get("revenue_overview").status,
  "stale"
);

// 11. Unknown source freshness.
const unknownFreshness = makeConnector(
  async () => ({
    data: { testOnly: true }
  })
);

const unknown = await unknownFreshness.read(
  "blog_automation"
);

assert.equal(unknown.ok, true);
assert.equal(unknown.dataAsOf, null);
assert.equal(unknown.isStale, null);

// 12. Access denied.
const deniedConnector = makeConnector(
  async () => {
    throw mockError("ACCESS_DENIED");
  }
);

const denied = await deniedConnector.read(
  "crm_dashboard"
);

assert.equal(denied.ok, false);
assert.equal(denied.data, null);
assert.equal(denied.errorCode, "ACCESS_DENIED");

assert.equal(
  registry.get("crm_dashboard").status,
  "error"
);

// 13. Rate limit.
const rateConnector = makeConnector(
  async () => {
    throw mockError("RATE_LIMITED");
  }
);

const limited = await rateConnector.read(
  "crm_dashboard"
);

assert.equal(limited.errorCode, "RATE_LIMITED");

// 14. Invalid response.
const invalidConnector = makeConnector(
  async () => ({
    unexpected: true
  })
);

const invalid = await invalidConnector.read(
  "crm_dashboard"
);

assert.equal(
  invalid.errorCode,
  "INVALID_RESPONSE"
);

// 15. Future data timestamp.
const futureConnector = makeConnector(
  async () => ({
    data: { testOnly: true },
    dataAsOf: new Date(
      currentTime + 60000
    ).toISOString()
  })
);

const future = await futureConnector.read(
  "crm_dashboard"
);

assert.equal(
  future.errorCode,
  "INVALID_RESPONSE"
);

// 16. Error sanitization.
const privateErrorConnector = makeConnector(
  async () => {
    throw new Error(
      "TEST-ONLY simulated private error"
    );
  }
);

const sanitized =
  await privateErrorConnector.read(
    "crm_dashboard"
  );

assert.equal(
  sanitized.errorCode,
  "UNKNOWN_ERROR"
);

assert.equal(
  JSON.stringify(sanitized)
    .includes("simulated private error"),
  false
);

// 17. Timeout and cancellation signal.
let aborted = false;

const slowConnector = makeConnector(
  ({ signal }) => new Promise(resolve => {
    signal.addEventListener("abort", () => {
      aborted = true;
      resolve({
        data: { testOnly: true }
      });
    }, { once: true });
  }),
  { timeoutMs: 20 }
);

const timedOut = await slowConnector.read(
  "crm_dashboard"
);

assert.equal(timedOut.ok, false);
assert.equal(timedOut.errorCode, "TIMEOUT");
assert.equal(aborted, true);

// 18. Recovery after error.
const recovered = await connector.read(
  "crm_dashboard"
);

assert.equal(recovered.ok, true);

assert.equal(
  registry.get("crm_dashboard").status,
  "available"
);

assert.equal(
  registry.get("crm_dashboard").errorCode,
  null
);

// 19. Disabled source.
registry.recordCheck("crm_dashboard", {
  status: "disabled"
});

const disabled = await connector.read(
  "crm_dashboard"
);

assert.equal(disabled.ok, false);

assert.equal(
  disabled.errorCode,
  "SOURCE_DISABLED"
);

assert.equal(
  registry.get("crm_dashboard").status,
  "disabled"
);

// 20. Invalid adapter configuration.
assert.throws(
  () => createDataConnector({
    registry,
    adapters: {
      google_sheets: "invalid"
    }
  }),
  /INVALID_ADAPTER/
);

// 21. Unsupported adapter type.
assert.throws(
  () => createDataConnector({
    registry,
    adapters: {
      unsupported: async () => ({})
    }
  }),
  /INVALID_ADAPTER_TYPE/
);

// 22. No private payload in registry.
assert.equal(
  Object.hasOwn(
    registry.get("blog_automation"),
    "data"
  ),
  false
);

// 23. Disabling a source during a read.
let release;

const pendingConnector = makeConnector(
  () => new Promise(resolve => {
    release = resolve;
  })
);

const pending = pendingConnector.read(
  "blog_automation"
);

await Promise.resolve();

registry.recordCheck("blog_automation", {
  status: "disabled"
});

release({
  data: { testOnly: true }
});

const disabledDuringRead = await pending;

assert.equal(disabledDuringRead.ok, false);
assert.equal(disabledDuringRead.data, null);

assert.equal(
  disabledDuringRead.errorCode,
  "SOURCE_DISABLED"
);

assert.equal(
  registry.get("blog_automation").status,
  "disabled"
);

console.log("DATA-02: ALL TESTS PASSED");
