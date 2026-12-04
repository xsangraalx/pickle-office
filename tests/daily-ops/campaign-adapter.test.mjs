/**
 * FINAL-K06 | 체험단 공용 스키마(2026-12-04 조율안 v1.0) → daily-ops 어댑터 검사
 *  - `campaigns/*.json`(snake_case)을 daily-ops 캠페인 항목으로 옮기는가
 *  - 마감 3필드 의미를 섞지 않는가 (`deadline`=모집, `submit_deadline`=등록)
 *  - 표기 별칭(apply_deadline|applyDeadline|applyDue / submit_deadline|submitDeadline|register_deadline)을 같은 값으로 읽는가
 *  - `uid = {platform_key}:{campaign_id}` 를 만들고, 없으면 기존 id 에서 되살리는가
 *  - 원본에 없는 유형·채널을 추정해서 태그를 붙이지 않는가(분류기 규칙 유지)
 *  - parts `deadlines[]` 항목(`due`+`deadlineBasis`)도 같은 규칙으로 읽는가
 *  - 다시 넣어도 같은 결과인가(멱등) · 기존 항목 동작이 그대로인가(회귀)
 */
import assert from 'node:assert/strict';

import { CAMPAIGN_TYPES, SCHEDULE_CATEGORIES } from '../../integration/daily-ops/schema.mjs';
import {
  buildDeadlineItems,
  campaignToDailyOps,
  campaignsToDailyOps,
  filterAndSortCampaigns,
  mergeUnifiedSchedule,
  normalizeCampaignItems,
} from '../../integration/daily-ops/adapters.mjs';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('ok ' + String(passed).padStart(2, '0') + ' ' + name);
}

/* 꼬미 `campaigns/latest.json` 한 줄 그대로(2026-12-04 조율안 §4 표준 레코드) */
const revu1447338 = {
  uid: 'revu:1447338',
  id: 'revu-1447338',
  platform: '레뷰',
  platform_key: 'revu',
  campaign_id: '1447338',
  title: '[아이오셀] 스킨 배리어 오리진',
  category: '뷰티',
  target_blog: 'xsangraalx',
  type: '배송형',
  reward: '20,000P',
  deadline: '2026-12-06',
  apply_deadline: '2026-12-06',
  submit_deadline: null,
  url: 'https://www.revu.net/campaign/1447338',
  note: '세럼 1개 / 신청 23·모집 20',
  first_seen_at: '2026-12-02T09:10:00+09:00',
  last_seen_at: '2026-12-03T00:26:00+09:00',
};

/* 같은 날짜의 다른 건 — 선정된 2차(등록 마감) */
const revu1439707 = {
  uid: 'revu:1439707',
  id: 'revu-1439707',
  platform: '레뷰',
  platform_key: 'revu',
  campaign_id: '1439707',
  title: '아**셀 2차',
  category: '뷰티',
  target_blog: 'xsangraalx',
  type: '배송형',
  deadline: '2026-11-20',
  apply_deadline: '2026-11-20',
  submit_deadline: '2026-12-06',
  url: 'https://www.revu.net/campaign/1439707',
  note: '시트 `1. 제품` 137행(번호 133)',
};

test('snake_case 항목 — uid·계정·채널·유형을 옮기고 등록 마감이 없으면 모집 마감 + dueKind:apply', () => {
  const out = campaignToDailyOps(revu1447338);
  assert.equal(out.id, 'revu-1447338');
  assert.equal(out.uid, 'revu:1447338');
  assert.equal(out.platformKey, 'revu');
  assert.equal(out.campaignId, '1447338');
  assert.equal(out.title, '[아이오셀] 스킨 배리어 오리진');
  assert.equal(out.accountId, 'xsangraalx');
  assert.equal(out.channel, '뷰티');
  assert.equal(out.type, CAMPAIGN_TYPES.PRODUCT);
  assert.equal(out.platform, '레뷰');
  assert.equal(out.dueDate, '2026-12-06');
  assert.equal(out.dueKind, 'apply', '등록 마감이 null 이면 모집 마감을 올린다');
  assert.equal(out.applyDate, '2026-12-06');
  assert.equal(out.submitDate, null);
  assert.equal(out.sourceRef, 'campaign:revu:1447338');
  assert.equal(out.sourceLink, 'https://www.revu.net/campaign/1447338');
  assert.equal(out.categoryTag, '[곰뎅]', '뷰티 → 곰뎅 마감으로 분류');
});

test('두 마감을 합치지 않는다 — 등록 마감이 있으면 dueDate 는 등록 마감', () => {
  const out = campaignToDailyOps(revu1439707);
  assert.equal(out.dueDate, '2026-12-06');
  assert.equal(out.dueKind, 'submit');
  assert.equal(out.applyDate, '2026-11-20', '모집 마감은 applyDate 에 따로 남는다');
  assert.equal(out.submitDate, '2026-12-06');
});

test('같은 날짜의 다른 건은 uid 로 갈린다 (아이오셀 2차·3차)', () => {
  const two = campaignToDailyOps(revu1439707);
  const three = campaignToDailyOps(revu1447338);
  assert.notEqual(two.uid, three.uid);
  assert.equal(two.dueKind, 'submit');
  assert.equal(three.dueKind, 'apply');
  const deadlines = buildDeadlineItems({ campaigns: [two, three] });
  assert.equal(deadlines.length, 2, '같은 날짜여도 한 건으로 합치지 않는다');
  assert.deepEqual(deadlines.map((d) => d.dueKind).sort(), ['apply', 'submit']);
  assert.deepEqual(deadlines.map((d) => d.uid).sort(), ['revu:1439707', 'revu:1447338']);
});

test('camelCase 별칭 — applyDeadline/submitDeadline 도 같은 값으로 읽는다', () => {
  const out = campaignToDailyOps({
    id: 'revu-1447550',
    title: 'SYNTH camel',
    platform: '레뷰',
    type: '배송형',
    applyDeadline: '2026-12-08',
    submitDeadline: '2026-12-20T23:59:00+09:00',
    target_blog: 'mirca1004',
  });
  assert.equal(out.dueDate, '2026-12-20', '시각이 붙어도 날짜만 남긴다');
  assert.equal(out.dueKind, 'submit');
  assert.equal(out.applyDate, '2026-12-08');
  assert.equal(out.uid, 'revu:1447550', 'id 규칙에서 uid 를 되살린다');
  assert.equal(out.accountId, 'mirca1004');
});

test('register_deadline 은 등록 마감 별칭이다 (정식명 아님)', () => {
  const out = campaignToDailyOps({
    id: 'reviewplace-324781', title: 'SYNTH register', platform: '리뷰플레이스', type: '배송형',
    deadline: '2026-12-09', register_deadline: '2026-12-14',
  });
  assert.equal(out.dueDate, '2026-12-14');
  assert.equal(out.dueKind, 'submit');
  assert.equal(out.applyDate, '2026-12-09');
  assert.equal(out.uid, 'reviewplace:324781');
});

test('모집 마감만 있는 항목을 등록 마감으로 오인하지 않는다', () => {
  const out = campaignToDailyOps({ id: 'revu-1447421', title: 'SYNTH 모집만', platform: '레뷰', deadline: '2026-12-06' });
  assert.equal(out.dueDate, '2026-12-06');
  assert.equal(out.dueKind, 'apply');
  assert.equal(out.submitDate, null);
});

test('uid 우선순위 — 명시 uid > platform_key+campaign_id > id 유도', () => {
  assert.equal(campaignToDailyOps({ id: 'revu-1', uid: 'revu:999', title: 'SYNTH' }).uid, 'revu:999');
  const fromKeys = campaignToDailyOps({ platform_key: 'revu', campaign_id: '0042', title: 'SYNTH' });
  assert.equal(fromKeys.uid, 'revu:0042', '앞자리 0 을 잃지 않는다');
  assert.equal(fromKeys.id, 'revu-0042', 'id 가 없으면 uid 규칙으로 만든다');
  assert.equal(campaignToDailyOps({ title: 'SYNTH', platform: '서울오빠' }).uid, null, '시트 단독 건은 uid 없음');
});

test('유형·채널을 추정하지 않는다 — 근거 없으면 OTHER_CRM/unconfirmed', () => {
  const out = campaignToDailyOps({ campaign: 'SYNTH 시트건', platform: '서울오빠', due: '2026-12-16', deadlineBasis: 'submit' });
  assert.equal(out.type, CAMPAIGN_TYPES.OTHER_CRM);
  assert.equal(out.channel, 'unconfirmed');
  assert.equal(out.categoryKey, SCHEDULE_CATEGORIES.UNCONFIRMED);
  assert.equal(out.categoryTag, null);
  assert.equal(out.dueKind, 'submit');
  assert.equal(out.uid, null);
  assert.ok(out.id.length > 0, 'id 없는 시트 건도 안정된 id 를 가진다');
});

test('표시명에 유형이 섞인 `브랜드커넥트 공구` 는 공동구매로 읽고 표시명은 유지한다', () => {
  const out = campaignToDailyOps({
    campaign: '아이스트 쥬비렉스 올리고 PDRN', platform: '브랜드커넥트 공구', owner: '곰뎅',
    due: '2026-12-09', deadlineBasis: 'submit', deliverable: '블로그 1편 — 공구 시작 전 발행',
  });
  assert.equal(out.type, CAMPAIGN_TYPES.GROUP_BUY);
  assert.equal(out.categoryTag, '[공구]');
  assert.equal(out.platform, '브랜드커넥트 공구', '표시명은 그대로 둔다');
  assert.equal(out.dueDate, '2026-12-09');
});

test('parts `deadlines[]` — due + deadlineBasis 를 그대로 읽는다', () => {
  const submitEntry = campaignToDailyOps({
    campaign: '365싱싱회수산 (오봉한상)', platform: '레뷰', owner: '꼬미', due: '2026-12-11',
    deadlineBasis: 'submit', status: '예정', deliverable: '블로그 1편', sample: false, completed: false,
  });
  assert.equal(submitEntry.dueDate, '2026-12-11');
  assert.equal(submitEntry.dueKind, 'submit');
  assert.equal(submitEntry.completed, false);

  const applyEntry = campaignToDailyOps({
    campaign: 'SYNTH 모집만', platform: '레뷰', owner: '꼬미', due: '2026-12-12', deadlineBasis: 'apply',
  });
  assert.equal(applyEntry.dueKind, 'apply');
});

test('뷰티 상태 파일 — apply_status/submit_status 를 옮기고 완료·취소만 일정에 반영한다', () => {
  const completed = campaignToDailyOps({
    id: 'revu-1445165', platform: '레뷰', title: 'SYNTH 세럼', target_blog: 'xsangraalx',
    status: '당첨', submit_status: '등록완료', checked_at: '2026-12-01T08:50:31+09:00',
  });
  assert.equal(completed.applyStatus, '당첨');
  assert.equal(completed.submitStatus, '등록완료');
  assert.equal(completed.completed, true);
  assert.equal(completed.cancelled, false);

  const cancelled = campaignToDailyOps({ id: 'revu-2', platform: '레뷰', title: 'SYNTH 취소', status: '취소' });
  assert.equal(cancelled.cancelled, true);
  assert.equal(cancelled.completed, true, '취소 건은 기존 규칙대로 완료 처리(기한 초과 오탐 방지)');

  const won = campaignToDailyOps({ id: 'revu-3', platform: '레뷰', title: 'SYNTH 확인', status: '확인' });
  assert.equal(won.completed, false, '모집 단계 상태는 완료가 아니다');
  assert.equal(won.applyStatus, '확인');
});

test('제목이 없으면 null, 여러 건 변환은 빈 항목만 조용히 뺀다', () => {
  assert.equal(campaignToDailyOps({ id: 'revu-9', deadline: '2026-12-06' }), null);
  assert.equal(campaignToDailyOps(null), null);
  const list = campaignsToDailyOps([revu1447338, { id: 'x' }, revu1439707]);
  assert.equal(list.length, 2);
});

test('멱등 — 변환 결과를 다시 넣어도 마감·uid·id 가 그대로다', () => {
  for (const source of [revu1447338, revu1439707, { campaign: 'SYNTH 시트건', platform: '서울오빠', due: '2026-12-16' }]) {
    const once = campaignToDailyOps(source);
    const twice = campaignToDailyOps(once);
    assert.equal(twice.id, once.id);
    assert.equal(twice.uid, once.uid);
    assert.equal(twice.dueDate, once.dueDate);
    assert.equal(twice.dueKind, once.dueKind);
    assert.equal(twice.accountId, once.accountId);
    assert.equal(twice.categoryTag, once.categoryTag);
  }
});

test('연결 — 통합 일정·마감센터·계정 필터가 어댑터 결과를 그대로 받는다', () => {
  const campaigns = campaignsToDailyOps([revu1447338, revu1439707]);
  const unified = mergeUnifiedSchedule({ campaigns, baseDate: '2026-12-02' });
  assert.equal(unified.length, 2);
  assert.equal(unified.every((u) => u.sources[0].startsWith('campaign:')), true);

  const baked = filterAndSortCampaigns(campaigns, { accountId: 'xsangraalx' });
  assert.equal(baked.length, 2);
  assert.equal(filterAndSortCampaigns(campaigns, { accountId: 'mirca1004' }).length, 0);

  const deadlines = buildDeadlineItems({ campaigns });
  assert.equal(deadlines.length, 2);
  assert.equal(deadlines.find((d) => d.uid === 'revu:1439707').due, '2026-12-06');
  assert.equal(deadlines.find((d) => d.uid === 'revu:1447338').dueKind, 'apply');
});

test('회귀 — 기존 camelCase 항목에서는 uid·dueKind 가 null 로만 붙고 나머지는 그대로다', () => {
  const before = normalizeCampaignItems([
    { id: 'SYNTH-C1', type: CAMPAIGN_TYPES.VISIT, channel: 'living', title: 'SYNTH샘플식당', visitDate: '2026-12-02', dueDate: '2026-12-02' },
  ]);
  const after = normalizeCampaignItems([
    { id: 'SYNTH-C1', type: CAMPAIGN_TYPES.VISIT, channel: 'living', title: 'SYNTH샘플식당', visitDate: '2026-12-02', dueDate: '2026-12-02' },
  ]);
  assert.deepEqual(after, before, 'normalizeCampaignItems 결과는 바뀌지 않는다');
  const plain = buildDeadlineItems({ campaigns: before });
  assert.equal(plain[0].uid, null);
  assert.equal(plain[0].dueKind, null);
  assert.equal(plain[0].categoryTag, '[방문]');
});

test('회귀 — 어댑터는 화면·파일을 건드리지 않고 순수 변환만 한다', () => {
  const source = JSON.parse(JSON.stringify(revu1447338));
  campaignToDailyOps(revu1447338);
  assert.deepEqual(revu1447338, source, '입력 객체를 변경하지 않는다');
  const out = campaignToDailyOps(source);
  assert.equal('note' in out, false, '사람이 읽는 note 를 화면 항목으로 옮기지 않는다');
});

console.log('\nDAILY-OPS-CAMPAIGN-ADAPTER: ALL ' + passed + ' TESTS PASSED');
