/**
 * Pickle AI Village — 러닝센터 | 정부 교육혜택·무료·국비 강의 카탈로그
 * Version: 1.0.0
 *
 * 러닝센터(`learning`) 패널의 **국비 혜택**·**무료·국비 강의** 섹션 데이터입니다.
 * 2026-12-04 에 공식 사이트에서 직접 확인한 값만 담았습니다(확인 경로: docs/learning-center-education-2026-12.md).
 *
 *   고용24      국민내일배움카드 발급안내 · 국민취업지원제도 소개 · 훈련 통합검색
 *   K-MOOC      강좌 검색(진행중 강좌)
 *   GSEEK       온라인·화상 강좌 상세
 *
 * 지켜야 하는 것
 *   - 개인 상태(구직·무직 여부, 나이, 소득, 계정, 신청 내역)를 넣지 않습니다. 일반 안내만 담습니다.
 *   - 확인하지 못한 값은 만들지 않습니다. 모르면 null 로 두고 화면에서 '미확인'으로 표시합니다.
 *   - 금액은 원 단위 숫자로 두고, 화면에서만 쉼표를 붙입니다.
 *   - 이 파일은 값과 순수 함수만 있습니다. 네트워크·저장 호출이 없습니다.
 */

export const SCHEMA_VERSION = "1.0.0";
export const VERIFIED_AT = "2026-12-04";

/** 수강 형태 */
export const EDU_FORMAT = Object.freeze({
  ONLINE: "online",
  LIVE: "live",
  OFFLINE: "offline"
});

export const EDU_FORMAT_LABEL = Object.freeze({
  [EDU_FORMAT.ONLINE]: "온라인",
  [EDU_FORMAT.LIVE]: "실시간 화상",
  [EDU_FORMAT.OFFLINE]: "오프라인"
});

/** 수강 조건 — 무료(0원)와 국비지원(내일배움카드·자부담)을 구분합니다. */
export const EDU_COST = Object.freeze({
  FREE: "무료",
  GOV: "국비"
});

/** 분야 — 사업(이커머스·마케팅·AI·코딩)과 맞닿은 축만 둡니다. */
export const EDU_CATEGORY = Object.freeze({
  DATA: "데이터·AI",
  MARKETING: "마케팅",
  COMMERCE: "이커머스·창업",
  BEAUTY: "뷰티",
  CODING: "코딩·웹"
});

export const EDU_CATEGORY_ORDER = Object.freeze([
  EDU_CATEGORY.DATA,
  EDU_CATEGORY.MARKETING,
  EDU_CATEGORY.COMMERCE,
  EDU_CATEGORY.BEAUTY,
  EDU_CATEGORY.CODING
]);

export const EDU_PLATFORM = Object.freeze({
  KMOOC: "kmooc",
  GSEEK: "gseek",
  WORK24: "work24"
});

export const EDU_PLATFORM_LABEL = Object.freeze({
  [EDU_PLATFORM.KMOOC]: "K-MOOC",
  [EDU_PLATFORM.GSEEK]: "GSEEK",
  [EDU_PLATFORM.WORK24]: "고용24"
});

const WORK24_SEARCH = "https://m.work24.go.kr/hr/a/a/1100/trnnCrsInf.do";

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const isText = value => typeof value === "string" && value.trim() !== "";
const text = value => (isText(value) ? String(value).trim() : null);
const money = value => (Number.isFinite(Number(value)) ? Math.max(0, Math.round(Number(value))) : null);

/**
 * 정부 지원 제도 — 이름·지원 내용·자격·신청 절차·공식 링크.
 * `support` 는 화면에 그대로 나가는 짧은 문장입니다(금액은 확인일 기준).
 */
export const EDUCATION_PROGRAMS = Object.freeze([
  Object.freeze({
    id: "naeil-card",
    name: "국민내일배움카드",
    provider: "고용노동부 · 고용24",
    summary: "직업훈련을 들을 때 훈련비를 카드 한도 안에서 지원합니다. 현금으로 입금되는 돈이 아닙니다.",
    support: Object.freeze([
      "5년간 300만원, 대상자는 200만원 추가(총 500만원 한도)",
      "본인부담은 정부승인 훈련비의 0~55% (직종 취업률·근로장려금·국민취업지원제도 유형에 따라)",
      "국가기간·전략산업·K-디지털 트레이닝은 훈련비 90% 이상 지원, 본인부담 최대 60만원",
      "훈련장려금: 140시간 이상 과정, 일 5시간 이상 5,800원(월 최대 11만 6,000원) · 5시간 미만 2,500원(월 최대 5만원), 출석률 80% 이상"
    ]),
    eligibility: "직업능력개발훈련이 필요한 사람. 공무원·사립학교 교직원, 75세 이상, 월 임금 300만원 이상·만 45세 미만 대규모기업 근로자, 생계급여 수급자 등은 발급 제외",
    steps: Object.freeze([
      "고용24 회원가입·로그인 (실업 상태면 구직신청 먼저)",
      "직업능력개발 > 국민내일배움카드 > 발급신청",
      "접수일부터 7일 안에 발급 여부 통지",
      "실물 카드 수령 뒤 고용24에서 훈련과정 검색·수강신청",
      "본인부담금도 카드로 결제 (140시간 이상 과정은 사전 훈련 진단·상담)"
    ]),
    url: "https://m.work24.go.kr/hr/h/a/1100/selectIssuGudn.do",
    urlLabel: "고용24 국민내일배움카드 발급안내",
    note: "2026년 특화훈련은 '전액 무료'가 아니라 90% 이상 지원·본인부담 최대 60만원입니다. 과정 화면의 자비부담액을 확인하세요.",
    checkedAt: VERIFIED_AT
  }),
  Object.freeze({
    id: "kukchui",
    name: "국민취업지원제도",
    provider: "고용노동부 · 고용24",
    summary: "취업지원서비스(통상 1년)와 생활안정 지원(6개월)을 함께 받는 제도입니다.",
    support: Object.freeze([
      "Ⅰ유형: 구직촉진수당 월 60만원 × 6개월 (2026년 인상)",
      "Ⅰ유형 부양가족: 1인당 월 10만원 추가, 최대 40만원",
      "Ⅱ유형: 취업활동비용과 취업지원서비스 (청년은 소득 무관, 중장년은 중위소득 100% 이하)",
      "Ⅱ유형 훈련참여지원수당은 2026년 1월 1일 이후 신청자부터 폐지"
    ]),
    eligibility: "Ⅰ유형은 15~69세·중위소득 60% 이하·재산 4억원 이하(청년 5억원)·최근 2년 취업 100일 또는 800시간 이상. Ⅱ유형은 청년 15~34세 소득 무관, 중장년 35~69세 중위소득 100% 이하",
    steps: Object.freeze([
      "고용24에서 구직등록",
      "국민취업지원제도 취업지원 신청서 제출(온라인 또는 고용센터)",
      "가구 소득·재산·취업경험 심사",
      "수급자격 통지 뒤 취업활동계획(IAP) 수립",
      "계획에 따른 구직활동 이행·보고 (이행해야 그 달 수당 지급)"
    ]),
    url: "https://m.work24.go.kr/ua/z/z/1300/selectEmssRqutIntro.do",
    urlLabel: "고용24 국민취업지원제도 소개",
    note: "실업급여를 받는 중에는 Ⅰ·Ⅱ유형 모두 참여할 수 없습니다. 2026년 기준 중위소득은 4인 가구 649만 4,000원입니다.",
    checkedAt: VERIFIED_AT
  }),
  Object.freeze({
    id: "kdt",
    name: "K-디지털 트레이닝 (KDT)",
    provider: "고용노동부 · 고용24",
    summary: "AI·빅데이터·클라우드·반도체·로봇 등 디지털·첨단 분야 취업을 위한 집중 훈련입니다.",
    support: Object.freeze([
      "내일배움카드 유효기간 5년 내 1회 참여",
      "수강료 90% 이상 지원, 본인부담 최대 60만원 (카드에서는 최대 300만원 차감)",
      "훈련장려금 월 최대 20만원 (총 140시간 이상, 출석률 80% 이상)",
      "실전 프로젝트를 전체 훈련의 30% 이상 편성"
    ]),
    eligibility: "내일배움카드 발급 대상. 과정별 모집 조건과 자비부담액을 확인해야 합니다",
    steps: Object.freeze([
      "국민내일배움카드 발급 (실업 상태면 구직신청)",
      "고용24 훈련 통합검색에서 'K-디지털트레이닝' 유형 선택",
      "과정 상세에서 자비부담액·개강일 확인",
      "수강신청·본인부담금 결제",
      "출석률 80% 이상 유지 (미달 시 그 달 장려금 미지급)"
    ]),
    url: `${WORK24_SEARCH}?keyword=${encodeURIComponent("K-디지털")}`,
    urlLabel: "고용24 K-디지털 훈련 검색",
    note: "평균 6개월·주 5일·일 8시간 과정이 많습니다. 중도 포기하면 같은 유형 재참여가 제한될 수 있습니다.",
    checkedAt: VERIFIED_AT
  }),
  Object.freeze({
    id: "kdc",
    name: "K-디지털 기초역량훈련 (KDC)",
    provider: "고용노동부 · 고용24",
    summary: "디지털이 처음인 구직자·중장년을 위한 온라인 기초역량 훈련입니다.",
    support: Object.freeze([
      "국민내일배움카드와 별도로 K-크레딧 계좌 50만원",
      "계좌 유효기간은 최초 참여일부터 1년",
      "과정별 자부담이 붙습니다 (예: 훈련비 46만원 과정 본인부담 4만 6,000원)"
    ]),
    eligibility: "디지털 기초역량 개발이 필요한 구직자·중장년 등. 세부 대상은 과정 공고 확인",
    steps: Object.freeze([
      "고용24 훈련 통합검색에서 훈련유형 'K-디지털기초역량훈련' 선택",
      "과정 상세에서 K-크레딧 사용 가능 여부·자부담 확인",
      "수강신청·본인부담금 결제",
      "정해진 학습기간 안에 수강"
    ]),
    url: `${WORK24_SEARCH}?keyword=${encodeURIComponent("디지털 기초역량")}`,
    urlLabel: "고용24 디지털 기초역량 훈련 검색",
    note: "온라인 과정은 지역 제한이 없지만, 훈련장려금은 과정 유형에 따라 다릅니다.",
    checkedAt: VERIFIED_AT
  }),
  Object.freeze({
    id: "kmooc",
    name: "K-MOOC",
    provider: "국가평생교육진흥원 · 대학·기관",
    summary: "대학·공공기관이 만든 온라인 강좌를 무료로 듣고 이수증을 받을 수 있습니다.",
    support: Object.freeze([
      "강좌 수강 무료",
      "이수 기준을 채우면 이수증 발급",
      "일부 강좌는 학점은행제와 연계"
    ]),
    eligibility: "누구나 (회원가입 후 수강)",
    steps: Object.freeze([
      "kmooc.kr 회원가입",
      "관심 분야·검색어로 강좌 찾기",
      "수강신청 후 정해진 기간에 학습",
      "이수 기준 충족 시 이수증 발급"
    ]),
    url: "https://www.kmooc.kr/",
    urlLabel: "K-MOOC",
    note: "강좌마다 운영 기간이 정해져 있습니다. 기간이 지난 강좌는 수강할 수 없습니다.",
    checkedAt: VERIFIED_AT
  }),
  Object.freeze({
    id: "gseek",
    name: "GSEEK (경기도 평생학습포털)",
    provider: "경기도 · 31개 시·군",
    summary: "온라인 강좌를 무료로 들을 수 있는 공공 평생학습 포털입니다.",
    support: Object.freeze([
      "일반 온라인 강좌 무료",
      "비회원도 강의 시청 가능",
      "학습이력·수료증은 회원가입 후 수강신청해야 발급"
    ]),
    eligibility: "온라인 강좌는 전 국민 이용 가능. 오프라인·화상 강좌는 과정별 신청 자격 확인",
    steps: Object.freeze([
      "gseek.kr 접속 → 온라인학습",
      "분야·검색어로 강좌 찾기",
      "회원가입·로그인 후 수강신청 (수료증이 필요하면 필수)",
      "신청일로부터 정해진 기간(30~60일) 안에 학습"
    ]),
    url: "https://www.gseek.kr/",
    urlLabel: "GSEEK",
    note: "온라인은 무료지만 오프라인·화상 강좌는 재료비·수강료가 있을 수 있습니다.",
    checkedAt: VERIFIED_AT
  })
]);

const work24Url = keyword => `${WORK24_SEARCH}?keyword=${encodeURIComponent(keyword)}`;

/**
 * 강의 목록 — 2026-12-04 확인.
 * `price` 훈련비, `selfPay` 본인부담금(일반 훈련생 기준). 무료 강좌는 둘 다 0.
 * `region` 은 오프라인 지역, 온라인은 null.
 */
const RAW_COURSES = [
  /* ---------------- K-MOOC (무료 온라인) ---------------- */
  {
    platform: EDU_PLATFORM.KMOOC,
    title: "데이터 분석 기초",
    org: "고려대학교",
    instructor: "송상헌",
    category: EDU_CATEGORY.DATA,
    format: EDU_FORMAT.ONLINE,
    cost: EDU_COST.FREE,
    price: 0,
    selfPay: 0,
    costNote: "무료 · 이수증 발급",
    period: "2026.09.08 ~ 2027.01.12",
    duration: null,
    eligibility: "누구나 (K-MOOC 회원)",
    url: "https://www.kmooc.kr/view/course/detail/20412"
  },
  {
    platform: EDU_PLATFORM.KMOOC,
    title: "데이터 분석을 위한 Python 프로그래밍 기초",
    org: "국민대학교",
    instructor: "문현실",
    category: EDU_CATEGORY.DATA,
    format: EDU_FORMAT.ONLINE,
    cost: EDU_COST.FREE,
    price: 0,
    selfPay: 0,
    costNote: "무료 · 상시 강좌",
    period: "2025.03.04 ~ 2028.12.31",
    duration: null,
    eligibility: "누구나 (K-MOOC 회원)",
    url: "https://www.kmooc.kr/view/course/detail/15195"
  },
  {
    platform: EDU_PLATFORM.KMOOC,
    title: "생성형 인공지능을 위한 데이터 수집, 분석 및 활용",
    org: "서강대학교(AID)",
    instructor: "김진화",
    category: EDU_CATEGORY.DATA,
    format: EDU_FORMAT.ONLINE,
    cost: EDU_COST.FREE,
    price: 0,
    selfPay: 0,
    costNote: "무료 · 이수증 발급",
    period: "2026.11.09 ~ 2026.12.31",
    duration: null,
    eligibility: "누구나 (K-MOOC 회원)",
    url: "https://www.kmooc.kr/view/course/detail/21409"
  },
  {
    platform: EDU_PLATFORM.KMOOC,
    title: "생성형 AI 기반 통합형 마케팅 실무 과정",
    org: "인하공업전문대학",
    instructor: "봉미희 외 3명",
    category: EDU_CATEGORY.MARKETING,
    format: EDU_FORMAT.ONLINE,
    cost: EDU_COST.FREE,
    price: 0,
    selfPay: 0,
    costNote: "무료 · 이수증 발급",
    period: "2026.06.01 ~ 2026.12.21",
    duration: null,
    eligibility: "누구나 (K-MOOC 회원)",
    url: "https://www.kmooc.kr/view/course/detail/19878"
  },
  {
    platform: EDU_PLATFORM.KMOOC,
    title: "디지털 마케팅 자동화 구축 및 성과 분석",
    org: "부산디지털대학교",
    instructor: "노윤홍 외 1명",
    category: EDU_CATEGORY.MARKETING,
    format: EDU_FORMAT.ONLINE,
    cost: EDU_COST.FREE,
    price: 0,
    selfPay: 0,
    costNote: "무료 · 이수증 발급",
    period: "2026.06.08 ~ 2026.12.31",
    duration: null,
    eligibility: "누구나 (K-MOOC 회원)",
    url: "https://www.kmooc.kr/view/course/detail/20005"
  },
  {
    platform: EDU_PLATFORM.KMOOC,
    title: "AID+ 마케팅 핵심 : ‘생성형 AI’와 업무 함께하기",
    org: "한성대학교",
    instructor: "차문경 외 2명",
    category: EDU_CATEGORY.MARKETING,
    format: EDU_FORMAT.ONLINE,
    cost: EDU_COST.FREE,
    price: 0,
    selfPay: 0,
    costNote: "무료 · 이수증 발급",
    period: "2026.09.01 ~ 2027.01.17",
    duration: null,
    eligibility: "누구나 (K-MOOC 회원)",
    url: "https://www.kmooc.kr/view/course/detail/21083"
  },
  {
    platform: EDU_PLATFORM.KMOOC,
    title: "AID+ 마케팅 마스터 : ‘AI 에이전트’와 마케팅 자동화하기",
    org: "한성대학교",
    instructor: "차문경 외 2명",
    category: EDU_CATEGORY.MARKETING,
    format: EDU_FORMAT.ONLINE,
    cost: EDU_COST.FREE,
    price: 0,
    selfPay: 0,
    costNote: "무료 · 이수증 발급",
    period: "2026.09.01 ~ 2027.01.17",
    duration: null,
    eligibility: "누구나 (K-MOOC 회원)",
    url: "https://www.kmooc.kr/view/course/detail/21085"
  },
  {
    platform: EDU_PLATFORM.KMOOC,
    title: "AI 시대 소상공인 데이터 분석",
    org: "전주대학교(AID)",
    instructor: "송해근",
    category: EDU_CATEGORY.DATA,
    format: EDU_FORMAT.ONLINE,
    cost: EDU_COST.FREE,
    price: 0,
    selfPay: 0,
    costNote: "무료 · 이수증 발급",
    period: "2026.11.02 ~ 2026.12.31",
    duration: null,
    eligibility: "누구나 (K-MOOC 회원)",
    url: "https://www.kmooc.kr/view/course/detail/21400"
  },
  {
    platform: EDU_PLATFORM.KMOOC,
    title: "비즈니스 자동화(RPA)와 GeoAI: 지능형 데이터 분석",
    org: "서울디지털대학교",
    instructor: "서동조",
    category: EDU_CATEGORY.DATA,
    format: EDU_FORMAT.ONLINE,
    cost: EDU_COST.FREE,
    price: 0,
    selfPay: 0,
    costNote: "무료 · 이수증 발급",
    period: "2026.10.02 ~ 2027.02.21",
    duration: null,
    eligibility: "누구나 (K-MOOC 회원)",
    url: "https://www.kmooc.kr/view/course/detail/20731"
  },
  {
    platform: EDU_PLATFORM.KMOOC,
    title: "SQL 정형 데이터 분석",
    org: "고려사이버대학교(매치업)",
    instructor: "이건길",
    category: EDU_CATEGORY.DATA,
    format: EDU_FORMAT.ONLINE,
    cost: EDU_COST.FREE,
    price: 0,
    selfPay: 0,
    costNote: "무료 · 이수증 발급",
    period: "2026.06.15 ~ 2026.12.13",
    duration: null,
    eligibility: "누구나 (K-MOOC 회원)",
    url: "https://www.kmooc.kr/view/course/detail/19896"
  },
  {
    platform: EDU_PLATFORM.KMOOC,
    title: "머신러닝 빅데이터 분석",
    org: "고려사이버대학교(매치업)",
    instructor: "김민철",
    category: EDU_CATEGORY.DATA,
    format: EDU_FORMAT.ONLINE,
    cost: EDU_COST.FREE,
    price: 0,
    selfPay: 0,
    costNote: "무료 · 이수증 발급",
    period: "2026.05.04 ~ 2026.12.13",
    duration: null,
    eligibility: "누구나 (K-MOOC 회원)",
    url: "https://www.kmooc.kr/view/course/detail/19895"
  },
  {
    platform: EDU_PLATFORM.KMOOC,
    title: "데이터 분석 기반의 브랜드 전략 수립",
    org: "부산디지털대학교",
    instructor: "김재정 외 1명",
    category: EDU_CATEGORY.MARKETING,
    format: EDU_FORMAT.ONLINE,
    cost: EDU_COST.FREE,
    price: 0,
    selfPay: 0,
    costNote: "무료 · 이수증 발급",
    period: "2026.06.08 ~ 2026.12.31",
    duration: null,
    eligibility: "누구나 (K-MOOC 회원)",
    url: "https://www.kmooc.kr/view/course/detail/20003"
  },
  {
    platform: EDU_PLATFORM.KMOOC,
    title: "K-뷰티 마케팅",
    org: "대구한의대학교",
    instructor: "강현재 외 3명",
    category: EDU_CATEGORY.BEAUTY,
    format: EDU_FORMAT.ONLINE,
    cost: EDU_COST.FREE,
    price: 0,
    selfPay: 0,
    costNote: "무료 · 이수증 발급",
    period: "2026.07.17 ~ 2026.12.08",
    duration: null,
    eligibility: "누구나 (K-MOOC 회원)",
    url: "https://www.kmooc.kr/view/course/detail/20244"
  },
  {
    platform: EDU_PLATFORM.KMOOC,
    title: "누구나 할 수 있는 인공지능 데이터 분석",
    org: "한양대학교(ERICA)",
    instructor: "윤종완",
    category: EDU_CATEGORY.DATA,
    format: EDU_FORMAT.ONLINE,
    cost: EDU_COST.FREE,
    price: 0,
    selfPay: 0,
    costNote: "무료 · 이수증 발급",
    period: "2026.09.01 ~ 2026.12.21",
    duration: null,
    eligibility: "누구나 (K-MOOC 회원)",
    url: "https://www.kmooc.kr/view/course/detail/20140"
  },

  /* ---------------- GSEEK (무료 온라인·화상) ---------------- */
  {
    platform: EDU_PLATFORM.GSEEK,
    title: "일하는 방식, 생성형 AI로 갈아탔습니다",
    org: "꿈날개",
    instructor: "서판규",
    category: EDU_CATEGORY.DATA,
    format: EDU_FORMAT.ONLINE,
    cost: EDU_COST.FREE,
    price: 0,
    selfPay: 0,
    costNote: "무료 · 10차시(3시간 3분)",
    period: "신청일로부터 30일",
    duration: "3시간 3분",
    eligibility: "누구나 (비회원 시청 가능 · 수료증은 회원)",
    url: "https://www.gseek.kr/user/course/online/view?ref=digital_57955"
  },
  {
    platform: EDU_PLATFORM.GSEEK,
    title: "[오늘부터 정시퇴근] 엑셀 실무 데이터 분석",
    org: "GSEEK",
    instructor: "김철",
    category: EDU_CATEGORY.DATA,
    format: EDU_FORMAT.ONLINE,
    cost: EDU_COST.FREE,
    price: 0,
    selfPay: 0,
    costNote: "무료 · 16차시(7시간 30분)",
    period: "신청일로부터 60일",
    duration: "7시간 30분",
    eligibility: "누구나 (비회원 시청 가능 · 수료증은 회원)",
    url: "https://www.gseek.kr/user/course/online/view?ref=it-skills_57104"
  },
  {
    platform: EDU_PLATFORM.GSEEK,
    title: "왕초보를 위한 온라인 쇼핑몰 창업",
    org: "AI디지털배움터",
    instructor: null,
    category: EDU_CATEGORY.COMMERCE,
    format: EDU_FORMAT.ONLINE,
    cost: EDU_COST.FREE,
    price: 0,
    selfPay: 0,
    costNote: "무료 · 1차시(15분)",
    period: "신청일로부터 30일",
    duration: "15분",
    eligibility: "누구나 (비회원 시청 가능 · 수료증은 회원)",
    url: "https://www.gseek.kr/user/course/online/view?ref=career_7433"
  },
  {
    platform: EDU_PLATFORM.GSEEK,
    title: "데이터로 일하는 일잘러 PWR 스킬",
    org: "GSEEK",
    instructor: "강양석",
    category: EDU_CATEGORY.DATA,
    format: EDU_FORMAT.ONLINE,
    cost: EDU_COST.FREE,
    price: 0,
    selfPay: 0,
    costNote: "무료 · 12차시(5시간 25분)",
    period: "신청일로부터 30일",
    duration: "5시간 25분",
    eligibility: "누구나 (비회원 시청 가능 · 수료증은 회원)",
    url: "https://www.gseek.kr/user/course/online/view?ref=competency_51952"
  },
  {
    platform: EDU_PLATFORM.GSEEK,
    title: "AI와 함께 완성하는 콘텐츠 마케팅 실전",
    org: "경기도 지식(특강)",
    instructor: "김세진",
    category: EDU_CATEGORY.MARKETING,
    format: EDU_FORMAT.LIVE,
    cost: EDU_COST.FREE,
    price: 0,
    selfPay: 0,
    costNote: "무료 · 화상 특강 (정원 200명, 대기접수)",
    period: "2026.12.14 19:30~21:00",
    duration: "1시간 30분",
    eligibility: "누구나 (ZOOM 설치 필요 · 다시보기 없음)",
    url: "https://www.gseek.kr/user/course/video/view?s_sbjct_sn=65251&s_sbjct_cycl_sn=1"
  },

  /* ---------------- 고용24 (국비) ---------------- */
  {
    platform: EDU_PLATFORM.WORK24,
    title: "심화_심층 데이터 분석을 통한 서비스 솔루션 개발자 과정",
    org: "휴먼AI교육센터",
    instructor: null,
    category: EDU_CATEGORY.DATA,
    format: EDU_FORMAT.OFFLINE,
    cost: EDU_COST.GOV,
    price: 5097490,
    selfPay: 300000,
    costNote: "훈련비 5,097,490원 · 본인부담 300,000원 (KDT 단기심화)",
    period: "2026-12-04 ~ 2027-02-05",
    duration: "44일 · 349시간",
    eligibility: "내일배움카드 필요 · KDT 유효기간 내 1회",
    region: "충남 천안",
    url: work24Url("심층 데이터 분석 서비스 솔루션")
  },
  {
    platform: EDU_PLATFORM.WORK24,
    title: "심화_인공지능(AI) 서비스 기반 웹 개발자 심화 프로젝트",
    org: "휴먼AI교육센터",
    instructor: null,
    category: EDU_CATEGORY.DATA,
    format: EDU_FORMAT.OFFLINE,
    cost: EDU_COST.GOV,
    price: 4966040,
    selfPay: 300000,
    costNote: "훈련비 4,966,040원 · 본인부담 300,000원 (KDT 단기심화)",
    period: "2026-12-05 ~ 2027-01-16",
    duration: "43일 · 340시간",
    eligibility: "내일배움카드 필요 · KDT 유효기간 내 1회",
    region: "경기 수원",
    url: work24Url("인공지능 웹 개발자 심화 프로젝트")
  },
  {
    platform: EDU_PLATFORM.WORK24,
    title: "심화_생성형 AI활용 인재양성과정 (조별멘토)",
    org: "하이미디어아카데미",
    instructor: null,
    category: EDU_CATEGORY.DATA,
    format: EDU_FORMAT.OFFLINE,
    cost: EDU_COST.GOV,
    price: 5097490,
    selfPay: 300000,
    costNote: "훈련비 5,097,490원 · 본인부담 300,000원 (KDT 단기심화)",
    period: "2026-12-14 ~ 2027-02-16",
    duration: "44일 · 349시간",
    eligibility: "내일배움카드 필요 · KDT 유효기간 내 1회",
    region: "서울 강남",
    url: work24Url("생성형 AI활용 인재양성과정")
  },
  {
    platform: EDU_PLATFORM.WORK24,
    title: "AI 심화 캠프",
    org: "패스트캠퍼스강남학원",
    instructor: null,
    category: EDU_CATEGORY.DATA,
    format: EDU_FORMAT.OFFLINE,
    cost: EDU_COST.GOV,
    price: 5082880,
    selfPay: 300000,
    costNote: "훈련비 5,082,880원 · 본인부담 300,000원 (KDT 단기심화)",
    period: "2026-12-28 ~ 2027-05-08",
    duration: "88일 · 348시간",
    eligibility: "내일배움카드 필요 · KDT 유효기간 내 1회",
    region: "서울 강남",
    url: work24Url("AI 심화 캠프")
  },
  {
    platform: EDU_PLATFORM.WORK24,
    title: "(산대특) AI 활용 K-뷰티 디지털 콘텐츠 제작 실무",
    org: "그린컴퓨터아카데미 신촌",
    instructor: null,
    category: EDU_CATEGORY.BEAUTY,
    format: EDU_FORMAT.OFFLINE,
    cost: EDU_COST.GOV,
    price: 748800,
    selfPay: 74880,
    costNote: "훈련비 748,800원 · 본인부담 74,880원 (산업구조변화대응)",
    period: "2026-12-07 ~ 2027-01-11",
    duration: "24일 · 120시간",
    eligibility: "내일배움카드 필요 · 140시간 미만",
    region: "서울 마포",
    url: work24Url("AI 활용 K-뷰티 디지털 콘텐츠")
  },
  {
    platform: EDU_PLATFORM.WORK24,
    title: "기초부터 쇼핑몰 상세페이지 제작 (포토·일러 + 카페24)",
    org: "아이티컴퓨터학원",
    instructor: null,
    category: EDU_CATEGORY.COMMERCE,
    format: EDU_FORMAT.OFFLINE,
    cost: EDU_COST.GOV,
    price: 786800,
    selfPay: 354060,
    costNote: "훈련비 786,800원 · 본인부담 354,060원 (구직자 과정)",
    period: "2026-12-04 ~ 2027-01-14",
    duration: "28일 · 140시간",
    eligibility: "국민내일배움카드(구직자) · 재직자도 수강 가능",
    region: "서울 영등포",
    url: work24Url("쇼핑몰 상세페이지 제작")
  },
  {
    platform: EDU_PLATFORM.WORK24,
    title: "쇼핑몰 스마트스토어(네이버스토어, 오픈마켓) 제작",
    org: "동성인재개발교육원",
    instructor: null,
    category: EDU_CATEGORY.COMMERCE,
    format: EDU_FORMAT.OFFLINE,
    cost: EDU_COST.GOV,
    price: 561600,
    selfPay: 252720,
    costNote: "훈련비 561,600원 · 본인부담 252,720원",
    period: "2026-12-04 ~ 2027-01-07",
    duration: "23일 · 90시간",
    eligibility: "내일배움카드(재직자) · 구직자도 수강 가능",
    region: "부산 부산진구",
    url: work24Url("쇼핑몰 스마트스토어 제작")
  },
  {
    platform: EDU_PLATFORM.WORK24,
    title: "『UI/UX』 디자이너의 필수! 피그마(Figma) 디자인실무",
    org: "인천 그린컴퓨터아카데미",
    instructor: null,
    category: EDU_CATEGORY.CODING,
    format: EDU_FORMAT.OFFLINE,
    cost: EDU_COST.GOV,
    price: 224640,
    selfPay: 101090,
    costNote: "훈련비 224,640원 · 본인부담 101,090원",
    period: "2026-12-04 ~ 2027-01-04",
    duration: "12일 · 36시간",
    eligibility: "내일배움카드(재직자) · 구직자도 수강 가능",
    region: "인천 부평",
    url: work24Url("피그마 디자인실무")
  },
  {
    platform: EDU_PLATFORM.WORK24,
    title: "『웹코딩』 웹퍼블리셔(제이쿼리, 자바스크립트) 코딩 향상과정",
    org: "인천 그린컴퓨터아카데미",
    instructor: null,
    category: EDU_CATEGORY.CODING,
    format: EDU_FORMAT.OFFLINE,
    cost: EDU_COST.GOV,
    price: 258180,
    selfPay: 64550,
    costNote: "훈련비 258,180원 · 본인부담 64,550원",
    period: "2026-12-04 ~ 2027-01-06",
    duration: "13일 · 39시간",
    eligibility: "내일배움카드(재직자) · 구직자도 수강 가능",
    region: "인천 부평",
    url: work24Url("웹퍼블리셔 코딩 향상과정")
  },
  {
    platform: EDU_PLATFORM.WORK24,
    title: "[완전정복] 패킷 트레이서를 활용한 네트워크 관리와 보안",
    org: "라인원격평생교육원",
    instructor: null,
    category: EDU_CATEGORY.CODING,
    format: EDU_FORMAT.ONLINE,
    cost: EDU_COST.GOV,
    price: 460000,
    selfPay: 46000,
    costNote: "훈련비 460,000원 · 본인부담 46,000원 (K-디지털 기초역량)",
    period: "2026-12-09 ~ 2027-01-07",
    duration: "30일 · 49시간",
    eligibility: "K-크레딧 계좌(50만원) 사용 가능",
    region: null,
    url: work24Url("패킷 트레이서 네트워크 보안")
  },
  {
    platform: EDU_PLATFORM.WORK24,
    title: "Algorithm Problem Solving : Part 2",
    org: "(주)알파코",
    instructor: null,
    category: EDU_CATEGORY.CODING,
    format: EDU_FORMAT.ONLINE,
    cost: EDU_COST.GOV,
    price: 499000,
    selfPay: 49900,
    costNote: "훈련비 499,000원 · 본인부담 49,900원 (K-디지털 기초역량)",
    period: "2026-12-10 ~ 2027-01-09",
    duration: "30일 · 12시간",
    eligibility: "K-크레딧 계좌(50만원) 사용 가능",
    region: null,
    url: work24Url("Algorithm Problem Solving")
  }
];

function slug(value) {
  let hash = 0x811c9dc5;
  const source = String(value ?? "");
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/** 강의 한 건 정규화 — 필수값이 없거나 http(s) 주소가 아니면 null. */
export function normalizeCourse(raw) {
  if (!isObject(raw)) return null;
  const title = text(raw.title);
  const platform = Object.values(EDU_PLATFORM).includes(raw.platform) ? raw.platform : null;
  const category = text(raw.category);
  const cost = Object.values(EDU_COST).includes(raw.cost) ? raw.cost : null;
  const format = Object.values(EDU_FORMAT).includes(raw.format) ? raw.format : EDU_FORMAT.ONLINE;
  const url = text(raw.url);
  if (!title || !platform || !category || !cost || !url) return null;
  if (!/^https:\/\//.test(url)) return null;
  const price = money(raw.price) ?? 0;
  const selfPay = money(raw.selfPay) ?? 0;
  if (cost === EDU_COST.FREE && (price > 0 || selfPay > 0)) return null;
  if (selfPay > price) return null;
  const id = text(raw.id) ?? `${platform}-${slug(`${title}|${url}`)}`;
  return Object.freeze({
    id,
    platform,
    platformLabel: EDU_PLATFORM_LABEL[platform],
    title,
    org: text(raw.org),
    instructor: text(raw.instructor),
    category,
    format,
    formatLabel: EDU_FORMAT_LABEL[format],
    cost,
    costLabel: cost === EDU_COST.FREE ? "완전 무료" : "국비지원",
    price,
    selfPay,
    costNote: text(raw.costNote),
    period: text(raw.period),
    duration: text(raw.duration),
    eligibility: text(raw.eligibility),
    region: text(raw.region),
    url,
    source: EDU_PLATFORM_LABEL[platform],
    checkedAt: VERIFIED_AT
  });
}

/** 제도 한 건 정규화 — 이름·요약·링크가 없으면 null. */
export function normalizeProgram(raw) {
  if (!isObject(raw)) return null;
  const name = text(raw.name);
  const url = text(raw.url);
  if (!name || !url || !/^https:\/\//.test(url)) return null;
  const list = value => (Array.isArray(value) ? value.map(text).filter(Boolean) : []);
  return Object.freeze({
    id: text(raw.id) ?? slug(name),
    name,
    provider: text(raw.provider),
    summary: text(raw.summary),
    support: Object.freeze(list(raw.support)),
    eligibility: text(raw.eligibility),
    steps: Object.freeze(list(raw.steps)),
    url,
    urlLabel: text(raw.urlLabel) ?? name,
    note: text(raw.note),
    checkedAt: text(raw.checkedAt) ?? VERIFIED_AT
  });
}

/**
 * 카탈로그 묶음 — 화면이 쓰는 최종 값.
 * courses·programs 를 넘기지 않으면 위 기본 목록을 씁니다.
 */
export function buildEducationCatalog({ courses = RAW_COURSES, programs = EDUCATION_PROGRAMS } = {}) {
  const errors = [];
  const normalizedCourses = [];
  const seen = new Set();
  (Array.isArray(courses) ? courses : []).forEach((raw, index) => {
    const course = normalizeCourse(raw);
    if (!course) {
      errors.push({ code: "COURSE_INVALID", path: `$.courses[${index}]`, detail: raw?.title ?? null });
      return;
    }
    if (seen.has(course.id)) {
      errors.push({ code: "COURSE_DUPLICATE", path: `$.courses[${index}]`, detail: course.id });
      return;
    }
    seen.add(course.id);
    normalizedCourses.push(course);
  });

  const normalizedPrograms = [];
  (Array.isArray(programs) ? programs : []).forEach((raw, index) => {
    const program = normalizeProgram(raw);
    if (!program) {
      errors.push({ code: "PROGRAM_INVALID", path: `$.programs[${index}]`, detail: raw?.name ?? null });
      return;
    }
    normalizedPrograms.push(program);
  });

  const byCategory = {};
  for (const category of EDU_CATEGORY_ORDER) byCategory[category] = 0;
  for (const course of normalizedCourses) byCategory[course.category] = (byCategory[course.category] ?? 0) + 1;

  const byPlatform = {};
  for (const platform of Object.values(EDU_PLATFORM)) byPlatform[platform] = 0;
  for (const course of normalizedCourses) byPlatform[course.platform] += 1;

  const free = normalizedCourses.filter(course => course.cost === EDU_COST.FREE).length;
  const gov = normalizedCourses.filter(course => course.cost === EDU_COST.GOV).length;
  const online = normalizedCourses.filter(course => course.format !== EDU_FORMAT.OFFLINE).length;

  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    verifiedAt: VERIFIED_AT,
    courses: Object.freeze(normalizedCourses),
    programs: Object.freeze(normalizedPrograms),
    totals: Object.freeze({
      courses: normalizedCourses.length,
      programs: normalizedPrograms.length,
      free,
      gov,
      online,
      offline: normalizedCourses.length - online,
      byCategory: Object.freeze(byCategory),
      byPlatform: Object.freeze(byPlatform)
    }),
    sources: Object.freeze([
      Object.freeze({ id: "work24", name: "고용24", url: "https://www.work24.go.kr", checkedAt: VERIFIED_AT }),
      Object.freeze({ id: "kmooc", name: "K-MOOC", url: "https://www.kmooc.kr", checkedAt: VERIFIED_AT }),
      Object.freeze({ id: "gseek", name: "GSEEK", url: "https://www.gseek.kr", checkedAt: VERIFIED_AT })
    ]),
    errors: Object.freeze(errors)
  });
}

/** 분야·플랫폼·비용·형태·검색어로 거르기. 값이 없으면 전체. */
export function filterCourses(catalog, filters = {}) {
  const list = Array.isArray(catalog?.courses) ? catalog.courses : [];
  const needle = String(filters.query ?? "").trim().toLowerCase();
  return list.filter(course => {
    if (filters.category && course.category !== filters.category) return false;
    if (filters.platform && course.platform !== filters.platform) return false;
    if (filters.cost && course.cost !== filters.cost) return false;
    if (filters.format && course.format !== filters.format) return false;
    if (!needle) return true;
    return [course.title, course.org, course.category, course.costNote, course.region]
      .filter(Boolean)
      .some(value => String(value).toLowerCase().includes(needle));
  });
}

/**
 * 공개 투영 — 제목·기관 없이 개수만.
 * 공개 저장소 화면에서 개인 카탈로그로 오해되지 않도록 counts 만 내보냅니다.
 */
export function buildEducationPublicView(catalog) {
  const totals = catalog?.totals ?? null;
  if (!totals) {
    return Object.freeze({ schemaVersion: SCHEMA_VERSION, state: "NOT_CONNECTED", totals: null, valuesExposed: false });
  }
  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    state: totals.courses > 0 ? "OK" : "EMPTY",
    verifiedAt: catalog.verifiedAt ?? null,
    totals: Object.freeze({
      courses: totals.courses,
      programs: totals.programs,
      free: totals.free,
      gov: totals.gov
    }),
    valuesExposed: false
  });
}

export const COURSE_COUNT = RAW_COURSES.length;
export const PROGRAM_COUNT = EDUCATION_PROGRAMS.length;
