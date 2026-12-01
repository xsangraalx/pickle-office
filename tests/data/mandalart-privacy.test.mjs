import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * DATA-06 privacy guard.
 * The approved Mandalart dataset is private (personal, health, family and
 * business figures). This repository is public, so no dataset may ever be
 * committed here — not as a JSON file, a fixture, a log or an HTML snapshot.
 */

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..'
);
const SKIP_DIRS = new Set(['.git', 'node_modules', 'private-data']);
const TEXT_EXTENSIONS = new Set([
  '.mjs', '.js', '.json', '.md', '.html', '.css', '.yml', '.yaml', '.txt'
]);

function walk(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.git')) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) {
        walk(full, files);
      }
      continue;
    }
    files.push(full);
  }
  return files;
}

const files = walk(ROOT);
let count = 0;
function test(name, fn) {
  fn();
  count++;
  console.log('PASS', name);
}

test('no dataset file inside the repository', () => {
  const offenders = files.filter(file =>
    /mandalart.*private.*\.json$/i.test(path.basename(file))
  );
  assert.deepEqual(offenders, []);
});

test('no tracked text file carries a dataset payload', () => {
  const offenders = [];
  for (const file of files) {
    const extension = path.extname(file).toLowerCase();
    if (!TEXT_EXTENSIONS.has(extension)) {
      continue;
    }
    const stat = fs.statSync(file);
    if (stat.size > 4 * 1024 * 1024) {
      continue;
    }
    const text = fs.readFileSync(file, 'utf8');
    // This guard file documents the signature it looks for, so skip itself.
    if (file === fileURLToPath(import.meta.url)) {
      continue;
    }
    // A real dataset serializes these keys with quotes. The test module builds
    // its synthetic dataset as live objects, so it does not match.
    if (text.includes('"old_audit":') || text.includes('"new_audit":')) {
      offenders.push(path.relative(ROOT, file));
    }
  }
  assert.deepEqual(offenders, []);
});

test('no json file in the repository is shaped like a dataset', () => {
  const offenders = [];
  for (const file of files) {
    if (path.extname(file).toLowerCase() !== '.json') {
      continue;
    }
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
      continue;
    }
    if (
      parsed &&
      Array.isArray(parsed.areas) &&
      Array.isArray(parsed.goals) &&
      (parsed.old_audit || parsed.new_audit)
    ) {
      offenders.push(path.relative(ROOT, file));
    }
  }
  assert.deepEqual(offenders, []);
});

test('private data path is ignored by git', () => {
  const ignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
  assert.ok(ignore.includes('private-data/'));
  assert.ok(ignore.includes('mandalart_*private*.json'));
});

console.log(`DATA-06-PRIVACY: ALL ${count} CHECKS PASSED`);
