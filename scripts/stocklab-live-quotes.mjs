#!/usr/bin/env node
/**
 * 주식연구소 | 무료 시세 워커 (v3.2)
 *
 * 하는 일
 *  1. 소유자 비공개 장부(`investmentPrivate/{uid}/ledger`)에서 **종목코드만** 읽습니다.
 *  2. 무료 시세(네이버 → 야후)로 현재가를 받아 `village/stockLab/quotes` 에 **부분 갱신(PATCH)** 합니다.
 *  3. 값을 못 받은 종목은 이전 값을 지우지 않고 `meta` 에 오류 상태만 남깁니다.
 *
 * 하지 않는 일
 *  - 주문·매매 신호 없음, 유료 API 없음, 개인 금액·수량을 로그나 공개 노드에 쓰지 않음.
 *  - 스크리너 입력(`village/stockLab/swing`)은 **계산해서 만들지 않습니다**. 다른 수집기가 넘긴
 *    파일을 그대로 올리는 `--swing-file` 만 있습니다(값을 추정하지 않는다는 원칙).
 *
 * 실행
 *   node scripts/stocklab-live-quotes.mjs --uid <owner-uid>            # 계획만 출력(쓰기 없음)
 *   STOCKLAB_TOKEN=<ID 토큰> node scripts/stocklab-live-quotes.mjs --uid <owner-uid> --apply
 *   STOCKLAB_TOKEN=... node scripts/stocklab-live-quotes.mjs --uid <owner-uid> --apply --swing-file work/swing.json
 *
 * 토큰은 소유자 계정의 Firebase ID 토큰입니다(규칙이 소유자 uid 만 허용). 서비스 계정을 쓰는 경우
 * 그 SDK 가 만든 액세스 토큰을 넣고 `?access_token=` 을 쓰도록 `--service` 를 붙입니다.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CACHE_PATHS,
  ledgerPath
} from '../integration/investment-center/stocklab-service.mjs';
import { createFreeQuoteFetcher, describeQuote } from '../integration/investment-center/v32/feeds.mjs';
import { SIZE_LIMITS, estimateSizeBytes } from '../integration/investment-center/v32/store.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');

const args = process.argv.slice(2);
const flag = name => args.includes(`--${name}`);
const value = name => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : null;
};

const DB_URL = process.env.STOCKLAB_DB_URL || 'https://gomdeng-pickle-office-default-rtdb.asia-southeast1.firebasedatabase.app';
const TOKEN = process.env.STOCKLAB_TOKEN || '';
const UID = value('uid') || process.env.STOCKLAB_UID || '';
const APPLY = flag('apply');
const SERVICE = flag('service');
const SWING_FILE = value('swing-file');

function fail(message) {
  console.error(`STOCKLAB-WORKER: ${message}`);
  process.exit(1);
}

if (!UID) fail('--uid <owner-uid> 가 필요합니다(장부 경로 investmentPrivate/{uid}/ledger).');
if (APPLY && !TOKEN) fail('--apply 에는 STOCKLAB_TOKEN 이 필요합니다.');
if (SWING_FILE && !fs.existsSync(path.resolve(repo, SWING_FILE))) fail(`--swing-file 을 찾지 못했습니다: ${SWING_FILE}`);

const authParam = SERVICE ? `access_token=${encodeURIComponent(TOKEN)}` : `auth=${encodeURIComponent(TOKEN)}`;

async function requestJson(url, init = {}) {
  const response = await fetch(url, { cache: 'no-store', ...init });
  if (!response.ok) throw new Error(`HTTP_${response.status}`);
  return response.json();
}

async function readNode(nodePath) {
  const url = `${DB_URL}/${nodePath}.json?${authParam}`;
  return requestJson(url);
}

async function patchNode(nodePath, patch) {
  const url = `${DB_URL}/${nodePath}.json?${authParam}`;
  const response = await fetch(url, {
    method: 'PATCH',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch)
  });
  if (!response.ok) throw new Error(`HTTP_${response.status}`);
  return response.json();
}

function toArray(node) {
  if (Array.isArray(node)) return node;
  if (node && typeof node === 'object') return Object.values(node);
  return [];
}

/** 장부에서 **종목코드만** 뽑습니다(금액·수량은 메모리에만 있고 출력하지 않습니다). */
async function collectTickers() {
  const ledger = await readNode(ledgerPath(UID));
  const trades = toArray(ledger && ledger.trades);
  const active = trades.filter(trade => (trade && trade.status ? trade.status : 'active') === 'active');
  const opening = toArray(ledger && ledger.opening);
  const tickers = new Set();
  for (const row of [...active, ...opening]) {
    const code = String((row && (row.ticker || row.symbol)) || '').trim();
    if (/^\d{6}$/.test(code)) tickers.add(code);
  }
  return { tickers: [...tickers], tradeCount: active.length, openingCount: opening.length };
}

async function main() {
  const startedAt = new Date().toISOString();
  const { tickers, tradeCount, openingCount } = await collectTickers();
  if (tickers.length === 0) {
    console.log(JSON.stringify({ ok: true, note: '장부에 종목이 없습니다(no tickers).', tradeCount, openingCount }, null, 2));
    return;
  }

  const previous = await readNode(`${CACHE_PATHS.root}/quotes`).catch(() => null);
  const previousQuotes = previous && typeof previous === 'object' ? previous : {};

  const fetcher = createFreeQuoteFetcher({
    request: async (url, init) => {
      const response = await fetch(url, { cache: 'no-store', ...(init || {}) });
      if (!response.ok) throw new Error(`HTTP_${response.status}`);
      return response.text();
    }
  });
  const { quotes, errors } = await fetcher.fetchMany(tickers);

  const nextQuotes = {};
  for (const quote of quotes) nextQuotes[quote.ticker] = quote;

  const patch = {
    quotes: Object.fromEntries(Object.entries(nextQuotes).map(([ticker, quote]) => {
      const previousQuote = previousQuotes[ticker];
      // 실패한 종목의 이전 값은 그대로 두고, 성공한 종목만 덮습니다.
      return [ticker, previousQuote && previousQuote.asOf === quote.asOf && previousQuote.price === quote.price ? previousQuote : quote];
    })),
    meta: {
      quoteAsOf: quotes[0]?.asOf ?? null,
      quoteSource: quotes[0]?.source ?? null,
      updatedAt: startedAt,
      attempted: tickers.length,
      succeeded: quotes.length,
      failed: errors.length,
      lastErrors: errors.slice(0, 5).map(entry => ({ error: entry.error }))
    }
  };

  const plan = {
    ok: true,
    dryRun: !APPLY,
    startedAt,
    tickers: tickers.length,
    succeeded: quotes.length,
    failed: errors.length,
    sample: quotes.slice(0, 2).map(describeQuote),
    bytes: estimateSizeBytes(patch),
    limit: SIZE_LIMITS.quotes
  };

  if (plan.bytes > SIZE_LIMITS.quotes) fail(`시세 노드가 무료 한도(${SIZE_LIMITS.quotes}B)를 넘습니다: ${plan.bytes}B`);

  let swingPatch = null;
  if (SWING_FILE) {
    const items = JSON.parse(fs.readFileSync(path.resolve(repo, SWING_FILE), 'utf8'));
    const list = Array.isArray(items) ? items : items.items;
    if (!Array.isArray(list)) fail('--swing-file 은 배열 또는 {items:[...]} 이어야 합니다.');
    swingPatch = {
      swing: { items: list, updatedAt: startedAt, source: path.basename(SWING_FILE) }
    };
  }

  if (!APPLY) {
    console.log(JSON.stringify({ ...plan, patchKeys: Object.keys(patch), swing: Boolean(swingPatch), note: '쓰기 없음(--apply 로 실행)' }, null, 2));
    return;
  }

  const result = await patchNode(CACHE_PATHS.root, { ...patch, ...(swingPatch || {}) });
  console.log(JSON.stringify({ ...plan, written: true, keys: Object.keys(result || {}) }, null, 2));
}

main().catch(error => {
  console.error(JSON.stringify({ ok: false, error: String(error && error.message ? error.message : error) }));
  process.exit(1);
});
