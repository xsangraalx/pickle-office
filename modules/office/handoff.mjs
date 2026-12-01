
/**
 * Pickle AI Village
 * OFFICE-06 | Task Handoff Management
 * Version: 0.1.0
 * Dependencies: OFFICE-01
 *
 * Local in-memory prototype.
 * No automatic agent communication or execution.
 */

import { STAFF_IDS } from "./tasks.mjs";

export const SCHEMA_VERSION = "0.1.0";

export const HANDOFF_STATUS = Object.freeze({
  PENDING: "pending",
  ACCEPTED: "accepted",
  DECLINED: "declined",
  CANCELLED: "cancelled",
  INVALIDATED: "invalidated"
});

export const HANDOFF_REASON = Object.freeze({
  QUOTA_EXHAUSTED: "quota_exhausted",
  TECHNICAL_BLOCKER: "technical_blocker",
  WORKLOAD: "workload",
  SPECIALIZATION: "specialization",
  OWNER_REQUEST: "owner_request",
  OTHER: "other"
});

const TRANSFERABLE_STATUS = new Set([
  "pending",
  "ready",
  "in_progress",
  "blocked"
]);

const copy = value =>
  JSON.parse(JSON.stringify(value));

function requiredText(value, errorCode) {
  const text = String(value ?? "").trim();

  if (!text) {
    throw new Error(errorCode);
  }

  return text;
}

function textArray(value) {
  if (!Array.isArray(value)) return [];

  return [...new Set(
    value.map(item => String(item).trim())
      .filter(Boolean)
  )];
}

export function createHandoffStore({
  taskStore,
  authorizeAction,
  clock = () => Date.now()
} = {}) {

  if (
    !taskStore ||
    typeof taskStore.get !== "function" ||
    typeof taskStore.applyHandoff !== "function"
  ) {
    throw new Error("TASK_STORE_REQUIRED");
  }

  if (typeof authorizeAction !== "function") {
    throw new Error("AUTHORIZATION_ADAPTER_REQUIRED");
  }

  if (typeof clock !== "function") {
    throw new Error("INVALID_CLOCK");
  }

  const handoffs = new Map();
  const listeners = new Set();
  const lockedTasks = new Set();

  const now = () => new Date(clock()).toISOString();

  function emit(type, handoff) {
    const event = {
      type,
      handoff: copy(handoff),
      timestamp: now()
    };

    for (const listener of listeners) {
      try {
        listener(copy(event));
      } catch (error) {
        console.error("[OFFICE-06 listener]", error);
      }
    }
  }

  function get(id) {
    const item = handoffs.get(id);
    return item ? copy(item) : null;
  }

  function list(filters = {}) {
    return [...handoffs.values()]
      .filter(item =>
        (!filters.status ||
          item.status === filters.status) &&
        (!filters.taskId ||
          item.taskId === filters.taskId) &&
        (!filters.fromStaffId ||
          item.fromStaffId === filters.fromStaffId) &&
        (!filters.toStaffId ||
          item.toStaffId === filters.toStaffId)
      )
      .map(copy);
  }

  function hasPending(taskId) {
    return [...handoffs.values()].some(item =>
      item.taskId === taskId &&
      item.status === HANDOFF_STATUS.PENDING
    );
  }

  function fingerprint(task) {
    return JSON.stringify(task);
  }

  async function request(input = {}, context) {
    const task = taskStore.get(input.taskId);

    if (!task) {
      throw new Error("TASK_NOT_FOUND");
    }

    if (!TRANSFERABLE_STATUS.has(task.status)) {
      throw new Error("TASK_NOT_TRANSFERABLE");
    }

    if (!STAFF_IDS.includes(input.toStaffId)) {
      throw new Error("INVALID_RECIPIENT");
    }

    if (task.assigneeId === input.toStaffId) {
      throw new Error("SAME_ASSIGNEE");
    }

    if (!Object.values(HANDOFF_REASON)
      .includes(input.reason)) {
      throw new Error("INVALID_HANDOFF_REASON");
    }

    const evidenceRef = requiredText(
      input.evidenceRef,
      "HANDOFF_EVIDENCE_REQUIRED"
    );

    const progressSummary = requiredText(
      input.progressSummary,
      "PROGRESS_SUMMARY_REQUIRED"
    );

    const nextAction = requiredText(
      input.nextAction,
      "NEXT_ACTION_REQUIRED"
    );

    const payload = {
      taskId: task.id,
      fromStaffId: task.assigneeId,
      toStaffId: input.toStaffId,
      reason: input.reason,
      evidenceRef,
      progressSummary,
      nextAction,
      completedSteps: textArray(
        input.completedSteps
      ),
      remainingSteps: textArray(
        input.remainingSteps
      ),
      fileRefs: textArray(input.fileRefs),
      blockers: textArray(input.blockers),
      branch: input.branch == null
        ? null : String(input.branch),
      commit: input.commit == null
        ? null : String(input.commit)
    };

    if (lockedTasks.has(task.id)) {
      throw new Error("HANDOFF_ACTION_IN_PROGRESS");
    }

    if (hasPending(task.id)) {
      throw new Error("PENDING_HANDOFF_EXISTS");
    }

    lockedTasks.add(task.id);

    try {
      const auth = await authorizeAction({
        action: "request",
        handoff: copy(payload),
        context
      });

      if (
        auth?.allowed !== true ||
        ![task.assigneeId, "owner"]
          .includes(auth?.actorId)
      ) {
        throw new Error("HANDOFF_NOT_AUTHORIZED");
      }

      const latestTask = taskStore.get(task.id);

      if (
        !latestTask ||
        fingerprint(latestTask) !== fingerprint(task)
      ) {
        throw new Error("TASK_CHANGED_DURING_REQUEST");
      }

      const timestamp = now();

      const item = {
        schemaVersion: SCHEMA_VERSION,
        id: globalThis.crypto.randomUUID(),
        ...payload,
        taskSnapshot: copy(task),
        requestedBy: auth.actorId,
        status: HANDOFF_STATUS.PENDING,
        createdAt: timestamp,
        updatedAt: timestamp,
        decidedAt: null,
        decidedBy: null,
        decisionNote: null,
        history: [{
          status: HANDOFF_STATUS.PENDING,
          actorId: auth.actorId,
          timestamp
        }]
      };

      handoffs.set(item.id, item);

      emit("handoff.requested", item);

      return copy(item);

    } finally {
      lockedTasks.delete(task.id);
    }
  }

  async function decide(id, input = {}, context) {
    const item = handoffs.get(id);

    if (!item) {
      throw new Error("HANDOFF_NOT_FOUND");
    }

    if (item.status !== HANDOFF_STATUS.PENDING) {
      throw new Error("HANDOFF_ALREADY_CLOSED");
    }

    const decision = input.status;

    if (![
      HANDOFF_STATUS.ACCEPTED,
      HANDOFF_STATUS.DECLINED,
      HANDOFF_STATUS.CANCELLED
    ].includes(decision)) {
      throw new Error("INVALID_HANDOFF_DECISION");
    }

    const note = String(input.note ?? "").trim();

    if (
      decision !== HANDOFF_STATUS.ACCEPTED &&
      !note
    ) {
      throw new Error("DECISION_NOTE_REQUIRED");
    }

    if (lockedTasks.has(item.taskId)) {
      throw new Error("HANDOFF_ACTION_IN_PROGRESS");
    }

    lockedTasks.add(item.taskId);

    try {
      const auth = await authorizeAction({
        action: decision,
        handoff: copy(item),
        context
      });

      const allowedActors =
        decision === HANDOFF_STATUS.CANCELLED
          ? [item.fromStaffId, "owner"]
          : [item.toStaffId];

      if (
        auth?.allowed !== true ||
        !allowedActors.includes(auth?.actorId)
      ) {
        throw new Error("HANDOFF_NOT_AUTHORIZED");
      }

      const timestamp = now();

      function close(status, decisionNote) {
        item.status = status;
        item.updatedAt = timestamp;
        item.decidedAt = timestamp;
        item.decidedBy = auth.actorId;
        item.decisionNote = decisionNote;

        item.history.push({
          status,
          actorId: auth.actorId,
          note: decisionNote,
          timestamp
        });

        emit(`handoff.${status}`, item);

        return copy(item);
      }

      if (decision === HANDOFF_STATUS.ACCEPTED) {
        const task = taskStore.get(item.taskId);

        if (
          !task ||
          fingerprint(task) !==
            fingerprint(item.taskSnapshot)
        ) {
          return close(
            HANDOFF_STATUS.INVALIDATED,
            "TASK_CHANGED_AFTER_REQUEST"
          );
        }

        taskStore.applyHandoff(item.taskId, {
          handoffId: item.id,
          fromStaffId: item.fromStaffId,
          toStaffId: item.toStaffId,
          note
        });
      }

      return close(decision, note);

    } finally {
      lockedTasks.delete(item.taskId);
    }
  }

  function summary() {
    const byStatus = {};

    for (const status of Object.values(
      HANDOFF_STATUS
    )) {
      byStatus[status] = 0;
    }

    for (const item of handoffs.values()) {
      byStatus[item.status]++;
    }

    return {
      total: handoffs.size,
      byStatus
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
    request,
    decide,
    get,
    list,
    summary,
    subscribe
  });
}
