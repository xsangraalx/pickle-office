import assert from 'node:assert/strict';
import {
  SCHEMA_VERSION,
  TASK_ID,
  LEARNING_TYPE,
  LEARNING_STATUS,
  BOOK_STATUS,
  LEARNING_SOURCE,
  ACTOR,
  ACTIVITY,
  CONNECTION,
  LEARNING_ERROR,
  bookKey,
  normalizeSessions,
  normalizeBooks,
  summarizeBooks,
  userStudyMinutes,
  createMillieAdapter,
  createLearningHubAdapter,
  buildLearningView,
  buildLearningPublicView,
  buildLearningAlerts
} from '../../modules/data/learning.mjs';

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
        target: 100,
        method,
        source: area === 7 ? 'learning' : 'manual',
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
        weight: 1,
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
    vision: '합성 중심 목표',
    areas,
    goals,
    old_audit: goals.map((goal, index) => ({
      ref: String(index + 1), title: `이전 ${index + 1}`, classification: '유지',
      destinations: [goal.id], note: '합성'
    })),
    new_audit: goals.map((goal, index) => ({
      ref: String(index + 1), destination: goal.id, classification: '유지', note: '합성'
    })),
    sources: Object.fromEntries(
      Object.entries(statuses).map(([id, status]) => [id, { status, candidate: id, rule: `${id} rule` }])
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
const queued = [];
function test(name, fn) {
  queued.push([name, fn]);
}

const session = (overrides = {}) => ({
  id: 'S1',
  type: LEARNING_TYPE.STUDY,
  topic: '합성 학습',
  started_at: '2027-02-01T20:00:00+09:00',
  minutes: 60,
  status: LEARNING_STATUS.COMPLETED,
  source: LEARNING_SOURCE.MANUAL,
  actor: ACTOR.USER,
  verification_status: 'verified',
  goal_id: 'M27-07-01',
  applied_to_work: false,
  ...overrides
});

const book = (overrides = {}) => ({
  id: 'BK1',
  title: '합성 책',
  author: '합성 저자',
  status: BOOK_STATUS.READING,
  started_at: '2027-01-05',
  minutes: 120,
  ...overrides
});

/* 1. Sessions */
test('valid session passes', () => {
  const result = normalizeSessions([session()], { dataset: syntheticDataset() });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.items[0].activity, ACTIVITY.USER_STUDY);
});

test('invalid session fields are reported', () => {
  const result = normalizeSessions([session({
    type: 'magic', status: 'unknown', source: 'nowhere', actor: 'robot',
    started_at: 'not-a-date', minutes: -1
  })], { dataset: syntheticDataset() });
  assert.equal(result.ok, false);
  const codes = new Set(result.errors.map(item => item.code));
  for (const code of [
    LEARNING_ERROR.SESSION_TYPE_INVALID,
    LEARNING_ERROR.SESSION_STATUS_INVALID,
    LEARNING_ERROR.SESSION_SOURCE_INVALID,
    LEARNING_ERROR.SESSION_ACTOR_INVALID,
    LEARNING_ERROR.SESSION_TIME_INVALID,
    LEARNING_ERROR.SESSION_DURATION_INVALID
  ]) {
    assert.ok(codes.has(code), code);
  }
});

test('duplicate session id is rejected', () => {
  const result = normalizeSessions([session(), session()], { dataset: syntheticDataset() });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(item => item.code === LEARNING_ERROR.SESSION_ID_DUPLICATE));
});

test('unknown goal is rejected and AI link warns', () => {
  const unknown = normalizeSessions([session({ goal_id: 'M27-09-09' })], { dataset: syntheticDataset() });
  assert.ok(unknown.errors.some(item => item.code === LEARNING_ERROR.SESSION_GOAL_UNKNOWN));
  const ai = normalizeSessions([session({ actor: ACTOR.AI, source: LEARNING_SOURCE.AI })], { dataset: syntheticDataset() });
  assert.equal(ai.ok, true);
  assert.ok(ai.warnings.some(item => item.code === 'AI_SESSION_LINKED_TO_GOAL'));
  assert.equal(ai.items[0].activity, ACTIVITY.AI_SUMMARY);
});

test('AI work never counts as user study minutes', () => {
  const result = normalizeSessions([
    session({ id: 'U1', minutes: 60 }),
    session({ id: 'A1', actor: ACTOR.AI, source: LEARNING_SOURCE.AI, minutes: 300 })
  ], { dataset: syntheticDataset() });
  assert.equal(userStudyMinutes(result.items), 60);
});

test('only completed and verified user sessions count', () => {
  const result = normalizeSessions([
    session({ id: 'U1', minutes: 30 }),
    session({ id: 'U2', minutes: 90, verification_status: 'unverified' }),
    session({ id: 'U3', minutes: 45, status: LEARNING_STATUS.IN_PROGRESS })
  ], { dataset: syntheticDataset() });
  assert.equal(userStudyMinutes(result.items), 30);
});

/* 2. Reading */
test('book identity ignores spacing and brackets', () => {
  assert.equal(bookKey({ title: '합성 책', author: '합성 저자' }), '합성 책|합성 저자');
  assert.equal(
    bookKey({ title: '  합성(개정판) 책 ', author: '합성  저자' }),
    '합성 개정판 책|합성 저자'
  );
});

test('same book is de-duplicated', () => {
  const result = normalizeBooks([
    book(),
    book({ id: 'BK2', title: '  합성 책 ', author: '합성 저자' })
  ]);
  assert.equal(result.items.length, 1);
  assert.ok(result.warnings.some(item => item.code === 'BOOK_DUPLICATE'));
});

test('the same book read again keeps both readings (QA-55)', () => {
  const result = normalizeBooks([
    book({ id: 'R1', started_at: '2027-01-05', finished_at: '2027-02-01' }),
    book({ id: 'R2', started_at: '2027-06-01', finished_at: '2027-06-20' })
  ]);
  assert.equal(result.items.length, 2);
  assert.equal(result.items[0].readingNumber, 1);
  assert.equal(result.items[1].readingNumber, 2);
  const summary = summarizeBooks(result.items);
  assert.equal(summary.distinctBooks, 1);
  assert.equal(summary.rereads, 1);
});

test('book dates and status are validated', () => {
  const result = normalizeBooks([
    book({ status: 'magic' }),
    book({ id: 'BK3', started_at: '2027-05-01', finished_at: '2027-04-01' }),
    book({ id: 'BK4', minutes: -5 })
  ]);
  const codes = new Set(result.errors.map(item => item.code));
  assert.ok(codes.has(LEARNING_ERROR.BOOK_STATUS_INVALID));
  assert.ok(codes.has(LEARNING_ERROR.BOOK_DATE_INVALID));
  assert.ok(codes.has(LEARNING_ERROR.BOOK_MINUTES_INVALID));
});

test('reading summary separates AI summaries from user notes', () => {
  const result = normalizeBooks([
    book({ notes: '합성 노트' }),
    book({ id: 'BK2', title: '다른 책', ai_summary: 'AI 요약', status: BOOK_STATUS.FINISHED })
  ]);
  const summary = summarizeBooks(result.items);
  assert.equal(summary.total, 2);
  assert.equal(summary.finished, 1);
  assert.equal(summary.withNotes, 1);
  assert.equal(summary.aiSummaries, 1);
});

/* 3. Millie adapter */
test('millie stays NOT_CONNECTED without a connector', async () => {
  const millie = createMillieAdapter();
  assert.equal(millie.status, CONNECTION.NOT_CONNECTED);
  assert.equal(millie.capabilities.officialApi, false);
  assert.equal(millie.capabilities.loginAutomation, false);
  assert.equal(millie.capabilities.credentialStorage, false);
  assert.equal(millie.capabilities.paidApi, false);
  const result = await millie.fetchRemote();
  assert.equal(result.status, CONNECTION.NOT_CONNECTED);
});

test('millie maps manual and screenshot rows', () => {
  const millie = createMillieAdapter();
  const manual = millie.normalizeImport({
    mode: 'manual',
    records: [{ title: '합성 책', author: '합성 저자', minutes: 30 }]
  });
  assert.equal(manual.books.length, 1);
  assert.equal(manual.books[0].source, LEARNING_SOURCE.MILLIE);
  const screenshot = millie.normalizeImport({
    mode: 'screenshot',
    records: [{ title: '스크린샷 책', finished_at: '2027-03-01' }]
  });
  assert.equal(screenshot.books[0].source, LEARNING_SOURCE.SCREENSHOT);
  assert.equal(screenshot.books[0].status, BOOK_STATUS.FINISHED);
  assert.equal(screenshot.books[0].verification_status, 'unverified');
});

test('millie rejects an unknown import mode', () => {
  const millie = createMillieAdapter();
  assert.throws(() => millie.normalizeImport({ mode: 'api', records: [] }), /MILLIE_UNAVAILABLE/);
});

/* 4. Learning Hub adapter */
test('hub separates page access from data connection', async () => {
  const pageOnly = createLearningHubAdapter({ pageAvailable: true });
  assert.equal(pageOnly.pageAccess, 'available');
  assert.equal(pageOnly.dataConnection, CONNECTION.NOT_CONNECTED);
  const loaded = await pageOnly.load();
  assert.equal(loaded.records.length, 0);

  const withData = createLearningHubAdapter({
    pageAvailable: true,
    records: [{ id: 'H1' }]
  });
  assert.equal(withData.dataConnection, CONNECTION.READ_ONLY);
  assert.equal((await withData.load()).records.length, 1);
  assert.equal(withData.accessMode, 'read_only');
});

/* 5. View */
test('learning view aggregates sessions and reading', () => {
  const dataset = syntheticDataset();
  const view = buildLearningView(dataset, {
    now: NOW,
    sessions: [
      session({ id: 'S1', minutes: 60 }),
      session({ id: 'S2', minutes: 30, applied_to_work: true }),
      session({ id: 'S3', actor: ACTOR.AI, source: LEARNING_SOURCE.AI, minutes: 999 })
    ],
    books: [book(), book({ id: 'BK2', title: '두 번째 책', status: BOOK_STATUS.FINISHED })]
  });
  assert.equal(view.task, TASK_ID);
  assert.equal(view.schemaVersion, SCHEMA_VERSION);
  assert.equal(view.totals.sessions, 3);
  assert.equal(view.totals.minutes, 1089);
  assert.equal(view.totals.userVerifiedMinutes, 90);
  assert.equal(view.activity.aiSummaries, 1);
  assert.equal(view.activity.userStudySessions, 1);
  assert.equal(view.activity.workApplications, 1);
  assert.equal(view.reading.total, 2);
  assert.equal(view.reading.finished, 1);
});

test('learning view links goals to DATA-06 progress', () => {
  const dataset = syntheticDataset();
  const view = buildLearningView(dataset, {
    now: NOW,
    sessions: [session({ goal_id: 'M27-07-01' })]
  });
  const linked = view.linkedGoals.find(goal => goal.goalId === 'M27-07-01');
  assert.ok(linked);
  assert.equal(linked.sessions, 1);
  assert.equal(linked.progress, null);
  assert.equal(view.learningGoalIds.length, 8);
});

test('learning view reports connections', () => {
  const dataset = syntheticDataset();
  const view = buildLearningView(dataset, { now: NOW });
  assert.equal(view.connections.millie, CONNECTION.NOT_CONNECTED);
  assert.equal(view.connections.learningHubData, CONNECTION.NOT_CONNECTED);
  assert.equal(view.dataIntegration, 'NOT_CONNECTED');
});

test('learning alerts flag AI-only study and missing connections', () => {
  const dataset = syntheticDataset();
  const view = buildLearningView(dataset, {
    now: NOW,
    sessions: [session({ id: 'S1', actor: ACTOR.AI, source: LEARNING_SOURCE.AI })]
  });
  const alerts = buildLearningAlerts(view).map(item => item.code);
  assert.ok(alerts.includes('AI_ONLY_NO_USER_STUDY'));
  assert.ok(alerts.includes('MILLIE_NOT_CONNECTED'));
  assert.ok(alerts.includes('LEARNING_HUB_DATA_NOT_CONNECTED'));
});

test('public learning view hides minutes and notes by default', () => {
  const dataset = syntheticDataset();
  const view = buildLearningView(dataset, {
    now: NOW,
    sessions: [session()],
    books: [book({ notes: '합성 노트' })]
  });
  const publicView = buildLearningPublicView(view);
  const text = JSON.stringify(publicView);
  assert.ok(!text.includes('합성 노트'));
  assert.ok(!text.includes('합성 책'));
  assert.ok(!text.includes('합성 학습'));
  assert.equal(publicView.totals.minutes, null);
  assert.equal(publicView.progressExposed, false);
  const shown = buildLearningPublicView(view, { exposeProgress: true });
  assert.equal(shown.totals.minutes, 60);
});

test('learning view does not mutate inputs', () => {
  const dataset = syntheticDataset();
  const sessions = [session()];
  const books = [book()];
  const before = JSON.stringify({ sessions, books });
  buildLearningView(dataset, { now: NOW, sessions, books });
  assert.equal(JSON.stringify({ sessions, books }), before);
});

for (const [name, fn] of queued) {
  await fn();
  count++;
  console.log('PASS', name);
}

console.log(`DATA-08: ALL ${count} TEST GROUPS PASSED`);
