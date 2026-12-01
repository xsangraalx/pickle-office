
/**
 * Pickle AI Village
 * OFFICE-08 | Village Office Bridge
 * Version: 0.1.0
 *
 * Local event integration and read-only snapshots.
 * No DOM, Three.js, external requests or persistence.
 */

import { STAFF_IDS } from "./tasks.mjs";
import { normalizeGoalIds, classifyGoalIds, isGoalRegistry, isApprovedGoalRegistry } from "./goals.mjs";
import {
  CONTRACT_VERSION,
  catalog,
  validateEvent,
  approvalResolved,
  quotaResolved
} from "../../contracts/shared-contract.mjs";

export const SCHEMA_VERSION = "0.1.0";

// SC-07: 이벤트 카탈로그는 공통 계약 기준본을 단일 출처로 쓴다.
const CONTRACT_CATALOG = catalog();

const EVENT_TYPES = Object.freeze(
  CONTRACT_CATALOG.direct.reduce((map, { source, type }) => {
    map[source] = map[source] ?? [];
    map[source].push(type);
    return map;
  }, {})
);

// 진단에는 원문 payload를 남기지 않고 고정 형식의 타입 문자열만 기록한다.
const safeEventType = value =>
  typeof value === "string" &&
  /^[a-z][a-z0-9_]{0,31}\.[a-z][a-z0-9_]{0,31}$/.test(value)
    ? value
    : "unknown.type";

export const ANIMATION_MAP = Object.freeze({
  working: "desk_work",
  reviewing: "reading",
  meeting: "meeting",
  waiting_approval: "waiting",
  idle: "idle_activity",
  blocked: "blocked",
  resting: "rest",
  quota_exhausted: "return_home",
  offline: "offline",
  unknown: "neutral"
});

const copy = value =>
  JSON.parse(JSON.stringify(value));

const text = value =>
  String(value ?? "").trim();

const optional = value =>
  text(value) || null;

const SOURCE_CONFIG = Object.freeze([
  {
    key: "taskStore",
    source: "office_01",
    entity: "task"
  },
  {
    key: "staffStore",
    source: "office_02",
    entity: "staff"
  },
  {
    key: "approvalStore",
    source: "office_03",
    entity: "approval"
  },
  {
    key: "notificationStore",
    source: "office_04",
    entity: "notification"
  },
  {
    key: "handoffStore",
    source: "office_06",
    entity: "handoff"
  }
]);

function validStaff(value) {
  return STAFF_IDS.includes(value)
    ? value
    : null;
}

function validActor(value) {
  return [...STAFF_IDS, "owner", "system"]
    .includes(value)
      ? value
      : null;
}

function safeGoals(value) {
  // SC-01: 레거시·계약 형식 목표 ID를 보존한다. 자동 삭제·변환 금지.
  return normalizeGoalIds(value).goalIds;
}

/**
 * SC-02-A: 목표 ID를 검증/미검증으로 나눠 내보낸다.
 * goalIds에는 검증된 계약 목표와 레거시 목표가, unverifiedGoalIds에는
 * 레지스트리로 확인되지 않은 계약 형식 목표가 들어간다. 어느 쪽도 삭제하지 않는다.
 */
function splitGoals(value, registry) {
  const classified = classifyGoalIds(
    value,
    isGoalRegistry(registry) ? registry : null
  );

  return {
    goalIds: [...classified.verified, ...classified.legacy].sort(),
    unverifiedGoalIds: [...classified.unverified, ...classified.invalid].sort()
  };
}

function normalizeTimestamp(value) {
  const parsed = Date.parse(value);

  if (!Number.isFinite(parsed)) {
    throw new Error("INVALID_EVENT_TIMESTAMP");
  }

  return new Date(parsed).toISOString();
}

function requireMethods(
  service,
  methods,
  errorCode
) {
  if (
    !service ||
    methods.some(method =>
      typeof service[method] !== "function"
    )
  ) {
    throw new Error(errorCode);
  }
}

/**
 * Stable event identity for existing stores.
 *
 * Existing modules do not expose universal
 * event UUIDs. Use entity ID, event type,
 * timestamp and a revision discriminator.
 */
function makeEventId(source, event, entity) {
  const discriminator =
    source === "office_01"
      ? [
          entity.history?.length ?? 0,
          entity.evidenceRefs?.length ?? 0,
          entity.status ?? null,
          entity.assigneeId ?? null
        ]
      : [
          entity.status ??
            entity.reportedStatus ??
            null,
          entity.history?.length ?? 0,
          entity.lastReportedAt ?? null,
          entity.readAt ?? null,
          entity.resolvedAt ?? null
        ];

  return JSON.stringify([
    source,
    event.type,
    entity.id,
    normalizeTimestamp(event.timestamp),
    discriminator
  ]);
}

const activeBridges = new WeakMap();

export function createVillageBridge({
  taskStore,
  staffStore,
  approvalStore,
  notificationStore,
  briefingService,
  handoffStore,
  activityLog,
  clock = () => Date.now(),
  cacheLimit = 4096,
  retryLimit = 1000,
  goalRegistry = null
} = {}) {

  requireMethods(
    taskStore,
    ["get", "list", "subscribe"],
    "TASK_STORE_REQUIRED"
  );

  requireMethods(
    staffStore,
    ["list", "subscribe"],
    "STAFF_STORE_REQUIRED"
  );

  requireMethods(
    approvalStore,
    ["list", "subscribe"],
    "APPROVAL_STORE_REQUIRED"
  );

  requireMethods(
    notificationStore,
    ["create", "list", "subscribe", "resolve"],
    "NOTIFICATION_STORE_REQUIRED"
  );

  requireMethods(
    briefingService,
    ["generate"],
    "BRIEFING_SERVICE_REQUIRED"
  );

  requireMethods(
    handoffStore,
    ["list", "subscribe"],
    "HANDOFF_STORE_REQUIRED"
  );

  requireMethods(
    activityLog,
    ["record", "list", "summary"],
    "ACTIVITY_LOG_REQUIRED"
  );

  if (typeof clock !== "function") {
    throw new Error("INVALID_CLOCK");
  }

  if (goalRegistry !== null && !isGoalRegistry(goalRegistry)) {
    throw new Error("INVALID_GOAL_REGISTRY");
  }

  // SC-QA-07: 승인본이 어긋나면 목표 검증·KPI 연결만 차단하고 Office 기능은 유지한다.
  let goalVerificationBlocked = false;

  const stores = {
    taskStore,
    staffStore,
    approvalStore,
    notificationStore,
    handoffStore
  };

  const listeners = new Set();
  const subscriptions = [];

  // Processing state is local to this bridge.
  const processedEvents = new Set();
  const recordedActivityEvents = new Set();
  const generatedNotificationEvents = new Set();
  const processingEvents = new Set();

  if (![cacheLimit, retryLimit].every(n => Number.isSafeInteger(n) && n > 0)) throw new Error("INVALID_LIMIT");
  const pending = new Map();
  let overflowCount = 0;
  let processedCount = 0;
  let characterSignature = null;
  const errors = [];

  function reconcileAlerts() {
    for (const alert of notificationStore.list({ unresolvedOnly: true })) {
      const task = alert.taskId ? taskStore.get(alert.taskId) : null;
      const terminal = task && ["completed", "cancelled"].includes(task.status);
      const resolved = alert.source === "office_01" && task && (
        (alert.type === "task_blocked" && task.status !== "blocked") ||
        (alert.type === "task_overdue" && (terminal || !task.dueAt || Date.parse(task.dueAt) >= clock()))
      );
      if (resolved) notificationStore.resolve(alert.id, "Task condition cleared");
    }

    reconcileApprovalAlerts();
    reconcileQuotaAlerts();
  }

  // SC-07: 승인 완료·거절·수정 요청·무효화된 승인의 알림만 해소한다.
  function reconcileApprovalAlerts() {
    for (const alert of notificationStore.list({ unresolvedOnly: true })) {
      if (alert.type !== "approval_request" || !alert.approvalId) continue;

      const approval = typeof approvalStore.get === "function"
        ? approvalStore.get(alert.approvalId)
        : null;

      if (approval && approvalResolved(approval)) {
        notificationStore.resolve(alert.id, "Approval resolved");
      }
    }
  }

  // SC-07: 최신 보고가 검증된 정상 복귀일 때만 사용량 알림을 해소한다.
  function reconcileQuotaAlerts() {
    for (const alert of notificationStore.list({ unresolvedOnly: true })) {
      if (alert.type !== "quota_exhausted" || !alert.staffId) continue;

      const staff = typeof staffStore.get === "function"
        ? staffStore.get(alert.staffId)
        : null;

      if (staff && quotaResolved(staff)) {
        notificationStore.resolve(alert.id, "Quota recovered");
      }
    }
  }

  function trimCompleted() {
    while (processedEvents.size > cacheLimit) {
      const id = processedEvents.values().next().value;
      processedEvents.delete(id);
      recordedActivityEvents.delete(id);
      generatedNotificationEvents.delete(id);
    }
  }

  let started = false;
  let revision = 0;

  function now() {
    const value = clock();

    if (!Number.isFinite(value)) {
      throw new Error("INVALID_CLOCK_VALUE");
    }

    return new Date(value).toISOString();
  }

  function reportError(
    source,
    eventType,
    errorCode
  ) {
    errors.push({
      source,
      eventType,
      errorCode,
      timestamp: now()
    });

    // Limit diagnostic memory.
    if (errors.length > 100) {
      errors.shift();
    }
  }

  function notifyChange(reason) {
    revision++;

    const event = {
      type: "village.updated",
      revision,
      reason,
      timestamp: now()
    };

    for (const listener of listeners) {
      try {
        listener(copy(event));
      } catch {
        reportError(
          "village_bridge",
          "village.updated",
          "LISTENER_ERROR"
        );
      }
    }
  }

  function resolveTask(source, entity) {
    if (source === "office_01") {
      return entity;
    }

    const taskId =
      entity.taskId ??
      entity.currentTaskId ??
      null;

    return taskId
      ? taskStore.get(taskId)
      : null;
  }

  function normalizeActivity(
    source,
    event,
    entity,
    sourceEventId
  ) {
    const task = resolveTask(
      source,
      entity
    );

    let staffId = null;
    let actorId = null;

    if (source === "office_01") {
      staffId = validStaff(
        entity.assigneeId
      );

      // Do not infer the actual actor
      // from the assigned staff member.
      actorId = null;
    }

    if (source === "office_02") {
      staffId = validStaff(entity.id);
    }

    if (source === "office_03") {
      staffId = validStaff(
        task?.assigneeId
      );

      actorId = validActor(
        event.type === "approval.requested"
          ? entity.requestedBy
          : entity.decidedBy
      );
    }

    if (source === "office_04") {
      staffId = validStaff(
        entity.staffId
      );
    }

    if (source === "office_06") {
      staffId = validStaff(
        event.type === "handoff.accepted"
          ? entity.toStaffId
          : entity.fromStaffId
      );

      actorId = validActor(
        event.type === "handoff.requested"
          ? entity.requestedBy
          : entity.decidedBy
      );
    }

    return {
      sourceEventId,
      source,
      type: event.type,
      actorId,
      staffId,

      taskId: optional(
        source === "office_01"
          ? entity.id
          : entity.taskId ??
            entity.currentTaskId
      ),

      projectId: optional(
        task?.projectId
      ),

      approvalId: optional(
        source === "office_03"
          ? entity.id
          : entity.approvalId
      ),

      notificationId: optional(
        source === "office_04"
          ? entity.id
          : null
      ),

      handoffId: optional(
        source === "office_06"
          ? entity.id
          : null
      ),

      goalIds: safeGoals(
        task?.goalIds
      ),

      evidenceType: "module_event",

      // Internal reference, not raw payload.
      evidenceRef:
        `${source}:${entity.id}:${event.type}`,

      occurredAt: normalizeTimestamp(
        event.timestamp
      )
    };
  }

  function recordActivity(
    source,
    event,
    entity,
    eventId
  ) {
    const payload = normalizeActivity(
      source,
      event,
      entity,
      eventId
    );

    activityLog.record(payload);

    if (
      source === "office_01" &&
      [
        "task.approval_applied",
        "task.status_changed"
      ].includes(event.type) &&
      entity.status === "completed"
    ) {
      const staffId = validStaff(
        entity.assigneeId
      );

      if (!staffId || !entity.completedAt) {
        throw new Error(
          "COMPLETION_EVIDENCE_INCOMPLETE"
        );
      }

      activityLog.record({
        ...payload,

        sourceEventId: JSON.stringify([
          "task.completed",
          entity.id
        ]),

        type: "task.completed",

        // Completion actor is not inferred.
        actorId: null,
        staffId,

        occurredAt: normalizeTimestamp(
          entity.completedAt
        ),

        evidenceRef:
          `office_01:${entity.id}:completed`
      });
    }
  }

  function createNotification({
    type,
    title,
    source,
    entity,
    eventId,
    taskId = null,
    staffId = null,
    approvalId = null,
    priority
  }) {
    const input = {
      type,
      title,
      source,
      evidenceRef:
        `${source}:${entity.id}`,
      dedupeKey: eventId,
      taskId,
      staffId,
      approvalId
    };

    if (priority) {
      input.priority = priority;
    }

    return notificationStore.create(
      input
    );
  }

  function handleNotifications(
    source,
    event,
    entity,
    eventId
  ) {
    // Never create notifications from
    // notification events themselves.
    if (source === "office_04") return;

    if (
      event.type === "task.status_changed" &&
      entity.status === "blocked" &&
      taskStore.get(entity.id)?.status === "blocked"
    ) {
      createNotification({
        type: "task_blocked",
        title: "업무 진행 중단 확인 필요",
        source,
        entity,
        eventId,
        taskId: entity.id,
        staffId: validStaff(
          entity.assigneeId
        )
      });
    }

    if (
      event.type === "task.approval_applied" &&
      entity.status === "completed"
    ) {
      createNotification({
        type: "task_completed",
        title: "업무 완료",
        source,
        entity,

        // One completion notification
        // per task in this prototype.
        eventId: JSON.stringify([
          "task_completed",
          entity.id
        ]),

        taskId: entity.id,
        staffId: validStaff(
          entity.assigneeId
        )
      });
    }

    if (
      event.type === "approval.requested"
    ) {
      createNotification({
        type: "approval_request",
        title: "승인 요청 확인 필요",
        source,
        entity,
        eventId,
        taskId: entity.taskId,
        approvalId: entity.id,
        staffId: validStaff(
          entity.requestedBy
        )
      });
    }

    if (
      event.type === "staff.status_reported" &&
      entity.reportedStatus ===
        "quota_exhausted"
    ) {
      createNotification({
        type: "quota_exhausted",
        title: "직원 사용량 소진 보고",
        source,
        entity,

        // Deduplicate unresolved quota alerts
        // for the same employee.
        eventId: JSON.stringify([
          "quota_exhausted",
          entity.id
        ]),

        staffId: validStaff(entity.id),
        taskId: optional(
          entity.currentTaskId
        )
      });
    }

    if (
      event.type.startsWith("handoff.")
    ) {
      const labels = {
        "handoff.requested":
          "업무 인수 요청",
        "handoff.accepted":
          "업무 인수 완료",
        "handoff.declined":
          "업무 인수 거절",
        "handoff.cancelled":
          "업무 인계 취소",
        "handoff.invalidated":
          "업무 인계 재확인 필요"
      };

      if (labels[event.type]) {
        createNotification({
          type: "general",
          title: labels[event.type],
          source,
          entity,
          eventId,
          taskId: entity.taskId,

          staffId: validStaff(
            event.type === "handoff.requested"
              ? entity.toStaffId
              : entity.fromStaffId
          ),

          priority:
            event.type === "handoff.requested" ||
            event.type === "handoff.invalidated"
              ? "high"
              : "normal"
        });
      }
    }
  }

  function processEvent(config, event) {
    if (!started) return;

    if (!event) return;

    // SC-07: 공통 계약 카탈로그로 검증하고, 계약 위반은 원문 없이 고정 코드로 남긴다.
    const verdict = validateEvent(config.source, event.type);

    if (verdict) {
      reportError(
        config.source,
        safeEventType(event.type),
        verdict
      );

      return;
    }

    const entity = event[config.entity];

    if (!entity || !text(entity.id)) {
      reportError(
        config.source,
        event.type,
        "INVALID_EVENT_ENTITY"
      );

      return;
    }

    let eventId;

    try {
      eventId = makeEventId(
        config.source,
        event,
        entity
      );
    } catch {
      reportError(
        config.source,
        event.type,
        "INVALID_EVENT_IDENTITY"
      );

      return;
    }

    if (
      processedEvents.has(eventId) ||
      processingEvents.has(eventId)
    ) {
      return;
    }

    processingEvents.add(eventId);

    try {
      if (
        !recordedActivityEvents.has(eventId)
      ) {
        recordActivity(
          config.source,
          event,
          entity,
          eventId
        );

        recordedActivityEvents.add(eventId);
      }

      if (
        !generatedNotificationEvents
          .has(eventId)
      ) {
        handleNotifications(
          config.source,
          event,
          entity,
          eventId
        );

        generatedNotificationEvents.add(
          eventId
        );
      }

      if (config.source !== "office_04") reconcileAlerts();
      pending.delete(eventId);
      processedEvents.add(eventId);
      processedCount++;
      trimCompleted();

      notifyChange(event.type);

    } catch {
      if (pending.has(eventId) || pending.size < retryLimit) {
        pending.set(eventId, { config, event: copy(event) });
      } else {
        overflowCount++;
        recordedActivityEvents.delete(eventId);
        generatedNotificationEvents.delete(eventId);
        reportError(config.source, event.type, "RETRY_QUEUE_OVERFLOW");
      }
      reportError(
        config.source,
        event.type,
        "EVENT_PROCESSING_FAILED"
      );

    } finally {
      processingEvents.delete(eventId);
    }
  }

  function start() {
    if (started || activeBridges.has(taskStore)) return false;

    // SC-02-A/SC-QA-07: 업무·활동 모듈이 서로 다른 승인본을 쓰면 목표 검증을 차단한다.
    if (
      isGoalRegistry(goalRegistry) &&
      typeof activityLog.contractState === "function"
    ) {
      const state = activityLog.contractState();

      if (
        state.goalRegistryVersion &&
        state.goalRegistryVersion !== goalRegistry.version
      ) {
        goalVerificationBlocked = true;
        reportError(
          "village_bridge",
          "contract.goal_registry",
          "GOAL_REGISTRY_VERSION_MISMATCH"
        );
      } else if (
        state.goalRegistryApprovalRef &&
        state.goalRegistryApprovalRef !== goalRegistry.approvalRef
      ) {
        // 같은 버전이라도 승인본(데이터셋)이 다르면 차단한다.
        goalVerificationBlocked = true;
        reportError(
          "village_bridge",
          "contract.goal_registry",
          "GOAL_REGISTRY_APPROVAL_MISMATCH"
        );
      }
    }
    activeBridges.set(taskStore, true);
    started = true;
    characterSignature = JSON.stringify(getCharacters());

    try {
      for (const config of SOURCE_CONFIG) {
        const unsubscribe =
          stores[config.key].subscribe(
            event => processEvent(
              config,
              event
            )
          );

        if (
          typeof unsubscribe !== "function"
        ) {
          throw new Error(
            "INVALID_UNSUBSCRIBE"
          );
        }

        subscriptions.push(unsubscribe);
      }

    } catch {
      stop();

      throw new Error(
        "BRIDGE_SUBSCRIPTION_FAILED"
      );
    }

    notifyChange("bridge.started");

    return true;
  }

  function stop() {
    if (!started) return false;

    started = false;
    activeBridges.delete(taskStore);

    while (subscriptions.length) {
      const unsubscribe =
        subscriptions.pop();

      try {
        unsubscribe();
      } catch {
        reportError(
          "village_bridge",
          "bridge.stopped",
          "UNSUBSCRIBE_FAILED"
        );
      }
    }

    notifyChange("bridge.stopped");

    return true;
  }

  function retry() {
    if (!started) throw new Error("BRIDGE_NOT_STARTED");
    for (const { config, event } of [...pending.values()]) processEvent(config, event);
    return { pendingCount: pending.size, overflowCount };
  }

  function tick() {
    if (!started) throw new Error("BRIDGE_NOT_STARTED");
    const result = retry();
    reconcileAlerts();
    const deadlines = checkDeadlines();
    const signature = JSON.stringify(getCharacters());
    if (signature !== characterSignature) {
      characterSignature = signature;
      notifyChange("staff.freshness_checked");
    }
    return { ...result, ...deadlines };
  }

  function getCharacters() {
    return staffStore.list().map(staff => {
      const reportedEffectiveStatus =
        staff.effectiveStatus ?? "unknown";

      const effectiveStatus =
        Object.hasOwn(
          ANIMATION_MAP,
          reportedEffectiveStatus
        ) &&
        staff.isStale !== true
          ? reportedEffectiveStatus
          : "unknown";

      const unknown =
        effectiveStatus === "unknown";

      return {
        staffId: staff.id,
        name: staff.name,
        department: staff.department,
        effectiveStatus,

        statusLabel: unknown
          ? "확인되지 않음"
          : staff.statusLabel,

        animationHint:
          ANIMATION_MAP[effectiveStatus],

        currentTaskId: unknown
          ? null
          : staff.currentTaskId ?? null,

        buildingId: unknown
          ? null
          : staff.reportedBuildingId ?? null,

        lastReportedAt:
          staff.lastReportedAt ?? null,

        isStale:
          staff.isStale === true,

        source: unknown
          ? null
          : staff.source ?? null,

        locationMode: unknown
          ? "unknown"
          : staff.reportedBuildingId
            ? "reported"
            : "unknown",

        // Animation is not evidence
        // of real employee activity.
        animationIsEvidence: false
      };
    }).map(copy);
  }

  function checkDeadlines() {
    if (!started) {
      throw new Error("BRIDGE_NOT_STARTED");
    }

    const currentTime = Date.parse(now());

    let overdueCount = 0;

    for (const task of taskStore.list()) {
      if (
        ["completed", "cancelled"]
          .includes(task.status) ||
        !task.dueAt
      ) {
        continue;
      }

      const due = Date.parse(task.dueAt);

      if (
        !Number.isFinite(due) ||
        due >= currentTime
      ) {
        continue;
      }

      overdueCount++;

      try {
        createNotification({
          type: "task_overdue",
          title: "업무 마감일 초과",
          source: "office_01",
          entity: task,

          eventId: JSON.stringify([
            "task_overdue",
            task.id,
            task.dueAt
          ]),

          taskId: task.id,
          staffId: validStaff(
            task.assigneeId
          )
        });

      } catch {
        reportError(
          "office_01",
          "deadline.check",
          "DEADLINE_NOTIFICATION_FAILED"
        );
      }
    }

    return {
      checkedAt: now(),
      overdueCount
    };
  }

  function getSnapshot({
    activityPeriod = "daily"
  } = {}) {
    const tasks = taskStore.list();

    const approvals = approvalStore.list();

    const notifications =
      notificationStore.list();

    const handoffs = handoffStore.list();

    const activeTasks = tasks.filter(task =>
      !["completed", "cancelled"]
        .includes(task.status)
    );

    const pendingApprovals =
      approvals.filter(item =>
        item.status === "pending"
      );

    const unresolvedNotifications =
      notifications.filter(item =>
        !item.resolvedAt
      );

    const pendingHandoffs =
      handoffs.filter(item =>
        item.status === "pending"
      );

    return copy({
      schemaVersion: SCHEMA_VERSION,
      generatedAt: now(),
      revision,

      bridge: {
        started,
        mode: "local_prototype",
        processedEventCount:
          processedCount,

        errorCount: errors.length,
        liveAgentConnection: false,
        persistentStorage: false,
        productionAuthorization: false
      },

      summary: {
        activeTasks: activeTasks.length,
        pendingApprovals:
          pendingApprovals.length,

        unresolvedNotifications:
          unresolvedNotifications.length,

        unreadNotifications:
          notifications.filter(
            item => !item.readAt
          ).length,

        pendingHandoffs:
          pendingHandoffs.length
      },

      characters: getCharacters(),

      tasks: tasks.map(task => {
        const goals = splitGoals(
          task.goalIds,
          goalVerificationBlocked || !isApprovedGoalRegistry(goalRegistry)
            ? null
            : goalRegistry
        );

        return {
          id: task.id,
          assigneeId: task.assigneeId,
          projectId: task.projectId,
          goalIds: goals.goalIds,
          unverifiedGoalIds: goals.unverifiedGoalIds,
          priority: task.priority,
          status: task.status,
          dueAt: task.dueAt ?? null,
          updatedAt: task.updatedAt ?? null
        };
      }),

      approvals: approvals.map(item => ({
        id: item.id,
        taskId: item.taskId,
        category: item.category,
        status: item.status,
        requestedBy: item.requestedBy,
        createdAt: item.createdAt
      })),

      notifications: notifications.map(
        item => ({
          id: item.id,
          type: item.type,
          priority: item.priority,
          taskId: item.taskId ?? null,
          staffId: item.staffId ?? null,
          createdAt: item.createdAt,
          readAt: item.readAt ?? null,
          resolvedAt: item.resolvedAt ?? null
        })
      ),

      handoffs: handoffs.map(item => ({
        id: item.id,
        taskId: item.taskId,
        fromStaffId: item.fromStaffId,
        toStaffId: item.toStaffId,
        reason: item.reason,
        status: item.status,
        createdAt: item.createdAt
      })),

      activity: activityLog.summary({
        period: activityPeriod,
        referenceTime: clock()
      }),

      dataIntegration: {
        status: "not_connected",
        businessMetrics: null,
        personalMetrics: null
      }
    });
  }

  function getBriefing() {
    // Private local view only.
    // Do not export to public GitHub.
    return copy(
      briefingService.generate()
    );
  }

  function getDiagnostics() {
    return copy({
      started,
      revision,
      processedEventCount:
        processedCount,

      subscriptionCount:
        subscriptions.length,

      retainedCompletedCount: processedEvents.size,
      retainedActivityCount: recordedActivityEvents.size,
      retainedNotificationCount: generatedNotificationEvents.size,
      pendingCount: pending.size,
      overflowCount,
      degraded: pending.size > 0 || overflowCount > 0,
      retainedErrorCount: errors.length,
      errors,
      contract: {
        contractVersion: CONTRACT_VERSION,
        eventCatalog: {
          direct: CONTRACT_CATALOG.direct.length,
          derived: CONTRACT_CATALOG.derived.length,
          reserved: CONTRACT_CATALOG.reserved.length
        },
        // 분류에 실제로 쓰는 레지스트리 기준으로 보고한다.
        goalRegistry: goalVerificationBlocked
          ? "blocked"
          : (isApprovedGoalRegistry(goalRegistry)
            ? "connected"
            : (isGoalRegistry(goalRegistry) ? "unapproved" : "not_connected")),
        goalRegistryVersion: isGoalRegistry(goalRegistry)
          ? goalRegistry.version : null,
        goalRegistryApprovalRef: isGoalRegistry(goalRegistry)
          ? goalRegistry.approvalRef ?? null : null,
        activityGoalRegistryVersion: typeof activityLog.contractState === "function"
          ? activityLog.contractState().goalRegistryVersion ?? null
          : null
      }
    });
  }

  function subscribe(listener) {
    if (typeof listener !== "function") {
      throw new Error("INVALID_LISTENER");
    }

    listeners.add(listener);

    return () => listeners.delete(listener);
  }

  return Object.freeze({
    start,
    stop,
    subscribe,
    getSnapshot,
    getCharacters,
    getBriefing,
    getDiagnostics,
    checkDeadlines,
    retry,
    tick
  });
}
