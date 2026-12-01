/**
 * MASTER-INTEGRATION | 건물·직원·목표·버킷 ID 매핑 확정표
 *
 * 공통 계약(`contracts/shared-contract.mjs`, V1.0.0 FINAL)의 ID 를 화면(`village.html`)·
 * 채팅(RTDB `/messages` senderId)·Office 스토어의 ID 와 잇습니다.
 *
 * 원칙
 *  - **화면·Office 코드의 ID 는 바꾸지 않습니다.** 경계에서만 옮깁니다(건물 `life` → `lifehouse` 와 같은 방식).
 *  - 확정표는 하나뿐입니다. 이 파일을 고치면 계약 테스트가 함께 검증합니다.
 *  - 여기에는 비공개 값이 없습니다. ID·이름·역할만 있습니다.
 */

import {
  BUILDING_IDS,
  STAFF_IDS,
  SCENE_ONLY_STAFF_IDS,
  RESERVED_STAFF_IDS,
  STAFF_ALIASES,
  buildingPerformanceLink,
  toContractBuildingId,
  toSceneBuildingId,
  toContractStaffId,
  toSceneStaffId,
  staffKind,
  parseGoalId,
  validateBucketId,
  GOAL_ID_PATTERN,
  BUCKET_ID
} from '../../contracts/shared-contract.mjs';
import { scanSceneBuildingIds, scanSceneStaff } from './scene-scan.mjs';

/** 건물 10개 — 계약 ID · 화면 ID · 구역 · 이름 · 소속 직원(화면 기준). */
export const BUILDING_MAP = Object.freeze([
  { contractId: 'hq', sceneId: 'hq', zone: 'mgmt', name: '본사 오피스', sceneStaff: ['gomdeng', 'mungchi', 'chati'], performance: 'CONNECTED' },
  { contractId: 'meeting', sceneId: 'meeting', zone: 'mgmt', name: '회의센터', sceneStaff: [], performance: 'CONNECTED' },
  { contractId: 'poniq', sceneId: 'poniq', zone: 'biz', name: 'PONIQ 스튜디오', sceneStaff: [], performance: 'CONNECTED' },
  { contractId: 'automation', sceneId: 'automation', zone: 'biz', name: '자동화 스튜디오', sceneStaff: ['kkoomi'], performance: 'CONNECTED' },
  { contractId: 'revenue', sceneId: 'revenue', zone: 'biz', name: '수익센터', sceneStaff: [], performance: 'CONNECTED' },
  { contractId: 'learning', sceneId: 'learning', zone: 'growth', name: '러닝센터', sceneStaff: ['porori'], performance: 'CONNECTED' },
  { contractId: 'investment', sceneId: 'investment', zone: 'growth', name: '주식연구소', sceneStaff: ['buffett'], performance: 'CONNECTED' },
  { contractId: 'cafe', sceneId: 'cafe', zone: 'life', name: '카페 테라스', sceneStaff: [], performance: 'NO_PERFORMANCE_LINK' },
  { contractId: 'residence', sceneId: 'residence', zone: 'life', name: '레지던스', sceneStaff: [], performance: 'NO_PERFORMANCE_LINK' },
  { contractId: 'lifehouse', sceneId: 'life', zone: 'life', name: 'Life House', sceneStaff: [], performance: 'CONNECTED' }
]);

/**
 * 직원 6명 — 계약 ID · 화면 ID · 채팅 senderId · 이름 · 역할 · 구분.
 * `mungchi` 는 화면에만 있고 Office 업무 스토어에는 아직 없습니다(scene_only).
 * `buffett` 은 예약(reserved)이며 업무 실행 권한이 없습니다.
 */
export const STAFF_MAP = Object.freeze([
  { contractId: 'gomdeng', sceneId: 'gomdeng', chatSenderId: 'gomdeng', name: '곰뎅', role: 'CEO', department: '경영총괄실', buildingId: 'hq', kind: 'staff' },
  { contractId: 'mungchi', sceneId: 'mungchi', chatSenderId: 'mungchi', name: '뭉치', role: 'COO', department: '운영지원실', buildingId: 'hq', kind: 'scene_only' },
  { contractId: 'chatty', sceneId: 'chati', chatSenderId: 'chati', name: '채티', role: 'CSO', department: '전략기획실', buildingId: 'hq', kind: 'staff' },
  { contractId: 'kkomi', sceneId: 'kkoomi', chatSenderId: 'kkoomi', name: '꼬미', role: 'CMO', department: '콘텐츠마케팅부', buildingId: 'automation', kind: 'staff' },
  { contractId: 'porori', sceneId: 'porori', chatSenderId: 'porori', name: '포로리', role: '팀장', department: '콘텐츠사업부', buildingId: 'learning', kind: 'staff' },
  { contractId: 'buffett', sceneId: 'buffett', chatSenderId: 'buffett', name: '버핏', role: 'CIO', department: '주식연구소', buildingId: 'investment', kind: 'reserved' }
]);

const STAFF_BY_CONTRACT = new Map(STAFF_MAP.map(entry => [entry.contractId, entry]));
const STAFF_BY_SCENE = new Map(STAFF_MAP.map(entry => [entry.sceneId, entry]));

export function staffMapping(anyId) {
  const contractId = toContractStaffId(anyId);
  return contractId ? STAFF_BY_CONTRACT.get(contractId) ?? null : null;
}

export function buildingMapping(anyId) {
  const contractId = toContractBuildingId(anyId);
  return contractId ? BUILDING_MAP.find(entry => entry.contractId === contractId) ?? null : null;
}

/** 목표 ID 규격 요약(값 없음). 계약의 정규식과 개수를 그대로 씁니다. */
export const GOAL_ID_SPEC = Object.freeze({
  pattern: GOAL_ID_PATTERN,
  example: 'M27-01-01',
  yearDigits: 2,
  areas: 8,
  slotsPerArea: 8,
  goalsPerYear: 64,
  note: '연도 2자리(2027 → 27) · 영역 01~08 · 슬롯 01~08. 영역 라벨(A01~A08)은 목표로 세지 않습니다.'
});

export const BUCKET_ID_SPEC = Object.freeze({
  pattern: BUCKET_ID.pattern,
  count: BUCKET_ID.count,
  note: 'B01~B40, 목표↔버킷 양방향 링크가 맞아야 합니다.'
});

/** 한 해의 목표 ID 64개를 만듭니다(레지스트리 검사용, 값 없음). */
export function enumerateGoalIds(year) {
  const yy = String(year % 100).padStart(2, '0');
  const ids = [];
  for (let area = 1; area <= GOAL_ID_SPEC.areas; area += 1) {
    for (let slot = 1; slot <= GOAL_ID_SPEC.slotsPerArea; slot += 1) {
      ids.push(`M${yy}-${String(area).padStart(2, '0')}-${String(slot).padStart(2, '0')}`);
    }
  }
  return ids;
}

export function enumerateBucketIds() {
  return Array.from({ length: BUCKET_ID_SPEC.count }, (_, index) => `B${String(index + 1).padStart(2, '0')}`);
}

/**
 * 확정표 검사 — 계약·화면·채팅 세 ID 공간이 1:1 로 이어지는지 확인합니다.
 * @param {string|null} html village.html 원문(없으면 화면 검사는 NOT_CHECKED)
 */
export function mappingReport(html = null) {
  const issues = [];
  const scenes = html === null ? null : scanSceneBuildingIds(html);
  const sceneStaff = html === null ? null : scanSceneStaff(html);

  // 건물: 계약 10개 = 확정표 10개
  const contractBuildings = new Set(BUILDING_IDS);
  const mappedBuildings = new Set(BUILDING_MAP.map(entry => entry.contractId));
  if (contractBuildings.size !== mappedBuildings.size) issues.push({ code: 'BUILDING_COUNT_MISMATCH' });
  for (const id of contractBuildings) if (!mappedBuildings.has(id)) issues.push({ code: 'BUILDING_NOT_MAPPED', id });

  // 확정표 → 화면/계약 왕복
  for (const entry of BUILDING_MAP) {
    if (toContractBuildingId(entry.sceneId) !== entry.contractId) issues.push({ code: 'BUILDING_ROUNDTRIP_FAILED', id: entry.contractId });
    if (toSceneBuildingId(entry.contractId) !== entry.sceneId) issues.push({ code: 'BUILDING_SCENE_ROUNDTRIP_FAILED', id: entry.contractId });
    if (buildingPerformanceLink(entry.contractId) !== entry.performance) issues.push({ code: 'BUILDING_PERFORMANCE_MISMATCH', id: entry.contractId });
  }

  if (scenes) {
    if (scenes.length !== BUILDING_MAP.length) issues.push({ code: 'SCENE_BUILDING_COUNT', count: scenes.length });
    for (const sceneId of scenes) {
      if (!BUILDING_MAP.some(entry => entry.sceneId === sceneId)) issues.push({ code: 'SCENE_BUILDING_UNMAPPED', id: sceneId });
    }
    for (const entry of BUILDING_MAP) {
      if (!scenes.includes(entry.sceneId)) issues.push({ code: 'SCENE_BUILDING_MISSING', id: entry.sceneId });
    }
  }

  // 직원: 계약 4 + 화면 전용 1 + 예약 1 = 확정표 6
  const contractStaff = [...STAFF_IDS, ...SCENE_ONLY_STAFF_IDS, ...RESERVED_STAFF_IDS];
  if (contractStaff.length !== STAFF_MAP.length) issues.push({ code: 'STAFF_COUNT_MISMATCH' });
  for (const id of contractStaff) {
    const entry = STAFF_BY_CONTRACT.get(id);
    if (!entry) issues.push({ code: 'STAFF_NOT_MAPPED', id });
    else if (staffKind(id) !== entry.kind) issues.push({ code: 'STAFF_KIND_MISMATCH', id });
  }
  for (const entry of STAFF_MAP) {
    if (toSceneStaffId(entry.contractId) !== entry.sceneId) issues.push({ code: 'STAFF_SCENE_ROUNDTRIP_FAILED', id: entry.contractId });
    if (toContractStaffId(entry.sceneId) !== entry.contractId) issues.push({ code: 'STAFF_ROUNDTRIP_FAILED', id: entry.contractId });
  }
  for (const [scene, contract] of Object.entries(STAFF_ALIASES)) {
    if (!STAFF_BY_CONTRACT.has(contract)) issues.push({ code: 'STAFF_ALIAS_TARGET_UNKNOWN', id: scene });
  }

  if (sceneStaff) {
    for (const { staffId, home } of sceneStaff) {
      const entry = STAFF_BY_SCENE.get(staffId);
      if (!entry) issues.push({ code: 'SCENE_STAFF_UNMAPPED', id: staffId });
      else if (entry.buildingId !== home) issues.push({ code: 'SCENE_STAFF_HOME_MISMATCH', id: staffId });
    }
    for (const entry of STAFF_MAP) {
      if (!sceneStaff.some(item => item.staffId === entry.sceneId)) issues.push({ code: 'SCENE_STAFF_MISSING', id: entry.sceneId });
    }
  }

  // 목표·버킷
  const goals = enumerateGoalIds(2027);
  if (goals.length !== GOAL_ID_SPEC.goalsPerYear) issues.push({ code: 'GOAL_COUNT_MISMATCH' });
  for (const id of goals) if (!parseGoalId(id)) issues.push({ code: 'GOAL_ID_INVALID', id });
  const buckets = enumerateBucketIds();
  if (buckets.length !== BUCKET_ID_SPEC.count) issues.push({ code: 'BUCKET_COUNT_MISMATCH' });
  for (const id of buckets) if (validateBucketId(id) !== null) issues.push({ code: 'BUCKET_ID_INVALID', id });

  return Object.freeze({
    schemaVersion: '1.0.0',
    buildingMappingStatus: issues.some(issue => issue.code.startsWith('BUILDING') || issue.code.startsWith('SCENE_BUILDING')) ? 'blocked' : 'confirmed',
    staffMappingStatus: issues.some(issue => issue.code.startsWith('STAFF') || issue.code.startsWith('SCENE_STAFF')) ? 'blocked' : 'confirmed',
    goalIdStatus: issues.some(issue => issue.code.startsWith('GOAL') || issue.code.startsWith('BUCKET')) ? 'blocked' : 'confirmed',
    sceneChecked: Boolean(scenes && sceneStaff),
    sceneBuildingCount: scenes ? scenes.length : null,
    sceneStaffCount: sceneStaff ? sceneStaff.length : null,
    counts: {
      buildings: BUILDING_MAP.length,
      staff: STAFF_MAP.length,
      staffExecutable: STAFF_MAP.filter(entry => entry.kind === 'staff').length,
      sceneOnly: STAFF_MAP.filter(entry => entry.kind === 'scene_only').length,
      reserved: STAFF_MAP.filter(entry => entry.kind === 'reserved').length,
      goalsPerYear: GOAL_ID_SPEC.goalsPerYear,
      buckets: BUCKET_ID_SPEC.count
    },
    issues
  });
}
