#!/usr/bin/env node
/**
 * FINAL-K01 | 포로리 인계 패키지 빌드 (의존성 0)
 *
 *   node integration/live-readiness/scripts/build-package.mjs [--out <경로>]
 *
 * 산출물: /workspace/downloads/pickle-village-live-readiness-v1.0.0.zip
 *  - 라이브 준비 레이어(모듈·규칙안·문서·스크립트) + 그 테스트
 *  - 의존하는 기존 모듈(기능 통합 chat bridge·계약·Office/Data·접근제어 검사기)
 *  - MANIFEST.json(파일별 sha256) + APPLY.md
 *
 * 규칙을 적용하거나 배포하지 않습니다. ZIP 만 만듭니다. 프라이버시 게이트를 통과해야 생성됩니다.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { scanPrivacy, SCAN_PATHS } from '../../access-control/scripts/check-privacy.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const VERSION = '1.0.0';
const outArg = process.argv.indexOf('--out');
const outPath = outArg > -1
  ? path.resolve(process.argv[outArg + 1])
  : path.resolve(repo, '../downloads', `pickle-village-live-readiness-v${VERSION}.zip`);

const INCLUDE = [
  'integration/live-readiness',
  'scripts/live-readiness',
  'tests/live-readiness',
  'integration/functional-upgrade/directives',
  'integration/functional-upgrade/catalog',
  'integration/functional-upgrade/VERSION.mjs',
  'integration/contract',
  'integration/access-control',
  'integration/scripts/run-tests.mjs',
  'contracts/shared-contract.mjs',
  'contracts/shared-schema.json',
  'modules/office',
  'modules/data',
  'js/village-firebase-config.mjs',
  'docs/chat-room.md',
  'docs/rtdb-rules.json'
];

const REQUIRED = [
  'integration/live-readiness/contract.mjs',
  'integration/live-readiness/chat-bridge-live.mjs',
  'integration/live-readiness/rules.mjs',
  'integration/live-readiness/rules/live-readiness-rules.proposal.json',
  'integration/live-readiness/docs/RULES-CHANGE-PLAN.md',
  'tests/live-readiness/rules.test.mjs',
  'integration/functional-upgrade/directives/chat-bridge.mjs'
];

const TEXT = /\.(mjs|js|json|md|html|css|txt|patch|yml|yaml)$/i;
const SKIP = /(^|\/)(\.git|node_modules|__pycache__)(\/|$)|\.zip$/i;

function walk(target, files = []) {
  const stat = fs.statSync(target);
  if (stat.isDirectory()) {
    for (const name of fs.readdirSync(target).sort()) {
      if (SKIP.test(name)) continue;
      walk(path.join(target, name), files);
    }
    return files;
  }
  if (TEXT.test(target) && !SKIP.test(target)) files.push(target);
  return files;
}

for (const relative of REQUIRED) {
  if (!fs.existsSync(path.join(repo, relative))) {
    console.error(`MISSING ${relative}`);
    process.exit(2);
  }
}

// 프라이버시 게이트 — 패키지에 들어가는 폴더 전체
const privacy = scanPrivacy({ paths: [...new Set([...SCAN_PATHS, 'integration/live-readiness', 'tests/live-readiness', 'integration/functional-upgrade', 'integration/contract', 'modules', 'contracts'])] });
if (!privacy.ok) {
  console.error(`PRIVACY GATE FAIL — ${privacy.violations.length} violations`);
  for (const item of privacy.violations.slice(0, 10)) console.error(`  ${item.file}:${item.line} ${item.label} ${item.value}`);
  process.exit(1);
}

const seen = new Set();
const files = [];
for (const relative of INCLUDE) {
  const absolute = path.join(repo, relative);
  if (!fs.existsSync(absolute)) continue;
  for (const file of walk(absolute)) {
    const name = path.relative(repo, file).split(path.sep).join('/');
    if (seen.has(name)) continue;
    seen.add(name);
    const body = fs.readFileSync(file);
    files.push({ name, body, sha256: crypto.createHash('sha256').update(body).digest('hex') });
  }
}

const manifest = {
  name: 'pickle-village-live-readiness',
  version: VERSION,
  task: 'FINAL-K01',
  createdAt: '2026-12-02T00:00:00.000Z',
  base: { branch: 'feature/village-live-readiness', parent: '55aae5c611d3215a3a0c2438a89f0ba89ab24992' },
  frozen: ['modules/data/**', 'modules/office/**', 'village.html', 'index.html', 'integration/functional-upgrade/** (source unchanged)'],
  files: files.map(file => ({ name: file.name, bytes: file.body.length, sha256: file.sha256 }))
};
const manifestBody = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

const applyDoc = `# APPLY — FINAL-K01 라이브 준비 패키지 v${VERSION}

기준: \`feature/village-live-readiness\` (부모 \`55aae5c\`) · 2026-12-02

## 0. 이 패키지가 하는 것 / 하지 않는 것

- **하는 것**: \`/messages\` 라이브 계약 검사(\`contract.mjs\`), 집기·실행·회신 안전 규칙(\`chat-bridge-live.mjs\`),
  RTDB 규칙 \`추가\` 조각(\`rules/live-readiness-rules.proposal.json\`), 5항목 규칙 변경 계획, 승인 목록, 감사 기록, 테스트.
- **하지 않는 것**: 규칙 적용, Apps Script 배포, 시트 읽기, \`main\` 병합, 동결 모듈 수정. 전부 승인 후 별도 작업입니다.

## 1. 적용 순서

1. ZIP을 저장소 루트에 풉니다. 같은 기준 트리(\`55aae5c\`)에서는 의존 파일이 동일하므로 실제로 달라지는 것은
   새 폴더(\`integration/live-readiness\`, \`scripts/live-readiness\`, \`tests/live-readiness\`)와
   \`integration/scripts/run-tests.mjs\` 의 **한 줄**(새 테스트 폴더를 목록에 추가)뿐입니다.
2. \`node integration/scripts/run-tests.mjs --all\` → 라이브 준비 테스트 포함 exit 0 확인.
3. \`node integration/live-readiness/scripts/check-privacy.mjs\` → 0 violations.
4. \`node integration/live-readiness/scripts/check-index-auth.mjs\` → 화면 잠금·허용 목록 3개 일치 확인.
5. \`node scripts/live-readiness/verify-live-gate.mjs\` → 비로그인 401/401/200 기준선.
6. 규칙 반영은 \`docs/RULES-CHANGE-PLAN.md\` §4·§5 와 \`docs/APPROVALS.md\` 순서대로, **대표님 승인 후**에만.

## 2. 쓰는 법

\`\`\`js
import { createLiveChatBridge } from './integration/live-readiness/chat-bridge-live.mjs';
const live = createLiveChatBridge({ office, messages: () => lastReadMessages });
const result = await live.handle({ id, message, staffId: 'kkoomi', perform: async () => ({ text: '답장' }) });
// result.patches → PATCH /messages/{id}.json 순서대로, result.reply → POST /messages.json
\`\`\`

## 3. 되돌리기

- 코드: 새 폴더 두 개를 지우면 원상복구(기존 파일 무수정).
- 규칙: 콘솔 백업 JSON 붙여 넣기(1분) — \`docs/RULES-CHANGE-PLAN.md\` §4.
`;

const allFiles = [
  ...files,
  { name: 'MANIFEST.json', body: manifestBody, sha256: crypto.createHash('sha256').update(manifestBody).digest('hex') },
  { name: 'APPLY.md', body: Buffer.from(applyDoc, 'utf8'), sha256: crypto.createHash('sha256').update(applyDoc).digest('hex') }
];

/* --- ZIP (store, 의존성 없음) --- */
const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) crc = crcTable[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
const stamp = new Date(Date.UTC(2026, 11, 2, 0, 0, 0));
const dosTime = ((stamp.getUTCHours() & 0x1f) << 11) | ((stamp.getUTCMinutes() & 0x3f) << 5) | ((stamp.getUTCSeconds() / 2) & 0x1f);
const dosDate = (((stamp.getUTCFullYear() - 1980) & 0x7f) << 9) | (((stamp.getUTCMonth() + 1) & 0x0f) << 5) | (stamp.getUTCDate() & 0x1f);

const localParts = [];
const centralParts = [];
let offset = 0;
for (const file of allFiles) {
  const nameBytes = Buffer.from(file.name, 'utf8');
  const crc = crc32(file.body);
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(0x0800, 6);
  header.writeUInt16LE(0, 8);
  header.writeUInt16LE(dosTime, 10);
  header.writeUInt16LE(dosDate, 12);
  header.writeUInt32LE(crc, 14);
  header.writeUInt32LE(file.body.length, 18);
  header.writeUInt32LE(file.body.length, 22);
  header.writeUInt16LE(nameBytes.length, 26);
  header.writeUInt16LE(0, 28);
  localParts.push(header, nameBytes, file.body);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0800, 8);
  central.writeUInt16LE(0, 10);
  central.writeUInt16LE(dosTime, 12);
  central.writeUInt16LE(dosDate, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(file.body.length, 20);
  central.writeUInt32LE(file.body.length, 24);
  central.writeUInt16LE(nameBytes.length, 28);
  central.writeUInt16LE(0, 30);
  central.writeUInt16LE(0, 32);
  central.writeUInt16LE(0, 34);
  central.writeUInt16LE(0, 36);
  central.writeUInt32LE(0, 38);
  central.writeUInt32LE(offset, 42);
  centralParts.push(central, nameBytes);
  offset += header.length + nameBytes.length + file.body.length;
}

const centralBuffer = Buffer.concat(centralParts);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(0, 4);
end.writeUInt16LE(0, 6);
end.writeUInt16LE(allFiles.length, 8);
end.writeUInt16LE(allFiles.length, 10);
end.writeUInt32LE(centralBuffer.length, 12);
end.writeUInt32LE(offset, 16);
end.writeUInt16LE(0, 20);

const zip = Buffer.concat([...localParts, centralBuffer, end]);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, zip);

console.log(`PACKAGE: ${outPath}`);
console.log(`  files ${allFiles.length} (payload ${files.length} + MANIFEST + APPLY)`);
console.log(`  bytes ${zip.length}`);
console.log(`  sha256 ${crypto.createHash('sha256').update(zip).digest('hex')}`);
console.log(`  privacy ${privacy.scanned} files, ${privacy.violations.length} violations`);
