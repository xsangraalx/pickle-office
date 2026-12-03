/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 공개 저장소 프라이버시 게이트
 *
 * 이 과업이 추가한 파일 전체를 스캔해 **비공개 정보 0건**을 고정합니다.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { scanPrivacy, SCAN_PATHS } from '../../integration/access-control/scripts/check-privacy.mjs';
import { ALLOWED_EMAIL_SHA256_PREFIX, FIREBASE_PUBLIC_CONFIG } from '../../integration/access-control/config.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('PV-01 스캔 대상 파일이 모두 존재하고 위반 0건', () => {
  for (const relative of SCAN_PATHS) {
    assert.equal(fs.existsSync(path.join(repo, relative)), true, `${relative} 없음`);
  }
  const report = scanPrivacy();
  assert.equal(report.ok, true, JSON.stringify(report.violations, null, 2));
  assert.equal(report.violations.length, 0);
  assert.ok(report.scanned >= 20, `파일 ${report.scanned}개를 스캔했습니다`);
});

test('PV-02 예제 이메일은 모두 예약 도메인이다(실제 주소 아님)', () => {
  const report = scanPrivacy();
  for (const item of report.exampleEmails) {
    assert.match(item.file, /^tests\/access-control\//, '예제 주소는 테스트에만 있습니다');
  }
});

test('PV-03 공개 식별자(apiKey)는 공개된 설정 파일에만 있다', () => {
  const report = scanPrivacy();
  for (const item of report.allowedPublic) {
    assert.equal(
      item.file,
      'js/village-firebase-config.mjs',
      `허용되지 않은 위치의 apiKey: ${item.file}`
    );
  }
  assert.match(FIREBASE_PUBLIC_CONFIG.apiKey, /^AIza[0-9A-Za-z_-]{35}$/);
});

test('PV-04 허용 목록은 앞 32자 해시이고 전체 해시 원문이 없다', () => {
  for (const value of ALLOWED_EMAIL_SHA256_PREFIX) assert.equal(value.length, 32);
  const files = [
    'integration/access-control/config.mjs',
    'integration/access-control/policy.mjs',
    'js/village-access-boot.js'
  ];
  for (const relative of files) {
    const text = fs.readFileSync(path.join(repo, relative), 'utf8');
    assert.equal(/\b[0-9a-f]{40,}\b/i.test(text), false, `${relative} 에 40자 이상 hex(전체 해시·키)가 있습니다`);
  }
});

test('PV-05 모듈·부트에 이메일·토큰·시트 ID 문자열이 없다', () => {
  const files = [
    'integration/access-control/access-control.mjs',
    'integration/access-control/session.mjs',
    'integration/access-control/policy.mjs',
    'integration/access-control/clear-private.mjs',
    'integration/access-control/dom-gate.mjs',
    'integration/access-control/demo-guard.mjs',
    'integration/access-control/village-adapter.mjs',
    'js/village-access-boot.js'
  ];
  for (const relative of files) {
    const text = fs.readFileSync(path.join(repo, relative), 'utf8');
    assert.equal(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text), false, `${relative}: 이메일 형태 문자열`);
    assert.equal(/eyJ[A-Za-z0-9_-]{8,}\./.test(text), false, `${relative}: 토큰 형태 문자열`);
    assert.equal(/\b1[A-Za-z0-9_-]{43}\b/.test(text), false, `${relative}: 시트 ID 형태 문자열`);
  }
});

test('PV-06 소유자 UID 는 자리표시자로만 존재한다(이메일 해시 판정 없음)', () => {
  const files = [
    'integration/access-control/config.mjs',
    'integration/access-control/rules/village-rules.proposal.json'
  ];
  const owner = [];
  for (const relative of files) {
    const text = fs.readFileSync(path.join(repo, relative), 'utf8')
      .split(FIREBASE_PUBLIC_CONFIG.apiKey).join('')
      .replace(/[0-9a-f]{32}/g, '');
    assert.equal(/[0-9A-Za-z]{28}/.test(text), false, `${relative}: UID 형태 문자열`);
    if (/<OWNER_UID>|<OWNER_EMAIL_HASH>/.test(text)) owner.push(relative);
  }
  // config 는 null 기본값(UID 단일), 규칙은 자리표시자
  const configText = fs.readFileSync(path.join(repo, 'integration/access-control/config.mjs'), 'utf8');
  assert.equal(configText.includes('<OWNER_UID>'), true);
  assert.equal(configText.includes('emailHashPrefix'), false);
  assert.ok(owner.length >= 1);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`VILLAGE-ACCESS-PRIVACY: ALL ${count} TEST GROUPS PASSED`);
