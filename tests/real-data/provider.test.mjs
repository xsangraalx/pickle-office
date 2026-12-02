import assert from 'node:assert/strict';
import {
  isAllowedCommand,
  parseEnvelope,
  mapFailure,
  unwrapEnvelope,
  createReadOnlyProvider,
  PROVIDER_ERROR
} from '../../integration/real-data/providers/read-only-provider.mjs';

let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log('PASS', name); };
const asyncTest = async (name, fn) => { await fn(); n += 1; console.log('PASS', name); };

const envelope = data => JSON.stringify({ ok: true, code: 'ok', message: 'ok', data });
const failure = (code, message = '') => JSON.stringify({ ok: false, code, message, data: {} });

test('read-only commands allowed', () => {
  assert.equal(isAllowedCommand(['gog', '--readonly', 'sheets', 'get', 'id', 'A1']), true);
  assert.equal(isAllowedCommand(['gog', '--readonly', 'calendar', 'events', 'primary']), true);
  assert.equal(isAllowedCommand(['notion', 'pages', 'inspect', 'x']), true);
  assert.equal(isAllowedCommand(['gh', 'repo', 'view', 'owner/repo']), true);
});
test('write commands blocked', () => {
  assert.equal(isAllowedCommand(['gog', 'sheets', 'update', 'id', 'A1']), false);
  assert.equal(isAllowedCommand(['gog', '--readonly', 'sheets', 'update', 'id', 'A1']), false);
  assert.equal(isAllowedCommand(['gog', 'sheets', 'clear', 'id', 'A1']), false);
  assert.equal(isAllowedCommand(['notion', 'pages', 'rewrite', 'x']), false);
  assert.equal(isAllowedCommand(['gh', 'api', '-X', 'POST', '/x']), false);
});
test('envelope parse ignores external markers', () => {
  const raw = `<<<EXTERNAL_UNTRUSTED_CONTENT id="x">>>\n${envelope({ values: [[1]] })}\n<<<END_EXTERNAL_UNTRUSTED_CONTENT id="x">>>`;
  assert.deepEqual(parseEnvelope(raw), { ok: true, code: 'ok', message: 'ok', data: { values: [[1]] } });
});
test('envelope rejects empty/garbage', () => {
  assert.throws(() => parseEnvelope(''), /INVALID_RESPONSE/);
  assert.throws(() => parseEnvelope('not json'), /INVALID_RESPONSE/);
});
test('unwrap uses result then data', () => {
  assert.deepEqual(unwrapEnvelope({ data: { result: [1] } }), [1]);
  assert.deepEqual(unwrapEnvelope({ data: { values: [2] } }), { values: [2] });
  assert.equal(unwrapEnvelope({}), null);
});
test('failure mapping', () => {
  assert.equal(mapFailure(JSON.parse(failure('rate_limited'))), PROVIDER_ERROR.RATE_LIMITED);
  assert.equal(mapFailure(JSON.parse(failure('forbidden'))), PROVIDER_ERROR.ACCESS_DENIED);
  assert.equal(mapFailure(JSON.parse(failure('not_found'))), PROVIDER_ERROR.SOURCE_NOT_FOUND);
  assert.equal(mapFailure(JSON.parse(failure('boom')), 'network'), PROVIDER_ERROR.NETWORK_ERROR);
  assert.equal(mapFailure(null, 'ETIMEDOUT timeout'), PROVIDER_ERROR.TIMEOUT);
  // 출력 캡처 한도는 레이트 리밋이 아닙니다.
  assert.equal(
    mapFailure({ ok: false, code: 'provider_error', message: 'gog output exceeded the capture limit' }),
    PROVIDER_ERROR.RESPONSE_TOO_LARGE
  );
  assert.equal(
    mapFailure({ ok: false, code: 'provider_error', message: 'Quota exceeded for quota metric' }),
    PROVIDER_ERROR.RATE_LIMITED
  );
});

await asyncTest('a too-wide range is split by column and the rows are put back together', async () => {
  const tooLarge = JSON.stringify({ ok: false, code: 'provider_error', message: 'gog output exceeded the capture limit', data: {} });
  const provider = createReadOnlyProvider({
    exec: argv => {
      const range = argv[argv.length - 1];
      if (range === "'탭'!A1:F2") return { status: 1, stdout: tooLarge, stderr: '' };
      if (range === "'탭'!A1:C2") return { status: 0, stdout: envelope({ values: [['a1', 'b1', 'c1'], ['a2', 'b2', 'c2']] }), stderr: '' };
      if (range === "'탭'!D1:F2") return { status: 0, stdout: envelope({ values: [['d1', 'e1', 'f1'], ['d2']] }), stderr: '' };
      return { status: 1, stdout: failure('not_found'), stderr: '' };
    },
    sleep: async () => {},
    clock: () => 0,
    minIntervalMs: 0
  });
  const result = await provider.sheetsGet('id', "'탭'!A1:F2");
  assert.deepEqual(result.values, [
    ['a1', 'b1', 'c1', 'd1', 'e1', 'f1'],
    ['a2', 'b2', 'c2', 'd2', '', '']
  ]);
  assert.equal(result.split, true);
  assert.equal(provider.stats().splitRanges, 1);
});

await asyncTest('provider paces and returns sheet values', async () => {
  const sleeps = [];
  let calls = 0;
  const provider = createReadOnlyProvider({
    exec: () => { calls += 1; return { status: 0, stdout: envelope({ range: 'A1', values: [[1, 2]] }), stderr: '' }; },
    sleep: async ms => { sleeps.push(ms); },
    clock: () => 1000,
    minIntervalMs: 1200
  });
  const result = await provider.sheetsGet('id', 'A1');
  assert.deepEqual(result.values, [[1, 2]]);
  assert.equal(calls, 1);
  assert.equal(sleeps.length, 0);
});

await asyncTest('429 retried then succeeds', async () => {
  let attempt = 0;
  const sleeps = [];
  const provider = createReadOnlyProvider({
    exec: () => {
      attempt += 1;
      return attempt === 1
        ? { status: 1, stdout: failure('rate_limited'), stderr: '' }
        : { status: 0, stdout: envelope({ values: [['ok']] }), stderr: '' };
    },
    sleep: async ms => { sleeps.push(ms); },
    clock: () => 0,
    minIntervalMs: 0,
    retryDelayMs: 10
  });
  const result = await provider.sheetsGet('id', 'A1');
  assert.deepEqual(result.values, [['ok']]);
  assert.equal(attempt, 2);
  // 지수 백오프 1회차 = base(10ms) + 지터(0~25%).
  assert.ok(sleeps.some(ms => ms >= 10 && ms <= 13), `sleeps=${JSON.stringify(sleeps)}`);
});

await asyncTest('429 exhausted throws RATE_LIMITED', async () => {
  const provider = createReadOnlyProvider({
    exec: () => ({ status: 1, stdout: failure('rate_limited'), stderr: '' }),
    sleep: async () => {},
    clock: () => 0,
    minIntervalMs: 0,
    maxRetries: 1,
    retryDelayMs: 1
  });
  await assert.rejects(() => provider.sheetsGet('id', 'A1'), error => error.code === PROVIDER_ERROR.RATE_LIMITED);
});

await asyncTest('access denied is not retried', async () => {
  let calls = 0;
  const provider = createReadOnlyProvider({
    exec: () => { calls += 1; return { status: 1, stdout: failure('forbidden'), stderr: '' }; },
    sleep: async () => {},
    clock: () => 0,
    minIntervalMs: 0
  });
  await assert.rejects(() => provider.sheetsGet('id', 'A1'), error => error.code === PROVIDER_ERROR.ACCESS_DENIED);
  assert.equal(calls, 1);
});

await asyncTest('command outside allowlist never executes', async () => {
  let executed = 0;
  const provider = createReadOnlyProvider({
    exec: () => { executed += 1; return { status: 0, stdout: envelope({}), stderr: '' }; },
    sleep: async () => {},
    clock: () => 0,
    minIntervalMs: 0
  });
  await assert.rejects(() => provider.request('gog sheets update', ['id', 'A1']), error => error.code === PROVIDER_ERROR.PROVIDER_UNAVAILABLE);
  assert.equal(executed, 0);
});

await asyncTest('missing values is invalid response', async () => {
  const provider = createReadOnlyProvider({
    exec: () => ({ status: 0, stdout: envelope({ range: 'A1' }), stderr: '' }),
    sleep: async () => {},
    clock: () => 0,
    minIntervalMs: 0
  });
  await assert.rejects(() => provider.sheetsGet('id', 'A1'), error => error.code === PROVIDER_ERROR.INVALID_RESPONSE);
});

await asyncTest('call log records only command prefix', async () => {
  const provider = createReadOnlyProvider({
    exec: () => ({ status: 0, stdout: envelope({ values: [[1]] }), stderr: '' }),
    sleep: async () => {},
    clock: () => 0,
    minIntervalMs: 0
  });
  await provider.sheetsGet('SECRET-ID', 'A1');
  const log = provider.callLog();
  assert.equal(log.length, 1);
  assert.ok(!JSON.stringify(log).includes('SECRET-ID'));
});

console.log(`REAL-DATA-PROVIDER: ALL ${n} TEST GROUPS PASSED`);
