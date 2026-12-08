/**
 * CEO WORKSPACE — 기존 RTDB 데이터 읽기 레이어 (연결 준비 단계)
 *
 * 원칙
 *  1. **새 저장소를 만들지 않는다.** 화면은 기존 `/officeData`(자동화가 쓰는 원본)를 읽기만 한다.
 *  2. **인증 없이는 아무 값도 가져오지 않는다.** 기본 모드는 `locked` 이며 숫자를 만들지 않는다.
 *  3. 실제 인증·비공개 데이터 연결은 **FINAL-K02 보안 검증을 모두 통과한 뒤 FINAL-P07 3단계 조건부 승인**으로
 *     `LIVE_DATA_APPROVED = true` 가 되었습니다. 다만 읽기는 로그인 세션(승인 계정)의 ID 토큰이 있을 때만 합니다.
 *     (다시 잠그려면 이 상수를 false 로 바꾸면 adapter 가 붙어도 값이 오지 않습니다.)
 *  4. 인증은 **꼬미 인증 모듈과 중복 구현하지 않는다.** 이 파일은 `adapter`(세션·토큰을 주는 함수)를
 *     주입받기만 하고 Firebase·Apps Script 를 직접 부르지 않는다. 지금은 주입된 adapter 가 없다.
 *  5. `?demo=1` 은 **합성 fixture**로 같은 경로를 통과시킨다. 값은 전부 가짜이며 저장되지 않는다.
 */

import {
  normalizeDeadlines,
  normalizeSchedule,
  mergeDeadlinesIntoSchedule,
  kstToday,
  hoursSince
} from './village-ceo.src.js';

export const LIVE_DATA_APPROVED = true;

/** 기존 운영 RTDB — 새 저장소를 만들지 않습니다. */
export const OFFICE_DB_URL = 'https://gomdeng-pickle-office-default-rtdb.asia-southeast1.firebasedatabase.app';
export const OFFICE_DATA_PATH = '/officeData';

export const DATA_MODE = Object.freeze({ LOCKED: 'locked', DEMO: 'demo', LIVE: 'live' });

/** 합성 fixture — /officeData 와 같은 모양. 실제 값이 아니며 날짜만 오늘 기준으로 만든다. */
export function syntheticOfficeData(todayISO = kstToday()) {
  const day = (offset) => {
    const d = new Date(`${todayISO}T00:00:00+09:00`);
    d.setDate(d.getDate() + offset);
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  };
  const dow = (offset) => {
    const d = new Date(`${todayISO}T00:00:00+09:00`);
    d.setDate(d.getDate() + offset);
    return ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
  };
  return {
    schema_version: 1,
    timezone: 'Asia/Seoul',
    generated_at: `${todayISO}T07:40:00+09:00`,
    sample: true,
    office: {
      name: '합성 데모 사무실',
      org_note: '합성 데모 데이터입니다. 실제 업무 값이 아닙니다.',
      agents: [
        { id: 'gomdeng', name: '곰뎅', title: 'CEO', dept: '경영총괄실', duty: '전체 업무 총괄', quota_status: 'normal', quota_label: '정상', status: 'working', reports: '합성' },
        { id: 'chati', name: '채티', title: 'CSO', dept: '전략기획실', duty: '사업전략', quota_status: 'normal', quota_label: '정상', status: 'reviewing', reports: '합성' },
        { id: 'kkoomi', name: '꼬미', title: 'CMO', dept: '콘텐츠마케팅부', duty: '콘텐츠 운영', quota_status: 'low', quota_label: '부족', status: 'blocked', reports: '합성' },
        { id: 'porori', name: '포로리', title: '팀장', dept: '콘텐츠사업부', duty: '러닝·생활건강', quota_status: 'normal', quota_label: '정상', status: 'working', reports: '합성' },
        { id: 'mungchi', name: '뭉치', title: 'COO', dept: '운영지원실', duty: '운영 지원', quota_status: 'normal', quota_label: '정상', status: 'idle', reports: '합성' }
      ],
      routines: [
        { time: '06:00', name: '지수 수집', last_run: `${day(0)}T06:02:00+09:00`, state: 'ok', cadence: 'daily', owner: '꼬미' },
        { time: '09:00', name: '모닝 브리핑', last_run: `${day(0)}T09:01:00+09:00`, state: 'ok', cadence: 'daily', owner: '곰뎅' },
        { time: '23:40', name: '방문자 지수 확인', last_run: `${day(-1)}T23:41:00+09:00`, state: 'late', cadence: 'daily', owner: '포로리' }
      ],
      approvals: {
        counts: { '마감 임박': 1, '발행 대기': 1, '확인 필요': 0 },
        items: [
          { id: 'a1', kind: '마감 임박', title: '[합성] 케어 공구 원고 등록', owner: '곰뎅', due: day(1), ask: '발행 완료 여부 확인' },
          { id: 'a2', kind: '발행 대기', title: '[합성] 리빙 원고 3편 발행', owner: '꼬미', due: '', ask: '발행 순서 확인' }
        ]
      },
      blockers: [
        { id: 'b1', title: '[합성] 자동화 스튜디오 빌드 실패', owner: '꼬미', tone: 'danger', type: 'runtime', note: '합성 데모: 빌드 오류', at: `${day(0)}T08:10:00+09:00` },
        { id: 'b2', title: '[합성] 정책 확인', owner: '곰뎅', tone: 'info', type: 'policy', note: '막힘 건수에서 제외되는 항목' }
      ],
      deadlines: [
        { id: 'd1', campaign: '[합성] 케어 공구', platform: '레뷰', owner: '곰뎅', due: day(0), kind: '공동구매', status: '원고 작성 중', deliverable: '블로그 1편', completed: false },
        { id: 'd2', campaign: '[합성] 리빙 체험단', platform: '브랜드커넥트', owner: '꼬미', due: day(3), kind: '체험단', status: '제출 대기', deliverable: '블로그 + 클립', completed: false,
          deliverables: [{ name: '블로그 후기', publish: '발행 완료', submit: '미제출', note: '합성' }, { name: '네이버 클립', publish: '미발행', submit: '미제출', note: '합성' }] },
        { id: 'd3', campaign: '[합성] 기자단 인터뷰', platform: '직접', owner: '채티', due: day(8), status: '일정 조율', deliverable: '기사 1건', completed: false },
        { id: 'd4', campaign: '[합성] 광고 계약', platform: '브랜드커넥트', owner: '포로리', due: day(-2), kind: '광고', status: '미완료', deliverable: '배너 1종', completed: false }
      ],
      links: { sheets: {} }
    },
    weeklySchedule: {
      v: 1,
      source: 'google_calendar',
      timezone: 'Asia/Seoul',
      window: { start: day(0), end: day(6), days: 7 },
      generatedAt: `${day(0)}T01:40:00+09:00`,
      days: [
        { date: day(0), dow: dow(0), events: [
          { id: 'e1', summary: '[합성] 팀 주간 회의', short: '주간 회의', time: '10:00', allDay: false },
          { id: 'e2', summary: '[합성] 공구 오픈', short: '공구 오픈', time: '', allDay: true }
        ] },
        { date: day(1), dow: dow(1), events: [
          { id: 'e3', summary: '[합성] 원고 검수', short: '원고 검수', time: '14:00', allDay: false }
        ] },
        { date: day(2), dow: dow(2) },                       // 일정 없는 날: events 키 없음(실데이터와 동일)
        { date: day(3), dow: dow(3), events: [] },
        { date: day(4), dow: dow(4), events: [
          { id: 'e4', summary: '[합성] 치과 예약', short: '치과', time: '15:30', allDay: false }
        ] },
        { date: day(5), dow: dow(5) },
        { date: day(6), dow: dow(6), events: [] }
      ],
      eventCount: 4
    },
    weeklyScheduleHidden: {},
    messages: [
      { id: 'm1', senderId: 'kkoomi', text: '[합성] 빌드 오류로 배포 대기 중입니다', status: 'pending', createdAtISO: `${day(0)}T08:12:00+09:00` },
      { id: 'm2', senderId: 'gomdeng', text: '[합성] 원고 등록 확인 부탁드립니다', status: 'answered', createdAtISO: `${day(0)}T07:50:00+09:00` }
    ],
    tasks: [
      { id: 't1', title: '[합성] 주간 원고 검수', assigneeId: 'chati', status: 'in_progress', startedAt: `${day(0)}T09:00:00+09:00` },
      { id: 't2', title: '[합성] 리빙 원고 발행', assigneeId: 'kkoomi', status: 'blocked', blockedAt: `${day(0)}T08:10:00+09:00`, waitingOn: 'chati' },
      { id: 't3', title: '[합성] 공구 원고 등록', assigneeId: 'gomdeng', status: 'approval_pending', startedAt: `${day(0)}T08:30:00+09:00` },
      { id: 't4', title: '[합성] 방문자 지수 정리', assigneeId: 'porori', status: 'ready' },
      { id: 't5', title: '[합성] 주간 리뷰 자료', assigneeId: 'mungchi', status: 'blocked', blockedAt: `${day(0)}T07:40:00+09:00`, waitingOn: 'porori' }
    ]
  };
}

function freshnessOf(raw, now) {
  const office = (raw && raw.office) || {};
  /* 신선도는 '실제 관측 시각'(업로드·빌드 시각) 기준입니다.
     office.generated_at 은 원본 파일 중 최신 갱신 시각이라 업로드 시각보다 앞설 수 있어
     신선도 근거로 쓰지 않습니다(꼬미 2026-12-03 확인). 없으면 null(확인 불가)로 둡니다. */
  const at = (raw && (raw.pushedAt || raw.observedAt))
    || (raw && (raw.generated_at || raw.generatedAt))
    || office.observed_at
    || office.generated_at
    || null;
  const hours = hoursSince(at, now);
  return {
    at,
    hours,
    label: hours === null ? '확인 불가' : hours < 1 ? '방금' : `${Math.round(hours)}시간 전`,
    stale: hours === null ? null : hours > 24
  };
}

/** 원본(/officeData 모양)을 화면용 뷰로 바꾼다. 값이 없으면 null 을 그대로 둔다. */
export function buildOfficeView(raw, { now = Date.now(), messages = null } = {}) {
  const todayISO = kstToday(now);
  const office = (raw && raw.office) || {};
  const deadlines = normalizeDeadlines(office.deadlines, todayISO);
  const schedule = mergeDeadlinesIntoSchedule(normalizeSchedule(raw && raw.weeklySchedule, todayISO), deadlines);
  const approvals = (office.approvals && Array.isArray(office.approvals.items)) ? office.approvals.items : [];
  const blockers = Array.isArray(office.blockers) ? office.blockers : [];
  const routines = Array.isArray(office.routines) ? office.routines : [];
  const agents = Array.isArray(office.agents) ? office.agents : [];
  return {
    status: raw && raw.sample ? 'demo' : 'live',
    todayISO,
    freshness: freshnessOf(raw, now),
    schedule,
    deadlines,
    approvals,
    approvalCounts: (office.approvals && office.approvals.counts) || null,
    blockers,
    routines,
    agents,
    taskLedgerConnected: Array.isArray(raw && raw.tasks),
    tasks: Array.isArray(raw && raw.tasks) ? raw.tasks : [],
    messages: Array.isArray(messages) ? messages : (Array.isArray(raw && raw.messages) ? raw.messages : []),
    hiddenKeys: Object.keys((raw && raw.weeklyScheduleHidden) || {}),
    source: (raw && raw.sample) ? 'synthetic_fixture' : 'rtdb_officeData'
  };
}

/**
 * 읽기 전용 RTDB adapter — 기존 `/officeData` 를 승인 세션의 ID 토큰으로 한 번 GET 합니다.
 *  - 쓰기 API 는 없습니다(이 객체에는 load/loadAsync 만 있음).
 *  - 토큰이 없으면 `AUTH_REQUIRED`, 응답이 실패하면 `HTTP_<코드>`, 본문이 비면 `EMPTY` 로 끝납니다.
 *  - 어떤 실패에서도 값을 만들어 내지 않습니다(화면은 '연동 대기'로 남습니다).
 */
export function createRtdbOfficeAdapter({ win = typeof window !== 'undefined' ? window : null, token, dbUrl = OFFICE_DB_URL, path = OFFICE_DATA_PATH } = {}) {
  const fetchImpl = win && typeof win.fetch === 'function' ? win.fetch.bind(win) : null;
  const readToken = typeof token === 'function' ? token : null;
  return Object.freeze({
    /** 동기 경로 없음 — 화면은 `refreshAsync()` 만 씁니다. */
    load() { return null; },
    async loadAsync() {
      if (!fetchImpl) throw new Error('FETCH_UNAVAILABLE');
      if (!readToken) throw new Error('AUTH_REQUIRED');
      const value = await readToken();
      if (!value || typeof value !== 'string') throw new Error('AUTH_REQUIRED');
      const res = await fetchImpl(`${dbUrl}${path}.json?auth=${encodeURIComponent(value)}`, { cache: 'no-store' });
      if (!res || !res.ok) throw new Error('HTTP_' + (res ? res.status : 0));
      const raw = await res.json();
      if (!raw || typeof raw !== 'object') throw new Error('EMPTY');
      return raw;
    }
  });
}

/**
 * 데이터 소스 — 화면은 이 객체만 본다.
 *  mode: 'locked'(기본, 값 없음) · 'demo'(합성) · 'live'(승인 후)
 */
export function createOfficeDataSource({ mode = DATA_MODE.LOCKED, fixture = null, adapter = null, now = () => Date.now() } = {}) {
  let view = null;
  let error = null;
  let pending = false;
  let loadedAt = null;

  function load() {
    if (mode === DATA_MODE.LOCKED) {
      view = null;
      return null;
    }
    if (mode === DATA_MODE.DEMO) {
      const raw = fixture || syntheticOfficeData(kstToday(now()));
      view = buildOfficeView(raw, { now: now() });
      return view;
    }
    if (mode === DATA_MODE.LIVE) {
      if (!LIVE_DATA_APPROVED) { error = 'AUTH_REQUIRED'; view = null; return null; }
      if (!adapter || typeof adapter.load !== 'function') { error = 'NO_ADAPTER'; view = null; return null; }
      try {
        const raw = adapter.load();
        view = raw ? buildOfficeView(raw, { now: now() }) : null;
        error = null;
      } catch (e) {
        error = 'LOAD_FAILED';
        view = null;
      }
      return view;
    }
    return null;
  }

  /** live 전용 비동기 읽기 — 성공하면 view, 실패하면 null(값을 만들지 않음). */
  async function refreshAsync() {
    if (mode === DATA_MODE.LOCKED || mode === DATA_MODE.DEMO) return load();
    if (!LIVE_DATA_APPROVED) { error = 'AUTH_REQUIRED'; view = null; return null; }
    if (!adapter) { error = 'NO_ADAPTER'; view = null; return null; }
    if (typeof adapter.loadAsync !== 'function') return load();
    if (pending) return view;
    pending = true;
    try {
      const raw = await adapter.loadAsync();
      view = raw ? buildOfficeView(raw, { now: now() }) : null;
      error = view ? null : 'EMPTY';
      loadedAt = view ? now() : null;
    } catch (e) {
      const code = String((e && e.message) || e);
      error = code === 'AUTH_REQUIRED' ? 'AUTH_REQUIRED' : 'LOAD_FAILED';
      view = null;
      loadedAt = null;
    } finally {
      pending = false;
    }
    return view;
  }

  return Object.freeze({
    mode,
    load,
    refresh: load,
    /** 승인된 읽기 전용 실데이터 로드(비동기). 실패 시 null. */
    refreshAsync,
    view: () => view,
    error: () => error,
    loadedAt: () => loadedAt,
    status: () => (mode === DATA_MODE.LOCKED ? 'locked' : (view ? view.status : (error || 'empty'))),
    /** 화면이 쓰지 않는 것을 명시: 이 소스는 쓰기 API 를 갖지 않는다. */
    writable: false
  });
}
