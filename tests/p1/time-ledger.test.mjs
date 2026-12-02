/**
 * VILLAGE-V1.2-P1 | Life House 시간 가계부 검사
 * 사용: node tests/p1/time-ledger.test.mjs
 */
import assert from "node:assert/strict";
import {
  normalizeEntries,
  listWeeks,
  buildWeekView,
  buildTimeView,
  buildTimePublicView
} from "../../modules/p1/time-ledger.mjs";
import { syntheticEntries, NOW } from "./fixtures.mjs";

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log("PASS", name);
}

test("시간 기록 정규화 — 분→시간, 주 키", () => {
  const result = normalizeEntries(syntheticEntries());
  assert.equal(result.ok, true);
  const first = result.items[0];
  assert.equal(first.hours, 3);
  assert.equal(first.hourlyRevenue, 100_000);
  assert.equal(first.week, "2026-W49");
  assert.equal(first.categoryLabel, "핵심 업무");
});

test("시간 기록 — 잘못된 값은 오류, 0 으로 만들지 않는다", () => {
  const result = normalizeEntries([
    { id: "X1", date: "2026-02-30", category: "core_work", minutes: 60 },
    { id: "X2", date: "2026-12-01", category: "nope", minutes: 60 },
    { id: "X3", date: "2026-12-01", category: "core_work", minutes: 0 },
    { id: "X4", date: "2026-12-01", category: "core_work", minutes: 60, revenue: -1 },
    { id: "E1", date: "2026-12-01", category: "core_work", minutes: 60 },
    { id: "E1", date: "2026-12-01", category: "rest", minutes: 30 }
  ]);
  assert.equal(result.ok, false);
  const codes = result.errors.map(error => error.code);
  assert.ok(codes.includes("TIME_DATE_INVALID"));
  assert.ok(codes.includes("TIME_CATEGORY_INVALID"));
  assert.ok(codes.includes("TIME_MINUTES_INVALID"));
  assert.ok(codes.includes("TIME_REVENUE_INVALID"));
  assert.ok(codes.includes("TIME_ENTRY_ID_DUPLICATE"));
});

test("주간 분석 — 시간 합계·미기록·상위 분류", () => {
  const entries = normalizeEntries(syntheticEntries());
  const weeks = listWeeks(entries.items);
  assert.deepEqual(weeks, ["2026-W49"]);
  const weekly = buildWeekView(entries.items, weeks[0]);
  assert.equal(weekly.hours.total, 7.5);
  assert.equal(weekly.hours.coreWork, 5.5);
  assert.equal(weekly.hours.unrecorded, 160.5, "168 - 7.5");
  assert.equal(weekly.hours.byCategory.family, 2);
  assert.equal(weekly.top[0].category, "core_work");
  assert.equal(weekly.revenue.billedHours, 3);
  assert.equal(weekly.revenue.hourlyRevenue, 100_000);
  assert.ok(weekly.flags.some(flag => flag.code === "REST_LOW"));
});

test("시간당 수익 — 수익이 적힌 업무 시간만으로 계산", () => {
  const entries = normalizeEntries([
    { id: "A", date: "2026-12-01", category: "core_work", label: "합성", minutes: 60, revenue: 50_000 },
    { id: "B", date: "2026-12-01", category: "core_work", label: "무수익", minutes: 300 }
  ]);
  const weekly = buildWeekView(entries.items, "2026-W49");
  assert.equal(weekly.revenue.recorded, 50_000);
  assert.equal(weekly.revenue.billedHours, 1);
  assert.equal(weekly.revenue.hourlyRevenue, 50_000);
});

test("목표 대비 — 주 20시간 초과는 경고", () => {
  const entries = normalizeEntries([
    { id: "A", date: "2026-12-01", category: "core_work", minutes: 600 },
    { id: "B", date: "2026-12-02", category: "core_work", minutes: 660 }
  ]);
  const weekly = buildWeekView(entries.items, "2026-W49");
  assert.equal(weekly.hours.coreWork, 21);
  assert.equal(weekly.coreWorkTarget.remaining, 0);
  assert.ok(weekly.flags.some(flag => flag.code === "CORE_HOURS_OVER_TARGET"));
});

test("월 순이익 기반 시간당 수익은 추정값으로 표시", () => {
  const entries = normalizeEntries([{ id: "A", date: "2026-12-01", category: "core_work", minutes: 120 }]);
  const weekly = buildWeekView(entries.items, "2026-W49", { monthlyNetProfit: 4_000_000 });
  assert.equal(weekly.revenue.estimated, true);
  assert.ok(weekly.revenue.hourlyProfitFromNet > 0);
});

test("시간 가계부 뷰 — 소유자만 금액 표시", () => {
  const ownerView = buildTimeView({}, {
    now: NOW,
    entries: syntheticEntries(),
    monthlyNetProfit: 4_000_000,
    scope: "owner"
  });
  assert.equal(ownerView.weekly.revenue.monthlyNetProfitUsed, 4_000_000);
  assert.equal(ownerView.privacy.revenueShown, true);
  const guest = buildTimeView({}, { now: NOW, entries: syntheticEntries(), monthlyNetProfit: 4_000_000 });
  assert.equal(guest.weekly.revenue.monthlyNetProfitUsed, null);
  assert.equal(guest.privacy.revenueShown, false);
});

test("데이터가 없으면 주간 뷰 null + 미연동", () => {
  const view = buildTimeView({}, { now: NOW });
  assert.equal(view.dataIntegration, "NOT_CONNECTED");
  assert.equal(view.weekly, null);
  assert.equal(view.totals.hours, 0);
});

test("공개 투영 — 주간 시간만", () => {
  const view = buildTimeView({}, { now: NOW, entries: syntheticEntries(), scope: "owner", monthlyNetProfit: 1 });
  const published = buildTimePublicView(view);
  assert.equal(published.valuesExposed, false);
  assert.equal(published.weekHours, 7.5);
  assert.ok(!JSON.stringify(published).includes("합성 업무"));
});

console.log(`time-ledger: ALL ${count} TEST GROUPS PASSED`);
