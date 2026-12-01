/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 건물·직원·업무 패널 데이터 조립
 *
 * 원칙(요구사항 1·3·4·5):
 *  - **있으면 그대로**, 없으면 이유를 남긴다. 진행률·토큰·시세처럼 보이는 값을 만들지 않는다.
 *  - 업무 → 건물 분류는 **기존 매핑만** 쓴다: 업무에 명시된 `buildingId` → 담당 직원의 상주 건물.
 *    업무 제목으로 분류하지 않는다.
 *  - Office 스토어(업무·승인·직원·활동 기록)와 Data 스냅샷을 읽기만 한다. 쓰기는 지시 모듈에서만.
 */

import { STAFF_MAP, staffMapping, buildingMapping } from '../../contract/mapping.mjs';
import { toContractBuildingId, staffKind } from '../../../contracts/shared-contract.mjs';
import { STATUS_LABELS } from '../../../modules/office/staff-status.mjs';
import { BUILDING_ITEMS, STAFF_ITEMS, TASK_ITEMS, ITEM_STATE } from '../catalog/items.mjs';
import { evidenceArtifacts } from '../tasks/result-links.mjs';
import { listBuildings, buildingById, homeStaffOf } from '../catalog/buildings.mjs';
import { HONESTY } from '../VERSION.mjs';

const STAFF_BY_ID = new Map(STAFF_MAP.map(entry => [entry.contractId, entry]));
const OPEN_STATUSES = new Set(['pending', 'ready', 'in_progress', 'blocked', 'review', 'approval_pending']);
const ACTIVE_STATUSES = new Set(['in_progress', 'blocked', 'review', 'approval_pending']);

const PRIORITY_LABELS = Object.freeze({ low: '낮음', normal: '보통', high: '높음', urgent: '긴급' });
const TASK_STATUS_LABELS = Object.freeze({
  pending: '대기',
  ready: '시작 전',
  in_progress: '진행 중',
  blocked: '막힘',
  review: '검토 중',
  approval_pending: '승인 대기',
  completed: '완료',
  cancelled: '취소'
});

const SCOPE_DEFINITIONS = Object.freeze({
  building: BUILDING_ITEMS,
  staff: STAFF_ITEMS,
  task: TASK_ITEMS
});

/**
 * 화면 종류별 항목 생성기.
 * 같은 키(`progress`·`directive`·`results`)가 여러 화면에 있으므로, 항목 정의를 **화면 범위에서** 찾습니다.
 * (전역 목록에서 찾으면 건물의 `directive` 가 직원 메뉴 배분을 덮어씁니다.)
 */
function itemApi(scope) {
  const definitions = SCOPE_DEFINITIONS[scope];
  if (!definitions) throw new Error('UNKNOWN_ITEM_SCOPE');

  function item(key, state, value, extra = {}) {
    const definition = definitions.find(entry => entry.key === key);
    return Object.freeze({
      key,
      label: definition?.label ?? key,
      menu: definition?.menu ?? null,
      state,
      value: value ?? null,
      ...extra
    });
  }

  function emptyItem(key, state = ITEM_STATE.UNLINKED, note = null) {
    const label = state === ITEM_STATE.UNLINKED ? HONESTY.UNLINKED
      : state === ITEM_STATE.UNKNOWN ? HONESTY.UNKNOWN
        : state === ITEM_STATE.NOT_APPLICABLE ? HONESTY.NOT_APPLICABLE
          : HONESTY.EMPTY;
    return item(key, state, label, note ? { note } : {});
  }

  return { item, emptyItem };
}

function isoOrNull(value) {
  if (value == null) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

/** 진행률: 완료/전체(취소 제외) 업무 수. 업무가 0건이면 값을 만들지 않습니다. */
export function taskProgress(tasks) {
  const counted = tasks.filter(task => task.status !== 'cancelled');
  if (counted.length === 0) return { percent: null, done: 0, total: 0, basis: 'task_counts' };
  const done = counted.filter(task => task.status === 'completed').length;
  return {
    percent: Math.round((done / counted.length) * 100),
    done,
    total: counted.length,
    basis: 'task_counts'
  };
}

/** 업무가 속한 건물 — 명시 `buildingId` 우선, 없으면 담당 직원의 상주 건물. 제목 추론 없음. */
export function buildingOfTask(task) {
  if (!task) return null;
  const explicit = toContractBuildingId(task.buildingId);
  if (explicit) return explicit;
  const staff = staffMapping(task.assigneeId);
  return staff ? staff.buildingId : null;
}

export function createFunctionalData({
  office = null,
  dataSnapshot = null,
  investment = null,
  links = null,
  tokens = null,
  reports = null,
  departmentRouting = null,
  clock = () => Date.now()
} = {}) {
  if (typeof clock !== 'function') throw new Error('INVALID_CLOCK');

  const store = () => ({
    tasks: typeof office?.taskStore?.list === 'function' ? office.taskStore.list() : null,
    approvals: typeof office?.approvalStore?.list === 'function' ? office.approvalStore.list() : null,
    staff: typeof office?.staffStore?.list === 'function' ? office.staffStore.list() : null,
    activity: typeof office?.activityLog?.list === 'function' ? office.activityLog.list.bind(office.activityLog) : null
  });

  const buildings = listBuildings({ departmentRouting });

  function tasksOfBuilding(buildingId) {
    const tasks = store().tasks;
    if (tasks === null) return null;
    return tasks.filter(task => buildingOfTask(task) === buildingId);
  }

  function tasksOfStaff(staffId) {
    const tasks = store().tasks;
    if (tasks === null) return null;
    return tasks.filter(task => task.assigneeId === staffId);
  }

  function approvalsOfTaskIds(approvals, taskIds) {
    const ids = new Set(taskIds);
    return approvals.filter(approval => ids.has(approval.taskId));
  }

  function reportFor(scope) {
    if (!reports || typeof reports !== 'object') return null;
    const fn = scope.kind === 'building' ? reports.forBuilding : reports.forStaff;
    if (typeof fn !== 'function') return null;
    const list = fn.call(reports, scope.id);
    if (!Array.isArray(list) || list.length === 0) return null;
    return list.slice().sort((a, b) => (Date.parse(b.at ?? 0) - Date.parse(a.at ?? 0)))[0];
  }

  function resultsFor(scope) {
    if (!links || typeof links.artifacts !== 'function') return null;
    const list = links.artifacts(scope);
    return Array.isArray(list) ? list : [];
  }

  /* ---------------------------------------------------------------- *
   * 건물 — 공통 10항목
   * ---------------------------------------------------------------- */
  function buildBuildingView(buildingId) {
    const { item, emptyItem } = itemApi('building');
    const building = buildingById(buildingId, { departmentRouting });
    if (!building) return null;

    const snapshot = store();
    const tasks = tasksOfBuilding(building.id);
    const items = new Map();

    items.set('staff', tasks === null && building.residents.length === 0
      ? emptyItem('staff')
      : item('staff', ITEM_STATE.OK, building.residents.map(resident => ({
        staffId: resident.staffId,
        name: resident.name,
        role: resident.role,
        department: resident.department,
        executable: resident.executable
      })), {
        // 상주 직원이 없으면 '없음'이 아니라 '미연결'입니다(배치 정보는 씬 참조).
        note: building.residents.length === 0 ? 'resident_none' : null,
        rooms: building.rooms
      }));

    if (tasks === null) {
      items.set('in_progress', emptyItem('in_progress'));
      items.set('approval_pending', emptyItem('approval_pending'));
      items.set('completed', emptyItem('completed'));
      items.set('progress', emptyItem('progress'));
      items.set('deadlines', emptyItem('deadlines'));
    } else {
      const inProgress = tasks.filter(task => ACTIVE_STATUSES.has(task.status));
      items.set('in_progress', item('in_progress', inProgress.length ? ITEM_STATE.OK : ITEM_STATE.EMPTY,
        inProgress.map(task => ({ id: task.id, title: task.title, status: task.status, assigneeId: task.assigneeId })),
        { count: inProgress.length }));

      const approvals = snapshot.approvals;
      if (approvals === null) {
        items.set('approval_pending', emptyItem('approval_pending'));
      } else {
        const pending = approvalsOfTaskIds(approvals, tasks.map(task => task.id))
          .filter(approval => approval.status === 'pending');
        items.set('approval_pending', item('approval_pending', pending.length ? ITEM_STATE.OK : ITEM_STATE.EMPTY,
          pending.map(approval => ({ id: approval.id, taskId: approval.taskId, category: approval.category ?? null })),
          { count: pending.length }));
      }

      const completed = tasks.filter(task => task.status === 'completed');
      items.set('completed', item('completed', completed.length ? ITEM_STATE.OK : ITEM_STATE.EMPTY,
        completed.map(task => ({ id: task.id, title: task.title, completedAt: task.completedAt ?? null })),
        { count: completed.length }));

      const progress = taskProgress(tasks);
      items.set('progress', progress.percent === null
        ? emptyItem('progress', ITEM_STATE.EMPTY, 'no_tasks')
        : item('progress', ITEM_STATE.OK, progress.percent, { ...progress }));

      const deadlines = tasks
        .filter(task => OPEN_STATUSES.has(task.status) && task.dueAt)
        .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt))
        .slice(0, 5)
        .map(task => ({ id: task.id, title: task.title, dueAt: task.dueAt, overdue: Date.parse(task.dueAt) < clock() }));
      items.set('deadlines', item('deadlines', deadlines.length ? ITEM_STATE.OK : ITEM_STATE.EMPTY, deadlines,
        { count: deadlines.length }));
    }

    const recent = reportFor({ kind: 'building', id: building.id });
    items.set('recent_report', recent
      ? item('recent_report', ITEM_STATE.OK, recent)
      : emptyItem('recent_report'));

    const results = resultsFor({ kind: 'building', id: building.id });
    if (results === null) items.set('results', emptyItem('results'));
    else items.set('results', item('results', results.length ? ITEM_STATE.OK : ITEM_STATE.EMPTY, results));

    items.set('performance', building.performanceApplicable
      ? performanceItem(building)
      : emptyItem('performance', ITEM_STATE.NOT_APPLICABLE, 'NO_PERFORMANCE_LINK'));

    items.set('directive', building.directive.kind === 'none'
      ? item('directive', ITEM_STATE.EMPTY, building.directive, { note: 'no_resident_staff' })
      : item('directive', ITEM_STATE.OK, building.directive));

    return Object.freeze({
      kind: 'building',
      id: building.id,
      title: building.name,
      subtitle: `${building.en} · ${building.zone}`,
      accent: building.accent,
      description: building.description,
      tags: building.tags,
      menus: building.menus,
      items: BUILDING_ITEMS.map(definition => items.get(definition.key)),
      summary: {
        staffCount: building.residents.length,
        openTasks: tasks === null ? null : tasks.filter(task => OPEN_STATUSES.has(task.status)).length,
        progressPercent: tasks === null ? null : taskProgress(tasks).percent,
        performanceApplicable: building.performanceApplicable
      },
      flags: {
        privateArea: building.isPrivateArea,
        dataConnected: Boolean(dataSnapshot),
        officeConnected: tasks !== null
      },
      checkedAt: new Date(clock()).toISOString()
    });
  }

  function performanceItem(building) {
    const { item, emptyItem } = itemApi('building');
    if (!dataSnapshot || !Array.isArray(dataSnapshot.metrics)) {
      return emptyItem('performance');
    }
    const sources = new Set(building.dataModules);
    const metrics = dataSnapshot.metrics.filter(metric => sources.has(metric.sourceId));
    if (metrics.length === 0) return emptyItem('performance', ITEM_STATE.UNKNOWN, 'NO_METRIC_FOR_MODULE');
    return item('performance', ITEM_STATE.OK, metrics.map(metric => ({
      sourceId: metric.sourceId,
      metric: metric.metric,
      value: metric.value,
      unit: metric.unit,
      period: metric.period ?? null,
      sourceObservedAt: metric.sourceObservedAt ?? null
    })), {
      connection: dataSnapshot.connection?.status ?? null,
      checkedAt: dataSnapshot.connection?.checkedAt ?? null
    });
  }

  /* ---------------------------------------------------------------- *
   * 직원 — 4메뉴 · 13항목
   * ---------------------------------------------------------------- */
  function buildStaffView(staffId) {
    const { item, emptyItem } = itemApi('staff');
    const entry = STAFF_BY_ID.get(staffId) ?? STAFF_BY_ID.get(staffMapping(staffId)?.contractId ?? '');
    if (!entry) return null;
    const snapshot = store();
    const record = (snapshot.staff ?? []).find(row => row.id === entry.contractId) ?? null;
    const tasks = tasksOfStaff(entry.contractId);
    const items = new Map();

    items.set('identity', item('identity', ITEM_STATE.OK, {
      name: entry.name,
      role: entry.role,
      kind: entry.kind,
      kindLabel: entry.kind === 'reserved' ? '예약(자문)' : entry.kind === 'scene_only' ? '화면 전용' : '실행 직원'
    }));

    items.set('department', item('department', ITEM_STATE.OK, { department: entry.department, buildingId: entry.buildingId }));

    const reportedBuilding = record?.reportedBuildingId ? buildingMapping(record.reportedBuildingId) : null;
    items.set('location', reportedBuilding
      ? item('location', ITEM_STATE.OK, { buildingId: reportedBuilding.contractId, name: reportedBuilding.name, source: record.source ?? null, reportedAt: record.lastReportedAt ?? null })
      : emptyItem('location', ITEM_STATE.UNKNOWN, 'NO_LOCATION_REPORT'));

    if (!record) {
      items.set('status', emptyItem('status'));
    } else if (record.effectiveStatus === 'unknown' || record.isStale === true) {
      items.set('status', emptyItem('status', ITEM_STATE.UNKNOWN, record.isStale ? 'STALE_REPORT' : 'NO_REPORT'));
    } else {
      items.set('status', item('status', ITEM_STATE.OK, {
        status: record.effectiveStatus,
        label: STATUS_LABELS[record.effectiveStatus] ?? record.effectiveStatus,
        reportedAt: record.lastReportedAt ?? null,
        source: record.source ?? null
      }));
    }

    // 토큰: 제공자가 있을 때만. 없으면 숫자를 만들지 않습니다.
    const tokenInfo = typeof tokens?.forStaff === 'function' ? tokens.forStaff(entry.contractId) : null;
    items.set('tokens', tokenInfo && Number.isFinite(tokenInfo.used)
      ? item('tokens', ITEM_STATE.OK, {
        used: tokenInfo.used,
        limit: Number.isFinite(tokenInfo.limit) ? tokenInfo.limit : null,
        remaining: Number.isFinite(tokenInfo.remaining) ? tokenInfo.remaining : null,
        unit: tokenInfo.unit ?? null,
        asOf: isoOrNull(tokenInfo.asOf),
        source: tokenInfo.source ?? null
      })
      : emptyItem('tokens'));

    if (tasks === null) {
      for (const key of ['active_tasks', 'progress', 'next_task', 'blockers']) items.set(key, emptyItem(key));
    } else {
      const active = tasks.filter(task => ACTIVE_STATUSES.has(task.status));
      items.set('active_tasks', item('active_tasks', active.length ? ITEM_STATE.OK : ITEM_STATE.EMPTY,
        active.map(task => ({ id: task.id, title: task.title, status: task.status, dueAt: task.dueAt ?? null })),
        { count: active.length }));

      const progress = taskProgress(tasks);
      items.set('progress', progress.percent === null
        ? emptyItem('progress', ITEM_STATE.EMPTY, 'no_tasks')
        : item('progress', ITEM_STATE.OK, progress.percent, { ...progress }));

      const next = tasks
        .filter(task => OPEN_STATUSES.has(task.status) && task.dueAt)
        .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt))[0] ?? null;
      items.set('next_task', next
        ? item('next_task', ITEM_STATE.OK, { id: next.id, title: next.title, dueAt: next.dueAt, status: next.status })
        : emptyItem('next_task', ITEM_STATE.EMPTY, 'no_scheduled_task'));

      const approvals = snapshot.approvals;
      const blocked = tasks.filter(task => task.status === 'blocked');
      if (approvals === null) {
        items.set('blockers', emptyItem('blockers'));
      } else {
        const pending = approvals.filter(approval => approval.status === 'pending' &&
          (approval.requestedBy === entry.contractId || tasks.some(task => task.id === approval.taskId)));
        items.set('blockers', item('blockers', (pending.length || blocked.length) ? ITEM_STATE.OK : ITEM_STATE.EMPTY, {
          pendingApprovals: pending.map(approval => ({ id: approval.id, taskId: approval.taskId, category: approval.category ?? null })),
          blockedTasks: blocked.map(task => ({ id: task.id, title: task.title }))
        }, { count: pending.length + blocked.length }));
      }
    }

    items.set('directive', entry.kind === 'reserved'
      ? item('directive', ITEM_STATE.EMPTY, { kind: 'reserved', staffId: entry.contractId }, { note: 'RESERVED_NO_EXECUTION' })
      : item('directive', ITEM_STATE.OK, { kind: 'staff', staffId: entry.contractId }));

    const recent = reportFor({ kind: 'staff', id: entry.contractId });
    items.set('recent_report', recent ? item('recent_report', ITEM_STATE.OK, recent) : emptyItem('recent_report'));

    const results = resultsFor({ kind: 'staff', id: entry.contractId });
    if (results === null) items.set('results', emptyItem('results'));
    else items.set('results', item('results', results.length ? ITEM_STATE.OK : ITEM_STATE.EMPTY, results));

    const activity = snapshot.activity;
    if (activity === null || tasks === null) {
      items.set('history', emptyItem('history'));
    } else {
      const records = activity({ staffId: entry.contractId }).slice(0, 10).map(record => ({
        type: record.type,
        taskId: record.taskId ?? null,
        occurredAt: record.occurredAt
      }));
      const completed = tasks.filter(task => task.status === 'completed')
        .sort((a, b) => Date.parse(b.completedAt ?? 0) - Date.parse(a.completedAt ?? 0))
        .slice(0, 5)
        .map(task => ({ id: task.id, title: task.title, completedAt: task.completedAt ?? null }));
      items.set('history', (records.length || completed.length)
        ? item('history', ITEM_STATE.OK, { activity: records, completedTasks: completed })
        : emptyItem('history', ITEM_STATE.EMPTY, 'no_history'));
    }

    return Object.freeze({
      kind: 'staff',
      id: entry.contractId,
      title: `${entry.name} · ${entry.role}`,
      subtitle: entry.department,
      accent: null,
      menus: [{ id: 'profile', label: '프로필' }, { id: 'work', label: '업무' }, { id: 'reports', label: '보고' }, { id: 'history', label: '이력' }],
      items: STAFF_ITEMS.map(definition => items.get(definition.key)),
      flags: {
        officeConnected: tasks !== null,
        executable: entry.kind === 'staff',
        reserved: entry.kind === 'reserved',
        sceneOnly: entry.kind === 'scene_only',
        tokensConnected: Boolean(tokenInfo)
      },
      checkedAt: new Date(clock()).toISOString()
    });
  }

  /* ---------------------------------------------------------------- *
   * 업무 상세 — 고유 ID · 13항목
   * ---------------------------------------------------------------- */
  function buildTaskView(taskId) {
    const { item, emptyItem } = itemApi('task');
    const tasks = store().tasks;
    if (tasks === null) return { status: 'OFFICE_NOT_CONNECTED', task: null };
    const task = tasks.find(entry => entry.id === String(taskId));
    if (!task) return { status: 'TASK_NOT_FOUND', task: null };

    const snapshot = store();
    const assignee = STAFF_BY_ID.get(task.assigneeId) ?? null;
    const buildingId = buildingOfTask(task);
    const building = buildingId ? buildingMapping(buildingId) : null;
    const items = new Map();
    const approvals = (snapshot.approvals ?? []).filter(approval => approval.taskId === task.id);
    const pendingApproval = approvals.find(approval => approval.status === 'pending') ?? null;
    const decidedApproval = approvals
      .filter(approval => approval.status !== 'pending')
      .sort((a, b) => Date.parse(b.decidedAt ?? b.createdAt ?? 0) - Date.parse(a.decidedAt ?? a.createdAt ?? 0))[0] ?? null;

    items.set('id', item('id', ITEM_STATE.OK, task.id));
    items.set('title', item('title', ITEM_STATE.OK, task.title));
    items.set('description', task.description
      ? item('description', ITEM_STATE.OK, task.description)
      : emptyItem('description', ITEM_STATE.EMPTY, 'no_description'));
    items.set('assignee', assignee
      ? item('assignee', ITEM_STATE.OK, { staffId: assignee.contractId, name: assignee.name, role: assignee.role, department: assignee.department })
      : emptyItem('assignee', ITEM_STATE.UNKNOWN, 'UNKNOWN_ASSIGNEE'));
    items.set('building', building
      ? item('building', ITEM_STATE.OK, {
        buildingId: building.contractId,
        name: building.name,
        department: assignee?.department ?? null,
        classifiedBy: task.buildingId ? 'task.buildingId' : 'assignee_home_building'
      })
      : emptyItem('building', ITEM_STATE.UNKNOWN, 'NO_BUILDING_MAPPING'));
    items.set('status', item('status', ITEM_STATE.OK, { status: task.status, label: TASK_STATUS_LABELS[task.status] ?? task.status }));
    items.set('priority', item('priority', ITEM_STATE.OK, { priority: task.priority, label: PRIORITY_LABELS[task.priority] ?? task.priority }));
    items.set('due', task.dueAt
      ? item('due', ITEM_STATE.OK, { dueAt: task.dueAt, overdue: Date.parse(task.dueAt) < clock() && OPEN_STATUSES.has(task.status) })
      : emptyItem('due', ITEM_STATE.EMPTY, 'no_due'));
    // 업무 단위 진행률은 완료(100%) 아니면 만들지 않습니다.
    items.set('progress', task.status === 'completed'
      ? item('progress', ITEM_STATE.OK, 100, { basis: 'status', done: 1, total: 1 })
      : item('progress', ITEM_STATE.EMPTY, HONESTY.EMPTY, { note: 'completion_only', basis: 'status' }));
    items.set('goals', (task.goalIds ?? []).length
      ? item('goals', ITEM_STATE.OK, task.goalIds.map(goalId => ({ goalId })))
      : emptyItem('goals', ITEM_STATE.EMPTY, 'no_goal'));
    items.set('approval', pendingApproval
      ? item('approval', ITEM_STATE.OK, { status: 'pending', id: pendingApproval.id, category: pendingApproval.category ?? null })
      : decidedApproval
        ? item('approval', ITEM_STATE.OK, { status: decidedApproval.status, id: decidedApproval.id, decidedAt: decidedApproval.decidedAt ?? null })
        : emptyItem('approval', ITEM_STATE.EMPTY, 'no_approval'));
    const evidence = evidenceArtifacts(task.evidenceRefs);
    const linked = resultsFor({ kind: 'task', id: task.id });
    const artifacts = [...evidence, ...(linked ?? [])];
    items.set('results', artifacts.length
      ? item('results', ITEM_STATE.OK, artifacts)
      : emptyItem('results', linked === null ? ITEM_STATE.UNLINKED : ITEM_STATE.EMPTY, linked === null ? 'NO_LINK_REGISTRY' : 'no_result'));
    const history = (Array.isArray(task.history) ? task.history : []).slice().reverse().slice(0, 12)
      .map(entry => ({ from: entry.from ?? null, to: entry.to, at: entry.timestamp ?? null }));
    items.set('history', history.length
      ? item('history', ITEM_STATE.OK, history)
      : emptyItem('history', ITEM_STATE.EMPTY, 'no_history'));

    return {
      status: 'OK',
      task: Object.freeze({
        kind: 'task',
        id: task.id,
        title: task.title,
        subtitle: `${TASK_STATUS_LABELS[task.status] ?? task.status} · ${assignee?.name ?? '담당 미확인'}`,
        items: TASK_ITEMS.map(definition => items.get(definition.key)),
        raw: {
          id: task.id,
          assigneeId: task.assigneeId,
          status: task.status,
          priority: task.priority,
          dueAt: task.dueAt ?? null,
          goalIds: [...(task.goalIds ?? [])]
        },
        flags: { officeConnected: true, privateArea: buildingId === 'lifehouse' || buildingId === 'investment' || buildingId === 'revenue' },
        checkedAt: new Date(clock()).toISOString()
      })
    };
  }

  /* ---------------------------------------------------------------- *
   * 목록 — 검색·직원 목록(패널 첫 화면)
   * ---------------------------------------------------------------- */
  function listStaff() {
    const records = store().staff ?? [];
    return STAFF_MAP.map(entry => {
      const record = records.find(row => row.id === entry.contractId) ?? null;
      return {
        staffId: entry.contractId,
        name: entry.name,
        role: entry.role,
        department: entry.department,
        buildingId: entry.buildingId,
        kind: entry.kind,
        status: record && record.effectiveStatus !== 'unknown' && record.isStale !== true
          ? record.effectiveStatus : null,
        statusLabel: record && record.effectiveStatus !== 'unknown' && record.isStale !== true
          ? STATUS_LABELS[record.effectiveStatus] ?? record.effectiveStatus : HONESTY.UNKNOWN
      };
    });
  }

  function investmentView() {
    if (!investment || typeof investment.getOverview !== 'function') {
      return { status: 'NOT_CONNECTED', dataMode: null, approved: false };
    }
    return investment.getOverview();
  }

  return Object.freeze({
    buildings,
    listBuildings: () => buildings,
    listStaff,
    buildingView: buildBuildingView,
    staffView: buildStaffView,
    taskView: buildTaskView,
    investmentView,
    buildingOfTask,
    taskProgress
  });
}

/** 화면에서 쓰는 상태 이름(직원 상태 계약 그대로). */
export const STAFF_STATUS_EXPORT = Object.freeze({ ...STATUS_LABELS });
export { staffKind };
