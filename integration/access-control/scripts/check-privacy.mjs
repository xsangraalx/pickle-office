#!/usr/bin/env node
/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 프라이버시 게이트
 *
 * 공개 저장소에 **비공개 정보 0건**을 확인합니다.
 *   - 이메일 원문
 *   - Google 시트/문서 ID (44자 `1…`)
 *   - 서비스 계정 키(`private_key`, `client_email`), PEM 개인키
 *   - Firebase ID 토큰(JWT 형태)
 *   - 위 세 가지 공개 식별자(Firebase 웹 설정) 외의 API 키
 *
 * 이메일 **해시**(SHA-256 앞 32자)는 비공개 정보가 아니며, 이미 `index.html` 에 공개되어 있습니다.
 *
 *   node integration/access-control/scripts/check-privacy.mjs [--json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { FIREBASE_WEB_CONFIG } from '../../../js/village-firebase-config.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');

export const SCAN_PATHS = Object.freeze([
  'integration/access-control',
  'integration/docs/VILLAGE-ACCESS-CONTROL.md',
  'js/village-access-boot.js',
  'js/village-firebase-config.mjs',
  'tests/access-control',
  // VILLAGE-FUNCTIONAL-UPGRADE / INVESTMENT-CENTER — 새 모듈과 미리보기도 같은 기준으로 검사합니다.
  'integration/functional-upgrade',
  'integration/investment-center',
  'integration/preview',
  'tests/functional-upgrade',
  'tests/investment-center'
]);

const PATTERNS = Object.freeze([
  { id: 'email', label: '이메일 원문', pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, blocking: true },
  { id: 'sheet_id', label: 'Google 시트/문서 ID', pattern: /\b1[A-Za-z0-9_-]{43}\b/g, blocking: true },
  { id: 'pem', label: 'PEM 개인키', pattern: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/g, blocking: true },
  { id: 'service_account', label: '서비스 계정 키 필드', pattern: /"(?:private_key|client_email)"\s*:/g, blocking: true },
  { id: 'jwt', label: 'JWT/ID 토큰', pattern: /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, blocking: true },
  { id: 'api_key', label: 'API 키', pattern: /AIza[0-9A-Za-z_-]{35}/g, blocking: true }
]);

/** 공개로 확인된 값(이미 index.html 에 있는 Firebase 웹 설정) — 아래 파일에서만 허용. */
const PUBLIC_ALLOWED = Object.freeze({
  'js/village-firebase-config.mjs': [FIREBASE_WEB_CONFIG.apiKey]
});

/** 문서·테스트용 예약 도메인(RFC 2606) — 실제 사람의 주소가 아니다. */
const EXAMPLE_EMAIL = /@(?:[A-Za-z0-9-]+\.)*(?:example\.(?:com|net|org|test)|test|invalid|localhost)$/i;

const isExampleEmail = (value) => EXAMPLE_EMAIL.test(value);

const TEXT_EXT = /\.(mjs|js|json|md|html|css|txt|patch|yml|yaml)$/i;

function walk(target, files = []) {
  const stat = fs.statSync(target);
  if (stat.isDirectory()) {
    for (const name of fs.readdirSync(target).sort()) walk(path.join(target, name), files);
    return files;
  }
  if (TEXT_EXT.test(target)) files.push(target);
  return files;
}

export function scanPrivacy({ root = repo, paths = SCAN_PATHS } = {}) {
  const files = [];
  for (const relative of paths) {
    const absolute = path.join(root, relative);
    if (fs.existsSync(absolute)) walk(absolute, files);
  }

  const violations = [];
  const allowed = [];
  const examples = [];
  let scanned = 0;

  for (const file of files) {
    const relative = path.relative(root, file).split(path.sep).join('/');
    const text = fs.readFileSync(file, 'utf8');
    scanned += 1;
    const lines = text.split('\n');
    for (const rule of PATTERNS) {
      rule.pattern.lastIndex = 0;
      for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index];
        rule.pattern.lastIndex = 0;
        let match;
        while ((match = rule.pattern.exec(line)) !== null) {
          const value = match[0];
          const permit = (PUBLIC_ALLOWED[relative] || []).includes(value);
          const entry = { file: relative, line: index + 1, id: rule.id, label: rule.label, value: mask(value) };
          if (rule.id === 'email' && isExampleEmail(value)) examples.push(entry);
          else if (permit) allowed.push(entry);
          else violations.push(entry);
        }
      }
    }
  }

  return Object.freeze({
    ok: violations.length === 0,
    scanned,
    violations: Object.freeze(violations),
    allowedPublic: Object.freeze(allowed),
    exampleEmails: Object.freeze(examples),
    paths: Object.freeze([...paths])
  });
}

function mask(value) {
  if (value.length <= 8) return `${value.slice(0, 2)}…`;
  return `${value.slice(0, 4)}…${value.slice(-2)} (${value.length}자)`;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const report = scanPrivacy();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`PRIVACY SCAN: ${report.scanned} files, ${report.violations.length} violations, ${report.allowedPublic.length} allowed public identifiers, ${report.exampleEmails.length} reserved example addresses`);
    for (const item of report.violations) console.log(`VIOLATION ${item.file}:${item.line} ${item.label} ${item.value}`);
    for (const item of report.allowedPublic) console.log(`OK(public) ${item.file}:${item.line} ${item.label} ${item.value}`);
    console.log(report.ok ? 'PRIVACY GATE: PASS (0 violations)' : 'PRIVACY GATE: FAIL');
  }
  process.exit(report.ok ? 0 : 1);
}
