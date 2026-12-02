/**
 * Pickle AI Village — VILLAGE-V1.2-P1 | Life House · 시간 가계부
 * Version: 0.1.0
 *
 * 업무별 투입 시간을 기록해 "무엇에 시간을 썼고, 그 시간이 얼마를 벌었나"를 봅니다.
 *   - 분류별 주간 시간(핵심 업무 · 부수 업무 · 학습 · 가족 · 집안일 · 휴식 · 이동 · 기타)
 *   - 시간당 수익 (수익이 적힌 업무 시간만으로 계산 — 전체 시간으로 나누지 않음)
 *   - 주간 시간 사용 분석 (미기록 시간, 핵심 업무 목표 20시간 대비, 상위 분류)
 *
 * 기록이 없는 시간은 0 이 아니라 `미기록` 입니다(하루 24시간에서 빼서 보여 줌).
 * 수익 금액은 개인 재무이므로 소유자에게만 보여 줍니다.
 */

import {
  LINK,
  METRIC_STATE,
  TIME_CATEGORY,
  TIME_CATEGORY_LABEL,
  FREEDOM_TARGET,
  isFiniteNumber,
  round,
  percent,
  parseDateKey,
  isoWeekKey,
  kstDateKey
} from "./constants.mjs";
import { guardPrivate, PRIVATE_DOMAIN } from "./privacy.mjs";
import { periodRange, TIME_PERIOD } from "./interactive.mjs";

export const SCHEMA_VERSION = "0.1.0";
export const TASK_ID = "P1-05";

export const TIME_ERROR = Object.freeze({
  ENTRY_INVALID: "TIME_ENTRY_INVALID",
  ENTRY_ID_DUPLICATE: "TIME_ENTRY_ID_DUPLICATE",
  DATE_INVALID: "TIME_DATE_INVALID",
  CATEGORY_INVALID: "TIME_CATEGORY_INVALID",
  MINUTES_INVALID: "TIME_MINUTES_INVALID",
  REVENUE_INVALID: "TIME_REVENUE_INVALID"
});

/** 하루·주 시간 상한 — 초과 기록은 잘라 내지 않고 경고로 남깁니다. */
export const HOURS = Object.freeze({ day: 24, week: 168 });

const CATEGORIES = Object.freeze(Object.values(TIME_CATEGORY));
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const isText = value => typeof value === "string" && value.trim() !== "";
const text = value => (isText(value) ? String(value).trim() : null);

export function normalizeEntries(rows) {
  const errors = [];
  const warnings = [];
  const items = [];
  const push = (code, path, detail = null) => errors.push({ code, path, detail });
  const seen = new Set();

  if (rows === undefined || rows === null) return { ok: true, errors, warnings, items };
  if (!Array.isArray(rows)) {
    push(TIME_ERROR.ENTRY_INVALID, "$.entries");
    return { ok: false, errors, warnings, items };
  }

  rows.forEach((row, index) => {
    const path = `$.entries[${index}]`;
    if (!isObject(row)) {
      push(TIME_ERROR.ENTRY_INVALID, path);
      return;
    }
    const id = text(row.id) ?? `T${String(index + 1).padStart(3, "0")}`;
    if (seen.has(id)) push(TIME_ERROR.ENTRY_ID_DUPLICATE, `${path}.id`, id);
    else seen.add(id);
    const date = text(row.date);
    if (!date || parseDateKey(date) === null) {
      push(TIME_ERROR.DATE_INVALID, `${path}.date`, date);
      return;
    }
    const category = row.category;
    if (!CATEGORIES.includes(category)) {
      push(TIME_ERROR.CATEGORY_INVALID, `${path}.category`, category ?? null);
      return;
    }
    const minutes = row.minutes;
    if (!isFiniteNumber(minutes) || minutes <= 0) {
      push(TIME_ERROR.MINUTES_INVALID, `${path}.minutes`, minutes ?? null);
      return;
    }
    const revenue = row.revenue ?? null;
    if (revenue !== null && (!isFiniteNumber(revenue) || revenue < 0)) {
      push(TIME_ERROR.REVENUE_INVALID, `${path}.revenue`, revenue);
      return;
    }
    const hours = round(minutes / 60, 2);
    items.push(Object.freeze({
      id,
      date,
      week: isoWeekKey(date),
      category,
      categoryLabel: TIME_CATEGORY_LABEL[category],
      label: text(row.label),
      goalId: text(row.goal_id ?? row.goalId),
      minutes,
      hours,
      revenue,
      hourlyRevenue: isFiniteNumber(revenue) && hours > 0 ? round(revenue / hours, 0) : null,
      source: text(row.source) ?? "manual",
      billable: row.billable === true
    }));
  });

  return { ok: errors.length === 0, errors, warnings, items };
}

const sum = list => list.reduce((total, value) => total + value, 0);

/**
 * 주간 뷰.
 * `context.monthlyNetProfit` 을 주면 주간 추정 순이익으로 시간당 수익을 함께 냅니다
 * (월 순이익 × 7/30.4 ÷ 업무 시간). 추정값임을 표시합니다.
 */
export function buildWeekView(entries, weekKey, context = {}) {
  const rows = entries.filter(entry => entry.week === weekKey);
  const hoursByCategory = {};
  for (const category of CATEGORIES) hoursByCategory[category] = 0;
  for (const entry of rows) hoursByCategory[entry.category] = round(hoursByCategory[entry.category] + entry.hours, 2);

  const accounted = round(sum(rows.map(entry => entry.hours)), 2);
  const coreWork = hoursByCategory[TIME_CATEGORY.CORE_WORK];
  const sideWork = hoursByCategory[TIME_CATEGORY.SIDE_WORK];
  const workHours = round(coreWork + sideWork, 2);
  const businessRows = rows.filter(entry => isFiniteNumber(entry.revenue));
  const businessRevenue = sum(businessRows.map(entry => entry.revenue));
  const billedHours = sum(businessRows.map(entry => entry.hours));
  const monthlyNet = isFiniteNumber(context.monthlyNetProfit) ? context.monthlyNetProfit : null;

  const daily = {};
  for (const entry of rows) {
    daily[entry.date] = round((daily[entry.date] ?? 0) + entry.hours, 2);
  }
  const days = Object.entries(daily).sort(([a], [b]) => a.localeCompare(b));
  const overDays = days.filter(([, hours]) => hours > HOURS.day);

  const top = Object.entries(hoursByCategory)
    .filter(([, hours]) => hours > 0)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 3)
    .map(([category, hours]) => Object.freeze({ category, label: TIME_CATEGORY_LABEL[category], hours }));

  const flags = [];
  if (accounted > HOURS.week) {
    flags.push({ code: "WEEK_OVER_RECORDED", detail: `기록 합계 ${accounted}시간 — 한 주 168시간을 넘습니다.` });
  }
  if (overDays.length > 0) {
    flags.push({ code: "DAY_OVER_RECORDED", detail: `하루 24시간 초과 기록 ${overDays.length}일` });
  }
  if (coreWork > FREEDOM_TARGET.weeklyCoreHours) {
    flags.push({
      code: "CORE_HOURS_OVER_TARGET",
      detail: `핵심 업무 ${coreWork}시간 — 목표 ${FREEDOM_TARGET.weeklyCoreHours}시간을 넘었습니다.`
    });
  }
  if (workHours > 0 && percent(accounted - workHours, accounted) !== null
    && (accounted - workHours) / accounted < 0.3) {
    flags.push({ code: "REST_LOW", detail: "업무 외 시간(휴식·가족)이 기록의 30% 미만입니다." });
  }

  return Object.freeze({
    weekKey,
    days: days.map(([date, hours]) => Object.freeze({ date, hours })),
    hours: Object.freeze({
      total: accounted,
      coreWork,
      sideWork,
      work: workHours,
      unrecorded: round(Math.max(0, HOURS.week - accounted), 2),
      byCategory: Object.freeze(hoursByCategory)
    }),
    revenue: Object.freeze({
      recorded: isFiniteNumber(businessRevenue) && businessRows.length > 0 ? businessRevenue : null,
      billedHours: round(billedHours, 2),
      hourlyRevenue: billedHours > 0 && businessRows.length > 0 ? round(businessRevenue / billedHours, 0) : null,
      monthlyNetProfitUsed: monthlyNet,
      hourlyProfitFromNet: monthlyNet !== null && workHours > 0
        ? round((monthlyNet * (7 / 30.4)) / workHours, 0)
        : null,
      estimated: monthlyNet !== null
    }),
    coreWorkTarget: Object.freeze({
      target: FREEDOM_TARGET.weeklyCoreHours,
      value: coreWork,
      remaining: round(Math.max(0, FREEDOM_TARGET.weeklyCoreHours - coreWork), 2),
      achievement: percent(coreWork, FREEDOM_TARGET.weeklyCoreHours)
    }),
    top,
    flags,
    entries: Object.freeze(rows.length)
  });
}

/** 기록이 있는 주 목록 — 최신 주부터. */
export function listWeeks(entries) {
  return [...new Set(entries.map(entry => entry.week).filter(Boolean))].sort((a, b) => b.localeCompare(a));
}

/**
 * 기간(일·주·월) 집계 — 기록된 값만 합산하고, 기록이 없는 시간은 `미기록`으로 둡니다.
 * 업무 시간을 24시간에서 빼서 추정하지 않습니다(수면·개인 시간을 모르기 때문).
 */
export function buildPeriodView(entries, { period = TIME_PERIOD.WEEK, today, monthlyNetProfit = null } = {}) {
  const range = periodRange(period, today);
  const rows = entries.filter(entry => entry.date >= range.from && entry.date <= range.to);
  const hoursByCategory = {};
  for (const category of CATEGORIES) hoursByCategory[category] = 0;
  for (const entry of rows) hoursByCategory[entry.category] = round(hoursByCategory[entry.category] + entry.hours, 2);

  const total = round(sum(rows.map(entry => entry.hours)), 2);
  const coreWork = hoursByCategory[TIME_CATEGORY.CORE_WORK];
  const sideWork = hoursByCategory[TIME_CATEGORY.SIDE_WORK];
  const workHours = round(coreWork + sideWork, 2);
  const businessRows = rows.filter(entry => isFiniteNumber(entry.revenue));
  const businessRevenue = sum(businessRows.map(entry => entry.revenue));
  const billedHours = sum(businessRows.map(entry => entry.hours));
  const daily = {};
  for (const entry of rows) daily[entry.date] = round((daily[entry.date] ?? 0) + entry.hours, 2);
  const days = Object.entries(daily).sort(([a], [b]) => a.localeCompare(b)).map(([date, hours]) => ({ date, hours }));

  const flags = [];
  if (total > range.capacityHours) {
    flags.push({ code: "PERIOD_OVER_RECORDED", detail: `기록 합계 ${total}시간 — ${range.label} 기준 ${range.capacityHours}시간을 넘습니다.` });
  }
  if (period === TIME_PERIOD.WEEK && coreWork > FREEDOM_TARGET.weeklyCoreHours) {
    flags.push({
      code: "CORE_HOURS_OVER_TARGET",
      detail: `핵심 업무 ${coreWork}시간 — 목표 ${FREEDOM_TARGET.weeklyCoreHours}시간을 넘었습니다.`
    });
  }

  return Object.freeze({
    period,
    label: range.label,
    from: range.from,
    to: range.to,
    days: range.days,
    capacityHours: range.capacityHours,
    entries: rows.length,
    hours: Object.freeze({
      total,
      coreWork,
      sideWork,
      work: workHours,
      unrecorded: round(Math.max(0, range.capacityHours - total), 2),
      byCategory: Object.freeze(hoursByCategory)
    }),
    revenue: Object.freeze({
      recorded: businessRows.length > 0 ? businessRevenue : null,
      billedHours: round(billedHours, 2),
      hourlyRevenue: billedHours > 0 && businessRows.length > 0 ? round(businessRevenue / billedHours, 0) : null,
      monthlyNetProfitUsed: isFiniteNumber(monthlyNetProfit) ? monthlyNetProfit : null,
      hourlyProfitFromNet: isFiniteNumber(monthlyNetProfit) && workHours > 0
        ? round((monthlyNetProfit * ((range.days / 7) * (7 / 30.4))) / workHours, 0)
        : null,
      estimated: isFiniteNumber(monthlyNetProfit)
    }),
    coreWorkTarget: Object.freeze({
      target: FREEDOM_TARGET.weeklyCoreHours,
      value: coreWork,
      remaining: round(Math.max(0, FREEDOM_TARGET.weeklyCoreHours - coreWork), 2),
      achievement: period === TIME_PERIOD.WEEK ? percent(coreWork, FREEDOM_TARGET.weeklyCoreHours) : null,
      applies: period === TIME_PERIOD.WEEK
    }),
    days: Object.freeze(days),
    flags: Object.freeze(flags)
  });
}

/**
 * 시간 가계부 뷰.
 * context.monthlyNetProfit 은 수익관리센터의 월 순이익(소유자 전용)입니다.
 */
export function buildTimeView(dataset = {}, context = {}) {
  const normalized = normalizeEntries(context.entries ?? dataset.entries ?? []);
  const weeks = listWeeks(normalized.items);
  const selected = context.weekKey && weeks.includes(context.weekKey) ? context.weekKey : weeks[0] ?? null;
  const owner = context.scope === "owner" || guardPrivate(PRIVATE_DOMAIN.ASSET, {
    viewer: context.viewer,
    channel: context.channel
  }).ok;
  const monthlyNet = owner && isFiniteNumber(context.monthlyNetProfit) ? context.monthlyNetProfit : null;
  const weekly = selected ? buildWeekView(normalized.items, selected, { monthlyNetProfit: monthlyNet }) : null;
  const today = kstDateKey(context.now ?? Date.now());
  const period = Object.values(TIME_PERIOD).includes(context.period) ? context.period : TIME_PERIOD.WEEK;
  const periodView = buildPeriodView(normalized.items, { period, today, monthlyNetProfit: monthlyNet });
  const range = periodRange(period, today);
  const visibleEntries = owner
    ? normalized.items.filter(entry => entry.date >= range.from && entry.date <= range.to)
    : [];

  const categoryTotals = {};
  for (const category of CATEGORIES) {
    categoryTotals[category] = round(
      sum(normalized.items.filter(entry => entry.category === category).map(entry => entry.hours)),
      2
    );
  }

  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    dataIntegration: normalized.items.length > 0 ? (context.connection ?? LINK.MANUAL) : LINK.NOT_CONNECTED,
    weekKeys: Object.freeze(weeks),
    weekKey: selected,
    weekly,
    period,
    periodView,
    entries: Object.freeze(visibleEntries),
    timer: context.timer ?? null,
    allWeeks: Object.freeze(weeks.map(weekKey => Object.freeze({
      weekKey,
      hours: round(sum(normalized.items.filter(entry => entry.week === weekKey).map(entry => entry.hours)), 2),
      coreWork: round(sum(normalized.items
        .filter(entry => entry.week === weekKey && entry.category === TIME_CATEGORY.CORE_WORK)
        .map(entry => entry.hours)), 2)
    }))),
    categoryTotals: Object.freeze(categoryTotals),
    totals: Object.freeze({
      entries: normalized.items.length,
      hours: round(sum(normalized.items.map(entry => entry.hours)), 2),
      days: new Set(normalized.items.map(entry => entry.date)).size
    }),
    privacy: Object.freeze({
      domain: PRIVATE_DOMAIN.ASSET,
      revenueShown: owner && (weekly?.revenue.recorded !== null || weekly?.revenue.hourlyProfitFromNet !== null)
    }),
    errors: normalized.errors,
    warnings: normalized.warnings,
    today
  });
}

/** 공개 투영 — 시간 합계만(수익·업무명 없이). */
export function buildTimePublicView(view) {
  const connected = view.dataIntegration !== LINK.NOT_CONNECTED;
  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    dataIntegration: view.dataIntegration,
    state: connected ? METRIC_STATE.PARTIAL : METRIC_STATE.NOT_CONNECTED,
    weekHours: connected ? view.weekly?.hours.total ?? null : null,
    valuesExposed: false
  });
}
