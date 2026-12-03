/**
 * FINAL-P07 3단계 | 실데이터 라이브 연결(읽기 전용) 검사
 *
 *  - `LIVE_DATA_APPROVED` 가 승인 값(true)이다
 *  - 값은 **로그인 세션의 ID 토큰**으로 `/officeData` 를 한 번 GET 해서만 온다(쓰기 API 없음)
 *  - 토큰 없음/응답 실패/빈 본문에서는 **숫자를 만들지 않는다**(뷰 null)
 *  - 실제 `/officeData` 모양(마감·주간 일정·직원·승인·숨김)이 화면 뷰로 매핑된다
 *  - 합성 데모(`?demo=1`)는 그대로 합성 표시를 유지한다
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  LIVE_DATA_APPROVED,
  OFFICE_DATA_PATH,
  createRtdbOfficeAdapter,
  createOfficeDataSource,
  DATA_MODE
} from '../../js/village-office-data.src.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const NOW = new Date('2026-12-02T09:00:00+09:00').getTime();
const rawLive = {
  generated_at: '2026-12-02T08:56:00+09:00',
  office: {
    agents: [
      { id: 'gomdeng', name: '곰뎅', title: 'CEO', dept: '경영총괄실', quota_status: 'normal', quota_label: '정상', status: 'working' },
      { id: 'kkoomi', name: '꼬미', title: 'CMO', dept: '콘텐츠마케팅부', quota_status: 'low', quota_label: '부족', status: 'blocked' }
    ],
    deadlines: [
      { campaign: '세라젬 마스터 V7 2차', platform: '브랜드커넥트 공구', owner: '곰뎅', due: '2026-12-01', status: '예정', deliverable: '블로그 1편', completed: false },
      { campaign: '365싱싱회수산', platform: '레뷰', owner: '꼬미', due: '2026-12-05', status: '예정', deliverable: '블로그 1편', completed: false }
    ],
    approvals: { counts: { deadline_soon: 1 }, items: [{ id: 'a1', kind: '마감 임박', title: '원고 확인', owner: '곰뎅', due: '2026-12-03' }] },
    routines: [{ time: '08:30', name: '블로그 자동화 점검', state: 'warn' }],
    blockers: [{ id: 'b1', title: '빌드 실패', owner: '꼬미', tone: 'danger' }],
    links: { sheets: { beauty: { id: 'SHEET_ID_SHOULD_NOT_APPEAR' } } }
  },
  weeklySchedule: {
    source: 'google_calendar',
    window: { start: '2026-12-02', end: '2026-12-08' },
    days: [
      { date: '2026-12-02', dow: '수', events: [{ id: 'e1', summary: '[레뷰 체험단] 방문', short: '방문', time: '18:30', allDay: false }] },
      { date: '2026-12-03', dow: '목' }
    ]
  },
  weeklyScheduleHidden: { 'due|2026-12-05': true }
};

function fakeWin(payload, { status = 200, throwOn = null } = {}) {
  const calls = [];
  return {
    calls,
    fetch: async (url, init = {}) => {
      calls.push({ url, method: init.method || 'GET' });
      if (throwOn) throw new Error(throwOn);
      return { ok: status >= 200 && status < 300, status, json: async () => payload };
    }
  };
}

test('LD-01 LIVE_DATA_APPROVED 가 승인 값(true)이다', () => {
  assert.equal(LIVE_DATA_APPROVED, true);
  assert.equal(OFFICE_DATA_PATH, '/officeData');
});

test('LD-02 기본(잠금) 모드는 값을 만들지 않는다', () => {
  const source = createOfficeDataSource({ mode: DATA_MODE.LOCKED, now: () => NOW });
  assert.equal(source.load(), null);
  assert.equal(source.view(), null);
  assert.equal(source.status(), 'locked');
  assert.equal(source.writable, false);
});

test('LD-03 live + adapter 없음 → NO_ADAPTER, 값 없음', async () => {
  const source = createOfficeDataSource({ mode: DATA_MODE.LIVE, now: () => NOW });
  assert.equal(source.load(), null);
  assert.equal(await source.refreshAsync(), null);
  assert.equal(source.error(), 'NO_ADAPTER');
  assert.equal(source.view(), null);
});

test('LD-04 토큰이 없으면 AUTH_REQUIRED (요청도 보내지 않는다)', async () => {
  const win = fakeWin(rawLive);
  const adapter = createRtdbOfficeAdapter({ win, token: async () => { throw new Error('AUTH_REQUIRED'); } });
  const source = createOfficeDataSource({ mode: DATA_MODE.LIVE, adapter, now: () => NOW });
  assert.equal(await source.refreshAsync(), null);
  assert.equal(source.error(), 'AUTH_REQUIRED');
  assert.equal(win.calls.length, 0, '토큰 없는 요청은 나가지 않는다');
});

test('LD-05 실데이터 모양이 화면 뷰로 매핑된다', async () => {
  const win = fakeWin(rawLive);
  const adapter = createRtdbOfficeAdapter({ win, token: async () => 'id-token-abc' });
  const source = createOfficeDataSource({ mode: DATA_MODE.LIVE, adapter, now: () => NOW });
  const view = await source.refreshAsync();
  assert.ok(view, 'view');
  assert.equal(view.status, 'live');
  assert.equal(view.source, 'rtdb_officeData');
  assert.equal(win.calls.length, 1);
  assert.equal(win.calls[0].method, 'GET');
  assert.ok(win.calls[0].url.includes('/officeData.json?auth=id-token-abc'), win.calls[0].url);
  assert.equal(view.agents.length, 2);
  assert.equal(view.deadlines.length, 2);
  const overdue = view.deadlines.find((d) => d.campaign.startsWith('세라젬'));
  assert.equal(overdue.dday, -1, '12-01 마감은 12-02 기준 -1일');
  assert.equal(view.approvals.length, 1);
  assert.equal(view.blockers.length, 1);
  assert.equal(view.schedule.days.length, 2);
  assert.equal(view.schedule.days[0].events.length, 1);
  assert.equal(view.schedule.days[0].isToday, true);
  assert.deepEqual(view.hiddenKeys, ['due|2026-12-05']);
  assert.equal(view.freshness.stale, false);
  assert.equal(source.status(), 'live');
});

test('LD-05b 신선도는 실제 관측(업로드) 시각 기준 — 원본 최신 시각(generated_at)을 쓰지 않는다', async () => {
  /* 실제 /officeData 모양: pushedAt(업로드 시각) + office.generated_at(원본 최신 시각).
     generated_at 이 업로드 시각보다 앞서도 신선도는 pushedAt 으로만 계산해야 합니다(꼬미 13:2x 지적). */
  const payload = {
    ...rawLive,
    pushedAt: '2026-12-02T08:30:00+09:00',
    office: { ...rawLive.office, generated_at: '2026-12-02T08:56:00+09:00', observed_at: '2026-12-02T08:29:00+09:00' }
  };
  delete payload.generated_at;
  const adapter = createRtdbOfficeAdapter({ win: fakeWin(payload), token: async () => 'id-token-abc' });
  const source = createOfficeDataSource({ mode: DATA_MODE.LIVE, adapter, now: () => NOW });
  const view = await source.refreshAsync();
  assert.equal(view.freshness.at, '2026-12-02T08:30:00+09:00', 'pushedAt 을 관측 시각으로 쓴다');
  assert.equal(view.freshness.hours, 0.5);
  assert.equal(view.freshness.stale, false);
});

test('LD-06 응답 실패(401)에서는 값을 만들지 않는다', async () => {
  const win = fakeWin({ error: 'Permission denied' }, { status: 401 });
  const adapter = createRtdbOfficeAdapter({ win, token: async () => 'id-token-abc' });
  const source = createOfficeDataSource({ mode: DATA_MODE.LIVE, adapter, now: () => NOW });
  assert.equal(await source.refreshAsync(), null);
  assert.equal(source.error(), 'LOAD_FAILED');
  assert.equal(source.view(), null);
});

test('LD-07 네트워크 예외·빈 본문에서도 숫자를 만들지 않는다', async () => {
  const failing = createOfficeDataSource({
    mode: DATA_MODE.LIVE,
    adapter: createRtdbOfficeAdapter({ win: fakeWin(null, { throwOn: 'network' }), token: async () => 't' }),
    now: () => NOW
  });
  assert.equal(await failing.refreshAsync(), null);
  assert.equal(failing.error(), 'LOAD_FAILED');

  const empty = createOfficeDataSource({
    mode: DATA_MODE.LIVE,
    adapter: createRtdbOfficeAdapter({ win: fakeWin(null), token: async () => 't' }),
    now: () => NOW
  });
  assert.equal(await empty.refreshAsync(), null);
  assert.equal(empty.error(), 'LOAD_FAILED');
});

test('LD-08 adapter 는 읽기만 한다 (쓰기 메서드 없음)', () => {
  const adapter = createRtdbOfficeAdapter({ win: fakeWin(rawLive), token: async () => 't' });
  const keys = Object.keys(adapter).sort();
  assert.deepEqual(keys, ['load', 'loadAsync']);
  for (const forbidden of ['save', 'set', 'put', 'patch', 'delete', 'write']) {
    assert.equal(forbidden in adapter, false, forbidden);
  }
});

test('LD-09 합성 데모는 그대로 합성으로 표시된다', () => {
  const source = createOfficeDataSource({ mode: DATA_MODE.DEMO, now: () => NOW });
  const view = source.load();
  assert.equal(view.status, 'demo');
  assert.equal(view.source, 'synthetic_fixture');
  assert.equal(createOfficeDataSource({ mode: DATA_MODE.DEMO, now: () => NOW }).writable, false);
});

test('LD-10 배선 — live 모드·토큰 함수·이벤트가 실행 번들에 들어 있다', () => {
  const src = fs.readFileSync(path.join(repo, 'js/village-integration.src.js'), 'utf8');
  assert.ok(src.includes('createRtdbOfficeAdapter'));
  assert.ok(src.includes('getIdToken'), 'ID 토큰으로만 읽는다');
  assert.ok(src.includes('pav:office-data'));
  assert.ok(src.includes('refreshOfficeData'));
  const bundle = fs.readFileSync(path.join(repo, 'js/village-integration.js'), 'utf8');
  assert.ok(bundle.includes('pav:office-data'), '번들 재생성 필요');
  assert.ok(bundle.includes('/officeData'), '번들에 실데이터 경로가 있어야 한다');
  assert.ok(bundle.includes('NO_ADAPTER') && bundle.includes('FETCH_UNAVAILABLE'), '어댑터 실패 코드가 번들에 있어야 한다');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`FINAL-P07 LIVE DATA: ALL ${count} TEST GROUPS PASSED`);
