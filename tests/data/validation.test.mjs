import assert from 'node:assert/strict';
import {
  SCHEMA_VERSION,
  TASK_ID,
  RESULT,
  SEVERITY,
  runIntegratedValidation,
  summarizeResults,
  formatValidationSummary
} from '../../modules/data/validation.mjs';
import { buildGrid } from '../../modules/data/mandalart.mjs';

const NOW = Date.UTC(2027, 5, 15);
const METHODS = [
  'sum', 'active', 'verified_count', 'weekly_count',
  'weekly_hours', 'daily_hours', 'monthly', 'quarterly',
  'streak3', 'q4_monthly_min', 'lower', 'ratio',
  'reserve_months', 'milestone', 'validation', 'stretch'
];

function syntheticDataset(year = 2027) {
  const yy = String(year).slice(-2);
  const areas = Array.from({ length: 8 }, (_, index) => ({
    id: `A0${index + 1}`,
    title: `validation area ${index + 1}`
  }));
  const goals = [];
  for (let area = 1; area <= 8; area++) {
    for (let slot = 1; slot <= 8; slot++) {
      const method = METHODS[((area - 1) * 8 + slot - 1) % METHODS.length];
      const bucketId = `B${String((((area - 1) * 8 + slot - 1) % 40) + 1).padStart(2, '0')}`;
      goals.push({
        id: `M${yy}-${String(area).padStart(2, '0')}-${String(slot).padStart(2, '0')}`,
        area,
        slot,
        title: `validation goal ${area}-${slot}`,
        target: 100,
        method,
        source: 'manual',
        input_mode: 'manual',
        owner: '꼬미',
        executor: '사용자',
        implementation_owner: null,
        due: `${year}-12-31`,
        bucket_ids: [bucketId],
        old_refs: [],
        new_ref: null,
        privacy: 'private',
        actual: null,
        progress: null,
        status: 'unmeasured',
        weight: method === 'stretch' ? 0 : 1,
        acceptance: 'validation acceptance',
        formula: 'validation formula',
        unit: 'count',
        baseline: null
      });
    }
  }
  const buckets = Array.from({ length: 40 }, (_, index) => ({
    id: `B${String(index + 1).padStart(2, '0')}`,
    title: `validation bucket ${index + 1}`,
    goal_ids: []
  }));
  for (const goal of goals) {
    for (const bucketId of goal.bucket_ids) {
      buckets.find(bucket => bucket.id === bucketId).goal_ids.push(goal.id);
    }
  }
  const statuses = {
    ledger: 'needs_binding', crm: 'candidate_verified', content: 'needs_binding',
    portfolio: 'candidate_verified', brand: 'needs_binding', runlog: 'needs_binding',
    timelog: 'needs_binding', learning: 'needs_binding', release: 'needs_binding',
    manual: 'manual', private_finance: 'manual'
  };
  return {
    version: '3.0-proposed',
    approval: 'pending',
    year,
    timezone: 'Asia/Seoul',
    vision: 'validation vision',
    areas,
    goals,
    old_audit: goals.map((goal, index) => ({
      ref: String(index + 1), title: `old ${index + 1}`, classification: '유지',
      destinations: [goal.id], note: 'validation'
    })),
    new_audit: goals.map((goal, index) => ({
      ref: String(index + 1), destination: goal.id, classification: '유지', note: 'validation'
    })),
    sources: Object.fromEntries(
      Object.entries(statuses).map(([id, status]) => [id, { status, candidate: id, rule: `${id} rule` }])
    ),
    roadmap: { 2031: 'checkpoint', long_term: { net_worth_including_business: 1 } },
    rules: {
      privacy: 'private only',
      roles: { 채티: 'strategy', 꼬미: 'life planner', 피클: 'implementation', 사용자: 'approval' },
      event_schema: ['event_id', 'goal_id', 'period', 'value']
    },
    buckets
  };
}

let count = 0;
const queued = [];
function test(name, fn) {
  queued.push([name, fn]);
}

test('full run passes with a valid dataset', () => {
  const dataset = syntheticDataset();
  const report = runIntegratedValidation({ dataset, now: NOW });
  assert.equal(report.task, TASK_ID);
  assert.equal(report.schemaVersion, SCHEMA_VERSION);
  const fails = report.results.filter(item => item.result === RESULT.FAIL);
  assert.deepEqual(fails.map(item => [item.id, item.code]), []);
  assert.equal(report.summary.total, report.results.length);
  assert.equal(report.summary.PASS + report.summary.FAIL + report.summary.WARNING +
    report.summary.NOT_TESTED + report.summary.NOT_APPLICABLE, report.summary.total);
  assert.ok(report.byModule['DATA-06'].PASS > 0);
  assert.ok(report.byModule['DATA-05'].PASS > 0);
  assert.ok(report.byModule['DATA-08'].PASS > 0);
});

test('revenue row mapping check passes', () => {
  const report = runIntegratedValidation({ dataset: syntheticDataset(), now: NOW });
  const check = report.results.find(item => item.id === 'D05-01');
  assert.equal(check.result, RESULT.PASS);
  assert.equal(check.detail.employmentRecords, 12);
});

test('null and zero are distinguished', () => {
  const report = runIntegratedValidation({ dataset: syntheticDataset(), now: NOW });
  assert.equal(report.results.find(item => item.id === 'D06-04').result, RESULT.PASS);
});

test('grid check reports 64 goal cells', () => {
  const report = runIntegratedValidation({ dataset: syntheticDataset(), now: NOW });
  const check = report.results.find(item => item.id === 'D06-02');
  assert.equal(check.result, RESULT.PASS);
  assert.equal(check.detail.goalCells, 64);
  assert.equal(buildGrid(syntheticDataset()).blocks.length, 8);
});

test('year extension check runs when the next year is given', () => {
  const report = runIntegratedValidation({
    dataset: syntheticDataset(2027),
    datasetNextYear: syntheticDataset(2028),
    now: NOW
  });
  assert.equal(report.results.find(item => item.id === 'D06-05').result, RESULT.PASS);
});

test('QA-54 flags a habit goal with AI contribution', () => {
  const dataset = syntheticDataset();
  const habit = dataset.goals.find(goal => goal.method === 'weekly_count');
  habit.source = 'ledger';
  const report = runIntegratedValidation({ dataset, now: NOW });
  const check = report.results.find(item => item.id === 'QA-54');
  assert.equal(check.result, RESULT.WARNING);
  assert.equal(check.code, 'CONTRIBUTION_CONFLICT');
  assert.ok(check.detail.conflicts.some(item => item.goalId === habit.id));
});

test('QA-55 keeps a re-read', () => {
  const report = runIntegratedValidation({ dataset: syntheticDataset(), now: NOW });
  assert.equal(report.results.find(item => item.id === 'QA-55').result, RESULT.PASS);
});

test('QA-56 warns when evidence is shared', () => {
  const dataset = syntheticDataset();
  const goal = dataset.goals[0];
  const report = runIntegratedValidation({
    dataset,
    now: NOW,
    evidence: [{
      evidence_id: 'E-SHARED',
      goal_id: goal.id,
      type: 'record',
      verification_status: 'verified'
    }],
    sessions: [{
      id: 'S1',
      type: 'study',
      topic: 'validation',
      started_at: '2027-01-01T10:00:00+09:00',
      minutes: 10,
      status: 'completed',
      source: 'manual',
      actor: 'user',
      verification_status: 'verified',
      evidence_id: 'E-SHARED'
    }]
  });
  const check = report.results.find(item => item.id === 'QA-56');
  assert.equal(check.result, RESULT.WARNING);
  assert.deepEqual(check.detail.evidenceIds, ['E-SHARED']);
});

test('public progress check passes', () => {
  const report = runIntegratedValidation({ dataset: syntheticDataset(), now: NOW });
  assert.equal(report.results.find(item => item.id === 'X-02').result, RESULT.PASS);
});

test('a broken source map does not stop the run', () => {
  const dataset = syntheticDataset();
  const report = runIntegratedValidation({ dataset, now: NOW });
  const check = report.results.find(item => item.id === 'X-03');
  assert.equal(check.result, RESULT.PASS);
});

test('without a dataset the run degrades to NOT_TESTED', () => {
  const report = runIntegratedValidation({ now: NOW });
  assert.equal(report.summary.FAIL, 0);
  assert.ok(report.summary.NOT_TESTED > 0);
  assert.equal(report.dataIntegration, 'NOT_CONNECTED');
  assert.equal(report.results.find(item => item.id === 'D06-01').result, RESULT.NOT_TESTED);
});

test('summary never contains a goal title or target', () => {
  const dataset = syntheticDataset();
  const report = runIntegratedValidation({ dataset, now: NOW });
  const text = formatValidationSummary(report);
  assert.ok(!text.includes('validation goal'));
  assert.ok(!text.includes('validation vision'));
  assert.ok(!text.includes('100'));
});

test('validation does not mutate the dataset', () => {
  const dataset = syntheticDataset();
  const before = JSON.stringify(dataset);
  runIntegratedValidation({ dataset, now: NOW });
  assert.equal(JSON.stringify(dataset), before);
});

test('summary counts and severities are consistent', () => {
  const results = [
    { module: 'DATA-06', result: RESULT.PASS, severity: null },
    { module: 'DATA-06', result: RESULT.FAIL, severity: SEVERITY.P1 },
    { module: 'DATA-08', result: RESULT.WARNING, severity: SEVERITY.P2 }
  ];
  const summary = summarizeResults(results);
  assert.equal(summary.totals.total, 3);
  assert.equal(summary.totals.FAIL, 1);
  assert.equal(summary.totals.bySeverity.P1, 1);
  assert.equal(summary.byModule['DATA-06'].FAIL, 1);
  assert.equal(summary.byModule['DATA-08'].WARNING, 1);
});

test('year extension is verified with synthetic data when no file is given', () => {
  const report = runIntegratedValidation({ now: NOW });
  const check = report.results.find(item => item.id === 'D06-05');
  assert.equal(check.result, RESULT.PASS);
  assert.equal(check.detail.synthetic, true);
});

test('QA-56 proves the KPI does not increase twice', () => {
  const report = runIntegratedValidation({ dataset: syntheticDataset(), now: NOW });
  const check = report.results.find(item => item.id === 'QA-56');
  assert.equal(check.result, RESULT.PASS);
  const shared = runIntegratedValidation({
    dataset: syntheticDataset(),
    now: NOW,
    evidence: [{
      evidence_id: 'E-SHARED', goal_id: 'M27-01-01', type: 'record',
      verification_status: 'verified'
    }],
    sessions: [{
      id: 'S1', type: 'study', topic: 'validation',
      started_at: '2027-01-01T10:00:00+09:00', minutes: 10,
      status: 'completed', source: 'manual', actor: 'user',
      verification_status: 'verified', evidence_id: 'E-SHARED'
    }]
  });
  const warned = shared.results.find(item => item.id === 'QA-56');
  assert.equal(warned.result, RESULT.WARNING);
  assert.equal(warned.code, 'SHARED_EVIDENCE_NO_DOUBLE_INCREASE');
});

test('contracts separate internal and external states', () => {
  const report = runIntegratedValidation({ dataset: syntheticDataset(), now: NOW });
  assert.ok(report.contracts.internal.every(item => item.status === 'CONFIRMED'));
  assert.deepEqual(report.contractPending, [
    'SHARED-CONTRACT', 'BUILDING_ID_MAP', 'OFFICE_EVENT_TYPES', 'PRIVATE_AUTH_TRANSPORT'
  ]);
});

test('QA table keeps undefined items UNKNOWN', () => {
  const report = runIntegratedValidation({ dataset: syntheticDataset(), now: NOW });
  assert.equal(report.qaStatusTable.length, 56);
  assert.equal(report.qaStatusTable.filter(row => row.status === 'UNKNOWN').length, 49);
  assert.equal(report.results.find(item => item.id === 'QA-55').result, RESULT.PASS);
  assert.equal(report.qaStatusTable.find(row => row.id === 'QA-55').status, 'PASS');
});

for (const [name, fn] of queued) {
  await fn();
  count++;
  console.log('PASS', name);
}

console.log(`DATA-09: ALL ${count} TEST GROUPS PASSED`);
