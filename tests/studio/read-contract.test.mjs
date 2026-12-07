import test from 'node:test';
import assert from 'node:assert/strict';
import {
  kstStamp, freshnessView, sheetLinks, manuscriptView, buildStudioRaw, CHANNEL_ACCOUNTS
} from '../../modules/studio/page-source.mjs';
import { channelView } from '../../modules/studio/source.mjs';
import { freshnessChip, mountStudio } from '../../modules/studio/panel.mjs';
import { createDom, elements, pressByText, tick } from './fake-dom.mjs';

/* 2026-12-07 16:46 KST 감사에서 확인한 실제 노드 모양을 그대로 씁니다.
 *   - sns.generated_at 09:06 = 시트 점검 파일 시각
 *   - sns.channel_board.as_of.feed 12-04 22:10 = 공개 지표 수집 시각 (3일 멈춤)
 *   - office.links.sheets = {id,label,tabs} (url 없음)
 * 개인 계정·실제 시트 id 는 넣지 않고 같은 길이의 합성 id 를 씁니다. */
const NOW = Date.parse('2026-12-07T16:46:00+09:00');
const SHEET_ID = '1SampleSheetBeauty0000000000000000';
const week = { start: '2026-11-30', dates: ['11.30', '12.01', '12.02', '12.03', '12.04', '12.05', '12.06'], end: '2026-12-06' };
const channel = (id, extra = {}) => ({
  id, sample: false, publish_7d: [2, 1, 1, 2, 3, 0, 0],
  visitors_7d: [3293, 3092, 2854, 3381, 2851], visitor_window: '11.30~12.04', visitor_through_today: true, ...extra
});
const sns = {
  generated_at: '2026-12-07T09:06:00+09:00', week,
  channel_board: { as_of: { feed: '2026-12-04T22:10:25+09:00', keyword_challenge: '2026-12-04T22:11:03+09:00' } },
  channels: [channel('beauty-main'), channel('living-main')]
};
const office = {
  generated_at: '2026-12-07T09:06:00+09:00',
  links: { sheets: {
    beauty: { id: SHEET_ID, label: '뷰티 자동화', tabs: [{ gid: 0, name: '콘텐츠관리' }, { gid: 745522154, name: '순위이력' }] },
    living: { id: '1SampleSheetLiving0000000000000000', label: '리빙 자동화', tabs: [{ gid: 1203, name: '콘텐츠관리' }] }
  } },
  manuscripts: { series: [
    { name: '리빙 (콘텐츠관리)', channel: '리빙', published: 34, hold: 13, ready_now: 11, count: 110 }
  ] }
};
const raw = buildStudioRaw({ sns, office, now: NOW });

test('kstStamp keeps one KST display form and refuses what it cannot read', () => {
  assert.equal(kstStamp('2026-12-04T22:10:25+09:00'), '12-04 22:10');
  assert.equal(kstStamp('2026-12-07T09:06:00+09:00'), '12-07 09:06');
  assert.equal(kstStamp(Date.parse('2026-12-04T13:10:25Z')), '12-04 22:10');
  assert.equal(kstStamp('2026-12-04'), '12-04 --:--');
  assert.equal(kstStamp('2026-12-04T22:10'), '12-04 22:10');
  assert.equal(kstStamp(''), null);
  assert.equal(kstStamp(null), null);
  assert.equal(kstStamp('nope'), null);
});

test('freshness keeps the sheet check time apart from the metric feed time', () => {
  const fresh = freshnessView(sns, office);
  assert.equal(fresh.sheetAt, '12-07 09:06');
  assert.equal(fresh.feedAt, '12-04 22:10');
  assert.equal(fresh.challengeAt, '12-04 22:11');
  assert.equal(fresh.feedThrough, '2026-12-04');
  assert.equal(raw.feedThrough, '2026-12-04');
  assert.equal(raw.weekEnd, '2026-12-06');
  /* channel_board 가 없는 옛 페이로드: 지표 시각을 지어내지 않습니다. */
  const legacy = freshnessView({ generated_at: '2026-12-07T09:06:00+09:00', week }, {});
  assert.deepEqual(legacy, { sheetAt: '12-07 09:06' });
  assert.equal(freshnessView({}, {}), null);
  assert.equal(buildStudioRaw({ sns: { week }, now: NOW }).feedThrough, null);
});

test('the source chip writes both times when they differ, and one when they agree', () => {
  const dual = freshnessChip(raw.freshness, { observedAt: raw.observedAt });
  assert.equal(dual.text, '실데이터 · 시트 12-07 09:06 / 지표 12-04 22:10');
  assert.match(dual.title, /키챌 12-04 22:11/);
  const same = freshnessChip({ sheetAt: '12-07 09:06', feedAt: '12-07 09:06' });
  assert.equal(same.text, '실데이터 · 시트 12-07 09:06');
  const feedOnly = freshnessChip({ feedAt: '12-04 22:10' });
  assert.equal(feedOnly.text, '실데이터 · 지표 12-04 22:10');
  assert.equal(freshnessChip({}, { observedAt: '2026-12-07T09:06:00+09:00' }).text, '실데이터 · 2026-12-07 09:06');
  assert.equal(freshnessChip({}, {}).text, '실데이터');
  assert.equal(freshnessChip(raw.freshness, { sample: true }).text, '합성 데모 · 실제 값 아님');
});

test('day slots after the metric feed are 미확인, not 0 — and confirmed 0 stays 0', () => {
  const view = channelView(raw, '뷰티', NOW);
  assert.deepEqual(view.days.map(d => [d.date, d.published]), [
    ['2026-12-02', 1], ['2026-12-03', 2], ['2026-12-04', 3],
    ['2026-12-05', null], ['2026-12-06', null]
  ]);
  assert.equal(view.feedThrough, '2026-12-04');
  assert.equal(view.metricDelayed, true);

  /* 수집이 오늘까지 끝난 경우: 주말 0은 실제 0입니다. */
  const fresh = channelView({ ...raw, feedThrough: '2026-12-07' }, '뷰티', NOW);
  assert.deepEqual(fresh.days.map(d => d.published), [1, 2, 3, 0, 0]);
  assert.equal(fresh.metricDelayed, false);

  /* 수집 시각을 모르고 주간 창이 지난 주인 페이로드: 0만 미확인(0이 아닌 값은 확정으로 남김). */
  const noFeed = channelView({ ...raw, feedThrough: null, weekEnd: '2026-12-06' }, '뷰티', NOW);
  assert.deepEqual(noFeed.days.map(d => d.published), [1, 2, 3, null, null]);
  assert.equal(noFeed.metricDelayed, true);
  /* 창이 오늘까지면 아무것도 지우지 않습니다(기존 동작 유지). */
  const current = channelView({ ...raw, feedThrough: null, weekEnd: '2026-12-07' }, '뷰티', NOW);
  assert.deepEqual(current.days.map(d => d.published), [1, 2, 3, 0, 0]);
  assert.equal(current.metricDelayed, false);
});

test('sheet links are built from {id,tabs} instead of being dropped', () => {
  const links = sheetLinks(office);
  assert.equal(links.beauty.url, `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit#gid=0`);
  assert.equal(links.beauty.tab, '콘텐츠관리');
  assert.equal(links.beauty.label, '뷰티 자동화');
  assert.equal(links.living.url, 'https://docs.google.com/spreadsheets/d/1SampleSheetLiving0000000000000000/edit#gid=1203');

  const idOnly = sheetLinks({ links: { sheets: { x: { id: SHEET_ID, label: 'x' } } } });
  assert.equal(idOnly.x.url, `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`);
  assert.equal(idOnly.x.tab, null);

  /* url 이 있던 옛 모양도 그대로 읽습니다. */
  const legacy = sheetLinks({ links: { sheets: { y: { label: 'y', url: `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`, tab: '콘텐츠관리' } } } });
  assert.equal(legacy.y.url, `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`);
  assert.equal(legacy.y.tab, '콘텐츠관리');

  /* 이상한 id·없는 gid 는 링크를 만들지 않습니다(추측 금지). */
  assert.equal(sheetLinks({ links: { sheets: { z: { id: 'short', label: 'z' } } } }), null);
  assert.equal(sheetLinks({ links: { sheets: { z: { id: SHEET_ID, tabs: [{ gid: -1, name: 'x' }] } } } }).z.url,
    `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`);
  assert.equal(sheetLinks({ links: { sheets: { z: { id: 'javascript:alert(1)//paper' } } } }), null);
});

test('manuscript numbers carry the sheet check time they were computed at', () => {
  const view = manuscriptView(office);
  assert.equal(view.source, '시트 집계');
  assert.equal(view.asOf, '12-07 09:06');
  assert.equal(manuscriptView({ manuscripts: { series: [{ name: 'x' }] } }).asOf, null);
});

/* ── 실제 패널이 그리는 글자 ────────────────────────────────── */

function mountPanel(data, options = {}) {
  const { doc, root } = createDom();
  const win = { document: doc, removeEventListener() {}, addEventListener() {} };
  const transport = () => ({ active: () => true, read: async () => data });
  const cleanup = mountStudio(root, { win, transport, now: options.now ?? NOW });
  return { root, cleanup };
}

test('the panel shows both times and does not draw a stale 0 as a confirmed count', async () => {
  const { root, cleanup } = mountPanel(raw);
  await tick();
  const text = root.textContent;
  assert.match(text, /실데이터 · 시트 12-07 09:06 \/ 지표 12-04 22:10/);
  assert.match(text, /2026-12-02 발행 1건/);
  assert.match(text, /2026-12-03 발행 2건/);
  assert.match(text, /2026-12-04 발행 3건/);
  for (const date of ['2026-12-05', '2026-12-06']) {
    assert.match(text, new RegExp(`${date} 발행 미확인`));
    assert.doesNotMatch(text, new RegExp(`${date} 발행 0건`));
  }
  assert.match(text, /지표 12-04 이후 미수집\(빈 칸은 0이 아니라 미확인\)/);
  cleanup();
});

test('the panel renders the sheet shortcut button that used to be always missing', async () => {
  const { root, cleanup } = mountPanel(raw);
  await tick();
  const hrefs = elements(root, el => el.tagName === 'A' && el.href).map(el => el.href);
  assert.ok(hrefs.includes(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit#gid=0`), hrefs.join(','));
  assert.ok(hrefs.some(href => href.endsWith('/edit#gid=1203')), hrefs.join(','));
  cleanup();
});

test('empty manuscript cards say 미적재 and point at the sheet-count block', async () => {
  const { root, cleanup } = mountPanel(raw);
  await tick();
  assert.match(root.textContent, /원고 현황 · 시트 집계 · 12-07 09:06 기준/);
  pressByText(root, '원고 관리');
  const text = root.textContent;
  assert.match(text, /원고 단위 기록 0건\(미적재\)/);
  assert.match(text, /카드 0건은 원고가 없다는 뜻이 아닙니다/);
  assert.match(text, /발행 34건/);
  pressByText(root, '발행 관리');
  assert.match(root.textContent, /발행 단계 개별 카드가 없습니다/);
  cleanup();
});

test('a missing metric feed is labelled instead of silently drawn', async () => {
  const legacy = buildStudioRaw({ sns: { ...sns, channel_board: null }, office, now: NOW });
  const { root, cleanup } = mountPanel(legacy);
  await tick();
  assert.match(root.textContent, /실데이터 · 시트 12-07 09:06(?! \/ 지표)/);
  cleanup();
});

test('channel accounts still map to the same record ids the feed uses', () => {
  assert.equal(CHANNEL_ACCOUNTS['beauty-main'], 'xsangraalx');
  assert.equal(CHANNEL_ACCOUNTS['living-main'], 'mirca1004');
});
