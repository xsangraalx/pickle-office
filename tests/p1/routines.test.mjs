/**
 * VILLAGE-V1.2-P1 | Life House 건강·생활 루틴 검사 (삼성 헬스는 인터페이스만)
 * 사용: node tests/p1/routines.test.mjs
 */
import assert from "node:assert/strict";
import {
  createHealthSource,
  normalizeRoutines,
  normalizeLogs,
  buildRoutineView,
  buildRoutinePublicView,
  SAMSUNG_HEALTH,
  HEALTH_SOURCE
} from "../../modules/p1/life-routines.mjs";
import { syntheticRoutines, syntheticLogs, NOW } from "./fixtures.mjs";

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log("PASS", name);
}

test("삼성 헬스 — 웹 직접 접근 불가·무료·권한 전 수집 0건", () => {
  assert.equal(SAMSUNG_HEALTH.status, "NOT_CONNECTED");
  assert.equal(SAMSUNG_HEALTH.webDirectAccess, false);
  assert.equal(SAMSUNG_HEALTH.officialWebApi, false);
  assert.equal(SAMSUNG_HEALTH.paidRelay, false);
  assert.equal(SAMSUNG_HEALTH.collectBeforeConsent, 0);
  assert.ok(SAMSUNG_HEALTH.options.some(option => option.id === "health_connect_bridge" && option.ready === false));
  assert.ok(SAMSUNG_HEALTH.options.some(option => option.id === "samsung_export" && option.ready === true));
  assert.match(SAMSUNG_HEALTH.doc, /samsung-health-feasibility\.md$/);
});

test("건강 원천 — 권한이 없으면 수집하지 않는다", async () => {
  let calls = 0;
  const source = createHealthSource({
    source: HEALTH_SOURCE.HEALTH_CONNECT_BRIDGE,
    consent: false,
    connector: async () => { calls += 1; return [{ kind: "steps", value: 1 }]; }
  });
  assert.equal(source.status, "NOT_CONNECTED");
  const result = await source.collect();
  assert.equal(result.status, "NOT_CONNECTED");
  assert.equal(result.records.length, 0);
  assert.equal(calls, 0);
});

test("건강 원천 — 권한+브릿지가 있으면 읽기 전용", async () => {
  const source = createHealthSource({
    source: HEALTH_SOURCE.HEALTH_CONNECT_BRIDGE,
    consent: true,
    connector: async () => [{ kind: "steps", date: "2026-12-03", value: 9000 }]
  });
  assert.equal(source.status, "read_only");
  const result = await source.collect();
  assert.equal(result.status, "read_only");
  assert.equal(result.records.length, 1);
});

test("루틴 정의·기록 정규화", () => {
  const routines = normalizeRoutines(syntheticRoutines());
  assert.equal(routines.ok, true);
  assert.equal(routines.items[0].label, "걸음 수");
  const logs = normalizeLogs(syntheticLogs(), { routines: new Set(routines.items.map(item => item.id)) });
  assert.equal(logs.ok, true);
  assert.equal(logs.items.length, 4);
  const bad = normalizeRoutines([
    { id: "R1", kind: "steps" },
    { id: "R1", kind: "steps" },
    { id: "R2", kind: "nope" }
  ]);
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some(error => error.code === "ROUTINE_DUPLICATE"));
});

test("루틴 뷰 — 오늘 완료·연속 기록·주간 기록률", () => {
  const view = buildRoutineView({}, {
    now: NOW,
    routines: syntheticRoutines(),
    logs: syntheticLogs(),
    todaysDate: "2026-12-03",
    today: "2026-12-03",
    scope: "owner"
  });
  assert.equal(view.dataIntegration, "manual");
  const steps = view.items.find(item => item.id === "R1");
  assert.equal(steps.todayValue, 9200);
  assert.equal(steps.done, true);
  assert.equal(steps.streak, 3);
  assert.equal(view.totals.doneToday, 2);
  assert.equal(view.totals.weekAdherence, 100);
});

test("혈압 — 수축기·이완기를 함께 표시, 없으면 미연동", () => {
  const view = buildRoutineView({}, {
    now: NOW,
    routines: syntheticRoutines(),
    logs: syntheticLogs(),
    scope: "owner"
  });
  assert.equal(view.bloodPressure.state, "OK");
  assert.equal(view.bloodPressure.systolic, 128);
  assert.equal(view.bloodPressure.diastolic, 82);
  const empty = buildRoutineView({}, { now: NOW });
  assert.equal(empty.bloodPressure.state, "NOT_CONNECTED");
  assert.equal(empty.bloodPressure.value, null);
});

test("루틴 뷰 — 삼성 헬스는 미연동으로 남는다", () => {
  const view = buildRoutineView({}, { now: NOW, routines: syntheticRoutines(), logs: syntheticLogs(), scope: "owner" });
  assert.equal(view.healthSource.status, "NOT_CONNECTED");
  assert.equal(view.healthSource.consent, false);
  assert.equal(view.privacy.storage, "/private/health");
});

test("공개 투영 — 건강 수치·루틴 이름 없음", () => {
  const view = buildRoutineView({}, { now: NOW, routines: syntheticRoutines(), logs: syntheticLogs(), scope: "owner" });
  const published = buildRoutinePublicView(view);
  const text = JSON.stringify(published);
  assert.equal(published.valuesExposed, false);
  assert.ok(!text.includes("합성 걷기"));
  assert.ok(!text.includes("128"));
  assert.equal(published.samsungHealth, "NOT_CONNECTED");
});

console.log(`routines: ALL ${count} TEST GROUPS PASSED`);
