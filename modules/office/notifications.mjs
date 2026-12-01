/**
 * Pickle AI Village
 * OFFICE-04 | Notification Management
 * Version: 0.1.0
 * Dependencies: None
 *
 * Local in-memory prototype.
 * No external notification delivery.
 */

export const SCHEMA_VERSION = "0.1.0";

export const NOTIFICATION_TYPE = Object.freeze({
  SECURITY_RISK: "security_risk",
  SYSTEM_ERROR: "system_error",
  APPROVAL_REQUEST: "approval_request",
  TASK_BLOCKED: "task_blocked",
  TASK_OVERDUE: "task_overdue",
  DATA_ERROR: "data_error",
  QUOTA_EXHAUSTED: "quota_exhausted",
  TASK_COMPLETED: "task_completed",
  IMPROVEMENT: "improvement",
  GENERAL: "general"
});

export const NOTIFICATION_PRIORITY = Object.freeze({
  URGENT: "urgent",
  HIGH: "high",
  NORMAL: "normal",
  LOW: "low"
});

const DEFAULT_PRIORITY = Object.freeze({
  security_risk: "urgent",
  system_error: "urgent",
  approval_request: "high",
  task_blocked: "high",
  task_overdue: "high",
  data_error: "high",
  quota_exhausted: "normal",
  task_completed: "normal",
  improvement: "normal",
  general: "low"
});

const PRIORITY_ORDER = Object.freeze({
  urgent: 0,
  high: 1,
  normal: 2,
  low: 3
});

const copy = value =>
  JSON.parse(JSON.stringify(value));

export function createNotificationStore({
  clock = () => Date.now()
} = {}) {

  if (typeof clock !== "function") {
    throw new Error("INVALID_CLOCK");
  }

  const notifications = new Map();
  const listeners = new Set();

  const now = () => new Date(clock()).toISOString();

  function emit(type, notification) {
    const event = {
      type,
      notification: copy(notification),
      timestamp: now()
    };

    for (const listener of listeners) {
      try {
        listener(copy(event));
      } catch (error) {
        console.error("[OFFICE-04 listener]", error);
      }
    }
  }

  function create(input = {}) {
    if (!Object.values(NOTIFICATION_TYPE)
      .includes(input.type)) {
      throw new Error("INVALID_NOTIFICATION_TYPE");
    }

    const title = String(input.title ?? "").trim();

    if (!title) {
      throw new Error("NOTIFICATION_TITLE_REQUIRED");
    }

    const source = String(input.source ?? "").trim();

    if (!source) {
      throw new Error("NOTIFICATION_SOURCE_REQUIRED");
    }

    const evidenceRef = String(
      input.evidenceRef ?? ""
    ).trim();

    if (!evidenceRef) {
      throw new Error("NOTIFICATION_EVIDENCE_REQUIRED");
    }

    const dedupeKey = String(
      input.dedupeKey ?? ""
    ).trim();

    if (!dedupeKey) {
      throw new Error("DEDUPE_KEY_REQUIRED");
    }

    const priority = input.priority ??
      DEFAULT_PRIORITY[input.type];

    if (!Object.values(NOTIFICATION_PRIORITY)
      .includes(priority)) {
      throw new Error("INVALID_NOTIFICATION_PRIORITY");
    }

    // Critical notifications cannot be downgraded.
    if (
      PRIORITY_ORDER[priority] >
      PRIORITY_ORDER[DEFAULT_PRIORITY[input.type]]
    ) {
      throw new Error("PRIORITY_DOWNGRADE_PROHIBITED");
    }

    const existing = [...notifications.values()]
      .find(item =>
        item.source === source &&
        item.type === input.type &&
        item.dedupeKey === dedupeKey &&
        item.resolvedAt === null
      );

    // Duplicate events do not create new alerts.
    if (existing) {
      return copy(existing);
    }

    const timestamp = now();

    const notification = {
      schemaVersion: SCHEMA_VERSION,
      id: globalThis.crypto.randomUUID(),
      type: input.type,
      priority,
      title,
      message: String(input.message ?? ""),
      source,
      evidenceRef,
      dedupeKey,
      taskId: input.taskId == null
        ? null : String(input.taskId),
      approvalId: input.approvalId == null
        ? null : String(input.approvalId),
      staffId: input.staffId == null
        ? null : String(input.staffId),
      buildingId: input.buildingId == null
        ? null : String(input.buildingId),
      createdAt: timestamp,
      updatedAt: timestamp,
      readAt: null,
      resolvedAt: null,
      resolutionNote: null
    };

    notifications.set(
      notification.id,
      notification
    );

    emit("notification.created", notification);

    return copy(notification);
  }

  function get(id) {
    const item = notifications.get(id);
    return item ? copy(item) : null;
  }

  function list(filters = {}) {
    return [...notifications.values()]
      .filter(item =>
        (!filters.type ||
          item.type === filters.type) &&
        (!filters.priority ||
          item.priority === filters.priority) &&
        (!filters.source ||
          item.source === filters.source) &&
        (!filters.staffId ||
          item.staffId === filters.staffId) &&
        (!filters.unreadOnly ||
          item.readAt === null) &&
        (!filters.unresolvedOnly ||
          item.resolvedAt === null)
      )
      .sort((a, b) =>
        PRIORITY_ORDER[a.priority] -
          PRIORITY_ORDER[b.priority] ||
        Date.parse(b.createdAt) -
          Date.parse(a.createdAt)
      )
      .map(copy);
  }

  function markRead(id) {
    const item = notifications.get(id);

    if (!item) {
      throw new Error("NOTIFICATION_NOT_FOUND");
    }

    if (item.readAt !== null) {
      return copy(item);
    }

    const timestamp = now();

    item.readAt = timestamp;
    item.updatedAt = timestamp;

    emit("notification.read", item);

    return copy(item);
  }

  function markAllRead() {
    let count = 0;

    for (const item of notifications.values()) {
      if (item.readAt === null) {
        markRead(item.id);
        count++;
      }
    }

    return count;
  }

  function resolve(id, note = "") {
    const item = notifications.get(id);

    if (!item) {
      throw new Error("NOTIFICATION_NOT_FOUND");
    }

    if (item.resolvedAt !== null) {
      return copy(item);
    }

    const resolutionNote = String(note).trim();

    if (!resolutionNote) {
      throw new Error("RESOLUTION_NOTE_REQUIRED");
    }

    const timestamp = now();

    item.resolvedAt = timestamp;
    item.resolutionNote = resolutionNote;
    item.updatedAt = timestamp;

    emit("notification.resolved", item);

    return copy(item);
  }

  function summary() {
    const byPriority = {};
    const unresolvedByPriority = {};

    for (const priority of Object.values(
      NOTIFICATION_PRIORITY
    )) {
      byPriority[priority] = 0;
      unresolvedByPriority[priority] = 0;
    }

    let unread = 0;
    let unresolved = 0;

    for (const item of notifications.values()) {
      byPriority[item.priority]++;

      if (item.readAt === null) {
        unread++;
      }

      if (item.resolvedAt === null) {
        unresolved++;
        unresolvedByPriority[item.priority]++;
      }
    }

    return {
      total: notifications.size,
      unread,
      unresolved,
      byPriority,
      unresolvedByPriority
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
    create,
    get,
    list,
    markRead,
    markAllRead,
    resolve,
    summary,
    subscribe
  });
}
