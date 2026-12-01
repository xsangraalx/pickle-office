/**
 * MASTER-INTEGRATION | 통합 적합성 검사(conformance)
 *
 * 계약 · Data(12608d3 동결) · Office(8dc3ce1) · 화면(village.html) · 실행 흐름이
 * 실제로 같은 말을 하는지 확인하고, **맞지 않는 부분은 숨기지 않고** 상태로 남깁니다.
 *
 * 상태
 *  - PASS  : 실제 코드/파일로 확인됨
 *  - FAIL  : 계약 위반(반드시 고쳐야 함)
 *  - KNOWN : 원본 소유자(동결·타 담당) 때문에 아직 못 맞춘 것 — 해소 방법과 함께 기록
 *  - SKIP  : 입력이 없어 확인하지 못함(없음을 통과로 바꾸지 않음)
 *
 * 이 모듈은 네트워크·저장·DOM 을 쓰지 않습니다. 넘겨받은 객체만 검사합니다.
 */

import {
  CONTRACT_VERSION,
  CONTRACT_REVISION,
  catalog,
  BUILDING_IDS,
  STAFF_IDS,
  SCENE_ONLY_STAFF_IDS,
  RESERVED_STAFF_IDS,
  STAFF_ALIASES,
  GOAL_ID_PATTERN,
  BUCKET_ID,
  UNITS,
  ERROR_CODES,
  isRegisteredErrorCode,
  normalizeErrorCode,
  parseGoalId,
  toContractBuildingId,
  toSceneBuildingId,
  staffKind,
  validateBucketId,
  valueRule,
  isPeriod,
  isPeriodLabel,
  contractSchema
} from '../contracts/shared-contract.mjs';
import { mappingReport, enumerateGoalIds, enumerateBucketIds, GOAL_ID_SPEC, STAFF_MAP, BUILDING_MAP } from './contract/mapping.mjs';
import { scanSceneBuildingIds, scanSceneStaff } from './contract/scene-scan.mjs';
import { isPickable, canTransition, normalizeMessageStatus } from './execution/task-flow.mjs';

const PASS = 'PASS';
const FAIL = 'FAIL';
const KNOWN = 'KNOWN';
const SKIP = 'SKIP';

const check = (id, status, detail, extra = {}) => Object.freeze({ id, status, detail, ...extra });

/** 계약 스키마 자체 — 이벤트·목표·버킷·단위·오류 코드 문법. */
function contractChecks() {
  const out = [];
  const direct = catalog();

  out.push(check(
    'C01 event catalog',
    direct.direct.length === 17 && direct.derived.length === 1 && direct.reserved.length === 4 ? PASS : FAIL,
    `direct ${direct.direct.length}/17 · derived ${direct.derived.length}/1 · reserved ${direct.reserved.length}/4`
  ));

  const goals = enumerateGoalIds(2027);
  const validGoals = goals.filter(id => parseGoalId(id) !== null).length;
  const bad = ['M27-01-09', 'M27-00-01', 'M01', 'M27-01-01-1'].every(id => parseGoalId(id) === null);
  out.push(check(
    'C02 goal id grammar',
    validGoals === 64 && bad && GOAL_ID_SPEC.pattern === GOAL_ID_PATTERN ? PASS : FAIL,
    `valid ${validGoals}/64 · year/area/slot 분해 · 잘못된 형식 거부 ${bad ? 'ok' : 'failed'}`
  ));

  const buckets = enumerateBucketIds();
  out.push(check(
    'C03 bucket id grammar',
    buckets.length === 40 && buckets.every(id => validateBucketId(id) === null) && validateBucketId('B41') !== null ? PASS : FAIL,
    `B01~B40 ${buckets.length}/40 · B41 거부`
  ));

  const buildingRoundTrip = BUILDING_IDS.every(id => toSceneBuildingId(id) !== null && toContractBuildingId(toSceneBuildingId(id)) === id)
    && toContractBuildingId('life') === 'lifehouse'
    && toContractBuildingId('nope') === null;
  out.push(check(
    'C04 building mapping',
    BUILDING_IDS.length === 10 && buildingRoundTrip ? PASS : FAIL,
    '10개 왕복 · life→lifehouse · 미등록 거부'
  ));

  const staffRoundTrip = [...STAFF_IDS, ...SCENE_ONLY_STAFF_IDS, ...RESERVED_STAFF_IDS].every(id => toContractBuildingIdSafe(id))
    && Object.entries(STAFF_ALIASES).every(([scene, contract]) => STAFF_MAP.some(entry => entry.sceneId === scene && entry.contractId === contract))
    && staffKind('chati') === 'staff' && staffKind('kkoomi') === 'staff'
    && staffKind('mungchi') === 'scene_only' && staffKind('buffett') === 'reserved'
    && staffKind('ghost') === 'unknown';
  out.push(check(
    'C05 staff mapping',
    staffRoundTrip && STAFF_IDS.length === 4 && SCENE_ONLY_STAFF_IDS.length === 1 && RESERVED_STAFF_IDS.length === 1 ? PASS : FAIL,
    '실행 4 · 화면전용 1(mungchi) · 예약 1(buffett) · 별칭 chati/kkoomi'
  ));

  const moneyNegative = valueRule(-200000, 'krw');
  const countNegative = valueRule(-3, 'count');
  const unknownUnitNegative = valueRule(-1, 'boxes');
  const zeroAndNull = valueRule(0, 'count').value === 0 && valueRule(null, 'count').value === null;
  out.push(check(
    'C06 value & unit rule',
    moneyNegative.value === -200000 && countNegative.value === null && countNegative.reason === 'NEGATIVE_NOT_MONEY_UNIT'
      && unknownUnitNegative.value === null && zeroAndNull ? PASS : FAIL,
    `금액 음수 유지 · 건수/미등록 음수 null · 0 과 null 구분 (money ${UNITS.money.join('/')})`
  ));

  const periodOk = isPeriod('2027-05') && isPeriodLabel('unknown') && !isPeriod('unknown') && !isPeriod('2027-13') && !isPeriod(null);
  out.push(check(
    'C07 period rule',
    periodOk ? PASS : FAIL,
    'YYYY-MM 만 기간 · unknown 표식은 기간 아님'
  ));

  const sampleUnregistered = ['SPREADSHEET_ID_ABC', 'sheet-1234', 'PRIVATE_TOKEN_XYZ'].every(code => normalizeErrorCode(code) === 'INTERNAL_ERROR');
  out.push(check(
    'C08 GAP4 error allowlist',
    isRegisteredErrorCode('OFFICE_PUSH_FAILED') && isRegisteredErrorCode('EMAIL_NOT_ALLOWED') && sampleUnregistered && ERROR_CODES.length === new Set(ERROR_CODES).size ? PASS : FAIL,
    `허용 ${ERROR_CODES.length}개(중복 없음) · 정규식 모양이라도 미등록이면 INTERNAL_ERROR`
  ));

  const schema = contractSchema();
  out.push(check(
    'C09 contract revision',
    schema.contractVersion === CONTRACT_VERSION && schema.contractRevision === CONTRACT_REVISION
      && schema.buildingMappingStatus === 'confirmed' && schema.staffMappingStatus === 'confirmed'
      && schema.privateTransport === 'pending' ? PASS : FAIL,
    `v${CONTRACT_VERSION} ${CONTRACT_REVISION} · mapping confirmed · privateTransport pending(설계만)`
  ));

  return out;
}

/** 직원 ID 가 계약의 어느 부류에든 있는지(건물 함수와 혼동 방지용 헬퍼). */
function toContractBuildingIdSafe(id) {
  return staffKind(id) !== 'unknown';
}

/** Data 브리지(동결 12608d3) 미러와의 차이. */
function dataMirrorChecks(mirror) {
  if (!mirror) return [check('C10 data mirror', SKIP, 'Data 브리지 미러를 넘기지 않음')];
  const out = [];
  const buildingsMatch = Array.isArray(mirror.buildingIds)
    && mirror.buildingIds.length === BUILDING_IDS.length
    && mirror.buildingIds.every(id => BUILDING_IDS.includes(id));
  out.push(check('C10 data mirror buildings', buildingsMatch ? PASS : FAIL, 'Data 미러 buildingIds 10개 = 계약 10개'));

  if (mirror.buildingMappingStatus === 'confirmed') {
    out.push(check('C11 data mirror mapping status', PASS, 'Data 미러도 confirmed'));
  } else {
    out.push(check(
      'C11 data mirror mapping status',
      KNOWN,
      `Data 미러는 "${mirror.buildingMappingStatus}"(12608d3 동결). 계약은 confirmed — 경계(office-link)에서 매핑하고 미러 갱신은 Data 해제 시 함께 반영`,
      { resolution: 'DATA_MIRROR_UPDATE_ON_UNFREEZE' }
    ));
  }

  out.push(check(
    'C12 data mirror connection statuses',
    Array.isArray(mirror.connectionStatuses) && mirror.connectionStatuses.join() === 'not_connected,connected,partial,error' ? PASS : FAIL,
    'not_connected·connected·partial·error'
  ));

  out.push(check(
    'C13 private transport',
    mirror.privateTransport === 'pending' ? PASS : FAIL,
    '미러와 계약 모두 pending — 실제 전송 전에는 비공개 열람 없음'
  ));

  return out;
}

/** Office 통합 진입점·3D 뷰의 계약 사용 상태. */
function officeChecks(system, view) {
  if (!system) return [check('C14 office entry', SKIP, 'createIntegratedOffice 결과를 넘기지 않음')];
  const out = [];

  out.push(check(
    'C14 office contract version',
    system.integrationStatus?.contractVersion === CONTRACT_VERSION ? PASS : FAIL,
    `integrationStatus.contractVersion = ${system.integrationStatus?.contractVersion}`
  ));

  out.push(check(
    'C15 office real authorization flags',
    system.integrationStatus?.productionAuthorization === false
      && system.integrationStatus?.persistentStorage === false
      && system.integrationStatus?.liveAgentConnection === false ? PASS : FAIL,
    'productionAuthorization·persistentStorage·liveAgentConnection 모두 false(정직한 상태)'
  ));

  if (!view) {
    out.push(check('C16 office view flags', SKIP, 'getVillageView() 결과를 넘기지 않음'));
    return out;
  }

  const flag = view.flags?.buildingMappingStatus;
  out.push(check(
    'C16 office view building flag',
    flag === 'confirmed' ? PASS : KNOWN,
    flag === 'confirmed'
      ? '뷰 플래그 confirmed'
      : `뷰가 "${flag}" 를 고정값으로 가짐(village-view.mjs). 계약은 confirmed — 패치 0001 로 계약 값을 읽게 하면 해소`,
    flag === 'confirmed' ? {} : { resolution: 'PATCH_0001_OFFICE_MAPPING_FLAGS' }
  ));

  const characters = Array.isArray(view.characters) ? view.characters : [];
  const canonical = characters.every(character => staffKind(character.staffId) !== 'unknown');
  out.push(check(
    'C17 office character ids',
    canonical ? PASS : KNOWN,
    `캐릭터 ${characters.length}명 — 계약 ID 기준 ${canonical ? 'ok' : '별칭 필요'}`
  ));

  return out;
}

/** 화면(village.html) 원문이 있으면 실제 ID 를 확인합니다. */
function sceneChecks(html) {
  if (typeof html !== 'string') return [check('C18 scene ids', SKIP, 'village.html 원문을 넘기지 않음')];
  const report = mappingReport(html);
  return [check(
    'C18 scene ids',
    report.sceneChecked && report.issues.length === 0 ? PASS : FAIL,
    `건물 ${report.sceneBuildingCount} · 직원 ${report.sceneStaffCount} · 불일치 ${report.issues.length}건`,
    { issues: report.issues }
  )];
}

/** 실행 흐름 계약 자체(네트워크 없이 상태 기계만). */
function executionChecks() {
  const out = [];
  const instruction = { id: 'k1', status: 'pending', mentions: ['@꼬미'], replyTo: '', text: '상태 알려줘' };
  const pickable = isPickable(instruction) && !isPickable({ ...instruction, replyTo: 'other' }) && !isPickable({ ...instruction, mentions: ['@곰뎅'] });
  out.push(check('C19 instruction pickup predicate', pickable ? PASS : FAIL, 'pending + replyTo 없음 + @꼬미/@전체'));

  const chain = canTransition('pending', 'received') && canTransition('received', 'working')
    && canTransition('working', 'answered') && canTransition('working', 'error') && canTransition('error', 'pending')
    && !canTransition('answered', 'working') && !canTransition('pending', 'answered');
  out.push(check('C20 message state machine', chain ? PASS : FAIL, 'pending→received→working→answered|error→(재시도)pending'));
  out.push(check('C21 status aliases', normalizeMessageStatus('done') === 'answered' && normalizeMessageStatus('failed') === 'error' && normalizeMessageStatus('') === 'pending' ? PASS : FAIL, 'done/answered · failed/error · 빈 값 pending'));

  return out;
}

/**
 * @param {object} input
 * @param {object|null} input.dataMirror  Data 브리지의 `SHARED_CONTRACT`
 * @param {object|null} input.officeSystem `createIntegratedOffice` 결과
 * @param {object|null} input.officeView   `system.getVillageView()` 결과
 * @param {string|null} input.villageHtml  village.html 원문
 */
export function runConformance({ dataMirror = null, officeSystem = null, officeView = null, villageHtml = null } = {}) {
  const checks = [
    ...contractChecks(),
    ...dataMirrorChecks(dataMirror),
    ...officeChecks(officeSystem, officeView),
    ...sceneChecks(villageHtml),
    ...executionChecks()
  ];

  const count = status => checks.filter(item => item.status === status).length;
  const summary = Object.freeze({
    total: checks.length,
    pass: count(PASS),
    fail: count(FAIL),
    known: count(KNOWN),
    skip: count(SKIP)
  });

  return Object.freeze({
    schemaVersion: '1.0.0',
    contractVersion: CONTRACT_VERSION,
    contractRevision: CONTRACT_REVISION,
    generatedAt: new Date().toISOString(),
    ok: summary.fail === 0,
    summary,
    checks,
    buildings: BUILDING_MAP.length,
    staff: STAFF_MAP.length,
    goalsPerYear: GOAL_ID_SPEC.goalsPerYear,
    buckets: BUCKET_ID.count
  });
}

/** 사람이 읽는 표(문서·보고용). */
export function formatConformance(report) {
  const lines = [`SHARED-CONTRACT ${report.contractVersion} ${report.contractRevision} — PASS ${report.summary.pass} / KNOWN ${report.summary.known} / FAIL ${report.summary.fail} / SKIP ${report.summary.skip}`];
  for (const item of report.checks) {
    lines.push(`${item.status.padEnd(5)} ${item.id.padEnd(34)} ${item.detail}`);
  }
  return lines.join('\n');
}
