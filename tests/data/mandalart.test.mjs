import assert from 'node:assert/strict';
import {
  validateDataset,
  buildGrid,
  buildIndexes,
  normalizeEvents,
  parsePeriod,
  computeGoalProgress,
  aggregateProgress,
  buildLifePlannerView,
  createPublicView,
  computeGrowthLevel,
  createYearRegistry,
  connectionFromRegistryStatus,
  sourceGoalIndex,
  createApprovalRecord,
  verifyApprovalRecord,
  METHOD,
  PROGRESS_REASON,
  DATA_INTEGRATION,
  UNIT
} from '../../modules/data/mandalart.mjs';

const NOW = Date.UTC(2027, 5, 15); // 2027-06-15T00:00:00Z
const METHODS = [
  'sum', 'active', 'verified_count', 'weekly_count',
  'weekly_hours', 'daily_hours', 'monthly', 'quarterly',
  'streak3', 'q4_monthly_min', 'lower', 'ratio',
  'reserve_months', 'milestone', 'validation', 'stretch'
];

function unitFor(method) {
  if (method === 'weekly_hours' || method === 'daily_hours') return UNIT.HOURS;
  if (method === 'ratio') return UNIT.PERCENT;
  if (method === 'reserve_months') return UNIT.MONTHS;
  return UNIT.COUNT;
}

function methodAt(area, slot) {
  return METHODS[((area - 1) * 8 + slot - 1) % METHODS.length];
}

function syntheticDataset(year = 2027) {
  const yy = String(year).slice(-2);
  const areas = Array.from({ length: 8 }, (_, index) => ({
    id: `A0${index + 1}`,
    title: `합성 영역 ${index + 1}`
  }));
  const goals = [];
  for (let area = 1; area <= 8; area++) {
    for (let slot = 1; slot <= 8; slot++) {
      const method = methodAt(area, slot);
      const index = (area - 1) * 8 + slot - 1;
      const bucketId = `B${String((index % 40) + 1).padStart(2, '0')}`;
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
        unit: unitFor(method),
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
  const sourceStatuses = {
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
  const sources = Object.fromEntries(
    Object.entries(sourceStatuses).map(([id, status]) => [
      id,
      { status, candidate: id, rule: `${id} rule` }
    ])
  );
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
    sources,
    roadmap: {
      2031: '중간 점검',
      long_term: { net_worth_including_business: 1000000000 }
    },
    rules: {
      privacy: 'private only',
      roles: {
        채티: 'strategy',
        꼬미: 'life planner',
        피클: 'implementation',
        포로리: 'brand',
        곰뎅: 'review',
        사용자: 'approval'
      },
      event_schema: ['event_id', 'goal_id', 'period', 'value']
    },
    buckets
  };
}

function goalOf(dataset, area, slot) {
  return dataset.goals.find(goal => goal.area === area && goal.slot === slot);
}

function goalWithMethod(dataset, method) {
  return dataset.goals.find(goal => goal.method === method);
}

let count = 0;
function test(name, fn) {
  fn();
  count++;
  console.log('PASS', name);
}

function close(actual, expected, tolerance = 0.01) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${actual} != ${expected}`
  );
}

function event(overrides = {}) {
  return {
    event_id: `e-${Math.random().toString(16).slice(2)}`,
    goal_id: 'M27-01-01',
    source_id: 'ledger',
    source_record_id: 'r1',
    metric: 'value',
    period: '2027-01',
    value: 100,
    unit: 'count',
    observed_at: '2027-01-31T00:00:00Z',
    verified_at: '2027-02-01T00:00:00Z',
    verification_status: 'verified',
    ...overrides
  };
}

/* 1. Structure */
test('valid synthetic dataset', () => {
  const report = validateDataset(syntheticDataset());
  assert.equal(report.ok, true, JSON.stringify(report.errors.slice(0, 3)));
  assert.deepEqual(
    [report.stats.areas, report.stats.goals, report.stats.buckets],
    [8, 64, 40]
  );
  assert.equal(report.stats.oldAuditRows, 64);
  assert.equal(report.stats.newAuditRows, 64);
  assert.equal(report.stats.goalBucketLinks, report.stats.bucketGoalLinks);
});

test('dataset is not mutated', () => {
  const dataset = syntheticDataset();
  const before = JSON.stringify(dataset);
  validateDataset(dataset);
  buildGrid(dataset);
  buildLifePlannerView(dataset, { now: NOW });
  assert.equal(JSON.stringify(dataset), before);
});

test('year mismatch is rejected', () => {
  const report = validateDataset(syntheticDataset(), { year: 2028 });
  assert.equal(report.ok, false);
  assert.ok(report.errors.some(item => item.code === 'YEAR_MISMATCH'));
});

/* 2. Validation errors */
test('duplicate area id', () => {
  const dataset = syntheticDataset();
  dataset.areas[1].id = 'A01';
  const report = validateDataset(dataset);
  assert.ok(report.errors.some(item => item.code === 'AREA_ID_DUPLICATE'));
});

test('missing slot', () => {
  const dataset = syntheticDataset();
  dataset.goals.pop();
  dataset.buckets.forEach(bucket => {
    bucket.goal_ids = bucket.goal_ids.filter(id => id !== 'M27-08-08');
  });
  dataset.old_audit.pop();
  dataset.new_audit.pop();
  const report = validateDataset(dataset);
  assert.ok(report.errors.some(item => item.code === 'GOAL_COUNT'));
  assert.ok(report.errors.some(item => item.code === 'GOAL_SLOT_MISSING'));
});

test('unknown method and unit', () => {
  const dataset = syntheticDataset();
  dataset.goals[0].method = 'magic';
  dataset.goals[1].unit = 'bottles';
  const report = validateDataset(dataset);
  assert.ok(report.errors.some(item => item.code === 'GOAL_METHOD_INVALID'));
  assert.ok(report.errors.some(item => item.code === 'GOAL_UNIT_INVALID'));
});

test('unknown source', () => {
  const dataset = syntheticDataset();
  dataset.goals[0].source = 'nowhere';
  const report = validateDataset(dataset);
  assert.ok(report.errors.some(item => item.code === 'GOAL_SOURCE_UNKNOWN'));
});

test('one-way bucket link', () => {
  const dataset = syntheticDataset();
  dataset.buckets[0].goal_ids.push('M27-02-02');
  const report = validateDataset(dataset);
  assert.ok(report.errors.some(item => item.code === 'LINK_ONE_WAY'));
});

test('dangling bucket reference', () => {
  const dataset = syntheticDataset();
  dataset.goals[0].bucket_ids.push('B99');
  const report = validateDataset(dataset);
  assert.ok(report.errors.some(item => item.code === 'GOAL_BUCKET_UNKNOWN'));
});

test('dangling audit destination', () => {
  const dataset = syntheticDataset();
  dataset.new_audit[0].destination = 'M27-09-09';
  const report = validateDataset(dataset);
  assert.ok(report.errors.some(item => item.code === 'AUDIT_GOAL_UNKNOWN'));
});

test('wrong year goal id', () => {
  const dataset = syntheticDataset();
  dataset.goals[0].id = 'M28-01-01';
  const report = validateDataset(dataset);
  assert.ok(report.errors.some(item => item.code === 'GOAL_ID_YEAR_MISMATCH'));
});

test('missing role', () => {
  const dataset = syntheticDataset();
  delete dataset.rules.roles['사용자'];
  const report = validateDataset(dataset);
  assert.ok(report.errors.some(item => item.code === 'RULE_ROLE_MISSING'));
});

test('initial value warning', () => {
  const dataset = syntheticDataset();
  dataset.goals[0].progress = 12;
  const report = validateDataset(dataset);
  assert.equal(report.ok, true);
  assert.ok(report.warnings.some(item => item.code === 'INITIAL_PROGRESS_NOT_NULL'));
});

/* 3. Grid */
test('9x9 grid layout', () => {
  const dataset = syntheticDataset();
  const grid = buildGrid(dataset);
  assert.equal(grid.rows.length, 9);
  assert.ok(grid.rows.every(row => row.length === 9));
  assert.equal(grid.rows[4][4].kind, 'center');
  assert.equal(grid.rows[4][4].text, '합성 중심 목표');
  const labels = grid.rows.flat().filter(cell => cell.kind === 'area-label');
  assert.equal(labels.length, 8);
  const titles = grid.rows.flat().filter(cell => cell.kind === 'area-title');
  assert.equal(titles.length, 8);
  const goals = grid.rows.flat().filter(cell => cell.kind === 'goal');
  assert.equal(goals.length, 64);
  assert.equal(new Set(goals.map(cell => cell.goalId)).size, 64);
  assert.equal(grid.blocks.length, 8);
  assert.ok(grid.blocks.every(block => block.goals.length === 8));
});

test('grid keeps area slot order', () => {
  const dataset = syntheticDataset();
  const grid = buildGrid(dataset);
  const block = grid.blocks[0];
  assert.equal(block.areaId, 'A01');
  assert.deepEqual(block.goals.map(goal => goal.slot), [1, 2, 3, 4, 5, 6, 7, 8]);
});

/* 4. Events */
test('period parsing', () => {
  assert.equal(parsePeriod('2027-03').kind, 'month');
  assert.equal(parsePeriod('2027-03-05').kind, 'day');
  assert.equal(parsePeriod('2027-Q2').kind, 'quarter');
  assert.equal(parsePeriod('2027-W09').kind, 'week');
  assert.equal(parsePeriod('2027').kind, 'year');
  assert.equal(parsePeriod('2027-13'), null);
  assert.equal(parsePeriod('2027-02-30'), null);
  assert.equal(parsePeriod('nonsense'), null);
});

test('event deduplication and filtering', () => {
  const events = [
    event({ source_record_id: 'a', period: '2027-01', value: 10 }),
    event({ source_record_id: 'a', period: '2027-01', value: 10 }),
    event({ source_record_id: 'a', period: '2027-02', value: 20 }),
    event({ source_record_id: 'b', verification_status: 'unverified' }),
    event({ source_record_id: 'c', period: '2027-12' }),
    event({ source_record_id: 'd', period: '2026-12' }),
    event({ source_record_id: 'e', period: 'bad' })
  ];
  const normalized = normalizeEvents(events, { year: 2027, now: NOW });
  assert.equal(normalized.items.length, 2);
  const codes = normalized.rejected.map(item => item.code).sort();
  assert.deepEqual(
    codes,
    ['FUTURE_PERIOD', 'INVALID_PERIOD', 'NOT_VERIFIED', 'OUT_OF_YEAR']
  );
});

test('one record linked to two goals counts once per goal', () => {
  const events = [
    event({ goal_id: 'M27-01-01', source_record_id: 'x', value: 50 }),
    event({ goal_id: 'M27-01-02', source_record_id: 'x', value: 50 })
  ];
  const normalized = normalizeEvents(events, { year: 2027, now: NOW });
  assert.equal(normalized.items.length, 1);
  assert.deepEqual(normalized.items[0].goalIds.sort(), ['M27-01-01', 'M27-01-02']);
});

/* 5. Progress */
test('sum progress and clamp', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'sum');
  const events = normalizeEvents([
    event({ goal_id: goal.id, period: '2027-01', source_record_id: 's1', value: 40 }),
    event({ goal_id: goal.id, period: '2027-02', source_record_id: 's2', value: 10 })
  ], { year: 2027, now: NOW });
  const result = computeGoalProgress(goal, { events, now: NOW, year: 2027 });
  assert.equal(result.progress, 50);
  assert.equal(result.actual, 50);

  const high = computeGoalProgress(goal, {
    events: normalizeEvents([
      event({ goal_id: goal.id, value: 150 })
    ], { year: 2027, now: NOW }),
    now: NOW,
    year: 2027
  });
  assert.equal(high.progress, 100);
});

test('no events gives null progress', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'sum');
  const result = computeGoalProgress(goal, { events: [], now: NOW, year: 2027 });
  assert.equal(result.progress, null);
  assert.equal(result.status, 'unmeasured');
  assert.equal(result.reason, PROGRESS_REASON.NO_VERIFIED_DATA);
});

test('unconnected source reports NOT_CONNECTED', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'sum');
  const result = computeGoalProgress(goal, {
    events: [],
    now: NOW,
    year: 2027,
    connected: false
  });
  assert.equal(result.reason, PROGRESS_REASON.NOT_CONNECTED);
  assert.equal(result.progress, null);
});

test('active uses the latest closed period', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'active');
  const result = computeGoalProgress(goal, {
    events: normalizeEvents([
      event({ goal_id: goal.id, period: '2027-01', value: 20, source_record_id: 'a1' }),
      event({ goal_id: goal.id, period: '2027-04', value: 50, source_record_id: 'a2' }),
      event({ goal_id: goal.id, period: '2027-08', value: 90, source_record_id: 'a3' })
    ], { year: 2027, now: NOW }),
    now: NOW,
    year: 2027
  });
  assert.equal(result.actual, 50);
  assert.equal(result.progress, 50);
});

test('verified count', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'verified_count');
  goal.target = 3;
  const events = Array.from({ length: 3 }, (_, index) =>
    event({ goal_id: goal.id, source_record_id: `v${index}`, period: `2027-0${index + 1}` })
  );
  const result = computeGoalProgress(goal, {
    events: normalizeEvents(events, { year: 2027, now: NOW }),
    now: NOW,
    year: 2027
  });
  assert.equal(result.actual, 3);
  assert.equal(result.progress, 100);
  assert.equal(result.status, 'achieved');
});

test('streak3 counts the longest consecutive run', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'streak3');
  goal.target = 100;
  const result = computeGoalProgress(goal, {
    events: normalizeEvents([
      event({ goal_id: goal.id, period: '2027-01', value: 120, source_record_id: 'm1' }),
      event({ goal_id: goal.id, period: '2027-02', value: 130, source_record_id: 'm2' }),
      event({ goal_id: goal.id, period: '2027-03', value: 90, source_record_id: 'm3' }),
      event({ goal_id: goal.id, period: '2027-04', value: 150, source_record_id: 'm4' })
    ], { year: 2027, now: NOW }),
    now: NOW,
    year: 2027
  });
  assert.equal(result.actual, 2);
  close(result.progress, 66.67);
});

test('q4 monthly minimum is provisional before December closes', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'q4_monthly_min');
  const result = computeGoalProgress(goal, {
    events: normalizeEvents([
      event({ goal_id: goal.id, period: '2027-10', value: 60, source_record_id: 'q1' }),
      event({ goal_id: goal.id, period: '2027-11', value: 80, source_record_id: 'q2' })
    ], { year: 2027, now: Date.UTC(2027, 11, 20) }),
    now: Date.UTC(2027, 11, 20),
    year: 2027
  });
  assert.equal(result.actual, 60);
  assert.equal(result.progress, 60);
  assert.equal(result.provisional, true);
});

test('lower is better uses the median', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'lower');
  goal.target = 10;
  const build = values => normalizeEvents(
    values.map((value, index) =>
      event({ goal_id: goal.id, period: `2027-0${index + 1}`, value, source_record_id: `l${index}` })
    ),
    { year: 2027, now: NOW }
  );
  assert.equal(computeGoalProgress(goal, {
    events: build([5, 10, 15]), now: NOW, year: 2027
  }).progress, 100);
  assert.equal(computeGoalProgress(goal, {
    events: build([15, 20, 25]), now: NOW, year: 2027
  }).progress, 50);
});

test('ratio percent is not scaled twice', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'ratio');
  goal.target = 30;
  const result = computeGoalProgress(goal, {
    now: NOW,
    year: 2027,
    inputs: { [goal.id]: { component: 15, total: 100, verified: true } }
  });
  assert.equal(result.actual, 15);
  assert.equal(result.progress, 50);
  assert.equal(result.detail.percentAlreadyScaled, true);

  const missing = computeGoalProgress(goal, { now: NOW, year: 2027 });
  assert.equal(missing.progress, null);
  assert.equal(missing.reason, PROGRESS_REASON.FORMULA_NEEDS_REVIEW);
});

test('ratio stays null when the classification is unverified', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'ratio');
  goal.target = 30;
  const result = computeGoalProgress(goal, {
    now: NOW,
    year: 2027,
    inputs: { [goal.id]: { component: 15, total: 100 } }
  });
  assert.equal(result.progress, null);
  assert.equal(result.reason, PROGRESS_REASON.EVIDENCE_REQUIRED);
});

test('ratio with zero total returns null', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'ratio');
  goal.target = 30;
  const result = computeGoalProgress(goal, {
    now: NOW,
    year: 2027,
    inputs: { [goal.id]: { component: 15, total: 0, verified: true } }
  });
  assert.equal(result.progress, null);
  assert.equal(result.reason, PROGRESS_REASON.INVALID_INPUT);
});

test('reserve months', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'reserve_months');
  goal.target = 6;
  const result = computeGoalProgress(goal, {
    now: NOW,
    year: 2027,
    inputs: { [goal.id]: { liquidAssets: 12000000, monthlyEssentialCost: 2000000 } }
  });
  assert.equal(result.actual, 6);
  assert.equal(result.progress, 100);
});

test('monthly rewards the approved roadmap and recorded months', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'monthly');
  const events = Array.from({ length: 6 }, (_, index) =>
    event({
      goal_id: goal.id,
      period: `2027-0${index + 1}`,
      source_record_id: `mo${index}`
    })
  );
  const result = computeGoalProgress(goal, {
    events: normalizeEvents(events, { year: 2027, now: Date.UTC(2027, 6, 15) }),
    now: Date.UTC(2027, 6, 15),
    year: 2027,
    approvals: { roadmapApproved: true }
  });
  assert.equal(result.actual, 6);
  assert.equal(result.progress, 75);
  assert.equal(result.provisional, true);
});

test('quarterly without roadmap approval keeps half of the score', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'quarterly');
  const events = [
    event({ goal_id: goal.id, period: '2027-Q1', source_record_id: 'qq1' }),
    event({ goal_id: goal.id, period: '2027-Q2', source_record_id: 'qq2' })
  ];
  const result = computeGoalProgress(goal, {
    events: normalizeEvents(events, { year: 2027, now: Date.UTC(2027, 6, 20) }),
    now: Date.UTC(2027, 6, 20),
    year: 2027,
    approvals: { roadmapApproved: false }
  });
  assert.equal(result.actual, 2);
  assert.equal(result.progress, 25);
});

test('weekly count uses the per-week threshold', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'weekly_count');
  goal.target = 3;
  const result = computeGoalProgress(goal, {
    events: normalizeEvents([
      event({ goal_id: goal.id, period: '2027-W01', value: 3, source_record_id: 'w1' }),
      event({ goal_id: goal.id, period: '2027-W02', value: 2, source_record_id: 'w2' }),
      event({ goal_id: goal.id, period: '2027-W03', value: 4, source_record_id: 'w3' })
    ], { year: 2027, now: NOW }),
    now: NOW,
    year: 2027
  });
  assert.equal(result.detail.metWeeks, 2);
  assert.equal(result.detail.weeklyThreshold, 3);
  close(result.progress, (2 / result.expectedPeriods) * 100);
});

test('daily hours compares against the daily threshold', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'daily_hours');
  goal.target = 7;
  const result = computeGoalProgress(goal, {
    events: normalizeEvents([
      event({ goal_id: goal.id, period: '2027-01-01', value: 8, source_record_id: 'd1' }),
      event({ goal_id: goal.id, period: '2027-01-02', value: 6, source_record_id: 'd2' }),
      event({ goal_id: goal.id, period: '2027-01-03', value: 8, source_record_id: 'd3' })
    ], { year: 2027, now: Date.UTC(2027, 0, 10) }),
    now: Date.UTC(2027, 0, 10),
    year: 2027
  });
  assert.equal(result.detail.metDays, 2);
  assert.equal(result.expectedPeriods, 9);
});

test('milestone needs verified evidence', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'milestone');
  assert.equal(computeGoalProgress(goal, { now: NOW, year: 2027 }).reason, PROGRESS_REASON.EVIDENCE_REQUIRED);
  assert.equal(computeGoalProgress(goal, {
    now: NOW, year: 2027, evidence: { [goal.id]: { verified: true, complete: false } }
  }).progress, 0);
  const done = computeGoalProgress(goal, {
    now: NOW, year: 2027, evidence: { [goal.id]: { verified: true, complete: true } }
  });
  assert.equal(done.progress, 100);
  assert.equal(done.status, 'achieved');
});

test('validation is a verified evidence gate', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'validation');
  assert.equal(computeGoalProgress(goal, { now: NOW, year: 2027 }).progress, null);
  const result = computeGoalProgress(goal, {
    now: NOW, year: 2027, evidence: { [goal.id]: { verified: true } }
  });
  assert.equal(result.progress, 100);
});

/* 6. Aggregation */
test('aggregation excludes stretch goals and reports coverage', () => {
  const dataset = syntheticDataset();
  const sum = goalWithMethod(dataset, 'sum');
  const stretch = goalWithMethod(dataset, 'stretch');
  const results = [
    {
      goalId: sum.id, weight: 1, progress: 50, expectedPeriods: 5, verifiedPeriods: 1
    },
    {
      goalId: stretch.id, weight: 0, progress: 100, expectedPeriods: 5, verifiedPeriods: 5
    }
  ];
  const overall = aggregateProgress(results);
  assert.equal(overall.score, 50);
  assert.equal(overall.excludedStretchGoals, 1);
  assert.equal(overall.eligibleGoals, 1);
  assert.equal(overall.complete, false);
});

test('view without connection keeps every score null', () => {
  const dataset = syntheticDataset();
  const view = buildLifePlannerView(dataset, { now: NOW });
  assert.equal(view.dataIntegration, DATA_INTEGRATION.NOT_CONNECTED);
  assert.equal(view.overall.score, null);
  assert.equal(view.overall.coverage, 0);
  assert.ok(view.goals.every(goal => goal.progress === null));
  assert.equal(view.goals.length, 64);
  assert.equal(view.areas.length, 8);
});

test('view with a connected source and verified events computes an area', () => {
  const dataset = syntheticDataset();
  dataset.sources.manual.status = 'connected';
  const goal = goalWithMethod(dataset, 'sum');
  const view = buildLifePlannerView(dataset, {
    now: NOW,
    events: [event({ goal_id: goal.id, value: 100 })]
  });
  assert.equal(view.dataIntegration, DATA_INTEGRATION.PARTIAL);
  const area = view.areas.find(item => item.id === `A0${goal.area}`);
  assert.equal(area.score, 100);
  assert.equal(area.measuredGoals, 1);
  assert.equal(view.overall.coverage, 0.0167);
});

/* 7. Public projection */
test('public view exposes no private content', () => {
  const dataset = syntheticDataset();
  const view = buildLifePlannerView(dataset, { now: NOW });
  const publicView = createPublicView(view);
  const text = JSON.stringify(publicView);
  assert.ok(!text.includes('합성 목표'));
  assert.ok(!text.includes('합성 영역'));
  assert.ok(!text.includes('합성 버킷'));
  assert.ok(!('title' in publicView.areas[0]));
  assert.equal(publicView.goalCount, 64);
  assert.equal(publicView.areaCount, 8);
  assert.equal(publicView.growth.level, 1);
});

test('public view hides personal aggregates unless exposed', () => {
  const dataset = syntheticDataset();
  const view = buildLifePlannerView(dataset, { now: NOW });
  const hidden = createPublicView(view);
  assert.equal(hidden.progressExposed, false);
  assert.equal(hidden.overall.score, null);
  assert.ok(hidden.areas.every(area => area.progress === null));
  const shown = createPublicView(view, { exposeProgress: true });
  assert.equal(shown.progressExposed, true);
});

test('user action goals ignore AI work, AI goals accept it', () => {
  const dataset = syntheticDataset();
  const userGoal = goalWithMethod(dataset, 'sum');
  userGoal.source = 'manual';
  const aiGoal = goalWithMethod(dataset, 'verified_count');
  aiGoal.source = 'ledger';
  const aiEvent = event({ actor: 'ai', goal_id: userGoal.id, value: 100 });
  const userProgress = computeGoalProgress(userGoal, {
    events: normalizeEvents([aiEvent], { year: 2027, now: NOW }),
    now: NOW,
    year: 2027
  });
  assert.equal(userProgress.progress, null);
  assert.equal(userProgress.actorExcluded, 1);
  const aiProgress = computeGoalProgress(aiGoal, {
    events: normalizeEvents([{ ...aiEvent, goal_id: aiGoal.id }], { year: 2027, now: NOW }),
    now: NOW,
    year: 2027
  });
  assert.equal(aiProgress.progress, 1);
  assert.equal(aiProgress.contribution, 'ai_contributable');
});

test('cross-year week records are marked, not silently dropped', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'weekly_count');
  goal.target = 1;
  const view = buildLifePlannerView(dataset, {
    now: Date.UTC(2027, 11, 31),
    events: [
      event({ goal_id: goal.id, period: '2027-W52', value: 1, source_record_id: 'b1' })
    ]
  });
  assert.equal(view.eventSummary.accepted, 1);
  assert.equal(view.eventSummary.boundaryExcluded, 1);
});

test('growth needs verified coverage', () => {
  assert.equal(computeGrowthLevel(null).level, 1);
  assert.equal(computeGrowthLevel({ verifiedCoverage: 0.2, score: 10 }).level, 2);
  assert.equal(computeGrowthLevel({ verifiedCoverage: 0.7, score: 10 }).level, 3);
  assert.equal(computeGrowthLevel({ verifiedCoverage: 1, score: 85 }).level, 4);
  assert.equal(
    computeGrowthLevel({ verifiedCoverage: 1, score: 90 }, { previousYearScore: 85 }).level,
    5
  );
});

/* 8. Year registry */
test('registry supports adding a new year as data only', () => {
  const registry = createYearRegistry();
  const base = syntheticDataset(2027);
  registry.register(base);
  const next = syntheticDataset(2028);
  registry.register(next);
  assert.deepEqual(registry.years(), [2027, 2028]);
  assert.equal(registry.get(2028).year, 2028);
  assert.equal(registry.latest().year, 2028);
  assert.equal(buildGrid(registry.get(2028)).rows[4][4].text, '합성 중심 목표');
});

test('registry keeps revision history immutable', () => {
  const registry = createYearRegistry();
  const dataset = syntheticDataset(2027);
  registry.register(dataset, { revision: 'r1', now: NOW });
  assert.throws(
    () => registry.register({ ...dataset, vision: '다른 비전' }, { revision: 'r1' }),
    /MANDALART_REVISION_CONFLICT/
  );
  registry.register({ ...dataset, vision: '두 번째 승인본' }, { revision: 'r2', now: NOW });
  const history = registry.history(2027);
  assert.deepEqual(history.map(item => item.revision), ['r1', 'r2']);
  assert.equal(registry.get(2027).vision, '두 번째 승인본');
  registry.setApproval(2027, 'r2', 'approved');
  assert.equal(registry.history(2027)[1].approval, 'approved');
  assert.throws(() => registry.setApproval(2027, 'r9', 'approved'), /MANDALART_REVISION_NOT_FOUND/);
});

test('registry rejects an invalid dataset', () => {
  const registry = createYearRegistry();
  const dataset = syntheticDataset(2027);
  dataset.goals[0].method = 'magic';
  assert.throws(() => registry.register(dataset), /MANDALART_INVALID:GOAL_METHOD_INVALID/);
});

test('registry bridge maps DATA-01 statuses without mutation', () => {
  const dataset = syntheticDataset();
  const before = JSON.stringify(dataset);
  assert.equal(connectionFromRegistryStatus('available'), 'connected');
  assert.equal(connectionFromRegistryStatus('stale'), 'candidate_verified');
  assert.equal(connectionFromRegistryStatus('unknown'), 'needs_binding');
  assert.equal(connectionFromRegistryStatus('error'), 'not_connected');
  assert.equal(connectionFromRegistryStatus('disabled'), 'not_connected');

  const index = sourceGoalIndex(dataset);
  assert.equal(index.manual.length, 64);

  const statuses = Object.fromEntries(
    Object.keys(dataset.sources)
      .filter(id => dataset.sources[id].status !== 'manual')
      .map(id => [id, 'available'])
  );
  const view = buildLifePlannerView(dataset, { now: NOW, registryStatuses: statuses });
  assert.equal(view.dataIntegration, DATA_INTEGRATION.CONNECTED);
  assert.equal(JSON.stringify(dataset), before);
});

test('weeks use the Asia/Seoul Monday to Sunday window', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'weekly_count');
  goal.target = 1;
  // 2027-01-03 23:00 KST is still Sunday of week 2026-W53; the first full
  // Seoul week of 2027 starts Monday 2027-01-04 00:00 KST.
  const week1 = parsePeriod('2027-W01');
  assert.equal(new Date(week1.start).toISOString(), '2027-01-03T15:00:00.000Z');
  const result = computeGoalProgress(goal, {
    events: normalizeEvents([
      event({
        goal_id: goal.id,
        period: '2027-W01',
        value: 1,
        source_record_id: 'k1',
        observed_at: '2027-01-04T00:30:00+09:00'
      })
    ], { year: 2027, now: Date.UTC(2027, 0, 11) }),
    now: Date.UTC(2027, 0, 11),
    year: 2027
  });
  assert.equal(result.detail.metWeeks, 1);
  assert.equal(result.expectedPeriods, 1);
});

test('a week is not observed when it crosses the year boundary', () => {
  const dataset = syntheticDataset();
  const goal = goalWithMethod(dataset, 'weekly_count');
  const result = computeGoalProgress(goal, {
    now: Date.UTC(2027, 11, 31),
    year: 2027
  });
  // 2027-W52 ends on 2028-01-03 KST, so it is not an observed week of 2027.
  const last = parsePeriod('2027-W52');
  assert.ok(new Date(last.end).toISOString() > '2027-12-31T15:00:00.000Z');
  assert.equal(result.expectedPeriods, 51);
});

test('approval record binds the message to the file hash', () => {
  const hash = 'a'.repeat(64);
  const record = createApprovalRecord({
    datasetVersion: '3.0-proposed',
    datasetHash: hash,
    approvalMessage: '합성 승인 메시지',
    approvedAt: '2026-12-01T15:43:00+09:00'
  });
  assert.equal(record.datasetHash, hash);
  assert.equal(verifyApprovalRecord(record, hash), true);
  assert.equal(verifyApprovalRecord(record, 'b'.repeat(64)), false);
  assert.throws(
    () => createApprovalRecord({ datasetVersion: '3.0', datasetHash: 'short', approvalMessage: 'x', approvedAt: '2026-12-01' }),
    /APPROVAL_HASH_INVALID/
  );
});

test('registry keeps the approval hash and message', () => {
  const registry = createYearRegistry();
  const dataset = syntheticDataset(2027);
  registry.register(dataset, { revision: 'r1', now: NOW });
  const hash = 'c'.repeat(64);
  const history = registry.setApproval(2027, 'r1', 'approved', {
    datasetHash: hash,
    approvalMessage: '합성 승인 메시지',
    approvedAt: '2026-12-01T15:43:00+09:00'
  });
  assert.equal(history[0].datasetHash, hash);
  assert.equal(history[0].approvalMessage, '합성 승인 메시지');
  assert.equal(history[0].approval, 'approved');
});

test('indexes resolve buckets both ways', () => {
  const dataset = syntheticDataset();
  const { bucketsByGoal, goalsByBucket } = buildIndexes(dataset);
  const goal = dataset.goals[3];
  const bucketId = goal.bucket_ids[0];
  assert.ok(goalsByBucket.get(bucketId).includes(goal.id));
  assert.ok(bucketsByGoal.get(goal.id).includes(bucketId));
});

console.log(`DATA-06: ALL ${count} TEST GROUPS PASSED`);
