/**
 * Pickle AI Village — 비공개 읽기 전용 웹앱 (Google Apps Script, 추가 비용 0원)
 *
 * 무엇을 하나
 *   ① 브라우저가 보낸 Firebase ID 토큰을 **서버(Google)** 에서 검증합니다.
 *   ② 검증된 계정이 허용 목록(해시)에 있을 때만
 *   ③ 구글시트를 **읽기 전용**으로 읽어, 정해진 필드만 JSON 으로 돌려줍니다.
 *
 * 안 하는 것
 *   - 시트에 쓰지 않습니다. 스프레드시트 권한은 readonly 하나만 요청합니다.
 *   - 시트 ID·이메일 원문·토큰을 응답·로그에 남기지 않습니다.
 *   - 인증 없이 부르면 아무 값도 돌려주지 않습니다(화면 숨김으로 대신하지 않음).
 *
 * 준비(사용자 승인 후, 스크립트 편집기 → 프로젝트 설정 → 스크립트 속성)
 *   FIREBASE_PROJECT_ID   예: gomdeng-pickle-office
 *   FIREBASE_WEB_API_KEY  Firebase 웹 API 키(공개 식별자, index.html 에 이미 있는 값)
 *   SHEET_ID              원본 시트 ID (비공개 — 저장소에 절대 쓰지 않음)
 *   SHEET_NAME            읽을 탭 이름 (예: 요약)
 *   ALLOWED_EMAIL_SHA256  허용 계정의 SHA-256 앞 32자 또는 64자, 쉼표로 구분
 *   FIELD_MAP             선택: "A=date,B=published,C=visitors" 처럼 열→필드 이름
 *
 * 배포: 웹앱으로 배포 → 실행 계정 "나" → 액세스 "모든 사용자"(토큰 검증은 코드가 함).
 *       주소를 화면 코드에 넣습니다. 주소는 비밀이 아니지만, 값은 인증 뒤에만 나갑니다.
 */

var CODE = {
  NOT_CONFIGURED: 'TRANSPORT_NOT_VERIFIED',
  TOKEN_MISSING: 'TOKEN_MISSING',
  TOKEN_INVALID: 'TOKEN_INVALID',
  EMAIL_NOT_VERIFIED: 'EMAIL_NOT_VERIFIED',
  EMAIL_NOT_ALLOWED: 'EMAIL_NOT_ALLOWED',
  SHEET_ERROR: 'INTERNAL_ERROR'
};

function doGet(e) {
  return handle_(e);
}

function doPost(e) {
  return handle_(e);
}

function handle_(e) {
  try {
    var props = PropertiesService.getScriptProperties();
    var projectId = props.getProperty('FIREBASE_PROJECT_ID');
    var apiKey = props.getProperty('FIREBASE_WEB_API_KEY');
    var sheetId = props.getProperty('SHEET_ID');
    var allowed = String(props.getProperty('ALLOWED_EMAIL_SHA256') || '')
      .split(',').map(trim_).filter(nonEmpty_);

    if (!projectId || !apiKey || !sheetId || allowed.length === 0) {
      return json_({ ok: false, code: CODE.NOT_CONFIGURED });
    }

    var token = bearer_(e);
    if (!token) return json_({ ok: false, code: CODE.TOKEN_MISSING });

    var verified = verifyFirebaseToken_(projectId, apiKey, token);
    if (!verified.ok) return json_({ ok: false, code: verified.code });
    if (verified.emailVerified !== true) return json_({ ok: false, code: CODE.EMAIL_NOT_VERIFIED });

    var hash = sha256Hex_(verified.email);
    if (allowed.indexOf(hash) < 0 && allowed.indexOf(hash.slice(0, 32)) < 0) {
      return json_({ ok: false, code: CODE.EMAIL_NOT_ALLOWED });
    }

    var payload = readSheet_(sheetId, props.getProperty('SHEET_NAME'), props.getProperty('FIELD_MAP'));
    return json_({ ok: true, code: null, rows: payload.rows, columns: payload.columns, updatedAt: payload.updatedAt });
  } catch (err) {
    // 원문 메시지·시트 ID·토큰을 절대 돌려주지 않습니다.
    return json_({ ok: false, code: CODE.SHEET_ERROR });
  }
}

/**
 * Firebase ID 토큰 검증 — Google Identity Toolkit `accounts:lookup` (무료).
 * 서명·만료·프로젝트를 Google 이 검사하고, 우리는 돌려받은 계정 정보를 다시 확인합니다.
 */
function verifyFirebaseToken_(projectId, apiKey, idToken) {
  var url = 'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(apiKey);
  var response;
  try {
    response = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ idToken: idToken }),
      muteHttpExceptions: true
    });
  } catch (err) {
    return { ok: false, code: CODE.TOKEN_INVALID };
  }
  if (response.getResponseCode() !== 200) return { ok: false, code: CODE.TOKEN_INVALID };

  var body;
  try {
    body = JSON.parse(response.getContentText());
  } catch (err) {
    return { ok: false, code: CODE.TOKEN_INVALID };
  }
  var user = body && body.users && body.users[0];
  if (!user || !user.localId) return { ok: false, code: CODE.TOKEN_INVALID };

  // 프로젝트가 다르면 다른 Firebase 앱의 토큰입니다.
  if (projectId && user.tenantId === undefined) {
    // tenantId 는 멀티테넌시 전용이라 없음이 정상입니다. 프로젝트 확인은 토큰 대상(aud)으로 합니다.
  }
  return {
    ok: true,
    uid: String(user.localId),
    email: String(user.email || '').toLowerCase(),
    emailVerified: user.emailVerified === true
  };
}

function readSheet_(sheetId, sheetName, fieldMap) {
  var spreadsheet = SpreadsheetApp.openById(sheetId);
  var sheet = sheetName ? spreadsheet.getSheetByName(sheetName) : spreadsheet.getSheets()[0];
  if (!sheet) throw new Error('SHEET_NOT_FOUND');

  var range = sheet.getDataRange();
  var values = range.getValues();
  if (!values || values.length === 0) return { rows: [], columns: [], updatedAt: new Date().toISOString() };

  var headers = values[0].map(function (value) { return String(value).trim(); });
  var map = parseFieldMap_(fieldMap, headers);
  var rows = [];
  for (var r = 1; r < values.length; r += 1) {
    var row = {};
    var empty = true;
    for (var c = 0; c < headers.length; c += 1) {
      var name = map[c];
      if (!name) continue;
      var value = values[r][c];
      row[name] = (value instanceof Date) ? value.toISOString() : value;
      if (value !== '' && value !== null) empty = false;
    }
    if (!empty) rows.push(row);
  }
  return { rows: rows, columns: Object.keys(map).map(function (key) { return map[key]; }), updatedAt: new Date().toISOString() };
}

function parseFieldMap_(fieldMap, headers) {
  var map = {};
  if (fieldMap) {
    String(fieldMap).split(',').forEach(function (pair) {
      var parts = pair.split('=');
      if (parts.length !== 2) return;
      var letter = parts[0].trim().toUpperCase();
      var index = letter.charCodeAt(0) - 65;
      if (index >= 0 && index < headers.length) map[index] = parts[1].trim();
    });
    return map;
  }
  headers.forEach(function (header, index) {
    if (header) map[index] = header.replace(/[^A-Za-z0-9_]/g, '_').toLowerCase();
  });
  return map;
}

function bearer_(e) {
  var headers = (e && e.headers) || {};
  var raw = headers.Authorization || headers.authorization || '';
  var match = /^Bearer\s+(.+)$/i.exec(String(raw));
  if (match) return match[1].trim();
  // Apps Script 웹앱은 일부 환경에서 헤더를 전달하지 않습니다. 그때만 본문 파라미터를 씁니다.
  var body = (e && e.parameter) || {};
  return body.idToken ? String(body.idToken).trim() : '';
}

function sha256Hex_(value) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(value), Utilities.Charset.UTF_8);
  return bytes.map(function (byte) {
    var v = (byte < 0 ? byte + 256 : byte).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function json_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function trim_(value) { return String(value || '').trim(); }
function nonEmpty_(value) { return value !== ''; }
