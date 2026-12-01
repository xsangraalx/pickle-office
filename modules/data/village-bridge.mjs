/**
 * Pickle AI Village
 * DATA-10 | Village data bridge
 * Version: 0.5.0
 * Dependencies: DATA-01..DATA-09
 *
 * One read-only interface that the 3D village (포로리) and Office (곰뎅) use
 * without touching each other's files. It never recalculates what a module
 * already computes: it asks the module and passes the result on.
 *
 * Boundary (DATA-FIX-02):
 * - Public and private interfaces are structurally separate. A public response
 *   never references a real data object; it carries connection and freshness
 *   state only. Authorisation does not open private data on the public path.
 * - Synthetic demo values may be attached only through `demoData`, and they are
 *   projected through the fixed public demo schema (PUBLIC_DEMO_SCHEMA). A
 *   caller cannot introduce a field, a free text, or an out-of-range number.
 * - A private bridge instance ends permanently on dispose(); restarting means
 *   creating a new instance.
 */

import {
  SCHEMA_VERSION as MANDALART_VERSION,
  buildLifePlannerView
} from "./mandalart.mjs";
import {
  SCHEMA_VERSION as KPI_VERSION,
  buildKpiReport,
  buildKpiAlerts
} from "./kpi.mjs";
import {
  SCHEMA_VERSION as LEARNING_VERSION,
  buildLearningView,
  buildLearningAlerts
} from "./learning.mjs";
import {
  SCHEMA_VERSION as VALIDATION_VERSION,
  runIntegratedValidation
} from "./validation.mjs";
import {
  SCHEMA_VERSION as REVENUE_VERSION,
  buildRevenueReport
} from "./revenue.mjs";
import {
  SCHEMA_VERSION as REGISTRY_VERSION,
  createDataRegistry
} from "./registry.mjs";

export const SCHEMA_VERSION = "0.5.0";
export const TASK_ID = "DATA-10";
export const DEPENDENCIES = Object.freeze({
  mandalart: MANDALART_VERSION,
  kpi: KPI_VERSION,
  learning: LEARNING_VERSION,
  validation: VALIDATION_VERSION,
  revenue: REVENUE_VERSION,
  registry: REGISTRY_VERSION
});

/** Provisional building ids until SHARED-CONTRACT fixes the map. */
export const BUILDING = Object.freeze({
  HQ: "hq",
  MEETING: "meeting",
  PONIQ: "poniq",
  AUTOMATION: "automation",
  REVENUE: "revenue",
  LEARNING: "learning",
  INVESTMENT: "investment",
  CAFE: "cafe",
  RESIDENCE: "residence",
  LIFEHOUSE: "lifehouse"
});

export const BUILDING_IDS = Object.freeze(Object.values(BUILDING));

export const BUILDING_MODULES = Object.freeze({
  hq: ["registry", "validation", "kpi", "revenue"],
  meeting: ["kpi", "validation"],
  poniq: ["kpi"],
  automation: ["blog"],
  revenue: ["revenue", "crm"],
  learning: ["learning"],
  investment: ["investment"],
  cafe: [],
  residence: [],
  lifehouse: ["mandalart", "kpi"]
});

const demoCount = (min, max) => Object.freeze({ type: "count", min, max });
const DEMO_FLAG = Object.freeze({ type: "flag" });

/**
 * Fixed public demo schema (DATA-FIX-04 / F18).
 *
 * These are the only fields a public demo can carry, per building. A field
 * name that is not listed here is dropped even when the caller supplies it,
 * and a value must be a bounded integer or a boolean. There is no free text
 * field, so a short sensitive string cannot pass; there is no money or
 * identifier field, so a private amount cannot pass. This schema is not
 * derived from any dataset or module output.
 */
export const PUBLIC_DEMO_SCHEMA = Object.freeze({
  hq: Object.freeze({
    dataSourcesConnected: demoCount(0, 10),
    tasksOpen: demoCount(0, 500),
    tasksDone: demoCount(0, 500)
  }),
  meeting: Object.freeze({
    plansOpen: demoCount(0, 500),
    alertsOpen: demoCount(0, 500)
  }),
  poniq: Object.freeze({ goalsTracked: demoCount(0, 100) }),
  automation: Object.freeze({
    published: demoCount(0, 1000),
    queued: demoCount(0, 1000)
  }),
  revenue: Object.freeze({
    channelsConnected: demoCount(0, 50),
    monthsObserved: demoCount(0, 120)
  }),
  learning: Object.freeze({
    minutesStudied: demoCount(0, 100000),
    booksFinished: demoCount(0, 1000)
  }),
  investment: Object.freeze({ readOnly: DEMO_FLAG }),
  cafe: Object.freeze({}),
  residence: Object.freeze({}),
  lifehouse: Object.freeze({
    goalsTracked: demoCount(0, 100),
    bucketsPlanned: demoCount(0, 200)
  })
});

/** Fixed synthetic fixture: passes PUBLIC_DEMO_SCHEMA as-is, every time. */
export const PUBLIC_DEMO_FIXTURE = Object.freeze({
  hq: Object.freeze({ dataSourcesConnected: 6, tasksOpen: 4, tasksDone: 12 }),
  meeting: Object.freeze({ plansOpen: 3, alertsOpen: 1 }),
  poniq: Object.freeze({ goalsTracked: 8 }),
  automation: Object.freeze({ published: 12, queued: 3 }),
  revenue: Object.freeze({ channelsConnected: 3, monthsObserved: 6 }),
  learning: Object.freeze({ minutesStudied: 420, booksFinished: 2 }),
  investment: Object.freeze({ readOnly: true }),
  cafe: Object.freeze({}),
  residence: Object.freeze({}),
  lifehouse: Object.freeze({ goalsTracked: 40, bucketsPlanned: 40 })
});

/**
 * Project one building's demo value through the fixed public demo schema
 * (DATA-FIX-04 / F18). The schema decides every field name, type and range;
 * the input object is never copied. Bounded integers and booleans only: no
 * free text, no identifier field, no nested object or array. A field that
 * fails its rule is dropped; with nothing left the result is null.
 */
export function projectPublicDemo(buildingId, value) {
  const schema = PUBLIC_DEMO_SCHEMA[buildingId];
  if (!schema || !isObject(value)) {
    return null;
  }
  const output = {};
  let accepted = 0;
  for (const key of Object.keys(schema)) {
    let item;
    try {
      if (!Object.prototype.hasOwnProperty.call(value, key)) {
        continue;
      }
      item = value[key];
    } catch (error) {
      continue;
    }
    const spec = schema[key];
    if (spec.type === "flag") {
      if (typeof item !== "boolean") {
        continue;
      }
    } else if (spec.type === "count") {
      if (typeof item !== "number" || !Number.isInteger(item) ||
        item < spec.min || item > spec.max) {
        continue;
      }
    } else {
      continue;
    }
    output[key] = item;
    accepted++;
  }
  return accepted ? Object.freeze(output) : null;
}

/**
 * SHARED-CONTRACT V1.0.0, data-side fields only.
 *
 * Source of truth: `contracts/shared-contract.mjs` on
 * `feature/village-office-system` (Office). The data side mirrors the fields it
 * consumes so it can be checked without touching the Office branch; a contract
 * change must update both sides together.
 */
export const SHARED_CONTRACT = Object.freeze({
  contractVersion: "1.0.0",
  timeZone: "Asia/Seoul",
  buildingIds: Object.freeze([...BUILDING_IDS]),
  buildingMappingStatus: "pending",
  connectionStatuses: Object.freeze(["not_connected", "connected", "partial", "error"]),
  freshnessStatuses: Object.freeze(["unknown", "fresh", "stale"]),
  privateTransport: "pending"
});

/**
 * Bridge event → SHARED-CONTRACT event.
 * `direct` events are active; `reserved` events stay inactive until the adapter
 * contract tests pass. An event with no entry is local-only (contractType null).
 */
export const CONTRACT_EVENT_MAP = Object.freeze({
  "source.checked": Object.freeze({
    contractSource: "data_integration",
    contractType: "source.checked",
    activation: "reserved"
  }),
  "data.error": Object.freeze({
    contractSource: "system_monitor",
    contractType: "system.error",
    activation: "reserved"
  }),
  "briefing.ready": Object.freeze({
    contractSource: "office_05",
    contractType: "briefing.generated",
    activation: "reserved"
  }),
  "approval.requested": Object.freeze({
    contractSource: "office_03",
    contractType: "approval.requested",
    activation: "direct"
  })
});

export function contractEventFor(localType) {
  const mapped = CONTRACT_EVENT_MAP[String(localType)];
  return mapped
    ? {
      contractSource: mapped.contractSource,
      contractType: mapped.contractType,
      activation: mapped.activation
    }
    : null;
}

export const SOURCE_STATUS = Object.freeze({
  CONNECTED: "connected",
  MANUAL: "manual",
  NOT_CONNECTED: "not_connected",
  ERROR: "error"
});

export const AUDIENCE = Object.freeze({
  PUBLIC: "public",
  PRIVATE: "private"
});

export const FRESHNESS = Object.freeze({
  FRESH: "fresh",
  STALE: "stale",
  UNKNOWN: "unknown",
  NOT_CONNECTED: "not_connected"
});

/** A value is only "confirmed latest" when connection and freshness both hold. */
export const CONFIDENCE = Object.freeze({
  CONFIRMED: "confirmed",
  STALE: "stale",
  UNKNOWN: "unknown",
  NOT_CONNECTED: "not_connected"
});

export const OFFICE_EVENT = Object.freeze({
  SOURCE_CHECKED: "source.checked",
  DATA_ERROR: "data.error",
  FRESHNESS_EXPIRED: "data.freshness_expired",
  VALIDATION_FAILED: "data.validation_failed",
  DUPLICATE_SUSPECTED: "data.duplicate_suspected",
  GOAL_REFERENCE: "goal.reference"
});

/** Event types the Office expects that the bridge does not emit yet. */
export const PENDING_EVENT_TYPES = Object.freeze([
  "briefing.ready",
  "briefing.failed",
  "agent.message",
  "approval.requested"
]);

/** Registered source ids; a pushed event may not invent another one. */
export const SOURCE_IDS = Object.freeze([
  "registry", "mandalart", "kpi", "learning", "validation",
  "revenue", "blog", "crm", "investment"
]);

/** Defined error codes only. Anything else becomes UNKNOWN_ERROR. */
export const ERROR_CODES = Object.freeze([
  "HEADER_MISMATCH",
  "INVALID_CLOCK",
  "INVALID_LEGACY_RANGE",
  "INVALID_AMOUNT",
  "INVALID_DATE",
  "INVALID_ENUM",
  "INVALID_SOURCE_ID",
  "DUPLICATE_SOURCE_ID",
  "INVALID_SOURCE_TYPE",
  "SOURCE_NOT_FOUND",
  "INVALID_SOURCE_STATUS",
  "INVALID_LISTENER",
  "MODULE_ERROR",
  "UNKNOWN_ERROR"
]);

const CONFIRMED_EVENT_TYPES = new Set(Object.values(OFFICE_EVENT));
const ERROR_CODE_SET = new Set(ERROR_CODES);
const MAX_EVENTS = 500;
const MAX_TEXT = 64;
const DATA_SOURCE_IDS = Object.freeze([
  "mandalart", "kpi", "learning", "revenue", "blog", "crm"
]);
const EXTERNAL_SOURCE_IDS = Object.freeze(["revenue", "blog", "crm"]);

const isObject = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isText = value => typeof value === "string" && value.trim() !== "";
const isFiniteNumber = value =>
  typeof value === "number" && Number.isFinite(value);
const copy = value => JSON.parse(JSON.stringify(value));

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) {
      deepFreeze(value[key]);
    }
  }
  return value;
}

function eventKey(event) {
  return ["type", "sourceId", "goalId", "code"]
    .map(field => String(event[field] ?? ""))
    .join("|");
}

/**
 * Defined codes only. A module message is accepted only when it is exactly one
 * of the defined codes; any other text becomes UNKNOWN_ERROR.
 */
function safeCode(error) {
  const raw = String(error?.code ?? "").trim();
  const token = raw.includes(":") ? raw.split(":").pop() : raw;
  if (ERROR_CODE_SET.has(token)) {
    return token;
  }
  const message = String(error?.message ?? "").trim();
  return ERROR_CODE_SET.has(message) ? message : "UNKNOWN_ERROR";
}

function clampText(value) {
  if (!isText(value)) {
    return null;
  }
  return String(value).trim().slice(0, MAX_TEXT);
}

function isoOrNull(value) {
  if (value === null || value === undefined) {
    return null;
  }
  const parsed = value instanceof Date
    ? value.getTime()
    : (typeof value === "number" ? value : Date.parse(value));
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function freshnessOf({ status, sourceObservedAt, staleAfterMs, now }) {
  if (status !== SOURCE_STATUS.CONNECTED && status !== SOURCE_STATUS.MANUAL) {
    return FRESHNESS.NOT_CONNECTED;
  }
  if (!sourceObservedAt) {
    return FRESHNESS.UNKNOWN;
  }
  const observed = Date.parse(sourceObservedAt);
  if (!Number.isFinite(observed) || observed > now + 60000) {
    return FRESHNESS.UNKNOWN;
  }
  return observed + staleAfterMs < now ? FRESHNESS.STALE : FRESHNESS.FRESH;
}

function confidenceOf(status, freshness) {
  if (status === SOURCE_STATUS.ERROR) {
    return CONFIDENCE.UNKNOWN;
  }
  if (status === SOURCE_STATUS.NOT_CONNECTED) {
    return CONFIDENCE.NOT_CONNECTED;
  }
  if (freshness === FRESHNESS.STALE) {
    return CONFIDENCE.STALE;
  }
  if (freshness !== FRESHNESS.FRESH) {
    return CONFIDENCE.UNKNOWN;
  }
  return CONFIDENCE.CONFIRMED;
}

function safe(run) {
  try {
    return { value: run(), error: null };
  } catch (error) {
    return { value: null, error: safeCode(error) };
  }
}

export function createVillageDataBridge(options = {}) {
  const fixedClock = isFiniteNumber(options.now) ? options.now : null;
  const currentTime = () => (fixedClock === null ? Date.now() : fixedClock);
  const authorize = typeof options.authorize === "function" ? options.authorize : null;
  const staleAfterMs = isFiniteNumber(options.staleAfterMs)
    ? options.staleAfterMs
    : 24 * 60 * 60 * 1000;
  const dataset = options.dataset ?? null;
  const year = Number.isInteger(options.year) ? options.year : dataset?.year ?? null;
  const connections = isObject(options.connections) ? options.connections : {};
  /** Explicitly synthetic public demo values; never derived from real data. */
  /**
   * Only the exported fixture (or the string "fixture") is accepted. An
   * arbitrary object is refused outright: the integration condition from the
   * F18 verdict is that no external demoData reaches the public snapshot.
   */
  const demoData = options.demoData === PUBLIC_DEMO_FIXTURE || options.demoData === "fixture"
    ? PUBLIC_DEMO_FIXTURE
    : null;

  let disposed = false;

  function canReadPrivate() {
    if (disposed || !authorize) {
      return false;
    }
    try {
      return authorize() === true;
    } catch (error) {
      return false;
    }
  }

  const clockAtBuild = currentTime();
  const registryResult = safe(() => createDataRegistry());
  const mandalartView = dataset
    ? safe(() => buildLifePlannerView(dataset, {
      ...options.mandalartContext,
      now: clockAtBuild
    }))
    : { value: null, error: null };
  const kpiReport = dataset
    ? safe(() => buildKpiReport(dataset, { ...options.kpiContext, now: clockAtBuild }))
    : { value: null, error: null };
  const learningView = dataset
    ? safe(() => buildLearningView(dataset, {
      ...options.learningContext,
      now: clockAtBuild
    }))
    : { value: null, error: null };
  const validationReport = safe(() => runIntegratedValidation({
    dataset,
    now: clockAtBuild,
    ...options.validationContext
  }));
  const revenueReport = options.revenueInput
    ? safe(() => buildRevenueReport({ ...options.revenueInput, now: clockAtBuild }))
    : { value: null, error: null };

  const blogReport = options.blogReport ?? null;
  const crmReport = options.crmReport ?? null;

  function externalState(id, hasValue, error) {
    if (error) {
      return SOURCE_STATUS.ERROR;
    }
    const explicit = connections[id];
    if (Object.values(SOURCE_STATUS).includes(explicit)) {
      if ((explicit === SOURCE_STATUS.CONNECTED || explicit === SOURCE_STATUS.MANUAL) &&
        !hasValue) {
        return SOURCE_STATUS.NOT_CONNECTED;
      }
      return explicit;
    }
    // An object from an external feed is not a verified connection.
    return hasValue ? SOURCE_STATUS.MANUAL : SOURCE_STATUS.NOT_CONNECTED;
  }

  function internalState(id, hasValue, error) {
    if (error) {
      return SOURCE_STATUS.ERROR;
    }
    if (id === "registry" || id === "validation") {
      return hasValue ? SOURCE_STATUS.CONNECTED : SOURCE_STATUS.ERROR;
    }
    const explicit = connections[id];
    if (Object.values(SOURCE_STATUS).includes(explicit)) {
      if (explicit === SOURCE_STATUS.CONNECTED && !hasValue) {
        return SOURCE_STATUS.NOT_CONNECTED;
      }
      return explicit;
    }
    return hasValue ? SOURCE_STATUS.CONNECTED : SOURCE_STATUS.NOT_CONNECTED;
  }

  const sourceSpecs = [
    { id: "registry", module: "DATA-01", hasValue: Boolean(registryResult.value), error: registryResult.error, observedAt: clockAtBuild, internal: true },
    { id: "mandalart", module: "DATA-06", hasValue: Boolean(mandalartView.value), error: mandalartView.error, observedAt: options.mandalartSourceObservedAt ?? null, internal: true },
    { id: "kpi", module: "DATA-07", hasValue: Boolean(kpiReport.value), error: kpiReport.error, observedAt: options.kpiSourceObservedAt ?? null, internal: true },
    { id: "learning", module: "DATA-08", hasValue: Boolean(learningView.value), error: learningView.error, observedAt: options.learningSourceObservedAt ?? null, internal: true },
    { id: "validation", module: "DATA-09", hasValue: Boolean(validationReport.value), error: validationReport.error, observedAt: clockAtBuild, internal: true },
    { id: "revenue", module: "DATA-05", hasValue: Boolean(revenueReport.value), error: revenueReport.error, observedAt: options.revenueSourceObservedAt ?? null },
    { id: "blog", module: "DATA-03", hasValue: Boolean(blogReport), error: null, observedAt: options.blogSourceObservedAt ?? null },
    { id: "crm", module: "DATA-04", hasValue: Boolean(crmReport), error: null, observedAt: options.crmSourceObservedAt ?? null },
    { id: "investment", module: "DATA-10", hasValue: false, error: null, observedAt: null }
  ];

  function buildSources(now) {
    return sourceSpecs.map(spec => {
      const status = spec.internal
        ? internalState(spec.id, spec.hasValue, spec.error)
        : externalState(spec.id, spec.hasValue, spec.error);
      const sourceObservedAt = isoOrNull(spec.observedAt);
      const freshness = spec.id === "investment"
        ? FRESHNESS.NOT_CONNECTED
        : freshnessOf({ status, sourceObservedAt, staleAfterMs, now });
      return {
        id: spec.id,
        module: spec.module,
        status,
        collectedAt: isoOrNull(now),
        sourceObservedAt,
        freshness,
        confidence: confidenceOf(status, freshness),
        errorCode: spec.error ?? null
      };
    });
  }

  let sources = buildSources(clockAtBuild);
  const sourceMap = () => new Map(sources.map(source => [source.id, source]));

  function sourceStatus() {
    if (disposed) {
      return [];
    }
    const visible = canReadPrivate();
    return sources.map(source => {
      const base = {
        id: source.id,
        status: source.status,
        freshness: source.freshness
      };
      if (!visible) {
        // Public callers get fixed connection metadata only: no observation
        // timestamps and no error detail.
        return base;
      }
      return {
        ...base,
        module: source.module,
        confidence: source.confidence,
        collectedAt: source.collectedAt,
        sourceObservedAt: source.sourceObservedAt,
        errorCode: ERROR_CODE_SET.has(source.errorCode) ? source.errorCode : null
      };
    });
  }

  function refresh(at) {
    if (disposed) {
      return { status: "DISPOSED" };
    }
    sources = buildSources(isFiniteNumber(at) ? at : currentTime());
    return sourceStatus();
  }

  function dataStatus() {
    if (disposed) {
      return "DISPOSED";
    }
    const dataSources = sources.filter(source => DATA_SOURCE_IDS.includes(source.id));
    const connected = dataSources.filter(
      source => source.status === SOURCE_STATUS.CONNECTED
    ).length;
    const stale = dataSources.filter(source => source.freshness === FRESHNESS.STALE).length;
    const unknown = dataSources.filter(
      source => source.freshness === FRESHNESS.UNKNOWN
    ).length;
    const failed = sources.some(source => source.status === SOURCE_STATUS.ERROR);
    if (failed) {
      return "DEGRADED";
    }
    if (connected === 0) {
      return "NOT_CONNECTED";
    }
    if (connected < dataSources.length || stale > 0 || unknown > 0) {
      return "PARTIAL";
    }
    return "CONNECTED";
  }

  /* ---- SHARED-CONTRACT connection view ------------------------------ */

  function contractConnectionStatus(state) {
    return SHARED_CONTRACT.connectionStatuses.includes(state) ? state : "error";
  }

  /** Bridge data status in contract connection vocabulary. */
  function contractDataStatus(status) {
    const map = {
      CONNECTED: "connected",
      PARTIAL: "partial",
      DEGRADED: "error"
    };
    return map[status] ?? "not_connected";
  }

  /** The contract has no `not_connected` freshness: connection carries that. */
  function contractFreshnessStatus(value) {
    return value === FRESHNESS.FRESH || value === FRESHNESS.STALE ? value : "unknown";
  }

  /**
   * Connection state in SHARED-CONTRACT V1.0 vocabulary. Ids and enum values are
   * the contract's; no value, timestamp or goal ever appears here.
   */
  function contractView() {
    if (disposed) {
      return {
        contractVersion: SHARED_CONTRACT.contractVersion,
        status: "DISPOSED",
        buildings: []
      };
    }
    return {
      contractVersion: SHARED_CONTRACT.contractVersion,
      mode: "local_prototype",
      buildingMappingStatus: SHARED_CONTRACT.buildingMappingStatus,
      privateTransport: SHARED_CONTRACT.privateTransport,
      dataStatus: contractDataStatus(dataStatus()),
      buildings: BUILDING_IDS.map(buildingId => {
        const connection = buildingConnection(buildingId);
        return {
          buildingId,
          connectionStatus: contractConnectionStatus(connection.state),
          freshness: contractFreshnessStatus(connection.freshness)
        };
      })
    };
  }

  /** Every bridge event with its contract mapping (null when local-only). */
  function contractEventTypes() {
    const local = [...new Set([...Object.values(OFFICE_EVENT), ...PENDING_EVENT_TYPES])];
    return local.map(type => ({ localType: type, ...(contractEventFor(type) ?? {
      contractSource: null,
      contractType: null,
      activation: null
    }) }));
  }

  /* ---- Events -------------------------------------------------------- */

  const pushedEvents = new Map();
  const listeners = new Set();

  function emit(event) {
    if (!canReadPrivate()) {
      return;
    }
    for (const listener of listeners) {
      try {
        listener(event);
      } catch (error) {
        // A broken listener must not break the bridge.
      }
    }
  }

  function pushEvent(event) {
    if (!canReadPrivate()) {
      return false;
    }
    if (!isObject(event) || !CONFIRMED_EVENT_TYPES.has(event.type)) {
      return false;
    }
    const sourceId = clampText(event.sourceId);
    if (sourceId !== null && !SOURCE_IDS.includes(sourceId)) {
      return false;
    }
    const rawCode = String(event.code ?? "");
    const stored = deepFreeze({
      type: event.type,
      at: isoOrNull(event.at) ?? new Date(currentTime()).toISOString(),
      sourceId,
      goalId: clampText(event.goalId),
      code: ERROR_CODE_SET.has(rawCode) ? rawCode : null,
      private: true
    });
    const key = eventKey(stored);
    if (pushedEvents.has(key)) {
      return false;
    }
    if (pushedEvents.size >= MAX_EVENTS) {
      const oldest = pushedEvents.keys().next().value;
      pushedEvents.delete(oldest);
    }
    pushedEvents.set(key, stored);
    emit(stored);
    return true;
  }

  function computedEvents() {
    const now = currentTime();
    const list = [];
    for (const source of sources) {
      list.push({
        type: OFFICE_EVENT.SOURCE_CHECKED,
        at: new Date(now).toISOString(),
        sourceId: source.id,
        goalId: null,
        code: source.status,
        private: false
      });
      if (source.status === SOURCE_STATUS.ERROR) {
        list.push({
          type: OFFICE_EVENT.DATA_ERROR,
          at: new Date(now).toISOString(),
          sourceId: source.id,
          goalId: null,
          code: ERROR_CODE_SET.has(source.errorCode) ? source.errorCode : "UNKNOWN_ERROR",
          private: false
        });
      }
      if (source.freshness === FRESHNESS.STALE) {
        list.push({
          type: OFFICE_EVENT.FRESHNESS_EXPIRED,
          at: new Date(now).toISOString(),
          sourceId: source.id,
          goalId: null,
          code: "STALE",
          private: false
        });
      }
    }
    const validation = validationReport.value;
    if (validation) {
      for (const item of validation.results) {
        if (item.result === "FAIL") {
          list.push({
            type: OFFICE_EVENT.VALIDATION_FAILED,
            at: new Date(now).toISOString(),
            sourceId: "validation",
            goalId: clampText(item.detail?.goalId),
            code: ERROR_CODE_SET.has(item.code) ? item.code : "MODULE_ERROR",
            private: false
          });
        }
      }
    }
    return list;
  }

  /**
   * Private events are only returned when the caller has private access AND
   * asks for the private stream. The public audience never receives them, even
   * on an authorized call.
   */
  function events(request = {}) {
    if (disposed) {
      return [];
    }
    const visible = request.includePrivate === true && canReadPrivate();
    const seen = new Map();
    const pool = visible
      ? [...computedEvents(), ...pushedEvents.values()]
      : computedEvents();
    for (const event of pool) {
      if (event.private && !visible) {
        continue;
      }
      const normalized = visible ? event : { ...event, goalId: null };
      const key = eventKey(normalized);
      if (!seen.has(key)) {
        seen.set(key, normalized);
      }
    }
    return [...seen.values()];
  }

  /* ---- Data ---------------------------------------------------------- */

  const mandalart = mandalartView.value;
  const kpi = kpiReport.value;
  const learning = learningView.value;
  const validation = validationReport.value;

  function buildingConnection(buildingId) {
    const modules = BUILDING_MODULES[buildingId] ?? [];
    const map = sourceMap();
    const records = modules.map(id => map.get(id)).filter(Boolean);
    if (!records.length) {
      return {
        state: SOURCE_STATUS.NOT_CONNECTED,
        freshness: FRESHNESS.NOT_CONNECTED,
        confidence: CONFIDENCE.NOT_CONNECTED,
        sources: []
      };
    }
    if (records.some(record => record.status === SOURCE_STATUS.ERROR)) {
      return {
        state: SOURCE_STATUS.ERROR,
        freshness: FRESHNESS.UNKNOWN,
        confidence: CONFIDENCE.UNKNOWN,
        sources: records.map(record => ({
          id: record.id,
          status: record.status,
          freshness: record.freshness
        }))
      };
    }
    if (records.every(record => record.status === SOURCE_STATUS.NOT_CONNECTED)) {
      return {
        state: SOURCE_STATUS.NOT_CONNECTED,
        freshness: FRESHNESS.NOT_CONNECTED,
        confidence: CONFIDENCE.NOT_CONNECTED,
        sources: records.map(record => ({
          id: record.id,
          status: record.status,
          freshness: record.freshness
        }))
      };
    }
    const state = records.some(record => record.status !== SOURCE_STATUS.CONNECTED)
      ? "partial"
      : SOURCE_STATUS.CONNECTED;
    // A building is only as fresh as its least fresh source.
    const worst = records
      .map(record => record.freshness)
      .sort((a, b) => freshnessRank(b) - freshnessRank(a))[0];
    return {
      state,
      freshness: worst,
      confidence: confidenceOf(
        state === "partial" ? SOURCE_STATUS.MANUAL : SOURCE_STATUS.CONNECTED,
        worst
      ),
      sources: records.map(record => ({
        id: record.id,
        status: record.status,
        freshness: record.freshness
      }))
    };
  }

  function freshnessRank(value) {
    return [FRESHNESS.FRESH, FRESHNESS.UNKNOWN, FRESHNESS.STALE, FRESHNESS.NOT_CONNECTED]
      .indexOf(value);
  }

  /** Public side: state only. No real value, no external object, ever. */
  function publicBuilding(buildingId) {
    const connection = buildingConnection(buildingId);
    let demo = null;
    if (demoData) {
      try {
        demo = projectPublicDemo(buildingId, demoData[buildingId]);
      } catch (error) {
        demo = null;
      }
    }
    return {
      buildingId,
      audience: AUDIENCE.PUBLIC,
      connection,
      data: null,
      demo: demo ? { synthetic: true, values: demo } : null
    };
  }

  function businessMetrics() {
    if (disposed) {
      return { status: "DISPOSED" };
    }
    if (!canReadPrivate()) {
      return { status: "AUTH_REQUIRED" };
    }
    const revenue = revenueReport.value;
    const months = Array.isArray(revenue?.monthly) ? revenue.monthly : [];
    const complete = months.length > 0 &&
      months.every(month => isFiniteNumber(month.observedBalance));
    const observedBalance = complete
      ? months.reduce((total, month) => total + month.observedBalance, 0)
      : null;
    return {
      audience: AUDIENCE.PRIVATE,
      revenueConnected: connections.revenue === SOURCE_STATUS.CONNECTED && Boolean(revenue?.ledger),
      observedBalance,
      netIncome: null,
      netIncomeStatus: "UNVERIFIED",
      crmIncludedInTotals: revenue?.crmComparison?.includedInTotals ?? false,
      blogPublished: isFiniteNumber(blogReport?.published) ? blogReport.published : null,
      crmChannels: isFiniteNumber(crmReport?.channelCount) ? crmReport.channelCount : null,
      tasksDone: kpi ? kpi.tasks.done : null,
      tasksVerified: kpi ? kpi.tasks.verified : null
    };
  }

  function personalMetrics() {
    if (disposed) {
      return { status: "DISPOSED" };
    }
    if (!canReadPrivate()) {
      return { status: "AUTH_REQUIRED" };
    }
    return {
      audience: AUDIENCE.PRIVATE,
      goals: mandalart ? mandalart.goals.length : null,
      measuredGoals: mandalart ? mandalart.overall.measuredGoals : null,
      overallProgress: mandalart ? mandalart.overall.score : null,
      readingFinished: learning ? learning.reading.finished : null,
      userStudyMinutes: learning ? learning.totals.userVerifiedMinutes : null,
      plans: kpi ? kpi.counts.plans : null,
      evidence: kpi ? kpi.counts.evidence : null
    };
  }

  function goalReferences() {
    if (!mandalart || !canReadPrivate()) {
      return [];
    }
    return mandalart.goals.map(goal => ({
      goalId: goal.id,
      area: goal.area,
      method: goal.method,
      owner: goal.owner
    }));
  }

  function validationSummary() {
    if (!validation) {
      return { status: SOURCE_STATUS.NOT_CONNECTED };
    }
    return {
      status: SOURCE_STATUS.CONNECTED,
      summary: validation.summary,
      contractPending: validation.contractPending
    };
  }

  function privateData(buildingId) {
    switch (buildingId) {
      case BUILDING.HQ:
        return {
          businessMetrics: businessMetrics(),
          personalMetrics: personalMetrics(),
          kpi: kpi ? { rates: kpi.rates, counts: kpi.counts, tasks: kpi.tasks } : null,
          validation: validationSummary()
        };
      case BUILDING.MEETING:
        return {
          kpi: kpi ? { plans: kpi.plans, alerts: buildKpiAlerts(kpi) } : null,
          validation: validationSummary()
        };
      case BUILDING.PONIQ:
        return {
          goalReferences: goalReferences(),
          kpi: kpi ? { counts: kpi.counts, rates: kpi.rates } : null
        };
      case BUILDING.AUTOMATION:
        return { blog: blogReport ?? null, kpi: kpi ? { tasks: kpi.tasks } : null };
      case BUILDING.REVENUE:
        return { revenue: revenueReport.value, crm: crmReport ?? null };
      case BUILDING.LEARNING:
        return { learning, alerts: learning ? buildLearningAlerts(learning) : [] };
      case BUILDING.INVESTMENT:
        return { readOnly: true, trading: false, status: SOURCE_STATUS.NOT_CONNECTED };
      case BUILDING.LIFEHOUSE:
        return {
          mandalart: {
            year: mandalart?.year ?? null,
            vision: mandalart?.vision ?? null,
            areas: mandalart?.areas ?? [],
            buckets: mandalart?.buckets ?? [],
            goals: mandalart?.goals ?? []
          },
          kpi: kpi ? { rates: kpi.rates, counts: kpi.counts } : null
        };
      default:
        return { status: SOURCE_STATUS.NOT_CONNECTED, note: "NO_PERFORMANCE_LINK" };
    }
  }

  function buildingData(buildingId, request = {}) {
    if (disposed) {
      return { buildingId, status: "DISPOSED", payload: null };
    }
    if (!BUILDING_IDS.includes(buildingId)) {
      return { buildingId, status: "UNKNOWN_BUILDING", payload: null };
    }
    if (request.audience !== AUDIENCE.PRIVATE) {
      return publicBuilding(buildingId);
    }
    if (!canReadPrivate()) {
      return {
        buildingId,
        audience: AUDIENCE.PRIVATE,
        connection: buildingConnection(buildingId),
        status: "AUTH_REQUIRED",
        payload: null
      };
    }
    const connection = buildingConnection(buildingId);
    return {
      buildingId,
      audience: AUDIENCE.PRIVATE,
      connection,
      status: connection.state,
      payload: privateData(buildingId)
    };
  }

  function snapshot(request = {}) {
    if (disposed) {
      return {
        schemaVersion: SCHEMA_VERSION,
        task: TASK_ID,
        status: "DISPOSED",
        buildings: []
      };
    }
    if (request.audience !== AUDIENCE.PRIVATE) {
      return {
        schemaVersion: SCHEMA_VERSION,
        task: TASK_ID,
        year,
        audience: AUDIENCE.PUBLIC,
        dataStatus: dataStatus(),
        sources: sourceStatus().map(source => ({
          id: source.id,
          status: source.status,
          freshness: source.freshness
        })),
        buildings: BUILDING_IDS.map(id => publicBuilding(id)),
        contract: contractView(),
        events: events(),
        pendingEventTypes: [...PENDING_EVENT_TYPES]
      };
    }
    if (!canReadPrivate()) {
      return {
        schemaVersion: SCHEMA_VERSION,
        task: TASK_ID,
        audience: AUDIENCE.PRIVATE,
        status: "AUTH_REQUIRED",
        buildings: [],
        contract: contractView(),
        dataStatus: dataStatus()
      };
    }
    return {
      schemaVersion: SCHEMA_VERSION,
      task: TASK_ID,
      year,
      audience: AUDIENCE.PRIVATE,
      dataStatus: dataStatus(),
      sources: sourceStatus(),
      buildings: BUILDING_IDS.map(id => buildingData(id, { audience: AUDIENCE.PRIVATE })),
      contract: contractView(),
      events: events({ includePrivate: true }),
      pendingEventTypes: [...PENDING_EVENT_TYPES]
    };
  }

  function subscribe(listener) {
    if (typeof listener !== "function") {
      throw new Error("INVALID_LISTENER");
    }
    if (disposed) {
      throw new Error("DISPOSED");
    }
    if (!canReadPrivate()) {
      throw new Error("AUTH_REQUIRED");
    }
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  /** Permanent end of this instance; a restart is a new bridge. */
  function dispose() {
    if (disposed) {
      return;
    }
    disposed = true;
    listeners.clear();
    pushedEvents.clear();
  }

  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    year,
    buildingIds: [...BUILDING_IDS],
    buildingModules: copy(BUILDING_MODULES),
    isDisposed: () => disposed,
    sourceStatus,
    dataStatus,
    contractView,
    contractEventTypes,
    refresh,
    events,
    pushEvent,
    goalReferences,
    businessMetrics,
    personalMetrics,
    buildingData,
    snapshot,
    subscribe,
    dispose,
    listenerCount: () => listeners.size,
    pendingEventTypes: () => [...PENDING_EVENT_TYPES]
  });
}
