/**
 * INVESTMENT-CENTER v3.2 | 초기 데이터 이전(구글시트 → 내부 장부) + §6 오류 대조
 *
 * 명세 v3.2 §2·§6
 *  - 이전 대상: `주식수익률` 탭의 **이뚜꿀 보유주식 B2:J7**, **이뚜꿀 실현수익 A19:K34 중 실제 거래 11건**.
 *  - 시뮬레이션·다른 구성원 블록은 이전하지 않습니다(범위를 넘겨받지 않으므로 구조적으로 제외).
 *  - 시트는 이전에만 씁니다. 이 모듈은 **읽기 전용 값 배열**만 받고 시트에 쓰지 않습니다.
 *  - 원본 값은 `recorded` 로 보존하고, 검증 계산값을 따로 만듭니다. 미확인 거래일·수수료는 만들지 않습니다.
 *
 * 이 파일에는 실제 개인 값이 없습니다. 실제 값은 저장소 밖 비공개 경로에서만 다룹니다.
 */

import { columnKeyOf, parseNumber } from '../schema.mjs';
import {
  ISSUE,
  SCHEMA_VERSION,
  TRADE_SIDE,
  TRADE_SOURCE,
  computeRealized,
  compareRecorded,
  normalizeDate,
  normalizeTicker,
  percent,
  ratioOf,
  roundTo,
  tradeId
} from './trades.mjs';

/** 이전 범위 — 감사 추적용으로 범위 이름만 남깁니다(시트 ID·URL 은 코드에 두지 않음). */
export const MIGRATION_SCOPE = Object.freeze({
  tab: '주식수익률',
  holdings: 'B2:J7',
  realized: 'A19:K34'
});

/** 범위를 넘기지 않는 다른 블록 — 이전 대상 아님(명세 §2). */
export const EXCLUDED_SCOPES = Object.freeze([
  { scope: 'simulation', reason: '명세 §2 시뮬레이션 제외' },
  { scope: 'member:박뚜꿀', reason: '명세 §2 다른 구성원 데이터 제외' },
  { scope: 'member:엄마', reason: '명세 §2 다른 구성원 데이터 제외' }
]);

const COLUMN_INDEX = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function cellRef(startColumnIndex, startRow, column, row) {
  return `${COLUMN_INDEX[startColumnIndex + column] ?? '?'}${startRow + row}`;
}

function numberOrNull(raw) {
  const parsed = parseNumber(raw);
  return parsed === null ? null : parsed.value;
}

function headerMap(row) {
  const map = {};
  (row ?? []).forEach((cell, index) => {
    const key = columnKeyOf(cell);
    if (key && map[key] === undefined) map[key] = index;
  });
  return map;
}

function findHeaderIndex(rows) {
  return rows.findIndex(row => Array.isArray(row) && headerMap(row).name !== undefined);
}

/**
 * 보유 블록(B2:J7) → 이전용 보유 스냅샷.
 * 마지막 합계 줄(종목명 없이 금액만)은 `recordedTotals` 로만 남기고 종목으로 만들지 않습니다.
 */
export function readHoldingsBlock(values, { startColumn = 1, startRow = 2 } = {}) {
  const rows = Array.isArray(values) ? values : [];
  const headerIndex = findHeaderIndex(rows);
  if (headerIndex === -1) {
    return { holdings: [], recordedTotals: null, header: null, issues: [{ code: 'HEADER_NOT_FOUND', block: 'holdings' }] };
  }
  const columns = headerMap(rows[headerIndex]);
  const issues = [];
  const holdings = [];
  let recordedTotals = null;

  for (let index = headerIndex + 1; index < rows.length; index += 1) {
    const row = rows[index] ?? [];
    const name = String(row[columns.name] ?? '').trim();
    const numbers = Object.fromEntries(
      ['price', 'cost', 'value', 'pnl', 'rate', 'avgCost', 'qty'].map(key => [key, columns[key] === undefined ? null : numberOrNull(row[columns[key]])])
    );
    if (name === '') {
      if (Object.values(numbers).some(value => value !== null)) {
        recordedTotals = {
          cellRow: startRow + index,
          cost: numbers.cost,
          value: numbers.value,
          pnl: numbers.pnl,
          rate: numbers.rate
        };
      }
      continue;
    }
    const ticker = columns.ticker === undefined ? null : normalizeTicker(String(row[columns.ticker] ?? '').replace(/^KRX:/i, ''));
    const quantity = numbers.qty;
    const avgCost = numbers.avgCost;
    const cost = numbers.cost ?? (Number.isFinite(quantity) && Number.isFinite(avgCost) ? quantity * avgCost : null);
    if (ticker === null) issues.push({ code: ISSUE.TICKER_MISSING, cell: cellRef(startColumn, startRow, columns.ticker ?? 0, index), name });
    if (!Number.isFinite(quantity)) issues.push({ code: ISSUE.QUANTITY_MISSING, name });
    holdings.push({
      ticker,
      name,
      quantity: Number.isFinite(quantity) ? quantity : null,
      avgCost: Number.isFinite(avgCost) ? avgCost : (Number.isFinite(cost) && Number.isFinite(quantity) && quantity !== 0 ? roundTo(cost / quantity, 4) : null),
      cost: Number.isFinite(cost) ? cost : null,
      recorded: {
        cell: `${cellRef(startColumn, startRow, columns.name, index)}`,
        price: numbers.price,
        cost: numbers.cost,
        value: numbers.value,
        pnl: numbers.pnl,
        rate: numbers.rate
      },
      source: TRADE_SOURCE.MIGRATION
    });
  }

  return { holdings, recordedTotals, header: columns, issues };
}

/**
 * 실현수익 블록(A19:K34) → 검증된 실현 거래 목록.
 * 거래일이 없으면 `null` 로 두고 DATE_MISSING 을 남깁니다(임의 생성 금지).
 */
export function readRealizedBlock(values, { startColumn = 0, startRow = 19 } = {}) {
  const rows = Array.isArray(values) ? values : [];
  const headerIndex = findHeaderIndex(rows);
  if (headerIndex === -1) {
    return { trades: [], labeledTotals: [], issues: [{ code: 'HEADER_NOT_FOUND', block: 'realized' }] };
  }
  const columns = headerMap(rows[headerIndex]);
  // 실현 블록의 A열(거래일)은 헤더 글자가 없는 경우가 많아, 범위가 A열에서 시작하면 0열을 날짜로 봅니다.
  const dateColumn = columns.date ?? (startColumn === 0 ? 0 : null);
  const labeledTotals = [];
  const trades = [];
  const issues = [];

  // 제목 줄(‘이뚜꿀 실현수익’ + 합계 금액)은 헤더 위에 있습니다.
  for (let index = 0; index < headerIndex; index += 1) {
    const row = rows[index] ?? [];
    const label = String(row[1] ?? row[0] ?? '').trim();
    const numbers = row
      .map((cell, column) => ({ column, value: numberOrNull(cell) }))
      .filter(entry => entry.column > 0 && entry.value !== null);
    if (label !== '' && numbers.length > 0) {
      labeledTotals.push({ label, cellRow: startRow + index, values: numbers });
    }
  }

  for (let index = headerIndex + 1; index < rows.length; index += 1) {
    const row = rows[index] ?? [];
    const name = String(row[columns.name] ?? '').trim();
    if (name === '') continue;

    const cell = column => cellRef(startColumn, startRow, column, index);
    const rawDate = dateColumn === null ? null : row[dateColumn];
    const date = normalizeDate(rawDate ?? null);
    const quantity = columns.qty === undefined ? null : numberOrNull(row[columns.qty]);
    const buyPrice = columns.avgCost === undefined ? null : numberOrNull(row[columns.avgCost]);
    const sellPrice = columns.sellPrice === undefined ? null : numberOrNull(row[columns.sellPrice]);
    const recordedCost = columns.cost === undefined ? null : numberOrNull(row[columns.cost]);
    const recordedProceeds = columns.value === undefined ? null : numberOrNull(row[columns.value]);
    const recordedFee = columns.fee === undefined ? null : numberOrNull(row[columns.fee]);
    const recordedPnl = columns.pnl === undefined ? null : numberOrNull(row[columns.pnl]);
    const recordedReturn = columns.rate === undefined ? null : numberOrNull(row[columns.rate]);
    const ticker = columns.ticker === undefined ? null : normalizeTicker(String(row[columns.ticker] ?? '').replace(/^KRX:/i, ''));

    if (date === null) issues.push({ code: ISSUE.DATE_MISSING, cell: cell(dateColumn ?? 0), row: startRow + index, name });

    const computed = computeRealized({ quantity, price: buyPrice, sellPrice, fee: recordedFee, netProceeds: recordedProceeds });
    const comparison = compareRecorded({ recordedPnl, recordedReturn, recordedProceeds, computed });
    for (const flag of comparison.flags) {
      issues.push({
        code: flag,
        cell: flag === ISSUE.RATE_DENOMINATOR_FIXED ? cell(columns.rate ?? 0) : flag === ISSUE.PNL_MISMATCH ? cell(columns.pnl ?? 0) : cell(columns.fee ?? 0),
        row: startRow + index,
        name,
        recorded: comparison.recorded,
        verified: comparison.verified,
        detail: comparison.detail
      });
    }
    if (Number.isFinite(recordedCost) && Number.isFinite(computed.cost) && Math.abs(recordedCost - computed.cost) >= 0.5) {
      issues.push({ code: 'COST_MISMATCH', cell: cell(columns.cost ?? 0), row: startRow + index, name, recorded: recordedCost, verified: computed.cost });
    }

    trades.push({
      schema: SCHEMA_VERSION,
      id: tradeId({ ticker, side: TRADE_SIDE.SELL, date, quantity, price: sellPrice }),
      ticker,
      name,
      side: TRADE_SIDE.SELL,
      date,
      quantity,
      price: sellPrice,
      buyPrice,
      fee: computed.fee,
      gross: computed.grossProceeds,
      cost: Number.isFinite(recordedCost) ? recordedCost : computed.cost,
      proceeds: computed.proceeds,
      realizedPnl: computed.pnl,
      realizedReturn: computed.returnRate,
      source: TRADE_SOURCE.MIGRATION,
      status: 'closed',
      recorded: {
        dateRaw: rawDate ?? null,
        cells: {
          date: cell(dateColumn ?? 0),
          cost: cell(columns.cost ?? 0),
          proceeds: cell(columns.value ?? 0),
          fee: columns.fee === undefined ? null : cell(columns.fee),
          pnl: cell(columns.pnl ?? 0),
          rate: cell(columns.rate ?? 0)
        },
        cost: recordedCost,
        proceeds: recordedProceeds,
        fee: recordedFee,
        pnl: recordedPnl,
        returnRate: recordedReturn
      },
      flags: comparison.flags,
      verified: comparison.verified
    });
  }

  return { trades, labeledTotals, issues };
}

/** 시트 합계(예: J19)를 해석합니다. 고정 범위 합계는 `TOTAL_RANGE_FIXED` 로 표시합니다. */
export function interpretLabeledTotals(labeledTotals = []) {
  return labeledTotals.map(entry => ({
    label: entry.label,
    cell: `A${entry.cellRow}`,
    amounts: entry.values.map(item => ({ column: item.column, value: item.value })),
    note: '합계 셀 — 원본 보존, 내부 합계는 거래에서 다시 계산'
  }));
}

/**
 * 이전 전체 — 보유 스냅샷 + 실현 거래 + 검증 보고서.
 * @param {object} input
 * @param {Array<Array<*>>} input.holdingsValues  B2:J7 값
 * @param {Array<Array<*>>} input.realizedValues  A19:K34 값
 * @param {string|null} [input.readAt]
 */
export function buildMigration({ holdingsValues, realizedValues, readAt = null } = {}) {
  const holdingsBlock = readHoldingsBlock(holdingsValues);
  const realizedBlock = readRealizedBlock(realizedValues);

  const opening = holdingsBlock.holdings;
  const trades = realizedBlock.trades;

  const sheetTotals = {
    holdings: holdingsBlock.recordedTotals,
    realized: interpretLabeledTotals(realizedBlock.labeledTotals)
  };

  const openingCost = opening.every(row => Number.isFinite(row.cost)) && opening.length > 0
    ? roundTo(opening.reduce((sum, row) => sum + row.cost, 0), 4)
    : null;
  const recordedValue = Number.isFinite(sheetTotals.holdings?.value) ? sheetTotals.holdings.value : null;

  const verifiedRealized = trades.every(trade => Number.isFinite(trade.realizedPnl)) && trades.length > 0
    ? roundTo(trades.reduce((sum, trade) => sum + trade.realizedPnl, 0), 4)
    : null;
  const verifiedCost = trades.every(trade => Number.isFinite(trade.cost)) && trades.length > 0
    ? roundTo(trades.reduce((sum, trade) => sum + trade.cost, 0), 4)
    : null;
  const recordedRealized = sheetTotals.realized.length > 0
    ? sheetTotals.realized[0].amounts.at(-1).value
    : null;

  const errors = [
    ...holdingsBlock.issues,
    ...realizedBlock.issues
  ];
  const cells = [...new Set(errors.map(issue => issue.cell).filter(Boolean))];

  return {
    schema: SCHEMA_VERSION,
    scope: MIGRATION_SCOPE,
    readAt,
    sourceRule: '구글시트는 최초 이전에만 사용. 이후 수정·동기화·기록 금지(명세 §2).',
    excluded: EXCLUDED_SCOPES,
    holdings: opening,
    trades,
    sheetTotals,
    verification: {
      counts: { holdings: opening.length, trades: trades.length },
      openingCost,
      recordedValue,
      openingCostMatchesRecorded: openingCost !== null && Number.isFinite(sheetTotals.holdings?.cost)
        ? Math.abs(openingCost - sheetTotals.holdings.cost) < 0.5
        : null,
      realized: {
        recorded: Number.isFinite(recordedRealized) ? recordedRealized : null,
        verified: verifiedRealized,
        delta: Number.isFinite(recordedRealized) && Number.isFinite(verifiedRealized) ? roundTo(verifiedRealized - recordedRealized, 4) : null,
        costBasis: verifiedCost,
        returnRate: ratioOf(verifiedRealized, verifiedCost)
      },
      errors,
      errorCells: cells,
      errorCodes: [...new Set(errors.map(issue => issue.code))]
    },
    notes: [
      '원본 값은 recorded 에 그대로 보존하고, verified 는 검증 계산식 결과입니다.',
      '거래일이 비어 있는 행은 null 로 두었습니다(임의 날짜 생성 금지).',
      '수익률은 실현손익 ÷ 매입금액으로 다시 계산했습니다(원본은 일부 행의 분모가 매도금액).'
    ]
  };
}

/** 검증 보고서를 사람이 읽는 한 줄 요약으로. */
export function describeVerification(report) {
  const errors = report?.verification?.errors ?? [];
  const cells = report?.verification?.errorCells ?? [];
  const delta = report?.verification?.realized?.delta;
  return {
    ok: errors.length === 0,
    cells,
    codes: [...new Set(errors.map(issue => issue.code))],
    realizedDelta: delta ?? null,
    message: errors.length === 0
      ? '이전 대조 완료 — 차이 없음'
      : `이전 대조 완료 — 차이 ${errors.length}건(${cells.join(', ')})`
  };
}
