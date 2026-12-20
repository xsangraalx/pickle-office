/*!
 * PICKLE AI VILLAGE — ☕ 가족 나들이 · 카페 라운지 (v1, 초경량)
 *
 * 원칙
 *  · 이 파일은 마을 화면(village-s0.html)이 **카페 건물을 열 때만** 동적 import 합니다.
 *    초기 로딩에는 장소 데이터도, 지도 라이브러리도 들어가지 않습니다.
 *  · AI 호출 0원: 검색·필터·정렬·카테고리 분류·코스 조합·삭제/복구는 전부 일반 JS 계산입니다.
 *  · 개인 데이터(내 저장·상태·메모·직접 추가·tombstone)는 공개 저장소 파일에 쓰지 않습니다.
 *    소유자 인증이 걸린 Firebase RTDB `/private/cafeLounge` 한 곳에만 저장하고,
 *    라운지를 열 때 `once` 성격의 GET 1회만 읽습니다(실시간 리스너 0).
 *  · 비소유자·미로그인: 개인 데이터는 빈 상태로 두고 AI 추천(공개 JSON)만 보여 줍니다.
 *
 * 파일 구성
 *   modules/data/cafe-ai-picks.json   공개 장소 큐레이션(정적 JSON)
 *   modules/cafe/cafe-lounge.mjs      이 파일 — 순수 계산 + 화면
 *   modules/cafe/cafe-lounge.css      라운지 전용 스타일(열 때 주입)
 */

import { FIREBASE_WEB_CONFIG } from '../../js/village-firebase-config.mjs';

/* ============================================================
   1. 상수 · 데이터 계약
   ============================================================ */
export const LOUNGE_PATH = '/private/cafeLounge';
export const AI_PICKS_URL = '../data/cafe-ai-picks.json';

export const REGION_ALL = '전체';
export const REGIONS = Object.freeze(['인천', '부천', '시흥', '김포', '강화·영종', '서울·경기', '제주']);
/**
 * 지역은 두 단으로 고른다(디너의여왕·레뷰식 시·도 → 구·군).
 *  · 가로 칩을 없앴으므로 지역이 늘어도 화면 높이가 그대로다.
 *  · REGIONS(굵은 7구역)는 데이터·검색 호환용으로 남기고, 화면 선택은 이 나무를 쓴다.
 *  · `match`는 province/district 필드가 없는 옛 장소(직접 추가·가져오기)를 주소로 되짚는 규칙이다.
 */
export const PROVINCES = Object.freeze(['전체', '인천', '경기', '서울', '제주']);
export const DISTRICTS = Object.freeze({
  인천: Object.freeze([
    { id: '연수구', label: '연수구·송도', match: /연수구|송도/ },
    { id: '남동구', label: '남동구', match: /남동구/ },
    { id: '계양구', label: '계양구', match: /계양구/ },
    { id: '제물포구', label: '제물포구·월미', match: /제물포|월미/ },
    { id: '강화군', label: '강화군', match: /강화/ },
    { id: '영종구', label: '영종구·공항', match: /영종|을왕|용유|운서/ },
    { id: '미추홀구', label: '미추홀구', match: /미추홀|남구/ },
    { id: '부평구', label: '부평구', match: /부평구/ },
    { id: '서구', label: '서구·검단', match: /서구|검단/ }
  ]),
  경기: Object.freeze([
    { id: '부천시', label: '부천', match: /부천/ },
    { id: '시흥시', label: '시흥·오이도', match: /시흥|오이도/ },
    { id: '김포시', label: '김포', match: /김포/ },
    { id: '광명시', label: '광명', match: /광명/ },
    { id: '과천시', label: '과천', match: /과천/ },
    { id: '안양시', label: '안양', match: /안양/ },
    { id: '안산시', label: '안산', match: /안산/ },
    { id: '수원시', label: '수원', match: /수원/ }
  ]),
  서울: Object.freeze([]),
  제주: Object.freeze([
    { id: '제주시', label: '제주시', match: /제주시|애월|한림|구좌|조천|우도|추자/ },
    { id: '서귀포시', label: '서귀포시', match: /서귀포|성산|안덕|대정|남원읍|표선|중문/ }
  ])
});
const PROVINCE_OF_REGION = Object.freeze({
  인천: '인천', 부천: '경기', 시흥: '경기', 김포: '경기', '강화·영종': '인천', 제주: '제주'
});
const DISTRICT_OF_REGION = Object.freeze({ 부천: '부천시', 시흥: '시흥시', 김포: '김포시' });
export const CATEGORIES = Object.freeze([
  '가족 나들이', '맛집', '카페', '체험·클래스', '놀이공간', '공원·산책', '축제·전시·문화', '쇼핑'
]);
export const BASE_TAGS = Object.freeze(['아이동반', '주차가능', '실내', '야외']);
export const TAG_FILTERS = Object.freeze([
  { id: '아이동반', label: '아이 동반', match: ['아이동반'] },
  { id: '주차가능', label: '주차', match: ['주차가능'] },
  { id: '실내', label: '실내/비오는날', match: ['실내'] },
  { id: '미저장', label: '미저장', match: [] }
]);
export const STATES = Object.freeze(['want', 'visited', 'revisit', 'excluded']);
export const STATE_LABELS = Object.freeze({
  want: '가고 싶음', visited: '다녀옴', revisit: '다시 갈래요', excluded: '제외'
});
export const TABS = Object.freeze([
  { id: 'all', label: '전체' },
  { id: 'saved', label: '내 저장' },
  { id: 'ai', label: 'AI 추천' },
  { id: 'want', label: '가고 싶은 곳' },
  { id: 'visited', label: '다녀온 곳' },
  { id: 'revisit', label: '다시 갈래요' },
  { id: 'course', label: '나들이 코스' },
  { id: 'map', label: '지도 보기' }
]);

const SOURCE_LABELS = Object.freeze({ ai: 'AI 추천', naver: '네이버', manual: '직접 추가' });

/* ============================================================
   2. 순수 계산 — Node 테스트가 그대로 실행한다
   ============================================================ */

/** 개인 데이터의 빈 모양. 글자 그대로 RTDB `/private/cafeLounge` 아래에 들어간다. */
export function emptyPrivateData() {
  return {
    places: {},      // sid → 직접 추가한 장소
    states: {},      // sid → want | visited | revisit | excluded
    memos: {},       // sid → 한 줄 메모
    saved: {},       // sid → true (저장함 토글)
    naverSaved: {},  // sid → true (네이버 저장 목록에서 가져옴)
    tombstones: {},  // sid → { at, place } (삭제 기록 — 재등록 방지 용)
    lastSyncedAt: null
  };
}

const text = (value, max = 400) => {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\s+/g, ' ').trim().slice(0, max);
};

const num = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  return Number.isFinite(n) ? n : null;
};

/** 주소에서 지역을 추정한다(가져오기·직접 추가에서만 사용). */
export function inferRegion(address) {
  const s = text(address, 120);
  if (!s) return '';
  if (/제주|서귀포/.test(s)) return '제주';
  if (/강화|석모도|영종|을왕|용유|무의도/.test(s)) return '강화·영종';
  if (/부천/.test(s)) return '부천';
  if (/시흥/.test(s)) return '시흥';
  if (/김포/.test(s)) return '김포';
  if (/인천/.test(s)) return '인천';
  if (/서울|경기|과천|광명|수원|성남|고양|부천시|안양|안산/.test(s)) return '서울·경기';
  return '';
}

/** 장소의 안정 키 — sid 우선, 없으면 이름+지역. */
/** 장소의 시·도 — province 필드가 없으면 굵은 지역·주소로 되짚는다. */
export function provinceOf(place) {
  if (!place || typeof place !== 'object') return '';
  if (PROVINCES.includes(place.province) && place.province !== REGION_ALL) return place.province;
  const region = text(place.region, 20);
  if (PROVINCE_OF_REGION[region]) return PROVINCE_OF_REGION[region];
  /* '서울·경기'처럼 둘이 묶인 지역은 주소를 먼저 본다(이름의 '서울대공원' 같은 단어에 속지 않게). */
  const area = `${place.area || ''} ${place.address || ''}`;
  const cityOf = (value) => {
    if (/제주|서귀포/.test(value)) return '제주';
    if (/경기|광명|과천|부천|시흥|김포|수원|성남|고양|안양|안산|용인|남양주|하남|파주/.test(value)) return '경기';
    if (/서울|광진|마포|송파|강남|종로|용산|노원|성동|서초|강서|영등포|은평|중랑|동작/.test(value)) return '서울';
    if (/인천|강화|영종|송도|월미|검단/.test(value)) return '인천';
    return '';
  };
  const byArea = cityOf(area);
  if (byArea) return byArea;
  const byName = cityOf(String(place.name || ''));
  if (byName) return byName;
  return '';
}

/** 장소의 구·군 — 목록에 있는 id만 인정하고, 없으면 주소 규칙으로 찾는다. */
export function districtOf(place) {
  if (!place || typeof place !== 'object') return '';
  const province = provinceOf(place);
  const list = DISTRICTS[province] || [];
  if (!list.length) return '';
  if (list.some(d => d.id === place.district)) return place.district;
  const hay = `${place.area || ''} ${place.address || ''} ${place.name || ''}`;
  const hit = list.find(d => d.match.test(hay));
  if (hit) return hit.id;
  /* 주소에 구·군이 없어도 굵은 지역이 한 곳을 가리키면 그걸 쓴다(부천·시흥·김포). */
  const byRegion = DISTRICT_OF_REGION[text(place.region, 20)];
  if (byRegion && list.some(d => d.id === byRegion)) return byRegion;
  return '';
}

/** 화면용 — 시·도와 구·군을 한 번에. */
export function geoOf(place) {
  return { province: provinceOf(place), district: districtOf(place) };
}

/** 구·군 선택지 — 그 시·도에 있는 장소가 '기타'로 떨어지면 함께 보여 준다. */
export function districtOptions(province, list = []) {
  const options = [{ id: REGION_ALL, label: '구·군 전체' }];
  const known = DISTRICTS[province] || [];
  known.forEach(d => options.push({ id: d.id, label: d.label }));
  const extra = (Array.isArray(list) ? list : []).some(place => provinceOf(place) === province && !districtOf(place));
  if (extra) options.push({ id: '기타', label: '기타' });
  return options;
}

export function placeKey(place) {
  const sid = text(place && place.sid, 80);
  if (sid) return sid;
  const name = String((place && place.name) || '').replace(/\s+/g, '').toLowerCase();
  const region = text(place && place.region, 20);
  return name ? `${name}|${region}` : '';
}

/** 어떤 입력이든 화면이 쓰는 장소 모양으로 정규화한다. 이름이 없으면 null. */
export function normalizePlace(raw, { source = 'manual' } = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const name = text(raw.name || raw.title, 80);
  if (!name) return null;
  const sid = text(raw.sid || raw.placeId || raw.place_id || raw.id, 80);
  const region = REGIONS.includes(raw.region) ? raw.region : (inferRegion(raw.address || raw.area) || '미분류');
  const province = provinceOf({ region, area: raw.area || raw.address, name, province: raw.province });
  const district = districtOf({ region, area: raw.area || raw.address, name, province, district: raw.district });
  const categories = Array.isArray(raw.categories)
    ? [...new Set(raw.categories.map(x => text(x, 24)).filter(x => CATEGORIES.includes(x)))]
    : [];
  const tags = Array.isArray(raw.tags)
    ? [...new Set(raw.tags.map(x => text(x, 16)).filter(Boolean))]
    : [];
  const lat = num(raw.lat ?? raw.latitude);
  const lng = num(raw.lng ?? raw.longitude);
  /* 개인 저장 필드 — 공개 추천에는 없고, 가져온 장소(RTDB 전용)에서만 보존한다. */
  const listNames = [...new Set([
    ...(Array.isArray(raw.listNames) ? raw.listNames : []),
    raw.listName, raw.list_name, raw.savedList, raw['목록명'], raw['저장목록']
  ].map(x => text(x, 80)).filter(Boolean))];
  const ratingRaw = num(raw.rating ?? raw.myRating ?? raw.starRating ?? raw.stars ?? raw['별점']);
  const rating = ratingRaw !== null && ratingRaw >= 0 && ratingRaw <= 5 ? Math.round(ratingRaw * 10) / 10 : null;
  const visitedAt = text(raw.visitedAt ?? raw.visitDate ?? raw.visitedDate ?? raw.lastVisitedAt ?? raw['방문일'], 40);
  const visitCountRaw = num(raw.visitCount ?? raw.visits ?? raw['방문횟수']);
  const visitCount = visitCountRaw !== null && visitCountRaw >= 0 ? Math.floor(visitCountRaw) : null;
  const visitNote = text(raw.visitNote ?? raw.visitMemo ?? raw['방문기록'] ?? raw['방문메모'], 200);
  const hasVisited = raw.hasVisited === true || raw.visited === true || Boolean(visitedAt) || (visitCount !== null && visitCount > 0);
  const place = {
    sid,
    key: placeKey({ sid, name, region }),
    name,
    region,
    province,
    district,
    area: text(raw.area || raw.address, 80),
    address: text(raw.address || raw.area, 120),
    listName: listNames[0] || '',
    listNames,
    rating,
    visitedAt,
    visitCount,
    visitNote,
    hasVisited,
    categories: categories.length ? categories : ['가족 나들이'],
    tags,
    lat: lat !== null && lat > -90 && lat < 90 ? lat : null,
    lng: lng !== null && lng > -180 && lng < 180 ? lng : null,
    url: text(raw.url || raw.link, 500),
    reason: text(raw.reason || raw.summary, 240),
    verified: text(raw.verified, 80) || '미확인',
    hours: text(raw.hours, 60) || '미확인',
    price: text(raw.price, 60) || '미확인',
    note: text(raw.note, 160),
    sources: [source]
  };
  return place;
}

/** sid 없는 가져오기 장소의 고정 키 — 같은 파일을 다시 가져와도 중복이 생기지 않는다. */
export function stableImportSid(place) {
  const seed = [place && place.name, (place && (place.address || place.area)) || '', (place && place.region) || '']
    .join('|').replace(/\s+/g, '').toLowerCase();
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `import-${hash.toString(36)}`;
}

/**
 * 같은 장소를 다른 저장 목록에서 다시 가져올 때 기존 개인 기록을 지우지 않는다.
 * 목록명은 합치고, 별점·방문 기록은 새 값이 있을 때만 갱신한다.
 */
export function mergeImportedPlace(existingRaw, place) {
  if (!existingRaw || typeof existingRaw !== 'object') return place;
  const existing = normalizePlace({ ...existingRaw, sid: existingRaw.sid || place.sid }, { source: 'manual' });
  if (!existing) return place;
  const listNames = [...new Set([...existing.listNames, ...place.listNames])];
  return {
    ...place,
    listNames,
    listName: listNames[0] || '',
    rating: place.rating !== null ? place.rating : existing.rating,
    visitedAt: place.visitedAt || existing.visitedAt,
    visitCount: place.visitCount !== null ? place.visitCount : existing.visitCount,
    visitNote: place.visitNote || existing.visitNote,
    hasVisited: Boolean(existing.hasVisited || place.hasVisited),
    sources: [...new Set([...(Array.isArray(existingRaw.sources) ? existingRaw.sources : []), ...place.sources])]
  };
}

/** 가져오기 본문(JSON 문자열)을 읽는다. 배열·{places:[]} 모두 허용. */
export function parseImportPayload(raw) {
  const src = String(raw ?? '').trim();
  if (!src) return { ok: false, places: [], errors: ['내용이 비어 있습니다.'] };
  let parsed;
  try { parsed = JSON.parse(src); } catch (error) {
    return { ok: false, places: [], errors: ['JSON 형식이 아닙니다: ' + String(error && error.message || error)] };
  }
  const list = Array.isArray(parsed) ? parsed
    : parsed && Array.isArray(parsed.places) ? parsed.places
      : parsed && Array.isArray(parsed.items) ? parsed.items
        : null;
  if (!list) return { ok: false, places: [], errors: ['places 배열을 찾지 못했습니다.'] };
  const places = [];
  const errors = [];
  list.forEach((item, index) => {
    const source = item && String(item.source || '').toLowerCase() === 'naver' ? 'naver' : 'manual';
    const place = normalizePlace(item, { source });
    if (place) places.push(place);
    else errors.push(`${index + 1}번째 항목: 이름(name)이 없습니다.`);
  });
  return { ok: places.length > 0, places, errors };
}

/**
 * AI 추천(공개) + 개인 데이터(RTDB)를 한 목록으로 합친다.
 *  · 같은 sid 는 한 번만. 출처는 배열로 병합.
 *  · tombstone 에 있는 sid 는 다시 나타나지 않는다.
 */
export function mergeLoungeData({ aiPicks = [], privateData = null } = {}) {
  const data = { ...emptyPrivateData(), ...(privateData && typeof privateData === 'object' ? privateData : {}) };
  const tombstones = data.tombstones && typeof data.tombstones === 'object' ? data.tombstones : {};
  const byKey = new Map();

  const push = (place, source) => {
    if (!place) return;
    if (tombstones[place.sid] || tombstones[place.key]) return;
    const key = place.key;
    const existing = byKey.get(key);
    if (existing) {
      existing.sources = [...new Set([...existing.sources, source, ...place.sources])];
      if (!existing.area && place.area) existing.area = place.area;
      if (!existing.url && place.url) existing.url = place.url;
      if (!existing.reason && place.reason) existing.reason = place.reason;
      if (existing.lat === null && place.lat !== null) existing.lat = place.lat;
      if (existing.lng === null && place.lng !== null) existing.lng = place.lng;
      if (!existing.categories.length) existing.categories = place.categories;
      if (!existing.tags.length) existing.tags = place.tags;
      if (!existing.address && place.address) existing.address = place.address;
      existing.listNames = [...new Set([...(existing.listNames || []), ...(place.listNames || [])])];
      existing.listName = existing.listNames[0] || '';
      if (existing.rating === null && place.rating !== null) existing.rating = place.rating;
      if (!existing.visitedAt && place.visitedAt) existing.visitedAt = place.visitedAt;
      if (existing.visitCount === null && place.visitCount !== null) existing.visitCount = place.visitCount;
      if (!existing.visitNote && place.visitNote) existing.visitNote = place.visitNote;
      existing.hasVisited = Boolean(existing.hasVisited || place.hasVisited);
      if (existing.province !== place.province && place.province) {
        existing.province = place.province;
        existing.district = place.district || existing.district;
      } else if (!existing.district && place.district) existing.district = place.district;
      return;
    }
    byKey.set(key, { ...place, sources: [...new Set([source, ...place.sources])] });
  };

  (Array.isArray(aiPicks) ? aiPicks : []).forEach(raw => push(normalizePlace(raw, { source: 'ai' }), 'ai'));

  Object.entries(data.places || {}).forEach(([sid, raw]) => {
    const place = normalizePlace({ ...(raw || {}), sid: (raw && raw.sid) || sid }, { source: 'manual' });
    if (place) push(place, (raw && Array.isArray(raw.sources) && raw.sources.includes('naver')) ? 'naver' : 'manual');
  });

  const list = [...byKey.values()].map(place => {
    const state = STATES.includes(data.states?.[place.sid]) ? data.states[place.sid] : null;
    const saved = Boolean(data.saved?.[place.sid] || data.naverSaved?.[place.sid]);
    const memo = text(data.memos?.[place.sid], 200);
    return { ...place, state, saved, memo };
  });

  list.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  return list;
}

const normQuery = (value) => String(value ?? '').replace(/\s+/g, '').toLowerCase();

/** 필터·정렬. 탭/검색/지역/카테고리(OR)/태그(AND). */
export function filterPlaces(list, {
  tab = 'all', query = '', region = REGION_ALL, province = REGION_ALL, district = REGION_ALL,
  categories = [], tags = []
} = {}) {
  const q = normQuery(query);
  const byProvince = province && province !== REGION_ALL;
  const byDistrict = byProvince && district && district !== REGION_ALL;
  const catSet = new Set(categories);
  const tagSel = new Set(tags);
  const wants = tagSel.has('미저장');
  const tagMatch = [...tagSel].filter(t => t !== '미저장');
  return (Array.isArray(list) ? list : []).filter(place => {
    if (tab === 'saved') {
      const keyed = place.saved || Boolean(place.state) || Boolean(place.memo) || place.sources.includes('manual') || place.sources.includes('naver');
      if (!keyed) return false;
    }
    if (tab === 'ai' && !place.sources.includes('ai')) return false;
    if (tab === 'want' && place.state !== 'want') return false;
    if (tab === 'visited' && place.state !== 'visited' && !place.hasVisited) return false;
    if (tab === 'revisit' && place.state !== 'revisit') return false;
    if (tab !== 'all' && tab !== 'saved' && tab !== 'ai' && tab !== 'want' && tab !== 'visited' && tab !== 'revisit') { /* course/map: 목록 탭 아님 */ }
    /* 제외한 장소는 '전체'에서만 보인다 — 다른 탭을 어지럽히지 않는다. */
    if (place.state === 'excluded' && tab !== 'all') return false;
    if (region && region !== REGION_ALL && place.region !== region) return false;
    if (byProvince && provinceOf(place) !== province) return false;
    if (byDistrict) {
      const found = districtOf(place);
      if (district === '기타' ? Boolean(found) : found !== district) return false;
    }
    if (catSet.size && !place.categories.some(c => catSet.has(c))) return false;
    if (tagMatch.length && !tagMatch.every(t => place.tags.includes(t))) return false;
    if (wants) {
      const keyed = place.saved || Boolean(place.state) || Boolean(place.memo);
      if (keyed) return false;
    }
    if (q) {
      const hay = normQuery([place.name, place.region, place.province, place.district, place.area, place.address, place.reason, place.memo, place.listName, ...(place.listNames || []), place.visitNote, ...place.categories, ...place.tags].join(' '));
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function countByState(list) {
  const counts = { total: 0, saved: 0, want: 0, visited: 0, revisit: 0, excluded: 0 };
  (Array.isArray(list) ? list : []).forEach(place => {
    counts.total += 1;
    if (place.saved || place.state || place.memo) counts.saved += 1;
    if (place.state && counts[place.state] !== undefined) counts[place.state] += 1;
  });
  return counts;
}

/** 두 좌표의 거리(km). 좌표가 없으면 null. */
export function haversineKm(a, b) {
  if (!a || !b) return null;
  const lat1 = num(a.lat), lng1 = num(a.lng), lat2 = num(b.lat), lng2 = num(b.lng);
  if (lat1 === null || lng1 === null || lat2 === null || lng2 === null) return null;
  const R = 6371;
  const toRad = d => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10;
}

/**
 * 코드로 만드는 나들이 코스 — 같은 지역 안에서 ①공원·산책/가족 나들이 ②카페/맛집
 * ③체험·전시·놀이 중 하나를 골라 묶는다. 점수(100점) 대신 '무엇이 맞는지' 배지로 보여 준다.
 */
export function buildCourses(list, { limit = 3, maxKm = 15 } = {}) {
  const pool = (Array.isArray(list) ? list : []).filter(p => p && p.state !== 'excluded');
  const groups = new Map();
  pool.forEach(place => {
    if (!groups.has(place.region)) groups.set(place.region, []);
    groups.get(place.region).push(place);
  });
  const isBase = p => p.categories.includes('공원·산책') || p.categories.includes('가족 나들이');
  const isEat = p => p.categories.includes('카페') || p.categories.includes('맛집');
  const isDo = p => p.categories.includes('체험·클래스') || p.categories.includes('놀이공간')
    || p.categories.includes('축제·전시·문화') || p.categories.includes('쇼핑');

  const priority = (places) => {
    const want = places.filter(p => p.state === 'want').length;
    const saved = places.filter(p => p.saved || p.state).length;
    return [want, saved, places.length];
  };
  const ranked = [...groups.entries()].sort((a, b) => {
    const pa = priority(a[1]); const pb = priority(b[1]);
    return pb[0] - pa[0] || pb[1] - pa[1] || pb[2] - pa[2] || a[0].localeCompare(b[0], 'ko');
  });

  const near = (from, to) => {
    const km = haversineKm(from, to);
    return km === null || km <= maxKm;
  };

  const courses = [];
  for (const [region, places] of ranked) {
    if (courses.length >= limit) break;
    const sorted = [...places].sort((a, b) => {
      const rank = p => (p.state === 'want' ? 0 : p.saved ? 1 : 2);
      return rank(a) - rank(b) || a.name.localeCompare(b.name, 'ko');
    });
    const base = sorted.find(isBase) || sorted[0];
    if (!base) continue;
    const eat = sorted.find(p => p !== base && isEat(p) && near(base, p));
    const doing = sorted.find(p => p !== base && p !== eat && isDo(p) && near(base, p));
    const picked = [base, eat, doing].filter(Boolean);
    if (picked.length < 2) continue;
    const badges = [];
    if (picked.every(p => p.tags.includes('실내'))) badges.push('전부 실내');
    else if (picked.some(p => p.tags.includes('실내'))) badges.push('실내 1곳 포함');
    if (picked.every(p => p.tags.includes('주차가능'))) badges.push('모두 주차 가능');
    if (picked.every(p => p.tags.includes('아이동반'))) badges.push('아이 동반 적합');
    const legs = [];
    for (let i = 1; i < picked.length; i += 1) legs.push(haversineKm(picked[i - 1], picked[i]));
    const totalKm = legs.every(km => km !== null) ? Math.round(legs.reduce((a, b) => a + b, 0) * 10) / 10 : null;
    courses.push({
      id: `course-${region}-${picked.map(p => p.key).join('-')}`.slice(0, 120),
      region,
      title: `${region} 하루 코스`,
      places: picked,
      totalKm,
      badges
    });
  }
  return courses;
}

/** 네이버 지도 링크 — sid(숫자)가 있으면 장소 직행, 없으면 검색. */
export function naverMapUrl(place) {
  const sid = text(place && place.sid, 40);
  if (/^\d{6,}$/.test(sid)) return `https://map.naver.com/p/entry/place/${sid}`;
  const q = [place && place.name, (place && place.area) || (place && place.region)].filter(Boolean).join(' ');
  return `https://map.naver.com/p/search/${encodeURIComponent(q || '가족 나들이')}`;
}

const csvCell = (value) => {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** 내 목록을 CSV로 — 엑셀에서 바로 열리도록 BOM은 호출부에서 붙인다. */
export function toCsv(list) {
  const head = ['이름', '지역', '시·도', '구·군', '주소', '저장 목록', '별점', '방문일', '방문횟수', '방문기록', '분류', '태그', '상태', '저장', '메모', '위도', '경도', '출처', '링크'];
  const rows = (Array.isArray(list) ? list : []).map(place => [
    place.name,
    place.region,
    place.province || '',
    place.district || '',
    place.address || place.area || '',
    (place.listNames && place.listNames.length ? place.listNames : [place.listName]).filter(Boolean).join(' '),
    place.rating ?? '',
    place.visitedAt || '',
    place.visitCount ?? '',
    place.visitNote || '',
    place.categories.join(' '),
    place.tags.join(' '),
    place.state ? STATE_LABELS[place.state] : '',
    place.saved ? '저장함' : '',
    place.memo || '',
    place.lat ?? '',
    place.lng ?? '',
    place.sources.map(s => SOURCE_LABELS[s] || s).join(' '),
    naverMapUrl(place)
  ]);
  return [head, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
}

/** '마지막 갱신' 표기 — 값이 없으면 '기록 없음'. */
export function lastSyncedLabel(iso, now = Date.now()) {
  if (!iso) return '기록 없음';
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return '기록 없음';
  const diff = Math.max(0, now - at);
  if (diff < 60 * 1000) return '방금';
  if (diff < 60 * 60 * 1000) return `${Math.round(diff / 60000)}분 전`;
  if (diff < 24 * 60 * 60 * 1000) return `${Math.round(diff / 3600000)}시간 전`;
  return new Date(at).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
}

/** RTDB에서 읽은 값이 깨져 있어도 화면이 죽지 않게 모양을 맞춘다. */
export function sanitizePrivateData(raw) {
  const base = emptyPrivateData();
  if (!raw || typeof raw !== 'object') return base;
  for (const key of ['places', 'states', 'memos', 'saved', 'naverSaved', 'tombstones']) {
    base[key] = raw[key] && typeof raw[key] === 'object' && !Array.isArray(raw[key]) ? raw[key] : {};
  }
  base.lastSyncedAt = typeof raw.lastSyncedAt === 'string' ? raw.lastSyncedAt : null;
  Object.keys(base.states).forEach(sid => {
    if (!STATES.includes(base.states[sid])) delete base.states[sid];
  });
  Object.keys(base.memos).forEach(sid => {
    if (typeof base.memos[sid] !== 'string') delete base.memos[sid];
  });
  return base;
}

/* ============================================================
   3. 화면 — 열 때만 실행된다
   ============================================================ */
const esc = (value) => String(value === null || value === undefined ? '' : value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const $ = (root, sel) => (root ? root.querySelector(sel) : null);

const UI = {
  root: null,
  open: false,
  built: false,
  loading: false,
  aiPicks: [],
  data: emptyPrivateData(),
  list: [],
  filtered: [],
  mode: 'guest',          // guest | owner | read_only | error
  status: '',
  tab: 'all',
  query: '',
  region: REGION_ALL,          // 굵은 지역 필터(데이터 호환) — 화면에서는 쓰지 않는다
  province: REGION_ALL,        // 시·도 드롭다운
  district: REGION_ALL,        // 구·군 드롭다운
  filtersOpen: false,
  moreOpen: false,
  cats: new Set(),
  tags: new Set(),
  selected: new Set(),
  map: null,
  mapTargets: [],
  course: null,
  returnFocus: null,
  cssLoaded: false,
  ownerTried: false,
  lastError: null
};

function sessionInfo() {
  let state = 'signed_out';
  try {
    const api = window.VillageAccess;
    const snap = api && typeof api.authState === 'function' ? api.authState() : null;
    state = (snap && snap.state) || 'signed_out';
  } catch (error) { /* 게이트 없음 */ }
  return { state, owner: window.PAV_OWNER_VERIFIED === true };
}

async function idToken() {
  const firebase = window.firebase;
  const auth = firebase && typeof firebase.auth === 'function' ? firebase.auth() : null;
  const user = auth && auth.currentUser;
  if (!user || typeof user.getIdToken !== 'function') throw new Error('AUTH_REQUIRED');
  return user.getIdToken();
}

function dbUrl() {
  return FIREBASE_WEB_CONFIG.databaseURL;
}

async function rtdb(method, path, value) {
  const token = await idToken();
  const url = `${dbUrl()}${LOUNGE_PATH}${path ? '/' + path.split('/').map(encodeURIComponent).join('/') : ''}.json?auth=${encodeURIComponent(token)}`;
  const res = await fetch(url, {
    method,
    headers: value === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: value === undefined ? undefined : JSON.stringify(value)
  });
  if (res.status === 401 || res.status === 403) throw new Error('OWNER_ONLY');
  if (!res.ok) throw new Error('HTTP_' + res.status);
  if (method === 'GET') return res.json();
  return true;
}

function recompute() {
  UI.list = mergeLoungeData({ aiPicks: UI.aiPicks, privateData: UI.data });
  UI.filtered = filterPlaces(UI.list, {
    tab: UI.tab, query: UI.query, region: UI.region,
    province: UI.province, district: UI.district,
    categories: [...UI.cats], tags: [...UI.tags]
  });
}

/* ---------- 골격 ---------- */
function buildShell() {
  const root = document.createElement('div');
  root.className = 'cl-overlay';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', '가족 나들이 카페 라운지');
  root.innerHTML = `
    <div class="cl-shell">
      <header class="cl-head">
        <div class="cl-brand">
          <span class="cl-mark" aria-hidden="true">☕</span>
          <div class="cl-titles">
            <b>가족 나들이 · 카페 라운지</b>
            <span>인천 · 김포 · 부천 · 시흥 · 강화·영종 · 수도권 근교</span>
          </div>
        </div>
        <div class="cl-head-right">
          <span class="cl-mode" data-cl="mode">확인 중</span>
          <span class="cl-sync" data-cl="sync">마지막 갱신 —</span>
          <button type="button" class="cl-icon" data-cl-act="close" aria-label="라운지 닫기">✕</button>
        </div>
      </header>

      <div class="cl-bar">
        <label class="cl-search">
          <span aria-hidden="true">⌕</span>
          <input type="search" data-cl-input="query" placeholder="장소·지역·태그 검색" autocomplete="off" />
        </label>
        <div class="cl-geo">
          <label class="cl-sel" title="시·도">
            <span class="cl-sel-t">지역</span>
            <select data-cl-input="province" aria-label="시·도 선택"></select>
          </label>
          <label class="cl-sel" title="구·군">
            <span class="cl-sel-t" data-cl="district-label">구·군</span>
            <select data-cl-input="district" aria-label="구·군 선택"></select>
          </label>
        </div>
        <div class="cl-toggles">
          <button type="button" class="cl-toggle" data-cl-act="filters" aria-expanded="false" aria-controls="cl-fpanel">필터<b class="cl-tnum" data-cl="fnum" hidden>0</b></button>
          <button type="button" class="cl-toggle" data-cl-act="more" aria-expanded="false" aria-controls="cl-mpanel">더보기</button>
        </div>
      </div>

      <main class="cl-body">
        <nav class="cl-tabs" data-cl="tabs" aria-label="라운지 탭"></nav>

        <div class="cl-panelbar" id="cl-fpanel" data-cl="panel-filters" hidden>
          <div class="cl-quick" data-cl="quick" role="group" aria-label="빠른 태그"></div>
          <div class="cl-cats" data-cl="cats" role="group" aria-label="카테고리 필터"></div>
        </div>

        <div class="cl-panelbar cl-actionbar" id="cl-mpanel" data-cl="panel-actions" hidden>
          <button type="button" class="cl-btn" data-cl-act="import">장소 가져오기</button>
          <button type="button" class="cl-btn" data-cl-act="manual">직접 추가</button>
          <button type="button" class="cl-btn" data-cl-act="course">코스 추천</button>
          <button type="button" class="cl-btn" data-cl-act="csv">CSV 내보내기</button>
          <button type="button" class="cl-btn" data-cl-act="trash">휴지통(복구)</button>
        </div>

        <div class="cl-statusbar">
          <span data-cl="count">—</span>
          <span data-cl="hint" class="cl-hint"></span>
          <span class="cl-spacer"></span>
          <span class="cl-selbar" data-cl="selbar" hidden>
            <b data-cl="selcount">0</b>곳 선택
            <button type="button" class="cl-btn cl-danger" data-cl-act="bulk-delete">선택 삭제</button>
            <button type="button" class="cl-btn" data-cl-act="clear-select">선택 해제</button>
          </span>
        </div>
        <section class="cl-panel" data-cl="panel-list">
          <div class="cl-grid" data-cl="list"></div>
          <p class="cl-empty" data-cl="empty" hidden></p>
        </section>
        <section class="cl-panel" data-cl="panel-course" hidden></section>
        <section class="cl-panel" data-cl="panel-map" hidden>
          <div class="cl-map-note" data-cl="mapnote">지도는 [지도 보기]를 누를 때만 불러옵니다(OpenStreetMap·Leaflet, 무료).</div>
          <div class="cl-map" data-cl="map" role="application" aria-label="장소 지도"></div>
        </section>
        <section class="cl-panel" data-cl="panel-trash" hidden></section>
      </main>

      <div class="cl-toast" data-cl="toast" hidden></div>
      <div class="cl-sheet" data-cl="sheet" hidden></div>
    </div>`;
  document.body.appendChild(root);
  return root;
}

function injectCss() {
  if (UI.cssLoaded) return;
  UI.cssLoaded = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./cafe-lounge.css', import.meta.url).href;
  document.head.appendChild(link);
}

/* ---------- 상태 표시 ---------- */
function modeText() {
  if (UI.loading) return '불러오는 중';
  if (UI.mode === 'owner') return '소유자 확인 · 저장 가능';
  if (UI.mode === 'read_only') return '읽기 전용';
  if (UI.mode === 'error') return '개인 저장 읽기 실패';
  if (UI.mode === 'guest') return '로그인 전 · AI 추천만';
  return '확인 중';
}

function hintText() {
  if (UI.loading) return '';
  if (UI.mode === 'guest') return '개인 저장·메모는 소유자 로그인 후 열립니다.';
  if (UI.mode === 'error') return '비공개 데이터를 읽지 못했습니다. AI 추천은 그대로 볼 수 있습니다.';
  if (UI.mode === 'read_only') return '소유자 확인 중 — 저장 버튼이 잠겨 있습니다.';
  return '영업시간·가격은 확인된 값만 표시합니다.';
}

function toast(message, kind = 'ok') {
  const el = $(UI.root, '[data-cl="toast"]');
  if (!el) return;
  el.textContent = message;
  el.dataset.kind = kind;
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.hidden = true; }, 2600);
}

/* ---------- 필터 UI ---------- */
function renderGeoSelects() {
  const provinceSelect = $(UI.root, '[data-cl-input="province"]');
  const districtSelect = $(UI.root, '[data-cl-input="district"]');
  if (!provinceSelect || !districtSelect) return;
  provinceSelect.innerHTML = PROVINCES.map(province =>
    `<option value="${esc(province)}">${province === REGION_ALL ? '시·도 전체' : esc(province)}</option>`).join('');
  provinceSelect.value = PROVINCES.includes(UI.province) ? UI.province : REGION_ALL;
  const options = UI.province === REGION_ALL ? [{ id: REGION_ALL, label: '구·군 전체' }] : districtOptions(UI.province, UI.list);
  districtSelect.innerHTML = options.map(option => `<option value="${esc(option.id)}">${esc(option.label)}</option>`).join('');
  districtSelect.value = options.some(option => option.id === UI.district) ? UI.district : REGION_ALL;
  districtSelect.disabled = UI.province === REGION_ALL;
  const provinceBox = provinceSelect.closest('.cl-sel');
  const districtBox = districtSelect.closest('.cl-sel');
  if (provinceBox) provinceBox.classList.toggle('is-on', UI.province !== REGION_ALL);
  if (districtBox) districtBox.classList.toggle('is-on', UI.province !== REGION_ALL && UI.district !== REGION_ALL);
}

function renderFilters() {
  renderGeoSelects();
  const quick = $(UI.root, '[data-cl="quick"]');
  quick.innerHTML = TAG_FILTERS.map(tag => `
    <button type="button" class="cl-chip cl-chip-soft ${UI.tags.has(tag.id) ? 'is-on' : ''}" data-cl-tag="${esc(tag.id)}" aria-pressed="${UI.tags.has(tag.id)}">${esc(tag.label)}</button>`).join('');
  const cats = $(UI.root, '[data-cl="cats"]');
  cats.innerHTML = CATEGORIES.map(cat => `
    <button type="button" class="cl-chip ${UI.cats.has(cat) ? 'is-on' : ''}" data-cl-cat="${esc(cat)}" aria-pressed="${UI.cats.has(cat)}">${esc(cat)}</button>`).join('');
  const tabs = $(UI.root, '[data-cl="tabs"]');
  tabs.innerHTML = TABS.map(tab => `
    <button type="button" class="cl-tab ${UI.tab === tab.id ? 'is-on' : ''}" data-cl-tab="${tab.id}" aria-selected="${UI.tab === tab.id}">${esc(tab.label)}</button>`).join('');
  /* 접힘 단추 — 몇 개가 켜져 있는지 숫자로만 보여 준다(공간 절약) */
  const active = UI.tags.size + UI.cats.size;
  const fnum = $(UI.root, '[data-cl="fnum"]');
  if (fnum) { fnum.hidden = active === 0; fnum.textContent = String(active); }
  const filtersBtn = $(UI.root, '[data-cl-act="filters"]');
  const moreBtn = $(UI.root, '[data-cl-act="more"]');
  if (filtersBtn) {
    filtersBtn.setAttribute('aria-expanded', String(UI.filtersOpen));
    filtersBtn.classList.toggle('is-on', UI.filtersOpen || active > 0);
  }
  if (moreBtn) {
    moreBtn.setAttribute('aria-expanded', String(UI.moreOpen));
    moreBtn.classList.toggle('is-on', UI.moreOpen);
  }
  $(UI.root, '[data-cl="panel-filters"]').hidden = !UI.filtersOpen;
  $(UI.root, '[data-cl="panel-actions"]').hidden = !UI.moreOpen;
}

/* ---------- 카드 ---------- */
function stateButtons(place) {
  const disabled = UI.mode !== 'owner';
  return `<div class="cl-states" role="group" aria-label="상태">
    ${STATES.map(state => `<button type="button" class="cl-state ${place.state === state ? 'is-on' : ''} s-${state}"
      data-cl-act="state" data-sid="${esc(place.sid || place.key)}" data-state="${state}"
      ${disabled ? 'disabled title="소유자 확인 후 사용할 수 있습니다"' : ''}>${STATE_LABELS[state]}</button>`).join('')}
  </div>`;
}

function cardHtml(place) {
  const sidAttr = esc(place.sid || place.key);
  const cats = place.categories.map(c => `<span class="cl-badge">${esc(c)}</span>`).join('');
  const tags = place.tags.map(t => `<span class="cl-tag">${esc(t === '아이동반' ? '아이 동반' : t === '주차가능' ? '주차' : t === '실내' ? '실내' : t)}</span>`).join('');
  const sources = place.sources.map(s => `<span class="cl-src">${esc(SOURCE_LABELS[s] || s)}</span>`).join('');
  const regionLabel = place.province === '제주' && place.district ? `${place.region} · ${place.district}` : place.region;
  const personal = [
    (place.listNames && place.listNames.length ? place.listNames : [place.listName]).filter(Boolean).join(' · '),
    place.rating !== null && place.rating !== undefined ? `★ ${place.rating}` : '',
    place.visitedAt ? `방문 ${place.visitedAt}` : (place.hasVisited ? '방문 기록 있음' : ''),
    place.visitCount ? `${place.visitCount}회 방문` : ''
  ].filter(Boolean).join(' · ');
  const disabled = UI.mode !== 'owner';
  const checked = UI.selected.has(place.sid || place.key);
  return `<article class="cl-card ${place.state === 'excluded' ? 'is-excluded' : ''}" data-key="${sidAttr}">
    <div class="cl-card-top">
      <label class="cl-pick" title="선택">
        <input type="checkbox" data-cl-act="select" data-sid="${sidAttr}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''} />
      </label>
      <h3>${esc(place.name)}</h3>
      <span class="cl-region">${esc(regionLabel)}</span>
    </div>
    <p class="cl-area">${esc([place.area, place.hours !== '미확인' ? '영업 ' + place.hours : '영업시간 미확인'].filter(Boolean).join(' · '))}</p>
    <div class="cl-badges">${cats}${tags}</div>
    ${place.reason ? `<p class="cl-reason">${esc(place.reason)}</p>` : ''}
    ${place.note ? `<p class="cl-note">※ ${esc(place.note)}</p>` : ''}
    ${personal ? `<p class="cl-note">${esc(personal)}</p>` : ''}
    ${place.visitNote ? `<p class="cl-note">${esc(place.visitNote)}</p>` : ''}
    ${stateButtons(place)}
    <label class="cl-memo">
      <span>한 줄 메모</span>
      <input type="text" maxlength="200" value="${esc(place.memo)}" placeholder="${disabled ? '소유자 확인 후 사용' : '예: 주말 오전, 유모차 필요'}"
        data-cl-memo="${sidAttr}" ${disabled ? 'disabled' : ''} />
    </label>
    <div class="cl-card-actions">
      <a class="cl-btn cl-naver" href="${esc(naverMapUrl(place))}" target="_blank" rel="noopener noreferrer">네이버 지도 열기</a>
      <button type="button" class="cl-btn ${place.saved ? 'is-on' : ''}" data-cl-act="save" data-sid="${sidAttr}" ${disabled ? 'disabled' : ''}>${place.saved ? '저장함 ✓' : '저장'}</button>
      <button type="button" class="cl-btn cl-danger" data-cl-act="delete" data-sid="${sidAttr}" ${disabled ? 'disabled' : ''}>삭제</button>
    </div>
    <div class="cl-card-foot">
      <span class="cl-sources">${sources}</span>
      <span class="cl-verified">${esc(place.verified)}</span>
    </div>
  </article>`;
}

function renderList() {
  const list = $(UI.root, '[data-cl="list"]');
  const empty = $(UI.root, '[data-cl="empty"]');
  const isListTab = ['all', 'saved', 'ai', 'want', 'visited', 'revisit'].includes(UI.tab);
  $(UI.root, '[data-cl="panel-list"]').hidden = !isListTab;
  $(UI.root, '[data-cl="panel-course"]').hidden = UI.tab !== 'course';
  $(UI.root, '[data-cl="panel-map"]').hidden = UI.tab !== 'map';
  $(UI.root, '[data-cl="panel-trash"]').hidden = UI.tab !== 'trash';
  if (!isListTab) return;
  list.innerHTML = UI.filtered.map(cardHtml).join('');
  const nothing = UI.filtered.length === 0;
  empty.hidden = !nothing;
  empty.textContent = UI.loading ? '장소를 불러오는 중입니다…'
    : UI.tab === 'saved' ? '아직 저장한 장소가 없습니다. 카드의 [저장]을 누르거나 장소를 가져와 보세요.'
      : '조건에 맞는 장소가 없습니다. 필터를 풀거나 검색어를 지워 보세요.';
}

function renderBar() {
  maybeUpgradeOwner();
  const counts = countByState(UI.list);
  const countEl = $(UI.root, '[data-cl="count"]');
  const label = { all: '전체', saved: '내 저장', ai: 'AI 추천', want: '가고 싶은 곳', visited: '다녀온 곳', revisit: '다시 갈래요' }[UI.tab];
  const scoped = UI.province !== REGION_ALL || UI.cats.size > 0 || UI.tags.size > 0 || Boolean(UI.query);
  countEl.textContent = (UI.tab === 'all' && !scoped)
    ? `전체 ${counts.total}곳 · 저장 ${counts.saved}`
    : `${UI.tab === 'all' ? '전체' : label} ${UI.filtered.length}곳 · 전체 ${counts.total}`;
  $(UI.root, '[data-cl="mode"]').textContent = modeText();
  $(UI.root, '[data-cl="mode"]').dataset.mode = UI.mode;
  $(UI.root, '[data-cl="sync"]').textContent = '마지막 갱신 ' + lastSyncedLabel(UI.data.lastSyncedAt);
  $(UI.root, '[data-cl="hint"]').textContent = hintText();
  const selbar = $(UI.root, '[data-cl="selbar"]');
  selbar.hidden = UI.selected.size === 0;
  $(UI.root, '[data-cl="selcount"]').textContent = String(UI.selected.size);
}

function renderAll() {
  recompute();
  renderFilters();
  renderBar();
  renderList();
  if (UI.tab === 'course') renderCourse();
  if (UI.tab === 'trash') renderTrash();
  if (UI.tab === 'map') renderMap();
}

/* ---------- 코스 ---------- */
function renderCourse() {
  const panel = $(UI.root, '[data-cl="panel-course"]');
  const courses = buildCourses(UI.list, { limit: 3 });
  UI.course = courses;
  if (!courses.length) {
    panel.innerHTML = '<p class="cl-empty">코스를 만들 장소가 부족합니다. AI 추천을 저장하거나 장소를 추가해 보세요.</p>';
    return;
  }
  panel.innerHTML = `
    <p class="cl-course-lead">저장·가고 싶음으로 표시한 장소를 먼저 묶었습니다. 같은 지역에서 서로 15km 안쪽, 분류가 겹치지 않게 2~3곳을 고릅니다.</p>
    ${courses.map((course, index) => `
      <article class="cl-course">
        <div class="cl-course-head">
          <b>${index + 1}. ${esc(course.title)}</b>
          <span>${course.places.length}곳${course.totalKm !== null ? ` · 이동 약 ${course.totalKm}km` : ''}</span>
        </div>
        <div class="cl-course-badges">${course.badges.map(b => `<span class="cl-badge">${esc(b)}</span>`).join('')}</div>
        <ol class="cl-course-list">
          ${course.places.map(place => `
            <li>
              <span class="cl-course-cat">${esc(place.categories[0])}</span>
              <b>${esc(place.name)}</b>
              <span class="cl-course-area">${esc(place.area || place.region)}</span>
              <a href="${esc(naverMapUrl(place))}" target="_blank" rel="noopener noreferrer">지도</a>
            </li>`).join('')}
        </ol>
      </article>`).join('')}
    <p class="cl-fine">이 코스는 저장된 장소 좌표로 계산한 참고안입니다. 영업시간·휴무·주차는 방문 전에 확인하세요.</p>`;
}

/* ---------- 휴지통 ---------- */
function renderTrash() {
  const panel = $(UI.root, '[data-cl="panel-trash"]');
  const entries = Object.entries(UI.data.tombstones || {});
  if (!entries.length) {
    panel.innerHTML = '<p class="cl-empty">휴지통이 비어 있습니다. 삭제한 장소는 여기에 남아 다시 등록되지 않습니다.</p>';
    return;
  }
  panel.innerHTML = `
    <p class="cl-course-lead">삭제 기록(tombstone)입니다. 복구하면 같은 장소가 AI 추천·가져오기에서 다시 나타나지 않도록 막던 기록이 풀립니다.</p>
    <ul class="cl-trash">
      ${entries.map(([sid, value]) => {
        const place = value && value.place ? value.place : null;
        const name = (place && place.name) || sid;
        const at = value && value.at ? lastSyncedLabel(value.at) : '시각 미기록';
        return `<li><span class="cl-trash-name">${esc(name)}</span><span class="cl-trash-at">${esc(at)}</span>
          <button type="button" class="cl-btn" data-cl-act="restore" data-sid="${esc(sid)}" ${UI.mode !== 'owner' ? 'disabled' : ''}>복구</button></li>`;
      }).join('')}
    </ul>`;
}

/* ---------- 지도 (누를 때만 Leaflet 로드) ---------- */
let leafletPromise = null;
function loadLeaflet() {
  if (window.L && window.L.map) return Promise.resolve(window.L);
  if (leafletPromise) return leafletPromise;
  leafletPromise = new Promise((resolve, reject) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    document.head.appendChild(css);
    const script = document.createElement('script');
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.async = true;
    script.onload = () => (window.L && window.L.map ? resolve(window.L) : reject(new Error('LEAFLET_MISSING')));
    script.onerror = () => reject(new Error('LEAFLET_LOAD_FAILED'));
    document.head.appendChild(script);
  }).catch(error => {
    leafletPromise = null;
    throw error;
  });
  return leafletPromise;
}

async function renderMap() {
  const box = $(UI.root, '[data-cl="map"]');
  const note = $(UI.root, '[data-cl="mapnote"]');
  const pinned = UI.filtered.filter(p => p.lat !== null && p.lng !== null);
  note.textContent = pinned.length
    ? `현재 필터의 ${pinned.length}곳을 표시합니다. 핀을 누르면 네이버 지도로 바로 갈 수 있습니다.`
    : '좌표가 있는 장소가 없습니다. 지도는 [지도 보기]를 누를 때만 불러옵니다(OpenStreetMap·Leaflet, 무료).';
  try {
    const L = await loadLeaflet();
    if (UI.tab !== 'map' || !UI.open) return;
    if (!UI.map) {
      UI.map = L.map(box, { scrollWheelZoom: true, attributionControl: true });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors'
      }).addTo(UI.map);
    }
    UI.map.eachLayer(layer => { if (layer instanceof L.Marker) UI.map.removeLayer(layer); });
    if (!pinned.length) { UI.map.setView([37.45, 126.7], 9); return; }
    const markers = pinned.map(place => {
      const marker = L.marker([place.lat, place.lng], { title: place.name });
      marker.bindPopup(`<b>${esc(place.name)}</b><br>${esc(place.region)} · ${esc(place.categories[0])}<br>
        <a href="${esc(naverMapUrl(place))}" target="_blank" rel="noopener noreferrer">네이버 지도 열기</a>`);
      marker.addTo(UI.map);
      return marker;
    });
    const group = L.featureGroup(markers);
    UI.map.fitBounds(group.getBounds().pad(0.18), { maxZoom: 12 });
    setTimeout(() => { try { UI.map.invalidateSize(); } catch (e) { } }, 80);
  } catch (error) {
    note.textContent = '지도를 불러오지 못했습니다(네트워크 또는 CDN 차단). 목록의 [네이버 지도 열기]를 그대로 쓰실 수 있습니다.';
  }
}

/* 소유자 판정은 페이지 부팅 뒤 비동기로 끝난다. 라운지를 연 뒤 늦게 확인되면 저장 버튼을 풀어 준다.
   (실시간 리스너 대신, 열 때 한 번 + 화면을 그릴 때 한 번만 다시 본다) */
async function maybeUpgradeOwner() {
  if (UI.ownerTried || UI.mode === 'owner' || !UI.open) return;
  const info = sessionInfo();
  if (info.state !== 'signed_in' || window.PAV_OWNER_VERIFIED !== true) return;
  UI.ownerTried = true;
  await loadPrivateOnce();
  if (UI.open && UI.mode === 'owner') renderAll();
}

/* ---------- 개인 데이터 쓰기 ---------- */
function requireOwner() {
  if (UI.mode === 'owner') return true;
  toast(sessionInfo().state === 'signed_in' ? '소유자 확인이 끝나지 않아 저장할 수 없습니다.' : '소유자 로그인 후 저장할 수 있습니다.', 'warn');
  return false;
}

async function setState(sid, state) {
  if (!requireOwner()) return;
  const current = UI.data.states[sid];
  const next = current === state ? null : state;
  const before = JSON.stringify(UI.data.states);
  if (next) UI.data.states[sid] = next; else delete UI.data.states[sid];
  recompute(); renderBar(); renderList();
  try {
    if (next) await rtdb('PUT', `states/${sid}`, next);
    else await rtdb('DELETE', `states/${sid}`);
    await touch();
  } catch (error) {
    UI.data.states = JSON.parse(before);
    recompute(); renderBar(); renderList();
    toast(error.message === 'OWNER_ONLY' ? '권한이 없습니다. Firebase 규칙의 /private/cafeLounge 쓰기 허용이 필요합니다.' : '상태를 저장하지 못했습니다.', 'warn');
  }
}

async function toggleSave(sid) {
  if (!requireOwner()) return;
  const next = !UI.data.saved[sid];
  if (next) UI.data.saved[sid] = true; else delete UI.data.saved[sid];
  recompute(); renderBar(); renderList();
  try {
    if (next) await rtdb('PUT', `saved/${sid}`, true);
    else await rtdb('DELETE', `saved/${sid}`);
    await touch();
  } catch (error) {
    if (next) delete UI.data.saved[sid]; else UI.data.saved[sid] = true;
    recompute(); renderBar(); renderList();
    toast('저장 표시를 바꾸지 못했습니다.', 'warn');
  }
}

let memoTimer = null;
async function saveMemo(sid, value) {
  if (!requireOwner()) return;
  const memo = String(value || '').slice(0, 200);
  if (memo) UI.data.memos[sid] = memo; else delete UI.data.memos[sid];
  recompute();
  clearTimeout(memoTimer);
  memoTimer = setTimeout(async () => {
    try {
      if (memo) await rtdb('PUT', `memos/${sid}`, memo);
      else await rtdb('DELETE', `memos/${sid}`);
      await touch();
    } catch (error) {
      toast('메모를 저장하지 못했습니다.', 'warn');
    }
  }, 500);
}

async function deletePlace(sid, place) {
  if (!requireOwner()) return;
  const entry = { at: new Date().toISOString(), place: place ? {
    sid: place.sid, name: place.name, region: place.region, province: place.province,
    district: place.district, area: place.area, address: place.address,
    listName: place.listName, listNames: place.listNames, rating: place.rating,
    visitedAt: place.visitedAt, visitCount: place.visitCount, visitNote: place.visitNote,
    hasVisited: place.hasVisited,
    categories: place.categories, tags: place.tags, lat: place.lat, lng: place.lng,
    url: place.url, reason: place.reason, verified: place.verified
  } : null };
  try {
    await rtdb('PUT', `tombstones/${sid}`, entry);
    await rtdb('DELETE', `places/${sid}`).catch(() => { });
    await rtdb('DELETE', `states/${sid}`).catch(() => { });
    await rtdb('DELETE', `memos/${sid}`).catch(() => { });
    await rtdb('DELETE', `saved/${sid}`).catch(() => { });
    UI.data.tombstones[sid] = entry;
    delete UI.data.places[sid]; delete UI.data.states[sid];
    delete UI.data.memos[sid]; delete UI.data.saved[sid];
    await touch();
    UI.selected.delete(sid);
    recompute(); renderBar(); renderList();
    toast('삭제했습니다. 휴지통에서 복구할 수 있습니다.');
  } catch (error) {
    toast('삭제하지 못했습니다.', 'warn');
  }
}

async function restorePlace(sid) {
  if (!requireOwner()) return;
  const entry = UI.data.tombstones[sid];
  try {
    await rtdb('DELETE', `tombstones/${sid}`);
    if (entry && entry.place) await rtdb('PUT', `places/${sid}`, { ...entry.place, sources: ['manual'] });
    delete UI.data.tombstones[sid];
    if (entry && entry.place) UI.data.places[sid] = { ...entry.place, sources: ['manual'] };
    await touch();
    recompute(); renderBar(); renderTrash();
    toast('복구했습니다.');
  } catch (error) {
    toast('복구하지 못했습니다.', 'warn');
  }
}

async function bulkDelete() {
  if (!requireOwner()) return;
  const keys = [...UI.selected];
  if (!keys.length) return;
  for (const sid of keys) {
    const place = UI.list.find(p => (p.sid || p.key) === sid);
    await deletePlace(sid, place);
  }
  UI.selected.clear();
  renderBar(); renderList();
}

async function touch() {
  const now = new Date().toISOString();
  UI.data.lastSyncedAt = now;
  try { await rtdb('PUT', 'lastSyncedAt', now); } catch (error) { /* 갱신 시각은 실패해도 화면 값은 유지 */ }
}

/* ---------- 가져오기·직접 추가 ---------- */
function openSheet(html) {
  const sheet = $(UI.root, '[data-cl="sheet"]');
  sheet.innerHTML = `<div class="cl-sheet-card" role="document">${html}</div>`;
  sheet.hidden = false;
  const first = sheet.querySelector('input, textarea, button');
  if (first) setTimeout(() => { try { first.focus(); } catch (e) { } }, 30);
}

function closeSheet() {
  const sheet = $(UI.root, '[data-cl="sheet"]');
  if (sheet) { sheet.hidden = true; sheet.innerHTML = ''; }
}

function openImport() {
  if (UI.mode !== 'owner') { requireOwner(); return; }
  openSheet(`
    <div class="cl-sheet-head"><b>장소 가져오기</b><button type="button" class="cl-icon" data-cl-act="sheet-close" aria-label="닫기">✕</button></div>
    <p class="cl-sheet-note">JSON 배열을 붙여넣거나 .json 파일을 고르세요. 네이버 저장 목록에서 내려받은 파일도 같은 형식이면 됩니다.
      주소에 지역명(인천·부천·시흥·김포·강화·제주 등)이 있으면 지역은 자동으로 잡히고,
      제주 장소는 제주시·서귀포시로 나뉩니다. 저장 목록명(listName)·별점(rating)·방문 기록(visitedAt·visitCount·visitNote)이 있으면 함께 보존됩니다.</p>
    <div class="cl-sheet-row">
      <input type="file" accept=".json,application/json" data-cl-input="file" />
      <input type="url" data-cl-input="import-url" placeholder="https://…/places.json (CORS 허용 필요)" />
      <button type="button" class="cl-btn" data-cl-act="import-url">URL에서 읽기</button>
    </div>
    <textarea data-cl-input="import-text" rows="8" placeholder='[{"name":"송도 센트럴파크","address":"인천 연수구…","lat":37.39,"lng":126.63,"url":"https://…","categories":["공원·산책"],"tags":["아이동반","주차가능"]}]'></textarea>
    <div class="cl-sheet-foot">
      <span data-cl="import-msg" class="cl-sheet-msg"></span>
      <button type="button" class="cl-btn" data-cl-act="sheet-close">취소</button>
      <button type="button" class="cl-btn cl-primary" data-cl-act="import-apply">가져오기</button>
    </div>
    <p class="cl-fine">가져온 장소는 소유자 전용 RTDB(/private/cafeLounge)에만 저장됩니다. 공개 저장소에는 쓰지 않습니다.</p>`);
}

async function applyImport() {
  const textarea = $(UI.root, '[data-cl-input="import-text"]');
  const msg = $(UI.root, '[data-cl="import-msg"]');
  const parsed = parseImportPayload(textarea ? textarea.value : '');
  if (!parsed.ok) {
    msg.textContent = parsed.errors[0] || '가져올 장소가 없습니다.';
    return;
  }
  msg.textContent = `${parsed.places.length}곳을 저장하는 중…`;
  const placesPatch = {};
  const naverPatch = {};
  parsed.places.forEach(place => {
    const sid = place.sid || stableImportSid(place);
    const merged = mergeImportedPlace(placesPatch[sid] || UI.data.places[sid], { ...place, sid });
    placesPatch[sid] = { ...merged, sid, sources: [...new Set([...(merged.sources || []), place.sources.includes('naver') ? 'naver' : 'manual'])] };
    if (place.sources.includes('naver')) naverPatch[sid] = true;
  });
  try {
    await rtdb('PATCH', 'places', placesPatch);
    if (Object.keys(naverPatch).length) await rtdb('PATCH', 'naverSaved', naverPatch);
    Object.assign(UI.data.places, placesPatch);
    Object.assign(UI.data.naverSaved, naverPatch);
    await touch();
    closeSheet();
    recompute(); renderBar(); renderList();
    toast(`${parsed.places.length}곳을 가져왔습니다.`);
  } catch (error) {
    msg.textContent = error.message === 'OWNER_ONLY'
      ? '권한이 없습니다. Firebase 규칙에서 /private/cafeLounge 소유자 쓰기를 허용해야 저장됩니다.'
      : '저장하지 못했습니다: ' + error.message;
  }
}

async function importFromUrl() {
  const input = $(UI.root, '[data-cl-input="import-url"]');
  const msg = $(UI.root, '[data-cl="import-msg"]');
  const url = input ? input.value.trim() : '';
  if (!url) { msg.textContent = 'URL을 입력하세요.'; return; }
  msg.textContent = '불러오는 중…';
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const body = await res.text();
    const textarea = $(UI.root, '[data-cl-input="import-text"]');
    textarea.value = body;
    msg.textContent = '불러왔습니다. [가져오기]를 누르면 저장합니다.';
  } catch (error) {
    msg.textContent = 'URL을 읽지 못했습니다(대부분 CORS 차단). 파일로 저장한 뒤 골라 주세요.';
  }
}

function openManual() {
  if (UI.mode !== 'owner') { requireOwner(); return; }
  openSheet(`
    <div class="cl-sheet-head"><b>장소 직접 추가</b><button type="button" class="cl-icon" data-cl-act="sheet-close" aria-label="닫기">✕</button></div>
    <div class="cl-form">
      <label>상호명<input type="text" data-cl-input="m-name" maxlength="80" placeholder="예: 동네 키즈카페" /></label>
      <label>지역<select data-cl-input="m-region">${REGIONS.map(r => `<option value="${esc(r)}">${esc(r)}</option>`).join('')}</select></label>
      <label>주소·동네<input type="text" data-cl-input="m-area" maxlength="80" placeholder="예: 인천 연수구 송도동" /></label>
      <label>링크(선택)<input type="url" data-cl-input="m-url" placeholder="https://…" /></label>
      <div class="cl-form-wide"><span class="cl-form-label">분류(여러 개 가능)</span>
        <div class="cl-checks" data-cl="m-cats">${CATEGORIES.map(c => `<label><input type="checkbox" value="${esc(c)}" ${c === '가족 나들이' ? 'checked' : ''} /> ${esc(c)}</label>`).join('')}</div>
      </div>
      <div class="cl-form-wide"><span class="cl-form-label">태그</span>
        <div class="cl-checks" data-cl="m-tags">${BASE_TAGS.map(t => `<label><input type="checkbox" value="${esc(t)}" ${t === '아이동반' ? 'checked' : ''} /> ${esc(t === '아이동반' ? '아이 동반' : t === '주차가능' ? '주차' : t)}</label>`).join('')}</div>
      </div>
      <label>한 줄 메모<input type="text" data-cl-input="m-memo" maxlength="200" placeholder="예: 주말 오전이 한산" /></label>
    </div>
    <div class="cl-sheet-foot">
      <span data-cl="manual-msg" class="cl-sheet-msg"></span>
      <button type="button" class="cl-btn" data-cl-act="sheet-close">취소</button>
      <button type="button" class="cl-btn cl-primary" data-cl-act="manual-apply">추가</button>
    </div>`);
}

async function applyManual() {
  const val = name => { const node = $(UI.root, `[data-cl-input="${name}"]`); return node ? node.value : ''; };
  const msg = $(UI.root, '[data-cl="manual-msg"]');
  const name = val('m-name').trim();
  if (!name) { msg.textContent = '상호명을 입력하세요.'; return; }
  const categories = [...UI.root.querySelectorAll('[data-cl="m-cats"] input:checked')].map(n => n.value);
  const tags = [...UI.root.querySelectorAll('[data-cl="m-tags"] input:checked')].map(n => n.value);
  const sid = `manual-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const place = normalizePlace({
    sid, name, region: val('m-region'), area: val('m-area'), url: val('m-url'),
    categories, tags, reason: '', verified: '직접 추가(미확인)'
  }, { source: 'manual' });
  const memo = val('m-memo').trim();
  try {
    await rtdb('PUT', `places/${sid}`, { ...place, sources: ['manual'] });
    if (memo) await rtdb('PUT', `memos/${sid}`, memo.slice(0, 200));
    UI.data.places[sid] = { ...place, sources: ['manual'] };
    if (memo) UI.data.memos[sid] = memo.slice(0, 200);
    await touch();
    closeSheet();
    recompute(); renderBar(); renderList();
    toast('장소를 추가했습니다.');
  } catch (error) {
    msg.textContent = error.message === 'OWNER_ONLY' ? '권한이 없습니다. Firebase 규칙의 쓰기 허용이 필요합니다.' : '저장하지 못했습니다.';
  }
}

function exportCsv() {
  const rows = UI.filtered.length ? UI.filtered : UI.list;
  if (!rows.length) { toast('내보낼 장소가 없습니다.', 'warn'); return; }
  const blob = new Blob(['\ufeff' + toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cafe-lounge-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  toast(`${rows.length}곳을 CSV로 내보냈습니다.`);
}

/* ---------- 이벤트 ---------- */
/* 필터가 바뀌면 목록을 다시 계산한다. (계산 없이 그리기만 하면 이전 목록이 남는다) */
function applyFilters() {
  recompute();
  renderBar();
  renderList();
  if (UI.tab === 'map') renderMap();
  if (UI.tab === 'course') renderCourse();
}

function bindEvents(root) {
  root.addEventListener('click', event => {
    const target = event.target.closest('[data-cl-act], [data-cl-region], [data-cl-cat], [data-cl-tag], [data-cl-tab]');
    if (!target) return;
    if (target.dataset.clRegion) {
      UI.region = target.dataset.clRegion;
      renderFilters(); applyFilters();
      return;
    }
    if (target.dataset.clCat) {
      const cat = target.dataset.clCat;
      if (UI.cats.has(cat)) UI.cats.delete(cat); else UI.cats.add(cat);
      renderFilters(); applyFilters();
      return;
    }
    if (target.dataset.clTag) {
      const tag = target.dataset.clTag;
      if (UI.tags.has(tag)) UI.tags.delete(tag); else UI.tags.add(tag);
      renderFilters(); applyFilters();
      return;
    }
    if (target.dataset.clTab) {
      UI.tab = target.dataset.clTab;
      if (UI.tab === 'trash') UI.selected.clear();
      renderFilters(); applyFilters();
      if (UI.tab === 'course') renderCourse();
      if (UI.tab === 'trash') renderTrash();
      if (UI.tab === 'map') renderMap();
      return;
    }
    const act = target.dataset.clAct;
    const sid = target.dataset.sid;
    if (act === 'close') { closeCafeLounge(); return; }
    if (act === 'filters') { UI.filtersOpen = !UI.filtersOpen; renderFilters(); return; }
    if (act === 'more') { UI.moreOpen = !UI.moreOpen; renderFilters(); return; }
    if (act === 'state') { setState(sid, target.dataset.state); return; }
    if (act === 'save') { toggleSave(sid); return; }
    if (act === 'select') { /* change 이벤트에서 처리 */ return; }
    if (act === 'delete') {
      const place = UI.list.find(p => (p.sid || p.key) === sid);
      if (window.confirm(`'${place ? place.name : sid}'을(를) 삭제할까요? 휴지통에서 복구할 수 있습니다.`)) deletePlace(sid, place);
      return;
    }
    if (act === 'bulk-delete') {
      if (window.confirm(`${UI.selected.size}곳을 삭제할까요? 휴지통에서 복구할 수 있습니다.`)) bulkDelete();
      return;
    }
    if (act === 'clear-select') { UI.selected.clear(); renderBar(); renderList(); return; }
    if (act === 'restore') { restorePlace(sid); return; }
    if (act === 'import') { openImport(); return; }
    if (act === 'manual') { openManual(); return; }
    if (act === 'course') { UI.tab = 'course'; renderFilters(); applyFilters(); renderCourse(); return; }
    if (act === 'csv') { exportCsv(); return; }
    if (act === 'trash') { UI.tab = 'trash'; renderFilters(); applyFilters(); renderTrash(); return; }
    if (act === 'sheet-close') { closeSheet(); return; }
    if (act === 'import-apply') { applyImport(); return; }
    if (act === 'import-url') { importFromUrl(); return; }
    if (act === 'manual-apply') { applyManual(); }
  });

  root.addEventListener('change', event => {
    const target = event.target;
    if (target.dataset && target.dataset.clAct === 'select') {
      const sid = target.dataset.sid;
      if (target.checked) UI.selected.add(sid); else UI.selected.delete(sid);
      renderBar();
      return;
    }
    if (target.dataset && target.dataset.clInput === 'province') {
      UI.province = PROVINCES.includes(target.value) ? target.value : REGION_ALL;
      UI.district = REGION_ALL;
      renderFilters();
      applyFilters();
      return;
    }
    if (target.dataset && target.dataset.clInput === 'district') {
      UI.district = target.value || REGION_ALL;
      renderFilters();
      applyFilters();
      return;
    }
    if (target.dataset && target.dataset.clInput === 'file') {
      const file = target.files && target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const textarea = $(UI.root, '[data-cl-input="import-text"]');
        if (textarea) textarea.value = String(reader.result || '');
        const msg = $(UI.root, '[data-cl="import-msg"]');
        if (msg) msg.textContent = '파일을 읽었습니다. [가져오기]를 누르면 저장합니다.';
      };
      reader.readAsText(file, 'utf-8');
    }
  });

  let searchTimer = null;
  root.addEventListener('input', event => {
    const target = event.target;
    if (target.dataset && target.dataset.clInput === 'query') {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        UI.query = target.value;
        applyFilters();
      }, 140);
      return;
    }
    if (target.dataset && target.dataset.clMemo) {
      const sid = target.dataset.clMemo;
      const place = UI.list.find(p => (p.sid || p.key) === sid);
      if (place) place.memo = target.value;
      saveMemo(sid, target.value);
    }
  });

  root.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (!$(UI.root, '[data-cl="sheet"]').hidden) { closeSheet(); return; }
      closeCafeLounge();
    }
    if (event.key === 'Enter' && event.target.dataset && event.target.dataset.clMemo) {
      event.target.blur();
    }
  });
}

/* ---------- 열기·닫기 ---------- */
async function loadAiPicks() {
  try {
    const url = new URL(AI_PICKS_URL, import.meta.url);
    const res = await fetch(url.href, { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    return Array.isArray(json) ? json : (Array.isArray(json.places) ? json.places : []);
  } catch (error) {
    UI.lastError = String(error && error.message || error);
    return [];
  }
}

async function loadPrivateOnce() {
  const info = sessionInfo();
  if (info.state !== 'signed_in') { UI.mode = 'guest'; return; }
  try {
    const raw = await rtdb('GET', '');
    UI.data = sanitizePrivateData(raw);
    UI.mode = info.owner ? 'owner' : 'read_only';
  } catch (error) {
    UI.data = emptyPrivateData();
    UI.mode = error.message === 'OWNER_ONLY' ? 'guest' : 'error';
  }
}

export async function openCafeLounge({ focus = true } = {}) {
  if (UI.open) { if (focus) $(UI.root, '[data-cl-input="query"]')?.focus(); return; }
  injectCss();
  if (!UI.built) {
    /* 모바일은 접힌 채로 연다 — 첫 화면에 장소 카드가 여러 개 보이게. PC는 펼친 채로. */
    const compact = typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(max-width: 760px)').matches : false;
    UI.filtersOpen = !compact;
    UI.moreOpen = !compact;
    UI.root = buildShell();
    bindEvents(UI.root);
    UI.built = true;
    UI.returnFocus = document.activeElement;
  }
  UI.open = true;
  UI.ownerTried = false;
  UI.root.hidden = false;
  document.documentElement.classList.add('cl-lock');
  UI.loading = true;
  renderFilters(); renderBar(); renderList();

  if (!UI.aiPicks.length) UI.aiPicks = await loadAiPicks();
  await loadPrivateOnce();
  UI.loading = false;
  renderAll();
  /* 부팅 직후 소유자 확인이 늦게 끝나는 경우를 한 번 더 본다 */
  setTimeout(() => { try { maybeUpgradeOwner(); } catch (e) { } }, 2000);
  if (focus) { try { $(UI.root, '[data-cl-input="query"]').focus({ preventScroll: true }); } catch (e) { } }
  document.dispatchEvent(new CustomEvent('pav:cafe-lounge', { detail: { open: true, mode: UI.mode, total: UI.list.length } }));
}

export function closeCafeLounge() {
  if (!UI.open || !UI.root) return;
  UI.open = false;
  UI.root.hidden = true;
  closeSheet();
  document.documentElement.classList.remove('cl-lock');
  if (UI.returnFocus && typeof UI.returnFocus.focus === 'function') {
    try { UI.returnFocus.focus({ preventScroll: true }); } catch (e) { }
  }
  document.dispatchEvent(new CustomEvent('pav:cafe-lounge', { detail: { open: false } }));
}

export function isCafeLoungeOpen() {
  return UI.open;
}

/** 디버그·검증용(읽기 전용) — 화면 없이 현재 계산 결과만 본다. */
export function loungeSnapshot() {
  return Object.freeze({
    open: UI.open,
    mode: UI.mode,
    tab: UI.tab,
    aiPicks: UI.aiPicks.length,
    total: UI.list.length,
    filtered: UI.filtered.length
  });
}
