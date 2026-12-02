/**
 * FINAL-G02 추가 | automation 건물의 영역 확장 (뷰티·리빙 + 교육 CRM)
 *
 * 자동화 스튜디오(`automation`) 한 건물 안에서 기존 뷰티·리빙 영역과
 * 교육 CRM 영역을 **나란히** 보여 주기 위한 읽기 전용 뷰입니다.
 *
 * - 새 건물을 만들지 않습니다(공통 계약 건물 ID 10개 그대로).
 * - 공통 계약·꼬미 DATA 모듈은 고치지 않습니다. 브리지가 이미 만들어 준
 *   `automation` 연결 상태를 받아 영역만 나눕니다.
 * - 교육 영역의 수익은 여기서 합산하지 않습니다(`revenueSource: 'crm'`).
 */

import { CONNECTION_STATUS } from '../catalog.mjs';

export const AUTOMATION_BUILDING_ID = 'automation';

export const AUTOMATION_AREA = Object.freeze({
  BEAUTY_LIVING: 'beauty_living',
  EDUCATION: 'education_crm'
});

export const AUTOMATION_AREA_LABEL = Object.freeze({
  [AUTOMATION_AREA.BEAUTY_LIVING]: '뷰티·리빙 블로그',
  [AUTOMATION_AREA.EDUCATION]: '교육 CRM'
});

const contractStatus = value =>
  Object.values(CONNECTION_STATUS).includes(value) ? value : CONNECTION_STATUS.NOT_CONNECTED;

/** 뷰티·리빙 영역 — 브리지가 이미 만든 블로그 리포트 요약만 옮깁니다. */
function beautyLivingArea(blogReport) {
  if (!blogReport) {
    return {
      areaId: AUTOMATION_AREA.BEAUTY_LIVING,
      label: AUTOMATION_AREA_LABEL[AUTOMATION_AREA.BEAUTY_LIVING],
      sourceId: 'blog',
      status: CONNECTION_STATUS.NOT_CONNECTED,
      accounts: [],
      totals: null
    };
  }
  return {
    areaId: AUTOMATION_AREA.BEAUTY_LIVING,
    label: AUTOMATION_AREA_LABEL[AUTOMATION_AREA.BEAUTY_LIVING],
    sourceId: 'blog',
    status: contractStatus(blogReport.status),
    accounts: Object.keys(blogReport.accounts ?? {}),
    totals: blogReport.totals ? {
      totalContent: blogReport.totals.totalContent ?? null,
      published: blogReport.totals.published ?? null,
      unpublished: blogReport.totals.unpublished ?? null
    } : null
  };
}

/** 교육 CRM 영역 — 교육 리포트의 개수·제휴사 현황만 옮깁니다(금액 없음). */
function educationArea(educationReport) {
  if (!educationReport) {
    return {
      areaId: AUTOMATION_AREA.EDUCATION,
      label: AUTOMATION_AREA_LABEL[AUTOMATION_AREA.EDUCATION],
      sourceId: 'education_blog_automation',
      status: CONNECTION_STATUS.NOT_CONNECTED,
      affiliates: [],
      content: null,
      keywords: null,
      guides: null,
      images: null,
      revenue: { excluded: true, revenueSource: 'crm' }
    };
  }
  return {
    areaId: AUTOMATION_AREA.EDUCATION,
    label: AUTOMATION_AREA_LABEL[AUTOMATION_AREA.EDUCATION],
    sourceId: educationReport.sourceId,
    status: contractStatus(educationReport.status),
    tabs: educationReport.tabs ?? null,
    affiliates: (educationReport.affiliates ?? []).map(item => ({
      key: item.key,
      label: item.label,
      unmapped: item.unmapped,
      contentRows: item.contentRows,
      published: item.published,
      reviewPending: item.reviewPending,
      keywordRows: item.keywordRows,
      imageRows: item.imageRows
    })),
    content: educationReport.content ? {
      rows: educationReport.content.rows,
      byStage: educationReport.content.byStage,
      byStatus: educationReport.content.byStatus,
      byAccount: educationReport.content.byAccount,
      review: {
        columnCount: educationReport.content.review.columnCount,
        fullyDone: educationReport.content.review.fullyDone,
        anyPending: educationReport.content.review.anyPending
      },
      publish: educationReport.content.publish
    } : null,
    keywords: educationReport.keywords ? {
      rows: educationReport.keywords.rows,
      byType: educationReport.keywords.byType,
      byPriority: educationReport.keywords.byPriority,
      byValidation: educationReport.keywords.byValidation
    } : null,
    guides: educationReport.guides ?? null,
    images: educationReport.images ? {
      rows: educationReport.images.rows,
      byType: educationReport.images.byType,
      byUsage: educationReport.images.byUsage
    } : null,
    revenue: educationReport.revenue ?? { excluded: true, revenueSource: 'crm' }
  };
}

/**
 * automation 건물 영역 뷰.
 *
 * @param {object} input
 * @param {string} [input.buildingId]        기본 `automation`. 다른 건물 ID 는 null(새 건물 금지).
 * @param {object|null} [input.connection]   브리지 `buildingData('automation')` 의 connection
 * @param {object|null} [input.blogReport]   DATA-03 결과(뷰티·리빙)
 * @param {object|null} [input.educationReport] 교육 CRM 리포트
 */
export function buildAutomationAreaView({
  buildingId = AUTOMATION_BUILDING_ID,
  connection = null,
  blogReport = null,
  educationReport = null
} = {}) {
  if (buildingId !== AUTOMATION_BUILDING_ID) return null;

  const areas = [beautyLivingArea(blogReport), educationArea(educationReport)];
  const connectedAreas = areas.filter(area => area.status === CONNECTION_STATUS.CONNECTED).length;

  return {
    buildingId: AUTOMATION_BUILDING_ID,
    audience: 'private',
    layout: 'areas',
    connection: connection
      ? {
        state: contractStatus(connection.state),
        freshness: connection.freshness ?? null,
        sources: (connection.sources ?? []).map(source => ({
          id: source.id,
          status: source.status,
          freshness: source.freshness
        }))
      }
      : null,
    areas,
    areaIds: areas.map(area => area.areaId),
    status: connectedAreas === 0
      ? CONNECTION_STATUS.NOT_CONNECTED
      : connectedAreas === areas.length ? CONNECTION_STATUS.CONNECTED : CONNECTION_STATUS.PARTIAL,
    revenuePolicy: {
      educationRevenueExcluded: true,
      revenueSource: 'crm',
      doubleCounted: false
    }
  };
}
