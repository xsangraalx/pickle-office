/**
 * CEO WORKSPACE | 일정·마감·브리핑·직원 병목 계산 검증
 *
 * 지키는 규칙을 코드로 고정한다.
 *  - 확인할 수 없는 값(토큰 잔량·진행률)을 만들지 않는다
 *  - 직원 보고와 시스템 실측을 구분한다
 *  - 오래된 보고를 최신 상태로 쓰지 않는다
 *  - 일정에 마감을 합성만 하고 캘린더에 쓰지 않는다
 *  - /village 는 설계만, 쓰기는 꺼져 있다
 */
import assert from 'node:assert/strict';
import {
  CEO_STATUS,
  ddayBucket,
  ddayLabel,
  dayDiff,
  normalizeDeadline,
  normalizeDeadlines,
  deadlineCounts,
  normalizeSchedule,
  mergeDeadlinesIntoSchedule,
  visibleSchedule,
  scheduleKey,
  deadlineKey,
  staffState,
  staffBoard,
  detectBottlenecks,
  buildInbox,
  ceoBriefing,
  villageStorePlan,
  kstToday
} from '../../js/village-ceo.src.js';

const TODAY = '2026-12-01';
const NOW = Date.parse('2026-12-01T12:00:00+09:00');
const iso = (hoursAgo) => new Date(NOW - hoursAgo * 3600000).toISOString();

const queued = [];

queued.push(['dday buckets use 0 / 1-3 / 4+', () => {
  assert.equal(ddayBucket(0), 'today');
  assert.equal(ddayBucket(1), 'soon');
  assert.equal(ddayBucket(3), 'soon');
  assert.equal(ddayBucket(4), 'later');
  assert.equal(ddayBucket(-1), 'over');
  assert.equal(ddayBucket(null), 'none');
  assert.equal(ddayLabel(0), 'D-DAY');
  assert.equal(ddayLabel(2), 'D-2');
  assert.match(ddayLabel(-2), /지남/);
  assert.equal(dayDiff(TODAY, '2026-12-04'), 3);
}]);

queued.push(['deadline kind falls back to unknown without inventing', () => {
  const d = normalizeDeadline({ campaign: 'X', owner: '곰뎅', due: '2026-12-03' }, TODAY);
  assert.equal(d.kind, 'unknown');
  assert.equal(d.kindSource, 'missing');
  assert.equal(d.kindLabel, '미분류');
  const e = normalizeDeadline({ campaign: 'Y', kind: '체험단', due: '2026-12-03' }, TODAY);
  assert.equal(e.kind, '체험단');
  assert.equal(e.kindSource, 'field');
}]);

queued.push(['completed deadline is not counted as open', () => {
  const list = normalizeDeadlines([
    { campaign: 'a', due: '2026-12-01', completed: true },
    { campaign: 'b', due: '2026-12-01', status: '발행 완료', completed: true },
    { campaign: 'c', due: '2026-12-02' }
  ], TODAY);
  const counts = deadlineCounts(list, TODAY);
  assert.equal(counts.open, 1);
  assert.equal(counts.total, 3);
  assert.equal(list[2].bucket, 'soon');
}]);

queued.push(['schedule defends missing events key and merges deadlines', () => {
  const schedule = normalizeSchedule({
    days: [
      { date: TODAY, dow: '화', events: [{ id: 'e1', short: '회의', time: '10:00' }] },
      { date: '2026-12-02', dow: '수' }
    ]
  }, TODAY);
  assert.deepEqual(schedule.days[1].events, []);
  const deadlines = normalizeDeadlines([{ campaign: '공구', due: '2026-12-02', owner: '곰뎅' }], TODAY);
  const merged = mergeDeadlinesIntoSchedule(schedule, deadlines);
  assert.equal(merged.days[1].deadlineCount, 1);
  assert.equal(merged.days[0].deadlineCount, 0);
  assert.equal(merged.days[1].deadlines[0].label, '공구 마감');
}]);

queued.push(['hidden keys remove both calendar events and synthesized deadlines', () => {
  const schedule = normalizeSchedule({ days: [{ date: TODAY, dow: '화', events: [{ id: 'e1', short: '회의' }] }] }, TODAY);
  const deadlines = normalizeDeadlines([{ id: 'd1', campaign: '공구', due: TODAY }], TODAY);
  const merged = mergeDeadlinesIntoSchedule(schedule, deadlines);
  const hidden = visibleSchedule(merged, [scheduleKey(TODAY, 'e1'), deadlineKey(TODAY, 'd1')]);
  assert.equal(hidden.days[0].events.length, 0);
  assert.equal(hidden.days[0].deadlineCount, 0);
}]);

queued.push(['staff without report or task stays unknown', () => {
  const s = staffState({
    agent: { id: 'porori', name: '포로리' },
    tasks: [], approvals: [], blockers: [], now: NOW
  });
  assert.equal(s.state, CEO_STATUS.UNKNOWN);
  assert.equal(s.evidence, 'none');
}]);

queued.push(['quota exhausted comes only from a reported quota status', () => {
  const s = staffState({
    agent: { id: 'kkomi', name: '꼬미', quotaStatus: 'exhausted', quotaLabel: '한도 소진' },
    tasks: [{ id: 't1', title: '원고', assigneeId: 'kkomi', status: 'in_progress' }],
    approvals: [], blockers: [], now: NOW
  });
  assert.equal(s.state, CEO_STATUS.QUOTA_EXHAUSTED);
  assert.equal(s.evidence, 'report');
  assert.equal(s.quota.tokenBalance, null, '실제 토큰 잔량은 만들지 않는다');
  assert.equal(s.quota.note, '담당자 보고 기준');
}]);

queued.push(['approval wait is measured from the approval list', () => {
  const s = staffState({
    agent: { id: 'gomdeng', name: '곰뎅' },
    tasks: [{ id: 't1', title: '공구 원고', assigneeId: 'gomdeng', status: 'approval_pending' }],
    approvals: [{ id: 'a1', status: 'pending', title: '원고 등록', taskId: 't1' }],
    blockers: [], now: NOW
  });
  assert.equal(s.state, CEO_STATUS.WAITING_APPROVAL);
  assert.equal(s.evidence, 'measured');
}]);

queued.push(['dependency needs an explicit waitingOn; blocked alone is not inferred', () => {
  const withDep = staffState({
    agent: { id: 'kkomi', name: '꼬미' },
    tasks: [{ id: 't1', title: '발행', assigneeId: 'kkomi', status: 'blocked', waitingOn: 'chatty', blockedAt: iso(9) }],
    approvals: [], blockers: [], now: NOW
  });
  assert.equal(withDep.state, CEO_STATUS.WAITING_DEPENDENCY);
  assert.equal(withDep.sinceHours, 9);

  const noDep = staffState({
    agent: { id: 'kkomi', name: '꼬미' },
    tasks: [{ id: 't2', title: '발행', assigneeId: 'kkomi', status: 'blocked' }],
    approvals: [], blockers: [], now: NOW
  });
  assert.equal(noDep.state, CEO_STATUS.UNKNOWN, '대기 상대를 모르면 추정하지 않는다');
}]);

queued.push(['stale report is marked stale, never treated as current', () => {
  const s = staffState({
    agent: { id: 'chati', name: '채티', reportedStatus: 'working', reportedAt: iso(30) },
    tasks: [], approvals: [], blockers: [], now: NOW
  });
  assert.equal(s.stale, true);
  assert.equal(s.evidence, 'stale');
  assert.equal(s.lastReportHours, 30);
}]);

queued.push(['bottlenecks cover quota, dependency, approval and long wait', () => {
  const board = staffBoard({
    agents: [
      { id: 'a', name: 'A', quotaStatus: 'exhausted' },
      { id: 'b', name: 'B', reportedStatus: 'working' },
      { id: 'c', name: 'C' },
      { id: 'd', name: 'D' }
    ],
    tasks: [
      { id: 't1', title: 'A 업무', assigneeId: 'a', status: 'in_progress' },
      { id: 't2', title: 'C 발행', assigneeId: 'c', status: 'blocked', waitingOn: 'b', blockedAt: iso(10) },
      { id: 't3', title: 'D 원고', assigneeId: 'd', status: 'approval_pending' },
      { id: 't4', title: 'C 독립', assigneeId: 'c', status: 'ready' }
    ],
    approvals: [{ id: 'ap1', status: 'pending', staffId: 'd', title: '원고 확인' }],
    blockers: [],
    now: NOW
  });
  const out = detectBottlenecks(board, { tasks: [
    { id: 't1', title: 'A 업무', assigneeId: 'a', status: 'in_progress' },
    { id: 't2', title: 'C 발행', assigneeId: 'c', status: 'blocked', waitingOn: 'b', blockedAt: iso(10) },
    { id: 't3', title: 'D 원고', assigneeId: 'd', status: 'approval_pending' },
    { id: 't4', title: 'C 독립', assigneeId: 'c', status: 'ready' }
  ] });
  const kinds = out.items.map(i => i.kind).sort();
  assert.deepEqual(kinds, ['approval', 'dependency', 'quota']);
  const dep = out.items.find(i => i.kind === 'dependency');
  assert.equal(dep.longWait, true);
  assert.match(dep.suggestion, /독립 업무 제안/);
  const quota = out.items.find(i => i.kind === 'quota');
  assert.match(quota.suggestion, /인계 제안/);
}]);

queued.push(['circular wait is detected once', () => {
  const board = staffBoard({
    agents: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
    tasks: [
      { id: 't1', assigneeId: 'a', status: 'blocked', waitingOn: 'b', title: 'A' },
      { id: 't2', assigneeId: 'b', status: 'blocked', waitingOn: 'a', title: 'B' }
    ],
    approvals: [], blockers: [], now: NOW
  });
  const out = detectBottlenecks(board, { tasks: [
    { id: 't1', assigneeId: 'a', status: 'blocked', waitingOn: 'b', title: 'A' },
    { id: 't2', assigneeId: 'b', status: 'blocked', waitingOn: 'a', title: 'B' }
  ] });
  assert.equal(out.cycles.length, 1);
  assert.match(out.cycles[0].label, /순환 대기/);
}]);

queued.push(['inbox unifies channels and keeps approval as copy-only action', () => {
  const inbox = buildInbox({
    approvals: [{ id: 'a1', status: 'pending', title: '승인 요청', requestedBy: 'gomdeng', ask: '확인' }],
    blockers: [{ id: 'b1', title: '빌드 오류', owner: 'kkomi', type: 'runtime' }, { id: 'b2', title: '정책', owner: 'x', type: 'policy' }],
    messages: [{ id: 'm1', senderId: 'kkoomi', text: '대기', status: 'pending' }],
    notifications: [{ id: 'n1', title: '알림', staffId: 'porori' }],
    nameOf: (x) => x
  });
  assert.equal(inbox.count, 4, '정책 알림은 막힘 건수에서 빠진다');
  const approval = inbox.items.find(i => i.source === 'approval');
  assert.match(approval.action, /문구 복사/);
  assert.ok(!/실행/.test(approval.action));
}]);

queued.push(['briefing counts bottleneck and marks crowded day', () => {
  const schedule = normalizeSchedule({
    days: [{ date: TODAY, dow: '화', events: [{ id: 'e1' }, { id: 'e2' }, { id: 'e3' }] }]
  }, TODAY);
  const deadlines = normalizeDeadlines([{ campaign: 'a', due: TODAY }, { campaign: 'b', due: TODAY }], TODAY);
  const withDeadlines = mergeDeadlinesIntoSchedule(schedule, deadlines);
  const b = ceoBriefing({
    schedule: withDeadlines,
    deadlines,
    approvals: [{ status: 'pending' }],
    blockers: [{ type: 'runtime' }, { type: 'policy' }],
    freshness: { hours: 26, label: '26시간 전', stale: true },
    bottlenecks: { items: [{}], cycles: [] }
  }, NOW);
  assert.equal(b.counts.today, 2);
  assert.equal(b.counts.pendingApprovals, 1);
  assert.equal(b.counts.openBlockers, 1, 'policy 는 병목 건수에서 제외');
  assert.equal(b.crowded, true);
  assert.equal(b.lines.find(l => l.key === 'bottlenecks').value, '1건');
}]);

queued.push(['village store is design-only and /officeData stays read-only', () => {
  const plan = villageStorePlan();
  assert.equal(plan.path, '/village');
  assert.equal(plan.writeEnabled, false);
  assert.equal(plan.readOnly, '/officeData');
  assert.match(plan.note, /승인/);
}]);

queued.push(['kstToday resolves in Asia/Seoul', () => {
  assert.equal(kstToday(Date.parse('2026-11-30T15:30:00Z')), '2026-12-01');
}]);

let count = 0;
for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`CEO-WORKSPACE: ALL ${count} TEST GROUPS PASSED`);
