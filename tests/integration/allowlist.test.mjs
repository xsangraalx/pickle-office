/**
 * MASTER-INTEGRATION | GAP4 오류 코드 허용 목록 가드 검증 (합성 데이터)
 *
 * 실제 Office 어댑터(`8dc3ce1`)와 Data 브리지(12608d3)를 그대로 쓰고,
 * 그 사이에서 코드를 오염시키는 가짜 어댑터로 가드가 버리는지 확인합니다.
 */
import assert from 'node:assert/strict';
import { createVillageDataBridge } from '../../modules/data/village-bridge.mjs';
import { createSyntheticDataset } from '../../modules/data/validation.mjs';
import { createDataBridgeAdapter } from '../../modules/office/data-bridge.mjs';
import { guardedPush, assertNoUnregisteredCodes, safeMessage, finalizeGuardResult, validateGuardResult, GUARD_RESULT_KEYS } from '../../integration/link/office-push-guard.mjs';
import { isRegisteredErrorCode } from '../../contracts/shared-contract.mjs';

const NOW = Date.UTC(2027, 5, 15, 3, 0, 0);
const HOUR = 3600000;
const at = offset => new Date(NOW - offset).toISOString();

const bridge = overrides => createVillageDataBridge({
  dataset: createSyntheticDataset(2027),
  now: NOW,
  authorize: () => true,
  connections: { blog: 'connected', crm: 'connected' },
  blogReport: { published: 12 },
  crmReport: { channelCount: 3 },
  blogSourceObservedAt: at(HOUR),
  ...overrides
});

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('GAP4-01 실제 Office 어댑터로는 그대로 통과한다', () => {
  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  const result = guardedPush(adapter, bridge(), { clock: () => NOW, audience: 'private' });
  assert.equal(result.accepted, true, result.code ?? '');
  assert.equal(result.code, null);
  assert.equal(result.codeSource, 'none');
  assert.ok(result.attempts >= 1);
  assert.equal(adapter.getViewModel({ includePrivate: false }).status, 'partial');
});

test('GAP4-02 정규식 모양의 비공개 문자열 코드는 버리고 INTERNAL_ERROR', () => {
  const adapter = {
    applySnapshot: () => ({ accepted: false, code: 'SPREADSHEET_ID_1A2B3C4D5E6F', status: 'partial' })
  };
  const result = guardedPush(adapter, bridge(), { clock: () => NOW, audience: 'private' });
  assert.equal(result.accepted, false);
  assert.equal(result.code, 'INTERNAL_ERROR');
  assert.equal(result.codeSource, 'fallback');
  assert.equal(result.reportedCodeRejected, true);
  const serialized = JSON.stringify(result);
  assert.ok(!serialized.includes('SPREADSHEET'));
  assert.ok(!serialized.includes('1A2B3C'));
  assert.equal(assertNoUnregisteredCodes(result).ok, true);
});

test('GAP4-03 등록된 코드는 원문 그대로 전달한다', () => {
  const adapter = { applySnapshot: () => ({ accepted: false, code: 'OFFICE_PUSH_FAILED', stage: 'adapter' }) };
  const result = guardedPush(adapter, bridge(), { clock: () => NOW });
  assert.equal(result.code, 'OFFICE_PUSH_FAILED');
  assert.equal(result.codeSource, 'adapter');
  assert.equal(result.reportedCodeRejected, false);
});

test('GAP4-04 예외 원문(시트 ID·토큰)은 절대 나가지 않는다', () => {
  const adapter = {
    applySnapshot: () => { throw new Error('raw failure: spreadsheetId=PRIVATE_123 token=ya29.SECRET'); }
  };
  const result = guardedPush(adapter, bridge(), { clock: () => NOW });
  assert.equal(result.accepted, false);
  assert.equal(result.code, 'OFFICE_PUSH_FAILED');
  assert.ok(['fixed', 'adapter'].includes(result.codeSource), result.codeSource);
  const serialized = JSON.stringify(result);
  for (const secret of ['PRIVATE_123', 'ya29.SECRET', 'spreadsheetId', 'raw failure']) {
    assert.ok(!serialized.includes(secret), secret);
  }
});

test('GAP4-05 어댑터가 객체가 아니면 OFFICE_ADAPTER_INVALID', () => {
  for (const value of ['ok', 42, null, [], true]) {
    const result = guardedPush({ applySnapshot: () => value }, bridge(), { clock: () => NOW });
    assert.equal(result.code, 'OFFICE_ADAPTER_INVALID', String(value));
    assert.equal(result.accepted, false);
  }
});

test('GAP4-06 코드 없는 거부·브리지 종료도 고정 코드로만', () => {
  const noCode = guardedPush({ applySnapshot: () => ({ accepted: false }) }, bridge(), { clock: () => NOW });
  assert.equal(noCode.code, 'OFFICE_ADAPTER_INVALID', '고정 코드 없는 거부 응답은 어댑터 응답 위반');

  const disposed = bridge();
  disposed.dispose();
  const result = guardedPush(createDataBridgeAdapter({ clock: () => NOW }), disposed, { clock: () => NOW });
  assert.equal(result.accepted, false);
  assert.equal(result.code, 'DATA_BRIDGE_DISPOSED');
  assert.equal(result.codeSource, 'adapter');
});

test('GAP4-07 sanitize 결과에는 허용 목록 밖 코드가 없다', () => {
  const hostile = { applySnapshot: () => ({ accepted: false, code: 'SHEET_9876543210_UNLISTED' }) };
  const result = guardedPush(hostile, bridge(), { clock: () => NOW });
  assert.equal(assertNoUnregisteredCodes(result).ok, true);
  assert.equal(isRegisteredErrorCode(result.code), true);
});

test('GAP4-08 화면 문구는 고정 목록에서만 나온다', () => {
  assert.ok(safeMessage('OFFICE_PUSH_FAILED').includes('Office'));
  assert.equal(safeMessage('SHEET_9876543210'), safeMessage('INTERNAL_ERROR'));
  assert.ok(!safeMessage('SPREADSHEET_PRIVATE').includes('SPREADSHEET'));
});

test('GAP4-09 공개 경로에서는 개인 지표가 어댑터 뷰로 가지 않는다', () => {
  const adapter = createDataBridgeAdapter({ clock: () => NOW });
  const result = guardedPush(adapter, bridge(), { clock: () => NOW, audience: 'public' });
  assert.equal(result.accepted, true);
  const view = adapter.getViewModel({ includePrivate: true });
  const personal = (view.metrics ?? []).filter(metric => metric.scope === 'personal');
  assert.equal(personal.length, 0, '공개 스냅샷에는 personal 행이 없음');
});

test('GAP4-10 SEC-01 반환 필드는 명시적 스키마만 쓴다', () => {
  const hostile = finalizeGuardResult({
    accepted: false,
    code: 'SHEET_PRIVATE_ABC',
    codeSource: 'raw_passthrough',
    stage: 'adapter',
    compatibility: 'contract',
    attempts: 99,
    form: { period: 'marker', connection: 'contract', value: 'money', secret: 'PRIVATE_1A2B' },
    downgradeReasons: ['PERIOD_NOT_CONFIRMED', 'lowercase secret', 'SPREADSHEET_ID_ABC', 'X'.repeat(200), 'NEGATIVE_VALUE_NOT_ACCEPTED'],
    reportedCodeRejected: 'yes',
    privateNote: 'PRIVATE_SENTINEL',
    spreadsheetId: '1A2B3C4D5E6F7G8H9I0J'
  });
  assert.deepEqual(Object.keys(hostile).sort(), [...GUARD_RESULT_KEYS].sort());
  assert.equal(hostile.code, 'INTERNAL_ERROR');
  assert.equal(hostile.codeSource, 'fallback');
  assert.equal(hostile.attempts, null, '범위 밖 시도 횟수는 버린다');
  assert.deepEqual(Object.keys(hostile.form).sort(), ['connection', 'period', 'value']);
  assert.deepEqual(hostile.downgradeReasons, ['PERIOD_NOT_CONFIRMED', 'NEGATIVE_VALUE_NOT_ACCEPTED'], '등록 사유만 남기고 나머지 제거');
  assert.equal(hostile.reportedCodeRejected, false, '문자열 true 는 인정하지 않음');
  const serialized = JSON.stringify(hostile);
  for (const secret of ['PRIVATE_SENTINEL', '1A2B3C4D5E6F', 'spreadsheetId', 'privateNote', 'raw_passthrough']) {
    assert.ok(!serialized.includes(secret), secret);
  }
  assert.equal(validateGuardResult(hostile).ok, true);
});

test('GAP4-11 모든 경로의 반환 객체가 스키마 검사를 통과한다', () => {
  const cases = [
    guardedPush(createDataBridgeAdapter({ clock: () => NOW }), bridge(), { clock: () => NOW }),
    guardedPush({ applySnapshot: () => ({ accepted: false, code: 'SHEET_123' }) }, bridge(), { clock: () => NOW }),
    guardedPush({ applySnapshot: () => 'oops' }, bridge(), { clock: () => NOW }),
    guardedPush({ applySnapshot: () => { throw new Error('PRIVATE_RAW'); } }, bridge(), { clock: () => NOW })
  ];
  for (const result of cases) {
    const validation = validateGuardResult(result);
    assert.equal(validation.ok, true, JSON.stringify(validation));
    assert.deepEqual(Object.keys(result).sort(), [...GUARD_RESULT_KEYS].sort());
  }
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`GAP4-ALLOWLIST: ALL ${count} TEST GROUPS PASSED`);
