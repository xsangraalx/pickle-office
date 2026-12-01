/**
 * SHARED-CONTRACT 정본(`contracts/shared-contract.mjs`)의 스키마를
 * `contracts/shared-schema.json` 과 같은 바이트로 다시 씁니다.
 *
 * 두 파일은 항상 같아야 합니다(V1.0 부터의 규칙). 스키마를 고친 뒤 이 스크립트를 돌리고
 * `node tests/integration/contract.test.mjs` 로 같음을 확인하세요.
 *
 *   node integration/scripts/sync-schema.mjs          # 쓰기
 *   node integration/scripts/sync-schema.mjs --check  # 같지 않으면 exit 1
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contractSchema } from '../../contracts/shared-contract.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const target = resolve(here, '../../contracts/shared-schema.json');
const serialized = `${JSON.stringify(contractSchema())}\n`;
const checkOnly = process.argv.includes('--check');

if (checkOnly) {
  const current = readFileSync(target, 'utf8');
  if (current !== serialized) {
    console.error('SCHEMA_MISMATCH: shared-schema.json 이 정본과 다릅니다. sync-schema.mjs 로 다시 쓰세요.');
    process.exit(1);
  }
  console.log('SCHEMA_OK: shared-schema.json == contractSchema()');
  process.exit(0);
}

writeFileSync(target, serialized);
console.log(`SCHEMA_WRITTEN: ${target} (${serialized.length} bytes)`);
