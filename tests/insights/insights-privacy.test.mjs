/**
 * 무작위 인사이트 새 파일 프라이버시 검사 — 개인정보·비밀키가 섞이지 않았는지.
 * 실행: node --test tests/insights/
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');

const FILES = [
  'integration/insights/insights.mjs',
  'integration/insights/seeds.mjs',
  'integration/insights/insights-store.mjs',
  'integration/insights/drive.mjs',
  'integration/insights/analyze.mjs',
  'integration/insights/learning-store.mjs',
  'integration/insights/ocr.mjs',
  'integration/insights/ui/mount.mjs',
  'integration/insights/ui/insights.css',
  'js/village-insights.js',
  'preview/insights.html',
  'docs/insights.md'
];

const read = file => fs.readFileSync(path.join(repo, file), 'utf8');

const PATTERNS = [
  { name: '이메일 주소', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/ },
  { name: 'Firebase API 키', re: /AIza[0-9A-Za-z_-]{10,}/ },
  { name: '서비스 계정 비밀키', re: /"private_key"|BEGIN PRIVATE KEY/ },
  { name: '절대경로(/workspace)', re: /\/workspace\// },
  { name: '전화번호', re: /01[016789][-\s]?\d{3,4}[-\s]?\d{4}/ },
  { name: '주민등록번호 형태', re: /\b\d{6}[-\s]?[1-8]\d{6}\b/ },
  { name: '토큰을 URL 에 박은 문자열', re: /auth=[A-Za-z0-9._-]{20,}/ }
];

for (const file of FILES) {
  test(`${file} — 개인정보·비밀키 없음`, () => {
    assert.ok(fs.existsSync(path.join(repo, file)), `${file} 파일이 있어야 합니다`);
    const text = read(file);
    for (const pattern of PATTERNS) {
      assert.equal(pattern.re.test(text), false, `${file} 에 ${pattern.name} 형태가 있습니다`);
    }
  });
}

test('예시 데이터에는 실제 계정·연락처·금액 원문이 없다', () => {
  const seeds = read('integration/insights/seeds.mjs');
  assert.equal(/xsangraalx|gomdeng|poniq2027|mirca1004/i.test(seeds), false);
  assert.match(seeds, /seed: true/);
});

test('저장 규칙 사본 — 인사이트 보관함은 소유자만', () => {
  const rules = JSON.parse(read('docs/rtdb-rules.json')).rules;
  assert.equal(rules.insightsPrivate['$uid']['.read'], 'auth != null && auth.uid === $uid');
  assert.equal(rules.insightsPrivate['$uid']['.write'], 'auth != null && auth.uid === $uid');
  assert.equal(rules['.read'], false, '루트는 계속 전면 차단');
  assert.equal(rules['.write'], false);
});

test('화면은 바깥 문자열을 innerHTML 로 넣지 않는다', () => {
  const mount = read('integration/insights/ui/mount.mjs');
  assert.equal(/\.innerHTML\s*=/.test(mount), false, '마운트는 textContent 만 씁니다');
  const boot = read('js/village-insights.js');
  const innerHtmlUses = boot.match(/\.innerHTML\s*=/g) || [];
  assert.equal(innerHtmlUses.length, 1, '부트의 innerHTML 은 고정 아이콘 한 곳뿐이어야 합니다');
  assert.match(boot, /const DOCK_ICON = '</, '고정 문자열 상수만 innerHTML 로 씁니다');
});

test('인사이트 저장 경로는 비공개 경로만 쓴다', () => {
  const store = read('integration/insights/insights-store.mjs');
  assert.match(store, /insightsPrivate\/\$\{active\.uid\}\/items/);
  assert.equal(/village\/insights|officeData\/insights/.test(store), false, '공용 경로에 쓰지 않습니다');
});
