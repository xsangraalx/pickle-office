/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 공통 업무 관리 패널 — 상태 기계
 *
 * DOM 을 모르는 순수 모듈입니다(테스트 가능). 화면 연결은 `panel-mount.mjs` 가 합니다.
 *
 *  - **단일 인스턴스**: 한 surface(`'village'`)에 패널은 하나뿐입니다. 같은 surface 로 다시
 *    만들면 기존 인스턴스를 돌려줍니다(팝업 중첩 금지의 첫 번째 조건).
 *  - **네비게이션 스택**: 건물/직원 → 업무 상세 → 결과물. `back()` 은 이전 화면과 **스크롤 위치**를
 *    되돌립니다.
 *  - **동일 업무 ID 단일 상세 뷰**: 같은 `kind:id` 를 다시 열면 새로 쌓지 않고 그 항목으로 돌아갑니다.
 *  - **PC 우측 슬라이드 / 모바일 하단 슬라이드**: `layout` 만 바뀌고 스택·스크롤은 유지됩니다.
 *  - 모달(알림·확인)은 패널과 **동시에 열지 않습니다**. 열려 있으면 `opened:false` 로 거절합니다.
 */

import { VIEW_KIND } from '../catalog/items.mjs';

export const PANEL_LAYOUT = Object.freeze({ DESKTOP: 'desktop', MOBILE: 'mobile' });
export const PANEL_EVENT = Object.freeze({
  OPENED: 'panel.opened',
  PUSHED: 'panel.pushed',
  POPPED: 'panel.popped',
  CLOSED: 'panel.closed',
  LAYOUT_CHANGED: 'panel.layout_changed',
  SCROLL_SAVED: 'panel.scroll_saved'
});
export const MAX_STACK_DEPTH = 4;
export const DESKTOP_MIN_WIDTH = 1024;
export const KEY = (kind, id) => `${kind}:${id}`;

const registries = new Map();

/** 같은 surface 에는 하나만 존재합니다. */
export function createPanelController({ surface = 'village', clock = () => Date.now() } = {}) {
  if (registries.has(surface)) return registries.get(surface);
  if (typeof clock !== 'function') throw new Error('INVALID_CLOCK');

  const listeners = new Set();
  const scrollMemory = new Map();
  let stack = [];
  let open = false;
  let layout = PANEL_LAYOUT.DESKTOP;
  let transientModal = null;
  let destroyed = false;
  let seq = 0;

  function emit(type, extra = {}) {
    const event = Object.freeze({
      type,
      at: new Date(clock()).toISOString(),
      seq: (seq += 1),
      layout,
      depth: stack.length,
      top: stack.at(-1) ?? null,
      ...extra
    });
    for (const listener of listeners) {
      try { listener(event); } catch (error) { /* 화면 리스너 오류가 상태를 망치지 않게 */ }
    }
    return event;
  }

  function entryOf({ kind, id, title = null, payload = null }) {
    if (!kind) throw new Error('PANEL_KIND_REQUIRED');
    return Object.freeze({
      kind,
      id: id == null ? null : String(id),
      title,
      payload,
      key: KEY(kind, id),
      openedAt: new Date(clock()).toISOString()
    });
  }

  function openView({ kind, id, title = null, payload = null } = {}) {
    if (destroyed) return { opened: false, reason: 'PANEL_DESTROYED' };
    if (transientModal) return { opened: false, reason: 'MODAL_OPEN' };
    const next = entryOf({ kind, id, title, payload });
    if (!open) {
      open = true;
      stack = [next];
      emit(PANEL_EVENT.OPENED, { entry: next });
      return { opened: true, pushed: true, entry: next, depth: stack.length };
    }
    if (stack.length >= MAX_STACK_DEPTH) return { opened: false, reason: 'STACK_LIMIT', depth: stack.length };
    stack = [...stack, next];
    emit(PANEL_EVENT.PUSHED, { entry: next });
    return { opened: true, pushed: true, entry: next, depth: stack.length };
  }

  /** 같은 업무 ID 를 다시 열면 그 항목까지 되돌아갑니다(중복 상세 뷰 금지). */
  function focusView({ kind, id, title = null, payload = null } = {}) {
    if (destroyed) return { focused: false, reason: 'PANEL_DESTROYED' };
    const key = KEY(kind, id);
    const index = stack.findIndex(entry => entry.key === key);
    if (index === -1) return openView({ kind, id, title, payload });
    const target = { ...stack[index], payload: payload ?? stack[index].payload };
    stack = [...stack.slice(0, index), target];
    open = true;
    emit(PANEL_EVENT.POPPED, { entry: target, toIndex: index });
    return { focused: true, entry: target, depth: stack.length, scrollTop: scrollMemory.get(key) ?? 0 };
  }

  /** 같은 슬롯에서 화면만 바꿉니다(패널 안 탭 전환). 스택 깊이는 그대로. */
  function replaceView({ kind, id, title = null, payload = null } = {}) {
    if (destroyed) return { replaced: false, reason: 'PANEL_DESTROYED' };
    if (!open) return openView({ kind, id, title, payload });
    const previous = stack.at(-1);
    const next = entryOf({ kind, id, title, payload });
    if (previous?.key === next.key) return { replaced: false, entry: previous, depth: stack.length };
    stack = [...stack.slice(0, -1), next];
    emit(PANEL_EVENT.PUSHED, { entry: next, replaced: true });
    return { replaced: true, entry: next, depth: stack.length };
  }

  function back() {
    if (destroyed || !open) return { moved: false, reason: 'PANEL_CLOSED' };
    if (stack.length <= 1) return close();
    stack = stack.slice(0, -1);
    const previous = stack.at(-1);
    emit(PANEL_EVENT.POPPED, { entry: previous });
    return { moved: true, entry: previous, depth: stack.length, scrollTop: scrollMemory.get(previous.key) ?? 0 };
  }

  function close() {
    if (destroyed) return { closed: false, reason: 'PANEL_DESTROYED' };
    if (!open) return { closed: false, reason: 'ALREADY_CLOSED' };
    open = false;
    const last = stack.at(-1) ?? null;
    stack = [];
    emit(PANEL_EVENT.CLOSED, { view3dRestored: true, last });
    return { closed: true, view3dRestored: true };
  }

  function saveScroll(scrollTop, key = stack.at(-1)?.key ?? null) {
    if (!key || !Number.isFinite(scrollTop)) return { saved: false };
    const value = Math.max(0, Math.round(scrollTop));
    scrollMemory.set(key, value);
    emit(PANEL_EVENT.SCROLL_SAVED, { key, scrollTop: value });
    return { saved: true, key, scrollTop: value };
  }

  function setLayout(next) {
    if (!Object.values(PANEL_LAYOUT).includes(next)) throw new Error('INVALID_LAYOUT');
    if (next === layout) return { changed: false, layout };
    const previous = layout;
    layout = next;
    emit(PANEL_EVENT.LAYOUT_CHANGED, { from: previous, to: next });
    return { changed: true, layout, depth: stack.length };
  }

  function setViewportWidth(width) {
    if (!Number.isFinite(width) || width <= 0) throw new Error('INVALID_VIEWPORT_WIDTH');
    return setLayout(width >= DESKTOP_MIN_WIDTH ? PANEL_LAYOUT.DESKTOP : PANEL_LAYOUT.MOBILE);
  }

  /** 알림·확인 모달. 패널이 열려 있으면 열지 않습니다(중첩 금지). */
  function requestModal({ id = 'modal', title = null } = {}) {
    if (destroyed) return { opened: false, reason: 'PANEL_DESTROYED' };
    if (open) return { opened: false, reason: 'PANEL_OPEN' };
    if (transientModal) return { opened: false, reason: 'ALREADY_OPEN' };
    transientModal = Object.freeze({ id: String(id), title, openedAt: new Date(clock()).toISOString() });
    return { opened: true, modal: transientModal };
  }

  function closeModal() {
    if (!transientModal) return { closed: false, reason: 'NO_MODAL' };
    transientModal = null;
    return { closed: true };
  }

  function state() {
    const top = stack.at(-1) ?? null;
    return Object.freeze({
      open,
      layout,
      layoutHint: layout === PANEL_LAYOUT.DESKTOP ? 'right_slide' : 'bottom_slide',
      depth: stack.length,
      stack: stack.map(entry => ({ kind: entry.kind, id: entry.id, title: entry.title, key: entry.key })),
      top: top ? { kind: top.kind, id: top.id, title: top.title, key: top.key } : null,
      modal: transientModal,
      scrollTop: top ? scrollMemory.get(top.key) ?? 0 : 0,
      destroyable: !destroyed
    });
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') throw new Error('INVALID_LISTENER');
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function destroy() {
    destroyed = true;
    open = false;
    stack = [];
    listeners.clear();
    registries.delete(surface);
    return { destroyed: true };
  }

  const controller = Object.freeze({
    surface,
    open: openView,
    focus: focusView,
    replace: replaceView,
    back,
    close,
    saveScroll,
    setLayout,
    setViewportWidth,
    requestModal,
    closeModal,
    state,
    subscribe,
    destroy,
    isOpen: () => open
  });
  registries.set(surface, controller);
  return controller;
}

/** 테스트·재장착용(운영 코드는 destroy() 를 씁니다). */
export function resetPanelRegistry() {
  registries.clear();
}

export { VIEW_KIND };
