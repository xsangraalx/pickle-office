import assert from 'node:assert/strict';
import {
  SCHEMA_VERSION,
  TASK_ID,
  PLAN_PERIOD,
  TASK_STATUS,
  ACTOR,
  LINK_STATUS,
  KPI_ERROR,
  planPeriodKey,
  listPeriods,
  normalizePlans,
  normalizeEvidence,
  summarizeEvidence,
  createChangeLog,
  buildKpiReport,
  buildKpiPublicView,
  buildKpiAlerts,
  goalsByActor
} from '../../modules/data/kpi.mjs';
import { buildLifePlannerView } from '../../modules/data/mandalart.mjs';

const NOW = Date.UTC(2027, 5, 15); // 2027-06-15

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
    title: `합성 영역 ${index + 1}`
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
        title: `합성 목표 ${area}-${slot}`,
        target: method === 'stretch' ? 200 : 100,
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
        acceptance: '합성 완료 조건',
        formula: '합성 계산식',
        unit: 'count',
        baseline: null
      });
    }
  }
  const buckets = Array.from({ length: 40 }, (_, index) => ({
    id: `B${String(index + 1).padStart(2, '0')}`,
    title: `합성 버킷 ${index + 1}`,
    goal_ids: []
  }));
  for (const goal of goals) {
    for (const bucketId of goal.bucket_ids) {
      buckets.find(bucket => bucket.id === bucketId).goal_ids.push(goal.id);
    }
  }
  const statuses = {
    ledger: 'needs_binding',
    crm: 'candidate_verified',
    content: 'needs_binding',
    portfolio: 'candidate_verified',
    brand: 'needs_binding',
    runlog: 'needs_binding',
    timelog: 'needs_binding',
    learning: 'needs_binding',
    release: 'needs_binding',
    manual: 'manual',
    private_finance: 'manual'
  };
  return {
    version: '3.0-proposed',
    approval: 'pending',
    year,
    timezone: 'Asia/Seoul',
    vision: '합성 중심 목표',
    areas,
    goals,
    old_audit: goals.map((goal, index) => ({
      ref: String(index + 1),
      title: `합성 이전 목표 ${index + 1}`,
      classification: '유지',
      destinations: [goal.id],
      note: '합성'
    })),
    new_audit: goals.map((goal, index) => ({
      ref: String(index + 1),
      destination: goal.id,
      classification: '유지',
      note: '합성'
    })),
    sources: Object.fromEntries(
      Object.entries(statuses).map(([id, status]) => [
        id, { status, candidate: id, rule: `${id} rule` }
      ])
    ),
    roadmap: { 2031: '중간 점검', long_term: { net_worth_including_business: 1 } },
    rules: {
      privacy: 'private only',
      roles: { 채티: 'strategy', 꼬미: 'life planner', 피클: 'implementation', 사용자: 'approval' },
      event_schema: ['event_id', 'goal_id', 'period', 'value']
    },
    buckets
  };
}

let count = 0;
function test(name, fn) {
  fn();
  count++;
  console.log('PASS', name);
}

const plan = (overrides = {}) => ({
  id: 'P-Q1',
  period: '2027-Q1',
  title: '1분기 실행 계획',
  goal_ids: ['M27-01-01'],
  tasks: [
    {
      id: 'T1',
      title: '합성 업무',
      goal_id: 'M27-01-01',
      actor: ACTOR.USER,
      status: TASK_STATUS.DONE,
      owner: '꼬미',
      due: '2027-03-31'
    }
  ],
  ...overrides
});

/* 1. Period helpers */
test('period keys follow the dataset format', () => {
  assert.equal(planPeriodKey('quarter', '2027-02-10T10:00:00+09:00'), '2027-Q1');
  assert.equal(planPeriodKey('month', '2027-02-10T10:00:00+09:00'), '2027-02');
  assert.equal(planPeriodKey('week', '2027-01-04T10:00:00+09:00'), '2027-W01');
  assert.equal(planPeriodKey('week', '2027-01-03T23:00:00+09:00'), '2026-W53');
  assert.equal(planPeriodKey('day', NOW), null);
});

test('period list marks what is already closed', () => {
  const periods = listPeriods(2027, NOW);
  assert.equal(periods.months.length, 12);
  assert.equal(periods.quarters.length, 4);
  assert.equal(periods.months[0].key, '2027-01');
  assert.equal(periods.months[0].closed, true);
  assert.equal(periods.months[11].closed, false);
  assert.equal(periods.quarters[0].closed, true); // Q1 ends 2027-04-01 KST
  assert.equal(periods.quarters[1].closed, false);
  assert.equal(periods.quarters[2].closed, false);
  assert.ok(periods.weeks.length >= 50);
  assert.equal(periods.weeks[0].key, '2027-W01');
  assert.equal(periods.weeks[0].start, '2027-01-03T15:00:00.000Z');
  assert.equal(periods.weeks.at(-1).closed, false);
});

/* 2. Action plans */
test('valid plan passes', () => {
  const dataset = syntheticDataset();
  const result = normalizePlans([plan()], { dataset });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].tasks[0].actor, 'user');
  assert.equal(result.items[0].periodKind, 'quarter');
});

test('task without a goal is rejected', () => {
  const dataset = syntheticDataset();
  const result = normalizePlans([plan({
    tasks: [{ id: 'T9', title: '합성', actor: 'user', status: 'planned' }]
  })], { dataset });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(item => item.code === KPI_ERROR.TASK_GOAL_MISSING));
});

test('unknown goal and duplicate task id', () => {
  const dataset = syntheticDataset();
  const result = normalizePlans([plan({
    tasks: [
      { id: 'T1', title: 'a', goal_id: 'M27-09-09', actor: 'user', status: 'planned' },
      { id: 'T1', title: 'b', goal_id: 'M27-01-01', actor: 'user', status: 'planned' }
    ]
  })], { dataset });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(item => item.code === KPI_ERROR.TASK_GOAL_UNKNOWN));
  assert.ok(result.errors.some(item => item.code === KPI_ERROR.TASK_ID_DUPLICATE));
});

test('invalid status, actor and period', () => {
  const dataset = syntheticDataset();
  const result = normalizePlans([plan({
    period: '2028-01',
    tasks: [{ id: 'T2', title: 'a', goal_id: 'M27-01-01', actor: 'robot', status: 'unknown' }]
  })], { dataset });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(item => item.code === KPI_ERROR.PLAN_PERIOD_OUT_OF_YEAR));
  assert.ok(result.errors.some(item => item.code === KPI_ERROR.TASK_STATUS_INVALID));
  assert.ok(result.errors.some(item => item.code === KPI_ERROR.TASK_ACTOR_INVALID));
});

test('missing plans are allowed', () => {
  const dataset = syntheticDataset();
  const result = normalizePlans(undefined, { dataset });
  assert.equal(result.ok, true);
  assert.deepEqual(result.items, []);
});

/* 3. Evidence and change log */
test('evidence validation and summary', () => {
  const dataset = syntheticDataset();
  const goalIds = new Set(['M27-01-01']);
  const result = normalizeEvidence([
    {
      evidence_id: 'E1',
      goal_id: 'M27-01-01',
      type: 'record',
      verification_status: 'verified',
      verified_at: '2027-03-01T00:00:00+09:00'
    },
    {
      evidence_id: 'E2',
      goal_id: 'M27-01-01',
      type: 'note',
      verification_status: 'unverified'
    }
  ], { goalIds });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  const summary = summarizeEvidence(result.items);
  assert.equal(summary.get('M27-01-01').verified, 1);
  assert.equal(summary.get('M27-01-01').unverified, 1);
  assert.equal(summary.get('M27-01-01').lastVerifiedAt, '2027-03-01T00:00:00+09:00');
});

test('evidence with unknown goal is rejected', () => {
  const dataset = syntheticDataset();
  const result = normalizeEvidence([
    { evidence_id: 'E1', goal_id: 'M27-09-09', type: 'record', verification_status: 'verified' }
  ], { dataset });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(item => item.code === KPI_ERROR.EVIDENCE_GOAL_UNKNOWN));
});

test('change log is append only', () => {
  const log = createChangeLog();
  log.record({
    goalId: 'M27-01-01',
    field: 'target',
    before: 100,
    after: 120,
    changedBy: '사용자',
    reason: '승인된 수정'
  });
  log.record({
    goalId: 'M27-01-01',
    field: 'due',
    before: '2027-06-30',
    after: '2027-09-30',
    changedBy: '채티',
    at: '2027-05-01T10:00:00+09:00'
  });
  assert.equal(log.count(), 2);
  assert.deepEqual(log.fields('M27-01-01'), ['target', 'due']);
  assert.throws(
    () => log.record({ goalId: '', field: 'target', changedBy: 'x' }),
    /CHANGE_INVALID/
  );
});

/* 4. KPI report */
test('report without connection keeps every goal unmeasured', () => {
  const dataset = syntheticDataset();
  const report = buildKpiReport(dataset, { now: NOW });
  assert.equal(report.task, TASK_ID);
  assert.equal(report.schemaVersion, SCHEMA_VERSION);
  assert.equal(report.dataIntegration, 'NOT_CONNECTED');
  assert.equal(report.goals.length, 64);
  assert.equal(report.counts.measured, 0);
  assert.equal(report.counts.unmeasured, 60);
  assert.equal(report.rates.measurementRate, 0);
  assert.equal(report.rates.overallProgress, null);
  assert.equal(report.counts.direct, 0);
  assert.equal(report.counts.indirect, 64);
});

test('report links plans to goals and separates actors', () => {
  const dataset = syntheticDataset();
  const report = buildKpiReport(dataset, {
    now: NOW,
    plans: [
      plan({
        tasks: [
          { id: 'T1', title: 'a', goal_id: 'M27-01-01', actor: 'user', status: 'verified' },
          { id: 'T2', title: 'b', goal_id: 'M27-01-01', actor: 'ai', status: 'done' },
          { id: 'T3', title: 'c', goal_id: 'M27-01-01', actor: 'ai', status: 'planned' }
        ]
      })
    ]
  });
  const goal = report.goals.find(item => item.id === 'M27-01-01');
  assert.equal(goal.link, LINK_STATUS.DIRECT);
  assert.equal(goal.tasks.total, 3);
  assert.equal(goal.tasks.user, 1);
  assert.equal(goal.tasks.ai, 2);
  assert.equal(goal.tasks.verified, 1);
  assert.equal(report.tasks.user, 1);
  assert.equal(report.tasks.ai, 2);
  assert.equal(report.counts.direct, 1);
  assert.equal(report.rates.planCoverage, 0.0167);
  assert.deepEqual(goalsByActor(report.plans), { user: 1, ai: 2, external: 0 });
});

test('report counts evidence and changes', () => {
  const dataset = syntheticDataset();
  const log = createChangeLog();
  log.record({
    goalId: 'M27-01-01',
    field: 'target',
    before: 1,
    after: 2,
    changedBy: '사용자'
  });
  const report = buildKpiReport(dataset, {
    now: NOW,
    plans: [plan()],
    evidence: [{
      evidence_id: 'E1',
      goal_id: 'M27-01-01',
      task_id: 'T1',
      type: 'approval',
      verification_status: 'verified',
      verified_at: '2027-04-01T00:00:00+09:00'
    }],
    changeLog: log
  });
  const goal = report.goals.find(item => item.id === 'M27-01-01');
  assert.equal(goal.evidence.verified, 1);
  assert.equal(goal.changeCount, 1);
  assert.equal(report.rates.evidenceCoverage, 0.0167);
});

test('report reuses DATA-06 progress for verified events', () => {
  const dataset = syntheticDataset();
  const goal = dataset.goals.find(item => item.method === 'sum');
  dataset.sources.manual.status = 'connected';
  const report = buildKpiReport(dataset, {
    now: NOW,
    events: [{
      event_id: 'e1',
      goal_id: goal.id,
      source_id: 'manual',
      source_record_id: 'r1',
      metric: 'value',
      period: '2027-01',
      value: goal.target,
      verification_status: 'verified'
    }]
  });
  const row = report.goals.find(item => item.id === goal.id);
  assert.equal(row.progress, 100);
  assert.equal(row.status, 'achieved');
  assert.equal(report.counts.measured, 1);
  assert.equal(report.rates.overallProgress, 100);
  const view = buildLifePlannerView(dataset, { now: NOW });
  assert.equal(view.goals.find(item => item.id === goal.id).progress, null);
});

test('alerts flag unmapped and evidence gaps', () => {
  const dataset = syntheticDataset();
  dataset.goals[1].bucket_ids = [];
  dataset.buckets.forEach(bucket => {
    bucket.goal_ids = bucket.goal_ids.filter(id => id !== dataset.goals[1].id);
  });
  const report = buildKpiReport(dataset, { now: NOW, plans: [plan()] });
  const alerts = buildKpiAlerts(report);
  assert.ok(alerts.some(item => item.code === 'GOAL_UNMAPPED'));
  assert.ok(alerts.some(item => item.code === 'TASK_WITHOUT_EVIDENCE'));
  assert.ok(alerts.some(item => item.code === 'NO_ACTION_PLAN'));
  assert.ok(alerts.some(item => item.code === 'SOURCE_NOT_CONNECTED'));
});

test('public view hides titles and figures', () => {
  const dataset = syntheticDataset();
  const report = buildKpiReport(dataset, { now: NOW, plans: [plan()] });
  const publicView = buildKpiPublicView(report);
  const text = JSON.stringify(publicView);
  assert.ok(!text.includes('합성 목표'));
  assert.ok(!text.includes('합성 업무'));
  assert.ok(!text.includes('합성 중심 목표'));
  assert.equal(publicView.counts.goals, 64);
  assert.equal(publicView.notConnected, true);
});

test('counts separate the full set from the weighted set', () => {
  const dataset = syntheticDataset();
  const report = buildKpiReport(dataset, { now: NOW });
  assert.equal(report.counts.totalGoals, 64);
  assert.equal(report.counts.weightedGoals, 60);
  assert.equal(report.counts.userActionGoals, 64);
  assert.equal(report.counts.aiContributableGoals, 0);
  const withBusiness = syntheticDataset();
  withBusiness.goals[0].source = 'ledger';
  const mixed = buildKpiReport(withBusiness, { now: NOW });
  assert.equal(mixed.counts.aiContributableGoals, 1);
});

test('public view withholds personal rates by default', () => {
  const dataset = syntheticDataset();
  const report = buildKpiReport(dataset, { now: NOW });
  const hidden = buildKpiPublicView(report);
  assert.equal(hidden.progressExposed, false);
  assert.equal(hidden.rates.measurementRate, null);
  assert.equal(hidden.counts.measured, null);
  const shown = buildKpiPublicView(report, { exposeProgress: true });
  assert.equal(shown.progressExposed, true);
  assert.equal(shown.rates.measurementRate, 0);
});

test('report does not mutate the dataset', () => {
  const dataset = syntheticDataset();
  const before = JSON.stringify(dataset);
  buildKpiReport(dataset, { now: NOW, plans: [plan()] });
  assert.equal(JSON.stringify(dataset), before);
});

console.log(`DATA-07: ALL ${count} TEST GROUPS PASSED`);
