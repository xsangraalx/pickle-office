/**
 * Pickle AI Village
 * OFFICE-01 | Task Management Core
 * Version: 0.1.0
 * Dependencies: goals (Shared Contract V1.0 goal IDs)
 */

import { normalizeGoalIds, isGoalRegistry } from "./goals.mjs";

export const SCHEMA_VERSION = "0.1.0";

export const STAFF_IDS = Object.freeze([
  "chatty",
  "porori",
  "kkomi",
  "gomdeng"
]);

export const TASK_STATUS = Object.freeze({
  PENDING: "pending",
  READY: "ready",
  IN_PROGRESS: "in_progress",
  BLOCKED: "blocked",
  REVIEW: "review",
  APPROVAL_PENDING: "approval_pending",
  COMPLETED: "completed",
  CANCELLED: "cancelled"
});

export const PRIORITY = Object.freeze({
  LOW: "low",
  NORMAL: "normal",
  HIGH: "high",
  URGENT: "urgent"
});

const TRANSITIONS = {
  pending: ["ready", "cancelled"],
  ready: ["in_progress", "blocked", "cancelled"],
  in_progress: ["blocked", "review", "cancelled"],
  blocked: ["ready", "in_progress", "cancelled"],
  review: ["in_progress", "approval_pending"],
  approval_pending: ["review", "in_progress"],
  completed: [],
  cancelled: []
};

export function normalizeProjectId(value) {
  if (value == null) return "ai-village";
  if (value !== "ai-village") throw new Error("INVALID_PROJECT_ID");
  return value;
}

const copy = value => JSON.parse(JSON.stringify(value));

// RC-01: 이벤트 시각은 주입된 단일 clock 을 따른다. 미주입 시 기존 동작(실시간)과 같다.
export function createTaskStore({ bindInternalMutations, goalRegistry = null, clock = () => Date.now() } = {}) {
  const tasks = new Map();
  const listeners = new Set();

  if (goalRegistry !== null && !isGoalRegistry(goalRegistry)) {
    throw new Error("INVALID_GOAL_REGISTRY");
  }

  if (typeof clock !== "function") {
    throw new Error("INVALID_CLOCK");
  }

  const now = () => new Date(clock()).toISOString();

  function emit(type, task) {
    const event = {
      type,
      task: copy(task),
      timestamp: now()
    };

    for (const listener of listeners) {
      try {
        listener(copy(event));
      } catch (error) {
        console.error("[OFFICE-01 listener]", error);
      }
    }
  }

  function create(input = {}) {
    const title = String(input.title ?? "").trim();

    if (!title) {
      throw new Error("TASK_TITLE_REQUIRED");
    }

    if (!STAFF_IDS.includes(input.assigneeId)) {
      throw new Error("INVALID_ASSIGNEE");
    }

    const priority = input.priority ?? PRIORITY.NORMAL;

    if (!Object.values(PRIORITY).includes(priority)) {
      throw new Error("INVALID_PRIORITY");
    }

    const dueDate = input.dueAt == null
      ? null
      : new Date(input.dueAt);

    if (dueDate && Number.isNaN(dueDate.getTime())) {
      throw new Error("INVALID_DUE_DATE");
    }

    const timestamp = now();

    const task = {
      schemaVersion: SCHEMA_VERSION,
      id: globalThis.crypto.randomUUID(),
      title,
      description: String(input.description ?? ""),
      assigneeId: input.assigneeId,
      projectId: normalizeProjectId(input.projectId),
      goalIds: normalizeGoalIds(
        input.goalIds,
        goalRegistry,
        { throwOnInvalid: true }
      ).goalIds,
      priority,
      status: TASK_STATUS.PENDING,
      dueAt: dueDate ? dueDate.toISOString() : null,
      createdAt: timestamp,
      updatedAt: timestamp,
      completedAt: null,
      approvalRequired: true,
      evidenceRefs: [],
      history: [{
        from: null,
        to: TASK_STATUS.PENDING,
        timestamp
      }]
    };

    tasks.set(task.id, task);
    emit("task.created", task);

    return copy(task);
  }

  function get(id) {
    const task = tasks.get(id);
    return task ? copy(task) : null;
  }

  function list(filters = {}) {
    return [...tasks.values()]
      .filter(task =>
        (!filters.assigneeId ||
          task.assigneeId === filters.assigneeId) &&
        (!filters.status ||
          task.status === filters.status) &&
        (!filters.projectId ||
          task.projectId === filters.projectId)
      )
      .map(copy);
  }

  function transition(id, nextStatus, note = "") {
    const task = tasks.get(id);

    if (!task) {
      throw new Error("TASK_NOT_FOUND");
    }

    if (!TRANSITIONS[task.status]?.includes(nextStatus)) {
      throw new Error("INVALID_STATUS_TRANSITION");
    }

    const previous = task.status;
    const timestamp = now();

    task.status = nextStatus;
    task.updatedAt = timestamp;

    task.history.push({
      from: previous,
      to: nextStatus,
      note: String(note),
      timestamp
    });

    emit("task.status_changed", task);

    return copy(task);
  }

  function addEvidence(id, reference) {
    const task = tasks.get(id);

    if (!task) {
      throw new Error("TASK_NOT_FOUND");
    }

    if (["completed", "cancelled"].includes(task.status)) {
      throw new Error("TASK_CLOSED");
    }

    const ref = String(reference ?? "").trim();

    if (!ref) {
      throw new Error("EVIDENCE_REQUIRED");
    }

    if (!task.evidenceRefs.includes(ref)) {
      task.evidenceRefs.push(ref);
      task.updatedAt = now();
      emit("task.evidence_added", task);
    }

    return copy(task);
  }

  function summary() {
    const result = {
      total: tasks.size,
      byStatus: {},
      byStaff: {},
      overdue: 0
    };

    for (const status of Object.values(TASK_STATUS)) {
      result.byStatus[status] = 0;
    }

    for (const staffId of STAFF_IDS) {
      result.byStaff[staffId] = 0;
    }

    for (const task of tasks.values()) {
      result.byStatus[task.status]++;
      result.byStaff[task.assigneeId]++;

      const closed = ["completed", "cancelled"]
        .includes(task.status);

      if (
        !closed &&
        task.dueAt &&
        Date.parse(task.dueAt) < clock()
      ) {
        result.overdue++;
      }
    }

    return result;
  }

  function subscribe(listener) {
    if (typeof listener !== "function") {
      throw new Error("INVALID_LISTENER");
    }

    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function applyApprovalDecision(id, decision = {}) {
    const task = tasks.get(id);

    if (!task) {
      throw new Error("TASK_NOT_FOUND");
    }

    if (task.status !== TASK_STATUS.APPROVAL_PENDING) {
      throw new Error("TASK_NOT_AWAITING_APPROVAL");
    }

    const approvalId = String(
      decision.approvalId ?? ""
    ).trim();

    if (!approvalId) {
      throw new Error("APPROVAL_ID_REQUIRED");
    }

    if (!["approved", "revision_requested", "rejected"]
      .includes(decision.status)) {
      throw new Error("INVALID_APPROVAL_DECISION");
    }

    const previous = task.status;
    const timestamp = now();

    const nextStatus = {
      approved: TASK_STATUS.COMPLETED,
      revision_requested: TASK_STATUS.IN_PROGRESS,
      rejected: TASK_STATUS.REVIEW
    }[decision.status];

    task.status = nextStatus;
    task.updatedAt = timestamp;

    task.completedAt =
      nextStatus === TASK_STATUS.COMPLETED
        ? timestamp
        : null;

    task.history.push({
      from: previous,
      to: nextStatus,
      approvalId,
      note: String(decision.note ?? ""),
      timestamp
    });

    emit("task.approval_applied", task);

    return copy(task);
  }

  function applyHandoff(id, input = {}) {
    const task = tasks.get(id);

    if (!task) {
      throw new Error("TASK_NOT_FOUND");
    }

    if (!["pending", "ready", "in_progress", "blocked"]
      .includes(task.status)) {
      throw new Error("TASK_NOT_TRANSFERABLE");
    }

    const handoffId = String(
      input.handoffId ?? ""
    ).trim();

    if (!handoffId) {
      throw new Error("HANDOFF_ID_REQUIRED");
    }

    if (task.assigneeId !== input.fromStaffId) {
      throw new Error("HANDOFF_ASSIGNEE_CHANGED");
    }

    if (!STAFF_IDS.includes(input.toStaffId)) {
      throw new Error("INVALID_ASSIGNEE");
    }

    if (input.fromStaffId === input.toStaffId) {
      throw new Error("SAME_ASSIGNEE");
    }

    const timestamp = now();
    const previousAssignee = task.assigneeId;

    task.assigneeId = input.toStaffId;
    task.updatedAt = timestamp;

    task.history.push({
      type: "handoff",
      handoffId,
      fromStaffId: previousAssignee,
      toStaffId: input.toStaffId,
      from: task.status,
      to: task.status,
      note: String(input.note ?? ""),
      timestamp
    });

    emit("task.handoff_applied", task);

    return copy(task);
  }

  if (bindInternalMutations !== undefined) {
    if (typeof bindInternalMutations !== "function") throw new Error("INVALID_MUTATION_BINDER");
    bindInternalMutations(Object.freeze({ applyApprovalDecision, applyHandoff }));
  }
  return Object.freeze({
    create,
    get,
    list,
    transition,
    addEvidence,
    summary,
    subscribe
  });
}
