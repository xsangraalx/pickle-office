/**
 * Pickle AI Village
 * DATA-01 | Data Source Registry
 * Version: 0.1.0
 * Dependencies: None
 *
 * Metadata only.
 * No credentials, private URLs or business records.
 */

export const SCHEMA_VERSION = "0.1.0";

export const SOURCE_STATUS = Object.freeze({
  UNKNOWN: "unknown",
  AVAILABLE: "available",
  STALE: "stale",
  ERROR: "error",
  DISABLED: "disabled"
});

export const SOURCE_TYPE = Object.freeze({
  GOOGLE_SHEETS: "google_sheets",
  GITHUB_PAGES: "github_pages",
  INTERNAL: "internal"
});

const DEFAULT_SOURCES = [
  {
    id: "blog_automation",
    name: "블로그 자동화",
    type: SOURCE_TYPE.GOOGLE_SHEETS,
    buildingId: "automation",
    goalIds: ["M03"]
  },
  {
    id: "crm_dashboard",
    name: "CRM 대시보드",
    type: SOURCE_TYPE.GOOGLE_SHEETS,
    buildingId: "revenue",
    goalIds: ["M01", "M03"]
  },
  {
    id: "revenue_overview",
    name: "전체 수익현황",
    type: SOURCE_TYPE.GOOGLE_SHEETS,
    buildingId: "revenue",
    goalIds: ["M01", "M03"]
  },
  {
    id: "mandalart_2027",
    name: "2027 만다라트",
    type: SOURCE_TYPE.GOOGLE_SHEETS,
    buildingId: "hq",
    goalIds: [
      "M01", "M02", "M03", "M04",
      "M05", "M06", "M07", "M08"
    ]
  },
  {
    id: "kpi_management",
    name: "KPI 관리",
    type: SOURCE_TYPE.GOOGLE_SHEETS,
    buildingId: "hq",
    goalIds: []
  },
  {
    id: "learning_hub",
    name: "AI Learning Hub",
    type: SOURCE_TYPE.GITHUB_PAGES,
    buildingId: "learning",
    goalIds: ["M04"]
  }
];

const copy = value =>
  JSON.parse(JSON.stringify(value));

export function createDataRegistry() {
  const sources = new Map();
  const listeners = new Set();

  function emit(type, source) {
    const event = {
      type,
      source: copy(source),
      timestamp: new Date().toISOString()
    };

    for (const listener of listeners) {
      try {
        listener(copy(event));
      } catch (error) {
        console.error("[DATA-01 listener]", error);
      }
    }
  }

  function register(input = {}) {
    const id = String(input.id ?? "").trim();
    const name = String(input.name ?? "").trim();

    if (!/^[a-z][a-z0-9_]*$/.test(id)) {
      throw new Error("INVALID_SOURCE_ID");
    }

    if (!name) {
      throw new Error("SOURCE_NAME_REQUIRED");
    }

    if (sources.has(id)) {
      throw new Error("DUPLICATE_SOURCE_ID");
    }

    if (!Object.values(SOURCE_TYPE).includes(input.type)) {
      throw new Error("INVALID_SOURCE_TYPE");
    }

    const source = {
      schemaVersion: SCHEMA_VERSION,
      id,
      name,
      type: input.type,
      buildingId: String(input.buildingId ?? ""),
      goalIds: Array.isArray(input.goalIds)
        ? [...new Set(input.goalIds.map(String))]
        : [],
      accessMode: "read_only",
      status: SOURCE_STATUS.UNKNOWN,
      lastCheckedAt: null,
      lastSuccessAt: null,
      errorCode: null
    };

    sources.set(id, source);
    emit("source.registered", source);
    return copy(source);
  }

  function get(id) {
    const source = sources.get(id);
    return source ? copy(source) : null;
  }

  function list(filters = {}) {
    return [...sources.values()]
      .filter(source =>
        (!filters.type || source.type === filters.type) &&
        (!filters.status || source.status === filters.status) &&
        (!filters.buildingId || source.buildingId === filters.buildingId)
      )
      .map(copy);
  }

  function recordCheck(id, result = {}) {
    const source = sources.get(id);

    if (!source) {
      throw new Error("SOURCE_NOT_FOUND");
    }

    if (!Object.values(SOURCE_STATUS)
      .includes(result.status)) {
      throw new Error("INVALID_SOURCE_STATUS");
    }

    const timestamp = new Date().toISOString();
    source.status = result.status;
    source.lastCheckedAt = timestamp;

    if (result.status === SOURCE_STATUS.AVAILABLE) {
      source.lastSuccessAt = timestamp;
      source.errorCode = null;
    } else if (result.status === SOURCE_STATUS.ERROR) {
      const allowedCodes = [
        "ACCESS_DENIED",
        "NETWORK_ERROR",
        "INVALID_RESPONSE",
        "RATE_LIMITED",
        "UNKNOWN_ERROR"
      ];
      source.errorCode = allowedCodes
        .includes(result.errorCode)
        ? result.errorCode
        : "UNKNOWN_ERROR";
    } else {
      source.errorCode = null;
    }

    emit("source.checked", source);
    return copy(source);
  }

  function summary() {
    const byStatus = {};
    for (const status of Object.values(SOURCE_STATUS)) {
      byStatus[status] = 0;
    }
    for (const source of sources.values()) {
      byStatus[source.status]++;
    }
    return { total: sources.size, byStatus };
  }

  function subscribe(listener) {
    if (typeof listener !== "function") {
      throw new Error("INVALID_LISTENER");
    }
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  for (const source of DEFAULT_SOURCES) {
    register(source);
  }

  return Object.freeze({
    register,
    get,
    list,
    recordCheck,
    summary,
    subscribe
  });
}
