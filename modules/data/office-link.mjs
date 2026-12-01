/**
 * Pickle AI Village
 * DATA-TO-OFFICE | 연결 계층 (Data → Office)
 * Version: 1.1.0 (GAP1~4)
 *
 * Data 브리지(`modules/data/village-bridge.mjs`)의 읽기 전용 결과를
 * Office 통합 어댑터(`modules/office/data-bridge.mjs`, 곰뎅 담당)가 받는
 * 스냅샷 한 장으로 옮기는 최소 연결 계층입니다.
 *
 * - 다시 계산하지 않습니다. `businessMetrics()`·`personalMetrics()`·`sourceStatus()`·
 *   `dataStatus()` 가 이미 만든 값만 옮깁니다.
 * - 네트워크·저장·DOM·이벤트 등록이 없습니다. `applySnapshot` 호출로만 동작합니다.
 * - Office·공통 계약·Village 파일은 읽기만 하고 고치지 않습니다.
 * - 실제 인증 전이므로 합성 데이터로만 검증합니다.
 *
 * 경계(양쪽 계약에서 확인한 사실):
 *  - 연결(`connection.status`)과 최신성(`sourceObservedAt` 으로 Office 가 계산)은 별개입니다.
 *  - `null` 은 모름, `0` 은 실측 0, 음수는 실제 손실입니다. 셋을 서로 바꾸지 않습니다.
 *  - 지표 중복은 `sourceId|sourceRecordId|metric|period` 로 제거되고 최신 관측이 이깁니다.
 *  - 집계 기간(`period`)은 그 값이 가리키는 관측 시점의 서울 날짜입니다.
 *    조회 시각(`checkedAt`)으로 기간을 만들지 않습니다. 확인할 수 없으면 `null`(미확인)입니다.
 *  - 공통 계약의 연결 상태는 `not_connected`·`connected`·`partial`·`error` 네 가지이고,
 *    브리지 `DEGRADED` 는 계약에서 `error` 입니다.
 *  - 현 Office 어댑터(참조 사본 3db726a)는 `error` 상태와 음수 값을 받지 않습니다.
 *    이 두 가지는 **어댑터 측 병목**이며, 연결 계층은 값을 잃지 않고
 *    `contractStatus`·진단(`linkNotes`)에 원본을 남긴 뒤 어댑터가 받는 형태로만 옮깁니다.
 *  - `data_integration/source.checked` 는 예약(비활성) 상태 그대로입니다.
 *  - 3D 건물 ID 매핑은 포로리 확정 전까지 `PENDING` 입니다.
 */

import { SHARED_CONTRACT } from "./village-bridge.mjs";

export const OFFICE_LINK_VERSION = "1.1.0";

/** Office `data-bridge.mjs` 가 요구하는 인터페이스 버전(1.x). */
export const OFFICE_INTERFACE_VERSION = "1.0.0";

/** 공통 계약 V1.0 의 연결 상태(정본). */
export const CONTRACT_CONNECTION_STATUSES = Object.freeze([
  "not_connected",
  "connected",
  "partial",
  "error"
]);

/** 현 Office 어댑터(3db726a)가 실제로 받는 연결 상태. 계약의 `error` 는 없습니다. */
export const OFFICE_CONNECTION_STATUSES = Object.freeze([
  "not_connected",
  "connected",
  "partial"
]);

/**
 * 브리지 `dataStatus()` → 공통 계약 연결 상태(정본).
 * `DEGRADED` 를 `partial` 로 낮추지 않고 계약 값 `error` 로 보존합니다(GAP1).
 */
export const CONTRACT_STATUS_MAP = Object.freeze({
  CONNECTED: "connected",
  PARTIAL: "partial",
  DEGRADED: "error",
  NOT_CONNECTED: "not_connected"
});

/**
 * 브리지 `dataStatus()` → 현 Office 어댑터 연결 상태.
 * `error` 를 받지 않는 어댑터 때문에 `DEGRADED`→`partial` 로만 옮깁니다.
 * 낮춘 사실은 스냅샷 `connection.contractStatus` 와 진단에 남습니다.
 */
export const CONNECTION_STATUS_MAP = Object.freeze({
  CONNECTED: "connected",
  PARTIAL: "partial",
  DEGRADED: "partial",
  NOT_CONNECTED: "not_connected"
});

/**
 * 스냅샷 호환 모드.
 * - `contract`: 계약 값 그대로(오류 상태·음수·미확인 기간). 어댑터 준비 전에는 적용되지 않습니다.
 * - `adapter` : 현 Office 어댑터가 받는 형태로만 옮기고, 옮긴 사실을 진단에 남깁니다.
 * - `auto`    : `pushToOffice` 기본값. 계약 스냅샷을 그대로 넣을 수 있으면 그대로,
 *               어댑터가 거부할 부분이 있으면 `adapter` 형태로 옮겨서 넣습니다.
 */
export const COMPATIBILITY = Object.freeze({
  CONTRACT: "contract",
  ADAPTER: "adapter",
  AUTO: "auto"
});

/**
 * 현 Office 어댑터가 받지 못하는 형태(어댑터 측 병목).
 * 곰뎅 어댑터가 준비되면 이 목록을 갱신하는 것으로 전달 형태가 바뀝니다.
 */
export const ADAPTER_LIMITS = Object.freeze({
  connectionStatuses: OFFICE_CONNECTION_STATUSES,
  acceptsErrorStatus: false,
  acceptsNegativeValue: false,
  requiresKnownPeriod: true
});

/** 집계 기간을 확인할 수 없을 때 어댑터 식별자 자리에만 쓰는 고정 표식(날짜가 아님). */
export const UNKNOWN_PERIOD = "unknown";

/** 데이터를 실제로 제공하는 출처 상태. 그 밖의 출처는 지표를 만들지 않습니다. */
const PROVIDING_STATUSES = Object.freeze(["connected", "manual"]);

/** 중복 제거 식별자. 브리지는 요약값만 주므로 레코드 ID 는 고정입니다. */
const SUMMARY_RECORD_ID = "summary";

/**
 * 브리지가 이미 노출하는 값 → Office 지표. 새로 계산하는 값은 없습니다.
 *
 * `field` 는 `businessMetrics()` / `personalMetrics()` 의 필드 이름이고,
 * `audience` 가 `personal` 인 항목은 비공개(인증) 요청에서만 나갑니다.
 */
export const OFFICE_METRIC_MAP = Object.freeze([
  Object.freeze({ scope: "business", sourceId: "blog", metric: "published", field: "blogPublished", unit: "count" }),
  Object.freeze({ scope: "business", sourceId: "crm", metric: "channel_count", field: "crmChannels", unit: "count" }),
  Object.freeze({ scope: "business", sourceId: "kpi", metric: "tasks_done", field: "tasksDone", unit: "count" }),
  Object.freeze({ scope: "business", sourceId: "kpi", metric: "tasks_verified", field: "tasksVerified", unit: "count" }),
  Object.freeze({ scope: "business", sourceId: "revenue", metric: "observed_balance", field: "observedBalance", unit: "krw" }),
  Object.freeze({ scope: "personal", sourceId: "mandalart", metric: "goals", field: "goals", unit: "count" }),
  Object.freeze({ scope: "personal", sourceId: "mandalart", metric: "measured_goals", field: "measuredGoals", unit: "count" }),
  Object.freeze({ scope: "personal", sourceId: "mandalart", metric: "overall_progress", field: "overallProgress", unit: "score" }),
  Object.freeze({ scope: "personal", sourceId: "learning", metric: "reading_finished", field: "readingFinished", unit: "count" }),
  Object.freeze({ scope: "personal", sourceId: "learning", metric: "study_minutes", field: "userStudyMinutes", unit: "minute" }),
  Object.freeze({ scope: "personal", sourceId: "kpi", metric: "plans", field: "plans", unit: "count" }),
  Object.freeze({ scope: "personal", sourceId: "kpi", metric: "evidence", field: "evidence", unit: "count" })
]);

/** 고정 코드만 남깁니다. 예외 원문·메시지는 어떤 경로로도 반환하지 않습니다(GAP4). */
export const LINK_NOTE = Object.freeze({
  BRIDGE_DISPOSED: "DATA_BRIDGE_DISPOSED",
  BRIDGE_INVALID: "DATA_BRIDGE_INVALID",
  AUTH_REQUIRED: "PRIVATE_AUTH_REQUIRED",
  VALUE_NOT_REPRESENTABLE: "VALUE_NOT_REPRESENTABLE",
  PERIOD_UNKNOWN: "PERIOD_UNKNOWN",
  SOURCE_ERROR: "SOURCE_ERROR",
  CONNECTION_STATUS_TRANSLATED: "CONNECTION_STATUS_TRANSLATED",
  ADAPTER_REQUIRED: "OFFICE_ADAPTER_REQUIRED",
  // Office 어댑터가 dispose 이후 스스로 던지는 고정 코드를 그대로 전달합니다.
  ADAPTER_DISPOSED: "DATA_ADAPTER_DISPOSED",
  // 이 계층이 돌려주는 고정 실패 코드.
  PUSH_FAILED: "OFFICE_PUSH_FAILED",
  ADAPTER_INVALID: "OFFICE_ADAPTER_INVALID",
  INVALID_COMPATIBILITY: "INVALID_COMPATIBILITY"
});

/** `pushToOffice` 가 그대로 전달해도 되는 고정 코드(그 밖의 값은 정규화합니다). */
const FIXED_CODE_PATTERN = /^[A-Z][A-Z0-9_]{2,63}$/;

/** 스냅샷 단계에서 나올 수 있는 고정 코드. */
const SNAPSHOT_ERROR_CODES = Object.freeze([
  LINK_NOTE.BRIDGE_DISPOSED,
  LINK_NOTE.BRIDGE_INVALID,
  LINK_NOTE.INVALID_COMPATIBILITY,
  "INVALID_CLOCK"
]);

/** 어댑터가 스스로 던지는 고정 코드(dispose 종결 상태). 그 밖의 예외는 PUSH_FAILED 입니다. */
const ADAPTER_THROW_CODES = Object.freeze([
  LINK_NOTE.ADAPTER_DISPOSED
]);

const SEOUL_OFFSET_MS = 9 * 60 * 60 * 1000;

const isObject = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** Asia/Seoul 달력 날짜(YYYY-MM-DD). 계약 시간대와 같은 고정 +9 오프셋. */
export function seoulDate(at) {
  const ms = typeof at === "number" ? at : Date.parse(at);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + SEOUL_OFFSET_MS).toISOString().slice(0, 10);
}

function isoOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

/* ---- 값 · 상태 · 기간 -------------------------------------------------- */

/**
 * 값의 실제 종류. `null`(모름)·0(실측 0)·음수(실제 손실)를 코드에서도 구분합니다.
 * @returns {{kind: 'unknown'|'zero'|'positive'|'negative'|'not_a_number', value: number|null}}
 */
export function classifyValue(raw) {
  if (raw === null || raw === undefined) return { kind: "unknown", value: null };
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return { kind: "not_a_number", value: null };
  }
  if (raw === 0) return { kind: "zero", value: 0 };
  return raw > 0 ? { kind: "positive", value: raw } : { kind: "negative", value: raw };
}

/**
 * 집계 기간 = 그 값이 가리키는 관측 시점의 서울 날짜.
 * 조회 시각은 인자로 받지 않습니다(임의 생성 금지). 확인할 수 없으면 `null`.
 */
export function aggregationPeriod(sourceObservedAt) {
  const iso = isoOrNull(sourceObservedAt);
  return iso === null ? null : seoulDate(iso);
}

function contractStatusOf(bridge, bridgeStatus) {
  // 브리지는 이미 계약 어휘로 옮기는 규칙(`contractView().dataStatus`)을 갖고 있습니다.
  if (typeof bridge.contractView === "function") {
    try {
      const fromContract = bridge.contractView()?.dataStatus;
      if (CONTRACT_CONNECTION_STATUSES.includes(fromContract)) return fromContract;
    } catch {
      // 브리지 뷰를 못 읽으면 아래 고정 표로 넘어갑니다.
    }
  }
  return CONTRACT_STATUS_MAP[bridgeStatus] ?? "not_connected";
}

function adapterStatusOf(contractStatus) {
  return OFFICE_CONNECTION_STATUSES.includes(contractStatus)
    ? contractStatus
    : "partial";
}

function readCompatibility(value, fallback) {
  if (value === undefined || value === null) return fallback;
  const values = Object.values(COMPATIBILITY);
  return values.includes(value) ? value : null;
}

function resolveClock(value) {
  return typeof value === "function" ? value : () => Date.now();
}

function resolveAudience(value) {
  return value === "private" ? "private" : "public";
}

/** 예외 객체에서 고정 코드만 꺼냅니다. 원시 메시지는 반환하지 않습니다(GAP4). */
function fixedCodeOf(error, allowed, fallback) {
  const message = typeof error?.message === "string" ? error.message.trim() : "";
  return allowed.includes(message) ? message : fallback;
}

/** 어댑터가 돌려준 코드도 고정 코드 형태일 때만 그대로 씁니다(GAP4). */
function normalizeAdapterCode(value, fallback) {
  if (typeof value !== "string") return fallback;
  const code = value.trim();
  return FIXED_CODE_PATTERN.test(code) ? code : fallback;
}

function metricsOf(result) {
  // businessMetrics()/personalMetrics() 는 인증이 없으면 { status: 'AUTH_REQUIRED' } 를 줍니다.
  if (!isObject(result)) return { values: null, code: LINK_NOTE.AUTH_REQUIRED };
  if (result.status === "AUTH_REQUIRED" || result.status === "DISPOSED") {
    return { values: null, code: result.status === "DISPOSED" ? LINK_NOTE.BRIDGE_DISPOSED : LINK_NOTE.AUTH_REQUIRED };
  }
  return { values: result, code: null };
}

function assertBridge(bridge) {
  const missing = ["sourceStatus", "dataStatus", "businessMetrics"]
    .filter(name => typeof bridge?.[name] !== "function");
  if (missing.length > 0) {
    throw new Error(LINK_NOTE.BRIDGE_INVALID);
  }
}

/** 같은 식별자는 최신 `sourceObservedAt` 이 이깁니다(Office 와 같은 규칙). */
function dedupeByIdentity(metrics) {
  const byKey = new Map();
  const duplicates = [];
  for (const metric of metrics) {
    const key = [metric.sourceId, metric.sourceRecordId, metric.metric, metric.period].join("|");
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, metric);
      continue;
    }
    duplicates.push(key);
    const existingAt = existing.sourceObservedAt === null ? -Infinity : Date.parse(existing.sourceObservedAt);
    const candidateAt = metric.sourceObservedAt === null ? -Infinity : Date.parse(metric.sourceObservedAt);
    if (candidateAt > existingAt) byKey.set(key, metric);
  }
  return { metrics: [...byKey.values()], duplicates };
}

/** 스냅샷 한 장을 만듭니다. 조회 시각은 한 번만 계산해 모든 필드가 같은 시점을 쓰게 합니다. */
function buildSnapshot(bridge, { compatibility, audience, now }) {
  const bridgeStatus = bridge.dataStatus();
  if (bridgeStatus === "DISPOSED" || bridge.isDisposed?.() === true) {
    throw new Error(LINK_NOTE.BRIDGE_DISPOSED);
  }

  const checkedAt = new Date(now).toISOString();
  const contractStatus = contractStatusOf(bridge, bridgeStatus);
  const deliveredStatus = compatibility === COMPATIBILITY.ADAPTER
    ? adapterStatusOf(contractStatus)
    : contractStatus;

  const sources = new Map(
    (bridge.sourceStatus() ?? []).map(source => [source.id, source])
  );

  const business = metricsOf(bridge.businessMetrics());
  const personal = audience === "private"
    ? (typeof bridge.personalMetrics === "function"
      ? metricsOf(bridge.personalMetrics())
      : { values: null, code: LINK_NOTE.AUTH_REQUIRED })
    : { values: null, code: null };

  const pool = audience === "private"
    ? [{ values: business.values, scope: "business" }, { values: personal.values, scope: "personal" }]
    : [{ values: business.values, scope: "business" }];

  const notes = [];
  const collected = [];

  for (const entry of OFFICE_METRIC_MAP) {
    const bucket = pool.find(item => item.scope === entry.scope);
    if (!bucket) continue;

    const source = sources.get(entry.sourceId) ?? null;

    // 연결되지 않은 출처는 지표를 만들지 않습니다(값 0 과 구분).
    if (!source || !PROVIDING_STATUSES.includes(source.status)) continue;

    // 공개(비인증) 요청에는 실제 값을 넣지 않습니다. 브리지의 공개 경계와 같은 규칙입니다.
    const raw = audience === "private" && bucket.values ? bucket.values[entry.field] : null;

    // 비인증 호출은 관측 시각을 받지 못합니다(공개 메타데이터 제한).
    const sourceObservedAt = audience === "private" ? isoOrNull(source.sourceObservedAt) : null;

    // 집계 기간은 관측 시점에서만 나옵니다. 조회 시각으로 만들지 않습니다(GAP3).
    const observedPeriod = aggregationPeriod(sourceObservedAt);
    let period = observedPeriod;
    if (observedPeriod === null) {
      notes.push({ sourceId: entry.sourceId, metric: entry.metric, code: LINK_NOTE.PERIOD_UNKNOWN });
      if (compatibility === COMPATIBILITY.ADAPTER) period = UNKNOWN_PERIOD;
    }

    const classified = classifyValue(raw);
    let value = classified.value;

    if (classified.kind === "not_a_number") {
      value = null;
      notes.push({
        sourceId: entry.sourceId,
        metric: entry.metric,
        code: LINK_NOTE.VALUE_NOT_REPRESENTABLE,
        observedKind: classified.kind
      });
    } else if (classified.kind === "negative" && compatibility === COMPATIBILITY.ADAPTER) {
      // 현 어댑터는 음수를 받지 않습니다. 0 으로 바꾸지 않고 모름으로 두되,
      // 실제 값은 진단에 남겨 손실을 숨기지 않습니다(GAP2, 어댑터 병목).
      value = null;
      notes.push({
        sourceId: entry.sourceId,
        metric: entry.metric,
        code: LINK_NOTE.VALUE_NOT_REPRESENTABLE,
        observedKind: classified.kind,
        observedValue: classified.value
      });
    }

    collected.push({
      scope: entry.scope,
      sourceId: entry.sourceId,
      sourceRecordId: SUMMARY_RECORD_ID,
      metric: entry.metric,
      period,
      value,
      unit: entry.unit,
      sourceObservedAt,
      collectedAt: checkedAt,
      evidenceRef: null
    });
  }

  const errorSources = [...sources.values()]
    .filter(source => source.status === "error")
    .map(source => source.id)
    .sort();

  if (deliveredStatus !== contractStatus) {
    notes.push({
      sourceId: null,
      metric: null,
      code: LINK_NOTE.CONNECTION_STATUS_TRANSLATED,
      contractStatus,
      deliveredStatus
    });
  }
  for (const sourceId of errorSources) {
    notes.push({ sourceId, metric: null, code: LINK_NOTE.SOURCE_ERROR });
  }

  const { metrics, duplicates } = dedupeByIdentity(collected);

  if (business.code) notes.push({ sourceId: null, metric: null, code: business.code });
  if (personal.code) notes.push({ sourceId: null, metric: null, code: personal.code });
  for (const key of duplicates) notes.push({ sourceId: null, metric: null, code: "DUPLICATE_IDENTITY_DROPPED", key });

  const snapshot = {
    interfaceVersion: OFFICE_INTERFACE_VERSION,
    connection: {
      status: deliveredStatus,
      // 계약 정본 상태. 어댑터 사정으로 낮춰 보내더라도 여기에는 원본이 남습니다(GAP1).
      contractStatus,
      checkedAt,
      compatibility,
      errorSources
    },
    metrics
  };

  // 호출자가 사유를 볼 수 있도록 비파괴 진단을 함께 돌려줍니다(스냅샷에는 넣지 않음).
  Object.defineProperty(snapshot, "linkNotes", {
    value: Object.freeze(notes.map(note => Object.freeze({ ...note }))),
    enumerable: false
  });

  return snapshot;
}

/**
 * Data 브리지 → Office 어댑터 스냅샷.
 *
 * 기본값(`compatibility: 'adapter'`)은 현 Office 어댑터에 그대로 넣을 수 있는 형태입니다.
 * 계약 값 그대로(오류 상태·음수·미확인 기간)가 필요하면 `compatibility: 'contract'`.
 *
 * @param {object} bridge  createVillageDataBridge(...) 결과
 * @param {object} [options]
 * @param {function} [options.clock]        현재 시각(ms). 기본 Date.now.
 * @param {'public'|'private'} [options.audience]  기본 public. personal 지표는 private 에서만 나갑니다.
 * @param {'adapter'|'contract'} [options.compatibility]  기본 adapter.
 */
export function toOfficeSnapshot(bridge, options = {}) {
  assertBridge(bridge);

  const compatibility = readCompatibility(options.compatibility, COMPATIBILITY.ADAPTER);
  if (compatibility === null) throw new Error(LINK_NOTE.INVALID_COMPATIBILITY);

  const now = resolveClock(options.clock)();
  if (!Number.isFinite(now)) throw new Error("INVALID_CLOCK");

  return buildSnapshot(bridge, {
    compatibility,
    audience: resolveAudience(options.audience),
    now
  });
}

/**
 * 현 Office 어댑터가 받을 수 없는 부분을 미리 찾습니다(적용 전 점검).
 * 여기서 나온 항목은 어댑터 측 병목이며, `pushToOffice` 가 전달 형태를 바꿉니다.
 */
export function officeAdapterBlockers(input) {
  const blockers = [];
  const connection = isObject(input?.connection) ? input.connection : {};

  if (!OFFICE_CONNECTION_STATUSES.includes(connection.status)) {
    blockers.push({ code: "CONNECTION_STATUS_NOT_ACCEPTED", status: connection.status ?? null });
  }

  const metrics = Array.isArray(input?.metrics) ? input.metrics : [];
  for (const metric of metrics) {
    if (typeof metric?.period !== "string") {
      blockers.push({ code: "PERIOD_NOT_CONFIRMED", sourceId: metric?.sourceId ?? null, metric: metric?.metric ?? null });
    }
    if (typeof metric?.value === "number" && metric.value < 0) {
      blockers.push({ code: "NEGATIVE_VALUE_NOT_ACCEPTED", sourceId: metric.sourceId, metric: metric.metric });
    }
  }

  return blockers;
}

/**
 * 스냅샷을 Office 어댑터에 적용합니다. 브리지·어댑터 상태 문제로는 예외를 던지지 않고
 * 고정 코드만 돌려줍니다(GAP4).
 *
 * `compatibility` 기본값 `auto`: 계약 스냅샷을 그대로 넣을 수 있으면 그대로 넣고,
 * 어댑터가 거부할 부분이 있으면 `adapter` 형태로 옮겨 넣습니다. 옮긴 사실은
 * `downgraded`/`downgradeReasons` 와 스냅샷 `connection.contractStatus`·진단에 남습니다.
 *
 * @returns {{accepted: boolean, code: string|null, compatibility: string|null,
 *            downgraded: boolean, downgradeReasons: string[], stage: string|null,
 *            snapshot: object|null, result: object|null}}
 */
export function pushToOffice(adapter, bridge, options = {}) {
  const empty = {
    accepted: false,
    code: null,
    compatibility: null,
    downgraded: false,
    downgradeReasons: [],
    stage: null,
    snapshot: null,
    result: null
  };

  if (!adapter || typeof adapter.applySnapshot !== "function") {
    return { ...empty, code: LINK_NOTE.ADAPTER_REQUIRED, stage: "adapter" };
  }

  try {
    assertBridge(bridge);
  } catch {
    // 브리지가 아니면 상태를 읽다가 원시 예외가 나오기 전에 고정 코드로 끊습니다(GAP4).
    return { ...empty, code: LINK_NOTE.BRIDGE_INVALID, stage: "snapshot" };
  }

  const requested = readCompatibility(options.compatibility, COMPATIBILITY.AUTO);
  if (requested === null) {
    return { ...empty, code: LINK_NOTE.INVALID_COMPATIBILITY, stage: "options" };
  }

  let now;
  try {
    now = resolveClock(options.clock)();
  } catch (error) {
    return { ...empty, code: fixedCodeOf(error, SNAPSHOT_ERROR_CODES, LINK_NOTE.PUSH_FAILED), stage: "snapshot" };
  }
  if (!Number.isFinite(now)) {
    return { ...empty, code: "INVALID_CLOCK", stage: "snapshot" };
  }

  const audience = resolveAudience(options.audience);

  let contractSnapshot;
  try {
    contractSnapshot = buildSnapshot(bridge, { compatibility: COMPATIBILITY.CONTRACT, audience, now });
  } catch (error) {
    return { ...empty, code: fixedCodeOf(error, SNAPSHOT_ERROR_CODES, LINK_NOTE.PUSH_FAILED), stage: "snapshot" };
  }

  const blockers = officeAdapterBlockers(contractSnapshot);

  let snapshot = contractSnapshot;
  let compatibility = COMPATIBILITY.CONTRACT;
  const downgradeReasons = [];

  if (requested === COMPATIBILITY.ADAPTER || (requested === COMPATIBILITY.AUTO && blockers.length > 0)) {
    if (blockers.length > 0) {
      for (const blocker of blockers) {
        if (!downgradeReasons.includes(blocker.code)) downgradeReasons.push(blocker.code);
      }
    }
    try {
      snapshot = buildSnapshot(bridge, { compatibility: COMPATIBILITY.ADAPTER, audience, now });
    } catch (error) {
      return {
        ...empty,
        compatibility: COMPATIBILITY.ADAPTER,
        downgraded: downgradeReasons.length > 0,
        downgradeReasons,
        code: fixedCodeOf(error, SNAPSHOT_ERROR_CODES, LINK_NOTE.PUSH_FAILED),
        stage: "snapshot"
      };
    }
    compatibility = COMPATIBILITY.ADAPTER;
  }

  const downgraded = downgradeReasons.length > 0;

  let result;
  try {
    result = adapter.applySnapshot(snapshot);
  } catch (error) {
    // 어댑터 dispose 같은 고정 코드만 전달하고, 원시 예외 메시지는 반환하지 않습니다(GAP4).
    return {
      ...empty,
      compatibility,
      downgraded,
      downgradeReasons,
      code: fixedCodeOf(error, ADAPTER_THROW_CODES, LINK_NOTE.PUSH_FAILED),
      stage: "apply",
      snapshot
    };
  }

  if (!isObject(result)) {
    return {
      ...empty,
      compatibility,
      downgraded,
      downgradeReasons,
      code: LINK_NOTE.ADAPTER_INVALID,
      stage: "apply",
      snapshot
    };
  }

  const accepted = result.accepted === true;

  return {
    accepted,
    code: accepted ? null : normalizeAdapterCode(result.code, LINK_NOTE.ADAPTER_INVALID),
    compatibility,
    downgraded,
    downgradeReasons,
    stage: "apply",
    snapshot,
    result
  };
}

/**
 * 양쪽 인터페이스 대조표. 값이 아니라 규칙만 담습니다(보고·문서용).
 */
export function compatibilityReport() {
  return {
    linkVersion: OFFICE_LINK_VERSION,
    interfaceVersion: OFFICE_INTERFACE_VERSION,
    contractVersion: SHARED_CONTRACT.contractVersion,
    timeZone: SHARED_CONTRACT.timeZone,
    connection: {
      contractStatuses: [...CONTRACT_CONNECTION_STATUSES],
      bridgeToContract: { ...CONTRACT_STATUS_MAP },
      bridgeToOffice: { ...CONNECTION_STATUS_MAP },
      officeAccepts: [...OFFICE_CONNECTION_STATUSES],
      gap: "contract 'error' is preserved as connection.contractStatus; the Office adapter rejects 'error' so delivery uses 'partial' (adapter bottleneck)"
    },
    metricIdentity: "sourceId|sourceRecordId|metric|period (newest sourceObservedAt wins)",
    value: "null(unknown) | 0(measured zero) | finite number (negative = real loss, preserved)",
    period: "Asia/Seoul calendar date of the source observation; null when unconfirmed (never the check time)",
    freshness: "computed by the Office adapter from sourceObservedAt; 24h limit",
    adapterLimits: { ...ADAPTER_LIMITS },
    metrics: OFFICE_METRIC_MAP.map(entry => ({ ...entry })),
    privateScope: "personal metrics are omitted unless audience='private' and the bridge authorizes",
    events: { "source.checked": "reserved (inactive)", adapterRegistersEvents: false },
    buildingMapping: SHARED_CONTRACT.buildingMappingStatus,
    privateTransport: SHARED_CONTRACT.privateTransport,
    gaps: {
      GAP1: {
        title: "connection error is kept, not collapsed into partial",
        data: "fixed",
        evidence: "connection.contractStatus + connection.errorSources + CONNECTION_STATUS_TRANSLATED note",
        bottleneck: "Office adapter rejects 'error' (DATA_ERROR.INVALID_CONNECTION_STATUS)"
      },
      GAP2: {
        title: "a real negative amount is kept, never turned into 0",
        data: "fixed",
        evidence: "compatibility 'contract' keeps the negative value; 'adapter' keeps it in the VALUE_NOT_REPRESENTABLE note",
        bottleneck: "Office adapter accepts value >= 0 only (DATA_ERROR.INVALID_METRIC_VALUE)"
      },
      GAP3: {
        title: "aggregation period is separated from checkedAt/sourceObservedAt",
        data: "fixed",
        evidence: "period = Seoul date of the source observation; null when unconfirmed; the check time is never used",
        bottleneck: "Office adapter needs a non-null period, so delivery carries the fixed 'unknown' marker"
      },
      GAP4: {
        title: "pushToOffice returns fixed codes only",
        data: "fixed",
        evidence: "OFFICE_PUSH_FAILED / OFFICE_ADAPTER_INVALID / known fixed codes; raw exception messages never returned",
        bottleneck: null
      }
    }
  };
}
