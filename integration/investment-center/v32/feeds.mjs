/**
 * INVESTMENT-CENTER v3.2 | 무료 시세 · 공시 · 뉴스 어댑터 (§4 · §3③)
 *
 * 실측 결론(2026-12-04, 서버측 확인)
 *  - 네이버 금융 폴링 API: 키 없이 200, 국내 종목 다건 조회 가능. **브라우저 직접 호출은 CORS 로 403**.
 *  - 야후 파이낸스 차트 API: 키 없이 200. 응답에 `Access-Control-Allow-Origin` 이 없어 **브라우저 직접 호출 불가**.
 *  - DART 공시검색(`detailSearch.ax`): 키 없이 POST 로 목록 HTML 수신 가능(서버측).
 *  - 구글뉴스 RSS: 키 없이 서버측 200, 종목명 검색 결과 파싱 가능.
 *  → 그래서 어댑터는 **서버(워커)에서 실행**하고, 화면은 저장된 값만 읽습니다.
 *    (운영 중인 경로: 워커가 읽어 비공개 저장소에 쓰고 화면은 그것만 읽기)
 *
 * 이 모듈은 네트워크를 직접 호출하지 않습니다. 호출자가 `request(url, init)` 를 주면 그것만 씁니다.
 * 값이 없으면 `null` 이며 임의 시세를 만들지 않습니다(§4).
 */

export const SOURCE = Object.freeze({
  NAVER: 'naver_finance',
  YAHOO: 'yahoo_finance',
  DART: 'dart',
  GOOGLE_NEWS: 'google_news_rss'
});

export const DELAY = Object.freeze({
  REALTIME: 'realtime',
  DELAYED: 'delayed',
  CLOSE: 'close',
  UNKNOWN: 'unknown'
});

export const FEED_URL = Object.freeze({
  naverPolling: 'https://polling.finance.naver.com/api/realtime/domestic/stock/',
  yahooChart: 'https://query1.finance.yahoo.com/v8/finance/chart/',
  dartSearch: 'https://dart.fss.or.kr/dsab007/detailSearch.ax',
  googleNews: 'https://news.google.com/rss/search'
});

/**
 * 브라우저(정적 페이지)에서의 직접 호출 가능 여부 — 실측 결과.
 * 화면이 "왜 워커를 거치는지" 를 스스로 설명할 수 있게 값으로 둡니다.
 */
export const BROWSER_DIRECT = Object.freeze({
  allowed: false,
  measuredAt: '2026-12-04T08:41:00Z',
  evidence: [
    { source: SOURCE.NAVER, observed: 'Origin 헤더를 붙이면 403 Invalid CORS request', header: 'Access-Control-Allow-Origin 없음' },
    { source: SOURCE.YAHOO, observed: '200 이지만 ACAO 헤더 없음', header: 'Access-Control-Allow-Origin 없음' },
    { source: SOURCE.DART, observed: 'POST 검색은 서버측 200', header: 'ACAO 없음' },
    { source: SOURCE.GOOGLE_NEWS, observed: 'RSS 302 → 200(서버측)', header: 'ACAO 없음' }
  ],
  delivery: 'worker_to_private_store',
  alternativesRejected: [
    { name: 'allorigins', result: '500' },
    { name: 'codetabs', result: '522' }
  ]
});

const NUMBER = value => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const text = value.replace(/[,\s₩원]/g, '');
  if (text === '' || text === '-' || text === 'N/A') return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
};

function asOfOf(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    const ms = value > 1e12 ? value : value * 1000;
    const parsed = new Date(ms);
    return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
  }
  const parsed = new Date(String(value));
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
}

function delayOf({ delayMinutes = null, marketStatus = null }) {
  if (Number.isFinite(delayMinutes) && delayMinutes > 0) return DELAY.DELAYED;
  if (delayMinutes === 0) return DELAY.REALTIME;
  if (marketStatus && /CLOSE|CLOSED|장마감/i.test(String(marketStatus))) return DELAY.CLOSE;
  return DELAY.UNKNOWN;
}

/* ------------------------------------------------------------------ *
 * 시세 — 네이버(1순위) / 야후(대체)
 * ------------------------------------------------------------------ */

export function naverQuoteUrl(tickers) {
  const codes = (Array.isArray(tickers) ? tickers : [tickers]).map(String).filter(Boolean);
  return `${FEED_URL.naverPolling}${codes.join(',')}`;
}

/** 네이버 폴링 응답 → 시세 배열. 필드가 비면 null 로 둡니다. */
export function parseNaverQuotes(payload) {
  const datas = Array.isArray(payload?.datas) ? payload.datas : [];
  const quotes = [];
  const errors = [];
  for (const item of datas) {
    const ticker = String(item?.itemCode ?? '').trim();
    const price = NUMBER(item?.closePrice);
    if (!ticker) { errors.push({ code: 'TICKER_MISSING' }); continue; }
    if (price === null) { errors.push({ code: 'PRICE_MISSING', ticker }); continue; }
    const delayMinutes = NUMBER(item?.stockExchangeType?.delayTime);
    const marketStatus = item?.marketStatus?.code ?? null;
    quotes.push({
      ticker,
      name: item?.stockName ?? null,
      price,
      change: NUMBER(item?.compareToPreviousClosePrice),
      changeRate: NUMBER(item?.fluctuationsRatio),
      currency: 'KRW',
      exchange: item?.stockExchangeType?.nameKor ?? null,
      asOf: asOfOf(item?.localTradedAt ?? null),
      marketStatus,
      delay: delayOf({ delayMinutes, marketStatus }),
      delayMinutes: Number.isFinite(delayMinutes) ? delayMinutes : null,
      source: SOURCE.NAVER,
      synthetic: false
    });
  }
  return { quotes, errors };
}

export function yahooQuoteUrl(ticker, { exchange = 'KS' } = {}) {
  return `${FEED_URL.yahooChart}${ticker}.${exchange}?range=1d&interval=1d`;
}

export function parseYahooChart(payload) {
  const result = payload?.chart?.result?.[0];
  if (!result) {
    return { quote: null, error: payload?.chart?.error?.description ?? 'YAHOO_NO_RESULT' };
  }
  const meta = result.meta ?? {};
  const price = NUMBER(meta.regularMarketPrice);
  if (price === null) return { quote: null, error: 'YAHOO_PRICE_MISSING' };
  return {
    quote: {
      ticker: String(meta.symbol ?? '').split('.')[0] || null,
      name: meta.shortName ?? meta.longName ?? null,
      price,
      change: NUMBER(meta.regularMarketChange),
      changeRate: NUMBER(meta.regularMarketChangePercent),
      currency: meta.currency ?? null,
      exchange: meta.fullExchangeName ?? meta.exchangeName ?? null,
      asOf: asOfOf(meta.regularMarketTime ?? null),
      marketStatus: meta.marketState ?? null,
      delay: DELAY.UNKNOWN,
      delayMinutes: null,
      source: SOURCE.YAHOO,
      synthetic: false
    },
    error: null
  };
}

/**
 * 무료 시세 조회기 — 1순위 실패 시 2순위로 넘어갑니다.
 * `request(url, init)` 는 서버측 구현이어야 합니다(브라우저 CORS 불가).
 */
export function createFreeQuoteFetcher({ request, clock = () => Date.now(), order = [SOURCE.NAVER, SOURCE.YAHOO] } = {}) {
  if (typeof request !== 'function') throw new Error('REQUEST_REQUIRED');
  const attempts = [];

  async function fetchNaver(ticker) {
    const response = await request(naverQuoteUrl([ticker]), {
      headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://finance.naver.com/' }
    });
    const body = typeof response === 'string' ? JSON.parse(response) : response;
    const { quotes, errors } = parseNaverQuotes(body);
    const quote = quotes.find(entry => entry.ticker === ticker) ?? quotes[0] ?? null;
    if (!quote) throw new Error(errors[0]?.code ?? 'NAVER_EMPTY');
    return quote;
  }

  async function fetchYahoo(ticker) {
    const response = await request(yahooQuoteUrl(ticker), { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const body = typeof response === 'string' ? JSON.parse(response) : response;
    const { quote, error } = parseYahooChart(body);
    if (!quote) throw new Error(error ?? 'YAHOO_EMPTY');
    return { ...quote, ticker };
  }

  const handlers = { [SOURCE.NAVER]: fetchNaver, [SOURCE.YAHOO]: fetchYahoo };

  async function fetchQuote(ticker) {
    const code = String(ticker ?? '').trim();
    if (!/^\d{6}$/.test(code)) throw new Error('TICKER_INVALID');
    let lastError = null;
    for (const source of order) {
      const handler = handlers[source];
      if (!handler) continue;
      try {
        const quote = await handler(code);
        attempts.push({ ticker: code, source, ok: true, at: new Date(clock()).toISOString() });
        return quote;
      } catch (error) {
        lastError = error;
        attempts.push({ ticker: code, source, ok: false, at: new Date(clock()).toISOString(), error: String(error?.message ?? error) });
      }
    }
    throw lastError ?? new Error('QUOTE_UNAVAILABLE');
  }

  /** 여러 종목 — 실패한 종목은 errors 로 남기고 성공분만 돌려줍니다. */
  async function fetchMany(tickers) {
    const unique = [...new Set((tickers ?? []).map(String).filter(Boolean))];
    const quotes = [];
    const errors = [];
    for (const ticker of unique) {
      try {
        quotes.push(await fetchQuote(ticker));
      } catch (error) {
        errors.push({ ticker, error: String(error?.message ?? error) });
      }
    }
    return { quotes, errors };
  }

  return Object.freeze({
    fetchQuote,
    fetchMany,
    attempts: () => attempts.map(entry => ({ ...entry })),
    describe: () => ({
      order: [...order],
      browserDirect: BROWSER_DIRECT.allowed,
      freeOnly: true,
      loginRequired: false
    })
  });
}

/** 시세 한 줄 표시 — 출처·기준시각·지연 여부를 항상 함께 보여 줍니다(§4). */
export function describeQuote(quote) {
  if (!quote || !Number.isFinite(quote.price)) return null;
  const price = new Intl.NumberFormat('ko-KR').format(quote.price);
  const rate = Number.isFinite(quote.changeRate) ? ` (${quote.changeRate > 0 ? '+' : ''}${quote.changeRate}%)` : '';
  const stamp = quote.asOf ? Date.parse(quote.asOf) : NaN;
  // 화면은 한국 시간으로 보여 줍니다(저장 값은 ISO/UTC 그대로).
  const when = Number.isFinite(stamp)
    ? `${new Date(stamp + 9 * 3600000).toISOString().slice(0, 16).replace('T', ' ')} KST`
    : '기준시각 미확인';
  return {
    text: `${price}원${rate}`,
    asOf: when,
    source: quote.source,
    delay: quote.delay,
    note: quote.delay === DELAY.REALTIME ? '거래소 기준가' : '지연 시세 — 매매 신호로 쓰지 않음'
  };
}

/* ------------------------------------------------------------------ *
 * 공시 — DART 검색(무키)
 * ------------------------------------------------------------------ */

export function dartSearchRequest(companyName) {
  const body = new URLSearchParams();
  body.set('option', 'corp');
  body.set('textCrpNm', companyName);
  body.set('textCrpNm2', companyName);
  body.set('currentPage', '1');
  body.set('maxResults', '15');
  body.set('maxLinks', '10');
  body.set('autoSearch', 'N');
  body.set('autoSearchCorp', 'Y');
  body.set('businessCode', 'all');
  body.set('startDate', '');
  body.set('endDate', '');
  body.set('sort', '');
  body.set('series', '');
  body.set('publicType', 'A001');
  body.set('publicType', 'B001');
  body.set('searchGubun', 'SEARCH');
  body.set('forward', 'search');
  return {
    url: FEED_URL.dartSearch,
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'User-Agent': 'Mozilla/5.0',
        Referer: 'https://dart.fss.or.kr/dsab007/main.do',
        'X-Requested-With': 'XMLHttpRequest'
      },
      body: body.toString()
    }
  };
}

function stripTags(html) {
  return String(html ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/** DART 검색 결과 HTML 조각 → 공시 목록. */
export function parseDartDisclosures(html) {
  const rows = String(html ?? '').match(/<tr[\s\S]*?<\/tr>/g) ?? [];
  const items = [];
  for (const row of rows) {
    const link = row.match(/<a[^>]+href="([^"]*\/dsaf001\/main\.do\?rcpNo=(\d+))"[^>]*>([\s\S]*?)<\/a>/);
    if (!link) continue;
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(match => stripTags(match[1]));
    const dateCell = cells.find(cell => /^\d{4}\.\d{2}\.\d{2}$/.test(cell)) ?? null;
    const corpCell = cells[1] ?? null;
    items.push({
      source: SOURCE.DART,
      rceptNo: link[2],
      reportName: stripTags(link[3]),
      company: corpCell ? corpCell.replace(/^[유코넥스]\s*/, '').replace(/\s+/g, ' ').trim() : null,
      submittedAt: dateCell ? `${dateCell.replace(/\./g, '-')}T00:00:00+09:00` : null,
      url: `https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${link[2]}`,
      certainty: 'fact'
    });
  }
  return items;
}

/** 공시 1건 요청 — 회사명으로 검색합니다. */
export async function fetchDartDisclosures({ request, companyName }) {
  const { url, init } = dartSearchRequest(companyName);
  const response = await request(url, init);
  const html = typeof response === 'string' ? response : String(response?.body ?? '');
  return parseDartDisclosures(html);
}

/* ------------------------------------------------------------------ *
 * 뉴스 — 구글뉴스 RSS(무키)
 * ------------------------------------------------------------------ */

export function googleNewsUrl(keyword, { locale = 'ko', country = 'KR' } = {}) {
  const query = new URLSearchParams({ q: keyword, hl: locale, ceid: `${country}:${locale}` });
  return `${FEED_URL.googleNews}?${query.toString()}`;
}

function rfc822ToIso(value) {
  const stamp = Date.parse(String(value ?? ''));
  return Number.isFinite(stamp) ? new Date(stamp).toISOString() : null;
}

/** 구글뉴스 RSS → 기사 목록. 제목 끝의 ' - 출처' 를 분리합니다. */
export function parseGoogleNewsRss(xml) {
  const items = [];
  for (const chunk of String(xml ?? '').match(/<item>[\s\S]*?<\/item>/g) ?? []) {
    const titleRaw = stripTags((chunk.match(/<title>([\s\S]*?)<\/title>/) ?? [])[1] ?? '');
    const link = ((chunk.match(/<link>([\s\S]*?)<\/link>/) ?? [])[1] ?? '').trim();
    const published = ((chunk.match(/<pubDate>([\s\S]*?)<\/pubDate>/) ?? [])[1] ?? '').trim();
    const sourceTag = (chunk.match(/<source[^>]*>([\s\S]*?)<\/source>/) ?? [])[1] ?? null;
    if (!titleRaw) continue;
    const split = titleRaw.match(/^(.*)\s-\s([^-]{2,40})$/);
    const title = (split ? split[1] : titleRaw).trim();
    const sourceName = sourceTag ? stripTags(sourceTag) : (split ? split[2].trim() : null);
    items.push({
      source: SOURCE.GOOGLE_NEWS,
      title,
      outlet: sourceName,
      publishedAt: rfc822ToIso(published),
      url: link || null,
      certainty: 'fact'
    });
  }
  return items;
}

/* ------------------------------------------------------------------ *
 * 묶기 — 중복·광고 제거 + 관련성
 * ------------------------------------------------------------------ */

const AD_PATTERN = /(광고|프로모션|이벤트|쿠폰|할인|리딩방|무료\s*체험|수익\s*보장|급등주\s*추천)/;

export function normalizeHeadline(title) {
  return String(title ?? '')
    .toLowerCase()
    .replace(/\[[^\]]*\]|【[^】]*】|\([^)]*\)/g, ' ')
    .replace(/[^0-9a-z가-힣]/g, '');
}

/**
 * 보유·관심 종목에 관련된 것만 남기고, 같은 사건의 중복 기사를 합칩니다(§3③).
 * @param {object} input
 * @param {Array} input.disclosures
 * @param {Array} input.news
 * @param {string[]} input.keywords   종목명·코드 등 관련 키워드
 * @param {number} [input.limit]
 */
export function mergeFeed({ disclosures = [], news = [], keywords = [], limit = 30 } = {}) {
  const normalizedKeywords = keywords.map(keyword => String(keyword).trim()).filter(Boolean);
  const matches = text => normalizedKeywords.filter(keyword => String(text ?? '').includes(keyword));

  const seen = new Set();
  const rows = [];

  for (const item of disclosures) {
    const haystack = `${item.company ?? ''} ${item.reportName ?? ''}`;
    const hit = matches(haystack);
    if (normalizedKeywords.length > 0 && hit.length === 0) continue;
    const key = `dart:${item.rceptNo ?? normalizeHeadline(item.reportName)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({
      kind: 'disclosure',
      title: item.reportName,
      outlet: 'DART',
      publishedAt: item.submittedAt,
      url: item.url,
      matched: hit,
      certainty: 'fact',
      impact: null,
      impactSource: 'none',
      source: SOURCE.DART
    });
  }

  const sortedNews = [...news].sort((a, b) => String(b.publishedAt ?? '').localeCompare(String(a.publishedAt ?? '')));
  for (const item of sortedNews) {
    if (AD_PATTERN.test(`${item.title ?? ''} ${item.outlet ?? ''}`)) continue;
    const hit = matches(item.title);
    if (normalizedKeywords.length > 0 && hit.length === 0) continue;
    const key = `news:${normalizeHeadline(item.title)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({
      kind: 'news',
      title: item.title,
      outlet: item.outlet,
      publishedAt: item.publishedAt,
      url: item.url,
      matched: hit,
      certainty: 'fact',
      impact: null,
      impactSource: 'none',
      source: SOURCE.GOOGLE_NEWS
    });
    if (rows.length >= limit) break;
  }

  return {
    rows: rows.slice(0, limit),
    counts: {
      disclosures: rows.filter(row => row.kind === 'disclosure').length,
      news: rows.filter(row => row.kind === 'news').length,
      droppedAds: news.filter(item => AD_PATTERN.test(`${item.title ?? ''} ${item.outlet ?? ''}`)).length
    },
    distinction: '제목·출처·시각은 확인된 사실(certainty=fact). 영향 한 줄은 impactSource=inference 일 때만 AI 추정.'
  };
}

/** AI 가 쓴 영향 한 줄을 붙입니다. 추정임을 값으로 구분합니다(§3③). */
export function attachImpact(row, { text, source = 'inference' } = {}) {
  if (!row) return row;
  const impact = typeof text === 'string' && text.trim() ? text.trim() : null;
  return { ...row, impact, impactSource: impact === null ? 'none' : source };
}
