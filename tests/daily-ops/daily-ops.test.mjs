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
assert.equal(normalizeDate('11/24(화)'), '2026-11-24');
assert.equal(normalizeDate('12/2(수) 오후 18:30'), '2026-12-02');
assert.equal(normalizeDate('원고 완료'), null);
assert.equal(
  buildDedupKey('2026-12-02', '[레뷰 체험단] SYNTH샘플식당 방문'),
  buildDedupKey('2026-12-02', 'SYNTH샘플식당'),
);

// 2. Schedule Bucket Classification
assert.equal(classifyScheduleBucket({ dueDate: '2026-12-02', baseDate: '2026-12-02' }), SCHEDULE_BUCKETS.DUE_TODAY);
assert.equal(classifyScheduleBucket({ dueDate: '2026-12-03', baseDate: '2026-12-02' }), SCHEDULE_BUCKETS.DUE_D1);
assert.equal(classifyScheduleBucket({ dueDate: '2026-12-05', baseDate: '2026-12-02' }), SCHEDULE_BUCKETS.DUE_D3);
assert.equal(classifyScheduleBucket({ dueDate: '2026-12-01', baseDate: '2026-12-02' }), SCHEDULE_BUCKETS.OVERDUE);
assert.equal(classifyScheduleBucket({ dueDate: '2026-12-01', endDate: '2026-12-14', baseDate: '2026-12-02' }), SCHEDULE_BUCKETS.THIS_WEEK);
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
  { id: 'SYNTH-M3', channel: CONTENT_CHANNELS.BEAUTY_BLOG, title: 'SYNTH원고완료', rawStatus: '원고완료', imageStatus: '준비완료' },
  { id: 'SYNTH-M4', channel: CONTENT_CHANNELS.LIVING_BLOG, title: 'SYNTH발행대기', rawStatus: '발행대기' },
  { id: 'SYNTH-M5', channel: CONTENT_CHANNELS.LIVING_BLOG, title: 'SYNTH보류', rawStatus: '보류' },
  { id: 'SYNTH-M6', channel: CONTENT_CHANNELS.DAWON_AGENCY, title: 'SYNTH예약완료', rawStatus: '예약완료' },
]);

assert.equal(contents[0].status, CONTENT_STATUSES.REVIEW_NEEDED);
assert.equal(contents[1].status, CONTENT_STATUSES.UNCONFIRMED);
assert.equal(contents[2].status, CONTENT_STATUSES.DRAFTED);
assert.equal(contents[2].imageStatus, '준비완료');
assert.equal(contents[2].checkStatus, null);
assert.equal(contents[3].status, CONTENT_STATUSES.SCHEDULED);
assert.equal(contents[4].status, CONTENT_STATUSES.HOLD);
assert.equal(contents[5].status, CONTENT_STATUSES.SCHEDULED);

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

// 4. FINAL-K04 ② 캘린더 접두사·공백만 다른 제목은 같은 건으로 병합 (작성 완료 공구가 overdue로 오탐되지 않아야 함)
assert.equal(
  buildDedupKey('2026-12-01', '[공구 콘텐츠 마감] 오페라  립틴트'),
  '2026-12-01::오페라립틴트',
);

const groupBuys = normalizeCampaignItems([
  { id: 'SYNTH-G1', type: CAMPAIGN_TYPES.GROUP_BUY, channel: 'beauty', title: 'SYNTH오페라 립틴트 맑고 투명한 유리알 광 선물세트', dueDate: '2026-12-01', submittedDate: '2026-11-30' },
  { id: 'SYNTH-G2', type: CAMPAIGN_TYPES.GROUP_BUY, channel: 'living', title: 'SYNTH발효마카 3개월 실속형 [원산지:페루]', dueDate: '2026-12-14', submittedDate: '2026-11-30' },
  { id: 'SYNTH-G3', type: CAMPAIGN_TYPES.GROUP_BUY, channel: 'living', title: 'SYNTH취소된공구', dueDate: '2026-11-28', cancelled: true },
]);

const gbUnified = mergeUnifiedSchedule({
  calendarEvents: [
    { id: 'SYNTH-EV2', summary: '[공구 콘텐츠 마감] SYNTH오페라 립틴트', start: { date: '2026-12-01' }, account: 'primary' },
    { id: 'SYNTH-EV3', summary: '[리빙 공구 콘텐츠 마감] SYNTH발효마카', start: { date: '2026-12-14' }, account: 'primary' },
  ],
  campaigns: groupBuys,
  baseDate: '2026-12-02',
});

// 캘린더 일정 2건이 시트 공구 2건과 각각 병합되어 3건(취소 포함)만 남아야 함
assert.equal(gbUnified.length, 3);
const mergedOpera = gbUnified.find((u) => u.title.includes('SYNTH오페라'));
assert.equal(mergedOpera.sources.length, 2);
assert.equal(mergedOpera.completed, true);
assert.equal(mergedOpera.bucket, SCHEDULE_BUCKETS.COMPLETED);
const mergedMaca = gbUnified.find((u) => u.title.includes('SYNTH발효마카'));
assert.equal(mergedMaca.sources.length, 2);
assert.equal(mergedMaca.completed, true);
assert.equal(mergedMaca.bucket, SCHEDULE_BUCKETS.COMPLETED);
// 취소된 공구는 기한이 지났어도 overdue가 아님
assert.equal(gbUnified.some((u) => u.bucket === SCHEDULE_BUCKETS.OVERDUE), false);
assert.equal(gbUnified.find((u) => u.title.includes('SYNTH취소된공구')).completed, true);

// 5. FINAL-K04 ③ 보류 콘텐츠는 마감 집계 대상이 아님(기한 초과 오탐 방지)
const heldUnified = mergeUnifiedSchedule({
  contents: normalizeContentItems([
    { id: 'SYNTH-H1', channel: CONTENT_CHANNELS.LIVING_BLOG, title: 'SYNTH보류원고', rawStatus: '보류', scheduledDate: '2026-11-20' },
    { id: 'SYNTH-H2', channel: CONTENT_CHANNELS.LIVING_BLOG, title: 'SYNTH검수원고', rawStatus: '검수필요', scheduledDate: '2026-11-20' },
  ]),
  baseDate: '2026-12-02',
});
const heldItem = heldUnified.find((u) => u.title.includes('SYNTH보류원고'));
assert.equal(heldItem.held, true);
assert.equal(heldItem.bucket, null);
assert.equal(heldUnified.filter((u) => u.bucket === SCHEDULE_BUCKETS.OVERDUE).length, 1);
const heldBriefing = buildCeoBriefing({ baseDate: '2026-12-02', unifiedSchedule: heldUnified, contents: normalizeContentItems([
  { id: 'SYNTH-H1', channel: CONTENT_CHANNELS.LIVING_BLOG, title: 'SYNTH보류원고', rawStatus: '보류', scheduledDate: '2026-11-20' },
]), campaigns: [] });
assert.equal(heldBriefing.counts.imminentDeadlines, 1);
assert.equal(heldBriefing.imminentDeadlines.some((u) => u.title.includes('SYNTH보류원고')), false);
assert.equal(heldBriefing.counts.incompleteTasks, 0);

// 6. FINAL-K04 ⑤ 제목·URL이 모두 비고 날짜만 있는 공란 행은 필터링
assert.equal(normalizeCampaignItems([{ dueDate: '2026-12-02', visitDate: '2026-12-02' }]).length, 0);
assert.equal(normalizeContentItems([{ scheduledDate: '2026-12-02' }]).length, 0);
assert.equal(normalizeCampaignItems([{ dueDate: '2026-12-02', sourceLink: 'SYNTH_URL' }]).length, 1);

console.log('daily-ops.test.mjs PASS');
