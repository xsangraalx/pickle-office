import test from 'node:test';
import assert from 'node:assert/strict';
import {
  weekDates, publicationDays, visitorDays, challengeView, manuscriptView, sheetLinks,
  studioItems, daangnNode, mergeStudioNodes, buildStudioRaw, createPageTransport, CHANNEL_ACCOUNTS
} from '../../modules/studio/page-source.mjs';
import {channelView, blogItems} from '../../modules/studio/source.mjs';
import {normalizeTop3} from '../../modules/studio/keyword-top3.mjs';
import {demoRaw} from '../../modules/studio/demo-fixture.mjs';

const week = { start: '2026-11-30', dates: ['11.30', '12.01', '12.02', '12.03', '12.04', '12.05', '12.06'] };
const channel = (id, extra = {}) => ({
  id, sample: false, publish_7d: [1, 2, null, 0, 3, null, null], visitors_7d: [10, 20, 30, null, 50, null, null],
  visitor_window: '11.30~12.06', visitor_through_today: true, ...extra
});

test('week slot dates follow the week start and must agree with the labels', () => {
  assert.deepEqual(weekDates(week), ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  assert.equal(weekDates({ ...week, dates: ['11.30', '12.01', '12.02', '12.03', '12.04', '12.05', '12.07'] }), null);
  assert.equal(weekDates({ start: '2026-02-30', dates: week.dates }), null);
  assert.equal(weekDates({ start: '2026-11-30' }).length, 7);
  assert.equal(weekDates(null), null);
});

test('publication and visitor days come from the real 7-slot arrays, never filled in', () => {
  const sns = { week, channels: [channel('beauty-main'), channel('living-main'), channel('clip-short'), channel('unknown-main')] };
  const published = publicationDays(sns);
  assert.deepEqual(Object.keys(published).sort(), ['mirca1004', 'xsangraalx']);
  assert.deepEqual(published.xsangraalx.map(r => [r.date, r.count]), [
    ['2026-11-30', 1], ['2026-12-01', 2], ['2026-12-03', 0], ['2026-12-04', 3]
  ]);
  const now = Date.parse('2026-12-06T12:00:00+09:00');
  const visitors = visitorDays(sns, now);
  assert.deepEqual(visitors.xsangraalx.map(r => [r.date, r.visitors]), [
    ['2026-11-30', 10], ['2026-12-01', 20], ['2026-12-02', 30], ['2026-12-04', 50]
  ]);
  assert.deepEqual(publicationDays({ week, channels: [{ ...channel('beauty-main'), sample: true }] }), {});
  assert.deepEqual(publicationDays({}), {});
});

test('today stays out of the visitor series even when the slot has a value', () => {
  const now = Date.parse('2026-12-04T12:00:00+09:00');
  const visitors = visitorDays({ week, channels: [channel('beauty-main')] }, now);
  assert.ok(!visitors.xsangraalx.some(r => r.date === '2026-12-04'));
});

test('the compact 5-slot visitor array (live /officeData/sns) is dated from visitor_window', () => {
  const live = channel('living-main', { visitors_7d: [4002, 3765, 3493, 4103, 3339], visitor_window: '11.30~12.04' });
  const visitors = visitorDays({ week, channels: [live] }, Date.parse('2026-12-07T04:00:00+09:00'));
  assert.deepEqual(visitors.mirca1004.map(r => [r.date, r.visitors]), [
    ['2026-11-30', 4002], ['2026-12-01', 3765], ['2026-12-02', 3493], ['2026-12-03', 4103], ['2026-12-04', 3339]
  ]);
  const mismatch = channel('living-main', { visitors_7d: [1, 2, 3], visitor_window: '11.30~12.04' });
  assert.deepEqual(visitorDays({ week, channels: [mismatch] }), {});
  const noWindow = channel('living-main', { visitor_window: '' });
  assert.deepEqual(visitorDays({ week, channels: [noWindow] }), {});
});

test('challenge, manuscript and sheet summaries drop anything they cannot verify', () => {
  const challenge = challengeView({
    keyword_challenge: { window: '누적', topics: [
      { topic: '뷰티', joined: 1218, tracked: 20, top3_known: 6, state: '실데이터', as_of: '2026-12-02T06:23:47+09:00' },
      { topic: '', joined: 1 }, { topic: '육아', joined: null }
    ] }
  });
  assert.equal(challenge.topics.length, 2);
  assert.equal(challenge.topics[0].joined, 1218);
  assert.equal(challenge.topics[0].top3, 6);
  assert.equal(challenge.topics[1].joined, null);
  assert.equal(challengeView({}), null);
  assert.equal(challengeView({ keyword_challenge: { topics: 'nope' } }), null);

  const manuscript = manuscriptView({ manuscripts: { note: 'n', series: [
    { name: '뷰티 (콘텐츠관리)', published: 97, ready: 114, hold: 4, ready_now: 0 },
    { name: '' }
  ] } });
  assert.equal(manuscript.series.length, 1);
  assert.equal(manuscript.series[0].published, 97);
  assert.equal(manuscript.series[0].readyNow, 0);
  assert.equal(manuscriptView({ manuscripts: {} }), null);

  const links = sheetLinks({ links: { sheets: {
    beauty: { label: '뷰티', url: 'https://docs.google.com/spreadsheets/d/abc/edit', tab: '콘텐츠관리' },
    bad: { label: 'x', url: 'https://example.com/sheet' },
    empty: {}
  } } });
  assert.deepEqual(Object.keys(links), ['beauty']);
  assert.equal(links.beauty.tab, '콘텐츠관리');
  assert.equal(sheetLinks({}), null);
});

test('item records need an identifiable work id, and links are re-checked on this side too', () => {
  const row = {
    workId: 'beauty-001', title: ' 샘플 원고 ', draftState: '발행 예정', publishedOn: '2026-12-01',
    publishedUrl: 'https://blog.naver.com/xsangraalx/22334455',
    draftUrl: 'https://docs.google.com/document/d/doc1/edit',
    imageUrl: 'https://drive.google.com/open?id=img1', imageId: 'img1',
    sheetRowUrl: 'https://docs.google.com/spreadsheets/d/sheet1/edit?gid=0#gid=0&range=B4:D4',
    body: ' 첫 줄\r\n둘째 줄 ', folderName: ' 원고ID_키워드 ', folderUrl: 'https://drive.google.com/drive/folders/fold1'
  };
  const items = studioItems({ version: 1, items: { xsangraalx: [row, { workId: 'bad id', title: 'x' }, { workId: 'ok', title: '' }] } });
  assert.deepEqual(Object.keys(items), ['xsangraalx']);
  assert.equal(items.xsangraalx.length, 1);
  const [item] = items.xsangraalx;
  assert.equal(item.title, '샘플 원고');
  assert.equal(item.body, '첫 줄\n둘째 줄');
  assert.equal(item.folderName, '원고ID_키워드');
  assert.equal(item.folderUrl, 'https://drive.google.com/drive/folders/fold1');
  assert.equal(item.publishedUrl, 'https://blog.naver.com/xsangraalx/22334455');
  assert.equal(studioItems({ version: 2, items: { xsangraalx: [row] } }) && Object.keys(studioItems({ version: 2, items: { xsangraalx: [row] } })).length, 0);
  assert.equal(studioItems(null) && Object.keys(studioItems(null)).length, 0);
});

test('the merged node prefers the new studio node and keeps the agency rows', () => {
  const legacy = { version: 1, observedAt: 10, items: { xsangraalx: [{ workId: 'old', title: '예전' }] } };
  const primary = { version: 1, observedAt: 20, items: { xsangraalx: [{ workId: 'new', title: '새' }] },
    daangn: { version: 1, partial: false, rows: [{ id: 'a', title: '당근', stage: '검수 대기' }] } };
  const merged = mergeStudioNodes(primary, legacy);
  assert.deepEqual(merged.items.xsangraalx.map(r => r.workId), ['new']);
  assert.equal(merged.observedAt, 20);
  assert.equal(merged.daangnStudio.rows.length, 1);
  assert.equal(merged.daangnStudio.partial, false);
  const onlyLegacy = mergeStudioNodes(null, legacy);
  assert.deepEqual(onlyLegacy.items.xsangraalx.map(r => r.workId), ['old']);
  assert.equal(daangnNode({ daangn: { version: 1, rows: new Array(120).fill({ id: 'x' }) } }).rows.length, 100);
  assert.equal(daangnNode({}), null);
});

test('raw keeps the shapes the studio reads, with empty item maps when nothing is connected', () => {
  const raw = buildStudioRaw({
    sns: { week, channels: [channel('beauty-main')], generated_at: '2026-12-06T23:44:00+09:00' },
    office: { manuscripts: { series: [{ name: '뷰티 (콘텐츠관리)', published: 97 }] } },
    now: Date.parse('2026-12-06T12:00:00+09:00')
  });
  assert.deepEqual(raw.keyword_top3, []);
  assert.ok(raw.publicationDays.xsangraalx.length);
  assert.ok(raw.visitorDays.xsangraalx.length);
  assert.deepEqual(raw.blogItems, {});
  assert.equal(raw.manuscripts.series[0].published, 97);
  assert.equal(raw.observedAt, '2026-12-06T23:44:00+09:00');
  const view = channelView(raw, '뷰티', Date.parse('2026-12-06T12:00:00+09:00'));
  assert.equal(view.account, CHANNEL_ACCOUNTS['beauty-main']);
  assert.deepEqual(blogItems(raw, '뷰티', view), []);
});

const ownerWin = (nodes) => {
  const calls = [];
  const owner = { uid: 'owner-uid', getIdToken: async () => 'token' };
  return {
    calls,
    VillageAccess: {
      authState: () => ({ signedIn: true, uid: 'owner-uid' }), authorize: () => true,
      status: () => ({ owner: { configured: true } }), canAccess: () => ({ allowed: true })
    },
    firebase: { auth: () => ({ currentUser: owner }) },
    fetch: async (url) => {
      calls.push(url.pathname);
      const value = nodes[url.pathname];
      if (value === undefined) return { ok: false, status: 401, text: async () => '{}' };
      const text = JSON.stringify(value);
      return { ok: true, status: 200, text: async () => text };
    }
  };
};

test('page transport reads the existing nodes only for the verified owner', async () => {
  const win = ownerWin({
    '/officeData/sns.json': { week, channels: [channel('beauty-main')], generated_at: '2026-12-06T23:44:00+09:00' },
    '/officeData/office.json': { manuscripts: { series: [{ name: '뷰티 (콘텐츠관리)', published: 97 }] } },
    '/officeData/sns/studio.json': { version: 1, observedAt: 20, items: { xsangraalx: [{ workId: 'w1', title: '원고', body: '본문' }] } },
    '/private/snsDashboard.json': { version: 1, observedAt: 10, items: { mirca1004: [{ workId: 'w2', title: '옛 원고' }] } }
  });
  const transport = createPageTransport(win, { now: Date.parse('2026-12-06T12:00:00+09:00') });
  assert.equal(transport.active(), true);
  const raw = await transport.read();
  assert.deepEqual(win.calls.sort(), ['/officeData/office.json', '/officeData/sns.json', '/officeData/sns/studio.json', '/private/snsDashboard.json']);
  assert.ok(raw.publicationDays.xsangraalx.length);
  assert.ok(raw.blogItems.xsangraalx.length && raw.blogItems.mirca1004.length);
  assert.equal(raw.manuscripts.series[0].published, 97);

  const anonymous = ownerWin({});
  anonymous.VillageAccess = { authState: () => ({ signedIn: false }), authorize: () => false, status: () => ({}), canAccess: () => ({ allowed: false }) };
  assert.equal(createPageTransport(anonymous).active(), false);
  await assert.rejects(() => createPageTransport(anonymous).read(), /소유자 확인/);
});

test('a single failed node does not blank the panel; all failed does', async () => {
  const partial = ownerWin({ '/officeData/sns.json': { week, channels: [channel('beauty-main')] } });
  const raw = await createPageTransport(partial).read();
  assert.ok(raw.publicationDays.xsangraalx.length);
  assert.deepEqual(raw.blogItems, {});
  const none = ownerWin({});
  await assert.rejects(() => createPageTransport(none).read(), /원본 조회 불가/);
});

test('the demo fixture passes the same link and item checks as the live data', () => {
  const raw = demoRaw(Date.parse('2026-12-06T12:00:00+09:00'));
  assert.equal(raw.sample, true);
  const beauty = channelView(raw, '뷰티', Date.parse('2026-12-06T12:00:00+09:00'));
  const items = blogItems(raw, '뷰티', beauty);
  assert.ok(items.length >= 3);
  assert.ok(items.every(item => item.body && item.body.includes('[샘플 원고]')));
  assert.ok(items.some(item => item.folder?.url));
  assert.ok(items.some(item => item.state === '발행 완료' && item.post));
  assert.equal(normalizeTop3(raw.keyword_top3).length, 1);
  assert.ok(raw.daangnStudio.rows.length === 2);
  const living = channelView(raw, '리빙', Date.parse('2026-12-06T12:00:00+09:00'));
  assert.equal(blogItems(raw, '리빙', living).length, 1);
  for (const account of ['xsangraalx', 'mirca1004']) {
    assert.deepEqual(raw.publicationDays[account].map(r => r.count), account === 'xsangraalx' ? [2, 1, 1, 2, 3] : [4, 4, 4, 5, 4]);
    assert.equal(raw.visitorDays[account].length, 5);
  }
});

test('duplicate channel reports preserve confirmed observations and never pass a conflicting zero', () => {
  const a=channel('beauty-main',{publish_7d:[2,0,null,4,null,null,90]});
  const b=channel('beauty-main',{publish_7d:[2,3,1,null,null,null,90]});
  for(const channels of [[a,b],[b,a]]){
    const out=publicationDays({week,channels}).xsangraalx;
    assert.deepEqual(out.slice(0,4).map(x=>x.count),[2,null,1,4]);
  }
});

test('five-day publication window crosses Monday and uses direct freshness for the active channel',()=>{
  const now=Date.parse('2026-12-07T00:03:00+09:00');
  const rows=[{date:'2026-12-06',count:0},{date:'2026-12-07',count:10}];
  const k='xsangraalx', use=stale=>({feedThrough:'2026-12-01',publicationEvidence:{[k]:{rows,stale}}});
  const view=channelView(use(false),'뷰티',now);
  assert.deepEqual(view.days.map(x=>x.date),['2026-12-02','2026-12-03','2026-12-04','2026-12-05','2026-12-06']);
  assert.deepEqual(view.days.map(x=>x.published),[null,null,null,null,0]);
  assert.equal(view.metricDelayed,false);
  assert.equal(channelView(use(true),'뷰티',now).metricDelayed,true);
  assert.equal(channelView({feedThrough:'2026-12-06'},'뷰티',now).metricDelayed,false);
  assert.equal(channelView({feedThrough:'2026-12-05'},'뷰티',now).metricDelayed,true);
});
