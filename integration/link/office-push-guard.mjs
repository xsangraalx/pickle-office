/**
 * MASTER-INTEGRATION | GAP4 오류 코드 허용 목록 가드
 *
 * 채티 최종 판정(2026-12-01): 정규식에 맞는 문자열이라도 비공개 정보가 들어 있을 수 있으므로
 * **등록된 오류 코드 허용 목록(allowlist)** 방식으로 검증한다.
 * 추가 판정(SEC-01): 코드뿐 아니라 **반환 필드 전체**를 명시적 스키마로 제한한다.
 *
 * `modules/data/office-link.mjs`(12608d3)는 동결이라 고치지 않고, 그 위에 얇은 가드를 둡니다.
 *  - 반환 코드가 계약 허용 목록에 있으면 그대로 전달합니다(`codeSource: "adapter"`).
 *  - 허용 목록에 없으면 **원문을 버리고** `INTERNAL_ERROR` 로 바꿉니다(`codeSource: "fallback"`).
 *  - 예외는 던지지 않고 고정 코드만 돌려줍니다. 원시 메시지·payload 는 반환하지 않습니다.
 *  - 반환 객체는 `GUARD_RESULT_KEYS` 밖의 키를 갖지 않습니다(값도 타입·범위 검사).
 *
 * 네트워크·저장·DOM 없음. 실제 인증·전송 없음.
 */

import { pushToOffice } from '../../modules/data/office-link.mjs';
import { normalizeErrorCode, isRegisteredErrorCode, ERROR_FALLBACK } from '../../contracts/shared-contract.mjs';

export const GUARD_VERSION = '1.1.0';

/** 반환 스키마 — 이 키들만 밖으로 나갑니다. */
export const GUARD_RESULT_KEYS = Object.freeze([
  'accepted',
  'code',
  'codeSource',
  'stage',
  'guardVersion',
  'compatibility',
  'attempts',
  'form',
  'downgraded',
  'downgradeReasons',
  'reportedCodeRejected'
]);

export const GUARD_STAGES = Object.freeze(['options', 'adapter', 'snapshot', 'apply', 'guard', 'guard_exception', 'guard_result']);
export const GUARD_COMPATIBILITY = Object.freeze(['auto', 'contract', 'adapter']);
const CODE_SOURCES = Object.freeze(['none', 'adapter', 'fallback', 'fixed']);
const MAX_ATTEMPTS = 10;
const MAX_REASONS = 8;
const REASON_PATTERN = /^[A-Z][A-Z0-9_]{2,63}$/;
/** Data 모듈(12608d3)이 실제로 만들 수 있는 하향 사유만 통과합니다. */
export const DOWNGRADE_REASONS = Object.freeze([
  'PERIOD_NOT_CONFIRMED',
  'CONNECTION_STATUS_NOT_ACCEPTED',
  'NEGATIVE_VALUE_NOT_ACCEPTED'
]);
const FORM_KEYS = Object.freeze(['period', 'connection', 'value']);
const FORM_VALUES = Object.freeze(['contract', 'marker', 'adapter', 'money']);

/** 화면에 그대로 써도 안전한(비공개 정보가 없는) 고정 문구. 없는 코드는 일반 문구를 씁니다. */
const SAFE_MESSAGES = Object.freeze({
  OFFICE_ADAPTER_REQUIRED: 'Office 어댑터가 연결되지 않았습니다.',
  OFFICE_ADAPTER_INVALID: 'Office 어댑터 응답 형식이 계약과 다릅니다.',
  OFFICE_PUSH_FAILED: 'Office 로 데이터를 넘기지 못했습니다.',
  DATA_BRIDGE_INVALID: '데이터 브리지가 아닙니다.',
  DATA_BRIDGE_DISPOSED: '데이터 브리지가 종료되었습니다.',
  DATA_ADAPTER_DISPOSED: 'Office 데이터 어댑터가 종료되었습니다.',
  INVALID_COMPATIBILITY: '전달 형태(compatibility) 값이 올바르지 않습니다.',
  INVALID_METRIC_VALUE: '지표 값이 계약 규칙을 벗어났습니다.',
  INVALID_CONNECTION_STATUS: '연결 상태 값이 계약에 없습니다.',
  DATA_SNAPSHOT_REQUIRED: '스냅샷이 필요합니다.',
  INTERFACE_VERSION_MISMATCH: '인터페이스 버전이 맞지 않습니다.',
  AUTH_REQUIRED: '인증이 필요합니다.',
  TOKEN_EXPIRED: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
  TOKEN_INVALID: '로그인 정보를 확인할 수 없습니다.',
  EMAIL_NOT_ALLOWED: '허용된 계정이 아닙니다.',
  INTERNAL_ERROR: '알 수 없는 오류입니다. 고정 코드로만 보고합니다.'
});

export function safeMessage(code) {
  return SAFE_MESSAGES[normalizeErrorCode(code)] ?? SAFE_MESSAGES.INTERNAL_ERROR;
}

const stage = value => (GUARD_STAGES.includes(value) ? value : 'guard');
const compatibility = value => (GUARD_COMPATIBILITY.includes(value) ? value : null);
const attempts = value => (Number.isSafeInteger(value) && value >= 1 && value <= MAX_ATTEMPTS ? value : null);

function formOf(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const out = {};
  for (const key of FORM_KEYS) {
    const entry = value[key];
    out[key] = FORM_VALUES.includes(entry) ? entry : null;
  }
  return out;
}

function reasonsOf(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter(reason => typeof reason === 'string' && REASON_PATTERN.test(reason) && DOWNGRADE_REASONS.includes(reason))
    .slice(0, MAX_REASONS);
}

/**
 * 결과 객체를 허용 스키마로 정리합니다. 모르는 키는 버리고, 타입·범위를 다시 검사합니다.
 * @param {object} raw
 */
export function finalizeGuardResult(raw = {}) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const accepted = source.accepted === true;
  const code = accepted ? null : normalizeErrorCode(source.code ?? ERROR_FALLBACK);
  const codeSource = CODE_SOURCES.includes(source.codeSource) ? source.codeSource : accepted ? 'none' : 'fallback';

  const result = {
    accepted,
    code,
    codeSource,
    stage: stage(source.stage),
    guardVersion: GUARD_VERSION,
    compatibility: compatibility(source.compatibility),
    attempts: attempts(source.attempts),
    form: formOf(source.form),
    downgraded: source.downgraded === true,
    downgradeReasons: reasonsOf(source.downgradeReasons),
    reportedCodeRejected: source.reportedCodeRejected === true
  };

  if (accepted) {
    result.compatibility = compatibility(source.compatibility);
    result.reportedCodeRejected = false;
  }

  return Object.freeze(result);
}

/**
 * 반환 객체가 스키마를 지켰는지 검사합니다(테스트·배포 전 점검용).
 * @returns {{ok:boolean, unknownKeys:string[], invalidFields:string[]}}
 */
export function validateGuardResult(result) {
  const unknownKeys = [];
  const invalidFields = [];
  if (result === null || typeof result !== 'object' || Array.isArray(result)) {
    return { ok: false, unknownKeys: ['<not-an-object>'], invalidFields: [] };
  }
  for (const key of Object.keys(result)) {
    if (!GUARD_RESULT_KEYS.includes(key)) unknownKeys.push(key);
  }
  if (typeof result.accepted !== 'boolean') invalidFields.push('accepted');
  if (result.accepted === true && result.code !== null) invalidFields.push('code');
  if (result.accepted === false && !isRegisteredErrorCode(result.code)) invalidFields.push('code');
  if (!CODE_SOURCES.includes(result.codeSource)) invalidFields.push('codeSource');
  if (!GUARD_STAGES.includes(result.stage)) invalidFields.push('stage');
  if (result.guardVersion !== GUARD_VERSION) invalidFields.push('guardVersion');
  if (result.compatibility !== null && !GUARD_COMPATIBILITY.includes(result.compatibility)) invalidFields.push('compatibility');
  if (result.attempts !== null && !(Number.isSafeInteger(result.attempts) && result.attempts >= 1 && result.attempts <= MAX_ATTEMPTS)) invalidFields.push('attempts');
  if (result.form !== null && (typeof result.form !== 'object' || Array.isArray(result.form)
    || Object.keys(result.form).some(key => !FORM_KEYS.includes(key))
    || Object.values(result.form).some(value => value !== null && !FORM_VALUES.includes(value)))) invalidFields.push('form');
  if (typeof result.downgraded !== 'boolean') invalidFields.push('downgraded');
  if (!Array.isArray(result.downgradeReasons) || result.downgradeReasons.length > MAX_REASONS
    || result.downgradeReasons.some(reason => !DOWNGRADE_REASONS.includes(reason))) invalidFields.push('downgradeReasons');
  if (typeof result.reportedCodeRejected !== 'boolean') invalidFields.push('reportedCodeRejected');
  return { ok: unknownKeys.length === 0 && invalidFields.length === 0, unknownKeys, invalidFields };
}

/**
 * @param {object} adapter Office 어댑터(`applySnapshot` 제공)
 * @param {object} bridge  Data 브리지
 * @param {object} options `pushToOffice` 옵션(clock·audience·compatibility)
 */
export function guardedPush(adapter, bridge, options = {}) {
  let raw;

  try {
    raw = pushToOffice(adapter, bridge, options);
  } catch {
    // 원시 예외 메시지는 절대 밖으로 나가지 않습니다.
    return finalizeGuardResult({ accepted: false, code: 'OFFICE_PUSH_FAILED', codeSource: 'fixed', stage: 'guard_exception' });
  }

  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return finalizeGuardResult({ accepted: false, code: 'OFFICE_ADAPTER_INVALID', codeSource: 'fixed', stage: 'guard_result' });
  }

  const accepted = raw.accepted === true;
  const reported = raw.code;

  if (accepted) {
    return finalizeGuardResult({
      accepted: true,
      code: null,
      codeSource: 'none',
      stage: raw.stage ?? 'apply',
      compatibility: raw.compatibility ?? null,
      attempts: raw.attempts ?? null,
      form: raw.form ?? null,
      downgraded: raw.downgraded === true,
      downgradeReasons: raw.downgradeReasons
    });
  }

  if (reported === null || reported === undefined || reported === '') {
    return finalizeGuardResult({ accepted: false, code: 'OFFICE_ADAPTER_INVALID', codeSource: 'fixed', stage: raw.stage ?? 'adapter' });
  }

  const registered = isRegisteredErrorCode(reported);

  return finalizeGuardResult({
    accepted: false,
    code: registered ? reported : ERROR_FALLBACK,
    codeSource: registered ? 'adapter' : 'fallback',
    stage: raw.stage ?? 'adapter',
    compatibility: raw.compatibility ?? null,
    attempts: raw.attempts ?? null,
    reportedCodeRejected: !registered
  });
}

/**
 * 반환 객체 전체를 문자열로 만들어도 허용 목록 밖 코드·원문이 없는지 확인하는 검사기.
 * (테스트·배포 전 점검용)
 */
export function assertNoUnregisteredCodes(value, allowed = null) {
  const seen = [];
  const walk = node => {
    if (node === null || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(walk); return; }
    for (const [key, child] of Object.entries(node)) {
      if (typeof child === 'string' && (key === 'code' || key.endsWith('Code'))) {
        seen.push(child);
        continue;
      }
      walk(child);
    }
  };
  walk(value);
  const predicate = allowed ?? isRegisteredErrorCode;
  return Object.freeze({
    ok: seen.every(code => predicate(code)),
    codes: seen
  });
}
