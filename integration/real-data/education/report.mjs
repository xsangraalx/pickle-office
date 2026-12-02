/**
 * FINAL-G02 추가 | 교육 CRM 집계 (원고·콘텐츠·키워드·발행 현황)
 *
 * 원칙
 *  - 원본 시트는 읽기만 합니다. 구조·데이터를 바꾸지 않습니다.
 *  - 새 계산식을 만들지 않습니다: 원본 칸 값을 **세어서** 상태별·제휴사별로 묶습니다.
 *  - 모르는 값은 버리지 않습니다. 상태는 `byStatus`(원문), 단계는 `byStage`(흐름)에 함께 남습니다.
 *  - **수익은 이 리포트에서 집계하지 않습니다.** 실제 수익은 `[메인] CRM 대시보드`(`crm` 소스)에서만
 *    집계하고, 이 리포트는 `revenue.excluded: true` / `revenue.revenueSource: 'crm'` 으로 명시합니다.
 *  - 행 제목·키워드 원문은 리포트에 넣지 않고 개수만 남깁니다(비공개 산출물이라도 노출면을 줄임).
 */

import { CONNECTION_STATUS, REASON } from '../catalog.mjs';
import {
  cellText,
  contentRoles,
  keywordRoles,
  imageRoles,
  guideRoles,
  stageOf,
  reviewStateOf,
  countBy,
  emptyStageCounts,
  addStage,
  REVIEW_STATE,
  STAGE
} from './columns.mjs';
import {
  resolveAffiliates,
  affiliateByContentId,
  assignByRules,
  UNASSIGNED_LABEL,
  UNASSIGNED_KEY
} from './affiliates.mjs';

export const EDUCATION_SCHEMA_VERSION = '1.0.0';
export const EDUCATION_SOURCE_ID = 'education_blog_automation';

/** 교육 CRM 시트의 고정 탭 이름(지시서 기준). 새 탭이 생겨도 이 네 개만 읽습니다. */
export const EDUCATION_TABS = Object.freeze({
  content: '콘텐츠관리',
  keywords: '키워드관리',
  guides: '운영가이드',
  images: '이미지라이브러리'
});

/** 탭별 읽기 범위. 본문 열이 길어 600행까지만 읽습니다(원본은 그대로). */
export const EDUCATION_TAB_RANGES = Object.freeze({
  content: "'콘텐츠관리'!A1:AD600",
  keywords: "'키워드관리'!A1:Z1000",
  guides: "'운영가이드'!A1:Z300",
  images: "'이미지라이브러리'!A1:Z500"
});

/**
 * 수익 중복 방지 정책 — 값이 아니라 규칙입니다.
 * 교육 CRM 은 콘텐츠 현황만 세고, 금액은 `crm` 소스 한 곳에서만 집계합니다.
 */
export const REVENUE_POLICY = Object.freeze({
  excluded: true,
  revenueSource: 'crm',
  doubleCounted: false,
  basis: '원고·콘텐츠·키워드·발행 현황만 집계',
  note: '교육 CRM 시트에는 금액을 집계하지 않습니다. 실제 수익은 [메인] CRM 대시보드(crm 소스)에서만 셉니다.'
});

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function dataRows(table) {
  if (!Array.isArray(table) || table.length === 0) return [];
  const rows = table.slice(1).filter(row => Array.isArray(row) && row.some(cell => cellText(cell) !== ''));
  return rows;
}

function countNonEmpty(rows, index) {
  if (!Number.isInteger(index) || index < 0) return 0;
  return rows.filter(row => cellText(row[index]) !== '').length;
}

/** 단계 분포를 단계별로 세고, 같은 기준으로 계정·제휴사에도 나눕니다. */
function stageBreakdown(rows, statusIndex) {
  const stages = emptyStageCounts();
  const statuses = {};
  for (const row of rows) {
    const raw = statusIndex >= 0 ? row[statusIndex] : '';
    addStage(stages, stageOf(raw));
    const label = cellText(raw) || '(미기입)';
    statuses[label] = (statuses[label] ?? 0) + 1;
  }
  return { stages, statuses };
}

function groupRows(rows, index, labelFor) {
  const groups = new Map();
  rows.forEach((row, index_) => {
    const raw = index >= 0 ? cellText(row[index]) : '';
    const key = raw || '(미기입)';
    if (!groups.has(key)) groups.set(key, { key, label: labelFor ? labelFor(key) : key, rows: [] });
    groups.get(key).rows.push(index_);
  });
  return [...groups.values()];
}

function reviewSummary(rows, reviewColumns) {
  const columns = reviewColumns.map(column => {
    const counts = { name: column.name, done: 0, pending: 0, empty: 0, other: 0 };
    for (const row of rows) {
      const state = reviewStateOf(row[column.index]);
      counts[state] += 1;
    }
    return counts;
  });
  const fullyDone = rows.filter(row =>
    reviewColumns.length > 0 && reviewColumns.every(column => reviewStateOf(row[column.index]) === REVIEW_STATE.DONE)
  ).length;
  const anyPending = rows.filter(row => reviewColumns.some(column => reviewStateOf(row[column.index]) === REVIEW_STATE.PENDING)).length;
  return { columns, fullyDone, anyPending, columnCount: reviewColumns.length };
}

/** 교육 CRM 시트 4탭 → 리포트. 값이 없는 탭은 `null` 로 남기고 0 으로 채우지 않습니다. */
export function buildEducationReport({ tables = {}, config = null, now = Date.now() } = {}) {
  const fetchedAt = new Date(now).toISOString();
  const issues = [];
  const loaded = Object.keys(EDUCATION_TABS).filter(key => Array.isArray(tables[key]));

  /* ---- 콘텐츠관리 ---------------------------------------------------- */
  const contentHeader = Array.isArray(tables.content) ? tables.content[0] : null;
  const contentRows = dataRows(tables.content);
  const contentRole = contentRoles(contentHeader ?? []);
  const affiliate = resolveAffiliates({
    headers: contentHeader ?? [],
    rows: contentRows,
    config,
    roles: contentRole
  });

  let content = null;
  if (contentHeader) {
    if (contentRole.contentId < 0) issues.push({ code: REASON.HEADER_MISMATCH, tab: EDUCATION_TABS.content, field: '콘텐츠 ID' });
    if (contentRole.status < 0) issues.push({ code: REASON.HEADER_MISMATCH, tab: EDUCATION_TABS.content, field: '발행 상태' });

    const ids = contentRole.contentId >= 0
      ? contentRows.map(row => cellText(row[contentRole.contentId])).filter(Boolean)
      : [];
    const uniqueIds = new Set(ids);
    const stage = stageBreakdown(contentRows, contentRole.status);

    const byAccount = groupRows(contentRows, contentRole.account).map(group => {
      const rows = group.rows.map(index => contentRows[index]);
      const breakdown = stageBreakdown(rows, contentRole.status);
      return { account: group.key, rows: rows.length, byStage: breakdown.stages, byStatus: breakdown.statuses };
    });

    const byAffiliate = affiliate.groups.map(group => {
      const rows = group.rows.map(index => contentRows[index]);
      const breakdown = stageBreakdown(rows, contentRole.status);
      const pendingReview = rows.filter(row =>
        contentRole.reviewColumns.some(column => reviewStateOf(row[column.index]) === REVIEW_STATE.PENDING)
      ).length;
      return {
        key: group.key,
        label: group.label,
        unmapped: group.unmapped,
        rows: rows.length,
        byStage: breakdown.stages,
        byStatus: breakdown.statuses,
        published: breakdown.stages[STAGE.PUBLISHED] ?? 0,
        reviewPending: pendingReview
      };
    });

    content = {
      rows: contentRows.length,
      validRows: ids.length,
      missingIdRows: contentRows.length - ids.length,
      duplicateIdCount: ids.length - uniqueIds.size,
      byStatus: stage.statuses,
      byStage: stage.stages,
      byAccount,
      byAffiliate,
      byContentType: countBy(contentRows, contentRole.contentType),
      review: reviewSummary(contentRows, contentRole.reviewColumns),
      publish: {
        withUrl: countNonEmpty(contentRows, contentRole.publishUrl),
        withActualDate: countNonEmpty(contentRows, contentRole.publishActualDate),
        scheduled: countNonEmpty(contentRows, contentRole.publishPlanDate)
      }
    };
  }

  /* ---- 키워드관리 ---------------------------------------------------- */
  const keywordHeader = Array.isArray(tables.keywords) ? tables.keywords[0] : null;
  const keywordRows = dataRows(tables.keywords);
  const keywordRole = keywordRoles(keywordHeader ?? []);
  const contentAffiliate = affiliateByContentId(contentHeader ?? [], contentRows, config, contentRole);

  let keywords = null;
  if (keywordHeader) {
    if (keywordRole.keyword < 0) issues.push({ code: REASON.HEADER_MISMATCH, tab: EDUCATION_TABS.keywords, field: '키워드', optional: true });
    const keywordAssignments = keywordRows.map(row => {
      const id = keywordRole.contentId >= 0 ? cellText(row[keywordRole.contentId]) : '';
      const viaContent = id ? contentAffiliate.map.get(id) : null;
      if (viaContent) return { key: viaContent.key, label: viaContent.label };
      const viaRule = assignByRules({ headers: keywordHeader, row, config, roles: keywordRole });
      return viaRule ?? { key: UNASSIGNED_KEY, label: UNASSIGNED_LABEL };
    });
    const byAffiliateMap = new Map();
    keywordAssignments.forEach((assignment, index) => {
      const entry = byAffiliateMap.get(assignment.key) ?? { key: assignment.key, label: assignment.label, rows: 0 };
      entry.rows += 1;
      byAffiliateMap.set(assignment.key, entry);
      void index;
    });

    keywords = {
      rows: keywordRows.length,
      withContentId: countNonEmpty(keywordRows, keywordRole.contentId),
      byType: countBy(keywordRows, keywordRole.keywordType),
      byPriority: countBy(keywordRows, keywordRole.priority),
      byValidation: countBy(keywordRows, keywordRole.validation),
      byAccount: countBy(keywordRows, keywordRole.account),
      byAffiliate: [...byAffiliateMap.values()]
    };
  }

  /* ---- 운영가이드 ---------------------------------------------------- */
  const guideHeader = Array.isArray(tables.guides) ? tables.guides[0] : null;
  const guideRows = dataRows(tables.guides);
  const guideRole = guideRoles(guideHeader ?? []);
  let guides = null;
  if (guideHeader) {
    const sections = new Set();
    let filled = 0;
    for (const row of guideRows) {
      const section = guideRole.section >= 0 ? cellText(row[guideRole.section]) : '';
      const body = guideRole.body >= 0 ? cellText(row[guideRole.body]) : '';
      if (section === '' && body === '') continue;
      filled += 1;
      if (section !== '') sections.add(section);
    }
    guides = { rows: guideRows.length, filled, empty: guideRows.length - filled, sections: sections.size };
  }

  /* ---- 이미지라이브러리 ---------------------------------------------- */
  const imageHeader = Array.isArray(tables.images) ? tables.images[0] : null;
  const imageRows = dataRows(tables.images);
  const imageRole = imageRoles(imageHeader ?? []);
  let images = null;
  if (imageHeader) {
    const byAffiliateMap = new Map();
    imageRows.forEach(row => {
      const id = imageRole.contentId >= 0 ? cellText(row[imageRole.contentId]) : '';
      const assignment = (id ? contentAffiliate.map.get(id) : null) ?? { key: UNASSIGNED_KEY, label: UNASSIGNED_LABEL };
      const entry = byAffiliateMap.get(assignment.key) ?? { key: assignment.key, label: assignment.label, rows: 0 };
      entry.rows += 1;
      byAffiliateMap.set(assignment.key, entry);
    });
    images = {
      rows: imageRows.length,
      byType: countBy(imageRows, imageRole.imageType),
      byUsage: countBy(imageRows, imageRole.usage),
      byAffiliate: [...byAffiliateMap.values()]
    };
  }

  /* ---- 제휴사 요약 (모든 탭 공통) ------------------------------------ */
  const keywordCountByAffiliate = new Map(
    (keywords?.byAffiliate ?? []).map(item => [item.key, item.rows])
  );
  const imageCountByAffiliate = new Map(
    (images?.byAffiliate ?? []).map(item => [item.key, item.rows])
  );

  // 제휴 ID·할인코드·수당 조건은 저장소 밖 설정에서만 읽습니다(코드에 이름·금액 없음).
  const registry = Array.isArray(config?.affiliates) ? config.affiliates : [];
  const registryFor = group => registry.find(item =>
    (item.key && String(item.key).toUpperCase() === group.key) ||
    (item.label && item.label === group.label)
  ) ?? null;

  const affiliates = affiliate.groups
    .map(group => {
      const row = content?.byAffiliate.find(item => item.key === group.key) ?? null;
      const registered = registryFor(group);
      return {
        key: group.key,
        label: group.label,
        unmapped: group.unmapped,
        source: group.source,
        detectedBy: affiliate.source,
        configuredOnly: false,
        affiliateId: registered?.affiliateId ?? null,
        discountCode: registered?.discountCode ?? null,
        hasCommissionTerms: Number.isFinite(registered?.unitCommission),
        settlementCount: Array.isArray(registered?.settlements) ? registered.settlements.length : 0,
        contentRows: group.rows.length,
        published: row?.published ?? 0,
        reviewPending: row?.reviewPending ?? 0,
        keywordRows: keywordCountByAffiliate.get(group.key) ?? 0,
        imageRows: imageCountByAffiliate.get(group.key) ?? 0,
        byStage: row?.byStage ?? emptyStageCounts(),
        byStatus: row?.byStatus ?? {}
      };
    })
    .sort((a, b) => b.contentRows - a.contentRows || a.label.localeCompare(b.label));

  // 설정에만 있고 아직 시트에 행이 없는 제휴사도 "준비됨"으로 드러냅니다(값 0, configuredOnly).
  for (const item of registry) {
    const key = String(item.key ?? item.label ?? '').toUpperCase();
    const label = item.label ?? item.key ?? key;
    if (affiliates.some(affiliateItem => affiliateItem.key === key || affiliateItem.label === label)) continue;
    affiliates.push({
      key,
      label,
      unmapped: false,
      source: 'config',
      detectedBy: 'config',
      configuredOnly: true,
      affiliateId: item.affiliateId ?? null,
      discountCode: item.discountCode ?? null,
      hasCommissionTerms: Number.isFinite(item.unitCommission),
      settlementCount: Array.isArray(item.settlements) ? item.settlements.length : 0,
      contentRows: 0,
      published: 0,
      reviewPending: 0,
      keywordRows: 0,
      imageRows: 0,
      byStage: emptyStageCounts(),
      byStatus: {}
    });
  }

  const status = !contentHeader
    ? CONNECTION_STATUS.ERROR
    : loaded.length === Object.keys(EDUCATION_TABS).length
      ? CONNECTION_STATUS.CONNECTED
      : CONNECTION_STATUS.PARTIAL;

  return {
    schemaVersion: EDUCATION_SCHEMA_VERSION,
    sourceId: EDUCATION_SOURCE_ID,
    ok: status === CONNECTION_STATUS.CONNECTED,
    status,
    fetchedAt,
    // 마지막 수정 시각은 리더가 원본 파일 메타에서 채웁니다(없으면 null).
    dataAsOf: null,
    tabs: {
      loaded,
      missing: Object.keys(EDUCATION_TABS).filter(key => !loaded.includes(key)),
      content: contentHeader ? { rows: contentRows.length, columns: contentHeader.length } : null,
      keywords: keywordHeader ? { rows: keywordRows.length, columns: keywordHeader.length } : null,
      guides: guideHeader ? { rows: guideRows.length, columns: guideHeader.length } : null,
      images: imageHeader ? { rows: imageRows.length, columns: imageHeader.length } : null
    },
    revenue: REVENUE_POLICY,
    separation: {
      contentCounted: true,
      revenueCounted: false,
      revenueSource: 'crm',
      note: '원고 건수·발행 상태는 이 리포트에서, 실제 판매·수익은 crm 소스에서만 관리합니다.'
    },
    content,
    keywords,
    guides,
    images,
    affiliates,
    affiliateDetection: {
      source: affiliate.source,
      hasAffiliateColumn: contentRole.affiliate >= 0,
      ruleCount: Array.isArray(config?.affiliateRules) ? config.affiliateRules.length : 0
    },
    issues: [...issues, ...affiliate.issues]
  };
}

