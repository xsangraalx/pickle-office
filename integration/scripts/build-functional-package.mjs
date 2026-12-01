/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 포로리 통합 패키지 빌드
 *
 *   node integration/scripts/build-functional-package.mjs [--out <경로>]
 *
 * 산출물: /workspace/downloads/pickle-village-functional-upgrade-v1.0.0.zip
 *   - 새 모듈(integration/functional-upgrade, integration/investment-center, integration/preview)
 *   - 의존 모듈(contracts, modules, tests, js/village-firebase-config.mjs)
 *   - MANIFEST.json(파일별 sha256) + APPLY.md + INTERFACE.md
 *   - 배포 전 프라이버시 게이트(이메일·시트 ID·키·전화번호) 통과해야만 생성
 *
 * 비공개 데이터·시크릿·zip·.git 은 넣지 않습니다. main 병합·운영 배포 없음.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const VERSION = '1.0.0';
const outArg = process.argv.indexOf('--out');
const outPath = outArg > -1
  ? path.resolve(process.argv[outArg + 1])
  : path.resolve(repo, '../downloads', `pickle-village-functional-upgrade-v${VERSION}.zip`);

const INCLUDE = [
  'contracts/shared-contract.mjs',
  'contracts/shared-schema.json',
  'contracts/README.md',
  'integration/contract',
  'integration/functional-upgrade',
  'integration/investment-center',
  'integration/preview',
  'integration/access-control',
  'integration/scripts/run-tests.mjs',
  'integration/scripts/build-functional-package.mjs',
  'integration/docs',
  'modules/office',
  'modules/data',
  'js/village-firebase-config.mjs',
  'tests/functional-upgrade',
  'tests/investment-center',
  'tests/access-control',
  'docs/chat-room.md',
  'docs/village-functional-upgrade.md',
  'docs/investment-center.md'
];

const REQUIRED = [
  'integration/functional-upgrade/index.mjs',
  'integration/functional-upgrade/panel/panel-mount.mjs',
  'integration/functional-upgrade/directives/chat-bridge.mjs',
  'integration/investment-center/index.mjs',
  'integration/investment-center/interior/interior-model.mjs',
  'integration/preview/village-functional-preview.html',
  'integration/preview/investment-center-preview.html',
  'tests/functional-upgrade/panel.test.mjs',
  'tests/investment-center/schema.test.mjs'
];

const SKIP = [
  /(^|\/)\.git(\/|$)/,
  /(^|\/)private-data(\/|$)/,
  /\.zip$/,
  /(^|\/)node_modules(\/|$)/,
  /(^|\/)__pycache__(\/|$)/,
  /(^|\/)secrets(\/|$)/
];

function walk(relPath, out = []) {
  const full = path.resolve(repo, relPath);
  if (!fs.existsSync(full)) return out;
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

/* 프라이버시 게이트 — 공개 저장소에 둘 수 없는 값이 패키지에 없어야 합니다. */
const FORBIDDEN = [
  { name: 'email', pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, allow: match => /@(?:[A-Za-z0-9-]+\.)*(?:example\.(?:com|net|org|test)|test|invalid|localhost)$/i.test(match) || /@(system\.gserviceaccount\.com)$/i.test(match) },
  { name: 'sheetId', pattern: /\b1[A-Za-z0-9_-]{43}\b/g, allow: match => /^[0-9a-f]{40}$/.test(match) },
  { name: 'apiKey', pattern: /AIza[0-9A-Za-z_-]{20,}/g, allow: (match, entry) => entry.startsWith('js/village-firebase-config.mjs') },
  { name: 'privateKey', pattern: /BEGIN (RSA )?PRIVATE KEY/g, allow: () => false },
  { name: 'phone', pattern: /\b01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}\b/g, allow: () => false },
  { name: 'jwt', pattern: /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, allow: () => false }
];
const violations = [];
for (const entry of entries) {
  if (!/\.(mjs|js|json|md|txt|css|html|patch)$/.test(entry)) continue;
  const body = fs.readFileSync(path.resolve(repo, entry), 'utf8');
  for (const rule of FORBIDDEN) {
    for (const match of body.matchAll(rule.pattern)) {
      if (!rule.allow(match[0], entry)) violations.push(`${entry}: ${rule.name}`);
    }
  }
}
if (violations.length) {
  console.error('PRIVACY GATE FAILED:\n' + [...new Set(violations)].slice(0, 15).join('\n'));
  process.exit(1);
}

/* ZIP (store, 의존성 없음) */
const crcTable = (() => {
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
  for (let i = 0; i < buffer.length; i += 1) crc = crcTable[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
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
  return { name: relPath, body, sha256: crypto.createHash('sha256').update(body).digest('hex'), crc: crc32(body) };
});

const manifest = {
  package: 'pickle-village-functional-upgrade',
  version: VERSION,
  task: 'VILLAGE-FUNCTIONAL-UPGRADE & INVESTMENT-CENTER',
  builtAt: '2026-12-01T12:00:00.000Z',
  contractVersion: '1.0.0',
  contractRevision: 'FINAL',
  base: {
    branch: 'feature/village-functional-upgrade',
    parent: 'feature/village-access-control@b591326',
    main: '6e9bf5e (변경 없음)'
  },
  runtime: 'Node v20.18.1 · 브라우저 의존성 0',
  entryPoints: {
    functional: 'integration/functional-upgrade/index.mjs',
    investment: 'integration/investment-center/index.mjs',
    chat: 'integration/functional-upgrade/directives/chat-bridge.mjs',
    previews: [
      'integration/preview/village-functional-preview.html',
      'integration/preview/investment-center-preview.html'
    ]
  },
  fileCount: files.length,
  files: files.map(file => ({ path: file.name, bytes: file.body.length, sha256: file.sha256 }))
};
const manifestBody = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

const applyDoc = `# AI Village 기능 업그레이드 + 주식연구소 v${VERSION} — 포로리 적용 안내

1) 저장소 루트에 그대로 풀면 이 브랜치와 같은 트리가 됩니다(계약·Office·Data 모듈 포함).
2) 테스트: \`node integration/scripts/run-tests.mjs --all\` → 70파일 exit 0 (Node v20.18.1).
3) 프라이버시: \`node integration/access-control/scripts/check-privacy.mjs\` → 0건.
4) 미리보기(브라우저 없이 열림):
   - \`integration/preview/village-functional-preview.html\` (건물·직원·업무 상세)
   - \`integration/preview/investment-center-preview.html\` (주식연구소 인테리어·기능)
5) 화면 연결은 \`INTERFACE.md\` 를 따릅니다. **\`village-s0.html\`·\`village.html\` 은 수정하지 않습니다.**

적용 금지: \`main\` 병합·운영 배포·Data 동결본(\`modules/data/**\` @12608d3) 수정·비공개 데이터 커밋.
`;

const interfaceDoc = `# 포로리 연결 인터페이스 (v${VERSION})

## 1. 공통 업무 패널
\`\`\`js
import { createFunctionalUpgrade } from './integration/functional-upgrade/index.mjs';
const upgrade = createFunctionalUpgrade({
  office,                 // createIntegratedOffice(...) 또는 taskStore/approvalStore/staffStore/activityLog
  dataSnapshot,           // modules/data/office-link 의 toOfficeSnapshot (선택)
  investment,             // 아래 3의 createInvestmentCenter 결과 (선택)
  departmentRouting: null,// 부서 라우팅 확정표(선택)
  dockHeight: 64          // 모바일 하단 독 높이
});
upgrade.attach(document, window);       // 패널 하나만 생성(중첩 없음)
upgrade.openBuilding('investment');     // 건물
upgrade.openStaff('buffett');           // 직원
upgrade.openTask(taskId);               // 업무 상세(같은 ID는 같은 뷰)
upgrade.back(); upgrade.close();        // 뒤로 / 닫기(3D 복귀)
\`\`\`
- PC 우측 슬라이드 / 모바일 하단 슬라이드(독 위). 헤더 고정·본문 스크롤.
- 값이 없으면 \`미연결\`·\`미확인\`·\`—\`. 진행률·토큰은 추정하지 않습니다.

## 2. 지시·승인 (기존 Office 재사용, 새 엔진 없음)
\`\`\`js
import { createChatDirectiveBridge } from './integration/functional-upgrade/directives/chat-bridge.mjs';
const chat = createChatDirectiveBridge({ office });
const prepared = chat.prepare({
  scope: 'building',        // 또는 'staff'
  id: 'automation',         // 건물 ID / 직원 ID(별칭 kkoomi 허용)
  sender: { authenticated: true, isOwner: true },   // 세션에서만 — 말하는 사람 선택 UI 없음
  text: '주간 보고 정리해 줘',
  title: '주간 보고 정리',
  createTask: true          // 기존 taskStore.create 로 업무 생성
});
// prepared.message → 기존 /messages 한 건(sender·mentions·status:pending). 전송은 기존 실시간 지시 방이 합니다.
\`\`\`
- 건물 → 부서 자동, 캐릭터 → 직원 자동, AI 직원관리 → 전체/부서/직원.
- 발신자는 로그인 세션에서만 결정(대표님=boss, 직원=kkoomi…). 세션 없으면 만들지 않습니다.

## 3. 주식연구소
\`\`\`js
import { createInvestmentCenter } from './integration/investment-center/index.mjs';
import { createInvestmentPanelView } from './integration/investment-center/panel-view.mjs';
const center = createInvestmentCenter({ dataMode: 'live', approved, sheetValues, sheetReadAt, quoteProvider });
const investment = createInvestmentPanelView(center);   // { view(section), body(section) }
const interior = center.getInterior();                  // { html, objects, zones }
center.click('monitor-holdings');                       // { ok, view } / 승인 전이면 locked
\`\`\`
- 원본: Google Sheets \`주식수익률\` 탭(스키마 \`integration/investment-center/schema.mjs\`).
- 시세: 무료 범위·지연 구분·기준시각·출처. 실패 시 마지막 정상값+오류 상태. 임의 생성 없음.
- 개인 보유종목은 승인 계정만. 매매 기능 없음.

## 4. 3D 오브젝트
\`\`\`js
import { scenePlacement, INTERIOR_OBJECT_EVENT } from './integration/investment-center/interior/interior-model.mjs';
scenePlacement();   // 9개 오브젝트 ID·앵커·requiresApproval
\`\`\`
클릭 시 \`investment.object.click\` payload(={ ok, objectId, view })를 받아 위 패널을 엽니다.
`;

const allFiles = [
  ...files,
  { name: 'MANIFEST.json', body: manifestBody, sha256: crypto.createHash('sha256').update(manifestBody).digest('hex'), crc: crc32(manifestBody) },
  { name: 'APPLY.md', body: Buffer.from(applyDoc, 'utf8'), sha256: crypto.createHash('sha256').update(applyDoc).digest('hex'), crc: crc32(Buffer.from(applyDoc, 'utf8')) },
  { name: 'INTERFACE.md', body: Buffer.from(interfaceDoc, 'utf8'), sha256: crypto.createHash('sha256').update(interfaceDoc).digest('hex'), crc: crc32(Buffer.from(interfaceDoc, 'utf8')) }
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
  header.writeUInt16LE(0, 8);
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
console.log(`  files ${allFiles.length} (payload ${files.length} + MANIFEST + APPLY + INTERFACE)`);
console.log(`  bytes ${zip.length}`);
console.log(`  sha256 ${crypto.createHash('sha256').update(zip).digest('hex')}`);
