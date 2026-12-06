/**
 * 3탭 화면 모델 테스트 — **합성 데이터만** 씁니다.
 * 실행: node tests/investment-center/three-tabs.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  METRIC,
  TAB,
  TABS,
  buildBanner,
  buildHoldingCards,
  buildMetrics,
  buildThreeTabsView,
  feedBadge,
  formatMoney,
  formatPercent
} from '../../integration/investment-center/three-tabs.mjs';
import { createStockLab } from '../../integration/investment-center/v32/index.mjs';

const buy = {
  id: 'b1',
  ticker: '123456',
  name: '테스트전자',
  side: 'buy',
  date: '2026-12-01',
  quantity: 10,
  price: 10000,
  fee: 15,
  status: 'active',
  createdAt: '2026-12-01T01:00:00.000Z'
};

const sell = {
  id: 's1',
  ticker: '654321',
  name: '테스트화학',
  side: 'buy',
  date: '2026-12-02',
  quantity: 5,
  price: 20000,
  fee: 0,
  status: 'active',
  createdAt: '2026-12-02T01:00:00.000Z'
};

function labFixture() {
  return createStockLab({
    trades: [buy, sell],
    quotes: {
      123456: { ticker: '123456', name: '테스트전자', price: 11000, changeRate: 2.5, asOf: '2026-12-06T06:30:00.000Z', source: 'naver', delay: 'delayed' }
    },
    feed: {
      rows: [
        { kind: 'disclosure', title: '테스트전자 분기보고서', outlet: 'DART', publishedAt: '2026-12-06T05:00:00.000Z', url: 'https://dart.example/1', matched: ['테스트전자'], certainty: 'fact' },
        { kind: 'news', title: '외국인 테스트전자 순매수 확대', outlet: '테스트뉴스', publishedAt: '2026-12-06T04:00:00.000Z', url: 'https://news.example/1', matched: ['테스트전자'], certainty: 'fact' },
        { kind: 'news', title: '테스트화학 영업이익 전망 상향', outlet: '테스트뉴스', publishedAt: '2026-12-06T03:00:00.000Z', url: 'https://news.example/2', matched: ['테스트화학'], certainty: 'fact' }
      ],
      counts: { disclosures: 1, news: 2, droppedAds: 0 },
      distinction: '제목·출처·시각은 확인된 사실(certainty=fact).'
    }
  });
}

test('금액·퍼센트 표기', () => {
  assert.equal(formatMoney(123456789), '1.23억원');
  assert.equal(formatMoney(1234567), '123만원');
  assert.equal(formatMoney(12345), '1만원');
  assert.equal(formatMoney(-25000, { sign: true }), '-3만원');
  assert.equal(formatMoney(null), '—');
  assert.equal(formatPercent(0.0123), '+1.23%');
  assert.equal(formatPercent(-0.0123), '-1.23%');
  assert.equal(formatPercent(null), '—');
});

test('3탭 이름과 순서는 고정', () => {
  assert.deepEqual(TABS.map(tab => tab.id), [TAB.HOLDINGS, TAB.SWING, TAB.FEED]);
  assert.deepEqual(TABS.map(tab => tab.label), ['내 종목', '단타 후보', '공시·뉴스']);
});

test('상단 3지표 — 총 평가액·오늘 손익·실현손익', () => {
  const lab = labFixture();
  const metrics = buildMetrics({ summary: lab.getSummary(), holdings: lab.getHoldings() });
  assert.deepEqual(metrics.map(metric => metric.id), [METRIC.TOTAL_VALUE, METRIC.TODAY_PNL, METRIC.REALIZED_PNL]);
  assert.deepEqual(metrics.map(metric => metric.label), ['총 평가액', '오늘 손익', '실현손익']);

  const byId = Object.fromEntries(metrics.map(metric => [metric.id, metric]));
  // 123456 은 10주 × 11,000, 654321 은 시세가 없어 평가액이 계산되지 않는다.
  assert.equal(byId[METRIC.TOTAL_VALUE].value, null, '일부 시세 없으면 평가액 null');
  assert.match(byId[METRIC.TOTAL_VALUE].note, /시세 미확인 1종목/);
  assert.equal(byId[METRIC.TODAY_PNL].value, null, '일부 시세 없으면 오늘 손익 null');
  assert.equal(byId[METRIC.TODAY_PNL].text, '—');
  assert.equal(byId[METRIC.REALIZED_PNL].value, 0);
});

test('오늘 손익 — 전일 종가 대비 변동으로 계산', () => {
  const holdings = {
    rows: [
      { ticker: '123456', name: '테스트전자', quantity: 10, price: 11000, changeRate: 10, avgCost: 10000, cost: 100000, value: 110000, pnl: 10000, returnRate: 0.1 },
      { ticker: '654321', name: '테스트화학', quantity: 5, price: 22000, changeRate: 10, avgCost: 20000, cost: 100000, value: 110000, pnl: 10000, returnRate: 0.1 }
    ],
    quoteCoverage: { quoted: 2, total: 2, cost: 200000, value: 220000, pnl: 20000, returnRate: 0.1 }
  };
  const summary = { totalValue: 220000, totalCost: 200000, evaluationPnl: 20000, evaluationReturnRate: 0.1, realizedPnl: 0, realizedReturnRate: 0, cumulativeReturnReason: 'CAPITAL_FLOW_UNKNOWN' };
  const metrics = buildMetrics({ summary, holdings });
  const today = metrics.find(metric => metric.id === METRIC.TODAY_PNL);
  // 각 10% 상승: 11,000/1.1=10,000 → 1,000×10주 / 22,000/1.1=20,000 → 2,000×5주 = 20,000
  assert.equal(today.value, 20000);
  assert.equal(today.text, '+2만원');
  assert.equal(today.tone, 'up');
  assert.match(today.note, /전일 종가 대비/);
});

test('종목별 3줄 카드 — ① 이유 ② 평단 위치 ③ 다음 일정', () => {
  const lab = labFixture();
  const cards = buildHoldingCards({ holdings: lab.getHoldings(), feed: lab.getFeed() });
  assert.equal(cards.length, 2);
  const card = cards.find(entry => entry.ticker === '123456');
  assert.deepEqual(card.lines.map(line => line.no), ['①', '②', '③']);
  assert.deepEqual(card.lines.map(line => line.label), ['오늘 움직인 이유', '내 평단 위치', '다음 체크 일정']);
  assert.equal(card.lines[0].text, '테스트전자 분기보고서');
  assert.equal(card.lines[0].detail.badge.label, '공시');
  assert.match(card.lines[1].text, /평단 10,002원 · \+9\.98%/); // 수수료가 평단에 포함된다
  assert.equal(card.lines[2].text, '예정 없음');
  // 시세 없는 종목은 문장을 만들지 않고 '시세 미확인' 으로 남긴다.
  const noQuote = cards.find(entry => entry.ticker === '654321');
  assert.match(noQuote.lines[1].text, /시세 미확인/);
  assert.equal(noQuote.lines[0].text, '테스트화학 영업이익 전망 상향');
});

test('뱃지 — 공시 / 수급 / 업황 / 뉴스', () => {
  assert.equal(feedBadge({ kind: 'disclosure', title: '아무거나' }).label, '공시');
  assert.equal(feedBadge({ kind: 'news', title: '외국인 순매수 확대' }).label, '수급');
  assert.equal(feedBadge({ kind: 'news', title: '영업이익 전망 상향' }).label, '업황');
  assert.equal(feedBadge({ kind: 'news', title: '신제품 공개 행사' }).label, '뉴스');
  assert.equal(feedBadge(null).label, '뉴스');
});

test('단타 후보 탭 — 토글 두 버전과 기준선·주문 없음 안내', () => {
  const view = buildThreeTabsView({
    summary: { totalValue: 0, realizedPnl: null },
    holdings: { rows: [], quoteCoverage: { quoted: 0, total: 0 } },
    feed: null,
    swingItems: null,
    mode: 'swing'
  });
  assert.equal(view.swing.mode, 'swing');
  assert.deepEqual(view.swing.toggle.map(entry => entry.label), ['당일 단타', '1주 스윙']);
  assert.equal(view.swing.toggle[1].active, true);
  assert.equal(view.swing.bands.target, '+5~10%');
  assert.equal(view.swing.bands.stop, '-3~5%');
  assert.equal(view.swing.status, 'NOT_COLLECTED');
  assert.match(view.swing.notice, /주문 기능이 없습니다/);
  assert.match(view.notice, /주문 기능이 없습니다/);
});

test('단타 후보 탭 — 입력이 있으면 두 버전이 각각 판정한다', () => {
  const swingItems = [
    { ticker: '123456', name: '테스트전자', marketCap: 5e12, avgTradeValue20d: 3e10, volumeRatio: 2, ma5: 11000, ma20: 10900, price: 11_100, atrRate: 0.03, profits: [10, 20, 30], dartMaterial: true },
    { ticker: '654321', name: '테스트화학', marketCap: 5e12, avgTradeValue20d: 3e10, volumeRatio: 2, ma5: 22000, ma20: 21900, price: 22_200, atrRate: 0.03, profits: [10, 20, 30], dartMaterial: false }
  ];
  const swing = buildThreeTabsView({ swingItems, mode: 'swing' });
  assert.equal(swing.swing.cards.length, 1);
  assert.equal(swing.swing.cards[0].ticker, '123456');
  assert.match(swing.swing.cards[0].bandText, /목표 .*원 · 손절 .*원/);
  assert.equal(swing.swing.counts.rejected, 1);
});

test('공시·뉴스 탭 — 뱃지와 함께 타임라인', () => {
  const lab = labFixture();
  const view = buildThreeTabsView({ summary: lab.getSummary(), holdings: lab.getHoldings(), feed: lab.getFeed() });
  assert.equal(view.feed.status, 'OK');
  assert.deepEqual(view.feed.rows.map(row => row.badge.label), ['공시', '수급', '업황']);
  assert.equal(view.feed.rows[0].certainty, 'fact');
});

test('오늘 볼 것 배너 — 승인·규칙·빈 장부·시세 미확인을 사실대로', () => {
  const locked = buildBanner({ session: { ownerVerified: false }, status: 'LOCKED', holdings: { rows: [] } });
  assert.equal(locked[0].code, 'OWNER_REQUIRED');
  const rules = buildBanner({ session: { ownerVerified: true }, status: 'RULES_NOT_DEPLOYED', holdings: { rows: [] } });
  assert.equal(rules[0].code, 'RULES_NOT_DEPLOYED');
  const empty = buildBanner({ holdings: { rows: [], quoteCoverage: { quoted: 0, total: 0 } }, opening: 0 });
  assert.equal(empty[0].code, 'EMPTY');
  const gap = buildBanner({
    holdings: { rows: [{ ticker: '123456' }], quoteCoverage: { quoted: 0, total: 1 } },
    feed: { counts: { disclosures: 2, news: 3 } },
    swing: { counts: { picked: 1, safetyExcluded: 1 } }
  });
  assert.ok(gap.some(item => item.code === 'QUOTE_GAP'));
  assert.ok(gap.some(item => item.code === 'FEED'));
  assert.ok(gap.some(item => item.code === 'SWING'));
});

test('빈 보유 종목에는 한 줄 예시를 준다', () => {
  const view = buildThreeTabsView({ summary: {}, holdings: { rows: [], quoteCoverage: { quoted: 0, total: 0 } } });
  assert.ok(view.holdings.empty);
  assert.equal(view.holdings.addLabel, '+ 거래 기록');
  assert.match(view.holdings.empty.example, /삼성전자 400주 7만원 매수/);
});

test('오늘 볼 것 배너 — 칩 3개와 이동 대상, 값이 없으면 숫자를 만들지 않음', () => {
  const empty = buildThreeTabsView({});
  assert.equal(empty.holdings.todayBanner.title, '오늘 볼 것');
  assert.deepEqual(empty.holdings.todayBanner.chips.map(chip => chip.id), ['disclosure', 'day', 'swing']);
  assert.deepEqual(empty.holdings.todayBanner.chips.map(chip => chip.text), ['새 공시', '당일 단타', '1주 스윙']);
  assert.deepEqual(empty.holdings.todayBanner.chips.map(chip => [chip.tab, chip.mode]), [
    ['feed', null],
    ['swing', 'day'],
    ['swing', 'swing']
  ]);
  assert.deepEqual(empty.holdings.todayBanner.chips.map(chip => chip.count), [null, null, null]);
});

test('오늘 볼 것 배너 — 공시·두 단타 기준 수를 각각 센다', () => {
  const lab = labFixture();
  const swingItems = [
    { ticker: '111111', name: '테스트중공업', marketCap: 5e12, avgTradeValue20d: 3e10, tradeValueToday: 2e11, open: 21000, price: 22000, prevClose: 20500, todayNews: true },
    { ticker: '222222', name: '테스트화학', marketCap: 5e12, avgTradeValue20d: 3e10, volumeRatio: 2, ma5: 11000, ma20: 10900, price: 11100, atrRate: 0.03, profits: [10, 20, 30], dartMaterial: true }
  ];
  const view = buildThreeTabsView({ summary: lab.getSummary(), holdings: lab.getHoldings(), feed: lab.getFeed(), swingItems });
  const chips = view.holdings.todayBanner.chips;
  assert.equal(chips[0].text, '새 공시 1건');
  assert.equal(chips[1].text, '당일 단타 1종');
  assert.equal(chips[2].text, '1주 스윙 1종');
  /* 칩으로 옮긴 공시·단타 요약은 배너 안내에서 빠져 중복되지 않는다. */
  assert.ok(!view.holdings.todayBanner.notes.some(note => note.code === 'FEED' || note.code === 'SWING'));
});

test('종목 카드 — 수익률 배지·현재가·변동액과 컬러 액션 3개', () => {
  const lab = labFixture();
  const cards = buildHoldingCards({ holdings: lab.getHoldings(), feed: lab.getFeed() });
  const card = cards.find(entry => entry.ticker === '123456');
  assert.equal(card.code, '123456');
  assert.equal(card.initial, '테');
  assert.equal(card.priceText, '11,000원');
  assert.equal(card.changeText, '+2.50% +268원');
  assert.equal(card.ratePill.label, '오늘 수익률');
  assert.equal(card.ratePill.text, '+2.50%');
  assert.equal(card.ratePill.tone, 'up');
  assert.deepEqual(card.actions.map(action => action.id), ['record', 'disclosure', 'detail']);
  assert.deepEqual(card.actions.map(action => action.label), ['+ 매수/매도 기록', '공시 보기', '상세 펼치기']);

  /* 시세가 없는 종목은 배지를 만들지 않고 현재가도 '시세 미확인'으로 둔다. */
  const noQuote = cards.find(entry => entry.ticker === '654321');
  assert.equal(noQuote.priceText, '시세 미확인');
  assert.equal(noQuote.changeText, null);
  assert.equal(noQuote.ratePill, null);
});

test('탭 배지 숫자 — 종목 수·후보 수·피드 수', () => {
  const lab = labFixture();
  const view = buildThreeTabsView({ summary: lab.getSummary(), holdings: lab.getHoldings(), feed: lab.getFeed() });
  const counts = Object.fromEntries(view.tabs.map(tab => [tab.id, tab.count]));
  assert.equal(counts.holdings, 2);
  assert.equal(counts.feed, 3);
  assert.equal(counts.swing, 0);
});

test('거래가 없으면 실현손익은 0원이 아니라 —', () => {
  const metrics = buildMetrics({ summary: { realizedPnl: 0, realizedReturnRate: 0 }, holdings: { rows: [], quoteCoverage: { quoted: 0, total: 0 } }, trades: 0 });
  const realized = metrics.find(metric => metric.id === METRIC.REALIZED_PNL);
  assert.equal(realized.value, null);
  assert.equal(realized.text, '—');
  assert.match(realized.note, /기록된 거래 없음/);

  const recorded = buildMetrics({
    summary: { realizedPnl: 0, realizedReturnRate: 0 },
    holdings: { rows: [{ ticker: '123456', quantity: 1, price: 10, changeRate: 0 }], quoteCoverage: { quoted: 1, total: 1 } },
    trades: 2
  });
  assert.equal(recorded.find(metric => metric.id === METRIC.REALIZED_PNL).value, 0);
});

test('로그인이 없으면 배너는 한 줄로 모인다(중복 안내 없음)', () => {
  const banner = buildBanner({ session: { authenticated: false, ownerVerified: false }, status: 'AUTH_REQUIRED', holdings: { rows: [], quoteCoverage: { quoted: 0, total: 0 } } });
  assert.equal(banner.filter(item => item.code === 'OWNER_REQUIRED').length, 1);
  assert.equal(banner.filter(item => item.code === 'AUTH_REQUIRED').length, 0);
});
