// Owner-only RTDB adapter. Server rules must independently enforce owner UID.
/**
 * `investmentPrivate/{uid}/ledger` — 소유자 전용 개인 장부 저장소.
 *
 * ⚠️ 이 노드에는 장부(`trades`) 말고도 **이전 스냅샷(`opening`)** 이 형제로 함께 삽니다.
 *    저장은 노드 전체 교체(PUT)라서, `GET` 으로 읽은 형제 값을 그대로 되돌려 함께 쓰지 않으면
 *    사용자가 첫 거래를 저장하는 순간 초기 보유(`opening`)가 지워집니다. 그래서:
 *      - `load()` 가 `trades` 가 아닌 형제 값(특히 `opening`)을 그대로 기억하고,
 *      - `save()` 가 그 값을 payload 에 다시 실어 보냅니다.
 *      - 한 번도 읽지 않은 상태(형제 값 미확인)에서는 저장하지 않습니다(fail-closed).
 *    동시 저장은 `If-Match`(ETag)로 막습니다 — 형제 값이 바뀐 것도 412 로 드러납니다.
 */
export function createPrivateLedgerStore({ databaseURL, getSession, fetcher = fetch }) {
  const session = async () => {
    const s = await getSession();
    if (!s?.ownerVerified || !s.uid || !s.token) throw new Error('Owner authentication required');
    return s;
  };
  const endpoint = s => new URL('/investmentPrivate/' + encodeURIComponent(s.uid) + '/ledger.json', databaseURL);

  /** 마지막 GET 에서 확인한 `trades` 외 형제 값 — `opening` 이 여기 있습니다. 없으면 null(아직 안 읽음). */
  let siblings = null;

  const request = async (method, body, version) => {
    const s = await session();
    const url = endpoint(s);
    url.searchParams.set('auth', s.token);
    const headers = { 'X-Firebase-ETag': 'true' };
    if (method === 'PUT') {
      if (!version) throw new Error('Version required');
      headers['If-Match'] = version;
      headers['Content-Type'] = 'application/json';
    }
    const r = await fetcher(url, {
      method, headers, cache: 'no-store', referrerPolicy: 'no-referrer',
      ...(method === 'PUT' ? { body: JSON.stringify(body) } : {})
    });
    if (r.status === 412) throw new Error('Concurrent update; reload before saving');
    if (!r.ok) throw new Error('Private storage unavailable: ' + r.status);
    const data = await r.json();
    const current = await session();
    if (current.uid !== s.uid) throw new Error('Session changed');
    return { data, version: r.headers.get('ETag') };
  };

  /** RTDB 는 배열도 객체로 돌려줄 때가 있어 둘 다 받습니다. */
  const asRows = value => {
    if (Array.isArray(value)) return value;
    if (value && typeof value === 'object') return Object.values(value);
    return [];
  };

  return {
    async load() {
      const r = await request('GET');
      const data = r.data && typeof r.data === 'object' && !Array.isArray(r.data) ? r.data : {};
      const next = {};
      for (const [key, value] of Object.entries(data)) if (key !== 'trades') next[key] = value;
      siblings = next;
      return { trades: asRows(data.trades), opening: asRows(data.opening), version: r.version };
    },
    async save(trades, version) {
      if (!Array.isArray(trades)) throw new Error('Invalid ledger');
      // 형제(opening) 값을 모르는 전체 교체는 금지 — 초기 보유를 지우지 않습니다.
      if (!siblings) throw new Error('Ledger must be loaded before saving');
      const payload = { schemaVersion: siblings.schemaVersion ?? 1, ...siblings, trades };
      return request('PUT', payload, version);
    }
  };
}
