/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 통합 업무 지시 · 승인 (기존 Office 재사용)
 */
import assert from 'node:assert/strict';

import { createDirectiveBridge, DIRECTIVE_SCOPE, DIRECTIVE_RESULT } from '../../integration/functional-upgrade/directives/directive-bridge.mjs';
import { createTaskStore } from '../../modules/office/tasks.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const clock = () => Date.parse('2026-12-02T00:10:00+09:00');

function office() {
  const taskStore = createTaskStore({ clock });
  return { taskStore };
}

test('DR-01 건물 → 부서 자동 선택 (상주 실행 직원의 부서)', () => {
  const bridge = createDirectiveBridge({ office: office(), clock });
  const hq = bridge.resolve({ scope: DIRECTIVE_SCOPE.BUILDING, id: 'hq' });
  assert.equal(hq.kind, 'department');
  // VILLAGE-V1.1-P — 지시 대상 부서에는 운영지원실(뭉치)이 포함되지만,
  // Office 업무 스토어의 배정 가능 직원은 계약 그대로 곰뎅뿐이다(뭉치는 scene_only).
  assert.deepEqual(hq.departments.sort(), ['경영총괄실', '운영지원실'].sort());
  assert.deepEqual(hq.staffIds.sort(), ['gomdeng']);
  const automation = bridge.resolve({ scope: DIRECTIVE_SCOPE.BUILDING, id: 'automation' });
  assert.deepEqual(automation.staffIds, ['kkomi']);
  assert.equal(bridge.resolve({ scope: DIRECTIVE_SCOPE.BUILDING, id: 'life' }).kind, 'none', '3D ID life 도 흡수');
});

test('DR-02 캐릭터(직원) → 그 직원, 예약 직원은 거절', () => {
  const bridge = createDirectiveBridge({ office: office(), clock });
  const staff = bridge.resolve({ scope: DIRECTIVE_SCOPE.STAFF, id: 'kkoomi' });
  assert.equal(staff.kind, 'staff');
  assert.deepEqual(staff.staffIds, ['kkomi'], '화면 ID kkoomi → 계약 kkomi');
  const buffett = bridge.resolve({ scope: DIRECTIVE_SCOPE.STAFF, id: 'buffett' });
  assert.equal(buffett.kind, 'none');
  assert.equal(buffett.reason, 'NO_EXECUTION_PERMISSION');
  assert.equal(bridge.resolve({ scope: DIRECTIVE_SCOPE.STAFF, id: 'nobody' }).reason, 'UNKNOWN_STAFF');
});

test('DR-03 AI 직원관리 → 전체 / 부서 / 직원 선택', () => {
  const bridge = createDirectiveBridge({ office: office(), clock });
  const all = bridge.resolve({ scope: DIRECTIVE_SCOPE.AI_STAFF_MANAGEMENT, menuSelection: 'all' });
  assert.deepEqual(all.staffIds.sort(), ['chatty', 'gomdeng', 'kkomi', 'porori'].sort());
  const department = bridge.resolve({ scope: DIRECTIVE_SCOPE.AI_STAFF_MANAGEMENT, menuSelection: { departments: ['콘텐츠사업부'] } });
  assert.deepEqual(department.staffIds, ['porori']);
  const selection = bridge.resolve({ scope: DIRECTIVE_SCOPE.AI_STAFF_MANAGEMENT, menuSelection: { staffIds: ['kkomi', 'buffett', 'kkoomi'] } });
  assert.deepEqual(selection.staffIds, ['kkomi'], '예약 직원은 선택에서도 빠집니다');
  assert.equal(bridge.resolve({ scope: DIRECTIVE_SCOPE.AI_STAFF_MANAGEMENT, menuSelection: { staffIds: ['buffett'] } }).reason, 'NO_EXECUTABLE_SELECTION');
  assert.equal(bridge.resolve({ scope: DIRECTIVE_SCOPE.AI_STAFF_MANAGEMENT, menuSelection: {} }).reason, 'NO_SELECTION');
});

test('DR-04 지시는 기존 업무 스토어에 실제로 만들어지고 executed=true', () => {
  const stores = office();
  const bridge = createDirectiveBridge({ office: stores, clock });
  const result = bridge.submit({ scope: DIRECTIVE_SCOPE.BUILDING, id: 'hq', title: '예시 — 주간 보고 정리', description: '패널에서 보낸 지시' });
  assert.equal(result.status, DIRECTIVE_RESULT.CREATED);
  assert.equal(result.executed, true);
  // VILLAGE-V1.1-P — hq 의 Office 배정 가능 직원은 곰뎅 한 명(채티 미연결 · 뭉치 scene_only).
  assert.equal(result.created.length, 1);
  const tasks = stores.taskStore.list();
  assert.equal(tasks.length, 1);
  assert.deepEqual(tasks.map(task => task.assigneeId).sort(), ['gomdeng']);
  assert.equal(tasks[0].status, 'pending');
  assert.equal(tasks[0].title, '예시 — 주간 보고 정리');
  assert.equal(bridge.events().length, 1);
});

test('DR-05 스토어가 없으면 아무것도 만들지 않고 실행 완료로 표시하지 않는다', () => {
  const bridge = createDirectiveBridge({ clock });
  const result = bridge.submit({ scope: DIRECTIVE_SCOPE.STAFF, id: 'kkomi', title: '예시 지시' });
  assert.equal(result.status, DIRECTIVE_RESULT.NOT_WIRED);
  assert.equal(result.executed, false);
  assert.deepEqual(result.created, []);
  assert.equal(result.reason, 'OFFICE_TASK_STORE_NOT_CONNECTED');
  assert.deepEqual(bridge.events(), []);
});

test('DR-06 대상이 없거나 제목이 없으면 거절한다', () => {
  const bridge = createDirectiveBridge({ office: office(), clock });
  const noTarget = bridge.submit({ scope: DIRECTIVE_SCOPE.STAFF, id: 'buffett', title: '예시' });
  assert.equal(noTarget.status, DIRECTIVE_RESULT.REFUSED);
  assert.equal(noTarget.executed, false);
  const noTitle = bridge.submit({ scope: DIRECTIVE_SCOPE.STAFF, id: 'kkomi', title: '   ' });
  assert.equal(noTitle.reason, 'TITLE_REQUIRED');
  const cafe = bridge.submit({ scope: DIRECTIVE_SCOPE.BUILDING, id: 'cafe', title: '예시' });
  assert.equal(cafe.reason, 'NO_RESIDENT_STAFF');
});

test('DR-07 승인·인수인계는 연결되어 있지 않으면 미연결로 남는다', () => {
  const bridge = createDirectiveBridge({ office: office(), clock });
  assert.equal(bridge.requestApproval({ taskId: 'x', requestedBy: 'kkomi' }).status, DIRECTIVE_RESULT.NOT_WIRED);
  assert.equal(bridge.handoff({ taskId: 'x', fromStaffId: 'kkomi', toStaffId: 'porori' }).status, DIRECTIVE_RESULT.NOT_WIRED);
  assert.deepEqual(bridge.capabilities, { taskStore: true, approvalStore: false, handoffStore: false });
});

test('DR-08 스토어 오류는 실행으로 세지 않고 errors 에 남긴다', () => {
  const broken = { taskStore: { create: () => { throw new Error('INVALID_ASSIGNEE'); } } };
  const bridge = createDirectiveBridge({ office: broken, clock });
  const result = bridge.submit({ scope: DIRECTIVE_SCOPE.STAFF, id: 'kkomi', title: '예시 지시' });
  assert.equal(result.status, DIRECTIVE_RESULT.STORE_ERROR);
  assert.equal(result.executed, false);
  assert.equal(result.errors[0].code, 'INVALID_ASSIGNEE');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`VILLAGE-FUNCTIONAL-DIRECTIVES: ALL ${count} TEST GROUPS PASSED`);
