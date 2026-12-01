/**
 * Pickle AI Village — Office · Data 모듈 연동 파사드 (VILLAGE-INTEGRATION)
 *
 * 이 파일은 village-s0.html(3D 화면)과 Office/Data 모듈 사이의 유일한 연결점이다.
 * - 화면은 이 파사드만 호출하고, 모듈 내부를 직접 만지지 않는다.
 * - 공개 모드(기본): 계약·연결 상태만 노출하고 실제 업무/수익 값은 내보내지 않는다.
 * - 합성 데모 모드(`?demo=1`): 고정 합성 fixture로 모듈 경로 전체를 실제로 통과시켜
 *   화면 연결을 검증한다. 모든 값은 synthetic 플래그로 표시되며 저장되지 않는다.
 *
 * 보안 원칙
 * - 실제 업무 제목·수익 금액·개인정보·토큰은 이 파사드가 만들지도, 넘기지도 않는다.
 * - 공개 응답에는 값이 없고 상태(connection/freshness)만 있다.
 * - 3D 캐릭터 연출은 이 파사드에 기록되지 않는다(연출 != 실적).
 */

import { CONTRACT_VERSION } from "../contracts/shared-contract.mjs";
import { createIntegratedOffice } from "../modules/office/integration.mjs";
import { STATUS_LABELS as OFFICE_STATUS_LABELS } from "../modules/office/staff-status.mjs";
import {
  createVillageDataBridge,
  BUILDING_MODULES,
  PUBLIC_DEMO_FIXTURE
} from "../modules/data/village-bridge.mjs";
import { pushToOffice } from "../modules/data/office-link.mjs";

export { CONTRACT_VERSION };

/** 3D 화면 건물 ID → 공통 계약 건물 ID. 일치하지 않는 것은 매핑으로 고정한다. */
export const BUILDING_ID_MAP = Object.freeze({
  hq: { contract: "hq", status: "match" },
  meeting: { contract: "meeting", status: "match" },
  poniq: { contract: "poniq", status: "match" },
  automation: { contract: "automation", status: "match" },
  revenue: { contract: "revenue", status: "match" },
  learning: { contract: "learning", status: "match" },
  investment: { contract: "investment", status: "match" },
  cafe: { contract: "cafe", status: "match" },
  residence: { contract: "residence", status: "match" },
  life: {
    contract: "lifehouse",
    status: "mapped",
    note: "3D 화면 ID `life` → 계약 ID `lifehouse`"
  }
});

/** 3D 화면 직원 ID → 공통 계약 직원 ID. null은 계약 미등록(미연결). */
export const STAFF_ID_MAP = Object.freeze({
  gomdeng: "gomdeng",
  chati: "chatty",
  kkoomi: "kkomi",
  porori: "porori",
  mungchi: null,
  buffett: null
});

export const STAFF_LINK_STATE = Object.freeze({
  linked: "linked",
  unlinked: "unlinked_contract",
  reserved: "reserved_contract"
});

/** 계약에 없는 캐릭터의 사유 (미연결로만 표기한다). */
const STAFF_UNLINKED_NOTE = Object.freeze({
  mungchi: "공통 계약 직원 ID 미등록",
  buffett: "계약 예약 ID(reserved) · 활성화 전"
});

/**
 * 합성 데모 값: DATA-FIX-04(F18) 고정 스키마.
 * 브리지는 이 상수(또는 "fixture")만 받고, 그 밖의 객체는 통째로 거부한다.
 * 포니크는 기존 보류 방침에 따라 화면에서 값 없이 "보류"로만 표시한다.
 */
export const DEMO_FIXTURE = PUBLIC_DEMO_FIXTURE;

const DATA_MODULE_LABEL = Object.freeze({
  registry: "데이터 레지스트리",
  validation: "통합 검증",
  kpi: "KPI",
  revenue: "수익 정산",
  crm: "커머스 CRM",
  blog: "자동화 블로그",
  learning: "러닝 학습",
  mandalart: "만다라트",
  investment: "투자 리서치 (읽기 전용)"
});

const CONNECTION_LABEL = Object.freeze({
  connected: "연결됨",
  partial: "일부 연결",
  manual: "수동 입력",
  not_connected: "미연결",
  error: "오류",
  none: "성과 데이터 없음"
});

/** 건물 연결 표시는 실제 성과 데이터 출처만 센다(레지스트리·검증은 내장 모듈). */
const INTERNAL_MODULE_IDS = Object.freeze(["registry", "validation"]);

const FRESHNESS_LABEL = Object.freeze({
  fresh: "최신",
  stale: "오래됨",
  unknown: "확인 불가",
  not_connected: "미연결"
});

const TASK_STATUS_LABEL = Object.freeze({
  pending: "대기",
  ready: "준비",
  in_progress: "진행",
  blocked: "중단",
  review: "검토",
  approval_pending: "승인 대기",
  completed: "완료",
  cancelled: "취소"
});

const APPROVAL_STATUS_LABEL = Object.freeze({
  pending: "승인 대기",
  approved: "승인",
  revision_requested: "수정 요청",
  rejected: "반려",
  invalidated: "무효"
});

const NOTIFICATION_TYPE_LABEL = Object.freeze({
  security_risk: "보안",
  system_error: "시스템",
  approval_request: "승인",
  task_blocked: "업무 중단",
  task_overdue: "마감 초과",
  data_error: "데이터",
  quota_exhausted: "사용량",
  task_completed: "업무 완료",
  improvement: "개선",
  general: "알림"
});

const ACTIVITY_LABEL = Object.freeze({
  "task.created": "업무 생성",
  "task.status_changed": "업무 상태 변경",
  "task.evidence_added": "산출물 등록",
  "task.approval_applied": "승인 반영",
  "task.handoff_applied": "인계 반영",
  "task.completed": "업무 완료",
  "staff.status_reported": "상태 보고",
  "approval.requested": "승인 요청",
  "approval.decided": "승인 결정",
  "approval.invalidated": "승인 무효",
  "notification.created": "알림 생성",
  "notification.read": "알림 확인",
  "notification.resolved": "알림 해소",
  "handoff.requested": "인계 요청",
  "handoff.accepted": "인계 수락",
  "handoff.declined": "인계 거절",
  "handoff.cancelled": "인계 취소",
  "handoff.invalidated": "인계 무효",
  "briefing.generated": "브리핑 생성",
  "source.checked": "데이터 확인",
  "system.error": "시스템 오류",
  "system.recovered": "시스템 복구"
});

const KST = "Asia/Seoul";

function kstDateLabel(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  try {
    const p = new Intl.DateTimeFormat("ko-KR", {
      timeZone: KST, month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false
    }).formatToParts(d);
    const get = t => (p.find(x => x.type === t) || {}).value || "";
    return `${get("month")}.${get("day")} ${get("hour")}:${get("minute")}`;
  } catch (e) {
    return "—";
  }
}

/** 합성 데모 fixture로 Office 모듈을 실제 상태 기계에 통과시킨다. */
function seedDemoOffice(system) {
  const { office, staffStore, notificationStore } = system;
  const tasks = office.taskStore;
  const nowMs = Date.now();
  const iso = (offsetHours) => new Date(nowMs + offsetHours * 3600 * 1000).toISOString();

  const created = {};

  const add = (key, title, assigneeId, priority, dueHours) => {
    const task = tasks.create({ title, assigneeId, priority, dueAt: dueHours == null ? null : iso(dueHours) });
    created[key] = task;
    return task;
  };

  const a = add("review", "[합성] 주간 콘텐츠 원고 검수", "gomdeng", "high", 6);
  tasks.transition(a.id, "ready");
  tasks.transition(a.id, "in_progress");

  const b = add("publish", "[합성] 자동화 블로그 원고 발행 준비", "kkomi", "normal", 30);
  tasks.transition(b.id, "ready");
  tasks.transition(b.id, "in_progress");
  tasks.transition(b.id, "review");

  const c = add("blocked", "[합성] 월간 KPI 취합", "porori", "normal", -3);
  tasks.transition(c.id, "ready");
  tasks.transition(c.id, "in_progress");
  tasks.transition(c.id, "blocked");

  const d = add("approval", "[합성] 분기 승인 요청 정리", "chatty", "high", 20);
  tasks.transition(d.id, "ready");
  tasks.transition(d.id, "in_progress");
  tasks.transition(d.id, "review");
  tasks.transition(d.id, "approval_pending");
  tasks.addEvidence(d.id, "synthetic:demo-evidence-1");

  let approval = null;
  try {
    approval = office.approvalStore.request({
      taskId: d.id,
      requestedBy: "chatty",
      category: "task_completion",
      description: "합성 데모 승인 요청"
    });
  } catch (e) {
    approval = null;
  }

  const report = (staffId, status, taskId, buildingId) => {
    try {
      staffStore.reportStatus(staffId, {
        status,
        source: "agent_report",
        evidenceRef: "synthetic:demo-status",
        currentTaskId: taskId || null,
        buildingId: buildingId || null
      });
    } catch (e) { /* 합성 데모: 상태 보고 실패는 무시하고 unknown 유지 */ }
  };

  report("gomdeng", "working", a.id, "hq");
  report("chatty", "reviewing", d.id, "hq");
  report("kkomi", "working", b.id, "automation");
  report("porori", "blocked", c.id, "learning");

  const notify = (input) => {
    try { notificationStore.create(input); } catch (e) { /* 중복/규격 불일치 무시 */ }
  };

  notify({
    type: "task_overdue",
    title: "[합성] 마감 지난 업무 1건",
    message: "마감일이 지난 업무가 있습니다. (합성 데모)",
    source: "office_01",
    evidenceRef: "synthetic:demo-notification-3",
    dedupeKey: "demo-overdue-1",
    taskId: c.id,
    staffId: "porori",
    buildingId: "learning"
  });

  return created;
}

export function createVillageIntegration({ demo = false, clock } = {}) {
  const nowMs = typeof clock === "function" ? clock : () => Date.now();

  /* Office 통합 진입점(OFFICE-INTEGRATION): 업무·상태·승인·알림·브리핑·활동·Data 어댑터를 한 번에 묶는다. */
  const system = createIntegratedOffice({
    clock: nowMs,
    authorizeDecision: async () => ({ allowed: false, actorId: "unlinked" }),
    authorizeAction: async () => ({ allowed: false, actorId: "unlinked" })
  });
  const office = system.office;
  const staffStore = system.staffStore;
  const notificationStore = system.notificationStore;
  const activityLog = system.activityLog;
  const briefingService = system.briefingService;
  const bridge = system.bridge;
  system.start();

  const seeded = demo ? seedDemoOffice({ office, staffStore, notificationStore }) : null;

  const dataBridge = createVillageDataBridge({
    now: nowMs(),
    connections: {
      blog: "not_connected",
      crm: "not_connected",
      revenue: "not_connected"
    },
    demoData: demo ? DEMO_FIXTURE : null,
    staleAfterMs: 24 * 60 * 60 * 1000
  });

  /* 단일 연결 경로: Data 브리지 → Office 어댑터(공개 audience). */
  let lastLink = { accepted: false, code: null };
  function linkDataToOffice() {
    try {
      const out = pushToOffice(system.dataBridge, dataBridge, { audience: "public" });
      lastLink = { accepted: out.accepted === true, code: out.code ?? null };
    } catch (e) {
      lastLink = { accepted: false, code: "LINK_FAILED" };
    }
    return lastLink;
  }
  linkDataToOffice();

  let disposed = false;
  const listeners = new Set();
  let timer = null;

  function notify() {
    for (const fn of listeners) {
      try { fn(); } catch (e) { /* listener 오류는 화면을 멈추지 않는다 */ }
    }
  }
  const unsubscribeBridge = bridge.subscribe(() => notify());

  function stopTimer() {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  }

  function startTimer() {
    if (timer !== null || disposed) return;
    timer = setInterval(() => {
      try {
        if (typeof document !== "undefined" && document.hidden) return;
        dataBridge.refresh(nowMs());
        linkDataToOffice();
        bridge.tick();
        notify();
      } catch (e) { /* tick 실패는 다음 주기에 다시 시도한다 */ }
    }, 60000);
  }

  /** 3D 화면 직원 ID 기준 상태. 실제 상태는 보고 기반이며, 미연결은 unknown이다. */
  function staffView(pageId) {
    const contractId = STAFF_ID_MAP[pageId] ?? null;
    if (!contractId) {
      return {
        pageId,
        contractId: null,
        linkState: pageId === "buffett" ? STAFF_LINK_STATE.reserved : STAFF_LINK_STATE.unlinked,
        note: STAFF_UNLINKED_NOTE[pageId] || "공통 계약 직원 ID 미등록",
        status: "unknown",
        statusLabel: "미연결",
        synthetic: false
      };
    }
    const record = staffStore.get(contractId);
    if (!record) {
      return {
        pageId, contractId,
        linkState: STAFF_LINK_STATE.unlinked,
        note: "Office 직원 저장소에 없음",
        status: "unknown",
        statusLabel: "미연결",
        synthetic: false
      };
    }
    const status = record.effectiveStatus || "unknown";
    return {
      pageId,
      contractId,
      linkState: STAFF_LINK_STATE.linked,
      note: null,
      status,
      statusLabel: OFFICE_STATUS_LABELS[status] || "상태 미확인",
      animationHint: record.animationHint || "neutral",
      currentTaskId: record.currentTaskId || null,
      buildingId: record.reportedBuildingId || null,
      isStale: Boolean(record.isStale),
      lastReportedAt: record.lastReportedAt || null,
      synthetic: Boolean(demo)
    };
  }

  function allStaff(pageIds) {
    return (pageIds || []).map(staffView);
  }

  function publicSnapshot() {
    return dataBridge.snapshot({ audience: "public" });
  }

  function buildingDataView(pageBuildingId) {
    const map = BUILDING_ID_MAP[pageBuildingId];
    if (!map) return null;
    const snapshot = publicSnapshot();
    const record = snapshot.buildings.find(b => b.buildingId === map.contract) || null;
    const modules = (BUILDING_MODULES[map.contract] || []).map(id => ({
      id,
      label: DATA_MODULE_LABEL[id] || id
    }));
    const sources = record ? record.connection.sources : [];
    const external = sources.filter(source => !INTERNAL_MODULE_IDS.includes(source.id));
    const externalConnected = external.filter(source => source.status === "connected" || source.status === "manual").length;
    const displayState = !record
      ? "not_connected"
      : external.length === 0
        ? "none"
        : externalConnected === 0
          ? "not_connected"
          : externalConnected < external.length ? "partial" : "connected";
    return {
      pageId: pageBuildingId,
      contractId: map.contract,
      mappingStatus: map.status,
      mappingNote: map.note || null,
      hold: map.contract === "poniq",
      modules,
      connection: displayState,
      connectionLabel: CONNECTION_LABEL[displayState] || "미연결",
      buildingConnection: record ? record.connection.state : "not_connected",
      freshness: record ? record.connection.freshness : "not_connected",
      freshnessLabel: FRESHNESS_LABEL[record ? record.connection.freshness : "not_connected"] || "미연결",
      sources,
      demo: record && record.demo ? { synthetic: true, values: record.demo.values } : null
    };
  }

  function officeSnapshot() {
    if (!demo) {
      return {
        status: "not_connected",
        summary: null,
        tasks: [],
        approvals: [],
        notifications: [],
        briefing: null,
        activity: []
      };
    }
    const snapshot = bridge.getSnapshot({ activityPeriod: "daily" });
    const tasks = snapshot.tasks.map(t => ({
      id: t.id,
      assigneeId: t.assigneeId,
      status: t.status,
      statusLabel: TASK_STATUS_LABEL[t.status] || t.status,
      priority: t.priority,
      dueAt: t.dueAt
    }));
    const approvals = snapshot.approvals.map(a => ({
      id: a.id,
      taskId: a.taskId,
      category: a.category,
      status: a.status,
      statusLabel: APPROVAL_STATUS_LABEL[a.status] || a.status,
      requestedBy: a.requestedBy,
      createdAt: kstDateLabel(a.createdAt)
    }));
    const notifications = snapshot.notifications.map(n => {
      const full = notificationStore.get(n.id);
      return {
        id: n.id,
        type: n.type,
        typeLabel: NOTIFICATION_TYPE_LABEL[n.type] || "알림",
        priority: n.priority,
        title: full ? full.title : "",
        message: (full && full.message) || "Office 모듈이 생성한 알림입니다. (합성 데모)",
        staffId: n.staffId,
        createdAt: kstDateLabel(n.createdAt),
        readAt: n.readAt,
        resolvedAt: n.resolvedAt
      };
    });
    const activity = activityLog.list({ from: new Date(nowMs() - 86400000).toISOString(), to: new Date(nowMs() + 60000).toISOString() })
      .slice(-8)
      .map(item => ({
        type: item.type,
        label: ACTIVITY_LABEL[item.type] || item.type,
        staffId: item.staffId || null,
        occurredAt: kstDateLabel(item.occurredAt)
      }));
    const briefing = briefingService.generate();
    return {
      status: "demo",
      summary: snapshot.summary,
      tasks,
      approvals,
      notifications,
      briefing,
      activity
    };
  }

  function buildingOfficeView(pageBuildingId, pageStaffIds) {
    const map = BUILDING_ID_MAP[pageBuildingId];
    const contractId = map ? map.contract : null;
    const staff = allStaff(pageStaffIds).map(s => ({
      ...s,
      linked: s.linkState === STAFF_LINK_STATE.linked
    }));
    if (!demo) {
      return {
        status: "not_connected",
        staff,
        taskCount: null,
        activeTaskCount: null,
        pendingApprovals: null,
        notifications: null
      };
    }
    const snapshot = bridge.getSnapshot({ activityPeriod: "daily" });
    const linkedIds = staff.filter(s => s.linked).map(s => s.contractId);
    const tasks = snapshot.tasks.filter(t => linkedIds.includes(t.assigneeId) ||
      (contractId && staff.some(s => s.linked && s.buildingId === contractId && s.contractId === t.assigneeId)));
    const taskIds = new Set(tasks.map(t => t.id));
    const approvals = snapshot.approvals.filter(a => taskIds.has(a.taskId) && a.status === "pending");
    const notifications = snapshot.notifications.filter(n =>
      (n.staffId && linkedIds.includes(n.staffId) && !n.resolvedAt)
    );
    return {
      status: "demo",
      staff,
      taskCount: tasks.length,
      activeTaskCount: tasks.filter(t => !["completed", "cancelled"].includes(t.status)).length,
      pendingApprovals: approvals.length,
      notifications: notifications.length
    };
  }

  /** 업무 지시: 합성 데모에서만 인메모리 업무를 만든다(저장/전송 없음). */
  function submitInstruction(text, pageBuildingId, pageStaffIds) {
    const value = String(text || "").trim();
    if (!value) return { ok: false, reason: "EMPTY" };
    if (!demo) return { ok: false, reason: "NOT_CONNECTED" };
    const candidates = allStaff(pageStaffIds).filter(s => s.linkState === STAFF_LINK_STATE.linked);
    const assignee = candidates.length ? candidates[0].contractId : "porori";
    try {
      const task = office.taskStore.create({
        title: value.slice(0, 120),
        description: "synthetic:demo-instruction",
        assigneeId: assignee,
        priority: "normal"
      });
      office.taskStore.transition(task.id, "ready");
      notify();
      return { ok: true, taskId: task.id, assigneeId: assignee };
    } catch (e) {
      return { ok: false, reason: "TASK_CREATE_FAILED" };
    }
  }

  function summaryView() {
    if (!demo) {
      return {
        mode: "public",
        activeTasks: null,
        pendingApprovals: null,
        unreadNotifications: null,
        unresolvedNotifications: null,
        completedToday: null
      };
    }
    const briefing = briefingService.generate();
    return {
      mode: "demo",
      activeTasks: briefing.summary.activeTasks,
      pendingApprovals: briefing.summary.pendingApprovals,
      unreadNotifications: briefing.summary.unreadNotifications,
      unresolvedNotifications: briefing.summary.unresolvedNotifications,
      completedToday: briefing.summary.completedTodayTasks,
      unknownStaff: briefing.summary.unknownStaff,
      departments: briefing.departments.map(d => ({
        staffId: d.staffId,
        name: d.name,
        status: d.effectiveStatus,
        statusLabel: d.statusLabel,
        activeTaskCount: d.activeTaskCount
      }))
    };
  }

  function systemInfo() {
    const snapshot = publicSnapshot();
    return {
      mode: demo ? "demo" : "public",
      synthetic: Boolean(demo),
      contractVersion: CONTRACT_VERSION,
      buildingMappingStatus: "resolved",
      buildingMap: BUILDING_ID_MAP,
      staffMap: STAFF_ID_MAP,
      dataStatus: snapshot.dataStatus,
      dataStatusLabel: CONNECTION_LABEL[String(snapshot.dataStatus).toLowerCase()] || "미연결",
      sources: snapshot.sources.map(s => ({
        id: s.id,
        status: s.status,
        connectionLabel: CONNECTION_LABEL[s.status] || s.status,
        freshness: s.freshness,
        freshnessLabel: FRESHNESS_LABEL[s.freshness] || s.freshness
      })),
      office: {
        bridgeStarted: true,
        mode: "local_prototype",
        liveAgentConnection: false,
        persistentStorage: false,
        productionAuthorization: false
      },
      officeData: (() => {
        const view = system.getDataStatus();
        return {
          status: view.status || "not_connected",
          statusLabel: CONNECTION_LABEL[view.status] || "미연결",
          freshness: view.freshness || "unknown",
          freshnessLabel: FRESHNESS_LABEL[view.freshness] || "확인 불가",
          metricCount: Array.isArray(view.metrics) ? view.metrics.length : 0,
          counts: view.counts || null,
          transport: view.flags ? view.flags.transport : "pending"
        };
      })(),
      dataOfficeLink: { ...lastLink },
      privateTransport: "pending",
      pendingEventTypes: dataBridge.pendingEventTypes()
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    stopTimer();
    try { unsubscribeBridge(); } catch (e) { /* noop */ }
    try { bridge.stop(); } catch (e) { /* noop */ }
    try { dataBridge.dispose(); } catch (e) { /* noop */ }
    listeners.clear();
  }

  startTimer();

  return Object.freeze({
    demo: Boolean(demo),
    contractVersion: CONTRACT_VERSION,
    buildingMap: BUILDING_ID_MAP,
    staffMap: STAFF_ID_MAP,
    systemInfo,
    staffView,
    allStaff,
    buildingOfficeView,
    buildingDataView,
    officeSnapshot,
    summaryView,
    submitInstruction,
    subscribe(fn) {
      if (typeof fn !== "function") throw new Error("INVALID_LISTENER");
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispose
  });
}

/** 합성 데이터 E2E 자체 점검(Node/브라우저 공용). */
export function runSelfTest() {
  const results = [];
  const check = (name, fn) => {
    try {
      const value = fn();
      results.push({ name, pass: value !== false, detail: value === undefined ? null : value });
    } catch (e) {
      results.push({ name, pass: false, detail: String(e && e.message || e) });
    }
  };

  const integration = createVillageIntegration({ demo: true });
  const pageBuildings = Object.keys(BUILDING_ID_MAP);
  const pageStaff = Object.keys(STAFF_ID_MAP);

  check("building_map_10", () => pageBuildings.length === 10);
  check("building_contract_ids_registered", () => {
    const ids = pageBuildings.map(id => BUILDING_ID_MAP[id].contract);
    return ids.length === new Set(ids).size && ids.includes("lifehouse") && !ids.includes("life");
  });
  check("staff_map_6", () => pageStaff.length === 6);
  check("staff_linked_4", () => pageStaff.filter(id => STAFF_ID_MAP[id]).length === 4);
  check("unlinked_staff_unknown", () => ["mungchi", "buffett"].every(id => {
    const s = integration.staffView(id);
    return s.linkState !== "linked" && s.status === "unknown";
  }));
  check("demo_task_seed", () => integration.officeSnapshot().tasks.length >= 4);
  check("demo_pending_approval", () => integration.officeSnapshot().approvals.some(a => a.status === "pending"));
  check("demo_notifications", () => integration.officeSnapshot().notifications.length >= 2);
  check("demo_activity_recorded", () => integration.officeSnapshot().activity.length >= 1);
  check("demo_data_values_synthetic", () => {
    const view = integration.buildingDataView("automation");
    return Boolean(view.demo) && view.demo.synthetic === true && typeof view.demo.values === "object";
  });
  check("public_data_has_no_values", () => {
    const publicOnly = createVillageIntegration({ demo: false });
    const view = publicOnly.buildingDataView("hq");
    const office = publicOnly.officeSnapshot();
    publicOnly.dispose();
    return view.demo === null && office.summary === null && office.tasks.length === 0;
  });
  check("instruction_creates_demo_task", () => {
    const before = integration.officeSnapshot().tasks.length;
    const out = integration.submitInstruction("테스트 지시", "hq", ["gomdeng"]);
    const after = integration.officeSnapshot().tasks.length;
    return out.ok === true && after === before + 1 && out.assigneeId === "gomdeng";
  });
  check("public_instruction_blocked", () => {
    const publicOnly = createVillageIntegration({ demo: false });
    const out = publicOnly.submitInstruction("테스트 지시", "hq", ["gomdeng"]);
    publicOnly.dispose();
    return out.ok === false && out.reason === "NOT_CONNECTED";
  });
  check("no_sensitive_keys_in_snapshot", () => {
    const text = JSON.stringify(integration.officeSnapshot());
    const sensitiveNumber = /"[a-zA-Z_]*(revenue|amount|balance|card|token|password)[a-zA-Z_]*"\s*:\s*-?\d/i;
    const personal = /주민|계좌번호|매입단가|보유수량/.test(text);
    const briefing = integration.officeSnapshot().briefing;
    const metricsNull = briefing.businessMetrics.monthlyRevenue === null &&
      briefing.businessMetrics.monthlyNetProfit === null &&
      briefing.personalMetrics.mandalartProgress === null;
    return !sensitiveNumber.test(text) && !personal && metricsNull;
  });
  check("system_info_private_transport_pending", () => integration.systemInfo().privateTransport === "pending");

  integration.dispose();
  return {
    pass: results.every(r => r.pass),
    total: results.length,
    passed: results.filter(r => r.pass).length,
    results
  };
}
