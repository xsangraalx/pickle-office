/**
 * FINAL-K02 | 실데이터 연결 준비 문서 검사
 *
 * 문서가 실제 코드 상태와 어긋나지 않게 고정합니다.
 *  - 5개 영역이 정해진 순위로 있고, 각 영역에 모듈·관문이 적혀 있다
 *  - 4단계 절차(읽기 전용 검증 → Apps Script 배포 → 첫 시트 읽기 → E2E)가 순서대로 있다
 *  - "연결 전 숫자를 만들지 않는다"·개인정보 마스킹·승인 전 금지가 적혀 있다
 *  - 공개 저장소 문서에 이메일·시트 ID·URL 이 없다
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { SOURCE_STATUS } from '../../modules/data/village-bridge.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const text = fs.readFileSync(path.join(repo, 'docs/data-connection-readiness.md'), 'utf8');

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

test('DD-01 5개 영역이 정해진 순위로 있다', () => {
  const order = ['블로그(SNS·방문자)', 'CRM(체험단·거래처)', '수익', '만다라트', '주식(투자)'];
  const positions = order.map(name => text.indexOf(`| ${name} |`));
  positions.forEach((position, index) => assert.notEqual(position, -1, order[index]));
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, '표의 순서가 곧 우선순위');
});

test('DD-02 각 영역이 실제 데이터 모듈과 연결돼 있다', () => {
  for (const id of ['DATA-03', 'DATA-04', 'DATA-05', 'DATA-06', 'DATA-10']) {
    assert.ok(text.includes(id), id);
  }
});

test('DD-03 4단계 관문이 순서대로 있다', () => {
  const stages = ['S0 읽기 전용 검증', 'S1 읽기 전용 조회', 'S2 Apps Script 배포', 'S3 첫 시트 읽기', 'S4 E2E'];
  const positions = stages.map(stage => text.indexOf(stage));
  positions.forEach((position, index) => assert.notEqual(position, -1, stages[index]));
  assert.deepEqual([...positions].sort((a, b) => a - b), positions);
  assert.ok(text.includes('**필요**'), '승인 필요 단계 표시');
});

test('DD-04 정직 표기 원칙이 문서에 있다', () => {
  assert.ok(text.includes('숫자를 만들지 않는다'));
  assert.ok(text.includes('`data: null`') || text.includes('data: null'));
  assert.ok(text.includes('not_connected'));
  for (const status of Object.values(SOURCE_STATUS)) assert.ok(text.includes(status) || status === 'error', status);
});

test('DD-05 승인 없이 하지 않은 일이 명시돼 있다', () => {
  for (const line of ['조회 0건', '배포 0건', '쓰기 0건', '변경 0건', '`main` 병합 0건']) {
    assert.ok(text.includes(line), line);
  }
  assert.ok(text.includes('마스킹'));
});

test('DD-06 공개 문서에 비공개 식별자가 없다', () => {
  assert.equal(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text), false, '이메일 금지');
  assert.equal(/docs\.google\.com|spreadsheets\/d\/[A-Za-z0-9_-]{20,}/.test(text), false, '시트 URL·ID 금지');
  assert.equal(/AIza[0-9A-Za-z_-]{20,}/.test(text), false, 'API 키 금지');
});

test('DD-07 소유자 UID 확정이 3~5순위의 선행 조건임을 적는다', () => {
  assert.ok(text.includes('<OWNER_UID>'));
  assert.ok(text.includes('fail-closed'));
  assert.ok(text.includes('UID 확정'));
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`FINAL-K02 DATA READINESS PLAN: ALL ${count} TEST GROUPS PASSED`);
