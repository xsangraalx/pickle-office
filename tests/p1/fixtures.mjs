/**
 * VILLAGE-V1.2-P1 테스트 공용 합성 데이터.
 * 실제 개인정보(출생·건강·자산)는 쓰지 않습니다 — 전부 합성값입니다.
 */

export const NOW = Date.parse("2026-12-03T12:00:00+09:00");
export const TODAY = "2026-12-03";

export function syntheticDataset() {
  const goals = [
    {
      id: "G01", area: 1, slot: 1, title: "합성 매출 목표", target: 1000000, unit: "원",
      method: "sum", source: "manual", owner: "대표님", executor: "사용자", due: "2027-12-31",
      privacy: "private", weight: 1, bucket_ids: ["B01"], status: "in_progress", progress: 40
    },
    {
      id: "G02", area: 1, slot: 2, title: "합성 학습 목표", target: 12, unit: "회",
      method: "weekly_count", source: "learning", owner: "대표님", executor: "사용자", due: "2027-12-31",
      privacy: "private", weight: 1, bucket_ids: ["B02"], status: "unmeasured", progress: null
    }
  ];
  const areas = Array.from({ length: 8 }, (_, index) => ({ id: `A0${index + 1}`, title: `합성 영역 ${index + 1}` }));
  const buckets = Array.from({ length: 40 }, (_, index) => ({
    id: `B${String(index + 1).padStart(2, "0")}`,
    title: `합성 버킷 ${index + 1}`,
    goal_ids: index === 0 ? ["G01"] : index === 1 ? ["G02"] : []
  }));
  return { version: "3.0", year: 2027, areas, goals, buckets, roadmap: {}, timezone: "Asia/Seoul" };
}

export function syntheticOpportunities() {
  return [
    {
      id: "O1", title: "합성 공동구매", kind: "group_buy", expected_revenue: 3_000_000,
      cost: 500_000, estimated_hours: 20, probability: 0.7, status: "active", due: "2026-12-10"
    },
    {
      id: "O2", title: "합성 광고 제안", kind: "ad", expected_revenue: 1_000_000,
      cost: 0, estimated_hours: 6, probability: 0.9, status: "review"
    },
    {
      id: "O3", title: "합성 대행", kind: "agency", expected_revenue: null,
      cost: 100_000, estimated_hours: 10, status: "draft"
    }
  ];
}

export function syntheticDecisions() {
  return [
    {
      id: "D1", title: "합성 물류 계약", decided_at: "2026-10-30", reason: "단가 비교",
      expected_result: "배송비 10% 절감", outcome: "pending",
      review_30: {}, review_90: {}
    },
    {
      id: "D2", title: "합성 채널 확장", decided_at: "2026-09-01", reason: "노출 확대",
      expected_result: "신규 유입", actual_result: "유입 20% 증가", outcome: "success",
      review_30: { note: "첫 달 반응 좋음", recorded_at: "2026-10-01" },
      review_90: { note: "유지됨", recorded_at: "2026-12-01" }
    }
  ];
}

export function syntheticMonths() {
  return [
    { period: "2026-10", revenue: 4_200_000, directCost: 800_000, commonCost: 600_000, employmentIncome: 3_000_000, recurringRevenue: 900_000 },
    { period: "2026-11", revenue: 5_100_000, directCost: 900_000, commonCost: 600_000, employmentIncome: 3_000_000, recurringRevenue: 1_200_000 }
  ];
}

export function syntheticVideos() {
  return [
    {
      videoId: "abcdefghijk", title: "합성 영상 하나", url: "https://www.youtube.com/watch?v=abcdefghijk",
      channelName: "합성 채널", transcriptVerified: true,
      summary3Lines: ["첫째 줄", "둘째 줄", "셋째 줄"], detailedSummary: "자세한 요약",
      timestamps: [{ at: "00:42", label: "핵심", note: "메모" }],
      actionIdeas: ["합성 적용안"], viewCount: 10_000, likeCount: 300, commentCount: 50,
      publishedAt: "2026-11-01T00:00:00Z", userLearningDone: true
    },
    {
      videoId: "lmnopqrstuv", title: "합성 영상 둘", url: "https://youtu.be/lmnopqrstuv",
      transcriptVerified: false, viewCount: 2_000
    }
  ];
}

export function syntheticTrends() {
  return [
    {
      id: "T1", category: "beauty", keyword: "합성 키워드", source: "manual",
      observedAt: "2026-12-01", searchVolumeVerified: false,
      keywordChallenge: { currentRank: 12, rankDelta: -6, needsReinforcement: true },
      estimatedCrmReward: 15_000
    },
    { id: "T2", category: "ai", keyword: "합성 AI 키워드", source: "manual", observedAt: "2026-12-02" },
    { id: "T3", category: "unknown", keyword: "버려질 항목" }
  ];
}

export function syntheticEntries() {
  return [
    { id: "E1", date: "2026-12-01", category: "core_work", label: "합성 업무", minutes: 180, revenue: 300_000 },
    { id: "E2", date: "2026-12-02", category: "family", minutes: 120 },
    { id: "E3", date: "2026-12-02", category: "core_work", label: "합성 업무 2", minutes: 150 }
  ];
}

export function syntheticRoutines() {
  return [
    { id: "R1", kind: "steps", title: "합성 걷기", target: 8000, unit: "보" },
    { id: "R2", kind: "blood_pressure", title: "합성 혈압", unit: "mmHg" }
  ];
}

export function syntheticLogs() {
  return [
    { routineId: "R1", date: "2026-12-01", value: 7000 },
    { routineId: "R1", date: "2026-12-02", value: 8100 },
    { routineId: "R1", date: "2026-12-03", value: 9200 },
    { routineId: "R2", date: "2026-12-03", value: 128, systolic: 128, diastolic: 82 }
  ];
}

/** 소유자 컨텍스트 — 개인 금액·출생 정보가 보이는 쪽. */
export function ownerContext(extra = {}) {
  return {
    now: NOW,
    scope: "owner",
    viewer: "owner",
    channel: "owner_briefing",
    livingCost: 2_500_000,
    monthlyHours: 120,
    weeklyCoreHours: 26,
    mandalartGoals: [{ target: 10_000_000 }],
    ...extra
  };
}

/** 전체 합성 데이터 한 묶음. */
export function syntheticBundle(extra = {}) {
  return {
    dataset: syntheticDataset(),
    context: ownerContext({
      opportunities: syntheticOpportunities(),
      decisions: syntheticDecisions(),
      months: syntheticMonths(),
      videos: syntheticVideos(),
      trends: syntheticTrends(),
      entries: syntheticEntries(),
      routines: syntheticRoutines(),
      logs: syntheticLogs(),
      achievements: [{ bucket_id: "B01", achieved_at: "2026-11-20", note: "합성 성취" }],
      profile: { birthDate: "1990-03-15", birthTime: "08:30", gender: "male" },
      learningHub: { pageAvailable: true },
      ...extra
    })
  };
}
