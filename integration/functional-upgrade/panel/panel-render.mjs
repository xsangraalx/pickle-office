/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 패널 HTML 렌더러
 *
 * 문자열만 만드는 순수 함수입니다(DOM 없음). 밖에서 들어온 모든 값은 `escapeHtml` 을 거칩니다.
 * 상호작용은 `data-vfu-action` 속성으로만 표시하고, 실제 처리는 `panel-mount.mjs` 의 위임 리스너가 합니다.
 */

import { ITEM_STATE } from '../catalog/items.mjs';
import { PANEL_LAYOUT } from './panel-core.mjs';

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const STATE_BADGE = Object.freeze({
  [ITEM_STATE.UNLINKED]: '미연결',
  [ITEM_STATE.UNKNOWN]: '미확인',
  [ITEM_STATE.EMPTY]: '—',
  [ITEM_STATE.NOT_APPLICABLE]: '해당 없음',
  [ITEM_STATE.LOCKED]: '승인 계정 전용'
});

/** 상태 배지 옆에 붙는 짧은 이유(값을 대신하지 않습니다). */
const STATE_NOTE = Object.freeze({
  no_tasks: '업무 없음',
  completion_only: '완료 여부만 확인 · 부분 진행률 없음',
  no_scheduled_task: '예정된 업무 없음',
  no_history: '이력 없음',
  no_goal: '연결 목표 없음',
  no_due: '마감 없음',
  no_description: '설명 없음',
  no_approval: '승인 기록 없음',
  no_result: '등록된 결과물 없음',
  NO_LINK_REGISTRY: '결과물 연결 없음',
  NO_LOCATION_REPORT: '위치 보고 없음',
  NO_REPORT: '보고 없음',
  STALE_REPORT: '보고가 오래됨',
  NO_METRIC_FOR_MODULE: '이 건물 모듈의 지표 없음',
  NO_PERFORMANCE_LINK: '성과 연결 대상 아님',
  no_resident_staff: '상주 직원 없음',
  NO_RESIDENT_STAFF: '상주 직원 없음',
  NO_EXECUTABLE_STAFF: '배정 가능한 실행 직원 없음',
  RESERVED_NO_EXECUTION: '예약 직원 — 지시 권한 없음',
  resident_none: '상주 직원 없음'
});

function stateNote(item) {
  if (!item?.note) return '';
  const text = STATE_NOTE[item.note] ?? item.note;
  return `<span class="vfu-note">${escapeHtml(text)}</span>`;
}

function fmtNumber(value) {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('ko-KR').format(value);
}

function fmtDateTime(value) {
  if (!value) return null;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return null;
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
  }).format(new Date(time));
}

export function formatMoney(value, unit = 'krw') {
  if (!Number.isFinite(value)) return '—';
  const prefix = unit === 'usd' ? 'US$' : '₩';
  return `${prefix}${fmtNumber(value)}`;
}

/* ---------------------------------------------------------------- *
 * 값 렌더
 * ---------------------------------------------------------------- */

function chip(text, tone = null) {
  return `<span class="vfu-chip${tone ? ` is-${tone}` : ''}">${escapeHtml(text)}</span>`;
}

function taskRows(list) {
  if (!Array.isArray(list) || list.length === 0) return '';
  return `<ul class="vfu-rows">${list.map(task => `
    <li class="vfu-row">
      <button type="button" class="vfu-link" data-vfu-action="open-task" data-task-id="${escapeHtml(task.id)}">
        ${escapeHtml(task.title ?? task.id)}
      </button>
      <span class="vfu-row-meta">${escapeHtml(task.status ?? '')}${task.dueAt ? ` · ${escapeHtml(fmtDateTime(task.dueAt) ?? '')}` : ''}</span>
    </li>`).join('')}</ul>`;
}

function renderValue(item) {
  if (item.state !== ITEM_STATE.OK) {
    return `<span class="vfu-state" data-state="${escapeHtml(item.state)}">${escapeHtml(STATE_BADGE[item.state] ?? '—')}</span>${stateNote(item)}`;
  }
  const value = item.value;
  switch (item.key) {
    case 'staff': {
      if (!Array.isArray(value) || value.length === 0) return '<span class="vfu-state" data-state="empty">—</span>';
      return `<div class="vfu-chips">${value.map(person =>
        `<button type="button" class="vfu-chip is-person" data-vfu-action="open-staff" data-staff-id="${escapeHtml(person.staffId)}">${escapeHtml(person.name)} <b>${escapeHtml(person.role)}</b></button>`).join('')}</div>`;
    }
    case 'in_progress':
    case 'active_tasks':
    case 'completed':
      return taskRows(value);
    case 'deadlines':
      return `<ul class="vfu-rows">${value.map(task => `
        <li class="vfu-row${task.overdue ? ' is-overdue' : ''}">
          <button type="button" class="vfu-link" data-vfu-action="open-task" data-task-id="${escapeHtml(task.id)}">${escapeHtml(task.title)}</button>
          <span class="vfu-row-meta">${escapeHtml(fmtDateTime(task.dueAt) ?? '')}${task.overdue ? ' · 마감 지남' : ''}</span>
        </li>`).join('')}</ul>`;
    case 'approval_pending': {
      const list = Array.isArray(item.value) ? item.value : [];
      if (list.length === 0) return `<span class="vfu-state" data-state="empty">승인 대기 없음</span>`;
      return `<ul class="vfu-rows">${list.map(approval => `
        <li class="vfu-row"><span class="vfu-row-title">${escapeHtml(approval.category ?? '업무 승인')}</span>
        <span class="vfu-row-meta">${escapeHtml(approval.id)}</span></li>`).join('')}</ul>`;
    }
    case 'progress': {
      if (!Number.isFinite(value)) return `<span class="vfu-state" data-state="empty">—</span>`;
      const done = item.done ?? null;
      const total = item.total ?? null;
      return `<div class="vfu-progress" role="progressbar" aria-valuenow="${value}" aria-valuemin="0" aria-valuemax="100">
        <span class="vfu-progress-bar" style="width:${Math.max(0, Math.min(100, value))}%"></span>
        <b>${value}%</b></div>
        <span class="vfu-note">${done !== null ? `${done}/${total} 업무 완료 기준` : item.note === 'completion_only' ? '완료 여부만 확인 (부분 진행률 없음)' : ''}</span>`;
    }
    case 'recent_report': {
      const report = value ?? {};
      return `<div class="vfu-report"><b>${escapeHtml(report.title ?? '보고')}</b>
        <p>${escapeHtml(report.summary ?? '')}</p>
        <span class="vfu-note">${escapeHtml(report.source ?? '')}${report.at ? ` · ${escapeHtml(fmtDateTime(report.at) ?? '')}` : ''}</span></div>`;
    }
    case 'results':
      return renderResults(value);
    case 'performance': {
      const metrics = Array.isArray(value) ? value : [];
      if (metrics.length === 0) return `<span class="vfu-note">지표 없음</span>`;
      return `<ul class="vfu-metrics">${metrics.map(metric => `
        <li><span class="vfu-metric-name">${escapeHtml(metricLabel(metric.metric))}</span>
        <b>${metric.value === null ? '—' : escapeHtml(fmtNumber(metric.value))}${metric.unit === 'krw' ? '원' : metric.unit === 'count' ? '건' : metric.unit === '%' || metric.unit === 'percent' ? '%' : ''}</b>
        <span class="vfu-note">${escapeHtml(metric.sourceId)}${metric.period ? ` · ${escapeHtml(metric.period)}` : ''}${metric.sourceObservedAt ? ` · ${escapeHtml(fmtDateTime(metric.sourceObservedAt) ?? '')}` : ''}</span></li>`).join('')}</ul>`;
    }
    case 'directive': {
      if (item.note === 'no_resident_staff' || value?.kind === 'none') {
        return `<span class="vfu-state" data-state="empty">이 건물에는 상주 직원이 없어 부서 지시 대상이 없습니다</span>
          <button type="button" class="vfu-button ghost" data-vfu-action="directive" data-target-kind="all">전체 직원에게 지시</button>`;
      }
      if (value?.kind === 'reserved') {
        return `<span class="vfu-state" data-state="empty">예약 직원 — 실행 지시 권한 없음 (조회·자문만)</span>`;
      }
      const label = value?.kind === 'department'
        ? `${(value.departments ?? []).join(' · ')} 부서에 지시`
        : '이 직원에게 지시';
      return `<button type="button" class="vfu-button" data-vfu-action="directive" data-target-kind="${escapeHtml(value?.kind ?? 'staff')}"
        data-departments="${escapeHtml((value?.departments ?? []).join(','))}" data-staff-ids="${escapeHtml((value?.staffIds ?? [value?.staffId]).filter(Boolean).join(','))}">
        ${escapeHtml(label)}</button>`;
    }
    case 'tokens': {
      if (!value) return `<span class="vfu-state" data-state="unlinked">미연결</span>`;
      const used = Number.isFinite(value.used) ? fmtNumber(value.used) : '—';
      const limit = Number.isFinite(value.limit) ? fmtNumber(value.limit) : '—';
      const remaining = Number.isFinite(value.remaining) ? fmtNumber(value.remaining) : '—';
      return `<div class="vfu-tokens"><span>사용 <b>${escapeHtml(used)}</b></span><span>한도 <b>${escapeHtml(limit)}</b></span><span>잔여 <b>${escapeHtml(remaining)}</b></span></div>
        <span class="vfu-note">${escapeHtml(value.source ?? '')}${value.asOf ? ` · ${escapeHtml(fmtDateTime(value.asOf) ?? '')}` : ''} · 추정값 없음</span>`;
    }
    case 'status':
      return `<span class="vfu-status" data-status="${escapeHtml(value.status)}">${escapeHtml(value.label)}</span>
        <span class="vfu-note">${value.reportedAt ? `보고 ${escapeHtml(fmtDateTime(value.reportedAt) ?? '')}` : ''}${value.source ? ` · ${escapeHtml(value.source)}` : ''}</span>`;
    case 'location':
      return `<span class="vfu-loc">${escapeHtml(value.name)}</span>
        <span class="vfu-note">${value.reportedAt ? `보고 ${escapeHtml(fmtDateTime(value.reportedAt) ?? '')}` : '위치 보고 없음'}</span>`;
    case 'identity':
      return `<span class="vfu-identity"><b>${escapeHtml(value.name)}</b> ${escapeHtml(value.role)}
        ${chip(value.kindLabel, value.kind === 'reserved' ? 'muted' : null)}</span>`;
    case 'department':
      return `<span>${escapeHtml(value.department)}</span> <span class="vfu-note">상주 ${escapeHtml(value.buildingId)}</span>`;
    case 'next_task':
      return `<button type="button" class="vfu-link" data-vfu-action="open-task" data-task-id="${escapeHtml(value.id)}">${escapeHtml(value.title)}</button>
        <span class="vfu-note">${escapeHtml(fmtDateTime(value.dueAt) ?? '')} · ${escapeHtml(value.status)}</span>`;
    case 'blockers': {
      const pending = value.pendingApprovals ?? [];
      const blocked = value.blockedTasks ?? [];
      if (pending.length === 0 && blocked.length === 0) return `<span class="vfu-state" data-state="empty">병목 없음</span>`;
      return `<div class="vfu-blockers"><span>승인 대기 <b>${pending.length}</b></span><span>막힌 업무 <b>${blocked.length}</b></span></div>
        ${blocked.length ? taskRows(blocked) : ''}`;
    }
    case 'history': {
      if (value.activity) {
        const rows = [
          ...value.activity.map(entry => ({ label: entry.type, at: entry.occurredAt, taskId: entry.taskId })),
          ...value.completedTasks.map(task => ({ label: `완료 · ${task.title}`, at: task.completedAt, taskId: task.id }))
        ].sort((a, b) => Date.parse(b.at ?? 0) - Date.parse(a.at ?? 0)).slice(0, 12);
        return `<ul class="vfu-timeline">${rows.map(row => `
          <li><span class="vfu-timeline-dot"></span><span>${escapeHtml(row.label)}</span>
          <span class="vfu-note">${escapeHtml(fmtDateTime(row.at) ?? '')}</span></li>`).join('')}</ul>`;
      }
      return `<ul class="vfu-timeline">${value.map(row => `
        <li><span class="vfu-timeline-dot"></span><span>${escapeHtml(row.from ?? '시작')} → ${escapeHtml(row.to)}</span>
        <span class="vfu-note">${escapeHtml(fmtDateTime(row.at) ?? '')}</span></li>`).join('')}</ul>`;
    }
    case 'goals':
      return `<div class="vfu-chips">${value.map(goal => chip(goal.goalId)).join('')}</div>`;
    case 'approval':
      return `<span class="vfu-chip">${escapeHtml(value.status)}</span> <span class="vfu-note">${escapeHtml(value.id)}</span>`;
    case 'building':
      return `<span>${escapeHtml(value.name)}</span> <span class="vfu-note">${escapeHtml(value.department ?? '')} · 분류: ${escapeHtml(value.classifiedBy)}</span>`;
    case 'assignee':
      return `<button type="button" class="vfu-link" data-vfu-action="open-staff" data-staff-id="${escapeHtml(value.staffId)}">${escapeHtml(value.name)}</button>
        <span class="vfu-note">${escapeHtml(value.role)} · ${escapeHtml(value.department)}</span>`;
    case 'due':
      return `<span class="${value.overdue ? 'is-overdue' : ''}">${escapeHtml(fmtDateTime(value.dueAt) ?? '')}</span>${value.overdue ? ' <span class="vfu-note">마감 지남</span>' : ''}`;
    case 'priority':
      return chip(value.label, value.priority === 'urgent' ? 'danger' : value.priority === 'high' ? 'warn' : null);
    case 'description':
      return `<p class="vfu-desc">${escapeHtml(value)}</p>`;
    case 'title':
      return `<b>${escapeHtml(value)}</b>`;
    case 'id':
      return `<code>${escapeHtml(value)}</code>`;
    case 'status_task':
      return escapeHtml(value);
    default:
      if (typeof value === 'string' || typeof value === 'number') return escapeHtml(value);
      return `<code>${escapeHtml(JSON.stringify(value))}</code>`;
  }
}

function metricLabel(metric) {
  const labels = {
    published: '발행 글',
    channel_count: '연결 채널',
    tasks_done: '완료 업무',
    tasks_verified: '검증 업무',
    observed_balance: '관측 잔액',
    goals: '목표 수',
    measured_goals: '측정 목표',
    overall_progress: '전체 진행률',
    reading_finished: '완독 도서',
    study_minutes: '학습 시간',
    plans: '계획',
    evidence: '근거'
  };
  return labels[metric] ?? metric;
}

/** 결과물 — 내부 열람 우선, 불가하면 원본 링크, 권한 없는 문서는 링크만(공유 변경 없음). */
export function renderResults(list) {
  if (!Array.isArray(list) || list.length === 0) return `<span class="vfu-state" data-state="empty">결과물 없음</span>`;
  return `<ul class="vfu-results">${list.map(artifact => {
    const label = escapeHtml(artifact.label ?? artifact.ref ?? artifact.id ?? '결과물');
    const provider = escapeHtml(artifact.provider ?? artifact.kind ?? '');
    if (artifact.state === 'unavailable') {
      return `<li class="vfu-result is-unavailable"><span>${label}</span><span class="vfu-note">${escapeHtml(provider)} · 열람 불가</span></li>`;
    }
    if (artifact.href && artifact.external) {
      return `<li class="vfu-result"><a href="${escapeHtml(artifact.href)}" target="_blank" rel="noopener noreferrer">${label}</a><span class="vfu-note">${provider} · 원본 링크${artifact.visibility === 'private' ? ' · 권한 확인 필요' : ''}</span></li>`;
    }
    return `<li class="vfu-result"><button type="button" class="vfu-link" data-vfu-action="open-result" data-result-id="${escapeHtml(artifact.id ?? artifact.ref ?? label)}">${label}</button><span class="vfu-note">${provider}${artifact.visibility === 'private' ? ' · 권한 확인 필요' : ''}</span></li>`;
  }).join('')}</ul>`;
}

/* ---------------------------------------------------------------- *
 * 화면 조립
 * ---------------------------------------------------------------- */

export function renderItemList(view, menu = null) {
  const items = menu ? view.items.filter(entry => entry.menu === menu) : view.items;
  return `<dl class="vfu-items">${items.map(entry => `
    <div class="vfu-item" data-key="${escapeHtml(entry.key)}" data-state="${escapeHtml(entry.state)}">
      <dt>${escapeHtml(entry.label)}</dt>
      <dd>${renderValue(entry)}</dd>
    </div>`).join('')}</dl>`;
}

export function renderTabs(menus, activeId) {
  return `<nav class="vfu-tabs" role="tablist" aria-label="패널 메뉴">${menus.map(menu => `
    <button type="button" role="tab" aria-selected="${menu.id === activeId}" class="${menu.id === activeId ? 'is-on' : ''}"
      data-vfu-action="tab" data-menu="${escapeHtml(menu.id)}">${escapeHtml(menu.label)}</button>`).join('')}</nav>`;
}

export function renderHeader({ title, subtitle = null, layout, canBack = false }) {
  return `<header class="vfu-head">
    ${canBack ? '<button type="button" class="vfu-back" data-vfu-action="back" aria-label="이전 화면">←</button>' : ''}
    <div class="vfu-title"><b>${escapeHtml(title)}</b>${subtitle ? `<span>${escapeHtml(subtitle)}</span>` : ''}</div>
    <button type="button" class="vfu-close" data-vfu-action="close" aria-label="닫기 (3D로 돌아가기)">✕</button>
  </header>`;
}

export function renderPanel({ state, view, menu = null, body = null }) {
  const layout = state.layout ?? PANEL_LAYOUT.DESKTOP;
  const canBack = (state.depth ?? 1) > 1;
  const tabs = view?.menus ? renderTabs(view.menus, menu ?? view.menus[0]?.id) : '';
  const content = body ?? (view?.items ? renderItemList(view, menu) : '<p class="vfu-empty">표시할 내용이 없습니다.</p>');
  return `<section class="vfu-panel is-${escapeHtml(layout)}" data-layout="${escapeHtml(layout)}" data-kind="${escapeHtml(view?.kind ?? 'list')}"
    role="dialog" aria-modal="false" aria-label="${escapeHtml(view?.title ?? '업무 관리')}">
    ${renderHeader({ title: view?.title ?? '업무 관리', subtitle: view?.subtitle ?? null, layout, canBack })}
    ${tabs}
    <div class="vfu-body" data-vfu-scroll>${content}</div>
    <footer class="vfu-foot"><span>${escapeHtml(view?.flags?.officeConnected === false ? 'Office 미연결 — 값 없음' : '값 없음은 미연결·미확인으로 표시')}</span></footer>
  </section>`;
}

/** 건물·직원 목록(패널 첫 화면). */
export function renderList({ layout, title = '마을 업무 관리', buildings = [], staff = [] }) {
  return `<section class="vfu-panel is-${escapeHtml(layout)}" data-layout="${escapeHtml(layout)}" data-kind="list" role="dialog" aria-modal="false" aria-label="${escapeHtml(title)}">
    ${renderHeader({ title, layout })}
    <div class="vfu-body" data-vfu-scroll>
      <div class="vfu-group"><h3>건물 10</h3><ul class="vfu-list">${buildings.map(building => `
        <li><button type="button" data-vfu-action="open-building" data-building-id="${escapeHtml(building.id)}">
          <span class="vfu-dot" style="background:${escapeHtml(building.accent)}"></span>
          <span>${escapeHtml(building.name)}</span>
          <span class="vfu-note">${escapeHtml(building.zone)}</span>
        </button></li>`).join('')}</ul></div>
      <div class="vfu-group"><h3>직원 ${staff.length}</h3><ul class="vfu-list">${staff.map(person => `
        <li><button type="button" data-vfu-action="open-staff" data-staff-id="${escapeHtml(person.staffId)}">
          <span>${escapeHtml(person.name)}</span>
          <span class="vfu-note">${escapeHtml(person.role)} · ${escapeHtml(person.statusLabel)}</span>
        </button></li>`).join('')}</ul></div>
    </div>
    <footer class="vfu-foot"><span>건물·직원을 고르면 업무 상세와 결과물이 이 패널에서 이어집니다.</span></footer>
  </section>`;
}
