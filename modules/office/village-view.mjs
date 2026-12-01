/**
 * Pickle AI Village
 * OFFICE-INTEGRATION | Village View Interface
 * Version: 0.1.0
 *
 * 3D 화면(포로리 담당 village.html)이 Office·브리핑·Data 상태를 읽는 단일 창구.
 * - 읽기 전용 뷰모델만 반환한다(functions/DOM/Three.js 없음).
 * - 실제 업무 활동과 합성 데이터를 화면에서 구분할 수 있도록 mode/label/synthetic 플래그를 고정한다.
 * - 건물 ID 매핑 상태는 공통 계약(V1.0 FINAL)의 값을 그대로 읽는다(하드코딩 금지).
 *   보고된 buildingId 는 그대로 전달하고, 알 수 없는 값은 null 로 둔다(추측 금지).
 */

import { CONTRACT_VERSION, BUILDING_MAPPING_STATUS } from "../../contracts/shared-contract.mjs";

export const VIEW_SCHEMA_VERSION = "0.1.0";

export const VIEW_MODE = "local_prototype";
export const VIEW_LABEL = "합성 데이터 · 로컬 프로토타입";

const BUILDING_ID_PATTERN = /^[a-z][a-z0-9_]{0,31}$/;
const MAX_ALERTS = 10;
const MAX_TASKS = 200;

const copy = value => JSON.parse(JSON.stringify(value));

function requireMethod(target, name, code) {
  if (!target || typeof target[name] !== "function") {
    throw new Error(code);
  }
}

function buildingIdOrNull(value) {
  const id = typeof value === "string" ? value.trim() : "";
  if (!id) return null;
  return BUILDING_ID_PATTERN.test(id) ? id : null;
}

function emptyDataView() {
  return {
    adapterVersion: null,
    contractVersion: CONTRACT_VERSION,
    status: "not_connected",
    checkedAt: null,
    appliedAt: null,
    freshness: "unknown",
    counts: { business: 0, personal: null, total: 0, duplicates: 0, rejected: 0 },
    metrics: [],
    flags: {
      transport: "pending",
      productionAuthorization: false,
      persistentStorage: false,
      privateIncluded: false
    },
    notes: []
  };
}

/**
 * @param {object} options
 * @param {object} options.bridge   createVillageBridge(...) 결과 (필수)
 * @param {object|null} options.dataBridge  createDataBridgeAdapter(...) 결과 (선택)
 * @param {function} options.clock
 * @param {number} options.alertsLimit
 * @param {number} options.tasksLimit
 */
export function createVillageView({
  bridge,
  dataBridge = null,
  clock = () => Date.now(),
  alertsLimit = MAX_ALERTS,
  tasksLimit = MAX_TASKS
} = {}) {

  requireMethod(bridge, "getSnapshot", "BRIDGE_REQUIRED");
  requireMethod(bridge, "getCharacters", "BRIDGE_REQUIRED");

  if (typeof clock !== "function") throw new Error("INVALID_CLOCK");
  if (!Number.isSafeInteger(alertsLimit) || alertsLimit <= 0) throw new Error("INVALID_ALERTS_LIMIT");
  if (!Number.isSafeInteger(tasksLimit) || tasksLimit <= 0) throw new Error("INVALID_TASKS_LIMIT");

  let briefingProvider = null;

  function nowIso() {
    const value = clock();
    if (!Number.isFinite(value)) throw new Error("INVALID_CLOCK_VALUE");
    return new Date(value).toISOString();
  }

  // 브리핑 생성기는 통합 시스템 구성 시 주입한다(순환 생성 방지).
  function setBriefingProvider(provider) {
    briefingProvider = typeof provider === "function" ? provider : null;
  }

  function charactersFrom(snapshot) {
    return (snapshot.characters ?? []).map(person => ({
      staffId: person.staffId,
      name: person.name ?? null,
      department: person.department ?? null,
      effectiveStatus: person.effectiveStatus ?? "unknown",
      statusLabel: person.statusLabel ?? null,
      animationHint: person.animationHint ?? "neutral",
      currentTaskId: person.currentTaskId ?? null,
      buildingId: buildingIdOrNull(person.buildingId),
      lastReportedAt: person.lastReportedAt ?? null
    }));
  }

  function officesFrom(characters, tasks) {
    const activeTasks = tasks.filter(task => !["completed", "cancelled"].includes(task.status));
    const byBuilding = new Map();

    for (const person of characters) {
      if (!person.buildingId) continue;
      if (!byBuilding.has(person.buildingId)) {
        byBuilding.set(person.buildingId, { buildingId: person.buildingId, staffIds: [], activeTaskCount: 0 });
      }
      byBuilding.get(person.buildingId).staffIds.push(person.staffId);
    }

    for (const task of activeTasks) {
      const person = characters.find(item => item.staffId === task.assigneeId);
      if (!person || !person.buildingId) continue;
      const office = byBuilding.get(person.buildingId);
      if (office) office.activeTaskCount += 1;
    }

    return [...byBuilding.values()]
      .map(office => ({ ...office, staffIds: [...office.staffIds].sort() }))
      .sort((a, b) => a.buildingId.localeCompare(b.buildingId));
  }

  function briefingFrom() {
    if (!briefingProvider) {
      return { available: false, private: true, generatedAt: null, summary: null, topPriorities: [], additionalPriorityCount: 0 };
    }

    let report;

    try {
      report = briefingProvider();
    } catch (error) {
      return {
        available: false,
        private: true,
        generatedAt: null,
        summary: null,
        topPriorities: [],
        additionalPriorityCount: 0,
        error: "BRIEFING_UNAVAILABLE"
      };
    }

    // 개인정보·원문 증거는 넘기지 않는다. 화면에 필요한 요약과 항목 제목만 넘긴다.
    return {
      available: true,
      private: true,
      generatedAt: report.generatedAt ?? null,
      summary: report.summary ? copy(report.summary) : null,
      topPriorities: (report.topPriorities ?? []).map(item => ({
        type: item.type ?? null,
        title: item.title ?? null,
        taskId: item.taskId ?? null,
        staffId: item.staffId ?? null,
        createdAt: item.createdAt ?? null
      })),
      additionalPriorityCount: report.additionalPriorityCount ?? 0
    };
  }

  function getView() {
    const snapshot = bridge.getSnapshot();
    const characters = charactersFrom(snapshot);
    const tasks = (snapshot.tasks ?? []).slice(0, tasksLimit).map(task => ({
      id: task.id,
      assigneeId: task.assigneeId,
      projectId: task.projectId ?? null,
      status: task.status,
      priority: task.priority,
      dueAt: task.dueAt ?? null,
      updatedAt: task.updatedAt ?? null,
      verifiedGoalCount: (task.goalIds ?? []).length,
      unverifiedGoalCount: (task.unverifiedGoalIds ?? []).length
    }));

    const unresolved = (snapshot.notifications ?? []).filter(item => item.resolvedAt === null);

    return copy({
      schemaVersion: VIEW_SCHEMA_VERSION,
      contractVersion: CONTRACT_VERSION,
      mode: VIEW_MODE,
      label: VIEW_LABEL,
      synthetic: true,
      generatedAt: nowIso(),
      revision: snapshot.revision ?? null,

      characters,
      offices: officesFrom(characters, snapshot.tasks ?? []),

      work: {
        summary: copy(snapshot.summary ?? {}),
        tasks,
        approvals: (snapshot.approvals ?? []).map(item => ({
          id: item.id,
          taskId: item.taskId,
          category: item.category,
          status: item.status,
          requestedBy: item.requestedBy,
          createdAt: item.createdAt
        })),
        handoffs: (snapshot.handoffs ?? []).map(item => ({
          id: item.id,
          taskId: item.taskId,
          fromStaffId: item.fromStaffId,
          toStaffId: item.toStaffId,
          reason: item.reason,
          status: item.status,
          createdAt: item.createdAt
        }))
      },

      alerts: {
        unread: (snapshot.notifications ?? []).filter(item => item.readAt === null).length,
        unresolved: unresolved.length,
        items: unresolved.slice(0, alertsLimit).map(item => ({
          id: item.id,
          type: item.type,
          priority: item.priority,
          taskId: item.taskId ?? null,
          staffId: item.staffId ?? null,
          createdAt: item.createdAt
        }))
      },

      briefing: briefingFrom(),

      data: dataBridge && typeof dataBridge.getViewModel === "function"
        ? dataBridge.getViewModel({ includePrivate: false })
        : emptyDataView(),

      flags: {
        mode: VIEW_MODE,
        synthetic: true,
        liveAgentConnection: false,
        persistentStorage: false,
        productionAuthorization: false,
        buildingMappingStatus: BUILDING_MAPPING_STATUS
      }
    });
  }

  function subscribe(listener) {
    if (typeof listener !== "function") throw new Error("INVALID_LISTENER");

    const unsubscribeBridge = typeof bridge.subscribe === "function"
      ? bridge.subscribe(() => listener(getView()))
      : () => {};

    return () => unsubscribeBridge();
  }

  return Object.freeze({
    getView,
    subscribe,
    setBriefingProvider
  });
}
