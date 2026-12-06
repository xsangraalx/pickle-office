/**
 * INVESTMENT-CENTER | 인테리어 모델·렌더 (4구역 · 9오브젝트)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ZONES,
  ZONE,
  INTERIOR_OBJECTS,
  OBJECT_COUNT,
  objectById,
  objectsByZone,
  clickPayload,
  resolveObjectData,
  scenePlacement,
  INTERIOR_OBJECT_EVENT,
  INTERIOR_PALETTE
} from '../../integration/investment-center/interior/interior-model.mjs';
import { renderInterior, renderObjectLegend } from '../../integration/investment-center/interior/interior-render.mjs';
import { createInvestmentCenter } from '../../integration/investment-center/index.mjs';
import { DEMO_INVESTMENT_INPUT } from '../../integration/functional-upgrade/preview/preview-data.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('IN-01 구역 4개 · 오브젝트 9종(요구사항의 목록 그대로)', () => {
  assert.equal(ZONES.length, 4);
  assert.deepEqual(ZONES.map(zone => zone.id), [ZONE.BIGBOARD, ZONE.DESK, ZONE.STRATEGY, ZONE.RESEARCH]);
  assert.equal(OBJECT_COUNT, 9);
  assert.equal(INTERIOR_OBJECTS.length, 9);
  assert.deepEqual(INTERIOR_OBJECTS.map(object => object.id), [
    'board-kospi', 'board-kosdaq', 'board-nasdaq', 'board-usdkrw',
    'monitor-holdings', 'desk-buffett', 'character-buffett', 'table-strategy', 'shelf-research'
  ]);
  for (const object of INTERIOR_OBJECTS) {
    assert.equal(ZONES.some(zone => zone.id === object.zone), true, `${object.id} 구역 없음`);
    assert.ok(object.data.domain, `${object.id} 데이터 매핑 없음`);
    assert.ok(object.view.open, `${object.id} 클릭 화면 없음`);
  }
  assert.equal(objectsByZone(ZONE.BIGBOARD).length, 4);
  assert.equal(objectsByZone(ZONE.DESK).length, 3);
  assert.equal(objectsByZone(ZONE.STRATEGY).length, 1);
  assert.equal(objectsByZone(ZONE.RESEARCH).length, 1);
});

test('IN-02 클릭 이벤트 payload — 승인 계정 게이트', () => {
  const board = clickPayload('board-kospi');
  assert.equal(board.type, INTERIOR_OBJECT_EVENT);
  assert.equal(board.ok, true);
  assert.deepEqual(board.view, { open: 'investment', section: 'market', focus: 'kospi' });
  const locked = clickPayload('monitor-holdings');
  assert.equal(locked.ok, false);
  assert.equal(locked.reason, 'APPROVAL_REQUIRED');
  assert.equal(locked.locked, true);
  const allowed = clickPayload('monitor-holdings', { approved: true });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.view.section, 'holdings');
  assert.equal(clickPayload('nope').reason, 'UNKNOWN_OBJECT');
  assert.equal(clickPayload('character-buffett').view.open, 'staff');
  assert.equal(clickPayload('character-buffett').view.staffId, 'buffett');
});

test('IN-03 오브젝트 값은 실제 화면 데이터에서 해석한다', () => {
  const center = createInvestmentCenter(DEMO_INVESTMENT_INPUT);
  const market = center.getMarket();
  const kospi = objectById('board-kospi');
  const data = resolveObjectData(kospi, { market, holdings: null, performance: null, reports: null, staff: null });
  assert.equal(data.value, 2548.31);
  assert.equal(data.delay, '종가');
  const holdingsData = resolveObjectData(objectById('monitor-holdings'), { market, holdings: center.getHoldings() });
  assert.equal(holdingsData.count, 2);
  assert.equal(holdingsData.rate, 0.91);
  const tableData = resolveObjectData(objectById('table-strategy'), { performance: center.getPerformance() });
  assert.equal(tableData.rate, 77.3);
  assert.equal(resolveObjectData(objectById('board-kospi'), {}), null);
});

test('IN-04 3D 배치표는 같은 ID·앵커를 제공한다', () => {
  const placement = scenePlacement();
  assert.equal(placement.objects.length, 9);
  assert.equal(placement.event, INTERIOR_OBJECT_EVENT);
  assert.equal(placement.objects.filter(item => item.requiresApproval).map(item => item.id).join(), 'monitor-holdings');
  for (const item of placement.objects) {
    assert.equal(Number.isFinite(item.anchor.x), true);
    assert.equal(Number.isFinite(item.anchor.y), true);
  }
});

test('IN-05 인테리어 HTML — 9개 오브젝트 ID·티커·잠금/열림', () => {
  const center = createInvestmentCenter(DEMO_INVESTMENT_INPUT);
  const interior = center.getInterior({ asOf: DEMO_INVESTMENT_INPUT.sheetReadAt });
  for (const object of INTERIOR_OBJECTS) {
    assert.equal(interior.html.includes(`data-object-id="${object.id}"`), true, `${object.id} 누락`);
  }
  assert.match(interior.html, /class="ic-ticker"/);
  assert.match(interior.html, /DATA|MARKET BOARD/);
  assert.match(interior.html, /매매 기능은 없습니다/);
  assert.equal(interior.html.includes('<script'), false, '외부 스크립트 없음');

  const locked = renderInterior({ approved: false });
  assert.match(locked, /승인 계정 전용/);
  const open = renderInterior({ approved: true, holdings: center.getHoldings() });
  assert.equal(open.includes('승인 계정 전용'), false);
  const legend = renderObjectLegend({ approved: false });
  assert.equal((legend.match(/data-object-id=/g) ?? []).length, 9);
  assert.match(legend, /data-locked="1"/);
});

test('IN-06 인테리어 CSS — 딥네이비·차콜·화이트·우드·타일·간접조명', () => {
  const css = fs.readFileSync(path.join(repo, 'integration/investment-center/interior/interior.css'), 'utf8');
  assert.match(css, /--ic-navy: #0b1526/);
  assert.match(css, /--ic-charcoal: #1b2028/);
  assert.match(css, /--ic-wood: #8a6440/);
  assert.match(css, /--ic-tile: #3a424e/);
  assert.match(css, /ic-window/);
  assert.match(css, /ic-pendant/);
  assert.match(css, /grid-template-columns: repeat\(4, 1fr\)/);
  assert.match(css, /@media \(max-width: 860px\)/);
  assert.equal(/url\(|@import|https?:\/\//.test(css), false, '외부 자원 없음');
  assert.equal(INTERIOR_PALETTE.navy, '#0b1526');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`INVESTMENT-INTERIOR: ALL ${count} TEST GROUPS PASSED`);
