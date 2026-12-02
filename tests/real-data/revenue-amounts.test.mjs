/**
 * FINAL-G03 (2026-12-02) — 수익 금액 표기 회귀 검사
 *
 * 곰뎅 감사에서 나온 오류를 그대로 재현합니다:
 *  - 시트 읽기가 `FORMATTED_VALUE`(`39,599원`)를 돌려주면 `INVALID_AMOUNT` 85건 · 2026 금액 0건이 됐습니다.
 *  - 이 검사는 (1) 원본 값(`UNFORMATTED_VALUE`) 요청 (2) `원`·쉼표가 섞인 옛 형식 파싱
 *    (3) 읽지 못한 금액을 0원으로 바꾸지 않고 연동 오류로 남기는지를 확인합니다.
 *
 * 값은 전부 합성입니다(실제 금액·시트 ID 아님).
 */
import assert from 'node:assert/strict';

import { SETTINGS, LEGACY_VALUES, LEDGER_VALUES } from './fixtures.mjs';
import { readRevenue } from '../../integration/real-data/adapters/readers.mjs';
import { CONNECTION_STATUS, REASON } from '../../integration/real-data/catalog.mjs';
import { normalizeLegacy, normalizeLedger, buildRevenueReport, HEADERS } from '../../modules/data/revenue.mjs';
import { createReadOnlyProvider, SHEET_RENDERS } from '../../integration/real-data/providers/read-only-provider.mjs';

let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log('PASS', name); };
const asyncTest = async (name, fn) => { await fn(); n += 1; console.log('PASS', name); };
const clock = () => Date.parse('2026-12-02T00:00:00Z');

const envelope = data => JSON.stringify({ ok: true, code: 'ok', message: 'ok', data });

/** 표시 문자열만 돌려주는(예전 기본값) 가짜 provider — `원`·쉼표가 붙은 값. */
function formattedProvider({ badCells = 0 } = {}) {
  const calls = [];
  const legacy = LEGACY_VALUES.map(row => (Array.isArray(row) ? row.slice() : row));
  let filled = 0;
  for (const rowNumber of [10, 11, 12, 13, 14, 18, 19, 20, 21, 22, 26, 27, 28, 33, 34, 35, 36, 37]) {
    const row = legacy[rowNumber - 1];
    if (!Array.isArray(row) || row.length < 14) continue;
    for (let m = 1; m <= 12; m++) {
      filled += 1;
      row[m + 2] = filled <= badCells ? '확인 필요' : `${(39599 * filled).toLocaleString('en-US')}원`;
    }
  }
  const ledger = LEDGER_VALUES.map(row => (Array.isArray(row) ? row.slice() : row));
  const provider = {
    calls,
    async sheetsGet(spreadsheetId, range, options = {}) {
      calls.push({ spreadsheetId, range, render: options && options.render ? options.render : null });
      if (range === "'전체 수익현황'!A1:O38") return { range, values: legacy, render: options.render ?? 'FORMATTED_VALUE' };
      if (range === "'2027 전체 수익현황'!A1:G700") return { range, values: ledger, render: options.render ?? 'FORMATTED_VALUE' };
      throw new Error('UNEXPECTED_RANGE');
    },
    async fileMeta() { return { modifiedTime: '2026-12-01T23:00:00.000Z' }; }
  };
  return provider;
}

/* 1. 금액 파서 — 원·쉼표·공백 */
test('금액: 원·쉼표·공백을 벗겨 읽는다', () => {
  const rows = Array.from({ length: 38 }, () => []);
  rows[9] = ['', 'SYNTH-A', '', '39,599원', ' 1,234 ', '₩5,000', '0', '', '', '', '', '', '', '', ''];
  const legacy = normalizeLegacy(rows);
  assert.equal(legacy.records[0].recordedAmount, 39599);
  assert.equal(legacy.records[1].recordedAmount, 1234);
  assert.equal(legacy.records[2].recordedAmount, 5000);
  assert.equal(legacy.records[3].recordedAmount, 0);
  assert.equal(legacy.records[4].recordedAmount, null); // 빈 칸은 0 이 아니라 "기록 없음"
  assert.equal(legacy.invalidAmounts, 0);
  assert.equal(legacy.amountStatus, 'recorded');
});

test('금액: 숫자와 숫자 문자열은 그대로', () => {
  const rows = Array.from({ length: 38 }, () => []);
  rows[9] = ['', 'SYNTH-B', '', 100, '2,000', '3', '', '', '', '', '', '', '', '', ''];
  const legacy = normalizeLegacy(rows);
  assert.deepEqual(legacy.records.slice(0, 4).map(r => r.recordedAmount), [100, 2000, 3, null]);
});

test('금액: 못 읽는 값은 0 이 아니라 사유 코드', () => {
  const rows = Array.from({ length: 38 }, () => []);
  rows[9] = ['', 'SYNTH-C', '', '확인 필요', '39,599원', '', '', '', '', '', '', '', '', '', ''];
  const legacy = normalizeLegacy(rows);
  // 못 읽은 칸은 기록을 만들지 않고 사유로만 남긴다(0원 기록을 만들지 않는다)
  assert.equal(legacy.records[0].recordedAmount, 39599);
  assert.equal(legacy.records.length, 11);
  assert.ok(legacy.issues.some(issue => issue.code === 'INVALID_AMOUNT' && issue.row === 10 && issue.month === 1));
  assert.equal(legacy.invalidAmounts, 1);
  assert.equal(legacy.amountStatus, 'partial'); // 일부만 읽힘 → 0원으로 속이지 않는다
});

test('금액: 전부 못 읽으면 error', () => {
  const rows = Array.from({ length: 38 }, () => []);
  rows[9] = ['', 'SYNTH-D', '', ...Array.from({ length: 12 }, () => '미정')];
  const legacy = normalizeLegacy(rows);
  assert.equal(legacy.amountStatus, 'error');
});

test('원장도 같은 파서를 쓴다', () => {
  const table = [...Array.from({ length: 129 }, () => []), HEADERS, ['2027-01-05', '콘텐츠', '매출', '500,000원', '예상', 'SYNTH', '']];
  const ledger = normalizeLedger(table, { now: Date.parse('2027-02-01T00:00:00Z') });
  assert.equal(ledger.records.length, 1);
  assert.equal(ledger.records[0].amount, 500000);
  assert.equal(ledger.amountStatus, 'recorded');
});

/* 2. reader — 원본 값 요청 + 옛 형식 수용 */
await asyncTest('revenue: 시트는 UNFORMATTED_VALUE 로 읽는다', async () => {
  const provider = formattedProvider();
  const result = await readRevenue({ provider, config: SETTINGS, clock });
  assert.ok(provider.calls.every(call => call.render === 'UNFORMATTED_VALUE'), JSON.stringify(provider.calls));
  assert.deepEqual(provider.calls.map(call => call.range).sort(), [
    "'2027 전체 수익현황'!A1:G700",
    "'전체 수익현황'!A1:O38"
  ]);
  assert.equal(result.status, CONNECTION_STATUS.CONNECTED);
  assert.equal(result.counts.legacyRecords, 216);
  assert.equal(result.detail.invalidAmounts, 0);
  assert.equal(result.detail.amountStatus, 'recorded');
});

await asyncTest('revenue: 옛 형식(원·쉼표)이 와도 금액이 0건이 되지 않는다', async () => {
  // provider 가 --render 를 무시하고 FORMATTED_VALUE 를 돌려주는 경우(과거 상태 재현)
  const provider = formattedProvider();
  const legacy = (await provider.sheetsGet('id', "'전체 수익현황'!A1:O38", { render: 'UNFORMATTED_VALUE' })).values;
  const legacyString = legacy.map(row => row.map(cell => (typeof cell === 'number' ? `${cell.toLocaleString('en-US')}원` : cell)));
  const report = buildRevenueReport({ legacyRows: legacyString, ledgerRows: null, now: clock() });
  assert.equal(report.legacy.records.length, 216);
  assert.equal(report.legacy.records.filter(record => typeof record.recordedAmount === 'number').length, 216);
  assert.equal(report.legacy.invalidAmounts, 0);
});

await asyncTest('revenue: 못 읽는 금액은 연동 오류(부분)로 표시된다', async () => {
  const provider = formattedProvider({ badCells: 3 });
  const result = await readRevenue({ provider, config: SETTINGS, clock });
  assert.equal(result.status, CONNECTION_STATUS.PARTIAL);
  assert.equal(result.reason, REASON.AMOUNT_PARSE_FAILED);
  assert.ok(result.issues.some(issue => issue.code === REASON.AMOUNT_PARSE_FAILED && issue.invalidAmounts === 3));
  assert.equal(result.counts.legacyInvalidAmounts, 3);
  assert.equal(result.detail.amountStatus, 'partial');
  // 0원으로 바꾸지 않는다 — 읽은 기록은 그대로 남고, 못 읽은 3칸은 사유로만 남는다
  assert.equal(result.counts.legacyRecords, 213);
});

/* 3. provider — render 인자 */
await asyncTest('provider: --render UNFORMATTED_VALUE 를 붙여 호출한다', async () => {
  const seen = [];
  const provider = createReadOnlyProvider({
    exec: argv => {
      seen.push(argv.join(' '));
      return { status: 0, stdout: envelope({ range: 'A1', values: [[39599]] }), stderr: '' };
    },
    sleep: async () => {},
    clock: () => 0,
    minIntervalMs: 0
  });
  const result = await provider.sheetsGet('SYNTH_ID', 'A1', { render: 'UNFORMATTED_VALUE' });
  assert.equal(seen[0], 'gog --readonly sheets get SYNTH_ID A1 --render UNFORMATTED_VALUE');
  assert.deepEqual(result.values, [[39599]]);
  assert.equal(result.render, 'UNFORMATTED_VALUE');
});

await asyncTest('provider: 모르는 render 값은 실행하지 않는다', async () => {
  let called = 0;
  const provider = createReadOnlyProvider({
    exec: () => { called += 1; return { status: 0, stdout: envelope({ values: [] }), stderr: '' }; },
    sleep: async () => {},
    clock: () => 0,
    minIntervalMs: 0
  });
  await assert.rejects(() => provider.sheetsGet('SYNTH_ID', 'A1', { render: 'HTML' }), /INVALID_RESPONSE/);
  assert.equal(called, 0);
  assert.deepEqual(SHEET_RENDERS, ['FORMATTED_VALUE', 'UNFORMATTED_VALUE', 'FORMULA']);
});

console.log(`FINAL-G03: ALL ${n} TEST GROUPS PASSED`);
