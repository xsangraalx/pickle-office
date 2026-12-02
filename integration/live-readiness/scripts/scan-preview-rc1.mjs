#!/usr/bin/env node
/**
 * FINAL-P07 | preview-rc1 공개 배포 안전 최종 스캔
 *
 *   node integration/live-readiness/scripts/scan-preview-rc1.mjs <preview-rc1 경로>
 *
 * 기존 프라이버시 검사기(scanPrivacy)를 그대로 쓰고, 공개 배포용 추가 패턴
 * (전화번호·주민번호·비공개 폴더 참조·비공개 원본 스냅샷)을 더합니다.
 * Firebase 웹 API 키는 이미 index.html 에 공개된 값과 같을 때만 허용합니다.
 */
import fs from 'node:fs';
import path from 'node:path';

import { scanPrivacy } from '../../access-control/scripts/check-privacy.mjs';
import { FIREBASE_WEB_CONFIG } from '../../../js/village-firebase-config.mjs';

const target = process.argv[2];
if (!target) {
  console.error('usage: scan-preview-rc1.mjs <preview-rc1 dir>');
  process.exit(2);
}
const root = path.dirname(path.resolve(target));
const rel = path.basename(path.resolve(target));

const report = scanPrivacy({ root, paths: [rel] });

const apiKey = FIREBASE_WEB_CONFIG.apiKey;
const isPublicApiKeyHit = (item) => {
  if (item.id !== 'api_key') return false;
  // scanPrivacy 는 값을 마스킹해 보고하므로, 원문 파일에서 실제 키를 다시 읽어 비교합니다.
  try {
    const full = path.join(root, item.file);
    const line = fs.readFileSync(full, 'utf8').split('\n')[item.line - 1] || '';
    const keys = line.match(/AIza[0-9A-Za-z_-]{35}/g) || [];
    return keys.length > 0 && keys.every((key) => key === apiKey);
  } catch {
    return false;
  }
};
const violations = report.violations.filter((item) => !isPublicApiKeyHit(item));
const allowedPublic = report.violations.length - violations.length;

const TEXT_EXT = /\.(mjs|js|json|md|html|css|txt|patch|yml|yaml)$/i;
const extraPatterns = [
  { id: 'phone_kr', label: '한국 휴대전화 번호', pattern: /01[016789][-. ]?\d{3,4}[-. ]?\d{4}/g },
  { id: 'rrn', label: '주민등록번호 형태', pattern: /\b\d{6}[-]\d{7}\b/g },
  { id: 'private_dir', label: '비공개 폴더 참조(private-data)', pattern: /private-data\/[A-Za-z0-9_.-]+/g },
  { id: 'mandalart_private', label: '만다라트 비공개 원본', pattern: /mandalart_[A-Za-z0-9_-]*private[A-Za-z0-9_-]*/gi },
  { id: 'caretaker_card', label: '카드번호 형태(16자리)', pattern: /\b(?:\d{4}[- ]){3}\d{4}\b/g }
];

function walk(dir, files = []) {
  for (const name of fs.readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walk(full, files);
    else if (TEXT_EXT.test(full)) files.push(full);
  }
  return files;
}

const files = walk(path.resolve(target));
const extra = [];
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split('\n');
  lines.forEach((line, index) => {
    for (const rule of extraPatterns) {
      rule.pattern.lastIndex = 0;
      let match;
      while ((match = rule.pattern.exec(line)) !== null) {
        extra.push({ file: path.relative(root, file), line: index + 1, label: rule.label, value: match[0] });
      }
    }
  });
}

const total = files.length;
const ok = violations.length === 0 && extra.length === 0;
console.log(`PREVIEW SCAN: ${total} files, ${violations.length} privacy violations, ${extra.length} extra-pattern hits, ${allowedPublic} allowed public identifier(s)`);
for (const v of violations) console.log(`VIOLATION ${v.file}:${v.line} ${v.label} ${v.value}`);
for (const v of extra) console.log(`HIT ${v.file}:${v.line} ${v.label} ${v.value}`);
console.log(ok ? 'PREVIEW SAFETY GATE: PASS (0 violations)' : 'PREVIEW SAFETY GATE: FAIL');
process.exit(ok ? 0 : 1);
