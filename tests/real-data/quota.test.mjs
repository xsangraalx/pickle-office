import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  QUOTA_POLICY,
  policyFromEnv,
  backoffDelay,
  createMemorySheetCache,
  createFileSheetCache,
  parseA1Range,
  planBatchedRanges,
  createDeltaGate,
  SHEET_KEYS_BY_TARGET
} from '../../integration/real-data/quota.mjs';
import { createReadOnlyProvider } from '../../integration/real-data/providers/read-only-provider.mjs';

let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log('PASS', name); };
const asyncTest = async (name, fn) => { await fn(); n += 1; console.log('PASS', name); };

const envelope = data => JSON.stringify({ ok: true, code: 'ok', message: 'ok', data });

test('backoff grows exponentially and is capped', () => {
  const delays = [1, 2, 3, 4, 5].map(attempt => backoffDelay(attempt, { base: 1000, max: 60000, jitterRatio: 0, random: () => 0 }));
  assert.deepEqual(delays, [1000, 2000, 4000, 8000, 16000]);
  assert.equal(backoffDelay(10, { base: 1000, max: 60000, jitterRatio: 0, random: () => 0 }), 60000);
});

test('backoff jitter stays within the ratio and below the cap', () => {
  const value = backoffDelay(2, { base: 1000, max: 10000, jitterRatio: 0.25, random: () => 1 });
  assert.equal(value, 2500);
  assert.ok(value <= 10000);
});

test('policy reads environment without accepting nonsense', () => {
  assert.equal(policyFromEnv({ RD_MIN_INTERVAL_MS: '2500' }).minIntervalMs, 2500);
  assert.equal(policyFromEnv({ RD_MIN_INTERVAL_MS: 'abc' }).minIntervalMs, QUOTA_POLICY.minIntervalMs);
  assert.equal(policyFromEnv({ RD_MAX_RETRIES: '-1' }).maxRetries, QUOTA_POLICY.maxRetries);
});

test('memory cache serves the second read of the same range', () => {
  const cache = createMemorySheetCache();
  assert.equal(cache.get('sheet', 'A1'), null);
  cache.set('sheet', 'A1', [[1]]);
  assert.deepEqual(cache.get('sheet', 'A1'), [[1]]);
  assert.deepEqual(cache.stats(), { hits: 1, misses: 1, keys: 1 });
});

test('A1 range parsing handles quotes and single cells', () => {
  assert.deepEqual(parseA1Range("'콘텐츠관리'!A1:L400"), { tab: '콘텐츠관리', startCol: 1, endCol: 12, startRow: 1, endRow: 400 });
  assert.deepEqual(parseA1Range('Sheet1!B2'), { tab: 'Sheet1', startCol: 2, endCol: 2, startRow: 2, endRow: 2 });
  assert.equal(parseA1Range('not a range'), null);
});

test('batching merges adjacent ranges but not a wide text gap', () => {
  const merged = planBatchedRanges(["'탭'!A1:C10", "'탭'!D1:F10"], { maxGapColumns: 1, maxExtraCells: 100 });
  assert.equal(merged.length, 1);
  assert.equal(merged[0].merged, true);
  assert.equal(merged[0].range, "'탭'!A1:F10");
  const split = planBatchedRanges(["'탭'!A1:L400", "'탭'!N1:AD400"], { maxGapColumns: 1, maxExtraCells: 0 });
  assert.equal(split.length, 2);
  const differentTabs = planBatchedRanges(["'A'!A1:B2", "'B'!C1:D2"], {});
  assert.equal(differentTabs.length, 2);
});

test('file cache reuses only when modifiedTime matches and is not stale', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-cache-'));
  const file = path.join(dir, 'cache.json');
  let now = 1000;
  const cache = createFileSheetCache({ file, clock: () => now });
  cache.store('sheet-1', 'A1:B2', '2026-12-01T00:00:00Z', [[1, 2]]);
  cache.save();
  assert.deepEqual(cache.lookup('sheet-1', 'A1:B2', '2026-12-01T00:00:00Z').values, [[1, 2]]);
  assert.equal(cache.lookup('sheet-1', 'A1:B2', '2026-12-02T00:00:00Z'), null);
  now = 1000 + QUOTA_POLICY.cacheMaxAgeMs + 1;
  assert.equal(cache.lookup('sheet-1', 'A1:B2', '2026-12-01T00:00:00Z'), null);
  // 원본이 바뀌면 이전 범위 값은 버립니다(같은 시점 값만 섞지 않음).
  now = 2000;
  cache.store('sheet-1', 'C1:D2', '2026-12-03T00:00:00Z', [[3]]);
  assert.equal(cache.lookup('sheet-1', 'A1:B2', '2026-12-03T00:00:00Z'), null);
  assert.deepEqual(cache.lookup('sheet-1', 'C1:D2', '2026-12-03T00:00:00Z').values, [[3]]);
});

test('delta reuses a connected target when modifiedTime is unchanged', async () => {
  const previousReport = {
    targets: [
      { id: 'mandalart_2027', status: 'partial', observedAt: '2026-12-02T00:00:00Z', counts: { areas: 8 } },
      { id: 'revenue_overview', status: 'error', observedAt: '2026-12-02T00:00:00Z' },
      { id: 'blog_automation', status: 'connected', observedAt: '2026-12-01T00:00:00Z' }
    ]
  };
  const gate = createDeltaGate({
    previousReport,
    fileMeta: async id => ({ modifiedTime: id === 'MANDALART' ? '2026-12-02T00:00:00Z' : '2026-12-02T01:00:00Z' }),
    clock: () => 0
  });
  const config = { sheets: { mandalart: 'MANDALART', living_blog: 'LIVING', beauty_blog: 'BEAUTY' } };
  const reuse = await gate.reuseFor({ id: 'mandalart_2027' }, config);
  assert.equal(reuse.reused, true);
  assert.equal(reuse.counts.areas, 8);
  assert.ok(reuse.boundary.some(item => item.code === 'DELTA_UNCHANGED'));
  // error 상태는 재사용하지 않습니다.
  assert.equal(await gate.reuseFor({ id: 'revenue_overview' }, config), null);
  // 시트가 바뀌면 재사용하지 않습니다.
  assert.equal(await gate.reuseFor({ id: 'blog_automation' }, config), null);
  assert.deepEqual(gate.stats().reusedTargets, ['mandalart_2027']);
});

test('delta is off without a previous report', async () => {
  const gate = createDeltaGate({ previousReport: null, fileMeta: async () => ({ modifiedTime: 'x' }) });
  assert.equal(gate.enabled, false);
  assert.equal(await gate.reuseFor({ id: 'mandalart_2027' }, { sheets: {} }), null);
});

test('every target with a sheet has a delta mapping', () => {
  assert.deepEqual(SHEET_KEYS_BY_TARGET.mandalart_2027, ['mandalart']);
  assert.deepEqual(SHEET_KEYS_BY_TARGET.education_blog_automation, ['education_crm']);
});

await asyncTest('provider memoises the same range inside one run', async () => {
  let calls = 0;
  const provider = createReadOnlyProvider({
    exec: () => { calls += 1; return { status: 0, stdout: envelope({ values: [[1]] }), stderr: '' }; },
    sleep: async () => {},
    clock: () => 0,
    minIntervalMs: 0
  });
  await provider.sheetsGet('id', 'A1');
  const second = await provider.sheetsGet('id', 'A1');
  assert.equal(calls, 1);
  assert.equal(second.reused, true);
  assert.equal(provider.stats().memory.hits, 1);
});

await asyncTest('provider reuses a file-cached range when the sheet did not change', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rd-provider-'));
  const cacheFile = path.join(dir, 'cache.json');
  const meta = JSON.stringify({ ok: true, code: 'ok', message: 'ok', data: { file: { id: 'id', modifiedTime: '2026-12-02T00:00:00Z' } } });
  const execWith = counter => argv => {
    if (argv.includes('drive')) return { status: 0, stdout: meta, stderr: '' };
    counter.reads += 1;
    return { status: 0, stdout: envelope({ values: [[1, 2]] }), stderr: '' };
  };
  const first = { reads: 0 };
  const providerOne = createReadOnlyProvider({
    exec: execWith(first), sleep: async () => {}, clock: () => 0, minIntervalMs: 0,
    fileCache: createFileSheetCache({ file: cacheFile, clock: () => 1000 })
  });
  await providerOne.sheetsGet('id', 'A1:B2');
  assert.equal(first.reads, 1);

  // 다음 실행(새 provider, 같은 캐시 파일) — 원본이 그대로면 시트를 다시 읽지 않습니다.
  const second = { reads: 0 };
  const providerTwo = createReadOnlyProvider({
    exec: execWith(second), sleep: async () => {}, clock: () => 0, minIntervalMs: 0,
    fileCache: createFileSheetCache({ file: cacheFile, clock: () => 1000 })
  });
  const again = await providerTwo.sheetsGet('id', 'A1:B2');
  assert.equal(second.reads, 0);
  assert.equal(again.source, 'file');
  assert.deepEqual(again.values, [[1, 2]]);
});

console.log(`REAL-DATA-QUOTA: ALL ${n} TEST GROUPS PASSED`);
