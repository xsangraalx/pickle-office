/**
 * VILLAGE-NIGHT-M | Life House 입력·상세 보완 검사
 * 사용: node tests/p1/night-m.test.mjs
 *
 * 실제 개인정보는 쓰지 않습니다 — 전부 합성값입니다.
 */
import assert from "node:assert/strict";

import { normalizeProfile, entryFromValues, timerStart, timerStop, achievementFromValues, otherLookupInput, periodRange, createP1Session } from "../../modules/p1/interactive.mjs";
import { buildTimeView, buildTimePublicView } from "../../modules/p1/time-ledger.mjs";
import { buildRoutineView, buildRoutinePublicView } from "../../modules/p1/life-routines.mjs";
import { buildSajuView, buildSajuPublicView, detailFortune } from "../../modules/p1/saju/fortune.mjs";
import { buildP1View } from "../../modules/p1/index.mjs";
import { applyP1Action } from "../../modules/p1/actions.mjs";
import { renderSection } from "../../modules/p1/render.mjs";
import { bootstrapP1 } from "../../modules/p1/bootstrap.mjs";
import { syntheticBundle } from "./fixtures.mjs";

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log("PASS", name);
}
async function testAsync(name, fn) {
  await fn();
  count += 1;
  console.log("PASS", name);
}

const NOW = Date.parse("2026-12-03T12:00:00+09:00");
const TODAY = "2026-12-03";

test("출생 정보 폼 — 양력·시각 모름·지역 보정", () => {
  const parsed = normalizeProfile({
    calendar: "solar", birthDate: "1990-03-15", birthTime: "08:30", gender: "male",
    region: "seoul", applyTrueSolar: "on", hourUnknown: "false"
  });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.profile.birthDate, "1990-03-15");
  assert.equal(parsed.profile.birthTime, "08:30");
  assert.equal(parsed.profile.longitudeCorrectionMinutes, -32);
  assert.equal(parsed.profile.storagePath, "/private/saju/owner");

  const unknown = normalizeProfile({ calendar: "solar", birthDate: "1990-03-15", hourUnknown: "on", region: "other" });
  assert.equal(unknown.ok, true);
  assert.equal(unknown.profile.birthTime, null);
  assert.equal(unknown.profile.longitudeCorrectionMinutes, 0);
});

test("출생 정보 폼 — 음력·윤달 검증, 잘못된 입력은 거부", () => {
  const lunar = normalizeProfile({ calendar: "lunar", leap: "true", birthDate: "2020-04-01", birthTime: "10:00" });
  assert.equal(lunar.ok, true);
  assert.equal(lunar.profile.calendar, "lunar");
  assert.equal(lunar.profile.leap, true);

  const bad = normalizeProfile({ calendar: "solar", birthDate: "2026-02-30", birthTime: "08:00" });
  assert.equal(bad.ok, false);
  assert.equal(bad.errors[0].code, "DATE_INVALID");
  const noTime = normalizeProfile({ calendar: "solar", birthDate: "1990-03-15" });
  assert.equal(noTime.ok, false);
  assert.equal(noTime.errors[0].code, "TIME_REQUIRED");
});

test("시간 기록 — 시작·종료 또는 분, 둘 다 없으면 거부", () => {
  const byRange = entryFromValues({ entryDate: "2026-12-03", category: "core_work", startTime: "09:30", endTime: "11:00", label: "합성 업무" }, { now: NOW });
  assert.equal(byRange.ok, true);
  assert.equal(byRange.entry.minutes, 90);
  assert.equal(byRange.entry.goalId, null);

  const byMinutes = entryFromValues({ entryDate: "2026-12-03", category: "learning", minutes: "45" }, { now: NOW });
  assert.equal(byMinutes.ok, true);
  assert.equal(byMinutes.entry.minutes, 45);

  const none = entryFromValues({ entryDate: "2026-12-03", category: "rest" }, { now: NOW });
  assert.equal(none.ok, false);
  assert.equal(none.errors[0].code, "MINUTES_INVALID");

  const reversed = entryFromValues({ entryDate: "2026-12-03", category: "rest", startTime: "12:00", endTime: "11:00" }, { now: NOW });
  assert.equal(reversed.ok, false);
  assert.equal(reversed.errors[0].code, "TIME_RANGE_INVALID");
});

test("타이머 — 실제로 잰 시간만 분 단위 기록", () => {
  const started = timerStart({ timerCategory: "core_work", timerLabel: "합성 타이머" }, { now: NOW });
  assert.equal(started.ok, true);
  const stopped = timerStop(started.timer, { now: NOW + 95 * 1000 });
  assert.equal(stopped.ok, true);
  assert.equal(stopped.entry.minutes, 2);
  assert.equal(stopped.entry.source, "timer");
  assert.equal(timerStart({ timerCategory: "nope" }, { now: NOW }).ok, false);
});

test("기간 — 일·주·월 집계와 미기록(24시간 기준)", () => {
  const entries = [
    { id: "E1", date: "2026-12-01", category: "core_work", label: "합성", minutes: 120, hours: 2, revenue: 200000, source: "manual" },
    { id: "E2", date: "2026-12-03", category: "learning", label: null, minutes: 60, hours: 1, revenue: null, source: "manual" }
  ];
  const day = buildTimeView({}, { entries, now: NOW, period: "day", scope: "owner", viewer: "owner", channel: "owner_private_panel" });
  assert.equal(day.periodView.hours.total, 1);
  assert.equal(day.periodView.hours.unrecorded, 23);
  assert.equal(day.periodView.days.length, 1);
  const week = buildTimeView({}, { entries, now: NOW, period: "week", scope: "owner", viewer: "owner", channel: "owner_private_panel" });
  assert.equal(week.periodView.hours.total, 3);
  assert.equal(week.periodView.coreWorkTarget.applies, true);
  const month = buildTimeView({}, { entries, now: NOW, period: "month", scope: "owner", viewer: "owner", channel: "owner_private_panel" });
  assert.equal(month.periodView.hours.total, 3);
  assert.equal(month.periodView.capacityHours, 31 * 24);
  assert.equal(month.entries.length, 2);
});

test("성취 기록 — 버킷·날짜·증빙 링크 검사", () => {
  const ok = achievementFromValues({ bucketId: "B01", achievedAt: "2026-12-03", note: "합성", evidenceUrl: "https://example.com" }, { now: NOW, buckets: ["B01", "B02"] });
  assert.equal(ok.ok, true);
  assert.equal(ok.achievement.verified, true);
  const bad = achievementFromValues({ bucketId: "B99", achievedAt: "2026-12-03" }, { now: NOW, buckets: ["B01"] });
  assert.equal(bad.ok, false);
  assert.equal(bad.errors[0].code, "BUCKET_UNKNOWN");
});

test("타인 조회 입력 — 음력·윤달·시각 모름·지역", () => {
  const lunar = otherLookupInput({ otherCalendar: "lunar", otherLeap: "on", otherDate: "2020-04-01", otherHourUnknown: "on", otherRegion: "busan" });
  assert.equal(lunar.ok, true);
  assert.equal(lunar.input.leap, true);
  assert.equal(lunar.input.time, null);
  assert.equal(lunar.input.region, "busan");
});

test("사주 상세운 — 사업·재물·업무·대인관계 4항목, 예측 단정 없음", () => {
  const view = buildSajuView(
    { birthDate: "1990-03-15", birthTime: "08:30", gender: "male" },
    { viewer: "owner", channel: "owner_private_panel", today: TODAY }
  );
  assert.equal(view.state, "OK");
  assert.equal(view.ownerOnly, false);
  assert.equal(view.today.categories.length, 4);
  assert.deepEqual(view.today.categories.map(item => item.label), ["사업운", "재물운", "업무운", "대인관계운"]);
  assert.match(view.today.detailDisclaimer, /예측/);
  assert.equal(view.briefing.blocked, true, "패널에서는 브리핑 채널이 막힌다");
  const brief = buildSajuView(
    { birthDate: "1990-03-15", birthTime: "08:30", gender: "male" },
    { viewer: "owner", channel: "owner_briefing", today: TODAY }
  );
  assert.equal(brief.briefing.blocked, undefined);
  const detail = detailFortune(brief.chart, TODAY);
  assert.equal(detail.categories.length, 4);
});

test("음력 프로필 — 수정 화면은 원래 음력 날짜를 유지", () => {
  const profile = { birthDate: "1990-02-19", birthTime: "08:30", gender: "male", calendar: "lunar" };
  const view = buildP1View({}, { now: NOW, owner: true, profile });
  assert.equal(view.views.saju.chart.pillars.day.hanja, "己卯");
  assert.equal(view.views.saju.profileInput.birthDate, "1990-02-19");
  const html = renderSection("saju-today", view);
  assert.match(html, /음력 1990-02-19/);
});

test("P1 뷰 — 소유자 연결(사주·브리핑)과 손님 차단", () => {
  const profile = { birthDate: "1990-03-15", birthTime: "08:30", gender: "male" };
  const owner = buildP1View({}, { now: NOW, owner: true, profile, otherLookup: { date: "1990-03-15", time: "08:30" } });
  assert.equal(owner.views.saju.ownerOnly, false);
  assert.ok(owner.views.saju.chart);
  assert.ok(owner.views.sajuBriefing);
  assert.equal(owner.views.sajuBriefing.briefing.blocked, undefined);
  assert.equal(owner.views.sajuOther.ownerOnly, false);
  assert.equal(owner.views.sajuOther.result.ok, true);

  const guest = buildP1View({}, { now: NOW, profile });
  assert.equal(guest.views.saju.ownerOnly, true);
  assert.equal(guest.views.saju.chart, null);
  assert.equal(guest.views.sajuBriefing, undefined);
  assert.equal(guest.views.sajuOther.ownerOnly, true);
});

test("세션 동작 — 프로필·시간·타이머·성취·이미지가 화면 뷰에 이어진다", () => {
  const session = createP1Session();
  applyP1Action(session, {
    action: "profile-save",
    values: { calendar: "solar", birthDate: "1990-03-15", birthTime: "08:30", gender: "male", region: "seoul" }
  }, { now: NOW, owner: true });
  assert.equal(session.state().profile.birthDate, "1990-03-15");

  applyP1Action(session, {
    action: "time-add",
    values: { entryDate: TODAY, category: "core_work", startTime: "09:00", endTime: "10:30", label: "합성" }
  }, { now: NOW, owner: true });
  assert.equal(session.state().entries.length, 1);

  applyP1Action(session, { action: "time-timer-start", values: { timerCategory: "learning", timerLabel: "합성" } }, { now: NOW, owner: true });
  assert.equal(session.state().timer.category, "learning");
  applyP1Action(session, { action: "time-timer-stop" }, { now: NOW + 120000, owner: true });
  assert.equal(session.state().entries.length, 2);
  assert.equal(session.state().timer, null);

  applyP1Action(session, { action: "achievement-add", values: { bucketId: "B01", achievedAt: TODAY, note: "합성" } }, { now: NOW, owner: true, buckets: ["B01"] });
  assert.equal(session.state().achievements.length, 1);
  applyP1Action(session, { action: "bucket-image", detail: { bucketId: "B01", url: "blob:test" } }, { now: NOW, owner: true });
  assert.equal(session.state().images.B01, "blob:test");

  const view = buildP1View({}, {
    now: NOW, owner: true,
    profile: session.state().profile,
    entries: session.state().entries,
    achievements: session.state().achievements,
    images: session.state().images,
    period: "week",
    ui: session.state().ui
  });
  assert.equal(view.views.time.periodView.hours.total, 1.53);
  assert.equal(view.views.time.entries.length, 2);
  assert.ok(view.views.vision.images.B01);
});

test("건강 대시보드 — 5개 영역, 값이 없으면 미연동", () => {
  const routines = [{ id: "R1", kind: "steps", title: "합성 걷기", target: 8000, unit: "보" }];
  const logs = [
    { routineId: "R1", kind: "steps", date: TODAY, value: 9200, source: "manual" },
    { routineId: "weight", kind: "weight", date: TODAY, value: 61.5, source: "manual" },
    { routineId: "heart_rate", kind: "heart_rate", date: TODAY, value: 72, source: "manual" }
  ];
  const view = buildRoutineView({}, { routines, logs, now: NOW, scope: "owner", viewer: "owner", channel: "owner_private_panel" });
  assert.equal(view.healthMetrics.length, 5);
  assert.equal(view.healthMetrics.find(item => item.id === "steps").value, 9200);
  assert.equal(view.healthMetrics.find(item => item.id === "weight").value, 61.5);
  assert.equal(view.healthMetrics.find(item => item.id === "sleep").value, null);
  assert.equal(view.healthMetrics.find(item => item.id === "sleep").state, "NOT_CONNECTED");
});

test("렌더 — 입력 폼·면책·5개 건강 영역·모바일 탭", () => {
  const profile = { birthDate: "1990-03-15", birthTime: "08:30", gender: "male" };
  const buckets = Array.from({ length: 40 }, (_, index) => ({ id: `B${String(index + 1).padStart(2, "0")}`, title: `합성 버킷 ${index + 1}`, goal_ids: [] }));
  const view = buildP1View({ buckets }, {
    now: NOW, owner: true, profile,
    entries: [{ id: "E1", date: TODAY, category: "core_work", label: "합성", minutes: 90, hours: 1.5, revenue: null, source: "manual" }],
    period: "week",
    routines: [{ id: "R1", kind: "steps", title: "합성 걷기", target: 8000, unit: "보" }],
    logs: [{ routineId: "R1", kind: "steps", date: TODAY, value: 9200 }],
    ui: { period: "week" }
  });
  const time = renderSection("time-weekly", view);
  assert.match(time, /data-p1-action="time-add"/);
  assert.match(time, /data-p1-action="time-timer-start"/);
  assert.match(time, /data-p1-period="day"/);
  const saju = renderSection("saju-today", view);
  assert.match(saju, /data-p1-action="profile-edit"/);
  assert.match(saju, /예측/);
  assert.match(saju, /사업운/);
  const other = renderSection("saju-other", view);
  assert.match(other, /data-p1-field="otherDate"/);
  assert.match(other, /저장하지 않습니다/);
  const routines = renderSection("routines-today", view);
  assert.match(routines, /걸음 수/);
  assert.match(routines, /수면/);
  assert.match(routines, /체중/);
  assert.match(routines, /미연동/);
  const vision = renderSection("vision-grid", view);
  assert.match(vision, /data-p1-action="achievement-add"/);
});

test("부팅 — 세션 동작이 뷰와 어댑터에 반영된다", async () => {
  const doc = fakeDoc();
  const booted = await bootstrapP1({ document: doc, owner: true, surfaceKind: "building", surfaceId: "lifehouse", context: { now: NOW } });
  assert.ok(booted.session);
  assert.equal(booted.connection.interactive, true);
  assert.ok(booted.adapter.html.includes("시간 가계부"));
  const before = booted.getView().views.saju.chart;
  assert.equal(before, null);
});

test("공개 투영 — 새 입력값도 공개로 새지 않는다", () => {
  const { dataset, context } = syntheticBundle();
  const view = buildP1View(dataset, context);
  const published = JSON.stringify({
    time: buildTimePublicView(view.views.time),
    saju: buildSajuPublicView(view.views.saju),
    routines: buildRoutinePublicView(view.views.routines)
  });
  assert.ok(!published.includes("1990-03-15"));
  assert.ok(!published.includes("합성 업무"));
});

/* 아주 작은 fake DOM — 어댑터가 document.createElement/appendChild 만 쓰는 범위 */
function fakeDoc() {
  const node = () => ({
    id: "", className: "", style: {}, children: [], _html: "",
    setAttribute() {}, getAttribute() { return null; }, appendChild(child) { this.children.push(child); },
    addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; },
    set innerHTML(value) { this._html = value; }, get innerHTML() { return this._html; },
    remove() {}
  });
  const body = node();
  return {
    body,
    createElement: () => node(),
    getElementById: () => null,
    querySelector: () => null,
    dispatchEvent: () => true
  };
}

console.log(`night-m: ALL ${count} TEST GROUPS PASSED`);
