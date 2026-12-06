/**
 * 무작위 인사이트 — 저장소 (2026-12-06)
 *
 * 어디에 저장하는가
 *  - 로그인 상태: Firebase RTDB `insightsPrivate/{uid}/items/{id}` · `insightsPrivate/{uid}/meta`
 *      · 규칙: `.read/.write = auth != null && auth.uid === $uid` (소유자 본인만)
 *      · 화면은 ID 토큰(`?auth=`)으로 읽고 씁니다. 새 인증 코드를 만들지 않습니다.
 *  - 로그인 없음/데모: `localStorage` (이 브라우저에만, 기기 간 공유 없음)
 *  - 로그인은 했는데 RTDB 가 거절(규칙 미반영 등): **로컬 보관함에 넣고 `pending` 에 표시**한 뒤,
 *    다음에 열 때 한 번 올려 봅니다(같은 id 로 PUT 하므로 중복이 생기지 않습니다).
 *
 * 하지 않는 것
 *  - 폴링하지 않습니다. 읽기는 화면을 열 때 한 번뿐입니다(무료 한도 보호).
 *  - 실패를 성공처럼 돌려주지 않습니다. 저장 위치와 이유를 그대로 반환합니다.
 *  - **사진 바이트를 RTDB 에 올리지 않습니다.** 사진 원본은 Google 드라이브(`drive.mjs`)에 두고,
 *    여기서는 저장 직전에 `dataUrl` 을 떼어 냅니다(`stripImageBytes`). 로컬 보관함에는 그대로 둡니다.
 */

import { stripImageBytes } from './insights.mjs';

export const DEFAULT_LOCAL_KEY = 'village.insights.local.v1';
export const PENDING_KEY = 'village.insights.pending.v1';
export const META_KEY = 'village.insights.meta.v1';

function toArray(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') return Object.values(value);
  return [];
}

function safeParse(raw, fallback) {
  try {
    const value = JSON.parse(raw);
    return value == null ? fallback : value;
  } catch (error) {
    return fallback;
  }
}

function memoryStorage() {
  const map = new Map();
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: key => { map.delete(key); }
  };
}

function describeStatus(status) {
  if (status === 401 || status === 403) return 'PERMISSION_DENIED';
  if (status === 404) return 'NOT_FOUND';
  return `HTTP_${status}`;
}

/**
 * @param {object} options
 * @param {string} options.databaseURL
 * @param {() => Promise<{uid:string, token:string}|null>} options.getSession  로그인 세션(없으면 null)
 * @param {Function} [options.fetcher]
 * @param {Storage} [options.storage]
 * @param {() => number} [options.clock]
 */
export function createInsightsStore({
  databaseURL,
  getSession,
  fetcher = (...args) => fetch(...args),
  storage = globalThis.localStorage,
  localKey = DEFAULT_LOCAL_KEY,
  clock = () => Date.now()
} = {}) {
  if (!databaseURL) throw new Error('DATABASE_URL_REQUIRED');
  if (typeof getSession !== 'function') throw new Error('SESSION_REQUIRED');
  const box = storage || memoryStorage();

  function readJson(key, fallback) {
    try {
      return safeParse(box.getItem(key), fallback);
    } catch (error) {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      box.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      return false;
    }
  }

  function readLocalItems() {
    return toArray(readJson(localKey, []));
  }

  function writeLocalItems(items) {
    return writeJson(localKey, items);
  }

  function readPending() {
    return toArray(readJson(PENDING_KEY, []));
  }

  function writePending(items) {
    return writeJson(PENDING_KEY, items);
  }

  function readLocalMeta() {
    const meta = readJson(META_KEY, {});
    return meta && typeof meta === 'object' ? meta : {};
  }

  function writeLocalMeta(meta) {
    return writeJson(META_KEY, meta);
  }

  function mergedDismissed(stored, local) {
    const set = new Set([
      ...(Array.isArray(stored && stored.dismissed) ? stored.dismissed : []),
      ...(Array.isArray(local && local.dismissed) ? local.dismissed : [])
    ]);
    return [...set];
  }

  async function session() {
    try {
      const value = await getSession();
      if (value && value.uid && value.token) return value;
      return null;
    } catch (error) {
      return null;
    }
  }

  function url(path, token) {
    return `${databaseURL}/${path}.json?auth=${encodeURIComponent(token)}`;
  }

  async function request(path, token, { method = 'GET', body = null } = {}) {
    const response = await fetcher(url(path, token), {
      method,
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      headers: body === null ? undefined : { 'Content-Type': 'application/json' },
      body: body === null ? undefined : JSON.stringify(body)
    });
    if (!response.ok) {
      const error = new Error(describeStatus(response.status));
      error.status = response.status;
      throw error;
    }
    if (method === 'DELETE' || method === 'PUT') {
      try { return await response.json(); } catch (error) { return null; }
    }
    return response.json();
  }

  function localStorageStatus(note) {
    return {
      mode: 'local',
      label: '이 브라우저',
      note: note || '로그인하면 비공개 저장소에 보관됩니다. 지금은 이 기기의 브라우저에만 남습니다.',
      writable: true
    };
  }

  /**
   * 화면을 열 때 한 번. 로컬 보관함에 밀린 항목이 있으면 조용히 한 번 올려 봅니다.
   */
  async function load() {
    const localItems = readLocalItems();
    const localMeta = readLocalMeta();
    const active = await session();

    if (!active) {
      return {
        items: localItems,
        dismissed: mergedDismissed(null, localMeta),
        storage: localStorageStatus(),
        error: null
      };
    }

    let stored = null;
    let error = null;
    try {
      stored = await request(`insightsPrivate/${active.uid}/items`, active.token);
    } catch (failure) {
      error = failure.status === 401 || failure.status === 403
        ? '비공개 저장소 권한이 없습니다(RTDB 규칙 확인 필요)'
        : `불러오기 실패: ${failure.message}`;
      return {
        items: [...localItems, ...readPending()],
        dismissed: mergedDismissed(null, localMeta),
        storage: localStorageStatus('비공개 저장소를 읽지 못해 이 브라우저 보관함을 보여 줍니다.'),
        error
      };
    }

    let storedMeta = null;
    try {
      storedMeta = await request(`insightsPrivate/${active.uid}/meta`, active.token);
    } catch (failure) {
      storedMeta = null;
    }

    /* 밀린 항목 올리기 — 같은 id 로 PUT 하므로 중복이 생기지 않습니다. 사진 바이트는 떼고 올립니다. */
    const pending = readPending();
    const stillPending = [];
    for (const item of pending) {
      try {
        await request(`insightsPrivate/${active.uid}/items/${item.id}`, active.token, { method: 'PUT', body: stripImageBytes(item) });
      } catch (failure) {
        stillPending.push(item);
      }
    }
    if (stillPending.length !== pending.length) writePending(stillPending);
    if (localItems.length) writeLocalItems([]);

    const storedItems = toArray(stored);
    const byId = new Map();
    for (const item of [...storedItems, ...stillPending]) {
      if (item && item.id) byId.set(item.id, item);
    }

    return {
      items: [...byId.values()],
      dismissed: mergedDismissed(storedMeta, localMeta),
      storage: stillPending.length
        ? localStorageStatus(`비공개 저장소에 아직 못 올린 항목 ${stillPending.length}건이 있습니다.`)
        : { mode: 'live', label: '비공개 저장소', note: '로그인한 계정에만 보입니다(RTDB 비공개 경로).', writable: true },
      error: null
    };
  }

  async function put(item) {
    if (!item || !item.id) throw new Error('ITEM_REQUIRED');
    const active = await session();
    if (!active) {
      const items = readLocalItems().filter(entry => entry.id !== item.id);
      items.push(item);
      if (!writeLocalItems(items)) {
        return { ok: false, stored: 'none', error: 'LOCAL_FULL' };
      }
      return { ok: true, stored: 'local', storage: localStorageStatus() };
    }
    try {
      await request(`insightsPrivate/${active.uid}/items/${item.id}`, active.token, { method: 'PUT', body: stripImageBytes(item) });
      const pending = readPending().filter(entry => entry.id !== item.id);
      writePending(pending);
      return { ok: true, stored: 'live', storage: { mode: 'live', label: '비공개 저장소', note: '로그인한 계정에만 보입니다(RTDB 비공개 경로).', writable: true } };
    } catch (failure) {
      if (failure.status === 401 || failure.status === 403) {
        const pending = readPending().filter(entry => entry.id !== item.id);
        pending.push(item);
        writePending(pending);
        return {
          ok: true,
          stored: 'pending',
          storage: localStorageStatus('비공개 저장소 권한이 없어 이 브라우저에 보관했습니다. 다음에 열 때 한 번 더 올려 봅니다.'),
          warning: 'PERMISSION_DENIED'
        };
      }
      return { ok: false, stored: 'none', error: failure.message };
    }
  }

  async function remove(id) {
    if (!id) throw new Error('ITEM_ID_REQUIRED');
    writeLocalItems(readLocalItems().filter(item => item.id !== id));
    writePending(readPending().filter(item => item.id !== id));
    const active = await session();
    if (!active) return { ok: true, stored: 'local' };
    try {
      await request(`insightsPrivate/${active.uid}/items/${id}`, active.token, { method: 'DELETE' });
      return { ok: true, stored: 'live' };
    } catch (failure) {
      if (failure.status === 401 || failure.status === 403) return { ok: true, stored: 'local', warning: 'PERMISSION_DENIED' };
      if (failure.status === 404) return { ok: true, stored: 'live' };
      return { ok: false, error: failure.message };
    }
  }

  /** 지운 예시 목록 — 로컬에 먼저 남기고, 로그인 상태면 비공개 저장소에도 남깁니다. */
  async function saveDismissed(dismissed) {
    const list = [...new Set(toArray(dismissed).map(String))];
    writeLocalMeta({ ...readLocalMeta(), dismissed: list, updatedAt: new Date(clock()).toISOString() });
    const active = await session();
    if (!active) return { ok: true, stored: 'local' };
    try {
      await request(`insightsPrivate/${active.uid}/meta`, active.token, {
        method: 'PATCH',
        body: { dismissed: list, updatedAt: new Date(clock()).toISOString() }
      });
      return { ok: true, stored: 'live' };
    } catch (failure) {
      if (failure.status === 401 || failure.status === 403) return { ok: true, stored: 'local', warning: 'PERMISSION_DENIED' };
      return { ok: false, error: failure.message };
    }
  }

  return Object.freeze({ load, put, remove, saveDismissed });
}
