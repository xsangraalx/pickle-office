/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 건물 10곳 카탈로그
 *
 * **새로 만든 목록이 아닙니다.** 이미 확정된 두 곳에서만 가져옵니다.
 *   - 건물 이름·구역·소개·태그·방 배치: `village-s0.html`(포로리 담당, 읽기 전용 참조)의 BUILDINGS
 *   - 건물·직원 ID 와 상주 직원: `contracts/shared-contract.mjs` + `integration/contract/mapping.mjs`
 *   - 건물별 데이터 모듈: `modules/data/village-bridge.mjs` 의 BUILDING_MODULES
 *
 * 신규 건물을 만들지 않고, 기존 10개 ID·이름을 그대로 씁니다. 3D 씬 ID `life` 는
 * 계약 ID `lifehouse` 로 옮겨서만 다룹니다(`toContractBuildingId`).
 */

import { BUILDING_MAP, STAFF_MAP } from '../../contract/mapping.mjs';
import { isDirectiveConnected } from '../../contract/staff-links.mjs';
import { buildingPerformanceLink } from '../../../contracts/shared-contract.mjs';

/** 데이터 브리지의 건물별 모듈(그대로 복사 — 새 매핑을 만들지 않습니다). */
export const BUILDING_MODULES = Object.freeze({
  hq: Object.freeze(['registry', 'validation', 'kpi', 'revenue']),
  meeting: Object.freeze(['kpi', 'validation']),
  poniq: Object.freeze(['kpi']),
  automation: Object.freeze(['blog']),
  revenue: Object.freeze(['revenue', 'crm']),
  learning: Object.freeze(['learning']),
  investment: Object.freeze(['investment']),
  cafe: Object.freeze([]),
  residence: Object.freeze([]),
  lifehouse: Object.freeze(['mandalart', 'kpi'])
});

/** 3D 씬(포로리)의 건물 소개·태그·방 배치 — 화면 문구 재사용. `acting` 은 연출 방입니다. */
export const SCENE_BUILDING_COPY = Object.freeze({
  hq: { name: '본사 오피스', en: 'Headquarters', accent: '#D9553F', tags: ['CEO실', '전략기획실', '사업관리실'], rooms: [['gomdeng', 'CEO실'], ['chati', '전략기획실'], ['mungchi', '사업관리실']], desc: 'CEO실과 전략기획실, 사업관리실이 모인 마을의 중심 건물입니다.' },
  meeting: { name: '회의센터', en: 'Meeting Center', accent: '#D98C6A', tags: ['대회의실', '전략 회의', '협업 기록'], rooms: [['gomdeng', '전략 회의 (연출)'], ['chati', '전략 회의 (연출)']], desc: '전 직원이 모이는 공용 회의 공간입니다. 라운드 테이블과 대형 화면으로 전략 회의를 엽니다.' },
  poniq: { name: '포니크 사업관', en: 'PONIQ Business Center', accent: '#D6457F', tags: ['제품 · 물류', '상세페이지', '일정 관리'], rooms: [['porori', '사업관리 데스크'], ['kkoomi', '채널 · 정산 (방문)']], desc: '포니크 브랜드의 제품·물류·상세페이지·일정을 관리하는 사업관입니다.' },
  automation: { name: '자동화 스튜디오', en: 'Automation Studio', accent: '#128C7E', tags: ['콘텐츠 자동화', '시스템 관제', '배포'], rooms: [['kkoomi', '콘텐츠 데스크'], ['chati', '대량 제작 (방문)']], desc: '콘텐츠 제작과 시스템 관제가 함께 있는 스튜디오입니다.' },
  revenue: { name: '수익관리센터', en: 'Revenue Management Center', accent: '#E5A21C', tags: ['수익 현황', '정산', '채널별 집계'], rooms: [['mungchi', '정산 확인 (연출)']], desc: '수익 현황과 정산을 한눈에 보는 센터입니다. 채널별 집계는 원본 데이터 연동 후 표시됩니다.' },
  learning: { name: '러닝센터', en: 'Learning Center', accent: '#3F9C6B', tags: ['AI 학습', '자기계발', '자료 아카이브'], rooms: [['porori', '러닝 데스크']], desc: 'AI 학습과 자기계발을 위한 자료 아카이브입니다.' },
  investment: { name: '주식연구소', en: 'Investment Research Lab', accent: '#3D6FD0', tags: ['투자 리서치', '포트폴리오', '복기 기록'], rooms: [['buffett', '리서치 데스크'], ['porori', '기록 · 브리핑 (방문)']], desc: '투자 리서치와 복기 기록을 다루는 연구소입니다. 매매 권한은 없고, 분석과 기록만 담당합니다.' },
  cafe: { name: '카페 라운지', en: 'Cafe Lounge', accent: '#E9735A', tags: ['휴식', '티타임', '비공식 대화'], rooms: [['porori', '테라스 (연출)'], ['kkoomi', '커피 브레이크 (연출)']], desc: '대기 중인 직원이 쉬어 가는 카페입니다.' },
  residence: { name: '기숙사', en: 'Staff Residence', accent: '#7A6BD0', tags: ['휴게', '교대', '비상 대기'], rooms: [['mungchi', '대기 휴게 (연출)']], desc: '교대 근무와 비상 대기를 위한 휴게 공간입니다.' },
  lifehouse: { name: 'Life House', en: 'Life House', accent: '#2FA3A8', tags: ['대표 전용', '개인 기록', '비공개'], rooms: [['buffett', '기록 정리 (연출)']], desc: '대표님의 개인 기록을 위한 비공개 공간입니다. 이 화면에는 어떤 개인 정보도 담지 않습니다.' }
});

/** 건물 패널의 공통 메뉴 4개(모든 건물 동일). */
export const BUILDING_MENUS = Object.freeze([
  Object.freeze({ id: 'work', label: '업무', hint: '진행 · 승인 · 완료 · 마감' }),
  Object.freeze({ id: 'reports', label: '보고', hint: '최근 보고 · 결과물' }),
  Object.freeze({ id: 'performance', label: '실적', hint: 'KPI · 원본 데이터 연결 상태' }),
  Object.freeze({ id: 'directive', label: '지시', hint: '해당 부서 업무 지시' })
]);

const STAFF_BY_ID = new Map(STAFF_MAP.map(entry => [entry.contractId, entry]));

/** 상주(홈) 직원 — STAFF_MAP.buildingId 그대로. */
export function homeStaffOf(buildingId) {
  return STAFF_MAP.filter(entry => entry.buildingId === buildingId).map(entry => ({
    staffId: entry.contractId,
    name: entry.name,
    role: entry.role,
    department: entry.department,
    kind: entry.kind,
    executable: isDirectiveConnected(entry.contractId),
    connected: isDirectiveConnected(entry.contractId)
  }));
}

/**
 * 건물 → 부서 자동 선택.
 *  - 상주 실행 직원이 있으면 그 직원의 부서(중복 제거)를 지시 대상으로 삼습니다.
 *  - 상주 직원이 없으면 부서를 **지어내지 않고** `none` 으로 둡니다. 화면은 '전체 지시'만 제안합니다.
 *  - 호출자가 `departmentRouting` 을 주면 그 값을 우선합니다(포로리 쪽 확정 라우팅).
 */
export function directiveTargetOf(buildingId, departmentRouting = null) {
  const override = departmentRouting && departmentRouting[buildingId];
  if (override) {
    return Array.isArray(override)
      ? { kind: 'department', departments: [...override], source: 'caller_routing' }
      : { kind: 'department', departments: [String(override)], source: 'caller_routing' };
  }
  const departments = [...new Set(homeStaffOf(buildingId).filter(s => s.executable).map(s => s.department))];
  if (departments.length > 0) return { kind: 'department', departments, source: 'staff_mapping' };
  const anyStaff = homeStaffOf(buildingId);
  if (anyStaff.length > 0) {
    // 예약(자문)·화면 전용 직원만 있는 건물 — 업무를 배정할 수 없습니다.
    return { kind: 'none', departments: [], staffIds: [], source: 'no_executable_staff', reason: 'NO_EXECUTABLE_STAFF' };
  }
  return { kind: 'none', departments: [], staffIds: [], source: 'no_resident_staff', reason: 'NO_RESIDENT_STAFF' };
}

/** 카탈로그 10개 — 계약 순서(buildingIds) 그대로. */
export function listBuildings({ departmentRouting = null } = {}) {
  return BUILDING_MAP.map(entry => {
    const copy = SCENE_BUILDING_COPY[entry.contractId];
    const performance = buildingPerformanceLink(entry.contractId);
    const residents = homeStaffOf(entry.contractId);
    return Object.freeze({
      id: entry.contractId,
      sceneId: entry.sceneId,
      zone: entry.zone,
      name: copy.name,
      en: copy.en,
      accent: copy.accent,
      description: copy.desc,
      tags: [...copy.tags],
      rooms: copy.rooms.map(([staffId, room]) => ({
        staffId,
        name: STAFF_BY_ID.get(staffId)?.name ?? null,
        room,
        acting: /\(연출\)/.test(room)
      })),
      residents,
      performance,
      // 카페·기숙사는 업무 KPI 를 붙이지 않습니다(계약: NO_PERFORMANCE_LINK).
      performanceApplicable: performance === 'CONNECTED',
      dataModules: [...(BUILDING_MODULES[entry.contractId] ?? [])],
      menus: BUILDING_MENUS.map(menu => ({ ...menu })),
      directive: directiveTargetOf(entry.contractId, departmentRouting),
      isPrivateArea: ['lifehouse', 'investment', 'revenue', 'mandalart'].includes(entry.contractId)
    });
  });
}

export function buildingById(buildingId, options = {}) {
  const found = listBuildings(options).find(entry => entry.id === buildingId);
  return found ?? null;
}

/** 전체 건물 이름·부서 요약(검색·라우팅용, 값 없음). */
export function buildingIndex(options = {}) {
  return listBuildings(options).map(entry => ({
    id: entry.id,
    name: entry.name,
    zone: entry.zone,
    residents: entry.residents.map(s => s.name),
    departments: entry.directive.departments ?? []
  }));
}
