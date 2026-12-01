/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 직원 프로필 (4메뉴 · 13항목)
 */
import assert from 'node:assert/strict';

import { createFunctionalData } from '../../integration/functional-upgrade/compose/office-compose.mjs';
import { STAFF_ITEMS, STAFF_MENUS, ITEM_STATE } from '../../integration/functional-upgrade/catalog/items.mjs';
import { groupStaffItems, inspectStaffView, missingStaffItems } from '../../integration/functional-upgrade/staff/staff-profile.mjs';
import { STAFF_MAP } from '../../integration/contract/mapping.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const CLOCK = Date.parse('2026-12-02T00:10:00+09:00');
const clock = () => CLOCK;

const task = over => ({
  id: 't', title: '업무', description: '', assigneeId: 'kkomi', projectId: 'ai-village', goalIds: [],
  priority: 'normal', status: 'in_progress', dueAt: null, createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T01:00:00.000Z', completedAt: null, evidenceRefs: [], history: [], ...over
});

function office({ tasks = [], staff = [], approvals = [], activity = [] } = {}) {
  return {
    taskStore: { list: () => tasks },
    approvalStore: { list: () => approvals },
    staffStore: { list: () => staff },
    activityLog: { list: filters => activity.filter(item => !filters?.staffId || item.staffId === filters.staffId) }
  };
}

const healthyStaff = [
  { id: 'kkomi', name: '꼬미', department: '콘텐츠마케팅부', effectiveStatus: 'working', statusLabel: '업무 중', isStale: false, reportedBuildingId: 'automation', lastReportedAt: '2026-12-01T08:55:00.000Z', source: 'agent_report' },
  { id: 'porori', name: '포로리', department: '콘텐츠사업부', effectiveStatus: 'unknown', statusLabel: '상태 미확인', isStale: true, reportedBuildingId: null, lastReportedAt: null, source: null }
];

test('ST-01 직원은 6명이고 실행 4 · 화면 전용 1 · 예약 1 이다', () => {
  const data = createFunctionalData({ office: office(), clock });
  const list = data.listStaff();
  assert.equal(list.length, 6);
  assert.equal(list.filter(person => person.kind === 'staff').length, 4);
  assert.equal(list.find(person => person.staffId === 'mungchi').kind, 'scene_only');
  assert.equal(list.find(person => person.staffId === 'buffett').kind, 'reserved');
});

test('ST-02 4메뉴 · 13항목이 빠짐없이 나오고 메뉴 배분이 맞다', () => {
  const data = createFunctionalData({ office: office({ tasks: [task({})], staff: healthyStaff }), clock });
  const view = data.staffView('kkomi');
  assert.equal(view.menus.length, 4);
  assert.deepEqual(view.menus.map(menu => menu.id), STAFF_MENUS.map(menu => menu.id));
  assert.equal(view.items.length, 13);
  assert.deepEqual(view.items.map(item => item.key), STAFF_ITEMS.map(item => item.key));
  const groups = groupStaffItems(view);
  assert.deepEqual(Object.keys(groups), ['profile', 'work', 'reports', 'history']);
  assert.equal(groups.profile.length + groups.work.length + groups.reports.length + groups.history.length, 13);
  assert.deepEqual(missingStaffItems(view), []);
  assert.equal(inspectStaffView(view, { tokensConnected: false }).ok, true);
});

test('ST-03 값이 없으면 미연결·미확인·— 이고 토큰은 추정하지 않는다', () => {
  const data = createFunctionalData({ office: office({ tasks: [], staff: healthyStaff }), clock });
  const view = data.staffView('porori');
  const byKey = new Map(view.items.map(item => [item.key, item]));
  assert.equal(byKey.get('status').state, ITEM_STATE.UNKNOWN, 'stale 보고는 미확인');
  assert.equal(byKey.get('location').state, ITEM_STATE.UNKNOWN);
  assert.equal(byKey.get('tokens').state, ITEM_STATE.UNLINKED, '토큰 provider 없으면 미연결');
  assert.equal(byKey.get('tokens').value, '미연결');
  assert.equal(byKey.get('recent_report').state, ITEM_STATE.UNLINKED);
  assert.equal(byKey.get('results').state, ITEM_STATE.UNLINKED);
  assert.equal(byKey.get('history').state, ITEM_STATE.EMPTY);
});

test('ST-04 토큰은 provider 가 준 값만 표시하고 추정 검사를 통과한다', () => {
  const tokens = { forStaff: id => (id === 'kkomi' ? { used: 120000, limit: 200000, remaining: 80000, unit: 'token', asOf: '2026-12-01T08:00:00.000Z', source: 'demo_provider' } : null) };
  const data = createFunctionalData({ office: office({ staff: healthyStaff }), tokens, clock });
  const view = data.staffView('kkomi');
  const item = view.items.find(entry => entry.key === 'tokens');
  assert.equal(item.state, ITEM_STATE.OK);
  assert.equal(item.value.remaining, 80000);
  const porori = data.staffView('porori').items.find(entry => entry.key === 'tokens');
  assert.equal(porori.state, ITEM_STATE.UNLINKED, 'provider 가 없으면 미연결');
  assert.equal(inspectStaffView(view, { tokensConnected: true }).ok, true);
  const faked = { ...view, items: view.items.map(entry => (entry.key === 'tokens' ? { ...entry, state: ITEM_STATE.OK } : entry)) };
  assert.equal(inspectStaffView(faked, { tokensConnected: false }).issues.includes('TOKENS_WITHOUT_PROVIDER'), true);
});

test('ST-05 현재 위치·상태·진행·다음 업무·병목을 실제 기록에서만 낸다', () => {
  const tasks = [
    task({ id: 't-1', assigneeId: 'kkomi', status: 'in_progress', dueAt: '2026-12-05T00:00:00.000Z' }),
    task({ id: 't-2', assigneeId: 'kkomi', status: 'blocked', dueAt: '2026-12-03T00:00:00.000Z' }),
    task({ id: 't-3', assigneeId: 'kkomi', status: 'completed', completedAt: '2026-12-01T03:00:00.000Z' })
  ];
  const data = createFunctionalData({
    office: office({ tasks, staff: healthyStaff, approvals: [{ id: 'a', taskId: 't-2', status: 'pending', requestedBy: 'kkomi' }], activity: [{ type: 'task.status_changed', staffId: 'kkomi', taskId: 't-1', occurredAt: '2026-12-01T04:00:00.000Z' }] }),
    clock
  });
  const view = data.staffView('kkomi');
  const byKey = new Map(view.items.map(item => [item.key, item]));
  assert.equal(byKey.get('location').value.name, '자동화 스튜디오');
  assert.equal(byKey.get('status').value.status, 'working');
  assert.equal(byKey.get('active_tasks').count, 2);
  assert.equal(byKey.get('progress').value, 33);
  assert.equal(byKey.get('next_task').value.id, 't-2', '마감이 가장 이른 업무');
  assert.equal(byKey.get('blockers').value.pendingApprovals.length, 1);
  assert.equal(byKey.get('blockers').value.blockedTasks.length, 1);
  assert.equal(byKey.get('history').state, ITEM_STATE.OK);
});

test('ST-06 예약 직원(버핏)은 실행 지시를 받지 않는다', () => {
  const data = createFunctionalData({ office: office({ staff: [] }), clock });
  const view = data.staffView('buffett');
  assert.equal(view.flags.reserved, true);
  assert.equal(view.flags.executable, false);
  const directive = view.items.find(item => item.key === 'directive');
  assert.equal(directive.state, ITEM_STATE.EMPTY);
  assert.equal(directive.note, 'RESERVED_NO_EXECUTION');
});

test('ST-07 직원 ID 별칭(chati/kkoomi)을 계약 ID 로 흡수한다', () => {
  const data = createFunctionalData({ office: office({ staff: healthyStaff }), clock });
  const alias = data.staffView('kkoomi');
  assert.equal(alias.id, 'kkomi');
  assert.equal(alias.title.startsWith('꼬미'), true);
  assert.equal(data.staffView('nobody'), null);
});

test('ST-08 역할·직급·부서 계약은 STAFF_MAP 그대로다', () => {
  const data = createFunctionalData({ office: office({ staff: healthyStaff }), clock });
  for (const entry of STAFF_MAP) {
    const view = data.staffView(entry.contractId);
    const identity = view.items.find(item => item.key === 'identity').value;
    const department = view.items.find(item => item.key === 'department').value;
    assert.equal(identity.name, entry.name);
    assert.equal(identity.role, entry.role);
    assert.equal(department.department, entry.department);
    assert.equal(department.buildingId, entry.buildingId);
  }
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`VILLAGE-FUNCTIONAL-STAFF: ALL ${count} TEST GROUPS PASSED`);
