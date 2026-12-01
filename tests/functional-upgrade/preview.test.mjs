/**
 * VILLAGE-FUNCTIONAL-UPGRADE / INVESTMENT-CENTER | 독립 미리보기
 *
 * 1) 빌드를 실행해 단일 HTML 두 개를 만든다.
 * 2) 외부 요청(CDN·폰트·이미지 URL)이 없는지 확인한다.
 * 3) 실제로 스크립트를 실행해(최소 DOM) 패널과 인테리어가 동작하는지 확인한다.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { createDocument, attachHost, createElement } from './fake-dom.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const build = spawnSync(process.execPath, ['integration/functional-upgrade/scripts/build-preview.mjs'], { cwd: repo, encoding: 'utf8' });
const functionalPath = path.join(repo, 'integration/preview/village-functional-preview.html');
const investmentPath = path.join(repo, 'integration/preview/investment-center-preview.html');

function scriptOf(html) {
  const match = /<script>\n([\s\S]*?)\n<\/script>/.exec(html);
  assert.ok(match, '스크립트 블록이 없습니다');
  return match[1];
}

function runBundle(html, document, window) {
  const code = scriptOf(html);
  // eslint-disable-next-line no-new-func
  const factory = new Function('document', 'window', code);
  factory(document, window);
}

function clickTarget(document, attributes) {
  const element = createElement('button');
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  document.body.appendChild(element);
  document.dispatch('click', { target: element });
  return element;
}

test('PV-01 빌드가 성공하고 두 미리보기 파일이 생성된다', () => {
  assert.equal(build.status, 0, build.stderr || build.stdout);
  assert.match(build.stdout, /PREVIEW integration\/preview\/village-functional-preview\.html/);
  assert.match(build.stdout, /PREVIEW integration\/preview\/investment-center-preview\.html/);
  for (const file of [functionalPath, investmentPath]) {
    assert.equal(fs.existsSync(file), true);
    assert.ok(fs.statSync(file).size > 60_000, `${path.basename(file)} 가 너무 작습니다`);
  }
});

test('PV-02 외부 요청이 없다(단일 파일·file:// 동작)', () => {
  for (const file of [functionalPath, investmentPath]) {
    const html = fs.readFileSync(file, 'utf8');
    assert.equal(/<script[^>]+src=/i.test(html), false, '외부 스크립트 없음');
    assert.equal(/<link[^>]+href="https?:/i.test(html), false, '외부 스타일 없음');
    assert.equal(/<img[^>]+src="https?:/i.test(html), false, '외부 이미지 없음');
    assert.equal(/@import/.test(html), false, 'CSS @import 없음');
    assert.match(html, /no external requests/);
  }
});

test('PV-03 건물·직원 미리보기 — 패널 열기/탭/닫기', () => {
  const html = fs.readFileSync(functionalPath, 'utf8');
  const { document, window } = createDocument({ width: 1280 });
  const rail = attachHost(document, { attributes: { 'data-preview-rail': '' } });
  attachHost(document, { attributes: { 'data-preview-dock': '' } });
  attachHost(document, { attributes: { 'data-preview-status': '' } });
  runBundle(html, document, window);
  assert.ok(rail.innerHTML.includes('data-building="hq"'), '건물 목록이 그려져야 합니다');
  assert.ok(rail.innerHTML.includes('data-staff="buffett"'));
  const upgrade = window.__vfuPreview;
  assert.ok(upgrade, '미리보기 객체가 노출되어야 합니다');

  const opened = upgrade.openBuilding('automation');
  assert.equal(opened.opened, true);
  const panelHtml = upgrade.html();
  assert.match(panelHtml, /자동화 스튜디오/);
  assert.match(panelHtml, /data-vfu-action="close"/);
  assert.match(panelHtml, /data-key="in_progress"/);

  upgrade.setMenu('reports');
  assert.match(upgrade.html(), /data-key="recent_report"/);

  const staff = upgrade.openStaff('kkomi');
  assert.equal(staff.opened === true || staff.focused === true, true);
  assert.match(upgrade.html(), /꼬미/);
  const closed = upgrade.close();
  assert.equal(closed.view3dRestored, true);
  assert.equal(upgrade.state().open, false);
});

test('PV-04 건물·직원 미리보기 — 스크립트가 예외 없이 10건물 6직원을 만든다', () => {
  const html = fs.readFileSync(functionalPath, 'utf8');
  const { document, window } = createDocument({ width: 390 });
  const rail = attachHost(document, { attributes: { 'data-preview-rail': '' } });
  attachHost(document, { attributes: { 'data-preview-dock': '' } });
  attachHost(document, { attributes: { 'data-preview-status': '' } });
  runBundle(html, document, window);
  assert.equal((rail.innerHTML.match(/data-building=/g) ?? []).length, 10);
  assert.equal((rail.innerHTML.match(/data-staff=/g) ?? []).length, 6);
  assert.equal(window.__vfuPreview.state().layout, 'mobile', '390px 는 모바일 레이아웃');
});

test('PV-05 주식연구소 미리보기 — 인테리어 9오브젝트와 승인 게이트', () => {
  const html = fs.readFileSync(investmentPath, 'utf8');
  const { document, window } = createDocument({ width: 1280 });
  const interior = attachHost(document, { attributes: { 'data-interior': '' } });
  attachHost(document, { attributes: { 'data-status': '' } });
  attachHost(document, { attributes: { 'data-legend': '' } });
  attachHost(document, { attributes: { 'data-nav': '' } });
  attachHost(document, { attributes: { 'data-toast': '', hidden: '' } });
  runBundle(html, document, window);
  assert.ok(interior.innerHTML.includes('ic-interior'), '인테리어가 그려져야 합니다');
  for (const id of ['board-kospi', 'board-kosdaq', 'board-nasdaq', 'board-usdkrw', 'monitor-holdings', 'desk-buffett', 'character-buffett', 'table-strategy', 'shelf-research']) {
    assert.equal(interior.innerHTML.includes(`data-object-id="${id}"`), true, `${id} 누락`);
  }
  const preview = window.__investmentPreview;
  assert.ok(preview);
  assert.equal(preview.center().getHoldings().rows.length, 2);
  // 보유종목 모니터: 데모에서는 합성 예시가 열립니다.
  const monitor = createElement('button');
  monitor.setAttribute('data-object-id', 'monitor-holdings');
  document.body.appendChild(monitor);
  document.dispatch('click', { target: monitor });
  assert.match(preview.upgrade().html(), /보유 종목/);
});

test('PV-06 주식연구소 미리보기 — 섹션 전환과 승인 토글', () => {
  const html = fs.readFileSync(investmentPath, 'utf8');
  const { document, window } = createDocument({ width: 1280 });
  attachHost(document, { attributes: { 'data-interior': '' } });
  attachHost(document, { attributes: { 'data-status': '' } });
  attachHost(document, { attributes: { 'data-legend': '' } });
  attachHost(document, { attributes: { 'data-nav': '' } });
  attachHost(document, { attributes: { 'data-toast': '' } });
  runBundle(html, document, window);
  const preview = window.__investmentPreview;
  for (const section of ['holdings', 'performance', 'market', 'reports', 'research', 'extra']) {
    preview.upgrade().openInvestment(section);
    const panel = preview.upgrade().html();
    assert.ok(panel.length > 500, `${section} 화면이 비어 있습니다`);
    assert.match(panel, /주식연구소/);
  }
  const toggle = createElement('button');
  toggle.setAttribute('data-action', 'toggle-approval');
  document.body.appendChild(toggle);
  document.dispatch('click', { target: toggle });
  assert.equal(preview.center().approved, true);
  assert.equal(preview.center().getHoldings().status, 'OK');
});

test('PV-07 미리보기에는 실제 값·비공개 식별자가 없다', () => {
  for (const file of [functionalPath, investmentPath]) {
    const html = fs.readFileSync(file, 'utf8');
    assert.equal(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(html.replace(/@(?:example|test|invalid)/g, '')), false, '이메일 없음');
    assert.equal(/\b1[A-Za-z0-9_-]{43}\b/.test(html), false, '시트 ID 없음');
    assert.equal(/삼성전자|SK하이닉스|현대차/.test(html), false, '실제 보유종목 이름 없음');
    assert.match(html, /합성/);
  }
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`VILLAGE-PREVIEW: ALL ${count} TEST GROUPS PASSED`);
