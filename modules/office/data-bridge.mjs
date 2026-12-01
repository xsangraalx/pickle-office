/**
 * Pickle AI Village
 * OFFICE-INTEGRATION | Data Bridge adapter (minimal)
 * Version: 1.0.0
 *
 * Data(pickle-ops/office-data, 꼬미 담당) → Office 연결용 최소 어댑터.
 * - 네트워크·저장·DOM 없음. 넘겨받은 스냅샷만 검증한다.
 * - 공통 계약 V1.0(contracts/shared-contract.mjs)을 재사용한다.
 * - 개인정보·원문 payload 는 보관하지 않고, 진단에는 고정 코드만 남긴다.
 *
 * 계약 경계(contracts/README.md):
 *  - connection(연결)과 freshness(최신성)는 별개다.
 *  - null 은 "모름", 0 은 "실측 0" 이다. 서로 바꾸지 않는다.
 *  - GAP2(unit 기준): 금액 단위(MONEY_UNITS) 지표의 음수(취소·차감·손실 등)는 실측값이므로
 *    0 으로 자르거나 거부하지 않는다. 건수·시간·달성률·미등록 단위의 음수는 거부한다.
 *    지표 이름(metric)은 금액 여부 판정에 쓰지 않는다 — 이름으로 부호 규칙을 추정하지 않는다.
 *  - GAP1: 생산자가 보고한 연결 장애(error)는 보존해 뷰·브리핑에 그대로 드러낸다. 정상 상태로 덮지 않는다.
 *    장애 보고가 지표를 싣지 않으면 마지막 정상 지표를 유지하되, 그 지표의 관측 시각·최신성은
 *    그대로 보존하고 장애 중에는 최신 확정값(fresh)으로 표시하지 않는다.
 *  - 세금·순이익 추정치는 만들지 않는다.
 *  - 지표 증거는 sourceId/sourceRecordId/metric/period 로 중복 제거한다.
 *  - 비공개 데이터·목표 레지스트리는 공개 저장소에 올리지 않는다(public 뷰에서 제외).
 *  - 서버 인증·전송은 pending 이며, 콜백만으로 운영 인증이 되지 않는다.
 *  - data_integration/source.checked 는 어댑터 계약 테스트 통과 전까지 예약(비활성) 상태다.
 */

import {
  CONTRACT_VERSION,
  freshness as contractFreshness
} from "../../contracts/shared-contract.mjs";

export const DATA_BRIDGE_VERSION = "1.0.0";

export const DATA_STATUS = Object.freeze({
  NOT_CONNECTED: "not_connected",
  CONNECTED: "connected",
  PARTIAL: "partial",
  ERROR: "error"
});

export const DATA_FRESHNESS = Object.freeze({
  UNKNOWN: "unknown",
  FRESH: "fresh",
  STALE: "stale"
});

export const DATA_SCOPE = Object.freeze({
  BUSINESS: "business",
  PERSONAL: "personal"
});

const SCOPES = Object.freeze([
  DATA_SCOPE.BUSINESS,
  DATA_SCOPE.PERSONAL
]);

// GAP2: 음수를 허용하는 금액 단위의 명시적 허용 목록. 이름(metric)으로 금액 여부를 추정하지 않는다.
// 목록에 없는 단위(건수·시간·달성률·unknown 등)는 음수를 받지 않는다.
export const MONEY_UNITS = Object.freeze(["krw", "원", "usd"]);

function normalizeUnit(unit) {
  return typeof unit === "string" ? unit.trim().toLowerCase() : "";
}

function isMoneyUnit(unit) {
  return MONEY_UNITS.includes(normalizeUnit(unit));
}

// 고정 코드만 남긴다. 원문 값·payload 는 진단에 넣지 않는다.
export const DATA_ERROR = Object.freeze({
  SNAPSHOT_REQUIRED: "DATA_SNAPSHOT_REQUIRED",
  INTERFACE_VERSION_MISMATCH: "INTERFACE_VERSION_MISMATCH",
  INVALID_CONNECTION_STATUS: "INVALID_CONNECTION_STATUS",
  INVALID_CHECKED_AT: "INVALID_CHECKED_AT",
  INVALID_METRIC_SCOPE: "INVALID_METRIC_SCOPE",
  INVALID_METRIC_IDENTITY: "INVALID_METRIC_IDENTITY",
  INVALID_METRIC_VALUE: "INVALID_METRIC_VALUE",
  INVALID_METRIC_TIMESTAMP: "INVALID_METRIC_TIMESTAMP",
  ESTIMATE_REQUIRES_EVIDENCE: "ESTIMATE_REQUIRES_EVIDENCE",
  METRIC_LIMIT_EXCEEDED: "METRIC_LIMIT_EXCEEDED",
  ADAPTER_DISPOSED: "DATA_ADAPTER_DISPOSED"
});

const ACCEPTED_STATUSES = Object.freeze([
  DATA_STATUS.NOT_CONNECTED,
  DATA_STATUS.CONNECTED,
  DATA_STATUS.PARTIAL,
  // GAP1: 생산자가 보고한 장애(error)는 경고로 남긴다. 정상 상태로 덮거나 거부하지 않는다.
  DATA_STATUS.ERROR
]);

const IDENTITY_PATTERN = /^[A-Za-z0-9._:-]{1,64}$/;
const ESTIMATE_METRIC_PATTERN = /(^|[._:-])(net|tax)[._:-]?/i;
const DEFAULT_FRESHNESS_LIMIT_MS = 24 * 60 * 60 * 1000;
const DEFAULT_METRIC_LIMIT = 500;
const MAX_DIAGNOSTIC_CODES = 32;

const copy = value => JSON.parse(JSON.stringify(value));

const text = value => String(value ?? "").trim();

const isoOrNull = value => {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
};

function identityOk(value) {
  return typeof value === "string" && IDENTITY_PATTERN.test(value);
}

export function createDataBridgeAdapter({
  clock = () => Date.now(),
  freshnessLimitMs = DEFAULT_FRESHNESS_LIMIT_MS,
  metricLimit = DEFAULT_METRIC_LIMIT,
  staleMetricLimit = 200
} = {}) {

  if (typeof clock !== "function") throw new Error("INVALID_CLOCK");
  if (!Number.isSafeInteger(freshnessLimitMs) || freshnessLimitMs <= 0) {
    throw new Error("INVALID_FRESHNESS_LIMIT");
  }
  if (!Number.isSafeInteger(metricLimit) || metricLimit <= 0) {
    throw new Error("INVALID_METRIC_LIMIT");
  }
  if (!Number.isSafeInteger(staleMetricLimit) || staleMetricLimit <= 0) {
    throw new Error("INVALID_STALE_METRIC_LIMIT");
  }

  // 마지막으로 "적용된" 스냅샷만 보관한다. 실패한 입력은 이전 정상 상태를 덮지 않는다.
  let applied = null;
  let status = DATA_STATUS.NOT_CONNECTED;
  let checkedAt = null;
  let appliedAt = null;
  let appliedCount = 0;
  let rejectedCount = 0;
  let duplicateCount = 0;
  let disposed = false;

  const codes = [];
  const notes = new Set();

  function recordCode(code) {
    codes.push(code);
    if (codes.length > MAX_DIAGNOSTIC_CODES) codes.shift();
  }

  function nowIso() {
    const value = clock();
    if (!Number.isFinite(value)) throw new Error("INVALID_CLOCK_VALUE");
    return new Date(value).toISOString();
  }

  function fail(code) {
    rejectedCount += 1;
    recordCode(code);
    // 연결 상태는 "마지막 정상 스냅샷" 기준을 유지하고, 실패 사실은 진단에만 남긴다.
    const result = Object.freeze({
      accepted: false,
      code,
      status,
      checkedAt,
      appliedAt,
      rejectedCount
    });
    return copy(result);
  }

  function metricFreshness(metric) {
    return contractFreshness(metric.sourceObservedAt, clock(), freshnessLimitMs);
  }

  function validateMetric(raw, index) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { error: DATA_ERROR.INVALID_METRIC_IDENTITY, index };
    }

    if (!SCOPES.includes(raw.scope)) {
      return { error: DATA_ERROR.INVALID_METRIC_SCOPE, index };
    }

    if (
      !identityOk(raw.sourceId) ||
      !identityOk(raw.sourceRecordId) ||
      !identityOk(raw.metric) ||
      !identityOk(raw.period)
    ) {
      return { error: DATA_ERROR.INVALID_METRIC_IDENTITY, index };
    }

    // null = 모름. 숫자 0 = 실측 0. 문자열·NaN 은 거부한다.
    const value = raw.value;

    if (value !== null && !(typeof value === "number" && Number.isFinite(value))) {
      return { error: DATA_ERROR.INVALID_METRIC_VALUE, index };
    }

    // GAP2: 음수는 금액 단위(MONEY_UNITS)에서만 실측값(취소·차감·손실)으로 받는다.
    // 건수·시간·달성률·미등록 단위의 음수는 거부하고, 0/양수와 null 처리는 그대로 둔다.
    if (typeof value === "number" && value < 0 && !isMoneyUnit(raw.unit)) {
      return { error: DATA_ERROR.INVALID_METRIC_VALUE, index };
    }

    const sourceObservedAt = isoOrNull(raw.sourceObservedAt);

    if (raw.sourceObservedAt != null && sourceObservedAt === null) {
      return { error: DATA_ERROR.INVALID_METRIC_TIMESTAMP, index };
    }

    const collectedAt = isoOrNull(raw.collectedAt);

    if (raw.collectedAt != null && collectedAt === null) {
      return { error: DATA_ERROR.INVALID_METRIC_TIMESTAMP, index };
    }

    // 세금·순이익류는 증거 없이 만들지 않는다.
    if (ESTIMATE_METRIC_PATTERN.test(raw.metric)) {
      const evidenceRef = text(raw.evidenceRef);
      if (!evidenceRef || value === null || sourceObservedAt === null) {
        return { error: DATA_ERROR.ESTIMATE_REQUIRES_EVIDENCE, index };
      }
    }

    return {
      metric: {
        scope: raw.scope,
        sourceId: raw.sourceId,
        sourceRecordId: raw.sourceRecordId,
        metric: raw.metric,
        period: raw.period,
        value,
        unit: text(raw.unit) || null,
        sourceObservedAt,
        collectedAt,
        evidenceRef: text(raw.evidenceRef) || null
      }
    };
  }

  function dedupe(metrics) {
    const byKey = new Map();
    let duplicates = 0;

    for (const metric of metrics) {
      const key = [metric.sourceId, metric.sourceRecordId, metric.metric, metric.period].join("|");
      const existing = byKey.get(key);

      if (!existing) {
        byKey.set(key, metric);
        continue;
      }

      duplicates += 1;

      // 더 최근 관측값이 이긴다. 같으면 먼저 온 값을 유지한다.
      const existingAt = existing.sourceObservedAt === null ? -Infinity : Date.parse(existing.sourceObservedAt);
      const candidateAt = metric.sourceObservedAt === null ? -Infinity : Date.parse(metric.sourceObservedAt);

      if (candidateAt > existingAt) byKey.set(key, metric);
    }

    return { metrics: [...byKey.values()], duplicates };
  }

  function applySnapshot(input) {
    if (disposed) throw new Error(DATA_ERROR.ADAPTER_DISPOSED);

    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return fail(DATA_ERROR.SNAPSHOT_REQUIRED);
    }

    const interfaceVersion = text(input.interfaceVersion || input.schemaVersion);
    if (!/^1\./.test(interfaceVersion)) {
      return fail(DATA_ERROR.INTERFACE_VERSION_MISMATCH);
    }

    const connection = input.connection ?? {};
    if (!ACCEPTED_STATUSES.includes(connection.status)) {
      return fail(DATA_ERROR.INVALID_CONNECTION_STATUS);
    }

    const nextCheckedAt = isoOrNull(connection.checkedAt);
    if (connection.checkedAt != null && nextCheckedAt === null) {
      return fail(DATA_ERROR.INVALID_CHECKED_AT);
    }

    const rawMetrics = input.metrics ?? [];

    if (!Array.isArray(rawMetrics)) {
      return fail(DATA_ERROR.INVALID_METRIC_IDENTITY);
    }

    if (rawMetrics.length > metricLimit) {
      return fail(DATA_ERROR.METRIC_LIMIT_EXCEEDED);
    }

    const validated = [];

    for (let index = 0; index < rawMetrics.length; index += 1) {
      const result = validateMetric(rawMetrics[index], index);
      if (result.error) return fail(result.error);
      validated.push(result.metric);
    }

    const merged = dedupe(validated);

    // 원자적으로 교체한다.
    // GAP1: 장애(error) 보고에 지표가 없으면 마지막 정상 지표를 지우지 않고 그대로 보존한다.
    const keepLastMetrics =
      connection.status === DATA_STATUS.ERROR &&
      merged.metrics.length === 0 &&
      applied !== null;

    if (!keepLastMetrics) applied = merged.metrics;

    status = connection.status;
    checkedAt = nextCheckedAt;
    appliedAt = nowIso();
    appliedCount += 1;
    duplicateCount += merged.duplicates;

    if (status === DATA_STATUS.ERROR) {
      notes.add("CONNECTION_ERROR");
    } else {
      notes.delete("CONNECTION_ERROR");
    }

    if (connection.status === DATA_STATUS.CONNECTED && merged.metrics.length === 0) {
      notes.add("CONNECTED_WITHOUT_METRICS");
    } else {
      notes.delete("CONNECTED_WITHOUT_METRICS");
    }

    return copy({
      accepted: true,
      code: null,
      status,
      checkedAt,
      appliedAt,
      metricCount: applied.length,
      duplicateCount: merged.duplicates,
      rejectedCount
    });
  }

  function disconnect(reason = "producer_disconnected") {
    if (disposed) throw new Error(DATA_ERROR.ADAPTER_DISPOSED);

    applied = [];
    status = DATA_STATUS.NOT_CONNECTED;
    checkedAt = null;
    appliedAt = nowIso();
    notes.clear();

    if (reason !== "producer_disconnected") {
      recordCode("DISCONNECTED");
    }

    return copy({ accepted: true, code: null, status, checkedAt, appliedAt });
  }

  function listMetrics({ scope = null, includeStale = true } = {}) {
    const source = applied ?? [];

    return source
      .filter(metric => (scope === null ? true : metric.scope === scope))
      .map(metric => ({ ...copy(metric), freshness: metricFreshness(metric) }))
      .filter(metric => (includeStale ? true : metric.freshness !== DATA_FRESHNESS.STALE));
  }

  function overallFreshness(metrics) {
    if (status === DATA_STATUS.NOT_CONNECTED || metrics.length === 0) {
      return DATA_FRESHNESS.UNKNOWN;
    }

    const states = metrics.map(metricFreshness);

    if (states.some(state => state === DATA_FRESHNESS.STALE)) return DATA_FRESHNESS.STALE;
    // GAP1: 장애 중에는 유지한 마지막 정상 지표를 최신 확정값으로 표시하지 않는다.
    // 지표별 관측 시각·최신성은 그대로 두고, 전체 최신성만 "미확인"으로 낮춘다.
    if (status === DATA_STATUS.ERROR) return DATA_FRESHNESS.UNKNOWN;
    if (states.every(state => state === DATA_FRESHNESS.FRESH)) return DATA_FRESHNESS.FRESH;

    return DATA_FRESHNESS.UNKNOWN;
  }

  /**
   * 화면(3D/대시보드)에 넘기는 읽기 전용 뷰.
   * includePrivate=false 이면 personal 스코프 지표는 절대 나가지 않는다.
   */
  function getViewModel({ includePrivate = false, metricPreviewLimit = 0 } = {}) {
    const business = listMetrics({ scope: DATA_SCOPE.BUSINESS });
    const personal = includePrivate ? listMetrics({ scope: DATA_SCOPE.PERSONAL }) : [];
    const visible = includePrivate ? [...business, ...personal] : business;

    const previewLimit = Number.isSafeInteger(metricPreviewLimit) && metricPreviewLimit > 0
      ? Math.min(metricPreviewLimit, staleMetricLimit)
      : 0;

    return copy({
      adapterVersion: DATA_BRIDGE_VERSION,
      contractVersion: CONTRACT_VERSION,
      status,
      checkedAt,
      appliedAt,
      freshness: overallFreshness(visible),
      counts: {
        business: business.length,
        personal: includePrivate ? personal.length : null,
        total: visible.length,
        duplicates: duplicateCount,
        rejected: rejectedCount
      },
      metrics: previewLimit > 0 ? visible.slice(0, previewLimit) : [],
      flags: {
        transport: "pending",
        productionAuthorization: false,
        persistentStorage: false,
        privateIncluded: includePrivate
      },
      notes: [...notes]
    });
  }

  function getDiagnostics() {
    return copy({
      disposed,
      status,
      checkedAt,
      appliedAt,
      appliedCount,
      rejectedCount,
      duplicateCount,
      metricCount: applied === null ? 0 : applied.length,
      notes: [...notes],
      codes: [...codes]
    });
  }

  // 계약상 Data 어댑터의 dispose 는 종결(terminal)이다. 재사용하지 않는다.
  function dispose() {
    disposed = true;
    applied = [];
    status = DATA_STATUS.NOT_CONNECTED;
    checkedAt = null;
    appliedAt = null;
  }

  return Object.freeze({
    applySnapshot,
    disconnect,
    listMetrics,
    getViewModel,
    getDiagnostics,
    dispose,
    get status() { return status; }
  });
}
