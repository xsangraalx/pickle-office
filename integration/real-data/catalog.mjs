/**
 * FINAL-G02 | 실제 데이터 연결 대상 카탈로그
 *
 * 10개 연결 대상이 **어떤 계약 소스로 들어가고**, **어느 건물에 붙고**,
 * **어떤 읽기 전용 호출로 읽히는지**를 한 곳에서 정의합니다.
 *
 * 이 파일에는 시트 ID·문서 ID·이메일·금액이 없습니다. 실제 ID 는
 * `private-data/real-sources.json`(저장소 밖, .gitignore) 또는 환경변수로만 들어옵니다.
 * 그래서 이 카탈로그는 공개 저장소에 그대로 둘 수 있습니다.
 *
 * 상태 어휘는 공통 계약(`contracts/shared-contract.mjs`)의 연결 상태 4개만 씁니다.
 *   connected · partial · error · not_connected
 * `unknown`·`schema_mismatch` 같은 새 상태를 만들지 않습니다(사유는 reason 코드로 남깁니다).
 */

import { BUILDING_IDS } from '../../contracts/shared-contract.mjs';

export const SCHEMA_VERSION = '1.0.0';
export const TASK_ID = 'FINAL-G02';

/** 공통 계약의 연결 상태 4개. 새 값을 만들지 않습니다. */
export const CONNECTION_STATUS = Object.freeze({
  CONNECTED: 'connected',
  PARTIAL: 'partial',
  ERROR: 'error',
  NOT_CONNECTED: 'not_connected'
});

/** 사유 코드 — 고정 목록. 화면·로그에 원문 메시지를 흘리지 않습니다. */
export const REASON = Object.freeze({
  OK: 'OK',
  PARTIAL_TABS: 'PARTIAL_TABS',
  SOURCE_NOT_CONFIGURED: 'SOURCE_NOT_CONFIGURED',
  ACCESS_DENIED: 'ACCESS_DENIED',
  RATE_LIMITED: 'RATE_LIMITED',
  NETWORK_ERROR: 'NETWORK_ERROR',
  INVALID_RESPONSE: 'INVALID_RESPONSE',
  TIMEOUT: 'TIMEOUT',
  SOURCE_NOT_FOUND: 'SOURCE_NOT_FOUND',
  HEADER_MISMATCH: 'HEADER_MISMATCH',
  INVALID_LEGACY_RANGE: 'INVALID_LEGACY_RANGE',
  MODULE_REJECTED: 'MODULE_REJECTED',
  CONTRACT_FIELDS_MISSING: 'CONTRACT_FIELDS_MISSING',
  PROVIDER_UNAVAILABLE: 'PROVIDER_UNAVAILABLE',
  PRIVATE_TRANSPORT_PENDING: 'PRIVATE_TRANSPORT_PENDING',
  /** `gog` 출력 캡처 한도를 넘은 응답(범위가 너무 넓음) — 레이트 리밋과 구분합니다. */
  RESPONSE_TOO_LARGE: 'RESPONSE_TOO_LARGE'
});

/**
 * 대상 10개.
 *  - `contractSource`: `modules/data/village-bridge.mjs` 의 소스 ID 중 이 대상이 채우는 것.
 *    `null` 이면 브리지 소스가 아니라 **연결 현황 보고서에만** 나타납니다
 *    (값을 넣을 계약 자리가 아직 없는 대상 — 새 지표를 만들지 않기 위함).
 *  - `buildingIds`: 계약 건물 ID 10개 중 이 대상이 붙는 곳.
 *  - `reader`: `adapters/` 의 읽기 함수 이름.
 */
export const TARGETS = Object.freeze([
  {
    id: 'google_calendar',
    name: '구글 캘린더·통합 일정',
    contractSource: null,
    buildingIds: ['hq', 'meeting'],
    reader: 'readCalendar',
    note: 'DATA-01 기본 소스에 없는 신규 수집 대상. 계약에 일정 지표가 없어 값은 보고서에만 둡니다.'
  },
  {
    id: 'crm_dashboard',
    name: '[메인] CRM 대시보드',
    contractSource: 'crm',
    buildingIds: ['revenue'],
    reader: 'readCrm',
    note: 'DATA-04 파서(normalizeLinks·normalizeSales·aggregateSales)를 그대로 사용합니다.'
  },
  {
    id: 'blog_automation',
    name: '뷰티·리빙 블로그 자동화 시트',
    contractSource: 'blog',
    buildingIds: ['automation'],
    reader: 'readBlog',
    note: 'DATA-03 normalizeBlogAccount 를 그대로 사용합니다(뷰티·리빙 두 시트).'
  },
  {
    id: 'education_blog_automation',
    name: 'CRM 교육 블로그 자동화 시트',
    contractSource: null,
    buildingIds: ['automation'],
    reader: 'readEducation',
    note: '교육 CRM — 공통 계약에 교육 소스 자리가 없어 automation 건물의 영역 확장(integration 계층)으로만 넘깁니다. 수익은 crm 소스에서만 집계합니다.'
  },
  {
    id: 'revenue_overview',
    name: '전체 수익현황',
    contractSource: 'revenue',
    buildingIds: ['revenue'],
    reader: 'readRevenue',
    note: 'DATA-05 normalizeLedger(2027 원장)·normalizeLegacy(2026 기록) 를 그대로 사용합니다.'
  },
  {
    id: 'mandalart_2027',
    name: '2027 만다라트 64개 목표·버킷 40개',
    contractSource: 'mandalart',
    buildingIds: ['lifehouse'],
    reader: 'readMandalart',
    note: 'DATA-06 계약(목표값·단위·판정기준·수식·버킷 링크)이 시트에 없어 구조만 검증합니다.'
  },
  {
    id: 'roadmap_kpi',
    name: '실행 로드맵·KPI 관리',
    contractSource: 'kpi',
    buildingIds: ['hq', 'meeting'],
    reader: 'readKpi',
    note: 'DATA-07 계획 레코드 계약과 시트 표가 달라 정의·로드맵만 검증합니다.'
  },
  {
    id: 'learning_hub',
    name: 'AI Learning Hub',
    contractSource: 'learning',
    buildingIds: ['learning'],
    reader: 'readLearning',
    note: 'DATA-08. 정적 허브(문서)는 확인 가능, 학습 세션 원천은 아직 없습니다.'
  },
  {
    id: 'investment_holdings',
    name: '주식 보유현황·수익률',
    contractSource: 'investment',
    buildingIds: ['investment'],
    reader: 'readInvestment',
    note: 'integration/investment-center/schema.mjs 의 parseSheet 를 그대로 사용합니다.'
  },
  {
    id: 'work_resources',
    name: '업무별 드라이브·노션·시트·GitHub 원본 링크',
    contractSource: null,
    buildingIds: ['hq'],
    reader: 'readResources',
    note: '링크 규칙은 integration/functional-upgrade/tasks/result-links.mjs. 읽기 가능 여부만 확인합니다.'
  },
  {
    id: 'building_performance',
    name: '건물별 실제 업무·성과 데이터',
    contractSource: null,
    buildingIds: [...BUILDING_IDS],
    reader: 'readBuildings',
    note: '파생 대상 — 위 소스가 붙은 건물만 값이 생깁니다. 새 지표를 만들지 않습니다.'
  }
]);

export const TARGET_IDS = Object.freeze(TARGETS.map(target => target.id));
export const CONTRACT_SOURCES = Object.freeze(
  TARGETS.map(target => target.contractSource).filter(Boolean)
);

/**
 * 읽기 계획 — 대상별로 필요한 스프레드시트 키와 범위.
 * `sheet`: `sources` 설정에서 찾을 논리 이름. `range` 는 A1 표기.
 * `optional: true` 인 탭이 없으면 대상은 partial 이 됩니다(값을 만들지 않음).
 */
export const READ_PLAN = Object.freeze({
  blog_automation: Object.freeze({
    beauty: Object.freeze([
      { sheet: 'beauty_blog', tab: '콘텐츠관리', range: "'콘텐츠관리'!A1:AD400" },
      { sheet: 'beauty_blog', tab: '운영 검수', range: "'운영 검수'!A1:J400", optional: true },
      { sheet: 'beauty_blog', tab: '오늘 발행 후보', range: "'오늘 발행 후보'!A1:M200", optional: true },
      { sheet: 'beauty_blog', tab: '키워드챌린지 순위', range: "'키워드챌린지 순위'!A1:H2000", optional: true },
      { sheet: 'beauty_blog', tab: '발행 추천', range: "'발행 추천'!A1:M2000", optional: true }
    ]),
    living: Object.freeze([
      { sheet: 'living_blog', tab: '콘텐츠관리', range: "'콘텐츠관리'!A1:AD400" },
      { sheet: 'living_blog', tab: '운영 검수', range: "'운영 검수'!A1:J400", optional: true },
      { sheet: 'living_blog', tab: '오늘 발행 후보', range: "'오늘 발행 후보'!A1:M200", optional: true },
      { sheet: 'living_blog', tab: '리빙키챌 순위', range: "'리빙키챌 순위'!A1:H2000", optional: true },
      { sheet: 'living_blog', tab: '리빙키챌 발행추천', range: "'리빙키챌 발행추천'!A1:N2000", optional: true }
    ])
  }),
  crm_dashboard: Object.freeze([
    { sheet: 'crm_dashboard', tab: 'CRM링크', range: "'CRM링크'!A1:N2000" },
    { sheet: 'beauty_blog', tab: 'CRM 판매 실적_뷰티', range: "'CRM 판매 실적_뷰티'!A1:K1200", optional: true },
    { sheet: 'living_blog', tab: 'CRM 판매 실적_리빙', range: "'CRM 판매 실적_리빙'!A1:K900", optional: true }
  ]),
  education_blog_automation: Object.freeze([
    { sheet: 'education_crm', tab: '콘텐츠관리', range: "'콘텐츠관리'!A1:AD600" },
    { sheet: 'education_crm', tab: '키워드관리', range: "'키워드관리'!A1:Z1000", optional: true },
    { sheet: 'education_crm', tab: '운영가이드', range: "'운영가이드'!A1:Z300", optional: true },
    { sheet: 'education_crm', tab: '이미지라이브러리', range: "'이미지라이브러리'!A1:Z500", optional: true }
  ]),
  revenue_overview: Object.freeze([
    { sheet: 'mandalart', tab: '2027 전체 수익현황', range: "'2027 전체 수익현황'!A125:G700", required: true },
    { sheet: 'mandalart', tab: '전체 수익현황', range: "'전체 수익현황'!A1:N38", optional: true }
  ]),
  mandalart_2027: Object.freeze([
    { sheet: 'mandalart', tab: '2027 만다라트', range: "'2027 만다라트'!A1:J12", required: true }
  ]),
  roadmap_kpi: Object.freeze([
    { sheet: 'mandalart', tab: '2027 실행 로드맵', range: "'2027 실행 로드맵'!A1:J120", required: true },
    { sheet: 'mandalart', tab: '2027 KPI 관리', range: "'2027 KPI 관리'!A1:L40", optional: true }
  ]),
  investment_holdings: Object.freeze([
    { sheet: 'mandalart', tab: '주식수익률', range: "'주식수익률'!A1:AC200", required: true }
  ])
});

/** 설정이 있어야 하는 스프레드시트 논리 이름. */
export const SHEET_KEYS = Object.freeze([
  'beauty_blog',
  'living_blog',
  'crm_dashboard',
  'education_crm',
  'mandalart',
  'roadmap_90d'
]);

/** 환경변수 이름 — 저장소에 ID 를 적지 않기 위한 창구. */
export const SHEET_ENV = Object.freeze({
  beauty_blog: 'RD_SHEET_BEAUTY_BLOG',
  living_blog: 'RD_SHEET_LIVING_BLOG',
  crm_dashboard: 'RD_SHEET_CRM_DASHBOARD',
  education_crm: 'RD_SHEET_EDUCATION_CRM',
  mandalart: 'RD_SHEET_MANDALART',
  roadmap_90d: 'RD_SHEET_ROADMAP_90D'
});

/** 대상 메타데이터 조회. 모르는 ID 는 null(새 대상을 만들지 않음). */
export function targetOf(id) {
  return TARGETS.find(target => target.id === id) ?? null;
}

/** 대상 → 브리지 소스 ID. 계약 자리가 없는 대상은 null. */
export function contractSourceOf(id) {
  return targetOf(id)?.contractSource ?? null;
}

/** 건물 ID 로 대상 역조회(건물별 성과 계산용). */
export function targetsForBuilding(buildingId) {
  return TARGETS.filter(target => target.buildingIds.includes(buildingId));
}

export function assertCatalogIntegrity() {
  const problems = [];
  const seen = new Set();
  for (const target of TARGETS) {
    if (seen.has(target.id)) problems.push({ code: 'DUPLICATE_TARGET_ID', id: target.id });
    seen.add(target.id);
    for (const buildingId of target.buildingIds) {
      if (!BUILDING_IDS.includes(buildingId)) {
        problems.push({ code: 'UNKNOWN_BUILDING_ID', id: target.id, buildingId });
      }
    }
  }
  for (const contractSource of CONTRACT_SOURCES) {
    if (!['blog', 'crm', 'revenue', 'mandalart', 'kpi', 'learning', 'investment'].includes(contractSource)) {
      problems.push({ code: 'UNKNOWN_CONTRACT_SOURCE', contractSource });
    }
  }
  return Object.freeze({ ok: problems.length === 0, problems, counts: { targets: TARGETS.length, contractSources: CONTRACT_SOURCES.length } });
}
