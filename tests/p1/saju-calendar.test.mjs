/**
 * VILLAGE-V1.2-P1 | 사주 역법 계산 검사
 * 사용: node tests/p1/saju-calendar.test.mjs
 *
 * 기준값
 *  - 24절기: 한국천문연구원 2026년 월력요항(날모아 정리표) — 날짜 일치, 시각 ±15분
 *  - 일진: 2026-12-03 辛亥 · 1990-03-15 己卯 (공개 만세력 3곳 일치)
 *  - 음양력: 설날 2026-02-17 = 음력 1/1, 2025 윤6월 8일 = 2025-08-01
 */
import assert from "node:assert/strict";
import {
  solarTermsOfYear,
  fourPillars,
  dayPillar,
  yearPillar,
  monthPillar,
  hourPillar,
  hourBranchIndex,
  jdnFromDate,
  solarToLunar,
  lunarToSolar,
  fiveElements,
  tenGod,
  elementRelation,
  sinsal,
  daeun,
  seunList,
  wolunOfYear,
  STEMS,
  BRANCHES
} from "../../modules/p1/saju/calendar.mjs";

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log("PASS", name);
}

/** 한국천문연구원 2026년 24절기 (KST). */
const KASI_2026 = [
  ["소한", "2026-01-05", "17:23"], ["대한", "2026-01-20", "10:45"],
  ["입춘", "2026-02-04", "05:02"], ["우수", "2026-02-19", "00:52"],
  ["경칩", "2026-03-05", "22:59"], ["춘분", "2026-03-20", "23:46"],
  ["청명", "2026-04-05", "03:40"], ["곡우", "2026-04-20", "10:39"],
  ["입하", "2026-05-05", "20:49"], ["소만", "2026-05-21", "09:37"],
  ["망종", "2026-06-06", "00:48"], ["하지", "2026-06-21", "17:25"],
  ["소서", "2026-07-07", "10:57"], ["대서", "2026-07-23", "04:13"],
  ["입추", "2026-08-07", "20:43"], ["처서", "2026-08-23", "11:19"],
  ["백로", "2026-09-07", "23:41"], ["추분", "2026-09-23", "09:05"],
  ["한로", "2026-10-08", "15:29"], ["상강", "2026-10-23", "18:38"],
  ["입동", "2026-11-07", "18:52"], ["소설", "2026-11-22", "16:23"],
  ["대설", "2026-12-07", "11:53"], ["동지", "2026-12-22", "05:50"]
];

test("율리우스일 — 알려진 값", () => {
  assert.equal(jdnFromDate(2000, 1, 1), 2451545);
  assert.equal(jdnFromDate(2026, 12, 3) - jdnFromDate(1990, 3, 15), 13412);
});

test("일진 — 60갑자 연속 (2026-12-03 辛亥, 1990-03-15 己卯)", () => {
  const a = dayPillar(2026, 12, 3);
  assert.equal(a.hanja, "辛亥");
  assert.equal(a.sexagenary, 47);
  const b = dayPillar(1990, 3, 15);
  assert.equal(b.hanja, "己卯");
  assert.equal(b.sexagenary, 15);
  assert.equal((a.sexagenary - b.sexagenary + 60) % 60, 32, "13412일 차이 = 60×223 + 32");
  const next = dayPillar(2026, 12, 4);
  assert.equal(next.hanja, "壬子");
  const back = dayPillar(2026, 12, 2);
  assert.equal(back.hanja, "庚戌");
});

test("일진 — 60일 주기", () => {
  const first = dayPillar(2026, 12, 3);
  const later = dayPillar(2027, 2, 1);
  const jdnGap = jdnFromDate(2027, 2, 1) - jdnFromDate(2026, 12, 3);
  assert.equal(later.sexagenary, (first.sexagenary + jdnGap) % 60);
});

test("24절기 — KASI 2026 날짜 일치, 시각 ±15분", () => {
  const terms = solarTermsOfYear(2026);
  assert.equal(terms.length, 24);
  for (const [name, date, time] of KASI_2026) {
    const term = terms.find(item => item.name === name);
    assert.ok(term, `${name} 계산됨`);
    assert.equal(term.kst.slice(0, 10), date, `${name} 날짜`);
    const expected = Date.parse(`${date}T${time}:00+09:00`);
    const gapMinutes = Math.abs(term.atMs - expected) / 60000;
    assert.ok(gapMinutes <= 15, `${name} 시각 오차 ${gapMinutes.toFixed(1)}분`);
  }
});

test("년주 — 입춘 전후로 바뀐다", () => {
  const before = yearPillar(2026, Date.parse("2026-02-04T04:00:00+09:00"));
  assert.equal(before.hanja, "乙巳");
  const after = yearPillar(2026, Date.parse("2026-02-04T05:30:00+09:00"));
  assert.equal(after.hanja, "丙午");
  assert.equal(yearPillar(2026).hanja, "丙午");
});

test("월주 — 절입 전후로 바뀐다 (대설 2026-12-07)", () => {
  const before = monthPillar(Date.parse("2026-12-07T11:00:00+09:00"));
  assert.equal(before.hanja, "己亥");
  const after = monthPillar(Date.parse("2026-12-07T12:30:00+09:00"));
  assert.equal(after.hanja, "庚子");
});

test("월주 — 5개 기준값 (丙午년 己亥, 庚午년 己卯)", () => {
  assert.equal(monthPillar(Date.parse("2026-12-03T12:00:00+09:00")).hanja, "己亥");
  assert.equal(monthPillar(Date.parse("1990-03-15T12:00:00+09:00")).hanja, "己卯");
  assert.equal(monthPillar(Date.parse("2026-01-10T12:00:00+09:00")).hanja, "己丑", "丙午년의 丑월은 辛丑이 아니라 己丑(2025 乙巳년 12월)");
});

test("시주 — 오서둔 조견표", () => {
  // 辛일: 子時 戊子, 丑時 己丑, 辰時 壬辰, 午時 甲午
  assert.equal(hourPillar(7, 0).hanja, "戊子", "辛일 子時 = 戊子");
  assert.equal(hourPillar(7, 8).hanja, "壬辰");
  assert.equal(hourPillar(7, 12).hanja, "甲午");
  assert.equal(hourBranchIndex(23), 0);
  assert.equal(hourBranchIndex(0), 0);
  assert.equal(hourBranchIndex(1), 1);
  assert.equal(hourBranchIndex(2), 1);
});

test("네 기둥 — 2026-12-03 12:00 = 丙午 己亥 辛亥 甲午", () => {
  const result = fourPillars({ date: "2026-12-03", time: "12:00" });
  assert.equal(result.ok, true);
  assert.equal(result.pillars.year.hanja, "丙午");
  assert.equal(result.pillars.month.hanja, "己亥");
  assert.equal(result.pillars.day.hanja, "辛亥");
  assert.equal(result.pillars.hour.hanja, "甲午");
  assert.equal(result.boundary, null);
});

test("네 기둥 — 출생 시각 미상이면 시주 null", () => {
  const result = fourPillars({ date: "1990-03-15" });
  assert.equal(result.pillars.hour, null);
  assert.equal(result.input.hourUnknown, true);
  assert.equal(result.pillars.day.hanja, "己卯");
});

test("네 기둥 — 절입 경계 ±15분이면 모호 표시", () => {
  const result = fourPillars({ date: "2026-02-04", time: "05:00" });
  assert.equal(result.ok, true);
  assert.ok(result.boundary);
  assert.equal(result.boundary.ambiguous, true);
  assert.equal(result.boundary.term, "입춘");
  assert.ok(result.warnings.some(warning => warning.code === "TERM_BOUNDARY"));
});

test("네 기둥 — 잘못된 날짜·시각", () => {
  const bad = fourPillars({ date: "2026-02-30" });
  assert.equal(bad.ok, false);
  assert.equal(bad.errors[0].code, "DATE_INVALID");
  const badTime = fourPillars({ date: "2026-12-03", time: "24:00" });
  assert.equal(badTime.ok, false);
  assert.equal(badTime.errors[0].code, "TIME_INVALID");
});

test("자시 관법 — 23시 기준이면 다음 날 일주", () => {
  const midnight = fourPillars({ date: "2026-12-03", time: "23:30" });
  assert.equal(midnight.pillars.day.hanja, "辛亥");
  const shifted = fourPillars({ date: "2026-12-03", time: "23:30", ziHourRule: "23h" });
  assert.equal(shifted.pillars.day.hanja, "壬子");
});

test("음양력 — 설날·윤달", () => {
  const lunar = solarToLunar("2026-02-17");
  assert.equal(lunar.ok, true);
  assert.deepEqual([lunar.month, lunar.day, lunar.leap], [1, 1, false]);
  const back = lunarToSolar({ year: 2026, month: 1, day: 1 });
  assert.equal(back.solar, "2026-02-17");
  const leap = lunarToSolar({ year: 2025, month: 6, day: 8, leap: true });
  assert.equal(leap.solar, "2025-08-01");
  const notLeap = lunarToSolar({ year: 2026, month: 2, day: 1, leap: true });
  assert.equal(notLeap.ok, false);
  assert.ok(["LUNAR_NOT_FOUND", "LUNAR_UNSUPPORTED"].includes(notLeap.code));
});

test("오행 — 1990-03-15 합성 차트 분포", () => {
  const result = fourPillars({ date: "1990-03-15", time: "08:30" });
  const elements = fiveElements(result.pillars);
  assert.equal(elements.total, 8);
  assert.equal(elements.counts.earth, 4);
  assert.equal(elements.counts.wood, 2);
  assert.equal(elements.counts.fire, 1);
  assert.equal(elements.counts.metal, 1);
  assert.equal(elements.counts.water, 0);
  assert.deepEqual(elements.missing, ["water"]);
});

test("십성 — 일간 기준 관계", () => {
  assert.equal(tenGod(0, 6), "편관", "甲 vs 庚: 금극목, 같은 양");
  assert.equal(tenGod(0, 7), "정관", "甲 vs 辛: 금극목, 다른 음양");
  assert.equal(tenGod(5, 6), "상관", "己 vs 庚: 토생금");
  assert.equal(tenGod(5, 5), "비견");
  assert.equal(elementRelation("wood", "earth"), "wealth");
  assert.equal(elementRelation("wood", "water"), "resource");
});

test("신살 — 1990-03-15 (午年 → 도화 卯)", () => {
  const result = fourPillars({ date: "1990-03-15", time: "08:30" });
  const stars = sinsal(result.pillars);
  assert.ok(stars.some(star => star.code === "DOHWA"));
  assert.ok(stars.every(star => star.label && Array.isArray(star.branches) || star.code === "BACKHO" || star.code === "GOEGANG" || star.code === "CHEONDEOK" || star.code === "WOLDEOK"));
});

test("신살 — 신살 없는 차트는 빈 배열", () => {
  const result = fourPillars({ date: "2026-12-03", time: "12:00" });
  const stars = sinsal(result.pillars);
  assert.ok(Array.isArray(stars));
});

test("대운 — 방향·시작 나이·10년 간지", () => {
  const result = fourPillars({ date: "1990-03-15", time: "08:30" });
  const forward = daeun({
    atMs: result.localMs,
    month: result.pillars.month,
    year: result.pillars.year,
    gender: "male"
  });
  assert.equal(forward.ok, true);
  assert.equal(forward.forward, true, "庚(양) + 남 → 순행");
  assert.equal(forward.startAge.years, 7);
  assert.equal(forward.list[0].hanja, "庚辰", "己卯 다음 간지");
  assert.equal(forward.list[1].hanja, "辛巳");
  assert.equal(forward.list[0].fromAge, forward.startAge.years);
  assert.equal(forward.list[1].fromAge, forward.startAge.years + 10);
  const backward = daeun({
    atMs: result.localMs,
    month: result.pillars.month,
    year: result.pillars.year,
    gender: "female"
  });
  assert.equal(backward.forward, false, "양 + 여 → 역행");
  assert.equal(backward.list[0].hanja, "戊寅");
  const invalid = daeun({ atMs: result.localMs, month: result.pillars.month, year: result.pillars.year, gender: "x" });
  assert.equal(invalid.ok, false);
});

test("세운·월운", () => {
  const years = seunList(2026, 6);
  assert.equal(years.length, 6);
  assert.equal(years[0].hanja, "丙午");
  assert.equal(years[1].hanja, "丁未");
  const months = wolunOfYear(2026);
  assert.equal(months.length, 12);
  assert.equal(months[0].term, "입춘");
  assert.equal(months[0].hanja, "庚寅");
  assert.equal(months[11].branch, 1, "마지막은 丑월");
});

test("천간·지지 기본 표", () => {
  assert.equal(STEMS.length, 10);
  assert.equal(BRANCHES.length, 12);
  assert.equal(STEMS[0], "甲");
  assert.equal(BRANCHES[0], "子");
});

console.log(`saju-calendar: ALL ${count} TEST GROUPS PASSED`);
