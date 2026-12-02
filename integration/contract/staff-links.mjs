/**
 * VILLAGE-V1.1-P | 직원 실행 연결표 (단일 출처)
 *
 * 계약(`contracts/shared-contract.mjs` v1.0.0 FINAL)의 `staffKind` 는 그대로 둡니다.
 * 그 값은 Office 업무 스토어 기준이고(mungchi=scene_only, buffett=reserved), 여기서 정하는 것은
 * **실시간 지시(`/messages`)가 실제로 닿는 직원인지**입니다. 대표님 지시(2026-12-02, VILLAGE-V1.1-P):
 *  - 뭉치(mungchi)를 운영지원실 정식 직원으로 연결한다.
 *  - 채티·버핏은 실행 채널이 연결되지 않았으므로 '연결된 것처럼' 표시하지 않고 호출하지 않는다.
 *
 * 새 저장소·새 채널을 만들지 않습니다. 연결됨 = 기존 `pickle-office /messages` 방에서
 * 멘션을 받고 회신을 남기는 경로가 실제로 있는 직원입니다.
 *
 * 이 표의 나열 순서가 화면의 지시 대상 칩 순서입니다. 실행 채널이 없는 직원은 칩을
 * 누를 수 없는 상태로 뒤쪽에 두며, 채티는 2026-12-03 대표님 지시("채티는 미연결이라서
 * 가장 우측으로 빼줘")에 따라 맨 끝에 둡니다.
 */

export const STAFF_LINKS = Object.freeze({
  gomdeng: Object.freeze({
    staffId: 'gomdeng', name: '곰뎅', department: '경영총괄실', buildingId: 'hq',
    connected: true, channel: 'pickle-office /messages', note: null
  }),
  mungchi: Object.freeze({
    staffId: 'mungchi', name: '뭉치', department: '운영지원실', buildingId: 'hq',
    connected: true, channel: 'pickle-office /messages', note: '운영지원실 · 응답 감시 주담당'
  }),
  kkomi: Object.freeze({
    staffId: 'kkomi', name: '꼬미', department: '콘텐츠마케팅부', buildingId: 'automation',
    connected: true, channel: 'pickle-office /messages', note: '응답 감시 1차 백업'
  }),
  porori: Object.freeze({
    staffId: 'porori', name: '포로리', department: '콘텐츠사업부', buildingId: 'learning',
    connected: true, channel: 'pickle-office /messages', note: '응답 감시 2차 백업'
  }),
  buffett: Object.freeze({
    staffId: 'buffett', name: '버핏', department: '주식연구소', buildingId: 'investment',
    connected: false, channel: null, note: '실행 채널 미연결 — 조회·자문 전용입니다.'
  }),
  chatty: Object.freeze({
    staffId: 'chatty', name: '채티', department: '전략기획실', buildingId: 'hq',
    connected: false, channel: null, note: '실행 채널 미연결 — 지시를 보내지 않습니다.'
  })
});

const ALIASES = Object.freeze({ chati: 'chatty', kkoomi: 'kkomi' });

/** 화면 별칭(chati·kkoomi) → 계약 ID. 모르는 값은 null. */
export function linkStaffId(anyId) {
  const key = String(anyId ?? '').trim();
  if (!key) return null;
  const canonical = ALIASES[key] || key;
  return Object.prototype.hasOwnProperty.call(STAFF_LINKS, canonical) ? canonical : null;
}

/** 직원 하나의 연결 상태. 모르는 ID 는 null. */
export function staffLink(anyId) {
  const id = linkStaffId(anyId);
  return id ? STAFF_LINKS[id] : null;
}

/** 실시간 지시가 실제로 닿는 직원인가. (채티·버핏 = false) */
export function isDirectiveConnected(anyId) {
  const link = staffLink(anyId);
  return Boolean(link && link.connected);
}

/** 지시 대상 후보 — 화면 칩·건물 부서 라우팅이 같은 표를 쓴다. */
export function directiveStaff() {
  return Object.values(STAFF_LINKS).map(link => ({ ...link }));
}

/** 연결된 직원만. */
export function connectedStaff() {
  return directiveStaff().filter(link => link.connected);
}
