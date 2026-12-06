/**
 * 무작위 인사이트 — 링크·캡처 분석과 보낼 곳 정하기 (2026-12-07)
 *
 * 왜 이 파일이 생겼나
 *  - 2026-12-06 첫 판은 붙여넣은 **글**만 보고 유형을 나눴습니다. 그래서 링크만 던지면
 *    제목이 `inflearn.com`, 툴 이름이 `https://www.inflearn.com/course/...` 처럼 나왔습니다.
 *  - 이 파일은 **주소의 사이트·경로**를 먼저 보고, 확인할 수 있으면 공개 oEmbed/GitHub/npm
 *    메타데이터에서 제목·설명을 가져옵니다. 가져오지 못하면 **만들지 않고** 비워 둡니다.
 *  - 강의·교육은 러닝센터(`/learningHub/items`), 그 밖의 툴·지식·프롬프트·아이디어는
 *    자료 아카이브(이 보드)로 보냅니다.
 *
 * 원칙
 *  - AI 호출·유료 API 없음. 키가 필요한 서비스는 쓰지 않습니다.
 *  - 네트워크는 **공개·무료·CORS 허용** 엔드포인트만: YouTube/Vimeo oEmbed, GitHub REST,
 *    npm registry. 실패하면 조용히 주소 규칙만으로 분류합니다(예외를 던지지 않음).
 *  - 브라우저 CORS 로 본문을 읽을 수 없는 사이트는 **주소 패턴으로만** 분류하고 제목을 지어내지 않습니다.
 *    (서버 워커로 넓히려면 `/syncRequests` 에 `insight-meta` 섹션을 처리하는 작업이 먼저 필요합니다 —
 *     지금은 기존 워커가 모르는 요청을 대기열에 남기지 않도록 쓰지 않습니다. docs/insights.md 참고)
 */

import {
  DESTINATION,
  DESTINATION_META,
  TITLE_SOURCE,
  TOOL_HOSTS,
  TYPE,
  classifyInsight,
  deriveTitleInfo,
  extractTags,
  extractUrl,
  hostOf,
  normalizeUrl
} from './insights.mjs';

/* ------------------------------------------------------------ 사이트 사전 ---- */

/** 강의·교육 사이트 — 여기면 무조건 러닝센터. `category` 는 러닝센터 분야 기본값. */
export const COURSE_HOSTS = new Map(Object.entries({
  'inflearn.com': { name: '인프런', category: '도구' },
  'class101.net': { name: '클래스101', category: '도구' },
  'fastcampus.co.kr': { name: '패스트캠퍼스', category: '도구' },
  'udemy.com': { name: 'Udemy', category: '도구' },
  'coursera.org': { name: 'Coursera', category: '도구' },
  'edx.org': { name: 'edX', category: '도구' },
  'kmooc.kr': { name: 'K-MOOC', category: '국가·국비' },
  'kocw.or.kr': { name: 'KOCW', category: '국가·국비' },
  'nomadcoders.co': { name: '노마드코더', category: '도구' },
  'codeit.kr': { name: '코드잇', category: '도구' },
  'programmers.co.kr': { name: '프로그래머스', category: '도구' },
  'goorm.io': { name: '구름', category: '자동화' },
  'elice.io': { name: '엘리스', category: '자동화' },
  'boostcourse.org': { name: '부스트코스', category: '국가·국비' },
  'ebsai.co.kr': { name: 'EBS AI이솦', category: '국가·국비' },
  'step.go.kr': { name: 'STEP', category: '국가·국비' },
  'hrd.go.kr': { name: '고용24', category: '국가·국비' },
  'nia.or.kr': { name: '나라배움터', category: '국가·국비' },
  'udacity.com': { name: 'Udacity', category: '도구' },
  'datacamp.com': { name: 'DataCamp', category: '자동화' },
  'skillshare.com': { name: 'Skillshare', category: '도구' },
  'coloso.co.kr': { name: '콜로소', category: '도구' },
  'taling.me': { name: '탈잉', category: '도구' },
  'academy.hubspot.com': { name: 'HubSpot Academy', category: '도구' }
}));

/** 블로그·공식 문서 — 강의 경로(`/learn/` 등)가 있어도 강의로 보지 않습니다. */
export const BLOG_HOSTS = new Set([
  'blog.naver.com', 'm.blog.naver.com', 'tistory.com', 'brunch.co.kr', 'medium.com',
  'velog.io', 'substack.com', 'news.naver.com', 'n.news.naver.com', 'blog.daum.net',
  'docs.python.org', 'developer.mozilla.org', 'developers.google.com', 'docs.github.com',
  'docs.docker.com', 'kubernetes.io', 'aws.amazon.com', 'cloud.google.com', 'learn.microsoft.com'
]);

/** 프롬프트 모음 사이트. */
export const PROMPT_HOSTS = new Set([
  'promptbase.com', 'prompthero.com', 'flowgpt.com', 'prompts.chat', 'snackprompt.com'
]);

/** 툴 사전(기존 목록 + 2026-12-07 추가). 링크 하나만 던져도 툴로 알아보게 합니다. */
const EXTRA_TOOL_HOSTS = {
  'github.com': 'GitHub',
  'gist.github.com': 'GitHub Gist',
  'producthunt.com': 'Product Hunt',
  'npmjs.com': 'npm',
  'pypi.org': 'PyPI',
  'huggingface.co': 'Hugging Face',
  'openai.com': 'OpenAI',
  'anthropic.com': 'Anthropic',
  'perplexity.ai': 'Perplexity',
  'cursor.com': 'Cursor',
  'replit.com': 'Replit',
  'vercel.com': 'Vercel',
  'netlify.com': 'Netlify',
  'supabase.com': 'Supabase',
  'airtable.com': 'Airtable',
  'figma.com': 'Figma',
  'canva.com': 'Canva',
  'miro.com': 'Miro',
  'whimsical.com': 'Whimsical',
  'zapier.com': 'Zapier',
  'make.com': 'Make',
  'n8n.io': 'n8n',
  'elevenlabs.io': 'ElevenLabs',
  'suno.com': 'Suno',
  'runwayml.com': 'Runway',
  'klingai.com': 'Kling AI',
  'heygen.com': 'HeyGen',
  'gamma.app': 'Gamma',
  'tldv.io': 'tl;dv',
  'otter.ai': 'Otter.ai',
  'fireflies.ai': 'Fireflies.ai',
  'deepseek.com': 'DeepSeek',
  'mistral.ai': 'Mistral',
  'grok.com': 'Grok',
  'lmarena.ai': 'LMArena',
  'poe.com': 'Poe',
  'remove.bg': 'remove.bg',
  'capcut.com': 'CapCut',
  'linear.app': 'Linear',
  'todoist.com': 'Todoist',
  'obsidian.md': 'Obsidian',
  'notion.site': 'Notion'
};

export const TOOL_HOSTS_ALL = new Map([...TOOL_HOSTS, ...Object.entries(EXTRA_TOOL_HOSTS)]);

const YOUTUBE_HOST = host => host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com');
const VIMEO_HOST = host => host === 'vimeo.com' || host.endsWith('.vimeo.com');
const GITHUB_HOST = host => host === 'github.com';
const NPM_HOST = host => host === 'npmjs.com' || host === 'www.npmjs.com';

/** 강의다운 경로 — 사이트 사전에 없어도 주소만으로 강의를 알아봅니다. */
const COURSE_PATH = /\/(course|courses|lecture|lectures|class|classes|training|bootcamp|curriculum|academy|lesson|lessons|tutorial|tutorials)(\/|$)/i;

const COURSE_STRONG = ['강의', '강좌', '수업', '커리큘럼', '부트캠프', '국비', '내일배움', 'mooc', '온라인 강의', '특강', '아카데미', '튜토리얼', '입문', '초보', '기초부터', '수강'];
const COURSE_WEAK = ['사용법', '활용법', '총정리', '마스터', '배우기', '실습', '따라하기', '강연', '노하우', '정리'];

function hits(text, words) {
  const hay = String(text || '').toLowerCase();
  return words.filter(word => hay.includes(String(word).toLowerCase())).length;
}

export function courseScore(text) {
  return hits(text, COURSE_STRONG) * 2 + hits(text, COURSE_WEAK);
}

function pathOf(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).pathname.toLowerCase();
  } catch (error) {
    return '';
  }
}

/** 러닝센터 분야 — 확인된 단서만. 없으면 기본값. */
export function learningCategoryOf({ host = '', text = '', tags = [] } = {}) {
  const platform = COURSE_HOSTS.get(host);
  const hay = `${text} ${(tags || []).join(' ')}`.toLowerCase();
  if (platform && platform.category === '국가·국비') return '국가·국비';
  if (/국비|내일배움|고용24|step\.go\.kr|kmooc|kocw|나라배움터|정부 지원|무료 국비/.test(hay)) return '국가·국비';
  if (/숏폼|릴스|쇼츠|shorts/.test(hay)) return '숏폼';
  if (/블로그|seo|키워드|원고|포스팅/.test(hay)) return '블로그';
  if (/자동화|워크플로|n8n|스크립트|api|메크로|매크로/.test(hay)) return '자동화';
  if (platform) return platform.category;
  return '도구';
}

/** 어떤 AI 인지 — 글·주소에서 확인되는 것만. */
export function aiToolOf({ host = '', text = '' } = {}) {
  const hay = String(text || '').toLowerCase();
  if (/클로드|claude/.test(hay)) return 'Claude';
  if (/챗gpt|chatgpt|gpt|오픈ai|openai/.test(hay)) return 'ChatGPT';
  if (/제미나이|gemini|구글 바드/.test(hay)) return 'Gemini';
  if (/국비|공공|정부|나라배움|고용24|kmooc/.test(hay)) return '공공·국비';
  if (/코딩|프로그래밍|개발|코드|자동화|api/.test(hay)) return '코딩·자동화';
  if (YOUTUBE_HOST(host)) return '지식채널';
  return '';
}

/** 수강 조건 — 글에 적힌 것만. 모르면 빈칸(지어내지 않음). */
export function costOf(text) {
  const hay = String(text || '');
  if (/국비|내일배움|자부담/.test(hay)) return '국비';
  if (/무료|0원|free\b/i.test(hay)) return '무료';
  return '';
}

/* ------------------------------------------------------------- 분류(동기) ---- */

/**
 * 주소·글만으로 유형과 보낼 곳을 정합니다. 네트워크를 쓰지 않습니다.
 * @returns {{type:string,destination:string,confidence:string,reasons:string[],platform:string,host:string,url:string}}
 */
export function classifyByUrl({ url = '', text = '', title = '' } = {}) {
  const body = [text, title].filter(Boolean).join('\n').trim();
  const link = String(url || '').trim() || extractUrl(body);
  const host = link ? hostOf(link) : '';
  const platform = COURSE_HOSTS.get(host) || null;
  const path = pathOf(link);
  const reasons = [];
  const course = courseScore(body);

  if (platform) {
    reasons.push(`강의 사이트(${platform.name}) 링크입니다.`);
    return { type: TYPE.COURSE, destination: DESTINATION.LEARNING, confidence: 'high', reasons, platform: platform.name, host, url: link };
  }
  if (YOUTUBE_HOST(host)) {
    if (course >= 2) {
      reasons.push('영상 제목·글에 강의·튜토리얼 표시가 있어 강의로 봤습니다.');
      return { type: TYPE.COURSE, destination: DESTINATION.LEARNING, confidence: 'medium', reasons, platform: 'YouTube', host, url: link };
    }
    reasons.push('유튜브 링크는 지식·자료로 아카이브에 정리합니다(강의면 유형을 「강의」로 바꾸세요).');
    return { type: TYPE.KNOWLEDGE, destination: DESTINATION.ARCHIVE, confidence: 'medium', reasons, platform: 'YouTube', host, url: link };
  }
  if (PROMPT_HOSTS.has(host)) {
    reasons.push(`프롬프트 모음 사이트(${host}) 링크입니다.`);
    return { type: TYPE.PROMPT, destination: DESTINATION.ARCHIVE, confidence: 'high', reasons, platform: '', host, url: link };
  }
  if (TOOL_HOSTS_ALL.has(host)) {
    reasons.push(`툴 목록에 있는 주소(${host})입니다.`);
    return { type: TYPE.TOOL, destination: DESTINATION.ARCHIVE, confidence: 'high', reasons, platform: '', host, url: link };
  }
  if (link && COURSE_PATH.test(path) && !BLOG_HOSTS.has(host)) {
    reasons.push(`주소 경로(${path})가 강의·교육 과정 모양입니다.`);
    return { type: TYPE.COURSE, destination: DESTINATION.LEARNING, confidence: 'medium', reasons, platform: '', host, url: link };
  }
  if (link && course >= 2 && !BLOG_HOSTS.has(host)) {
    reasons.push('글에 강의·커리큘럼·수강 같은 표시가 있습니다.');
    return { type: TYPE.COURSE, destination: DESTINATION.LEARNING, confidence: 'medium', reasons, platform: '', host, url: link };
  }
  /* 링크 없이 글만 있어도 강의 표시가 뚜렷하면 강의로 (예: 캡처에서 읽은 글자). */
  if (!link && course >= 4) {
    reasons.push('글에 강의·커리큘럼 표시가 여러 개 있습니다.');
    return { type: TYPE.COURSE, destination: DESTINATION.LEARNING, confidence: 'medium', reasons, platform: '', host, url: '' };
  }
  if (link && BLOG_HOSTS.has(host)) {
    reasons.push(`블로그·문서 사이트(${host}) 링크입니다.`);
    return { type: TYPE.KNOWLEDGE, destination: DESTINATION.ARCHIVE, confidence: 'high', reasons, platform: '', host, url: link };
  }

  const verdict = classifyInsight({ text: body, url: link });
  const type = verdict.type === TYPE.TOOL && !link ? TYPE.KNOWLEDGE : verdict.type;
  const destination = type === TYPE.COURSE ? DESTINATION.LEARNING : DESTINATION.ARCHIVE;
  return {
    type,
    destination,
    confidence: verdict.confidence,
    reasons: verdict.reasons.length ? verdict.reasons : (link ? ['주소만으로는 종류를 확정하지 못했습니다 — 유형을 직접 고르세요.'] : []),
    platform: '',
    host,
    url: link
  };
}

/* ------------------------------------------------------------ 공개 메타 ---- */

const OEMBED = [
  {
    source: 'youtube',
    matches: host => YOUTUBE_HOST(host),
    endpoint: url => `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`
  },
  {
    source: 'vimeo',
    matches: host => VIMEO_HOST(host),
    endpoint: url => `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(url)}`
  }
];

async function fetchJson(fetcher, url, timeoutMs) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const response = await fetcher(url, {
      method: 'GET',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json' },
      ...(controller ? { signal: controller.signal } : {})
    });
    if (!response || !response.ok) return null;
    return await response.json();
  } catch (error) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * 확인된 제목·설명만 가져옵니다(없으면 빈 값). 실패는 조용히 넘어갑니다.
 * @returns {Promise<{title:string,summary:string,source:string,author:string,extra:object}>}
 */
async function fetchMetadata({ url, host, path }, { fetcher, timeoutMs = 4500 } = {}) {
  const empty = { title: '', summary: '', source: '', author: '', extra: {} };
  if (!url || typeof fetcher !== 'function') return empty;

  const provider = OEMBED.find(entry => entry.matches(host));
  if (provider) {
    const data = await fetchJson(fetcher, provider.endpoint(url), timeoutMs);
    if (data && data.title) {
      return {
        title: String(data.title).slice(0, 160),
        summary: data.author_name ? `채널 · ${String(data.author_name).slice(0, 60)}` : '',
        source: provider.source,
        author: data.author_name ? String(data.author_name) : '',
        extra: { thumbnail: data.thumbnail_url || '' }
      };
    }
    return empty;
  }

  if (GITHUB_HOST(host)) {
    const match = path.match(/^\/([^/]+)\/([^/]+)/);
    const reserved = new Set(['orgs', 'features', 'topics', 'collections', 'sponsors', 'settings', 'notifications', 'explore', 'apps', 'marketplace', 'login', 'pricing']);
    if (match && !reserved.has(match[1].toLowerCase())) {
      const repo = match[2].replace(/\.git$/i, '');
      const data = await fetchJson(fetcher, `https://api.github.com/repos/${match[1]}/${repo}`, timeoutMs);
      if (data && data.full_name) {
        const summary = [
          data.description ? String(data.description).slice(0, 240) : '',
          data.language ? String(data.language) : '',
          Array.isArray(data.topics) && data.topics.length ? data.topics.slice(0, 4).join(', ') : ''
        ].filter(Boolean).join(' · ');
        return {
          title: String(data.full_name).slice(0, 160),
          summary,
          source: 'github',
          author: match[1],
          extra: { stars: Number(data.stargazers_count) || 0, language: data.language || '' }
        };
      }
    }
    return empty;
  }

  if (NPM_HOST(host)) {
    const match = path.match(/^\/package\/(?:@[^/]+\/)?[^/]+/);
    if (match) {
      const name = path.replace(/^\/package\//, '').split('/').slice(0, 2).join('/');
      const data = await fetchJson(fetcher, `https://registry.npmjs.org/${name.replace(/^@([^/]+)\//, '@$1%2F')}`, timeoutMs);
      if (data && data.name) {
        return {
          title: String(data.name).slice(0, 160),
          summary: data.description ? String(data.description).slice(0, 240) : '',
          source: 'npm',
          author: '',
          extra: { version: data['dist-tags'] && data['dist-tags'].latest ? data['dist-tags'].latest : '' }
        };
      }
    }
    return empty;
  }

  return empty;
}

/**
 * 링크 하나를 분석합니다.
 *
 * @param {{url?:string,text?:string}} input
 * @param {{fetcher?:Function,timeoutMs?:number}} [options]
 * @returns {Promise<object>} 주소 규칙 결과 + 확인된 제목·요약 + 제목 출처
 */
export async function analyzeLink({ url = '', text = '' } = {}, { fetcher = globalThis.fetch, timeoutMs = 4500 } = {}) {
  const body = String(text || '');
  const link = String(url || '').trim() || extractUrl(body);
  const host = link ? hostOf(link) : '';
  let meta = { title: '', summary: '', source: '', author: '', extra: {} };
  let warning = '';
  if (link) {
    try {
      meta = await fetchMetadata({ url: link, host, path: pathOf(link) }, { fetcher, timeoutMs });
    } catch (error) {
      meta = { title: '', summary: '', source: '', author: '', extra: {} };
      warning = 'META_FAILED';
    }
  }

  const verdict = classifyByUrl({ url: link, text: body, title: meta.title });
  const info = deriveTitleInfo({ text: body, type: verdict.type, url: link });
  const picked = meta.title
    ? meta.title
    : (verdict.platform && info.source === TITLE_SOURCE.URL ? `${verdict.platform} · ${info.title}` : info.title);
  const titleSource = meta.title
    ? TITLE_SOURCE.REMOTE
    : (verdict.platform && info.source === TITLE_SOURCE.URL ? TITLE_SOURCE.URL : info.source);
  return {
    ok: true,
    url: link,
    host,
    platform: verdict.platform,
    type: verdict.type,
    typeLabel: verdict.type,
    destination: verdict.destination,
    destinationLabel: DESTINATION_META[verdict.destination].label,
    confidence: verdict.confidence,
    reasons: [...verdict.reasons, ...(meta.title ? [`${meta.source === 'youtube' ? '유튜브' : meta.source}에서 제목을 확인했습니다.`] : [])],
    title: picked,
    titleSource,
    needsTitle: titleSource === TITLE_SOURCE.HOST,
    summary: meta.summary,
    metaSource: meta.source,
    verified: Boolean(meta.title || meta.summary),
    author: meta.author,
    extra: meta.extra,
    warning,
    tags: extractTags(`${body} ${link} ${meta.title} ${meta.summary}`.trim())
  };
}

/* ------------------------------------------------------------- 분류(캡처) ---- */

const FILENAME_HINTS = [
  [TYPE.COURSE, /(인프런|inflearn|클래스101|class101|패스트캠퍼스|fastcampus|유데미|udemy|coursera|kmooc|kocw|강의|강좌|커리큘럼|수강|부트캠프|국비)/i],
  [TYPE.TOOL, /(툴|tool|깃허브|github|프로덕트헌트|producthunt|노트북lm|notebooklm|챗gpt|chatgpt|클로드|claude|제미나이|gemini|피그마|figma|캔바|canva)/i],
  [TYPE.PROMPT, /(프롬프트|prompt)/i],
  [TYPE.QUOTE, /(명언|글귀|quote)/i],
  [TYPE.IDEA, /(아이디어|idea|사업|기획)/i]
];

/**
 * 캡처(사진) 하나를 분석합니다.
 *  - 읽은 글자(OCR)가 있으면 그 글을 글로 보고 링크와 같은 규칙으로 분류합니다.
 *  - 없으면 파일 이름·메모에서 단서를 찾고, 그것도 없으면 **근거가 없다고 말합니다**(유형은 지식).
 *  - 사진 내용을 상상해서 요약하지 않습니다.
 */
export function analyzeCapture({ filename = '', note = '', ocrText = '', url = '', text = '' } = {}) {
  const read = String(ocrText || '').trim();
  const body = [String(text || '').trim(), read].filter(Boolean).join('\n').trim();
  const signals = `${filename} ${note}`;
  const reasons = [];

  if (body) {
    const verdict = classifyByUrl({ url, text: body });
    const info = deriveTitleInfo({ text: body, type: verdict.type, url });
    reasons.push(read ? '캡처에서 읽은 글자로 분류했습니다.' : '적어 둔 글·메모로 분류했습니다.');
    reasons.push(...verdict.reasons);
    return {
      type: verdict.type,
      destination: verdict.destination,
      confidence: verdict.confidence,
      reasons,
      title: info.title,
      titleSource: info.source,
      needsTitle: info.source === TITLE_SOURCE.HOST,
      summary: '',
      tags: extractTags(`${body} ${filename}`.trim()),
      body
    };
  }

  const hinted = FILENAME_HINTS.find(([, pattern]) => pattern.test(signals));
  const type = hinted ? hinted[0] : TYPE.KNOWLEDGE;
  const destination = type === TYPE.COURSE ? DESTINATION.LEARNING : DESTINATION.ARCHIVE;
  const name = String(filename || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  const title = String(note || '').trim().split('\n')[0].trim() || name;
  if (hinted) reasons.push(`파일 이름·메모에 「${type === TYPE.COURSE ? '강의' : '자료'}」 단서가 있습니다.`);
  else reasons.push('사진만 있어 자동 분류 근거가 없습니다 — 유형을 직접 고르세요.');
  return {
    type,
    destination,
    confidence: hinted ? 'medium' : 'low',
    reasons,
    title: title ? title.slice(0, 80) : '사진 캡처',
    titleSource: title ? TITLE_SOURCE.TEXT : TITLE_SOURCE.HOST,
    needsTitle: !title,
    summary: '',
    tags: extractTags(`${filename} ${note}`.trim()),
    body: String(note || '').trim()
  };
}

/* ------------------------------------------------------- 러닝센터 항목 만들기 ---- */

function defaultHasher(text) {
  const crypto = globalThis.crypto;
  if (!crypto || !crypto.subtle) return null;
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(buffer =>
    [...new Uint8Array(buffer)].slice(0, 8).map(byte => byte.toString(16).padStart(2, '0')).join(''));
}

/**
 * 러닝센터 `id` — index.html 과 같은 규칙: 정규화 주소의 sha256 앞 16자 → `lh_xxxxxxxxxxxxxxxx`.
 * 같은 링크는 언제나 같은 키라 두 번 등록되지 않습니다.
 */
export async function learningIdFor(url, { hasher = defaultHasher } = {}) {
  const key = normalizeUrl(url);
  if (!key) return null;
  const hex = await hasher(key);
  if (!hex) return null;
  return `lh_${String(hex).slice(0, 16)}`;
}

function dayKeyKst(value) {
  const date = new Date(value);
  const shifted = new Date(date.getTime() + 9 * 3600000);
  return shifted.toISOString().slice(0, 10);
}

/**
 * 인사이트 항목 → `/learningHub/items/{id}` 항목(기존 스키마 그대로).
 * 확인하지 못한 값(요약·난이도·시간·비용)은 빈칸으로 둡니다.
 */
export async function buildLearningItem(insight, { owner = '대표님', now = Date.now(), hasher } = {}) {
  if (!insight || typeof insight !== 'object') return null;
  const id = await learningIdFor(insight.url, hasher ? { hasher } : {});
  if (!id) return null;
  const text = [insight.body, insight.summary, insight.note].filter(Boolean).join('\n');
  const category = learningCategoryOf({ host: insight.host || '', text, tags: insight.tags || [] });
  const cost = costOf(text);
  const summary = String(insight.summary || '').trim()
    || (insight.body && insight.body.trim() && insight.body.trim() !== String(insight.url || '').trim()
      ? String(insight.body).trim().slice(0, 400)
      : '');
  return {
    id,
    title: String(insight.title || '').slice(0, 160),
    category,
    aiTool: aiToolOf({ host: insight.host || '', text }),
    url: String(insight.url || ''),
    status: '미시청',
    owner,
    createdAt: dayKeyKst(now),
    memo: '',
    summary,
    reason: '',
    applyPlan: '',
    practiceTask: '',
    difficulty: '',
    cost,
    costNote: '',
    priority: '',
    applied: false,
    appliedNote: '',
    appliedAt: '',
    completedAt: '',
    updatedAt: new Date(now).toISOString(),
    source: '무작위 인사이트 자동 분류',
    fromInsight: { id: insight.id || '', board: 'village.insights' },
    v: 2
  };
}

/** 화면이 보여 줄 한 줄 — 어디로 보내는지. */
export function destinationSentence(destination) {
  return DESTINATION_META[destination] ? DESTINATION_META[destination].note : DESTINATION_META[DESTINATION.ARCHIVE].note;
}
