#!/usr/bin/env node
/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 포로리 전달용 ZIP (의존성 없음 · store 방식)
 *
 *   node integration/access-control/scripts/build-package.mjs
 *   → ../downloads/pickle-village-access-control-v1.0.0.zip (+ MANIFEST.json, APPLY.md)
 *
 * 넣는 것: 접근제어 모듈·부트·패치·테스트·문서 + 재사용하는 인증 모듈(id-token·private-gate·규칙 제안) + 계약 상수
 * 넣지 않는 것: 비공개 데이터·시크릿·빌드 산출물·.git
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const VERSION = '1.0.0';
const outArg = process.argv.indexOf('--out');
const outPath = outArg > -1
  ? path.resolve(process.argv[outArg + 1])
  : path.resolve(repo, '../downloads', `pickle-village-access-control-v${VERSION}.zip`);

const INCLUDE = [
  'integration/access-control',
  'integration/auth/id-token.mjs',
  'integration/auth/private-gate.mjs',
  'integration/auth/rules.proposal.json',
  'integration/docs/VILLAGE-ACCESS-CONTROL.md',
  'contracts/shared-contract.mjs',
  'js/village-access-boot.js',
  'js/village-firebase-config.mjs',
  'tests/access-control'
];
const SKIP = [
  /(^|\/)\.git(\/|$)/,
  /(^|\/)node_modules(\/|$)/,
  /(^|\/)__pycache__(\/|$)/,
  /\.zip$/,
  /(^|\/)private-data(\/|$)/
];

function walk(target, files = []) {
  const stat = fs.statSync(target);
  if (stat.isDirectory()) {
    for (const name of fs.readdirSync(target).sort()) {
      const full = path.join(target, name);
      if (SKIP.some((pattern) => pattern.test(path.relative(repo, full)))) continue;
      walk(full, files);
    }
    return files;
  }
  files.push(target);
  return files;
}

const files = [];
for (const relative of INCLUDE) {
  const absolute = path.join(repo, relative);
  if (!fs.existsSync(absolute)) throw new Error(`MISSING ${relative}`);
  walk(absolute, files);
}

const entries = files.map((file) => {
  const relative = path.relative(repo, file).split(path.sep).join('/');
  const data = fs.readFileSync(file);
  return { name: relative, data, sha256: crypto.createHash('sha256').update(data).digest('hex') };
});

/* ---- 최소 store ZIP 작성기 ---- */
function zipStore(list) {
  const records = [];
  const central = [];
  let offset = 0;
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (12 << 5) | 1;

  for (const item of list) {
    const nameBytes = Buffer.from(item.name, 'utf8');
    const crc = zlib.crc32 ? zlib.crc32(item.data) : crc32(item.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc >>> 0, 14);
    local.writeUInt32LE(item.data.length, 18);
    local.writeUInt32LE(item.data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    records.push(local, nameBytes, item.data);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc >>> 0, 16);
    centralHeader.writeUInt32LE(item.data.length, 20);
    centralHeader.writeUInt32LE(item.data.length, 24);
    centralHeader.writeUInt16LE(nameBytes.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    central.push(centralHeader, nameBytes);

    offset += local.length + nameBytes.length + item.data.length;
  }

  const centralSize = central.reduce((sum, buffer) => sum + buffer.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(list.length, 8);
  end.writeUInt16LE(list.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...records, ...central, end]);
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let index = 0; index < buffer.length; index += 1) {
    crc ^= buffer[index];
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const manifest = {
  name: 'pickle-village-access-control',
  version: VERSION,
  task: 'VILLAGE-ACCESS-CONTROL-FINAL',
  base: 'feature/master-integration@038dd78',
  builtAt: new Date().toISOString(),
  files: entries.map((item) => ({ path: item.name, bytes: item.data.length, sha256: item.sha256 })),
  survival: {
    rules: 'not applied (approval required)',
    deployment: 'not deployed (approval required)',
    ownerScope: 'placeholder only (<OWNER_UID>, null)'
  }
};

const readme = `# AI Village 접근제어 패키지 v${VERSION}

적용: \`integration/access-control/README.md\` 를 그대로 따르세요.
1. \`integration/access-control/\`, \`js/village-access-boot.js\`, \`js/village-firebase-config.mjs\` 를 저장소에 둡니다.
2. \`git apply integration/access-control/patches/0001-village-s0-access-gate.patch\` (village-s0.html 에 6줄 추가)
3. 규칙 반영은 승인 후: \`integration/access-control/rules/village-rules.proposal.json\` + \`integration/auth/rules.proposal.json\`

검증: \`node integration/scripts/run-tests.mjs --all\` (접근제어 12파일 108그룹)
되돌리기: \`git apply -R\` + 새 파일 삭제.

이 패키지는 **규칙을 적용하지 않았고 배포하지 않았습니다.** 소유자 UID(확정 단일 계정)는 자리표시자입니다.
`;

entries.push({ name: 'MANIFEST.json', data: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8') });
entries.push({ name: 'APPLY.md', data: Buffer.from(readme, 'utf8') });

const zip = zipStore(entries);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, zip);
console.log(`PACKAGE ${path.relative(repo, outPath)} — ${entries.length} files, ${zip.length} bytes`);
console.log(`SHA256 ${crypto.createHash('sha256').update(zip).digest('hex')}`);
