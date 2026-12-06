/**
 * INVESTMENT-CENTER | 시세 어댑터
 * 무료 시세 범위 · 실시간/지연/종가 구분 · 기준시각·출처 · 실패 시 마지막 정상값 · 임의 생성 금지
 */
import assert from 'node:assert/strict';

import {
  createQuoteProvider,
  quoteBoard,
  QUOTE_MODE,
  QUOTE_STATUS,
  QUOTE_DELAY,
  delayLabel,
  demoQuote
} from '../../integration/investment-center/quotes.mjs';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const CLOCK = Date.parse('2026-12-02T00:10:00+09:00');
const clock = () => CLOCK;

const goodQuote = (over = {}) => ({
  symbol: 'KOSPI',
  price: 2548.31,
  change: 12.4,
  changeRate: 0.49,
  delay: QUOTE_DELAY.CLOSE,
  asOf: '2026-12-01T06:30:00.000Z',
  source: 'free_provider',
  ...over
});

test('QT-01 모드가 꺼져 있으면 값 없이 잠근다', async () => {
  const provider = createQuoteProvider({ mode: QUOTE_MODE.OFF, clock });
  const quote = await provider.getQuote('KOSPI');
  assert.equal(quote.status, QUOTE_STATUS.BLOCKED);
  assert.equal(quote.error, 'QUOTE_OFF');
  assert.equal(quote.quote, null);
  assert.equal(quote.price, undefined, '값을 만들지 않습니다');
});

test('QT-02 실데이터는 승인 계정 전용', async () => {
  const provider = createQuoteProvider({ mode: QUOTE_MODE.LIVE, approved: false, fetchQuote: async () => goodQuote(), clock });
  const quote = await provider.getQuote('KOSPI');
  assert.equal(quote.status, QUOTE_STATUS.BLOCKED);
  assert.equal(quote.error, 'APPROVAL_REQUIRED');
  assert.equal(quote.source, null);
});

test('QT-03 데모는 고정값이고 합성 표시가 붙는다', async () => {
  const provider = createQuoteProvider({ mode: QUOTE_MODE.DEMO, clock });
  const quote = await provider.getQuote('KOSPI');
  assert.equal(quote.status, QUOTE_STATUS.OK);
  assert.equal(quote.synthetic, true);
  assert.equal(quote.source, 'demo_fixture');
  assert.equal(quote.delayLabel, '종가');
  assert.equal(demoQuote('X').synthetic, true);
});

test('QT-04 승인된 실데이터는 출처·기준시각·지연 구분을 그대로 전한다', async () => {
  const provider = createQuoteProvider({ mode: QUOTE_MODE.LIVE, approved: true, fetchQuote: async () => goodQuote({ delay: QUOTE_DELAY.DELAYED }), clock });
  const quote = await provider.getQuote('KOSPI');
  assert.equal(quote.status, QUOTE_STATUS.OK);
  assert.equal(quote.source, 'free_provider');
  assert.equal(quote.asOf, '2026-12-01T06:30:00.000Z');
  assert.equal(quote.delayLabel, '지연');
  assert.equal(quote.synthetic, false);
  assert.equal(delayLabel(QUOTE_DELAY.REALTIME), '실시간');
  assert.equal(delayLabel('nonsense'), '시세 구분 미확인');
});

test('QT-05 잘못된 시세(가격 0·출처 없음)는 거부하고 마지막 정상값을 쓴다', async () => {
  let mode = 'ok';
  const provider = createQuoteProvider({
    mode: QUOTE_MODE.LIVE,
    approved: true,
    clock,
    fetchQuote: async () => {
      if (mode === 'ok') return goodQuote();
      if (mode === 'zero') return goodQuote({ price: 0 });
      if (mode === 'nosource') return goodQuote({ source: '' });
      throw new Error('NETWORK_FAILED');
    }
  });
  assert.equal((await provider.getQuote('KOSPI')).status, QUOTE_STATUS.OK);
  mode = 'zero';
  const zero = await provider.getQuote('KOSPI');
  assert.equal(zero.status, QUOTE_STATUS.STALE);
  assert.equal(zero.price, 2548.31, '마지막 정상값 유지');
  assert.equal(zero.error, 'QUOTE_PRICE_INVALID');
  mode = 'nosource';
  assert.equal((await provider.getQuote('KOSPI')).error, 'QUOTE_SOURCE_REQUIRED');
  mode = 'down';
  const down = await provider.getQuote('KOSPI');
  assert.equal(down.status, QUOTE_STATUS.STALE);
  assert.equal(down.error, 'NETWORK_FAILED');
  assert.equal(down.price, 2548.31);
  assert.equal(provider.errors().length, 3);
});

test('QT-06 한 번도 성공하지 못하면 값 없이 오류 상태', async () => {
  const provider = createQuoteProvider({ mode: QUOTE_MODE.LIVE, approved: true, fetchQuote: () => { throw new Error('DOWN'); }, clock });
  const quote = await provider.getQuote('NASDAQ');
  assert.equal(quote.status, QUOTE_STATUS.ERROR);
  assert.equal(quote.quote, null);
  assert.equal(quote.price, undefined);
  assert.equal(quote.source, null);
});

test('QT-07 빈 종목은 요청하지 않는다', async () => {
  const provider = createQuoteProvider({ mode: QUOTE_MODE.DEMO, clock });
  const quote = await provider.getQuote('  ');
  assert.equal(quote.status, QUOTE_STATUS.ERROR);
  assert.equal(quote.error, 'SYMBOL_REQUIRED');
});

test('QT-08 전광판 묶음은 성공·지연·실패를 나눠 센다', async () => {
  const provider = createQuoteProvider({
    mode: QUOTE_MODE.LIVE,
    approved: true,
    clock,
    fetchQuote: async symbol => {
      if (symbol === 'KOSDAQ') throw new Error('DOWN');
      return goodQuote({ symbol });
    }
  });
  const board = await quoteBoard(provider, ['KOSPI', 'KOSDAQ', 'KOSPI', 'NASDAQ']);
  assert.equal(board.requested, 3, '중복 제거');
  assert.equal(board.ok, 2);
  assert.equal(board.failed, 1);
  assert.equal(board.synthetic, false);
});

test('QT-09 모드·시계 검증과 안내 문구', () => {
  assert.throws(() => createQuoteProvider({ mode: 'liveish' }), /QUOTE_MODE_INVALID/);
  assert.throws(() => createQuoteProvider({ clock: null }), /INVALID_CLOCK/);
  const provider = createQuoteProvider({ mode: QUOTE_MODE.LIVE, approved: false, clock });
  const described = provider.describe();
  assert.equal(described.freeOnly, true);
  assert.equal(described.realtimeGuaranteed, false);
  assert.match(described.note, /무료 시세/);
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`INVESTMENT-QUOTES: ALL ${count} TEST GROUPS PASSED`);
