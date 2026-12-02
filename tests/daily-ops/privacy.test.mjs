import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const TARGET_FILES = [
  'integration/daily-ops/schema.mjs',
  'integration/daily-ops/adapters.mjs',
  'integration/daily-ops/briefing.mjs',
  'integration/daily-ops/kidsnote.mjs',
  'integration/daily-ops/watch-backup.mjs',
  'integration/daily-ops/sns.mjs',
  'integration/daily-ops/revenue.mjs',
  'integration/daily-ops/mandalart-support.mjs',
  'scripts/daily-ops/collect.py',
  'docs/daily-ops-connection.md',
  'tests/daily-ops/daily-ops.test.mjs',
];

const FORBIDDEN_PATTERNS = [
  /@gmail\.com/i,
  /@naver\.com/i,
  /docs\.google\.com\/spreadsheets\/d\/[a-zA-Z0-9_-]{20,}/,
  /010-\d{4}-\d{4}/,
];

for (const rel of TARGET_FILES) {
  const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  for (const pat of FORBIDDEN_PATTERNS) {
    assert.equal(pat.test(txt), false, `Forbidden pattern ${pat} found in ${rel}`);
  }
}

const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
assert.equal(gitignore.includes('private-data/'), true, '.gitignore must ignore private-data/');
console.log('privacy.test.mjs PASS');
