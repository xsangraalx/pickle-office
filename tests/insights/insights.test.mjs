/**
 * 무작위 인사이트 모델 테스트 — **합성 데이터만** 씁니다.
 * 실행: node --test tests/insights/
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TYPE,
  TYPE_META,
  TYPE_ORDER,
  MAX_IMAGES,
  buildBoardView,
  buildCard,
  buildMetrics,
  classifyInsight,
  deriveTitle,
  extractTags,
  extractUrl,
  findDuplicate,
  formatWhen,
  hasImageBytes,
  hostOf,
  imagesOf,
  makeInsight,
  normalizeImages,
  normalizeUrl,
  stripImageBytes
} from '../../integration/insights/insights.mjs';
import { SEED_ITEMS } from '../../integration/insights/seeds.mjs';
import { createInsightsStore, PENDING_KEY } from '../../integration/insights/insights-store.mjs';

const NOW = Date.parse('2026-12-06T12:00:00.000Z');

function fakeStorage() {
  const map = new Map();
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: key => { map.delete(key); },
    dump: () => Object.fromEntries(map)
  };
}

function jsonResponse(value, { status = 200 } = {}) {
  return async () => ({ ok: status >= 200 && status < 300, status, json: async () => value });
}

/* ------------------------------------------------------------------ 분류 */
test('분류 — 툴 목록에 있는 주소는 툴', () => {
  const verdict = classifyInsight({ text: '영상·PDF를 올리면 표로 정리', url: 'https://notebooklm.google.com/' });
  assert.equal(verdict.type, TYPE.TOOL);
  assert.match(verdict.reasons.join(' '), /툴 목록/);
});

test('분류 — 프롬프트 문구가 여러 개면 프롬프트', () => {
  const verdict = classifyInsight({ text: '아래 형식으로 정리해줘. 규칙은 3개야. 붙여넣기 해줘.' });
  assert.equal(verdict.type, TYPE.PROMPT);
});

test('분류 — 짧고 따옴표가 있으면 명언', () => {
  const verdict = classifyInsight({ text: '“의무감으로 좋은 일 하지 말자.”' });
  assert.equal(verdict.type, TYPE.QUOTE);
});

test('분류 — 사업·수익 단어가 여러 개면 아이디어', () => {
  const verdict = classifyInsight({ text: '디지털 상품 아이디어. 수익화하고 매출 확인까지.' });
  assert.equal(verdict.type, TYPE.IDEA);
});

test('분류 — 뚜렷하지 않으면 지식, 직접 고른 유형은 그대로', () => {
  assert.equal(classifyInsight({ text: '표를 쓰면 AI가 읽기 쉽다' }).type, TYPE.KNOWLEDGE);
  const forced = classifyInsight({ text: '표를 쓰면 AI가 읽기 쉽다', type: TYPE.IDEA });
  assert.equal(forced.type, TYPE.IDEA);
  assert.equal(forced.confidence, 'high');
});

test('분류 — 긴 문장은 따옴표가 있어도 명언으로 두지 않는다', () => {
  const long = '“' + '아주 긴 설명 '.repeat(40) + '”';
  assert.equal(classifyInsight({ text: long }).type === TYPE.QUOTE, false);
});

/* ------------------------------------------------------------------ 태그 */
test('태그 — 사전 매칭 + 해시태그, 최대 4개', () => {
  const tags = extractTags('네이버 블로그 키워드 정리 #뷰티 #원고', ['추가']);
  assert.ok(tags.includes('블로그'));
  assert.ok(tags.includes('뷰티'));
  assert.ok(tags.length <= 4);
});

/* ---------------------------------------------------------------- 주소 */
test('주소 정규화 — www·추적 파라미터·끝 슬래시 제거', () => {
  assert.equal(
    normalizeUrl('https://www.Example.com/path/?utm_source=ig&fbclid=1'),
    'example.com/path'
  );
  assert.equal(hostOf('https://www.photopea.com/'), 'photopea.com');
  assert.equal(extractUrl('툴: https://animejs.com.'), 'https://animejs.com');
});

/* ---------------------------------------------------------------- 중복 */
test('중복 — 같은 링크는 url, 내 항목의 같은 제목은 title', () => {
  const items = [makeInsight({ text: 'NotebookLM https://notebooklm.google.com 표 정리', type: TYPE.TOOL }, { now: NOW })];
  const byUrl = findDuplicate(items, { url: 'https://www.notebooklm.google.com/?utm_source=x', title: '다른 제목', type: TYPE.TOOL });
  assert.equal(byUrl && byUrl.on, 'url');
  const byTitle = findDuplicate(items, { title: 'NotebookLM 표 정리', type: TYPE.TOOL });
  assert.equal(byTitle && byTitle.on, 'title');
  assert.equal(findDuplicate(items, { title: '전혀 다른 것', type: TYPE.TOOL }), null);
});

/* ----------------------------------------------------------------- 항목 */
test('항목 — 제목은 링크를 빼고, 유무료는 안 적혀 있으면 미표기', () => {
  const item = makeInsight({ text: 'Sortfeed https://sortfeed.com 인스타 사진 저장' }, { now: NOW });
  assert.equal(item.title, 'Sortfeed 인스타 사진 저장');
  assert.equal(item.type, TYPE.TOOL);
  assert.equal(item.toolName, 'Sortfeed');
  assert.equal(item.free, 'unknown');
  assert.equal(item.applied, false);
  assert.equal(item.seed, false);
  assert.equal(item.createdAt, new Date(NOW).toISOString());
  assert.ok(item.tags.length > 0);
});

test('항목 — 명언은 원문을 그대로 두고 한 줄 적용은 비어 있다', () => {
  const item = makeInsight({ text: '“기록이 자산이다.”', type: TYPE.QUOTE }, { now: NOW });
  assert.equal(item.type, TYPE.QUOTE);
  const card = buildCard(item, NOW);
  assert.equal(card.quote.original, '“기록이 자산이다.”');
  assert.equal(card.quote.hasNote, false);
  assert.equal(card.quote.note, '');
});

test('항목 — 직접 고른 유형은 자동 분류를 이긴다', () => {
  const item = makeInsight({ text: 'https://photopea.com', type: TYPE.IDEA }, { now: NOW });
  assert.equal(item.type, TYPE.IDEA);
});

/* ----------------------------------------------------------------- 지표 */
test('지표 — 전체/이번 주/오늘/적용 후보, 예시는 따로', () => {
  const items = [
    makeInsight({ text: '오늘 것', type: TYPE.KNOWLEDGE }, { now: NOW }),
    { ...makeInsight({ text: '열흘 전 것', type: TYPE.KNOWLEDGE }, { now: NOW }), createdAt: '2026-11-26T01:00:00.000Z' },
    { ...makeInsight({ text: '적용', type: TYPE.KNOWLEDGE }, { now: NOW }), applied: true }
  ];
  const metrics = buildMetrics([...items, ...SEED_ITEMS], NOW);
  assert.equal(metrics.mine, 3);
  assert.equal(metrics.total, 3 + SEED_ITEMS.length);
  assert.equal(metrics.applied, 1);
  assert.equal(metrics.week, 2);
  assert.equal(metrics.today, 2);
  assert.equal(metrics.seeds, SEED_ITEMS.length);
});

/* ---------------------------------------------------------------- 화면 */
test('화면 — 필터 칩 개수·필터 적용·검색', () => {
  const items = [
    makeInsight({ text: '“짧은 명언”', type: TYPE.QUOTE }, { now: NOW }),
    makeInsight({ text: 'https://photopea.com 디자인 툴', type: TYPE.TOOL }, { now: NOW }),
    makeInsight({ text: '네이버 블로그 원칙 정리', type: TYPE.KNOWLEDGE }, { now: NOW })
  ];
  const all = buildBoardView({ items, seeds: [], now: NOW });
  assert.equal(all.cards.length, 3);
  assert.equal(all.filters[0].count, 3);
  assert.equal(all.filters.find(chip => chip.id === TYPE.TOOL).count, 1);

  const tools = buildBoardView({ items, seeds: [], filter: TYPE.TOOL, now: NOW });
  assert.equal(tools.cards.length, 1);
  assert.equal(tools.cards[0].type, TYPE.TOOL);

  const searched = buildBoardView({ items, seeds: [], query: '블로그', now: NOW });
  assert.equal(searched.cards.length, 1);
  assert.equal(searched.cards[0].type, TYPE.KNOWLEDGE);
});

test('화면 — 지운 예시는 다시 나오지 않고, 빈 상태 문구가 있다', () => {
  const dismissed = [SEED_ITEMS[0].id];
  const view = buildBoardView({ seeds: SEED_ITEMS, dismissed, now: NOW });
  assert.equal(view.cards.length, SEED_ITEMS.length - 1);
  assert.equal(view.cards.some(card => card.id === SEED_ITEMS[0].id), false);
  const empty = buildBoardView({ items: [], seeds: [], now: NOW });
  assert.ok(empty.empty && empty.empty.title);
});

test('화면 — 유형별 카드 필드(툴=이름·링크·용도·유무료, 지식=요약·복사)', () => {
  const tool = buildCard(makeInsight({ text: 'Photopea https://photopea.com 설치 없이 쓰는 무료 포토샵', type: TYPE.TOOL }, { now: NOW }), NOW);
  assert.equal(tool.tool.name, 'Photopea');
  assert.equal(tool.tool.url, 'https://photopea.com');
  assert.equal(tool.tool.free, 'free');
  assert.match(tool.tool.use, /포토샵/);

  const knowledge = buildCard(makeInsight({ text: '표를 쓰면 AI가 읽기 쉽다. 표는 요약이 쉽다.', type: TYPE.KNOWLEDGE }, { now: NOW }), NOW);
  assert.match(knowledge.knowledge.summary, /표/);
  assert.match(knowledge.knowledge.copyText, /AI가 읽기 쉽다/);
});

test('시각 표기 — 오늘/어제/날짜', () => {
  assert.match(formatWhen(NOW, NOW), /^오늘/);
  assert.match(formatWhen(NOW - 86400000, NOW), /^어제/);
  assert.match(formatWhen('2026-11-26T01:00:00.000Z', NOW), /^11-26/);
});

/* ----------------------------------------------------------------- 예시 */
test('예시 데이터 — id 중복 없음, 유형 유효, 출처·시각 있음', () => {
  const ids = new Set();
  for (const seed of SEED_ITEMS) {
    assert.equal(ids.has(seed.id), false, `중복 id: ${seed.id}`);
    ids.add(seed.id);
    assert.ok(TYPE_ORDER.includes(seed.type), `유형 오류: ${seed.id}`);
    assert.equal(seed.seed, true);
    assert.ok(seed.source && seed.source.length > 0);
    assert.ok(Number.isFinite(Date.parse(seed.createdAt)));
    assert.ok(seed.title && seed.title.length > 0);
  }
  assert.ok(SEED_ITEMS.length >= 8, '빈 화면이 되지 않도록 예시를 8건 이상 둡니다');
});

test('예시 데이터 — 모든 유형이 최소 1건씩 들어 있다', () => {
  for (const type of TYPE_ORDER) {
    assert.ok(SEED_ITEMS.some(seed => seed.type === type), `${TYPE_META[type].label} 예시가 없습니다`);
  }
});

/* ---------------------------------------------------------------- 저장소 */
test('저장소 — 로그인 없음: localStorage 에 넣고 읽는다', async () => {
  const storage = fakeStorage();
  const store = createInsightsStore({
    databaseURL: 'https://example.test',
    getSession: async () => null,
    storage,
    clock: () => NOW
  });
  const item = makeInsight({ text: '로컬 저장', type: TYPE.KNOWLEDGE }, { now: NOW });
  const saved = await store.put(item);
  assert.equal(saved.stored, 'local');
  const data = await store.load();
  assert.equal(data.storage.mode, 'local');
  assert.equal(data.items.length, 1);
  assert.equal(data.items[0].id, item.id);

  await store.remove(item.id);
  assert.equal((await store.load()).items.length, 0);
});

test('저장소 — 로그인: 비공개 경로에서 읽고 쓴다', async () => {
  let stored = {};
  let lastUrl = '';
  const fetcher = async (url, options) => {
    lastUrl = url;
    if (options && options.method === 'PUT') {
      const item = JSON.parse(options.body);
      stored = { ...stored, [item.id]: item };
      return { ok: true, status: 200, json: async () => item };
    }
    return { ok: true, status: 200, json: async () => stored };
  };
  const store = createInsightsStore({
    databaseURL: 'https://example.test',
    getSession: async () => ({ uid: 'uid-test', token: 'token-test' }),
    fetcher,
    storage: fakeStorage(),
    clock: () => NOW
  });
  const item = makeInsight({ text: '비공개 저장', type: TYPE.KNOWLEDGE }, { now: NOW });
  const saved = await store.put(item);
  assert.equal(saved.stored, 'live');
  assert.match(lastUrl, /insightsPrivate\/uid-test\/items\//);
  const data = await store.load();
  assert.equal(data.storage.mode, 'live');
  assert.equal(data.items.length, 1);
});

test('저장소 — 권한 거절(403)이면 로컬에 보관하고 다음에 한 번 더 올린다', async () => {
  const storage = fakeStorage();
  const denied = async (url, options) => {
    if (options && options.method === 'PUT') return { ok: false, status: 403, json: async () => null };
    return { ok: false, status: 403, json: async () => null };
  };
  const store = createInsightsStore({
    databaseURL: 'https://example.test',
    getSession: async () => ({ uid: 'uid-test', token: 'token-test' }),
    fetcher: denied,
    storage,
    clock: () => NOW
  });
  const item = makeInsight({ text: '권한 거절', type: TYPE.KNOWLEDGE }, { now: NOW });
  const saved = await store.put(item);
  assert.equal(saved.stored, 'pending');
  assert.equal(saved.warning, 'PERMISSION_DENIED');
  assert.ok(storage.getItem(PENDING_KEY));

  const offline = await store.load();
  assert.ok(offline.error);
  assert.equal(offline.items.length, 1);
  assert.equal(offline.storage.mode, 'local');
});

test('저장소 — 밀린 항목은 읽기가 되는 순간 같은 id 로 올라간다', async () => {
  const storage = fakeStorage();
  const item = makeInsight({ text: '밀린 항목', type: TYPE.KNOWLEDGE }, { now: NOW });
  storage.setItem(PENDING_KEY, JSON.stringify([item]));

  const remote = {};
  const uploaded = [];
  const fetcher = async (url, options) => {
    if (options && options.method === 'PUT') {
      const body = JSON.parse(options.body);
      uploaded.push(body.id);
      remote[body.id] = body;
      return { ok: true, status: 200, json: async () => body };
    }
    if (url.includes('/meta')) return { ok: true, status: 200, json: async () => null };
    return { ok: true, status: 200, json: async () => remote };
  };
  const store = createInsightsStore({
    databaseURL: 'https://example.test',
    getSession: async () => ({ uid: 'uid-test', token: 'token-test' }),
    fetcher,
    storage,
    clock: () => NOW
  });
  const data = await store.load();
  assert.deepEqual(uploaded, [item.id]);
  assert.equal(data.items.length, 1);
  assert.equal(data.storage.mode, 'live');
  assert.equal(JSON.parse(storage.getItem(PENDING_KEY) || '[]').length, 0);
});

test('저장소 — 응답 실패를 성공으로 돌려주지 않는다', async () => {
  const store = createInsightsStore({
    databaseURL: 'https://example.test',
    getSession: async () => ({ uid: 'uid-test', token: 'token-test' }),
    fetcher: jsonResponse(null, { status: 500 }),
    storage: fakeStorage(),
    clock: () => NOW
  });
  const saved = await store.put(makeInsight({ text: '서버 오류', type: TYPE.KNOWLEDGE }, { now: NOW }));
  assert.equal(saved.ok, false);
});

test('제목 도출 — 빈 글은 링크 이름으로', () => {
  assert.equal(deriveTitle({ text: '', url: 'https://photopea.com', type: TYPE.TOOL }), 'Photopea');
});

/* ----------------------------------------------------------------- 사진 */
function photo(index, extra = {}) {
  return { key: `p${index}`, name: `사진 ${index}.jpg`, mime: 'image/jpeg', dataUrl: `data:image/jpeg;base64,AAAA${index}`, width: 800, height: 600, ...extra };
}

test('사진 — 한 인사이트에 최대 10장까지만 담는다', () => {
  assert.equal(MAX_IMAGES, 10);
  const many = Array.from({ length: 13 }, (_, index) => photo(index + 1));
  const items = makeInsight({ text: '캡처 모음', images: many }, { now: NOW });
  assert.equal(items.images.length, 10);
  assert.equal(items.images[0].name, '사진 1.jpg');
  assert.equal(items.images[9].name, '사진 10.jpg');
  assert.equal(normalizeImages(many).length, 10);
});

test('사진 — 드라이브 참조는 그대로, 빈 값은 버린다', () => {
  const ref = { key: 'p1', name: '캡처', mime: 'image/jpeg', driveFileId: 'file-1', driveUrl: 'https://drive.google.com/file/d/file-1/view', thumbUrl: 'https://lh3.googleusercontent.com/t=w800', width: 800, height: 600, size: 1234 };
  const item = makeInsight({ text: '드라이브 사진', images: [ref, null, {}, { name: '빈 것' }] }, { now: NOW });
  assert.equal(item.images.length, 1);
  assert.equal(item.images[0].driveFileId, 'file-1');
  assert.equal(item.images[0].thumbUrl, 'https://lh3.googleusercontent.com/t=w800');
  assert.equal(item.images[0].dataUrl, undefined, '참조만 있으면 바이트 없음');
  assert.equal(item.images[0].localOnly, undefined);
});

test('사진 — 옛 단일 image 입력도 읽는다', () => {
  const legacy = makeInsight({ text: '옛 형식', image: { dataUrl: 'data:image/png;base64,AA', width: 10, height: 20 } }, { now: NOW });
  assert.equal(legacy.images.length, 1);
  assert.equal(legacy.images[0].localOnly, true);
  assert.equal(imagesOf({ image: { dataUrl: 'data:image/png;base64,AA' } }).length, 1);
  assert.equal(imagesOf({}).length, 0);
});

test('사진 — RTDB 로 보낼 때는 바이트를 떼고 참조·표시만 남긴다', () => {
  const item = makeInsight({
    text: '혼합 사진',
    images: [
      photo(1),
      { key: 'p2', name: '드라이브', mime: 'image/jpeg', driveFileId: 'file-2', thumbUrl: 'https://lh3.googleusercontent.com/t=w800' }
    ]
  }, { now: NOW });
  assert.equal(hasImageBytes(item), true);
  const remote = stripImageBytes(item);
  assert.equal(hasImageBytes(remote), false);
  assert.equal(JSON.stringify(remote).includes('data:image'), false);
  assert.equal(remote.images[0].localOnly, true, '바이트만 있던 사진은 기기 전용으로 표시');
  assert.equal(remote.images[1].driveFileId, 'file-2');
  assert.equal(item.images[0].dataUrl.startsWith('data:image'), true, '원본 항목은 그대로 둔다');
});

test('카드 — 사진 목록은 화면용 주소·드라이브 링크로 그린다', () => {
  const item = makeInsight({
    text: '카드 사진',
    images: [
      { key: 'a', name: '기기 사진', dataUrl: 'data:image/jpeg;base64,AA' },
      { key: 'b', name: '드라이브 사진', driveFileId: 'file-9', driveUrl: 'https://drive.google.com/file/d/file-9/view', thumbUrl: 'https://lh3.googleusercontent.com/t=w800' }
    ]
  }, { now: NOW });
  const card = buildCard(item, NOW);
  assert.equal(card.images.length, 2);
  assert.match(card.images[0].src, /^data:image/);
  assert.equal(card.images[0].localOnly, true);
  assert.equal(card.images[1].src, 'https://lh3.googleusercontent.com/t=w800');
  assert.equal(card.images[1].driveFileId, 'file-9');
  assert.equal(card.images[1].localOnly, false);
  assert.equal(card.image, card.images[0].src);
});

test('저장소 — 비공개 저장소에는 사진 바이트를 올리지 않는다', async () => {
  let body = null;
  const fetcher = async (url, options) => {
    if (options && options.method === 'PUT') {
      body = JSON.parse(options.body);
      return { ok: true, status: 200, json: async () => body };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  };
  const store = createInsightsStore({
    databaseURL: 'https://example.test',
    getSession: async () => ({ uid: 'uid-test', token: 'token-test' }),
    fetcher,
    storage: fakeStorage(),
    clock: () => NOW
  });
  const item = makeInsight({ text: '사진 있는 항목', images: [photo(1), photo(2)] }, { now: NOW });
  const saved = await store.put(item);
  assert.equal(saved.stored, 'live');
  assert.ok(body, 'PUT 이 있었습니다');
  assert.equal(JSON.stringify(body).includes('data:image'), false, 'RTDB 본문에 사진 바이트 없음');
  assert.equal(body.images.length, 2, '사진 자리는 남습니다(기기 전용 표시)');
  assert.equal(body.images[0].localOnly, true);
});

test('저장소 — 로컬 보관함은 사진을 그대로 두고, 공간이 차면 실패로 알린다', async () => {
  const storage = fakeStorage();
  const store = createInsightsStore({
    databaseURL: 'https://example.test',
    getSession: async () => null,
    storage,
    clock: () => NOW
  });
  const saved = await store.put(makeInsight({ text: '로컬 사진', images: [photo(1)] }, { now: NOW }));
  assert.equal(saved.stored, 'local');
  const data = await store.load();
  assert.match(data.items[0].images[0].dataUrl, /^data:image/);

  const full = createInsightsStore({
    databaseURL: 'https://example.test',
    getSession: async () => null,
    storage: { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); }, removeItem: () => {} },
    clock: () => NOW
  });
  const failed = await full.put(makeInsight({ text: '공간 없음', images: [photo(2)] }, { now: NOW }));
  assert.equal(failed.ok, false);
  assert.equal(failed.error, 'LOCAL_FULL');
});
