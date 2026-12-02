/**
 * FINAL-G02 추가 | 수익 중복 집계 방지 검증
 *
 * 교육 CRM 시트는 원고·콘텐츠·키워드·발행 현황만 셉니다. 금액은 `crm` 소스
 * (`[메인] CRM 대시보드`)에서만 집계합니다. 이 파일은 그 약속이 실제 산출물에서
 * 지켜졌는지 **검사만** 합니다(값을 만들지 않음).
 *
 * 검사 항목
 *  - 교육 리포트가 `revenue.excluded: true` / `revenue.revenueSource: 'crm'` 을 밝히는가
 *  - 교육 리포트 어디에도 금액성 숫자가 섞이지 않았는가(키 이름 기준)
 *  - Office 스냅샷·적용 지표에 교육 출처 지표가 없는가(이중 합산 경로 차단)
 *  - automation 영역 뷰의 교육 영역도 같은 정책을 말하는가
 */

import { EDUCATION_SOURCE_ID } from './report.mjs';

export const REVENUE_GUARD_VERSION = '1.0.0';

const MONEY_KEY_PATTERN = /(revenue|sales|amount|commission|payout|income|price|krw|usd|금액|수익|매출|정산|수수료|판매가|요율)/i;

export function isEducationSourceId(value) {
  const text = String(value ?? '');
  return text === EDUCATION_SOURCE_ID || text.startsWith('education');
}

/** 금액성 키 아래에 숫자가 있는지 재귀로 봅니다(문자열 금액도 잡음). */
export function findMonetaryNumbers(value, path = '', found = []) {
  if (value === null || value === undefined) return found;
  if (typeof value === 'number' || typeof value === 'string') {
    const token = path.split('.').pop() ?? '';
    const numeric = typeof value === 'number' ? Number.isFinite(value) : /^-?\d[\d,.]*$/.test(String(value).trim());
    if (numeric && MONEY_KEY_PATTERN.test(token)) found.push(path);
    return found;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => findMonetaryNumbers(item, `${path}[${index}]`, found));
    return found;
  }
  if (typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      const next = path === '' ? key : `${path}.${key}`;
      // 정책 필드 자체(`revenue`, `revenueSource`)는 금액이 아니라 규칙입니다.
      if (key === 'revenue' && item !== null && typeof item === 'object') {
        findMonetaryNumbers(item, next, found);
        continue;
      }
      findMonetaryNumbers(item, next, found);
    }
  }
  return found;
}

function metricsOf(source) {
  if (Array.isArray(source)) return source;
  if (Array.isArray(source?.metrics)) return source.metrics;
  return [];
}

/**
 * 교육 CRM 이 수익을 이중 집계하지 않는지 검사합니다.
 *
 * @param {object} input
 * @param {object|null} [input.educationReport]
 * @param {Array} [input.officeMetrics]   Office 어댑터가 실제 적용한 지표(`listMetrics`)
 * @param {object|null} [input.officeSnapshot]  전달한 스냅샷(있으면 지표도 검사)
 * @param {object|null} [input.buildingAreas]   `buildAutomationAreaView` 결과
 * @returns {{ok: boolean, revenueSource: string, educationRevenueExcluded: boolean,
 *            doubleCounted: boolean, educationMetricCount: number,
 *            checks: Array<{id: string, ok: boolean, detail?: object}>}}
 */
export function verifyRevenueExclusion({
  educationReport = null,
  officeMetrics = [],
  officeSnapshot = null,
  buildingAreas = null
} = {}) {
  const checks = [];

  const reportRevenue = educationReport?.revenue ?? null;
  checks.push({
    id: 'EDUCATION_REVENUE_EXCLUDED',
    ok: reportRevenue?.excluded === true
  });
  checks.push({
    id: 'EDUCATION_REVENUE_SOURCE_CRM',
    ok: reportRevenue?.revenueSource === 'crm'
  });

  const monetary = educationReport ? findMonetaryNumbers(educationReport) : [];
  checks.push({
    id: 'EDUCATION_REPORT_HAS_NO_MONEY',
    ok: monetary.length === 0,
    detail: monetary.length === 0 ? undefined : { fields: monetary.slice(0, 10) }
  });

  const appliedMetrics = metricsOf(officeMetrics);
  const appliedEducation = appliedMetrics.filter(metric => isEducationSourceId(metric?.sourceId));
  checks.push({
    id: 'OFFICE_APPLIED_METRICS_EXCLUDE_EDUCATION',
    ok: appliedEducation.length === 0,
    detail: appliedEducation.length === 0 ? undefined : { count: appliedEducation.length }
  });

  const snapshotMetrics = metricsOf(officeSnapshot);
  const snapshotEducation = snapshotMetrics.filter(metric => isEducationSourceId(metric?.sourceId));
  checks.push({
    id: 'OFFICE_SNAPSHOT_EXCLUDES_EDUCATION',
    ok: snapshotEducation.length === 0,
    detail: snapshotEducation.length === 0 ? undefined : { count: snapshotEducation.length }
  });

  const educationArea = (buildingAreas?.areas ?? []).find(area => area.areaId === 'education_crm') ?? null;
  checks.push({
    id: 'AUTOMATION_AREA_EDUCATION_REVENUE_POLICY',
    ok: buildingAreas === null || (educationArea?.revenue?.excluded === true && educationArea?.revenue?.revenueSource === 'crm')
  });

  const ok = checks.every(check => check.ok);
  return {
    ok,
    revenueSource: 'crm',
    educationRevenueExcluded: reportRevenue?.excluded === true,
    doubleCounted: !ok,
    educationMetricCount: appliedEducation.length + snapshotEducation.length,
    checks
  };
}
