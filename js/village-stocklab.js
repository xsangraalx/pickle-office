/**
 * 주식연구소 3탭 — 마을 화면 위에 얹는 부트 (2026-12-06)
 *
 * 왜 별도 파일인가
 *  - 마을 번들(`js/village-final.js`)은 이미 빌드된 상태라 다시 말지 않습니다(기존 기능 무손상 원칙).
 *  - 그래서 이 파일이 `pav:building-select` 이벤트만 듣고, 주식연구소를 고를 때 화면 안에
 *    `주식연구소 3탭` 버튼을 하나 더 붙입니다. 3탭 모듈은 **누를 때만** 내려받습니다.
 *
 * 여는 방법
 *  - 마을에서 주식연구소 건물 선택 → `주식연구소 3탭` 버튼
 *  - 주소에 `?stocklab=1` (바로 열기) · `?stocklab=demo` (합성 데모, RTDB 읽기 0)
 *
 * 데이터
 *  - 개인 장부: `investmentPrivate/{uid}/ledger` (소유자만 · RTDB 규칙으로 강제)
 *  - 시세·공시 캐시: `village/stockLab/*` (워커가 쓰고 화면은 읽기만)
 *  - 로그인·소유자 판정은 기존 접근제어(`VillageAccess` · `PAV_OWNER_VERIFIED`)를 그대로 씁니다.
 *    새 인증 코드를 만들지 않습니다.
 *  - 읽기는 **화면을 열 때 한 번**, 그리고 60초 캐시 안에서만 다시 읽습니다(무료 한도 보호).
 */

import { FIREBASE_WEB_CONFIG } from './village-firebase-config.mjs';

const CACHE_TTL_MS = 60_000;
const BUTTON_LABEL = '주식연구소 3탭';

function toArray(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') return Object.values(value);
  return [];
}

function readFlag(name, win) {
  const query = new URLSearchParams(win.location?.search ?? '');
  if (query.has(name)) return query.get(name);
  const inner = query.get('f');
  if (inner && inner.includes('?')) return new URLSearchParams(inner.slice(inner.indexOf('?') + 1)).get(name);
  return null;
}

function readAuth(win) {
  const firebase = win.firebase;
  const auth = firebase && typeof firebase.auth === 'function' ? firebase.auth() : null;
  const user = auth && auth.currentUser ? auth.currentUser : null;
  const access = win.VillageAccess;
  const state = access && typeof access.authState === 'function' ? access.authState() : null;
  return {
    user,
    signedIn: Boolean(user || (state && state.signedIn)),
    uid: (user && user.uid) || (state && state.uid) || null,
    ownerVerified: win.PAV_OWNER_VERIFIED === true,
    ownerUid: (win.PAV_OWNER_VERIFY && win.PAV_OWNER_VERIFY.uid) || null
  };
}

/** 소유자 세션 — 저장소(`private-ledger-store.mjs`)가 요구하는 모양으로만 돌려줍니다. */
function createSession(win) {
  return async () => {
    const auth = readAuth(win);
    if (!auth.user) throw new Error('Owner authentication required');
    const verdictUid = auth.ownerUid;
    const ownerVerified = auth.ownerVerified && (verdictUid === null || verdictUid === auth.user.uid);
    if (!ownerVerified) throw new Error('Owner authentication required');
    const token = typeof auth.user.getIdToken === 'function' ? await auth.user.getIdToken() : null;
    if (!token) throw new Error('Owner authentication required');
    return { ownerVerified, uid: auth.user.uid, token };
  };
}

/** 캐시 노드 읽기 — 실패는 값 없음으로 돌려주고 화면이 상태로 표시합니다(추측 금지). */
function createCacheReader(win, session) {
  const cache = new Map();
  return async function read(path) {
    const hit = cache.get(path);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;
    const { token } = await session();
    const url = `${FIREBASE_WEB_CONFIG.databaseURL}/${path}.json?auth=${encodeURIComponent(token)}`;
    const response = await win.fetch(url, { cache: 'no-store', referrerPolicy: 'no-referrer' });
    if (!response.ok) throw new Error(`HTTP_${response.status}`);
    const value = await response.json();
    cache.set(path, { at: Date.now(), value });
    return value;
  };
}

/** 데모 소스 — 네트워크를 전혀 쓰지 않습니다(합성 값, 저장 없음). */
async function createDemoSource() {
  const demo = await import('../integration/investment-center/ui/demo.mjs');
  const service = demo.createDemoService();
  await service.load();
  const demoSession = () => ({ authenticated: true, ownerVerified: true, demo: true });
  return {
    demo: true,
    status: () => 'DEMO',
    session: demoSession,
    policies: () => [],
    resolveTicker: name => {
      const directory = demo.demoDirectory();
      const found = [...directory.holdings, ...directory.watchlist].find(item => item.name === name);
      return found ? found.ticker : null;
    },
    tradesForForm: () => service.trades(),
    saveAllTrades: trades => service.replaceAll(trades),
    mountVerifiedForm: null,
    async load() {
      const views = service.views();
      return {
        summary: views.summary,
        holdings: views.holdings,
        feed: views.feed,
        swingItems: demo.demoStockItems(),
        trades: service.trades().length,
        opening: 0,
        session: demoSession(),
        status: 'DEMO'
      };
    },
    record: text => service.record(text),
    addTrade: fields => service.addTrade(fields),
    onMode: async () => {},
    onClose: () => {}
  };
}

/** 실제 소스 — 승인 계정·소유자만 개인 장부를 읽습니다. */
async function createLiveSource(win) {
  const [{ createStockLabService, CACHE_PATHS }, { createPrivateLedgerStore }] = await Promise.all([
    import('../integration/investment-center/stocklab-service.mjs'),
    import('../integration/investment-center/private-ledger-store.mjs')
  ]);
  const session = createSession(win);
  const readCache = createCacheReader(win, session);
  const store = createPrivateLedgerStore({
    databaseURL: FIREBASE_WEB_CONFIG.databaseURL,
    getSession: session,
    fetcher: win.fetch.bind(win)
  });

  let service = null;
  let loadedOnce = false;
  let market = { quotes: {}, feed: null, swing: null, policies: [], directory: {} };

  async function readOpening() {
    const auth = readAuth(win);
    if (!auth.user) throw new Error('Owner authentication required');
    return toArray(await readCache(`investmentPrivate/${auth.user.uid}/ledger/opening`));
  }

  async function readMarket() {
    const [quotes, feed, swing, rates] = await Promise.all([
      readCache(CACHE_PATHS.quotes).catch(() => null),
      readCache(CACHE_PATHS.feed).catch(() => null),
      readCache(CACHE_PATHS.swing).catch(() => null),
      readCache(CACHE_PATHS.rates).catch(() => null)
    ]);
    market = {
      quotes: quotes && typeof quotes === 'object' ? quotes : {},
      feed: feed && typeof feed === 'object' ? feed : null,
      swing: swing && typeof swing === 'object' ? swing : null,
      policies: rates ? toArray(rates.policies ?? rates) : [],
      directory: quotes && typeof quotes === 'object' ? quotes : {}
    };
    return market;
  }

  async function ensureService() {
    if (service) return service;
    await readMarket().catch(() => {});
    const items = Array.isArray(market.swing) ? market.swing : (market.swing && Array.isArray(market.swing.items) ? market.swing.items : null);
    service = createStockLabService({
      store,
      readOpening,
      policies: market.policies,
      quotes: market.quotes,
      feed: market.feed,
      swing: items ? { items } : null
    });
    return service;
  }

  const liveSession = () => {
    const auth = readAuth(win);
    return { authenticated: auth.signedIn, ownerVerified: auth.ownerVerified };
  };

  return {
    demo: false,
    status: () => (service ? service.status() : null),
    session: liveSession,
    policies: () => (service ? service.policies() : []),
    resolveTicker: name => {
      const target = String(name ?? '').replace(/\s+/g, '');
      const entries = [
        ...(service ? service.views().holdings.rows : []).map(row => ({ name: row.name, ticker: row.ticker })),
        ...Object.entries(market.directory).map(([ticker, quote]) => ({ name: quote && quote.name, ticker }))
      ];
      const found = entries.find(item => item.name && String(item.name).replace(/\s+/g, '') === target);
      return found ? found.ticker : null;
    },
    tradesForForm: () => (service ? service.trades().map(trade => ({ ...trade, symbol: trade.ticker })) : []),
    saveAllTrades: next => (service ? service.replaceAll(next) : Promise.reject(new Error('PRIVATE_STORAGE_REQUIRED'))),
    mountVerifiedForm: null,
    async load({ force = false } = {}) {
      const active = await ensureService();
      /* 저장소 읽기는 화면을 처음 열 때와 `force`(다시 열기)일 때만 합니다. */
      if (!loadedOnce || force) {
        await active.load();
        loadedOnce = true;
      }
      const views = active.views();
      return {
        summary: views.summary,
        holdings: views.holdings,
        feed: views.feed,
        swingItems: views.swingItems,
        trades: active.trades().length,
        opening: active.opening().length,
        session: liveSession(),
        status: views.status
      };
    },
    record: text => service.record(text),
    addTrade: fields => service.addTrade(fields),
    onMode: async () => {},
    onClose: () => {}
  };
}

/** 검증 수수료 폼(`trade-form.mjs`) — 수수료율 검증표가 있을 때만 엽니다. */
function attachVerifiedForm(source) {
  return async slot => {
    const policies = source.policies();
    if (!policies.length) throw new Error('수수료율 검증표가 없습니다.');
    const { mountTradeForm } = await import('../integration/investment-center/trade-form.mjs');
    return mountTradeForm(slot, {
      load: async () => ({ trades: source.tradesForForm(), version: null }),
      save: async next => source.saveAllTrades(next),
      policies,
      defaults: { market: policies[0].market, product: policies[0].product, broker: policies[0].broker },
      onChange: () => {}
    });
  };
}

/* ------------------------------------------------------------------ *
 * 화면 하나만 만들고, 건물 패널 버튼은 한 번만 연결합니다.
 * ------------------------------------------------------------------ */
const state = { screen: null, source: null, button: null, hooked: false, pending: null, pageEpoch: 0 };

async function openScreen(win, { demo = false, pageHost = null } = {}) {
  if (state.pending) return state.pending;
  const epoch = state.pageEpoch;
  const canMount = () => !pageHost || (epoch === state.pageEpoch && win.VillageAccess?.authorize() === true);
  const request = (async () => {
    if (!state.screen) {
      const source = demo ? await createDemoSource() : await createLiveSource(win);
      const { createStockLabScreen } = await import('../integration/investment-center/ui/mount.mjs?v=20261209-page');
      if (!canMount()) return null;
      if (!demo) source.mountVerifiedForm = attachVerifiedForm(source);
      state.source = source;
      state.screen = createStockLabScreen({ source, pageHost });
    }
    if (!canMount()) return null;
    state.screen.open();
    return state.screen;
  })();
  state.pending = request;
  try {
    return await request;
  } finally {
    if (state.pending === request) state.pending = null;
  }
}

function hookBuildingPanel(win, doc, demo) {
  if (state.hooked) return;
  state.hooked = true;
  doc.addEventListener('pav:building-select', event => {
    const id = event && event.detail && event.detail.id;
    if (id !== 'investment') {
      if (state.button && state.button.isConnected) state.button.remove();
      return;
    }
    win.setTimeout(() => placeButton(win, doc, demo), 240);
  });
}

function placeButton(win, doc, demo) {
  const pane = doc.getElementById('tab-info');
  if (!pane || pane.hidden) return;
  if (state.button && state.button.isConnected) return;
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'btn';
  button.setAttribute('data-stocklab-open', '1');
  button.textContent = BUTTON_LABEL;
  button.addEventListener('click', () => {
    openScreen(win, { demo }).catch(error => {
      (win.__pavErrors = win.__pavErrors || []).push(`stocklab: ${error && error.message ? error.message : error}`);
    });
  });
  const actions = pane.querySelector('[data-vd-actions]');
  (actions || pane).append(button);
  state.button = button;
}

// Existing village gate owns the login and owner verdict. On the page
// route, do not initialize the live service against an unresolved session.
function bootStockPage(win, doc, pageHost) {
  const loading = pageHost.firstElementChild.cloneNode(true);
  const openIfAuthorized = () => {
    if (win.VillageAccess?.authorize() !== true || state.screen) return;
    return openScreen(win, { pageHost }).catch(() => {
      if (win.VillageAccess?.authorize() === true) {
        loading.textContent = '주식연구소를 불러오지 못했습니다.';
        pageHost.replaceChildren(loading);
      }
    });
  };
  doc.addEventListener('pav:owner-checked', openIfAuthorized);
  doc.addEventListener('pickle:auth-cleared', () => {
    state.pageEpoch++;
    state.screen?.destroy();
    state.screen = null; state.pending = null; state.source = null;
    loading.textContent = '주식연구소를 불러오는 중입니다…';
    pageHost.replaceChildren(loading);
  });
  if (win.PAV_OWNER_VERIFIED === true || win.PAV_OWNER_VERIFY != null) return openIfAuthorized();
  return null;
}

async function boot(win = window, doc = document) {
  const flag = readFlag('stocklab', win), demo = flag === 'demo';
  const pageHost = flag === '1' ? doc.getElementById('av-stocklab-page') : null;
  if (pageHost) return bootStockPage(win, doc, pageHost);
  hookBuildingPanel(win, doc, demo);
  return flag === '1' || demo ? openScreen(win, { demo }) : null;
}

boot().catch(error => {
  (window.__pavErrors = window.__pavErrors || []).push(`stocklab-load: ${error && error.message ? error.message : error}`);
});

export { boot, createDemoSource, createLiveSource, openScreen, readAuth, readFlag };
