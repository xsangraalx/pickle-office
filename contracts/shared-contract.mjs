/**
 * Pickle AI Village — SHARED-CONTRACT
 * Version: 1.0.0 · Revision: FINAL (SHARED-CONTRACT-FINAL)
 *
 * 왜 1.1.0 으로 올리지 않는가: 동결된 Data 모듈(12608d3)과 Office 통합 진입점이
 * `contractVersion: "1.0.0"` 을 그대로 요구합니다. 이번 확정은 **필드 추가**뿐이고
 * 기존 이벤트·전이·함수 동작은 바뀌지 않으므로 호환을 깨지 않습니다.
 * 확정 사실은 `contractRevision: "FINAL"` 로 표시합니다.
 *
 * V1.0.0(Office 8dc3ce1)의 이벤트 카탈로그·전이·함수 동작은 그대로 두고,
 * 통합에서 확정된 항목만 **추가**했습니다. 기존 호출자는 수정 없이 동작합니다.
 *
 * 확정된 것
 *  - 건물 ID 10개 + 별칭 `life` → `lifehouse` (`buildingMappingStatus: "confirmed"`)
 *  - 직원 ID: 실행 직원 4명 · 화면 전용 1명(mungchi) · 예약 1명(buffett)
 *    + 화면/채팅 별칭 `chati`→`chatty`, `kkoomi`→`kkomi` (`staffMappingStatus: "confirmed"`)
 *  - 목표 ID `M{YY}-{영역}-{슬롯}` (연도 2자리 · 영역 01~08 · 슬롯 01~08 = 64개)
 *  - 버킷 ID `B01`~`B40` (40개, 목표↔버킷 양방향 링크)
 *  - 단위 어휘와 음수 규칙(금액 단위만 음수 실측값), 집계 기간 형식
 *  - GAP4 오류 코드 **허용 목록(allowlist)** 과 정규화 함수
 *
 * 확정하지 않은 것(정직하게)
 *  - `privateTransport: "pending"` — 실제 서버 인증·전송은 설계만 끝났고 배포 전입니다.
 *    화면 숨김은 인증이 아닙니다. 비공개 데이터는 검증된 전송 경로 전에는 열지 않습니다.
 *
 * 이 파일에는 비공개 데이터·시트 ID·이메일·인증정보가 없습니다. 공개 저장소에 둘 수 있는 값만 있습니다.
 */

const schema = {
  contractVersion: '1.0.0',
  contractRevision: 'FINAL',
  finalizedOn: '2026-12-01',
  moduleVersion: '0.2.0',
  timeZone: 'Asia/Seoul',
  staffIds: ['chatty', 'porori', 'kkomi', 'gomdeng'],
  sceneOnlyStaffIds: ['mungchi'],
  reservedStaffIds: ['buffett'],
  staffAliases: { chati: 'chatty', kkoomi: 'kkomi' },
  staffMappingStatus: 'confirmed',
  buildingIds: ['hq', 'meeting', 'poniq', 'automation', 'revenue', 'learning', 'investment', 'cafe', 'residence', 'lifehouse'],
  buildingAliases: { life: 'lifehouse' },
  buildingMappingStatus: 'confirmed',
  staffStatuses: ['unknown', 'working', 'reviewing', 'meeting', 'waiting_approval', 'idle', 'blocked', 'resting', 'quota_exhausted', 'offline'],
  taskTransitions: {
    pending: ['ready', 'cancelled'],
    ready: ['in_progress', 'blocked', 'cancelled'],
    in_progress: ['blocked', 'review', 'cancelled'],
    blocked: ['ready', 'in_progress', 'cancelled'],
    review: ['in_progress', 'approval_pending'],
    approval_pending: ['review', 'in_progress'],
    completed: [],
    cancelled: []
  },
  events: {
    office_01: ['task.created', 'task.status_changed', 'task.evidence_added', 'task.approval_applied', 'task.handoff_applied'],
    office_02: ['staff.status_reported'],
    office_03: ['approval.requested', 'approval.decided', 'approval.invalidated'],
    office_04: ['notification.created', 'notification.read', 'notification.resolved'],
    office_06: ['handoff.requested', 'handoff.accepted', 'handoff.declined', 'handoff.cancelled', 'handoff.invalidated']
  },
  derived: { office_01: ['task.completed'] },
  reserved: {
    office_05: ['briefing.generated'],
    data_integration: ['source.checked'],
    system_monitor: ['system.error', 'system.recovered']
  },
  connectionStatuses: ['not_connected', 'connected', 'partial', 'error'],
  freshnessStatuses: ['unknown', 'fresh', 'stale'],
  goalId: {
    pattern: '^M\\d{2}-(0[1-8])-(0[1-8])$',
    prefix: 'M',
    yearDigits: 2,
    areas: ['A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'A07', 'A08'],
    areaCount: 8,
    slotsPerArea: 8,
    goalsPerYear: 64
  },
  bucketId: { pattern: '^B\\d{2}$', count: 40, first: 'B01', last: 'B40' },
  units: {
    money: ['krw', '원', 'usd'],
    count: ['count', '건'],
    duration: ['minute', 'min', 'hour', 'sec'],
    rate: ['percent', '%'],
    score: ['score']
  },
  period: { pattern: '^\\d{4}-(0[1-9]|1[0-2])$', unknownMarker: 'unknown', markerIsPeriod: false },
  errorCodes: {
    policy: 'allowlist',
    fallback: 'INTERNAL_ERROR',
    codes: [
      'OFFICE_ADAPTER_REQUIRED',
      'OFFICE_ADAPTER_INVALID',
      'OFFICE_PUSH_FAILED',
      'DATA_BRIDGE_INVALID',
      'DATA_BRIDGE_DISPOSED',
      'DATA_ADAPTER_DISPOSED',
      'INVALID_COMPATIBILITY',
      'DATA_SNAPSHOT_REQUIRED',
      'INTERFACE_VERSION_MISMATCH',
      'INVALID_CONNECTION_STATUS',
      'INVALID_CHECKED_AT',
      'INVALID_METRIC_SCOPE',
      'INVALID_METRIC_IDENTITY',
      'INVALID_METRIC_VALUE',
      'INVALID_METRIC_TIMESTAMP',
      'ESTIMATE_REQUIRES_EVIDENCE',
      'METRIC_LIMIT_EXCEEDED',
      'HEADER_MISMATCH',
      'INVALID_CLOCK',
      'INVALID_LEGACY_RANGE',
      'INVALID_AMOUNT',
      'INVALID_DATE',
      'INVALID_ENUM',
      'INVALID_SOURCE_ID',
      'DUPLICATE_SOURCE_ID',
      'INVALID_SOURCE_TYPE',
      'SOURCE_NOT_FOUND',
      'INVALID_SOURCE_STATUS',
      'INVALID_LISTENER',
      'MODULE_ERROR',
      'UNKNOWN_ERROR',
      'AUTH_REQUIRED',
      'TOKEN_MISSING',
      'TOKEN_MALFORMED',
      'TOKEN_INVALID',
      'TOKEN_EXPIRED',
      'TOKEN_NOT_YET_VALID',
      'ALG_NOT_ALLOWED',
      'KID_UNKNOWN',
      'ISSUER_MISMATCH',
      'AUDIENCE_MISMATCH',
      'SUBJECT_MISSING',
      'EMAIL_NOT_VERIFIED',
      'EMAIL_NOT_ALLOWED',
      'UID_NOT_ALLOWED',
      'JWKS_UNAVAILABLE',
      'TRANSPORT_NOT_VERIFIED',
      'EXECUTION_STATUS_UNKNOWN',
      'EXECUTION_TRANSITION_NOT_ALLOWED',
      'EXECUTION_REPLY_BEFORE_TERMINAL',
      'EXECUTION_TARGET_UNKNOWN',
      'EXECUTION_DUPLICATE',
      'INTERNAL_ERROR'
    ]
  },
  privateTransport: 'pending',
  privateAuth: {
    status: 'designed_not_deployed',
    serverSideRequired: true,
    uiHidingIsNotAuth: true,
    allowlist: 'email_sha256',
    transport: 'firebase_rtdb+appsscript'
  }
};

export const CONTRACT_VERSION = schema.contractVersion;
export const CONTRACT_REVISION = schema.contractRevision;
export const MODULE_VERSION = schema.moduleVersion;
export const BUILDING_MAPPING_STATUS = schema.buildingMappingStatus;
export const STAFF_MAPPING_STATUS = schema.staffMappingStatus;
export const PRIVATE_TRANSPORT_STATUS = schema.privateTransport;

/** 계약 정본 스키마(깊은 복사 — 호출자가 고쳐도 원본이 바뀌지 않습니다). */
export const contractSchema = () => JSON.parse(JSON.stringify(schema));

export const BUILDING_IDS = Object.freeze([...schema.buildingIds]);
export const BUILDING_ALIASES = Object.freeze({ ...schema.buildingAliases });
export const STAFF_IDS = Object.freeze([...schema.staffIds]);
export const SCENE_ONLY_STAFF_IDS = Object.freeze([...schema.sceneOnlyStaffIds]);
export const RESERVED_STAFF_IDS = Object.freeze([...schema.reservedStaffIds]);
export const STAFF_ALIASES = Object.freeze({ ...schema.staffAliases });
export const STAFF_STATUSES = Object.freeze([...schema.staffStatuses]);
export const GOAL_ID_PATTERN = schema.goalId.pattern;
export const BUCKET_ID = Object.freeze({ ...schema.bucketId });
export const UNITS = Object.freeze({
  money: Object.freeze([...schema.units.money]),
  count: Object.freeze([...schema.units.count]),
  duration: Object.freeze([...schema.units.duration]),
  rate: Object.freeze([...schema.units.rate]),
  score: Object.freeze([...schema.units.score])
});

const pairs = o => Object.entries(o).flatMap(([source, types]) => types.map(type => ({ source, type })));

export const catalog = () => ({ direct: pairs(schema.events), derived: pairs(schema.derived), reserved: pairs(schema.reserved) });

export function validateEvent(source, type) {
  const c = catalog();
  const all = [...c.direct, ...c.derived, ...c.reserved];
  if (!all.some(e => e.type === type)) return 'EVENT_TYPE_NOT_REGISTERED';
  if (!all.some(e => e.type === type && e.source === source)) return 'SOURCE_TYPE_MISMATCH';
  if (!c.direct.some(e => e.type === type && e.source === source)) return 'EVENT_NOT_ACTIVE';
  return null;
}

/* ------------------------------------------------------------------ *
 * 건물 ID — 계약 ID 10개가 정본, 3D(ID 변경 금지)와의 경계에서만 옮깁니다.
 * ------------------------------------------------------------------ */
const BUILDING_SET = new Set(schema.buildingIds);
const CONTRACT_TO_SCENE = Object.freeze(
  Object.fromEntries(Object.entries(schema.buildingAliases).map(([scene, contract]) => [contract, scene]))
);

export function validateBuildingId(id) {
  if (typeof id !== 'string' || id === '') return 'INVALID_BUILDING_ID';
  return BUILDING_SET.has(id) ? null : 'UNKNOWN_BUILDING_ID';
}

export function toContractBuildingId(sceneId) {
  const id = typeof sceneId === 'string' ? sceneId.trim() : '';
  if (BUILDING_SET.has(id)) return id;
  return Object.prototype.hasOwnProperty.call(schema.buildingAliases, id) ? schema.buildingAliases[id] : null;
}

export function toSceneBuildingId(contractId) {
  const id = typeof contractId === 'string' ? contractId.trim() : '';
  if (Object.prototype.hasOwnProperty.call(CONTRACT_TO_SCENE, id)) return CONTRACT_TO_SCENE[id];
  return BUILDING_SET.has(id) ? id : null;
}

/** 건물 실적 연결 — `cafe`·`residence` 는 별도 실적 연결이 없습니다. */
export function buildingPerformanceLink(buildingId) {
  const id = toContractBuildingId(buildingId);
  if (id === null) return 'UNKNOWN_BUILDING_ID';
  return id === 'cafe' || id === 'residence' ? 'NO_PERFORMANCE_LINK' : 'CONNECTED';
}

/* ------------------------------------------------------------------ *
 * 직원 ID — 실행 직원 / 화면 전용 / 예약을 구분하고, 화면·채팅 별칭을 흡수합니다.
 * ------------------------------------------------------------------ */
const STAFF_SET = new Set(schema.staffIds);
const SCENE_ONLY_SET = new Set(schema.sceneOnlyStaffIds);
const RESERVED_SET = new Set(schema.reservedStaffIds);

/** @returns {'staff'|'scene_only'|'reserved'|'unknown'} */
export function staffKind(id) {
  const canonical = toContractStaffId(id);
  if (canonical === null) return 'unknown';
  if (STAFF_SET.has(canonical)) return 'staff';
  if (SCENE_ONLY_SET.has(canonical)) return 'scene_only';
  return 'reserved';
}

export function toContractStaffId(id) {
  const value = typeof id === 'string' ? id.trim() : '';
  if (value === '') return null;
  if (STAFF_SET.has(value) || SCENE_ONLY_SET.has(value) || RESERVED_SET.has(value)) return value;
  return Object.prototype.hasOwnProperty.call(schema.staffAliases, value) ? schema.staffAliases[value] : null;
}

export function toSceneStaffId(contractId) {
  const value = typeof contractId === 'string' ? contractId.trim() : '';
  if (value === '') return null;
  for (const [scene, contract] of Object.entries(schema.staffAliases)) {
    if (contract === value) return scene;
  }
  return STAFF_SET.has(value) || SCENE_ONLY_SET.has(value) || RESERVED_SET.has(value) ? value : null;
}

/** 예약 직원은 업무 배정·실행 권한이 없습니다(조회·자문만). */
export function staffCanExecute(id) {
  return staffKind(id) === 'staff';
}

/* ------------------------------------------------------------------ *
 * 목표·버킷 ID
 * ------------------------------------------------------------------ */
export function validateGoal(id, registry) {
  if (typeof id !== 'string' || !new RegExp(schema.goalId.pattern).test(id)) return 'INVALID_GOAL_ID';
  if (!(registry instanceof Set)) return 'GOAL_REGISTRY_NOT_CONNECTED';
  return registry.has(id) ? null : 'UNKNOWN_GOAL_ID';
}

/** 목표 ID 를 연도·영역·슬롯으로 나눕니다. 형식이 아니면 null. */
export function parseGoalId(id) {
  if (typeof id !== 'string') return null;
  const match = new RegExp(schema.goalId.pattern).exec(id);
  if (!match) return null;
  return {
    goalId: id,
    year: 2000 + Number(id.slice(1, 3)),
    areaId: `A${match[1]}`,
    areaNumber: Number(match[1]),
    slot: Number(match[2])
  };
}

export function validateBucketId(id) {
  if (typeof id !== 'string' || !new RegExp(schema.bucketId.pattern).test(id)) return 'INVALID_BUCKET_ID';
  const n = Number(id.slice(1));
  return n >= 1 && n <= schema.bucketId.count ? null : 'UNKNOWN_BUCKET_ID';
}

/* ------------------------------------------------------------------ *
 * 단위·기간 — Data(동결된 12608d3)의 판정과 같은 규칙만 옮깁니다.
 * ------------------------------------------------------------------ */
const MONEY_UNITS = new Set(schema.units.money);
const KNOWN_UNITS = new Set(Object.values(schema.units).flat());

export function normalizeUnit(unit) {
  return typeof unit === 'string' ? unit.trim().toLowerCase() : '';
}

export function isMoneyUnit(unit) {
  return MONEY_UNITS.has(normalizeUnit(unit));
}

export function isKnownUnit(unit) {
  return KNOWN_UNITS.has(normalizeUnit(unit));
}

/** 금액 단위만 유한 음수를 실측값으로 인정합니다. 지표 이름으로 추정하지 않습니다. */
export function valueRule(raw, unit) {
  if (raw === null || raw === undefined) return { value: null, reason: 'UNKNOWN' };
  if (typeof raw !== 'number' || Number.isFinite(raw) === false) return { value: null, reason: 'NOT_A_NUMBER' };
  if (raw < 0 && !isMoneyUnit(unit)) return { value: null, reason: 'NEGATIVE_NOT_MONEY_UNIT' };
  return { value: raw, reason: null };
}

/** 형식상 집계 기간(YYYY-MM)인가. */
export function isPeriodFormat(value) {
  return typeof value === 'string' && new RegExp(schema.period.pattern).test(value);
}

/** 계약이 전달을 허용하는 라벨인가 — 기간 또는 `unknown` 표식. */
export function isPeriodLabel(value) {
  return value === schema.period.unknownMarker || isPeriodFormat(value);
}

/** `unknown` 표식은 집계 기간이 아닙니다. */
export function isPeriod(value) {
  return isPeriodFormat(value) && value !== schema.period.unknownMarker;
}

/* ------------------------------------------------------------------ *
 * GAP4 — 오류 코드는 허용 목록에 있는 것만 밖으로 나갑니다.
 * ------------------------------------------------------------------ */
const ERROR_CODE_SET = new Set(schema.errorCodes.codes);

export const ERROR_CODES = Object.freeze([...schema.errorCodes.codes]);
export const ERROR_FALLBACK = schema.errorCodes.fallback;

export function isRegisteredErrorCode(code) {
  return typeof code === 'string' && ERROR_CODE_SET.has(code);
}

/**
 * 고정 코드가 아니면 원문을 버리고 대체 코드로 바꿉니다.
 * 정규식 모양의 문자열이라도 허용 목록에 없으면 통과시키지 않습니다(채티 GAP4 판정).
 */
export function normalizeErrorCode(code) {
  return isRegisteredErrorCode(code) ? code : schema.errorCodes.fallback;
}

export function publicSnapshot() {
  return {
    contractVersion: CONTRACT_VERSION,
    contractRevision: CONTRACT_REVISION,
    mode: 'local_prototype',
    characters: schema.staffIds.map(staffId => ({ staffId, effectiveStatus: 'unknown', animationHint: 'neutral' })),
    dataIntegration: { status: 'not_connected' },
    buildingMappingStatus: schema.buildingMappingStatus,
    staffMappingStatus: schema.staffMappingStatus,
    privateTransport: schema.privateTransport
  };
}

export function approvalResolved(approval) {
  return ['approved', 'rejected', 'revision_requested', 'invalidated'].includes(approval?.status);
}

export function quotaResolved(staff) {
  return staff?.isStale === false && ['user_confirmed', 'verified_connector'].includes(staff.source)
    && ['working', 'reviewing', 'meeting', 'waiting_approval', 'idle', 'resting'].includes(staff.effectiveStatus);
}

export function freshness(observedAt, now, limit = 86400000) {
  if (typeof observedAt !== 'string' || !Number.isFinite(now) || !Number.isFinite(limit) || limit <= 0) return 'unknown';
  const t = Date.parse(observedAt);
  return !Number.isFinite(t) || t > now ? 'unknown' : now - t > limit ? 'stale' : 'fresh';
}
