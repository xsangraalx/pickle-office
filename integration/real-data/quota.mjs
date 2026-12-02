/**
 * FINAL-G02-R1 | Sheets 쿼터 방어 (A7)
 *
 * 무료 Sheets 읽기 쿼터(분당·일일)를 아끼기 위한 네 가지 장치를 한 곳에 모읍니다.
 *
 *  1. **캐싱** — 같은 실행 안에서 같은 (시트, 범위)를 두 번 읽지 않습니다(메모리).
 *     실행 사이에는 파일 캐시가 `modifiedTime` 이 같을 때만 값을 재사용합니다.
 *  2. **배치 조회** — 같은 탭에서 가까운 범위는 한 번의 `values.get` 으로 합칩니다.
 *     (`gog` 에는 읽기용 batchGet 이 없어 탭 안에서만 합칠 수 있습니다. 이 한계를 숨기지 않습니다.)
 *  3. **변경분 수집(delta)** — 원본 `modifiedTime` 이 지난 회차와 같으면 그 대상은 다시 읽지 않고
 *     이전 회차 결과를 그대로 씁니다(`reused: true`, `observedAt` 은 원본 수정 시각 그대로).
 *  4. **요청 간격·429 지수 백오프** — 호출 사이 최소 간격과, 429/쿼터 오류에서 지수 증가 + 지터 대기.
 *
 * 이 파일에는 시트 ID·값이 없습니다. 순수 계산과 작은 상태만 있습니다.
 */

import fs from 'node:fs';
import path from 'node:path';

/** 기본 정책 — 환경변수로만 바꾸며, 코드에 시트별 예외를 두지 않습니다. */
export const QUOTA_POLICY = Object.freeze({
  minIntervalMs: 1200,
  maxRetries: 3,
  baseRetryDelayMs: 6000,
  maxRetryDelayMs: 60000,
  jitterRatio: 0.25,
  /** 파일 캐시를 믿을 최대 나이. 이보다 오래되면 modifiedTime 이 같아도 다시 읽습니다. */
  cacheMaxAgeMs: 12 * 60 * 60 * 1000
});

function intFromEnv(value, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  const rounded = Math.round(parsed);
  if (rounded < min || rounded > max) return fallback;
  return rounded;
}

/** 환경변수 반영 — 실행 환경에서만 조절하고, 테스트는 인자로 주입합니다. */
export function policyFromEnv(env = process.env) {
  return Object.freeze({
    ...QUOTA_POLICY,
    minIntervalMs: intFromEnv(env?.RD_MIN_INTERVAL_MS, QUOTA_POLICY.minIntervalMs, { min: 0, max: 60000 }),
    maxRetries: intFromEnv(env?.RD_MAX_RETRIES, QUOTA_POLICY.maxRetries, { min: 0, max: 10 }),
    baseRetryDelayMs: intFromEnv(env?.RD_RETRY_DELAY_MS, QUOTA_POLICY.baseRetryDelayMs, { min: 0, max: 600000 }),
    maxRetryDelayMs: intFromEnv(env?.RD_RETRY_MAX_DELAY_MS, QUOTA_POLICY.maxRetryDelayMs, { min: 0, max: 900000 })
  });
}

/**
 * 429 재시도 대기 — 지수 증가 + 지터.
 * attempt 는 1부터(첫 재시도). `random` 은 테스트 주입용(0~1).
 */
export function backoffDelay(attempt, {
  base = QUOTA_POLICY.baseRetryDelayMs,
  max = QUOTA_POLICY.maxRetryDelayMs,
  jitterRatio = QUOTA_POLICY.jitterRatio,
  random = Math.random
} = {}) {
  const step = Math.max(1, Math.floor(attempt));
  const raw = base * 2 ** (step - 1);
  const capped = Math.min(max, raw);
  const jitter = capped * jitterRatio * (typeof random === 'function' ? random() : 0);
  return Math.min(max, Math.round(capped + jitter));
}

/* ------------------------------------------------------------------ *
 * 캐시 1 — 실행 안 메모리 (같은 범위 중복 호출 제거)
 * ------------------------------------------------------------------ */

export function createMemorySheetCache() {
  const store = new Map();
  let hits = 0;
  let misses = 0;
  const keyOf = (spreadsheetId, range) => `${spreadsheetId}|${range}`;
  return Object.freeze({
    get(spreadsheetId, range) {
      const key = keyOf(spreadsheetId, range);
      if (!store.has(key)) {
        misses += 1;
        return null;
      }
      hits += 1;
      return store.get(key);
    },
    set(spreadsheetId, range, values) {
      store.set(keyOf(spreadsheetId, range), values);
    },
    stats: () => ({ hits, misses, keys: store.size })
  });
}

/* ------------------------------------------------------------------ *
 * 캐시 2 — 실행 사이 파일 (modifiedTime 이 같을 때만 재사용)
 * ------------------------------------------------------------------ */

/**
 * @param {object} options
 * @param {string} options.file          캐시 파일(저장소 밖 경로만)
 * @param {() => number} [options.clock]
 * @param {number} [options.maxAgeMs]
 */
export function createFileSheetCache({ file, clock = () => Date.now(), maxAgeMs = QUOTA_POLICY.cacheMaxAgeMs } = {}) {
  if (!file) throw new Error('CACHE_FILE_REQUIRED');
  let data = { version: 1, sheets: {} };
  if (fs.existsSync(file)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (parsed && parsed.version === 1 && parsed.sheets && typeof parsed.sheets === 'object') data = parsed;
    } catch {
      data = { version: 1, sheets: {} };
    }
  }

  function entryFor(spreadsheetId) {
    return data.sheets[spreadsheetId] ?? null;
  }

  return Object.freeze({
    /**
     * 재사용 가능한 값이면 돌려줍니다. 조건이 하나라도 어긋나면 null(→ 다시 읽기).
     */
    lookup(spreadsheetId, range, modifiedTime) {
      const entry = entryFor(spreadsheetId);
      if (!entry) return null;
      if (!modifiedTime || entry.modifiedTime !== modifiedTime) return null;
      const cachedAt = Number(entry.cachedAt ?? 0);
      if (!Number.isFinite(cachedAt) || cachedAt <= 0) return null;
      if (maxAgeMs > 0 && clock() - cachedAt > maxAgeMs) return null;
      const rangeEntry = entry.ranges?.[range];
      if (!rangeEntry || !Array.isArray(rangeEntry.values)) return null;
      return { values: rangeEntry.values, modifiedTime: entry.modifiedTime, cachedAt };
    },
    /** 원본이 바뀌면 그 시트의 이전 값은 모두 버립니다(부분 재사용 금지 — 같은 시점 값만 섞지 않음). */
    store(spreadsheetId, range, modifiedTime, values) {
      if (!modifiedTime) return;
      const previous = entryFor(spreadsheetId);
      const sameVersion = previous && previous.modifiedTime === modifiedTime;
      const ranges = sameVersion && previous.ranges ? previous.ranges : {};
      ranges[range] = { values };
      data.sheets[spreadsheetId] = { modifiedTime, cachedAt: clock(), ranges };
    },
    save() {
      const dir = path.dirname(file);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, JSON.stringify(data));
      return file;
    },
    stats: () => ({
      sheets: Object.keys(data.sheets).length,
      ranges: Object.values(data.sheets).reduce((sum, entry) => sum + Object.keys(entry.ranges ?? {}).length, 0)
    }),
    /** 디스크에 쓰지 않고 버퍼에만 있던 값을 반영합니다(테스트용). */
    snapshot: () => JSON.parse(JSON.stringify(data))
  });
}

/* ------------------------------------------------------------------ *
 * 배치 조회 — 같은 탭에서 가까운 범위 합치기
 * ------------------------------------------------------------------ */

const A1_RANGE = /^'?([^'!]+)'?!\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?$/;
const COLUMN_INDEX = (letters) => [...letters].reduce((acc, ch) => acc * 26 + (ch.charCodeAt(0) - 64), 0);

export function parseA1Range(range) {
  const match = A1_RANGE.exec(String(range ?? '').trim());
  if (!match) return null;
  const [, tab, c1, r1, c2, r2] = match;
  const startCol = COLUMN_INDEX(c1);
  const endCol = c2 ? COLUMN_INDEX(c2) : startCol;
  const startRow = Number(r1);
  const endRow = r2 ? Number(r2) : startRow;
  if (!Number.isFinite(startRow) || !Number.isFinite(endRow)) return null;
  if (endCol < startCol || endRow < startRow) return null;
  return { tab, startCol, endCol, startRow, endRow };
}

/**
 * 같은 탭·같은 행 범위에서 열 간격이 `maxGapColumns` 이하인 구간들을 하나로 합칩니다.
 * 합치면 읽는 칸 수가 크게 늘어나는 경우(예: 본문 M열)는 합치지 않습니다 — 호출 수보다 전송량이 큰 비용입니다.
 */
export function planBatchedRanges(ranges, { maxGapColumns = 1, maxExtraCells = 0 } = {}) {
  const parsed = ranges.map(range => ({ range, a1: parseA1Range(range) }));
  const out = [];
  for (const item of parsed) {
    if (!item.a1) {
      out.push({ ranges: [item.range], merged: false, reason: 'UNPARSED' });
      continue;
    }
    const last = out[out.length - 1];
    if (last?.a1 && last.a1.tab === item.a1.tab && last.a1.startRow === item.a1.startRow && last.a1.endRow === item.a1.endRow) {
      const gap = item.a1.startCol - last.a1.endCol - 1;
      const extra = gap * (last.a1.endRow - last.a1.startRow + 1);
      const overlaps = gap < 0;
      if (!overlaps && gap <= maxGapColumns && extra <= maxExtraCells) {
        last.a1 = { ...last.a1, endCol: Math.max(last.a1.endCol, item.a1.endCol) };
        last.ranges.push(item.range);
        last.merged = true;
        continue;
      }
    }
    out.push({ ranges: [item.range], a1: item.a1, merged: false });
  }
  return out.map(group => ({
    ranges: group.ranges,
    merged: Boolean(group.merged),
    range: group.a1
      ? `'${group.a1.tab}'!${columnLetters(group.a1.startCol)}${group.a1.startRow}:${columnLetters(group.a1.endCol)}${group.a1.endRow}`
      : group.ranges[0],
    reason: group.reason ?? null
  }));
}

export function columnLetters(index) {
  let n = index;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out || 'A';
}

/* ------------------------------------------------------------------ *
 * 변경분 수집 — 대상별로 원본이 그대로면 이전 회차 결과 재사용
 * ------------------------------------------------------------------ */

/** 대상 → 읽는 시트 키. 카탈로그의 READ_PLAN 과 같은 순서를 씁니다. */
export const SHEET_KEYS_BY_TARGET = Object.freeze({
  blog_automation: ['beauty_blog', 'living_blog'],
  crm_dashboard: ['crm_dashboard', 'beauty_blog', 'living_blog'],
  education_blog_automation: ['education_crm'],
  revenue_overview: ['mandalart'],
  mandalart_2027: ['mandalart'],
  roadmap_kpi: ['mandalart'],
  investment_holdings: ['mandalart'],
  learning_hub: [],
  work_resources: [],
  google_calendar: [],
  building_performance: []
});

/**
 * 이전 회차 리포트와 지금의 `modifiedTime` 을 비교해 재사용 여부를 정합니다.
 * - 이전 결과가 `connected`/`partial` 이고 그때의 `observedAt` 이 지금 수정 시각과 같을 때만 재사용합니다.
 * - `error`/`not_connected` 는 재사용하지 않습니다(다음 회차에 다시 시도).
 * - 시트 메타를 못 읽으면 재사용하지 않습니다(모르면 읽는다).
 */
export function createDeltaGate({ previousReport = null, fileMeta, clock = () => Date.now() } = {}) {
  const metaCache = new Map();
  const reused = [];
  const refreshed = [];

  async function modifiedTimeOf(spreadsheetId) {
    if (!spreadsheetId) return null;
    if (metaCache.has(spreadsheetId)) return metaCache.get(spreadsheetId);
    try {
      const meta = await fileMeta(spreadsheetId);
      metaCache.set(spreadsheetId, meta?.modifiedTime ?? null);
      return metaCache.get(spreadsheetId);
    } catch {
      metaCache.set(spreadsheetId, null);
      return null;
    }
  }

  return Object.freeze({
    enabled: Boolean(previousReport),
    async reuseFor(target, config) {
      if (!previousReport) return null;
      const keys = SHEET_KEYS_BY_TARGET[target.id] ?? [];
      if (keys.length === 0) return null;
      const previous = (previousReport.targets ?? []).find(item => item.id === target.id);
      if (!previous) return null;
      if (!['connected', 'partial'].includes(previous.status)) return null;
      if (!previous.observedAt) return null;
      for (const key of keys) {
        const spreadsheetId = config?.sheets?.[key] ?? null;
        if (!spreadsheetId) return null;
        const modifiedTime = await modifiedTimeOf(spreadsheetId);
        if (!modifiedTime || modifiedTime !== previous.observedAt) {
          refreshed.push({ targetId: target.id, sheetKey: key, changed: true });
          return null;
        }
      }
      reused.push({ targetId: target.id, observedAt: previous.observedAt });
      return {
        ...previous,
        reused: true,
        reusedAt: new Date(clock()).toISOString(),
        boundary: [...(previous.boundary ?? []), { code: 'DELTA_UNCHANGED', modifiedTime: previous.observedAt }]
      };
    },
    stats: () => ({
      enabled: Boolean(previousReport),
      reusedTargets: reused.map(item => item.targetId),
      refreshed: refreshed.length
    })
  });
}

/** 최신 회차 리포트 파일 경로 → 이전 리포트(없으면 null). 값은 저장소 밖에만 있습니다. */
export function loadPreviousReport({ latestFile }) {
  if (!latestFile || !fs.existsSync(latestFile)) return null;
  try {
    const latest = JSON.parse(fs.readFileSync(latestFile, 'utf8'));
    const runDir = latest?.runDir;
    if (!runDir) return null;
    const reportFile = path.join(runDir, 'connection-report.json');
    if (!fs.existsSync(reportFile)) return null;
    return JSON.parse(fs.readFileSync(reportFile, 'utf8'));
  } catch {
    return null;
  }
}
