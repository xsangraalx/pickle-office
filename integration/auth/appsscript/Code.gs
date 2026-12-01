/**
 * PICKLE AI VILLAGE — 주식수익률 시트 읽기 전용 웹앱 (Apps Script)
 *
 * ⚠️ 배포하지 않았습니다. 승인 뒤에만 배포합니다(승인 문서: downloads/village-final-approvals.md).
 * 이 파일은 **읽기 전용**이며 시트에 쓰지 않습니다. 새 서비스·유료 API 없음.
 *
 * 설치(승인 후)
 *  1) Google Apps Script 프로젝트(소유자 계정)에 이 파일을 붙이고 `appsscript.json` 으로 스코프를 제한.
 *  2) 스크립트 속성(Project Settings → Script properties)에만 값을 둔다(저장소에 넣지 않음):
 *       SHEET_ID            주식수익률 탭이 있는 스프레드시트 ID
 *       SHEET_TAB           탭 이름 (기본 '주식수익률')
 *       FIREBASE_PROJECT_ID gomdeng-pickle-office
 *       ALLOWED_EMAIL_SHA256 앞 32자 해시를 쉼표로 구분(화면 index.html 의 ALLOWED_EMAIL_SHA256 과 같은 값)
 *  3) 배포 → 웹 앱 → 실행 계정: 나 / 액세스: 모든 사용자(익명 포함). 토큰 검사는 이 코드가 한다.
 *
 * 응답 계약 (integration/docs/DATA-CONNECTION.md §3-1)
 *  { ok:true, code:'OK', tab, updatedAt, columns:[..], rows:[[..],..] }
 *  오류는 고정 코드만: TOKEN_MISSING / TOKEN_INVALID / EMAIL_NOT_ALLOWED / INTERNAL_ERROR
 *  - 행 값은 시트에 있는 그대로(블록 파싱은 브라우저의 investment-center/schema.mjs 가 한다).
 *  - 접근 로그·값 로그를 남기지 않는다(Logger.log 금지).
 */

function doGet(e) {
  try {
    var token = readToken(e);
    if (!token) return json({ ok: false, code: 'TOKEN_MISSING' });

    var principal = verifyIdToken(token);
    if (!principal.ok) return json({ ok: false, code: 'TOKEN_INVALID' });
    if (!isAllowed(principal.email)) return json({ ok: false, code: 'EMAIL_NOT_ALLOWED' });

    var props = PropertiesService.getScriptProperties();
    var sheetId = props.getProperty('SHEET_ID');
    if (!sheetId) return json({ ok: false, code: 'INTERNAL_ERROR' });

    var tab = props.getProperty('SHEET_TAB') || '주식수익률';
    var book = SpreadsheetApp.openById(sheetId);
    var sheet = book.getSheetByName(tab);
    if (!sheet) return json({ ok: false, code: 'INTERNAL_ERROR' });

    var range = sheet.getDataRange();
    var values = range.getValues();
    var width = values.reduce(function (max, row) { return Math.max(max, row.length); }, 0);
    var rows = values.map(function (row) {
      var out = [];
      for (var i = 0; i < width; i += 1) out.push(cell(row[i]));
      return out;
    });

    return json({
      ok: true,
      code: 'OK',
      tab: tab,
      updatedAt: new Date().toISOString(),
      columns: width,
      rows: rows
    });
  } catch (error) {
    /* 값·시트 ID·토큰을 로그에 남기지 않는다. */
    return json({ ok: false, code: 'INTERNAL_ERROR' });
  }
}

function readToken(e) {
  if (e && e.parameter && e.parameter.token) return String(e.parameter.token);
  var headers = (e && e.headers) || {};
  var auth = headers.Authorization || headers.authorization || '';
  var match = /^Bearer\s+(.+)$/i.exec(auth);
  return match ? match[1] : '';
}

/** Google 공개 토큰 정보 엔드포인트로 ID 토큰을 확인한다(무료, 서명 검증은 Google). */
function verifyIdToken(token) {
  var projectId = PropertiesService.getScriptProperties().getProperty('FIREBASE_PROJECT_ID') || 'gomdeng-pickle-office';
  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return { ok: false };
  var info = JSON.parse(res.getContentText());
  var nowSec = Math.floor(Date.now() / 1000);
  if (String(info.aud) !== projectId) return { ok: false };
  if (info.email_verified !== true && info.email_verified !== 'true') return { ok: false };
  if (Number(info.exp) < nowSec) return { ok: false };
  return { ok: true, email: String(info.email || ''), uid: String(info.sub || '') };
}

function isAllowed(email) {
  var list = (PropertiesService.getScriptProperties().getProperty('ALLOWED_EMAIL_SHA256') || '')
    .split(',')
    .map(function (value) { return value.trim().toLowerCase(); })
    .filter(Boolean);
  if (list.length === 0) return false; /* fail-closed */
  var hash = sha256Hex(String(email || '').trim ? String(email).trim().toLowerCase() : '');
  if (!hash) return false;
  return list.indexOf(hash.slice(0, 32)) >= 0;
}

function sha256Hex(text) {
  if (!text) return '';
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return digest.map(function (byte) {
    var value = byte < 0 ? byte + 256 : byte;
    return (value < 16 ? '0' : '') + value.toString(16);
  }).join('');
}

function cell(value) {
  if (value === null || value === undefined || value === '') return null;
  if (Object.prototype.toString.call(value) === '[object Date]') return value.toISOString();
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  return String(value);
}

function json(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}
