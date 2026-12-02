/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 패널 DOM 연결
 *
 * 3D 화면(포로리 `village-s0.html`)은 **수정하지 않습니다.** 이 모듈은 `mount(root)` 로
 * 자기 DOM 만 만들고, 3D 위에 겹쳐 놓습니다. 닫으면 root 를 숨기고 `onClose()` 로
 * 3D 복귀를 알립니다(3D 상태는 건드리지 않음).
 *
 *  - 클릭은 root 하나에 위임(`[data-vfu-action]`) — 화면을 다시 그려도 리스너가 늘지 않습니다.
 *  - 본문 스크롤은 화면 전환 직전에 저장하고, `back()` 때 복원합니다.
 *  - 폭 변경 시 데스크톱/모바일 레이아웃만 바꾸고 스택은 유지합니다.
 */

import { PANEL_EVENT, PANEL_LAYOUT } from './panel-core.mjs';
import { renderList, renderPanel, renderItemList } from './panel-render.mjs';

const ROOT_ID = 'village-functional-panel';

function readAction(event) {
  const path = typeof event?.composedPath === 'function' ? event.composedPath() : null;
  const nodes = path ?? [event?.target];
  for (const node of nodes) {
    if (node && typeof node.closest === 'function') {
      const found = node.closest('[data-vfu-action]');
      if (found) return found;
    } else if (node?.attributes && Object.prototype.hasOwnProperty.call(node.attributes, 'data-vfu-action')) {
      return node;
    }
  }
  return null;
}

function datasetOf(element) {
  const out = { ...(element?.dataset ?? {}) };
  const attributes = element?.attributes ?? {};
  for (const [name, value] of Object.entries(attributes)) {
    if (!name.startsWith('data-')) continue;
    const key = name.slice(5).replace(/-([a-z])/g, (_, char) => char.toUpperCase());
    if (out[key] === undefined) out[key] = value;
  }
  return out;
}

export function createPanelMount({
  controller,
  data,
  document: doc,
  window: win = null,
  dockHeight = 64,
  onOpen = null,
  onClose = null,
  investment = null
} = {}) {
  if (!controller) throw new Error('PANEL_CONTROLLER_REQUIRED');
  if (!data || typeof data.buildingView !== 'function') throw new Error('PANEL_DATA_REQUIRED');
  if (!doc) throw new Error('PANEL_DOCUMENT_REQUIRED');

  const root = doc.createElement('div');
  root.id = ROOT_ID;
  root.setAttribute('data-vfu-root', '1');
  root.setAttribute('aria-live', 'polite');
  root.hidden = true;
  if (root.style && typeof root.style.setProperty === 'function') {
    root.style.setProperty('--vfu-dock-height', `${dockHeight}px`);
  }
  doc.body.appendChild(root);

  let menu = null;
  let lastHtml = '';
  let focusedBefore = null;
  let unmountScroll = null;

  const layout = () => controller.state().layout;

  function viewFor(top) {
    if (!top) return null;
    if (top.kind === 'building') return data.buildingView(top.id);
    if (top.kind === 'staff') return data.staffView(top.id);
    if (top.kind === 'task') {
      const result = data.taskView(top.id);
      return result.status === 'OK' ? result.task : null;
    }
    if (top.kind === 'investment' && investment) return investment.view(top.id);
    return null;
  }

  function bodyFor(top, view) {
    if (top.kind === 'investment' && investment) return investment.body(top.id);
    if (!view) return '<p class="vfu-empty">표시할 업무 데이터가 없습니다.</p>';
    if (top.kind === 'task') {
      return renderItemList(view);
    }
    return renderItemList(view, menu ?? view.menus?.[0]?.id ?? null);
  }

  function render() {
    const state = controller.state();
    if (!state.open) {
      root.hidden = true;
      root.innerHTML = '';
      lastHtml = '';
      return '';
    }
    const top = state.stack.at(-1) ?? null;
    const view = viewFor(top);
    let html;
    if (!top) html = '';
    else if (top.kind === 'list' || view === null && top.kind !== 'task') {
      html = renderList({
        layout: state.layout,
        title: top.title ?? '마을 업무 관리',
        buildings: data.listBuildings(),
        staff: data.listStaff()
      });
    } else {
      menu = menu ?? view?.menus?.[0]?.id ?? null;
      html = renderPanel({ state, view, menu, body: bodyFor(top, view) });
    }
    root.hidden = false;
    root.innerHTML = html;
    lastHtml = html;
    restoreScroll(state.scrollTop);
    return html;
  }

  function bodyEl() {
    return typeof root.querySelector === 'function' ? root.querySelector('[data-vfu-scroll]') : null;
  }

  function restoreScroll(scrollTop) {
    const body = bodyEl();
    if (body && Number.isFinite(scrollTop)) body.scrollTop = scrollTop;
  }

  function rememberScroll() {
    const body = bodyEl();
    if (body) controller.saveScroll(body.scrollTop ?? 0);
  }

  function attachScrollMemory() {
    const body = bodyEl();
    if (!body || typeof body.addEventListener !== 'function') return;
    const handler = () => rememberScroll();
    body.addEventListener('scroll', handler);
    unmountScroll = () => body.removeEventListener?.('scroll', handler);
  }

  function sync() {
    unmountScroll?.();
    unmountScroll = null;
    render();
    attachScrollMemory();
  }

  function openList() {
    rememberScroll();
    const result = controller.open({ kind: 'list', id: 'root', title: '마을 업무 관리' });
    afterOpen(result);
    return result;
  }

  function openBuilding(buildingId) {
    rememberScroll();
    menu = null;
    const view = data.buildingView(buildingId);
    const result = controller.focus({ kind: 'building', id: buildingId, title: view?.title ?? buildingId });
    afterOpen(result);
    return result;
  }

  function openStaff(staffId) {
    rememberScroll();
    menu = null;
    const view = data.staffView(staffId);
    const result = controller.focus({ kind: 'staff', id: staffId, title: view?.title ?? staffId });
    afterOpen(result);
    return result;
  }

  function openTask(taskId) {
    rememberScroll();
    const result = data.taskView(taskId);
    if (result.status !== 'OK') return { opened: false, reason: result.status };
    const opened = controller.focus({ kind: 'task', id: taskId, title: result.task.title });
    afterOpen(opened);
    return opened;
  }

  function openInvestment(section = 'summary') {
    rememberScroll();
    const state = controller.state();
    const result = state.open && state.top?.kind === 'investment'
      ? controller.replace({ kind: 'investment', id: section, title: '주식연구소' })
      : controller.focus({ kind: 'investment', id: section, title: '주식연구소' });
    afterOpen(result);
    return result;
  }

  function afterOpen(result) {
    if (result?.opened === false || result?.focused === false) {
      if (result?.reason) return result;
    }
    if (result?.opened || result?.focused || result?.replaced) {
      if (doc.activeElement) focusedBefore = doc.activeElement;
      sync();
      const closeButton = typeof root.querySelector === 'function' ? root.querySelector('[data-vfu-action="close"]') : null;
      closeButton?.focus?.();
      if (typeof onOpen === 'function') onOpen({ state: controller.state(), html: lastHtml });
    }
    return result;
  }

  function back() {
    rememberScroll();
    const result = controller.back();
    if (result.moved) sync();
    else if (result.closed) hide();
    return result;
  }

  function close() {
    const result = controller.close();
    hide();
    return result;
  }

  function hide() {
    unmountScroll?.();
    unmountScroll = null;
    root.hidden = true;
    root.innerHTML = '';
    lastHtml = '';
    if (focusedBefore && typeof focusedBefore.focus === 'function') focusedBefore.focus();
    if (typeof onClose === 'function') onClose({ view3dRestored: true, state: controller.state() });
    if (doc.body?.dataset) doc.body.dataset.vfuPanel = 'closed';
  }

  function handleClick(event) {
    const element = readAction(event);
    if (!element) return undefined;
    const data_ = datasetOf(element);
    const action = data_.vfuAction ?? data_.action;
    switch (action) {
      case 'close':
        event.preventDefault?.();
        return close();
      case 'back':
        event.preventDefault?.();
        return back();
      case 'tab':
        if (controller.state().top?.kind === 'investment') {
          return openInvestment(data_.menu);
        }
        menu = data_.menu ?? null;
        return sync();
      case 'open-building':
        return openBuilding(data_.buildingId);
      case 'open-staff':
        return openStaff(data_.staffId);
      case 'open-task':
        return openTask(data_.taskId);
      case 'open-result':
        return { handled: 'open-result', id: data_.resultId ?? null };
      case 'directive': {
        const directiveTarget = {
          kind: data_.targetKind ?? 'staff',
          departments: (data_.departments ?? '').split(',').filter(Boolean),
          staffIds: (data_.staffIds ?? '').split(',').filter(Boolean)
        };
        /* 화면 쪽(village-final)이 이 이벤트로 업무 지시 대상을 채우고 지시 창을 연다. */
        try {
          const view = win || (doc && doc.defaultView) || null;
          const EventCtor = (view && view.CustomEvent) || (typeof CustomEvent !== 'undefined' ? CustomEvent : null);
          if (doc && typeof doc.dispatchEvent === 'function' && EventCtor) {
            doc.dispatchEvent(new EventCtor('pav:directive', { detail: directiveTarget }));
          }
        } catch (error) { /* 이벤트를 못 보내도 패널 동작은 그대로 */ }
        return { handled: 'directive', target: directiveTarget };
      }
      default:
        return undefined;
    }
  }

  function handleKeydown(event) {
    if (event?.key === 'Escape') {
      if (controller.state().modal) return controller.closeModal();
      if (controller.isOpen()) return close();
    }
    return undefined;
  }

  root.addEventListener('click', handleClick);
  root.addEventListener('keydown', handleKeydown);

  let onResize = null;
  if (win && typeof win.addEventListener === 'function' && Number.isFinite(win.innerWidth)) {
    const applyViewport = () => {
      const changed = controller.setViewportWidth(win.innerWidth).changed;
      if (changed) sync();
    };
    applyViewport();
    onResize = applyViewport;
    win.addEventListener('resize', onResize);
  }

  const unsubscribe = controller.subscribe(event => {
    if (event.type === PANEL_EVENT.LAYOUT_CHANGED) sync();
  });

  return Object.freeze({
    root,
    controller,
    open: openList,
    openBuilding,
    openStaff,
    openTask,
    openInvestment,
    back,
    close,
    setMenu(next) { menu = next; sync(); },
    render: sync,
    lastHtml: () => lastHtml,
    state: () => controller.state(),
    handleClick,
    handleKeydown,
    destroy() {
      unmountScroll?.();
      unsubscribe();
      if (onResize && win?.removeEventListener) win.removeEventListener('resize', onResize);
      root.removeEventListener?.('click', handleClick);
      root.removeEventListener?.('keydown', handleKeydown);
      root.remove?.();
      controller.destroy();
    }
  });
}
