/**
 * MASTER-INTEGRATION | 공통 계약 최종본 검증 (합성·정적 검사만)
 *
 * 확인하는 것
 *  - 스키마 정본(module)과 `contracts/shared-schema.json` 이 같은가
 *  - 이벤트 카탈로그·목표·버킷·단위·기간·오류 코드 규칙이 확정대로인가
 *  - 건물 10개(life→lifehouse)·직원 4+1+1(별칭 포함) 매핑이 왕복하는가
 *  - 화면(`village.html`) 실제 ID 와 확정표가 1:1 인가
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  CONTRACT_VERSION,
  CONTRACT_REVISION,
  contractSchema,
  catalog,
  validateEvent,
  validateGoal,
  parseGoalId,
  validateBucketId,
  validateBuildingId,
  toContractBuildingId,
  toSceneBuildingId,
  buildingPerformanceLink,
  staffKind,
  toContractStaffId,
  toSceneStaffId,
  staffCanExecute,
  normalizeUnit,
  isMoneyUnit,
  isKnownUnit,
  valueRule,
  isPeriod,
  isPeriodLabel,
  ERROR_CODES,
  ERROR_FALLBACK,
  isRegisteredErrorCode,
  normalizeErrorCode,
  publicSnapshot,
  BUILDING_IDS
} from '../../contracts/shared-contract.mjs';
import { mappingReport, BUILDING_MAP, STAFF_MAP, GOAL_ID_SPEC, enumerateGoalIds, enumerateBucketIds, staffMapping, buildingMapping } from '../../integration/contract/mapping.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../..');
const villageHtml = fs.readFileSync(resolve(repo, 'village.html'), 'utf8');

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('CONTRACT-01 기본 정본 스키마와 JSON 스키마가 동일하다', () => {
  const json = JSON.parse(fs.readFileSync(resolve(repo, 'contracts/shared-schema.json'), 'utf8'));
  assert.deepEqual(json, contractSchema());
  assert.equal(CONTRACT_VERSION, '1.0.0');
  assert.equal(CONTRACT_REVISION, 'FINAL');
  assert.equal(contractSchema().buildingMappingStatus, 'confirmed');
  assert.equal(contractSchema().staffMappingStatus, 'confirmed');
  assert.equal(contractSchema().privateTransport, 'pending', '설계만 끝났고 실제 전송은 아직 없음');
  assert.equal(contractSchema().privateAuth.status, 'designed_not_deployed');
});

test('CONTRACT-02 이벤트 카탈로그 17/1/4 와 검증 함수', () => {
  const c = catalog();
  assert.equal(c.direct.length, 17);
  assert.equal(c.derived.length, 1);
  assert.equal(c.reserved.length, 4);
  assert.equal(new Set([...c.direct, ...c.derived, ...c.reserved].map(e => e.type)).size, 22);
  assert.equal(validateEvent('office_01', 'task.created'), null);
  assert.equal(validateEvent('data_integration', 'source.checked'), 'EVENT_NOT_ACTIVE');
  assert.equal(validateEvent('office_01', 'approval.requested'), 'SOURCE_TYPE_MISMATCH');
  assert.equal(validateEvent('office_01', 'unknown.type'), 'EVENT_TYPE_NOT_REGISTERED');
});

test('CONTRACT-03 목표 ID 문법 — 64개 전부 유효, 잘못된 형식 거부', () => {
  const ids = enumerateGoalIds(2027);
  assert.equal(ids.length, 64);
  assert.equal(new Set(ids).size, 64);
  assert.equal(ids[0], 'M27-01-01');
  assert.equal(ids.at(-1), 'M27-08-08');
  for (const id of ids) {
    assert.equal(validateGoal(id, new Set([id])), null);
    const parsed = parseGoalId(id);
    assert.equal(parsed.year, 2027);
    assert.ok(parsed.areaNumber >= 1 && parsed.areaNumber <= 8);
    assert.ok(parsed.slot >= 1 && parsed.slot <= 8);
  }
  assert.equal(parseGoalId('M28-01-01').year, 2028);
  for (const bad of ['M27-01-09', 'M27-09-01', 'M27-00-01', 'M01', 'M27-1-1', 'A27-01-01', '', null]) {
    assert.equal(validateGoal(bad, new Set()), 'INVALID_GOAL_ID', String(bad));
    assert.equal(parseGoalId(bad), null, String(bad));
  }
  assert.equal(validateGoal('M27-01-01', 'not-a-set'), 'GOAL_REGISTRY_NOT_CONNECTED');
  assert.equal(GOAL_ID_SPEC.goalsPerYear, 64);
});

test('CONTRACT-04 버킷 ID B01~B40', () => {
  const buckets = enumerateBucketIds();
  assert.equal(buckets.length, 40);
  assert.equal(buckets[0], 'B01');
  assert.equal(buckets.at(-1), 'B40');
  for (const id of buckets) assert.equal(validateBucketId(id), null);
  for (const bad of ['B00', 'B41', 'B1', 'b01', '', null]) assert.notEqual(validateBucketId(bad), null, String(bad));
});

test('CONTRACT-05 건물 10개 · life→lifehouse · cafe/residence 실적 없음', () => {
  assert.equal(BUILDING_IDS.length, 10);
  assert.deepEqual([...BUILDING_IDS].sort(), ['automation', 'cafe', 'hq', 'investment', 'learning', 'lifehouse', 'meeting', 'poniq', 'residence', 'revenue']);
  assert.equal(toContractBuildingId('life'), 'lifehouse');
  assert.equal(toSceneBuildingId('lifehouse'), 'life');
  assert.equal(toContractBuildingId('hq'), 'hq');
  assert.equal(toContractBuildingId('basement'), null);
  assert.equal(toSceneBuildingId('basement'), null);
  assert.equal(validateBuildingId('lifehouse'), null);
  assert.equal(validateBuildingId('life'), 'UNKNOWN_BUILDING_ID');
  assert.equal(buildingPerformanceLink('cafe'), 'NO_PERFORMANCE_LINK');
  assert.equal(buildingPerformanceLink('residence'), 'NO_PERFORMANCE_LINK');
  assert.equal(buildingPerformanceLink('hq'), 'CONNECTED');
  assert.equal(BUILDING_MAP.length, 10);
  for (const entry of BUILDING_MAP) {
    assert.equal(toContractBuildingId(entry.sceneId), entry.contractId);
    assert.equal(toSceneBuildingId(entry.contractId), entry.sceneId);
  }
});

test('CONTRACT-06 직원 4 실행 + 1 화면전용 + 1 예약, 별칭 왕복', () => {
  assert.equal(staffKind('gomdeng'), 'staff');
  assert.equal(staffKind('porori'), 'staff');
  assert.equal(staffKind('chatty'), 'staff');
  assert.equal(staffKind('kkomi'), 'staff');
  assert.equal(staffKind('chati'), 'staff', '화면 ID 도 계약 직원으로 해석');
  assert.equal(staffKind('kkoomi'), 'staff');
  assert.equal(staffKind('mungchi'), 'scene_only');
  assert.equal(staffKind('buffett'), 'reserved');
  assert.equal(staffKind('stranger'), 'unknown');
  assert.equal(toSceneStaffId('chatty'), 'chati');
  assert.equal(toSceneStaffId('kkomi'), 'kkoomi');
  assert.equal(toContractStaffId('chati'), 'chatty');
  assert.equal(toContractStaffId('kkoomi'), 'kkomi');
  assert.equal(staffCanExecute('gomdeng'), true);
  assert.equal(staffCanExecute('mungchi'), false, 'Office 기록이 없으므로 업무 배정 대상이 아님');
  assert.equal(staffCanExecute('buffett'), false, '예약 직원은 실행 권한 없음');
  assert.equal(staffMapping('kkoomi').name, '꼬미');
  assert.equal(buildingMapping('life').contractId, 'lifehouse');
  assert.equal(STAFF_MAP.length, 6);
});

test('CONTRACT-07 단위 어휘와 음수 규칙 — 금액만 음수 실측', () => {
  assert.equal(normalizeUnit(' KRW '), 'krw');
  assert.equal(isMoneyUnit('원'), true);
  assert.equal(isMoneyUnit('USD'), true);
  assert.equal(isMoneyUnit('count'), false);
  assert.equal(isKnownUnit('krw'), true);
  assert.equal(isKnownUnit('minute'), true);
  assert.equal(isKnownUnit('boxes'), false);

  assert.equal(valueRule(-200000, 'krw').value, -200000);
  assert.equal(valueRule(-200000, '원').value, -200000);
  assert.equal(valueRule(-3, 'count').value, null);
  assert.equal(valueRule(-3, 'count').reason, 'NEGATIVE_NOT_MONEY_UNIT');
  assert.equal(valueRule(-1, 'percent').value, null);
  assert.equal(valueRule(-1, 'boxes').value, null);
  assert.equal(valueRule(0, 'count').value, 0, '0 은 실측 0');
  assert.equal(valueRule(null, 'count').value, null, 'null 은 모름');
  assert.equal(valueRule('12', 'count').reason, 'NOT_A_NUMBER');
});

test('CONTRACT-08 집계 기간 — YYYY-MM 만 기간, unknown 표식 제외', () => {
  assert.equal(isPeriod('2027-05'), true);
  assert.equal(isPeriod('2027-12'), true);
  assert.equal(isPeriod('2027-13'), false);
  assert.equal(isPeriod('2027-00'), false);
  assert.equal(isPeriod('2027-5'), false);
  assert.equal(isPeriod('unknown'), false);
  assert.equal(isPeriodLabel('unknown'), true);
  assert.equal(isPeriod(null), false);
});

test('CONTRACT-09 GAP4 허용 목록 — 정규식 모양이라도 등록 코드가 아니면 대체', () => {
  assert.ok(ERROR_CODES.length > 40);
  assert.equal(new Set(ERROR_CODES).size, ERROR_CODES.length, '중복 없음');
  assert.equal(ERROR_FALLBACK, 'INTERNAL_ERROR');
  for (const code of ['OFFICE_PUSH_FAILED', 'OFFICE_ADAPTER_INVALID', 'DATA_BRIDGE_INVALID', 'INVALID_METRIC_VALUE', 'AUTH_REQUIRED', 'EMAIL_NOT_ALLOWED']) {
    assert.equal(isRegisteredErrorCode(code), true, code);
    assert.equal(normalizeErrorCode(code), code);
  }
  for (const hostile of ['SPREADSHEET_ID_1A2B3C', 'SHEET_1234567890', 'PRIVATE_TOKEN_ABC', 'sheet-id', 'ERR']) {
    assert.equal(isRegisteredErrorCode(hostile), false, hostile);
    assert.equal(normalizeErrorCode(hostile), ERROR_FALLBACK, hostile);
  }
  assert.equal(normalizeErrorCode(null), ERROR_FALLBACK);
  assert.equal(normalizeErrorCode({ code: 'x' }), ERROR_FALLBACK);
});

test('CONTRACT-10 공개 스냅샷은 값 없이 확정 상태만 알린다', () => {
  const snapshot = publicSnapshot();
  assert.equal(snapshot.contractVersion, '1.0.0');
  assert.equal(snapshot.contractRevision, 'FINAL');
  assert.equal(snapshot.buildingMappingStatus, 'confirmed');
  assert.equal(snapshot.privateTransport, 'pending');
  assert.equal(snapshot.characters.length, 4);
  assert.equal(snapshot.dataIntegration.status, 'not_connected');
  assert.ok(!JSON.stringify(snapshot).includes('secret'));
});

test('CONTRACT-11 화면 원본 ID 와 확정표가 1:1', () => {
  const report = mappingReport(villageHtml);
  assert.deepEqual(report.issues, []);
  assert.equal(report.sceneChecked, true);
  assert.equal(report.sceneBuildingCount, 10);
  assert.equal(report.sceneStaffCount, 6);
  assert.equal(report.buildingMappingStatus, 'confirmed');
  assert.equal(report.staffMappingStatus, 'confirmed');
  assert.equal(report.goalIdStatus, 'confirmed');
  assert.deepEqual(report.counts, {
    buildings: 10,
    staff: 6,
    staffExecutable: 4,
    sceneOnly: 1,
    reserved: 1,
    goalsPerYear: 64,
    buckets: 40
  });
});

test('CONTRACT-12 화면 원문 없이도 확정표 자체는 일관적이다', () => {
  const report = mappingReport(null);
  assert.deepEqual(report.issues, []);
  assert.equal(report.sceneChecked, false);
  assert.equal(report.sceneBuildingCount, null);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`SHARED-CONTRACT-FINAL: ALL ${count} TEST GROUPS PASSED`);
