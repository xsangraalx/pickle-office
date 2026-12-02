import assert from 'node:assert/strict';
import {
  CAMPAIGN_TYPES,
  CONTENT_CHANNELS,
  CONTENT_STATUSES,
  SCHEDULE_BUCKETS,
  SCHEDULE_CATEGORIES,
  buildDedupKey,
  classifyScheduleBucket,
  classifyScheduleCategory,
  normalizeDate,
} from '../../integration/daily-ops/schema.mjs';
import {
  buildDeadlineItems,
  filterAndSortCampaigns,
  linkWorkResults,
  mergeUnifiedSchedule,
  normalizeCampaignItems,
  normalizeContentItems,
} from '../../integration/daily-ops/adapters.mjs';
import { buildCeoBriefing } from '../../integration/daily-ops/briefing.mjs';
import { normalizeKidsNoteNotices } from '../../integration/daily-ops/kidsnote.mjs';
import { WATCH_STATES, evaluateAgentWatch } from '../../integration/daily-ops/watch-backup.mjs';
import { buildSnsDashboardView, normalizeSnsAccountStatuses } from '../../integration/daily-ops/sns.mjs';
import { normalizeRevenueCenter, normalizeRevenueCenterByPeriod } from '../../integration/daily-ops/revenue.mjs';
import {
  normalizePrivateMandalart,
  summarizeMandalartSupport,
  syncDynamicMandalart,
} from '../../integration/daily-ops/mandalart-support.mjs';
import {
  deduplicateVideosById,
  normalizeEducationVideo,
  toSecondBrainItem,
} from '../../integration/daily-ops/education-center.mjs';
import { buildTrendRadar } from '../../integration/daily-ops/trend-radar.mjs';
import {
  buildCeoAdvisorySignals,
  calculateFreedomMetrics,
} from '../../integration/daily-ops/freedom-simulator.mjs';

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

// 7. FINAL-K05 ① 통합 일정 10종 유형 분류 (임의 추정 금지)
assert.equal(classifyScheduleCategory({ campaignType: CAMPAIGN_TYPES.VISIT, title: 'SYNTH식당' }).tag, '[방문]');
assert.equal(classifyScheduleCategory({ campaignType: CAMPAIGN_TYPES.PRODUCT, channel: '리빙', title: 'SYNTH리빙' }).tag, '[꼬미]');
assert.equal(classifyScheduleCategory({ campaignType: CAMPAIGN_TYPES.PRODUCT, channel: '뷰티', title: 'SYNTH뷰티' }).tag, '[곰뎅]');
assert.equal(classifyScheduleCategory({ campaignType: CAMPAIGN_TYPES.PRODUCT, channel: '생활건강', title: 'SYNTH생건' }).tag, '[핏챌린저]');
assert.equal(classifyScheduleCategory({ campaignType: CAMPAIGN_TYPES.PRODUCT, channel: '', title: 'SYNTH미확인제품' }).key, SCHEDULE_CATEGORIES.UNCONFIRMED);
assert.equal(classifyScheduleCategory({ campaignType: CAMPAIGN_TYPES.REPORTER, title: 'SYNTH기자단' }).tag, '[기자단]');
assert.equal(classifyScheduleCategory({ campaignType: CAMPAIGN_TYPES.GROUP_BUY, title: 'SYNTH공구' }).tag, '[공구]');
assert.equal(classifyScheduleCategory({ contentChannel: CONTENT_CHANNELS.DAWON_AGENCY, title: 'SYNTH대행' }).tag, '[대행]');
assert.equal(classifyScheduleCategory({ campaignType: CAMPAIGN_TYPES.BRAND_CONNECT, title: 'SYNTH정산' }).tag, '[정산]');
assert.equal(classifyScheduleCategory({ calendarAccount: 'xsangraalx', title: 'SYNTH가족외식' }).tag, '[개인]');
assert.equal(classifyScheduleCategory({ source: 'kidsnote', title: 'SYNTH소풍' }).tag, '[유치원]');

// 8. FINAL-K05 ② 키즈노트 일정/일반공지 분리·중복제거·개인정보 차단
const knNotices = normalizeKidsNoteNotices([
  { id: 'KN-1', title: 'SYNTH겨울소풍', eventDate: '2026-12-15', items: ['장갑'], childName: 'PRIVATE_CHILD', body: 'PRIVATE_BODY', photos: ['PRIVATE_URL'] },
  { id: 'KN-1', title: 'SYNTH겨울소풍', eventDate: '2026-12-15', items: ['장갑', '방수바지'], status: 'updated' },
  { id: 'KN-2', title: 'SYNTH일반공지', postedDate: '2026-12-02', requiresParentConfirm: true },
]);
assert.equal(knNotices.length, 2);
assert.equal(knNotices[0].items.length, 2);
assert.equal('childName' in knNotices[0], false);
assert.equal('body' in knNotices[0], false);
assert.equal('photos' in knNotices[0], false);

const k05Unified = mergeUnifiedSchedule({
  calendarEvents: [{ id: 'CAL-KN', summary: 'SYNTH겨울소풍', start: { date: '2026-12-15' }, account: 'xsangraalx' }],
  campaigns: normalizeCampaignItems([
    { id: 'C-LIV', type: CAMPAIGN_TYPES.PRODUCT, channel: '리빙', title: 'SYNTH수세미', dueDate: '2026-12-04' },
  ]),
  kidsnoteNotices: knNotices,
  baseDate: '2026-12-02',
});
assert.equal(k05Unified.length, 2);
const knMerged = k05Unified.find((u) => u.title.includes('SYNTH겨울소풍'));
assert.equal(knMerged.categoryTag, '[유치원]');
assert.equal(knMerged.sources.includes('kidsnote'), true);
const k05Deadlines = buildDeadlineItems({ campaigns: normalizeCampaignItems([{ id: 'C-LIV', type: CAMPAIGN_TYPES.PRODUCT, channel: '리빙', title: 'SYNTH수세미', dueDate: '2026-12-04' }]), kidsnoteNotices: knNotices });
assert.equal(k05Deadlines.length, 2);
assert.equal(k05Deadlines[0].categoryTag, '[꼬미]');
assert.equal(k05Deadlines[1].categoryTag, '[유치원]');
const k05Briefing = buildCeoBriefing({ baseDate: '2026-12-02', unifiedSchedule: k05Unified, contents: [], campaigns: [], kidsnoteNotices: knNotices });
assert.equal(k05Briefing.counts.kindergartenNotices, 1);
assert.equal(k05Briefing.kindergartenNotices[0].title, 'SYNTH일반공지');

// 9. FINAL-K05 ③ 직원 응답 감시 1차 백업 (5분 무응답 지연, 실제 토큰소진만 표시, 중복 알림 방지)
const nowMs = 1796217600000;
const watchRes = evaluateAgentWatch({
  messages: [
    { id: 'M1', status: 'pending', createdAt: nowMs - 6 * 60 * 1000, mentions: ['@뭉치'] },
    { id: 'M2', status: 'pending', createdAt: nowMs - 6 * 60 * 1000, mentions: ['@곰뎅'] },
    { id: 'M3', status: 'pending', createdAt: nowMs - 2 * 60 * 1000, mentions: ['@포로리'] },
  ],
  nowMs,
  primaryWatcherStatus: { healthy: false, lastHeartbeatAt: nowMs - 7 * 60 * 1000 },
  tokenLedger: { gomdeng: { exhausted: true, confirmedAt: '2026-12-02T22:00:00Z' } },
  alreadyAlertedIds: ['M2'],
});
assert.equal(watchRes.backupActive, true);
assert.equal(watchRes.delayedCount, 2);
assert.equal(watchRes.delayedMessages[0].state, WATCH_STATES.DELAYED);
assert.equal(watchRes.delayedMessages[0].shouldAlert, true);
assert.equal(watchRes.delayedMessages[1].state, WATCH_STATES.TOKEN_EXHAUSTED);
assert.equal(watchRes.delayedMessages[1].shouldAlert, false);

// 10. VILLAGE-V1.1-K ① SNS 3계정 독립 관리(중복 수집 방지)·체험단 필터/정렬·수익센터·만다라트·감시 2차 인계
const snsStatuses = normalizeSnsAccountStatuses({
  metricsByAccount: {
    mirca1004: { lastConfirmedScore: 68.4, lastConfirmedDate: '2026-11-27', visitors: 420 },
    tatu1545: {},
  },
  campaigns: normalizeCampaignItems([
    { id: 'S-1', type: CAMPAIGN_TYPES.PRODUCT, channel: '리빙', title: 'SYNTH리빙', dueDate: '2026-12-08' },
    { id: 'S-2', type: CAMPAIGN_TYPES.PRODUCT, channel: '생활건강', title: 'SYNTH생건', dueDate: '2026-12-05' },
    { id: 'S-3', type: CAMPAIGN_TYPES.PRODUCT, channel: '뷰티', title: 'SYNTH뷰티완료', dueDate: '2026-12-01', submittedDate: '2026-12-01' },
  ]),
});
assert.equal(snsStatuses.length, 3);
assert.equal(snsStatuses[0].blspiStatus, 'last_confirmed');
assert.equal(snsStatuses[2].blspiStatus, 'unconfirmed');
assert.equal(snsStatuses[0].assignedCampaigns.length, 1);
assert.equal(snsStatuses[2].assignedCampaigns.length, 1);

const filteredCamps = filterAndSortCampaigns(
  normalizeCampaignItems([
    { id: 'F-1', type: CAMPAIGN_TYPES.PRODUCT, channel: '리빙', title: 'SYNTH늦은마감', dueDate: '2026-12-10' },
    { id: 'F-2', type: CAMPAIGN_TYPES.PRODUCT, channel: '리빙', title: 'SYNTH빠른마감', dueDate: '2026-12-04' },
    { id: 'F-3', type: CAMPAIGN_TYPES.PRODUCT, channel: '리빙', title: 'SYNTH완료건', dueDate: '2026-12-01', submittedDate: '2026-12-01' },
  ]),
);
assert.equal(filteredCamps.length, 2);
assert.equal(filteredCamps[0].id, 'F-2');

const rev = normalizeRevenueCenter({
  status: 'connected',
  month: '2026-12',
  monthlyGoal: 3000000,
  actualAmount: 500000,
  expectedRevenue: 77715,
  confirmedRevenue: 540000,
  actualDeposit: 500000,
  byIncomeType: { earned: 0, business: 500000, investment: 198591 },
});
assert.equal(rev.unit, 'KRW');
assert.equal(rev.remainingToGoal, 2500000);

const mandalartEmpty = summarizeMandalartSupport({ privateData: null });
assert.equal(mandalartEmpty.status, 'unconfirmed');
assert.equal(mandalartEmpty.spec.goalsCount, 64);

const watchEsc = evaluateAgentWatch({
  messages: [],
  nowMs,
  primaryWatcherStatus: { healthy: false },
  backupWatcherAvailable: false,
});
assert.equal(watchEsc.escalateToPorori, true);
assert.equal(watchEsc.activeWatcher, 'porori');

// 11. 동적 만다라트 동기화 (목표값 변경 -> 달성률 재계산·ID 유지 / 목표 교체 -> 이력 보존·신규 ID / 2028년 확장)
const mYear2027 = syncDynamicMandalart({
  year: 2027,
  sheetRows: [
    { slotKey: 'P1-1', goalId: 'G-101', pillarId: 'P1', title: '월매출 달성', targetValue: 1000, actualValue: 500, linkedBucketIds: ['B-1'] },
    { slotKey: 'P1-2', goalId: 'G-102', pillarId: 'P1', title: '기존목표', targetValue: 10, actualValue: 4 },
  ],
  syncedAt: '2027-01-01T00:00:00Z',
});
assert.equal(mYear2027.goals[0].achievementRate, 50);

const mUpdated = syncDynamicMandalart({
  year: 2027,
  previousState: mYear2027,
  sheetRows: [
    { slotKey: 'P1-1', pillarId: 'P1', title: '월매출 상향 달성', targetValue: 2000, linkedBucketIds: ['B-1', 'B-2'] },
    { slotKey: 'P1-2', pillarId: 'P1', title: '완전신규목표', targetValue: 20, isSameGoal: false },
  ],
  syncedAt: '2027-06-01T00:00:00Z',
});
assert.equal(mUpdated.goals[0].goalId, 'G-101');
assert.equal(mUpdated.goals[0].actualValue, 500);
assert.equal(mUpdated.goals[0].achievementRate, 25);
assert.deepEqual(mUpdated.goals[0].linkedBucketIds, ['B-1', 'B-2']);
assert.notEqual(mUpdated.goals[1].goalId, 'G-102');
assert.equal(mUpdated.history.some((h) => h.changeType === 'goal_replaced' && h.previousGoalId === 'G-102'), true);

const mYear2028 = syncDynamicMandalart({
  year: 2028,
  sheetRows: [{ slotKey: 'P1-1', pillarId: 'P1', title: '2028 신규목표', targetValue: 100, actualValue: 20 }],
  syncedAt: '2028-01-01T00:00:00Z',
});
assert.equal(mYear2028.year, 2028);
assert.equal(mYear2028.goals[0].achievementRate, 20);

// 12. VILLAGE-V1.2-K: SNS Dashboard View, Revenue Period & Never-Zero, Mandalart Adapter
const snsView = buildSnsDashboardView({
  metricsByAccount: {
    mirca1004: { keywordChallengeRanks: [{ keyword: '마카', currentRank: 1, previousRank: 2 }] },
    xsangraalx: { keywordChallengeRanks: [{ keyword: '눈주름', currentRank: 59, previousRank: 40 }] },
  },
  secondaryBlogs: [{ id: 'ts-askskin', name: '티스토리 (피부·뷰티)', platform: 'tistory', status: '수동 관리' }],
});
assert.equal(snsView.primaryBlogs.length, 3);
assert.equal(snsView.secondaryBlogs.length, 1);
assert.equal(snsView.influencerKeywordChallenge.ranks.length, 2);
assert.equal(snsView.influencerKeywordChallenge.ranks[1].needsReinforcement, true);

const revErr = normalizeRevenueCenterByPeriod([], { year: 2026, month: '2026-12', fetchFailed: true });
assert.equal(revErr.current.status, 'error');
assert.equal(revErr.current.actualAmount, null);
assert.equal(revErr.neverShowZeroOnFailure, true);

const privMand = normalizePrivateMandalart({
  version: '3.0',
  year: 2027,
  areas: Array.from({ length: 8 }, (_, i) => ({ id: `A${i + 1}`, title: `Area ${i + 1}` })),
  goals: Array.from({ length: 64 }, (_, i) => ({ id: `G-${i + 1}`, area: `A${(i % 8) + 1}`, title: `Goal ${i + 1}`, bucket_ids: ['B-1'] })),
  buckets: Array.from({ length: 40 }, (_, i) => ({ id: `B-${i + 1}`, title: `Bucket ${i + 1}`, goal_ids: ['G-1'] })),
});
assert.equal(privMand.valid, true);
assert.equal(privMand.goals.length, 64);
assert.equal(privMand.buckets.length, 40);

// 13. K1 Education Center (no fabricated summary without transcript)
const vidNoTranscript = normalizeEducationVideo({
  url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  title: 'AI 자동화 실무',
  channelName: '테스트채널',
  viewCount: 10000,
  transcriptVerified: false,
  summary3Lines: ['should be ignored'],
});
assert.equal(vidNoTranscript.summary3Lines, null);
assert.equal(vidNoTranscript.aiSummaryDone, false);
const dedupedVids = deduplicateVideosById([vidNoTranscript, vidNoTranscript]);
assert.equal(dedupedVids.length, 1);
assert.equal(toSecondBrainItem(vidNoTranscript).status, 'collected');

// 14. K2 Trend Radar (no fabricated searchVolume)
const radar = buildTrendRadar({
  trends: [{ category: 'living', keyword: '마카', title: '마카', searchVolumeVerified: false, searchVolume: 9999 }],
  keywordChallengeRanks: snsView.influencerKeywordChallenge.ranks,
});
assert.equal(radar.items[0].searchVolume, null);
assert.equal(radar.items[0].keywordChallenge.currentRank, 1);

// 15. K3 Freedom Simulator & CEO Advisory Signals
const freedom = calculateFreedomMetrics({
  revenueCurrent: { status: 'connected', actualDeposit: 3000000, netProfit: 2000000 },
  assumptions: { targetSalaryMonthly: 5000000, livingExpenseMonthly: 2625022, hoursWorkedMonthly: 80 },
});
assert.equal(freedom.dataBasis, 'actual_and_assumptions');
assert.equal(freedom.calculated.salaryReplacementRate, 40);
const signals = buildCeoAdvisorySignals({
  revenueCurrent: { status: 'connected', actualAmount: 4000000 },
  revenuePrevious: { status: 'connected', actualAmount: 5000000 },
  keywordChallengeRanks: snsView.influencerKeywordChallenge.ranks,
});
assert.equal(signals.some((s) => s.type === 'revenue_drop'), true);
assert.equal(signals.some((s) => s.type === 'keyword_rank_drop'), true);

console.log('daily-ops.test.mjs PASS');
