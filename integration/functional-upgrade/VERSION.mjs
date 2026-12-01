/**
 * VILLAGE-FUNCTIONAL-UPGRADE — 모듈 버전
 *
 * 이 값은 패키지 이름·MANIFEST·미리보기 배지에 함께 쓰입니다.
 * 계약 버전(`contracts/shared-contract.mjs`)은 그대로 1.0.0 FINAL 이며, 이 모듈은
 * 계약을 **읽기만** 합니다(건물 10 · 직원 6 · 목표 64 · 버킷 40 변경 없음).
 */
export const FUNCTIONAL_UPGRADE_VERSION = '1.0.0';
export const FUNCTIONAL_UPGRADE_TASK = 'VILLAGE-FUNCTIONAL-UPGRADE';
export const INVESTMENT_CENTER_VERSION = '1.0.0';
export const INVESTMENT_CENTER_TASK = 'INVESTMENT-CENTER';

/** 화면에 항상 함께 표시하는 정직성 문구(값이 없을 때 대신 쓰는 말). */
export const HONESTY = Object.freeze({
  UNLINKED: '미연결',
  UNKNOWN: '미확인',
  EMPTY: '—',
  NOT_APPLICABLE: '해당 없음',
  NO_TASKS: '업무 없음',
  LOCAL_PROTOTYPE: '합성 데이터 · 로컬 프로토타입'
});
