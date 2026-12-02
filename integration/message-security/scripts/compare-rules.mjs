#!/usr/bin/env node
/**
 * FINAL-K02 | 현재 규칙(콘솔 백업) vs 단일 규칙안 노드 대조
 *
 *   node integration/message-security/scripts/compare-rules.mjs secrets/rtdb-rules-before-20261202-1100.json
 *
 * 규칙안을 콘솔에 넣기 전, **현재 규칙에만 있는 노드**가 있는지 확인합니다.
 * 그런 노드가 있으면 규칙안이 지워 버리므로, 넣기 전에 규칙안에 합쳐야 합니다.
 * 값(이메일·UID)은 출력하지 않고 경로만 비교합니다.
 */
import fs from 'node:fs';

import { buildFinalRules, FINAL_RULES_PATH } from '../rules-final.mjs';

const file = process.argv[2];
if (!file) {
  console.error('usage: compare-rules.mjs <current-rules.json>');
  process.exit(2);
}

function rulesOf(json) {
  return json && typeof json === 'object' && json.rules ? json.rules : json;
}

function shape(value, prefix = '', out = []) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const [key, child] of Object.entries(value)) {
    if (key.startsWith('_')) continue;
    const next = `${prefix}/${key}`;
    out.push(next);
    shape(child, next, out);
  }
  return out;
}

const current = rulesOf(JSON.parse(fs.readFileSync(file, 'utf8')));
const final = buildFinalRules();

const currentShapes = new Set(shape(current));
const finalShapes = new Set(shape(final));

const onlyCurrent = [...currentShapes].filter(item => !finalShapes.has(item)).sort();
const onlyFinal = [...finalShapes].filter(item => !currentShapes.has(item)).sort();

console.log(`기준 파일: ${file}`);
console.log(`규칙안: ${FINAL_RULES_PATH}`);
console.log(`현재에만 있는 경로 ${onlyCurrent.length}건 / 규칙안에만 있는 경로 ${onlyFinal.length}건`);
for (const item of onlyCurrent) console.log(`  ONLY-CURRENT ${item}`);
for (const item of onlyFinal) console.log(`  ONLY-FINAL   ${item}`);

const dangerous = onlyCurrent.filter(item => item.split('/').length <= 2 && !['/messages', '/officeData', '/syncState', '/village', '/private'].some(known => item.startsWith(known)));
if (dangerous.length > 0) {
  console.log('\n주의: 규칙안에 없는 최상위 노드가 현재 규칙에 있습니다. 그대로 넣으면 그 노드가 사라집니다 — 합친 뒤 진행하세요.');
  for (const item of dangerous) console.log(`  ${item}`);
  process.exit(1);
}
console.log('\n최상위 노드 누락 없음 — 규칙안을 넣어도 다른 노드가 사라지지 않습니다(하위 경로 차이는 위 목록 참고).');
