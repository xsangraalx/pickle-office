/**
 * MASTER-INTEGRATION | GAP4 오류 코드 허용 목록 가드
 *
 * 채티 최종 판정(2026-12-01): 정규식에 맞는 문자열이라도 비공개 정보가 들어 있을 수 있으므로
 * **등록된 오류 코드 허용 목록(allowlist)** 방식으로 검증한다.
 *
 * `modules/data/office-link.mjs`(12608d3)는 동결이라 고치지 않고, 그 위에 얇은 가드를 둡니다.
 *  - 반환 코드가 계약 허용 목록에 있으면 그대로 전달합니다(`codeSource: "adapter"`).
 *  - 허용 목록에 없으면 **원문을 버리고** `INTERNAL_ERROR` 로 바꿉니다(`codeSource: "fallback"`).
 *  - 예외는 던지지 않고 고정 코드만 돌려줍니다. 원시 메시지·payload 는 반환하지 않습니다.
 *
 * 네트워크·저장·DOM 없음. 실제 인증·전송 없음.
 */

import { pushToOffice } from '../../modules/data/office-link.mjs';
import { normalizeErrorCode, isRegisteredErrorCode, ERROR_FALLBACK } from '../../contracts/shared-contract.mjs';

export const GUARD_VERSION = '1.0.0';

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

function emptyResult(extra) {
  return Object.freeze({
    accepted: false,
    code: extra.code,
    codeSource: extra.codeSource,
    stage: extra.stage ?? 'guard',
    guardVersion: GUARD_VERSION,
    ...extra.rest
  });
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
    return emptyResult({ code: 'OFFICE_PUSH_FAILED', codeSource: 'fixed', stage: 'guard_exception' });
  }

  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return emptyResult({ code: 'OFFICE_ADAPTER_INVALID', codeSource: 'fixed', stage: 'guard_result' });
  }

  const reported = raw.code;
  const accepted = raw.accepted === true;

  if (accepted) {
    return Object.freeze({
      accepted: true,
      code: null,
      codeSource: 'none',
      stage: raw.stage ?? null,
      guardVersion: GUARD_VERSION,
      compatibility: raw.compatibility ?? null,
      attempts: raw.attempts ?? null,
      form: raw.form ?? null,
      downgraded: raw.downgraded === true,
      downgradeReasons: Array.isArray(raw.downgradeReasons) ? [...raw.downgradeReasons].filter(reason => typeof reason === 'string' && reason.length <= 64) : []
    });
  }

  if (reported === null || reported === undefined || reported === '') {
    return emptyResult({ code: 'OFFICE_PUSH_FAILED', codeSource: 'fixed', stage: raw.stage ?? 'adapter' });
  }

  const registered = isRegisteredErrorCode(reported);

  return emptyResult({
    code: registered ? reported : ERROR_FALLBACK,
    codeSource: registered ? 'adapter' : 'fallback',
    stage: raw.stage ?? 'adapter',
    rest: {
      reportedCodeRejected: !registered,
      compatibility: raw.compatibility ?? null,
      attempts: raw.attempts ?? null
    }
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
    for (const [key, child] of Object.entries(node)) {
      if (typeof child === 'string' && (key === 'code' || key.endsWith('Code'))) {
        seen.push(child);
        continue;
      }
      walk(child);
    }
    if (Array.isArray(node)) node.forEach(walk);
  };
  walk(value);
  const predicate = allowed ?? isRegisteredErrorCode;
  return Object.freeze({
    ok: seen.every(code => predicate(code)),
    codes: seen
  });
}
