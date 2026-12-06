/**
 * INVESTMENT-CENTER | `주식수익률` 탭 스키마 어댑터
 *
 * 원본은 **기존 Google Sheets `주식수익률` 탭**입니다(새 데이터베이스를 만들지 않음).
 * 이 파일은 그 탭의 실제 모양을 그대로 읽는 파서입니다. 읽은 실제 값은 저장소에 두지 않습니다.
 *
 * 실제 탭 구조(2026-12 확인, 헤더만)
 *   - 실보유 블록: `종목명 · 티거 · 매입가 · 수량 · 현재가(자동) · 매입금액 · 평가금액 · 평가손익 · 수익률`
 *     + 마지막 줄에 합계(종목명 없이 금액만)
 *   - `시뮬레이션` 제목 줄 뒤에 같은 헤더의 두 번째 블록(현재가(수동))
 *   - `실현수익` 제목 줄 + 실현 거래 블록(`매도 가격 · 수수료` 열 추가)
 *   - 오른쪽 N열 부근에 **관심종목 블록이 같은 줄에 나란히** 있음(종목명·티거·매입가·수량·현재가)
 *   - 다른 구성원 블록(`… 실시간 현재가 반영` 제목)이 아래에 이어짐
 *
 * 그래서 파서는 **행·열 번호를 고정하지 않습니다.**
 *   - 헤더 이름으로 블록을 찾고, 한 줄에 블록이 둘이면 빈 칸으로 나눠 각각 만듭니다.
 *   - 열이 늘거나 순서가 바뀌어도 이름만 맞으면 읽고, 모르는 열은 버립니다.
 *   - 값이 없으면 null 이며 0 으로 바꾸지 않습니다.
 */

export const SHEET_TAB = '주식수익률';

/** 열 이름 별칭 — 실제 탭에서 본 이름과 흔한 표기를 함께 받습니다. */
export const COLUMN_ALIASES = Object.freeze({
  name: ['종목명', '종목', 'name'],
  ticker: ['티거', '티커', '종목코드', '코드', 'ticker'],
  avgCost: ['매입가', '평균매입단가', '매입단가', 'avgcost'],
  qty: ['수량', '보유수량', 'qty'],
  price: ['현재가(자동)', '현재가', '현재가(수동)', 'price'],
  cost: ['매입금액', '매입금'],
  value: ['평가금액', '평가금'],
  pnl: ['평가손익', '손익', 'pnl'],
  rate: ['수익률', '수익율'],
  sellPrice: ['매도 가격', '매도가', 'sellprice'],
  fee: ['수수료', 'fee'],
  dividend: ['배당금', '배당'],
  currency: ['통화', 'currency'],
  date: ['날짜', '매도일', '거래일']
});

const NORMALIZE = value => String(value ?? '').replace(/\s+/g, '').toLowerCase();

const ALIAS_INDEX = (() => {
  const index = new Map();
  for (const [key, aliases] of Object.entries(COLUMN_ALIASES)) {
    for (const alias of aliases) index.set(NORMALIZE(alias), key);
  }
  return index;
})();

/** 헤더 셀 → 열 키. 모르는 열은 null. */
export function columnKeyOf(headerCell) {
  return ALIAS_INDEX.get(NORMALIZE(headerCell)) ?? null;
}

/** 숫자 파싱 — 쉼표·원화·퍼센트·괄호 음수. 값이 없으면 null(0 아님). */
export function parseNumber(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? { value: raw, percent: false } : null;
  let text = String(raw).trim();
  if (text === '' || text === '-' || text === '—') return null;
  let negative = false;
  if (/^\(.*\)$/.test(text)) { negative = true; text = text.slice(1, -1); }
  const percent = text.includes('%');
  text = text.replace(/[₩$,\s]/g, '').replace(/%$/, '');
  if (text === '') return null;
  const value = Number(text);
  if (!Number.isFinite(value)) return null;
  return { value: negative ? -Math.abs(value) : value, percent };
}

/** 종목 코드는 문자열 그대로(앞자리 0 유지). */
export function parseTicker(raw) {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  return text === '' ? null : text;
}

const NUMERIC_KEYS = ['avgCost', 'qty', 'price', 'cost', 'value', 'pnl', 'rate', 'sellPrice', 'fee', 'dividend'];

function numericOf(raw) {
  const parsed = parseNumber(raw);
  return parsed === null ? null : parsed.value;
}

const DEFAULT_LABEL = Object.freeze({ holding: '보유 종목', realized: '실현 거래', watchlist: '관심 종목' });

function kindOf(columns) {
  if (columns.sellPrice !== undefined) return 'realized';
  if (columns.value === undefined) return 'watchlist';
  return 'holding';
}

/** 헤더 줄을 빈 칸 기준으로 나눠 블록을 만듭니다(한 줄에 실보유 + 관심종목). */
export function headerBlocksOf(row, rowNumber, label = null) {
  const segments = [];
  let start = -1;
  for (let index = 0; index < row.length; index += 1) {
    const key = columnKeyOf(row[index]);
    if (key) {
      if (start === -1) start = index;
    } else if (start !== -1) {
      segments.push([start, index - 1]);
      start = -1;
    }
  }
  if (start !== -1) segments.push([start, row.length - 1]);

  return segments
    .map(([from, to]) => {
      const columns = {};
      for (let index = from; index <= to; index += 1) {
        const key = columnKeyOf(row[index]);
        if (key && columns[key] === undefined) columns[key] = index;
      }
      if (columns.name === undefined || Object.keys(columns).length < 4) return null;
      const kind = kindOf(columns);
      const scope = label === null ? 'actual' : (/시뮬/.test(label) ? 'simulation' : 'member');
      return {
        kind,
        scope,
        label: label ?? DEFAULT_LABEL[kind],
        headerRow: rowNumber,
        startCol: from,
        endCol: to,
        columns,
        rows: [],
        totals: null
      };
    })
    .filter(Boolean);
}

function isHeaderRow(row) {
  return Array.isArray(row) && headerBlocksOf(row, 0).length > 0;
}

function isEmptyRow(row) {
  return !Array.isArray(row) || row.every(cell => String(cell ?? '').trim() === '');
}

function isLabelRow(row) {
  const cells = (row ?? []).map(cell => String(cell ?? '').trim()).filter(Boolean);
  return cells.length === 1 && parseNumber(cells[0]) === null;
}

function blockNumbers(row, block) {
  const numbers = [];
  for (let index = block.startCol; index <= Math.min(block.endCol, row.length - 1); index += 1) {
    if (index === block.columns.name) continue;
    const value = numericOf(row[index]);
    if (value !== null) numbers.push({ column: index, value });
  }
  return numbers;
}

function isBlockTotalsRow(row, block) {
  const name = String(row[block.columns.name] ?? '').trim();
  if (name !== '') return false;
  const numbers = blockNumbers(row, block);
  return numbers.length >= 2;
}

/**
 * `주식수익률` 탭의 2차원 값 배열을 블록으로 나눕니다.
 * @param {Array<Array<string|number>>} values  A1 부터 읽은 값(행 배열)
 * @param {{readAt?: string, tab?: string}} [options]
 */
export function parseSheet(values, { readAt = null, tab = SHEET_TAB } = {}) {
  if (!Array.isArray(values)) throw new Error('SHEET_VALUES_REQUIRED');
  const blocks = [];
  const labeledTotals = [];
  const issues = [];
  let active = [];
  let pendingLabel = null;

  for (let index = 0; index < values.length; index += 1) {
    const row = values[index] ?? [];
    const rowNumber = index + 1;

    // 1) 헤더 줄 — 블록 하나 또는 둘(실보유 + 관심종목)
    const headerBlocks = headerBlocksOf(row, rowNumber, pendingLabel);
    if (headerBlocks.length > 0) {
      blocks.push(...headerBlocks);
      active = headerBlocks;
      pendingLabel = null;
      continue;
    }

    if (isEmptyRow(row)) { continue; }

    // 2) `실현수익` 처럼 이름 + 금액이 한 줄에 있는 합계 줄
    const label = String(row[1] ?? row[0] ?? '').trim();
    if (['실현수익', '실현 수익', '총 실현수익'].includes(label)) {
      const numbers = [];
      row.forEach((cell, column) => {
        if (column === 0) return;
        const value = numericOf(cell);
        if (value !== null) numbers.push({ columnIndex: column, value });
      });
      labeledTotals.push({ label, row: rowNumber, values: numbers });
      active = [];
      pendingLabel = null;
      continue;
    }

    // 3) 블록 합계 줄(종목명 없이 금액만)
    let totalsAssigned = false;
    for (const block of active) {
      if (isBlockTotalsRow(row, block)) {
        const numbers = blockNumbers(row, block);
        block.totals = Object.fromEntries(numbers.map(entry => [`c${entry.column}`, entry.value]));
        totalsAssigned = true;
      }
    }
    if (totalsAssigned) continue;

    // 4) 제목 줄(‘시뮬레이션’, ‘박뚜꿀 …’) — 다음 헤더가 올 때까지 블록 구분
    if (isLabelRow(row)) {
      pendingLabel = (row ?? []).map(cell => String(cell ?? '').trim()).filter(Boolean)[0];
      active = [];
      continue;
    }

    // 5) 데이터 줄 — 지금 열려 있는 블록마다 종목명이 있으면 기록
    for (const block of active) {
      const name = String(row[block.columns.name] ?? '').trim();
      if (name === '') continue;
      const record = {
        row: rowNumber,
        block: blocks.indexOf(block),
        kind: block.kind,
        scope: block.scope,
        label: block.label,
        name,
        ticker: block.columns.ticker !== undefined ? parseTicker(row[block.columns.ticker]) : null,
        currency: block.columns.currency !== undefined ? (String(row[block.columns.currency] ?? '').trim() || null) : null,
        date: block.columns.date !== undefined ? (String(row[block.columns.date] ?? '').trim() || null) : null
      };
      for (const key of NUMERIC_KEYS) {
        record[key] = block.columns[key] !== undefined ? numericOf(row[block.columns[key]]) : null;
      }
      if (record.ticker === null) issues.push({ code: 'TICKER_MISSING', row: rowNumber, name });
      if (record.qty === null) issues.push({ code: 'QUANTITY_MISSING', row: rowNumber, name });
      block.rows.push(record);
    }
  }

  const allRows = blocks.flatMap(block => block.rows);
  const holdings = allRows.filter(row => row.kind === 'holding');
  const realized = allRows.filter(row => row.kind === 'realized');
  const watchlist = allRows.filter(row => row.kind === 'watchlist');

  return Object.freeze({
    tab,
    readAt,
    blocks: blocks.map(block => ({
      kind: block.kind,
      scope: block.scope,
      label: block.label,
      headerRow: block.headerRow,
      columns: { ...block.columns },
      rowCount: block.rows.length,
      totals: block.totals
    })),
    labeledTotals,
    holdings,
    realized,
    watchlist,
    issues
  });
}

/**
 * 시트 값 → 화면 계약. 합계는 시트 합계 줄을 우선하고, 없을 때만 전 행에 값이 있을 때 계산합니다.
 */
export function summarizeBlocks(parsed) {
  const sumOrNull = (rows, key) => {
    const values = rows.map(row => row[key]);
    if (values.length === 0 || values.some(value => value === null)) return { value: null, derived: false };
    return { value: values.reduce((a, b) => a + b, 0), derived: true };
  };
  const held = (parsed.holdings ?? []).filter(row => row.scope === 'actual');
  return Object.freeze({
    status: held.length ? 'connected' : 'empty',
    readAt: parsed.readAt ?? null,
    counts: {
      holdings: held.length,
      simulated: (parsed.holdings ?? []).filter(row => row.scope === 'simulation').length,
      realized: (parsed.realized ?? []).length,
      watchlist: (parsed.watchlist ?? []).length
    },
    totals: {
      cost: sumOrNull(held, 'cost'),
      value: sumOrNull(held, 'value'),
      pnl: sumOrNull(held, 'pnl')
    },
    sheetTotals: (parsed.blocks ?? []).map(block => ({ kind: block.kind, scope: block.scope, label: block.label, totals: block.totals })),
    labeledTotals: parsed.labeledTotals ?? [],
    issues: parsed.issues ?? []
  });
}

/** `주식수익률` 탭이 없을 때 쓰는 빈 결과(0 이 아니라 미연결). */
export function emptySheet(reason = 'NOT_CONNECTED') {
  return Object.freeze({
    tab: SHEET_TAB,
    status: reason,
    readAt: null,
    blocks: [],
    labeledTotals: [],
    holdings: [],
    realized: [],
    watchlist: [],
    issues: [{ code: reason, row: null }]
  });
}
