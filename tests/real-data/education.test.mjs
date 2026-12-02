import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SETTINGS, EDUCATION_CONTENT_TAB, EDUCATION_KEYWORD_TAB, EDUCATION_GUIDE_TAB, EDUCATION_IMAGE_TAB } from './fixtures.mjs';
import { buildEducationReport, EDUCATION_SOURCE_ID, EDUCATION_TABS, REVENUE_POLICY } from '../../integration/real-data/education/report.mjs';
import { resolveAffiliates, AFFILIATE_SOURCE } from '../../integration/real-data/education/affiliates.mjs';
import { buildAutomationAreaView, AUTOMATION_BUILDING_ID } from '../../integration/real-data/education/automation-area.mjs';
import { verifyRevenueExclusion, findMonetaryNumbers } from '../../integration/real-data/education/revenue-guard.mjs';
import { reconcileAffiliateRevenue } from '../../integration/real-data/education/reconciliation.mjs';
import { CONNECTION_STATUS } from '../../integration/real-data/catalog.mjs';

let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log('PASS', name); };
const clock = () => Date.parse('2026-12-02T09:00:00Z');

const TABLES = Object.freeze({
  content: EDUCATION_CONTENT_TAB,
  keywords: EDUCATION_KEYWORD_TAB,
  guides: EDUCATION_GUIDE_TAB,
  images: EDUCATION_IMAGE_TAB
});

/* ---- 집계 ---------------------------------------------------------- */

test('education report counts content, keywords, guides and images', () => {
  const report = buildEducationReport({ tables: TABLES, config: SETTINGS.education, now: clock() });
  assert.equal(report.sourceId, EDUCATION_SOURCE_ID);
  assert.equal(report.status, CONNECTION_STATUS.CONNECTED);
  assert.equal(report.content.rows, 5);
  assert.equal(report.content.byStage.planned, 1);
  assert.equal(report.content.byStage.review, 1);
  assert.equal(report.content.byStage.published, 1);
  assert.equal(report.content.byStage.drafting, 1);
  assert.equal(report.content.byStage.unspecified, 1);
  assert.deepEqual(report.content.byStatus, { 기획: 1, 검수필요: 1, 발행완료: 1, '(미기입)': 1, 원고작성: 1 });
  assert.equal(report.keywords.rows, 3);
  assert.deepEqual(report.keywords.byType, { 메인: 1, 확장: 2 });
  assert.equal(report.guides.filled, 3);
  assert.equal(report.guides.sections, 3);
  assert.equal(report.images.rows, 2);
});

test('review columns keep done/pending/empty apart', () => {
  const report = buildEducationReport({ tables: TABLES, config: SETTINGS.education, now: clock() });
  assert.equal(report.content.review.columnCount, 5);
  assert.equal(report.content.review.fullyDone, 1);
  assert.equal(report.content.review.anyPending, 2);
  const first = report.content.review.columns[0];
  assert.equal(first.done, 2);
  assert.equal(first.pending, 1);
  assert.equal(first.empty, 2);
});

test('unknown status is kept, not dropped', () => {
  const table = [
    ['콘텐츠 ID', '발행 상태'],
    ['SYNTH-1', 'SYNTH-알수없는상태'],
    ['SYNTH-2', '']
  ];
  const report = buildEducationReport({ tables: { content: table }, config: null, now: clock() });
  assert.equal(report.content.byStatus['SYNTH-알수없는상태'], 1);
  assert.equal(report.content.byStage.other, 1);
  assert.equal(report.content.byStage.unspecified, 1);
  assert.equal(report.tabs.missing.length, 3);
  assert.equal(report.status, CONNECTION_STATUS.PARTIAL);
});

/* ---- 제휴사 동적 확장 ---------------------------------------------- */

test('new affiliate in an affiliate column needs no code change', () => {
  const table = [
    ['콘텐츠 ID', '운영계정', '제휴사', '발행 상태'],
    ['SYNTH-1', 'SYNTH-a', 'SYNTH_NEW_AFFILIATE', '기획'],
    ['SYNTH-2', 'SYNTH-a', 'SYNTH_NEW_AFFILIATE', '발행완료'],
    ['SYNTH-3', 'SYNTH-b', 'SYNTH_OTHER_AFFILIATE', '검수필요']
  ];
  const report = buildEducationReport({ tables: { content: table }, config: null, now: clock() });
  assert.equal(report.affiliateDetection.hasAffiliateColumn, true);
  assert.equal(report.affiliateDetection.source, AFFILIATE_SOURCE.COLUMN);
  assert.deepEqual(report.affiliates.map(item => item.label).sort(), ['SYNTH_NEW_AFFILIATE', 'SYNTH_OTHER_AFFILIATE']);
  const first = report.affiliates.find(item => item.label === 'SYNTH_NEW_AFFILIATE');
  assert.equal(first.contentRows, 2);
  assert.equal(first.published, 1);
  assert.equal(first.unmapped, false);
});

test('campaign prefix groups affiliates and flags unmapped labels', () => {
  const report = buildEducationReport({ tables: { content: EDUCATION_CONTENT_TAB }, config: null, now: clock() });
  assert.equal(report.affiliateDetection.source, AFFILIATE_SOURCE.CAMPAIGN_PREFIX);
  const keys = report.affiliates.map(item => item.key).sort();
  assert.deepEqual(keys, ['SYNTH', 'unassigned']);
  const aff = report.affiliates.find(item => item.key === 'SYNTH');
  assert.equal(aff.label, 'SYNTH');
  assert.equal(aff.unmapped, true);
  const none = report.affiliates.find(item => item.key === 'unassigned');
  assert.equal(none.contentRows, 2);
});

test('config rules and labels group without touching code', () => {
  const report = buildEducationReport({ tables: TABLES, config: SETTINGS.education, now: clock() });
  const labels = report.affiliates.map(item => item.label);
  assert.ok(labels.includes('합성제휴A'));
  assert.ok(labels.includes('합성제휴B'));
  const b = report.affiliates.find(item => item.label === '합성제휴B');
  assert.equal(b.contentRows, 2);
  assert.equal(b.affiliateId, 'SYNTH-AFF-ID-002');
  assert.equal(b.discountCode, 'SYNTHCODE2');
});

test('config-only affiliate appears before it has rows', () => {
  const config = {
    ...SETTINGS.education,
    affiliates: [...SETTINGS.education.affiliates, {
      key: 'SYNTH-NEW', label: '합성신규', affiliateId: 'SYNTH-ID-NEW', discountCode: null, unitCommission: null, settlements: []
    }]
  };
  const report = buildEducationReport({ tables: TABLES, config, now: clock() });
  const fresh = report.affiliates.find(item => item.key === 'SYNTH-NEW');
  assert.ok(fresh);
  assert.equal(fresh.configuredOnly, true);
  assert.equal(fresh.contentRows, 0);
});

test('resolveAffiliates is empty without rows (no invented affiliates)', () => {
  const resolved = resolveAffiliates({ headers: ['콘텐츠 ID'], rows: [] });
  assert.deepEqual(resolved.groups, []);
  assert.deepEqual(resolved.assignments, []);
});

/* ---- automation 영역 ----------------------------------------------- */

test('automation view has beauty/living and education areas only', () => {
  const education = buildEducationReport({ tables: TABLES, config: SETTINGS.education, now: clock() });
  const view = buildAutomationAreaView({
    buildingId: AUTOMATION_BUILDING_ID,
    connection: { state: 'partial', freshness: 'fresh', sources: [{ id: 'blog', status: 'connected', freshness: 'fresh' }] },
    blogReport: { status: 'connected', accounts: { beauty: {}, living: {} }, totals: { totalContent: 10, published: 4, unpublished: 6 } },
    educationReport: education
  });
  assert.equal(view.buildingId, 'automation');
  assert.deepEqual(view.areaIds, ['beauty_living', 'education_crm']);
  assert.equal(view.areas[1].status, CONNECTION_STATUS.CONNECTED);
  assert.equal(view.areas[1].affiliates.length, 2);
  assert.equal(view.revenuePolicy.revenueSource, 'crm');
  assert.equal(view.revenuePolicy.educationRevenueExcluded, true);
});

test('automation view refuses another building id', () => {
  assert.equal(buildAutomationAreaView({ buildingId: 'education' }), null);
  assert.equal(buildAutomationAreaView({ buildingId: 'hq' }), null);
});

test('education area is not_connected when the sheet is not read', () => {
  const view = buildAutomationAreaView({ buildingId: 'automation', blogReport: null, educationReport: null });
  assert.equal(view.status, CONNECTION_STATUS.NOT_CONNECTED);
  assert.equal(view.areas[1].status, CONNECTION_STATUS.NOT_CONNECTED);
  assert.equal(view.areas[1].revenue.excluded, true);
});

/* ---- 수익 중복 방지 ------------------------------------------------ */

test('education report carries no money and declares crm as revenue source', () => {
  const report = buildEducationReport({ tables: TABLES, config: SETTINGS.education, now: clock() });
  assert.deepEqual(report.revenue, REVENUE_POLICY);
  assert.equal(report.revenue.excluded, true);
  assert.equal(report.revenue.revenueSource, 'crm');
  assert.equal(report.separation.revenueCounted, false);
  assert.deepEqual(findMonetaryNumbers(report), []);
});

test('revenue guard passes on the real shape', () => {
  const report = buildEducationReport({ tables: TABLES, config: SETTINGS.education, now: clock() });
  const view = buildAutomationAreaView({ buildingId: 'automation', educationReport: report });
  const guard = verifyRevenueExclusion({
    educationReport: report,
    officeMetrics: [{ sourceId: 'blog', metric: 'published', value: 4 }],
    officeSnapshot: { metrics: [{ sourceId: 'crm', metric: 'channel_count', value: 3 }] },
    buildingAreas: view
  });
  assert.equal(guard.ok, true, JSON.stringify(guard.checks));
  assert.equal(guard.doubleCounted, false);
  assert.equal(guard.educationMetricCount, 0);
});

test('revenue guard catches an education metric or a money field', () => {
  const report = buildEducationReport({ tables: TABLES, config: SETTINGS.education, now: clock() });
  const withMetric = verifyRevenueExclusion({
    educationReport: report,
    officeMetrics: [{ sourceId: 'education_blog_automation', metric: 'x', value: 1 }]
  });
  assert.equal(withMetric.ok, false);
  assert.equal(withMetric.doubleCounted, true);
  assert.ok(withMetric.checks.some(check => check.id === 'OFFICE_APPLIED_METRICS_EXCLUDE_EDUCATION' && check.ok === false));

  const tampered = { ...report, content: { ...report.content, revenueAmount: 1000 } };
  const withMoney = verifyRevenueExclusion({ educationReport: tampered });
  assert.equal(withMoney.ok, false);
  assert.ok(withMoney.checks.some(check => check.id === 'EDUCATION_REPORT_HAS_NO_MONEY' && check.ok === false));
});

/* ---- 정산 대조 ------------------------------------------------------ */

const REVENUE = Object.freeze({
  legacy: {
    records: [
      { period: '2026-08', recordedAmount: 30000, row: 12 },
      { period: '2026-08', recordedAmount: 40000, row: 13 },
      { period: '2026-08', recordedAmount: 40000, row: 14 }
    ]
  },
  ledger: { records: [] }
});

test('settlements are matched to existing records, never counted twice', () => {
  const educationConfig = {
    affiliates: [
      {
        key: 'SYNTH-AFF', label: '합성제휴A', affiliateId: 'SYNTH-AFF-ID-001', discountCode: 'SYNTHCODE', unitCommission: 10000,
        settlements: [
          { period: '2026-08', amount: 30000 },
          { period: '2026-09', amount: 99000 },
          { period: '2026-08', amount: 40000 }
        ]
      }
    ]
  };
  const result = reconcileAffiliateRevenue({ educationConfig, revenueReport: REVENUE });
  assert.equal(result.revenueSource, 'crm');
  assert.equal(result.countedInEducation, false);
  assert.equal(result.totalSettlements, 3);
  assert.equal(result.matched, 1);
  assert.equal(result.unrecorded, 1);
  assert.equal(result.ambiguous, 1);
  assert.equal(result.unitCommissions[0].unitCommission, 10000);
  assert.ok(result.entries.every(entry => entry.countedInEducation === false));
});

test('the same record matched twice is flagged as duplicate', () => {
  const educationConfig = {
    affiliates: [{
      key: 'SYNTH-AFF',
      settlements: [
        { period: '2026-08', amount: 30000 },
        { period: '2026-08', amount: 30000 }
      ]
    }]
  };
  const result = reconcileAffiliateRevenue({ educationConfig, revenueReport: REVENUE });
  assert.equal(result.duplicateCount, 1);
  assert.equal(result.ambiguous, 1);
  assert.equal(result.matched, 1);
  assert.equal(result.issues[0].code, 'DUPLICATE_RECORD');
});

test('no settlements means an empty reconciliation, not zeros', () => {
  const result = reconcileAffiliateRevenue({ educationConfig: { affiliates: [] }, revenueReport: REVENUE });
  assert.equal(result.totalSettlements, 0);
  assert.deepEqual(result.entries, []);
  assert.equal(result.revenueSource, 'crm');
});

test('same money in two views is matched, not called ambiguous', () => {
  const educationConfig = {
    affiliates: [{ key: 'SYNTH-AFF', settlements: [{ period: '2026-08', amount: 30000 }] }]
  };
  const result = reconcileAffiliateRevenue({
    educationConfig,
    revenueReport: REVENUE,
    affiliatePerformance: { records: [{ period: '2026-08', commission: 30000, affiliateId: 'SYNTH-AFF-ID-001' }] }
  });
  assert.equal(result.matched, 1);
  assert.equal(result.ambiguous, 0);
});

test('CRM affiliate performance is a reconciliation source', () => {
  const result = reconcileAffiliateRevenue({
    educationConfig: { affiliates: [{ key: 'SYNTH-AFF', settlements: [{ period: '2026-10', amount: 40000 }] }] },
    revenueReport: null,
    affiliatePerformance: { records: [{ period: '2026-10', commission: 40000, salesAmount: 99830, affiliateId: 'SYNTH-AFF-ID-001' }] }
  });
  assert.equal(result.matched, 1);
  assert.equal(result.entries[0].matchedSource, 'crm_affiliate');
  assert.equal(result.entries[0].countedInEducation, false);
});

/* ---- 비공개 값 미노출 --------------------------------------------- */

test('no affiliate name or amount is hardcoded in the education adapter', () => {
  const files = [
    'integration/real-data/education/columns.mjs',
    'integration/real-data/education/affiliates.mjs',
    'integration/real-data/education/report.mjs',
    'integration/real-data/education/automation-area.mjs',
    'integration/real-data/education/revenue-guard.mjs',
    'integration/real-data/education/reconciliation.mjs'
  ];
  for (const file of files) {
    const body = fs.readFileSync(file, 'utf8');
    // 테스트에서 쓰는 합성 제휴사 이름조차 어댑터에 없어야 합니다(= 제휴사 목록을 코드에 두지 않음).
    for (const needle of ['합성제휴A', '합성제휴B', 'SYNTH-']) {
      assert.ok(!body.includes(needle), `${file} contains ${needle}`);
    }
    // 금액·수수료 리터럴도 없어야 합니다(금액은 저장소 밖 설정에만). 연도(2026 등)는 제외합니다.
    assert.ok(!/\d{1,3}(,\d{3})+|\b\d{5,}\b/.test(body), `${file} contains a money-like literal`);
  }
});

console.log(`REAL-DATA-EDUCATION: ALL ${n} TEST GROUPS PASSED`);
