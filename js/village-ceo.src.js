/**
 * CEO WORKSPACE — 일정·마감·브리핑·직원 병목 계산 (순수 함수, 부수효과 없음)
 *
 * 데이터 원천은 기존 RTDB(/officeData·/messages)이며, 이 파일은 **계산만** 한다.
 *  - 외부 호출·저장·DOM 없음. 같은 입력이면 같은 출력(테스트 가능).
 *  - 확인할 수 없는 값은 만들지 않는다: 토큰 잔량·진행률·대기 시간 추정치를 새로 지어내지 않고
 *    `null` 로 두고 화면이 `— · 미확인` 으로 표시한다.
 *  - 직원이 **보고한 값**(agent_report)과 화면이 **실측한 값**(시각·건수 계산)을 구분해 표기한다.
 *  - 오래된 보고는 최신 상태로 간주하지 않는다(`stale`).
 */

export const KST = 'Asia/Seoul';

/* 8상태 — 대표님 지시(2026-12-01) 및 채티 7상태 + 휴식 중 */
export const CEO_STATUS = Object.freeze({
  WORKING: 'working',                       // 업무 진행 중
  QUOTA_EXHAUSTED: 'quota_exhausted',       // 토큰 소진
  WAITING_DEPENDENCY: 'waiting_dependency', // 다른 담당자 산출물 대기
  WAITING_APPROVAL: 'waiting_approval',     // 사용자 승인 대기
  TECH_ERROR: 'tech_error',                 // 기술 오류
  COMPLETED: 'completed',                   // 업무 완료
  RESTING: 'resting',                       // 휴식 중
  UNKNOWN: 'unknown'                        // 상태 미확인
});

export const CEO_STATUS_LABEL = Object.freeze({
  working: '업무 진행 중',
  quota_exhausted: '토큰 소진',
  waiting_dependency: '다른 담당자 산출물 대기',
  waiting_approval: '사용자 승인 대기',
  tech_error: '기술 오류',
  completed: '업무 완료',
  resting: '휴식 중',
  unknown: '상태 미확인'
});

export const CEO_STATUS_TONE = Object.freeze({
  working: 'ok',
  quota_exhausted: 'danger',
  waiting_dependency: 'warn',
  waiting_approval: 'warn',
  tech_error: 'danger',
  completed: 'muted',
  resting: 'muted',
  unknown: 'muted'
});

/*
 * 마감 업무 유형 6종 — 대표님 지시(2026-12-04, #14934)
 * 화면은 제목 앞에 `[뷰티]` 같은 태그를 붙이고, 유형별 색·필터를 쓴다.
 * 실제 RTDB 마감 레코드에는 kind/type/category 가 비어 있는 건이 많아(2026-12-04 실측 5건 전부 null),
 * 원본에 적힌 유형·계정/출처·플랫폼·담당자만 근거로 규칙 분류한다(AI 호출 없음).
 * 근거가 하나도 없을 때만 unknown(미분류)으로 남긴다 — 임의 추정 금지.
 */
export const DEADLINE_TYPE = Object.freeze({
  BEAUTY: 'beauty',
  LIVING: 'living',
  GROUP_BUY: 'groupbuy',
  AGENCY: 'agency',
  PONIQ: 'poniq',
  ETC: 'etc',
  UNKNOWN: 'unknown'
});

export const DEADLINE_KIND_LABEL = Object.freeze({
  beauty: '[뷰티]',
  living: '[리빙]',
  groupbuy: '[공구]',
  agency: '[대행]',
  poniq: '[포니크]',
  etc: '[기타]',
  unknown: '미분류'
});

/** 화면 색 구분용(유형 → 색). CSS 클래스 `t-<kind>` 와 같은 값을 쓴다. */
export const DEADLINE_KIND_COLOR = Object.freeze({
  beauty: '#C2476B',
  living: '#2E6FAD',
  groupbuy: '#B4630F',
  agency: '#4A5B8C',
  poniq: '#7A4FB5',
  etc: '#6A6A5E',
  unknown: '#8A8376'
});

/** 필터에 노출하는 유형 순서(미분류는 마지막). */
export const DEADLINE_KINDS = Object.freeze(['beauty', 'living', 'groupbuy', 'agency', 'poniq', 'etc']);

/*
 * 규칙 근거
 *  - 공구(공동구매)는 다른 축보다 먼저 본다: `세라젬 마스터 V7 2차`처럼 리빙과 공구가 함께 적힌 건은 [공구].
 *  - 포니크는 자체 브랜드라 이름이 적혀 있으면 그 축으로 본다(공구 표기가 함께 있으면 공구 우선).
 *  - 대행은 플랫폼이 아니라 '업무 성격' 표기(다원·브릿지웍스·블로그 대행·광고)로 판정한다.
 *  - 뷰티/리빙은 원본의 계정 표기(노트의 `리빙` 등)를 먼저 보고, 없으면 담당자(계정)로 가른다.
 */
const DL_RE_GROUP_BUY = /공동구매|공구|group_?buy/i;
const DL_RE_PONIQ = /포니크|poniq/i;
const DL_RE_AGENCY = /대행|다원|브릿지웍스|bridgeworks|dawon/;
const DL_RE_LIVING = /리빙|living|mirca1004|솔직한꼬미|푸드인플/;
const DL_RE_BEAUTY = /뷰티|beauty|xsangraalx|매력녀/;
const DL_RE_LIVING_OWNER = /꼬미|kkomi|kkoomi/i;
const DL_RE_BEAUTY_OWNER = /곰뎅|gomdeng/i;
const DL_RE_ETC = /기자단|정산|입금|유치원|키즈노트|개인\s*일정/;

export function classifyDeadlineType(deadline) {
  if (!deadline || typeof deadline !== 'object') return Object.freeze({ kind: 'unknown', source: 'missing', reason: null });

  /* 1) 원본 유형 필드가 우리 6종 키이거나 기존 한글 유형이면 그대로 쓴다. */
  const explicit = [deadline.type, deadline.category, deadline.kind].map(v => String(v || '').trim()).filter(Boolean);
  for (const v of explicit) {
    if (DEADLINE_KINDS.includes(v)) return Object.freeze({ kind: v, source: 'field', reason: `type:${v}` });
  }
  for (const v of explicit) {
    if (v === '공동구매') return Object.freeze({ kind: 'groupbuy', source: 'field', reason: 'kind:공동구매' });
    if (v === '광고') return Object.freeze({ kind: 'agency', source: 'field', reason: 'kind:광고' });
    if (v === '기자단') return Object.freeze({ kind: 'etc', source: 'field', reason: 'kind:기자단' });
    /* '체험단'은 업무 축이 아니라 업무 종류라서, 아래 계정/출처 규칙으로 축을 가른다. */
  }

  const owner = String(deadline.owner || '');
  const fields = [
    ['platform', deadline.platform],
    ['campaign', deadline.campaign],
    ['note', deadline.note],
    ['deliverable', deadline.deliverable],
    ...(Array.isArray(deadline.deliverables)
      ? deadline.deliverables.map(d => ['deliverable', d && (d.name || d.note)])
      : [])
  ];
  const find = (re) => {
    for (const [name, value] of fields) {
      const text = String(value || '');
      if (text && re.test(text)) return name;
    }
    return null;
  };

  let hit = find(DL_RE_GROUP_BUY);
  if (hit) return Object.freeze({ kind: 'groupbuy', source: 'derived', reason: `${hit}:공구` });
  hit = find(DL_RE_PONIQ);
  if (hit) return Object.freeze({ kind: 'poniq', source: 'derived', reason: `${hit}:포니크` });
  hit = find(DL_RE_AGENCY);
  if (hit) return Object.freeze({ kind: 'agency', source: 'derived', reason: `${hit}:대행` });
  hit = find(DL_RE_LIVING);
  if (hit) return Object.freeze({ kind: 'living', source: 'derived', reason: `${hit}:리빙` });
  hit = find(DL_RE_BEAUTY);
  if (hit) return Object.freeze({ kind: 'beauty', source: 'derived', reason: `${hit}:뷰티` });
  if (owner && DL_RE_LIVING_OWNER.test(owner)) return Object.freeze({ kind: 'living', source: 'derived', reason: `owner:${owner}` });
  if (owner && DL_RE_BEAUTY_OWNER.test(owner)) return Object.freeze({ kind: 'beauty', source: 'derived', reason: `owner:${owner}` });
  hit = find(DL_RE_ETC);
  if (hit) return Object.freeze({ kind: 'etc', source: 'derived', reason: `${hit}:기타` });

  /* 근거 없음 — 미분류. (due/id 만 있는 레코드도 여기로 온다) */
  return Object.freeze({ kind: 'unknown', source: 'missing', reason: null });
}

/** 증거 종류 — 화면에 `보고` / `실측` / `미확인` 배지로 표시한다. */
export const EVIDENCE = Object.freeze({ REPORT: 'report', MEASURED: 'measured', NONE: 'none', STALE: 'stale' });

const DEFAULT_STALE_MS = 6 * 60 * 60 * 1000;   // 직원 상태 보고 유효 시간
const LONG_WAIT_MS = 6 * 60 * 60 * 1000;       // 병목으로 보는 대기 시간
const ROUTINE_GRACE_MS = 10 * 60 * 1000;       // index.html 과 같은 규칙

/* ---------- 시각·날짜 ---------- */

export function kstToday(now = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: KST, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
  return parts; // YYYY-MM-DD
}

export function dayDiff(fromISO, toISO) {
  if (!fromISO || !toISO) return null;
  const a = Date.parse(`${fromISO}T00:00:00+09:00`);
  const b = Date.parse(`${toISO}T00:00:00+09:00`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86400000);
}

export function ddayLabel(d) {
  if (d === null || d === undefined) return '—';
  if (d === 0) return 'D-DAY';
  if (d > 0) return `D-${d}`;
  return `${Math.abs(d)}일 지남`;
}

/** 대표님 기준 3구간: D-DAY(0) / D-1~D-3 / D-4+ · 지난 것은 over */
export function ddayBucket(d) {
  if (d === null || d === undefined) return 'none';
  if (d < 0) return 'over';
  if (d === 0) return 'today';
  if (d <= 3) return 'soon';
  return 'later';
}

export function hoursSince(iso, now = Date.now()) {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.round((now - ms) / 3600000 * 10) / 10);
}

/* ---------- 마감 ---------- */

const CURRENT_MARK = /완료|done|completed|발행 완료|제출 완료/i;

export function isDeadlineDone(deadline) {
  if (!deadline) return false;
  if (deadline.completed === true) return true;
  const status = String(deadline.status || '');
  return CURRENT_MARK.test(status) && !/미완료|미발행|미제출/.test(status);
}

export function normalizeDeadline(deadline, todayISO) {
  if (!deadline || typeof deadline !== 'object') return null;
  const due = String(deadline.due || '').slice(0, 10) || null;
  const d = due ? dayDiff(todayISO, due) : null;
  const classified = classifyDeadlineType(deadline);
  const kind = classified.kind;
  const deliverables = Array.isArray(deadline.deliverables) ? deadline.deliverables.map(x => ({
    name: String(x.name || ''),
    publish: x.publish || null,
    submit: x.submit || null,
    note: x.note || null
  })) : null;
  return Object.freeze({
    id: String(deadline.id || `${deadline.campaign || ''}|${due || ''}`),
    campaign: String(deadline.campaign || ''),
    platform: String(deadline.platform || ''),
    owner: String(deadline.owner || ''),
    due,
    kind,
    kindLabel: DEADLINE_KIND_LABEL[kind],
    kindSource: classified.source,
    kindReason: classified.reason,
    dday: d,
    ddayLabel: ddayLabel(d),
    bucket: isDeadlineDone(deadline) ? 'done' : ddayBucket(d),
    done: isDeadlineDone(deadline),
    status: String(deadline.status || ''),
    deliverable: String(deadline.deliverable || ''),
    deliverables
  });
}

export function normalizeDeadlines(list, todayISO) {
  return (Array.isArray(list) ? list : [])
    .map(d => normalizeDeadline(d, todayISO))
    .filter(Boolean)
    .sort((a, b) => String(a.due || '9999').localeCompare(String(b.due || '9999')));
}

export function deadlineCounts(deadlines, todayISO) {
  const today = deadlines.filter(d => !d.done && d.dday === 0).length;
  const soon = deadlines.filter(d => !d.done && d.dday !== null && d.dday > 0 && d.dday <= 3).length;
  const over = deadlines.filter(d => !d.done && d.dday !== null && d.dday < 0).length;
  const open = deadlines.filter(d => !d.done).length;
  return { today, soon, over, open, total: deadlines.length };
}

/* ---------- 일정(주간) ---------- */

export function normalizeSchedule(rawSchedule, todayISO) {
  const days = Array.isArray(rawSchedule && rawSchedule.days) ? rawSchedule.days : [];
  const out = days.map(day => {
    /* 실데이터는 일정 없는 날 `events` 키가 없다 → Array.isArray 방어 */
    const events = Array.isArray(day.events) ? day.events : [];
    return {
      date: String(day.date || ''),
      dow: String(day.dow || ''),
      isToday: String(day.date || '') === todayISO,
      events: events.map(ev => ({
        id: String(ev.id || `${day.date}|${ev.short || ev.summary || ''}`),
        summary: String(ev.summary || ''),
        short: String(ev.short || ev.summary || ''),
        time: String(ev.time || ''),
        allDay: ev.allDay === true,
        source: 'calendar'
      }))
    };
  });
  const generatedAt = (rawSchedule && rawSchedule.generatedAt) || null;
  return {
    window: (rawSchedule && rawSchedule.window) || null,
    days: out,
    eventCount: out.reduce((n, d) => n + d.events.length, 0),
    generatedAt
  };
}

/**
 * 일정에 마감을 **화면에서 합성**해 얹는다. 캘린더에는 아무것도 쓰지 않는다(중복 등록 불가).
 * 숨김 키는 index.html 규칙과 같은 모양(`ev|날짜|ID`)을 쓰고, 파생 마감은 `due|` 접두로 분리한다.
 */
export function mergeDeadlinesIntoSchedule(schedule, deadlines) {
  const byDate = new Map(deadlines.filter(d => !d.done && d.due).map(d => [d.due, []]));
  for (const d of deadlines) {
    if (d.done || !d.due) continue;
    byDate.get(d.due).push(d);
  }
  const days = schedule.days.map(day => {
    const dueItems = byDate.get(day.date) || [];
    return {
      ...day,
      deadlineCount: dueItems.length,
      deadlines: dueItems.map(d => ({ id: d.id, label: `${d.campaign} 마감`, ddayLabel: d.ddayLabel, bucket: d.bucket, kind: d.kindLabel }))
    };
  });
  return { ...schedule, days };
}

export function scheduleKey(date, id) { return `ev|${date}|${id}`; }
export function deadlineKey(date, id) { return `due|${date}|${id}`; }

export function visibleSchedule(schedule, hiddenKeys = []) {
  const hidden = new Set(hiddenKeys);
  return {
    ...schedule,
    days: schedule.days.map(day => {
      const events = day.events.filter(ev => !hidden.has(scheduleKey(day.date, ev.id)));
      const deadlines = (day.deadlines || []).filter(d => !hidden.has(deadlineKey(day.date, d.id)));
      return { ...day, events, deadlines, deadlineCount: deadlines.length };
    })
  };
}

/* ---------- 브리핑 ---------- */

export function crowdedDay(schedule) {
  const today = schedule.days.find(d => d.isToday);
  if (!today) return false;
  return today.events.length >= 3 && (today.deadlineCount || 0) >= 2;
}

export function ceoBriefing({ schedule, deadlines, approvals, blockers, freshness, bottlenecks }, now = Date.now()) {
  const counts = deadlineCounts(deadlines, kstToday(now));
  const pendingApprovals = Array.isArray(approvals) ? approvals.filter(a => a.status === 'pending').length : null;
  const openBlockers = Array.isArray(blockers) ? blockers.filter(b => b.type !== 'policy').length : null;
  const today = schedule.days.find(d => d.isToday);
  return {
    lines: [
      { key: 'todayEvents', label: '오늘 일정', value: today ? `${today.events.length}건` : '—', tone: 'neutral' },
      { key: 'dueSoon', label: 'D-3 이내 마감', value: `${counts.soon + counts.today}건`, tone: counts.today ? 'danger' : counts.soon ? 'warn' : 'neutral' },
      { key: 'approvals', label: '승인 대기', value: pendingApprovals === null ? '—' : `${pendingApprovals}건`, tone: pendingApprovals ? 'warn' : 'neutral' },
      { key: 'blockers', label: '막힘 · 오류', value: openBlockers === null ? '—' : `${openBlockers}건`, tone: openBlockers ? 'danger' : 'neutral' },
      { key: 'bottlenecks', label: '직원 병목', value: bottlenecks ? `${bottlenecks.items.length}건` : '—', tone: bottlenecks && bottlenecks.items.length ? 'warn' : 'neutral' }
    ],
    counts: { ...counts, pendingApprovals, openBlockers },
    crowded: crowdedDay(schedule),
    freshness: freshness || null
  };
}

/* ---------- 직원 상태·병목 ---------- */

const TERMINAL = new Set(['completed', 'cancelled']);

// Only unambiguous activity labels may enter the existing report branches.
const KOREAN_ACTIVITY = new Map([
  ['업무 중', 'working'], ['작업 중', 'working'], ['진행 중', 'working'], ['업무 진행 중', 'working'],
  ['검토 중', 'reviewing'], ['협업 중', 'meeting'], ['회의 중', 'meeting'],
  ['휴식 중', 'resting'], ['업무 대기', 'idle']
]);

function normalizeReportedActivity(value, reportedAt, now, staleMs) {
  if (!KOREAN_ACTIVITY.has(value)) return value;
  const elapsed = now - Date.parse(reportedAt);
  return elapsed >= 0 && elapsed <= staleMs ? KOREAN_ACTIVITY.get(value) : null;
}

function staffTasks(tasks, staffId) {
  return (tasks || []).filter(t => t.assigneeId === staffId);
}

function reportAge(agent, now) {
  const iso = agent && (agent.reportedAt || agent.lastReportedAt);
  const hours = hoursSince(iso, now);
  return { iso: iso || null, hours };
}

/**
 * 직원 8상태. **추정 금지** 원칙:
 *  - 토큰 소진은 담당자 보고(quota_status)일 때만
 *  - 산출물 대기는 명시적 의존(waitingOn)이 있을 때만
 *  - 승인 대기는 그 직원 업무에 걸린 pending 승인이 있을 때만
 *  - 보고가 오래되면 `unknown` + stale
 */
export function staffState({ agent, tasks, approvals, blockers, now = Date.now(), staleMs = DEFAULT_STALE_MS }) {
  const staffId = agent.id;
  const mine = staffTasks(tasks, staffId);
  const active = mine.filter(t => !TERMINAL.has(t.status));
  const age = reportAge(agent, now);
  const reported = normalizeReportedActivity(agent.reportedStatus || agent.status || null, age.iso, now, staleMs);
  const stale = age.hours !== null && age.hours * 3600000 > staleMs;

  const myApprovals = (approvals || []).filter(a => {
    if (a.status !== 'pending') return false;
    if (a.staffId && a.staffId === staffId) return true;
    const task = (tasks || []).find(t => t.id === a.taskId);
    return task && task.assigneeId === staffId;
  });
  const myBlockers = (blockers || []).filter(b => b.owner === staffId && b.type !== 'policy');
  const waitingOn = active.map(t => t.waitingOn).find(Boolean) || null;

  let state = CEO_STATUS.UNKNOWN;
  let evidence = EVIDENCE.NONE;
  let cause = null;

  if (agent.quotaStatus === 'exhausted') {
    state = CEO_STATUS.QUOTA_EXHAUSTED;
    evidence = EVIDENCE.REPORT;
    cause = agent.quotaLabel || '담당자 보고: 토큰 소진';
  } else if (myBlockers.length) {
    state = CEO_STATUS.TECH_ERROR;
    evidence = EVIDENCE.MEASURED;
    cause = myBlockers[0].title || myBlockers[0].text || '막힘 신호';
  } else if (myApprovals.length) {
    state = CEO_STATUS.WAITING_APPROVAL;
    evidence = EVIDENCE.MEASURED;
    cause = myApprovals[0].title || '승인 대기 항목';
  } else if (waitingOn) {
    state = CEO_STATUS.WAITING_DEPENDENCY;
    evidence = EVIDENCE.MEASURED;
    cause = `${waitingOn} 산출물 대기`;
  } else if (reported === 'resting' || reported === 'idle') {
    state = CEO_STATUS.RESTING;
    evidence = age.hours === null ? EVIDENCE.NONE : EVIDENCE.REPORT;
    cause = reported === 'resting' ? '휴식 보고' : '대기 보고';
  } else if (active.length) {
    const blockedTask = active.find(t => t.status === 'blocked');
    if (blockedTask) {
      /* 중단됐는데 누구를 기다리는지 모를 때: 추정하지 않고 미확인으로 둔다 */
      state = CEO_STATUS.UNKNOWN;
      evidence = EVIDENCE.NONE;
      cause = '중단됨 · 대기 상대 미확인';
    } else {
      state = CEO_STATUS.WORKING;
      /* 업무 상태는 화면이 실제 업무 스토어에서 읽은 값(실측)이다. 보고 나이는 따로 표시한다. */
      evidence = EVIDENCE.MEASURED;
      cause = active[0].title || '진행 중 업무';
    }
  } else if (reported === 'working' || reported === 'reviewing' || reported === 'meeting') {
    /* 업무가 스토어에 등록되지 않았어도 담당자가 '진행 중'이라고 보고했으면 그대로 표시한다 */
    state = CEO_STATUS.WORKING;
    evidence = age.hours === null ? EVIDENCE.NONE : (stale ? EVIDENCE.STALE : EVIDENCE.REPORT);
    cause = `보고: ${reported}`;
  } else if (mine.some(t => t.completedAt && dayDiff(String(t.completedAt).slice(0, 10), kstToday(now)) === 0)) {
    state = CEO_STATUS.COMPLETED;
    evidence = EVIDENCE.MEASURED;
    cause = '오늘 완료';
  }

  if (stale && evidence !== EVIDENCE.MEASURED) evidence = EVIDENCE.STALE;

  return Object.freeze({
    staffId,
    name: agent.name || staffId,
    state,
    stateLabel: CEO_STATUS_LABEL[state],
    tone: CEO_STATUS_TONE[state],
    evidence,
    evidenceLabel: evidence === EVIDENCE.REPORT ? '보고' : evidence === EVIDENCE.MEASURED ? '실측' : evidence === EVIDENCE.STALE ? '오래된 보고' : '미확인',
    cause,
    activeTaskCount: active.length,
    activeTask: active[0] ? { id: active[0].id, title: active[0].title, status: active[0].status, startedAt: active[0].startedAt || null } : null,
    waitingOn,
    sinceHours: waitingOn && active[0] && active[0].blockedAt ? hoursSince(active[0].blockedAt, now) : null,
    lastReportedAt: age.iso,
    lastReportHours: age.hours,
    stale,
    quota: {
      status: agent.quotaStatus || 'unknown',
      label: agent.quotaLabel || null,
      /* 실제 토큰 잔량은 조회할 수 없다 → 값 대신 상태만 */
      tokenBalance: null,
      note: agent.quotaStatus ? '담당자 보고 기준' : '보고 없음'
    }
  });
}

export function staffBoard({ agents, tasks, approvals, blockers, now = Date.now(), staleMs = DEFAULT_STALE_MS }) {
  return (agents || []).map(agent => staffState({ agent, tasks, approvals, blockers, now, staleMs }));
}

/** 대기 시간이 길거나, 서로 기다리거나, 토큰이 소진된 직원을 병목으로 모은다. */
export function detectBottlenecks(board, { tasks, longWaitMs = LONG_WAIT_MS } = {}) {
  const items = [];
  const byId = new Map(board.map(s => [s.staffId, s]));

  for (const s of board) {
    if (s.state === CEO_STATUS.QUOTA_EXHAUSTED) {
      const candidates = board.filter(o => o.staffId !== s.staffId && o.state === CEO_STATUS.WORKING && o.activeTaskCount <= 1);
      items.push({
        staffId: s.staffId,
        name: s.name,
        cause: '토큰 소진',
        detail: s.cause,
        waitingMs: null,
        kind: 'quota',
        suggestion: candidates.length
          ? `${candidates[0].name}에게 인계 제안 (승인 후 실행)`
          : '인계 가능한 직원 없음 · 업무 보류',
        handoffCandidate: candidates.length ? candidates[0].staffId : null
      });
      continue;
    }
    if (s.state === CEO_STATUS.WAITING_DEPENDENCY && s.waitingOn) {
      items.push({
        staffId: s.staffId,
        name: s.name,
        cause: '다른 담당자 산출물 대기',
        detail: s.cause,
        waitingMs: s.sinceHours === null ? null : s.sinceHours * 3600000,
        kind: 'dependency',
        suggestion: independentWork(tasks, s.staffId),
        handoffCandidate: null
      });
      continue;
    }
    if (s.state === CEO_STATUS.WAITING_APPROVAL) {
      items.push({
        staffId: s.staffId,
        name: s.name,
        cause: '사용자 승인 대기',
        detail: s.cause,
        waitingMs: s.sinceHours === null ? null : s.sinceHours * 3600000,
        kind: 'approval',
        suggestion: '대표님 승인 필요 · 승인 후 자동 재개',
        handoffCandidate: null
      });
      continue;
    }
    if (s.state === CEO_STATUS.TECH_ERROR) {
      items.push({
        staffId: s.staffId,
        name: s.name,
        cause: '기술 오류',
        detail: s.cause,
        waitingMs: null,
        kind: 'error',
        suggestion: '오류 원인 확인 필요',
        handoffCandidate: null
      });
    }
  }

  /* 장시간 대기: 위 항목 중 6시간 초과 */
  for (const item of items) {
    item.longWait = item.waitingMs !== null && item.waitingMs >= longWaitMs;
  }

  /* 순환 대기: A가 B를, B가 A를 기다리는 경우 */
  const cycles = [];
  for (const s of board) {
    if (!s.waitingOn) continue;
    const other = byId.get(s.waitingOn);
    if (other && other.waitingOn === s.staffId) {
      const key = [s.staffId, other.staffId].sort().join('|');
      if (!cycles.some(c => c.key === key)) {
        cycles.push({ key, staffIds: [s.staffId, other.staffId], label: `${s.name} ↔ ${other.name} 순환 대기` });
      }
    }
  }

  return Object.freeze({ items: Object.freeze(items), cycles: Object.freeze(cycles), count: items.length + cycles.length });
}

function independentWork(tasks, staffId) {
  const ready = (tasks || []).filter(t => t.assigneeId === staffId && t.status === 'ready');
  if (!ready.length) return '대기 해소 때까지 독립 업무 없음';
  return `독립 업무 제안: ${ready[0].title}`;
}

/* ---------- 통합 수신함 ---------- */

export const INBOX_SOURCE = Object.freeze({
  approval: { label: '승인', tone: 'warn' },
  blocker: { label: '오류', tone: 'danger' },
  message: { label: '직원 메시지', tone: 'ok' },
  notification: { label: '알림', tone: 'muted' }
});

/**
 * 수신함은 **새 저장소를 만들지 않는다** — 이미 있는 4개 채널의 뷰다.
 * 승인은 여전히 '문구 복사'이며 이 화면에서 실행하지 않는다.
 */
export function buildInbox({ approvals, blockers, notifications, messages, nameOf = (x) => x } = {}) {
  const items = [];
  for (const a of approvals || []) {
    if (a.status !== 'pending') continue;
    items.push({
      id: `approval:${a.id}`,
      source: 'approval',
      sourceLabel: INBOX_SOURCE.approval.label,
      title: a.title || '승인 요청',
      from: nameOf(a.requestedBy || a.owner || ''),
      detail: a.ask || a.kind || '',
      due: a.due || null,
      createdAt: a.createdAt || null,
      action: 'index.html 승인함에서 확인 · 문구 복사'
    });
  }
  for (const b of blockers || []) {
    if (b.type === 'policy') continue;
    items.push({
      id: `blocker:${b.id || b.title}`,
      source: 'blocker',
      sourceLabel: INBOX_SOURCE.blocker.label,
      title: b.title || b.text || '막힘 신호',
      from: nameOf(b.owner || ''),
      detail: b.note || b.text || '',
      due: null,
      createdAt: b.at || null,
      action: '원인 확인'
    });
  }
  for (const m of messages || []) {
    items.push({
      id: `message:${m.id}`,
      source: 'message',
      sourceLabel: INBOX_SOURCE.message.label,
      title: String(m.text || '').slice(0, 60) || '메시지',
      from: nameOf(m.senderId || m.sender || ''),
      detail: m.status ? `상태 ${m.status}` : '',
      due: null,
      createdAt: m.createdAtISO || null,
      action: m.status === 'answered' ? '답변 완료' : '답변 필요'
    });
  }
  for (const n of notifications || []) {
    if (n.resolvedAt) continue;
    items.push({
      id: `notification:${n.id}`,
      source: 'notification',
      sourceLabel: INBOX_SOURCE.notification.label,
      title: n.title || '알림',
      from: nameOf(n.staffId || ''),
      detail: n.message || '',
      due: null,
      createdAt: n.createdAt || null,
      action: n.readAt ? '확인함' : '확인 필요'
    });
  }
  return Object.freeze({ items: Object.freeze(items), count: items.length });
}

/* ---------- 저장 구조 ---------- */

/**
 * `/officeData` 는 자동화가 PUT 전체 교체하므로 사용자 생성 데이터를 그 아래 두지 않는다.
 * `/village` 는 **설계만** 승인됐고 규칙 반영·쓰기 활성화는 대표님 승인 전이다.
 */
export function villageStorePlan() {
  return Object.freeze({
    path: '/village',
    writeEnabled: false,
    readOnly: '/officeData',
    collections: Object.freeze({
      tasks: '/village/tasks/{id}',
      ideas: '/village/ideas/{id}',
      notes: '/village/notes/{id}',
      meta: '/village/meta'
    }),
    note: '규칙 반영·쓰기 활성화는 대표님 승인 후. 그 전에는 이 화면이 아무것도 쓰지 않는다.'
  });
}
