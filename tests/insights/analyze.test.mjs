/**
 * 링크·캡처 자동 분류와 러닝센터 라우팅 테스트 (2026-12-07) — **합성 데이터만** 씁니다.
 * 실행: node --test tests/insights/
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import {
  COURSE_HOSTS,
  analyzeCapture,
  analyzeLink,
  buildLearningItem,
  classifyByUrl,
  learningCategoryOf,
  learningIdFor
} from '../../integration/insights/analyze.mjs';
import {
  DESTINATION,
  TITLE_SOURCE,
  TYPE,
  applyEdits,
  makeInsight,
  normalizeUrl
} from '../../integration/insights/insights.mjs';
import { createLearningStore } from '../../integration/insights/learning-store.mjs';

const NOW = Date.parse('2026-12-07T01:00:00.000Z');

function jsonOnce(value, { status = 200 } = {}) {
  return async () => ({ ok: status >= 200 && status < 300, status, json: async () => value });
}

const noFetch = async () => { throw new Error('네트워크를 쓰면 안 되는 경우'); };

/* ------------------------------------------------------- 주소 규칙 분류 */
test('분류 — 강의 사이트는 강의·러닝센터로', () => {
  for (const [host, name] of [['inflearn.com', '인프런'], ['class101.net', '클래스101'], ['kmooc.kr', 'K-MOOC']]) {
    const verdict = classifyByUrl({ url: `https://www.${host}/course/ai-101` });
    assert.equal(verdict.type, TYPE.COURSE, host);
    assert.equal(verdict.destination, DESTINATION.LEARNING, host);
    assert.equal(verdict.platform, name);
  }
});

test('분류 — 툴·블로그·프롬프트 사이트는 아카이브로', () => {
  assert.equal(classifyByUrl({ url: 'https://github.com/owner/repo' }).type, TYPE.TOOL);
  assert.equal(classifyByUrl({ url: 'https://blog.naver.com/x/1' }).type, TYPE.KNOWLEDGE);
  assert.equal(classifyByUrl({ url: 'https://promptbase.com/prompt/1' }).type, TYPE.PROMPT);
  assert.equal(classifyByUrl({ url: 'https://promptbase.com/prompt/1' }).destination, DESTINATION.ARCHIVE);
});

test('분류 — 사전에 없는 주소도 강의 경로·글 단서로 알아본다', () => {
  const byPath = classifyByUrl({ url: 'https://school.example.com/course/ai-automation' });
  assert.equal(byPath.type, TYPE.COURSE);
  assert.equal(byPath.destination, DESTINATION.LEARNING);
  const byText = classifyByUrl({ url: 'https://example.com/abc', text: 'AI 자동화 강의 커리큘럼 정리' });
  assert.equal(byText.type, TYPE.COURSE);
});

test('분류 — 주소도 단서도 없으면 지식·아카이브', () => {
  const verdict = classifyByUrl({ text: '표를 쓰면 AI가 읽기 쉽다' });
  assert.equal(verdict.type, TYPE.KNOWLEDGE);
  assert.equal(verdict.destination, DESTINATION.ARCHIVE);
});

/* --------------------------------------------------------- 링크 분석 */
test('분석 — 인프런 링크만 던져도 호스트·경로로 강의, 제목은 URL에서', async () => {
  const result = await analyzeLink({ url: 'https://www.inflearn.com/course/ai-automation-basic' }, { fetcher: noFetch });
  assert.equal(result.type, TYPE.COURSE);
  assert.equal(result.destination, DESTINATION.LEARNING);
  assert.equal(result.platform, '인프런');
  assert.match(result.title, /인프런/);
  assert.notEqual(result.title, 'inflearn.com');
  assert.equal(result.verified, false, '메타데이터를 못 가져왔으면 확인된 값이 없습니다');
  assert.equal(result.summary, '', '확인하지 못한 요약을 만들지 않습니다');
  assert.equal(result.needsTitle, false, '주소 경로에서 제목 조각을 얻었습니다');
  assert.ok(result.reasons.some(reason => reason.includes('인프런')));
});

test('분석 — 숫자 id 뿐인 상품 주소는 제목 미확인으로 표시', async () => {
  const result = await analyzeLink({ url: 'https://class101.net/products/123456789' }, { fetcher: noFetch });
  assert.equal(result.title, 'Class101');
  assert.equal(result.needsTitle, true);
  assert.equal(result.titleSource, TITLE_SOURCE.HOST);
});

test('분석 — GitHub 저장소는 API 설명을 제목·요약으로', async () => {
  const result = await analyzeLink({ url: 'https://github.com/owner/repo' }, {
    fetcher: jsonOnce({ full_name: 'owner/repo', description: '무료 자동화 도구', language: 'JavaScript', topics: ['automation'], stargazers_count: 1200 })
  });
  assert.equal(result.type, TYPE.TOOL);
  assert.equal(result.destination, DESTINATION.ARCHIVE);
  assert.equal(result.title, 'owner/repo');
  assert.match(result.summary, /무료 자동화 도구/);
  assert.match(result.summary, /JavaScript/);
  assert.equal(result.metaSource, 'github');
  assert.equal(result.verified, true);
});

test('분석 — 유튜브 oEmbed 제목에 강의 표시가 있으면 러닝센터로', async () => {
  const result = await analyzeLink({ url: 'https://www.youtube.com/watch?v=abc123' }, {
    fetcher: jsonOnce({ title: '[초보] 클로드 사용법 30분 총정리 — 업무 자동화 강의', author_name: 'AI 채널' })
  });
  assert.equal(result.type, TYPE.COURSE);
  assert.equal(result.destination, DESTINATION.LEARNING);
  assert.equal(result.title, '[초보] 클로드 사용법 30분 총정리 — 업무 자동화 강의');
  assert.equal(result.metaSource, 'youtube');
  assert.match(result.summary, /AI 채널/);
});

test('분석 — 강의 표시가 없는 유튜브 링크는 지식·아카이브', async () => {
  const result = await analyzeLink({ url: 'https://youtu.be/xyz' }, {
    fetcher: jsonOnce({ title: '이번 주 AI 뉴스 정리', author_name: '뉴스채널' })
  });
  assert.equal(result.type, TYPE.KNOWLEDGE);
  assert.equal(result.destination, DESTINATION.ARCHIVE);
});

test('분석 — 메타 요청이 실패해도 분류는 계속하고 예외를 던지지 않는다', async () => {
  const result = await analyzeLink({ url: 'https://github.com/owner/repo' }, {
    fetcher: async () => { throw new Error('network down'); }
  });
  assert.equal(result.ok, true);
  assert.equal(result.type, TYPE.TOOL);
  assert.equal(result.title, 'owner/repo', '주소 경로에서 제목을 만듭니다');
  assert.equal(result.verified, false);
});

test('분석 — 401 응답도 조용히 넘어간다', async () => {
  const result = await analyzeLink({ url: 'https://www.youtube.com/watch?v=abc' }, { fetcher: jsonOnce({}, { status: 401 }) });
  assert.equal(result.ok, true);
  assert.equal(result.metaSource, '');
  assert.equal(result.type, TYPE.KNOWLEDGE);
});

/* --------------------------------------------------------- 캡처 분석 */
test('캡처 — 읽은 글자로 분류하고 근거를 말한다', () => {
  const result = analyzeCapture({
    filename: 'Screenshot_20261207.png',
    ocrText: '인프런 AI 자동화 강의\n커리큘럼: n8n 기초부터 실습까지'
  });
  assert.equal(result.type, TYPE.COURSE);
  assert.equal(result.destination, DESTINATION.LEARNING);
  assert.match(result.title, /인프런/);
  assert.ok(result.reasons.some(reason => reason.includes('읽은 글자')));
});

test('캡처 — 파일 이름 단서로도 강의를 알아본다', () => {
  const result = analyzeCapture({ filename: '인프런_결제_캡처.png' });
  assert.equal(result.type, TYPE.COURSE);
  assert.equal(result.destination, DESTINATION.LEARNING);
});

test('캡처 — 단서가 없으면 지식으로 두고 근거 없음을 알린다', () => {
  const result = analyzeCapture({ filename: 'Screenshot_20261207-010203.png' });
  assert.equal(result.type, TYPE.KNOWLEDGE);
  assert.equal(result.destination, DESTINATION.ARCHIVE);
  assert.equal(result.confidence, 'low');
  assert.ok(result.reasons.some(reason => reason.includes('근거가 없습니다')));
  assert.equal(result.summary, '');
});

/* --------------------------------------------------- 러닝센터 항목 */
test('러닝센터 id — index.html 과 같은 규칙(sha256 앞 16자)', async () => {
  const url = 'https://www.kmooc.kr/course/1?utm_source=x';
  const expected = `lh_${createHash('sha256').update(normalizeUrl(url)).digest('hex').slice(0, 16)}`;
  assert.equal(await learningIdFor(url), expected);
  assert.equal(await learningIdFor('https://www.kmooc.kr/course/1'), expected, '추적 파라미터는 같은 항목');
  assert.equal(await learningIdFor(''), null);
});

test('러닝센터 항목 — 확인한 값만 채우고 상태·출처를 지킨다', async () => {
  const insight = makeInsight({
    text: '인프런 AI 자동화 강의',
    url: 'https://www.inflearn.com/course/ai-automation-basic',
    type: TYPE.COURSE,
    destination: DESTINATION.LEARNING
  }, { now: NOW });
  const item = await buildLearningItem(insight, { owner: '대표님', now: NOW });
  assert.ok(item.id.startsWith('lh_'));
  assert.equal(item.id, await learningIdFor(insight.url));
  assert.equal(item.status, '미시청');
  assert.equal(item.owner, '대표님');
  assert.equal(item.createdAt, '2026-12-07', 'Asia/Seoul 날짜');
  assert.equal(item.category, '자동화');
  assert.equal(item.url, insight.url);
  assert.equal(item.source, '무작위 인사이트 자동 분류');
  assert.equal(item.fromInsight.id, insight.id);
  assert.equal(item.cost, '', '비용 표시가 없으면 비우고 지어내지 않습니다');
  assert.equal(item.difficulty, '');
  assert.equal(item.durationMin, undefined, '모르는 소요 시간을 만들지 않습니다');
});

test('러닝센터 항목 — 국비·무료 표시를 읽어 분야·수강 조건에 넣는다', async () => {
  const insight = makeInsight({
    text: 'K-MOOC 국비 무료 강의, 내일배움카드 필요',
    url: 'https://www.kmooc.kr',
    type: TYPE.COURSE
  }, { now: NOW });
  const item = await buildLearningItem(insight, { now: NOW });
  assert.equal(item.category, '국가·국비');
  assert.equal(item.cost, '국비');
  assert.equal(item.aiTool, '공공·국비');
});

test('러닝센터 분야 — 확인된 단서만, 없으면 도구', () => {
  assert.equal(learningCategoryOf({ host: 'inflearn.com', text: 'AI 자동화 강의' }), '자동화');
  assert.equal(learningCategoryOf({ host: 'inflearn.com', text: '인스타 릴스 숏폼' }), '숏폼');
  assert.equal(learningCategoryOf({ host: 'inflearn.com', text: '무엇인가' }), '도구');
  assert.equal(learningCategoryOf({ host: 'kmooc.kr', text: '' }), '국가·국비');
});

/* ------------------------------------------------------------- 수정 */
test('수정 — 제목·요약·유형·태그·링크를 바꾸고 id·사진은 그대로', () => {
  const item = makeInsight({
    text: 'https://www.inflearn.com/course/ai-automation-basic',
    type: TYPE.COURSE,
    destination: DESTINATION.LEARNING,
    images: [{ key: 'p1', name: '캡처', dataUrl: 'data:image/png;base64,AA' }]
  }, { now: NOW });
  assert.equal(item.type, TYPE.COURSE);
  const edited = applyEdits(item, {
    title: '내가 붙인 제목',
    summary: '수강 전에 확인할 것',
    type: TYPE.TOOL,
    tags: ['#AI', '자동화', ' ai '],
    url: 'https://github.com/owner/repo',
    destination: DESTINATION.ARCHIVE
  }, { now: NOW + 1000 });
  assert.equal(edited.id, item.id);
  assert.equal(edited.createdAt, item.createdAt);
  assert.equal(edited.images.length, 1);
  assert.equal(edited.title, '내가 붙인 제목');
  assert.equal(edited.titleSource, TITLE_SOURCE.MANUAL);
  assert.equal(edited.needsTitle, false);
  assert.equal(edited.summary, '수강 전에 확인할 것');
  assert.equal(edited.type, TYPE.TOOL);
  assert.equal(edited.host, 'github.com');
  assert.deepEqual(edited.tags, ['AI', '자동화', 'ai']);
  assert.equal(edited.destination, DESTINATION.ARCHIVE);
  assert.equal(edited.updatedAt, new Date(NOW + 1000).toISOString());
});

test('수정 — 제목을 직접 고친 뒤 링크를 바꿔도 제목은 유지', () => {
  const item = makeInsight({ text: '메모', url: 'https://example.com/a' }, { now: NOW });
  const manual = applyEdits(item, { title: '내 제목' }, { now: NOW });
  const changed = applyEdits(manual, { url: 'https://example.com/b' }, { now: NOW });
  assert.equal(changed.title, '내 제목');
  assert.equal(changed.host, 'example.com');
});

test('수정 — 유형을 강의로 바꾸면 보낼 곳도 러닝센터', () => {
  const item = makeInsight({ text: '어떤 과정 링크 https://example.com/x' }, { now: NOW });
  const edited = applyEdits(item, { type: TYPE.COURSE }, { now: NOW });
  assert.equal(edited.type, TYPE.COURSE);
  assert.equal(edited.destination, DESTINATION.LEARNING);
});

/* ------------------------------------------------------- 러닝센터 저장 */
function learningFetcher({ existing = null, status = 200, onPut } = {}) {
  return async (url, options = {}) => {
    const method = options.method || 'GET';
    if (method === 'PUT') {
      if (onPut) onPut(JSON.parse(options.body));
      return { ok: true, status: 200, json: async () => JSON.parse(options.body) };
    }
    if (method === 'DELETE') return { ok: true, status: 200, json: async () => null };
    if (url.includes('/learningHub/items.json')) {
      return { ok: true, status: 200, json: async () => existing ? { [existing.id]: existing } : null };
    }
    if (existing && url.includes(encodeURIComponent(existing.id))) {
      return { ok: true, status: 200, json: async () => existing };
    }
    return { ok: true, status: 200, json: async () => null };
  };
}

function learningItem(overrides = {}) {
  return {
    id: 'lh_0123456789abcdef',
    title: 'AI 자동화 강의',
    url: 'https://www.inflearn.com/course/ai-automation-basic',
    status: '미시청',
    fromInsight: { id: 'ins_1' },
    ...overrides
  };
}

test('러닝센터 저장 — 비어 있으면 PUT 으로 새 항목', async () => {
  let put = null;
  const store = createLearningStore({
    databaseURL: 'https://example.test',
    getSession: async () => ({ uid: 'uid', token: 'token' }),
    fetcher: learningFetcher({ onPut: item => { put = item; } })
  });
  const result = await store.publish(learningItem());
  assert.equal(result.ok, true);
  assert.equal(result.status, 'created');
  assert.equal(put.id, 'lh_0123456789abcdef');
});

test('러닝센터 저장 — 같은 주소가 이미 있으면 덮어쓰지 않는다', async () => {
  let put = 0;
  const existing = learningItem({ id: 'lh_other', title: '이미 있는 강의', url: 'https://www.inflearn.com/course/ai-automation-basic?utm_source=x' });
  const store = createLearningStore({
    databaseURL: 'https://example.test',
    getSession: async () => ({ uid: 'uid', token: 'token' }),
    fetcher: learningFetcher({ existing, onPut: () => { put += 1; } })
  });
  const result = await store.publish(learningItem());
  assert.equal(result.status, 'exists');
  assert.equal(result.existing.title, '이미 있는 강의');
  assert.equal(put, 0);
});

test('러닝센터 저장 — 로그인 없음·권한 없음은 실패로 알린다', async () => {
  const noSession = createLearningStore({
    databaseURL: 'https://example.test',
    getSession: async () => null,
    fetcher: learningFetcher()
  });
  assert.equal((await noSession.publish(learningItem())).status, 'no-session');

  const denied = createLearningStore({
    databaseURL: 'https://example.test',
    getSession: async () => ({ uid: 'uid', token: 'token' }),
    fetcher: async () => ({ ok: false, status: 403, json: async () => null })
  });
  const result = await denied.publish(learningItem());
  assert.equal(result.ok, false);
  assert.equal(result.status, 'denied');
});

test('러닝센터 거둠 — 이 기능이 만든 항목만, 학습 기록이 없을 때만 지운다', async () => {
  let deleted = 0;
  const base = { databaseURL: 'https://example.test', getSession: async () => ({ uid: 'uid', token: 'token' }) };

  const mine = createLearningStore({
    ...base,
    fetcher: async (url, options = {}) => {
      if ((options.method || 'GET') === 'DELETE') { deleted += 1; return { ok: true, status: 200, json: async () => null }; }
      return { ok: true, status: 200, json: async () => learningItem() };
    }
  });
  assert.equal((await mine.unpublish({ id: 'lh_1', insightId: 'ins_1' })).status, 'deleted');
  assert.equal(deleted, 1);

  const notMine = createLearningStore({
    ...base,
    fetcher: async () => ({ ok: true, status: 200, json: async () => learningItem({ fromInsight: { id: 'other' } }) })
  });
  assert.equal((await notMine.unpublish({ id: 'lh_1', insightId: 'ins_1' })).code, 'NOT_MINE');

  const progress = createLearningStore({
    ...base,
    fetcher: async () => ({ ok: true, status: 200, json: async () => learningItem({ status: '학습중', memo: '1강 봤음' }) })
  });
  const kept = await progress.unpublish({ id: 'lh_1', insightId: 'ins_1' });
  assert.equal(kept.ok, false);
  assert.equal(kept.code, 'HAS_PROGRESS');
});

test('러닝센터 맞춤 — 이 기능이 보낸 항목의 제목·요약만 PATCH 한다', async () => {
  const patches = [];
  const store = createLearningStore({
    databaseURL: 'https://example.test',
    getSession: async () => ({ uid: 'uid', token: 'token' }),
    fetcher: async (url, options = {}) => {
      const method = options.method || 'GET';
      if (method === 'PATCH') { patches.push({ url, body: JSON.parse(options.body) }); return { ok: true, status: 200, json: async () => ({}) }; }
      if (method === 'DELETE') return { ok: true, status: 200, json: async () => null };
      return { ok: true, status: 200, json: async () => learningItem({ title: '보낸 제목', summary: '' }) };
    }
  });
  const result = await store.updateMirror({ id: 'lh_1', insightId: 'ins_1', title: '고친 제목', summary: '고친 요약' });
  assert.equal(result.status, 'updated');
  assert.equal(patches.length, 1);
  assert.equal(patches[0].body.title, '고친 제목');
  assert.equal(patches[0].body.summary, '고친 요약');
  assert.equal('status' in patches[0].body, false, '학습 상태는 건드리지 않습니다');
  assert.equal('memo' in patches[0].body, false, '메모도 건드리지 않습니다');
});

test('러닝센터 맞춤 — 남의 항목(직접 등록)은 건드리지 않는다', async () => {
  const store = createLearningStore({
    databaseURL: 'https://example.test',
    getSession: async () => ({ uid: 'uid', token: 'token' }),
    fetcher: async () => ({ ok: true, status: 200, json: async () => ({ id: 'lh_1', title: '직접 등록' }) })
  });
  const result = await store.updateMirror({ id: 'lh_1', insightId: 'ins_1', title: '고친 제목' });
  assert.equal(result.code, 'NOT_MINE');
});

test('수정 — 제목을 비우면 내용·주소에서 다시 만든다', () => {
  const item = makeInsight({ text: 'https://www.inflearn.com/course/ai-automation-basic', type: TYPE.COURSE }, { now: NOW });
  const renamed = applyEdits(item, { title: '임시 제목' }, { now: NOW });
  const cleared = applyEdits(renamed, { title: '' }, { now: NOW });
  assert.notEqual(cleared.title, '임시 제목');
  assert.match(cleared.title, /ai automation basic/);
  assert.equal(cleared.titleSource, TITLE_SOURCE.URL);
});
