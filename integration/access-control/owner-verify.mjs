/**
 * VILLAGE-OWNER-VERIFY | 소유자 판정을 **서버**에게 묻는다 (2026-12-03 P0)
 *
 * 배경 — 공개 저장소에 소유자 UID를 두지 않기로 한 정책 때문에 `config.mjs` 의
 * `OWNER_SCOPE.uid` 는 자리표시자(null)이고, 그 결과 공식 배포본에서는 소유자가
 * 로그인해도 `owner_unconfigured` 로 막혀 대표 명의 발신·개인 영역이 모두 닫힌다.
 *
 * 이 모듈은 대신 **RTDB 규칙이 소유자에게만 열어 주는 노드**(기본 `/ownerVerify`)를
 * ID 토큰으로 한 번 읽어 소유자를 판정한다. 저장소·화면 소스에는 UID가 없다.
 *
 *   규칙(콘솔에만 저장, 저장소에는 값 없음):
 *     "ownerVerify": { ".read": "auth != null && auth.uid === '<OWNER_UID>'", ".write": false }
 *
 * 판정
 *   - 200 ................. verified (규칙이 허용했다 = 소유자)  ※ 값이 null 이어도 규칙 통과가 근거
 *   - 401/403 ............. not_owner (다른 계정) — fail-closed 유지
 *   - 그 밖(네트워크·5xx) ... unknown (판정하지 않음. '소유자'로 승격하지 않는다)
 *   - 값에 uid 가 들어 있고 세션 uid 와 다르면 ... not_owner (방어)
 *
 * 주의: 클라이언트 판정은 위조될 수 있다. 실제 접근 경계는 RTDB 규칙(`/private` 등)이다.
 * 이 모듈은 "화면이 스스로 소유자임을 아는가"만 다룬다.
 */

export const OWNER_VERIFY_PATH = '/ownerVerify';
/**
 * 규칙 적용 여부를 **비로그인 상태에서도** 확인하는 공개 자식 노드.
 * `/ownerVerify` 의 `.read` 는 소유자에게만 열리므로 다른 계정은 401 을 받고, 그 401 만으로는
 * "소유자가 아니다"와 "규칙이 아직 반영되지 않았다"를 가를 수 없습니다. 자식은 부모의 조건부
 * 허용을 물려받지 않으므로(더 깊은 `.read: true`) 이 자식만 공개해 두면 규칙이 반영됐는지 알 수 있습니다.
 * 값이 없어도 200 이면 반영된 것입니다(판정 근거로만 쓰고 값은 두지 않아도 됩니다).
 */
export const OWNER_VERIFY_SCHEMA_PATH = '/ownerVerify/schema';
export const OWNER_VERIFY_RESULT = Object.freeze({
  VERIFIED: 'verified',
  NOT_OWNER: 'not_owner',
  UNKNOWN: 'unknown',
  NO_SESSION: 'no_session'
});

/**
 * @param {object} options
 * @param {(url:string) => Promise<{ok:boolean,status:number,json?:Function}>} options.fetchImpl
 * @param {() => Promise<string|null>} [options.getIdToken]
 * @param {string} options.databaseUrl
 * @param {string} [options.path]
 * @param {() => number} [options.now]
 */
/**
 * 세션 스냅샷에서 UID 를 꺼냅니다.
 *
 * 접근제어가 넘기는 두 모양이 다릅니다.
 *  - `access.status()`(= 부트가 paint 에 넘기는 값) → `{ account: { uid } }`
 *  - `access.authState()`(= 포로리 파사드) → `{ uid }`
 * 2026-12-03 배포본은 `snapshot.uid` 만 보다가 항상 null 로 조기 반환해 **소유자도 소유자로
 * 확인되지 않았습니다**(대표님 화면 '이 계정은 대표님 이름으로 보낼 수 없습니다(소유자 전용)' 지속).
 * 이 함수가 두 모양을 모두 받아 그 결함을 막습니다.
 *
 * @param {object|null} snapshot
 * @returns {string|null} 정규화된 UID (없으면 null)
 */
export function resolveSessionUid(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return null;
  const direct = typeof snapshot.uid === 'string' ? snapshot.uid.trim() : '';
  if (direct !== '') return direct;
  const account = snapshot.account;
  if (account && typeof account === 'object' && typeof account.uid === 'string' && account.uid.trim() !== '') {
    return account.uid.trim();
  }
  return null;
}

export function createOwnerVerifier({
  fetchImpl = null,
  getIdToken = null,
  databaseUrl = '',
  path = OWNER_VERIFY_PATH,
  now = () => Date.now()
} = {}) {  let last = Object.freeze({ result: OWNER_VERIFY_RESULT.UNKNOWN, checkedAt: null, uid: null, detail: null });

  async function verify({ uid = null } = {}) {
    last = Object.freeze({ result: OWNER_VERIFY_RESULT.UNKNOWN, checkedAt: now(), uid, detail: 'not_started' });
    if (typeof fetchImpl !== 'function') return finish(OWNER_VERIFY_RESULT.UNKNOWN, uid, 'no_fetch');
    if (!databaseUrl) return finish(OWNER_VERIFY_RESULT.UNKNOWN, uid, 'no_database_url');
    let token = null;
    try {
      token = typeof getIdToken === 'function' ? await getIdToken() : null;
    } catch (error) {
      return finish(OWNER_VERIFY_RESULT.UNKNOWN, uid, 'token_failed');
    }
    if (!token) return finish(OWNER_VERIFY_RESULT.NO_SESSION, uid, 'no_token');

    const url = databaseUrl + path + '.json?auth=' + encodeURIComponent(token);
    let response;
    try {
      response = await fetchImpl(url, { method: 'GET' });
    } catch (error) {
      return finish(OWNER_VERIFY_RESULT.UNKNOWN, uid, 'network');
    }
    const status = Number(response && response.status);
    if (status === 200 && response.ok !== false) {
      let payload = null;
      try { payload = typeof response.json === 'function' ? await response.json() : null; } catch (error) { payload = null; }
      /* 값에 uid 가 있으면 세션 uid 와 일치해야 한다(다른 계정 값 오염 방지). */
      if (payload && typeof payload === 'object' && typeof payload.uid === 'string' && uid && payload.uid !== uid) {
        return finish(OWNER_VERIFY_RESULT.NOT_OWNER, uid, 'uid_mismatch');
      }
      return finish(OWNER_VERIFY_RESULT.VERIFIED, uid, 'rule_allowed');
    }
    if (status === 401 || status === 403) return finish(OWNER_VERIFY_RESULT.NOT_OWNER, uid, 'denied');
    return finish(OWNER_VERIFY_RESULT.UNKNOWN, uid, 'status_' + (Number.isFinite(status) ? status : 'unknown'));
  }

  function finish(result, uid, detail) {
    last = Object.freeze({ result, checkedAt: now(), uid, detail });
    return last;
  }

  return Object.freeze({
    verify,
    last: () => last,
    isVerified: () => last.result === OWNER_VERIFY_RESULT.VERIFIED
  });
}

/**
 * 규칙 반영 여부 탐지 — 비로그인 GET 으로 공개 자식(`/ownerVerify/schema`)을 한 번 읽습니다.
 *   200 ............... 규칙 반영됨(값이 없어도 200)
 *   401/403 ........... 미반영(루트 `.read:false` 가 막음)
 *   그 밖(네트워크 등) .. unknown — '소유자 아님'으로 단정하지 않습니다.
 *
 * 이 탐지가 있어야 401 하나를 두 경우로 갈라 말할 수 있습니다.
 *   · 규칙 반영됨 + 다른 계정 → "소유자 아님(읽기 전용)"
 *   · 규칙 미반영          → "미확인"(규칙 반영 전에는 소유자도 401 이기 때문)
 *
 * @param {object} options
 * @param {(url:string) => Promise<{ok:boolean,status:number}>} options.fetchImpl
 * @param {string} options.databaseUrl
 * @param {string} [options.path]
 */
export function probeOwnerVerifyDeployment({
  fetchImpl = null,
  databaseUrl = '',
  path = OWNER_VERIFY_SCHEMA_PATH
} = {}) {
  const idle = Object.freeze({ state: 'unknown', status: null });
  if (typeof fetchImpl !== 'function' || !databaseUrl) return Promise.resolve(idle);
  let request;
  try {
    request = Promise.resolve(fetchImpl(databaseUrl + path + '.json', { method: 'GET' }));
  } catch (error) {
    return Promise.resolve(idle);
  }
  return request.then(
    response => {
      const status = Number(response && response.status);
      if (status === 200 && response.ok !== false) return Object.freeze({ state: 'deployed', status });
      if (status === 401 || status === 403) return Object.freeze({ state: 'missing', status });
      return Object.freeze({ state: 'unknown', status: Number.isFinite(status) ? status : null });
    },
    () => idle
  );
}
