/**
 * INVESTMENT-CENTER v3.2 | 무료 시세·공시·뉴스 어댑터 테스트
 *
 * 응답 모양은 2026-12-04 서버측 실측에서 확인한 형식을 합성 값으로 재현한다.
 */
import assert from 'node:assert/strict';
import {
  BROWSER_DIRECT,
  DELAY,
  SOURCE,
  attachImpact,
  createFreeQuoteFetcher,
  describeQuote,
  googleNewsUrl,
  mergeFeed,
  naverQuoteUrl,
  parseDartDisclosures,
  parseGoogleNewsRss,
  parseNaverQuotes,
  parseYahooChart
} from '../../integration/investment-center/v32/feeds.mjs';

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log('PASS', name);
}

const NAVER = {
  pollingInterval: 7000,
  datas: [{
    itemCode: '000001',
    stockName: '테스트전자',
    closePrice: '12,000',
    compareToPreviousClosePrice: '-500',
    fluctuationsRatio: '-4.00',
    localTradedAt: '2026-12-04T17:42:38.682536+09:00',
    marketStatus: { code: 'OPEN', text: '운영.Trading' },
    stockExchangeType: { nameKor: '코스피', delayTime: 0 }
  }]
};

const YAHOO = {
  chart: {
    result: [{
      meta: {
        currency: 'KRW',
        symbol: '000001.KS',
        exchangeName: 'KSC',
        fullExchangeName: 'KSE',
        regularMarketPrice: 12100,
        regularMarketChangePercent: -3.2,
        regularMarketTime: 1796365810,
        marketState: 'REGULAR'
      }
    }]
  }
};

const DART_HTML = `
<table><tbody>
<tr><td>1</td><td class="tL"><span class="tagCom_kospi">유</span>
<a href="javascript:openCorpInfoNew('00164742','winCorpInfo','/dsae001/selectPopup.ax');">테스트전자</a></td>
<td class="tL"><a href="/dsaf001/main.do?rcpNo=20261204000001" id="r_20261204000001">주요사항보고서(자기주식처분결정)</a></td>
<td class="tL">테스트전자</td><td>2026.12.04</td><td></td></tr>
<tr><td>2</td><td class="tL">테스트전자</td>
<td class="tL"><a href="/dsaf001/main.do?rcpNo=20261203000002">사업보고서 (2025.12)</a></td>
<td class="tL">테스트전자</td><td>2026.12.03</td><td>연</td></tr>
</tbody></table>`;

const RSS = `<?xml version="1.0" encoding="UTF-8"?><rss><channel>
<item><title>테스트전자 신규 공장 착공 - 테스트일보</title><link>https://news.example/1</link><pubDate>Fri, 04 Dec 2026 05:28:36 GMT</pubDate><source url="https://news.example">테스트일보</source></item>
<item><title>테스트전자 신규 공장 착공 - 다른매체</title><link>https://news.example/2</link><pubDate>Fri, 04 Dec 2026 05:10:00 GMT</pubDate></item>
<item><title>[광고] 테스트전자 급등주 추천 리딩방</title><link>https://news.example/3</link><pubDate>Fri, 04 Dec 2026 04:00:00 GMT</pubDate></item>
<item><title>무관한 업종 뉴스 - 제3매체</title><link>https://news.example/4</link><pubDate>Fri, 04 Dec 2026 03:00:00 GMT</pubDate></item>
</channel></rss>`;

test('네이버 폴링 응답 파싱 — 가격·등락·기준시각·지연', () => {
  const { quotes, errors } = parseNaverQuotes(NAVER);
  assert.equal(errors.length, 0);
  assert.equal(quotes[0].ticker, '000001');
  assert.equal(quotes[0].price, 12000);
  assert.equal(quotes[0].change, -500);
  assert.equal(quotes[0].changeRate, -4);
  assert.equal(quotes[0].delay, DELAY.REALTIME);
  assert.equal(quotes[0].asOf, '2026-12-04T08:42:38.682Z');
  assert.equal(quotes[0].source, SOURCE.NAVER);
});

test('네이버 — 가격이 없으면 시세를 만들지 않고 오류로 남긴다', () => {
  const { quotes, errors } = parseNaverQuotes({ datas: [{ itemCode: '000009', closePrice: '-' }] });
  assert.equal(quotes.length, 0);
  assert.equal(errors[0].code, 'PRICE_MISSING');
});

test('야후 차트 파싱', () => {
  const { quote, error } = parseYahooChart(YAHOO);
  assert.equal(error, null);
  assert.equal(quote.price, 12100);
  assert.equal(quote.ticker, '000001');
  assert.equal(quote.delay, DELAY.UNKNOWN);
  assert.equal(quote.asOf, '2026-12-04T06:30:10.000Z');
});

test('야후 — 결과가 없으면 오류', () => {
  const { quote, error } = parseYahooChart({ chart: { result: [], error: { description: 'Not Found' } } });
  assert.equal(quote, null);
  assert.equal(error, 'Not Found');
});

test('시세 조회 — 1순위 실패 시 2순위로 넘어간다', async () => {
  const calls = [];
  const request = async url => {
    calls.push(url);
    if (url.includes('naver')) throw new Error('NAVER_BLOCKED');
    return YAHOO;
  };
  const fetcher = createFreeQuoteFetcher({ request, clock: () => Date.parse('2026-12-04T09:00:00Z') });
  const quote = await fetcher.fetchQuote('000001');
  assert.equal(quote.price, 12100);
  assert.equal(quote.source, SOURCE.YAHOO);
  assert.equal(calls.length, 2);
  assert.ok(fetcher.attempts().some(attempt => attempt.ok === false));
});

test('시세 조회 — 종목 코드가 6자리가 아니면 거부', async () => {
  const fetcher = createFreeQuoteFetcher({ request: async () => YAHOO });
  await assert.rejects(() => fetcher.fetchQuote('5930'), /TICKER_INVALID/);
});

test('네이버 요청 URL 은 코드를 쉼표로 묶는다', () => {
  assert.match(naverQuoteUrl(['000001', '000002']), /000001,000002$/);
});

test('시세 한 줄 표시 — 출처·기준시각·지연 문구', () => {
  const { quotes } = parseNaverQuotes(NAVER);
  const line = describeQuote(quotes[0]);
  assert.equal(line.text, '12,000원 (-4%)');
  assert.equal(line.asOf, '2026-12-04 17:42 KST');
  assert.match(line.note, /매매 신호로 쓰지 않음|거래소 기준가/);
});

test('DART 공시 HTML 파싱 — 보고서명·접수번호·원문 링크', () => {
  const items = parseDartDisclosures(DART_HTML);
  assert.equal(items.length, 2);
  assert.equal(items[0].rceptNo, '20261204000001');
  assert.equal(items[0].reportName, '주요사항보고서(자기주식처분결정)');
  assert.equal(items[0].submittedAt, '2026-12-04T00:00:00+09:00');
  assert.equal(items[0].url, 'https://dart.fss.or.kr/dsaf001/main.do?rcpNo=20261204000001');
  assert.equal(items[0].certainty, 'fact');
});

test('구글뉴스 RSS 파싱 — 제목·출처·시각', () => {
  const items = parseGoogleNewsRss(RSS);
  assert.equal(items.length, 4);
  assert.equal(items[0].title, '테스트전자 신규 공장 착공');
  assert.equal(items[0].outlet, '테스트일보');
  assert.equal(items[0].publishedAt, '2026-12-04T05:28:36.000Z');
});

test('뉴스 검색 URL — 키워드 인코딩', () => {
  const url = googleNewsUrl('테스트전자');
  assert.match(url, /^https:\/\/news\.google\.com\/rss\/search\?/);
  assert.match(url, /hl=ko/);
  assert.match(url, /ceid=KR%3Ako/);
});

test('공시·뉴스 묶기 — 중복·광고·무관 기사 제거', () => {
  const feed = mergeFeed({
    disclosures: parseDartDisclosures(DART_HTML),
    news: parseGoogleNewsRss(RSS),
    keywords: ['테스트전자']
  });
  assert.equal(feed.counts.disclosures, 2);
  assert.equal(feed.counts.news, 1, '중복 1건·광고 1건·무관 1건 제거');
  assert.ok(feed.rows.every(row => row.kind === 'disclosure' || row.title.includes('테스트전자')));
  assert.equal(feed.counts.droppedAds, 1);
});

test('공시·뉴스 — 확인된 사실과 추정을 구분', () => {
  const feed = mergeFeed({ disclosures: parseDartDisclosures(DART_HTML), keywords: ['테스트전자'] });
  assert.equal(feed.rows[0].certainty, 'fact');
  assert.equal(feed.rows[0].impact, null);
  const withImpact = attachImpact(feed.rows[0], { text: '자사주 소각은 주당가치에 긍정적일 수 있음' });
  assert.equal(withImpact.impactSource, 'inference');
});

test('브라우저 직접 호출 불가 사실을 값으로 남긴다', () => {
  assert.equal(BROWSER_DIRECT.allowed, false);
  assert.equal(BROWSER_DIRECT.delivery, 'worker_to_private_store');
  assert.ok(BROWSER_DIRECT.evidence.length >= 3);
  assert.ok(BROWSER_DIRECT.alternativesRejected.length >= 1);
});

console.log(`V32-FEEDS: ALL ${count} TEST GROUPS PASSED`);
