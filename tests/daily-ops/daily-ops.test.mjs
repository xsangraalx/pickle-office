import assert from 'node:assert/strict';
import {
  CAMPAIGN_TYPES,
  CONTENT_CHANNELS,
  CONTENT_STATUSES,
  SCHEDULE_BUCKETS,
  buildDedupKey,
  classifyScheduleBucket,
  normalizeDate,
} from '../../integration/daily-ops/schema.mjs';
import {
  linkWorkResults,
  mergeUnifiedSchedule,
  normalizeCampaignItems,
  normalizeContentItems,
} from '../../integration/daily-ops/adapters.mjs';
import { buildCeoBriefing } from '../../integration/daily-ops/briefing.mjs';

// 1. Date & Dedup Key
assert.equal(normalizeDate('2026. 12. 02.'), '2026-12-02');
assert.equal(normalizeDate('2026-12-02T18:30:00+09:00'), '2026-12-02');
assert.equal(
  buildDedupKey('2026-12-02', '[레뷰 체험단] SYNTH샘플식당 방문'),
  buildDedupKey('2026-12-02', 'SYNTH샘플식당'),
);

// 2. Schedule Bucket Classification
assert.equal(classifyScheduleBucket({ dueDate: '2026-12-02', baseDate: '2026-12-02' }), SCHEDULE_BUCKETS.DUE_TODAY);
assert.equal(classifyScheduleBucket({ dueDate: '2026-12-03', baseDate: '2026-12-02' }), SCHEDULE_BUCKETS.DUE_D1);
assert.equal(classifyScheduleBucket({ dueDate: '2026-12-05', baseDate: '2026-12-02' }), SCHEDULE_BUCKETS.DUE_D3);
assert.equal(classifyScheduleBucket({ dueDate: '2026-12-01', baseDate: '2026-12-02' }), SCHEDULE_BUCKETS.OVERDUE);
assert.equal(classifyScheduleBucket({ dueDate: '2026-12-07', baseDate: '2026-12-02' }), SCHEDULE_BUCKETS.THIS_WEEK);
assert.equal(classifyScheduleBucket({ dueDate: '2026-12-01', completed: true, baseDate: '2026-12-02' }), SCHEDULE_BUCKETS.COMPLETED);

// 3. Campaigns + Contents + Dedup + Work Result Link + CEO Briefing (SYNTH only)
const campaigns = normalizeCampaignItems([
  { id: 'SYNTH-C1', type: CAMPAIGN_TYPES.VISIT, channel: 'living', title: 'SYNTH샘플식당', visitDate: '2026-12-02', dueDate: '2026-12-02' },
  { id: 'SYNTH-C2', type: CAMPAIGN_TYPES.PRODUCT, channel: 'beauty', title: 'SYNTH크림', dueDate: '2026-12-01', submittedDate: '2026-12-01' },
]);

const contents = normalizeContentItems([
  { id: 'SYNTH-M1', manuscriptId: 'SYNTH-M1', channel: CONTENT_CHANNELS.EDUCATION_CRM, title: 'SYNTH교육원고', rawStatus: '검수필요', scheduledDate: '2026-12-03', sourceRef: 'SYNTH_SHEET:R10' },
  { id: 'SYNTH-M2', channel: CONTENT_CHANNELS.BRIDGEWORKS_AGENCY, title: 'SYNTH브릿지웍스', unconfirmed: true },
]);

assert.equal(contents[0].status, CONTENT_STATUSES.REVIEW_NEEDED);
assert.equal(contents[1].status, CONTENT_STATUSES.UNCONFIRMED);

const unified = mergeUnifiedSchedule({
  calendarEvents: [{ id: 'SYNTH-EV1', summary: '[레뷰 체험단] SYNTH샘플식당 방문', start: { dateTime: '2026-12-02T18:30:00+09:00' }, account: 'primary' }],
  campaigns,
  contents,
  baseDate: '2026-12-02',
});

// SYNTH샘플식당은 캘린더 + 방문 체험단 1건으로 병합되어야 함
assert.equal(unified.length, 3);
const mergedVisit = unified.find((u) => u.title.includes('SYNTH샘플식당'));
assert.equal(mergedVisit.sources.length, 2);

const linked = linkWorkResults({ campaigns, contents, reports: [{ taskId: 'SYNTH-M1', reportRef: 'SYNTH_REPORT_1' }] });
assert.equal(linked[0].reportRef, 'SYNTH_REPORT_1');

const briefing = buildCeoBriefing({
  baseDate: '2026-12-02',
  unifiedSchedule: unified,
  contents,
  campaigns,
  pendingApprovals: [{ id: 'SYNTH-APP-1', title: 'SYNTH승인대기' }],
});

assert.equal(briefing.counts.todayTodos, 1);
assert.equal(briefing.counts.reviewNeeded, 1);
assert.equal(briefing.counts.pendingApprovals, 1);
console.log('daily-ops.test.mjs PASS');
