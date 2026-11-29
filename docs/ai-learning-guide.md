# AI 학습노트 → AI Learning Hub 통합 안내

`ai-study.html` 은 **2026-11-29 통합**으로 별도 페이지를 없앴습니다. 학습자료·학습 상태·실무 적용 기록은
`index.html` 상단 탭 **`📚 AI Learning Hub`** (`https://xsangraalx.github.io/pickle-office/#learning`) 한 곳에서 관리합니다.

## 1. 이 주소로 들어오면

- `ai-study.html` 은 `index.html#learning` 으로 **자동 이동**하는 안내 페이지만 남깁니다(북마크 보존).
- 안내 페이지에는 `📚 AI Learning Hub 열기` · `📊 비서현황` · `💬 실시간 지시` 바로가기만 있습니다.
- 예전 페이지의 `localStorage` 수강 완료 체크(`pickle-office.ai-study.done.v1`)는 더 이상 쓰지 않습니다.

## 2. 옮겨진 자료 11건

무료로 볼 수 있는 AI 학습자료 11건을 RTDB `/learningHub/items` 로 옮겼습니다(중복 URL·제목 없이 등록).

| 분야 | 제목 | 형태 | 링크 |
| --- | --- | --- | --- |
| 도구 | Claude Academy — Claude 101 | Anthropic 공식 무료 코스 | https://academy.claude.com/courses/claude-101 |
| 숏폼 | 2026 클로드 올인원 무료 강의 · AI 업무자동화 20분 총정리 | 유튜브 (약 20분) | https://www.youtube.com/watch?v=58YFu8s2I8w |
| 숏폼 | AI 초보자를 위한 클로드 사용법 · 2026 최신 가이드 | 유튜브 | https://www.youtube.com/watch?v=joRMS911Nc4 |
| 도구 | Anthropic 공식 프롬프트 엔지니어링 튜토리얼 | GitHub · 실습형 9챕터 | https://github.com/anthropics/courses/blob/HEAD/prompt_engineering_interactive_tutorial/README.md |
| 숏폼 | 생활코딩 — GitHub.com 입문 수업 | 유튜브 (1시간 내) | https://www.youtube.com/watch?v=tocFib6Ytls |
| 숏폼 | 얄코의 제대로 파는 Git & GitHub (무료 파트) | 유튜브 | https://www.youtube.com/watch?v=0TEPC1UDGM0 |
| 도구 | GitHub Skills — Introduction to GitHub | GitHub 공식 실습 (1시간 내) | https://github.com/skills/introduction-to-github |
| 도구 | GitHub Learn — Introduction to GitHub | GitHub 공식 코스 (약 92분) | https://learn.github.com/courses/introductiontoGitHub |
| 자동화 | 클로드코드 풀코스 (2시간 풀버전) | 유튜브 (약 2시간) | https://www.youtube.com/watch?v=DDAKFq7zplY |
| 자동화 | 초보자를 위한 클로드코드 바이브코딩 풀코스 | 유튜브 | https://www.youtube.com/watch?v=5MOjn8V84i8 |
| 자동화 | Claude Academy — Building with the Claude API | Anthropic 공식 무료 코스 | https://academy.claude.com/courses/building-with-the-claude-api |

- 우선순위는 예전 페이지의 **권장 학습 순서**(① Claude 101 → ② 생활코딩 GitHub 입문 → ③ 클로드코드 풀코스)를
  그대로 `높음` 으로 두고, 실전·심화 자료는 `보통`·`낮음` 으로 정리했습니다.
- 등록자 `뭉치`, 등록일 `2026-11-29`, 상태 `미시청` 으로 시작합니다.

## 2-1. 국가 운영 무료 · 국비 단기 과정 5건 (2026-11-29 추가)

`#chat` 요청("국비과정 단기간짜리라던지 국가에서 운영하는 AI 학습 사이트 있으면 조사해서 이것도 아카이빙해줘")으로
5건을 같은 `/learningHub/items` 에 분야 **`국가·국비`** 로 등록했습니다(등록자 `포로리`, 상태 `미시청`, 2026-11-29).
등록 전 5개 주소 모두 HTTP 200 과 운영 기관 안내를 확인했습니다.

| 비용 구분 | 제목 | 운영 | 수강 조건 | 링크 |
| --- | --- | --- | --- | --- |
| 완전 무료 | STEP — 전 국민 무료 AI 직업훈련 | 고용노동부 · 한국기술교육대 온라인평생교육원 | 내일배움카드 불필요 · 회원가입 후 무료 | https://www.step.or.kr |
| 완전 무료 | EBS AI이솦 — 전 국민 AI·SW 학습 플랫폼 | EBS (과학기술정보통신부 예산 지원) | 무료 회원가입 후 무료 | https://www.ebsai.co.kr |
| 완전 무료 | K-MOOC — 대학·기관 AI 공개강좌 | 교육부 · 국가평생교육진흥원 | 수강 무료 · 이수증은 강좌별 이수 기준 충족 시 | https://www.kmooc.kr |
| **국비지원** | 고용24 K-디지털 기초역량훈련 — Pre-AI 캠퍼스 | 고용노동부 · 한국기술교육대 직업능력심사평가원 | **국민내일배움카드 필요** · 정부 90% + 자부담 10% | https://www.work24.go.kr/cm/c/f/1100/selecSystInfo.do?systId=SI00000356 |
| 완전 무료 | NIA 나라배움터 — 공공 온라인 AI 직무 강좌 | 한국지능정보사회진흥원 | 회원가입 후 무료 | https://nia.nhi.go.kr |

- **STEP**: AI 기초역량 7개 + 산업별 AI+X 17개 등 **24개 AI 과정** 포함, 약 2,500개 직업훈련 콘텐츠를 전 국민 무료로 제공.
  전 과정 수어 통역 제공. (고용노동부 보도자료 2026-07-27)
- **EBS AI이솦**: 2026-11-26 정식 오픈. ChatGPT·Gemini·Claude·EXAONE·Solar **5종 생성형 AI를 한곳에서 무료 실습**,
  유아~시니어 6개 대상·3단계 수준별 AI·SW 강좌. 강좌 콘텐츠는 연말까지 순차 탑재. 구 주소 `www.ebssw.kr` 은
  2026-11-25 18:00 종료 후 `www.ebsai.co.kr` 로 리다이렉트되므로 **새 주소**를 씁니다.
- **K-MOOC**: 대학·공공기관 AI 강좌를 무료 수강, 이수 기준을 통과하면 국가평생교육진흥원장·대학 총장 명의 이수증.
  기업 협업 단기 직무 인증 과정 **매치업(Match業)** 도 이곳에서 수강하고 대표기업 직무능력인증서를 받습니다.
- **고용24 K-디지털 기초역량훈련(KDC)**: 국민내일배움카드 발급자에게 기본 지원한도(5년 300~500만 원)와 **별도로
  50만 원(1년)** 이 추가 지원됩니다. 100% 온라인, 30~40시간 안팎의 비전공자용 AI 입문 과정(Pre-AI 캠퍼스 23개)을
  **정부 90% · 본인부담 10%(약 5만 원 내외)** 로 수강합니다. 실제 결제는 카드에서 자부담 10%만 차감됩니다.
- **NIA 나라배움터**: 'AI를 활용한 데이터 수집·시각화·챗봇 실습' 등 공공 온라인 AI·SW 직무 강좌.

### 무료(0원)와 국비지원은 다릅니다

- **완전 무료** = 내일배움카드 없이 누구나 가입해 0원으로 듣는 과정(STEP · EBS AI이솦 · K-MOOC · NIA 나라배움터).
- **국비지원** = **국민내일배움카드가 있어야** 신청되는 과정(고용24 KDC). 정부가 90%를 내도 **본인부담 10%는 실제로 결제**되며,
  실업자는 구직 등록이, 재직자도 카드 발급이 먼저 필요합니다. 100% 원격 과정이라 훈련장려금(교통비·식비)은 지급되지 않습니다.
- 화면에서는 카드·상세의 **`완전 무료` / `국비지원` 배지**와 상세 패널 **‘수강 조건 · 비용’** 항목으로 구분합니다.
  데이터 필드는 `cost`(`무료` · `국비`)와 `costNote`(조건 설명)입니다.

## 2-2. 유튜브 AI 강의 6건 · 지식채널 5건 (2026-11-30 추가)

`#chat` 요청(`-P7c6AwJX5FSKiiT3xim` "AI관련 강의를 유튜브에서 더 끌어와줘. 그리고 어떤 AI인지 구분이 필요할 거 같아")으로
같은 `/learningHub/items` 에 11건을 등록했습니다(등록자 `포로리`, 상태 `미시청`, 2026-11-30).
7개 영상은 **HTTP 200 + YouTube oembed 제목·채널**을 확인했고, 5개 채널은 **핸들 페이지 200 + 채널명**을 확인했습니다.
그래서 카드마다 **어떤 AI 인지**(`aiTool`) 배지가 붙고, 목록 위 **`AI` 필터**로 AI별로 볼 수 있습니다(분야 필터와 함께 걸 수 있음).

| AI(`aiTool`) | 분야 | 제목 | 채널 | 소요 | 링크 |
| --- | --- | --- | --- | --- | --- |
| Claude | 도구 | 2026 클로드(Claude) 사용법 30분 총정리 | AI 겸임교수 이종범 | 30분 | https://www.youtube.com/watch?v=WCgHcAjiY1s |
| Claude | 도구 | Claude 완전 정복 1강 · 초급~고급 한 번에 끝내기 | 대직장인DNA | — | https://www.youtube.com/watch?v=sD_FKDZWlvg |
| ChatGPT | 도구 | 2026년 챗GPT 30분 올인원 강의 | 쫑봇 | 30분 | https://www.youtube.com/watch?v=mDNUQq2OnOA |
| Gemini | 도구 | [통합본 1시간] 제미나이 AI 실무 활용 (캔버스·구글독스·잼스·PPT) | 온선 | 60분 | https://www.youtube.com/watch?v=BL1RC7Hlj1A |
| AI 비교·종합 | 도구 | (1부) 챗GPT vs 제미나이 vs 클로드, AI 승자 (김덕진 겸임교수) | 언더스탠딩 | — | https://www.youtube.com/watch?v=bSHLtglLbJA |
| AI 비교·종합 | 도구 | ChatGPT·Gemini·Claude 뭘 써야 할까? AI 실전 완전 정복 | 5MinBiz | — | https://www.youtube.com/watch?v=8yfHUoDCaLg |

요청에 있던 `클로드코드 풀코스 (2시간 풀버전)`(`DDAKFq7zplY`)는 **이미 등록된 항목**이라 새로 만들지 않고 `aiTool: Claude` 만 채웠습니다.

### 지식채널 5곳 (분야·AI 모두 `지식채널`)

| 채널 | 다루는 것 | 구독자(확인일) | 링크 |
| --- | --- | --- | --- |
| 슈카월드 | 경제·시사·이슈 해설 | 약 144만 (2026-11-30) | https://www.youtube.com/@syukaworld |
| 안될과학 Unrealscience | 과학·기술·우주 교양 | 약 45만 (2026-11-30) | https://www.youtube.com/@Unrealscience |
| 조승연의 탐구생활 | 인문·역사·사회 탐구 | 약 195만 (2026-11-30) | https://www.youtube.com/@tamgu |
| 사물궁이 잡학지식 | 생활 속 과학·잡학 | 약 155만 (2026-11-30) | https://www.youtube.com/@%EC%82%AC%EB%AC%BC%EA%B6%81%EC%9D%B4 |
| 세바시 강연 | 인문·비즈니스·인사이트 강연 | 약 72만 (2026-11-30) | https://www.youtube.com/@sebasi15 |

- **핸들 정정 2건** — 요청서의 `@chosy` 는 **다른 이름의 빈 채널**로 리다이렉트되어(`Chosy`),
  `@samulgoongi` 도 빈 채널(`실험 영상 올리는 채널`)이었습니다. 200 이지만 원하는 채널이 아니어서,
  공식 핸들인 `@tamgu`(조승연의 탐구생활)와 `@사물궁이`(사물궁이 잡학지식)로 등록했습니다.
- 지식채널에는 소요 시간·난이도를 넣지 않습니다(채널 단위 자료).

## 3. 자료를 더할 때

1. AI Learning Hub 탭의 **`＋ 학습 추가`** 로 등록합니다(같은 URL·같은 제목은 막고, 비슷한 제목은 한 번 확인).
   이때 **수강 조건**(`완전 무료` / `국비지원`), **어떤 AI 인지**(`AI` 선택)와 비용 메모를 함께 고르면 카드에 배지로 표시됩니다.
2. 피클에게 `"AI 학습노트에 추가해 줘"` 라고 하면 같은 스키마로 등록합니다 — `docs/learning-hub.md` §2.
3. 원칙은 그대로입니다 — 2026-11-29 기준 **무료**로 볼 수 있는 자료, 원문에서 확인한 값만 적고, 확인하지 못한
   소요 시간·난이도는 비웁니다. 개인 메모·학습 기록은 공개 저장소에 두지 않습니다(전부 인증된 RTDB).
