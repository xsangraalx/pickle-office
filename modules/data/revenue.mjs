/**
 * DATA-05 | 수익 기록·원장 정규화
 *
 * FINAL-G03 (2026-12-02) — 시트에서 넘어오는 금액 표기 대응:
 *  - `gog sheets get` 기본값(FORMATTED_VALUE)은 `39,599원` 같은 **표시 문자열**을 줍니다.
 *  - 읽기는 `UNFORMATTED_VALUE`(`readers.mjs` · `read-only-provider.mjs`)를 우선 쓰고,
 *    그 이전 형식이 섞여 들어와도 금액 파서가 `원`·`₩`·쉼표·공백을 안전하게 벗겨 읽습니다.
 *  - 읽지 못한 금액은 **0원으로 바꾸지 않습니다.** 사유 코드(`INVALID_AMOUNT`)와
 *    `amountStatus`(`recorded` / `partial` / `error`)로 상태를 남깁니다.
 *
 * 시트 자체(수식·서식)는 이 모듈이 건드리지 않습니다. 값만 읽습니다.
 */
export const SCHEMA_VERSION = '0.1.0';
export const SOURCES = ['콘텐츠', '대행', '브랜드', '기타', '공통', '근로'];
export const KINDS = ['매출', '직접비', '공통고정비'];
export const STATES = ['확정', '미정산', '예상'];
export const HEADERS = ['발생일', '수익원', '구분', '금액', '확정상태', '출처', '비고'];

const blank = v => v == null || String(v).trim() === '';
const str = v => String(v ?? '').trim();

/** 금액 표기에서 숫자만 남깁니다 — `원`, `₩`, 쉼표, 공백(일반·NBSP)을 허용합니다. */
const CURRENCY_NOISE = /[\s\u00A0\u202F]/g;

/**
 * 금액 파서.
 *  - 빈 칸은 `null`(기록 없음) — 0 과 구분합니다.
 *  - 숫자 또는 `39,599` · `39,599원` · `₩39,599` · ` 1,234 ` 같은 문자열을 받습니다.
 *  - 그 밖의 문자열은 `INVALID_AMOUNT` 로 던져 **조용히 0 이 되지 않게** 합니다.
 */
function amount(v) {
  if (blank(v)) return null;
  if (typeof v === 'number') {
    if (!Number.isFinite(v) || Math.abs(v) > Number.MAX_SAFE_INTEGER) throw Error('INVALID_AMOUNT');
    return v;
  }
  const text = str(v)
    .replace(CURRENCY_NOISE, '')
    .replace(/^[₩￦]/, '')
    .replace(/원$/, '')
    .replaceAll(',', '');
  if (!/^-?\d+(?:\.\d+)?$/.test(text)) throw Error('INVALID_AMOUNT');
  const n = Number(text);
  if (!Number.isFinite(n) || Math.abs(n) > Number.MAX_SAFE_INTEGER) throw Error('INVALID_AMOUNT');
  return n;
}

function date(v) {
  const m = str(v).match(/^(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})\.?$/);
  if (!m) throw Error('INVALID_DATE');
  const [y, mo, d] = m.slice(1).map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) throw Error('INVALID_DATE');
  return t.toISOString().slice(0, 10);
}

const legacyGroups = [['beauty', 10, 14], ['living', 18, 22], ['parenting', 26, 28], ['other', 33, 37]];

/** 금액 사유 개수 → 상태. 값을 못 읽었는데 0 처럼 보이지 않게 하는 표기입니다. */
function amountStatusOf(records, invalidAmounts) {
  if (!invalidAmounts) return records.length ? 'recorded' : 'empty';
  return records.length ? 'partial' : 'error';
}

/** 2026 기록(월별 행). 읽지 못한 금액은 사유 코드로 남기고 0 으로 채우지 않습니다. */
export function normalizeLegacy(rows) {
  if (!Array.isArray(rows) || rows.length < 38) throw Error('INVALID_LEGACY_RANGE');
  const records = [];
  const issues = [];
  for (const [group, start, end] of legacyGroups) {
    for (let r = start; r <= end; r++) {
      const row = rows[r - 1] ?? [];
      const label = str(row[1]);
      if (!label) {
        issues.push({ code: 'MISSING_LABEL', row: r });
        continue;
      }
      for (let m = 1; m <= 12; m++) {
        try {
          const value = amount(row[m + 2]);
          records.push({
            row: r,
            group,
            label,
            period: `2026-${String(m).padStart(2, '0')}`,
            recordedAmount: value,
            employment: r === 35,
            verification: 'unverified',
            freshness: 'unknown',
            netIncome: null,
            recurring: null
          });
        } catch (e) {
          issues.push({ code: e.message, row: r, month: m });
        }
      }
    }
  }
  const invalidAmounts = issues.filter(issue => issue.code === 'INVALID_AMOUNT').length;
  return {
    year: 2026,
    records,
    issues,
    coverage: issues.length ? 'partial' : 'recorded_unverified',
    amountStatus: amountStatusOf(records, invalidAmounts),
    invalidAmounts,
    netIncome: null,
    recurringIncome: null
  };
}

/** 2027 원장. 헤더 행(130행) 기준. */
export function normalizeLedger(rows, { now = Date.now() } = {}) {
  if (!Array.isArray(rows) || !HEADERS.every((h, i) => str(rows[129]?.[i]) === h)) throw Error('HEADER_MISMATCH');
  if (!Number.isFinite(now)) throw Error('INVALID_CLOCK');
  const today = new Date(now + 32400000).toISOString().slice(0, 10);
  const records = [];
  const issues = [];
  const seen = new Map();
  for (let i = 130; i < rows.length; i++) {
    const row = rows[i] ?? [];
    if (row.slice(0, 7).every(blank)) continue;
    try {
      const day = date(row[0]);
      const source = str(row[1]);
      const kind = str(row[2]);
      const state = str(row[4]);
      const value = amount(row[3]);
      if (!day.startsWith('2027-')) throw Error('WRONG_YEAR');
      if (!SOURCES.includes(source) || !KINDS.includes(kind) || !STATES.includes(state)) throw Error('INVALID_ENUM');
      if (value === null || value < 0) throw Error('INVALID_AMOUNT');
      if (kind === '공통고정비' && source !== '공통') throw Error('INVALID_COMMON_COST');
      if (source === '공통' && kind !== '공통고정비') throw Error('INVALID_COMMON_SOURCE');
      if (source === '근로' && kind !== '매출') throw Error('INVALID_EMPLOYMENT_KIND');
      if (day > today && state !== '예상') throw Error('FUTURE_ACTUAL');
      const record = { row: i + 1, day, period: day.slice(0, 7), source, kind, state, amount: value };
      const key = JSON.stringify([day, source, kind, state, value, str(row[5]), str(row[6])]);
      if (!seen.has(key)) seen.set(key, []);
      seen.get(key).push(record);
    } catch (e) {
      issues.push({ row: i + 1, code: e.message });
    }
  }
  for (const group of seen.values()) {
    if (group.length > 1) {
      issues.push({ code: 'AMBIGUOUS_DUPLICATE', rows: group.map(r => r.row) });
      continue;
    }
    records.push(group[0]);
  }
  const invalidAmounts = issues.filter(issue => issue.code === 'INVALID_AMOUNT').length;
  return {
    year: 2027,
    records,
    issues,
    coverage: issues.length ? 'partial' : records.length ? 'recorded' : 'not_registered',
    amountStatus: amountStatusOf(records, invalidAmounts),
    invalidAmounts,
    fullRangeVerified: false
  };
}

export function summarizeLedger(ledger) {
  const groups = new Map();
  for (const r of ledger.records) {
    const key = `${r.period}|${r.state}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  return [...groups.values()].map(rs => {
    const sum = fn => rs.filter(fn).reduce((s, r) => s + r.amount, 0);
    const revenue = sum(r => r.kind === '매출' && r.source !== '근로');
    const directCost = sum(r => r.kind === '직접비');
    const commonCost = sum(r => r.kind === '공통고정비');
    return {
      period: rs[0].period,
      state: rs[0].state,
      observedNonEmploymentRevenue: revenue,
      observedEmploymentIncome: sum(r => r.source === '근로'),
      observedDirectCost: directCost,
      observedCommonCost: commonCost,
      observedBalance: revenue - directCost - commonCost,
      netIncome: null,
      complete: false,
      recordCount: rs.length
    };
  });
}

export function buildRevenueReport({ legacyRows = null, ledgerRows = null, crmReport = null, now = Date.now() } = {}) {
  const legacy = legacyRows === null ? null : normalizeLegacy(legacyRows);
  const ledger = ledgerRows === null ? null : normalizeLedger(ledgerRows, { now });
  return {
    schemaVersion: SCHEMA_VERSION,
    mode: 'local_prototype',
    year2025: 'not_available',
    legacy,
    ledger,
    monthly: ledger ? summarizeLedger(ledger) : [],
    crmComparison: {
      available: crmReport !== null,
      includedInTotals: false,
      status: crmReport === null ? 'not_loaded' : 'mapping_required'
    },
    metrics: {
      independentIncome: null,
      recurringIncome: null,
      netIncome: null,
      goalAchievement: null,
      hourlyProfit: null
    },
    publicExportAuthorized: false,
    persistentStorage: false
  };
}
