/**
 * 주식연구소 새 파일 프라이버시 검사 — 개인정보·비밀키·실데이터 형태가 섞이지 않았는지.
 * 실행: node tests/integration/stocklab-privacy.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');

const FILES = [
  'integration/investment-center/stocklab-service.mjs',
  'integration/investment-center/modes.mjs',
  'integration/investment-center/three-tabs.mjs',
  'integration/investment-center/ui/mount.mjs',
  'integration/investment-center/ui/demo.mjs',
  'js/village-stocklab.js',
  'preview/stocklab.html',
  'scripts/stocklab-live-quotes.mjs',
  'docs/stocklab-3tab.md'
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

test('데모 데이터는 합성 이름·코드만 쓴다', () => {
  const demo = read('integration/investment-center/ui/demo.mjs');
  const names = [...demo.matchAll(/name: '([^']+)'/g)].map(match => match[1]);
  assert.ok(names.length > 0);
  for (const name of names) {
    assert.match(name, /^테스트/, `데모 종목명은 '테스트'로 시작해야 합니다: ${name}`);
  }
  const tickers = [...demo.matchAll(/ticker: '(\d{6})'/g)].map(match => match[1]);
  for (const ticker of new Set(tickers)) {
    assert.ok(['123456', '654321', '111111', '222222', '333333'].includes(ticker), `데모 코드는 합성 코드만: ${ticker}`);
  }
  assert.match(demo, /합성 데모/);
});

test('규칙 사본 — 개인 장부는 소유자만, 캐시는 읽기 전용', () => {
  const rules = JSON.parse(read('docs/rtdb-rules.json')).rules;
  assert.equal(rules.investmentPrivate['$uid']['.read'], 'auth != null && auth.uid === $uid');
  assert.equal(rules.investmentPrivate['$uid']['.write'], 'auth != null && auth.uid === $uid');
  assert.equal(rules.village.stockLab['.write'], false);
  assert.equal(rules.village['.write'], false);
  assert.equal(rules['.read'], false, '루트는 계속 전면 차단');
  assert.equal(rules['.write'], false);
});

test('화면·워커는 공개 저장소에 개인 금액을 쓰지 않는다(경로 상수 확인)', () => {
  const service = read('integration/investment-center/stocklab-service.mjs');
  assert.match(service, /investmentPrivate\/\{uid\}\/ledger/);
  assert.match(service, /village\/stockLab/);
  const worker = read('scripts/stocklab-live-quotes.mjs');
  assert.equal(/console\.log\(JSON\.stringify\([^)]*price/.test(worker), false, '워커 로그에 가격을 찍지 않습니다');
  assert.match(worker, /--apply/);
  assert.match(worker, /dryRun/);
});

test('3탭 화면은 주문 버튼을 만들지 않는다', () => {
  const mount = read('integration/investment-center/ui/mount.mjs');
  assert.equal(/매수\s*주문|매도\s*주문|주문하기|주문\s*전송/.test(mount), false);
  const modes = read('integration/investment-center/modes.mjs');
  assert.match(modes, /주문 기능이 없습니다/);
  const threeTabs = read('integration/investment-center/three-tabs.mjs');
  assert.match(threeTabs, /ORDER_NOTICE/);
});
