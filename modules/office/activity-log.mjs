import { normalizeProjectId } from "./tasks.mjs";
import { normalizeGoalIds, goalIdKind, classifyGoalIds, isGoalRegistry, isApprovedGoalRegistry } from "./goals.mjs";
import { CONTRACT_VERSION } from "../../contracts/shared-contract.mjs";

/**
 * Pickle AI Village
 * OFFICE-07 | Activity Log
 * Version: 0.1.0
 *
 * Append-only local activity records.
 * No persistence, external requests or automatic execution.
 */

import { STAFF_IDS } from "./tasks.mjs";

export const SCHEMA_VERSION = "0.1.0";
export const TIME_ZONE = "Asia/Seoul";

export const ACTIVITY_TYPE = Object.freeze({
  TASK_CREATED: "task.created",
  TASK_STATUS_CHANGED: "task.status_changed",
  TASK_EVIDENCE_ADDED: "task.evidence_added",
  TASK_APPROVAL_APPLIED: "task.approval_applied",
  TASK_HANDOFF_APPLIED: "task.handoff_applied",
  TASK_COMPLETED: "task.completed",

  STAFF_STATUS_REPORTED: "staff.status_reported",

  APPROVAL_REQUESTED: "approval.requested",
  APPROVAL_DECIDED: "approval.decided",
  APPROVAL_INVALIDATED: "approval.invalidated",

  NOTIFICATION_CREATED: "notification.created",
  NOTIFICATION_READ: "notification.read",
  NOTIFICATION_RESOLVED: "notification.resolved",

  HANDOFF_REQUESTED: "handoff.requested",
  HANDOFF_ACCEPTED: "handoff.accepted",
  HANDOFF_DECLINED: "handoff.declined",
  HANDOFF_CANCELLED: "handoff.cancelled",
  HANDOFF_INVALIDATED: "handoff.invalidated",

  BRIEFING_GENERATED: "briefing.generated",
  SOURCE_CHECKED: "source.checked",
  SYSTEM_ERROR: "system.error",
  SYSTEM_RECOVERED: "system.recovered"
});

export const ACTIVITY_SOURCE = Object.freeze([
  "office_01",
  "office_02",
  "office_03",
  "office_04",
  "office_05",
  "office_06",
  "data_integration",
  "system_monitor"
]);

export const EVIDENCE_TYPE = Object.freeze([
  "agent_report",
  "user_confirmed",
  "verified_connector",
  "module_event"
]);

const ALLOWED_TYPES = new Set(
  Object.values(ACTIVITY_TYPE)
);

const SOURCE_TYPES = Object.freeze({
  office_01: [
    "task.created",
    "task.status_changed",
    "task.evidence_added",
    "task.approval_applied",
    "task.handoff_applied",
    "task.completed"
  ],
  office_02: [
    "staff.status_reported"
  ],
  office_03: [
    "approval.requested",
    "approval.decided",
    "approval.invalidated"
  ],
  office_04: [
    "notification.created",
    "notification.read",
    "notification.resolved"
  ],
  office_05: [
    "briefing.generated"
  ],
  office_06: [
    "handoff.requested",
    "handoff.accepted",
    "handoff.declined",
    "handoff.cancelled",
    "handoff.invalidated"
  ],
  data_integration: [
    "source.checked"
  ],
  system_monitor: [
    "system.error",
    "system.recovered"
  ]
});

const copy = value =>
  JSON.parse(JSON.stringify(value));

const text = value =>
  String(value ?? "").trim();

function required(value, errorCode) {
  const result = text(value);

  if (!result) {
    throw new Error(errorCode);
  }

  return result;
}

function optional(value) {
  return text(value) || null;
}

/** 레거시 M04-01 → M04, 계약 M27-01-01 → M27-01 로 집계한다. */
export function parentGoalId(goal) {
  const value = String(goal ?? "").trim();

  if (goalIdKind(value) === "contract") {
    return value.split("-").slice(0, 2).join("-");
  }

  return value.slice(0, 3);
}

function normalizeGoals(value, goalRegistry = null) {
  // SC-01: 계약 형식(M27-01-01)·레거시(M04)를 함께 다룬다.
  // 잘못된 ID는 조용히 버리지 않고 명시적으로 거부한다.
  return normalizeGoalIds(
    value,
    goalRegistry,
    { throwOnInvalid: true }
  ).goalIds;
}

function parseTimestamp(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/
      .test(value)
  ) {
    throw new Error("INVALID_TIMESTAMP");
  }

  const timestamp = Date.parse(value);

  if (!Number.isFinite(timestamp)) {
    throw new Error("INVALID_TIMESTAMP");
  }

  return new Date(timestamp).toISOString();
}

function koreanDate(value) {
  const parts = new Intl.DateTimeFormat(
    "en-CA",
    {
      timeZone: TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }
  ).formatToParts(new Date(value));

  const get = type =>
    parts.find(item => item.type === type).value;

  return `${get("year")}-${get("month")}-${get("day")}`;
}

function periodRange(period, referenceTime) {
  const date = koreanDate(referenceTime);

  const start = new Date(
    `${date}T00:00:00+09:00`
  );

  const dayMs = 86400000;

  if (period === "daily") {
    return {
      from: start.toISOString(),
      to: new Date(
        start.getTime() + dayMs
      ).toISOString()
    };
  }

  if (period === "weekly") {
    const local = new Date(
      start.getTime() + 9 * 3600000
    );

    const weekday = local.getUTCDay();
    const offset = (weekday + 6) % 7;

    const monday = start.getTime() -
      offset * dayMs;

    return {
      from: new Date(monday).toISOString(),
      to: new Date(
        monday + 7 * dayMs
      ).toISOString()
    };
  }

  if (period === "monthly") {
    const [year, month] =
      date.split("-").map(Number);

    return {
      from: new Date(
        Date.UTC(year, month - 1, 1) -
          9 * 3600000
      ).toISOString(),

      to: new Date(
        Date.UTC(year, month, 1) -
          9 * 3600000
      ).toISOString()
    };
  }

  throw new Error("INVALID_PERIOD");
}

export function createActivityLog({
  clock = () => Date.now(),
  goalRegistry = null
} = {}) {

  if (typeof clock !== "function") {
    throw new Error("INVALID_CLOCK");
  }

  if (goalRegistry !== null && !isGoalRegistry(goalRegistry)) {
    throw new Error("INVALID_GOAL_REGISTRY");
  }

  const activities = new Map();
  const eventIndex = new Map();
  const listeners = new Set();

  function now() {
    const value = clock();

    if (!Number.isFinite(value)) {
      throw new Error("INVALID_CLOCK_VALUE");
    }

    return new Date(value).toISOString();
  }

  function emit(activity) {
    const event = {
      type: "activity.recorded",
      activity: copy(activity),
      timestamp: activity.recordedAt
    };

    for (const listener of listeners) {
      try {
        listener(copy(event));
      } catch (error) {
        console.error(
          "[OFFICE-07 listener]",
          error
        );
      }
    }
  }

  function record(input = {}) {
    if (!ALLOWED_TYPES.has(input.type)) {
      throw new Error("INVALID_ACTIVITY_TYPE");
    }

    if (!ACTIVITY_SOURCE.includes(input.source)) {
      throw new Error("INVALID_ACTIVITY_SOURCE");
    }

    if (!SOURCE_TYPES[input.source]
      .includes(input.type)) {
      throw new Error("SOURCE_TYPE_MISMATCH");
    }

    if (!EVIDENCE_TYPE.includes(
      input.evidenceType
    )) {
      throw new Error("INVALID_EVIDENCE_TYPE");
    }

    const sourceEventId = required(
      input.sourceEventId,
      "SOURCE_EVENT_ID_REQUIRED"
    );

    const evidenceRef = required(
      input.evidenceRef,
      "ACTIVITY_EVIDENCE_REQUIRED"
    );

    const staffId = optional(input.staffId);

    if (
      staffId !== null &&
      !STAFF_IDS.includes(staffId)
    ) {
      throw new Error("INVALID_STAFF_ID");
    }

    const actorId = optional(input.actorId);

    if (
      actorId !== null &&
      ![...STAFF_IDS, "owner", "system"]
        .includes(actorId)
    ) {
      throw new Error("INVALID_ACTOR_ID");
    }

    const occurredAt = parseTimestamp(
      input.occurredAt
    );

    const recordedAt = now();

    if (
      Date.parse(occurredAt) >
      Date.parse(recordedAt)
    ) {
      throw new Error("FUTURE_ACTIVITY");
    }

    const taskId = optional(input.taskId);

    if (
      input.type.startsWith("task.") &&
      !taskId
    ) {
      throw new Error("ACTIVITY_TASK_ID_REQUIRED");
    }

    if (
      input.type === "task.completed" &&
      !staffId
    ) {
      throw new Error("COMPLETION_STAFF_REQUIRED");
    }

    // Only allowlisted fields are retained.
    const payload = {
      sourceEventId,
      source: input.source,
      type: input.type,
      actorId,
      staffId,
      taskId,
      projectId: input.projectId == null ? null : normalizeProjectId(input.projectId),
      approvalId: optional(input.approvalId),
      notificationId: optional(
        input.notificationId
      ),
      handoffId: optional(input.handoffId),
      goalIds: normalizeGoals(input.goalIds, goalRegistry),
      evidenceType: input.evidenceType,
      evidenceRef,
      occurredAt
    };

    const key = JSON.stringify([
      payload.source,
      payload.sourceEventId
    ]);

    const fingerprint = JSON.stringify(payload);

    const existing = eventIndex.get(key);

    if (existing) {
      if (
        existing.fingerprint !== fingerprint
      ) {
        throw new Error("EVENT_ID_CONFLICT");
      }

      return copy(
        activities.get(existing.id)
      );
    }

    const activity = {
      schemaVersion: SCHEMA_VERSION,
      id: globalThis.crypto.randomUUID(),
      ...payload,
      recordedAt
    };

    activities.set(activity.id, activity);

    eventIndex.set(key, {
      id: activity.id,
      fingerprint
    });

    emit(activity);

    return copy(activity);
  }

  function get(id) {
    const item = activities.get(id);
    return item ? copy(item) : null;
  }

  function list(filters = {}) {
    const from = filters.from == null
      ? -Infinity
      : Date.parse(
          parseTimestamp(filters.from)
        );

    const to = filters.to == null
      ? Infinity
      : Date.parse(
          parseTimestamp(filters.to)
        );

    if (from >= to) {
      throw new Error("INVALID_DATE_RANGE");
    }

    return [...activities.values()]
      .filter(item =>
        (!filters.type ||
          item.type === filters.type) &&
        (!filters.source ||
          item.source === filters.source) &&
        (!filters.staffId ||
          item.staffId === filters.staffId) &&
        (!filters.actorId ||
          item.actorId === filters.actorId) &&
        (!filters.taskId ||
          item.taskId === filters.taskId) &&
        (!filters.projectId ||
          item.projectId === filters.projectId) &&
        (!filters.goalId ||
          item.goalIds.includes(
            filters.goalId
          )) &&
        Date.parse(item.occurredAt) >= from &&
        Date.parse(item.occurredAt) < to
      )
      .sort((a, b) =>
        Date.parse(b.occurredAt) -
          Date.parse(a.occurredAt) ||
        a.id.localeCompare(b.id)
      )
      .map(copy);
  }

  function summary({
    period = "daily",
    referenceTime = clock()
  } = {}) {

    if (!Number.isFinite(referenceTime)) {
      throw new Error("INVALID_CLOCK_VALUE");
    }

    const range = periodRange(
      period,
      referenceTime
    );

    const records = list(range);

    const byType = {};
    const byEvidenceType = {};
    const byStaff = {};
    const byGoal = {};

    for (const type of ALLOWED_TYPES) {
      byType[type] = 0;
    }

    for (const type of EVIDENCE_TYPE) {
      byEvidenceType[type] = 0;
    }

    for (const staffId of STAFF_IDS) {
      byStaff[staffId] = {
        relatedActivities: 0,
        completedTasks: 0,
        revenueContribution: null,
        timeSavedMinutes: null,
        errorRate: null
      };
    }

    for (let i = 1; i <= 8; i++) {
      byGoal[`M0${i}`] = {
        relatedActivities: 0,
        completedTasks: 0,
        goalAchievementRate: null
      };
    }

    let unattributedActivities = 0;

    for (const item of records) {
      byType[item.type]++;
      byEvidenceType[item.evidenceType]++;

      if (item.staffId) {
        byStaff[item.staffId]
          .relatedActivities++;
      } else {
        unattributedActivities++;
      }

      const parentGoals = new Set(
        item.goalIds.map(goal =>
          parentGoalId(goal)
        )
      );

      for (const goal of parentGoals) {
        if (!byGoal[goal]) {
          byGoal[goal] = {
            relatedActivities: 0,
            completedTasks: 0,
            goalAchievementRate: null
          };
        }

        byGoal[goal].relatedActivities++;
      }
    }

    // Deduplicate completion globally, not just
    // within the selected reporting period.
    const completionIndex = new Map();

    const allCompletions = [
      ...activities.values()
    ]
      .filter(item =>
        item.type === "task.completed"
      )
      .sort((a, b) =>
        Date.parse(a.occurredAt) -
          Date.parse(b.occurredAt) ||
        a.sourceEventId.localeCompare(
          b.sourceEventId
        )
      );

    for (const item of allCompletions) {
      if (!completionIndex.has(item.taskId)) {
        completionIndex.set(
          item.taskId,
          item
        );
      }
    }

    const from = Date.parse(range.from);
    const to = Date.parse(range.to);

    const completedTasks = [
      ...completionIndex.values()
    ].filter(item => {
      const timestamp = Date.parse(
        item.occurredAt
      );

      return timestamp >= from &&
        timestamp < to;
    });

    for (const item of completedTasks) {
      byStaff[item.staffId].completedTasks++;

      const parentGoals = new Set(
        item.goalIds.map(goal =>
          parentGoalId(goal)
        )
      );

      for (const goal of parentGoals) {
        if (!byGoal[goal]) {
          byGoal[goal] = {
            relatedActivities: 0,
            completedTasks: 0,
            goalAchievementRate: null
          };
        }

        byGoal[goal].completedTasks++;
      }
    }

    return copy({
      schemaVersion: SCHEMA_VERSION,
      period,
      timeZone: TIME_ZONE,
      generatedAt: now(),
      range,
      dataCoverage: "local_recorded_events",
      totalActivities: records.length,
      unattributedActivities,
      uniqueCompletedTasks:
        completedTasks.length,
      duplicateCompletionEvents:
        byType["task.completed"] -
        completedTasks.length,
      byType,
      byEvidenceType,
      byStaff,
      byGoal,

      // These require separate verified sources.
      performanceMetrics: {
        status: "not_connected",
        revenueContribution: null,
        timeSavedMinutes: null,
        errorRate: null,
        goalAchievementRate: null
      },

      // SC-02-A: 달성률 계산은 꼬미(KPI 모듈) 담당이다. 여기서는 어떤 목표가
      // 집계에 쓸 수 있는지(검증됨)만 표시하고, 계산 결과는 만들지 않는다.
      kpi: kpiState(records)
    });
  }

  function kpiState(records) {
    const eligible = new Set();
    const excluded = new Set();
    const legacy = new Set();

    for (const item of records) {
      if (!item.goalIds?.length) continue;

      const classified = classifyGoalIds(item.goalIds, goalRegistry);

      for (const id of classified.verified) eligible.add(id);
      for (const id of classified.unverified) excluded.add(id);
      for (const id of classified.invalid) excluded.add(id);
      for (const id of classified.legacy) legacy.add(id);
    }

    return {
      source: "data_integration:not_connected",
      registry: isApprovedGoalRegistry(goalRegistry)
        ? "connected"
        : (isGoalRegistry(goalRegistry) ? "unapproved" : "not_connected"),
      registryVersion: isGoalRegistry(goalRegistry)
        ? goalRegistry.version : null,
      eligibleGoalIds: [...eligible].sort(),
      excludedUnverifiedGoalIds: [...excluded].sort(),
      legacyGoalIds: [...legacy].sort(),
      achievementRate: null
    };
  }

  function subscribe(listener) {
    if (typeof listener !== "function") {
      throw new Error("INVALID_LISTENER");
    }

    listeners.add(listener);

    return () => listeners.delete(listener);
  }

  // No update, delete or clear methods.
  return Object.freeze({
    record,
    get,
    list,
    summary,
    subscribe,

    // SC-01/SC-02-A: 공통 계약 연결 상태(비공개 레지스트리는 버전만 노출).
    contractState() {
      return {
        contractVersion: CONTRACT_VERSION,
        goalRegistry: isApprovedGoalRegistry(goalRegistry)
          ? "connected"
          : (isGoalRegistry(goalRegistry) ? "unapproved" : "not_connected"),
        goalRegistryVersion: isGoalRegistry(goalRegistry)
          ? goalRegistry.version : null,
        goalRegistryApprovalRef: isGoalRegistry(goalRegistry)
          ? goalRegistry.approvalRef ?? null : null
      };
    },

    // SC-02-A: 목표 ID를 검증/미검증/레거시로 분류한다(목록 자체는 노출하지 않음).
    classifyGoals(value) {
      return classifyGoalIds(value, goalRegistry);
    }
  });
}
