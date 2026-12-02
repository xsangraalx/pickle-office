/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 건물별 업무 관리 (공통 10항목)
 */
import assert from 'node:assert/strict';

import { createFunctionalData, buildingOfTask, taskProgress } from '../../integration/functional-upgrade/compose/office-compose.mjs';
import { listBuildings, buildingById, directiveTargetOf, BUILDING_MENUS } from '../../integration/functional-upgrade/catalog/buildings.mjs';
import { BUILDING_ITEMS, ITEM_STATE } from '../../integration/functional-upgrade/catalog/items.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const CLOCK = Date.parse('2026-12-02T00:10:00+09:00');
const clock = () => CLOCK;

const task = over => ({
  id: 't',
  title: '업무',
  description: '',
  assigneeId: 'kkomi',
  projectId: 'ai-village',
  goalIds: [],
  priority: 'normal',
  status: 'in_progress',
  dueAt: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T01:00:00.000Z',
  completedAt: null,
  evidenceRefs: [],
  history: [],
  ...over
});

function office({ tasks = [], approvals = [] } = {}) {
  return {
    taskStore: { list: () => tasks },
    approvalStore: { list: () => approvals },
    staffStore: { list: () => [] },
    activityLog: { list: () => [] }
  };
}

test('BD-01 건물은 계약의 10개 그대로이고 이름이 요구사항과 같다', () => {
  const buildings = listBuildings();
  assert.equal(buildings.length, 10);
  assert.deepEqual(buildings.map(building => building.id), [
    'hq', 'meeting', 'poniq', 'automation', 'revenue', 'learning', 'investment', 'cafe', 'residence', 'lifehouse'
  ]);
  assert.deepEqual(buildings.map(building => building.name), [
    '본사 오피스', '회의센터', '포니크 사업관', '자동화 스튜디오', '수익관리센터',
    '러닝센터', '주식연구소', '카페 라운지', '기숙사', 'Life House'
  ]);
  for (const building of buildings) {
    assert.equal(building.menus.length, 4);
    assert.deepEqual(building.menus.map(menu => menu.id), BUILDING_MENUS.map(menu => menu.id));
  }
});

test('BD-02 모든 업무 건물이 공통 10항목을 같은 순서로 낸다', () => {
  const data = createFunctionalData({ office: office(), clock });
  for (const building of listBuildings()) {
    const view = data.buildingView(building.id);
    assert.ok(view, `${building.id} 뷰 없음`);
    assert.deepEqual(view.items.map(item => item.key), BUILDING_ITEMS.map(item => item.key));
    assert.equal(view.items.length, 10);
  }
  assert.equal(data.buildingView('unknown-building'), null, '없는 건물은 새로 만들지 않는다');
});

test('BD-03 카페·기숙사는 KPI·실적이 해당 없음이다', () => {
  const data = createFunctionalData({ office: office(), clock });
  for (const id of ['cafe', 'residence']) {
    const view = data.buildingView(id);
    const performance = view.items.find(item => item.key === 'performance');
    assert.equal(performance.state, ITEM_STATE.NOT_APPLICABLE, `${id} 실적`);
    assert.equal(performance.note, 'NO_PERFORMANCE_LINK');
    assert.equal(buildingById(id).performanceApplicable, false);
  }
  assert.equal(buildingById('hq').performanceApplicable, true);
});

test('BD-04 연결이 없으면 값 대신 미연결·미확인을 쓴다', () => {
  const data = createFunctionalData({ clock });
  const view = data.buildingView('automation');
  const byKey = new Map(view.items.map(item => [item.key, item]));
  for (const key of ['in_progress', 'approval_pending', 'completed', 'progress', 'deadlines']) {
    assert.notEqual(byKey.get(key).state, ITEM_STATE.OK, `${key} 에 값이 있으면 안 됩니다`);
  }
  assert.equal(byKey.get('recent_report').state, ITEM_STATE.UNLINKED);
  assert.equal(byKey.get('results').state, ITEM_STATE.UNLINKED);
  assert.equal(byKey.get('performance').state, ITEM_STATE.UNLINKED);
});

test('BD-05 업무는 담당 직원의 상주 건물로만 분류한다(제목 추론 금지)', () => {
  const stockish = task({ id: 't-1', title: '주식 수익률 정리', assigneeId: 'gomdeng' });
  assert.equal(buildingOfTask(stockish), 'hq', '제목에 주식이 있어도 주식연구소로 보내지 않습니다');
  const explicit = task({ id: 't-2', title: '업무', assigneeId: 'gomdeng', buildingId: 'investment' });
  assert.equal(buildingOfTask(explicit), 'investment', '명시된 buildingId 는 우선합니다');
  assert.equal(buildingOfTask(task({ assigneeId: 'mungchi' })), 'hq');
  assert.equal(buildingOfTask(task({ assigneeId: 'nobody' })), null);
});

test('BD-06 진행 중·승인 대기·완료·마감을 실제 업무에서 센다', () => {
  const tasks = [
    task({ id: 't-1', assigneeId: 'kkomi', status: 'in_progress', dueAt: '2026-12-03T00:00:00.000Z' }),
    task({ id: 't-2', assigneeId: 'kkomi', status: 'approval_pending' }),
    task({ id: 't-3', assigneeId: 'kkomi', status: 'completed', completedAt: '2026-12-01T02:00:00.000Z' }),
    task({ id: 't-4', assigneeId: 'chati', status: 'in_progress' }),
    task({ id: 't-5', assigneeId: 'kkomi', status: 'cancelled' })
  ];
  const data = createFunctionalData({
    office: office({
      tasks,
      approvals: [
        { id: 'a-1', taskId: 't-2', status: 'pending', category: 'task_completion' },
        { id: 'a-2', taskId: 't-3', status: 'approved' }
      ]
    }),
    clock
  });
  const view = data.buildingView('automation');
  const byKey = new Map(view.items.map(item => [item.key, item]));
  assert.equal(byKey.get('in_progress').count, 2, '진행 중 2건(kkomi)');
  assert.equal(byKey.get('approval_pending').count, 1);
  assert.equal(byKey.get('completed').count, 1);
  assert.equal(byKey.get('progress').value, 33, '완료 1 / 취소 제외 3');
  assert.equal(byKey.get('deadlines').count, 1);
  assert.equal(byKey.get('deadlines').value[0].overdue, false);
  assert.equal(view.summary.progressPercent, 33);
});

test('BD-07 업무가 없으면 진행률을 만들지 않는다(0% 아님)', () => {
  const data = createFunctionalData({ office: office(), clock });
  const view = data.buildingView('learning');
  const progress = view.items.find(item => item.key === 'progress');
  assert.equal(progress.state, ITEM_STATE.EMPTY);
  assert.equal(progress.note, 'no_tasks');
  assert.equal(taskProgress([]).percent, null);
});

test('BD-08 실적은 데이터 스냅샷의 지표만 쓰고 출처를 남긴다', () => {
  const snapshot = {
    connection: { status: 'connected', checkedAt: '2026-12-01T12:00:00.000Z' },
    metrics: [
      { scope: 'business', sourceId: 'kpi', metric: 'tasks_done', value: 12, unit: 'count', period: '2026-11', sourceObservedAt: '2026-12-01T12:00:00.000Z' },
      { scope: 'business', sourceId: 'blog', metric: 'published', value: 14, unit: 'count', period: '2026-11', sourceObservedAt: null }
    ]
  };
  const data = createFunctionalData({ office: office(), dataSnapshot: snapshot, clock });
  const hq = data.buildingView('hq').items.find(item => item.key === 'performance');
  assert.equal(hq.state, ITEM_STATE.OK);
  assert.equal(hq.value[0].sourceId, 'kpi');
  assert.equal(hq.connection, 'connected');
  const automation = data.buildingView('automation').items.find(item => item.key === 'performance');
  assert.equal(automation.state, ITEM_STATE.OK, 'automation 은 blog 모듈을 씁니다');
  const nothing = data.buildingView('revenue').items.find(item => item.key === 'performance');
  assert.equal(nothing.state, ITEM_STATE.UNKNOWN, '스냅샷에 해당 모듈 지표가 없으면 미확인');
});

test('BD-09 지시 대상은 상주 실행 직원의 부서에서만 나온다', () => {
  // VILLAGE-V1.1-P — hq 상주 실행 직원은 곰뎅(경영총괄실)과 뭉치(운영지원실). 채티는 미연결.
  assert.deepEqual(directiveTargetOf('hq').departments.sort(), ['경영총괄실', '운영지원실'].sort());
  assert.equal(directiveTargetOf('automation').kind, 'department');
  assert.equal(directiveTargetOf('investment').kind, 'none');
  assert.equal(directiveTargetOf('investment').reason, 'NO_EXECUTABLE_STAFF', '버핏은 예약 직원');
  assert.equal(directiveTargetOf('cafe').reason, 'NO_RESIDENT_STAFF');
  const routed = directiveTargetOf('cafe', { cafe: ['거점운영팀'] });
  assert.deepEqual(routed.departments, ['거점운영팀']);
  assert.equal(routed.source, 'caller_routing');
});

test('BD-10 건물 뷰는 최근 보고·결과물 제공자를 연결했을 때만 값을 낸다', () => {
  const reports = { forBuilding: id => (id === 'revenue' ? [{ id: 'r', title: '예시 보고', summary: '요약', at: '2026-12-01T10:00:00.000Z', source: 'system' }] : null) };
  const links = { artifacts: scope => (scope.id === 'revenue' ? [{ id: 'x', label: '예시 결과물', provider: 'office', state: 'internal' }] : null) };
  const data = createFunctionalData({ office: office(), reports, links, clock });
  const view = data.buildingView('revenue');
  assert.equal(view.items.find(item => item.key === 'recent_report').state, ITEM_STATE.OK);
  assert.equal(view.items.find(item => item.key === 'results').value[0].label, '예시 결과물');
  const hq = data.buildingView('hq');
  assert.equal(hq.items.find(item => item.key === 'results').state, ITEM_STATE.EMPTY, '등록된 결과물이 없으면 —');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`VILLAGE-FUNCTIONAL-BUILDINGS: ALL ${count} TEST GROUPS PASSED`);
