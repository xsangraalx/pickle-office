/**
 * 마감센터 업무 유형 분류 검증 (#14934)
 *
 * 화면(마감센터)이 쓰는 실제 계산 함수(`js/village-ceo.src.js`)를 그대로 불러 검사한다.
 *  - 실제 RTDB `/officeData/office/deadlines` 5건(2026-12-04 실측)의 필드 모양 그대로
 *  - 유형은 원본 근거(유형·플랫폼·노트·담당자)로만 정하고, 근거가 없으면 미분류
 *  - 공동구매는 다른 축보다 우선([공구])
 *  - 기존 D-day·완료 상태(dday/ddayLabel/bucket/done)는 손대지 않는다
 *
 *   node --test tests/integration/deadline-kind.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEADLINE_KINDS,
  DEADLINE_KIND_COLOR,
  DEADLINE_KIND_LABEL,
  classifyDeadlineType,
  deadlineCounts,
  normalizeDeadline,
  normalizeDeadlines
} from '../../js/village-ceo.src.js';

const TODAY = '2026-12-04';

/** 2026-12-04 RTDB `/officeData/office/deadlines` 5건 — 값 그대로(수정 없음). */
const LIVE_DEADLINES = [
  {
    id: null, campaign: '아**셀 2차', platform: '레뷰', owner: '곰뎅', due: '2026-12-06',
    kind: null, type: null, category: null, status: '완료', completed: true,
    note: '시트 `1. 제품` · 발행·레뷰 제출 완료 · 화장품 후기 게시 확인'
  },
  {
    id: null, campaign: '세라젬 마스터 V7 2차', platform: '브랜드커넥트 공구', owner: '곰뎅', due: '2026-12-09',
    kind: null, type: null, category: null, status: '예정', completed: false,
    note: '리빙 · `3. 공동구매` · 공구 진행 · 가이드 확인 예정 · 작성란 공란'
  },
  {
    id: null, campaign: '아이스트 쥬비렉스 올리고 PDRN', platform: '브랜드커넥트 공구', owner: '곰뎅', due: '2026-12-09',
    kind: null, type: null, category: null, status: '예정', completed: false,
    note: '시트 `3. 공동구매` · 수락 · 공구 진행 · 수령 · 작성란 공란 = 원고 미등록'
  },
  {
    id: null, campaign: '365싱싱회수산 (오봉한상)', platform: '레뷰', owner: '꼬미', due: '2026-12-11',
    kind: null, type: null, category: null, status: '예정', completed: false,
    note: '시트 `2. 방문` · 발표 완료 · 방문일 미정 · 콘텐츠 등록 기간 · 결과 발표 예정'
  },
  {
    id: null, campaign: '포항공주횟집 (포항 구룡포 과메기)', platform: '서울오빠', owner: '꼬미', due: '2026-12-16',
    kind: null, type: null, category: null, status: '예정', completed: false,
    note: '시트 `1. 제품` · 발표 완료 · 리뷰등록 기간 · 배송형 세트 · 필수 키워드 2종'
  }
];

const EMPTY_EVIDENCE = { due: '2026-12-20' };

/** 깊은 동결 — 입력이 수정되면 예외로 드러난다. */
function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

test('유형 6종과 태그·색이 모두 정의되어 있다', () => {
  assert.deepEqual([...DEADLINE_KINDS], ['beauty', 'living', 'groupbuy', 'agency', 'poniq', 'etc']);
  const tags = DEADLINE_KINDS.map(k => DEADLINE_KIND_LABEL[k]);
  assert.deepEqual(tags, ['[뷰티]', '[리빙]', '[공구]', '[대행]', '[포니크]', '[기타]']);
  assert.equal(DEADLINE_KIND_LABEL.unknown, '미분류');
  const colors = new Set(DEADLINE_KINDS.concat(['unknown']).map(k => DEADLINE_KIND_COLOR[k]));
  assert.equal(colors.size, 7, '유형별 색이 서로 겹치지 않는다');
});

test('실제 RTDB 5건 — 원본 근거로 유형이 갈린다', () => {
  const expected = new Map([
    ['아**셀 2차', 'beauty'],
    ['세라젬 마스터 V7 2차', 'groupbuy'],
    ['아이스트 쥬비렉스 올리고 PDRN', 'groupbuy'],
    ['365싱싱회수산 (오봉한상)', 'living'],
    ['포항공주횟집 (포항 구룡포 과메기)', 'living']
  ]);
  const items = normalizeDeadlines(LIVE_DEADLINES, TODAY);
  assert.equal(items.length, 5);
  for (const item of items) {
    assert.equal(item.kind, expected.get(item.campaign), item.campaign);
    assert.equal(item.kindLabel, DEADLINE_KIND_LABEL[item.kind]);
    assert.notEqual(item.kind, 'unknown', `${item.campaign} 는 미분류가 아니다`);
  }
  assert.equal(items.filter(i => i.kindLabel === '미분류').length, 0, '미분류 0건');
});

test('공동구매는 리빙·뷰티보다 먼저 — [공구] 우선', () => {
  const groupBuyWins = [
    { campaign: '세라젬 마스터 V7 2차', platform: '브랜드커넥트 공구', owner: '곰뎅', note: '리빙 · `3. 공동구매` 78행' },
    { campaign: '리빙 공구 2차', platform: '레뷰', owner: '꼬미', note: '브랜드커넥트 공구' },
    { campaign: '뷰티 공동구매', platform: '직접', owner: '곰뎅' },
    { campaign: '무관한 이름', platform: '브랜드커넥트', owner: '곰뎅', kind: '공동구매' }
  ];
  for (const row of groupBuyWins) {
    const item = normalizeDeadline(row, TODAY);
    assert.equal(item.kind, 'groupbuy', row.campaign);
    assert.equal(item.kindLabel, '[공구]');
  }
});

test('유형 6종이 각각 분류된다', () => {
  const cases = [
    ['beauty', { campaign: '아이오셀 후기', platform: '레뷰', owner: '곰뎅' }],
    ['living', { campaign: '오봉한상 세트', platform: '레뷰', owner: '꼬미' }],
    ['groupbuy', { campaign: '마스터 V7 2차', platform: '브랜드커넥트 공구', owner: '곰뎅' }],
    ['agency', { campaign: '다원 보상사례 원고', platform: '다원', owner: '곰뎅' }],
    ['poniq', { campaign: '포니크 마그네틱 속눈썹 상세페이지', platform: '스마트스토어', owner: '꼬미' }],
    ['etc', { campaign: '기자단 인터뷰 기사', platform: '직접', owner: '채티' }]
  ];
  for (const [kind, row] of cases) {
    const item = normalizeDeadline(row, TODAY);
    assert.equal(item.kind, kind, row.campaign);
    assert.equal(item.kindLabel, DEADLINE_KIND_LABEL[kind]);
  }
});

test('근거가 없을 때만 미분류 — 추정하지 않는다', () => {
  const item = normalizeDeadline(EMPTY_EVIDENCE, TODAY);
  assert.equal(item.kind, 'unknown');
  assert.equal(item.kindLabel, '미분류');
  assert.equal(item.kindSource, 'missing');
  assert.equal(item.kindReason, null);
  assert.equal(classifyDeadlineType(null).kind, 'unknown');
  assert.equal(classifyDeadlineType({}).kind, 'unknown');
  /* 유형만 적힌 '체험단'은 업무 종류일 뿐 축이 아니다 — 계정 근거가 없으면 미분류 */
  assert.equal(normalizeDeadline({ campaign: '어떤 체험단', kind: '체험단' }, TODAY).kind, 'unknown');
});

test('분류 근거(kindSource)를 남긴다 — field / derived / missing', () => {
  assert.equal(normalizeDeadline({ campaign: 'a', type: 'beauty' }, TODAY).kindSource, 'field');
  assert.equal(normalizeDeadline({ campaign: 'a', kind: '공동구매' }, TODAY).kindSource, 'field');
  assert.equal(normalizeDeadline({ campaign: 'a', owner: '꼬미' }, TODAY).kindSource, 'derived');
  assert.equal(normalizeDeadline({ campaign: 'a' }, TODAY).kindSource, 'missing');
  assert.match(normalizeDeadline(LIVE_DEADLINES[1], TODAY).kindReason, /공구/);
});

test('D-day와 완료 상태는 기존 규칙 그대로 보존된다', () => {
  const items = normalizeDeadlines(LIVE_DEADLINES, TODAY);
  const byName = new Map(items.map(i => [i.campaign, i]));
  assert.equal(byName.get('아**셀 2차').dday, 2);
  assert.equal(byName.get('아**셀 2차').ddayLabel, 'D-2');
  assert.equal(byName.get('아**셀 2차').bucket, 'done');
  assert.equal(byName.get('아**셀 2차').done, true);
  assert.equal(byName.get('세라젬 마스터 V7 2차').dday, 5);
  assert.equal(byName.get('세라젬 마스터 V7 2차').ddayLabel, 'D-5');
  assert.equal(byName.get('세라젬 마스터 V7 2차').bucket, 'later');
  assert.equal(byName.get('포항공주횟집 (포항 구룡포 과메기)').dday, 12);
  assert.equal(byName.get('365싱싱회수산 (오봉한상)').dday, 7);
  assert.deepEqual(deadlineCounts(items, TODAY), { today: 0, soon: 0, over: 0, open: 4, total: 5 });
});

test('원본 레코드를 수정하지 않는다 — 중복 저장·되쓰기 없음', () => {
  const input = deepFreeze(JSON.parse(JSON.stringify(LIVE_DEADLINES)));
  const before = JSON.stringify(input);
  normalizeDeadlines(input, TODAY);
  assert.equal(JSON.stringify(input), before, '입력이 그대로다');
  /* 같은 입력을 두 번 넣어도 결과가 같다(누적·중복 없음) */
  assert.deepEqual(normalizeDeadlines(input, TODAY), normalizeDeadlines(input, TODAY));
});
