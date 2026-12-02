/**
 * Pickle AI Village — 캐릭터 6종 정의
 * VILLAGE-CHARACTER-DESIGN | v1.0.0
 *
 * 값의 출처(기존 구조 그대로, 임의 변경 없음):
 *  - id / 이름 / 직급 / 부서 / 담당 / 대표색 : village.html STAFF (2026-12-01 main 6e9bf5e)
 *  - 동물 : index.html ACTORS 의 animal 표기 (곰·토끼·로봇·푸들·다람쥐)
 *  - 버핏의 동물은 기존 데이터에 없어 디자인 시안에서 '부엉이'로 제안한다(교체 가능).
 *
 * 디자인 축: 실루엣 / 체형 / 귀·꼬리·털 / 머리장식 / 의상 4종 / 직무 소품 / 표정 5종
 */

export const OUTFITS = Object.freeze([
  { id: 'office', name: '업무복', en: 'Office', hint: '마을 출근 모드' },
  { id: 'casual', name: '일상복', en: 'Casual', hint: '주말·외출 모드' },
  { id: 'pajama', name: '잠옷', en: 'Pajama', hint: '기숙사·수면 모드' },
  { id: 'season', name: '계절복', en: 'Winter', hint: '12월 겨울 한정' }
]);

export const EXPRESSIONS = Object.freeze([
  { id: 'default', name: '기본', en: 'Neutral' },
  { id: 'happy', name: '기쁨', en: 'Happy' },
  { id: 'focus', name: '집중', en: 'Focus' },
  { id: 'sleepy', name: '졸림', en: 'Sleepy' },
  { id: 'greet', name: '인사', en: 'Greeting' }
]);

/** 마을 애니메이션 11종 — 6단계에서 animationHint 로 연결된다. */
export const ANIMATIONS = Object.freeze([
  { id: 'idle', name: '대기', en: 'Idle', hint: 'idle_activity' },
  { id: 'walk', name: '걷기', en: 'Walk', hint: 'return_home' },
  { id: 'sit', name: '앉기', en: 'Sit', hint: 'waiting' },
  { id: 'type', name: '타이핑', en: 'Typing', hint: 'desk_work' },
  { id: 'read', name: '독서', en: 'Reading', hint: 'reading' },
  { id: 'coffee', name: '커피', en: 'Coffee', hint: 'idle_activity' },
  { id: 'meeting', name: '회의', en: 'Meeting', hint: 'meeting' },
  { id: 'greet', name: '인사', en: 'Greet', hint: 'idle_activity' },
  { id: 'rest', name: '휴식', en: 'Rest', hint: 'rest' },
  { id: 'sleep', name: '수면', en: 'Sleep', hint: 'offline' },
  { id: 'happy', name: '성취', en: 'Cheer', hint: 'idle_activity' }
]);

const BASE = {
  scale: 1,
  head: { r: 0.4, squashY: 0.94, tiltY: 0 },
  face: { eyeGap: 0.3, eyeY: 0.05, eyeSize: 0.105, eyeShape: 'round', brow: 0.02, mouth: 0.16 },
  arms: { r: 0.085, len: 0.2 },
  legs: { r: 0.1, len: 0.12 }
};

export const CHARACTERS = Object.freeze([
  {
    id: 'gomdeng',
    name: '곰뎅',
    role: 'CEO',
    roleKo: '대표',
    dept: '경영총괄실',
    note: '전체 업무 총괄 · 내부 결재',
    color: '#C98A4B',
    animal: '곰',
    animalEmoji: '🐻',
    species: 'bear',
    design: 'v2',
    tagline: '포근한 결재자, 마을의 중심',
    silhouette: '큰 둥근 머리 + 도톰한 볼살 + 짧은 팔다리 · 크림·코랄 사슴 니트',
    signature: '크림·코랄 사슴 패턴 니트',
    palette: { body: '#FFFCF2', bodyDark: '#F0E7D9', belly: '#FFF9EF', muzzle: '#F1DFC2', inner: '#F3B7BD', nose: '#2A211D', accent: '#D9776A' },
    ...BASE,
    scale: 1.22,
    head: { r: 0.28, rx: 0.315, ry: 0.244, rz: 0.290, squashY: 0.98 },
    face: {
      eyeGap: 0.300, eyeY: 0.012, eyeSize: 0.037, eyeShape: 'round',
      brow: 0.0044, mouth: 0.022, mouthY: -0.104, muzzleY: -0.086,
      muzzlePatch: true, muzzlePatchR: 0.092, blushOut: 0.008
    },
    eye: { irisTop: '#0D1622', irisBottom: '#2A4763', pupil: 'rgba(6,9,15,0.99)', rim: '#141D28' },
    blushColor: '#F2919B',
    lineColor: '#5B4436',
    furLayers: 2,
    hipY: 0.152,
    neckY: 0.628,
    headLift: 0.252,
    armX: 0.238,
    shoulderY: 0.540,
    build: { bodyW: 0.42, bodyH: 0.40, shoulder: 0.20, waist: 0.40, bellyOut: 1.02 },
    outfits: {
      office: {
        color: '#F3E7CF', trim: '#D9776A', style: 'knit', head: null, rib: '#DE8B7C',
        knit: { base: '#F2E6CF', pattern: '#CB6459', motif: 'deer', repeatX: 5, seed: 3, stitch: 0.0115 }
      },
      casual: {
        color: '#EDE3CF', trim: '#8FA98B', style: 'knit', head: null, rib: '#9CB193',
        knit: { base: '#EDE4D1', pattern: '#6F8C6C', motif: 'deer', repeatX: 7, seed: 11, stitch: 0.0105 }
      },
      pajama: {
        color: '#DCE5F1', trim: '#8FA8CE', style: 'knit', head: null, rib: '#A8BEDC',
        knit: { base: '#E1E9F4', pattern: '#7F9AC4', motif: 'dots', repeatX: 8, seed: 5 }
      },
      season: {
        color: '#F0D9D0', trim: '#B4574C', style: 'knit', head: null, rib: '#C06B5C',
        knit: { base: '#F1DCD0', pattern: '#A54F45', motif: 'deer', repeatX: 7, seed: 7, stitch: 0.0105 }
      }
    },
    props: { signature: 'stamp', alt: ['briefcase', 'clipboard'] },
    propLabel: '결재 도장',
    likes: '서류 정리, 따뜻한 코코아'
  },
  {
    id: 'mungchi',
    name: '뭉치',
    role: 'COO',
    roleKo: '운영 총괄',
    dept: '운영지원실',
    note: '업무 연속성 · 백업 · 시스템 운영 지원',
    color: '#9C86D9',
    animal: '토끼',
    animalEmoji: '🐰',
    species: 'rabbit',
    tagline: '조용하고 야무진 운영의 기둥',
    silhouette: '긴 귀 두 짝(한쪽은 살짝 접힘) + 홀쭉한 몸 + 동글 꼬리',
    signature: '라벤더 반다나 · 둥근 안경',
    palette: { body: '#F2E3CD', bodyDark: '#E4D2B7', belly: '#FBF3E4', inner: '#EFB6BF', nose: '#C98993', accent: '#9C86D9' },
    ...BASE,
    scale: 1.04,
    head: { r: 0.325, squashY: 0.98 },
    face: { eyeGap: 0.245, eyeY: 0.10, eyeSize: 0.062, eyeShape: 'round', brow: 0.018, mouth: 0.14 },
    build: { bodyW: 0.38, bodyH: 0.5, shoulder: 0.27, waist: 0.28 },
    outfits: {
      office: { color: '#8A78C8', trim: '#FBF3E4', style: 'vest', head: 'glasses' },
      casual: { color: '#E7DFF7', trim: '#9C86D9', style: 'hoodie', head: 'beanie' },
      pajama: { color: '#DCD5F1', trim: '#FBF3E4', style: 'pajama', head: 'nightcap' },
      season: { color: '#6E5FA8', trim: '#F2E3CD', style: 'coat', head: 'beanie' }
    },
    props: { signature: 'clipboard', alt: ['tablet', 'cup'] },
    propLabel: '운영 체크 클립보드',
    likes: '체크리스트, 백업 파일'
  },
  {
    id: 'chati',
    name: '채티',
    role: 'CSO',
    roleKo: '전략 총괄',
    dept: '전략기획실',
    note: '사업전략 · 데이터 분석 · 콘텐츠 기획',
    color: '#4B8FD6',
    animal: '로봇',
    animalEmoji: '🤖',
    species: 'robot',
    tagline: '데이터를 읽는 다정한 안드로이드',
    silhouette: '안테나 + 발 없는 호버 바디 + 파란 바이저 얼굴',
    signature: '파란 바이저 · 안테나 볼',
    palette: { body: '#F7F8FA', bodyDark: '#E2E7EF', belly: '#EAF1FA', inner: '#7FD3FF', nose: '#2A3B57', accent: '#4B8FD6' },
    ...BASE,
    scale: 1.02,
    head: { r: 0.36, squashY: 0.92 },
    face: { eyeGap: 0.235, eyeY: 0.10, eyeSize: 0.059, eyeShape: 'visor', brow: 0, mouth: 0.12 },
    build: { bodyW: 0.42, bodyH: 0.46, shoulder: 0.28, waist: 0.3 },
    outfits: {
      office: { color: '#33538A', trim: '#4B8FD6', style: 'jacket', head: null },
      casual: { color: '#E9EFF7', trim: '#4B8FD6', style: 'hoodie', head: 'headphones' },
      pajama: { color: '#C9D8EE', trim: '#7FD3FF', style: 'pajama', head: 'sleepmask' },
      season: { color: '#4B8FD6', trim: '#F7F8FA', style: 'coat', head: 'earmuffs' }
    },
    props: { signature: 'tablet', alt: ['cup', 'chart'] },
    propLabel: '데이터 태블릿',
    likes: '정리된 표, 새 커피'
  },
  {
    id: 'kkoomi',
    name: '꼬미',
    role: 'CMO',
    roleKo: '마케팅 총괄',
    dept: '콘텐츠마케팅부',
    note: '콘텐츠 마케팅 실무 · 채널 운영',
    color: '#E08AA6',
    animal: '푸들',
    animalEmoji: '🐩',
    species: 'poodle',
    design: 'v2',
    tagline: '카메라를 든 콘텐츠 요정',
    silhouette: '몽글몽글한 곱슬털 + 처진 긴 귀 + 폼폼 꼬리 · 파스텔 핑크 니트',
    signature: '파스텔 핑크 니트 · 곱슬 왕관',
    palette: { body: '#FFFCF6', bodyDark: '#F6ECDC', curl: '#F8F0E2', belly: '#FFFDF8', muzzle: '#F4E6CF', inner: '#F2B6BE', nose: '#4A342C', accent: '#E08AA6' },
    ...BASE,
    scale: 1.10,
    head: { r: 0.26, rx: 0.272, ry: 0.244, rz: 0.262, squashY: 1.0 },
    face: {
      eyeGap: 0.340, eyeY: 0.000, eyeSize: 0.043, eyeShape: 'round',
      brow: 0.0046, mouth: 0.021, mouthY: -0.114, muzzleY: -0.100,
      muzzlePatch: true, muzzlePatchR: 0.074, blushOut: 0.008
    },
    eye: { irisTop: '#1A0E06', irisBottom: '#6B4426', pupil: 'rgba(10,6,3,0.99)', rim: '#170D06' },
    blushColor: '#F39BAB',
    lineColor: '#5B4436',
    furLayers: 2,
    hipY: 0.182,
    neckY: 0.545,
    headLift: 0.262,
    armX: 0.196,
    shoulderY: 0.472,
    build: { bodyW: 0.38, bodyH: 0.36, shoulder: 0.18, waist: 0.36, bellyOut: 1.0 },
    outfits: {
      office: {
        color: '#F7D9DE', trim: '#E293A6', style: 'knit', head: null, rib: '#E39FAF',
        knit: { base: '#F9DADF', pattern: '#CE7188', motif: 'heart', repeatX: 6, seed: 21, stitch: 0.0100 }
      },
      casual: {
        color: '#F6E3D8', trim: '#D8A98C', style: 'knit', head: null, rib: '#E0B49B',
        knit: { base: '#F7E5D9', pattern: '#D9A385', motif: 'heart', repeatX: 6, seed: 23, stitch: 0.0100 }
      },
      pajama: {
        color: '#DCE6F2', trim: '#A9BFD9', style: 'knit', head: null, rib: '#B6C9DF',
        knit: { base: '#E2EAF5', pattern: '#9FB6D3', motif: 'dots', repeatX: 8, seed: 25 }
      },
      season: {
        color: '#F0C9D2', trim: '#C8798E', style: 'knit', head: null, rib: '#D08A9C',
        knit: { base: '#F2D0D7', pattern: '#B45E78', motif: 'cable', repeatX: 8, seed: 27, stitch: 0.0100 }
      }
    },
    props: { signature: 'camera', alt: ['phone', 'cup'] },
    propLabel: '촬영 카메라',
    likes: '새 원고, 예쁜 사진'
  },
  {
    id: 'porori',
    name: '포로리',
    role: '팀장',
    roleKo: '콘텐츠사업 팀장',
    dept: '콘텐츠사업부',
    note: '러닝센터 · 생활건강 · 주식 · 포니크 · 토큰 소진 대행',
    color: '#7FA86A',
    animal: '다람쥐',
    animalEmoji: '🐿️',
    species: 'squirrel',
    tagline: '책과 커피를 든 학습 도우미',
    silhouette: '머리보다 큰 S자 다람쥐 꼬리 + 뾰족 귀 + 앞니',
    signature: '연둣빛 니트 목도리 · 왕복 꼬리',
    palette: { body: '#C97A3E', bodyDark: '#B06732', belly: '#F6E3C8', inner: '#E9B98F', nose: '#4A3327', accent: '#7FA86A' },
    ...BASE,
    scale: 1.0,
    head: { r: 0.325, squashY: 0.96 },
    face: { eyeGap: 0.25, eyeY: 0.10, eyeSize: 0.061, eyeShape: 'round', brow: 0.02, mouth: 0.14 },
    build: { bodyW: 0.36, bodyH: 0.44, shoulder: 0.24, waist: 0.26 },
    outfits: {
      office: { color: '#7FA86A', trim: '#F6E3C8', style: 'vest', head: null },
      casual: { color: '#D9A05B', trim: '#F6E3C8', style: 'hoodie', head: 'cap' },
      pajama: { color: '#E7D3B4', trim: '#C97A3E', style: 'pajama', head: 'nightcap' },
      season: { color: '#B85C3E', trim: '#F6E3C8', style: 'coat', head: 'beanie' }
    },
    props: { signature: 'book', alt: ['acorn', 'cup'] },
    propLabel: '학습 노트',
    likes: '도토리, 새로 배운 것'
  },
  {
    id: 'buffett',
    name: '버핏',
    role: 'CIO',
    roleKo: '투자 리서치 총괄',
    dept: '주식연구소',
    note: '투자 리서치 · 포트폴리오 (매매 권한 없음)',
    color: '#3F5FBF',
    animal: '부엉이',
    animalEmoji: '🦉',
    species: 'owl',
    tagline: '밤을 새우는 신중한 리서처',
    silhouette: '달걀형 몸 + 커다란 얼굴 원판 + 귀깃 + 날개 팔 (동물 미정 → 시안 제안)',
    signature: '남색 깃 · 반달 안경 · 금색 눈',
    palette: { body: '#41598F', bodyDark: '#334776', belly: '#F3E7D2', inner: '#E5A21C', nose: '#E0A64B', accent: '#3F5FBF' },
    ...BASE,
    scale: 1.02,
    head: { r: 0.36, squashY: 0.98 },
    face: { eyeGap: 0.255, eyeY: 0.0, eyeSize: 0.0658, eyeShape: 'owl', brow: 0.02, mouth: 0.1 },
    build: { bodyW: 0.46, bodyH: 0.54, shoulder: 0.3, waist: 0.34 },
    outfits: {
      office: { color: '#3F5FBF', trim: '#E5A21C', style: 'vest', head: 'glasses' },
      casual: { color: '#6B79A8', trim: '#F3E7D2', style: 'hoodie', head: null },
      pajama: { color: '#2B3350', trim: '#E5A21C', style: 'pajama', head: 'nightcap' },
      season: { color: '#C4553F', trim: '#F3E7D2', style: 'coat', head: 'beanie' }
    },
    props: { signature: 'chart', alt: ['magnifier', 'cup'] },
    propLabel: '리서치 차트',
    likes: '조용한 밤, 오래된 차트'
  }
]);

export const byId = (id) => CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];
