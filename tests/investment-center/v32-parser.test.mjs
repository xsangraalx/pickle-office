/**
 * INVESTMENT-CENTER v3.2 | 자연어 입력 파서 테스트 (§5 예시 문장)
 *
 * 합성 종목만 쓴다.
 */
import assert from 'node:assert/strict';
import {
  INTENT,
  QUERY,
  parsePrice,
  parseQuantity,
  parseInstruction,
  applyInstruction,
  toTradeDraft
} from '../../integration/investment-center/v32/parser.mjs';

let count = 0;
function test(name, fn) {
  fn();
  count += 1;
  console.log('PASS', name);
}

const HOLDINGS = [
  { ticker: '000001', name: '테스트전자', quantity: 10, cost: 100000 },
  { ticker: '000002', name: '테스트화학', quantity: 10, cost: 100000 }
];
const CONTEXT = { holdings: HOLDINGS, watchlist: [], trades: [], closedTrades: [], today: '2026-12-04' };

test('금액 — 27만원', () => {
  assert.equal(parsePrice('테스트전자 27만원에 5주 매수했어.'), 270000);
});

test('금액 — 270,000원 / 1억2천만원 / 2만7천원', () => {
  assert.equal(parsePrice('270,000원에 샀어'), 270000);
  assert.equal(parsePrice('1억2천만원어치'), 120000000);
  assert.equal(parsePrice('2만7천원'), 27000);
});

test('수량 — 5주 / 1,200주', () => {
  assert.equal(parseQuantity('5주 매수'), 5);
  assert.equal(parseQuantity('1,200주'), 1200);
  assert.equal(parseQuantity('매수했어'), null);
});

test('매수 문장', () => {
  const parsed = parseInstruction('테스트전자 27만원에 5주 매수했어.', CONTEXT);
  assert.equal(parsed.intent, INTENT.BUY);
  assert.deepEqual(parsed.missing, []);
  assert.equal(parsed.actions[0].ticker, '000001');
  assert.equal(parsed.actions[0].price, 270000);
  assert.equal(parsed.actions[0].quantity, 5);
  assert.equal(parsed.actions[0].date, '2026-12-04');
});

test('매도 문장', () => {
  const parsed = parseInstruction('테스트화학 16만원에 10주 매도했어.', CONTEXT);
  assert.equal(parsed.intent, INTENT.SELL);
  assert.equal(parsed.actions[0].side, 'sell');
  assert.equal(parsed.actions[0].price, 160000);
  assert.equal(parsed.actions[0].quantity, 10);
});

test('모르는 종목이면 종목 코드를 묻는다(추측 금지)', () => {
  const parsed = parseInstruction('신규종목 1만원에 3주 매수했어.', CONTEXT);
  assert.equal(parsed.actions[0].name, '신규종목');
  assert.ok(parsed.missing.includes('ticker'));
  assert.match(parsed.question, /종목 코드/);
});

test('수량이 없으면 묻는다', () => {
  const parsed = parseInstruction('테스트전자 27만원에 매수했어.', CONTEXT);
  assert.ok(parsed.missing.includes('quantity'));
  assert.equal(parsed.question, '몇 주였나요?');
});

test('가격이 없으면 묻는다', () => {
  const parsed = parseInstruction('테스트전자 5주 매수했어.', CONTEXT);
  assert.ok(parsed.missing.includes('price'));
  assert.equal(parsed.question, '체결 단가(1주당)를 알려 주세요.');
});

test('수정 문장 — 마지막 매수 거래를 대상으로', () => {
  const trades = [
    { id: 't-buy', ticker: '000001', name: '테스트전자', side: 'buy', date: '2026-12-04', quantity: 5, price: 270000, status: 'active' },
    { id: 't-sell', ticker: '000002', name: '테스트화학', side: 'sell', date: '2026-12-04', quantity: 1, price: 1000, status: 'active' }
  ];
  const parsed = parseInstruction('아까 매수한 수량을 15주로 수정해 줘.', { ...CONTEXT, trades });
  assert.equal(parsed.intent, INTENT.ADJUST);
  assert.equal(parsed.actions[0].targetId, 't-buy');
  assert.equal(parsed.actions[0].quantity, 15);
  assert.deepEqual(parsed.missing, []);
});

test('취소 문장', () => {
  const trades = [{ id: 't1', ticker: '000001', name: '테스트전자', side: 'buy', date: '2026-12-04', quantity: 5, price: 270000, status: 'active' }];
  const parsed = parseInstruction('방금 입력한 거래 기록 취소해 줘.', { ...CONTEXT, trades });
  assert.equal(parsed.intent, INTENT.CANCEL);
  assert.equal(parsed.actions[0].targetId, 't1');
});

test('관심 종목 추가·삭제', () => {
  const add = parseInstruction('테스트중공업 관심 종목에 추가해 줘.', CONTEXT);
  assert.equal(add.intent, INTENT.WATCH_ADD);
  assert.equal(add.actions[0].name, '테스트중공업');
  const remove = parseInstruction('테스트중공업 관심 종목에서 빼 줘.', CONTEXT);
  assert.equal(remove.intent, INTENT.WATCH_REMOVE);
  assert.equal(remove.actions[0].name, '테스트중공업');
});

test('질문 — 공시', () => {
  const parsed = parseInstruction('오늘 내 종목에 중요한 공시가 있어?', CONTEXT);
  assert.equal(parsed.intent, INTENT.QUERY);
  assert.equal(parsed.query.type, QUERY.DISCLOSURES);
  assert.equal(parsed.query.requiresAi, true);
});

test('질문 — 단타 후보', () => {
  const parsed = parseInstruction('우량주 단타 후보 찾아줘.', CONTEXT);
  assert.equal(parsed.intent, INTENT.QUERY);
  assert.equal(parsed.query.type, QUERY.SWING_CANDIDATES);
});

test('질문 — 보유 현황은 AI 없이 계산', () => {
  const parsed = parseInstruction('내 보유 종목 수익률 알려줘.', CONTEXT);
  assert.equal(parsed.intent, INTENT.QUERY);
  assert.equal(parsed.query.type, QUERY.HOLDINGS_DIGEST);
  assert.equal(parsed.query.requiresAi, false);
});

test('명확한 매매는 바로 반영한다', () => {
  const parsed = parseInstruction('테스트전자 27만원에 5주 매수했어.', CONTEXT);
  const applied = applyInstruction({ opening: HOLDINGS, trades: [], watchlist: [] }, parsed, { now: '2026-12-04T09:00:00Z' });
  assert.equal(applied.state.trades.length, 1);
  assert.equal(applied.events[0].type, 'trade_added');
  assert.deepEqual(applied.questions, []);
});

test('같은 입력은 중복으로 건너뛴다', () => {
  const parsed = parseInstruction('테스트전자 27만원에 5주 매수했어.', CONTEXT);
  const once = applyInstruction({ opening: HOLDINGS, trades: [], watchlist: [] }, parsed, { now: '2026-12-04T09:00:00Z' });
  const twice = applyInstruction(once.state, parsed, { now: '2026-12-04T09:00:10Z' });
  assert.equal(twice.state.trades.length, 1);
  assert.equal(twice.questions[0].code, 'DUPLICATE_TRADE');
});

test('보유보다 많은 매도는 반영하지 않고 묻는다', () => {
  const parsed = parseInstruction('테스트전자 27만원에 50주 매도했어.', CONTEXT);
  const applied = applyInstruction({ opening: HOLDINGS, trades: [], watchlist: [] }, parsed, { now: '2026-12-04T09:00:00Z' });
  assert.equal(applied.state.trades.length, 0);
  assert.equal(applied.questions[0].code, 'OVERSOLD');
});

test('수정은 원본을 남기고 새 거래로 대체', () => {
  const trades = [{ id: 't1', ticker: '000001', name: '테스트전자', side: 'buy', date: '2026-12-04', quantity: 5, price: 270000, status: 'active', gross: 1350000, cost: 1350000 }];
  const parsed = parseInstruction('아까 매수한 수량을 15주로 수정해 줘.', { ...CONTEXT, trades });
  const applied = applyInstruction({ opening: HOLDINGS, trades, watchlist: [] }, parsed, { now: '2026-12-04T09:00:00Z' });
  const active = applied.state.trades.filter(trade => trade.status === 'active');
  assert.equal(active.length, 1);
  assert.equal(active[0].quantity, 15);
  assert.equal(applied.state.trades.length, 2);
});

test('취소는 거래를 지우지 않고 상태만 바꾼다', () => {
  const trades = [{ id: 't1', ticker: '000001', name: '테스트전자', side: 'buy', date: '2026-12-04', quantity: 5, price: 270000, status: 'active' }];
  const parsed = parseInstruction('방금 입력한 거래 기록 취소해 줘.', { ...CONTEXT, trades });
  const applied = applyInstruction({ opening: HOLDINGS, trades, watchlist: [] }, parsed, { now: '2026-12-04T09:00:00Z' });
  assert.equal(applied.state.trades.length, 1);
  assert.equal(applied.state.trades[0].status, 'canceled');
});

test('관심 종목 추가는 목록에만 들어간다(보유 아님)', () => {
  const parsed = parseInstruction('테스트중공업 관심 종목에 추가해 줘.', CONTEXT);
  const applied = applyInstruction({ opening: HOLDINGS, trades: [], watchlist: [] }, parsed, { now: '2026-12-04T09:00:00Z' });
  assert.equal(applied.state.watchlist.length, 1);
  assert.equal(applied.state.trades.length, 0);
});

test('어제라고 하면 하루 전 날짜로 기록', () => {
  const parsed = parseInstruction('테스트전자 27만원에 5주 매수했어 어제', CONTEXT);
  assert.equal(parsed.actions[0].date, '2026-12-03');
});

test('날짜를 직접 적으면 그 날짜', () => {
  const parsed = parseInstruction('테스트전자 2026.11.30 27만원에 5주 매수했어', CONTEXT);
  assert.equal(parsed.actions[0].date, '2026-11-30');
});

test('초안 — 질문이 남아 있으면 만들지 않는다', () => {
  const parsed = parseInstruction('테스트전자 5주 매수했어.', CONTEXT);
  const { draft } = toTradeDraft(parsed, { now: '2026-12-04T09:00:00Z' });
  assert.equal(draft, null);
});

console.log(`V32-PARSER: ALL ${count} TEST GROUPS PASSED`);
