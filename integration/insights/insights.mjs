/**
 * 무작위 인사이트 — 값(모델)만 만드는 파일 (2026-12-06)
 *
 * 무엇을 하는가
 *  - 마구 던진 텍스트·링크·메모를 ① 유형 자동 분류 ② 태그 추출 ③ 중복 안내까지 거쳐
 *    유형별 카드(명언=원문+한줄적용, 툴=이름+링크+용도+유무료, 지식/프롬프트=핵심요약+복사)로 바꿉니다.
 *
 * 2026-12-07 — 링크·캡처 자동 분류(analyze.mjs)와 보낼 곳(아카이브/러닝센터), 등록한 글 수정(applyEdits).
 *
 * 원칙
 *  - **AI 호출 없음.** 정규식·사전 점수로만 분류합니다(무료 한도·지연 없음, 결과가 항상 같음).
 *  - 분류 결과에는 **왜 그렇게 나눴는지**(`reasons`)를 함께 돌려줍니다. 화면이 그대로 보여 줍니다.
 *  - 없는 값은 만들지 않습니다. 유무료가 글에 없으면 `unknown`(유무료 미표기)입니다.
 *  - 화면 코드는 이 파일의 값만 그립니다(판정·계산은 여기서 끝).
 */

export const SCHEMA_VERSION = '1.1.0';

/** 한 인사이트에 붙일 수 있는 사진 수(2026-12-06 대표님 지시 — 1장 → 10장). */
export const MAX_IMAGES = 10;

export const TYPE = Object.freeze({
  QUOTE: 'quote',
  COURSE: 'course',
  TOOL: 'tool',
  KNOWLEDGE: 'knowledge',
  PROMPT: 'prompt',
  IDEA: 'idea'
});

/** 필터 칩 순서 — 승인 시안의 컬러 칩과 1:1. */
export const TYPE_ORDER = Object.freeze([TYPE.QUOTE, TYPE.COURSE, TYPE.TOOL, TYPE.KNOWLEDGE, TYPE.PROMPT, TYPE.IDEA]);

export const TYPE_META = Object.freeze({
  [TYPE.QUOTE]: { label: '명언·마인드', short: '명언', tone: 'violet', icon: 'quote' },
  [TYPE.COURSE]: { label: '강의·교육', short: '강의', tone: 'navy', icon: 'play' },
  [TYPE.TOOL]: { label: '유용한 툴', short: '툴', tone: 'emerald', icon: 'tool' },
  [TYPE.KNOWLEDGE]: { label: '실무 지식', short: '지식', tone: 'sky', icon: 'book' },
  [TYPE.PROMPT]: { label: '프롬프트', short: '프롬프트', tone: 'amber', icon: 'prompt' },
  [TYPE.IDEA]: { label: '사업 아이디어', short: '아이디어', tone: 'coral', icon: 'bulb' }
});

/**
 * 어디로 보내는가 (2026-12-07)
 *  - 자료 아카이브 = 이 보드(무작위 인사이트)에 카드로 보관
 *  - 러닝센터 = AI Learning Hub(`/learningHub/items`)로 보내 학습 목록에 세움
 */
export const DESTINATION = Object.freeze({ ARCHIVE: 'archive', LEARNING: 'learning' });

export const DESTINATION_META = Object.freeze({
  [DESTINATION.ARCHIVE]: { label: '자료 아카이브', short: '아카이브', note: '이 보드에 카드로 보관합니다.' },
  [DESTINATION.LEARNING]: { label: '러닝센터', short: '러닝센터', note: 'AI Learning Hub 학습 목록으로 보냅니다.' }
});

/** 제목을 어디서 얻었는가 — 'host' 면 제목 미확인(직접 적기 권장). */
export const TITLE_SOURCE = Object.freeze({
  TEXT: 'text',
  URL: 'url',
  HOST: 'host',
  REMOTE: 'remote',
  MANUAL: 'manual'
});

export const FREE_META = Object.freeze({
  free: { label: '무료', tone: 'emerald' },
  paid: { label: '유료', tone: 'amber' },
  unknown: { label: '유무료 미표기', tone: 'slate' }
});

/* ---------------------------------------------------------------- 주소 ---- */

const TRACKING_PARAMS = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
  'fbclid', 'gclid', 'igshid', 'si', 'ref', 'ref_src', 'spm', 'feature', 'mc_cid', 'mc_eid'
]);

/** 비교용으로만 쓰는 정규화 — 표시에는 원문 주소를 그대로 씁니다. */
export function normalizeUrl(value) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw) return '';
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch (error) {
    return raw.toLowerCase().replace(/\/+$/, '');
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const path = url.pathname.replace(/\/+$/, '');
  const params = [...url.searchParams.entries()]
    .filter(([key]) => !TRACKING_PARAMS.has(key.toLowerCase()) && !key.toLowerCase().startsWith('utm_'))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const query = params.length ? `?${params.map(([key, val]) => `${key}=${val}`).join('&')}` : '';
  return `${host}${path}${query}`.toLowerCase();
}

/** 글 안의 첫 링크. 끝에 붙은 문장부호는 뗍니다. */
export function extractUrl(text) {
  const match = String(text == null ? '' : text).match(/https?:\/\/[^\s<>"'`)\]]+/i);
  if (!match) return '';
  return match[0].replace(/[.,;:!?)\]}>'"]+$/, '');
}

export function hostOf(value) {
  const normalized = normalizeUrl(value);
  const host = normalized.split('/')[0] || '';
  return host.replace(/^www\./, '');
}

/* ------------------------------------------------------------ 분류 사전 ---- */

export const TOOL_HOSTS = new Map(Object.entries({
  'notebooklm.google.com': 'NotebookLM',
  'vids.google.com': 'Google Vids',
  'labs.google': 'Pomelli',
  'stitch.withgoogle.com': 'Stitch',
  'aistudio.google.com': 'AI Studio',
  'photopea.com': 'Photopea',
  'sortfeed.com': 'Sortfeed',
  'sandcastles.ai': 'sandcastles.ai',
  'animejs.com': 'anime.js',
  'bklit.com': 'bklit',
  'tiokorea.com': 'tiokorea',
  'heymomdi.com': 'momdi',
  'ppopstudio.com': 'Le Bureau des agents',
  'ahrefs.com': 'ahrefs',
  'chatgpt.com': 'ChatGPT',
  'claude.ai': 'Claude',
  'gemini.google.com': 'Gemini',
  'canva.com': 'Canva',
  'notion.so': 'Notion'
}));

const PROMPT_HINTS = [
  ['프롬프트', 3], ['prompt', 3], ['지시문', 2], ['역할을 맡아', 2], ['당신은', 2],
  ['해줘', 1], ['해 주세요', 1], ['해주세요', 1], ['작성해', 1], ['분석해', 1],
  ['다음 형식', 2], ['아래 형식', 2], ['규칙', 1], ['붙여넣기', 1], ['[수정할', 1]
];

const QUOTE_HINTS = [
  ['명언', 3], ['인용', 2], ['말씀', 1], ['어록', 3], ['글귀', 2], ['다짐', 1]
];

const IDEA_HINTS = [
  ['아이디어', 3], ['사업', 2], ['수익화', 3], ['수익', 2], ['매출', 2], ['런칭', 2],
  ['상품', 1], ['판매', 1], ['고객', 1], ['브랜드', 1], ['출시', 1]
];

const KNOWLEDGE_HINTS = [
  ['방법', 1], ['원칙', 2], ['전략', 2], ['체크', 1], ['정리', 1], ['지표', 1],
  ['가이드', 2], ['후기', 1], ['노하우', 2], ['순서', 1], ['비교', 1]
];

function scoreOf(text, hints) {
  const hay = text.toLowerCase();
  let score = 0;
  for (const [word, weight] of hints) {
    if (hay.includes(word.toLowerCase())) score += weight;
  }
  return score;
}

export function looksLikeQuote(text) {
  const value = String(text == null ? '' : text).trim();
  if (value.length === 0 || value.length > 320) return false;
  const hasMark = /["“”「」『』]/.test(value);
  const hasDash = /(^|\s)[—–-]\s*\S/.test(value);
  return hasMark || hasDash;
}

/**
 * 유형 자동 분류. `type` 을 직접 주면 그 값을 그대로 씁니다(사용자가 고른 값이 우선).
 * @returns {{type:string, confidence:'high'|'medium'|'low', reasons:string[], scores:object}}
 */
export function classifyInsight({ text = '', url = '', type = null } = {}) {
  const body = String(text == null ? '' : text);
  const link = url || extractUrl(body);
  const host = hostOf(link);

  if (type && TYPE_META[type]) {
    return { type, confidence: 'high', reasons: ['직접 고른 유형입니다.'], scores: {} };
  }

  const toolName = host ? TOOL_HOSTS.get(host) : null;
  const scores = {
    [TYPE.PROMPT]: scoreOf(body, PROMPT_HINTS),
    [TYPE.IDEA]: scoreOf(body, IDEA_HINTS),
    [TYPE.QUOTE]: scoreOf(body, QUOTE_HINTS),
    [TYPE.KNOWLEDGE]: scoreOf(body, KNOWLEDGE_HINTS),
    [TYPE.TOOL]: toolName ? 6 : 0
  };
  const reasons = [];

  /* 짧고 따옴표·출처 표시가 있으면 명언 후보로 점수를 줍니다(길면 지식). */
  const quoteShape = looksLikeQuote(body) && body.trim().length <= 200;
  if (quoteShape) scores[TYPE.QUOTE] += 3;

  if (toolName) {
    reasons.push(`링크 주소(${host})가 툴 목록에 있어 툴로 봤습니다.`);
  } else if (link) {
    scores[TYPE.TOOL] += 1;
  }
  if (scores[TYPE.PROMPT] >= 3) reasons.push('프롬프트 문구(~해줘·규칙·형식)가 보입니다.');
  if (scores[TYPE.IDEA] >= 3) reasons.push('사업·수익 관련 단어가 여러 개 보입니다.');
  if (scoreOf(body, QUOTE_HINTS) >= 2) reasons.push('명언·인용을 가리키는 말이 있습니다.');
  else if (quoteShape) reasons.push('짧고 따옴표·출처 표시가 있는 문장입니다.');

  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [topType, topScore] = ranked[0];
  const secondScore = ranked[1] ? ranked[1][1] : 0;

  let picked = topScore > 0 ? topType : TYPE.KNOWLEDGE;
  /* 명언은 "짧고 인용 표시"가 있을 때만 — 길면 지식으로 둡니다. */
  if (picked === TYPE.QUOTE && !quoteShape) picked = TYPE.KNOWLEDGE;
  if (picked === TYPE.TOOL && !link && scores[TYPE.TOOL] < 2) picked = TYPE.KNOWLEDGE;
  if (picked === TYPE.KNOWLEDGE && !reasons.length) reasons.push('툴 주소·프롬프트·사업 단어가 뚜렷하지 않아 지식으로 뒀습니다.');

  const confidence = topScore === 0 ? 'low' : topScore - secondScore >= 2 ? 'high' : 'medium';
  return { type: picked, confidence, reasons, scores };
}

/* ---------------------------------------------------------------- 태그 ---- */

const TAG_RULES = [
  ['블로그', ['블로그', '네이버', '키워드', '원고', '글쓰기', 'seo', '상위노출', '포스팅']],
  ['포니크', ['포니크', 'poniq', '속눈썹', '뷰티']],
  ['AI', ['ai', '인공지능', 'chatgpt', 'claude', 'gemini', '제미나이', '클로드', '프롬프트', 'llm']],
  ['마인드', ['명언', '마인드', '습관', '인생', '마음', '다짐']],
  ['인스타', ['인스타', '릴스', '캐러셀', '팔로워', '스토리']],
  ['디자인', ['디자인', '포토샵', '이미지', '썸네일', '상세페이지', '그래픽']],
  ['영상', ['영상', '편집', '캡컷', 'capcut', 'sora', '숏폼', '릴스']],
  ['마케팅', ['마케팅', '퍼널', '전환', '브랜딩', '광고', '캠페인']],
  ['자동화', ['자동화', '워크플로', '스크립트', '시트', '스프레드시트', 'api']],
  ['수익', ['수익', '매출', '정산', '단가', '판매', '결제']]
];

/** 글에서 태그를 뽑습니다 — 사전 매칭 + `#해시태그`, 최대 4개. */
export function extractTags(text, extra = []) {
  const body = String(text == null ? '' : text).toLowerCase();
  const tags = [];
  for (const [tag, words] of TAG_RULES) {
    if (words.some(word => body.includes(word))) tags.push(tag);
  }
  const hashTags = [...String(text == null ? '' : text).matchAll(/#([0-9A-Za-z가-힣_]{2,20})/g)].map(match => match[1]);
  for (const tag of [...extra, ...hashTags]) {
    const value = String(tag || '').trim();
    if (value && !tags.includes(value)) tags.push(value);
  }
  return tags.slice(0, 4);
}

/* ---------------------------------------------------------------- 제목 ---- */

const BULLET_PREFIX = /^\s*(?:[-*•·>]|\(?\d{1,2}[.)]|[①-⑳])\s*/;
const NUMBERLIKE = /^[\d\W_]+$/;

/** 주소의 경로에서 사람이 읽을 수 있는 제목 조각을 꺼냅니다(없으면 ''). */
export function titleFromUrl(value) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw) return '';
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch (error) {
    return '';
  }
  const segments = url.pathname.split('/').map(part => {
    try { return decodeURIComponent(part); } catch (error) { return part; }
  }).filter(Boolean);
  const words = [];
  for (let index = segments.length - 1; index >= 0 && words.length < 6; index -= 1) {
    const segment = segments[index].replace(/\.(html?|php|aspx?)$/i, '');
    if (!segment || NUMBERLIKE.test(segment)) continue;
    if (/^(index|main|home|view|detail|course|courses|class|classes|lecture|product|products|post|posts|p|watch|video)$/i.test(segment)) continue;
    words.unshift(segment.replace(/[-_+]+/g, ' ').replace(/\s+/g, ' ').trim());
    if (segment.length >= 8) break;
  }
  const joined = words.join(' ').replace(/\s+/g, ' ').trim();
  if (joined.length < 3) return '';
  return joined;
}

/** 주소만 있을 때 쓸 이름 — 툴 사전 → 플랫폼 브랜드 → 호스트. */
function brandOf(host) {
  if (!host) return '';
  const first = host.split('.').filter(part => part && part !== 'www' && part !== 'co' && part !== 'or' && part !== 'ne')[0] || '';
  if (!first) return host;
  return first.charAt(0).toUpperCase() + first.slice(1);
}

/**
 * 제목과 그 출처. 'host' 면 사이트 이름만 있어 제목을 확인하지 못한 것입니다(직접 적기 권장).
 * @returns {{title:string, source:string}}
 */
export function deriveTitleInfo({ text = '', type = TYPE.KNOWLEDGE, url = '' } = {}) {
  const body = String(text == null ? '' : text);
  const firstLine = body.split('\n').map(line => line.trim()).filter(Boolean)[0] || '';
  const link = url || extractUrl(body);
  let title = firstLine.replace(BULLET_PREFIX, '').replace(/\s+/g, ' ').trim();
  if (link) title = title.split(link).join(' ').replace(/\s+/g, ' ').trim();
  if (title) {
    return { title: title.length > 80 ? `${title.slice(0, 79)}…` : title, source: TITLE_SOURCE.TEXT };
  }
  if (!link) return { title: '제목 없음', source: TITLE_SOURCE.HOST };
  const host = hostOf(link);
  const known = TOOL_HOSTS.get(host);
  if (known) return { title: known, source: TITLE_SOURCE.URL };
  /* 소스 코드 저장소는 `owner/repo` 그대로가 이름입니다. */
  if (host === 'github.com' || host === 'gist.github.com') {
    const match = link.match(/github\.com\/([^/?#]+)\/([^/?#]+)/i);
    if (match) return { title: `${match[1]}/${match[2].replace(/\.git$/i, '')}`, source: TITLE_SOURCE.URL };
  }
  const fromPath = titleFromUrl(link);
  if (fromPath) {
    const value = fromPath.length > 80 ? `${fromPath.slice(0, 79)}…` : fromPath;
    return { title: value, source: TITLE_SOURCE.URL };
  }
  const brand = brandOf(host);
  return { title: brand || '링크', source: TITLE_SOURCE.HOST };
}

export function deriveTitle(options = {}) {
  return deriveTitleInfo(options).title;
}

function toolNameOf({ text, url }) {
  const link = url || extractUrl(text);
  const host = hostOf(link);
  const known = host ? TOOL_HOSTS.get(host) : '';
  if (known) return known;
  const firstWord = String(text || '').replace(BULLET_PREFIX, '').split(/\s+/).filter(Boolean)[0] || '';
  if (firstWord && !/^https?:\/\//i.test(firstWord)) return firstWord.replace(/[—–-]+$/, '');
  return brandOf(host) || '이름 미확인';
}

function freeStatusOf(text, explicit) {
  if (explicit === 'free' || explicit === 'paid') return explicit;
  const body = String(text == null ? '' : text);
  if (/무료|free\b|오픈소스|프리플랜|프리 플랜/i.test(body)) return 'free';
  if (/유료|구독|결제|paid\b/i.test(body)) return 'paid';
  return 'unknown';
}

/* -------------------------------------------------------------- 중복 ---- */

export function titleKey(value) {
  return String(value == null ? '' : value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

/**
 * 같은 URL(정규화) 또는 같은 제목이면 중복으로 알립니다. 저장을 막지는 않습니다.
 * @returns {{item:object, on:'url'|'title'} | null}
 */
export function findDuplicate(items, candidate) {
  const list = Array.isArray(items) ? items : [];
  const url = normalizeUrl(candidate && candidate.url);
  const title = titleKey(candidate && candidate.title);
  if (url) {
    const byUrl = list.find(item => normalizeUrl(item && item.url) === url);
    if (byUrl) return { item: byUrl, on: 'url' };
  }
  if (title && title.length >= 4) {
    const byTitle = list.find(item => item && !item.seed && titleKey(item.title) === title && item.type === candidate.type);
    if (byTitle) return { item: byTitle, on: 'title' };
  }
  return null;
}

/* -------------------------------------------------------------- 사진 ---- */

/**
 * 사진 한 장을 저장 항목 모양으로 다듬습니다.
 *
 * 무엇을 들고 있는가
 *  - 로컬/데모: `dataUrl`(브라우저 안에서만) — localStorage 에만 들어가고 RTDB 에는 절대 가지 않습니다.
 *  - 로그인: `driveFileId`·`driveUrl`·`thumbUrl` — Google 드라이브 파일 참조(가벼운 값)만.
 *
 * 빈 값(주소도 파일 id 도 없는 것)은 버립니다. 개수 제한은 `normalizeImages` 가 합니다.
 */
function toImageEntry(value, index) {
  if (!value || typeof value !== 'object') return null;
  const dataUrl = typeof value.dataUrl === 'string' && /^data:image\//i.test(value.dataUrl) ? value.dataUrl : '';
  const driveFileId = value.driveFileId ? String(value.driveFileId) : '';
  const driveUrl = typeof value.driveUrl === 'string' && /^https:\/\//i.test(value.driveUrl) ? value.driveUrl : '';
  const thumbUrl = typeof value.thumbUrl === 'string' && /^https:\/\//i.test(value.thumbUrl) ? value.thumbUrl : '';
  if (!dataUrl && !driveFileId && !thumbUrl) return null;
  const width = Number(value.width);
  const height = Number(value.height);
  const size = Number(value.size);
  return {
    key: String(value.key || `img_${index + 1}`).slice(0, 40),
    name: String(value.name || `사진 ${index + 1}`).slice(0, 120),
    mime: String(value.mime || 'image/jpeg').slice(0, 60),
    width: Number.isFinite(width) && width > 0 ? Math.round(width) : null,
    height: Number.isFinite(height) && height > 0 ? Math.round(height) : null,
    size: Number.isFinite(size) && size > 0 ? Math.round(size) : null,
    driveFileId,
    driveUrl,
    thumbUrl,
    ...(dataUrl ? { dataUrl } : {}),
    ...(value.localOnly || (dataUrl && !driveFileId) ? { localOnly: true } : {})
  };
}

export function normalizeImages(input = [], { limit = MAX_IMAGES } = {}) {
  const list = Array.isArray(input) ? input : [];
  const out = [];
  for (const value of list) {
    if (out.length >= limit) break;
    const entry = toImageEntry(value, out.length);
    if (entry) out.push(entry);
  }
  return out;
}

/** 항목이 들고 있는 사진 목록(옛 단일 `image` 도 읽습니다). */
export function imagesOf(item) {
  if (!item || typeof item !== 'object') return [];
  if (Array.isArray(item.images) && item.images.length) return item.images;
  if (item.image && (item.image.dataUrl || item.image.driveFileId || item.image.thumbUrl)) return [item.image];
  return [];
}

/** 이 값에 이미지 바이트(data URL)가 들어 있는가. */
export function hasImageBytes(item) {
  if (!item || typeof item !== 'object') return false;
  if (item.image && typeof item.image.dataUrl === 'string' && /^data:image\//i.test(item.image.dataUrl)) return true;
  return imagesOf(item).some(entry => typeof entry.dataUrl === 'string' && /^data:image\//i.test(entry.dataUrl));
}

/**
 * RTDB 로 보내기 전에 이미지 **바이트**를 떼어 냅니다(원칙: Firebase 에 사진 바이트를 두지 않음).
 * 드라이브 참조(id·주소·썸네일)는 그대로 남고, 바이트만 있던 사진은 `localOnly` 로 표시됩니다.
 */
export function stripImageBytes(item) {
  if (!item || typeof item !== 'object') return item;
  const clone = { ...item };
  if (clone.image && typeof clone.image === 'object') {
    const { dataUrl, ...rest } = clone.image;
    clone.image = dataUrl ? { ...rest, localOnly: true } : rest;
  }
  if (Array.isArray(clone.images)) {
    clone.images = clone.images.map(entry => {
      if (!entry || typeof entry !== 'object') return entry;
      const { dataUrl, ...rest } = entry;
      return dataUrl ? { ...rest, localOnly: true } : rest;
    });
  }
  return clone;
}

/* ---------------------------------------------------------------- 항목 ---- */

function makeId(now, random) {
  const tail = Math.random().toString(36).slice(2, 8);
  return `ins_${now.toString(36)}_${tail}`;
}

/**
 * 입력값 → 저장 항목. 빈 값은 만들지 않습니다(호출 쪽에서 검증).
 *
 * 2026-12-07 추가
 *  - `destination` — 어디로 보낼지('archive'|'learning'). 안 주면 강의만 러닝센터로 보냅니다.
 *  - `title`·`summary` — 확인한 값이 있을 때만 넣습니다(없는 값을 만들지 않음).
 *  - `analysis` — 링크 분석 근거(어디서 제목을 얻었는지)를 카드에 그대로 보여 줍니다.
 */
export function makeInsight({ text, url = '', type = null, note = '', image = null, images = [], tags = [], source = 'manual', free = null, destination = null, title = '', summary = '', titleSource = null, analysis = null, classification = null } = {}, { now = Date.now(), id = null } = {}) {
  const body = String(text == null ? '' : text).trim().slice(0, 20000);
  const link = String(url || '').trim() || extractUrl(body);
  const verdict = classifyInsight({ text: body, url: link, type });
  const given = classification && TYPE_META[classification.type]
    ? {
      type: classification.type,
      confidence: classification.confidence || 'high',
      reasons: Array.isArray(classification.reasons) ? classification.reasons.slice(0, 6) : []
    }
    : null;
  const finalType = given ? given.type : verdict.type;
  const at = new Date(now).toISOString();
  const photos = normalizeImages(Array.isArray(images) && images.length ? images : (image ? [image] : []));
  const info = deriveTitleInfo({ text: body, type: finalType, url: link });
  const editedTitle = String(title || '').trim().slice(0, 160);
  const finalTitle = editedTitle || info.title;
  const finalTitleSource = editedTitle
    ? (titleSource || TITLE_SOURCE.MANUAL)
    : (titleSource || info.source);
  const finalSummary = String(summary || '').trim().slice(0, 4000);
  const finalDestination = DESTINATION_META[destination]
    ? destination
    : finalType === TYPE.COURSE ? DESTINATION.LEARNING : DESTINATION.ARCHIVE;
  return {
    schemaVersion: SCHEMA_VERSION,
    id: id || makeId(now),
    type: finalType,
    title: finalTitle,
    titleSource: finalTitleSource,
    needsTitle: finalTitleSource === TITLE_SOURCE.HOST,
    body,
    summary: finalSummary,
    url: link || '',
    host: link ? hostOf(link) : '',
    toolName: finalType === TYPE.TOOL ? toolNameOf({ text: body, url: link }) : '',
    free: finalType === TYPE.TOOL ? freeStatusOf(body, free) : null,
    tags: extractTags(`${body} ${link}`.trim(), tags),
    note: String(note || '').trim().slice(0, 400),
    destination: finalDestination,
    images: photos,
    applied: false,
    seed: false,
    source,
    classification: given || { type: verdict.type, confidence: verdict.confidence, reasons: verdict.reasons },
    analysis: analysis && typeof analysis === 'object' ? analysis : null,
    createdAt: at,
    updatedAt: at
  };
}

/**
 * 이미 저장한 항목 수정 — 제목·요약·본문·링크·유형·태그·보낼 곳.
 * id·만든 시각·사진·적용 표시·예시 여부는 그대로 둡니다(수정은 고친 값만 바뀌고 이력이 남습니다).
 */
export function applyEdits(item, edits = {}, { now = Date.now() } = {}) {
  if (!item || typeof item !== 'object') return item;
  const next = { ...item };
  const body = edits.body !== undefined ? String(edits.body).trim().slice(0, 20000) : String(item.body || '');
  const link = edits.url !== undefined ? String(edits.url || '').trim().slice(0, 2000) : String(item.url || '');
  const chosen = edits.type && TYPE_META[edits.type] ? edits.type : null;

  next.body = body;
  next.url = link;
  next.host = link ? hostOf(link) : '';
  next.type = chosen || (TYPE_META[item.type] ? item.type : TYPE.KNOWLEDGE);

  if (edits.title !== undefined) {
    const value = String(edits.title || '').trim().slice(0, 160);
    if (value) {
      next.title = value;
      next.titleSource = TITLE_SOURCE.MANUAL;
      next.needsTitle = false;
    } else {
      /* 제목을 비우면 내용·주소에서 다시 만듭니다. */
      const info = deriveTitleInfo({ text: body, type: next.type, url: link });
      next.title = info.title;
      next.titleSource = info.source;
      next.needsTitle = info.source === TITLE_SOURCE.HOST;
    }
  } else if (edits.body !== undefined || edits.url !== undefined) {
    /* 본문·링크를 바꿨는데 제목을 직접 고친 적이 없다면 새 내용에서 다시 만듭니다. */
    if (next.titleSource !== TITLE_SOURCE.MANUAL) {
      const info = deriveTitleInfo({ text: body, type: next.type, url: link });
      next.title = info.title;
      next.titleSource = info.source;
      next.needsTitle = info.source === TITLE_SOURCE.HOST;
    }
  }

  if (edits.summary !== undefined) next.summary = String(edits.summary || '').trim().slice(0, 4000);
  if (Array.isArray(edits.tags)) {
    next.tags = [...new Set(edits.tags.map(tag => String(tag || '').replace(/^#/, '').trim()).filter(Boolean))].slice(0, 8);
  }
  if (edits.note !== undefined) next.note = String(edits.note || '').trim().slice(0, 400);
  if (edits.body !== undefined || edits.url !== undefined || chosen) {
    const verdict = classifyInsight({ text: body, url: link, type: chosen });
    next.classification = { type: verdict.type, confidence: verdict.confidence, reasons: verdict.reasons };
    next.type = verdict.type;
  }
  next.toolName = next.type === TYPE.TOOL ? toolNameOf({ text: body, url: link }) : '';
  next.free = next.type === TYPE.TOOL ? freeStatusOf(body, item.free) : null;
  next.destination = DESTINATION_META[edits.destination]
    ? edits.destination
    : next.type === TYPE.COURSE ? DESTINATION.LEARNING : DESTINATION.ARCHIVE;
  next.updatedAt = new Date(now).toISOString();
  return next;
}

/* ---------------------------------------------------------------- 시각 ---- */

const DATE_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });

export function dayKey(value) {
  const ms = typeof value === 'number' ? value : Date.parse(value);
  if (!Number.isFinite(ms)) return '';
  return DATE_FMT.format(new Date(ms));
}

export function formatWhen(value, now = Date.now()) {
  const ms = typeof value === 'number' ? value : Date.parse(value);
  if (!Number.isFinite(ms)) return '';
  const today = dayKey(now);
  const day = dayKey(ms);
  const time = new Date(ms + 9 * 3600000).toISOString().slice(11, 16);
  if (day === today) return `오늘 ${time}`;
  const yesterday = dayKey(now - 86400000);
  if (day === yesterday) return `어제 ${time}`;
  return `${day.slice(5)} ${time}`;
}

/* -------------------------------------------------------------- 지표 ---- */

export function buildMetrics(items, now = Date.now()) {
  const list = Array.isArray(items) ? items : [];
  const today = dayKey(now);
  const weekAgo = now - 7 * 86400000;
  let todayCount = 0;
  let weekCount = 0;
  let applied = 0;
  let seeds = 0;
  let learning = 0;
  for (const item of list) {
    if (item.seed) seeds += 1;
    if (item.destination === DESTINATION.LEARNING) learning += 1;
    const at = Date.parse(item.createdAt);
    if (Number.isFinite(at) && at >= weekAgo) {
      weekCount += 1;
      if (dayKey(at) === today) todayCount += 1;
    }
    if (item.applied === true) applied += 1;
  }
  const mine = list.length - seeds;
  return {
    total: list.length,
    mine,
    seeds,
    week: weekCount,
    today: todayCount,
    applied,
    learning
  };
}

/* -------------------------------------------------------------- 카드 ---- */

function summaryOf(body, limit = 160) {
  const flat = String(body || '').replace(/\s+/g, ' ').trim();
  if (flat.length <= limit) return flat;
  return `${flat.slice(0, limit - 1)}…`;
}

/**
 * 유형별 카드. 화면은 이 값만 그립니다.
 */
export function buildCard(item, now = Date.now()) {
  const type = TYPE_META[item.type] ? item.type : TYPE.KNOWLEDGE;
  const meta = TYPE_META[type];
  const photos = imagesOf(item).map((entry, index) => ({
    key: entry.key || `img_${index + 1}`,
    name: entry.name || `사진 ${index + 1}`,
    mime: entry.mime || 'image/jpeg',
    src: entry.dataUrl || entry.thumbUrl || '',
    thumbUrl: entry.thumbUrl || '',
    driveFileId: entry.driveFileId || '',
    driveUrl: entry.driveUrl || '',
    localOnly: Boolean(entry.localOnly || (entry.dataUrl && !entry.driveFileId)),
    hasBytes: Boolean(entry.dataUrl)
  }));
  const card = {
    id: item.id,
    type,
    typeLabel: meta.label,
    tone: meta.tone,
    icon: meta.icon,
    title: item.title || deriveTitle(item),
    needsTitle: item.needsTitle === true || item.titleSource === TITLE_SOURCE.HOST,
    titleSource: item.titleSource || '',
    summary: item.summary || '',
    url: item.url || '',
    host: item.host || (item.url ? hostOf(item.url) : ''),
    destination: DESTINATION_META[item.destination]
      ? item.destination
      : (type === TYPE.COURSE ? DESTINATION.LEARNING : DESTINATION.ARCHIVE),
    learning: item.learning && typeof item.learning === 'object'
      ? { id: item.learning.id || '', status: item.learning.status || '', at: item.learning.at || '' }
      : null,
    tags: Array.isArray(item.tags) ? item.tags : [],
    applied: item.applied === true,
    seed: item.seed === true,
    source: item.source || '',
    when: formatWhen(item.createdAt, now),
    addedToday: dayKey(item.createdAt) === dayKey(now),
    images: photos,
    image: photos[0] ? photos[0].src || null : null,
    body: item.body || '',
    note: item.note || '',
    quote: null,
    course: null,
    tool: null,
    knowledge: null,
    prompt: null,
    idea: null
  };
  card.destinationLabel = DESTINATION_META[card.destination].label;
  if (type === TYPE.QUOTE) {
    card.quote = {
      original: item.body || '',
      note: item.note || '',
      hasNote: Boolean(item.note)
    };
  } else if (type === TYPE.COURSE) {
    card.course = {
      summary: summaryOf(item.summary || item.body, 200),
      hasSummary: Boolean(item.summary || (item.body && item.body.trim() && item.body.trim() !== item.url)),
      copyText: item.body || '',
      url: item.url || '',
      note: item.note || ''
    };
  } else if (type === TYPE.TOOL) {
    const free = FREE_META[item.free] ? item.free : freeStatusOf(item.body, item.free);
    card.tool = {
      name: item.toolName || toolNameOf(item),
      url: item.url || '',
      use: summaryOf(item.body, 140),
      free,
      freeLabel: FREE_META[free].label
    };
  } else if (type === TYPE.PROMPT) {
    card.prompt = {
      summary: summaryOf(item.body, 180),
      copyText: item.body || '',
      note: item.note || ''
    };
  } else if (type === TYPE.IDEA) {
    card.idea = { summary: summaryOf(item.body, 180), note: item.note || '' };
  } else {
    card.knowledge = { summary: summaryOf(item.body, 180), copyText: item.body || '', note: item.note || '' };
  }
  return card;
}

/* -------------------------------------------------------------- 화면 ---- */

export function matchesQuery(item, query) {
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return true;
  const hay = [item.title, item.body, item.note, item.url, ...(item.tags || [])].join(' ').toLowerCase();
  return hay.includes(needle);
}

/**
 * 화면 하나를 그리는 데 필요한 전부.
 *
 * @param {object} options
 * @param {object[]} options.items          내가 저장한 항목
 * @param {object[]} [options.seeds]        예시(시드) — 지운 것은 `dismissed` 로 걸러집니다
 * @param {string[]} [options.dismissed]    지운 시드 id
 * @param {string} [options.filter]         'all' 또는 TYPE
 * @param {string} [options.query]
 * @param {number} [options.now]
 * @param {object} [options.storage]        { mode:'live'|'local', label, note, writable }
 * @param {string|null} [options.error]
 */
export function buildBoardView({
  items = [],
  seeds = [],
  dismissed = [],
  filter = 'all',
  query = '',
  now = Date.now(),
  storage = { mode: 'local', label: '이 브라우저', note: '', writable: true },
  error = null
} = {}) {
  const hidden = new Set(Array.isArray(dismissed) ? dismissed : []);
  const merged = [
    ...(Array.isArray(items) ? items : []),
    ...(Array.isArray(seeds) ? seeds : []).filter(seed => !hidden.has(seed.id))
  ]
    .slice()
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const metrics = buildMetrics(merged, now);
  const active = TYPE_ORDER.includes(filter) ? filter : 'all';
  const searched = merged.filter(item => matchesQuery(item, query));
  const visible = active === 'all' ? searched : searched.filter(item => item.type === active);

  const filters = [
    { id: 'all', label: '전체', tone: 'navy', count: searched.length, active: active === 'all' },
    ...TYPE_ORDER.map(type => ({
      id: type,
      label: TYPE_META[type].label,
      tone: TYPE_META[type].tone,
      count: searched.filter(item => item.type === type).length,
      active: active === type
    }))
  ];

  const empty = visible.length
    ? null
    : {
      title: merged.length === 0 ? '아직 담은 인사이트가 없습니다' : '이 조건에 맞는 인사이트가 없습니다',
      body: merged.length === 0
        ? '명언·툴 링크·실무 팁·프롬프트·사업 아이디어를 아무거나 붙여넣어 보세요. 유형과 태그는 알아서 나눕니다.'
        : '필터를 「전체」로 바꾸거나 검색어를 지워 보세요.'
    };

  return {
    filter: active,
    query: String(query || ''),
    metrics,
    filters,
    cards: visible.map(item => buildCard(item, now)),
    empty,
    storage,
    error,
    totalBeforeFilter: merged.length
  };
}

export const METRIC_META = Object.freeze([
  { id: 'total', label: '전체 인사이트', icon: 'stack' },
  { id: 'week', label: '이번 주 추가', icon: 'spark' },
  { id: 'applied', label: '적용 후보', icon: 'flag' }
]);
