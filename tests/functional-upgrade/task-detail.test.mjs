/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 업무 상세 (고유 ID · 13항목) 과 결과물 연동
 */
import assert from 'node:assert/strict';

import { createFunctionalData } from '../../integration/functional-upgrade/compose/office-compose.mjs';
import { TASK_ITEMS, ITEM_STATE } from '../../integration/functional-upgrade/catalog/items.mjs';
import { inspectTaskView, isSameTaskView, detailKey } from '../../integration/functional-upgrade/tasks/task-detail.mjs';
import { createResultLinkRegistry, LINK_STATE, evidenceArtifacts } from '../../integration/functional-upgrade/tasks/result-links.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const CLOCK = Date.parse('2026-12-02T00:10:00+09:00');
const clock = () => CLOCK;

const baseTask = {
  id: 'task-abc',
  title: '예시 업무 — 상세페이지 검수',
  description: '상세페이지 문구와 이미지를 확인합니다.',
  assigneeId: 'porori',
  projectId: 'ai-village',
  goalIds: ['M27-04-02'],
  priority: 'high',
  status: 'in_progress',
  dueAt: '2026-12-04T09:00:00.000Z',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T06:00:00.000Z',
  completedAt: null,
  evidenceRefs: ['office:demo-1'],
  history: [
    { from: null, to: 'pending', timestamp: '2026-12-01T00:00:00.000Z' },
    { from: 'pending', to: 'in_progress', timestamp: '2026-12-01T06:00:00.000Z' }
  ]
};

function office({ tasks = [baseTask], approvals = [] } = {}) {
  return {
    taskStore: { list: () => tasks },
    approvalStore: { list: () => approvals },
    staffStore: { list: () => [] },
    activityLog: { list: () => [] }
  };
}

test('TD-01 고유 ID 로만 열리고 13항목이 모두 있다', () => {
  const data = createFunctionalData({ office: office(), clock });
  const result = data.taskView('task-abc');
  assert.equal(result.status, 'OK');
  assert.equal(result.task.id, 'task-abc');
  assert.equal(result.task.items.length, 13);
  assert.deepEqual(result.task.items.map(item => item.key), TASK_ITEMS.map(item => item.key));
  assert.equal(inspectTaskView(result).ok, true);
  assert.deepEqual(inspectTaskView(result).issues, []);
});

test('TD-02 없는 업무·미연결은 상태로 알려 준다', () => {
  const data = createFunctionalData({ office: office(), clock });
  assert.equal(data.taskView('nope').status, 'TASK_NOT_FOUND');
  assert.equal(data.taskView('nope').task, null);
  const offline = createFunctionalData({ clock });
  assert.equal(offline.taskView('task-abc').status, 'OFFICE_NOT_CONNECTED');
  assert.equal(inspectTaskView(offline.taskView('task-abc')).ok, false);
});

test('TD-03 담당·건물·상태·우선순위·마감·목표를 그대로 보여 준다', () => {
  const data = createFunctionalData({ office: office(), clock });
  const items = new Map(data.taskView('task-abc').task.items.map(item => [item.key, item]));
  assert.equal(items.get('assignee').value.name, '포로리');
  assert.equal(items.get('assignee').value.staffId, 'porori');
  assert.equal(items.get('building').value.buildingId, 'learning');
  assert.equal(items.get('building').value.classifiedBy, 'assignee_home_building');
  assert.equal(items.get('status').value.status, 'in_progress');
  assert.equal(items.get('priority').value.label, '높음');
  assert.equal(items.get('due').value.overdue, false);
  assert.deepEqual(items.get('goals').value, [{ goalId: 'M27-04-02' }]);
  assert.equal(items.get('history').value[0].to, 'in_progress', '최근 이력이 먼저');
});

test('TD-04 진행률은 완료일 때만 100% 이고 부분 진행률을 만들지 않는다', () => {
  const data = createFunctionalData({ office: office(), clock });
  const progress = data.taskView('task-abc').task.items.find(item => item.key === 'progress');
  assert.equal(progress.state, ITEM_STATE.EMPTY);
  assert.equal(progress.note, 'completion_only');
  const done = createFunctionalData({ office: office({ tasks: [{ ...baseTask, status: 'completed', completedAt: '2026-12-02T01:00:00.000Z' }] }), clock });
  const completedProgress = done.taskView('task-abc').task.items.find(item => item.key === 'progress');
  assert.equal(completedProgress.state, ITEM_STATE.OK);
  assert.equal(completedProgress.value, 100);
  assert.equal(inspectTaskView(done.taskView('task-abc')).ok, true);
});

test('TD-05 승인 상태는 실제 승인 기록에서 온다', () => {
  const data = createFunctionalData({
    office: office({ approvals: [{ id: 'ap-1', taskId: 'task-abc', status: 'pending', category: 'task_completion' }] }),
    clock
  });
  const approval = data.taskView('task-abc').task.items.find(item => item.key === 'approval');
  assert.equal(approval.state, ITEM_STATE.OK);
  assert.equal(approval.value.status, 'pending');
  const empty = createFunctionalData({ office: office(), clock }).taskView('task-abc').task.items.find(item => item.key === 'approval');
  assert.equal(empty.state, ITEM_STATE.EMPTY);
});

test('TD-06 결과물: 근거는 내부, 링크 레지스트리는 링크 규칙을 따른다', () => {
  const withEvidence = createFunctionalData({ office: office(), clock }).taskView('task-abc').task.items.find(item => item.key === 'results');
  assert.equal(withEvidence.state, ITEM_STATE.OK, '업무 근거는 내부 결과물로 남습니다');
  assert.equal(withEvidence.value[0].provider, 'office');

  const noEvidence = createFunctionalData({ office: office({ tasks: [{ ...baseTask, evidenceRefs: [] }] }), clock }).taskView('task-abc').task.items.find(item => item.key === 'results');
  assert.equal(noEvidence.state, ITEM_STATE.UNLINKED, '링크 레지스트리도 근거도 없으면 미연결');
  assert.equal(noEvidence.note, 'NO_LINK_REGISTRY');

  const registry = createResultLinkRegistry();
  registry.register({ kind: 'task', id: 'task-abc' }, { id: 'a1', label: '예시 시트', provider: 'sheets', ref: 'demo-ref', visibility: 'private' });
  const linked = createFunctionalData({ office: office(), links: registry, clock }).taskView('task-abc').task.items.find(item => item.key === 'results');
  assert.equal(linked.state, ITEM_STATE.OK);
  const artifact = linked.value.find(row => row.label === '예시 시트');
  assert.equal(artifact.state, LINK_STATE.EXTERNAL);
  assert.equal(artifact.external, true);
  assert.equal(artifact.shareable, false, '비공개 문서는 공유를 바꾸지 않습니다');
  assert.match(artifact.href, /^https:\/\/docs\.google\.com\/spreadsheets\/d\/demo-ref\/edit$/);
  assert.equal(linked.value.some(row => row.provider === 'office'), true, '근거는 내부 기록');
});

test('TD-07 링크 어댑터 — 권한 없음 · 내부 열람 우선 · 공급자별 URL', () => {
  const denied = createResultLinkRegistry({ permission: () => ({ allowed: false, reason: 'NO_PERMISSION' }) });
  const unavailable = denied.link({ provider: 'notion', ref: 'abc' });
  assert.equal(unavailable.state, LINK_STATE.UNAVAILABLE);
  assert.equal(unavailable.reason, 'NO_PERMISSION');

  const internal = createResultLinkRegistry({ internalOpener: ref => (ref === 'x' ? 'app://viewer/x' : null) });
  const internalLink = internal.link({ provider: 'drive', ref: 'x', visibility: 'private' });
  assert.equal(internalLink.state, LINK_STATE.INTERNAL);
  assert.equal(internalLink.href, 'app://viewer/x');

  const plain = createResultLinkRegistry();
  assert.match(plain.link({ provider: 'github', ref: 'owner/repo#1' }).href, /^https:\/\/github\.com\/owner\/repo#1$/);
  assert.match(plain.link({ provider: 'drive', ref: 'f1' }).href, /drive\.google\.com\/file\/d\/f1/);
  assert.match(plain.link({ provider: 'docs', ref: 'd1' }).href, /docs\.google\.com\/document\/d\/d1/);
  assert.match(plain.link({ provider: 'notion', ref: 'page-id-1' }).href, /notion\.so\/pageid1/);
  assert.equal(plain.link({ provider: 'office', ref: 'office:1' }).state, LINK_STATE.INTERNAL);

  const evidence = evidenceArtifacts(['office:a', '', null]);
  assert.equal(evidence.length, 1);
  assert.equal(evidence[0].provider, 'office');
});

test('TD-08 같은 업무 ID 판정과 상세 키', () => {
  assert.equal(detailKey('task-abc'), 'task:task-abc');
  assert.equal(isSameTaskView({ kind: 'task', id: 'a' }, { kind: 'task', id: 'a' }), true);
  assert.equal(isSameTaskView({ kind: 'task', id: 'a' }, { kind: 'task', id: 'b' }), false);
  assert.equal(isSameTaskView({ kind: 'building', id: 'a' }, { kind: 'building', id: 'a' }), false);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`VILLAGE-FUNCTIONAL-TASK-DETAIL: ALL ${count} TEST GROUPS PASSED`);
