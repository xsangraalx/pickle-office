import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

/**
 * FINAL-G02 프라이버시 검사
 * 이 회차에서 추가한 파일(코드·테스트·문서)에 실제 시트 ID·문서 URL·이메일·금액이
 * 들어가지 않았는지 확인합니다. 픽스처의 `SYNTH` 값은 합성임이 이름에 드러납니다.
 */

let n = 0;
const test = async (name, fn) => { await fn(); n += 1; console.log('PASS', name); };

const ROOTS = [
  'integration/real-data',
  'scripts/real-data',
  'tests/real-data',
  'docs/real-data-connection.md'
];

function walk(target) {
  const absolute = path.resolve(target);
  if (!fs.existsSync(absolute)) return [];
  const stat = fs.statSync(absolute);
  if (stat.isFile()) return [absolute];
  return fs.readdirSync(absolute).flatMap(name => walk(path.join(absolute, name)));
}

const files = ROOTS.flatMap(walk).filter(file => /\.(mjs|js|json|md)$/.test(file));

const RULES = Object.freeze([
  { id: 'SPREADSHEET_URL', pattern: /docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]{10,}/ },
  { id: 'DRIVE_URL', pattern: /drive\.google\.com\/(file|drive)\/folders?\/[A-Za-z0-9_-]{10,}/ },
  { id: 'GOOGLE_DOC_ID', pattern: /\b1[A-Za-z0-9_-]{42,43}\b/ },
  { id: 'EMAIL', pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/ }
]);

await test('scanned files exist', () => assert.ok(files.length >= 8, `files=${files.length}`));

await test('no sheet ids, doc urls or emails', () => {
  const findings = [];
  for (const file of files) {
    const body = fs.readFileSync(file, 'utf8');
    // 예시·주석의 자리표시자는 허용합니다.
    const cleaned = body.replace(/<[A-Z0-9_/]+>/g, '<PLACEHOLDER>');
    for (const rule of RULES) {
      // 합성 픽스처는 모듈 계약을 만족시키려고 합성 URL 을 씁니다. ID·이메일 규칙만 적용합니다.
      if (file.endsWith('fixtures.mjs') && (rule.id === 'SPREADSHEET_URL' || rule.id === 'DRIVE_URL')) continue;
      if (rule.pattern.test(cleaned)) findings.push({ file: path.relative(process.cwd(), file), rule: rule.id });
    }
  }
  assert.deepEqual(findings, []);
});

await test('no money-like amounts in added files', () => {
  const findings = [];
  for (const file of files) {
    if (file.endsWith('fixtures.mjs')) continue; // 합성 금액만 있는 픽스처
    const body = fs.readFileSync(file, 'utf8');
    if (/\d{1,3}(,\d{3}){2,}\s*원?/.test(body)) findings.push(path.relative(process.cwd(), file));
  }
  assert.deepEqual(findings, []);
});

await test('private-data is git-ignored', () => {
  const result = spawnSync('git', ['check-ignore', '-q', 'private-data/real-data/latest.json'], { encoding: 'utf8' });
  assert.equal(result.status, 0, 'private-data/real-data 는 .gitignore 대상이어야 합니다');
});

await test('example config has placeholders only', () => {
  const example = JSON.parse(fs.readFileSync('integration/real-data/sources.example.json', 'utf8'));
  for (const value of Object.values(example.sheets)) assert.match(value, /^<[A-Z0-9_]+>$/);
});

await test('collector requires an explicit provider', async () => {
  const { collectRealData } = await import('../../integration/real-data/collect.mjs');
  await assert.rejects(() => collectRealData({ provider: null }), /READ_ONLY_PROVIDER_REQUIRED/);
});

await test('collector never writes without private-data path', async () => {
  const { writeArtifacts } = await import('../../integration/real-data/collect.mjs');
  assert.throws(() => writeArtifacts({ generatedAt: 'x', targets: [] }, { outDir: 'docs' }), /OUTPUT_OUTSIDE_PRIVATE_DATA/);
});

console.log(`REAL-DATA-PRIVACY: ALL ${n} TEST GROUPS PASSED`);
