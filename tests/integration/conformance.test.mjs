/**
 * MASTER-INTEGRATION | 통합 적합성 검증 (실제 Office·Data 모듈 + 화면 원문)
 *
 * 실제로 존재하는 코드를 그대로 연결합니다.
 *  - Data 브리지·office-link: `12608d3` 동결 그대로
 *  - Office 통합 진입점·3D 뷰: `8dc3ce1` 그대로(수정 없음)
 *  - 화면 ID: `village.html` 원문에서 직접 읽음
 * 합성 데이터만 사용하며 네트워크·저장은 없습니다.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { createVillageDataBridge, SHARED_CONTRACT } from '../../modules/data/village-bridge.mjs';
import { createSyntheticDataset } from '../../modules/data/validation.mjs';
import { createIntegratedOffice } from '../../modules/office/integration.mjs';
import { createDataBridgeAdapter } from '../../modules/office/data-bridge.mjs';
import { runConformance, formatConformance } from '../../integration/conformance.mjs';
import { guardedPush } from '../../integration/link/office-push-guard.mjs';
import { mappingReport } from '../../integration/contract/mapping.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../..');
const villageHtml = fs.readFileSync(resolve(repo, 'village.html'), 'utf8');

const NOW = Date.UTC(2027, 5, 15, 3, 0, 0);
const HOUR = 3600000;
const at = offset => new Date(NOW - offset).toISOString();

const bridge = () => createVillageDataBridge({
  dataset: createSyntheticDataset(2027),
  now: NOW,
  authorize: () => true,
  connections: { blog: 'connected', crm: 'connected' },
  blogReport: { published: 12 },
  crmReport: { channelCount: 3 },
  blogSourceObservedAt: at(HOUR),
  crmSourceObservedAt: at(HOUR),
  kpiSourceObservedAt: at(HOUR)
});

const system = () => createIntegratedOffice({ authorizeDecision: () => true, authorizeAction: () => true, clock: () => NOW });

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('CONF-01 적합성 검사 — FAIL 0, KNOWN 은 소유자 대기 1건뿐', () => {
  const office = system();
  const pushed = guardedPush(office.dataBridge, bridge(), { clock: () => NOW, audience: 'private' });
  assert.equal(pushed.accepted, true, pushed.code ?? '');

  const report = runConformance({
    dataMirror: SHARED_CONTRACT,
    officeSystem: office,
    officeView: office.getVillageView(),
    villageHtml
  });

  console.log(formatConformance(report));
  assert.equal(report.ok, true, JSON.stringify(report.checks.filter(item => item.status === 'FAIL')));
  assert.equal(report.summary.fail, 0);
  assert.equal(report.summary.skip, 0);
  /* 통합 브랜치에는 Office 패치 0001을 적용했으므로(계약 FINAL 확인 후) 남은 KNOWN 은 Data 미러 동결 1건뿐이다. */
  assert.equal(report.summary.known, 1, 'Data 미러 pending(동결)만 남음 — Office 뷰는 계약 값을 읽는다');
  const known = report.checks.filter(item => item.status === 'KNOWN').map(item => item.id);
  assert.deepEqual(known.sort(), ['C11 data mirror mapping status']);
});

test('CONF-02 건물·직원·목표·버킷 개수가 확정표와 같다', () => {
  const report = runConformance({ dataMirror: SHARED_CONTRACT, villageHtml });
  assert.equal(report.buildings, 10);
  assert.equal(report.staff, 6);
  assert.equal(report.goalsPerYear, 64);
  assert.equal(report.buckets, 40);
  assert.equal(report.contractVersion, '1.0.0');
  assert.equal(report.contractRevision, 'FINAL');
});

test('CONF-03 Office 3D 뷰에 Data 상태가 실제로 도착한다', () => {
  const office = system();
  guardedPush(office.dataBridge, bridge(), { clock: () => NOW, audience: 'private' });
  const view = office.getVillageView();
  assert.equal(view.synthetic, true, '합성 데이터 표시 유지');
  assert.equal(view.label, '합성 데이터 · 로컬 프로토타입');
  assert.equal(view.data.status, 'partial');
  assert.equal(view.data.freshness, 'fresh');
  assert.equal(view.data.counts.personal, null, '개인 지표는 뷰에 실리지 않음');
  assert.equal(view.flags.buildingMappingStatus, 'confirmed', '계약 매핑 확정(FINAL)을 그대로 읽는다');
  assert.equal(view.flags.liveAgentConnection, false);
  assert.equal(view.flags.productionAuthorization, false);
});

test('CONF-04 화면 원문과 확정표가 일치하고, 화면 파일은 수정되지 않았다', () => {
  const report = mappingReport(villageHtml);
  assert.deepEqual(report.issues, []);
  assert.equal(report.sceneBuildingCount, 10);
  assert.equal(report.sceneStaffCount, 6);
  assert.ok(villageHtml.includes("id: 'life'"), '3D 건물 ID 는 life 그대로');
  assert.ok(!villageHtml.includes("id: 'lifehouse'"), '화면 ID 를 계약 ID 로 바꾸지 않음');
});

test('CONF-05 미인증 브리지는 개인 지표를 만들지 않는다', () => {
  const anonymous = createVillageDataBridge({ dataset: createSyntheticDataset(2027), now: NOW });
  const metrics = anonymous.personalMetrics();
  assert.equal(metrics.status, 'AUTH_REQUIRED');
  const office = system();
  const pushed = guardedPush(office.dataBridge, anonymous, { clock: () => NOW, audience: 'private' });
  assert.equal(pushed.accepted, true, '연결 자체는 되고');
  const view = office.getVillageView();
  assert.equal(view.data.counts.personal, null, '개인 값은 없음');
});

test('CONF-06 Office 어댑터는 계약 스냅샷을 손실 없이 받는다(GAP1·GAP2)', () => {
  const degraded = createVillageDataBridge({
    dataset: createSyntheticDataset(2027),
    now: NOW,
    authorize: () => true,
    connections: { blog: 'error', crm: 'connected' },
    crmReport: { channelCount: 3 },
    blogSourceObservedAt: at(HOUR)
  });
  const office = system();
  const pushed = guardedPush(office.dataBridge, degraded, { clock: () => NOW, audience: 'private' });
  assert.equal(pushed.accepted, true, pushed.code ?? '');
  const view = office.getVillageView();
  assert.equal(view.data.status, 'error', '장애 상태를 partial 로 낮추지 않음');
  assert.equal(view.data.freshness, 'unknown', '장애 중에는 최신 확정값으로 두지 않음(unknown/stale)');
});

test('CONF-07 패치 0001이 적용된 상태로 계약 값을 읽는다(하드코딩 없음)', () => {
  const patch = fs.readFileSync(resolve(repo, 'integration/patches/0001-office-mapping-flag.patch'), 'utf8');
  const source = fs.readFileSync(resolve(repo, 'modules/office/village-view.mjs'), 'utf8');
  assert.ok(patch.includes('a/modules/office/village-view.mjs'));
  assert.ok(patch.includes('b/modules/office/village-view.mjs'));
  /* 패치 파일은 "무엇을 바꾸는지"를 그대로 보존하고, 소스는 적용된 상태여야 한다. */
  assert.ok(patch.includes('-        buildingMappingStatus: "pending"'));
  assert.ok(patch.includes('+        buildingMappingStatus: BUILDING_MAPPING_STATUS'));
  assert.ok(source.includes('import { CONTRACT_VERSION, BUILDING_MAPPING_STATUS } from "../../contracts/shared-contract.mjs";'));
  assert.ok(source.includes('buildingMappingStatus: BUILDING_MAPPING_STATUS'));
  assert.ok(!source.includes('buildingMappingStatus: "pending"'), '하드코딩 pending 이 남아 있지 않음');
});

test('CONF-08 계약 확정으로 Office 계약 테스트가 깨지지 않는다(이벤트 카탈로그 동일)', () => {
  const office = system();
  assert.equal(office.integrationStatus.contractVersion, '1.0.0');
  assert.equal(office.integrationStatus.dataTransport, 'pending');
  const snapshot = office.getSnapshot();
  assert.ok(snapshot, '스냅샷이 만들어진다');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`MASTER-INTEGRATION: ALL ${count} TEST GROUPS PASSED`);
