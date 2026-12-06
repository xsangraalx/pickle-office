/**
 * INVESTMENT-CENTER v3.2 | 비공개 저장 · 공개 산출물 가드 (§9)
 *
 * 명세 v3.2 §9
 *  - 화면과 기능은 GitHub Pages, **개인 투자 데이터는 인증된 비공개 저장 영역**.
 *  - 기존 Firebase 비공개 저장 구조를 먼저 씁니다(권한 변경은 별도 승인 — 이 모듈은 규칙을 바꾸지 않음).
 *  - 공개 GitHub 저장소·HTML·JS·공개 JSON 에 개인 투자 데이터를 저장하지 않습니다.
 *  - 데이터 변경 시 필요한 부분만 저장합니다.
 *
 * 경로 설계
 *  - 이미 읽기 권한이 있는 `/village` 아래에 둡니다. 화면은 기존 인증(허용 계정)으로 읽고,
 *    쓰기는 서버(서비스 계정)만 합니다. **새 규칙·권한 변경 없이** 동작합니다.
 */

export const STORAGE_ROOT = 'village/stockLab';

export const STORAGE_PATHS = Object.freeze({
  root: STORAGE_ROOT,
  meta: `${STORAGE_ROOT}/meta`,
  holdings: `${STORAGE_ROOT}/holdings`,
  trades: `${STORAGE_ROOT}/trades`,
  watchlist: `${STORAGE_ROOT}/watchlist`,
  quotes: `${STORAGE_ROOT}/quotes`,
  feed: `${STORAGE_ROOT}/feed`,
  briefings: `${STORAGE_ROOT}/briefings`,
  analysisRequests: `${STORAGE_ROOT}/analysisRequests`
});

/** 개인 값으로 취급하는 키 — 공개 산출물에 있으면 안 됩니다. */
const PERSONAL_KEYS = Object.freeze([
  'quantity', 'avgCost', 'cost', 'proceeds', 'realizedPnl', 'evaluationPnl',
  'investmentPnl', 'holdings', 'trades', 'closedTrades', 'watchlist', 'position'
]);

export function assertPrivatePath(path) {
  const value = String(path ?? '');
  if (!value.startsWith(`${STORAGE_ROOT}/`) && value !== STORAGE_ROOT) {
    throw new Error('PRIVATE_PATH_REQUIRED');
  }
  if (/\.(json|html|js|mjs|csv)$/.test(value)) throw new Error('STORAGE_PATH_MUST_BE_NODE');
  return value;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * 개인 값이 섞였는지 확인합니다. 공개 파일을 쓰기 전에 호출합니다.
 * @param {*} payload
 * @returns {{ok:boolean, hits:string[]}}
 */
export function scanPersonalData(payload, path = '$') {
  const hits = [];
  const walk = (value, current) => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => walk(item, `${current}[${index}]`));
      return;
    }
    if (isPlainObject(value)) {
      for (const [key, inner] of Object.entries(value)) {
        if (PERSONAL_KEYS.includes(key)) hits.push(`${current}.${key}`);
        walk(inner, `${current}.${key}`);
      }
    }
  };
  walk(payload, path);
  return { ok: hits.length === 0, hits };
}

export function assertPublicSafe(payload) {
  const scan = scanPersonalData(payload);
  if (!scan.ok) {
    throw new Error(`PERSONAL_DATA_IN_PUBLIC_ARTIFACT: ${scan.hits.slice(0, 5).join(', ')}`);
  }
  return payload;
}

/**
 * 저장 페이로드 — 화면 계약과 같은 모양. 값이 없으면 null 로 둡니다.
 */
export function buildSnapshot({
  holdings = [],
  trades = [],
  closedTrades = [],
  watchlist = [],
  quotes = {},
  feed = null,
  meta = {}
} = {}) {
  return {
    schema: 'STOCK-LAB-3.2',
    meta: {
      migratedAt: meta.migratedAt ?? null,
      sheetSync: false,
      quoteAsOf: meta.quoteAsOf ?? null,
      quoteSource: meta.quoteSource ?? null,
      updatedAt: meta.updatedAt ?? null,
      revision: meta.revision ?? null
    },
    holdings,
    trades,
    closedTrades,
    watchlist,
    quotes,
    feed
  };
}

/** 최소 변경만 쓰기 — 바뀐 최상위 노드만 남기고, 사라진 노드는 null(삭제)로 표시합니다. */
export function buildPatch(previous = {}, next = {}) {
  const patch = {};
  const keys = new Set([...Object.keys(previous ?? {}), ...Object.keys(next ?? {})]);
  for (const key of keys) {
    const before = JSON.stringify(previous?.[key] ?? null);
    const after = JSON.stringify(next?.[key] ?? null);
    if (before === after) continue;
    patch[key] = next?.[key] ?? null;
  }
  return patch;
}

/** 저장 크기 — 무료 한도 안에서만 쓰기 위해 상한을 둡니다. */
export function estimateSizeBytes(payload) {
  return Buffer.byteLength(JSON.stringify(payload ?? null), 'utf8');
}

export const SIZE_LIMITS = Object.freeze({
  quotes: 64 * 1024,
  feed: 128 * 1024,
  trades: 256 * 1024,
  total: 512 * 1024
});

/**
 * 화면이 저장소 없이도 뜰 수 있게 하는 공개 스텁 — 개인 값은 하나도 없습니다.
 * GitHub Pages 에 올려도 되는 유일한 형태입니다.
 */
export function publicStub({ hasData = false, updatedAt = null } = {}) {
  const stub = {
    schema: 'STOCK-LAB-3.2',
    mode: 'private-gated',
    hasData: Boolean(hasData),
    updatedAt,
    note: '보유·거래·손익은 인증된 비공개 저장소에서만 읽습니다.'
  };
  return assertPublicSafe(stub);
}
