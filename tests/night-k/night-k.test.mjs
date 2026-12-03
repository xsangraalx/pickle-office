import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildVerifiedSummaryRecord,
  rankAndFilterEducationCandidates,
  createEducationSearchPipeline,
} from '../../integration/night-k/education-runner.mjs';
import {
  normalizeArchiveUrl,
  classifyTopicAndTags,
  buildSecondBrainArchive,
  searchSecondBrain,
} from '../../integration/night-k/second-brain.mjs';
import {
  deduplicatePublishCandidates,
  buildActionableTrendRadar,
} from '../../integration/night-k/trend-radar-sync.mjs';
import {
  AUTO_REFRESH_DOMAINS,
  refreshDatasetSafely,
  buildAutoRefreshStatusBoard,
} from '../../integration/night-k/auto-refresh.mjs';

test('1. 교육센터: 자막 미확인 영상은 요약을 창작하지 않고 null 유지', () => {
  const unverified = buildVerifiedSummaryRecord({
    videoId: 'abc12345678',
    title: '테스트 영상',
    transcriptVerified: false,
    summary3Lines: ['창작 금지'],
  });
  assert.equal(unverified.transcriptVerified, false);
  assert.equal(unverified.summary3Lines, null);
  assert.equal(unverified.aiSummaryDone, false);
});

test('2. 교육센터: 기존 숏폼 10건 보존 + 신규 주제 검색 결과 중복 제거·랭킹', () => {
  const existingStore = {
    items: [
      { videoId: 'jWoVcs0nMuU', title: '기존 숏폼', transcriptVerified: true, aiSummaryDone: true, userLearningDone: false },
    ],
  };
  const pipeline = createEducationSearchPipeline({
    topic: 'AI 블로그 자동화',
    existingStore,
    rawCandidates: [
      { videoId: 'jWoVcs0nMuU', title: '중복 영상' },
      { videoId: 'LDtQrCTf_Z8', title: 'AI 블로그 자동화 프로그램', viewCount: 15000, publishedAt: '2026-11-20', transcriptVerified: true, summary3Lines: ['1', '2', '3'] },
      { videoId: 'kZneOrjAdU0', title: 'AI 블로그 자동화 비결', viewCount: 5000, publishedAt: '2026-11-28', transcriptVerified: true, summary3Lines: ['a', 'b', 'c'] },
    ],
    nowIso: '2026-12-03T04:10:00+09:00',
  });
  assert.equal(pipeline.totalCount, 3);
  assert.equal(pipeline.newlyAddedCount, 2);
  assert.equal(pipeline.verifiedSummariesCount, 3);
  assert.equal(pipeline.userCompletedCount, 0);
});

test('3. 세컨드 브레인: URL 정규화·중복 방지·5대 유형·만다라트 연결·학습 완료 구분', () => {
  assert.equal(
    normalizeArchiveUrl('https://youtu.be/LDtQrCTf_Z8?si=xyz'),
    'https://www.youtube.com/watch?v=LDtQrCTf_Z8',
  );
  const { topic } = classifyTopicAndTags({ title: '클로드코드 자동화 가이드' });
  assert.equal(topic, '자동화');

  const archive = buildSecondBrainArchive({
    educationItems: [
      { videoId: 'LDtQrCTf_Z8', title: 'AI 블로그 자동화', url: 'https://www.youtube.com/watch?v=LDtQrCTf_Z8', transcriptVerified: true, summary3Lines: ['요약'], aiSummaryDone: true, userLearningDone: false },
    ],
    learningHubItems: [
      { id: 'lh_1', title: '중복 유튜브', url: 'https://youtu.be/LDtQrCTf_Z8?si=dup', category: '자동화', status: '미시청' },
      { id: 'lh_2', title: 'Claude 101', url: 'https://academy.claude.com/courses/claude-101', category: '도구', status: '적용완료', applied: true },
    ],
    customItems: [
      { sourceType: 'book', title: '숏폼 수익화 전략집', tags: ['숏폼'] },
      { sourceType: 'news', title: 'AEO 검색 변화', tags: ['AI·도구'] },
      { sourceType: 'idea', title: '포니크 체험단 숏츠 3채널 동시 배포' },
    ],
    mandalart: {
      version: '3.0',
      areas: [{ id: 'A01', name: '수익' }],
      goals: [{ id: 'G01', area: 1, title: '블로그·숏폼 수익화 월 200' }],
      buckets: [],
    },
  });

  assert.equal(archive.totalCount, 5);
  assert.equal(archive.userCompletedCount, 1);
  const bookHits = searchSecondBrain(archive, { sourceType: 'book', query: '숏폼' });
  assert.equal(bookHits.length, 1);
  assert.ok(bookHits[0].linkedGoalIds.includes('G01'));
});

test('4. 콘텐츠 트렌드 레이더: 기존 발행 추천·기발행 중복 차단', () => {
  const res = buildActionableTrendRadar({
    trends: [
      { category: 'living', keyword: '주방세제추천', title: '주방세제추천', observedAt: '2026-12-02' },
      { category: 'ai', keyword: 'AEO', title: 'AEO 에이전트 커머스', observedAt: '2026-12-02' },
    ],
    publishRecommendations: [{ keyword: '주방세제추천', priority: 3, score: 100 }],
    nowIso: '2026-12-03T04:10:00+09:00',
  });
  assert.equal(res.totalCount, 2);
  assert.equal(res.blockedDuplicateCount, 1);
  assert.equal(res.actionableCount, 1);
});

test('5. 데이터 자동 갱신: 실패 시 기존 정상 데이터를 0/빈값으로 덮어쓰지 않고 보존', () => {
  const prev = {
    domain: 'sns_blogs',
    status: 'ok',
    lastUpdatedAt: '2026-12-03T00:44:00+09:00',
    source: 'rss_live',
    data: { totalBlogs: 10 },
  };
  const failed = refreshDatasetSafely({
    domain: 'sns_blogs',
    previousSnapshot: prev,
    fetcherResult: { ok: false, error: { code: 'timeout', message: 'RSS timeout' } },
    nowIso: '2026-12-03T04:10:00+09:00',
  });
  assert.equal(failed.status, 'error_stale_preserved');
  assert.deepEqual(failed.data, { totalBlogs: 10 });
  assert.equal(failed.lastUpdatedAt, '2026-12-03T00:44:00+09:00');

  const board = buildAutoRefreshStatusBoard({ sns_blogs: failed });
  assert.equal(board.totalDomains, AUTO_REFRESH_DOMAINS.length);
  assert.equal(board.errorCount, 1);
  assert.equal(board.domains.sns_blogs.hasCachedData, true);
});
