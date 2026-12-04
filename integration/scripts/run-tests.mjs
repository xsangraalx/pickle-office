/**
 * MASTER-INTEGRATION 테스트 실행기 (의존성 없음)
 *
 *   node integration/scripts/run-tests.mjs          # 통합 7파일 + 접근제어 9파일
 *   node integration/scripts/run-tests.mjs --all    # + Data 16 · Office 18 · 계약 1 회귀
 *   (VILLAGE-FUNCTIONAL-UPGRADE · INVESTMENT-CENTER 테스트는 폴더가 있으면 두 모드 모두 포함)
 *
 * 각 파일은 마지막 줄에 `ALL n TEST GROUPS PASSED` 를 찍고 exit 0 이어야 합니다.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const all = process.argv.includes('--all');

const integration = fs.readdirSync(path.join(repo, 'tests/integration'))
  .filter(name => name.endsWith('.test.mjs')).sort()
  .map(name => `tests/integration/${name}`);

/* VILLAGE-ACCESS-CONTROL-FINAL — 접근제어 테스트. 패키지에 폴더가 없으면 건너뜁니다. */
const accessControlDir = path.join(repo, 'tests/access-control');
const accessControl = fs.existsSync(accessControlDir)
  ? fs.readdirSync(accessControlDir).filter(name => name.endsWith('.test.mjs')).sort().map(name => `tests/access-control/${name}`)
  : [];

/* VILLAGE-FUNCTIONAL-UPGRADE · INVESTMENT-CENTER · FINAL-K01 · FINAL-K02 — 새 모듈 테스트(폴더가 있으면 항상 포함). */
const listDir = dir => (fs.existsSync(path.join(repo, dir))
  ? fs.readdirSync(path.join(repo, dir)).filter(name => name.endsWith('.test.mjs')).sort().map(name => `${dir}/${name}`)
  : []);
const functional = [...listDir('tests/functional-upgrade'), ...listDir('tests/investment-center'), ...listDir('tests/live-readiness'), ...listDir('tests/message-security'), ...listDir('tests/real-data'), ...listDir('tests/daily-ops'), ...listDir('tests/strategy'), ...listDir('tests/p1'), ...listDir('tests/cafe')];

const extra = all
  ? [
    ...fs.readdirSync(path.join(repo, 'tests/data')).filter(name => name.endsWith('.test.mjs')).sort().map(name => `tests/data/${name}`),
    ...fs.readdirSync(path.join(repo, 'tests/contracts')).filter(name => name.endsWith('.test.mjs')).sort().map(name => `tests/contracts/${name}`),
    ...fs.readdirSync(path.join(repo, 'tests/office')).filter(name => name.endsWith('.test.mjs')).sort().map(name => `tests/office/${name}`)
  ]
  : [];

const files = [...integration, ...accessControl, ...functional, ...extra];
let failed = 0;
const rows = [];

for (const required of ['modules/office/integration.mjs', 'modules/data/village-bridge.mjs']) {
  if (!fs.existsSync(path.join(repo, required))) {
    console.error(`MISSING ${required} — 이 패키지는 Office·Data 모듈이 있는 트리 위에 적용합니다(integration/docs/INTEGRATION-GUIDE.md §0).`);
    process.exit(2);
  }
}

for (const file of files) {
  const started = Date.now();
  const result = spawnSync(process.execPath, [file], { cwd: repo, encoding: 'utf8' });
  const ok = result.status === 0;
  const lastLine = (result.stdout || '').trim().split('\n').filter(Boolean).at(-1) ?? '';
  rows.push({ file, ok, ms: Date.now() - started, lastLine });
  if (!ok) {
    failed += 1;
    console.error(`FAIL ${file}`);
    console.error((result.stderr || '').trim().split('\n').slice(-8).join('\n'));
  }
}

const width = Math.max(...rows.map(row => row.file.length));
for (const row of rows) {
  console.log(`${row.ok ? 'PASS' : 'FAIL'}  ${row.file.padEnd(width)}  ${String(row.ms).padStart(5)}ms  ${row.lastLine}`);
}

if (failed > 0) {
  console.error(`\nMASTER-INTEGRATION TESTS: ${failed} FAILED / ${rows.length}`);
  process.exit(1);
}

console.log(`\nMASTER-INTEGRATION TESTS: OK — ${rows.length} files, exit 0 (Node ${process.version})`);
