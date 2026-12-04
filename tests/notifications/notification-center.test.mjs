/**
 * 🔔 AI Village 통합 알림센터 v2 — 단위·통합 테스트
 *
 *  · 수집(승인·마감·막힘·데모·메시지)과 KST 표기·정렬·중복 방지·자동 정리를 고정한다.
 *  · 읽음/숨김 상태 저장소는 **모의 RTDB**(GET/PATCH 를 메모리에 기록)로 실제 경로·본문을 검증한다.
 *  · 규칙 거부(403)일 때 이 기기 저장으로 떨어지는지, 가짜 값을 만들지 않는지 확인한다.
 *
 * 실행: node tests/notifications/notification-center.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CATEGORY, CHAT_SEEN_KEY, KST, NOTIF_LOCAL_KEY, NOTIF_STATE_PATH, STATE_SCHEMA, TARGET,
  activeItems, applyState, buildNotifications, createNotificationStateStore, dedupe, emptyState,
  historyItems, kstDayStamp, kstDow, kstHm, kstStamp, kstYmd, normalizeState, parseKstLabel,
  pruneState, resolveSheetLink, sortTime, stableKey, summarize, tabItems, timeLabel
} from '../../js/village-notifications.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const villageHtml = fs.readFileSync(path.join(repo, 'village.html'), 'utf8');
const villageS0 = fs.readFileSync(path.join(repo, 'village-s0.html'), 'utf8');

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

/* ---------- 고정 시각: 2026-12-04(금) 21:10 KST ---------- */
const NOW = Date.parse('2026-12-04T21:10:00+09:00');

const SHEETS = {
  beauty: {
    id: 'SHEET-BEAUTY',
    label: '뷰티 블로그 자동화',
    tabs: [{ gid: 2000111801, name: '운영 검수' }, { gid: 0, name: '콘텐츠관리' }]
  },
  living: { id: 'SHEET-LIVING', label: '리빙 블로그 자동화', tabs: [{ gid: 5, name: '콘텐츠관리' }] },
  health: { id: 'SHEET-HEALTH', label: '5. 생건_tatu1545 운영시트', tabs: [] },
  blog_ops: { id: 'SHEET-OPS', label: '2026 블로그 운영 현황', tabs: [{ gid: 9, name: '1. 제품' }] }
};

/** /officeData 뷰 모양(정규화 후) — 실제 live 데이터와 같은 필드만 쓴다. */
function sampleView(overrides = {}) {
  return {
    status: 'live',
    todayISO: '2026-12-04',
    approvals: [
      {
        kind: '확인 필요',
        owner: '곰뎅',
        due: '2026-12-04',
        title: '08:00 발행 검수 3일 연속 미실행 — 예약·로그 확인',
        ask: '뷰티 시트 운영 검수 예약이 실제 등록돼 있는지 확인'
      },
      { kind: '발행 대기', owner: '꼬미', title: '리빙 원고 3편 발행', ask: '발행 순서 확인' }
    ],
    deadlines: [
      { id: 'd-today', campaign: '세라젬 마스터 V7 2차', platform: '레뷰', owner: '곰뎅', due: '2026-12-04', bucket: 'today', dday: 0, ddayLabel: 'D-DAY', done: false, status: '원고 작성 중', deliverable: '블로그 1편' },
      { id: 'd-soon', campaign: '아이스트 쥬비렉스', platform: '레뷰', owner: '꼬미', due: '2026-12-06', bucket: 'soon', dday: 2, ddayLabel: 'D-2', done: false, status: '제출 대기', deliverable: '블로그 1편' },
      { id: 'd-over', campaign: '포항 구룡포 과메기', platform: '브랜드커넥트', owner: '포로리', due: '2026-12-01', bucket: 'over', dday: -3, ddayLabel: '3일 지남', done: false, status: '미완료', deliverable: '블로그 1편' },
      { id: 'd-later', campaign: '먼 마감', platform: '직접', owner: '채티', due: '2026-12-20', bucket: 'later', dday: 16, ddayLabel: 'D-16', done: false, status: '일정 조율', deliverable: '기사 1건' },
      { id: 'd-done', campaign: '아**셀 2차', platform: '레뷰', owner: '곰뎅', due: '2026-12-03', bucket: 'done', dday: -1, ddayLabel: '1일 지남', done: true, status: '완료', deliverable: '블로그 1편' }
    ],
    blockers: [
      { id: 'b1', title: '빌드 실패', owner: '꼬미', tone: 'danger', type: 'runtime', note: '배포 오류', at: '2026-12-04T08:10:00+09:00' },
      { id: 'b2', title: '정책 확인', owner: '곰뎅', tone: 'info', type: 'policy', note: '정책 항목' }
    ],
    sheets: SHEETS,
    freshness: { at: '2026-12-04T07:40:00+09:00', hours: 13, label: '13시간 전', stale: false },
    ...overrides
  };
}

/* ---------- 1. KST 표기 ---------- */

test('N-01 KST 날짜·시각·요일 — UTC 입력도 한국 시간으로 표기한다', () => {
  const utc = '2026-12-04T03:05:00Z'; // = 12:05 KST
  assert.equal(kstYmd(utc), '2026-12-04');
  assert.equal(kstHm(utc), '12:05');
  assert.equal(kstDow('2026-12-04'), '금');
  assert.equal(kstStamp(utc), '12.04 (금) 12:05');
  assert.equal(kstDayStamp('2026-12-09'), '12.09 (수)');
  // 자정 경계 — UTC 로는 전날이지만 KST 로는 당일
  assert.equal(kstYmd('2026-12-04T15:30:00Z'), '2026-12-05');
  assert.equal(kstHm('2026-12-04T15:30:00Z'), '00:30');
  assert.equal(kstStamp(null), '시각 미확인');
  assert.equal(kstStamp('not-a-date'), '시각 미확인');
});

test('N-02 합성 데모 라벨(12.04 08:12)은 KST 로 되돌려 정렬에 쓴다', () => {
  const iso = parseKstLabel('12.04 08:12', NOW);
  assert.equal(kstStamp(iso), '12.04 (금) 08:12');
  assert.equal(parseKstLabel('어제', NOW), null);
});

/* ---------- 2. 수집·분류·정렬 ---------- */

test('N-03 알림은 승인·마감·오류를 모으고 KST 시각을 붙인다', () => {
  const items = buildNotifications({ view: sampleView(), now: NOW });
  assert.equal(items.length, 7, `승인 2 · 마감 3 · 오류 1 · 완료 마감 1(이력) = 7 (실제 ${items.length})`);
  const approval = items.find((i) => i.category === 'approval' && i.title.startsWith('08:00'));
  assert.ok(approval, '승인 알림');
  assert.equal(approval.target.kind, TARGET.APPROVAL, '승인은 결재 화면으로 연결');
  assert.equal(approval.external.kind, TARGET.SHEET, '시트 탭이 확인되면 상세에서 시트도 열 수 있다');
  assert.match(approval.external.href, /^https:\/\/docs\.google\.com\/spreadsheets\/d\/SHEET-BEAUTY\/edit#gid=2000111801$/);
  assert.equal(approval.timeKnown, false, '생성 시각이 없으면 시각을 만들지 않는다');
  assert.equal(timeLabel(approval), '마감 12.04 (금)');

  const over = items.find((i) => i.category === 'deadline' && i.priority === 'urgent');
  assert.ok(over, '지난 미완료는 긴급');
  assert.equal(timeLabel(over), '마감 12.01 (화)');
  assert.ok(!items.some((i) => i.category === 'deadline' && i.title === '먼 마감'), 'D-4 이후는 활성 알림이 아니다');
  assert.ok(!items.some((i) => i.title === '정책 확인'), '정책 항목은 알림이 아니다');
  assert.ok(items.every((i) => i.key && i.key.length <= 48), '키는 짧고 안정적');
});

test('N-04 최신 우선 정렬 — 표시된 KST 시각(마감은 마감일) 기준 내림차순', () => {
  const items = buildNotifications({ view: sampleView(), now: NOW });
  const times = items.map(sortTime);
  for (let i = 1; i < times.length; i += 1) assert.ok(times[i - 1] >= times[i], '내림차순');
  assert.equal(items[0].title, '아이스트 쥬비렉스', '가장 늦은 시각(12.06 마감)이 위');
  assert.equal(items[1].category, 'error', '다음은 12.04 08:10 오류');
  assert.equal(items[items.length - 1].title, '포항 구룡포 과메기', '가장 오래된 마감이 마지막');
  const approx = items.find((i) => i.title === '리빙 원고 3편 발행');
  assert.equal(timeLabel(approx), '12.04 (금) 07:40 · 자료 기준', '시각이 없으면 자료 갱신 시각을 밝혀 표기');
  assert.ok(items.every((item) => timeLabel(item) !== '시각 미기록'), '모든 알림에 KST 날짜·시각 표기');
});

test('N-05 중복 방지 — 같은 업무는 같은 키로 한 건만 남는다', () => {
  const view = sampleView();
  view.approvals.push({ ...view.approvals[0], ask: '다른 문구' });
  const items = buildNotifications({ view, now: NOW });
  const approvals = items.filter((i) => i.category === 'approval');
  assert.equal(approvals.length, 2, '같은 제목·종류 승인은 한 건');
  assert.equal(dedupe([...items, ...items]).length, items.length, '두 번 합쳐도 그대로');
  assert.equal(stableKey('ap', '확인 필요|같은 제목'), stableKey('ap', '확인 필요|같은 제목'), '키는 결정적');
});

test('N-06 완료·처리된 건은 활성 목록에서 자동으로 빠진다', () => {
  const items = buildNotifications({ view: sampleView(), now: NOW });
  const active = activeItems(applyState(items, emptyState(), { now: NOW }));
  assert.ok(!active.some((i) => i.title === '아**셀 2차'), '완료 마감은 활성 목록에 없다');
  const s = summarize(applyState(items, emptyState(), { now: NOW }));
  assert.equal(s.active, 6);
  assert.equal(s.completed, 1);
  assert.equal(s.unread, 6);
});

test('N-07 데모 알림은 resolved 만 이력으로 내려간다', () => {
  const demo = {
    status: 'demo',
    notifications: [
      { id: 'n1', type: 'task_overdue', title: '[합성] 마감 지난 업무', message: '지남', priority: 'high', createdAt: '12.04 08:12', readAt: null, resolvedAt: null },
      { id: 'n2', type: 'general', title: '[합성] 확인 완료', message: '해소', priority: 'normal', createdAt: '12.03 09:00', readAt: '2026-12-03T10:00:00+09:00', resolvedAt: '2026-12-03T11:00:00+09:00' }
    ]
  };
  const items = buildNotifications({ view: null, demoSnapshot: demo, now: NOW });
  assert.equal(items.length, 2);
  assert.equal(kstStamp(items[0].atISO), '12.04 (금) 08:12', 'KST 라벨을 실제 시각으로 복원');
  const active = activeItems(applyState(items, emptyState(), { now: NOW }));
  assert.equal(active.length, 1);
  assert.equal(items.find((i) => i.completed).completionLabel, '해소');
  assert.equal(items[0].target.kind, TARGET.NONE, '업무 상세 화면이 없으면 임의 링크를 만들지 않는다');
});

test('N-08 직원 메시지 — 본 시각 이후 회신만 알리고 대화방으로 연결한다', () => {
  const seenAt = Date.parse('2026-12-04T20:00:00+09:00');
  const chat = {
    seenAt,
    messages: [
      { id: 'm-old', senderId: 'kkomi', text: '이전 메시지', status: 'answered', createdAt: Date.parse('2026-12-04T19:00:00+09:00') },
      { id: 'm-new', senderId: 'gomdeng', text: '[보고] 원고 3편 발행 완료', status: 'pending', createdAt: Date.parse('2026-12-04T20:40:00+09:00'), replyTo: '-P8-x' },
      { id: 'm-boss', senderId: 'boss', text: '내가 보낸 지시', status: 'sent', createdAt: Date.parse('2026-12-04T20:50:00+09:00') }
    ]
  };
  const nameOf = (id) => ({ gomdeng: '곰뎅', kkomi: '꼬미' })[id] || id;
  const items = buildNotifications({ chat, nameOf, now: NOW });
  assert.equal(items.length, 1, '이미 본 메시지·내가 보낸 메시지는 알림이 아니다');
  assert.equal(items[0].category, 'report');
  assert.equal(items[0].target.kind, TARGET.CHAT);
  assert.equal(items[0].target.staffId, 'gomdeng');
  assert.equal(timeLabel(items[0]), '12.04 (금) 20:40');
});

test('N-09 대화방을 아직 열지 않았으면 마지막 메시지 시각만으로 알린다(내 메시지는 제외)', () => {
  const lastMeta = { lastMessageAt: Date.parse('2026-12-04T14:53:46+09:00'), lastSender: '꼬미', lastSenderId: 'kkomi' };
  const items = buildNotifications({ lastMeta, now: NOW });
  assert.equal(items.length, 1);
  assert.equal(items[0].category, 'message');
  assert.equal(timeLabel(items[0]), '12.04 (금) 14:53');
  const mine = buildNotifications({ lastMeta: { ...lastMeta, lastSender: '대표님' }, now: NOW });
  assert.equal(mine.length, 0, '내가 보낸 메시지는 알림이 아니다');
});

/* ---------- 3. 시트 링크 ---------- */

test('N-10 시트 링크는 확실할 때만 — 백틱 탭 → 탭으로, 키워드 하나 → 시트로, 모호하면 없음', () => {
  const hit = resolveSheetLink('시트 `1. 제품` 137행 확인', SHEETS);
  assert.equal(hit.href, 'https://docs.google.com/spreadsheets/d/SHEET-OPS/edit#gid=9');
  const keyword = resolveSheetLink('뷰티 시트 발행 검수', SHEETS);
  assert.equal(keyword.href, 'https://docs.google.com/spreadsheets/d/SHEET-BEAUTY/edit');
  assert.equal(resolveSheetLink('뷰티·리빙 같이 확인', SHEETS), null, '두 시트가 걸리면 링크하지 않는다');
  assert.equal(resolveSheetLink('시트 `없는 탭` 확인', SHEETS), null);
  assert.equal(resolveSheetLink('', SHEETS), null);
});

/* ---------- 4. 상태(읽음·숨김) — 모의 RTDB ---------- */

function mockRtdb({ readStatus = 200, writeStatus = 200, initial = null } = {}) {
  const log = [];
  const node = initial ? JSON.parse(JSON.stringify(initial)) : {};
  const fetchImpl = async (url, options = {}) => {
    const method = options.method || 'GET';
    const parsed = new URL(url);
    const target = decodeURIComponent(parsed.pathname);
    log.push({ method, url, target, body: options.body ? JSON.parse(options.body) : null, token: parsed.searchParams.get('auth') });
    if (!parsed.searchParams.get('auth')) return { ok: false, status: 401, json: async () => null };
    if (method === 'GET') {
      if (readStatus !== 200) return { ok: false, status: readStatus, json: async () => null };
      return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(node)) };
    }
    if (writeStatus !== 200) return { ok: false, status: writeStatus, json: async () => null };
    const rel = target.split(NOTIF_STATE_PATH)[1] || '';
    const key = rel.replace(/^\//, '').replace(/\.json$/, '');
    const body = options.body ? JSON.parse(options.body) : null;
    if (!key) Object.assign(node, body || {});
    else if (key === '_meta') node._meta = { ...(node._meta || {}), ...(body || {}) };
    else node[key] = { ...(node[key] || {}), ...(body || {}) };
    return { ok: true, status: 200, json: async () => true };
  };
  return { fetchImpl, log, node };
}

const token = async () => 'test-token';

test('N-11 상태 저장은 /officeData/notificationState/{key} 로 한 건씩 PATCH 한다', async () => {
  const db = mockRtdb();
  const store = createNotificationStateStore({ fetchImpl: db.fetchImpl, getIdToken: token, now: () => NOW });
  const loaded = await store.load();
  assert.equal(loaded.mode, 'server');
  assert.equal(db.log[0].method, 'GET');
  assert.ok(db.log[0].target.endsWith('/officeData/notificationState.json'), db.log[0].target);
  assert.equal(db.log[0].token, 'test-token');

  const item = buildNotifications({ view: sampleView(), now: NOW })[0];
  await store.markRead(item.key, item);
  const write = db.log.find((row) => row.method === 'PATCH' && row.target.includes(encodeURIComponent(item.key)));
  assert.ok(write, '한 건 PATCH');
  assert.ok(write.target.endsWith(`/officeData/notificationState/${encodeURIComponent(item.key)}.json`), write.target);
  assert.deepEqual(Object.keys(write.body).sort(), ['at', 'c', 'h', 'r', 't', 'v']);
  assert.equal(write.body.t, item.title, '이력 보기를 위해 제목 스냅샷만 함께 저장');
  assert.equal(write.body.h, null);

  await store.markRead(item.key, item);
  assert.equal(db.log.filter((row) => row.method === 'PATCH').length, 1, '이미 읽은 알림은 다시 쓰지 않는다');
});

test('N-12 숨김·복원·모두 읽음 — 업무 데이터는 건드리지 않고 상태만 바뀐다', async () => {
  const db = mockRtdb();
  const store = createNotificationStateStore({ fetchImpl: db.fetchImpl, getIdToken: token, now: () => NOW });
  await store.load();
  const items = buildNotifications({ view: sampleView(), now: NOW });
  const target = items.find((i) => i.category === 'approval');

  await store.hide(target.key, target);
  let applied = applyState(items, store.state(), { now: NOW });
  assert.equal(applied.find((i) => i.key === target.key).hidden, true);
  assert.equal(activeItems(applied).length, activeItems(applyState(items, emptyState(), { now: NOW })).length - 1);
  assert.equal(tabItems(applied, 'approve').length, 1, '숨겨도 승인 데이터 자체는 남는다');

  const history = historyItems(applied, store.state(), { now: NOW });
  assert.ok(history.some((row) => row.key === target.key && row.historyKind === 'hidden'), '숨긴 알림은 이력에 남는다');

  await store.restore(target.key, target);
  applied = applyState(items, store.state(), { now: NOW });
  assert.equal(applied.find((i) => i.key === target.key).hidden, false, '복원');

  await store.markAllRead(activeItems(applyState(items, store.state(), { now: NOW })));
  const allRead = applyState(items, store.state(), { now: NOW });
  assert.equal(summarize(allRead).unread, 0, '모두 읽음 — 미래 마감까지 빠짐없이');
  const bulk = db.log.find((row) => row.method === 'PATCH' && row.target.endsWith('/notificationState.json'));
  assert.ok(bulk, '모두 읽음은 노드 한 번 PATCH');
  assert.equal(bulk.body._meta.lastReadAllAt, new Date(NOW).toISOString());
  const bulkKeys = Object.keys(bulk.body).filter((k) => k !== '_meta' && k !== 'v');
  assert.ok(bulkKeys.length >= 6, `읽음 처리한 항목 ${bulkKeys.length}건`);
  assert.ok(bulkKeys.every((k) => bulk.body[k].r === new Date(NOW).toISOString()));
});

test('N-13 규칙이 막혀 있으면(403) 이 기기 저장으로 떨어지고 그 사실을 남긴다', async () => {
  const db = mockRtdb({ writeStatus: 403 });
  const memory = new Map();
  const storage = { getItem: (k) => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => memory.set(k, String(v)), removeItem: (k) => memory.delete(k) };
  const store = createNotificationStateStore({ fetchImpl: db.fetchImpl, getIdToken: token, storage, now: () => NOW });
  await store.load();
  assert.equal(store.mode(), 'server');
  const items = buildNotifications({ view: sampleView(), now: NOW });
  const ok = await store.markRead(items[0].key, items[0]);
  assert.equal(ok, false);
  assert.equal(store.mode(), 'local');
  assert.equal(store.info().lastWriteError, 'HTTP_403');
  assert.ok(store.state().entries[items[0].key].r, '이 기기에는 남는다');
  const saved = JSON.parse(memory.get(NOTIF_LOCAL_KEY));
  assert.ok(saved.entries[items[0].key], 'localStorage 에 같은 상태를 보관한다');
  const reload = createNotificationStateStore({ fetchImpl: db.fetchImpl, getIdToken: token, storage, now: () => NOW });
  assert.ok(reload.state().entries[items[0].key], '새로 고침해도 이 기기에서는 유지');
});

test('N-14 상태 노드는 평면 구조를 읽고, 오래된 항목은 정리한다', () => {
  const flat = {
    'ap-a': { r: '2026-12-04T12:00:00+09:00', h: null, t: '승인', c: 'approval', at: null, v: STATE_SCHEMA },
    _meta: { v: STATE_SCHEMA, lastReadAllAt: '2026-12-04T13:00:00+09:00' },
    v: STATE_SCHEMA
  };
  const state = normalizeState(flat);
  assert.equal(Object.keys(state.entries).length, 1);
  assert.equal(state.meta.lastReadAllAt, '2026-12-04T13:00:00+09:00');
  assert.equal(normalizeState(null).entries && Object.keys(normalizeState(null).entries).length, 0);

  const old = emptyState();
  const recent = new Date(NOW - 3600000).toISOString();
  old.entries.keep = { r: recent, h: null, t: '유지', c: 'approval', at: null };
  old.entries.drop = { r: '2026-09-01T00:00:00+09:00', h: null, t: '오래됨', c: 'approval', at: null };
  pruneState(old, { now: NOW });
  assert.ok(old.entries.keep && !old.entries.drop, '30일이 지난 상태는 버린다');
});

test('N-15 모두 읽음은 그 시각 이전 알림만 읽음으로 만든다', () => {
  const state = emptyState();
  state.meta.lastReadAllAt = '2026-12-04T12:00:00+09:00';
  const items = [
    { key: 'a', category: 'approval', title: '오래된', active: true, atISO: '2026-12-04T09:00:00+09:00', dueDate: null },
    { key: 'b', category: 'approval', title: '새것', active: true, atISO: '2026-12-04T13:00:00+09:00', dueDate: null }
  ];
  const applied = applyState(items, state, { now: NOW });
  assert.equal(applied[0].read, true);
  assert.equal(applied[1].read, false);
  assert.equal(summarize(applied).unread, 1);
});

test('N-16a 규칙이 열리기 전에 이 기기에서 저장한 기록은 서버 상태와 합쳐진다', async () => {
  const db = mockRtdb({ initial: { 'ap-b': { r: '2026-12-04T09:00:00+09:00', h: null, t: '서버 기록', c: 'approval', at: null, v: 1 } } });
  const memory = new Map();
  memory.set(NOTIF_LOCAL_KEY, JSON.stringify({
    v: STATE_SCHEMA,
    entries: { 'ap-a': { r: '2026-12-04T08:00:00+09:00', h: null, t: '이 기기 기록', c: 'approval', at: null, v: 1 } },
    meta: { lastReadAllAt: null }
  }));
  const storage = { getItem: (k) => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => memory.set(k, String(v)), removeItem: (k) => memory.delete(k) };
  const store = createNotificationStateStore({ fetchImpl: db.fetchImpl, getIdToken: token, storage, now: () => NOW });
  const out = await store.load();
  assert.equal(out.mode, 'server');
  assert.ok(store.entries()['ap-a'], '이 기기 기록 유지');
  assert.ok(store.entries()['ap-b'], '서버 기록 유지');
});

test('N-16 탭 구성은 기존 전체·알림·승인·마감 구조를 지킨다', () => {
  const applied = applyState(buildNotifications({ view: sampleView(), now: NOW }), emptyState(), { now: NOW });
  assert.equal(tabItems(applied, 'all').length, 6);
  assert.equal(tabItems(applied, 'approve').length, 2);
  assert.equal(tabItems(applied, 'deadlines').length, 3);
  assert.equal(tabItems(applied, 'notifications').length, 1, '오류가 알림 탭');
  for (const cat of Object.keys(CATEGORY)) assert.ok(CATEGORY[cat].label, `${cat} 라벨`);
});

/* ---------- 5. 화면 연결 (정적) ---------- */

test('N-17 village.html · village-s0.html 이 같은 알림센터 코드를 쓴다', () => {
  assert.equal(villageHtml, villageS0, '두 파일은 동일해야 한다(동기화 규칙)');
  for (const token of [
    'js/village-notifications.js',
    'data-nt-act="hide"',
    'data-nt-act="allread"',
    'data-nt-act="history"',
    'data-nt-act="restore"',
    'NOTIF_STATE_PATH',
    '/officeData/notificationState'
  ]) {
    assert.ok(villageHtml.includes(token), `화면 코드에 ${token}`);
  }
  assert.ok(villageHtml.includes('전체') && villageHtml.includes('수신함'), '기존 탭 구조 유지');
  assert.equal(/data-nt-act="open"[\s\S]{0,40}<\/button>\s*<button[^>]*data-nt-act="hide"/.test(villageHtml), false, '숨김과 클릭 이벤트는 분리');
});

test('N-18 알림센터는 공개 페이지에 비공개 값을 직접 심지 않는다', () => {
  const moduleSrc = fs.readFileSync(path.join(repo, 'js/village-notifications.js'), 'utf8');
  assert.ok(!/localStorage\.setItem\([^)]*officeData/i.test(moduleSrc), '업무 데이터를 공개 저장소에 쓰지 않는다');
  assert.ok(moduleSrc.includes('getIdToken'), '쓰기는 로그인 세션 토큰으로만');
  assert.ok(!/setInterval|setTimeout/.test(moduleSrc), '폴링하지 않는다(다운로드 한도 보호)');
  assert.ok(moduleSrc.includes(CHAT_SEEN_KEY), '대화방 읽음 기준을 새로 만들지 않고 재사용');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`NOTIFICATION-CENTER: ALL ${count} TEST GROUPS PASSED`);
