/**
 * Pickle AI Village — 비공개 읽기 전용 웹앱 (Google Apps Script, 추가 비용 0원)
 *
 * 채티 교차검증(2026-12-01) 수정 반영 — AUTH-01~05
 *   AUTH-01 토큰은 **POST 본문으로만** 받습니다. GET 은 토큰을 받지 않고 고정 코드만 돌려줍니다
 *           (URL·로그·리퍼러에 토큰이 남지 않게).
 *   AUTH-02 서명·만료는 `accounts:lookup`(Google)이 검사하고, 그 뒤 **토큰 클레임을 직접 확인**합니다:
 *           iss = https://securetoken.google.com/<프로젝트>, aud = <프로젝트>, exp > 지금.
 *           프로젝트 ID 가 설정되지 않았거나 비어 있으면 **아무 데이터도 돌려주지 않습니다**.
 *   AUTH-03 FIELD_MAP 은 **필수**입니다. 없거나 형식이 틀리면 데이터 반환 금지(고정 코드).
 *   AUTH-05 `fetchedAt`(우리가 읽은 시각)과 `dataAsOf`(원본 데이터 기준 시각)를 분리합니다.
 *           시트가 기준 시각을 밝히지 않으면 `dataAsOf: null` 입니다(조회 시각으로 대체하지 않음).
 *
 * 안 하는 것
 *   - 시트 쓰기(권한은 spreadsheets.readonly 하나), 값 로그, 시트 ID·이메일 원문·토큰 노출.
 *   - 인증 없는 응답. 화면 숨김으로 대신하지 않습니다.
 *
 * 준비(사용자 승인 후, 스크립트 편집기 → 프로젝트 설정 → 스크립트 속성)
 *   FIREBASE_PROJECT_ID   예: gomdeng-pickle-office          (필수)
 *   FIREBASE_WEB_API_KEY  Firebase 웹 API 키(공개 식별자)      (필수)
 *   SHEET_ID              원본 시트 ID (비공개)                (필수)
 *   SHEET_NAME            읽을 탭 이름 (선택)
 *   FIELD_MAP             "A=date,B=published,C=visitors"      (필수)
 *   ALLOWED_EMAIL_SHA256  허용 계정 SHA-256 32/64자, 쉼표 구분  (필수)
 *   ALLOWED_UIDS          허용 사용자 UID, 쉼표 구분             (필수 — 채티 4-1)
 *   DATA_AS_OF_CELL       선택: 기준 시각이 적힌 셀(예: B1). 없으면 dataAsOf 는 null
 */

var CODE = {
  POST_ONLY: 'TOKEN_MISSING',
  NOT_CONFIGURED: 'TRANSPORT_NOT_VERIFIED',
  TOKEN_MISSING: 'TOKEN_MISSING',
  TOKEN_INVALID: 'TOKEN_INVALID',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  ISSUER_MISMATCH: 'ISSUER_MISMATCH',
  AUDIENCE_MISMATCH: 'AUDIENCE_MISMATCH',
  EMAIL_NOT_VERIFIED: 'EMAIL_NOT_VERIFIED',
  EMAIL_NOT_ALLOWED: 'EMAIL_NOT_ALLOWED',
  UID_NOT_ALLOWED: 'UID_NOT_ALLOWED',
  FIELD_MAP_REQUIRED: 'TRANSPORT_NOT_VERIFIED',
  SHEET_ERROR: 'INTERNAL_ERROR'
};

function doGet() {
  // AUTH-01: GET 으로는 토큰도 데이터도 받지 않습니다.
  return json_({ ok: false, code: CODE.POST_ONLY });
}

function doPost(e) {
  try {
    var props = PropertiesService.getScriptProperties();
    var projectId = String(props.getProperty('FIREBASE_PROJECT_ID') || '').trim();
    var apiKey = String(props.getProperty('FIREBASE_WEB_API_KEY') || '').trim();
    var sheetId = String(props.getProperty('SHEET_ID') || '').trim();
    var fieldMap = String(props.getProperty('FIELD_MAP') || '').trim();
    var allowed = String(props.getProperty('ALLOWED_EMAIL_SHA256') || '')
      .split(',').map(trim_).filter(nonEmpty_);
    var allowedUids = String(props.getProperty('ALLOWED_UIDS') || '')
      .split(',').map(trim_).filter(nonEmpty_);

    // AUTH-02: 프로젝트 ID 가 없으면 검증할 수 없으므로 닫습니다.
    if (!projectId || !apiKey || !sheetId || allowed.length === 0 || allowedUids.length === 0) {
      return json_({ ok: false, code: CODE.NOT_CONFIGURED });
    }
    // AUTH-03: 필드 허용 목록이 없거나 형식이 틀리면 아무 것도 내보내지 않습니다.
    if (!fieldMap || !parseFieldMap_(fieldMap)) return json_({ ok: false, code: CODE.FIELD_MAP_REQUIRED });

    var token = bodyToken_(e);
    if (!token) return json_({ ok: false, code: CODE.TOKEN_MISSING });

    var verified = verifyFirebaseToken_(projectId, apiKey, token);
    if (!verified.ok) return json_({ ok: false, code: verified.code });
    if (verified.emailVerified !== true) return json_({ ok: false, code: CODE.EMAIL_NOT_VERIFIED });

    // 채티 4-1: 이메일 해시와 사용자 UID 를 모두 확인합니다(둘 다 통과해야 함).
    if (allowedUids.indexOf(verified.uid) < 0) return json_({ ok: false, code: CODE.UID_NOT_ALLOWED });
    var hash = sha256Hex_(verified.email);
    if (allowed.indexOf(hash) < 0 && allowed.indexOf(hash.slice(0, 32)) < 0) {
      return json_({ ok: false, code: CODE.EMAIL_NOT_ALLOWED });
    }

    var payload = readSheet_(sheetId, props.getProperty('SHEET_NAME'), fieldMap, props.getProperty('DATA_AS_OF_CELL'));
    return json_({
      ok: true,
      code: null,
      fetchedAt: new Date().toISOString(),   // 우리가 읽은 시각(AUTH-05)
      dataAsOf: payload.dataAsOf,            // 원본 기준 시각 — 모르면 null
      columns: payload.columns,
      rows: payload.rows
    });
  } catch (err) {
    // 원문 메시지·시트 ID·토큰을 절대 돌려주지 않습니다.
    return json_({ ok: false, code: CODE.SHEET_ERROR });
  }
}

/**
 * Firebase ID 토큰 검증 — 두 단계.
 *  1) Google Identity Toolkit `accounts:lookup` : 서명·만료를 Google 이 검사.
 *  2) 토큰 클레임 직접 확인 : iss·aud·exp (AUTH-02). 1)이 서명을 보장한 뒤에만 2)를 신뢰합니다.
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

  var claims = decodeClaims_(idToken);
  if (!claims) return { ok: false, code: CODE.TOKEN_INVALID };
  if (String(claims.iss) !== 'https://securetoken.google.com/' + projectId) {
    return { ok: false, code: CODE.ISSUER_MISMATCH };
  }
  if (String(claims.aud) !== projectId) return { ok: false, code: CODE.AUDIENCE_MISMATCH };
  var nowSec = Math.floor(new Date().getTime() / 1000);
  if (typeof claims.exp !== 'number' || claims.exp <= nowSec) return { ok: false, code: CODE.TOKEN_EXPIRED };
  if (String(claims.sub) !== String(user.localId)) return { ok: false, code: CODE.TOKEN_INVALID };
  if (String(user.email || '').toLowerCase() !== String(claims.email || '').toLowerCase()) {
    return { ok: false, code: CODE.TOKEN_INVALID };
  }

  return {
    ok: true,
    uid: String(user.localId),
    email: String(user.email || '').toLowerCase(),
    emailVerified: user.emailVerified === true
  };
}

/** 서명 검증 없이 클레임만 읽습니다 — accounts:lookup 이 서명을 이미 확인한 뒤에만 호출합니다. */
function decodeClaims_(idToken) {
  var parts = String(idToken || '').split('.');
  if (parts.length !== 3) return null;
  try {
    var padded = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    while (padded.length % 4 !== 0) padded += '=';
    return JSON.parse(Utilities.newBlob(Utilities.base64Decode(padded)).getDataAsString('UTF-8'));
  } catch (err) {
    return null;
  }
}

function readSheet_(sheetId, sheetName, fieldMap, dataAsOfCell) {
  var map = parseFieldMap_(fieldMap);
  if (!map) throw new Error('FIELD_MAP_INVALID');

  var spreadsheet = SpreadsheetApp.openById(sheetId);
  var sheet = sheetName ? spreadsheet.getSheetByName(sheetName) : spreadsheet.getSheets()[0];
  if (!sheet) throw new Error('SHEET_NOT_FOUND');

  var values = sheet.getDataRange().getValues();
  if (!values || values.length === 0) {
    return { rows: [], columns: map.names, dataAsOf: readDataAsOf_(sheet, dataAsOfCell) };
  }

  var headers = values[0];
  var rows = [];
  for (var r = 1; r < values.length; r += 1) {
    var row = {};
    var empty = true;
    for (var i = 0; i < map.index.length; i += 1) {
      var column = map.index[i];
      if (column >= headers.length) continue;
      var value = values[r][column];
      row[map.names[i]] = (value instanceof Date) ? value.toISOString() : value;
      if (value !== '' && value !== null) empty = false;
    }
    if (!empty) rows.push(row);
  }
  return { rows: rows, columns: map.names, dataAsOf: readDataAsOf_(sheet, dataAsOfCell) };
}

/** "A=date,B=published" → { index: [0,1], names: ['date','published'] }. 형식 오류면 null. */
function parseFieldMap_(fieldMap) {
  var index = [];
  var names = [];
  var seen = {};
  var pairs = String(fieldMap || '').split(',');
  for (var i = 0; i < pairs.length; i += 1) {
    var parts = pairs[i].split('=');
    if (parts.length !== 2) return null;
    var letter = parts[0].trim().toUpperCase();
    var name = parts[1].trim();
    if (!/^[A-Z]{1,2}$/.test(letter) || !/^[a-z][a-z0-9_]{0,31}$/.test(name)) return null;
    if (seen[name]) return null;
    seen[name] = true;
    var column = 0;
    for (var c = 0; c < letter.length; c += 1) column = column * 26 + (letter.charCodeAt(c) - 64);
    index.push(column - 1);
    names.push(name);
  }
  return index.length ? { index: index, names: names } : null;
}

/** 기준 시각 셀이 있으면 값(없으면 null). 조회 시각으로 대체하지 않습니다(AUTH-05). */
function readDataAsOf_(sheet, cell) {
  if (!cell) return null;
  try {
    var value = sheet.getRange(String(cell).trim()).getValue();
    if (value instanceof Date) return value.toISOString();
    if (value === '' || value === null) return null;
    var parsed = new Date(value);
    return isNaN(parsed.getTime()) ? null : parsed.toISOString();
  } catch (err) {
    return null;
  }
}

/** AUTH-01: 본문(JSON 또는 form)으로만 토큰을 받습니다. URL 파라미터는 보지 않습니다. */
function bodyToken_(e) {
  var contents = e && e.postData && e.postData.contents;
  if (!contents) return '';
  try {
    var parsed = JSON.parse(contents);
    if (parsed && typeof parsed.idToken === 'string') return parsed.idToken.trim();
  } catch (err) {
    // form 인코딩도 허용
    var match = /(?:^|&)idToken=([^&]+)/.exec(String(contents));
    if (match) return decodeURIComponent(match[1]).trim();
  }
  return '';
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
