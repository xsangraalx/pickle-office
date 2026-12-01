/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 업무 지시·승인 연결 (기존 Office 재사용)
 *
 * **새 지시 엔진을 만들지 않습니다.** 실제 쓰기는 Office 의 `taskStore.create` ·
 * `approvalStore.request/decide` · `handoffStore` 가 그대로 합니다. 이 모듈은 세 가지만 합니다.
 *   1) 대상 자동 선택: 건물 → 부서 / 캐릭터(직원) → 직원 / AI 직원관리 → 전체·부서·직원
 *   2) 기존 스토어로 넘기기(권한·전이 규칙은 스토어가 판단)
 *   3) **미연결이면 실행 완료로 표시하지 않기** (`created` 가 비면 `executed:false`)
 *
 * `buffett`(예약) · `mungchi`(화면 전용)는 업무 배정 대상이 아닙니다. Office 규칙 그대로입니다.
 */

import { STAFF_MAP, staffMapping } from '../../contract/mapping.mjs';
import { toContractBuildingId } from '../../../contracts/shared-contract.mjs';
import { homeStaffOf, directiveTargetOf } from '../catalog/buildings.mjs';

export const DIRECTIVE_SCOPE = Object.freeze({
  BUILDING: 'building',
  STAFF: 'staff',
  DEPARTMENT: 'department',
  ALL: 'all',
  AI_STAFF_MANAGEMENT: 'ai_staff_management'
});

export const DIRECTIVE_RESULT = Object.freeze({
  CREATED: 'created',
  REFUSED: 'refused',
  NOT_WIRED: 'not_wired',
  STORE_ERROR: 'store_error'
});

const EXECUTABLE = STAFF_MAP.filter(entry => entry.kind === 'staff');

function executableStaffIds(staffIds) {
  const allowed = new Set(EXECUTABLE.map(entry => entry.contractId));
  return [...new Set((Array.isArray(staffIds) ? staffIds : []).map(id => staffMapping(id)?.contractId).filter(id => id && allowed.has(id)))];
}

export function createDirectiveBridge({ office = null, departmentRouting = null, clock = () => Date.now() } = {}) {
  const events = [];

  function staffStoreReady() {
    return typeof office?.taskStore?.create === 'function';
  }

  function resolve({ scope = DIRECTIVE_SCOPE.BUILDING, id = null, menuSelection = 'all' } = {}) {
    if (scope === DIRECTIVE_SCOPE.BUILDING) {
      const buildingId = toContractBuildingId(id);
      if (!buildingId) return { kind: 'none', reason: 'UNKNOWN_BUILDING', staffIds: [], departments: [] };
      const target = directiveTargetOf(buildingId, departmentRouting);
      if (target.kind === 'department') {
        const staffIds = EXECUTABLE.filter(entry => target.departments.includes(entry.department)).map(entry => entry.contractId);
        return { kind: 'department', departments: target.departments, staffIds, buildingId, source: target.source };
      }
      return { kind: 'none', reason: target.reason ?? 'NO_RESIDENT_STAFF', buildingId, staffIds: [], departments: [] };
    }

    if (scope === DIRECTIVE_SCOPE.STAFF) {
      const staff = staffMapping(id);
      if (!staff) return { kind: 'none', reason: 'UNKNOWN_STAFF', staffIds: [], departments: [] };
      if (staff.kind !== 'staff') {
        return { kind: 'none', reason: 'NO_EXECUTION_PERMISSION', staffId: staff.contractId, staffIds: [], departments: [] };
      }
      return { kind: 'staff', staffIds: [staff.contractId], departments: [staff.department], source: 'staff_mapping' };
    }

    if (scope === DIRECTIVE_SCOPE.DEPARTMENT) {
      const departments = Array.isArray(id) ? id : [id];
      const staffIds = EXECUTABLE.filter(entry => departments.includes(entry.department)).map(entry => entry.contractId);
      return staffIds.length
        ? { kind: 'department', departments, staffIds, source: 'department_filter' }
        : { kind: 'none', reason: 'NO_STAFF_IN_DEPARTMENT', staffIds: [], departments };
    }

    if (scope === DIRECTIVE_SCOPE.AI_STAFF_MANAGEMENT) {
      // AI 직원관리 — 전체 / 부서 / 직원 중 고른 값만 씁니다.
      if (menuSelection === 'all') return { kind: 'all', staffIds: EXECUTABLE.map(entry => entry.contractId), departments: [], source: 'ai_staff_all' };
      if (Array.isArray(menuSelection?.staffIds)) {
        const staffIds = executableStaffIds(menuSelection.staffIds);
        return staffIds.length
          ? { kind: 'staff', staffIds, departments: [], source: 'ai_staff_selection' }
          : { kind: 'none', reason: 'NO_EXECUTABLE_SELECTION', staffIds: [], departments: [] };
      }
      if (Array.isArray(menuSelection?.departments)) {
        return resolve({ scope: DIRECTIVE_SCOPE.DEPARTMENT, id: menuSelection.departments });
      }
      return { kind: 'none', reason: 'NO_SELECTION', staffIds: [], departments: [] };
    }

    return { kind: 'none', reason: 'UNKNOWN_SCOPE', staffIds: [], departments: [] };
  }

  /**
   * 기존 Office 업무 스토어로 지시를 넘깁니다.
   * 스토어가 없거나 대상이 없으면 **아무것도 만들지 않고** 실행 완료로도 표시하지 않습니다.
   */
  function submit({ scope, id, menuSelection, title, description = '', priority = 'normal', dueAt = null } = {}) {
    const cleanTitle = String(title ?? '').trim();
    const target = resolve({ scope, id, menuSelection });
    const base = { target, title: cleanTitle, requestedAt: new Date(clock()).toISOString() };

    if (!cleanTitle) {
      return { ...base, status: DIRECTIVE_RESULT.REFUSED, executed: false, reason: 'TITLE_REQUIRED', created: [] };
    }
    if (target.kind === 'none' || target.staffIds.length === 0) {
      return { ...base, status: DIRECTIVE_RESULT.REFUSED, executed: false, reason: target.reason ?? 'NO_TARGET', created: [] };
    }
    if (!staffStoreReady()) {
      return { ...base, status: DIRECTIVE_RESULT.NOT_WIRED, executed: false, reason: 'OFFICE_TASK_STORE_NOT_CONNECTED', created: [] };
    }

    const created = [];
    const errors = [];
    for (const staffId of target.staffIds) {
      try {
        const task = office.taskStore.create({ title: cleanTitle, description, assigneeId: staffId, priority, dueAt });
        created.push({ taskId: task.id, staffId: task.assigneeId, status: task.status });
      } catch (error) {
        errors.push({ staffId, code: typeof error?.message === 'string' ? error.message : 'STORE_ERROR' });
      }
    }

    const result = {
      ...base,
      status: created.length > 0 ? DIRECTIVE_RESULT.CREATED : DIRECTIVE_RESULT.STORE_ERROR,
      // 만들어졌을 때만 실행으로 셉니다. 실패한 직원은 errors 에 남습니다.
      executed: created.length > 0,
      created,
      errors
    };
    events.push(Object.freeze({ type: 'directive.submitted', ...result }));
    return result;
  }

  /** 승인 요청도 기존 승인 스토어를 그대로 씁니다(업무가 승인 대기 상태일 때만). */
  function requestApproval({ taskId, requestedBy, category = null, description = '' } = {}) {
    if (typeof office?.approvalStore?.request !== 'function') {
      return { status: DIRECTIVE_RESULT.NOT_WIRED, executed: false, reason: 'OFFICE_APPROVAL_STORE_NOT_CONNECTED' };
    }
    try {
      const approval = office.approvalStore.request({ taskId, requestedBy, ...(category ? { category } : {}), description });
      return { status: 'requested', executed: true, approval };
    } catch (error) {
      return { status: DIRECTIVE_RESULT.STORE_ERROR, executed: false, code: typeof error?.message === 'string' ? error.message : 'STORE_ERROR' };
    }
  }

  /** 반려·승인도 기존 `decide` 로만(권한 판정은 Office authorizer). */
  async function decide({ approvalId, status, note = '' } = {}) {
    if (typeof office?.approvalStore?.decide !== 'function') {
      return { status: DIRECTIVE_RESULT.NOT_WIRED, executed: false, reason: 'OFFICE_APPROVAL_STORE_NOT_CONNECTED' };
    }
    try {
      const approval = await office.approvalStore.decide(approvalId, { status, note });
      return { status: 'decided', executed: true, approval };
    } catch (error) {
      return { status: DIRECTIVE_RESULT.STORE_ERROR, executed: false, code: typeof error?.message === 'string' ? error.message : 'STORE_ERROR' };
    }
  }

  /** 인수인계도 기존 스토어가 있으면 그대로(없으면 미연결). */
  function handoff({ taskId, fromStaffId, toStaffId, reason = '' } = {}) {
    if (typeof office?.handoffStore?.request !== 'function') {
      return { status: DIRECTIVE_RESULT.NOT_WIRED, executed: false, reason: 'OFFICE_HANDOFF_STORE_NOT_CONNECTED' };
    }
    try {
      const record = office.handoffStore.request({ taskId, fromStaffId, toStaffId, reason });
      return { status: 'requested', executed: true, handoff: record };
    } catch (error) {
      return { status: DIRECTIVE_RESULT.STORE_ERROR, executed: false, code: typeof error?.message === 'string' ? error.message : 'STORE_ERROR' };
    }
  }

  return Object.freeze({
    resolve,
    submit,
    requestApproval,
    decide,
    handoff,
    events: () => events.map(event => ({ ...event })),
    capabilities: Object.freeze({
      taskStore: staffStoreReady(),
      approvalStore: typeof office?.approvalStore?.request === 'function',
      handoffStore: typeof office?.handoffStore?.request === 'function'
    }),
    homeStaffOf
  });
}
