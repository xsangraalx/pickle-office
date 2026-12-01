/**
 * Pickle AI Village
 * DATA-TO-OFFICE | 연결 계층 (Data → Office)
 * Version: 1.0.0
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
 *  - `null` 은 모름, `0` 은 실측 0 입니다. 서로 바꾸지 않습니다.
 *  - 지표 중복은 `sourceId|sourceRecordId|metric|period` 로 제거되고 최신 관측이 이깁니다.
 *  - Office 어댑터는 `value` 로 `null` 또는 0 이상의 유한한 수만 받습니다(음수·문자열 거부).
 *  - Office 어댑터의 연결 상태는 `not_connected`·`connected`·`partial` 세 가지뿐입니다.
 *    공통 계약의 `error` 는 받지 않으므로 브리지 `DEGRADED` 는 `partial` 로 옮깁니다.
 *  - `data_integration/source.checked` 는 예약(비활성) 상태 그대로입니다.
 *  - 3D 건물 ID 매핑은 포로리 확정 전까지 `PENDING` 입니다.
 */

import { SHARED_CONTRACT } from "./village-bridge.mjs";

export const OFFICE_LINK_VERSION = "1.0.0";

/** Office `data-bridge.mjs` 가 요구하는 인터페이스 버전(1.x). */
export const OFFICE_INTERFACE_VERSION = "1.0.0";

/** Office 어댑터가 받는 연결 상태(공통 계약의 `error` 는 없음). */
export const OFFICE_CONNECTION_STATUSES = Object.freeze([
  "not_connected",
  "connected",
  "partial"
]);

/** 브리지 `dataStatus()` → Office `connection.status`. */
export const CONNECTION_STATUS_MAP = Object.freeze({
  CONNECTED: "connected",
  PARTIAL: "partial",
  DEGRADED: "partial",
  NOT_CONNECTED: "not_connected"
});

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

/** 오류 없이 옮길 수 없는 값을 기록할 때 쓰는 고정 코드. */
export const LINK_NOTE = Object.freeze({
  BRIDGE_DISPOSED: "DATA_BRIDGE_DISPOSED",
  BRIDGE_INVALID: "DATA_BRIDGE_INVALID",
  AUTH_REQUIRED: "PRIVATE_AUTH_REQUIRED",
  VALUE_NOT_REPRESENTABLE: "VALUE_NOT_REPRESENTABLE",
  ADAPTER_REQUIRED: "OFFICE_ADAPTER_REQUIRED",
  // Office 어댑터가 dispose 이후 스스로 던지는 고정 코드를 그대로 전달합니다.
  ADAPTER_DISPOSED: "DATA_ADAPTER_DISPOSED"
});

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

/**
 * Office `value` 규칙: `null`(모름) 또는 0 이상의 유한한 수.
 * 음수·NaN·문자열은 옮기지 않고 `null` 로 두며 사유를 따로 남깁니다.
 */
function representableValue(raw) {
  if (raw === null || raw === undefined) {
    return { value: null, note: null };
  }
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return { value: null, note: LINK_NOTE.VALUE_NOT_REPRESENTABLE };
  }
  if (raw < 0) {
    // Office 어댑터는 음수를 받지 않습니다. 0 으로 바꾸지 않고 모름으로 둡니다.
    return { value: null, note: LINK_NOTE.VALUE_NOT_REPRESENTABLE };
  }
  return { value: raw, note: null };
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

/**
 * Data 브리지 → Office 어댑터 스냅샷.
 *
 * @param {object} bridge  createVillageDataBridge(...) 결과
 * @param {object} [options]
 * @param {function} [options.clock]        현재 시각(ms). 기본 Date.now.
 * @param {'public'|'private'} [options.audience]  기본 public. personal 지표는 private 에서만 나갑니다.
 * @returns {{interfaceVersion: string, connection: {status: string, checkedAt: string}, metrics: object[]}}
 */
export function toOfficeSnapshot(bridge, options = {}) {
  assertBridge(bridge);

  const clock = typeof options.clock === "function" ? options.clock : () => Date.now();
  const audience = options.audience === "private" ? "private" : "public";

  const now = clock();
  if (!Number.isFinite(now)) throw new Error("INVALID_CLOCK");
  const checkedAt = new Date(now).toISOString();
  const period = seoulDate(now);

  const bridgeStatus = bridge.dataStatus();
  if (bridgeStatus === "DISPOSED" || bridge.isDisposed?.() === true) {
    throw new Error(LINK_NOTE.BRIDGE_DISPOSED);
  }

  const status = CONNECTION_STATUS_MAP[bridgeStatus] ?? "not_connected";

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
    const { value, note } = representableValue(raw);
    if (note) notes.push({ sourceId: entry.sourceId, metric: entry.metric, code: note });

    collected.push({
      scope: entry.scope,
      sourceId: entry.sourceId,
      sourceRecordId: SUMMARY_RECORD_ID,
      metric: entry.metric,
      period,
      value,
      unit: entry.unit,
      // 비인증 호출은 관측 시각을 받지 못합니다(공개 메타데이터 제한).
      sourceObservedAt: audience === "private" ? isoOrNull(source.sourceObservedAt) : null,
      collectedAt: checkedAt,
      evidenceRef: null
    });
  }

  const { metrics, duplicates } = dedupeByIdentity(collected);

  if (business.code) notes.push({ sourceId: null, metric: null, code: business.code });
  if (personal.code) notes.push({ sourceId: null, metric: null, code: personal.code });
  for (const key of duplicates) notes.push({ sourceId: null, metric: null, code: "DUPLICATE_IDENTITY_DROPPED", key });

  const snapshot = {
    interfaceVersion: OFFICE_INTERFACE_VERSION,
    connection: { status, checkedAt },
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
 * 스냅샷을 Office 어댑터에 적용합니다. 브리지 상태 문제로는 예외를 던지지 않습니다.
 *
 * @returns {{accepted: boolean, code: string|null, snapshot: object|null, result: object|null}}
 */
export function pushToOffice(adapter, bridge, options = {}) {
  if (!adapter || typeof adapter.applySnapshot !== "function") {
    return { accepted: false, code: LINK_NOTE.ADAPTER_REQUIRED, snapshot: null, result: null };
  }

  let snapshot;
  try {
    snapshot = toOfficeSnapshot(bridge, options);
  } catch (error) {
    const code = typeof error?.message === "string" ? error.message : LINK_NOTE.BRIDGE_INVALID;
    return { accepted: false, code, snapshot: null, result: null };
  }

  let result;
  try {
    result = adapter.applySnapshot(snapshot);
  } catch (error) {
    // 어댑터 dispose 이후에는 applySnapshot 이 예외를 던집니다(종결 상태).
    const code = typeof error?.message === "string" ? error.message : LINK_NOTE.ADAPTER_REQUIRED;
    return { accepted: false, code, snapshot, result: null };
  }

  return {
    accepted: result?.accepted === true,
    code: result?.code ?? null,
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
      bridgeToOffice: { ...CONNECTION_STATUS_MAP },
      officeAccepts: [...OFFICE_CONNECTION_STATUSES],
      gap: "contract 'error' is not accepted by the Office adapter; bridge DEGRADED is delivered as 'partial'"
    },
    metricIdentity: "sourceId|sourceRecordId|metric|period (newest sourceObservedAt wins)",
    value: "null(unknown) | finite number >= 0 (real zero stays 0)",
    freshness: "computed by the Office adapter from sourceObservedAt; 24h limit",
    metrics: OFFICE_METRIC_MAP.map(entry => ({ ...entry })),
    privateScope: "personal metrics are omitted unless audience='private' and the bridge authorizes",
    events: { "source.checked": "reserved (inactive)", adapterRegistersEvents: false },
    buildingMapping: SHARED_CONTRACT.buildingMappingStatus,
    privateTransport: SHARED_CONTRACT.privateTransport
  };
}
