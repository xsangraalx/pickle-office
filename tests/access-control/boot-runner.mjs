/**
 * 브라우저 부트 스모크 러너 — **시나리오 하나를 새 프로세스에서** 실행하고 결과를 JSON 으로 냅니다.
 *
 * 왜 프로세스를 나누는가: 부트 스크립트는 `window` 전역에 붙는 즉시 실행 함수라,
 * 한 프로세스에서 두 번 불러 오면 두 번째가 실행되지 않습니다(모듈 캐시). 새 프로세스가 실제 첫 진입과 같습니다.
 *
 *   node tests/access-control/boot-runner.mjs <scenario>
 */
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

import { FIREBASE_PUBLIC_CONFIG } from '../../integration/access-control/config.mjs';
import { hashEmailSync } from '../../integration/access-control/hash.mjs';
import { createFakeDocument, createFakeStorage } from './fake-dom.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const PROJECT = FIREBASE_PUBLIC_CONFIG.projectId;
// 부트 스크립트는 실제 시계로 토큰 만료를 봅니다. 고정 날짜는 그 날이 지나면 만료로 판정되어
// 시나리오가 흔들리므로, 실행 시각 기준으로 만료를 잡습니다.
const NOW = Date.now();
const ALLOWED_EMAIL = 'allowed.owner@example.test';

const scenario = process.argv[2] || 'locked';

const HOSTS = {
  'demo-prod': { hostname: 'xsangraalx.github.io', search: '?demo=1&view=3d' },
  'demo-dev': { hostname: 'localhost', search: '?demo=1' },
  locked: { hostname: 'xsangraalx.github.io', search: '' },
  denied: { hostname: 'xsangraalx.github.io', search: '' },
  'no-sdk': { hostname: 'xsangraalx.github.io', search: '', withFirebase: false }
};

const config = HOSTS[scenario];
if (!config) {
  console.log(JSON.stringify({ ok: false, error: `unknown scenario ${scenario}` }));
  process.exit(2);
}

const document = createFakeDocument();
const historyCalls = [];
const authListeners = [];
const auth = {
  currentUser: null,
  signOutCalls: 0,
  onAuthStateChanged(cb) { authListeners.push(cb); return () => {}; },
  setPersistence() { return Promise.resolve(); },
  signOut() { auth.signOutCalls += 1; auth.currentUser = null; return Promise.resolve(); },
  emit(user) { auth.currentUser = user; for (const cb of [...authListeners]) cb(user); }
};
const authFn = () => auth;
authFn.Auth = { Persistence: { LOCAL: 'local' } };

const window = {
  document,
  location: { hostname: config.hostname, search: config.search, pathname: '/village-s0.html', hash: '' },
  history: { replaceState: (...args) => historyCalls.push(args) },
  firebase: config.withFirebase === false ? undefined : {
    apps: [{ options: { projectId: PROJECT } }],
    initializeApp: () => ({ options: { projectId: PROJECT } }),
    auth: authFn
  },
  sessionStorage: createFakeStorage(),
  localStorage: createFakeStorage(),
  setInterval: () => null,
  addEventListener: () => {}
};

globalThis.window = globalThis;
for (const key of ['document', 'location', 'history', 'firebase', 'sessionStorage', 'localStorage', 'setInterval']) {
  Object.defineProperty(globalThis, key, { value: window[key], configurable: true, writable: true });
}
Object.defineProperty(globalThis, 'window', { value: window, configurable: true, writable: true });

function makeUser({ email, uid }) {
  return {
    uid,
    email,
    emailVerified: true,
    getIdTokenResult: async () => ({
      claims: {
        iss: `https://securetoken.google.com/${PROJECT}`,
        aud: PROJECT,
        sub: uid,
        exp: Math.floor(NOW / 1000) + 3600,
        email,
        email_verified: true
      }
    }),
    getIdToken: async () => 'id-token'
  };
}

const waitFor = (predicate, timeoutMs = 4000) => new Promise((resolve, reject) => {
  const started = Date.now();
  const tick = () => {
    let value;
    try { value = predicate(); } catch { value = false; }
    if (value) return resolve(value);
    if (Date.now() - started > timeoutMs) return reject(new Error('timeout'));
    setTimeout(tick, 10);
  };
  tick();
});

async function main() {
  await import(pathToFileURL(path.join(repo, 'js/village-access-boot.js')).href);
  await waitFor(() => window.VillageAccess);

  if (scenario === 'denied') {
    auth.emit(makeUser({ email: 'stranger@example.test', uid: 'uid-stranger' }));
    await waitFor(() => window.VillageAccess.authState().accessState === 'denied');
  }
  await new Promise((resolve) => setTimeout(resolve, 30));

  const state = window.VillageAccess.authState();
  console.log(JSON.stringify({
    ok: true,
    scenario,
    villageAccess: Boolean(window.VillageAccess),
    gateMounted: Boolean(document.getElementById('village-access-gate')),
    documentAccess: document.documentElement.getAttribute('data-village-access'),
    accessState: state.accessState,
    state: state.state,
    code: state.code,
    signOutCalls: auth.signOutCalls,
    historyCalls: historyCalls.map((call) => call[2]),
    demoBlocked: window.__villageDemoBlocked === true,
    error: window.__villageAccessError || null,
    areas: {
      hq: window.VillageAccess.canAccess('hq').allowed,
      revenue: window.VillageAccess.canAccess('revenue').allowed,
      mandalart: window.VillageAccess.canAccess('mandalart').allowed
    },
    diagnostics: window.VillageAccessDiagnostics ? window.VillageAccessDiagnostics() : null,
    allowedHashPrefix: hashEmailSync(ALLOWED_EMAIL).slice(0, 32)
  }));
}

main().catch((error) => {
  console.log(JSON.stringify({ ok: false, scenario, error: String((error && error.message) || error) }));
  process.exit(1);
});
