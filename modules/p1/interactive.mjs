/**
 * Pickle AI Village — VILLAGE-NIGHT-M | Life House 입력·세션 도우미
 *
 * 이 파일은 **화면 입력을 값으로 바꾸는 순수 함수**와, 새로고침 전까지만 유지되는
 * 세션 상태를 담습니다. 저장소(파일·localStorage·RTDB)를 만들지 않습니다.
 *
 *  - 소유자 출생 정보: `/private/saju/owner` 가 연결되기 전에는 이 세션에만 둡니다.
 *  - 타인 만세력: 조회 결과를 저장하지 않습니다(ephemeral).
 *  - 시간 가계부: 입력·타이머로 기록한 값만 씁니다. 기록 없는 시간을 업무로 추정하지 않습니다.
 *  - 비전보드 이미지: 사용자가 고른 파일을 objectURL 로 화면에만 표시하고 업로드하지 않습니다.
 */

import { parseDateKey, kstDateKey, round, TIME_CATEGORY, TIME_CATEGORY_LABEL } from "./constants.mjs";
import { lunarToSolar } from "./saju/calendar.mjs";

/** 출생 지역 — 경도 보정값(분). 진태양시의 경도 성분만 반영하며 균시차는 넣지 않습니다. */
export const REGIONS = Object.freeze([
  Object.freeze({ id: "seoul", label: "서울", longitudeCorrectionMinutes: -32 }),
  Object.freeze({ id: "incheon", label: "인천", longitudeCorrectionMinutes: -33 }),
  Object.freeze({ id: "busan", label: "부산", longitudeCorrectionMinutes: -24 }),
  Object.freeze({ id: "daegu", label: "대구", longitudeCorrectionMinutes: -26 }),
  Object.freeze({ id: "gwangju", label: "광주", longitudeCorrectionMinutes: -33 }),
  Object.freeze({ id: "daejeon", label: "대전", longitudeCorrectionMinutes: -31 }),
  Object.freeze({ id: "gangneung", label: "강릉", longitudeCorrectionMinutes: -24 }),
  Object.freeze({ id: "jeju", label: "제주", longitudeCorrectionMinutes: -34 }),
  Object.freeze({ id: "other", label: "기타(보정 안 함)", longitudeCorrectionMinutes: 0 })
]);

export const REGION_BY_ID = new Map(REGIONS.map(region => [region.id, region]));

export const TIME_PERIOD = Object.freeze({ DAY: "day", WEEK: "week", MONTH: "month" });
export const TIME_PERIOD_LABEL = Object.freeze({ day: "일별", week: "주별", month: "월별" });

const isText = value => typeof value === "string" && value.trim() !== "";
const text = value => (isText(value) ? String(value).trim() : null);
const bool = value => value === true || value === "true" || value === "on" || value === "1";
const numberOrNull = value => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(String(value).replace(/[,\s₩원]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
};

function timeToMinutes(value) {
  const match = String(value ?? "").trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return hour * 60 + minute;
}

function dateError(value, calendar, leap) {
  if (!value) return "DATE_REQUIRED";
  const parsed = parseDateKey(value);
  if (parsed === null) return "DATE_INVALID";
  if (calendar === "lunar") {
    const [year, month, day] = value.split("-").map(Number);
    const converted = lunarToSolar({ year, month, day, leap: leap === true });
    if (!converted.ok) return converted.code ?? "LUNAR_INVALID";
  }
  return null;
}

/**
 * 소유자 출생 정보 폼 → 프로필.
 * values 는 문자열 폼 값입니다(체크박스는 true/false 또는 "on").
 */
export function normalizeProfile(values = {}) {
  const errors = [];
  const calendar = values.calendar === "lunar" ? "lunar" : "solar";
  const leap = calendar === "lunar" && bool(values.leap);
  const birthDate = text(values.birthDate);
  const dateIssue = dateError(birthDate, calendar, leap);
  if (dateIssue) errors.push({ code: dateIssue, path: "birthDate" });

  const hourUnknown = bool(values.hourUnknown);
  const birthTime = hourUnknown ? null : text(values.birthTime);
  if (!hourUnknown && birthTime && timeToMinutes(birthTime) === null) {
    errors.push({ code: "TIME_INVALID", path: "birthTime" });
  }
  if (!hourUnknown && !birthTime) errors.push({ code: "TIME_REQUIRED", path: "birthTime" });

  const gender = values.gender === "male" || values.gender === "female" ? values.gender : null;
  const regionId = REGION_BY_ID.has(values.region) ? values.region : "other";
  const region = REGION_BY_ID.get(regionId);
  const applyTrueSolar = bool(values.applyTrueSolar);
  const ziHourRule = values.ziHourRule === "23h" ? "23h" : "midnight";

  if (errors.length > 0) {
    return Object.freeze({ ok: false, errors: Object.freeze(errors), profile: null });
  }
  return Object.freeze({
    ok: true,
    errors: Object.freeze([]),
    profile: Object.freeze({
      birthDate,
      birthTime,
      gender,
      calendar,
      leap,
      region: regionId,
      regionLabel: region.label,
      timezoneMinutes: 9 * 60,
      longitudeCorrectionMinutes: applyTrueSolar ? region.longitudeCorrectionMinutes : 0,
      applyTrueSolar,
      ziHourRule,
      daeunBasis: "traditional",
      storagePath: "/private/saju/owner"
    })
  });
}

/** 프로필 → 폼 기본값(수정 화면). */
export function profileToForm(profile = {}) {
  return Object.freeze({
    calendar: profile.calendar ?? "solar",
    leap: profile.leap === true,
    birthDate: profile.birthDate ?? "",
    birthTime: profile.birthTime ?? "",
    hourUnknown: profile.birthTime === null && Boolean(profile.birthDate),
    gender: profile.gender ?? "",
    region: profile.region ?? "seoul",
    applyTrueSolar: Number(profile.longitudeCorrectionMinutes ?? 0) !== 0,
    ziHourRule: profile.ziHourRule ?? "midnight"
  });
}

let sequence = 0;
function nextId(prefix, now) {
  sequence = (sequence + 1) % 1000;
  return `${prefix}${String(now).slice(-6)}${String(sequence).padStart(3, "0")}`;
}

/**
 * 시간 가계부 수동 입력 → 기록 1건.
 * 시작·종료가 있으면 그 차이를, 없으면 분 입력을 씁니다. 둘 다 없으면 기록하지 않습니다.
 */
export function entryFromValues(values = {}, { now = Date.now(), id = null } = {}) {
  const errors = [];
  const date = text(values.entryDate) ?? kstDateKey(now);
  if (parseDateKey(date) === null) errors.push({ code: "DATE_INVALID", path: "entryDate" });
  const category = Object.values(TIME_CATEGORY).includes(values.category) ? values.category : null;
  if (!category) errors.push({ code: "CATEGORY_INVALID", path: "category" });

  const start = timeToMinutes(values.startTime);
  const end = timeToMinutes(values.endTime);
  let minutes = null;
  if (isText(values.startTime) || isText(values.endTime)) {
    if (start === null || end === null) errors.push({ code: "TIME_INVALID", path: "startTime" });
    else if (end <= start) errors.push({ code: "TIME_RANGE_INVALID", path: "endTime" });
    else minutes = end - start;
  } else {
    minutes = numberOrNull(values.minutes);
    if (minutes === null || minutes <= 0) errors.push({ code: "MINUTES_INVALID", path: "minutes" });
  }

  const revenue = numberOrNull(values.revenue);
  if (revenue !== null && revenue < 0) errors.push({ code: "REVENUE_INVALID", path: "revenue" });

  if (errors.length > 0 || minutes === null) {
    return Object.freeze({ ok: false, errors: Object.freeze(errors), entry: null });
  }
  return Object.freeze({
    ok: true,
    errors: Object.freeze([]),
    entry: Object.freeze({
      id: id ?? nextId("E", now),
      date,
      category,
      categoryLabel: TIME_CATEGORY_LABEL[category],
      label: text(values.label),
      goalId: text(values.goalId),
      minutes: Math.round(minutes * 100) / 100,
      revenue,
      source: "manual"
    })
  });
}

/** 타이머 시작 — 분류는 필수, 시작 시각만 보관합니다. */
export function timerStart(values = {}, { now = Date.now() } = {}) {
  const category = Object.values(TIME_CATEGORY).includes(values.timerCategory) ? values.timerCategory : null;
  if (!category) return Object.freeze({ ok: false, code: "CATEGORY_INVALID", timer: null });
  return Object.freeze({
    ok: true,
    timer: Object.freeze({
      startedAt: now,
      category,
      label: text(values.timerLabel),
      goalId: text(values.timerGoalId),
      revenue: numberOrNull(values.timerRevenue)
    })
  });
}

/**
 * 타이머 정지 → 기록 1건. 실제로 잰 시간만 분 단위로 반올림합니다(추정 없음).
 */
export function timerStop(timer, { now = Date.now(), id = null } = {}) {
  if (!timer || !Number.isFinite(timer.startedAt)) {
    return Object.freeze({ ok: false, code: "TIMER_NOT_RUNNING", entry: null });
  }
  const elapsedMs = Math.max(0, now - timer.startedAt);
  const minutes = Math.max(1, Math.round(elapsedMs / 60000));
  if (minutes > 24 * 60) {
    return Object.freeze({ ok: false, code: "TIMER_TOO_LONG", entry: null });
  }
  return Object.freeze({
    ok: true,
    entry: Object.freeze({
      id: id ?? nextId("T", now),
      date: kstDateKey(now),
      category: timer.category,
      categoryLabel: TIME_CATEGORY_LABEL[timer.category],
      label: timer.label ?? null,
      goalId: timer.goalId ?? null,
      minutes,
      revenue: timer.revenue ?? null,
      source: "timer"
    }),
    elapsedMinutes: round(elapsedMs / 60000, 1)
  });
}

/** 비전보드 성취 기록 폼 → 기록 1건. */
export function achievementFromValues(values = {}, { now = Date.now(), buckets = [] } = {}) {
  const errors = [];
  const bucketId = text(values.bucketId);
  if (!bucketId) errors.push({ code: "BUCKET_REQUIRED", path: "bucketId" });
  else if (Array.isArray(buckets) && buckets.length > 0 && !buckets.includes(bucketId)) {
    errors.push({ code: "BUCKET_UNKNOWN", path: "bucketId" });
  }
  const achievedAt = text(values.achievedAt) ?? kstDateKey(now);
  if (parseDateKey(achievedAt) === null) errors.push({ code: "DATE_INVALID", path: "achievedAt" });
  const evidenceUrl = text(values.evidenceUrl);
  if (evidenceUrl && !/^https?:\/\//i.test(evidenceUrl)) errors.push({ code: "EVIDENCE_URL_INVALID", path: "evidenceUrl" });
  if (errors.length > 0) return Object.freeze({ ok: false, errors: Object.freeze(errors), achievement: null });
  return Object.freeze({
    ok: true,
    errors: Object.freeze([]),
    achievement: Object.freeze({
      id: nextId("A", now),
      bucketId,
      achievedAt,
      note: text(values.note),
      evidenceUrl,
      verified: Boolean(evidenceUrl)
    })
  });
}

/** 타인 만세력 폼 → 조회 입력. 결과는 저장하지 않습니다. */
export function otherLookupInput(values = {}) {
  const calendar = values.otherCalendar === "lunar" ? "lunar" : "solar";
  const leap = calendar === "lunar" && bool(values.otherLeap);
  const date = text(values.otherDate);
  const issue = dateError(date, calendar, leap);
  if (issue) return Object.freeze({ ok: false, code: issue, input: null });
  const hourUnknown = bool(values.otherHourUnknown);
  const time = hourUnknown ? null : text(values.otherTime);
  if (!hourUnknown && time && timeToMinutes(time) === null) {
    return Object.freeze({ ok: false, code: "TIME_INVALID", input: null });
  }
  const regionId = REGION_BY_ID.has(values.otherRegion) ? values.otherRegion : "other";
  const region = REGION_BY_ID.get(regionId);
  return Object.freeze({
    ok: true,
    input: Object.freeze({
      date,
      calendar,
      leap,
      time: hourUnknown ? null : time,
      gender: values.otherGender === "male" || values.otherGender === "female" ? values.otherGender : null,
      region: regionId,
      regionLabel: region.label,
      timezoneMinutes: 9 * 60,
      longitudeCorrectionMinutes: bool(values.otherTrueSolar) ? region.longitudeCorrectionMinutes : 0,
      ziHourRule: values.otherZiHourRule === "23h" ? "23h" : "midnight"
    })
  });
}

/** 기간 집계에 쓰는 구간 — 화면 표기용 라벨과 하루 수. */
export function periodRange(period, today) {
  const mode = Object.values(TIME_PERIOD).includes(period) ? period : TIME_PERIOD.WEEK;
  if (mode === TIME_PERIOD.DAY) {
    return Object.freeze({ period: mode, label: today, from: today, to: today, days: 1, capacityHours: 24 });
  }
  if (mode === TIME_PERIOD.MONTH) {
    const [year, month] = today.split("-").map(Number);
    const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const from = `${today.slice(0, 7)}-01`;
    const to = `${today.slice(0, 7)}-${String(days).padStart(2, "0")}`;
    return Object.freeze({ period: mode, label: today.slice(0, 7), from, to, days, capacityHours: days * 24 });
  }
  const weekday = new Date(parseDateKey(today)).getUTCDay();
  const offset = (weekday + 6) % 7;
  const fromMs = parseDateKey(today) - offset * 86400000;
  const toMs = fromMs + 6 * 86400000;
  const from = new Date(fromMs).toISOString().slice(0, 10);
  const to = new Date(toMs).toISOString().slice(0, 10);
  return Object.freeze({ period: mode, label: `${from} ~ ${to}`, from, to, days: 7, capacityHours: 168 });
}

/** 세션 상태 — 저장소 없이 화면이 사는 동안만 유지됩니다. */
export function createP1Session(initial = {}) {
  const state = {
    profile: initial.profile ?? null,
    entries: Array.isArray(initial.entries) ? [...initial.entries] : [],
    achievements: Array.isArray(initial.achievements) ? [...initial.achievements] : [],
    images: { ...(initial.images ?? {}) },
    timer: initial.timer ?? null,
    otherLookupInput: initial.otherLookupInput ?? null,
    ui: {
      profileEditing: false,
      period: initial.period ?? TIME_PERIOD.WEEK,
      profileError: null,
      timeError: null,
      otherError: null,
      achievementError: null,
      notice: null,
      ...(initial.ui ?? {})
    }
  };
  const listeners = new Set();
  const notify = () => listeners.forEach(listener => { try { listener(state); } catch (error) { /* 화면 갱신 실패 무시 */ } });

  return Object.freeze({
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setProfile(profile) {
      state.profile = profile ? Object.freeze({ ...profile }) : null;
      state.ui.profileEditing = false;
      state.ui.profileError = null;
      notify();
    },
    editProfile(on) {
      state.ui.profileEditing = on === true;
      state.ui.profileError = null;
      notify();
    },
    addEntry(entry) {
      state.entries = [...state.entries, Object.freeze({ ...entry })];
      state.ui.timeError = null;
      notify();
    },
    removeEntry(id) {
      state.entries = state.entries.filter(entry => entry.id !== id);
      notify();
    },
    setTimer(timer) {
      state.timer = timer ? Object.freeze({ ...timer }) : null;
      notify();
    },
    addAchievement(achievement) {
      state.achievements = [...state.achievements, Object.freeze({ ...achievement })];
      state.ui.achievementError = null;
      notify();
    },
    setImage(bucketId, url) {
      state.images = { ...state.images, [bucketId]: url };
      notify();
    },
    clearImage(bucketId) {
      const next = { ...state.images };
      delete next[bucketId];
      state.images = next;
      notify();
    },
    setOtherLookup(input) {
      state.otherLookupInput = input ? Object.freeze({ ...input }) : null;
      state.ui.otherError = null;
      notify();
    },
    setPeriod(period) {
      state.ui.period = Object.values(TIME_PERIOD).includes(period) ? period : TIME_PERIOD.WEEK;
      notify();
    },
    setError(key, error) {
      state.ui[key] = error ?? null;
      notify();
    },
    summary() {
      return Object.freeze({
        profileSaved: Boolean(state.profile),
        profilePersisted: false,
        entries: state.entries.length,
        achievements: state.achievements.length,
        images: Object.keys(state.images).length,
        timerActive: Boolean(state.timer)
      });
    }
  });
}
