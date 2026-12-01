/**
 * 포로리 적용 패키지 빌드 — 의존성 없는 ZIP 작성기(store, 압축 없음).
 *
 *   node integration/scripts/build-package.mjs                 # 기본 출력: downloads/
 *   node integration/scripts/build-package.mjs --out /path/x.zip
 *
 * 내용: 계약 · 통합 모듈 · 테스트 · 문서 · 패치 + MANIFEST.json(파일별 sha256) + APPLY.md
 * 비공개 데이터·시크릿·빌드 산출물은 넣지 않습니다(zip·.git·private-data 제외).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const VERSION = '1.0.0';
const outArg = process.argv.indexOf('--out');
const outPath = outArg > -1 ? path.resolve(process.argv[outArg + 1]) : path.resolve(repo, '../downloads', `pickle-integration-package-v${VERSION}.zip`);

const INCLUDE = [
  'contracts/shared-contract.mjs',
  'contracts/shared-schema.json',
  'contracts/README.md',
  'integration'
];
const SKIP = [
  /(^|\/)\.git(\/|$)/,
  /(^|\/)private-data(\/|$)/,
  /\.zip$/,
  /(^|\/)node_modules(\/|$)/,
  /(^|\/)__pycache__(\/|$)/
];

function walk(relPath, out = []) {
  const full = path.resolve(repo, relPath);
  const stat = fs.statSync(full);
  if (stat.isDirectory()) {
    for (const entry of fs.readdirSync(full, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const child = path.posix.join(relPath, entry.name);
      if (SKIP.some(pattern => pattern.test(child))) continue;
      walk(child, out);
    }
  } else {
    out.push(relPath);
  }
  return out;
}

const entries = [...new Set(INCLUDE.flatMap(item => walk(item)))].sort();

const table = (() => {
  const values = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    values[n] = c >>> 0;
  }
  return values;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) crc = table[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function dosTime(date) {
  const time = ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | ((date.getSeconds() / 2) & 0x1f);
  const day = (((date.getFullYear() - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0x0f) << 5) | (date.getDate() & 0x1f);
  return { time, day };
}

const stamp = new Date(Date.UTC(2026, 11, 1, 12, 0, 0));
const { time: dosT, day: dosD } = dosTime(stamp);

const files = entries.map(relPath => {
  const body = fs.readFileSync(path.resolve(repo, relPath));
  return {
    name: relPath,
    body,
    sha256: crypto.createHash('sha256').update(body).digest('hex'),
    crc: crc32(body)
  };
});

const manifest = {
  package: 'pickle-integration-package',
  version: VERSION,
  contractVersion: '1.0.0',
  contractRevision: 'FINAL',
  builtAt: new Date().toISOString(),
  base: {
    office: '8dc3ce1 (feature/village-office-system)',
    data: '12608d3 (feature/village-data-integration)',
    branch: 'feature/master-integration'
  },
  fileCount: files.length,
  files: files.map(file => ({ path: file.name, bytes: file.body.length, sha256: file.sha256 }))
};
const manifestBody = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

const applyDoc = `# Pickle 통합 패키지 v${VERSION} — 적용 안내

1) 저장소 루트에 그대로 풀면 기존 파일은 \`contracts/\` 2개만 덮어씁니다.
2) \`node integration/scripts/run-tests.mjs\` → 6파일 전부 exit 0.
3) Office 패치(소유자 확인 후): \`node integration/scripts/verify-patch.mjs\` → \`git apply integration/patches/0001-office-mapping-flag.patch\`
4) 자세한 절차: \`integration/docs/INTEGRATION-GUIDE.md\`
5) 계약·인증·데이터·실행·보안 문서: \`integration/docs/\`
6) MANIFEST.json 의 sha256 으로 파일 무결성을 확인할 수 있습니다.

적용 금지: \`main\` 병합·운영 배포·Data 모듈(\`modules/data/**\`) 수정·비공개 데이터 커밋.
`;
const applyBody = Buffer.from(applyDoc, 'utf8');

const allFiles = [
  ...files,
  { name: 'MANIFEST.json', body: manifestBody, sha256: crypto.createHash('sha256').update(manifestBody).digest('hex'), crc: crc32(manifestBody) },
  { name: 'APPLY.md', body: applyBody, sha256: crypto.createHash('sha256').update(applyBody).digest('hex'), crc: crc32(applyBody) }
];

const localParts = [];
const centralParts = [];
let offset = 0;

for (const file of allFiles) {
  const nameBytes = Buffer.from(file.name, 'utf8');
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(0, 6);
  header.writeUInt16LE(0, 8);          // store
  header.writeUInt16LE(dosT, 10);
  header.writeUInt16LE(dosD, 12);
  header.writeUInt32LE(file.crc, 14);
  header.writeUInt32LE(file.body.length, 18);
  header.writeUInt32LE(file.body.length, 22);
  header.writeUInt16LE(nameBytes.length, 26);
  header.writeUInt16LE(0, 28);
  localParts.push(header, nameBytes, file.body);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0, 8);
  central.writeUInt16LE(0, 10);
  central.writeUInt16LE(dosT, 12);
  central.writeUInt16LE(dosD, 14);
  central.writeUInt32LE(file.crc, 16);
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
