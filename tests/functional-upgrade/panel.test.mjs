/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 공통 패널 상태 기계
 *  - 단일 인스턴스 · 팝업 중첩 금지
 *  - 네비게이션 스택(건물/직원 → 업무 상세 → 결과물)과 스크롤 복원
 *  - 동일 업무 ID 단일 상세 뷰
 *  - PC 우측 / 모바일 하단 레이아웃 전환
 */
import assert from 'node:assert/strict';

import {
  createPanelController,
  resetPanelRegistry,
  PANEL_LAYOUT,
  MAX_STACK_DEPTH,
  DESKTOP_MIN_WIDTH
} from '../../integration/functional-upgrade/panel/panel-core.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const clock = () => Date.parse('2026-12-02T00:10:00+09:00');

function fresh(surface = 'village') {
  resetPanelRegistry();
  return createPanelController({ surface, clock });
}

test('PN-01 같은 surface 에 패널은 하나뿐이다', () => {
  const first = fresh('village');
  const second = createPanelController({ surface: 'village', clock });
  assert.equal(first, second, '두 번째 생성은 기존 인스턴스를 돌려줍니다');
  const other = createPanelController({ surface: 'other', clock });
  assert.notEqual(first, other);
  resetPanelRegistry();
});

test('PN-02 열기 → 스택 1, 닫으면 3D 복귀', () => {
  const panel = fresh();
  assert.equal(panel.state().open, false);
  const opened = panel.open({ kind: 'building', id: 'hq', title: '본사 오피스' });
  assert.equal(opened.opened, true);
  assert.equal(panel.state().open, true);
  assert.equal(panel.state().depth, 1);
  const closed = panel.close();
  assert.equal(closed.closed, true);
  assert.equal(closed.view3dRestored, true);
  assert.equal(panel.state().open, false);
  assert.equal(panel.state().depth, 0);
});

test('PN-03 건물 → 업무 상세 → 결과물 스택과 뒤로가기', () => {
  const panel = fresh();
  panel.open({ kind: 'building', id: 'automation' });
  panel.open({ kind: 'task', id: 'task-1' });
  panel.open({ kind: 'results', id: 'task-1' });
  assert.equal(panel.state().depth, 3);
  const back = panel.back();
  assert.equal(back.moved, true);
  assert.equal(back.entry.kind, 'task');
  assert.equal(panel.state().depth, 2);
});

test('PN-04 같은 업무 ID 는 새 상세를 쌓지 않고 그 항목으로 돌아간다', () => {
  const panel = fresh();
  panel.open({ kind: 'building', id: 'hq' });
  panel.open({ kind: 'task', id: 'task-9' });
  panel.open({ kind: 'results', id: 'task-9' });
  const focused = panel.focus({ kind: 'task', id: 'task-9', title: '같은 업무' });
  assert.equal(focused.focused, true);
  assert.equal(panel.state().depth, 2, '중복 상세 뷰가 생기지 않습니다');
  assert.equal(panel.state().top.id, 'task-9');
});

test('PN-05 뒤로가기는 이전 화면의 스크롤 위치를 돌려준다', () => {
  const panel = fresh();
  panel.open({ kind: 'building', id: 'revenue' });
  panel.saveScroll(420);
  panel.open({ kind: 'task', id: 'task-2' });
  panel.saveScroll(88);
  const back = panel.back();
  assert.equal(back.scrollTop, 420);
  assert.equal(panel.state().scrollTop, 420);
});

test('PN-06 PC·모바일 레이아웃 전환은 스택을 유지한다', () => {
  const panel = fresh();
  panel.open({ kind: 'staff', id: 'kkomi' });
  panel.open({ kind: 'task', id: 'task-3' });
  assert.equal(panel.state().layout, PANEL_LAYOUT.DESKTOP);
  assert.equal(panel.state().layoutHint, 'right_slide');
  panel.setViewportWidth(DESKTOP_MIN_WIDTH - 1);
  assert.equal(panel.state().layout, PANEL_LAYOUT.MOBILE);
  assert.equal(panel.state().layoutHint, 'bottom_slide');
  assert.equal(panel.state().depth, 2, '레이아웃이 바뀌어도 스택은 그대로');
  panel.setViewportWidth(1440);
  assert.equal(panel.state().layout, PANEL_LAYOUT.DESKTOP);
});

test('PN-07 깊이 제한을 넘으면 열지 않는다(중첩 방지)', () => {
  const panel = fresh();
  for (let index = 0; index < MAX_STACK_DEPTH; index += 1) {
    assert.equal(panel.open({ kind: 'task', id: `task-${index}` }).opened, true);
  }
  const overflow = panel.open({ kind: 'task', id: 'task-over' });
  assert.equal(overflow.opened, false);
  assert.equal(overflow.reason, 'STACK_LIMIT');
  assert.equal(panel.state().depth, MAX_STACK_DEPTH);
});

test('PN-08 패널과 모달은 동시에 열리지 않는다', () => {
  const panel = fresh();
  panel.open({ kind: 'building', id: 'hq' });
  assert.equal(panel.requestModal({ id: 'confirm' }).opened, false);
  assert.equal(panel.requestModal({ id: 'confirm' }).reason, 'PANEL_OPEN');
  panel.close();
  const modal = panel.requestModal({ id: 'confirm' });
  assert.equal(modal.opened, true);
  const blocked = panel.open({ kind: 'building', id: 'hq' });
  assert.equal(blocked.opened, false);
  assert.equal(blocked.reason, 'MODAL_OPEN');
  panel.closeModal();
  assert.equal(panel.open({ kind: 'building', id: 'hq' }).opened, true);
});

test('PN-09 이벤트를 구독해 열림·닫힘·레이아웃 변경을 받는다', () => {
  const panel = fresh();
  const seen = [];
  const off = panel.subscribe(event => seen.push(event.type));
  panel.open({ kind: 'building', id: 'learning' });
  panel.setViewportWidth(390);
  panel.close();
  off();
  panel.open({ kind: 'building', id: 'hq' });
  assert.deepEqual(seen, ['panel.opened', 'panel.layout_changed', 'panel.closed']);
});

test('PN-10 잘못된 입력은 거절한다', () => {
  const panel = fresh();
  assert.throws(() => panel.setLayout('tablet'), /INVALID_LAYOUT/);
  assert.throws(() => panel.setViewportWidth(0), /INVALID_VIEWPORT_WIDTH/);
  assert.throws(() => panel.subscribe(null), /INVALID_LISTENER/);
  assert.equal(panel.back().moved, false);
  assert.equal(panel.close().reason, 'ALREADY_CLOSED');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`VILLAGE-FUNCTIONAL-PANEL: ALL ${count} TEST GROUPS PASSED`);
