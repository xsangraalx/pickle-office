/**
 * FINAL-K01 | P1 실제 데이터 연결 준비 — 정적/모의 검증
 *
 *  - 실제 데이터가 없을 때 **숫자를 만들지 않는다**(`not_connected`·`data:null`)
 *  - 데모 값은 고정 픽스처(`PUBLIC_DEMO_FIXTURE`)만, 항상 `synthetic:true`
 *  - 비공개 스냅샷은 authorize 콜백 없이는 열리지 않는다(AUTH_REQUIRED)
 *  - 실제 전송은 아직 `pending`(정직 표기), 수치는 null(추정 금지)
 *  - 블로그·CRM·수익·만다라트·주식수익률 매핑 상태를 소스별로 확인
 */
import assert from 'node:assert/strict';

import {
  createVillageDataBridge,
  PUBLIC_DEMO_FIXTURE,
  PUBLIC_DEMO_SCHEMA,
  projectPublicDemo,
  SHARED_CONTRACT,
  SOURCE_STATUS,
  FRESHNESS
} from '../../modules/data/village-bridge.mjs';
import { createSyntheticDataset } from '../../modules/data/validation.mjs';
import { buildRevenueReport } from '../../modules/data/revenue.mjs';
import { CONNECTION_STATUS } from '../../modules/data/mandalart.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const NOW = 1796171177042;

test('D-01 연결 전에는 모든 건물 데이터가 null 이고 소스는 not_connected 다', () => {
  const snapshot = createVillageDataBridge({ now: NOW }).snapshot();
  const statuses = Object.fromEntries(snapshot.sources.map(source => [source.id, source.status]));
  for (const id of ['mandalart', 'kpi', 'learning', 'revenue', 'blog', 'crm', 'investment']) {
    assert.equal(statuses[id], SOURCE_STATUS.NOT_CONNECTED, id);
  }
  assert.ok(snapshot.buildings.every(building => building.data === null), '숫자를 만들지 않는다');
  assert.ok(snapshot.buildings.every(building => building.demo === null));
});

test('D-02 데모는 고정 픽스처만, 항상 synthetic 이다', () => {
  const snapshot = createVillageDataBridge({ now: NOW, demoData: PUBLIC_DEMO_FIXTURE }).snapshot();
  const pick = id => snapshot.buildings.find(building => building.buildingId === id).demo;
  assert.deepEqual(pick('automation'), { synthetic: true, values: { published: 12, queued: 3 } });
  assert.deepEqual(pick('investment'), { synthetic: true, values: { readOnly: true } });
  assert.equal(pick('cafe'), null);
  assert.equal(pick('residence'), null);
  assert.ok(snapshot.buildings.every(building => building.data === null), '데모가 실제 데이터 자리에 들어가지 않는다');
});

test('D-03 데모 투영은 자유 텍스트·식별자를 통과시키지 않는다', () => {
  // 스키마에 있는 값만 남는다
  assert.deepEqual(projectPublicDemo('hq', { tasksOpen: 3, extra: '비공개 메모', email: 'a@b.c' }), { tasksOpen: 3 });
  // 범위 밖·타입 불일치는 버린다
  assert.equal(projectPublicDemo('hq', { tasksOpen: -1 }), null);
  assert.equal(projectPublicDemo('hq', { tasksOpen: '3' }), null);
  assert.equal(projectPublicDemo('nope', { tasksOpen: 3 }), null);
  assert.deepEqual(Object.keys(PUBLIC_DEMO_SCHEMA).sort(), ['automation', 'cafe', 'hq', 'investment', 'learning', 'lifehouse', 'meeting', 'poniq', 'residence', 'revenue']);
});

test('D-04 비공개 스냅샷은 authorize 없이는 열리지 않는다', () => {
  const data = createVillageDataBridge({ dataset: createSyntheticDataset(2027), now: NOW });
  assert.equal(data.snapshot({ audience: 'private' }).status, 'AUTH_REQUIRED');
  assert.equal(data.businessMetrics().status, 'AUTH_REQUIRED');
  assert.equal(data.personalMetrics().status, 'AUTH_REQUIRED');
  assert.deepEqual(data.goalReferences(), []);

  const opened = createVillageDataBridge({ dataset: createSyntheticDataset(2027), now: NOW, authorize: () => true });
  assert.notEqual(opened.snapshot({ audience: 'private' }).status, 'AUTH_REQUIRED');
});

test('D-05 실제 전송·수익 수치는 아직 null/pending 이다(추정 금지)', () => {
  assert.equal(SHARED_CONTRACT.privateTransport, 'pending');
  assert.equal(SHARED_CONTRACT.timeZone, 'Asia/Seoul');
  const report = buildRevenueReport({});
  assert.equal(report.mode, 'local_prototype');
  assert.equal(report.metrics.independentIncome, null);
  assert.equal(report.metrics.recurringIncome, null);
  assert.equal(report.metrics.netIncome, null);
  assert.equal(report.publicExportAuthorized, false);
  assert.equal(report.persistentStorage, false);
});

test('D-06 만다라트 연결 상태 어휘는 확정 표를 따른다', () => {
  assert.deepEqual(Object.values(CONNECTION_STATUS).sort(), ['candidate_verified', 'connected', 'manual', 'needs_binding', 'not_connected'].sort());
  const snapshot = createVillageDataBridge({ now: NOW }).snapshot();
  const freshness = new Set(Object.values(FRESHNESS));
  for (const source of snapshot.sources) assert.ok(freshness.has(source.freshness), source.id);
});

test('D-07 데이터 갱신 시각이 없으면 freshness 는 unknown/not_connected 다', () => {
  const snapshot = createVillageDataBridge({ now: NOW }).snapshot();
  for (const source of snapshot.sources) {
    if (source.status === SOURCE_STATUS.NOT_CONNECTED) assert.equal(source.freshness, FRESHNESS.NOT_CONNECTED);
    else if (!('observedAt' in source)) assert.ok([FRESHNESS.UNKNOWN, FRESHNESS.FRESH].includes(source.freshness));
  }
  const contract = snapshot.contract;
  assert.equal(contract.privateTransport, 'pending');
  assert.equal(contract.mode, 'local_prototype');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`FINAL-K01 DATA READINESS: ALL ${count} TEST GROUPS PASSED`);
