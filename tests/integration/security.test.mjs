/**
 * MASTER-INTEGRATION | 보안·비공개 검증 (정적 검사)
 *
 * 이 작업이 저장소에 넣은 모든 파일을 훑어 **비공개 값 0건**을 확인하고,
 * 설계 원칙(화면 숨김 ≠ 인증, 공개 저장소에 시트 ID·이메일·키 없음,
 * 브라우저에서 RTDB 쓰기 없음)을 코드로 고정합니다.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, relative, extname } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../..');

const SCAN_ROOTS = ['integration', 'contracts', 'tests/integration', 'docs/data-integration'];
const SKIP_DIRS = new Set(['node_modules', '.git', '__pycache__']);
function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;   // 패키지에서 빠진 경로는 검사 대상도 아님
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const files = SCAN_ROOTS.flatMap(root => walk(resolve(repo, root)));const textFiles = files.filter(file => ['.mjs', '.js', '.gs', '.json', '.md', '.txt', '.yml', '.yaml', '.patch'].includes(extname(file)));
const read = file => fs.readFileSync(file, 'utf8');

const ALLOWED_PUBLIC_URLS = [
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
  'https://identitytoolkit.googleapis.com/v1/accounts:lookup',
  'https://gomdeng-pickle-office-default-rtdb.asia-southeast1.firebasedatabase.app'
];

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('SEC-01 스캔 대상이 실제로 존재한다', () => {
  assert.ok(files.length > 15, `files ${files.length}`);
  assert.ok(files.some(file => file.endsWith('shared-contract.mjs')));
  assert.ok(files.some(file => file.endsWith('Code.gs')));
});

test('SEC-02 이메일 원문·전화번호·주민번호가 없다', () => {
  const email = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  const phone = /\b01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}\b/g;
  const rrn = /\b\d{6}-[1-4]\d{6}\b/g;   // 하이픈 있는 주민번호 형태만
  // 공개 서비스 계정 주소와 문서 전용 예약 도메인은 개인정보가 아니다.
  const allowedEmail = /@(system\.gserviceaccount\.com|example\.test)$/i;
  const hits = [];
  for (const file of textFiles) {
    const body = read(file);
    for (const match of body.match(email) ?? []) {
      if (!allowedEmail.test(match)) hits.push(`${relative(repo, file)}: ${match}`);
    }
    for (const pattern of [phone, rrn]) {
      for (const match of body.match(pattern) ?? []) {
        hits.push(`${relative(repo, file)}: ${match}`);
      }
    }
  }
  assert.deepEqual(hits, []);
});

test('SEC-03 시트 ID·API 키·서비스 계정 키가 없다', () => {
  const sheetId = /\b1[A-Za-z0-9_-]{30,}\b/g; // Google Sheets ID 형태
  const apiKey = /AIza[0-9A-Za-z_-]{20,}/g;
  const pem = /BEGIN (RSA )?PRIVATE KEY/g;
  const serviceAccount = /"private_key"\s*:/g;
  const hits = [];
  for (const file of textFiles) {
    const body = read(file);
    for (const pattern of [sheetId, apiKey, pem, serviceAccount]) {
      for (const match of body.match(pattern) ?? []) hits.push(`${relative(repo, file)}: ${String(match).slice(0, 12)}…`);
    }
  }
  assert.deepEqual(hits, []);
});

test('SEC-04 RTDB 규칙 제안은 /private 조각만, 기존 운영 규칙을 덮지 않는다', () => {
  const proposal = JSON.parse(read(resolve(repo, 'integration/auth/rules.proposal.json')));
  const serialized = JSON.stringify(proposal);
  assert.ok(serialized.includes('<OWNER_UID>'), 'AUTH-04: 비공개는 본인 UID 기준');
  assert.ok(!/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(serialized), '이메일 원문 없음');
  assert.ok(serialized.includes('제안(PROPOSAL)'));
  assert.ok(!('rules' in proposal), '전체 규칙 파일이 아니다 — 콘솔 덮어쓰기 방지(채티 4-2)');
  assert.ok(!serialized.includes('<ALLOWED_EMAIL_'), '기존 운영 노드 자리표시자를 포함하지 않는다');

  assert.equal(proposal.private['.write'], false, '브라우저는 비공개 노드에 쓰지 못한다');
  assert.equal(proposal.private.mandalart['.write'], false);
  assert.equal(proposal.private['.read'], "auth != null && auth.uid === '<OWNER_UID>'");

  // 기존 운영 규칙은 콘솔 것이 정본이다 — 이 저장소의 사본과 제안 모두 그것을 바꾸지 않는다.
  const current = JSON.parse(read(resolve(repo, 'docs/rtdb-rules.json')));
  for (const node of ['messages', 'meta', 'learningHub', 'officeData', 'syncRequests', 'syncState']) {
    assert.ok(current.rules[node], node);
  }
});

test('SEC-05 비공개 데이터 파일이 저장소에 없다', () => {
  const names = files.map(file => relative(repo, file));
  assert.ok(!names.some(name => /private.*\.json$/i.test(name) && !name.includes('rules.proposal')));
  assert.ok(!names.some(name => name.includes('mandalart_2027_v3_private')));
  const gitignore = read(resolve(repo, '.gitignore'));
  assert.ok(gitignore.includes('private-data/'));
  assert.ok(gitignore.includes('mandalart_*private*.json'));
});

test('SEC-06 브라우저 코드는 RTDB 에 쓰지 않는다', () => {
  const browserFiles = textFiles.filter(file => (file.endsWith('.gs') || file.endsWith('.mjs')) && !file.endsWith('security.test.mjs'));
  const writes = [];
  for (const file of browserFiles) {
    const body = read(file);
    if (/\b(POST|PUT|PATCH|DELETE)\b[\s\S]{0,40}firebasedatabase/.test(body)) writes.push(relative(repo, file));
    if (/firebase\.database\(\)/.test(body)) writes.push(relative(repo, file));
  }
  assert.deepEqual(writes, []);
  const flow = read(resolve(repo, 'integration/execution/task-flow.mjs'));
  assert.ok(!flow.includes('fetch('), '실행 흐름은 네트워크를 쓰지 않는다');
});

test('SEC-07 네트워크 호출은 공개 JWKS 하나뿐이고 자동 실행되지 않는다', () => {
  const hits = [];
  for (const file of textFiles.filter(item => item.endsWith('.mjs') && !item.endsWith('security.test.mjs'))) {
    const body = read(file);
    if (/\b(fetch|fetchImpl)\(/.test(body)) hits.push(relative(repo, file));
  }
  assert.deepEqual(hits, ['integration/auth/id-token.mjs']);
  const idToken = read(resolve(repo, 'integration/auth/id-token.mjs'));
  assert.ok(idToken.includes('export const FIREBASE_JWKS_URL'));
  for (const url of ALLOWED_PUBLIC_URLS.slice(0, 1)) assert.ok(idToken.includes(url));
  assert.ok(!/setInterval|setTimeout\(\s*fetchJwks/.test(idToken), '스스로 반복 호출하지 않음');
});

test('SEC-08 인증은 화면 숨김이 아니라 값 생성 여부로 판단한다', () => {
  const gate = read(resolve(repo, 'integration/auth/private-gate.mjs'));
  assert.ok(gate.includes('AUTH_REQUIRED'));
  assert.ok(gate.includes('snapshot: null'));
  assert.ok(gate.includes('access.authorize() !== true'));
  const contract = JSON.parse(read(resolve(repo, 'contracts/shared-schema.json')));
  assert.equal(contract.privateAuth.uiHidingIsNotAuth, true);
  assert.equal(contract.privateAuth.serverSideRequired, true);
  assert.equal(contract.privateAuth.status, 'designed_not_deployed');
  assert.equal(contract.privateTransport, 'pending');
});

test('SEC-09 클라이언트 허용 검사는 실패 시 열리므로 보안 통제로 쓰지 않는다', () => {
  const html = read(resolve(repo, 'index.html'));
  assert.ok(html.includes('.catch(() => true)'), '기존 화면 검사는 실패 시 통과(UX용)');
  const verifier = read(resolve(repo, 'integration/auth/id-token.mjs'));
  assert.ok(!/catch\s*\([^)]*\)\s*=>\s*\(\{\s*ok:\s*true/.test(verifier), '서버 검증은 실패 시 닫힌다');
  const gate = read(resolve(repo, 'integration/auth/private-gate.mjs'));
  assert.ok(gate.includes("if (!verification.ok) {"), '검증 실패면 세션을 만들지 않는다');
});

test('SEC-10 계약 스키마에 개인 값이 없다', () => {
  const schema = JSON.parse(read(resolve(repo, 'contracts/shared-schema.json')));
  const serialized = JSON.stringify(schema);
  assert.ok(!serialized.includes('@'), '이메일 없음');
  assert.ok(!/\d{4,}/.test(serialized.replace(/\d{2,4}-\d{2}/g, '')), '금액·전화 같은 숫자 없음');
  for (const key of ['staffIds', 'buildingIds', 'goalId', 'bucketId', 'units', 'errorCodes']) {
    assert.ok(key in schema, key);
  }
});

test('SEC-11 추가 비용 서비스·외부 유료 API 의존성이 없다', () => {
  const forbidden = /(?:from|require\()\s*['"](openai|anthropic|stripe|aws-sdk|googleapis|@google-cloud|firebase-admin)/;
  const hits = [];
  for (const file of textFiles.filter(item => (item.endsWith('.mjs') || item.endsWith('.gs')) && !item.endsWith('security.test.mjs'))) {
    const body = read(file);
    if (forbidden.test(body)) hits.push(relative(repo, file));
  }
  assert.deepEqual(hits, []);
  // 의존성 없는 순수 Node 모듈
  const pkg = resolve(repo, 'package.json');
  assert.equal(fs.existsSync(pkg), false, '패키지 의존성을 만들지 않는다');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log('PASS', name);
}

console.log(`SECURITY-VERIFICATION: ALL ${count} TEST GROUPS PASSED`);
