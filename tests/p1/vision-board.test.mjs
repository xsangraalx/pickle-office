/**
 * VILLAGE-V1.2-P1 | 인생 비전보드 + 비공개 만다라트 원본 연결 검사
 * 사용: node tests/p1/vision-board.test.mjs
 *
 * 실제 개인 목표·버킷 원문은 쓰지 않습니다. 구조(8·64·40·128)만 같은 합성 JSON 입니다.
 */
import assert from "node:assert/strict";
import {
  validateMandalartPayload,
  toVisionInput,
  createPrivateMandalartSource,
  buildSourceRegistryView,
  buildMandalartStatus,
  PRIVATE_MANDALART_PATH,
  EXPECTED
} from "../../modules/p1/mandalart-private.mjs";
import {
  buildVisionView,
  buildVisionPublicView,
  normalizeAchievements,
  toBoardGrid
} from "../../modules/p1/vision-board.mjs";

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log("PASS", name);
}

/** 8영역 × 8목표, 40버킷, 비교 이력 128건 — 전부 합성. */
function syntheticPayload(options = {}) {
  const areas = Array.from({ length: 8 }, (_, index) => ({ id: `A0${index + 1}`, title: `합성 영역 ${index + 1}` }));
  const goals = [];
  for (let area = 1; area <= 8; area++) {
    for (let slot = 1; slot <= 8; slot++) {
      const index = (area - 1) * 8 + slot;
      goals.push({
        id: `M27-${String(area).padStart(2, "0")}-${String(slot).padStart(2, "0")}`,
        area,
        slot,
        title: `합성 목표 ${index}`,
        target: 100,
        unit: "count",
        method: slot === 8 && area === 1 ? "stretch" : "sum",
        source: "manual",
        input_mode: "manual",
        owner: "꼬미",
        executor: "포로리",
        due: "2027-12-31",
        bucket_ids: [`B${String(((index - 1) % 40) + 1).padStart(2, "0")}`],
        privacy: "private",
        actual: null,
        progress: options.progress?.[index] ?? null,
        status: options.progress?.[index] === undefined ? "unmeasured" : "in_progress",
        weight: 1
      });
    }
  }
  const buckets = Array.from({ length: 40 }, (_, index) => ({
    id: `B${String(index + 1).padStart(2, "0")}`,
    title: `합성 버킷 ${index + 1}`,
    goal_ids: goals.filter(goal => goal.bucket_ids.includes(`B${String(index + 1).padStart(2, "0")}`)).map(goal => goal.id)
  }));
  return {
    version: "3.0-synthetic",
    approval: options.approval ?? "pending",
    year: 2027,
    vision: "합성 비전",
    areas,
    goals,
    buckets,
    old_audit: Array.from({ length: 64 }, (_, index) => ({ ref: String(index + 1), destination: goals[index].id, classification: "유지" })),
    new_audit: Array.from({ length: 64 }, (_, index) => ({ ref: String(index + 65), destination: goals[index].id, classification: "유지" })),
    sources: {
      ledger: { status: "needs_binding", candidate: "합성 시트" },
      crm: { status: "candidate_verified", candidate: "합성 CRM" },
      manual: { status: "manual" }
    }
  };
}

test("원본 구조 검사 — 8영역·64목표·40버킷·128이력", () => {
  const validation = validateMandalartPayload(syntheticPayload());
  assert.equal(validation.counts.areas, 8);
  assert.equal(validation.counts.goals, 64);
  assert.equal(validation.counts.buckets, 40);
  assert.equal(validation.counts.audit, 128);
  assert.equal(validation.ok, true);
  assert.ok(validation.issues.some(issue => issue.code === "APPROVAL_PENDING"));
});

test("원본 구조 검사 — 개수·중복·연결 불일치를 잡는다", () => {
  const broken = syntheticPayload();
  broken.buckets = broken.buckets.slice(0, 39);
  broken.goals[1] = { ...broken.goals[1], id: broken.goals[0].id };
  broken.goals[2] = { ...broken.goals[2], bucket_ids: ["B99"] };
  broken.buckets[0] = { ...broken.buckets[0], goal_ids: [] };
  const validation = validateMandalartPayload(broken);
  const codes = validation.issues.map(issue => issue.code);
  assert.ok(codes.includes("BUCKET_COUNT_MISMATCH"));
  assert.ok(codes.includes("GOAL_ID_DUPLICATE"));
  assert.ok(codes.includes("LINK_UNKNOWN"));
  assert.ok(codes.includes("LINK_MISMATCH"));
  assert.equal(validation.ok, false);
});

test("비공개 원본은 리더가 없으면 미연동", async () => {
  const source = createPrivateMandalartSource({});
  assert.equal(source.path, PRIVATE_MANDALART_PATH);
  assert.equal(source.status, "NOT_CONNECTED");
  const loaded = await source.load();
  assert.equal(loaded.payload, null);
  assert.equal(loaded.status, "NOT_CONNECTED");
});

test("비공개 원본 — /private 밖 경로는 거부", async () => {
  const source = createPrivateMandalartSource({
    read: async () => syntheticPayload(),
    path: "/village/public/mandalart"
  });
  assert.equal(source.status, "NOT_CONNECTED");
  const loaded = await source.load();
  assert.equal(loaded.payload, null);
});

test("비공개 원본 — 리더가 있으면 읽기 전용, 검사 실패 시 값 없음", async () => {
  const good = createPrivateMandalartSource({ read: async path => (path === PRIVATE_MANDALART_PATH ? syntheticPayload() : null) });
  assert.equal(good.status, "read_only");
  const loaded = await good.load();
  assert.equal(loaded.status, "read_only");
  assert.ok(loaded.payload);
  const bad = createPrivateMandalartSource({ read: async () => ({ version: "3.0", areas: [], goals: [], buckets: [] }) });
  const broken = await bad.load();
  assert.equal(broken.payload, null);
  assert.equal(broken.validation.ok, false);
});

test("원본 → 비전보드 입력 — ID·연결·진행률을 그대로 옮긴다", () => {
  const payload = syntheticPayload({ progress: { 1: 40, 3: 100 } });
  const input = toVisionInput(payload);
  assert.equal(input.goals.length, 64);
  assert.equal(input.buckets.length, 40);
  assert.equal(input.goals[0].progress, 40);
  assert.equal(input.goals[0].isStretch, false);
  assert.equal(input.goals[7].isStretch, true, "area1 slot8 은 도전 목표");
  assert.deepEqual(input.buckets[0].goalIds, ["M27-01-01", "M27-06-01"]);
  assert.equal(input.approval, "pending");
});

test("비전보드 — 성취 기록으로 달성, 진행률 없으면 미측정", () => {
  const payload = syntheticPayload({ progress: { 1: 40, 2: 60 } });
  const view = buildVisionView({}, {
    visionInput: toVisionInput(payload),
    sources: payload.sources,
    achievements: [{ bucket_id: "B01", achieved_at: "2026-11-20", note: "합성", evidenceUrl: "https://example.com/proof", verified: true }]
  });
  assert.equal(view.dataSource, "private_mandalart");
  assert.equal(view.items.length, 40);
  assert.equal(view.items[0].status, "achieved");
  assert.equal(view.items[1].status, "in_progress");
  assert.equal(view.items[2].status, "tracking");
  assert.equal(view.approvalPending, true);
  assert.equal(view.stats.goalCount, 64);
  assert.equal(view.stats.measurableGoals, 63, "도전 목표 1개 제외");
  assert.equal(view.stats.measuredGoals, 2);
  assert.equal(view.stats.measurementRate, 3.2);
  assert.equal(view.sourceRegistry.label, "미연동");
  assert.equal(view.sourceRegistry.needsBinding, 1);
  assert.equal(view.sourceRegistry.candidateVerified, 1);
  assert.equal(view.stats.unverifiedAchievements, 0);
});

test("비전보드 — 연결 목표가 모두 달성(achieved)이면 성취", () => {
  const goals = Array.from({ length: 64 }, (_, index) => ({
    id: `M27-01-${String(index + 1).padStart(2, "0")}`,
    title: "합성 목표",
    method: "sum",
    status: index === 0 ? "achieved" : "unmeasured",
    progress: index === 0 ? 100 : null
  }));
  const buckets = Array.from({ length: 40 }, (_, index) => ({
    id: `B${String(index + 1).padStart(2, "0")}`,
    title: `합성 버킷 ${index + 1}`,
    goalIds: index === 0 ? ["M27-01-01"] : []
  }));
  const view = buildVisionView({}, { visionInput: { buckets, goals, approval: "approved" } });
  assert.equal(view.items[0].status, "achieved");
  assert.equal(view.items[0].progress, 100);
  assert.equal(view.stats.achieved, 1);
  assert.equal(view.approvalPending, false);
});

test("성취 기록 검사 — 모르는 버킷·날짜 오류", () => {
  const result = normalizeAchievements([
    { bucket_id: "B99", achieved_at: "2026-11-20" },
    { bucket_id: "B01", achieved_at: "2026-99-99" },
    { bucket_id: "B01", achieved_at: "2026-11-20" }
  ], { buckets: new Set(["B01", "B02"]) });
  assert.equal(result.ok, false);
  assert.equal(result.items.length, 1);
  assert.ok(result.errors.some(error => error.code === "ACHIEVEMENT_BUCKET_UNKNOWN"));
  assert.ok(result.errors.some(error => error.code === "ACHIEVEMENT_DATE_INVALID"));
});

test("보드 그리드 — 8칸 × 5줄", () => {
  const view = buildVisionView({}, { visionInput: toVisionInput(syntheticPayload()) });
  assert.equal(view.grid.length, 5);
  assert.equal(view.grid[0].length, 8);
  assert.equal(view.grid[4].length, 8);
  const grid = toBoardGrid(view.items, 8);
  assert.equal(grid.flat().length, 40);
  assert.equal(EXPECTED.buckets, 40);
});

test("원본이 없으면 값 대신 미연동", () => {
  const view = buildVisionView({}, {});
  assert.equal(view.dataIntegration, "NOT_CONNECTED");
  assert.equal(view.items.length, 0);
  assert.equal(view.stats.completion, null);
});

test("출처 상태 — 후보 확인은 연결 완료가 아니다", () => {
  const registry = buildSourceRegistryView({
    a: { status: "needs_binding" },
    b: { status: "candidate_verified" },
    c: { status: "connected" }
  });
  assert.equal(registry.connected, 1);
  assert.equal(registry.needsBinding, 1);
  assert.equal(registry.candidateVerified, 1);
  assert.equal(registry.items.find(item => item.id === "b").label, "후보 확인");
});

test("승인 전 배너 상태", () => {
  const validation = validateMandalartPayload(syntheticPayload());
  const status = buildMandalartStatus(validation, "read_only");
  assert.equal(status.approvalPending, true);
  assert.match(status.message, /승인 전/);
});

test("공개 투영 — 버킷 제목·성취 메모 없음", () => {
  const view = buildVisionView({}, {
    visionInput: toVisionInput(syntheticPayload()),
    achievements: [{ bucket_id: "B02", achieved_at: "2026-11-20", note: "합성 비밀 메모" }]
  });
  const published = buildVisionPublicView(view);
  const text = JSON.stringify(published);
  assert.equal(published.valuesExposed, false);
  assert.ok(!text.includes("합성 버킷"));
  assert.ok(!text.includes("합성 비밀 메모"));
  assert.equal(published.counts.total, 40);
});

console.log(`vision-board: ALL ${count} TEST GROUPS PASSED`);
