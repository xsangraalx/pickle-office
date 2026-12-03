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
export function createOwnerVerifier({
  fetchImpl = null,
  getIdToken = null,
  databaseUrl = '',
  path = OWNER_VERIFY_PATH,
  now = () => Date.now()
} = {}) {
  let last = Object.freeze({ result: OWNER_VERIFY_RESULT.UNKNOWN, checkedAt: null, uid: null, detail: null });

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
