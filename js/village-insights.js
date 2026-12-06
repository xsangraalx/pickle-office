/**
 * 무작위 인사이트 — 마을 화면 위에 얹는 부트 (2026-12-06)
 *
 * 왜 별도 파일인가
 *  - 마을 번들(`js/village-final.js`)은 이미 빌드된 상태라 다시 말지 않습니다(기존 기능 무손상 원칙).
 *  - 그래서 이 파일이 ① 하단 독(dock)에 `인사이트` 버튼을 하나 더 붙이고,
 *    ② 마을에서 **러닝센터**를 고르면 정보 패널에 `무작위 인사이트` 버튼을 붙입니다.
 *    화면 코드(integration/insights)는 **누를 때만** 내려받습니다.
 *
 * 여는 방법
 *  - 하단 독의 `인사이트` 버튼
 *  - 마을에서 러닝센터 선택 → `무작위 인사이트` 버튼
 *  - 주소에 `?insights=1` (바로 열기) · `?insights=demo` (합성 데모, RTDB 읽기 0)
 *
 * 저장
 *  - 로그인: RTDB `insightsPrivate/{uid}` (소유자만) — `insights-store.mjs` 참고
 *  - 사진: **Google 드라이브**의 앱 전용 폴더(`Pickle Office - 무작위 인사이트`)에 두고, RTDB 에는 참조만
 *    (`drive.mjs`). 드라이브를 쓸 수 없을 때(데모·비로그인)는 브라우저 localStorage 에만 보관합니다.
 *  - 로그인·소유자 판정은 기존 접근제어(`VillageAccess`)를 그대로 씁니다. 새 인증 코드 없음.
 */

import { FIREBASE_WEB_CONFIG } from './village-firebase-config.mjs';

const BUILD = '20261207a';
const BUILDING_ID = 'learning';
const BUTTON_LABEL = '무작위 인사이트';
const DOCK_ID = 'insights';
const DEMO_LOCAL_KEY = 'village.insights.demo.v1';

function readFlag(name, win) {
  const query = new URLSearchParams(win.location?.search ?? '');
  if (query.has(name)) return query.get(name);
  const inner = query.get('f');
  if (inner && inner.includes('?')) return new URLSearchParams(inner.slice(inner.indexOf('?') + 1)).get(name);
  return null;
}

/** 기존 접근제어에서 로그인 세션을 그대로 읽습니다(토큰은 매번 새로). */
function createSessionReader(win) {
  return async function session() {
    try {
      const firebase = win.firebase;
      const auth = firebase && typeof firebase.auth === 'function' ? firebase.auth() : null;
      const user = auth && auth.currentUser ? auth.currentUser : null;
      if (!user || typeof user.getIdToken !== 'function') return null;
      const access = win.VillageAccess;
      const state = access && typeof access.authState === 'function' ? access.authState() : null;
      if (state && state.signedIn === false) return null;
      const token = await user.getIdToken();
      if (!token) return null;
      return { uid: user.uid, token };
    } catch (error) {
      return null;
    }
  };
}

function localOnlySession() {
  return async () => null;
}

async function createLiveSource(win) {
  const { createInsightsStore } = await import(`../integration/insights/insights-store.mjs?v=${BUILD}`);
  const { SEED_ITEMS } = await import(`../integration/insights/seeds.mjs?v=${BUILD}`);
  const { createDriveClient, driveErrorText } = await import(`../integration/insights/drive.mjs?v=${BUILD}`);
  const { analyzeLink, buildLearningItem } = await import(`../integration/insights/analyze.mjs?v=${BUILD}`);
  const { createLearningStore } = await import(`../integration/insights/learning-store.mjs?v=${BUILD}`);
  const { readTextFromImage } = await import(`../integration/insights/ocr.mjs?v=${BUILD}`);
  const store = createInsightsStore({
    databaseURL: FIREBASE_WEB_CONFIG.databaseURL,
    getSession: createSessionReader(win),
    fetcher: win.fetch.bind(win),
    storage: win.localStorage
  });
  /* 러닝센터(/learningHub) 는 같은 ID 토큰·같은 규칙을 그대로 씁니다. */
  const learningStore = createLearningStore({
    databaseURL: FIREBASE_WEB_CONFIG.databaseURL,
    getSession: createSessionReader(win),
    fetcher: win.fetch.bind(win)
  });
  /* 사진은 드라이브로 — 토큰은 메모리에만 두고, 올릴 때 한 번 동의를 받습니다. */
  const drive = createDriveClient({
    getFirebase: () => win.firebase,
    fetcher: win.fetch.bind(win)
  });
  return {
    seeds: SEED_ITEMS,
    load: () => store.load(),
    put: item => store.put(item),
    remove: id => store.remove(id),
    saveDismissed: list => store.saveDismissed(list),
    analyze: input => analyzeLink(input, { fetcher: win.fetch.bind(win) }),
    learning: {
      build: item => buildLearningItem(item, { owner: '대표님' }),
      publish: item => learningStore.publish(item),
      unpublish: args => learningStore.unpublish(args),
      update: args => learningStore.updateMirror(args)
    },
    ocr: {
      readText: ({ image, onProgress }) => readTextFromImage({ image, onProgress })
    },
    drive: {
      state: () => drive.state(),
      connect: () => drive.connect(),
      upload: photos => drive.uploadMany(photos),
      openImage: ref => drive.openImage(ref),
      errorText: driveErrorText
    }
  };
}

/** 데모 — 네트워크를 전혀 쓰지 않습니다. 데모 전용 localStorage 키를 씁니다. */
async function createDemoSource(win) {
  const { createInsightsStore } = await import(`../integration/insights/insights-store.mjs?v=${BUILD}`);
  const { SEED_ITEMS } = await import(`../integration/insights/seeds.mjs?v=${BUILD}`);
  const { analyzeLink } = await import(`../integration/insights/analyze.mjs?v=${BUILD}`);
  const { readTextFromImage } = await import(`../integration/insights/ocr.mjs?v=${BUILD}`);
  const store = createInsightsStore({
    databaseURL: FIREBASE_WEB_CONFIG.databaseURL,
    getSession: localOnlySession(),
    fetcher: win.fetch.bind(win),
    storage: win.localStorage,
    localKey: DEMO_LOCAL_KEY
  });
  const demoStorage = { mode: 'local', label: '데모', note: '합성 데모입니다. 사진은 이 브라우저(데모 키)에만 저장됩니다.', writable: true };
  return {
    seeds: SEED_ITEMS,
    load: async () => {
      const data = await store.load();
      return { ...data, storage: demoStorage };
    },
    put: async item => ({ ...(await store.put(item)), storage: demoStorage }),
    remove: async id => ({ ...(await store.remove(id)), storage: demoStorage }),
    saveDismissed: list => store.saveDismissed(list),
    /* 데모는 네트워크를 쓰지 않습니다 — 주소 규칙으로만 분류합니다(제목은 사이트 이름까지). */
    analyze: input => analyzeLink(input, { fetcher: null }),
    ocr: {
      readText: ({ image, onProgress }) => readTextFromImage({ image, onProgress })
    }
    /* 데모에는 러닝센터 전송이 없습니다 — 로그인·RTDB 쓰기를 하지 않습니다. */
  };
}

/* ------------------------------------------------------------------ 화면 */
const state = { board: null, pending: null, demo: false, hooked: false, dockTimer: null };

async function openBoard(win, { demo = false } = {}) {
  if (state.pending) return state.pending;
  state.pending = (async () => {
    if (!state.board || state.demo !== demo) {
      if (state.board) {
        try { state.board.destroy(); } catch (error) { /* 무시 */ }
      }
      const source = demo ? await createDemoSource(win) : await createLiveSource(win);
      const { createInsightBoard } = await import(`../integration/insights/ui/mount.mjs?v=${BUILD}`);
      state.board = createInsightBoard({ source });
      state.demo = demo;
    }
    state.board.open();
    return state.board;
  })();
  try {
    return await state.pending;
  } finally {
    state.pending = null;
  }
}

/* -------------------------------------------------------------- 하단 독 */
const DOCK_ICON = '<path d="M12 3.4l1.9 4.6 4.6 1.9-4.6 1.9L12 16.5l-1.9-4.7L5.5 9.9l4.6-1.9z"/><path d="M17.6 15.4l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>';

function mountDockButton(win, doc, demo) {
  const dock = doc.getElementById('dockIn');
  if (!dock) return false;
  if (dock.querySelector(`[data-dock="${DOCK_ID}"]`)) return true;
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'dbtn';
  button.setAttribute('data-dock', DOCK_ID);
  button.setAttribute('data-insights-open', '1');
  button.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${DOCK_ICON}</svg><span class="t-full">무작위 인사이트</span><span class="t-short">인사이트</span>`;
  button.addEventListener('click', () => {
    openBoard(win, { demo }).catch(error => {
      (win.__pavErrors = win.__pavErrors || []).push(`insights: ${error && error.message ? error.message : error}`);
    });
  });
  dock.append(button);
  return true;
}

function watchDock(win, doc, demo) {
  const attempt = () => {
    if (mountDockButton(win, doc, demo)) return true;
    return false;
  };
  if (attempt()) return;
  let tries = 0;
  const timer = win.setInterval(() => {
    tries += 1;
    if (attempt() || tries > 40) win.clearInterval(timer);
  }, 250);
  state.dockTimer = timer;

  const dock = doc.getElementById('dockIn');
  if (dock && typeof win.MutationObserver === 'function') {
    /* 독이 다시 그려지면(화면 폭 변경 등) 버튼을 한 번 더 붙입니다. */
    const observer = new win.MutationObserver(() => {
      if (!dock.querySelector(`[data-dock="${DOCK_ID}"]`)) mountDockButton(win, doc, demo);
    });
    observer.observe(dock, { childList: true });
  }
}

/* ------------------------------------------------------------ 건물 패널 */
function hookBuildingPanel(win, doc, demo) {
  if (state.hooked) return;
  state.hooked = true;
  doc.addEventListener('pav:building-select', event => {
    const id = event && event.detail && event.detail.id;
    const existing = doc.querySelector('[data-insights-open="2"]');
    if (existing && existing.isConnected) existing.remove();
    if (id !== BUILDING_ID) return;
    win.setTimeout(() => placePanelButton(win, doc, demo), 240);
  });
}

function placePanelButton(win, doc, demo) {
  const pane = doc.getElementById('tab-info');
  if (!pane || pane.hidden) return;
  if (pane.querySelector('[data-insights-open="2"]')) return;
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'btn';
  button.setAttribute('data-insights-open', '2');
  button.textContent = BUTTON_LABEL;
  button.addEventListener('click', () => {
    openBoard(win, { demo }).catch(error => {
      (win.__pavErrors = win.__pavErrors || []).push(`insights: ${error && error.message ? error.message : error}`);
    });
  });
  const actions = pane.querySelector('[data-vd-actions]');
  (actions || pane).append(button);
}

/* ------------------------------------------------------------------ 부트 */
async function boot(win = window, doc = document) {
  const flag = readFlag('insights', win);
  const demo = flag === 'demo';
  watchDock(win, doc, demo);
  hookBuildingPanel(win, doc, demo);
  if (flag === '1' || demo) {
    return openBoard(win, { demo });
  }
  return null;
}

boot().catch(error => {
  (window.__pavErrors = window.__pavErrors || []).push(`insights-load: ${error && error.message ? error.message : error}`);
});

export { boot, createDemoSource, createLiveSource, openBoard, readFlag, mountDockButton };
