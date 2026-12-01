/**
 * Pickle AI Village
 * DATA-10 | Village data bridge
 * Version: 0.2.0
 * Dependencies: DATA-01..DATA-09
 *
 * One read-only interface that the 3D village (포로리) and Office (곰뎅) can use
 * without touching each other's files. It never recalculates what a module
 * already computes: it asks the module and passes the result on.
 *
 * Security rules (DATA-FIX-01):
 * - A boolean is not authentication. Private access needs an `authorize`
 *   callback; without one every private path is closed.
 * - Public output is rebuilt from allowlisted scalar fields. External objects
 *   are never forwarded as-is.
 * - Freshness comes from the source timestamp, not from the collection time.
 * - A data object existing is not a connection. Connection state is explicit.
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

export const SCHEMA_VERSION = "0.2.0";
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

const CONFIRMED_EVENT_TYPES = new Set(Object.values(OFFICE_EVENT));
const MAX_EVENTS = 500;
const MAX_TEXT = 64;
const SAFE_CODE = /^[A-Z][A-Z0-9_]{0,40}$/;
const DATA_SOURCE_IDS = Object.freeze([
  "mandalart", "kpi", "learning", "revenue", "blog", "crm"
]);
/** Sources that come from an external system and need an explicit connection. */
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

/** Error text never reaches a public code: only a fixed pattern survives. */
function safeCode(error) {
  const raw = String(error?.code ?? error?.message ?? "");
  const token = raw.split(/[\s:]/)[0].toUpperCase();
  return SAFE_CODE.test(token) ? token : "UNKNOWN_ERROR";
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

function freshnessOf({ status, collectedAt, sourceObservedAt, staleAfterMs, now }) {
  if (status !== SOURCE_STATUS.CONNECTED && status !== SOURCE_STATUS.MANUAL) {
    return FRESHNESS.NOT_CONNECTED;
  }
  if (!sourceObservedAt) {
    // A recent collection does not make unknown data fresh.
    return FRESHNESS.UNKNOWN;
  }
  const observed = Date.parse(sourceObservedAt);
  if (!Number.isFinite(observed) || observed > now + 60000) {
    return FRESHNESS.UNKNOWN;
  }
  return observed + staleAfterMs < now ? FRESHNESS.STALE : FRESHNESS.FRESH;
}

function sourceRecord(spec) {
  const collectedAt = isoOrNull(spec.collectedAt);
  const sourceObservedAt = isoOrNull(spec.sourceObservedAt);
  return {
    id: spec.id,
    module: spec.module,
    status: spec.status,
    collectedAt,
    sourceObservedAt,
    freshness: freshnessOf({
      status: spec.status,
      collectedAt,
      sourceObservedAt,
      staleAfterMs: spec.staleAfterMs,
      now: spec.now
    }),
    errorCode: spec.errorCode ?? null
  };
}

function safe(run) {
  try {
    return { value: run(), error: null };
  } catch (error) {
    return { value: null, error: safeCode(error) };
  }
}

/** Public projections rebuild objects; nothing external is forwarded as-is. */
function publicBlog(report, connected) {
  if (!connected || !isObject(report)) {
    return null;
  }
  const source = isObject(report.public) ? report.public : report;
  const allowed = ["published", "draftReady", "pending", "channels"];
  const output = {};
  for (const key of allowed) {
    if (isFiniteNumber(source[key])) {
      output[key] = source[key];
    }
  }
  return Object.keys(output).length ? output : null;
}

function publicCrm(report, connected) {
  if (!connected || !isObject(report)) {
    return null;
  }
  const source = isObject(report.public) ? report.public : report;
  const output = {};
  if (isFiniteNumber(source.channelCount)) {
    output.channels = source.channelCount;
  }
  if (isFiniteNumber(source.published)) {
    output.published = source.published;
  }
  return Object.keys(output).length ? output : null;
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

  function canReadPrivate() {
    if (!authorize) {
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

  function connectionFor(id, hasValue, error) {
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
    if (!hasValue) {
      return SOURCE_STATUS.NOT_CONNECTED;
    }
    // External feeds are not "connected" merely because an object was passed.
    return EXTERNAL_SOURCE_IDS.includes(id)
      ? SOURCE_STATUS.MANUAL
      : SOURCE_STATUS.CONNECTED;
  }

  const sourceSpecs = [
    {
      id: "registry", module: "DATA-01", hasValue: Boolean(registryResult.value),
      error: registryResult.error, collectedAt: clockAtBuild,
      observedAt: clockAtBuild, internal: true
    },
    {
      id: "mandalart", module: "DATA-06", hasValue: Boolean(mandalartView.value),
      error: mandalartView.error, collectedAt: clockAtBuild,
      observedAt: options.mandalartSourceObservedAt ?? null, internal: true
    },
    {
      id: "kpi", module: "DATA-07", hasValue: Boolean(kpiReport.value),
      error: kpiReport.error, collectedAt: clockAtBuild,
      observedAt: options.kpiSourceObservedAt ?? null, internal: true
    },
    {
      id: "learning", module: "DATA-08", hasValue: Boolean(learningView.value),
      error: learningView.error, collectedAt: clockAtBuild,
      observedAt: options.learningSourceObservedAt ?? null, internal: true
    },
    {
      id: "validation", module: "DATA-09", hasValue: Boolean(validationReport.value),
      error: validationReport.error, collectedAt: clockAtBuild,
      observedAt: clockAtBuild, internal: true
    },
    {
      id: "revenue", module: "DATA-05", hasValue: Boolean(revenueReport.value),
      error: revenueReport.error, collectedAt: clockAtBuild,
      observedAt: options.revenueSourceObservedAt ?? null
    },
    {
      id: "blog", module: "DATA-03", hasValue: Boolean(blogReport),
      error: null, collectedAt: options.blogCollectedAt ?? clockAtBuild,
      observedAt: options.blogSourceObservedAt ?? null
    },
    {
      id: "crm", module: "DATA-04", hasValue: Boolean(crmReport),
      error: null, collectedAt: options.crmCollectedAt ?? clockAtBuild,
      observedAt: options.crmSourceObservedAt ?? null
    },
    {
      id: "investment", module: "DATA-10", hasValue: false,
      error: null, collectedAt: null, observedAt: null
    }
  ];

  function buildSources(now) {
    return sourceSpecs.map(spec => sourceRecord({
      id: spec.id,
      module: spec.module,
      status: spec.internal
        ? connectionForInternal(spec)
        : connectionFor(spec.id, spec.hasValue, spec.error),
      collectedAt: spec.collectedAt,
      sourceObservedAt: spec.observedAt,
      staleAfterMs,
      now,
      errorCode: spec.error ?? null
    }));
  }

  function connectionForInternal(spec) {
    if (spec.id === "investment") {
      return SOURCE_STATUS.NOT_CONNECTED;
    }
    if (spec.error) {
      return SOURCE_STATUS.ERROR;
    }
    if (spec.id === "registry" || spec.id === "validation") {
      return spec.hasValue ? SOURCE_STATUS.CONNECTED : SOURCE_STATUS.ERROR;
    }
    const explicit = connections[spec.id];
    if (Object.values(SOURCE_STATUS).includes(explicit)) {
      if (explicit === SOURCE_STATUS.CONNECTED && !spec.hasValue) {
        return SOURCE_STATUS.NOT_CONNECTED;
      }
      return explicit;
    }
    return spec.hasValue ? SOURCE_STATUS.CONNECTED : SOURCE_STATUS.NOT_CONNECTED;
  }

  let sources = buildSources(clockAtBuild);
  const sourceById = () => new Map(sources.map(source => [source.id, source]));

  /** Re-evaluate source state; an explicit `at` supports deterministic checks. */
  function refresh(at) {
    sources = buildSources(isFiniteNumber(at) ? at : currentTime());
    return sourceStatus();
  }

  /* ---- Event stream -------------------------------------------------- */

  const pushedEvents = new Map();
  const listeners = new Set();

  function emit(event) {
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
    const stored = deepFreeze({
      type: event.type,
      at: isoOrNull(event.at) ?? new Date(currentTime()).toISOString(),
      sourceId: clampText(event.sourceId),
      goalId: clampText(event.goalId),
      code: SAFE_CODE.test(String(event.code ?? "")) ? String(event.code) : null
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
        code: source.status
      });
      if (source.status === SOURCE_STATUS.ERROR) {
        list.push({
          type: OFFICE_EVENT.DATA_ERROR,
          at: new Date(now).toISOString(),
          sourceId: source.id,
          goalId: null,
          code: source.errorCode ?? "UNKNOWN_ERROR"
        });
      }
      if (source.freshness === FRESHNESS.STALE) {
        list.push({
          type: OFFICE_EVENT.FRESHNESS_EXPIRED,
          at: new Date(now).toISOString(),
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
          list.push({
            type: OFFICE_EVENT.VALIDATION_FAILED,
            at: new Date(now).toISOString(),
            sourceId: "validation",
            goalId: clampText(item.detail?.goalId),
            code: SAFE_CODE.test(String(item.code ?? "")) ? item.code : item.id
          });
        }
        const code = String(item.code ?? "");
        if (code.includes("DUPLICATE") || code.includes("SHARED_EVIDENCE")) {
          list.push({
            type: OFFICE_EVENT.DUPLICATE_SUSPECTED,
            at: new Date(now).toISOString(),
            sourceId: "validation",
            goalId: clampText(item.detail?.goalIds?.[0]),
            code
          });
        }
      }
    }
    return list;
  }

  function events() {
    const visible = canReadPrivate();
    const seen = new Map();
    for (const event of [...computedEvents(), ...pushedEvents.values()]) {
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

  const publicMandalart = mandalart ? createPublicView(mandalart) : null;
  const publicKpi = kpi ? buildKpiPublicView(kpi) : null;
  const publicLearning = learning ? buildLearningPublicView(learning) : null;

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

  function errors() {
    return sources
      .filter(source => source.status === SOURCE_STATUS.ERROR ||
        source.freshness === FRESHNESS.STALE)
      .map(source => ({
        sourceId: source.id,
        status: source.status,
        freshness: source.freshness,
        errorCode: source.errorCode
      }));
  }

  function dataStatus() {
    const dataSources = sources.filter(source => DATA_SOURCE_IDS.includes(source.id));
    const connected = dataSources.filter(
      source => source.status === SOURCE_STATUS.CONNECTED
    ).length;
    const stale = dataSources.filter(source => source.freshness === FRESHNESS.STALE).length;
    const failed = sources.some(source => source.status === SOURCE_STATUS.ERROR);
    if (failed) {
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

  function businessMetrics() {
    if (!canReadPrivate()) {
      return { status: "AUTH_REQUIRED" };
    }
    const revenue = revenueReport.value;
    const months = Array.isArray(revenue?.monthly) ? revenue.monthly : [];
    const observedBalance = months.length
      ? months.reduce((total, month) => total + (month.observedBalance ?? 0), 0)
      : null;
    return {
      audience: AUDIENCE.PRIVATE,
      revenueConnected: Boolean(revenue),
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

  function payloadFor(buildingId, audience) {
    if (audience !== AUDIENCE.PRIVATE) {
      switch (buildingId) {
        case BUILDING.AUTOMATION:
          return { blog: publicBlog(blogReport, sourceById().get("blog")?.status === SOURCE_STATUS.CONNECTED) };
        case BUILDING.REVENUE:
          return { crm: publicCrm(crmReport, sourceById().get("crm")?.status === SOURCE_STATUS.CONNECTED) };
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

  function buildingStatus(buildingId) {
    const modules = BUILDING_MODULES[buildingId] ?? [];
    if (!modules.length) {
      return SOURCE_STATUS.NOT_CONNECTED;
    }
    const map = sourceById();
    const records = modules.map(id => map.get(id)).filter(Boolean);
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
    if (audience === AUDIENCE.PRIVATE && !canReadPrivate()) {
      return { buildingId, audience, status: "AUTH_REQUIRED", payload: null };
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
    if (audience === AUDIENCE.PRIVATE && !canReadPrivate()) {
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
      errors: errors(),
      buildings: BUILDING_IDS.map(id => buildingData(id, { audience })),
      events: events(),
      pendingEventTypes: [...PENDING_EVENT_TYPES]
    };
  }

  function subscribe(listener) {
    if (typeof listener !== "function") {
      throw new Error("INVALID_LISTENER");
    }
    if (!canReadPrivate()) {
      throw new Error("AUTH_REQUIRED");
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
    errors,
    dataStatus,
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
