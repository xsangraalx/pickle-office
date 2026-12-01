/**
 * MASTER-INTEGRATION | Apps Script 웹앱 로직 검증 (실행 환경 스텁, 배포 아님)
 *
 * `integration/auth/appsscript/Code.gs` 를 Node vm 에서 실제로 실행해
 * AUTH-01~05 동작을 확인합니다. Apps Script 전역(PropertiesService·UrlFetchApp·
 * SpreadsheetApp·Utilities·ContentService)은 스텁이며, **실제 배포·Google 호출 검증이 아닙니다.**
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const source = fs.readFileSync(path.resolve(repo, 'integration/auth/appsscript/Code.gs'), 'utf8');

const PROJECT = 'demo-project';
const API_KEY = 'public-web-api-key';
const SHEET_ID = 'sheet-id-not-printed';
const EMAIL = 'owner@example.test';
const HASH = crypto.createHash('sha256').update(EMAIL, 'utf8').digest('hex');
// 고정 날짜를 쓰면 그 날이 지난 뒤 만료 검사가 먼저 걸려 테스트가 시간에 따라 깨집니다.
// 토큰 만료 판정은 실제 시계(Code.gs 의 Date.now)와 같은 기준을 써야 합니다.
const NOW = Date.now();

const b64u = value => Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');

function tokenWith(claims) {
  return `${b64u({ alg: 'RS256', kid: 'stub' })}.${b64u(claims)}.signature-not-checked-here`;
}

const claims = (overrides = {}) => ({
  iss: `https://securetoken.google.com/${PROJECT}`,
  aud: PROJECT,
  sub: 'uid-1',
  exp: Math.floor(NOW / 1000) + 3600,
  email: EMAIL,
  email_verified: true,
  ...overrides
});

const SHEET_ROWS = [
  ['날짜', '발행수', '방문자', '숨은열'],
  ['2026-11-30', 12, 340, 'PRIVATE_EXTRA'],
  ['2026-12-01', 13, 355, 'PRIVATE_EXTRA_2']
];

function makeEnv({ properties = {}, lookup = 'ok', sheetRows = SHEET_ROWS, asOf = null, lookupEmail = EMAIL } = {}) {
  const store = {
    FIREBASE_PROJECT_ID: PROJECT,
    FIREBASE_WEB_API_KEY: API_KEY,
    SHEET_ID,
    FIELD_MAP: 'A=date,B=published,C=visitors',
    ALLOWED_EMAIL_SHA256: HASH.slice(0, 32),
    ALLOWED_UIDS: 'uid-1',
    ...properties
  };
  const env = {
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: key => store[key] ?? null })
    },
    UrlFetchApp: {
      fetch: () => ({
        getResponseCode: () => (lookup === 'ok' ? 200 : 400),
        getContentText: () => JSON.stringify(lookup === 'ok' ? { users: [{ localId: 'uid-1', email: lookupEmail, emailVerified: true }] } : { error: { message: 'INVALID_ID_TOKEN' } })
      })
    },
    SpreadsheetApp: {
      openById: () => ({
        getSheets: () => [sheet()],
        getSheetByName: name => (name === '요약' ? sheet() : null)
      })
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      computeDigest: (_algorithm, value) => [...Buffer.from(crypto.createHash('sha256').update(String(value), 'utf8').digest())].map(byte => (byte > 127 ? byte - 256 : byte)),
      base64Decode: value => Uint8Array.from(Buffer.from(String(value), 'base64')),
      newBlob: bytes => ({ getDataAsString: () => Buffer.from(bytes).toString('utf8') })
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: text => ({ text, setMimeType() { return this; }, getContent: () => text })
    },
    Date,
    JSON,
    String,
    Number,
    RegExp,
    isNaN,
    decodeURIComponent,
    encodeURIComponent
  };

  function sheet() {
    return {
      getDataRange: () => ({ getValues: () => sheetRows }),
      getRange: () => ({ getValue: () => asOf })
    };
  }

  const context = vm.createContext(env);
  vm.runInContext(source, context, { filename: 'Code.gs' });
  return context;
}

function call(env, fn, arg) {
  const output = env[fn](arg);
  return JSON.parse(output.getContent());
}

const post = (body, extra = {}) => ({ postData: { contents: JSON.stringify(body) }, parameter: {}, ...extra });

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('APPS-01 AUTH-01 GET 으로는 토큰도 데이터도 받지 않는다', () => {
  const env = makeEnv();
  const result = call(env, 'doGet', { parameter: { idToken: tokenWith(claims()) } });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'TOKEN_MISSING');
  assert.equal(result.rows, undefined);
});

test('APPS-02 AUTH-01 URL 파라미터 토큰은 무시한다', () => {
  const env = makeEnv();
  const result = call(env, 'doPost', { parameter: { idToken: tokenWith(claims()) }, postData: { contents: '' } });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'TOKEN_MISSING');
});

test('APPS-03 AUTH-02 프로젝트 설정이 없으면 닫힌다', () => {
  const env = makeEnv({ properties: { FIREBASE_PROJECT_ID: '' } });
  const result = call(env, 'doPost', post({ idToken: tokenWith(claims()) }));
  assert.equal(result.code, 'TRANSPORT_NOT_VERIFIED');
  assert.equal(result.rows, undefined);
});

test('APPS-04 AUTH-02 발급자·대상·만료를 직접 확인한다', () => {
  const env = makeEnv();
  assert.equal(call(env, 'doPost', post({ idToken: tokenWith(claims({ iss: 'https://securetoken.google.com/other' })) })).code, 'ISSUER_MISMATCH');
  assert.equal(call(env, 'doPost', post({ idToken: tokenWith(claims({ aud: 'other' })) })).code, 'AUDIENCE_MISMATCH');
  assert.equal(call(env, 'doPost', post({ idToken: tokenWith(claims({ exp: Math.floor(NOW / 1000) - 10 })) })).code, 'TOKEN_EXPIRED');
  assert.equal(call(env, 'doPost', post({ idToken: tokenWith(claims({ sub: 'other-uid' })) })).code, 'TOKEN_INVALID');
});

test('APPS-05 Google 검증 실패·이메일 미검증·비허용 계정 거부', () => {
  assert.equal(call(makeEnv({ lookup: 'bad' }), 'doPost', post({ idToken: tokenWith(claims()) })).code, 'TOKEN_INVALID');
  const env = makeEnv();
  assert.equal(call(env, 'doPost', post({ idToken: 'not-a-jwt' })).code, 'TOKEN_INVALID');
  assert.equal(call(env, 'doPost', post({ idToken: tokenWith(claims({ email: 'stranger@example.test' })) })).code, 'TOKEN_INVALID', '클레임과 계정 정보가 다르면 거부');
  assert.equal(call(makeEnv({ lookupEmail: 'stranger@example.test' }), 'doPost', post({ idToken: tokenWith(claims({ email: 'stranger@example.test' })) })).code, 'EMAIL_NOT_ALLOWED');
});

test('APPS-05B 채티 4-1 — 이메일 해시와 UID 를 모두 확인한다', () => {
  const noUid = makeEnv({ properties: { ALLOWED_UIDS: 'other-uid' } });
  assert.equal(call(noUid, 'doPost', post({ idToken: tokenWith(claims()) })).code, 'UID_NOT_ALLOWED');
  const missing = makeEnv({ properties: { ALLOWED_UIDS: '' } });
  assert.equal(call(missing, 'doPost', post({ idToken: tokenWith(claims()) })).code, 'TRANSPORT_NOT_VERIFIED', 'UID 목록 미설정이면 닫힘');
});

test('APPS-06 AUTH-03 FIELD_MAP 이 없거나 틀리면 데이터를 주지 않는다', () => {
  const missing = makeEnv({ properties: { FIELD_MAP: '' } });
  assert.equal(call(missing, 'doPost', post({ idToken: tokenWith(claims()) })).code, 'TRANSPORT_NOT_VERIFIED');
  const bad = makeEnv({ properties: { FIELD_MAP: 'A=date,bad,B=x' } });
  assert.equal(call(bad, 'doPost', post({ idToken: tokenWith(claims()) })).code, 'TRANSPORT_NOT_VERIFIED');
  const duplicated = makeEnv({ properties: { FIELD_MAP: 'A=date,B=date' } });
  assert.equal(call(duplicated, 'doPost', post({ idToken: tokenWith(claims()) })).code, 'TRANSPORT_NOT_VERIFIED');
});

test('APPS-07 성공 응답은 매핑한 열만, 조회 시각과 기준 시각을 분리한다', () => {
  const env = makeEnv();
  const result = call(env, 'doPost', post({ idToken: tokenWith(claims()) }));
  assert.equal(result.ok, true, result.code ?? '');
  assert.deepEqual(result.columns, ['date', 'published', 'visitors']);
  assert.equal(result.rows.length, 2);
  assert.deepEqual(Object.keys(result.rows[0]).sort(), ['date', 'published', 'visitors']);
  assert.equal(result.rows[0].published, 12);
  assert.ok(!JSON.stringify(result).includes('PRIVATE_EXTRA'), '숨은 열 미포함');
  assert.ok(result.fetchedAt.endsWith('Z'));
  assert.equal(result.dataAsOf, null, '기준 시각 미확인 → null (조회 시각으로 대체하지 않음)');
});

test('APPS-08 AUTH-05 기준 시각 셀이 있으면 그 값을 쓴다', () => {
  const env = makeEnv({ properties: { DATA_AS_OF_CELL: 'B1' }, asOf: new Date('2026-11-30T00:00:00Z') });
  const result = call(env, 'doPost', post({ idToken: tokenWith(claims()) }));
  assert.equal(result.ok, true);
  assert.equal(result.dataAsOf, '2026-11-30T00:00:00.000Z');
  assert.notEqual(result.dataAsOf, result.fetchedAt);
});

test('APPS-09 오류 응답은 고정 코드만, 값·시트 ID·이메일을 담지 않는다', () => {
  const env = makeEnv({ properties: { SHEET_NAME: '없는탭' } });
  const result = call(env, 'doPost', post({ idToken: tokenWith(claims()) }));
  assert.equal(result.ok, false);
  assert.equal(result.code, 'INTERNAL_ERROR');
  const serialized = JSON.stringify(result);
  for (const secret of [SHEET_ID, EMAIL, 'PRIVATE_EXTRA', HASH]) assert.ok(!serialized.includes(secret), secret);
});

test('APPS-10 알 수 없는 파라미터가 와도 데이터 경로가 열리지 않는다', () => {
  const env = makeEnv();
  const result = call(env, 'doPost', post({ idToken: tokenWith(claims()), sheetId: 'attacker-sheet', fieldMap: 'A=x' }));
  assert.equal(result.ok, true);
  assert.deepEqual(result.columns, ['date', 'published', 'visitors'], '클라이언트가 FIELD_MAP 을 바꾸지 못한다');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`APPS-SCRIPT: ALL ${count} TEST GROUPS PASSED (스텁 실행 · 실제 배포 검증 아님)`);
