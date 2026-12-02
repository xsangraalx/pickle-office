import assert from 'node:assert/strict';
import { analyzeMandalartGrid, analyzeAreaSummary, analyzeKpiDefinitions, parseKpiRefs } from '../../integration/real-data/adapters/structure.mjs';
import { compareMandalart, normalizeGoalTitle, candidateGoalId } from '../../integration/real-data/audit/mandalart-compare.mjs';
import { validateRoadmapMapping, classifyPeriod, findRoadmapHeader } from '../../integration/real-data/audit/roadmap-map.mjs';
import { verifyLearningGuard, inventoryLearningSources } from '../../integration/real-data/audit/learning-guard.mjs';
import { checkInvestment } from '../../integration/real-data/audit/investment-check.mjs';
import { checkAccountSplit } from '../../integration/real-data/audit/dual-account.mjs';
import { buildBuildingMapping, FOCUS_BUILDINGS } from '../../integration/real-data/buildings.mjs';
import { parseSheet } from '../../integration/investment-center/schema.mjs';
import { MANDALART_GRID, ROADMAP_VALUES, KPI_VALUES } from './fixtures.mjs';

let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log('PASS', name); };

/* ---------------- A1 ---------------- */

test('A1: grid reads 8 areas and 64 goals from their own block cells', () => {
  const grid = analyzeMandalartGrid(MANDALART_GRID);
  assert.equal(grid.areas.length, 8);
  assert.equal(grid.goalItems, 64);
  assert.equal(grid.emptySlots, 0);
  assert.equal(grid.coreMarked, 32);
  assert.equal(grid.unmarked, 0);
  assert.equal(grid.areasComplete, true);
  // 슬롯 번호는 링 순서 1~8로 빠짐없이 붙습니다.
  assert.deepEqual(grid.areas[0].items.map(item => item.slot), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('A1: neighbouring block cells are not read as this block goals', () => {
  // 3×3 블록 하나(중심 C3)와 오른쪽 블록의 왼쪽 열(E)을 구분합니다.
  const rows = [['제목'], ...Array.from({ length: 9 }, () => new Array(12).fill(''))];
  // A01 블록: B2·C2·D2 / B3·C3(라벨)·D3 / B4·C4·D4
  rows[1][1] = '● B2';
  rows[1][2] = '● C2';
  rows[1][3] = '● D2';
  rows[2][1] = '○ B3';
  rows[2][2] = '영역 하나';
  rows[2][3] = '○ D3';
  rows[3][1] = '○ B4';
  rows[3][2] = '○ C4';
  rows[3][3] = '○ D4';
  // 이웃 블록의 왼쪽 열(E열) — A01 로 새면 안 됩니다.
  rows[1][4] = '● 이웃 블록 E2';
  rows[3][4] = '○ 이웃 블록 E4';
  const grid = analyzeMandalartGrid(rows);
  const area = grid.areas[0];
  assert.equal(area.title, '영역 하나');
  assert.equal(area.items.length, 8);
  assert.ok(area.items.every(item => !item.title.includes('이웃')));
});

test('A1: summary table order matches the grid area order', () => {
  const grid = analyzeMandalartGrid(MANDALART_GRID);
  const summary = analyzeAreaSummary(MANDALART_GRID);
  assert.equal(summary.filled, 8);
  const result = compareMandalart({ grid, summary, kpiNumbers: [1, 2, 3, 4, 5, 6, 7, 8] });
  assert.equal(result.sheet.summaryOrderOk, true);
  assert.equal(result.structuralMismatch, 0);
  assert.equal(result.verdict, 'STRUCTURE_OK_CONTRACT_FIELDS_MISSING');
});

test('A1: contract fields, goal IDs and bucket links are reported missing', () => {
  const grid = analyzeMandalartGrid(MANDALART_GRID);
  const summary = analyzeAreaSummary(MANDALART_GRID);
  const result = compareMandalart({ grid, summary, kpiNumbers: [1, 2, 3, 4, 5, 6, 7, 8] });
  assert.equal(result.byCode.GOAL_ID_COLUMN_MISSING, 1);
  assert.equal(result.byCode.GOAL_CONTRACT_FIELD_MISSING, 7);
  assert.equal(result.byCode.BUCKET_LINKS_MISSING, 1);
  assert.equal(result.byCode.BUCKET_TABLE_MISSING, 1);
  assert.equal(result.dataset.supplied, false);
  assert.equal(result.dataset.code, 'DATASET_NOT_SUPPLIED');
  assert.ok(result.byCode.GOAL_ID_POSITIONAL_ONLY >= 1);
  assert.deepEqual(result.sheet.kpiReferenced, [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('A1: an unknown KPI reference is a structural mismatch', () => {
  const grid = analyzeMandalartGrid(MANDALART_GRID);
  const summary = analyzeAreaSummary(MANDALART_GRID);
  const result = compareMandalart({ grid, summary, kpiNumbers: [1, 2] });
  assert.ok(result.byCode.KPI_REF_UNKNOWN >= 6);
  assert.equal(result.verdict, 'STRUCTURE_MISMATCH');
});

test('A1: an approved dataset is compared slot by slot without guessing', () => {
  const grid = analyzeMandalartGrid(MANDALART_GRID);
  const summary = analyzeAreaSummary(MANDALART_GRID);
  const goals = [];
  grid.areas.forEach((area, areaIndex) => {
    for (const item of area.items) {
      goals.push({
        id: candidateGoalId(areaIndex, item.slot),
        area: areaIndex + 1,
        slot: item.slot,
        title: item.slot === 8 ? '다른 제목' : item.title,
        bucket_ids: ['B01']
      });
    }
  });
  const dataset = {
    version: '3.0',
    year: 2027,
    areas: grid.areas.map((area, index) => ({ id: `A${String(index + 1).padStart(2, '0')}`, title: area.title })),
    goals,
    buckets: [{ id: 'B01' }]
  };
  const result = compareMandalart({ grid, summary, kpiNumbers: [1, 2, 3, 4, 5, 6, 7, 8], dataset });
  assert.equal(result.dataset.supplied, true);
  assert.equal(result.dataset.counts.slotsCompared, 64);
  assert.equal(result.dataset.counts.titleDiffs, 8);
  assert.equal(result.byCode.GOAL_TITLE_MISMATCH, 8);
  // 제목은 includeTitles 를 켜지 않으면 담기지 않습니다.
  const mismatch = result.mismatches.find(item => item.code === 'GOAL_TITLE_MISMATCH');
  assert.equal(mismatch.sheetTitle, undefined);
});

test('A1: title normalisation ignores markers and spacing only', () => {
  assert.equal(normalizeGoalTitle('●월 순이익 250만(3개월)'), normalizeGoalTitle('월 순이익 250만 (3개월)'));
  assert.notEqual(normalizeGoalTitle('월 순이익 250만'), normalizeGoalTitle('월 순이익 300만'));
});

test('A1: KPI references parse the separators the sheet uses', () => {
  assert.deepEqual(parseKpiRefs('#1·#2·#3·#12'), [1, 2, 3, 12]);
  assert.deepEqual(parseKpiRefs('#1,#2'), [1, 2]);
  assert.deepEqual(parseKpiRefs(''), []);
});

test('A1: KPI definitions expose their numbers', () => {
  const kpi = analyzeKpiDefinitions(KPI_VALUES);
  assert.equal(kpi.definitions, 2);
  assert.deepEqual(kpi.numbers, [1, 2]);
});

/* ---------------- A2 ---------------- */

test('A2: roadmap periods map to DATA-07 vocabulary only', () => {
  assert.deepEqual(classifyPeriod({ quarter: '연간', month: '' }).code, 'PLAN_PERIOD_NOT_IN_CONTRACT');
  assert.equal(classifyPeriod({ quarter: 'Q3', month: '' }).period, '2027-Q3');
  assert.equal(classifyPeriod({ quarter: 'Q3', month: '9.0' }).period, '2027-09');
  assert.equal(classifyPeriod({ quarter: '', month: '' }).code, 'PLAN_PERIOD_MISSING');
});

test('A2: header is found by name, and a missing goal id is reported, not invented', () => {
  const mapping = validateRoadmapMapping({ rows: ROADMAP_VALUES, kpiNumbers: [1, 2] });
  assert.equal(mapping.header.hasGoalIdColumn, false);
  assert.equal(mapping.counts.rows, 2);
  assert.equal(mapping.counts.annual, 1);
  assert.equal(mapping.counts.month, 1);
  assert.ok(mapping.byCode.PLAN_PERIOD_NOT_IN_CONTRACT >= 1);
  assert.ok(mapping.planContract.missingFields.includes('goal_ids'));
  assert.ok(mapping.byCode.GOAL_ID_MISSING >= 1);
  assert.equal(mapping.ok, false);
});

test('A2: month coverage is counted over 12 months', () => {
  const rows = [
    ['로드맵'],
    ['연간 목표', '분기', '월', '핵심 과제', '담당', '진행 상태', '완료 기준', '측정 지표', '기한', '비고'],
    ['연간', 'Q1', '1.0', '과제 1', '본인', '미착수', '기준', '#1', '', ''],
    ['연간', 'Q1', '1.0', '과제 2', '본인', '미착수', '기준', '#2', '', ''],
    ['구역 제목만 있는 줄']
  ];
  const mapping = validateRoadmapMapping({ rows, kpiNumbers: [1, 2] });
  assert.equal(mapping.counts.month, 2);
  assert.equal(mapping.counts.sectionHeaders, 1);
  assert.ok(mapping.byCode.MONTH_COVERAGE_INCOMPLETE >= 1);
  assert.equal(mapping.calendar.coveredMonths, 1);
});

test('A2: a goal id column, when it appears, is validated against the registry', () => {
  const rows = [
    ['로드맵'],
    ['연간 목표', '분기', '월', '핵심 과제', '담당', '진행 상태', '완료 기준', '측정 지표', '기한', '비고', '목표 ID'],
    ['연간', 'Q1', '1.0', '과제 1', '본인', '미착수', '기준', '#1', '', '', 'M27-01-01'],
    ['연간', 'Q1', '1.0', '과제 2', '본인', '미착수', '기준', '#1', '', '', 'M27-01-99']
  ];
  const mapping = validateRoadmapMapping({ rows, kpiNumbers: [1], goalIds: new Set(['M27-01-01']) });
  assert.equal(mapping.header.hasGoalIdColumn, true);
  assert.ok(mapping.byCode.GOAL_ID_INVALID >= 1);
  assert.equal(mapping.counts.planRecords, 2);
});

test('A2: title-to-goal links are only counted on exact matches', () => {
  const rows = [
    ['로드맵'],
    ['연간 목표', '분기', '월', '핵심 과제', '담당', '진행 상태', '완료 기준', '측정 지표', '기한', '비고'],
    ['연간', 'Q1', '1.0', '●월 순이익 250만(3개월)', '본인', '미착수', '기준', '#1', '', ''],
    ['연간', 'Q1', '1.0', '전혀 다른 과제', '본인', '미착수', '기준', '#1', '', '']
  ];
  const mapping = validateRoadmapMapping({
    rows,
    kpiNumbers: [1],
    sheetGoals: [{ area: 1, slot: 1, title: '월 순이익 250만(3개월)' }]
  });
  assert.equal(mapping.counts.titleLinked, 1);
});

test('A2: roadmap header detection returns null for an unrelated table', () => {
  assert.equal(findRoadmapHeader([['a', 'b'], [1, 2]]), null);
});

/* ---------------- A3 ---------------- */

test('A3: AI summaries are not counted as the user study time', () => {
  const guard = verifyLearningGuard();
  assert.equal(guard.ok, true);
  assert.equal(guard.aiMinutes, 120);
  assert.equal(guard.userVerifiedMinutes, 0);
  assert.equal(guard.aiCountedAsStudy, false);
  assert.ok(guard.checks.every(check => check.ok));
});

test('A3: no learning or reading source means not_connected', () => {
  const inventory = inventoryLearningSources({ config: { hubPage: 'owner/repo', bookSource: null }, hub: { hub: { visibility: 'private' } } });
  assert.equal(inventory.status, 'not_connected');
  assert.equal(inventory.reason, 'LEARNING_RECORD_SOURCE_MISSING');
  assert.equal(inventory.sources.find(source => source.id === 'learning_sessions').present, false);
  assert.equal(inventory.sources.find(source => source.id === 'reading_records').code, 'BOOK_SOURCE_NOT_CONFIGURED');
});

/* ---------------- A4 ---------------- */

const STOCK_ROWS = [
  [],
  ['', '보유 종목'],
  ['', '종목명', '티거', '매입가', '수량', '현재가(자동)', '매입금액', '평가금액', '평가손익', '수익률'],
  ['', '합성A', '000001', '10,000', '10', '12,000', '100,000', '120,000', '20,000', '20%'],
  ['', '합성B', '000002', '5,000', '', '6,000', '50,000', '60,000', '10,000', '20%'],
  ['', '실현 거래'],
  ['', '종목명', '티거', '매도 가격', '수량', '평가손익', '수수료'],
  ['', '합성C', '000003', '8,000', '5', '15,000', '100']
];

test('A4: missing quantity rows stay null and realised rows are separate', () => {
  const parsed = parseSheet(STOCK_ROWS, { readAt: '2026-12-02T00:00:00Z' });
  const check = checkInvestment({ parsed });
  const quantity = check.checks.find(item => item.id === 'QUANTITY_MISSING_KEPT_NULL');
  assert.equal(quantity.ok, true);
  assert.equal(check.counts.quantityMissing, 1);
  assert.equal(check.counts.corruptedRows, 0);
  const separation = check.checks.find(item => item.id === 'REALIZED_SEPARATE_FROM_UNREALIZED');
  assert.equal(separation.ok, true);
  assert.equal(check.counts.realized, 1);
});

test('A4: a quantity written as 0 would fail the guard', () => {
  const parsed = parseSheet(STOCK_ROWS, { readAt: 'x' });
  const broken = { ...parsed, holdings: parsed.holdings.map(row => (row.qty === null ? { ...row, qty: 0 } : row)) };
  const check = checkInvestment({ parsed: broken });
  assert.equal(check.checks.find(item => item.id === 'QUANTITY_MISSING_KEPT_NULL').ok, false);
  assert.equal(check.counts.corruptedRows, 1);
});

/* ---------------- A6 ---------------- */

test('A6: living and 생활건강 share one sheet, so a second registration is a duplicate', () => {
  const split = checkAccountSplit({
    sheetKey: 'living_blog',
    spreadsheetId: 'SHEET-1',
    labels: { 리빙: 40, 생활건강: 15 },
    configuredLabels: ['리빙'],
    registeredSheets: { living_blog: 'SHEET-1', beauty_blog: 'SHEET-2' }
  });
  assert.equal(split.verdict, 'SHARED_SHEET_MULTI_ACCOUNT');
  assert.equal(split.accountCount, 2);
  assert.deepEqual(split.unconfiguredLabels, ['생활건강']);
  assert.equal(split.excludedRows, 15);
  const duplicate = checkAccountSplit({
    sheetKey: 'living_blog',
    spreadsheetId: 'SHEET-1',
    labels: { 리빙: 40 },
    configuredLabels: ['리빙'],
    registeredSheets: { living_blog: 'SHEET-1', living_health: 'SHEET-1' }
  });
  assert.deepEqual(duplicate.duplicateRegistrations, ['living_health']);
  assert.equal(duplicate.duplicateRisk, true);
});

/* ---------------- A9 ---------------- */

const bridgeSnapshot = {
  buildings: [
    { buildingId: 'automation', connection: { state: 'partial', freshness: 'fresh', sources: [{ id: 'blog', status: 'manual' }] } },
    { buildingId: 'revenue', connection: { state: 'connected', freshness: 'fresh', sources: [{ id: 'revenue', status: 'connected' }, { id: 'crm', status: 'connected' }] } },
    { buildingId: 'learning', connection: { state: 'not_connected', sources: [{ id: 'learning', status: 'not_connected' }] } },
    { buildingId: 'investment', connection: { state: 'not_connected', sources: [{ id: 'investment', status: 'not_connected' }] } },
    { buildingId: 'lifehouse', connection: { state: 'partial', sources: [{ id: 'mandalart', status: 'not_connected' }, { id: 'kpi', status: 'not_connected' }] } }
  ]
};

test('A9: the five focus buildings are all contract buildings', () => {
  const mapping = buildBuildingMapping({ bridgeSnapshot, targets: [] });
  assert.deepEqual(mapping.focus.map(row => row.buildingId), FOCUS_BUILDINGS.map(row => row.buildingId));
  assert.ok(mapping.focus.every(row => row.contract.inContract));
  assert.equal(mapping.contractBuildingCount, 10);
});

test('A9: each building reports its targets, sources and state', () => {
  const mapping = buildBuildingMapping({
    bridgeSnapshot,
    targets: [
      { id: 'blog_automation', status: 'partial', reason: 'PARTIAL_TABS' },
      { id: 'crm_dashboard', status: 'connected', reason: 'OK' },
      { id: 'revenue_overview', status: 'connected', reason: 'OK' },
      { id: 'learning_hub', status: 'partial', reason: 'PRIVATE_TRANSPORT_PENDING' },
      { id: 'investment_holdings', status: 'connected', reason: 'OK' },
      { id: 'mandalart_2027', status: 'partial', reason: 'CONTRACT_FIELDS_MISSING' }
    ]
  });
  const byId = Object.fromEntries(mapping.focus.map(row => [row.buildingId, row]));
  assert.equal(byId.automation.targets.find(target => target.id === 'blog_automation').contractSource, 'blog');
  assert.equal(byId.revenue.bridge.state, 'connected');
  assert.equal(byId.learning.issues.some(issue => issue.code === 'LEARNING_SOURCE_MISSING'), true);
  assert.equal(byId.investment.issues.some(issue => issue.code === 'CONTRACT_EXTENSION_REQUIRED'), true);
  assert.equal(byId.lifehouse.targets.find(target => target.id === 'mandalart_2027').status, 'partial');
});

test('A9: education CRM attaches as an area extension, not a new source', () => {
  const mapping = buildBuildingMapping({
    bridgeSnapshot,
    automationAreas: { areas: [{ areaId: 'blog', status: 'partial' }, { areaId: 'education_crm', status: 'connected' }] },
    targets: []
  });
  const automation = mapping.focus.find(row => row.buildingId === 'automation');
  const education = automation.areas.find(area => area.areaId === 'education_crm');
  assert.equal(education.contractSource, null);
  assert.equal(education.note, 'AREA_EXTENSION');
  assert.equal(automation.areas.find(area => area.areaId === 'blog').contractSource, 'blog');
});

console.log(`REAL-DATA-AUDIT: ALL ${n} TEST GROUPS PASSED`);
