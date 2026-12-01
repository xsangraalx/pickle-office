/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 프라이버시 게이트
 *
 * 공개 저장소에 비공개 정보 0건:
 *  - 이메일 원문 · Google 시트/문서 ID · 서비스 계정 키 · PEM · JWT · API 키
 *  - 실제 보유종목·금액·계좌·전화번호
 *  - 미리보기 HTML 에도 같은 기준
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { scanPrivacy, SCAN_PATHS } from '../../integration/access-control/scripts/check-privacy.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

function read(relative) {
  return fs.readFileSync(path.join(repo, relative), 'utf8');
}

test('FP-01 새 모듈·미리보기도 같은 프라이버시 기준으로 스캔한다', () => {
  for (const relative of SCAN_PATHS) {
    assert.equal(fs.existsSync(path.join(repo, relative)), true, `${relative} 없음`);
  }
  assert.equal(SCAN_PATHS.includes('integration/functional-upgrade'), true);
  assert.equal(SCAN_PATHS.includes('integration/investment-center'), true);
  assert.equal(SCAN_PATHS.includes('integration/preview'), true);
  const report = scanPrivacy();
  assert.equal(report.ok, true, JSON.stringify(report.violations, null, 2));
  assert.equal(report.violations.length, 0);
  assert.ok(report.scanned >= 40, `파일 ${report.scanned}개를 스캔했습니다`);
});

test('FP-02 시트 ID·전화번호·계좌번호 모양이 없다', () => {
  const targets = [
    'integration/functional-upgrade',
    'integration/investment-center',
    'tests/functional-upgrade',
    'tests/investment-center'
  ];
  const patterns = [
    { name: 'sheetId', pattern: /\b1[A-Za-z0-9_-]{43}\b/ },
    { name: 'phone', pattern: /\b01[016789][-\s]?\d{3,4}[-\s]?\d{4}\b/ },
    { name: 'account', pattern: /\b\d{3}-\d{2,6}-\d{4,6}\b/ }
  ];
  const walk = (relative, files = []) => {
    const absolute = path.join(repo, relative);
    if (!fs.existsSync(absolute)) return files;
    const stat = fs.statSync(absolute);
    if (stat.isDirectory()) {
      for (const name of fs.readdirSync(absolute)) walk(path.join(relative, name), files);
    } else if (/\.(mjs|js|json|css|html|md)$/.test(relative)) {
      files.push(relative);
    }
    return files;
  };
  for (const target of targets) {
    for (const file of walk(target)) {
      const text = read(file);
      for (const rule of patterns) {
        assert.equal(rule.pattern.test(text), false, `${file}: ${rule.name}`);
      }
    }
  }
});

test('FP-03 미리보기 HTML 에도 비공개 식별자가 없다', () => {
  for (const file of ['integration/preview/village-functional-preview.html', 'integration/preview/investment-center-preview.html']) {
    const html = read(file);
    assert.equal(/AIza[0-9A-Za-z_-]{20,}/.test(html), false, 'API 키 없음');
    assert.equal(/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/.test(html), false, '개인키 없음');
    assert.equal(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/.test(html), false, 'JWT 없음');
    assert.equal(/\b1[A-Za-z0-9_-]{43}\b/.test(html), false, '시트 ID 없음');
  }
});

test('FP-04 합성 예시는 값마다 합성 표시가 붙는다', () => {
  const data = read('integration/functional-upgrade/preview/preview-data.mjs');
  assert.match(data, /모든 값은 합성 예시입니다/);
  assert.match(data, /demo_fixture/);
  assert.match(data, /예시/);
  const center = read('integration/investment-center/index.mjs');
  assert.match(center, /synthetic/);
  assert.match(center, /DATA_MODE/);
});

test('FP-05 결과물 링크는 실제 ID 없이 런타임 참조만 쓴다', () => {
  const links = read('integration/functional-upgrade/tasks/result-links.mjs');
  assert.match(links, /런타임 `resolver`/);
  assert.match(links, /공유 설정을 바꾸지 않습니다/);
  assert.equal(/https:\/\/docs\.google\.com\/spreadsheets\/d\/1[A-Za-z0-9_-]{43}/.test(links), false);
});

test('FP-06 승인 계정 전용 게이트가 코드에 남아 있다', () => {
  const index = read('integration/investment-center/index.mjs');
  assert.match(index, /APPROVAL_REQUIRED/);
  assert.match(index, /canReadPersonal/);
  const model = read('integration/investment-center/interior/interior-model.mjs');
  assert.match(model, /requiresApproval: true/);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`VILLAGE-FUNCTIONAL-PRIVACY: ALL ${count} TEST GROUPS PASSED`);
