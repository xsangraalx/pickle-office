#!/usr/bin/env node
/**
 * FINAL-G02 | 실제 데이터 연결 수집 실행 (로컬 전용)
 *
 *   node scripts/real-data/collect.mjs                      # 실제 읽기(설정 필요)
 *   node scripts/real-data/collect.mjs --config private-data/real-sources.json
 *   node scripts/real-data/collect.mjs --no-office          # 브리지까지만
 *   node scripts/real-data/collect.mjs --print              # 요약(값 없음) 출력
 *
 * 실제 값은 `private-data/real-data/<시각>/` 에만 저장됩니다(.gitignore).
 * 표준출력 요약에는 상태·사유 코드·시각만 나가고 금액·제목·ID 는 나가지 않습니다.
 */

import path from 'node:path';
import { loadSourceConfig, DEFAULT_CONFIG_PATH } from '../../integration/real-data/config.mjs';
import { createReadOnlyProvider, spawnExec } from '../../integration/real-data/providers/read-only-provider.mjs';
import { collectRealData, writeArtifacts, summarize, DEFAULT_OUT_DIR } from '../../integration/real-data/collect.mjs';

function parseArgs(argv) {
  const args = { config: DEFAULT_CONFIG_PATH, out: DEFAULT_OUT_DIR, office: true, print: false, interval: 1500 };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--config') args.config = argv[++index];
    else if (arg === '--out') args.out = argv[++index];
    else if (arg === '--no-office') args.office = false;
    else if (arg === '--print') args.print = true;
    else if (arg === '--interval') args.interval = Number(argv[++index]);
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const config = loadSourceConfig({ configPath: args.config });
const provider = createReadOnlyProvider({ exec: spawnExec(), minIntervalMs: args.interval });

const report = await collectRealData({ provider, config, pushOffice: args.office });
const files = writeArtifacts(report, { outDir: path.resolve(args.out) });
const summary = summarize(report);

if (args.print) {
  console.log(JSON.stringify(summary, null, 2));
} else {
  console.log(`FINAL-G02 수집 완료 · ${summary.generatedAt}`);
  console.log(`bridge dataStatus=${summary.bridgeDataStatus} · office.accepted=${summary.office?.accepted ?? 'skipped'}`);
  for (const row of summary.targets) {
    console.log(`- ${row.id}: ${row.status} (${row.reason}) observedAt=${row.observedAt ?? '—'}`);
  }
  console.log(`artifacts: ${files.report}`);
}
