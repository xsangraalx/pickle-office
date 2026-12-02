/**
 * VILLAGE-V1.2-P1 | 교육센터 검사 — 꼬미 K1 재사용·요약 차단·세컨드 브레인
 * 사용: node tests/p1/learning.test.mjs
 */
import assert from "node:assert/strict";
import {
  buildSearchRequest,
  ingestVideos,
  videoStatusOf,
  transitionStatus,
  attachSummary,
  buildDirectiveDraft,
  linkGoals,
  canonicalUrl,
  buildArchive,
  searchArchive,
  buildLearningCenterView,
  DELEGATED_TO
} from "../../modules/p1/learning-center.mjs";
import {
  normalizeEducationVideo,
  extractYoutubeVideoId,
  toSecondBrainItem
} from "../../integration/daily-ops/education-center.mjs";
import { syntheticVideos, NOW } from "./fixtures.mjs";

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log("PASS", name);
}

test("꼬미 K1 모듈을 그대로 쓴다", () => {
  assert.match(DELEGATED_TO, /education-center\.mjs@760485c/);
  assert.equal(extractYoutubeVideoId("https://youtu.be/abcdefghijk?t=3"), "abcdefghijk");
  const video = normalizeEducationVideo({ videoId: "abcdefghijk", title: "합성", transcriptVerified: false }, {});
  assert.equal(video.summary3Lines, null);
  assert.equal(video.aiSummaryDone, false);
  const item = toSecondBrainItem(video);
  assert.equal(item.sourceType, "youtube");
});

test("검색 계획 — 주제·기간·편수, 실행은 미연동", () => {
  const request = buildSearchRequest({ topic: "유튜브 자동화 편집", periodDays: 30, videoCount: 5 }, { nowIso: "2026-12-03T12:00:00+09:00" });
  assert.equal(request.ok, true);
  assert.equal(request.dateRange.from, "2026-11-04");
  assert.equal(request.dateRange.to, "2026-12-03");
  assert.equal(request.execution.status, "NOT_CONNECTED");
  assert.ok(request.execution.allowedWithoutConnection.includes("manual_import"));
  const invalid = buildSearchRequest({ topic: " " });
  assert.equal(invalid.ok, false);
});

test("검색 계획 — 잘못된 기간·편수", () => {
  const request = buildSearchRequest({ topic: "합성", periodDays: 3, videoCount: 99 });
  assert.equal(request.ok, false);
  assert.ok(request.errors.some(error => error.code === "PERIOD_INVALID"));
  assert.ok(request.errors.some(error => error.code === "COUNT_INVALID"));
});

test("영상 수집 — ID 중복 제거와 미확인 자막 경고", () => {
  const result = ingestVideos([
    { videoId: "abcdefghijk", title: "합성1", transcriptVerified: true, summary3Lines: ["a", "b", "c"] },
    { url: "https://www.youtube.com/watch?v=abcdefghijk", title: "같은 영상" },
    { url: "https://example.com/not-youtube" }
  ], { existingIds: [], nowIso: "2026-12-03T00:00:00Z" });
  assert.equal(result.items.length, 1);
  assert.equal(result.skipped, 1);
  assert.equal(result.errors.length, 1);
  assert.equal(result.warnings[0].code, "TRANSCRIPT_UNVERIFIED");
});

test("상태 5단계 — 건너뛰기 금지, 되돌리기 허용", () => {
  assert.equal(videoStatusOf({ userLearningDone: true }), "completed");
  assert.equal(videoStatusOf({ aiSummaryDone: true }), "summarized");
  assert.equal(videoStatusOf({}), "unwatched");
  assert.equal(transitionStatus("unwatched", "learning").ok, false);
  assert.equal(transitionStatus("unwatched", "summarized").ok, true);
  assert.equal(transitionStatus("learning", "completed").ok, true);
  assert.equal(transitionStatus("completed", "applied").ok, true);
  assert.equal(transitionStatus("applied", "completed").ok, true);
  assert.equal(transitionStatus("summarized", "applied").ok, false);
});

test("요약은 자막 확인 후에만 — 미확인 영상은 거부", () => {
  const unverified = normalizeEducationVideo({ videoId: "lmnopqrstuv", title: "합성" });
  const refused = attachSummary(unverified, { summary3Lines: ["a", "b", "c"] });
  assert.equal(refused.ok, false);
  assert.equal(refused.code, "TRANSCRIPT_UNVERIFIED");
  const verified = normalizeEducationVideo({ videoId: "abcdefghijk", title: "합성", transcriptVerified: true });
  const attached = attachSummary(verified, {
    summary3Lines: ["하나", "둘", "셋"],
    detailedSummary: "자세히",
    timestamps: [{ at: "01:00", label: "지점" }],
    actionIdeas: ["적용"]
  });
  assert.equal(attached.ok, true);
  assert.equal(attached.video.summary3Lines.length, 3);
  assert.equal(attached.video.aiSummaryDone, true);
  assert.equal(attached.video.userLearningDone, false, "AI 요약과 내 학습은 별개");
});

test("업무지시는 초안까지만", () => {
  const video = normalizeEducationVideo({
    videoId: "abcdefghijk", title: "합성", transcriptVerified: true,
    summary3Lines: ["하나", "둘", "셋"], actionIdeas: ["적용"]
  });
  const draft = buildDirectiveDraft(video, { staffId: "porori", goalIds: ["G01"] });
  assert.equal(draft.dispatch.status, "draft");
  assert.ok(draft.text.includes("https://www.youtube.com/watch?v=abcdefghijk"));
  assert.deepEqual(draft.goalIds, ["G01"]);
});

test("목표 연결 — 모르는 ID 는 경고", () => {
  const linked = linkGoals({ videoId: "abcdefghijk" }, ["G01", "G99"], { knownGoalIds: ["G01"] });
  assert.deepEqual(linked.accepted, ["G01"]);
  assert.deepEqual(linked.rejected, ["G99"]);
  assert.equal(linked.warnings[0].code, "GOAL_UNKNOWN");
});

test("canonical URL — 추적 파라미터 제거·영상 ID 통일", () => {
  assert.equal(canonicalUrl("https://www.youtube.com/watch?v=abcdefghijk&utm_source=x&t=4"), "https://www.youtube.com/watch?v=abcdefghijk");
  assert.equal(canonicalUrl("https://youtu.be/abcdefghijk?si=abc"), "https://www.youtube.com/watch?v=abcdefghijk");
  assert.equal(canonicalUrl("not a url"), null);
});

test("세컨드 브레인 — 영상·책·뉴스·링크·아이디어 통합, 같은 링크 한 번", () => {
  const archive = buildArchive({
    videos: [normalizeEducationVideo({
      videoId: "abcdefghijk", title: "합성 영상", transcriptVerified: true,
      summary3Lines: ["하나", "둘", "셋"], url: "https://www.youtube.com/watch?v=abcdefghijk"
    })],
    books: [{ id: "K1", title: "합성 책", status: "finished", author: "합성 저자" }],
    items: [
      { kind: "news", title: "합성 뉴스", url: "https://example.com/news?utm_source=a" },
      { kind: "link", title: "같은 뉴스", url: "https://example.com/news" },
      { kind: "idea", title: "합성 아이디어" }
    ]
  });
  assert.equal(archive.items.length, 4, "같은 링크는 한 번만");
  assert.equal(archive.summary.byKind.video, 1);
  assert.equal(archive.summary.byKind.idea, 1);
  assert.ok(archive.warnings.some(warning => warning.code === "ARCHIVE_DUPLICATE"));
  const found = searchArchive(archive, "합성 뉴스");
  assert.equal(found.length, 1);
});

test("교육센터 뷰 — AI Learning Hub 연결 상태를 함께 보여 준다", () => {
  const view = buildLearningCenterView({}, {
    nowIso: "2026-12-03T00:00:00Z",
    videos: syntheticVideos(),
    learningHub: { pageAvailable: true },
    connection: "manual"
  });
  assert.equal(view.totals.videos, 2);
  assert.equal(view.totals.withVerifiedSummary, 1);
  assert.equal(view.statusCounts.completed, 1);
  assert.equal(view.statusCounts.unwatched, 1);
  assert.equal(view.connections.learningHubPage, "available");
  assert.equal(view.connections.youtubeSearch, "NOT_CONNECTED");
  assert.equal(view.directiveQueue.length, 1);
  assert.equal(view.archive.items.length, 2);
});

test("교육센터 뷰 — 데이터가 없으면 미연동", () => {
  const view = buildLearningCenterView({}, { nowIso: "2026-12-03T00:00:00Z" });
  assert.equal(view.dataIntegration, "NOT_CONNECTED");
  assert.equal(view.totals.videos, 0);
  assert.equal(view.statusCounts.unwatched, 0);
});

console.log(`learning: ALL ${count} TEST GROUPS PASSED`);
