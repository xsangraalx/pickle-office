/**
 * Pickle AI Village
 * OFFICE-02 | Staff Status Core
 * Version: 0.1.0
 * Dependencies: OFFICE-01
 *
 * Report-based status management.
 * Does not detect real agent activity automatically.
 */

import { STAFF_IDS } from "./tasks.mjs";

export const SCHEMA_VERSION = "0.1.0";

export const STAFF_STATUS = Object.freeze({
  UNKNOWN: "unknown",
  WORKING: "working",
  REVIEWING: "reviewing",
  MEETING: "meeting",
  WAITING_APPROVAL: "waiting_approval",
  IDLE: "idle",
  BLOCKED: "blocked",
  RESTING: "resting",
  QUOTA_EXHAUSTED: "quota_exhausted",
  OFFLINE: "offline"
});

export const STATUS_SOURCE = Object.freeze({
  AGENT_REPORT: "agent_report",
  USER_CONFIRMED: "user_confirmed",
  VERIFIED_CONNECTOR: "verified_connector"
});

export const STATUS_LABELS = Object.freeze({
  unknown: "상태 미확인",
  working: "업무 중",
  reviewing: "검토 중",
  meeting: "협업 중",
  waiting_approval: "승인 대기",
  idle: "업무 대기",
  blocked: "업무 중단",
  resting: "휴식 중",
  quota_exhausted: "사용량 소진",
  offline: "오프라인"
});

export const ANIMATION_HINTS = Object.freeze({
  unknown: "neutral",
  working: "desk_work",
  reviewing: "reading",
  meeting: "meeting",
  waiting_approval: "waiting",
  idle: "idle_activity",
  blocked: "blocked",
  resting: "rest",
  quota_exhausted: "return_home",
  offline: "offline"
});

const DEFAULT_STAFF = Object.freeze([
  {
    id: "chatty",
    name: "채티",
    department: "strategy"
  },
  {
    id: "porori",
    name: "포로리 피클",
    department: "3d_development"
  },
  {
    id: "kkomi",
    name: "꼬미 피클",
    department: "data_integration"
  },
  {
    id: "gomdeng",
    name: "곰뎅 피클",
    department: "office_system"
  }
]);

const copy = value =>
  JSON.parse(JSON.stringify(value));

export function createStaffStatusStore({
  staleAfterMs = 30 * 60 * 1000,
  clock = () => Date.now()
} = {}) {

  if (
    !Number.isFinite(staleAfterMs) ||
    staleAfterMs <= 0
  ) {
    throw new Error("INVALID_STALE_THRESHOLD");
  }

  if (typeof clock !== "function") {
    throw new Error("INVALID_CLOCK");
  }

  const staff = new Map();
  const listeners = new Set();

  function timestamp() {
    return new Date(clock()).toISOString();
  }

  function snapshot(record) {
    const result = copy(record);

    const stale = record.lastReportedAt !== null &&
      clock() - Date.parse(record.lastReportedAt)
        >= staleAfterMs;

    result.isStale = stale;

    result.effectiveStatus = stale
      ? STAFF_STATUS.UNKNOWN
      : record.reportedStatus;

    result.statusLabel =
      STATUS_LABELS[result.effectiveStatus];

    result.animationHint =
      ANIMATION_HINTS[result.effectiveStatus];

    return result;
  }

  function emit(type, record) {
    const event = {
      type,
      staff: snapshot(record),
      timestamp: timestamp()
    };

    for (const listener of listeners) {
      try {
        listener(copy(event));
      } catch (error) {
        console.error("[OFFICE-02 listener]", error);
      }
    }
  }

  for (const item of DEFAULT_STAFF) {
    if (!STAFF_IDS.includes(item.id)) {
      throw new Error("STAFF_SCHEMA_MISMATCH");
    }

    staff.set(item.id, {
      schemaVersion: SCHEMA_VERSION,
      id: item.id,
      name: item.name,
      department: item.department,
      reportedStatus: STAFF_STATUS.UNKNOWN,
      currentTaskId: null,
      reportedBuildingId: null,
      source: null,
      evidenceRef: null,
      lastReportedAt: null
    });
  }

  function get(id) {
    const record = staff.get(id);
    return record ? snapshot(record) : null;
  }

  function list() {
    return [...staff.values()].map(snapshot);
  }

  function reportStatus(id, input = {}) {
    const record = staff.get(id);

    if (!record) {
      throw new Error("STAFF_NOT_FOUND");
    }

    if (!Object.values(STAFF_STATUS)
      .includes(input.status)) {
      throw new Error("INVALID_STAFF_STATUS");
    }

    if (!Object.values(STATUS_SOURCE)
      .includes(input.source)) {
      throw new Error("INVALID_STATUS_SOURCE");
    }

    const evidenceRef = String(
      input.evidenceRef ?? ""
    ).trim();

    if (!evidenceRef) {
      throw new Error("STATUS_EVIDENCE_REQUIRED");
    }

    const receivedAt = clock();

    const reportedAt = input.reportedAt == null
      ? receivedAt
      : Date.parse(input.reportedAt);

    if (!Number.isFinite(reportedAt)) {
      throw new Error("INVALID_REPORT_TIMESTAMP");
    }

    if (reportedAt > receivedAt) {
      throw new Error("FUTURE_STATUS_REPORT");
    }

    if (
      record.lastReportedAt &&
      reportedAt <= Date.parse(record.lastReportedAt)
    ) {
      throw new Error("OUTDATED_STATUS_REPORT");
    }

    const taskId = input.currentTaskId == null
      ? null
      : String(input.currentTaskId).trim();

    const buildingId = input.buildingId == null
      ? null
      : String(input.buildingId).trim();

    record.reportedStatus = input.status;
    record.currentTaskId = taskId || null;
    record.reportedBuildingId = buildingId || null;
    record.source = input.source;
    record.evidenceRef = evidenceRef;
    record.lastReportedAt =
      new Date(reportedAt).toISOString();

    emit("staff.status_reported", record);

    return snapshot(record);
  }

  function summary() {
    const byStatus = {};

    for (const status of Object.values(STAFF_STATUS)) {
      byStatus[status] = 0;
    }

    let staleCount = 0;

    for (const record of staff.values()) {
      const item = snapshot(record);

      byStatus[item.effectiveStatus]++;

      if (item.isStale) {
        staleCount++;
      }
    }

    return {
      total: staff.size,
      byStatus,
      staleCount
    };
  }

  function subscribe(listener) {
    if (typeof listener !== "function") {
      throw new Error("INVALID_LISTENER");
    }

    listeners.add(listener);

    return () => listeners.delete(listener);
  }

  return Object.freeze({
    get,
    list,
    reportStatus,
    summary,
    subscribe
  });
}
