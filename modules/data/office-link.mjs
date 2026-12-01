/**
 * Pickle AI Village
 * DATA-TO-OFFICE | 연결 계층 (Data → Office)
 * Version: 1.2.0 (DATA-RC-FINAL)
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
 *  - 음수 허용은 **단위(unit)** 로만 판정합니다. 금액 단위(`MONEY_UNITS`)만 유한 음수를 받고,
 *    건수·시간·달성률·미등록 단위의 음수는 값으로 세우지 않습니다. 지표 이름(metric)으로
 *    금액 여부를 추정하지 않습니다(DATA-RC-FINAL GAP2).
 *  - 집계 기간(`period`)은 **원본 데이터가 밝힌 집계 대상 기간**만 씁니다.
 *    관측 시각(`sourceObservedAt`)·조회 시각(`checkedAt`/`collectedAt`·fetchedAt)으로 기간을
 *    만들지 않습니다. 확인할 수 없으면 `null`(미확인)이고, 어댑터 호환용 고정 표식
 *    `UNKNOWN_PERIOD("unknown")` 는 집계 기간으로 세지 않습니다(DATA-RC-FINAL GAP3).
 *  - 공통 계약의 연결 상태는 `not_connected`·`connected`·`partial`·`error` 네 가지이고,
 *    브리지 `DEGRADED` 는 계약에서 `error` 입니다.
 *  - Office 어댑터는 `3db726a`(error·음수 거부) → `8dc3ce1`(OFFICE-RC-FINAL: error 수용,
 *    금액 단위 음수만 수용)로 갱신되었습니다. 연결 계층은 **가장 충실한 형태를 먼저** 넣어 보고,
 *    어댑터가 거부할 때만 다음 형태로 내려갑니다. 거부된 적용은 어댑터의 마지막 정상 상태를
 *    덮지 않으므로(어댑터 계약) 이 순서는 안전합니다.
 *  - `data_integration/source.checked` 는 예약(비활성) 상태 그대로입니다.
 *  - 3D 건물 ID 는 바꾸지 않고, 경계에서 공통 계약 ID 로 옮깁니다(3D `life` → 계약 `lifehouse`).
 */

import { SHARED_CONTRACT } from "./village-bridge.mjs";

export const OFFICE_LINK_VERSION = "1.2.0";

/** Office `data-bridge.mjs` 가 요구하는 인터페이스 버전(1.x). */
export const OFFICE_INTERFACE_VERSION = "1.0.0";

/** 공통 계약 V1.0 의 연결 상태(정본). */
export const CONTRACT_CONNECTION_STATUSES = Object.freeze([
  "not_connected",
  "connected",
  "partial",
  "error"
]);

/** 참조 사본(3db726a)이 받는 연결 상태. 계약의 `error` 는 없습니다. */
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
 * 브리지 `dataStatus()` → 구 어댑터(3db726a) 연결 상태.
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
 * 음수를 실측값(취소·차감·손실)으로 받는 금액 단위의 명시적 허용 목록.
 * 곰뎅 어댑터(OFFICE-RC-FINAL `8dc3ce1`)의 기준과 같습니다. 대소문자·앞뒤 공백만 정규화합니다.
 * 목록에 없는 단위(건수·시간·달성률·미등록/누락)는 음수를 받지 않습니다.
 */
export const MONEY_UNITS = Object.freeze(["krw", "원", "usd"]);

export function normalizeUnit(unit) {
  return typeof unit === "string" ? unit.trim().toLowerCase() : "";
}

/** 단위만으로 금액 여부를 판정합니다. 지표 이름은 보지 않습니다. */
export function isMoneyUnit(unit) {
  return MONEY_UNITS.includes(normalizeUnit(unit));
}

/**
 * 스냅샷 호환 모드.
 * - `contract`: 계약 값 그대로(오류 상태·실제 음수·미확인 기간 `null`).
 * - `adapter` : 구 어댑터(3db726a)가 받는 형태로만 옮기고, 옮긴 사실을 진단에 남깁니다.
 * - `auto`    : `pushToOffice` 기본값. 가장 충실한 형태부터 넣어 보고, 어댑터가 거부할 때만
 *               한 단계씩 내려갑니다.
 */
export const COMPATIBILITY = Object.freeze({
  CONTRACT: "contract",
  ADAPTER: "adapter",
  AUTO: "auto"
});

/**
 * Office 어댑터 세대별 수용 범위. 값은 어댑터 원본에서 확인한 사실만 적습니다.
 * `reference` = 3db726a(OFFICE-INTEGRATION), `current` = 8dc3ce1(OFFICE-RC-FINAL).
 */
export const OFFICE_ADAPTER_PROFILES = Object.freeze({
  reference: Object.freeze({
    commit: "3db726a",
    acceptsErrorStatus: false,
    acceptsNegativeValue: false,
    requiresKnownPeriod: true
  }),
  current: Object.freeze({
    commit: "8dc3ce1",
    acceptsErrorStatus: true,
    acceptsNegativeValue: "money",
    moneyUnits: MONEY_UNITS,
    requiresKnownPeriod: true
  })
});

/** 현 Office 어댑터(OFFICE-RC-FINAL `8dc3ce1`)의 수용 범위. */
export const ADAPTER_LIMITS = OFFICE_ADAPTER_PROFILES.current;

/** 구 참조 사본(3db726a)의 수용 범위. 호환 경로 검증용입니다. */
export const REFERENCE_ADAPTER_LIMITS = OFFICE_ADAPTER_PROFILES.reference;

/** 집계 기간을 확인할 수 없을 때 어댑터 식별자 자리에만 쓰는 고정 표식(날짜가 아님). */
export const UNKNOWN_PERIOD = "unknown";

/* ---- 건물 ID 매핑 (DATA-RC-FINAL) ------------------------------------ */

/**
 * 공통 계약 V1.0 의 건물 ID. 원본은 `contracts/shared-contract.mjs` 이고 여기서 고치지 않습니다.
 */
export const CONTRACT_BUILDING_IDS = Object.freeze([...SHARED_CONTRACT.buildingIds]);

/**
 * 3D(`village.html` BUILDINGS) ID → 공통 계약 ID.
 * 3D 원본 ID 는 바꾸지 않고, 이 표로만 계약 어휘로 옮깁니다.
 * 9개는 같은 ID 이고 `life`(Life House)만 계약 ID `lifehouse` 입니다.
 */
export const BUILDING_ID_MAP = Object.freeze({
  hq: "hq",
  meeting: "meeting",
  poniq: "poniq",
  automation: "automation",
  revenue: "revenue",
  learning: "learning",
  investment: "investment",
  cafe: "cafe",
  residence: "residence",
  life: "lifehouse"
});

/** 3D 건물 ID 목록(매핑표의 키). 3D 파일은 이 순서를 그대로 씁니다. */
export const SCENE_BUILDING_IDS = Object.freeze(Object.keys(BUILDING_ID_MAP));

/** 실적 연결이 없는 건물(값을 만들지 않고 연결 없음으로 표시). */
export const NO_PERFORMANCE_LINK = Object.freeze(["cafe", "residence"]);

/**
 * 3D 건물 ID → 공통 계약 ID. 이미 계약 ID 인 값은 그대로 돌려줍니다(멱등).
 * 모르는 ID 는 `null`(새 ID 를 만들지 않음).
 */
export function toContractBuildingId(sceneId) {
  if (typeof sceneId !== "string") return null;
  if (Object.prototype.hasOwnProperty.call(BUILDING_ID_MAP, sceneId)) {
    return BUILDING_ID_MAP[sceneId];
  }
  return CONTRACT_BUILDING_IDS.includes(sceneId) ? sceneId : null;
}

/** 공통 계약 ID → 3D 건물 ID. 모르는 ID 는 `null`. */
export function toSceneBuildingId(contractId) {
  for (const [sceneId, mapped] of Object.entries(BUILDING_ID_MAP)) {
    if (mapped === contractId) return sceneId;
  }
  return null;
}

/** 계약 건물 ID 의 실적 연결 상태: `NO_PERFORMANCE_LINK` 또는 `linked`. 모르는 ID 는 `null`. */
export function buildingPerformanceLink(contractId) {
  if (!CONTRACT_BUILDING_IDS.includes(contractId)) return null;
  return NO_PERFORMANCE_LINK.includes(contractId) ? "NO_PERFORMANCE_LINK" : "linked";
}

/** 데이터를 실제로 제공하는 출처 상태. 그 밖의 출처는 지표를 만들지 않습니다. */
const PROVIDING_STATUSES = Object.freeze(["connected", "manual"]);

/** 중복 제거 식별자. 브리지는 요약값만 주므로 레코드 ID 는 고정입니다. */
const SUMMARY_RECORD_ID = "summary";

/**
 * 브리지가 이미 노출하는 값 → Office 지표. 새로 계산하는 값은 없습니다.
 *
 * `field` 는 `businessMetrics()` / `personalMetrics()` 의 필드 이름이고,
 * `audience` 가 `personal` 인 항목은 비공개(인증) 요청에서만 나갑니다.
 * `unit` 은 값의 단위이며 음수 허용 판정의 유일한 근거입니다(GAP2).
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

/** 값이 실리지 않은 이유(진단 전용, 고정 문자열). */
export const VALUE_REASON = Object.freeze({
  NOT_A_NUMBER: "NOT_A_NUMBER",
  NEGATIVE_NOT_MONEY_UNIT: "NEGATIVE_NOT_MONEY_UNIT",
  ADAPTER_VALUE_RANGE: "ADAPTER_VALUE_RANGE"
});

/** 집계 기간을 세우지 못한 이유(진단 전용, 고정 문자열). */
export const PERIOD_REASON = Object.freeze({
  NOT_REPORTED: "SOURCE_PERIOD_NOT_REPORTED",
  MULTIPLE_PERIODS: "MULTIPLE_SOURCE_PERIODS",
  INVALID: "SOURCE_PERIOD_INVALID"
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

/** 스냅샷 작성 형태. 계약 값 → 어댑터 값으로 내려가는 세 단계입니다. */
const FORM = Object.freeze({
  CONTRACT: Object.freeze({ key: "contract", period: "source", connection: "contract", value: "money" }),
  DELIVERY: Object.freeze({ key: "delivery", period: "marker", connection: "contract", value: "money" }),
  LEGACY: Object.freeze({ key: "legacy", period: "marker", connection: "adapter", value: "adapter" })
});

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

/* ---- 값 · 단위 ------------------------------------------------------- */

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
 * 값 + 단위로 전달 가능 여부를 판정합니다(GAP2).
 * 금액 단위(`MONEY_UNITS`)만 유한 음수를 실측값으로 받습니다. 그 밖의 단위는 음수를 받지 않습니다.
 * 지표 이름은 인자로도 받지 않으므로, 이름으로 금액을 추정할 방법이 없습니다.
 *
 * @returns {{kind: string, value: number|null, accepted: boolean, reason: string|null}}
 */
export function classifyAmount(raw, unit) {
  const classified = classifyValue(raw);
  if (classified.kind === "not_a_number") {
    return { ...classified, accepted: false, reason: VALUE_REASON.NOT_A_NUMBER };
  }
  if (classified.kind === "negative" && !isMoneyUnit(unit)) {
    return { ...classified, accepted: false, reason: VALUE_REASON.NEGATIVE_NOT_MONEY_UNIT };
  }
  return { ...classified, accepted: true, reason: null };
}

/* ---- 집계 기간 ------------------------------------------------------- */

function validPeriodLabel(value) {
  return typeof value === "string" &&
    value !== "" &&
    value !== UNKNOWN_PERIOD &&
    value.length <= 64 &&
    /^[A-Za-z0-9._:-]+$/.test(value);
}

/** 수익 리포트의 월별 집계 라벨. 브리지가 비공개 열람을 허용할 때만 읽습니다. */
function revenueMonthlyPeriods(bridge) {
  if (typeof bridge.buildingData !== "function") return null;
  try {
    const view = bridge.buildingData("revenue", { audience: "private" });
    const monthly = view?.payload?.revenue?.monthly;
    if (!Array.isArray(monthly)) return null;
    const periods = [];
    for (const item of monthly) {
      const label = typeof item?.period === "string" ? item.period.trim() : "";
      if (validPeriodLabel(label) && !periods.includes(label)) periods.push(label);
    }
    return periods;
  } catch {
    return null;
  }
}

/**
 * 원본 데이터가 밝힌 집계 대상 기간만 고릅니다(DATA-RC-FINAL GAP3).
 *
 * - 출처 행이 집계 기간을 함께 보고하면(`aggregationPeriod`/`period`) 그 라벨을 씁니다.
 * - 수익 `observed_balance` 는 그 값이 합산한 월별 라벨을 씁니다. 한 달이면 그 달,
 *   여러 달이면 단일 기간으로 표현할 수 없으므로 `null`(미확인)입니다.
 * - 그 밖의 요약값(건수·달성률·총계)은 원본이 집계 기간을 밝히지 않으므로 `null`.
 *
 * 관측 시각·조회 시각은 인자로 받지 않습니다. 날짜를 만들어 내지 않습니다.
 *
 * @returns {{period: string|null, reason: string|null}}
 */
export function sourceAggregationPeriod(source, entry, monthlyPeriods = null) {
  const reported = source?.aggregationPeriod ?? source?.period;
  if (reported !== undefined && reported !== null) {
    const label = typeof reported === "string" ? reported.trim() : "";
    if (validPeriodLabel(label)) return { period: label, reason: null };
    return { period: null, reason: PERIOD_REASON.INVALID };
  }

  if (entry?.sourceId === "revenue" && entry?.metric === "observed_balance") {
    if (!Array.isArray(monthlyPeriods)) {
      return { period: null, reason: PERIOD_REASON.NOT_REPORTED };
    }
    if (monthlyPeriods.length === 1) return { period: monthlyPeriods[0], reason: null };
    if (monthlyPeriods.length > 1) {
      return { period: null, reason: PERIOD_REASON.MULTIPLE_PERIODS };
    }
    return { period: null, reason: PERIOD_REASON.NOT_REPORTED };
  }

  return { period: null, reason: PERIOD_REASON.NOT_REPORTED };
}

/**
 * 스냅샷의 집계 기간 집계표. 어댑터 호환 표식 `"unknown"` 은 기간으로 세지 않습니다.
 * 확인된 기간이 하나도 없으면 `periods` 는 빈 배열입니다(집계 제외).
 */
export function periodCoverage(snapshot) {
  const metrics = Array.isArray(snapshot?.metrics) ? snapshot.metrics : [];
  const confirmed = metrics.filter(metric => validPeriodLabel(metric?.period));
  const periods = [...new Set(confirmed.map(metric => metric.period))].sort();
  return {
    total: metrics.length,
    confirmed: confirmed.length,
    unknown: metrics.length - confirmed.length,
    periods
  };
}

/* ---- 스냅샷 --------------------------------------------------------- */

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

function isFaithfulForm(form) {
  return form.period === "source" && form.connection === "contract" && form.value === "money";
}

/** 스냅샷 한 장을 만듭니다. 조회 시각은 한 번만 계산해 모든 필드가 같은 시점을 쓰게 합니다. */
function buildSnapshot(bridge, { form, audience, now }) {
  const bridgeStatus = bridge.dataStatus();
  if (bridgeStatus === "DISPOSED" || bridge.isDisposed?.() === true) {
    throw new Error(LINK_NOTE.BRIDGE_DISPOSED);
  }

  const checkedAt = new Date(now).toISOString();
  const contractStatus = contractStatusOf(bridge, bridgeStatus);
  const deliveredStatus = form.connection === "adapter"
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
  const needsRevenuePeriod = audience === "private" &&
    OFFICE_METRIC_MAP.some(entry => entry.sourceId === "revenue" && entry.metric === "observed_balance");
  const monthlyPeriods = needsRevenuePeriod ? revenueMonthlyPeriods(bridge) : null;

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

    // 집계 기간은 원본이 밝힌 집계 대상 기간에서만 옵니다(GAP3).
    const aggregation = sourceAggregationPeriod(source, entry, monthlyPeriods);
    let period = aggregation.period;
    if (period === null) {
      notes.push({
        sourceId: entry.sourceId,
        metric: entry.metric,
        code: LINK_NOTE.PERIOD_UNKNOWN,
        reason: aggregation.reason
      });
      if (form.period === "marker") period = UNKNOWN_PERIOD;
    }

    const amount = classifyAmount(raw, entry.unit);
    let value = amount.value;

    if (!amount.accepted) {
      // 단위 규칙상 실을 수 없는 값입니다. 0 으로 바꾸지 않고 값은 모름으로 두되,
      // 원래 값은 진단에 남겨 손실이 조용히 사라지지 않게 합니다(GAP2).
      value = null;
      notes.push({
        sourceId: entry.sourceId,
        metric: entry.metric,
        code: LINK_NOTE.VALUE_NOT_REPRESENTABLE,
        reason: amount.reason,
        observedKind: amount.kind,
        observedValue: amount.value
      });
    } else if (amount.kind === "negative" && form.value === "adapter") {
      // 구 어댑터(3db726a)는 어떤 음수도 받지 않습니다. 계약 형태는 그대로 보내고,
      // 호환 형태에서만 모름으로 두되 실제 값은 진단에 남깁니다.
      value = null;
      notes.push({
        sourceId: entry.sourceId,
        metric: entry.metric,
        code: LINK_NOTE.VALUE_NOT_REPRESENTABLE,
        reason: VALUE_REASON.ADAPTER_VALUE_RANGE,
        observedKind: amount.kind,
        observedValue: amount.value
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
      compatibility: isFaithfulForm(form) ? COMPATIBILITY.CONTRACT : COMPATIBILITY.ADAPTER,
      form: { period: form.period, connection: form.connection, value: form.value },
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
 * 기본값(`compatibility: 'adapter'`)은 구 어댑터(3db726a)에 그대로 넣을 수 있는 형태입니다.
 * 계약 값 그대로(오류 상태·음수·미확인 기간 `null`)가 필요하면 `compatibility: 'contract'`.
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
    form: compatibility === COMPATIBILITY.CONTRACT ? FORM.CONTRACT : FORM.LEGACY,
    audience: resolveAudience(options.audience),
    now
  });
}

/**
 * 어댑터 수용 범위 기준으로 스냅샷을 미리 점검합니다.
 * `profile` 기본값은 현 Office 어댑터(`8dc3ce1`)입니다. 구 사본은 `REFERENCE_ADAPTER_LIMITS`.
 */
export function officeAdapterBlockers(input, profile = ADAPTER_LIMITS) {
  const blockers = [];
  const connection = isObject(input?.connection) ? input.connection : {};
  const acceptsError = profile?.acceptsErrorStatus === true;
  const acceptsMoneyNegative = profile?.acceptsNegativeValue === "money";

  if (!OFFICE_CONNECTION_STATUSES.includes(connection.status) &&
    !(acceptsError && connection.status === "error")) {
    blockers.push({ code: "CONNECTION_STATUS_NOT_ACCEPTED", status: connection.status ?? null });
  }

  const metrics = Array.isArray(input?.metrics) ? input.metrics : [];
  for (const metric of metrics) {
    if (typeof metric?.period !== "string" || metric.period === "") {
      blockers.push({ code: "PERIOD_NOT_CONFIRMED", sourceId: metric?.sourceId ?? null, metric: metric?.metric ?? null });
    }
    if (typeof metric?.value === "number" && metric.value < 0) {
      const allowed = acceptsMoneyNegative && isMoneyUnit(metric.unit);
      if (!allowed) {
        blockers.push({ code: "NEGATIVE_VALUE_NOT_ACCEPTED", sourceId: metric.sourceId, metric: metric.metric });
      }
    }
  }

  return blockers;
}

/** 거부 코드가 그 형태의 차이 때문에 나온 것인지 판단합니다(불필요한 재시도 금지). */
function rejectionExplained(code, form, { statusIsError, hasMoneyNegative }) {
  if (code === "INVALID_CONNECTION_STATUS") {
    return form.connection === "contract" && statusIsError;
  }
  if (code === "INVALID_METRIC_VALUE") {
    return form.value === "money" && hasMoneyNegative;
  }
  return false;
}

/** 전달한 스냅샷이 계약 스냅샷보다 무엇을 잃었는지 진단에서 확인합니다. */
function downgradeReasonsFor(snapshot, form) {
  if (form && isFaithfulForm(form)) return [];
  const notes = snapshot.linkNotes ?? [];
  const reasons = [];
  if (notes.some(note => note.code === LINK_NOTE.PERIOD_UNKNOWN)) reasons.push("PERIOD_NOT_CONFIRMED");
  if (notes.some(note => note.code === LINK_NOTE.CONNECTION_STATUS_TRANSLATED)) reasons.push("CONNECTION_STATUS_NOT_ACCEPTED");
  if (notes.some(note =>
    note.code === LINK_NOTE.VALUE_NOT_REPRESENTABLE &&
    note.reason === VALUE_REASON.ADAPTER_VALUE_RANGE)) {
    reasons.push("NEGATIVE_VALUE_NOT_ACCEPTED");
  }
  return reasons;
}

/**
 * 스냅샷을 Office 어댑터에 적용합니다. 브리지·어댑터 상태 문제로는 예외를 던지지 않고
 * 고정 코드만 돌려줍니다(GAP4).
 *
 * `compatibility` 기본값 `auto`: 가장 충실한 계약 스냅샷부터 넣어 보고, 어댑터가 거부할 때만
 *  1) 기간 표식을 쓰는 형태 → 2) 구 어댑터 호환 형태 순으로 내려갑니다.
 *  현 어댑터(`8dc3ce1`)가 `error`·금액 음수를 받으므로 그 값들은 그대로 전달됩니다.
 *  거부된 적용은 어댑터의 마지막 정상 상태를 덮지 않습니다(어댑터 계약).
 *
 * @returns {{accepted: boolean, code: string|null, compatibility: string|null, form: object|null,
 *            downgraded: boolean, downgradeReasons: string[], attempts: number,
 *            stage: string|null, snapshot: object|null, result: object|null}}
 */
export function pushToOffice(adapter, bridge, options = {}) {
  const empty = {
    accepted: false,
    code: null,
    compatibility: null,
    form: null,
    downgraded: false,
    downgradeReasons: [],
    attempts: 0,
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
    contractSnapshot = buildSnapshot(bridge, { form: FORM.CONTRACT, audience, now });
  } catch (error) {
    return { ...empty, code: fixedCodeOf(error, SNAPSHOT_ERROR_CODES, LINK_NOTE.PUSH_FAILED), stage: "snapshot" };
  }

  // 어댑터는 어떤 세대든 기간이 문자열이어야 합니다. 미확인 기간이 있으면 계약 형태는
  // 반드시 식별자에서 거부되므로 시도하지 않습니다(어댑터 진단을 불필요하게 오염시키지 않음).
  const missingPeriod = contractSnapshot.metrics.some(metric => metric.period === null);
  const statusIsError = contractSnapshot.connection.status === "error";
  const hasMoneyNegative = contractSnapshot.metrics.some(metric =>
    typeof metric.value === "number" && metric.value < 0 && isMoneyUnit(metric.unit));

  const order = [];
  if (requested === COMPATIBILITY.CONTRACT) {
    order.push(FORM.CONTRACT);
  } else if (requested === COMPATIBILITY.ADAPTER) {
    order.push(FORM.LEGACY);
  } else if (!missingPeriod) {
    order.push(FORM.CONTRACT);
    // 기간만 문제가 아니고 상태/음수가 거부되면 한 번에 호환 형태로 내려갑니다.
    if (statusIsError || hasMoneyNegative) order.push(FORM.LEGACY);
  } else {
    order.push(FORM.DELIVERY);
    if (statusIsError || hasMoneyNegative) order.push(FORM.LEGACY);
  }

  let attempts = 0;
  let last = null;

  for (const form of order) {
    let snapshot;
    try {
      snapshot = form.key === "contract" && !missingPeriod
        ? contractSnapshot
        : buildSnapshot(bridge, { form, audience, now });
    } catch (error) {
      return {
        ...empty,
        attempts,
        compatibility: isFaithfulForm(form) ? COMPATIBILITY.CONTRACT : COMPATIBILITY.ADAPTER,
        form: { ...form },
        code: fixedCodeOf(error, SNAPSHOT_ERROR_CODES, LINK_NOTE.PUSH_FAILED),
        stage: "snapshot"
      };
    }

    attempts += 1;

    let result;
    try {
      result = adapter.applySnapshot(snapshot);
    } catch (error) {
      // 어댑터 dispose 같은 고정 코드만 전달하고, 원시 예외 메시지는 반환하지 않습니다(GAP4).
      return {
        ...empty,
        attempts,
        compatibility: isFaithfulForm(form) ? COMPATIBILITY.CONTRACT : COMPATIBILITY.ADAPTER,
        form: { ...form },
        downgraded: downgradeReasonsFor(snapshot, form).length > 0,
        downgradeReasons: downgradeReasonsFor(snapshot, form),
        code: fixedCodeOf(error, ADAPTER_THROW_CODES, LINK_NOTE.PUSH_FAILED),
        stage: "apply",
        snapshot
      };
    }

    if (!isObject(result)) {
      return {
        ...empty,
        attempts,
        compatibility: isFaithfulForm(form) ? COMPATIBILITY.CONTRACT : COMPATIBILITY.ADAPTER,
        form: { ...form },
        downgraded: downgradeReasonsFor(snapshot, form).length > 0,
        downgradeReasons: downgradeReasonsFor(snapshot, form),
        code: LINK_NOTE.ADAPTER_INVALID,
        stage: "apply",
        snapshot
      };
    }

    if (result.accepted === true) {
      const reasons = downgradeReasonsFor(snapshot, form);
      return {
        accepted: true,
        code: null,
        compatibility: isFaithfulForm(form) ? COMPATIBILITY.CONTRACT : COMPATIBILITY.ADAPTER,
        form: { ...form },
        downgraded: reasons.length > 0,
        downgradeReasons: reasons,
        attempts,
        stage: "apply",
        snapshot,
        result
      };
    }

    const code = normalizeAdapterCode(result.code, LINK_NOTE.ADAPTER_INVALID);
    last = {
      attempts,
      compatibility: isFaithfulForm(form) ? COMPATIBILITY.CONTRACT : COMPATIBILITY.ADAPTER,
      form: { ...form },
      downgraded: downgradeReasonsFor(snapshot, form).length > 0,
      downgradeReasons: downgradeReasonsFor(snapshot, form),
      code,
      stage: "apply",
      snapshot,
      result
    };

    if (!rejectionExplained(code, form, { statusIsError, hasMoneyNegative })) break;
  }

  return { ...empty, ...last };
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
      currentOfficeAccepts: [...CONTRACT_CONNECTION_STATUSES],
      gap: "the current Office adapter (8dc3ce1) accepts 'error'; the reference copy (3db726a) does not, so the legacy form still exists"
    },
    metricIdentity: "sourceId|sourceRecordId|metric|period (newest sourceObservedAt wins)",
    value: "null(unknown) | 0(measured zero) | finite number (negative = real loss, only for MONEY_UNITS)",
    moneyUnits: [...MONEY_UNITS],
    period: "the source's own aggregation period only; null when unconfirmed (never the observation date or the check time); the 'unknown' adapter marker is not a period",
    freshness: "computed by the Office adapter from sourceObservedAt (24h); during an error it is lowered to stale/unknown",
    adapterProfiles: {
      reference: { ...OFFICE_ADAPTER_PROFILES.reference },
      current: { ...OFFICE_ADAPTER_PROFILES.current }
    },
    adapterLimits: { ...ADAPTER_LIMITS },
    buildings: {
      contractIds: [...CONTRACT_BUILDING_IDS],
      sceneIds: [...SCENE_BUILDING_IDS],
      sceneToContract: { ...BUILDING_ID_MAP },
      noPerformanceLink: [...NO_PERFORMANCE_LINK],
      status: "confirmed",
      contractField: SHARED_CONTRACT.buildingMappingStatus
    },
    buildingMapping: SHARED_CONTRACT.buildingMappingStatus,
    metrics: OFFICE_METRIC_MAP.map(entry => ({ ...entry })),
    privateScope: "personal metrics are omitted unless audience='private' and the bridge authorizes",
    events: { "source.checked": "reserved (inactive)", adapterRegistersEvents: false },
    privateTransport: SHARED_CONTRACT.privateTransport,
    gaps: {
      GAP1: {
        title: "connection error is delivered as it is when the adapter accepts it",
        data: "fixed",
        evidence: "pushToOffice tries the faithful form first; the current adapter keeps connection.status='error' and lowers overall freshness to stale/unknown",
        bottleneck: "reference copy 3db726a rejects 'error' (DATA_ERROR.INVALID_CONNECTION_STATUS); the legacy form still exists for it"
      },
      GAP2: {
        title: "only money units may carry a negative value",
        data: "fixed",
        evidence: "classifyAmount(raw, unit) with MONEY_UNITS krw/원/usd; count/minute/score/unregistered negatives are not set as values and stay in the diagnostic",
        bottleneck: "reference copy 3db726a rejects every negative value (DATA_ERROR.INVALID_METRIC_VALUE)"
      },
      GAP3: {
        title: "the aggregation period is the source's own period, never the observation or fetch time",
        data: "fixed",
        evidence: "sourceAggregationPeriod() reads only a reported period (source row or the revenue monthly labels); otherwise null; the 'unknown' adapter marker is excluded from periodCoverage()",
        bottleneck: "the adapter requires a period string, so delivery carries the fixed 'unknown' marker for an unconfirmed period"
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
