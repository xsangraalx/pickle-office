#!/usr/bin/env node
/**
 * FINAL-K02 | 프라이버시 게이트 (기존 검사기 재사용 + 새 폴더 추가)
 *
 *   node integration/message-security/scripts/check-privacy.mjs [--json]
 *
 * `integration/access-control/scripts/check-privacy.mjs` 의 `scanPrivacy` 를 그대로 씁니다.
 * 기존 검사기·기존 K01 게이트는 수정하지 않고, 이 작업이 새로 만든 폴더만 범위에 더합니다.
 */
import {
  scanPrivacy,
  SCAN_PATHS
} from '../../access-control/scripts/check-privacy.mjs';

const EXTRA_PATHS = [
  'integration/message-security',
  'tests/message-security',
  'docs/message-security-final.md',
  'docs/data-connection-readiness.md',
  'docs/FINAL-K02-공동검증-보고서.md',
  'docs/rtdb-rules-village-final.json'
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
