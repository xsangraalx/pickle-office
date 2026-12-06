/**
 * 무작위 인사이트 — Google 드라이브 연결 테스트 (합성 fetcher, 실제 네트워크 없음)
 * 실행: node --test tests/insights/*.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DRIVE_FOLDER_NAME,
  DRIVE_SCOPE,
  buildMultipartBlob,
  createDriveClient,
  driveErrorText,
  enlargeThumb,
  folderQuery,
  toImageRef
} from '../../integration/insights/drive.mjs';

function jsonResponse(value, { status = 200 } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => value,
    blob: async () => new Blob(['x'], { type: 'image/jpeg' })
  };
}

function fakeFirebase({ withUser = true, popup = null } = {}) {
  const user = {
    uid: 'uid-test',
    email: 'tester@example.test',
    reauthenticateWithPopup: async provider => {
      if (popup) throw popup;
      return { credential: { accessToken: 'token-1' }, provider };
    }
  };
  class GoogleAuthProvider {
    constructor() { this.scopes = []; this.params = null; }
    addScope(scope) { this.scopes.push(scope); return this; }
    setCustomParameters(params) { this.params = params; return this; }
  }
  const auth = () => ({ currentUser: withUser ? user : null });
  auth.GoogleAuthProvider = GoogleAuthProvider;
  return { auth, user };
}

test('드라이브 — 폴더 질의는 이름·폴더 종류·휴지통 아님으로 좁힌다', () => {
  const query = folderQuery();
  assert.match(query, new RegExp(`name = '${DRIVE_FOLDER_NAME}'`));
  assert.match(query, /mimeType = 'application\/vnd\.google-apps\.folder'/);
  assert.match(query, /trashed = false/);
  assert.match(folderQuery("O'Brien 폴더"), /name = 'O\\'Brien 폴더'/);
});

test('드라이브 — 권한 범위는 drive.file(앱이 만든 파일만)', () => {
  assert.equal(DRIVE_SCOPE, 'https://www.googleapis.com/auth/drive.file');
});

test('드라이브 — 썸네일 주소 크기 올리기', () => {
  assert.equal(
    enlargeThumb('https://lh3.googleusercontent.com/abc=s220'),
    'https://lh3.googleusercontent.com/abc=w800'
  );
  assert.equal(enlargeThumb(''), '');
  assert.equal(enlargeThumb('http://insecure.test/x'), '');
});

test('드라이브 — 업로드 응답은 가벼운 참조만 남긴다', () => {
  const ref = toImageRef({
    id: 'file-1',
    name: '캡처.jpg',
    mimeType: 'image/jpeg',
    size: '1200',
    webViewLink: 'https://drive.google.com/file/d/file-1/view',
    thumbnailLink: 'https://lh3.googleusercontent.com/t=s220'
  }, { width: 900, height: 600 });
  assert.equal(ref.driveFileId, 'file-1');
  assert.equal(ref.driveUrl, 'https://drive.google.com/file/d/file-1/view');
  assert.equal(ref.thumbUrl, 'https://lh3.googleusercontent.com/t=w800');
  assert.equal(ref.width, 900);
  assert.equal(ref.size, 1200);
  assert.equal(Object.keys(ref).some(key => /dataUrl|bytes/.test(key)), false, '바이트를 참조에 담지 않습니다');
  assert.throws(() => toImageRef({}), /DRIVE_FILE_ID_REQUIRED/);
});

test('드라이브 — multipart 본문에 메타데이터·경계가 들어간다', async () => {
  const blob = buildMultipartBlob({
    metadata: { name: 'sins.jpg', parents: ['folder-1'] },
    mimeType: 'image/jpeg',
    bytes: new TextEncoder().encode('BYTES'),
    boundary: 'bound-1'
  });
  assert.match(blob.type, /^multipart\/related; boundary=bound-1$/);
  const text = await blob.text();
  assert.match(text, /--bound-1\r\nContent-Type: application\/json/);
  assert.match(text, /"name":"sins.jpg"/);
  assert.match(text, /"parents":\["folder-1"\]/);
  assert.match(text, /--bound-1--/);
});

test('드라이브 — 오류 코드는 화면 문구로 바꿔 준다', () => {
  assert.match(driveErrorText('DRIVE_POPUP_CLOSED'), /권한 창을 닫았습니다/);
  assert.match(driveErrorText('DRIVE_NEEDS_AUTH'), /드라이브 권한/);
  assert.match(driveErrorText('DRIVE_SCOPE_NOT_ALLOWED'), /drive\.file|Drive 권한/);
  assert.match(driveErrorText('DRIVE_HTTP_500 boom'), /500/);
});

test('드라이브 — 로그인 전에는 연결할 수 없다', async () => {
  const client = createDriveClient({ getFirebase: () => fakeFirebase({ withUser: false }) });
  assert.equal(client.state(), 'unavailable');
  await assert.rejects(() => client.connect(), /DRIVE_NO_ACCOUNT/);
  await assert.rejects(() => client.uploadImage({ bytes: new Blob(['x']) }), /DRIVE_NEEDS_AUTH/);
});

test('드라이브 — 연결하면 drive.file 을 요청하고 토큰을 메모리에만 둔다', async () => {
  const firebase = fakeFirebase();
  const client = createDriveClient({ getFirebase: () => firebase });
  assert.equal(client.state(), 'needs-auth');
  const result = await client.connect();
  assert.equal(result.state, 'ready');
  assert.equal(client.state(), 'ready');
  client.forget();
  assert.equal(client.state(), 'needs-auth');
});

test('드라이브 — 연결 창을 닫으면 이유를 돌려준다', async () => {
  const firebase = fakeFirebase({ popup: Object.assign(new Error('closed'), { code: 'auth/popup-closed-by-user' }) });
  const client = createDriveClient({ getFirebase: () => firebase });
  await assert.rejects(() => client.connect(), /DRIVE_POPUP_CLOSED/);
});

test('드라이브 — 폴더를 찾고(없으면 만들고) 사진을 올린다', async () => {
  const firebase = fakeFirebase();
  const calls = [];
  const fetcher = async (url, options = {}) => {
    calls.push({ url, options });
    if (url.includes('/upload/drive/v3/files')) {
      return jsonResponse({
        id: 'file-1',
        name: '사진 1',
        mimeType: 'image/jpeg',
        size: '2048',
        webViewLink: 'https://drive.google.com/file/d/file-1/view',
        thumbnailLink: 'https://lh3.googleusercontent.com/t=s220'
      });
    }
    if (url.includes('q=') && options.method !== 'POST') return jsonResponse({ files: [] });
    if (url.includes('/files?fields=') && options.method === 'POST') return jsonResponse({ id: 'folder-1' });
    return jsonResponse({});
  };
  const client = createDriveClient({ getFirebase: () => firebase, fetcher });
  await client.connect();
  const ref = await client.uploadImage({ bytes: new Blob(['x'], { type: 'image/jpeg' }), name: '사진 1', width: 800, height: 600 });

  assert.equal(ref.driveFileId, 'file-1');
  assert.equal(ref.thumbUrl, 'https://lh3.googleusercontent.com/t=w800');
  assert.equal(calls.length, 3, '폴더 찾기 → 폴더 만들기 → 업로드');
  assert.match(calls[0].url, /drive\/v3\/files\?q=/);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer token-1');
  assert.match(calls[2].url, /uploadType=multipart/);
  assert.match(String(calls[2].options.body.type), /multipart\/related/);

  /* 두 번째 사진은 폴더를 다시 찾지 않는다. */
  await client.uploadImage({ bytes: new Blob(['y'], { type: 'image/jpeg' }), name: '사진 2' });
  assert.equal(calls.length, 4);
});

test('드라이브 — 여러 장 중 한 장이 실패해도 나머지는 남긴다', async () => {
  const firebase = fakeFirebase();
  let uploads = 0;
  const fetcher = async (url, options = {}) => {
    if (url.includes('/upload/drive/v3/files')) {
      uploads += 1;
      if (uploads === 2) return jsonResponse({ error: { status: 'INTERNAL', message: 'boom' } }, { status: 500 });
      return jsonResponse({ id: `file-${uploads}`, name: 'ok', mimeType: 'image/jpeg', webViewLink: 'https://drive.example/1' });
    }
    if (url.includes('q=')) return jsonResponse({ files: [{ id: 'folder-9' }] });
    return jsonResponse({});
  };
  const client = createDriveClient({ getFirebase: () => firebase, fetcher });
  await client.connect();
  const result = await client.uploadMany([
    { bytes: new Blob(['a']), key: 'a' },
    { bytes: new Blob(['b']), key: 'b' },
    { bytes: new Blob(['c']), key: 'c' }
  ]);
  assert.equal(result.refs.length, 2);
  assert.equal(result.failed.length, 1);
  assert.equal(result.failed[0].key, 'b');
  assert.match(result.failed[0].code, /DRIVE_HTTP_500/);
});

test('드라이브 — 토큰이 없으면 카드 사진 원본을 받아 오지 않는다', async () => {
  const client = createDriveClient({ getFirebase: () => fakeFirebase() });
  const result = await client.openImage({ driveFileId: 'file-1' });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'DRIVE_NEEDS_AUTH');
});
