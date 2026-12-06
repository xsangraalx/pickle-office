/**
 * 테스트 실행기 (의존성 없음)
 *
 *   node integration/scripts/run-tests.mjs          # 통합 · 투자센터 · 화면 모듈
 *   node integration/scripts/run-tests.mjs --all    # 위 + 카페 · 커스텀 NPC · 알림센터
 *   node integration/scripts/run-tests.mjs --only investment-center
 *
 * 이 저장소(main)는 Office·Data 모듈 전체가 아니라 **화면·모듈 단위 트리**이므로,
 * 없는 폴더는 건너뜁니다(예전 실행기는 modules/office 가 없으면 exit 2 로 멈췄습니다).
 * 각 테스트 파일은 exit 0 이어야 하고, 마지막 줄에 결과 문구를 찍습니다.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const all = process.argv.includes('--all');
const only = (() => {
  const index = process.argv.indexOf('--only');
  return index >= 0 ? process.argv[index + 1] : null;
})();

const listDir = dir => (fs.existsSync(path.join(repo, dir))
  ? fs.readdirSync(path.join(repo, dir)).filter(name => name.endsWith('.test.mjs')).sort().map(name => `${dir}/${name}`)
  : []);

const groups = [
  ['tests/integration', true],
  ['tests/investment-center', true],
  ['tests/cafe', all],
  ['tests/custom-npc', all],
  ['tests/notifications', all]
];

const files = [];
const skipped = [];
for (const [dir, included] of groups) {
  if (only && !dir.includes(only)) continue;
  const found = listDir(dir);
  if (found.length === 0) { skipped.push(dir); continue; }
  if (included || only) files.push(...found);
  else skipped.push(dir);
}

if (files.length === 0) {
  console.error('실행할 테스트가 없습니다.');
  process.exit(2);
}

let failed = 0;
const rows = [];
for (const file of files) {
  const started = Date.now();
  const result = spawnSync(process.execPath, [file], { cwd: repo, encoding: 'utf8' });
  const ok = result.status === 0;
  const lastLine = (result.stdout || '').trim().split('\n').filter(Boolean).at(-1) ?? '';
  rows.push({ file, ok, ms: Date.now() - started, lastLine });
  if (!ok) {
    failed += 1;
    console.error(`FAIL ${file}`);
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim().split('\n');
    for (const line of output.slice(-25)) console.error(`     ${line}`);
  }
}

const width = Math.max(...rows.map(row => row.file.length));
for (const row of rows) {
  console.log(`${row.ok ? 'ok  ' : 'FAIL'} ${row.file.padEnd(width)} ${String(row.ms).padStart(5)}ms  ${row.lastLine}`);
}

if (skipped.length > 0) console.log(`SKIP ${skipped.join(' · ')}${all ? '' : ' (--all 로 포함)'}`);
console.log(`\n${failed === 0 ? 'ALL' : 'FAILED'} ${rows.length - failed}/${rows.length} TEST FILES ${failed === 0 ? 'PASSED' : `— ${failed} failed`}`);
process.exit(failed === 0 ? 0 : 1);
