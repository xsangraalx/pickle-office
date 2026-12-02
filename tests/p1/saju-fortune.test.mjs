/**
 * VILLAGE-V1.2-P1 | 사주·운세 해석 레이어 검사
 * 사용: node tests/p1/saju-fortune.test.mjs
 */
import assert from "node:assert/strict";
import {
  buildChart,
  buildSajuView,
  buildSajuPublicView,
  dailyFortune,
  dailyCalendar,
  interpretRules,
  aiInterpretationRequest,
  lookupOtherPerson,
  DAILY_RULES,
  RULESET_ID
} from "../../modules/p1/saju/fortune.mjs";

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log("PASS", name);
}

const PROFILE = { birthDate: "1990-03-15", birthTime: "08:30", gender: "male" };

test("원국 — 기둥·십성·오행·대운", () => {
  const built = buildChart(PROFILE);
  assert.equal(built.ok, true);
  const chart = built.chart;
  assert.equal(chart.pillars.year.hanja, "庚午");
  assert.equal(chart.pillars.month.hanja, "己卯");
  assert.equal(chart.pillars.day.hanja, "己卯");
  assert.equal(chart.pillars.hour.hanja, "戊辰");
  assert.equal(chart.dayMaster.elementLabel, "토");
  assert.equal(chart.tenGods.year.stem, "상관");
  assert.equal(chart.elements.total, 8);
  assert.equal(chart.daeun.forward, true);
  assert.ok(chart.daeun.list.length >= 8);
});

test("일별 운세 — 같은 입력 같은 결과, 점수·라벨 일관", () => {
  const chart = buildChart(PROFILE).chart;
  const first = dailyFortune(chart, "2026-12-03");
  const second = dailyFortune(chart, "2026-12-03");
  assert.deepEqual(first, second);
  assert.equal(first.day.hanja, "辛亥");
  assert.equal(first.tenGod, "식신");
  assert.equal(first.ruleset, RULESET_ID);
  assert.equal(first.interpretationSource, "rules");
  assert.ok(Number.isFinite(first.score));
  assert.ok(DAILY_RULES.labels.some(label => label.label === first.label));
  assert.ok(first.disclaimer.includes("예측하지 않습니다"));
});

test("일별 운세 — 잘못된 날짜", () => {
  const chart = buildChart(PROFILE).chart;
  assert.equal(dailyFortune(chart, "2026-12-32").ok, false);
});

test("운세 캘린더 — 일수·요약", () => {
  const chart = buildChart(PROFILE).chart;
  const calendar = dailyCalendar(chart, { year: 2026, month: 12 });
  assert.equal(calendar.ok, true);
  assert.equal(calendar.items.length, 31);
  assert.equal(calendar.items[0].date, "2026-12-01");
  assert.equal(calendar.items[0].hanja, "己酉");
  assert.equal(calendar.summary.days, 31);
  assert.equal(
    calendar.summary.good + calendar.summary.caution + calendar.summary.risk,
    calendar.items.filter(item => item.tone !== "neutral").length
  );
  assert.equal(dailyCalendar(chart, { year: 2026, month: 13 }).ok, false);
});

test("규칙 해석 — AI 아님, 시주 미상 문장", () => {
  const chart = buildChart({ birthDate: "1990-03-15" }).chart;
  const reading = interpretRules(chart);
  assert.equal(reading.source, "rules");
  assert.equal(reading.aiUsed, false);
  assert.ok(reading.lines.some(line => line.includes("시주")));
  assert.ok(reading.disclaimer.includes("참고 문장"));
});

test("AI 해석 — 연결되지 않음, 요청서만", () => {
  const chart = buildChart(PROFILE).chart;
  const ai = aiInterpretationRequest(chart);
  assert.equal(ai.status, "NOT_CONNECTED");
  assert.equal(ai.label, "미연동");
  assert.equal(ai.request.pillars.hour, "戊辰");
  assert.ok(ai.request.constraints.some(item => item.includes("미래 예측")));
});

test("소유자 뷰 — 오늘의 운세는 소유자 브리핑에서만", () => {
  const open = buildSajuView(PROFILE, { viewer: "owner", channel: "owner_briefing", today: "2026-12-03" });
  assert.equal(open.state, "OK");
  assert.equal(open.todayInOwnerBriefing, true);
  assert.equal(open.briefing.blocked, undefined);
  assert.equal(open.briefing.label, open.today.label);
  assert.equal(open.calendar.items.length, 31);
  assert.equal(open.privacy.storagePath, "/private/saju/owner");
  assert.equal(open.privacy.persisted, false);

  const panel = buildSajuView(PROFILE, { viewer: "owner", channel: "owner_private_panel", today: "2026-12-03" });
  assert.equal(panel.briefing.blocked, true);
  assert.ok(panel.chart, "패널에서도 원국은 보이지만 오늘의 운세 브리핑은 막힌다");
});

test("소유자가 아니면 출생 정보 없이 소유자 전용", () => {
  const guest = buildSajuView(PROFILE, { viewer: "guest", channel: null });
  assert.equal(guest.ownerOnly, true);
  assert.equal(guest.chart, null);
  assert.equal(guest.today, null);
  assert.equal(guest.label, "소유자 전용");
  assert.ok(!JSON.stringify(guest).includes("1990-03-15"));
});

test("출생 정보가 없으면 빈 상태 (가짜 원국 금지)", () => {
  const view = buildSajuView({}, { viewer: "owner", channel: "owner_briefing" });
  assert.equal(view.chart, null);
  assert.equal(view.state, "empty");
});

test("음력 프로필 — 양력으로 바꿔 계산", () => {
  const view = buildSajuView(
    { birthDate: "1990-02-19", birthTime: "08:30", gender: "male", calendar: "lunar" },
    { viewer: "owner", channel: "owner_briefing", today: "2026-12-03" }
  );
  assert.equal(view.chart.input.calendar, "lunar");
  assert.equal(view.chart.pillars.day.hanja, "己卯", "음력 1990-02-19 = 양력 1990-03-15");
});

test("타인 만세력 — 조회 후 저장하지 않는다", () => {
  const result = lookupOtherPerson({
    date: "1990-03-15", time: "08:30", calendar: "solar", region: "서울", gender: "male"
  }, { today: "2026-12-03" });
  assert.equal(result.ok, true);
  assert.equal(result.persisted, false);
  assert.equal(result.storagePath, null);
  assert.match(result.notice, /저장하지 않습니다/);
  assert.equal(result.chart.pillars.day.hanja, "己卯");
  assert.equal(result.region, "서울");
  const again = lookupOtherPerson({ date: "1990-03-15", time: "08:30", region: "서울", gender: "male" }, { today: "2026-12-03" });
  assert.equal(JSON.stringify(result.chart), JSON.stringify(again.chart));
});

test("타인 만세력 — 음력·윤달 지원, 잘못된 입력은 오류", () => {
  const lunar = lookupOtherPerson({ date: "2025-06-08", calendar: "lunar", leap: true }, { today: "2026-12-03" });
  assert.equal(lunar.ok, true);
  assert.equal(lunar.convertedFrom.lunar, "2025-06-08");
  assert.equal(lunar.convertedFrom.leap, true);
  const invalid = lookupOtherPerson({ date: "2026-02-30" });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.persisted, false);
});

test("공개 투영 — 출생 정보·간지 없음", () => {
  const published = buildSajuPublicView();
  const text = JSON.stringify(published);
  assert.equal(published.ownerOnly, true);
  assert.equal(published.valuesExposed, false);
  assert.equal(published.state, "NOT_CONNECTED");
  assert.ok(!text.includes("chart"));
  assert.ok(!text.includes("1990"));
});

console.log(`saju-fortune: ALL ${count} TEST GROUPS PASSED`);
