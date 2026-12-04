/**
 * Pickle AI Village — VILLAGE-V1.2-P1 | 패널 HTML 렌더러
 *
 * 문자열만 만드는 순수 함수입니다(DOM 없음). 밖에서 들어온 값은 모두 escape 합니다.
 * 상호작용은 `data-p1-action` 속성으로만 표시하고, 실제 처리는 어댑터(`mount.mjs`)가 합니다.
 */

import { escapeHtml as esc, formatMoney } from "../../integration/functional-upgrade/panel/panel-render.mjs";
import {
  LINK,
  LINK_LABEL,
  METRIC_STATE,
  NOT_CONNECTED_TEXT,
  VIDEO_STATUS_LABEL,
  TIME_CATEGORY,
  TIME_CATEGORY_LABEL
} from "./constants.mjs";
import { REGIONS, profileToForm } from "./interactive.mjs";

/** 오행 한글 — 화면 표기용(계산은 calendar.mjs). */
const ELEMENT_LABEL_FALLBACK = Object.freeze({ wood: "목", fire: "화", earth: "토", metal: "금", water: "수" });

const won = value => formatMoney(value, "krw");
const num = value => (Number.isFinite(value) ? new Intl.NumberFormat("ko-KR").format(value) : "—");
const pct = value => (Number.isFinite(value) ? `${value}%` : "—");

function stateBadge(state) {
  const text = state === METRIC_STATE.OK ? null : (LINK_LABEL[state] ?? NOT_CONNECTED_TEXT);
  if (!text) return "";
  return `<span class="p1-badge" data-state="${esc(String(state ?? "").toLowerCase())}">${esc(text)}</span>`;
}

function valueOrState(value, formatter, state) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return `<span class="p1-missing">${esc(LINK_LABEL[state] ?? NOT_CONNECTED_TEXT)}</span>`;
  }
  return `<b>${esc(formatter(value))}</b>`;
}

function section(title, body, options = {}) {
  const badgeText = options.state ? LINK_LABEL[options.state] : null;
  const badge = badgeText ? `<span class="p1-sec-state">${esc(badgeText)}</span>` : "";
  const note = options.note ? `<p class="p1-note">${esc(options.note)}</p>` : "";
  return `<section class="p1-card" data-p1-card="${esc(options.id ?? "")}">
    <header><b>${esc(title)}</b>${badge}</header>
    ${body}${note}
  </section>`;
}

function empty(text) {
  return `<p class="p1-empty">${esc(text)}</p>`;
}

function pill(text, tone = null) {
  return `<span class="p1-pill${tone ? ` is-${esc(tone)}` : ""}">${esc(text)}</span>`;
}

/* ------------------------------------------------------------------ *
 * 본사 오피스 · CEO 집무실
 * ------------------------------------------------------------------ */

export function renderOpportunities(view) {
  if (!view || view.dataIntegration === LINK.NOT_CONNECTED) {
    return section("사업 기회", empty("기회 데이터가 연결되지 않았습니다."), { state: LINK.NOT_CONNECTED, id: "opportunities" });
  }
  const ranked = view.opportunities?.ranked ?? [];
  const rows = ranked.slice(0, 8).map(item => `
    <tr>
      <td>${item.rank}</td>
      <td><b>${esc(item.title)}</b><div class="p1-sub">${esc(item.kindLabel ?? "")}${item.due ? ` · 마감 ${esc(item.due)}${item.overdue ? " (지남)" : ""}` : ""}</div></td>
      <td>${valueOrState(item.expectedRevenue, won)}</td>
      <td>${valueOrState(item.netProfit, won)}</td>
      <td>${valueOrState(item.estimatedHours, v => `${num(v)}시간`)}</td>
      <td>${valueOrState(item.hourlyYield, won)}</td>
      <td><b>${num(item.score)}</b></td>
    </tr>`).join("");
  return section("사업 기회 비교", `
    <table class="p1-table">
      <thead><tr><th>#</th><th>기회</th><th>예상 수익</th><th>순이익</th><th>투입</th><th>시간당</th><th>점수</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <p class="p1-source">비교용 점수 · ${esc(view.scoreBasis.note)}</p>`, {
    id: "opportunities",
    state: view.dataIntegration,
    note: view.opportunities?.warnings?.[0]?.detail ?? null
  });
}

export function renderDecisions(view) {
  if (!view || view.dataIntegration === LINK.NOT_CONNECTED) {
    return section("의사결정 기록", empty("결정 기록이 연결되지 않았습니다."), { state: LINK.NOT_CONNECTED, id: "decisions" });
  }
  const list = view.decisions.items.slice(0, 6).map(item => `
    <li class="p1-row">
      <div><b>${esc(item.title)}</b> <span class="p1-sub">${esc(item.decidedAt ?? "")} · ${esc(item.outcome)}</span></div>
      ${item.reason ? `<p class="p1-sub">이유: ${esc(item.reason)}</p>` : ""}
      ${item.expectedResult ? `<p class="p1-sub">예상: ${esc(item.expectedResult)}</p>` : ""}
      ${item.actualResult ? `<p class="p1-sub">실제: ${esc(item.actualResult)}</p>` : ""}
      <div class="p1-chips">${Object.entries(item.reviews).map(([horizon, review]) => pill(
    `${horizon}일 회고${review.due ? " · 필요" : review.note ? " · 기록됨" : " · 예정"}`,
    review.due ? "warn" : review.note ? "ok" : null
  )).join("")}</div>
    </li>`).join("");
  return section("의사결정 기록장", `
    <div class="p1-kpi-row">
      <div><span>결정</span><b>${num(view.decisions.scores.total)}</b></div>
      <div><span>적중률</span><b>${pct(view.decisions.scores.successRate)}</b></div>
      <div><span>회고 대기</span><b>${num(view.decisions.dueReviews.length)}</b></div>
    </div>
    <ul class="p1-rows">${list || `<li class="p1-empty">기록 없음</li>`}</ul>`, { id: "decisions", state: view.dataIntegration });
}

export function renderAdvisory(view) {
  if (!view) return "";
  const signals = view.advisory.signals.slice(0, 6).map(item => `
    <li class="p1-signal is-${esc(item.severity)}">
      <span class="p1-pill is-${esc(item.severity)}">${esc(item.severity === "risk" ? "위험" : item.severity === "warn" ? "주의" : "참고")}</span>
      <b>${esc(item.title)}</b>
      <p class="p1-sub">${esc(item.detail)}</p>
    </li>`).join("");
  return section("AI CEO 전략 자문", `
    <ul class="p1-signals">${signals || `<li class="p1-empty">지금은 새 신호가 없습니다.</li>`}</ul>
    <p class="p1-source">AI 해석 ${esc(LINK_LABEL[view.advisory.aiAdvisor.status])} — ${esc(view.advisory.aiAdvisor.reason)}</p>`, {
    id: "advisory",
    state: view.dataIntegration,
    note: "수익·일정·목표·병목·기회를 규칙으로 종합했습니다."
  });
}

/* ------------------------------------------------------------------ *
 * 수익관리센터 · 경제적 자유
 * ------------------------------------------------------------------ */

export function renderFreedom(view) {
  if (!view) return "";
  const m = view.metrics;
  const tile = (label, value, formatter, state) => `
    <div class="p1-tile">
      <span>${esc(label)}</span>
      ${valueOrState(value, formatter, state)}
    </div>`;
  const projection = view.projection;
  const bars = projection.ok
    ? projection.timeline.map(point => `<li><span>${point.month}개월</span><i style="height:${Math.max(4, Math.min(100, (point.value / (view.targets.monthlyNetProfit || 1)) * 100))}%"></i><b>${won(point.value)}</b></li>`).join("")
    : "";
  return section("경제적 자유 시뮬레이터", `
    <div class="p1-tiles">
      ${tile("월 순이익", m.monthlyNetProfit.value, won, m.monthlyNetProfit.state)}
      ${tile("월급 대체율", m.salaryReplacement.value, pct, m.salaryReplacement.state)}
      ${tile("생활비 충당률", m.livingCoverage.value, pct, m.livingCoverage.state)}
      ${tile("반복 수익 비중", m.recurringShare.value, pct, m.recurringShare.state)}
      ${tile("2031 목표 달성률", m.targetAchievement.value, pct, m.targetAchievement.state)}
      ${tile("시간당 수익", m.hourlyProfit.value, won, m.hourlyProfit.state)}
      ${tile("주 20시간 진행", m.weeklyCoreHours.value, v => `${v}시간`, m.weeklyCoreHours.state)}
    </div>
    <div class="p1-index"><span>자유 지수</span><b>${pct(view.freedomIndex.value)}</b>${stateBadge(view.freedomIndex.state)}</div>
    ${projection.ok
    ? `<ol class="p1-bars">${bars}</ol><p class="p1-source">가정: 월 성장 ${esc(String(projection.assumptions.monthlyGrowthPct))}% · ${esc(projection.assumptions.note)}${projection.reachedMonth !== null ? ` · ${projection.reachedMonth}개월 뒤 목표 도달` : ""}</p>`
    : `<p class="p1-empty">${esc(projection.reason ?? "시뮬레이션 미연동")}</p>`}`, {
    id: "freedom",
    state: view.dataIntegration,
    note: `기준: ${view.basis.note} · 실제값/가정값 구분: ${view.dataBasis}`
  });
}

/* ------------------------------------------------------------------ *
 * 교육센터
 * ------------------------------------------------------------------ */

export function renderLearningSearch(view) {
  if (!view) return "";
  const s = view.search;
  const periods = [7, 30, 90, 365]
    .map(day => `<option value="${day}"${day === s.periodDays ? " selected" : ""}>최근 ${day}일</option>`)
    .join("");
  return section("학습 주제 검색 · 업무지시", `
    <div class="p1-form">
      <label>주제<input type="text" data-p1-field="topic" value="${esc(s.topic ?? "")}" placeholder="예: 유튜브 자동화 편집"></label>
      <label>검색 기간<select data-p1-field="periodDays">${periods}</select></label>
      <label>수집 편수<input type="number" data-p1-field="videoCount" min="1" max="20" value="${esc(String(s.videoCount))}"></label>
      <button type="button" data-p1-action="search">검색 계획 만들기</button>
    </div>
    <p class="p1-source">검색 실행 ${esc(LINK_LABEL[s.execution.status])} · ${esc(s.execution.note)}</p>
    ${s.dateRange?.from ? `<p class="p1-sub">기간 ${esc(s.dateRange.from)} ~ ${esc(s.dateRange.to)}</p>` : ""}`, {
    id: "search",
    state: s.ok ? view.dataIntegration : METRIC_STATE.PARTIAL,
    note: s.errors?.[0]?.code ? `${s.errors[0].code}` : null
  });
}

export function renderLearningVideos(view) {
  if (!view) return "";
  if (view.dataIntegration === LINK.NOT_CONNECTED) {
    return section("영상 · 요약", empty("영상 목록이 아직 없습니다. 주제 검색 계획을 먼저 만들거나 URL 을 붙여넣어 주세요."), {
      id: "videos",
      state: LINK.NOT_CONNECTED
    });
  }
  const items = view.videos.slice(0, 8).map(video => {
    const metrics = video.metrics ?? {};
    return `
    <li class="p1-video">
      <div class="p1-video-head">
        <b>${esc(video.title ?? video.videoId)}</b>
        ${pill(VIDEO_STATUS_LABEL[video.status] ?? video.status, video.status === "applied" ? "ok" : video.status === "unwatched" ? null : "warn")}
      </div>
      <div class="p1-sub">${esc(video.channelName ?? "")} · 조회 ${metrics.viewsPerDay !== null && metrics.viewsPerDay !== undefined ? `일 ${num(metrics.viewsPerDay)}` : "미확인"} · 참여율 ${metrics.engagementRate !== null && metrics.engagementRate !== undefined ? pct(metrics.engagementRate) : "미확인"} · ${esc(video.publishedAt ?? "게시일 미확인")}</div>
      ${video.recommendReason ? `<p class="p1-sub">추천 이유: ${esc(video.recommendReason)}</p>` : ""}
      ${video.summary3Lines ? `<ol class="p1-summary">${video.summary3Lines.map(line => `<li>${esc(line)}</li>`).join("")}</ol>` : `<p class="p1-sub">요약 없음 — 자막 확인 전에는 만들지 않습니다.</p>`}
      ${video.timestamps?.length ? `<div class="p1-chips">${video.timestamps.map(ts => pill(`${ts.at ?? ""} ${ts.label ?? ""}`)).join("")}</div>` : ""}
      ${video.actionIdeas?.length ? `<p class="p1-sub">실무 적용: ${esc(video.actionIdeas.join(" · "))}</p>` : ""}
      <a class="p1-link" href="${esc(video.url)}" target="_blank" rel="noopener">원본 열기</a>
    </li>`;
  }).join("");
  return section("영상 목록 · AI 요약", `<ul class="p1-videos">${items}</ul>`, {
    id: "videos",
    state: view.dataIntegration,
    note: "AI 요약 완료와 내 학습 완료는 따로 셉니다."
  });
}

export function renderLearningArchive(view) {
  if (!view) return "";
  const archive = view.archive;
  const kinds = Object.entries(archive.summary.byKind)
    .filter(([, count]) => count > 0)
    .map(([kind, count]) => pill(`${kind} ${count}`))
    .join("");
  const recent = archive.items.slice(0, 8).map(item => `
    <li class="p1-row">
      <b>${esc(item.title)}</b>
      <span class="p1-sub">${esc(item.kindLabel)} · ${esc(item.createdAt ?? "날짜 없음")}</span>
      ${item.url ? `<a class="p1-link" href="${esc(item.url)}" target="_blank" rel="noopener">열기</a>` : ""}
    </li>`).join("");
  return section("세컨드 브레인", `
    <div class="p1-chips">${kinds || pill("비어 있음")}</div>
    <ul class="p1-rows">${recent || `<li class="p1-empty">아카이브가 비어 있습니다.</li>`}</ul>
    <input type="search" data-p1-field="archiveQuery" placeholder="영상·책·뉴스·링크·아이디어 검색">`, {
    id: "archive",
    state: archive.items.length > 0 ? view.dataIntegration : LINK.NOT_CONNECTED,
    note: `${archive.summary.total}건 · 같은 링크는 한 번만 저장합니다.`
  });
}

export function renderLearningBenefits(view) {
  if (!view) return "";
  const education = view.education;
  if (!education || education.integration === LINK.NOT_CONNECTED) {
    return section("국비 교육혜택", empty("교육혜택 자료가 아직 연결되지 않았습니다."), {
      id: "benefits",
      state: LINK.NOT_CONNECTED
    });
  }
  const cards = education.programs.map(program => `
    <li class="p1-row" data-p1-program="${esc(program.id)}">
      <div class="p1-video-head"><b>${esc(program.name)}</b>${pill(program.provider ?? "공식", "ok")}</div>
      ${program.summary ? `<p class="p1-sub">${esc(program.summary)}</p>` : ""}
      ${program.support.length ? `<ul class="p1-summary">${program.support.map(line => `<li>${esc(line)}</li>`).join("")}</ul>` : ""}
      ${program.eligibility ? `<p class="p1-sub">대상: ${esc(program.eligibility)}</p>` : ""}
      ${program.steps.length ? `<ol class="p1-summary">${program.steps.map(step => `<li>${esc(step)}</li>`).join("")}</ol>` : ""}
      ${program.note ? `<p class="p1-sub">주의: ${esc(program.note)}</p>` : ""}
      <a class="p1-link" href="${esc(program.url)}" target="_blank" rel="noopener">${esc(program.urlLabel)}</a>
    </li>`).join("");
  return section("국비 교육혜택 · 구직자", `
    <div class="p1-chips">${pill(`제도 ${education.totals.programs}개`, "ok")}${pill(`확인 ${education.verifiedAt}`)}${pill("내일배움카드·국민취업지원제도")}</div>
    <ul class="p1-rows">${cards || `<li class="p1-empty">제도 자료가 비어 있습니다.</li>`}</ul>`, {
    id: "benefits",
    state: education.integration,
    note: "공식 사이트에서 확인한 일반 안내입니다. 개인 자격·금액은 신청 단계의 심사 결과를 따릅니다."
  });
}

export function renderLearningCourses(view) {
  if (!view) return "";
  const education = view.education;
  if (!education || education.integration === LINK.NOT_CONNECTED) {
    return section("무료 · 국비 강의", empty("강의 목록이 아직 연결되지 않았습니다."), {
      id: "courses",
      state: LINK.NOT_CONNECTED
    });
  }
  const courses = education.visibleCourses ?? education.courses;
  const order = ["데이터·AI", "마케팅", "이커머스·창업", "뷰티", "코딩·웹"];
  const categories = [...new Set(courses.map(course => course.category))]
    .sort((a, b) => {
      const ai = order.indexOf(a);
      const bi = order.indexOf(b);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    });
  const groups = categories.map(category => {
    const items = courses.filter(course => course.category === category).map(course => `
      <li class="p1-row" data-p1-course="${esc(course.id)}">
        <div class="p1-video-head"><b>${esc(course.title)}</b>${pill(course.costLabel, course.cost === "무료" ? "ok" : "warn")}</div>
        <div class="p1-sub">${esc(course.platformLabel)} · ${esc(course.org ?? "기관 미확인")} · ${esc(course.formatLabel)}${course.region ? ` (${esc(course.region)})` : ""}</div>
        ${course.costNote ? `<p class="p1-sub">${esc(course.costNote)}</p>` : ""}
        ${course.period ? `<p class="p1-sub">${esc(course.period)}${course.duration ? ` · ${esc(course.duration)}` : ""}</p>` : (course.duration ? `<p class="p1-sub">${esc(course.duration)}</p>` : "")}
        ${course.eligibility ? `<p class="p1-sub">${esc(course.eligibility)}</p>` : ""}
        <a class="p1-link" href="${esc(course.url)}" target="_blank" rel="noopener">과정 열기</a>
      </li>`).join("");
    return `<p class="p1-sub"><b>${esc(category)}</b> ${courses.filter(course => course.category === category).length}건</p>
      <ul class="p1-rows">${items}</ul>`;
  }).join("");
  const chips = `
    ${pill(`전체 ${courses.length}건`, "ok")}
    ${pill(`무료 ${courses.filter(course => course.cost === "무료").length}`)}
    ${pill(`국비 ${courses.filter(course => course.cost === "국비").length}`)}`;
  return section("무료 · 국비 강의", `
    <div class="p1-chips">${chips}</div>
    ${groups || empty("조건에 맞는 강의가 없습니다.")}`, {
    id: "courses",
    state: education.integration,
    note: `${education.verifiedAt} 공식 사이트 확인값 · 모집 상태·금액은 바뀔 수 있으니 과정 화면에서 다시 확인하세요.`
  });
}

export function renderDirectiveQueue(view) {
  if (!view) return "";
  const list = (view.directiveQueue ?? []).slice(0, 5).map(item => `
    <li class="p1-row">
      <b>${esc(item.staffId)}</b>
      <pre class="p1-draft">${esc(item.text)}</pre>
      <span class="p1-sub">${esc(item.dispatch.note)}</span>
      <button type="button" data-p1-action="directive" data-p1-payload="${esc(item.text)}">지시 창에 넣기</button>
    </li>`).join("");
  return section("학습 → 업무지시 초안", `<ul class="p1-rows">${list || `<li class="p1-empty">적용 완료 영상이 없습니다.</li>`}</ul>`, {
    id: "directives",
    state: view.dataIntegration
  });
}

/* ------------------------------------------------------------------ *
 * 자동화 스튜디오 · 트렌드
 * ------------------------------------------------------------------ */

export function renderTrendItems(view) {
  if (!view) return "";
  if (view.dataIntegration === LINK.NOT_CONNECTED) {
    return section("콘텐츠 트렌드", empty("트렌드 데이터가 연결되지 않았습니다."), { id: "trends", state: LINK.NOT_CONNECTED });
  }
  const rows = view.items.slice(0, 12).map(item => `
    <tr>
      <td>${esc(item.fieldLabel)}</td>
      <td><b>${esc(item.keyword ?? item.title)}</b><div class="p1-sub">${esc(item.source)} · ${esc(item.observedAt?.slice(0, 10) ?? "")}</div></td>
      <td>${item.searchVolume === null ? "미확인" : num(item.searchVolume)}</td>
      <td>${item.engagementRate === null ? "미확인" : pct(item.engagementRate)}</td>
      <td>${num(item.opportunityScore)}</td>
      <td>${item.accountId ? esc(item.accountId) : "계정 미정"}</td>
    </tr>`).join("");
  return section("콘텐츠 트렌드 레이더", `
    <table class="p1-table"><thead><tr><th>분야</th><th>키워드</th><th>검색량</th><th>참여율</th><th>점수</th><th>발행 계정</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="p1-source">확인되지 않은 수치 ${view.totals.unconfirmedMetrics}건 — 미확인으로 표시합니다.</p>`, {
    id: "trends",
    state: view.dataIntegration
  });
}

export function renderPublishCandidates(view) {
  if (!view) return "";
  const list = view.candidates.slice(0, 8).map(item => `
    <li class="p1-row">
      <b>${esc(item.titleDraft ?? item.keyword)}</b>
      <span class="p1-sub">${esc(item.fieldLabel)} · ${item.accountId ? esc(item.accountId) : "계정 미정"}</span>
      <div class="p1-chips">${item.reasons.map(reason => pill(reason)).join("")}</div>
      <span class="p1-sub">${esc(item.dispatch.note)}</span>
    </li>`).join("");
  return section("발행 후보", `<ul class="p1-rows">${list || `<li class="p1-empty">후보가 없습니다.</li>`}</ul>`, {
    id: "publish",
    state: view.dataIntegration
  });
}

/* ------------------------------------------------------------------ *
 * Life House
 * ------------------------------------------------------------------ */

function pillarsTable(chart) {
  const row = (label, key) => {
    const item = chart.pillars[key];
    return `<tr><th>${label}</th><td>${item ? esc(item.hanja) : "미상"}</td><td>${item ? esc(item.ko) : "—"}</td><td>${esc(chart.tenGods[key]?.stem ?? "—")}</td><td>${esc(chart.tenGods[key]?.branch ?? "—")}</td></tr>`;
  };
  return `<div class="p1-table-wrap"><table class="p1-table"><thead><tr><th></th><th>간지</th><th>한글</th><th>천간 십성</th><th>지지 십성</th></tr></thead>
    <tbody>${row("년주", "year")}${row("월주", "month")}${row("일주", "day")}${row("시주", "hour")}</tbody></table></div>`;
}

function elementsBars(chart) {
  const order = ["wood", "fire", "earth", "metal", "water"];
  return `<ul class="p1-bars-h">${order.map(key => `
    <li><span>${esc(ELEMENT_LABEL_FALLBACK[key])}</span><i style="width:${Math.min(100, (chart.elements.counts[key] / Math.max(1, chart.elements.total)) * 100)}%"></i><b>${chart.elements.counts[key]}</b></li>`).join("")}</ul>`;
}

/* ------------------------------------------------------------------ *
 * Life House — 시간 가계부 · 비전보드 · 사주 · 건강
 * ------------------------------------------------------------------ */

const PERIODS = Object.freeze([
  Object.freeze({ id: "day", label: "일별" }),
  Object.freeze({ id: "week", label: "주별" }),
  Object.freeze({ id: "month", label: "월별" })
]);

function timeText(minutes) {
  if (!Number.isFinite(minutes)) return "—";
  const hour = Math.floor(minutes / 60);
  const minute = Math.round(minutes % 60);
  return hour > 0 ? `${hour}시간 ${minute}분` : `${minute}분`;
}

function clockText(ms) {
  if (!Number.isFinite(ms)) return "—";
  const date = new Date(ms + 9 * 3600000);
  return `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")}`;
}

function periodButtons(current) {
  return `<div class="p1-seg" role="group" aria-label="기간">${PERIODS.map(item => `
    <button type="button" class="p1-seg-btn${item.id === current ? " is-on" : ""}" data-p1-action="time-period" data-p1-period="${item.id}" aria-pressed="${item.id === current}">${item.label}</button>`).join("")}</div>`;
}

function categoryBars(byCategory = {}, total = 0) {
  return `<ul class="p1-bars-h">${Object.entries(byCategory)
    .filter(([, hours]) => hours > 0)
    .sort(([, a], [, b]) => b - a)
    .map(([category, hours]) => `
      <li><span>${esc(TIME_CATEGORY_LABEL[category] ?? category)}</span><i style="width:${Math.min(100, (hours / Math.max(1, total)) * 100)}%"></i><b>${hours}시간</b></li>`).join("")}</ul>`;
}

function timeEntryForm(view) {
  const options = Object.entries(TIME_CATEGORY_LABEL).map(([value, label]) => `<option value="${esc(value)}">${esc(label)}</option>`).join("");
  return `<div class="p1-form" data-p1-form="time">
    <label class="p1-field"><span>날짜</span><input type="date" data-p1-field="entryDate" value="${esc(view.today ?? "")}"></label>
    <label class="p1-field"><span>분류</span><select data-p1-field="category">${options}</select></label>
    <label class="p1-field"><span>시작</span><input type="time" data-p1-field="startTime"></label>
    <label class="p1-field"><span>종료</span><input type="time" data-p1-field="endTime"></label>
    <label class="p1-field"><span>또는 분</span><input type="number" inputmode="numeric" min="1" step="1" data-p1-field="minutes" placeholder="예: 90"></label>
    <label class="p1-field wide"><span>업무명</span><input type="text" data-p1-field="label" placeholder="예: 원고 작성"></label>
    <label class="p1-field"><span>업무 ID · 만다라트</span><input type="text" data-p1-field="goalId" placeholder="예: G01"></label>
    <label class="p1-field"><span>수익(선택)</span><input type="number" inputmode="numeric" min="0" step="1000" data-p1-field="revenue" placeholder="원"></label>
    <button type="button" data-p1-action="time-add">기록 추가</button>
  </div>
  <p class="p1-note">시작·종료를 적으면 그 차이를, 아니면 분을 씁니다. 기록하지 않은 시간은 업무로 추정하지 않습니다.</p>`;
}

function timerBox(view) {
  const timer = view.timer;
  const categories = Object.entries(TIME_CATEGORY_LABEL).map(([value, label]) => `<option value="${esc(value)}"${timer?.category === value ? " selected" : ""}>${esc(label)}</option>`).join("");
  if (timer) {
    const elapsed = Math.max(0, Date.now() - timer.startedAt);
    return `<div class="p1-timer is-on">
      <div><b>타이머 진행 중</b> <span>${esc(TIME_CATEGORY_LABEL[timer.category] ?? timer.category)}${timer.label ? ` · ${esc(timer.label)}` : ""} · 시작 ${clockText(timer.startedAt)}</span></div>
      <div class="p1-timer-clock" data-p1-timer-clock data-start="${timer.startedAt}">${Math.floor(elapsed / 60000)}분</div>
      <button type="button" data-p1-action="time-timer-stop">정지하고 기록</button>
    </div>`;
  }
  return `<div class="p1-timer">
    <label class="p1-field"><span>분류</span><select data-p1-field="timerCategory">${categories}</select></label>
    <label class="p1-field"><span>업무명</span><input type="text" data-p1-field="timerLabel" placeholder="예: 견적 작성"></label>
    <label class="p1-field"><span>업무 ID</span><input type="text" data-p1-field="timerGoalId" placeholder="예: G01"></label>
    <button type="button" data-p1-action="time-timer-start">타이머 시작</button>
  </div>
  <p class="p1-note">타이머는 실제로 잰 시간만 분 단위로 기록합니다.</p>`;
}

export function renderTimeWeekly(view, ui = {}) {
  if (!view) return "";
  const pv = view.periodView ?? view.weekly;
  const period = view.period ?? "week";
  const hours = pv?.hours ?? { total: 0, coreWork: 0, sideWork: 0, work: 0, unrecorded: 0, byCategory: {} };
  const revenue = pv?.revenue ?? {};
  const target = pv?.coreWorkTarget ?? { applies: false, target: 20, value: 0, achievement: null };
  const hourly = Number.isFinite(revenue.hourlyRevenue) ? revenue.hourlyRevenue
    : (Number.isFinite(revenue.hourlyProfitFromNet) ? revenue.hourlyProfitFromNet : null);
  const entries = (view.entries ?? []).slice().reverse();
  const entryList = entries.slice(0, 30).map(entry => `
    <li class="p1-entry">
      <div><b>${esc(TIME_CATEGORY_LABEL[entry.category] ?? entry.category)}</b>${entry.label ? ` · ${esc(entry.label)}` : ""}
        <span class="p1-sub">${esc(entry.date)} · ${timeText(entry.minutes)}${entry.goalId ? ` · ${esc(entry.goalId)}` : ""}${entry.source === "timer" ? " · 타이머" : ""}</span></div>
      ${Number.isFinite(entry.revenue) ? `<span class="p1-sub">${esc(won(entry.revenue))}</span>` : ""}
      <button type="button" class="p1-icon-btn" data-p1-action="time-remove" data-p1-id="${esc(entry.id)}" aria-label="이 기록 삭제">✕</button>
    </li>`).join("");

  return section(`시간 가계부 · ${pv?.label ?? "기록 없음"}`, `
    ${periodButtons(period)}
    <div class="p1-kpi-row">
      <div><span>기록</span><b>${hours.total}시간</b></div>
      <div><span>${target.applies ? "핵심 업무" : "핵심 업무"}</span><b>${hours.coreWork}${target.applies ? ` / ${target.target}` : ""}시간</b></div>
      <div><span>미기록</span><b>${hours.unrecorded}시간</b></div>
      <div><span>시간당 수익</span>${hourly === null ? `<span class="p1-missing">미연동</span>` : `<b>${esc(won(hourly))}</b>`}</div>
    </div>
    ${categoryBars(hours.byCategory, hours.total)}
    ${target.applies && Number.isFinite(target.achievement) ? `<p class="p1-sub">주 ${target.target}시간 목표 대비 ${target.achievement}% · 남은 ${target.remaining}시간</p>` : ""}
    ${pv?.flags?.length ? `<ul class="p1-flags">${pv.flags.map(flag => `<li>${esc(flag.detail)}</li>`).join("")}</ul>` : ""}
    ${ui.timeError ? `<p class="p1-error">${esc(ui.timeError)}</p>` : ""}
    <div class="p1-subhead"><b>기록 추가</b></div>
    ${timeEntryForm(view)}
    <div class="p1-subhead"><b>타이머</b></div>
    ${timerBox(view)}
    <div class="p1-subhead"><b>이 기간 기록 ${entries.length}건</b></div>
    <ul class="p1-entries">${entryList || `<li class="p1-empty">기록이 없습니다.</li>`}</ul>`, {
    id: "time",
    state: view.dataIntegration,
    note: "미기록 시간은 기간 전체 시간에서 기록을 뺀 값입니다. 업무 시간을 임의로 채우지 않습니다."
  });
}

export function renderVisionGrid(view, ui = {}) {
  if (!view) return "";
  if (view.dataIntegration === LINK.NOT_CONNECTED) {
    return section("인생 비전보드", empty("버킷리스트가 연결되지 않았습니다. /private/mandalart 연결 후 표시됩니다."), { id: "vision", state: LINK.NOT_CONNECTED });
  }
  const images = view.images ?? {};
  const cells = view.grid.flat().map(cell => `
    <div class="p1-cell-wrap">
      ${images[cell.id] ? `<img class="p1-cell-img" src="${esc(images[cell.id])}" alt="" loading="lazy">` : ""}
      <button type="button" class="p1-cell is-${esc(cell.status)}" data-p1-action="bucket" data-p1-id="${esc(cell.id)}" title="${esc(cell.title ?? "")}">
        <span>${esc(cell.id)}</span>
        <b>${cell.progress === null ? "—" : `${cell.progress}%`}</b>
      </button>
      <label class="p1-img-add">이미지<input type="file" accept="image/*" data-p1-file="bucket" data-p1-id="${esc(cell.id)}"></label>
    </div>`).join("");
  const timeline = view.timeline.slice(0, 8).map(item => `
    <li><b>${esc(item.bucketId)}</b> <span class="p1-sub">${esc(item.achievedAt)}${item.verified ? " · 검증" : " · 미검증"}${item.note ? ` · ${esc(item.note)}` : ""}</span></li>`).join("");
  const bucketOptions = view.items.map(item => `<option value="${esc(item.id)}">${esc(item.id)}</option>`).join("");
  return section("인생 비전보드", `
    ${view.approvalPending ? `<p class="p1-warn">사용자 최종 승인 전입니다. 이 화면은 미리보기이며 배포하지 않습니다.</p>` : ""}
    <div class="p1-grid">${cells}</div>
    <div class="p1-kpi-row">
      <div><span>성취</span><b>${view.stats.achieved} / 40</b></div>
      <div><span>진행 중</span><b>${view.stats.inProgress}</b></div>
      <div><span>미측정</span><b>${view.stats.tracking}</b></div>
      <div><span>측정률</span><b>${pct(view.stats.measurementRate)}</b></div>
      <div><span>성취 기록</span><b>${view.stats.achievements}</b></div>
    </div>
    <p class="p1-source">목표 ${view.stats.goalCount}개 · 측정 ${view.stats.measuredGoals}/${view.stats.measurableGoals} · 출처 ${esc(view.sourceRegistry?.label ?? "미연동")}</p>
    <div class="p1-subhead"><b>이미지</b></div>
    <p class="p1-note">고른 이미지는 이 화면에만 표시하며 업로드·저장하지 않습니다. 버킷을 눌러 상세를 확인하세요.</p>
    <div class="p1-subhead"><b>성취 기록 추가</b></div>
    <div class="p1-form" data-p1-form="achievement">
      <label class="p1-field"><span>버킷</span><select data-p1-field="bucketId">${bucketOptions}</select></label>
      <label class="p1-field"><span>달성일</span><input type="date" data-p1-field="achievedAt" value="${esc(view.today ?? "")}"></label>
      <label class="p1-field wide"><span>메모</span><input type="text" data-p1-field="note" placeholder="무엇을 이루었나요"></label>
      <label class="p1-field wide"><span>증빙 링크(선택)</span><input type="url" data-p1-field="evidenceUrl" placeholder="https://"></label>
      <button type="button" data-p1-action="achievement-add">기록 추가</button>
    </div>
    ${ui.achievementError ? `<p class="p1-error">${esc(ui.achievementError)}</p>` : ""}
    <div class="p1-subhead"><b>성취 기록</b></div>
    <ul class="p1-rows">${timeline || `<li class="p1-empty">성취 기록이 없습니다.</li>`}</ul>`, {
    id: "vision",
    state: view.dataIntegration,
    note: view.approvalPending ? "승인 대기 중인 데이터입니다." : null
  });
}

function field(label, inner, wide = false) {
  return `<label class="p1-field${wide ? " wide" : ""}"><span>${esc(label)}</span>${inner}</label>`;
}

function checkbox(label, name, checked) {
  return `<label class="p1-check"><input type="checkbox" data-p1-field="${esc(name)}"${checked ? " checked" : ""}><span>${esc(label)}</span></label>`;
}

function sajuProfileForm(view) {
  const input = view.profileInput ?? view.chart?.input ?? {};
  const f = profileToForm(input);
  const regions = REGIONS.map(region => `<option value="${esc(region.id)}"${f.region === region.id ? " selected" : ""}>${esc(region.label)}</option>`).join("");
  return `<div class="p1-form" data-p1-form="profile">
    ${field("력", `<select data-p1-field="calendar"><option value="solar"${f.calendar === "solar" ? " selected" : ""}>양력</option><option value="lunar"${f.calendar === "lunar" ? " selected" : ""}>음력</option></select>`)}
    ${checkbox("윤달", "leap", f.leap)}
    ${field("생년월일", `<input type="date" data-p1-field="birthDate" value="${esc(f.birthDate)}">`)}
    ${field("출생 시각", `<input type="time" data-p1-field="birthTime" value="${esc(f.birthTime)}">`)}
    ${checkbox("출생 시각 모름", "hourUnknown", f.hourUnknown)}
    ${field("성별(대운)", `<select data-p1-field="gender"><option value=""${f.gender === "" ? " selected" : ""}>선택 안 함</option><option value="male"${f.gender === "male" ? " selected" : ""}>남</option><option value="female"${f.gender === "female" ? " selected" : ""}>여</option></select>`)}
    ${field("출생 지역", `<select data-p1-field="region">${regions}</select>`)}
    ${checkbox("진태양시 보정(경도)", "applyTrueSolar", f.applyTrueSolar)}
    ${field("자시 기준", `<select data-p1-field="ziHourRule"><option value="midnight"${f.ziHourRule === "midnight" ? " selected" : ""}>자정(00:00)</option><option value="23h"${f.ziHourRule === "23h" ? " selected" : ""}>23시</option></select>`)}
    <p class="p1-note">대운은 전통 방식(절입 기준 · 3일=1년 · 1일=4개월)으로 계산합니다. 출생 시각을 모르면 시주를 비웁니다. 음력 변환은 브라우저 내장 역법(ICU)을 씁니다.</p>
    <button type="button" data-p1-action="profile-save">${view.chart ? "수정 저장" : "출생 정보 등록"}</button>
    ${view.chart ? `<button type="button" class="p1-btn-ghost" data-p1-action="profile-cancel">취소</button>` : ""}
  </div>
  ${view.chart ? "" : `<p class="p1-note">저장 위치는 /private/saju/owner 입니다. 비공개 규칙 연결 전에는 이 세션에만 유지되고 새로고침하면 사라집니다.</p>`}`;
}

function sajuSummary(chart, view) {
  const daeun = chart.daeun?.ok
    ? `<p class="p1-sub">대운 ${chart.daeun.directionLabel} · ${chart.daeun.startAge.years}년 ${chart.daeun.startAge.months}개월 시작 · ${chart.daeun.note}</p>
       <div class="p1-chips">${chart.daeun.list.slice(0, 8).map(item => pill(`${item.hanja} ${item.fromAge}~${item.toAge}`, chart.daeun.list[0] === item ? "ok" : null)).join("")}</div>`
    : `<p class="p1-sub">대운 — 성별을 입력하면 계산합니다.</p>`;
  const seun = view.seun?.length
    ? `<table class="p1-table"><thead><tr><th>세운</th><th>간지</th><th>십성</th></tr></thead><tbody>${view.seun.map(item => `<tr><td>${item.year}</td><td>${esc(item.hanja)}</td><td>${esc(item.tenGod ?? "—")}</td></tr>`).join("")}</tbody></table>`
    : "";
  const wolun = view.wolun?.length
    ? `<table class="p1-table"><thead><tr><th>월운</th><th>절입</th><th>간지</th><th>십성</th></tr></thead><tbody>${view.wolun.map(item => `<tr><td>${esc(item.term)}</td><td>${esc(item.from?.slice(5, 10) ?? "—")}</td><td>${esc(item.hanja ?? "—")}</td><td>${esc(item.tenGod ?? "—")}</td></tr>`).join("")}</tbody></table>`
    : "";
  return `${pillarsTable(chart)}${elementsBars(chart)}
    <div class="p1-chips">${chart.sinsal.map(item => pill(item.label)).join("") || pill("신살 없음")}</div>
    ${daeun}
    <div class="p1-subhead"><b>세운</b></div>${seun}
    <div class="p1-subhead"><b>월운</b></div>${wolun}`;
}

function fortuneGrid(today) {
  const categories = today?.categories ?? [];
  if (categories.length === 0) return `<p class="p1-empty">상세 운세를 계산하지 못했습니다.</p>`;
  return `<div class="p1-fortune-grid">${categories.map(category => `
    <div class="p1-fortune is-${esc(category.tone)}">
      <div class="p1-fortune-head"><b>${esc(category.label)}</b><span>${esc(category.labelText)}</span></div>
      <p>${category.reasons.length > 0 ? category.reasons.map(reason => esc(reason.text)).join(" ") : "해당 규칙 신호가 없습니다."}</p>
    </div>`).join("")}</div>`;
}

function calendarGrid(calendar) {
  if (!calendar?.ok) return "";
  const heads = ["일", "월", "화", "수", "목", "금", "토"].map(day => `<span class="p1-cal-head">${day}</span>`).join("");
  const blanks = Array.from({ length: calendar.items[0]?.dayOfWeek ?? 0 }, () => `<span class="p1-cal is-blank"></span>`).join("");
  const cells = calendar.items.map(item => `<span class="p1-cal is-${esc(item.tone ?? "neutral")}" title="${esc(item.date)} ${esc(item.hanja ?? "")} ${esc(item.label ?? "")}">${Number(item.date.slice(8))}</span>`).join("");
  return `<div class="p1-calendar">${heads}${blanks}${cells}</div>`;
}

export function renderSajuToday(view, ui = {}) {
  if (!view) return "";
  if (view.ownerOnly) {
    return section("사주 · 운세", empty("소유자 전용 화면입니다. 출생 정보는 표시하지 않습니다."), {
      id: "saju",
      state: LINK.NOT_CONNECTED,
      note: "로그인한 소유자만 볼 수 있습니다."
    });
  }
  const chart = view.chart;
  if (!chart) {
    return section("사주 · 운세", `
      ${sajuProfileForm(view)}
      ${ui.profileError ? `<p class="p1-error">${esc(ui.profileError)}</p>` : ""}`, {
      id: "saju",
      state: METRIC_STATE.EMPTY,
      note: view.errors?.length ? "입력값을 확인해 주세요." : "출생 정보를 등록하면 만세력·오늘의 운세를 계산합니다."
    });
  }
  const today = view.today;
  return section("사주 · 운세", `
    <div class="p1-kpi-row">
      <div><span>일간</span><b>${esc(chart.dayMaster.hanja)} (${esc(chart.dayMaster.elementLabel)})</b></div>
      <div><span>대운</span><b>${chart.daeun?.ok ? esc(chart.daeun.directionLabel) : "—"}</b></div>
      <div><span>신살·귀인</span><b>${chart.sinsal.length}개</b></div>
      <div><span>오늘</span><b>${esc(today?.label ?? "—")}</b></div>
    </div>
    <div class="p1-actions-row">
      <button type="button" class="p1-btn-ghost" data-p1-action="profile-edit">출생 정보 수정</button>
      <span class="p1-sub">${esc(chart.input.calendar === "lunar" ? "음력" : "양력")} ${esc(view.profileInput?.birthDate ?? chart.input.birthDate)}${chart.input.hourUnknown ? " · 시각 모름" : ` ${esc(chart.input.birthTime ?? "")}`}${chart.input.region ? ` · ${esc(REGIONS.find(r => r.id === chart.input.region)?.label ?? chart.input.region)}` : ""}</span>
    </div>
    ${ui.profileEditing ? sajuProfileForm(view) : ""}
    ${ui.profileError ? `<p class="p1-error">${esc(ui.profileError)}</p>` : ""}
    ${sajuSummary(chart, view)}
    <div class="p1-subhead"><b>오늘의 상세운</b></div>
    ${fortuneGrid(today)}
    <div class="p1-subhead"><b>일별 운세 캘린더 · ${esc(String(view.calendar?.year ?? ""))}-${esc(String(view.calendar?.month ?? "").padStart(2, "0"))}</b></div>
    ${calendarGrid(view.calendar)}
    <ul class="p1-rows">${(view.interpretation?.lines ?? []).map(line => `<li class="p1-sub">${esc(line)}</li>`).join("")}</ul>`, {
    id: "saju",
    state: view.dataIntegration,
    note: `${view.interpretation?.disclaimer ?? ""} AI 해석 ${LINK_LABEL[view.aiInterpretation?.status] ?? ""}. 저장은 /private/saju/owner 연결 후 가능하며, 지금은 이 세션에만 유지됩니다.`
  });
}

export function renderSajuOther(view, ui = {}) {
  if (!view) return "";
  if (view.ownerOnly) {
    return section("타인 만세력", empty("소유자 전용 화면입니다."), { id: "other", state: LINK.NOT_CONNECTED });
  }
  const input = view.input ?? {};
  const regions = REGIONS.map(region => `<option value="${esc(region.id)}"${input.region === region.id ? " selected" : ""}>${esc(region.label)}</option>`).join("");
  const form = `<div class="p1-form" data-p1-form="other">
    ${field("력", `<select data-p1-field="otherCalendar"><option value="solar"${input.calendar !== "lunar" ? " selected" : ""}>양력</option><option value="lunar"${input.calendar === "lunar" ? " selected" : ""}>음력</option></select>`)}
    ${checkbox("윤달", "otherLeap", input.leap === true)}
    ${field("생년월일", `<input type="date" data-p1-field="otherDate" value="${esc(input.date ?? "")}">`)}
    ${field("출생 시각", `<input type="time" data-p1-field="otherTime" value="${esc(input.time ?? "")}">`)}
    ${checkbox("출생 시각 모름", "otherHourUnknown", input.time === null && Boolean(input.date))}
    ${field("성별(대운)", `<select data-p1-field="otherGender"><option value=""${!input.gender ? " selected" : ""}>선택 안 함</option><option value="male"${input.gender === "male" ? " selected" : ""}>남</option><option value="female"${input.gender === "female" ? " selected" : ""}>여</option></select>`)}
    ${field("출생 지역", `<select data-p1-field="otherRegion">${regions}</select>`)}
    ${checkbox("진태양시 보정(경도)", "otherTrueSolar", Number(input.longitudeCorrectionMinutes ?? 0) !== 0)}
    <button type="button" data-p1-action="other-lookup">조회</button>
    ${view.input ? `<button type="button" class="p1-btn-ghost" data-p1-action="other-reset">지우기</button>` : ""}
  </div>
  ${ui.otherError ? `<p class="p1-error">${esc(ui.otherError)}</p>` : ""}
  <p class="p1-note">대운 기준: 전통(절입 · 3일=1년 · 1일=4개월). 조회 결과는 저장하지 않습니다.</p>`;
  const result = view.result;
  if (!result || !result.ok) {
    return section("타인 만세력", `${form}<p class="p1-note">${esc(view.notice ?? "조회 결과는 저장하지 않습니다.")}</p>
      ${result && !result.ok ? `<p class="p1-error">입력값을 확인해 주세요 (${esc(result.code ?? "INVALID")}).</p>` : ""}`, { id: "other", state: view.state });
  }
  const chart = result.chart;
  return section("타인 만세력", `
    ${form}
    <p class="p1-warn">${esc(view.notice)}</p>
    <div class="p1-kpi-row">
      <div><span>일간</span><b>${esc(chart.dayMaster.hanja)} (${esc(chart.dayMaster.elementLabel)})</b></div>
      <div><span>오늘</span><b>${esc(result.today?.label ?? "—")}</b></div>
      <div><span>신살·귀인</span><b>${chart.sinsal.length}개</b></div>
    </div>
    ${pillarsTable(chart)}
    ${elementsBars(chart)}
    <div class="p1-chips">${chart.sinsal.map(item => pill(item.label)).join("") || pill("신살 없음")}</div>
    ${chart.daeun?.ok ? `<p class="p1-sub">대운 ${chart.daeun.directionLabel} · ${chart.daeun.startAge.years}년 ${chart.daeun.startAge.months}개월 시작</p><div class="p1-chips">${chart.daeun.list.slice(0, 8).map(item => pill(`${item.hanja} ${item.fromAge}~${item.toAge}`)).join("")}</div>` : ""}
    <ul class="p1-rows">${(result.interpretation?.lines ?? []).map(line => `<li class="p1-sub">${esc(line)}</li>`).join("")}</ul>`, {
    id: "other",
    state: view.state,
    note: `${view.disclaimer} AI 해석 ${LINK_LABEL[result.aiInterpretation?.status] ?? "미연동"}.`
  });
}

export function renderOwnerFortuneBriefing(view) {
  if (!view) return "";
  if (view.ownerOnly || view.briefing?.blocked) {
    return section("오늘의 운세", empty("소유자 전용 브리핑에서만 표시됩니다."), { id: "fortune", state: LINK.NOT_CONNECTED });
  }
  return section("오늘의 운세", `
    <div class="p1-today">
      <b>${esc(view.briefing.date)}</b>
      <span>${esc(view.briefing.label)} · ${esc(view.briefing.tenGod ?? "")}</span>
    </div>
    <p class="p1-sub">${esc(view.today?.detailDisclaimer ?? "전통 규칙을 정리한 참고값입니다. 미래를 예측하지 않습니다.")}</p>`, {
    id: "fortune",
    state: METRIC_STATE.OK,
    note: "참고용 규칙 해석입니다. 단정적 예측이 아닙니다."
  });
}

export function renderRoutines(view, ui = {}) {
  if (!view) return "";
  const list = view.items.slice(0, 8).map(item => `
    <li class="p1-row">
      <b>${esc(item.title)}</b>
      <span class="p1-sub">${esc(item.label)} · 오늘 ${item.todayValue === null ? "미기록" : `${num(item.todayValue)}${esc(item.unit ?? "")}`} · 연속 ${item.streak}일</span>
      ${item.done ? pill("완료", "ok") : ""}
    </li>`).join("");
  const metrics = (view.healthMetrics ?? []).map(metric => `
    <div class="p1-health-card" data-state="${esc(String(metric.state).toLowerCase())}">
      <span>${esc(metric.label)}</span>
      <b>${metric.value === null ? "미연동" : `${num(metric.value)}${esc(metric.unit)}`}</b>
      <small>${metric.value === null ? "삼성 헬스 연결 전" : `${esc(metric.source ?? "기록")} · ${esc(metric.date)}`}</small>
    </div>`).join("");
  const samsung = view.healthSource;
  const options = samsung.options.map(option => `
    <li class="p1-sub">${esc(option.label)} — ${option.ready ? "파일 업로드로 사용 가능" : "별도 승인 필요"} (${option.requires.map(esc).join(", ")})</li>`).join("");
  return section("건강 · 생활 루틴", `
    <div class="p1-health">${metrics}</div>
    <p class="p1-note">삼성 헬스는 화면 구조만 준비되어 있습니다. 걸음·수면·운동·심박·체중 값은 연동 전까지 미연동이며, 권한 전 수집은 0건입니다.</p>
    <div class="p1-kpi-row">
      <div><span>오늘 완료</span><b>${view.totals.doneToday} / ${view.totals.routines}</b></div>
      <div><span>주간 기록률</span><b>${pct(view.totals.weekAdherence)}</b></div>
      <div><span>삼성 헬스</span><b>${esc(samsung.label)}</b></div>
    </div>
    <ul class="p1-rows">${list || `<li class="p1-empty">등록된 루틴이 없습니다.</li>`}</ul>
    <div class="p1-source">삼성 헬스 연결 방법</div>
    <ul class="p1-rows">${options}</ul>`, {
    id: "routines",
    state: view.dataIntegration,
    note: "웹앱은 삼성 헬스·Health Connect 에 직접 접근할 수 없습니다. 권한 전 수집 0건."
  });
}

/** 섹션 하나를 그립니다 — 어댑터가 이 함수만 부릅니다. */
export const RENDERERS = Object.freeze({
  opportunities: p1 => renderOpportunities(p1["office-ceo"]),
  decisions: p1 => renderDecisions(p1["office-ceo"]),
  advisory: p1 => renderAdvisory(p1["office-ceo"]),
  freedom: p1 => renderFreedom(p1.freedom),
  "learning-search": p1 => renderLearningSearch(p1.learning),
  "learning-videos": p1 => renderLearningVideos(p1.learning),
  "learning-archive": p1 => renderLearningArchive(p1.learning),
  "learning-benefits": p1 => renderLearningBenefits(p1.learning),
  "learning-courses": p1 => renderLearningCourses(p1.learning),
  "learning-directives": p1 => renderDirectiveQueue(p1.learning),
  "trend-items": p1 => renderTrendItems(p1.trend),
  "trend-publish": p1 => renderPublishCandidates(p1.trend),
  "time-weekly": (p1, ui) => renderTimeWeekly(p1.time, ui),
  "vision-grid": (p1, ui) => renderVisionGrid(p1.vision, ui),
  "saju-today": (p1, ui) => renderSajuToday(p1.saju, ui),
  "saju-other": (p1, ui) => renderSajuOther(p1.sajuOther, ui),
  "saju-fortune": p1 => renderOwnerFortuneBriefing(p1.sajuBriefing ?? p1.saju),
  "routines-today": (p1, ui) => renderRoutines(p1.routines, ui)
});

export function renderSection(renderKey, p1View) {
  const renderer = RENDERERS[renderKey];
  if (!renderer) return `<p class="p1-empty">알 수 없는 섹션: ${esc(renderKey)}</p>`;
  const views = p1View.views ?? p1View;
  return renderer(views, p1View.ui ?? {});
}
