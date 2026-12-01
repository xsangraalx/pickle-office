
/**
 * Pickle AI Village
 * OFFICE-05 | CEO Morning Briefing
 * Version: 0.1.0
 *
 * Read-only aggregation of OFFICE-01~04.
 * No external requests, scheduling or persistence.
 */

export const SCHEMA_VERSION = "0.1.0";
export const TIME_ZONE = "Asia/Seoul";

const CLOSED_STATUS = new Set([
  "completed",
  "cancelled"
]);

const copy = value =>
  JSON.parse(JSON.stringify(value));

function localDate(value) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date(value));

  const get = type =>
    parts.find(part => part.type === type).value;

  return `${get("year")}-${get("month")}-${get("day")}`;
}

function requireStore(store, name) {
  if (
    !store ||
    typeof store.list !== "function"
  ) {
    throw new Error(`${name}_REQUIRED`);
  }
}

export function createBriefingService({
  taskStore,
  staffStore,
  approvalStore,
  notificationStore,
  clock = () => Date.now(),
  // OFFICE-INTEGRATION: Data 어댑터 연결 상태(선택). 없으면 기존 출력 그대로.
  dataStatusProvider = null
} = {}) {

  requireStore(taskStore, "TASK_STORE");
  requireStore(staffStore, "STAFF_STORE");
  requireStore(approvalStore, "APPROVAL_STORE");
  requireStore(notificationStore, "NOTIFICATION_STORE");

  if (typeof clock !== "function") {
    throw new Error("INVALID_CLOCK");
  }

  function readDataStatus() {
    if (typeof dataStatusProvider !== "function") return null;

    try {
      const status = dataStatusProvider();
      if (!status || typeof status !== "object") return null;
      return status;
    } catch (error) {
      return null;
    }
  }

  function generate() {
    const currentTime = clock();

    if (!Number.isFinite(currentTime)) {
      throw new Error("INVALID_CLOCK_VALUE");
    }

    const generatedAt =
      new Date(currentTime).toISOString();

    const dataStatus = readDataStatus();

    const date = localDate(currentTime);

    const tasks = taskStore.list();
    const staff = staffStore.list();
    const approvals = approvalStore.list();
    const notifications = notificationStore.list();

    const activeTasks = tasks.filter(
      task => !CLOSED_STATUS.has(task.status)
    );

    const pendingApprovals = approvals.filter(
      item => item.status === "pending"
    );

    const unresolvedNotifications =
      notifications.filter(
        item => item.resolvedAt === null
      );

    const urgentNotifications =
      unresolvedNotifications.filter(
        item => item.priority === "urgent"
      );

    const overdueTasks = activeTasks.filter(
      task =>
        task.dueAt &&
        Date.parse(task.dueAt) < currentTime
    );

    const dueTodayTasks = activeTasks.filter(
      task =>
        task.dueAt &&
        localDate(task.dueAt) === date
    );

    const blockedTasks = activeTasks.filter(
      task => task.status === "blocked"
    );

    const completedTodayTasks = tasks.filter(
      task =>
        task.status === "completed" &&
        task.completedAt &&
        localDate(task.completedAt) === date
    );

    const taskIndex = new Map(
      tasks.map(task => [task.id, task])
    );

    const approvalIndex = new Map(
      approvals.map(item => [item.id, item])
    );

    const candidates = [];

    function addCandidate({
      rank,
      type,
      id,
      title,
      taskId = null,
      approvalId = null,
      staffId = null,
      createdAt = null,
      evidenceRefs = []
    }) {

      const linkedApproval = approvalId
        ? approvalIndex.get(approvalId)
        : null;

      const linkedTaskId =
        taskId ?? linkedApproval?.taskId ?? null;

      const linkedTask = linkedTaskId
        ? taskIndex.get(linkedTaskId)
        : null;

      const key = linkedTaskId
        ? `task:${linkedTaskId}`
        : approvalId
          ? `approval:${approvalId}`
          : `${type}:${id}`;

      candidates.push({
        key,
        rank,
        type,
        id,
        title,
        taskId: linkedTaskId,
        approvalId,
        staffId:
          staffId ?? linkedTask?.assigneeId ?? null,
        createdAt,
        evidenceRefs: [...evidenceRefs]
      });
    }

    // 1. Unresolved urgent notifications.
    for (const item of urgentNotifications) {
      addCandidate({
        rank: 1,
        type: "urgent_notification",
        id: item.id,
        title: item.title,
        taskId: item.taskId,
        approvalId: item.approvalId,
        staffId: item.staffId,
        createdAt: item.createdAt,
        evidenceRefs: [item.evidenceRef]
      });
    }

    // 2. Owner approval requests.
    for (const item of pendingApprovals) {
      addCandidate({
        rank: 2,
        type: "approval_pending",
        id: item.id,
        title: item.title,
        taskId: item.taskId,
        approvalId: item.id,
        staffId: item.requestedBy,
        createdAt: item.createdAt,
        evidenceRefs: item.evidenceRefs
      });
    }

    // 3. Overdue tasks.
    for (const task of overdueTasks) {
      addCandidate({
        rank: 3,
        type: "task_overdue",
        id: task.id,
        title: task.title,
        taskId: task.id,
        createdAt: task.dueAt,
        evidenceRefs: task.evidenceRefs
      });
    }

    // 4. Other unresolved high-priority alerts.
    for (const item of unresolvedNotifications) {
      if (item.priority !== "high") continue;

      addCandidate({
        rank: 4,
        type: "important_notification",
        id: item.id,
        title: item.title,
        taskId: item.taskId,
        approvalId: item.approvalId,
        staffId: item.staffId,
        createdAt: item.createdAt,
        evidenceRefs: [item.evidenceRef]
      });
    }

    // 5. Blocked tasks.
    for (const task of blockedTasks) {
      addCandidate({
        rank: 5,
        type: "task_blocked",
        id: task.id,
        title: task.title,
        taskId: task.id,
        createdAt: task.updatedAt,
        evidenceRefs: task.evidenceRefs
      });
    }

    // 6. Tasks due today.
    for (const task of dueTodayTasks) {
      addCandidate({
        rank: 6,
        type: "task_due_today",
        id: task.id,
        title: task.title,
        taskId: task.id,
        createdAt: task.dueAt,
        evidenceRefs: task.evidenceRefs
      });
    }

    // 7. Other high-priority active tasks.
    for (const task of activeTasks) {
      if (!["urgent", "high"]
        .includes(task.priority)) continue;

      addCandidate({
        rank: 7,
        type: "high_priority_task",
        id: task.id,
        title: task.title,
        taskId: task.id,
        createdAt: task.createdAt,
        evidenceRefs: task.evidenceRefs
      });
    }

    candidates.sort((a, b) =>
      a.rank - b.rank ||
      (Date.parse(a.createdAt) || 0) -
        (Date.parse(b.createdAt) || 0) ||
      a.id.localeCompare(b.id)
    );

    const unique = new Map();

    for (const candidate of candidates) {
      if (!unique.has(candidate.key)) {
        unique.set(candidate.key, {
          ...candidate,
          relatedTypes: [candidate.type]
        });
      } else {
        const existing = unique.get(candidate.key);

        existing.relatedTypes = [...new Set([
          ...existing.relatedTypes,
          candidate.type
        ])];

        existing.evidenceRefs = [...new Set([
          ...existing.evidenceRefs,
          ...candidate.evidenceRefs
        ])];

        existing.approvalId ??=
          candidate.approvalId;
      }
    }

    const priorities = [...unique.values()];

    const departments = staff.map(person => {
      const assigned = activeTasks.filter(
        task => task.assigneeId === person.id
      );

      return {
        staffId: person.id,
        name: person.name,
        department: person.department,
        effectiveStatus: person.effectiveStatus,
        statusLabel: person.statusLabel,
        isStale: person.isStale,
        lastReportedAt: person.lastReportedAt,
        activeTaskCount: assigned.length,
        overdueTaskCount: overdueTasks.filter(
          task => task.assigneeId === person.id
        ).length,
        completedTodayCount:
          completedTodayTasks.filter(
            task => task.assigneeId === person.id
          ).length
      };
    });

    return copy({
      schemaVersion: SCHEMA_VERSION,
      date,
      timeZone: TIME_ZONE,
      generatedAt,

      dataCoverage: {
        mode: "local_prototype",
        officeStores: "loaded",
        realAgentActivity: "report_based",
        businessMetrics: dataStatus?.status ?? "not_connected",
        personalMetrics: "not_connected"
      },

      summary: {
        activeTasks: activeTasks.length,
        pendingApprovals: pendingApprovals.length,
        urgentNotifications:
          urgentNotifications.length,
        unreadNotifications: notifications.filter(
          item => item.readAt === null
        ).length,
        unresolvedNotifications:
          unresolvedNotifications.length,
        overdueTasks: overdueTasks.length,
        dueTodayTasks: dueTodayTasks.length,
        blockedTasks: blockedTasks.length,
        completedTodayTasks:
          completedTodayTasks.length,
        unknownStaff: staff.filter(
          item => item.effectiveStatus === "unknown"
        ).length,
        priorityItems: priorities.length
      },

      topPriorities: priorities.slice(0, 3),

      additionalPriorityCount:
        Math.max(0, priorities.length - 3),

      urgentNotifications,
      pendingApprovals,
      overdueTasks,
      dueTodayTasks,
      blockedTasks,
      completedTodayTasks,
      departments,

      // 금액은 추정하지 않는다. 연결 상태와 실측 지표 수만 노출하고 값은 null 로 둔다.
      businessMetrics: {
        status: dataStatus?.status ?? "not_connected",
        freshness: dataStatus?.freshness ?? "unknown",
        metricCount: dataStatus?.counts?.business ?? null,
        monthlyRevenue: null,
        monthlyNetProfit: null,
        affiliateRevenue: null,
        lastUpdatedAt: dataStatus?.checkedAt ?? null
      },

      personalMetrics: {
        status: "not_connected",
        mandalartProgress: null,
        completedGoals: null,
        totalGoals: null,
        lastUpdatedAt: null
      }
    });
  }

  return Object.freeze({
    generate
  });
}
