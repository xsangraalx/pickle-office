/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 패널 렌더러 (HTML 문자열 · 이스케이프)
 */
import assert from 'node:assert/strict';

import {
  escapeHtml,
  renderPanel,
  renderItemList,
  renderList,
  renderResults,
  formatMoney
} from '../../integration/functional-upgrade/panel/panel-render.mjs';
import { createFunctionalData } from '../../integration/functional-upgrade/compose/office-compose.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const clock = () => Date.parse('2026-12-02T00:10:00+09:00');

const task = {
  id: 'task-1', title: '예시 업무', description: '', assigneeId: 'kkomi', projectId: 'ai-village',
  goalIds: [], priority: 'normal', status: 'in_progress', dueAt: null,
  createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T01:00:00.000Z',
  completedAt: null, evidenceRefs: [], history: []
};

const office = {
  taskStore: { list: () => [task] },
  approvalStore: { list: () => [] },
  staffStore: { list: () => [{ id: 'kkomi', effectiveStatus: 'working', statusLabel: '업무 중', isStale: false, reportedBuildingId: 'automation', lastReportedAt: '2026-12-01T08:00:00.000Z', source: 'agent_report' }] },
  activityLog: { list: () => [] }
};

const state = { open: true, layout: 'desktop', depth: 1, stack: [{ kind: 'building', id: 'automation', key: 'building:automation' }], top: { kind: 'building', id: 'automation', key: 'building:automation' }, scrollTop: 0, modal: null };

test('RN-01 밖에서 들어온 값은 모두 이스케이프한다', () => {
  assert.equal(escapeHtml('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  const data = createFunctionalData({ office, clock });
  const view = data.buildingView('automation');
  const poisoned = { ...view, title: '<script>alert(1)</script>', items: view.items.map(item => (item.key === 'in_progress' ? { ...item, value: [{ id: 'x"><script>', title: '<b>제목</b>' }] } : item)) };
  const html = renderPanel({ state, view: poisoned, menu: 'work' });
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('&lt;script&gt;'), true);
  assert.equal(html.includes('<b>제목</b>'), false);
  assert.equal(html.includes('&lt;b&gt;제목&lt;/b&gt;'), true);
});

test('RN-02 건물 패널은 제목·닫기 X·메뉴·본문 스크롤·10항목을 담는다', () => {
  const data = createFunctionalData({ office, dataSnapshot: null, clock });
  const view = data.buildingView('automation');
  const html = renderPanel({ state, view, menu: 'work' });
  assert.match(html, /class="vfu-panel is-desktop"/);
  assert.match(html, /data-layout="desktop"/);
  assert.match(html, /aria-label="닫기 \(3D로 돌아가기\)"/, 'X 닫기 버튼');
  assert.match(html, /data-vfu-scroll/, '본문만 스크롤');
  assert.match(html, /role="tablist"/);
  assert.match(html, /자동화 스튜디오/);
  const workItems = view.items.filter(item => item.menu === 'work');
  for (const item of workItems) assert.equal(html.includes(`data-key="${item.key}"`), true, `${item.key} 누락`);
  assert.equal(html.includes('data-key="performance"'), false, '다른 메뉴 항목은 그리지 않습니다');
});

test('RN-03 모바일 레이아웃은 하단 슬라이드 클래스를 쓴다', () => {
  const data = createFunctionalData({ office, clock });
  const mobile = { ...state, layout: 'mobile' };
  const html = renderPanel({ state: mobile, view: data.buildingView('hq'), menu: 'work' });
  assert.match(html, /class="vfu-panel is-mobile"/);
  assert.match(html, /data-layout="mobile"/);
});

test('RN-04 값이 없는 항목은 미연결/미확인/— 로 표시하고 이유를 붙인다', () => {
  const offline = createFunctionalData({ clock });
  const offlineHtml = renderItemList(offline.buildingView('learning'), 'work');
  assert.match(offlineHtml, /data-state="unlinked"/);
  assert.match(offlineHtml, /미연결/);

  const empty = createFunctionalData({ office: { ...office, taskStore: { list: () => [] } }, clock });
  const emptyHtml = renderItemList(empty.buildingView('learning'), 'work');
  assert.match(emptyHtml, /data-state="empty"/);
  assert.match(emptyHtml, /업무 없음/, '진행률이 왜 비었는지 표시');
});

test('RN-05 진행률은 bar 와 함께 % 를 보여 준다', () => {
  const data = createFunctionalData({
    office: { ...office, taskStore: { list: () => [task, { ...task, id: 'task-2', status: 'completed', completedAt: '2026-12-01T03:00:00.000Z' }] } },
    clock
  });
  const view = data.buildingView('automation');
  const html = renderItemList(view, 'work');
  assert.match(html, /role="progressbar" aria-valuenow="50"/);
  assert.match(html, /1\/2 업무 완료 기준/);
});

test('RN-06 결과물 — 외부 링크는 새 창·noopener, 권한 없음은 사유 표시', () => {
  const html = renderResults([
    { id: 'a', label: '시트', provider: 'sheets', state: 'external', external: true, href: 'https://docs.google.com/spreadsheets/d/x/edit', visibility: 'private' },
    { id: 'b', label: '노션', provider: 'notion', state: 'unavailable', reason: 'NO_PERMISSION' },
    { id: 'c', label: '내부', provider: 'office', state: 'internal' }
  ]);
  assert.match(html, /target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /권한 확인 필요/);
  assert.match(html, /열람 불가/);
  assert.match(html, /data-vfu-action="open-result"/);
});

test('RN-07 목록 화면은 건물 10 · 직원 6 을 그린다', () => {
  const data = createFunctionalData({ office, clock });
  const html = renderList({ layout: 'desktop', buildings: data.listBuildings(), staff: data.listStaff() });
  assert.match(html, /건물 10/);
  assert.match(html, /직원 6/);
  assert.equal((html.match(/data-vfu-action="open-building"/g) ?? []).length, 10);
  assert.equal((html.match(/data-vfu-action="open-staff"/g) ?? []).length, 6);
});

test('RN-08 업무 상세는 13항목과 뒤로가기를 그린다', () => {
  const data = createFunctionalData({ office, clock });
  const result = data.taskView('task-1');
  const deep = { ...state, depth: 2 };
  const html = renderPanel({ state: deep, view: result.task });
  assert.match(html, /data-vfu-action="back"/);
  for (const item of result.task.items) assert.equal(html.includes(`data-key="${item.key}"`), true, `${item.key} 누락`);
});

test('RN-09 금액·퍼센트 표기', () => {
  assert.equal(formatMoney(1234567, 'krw'), '₩1,234,567');
  assert.equal(formatMoney(1000, 'usd'), 'US$1,000');
  assert.equal(formatMoney(null), '—');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`VILLAGE-FUNCTIONAL-RENDER: ALL ${count} TEST GROUPS PASSED`);
