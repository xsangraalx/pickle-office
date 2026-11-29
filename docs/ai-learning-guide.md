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

## 3. 자료를 더할 때

1. AI Learning Hub 탭의 **`＋ 학습 추가`** 로 등록합니다(같은 URL·같은 제목은 막고, 비슷한 제목은 한 번 확인).
2. 피클에게 `"AI 학습노트에 추가해 줘"` 라고 하면 같은 스키마로 등록합니다 — `docs/learning-hub.md` §2.
3. 원칙은 그대로입니다 — 2026-11-29 기준 **무료**로 볼 수 있는 자료, 원문에서 확인한 값만 적고, 확인하지 못한
   소요 시간·난이도는 비웁니다. 개인 메모·학습 기록은 공개 저장소에 두지 않습니다(전부 인증된 RTDB).
