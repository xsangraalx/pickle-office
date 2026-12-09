const layouts = Object.freeze({
  product: {tab:'1. 제품', blocks:[
    ['C','C',['channel'],['채널']],
    ['F','H',['draft','due','report'],['작성','마감','보고']],
    ['J','K',['platform','entity'],['체험단','제품명']]
  ]},
  visit: {tab:'2. 방문', blocks:[
    ['C','C',['channel'],['채널']],
    ['E','J',['visit','due','draft','report','platform','entity'],['방문','마감','작성','보고일','체험단','업체명']]
  ]}
});
const FIRST = 4;
const DEFAULT_LAST = 504;
const str = x => typeof x === 'string' ? x.trim() : '';
const rowHasValue = row => row.some(v => v != null && v !== '' &&
  (typeof v !== 'string' || Boolean(v.trim())));
const quote = name => "'" + name.replaceAll("'", "''") + "'";
const isoDay = date => date.toISOString().slice(0, 10);
const BAD = () => Error('invalid_review_source');

function target(layout, block, last) {
  const [start, end] = block;
  return quote(layout.tab) + '!' + start + FIRST + ':' + end + last;
}

export function createReviewRequest(spreadsheetId, {lastRow = DEFAULT_LAST} = {}) {
  if (!/^[A-Za-z0-9_-]{1,180}$/.test(spreadsheetId ?? '') ||
      !Number.isInteger(lastRow) || lastRow <= FIRST + 1 || lastRow > 2504) throw BAD();
  const ranges = Object.values(layouts).flatMap(l => l.blocks.map(b => target(l, b, lastRow)));
  const query = new URLSearchParams();
  for (const range of ranges) query.append('ranges', range);
  query.set('majorDimension', 'ROWS');
  query.set('valueRenderOption', 'UNFORMATTED_VALUE');
  query.set('dateTimeRenderOption', 'SERIAL_NUMBER');
  query.set('fields', 'spreadsheetId,valueRanges(range,majorDimension,values)');
  return Object.freeze({spreadsheetId, lastRow, method: 'GET',
    path: '/v4/spreadsheets/' + spreadsheetId + '/values:batchGet?' + query,
    ranges: Object.freeze(ranges)});
}

function validDay(y, m, d) {
  if (y < 1900 || y > 9999 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? isoDay(date) : null;
}

function sheetDate(value, anchorDate) {
  if (value == null || value === '') return {value: null, state: 'missing'};
  if (typeof value === 'number' && Number.isFinite(value) &&
      value >= 2 && value < 2958466) {
    // Sheets serial is a local civil day; never convert it as a UTC instant to KST.
    return {value: isoDay(new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000)),
      state: 'exact'};
  }
  const timeText = str(value);
  const weekIndex = '일월화수목금토'.indexOf(/\(([일월화수목금토])(?:요일)?\)\s*$/u.exec(timeText)?.[1] ?? '?');
  const matchesWeek = day => day && (weekIndex < 0 || new Date(day + 'T00:00:00Z').getUTCDay() === weekIndex);
  const s = timeText.replace(/\s*\([일월화수목금토](?:요일)?\)\s*$/u, '').trim();
  let m = /^(\d{4})[./-]\s*(\d{1,2})[./-]\s*(\d{1,2})\.?$/u.exec(s) ||
    /^(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일$/u.exec(s);
  if (m) {
    const value = validDay(...m.slice(1).map(Number));
    return matchesWeek(value) ? {value, state: 'exact'} : {value: null, state: 'invalid'};
  }
  m = /^(\d{1,2})[./-]\s*(\d{1,2})\.?$/u.exec(s) ||
    /^(\d{1,2})\s*월\s*(\d{1,2})\s*일$/u.exec(s);
  if (m) {
    // Verified sheet-era anchor may provide a UI hint, never a confirmed due date.
    const anchoredHint = anchorDate ? validDay(Number(anchorDate.slice(0, 4)), ...m.slice(1).map(Number)) : null;
    if (!validDay(2000, ...m.slice(1).map(Number))) return {value: null, state: 'invalid'};
    return {value: null, state: 'year_unknown', monthDay: m.slice(1).map(Number),
      ...(matchesWeek(anchoredHint) ? {anchoredHint} : {}),
      ...(weekIndex >= 0 ? {weekday: weekIndex} : {}),};
  }
  return {value: null, state: 'invalid'};
}

const acceptedRange = value => typeof value === 'string' ? value.replace(/^'([^']+)'!/u, '$1!') : '';
const requiredString = value => {
  if (!str(value) || str(value).length > 350) throw BAD();
  return str(value);
};
const optionalString = value => value == null || value === '' ? '' : requiredString(value);
function allowedHeaders(header, expected) {
  if (!Array.isArray(header) || header.length !== expected.length ||
      expected.some((label, index) => str(header[index]) !== label)) throw BAD();
}
function completeField(field, finalStatuses, asOfKstDate) {
  if (typeof field === 'string' && finalStatuses.includes(str(field))) return true;
  if (!asOfKstDate) return false;
  const date = sheetDate(field);
  return date.state === 'exact' && date.value <= asOfKstDate;
}
function stableMark(input) {
  // No mutable status in identity. Use the meaningful tuple itself as the key to avoid
  // hashing collisions. Marks are session-only and are not transmitted or logged.
  return 'review:v1:' + JSON.stringify(input);
}

export function parseReviewResponse(response, request, contract) {
  const draftFinal = contract?.finalDraft ?? ['완료'];
  const reportFinal = contract?.finalReport ?? ['완료'];
  if (!response || response.spreadsheetId !== request.spreadsheetId ||
      !Array.isArray(response.valueRanges) || response.valueRanges.length !== request.ranges.length ||
      !Array.isArray(draftFinal) || !Array.isArray(reportFinal) ||
      [...draftFinal, ...reportFinal].some(s => !s || ['원고 완료', '사진 완료'].includes(s)) ||
      !contract?.tabIds) throw BAD();
  const anchor = contract.verifiedSheetDate;
  const asOfKstDate = contract.asOfKstDate;
  for (const date of [anchor, asOfKstDate]) {
    if (date != null && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || sheetDate(date).value !== date)) throw BAD();
  }
  const groups = [];
  for (const [kind, layout] of Object.entries(layouts)) {
    const tabId = contract.tabIds[kind];
    if (!Number.isSafeInteger(tabId) || tabId < 0 || groups.some(g => g.tabId === tabId)) throw BAD();
    const fieldsByRow = new Map();
    for (const block of layout.blocks) {
      const [, , fields, headers] = block;
      const matches = response.valueRanges.filter(range =>
        acceptedRange(range?.range) === acceptedRange(target(layout, block, request.lastRow)));
      if (matches.length !== 1) throw BAD();
      const range = matches[0];
      if (range.majorDimension !== 'ROWS' || !Array.isArray(range.values) ||
          range.values.length < 1 || range.values.length >= request.lastRow - FIRST + 1) throw BAD();
      // The last requested row is a sentinel. A range reaching the bound could be truncated.
      const [header, ...values] = range.values;
      allowedHeaders(header, headers);
      for (let index = 0; index < values.length; index++) {
        const row = values[index];
        if (!Array.isArray(row) || row.length > fields.length ||
            row.some(v => v != null && !['string','number','boolean'].includes(typeof v))) throw BAD();
        if (!rowHasValue(row)) continue;
        const current = fieldsByRow.get(index) ?? {};
        for (let col = 0; col < fields.length; col++) current[fields[col]] = row[col];
        fieldsByRow.set(index, current);
      }
    }
    const entries = [];
    for (const [index, fields] of [...fieldsByRow].sort(([a], [b]) => a - b)) {
      const channel = requiredString(fields.channel);
      const entity = requiredString(fields.entity);
      const platform = optionalString(fields.platform);
      const due = sheetDate(fields.due, anchor);
      const visit = sheetDate(fields.visit, anchor);
      const statusText = value => typeof value === 'number' ? sheetDate(value).value ?? '' : optionalString(value);
      const draft = statusText(fields.draft);
      const report = statusText(fields.report);
      // Keep completed rows long enough to disambiguate persistent local marks of duplicates.
      const complete = completeField(fields.draft, draftFinal, asOfKstDate) &&
        completeField(fields.report, reportFinal, asOfKstDate);
      const identity = stableMark([tabId, channel, entity, platform, due.value, due.monthDay ?? null,
        visit.value, visit.monthDay ?? null]);
      entries.push({kind, tabId, rowNumber: FIRST + 1 + index, channel, platform, entity,
        due, visit, draft, report, complete, identity});
    }
    if (!entries.length && contract.allowEmptyTabs !== true) throw BAD();
    groups.push({tabId, entries});
  }
  const entries = groups.flatMap(group => group.entries);
  const counts = new Map();
  for (const entry of entries) counts.set(entry.identity, (counts.get(entry.identity) ?? 0) + 1);
  return entries.filter(e => !e.complete).map(({identity, complete, ...entry}) => ({
    ...entry, markId: counts.get(identity) > 1 ? identity + ':row:' + entry.rowNumber : identity,
    markRowSensitive: counts.get(identity) > 1
  }));
}

export function createReviewSession({transport, now = Date.now, ttlMs = 300000} = {}) {
  if (typeof transport !== 'function' || !Number.isFinite(ttlMs) || ttlMs < 0) throw BAD();
  let owner = null, generation = 0, workbook = null, saved = null, failure = false, pending = null;
  function clear() { generation++; workbook = null; saved = null; failure = false; pending = null; }
  function setAuth(scope) {
    if (scope !== owner) { owner = scope; clear(); }
  }
  function describe() {
    if (!owner) return {status:'owner_required', rows:null, observedAt:null};
    if (failure) return {status:'refresh_failed', rows:saved?.rows ?? null, observedAt:saved?.observedAt ?? null};
    return saved ? {status:'ready', ...saved} : {status:'not_loaded', rows:null, observedAt:null};
  }
  async function refresh(request, contract, {force = false} = {}) {
    if (!owner) return describe();
    const key = request.path;
    if (workbook !== key) { clear(); workbook = key; }
    if (pending) return pending;
    if (!force && saved && now() - saved.observedAt < ttlMs) return describe();
    const current = generation;
    const operation = (async () => {
      try {
        const raw = await transport(request); // owner-approved existing transport is injected only.
        const observedAt = now();
        const rows = parseReviewResponse(raw, request, contract);
        if (current === generation) {saved = {rows, observedAt}; failure = false;}
      } catch {
        if (current === generation) failure = true;
      } finally {
        // The async boundary below ensures even a synchronous transport throw cannot
        // leave the rejected operation registered as the active request.
        await Promise.resolve();
        if (current === generation) pending = null;
      }
      return current === generation ? describe() : {status:'discarded', rows:null, observedAt:null};
    })();
    pending = operation;
    return operation;
  }
  return Object.freeze({setAuth, read:describe, refresh});
}
