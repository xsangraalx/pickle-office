#!/usr/bin/env node
/**
 * FINAL-K01 | 프라이버시 게이트 (기존 검사기 재사용 + 새 폴더 추가)
 *
 *   node integration/live-readiness/scripts/check-privacy.mjs [--json]
 *
 * `integration/access-control/scripts/check-privacy.mjs` 의 `scanPrivacy` 를 그대로 쓰고,
 * 이 작업에서 새로 만든 폴더(라이브 준비 모듈·테스트·문서)만 검사 범위에 더합니다.
 * 기존 검사기를 수정하지 않습니다(동결 유지).
 */
import {
  scanPrivacy,
  SCAN_PATHS
} from '../../access-control/scripts/check-privacy.mjs';

const EXTRA_PATHS = [
  'integration/live-readiness',
  'scripts/live-readiness',
  'tests/live-readiness'
];

const report = scanPrivacy({ paths: [...SCAN_PATHS, ...EXTRA_PATHS] });

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ ...report, paths: [...report.paths] }, null, 2));
} else {
  console.log(`PRIVACY SCAN: ${report.scanned} files, ${report.violations.length} violations, ${report.allowedPublic.length} allowed public identifiers, ${report.exampleEmails.length} reserved example addresses`);
  for (const item of report.violations) console.log(`VIOLATION ${item.file}:${item.line} ${item.label} ${item.value}`);
  console.log(report.ok ? 'PRIVACY GATE: PASS (0 violations)' : 'PRIVACY GATE: FAIL');
}
process.exit(report.ok ? 0 : 1);
