/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 로그아웃·만료·계정 전환 시 비공개 상태 완전 제거
 *
 * 지우는 것
 *  1) 메모리 캐시(`createPrivateRegistry` 의 값들) — 값 자체를 버립니다.
 *  2) 등록된 정리 함수(브리지 `dispose()`, 열린 모달 닫기 등) — 이 모듈은 DOM 을 직접 만지지 않고 맡깁니다.
 *  3) `sessionStorage`·`localStorage` 중 우리 이름 공간(`pickle.village.`) 키.
 *  4) DOM 의 `[data-private]` 노드(값을 담은 화면 조각).
 *  5) `pickle:auth-cleared` 이벤트 — 포로리 화면이 열린 창을 닫고 배지를 갱신합니다.
 *
 * 지우지 않는 것: 로그인 세션 자체(Firebase 가 관리)와, 이 모듈이 만든 잠금 화면.
 * 반환값에는 **값이 아니라 개수·키 이름만** 담습니다(로그·화면에 값이 남지 않게).
 */

import { AUTH_CLEARED_EVENT, STORAGE_NAMESPACE } from './config.mjs';
import { CLEAR_REASON } from './policy.mjs';

/** 비공개 값 보관소 — 로그인 상태에서만 넣고, 지우면 되살릴 수 없습니다. */
export function createPrivateRegistry() {
  const store = new Map();
  const cleanups = new Set();

  return Object.freeze({
    set(key, value) {
      store.set(String(key), value);
      return store.size;
    },
    get(key) {
      return store.has(String(key)) ? store.get(String(key)) : null;
    },
    has(key) {
      return store.has(String(key));
    },
    keys() {
      return Object.freeze([...store.keys()]);
    },
    get size() {
      return store.size;
    },
    /** 정리 함수 등록 — 로그아웃 때 호출되고 등록이 해제됩니다. */
    onClear(fn) {
      if (typeof fn !== 'function') throw new Error('INVALID_CLEANUP');
      cleanups.add(fn);
      return () => cleanups.delete(fn);
    },
    /** 값만 지웁니다(정리 함수는 유지). */
    clearValues() {
      const count = store.size;
      store.clear();
      return count;
    },
    /** 값 + 정리 함수 실행 + 등록 해제. */
    clearAll() {
      const clearedKeys = store.size;
      const keys = [...store.keys()];
      store.clear();
      let ranCleanups = 0;
      for (const fn of [...cleanups]) {
        cleanups.delete(fn);
        try { fn(); ranCleanups += 1; } catch { /* 정리 실패가 나머지를 막지 않는다 */ }
      }
      return { clearedKeys, keys, ranCleanups };
    }
  });
}

function clearStorage(storage, namespace, report) {
  if (!storage || typeof storage.length !== 'number' || typeof storage.key !== 'function') return;
  const doomed = [];
  try {
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (typeof key === 'string' && key.startsWith(namespace)) doomed.push(key);
    }
    for (const key of doomed) storage.removeItem(key);
  } catch {
    /* 저장소 접근이 막힌 브라우저(사생활 보호 모드 등)도 게이트를 멈추지 않는다 */
  }
  report.clearedStorageKeys.push(...doomed);
}

function clearDom(document, report) {
  if (!document || typeof document.querySelectorAll !== 'function') return;
  const selectors = ['[data-private="true"]', '[data-private]'];
  const removed = [];
  for (const selector of selectors) {
    let nodes = [];
    try { nodes = Array.from(document.querySelectorAll(selector)); } catch { nodes = []; }
    for (const node of nodes) {
      if (!node || removed.includes(node)) continue;
      try {
        if (typeof node.remove === 'function') node.remove();
        else if (node.parentNode && typeof node.parentNode.removeChild === 'function') node.parentNode.removeChild(node);
        else continue;
        removed.push(node);
      } catch { /* 무시 */ }
    }
  }
  report.removedNodes += removed.length;
}

/**
 * @param {object} options
 * @param {object} [options.registry] `createPrivateRegistry()`
 * @param {object} [options.storage] sessionStorage (namespace 키 제거)
 * @param {object} [options.localStorage]
 * @param {object} [options.document]
 * @param {string} [options.reason]
 * @param {string} [options.namespace]
 * @param {function} [options.createEvent] 기본 `new CustomEvent(name, {detail})`
 * @param {function} [options.now]
 */
export function clearPrivateState({
  registry = null,
  storage = null,
  localStorage = null,
  document = null,
  reason = CLEAR_REASON.MANUAL,
  namespace = STORAGE_NAMESPACE,
  createEvent = (name, detail) => new CustomEvent(name, { detail }),
  now = () => Date.now(),
  extra = null
} = {}) {
  const report = Object.freeze({
    ok: true,
    reason,
    at: new Date(now()).toISOString(),
    clearedKeys: 0,
    clearedKeyNames: Object.freeze([]),
    ranCleanups: 0,
    clearedStorageKeys: Object.freeze([]),
    removedNodes: 0,
    dispatched: false
  });

  const mutable = {
    clearedKeys: 0,
    clearedKeyNames: [],
    ranCleanups: 0,
    clearedStorageKeys: [],
    removedNodes: 0,
    dispatched: false
  };

  if (registry && typeof registry.clearAll === 'function') {
    const result = registry.clearAll();
    mutable.clearedKeys = result.clearedKeys;
    mutable.clearedKeyNames = result.keys;
    mutable.ranCleanups = result.ranCleanups;
  }

  if (typeof extra === 'function') {
    try { extra(); mutable.ranCleanups += 1; } catch { /* 무시 */ }
  }

  clearStorage(storage, namespace, mutable);
  clearStorage(localStorage, namespace, mutable);
  clearDom(document, mutable);

  if (document && typeof document.dispatchEvent === 'function') {
    try {
      document.dispatchEvent(createEvent(AUTH_CLEARED_EVENT, Object.freeze({ reason })));
      mutable.dispatched = true;
    } catch { /* 이벤트를 못 보내도 값은 이미 지웠다 */ }
  }

  return Object.freeze({
    ...report,
    clearedKeys: mutable.clearedKeys,
    clearedKeyNames: Object.freeze([...mutable.clearedKeyNames]),
    ranCleanups: mutable.ranCleanups,
    clearedStorageKeys: Object.freeze([...mutable.clearedStorageKeys]),
    removedNodes: mutable.removedNodes,
    dispatched: mutable.dispatched
  });
}
