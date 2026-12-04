/*!
 * AI Village — 통합 알림센터 v2 (수집 · 읽음/숨김 상태 · 연결)
 *
 * 대표님 지시(-P8-x74ji3t7HNQ6rEEi) 구현. 이 파일은 계산·저장만 하고 DOM 은 건드리지 않습니다
 * (화면은 village.html 이 그리고, 여기 함수는 Node 에서 그대로 테스트합니다).
 *
 * 원칙
 *  1. **새 알림 저장소를 만들지 않습니다.** 알림은 이미 있는 `/officeData`
 *     (승인 요청·마감·막힘)과 기존 대화방 상태(`/messages` 의 마지막 메시지 시각)에서 모읍니다.
 *  2. 읽음·숨김 상태만 `/officeData/notificationState/{key}` 에 **한 건씩 작게** PATCH 합니다.
 *     - Firebase 규칙에서 이 노드의 쓰기가 허용되기 전에는 이 기기(localStorage)에만 저장하고
 *       화면에 그 사실을 적습니다(값을 숨기거나 가짜로 만들지 않습니다).
 *     - `/officeData` 는 자동화가 통째로 PUT 교체하므로, 이 노드는 업로더가 보존해야 합니다
 *       (docs/notification-center.md · scripts/push_rtdb.py 참고).
 *  3. 확인할 수 없는 값은 만들지 않습니다: 생성 시각이 없는 승인·마감은 `시각 미기록` 으로 두고,
 *     링크가 확실하지 않으면 `연동 대기` 로 남깁니다.
 *  4. 트래픽: 폴링하지 않습니다. 상태는 화면을 열 때 한 번(작은 노드)만 읽고, 행동할 때만 씁니다.
 *     (2026-12-04 Firebase 무료 다운로드 한도 초과 대응 — docs/p0-firebase-quota-2026-12-04.md)
 */

export const NOTIF_VERSION = 'notif-v2';
export const KST = 'Asia/Seoul';
/** 읽음·숨김 상태 — 기존 `/officeData` 아래, 화면이 쓰는 유일한 노드. */
export const NOTIF_STATE_PATH = '/officeData/notificationState';
export const OFFICE_DB_URL = 'https://gomdeng-pickle-office-default-rtdb.asia-southeast1.firebasedatabase.app';
export const NOTIF_LOCAL_KEY = 'pav.notifState.v2';
/** 대화방 '읽음' 기준 시각 — 실시간 지시 모듈(js/village-final.js)과 같은 키를 씁니다. */
export const CHAT_SEEN_KEY = 'pickle.village.chat.seenAt';
export const STATE_SCHEMA = 1;
export const STATE_ENTRY_LIMIT = 80;

/* ---------- 분류 ---------- */

export const CATEGORY = Object.freeze({
  approval: Object.freeze({ label: '승인', mark: '◻', tab: 'approve' }),
  deadline: Object.freeze({ label: '마감', mark: '◷', tab: 'deadlines' }),
  report: Object.freeze({ label: '업무 보고', mark: '✓', tab: 'notifications' }),
  message: Object.freeze({ label: '직원 메시지', mark: '✉', tab: 'notifications' }),
  error: Object.freeze({ label: '오류', mark: '!', tab: 'notifications' }),
  system: Object.freeze({ label: '시스템', mark: '·', tab: 'notifications' }),
  task: Object.freeze({ label: '업무', mark: '▤', tab: 'notifications' })
});

export const PRIORITY_RANK = Object.freeze({ urgent: 0, high: 1, normal: 2, low: 3 });

/** 연결 대상 종류 — 화면이 이 값으로 이동 방법을 고릅니다. */
export const TARGET = Object.freeze({
  APPROVAL: 'approval',      // 승인 요청 탭(결재 화면)
  DEADLINE: 'deadline',      // 마감 센터
  SHEET: 'sheet',            // 구글시트(외부에서 처리)
  CHAT: 'chat',              // 실시간 지시 대화방
  BUILDING: 'building',      // 마을 건물 정보 패널
  TASK: 'task',              // 업무 상세(아직 없음 → 연동 대기)
  GITHUB: 'github',          // GitHub Issue
  NONE: 'none'               // 연결 대상 없음 → 연동 대기
});

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const pad2 = (n) => String(n).padStart(2, '0');

/* ---------- KST 시각 ---------- */

function toDate(value) {
  if (value == null) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const text = String(value);
  const d = new Date(text);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** KST 기준 연·월·일 (YYYY-MM-DD). */
export function kstYmd(value) {
  const d = toDate(value);
  if (!d) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: KST, year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(d);
  const pick = (t) => (parts.find((x) => x.type === t) || {}).value || '';
  return `${pick('year')}-${pick('month')}-${pick('day')}`;
}

/** KST 기준 시:분 (HH:MM). */
export function kstHm(value) {
  const d = toDate(value);
  if (!d) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: KST, hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(d);
  const pick = (t) => (parts.find((x) => x.type === t) || {}).value || '';
  const hh = pick('hour') === '24' ? '00' : pick('hour');
  return `${hh}:${pick('minute')}`;
}

/** YYYY-MM-DD 의 요일(한 글자) — 날짜만 있는 값은 KST 달력 기준으로 읽습니다. */
export function kstDow(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(String(ymd))) return '';
  const t = Date.parse(`${ymd}T00:00:00Z`);
  if (!Number.isFinite(t)) return '';
  return WEEK[new Date(t).getUTCDay()] || '';
}

/** `12.04 (금) 21:10` — 날짜와 시각을 함께 표시합니다. */
export function kstStamp(value, { dateOnly = false } = {}) {
  const ymd = kstYmd(value);
  if (!ymd) return '시각 미확인';
  const hm = kstHm(value);
  const head = `${ymd.slice(5, 7)}.${ymd.slice(8, 10)} (${kstDow(ymd)})`;
  if (dateOnly) return head;
  return hm ? `${head} ${hm}` : head;
}

/** `12.04 (금)` — 날짜만 있는 값(마감일 등). */
export function kstDayStamp(ymd) {
  const text = String(ymd || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return '날짜 미기재';
  return `${text.slice(5, 7)}.${text.slice(8, 10)} (${kstDow(text)})`;
}

/**
 * 통합 수신함 등에서 이미 KST 로 포맷된 문자열(`12.04 08:12`)을 되돌려 정렬에 씁니다.
 * 합성 데모 스냅샷이 라벨만 주기 때문이며, 값이 아니면 null 입니다(추측해서 만들지 않음).
 */
export function parseKstLabel(label, now = Date.now()) {
  const m = String(label || '').match(/^(\d{1,2})\.(\d{1,2})\s+(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const baseYear = Number(kstYmd(now).slice(0, 4));
  const month = Number(m[1]);
  const day = Number(m[2]);
  const year = month > Number(kstYmd(now).slice(5, 7)) ? baseYear - 1 : baseYear;
  const iso = `${year}-${pad2(month)}-${pad2(day)}T${pad2(Number(m[3]))}:${m[4]}:00+09:00`;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/* ---------- 키(중복 방지) ---------- */

/** 짧고 안정된 해시 — 같은 업무는 언제나 같은 키가 됩니다(Firebase 키에 못 쓰는 문자 제거). */
export function stableKey(prefix, identity) {
  const text = String(identity == null ? '' : identity);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    h1 = (h1 ^ c) >>> 0;
    h1 = (h1 * 16777619) >>> 0;
    h2 = (h2 + c * (i + 3)) >>> 0;
  }
  const head = (h1.toString(36) + h2.toString(36)).slice(0, 10);
  const slug = text.replace(/[^0-9A-Za-z가-힣]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 18);
  return `${prefix}-${slug ? slug + '-' : ''}${head}`;
}

/* ---------- 구글시트 링크 ---------- */

const SHEET_KEYWORDS = Object.freeze({
  beauty: ['뷰티'],
  living: ['리빙'],
  health: ['생건', '생활건강', '건강'],
  blog_ops: ['블로그 운영', '운영 현황']
});

function sheetHref(id, gid) {
  if (!id) return null;
  const base = `https://docs.google.com/spreadsheets/d/${id}/edit`;
  return gid == null || gid === '' ? base : `${base}#gid=${gid}`;
}

/**
 * 알림 문구에서 시트·탭을 찾아냅니다. 확실할 때만 링크를 만들고, 아니면 null.
 *  ① `1. 제품` 처럼 백틱 안의 탭 이름이 시트 탭과 정확히 같으면 그 탭으로
 *  ② 시트 이름 키워드(뷰티·리빙·생건…)가 문구에 하나만 나오면 그 시트로
 */
export function resolveSheetLink(text, sheets) {
  const body = String(text || '');
  if (!body || !sheets || typeof sheets !== 'object') return null;
  const list = Object.entries(sheets)
    .map(([key, sheet]) => ({
      key,
      id: sheet && sheet.id,
      label: (sheet && sheet.label) || key,
      tabs: Array.isArray(sheet && sheet.tabs) ? sheet.tabs : []
    }))
    .filter((s) => Boolean(s.id));

  const tabLink = (sheet, tab) => ({
    kind: TARGET.SHEET,
    href: sheetHref(sheet.id, tab ? tab.gid : null),
    label: tab ? `${sheet.label} · ${tab.name}` : sheet.label,
    sheetKey: sheet.key
  });

  /* ① 백틱으로 감싼 탭 이름(`1. 제품`)이 시트 탭과 정확히 같고 한 곳뿐이면 그 탭으로. */
  const backticked = [...body.matchAll(/`([^`]{2,40})`/g)].map((m) => m[1].trim());
  for (const token of backticked) {
    const hits = [];
    for (const sheet of list) {
      for (const tab of sheet.tabs) {
        if (tab && String(tab.name).trim() === token) hits.push({ sheet, tab });
      }
    }
    if (hits.length === 1) return tabLink(hits[0].sheet, hits[0].tab);
  }

  /* ② 시트 이름 키워드가 문구에 하나만 나오면 그 시트 — 탭 이름도 함께 나오면 그 탭으로. */
  const matched = list.filter((sheet) =>
    (SHEET_KEYWORDS[sheet.key] || []).some((word) => body.includes(word))
  );
  if (matched.length === 1) {
    const sheet = matched[0];
    const tabHere = sheet.tabs.find((tab) => tab && String(tab.name).trim().length >= 3 && body.includes(String(tab.name).trim()));
    return tabLink(sheet, tabHere || null);
  }

  /* ③ 키워드가 없으면, 여러 시트에 걸쳐 유일한 탭 이름이 문구에 있을 때만 그 탭으로. */
  const uniqueTabs = [];
  for (const sheet of list) {
    for (const tab of sheet.tabs) {
      const name = String((tab && tab.name) || '').trim();
      if (name.length < 3 || !body.includes(name)) continue;
      uniqueTabs.push({ sheet, tab });
    }
  }
  const byName = uniqueTabs.reduce((acc, row) => {
    const name = String(row.tab.name).trim();
    acc[name] = (acc[name] || 0) + 1;
    return acc;
  }, {});
  const onlyOne = uniqueTabs.filter((row) => byName[String(row.tab.name).trim()] === 1);
  if (onlyOne.length === 1) return tabLink(onlyOne[0].sheet, onlyOne[0].tab);
  return null;
}

/* ---------- 알림 수집 ---------- */

function clean(text) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
}

function joinDetail(parts) {
  return parts.map(clean).filter(Boolean).join(' · ');
}

/**
 * 화면이 들고 있는 데이터에서 알림 목록을 만듭니다(부수효과 없음).
 *
 * @param {object}   o
 * @param {object}   o.view          ceoApi().officeData() — 승인·마감·막힘·시트 링크
 * @param {object}   o.demoSnapshot  sysApi().officeSnapshot() — 합성 데모 알림(없으면 null)
 * @param {object}   o.chat          { messages:[{id,senderId,text,status,createdAt,replyTo}], seenAt }
 * @param {object}   o.lastMeta      { lastMessageAt, lastSender }
 * @param {function} o.nameOf        계약 직원 id → 이름
 * @param {number}   o.now
 */
export function buildNotifications({
  view = null,
  demoSnapshot = null,
  chat = null,
  lastMeta = null,
  nameOf = (id) => id,
  now = Date.now()
} = {}) {
  const out = [];
  const sheets = view && view.sheets ? view.sheets : null;
  /* 생성 시각도 마감일도 없는 항목은 '자료 갱신 시각'을 기준으로 삼습니다(값을 만들지 않음 — 화면에 '자료 기준'으로 적습니다). */
  const freshnessAt = (view && view.freshness && view.freshness.at) || null;
  const baseTarget = (kind, label) => ({ kind, label, href: null });

  /* 1) 승인 요청 — 처리(승인/반려)되면 목록에서 사라지므로 활성 알림은 대기 건만 남습니다. */
  for (const a of (view && view.approvals) || []) {
    const title = clean(a.title) || '승인 요청';
    const kind = clean(a.kind);
    const sheet = resolveSheetLink(`${title} ${a.ask || ''}`, sheets);
    const pending = a.status == null ? true : String(a.status) === 'pending';
    const atISO = a.createdAt || null;
    const dueDate = a.due ? String(a.due).slice(0, 10) : null;
    const approx = !atISO && !dueDate && Boolean(freshnessAt);
    out.push({
      key: stableKey('ap', `${kind}|${title}`),
      category: 'approval',
      title,
      detail: joinDetail([a.ask, a.owner ? `담당 ${a.owner}` : '', kind]),
      from: clean(a.owner),
      staffId: a.staffId || null,
      atISO: approx ? freshnessAt : atISO,
      dueDate,
      timeKnown: Boolean(atISO),
      timeApprox: approx,
      priority: /마감|긴급/.test(kind) ? 'high' : 'normal',
      active: pending,
      completed: !pending,
      completionLabel: pending ? '' : '처리됨',
      /* 승인은 결재 화면(승인 탭)으로 보내고, 시트는 상세에서 함께 열 수 있게 둡니다. */
      target: baseTarget(TARGET.APPROVAL, '승인 요청'),
      external: sheet
    });
  }

  /* 2) 마감 — 오늘·D-3 이내·지난 미완료만 알립니다(먼 마감은 마감 센터에서 확인). */
  for (const d of (view && view.deadlines) || []) {
    const campaign = clean(d.campaign) || '마감';
    const done = d.done === true || d.bucket === 'done';
    const near = d.bucket === 'today' || d.bucket === 'soon' || d.bucket === 'over';
    if (!done && !near) continue;
    const sheet = resolveSheetLink(campaign, sheets);
    out.push({
      key: stableKey('dl', `${d.id || campaign}|${d.due || ''}`),
      category: 'deadline',
      title: campaign,
      detail: joinDetail([
        d.platform, d.status, d.deliverable,
        d.ddayLabel && !done ? d.ddayLabel : ''
      ]),
      from: clean(d.owner),
      staffId: null,
      atISO: null,
      dueDate: d.due ? String(d.due).slice(0, 10) : null,
      timeKnown: false,
      priority: done ? 'low' : d.bucket === 'over' ? 'urgent' : d.bucket === 'today' ? 'high' : 'normal',
      active: !done,
      completed: done,
      completionLabel: done ? '완료' : '',
      target: sheet || baseTarget(TARGET.DEADLINE, '마감 센터'),
      external: sheet
    });
  }

  /* 3) 막힘(오류) — 정책 확인 항목은 알림으로 만들지 않습니다(막힘 건수에서도 제외). */
  for (const b of (view && view.blockers) || []) {
    if (b && b.type === 'policy') continue;
    const title = clean(b.title || b.text) || '막힘 신호';
    out.push({
      key: stableKey('er', b.id || title),
      category: 'error',
      title,
      detail: joinDetail([b.note || b.text, b.owner ? `담당 ${b.owner}` : '']),
      from: clean(b.owner),
      staffId: null,
      atISO: b.at || null,
      dueDate: null,
      timeKnown: Boolean(b.at),
      priority: b.tone === 'danger' ? 'urgent' : 'high',
      active: true,
      completed: false,
      completionLabel: '',
      target: b.buildingId ? { kind: TARGET.BUILDING, label: '건물 정보', href: null, id: b.buildingId } : baseTarget(TARGET.NONE, '연동 대기')
    });
  }

  /* 4) 합성 데모 알림(Office 모듈) — 실제 화면에서는 나오지 않습니다. */
  for (const n of (demoSnapshot && demoSnapshot.notifications) || []) {
    const resolved = Boolean(n.resolvedAt);
    const atISO = n.createdAtISO || parseKstLabel(n.createdAt, now);
    out.push({
      key: stableKey('sn', n.id || `${n.title}|${n.createdAt}`),
      category: n.type === 'task_completed' ? 'task' : n.type === 'approval_request' ? 'approval' : n.type === 'task_overdue' ? 'deadline' : 'system',
      title: clean(n.title) || '알림',
      detail: clean(n.message),
      from: n.staffId ? nameOf(n.staffId) : '',
      staffId: n.staffId || null,
      atISO,
      dueDate: null,
      timeKnown: Boolean(atISO),
      priority: n.priority === 'urgent' || n.priority === 'high' ? 'high' : 'normal',
      active: !resolved && !n.readAtResolved,
      completed: resolved,
      completionLabel: resolved ? '해소' : '',
      target: baseTarget(TARGET.NONE, '연동 대기'),
      demo: true
    });
  }

  /* 5) 직원 메시지 — 대화방을 열어 본 사람은 그 내용으로, 아니면 마지막 메시지 시각으로만 알립니다. */
  const seenAt = chat && Number(chat.seenAt) > 0 ? Number(chat.seenAt) : null;
  const messages = (chat && Array.isArray(chat.messages) ? chat.messages : []);
  if (messages.length) {
    for (const m of messages) {
      const senderId = m.senderId || m.sender || '';
      if (senderId === 'boss') continue;
      const createdAt = Number(m.createdAt) || Date.parse(m.createdAtISO || '') || null;
      if (!createdAt) continue;
      if (seenAt && createdAt <= seenAt) continue; // 이미 대화방에서 본 메시지
      const isReport = Boolean(m.replyTo);
      out.push({
        key: stableKey(isReport ? 'rp' : 'ms', m.id || m.key || `${senderId}|${createdAt}`),
        category: isReport ? 'report' : 'message',
        title: isReport ? `${clean(nameOf(senderId))} 업무 보고` : `${clean(nameOf(senderId))} 메시지`,
        detail: clean(String(m.text || '').replace(/^(@\S+\s*)+/, '')).slice(0, 120),
        from: clean(nameOf(senderId)),
        staffId: senderId,
        atISO: new Date(createdAt).toISOString(),
        dueDate: null,
        timeKnown: true,
        priority: m.status === 'error' ? 'high' : 'normal',
        active: true,
        completed: false,
        completionLabel: '',
        target: { kind: TARGET.CHAT, label: '실시간 지시', href: null, staffId: senderId }
      });
    }
  } else if (lastMeta && Number(lastMeta.lastMessageAt) > 0) {
    const at = Number(lastMeta.lastMessageAt);
    const fromBoss = String(lastMeta.lastSender || '') === '대표님';
    const fresh = !seenAt || at > seenAt;
    if (fresh && !fromBoss) {
      const senderName = clean(lastMeta.lastSender) || '직원';
      const staffId = lastMeta.lastSenderId && lastMeta.lastSenderId !== 'boss' ? lastMeta.lastSenderId : null;
      out.push({
        key: stableKey('ms', `meta|${at}`),
        category: 'message',
        title: `${senderName} 새 메시지`,
        detail: '대화방에서 내용을 확인하세요.',
        from: senderName,
        staffId,
        atISO: new Date(at).toISOString(),
        dueDate: null,
        timeKnown: true,
        priority: 'normal',
        active: true,
        completed: false,
        completionLabel: '',
        target: { kind: TARGET.CHAT, label: '실시간 지시', href: null, staffId }
      });
    }
  }

  return dedupe(out).sort(compareItems);
}

/** 같은 업무(같은 키)는 한 건만 남깁니다 — 먼저 온 항목을 기준으로 병합. */
export function dedupe(items) {
  const byKey = new Map();
  for (const item of items || []) {
    if (!item || !item.key) continue;
    const prev = byKey.get(item.key);
    if (!prev) { byKey.set(item.key, item); continue; }
    byKey.set(item.key, {
      ...prev,
      ...item,
      detail: prev.detail && item.detail && prev.detail !== item.detail ? prev.detail : (item.detail || prev.detail),
      active: prev.active || item.active,
      completed: prev.completed && item.completed
    });
  }
  return [...byKey.values()];
}

/** 최신 우선 정렬 — 시각을 아는 항목은 발생 시각, 마감은 마감일 기준. */
export function compareItems(a, b) {
  const ta = sortTime(a);
  const tb = sortTime(b);
  if (ta !== tb) return tb - ta;
  const pa = PRIORITY_RANK[a.priority] == null ? 9 : PRIORITY_RANK[a.priority];
  const pb = PRIORITY_RANK[b.priority] == null ? 9 : PRIORITY_RANK[b.priority];
  if (pa !== pb) return pa - pb;
  return String(a.title || '').localeCompare(String(b.title || ''), 'ko');
}

export function sortTime(item) {
  if (!item) return 0;
  if (item.atISO) {
    const t = Date.parse(item.atISO);
    if (Number.isFinite(t)) return t;
  }
  if (item.dueDate) {
    const t = Date.parse(`${String(item.dueDate).slice(0, 10)}T00:00:00+09:00`);
    if (Number.isFinite(t)) return t;
  }
  return 0;
}

/** 화면 표시용 시각 문구 — 발생 시각이 있으면 날짜+시각, 마감만 있으면 `마감 12.09 (화)`. */
export function timeLabel(item) {
  if (!item) return '시각 미확인';
  if (item.atISO) return item.timeApprox ? `${kstStamp(item.atISO)} · 자료 기준` : kstStamp(item.atISO);
  if (item.dueDate) return `마감 ${kstDayStamp(item.dueDate)}`;
  return '시각 미기록';
}

/* ---------- 상태(읽음·숨김) 적용 ---------- */

export function emptyState() {
  return { v: STATE_SCHEMA, entries: {}, meta: {} };
}

export function normalizeState(raw) {
  const state = emptyState();
  if (!raw || typeof raw !== 'object') return state;
  const entries = raw.entries && typeof raw.entries === 'object' ? raw.entries : raw;
  for (const [key, value] of Object.entries(entries)) {
    if (key === 'meta' || key === '_meta' || key === 'v' || key === 'schema') continue;
    if (!value || typeof value !== 'object') continue;
    state.entries[key] = {
      r: value.r || value.readAt || null,
      h: value.h || value.hiddenAt || null,
      t: typeof value.t === 'string' ? value.t.slice(0, 160) : '',
      c: typeof value.c === 'string' ? value.c.slice(0, 24) : '',
      at: value.at || null,
      v: STATE_SCHEMA
    };
  }
  const meta = raw.meta || raw._meta || {};
  state.meta.lastReadAllAt = meta.lastReadAllAt || null;
  return pruneState(state);
}

/** 오래된 상태는 버립니다(읽기 트래픽 유지). 최근 30일 · 최대 80건. */
export function pruneState(state, { now = Date.now(), limit = STATE_ENTRY_LIMIT } = {}) {
  const keys = Object.keys(state.entries);
  if (!keys.length) return state;
  const cutoff = now - 30 * 86400000;
  const kept = [];
  for (const key of keys) {
    const entry = state.entries[key];
    const stamp = Date.parse(entry.h || entry.r || entry.at || '') || 0;
    if (stamp && stamp < cutoff) { delete state.entries[key]; continue; }
    kept.push({ key, stamp });
  }
  if (kept.length > limit) {
    kept.sort((a, b) => b.stamp - a.stamp);
    for (const row of kept.slice(limit)) delete state.entries[row.key];
  }
  return state;
}

/** 항목에 읽음·숨김 상태를 붙입니다. `모두 읽음` 은 `_meta.lastReadAllAt` 한 번의 기록으로 처리합니다. */
export function applyState(items, state, { now = Date.now() } = {}) {
  const safe = state && state.entries ? state : emptyState();
  const lastAll = safe.meta && safe.meta.lastReadAllAt ? Date.parse(safe.meta.lastReadAllAt) : NaN;
  return (items || []).map((item) => {
    const entry = safe.entries[item.key] || null;
    const stamp = sortTime(item);
    const readAt = (entry && entry.r)
      || (Number.isFinite(lastAll) && stamp > 0 && lastAll >= stamp ? new Date(lastAll).toISOString() : null);
    const hiddenAt = entry && entry.h ? entry.h : null;
    return { ...item, readAt, read: Boolean(readAt), hidden: Boolean(hiddenAt), hiddenAt };
  });
}

/** 활성 알림 — 숨기지 않았고 아직 처리되지 않은 것. */
export function activeItems(items) {
  return (items || []).filter((item) => item.active !== false && !item.hidden);
}

export function summarize(items) {
  const rows = items || [];
  const active = activeItems(rows);
  return {
    total: rows.length,
    active: active.length,
    unread: active.filter((item) => !item.read).length,
    hidden: rows.filter((item) => item.hidden).length,
    completed: rows.filter((item) => item.active === false && !item.hidden).length,
    byCategory: active.reduce((acc, item) => {
      acc[item.category] = (acc[item.category] || 0) + 1;
      return acc;
    }, {})
  };
}

/** 탭별 목록 — 기존 `전체·알림·승인·마감·수신함` 구조를 유지합니다. */
export function tabItems(items, tab) {
  const active = activeItems(items);
  if (tab === 'notifications') return active.filter((item) => item.category !== 'approval' && item.category !== 'deadline');
  if (tab === 'approve') return active.filter((item) => item.category === 'approval');
  if (tab === 'deadlines') return active.filter((item) => item.category === 'deadline');
  return active;
}

/**
 * 수신함 이력 — 숨긴 알림과 완료·처리된 알림을 다시 볼 수 있게 합니다.
 * 저장된 상태에만 남아 있는(이미 사라진) 항목도 제목 스냅샷으로 보여 줍니다.
 */
export function historyItems(items, state, { now = Date.now(), limit = 40 } = {}) {
  const rows = items || [];
  const known = new Set(rows.map((item) => item.key));
  const out = [];
  for (const item of rows) {
    if (item.hidden) out.push({ ...item, historyKind: 'hidden', historyLabel: '숨김' });
    else if (item.active === false) out.push({ ...item, historyKind: 'done', historyLabel: item.completionLabel || '완료' });
  }
  const safe = state && state.entries ? state : emptyState();
  for (const [key, entry] of Object.entries(safe.entries)) {
    if (known.has(key)) continue;
    if (!entry.r && !entry.h) continue;
    out.push({
      key,
      category: entry.c || 'system',
      title: entry.t || '정리된 알림',
      detail: '업무·승인 처리가 끝나 활성 목록에서 자동으로 정리되었습니다.',
      from: '',
      staffId: null,
      atISO: entry.at || null,
      dueDate: null,
      timeKnown: Boolean(entry.at),
      priority: 'low',
      active: false,
      completed: true,
      read: true,
      readAt: entry.r || null,
      hidden: Boolean(entry.h),
      hiddenAt: entry.h || null,
      historyKind: 'resolved',
      historyLabel: '정리됨',
      target: { kind: TARGET.NONE, label: '연동 대기', href: null }
    });
  }
  return out
    .sort((a, b) => sortTime(b) - sortTime(a))
    .slice(0, limit);
}

/* ---------- 상태 저장소 (서버 PATCH + 이 기기 fallback) ---------- */

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); }
  };
}

/**
 * @param {object}   o
 * @param {string}   o.dbUrl       RTDB 주소
 * @param {string}   o.path        상태 노드 (/officeData/notificationState)
 * @param {function} o.fetchImpl
 * @param {function} o.getIdToken  Firebase 세션 ID 토큰(없으면 이 기기 저장)
 * @param {object}   o.storage     localStorage 호환
 */
export function createNotificationStateStore({
  dbUrl = OFFICE_DB_URL,
  path = NOTIF_STATE_PATH,
  fetchImpl = null,
  getIdToken = null,
  storage = null,
  now = () => Date.now(),
  localKey = NOTIF_LOCAL_KEY
} = {}) {
  const store = storage || memoryStorage();
  const state = normalizeState(readLocal());
  const info = { mode: getIdToken && fetchImpl ? 'server-pending' : 'local', error: null, syncedAt: null, writes: 0, lastWriteError: null };

  function readLocal() {
    try {
      const raw = store.getItem(localKey);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }

  function writeLocal() {
    try { store.setItem(localKey, JSON.stringify({ v: STATE_SCHEMA, entries: state.entries, meta: state.meta })); } catch (error) { /* 저장 실패는 화면을 멈추지 않음 */ }
  }

  function endpoint(child) {
    return `${dbUrl}${path}${child ? '/' + child : ''}.json`;
  }

  async function token() {
    if (!getIdToken) return null;
    try {
      const value = await getIdToken();
      return value || null;
    } catch (error) {
      return null;
    }
  }

  async function request(method, child, body) {
    const auth = await token();
    if (!auth || !fetchImpl) throw new Error('AUTH_REQUIRED');
    const res = await fetchImpl(`${endpoint(child)}?auth=${encodeURIComponent(auth)}`, {
      method,
      headers: body == null ? undefined : { 'Content-Type': 'application/json' },
      body: body == null ? undefined : JSON.stringify(body),
      cache: 'no-store'
    });
    if (!res || !res.ok) throw new Error('HTTP_' + (res ? res.status : 0));
    if (method === 'GET') return res.json();
    return true;
  }

  /** 서버 상태를 한 번 읽습니다(작은 노드). 실패하면 이 기기 저장으로 계속 동작합니다. */
  async function load() {
    if (!getIdToken || !fetchImpl) {
      info.mode = 'local';
      return { mode: info.mode, error: 'NO_SESSION' };
    }
    try {
      const raw = await request('GET', '');
      const server = normalizeState(raw);
      /* 규칙이 열리기 전에 이 기기에서 만든 기록이 있으면 함께 살립니다(서버 값 우선). */
      const local = normalizeState(readLocal());
      state.entries = { ...local.entries, ...server.entries };
      const serverAll = server.meta.lastReadAllAt ? Date.parse(server.meta.lastReadAllAt) : NaN;
      const localAll = local.meta.lastReadAllAt ? Date.parse(local.meta.lastReadAllAt) : NaN;
      state.meta.lastReadAllAt = Number.isFinite(serverAll) && !(Number.isFinite(localAll) && localAll > serverAll)
        ? server.meta.lastReadAllAt
        : (Number.isFinite(localAll) ? local.meta.lastReadAllAt : (server.meta.lastReadAllAt || null));
      info.mode = 'server';
      info.error = null;
      info.syncedAt = new Date(now()).toISOString();
      writeLocal();
    } catch (error) {
      const code = String((error && error.message) || error);
      info.mode = 'local';
      info.error = code === 'HTTP_401' || code === 'HTTP_403' ? 'FORBIDDEN' : code;
    }
    return { mode: info.mode, error: info.error };
  }

  async function patch(child, body) {
    /* 규칙이 막힌 것을 한 번 확인했으면 같은 세션에서 다시 시도하지 않습니다(콘솔 403 반복 방지).
       규칙이 반영되면 load() 가 성공하면서 mode 가 server 로 돌아와 다시 저장합니다. */
    if (info.mode === 'local' && info.error === 'FORBIDDEN') {
      info.lastWriteError = 'LOCAL_ONLY';
      return false;
    }
    try {
      await request('PATCH', child, body);
      info.writes += 1;
      info.lastWriteError = null;
      return true;
    } catch (error) {
      const code = String((error && error.message) || error);
      info.mode = 'local';
      info.lastWriteError = code;
      /* 403·401 은 규칙 문제 — 이 세션에서는 더 시도하지 않고 이 기기에만 저장합니다. */
      if (code === 'HTTP_403' || code === 'HTTP_401') info.error = 'FORBIDDEN';
      return false;
    }
  }

  function entryFor(key, snap) {
    const prev = state.entries[key] || { r: null, h: null, t: '', c: '', at: null };
    return {
      v: STATE_SCHEMA,
      r: prev.r || null,
      h: prev.h || null,
      t: clean(snap && snap.title).slice(0, 160) || prev.t || '',
      c: (snap && snap.category) || prev.c || '',
      at: (snap && (snap.atISO || snap.dueDate)) || prev.at || null
    };
  }

  function commit(key, entry) {
    state.entries[key] = entry;
    writeLocal();
    return patch(encodeURIComponent(key), entry);
  }

  /** 알림 한 건 읽음 — 이미 읽었으면 쓰지 않습니다(트래픽 절약). */
  async function markRead(key, snap) {
    const entry = entryFor(key, snap);
    if (entry.r) return true;
    entry.r = new Date(now()).toISOString();
    if (!entry.h) entry.h = null;
    return commit(key, entry);
  }

  /** 알림 한 건 숨김 — 업무·승인 데이터는 건드리지 않습니다(화면에서만 감춤). */
  async function hide(key, snap) {
    const entry = entryFor(key, snap);
    entry.h = new Date(now()).toISOString();
    if (!entry.r) entry.r = entry.h;
    return commit(key, entry);
  }

  /** 숨김 해제(이력 보기 → 복원). */
  async function restore(key, snap) {
    const entry = entryFor(key, snap);
    entry.h = null;
    return commit(key, entry);
  }

  /**
   * 모두 읽음 — 지금 보이는 알림을 한 번의 PATCH 로 읽음 처리합니다.
   *  · `_meta.lastReadAllAt` 만 쓰면 **마감일이 앞선(미래) 알림**은 그 시각보다 뒤라 계속 미확인으로 남습니다.
   *    그래서 지금 목록의 항목마다 읽은 시각을 남기고(node 1회 PATCH), 나중에 들어온 오래된 항목은
   *    `_meta.lastReadAllAt` 으로 함께 처리합니다.
   */
  async function markAllRead(items = []) {
    const at = new Date(now()).toISOString();
    state.meta.lastReadAllAt = at;
    for (const item of items || []) {
      if (!item || !item.key) continue;
      const entry = entryFor(item.key, item);
      if (!entry.r) entry.r = at;
      state.entries[item.key] = entry;
    }
    writeLocal();
    const flat = { ...state.entries, _meta: { v: STATE_SCHEMA, lastReadAllAt: at }, v: STATE_SCHEMA };
    return patch('', flat);
  }

  /** 정리된 상태를 서버에 한 번에 반영(오래된 항목 삭제). 자주 쓰지 않습니다.
      서버 노드는 **평면** 구조입니다: `{ <key>: {r,h,t,c,at,v}, _meta: {lastReadAllAt} }`
      (한 건씩 PATCH 하려면 중간 `entries` 층이 없어야 합니다.) */
  async function flush() {
    writeLocal();
    const flat = { ...state.entries, _meta: { v: STATE_SCHEMA, lastReadAllAt: state.meta.lastReadAllAt || null } };
    flat.v = STATE_SCHEMA;
    return patch('', flat);
  }

  return Object.freeze({
    state: () => state,
    entries: () => state.entries,
    meta: () => state.meta,
    mode: () => info.mode,
    info: () => ({ ...info }),
    load,
    markRead,
    hide,
    restore,
    markAllRead,
    flush,
    prune: (options) => { const next = pruneState(state, options); writeLocal(); return next; }
  });
}
