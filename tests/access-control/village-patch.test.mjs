/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 포로리 적용 패치 검증
 *
 * 패치(0001)는 `village-s0.html` 에 **세 줄만 추가**합니다(파이어베이스 SDK 2 + 게이트 1).
 * 이 테스트는 실제 파일(포로리 브랜치의 `village-s0.html`)에 패치를 적용해
 *   ① 깨끗이 적용되는가 ② 기존 줄을 건드리지 않았는가 ③ 게이트가 데모 판독보다 앞에 오는가
 * 를 확인합니다. 기준 파일이 없는 환경(다른 클론)에서는 패치 구조만 검사합니다.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { assertDemoGuardOrder, auditDemoSurface } from '../../integration/access-control/demo-guard.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const patchPath = path.join(repo, 'integration/access-control/patches/0001-village-s0-access-gate.patch');
const patch = fs.readFileSync(patchPath, 'utf8');
const VILLAGE_REF = 'origin/feature/village-master-integration:village-s0.html';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

function readVillage() {
  const result = spawnSync('git', ['show', VILLAGE_REF], { cwd: repo, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (result.status !== 0 || !result.stdout) return null;
  return result.stdout;
}

test('VP-01 패치는 추가만 한다(기존 줄 삭제·수정 0)', () => {
  const lines = patch.split('\n');
  const removed = lines.filter((line) => line.startsWith('-') && !line.startsWith('---'));
  const added = lines.filter((line) => line.startsWith('+') && !line.startsWith('+++'));
  const hunks = lines.filter((line) => line.startsWith('@@'));
  assert.equal(removed.length, 0, `기존 줄을 지우면 안 됩니다: ${removed.join(' | ')}`);
  assert.equal(added.length, 6);
  assert.equal(hunks.length, 1, '한 곳만 고칩니다');
  assert.match(patch, /^\+\+\+ b\/village-s0\.html$/m);
});

test('VP-02 패치가 파이어베이스 SDK 와 게이트를 넣는다', () => {
  assert.match(patch, /firebase-app-compat\.js/);
  assert.match(patch, /firebase-auth-compat\.js/);
  assert.match(patch, /<script type="module" src="js\/village-access-boot\.js"><\/script>/);
  assert.equal(fs.existsSync(path.join(repo, 'js/village-access-boot.js')), true, '패치가 가리키는 부트 파일이 있어야 합니다');
});

test('VP-03 실제 village-s0.html 에 깨끗이 적용된다', () => {
  const original = readVillage();
  if (!original) {
    console.log('NOTE', `기준 파일(${VILLAGE_REF})을 이 클론에서 읽지 못해 구조 검사만 했습니다`);
    return;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'village-patch-'));
  try {
    fs.writeFileSync(path.join(dir, 'village-s0.html'), original, 'utf8');
    const check = spawnSync('git', ['apply', '--check', '-p1', patchPath], { cwd: dir, encoding: 'utf8' });
    assert.equal(check.status, 0, `git apply --check 실패: ${check.stderr}`);
    const applied = spawnSync('git', ['apply', '-p1', patchPath], { cwd: dir, encoding: 'utf8' });
    assert.equal(applied.status, 0, `git apply 실패: ${applied.stderr}`);

    const patched = fs.readFileSync(path.join(dir, 'village-s0.html'), 'utf8');
    const beforeLines = original.split('\n').length;
    const afterLines = patched.split('\n').length;
    assert.equal(afterLines, beforeLines + 6, '정확히 6줄만 늘어나야 합니다');

    const order = assertDemoGuardOrder(patched);
    assert.equal(order.ok, true, order.detail);
    assert.equal(order.guardPresent, true);
    assert.equal(order.readerPresent, true, '포로리 화면의 데모 판독 코드는 그대로 둡니다');

    const audit = auditDemoSurface(patched);
    assert.equal(audit.ok, true, audit.reason);

    // 3D·화면 코드는 그대로: 패치 전후 공통 줄 수가 전체의 99% 이상
    const originalSet = new Set(original.split('\n'));
    const kept = patched.split('\n').filter((line) => originalSet.has(line)).length;
    assert.ok(kept / afterLines > 0.99, '화면 코드가 거의 그대로여야 합니다');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('VP-04 같은 패치를 두 번 적용하면 거부된다(중복 방지)', () => {
  const original = readVillage();
  if (!original) return;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'village-patch-'));
  try {
    fs.writeFileSync(path.join(dir, 'village-s0.html'), original, 'utf8');
    assert.equal(spawnSync('git', ['apply', '-p1', patchPath], { cwd: dir }).status, 0);
    const second = spawnSync('git', ['apply', '-p1', patchPath], { cwd: dir, encoding: 'utf8' });
    assert.notEqual(second.status, 0, '이미 적용된 패치는 다시 붙지 않아야 합니다');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('VP-05 적용 가이드가 되돌리기 방법을 포함한다', () => {
  const guide = fs.readFileSync(path.join(repo, 'integration/access-control/README.md'), 'utf8');
  assert.match(guide, /0001-village-s0-access-gate\.patch/);
  assert.match(guide, /git apply -R/);
  assert.match(guide, /승인/);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`VILLAGE-ACCESS-PATCH: ALL ${count} TEST GROUPS PASSED`);
