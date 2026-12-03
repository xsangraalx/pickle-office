/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 운영 화면의 공개 데모 진입 제거
 *
 * 왜: `?demo=1` 은 합성 fixture 로 Office·Data 모듈 경로를 통과시키는 **개발·검증용** 스위치입니다.
 * 운영 주소에서 그 스위치가 살아 있으면 방문자가 "데모"라는 이름으로 화면에 들어올 수 있고,
 * 잠금 화면이 있어도 우회 경로가 생긴 것처럼 보입니다. 그래서 운영에서는 **입구 자체를 닫습니다.**
 *
 * 방식: 잠금 게이트 스크립트(`js/village-access-boot.js`)가 페이지의 데모 판독 코드보다 **먼저** 실행되어
 * 운영 호스트에서 `demo` 파라미터를 지웁니다(`history.replaceState`). 개발 호스트는 그대로 둡니다.
 * (판독 코드를 고치지 않으므로 포로리 파일을 건드리지 않습니다.)
 */

export const DEMO_CODE = Object.freeze({
  ALLOWED_DEVELOPMENT: 'DEMO_ALLOWED_DEVELOPMENT',
  DISABLED_PRODUCTION: 'DEMO_DISABLED_IN_PRODUCTION',
  NOT_REQUESTED: 'DEMO_NOT_REQUESTED'
});

const DEVELOPMENT_HOSTS = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|::1)$/i;
const DEVELOPMENT_SUFFIX = /\.(local|localhost|test)$/i;

/** 운영/개발 구분 — 파일(`file:`)로 열었거나 로컬 호스트면 개발로 봅니다. */
export function isDevelopmentHost(hostname) {
  const host = typeof hostname === 'string' ? hostname.trim() : '';
  if (host === '') return true;
  return DEVELOPMENT_HOSTS.test(host) || DEVELOPMENT_SUFFIX.test(host);
}

export function stripParam(search, name = 'demo') {
  const raw = typeof search === 'string' ? search : '';
  if (raw === '') return { search: raw, removed: false };
  const prefix = raw.startsWith('?') ? '?' : '';
  const params = new URLSearchParams(prefix ? raw.slice(1) : raw);
  if (!params.has(name)) return { search: raw, removed: false };
  params.delete(name);
  const rest = params.toString();
  return { search: rest === '' ? '' : `${prefix}${rest}`, removed: true };
}

/**
 * 데모 진입 허용 판정.
 * @param {{hostname?:string, search?:string, allowDemoInDevelopment?:boolean}} input
 */
export function guardDemoEntry({ hostname = '', search = '', allowDemoInDevelopment = true } = {}) {
  const development = isDevelopmentHost(hostname);
  const requested = typeof search === 'string' && new URLSearchParams(search.startsWith('?') ? search.slice(1) : search).has('demo');
  if (!requested) {
    return Object.freeze({ allowed: false, strip: false, requested: false, development, code: DEMO_CODE.NOT_REQUESTED });
  }
  if (development && allowDemoInDevelopment) {
    return Object.freeze({ allowed: true, strip: false, requested: true, development, code: DEMO_CODE.ALLOWED_DEVELOPMENT });
  }
  return Object.freeze({ allowed: false, strip: true, requested: true, development, code: DEMO_CODE.DISABLED_PRODUCTION });
}

/**
 * 운영 호스트에서 데모 파라미터를 주소에서 제거합니다(히스토리 항목은 늘리지 않음).
 * @param {{search?:string, pathname?:string, hash?:string, history?:object, location?:object}} input
 */
export function stripDemoFromLocation({ search = '', pathname = '/', hash = '', history = null, location = null } = {}) {
  const source = typeof search === 'string' ? search : (location && location.search) || '';
  const { search: next, removed } = stripParam(source, 'demo');
  const path = pathname || (location && location.pathname) || '/';
  const tail = hash || (location && location.hash) || '';
  const url = `${path}${next}${tail}`;
  if (removed && history && typeof history.replaceState === 'function') {
    try { history.replaceState(null, '', url); } catch { /* 주소를 못 바꿔도 게이트는 잠근다 */ }
  }
  return Object.freeze({ removed, url });
}

const DEMO_SURFACE_PATTERNS = Object.freeze([
  { id: 'demo_query', pattern: /\?demo=1/, label: '데모 URL 스위치' },
  { id: 'demo_reader', pattern: /new URLSearchParams\(\s*location\.search\s*\)[^;\n]*demo/, label: '데모 파라미터 판독' },
  { id: 'demo_button', pattern: /공개\s*데모|데모로\s*보기|샘플로\s*보기/, label: '공개 데모 진입 버튼' },
  { id: 'demo_auto', pattern: /autoDemo|demoEntryButton|autoEnterDemo/, label: '자동 데모 진입' }
]);

const GUARD_TAG = /<script[^>]+src=["'][^"']*village-access-boot\.js["']/i;

/** 화면 파일에서 데모 표면을 찾습니다(운영 화면 감사용). */
export function scanDemoSurface(html) {
  const text = typeof html === 'string' ? html : '';
  const findings = [];
  for (const rule of DEMO_SURFACE_PATTERNS) {
    const match = rule.pattern.exec(text);
    if (!match) continue;
    const index = match.index;
    findings.push(Object.freeze({
      id: rule.id,
      label: rule.label,
      index,
      line: text.slice(0, index).split('\n').length,
      excerpt: text.slice(index, index + 60).split('\n')[0]
    }));
  }
  return Object.freeze(findings);
}

/**
 * 운영 화면 감사 — 데모 진입이 실제로 막혀 있는지 한 번에 판정합니다.
 *
 * 차단으로 보는 경우
 *  - `공개 데모` 버튼·자동 진입 흔적이 남아 있음
 *  - 데모를 읽는 코드가 있는데 **게이트 스크립트가 먼저 오지 않음**(= 운영에서 못 막음)
 *
 * 차단으로 보지 않는 경우: 코드 안에 데모 판독 자체가 있고 게이트가 그보다 먼저 실행되는 경우(합성 검증 경로 유지).
 */
export function auditDemoSurface(html) {
  const findings = scanDemoSurface(html);
  const order = assertDemoGuardOrder(html);
  const blocking = findings.filter((finding) => finding.id === 'demo_button' || finding.id === 'demo_auto');
  const demoReadable = findings.some((finding) => finding.id === 'demo_query' || finding.id === 'demo_reader');
  const blocks = blocking.length > 0 || (demoReadable && !order.ok);
  return Object.freeze({
    ok: !blocks,
    blocking,
    findings,
    order,
    reason: blocks
      ? (blocking.length > 0 ? '공개 데모 진입 버튼/자동 진입이 남아 있음' : '데모 판독이 게이트보다 먼저 실행됨')
      : '데모 없음 또는 게이트가 먼저 실행됨'
  });
}

/**
 * 게이트 스크립트가 데모 판독보다 먼저 오는지 확인합니다(적용 확인용).
 * 이 순서가 지켜져야 운영에서 `?demo=1` 이 무력화됩니다.
 */
export function assertDemoGuardOrder(html) {
  const text = typeof html === 'string' ? html : '';
  const guard = GUARD_TAG.exec(text);
  const reader = /new URLSearchParams\(\s*location\.search\s*\)/.exec(text);
  const guardIndex = guard ? guard.index : -1;
  const readerIndex = reader ? reader.index : -1;
  const ok = guardIndex >= 0 && (readerIndex < 0 || guardIndex < readerIndex);
  return Object.freeze({
    ok,
    guardIndex,
    readerIndex,
    guardPresent: guardIndex >= 0,
    readerPresent: readerIndex >= 0,
    detail: ok
      ? (readerIndex < 0 ? '게이트만 있고 데모 판독 없음' : '게이트가 데모 판독보다 먼저 실행됨')
      : (guardIndex < 0 ? '게이트 스크립트 없음' : '데모 판독이 게이트보다 먼저 실행됨')
  });
}
