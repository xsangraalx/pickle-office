/**
 * FINAL-K01 | 프라이버시 게이트 재검증
 *  - 새 폴더(모듈·규칙안·문서·테스트)에 이메일 원문·시트 ID·키·JWT 0건
 *  - 규칙안은 자리표시자만, 비공개 값 없음
 *  - 기존 검사 범위(접근제어·기능 통합·미리보기)도 함께 통과
 */
import assert from 'node:assert/strict';

import { scanPrivacy, SCAN_PATHS } from '../../integration/access-control/scripts/check-privacy.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const REPORT = scanPrivacy({
  paths: [...SCAN_PATHS, 'integration/live-readiness', 'scripts/live-readiness', 'tests/live-readiness']
});

test('P-01 새 폴더를 포함한 전체 검사 0건', () => {
  assert.equal(REPORT.ok, true, JSON.stringify(REPORT.violations.slice(0, 5)));
  assert.ok(REPORT.scanned >= 80, `scanned ${REPORT.scanned}`);
});

test('P-02 라이브 감사 문서에 메시지 본문이 없다', async () => {
  const fs = await import('node:fs');
  const text = fs.readFileSync('integration/live-readiness/docs/AUDIT-2026-12-02.md', 'utf8');
  assert.ok(text.includes('본문은 옮기지 않고'));
  for (const marker of ['@꼬미 ', '@전체 ']) {
    assert.equal(text.includes(marker), false, '메시지 본문 인용 금지');
  }
});

test('P-03 규칙안은 자리표시자만 쓴다', async () => {
  const fs = await import('node:fs');
  const text = fs.readFileSync('integration/live-readiness/rules/live-readiness-rules.proposal.json', 'utf8');
  assert.ok(text.includes('<ALLOWED_EMAIL_1>'));
  assert.ok(text.includes('<OWNER_UID>'));
  assert.equal(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text), false);
});

test('P-04 감사 스크립트는 자격 증명 경로를 환경 변수로만 받는다', async () => {
  const fs = await import('node:fs');
  const text = fs.readFileSync('scripts/live-readiness/audit-live-messages.mjs', 'utf8');
  assert.ok(text.includes('process.env.PICKLE_RTDB_AUTH'));
  assert.equal(text.includes('/workspace/secrets'), false, '워크스페이스 비공개 경로를 저장소에 두지 않음');
  assert.equal(/private_key\s*[:=]\s*['"]/.test(text.replace(/if \(!account\.private_key/g, '')), false);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`FINAL-K01 PRIVACY: ALL ${count} TEST GROUPS PASSED`);
