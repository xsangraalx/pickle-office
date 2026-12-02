/**
 * Pickle AI Village — VILLAGE-V1.2-P1 | 사주 만세력 · 역법 계산
 * Version: 0.1.0
 *
 * **해석하지 않습니다.** 여기서는 날짜·시각을 간지로 바꾸는 계산만 합니다.
 * 해석은 `fortune.mjs` 에서 규칙 기반과 AI 요청을 분리해 다룹니다.
 *
 * 계산 근거(무료·공개):
 *  - 태양 황경: Jean Meeus, *Astronomical Algorithms* 25장 저정밀 태양 위치식.
 *    정밀도 ≈ 0.01° (시간으로 약 ±15분). 절입 경계에 걸리면 결과에 `boundary` 를 남깁니다.
 *  - 일진: 율리우스일(JDN) 연속 60갑자. `(JDN + 49) mod 60` (2026-12-03 辛亥, 1990-03-15 己卯 로 검증).
 *  - 음양력 변환: ECMAScript `Intl` 의 `u-ca-chinese` 역법(ICU, 무료 내장).
 *  - 년주는 입춘, 월주는 12절(節) 절입 시각 기준. 시주는 오서둔(五鼠遁).
 *
 * 기준 시간대는 한국 표준시(KST, UTC+9)이고, 진태양시 보정은 호출자가
 * `longitudeCorrectionMinutes` 로 넘깁니다(서울 ≈ −32분). 기본값은 미보정입니다.
 */

export const SCHEMA_VERSION = "0.1.0";
export const TASK_ID = "P1-07A";

export const KST_OFFSET_MINUTES = 9 * 60;

/** 천간 — index 0 = 甲. 짝수 index 가 양(陽). */
export const STEMS = Object.freeze(["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"]);
export const STEMS_KO = Object.freeze(["갑", "을", "병", "정", "무", "기", "경", "신", "임", "계"]);
/** 지지 — index 0 = 子. */
export const BRANCHES = Object.freeze(["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"]);
export const BRANCHES_KO = Object.freeze(["자", "축", "인", "묘", "진", "사", "오", "미", "신", "유", "술", "해"]);

export const STEM_ELEMENT = Object.freeze(["wood", "wood", "fire", "fire", "earth", "earth", "metal", "metal", "water", "water"]);
export const BRANCH_ELEMENT = Object.freeze(["water", "earth", "wood", "wood", "earth", "fire", "fire", "earth", "metal", "metal", "earth", "water"]);
export const ELEMENT_LABEL = Object.freeze({ wood: "목", fire: "화", earth: "토", metal: "금", water: "수" });
export const ELEMENT_HANJA = Object.freeze({ wood: "木", fire: "火", earth: "土", metal: "金", water: "水" });

/** 24절기 — 황경·이름·월지(절만). `major: true` 가 節(월이 바뀌는 경계). */
export const SOLAR_TERMS = Object.freeze([
  Object.freeze({ name: "소한", hanja: "小寒", longitude: 285, major: true, branch: 1 }),
  Object.freeze({ name: "대한", hanja: "大寒", longitude: 300, major: false, branch: null }),
  Object.freeze({ name: "입춘", hanja: "立春", longitude: 315, major: true, branch: 2 }),
  Object.freeze({ name: "우수", hanja: "雨水", longitude: 330, major: false, branch: null }),
  Object.freeze({ name: "경칩", hanja: "驚蟄", longitude: 345, major: true, branch: 3 }),
  Object.freeze({ name: "춘분", hanja: "春分", longitude: 0, major: false, branch: null }),
  Object.freeze({ name: "청명", hanja: "淸明", longitude: 15, major: true, branch: 4 }),
  Object.freeze({ name: "곡우", hanja: "穀雨", longitude: 30, major: false, branch: null }),
  Object.freeze({ name: "입하", hanja: "立夏", longitude: 45, major: true, branch: 5 }),
  Object.freeze({ name: "소만", hanja: "小滿", longitude: 60, major: false, branch: null }),
  Object.freeze({ name: "망종", hanja: "芒種", longitude: 75, major: true, branch: 6 }),
  Object.freeze({ name: "하지", hanja: "夏至", longitude: 90, major: false, branch: null }),
  Object.freeze({ name: "소서", hanja: "小暑", longitude: 105, major: true, branch: 7 }),
  Object.freeze({ name: "대서", hanja: "大暑", longitude: 120, major: false, branch: null }),
  Object.freeze({ name: "입추", hanja: "立秋", longitude: 135, major: true, branch: 8 }),
  Object.freeze({ name: "처서", hanja: "處暑", longitude: 150, major: false, branch: null }),
  Object.freeze({ name: "백로", hanja: "白露", longitude: 165, major: true, branch: 9 }),
  Object.freeze({ name: "추분", hanja: "秋分", longitude: 180, major: false, branch: null }),
  Object.freeze({ name: "한로", hanja: "寒露", longitude: 195, major: true, branch: 10 }),
  Object.freeze({ name: "상강", hanja: "霜降", longitude: 210, major: false, branch: null }),
  Object.freeze({ name: "입동", hanja: "立冬", longitude: 225, major: true, branch: 11 }),
  Object.freeze({ name: "소설", hanja: "小雪", longitude: 240, major: false, branch: null }),
  Object.freeze({ name: "대설", hanja: "大雪", longitude: 255, major: true, branch: 0 }),
  Object.freeze({ name: "동지", hanja: "冬至", longitude: 270, major: false, branch: null })
]);

/** 절입 시각 정밀도(분) — 이 안에 들면 월주가 갈릴 수 있다고 표시합니다. */
export const TERM_TOLERANCE_MINUTES = 15;

export const CALENDAR_ERROR = Object.freeze({
  DATE_INVALID: "DATE_INVALID",
  TIME_INVALID: "TIME_INVALID",
  TIMEZONE_INVALID: "TIMEZONE_INVALID",
  LUNAR_INVALID: "LUNAR_INVALID",
  LUNAR_UNSUPPORTED: "LUNAR_UNSUPPORTED",
  LUNAR_NOT_FOUND: "LUNAR_NOT_FOUND",
  GENDER_INVALID: "GENDER_INVALID",
  ZI_RULE_INVALID: "ZI_RULE_INVALID"
});

const MS_MINUTE = 60000;
const MS_DAY = 86400000;
const isFiniteNumber = value => typeof value === "number" && Number.isFinite(value);

/** 율리우스일(정수, 그레고리력 날짜). */
export function jdnFromDate(year, month, day) {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return day + Math.floor((153 * m + 2) / 5) + 365 * y
    + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045;
}

export function dateFromJdn(jdn) {
  const a = jdn + 32044;
  const b = Math.floor((4 * a + 3) / 146097);
  const c = a - Math.floor((146097 * b) / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  const day = e - Math.floor((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * Math.floor(m / 10);
  const year = 100 * b + d - 4800 + Math.floor(m / 10);
  return { year, month, day };
}

const toRad = value => (value * Math.PI) / 180;

/** 태양 겉보기 황경(도, 0~360). Meeus 25장. */
export function sunApparentLongitude(jd) {
  const t = (jd - 2451545.0) / 36525;
  const l0 = 280.46646 + 36000.76983 * t + 0.0003032 * t * t;
  const m = toRad(357.52911 + 35999.05029 * t - 0.0001537 * t * t);
  const c = (1.914602 - 0.004817 * t - 0.000014 * t * t) * Math.sin(m)
    + (0.019993 - 0.000101 * t) * Math.sin(2 * m)
    + 0.000289 * Math.sin(3 * m);
  const omega = toRad(125.04 - 1934.136 * t);
  const lambda = l0 + c - 0.00569 - 0.00478 * Math.sin(omega);
  return ((lambda % 360) + 360) % 360;
}

function angleDiff(a, b) {
  let diff = a - b;
  while (diff > 180) diff -= 360;
  while (diff < -180) diff += 360;
  return diff;
}

/** 황경 `target` 에 태양이 닿는 순간(JD, TT 근사). */
function solveTermJd(target, guessJd) {
  let low = guessJd - 25;
  let high = guessJd + 25;
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2;
    if (angleDiff(sunApparentLongitude(mid), target) < 0) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

const termCache = new Map();

/**
 * 한 해의 24절기 절입 시각.
 * 반환은 KST 기준 `{name, at(ISO), atMs, kst:"YYYY-MM-DD HH:mm", longitude, major, branch}`.
 */
export function solarTermsOfYear(year, options = {}) {
  const timezoneMinutes = Number.isInteger(options.timezoneMinutes) ? options.timezoneMinutes : KST_OFFSET_MINUTES;
  const cacheKey = `${year}|${timezoneMinutes}`;
  if (termCache.has(cacheKey)) return termCache.get(cacheKey);
  const jan1 = Date.UTC(year, 0, 1) / MS_DAY + 2440587.5;
  const out = SOLAR_TERMS.map(term => {
    const offsetDays = ((term.longitude - 280 + 360) % 360) * 365.2422 / 360;
    const jd = solveTermJd(term.longitude, jan1 + offsetDays);
    const atMs = (jd - 2440587.5) * MS_DAY;
    const kstMs = atMs + timezoneMinutes * MS_MINUTE;
    const kst = new Date(kstMs).toISOString().slice(0, 16).replace("T", " ");
    return Object.freeze({
      name: term.name,
      hanja: term.hanja,
      longitude: term.longitude,
      major: term.major,
      branch: term.branch,
      at: new Date(atMs).toISOString(),
      atMs: Math.round(atMs),
      kst
    });
  }).sort((a, b) => a.atMs - b.atMs);
  termCache.set(cacheKey, Object.freeze(out));
  return Object.freeze(out);
}

/** 특정 시각이 속한 절(節) — 월주 경계. */
export function termBefore(atMs, options = {}) {
  const year = new Date(atMs + (options.timezoneMinutes ?? KST_OFFSET_MINUTES) * MS_MINUTE).getUTCFullYear();
  const candidates = [year - 1, year, year + 1]
    .flatMap(item => solarTermsOfYear(item, options))
    .filter(term => term.major)
    .sort((a, b) => a.atMs - b.atMs);
  let found = null;
  for (const term of candidates) {
    if (term.atMs <= atMs) found = term;
    else break;
  }
  return found;
}

/** 특정 시각 다음 절(節). */
export function termAfter(atMs, options = {}) {
  const year = new Date(atMs + (options.timezoneMinutes ?? KST_OFFSET_MINUTES) * MS_MINUTE).getUTCFullYear();
  const candidates = [year, year + 1]
    .flatMap(item => solarTermsOfYear(item, options))
    .filter(term => term.major)
    .sort((a, b) => a.atMs - b.atMs);
  return candidates.find(term => term.atMs > atMs) ?? null;
}

function pillar(stemIndex, branchIndex) {
  const stem = ((stemIndex % 10) + 10) % 10;
  const branch = ((branchIndex % 12) + 12) % 12;
  return Object.freeze({
    stem,
    branch,
    stemHanja: STEMS[stem],
    branchHanja: BRANCHES[branch],
    stemKo: STEMS_KO[stem],
    branchKo: BRANCHES_KO[branch],
    hanja: `${STEMS[stem]}${BRANCHES[branch]}`,
    ko: `${STEMS_KO[stem]}${BRANCHES_KO[branch]}`,
    sexagenary: sexagenaryIndex(stem, branch)
  });
}

export function sexagenaryIndex(stemIndex, branchIndex) {
  for (let index = 0; index < 60; index++) {
    if (index % 10 === stemIndex && index % 12 === branchIndex) return index;
  }
  return null;
}

/** 년주 — 입춘 기준. `atMs` 가 없으면 그 해 1월 1일로 봅니다(연도만). */
export function yearPillar(sajuYear, atMs = null, options = {}) {
  let year = sajuYear;
  if (isFiniteNumber(atMs)) {
    const ipchun = solarTermsOfYear(sajuYear, options).find(term => term.name === "입춘");
    if (ipchun && atMs < ipchun.atMs) year = sajuYear - 1;
  }
  const index = ((year - 4) % 60 + 60) % 60;
  return Object.freeze({ ...pillar(index % 10, index % 12), sajuYear: year });
}

/**
 * 월주 — 12절(節) 절입 시각 기준.
 * 월지: 입춘 寅 … 소한 丑. 월간: 오호둔(五虎遁) — 년간에 따라 寅월 시작 천간이 정해집니다.
 */
export function monthPillar(atMs, options = {}) {
  const term = termBefore(atMs, options);
  if (!term) return null;
  const tz = options.timezoneMinutes ?? KST_OFFSET_MINUTES;
  const calendarYear = new Date(atMs + tz * MS_MINUTE).getUTCFullYear();
  const year = yearPillar(calendarYear, atMs, options);
  const offset = ((term.branch - 2) + 12) % 12;
  const stem = ((year.stem % 5) * 2 + 2 + offset) % 10;
  const nextTerm = termAfter(atMs, options);
  return Object.freeze({
    ...pillar(stem, term.branch),
    from: term,
    to: nextTerm
  });
}

/** 일주 — 자정 기준(기본) 또는 23시 기준. */
export function dayPillar(year, month, day, options = {}) {
  const shift = options.ziHourRule === "23h" ? 1 : 0;
  const index = (jdnFromDate(year, month, day) + 49 + shift) % 60;
  return Object.freeze({ ...pillar(index % 10, index % 12), sexagenary: index });
}

/** 시지 index — 23:00~00:59 子. */
export function hourBranchIndex(hour) {
  return Math.floor((((hour % 24) + 24) % 24 + 1) / 2) % 12;
}

/** 시주 — 오서둔(五鼠遁). */
export function hourPillar(dayStemIndex, hour) {
  const branch = hourBranchIndex(hour);
  const start = (dayStemIndex % 5) * 2;
  return Object.freeze({ ...pillar((start + branch) % 10, branch) });
}

const parseDate = value => {
  const match = String(value ?? "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const [, y, m, d] = match.map(Number);
  const time = Date.UTC(y, m - 1, d);
  const check = new Date(time);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  return { year: y, month: m, day: d, time };
};

/**
 * 네 기둥.
 * input: { date:"YYYY-MM-DD", time:"HH:mm"|null, timezoneMinutes, longitudeCorrectionMinutes, ziHourRule }
 * time 이 없으면 시주는 null 이고 `시주 미상` 으로 표시합니다.
 */
export function fourPillars(input = {}) {
  const errors = [];
  const warnings = [];
  const parsed = parseDate(input.date);
  if (!parsed) {
    errors.push({ code: CALENDAR_ERROR.DATE_INVALID, path: "date", detail: input.date ?? null });
    return { ok: false, errors, warnings, pillars: null };
  }
  let hour = null;
  let minute = 0;
  if (input.time !== undefined && input.time !== null && input.time !== "") {
    const match = String(input.time).match(/^([01]\d|2[0-3]):([0-5]\d)$/);
    if (!match) {
      errors.push({ code: CALENDAR_ERROR.TIME_INVALID, path: "time", detail: input.time });
    } else {
      hour = Number(match[1]);
      minute = Number(match[2]);
    }
  }
  const ziHourRule = input.ziHourRule ?? "midnight";
  if (!["midnight", "23h"].includes(ziHourRule)) {
    errors.push({ code: CALENDAR_ERROR.ZI_RULE_INVALID, path: "ziHourRule", detail: ziHourRule });
  }
  if (errors.length > 0) return { ok: false, errors, warnings, pillars: null };

  const timezoneMinutes = Number.isInteger(input.timezoneMinutes) ? input.timezoneMinutes : KST_OFFSET_MINUTES;
  const correction = isFiniteNumber(input.longitudeCorrectionMinutes) ? input.longitudeCorrectionMinutes : 0;
  // 표준시 벽시계 → 보정 시각(진태양시) → UTC. 보정값은 "표준시 + 보정" 입니다(서울 ≈ -32분).
  const wallMinutes = (hour ?? 12) * 60 + minute;
  const correctedMs = parsed.time + (wallMinutes + correction) * MS_MINUTE;
  const utcMs = parsed.time + (wallMinutes + correction - timezoneMinutes) * MS_MINUTE;
  const corrected = new Date(correctedMs);
  const correctedHour = corrected.getUTCHours();

  const year = yearPillar(parsed.year, utcMs, { timezoneMinutes });
  const month = monthPillar(utcMs, { timezoneMinutes });
  // 자정 기준이면 그날, 23시 기준이면 23시 이후는 다음 날 일주.
  const dayBase = hour !== null && ziHourRule === "23h" && correctedHour >= 23
    ? new Date(correctedMs + MS_DAY)
    : corrected;
  const day = dayPillar(dayBase.getUTCFullYear(), dayBase.getUTCMonth() + 1, dayBase.getUTCDate());
  const hourPillarValue = hour === null ? null : hourPillar(day.stem, correctedHour);

  // 절입 경계 판정(±15분)
  let boundary = null;
  for (const term of [month?.from, month?.to].filter(Boolean)) {
    const gap = Math.round((utcMs - term.atMs) / MS_MINUTE);
    if (Math.abs(gap) <= TERM_TOLERANCE_MINUTES) {
      boundary = Object.freeze({
        term: term.name,
        termKst: term.kst,
        minutesFromTerm: gap,
        ambiguous: true,
        note: `절입 ±${TERM_TOLERANCE_MINUTES}분 안입니다. 월주가 갈릴 수 있어 다른 만세력과 다를 수 있습니다.`
      });
      warnings.push({ code: "TERM_BOUNDARY", detail: boundary.note });
    }
  }

  const baseTimeForSeed = utcMs;
  return Object.freeze({
    ok: true,
    errors,
    warnings,
    input: Object.freeze({
      date: input.date,
      time: hour === null ? null : `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
      timezoneMinutes,
      longitudeCorrectionMinutes: correction,
      ziHourRule,
      hourUnknown: hour === null
    }),
    localMs: baseTimeForSeed,
    pillars: Object.freeze({ year, month, day, hour: hourPillarValue }),
    boundary,
    accuracy: Object.freeze({
      solarTermMinutes: TERM_TOLERANCE_MINUTES,
      method: "Meeus 25장 저정밀 태양 황경"
    })
  });
}

/* ---------------------------------------------------------------------------
 * 음양력 변환 (Intl u-ca-chinese)
 * ------------------------------------------------------------------------- */

let lunarFormatter = null;
function formatter() {
  if (lunarFormatter !== null) return lunarFormatter;
  try {
    lunarFormatter = new Intl.DateTimeFormat("en-u-ca-chinese", {
      year: "numeric",
      month: "numeric",
      day: "numeric",
      timeZone: "Asia/Seoul"
    });
  } catch (error) {
    lunarFormatter = false;
  }
  return lunarFormatter;
}

function chineseParts(ms) {
  const fmt = formatter();
  if (!fmt) return null;
  const parts = fmt.formatToParts(new Date(ms));
  const get = type => parts.find(part => part.type === type)?.value ?? null;
  const rawMonth = get("month");
  if (!rawMonth) return null;
  const leap = /bis$/i.test(rawMonth);
  const month = Number(rawMonth.replace(/bis$/i, ""));
  const day = Number(get("day"));
  const year = Number(get("relatedYear") ?? get("year"));
  if (!Number.isFinite(month) || !Number.isFinite(day) || !Number.isFinite(year)) return null;
  return { year, month, day, leap };
}

/** 양력 → 음력. */
export function solarToLunar(dateKey) {
  const parsed = parseDate(dateKey);
  if (!parsed) return { ok: false, code: CALENDAR_ERROR.DATE_INVALID, date: dateKey ?? null };
  const parts = chineseParts(parsed.time + 12 * 3600000);
  if (!parts) return { ok: false, code: CALENDAR_ERROR.LUNAR_UNSUPPORTED };
  return { ok: true, ...parts, solar: dateKey };
}

/**
 * 음력 → 양력.
 * year·month·day·leap 로 그 날을 찾습니다. 없으면 `LUNAR_NOT_FOUND`(윤달이 아닌 달에 leap=true 등).
 */
export function lunarToSolar(input = {}) {
  const year = Number(input.year);
  const month = Number(input.month);
  const day = Number(input.day);
  const leap = input.leap === true;
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)
    || year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 30) {
    return { ok: false, code: CALENDAR_ERROR.LUNAR_INVALID, input };
  }
  if (!formatter()) return { ok: false, code: CALENDAR_ERROR.LUNAR_UNSUPPORTED };
  const start = Date.UTC(year - 1, 11, 1);
  const end = Date.UTC(year + 1, 1, 28);
  for (let ms = start; ms <= end; ms += MS_DAY) {
    const parts = chineseParts(ms + 12 * 3600000);
    if (!parts) continue;
    if (parts.year === year && parts.month === month && parts.day === day && parts.leap === leap) {
      const solar = new Date(ms).toISOString().slice(0, 10);
      return { ok: true, solar, ...parts };
    }
  }
  return { ok: false, code: CALENDAR_ERROR.LUNAR_NOT_FOUND, input };
}

/* ---------------------------------------------------------------------------
 * 오행 · 십성 · 신살
 * ------------------------------------------------------------------------- */

const GENERATES = Object.freeze({ wood: "fire", fire: "earth", earth: "metal", metal: "water", water: "wood" });
const CONTROLS = Object.freeze({ wood: "earth", earth: "water", water: "fire", fire: "metal", metal: "wood" });

export function elementRelation(dayElement, targetElement) {
  if (dayElement === targetElement) return "same";
  if (GENERATES[dayElement] === targetElement) return "output";
  if (GENERATES[targetElement] === dayElement) return "resource";
  if (CONTROLS[dayElement] === targetElement) return "wealth";
  if (CONTROLS[targetElement] === dayElement) return "officer";
  return "unknown";
}

const TEN_GOD_BY_RELATION = Object.freeze({
  same: { same: "비견", different: "겁재" },
  output: { same: "식신", different: "상관" },
  wealth: { same: "편재", different: "정재" },
  officer: { same: "편관", different: "정관" },
  resource: { same: "편인", different: "정인" }
});

/** 십성 — 일간과 대상 천간. */
export function tenGod(dayStemIndex, targetStemIndex) {
  const dayElement = STEM_ELEMENT[dayStemIndex];
  const targetElement = STEM_ELEMENT[targetStemIndex];
  const relation = elementRelation(dayElement, targetElement);
  const samePolarity = dayStemIndex % 2 === targetStemIndex % 2;
  return TEN_GOD_BY_RELATION[relation]?.[samePolarity ? "same" : "different"] ?? null;
}

export function fiveElements(pillars) {
  const counts = { wood: 0, fire: 0, earth: 0, metal: 0, water: 0 };
  const letters = [];
  for (const key of ["year", "month", "day", "hour"]) {
    const item = pillars?.[key];
    if (!item) continue;
    counts[STEM_ELEMENT[item.stem]]++;
    counts[BRANCH_ELEMENT[item.branch]]++;
    letters.push({ pillar: key, stem: STEM_ELEMENT[item.stem], branch: BRANCH_ELEMENT[item.branch] });
  }
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  const missing = Object.entries(counts).filter(([, value]) => value === 0).map(([key]) => key);
  const dominant = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return Object.freeze({
    counts: Object.freeze(counts),
    labels: Object.freeze(Object.fromEntries(Object.entries(counts).map(([key, value]) => [key, ELEMENT_LABEL[key]]))),
    total,
    missing: Object.freeze(missing),
    dominant,
    dominantShare: total > 0 ? Math.round((counts[dominant] / total) * 1000) / 10 : null,
    letters: Object.freeze(letters)
  });
}

/** 삼합국 — 지지 묶음. */
const TRIADS = Object.freeze([
  Object.freeze({ branches: [2, 6, 10], element: "fire" }),
  Object.freeze({ branches: [8, 0, 4], element: "water" }),
  Object.freeze({ branches: [5, 9, 1], element: "metal" }),
  Object.freeze({ branches: [11, 3, 7], element: "wood" })
]);

function triadOf(branch) {
  return TRIADS.find(triad => triad.branches.includes(branch)) ?? null;
}

/**
 * 삼합 기준 신살 지지.
 * 寅午戌(화) → 도화 卯 · 역마 申 · 화개 戌
 * 申子辰(수) → 도화 酉 · 역마 寅 · 화개 辰
 * 巳酉丑(금) → 도화 午 · 역마 亥 · 화개 丑
 * 亥卯未(목) → 도화 子 · 역마 巳 · 화개 未
 */
const TRIAD_STARS = Object.freeze({
  fire: Object.freeze({ dohwa: 3, yeokma: 8, hwagae: 10 }),
  water: Object.freeze({ dohwa: 9, yeokma: 2, hwagae: 4 }),
  metal: Object.freeze({ dohwa: 6, yeokma: 11, hwagae: 1 }),
  wood: Object.freeze({ dohwa: 0, yeokma: 5, hwagae: 7 })
});

const CHEONEUL = Object.freeze({
  0: [1, 7], 4: [1, 7], 6: [1, 7],
  1: [0, 8], 5: [0, 8],
  2: [11, 9], 3: [11, 9],
  8: [5, 3], 9: [5, 3],
  7: [2, 6]
});

const MUNCHANG = Object.freeze({ 0: 5, 1: 6, 2: 8, 3: 9, 4: 8, 5: 9, 6: 11, 7: 0, 8: 2, 9: 3 });

const YANGIN = Object.freeze({ 0: 3, 2: 6, 4: 6, 6: 9, 8: 0 });

const BACKHO = Object.freeze(["甲辰", "乙未", "丙戌", "丁丑", "戊辰", "己未", "庚戌", "辛丑", "壬辰", "癸未"]);
const GOEGANG = Object.freeze(["庚辰", "庚戌", "壬辰", "壬戌", "戊午"]);

const CHEONDEOK = Object.freeze({ 2: "丁", 3: "申", 4: "壬", 5: "辛", 6: "亥", 7: "甲", 8: "癸", 9: "寅", 10: "丙", 11: "乙", 0: "巳", 1: "庚" });
const WOLDEOK = Object.freeze({ fire: "丙", water: "壬", wood: "甲", metal: "庚" });

/**
 * 신살·귀인.
 * 문헌마다 다른 항목(음간 양인 등)은 넣지 않습니다. 각 항목에 근거를 남깁니다.
 */
export function sinsal(pillars) {
  const list = [];
  const branches = ["year", "month", "day", "hour"].map(key => pillars?.[key]?.branch).filter(Number.isInteger);
  const dayStem = pillars?.day?.stem;
  const dayBranch = pillars?.day?.branch;
  const yearBranch = pillars?.year?.branch;
  const monthBranch = pillars?.month?.branch;

  const has = branch => branches.includes(branch);

  const cheoneul = CHEONEUL[dayStem] ?? [];
  if (cheoneul.some(has)) list.push({ code: "CHEONEUL", label: "천을귀인", basis: "일간 기준 지지", branches: cheoneul.filter(has) });

  if (MUNCHANG[dayStem] !== undefined && has(MUNCHANG[dayStem])) {
    list.push({ code: "MUNCHANG", label: "문창귀인", basis: "일간 기준 지지", branches: [MUNCHANG[dayStem]] });
  }

  for (const [sourceName, sourceBranch] of [["year", yearBranch], ["day", dayBranch]]) {
    if (!Number.isInteger(sourceBranch)) continue;
    const triad = triadOf(sourceBranch);
    if (!triad) continue;
    const stars = TRIAD_STARS[triad.element];
    if (!stars) continue;
    const label = sourceName === "year" ? "년지" : "일지";
    if (has(stars.dohwa)) list.push({ code: "DOHWA", label: "도화살", basis: `${label} 삼합`, branches: [stars.dohwa] });
    if (has(stars.yeokma)) list.push({ code: "YEOKMA", label: "역마살", basis: `${label} 삼합`, branches: [stars.yeokma] });
    if (has(stars.hwagae)) list.push({ code: "HWAGAE", label: "화개살", basis: `${label} 삼합`, branches: [stars.hwagae] });
  }

  if (YANGIN[dayStem] !== undefined && has(YANGIN[dayStem])) {
    list.push({ code: "YANGIN", label: "양인살", basis: "양간 일간 기준(음간은 문헌 차이로 제외)", branches: [YANGIN[dayStem]] });
  }
  if (BACKHO.includes(pillars?.day?.hanja)) {
    list.push({ code: "BACKHO", label: "백호살", basis: "일주 기준" });
  }
  if (GOEGANG.includes(pillars?.day?.hanja)) {
    list.push({ code: "GOEGANG", label: "괴강살", basis: "일주 기준" });
  }
  if (Number.isInteger(monthBranch)) {
    const cheondeok = CHEONDEOK[monthBranch];
    if (cheondeok) {
      const found = ["year", "month", "day", "hour"].some(key => {
        const item = pillars?.[key];
        return item && (STEMS[item.stem] === cheondeok || BRANCHES[item.branch] === cheondeok);
      });
      if (found) list.push({ code: "CHEONDEOK", label: "천덕귀인", basis: "월지 기준" });
    }
    const triad = triadOf(monthBranch);
    const woldeok = triad ? WOLDEOK[triad.element] : null;
    if (woldeok) {
      const found = ["year", "month", "day", "hour"].some(key => {
        const item = pillars?.[key];
        return item && STEMS[item.stem] === woldeok;
      });
      if (found) list.push({ code: "WOLDEOK", label: "월덕귀인", basis: "월지 삼합 기준" });
    }
  }

  return Object.freeze(list.map(item => Object.freeze(item)));
}

/* ---------------------------------------------------------------------------
 * 대운 · 세운 · 월운
 * ------------------------------------------------------------------------- */

export const GENDER = Object.freeze({ MALE: "male", FEMALE: "female" });

/**
 * 대운.
 *  - 방향: 년간 양(짝수)+남 → 순행, 음+남 → 역행, 양+여 → 역행, 음+여 → 순행.
 *  - 시작 나이: 순행이면 다음 節까지, 역행이면 지난 節까지의 날수 ÷ 3 (3일 = 1년, 1일 = 4개월).
 *  - 간지는 월주에서 60갑자 순/역으로 10년씩.
 */
export function daeun({ atMs, month, year, gender, count = 10 }) {
  if (!Object.values(GENDER).includes(gender)) {
    return { ok: false, code: CALENDAR_ERROR.GENDER_INVALID, gender };
  }
  if (!month || !year) return { ok: false, code: CALENDAR_ERROR.DATE_INVALID };
  const forward = (year.stem % 2 === 0 && gender === GENDER.MALE)
    || (year.stem % 2 === 1 && gender === GENDER.FEMALE);
  const term = forward ? termAfter(atMs) : termBefore(atMs);
  if (!term) return { ok: false, code: CALENDAR_ERROR.DATE_INVALID };
  const days = Math.abs(term.atMs - atMs) / MS_DAY;
  const startYearsFloat = days / 3;
  let startYears = Math.floor(startYearsFloat);
  let startMonths = Math.round((startYearsFloat - startYears) * 12);
  if (startMonths >= 12) {
    startYears += 1;
    startMonths -= 12;
  }
  const base = sexagenaryIndex(month.stem, month.branch);
  const list = [];
  for (let index = 1; index <= count; index++) {
    const sexagenary = ((base + (forward ? index : -index)) % 60 + 60) % 60;
    list.push(Object.freeze({
      order: index,
      sexagenary,
      stem: sexagenary % 10,
      branch: sexagenary % 12,
      hanja: `${STEMS[sexagenary % 10]}${BRANCHES[sexagenary % 12]}`,
      fromAge: startYears + (index - 1) * 10,
      toAge: startYears + index * 10 - 1
    }));
  }
  return Object.freeze({
    ok: true,
    forward,
    directionLabel: forward ? "순행" : "역행",
    startAge: Object.freeze({ years: startYears, months: startMonths }),
    startTerm: Object.freeze({ name: term.name, kst: term.kst }),
    daysToTerm: Math.round(days * 10) / 10,
    list: Object.freeze(list),
    note: "3일 = 1년, 1일 = 4개월로 환산합니다."
  });
}

/** 세운 — 한 해의 년주와 일간 기준 십성. */
export function seunList(fromYear, count = 10) {
  const list = [];
  for (let index = 0; index < count; index++) {
    const year = fromYear + index;
    const pillarValue = yearPillar(year, null);
    list.push(Object.freeze({
      year,
      ...pillarValue,
      hanja: pillarValue.hanja
    }));
  }
  return Object.freeze(list);
}

/** 월운 — 그 해 12개 월주(입춘~다음 해 소한). */
export function wolunOfYear(year) {
  const out = [];
  const terms = [...solarTermsOfYear(year), ...solarTermsOfYear(year + 1)]
    .filter(term => term.major)
    .sort((a, b) => a.atMs - b.atMs);
  const start = terms.findIndex(term => term.name === "입춘"
    && new Date(term.atMs + KST_OFFSET_MINUTES * MS_MINUTE).getUTCFullYear() === year);
  for (let index = start; index < start + 12 && index < terms.length; index++) {
    const term = terms[index];
    const next = terms[index + 1] ?? null;
    const month = monthPillar(term.atMs + 1000);
    out.push(Object.freeze({
      term: term.name,
      from: term.kst,
      to: next?.kst ?? null,
      fromMs: term.atMs,
      branch: month?.branch ?? null,
      stem: month?.stem ?? null,
      hanja: month?.hanja ?? null,
      ko: month?.ko ?? null
    }));
  }
  return Object.freeze(out);
}
