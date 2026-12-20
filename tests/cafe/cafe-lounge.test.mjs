/**
 * ☕ 카페 라운지 v1 — 단위/통합 테스트
 *
 *  · 순수 계산(검색·필터·병합·코스·CSV·가져오기)을 Node 에서 그대로 실행한다.
 *  · 공개 JSON 큐레이션의 형식·지역·분류·좌표를 고정한다(창작 금지 규칙 포함).
 *  · 화면 통합: village-s0.html 이 라운지를 '열 때만' import 하고,
 *    기존 직원 휴식·대기 KPI 가 사라졌는지 확인한다.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CATEGORIES,
  DISTRICTS,
  PROVINCES,
  REGIONS,
  STATES,
  buildCourses,
  countByState,
  districtOf,
  districtOptions,
  emptyPrivateData,
  filterPlaces,
  geoOf,
  haversineKm,
  inferRegion,
  lastSyncedLabel,
  mergeImportedPlace,
  mergeLoungeData,
  naverMapUrl,
  normalizePlace,
  parseImportPayload,
  placeKey,
  provinceOf,
  sanitizePrivateData,
  stableImportSid,
  toCsv
} from '../../modules/cafe/cafe-lounge.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const picksFile = path.join(repo, 'modules/data/cafe-ai-picks.json');
const picksRaw = JSON.parse(fs.readFileSync(picksFile, 'utf8'));
const picks = picksRaw.places;
const html = fs.readFileSync(path.join(repo, 'village-s0.html'), 'utf8');

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

const sample = overrides => normalizePlace({
  sid: 'ai-test-1',
  name: '테스트 공원',
  region: '인천',
  categories: ['공원·산책'],
  tags: ['아이동반', '야외'],
  lat: 37.39,
  lng: 126.63,
  reason: '테스트',
  ...overrides
}, { source: 'ai' });

/* ---------- 1. 공개 큐레이션 ---------- */
test('C-01 AI 추천은 15~20곳이고 필수 필드가 모두 있다', () => {
  assert.ok(Array.isArray(picks), 'places 배열');
  assert.ok(picks.length >= 15 && picks.length <= 20, `장소 ${picks.length}곳`);
  for (const place of picks) {
    for (const field of ['sid', 'name', 'region', 'categories', 'tags', 'lat', 'lng', 'url', 'reason', 'verified']) {
      assert.ok(place[field] !== undefined && place[field] !== null && place[field] !== '', `${place.name}: ${field} 없음`);
    }
    assert.ok(REGIONS.includes(place.region), `${place.name}: 지역 ${place.region}`);
    assert.ok(place.categories.length >= 1 && place.categories.every(c => CATEGORIES.includes(c)), `${place.name}: 분류`);
    assert.ok(place.tags.every(t => ['아이동반', '주차가능', '실내', '야외'].includes(t)), `${place.name}: 태그`);
    assert.ok(place.lat > 36.5 && place.lat < 38.5, `${place.name}: 위도`);
    assert.ok(place.lng > 125.5 && place.lng < 128.5, `${place.name}: 경도`);
    assert.ok(/^https?:\/\//.test(place.url), `${place.name}: 링크`);
    /* 확인하지 않은 영업시간·가격을 지어내지 않는다 */
    assert.equal(place.hours, '미확인', `${place.name}: 영업시간은 미확인`);
    assert.equal(place.price, '미확인', `${place.name}: 가격은 미확인`);
  }
  const ids = picks.map(place => place.sid);
  assert.equal(new Set(ids).size, ids.length, 'sid 중복 없음');
});

test('C-02 지역·분류·태그가 고르게 덮인다', () => {
  const regions = new Set(picks.map(place => place.region));
  /* 제주 공개 추천은 아직 없다 — 개인 저장(RTDB) 전용 지역이라 공개 목록에서 제외한다 */
  assert.deepEqual([...REGIONS].filter(r => r !== '제주' && !regions.has(r)), [], '제주 외 모든 지역에 1곳 이상');
  const categories = new Set(picks.flatMap(place => place.categories));
  assert.deepEqual([...CATEGORIES].filter(c => !categories.has(c)), [], '8개 분류 모두 등장');
  const tags = new Set(picks.flatMap(place => place.tags));
  for (const tag of ['아이동반', '주차가능', '실내', '야외']) assert.ok(tags.has(tag), tag);
  /* 개인정보(전화·이메일) 금지 */
  const raw = fs.readFileSync(picksFile, 'utf8');
  assert.equal(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(raw), false, '이메일 없음');
  assert.equal(/0\d{1,2}-\d{3,4}-\d{4}/.test(raw), false, '전화번호 없음');
});

/* ---------- 2. 정규화·병합 ---------- */
test('C-03 이름 없는 항목은 버리고, 주소로 지역을 잡는다', () => {
  assert.equal(normalizePlace({ name: '' }), null);
  assert.equal(normalizePlace(null), null);
  assert.equal(inferRegion('인천 강화군 길상면'), '강화·영종');
  assert.equal(inferRegion('인천 영종구 을왕동'), '강화·영종');
  assert.equal(inferRegion('경기 부천시 원미구'), '부천');
  assert.equal(inferRegion('경기 시흥시 동서로'), '시흥');
  assert.equal(inferRegion('경기 김포시 장기동'), '김포');
  assert.equal(inferRegion('인천 연수구 송도동'), '인천');
  assert.equal(inferRegion('서울 광진구'), '서울·경기');
  assert.equal(inferRegion('부산 해운대'), '');
  const place = normalizePlace({ name: '어딘가', address: '경기 김포시 어딘가로 1' }, { source: 'manual' });
  assert.equal(place.region, '김포');
  assert.equal(place.categories[0], '가족 나들이', '분류가 없으면 가족 나들이');
  assert.equal(place.hours, '미확인');
});

test('C-04 같은 sid 는 한 번만 남고 출처가 병합된다', () => {
  const list = mergeLoungeData({
    aiPicks: picks.slice(0, 3),
    privateData: { ...emptyPrivateData(), places: { [picks[0].sid]: { ...picks[0], sid: picks[0].sid } } }
  });
  assert.equal(list.length, 3);
  const merged = list.find(place => place.sid === picks[0].sid);
  assert.deepEqual([...merged.sources].sort(), ['ai', 'manual']);
  assert.equal(list.filter(place => place.sid === picks[0].sid).length, 1);
});

test('C-05 tombstone 은 다시 나타나지 않고 상태·메모·저장이 붙는다', () => {
  const target = picks[1];
  const data = emptyPrivateData();
  data.tombstones[target.sid] = { at: '2026-12-04T00:00:00.000Z', place: { name: target.name } };
  data.states[picks[2].sid] = 'want';
  data.memos[picks[2].sid] = '주말 오전';
  data.saved[picks[2].sid] = true;
  const list = mergeLoungeData({ aiPicks: picks.slice(0, 4), privateData: data });
  assert.equal(list.some(place => place.sid === target.sid), false, '삭제한 장소 제외');
  const kept = list.find(place => place.sid === picks[2].sid);
  assert.equal(kept.state, 'want');
  assert.equal(kept.memo, '주말 오전');
  assert.equal(kept.saved, true);
  assert.equal(list.length, 3);
});

test('C-06 깨진 비공개 값도 빈 모양으로 정리한다', () => {
  const cleaned = sanitizePrivateData({ states: { a: '몰라' }, memos: { a: 1 }, places: [] });
  assert.deepEqual(cleaned.states, {});
  assert.deepEqual(cleaned.memos, {});
  assert.deepEqual(cleaned.places, {});
  assert.deepEqual(sanitizePrivateData(null), emptyPrivateData());
});

/* ---------- 3. 검색·필터 ---------- */
const listForFilter = mergeLoungeData({
  aiPicks: picks,
  privateData: (() => {
    const data = emptyPrivateData();
    data.states[picks[0].sid] = 'visited';
    data.states[picks[1].sid] = 'excluded';
    data.saved[picks[2].sid] = true;
    data.memos[picks[3].sid] = '비 오는 날 후보';
    return data;
  })()
});

test('C-07 탭은 상태·출처·저장 기준으로 나눈다', () => {
  const all = filterPlaces(listForFilter, { tab: 'all' });
  assert.equal(all.length, picks.length);
  assert.ok(all.some(place => place.sid === picks[1].sid), '제외 장소도 전체에는 보인다');
  const visited = filterPlaces(listForFilter, { tab: 'visited' });
  assert.deepEqual(visited.map(place => place.sid), [picks[0].sid]);
  const excludedHidden = filterPlaces(listForFilter, { tab: 'want' });
  assert.equal(excludedHidden.some(place => place.sid === picks[1].sid), false);
  const ai = filterPlaces(listForFilter, { tab: 'ai' });
  assert.equal(ai.length, picks.length - 1, '제외한 1곳만 빠진 AI 추천');
  assert.equal(ai.some(place => place.sid === picks[1].sid), false, '제외 장소는 추천 탭에서 숨김');
  const saved = filterPlaces(listForFilter, { tab: 'saved' });
  const keys = new Set(saved.map(place => place.sid));
  assert.ok(keys.has(picks[2].sid), '저장함');
  assert.ok(keys.has(picks[3].sid), '메모');
  assert.ok(keys.has(picks[0].sid), '상태');
});

test('C-08 지역·분류(OR)·태그(AND)·검색이 겹쳐 동작한다', () => {
  const incheon = filterPlaces(listForFilter, { tab: 'all', region: '인천' });
  assert.ok(incheon.length > 0 && incheon.every(place => place.region === '인천'));
  const parkOrCafe = filterPlaces(listForFilter, { tab: 'all', categories: ['공원·산책', '카페'] });
  assert.ok(parkOrCafe.length > 0);
  assert.ok(parkOrCafe.every(place => place.categories.includes('공원·산책') || place.categories.includes('카페')));
  const indoorParking = filterPlaces(listForFilter, { tab: 'all', tags: ['실내', '주차가능'] });
  assert.ok(indoorParking.every(place => place.tags.includes('실내') && place.tags.includes('주차가능')));
  const found = filterPlaces(listForFilter, { tab: 'all', query: '  센트럴 파크 ' });
  assert.ok(found.some(place => place.sid === 'ai-songdo-central-park'), '이름 매칭');
  assert.ok(found.length >= 1 && found.length < listForFilter.length, '좁혀진다');
  const unsaved = filterPlaces(listForFilter, { tab: 'all', tags: ['미저장'] });
  assert.equal(unsaved.some(place => place.sid === picks[2].sid), false);
});

test('C-09 상태 집계는 저장·가고 싶음·다녀옴을 센다', () => {
  const counts = countByState(listForFilter);
  assert.equal(counts.total, picks.length);
  assert.equal(counts.visited, 1);
  assert.equal(counts.excluded, 1);
  assert.ok(counts.saved >= 3);
});

/* ---------- 4. 코스 ---------- */
test('C-10 코스는 같은 지역 2~3곳, 분류가 겹치지 않게 묶는다', () => {
  const courses = buildCourses(listForFilter, { limit: 3 });
  assert.ok(courses.length > 0);
  for (const course of courses) {
    assert.ok(course.places.length >= 2 && course.places.length <= 3, `${course.title}: ${course.places.length}곳`);
    assert.equal(new Set(course.places.map(place => place.region)).size, 1, '같은 지역');
    assert.equal(course.places.some(place => place.state === 'excluded'), false, '제외 장소 없음');
    assert.equal(new Set(course.places.map(place => place.categories[0])).size, course.places.length, '분류 중복 없음');
    if (course.totalKm !== null) assert.ok(course.totalKm <= 30, `${course.title}: ${course.totalKm}km`);
  }
  assert.deepEqual(buildCourses(listForFilter, { limit: 3 }), courses, '같은 입력이면 같은 코스');
});

test('C-11 거리 계산은 좌표가 없으면 null', () => {
  const a = { lat: 37.3923, lng: 126.6397 };
  const b = { lat: 37.3923, lng: 126.6397 };
  assert.equal(haversineKm(a, b), 0);
  assert.ok(haversineKm(a, { lat: 37.55, lng: 126.74 }) > 10);
  assert.equal(haversineKm(a, { lat: null, lng: null }), null);
  assert.equal(haversineKm(a, null), null);
});

/* ---------- 5. 내보내기·가져오기 ---------- */
test('C-12 CSV 는 쉼표·따옴표·줄바꿈을 안전하게 감싼다', () => {
  const place = sample({ name: '쉼표, 있는 "이름"', memo: '줄\n바꿈' });
  place.memo = '줄\n바꿈';
  const csv = toCsv([place]);
  const lines = csv.split('\r\n');
  assert.equal(lines[0], '이름,지역,분류,태그,상태,저장,메모,위도,경도,출처,링크');
  assert.ok(csv.includes('"쉼표, 있는 ""이름"""'), '따옴표 이스케이프');
  assert.ok(csv.includes('"줄\n바꿈"'), '줄바꿈 감싸기');
});

test('C-13 가져오기는 배열·{places} 를 모두 읽고 오류를 모은다', () => {
  const array = parseImportPayload(JSON.stringify([{ name: '가', address: '인천 중구' }, { name: '' }]));
  assert.equal(array.ok, true);
  assert.equal(array.places.length, 1);
  assert.equal(array.errors.length, 1);
  assert.equal(array.places[0].region, '인천');
  const object = parseImportPayload(JSON.stringify({ places: [{ name: '나', address: '부천시', source: 'naver' }] }));
  assert.equal(object.places[0].sources[0], 'naver');
  assert.equal(parseImportPayload('not json').ok, false);
  assert.equal(parseImportPayload('').ok, false);
  assert.equal(parseImportPayload('{}').ok, false);
});

test('C-14 네이버 지도 링크는 sid 숫자면 장소 직행, 아니면 검색', () => {
  assert.equal(naverMapUrl({ sid: '13453625', name: 'x' }), 'https://map.naver.com/p/entry/place/13453625');
  const search = naverMapUrl({ sid: 'ai-x', name: '송도 센트럴파크', region: '인천' });
  assert.ok(search.startsWith('https://map.naver.com/p/search/'));
  assert.ok(search.includes(encodeURIComponent('송도 센트럴파크')));
});

test('C-15 마지막 갱신 표기는 값이 없으면 기록 없음', () => {
  const now = Date.parse('2026-12-04T12:00:00+09:00');
  assert.equal(lastSyncedLabel(null, now), '기록 없음');
  assert.equal(lastSyncedLabel('이상한 값', now), '기록 없음');
  assert.equal(lastSyncedLabel('2026-12-04T11:59:30+09:00', now), '방금');
  assert.equal(lastSyncedLabel('2026-12-04T11:30:00+09:00', now), '30분 전');
  assert.equal(lastSyncedLabel('2026-12-04T09:00:00+09:00', now), '3시간 전');
});

/* ---------- 6. 화면 통합 ---------- */
test('C-16 마을 화면은 라운지를 열 때만 모듈·데이터를 부른다', () => {
  assert.ok(html.includes("import('./modules/cafe/cafe-lounge.mjs')"), '동적 import');
  assert.equal((html.match(/modules\/cafe\/cafe-lounge\.mjs/g) || []).length, 1, '한 곳에서만 참조');
  assert.equal(/<script[^>]+cafe-lounge/.test(html), false, '초기 로딩에 스크립트 없음');
  assert.equal(/<link[^>]+cafe-lounge/.test(html), false, '초기 로딩에 CSS 없음');
  assert.equal(html.includes('cafe-ai-picks.json'), false, '초기 로딩에 장소 데이터 없음');
  assert.equal(html.includes('leaflet'), false, '초기 로딩에 지도 라이브러리 없음');
});

test('C-17 직원 휴식·대기·재실 KPI 는 제거되고 라운지 입구가 남는다', () => {
  for (const removed of ['휴식·대기 직원', "'재실'", '다음 복귀', "kpiCard('예약'"]) {
    assert.equal(html.includes(removed), false, `${removed} 제거`);
  }
  assert.ok(html.includes('function cafeLoungeEntryHtml'), '입구 카드');
  assert.ok(html.includes('data-open-lounge'), '열기 버튼');
  assert.ok(html.includes("if (id === 'cafe' && opts.fly !== false"), '건물 클릭 연결');
});

test('C-18 라운지 모듈은 import 시점에 데이터·DOM·지도를 건드리지 않는다', () => {
  const src = fs.readFileSync(path.join(repo, 'modules/cafe/cafe-lounge.mjs'), 'utf8');
  const head = src.slice(0, src.indexOf('export function emptyPrivateData'));
  assert.equal(/fetch\(|document\.|window\./.test(head), false, 'top-level 부작용 없음');
  assert.ok(src.includes("import { FIREBASE_WEB_CONFIG }"), '설정만 정적 import');
  assert.equal((src.match(/new Promise/g) || []).length >= 1, true);
  assert.ok(src.includes('LOUNGE_PATH') && src.includes("'/private/cafeLounge'"), '비공개 경로 고정');
  assert.equal(/localStorage|sessionStorage/.test(src), false, '개인 데이터를 브라우저 저장소에 두지 않는다');
});

/* ---------- 6. 지역 드롭다운(시·도 → 구·군) ---------- */
test('C-19 20곳 모두 시·도와 구·군이 정확히 붙는다', () => {
  const expected = {
    'ai-songdo-central-park': ['인천', '연수구'],
    'ai-incheon-grand-park': ['인천', '남동구'],
    'ai-incheon-children-science': ['인천', '계양구'],
    'ai-wolmi-sea-train': ['인천', '제물포구'],
    'ai-incheon-city-museum': ['인천', '연수구'],
    'ai-songdo-triple-street': ['인천', '연수구'],
    'ai-cafe-comma-songdo': ['인천', '연수구'],
    'ai-atlantis-kids-songdo': ['인천', '연수구'],
    'ai-bucheon-eco-park': ['경기', '부천시'],
    'ai-bucheon-art-bunker': ['경기', '부천시'],
    'ai-sangdong-lake-park': ['경기', '부천시'],
    'ai-siheung-gaetgol': ['경기', '시흥시'],
    'ai-oido': ['경기', '시흥시'],
    'ai-gimpo-art-village': ['경기', '김포시'],
    'ai-gimpo-laveniche': ['경기', '김포시'],
    'ai-jeondeungsa': ['인천', '강화군'],
    'ai-seokmodo-arboretum': ['인천', '강화군'],
    'ai-eulwangri-beach': ['인천', '영종구'],
    'ai-gwangmyeong-cave': ['경기', '광명시'],
    'ai-seoul-grand-park': ['경기', '과천시']
  };
  assert.equal(picks.length, 20);
  for (const place of picks) {
    assert.deepEqual([place.province, place.district], expected[place.sid], place.name);
    /* 데이터에 적힌 값이 없없 주소 규칙으로도 같은 답이 나와야 한다 */
    const geo = geoOf({ region: place.region, area: place.area, name: place.name });
    assert.deepEqual([geo.province, geo.district], expected[place.sid], `${place.name}: 주소 추정`);
    assert.ok(PROVINCES.includes(place.province), `${place.name}: 시·도`);
    assert.ok((DISTRICTS[place.province] || []).some(d => d.id === place.district), `${place.name}: 구·군 목록`);
  }
});

test('C-20 시·도·구·군 필터가 서로 겹쳐 동작한다', () => {
  const all = filterPlaces(listForFilter, { tab: 'all' });
  assert.equal(all.length, 20);
  const incheon = filterPlaces(listForFilter, { tab: 'all', province: '인천' });
  assert.equal(incheon.length, 11);
  assert.ok(incheon.every(place => provinceOf(place) === '인천'));
  const gyeonggi = filterPlaces(listForFilter, { tab: 'all', province: '경기' });
  assert.equal(gyeonggi.length, 9);
  assert.equal(incheon.length + gyeonggi.length, all.length, '두 시·도로 모두 덮인다');
  const songdo = filterPlaces(listForFilter, { tab: 'all', province: '인천', district: '연수구' });
  assert.equal(songdo.length, 5);
  assert.ok(songdo.every(place => districtOf(place) === '연수구'));
  const ganghwa = filterPlaces(listForFilter, { tab: 'all', province: '인천', district: '강화군' });
  assert.ok(ganghwa.length === 2 && ganghwa.every(place => place.region === '강화·영종'));
  assert.equal(filterPlaces(listForFilter, { tab: 'all', province: '서울' }).length, 0, '서울은 아직 비어 있다');
  /* '시·도 전체'면 구·군 값은 무시된다 — 지역이 늘어도 첫 줄만 열면 전체가 보인다 */
  assert.equal(filterPlaces(listForFilter, { tab: 'all', province: '전체', district: '연수구' }).length, 20);
});

test('C-21 구·군 선택지는 시·도에 따라 바뀐다', () => {
  const incheon = districtOptions('인천', picks).map(o => o.id);
  assert.deepEqual(incheon.slice(0, 3), ['전체', '연수구', '남동구']);
  assert.ok(incheon.includes('강화군') && incheon.includes('영종구') && incheon.includes('제물포구'));
  assert.equal(incheon.includes('부천시'), false, '다른 시·도 항목은 안 나온다');
  const gyeonggi = districtOptions('경기', picks).map(o => o.id);
  assert.ok(gyeonggi.includes('부천시') && gyeonggi.includes('시흥시') && gyeonggi.includes('김포시'));
  assert.equal(gyeonggi.includes('연수구'), false);
  /* 주소로도 못 찾는 장소가 있으면 '기타'를 붙인다 */
  const stranger = normalizePlace({ name: '어딘가', address: '인천 어딘가로 3' }, { source: 'manual' });
  assert.equal(stranger.province, '인천');
  assert.equal(stranger.district, '', '구·군을 모르면 빈 값');
  const withExtra = districtOptions('인천', [stranger]).map(o => o.id);
  assert.equal(withExtra.includes('기타'), true);
  assert.equal(districtOptions('서울', picks).map(o => o.id).join(','), '전체', '자료가 없는 시·도는 전체만');
  /* 직접 추가·가져오기 장소도 주소만으로 시·도가 잡힌다 */
  const manual = normalizePlace({ name: '동네 키즈카페', address: '경기 부천시 원미구 상동' }, { source: 'manual' });
  assert.deepEqual([manual.province, manual.district], ['경기', '부천시']);
});

test('C-22 화면은 가로 지역 칩 대신 두 단 드롭다운을 쓴다', () => {
  const src = fs.readFileSync(path.join(repo, 'modules/cafe/cafe-lounge.mjs'), 'utf8');
  const css = fs.readFileSync(path.join(repo, 'modules/cafe/cafe-lounge.css'), 'utf8');
  assert.ok(src.includes('data-cl-input="province"'), '시·도 select');
  assert.ok(src.includes('data-cl-input="district"'), '구·군 select');
  assert.equal(/data-cl="regions"/.test(src), false, '가로 지역 칩 컨테이너 제거');
  assert.equal(/data-cl-region=/.test(src), false, '지역 칩 렌더 제거');
  assert.ok(src.includes('cl-toggles'), '필터/더보기 접힘 단추');
  assert.ok(/@media \(max-width: 760px\)[\s\S]*?-webkit-line-clamp: 2/.test(css), '모바일 카드 2줄 요약');
  assert.ok(css.includes('100dvh'), '모바일 전체 화면');
});

test('C-23 제주 시·도/제주시·서귀포시 분류와 개인 필드 보존', () => {
  assert.ok(PROVINCES.includes('제주'));
  assert.deepEqual(districtOptions('제주', []).map(o => o.id), ['전체', '제주시', '서귀포시']);
  assert.equal(inferRegion('제주특별자치도 서귀포시 중문동'), '제주');
  const jejuCity = normalizePlace({
    name: '테스트식당', address: '제주특별자치도 제주시 애월읍 어딘가로 1',
    listName: '애월/한림 맛집', rating: 4.5, visitedAt: '2026-12-01', visitCount: 2, visitNote: '가족과 방문'
  }, { source: 'naver' });
  assert.deepEqual([jejuCity.region, jejuCity.province, jejuCity.district], ['제주', '제주', '제주시']);
  assert.equal(jejuCity.listName, '애월/한림 맛집');
  assert.equal(jejuCity.rating, 4.5);
  assert.equal(jejuCity.hasVisited, true);
  const seogwipo = normalizePlace({
    name: '테스트카페', address: '제주특별자치도 서귀포시 성산읍 일출로 1',
    '목록명': '제주도 여행', '별점': 5, '방문일': '2026-11-02'
  }, { source: 'naver' });
  assert.deepEqual([seogwipo.province, seogwipo.district], ['제주', '서귀포시']);
  assert.equal(seogwipo.listName, '제주도 여행');
  assert.equal(seogwipo.rating, 5);
  const list = [jejuCity, seogwipo];
  assert.equal(filterPlaces(list, { province: '제주', district: '제주시' }).length, 1);
  assert.equal(filterPlaces(list, { province: '제주', district: '서귀포시' }).length, 1);
  assert.equal(filterPlaces(list, { tab: 'visited' }).length, 2, '방문 기록이 있으면 다녀온 곳에 나온다');
  /* sid 없는 장소를 다시 가져와도 같은 키 — 중복 방지, 목록명은 합치고 별점·방문 기록은 유지 */
  const again = normalizePlace({
    name: '테스트식당', address: '제주특별자치도 제주시 애월읍 어딘가로 1', listName: '제주도 여행'
  }, { source: 'naver' });
  assert.equal(stableImportSid(jejuCity), stableImportSid(again));
  const merged = mergeImportedPlace({ ...jejuCity, sources: ['naver'] }, again);
  assert.deepEqual(merged.listNames, ['애월/한림 맛집', '제주도 여행']);
  assert.equal(merged.rating, 4.5);
  assert.equal(merged.visitNote, '가족과 방문');
  assert.ok(toCsv(list).includes('애월/한림 맛집'), 'CSV에 저장 목록명');
});

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`PASS ${name}`);
}
console.log(`CAFE-LOUNGE: ALL ${count} TEST GROUPS PASSED`);
