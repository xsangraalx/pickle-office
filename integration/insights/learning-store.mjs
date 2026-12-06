/**
 * 무작위 인사이트 → 러닝센터(AI Learning Hub) 저장소 (2026-12-07)
 *
 * 계약은 `index.html` `#learning` 과 **같은 것**을 씁니다(docs/learning-hub.md).
 *  - 항목 하나 = `PUT /learningHub/items/{id}.json` (id = 정규화 주소 sha256 앞 16자, `lh_…`)
 *  - 이미 있는 항목(같은 id 또는 같은 주소)은 **덮어쓰지 않고** 있다고 알립니다.
 *  - 새 인증 코드 없음 — 화면이 이미 쓰는 Firebase ID 토큰을 그대로 받아 씁니다.
 *
 * 하지 않는 것
 *  - 규칙 변경 없음. `/learningHub` 는 허용 계정만 읽고 씁니다(권한 없으면 401·403 으로 돌려줌).
 *  - 사용자가 러닝센터에서 손댄 항목(메모·상태·적용 기록)은 지우지 않습니다.
 *    이 기능이 만든 항목이고 아직 아무것도 안 했을 때만, 사용자가 확인한 이동에서만 지웁니다.
 */

import { normalizeUrl } from './insights.mjs';

const NODE = '/learningHub';
const ITEMS = '/learningHub/items';

function statusOf(status) {
  if (status === 401 || status === 403) return 'PERMISSION_DENIED';
  if (status === 404) return 'NOT_FOUND';
  return `HTTP_${status}`;
}

function toArray(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') return Object.values(value);
  return [];
}

/**
 * @param {object} options
 * @param {string} options.databaseURL
 * @param {() => Promise<{uid:string, token:string}|null>} options.getSession
 * @param {Function} [options.fetcher]
 * @param {() => number} [options.clock]
 */
export function createLearningStore({ databaseURL, getSession, fetcher = (...args) => fetch(...args), clock = () => Date.now() } = {}) {
  if (!databaseURL) throw new Error('DATABASE_URL_REQUIRED');
  if (typeof getSession !== 'function') throw new Error('SESSION_REQUIRED');

  let indexCache = null;

  async function session() {
    try {
      const value = await getSession();
      return value && value.uid && value.token ? value : null;
    } catch (error) {
      return null;
    }
  }

  function url(path, token) {
    return `${databaseURL}${path}.json?auth=${encodeURIComponent(token)}`;
  }

  async function request(path, token, { method = 'GET', body = null } = {}) {
    const response = await fetcher(url(path, token), {
      method,
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      headers: body === null ? undefined : { 'Content-Type': 'application/json' },
      body: body === null ? undefined : JSON.stringify(body)
    });
    if (!response || !response.ok) {
      const error = new Error(statusOf(response ? response.status : 0));
      error.status = response ? response.status : 0;
      throw error;
    }
    if (method === 'DELETE') {
      try { return await response.json(); } catch (error) { return null; }
    }
    return response.json();
  }

  /** 러닝센터 목록 한 번 — 중복(=같은 주소) 확인용. 실패하면 null. */
  async function loadIndex({ force = false } = {}) {
    if (indexCache && !force) return indexCache;
    const active = await session();
    if (!active) return null;
    try {
      const data = toArray(await request(ITEMS, active.token));
      indexCache = data.filter(item => item && item.id);
      return indexCache;
    } catch (error) {
      return null;
    }
  }

  function findExisting(learningItem, index) {
    const list = Array.isArray(index) ? index : [];
    if (!list.length) return null;
    const byId = list.find(item => item.id === learningItem.id);
    if (byId) return byId;
    const key = normalizeUrl(learningItem.url);
    if (!key) return null;
    return list.find(item => normalizeUrl(item.url) === key) || null;
  }

  /**
   * 러닝센터로 보냅니다. 같은 항목이 이미 있으면 아무것도 쓰지 않고 알려 줍니다.
   * @returns {Promise<{ok:boolean,status:string,code?:string,existing?:object,id:string}>}
   */
  async function publish(learningItem) {
    const id = learningItem && learningItem.id ? learningItem.id : '';
    if (!id) return { ok: false, status: 'error', code: 'ITEM_REQUIRED', id: '' };
    const active = await session();
    if (!active) return { ok: false, status: 'no-session', code: 'NO_SESSION', id };

    const existing = findExisting(learningItem, await loadIndex());
    if (existing) return { ok: true, status: 'exists', id, existing };

    try {
      const current = await request(`${ITEMS}/${encodeURIComponent(id)}`, active.token);
      if (current) {
        indexCache = [...(indexCache || []), current];
        return { ok: true, status: 'exists', id, existing: current };
      }
      await request(`${ITEMS}/${encodeURIComponent(id)}`, active.token, { method: 'PUT', body: learningItem });
      indexCache = [...(indexCache || []), learningItem];
      return { ok: true, status: 'created', id };
    } catch (error) {
      return { ok: false, status: error.status === 401 || error.status === 403 ? 'denied' : 'error', code: error.message, id };
    }
  }

  /**
   * 보낸 항목을 거둬들입니다(보낼 곳을 아카이브로 되돌릴 때).
   *  - 이 기능이 만든 항목(`fromInsight.id` 일치)만 지웁니다.
   *  - 러닝센터에서 상태·메모·적용 기록을 남겼으면 지우지 않고 그 사실을 알립니다.
   * @returns {Promise<{ok:boolean,status:string,code?:string}>}
   */
  async function unpublish({ id, insightId } = {}) {
    if (!id) return { ok: false, status: 'error', code: 'ITEM_REQUIRED' };
    const active = await session();
    if (!active) return { ok: false, status: 'no-session', code: 'NO_SESSION' };
    let item = null;
    try {
      item = await request(`${ITEMS}/${encodeURIComponent(id)}`, active.token);
    } catch (error) {
      if (error.status === 404) return { ok: true, status: 'missing' };
      return { ok: false, status: 'error', code: error.message };
    }
    if (!item) return { ok: true, status: 'missing' };
    if (!item.fromInsight || item.fromInsight.id !== insightId) {
      return { ok: false, status: 'not-mine', code: 'NOT_MINE', existing: item };
    }
    const touched = (item.status && item.status !== '미시청') || item.memo || item.applied === true || item.appliedNote;
    if (touched) return { ok: false, status: 'progress', code: 'HAS_PROGRESS', existing: item };
    try {
      await request(`${ITEMS}/${encodeURIComponent(id)}`, active.token, { method: 'DELETE' });
      indexCache = (indexCache || []).filter(entry => entry.id !== id);
      return { ok: true, status: 'deleted' };
    } catch (error) {
      return { ok: false, status: 'error', code: error.message };
    }
  }

  /**
   * 이 기능이 보낸 러닝센터 항목의 제목·요약을 맞춰 둡니다(인사이트에서 수정했을 때).
   * 사용자가 러닝센터에서 직접 고친 항목(`fromInsight` 가 없는 것)은 건드리지 않습니다.
   */
  async function updateMirror({ id, insightId, title, summary } = {}) {
    if (!id) return { ok: false, status: 'error', code: 'ITEM_REQUIRED' };
    const active = await session();
    if (!active) return { ok: false, status: 'no-session', code: 'NO_SESSION' };
    let item = null;
    try {
      item = await request(`${ITEMS}/${encodeURIComponent(id)}`, active.token);
    } catch (error) {
      return { ok: false, status: 'error', code: error.message };
    }
    if (!item) return { ok: false, status: 'missing', code: 'NOT_FOUND' };
    if (!item.fromInsight || item.fromInsight.id !== insightId) {
      return { ok: false, status: 'not-mine', code: 'NOT_MINE' };
    }
    const body = { updatedAt: new Date(clock()).toISOString() };
    /* 분야·상태·메모는 러닝센터 화면에서 바뀔 수 있어 건드리지 않습니다 — 제목·요약만 맞춥니다. */
    if (typeof title === 'string' && title.trim()) body.title = title.trim().slice(0, 160);
    if (typeof summary === 'string') body.summary = summary.trim().slice(0, 1000);
    try {
      await request(`${ITEMS}/${encodeURIComponent(id)}`, active.token, { method: 'PATCH', body });
      return { ok: true, status: 'updated' };
    } catch (error) {
      return { ok: false, status: 'error', code: error.message };
    }
  }

  return Object.freeze({
    loadIndex,
    findExisting,
    publish,
    unpublish,
    updateMirror,
    resetCache: () => { indexCache = null; },
    now: clock
  });
}
