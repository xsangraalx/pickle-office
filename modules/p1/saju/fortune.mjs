/**
 * Pickle AI Village — VILLAGE-V1.2-P1 | 사주·운세 (해석 레이어)
 * Version: 0.1.0
 *
 * 계산(`calendar.mjs`)과 **해석을 분리**합니다.
 *   - 계산: 검증된 역법(만세력·오행·십성·신살·대운·세운·월운) — 순수 함수
 *   - 해석 A: 전통 규칙을 정리한 참고 문장 (`source: "rules"`, 미래 예측 아님)
 *   - 해석 B: AI 해석은 **연결하지 않음**(`NOT_CONNECTED`) — 요청서만 만들어 둡니다
 *
 * 개인정보
 *   - 소유자의 출생 정보는 `/private` 소유자 전용입니다. 소유자가 아니면 값 없이
 *     `소유자 전용` 만 돌려줍니다.
 *   - 오늘의 운세는 **소유자 전용 브리핑 채널에서만** 열립니다.
 *   - 타인 만세력 조회는 한 번 계산하고 저장하지 않습니다(`persisted: false`).
 */

import {
  CALENDAR_ERROR,
  ELEMENT_LABEL,
  GENDER,
  STEM_ELEMENT,
  BRANCH_ELEMENT,
  daeun,
  dayPillar,
  fourPillars,
  lunarToSolar,
  solarToLunar,
  seunList,
  fiveElements,
  monthPillar,
  sinsal,
  tenGod,
  wolunOfYear,
  yearPillar
} from "./calendar.mjs";
import {
  LINK,
  METRIC_STATE,
  isFiniteNumber,
  parseDateKey,
  kstDateKey
} from "../constants.mjs";
import {
  OWNER_CHANNEL,
  PRIVATE_DOMAIN,
  checkStoragePath,
  ephemeral,
  guardPrivate,
  ownerBriefingGate
} from "../privacy.mjs";

export const SCHEMA_VERSION = "0.1.0";
export const TASK_ID = "P1-07";
export const RULESET_ID = "p1-saju-daily-v1";

export const SAJU_ERROR = Object.freeze({
  PROFILE_INVALID: "PROFILE_INVALID",
  CALENDAR_INVALID: "CALENDAR_INVALID",
  MONTH_INVALID: "MONTH_INVALID",
  OWNER_ONLY: "OWNER_ONLY"
});

/** 지지의 본기(本氣) 천간 — 십성 표시에만 씁니다. */
const BRANCH_MAIN_STEM = Object.freeze([9, 5, 0, 1, 4, 2, 3, 5, 6, 7, 4, 8]);

/** 지지 관계 — 충·육합·형만 다룹니다(파·해는 문헌 차이가 커서 제외). */
const CLASH = Object.freeze([[0, 6], [1, 7], [2, 8], [3, 9], [4, 10], [5, 11]]);
const COMBINE = Object.freeze([[0, 1], [2, 11], [3, 10], [4, 9], [5, 8], [6, 7]]);
const FORMS = Object.freeze([
  [2, 5, 8], [1, 10, 7], [0, 3]
]);

const RELATION_LABEL = Object.freeze({ clash: "충", combine: "합", form: "형", same: "같음", none: "없음" });

function branchRelation(a, b) {
  if (!Number.isInteger(a) || !Number.isInteger(b)) return "none";
  if (a === b) return "same";
  if (CLASH.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) return "clash";
  if (COMBINE.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) return "combine";
  if (FORMS.some(group => group.includes(a) && group.includes(b))) return "form";
  return "none";
}

/** 오늘의 운세 점수 규칙(공개 문서화). 같은 입력이면 같은 값. */
export const DAILY_RULES = Object.freeze({
  tenGodScore: Object.freeze({
    정관: 2, 정재: 2, 정인: 2, 식신: 1, 편재: 1,
    편인: 0, 비견: 0, 상관: -1, 편관: -1, 겁재: -1
  }),
  branchScore: Object.freeze({ combine: 2, same: 1, form: -1, clash: -2, none: 0 }),
  elementScore: Object.freeze({ resource: 1, same: 1, output: 0, wealth: 0, officer: -1 }),
  labels: Object.freeze([
    Object.freeze({ min: 3, label: "아주 좋음", tone: "good" }),
    Object.freeze({ min: 1, label: "좋음", tone: "good" }),
    Object.freeze({ min: 0, label: "보통", tone: "neutral" }),
    Object.freeze({ min: -2, label: "주의", tone: "caution" }),
    Object.freeze({ min: -99, label: "조심", tone: "risk" })
  ])
});

function labelOf(score) {
  return DAILY_RULES.labels.find(item => score >= item.min) ?? DAILY_RULES.labels.at(-1);
}

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const redactedTenGod = (dayStem, targetStem) => (Number.isInteger(targetStem) ? tenGod(dayStem, targetStem) : null);

/**
 * 원국(사주) 만들기 — 계산만. 소유자 여부는 호출자가 정합니다.
 * input: { birthDate, birthTime|null, gender, timezoneMinutes, longitudeCorrectionMinutes, ziHourRule, region }
 */
export function buildChart(input = {}) {
  const errors = [];
  const gender = input.gender ?? null;
  if (gender !== null && !Object.values(GENDER).includes(gender)) {
    errors.push({ code: CALENDAR_ERROR.GENDER_INVALID, path: "gender", detail: gender });
  }
  const computed = fourPillars({
    date: input.birthDate,
    time: input.birthTime ?? null,
    timezoneMinutes: input.timezoneMinutes,
    longitudeCorrectionMinutes: input.longitudeCorrectionMinutes,
    ziHourRule: input.ziHourRule
  });
  errors.push(...computed.errors);
  if (!computed.pillars) {
    return { ok: false, errors, chart: null };
  }
  const pillars = computed.pillars;
  const dayStem = pillars.day.stem;
  const tenGods = {};
  for (const key of ["year", "month", "day", "hour"]) {
    const item = pillars[key];
    if (!item) continue;
    tenGods[key] = Object.freeze({
      stem: tenGod(dayStem, item.stem),
      branch: tenGod(dayStem, BRANCH_MAIN_STEM[item.branch])
    });
  }
  const elements = fiveElements(pillars);
  const stars = sinsal(pillars);
  const bigLuck = gender === null ? null : daeun({
    atMs: computed.localMs,
    month: pillars.month,
    year: pillars.year,
    gender
  });

  return {
    ok: true,
    errors,
    warnings: computed.warnings,
    chart: Object.freeze({
      schemaVersion: SCHEMA_VERSION,
      task: TASK_ID,
      input: Object.freeze({
        birthDate: input.birthDate,
        birthTime: input.birthTime ?? null,
        gender,
        calendar: input.calendar ?? "solar",
        leap: input.leap === true,
        timezoneMinutes: computed.input.timezoneMinutes,
        longitudeCorrectionMinutes: computed.input.longitudeCorrectionMinutes,
        ziHourRule: computed.input.ziHourRule,
        region: input.region ?? null,
        hourUnknown: computed.input.hourUnknown
      }),
      pillars,
      dayMaster: Object.freeze({
        stem: dayStem,
        hanja: pillars.day.stemHanja,
        element: STEM_ELEMENT[dayStem],
        elementLabel: ELEMENT_LABEL[STEM_ELEMENT[dayStem]],
        polarity: dayStem % 2 === 0 ? "양" : "음"
      }),
      tenGods: Object.freeze(tenGods),
      elements,
      sinsal: stars,
      daeun: bigLuck,
      boundary: computed.boundary,
      accuracy: computed.accuracy,
      hourUnknown: computed.input.hourUnknown
    })
  };
}

/** 하루 운세 — 규칙 기반(예측 아님). */
export function dailyFortune(chart, dateKey) {
  if (!chart) return Object.freeze({ ok: false, code: SAJU_ERROR.PROFILE_INVALID });
  const parsed = parseDateKey(dateKey);
  if (parsed === null) return Object.freeze({ ok: false, code: SAJU_ERROR.CALENDAR_INVALID, date: dateKey });
  const date = new Date(parsed);
  const day = dayPillar(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  const god = tenGod(chart.dayMaster.stem, day.stem);
  const relation = branchRelation(chart.pillars.day.branch, day.branch);
  const elementRelation = (() => {
    const dayElement = chart.dayMaster.element;
    const targetElement = BRANCH_ELEMENT[day.branch];
    if (dayElement === targetElement) return "same";
    const generates = { wood: "fire", fire: "earth", earth: "metal", metal: "water", water: "wood" };
    if (generates[targetElement] === dayElement) return "resource";
    if (generates[dayElement] === targetElement) return "output";
    const controls = { wood: "earth", earth: "water", water: "fire", fire: "metal", metal: "wood" };
    if (controls[dayElement] === targetElement) return "wealth";
    if (controls[targetElement] === dayElement) return "officer";
    return "same";
  })();

  const reasons = [];
  let score = 0;
  const godScore = DAILY_RULES.tenGodScore[god] ?? 0;
  if (god) reasons.push({ code: `TEN_GOD_${god}`, text: `일진 천간이 ${god}입니다.`, score: godScore });
  score += godScore;
  const bScore = DAILY_RULES.branchScore[relation] ?? 0;
  if (relation !== "none") {
    reasons.push({
      code: `BRANCH_${relation.toUpperCase()}`,
      text: `일진 지지가 내 일지와 ${RELATION_LABEL[relation]} 관계입니다.`,
      score: bScore
    });
  }
  score += bScore;
  const eScore = DAILY_RULES.elementScore[elementRelation] ?? 0;
  if (eScore !== 0) {
    reasons.push({
      code: `ELEMENT_${elementRelation.toUpperCase()}`,
      text: `일진 지지 오행(${ELEMENT_LABEL[BRANCH_ELEMENT[day.branch]]})이 일간과 ${elementRelation === "resource" ? "나를 생하는" : elementRelation === "same" ? "같은" : "나를 극하는"} 관계입니다.`,
      score: eScore
    });
  }
  score += eScore;
  const label = labelOf(score);
  return Object.freeze({
    ok: true,
    date: dateKey,
    day: Object.freeze({ ...day }),
    tenGod: god,
    branchRelation: relation,
    score,
    label: label.label,
    tone: label.tone,
    reasons: Object.freeze(reasons),
    ruleset: RULESET_ID,
    interpretationSource: "rules",
    disclaimer: "전통 규칙을 정리한 참고용입니다. 미래를 예측하지 않습니다."
  });
}

/** 한 달 운세 캘린더. */
export function dailyCalendar(chart, options = {}) {
  const year = Number(options.year);
  const month = Number(options.month);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return Object.freeze({ ok: false, code: SAJU_ERROR.MONTH_INVALID });
  }
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const items = [];
  for (let day = 1; day <= days; day++) {
    const dateKey = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const fortune = dailyFortune(chart, dateKey);
    items.push(Object.freeze({
      date: dateKey,
      dayOfWeek: new Date(Date.UTC(year, month - 1, day)).getUTCDay(),
      hanja: fortune.day?.hanja ?? null,
      tenGod: fortune.tenGod ?? null,
      score: fortune.score ?? null,
      label: fortune.label ?? null,
      tone: fortune.tone ?? null
    }));
  }
  const scored = items.filter(item => isFiniteNumber(item.score));
  const good = scored.filter(item => item.tone === "good").length;
  return Object.freeze({
    ok: true,
    year,
    month,
    items: Object.freeze(items),
    summary: Object.freeze({
      days: items.length,
      good,
      caution: scored.filter(item => item.tone === "caution").length,
      risk: scored.filter(item => item.tone === "risk").length,
      averageScore: scored.length > 0
        ? Math.round((scored.reduce((sum, item) => sum + item.score, 0) / scored.length) * 10) / 10
        : null
    }),
    ruleset: RULESET_ID
  });
}

/**
 * 전통 규칙 정리 — "AI 해석"이 아닙니다.
 * 일간·오행 분포·십성 개수·신살 이름만 짧게 설명합니다.
 */
export function interpretRules(chart) {
  if (!chart) return Object.freeze({ ok: false, code: SAJU_ERROR.PROFILE_INVALID });
  const elementText = {
    wood: "자라남과 기획",
    fire: "표현과 확장",
    earth: "중심과 안정",
    metal: "정리와 결단",
    water: "흐름과 지혜"
  };
  const gods = chart.tenGods ?? {};
  const counts = {};
  for (const value of Object.values(gods)) {
    if (value.stem) counts[value.stem] = (counts[value.stem] ?? 0) + 1;
  }
  const topGods = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([god, count]) => `${god} ${count}`);

  return Object.freeze({
    ok: true,
    source: "rules",
    lines: Object.freeze([
      `일간은 ${chart.dayMaster.hanja}(${chart.dayMaster.elementLabel}) — ${elementText[chart.dayMaster.element]}의 결입니다.`,
      chart.elements.dominant
        ? `오행에서 ${chart.elements.labels[chart.elements.dominant]}이(가) ${chart.elements.dominantShare}%로 가장 많습니다.`
        : "오행 분포를 계산할 수 없습니다.",
      chart.elements.missing.length > 0
        ? `없는 오행: ${chart.elements.missing.map(key => chart.elements.labels[key]).join(" · ")}`
        : "다섯 오행이 모두 있습니다.",
      topGods.length > 0 ? `십성 분포: ${topGods.join(" · ")}` : "십성 분포를 계산할 수 없습니다.",
      chart.sinsal.length > 0 ? `신살: ${chart.sinsal.map(item => item.label).join(" · ")}` : "해당하는 신살이 없습니다.",
      chart.hourUnknown ? "출생 시각이 없어 시주는 비어 있습니다(여덟 글자 중 두 글자 미상)." : null
    ].filter(Boolean)),
    disclaimer: "전통 문헌의 규칙을 정리한 참고 문장입니다. 단정적 예측이나 의사결정 근거로 쓰지 않습니다.",
    aiUsed: false
  });
}

/** AI 해석 요청서 — 연결되지 않았음을 분명히 하고, 호출자가 원할 때만 넘깁니다. */
export function aiInterpretationRequest(chart) {
  if (!chart) return Object.freeze({ ok: false, code: SAJU_ERROR.PROFILE_INVALID });
  return Object.freeze({
    ok: true,
    status: LINK.NOT_CONNECTED,
    label: "미연동",
    reason: "유료 AI API 를 쓰지 않습니다. 해석이 필요하면 연결된 AI 에 아래 요청서를 넘깁니다.",
    request: Object.freeze({
      task: "SAJU_TRADITIONAL_READING",
      ruleset: RULESET_ID,
      pillars: Object.freeze({
        year: chart.pillars.year.hanja,
        month: chart.pillars.month.hanja,
        day: chart.pillars.day.hanja,
        hour: chart.pillars.hour?.hanja ?? null
      }),
      constraints: Object.freeze([
        "단정적 미래 예측 금지",
        "의료·법률·투자 조언 금지",
        "없는 값(시주 미상)을 채워 말하지 않기",
        "전통 해석임을 밝히기"
      ])
    })
  });
}

/**
 * 상세 운세 — 사업·재물·업무·대인관계.
 * 이미 계산된 일진의 규칙 신호만 나눠 담습니다. 새 예측을 만들지 않습니다.
 */
export function detailFortune(chart, dateKey) {
  const base = dailyFortune(chart, dateKey);
  if (!base?.ok) return Object.freeze({ ok: false, code: base?.code ?? SAJU_ERROR.PROFILE_INVALID, categories: Object.freeze([]) });
  const configs = [
    { id: "business", label: "사업운", gods: ["정관", "편관", "정재", "편재", "식신", "상관"], branch: ["combine", "form"], element: [] },
    { id: "wealth", label: "재물운", gods: ["정재", "편재"], branch: [], element: ["wealth"] },
    { id: "work", label: "업무운", gods: ["정관", "편관", "식신", "상관"], branch: ["combine", "clash"], element: [] },
    { id: "social", label: "대인관계운", gods: ["비견", "겁재", "정인", "편인"], branch: ["combine", "same", "clash"], element: ["resource", "same"] }
  ];
  const categories = configs.map(config => {
    const reasons = [];
    for (const reason of base.reasons ?? []) {
      if (reason.code?.startsWith("TEN_GOD_")) {
        const god = reason.code.slice("TEN_GOD_".length);
        if (config.gods.includes(god)) reasons.push(reason);
        continue;
      }
      if (reason.code?.startsWith("BRANCH_")) {
        const relation = reason.code.slice("BRANCH_".length).toLowerCase();
        if (config.branch.includes(relation)) reasons.push(reason);
        continue;
      }
      if (reason.code?.startsWith("ELEMENT_")) {
        const relation = reason.code.slice("ELEMENT_".length).toLowerCase();
        if (config.element.includes(relation)) reasons.push(reason);
      }
    }
    const score = reasons.reduce((total, reason) => total + (Number.isFinite(reason.score) ? reason.score : 0), 0);
    const label = reasons.length > 0 ? labelOf(score) : { label: "보통", tone: "neutral" };
    return Object.freeze({
      id: config.id,
      label: config.label,
      score,
      tone: label.tone,
      labelText: label.label,
      reasons: Object.freeze(reasons.map(reason => Object.freeze({ code: reason.code, text: reason.text, score: reason.score }))),
      basis: reasons.length > 0 ? "rule_signal" : "no_signal"
    });
  });
  return Object.freeze({
    ok: true,
    date: base.date,
    categories: Object.freeze(categories),
    ruleset: RULESET_ID,
    disclaimer: "전통 규칙을 항목별로 나눈 참고값입니다. 미래를 예측하거나 의사결정을 단정하지 않습니다."
  });
}

/**
 * 타인 만세력 조회 뷰 — 소유자 전용, 결과는 저장하지 않습니다.
 */
export function buildOtherLookupView(input = null, context = {}) {
  const guard = guardPrivate(PRIVATE_DOMAIN.BIRTH, { viewer: context.viewer, channel: context.channel });
  if (!guard.ok) {
    return Object.freeze({
      schemaVersion: SCHEMA_VERSION,
      task: TASK_ID,
      ownerOnly: true,
      state: METRIC_STATE.NOT_CONNECTED,
      label: "소유자 전용",
      input: null,
      result: null,
      notice: "로그인한 소유자만 조회할 수 있습니다.",
      persisted: false
    });
  }
  if (!input || !input.date) {
    return Object.freeze({
      schemaVersion: SCHEMA_VERSION,
      task: TASK_ID,
      ownerOnly: false,
      state: METRIC_STATE.EMPTY,
      input: null,
      result: null,
      notice: "생년월일을 입력하면 그 자리에서 계산합니다. 조회 결과는 저장하지 않습니다.",
      persisted: false
    });
  }
  const result = lookupOtherPerson(input, context);
  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    ownerOnly: false,
    state: result.ok ? METRIC_STATE.OK : METRIC_STATE.PARTIAL,
    input: Object.freeze({ ...input }),
    result,
    notice: "조회 결과는 저장하지 않습니다(새로고침하면 사라집니다).",
    disclaimer: "전통 문헌의 규칙을 정리한 참고용입니다. 단정적 예측이나 의사결정 근거로 쓰지 않습니다.",
    persisted: false
  });
}

/**
 * 소유자 사주 뷰.
 * profile: { birthDate, birthTime, gender, calendar, leap, timezoneMinutes, longitudeCorrectionMinutes, ziHourRule }
 */
export function buildSajuView(profile = {}, context = {}) {
  const guard = guardPrivate(PRIVATE_DOMAIN.BIRTH, { viewer: context.viewer, channel: context.channel });
  if (!guard.ok) {
    return Object.freeze({
      schemaVersion: SCHEMA_VERSION,
      task: TASK_ID,
      state: METRIC_STATE.NOT_CONNECTED,
      label: "소유자 전용",
      ownerOnly: true,
      dataIntegration: LINK.NOT_CONNECTED,
      chart: null,
      today: null,
      calendar: null,
      privacy: Object.freeze({ domain: PRIVATE_DOMAIN.BIRTH, guard: guard.code })
    });
  }
  if (!isObject(profile) || !profile.birthDate) {
    return Object.freeze({
      schemaVersion: SCHEMA_VERSION,
      task: TASK_ID,
      state: METRIC_STATE.EMPTY,
      ownerOnly: false,
      dataIntegration: LINK.NOT_CONNECTED,
      chart: null,
      errors: Object.freeze([{ code: SAJU_ERROR.PROFILE_INVALID, path: "profile.birthDate" }])
    });
  }

  let resolved = { ...profile };
  if (profile.calendar === "lunar") {
    const converted = lunarToSolar({
      year: Number(String(profile.birthDate).slice(0, 4)),
      month: Number(String(profile.birthDate).slice(5, 7)),
      day: Number(String(profile.birthDate).slice(8, 10)),
      leap: profile.leap === true
    });
    if (!converted.ok) {
      return Object.freeze({
        schemaVersion: SCHEMA_VERSION,
        task: TASK_ID,
        state: METRIC_STATE.PARTIAL,
        dataIntegration: LINK.MANUAL,
        chart: null,
        errors: Object.freeze([{ code: converted.code, path: "profile.birthDate" }])
      });
    }
    resolved = { ...profile, birthDate: converted.solar };
  }
  if (!resolved.gender) resolved.gender = null;

  const built = buildChart(resolved);
  if (!built.ok || !built.chart) {
    return Object.freeze({
      schemaVersion: SCHEMA_VERSION,
      task: TASK_ID,
      state: METRIC_STATE.PARTIAL,
      dataIntegration: LINK.MANUAL,
      chart: null,
      errors: Object.freeze(built.errors ?? [])
    });
  }
  const chart = built.chart;
  const todayKey = context.today ?? kstDateKey(context.now ?? Date.now());
  const today = dailyFortune(chart, todayKey);
  const briefingGate = ownerBriefingGate({ viewer: context.viewer, channel: context.channel });
  const monthKey = context.month ?? todayKey.slice(0, 7);
  const [yearNumber, monthNumber] = monthKey.split("-").map(Number);
  const calendar = dailyCalendar(chart, { year: yearNumber, month: monthNumber });
  const detail = detailFortune(chart, todayKey);
  const seun = seunList(Number(todayKey.slice(0, 4)), 5)
    .map(item => Object.freeze({ ...item, tenGod: tenGod(chart.dayMaster.stem, item.stem) }));
  const wolun = wolunOfYear(Number(todayKey.slice(0, 4)))
    .map(item => Object.freeze({ ...item, tenGod: redactedTenGod(chart.dayMaster.stem, item.stem) }));
  const storage = checkStoragePath(profile.storagePath ?? `/private/saju/${context.ownerId ?? "owner"}`, PRIVATE_DOMAIN.BIRTH);

  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    state: METRIC_STATE.OK,
    ownerOnly: false,
    dataIntegration: LINK.MANUAL,
    chart,
    profileInput: Object.freeze({ ...profile }),
    today: Object.freeze({ ...today, categories: detail.categories, detailDisclaimer: detail.disclaimer }),
    todayInOwnerBriefing: briefingGate.ok,
    briefing: briefingGate.ok
      ? Object.freeze({ date: todayKey, label: today.label, tone: today.tone, score: today.score, tenGod: today.tenGod })
      : Object.freeze({ blocked: true, reason: "오늘의 운세는 소유자 전용 브리핑에서만 표시됩니다." }),
    calendar,
    seun,
    wolun,
    interpretation: interpretRules(chart),
    aiInterpretation: aiInterpretationRequest(chart),
    privacy: Object.freeze({
      domain: PRIVATE_DOMAIN.BIRTH,
      guard: guard.code,
      storagePath: storage.ok ? storage.path : null,
      storageCheck: storage.code,
      persisted: false
    }),
    errors: built.errors,
    warnings: built.warnings
  });
}

/**
 * 타인 만세력 조회 — 한 번 계산하고 저장하지 않습니다.
 * 양력·음력·윤달·출생 시각·지역을 받습니다.
 */
export function lookupOtherPerson(input = {}, context = {}) {
  const errors = [];
  let birthDate = input.date ?? input.birthDate ?? null;
  let calendar = input.calendar === "lunar" ? "lunar" : "solar";
  let convertedFrom = null;

  if (calendar === "lunar") {
    const converted = lunarToSolar({
      year: Number(String(birthDate).slice(0, 4)),
      month: Number(String(birthDate).slice(5, 7)),
      day: Number(String(birthDate).slice(8, 10)),
      leap: input.leap === true
    });
    if (!converted.ok) {
      return ephemeral({ ok: false, code: converted.code, errors: [{ code: converted.code, path: "date" }] });
    }
    convertedFrom = Object.freeze({ lunar: birthDate, leap: input.leap === true });
    birthDate = converted.solar;
  }
  if (!parseDateKey(birthDate)) {
    return ephemeral({ ok: false, code: SAJU_ERROR.CALENDAR_INVALID, errors: [{ code: SAJU_ERROR.CALENDAR_INVALID, path: "date" }] });
  }

  const built = buildChart({
    birthDate,
    birthTime: input.time ?? null,
    gender: input.gender ?? null,
    calendar,
    leap: input.leap === true,
    timezoneMinutes: input.timezoneMinutes,
    longitudeCorrectionMinutes: input.longitudeCorrectionMinutes,
    ziHourRule: input.ziHourRule,
    region: input.region ?? null
  });
  errors.push(...(built.errors ?? []));
  if (!built.ok || !built.chart) {
    return ephemeral({ ok: false, code: SAJU_ERROR.PROFILE_INVALID, errors });
  }

  const todayKey = context.today ?? kstDateKey(context.now ?? Date.now());
  const today = dailyFortune(built.chart, todayKey);
  return ephemeral({
    ok: true,
    chart: built.chart,
    convertedFrom,
    today: Object.freeze({ date: today.date, day: today.day?.hanja ?? null, tenGod: today.tenGod, label: today.label, tone: today.tone }),
    interpretation: interpretRules(built.chart),
    aiInterpretation: aiInterpretationRequest(built.chart),
    region: input.region ?? null,
    errors: Object.freeze(errors)
  });
}

/** 공개 투영 — 출생 정보·간지·점수 전부 숨김. */
export function buildSajuPublicView() {
  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    ownerOnly: true,
    state: METRIC_STATE.NOT_CONNECTED,
    label: "소유자 전용",
    valuesExposed: false
  });
}

export { yearPillar, monthPillar, solarToLunar, lunarToSolar };
