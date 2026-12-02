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
  TIME_CATEGORY_LABEL
} from "./constants.mjs";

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
  const badge = options.state ? `<span class="p1-sec-state">${esc(LINK_LABEL[options.state] ?? options.state)}</span>` : "";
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

export function renderTimeWeekly(view) {
  if (!view) return "";
  if (!view.weekly) {
    return section("시간 가계부", empty("시간 기록이 없습니다."), { id: "time", state: LINK.NOT_CONNECTED });
  }
  const weekly = view.weekly;
  const bars = Object.entries(weekly.hours.byCategory)
    .filter(([, hours]) => hours > 0)
    .sort(([, a], [, b]) => b - a)
    .map(([category, hours]) => `
      <li><span>${esc(TIME_CATEGORY_LABEL[category] ?? category)}</span><i style="width:${Math.min(100, (hours / Math.max(1, weekly.hours.total)) * 100)}%"></i><b>${hours}시간</b></li>`).join("");
  return section(`시간 가계부 · ${weekly.weekKey}`, `
    <div class="p1-kpi-row">
      <div><span>기록</span><b>${weekly.hours.total}시간</b></div>
      <div><span>핵심 업무</span><b>${weekly.hours.coreWork} / ${weekly.coreWorkTarget.target}시간</b></div>
      <div><span>미기록</span><b>${weekly.hours.unrecorded}시간</b></div>
      <div><span>시간당 수익</span>${valueOrState(weekly.revenue.hourlyProfitFromNet ?? weekly.revenue.hourlyRevenue, won)}</div>
    </div>
    <ul class="p1-bars-h">${bars}</ul>
    ${weekly.flags.length ? `<ul class="p1-flags">${weekly.flags.map(flag => `<li>${esc(flag.detail)}</li>`).join("")}</ul>` : ""}`, {
    id: "time",
    state: view.dataIntegration,
    note: weekly.revenue.estimated ? "시간당 수익은 월 순이익을 주 단위로 나눈 추정값입니다." : null
  });
}

export function renderVisionGrid(view) {
  if (!view) return "";
  if (view.dataIntegration === LINK.NOT_CONNECTED) {
    return section("인생 비전보드", empty("버킷리스트가 연결되지 않았습니다."), { id: "vision", state: LINK.NOT_CONNECTED });
  }
  const cells = view.grid.flat().map(cell => `
    <button type="button" class="p1-cell is-${esc(cell.status)}" data-p1-action="bucket" data-p1-id="${esc(cell.id)}" title="${esc(cell.title ?? "")}">
      <span>${esc(cell.id)}</span>
      <b>${cell.progress === null ? "—" : `${cell.progress}%`}</b>
    </button>`).join("");
  const timeline = view.timeline.slice(0, 5).map(item => `
    <li><b>${esc(item.bucketTitle ?? item.bucketId)}</b><span class="p1-sub">${esc(item.achievedAt)}${item.verified ? " · 검증" : " · 미검증"}</span></li>`).join("");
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
    <p class="p1-source">목표 ${view.stats.goalCount}개 · 측정 ${view.stats.measuredGoals}/${view.stats.measurableGoals} (도전 목표 제외) · 출처 ${esc(view.sourceRegistry?.label ?? "미연동")}</p>
    <ul class="p1-rows">${timeline || `<li class="p1-empty">성취 기록이 없습니다.</li>`}</ul>`, {
    id: "vision",
    state: view.dataIntegration,
    note: view.approvalPending ? "승인 대기 중인 데이터입니다." : null
  });
}

function pillarsTable(chart) {
  const row = (label, key) => {
    const item = chart.pillars[key];
    return `<tr><th>${label}</th><td>${item ? esc(item.hanja) : "미상"}</td><td>${item ? esc(item.ko) : "—"}</td><td>${esc(chart.tenGods[key]?.stem ?? "—")}</td></tr>`;
  };
  return `<table class="p1-table"><thead><tr><th></th><th>간지</th><th>한글</th><th>십성</th></tr></thead>
    <tbody>${row("년주", "year")}${row("월주", "month")}${row("일주", "day")}${row("시주", "hour")}</tbody></table>`;
}

function elementsBars(chart) {
  const order = ["wood", "fire", "earth", "metal", "water"];
  return `<ul class="p1-bars-h">${order.map(key => `
    <li><span>${esc(ELEMENT_LABEL_FALLBACK[key])}</span><i style="width:${Math.min(100, (chart.elements.counts[key] / Math.max(1, chart.elements.total)) * 100)}%"></i><b>${chart.elements.counts[key]}</b></li>`).join("")}</ul>`;
}

export function renderSajuToday(view) {
  if (!view) return "";
  if (view.ownerOnly) {
    return section("사주 · 운세", empty("소유자 전용 화면입니다. 출생 정보는 표시하지 않습니다."), {
      id: "saju",
      state: LINK.NOT_CONNECTED,
      note: "로그인한 소유자만 볼 수 있습니다."
    });
  }
  if (!view.chart) {
    return section("사주 · 운세", empty("출생 정보가 아직 등록되지 않았습니다."), { id: "saju", state: METRIC_STATE.EMPTY });
  }
  const chart = view.chart;
  const today = view.today;
  const daeun = chart.daeun?.ok
    ? `<p class="p1-sub">대운 ${chart.daeun.directionLabel} · ${chart.daeun.startAge.years}년 ${chart.daeun.startAge.months}개월 시작</p>
       <div class="p1-chips">${chart.daeun.list.slice(0, 6).map(item => pill(`${item.hanja} ${item.fromAge}~${item.toAge}`, chart.daeun.list[0] === item ? "ok" : null)).join("")}</div>`
    : `<p class="p1-sub">대운 — 성별 미입력으로 계산하지 않았습니다.</p>`;
  const calendarCells = view.calendar?.ok
    ? view.calendar.items.map(item => `<span class="p1-cal is-${esc(item.tone ?? "neutral")}" title="${esc(item.date)} ${esc(item.hanja ?? "")} ${esc(item.label ?? "")}">${Number(item.date.slice(8))}</span>`).join("")
    : "";
  return section("사주 · 운세", `
    ${pillarsTable(chart)}
    ${elementsBars(chart)}
    <div class="p1-chips">${chart.sinsal.map(item => pill(item.label)).join("") || pill("신살 없음")}</div>
    ${daeun}
    <div class="p1-today">
      <b>오늘 ${esc(today.date)} · ${esc(today.day?.hanja ?? "")}</b>
      <span>${esc(today.label)} (${esc(today.tenGod ?? "—")})</span>
    </div>
    <div class="p1-calendar">${calendarCells}</div>
    <ul class="p1-rows">${(view.interpretation?.lines ?? []).map(line => `<li class="p1-sub">${esc(line)}</li>`).join("")}</ul>`, {
    id: "saju",
    state: view.dataIntegration,
    note: `${view.interpretation?.disclaimer ?? ""} AI 해석 ${LINK_LABEL[view.aiInterpretation?.status] ?? ""}`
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
    </div>`, { id: "fortune", state: METRIC_STATE.OK, note: "참고용 규칙 해석입니다." });
}

export function renderRoutines(view) {
  if (!view) return "";
  const list = view.items.slice(0, 8).map(item => `
    <li class="p1-row">
      <b>${esc(item.title)}</b>
      <span class="p1-sub">${esc(item.label)} · 오늘 ${item.todayValue === null ? "미기록" : `${num(item.todayValue)}${esc(item.unit ?? "")}`} · 연속 ${item.streak}일</span>
      ${item.done ? pill("완료", "ok") : ""}
    </li>`).join("");
  const samsung = view.healthSource;
  const options = samsung.options.map(option => `
    <li class="p1-sub">${esc(option.label)} — ${option.ready ? "파일 업로드로 사용 가능" : "별도 승인 필요"} (${option.requires.map(esc).join(", ")})</li>`).join("");
  return section("건강 · 생활 루틴", `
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
  "learning-directives": p1 => renderDirectiveQueue(p1.learning),
  "trend-items": p1 => renderTrendItems(p1.trend),
  "trend-publish": p1 => renderPublishCandidates(p1.trend),
  "time-weekly": p1 => renderTimeWeekly(p1.time),
  "vision-grid": p1 => renderVisionGrid(p1.vision),
  "saju-today": p1 => renderSajuToday(p1.saju),
  "saju-fortune": p1 => renderOwnerFortuneBriefing(p1.saju),
  "routines-today": p1 => renderRoutines(p1.routines)
});

export function renderSection(renderKey, p1View) {
  const renderer = RENDERERS[renderKey];
  if (!renderer) return `<p class="p1-empty">알 수 없는 섹션: ${esc(renderKey)}</p>`;
  return renderer(p1View.views ?? p1View);
}
