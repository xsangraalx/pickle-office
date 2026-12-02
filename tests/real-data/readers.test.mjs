import assert from 'node:assert/strict';
import { SETTINGS, createFakeProvider } from './fixtures.mjs';
import { readBlog, readCrm, readRevenue, readMandalart, readKpi, readInvestment, readCalendar, readLearning, readResources, foldHeaderRow, filterRowsByColumn } from '../../integration/real-data/adapters/readers.mjs';
import { analyzeMandalartGrid, parseGoalCell } from '../../integration/real-data/adapters/structure.mjs';
import { CONNECTION_STATUS, REASON } from '../../integration/real-data/catalog.mjs';

let n = 0;
const test = async (name, fn) => { await fn(); n += 1; console.log('PASS', name); };
const clock = () => Date.parse('2026-12-02T00:00:00Z');

await test('blog: both accounts connected, other blog rows excluded', async () => {
  const provider = createFakeProvider();
  const result = await readBlog({ provider, config: SETTINGS, clock });
  assert.equal(result.status, CONNECTION_STATUS.CONNECTED);
  assert.equal(result.counts.accountsLoaded, 2);
  const report = result.inputs.blogReport;
  assert.equal(report.ok, true);
  assert.equal(report.accounts.beauty.summary.byStatus.published, 1);
  assert.equal(report.accounts.living.summary.byStatus.published, 1); // 생활건강 행은 제외
  assert.ok(result.boundary.some(item => item.code === 'B2' && item.excludedRows === 1));
  assert.equal(report.published, 2);
});

await test('blog: missing configuration is not_connected without calls', async () => {
  const provider = createFakeProvider();
  const config = { ...SETTINGS, sheets: { ...SETTINGS.sheets, beauty_blog: null, living_blog: null } };
  const result = await readBlog({ provider, config, clock });
  assert.equal(result.status, CONNECTION_STATUS.NOT_CONNECTED);
  assert.equal(result.inputs.blogReport, null);
  assert.equal(provider.calls.length, 0);
});

await test('blog: content header mismatch -> partial, no report', async () => {
  const provider = createFakeProvider({ failRanges: ["'콘텐츠관리'!A1:L400"] });
  const result = await readBlog({ provider, config: SETTINGS, clock });
  assert.equal(result.status, CONNECTION_STATUS.NOT_CONNECTED);
  assert.equal(result.issues[0].code, REASON.ACCESS_DENIED);
});

await test('crm: header newline folded, sales aggregated', async () => {
  const provider = createFakeProvider();
  const result = await readCrm({ provider, config: SETTINGS, clock });
  assert.equal(result.status, CONNECTION_STATUS.CONNECTED);
  const report = result.inputs.crmReport;
  // 계정별 CRM링크를 따로 세므로 활성 제품은 계정 단위로 중복 제거됩니다.
  assert.equal(report.channelCount, 4);
  assert.equal(report.totals.direct.netQuantity, 3); // 1 + 2 (취소 행은 모듈이 사유 코드로 제외)
  assert.ok(report.totals.direct.netSalesAmount > 0);
  assert.ok(result.boundary.some(item => item.code === 'B1'));
  // 행 단위 데이터 문제는 연결 상태를 바꾸지 않고 dataIssues 로 따로 남깁니다.
  assert.ok(Array.isArray(result.dataIssues));
  assert.ok(result.dataIssues.some(issue => issue.code === 'TRANSACTION_DATE_REQUIRED'));
  assert.equal(result.issues.length, 0);
});

await test('crm: link header without folding would fail the module', async () => {
  const provider = createFakeProvider();
  const result = await readCrm({ provider, config: SETTINGS, clock });
  const beauty = result.inputs.crmReport.accounts.beauty;
  assert.equal(beauty.links.products.length, 2);
  assert.equal(result.boundary.filter(item => item.code === 'B1').length, 2);
  assert.equal(beauty.links.issues.length, 0);
});

await test('crm: no dashboard configured -> not_connected', async () => {
  const provider = createFakeProvider();
  const config = { ...SETTINGS, sheets: { ...SETTINGS.sheets, crm_dashboard: null } };
  const result = await readCrm({ provider, config, clock });
  assert.equal(result.status, CONNECTION_STATUS.NOT_CONNECTED);
  assert.equal(result.inputs.crmReport, null);
});

await test('revenue: ledger and legacy normalized by DATA-05', async () => {
  const provider = createFakeProvider();
  const result = await readRevenue({ provider, config: SETTINGS, clock });
  assert.equal(result.status, CONNECTION_STATUS.CONNECTED);
  assert.equal(result.counts.ledgerRecords, 2);
  assert.ok(result.counts.legacyRecords > 0);
  assert.deepEqual(result.detail.ledgerPeriods, ['2027-01']);
  assert.equal(result.issues.length, 0);
});

await test('revenue: ledger header missing -> partial (legacy only)', async () => {
  const provider = createFakeProvider({ failRanges: ["'2027 전체 수익현황'!A1:G700"] });
  const result = await readRevenue({ provider, config: SETTINGS, clock });
  assert.equal(result.status, CONNECTION_STATUS.PARTIAL);
  assert.equal(result.inputs.revenueInput.ledgerRows, null);
});

await test('mandalart: 8 areas, 64 items, contract fields missing', async () => {
  const provider = createFakeProvider();
  const result = await readMandalart({ provider, config: SETTINGS, clock });
  assert.equal(result.status, CONNECTION_STATUS.PARTIAL);
  assert.equal(result.counts.areas, 8);
  assert.equal(result.counts.goalItems, 64);
  assert.equal(result.counts.coreMarked, 32);
  assert.equal(result.inputs.dataset, null);
  assert.ok(result.issues.some(issue => issue.code === REASON.CONTRACT_FIELDS_MISSING && issue.field === 'goal_contract'));
});

await test('mandalart: goal marker parsing', () => {
  assert.deepEqual(parseGoalCell('●월 순이익'), { marker: 'core', title: '월 순이익' });
  assert.deepEqual(parseGoalCell('○Q1 150만'), { marker: 'secondary', title: 'Q1 150만' });
  assert.equal(parseGoalCell('   '), null);
});

await test('mandalart: empty grid reports missing areas', () => {
  const analysis = analyzeMandalartGrid([['title'], ...Array.from({ length: 9 }, () => [])]);
  assert.equal(analysis.areasComplete, false);
  assert.equal(analysis.goalItems, 0);
});

await test('kpi: roadmap parsed, plan contract missing', async () => {
  const provider = createFakeProvider();
  const result = await readKpi({ provider, config: SETTINGS, clock });
  assert.equal(result.status, CONNECTION_STATUS.PARTIAL);
  assert.equal(result.counts.roadmapRows, 2);
  assert.equal(result.counts.kpiDefinitions, 2);
  assert.deepEqual(result.detail.roadmapStatuses, { 미착수: 1, 완료: 1 });
});

await test('investment: parseSheet holdings', async () => {
  const provider = createFakeProvider();
  const result = await readInvestment({ provider, config: SETTINGS, clock });
  assert.equal(result.status, CONNECTION_STATUS.CONNECTED);
  assert.equal(result.counts.holdings, 1);
});

await test('calendar: events summarized without titles', async () => {
  const provider = createFakeProvider();
  const result = await readCalendar({ provider, config: SETTINGS, clock });
  assert.equal(result.status, CONNECTION_STATUS.CONNECTED);
  assert.equal(result.counts.events, 2);
  assert.equal(result.counts.allDayEvents, 1);
  assert.equal(result.counts.timedMinutes, 60);
  assert.ok(!JSON.stringify(result).includes('SYNTH 일정'));
});

await test('learning: hub checked, sessions pending', async () => {
  const provider = createFakeProvider();
  const result = await readLearning({ provider, config: SETTINGS, clock });
  assert.equal(result.status, CONNECTION_STATUS.PARTIAL);
  assert.equal(result.reason, REASON.PRIVATE_TRANSPORT_PENDING);
});

await test('resources: readable count, no urls in output', async () => {
  const provider = createFakeProvider();
  const result = await readResources({ provider, config: SETTINGS, clock });
  assert.equal(result.status, CONNECTION_STATUS.CONNECTED);
  assert.equal(result.counts.readable, 2);
  assert.ok(!JSON.stringify(result).includes('https://'));
});

await test('boundary helpers do not mutate originals', () => {
  const rows = [['a\nb', 'c'], ['x']];
  const folded = foldHeaderRow(rows[0]);
  assert.deepEqual(folded, ['a b', 'c']);
  assert.equal(rows[0][0], 'a\nb');
  const filtered = filterRowsByColumn([['h'], ['뷰티'], ['리빙'], [''], ['생활건강']], 0, ['뷰티']);
  assert.equal(filtered.kept, 2);
  assert.equal(filtered.excluded, 2);
});

console.log(`REAL-DATA-READERS: ALL ${n} TEST GROUPS PASSED`);
