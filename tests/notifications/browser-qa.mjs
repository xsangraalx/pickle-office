/**
 * 🔔 통합 알림센터 v2 — 헤드리스 브라우저 검증 (PC + 모바일 390×844)
 *
 * 실제 `village.html` 을 로컬 http 로 띄우고, Firebase 만 **모의 RTDB**로 바꿔서
 *  · KST 날짜·시각 표시와 최신순 정렬
 *  · 미확인/확인 시각 구분
 *  · X 숨김 · 모두 읽음 · 상단 배지 숫자
 *  · 클릭 이동(승인 → 결재 화면, 마감 → 마감 화면, 메시지 → 대화방, 외부 → 연동 대기)
 *  · 수신함 이력 보기 · 복원 · 중복 방지
 *  · 새로 고침 후에도 읽음/숨김 유지(모의 RTDB 에 실제 PATCH 됐는지)
 *  · 콘솔 오류 0건
 * 을 확인합니다. 운영 Firebase·실데이터에는 접속하지 않습니다.
 *
 * 실행:
 *   NODE_PATH=/workspace/.pwtest/node_modules node tests/notifications/browser-qa.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
/* playwright 는 이 저장소의 의존성이 아닙니다(운영 사이트 무관). QA 환경의 모듈을 씁니다. */
const PW = process.env.PW_MODULE || '/workspace/.pwtest/node_modules/playwright/index.js';
const pw = await import(PW);
const chromium = pw.chromium || (pw.default && pw.default.chromium);

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '../..');
const OUT = process.env.QA_OUT || '/workspace/.tmp/notif/shots';
const PORT = Number(process.env.QA_PORT || 8911);
const BASE = `http://127.0.0.1:${PORT}`;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2'
};

/* ---------- 모의 RTDB ---------- */
const NOW_MS = Date.parse('2026-12-04T21:40:00+09:00');
const iso = (kstOffsetMinutes) => new Date(NOW_MS + kstOffsetMinutes * 60000).toISOString();

const OFFICE_DATA = {
  observedAt: '2026-12-04T12:30:00Z',
  pushedAt: '2026-12-04T12:31:00Z',
  pushedBy: '꼬미',
  schema: 1,
  office: {
    name: 'QA 사무실',
    generated_at: '2026-12-04T07:40:00+09:00',
    agents: [
      { id: 'gomdeng', name: '곰뎅', title: 'CEO', dept: '경영총괄실', quota_status: 'normal', quota_label: '정상', status: 'working' },
      { id: 'kkomi', name: '꼬미', title: 'CMO', dept: '콘텐츠마케팅부', quota_status: 'normal', quota_label: '정상', status: 'working' }
    ],
    approvals: {
      counts: { check_needed: 2, deadline_soon: 1, publish_pending: 0 },
      items: [
        { kind: '확인 필요', owner: '곰뎅', due: '2026-12-04', title: '08:00 발행 검수 3일 연속 미실행 — 예약·로그 확인', ask: '뷰티 시트 운영 검수 예약이 실제 등록돼 있는지 확인' },
        { kind: '발행 대기', owner: '꼬미', title: '리빙 원고 3편 발행 순서 확인', ask: '발행 순서 확인', createdAt: '2026-12-04T10:20:00Z' }
      ]
    },
    deadlines: [
      { id: 'q-today', campaign: '세라젬 마스터 V7 2차', platform: '레뷰', owner: '곰뎅', due: '2026-12-04', status: '원고 작성 중', deliverable: '블로그 1편', completed: false, kind: '공동구매' },
      { id: 'q-over', campaign: '포항 구룡포 과메기', platform: '브랜드커넥트', owner: '포로리', due: '2026-12-01', status: '미완료', deliverable: '블로그 1편', completed: false, kind: '체험단' },
      { id: 'q-done', campaign: '아**셀 2차', platform: '레뷰', owner: '곰뎅', due: '2026-12-03', status: '완료', completed: true, kind: '공동구매' }
    ],
    blockers: [],
    routines: [],
    links: { sheets: {} }
  },
  weeklySchedule: { v: 1, days: [], eventCount: 0 }
};

const SHEETS = {
  beauty: { id: 'SHEET-BEAUTY', label: '뷰티 블로그 자동화', tabs: [{ gid: 2000111801, name: '운영 검수' }, { gid: 0, name: '콘텐츠관리' }] },
  living: { id: 'SHEET-LIVING', label: '리빙 블로그 자동화', tabs: [{ gid: 5, name: '콘텐츠관리' }] }
};

const META = { lastMessageAt: Date.parse('2026-12-04T20:55:00+09:00'), lastSender: '꼬미', lastSenderId: 'kkomi' };

const rtdb = {
  state: {},
  log: [],
  denyPatch: false,   // 규칙 미반영 상태(403) 재현용
  reset() { this.state = {}; this.log = []; }
};

function rtdbNode(pathname) {
  if (pathname === '/officeData') return OFFICE_DATA;
  if (pathname === '/officeData/office/links/sheets') return SHEETS;
  if (pathname === '/officeData/notificationState') return Object.keys(rtdb.state).length ? rtdb.state : null;
  if (pathname === '/meta') return META;
  if (pathname.startsWith('/officeData/notificationState/')) {
    const key = decodeURIComponent(pathname.split('/').pop());
    return rtdb.state[key] || null;
  }
  return null;
}

function applyPatch(pathname, body) {
  if (pathname === '/officeData/notificationState' || pathname === '/officeData/notificationState/') {
    for (const [k, v] of Object.entries(body || {})) {
      if (v === null) { delete rtdb.state[k]; continue; }
      if (k === '_meta') { rtdb.state._meta = { ...(rtdb.state._meta || {}), ...v }; continue; }
      rtdb.state[k] = { ...(rtdb.state[k] || {}), ...v };
      for (const [f, val] of Object.entries(v)) if (val === null) delete rtdb.state[k][f];
    }
    return true;
  }
  if (pathname.startsWith('/officeData/notificationState/')) {
    const key = decodeURIComponent(pathname.split('/').pop());
    const prev = rtdb.state[key] || {};
    rtdb.state[key] = { ...prev, ...body };
    for (const [f, val] of Object.entries(body || {})) if (val === null) delete rtdb.state[key][f];
    return true;
  }
  return false;
}

function startServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, BASE);
    const file = path.join(REPO, decodeURIComponent(url.pathname) === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(REPO)) { res.writeHead(403); res.end('no'); return; }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
      fs.createReadStream(file).pipe(res);
    });
  });
  return new Promise((resolve) => server.listen(PORT, '127.0.0.1', () => resolve(server)));
}

const results = [];
/* 한 단계가 화면(3D 렌더) 때문에 멈춰도 전체가 멈추지 않게 합니다. */
async function step(name, fn, ms = 20000) {
  const t0 = Date.now();
  let timer = null;
  try {
    const out = await Promise.race([
      fn(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`STEP_TIMEOUT ${name}`)), ms); })
    ]);
    console.log(`  · ${name} ${Date.now() - t0}ms`);
    return out;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 렌더러가 바빠 evaluate 가 돌아오지 않아도 검증 전체가 멈추지 않게 합니다. */
async function safeEval(page, fn, arg, ms = 12000) {
  try {
    return await Promise.race([
      page.evaluate(fn, arg),
      new Promise((resolve) => setTimeout(() => resolve('__TIMEOUT__'), ms))
    ]);
  } catch (error) {
    console.log('  · evaluate 실패', String(error.message || error).slice(0, 80));
    return '__ERROR__';
  }
}

/* 3D 캔버스가 있는 화면은 전체 스크린샷이 느리므로, 확인에 필요한 부분(드로어)만 담습니다. */
async function shot(page, name, selector = '#drawer') {
  try {
    /* 3D 캔버스가 매 프레임 그려져 Playwright 의 '안정된 화면' 대기가 끝나지 않습니다.
       CDP 로 현재 화면을 그대로 잘라 담습니다(대기 없음). */
    const box = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.min(r.width, window.innerWidth), height: Math.min(r.height, window.innerHeight) };
    }, selector);
    if (!box || box.width < 2 || box.height < 2) return;
    /* 3D 렌더 루프를 잠깐 멈춰 화면을 고정합니다 — 그래야 캡처가 끝납니다. */
    await page.evaluate(() => {
      if (!window.__qaRAF) { window.__qaRAF = window.requestAnimationFrame; window.requestAnimationFrame = () => 0; }
    }).catch(() => { });
    await sleep(350);
    const client = await page.context().newCDPSession(page);
    /* 3D 프레임이 느리면 캡처가 끝나지 않을 수 있어 8초에서 포기합니다(검증 흐름을 막지 않음). */
    const out = await Promise.race([
      client.send('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 1 }, captureBeyondViewport: false }),
      new Promise((resolve) => setTimeout(() => resolve(null), 8000))
    ]);
    if (!out) { console.log(`SHOT-SKIP ${name} — 캡처 대기 초과`); await client.detach().catch(() => { }); return; }
    fs.writeFileSync(path.join(OUT, name), Buffer.from(out.data, 'base64'));
    await client.detach().catch(() => { });
    await page.evaluate(() => { if (window.__qaRAF) { window.requestAnimationFrame = window.__qaRAF; window.__qaRAF = null; } }).catch(() => { });
  } catch (error) {
    console.log(`SHOT-SKIP ${name} — ${String(error.message || error).slice(0, 80)}`);
  }
}

async function openPage(browser, opts) {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await openPageOnce(browser, opts);
    } catch (error) {
      lastError = error;
      console.log(`  · open retry ${attempt} — ${String(error.message || error).slice(0, 90)}`);
    }
  }
  throw lastError;
}
async function openPageOnce(browser, { width, height, mobile, dpr }) {
  const ctx = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: dpr || 1, isMobile: Boolean(mobile), hasTouch: Boolean(mobile),
    locale: 'ko-KR', timezoneId: 'Asia/Seoul', reducedMotion: 'reduce'
  });
  const log = { console: [], errors: [], failed: [] };
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') log.console.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => log.errors.push(String((e && e.message) || e).slice(0, 300)));
  page.on('requestfailed', (r) => {
    const u = r.url();
    if (/firebasejs|gstatic\.com\/firebasejs/.test(u)) return;
    log.failed.push({ url: u.slice(0, 160), err: (r.failure() && r.failure().errorText) || '' });
  });

  await ctx.route('**/*', async (route) => {
    const u = route.request().url();
    if (/\/js\/village-access-boot\.js(\?|$)/.test(u)) {
      return route.fulfill({ status: 200, contentType: 'text/javascript', body: '// QA: 접근 게이트 비움(정적 검증용)' });
    }
    if (/firebasejs/.test(u)) {
      return route.fulfill({ status: 200, contentType: 'text/javascript', body: '/* QA: Firebase SDK 대신 모의 객체 */' });
    }
    if (/firebaseio\.com|firebasedatabase\.app|firebase\.googleapis\.com|identitytoolkit|securetoken/.test(u)) {
      const parsed = new URL(u);
      const nodePath = decodeURIComponent(parsed.pathname).replace(/\.json$/, '');
      const method = route.request().method();
      rtdb.log.push({ method, path: nodePath, auth: parsed.searchParams.get('auth'), body: route.request().postData() });
      if (method === 'GET') {
        const value = rtdbNode(nodePath);
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(value) });
      }
      if (method === 'PATCH' || method === 'PUT' || method === 'POST') {
        if (rtdb.denyPatch && nodePath.startsWith('/officeData/notificationState')) {
          return route.fulfill({ status: 403, contentType: 'application/json', body: '{"error":"Permission denied"}' });
        }
        const body = route.request().postData() ? JSON.parse(route.request().postData()) : null;
        applyPatch(nodePath, body);
        return route.fulfill({ status: 200, contentType: 'application/json', body: 'true' });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: 'true' });
    }
    return route.continue();
  });

  await page.addInitScript(() => {
    const noop = () => {};
    window.firebase = {
      apps: [{}],
      initializeApp: noop,
      auth: () => ({
        currentUser: { uid: 'qa-owner', email: 'owner@example.com', getIdToken: async () => 'qa-token' },
        onAuthStateChanged: noop,
        signOut: async () => { }
      }),
      database: () => ({
        ref: () => ({
          orderByChild() { return this; }, limitToLast() { return this; }, on: noop, off: noop, child() { return this; },
          push: () => ({ set: async () => { } })
        })
      })
    };
  });

  page.setDefaultTimeout(15000);
  await page.goto(`${BASE}/village.html`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.__pavReady === true, null, { timeout: 150000 });
  await page.waitForFunction(() => {
    const l = document.getElementById('loading');
    return l && l.style.display === 'none';
  }, null, { timeout: 60000 });
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' });
  /* 알림 모듈이 붙고 live 데이터(/officeData)가 도착할 때까지 */
  await page.waitForFunction(() => window.PAV_SYSTEM && document.querySelector('#bellBadge'), null, { timeout: 30000 });
  await page.waitForFunction(() => {
    const b = document.getElementById('bellBadge');
    return b && (b.hidden || /^\d|9\+$/.test(b.textContent || ''));
  }, null, { timeout: 30000 });
  await sleep(900);
  return { ctx, page, log };
}

const readRows = (page) => page.evaluate(() => [...document.querySelectorAll('#drawer .nt-row')].map((row) => ({
  key: row.getAttribute('data-nt-key'),
  title: (row.querySelector('.nt-title') || {}).textContent || '',
  time: (row.querySelector('.nt-time') || {}).textContent || '',
  unread: row.classList.contains('is-unread'),
  hasX: Boolean(row.querySelector('[data-nt-act="hide"]')),
  xBox: (() => { const b = row.querySelector('[data-nt-act="hide"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right }; })(),
  rowBox: (() => { const r = row.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right }; })(),
  go: (row.querySelector('.nt-go') || {}).textContent || ''
})));

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  rtdb.reset();
  const server = await startServer();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--lang=ko-KR'] });

  /* ---------------- PC 1440×900 ---------------- */
  let { ctx, page, log } = await openPage(browser, { width: 1440, height: 900 });

  const badge = await page.evaluate(() => {
    const b = document.getElementById('bellBadge');
    return { hidden: b.hidden, text: b.textContent, title: document.getElementById('btnBell').title };
  });
  check('PC-01 상단 배지가 미확인 건수를 보여 준다', !badge.hidden && Number(badge.text) > 0, `${badge.text} · ${badge.title}`);

  await step('open-bell', async () => { await page.click('#btnBell', { force: true }); });
  await step('wait-rows', async () => { await page.waitForSelector('#drawer:not([hidden]) .nt-row', { timeout: 15000 }); });
  await sleep(400);
  await shot(page, 'pc-drawer-all.png');

  let rows = await readRows(page);
  check('PC-02 알림 행이 데이터에서 만들어졌다', rows.length >= 3, `${rows.length}건`);
  const stampRe = /^(마감 )?\d{2}\.\d{2}\s\([일월화수목금토]\)(\s\d{2}:\d{2})?/;
  check('PC-03 모든 행에 KST 날짜·시각이 표시된다', rows.every((r) => stampRe.test(r.time)), rows.map((r) => r.time).join(' | '));
  check('PC-04 마감은 마감일로, 나머지는 발생 시각으로 표기된다', rows.some((r) => r.time.startsWith('마감 ')) && rows.some((r) => /\d{2}:\d{2}/.test(r.time)), rows.map((r) => r.time).join(' | '));
  const kstOk = rows.some((r) => r.time === '12.04 (금) 19:20'); // 10:20Z = 19:20 KST
  check('PC-05 UTC 저장 시각을 KST 로 바꿔 보여 준다', kstOk, rows.map((r) => r.time).join(' | '));
  check('PC-06 미확인 알림은 시각적으로 구분된다', rows.filter((r) => r.unread).length === rows.length && await page.evaluate(() => getComputedStyle(document.querySelector('#drawer .nt-row.is-unread')).backgroundImage !== 'none'));

  const order = await page.evaluate(() => [...document.querySelectorAll('#drawer .nt-row')].map((r) => r.getAttribute('data-nt-key')));
  check('PC-07 중복 없이 한 번씩만 나온다', new Set(order).size === order.length, `${order.length}건`);

  /* X 는 우측 상단, 행 클릭과 분리 */
  const first = rows[0];
  check('PC-08 X 버튼이 행 우측 상단에 있다', first.hasX && first.xBox.right <= first.rowBox.right + 6 && first.xBox.y - first.rowBox.y < 20,
    `x=${Math.round(first.xBox.x)}, rowRight=${Math.round(first.rowBox.right)}`);

  const beforeHide = rows.length;
  await step('hide-first', async () => { await page.click(`#drawer .nt-row[data-nt-key="${first.key}"] [data-nt-act="hide"]`, { force: true }); });
  await sleep(600);
  rows = await readRows(page);
  const patch = rtdb.log.find((r) => r.method === 'PATCH' && r.path === `/officeData/notificationState/${first.key}`);
  check('PC-09 X 를 누르면 목록에서 숨겨진다', rows.length === beforeHide - 1 && !rows.some((r) => r.key === first.key), `${beforeHide} → ${rows.length}`);
  check('PC-10 숨김 상태가 RTDB(/officeData/notificationState)에 저장된다', Boolean(patch) && JSON.parse(patch.body).h && patch.auth === 'qa-token', patch ? patch.path : 'PATCH 없음');
  check('PC-11 숨겨도 승인 데이터는 남는다', await page.evaluate(() => window.PAV_SYSTEM.officeData().approvals.length) === 2);

  /* 모두 읽음 → 배지 0 */
  await step('allread', async () => { await page.click('#drawer [data-nt-act="allread"]', { force: true }); });
  await sleep(700);
  const afterAll = await page.evaluate(() => ({
    badgeHidden: document.getElementById('bellBadge').hidden,
    badgeText: document.getElementById('bellBadge').textContent,
    unreadRows: document.querySelectorAll('#drawer .nt-row.is-unread').length,
    state: Object.keys((window.__qaState || {}))
  }));
  check('PC-12 모두 읽음 — 미확인 행이 사라지고 배지가 꺼진다', afterAll.unreadRows === 0 && afterAll.badgeHidden, `배지 ${afterAll.badgeText}`);
  const bulk = rtdb.log.filter((r) => r.method === 'PATCH' && r.path === '/officeData/notificationState').pop();
  check('PC-13 모두 읽음이 서버에 기록된다', Boolean(bulk) && Boolean(JSON.parse(bulk.body)._meta.lastReadAllAt), bulk ? bulk.path : '없음');

  /* 탭 이동: 알림 / 승인 / 마감 / 수신함 */
  await shot(page, 'pc-drawer-read.png');
  await step('tab-approve', async () => { await page.click('#drawer [data-dt="approve"]', { force: true }); });
  await sleep(350);
  const approveRows = (await readRows(page)) || [];
  check('PC-14 승인 탭은 승인 알림만 보여 준다', approveRows.length === 2 && approveRows.every((r) => r.go === '결재 화면'), approveRows.map((r) => r.go).join(','));
  await step('open-approve-row', async () => { await page.click(`#drawer .nt-row[data-nt-key="${approveRows[0].key}"] .nt-title`, { force: true }); });
  await sleep(400);
  const modal = await page.evaluate(() => {
    const m = document.getElementById('modal');
    return { hidden: m.hidden, title: (m.querySelector('h3') || {}).textContent || '', actions: [...m.querySelectorAll('.ma .btn')].map((b) => b.textContent) };
  });
  check('PC-15 승인 알림을 누르면 결재 화면(상세+승인 대기함)이 열린다', !modal.hidden && /승인|발행|검수/.test(modal.title) && modal.actions.some((a) => /승인 대기함/.test(a)) && modal.actions.some((a) => /시트 열기/.test(a)), `${modal.title} · ${modal.actions.join(',')}`);
  await page.evaluate(() => { const x = document.getElementById('modalClose'); if (x) x.click(); });
  await sleep(200);

  await step('tab-all-for-urgent', async () => { await page.click('#drawer [data-dt="all"]', { force: true }); });
  await sleep(350);
  const urgentInAll = await page.evaluate(() => Boolean(document.querySelector('#drawer .nt-row[data-nt-p="urgent"]')));
  check('PC-17 지난 마감은 긴급으로 표시된다', urgentInAll);
  await step('tab-deadlines', async () => { await page.click('#drawer [data-dt="deadlines"]', { force: true }); });
  await sleep(400);
  const deadlineTab = await page.evaluate(() => {
    const body = document.getElementById('drBody');
    return {
      text: body.textContent || '',
      kindChips: body.querySelectorAll('[data-ddkind]').length,
      bar: Boolean(body.querySelector('[data-nt-act="allread"]')),
      ddRows: body.querySelectorAll('.dd').length
    };
  });
  check('PC-16 마감 탭은 기존 마감 센터(유형 필터·건수)를 그대로 두고 알림 바를 얹는다', /미완료 마감/.test(deadlineTab.text) && deadlineTab.kindChips >= 2 && deadlineTab.ddRows >= 2 && deadlineTab.bar, `chips ${deadlineTab.kindChips} · rows ${deadlineTab.ddRows}`);
  await shot(page, 'pc-drawer-deadlines.png');

  /* 수신함 이력 보기 + 복원 */
  await step('tab-inbox', async () => { await page.click('#drawer [data-dt="inbox"]', { force: true }); });
  await sleep(400);
  await step('history', async () => { await page.click('#drawer [data-nt-act="history"]', { force: true }); });
  await sleep(400);
  const hist = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#drawer .nt-hist .nt-row')];
    return { count: rows.length, labels: rows.map((r) => (r.querySelector('.mini') || {}).textContent || ''), restores: document.querySelectorAll('#drawer [data-nt-act="restore"]').length };
  });
  check('PC-18 수신함 이력 보기에 숨김·완료 알림이 나온다', hist.count >= 2 && hist.labels.includes('숨김') && hist.labels.includes('완료'), `${hist.count}건 · ${hist.labels.join(',')}`);
  await shot(page, 'pc-inbox-history.png');
  const restoreKey = await safeEval(page, () => {
    const btn = document.querySelector('#drawer [data-nt-act="restore"]');
    return btn ? btn.getAttribute('data-nt-key') : null;
  });
  await step('restore', async () => { await page.click('#drawer [data-nt-act="restore"]', { force: true }); });
  await sleep(700);
  const restored = rtdb.log.filter((r) => r.method === 'PATCH' && r.path === `/officeData/notificationState/${restoreKey}`).pop();
  check('PC-19 복원하면 다시 활성 목록으로 돌아온다', Boolean(restored) && JSON.parse(restored.body).h === null, restored ? `h=${JSON.parse(restored.body).h}` : 'PATCH 없음');
  await step('tab-all', async () => { await page.click('#drawer [data-dt="all"]', { force: true }); });
  await sleep(400);
  const backRows = await readRows(page);
  check('PC-20 복원된 알림이 전체 목록에 다시 보인다', backRows.some((r) => r.key === first.key));

  /* 대화방 연결 */
  await step('tab-notifications', async () => { await page.click('#drawer [data-dt="notifications"]', { force: true }); });
  await sleep(400);
  const msgRow = (await readRows(page)).find((r) => r.go === '대화방 열기');
  let chatOk = false;
  if (msgRow) {
    await step('open-chat-row', async () => { await page.click(`#drawer .nt-row[data-nt-key="${msgRow.key}"] .nt-title`, { force: true }); });
    await sleep(900);
    chatOk = await page.evaluate(() => {
      const board = document.getElementById('staffBoard');
      return Boolean(board && !board.hidden);
    });
  }
  check('PC-21 직원 메시지 알림을 누르면 대화방이 열린다', Boolean(msgRow) && chatOk, msgRow ? msgRow.title : '메시지 알림 없음');
  await page.evaluate(() => { const b = document.getElementById('staffClose'); if (b) b.click(); });
  await sleep(400);

  /* 새로 고침 후 상태 유지 */
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.__pavReady === true, null, { timeout: 150000 });
  await sleep(2500);
  await step('reload-open', async () => { await page.click('#btnBell', { force: true }); await page.waitForSelector('#drawer:not([hidden]) .nt-row', { timeout: 15000 }); });
  await sleep(700);
  const afterReload = await readRows(page);
  check('PC-22 새로 고침해도 읽음·숨김 상태가 유지된다(서버 상태)', afterReload.every((r) => !r.unread) && afterReload.length > 0, `${afterReload.length}건 · 미확인 ${afterReload.filter((r) => r.unread).length}`);
  const badgeReload = await page.evaluate(() => document.getElementById('bellBadge').hidden);
  check('PC-23 새로 고침 후 배지도 같은 상태를 따른다', badgeReload === true);

  check('PC-24 콘솔 오류 0건', log.errors.length === 0 && log.console.length === 0, [...log.errors, ...log.console].slice(0, 3).join(' | '));
  check('PC-25 실패한 요청 없음(외부 CDN 제외)', log.failed.length === 0, log.failed.slice(0, 2).map((f) => f.url).join(' | '));
  await ctx.close();

  /* ---------------- 모바일 390×844 ---------------- */
  ({ ctx, page, log } = await openPage(browser, { width: 390, height: 844, mobile: true, dpr: 2 }));
  await step('mobile-open', async () => { await page.click('#btnBell', { force: true }); await page.waitForSelector('#drawer:not([hidden]) .nt-row', { timeout: 15000 }); });
  await sleep(700);
  await shot(page, 'mobile-drawer-all.png');

  const m = await page.evaluate(() => {
    const drawer = document.getElementById('drawer');
    const body = document.getElementById('drBody');
    const row = document.querySelector('#drawer .nt-row');
    const x = document.querySelector('#drawer [data-nt-act="hide"]');
    const tabs = [...document.querySelectorAll('#drawer .drtab')];
    const d = drawer.getBoundingClientRect();
    return {
      overflowX: Math.max(0, body.scrollWidth - body.clientWidth),
      pageOverflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      drawer: { x: d.x, y: d.y, w: d.width, h: d.height, bottom: d.bottom },
      row: row ? (() => { const r = row.getBoundingClientRect(); return { x: r.x, w: r.width, top: r.top }; })() : null,
      xBox: x ? (() => { const r = x.getBoundingClientRect(); return { w: r.width, h: r.height, right: r.right }; })() : null,
      tabsInView: tabs.every((t) => { const r = t.getBoundingClientRect(); return r.x >= 0 && r.right <= window.innerWidth + 1; }),
      tabCount: tabs.length,
      allReadVisible: Boolean(document.querySelector('#drawer [data-nt-act="allread"]'))
    };
  });
  check('M-01 모바일에서도 하단 시트로 열리고 가로 넘침이 없다', m.overflowX === 0 && m.pageOverflow === 0 && m.drawer.bottom <= 845, JSON.stringify(m.drawer));
  check('M-02 모바일에서 X 버튼 손가락 영역이 충분하다(≥24px)', m.xBox && m.xBox.w >= 24 && m.xBox.h >= 24, m.xBox ? `${m.xBox.w}×${m.xBox.h}` : '없음');
  check('M-03 다섯 탭이 한 화면에 들어온다', m.tabsInView && m.tabCount === 5, `${m.tabCount}개`);
  check('M-04 모두 읽음 버튼이 보인다', m.allReadVisible);

  const mRows = await readRows(page);
  check('M-05 모바일에서도 KST 시각이 표시된다', mRows.length > 0 && mRows.every((r) => stampRe.test(r.time)), mRows.map((r) => r.time).join(' | '));

  const mFirst = mRows[0];
  await step('mobile-hide', async () => { await page.click(`#drawer .nt-row[data-nt-key="${mFirst.key}"] [data-nt-act="hide"]`, { force: true }); });
  await sleep(600);
  const mAfter = await readRows(page);
  check('M-06 모바일에서도 X 숨김이 동작한다', mAfter.length === mRows.length - 1);

  await step('tab-deadlines', async () => { await page.click('#drawer [data-dt="deadlines"]', { force: true }); });
  await sleep(400);
  await shot(page, 'mobile-drawer-deadlines.png');
  check('M-07 모바일 마감 탭 가로 넘침 없음', await page.evaluate(() => { const b = document.getElementById('drBody'); return b.scrollWidth <= b.clientWidth + 1; }));
  check('M-08 모바일 콘솔 오류 0건', log.errors.length === 0 && log.console.length === 0, [...log.errors, ...log.console].slice(0, 2).join(' | '));

  await ctx.close();

  /* ---------------- 규칙 미반영(403) 상태의 화면 동작 ---------------- */
  rtdb.reset();
  rtdb.denyPatch = true;
  ({ ctx, page, log } = await openPage(browser, { width: 1440, height: 900 }));
  await step('deny-open', async () => { await page.click('#btnBell', { force: true }); await page.waitForSelector('#drawer:not([hidden]) .nt-row', { timeout: 15000 }); });
  await sleep(600);
  const denyRows = await readRows(page);
  await step('deny-hide', async () => { await page.click(`#drawer .nt-row[data-nt-key="${denyRows[0].key}"] [data-nt-act="hide"]`, { force: true }); });
  await sleep(900);
  const deny = await page.evaluate(() => ({
    rows: document.querySelectorAll('#drawer .nt-row').length,
    toast: (document.getElementById('toast') || {}).textContent || '',
    note: [...document.querySelectorAll('#drawer .nt-note')].map((n) => n.textContent).join(' | '),
    warn: Boolean(document.querySelector('#drawer .nt-note.is-warn')),
    badge: (document.getElementById('bellBadge') || {}).textContent || ''
  }));
  check('D-01 규칙이 막혀 있어도 X 숨김은 이 기기에서 동작한다', deny.rows === denyRows.length - 1, `${denyRows.length} → ${deny.rows}`);
  const denyAttempts = rtdb.log.filter((r) => r.method === 'PATCH' && r.path.startsWith('/officeData/notificationState')).length;
  check('D-02 저장 위치를 화면에 숨기지 않고 알린다', /이 기기에서만/.test(deny.toast), deny.toast.slice(0, 60));
  check('D-03 규칙 안내 문구가 드로어에 남는다', deny.warn && /규칙/.test(deny.note) && /이 기기에만/.test(deny.note), deny.note.slice(0, 80));
  check('D-05 403 확인 뒤에는 같은 세션에서 다시 쓰지 않는다(콘솔 소음 방지)', denyAttempts <= 1, `PATCH 시도 ${denyAttempts}회`);
  /* 규칙이 없을 때 브라우저가 남기는 403 리소스 로그 1건은 예상된 결과입니다(JS 예외 아님). */
  const denyNoise = [...log.errors, ...log.console];
  const denyReal = denyNoise.filter((line) => !/403|Failed to load resource/i.test(String(line)));
  check('D-04 403 상황에서 JS 예외·콘솔 오류가 없다(예상된 403 리소스 로그 1건 제외)', denyReal.length === 0, denyReal.slice(0, 2).join(' | '));
  rtdb.denyPatch = false;
  await ctx.close();

  await browser.close();
  server.close();

  const failed = results.filter((r) => !r.ok);
  console.log(`\nNOTIF-BROWSER-QA: ${results.length - failed.length}/${results.length} PASS`);
  fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify({ at: new Date().toISOString(), results, patches: rtdb.log.filter((r) => r.method !== 'GET').map((r) => ({ path: r.path, body: r.body })) }, null, 2));
  if (failed.length) {
    console.log('실패: ' + failed.map((f) => f.name).join(', '));
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('QA ERROR', error);
  process.exit(2);
});
