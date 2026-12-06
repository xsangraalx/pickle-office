/**
 * 두 버전(당일 단타 · 1주 스윙) 판정기 테스트 — **합성 데이터만** 씁니다.
 * 실행: node tests/investment-center/modes.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DAY_CRITERIA,
  MODE,
  MODE_META,
  ORDER_NOTICE,
  SAFETY_LABELS,
  SWING_CRITERIA,
  normalizeMode,
  referenceBand,
  safetyVerdict,
  screenByMode
} from '../../integration/investment-center/modes.mjs';

const dayItem = (over = {}) => ({
  ticker: '123456',
  name: '테스트전자',
  marketCap: 5_000_000_000_000,
  tradeValueToday: 200_000_000_000,
  avgTradeValue20d: 40_000_000_000,
  open: 68_000,
  price: 72_800,
  prevClose: 69_800,
  todayNews: true,
  ...over
});

const swingItem = (over = {}) => ({
  ticker: '654321',
  name: '테스트화학',
  marketCap: 1_200_000_000_000,
  avgTradeValue20d: 30_000_000_000,
  volumeRatio: 1.8,
  ma5: 51_000,
  ma20: 50_000,
  price: 51_500,
  atrRate: 0.03,
  profits: [120, 90, 40],
  dartMaterial: true,
  ...over,
});

test('기준선 문구는 두 버전이 다르다', () => {
  assert.equal(MODE_META[MODE.DAY].bands.target, '+2~4%');
  assert.equal(MODE_META[MODE.DAY].bands.stop, '-1.5~2%');
  assert.equal(MODE_META[MODE.SWING].bands.target, '+5~10%');
  assert.equal(MODE_META[MODE.SWING].bands.stop, '-3~5%');
});

test('잘못된 토글 값은 당일 단타로 되돌린다', () => {
  assert.equal(normalizeMode('nope'), MODE.DAY);
  assert.equal(normalizeMode(MODE.SWING), MODE.SWING);
});

test('안전장치 — 관리종목·유상증자·적자 공시는 두 버전 모두에서 제외', () => {
  assert.deepEqual(safetyVerdict({ adminIssue: true }).reasons, [SAFETY_LABELS.adminIssue]);
  assert.deepEqual(safetyVerdict({ rightsOffering: true, deficitDisclosure: true }).reasons, [
    SAFETY_LABELS.rightsOffering,
    SAFETY_LABELS.deficitDisclosure
  ]);
  assert.equal(safetyVerdict({}).excluded, false);

  for (const mode of [MODE.DAY, MODE.SWING]) {
    const items = [{ ...dayItem(), ...swingItem(), adminIssue: true }];
    const result = screenByMode(items, { mode });
    assert.equal(result.picked.length, 0, mode);
    assert.equal(result.safetyExcluded.length, 1, mode);
    assert.deepEqual(result.safetyExcluded[0].reasons, [SAFETY_LABELS.adminIssue]);
  }
});

test('당일 단타 — 조건을 다 채운 종목만 후보, 기준선은 현재가에서 계산', () => {
  const result = screenByMode([dayItem()], { mode: MODE.DAY });
  assert.equal(result.mode, MODE.DAY);
  assert.equal(result.picked.length, 1);
  const picked = result.picked[0];
  assert.equal(picked.ticker, '123456');
  assert.equal(picked.stage, '돌파 관찰');
  assert.equal(picked.referenceBand.basisPrice, 72_800);
  assert.deepEqual(picked.referenceBand.target, [74_256, 75_712]);
  assert.equal(picked.referenceBand.derived, true);
  assert.match(picked.selectionReason, /거래대금 ×5/);
  assert.equal(result.notice, ORDER_NOTICE);
});

test('당일 단타 — 거래대금 급증이 모자라면 제외 사유가 남는다', () => {
  const result = screenByMode([dayItem({ tradeValueToday: 45_000_000_000 })], { mode: MODE.DAY });
  assert.equal(result.picked.length, 0);
  assert.equal(result.rejected.length, 1);
  assert.ok(result.rejected[0].reasons.some(reason => reason.includes('거래대금 급증 미달')));
  assert.ok(DAY_CRITERIA.surgeRatio >= 3);
});

test('당일 단타 — 시가 이탈·당일 뉴스 없음은 후보가 아니다', () => {
  const broken = screenByMode([dayItem({ price: 67_000 })], { mode: MODE.DAY });
  assert.ok(broken.rejected[0].reasons.includes('시가 이탈'));
  const noNews = screenByMode([dayItem({ todayNews: false })], { mode: MODE.DAY });
  assert.ok(noNews.rejected[0].reasons.includes('당일 뉴스 없음'));
});

test('값이 빠진 종목은 후보로 올리지 않고 missing 으로 이유를 남긴다', () => {
  const result = screenByMode([{ ticker: '111111', name: '테스트반도체', price: 10_000 }], { mode: MODE.DAY });
  assert.equal(result.picked.length, 0);
  const rejected = result.rejected[0];
  assert.deepEqual(rejected.reasons, []);
  assert.ok(rejected.missing.includes('marketCap'));
  assert.ok(rejected.missing.includes('tradeValueToday'));
  assert.equal(result.counts.missingData, 1);
});

test('1주 스윙 — 20일선 눌림목·거래량·재료를 모두 채워야 후보', () => {
  const result = screenByMode([swingItem()], { mode: MODE.SWING });
  assert.equal(result.picked.length, 1);
  const picked = result.picked[0];
  assert.equal(picked.stage, '눌림 대기');
  assert.ok(picked.pullback.distanceFromMa20 > 0);
  assert.match(picked.selectionReason, /거래량 ×1\.8/);
  assert.ok(SWING_CRITERIA.minVolumeRatio >= 1.5);
});

test('1주 스윙 — 20일선에서 너무 벗어나면 눌림목이 아니다', () => {
  const result = screenByMode([swingItem({ price: 60_000, ma5: 59_000 })], { mode: MODE.SWING });
  assert.equal(result.picked.length, 0);
  assert.ok(result.rejected[0].reasons.some(reason => reason.includes('눌림목 아님')));
});

test('1주 스윙 — 3년 적자·거래량 미달·재료 없음은 제외', () => {
  const loss = screenByMode([swingItem({ profits: [10, -5, 3] })], { mode: MODE.SWING });
  assert.ok(loss.rejected[0].reasons.includes('최근 3년 연속 흑자 아님'));
  const thin = screenByMode([swingItem({ volumeRatio: 1.1 })], { mode: MODE.SWING });
  assert.ok(thin.rejected[0].reasons.includes('거래량 1.5배 미달'));
  const noMaterial = screenByMode([swingItem({ dartMaterial: false })], { mode: MODE.SWING });
  assert.ok(noMaterial.rejected[0].reasons.includes('DART·실적 재료 없음'));
});

test('후보는 최대 5개까지만', () => {
  const items = Array.from({ length: 9 }, (_, index) => dayItem({ ticker: `12${String(index).padStart(4, '0')}`, tradeValueToday: 130_000_000_000 + index * 1_000_000_000 }));
  const result = screenByMode(items, { mode: MODE.DAY });
  assert.equal(result.picked.length, 5);
  assert.equal(result.counts.input, 9);
  // 거래대금이 큰 순서
  assert.ok(result.picked[0].metrics.tradeValueToday >= result.picked[4].metrics.tradeValueToday);
});

test('기준선은 가격이 없으면 만들지 않는다', () => {
  assert.equal(referenceBand({ name: 'A' }, MODE.DAY), null);
  assert.equal(referenceBand({ price: 0 }, MODE.DAY), null);
});

test('빈 입력은 후보 0 · 오류 없음', () => {
  const result = screenByMode([], { mode: MODE.SWING });
  assert.equal(result.picked.length, 0);
  assert.equal(result.counts.input, 0);
  assert.equal(result.notice, ORDER_NOTICE);
});
