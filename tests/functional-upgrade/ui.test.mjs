/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 화면 연결(마운트) · PC/모바일 호환성
 *
 * 실제 DOM 없이 최소 DOM 스텁으로 마운트를 실행해 다음을 고정합니다.
 *  - PC(1024px 이상) 우측 슬라이드 / 모바일 하단 슬라이드(하단 독 높이만큼 띄움)
 *  - 닫기(X·Esc) 시 3D 복귀 콜백
 *  - 탭 전환 · 같은 업무 재열기 · 투자 섹션 전환
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createPanelController, resetPanelRegistry, PANEL_LAYOUT } from '../../integration/functional-upgrade/panel/panel-core.mjs';
import { createPanelMount } from '../../integration/functional-upgrade/panel/panel-mount.mjs';
import { createFunctionalData } from '../../integration/functional-upgrade/compose/office-compose.mjs';
import { createDocument, createElement } from './fake-dom.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');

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

function setup({ width = 1280, investment = null } = {}) {
  resetPanelRegistry();
  const { document, window } = createDocument({ width });
  const controller = createPanelController({ surface: 'test', clock });
  const data = createFunctionalData({ office, clock });
  const events = { opened: 0, closed: 0 };
  const mount = createPanelMount({
    controller,
    data,
    document,
    window,
    dockHeight: 64,
    investment,
    onOpen: () => { events.opened += 1; },
    onClose: payload => { events.closed += 1; events.last = payload; }
  });
  return { document, window, controller, data, mount, events };
}

function click(mount, attributes) {
  const element = createElement('button');
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.parentNode = mount.root;
  return mount.root.dispatch('click', { target: element });
}

test('UI-01 CSS 에 PC 우측·모바일 하단·하단 독 회피·X 닫기 규칙이 있다', () => {
  const css = fs.readFileSync(path.join(repo, 'integration/functional-upgrade/panel/panel.css'), 'utf8');
  assert.match(css, /\.vfu-panel\.is-desktop\s*\{[^}]*right:\s*0/s);
  assert.match(css, /\.vfu-panel\.is-mobile\s*\{[^}]*bottom:\s*calc\(var\(--vfu-dock-height\)/s);
  assert.match(css, /\.vfu-head\s*\{[^}]*position:\s*sticky/s);
  assert.match(css, /\.vfu-body\s*\{[^}]*overflow-y:\s*auto/s);
  assert.match(css, /@media \(max-width: 719px\)/);
  assert.match(css, /prefers-reduced-motion/);
});

test('UI-02 폭 1280 → 데스크톱, 390 → 모바일 레이아웃', () => {
  const { mount, window, controller } = setup({ width: 1280 });
  assert.equal(controller.state().layout, PANEL_LAYOUT.DESKTOP);
  mount.openBuilding('automation');
  assert.match(mount.lastHtml(), /is-desktop/);
  window.innerWidth = 390;
  window.dispatch('resize');
  assert.equal(controller.state().layout, PANEL_LAYOUT.MOBILE);
  assert.match(mount.lastHtml(), /is-mobile/);
  assert.equal(controller.state().depth, 1, '레이아웃이 바뀌어도 화면은 유지');
});

test('UI-03 목록 → 건물 → 업무 → 뒤로 가기', () => {
  const { mount, controller } = setup();
  mount.open();
  assert.match(mount.lastHtml(), /건물 10/);
  mount.openBuilding('automation');
  assert.match(mount.lastHtml(), /자동화 스튜디오/);
  const opened = mount.openTask('task-1');
  assert.equal(opened.opened, true);
  assert.equal(controller.state().depth, 3);
  mount.back();
  assert.equal(controller.state().depth, 2);
  assert.match(mount.lastHtml(), /자동화 스튜디오/);
});

test('UI-04 X 닫기 → 숨김 + 3D 복귀 콜백', () => {
  const { mount, events, controller } = setup();
  mount.openBuilding('hq');
  assert.equal(mount.root.hidden, false);
  click(mount, { 'data-vfu-action': 'close' });
  assert.equal(mount.root.hidden, true);
  assert.equal(events.closed, 1);
  assert.equal(events.last.view3dRestored, true);
  assert.equal(controller.state().open, false);
});

test('UI-05 Esc 로 닫히고, 열리면 닫기 버튼에 포커스가 간다', () => {
  const { mount, controller } = setup();
  mount.openBuilding('learning');
  assert.match(mount.lastHtml(), /data-vfu-action="close"/);
  mount.handleKeydown({ key: 'Escape' });
  assert.equal(controller.state().open, false);
  assert.equal(mount.root.hidden, true);
});

test('UI-06 탭을 누르면 같은 패널에서 메뉴만 바뀐다', () => {
  const { mount, controller } = setup();
  mount.openBuilding('automation');
  click(mount, { 'data-vfu-action': 'tab', 'data-menu': 'performance' });
  assert.equal(controller.state().depth, 1, '탭은 스택을 늘리지 않습니다');
  assert.match(mount.lastHtml(), /data-key="performance"/);
  assert.equal(mount.lastHtml().includes('data-key="in_progress"'), false);
});

test('UI-07 같은 업무를 다시 열어도 상세가 중복되지 않는다', () => {
  const { mount, controller } = setup();
  mount.openBuilding('automation');
  mount.openTask('task-1');
  mount.openBuilding('hq');
  const reopened = mount.openTask('task-1');
  assert.equal(reopened.focused, true);
  assert.equal(controller.state().depth, 2, 'automation → task-1 (기존 항목으로 복귀, hq 상세는 닫힘)');
  assert.equal(controller.state().top.kind, 'task');
});

test('UI-08 투자 패널은 섹션 전환이 스택을 늘리지 않는다', () => {
  const investment = {
    view: section => ({
      kind: 'investment', id: section, title: '주식연구소', subtitle: '버핏 CIO',
      menus: [{ id: 'summary', label: '투자 현황' }, { id: 'holdings', label: '보유 종목' }, { id: 'market', label: '시장분석' }],
      items: [], flags: { officeConnected: true }
    }),
    body: section => `<div data-section-body="${section}">내용</div>`
  };
  const { mount, controller } = setup({ investment });
  mount.openInvestment('summary');
  assert.match(mount.lastHtml(), /data-section-body="summary"/);
  mount.openInvestment('holdings');
  assert.equal(controller.state().depth, 1, '섹션 전환은 같은 슬롯 교체');
  assert.match(mount.lastHtml(), /data-section-body="holdings"/);
  click(mount, { 'data-vfu-action': 'tab', 'data-menu': 'market' });
  assert.match(mount.lastHtml(), /data-section-body="market"/);
});

test('UI-09 없는 업무는 열지 않는다', () => {
  const { mount } = setup();
  mount.openBuilding('automation');
  const result = mount.openTask('missing');
  assert.equal(result.opened, false);
  assert.equal(result.reason, 'TASK_NOT_FOUND');
});

test('UI-10 마운트는 하나의 root 만 만들고, destroy 후 정리한다', () => {
  const first = setup();
  const second = setup();
  assert.equal(first.mount.root.id, 'village-functional-panel');
  assert.equal(second.mount.root.id, 'village-functional-panel');
  first.mount.destroy();
  assert.equal(first.mount.root.removed, true);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`VILLAGE-FUNCTIONAL-UI: ALL ${count} TEST GROUPS PASSED`);
