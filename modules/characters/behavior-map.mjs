/**
 * Pickle AI Village — 행동 매핑 계약 (Character Behavior Contract)
 * VILLAGE-CHARACTER-DESIGN | v1.0.0
 *
 * 목적: 캐릭터 애니메이션을 '업무 상태'에만 묶는다.
 *  - 실제 상태의 원천은 기존 Office 시스템(modules/office/staff-status.mjs · village-bridge.mjs)이다.
 *    이 모듈은 상태 엔진이 아니라 **상태 → 좌석/이동 → 애니메이션·표정** 변환표다.
 *  - 확인할 수 없는 상태는 'unknown'으로 두고, 절대 '업무 중'으로 추정하지 않는다.
 *  - 데모(mode: 'demo')는 시연용이며 화면에 반드시 demo 라벨을 붙인다.
 *
 * 상태 이름은 Office 계약의 값 그대로 쓴다: ANIMATION_HINTS / ANIMATION_MAP 참고.
 */

/** Office staff-status.mjs 의 상태 목록(그대로) */
export const OFFICE_STATUS = Object.freeze([
  'working', 'reviewing', 'meeting', 'waiting_approval',
  'idle', 'blocked', 'resting', 'quota_exhausted', 'offline', 'unknown'
]);

export const STATUS_LABEL_KO = Object.freeze({
  working: '업무 중',
  reviewing: '검토·독서',
  meeting: '회의 중',
  waiting_approval: '승인 대기',
  idle: '대기',
  blocked: '막힘',
  resting: '휴식',
  quota_exhausted: '토큰 소진',
  offline: '퇴근·오프라인',
  unknown: '확인되지 않음'
});

/**
 * 상태 → 캐릭터 동작.
 *  animation : character-animator.mjs 의 11개 상태 중 하나
 *  expression: character-builder.mjs 의 5개 표정 중 하나
 *  seat      : 'own' (담당 건물 좌석 유지) | 'meeting' | 'lounge' | 'bed' | 'neighbor' | 'hold'
 *  moving    : true 면 이동(걷기)이 선행한다
 *  badge     : 화면에 붙는 상태 배지. unknown 은 '미확인'으로 고정
 */
export const BEHAVIOR_MAP = Object.freeze({
  working:          { animation: 'type',    expression: 'focus',   seat: 'own',      moving: false, badge: 'working',  micro: '타이핑 리듬(양손 교차) + 고개 미세 끄덕임' },
  reviewing:        { animation: 'read',    expression: 'focus',   seat: 'own',      moving: false, badge: 'working',  micro: '책장 넘김(고개 좌우 스캔) + 어깨 호흡' },
  meeting:          { animation: 'meeting', expression: 'greet',   seat: 'meeting',  moving: true,  badge: 'meeting',  micro: '손짓 설명 + 좌우 시선 전환' },
  waiting_approval: { animation: 'sit',     expression: 'default', seat: 'hold',     moving: false, badge: 'waiting',  micro: '두리번 + 한숨(어깨 하강) — 자리 비우지 않음' },
  idle:             { animation: 'idle',    expression: 'default', seat: 'own',      moving: false, badge: 'idle',     micro: '숨쉬기 + 좌우 시선' },
  blocked:          { animation: 'sit',     expression: 'focus',   seat: 'own',      moving: false, badge: 'blocked',  micro: '멈춤 + 고개 갸웃(막힘 표시)' },
  resting:          { animation: 'rest',    expression: 'sleepy',  seat: 'lounge',   moving: true,  badge: 'rest',     micro: '느린 호흡 + 고개 끄덕임(졸림)' },
  quota_exhausted:  { animation: 'walk',    expression: 'sleepy',  seat: 'bed',      moving: true,  badge: 'quota',    micro: '기숙사로 이동 후 대기' },
  offline:          { animation: 'sleep',   expression: 'sleepy',  seat: 'bed',      moving: true,  badge: 'offline',  micro: '수면(Zzz) — 업무 표시 금지' },
  unknown:          { animation: 'idle',    expression: 'default', seat: 'hold',     moving: false, badge: 'unknown',  micro: '마지막 확인 위치 유지 · 이동 없음' }
});

/**
 * 좌석표 — 담당 건물별 지정 좌석.
 * anchor 는 마을 좌표계의 *제안값*이다(6단계에서 village.html 건물 좌표로 확정 교체).
 * 출처: village.html BUILDINGS[].rooms (건물 → 담당자 → 방 이름)
 */
export const SEATS = Object.freeze({
  gomdeng: { hq:          { seatId: 'hq.ceo.desk',        room: 'CEO실',        anchor: { x: -10.5, z: -22.5, ry: 0.0 } } },
  chati:   { hq:          { seatId: 'hq.strategy.desk',   room: '전략기획실',   anchor: { x: -12.0, z: -20.4, ry: 0.3 } },
             automation:  { seatId: 'auto.bulk.desk',     room: '대량 제작 (방문)', anchor: { x: 24.0, z: 4.6, ry: 3.0 } } },
  mungchi: { hq:          { seatId: 'hq.ops.desk',        room: '사업관리실',   anchor: { x: -9.0, z: -20.2, ry: -0.3 } } },
  kkoomi:  { automation:  { seatId: 'auto.content.desk',  room: '콘텐츠 데스크', anchor: { x: 26.0, z: 5.2, ry: 3.1 } },
             poniq:       { seatId: 'poniq.channel.desk', room: '채널 · 정산 (방문)', anchor: { x: 21.4, z: -9.4, ry: 2.9 } } },
  porori:  { poniq:       { seatId: 'poniq.ops.desk',     room: '사업관리 데스크', anchor: { x: 23.2, z: -10.6, ry: 2.6 } },
             learning:    { seatId: 'learn.desk',         room: '러닝 데스크',   anchor: { x: -22.0, z: -9.2, ry: 2.8 } },
             investment:  { seatId: 'invest.notes.desk',  room: '기록 · 브리핑 (방문)', anchor: { x: -23.2, z: 7.0, ry: 2.4 } } },
  buffett: { investment:  { seatId: 'invest.research.desk', room: '리서치 데스크', anchor: { x: -24.6, z: 5.2, ry: 2.5 } } }
});

/** 공용 좌석(업무 건물이 아닌 곳) */
export const COMMON_SEATS = Object.freeze({
  meeting: { buildingId: 'meeting', seatId: 'meeting.roundtable', room: '대회의실', anchor: { x: 9.8, z: -23, ry: 0 } },
  lounge:  { buildingId: 'cafe',    seatId: 'cafe.sofa',         room: '카페 라운지', anchor: { x: -12.5, z: 22.5, ry: 0 } },
  bed:     { buildingId: 'residence', seatId: 'residence.bed',   room: '기숙사 침상', anchor: { x: 0, z: 25.5, ry: 0 } }
});

/** 담당 건물 결정 — 실제 배정 정보가 우선, 없으면 마지막 확인 위치 → 없으면 null(미확인) */
export function seatFor(staffId, buildingId) {
  const table = SEATS[staffId];
  if (!table) return null;
  if (buildingId && table[buildingId]) return { ...table[buildingId], buildingId };
  return null;
}

/**
 * 화면이 필요로 하는 최종 시각 상태를 계산한다.
 * @param {object} input
 * @param {string} input.status      Office effectiveStatus (또는 데모 선택값)
 * @param {boolean} input.isStale    마지막 보고가 오래됨
 * @param {string|null} input.buildingId  보고된 건물 ID
 * @param {'demo'|'live'} input.mode
 */
export function resolveVisual({ status, isStale = false, buildingId = null, mode = 'demo' } = {}) {
  const effective = (!status || status === 'unknown' || isStale) ? 'unknown' : status;
  const behavior = BEHAVIOR_MAP[effective] ?? BEHAVIOR_MAP.unknown;

  let seat = null;
  if (behavior.seat === 'own') seat = seatForNullable(buildingId);
  else if (COMMON_SEATS[behavior.seat]) seat = COMMON_SEATS[behavior.seat];

  return {
    mode,
    effectiveStatus: effective,
    reportedStatus: status ?? null,
    isUnknown: effective === 'unknown',
    label: STATUS_LABEL_KO[effective],
    badge: behavior.badge,
    // unknown 은 '업무 중'으로 표시하지 않는다 — 화면 문구도 여기서 고정한다
    displayText: effective === 'unknown' ? '확인되지 않음' : STATUS_LABEL_KO[effective],
    animation: behavior.animation,
    expression: behavior.expression,
    micro: behavior.micro,
    seatRule: behavior.seat,
    moving: behavior.moving,
    seat,
    /** 실제 연결 전에는 근거 없음 — 화면은 이 값이 false 인 동안 데모 라벨을 유지한다 */
    evidence: false
  };
}

function seatForNullable(buildingId) {
  if (!buildingId) return null;
  const common = Object.values(COMMON_SEATS).find((s) => s.buildingId === buildingId);
  if (common) return common;
  return { buildingId, seatId: `${buildingId}.desk`, room: null, anchor: null };
}

/** 이동 규칙 요약 — 문서·UI 공통 문구 */
export const MOVEMENT_RULES = Object.freeze([
  '업무 중에는 담당 건물의 지정 좌석을 유지한다(상태가 유지되는 동안 이동하지 않는다).',
  '상태나 담당 프로젝트가 바뀔 때만 필요한 건물로 이동한다.',
  '담당 건물은 실제 프로젝트·업무 배정 정보로 결정한다(추정 금지).',
  '최종 운영 모드에서는 무작위 순환 이동·수초 간격 반복 이동을 금지한다.',
  '상태를 확인할 수 없으면 마지막 확인 위치에 그대로 두고 "확인되지 않음"으로 표시한다.'
]);
