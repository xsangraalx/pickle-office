/**
 * Pickle AI Village
 * OFFICE-03 | Approval Management Core
 * Version: 0.1.0
 * Dependencies: OFFICE-01
 *
 * Local prototype only.
 * No authentication or external action execution.
 */

import {
  STAFF_IDS,
  TASK_STATUS
} from "./tasks.mjs";

export const SCHEMA_VERSION = "0.1.0";

export const APPROVAL_STATUS = Object.freeze({
  PENDING: "pending",
  APPROVED: "approved",
  REVISION_REQUESTED: "revision_requested",
  REJECTED: "rejected",
  INVALIDATED: "invalidated"
});

export const APPROVAL_CATEGORY = Object.freeze({
  TASK_COMPLETION: "task_completion",
  PRODUCTION_DEPLOYMENT: "production_deployment",
  EXTERNAL_COMMUNICATION: "external_communication",
  DATA_DELETION: "data_deletion",
  SECURITY_CHANGE: "security_change",
  OTHER: "other"
});

const copy = value =>
  JSON.parse(JSON.stringify(value));

export function createApprovalStore({
  taskStore,
  applyApprovalDecision,
  authorizeDecision,
  clock = () => Date.now()
} = {}) {

  if (
    !taskStore ||
    typeof taskStore.get !== "function" ||
    typeof applyApprovalDecision !== "function"
  ) {
    throw new Error("TASK_STORE_REQUIRED");
  }

  if (typeof authorizeDecision !== "function") {
    throw new Error("AUTHORIZATION_ADAPTER_REQUIRED");
  }

  if (typeof clock !== "function") {
    throw new Error("INVALID_CLOCK");
  }

  const approvals = new Map();
  const listeners = new Set();
  const deciding = new Set();
  const applying = new Set();
  const fingerprints = new Map();

  const now = () => new Date(clock()).toISOString();

  function emit(type, approval) {
    const event = {
      type,
      approval: copy(approval),
      timestamp: now()
    };

    for (const listener of listeners) {
      try {
        listener(copy(event));
      } catch (error) {
        console.error("[OFFICE-03 listener]", error);
      }
    }
  }

  function invalidateIfChanged(approval) {
    if (approval.status !== "pending" || applying.has(approval.id)) return false;
    const task = taskStore.get(approval.taskId);
    if (task && JSON.stringify(task) === fingerprints.get(approval.id)) return false;
    const timestamp = now();
    Object.assign(approval, { status: "invalidated", updatedAt: timestamp,
      decidedAt: timestamp, decidedBy: "system", decisionNote: "TASK_CHANGED_AFTER_REQUEST" });
    approval.history.push({ status: "invalidated", timestamp, actorId: "system", note: approval.decisionNote });
    emit("approval.invalidated", approval);
    return true;
  }

  taskStore.subscribe(event => {
    for (const approval of approvals.values()) {
      if (approval.taskId === event.task.id) invalidateIfChanged(approval);
    }
  });

  function request(input = {}) {
    const task = taskStore.get(input.taskId);

    if (!task) {
      throw new Error("TASK_NOT_FOUND");
    }

    if (task.status !== TASK_STATUS.APPROVAL_PENDING) {
      throw new Error("TASK_NOT_AWAITING_APPROVAL");
    }

    if (!STAFF_IDS.includes(input.requestedBy)) {
      throw new Error("INVALID_REQUESTER");
    }

    if (task.assigneeId !== input.requestedBy) {
      throw new Error("REQUESTER_ASSIGNEE_MISMATCH");
    }

    if (!task.evidenceRefs.length) {
      throw new Error("TASK_EVIDENCE_REQUIRED");
    }

    const category = input.category ??
      APPROVAL_CATEGORY.TASK_COMPLETION;

    if (!Object.values(APPROVAL_CATEGORY)
      .includes(category)) {
      throw new Error("INVALID_APPROVAL_CATEGORY");
    }

    const additionalCost = input.additionalCost ?? 0;

    if (additionalCost !== 0) {
      throw new Error("ADDITIONAL_COST_PROHIBITED");
    }

    const duplicate = [...approvals.values()]
      .some(item =>
        item.taskId === task.id &&
        item.status === APPROVAL_STATUS.PENDING
      );

    if (duplicate) {
      throw new Error("PENDING_APPROVAL_EXISTS");
    }

    const timestamp = now();

    const approval = {
      schemaVersion: SCHEMA_VERSION,
      id: globalThis.crypto.randomUUID(),
      taskId: task.id,
      taskUpdatedAt: task.updatedAt,
      title: task.title,
      requestedBy: input.requestedBy,
      category,
      description: String(input.description ?? ""),
      evidenceRefs: [...task.evidenceRefs],
      additionalCost: 0,
      status: APPROVAL_STATUS.PENDING,
      createdAt: timestamp,
      updatedAt: timestamp,
      decidedAt: null,
      decidedBy: null,
      decisionNote: null,
      history: [{
        status: APPROVAL_STATUS.PENDING,
        timestamp
      }]
    };

    fingerprints.set(approval.id, JSON.stringify(task));
    approvals.set(approval.id, approval);
    emit("approval.requested", approval);

    return copy(approval);
  }

  function get(id) {
    const approval = approvals.get(id);
    return approval ? copy(approval) : null;
  }

  function list(filters = {}) {
    return [...approvals.values()]
      .filter(item =>
        (!filters.status ||
          item.status === filters.status) &&
        (!filters.taskId ||
          item.taskId === filters.taskId) &&
        (!filters.requestedBy ||
          item.requestedBy === filters.requestedBy)
      )
      .map(copy);
  }

  async function decide(id, input = {}, context) {
    const approval = approvals.get(id);

    if (!approval) {
      throw new Error("APPROVAL_NOT_FOUND");
    }

    if (approval.status === "invalidated") throw new Error("TASK_CHANGED_AFTER_REQUEST");
    if (approval.status !== APPROVAL_STATUS.PENDING) {
      throw new Error("APPROVAL_ALREADY_DECIDED");
    }

    if (deciding.has(id)) {
      throw new Error("APPROVAL_DECISION_IN_PROGRESS");
    }

    const status = input.status;

    if (![
      APPROVAL_STATUS.APPROVED,
      APPROVAL_STATUS.REVISION_REQUESTED,
      APPROVAL_STATUS.REJECTED
    ].includes(status)) {
      throw new Error("INVALID_APPROVAL_DECISION");
    }

    const note = String(input.note ?? "").trim();

    if (
      status !== APPROVAL_STATUS.APPROVED &&
      !note
    ) {
      throw new Error("DECISION_NOTE_REQUIRED");
    }

    deciding.add(id);

    try {
      const authorization = await authorizeDecision({
        approval: copy(approval),
        decision: { status, note },
        context
      });

      if (
        authorization?.allowed !== true ||
        authorization?.actorId !== "owner"
      ) {
        throw new Error("APPROVAL_NOT_AUTHORIZED");
      }

      if (approval.status !== "pending" || invalidateIfChanged(approval)) throw new Error("TASK_CHANGED_AFTER_REQUEST");
      const task = taskStore.get(approval.taskId);

      if (
        !task ||
        task.status !== TASK_STATUS.APPROVAL_PENDING
      ) {
        throw new Error("TASK_NOT_AWAITING_APPROVAL");
      }

      if (
        task.updatedAt !== approval.taskUpdatedAt ||
        JSON.stringify(task.evidenceRefs) !==
          JSON.stringify(approval.evidenceRefs)
      ) {
        throw new Error("TASK_CHANGED_AFTER_REQUEST");
      }

      const timestamp = now();

      applying.add(id);
      applyApprovalDecision(task.id, {
        approvalId: approval.id,
        status,
        note
      });

      approval.status = status;
      approval.updatedAt = timestamp;
      approval.decidedAt = timestamp;
      approval.decidedBy = authorization.actorId;
      approval.decisionNote = note;

      approval.history.push({
        status,
        timestamp,
        actorId: authorization.actorId,
        note
      });

      emit("approval.decided", approval);

      return copy(approval);

    } finally {
      applying.delete(id);
      deciding.delete(id);
    }
  }

  function summary() {
    const byStatus = {};

    for (const status of Object.values(APPROVAL_STATUS)) {
      byStatus[status] = 0;
    }

    for (const approval of approvals.values()) {
      byStatus[approval.status]++;
    }

    return {
      total: approvals.size,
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
    get,
    list,
    decide,
    summary,
    subscribe
  });
}
