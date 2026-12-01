/**
 * 포로리 적용 패키지 빌드 — 의존성 없는 ZIP 작성기(store, 압축 없음).
 *
 *   node integration/scripts/build-package.mjs                 # 전체(비공개 인증 포함) 기본 출력: downloads/
 *   node integration/scripts/build-package.mjs --profile public # 공개·합성 데모용(인증 폴더 제외)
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
const profileArg = process.argv.indexOf('--profile');
const profile = profileArg > -1 && process.argv[profileArg + 1] === 'public' ? 'public' : 'full';
const outDefault = profile === 'public'
  ? path.resolve(repo, '../downloads', `pickle-integration-public-v${VERSION}.zip`)
  : path.resolve(repo, '../downloads', `pickle-integration-package-v${VERSION}.zip`);
const outPath = outArg > -1 ? path.resolve(process.argv[outArg + 1]) : outDefault;

const INCLUDE = [
  '.gitignore',
  'contracts/shared-contract.mjs',
  'contracts/shared-schema.json',
  'contracts/README.md',
  'integration',
  'modules/data',
  'modules/office',
  'tests',
  'village.html',
  'index.html',
  'docs/office-integration.md',
  'docs/rtdb-rules.json',
  'docs/data-integration'
];
const REQUIRED = [
  'village.html',
  'index.html',
  'modules/data/village-bridge.mjs',
  'modules/office/integration.mjs',
  'tests/integration/conformance.test.mjs',
  'tests/data/office-gap.test.mjs',
  'tests/fixtures/office-ref-rc/contracts/shared-contract.mjs'
];
const SKIP = [
  /(^|\/)\.git(\/|$)/,
  /(^|\/)private-data(\/|$)/,
  /\.zip$/,
  /(^|\/)node_modules(\/|$)/,
  /(^|\/)__pycache__(\/|$)/,
  // public 프로필: 인증 구현·인증 전용 테스트를 빼고 공개 구조·합성 데모 통합만 나릅니다.
  ...(profile === 'public'
    ? [
      /^integration\/auth(\/|$)/,
      /^tests\/integration\/auth\.test\.mjs$/,
      /^tests\/integration\/appsscript\.test\.mjs$/,
      /^tests\/integration\/security\.test\.mjs$/
    ]
    : [])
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

for (const required of REQUIRED) {
  if (!entries.includes(required)) {
    console.error(`MISSING ${required} — 패키지에 실행에 필요한 파일이 빠졌습니다.`);
    process.exit(1);
  }
}

// 배포 전 가드: 패키지에 비공개 값이 섮이지 않았는지 다시 검사합니다.
// 예외는 “공개라고 문서화된 값”뿐입니다: Google 공개 서비스 계정 주소, 문서용 예약 도메인,
// git blob SHA(16진수 40자), index.html 의 Firebase 웹 API 키(공개 식별자, docs/PRIVATE-AUTH-SPEC.md §1).
const FORBIDDEN = [
  { name: 'email', pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, allow: match => /@(system\.gserviceaccount\.com|example\.test)$/i.test(match) },
  { name: 'sheetId', pattern: /\b1[A-Za-z0-9_-]{30,}\b/g, allow: match => /^[0-9a-f]{40}$/.test(match) },
  { name: 'apiKey', pattern: /AIza[0-9A-Za-z_-]{20,}/g, allow: (_match, entry) => entry === 'index.html' },
  { name: 'privateKey', pattern: /BEGIN (RSA )?PRIVATE KEY/g, allow: () => false },
  { name: 'phone', pattern: /\b01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}\b/g, allow: () => false }
];
const violations = [];
for (const entry of entries) {
  if (!/\.(mjs|js|gs|json|md|txt|yml|yaml|patch|html)$/.test(entry)) continue;
  const body = fs.readFileSync(path.resolve(repo, entry), 'utf8');
  for (const rule of FORBIDDEN) {
    const found = [...body.matchAll(rule.pattern)]
      .map(match => match[0])
      .filter(match => !rule.allow(match, entry));
    if (found.length) violations.push(`${entry}: ${rule.name}`);
  }
}
if (violations.length) {
  console.error('PRIVACY GATE FAILED:\n' + violations.slice(0, 10).join('\n'));
  process.exit(1);
}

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
  profile,
  version: VERSION,
  contractVersion: '1.0.0',
  contractRevision: 'FINAL',
  builtAt: '2026-12-01T12:00:00.000Z',   // 고정값(재빌드해도 같은 ZIP → sha256 비교 가능)
  base: {
    office: '8dc3ce1 (feature/village-office-system)',
    data: '12608d3 (feature/village-data-integration)',
    branch: 'feature/master-integration',
    commit: 'bfab72b + MASTER-INTEGRATION-SECURITY-FINAL'
  },
  fileCount: files.length,
  files: files.map(file => ({ path: file.name, bytes: file.body.length, sha256: file.sha256 }))
};
const manifestBody = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

const applyDoc = profile === 'public'
  ? `# Pickle 공개 통합 패키지 v${VERSION} — 적용 안내

1) 저장소 루트에 풀면 공개 구조·합성 데모 통합을 바로 진행할 수 있습니다(인증 폴더 제외).
2) \`node integration/scripts/run-tests.mjs\` → 통합 테스트 4파일 exit 0(계약·적용성·실행·GAP4).
3) 화면 연결: \`integration/docs/INTEGRATION-GUIDE.md\` 2-4절.
4) 비공개 인증·시트 연결은 전체 패키지(\`pickle-integration-package-v${VERSION}.zip\`)와 사용자 승인 후.
5) MANIFEST.json 의 sha256 으로 무결성을 확인합니다.

비공개 값·인증정보는 포함하지 않습니다. main 병합·운영 배포 금지.
`
  : `# Pickle 통합 패키지 v${VERSION} — 적용 안내

1) 저장소 루트에 그대로 풀면 이 브랜치와 같은 트리가 됩니다(계약·통합 모듈·Office/Data 모듈·테스트 포함).
2) \`node integration/scripts/run-tests.mjs --all\` → 41파일 전부 exit 0.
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

console.log(`PACKAGE: ${outPath} (profile ${profile})`);
console.log(`  files ${allFiles.length} (payload ${files.length} + MANIFEST + APPLY)`);
console.log(`  bytes ${zip.length}`);
console.log(`  sha256 ${crypto.createHash('sha256').update(zip).digest('hex')}`);
