/**
 * Pickle AI Village — VILLAGE-V1.2-P1 | 모듈 묶음·마운트 지도
 * Version: 0.1.0
 *
 * P1 확장 화면은 **기존 10개 건물 패널과 하단 메뉴 4개 안쪽**에만 붙습니다.
 * 새 건물·새 대시보드를 만들지 않기 위해, 어디에 무엇이 붙는지를 여기서 고정합니다.
 *
 *   본사 오피스(hq)        사업 기회 · 의사결정 기록 · AI CEO 자문
 *   수익관리센터(revenue)   경제적 자유 시뮬레이터 (꼬미 K3)
 *   러닝센터(learning)      주제 검색 · 영상 목록/요약 · 세컨드 브레인 (꼬미 K1)
 *   자동화 스튜디오(automation) 콘텐츠 트렌드 레이더 (꼬미 K2)
 *   Life House(lifehouse)   시간 가계부 · 인생 비전보드 · 사주/만세력 · 건강 루틴
 *   하단 CEO 브리핑          자문 요약 + 오늘의 운세(소유자 전용)
 *   하단 AI 직원 관리        학습 → 업무지시 초안 연결
 *   하단 SNS 현황            트렌드 → 발행 후보
 *   하단 Life Planner        시간 가계부 · 비전보드 · 사주 · 루틴
 */

import { P1_VERSION, P1_TASK_ID, LINK, isFiniteNumber } from "./constants.mjs";
import { buildOfficeCeoView } from "./office-ceo.mjs";
import { buildFreedomView } from "./revenue-freedom.mjs";
import { buildLearningCenterView } from "./learning-center.mjs";
import { buildTrendView } from "./trend-radar.mjs";
import { buildTimeView } from "./time-ledger.mjs";
import { buildVisionView } from "./vision-board.mjs";
import { buildRoutineView } from "./life-routines.mjs";
import { buildSajuView, buildOtherLookupView } from "./saju/fortune.mjs";
import { buildLifePlannerView } from "../data/mandalart.mjs";

export const P1_MODULES = Object.freeze([
  Object.freeze({ id: "office-ceo", label: "본사 오피스 · CEO 집무실", builder: buildOfficeCeoView, source: "P1" }),
  Object.freeze({ id: "freedom", label: "수익관리센터 · 경제적 자유", builder: buildFreedomView, source: "VILLAGE-V1.2-K" }),
  Object.freeze({ id: "learning", label: "교육센터 · 학습", builder: buildLearningCenterView, source: "VILLAGE-V1.2-K" }),
  Object.freeze({ id: "trend", label: "자동화 스튜디오 · 트렌드", builder: buildTrendView, source: "VILLAGE-V1.2-K" }),
  Object.freeze({ id: "time", label: "Life House · 시간 가계부", builder: buildTimeView, source: "P1" }),
  Object.freeze({ id: "vision", label: "Life House · 비전보드", builder: buildVisionView, source: "P1" }),
  Object.freeze({ id: "saju", label: "Life House · 사주·운세", builder: buildSajuView, source: "P1", ownerOnly: true }),
  Object.freeze({ id: "routines", label: "Life House · 건강 루틴", builder: buildRoutineView, source: "P1", ownerOnly: true })
]);

const MODULE_BY_ID = new Map(P1_MODULES.map(module => [module.id, module]));

/** 마운트 지도 — 화면 하나에 붙는 섹션 목록. */
export const MOUNT_POINTS = Object.freeze({
  buildings: Object.freeze({
    hq: Object.freeze([
      Object.freeze({ id: "opportunities", module: "office-ceo", title: "사업 기회", view: "opportunities", render: "opportunities" }),
      Object.freeze({ id: "decisions", module: "office-ceo", title: "의사결정 기록", view: "decisions", render: "decisions" }),
      Object.freeze({ id: "advisory", module: "office-ceo", title: "AI CEO 자문", view: "advisory", render: "advisory" })
    ]),
    meeting: Object.freeze([]),
    poniq: Object.freeze([]),
    automation: Object.freeze([
      Object.freeze({ id: "trends", module: "trend", title: "콘텐츠 트렌드", view: "items", render: "trend-items" }),
      Object.freeze({ id: "publish", module: "trend", title: "발행 후보", view: "candidates", render: "trend-publish" })
    ]),
    revenue: Object.freeze([
      Object.freeze({ id: "freedom", module: "freedom", title: "경제적 자유", view: "metrics", render: "freedom" })
    ]),
    learning: Object.freeze([
      Object.freeze({ id: "benefits", module: "learning", title: "국비 혜택", view: "education", render: "learning-benefits" }),
      Object.freeze({ id: "courses", module: "learning", title: "무료·국비 강의", view: "education", render: "learning-courses" }),
      Object.freeze({ id: "search", module: "learning", title: "주제 검색", view: "search", render: "learning-search" }),
      Object.freeze({ id: "videos", module: "learning", title: "영상 · 요약", view: "videos", render: "learning-videos" }),
      Object.freeze({ id: "archive", module: "learning", title: "세컨드 브레인", view: "archive", render: "learning-archive" })
    ]),
    investment: Object.freeze([]),
    cafe: Object.freeze([]),
    residence: Object.freeze([]),
    lifehouse: Object.freeze([
      Object.freeze({ id: "time", module: "time", title: "시간", view: "weekly", render: "time-weekly" }),
      Object.freeze({ id: "vision", module: "vision", title: "비전", view: "grid", render: "vision-grid" }),
      Object.freeze({ id: "saju", module: "saju", title: "사주", view: "today", render: "saju-today", ownerOnly: true }),
      Object.freeze({ id: "other", module: "saju", title: "타인", view: "other", render: "saju-other", ownerOnly: true }),
      Object.freeze({ id: "routines", module: "routines", title: "건강", view: "today", render: "routines-today", ownerOnly: true })
    ])
  }),
  dock: Object.freeze({
    brief: Object.freeze([
      Object.freeze({ id: "advisory", module: "office-ceo", title: "전략 자문", view: "advisory", render: "advisory" }),
      Object.freeze({ id: "fortune", module: "saju", title: "오늘의 운세", view: "briefing", render: "saju-fortune", ownerOnly: true })
    ]),
    staff: Object.freeze([
      Object.freeze({ id: "directives", module: "learning", title: "학습 → 업무지시", view: "directiveQueue", render: "learning-directives" })
    ]),
    sns: Object.freeze([
      Object.freeze({ id: "publish", module: "trend", title: "발행 후보", view: "candidates", render: "trend-publish" })
    ]),
    life: Object.freeze([
      Object.freeze({ id: "time", module: "time", title: "시간", view: "weekly", render: "time-weekly" }),
      Object.freeze({ id: "vision", module: "vision", title: "비전", view: "grid", render: "vision-grid" }),
      Object.freeze({ id: "saju", module: "saju", title: "사주", view: "today", render: "saju-today", ownerOnly: true }),
      Object.freeze({ id: "other", module: "saju", title: "타인", view: "other", render: "saju-other", ownerOnly: true }),
      Object.freeze({ id: "routines", module: "routines", title: "건강", view: "today", render: "routines-today", ownerOnly: true })
    ])
  })
});

export function moduleById(id) {
  return MODULE_BY_ID.get(id) ?? null;
}

/** 화면(surface) 하나의 섹션 목록. 모르는 화면은 빈 배열. */
export function sectionsFor(kind, id) {
  const table = kind === "dock" ? MOUNT_POINTS.dock : MOUNT_POINTS.buildings;
  return table[id] ?? [];
}

/** 마운트 지도 전체 — 테스트·문서용. */
export function listMountPoints() {
  const out = [];
  for (const [id, sections] of Object.entries(MOUNT_POINTS.buildings)) {
    out.push(Object.freeze({ kind: "building", id, sections }));
  }
  for (const [id, sections] of Object.entries(MOUNT_POINTS.dock)) {
    out.push(Object.freeze({ kind: "dock", id, sections }));
  }
  return Object.freeze(out);
}

/**
 * P1 전체 뷰.
 * context 는 각 모듈이 쓰는 입력을 한 번에 담습니다(모르는 키는 각 모듈이 무시).
 *
 * 순서가 중요합니다: 자유 시뮬레이터를 먼저 만들고, 그 결과를 CEO 자문에 넘겨
 * 같은 계산을 두 번 하지 않습니다.
 */
export function buildP1View(dataset = {}, context = {}) {
  const errors = [];
  const views = {};
  const now = isFiniteNumber(context.now) ? context.now : Date.now();
  const run = (id, fn) => {
    try {
      views[id] = fn();
    } catch (error) {
      views[id] = Object.freeze({
        schemaVersion: P1_VERSION,
        task: id,
        dataIntegration: LINK.NOT_CONNECTED,
        error: String(error?.message ?? error)
      });
      errors.push({ module: id, message: String(error?.message ?? error) });
    }
  };

  run("freedom", () => buildFreedomView(dataset, context));
  const goalSummary = context.goals ?? (Array.isArray(dataset?.goals) && dataset.goals.length > 0
    ? (() => {
      const planner = buildLifePlannerView(dataset, { now });
      return Object.freeze({
        score: planner.overall?.score ?? null,
        coverage: planner.overall?.coverage ?? null,
        dataIntegration: planner.dataIntegration ?? null
      });
    })()
    : null);

  run("office-ceo", () => buildOfficeCeoView(dataset, {
    ...context,
    now,
    revenue: context.revenue ?? views.freedom,
    goals: goalSummary,
    revenueCurrent: context.revenueCurrent ?? null,
    revenuePrevious: context.revenuePrevious ?? null
  }));
  run("learning", () => buildLearningCenterView(dataset, context));
  run("trend", () => buildTrendView({
    ...context,
    datasetTrends: context.trends ?? dataset.trends ?? []
  }));
  const owner = context.owner === true || context.scope === "owner" || context.viewer === "owner";
  const ownerContext = {
    ...context,
    scope: owner ? "owner" : context.scope,
    viewer: owner ? "owner" : context.viewer,
    channel: owner ? "owner_private_panel" : context.channel
  };
  const profile = context.profile ?? dataset.profile ?? (dataset.birthDate ? dataset : {});

  run("time", () => buildTimeView(dataset, ownerContext));
  run("vision", () => buildVisionView(dataset, { ...context, images: context.images ?? {} }));
  run("saju", () => buildSajuView(profile, ownerContext));
  if (owner) {
    run("sajuBriefing", () => buildSajuView(profile, { ...ownerContext, channel: "owner_briefing" }));
  }
  run("sajuOther", () => buildOtherLookupView(context.otherLookup ?? null, ownerContext));
  run("routines", () => buildRoutineView(dataset, ownerContext));

  return Object.freeze({
    schemaVersion: P1_VERSION,
    task: P1_TASK_ID,
    generatedAt: new Date(now).toISOString(),
    views: Object.freeze(views),
    ui: Object.freeze({ ...(context.ui ?? {}) }),
    errors: Object.freeze(errors),
    mountPoints: listMountPoints()
  });
}

/** CEO 브리핑 상단에 붙는 짧은 요약(3줄 이내). */
export function buildP1Summary(view, options = {}) {
  const office = view.views["office-ceo"];
  const freedom = view.views.freedom;
  const learning = view.views.learning;
  const trend = view.views.trend;
  const saju = view.views.saju;
  const summary = [
    office?.advisory
      ? Object.freeze({
        kind: "advisory",
        risk: office.advisory.summary.risk,
        warn: office.advisory.summary.warn,
        top: office.advisory.signals[0]?.title ?? null
      })
      : null,
    freedom?.rates?.targetAchievement !== undefined
      ? Object.freeze({
        kind: "freedom",
        targetAchievement: freedom.rates.targetAchievement,
        freedomIndex: freedom.freedomIndex?.value ?? null,
        state: freedom.dataIntegration
      })
      : null,
    learning
      ? Object.freeze({
        kind: "learning",
        applied: learning.totals?.applied ?? null,
        videos: learning.totals?.videos ?? null
      })
      : null,
    trend
      ? Object.freeze({ kind: "trend", count: trend.totals?.count ?? null, candidates: trend.candidates?.length ?? 0 })
      : null,
    saju?.briefing && !saju.briefing.blocked
      ? Object.freeze({ kind: "fortune", label: saju.briefing.label, tone: saju.briefing.tone })
      : null
  ].filter(Boolean);
  return Object.freeze({
    schemaVersion: P1_VERSION,
    items: Object.freeze(summary.slice(0, 3)),
    ownerBriefing: options.channel === "owner_briefing",
    total: summary.length
  });
}
