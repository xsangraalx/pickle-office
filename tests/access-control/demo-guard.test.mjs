/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 공개 데모 진입 제거
 *
 * 운영 주소에서는 데모 파라미터로 들어갈 수 없어야 하고, 개발 호스트에서는 검증을 위해 남깁니다.
 * 운영 화면 감사는 "데모 판독이 있더라도 게이트가 먼저 실행되면 통과"로 판정합니다.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEMO_CODE,
  assertDemoGuardOrder,
  auditDemoSurface,
  guardDemoEntry,
  isDevelopmentHost,
  scanDemoSurface,
  stripDemoFromLocation,
  stripParam
} from '../../integration/access-control/demo-guard.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('DP-01 운영 호스트와 개발 호스트를 구분한다', () => {
  assert.equal(isDevelopmentHost('localhost'), true);
  assert.equal(isDevelopmentHost('127.0.0.1'), true);
  assert.equal(isDevelopmentHost(''), true);
  assert.equal(isDevelopmentHost('xsangraalx.github.io'), false);
  assert.equal(isDevelopmentHost('village.example.com'), false);
});

test('DP-02 운영에서는 데모 파라미터를 닫고 주소에서 지운다', () => {
  const verdict = guardDemoEntry({ hostname: 'xsangraalx.github.io', search: '?demo=1' });
  assert.equal(verdict.allowed, false);
  assert.equal(verdict.strip, true);
  assert.equal(verdict.code, DEMO_CODE.DISABLED_PRODUCTION);

  const historyCalls = [];
  const stripped = stripDemoFromLocation({
    search: '?demo=1',
    pathname: '/village-s0.html',
    hash: '',
    history: { replaceState: (...args) => historyCalls.push(args) }
  });
  assert.equal(stripped.removed, true);
  assert.equal(stripped.url, '/village-s0.html');
  assert.equal(historyCalls.length, 1, '주소를 바꿔야 새로고침에도 데모가 살아나지 않습니다');
});

test('DP-03 개발 호스트에서는 검증용 데모를 허용한다', () => {
  const verdict = guardDemoEntry({ hostname: 'localhost', search: '?demo=1' });
  assert.equal(verdict.allowed, true);
  assert.equal(verdict.strip, false);
  assert.equal(verdict.code, DEMO_CODE.ALLOWED_DEVELOPMENT);
  const strict = guardDemoEntry({ hostname: 'localhost', search: '?demo=1', allowDemoInDevelopment: false });
  assert.equal(strict.allowed, false);
});

test('DP-04 데모를 요청하지 않았으면 아무것도 하지 않는다', () => {
  const verdict = guardDemoEntry({ hostname: 'xsangraalx.github.io', search: '?view=3d' });
  assert.equal(verdict.allowed, false);
  assert.equal(verdict.strip, false);
  assert.equal(verdict.code, DEMO_CODE.NOT_REQUESTED);
  assert.deepEqual(stripParam('?view=3d', 'demo'), { search: '?view=3d', removed: false });
  assert.deepEqual(stripParam('', 'demo'), { search: '', removed: false });
});

test('DP-05 데모 파라미터만 지우고 다른 파라미터는 남긴다', () => {
  assert.deepEqual(stripParam('?demo=1&view=3d', 'demo'), { search: '?view=3d', removed: true });
  assert.deepEqual(stripParam('?view=3d&demo=1', 'demo'), { search: '?view=3d', removed: true });
});

test('DP-06 공개 데모 진입 표면을 찾아낸다', () => {
  const html = '<a href="?demo=1">공개 데모</a>\n<script>const S = new URLSearchParams(location.search).get("demo")==="1"</script>';
  const findings = scanDemoSurface(html);
  const ids = findings.map((finding) => finding.id);
  assert.ok(ids.includes('demo_query'));
  assert.ok(ids.includes('demo_reader'));
  assert.ok(ids.includes('demo_button'));
  for (const finding of findings) assert.ok(finding.line >= 1);
});

test('DP-07 게이트가 데모 판독보다 앞에 있어야 통과한다', () => {
  const bad = '<script>const S=new URLSearchParams(location.search).get("demo")</script>\n<script src="js/village-access-boot.js"></script>';
  const good = '<script src="js/village-access-boot.js"></script>\n<script>const S=new URLSearchParams(location.search).get("demo")</script>';
  assert.equal(assertDemoGuardOrder(bad).ok, false);
  assert.equal(assertDemoGuardOrder(good).ok, true);
  assert.equal(auditDemoSurface(good).ok, true, '합성 검증 경로는 남아 있어도 된다');
  assert.equal(auditDemoSurface(bad).ok, false);
  assert.equal(auditDemoSurface('<script src="js/other.js"></script>').ok, true, '데모 판독이 없으면 게이트도 필요 없다');
  assert.equal(auditDemoSurface('<a href="?demo=1">데모로 보기</a>').ok, false);
});

test('DP-08 운영 화면 파일에 공개 데모 진입 버튼이 없다', () => {
  const files = ['index.html', 'village.html'];
  for (const file of files) {
    const html = fs.readFileSync(path.join(repo, file), 'utf8');
    const audit = auditDemoSurface(html);
    assert.equal(audit.ok, true, `${file}: ${audit.reason}`);
    assert.equal(audit.blocking.length, 0, `${file}: 공개 데모 진입 버튼이 남아 있습니다`);
  }
});

test('DP-09 부트 스크립트가 운영에서 데모를 닫는 코드를 갖고 있다', () => {
  const boot = fs.readFileSync(path.join(repo, 'js/village-access-boot.js'), 'utf8');
  assert.match(boot, /params\.has\('demo'\)/);
  assert.match(boot, /!isDevHost/);
  assert.match(boot, /replaceState/);
  assert.equal(/\?demo=1/.test(boot), false, '부트가 데모 URL 을 직접 만들면 안 됩니다');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`VILLAGE-ACCESS-DEMO: ALL ${count} TEST GROUPS PASSED`);
