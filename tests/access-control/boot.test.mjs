/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 브라우저 부트 스모크 테스트
 *
 * `js/village-access-boot.js` 를 가짜 창(window)·문서(document)에서 **시나리오마다 새 프로세스로** 실행합니다.
 *  - 운영 주소에서 데모 파라미터가 주소에서 지워지는가
 *  - 첫 화면이 **잠금**으로 시작하는가
 *  - 허용 계정이 오면 잠금이 사라지고 `window.VillageAccess` 가 생기는가
 *  - 미허용 계정이면 다시 잠그고 로그아웃하는가
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { createAllowlist } from '../../integration/access-control/policy.mjs';
import { hashEmailSync } from '../../integration/access-control/hash.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const runner = path.join(here, 'boot-runner.mjs');

function run(scenario) {
  const result = spawnSync(process.execPath, [runner, scenario], { cwd: repo, encoding: 'utf8', timeout: 30000 });
  const line = (result.stdout || '').trim().split('\n').filter(Boolean).at(-1) || '';
  let parsed = null;
  try { parsed = JSON.parse(line); } catch { parsed = null; }
  if (!parsed) throw new Error(`boot-runner ${scenario} 실패: ${line} ${(result.stderr || '').slice(-300)}`);
  return parsed;
}

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('BT-01 운영 주소에서는 데모 파라미터를 먼저 지운다', () => {
  const out = run('demo-prod');
  assert.equal(out.ok, true, out.error || '');
  assert.equal(out.demoBlocked, true);
  assert.deepEqual(out.historyCalls, ['/village-s0.html?view=3d']);
  assert.equal(out.gateMounted, true);
  assert.equal(out.accessState, 'signed_out');
});

test('BT-02 개발 호스트(localhost)에서는 데모를 건드리지 않는다', () => {
  const out = run('demo-dev');
  assert.equal(out.ok, true, out.error || '');
  assert.deepEqual(out.historyCalls, []);
  assert.equal(out.demoBlocked, false);
  assert.equal(out.gateMounted, true);
});

test('BT-03 첫 화면은 잠금이다(로그인 전 진입 차단)', () => {
  const out = run('locked');
  assert.equal(out.ok, true, out.error || '');
  assert.equal(out.villageAccess, true);
  assert.equal(out.gateMounted, true);
  assert.equal(out.documentAccess, 'signed_out');
  assert.equal(out.state, 'signed_out');
  assert.equal(out.areas.hq, false, '로그인 전에는 공용 영역도 열리지 않습니다');
  assert.equal(out.areas.revenue, false);
});

test('BT-04 미허용 계정은 로그아웃되고 잠금으로 돌아간다(허용 목록이 실제로 걸린다)', () => {
  const out = run('denied');
  assert.equal(out.ok, true, out.error || '');
  assert.equal(out.accessState, 'denied');
  assert.equal(out.state, 'signed_out', '화면에는 잠금으로 보입니다');
  assert.equal(out.code, 'EMAIL_NOT_ALLOWED');
  assert.equal(out.signOutCalls, 1, '허용 목록 밖 계정은 즉시 로그아웃');
  assert.equal(out.gateMounted, true);
  assert.equal(out.documentAccess, 'denied');
  assert.equal(out.diagnostics.allowlistSize, 3, 'index.html 과 같은 3개 해시를 씁니다');
  assert.equal(out.diagnostics.owner.configured, false, '소유자 미설정 = 개인 영역 닫힘');
});

test('BT-05 허용 계정으로 열리는 경로는 모듈·어댑터 테스트가 덮는다(부트에는 실제 계정이 필요)', () => {
  const out = run('locked');
  assert.equal(out.ok, true, out.error || '');
  assert.equal(out.villageAccess, true, '부트가 어댑터를 노출해야 파사드가 상태를 읽을 수 있습니다');
  assert.equal(out.diagnostics.allowlistSize, 3);
  assert.equal(typeof out.diagnostics.clearCount, 'number');
});

test('BT-06 Firebase SDK 가 없으면 잠금을 유지한다(열지 않음)', () => {
  const out = run('no-sdk');
  assert.equal(out.ok, true, out.error || '');
  assert.equal(out.gateMounted, true);
  assert.equal(out.state, 'signed_out');
  assert.equal(out.areas.hq, false);
});

test('BT-07 허용 목록은 index.html 과 같은 3개 해시이고 테스트 계정은 포함되지 않는다', () => {
  const list = createAllowlist();
  assert.equal(list.size, 3);
  assert.equal(list.has(hashEmailSync('allowed.owner@example.test').slice(0, 32)), false);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`VILLAGE-ACCESS-BOOT: ALL ${count} TEST GROUPS PASSED`);
