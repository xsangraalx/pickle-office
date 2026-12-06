/**
 * 무작위 인사이트 — 예시(시드) 데이터 (2026-12-06)
 *
 * 출처: 구글 드라이브 `ChatGPT > 2. AI 트렌드 정보` 캡처 39장을 2026-11-26 에 직접 읽고 정리한 분석
 *
 * 원칙
 *  - 캡처에 **보이는 내용만** 옮깁니다. 원문이 긴 프롬프트는 6개 규칙의 머리말만 요약해 담습니다.
 *  - 모두 `seed: true` — 화면에서 `예시` 로 표시되고, 지우면 다시 나오지 않습니다.
 *  - 개인정보·계정 정보는 넣지 않습니다.
 */

import { SCHEMA_VERSION, TYPE } from './insights.mjs';

const SOURCE = 'AI 트렌드 폴더 분석(2026-11-26)';

function seed({ id, type, title, body, url = '', host = '', tags = [], note = '', free = null, source = SOURCE, at }) {
  return {
    schemaVersion: SCHEMA_VERSION,
    id,
    type,
    title,
    body,
    url,
    host,
    toolName: type === TYPE.TOOL ? title : '',
    free,
    tags,
    note,
    image: null,
    applied: false,
    seed: true,
    source,
    classification: { type, confidence: 'high', reasons: ['예시 데이터입니다.'] },
    createdAt: at,
    updatedAt: at
  };
}

export const SEED_ITEMS = Object.freeze([
  seed({
    id: 'seed-prompt-ai-tone',
    type: TYPE.PROMPT,
    title: 'AI 티 제거 최종 프롬프트 (6규칙)',
    body: [
      '블로그 글에서 AI 특유의 말투를 지우는 6규칙 프롬프트.',
      '① 친근한 구어체(~했어요·~더라고요)로 바꾸되 ㅋㅋ·이모티콘은 넣지 않기',
      '② "단순한 ~가 아니라"·"소중한 시간" 같은 과장 표현 걷어내기',
      '③ 비슷한 종결어미가 연달아 나오지 않게, 짧은 문장과 긴 문장 섞기',
      '④ 중복은 줄이되 글자 수 줄이기가 목적이 아니므로 경험·묘사는 살리기',
      '⑤ "또한·특히·따라서"와 뻔한 도입("오늘은 소개해 드릴게요")·광고성 마무리 피하기',
      '⑥ 원문에 없는 경험·사실·수치를 만들지 말고, 완성된 글만 보여 주기',
      '',
      '맨 아래에 내 글을 붙여넣어 씁니다. 원문 캡처: 2026-11-18 02:10 (캐러셀 9/11)'
    ].join('\n'),
    tags: ['블로그', 'AI', '프롬프트'],
    source: `${SOURCE} · 캡처 2026-11-18`,
    at: '2026-11-26T01:10:00.000Z'
  }),
  seed({
    id: 'seed-knowledge-naver-ai',
    type: TYPE.KNOWLEDGE,
    title: '네이버 AI 검색 대응 4원칙',
    body: [
      '① 질문형 키워드 — 사람이 AI에게 묻는 형태("취업 준비 어떻게 하나요?")가 상위노출에 유리. 제목·소제목·인용구에도 질문형을 넣기',
      '② 표(Table) — AI는 정리된 정보를 인용하기 쉬워 표·리스트가 있는 글이 노출에 유리',
      '③ "함께 많이 찾는 질문" — 연관검색어가 사라진 뒤에도 자동완성과 이 영역은 세밀한 키워드원',
      '④ 진경험 — 동네병원 후기처럼 AI가 대체 못 하는 직접 경험을 녹이기'
    ].join('\n'),
    tags: ['블로그', 'AI', '마케팅'],
    source: `${SOURCE} · 캡처 2026-04-30`,
    at: '2026-11-26T01:20:00.000Z'
  }),
  seed({
    id: 'seed-knowledge-content-five',
    type: TYPE.KNOWLEDGE,
    title: '기억에 남는 콘텐츠 전략 5가지',
    body: [
      '① 반전 — 알던 것이 뒤집히는 느낌',
      '② 숫자 — 구체적일수록 신뢰도가 올라감',
      '③ 폭로 — 내부자만 아는 정보',
      '④ 공감 — 내 고민을 정확히 짚어 주기',
      '⑤ 고백 — 나의 실패·실수를 먼저 드러내기'
    ].join('\n'),
    tags: ['마케팅', '인스타'],
    source: `${SOURCE} · 캡처 2026-04-29`,
    at: '2026-11-26T01:30:00.000Z'
  }),
  seed({
    id: 'seed-tool-notebooklm',
    type: TYPE.TOOL,
    title: 'NotebookLM',
    body: '영상·PDF를 올리면 데이터를 표로 자동 정리. 팟캐스트처럼 요약해 말해 주는 기능. (구글 무료 AI 5종 중 1)',
    url: 'https://notebooklm.google.com',
    host: 'notebooklm.google.com',
    tags: ['AI', '자동화'],
    free: 'free',
    source: `${SOURCE} · 캡처 2026-05-09`,
    at: '2026-11-26T01:40:00.000Z'
  }),
  seed({
    id: 'seed-tool-photopea',
    type: TYPE.TOOL,
    title: 'Photopea',
    body: '설치 없이 브라우저에서 쓰는 포토샵 대체 사이트. PSD·AI·XD 파일이 열리고 Generate·Video 버튼도 붙어 있음. 상세페이지·썸네일 작업을 유료 구독 없이 처리하는 대안.',
    url: 'https://photopea.com',
    host: 'photopea.com',
    tags: ['디자인'],
    free: 'free',
    source: `${SOURCE} · 캡처 2026-11-16`,
    at: '2026-11-26T01:50:00.000Z'
  }),
  seed({
    id: 'seed-tool-animejs',
    type: TYPE.TOOL,
    title: 'anime.js',
    body: '웹사이트에 움직이는 애니메이션을 넣을 때 쓰는 라이브러리. 상업 사용 가능한 무료지만 MIT 라이선스라 저작권·라이선스 규정 확인 필요.',
    url: 'https://animejs.com',
    host: 'animejs.com',
    tags: ['디자인'],
    free: 'free',
    source: `${SOURCE} · 캡처 2026-10-30 · @2.hopper`,
    at: '2026-11-26T02:00:00.000Z'
  }),
  seed({
    id: 'seed-tool-sortfeed',
    type: TYPE.TOOL,
    title: 'Sortfeed',
    body: '크롬 확장으로 인스타 사진·릴스를 바로 내려받는 도구. 2026 인스타 필수 AI 툴 모음에서 두 번 등장.',
    url: 'https://sortfeed.com',
    host: 'sortfeed.com',
    tags: ['인스타', 'AI'],
    free: null,
    source: `${SOURCE} · 캡처 2026-05-19·10-30`,
    at: '2026-11-26T02:10:00.000Z'
  }),
  seed({
    id: 'seed-quote-duty',
    type: TYPE.QUOTE,
    title: '의무감으로 좋은 일 하지 말자',
    body: '“의무감으로 좋은 일 하지 말자.”',
    tags: ['마인드'],
    note: '일이 버거워질 때 자문할 한 줄. (2026-05-19 인스타 캡처의 단상 — 법륜스님 인용과 함께 찍힌 글)',
    source: `${SOURCE} · 캡처 2026-05-19`,
    at: '2026-11-26T02:20:00.000Z'
  }),
  seed({
    id: 'seed-idea-output-note',
    type: TYPE.IDEA,
    title: '아웃풋 독서노트 디지털 상품',
    body: [
      '인스타 릴스에서 본 사례: 읽은 책을 정리한 "아웃풋 독서노트"를 디지털 상품으로 판매, 업로드·주문 폭주 문구가 붙어 있었음.',
      '포니크·블로그와 별개로 만들 수 있는 저비용 상품 후보. 만들 사람·검증 방법을 정하기 전에는 실행하지 않음.'
    ].join('\n'),
    tags: ['수익', '마케팅'],
    source: `${SOURCE} · 캡처 2026-05-21`,
    at: '2026-11-26T02:30:00.000Z'
  }),
  seed({
    id: 'seed-prompt-product-grid',
    type: TYPE.PROMPT,
    title: '3×3 제품컷 그리드 프롬프트 (향수 예시)',
    body: [
      '제품 하나를 3×3 라이프스타일 컷 그리드로 뽑는 프롬프트. 캡처는 향수 예시였음.',
      '포니크(마그네틱 속눈썹) 썸네일·상세페이지 컷에 그대로 응용할 수 있는 후보. 생성 결과의 실제 사용 가능 여부는 아직 확인 전.'
    ].join('\n'),
    tags: ['포니크', '디자인', '프롬프트'],
    source: `${SOURCE} · 캡처 2026-05-22`,
    at: '2026-11-26T02:40:00.000Z'
  }),
  seed({
    id: 'seed-knowledge-ahrefs',
    type: TYPE.KNOWLEDGE,
    title: 'ahrefs의 AI citations — 대행 리포트에 넣을 지표',
    body: [
      'ahrefs Site Explorer가 이제 AI citations(AI Overview·ChatGPT·Perplexity·Gemini·Copilot)를 보여 줌.',
      '경쟁사 트래픽이 광고인지 SEO인지 가르는 도구이자, "AI 답변에 얼마나 인용되는지"까지 확인하는 근거. 검색 순위만 보던 대행 리포트에 인용 지표를 더할 근거가 됨.'
    ].join('\n'),
    url: 'https://ahrefs.com',
    host: 'ahrefs.com',
    tags: ['마케팅', '블로그'],
    source: `${SOURCE} · 캡처 2026-05-17`,
    at: '2026-11-26T02:50:00.000Z'
  }),
  seed({
    id: 'seed-course-kmooc',
    type: TYPE.COURSE,
    title: 'K-MOOC — 대학·기관 AI 공개강좌 (무료)',
    body: [
      '교육부·국가평생교육진흥원이 운영하는 한국형 온라인 공개강좌.',
      'AI·생성형 AI 강좌를 무료로 듣고 이수 기준을 넘기면 이수증을 받습니다.',
      '이미 러닝센터(`/learningHub`)에 등록해 둔 자료입니다 — 강의 링크는 러닝센터로 보내는 예시.'
    ].join('\n'),
    url: 'https://www.kmooc.kr',
    host: 'kmooc.kr',
    tags: ['AI', '무료'],
    source: '러닝센터 등록 자료(2026-11-29)',
    at: '2026-11-26T03:10:00.000Z'
  }),
  seed({
    id: 'seed-idea-vvic',
    type: TYPE.IDEA,
    title: 'VVIC vs 도매시장 사입 비교',
    body: [
      '중국 사입 플랫폼 VVIC와 국내 도매시장을 비교한 릴스 캡처.',
      '해외 소싱 쪽을 검토할 때 최소 단가·최소 주문·배송 기간을 실제로 확인하기 전에는 판단하지 않음(캡처에 수치는 없음).'
    ].join('\n'),
    tags: ['수익', '포니크'],
    source: `${SOURCE} · 캡처 2026-05-16`,
    at: '2026-11-26T03:00:00.000Z'
  })
]);

export const SEED_IDS = Object.freeze(SEED_ITEMS.map(item => item.id));
