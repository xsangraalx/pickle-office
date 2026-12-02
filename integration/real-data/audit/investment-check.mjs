/**
 * FINAL-G02-R1 | A4 — 주식 보유현황·수익률 읽기 전용 점검
 *
 * 확인하는 것
 *  ① `주식수익률` 탭의 보유 블록과 실현 거래 블록을 **한 파서**로 읽었는가
 *  ② 수량이 비어 있는 행을 **0으로 바꾸지 않았는가**(임의 보정 금지)
 *  ③ **미실현손익(평가손익)과 실현수익이 섞이지 않았는가**
 *
 * 값(종목명·금액)은 결과에 담지 않습니다. 행 번호와 개수만 남깁니다.
 */

import { summarizeBlocks } from '../../investment-center/schema.mjs';

export const CHECK_VERSION = '1.0.0';

const sumOrNull = values => {
  if (values.length === 0) return null;
  if (values.some(value => value === null || value === undefined)) return null;
  return values.reduce((a, b) => a + b, 0);
};

/**
 * @param {object} input
 * @param {object} input.parsed  parseSheet 결과
 */
export function checkInvestment({ parsed } = {}) {
  const holdings = Array.isArray(parsed?.holdings) ? parsed.holdings : [];
  const realized = Array.isArray(parsed?.realized) ? parsed.realized : [];
  const watchlist = Array.isArray(parsed?.watchlist) ? parsed.watchlist : [];
  const allRows = [...holdings, ...realized, ...watchlist];
  const actual = holdings.filter(row => row.scope === 'actual');
  const simulated = holdings.filter(row => row.scope === 'simulation');
  const issues = Array.isArray(parsed?.issues) ? parsed.issues : [];
  const quantityIssues = issues.filter(issue => issue.code === 'QUANTITY_MISSING');

  const missingQtyRows = holdings.filter(row => row.qty === null || row.qty === undefined);
  // 파서가 수량 미기입으로 표시한 행이 0으로 바뀌었는지(임의 보정) 확인합니다.
  // 수량 미기입은 보유 블록 밖(실현·관심)에서도 날 수 있으므로 모든 행에서 찾습니다.
  const issueRows = quantityIssues.map(issue => issue.row);
  const keptNull = issueRows.filter(row => allRows.some(item => item.row === row && item.qty === null));
  const synthetic = issueRows.filter(row => allRows.some(item => item.row === row && item.qty === 0));
  const verifiable = issueRows.filter(row => allRows.some(item => item.row === row));

  const checks = [
    {
      id: 'READ_ONLY_PARSE_OK',
      ok: holdings.length > 0 && Array.isArray(parsed?.blocks),
      detail: { holdings: actual.length, otherBlocks: holdings.length - actual.length, realized: realized.length }
    },
    {
      id: 'QUANTITY_MISSING_KEPT_NULL',
      ok: synthetic.length === 0 && keptNull.length === verifiable.length && missingQtyRows.length <= verifiable.length,
      detail: { flagged: quantityIssues.length, stillNull: keptNull.length, writtenAsZero: synthetic.length, unverifiable: issueRows.length - verifiable.length }
    },
    {
      id: 'REALIZED_SEPARATE_FROM_UNREALIZED',
      ok: realized.length > 0 && holdings.every(row => row.kind === 'holding') && realized.every(row => row.kind === 'realized'),
      detail: { realizedRows: realized.length, holdingRows: holdings.length }
    }
  ];

  const summary = summarizeBlocks(parsed ?? { holdings: [], realized: [], blocks: [], issues: [] });
  const unrealizedPnlKnown = actual.every(row => row.pnl !== null && row.pnl !== undefined)
    ? sumOrNull(actual.map(row => row.pnl))
    : null;
  const realizedAmountKnown = realized.every(row => row.pnl !== null && row.pnl !== undefined && row.sellPrice !== null && row.sellPrice !== undefined)
    ? sumOrNull(realized.map(row => row.pnl))
    : null;

  return Object.freeze({
    checkVersion: CHECK_VERSION,
    ok: checks.every(check => check.ok),
    checks,
    counts: {
      blocks: parsed?.blocks?.length ?? 0,
      holdings: actual.length,
      otherHoldings: holdings.length - actual.length,
      simulated: simulated.length,
      realized: realized.length,
      watchlist: watchlist.length,
      quantityMissing: issueRows.length,
      corruptedRows: synthetic.length
    },
    /** 값이 아니라 '전 행에 값이 있을 때만' 합계가 나옵니다. 없으면 null(추정 금지). */
    totals: {
      unrealizedPnl: unrealizedPnlKnown,
      realizedPnl: realizedAmountKnown,
      blocksTotals: summary.sheetTotals.map(block => ({ kind: block.kind, scope: block.scope, hasTotals: Boolean(block.totals) }))
    },
    notes: [
      '수량 미기입 행은 그대로 두었습니다. 0으로 채우거나 매입금액에서 역산하지 않았습니다.',
      '미실현손익(평가손익)은 보유 블록, 실현수익은 실현 거래 블록에서만 읽습니다.'
    ]
  });
}

/** 결과 → 값 없는 요약. */
export function summarizeInvestment(check) {
  return { ok: check.ok, checks: check.checks.map(item => ({ id: item.id, ok: item.ok })), counts: check.counts };
}
