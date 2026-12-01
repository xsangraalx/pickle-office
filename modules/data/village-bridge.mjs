/**
 * Pickle AI Village
 * DATA-10 | Village data bridge
 * Version: 0.1.0
 * Dependencies: DATA-01..DATA-09
 *
 * One read-only interface that the 3D village (포로리) and Office (곰뎅) can use
 * without touching each other's files. It never recalculates what a module
 * already computes: it asks the module and passes the result on.
 *
 * - Public audience gets synthetic / not-connected projections only.
 * - Private audience needs an authenticated flag; hiding in UI is not access control.
 * - No trading, no brand-only dashboard, no source writes.
 */

import {
  SCHEMA_VERSION as MANDALART_VERSION,
  buildLifePlannerView,
  createPublicView
} from "./mandalart.mjs";
import {
  SCHEMA_VERSION as KPI_VERSION,
  buildKpiReport,
  buildKpiPublicView,
  buildKpiAlerts
} from "./kpi.mjs";
import {
  SCHEMA_VERSION as LEARNING_VERSION,
  buildLearningView,
  buildLearningPublicView,
  buildLearningAlerts
} from "./learning.mjs";
import {
  SCHEMA_VERSION as VALIDATION_VERSION,
  RESULT as VALIDATION_RESULT,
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

export const SCHEMA_VERSION = "0.1.0";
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

export const SOURCE_STATUS = Object.freeze({
  CONNECTED: "connected",
  NOT_CONNECTED: "not_connected",
  ERROR: "error",
  MANUAL: "manual"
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

export const OFFICE_EVENT = Object.freeze({
  SOURCE_CHECKED: "source.checked",
  DATA_ERROR: "data.error",
  FRESHNESS_EXPIRED: "data.freshness_expired",
  VALIDATION_FAILED: "data.validation_failed",
  DUPLICATE_SUSPECTED: "data.duplicate_suspected",
  GOAL_REFERENCE: "goal.reference"
});

/** Event types the Office expects but SHARED-CONTRACT has not fixed yet. */
export const PENDING_EVENT_TYPES = Object.freeze([
  "briefing.ready",
  "briefing.failed",
  "agent.message",
  "approval.requested"
]);

const EVENT_DEDUPE_FIELDS = ["type", "sourceId", "goalId", "code"];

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
  return EVENT_DEDUPE_FIELDS
    .map(field => String(event[field] ?? ""))
    .join("|");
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

function sourceRecord({
  id,
  module,
  status,
  collectedAt = null,
  sourceObservedAt = null,
  errorCode = null,
  freshness = null,
  staleAfterMs,
  clock
}) {
  const collected = isoOrNull(collectedAt);
  let resolvedFreshness = freshness;
  if (!resolvedFreshness) {
    if (status !== SOURCE_STATUS.CONNECTED) {
      resolvedFreshness = FRESHNESS.NOT_CONNECTED;
    } else if (!collected) {
      resolvedFreshness = FRESHNESS.UNKNOWN;
    } else {
      resolvedFreshness = Date.parse(collected) + staleAfterMs < clock
        ? FRESHNESS.STALE
        : FRESHNESS.FRESH;
    }
  }
  return {
    id,
    module,
    status,
    collectedAt: collected,
    sourceObservedAt: isoOrNull(sourceObservedAt),
    freshness: resolvedFreshness,
    errorCode
  };
}

function safe(run, onError) {
  try {
    return { value: run(), error: null };
  } catch (error) {
    return { value: null, error: onError(error) };
  }
}

function moduleErrorCode(error) {
  return String(error?.code ?? error?.message ?? "UNKNOWN_ERROR").slice(0, 80);
}

/**
 * Create the bridge once per render cycle.
 * Debug clock: pass now for deterministic tests, otherwise Date.now().
 */
export function createVillageDataBridge(options = {}) {
  const clock = isFiniteNumber(options.now) ? options.now : Date.now();
  const authenticated = options.authenticated === true;
  const staleAfterMs = isFiniteNumber(options.staleAfterMs)
    ? options.staleAfterMs
    : 24 * 60 * 60 * 1000;
  const dataset = options.dataset ?? null;
  const year = Number.isInteger(options.year) ? options.year : dataset?.year ?? null;

  const registryResult = safe(() => createDataRegistry(), moduleErrorCode);
  const registry = registryResult.value;

  const mandalartView = dataset
    ? safe(() => buildLifePlannerView(dataset, { ...options.mandalartContext, now: clock }), moduleErrorCode)
    : { value: null, error: null };
  const kpiReport = dataset
    ? safe(() => buildKpiReport(dataset, { ...options.kpiContext, now: clock }), moduleErrorCode)
    : { value: null, error: null };
  const learningView = dataset
    ? safe(() => buildLearningView(dataset, { ...options.learningContext, now: clock }), moduleErrorCode)
    : { value: null, error: null };
  const validationReport = safe(() => runIntegratedValidation({
    dataset,
    now: clock,
    ...options.validationContext
  }), moduleErrorCode);
  const revenueReport = options.revenueInput
    ? safe(() => buildRevenueReport({ ...options.revenueInput, now: clock }), moduleErrorCode)
    : { value: null, error: null };

  const blogReport = options.blogReport ?? null;
  const crmReport = options.crmReport ?? null;

  const sources = [];
  const addSource = (record) => {
    sources.push(sourceRecord({ ...record, staleAfterMs, clock }));
  };

  addSource({
    id: "registry",
    module: "DATA-01",
    status: registry && !registryResult.error ? SOURCE_STATUS.CONNECTED : SOURCE_STATUS.ERROR,
    collectedAt: clock,
    errorCode: registryResult.error
  });
  addSource({
    id: "mandalart",
    module: "DATA-06",
    status: mandalartView.error
      ? SOURCE_STATUS.ERROR
      : (mandalartView.value ? SOURCE_STATUS.CONNECTED : SOURCE_STATUS.NOT_CONNECTED),
    collectedAt: mandalartView.value ? clock : null,
    sourceObservedAt: options.mandalartSourceObservedAt ?? null,
    errorCode: mandalartView.error
  });
  addSource({
    id: "kpi",
    module: "DATA-07",
    status: kpiReport.error
      ? SOURCE_STATUS.ERROR
      : (kpiReport.value ? SOURCE_STATUS.CONNECTED : SOURCE_STATUS.NOT_CONNECTED),
    collectedAt: kpiReport.value ? clock : null,
    errorCode: kpiReport.error
  });
  addSource({
    id: "learning",
    module: "DATA-08",
    status: learningView.error
      ? SOURCE_STATUS.ERROR
      : (learningView.value ? SOURCE_STATUS.CONNECTED : SOURCE_STATUS.NOT_CONNECTED),
    collectedAt: learningView.value ? clock : null,
    errorCode: learningView.error
  });
  addSource({
    id: "validation",
    module: "DATA-09",
    status: validationReport.value ? SOURCE_STATUS.CONNECTED : SOURCE_STATUS.ERROR,
    collectedAt: validationReport.value ? clock : null,
    errorCode: validationReport.error
  });
  addSource({
    id: "revenue",
    module: "DATA-05",
    status: revenueReport.error
      ? SOURCE_STATUS.ERROR
      : (revenueReport.value ? SOURCE_STATUS.CONNECTED : SOURCE_STATUS.NOT_CONNECTED),
    collectedAt: revenueReport.value ? clock : null,
    sourceObservedAt: options.revenueSourceObservedAt ?? null,
    errorCode: revenueReport.error
  });
  addSource({
    id: "blog",
    module: "DATA-03",
    status: blogReport ? SOURCE_STATUS.CONNECTED : SOURCE_STATUS.NOT_CONNECTED,
    collectedAt: blogReport ? (options.blogCollectedAt ?? clock) : null,
    sourceObservedAt: options.blogSourceObservedAt ?? null
  });
  addSource({
    id: "crm",
    module: "DATA-04",
    status: crmReport ? SOURCE_STATUS.CONNECTED : SOURCE_STATUS.NOT_CONNECTED,
    collectedAt: crmReport ? (options.crmCollectedAt ?? clock) : null,
    sourceObservedAt: options.crmSourceObservedAt ?? null
  });
  addSource({
    id: "investment",
    module: "DATA-10",
    status: SOURCE_STATUS.NOT_CONNECTED,
    collectedAt: null,
    freshness: FRESHNESS.NOT_CONNECTED
  });

  const sourceById = new Map(sources.map(source => [source.id, source]));

  /* ---- Event stream -------------------------------------------------- */

  const pushedEvents = new Map();
  const listeners = new Set();

  function emit(event) {
    const frozen = deepFreeze(copy(event));
    for (const listener of listeners) {
      try {
        listener(frozen);
      } catch (error) {
        // A broken listener must not break the bridge.
      }
    }
  }

  function pushEvent(event) {
    if (!isObject(event) || !isText(event.type)) {
      return false;
    }
    const key = eventKey(event);
    if (pushedEvents.has(key)) {
      return false;
    }
    const stored = deepFreeze({
      type: event.type,
      at: isoOrNull(event.at) ?? new Date(clock).toISOString(),
      sourceId: isText(event.sourceId) ? event.sourceId : null,
      goalId: isText(event.goalId) ? event.goalId : null,
      code: isText(event.code) ? event.code : null
    });
    pushedEvents.set(key, stored);
    emit(stored);
    return true;
  }

  function computedEvents() {
    const events = [];
    for (const source of sources) {
      events.push({
        type: OFFICE_EVENT.SOURCE_CHECKED,
        at: source.collectedAt ?? new Date(clock).toISOString(),
        sourceId: source.id,
        goalId: null,
        code: source.status
      });
      if (source.status === SOURCE_STATUS.ERROR) {
        events.push({
          type: OFFICE_EVENT.DATA_ERROR,
          at: new Date(clock).toISOString(),
          sourceId: source.id,
          goalId: null,
          code: source.errorCode ?? "UNKNOWN_ERROR"
        });
      }
      if (source.freshness === FRESHNESS.STALE) {
        events.push({
          type: OFFICE_EVENT.FRESHNESS_EXPIRED,
          at: new Date(clock).toISOString(),
          sourceId: source.id,
          goalId: null,
          code: "STALE"
        });
      }
    }
    const validation = validationReport.value;
    if (validation) {
      for (const item of validation.results) {
        if (item.result === VALIDATION_RESULT.FAIL) {
          events.push({
            type: OFFICE_EVENT.VALIDATION_FAILED,
            at: new Date(clock).toISOString(),
            sourceId: "validation",
            goalId: item.detail?.goalId ?? null,
            code: item.code ?? item.id
          });
        }
        if (String(item.code ?? "").includes("DUPLICATE") ||
          String(item.code ?? "").includes("SHARED_EVIDENCE")) {
          events.push({
            type: OFFICE_EVENT.DUPLICATE_SUSPECTED,
            at: new Date(clock).toISOString(),
            sourceId: "validation",
            goalId: item.detail?.goalIds?.[0] ?? null,
            code: item.code
          });
        }
      }
    }
    return events;
  }

  function events() {
    const seen = new Map();
    for (const event of [...computedEvents(), ...pushedEvents.values()]) {
      const key = eventKey(event);
      if (!seen.has(key)) {
        seen.set(key, event);
      }
    }
    return [...seen.values()];
  }

  /* ---- Snapshots ----------------------------------------------------- */

  const mandalart = mandalartView.value;
  const kpi = kpiReport.value;
  const learning = learningView.value;
  const validation = validationReport.value;

  const publicMandalart = mandalart ? createPublicView(mandalart) : null;
  const publicKpi = kpi ? buildKpiPublicView(kpi) : null;
  const publicLearning = learning ? buildLearningPublicView(learning) : null;

  const errors = sources
    .filter(source => source.status === SOURCE_STATUS.ERROR || source.freshness === FRESHNESS.STALE)
    .map(source => ({
      sourceId: source.id,
      status: source.status,
      freshness: source.freshness,
      errorCode: source.errorCode
    }));

  function dataStatus() {
    // Connection state is about data, not about the registry or the validator.
    const DATA_SOURCE_IDS = ["mandalart", "kpi", "learning", "revenue", "blog", "crm"];
    const dataSources = sources.filter(source => DATA_SOURCE_IDS.includes(source.id));
    const connected = dataSources.filter(source => source.status === SOURCE_STATUS.CONNECTED).length;
    const stale = dataSources.filter(source => source.freshness === FRESHNESS.STALE).length;
    const failed = sources.filter(source => source.status === SOURCE_STATUS.ERROR).length;
    if (failed > 0) {
      return "DEGRADED";
    }
    if (connected === 0) {
      return "NOT_CONNECTED";
    }
    if (connected < dataSources.length || stale > 0) {
      return "PARTIAL";
    }
    return "CONNECTED";
  }

  function sourceStatus() {
    return sources.map(copy);
  }

  function freshnessReport() {
    return sources.map(source => ({
      id: source.id,
      freshness: source.freshness,
      collectedAt: source.collectedAt,
      sourceObservedAt: source.sourceObservedAt
    }));
  }

  function goalReferences() {
    if (!mandalart) {
      return [];
    }
    return mandalart.goals.map(goal => ({
      goalId: goal.id,
      area: goal.area,
      method: goal.method,
      owner: goal.owner
    }));
  }

  function businessMetrics() {
    const revenue = revenueReport.value;
    return {
      audience: AUDIENCE.PRIVATE,
      revenueConnected: Boolean(revenue),
      netIncome: revenue?.ledger ? null : null,
      crmIncludedInTotals: revenue?.crmComparison?.includedInTotals ?? false,
      blogPublished: isFiniteNumber(blogReport?.published) ? blogReport.published : null,
      crmChannels: isFiniteNumber(crmReport?.channelCount) ? crmReport.channelCount : null,
      tasksDone: kpi ? kpi.tasks.done : null,
      tasksVerified: kpi ? kpi.tasks.verified : null
    };
  }

  function personalMetrics() {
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

  function payloadFor(buildingId, audience) {
    const isPrivate = audience === AUDIENCE.PRIVATE;
    if (!isPrivate) {
      switch (buildingId) {
        case BUILDING.AUTOMATION:
          return { blog: blogReport?.public ?? null };
        case BUILDING.REVENUE:
          return { crm: crmReport?.public ?? null };
        case BUILDING.LEARNING:
          return { learning: publicLearning };
        case BUILDING.LIFEHOUSE:
          return { mandalart: publicMandalart };
        case BUILDING.HQ:
        case BUILDING.MEETING:
        case BUILDING.PONIQ:
          return { kpi: publicKpi, validation: validationSummary() };
        default:
          return {};
      }
    }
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

  function buildingStatus(buildingId) {
    const modules = BUILDING_MODULES[buildingId] ?? [];
    if (!modules.length) {
      return SOURCE_STATUS.NOT_CONNECTED;
    }
    const records = modules
      .map(id => sourceById.get(id))
      .filter(Boolean);
    if (!records.length) {
      return SOURCE_STATUS.NOT_CONNECTED;
    }
    if (records.some(record => record.status === SOURCE_STATUS.ERROR)) {
      return SOURCE_STATUS.ERROR;
    }
    if (records.every(record => record.status === SOURCE_STATUS.NOT_CONNECTED)) {
      return SOURCE_STATUS.NOT_CONNECTED;
    }
    if (records.some(record => record.status !== SOURCE_STATUS.CONNECTED)) {
      return "partial";
    }
    return SOURCE_STATUS.CONNECTED;
  }

  function buildingData(buildingId, request = {}) {
    if (!BUILDING_IDS.includes(buildingId)) {
      return { buildingId, status: "UNKNOWN_BUILDING", payload: null };
    }
    const audience = request.audience === AUDIENCE.PRIVATE
      ? AUDIENCE.PRIVATE
      : AUDIENCE.PUBLIC;
    if (audience === AUDIENCE.PRIVATE && !authenticated) {
      return {
        buildingId,
        audience,
        status: "AUTH_REQUIRED",
        payload: null
      };
    }
    return {
      buildingId,
      audience,
      status: buildingStatus(buildingId),
      payload: payloadFor(buildingId, audience)
    };
  }

  function snapshot(request = {}) {
    const audience = request.audience === AUDIENCE.PRIVATE
      ? AUDIENCE.PRIVATE
      : AUDIENCE.PUBLIC;
    if (audience === AUDIENCE.PRIVATE && !authenticated) {
      return {
        schemaVersion: SCHEMA_VERSION,
        task: TASK_ID,
        audience,
        status: "AUTH_REQUIRED",
        buildings: [],
        dataStatus: dataStatus()
      };
    }
    return {
      schemaVersion: SCHEMA_VERSION,
      task: TASK_ID,
      year,
      audience,
      dataStatus: dataStatus(),
      sources: sourceStatus(),
      freshness: freshnessReport(),
      errors,
      buildings: BUILDING_IDS.map(id => buildingData(id, { audience })),
      events: events(),
      pendingEventTypes: [...PENDING_EVENT_TYPES]
    };
  }

  function subscribe(listener) {
    if (typeof listener !== "function") {
      throw new Error("INVALID_LISTENER");
    }
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function dispose() {
    listeners.clear();
    pushedEvents.clear();
  }

  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    year,
    buildingIds: [...BUILDING_IDS],
    buildingModules: copy(BUILDING_MODULES),
    sourceStatus,
    freshness: freshnessReport,
    errors: () => copy(errors),
    dataStatus,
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
