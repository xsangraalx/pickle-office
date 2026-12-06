/**
 * 무작위 인사이트 — 사진을 Google 드라이브에 두는 모듈 (2026-12-06)
 *
 * 왜 드라이브인가
 *  - Firebase RTDB 는 사진 바이트(수백 KB × 여러 장)를 쌓아 두기엔 용량·다운로드 한도가 빠듯합니다.
 *  - 사진은 **로그인한 본인 Google 드라이브의 앱 전용 폴더**(`Pickle Office - 무작위 인사이트`)에 두고,
 *    RTDB 에는 파일 id·링크·썸네일 주소 같은 **가벼운 참조만** 남깁니다.
 *
 * 권한
 *  - `https://www.googleapis.com/auth/drive.file` — **이 앱이 만든 파일만** 다룰 수 있는 좁은 범위입니다.
 *    (드라이브 전체를 읽지 않습니다.) 처음 사진을 올릴 때 한 번 동의하면, 탭을 닫을 때까지 기억합니다.
 *  - 토큰은 **메모리에만** 둡니다(localStorage·RTDB 어디에도 저장하지 않음).
 *
 * 하지 않는 것
 *  - 새 인증 체계를 만들지 않습니다. 마을의 기존 Google 로그인(Firebase) 계정으로 재인증해 토큰만 받습니다.
 *  - 실패를 성공처럼 돌려주지 않습니다. 실패는 코드(`DRIVE_...`)로 던집니다.
 */

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const DRIVE_FOLDER_NAME = 'Pickle Office - 무작위 인사이트';
export const DRIVE_API = 'https://www.googleapis.com/drive/v3';
export const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
/** 액세스 토큰을 기억하는 시간 — 구글 토큰(약 1시간)보다 조금 짧게. */
export const TOKEN_TTL_MS = 45 * 60 * 1000;

/** 드라이브 폴더 찾기 질의 — 이름·폴더 종류·휴지통 아님·내 드라이브 바로 아래. */
export function folderQuery(name = DRIVE_FOLDER_NAME) {
  const safe = String(name).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return `name = '${safe}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false and 'root' in parents`;
}

/** 썸네일 주소 크기 올리기 — 드라이브는 `=s220` 같은 접미사로 크기를 정합니다. */
export function enlargeThumb(url, size = 'w800') {
  const value = String(url || '');
  if (!/^https:\/\//i.test(value)) return '';
  return value.replace(/=s\d+(-c)?$/, `=${size}`);
}

export function driveViewUrl(id) {
  return id ? `https://drive.google.com/file/d/${id}/view` : '';
}

/** 업로드 응답 → 저장용 참조(가벼운 값만). */
export function toImageRef(file, extra = {}) {
  const id = file && file.id ? String(file.id) : '';
  if (!id) throw new Error('DRIVE_FILE_ID_REQUIRED');
  return {
    key: extra.key || '',
    name: String((extra.name || (file && file.name) || '사진')).slice(0, 120),
    mime: String((extra.mime || (file && file.mimeType) || 'image/jpeg')).slice(0, 60),
    width: extra.width || null,
    height: extra.height || null,
    size: Number.isFinite(Number(extra.size)) ? Number(extra.size) : (Number(file && file.size) || null),
    driveFileId: id,
    driveUrl: (file && file.webViewLink) || driveViewUrl(id),
    thumbUrl: enlargeThumb(file && file.thumbnailLink)
  };
}

export function makeBoundary(random = Math.random) {
  return `pickle-insights-${Math.floor(random() * 1e12).toString(36)}`;
}

/**
 * multipart/related 본문(메타데이터 + 파일 바이트). 브라우저·노드 모두 `Blob` 으로 만듭니다.
 */
export function buildMultipartBlob({ metadata, mimeType = 'application/octet-stream', bytes, boundary = makeBoundary() }) {
  if (!bytes) throw new Error('DRIVE_BYTES_REQUIRED');
  const head = `--${boundary}\r\n`
    + 'Content-Type: application/json; charset=UTF-8\r\n\r\n'
    + `${JSON.stringify(metadata || {})}\r\n`
    + `--${boundary}\r\n`
    + `Content-Type: ${mimeType}\r\n\r\n`;
  const tail = `\r\n--${boundary}--\r\n`;
  return new Blob([head, bytes, tail], { type: `multipart/related; boundary=${boundary}` });
}

/** 오류 코드 → 화면에 보여 줄 한 줄. 모르는 코드는 그대로 보여 줍니다. */
export function driveErrorText(code) {
  const value = String(code || '');
  if (value === 'DRIVE_NO_ACCOUNT') return 'Google 로그인 후에 사진을 드라이브에 올릴 수 있습니다.';
  if (value === 'DRIVE_NEEDS_AUTH') return 'Google 드라이브 권한이 필요합니다. 「드라이브 연결」을 눌러 주세요.';
  if (value === 'DRIVE_POPUP_CLOSED') return '권한 창을 닫았습니다. 사진을 드라이브에 올리려면 다시 눌러 주세요.';
  if (value === 'DRIVE_USER_MISMATCH') return '로그인한 계정과 다른 계정을 골랐습니다. 같은 계정으로 다시 시도해 주세요.';
  if (value === 'DRIVE_SCOPE_NOT_ALLOWED') return '이 앱에 Drive 권한이 아직 허용되지 않았습니다(프로젝트 OAuth 동의 화면에 drive.file 추가 필요).';
  if (value === 'DRIVE_POPUP_BLOCKED') return '브라우저가 권한 창을 막았습니다. 주소창의 팝업 차단을 풀고 다시 눌러 주세요.';
  if (value === 'DRIVE_FOLDER_FAILED') return '드라이브 폴더를 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
  if (value.startsWith('DRIVE_HTTP_')) return `드라이브 응답 오류(${value.replace('DRIVE_HTTP_', '')}).`;
  return value || '드라이브를 쓰지 못했습니다.';
}

function mapAuthError(error) {
  const code = String((error && error.code) || '');
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return 'DRIVE_POPUP_CLOSED';
  if (code === 'auth/popup-blocked') return 'DRIVE_POPUP_BLOCKED';
  if (code === 'auth/user-mismatch') return 'DRIVE_USER_MISMATCH';
  if (code === 'auth/invalid-credential' || code === 'auth/credential-already-in-use') return 'DRIVE_NEEDS_AUTH';
  const message = String((error && error.message) || '');
  if (/invalid_scope|access_denied|insufficient/i.test(message)) return 'DRIVE_SCOPE_NOT_ALLOWED';
  return `DRIVE_FAILED: ${message || code || 'unknown'}`;
}

/**
 * @param {object} options
 * @param {() => any} options.getFirebase        `window.firebase` 를 돌려주는 함수(호출 시점에 읽음)
 * @param {Function} [options.fetcher]
 * @param {() => number} [options.now]
 * @param {string} [options.folderName]
 * @param {() => string} [options.origin]        썸네일이 막힐 때 대신 쓸 주소(선택)
 */
export function createDriveClient({
  getFirebase,
  fetcher = (...args) => fetch(...args),
  now = () => Date.now(),
  folderName = DRIVE_FOLDER_NAME
} = {}) {
  if (typeof getFirebase !== 'function') throw new Error('FIREBASE_GETTER_REQUIRED');
  let token = null;        /* { value, expiresAt } — 메모리에만 */
  let folderId = '';
  let folderUid = '';

  function firebase() {
    try {
      return getFirebase() || null;
    } catch (error) {
      return null;
    }
  }

  function auth() {
    const fb = firebase();
    try {
      return fb && typeof fb.auth === 'function' ? fb.auth() : null;
    } catch (error) {
      return null;
    }
  }

  function user() {
    const active = auth();
    return active && active.currentUser ? active.currentUser : null;
  }

  /** 'unavailable'(로그인 없음) · 'needs-auth'(권한 필요) · 'ready'(올릴 수 있음) */
  function state() {
    if (!user()) return 'unavailable';
    return token && token.expiresAt > now() ? 'ready' : 'needs-auth';
  }

  function requireToken() {
    if (!token || token.expiresAt <= now()) throw new Error('DRIVE_NEEDS_AUTH');
    return token.value;
  }

  /**
   * 사진 올리기 직전에 한 번 — 같은 Google 계정으로 재인증해 `drive.file` 액세스 토큰만 받습니다.
   * (새 로그인·계정 전환이 아니라 "이 앱이 만든 파일" 범위의 동의입니다.)
   */
  async function connect() {
    const fb = firebase();
    const active = user();
    if (!active) throw new Error('DRIVE_NO_ACCOUNT');
    const Provider = fb && fb.auth ? fb.auth.GoogleAuthProvider : null;
    if (!Provider) throw new Error('DRIVE_SDK_REQUIRED');
    const provider = new Provider();
    if (typeof provider.addScope === 'function') provider.addScope(DRIVE_SCOPE);
    if (typeof provider.setCustomParameters === 'function') {
      provider.setCustomParameters({
        prompt: 'consent',
        ...(active.email ? { login_hint: active.email } : {})
      });
    }
    let result;
    try {
      if (typeof active.reauthenticateWithPopup === 'function') {
        result = await active.reauthenticateWithPopup(provider);
      } else if (typeof active.linkWithPopup === 'function') {
        result = await active.linkWithPopup(provider);
      } else {
        throw new Error('DRIVE_POPUP_UNSUPPORTED');
      }
    } catch (error) {
      throw new Error(mapAuthError(error));
    }
    const accessToken = result && result.credential ? result.credential.accessToken : '';
    if (!accessToken) throw new Error('DRIVE_NEEDS_AUTH');
    token = { value: accessToken, expiresAt: now() + TOKEN_TTL_MS };
    folderId = '';
    folderUid = '';
    return { ok: true, state: 'ready' };
  }

  function forget() {
    token = null;
    folderId = '';
    folderUid = '';
  }

  async function call(path, { method = 'GET', body = null, headers = null } = {}) {
    const value = requireToken();
    const response = await fetcher(`${DRIVE_API}${path}`, {
      method,
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      headers: { Authorization: `Bearer ${value}`, ...(headers || {}) },
      ...(body === null ? {} : { body })
    });
    if (response.status === 401 || response.status === 403) {
      token = null;
      throw new Error(response.status === 401 ? 'DRIVE_NEEDS_AUTH' : 'DRIVE_HTTP_403');
    }
    if (!response.ok) {
      let detail = '';
      try {
        const data = await response.json();
        if (data && data.error) detail = `${data.error.status || ''} ${data.error.message || ''}`.trim();
      } catch (error) { /* 본문이 없을 수 있습니다 */ }
      throw new Error(`DRIVE_HTTP_${response.status}${detail ? ` ${detail}` : ''}`);
    }
    try {
      return await response.json();
    } catch (error) {
      return null;
    }
  }

  /** 앱 전용 폴더를 찾고, 없으면 만듭니다(같은 탭에서는 다시 찾지 않음). */
  async function ensureFolder() {
    const uid = user() ? user().uid : '';
    if (folderId && folderUid === uid) return folderId;
    const query = encodeURIComponent(folderQuery(folderName));
    const found = await call(`/files?q=${query}&spaces=drive&pageSize=1&fields=${encodeURIComponent('files(id,name)')}`);
    const first = found && Array.isArray(found.files) ? found.files[0] : null;
    if (first && first.id) {
      folderId = String(first.id);
      folderUid = uid;
      return folderId;
    }
    const created = await call(`/files?fields=${encodeURIComponent('id,name')}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: folderName, mimeType: 'application/vnd.google-apps.folder', parents: ['root'] })
    });
    if (!created || !created.id) throw new Error('DRIVE_FOLDER_FAILED');
    folderId = String(created.id);
    folderUid = uid;
    return folderId;
  }

  /**
   * 사진 한 장 업로드 → 저장용 참조.
   * @param {{bytes: Blob|ArrayBuffer, name?:string, mime?:string, width?:number, height?:number, size?:number, key?:string}} photo
   */
  async function uploadImage(photo = {}) {
    const bytes = photo.bytes;
    if (!bytes) throw new Error('DRIVE_BYTES_REQUIRED');
    const mime = photo.mime || 'image/jpeg';
    const parent = await ensureFolder();
    const boundary = makeBoundary();
    const payload = buildMultipartBlob({
      metadata: {
        name: String(photo.name || '인사이트 사진').slice(0, 120),
        mimeType: mime,
        parents: [parent],
        appProperties: { pickleOffice: 'insights' }
      },
      mimeType: mime,
      bytes,
      boundary
    });
    const value = requireToken();
    const fields = 'id,name,mimeType,size,webViewLink,thumbnailLink';
    const response = await fetcher(`${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=${encodeURIComponent(fields)}`, {
      method: 'POST',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      headers: {
        Authorization: `Bearer ${value}`,
        'Content-Type': `multipart/related; boundary=${boundary}`
      },
      body: payload
    });
    if (response.status === 401 || response.status === 403) {
      token = null;
      throw new Error('DRIVE_NEEDS_AUTH');
    }
    if (!response.ok) {
      let detail = '';
      try {
        const data = await response.json();
        if (data && data.error) detail = `${data.error.status || ''} ${data.error.message || ''}`.trim();
      } catch (error) { /* 무시 */ }
      throw new Error(`DRIVE_HTTP_${response.status}${detail ? ` ${detail}` : ''}`);
    }
    const file = await response.json();
    return toImageRef(file, photo);
  }

  /** 여러 장 — 한 장 실패가 전체를 막지 않게 모아서 돌려줍니다. */
  async function uploadMany(photos = []) {
    const refs = [];
    const failed = [];
    for (const photo of Array.isArray(photos) ? photos : []) {
      try {
        refs.push(await uploadImage(photo));
      } catch (error) {
        failed.push({ key: photo && photo.key ? photo.key : '', code: String((error && error.message) || error) });
        if (String(error && error.message) === 'DRIVE_NEEDS_AUTH') break;
      }
    }
    return { refs, failed };
  }

  /**
   * 카드에서 사진을 다시 볼 때 — 토큰이 있으면 원본 바이트를 받아 blob 주소로 보여 줍니다.
   * 토큰이 없으면 `null`(화면은 썸네일·드라이브 링크로 대신합니다).
   */
  async function openImage(ref = {}) {
    const id = ref.driveFileId ? String(ref.driveFileId) : '';
    if (!id) return { ok: false, code: 'DRIVE_FILE_ID_REQUIRED', url: '' };
    if (!token || token.expiresAt <= now()) return { ok: false, code: 'DRIVE_NEEDS_AUTH', url: '' };
    const response = await fetcher(`${DRIVE_API}/files/${encodeURIComponent(id)}?alt=media`, {
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      headers: { Authorization: `Bearer ${token.value}` }
    });
    if (response.status === 401 || response.status === 403) {
      token = null;
      return { ok: false, code: 'DRIVE_NEEDS_AUTH', url: '' };
    }
    if (!response.ok) return { ok: false, code: `DRIVE_HTTP_${response.status}`, url: '' };
    try {
      const blob = await response.blob();
      const url = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(blob)
        : '';
      return { ok: Boolean(url), code: url ? '' : 'DRIVE_BLOB_UNAVAILABLE', url };
    } catch (error) {
      return { ok: false, code: `DRIVE_BLOB_FAILED`, url: '' };
    }
  }

  return Object.freeze({ state, connect, forget, uploadImage, uploadMany, ensureFolder, openImage, uploadFolder: () => folderId });
}
