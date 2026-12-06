/**
 * INVESTMENT-CENTER 7-5 | 버핏 보고
 *
 * 버핏(CIO)은 **예약 직원**입니다 — 업무 실행 권한 없이 조회·자문만 합니다(공통 계약).
 * 이 모듈은 보고를 '읽는' 인터페이스만 만듭니다. 보고 내용을 생성하거나 지어내지 않습니다.
 *
 * 보고 종류: 장전 · 장후 · 종목별 · 공시 · 위험 · 주간 · 월간 · 관심종목
 */

export const REPORT_TYPE = Object.freeze({
  PRE_MARKET: 'pre_market',
  POST_MARKET: 'post_market',
  PER_SYMBOL: 'per_symbol',
  DISCLOSURE: 'disclosure',
  RISK: 'risk',
  WEEKLY: 'weekly',
  MONTHLY: 'monthly',
  WATCHLIST: 'watchlist'
});

export const REPORT_LABELS = Object.freeze({
  pre_market: '장전 보고',
  post_market: '장후 보고',
  per_symbol: '종목별 보고',
  disclosure: '공시 보고',
  risk: '위험 보고',
  weekly: '주간 보고',
  monthly: '월간 보고',
  watchlist: '관심종목 보고'
});

const REQUIRED = ['id', 'type', 'title', 'at'];

function validate(report) {
  for (const key of REQUIRED) {
    if (!report?.[key]) throw new Error(`REPORT_${key.toUpperCase()}_REQUIRED`);
  }
  if (!Object.values(REPORT_TYPE).includes(report.type)) throw new Error('REPORT_TYPE_INVALID');
  if (!Number.isFinite(Date.parse(report.at))) throw new Error('REPORT_AT_INVALID');
  return report;
}

/**
 * 보고 저장소 — 내용은 호출자가 넣은 것만. 없으면 목록이 비고 `미연결`.
 * @param {{items?: object[], author?: string, clock?: function}} [options]
 */
export function createReportStore({ items = [], author = 'buffett', clock = () => Date.now() } = {}) {
  const map = new Map();
  const readBy = new Map();

  for (const item of items) {
    const report = validate({
      readAt: null,
      ...item,
      author: item.author ?? author,
      symbol: item.symbol ?? null,
      disclosureSource: item.disclosureSource ?? null
    });
    map.set(report.id, { ...report });
  }

  function list({ type = null, symbol = null, limit = 20, unreadOnly = false } = {}) {
    return [...map.values()]
      .filter(report => (type === null || report.type === type))
      .filter(report => (symbol === null || report.symbol === symbol))
      .filter(report => (unreadOnly ? !readBy.has(report.id) : true))
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
      .slice(0, limit)
      .map(report => ({ ...report, unread: !readBy.has(report.id), typeLabel: REPORT_LABELS[report.type] }));
  }

  function get(id) {
    const report = map.get(String(id));
    return report ? { ...report, unread: !readBy.has(String(id)), typeLabel: REPORT_LABELS[report.type] } : null;
  }

  function markRead(id) {
    if (!map.has(String(id))) return { marked: false, reason: 'REPORT_NOT_FOUND' };
    readBy.set(String(id), new Date(clock()).toISOString());
    return { marked: true, report: get(id) };
  }

  /** 종목별 보고 묶음(7-2 의 '보고서' 열). */
  function bySymbol(symbol) {
    return list({ symbol, limit: 50 });
  }

  function counts() {
    const byType = {};
    for (const type of Object.values(REPORT_TYPE)) byType[type] = 0;
    for (const report of map.values()) byType[report.type] += 1;
    return { total: map.size, unread: [...map.keys()].filter(id => !readBy.has(id)).length, byType };
  }

  return Object.freeze({
    author,
    list,
    get,
    markRead,
    bySymbol,
    counts,
    status: map.size ? 'OK' : 'NOT_CONNECTED'
  });
}

/**
 * '종목 선택 → 버핏 분석 요청' 인터페이스(7-6).
 * 요청을 **기록만** 합니다. 자동 매매·자동 주문은 없습니다.
 */
export function createAnalysisRequestQueue({ clock = () => Date.now(), sink = null } = {}) {
  const requests = [];
  function request({ ticker, name = null, question = '', requester = 'owner' } = {}) {
    if (!ticker) return { status: 'refused', reason: 'TICKER_REQUIRED' };
    const item = {
      id: `req-${requests.length + 1}`,
      ticker: String(ticker),
      name,
      question: String(question),
      requester,
      status: 'requested',
      requestedAt: new Date(clock()).toISOString(),
      executed: false,
      trading: false
    };
    requests.push(item);
    if (typeof sink === 'function') {
      try { sink(item); } catch (error) { item.deliveryError = 'SINK_FAILED'; }
    }
    return item;
  }
  return Object.freeze({
    request,
    list: () => requests.map(item => ({ ...item })),
    tradingEnabled: false
  });
}
