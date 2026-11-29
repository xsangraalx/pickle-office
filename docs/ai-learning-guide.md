# AI 학습 노트 — 무료 AI 학습 리스트

`ai-study.html` 페이지의 계약 문서입니다.

- **공개 주소** — `https://xsangraalx.github.io/pickle-office/ai-study.html`
- **들어가는 곳** — `index.html` 상단 오른쪽 **`📚 AI 학습`** 링크, 페이지 상단 **`← 사무실 현황판으로`**
- **성격** — 로그인이 필요 없는 **공개 정적 페이지**. 개인정보·계정 정보·학습 기록을 서버에 두지 않습니다.
  (`index.html` 의 `📚 AI Learning Hub` 탭은 RTDB `/learningHub` 를 쓰는 **비공개** 학습 관리 화면으로, 이 페이지와 별개입니다.)

## 1. 무엇을 담았나

대표님이 `#chat` 에 남긴 요청 — "AI 관련해서 내가 학습할 수 있는 것, 클로드·깃허브는 기본이고 나와 유관한 것, 무료, 유튜브도 무관" — 에 맞춰
**무료로 볼 수 있는 자료 11개**를 3개 카테고리로 나눠 담았습니다.

| 번호 | 카테고리 | 제목 | 형태 | 링크 |
| --- | --- | --- | --- | --- |
| 1 | Claude 기초 · 업무 활용 | Claude Academy — Claude 101 | Anthropic 공식 무료 코스 | https://academy.claude.com/courses/claude-101 |
| 2 | Claude 기초 · 업무 활용 | 2026 클로드(Claude) 올인원 무료 강의｜AI 업무자동화 20분 총정리 | 유튜브 · 해피AI 이진규 (약 20분) | https://www.youtube.com/watch?v=58YFu8s2I8w |
| 3 | Claude 기초 · 업무 활용 | AI 초보자를 위한 클로드 사용법｜2026 최신 가이드 | 유튜브 · AI에 진심 | https://www.youtube.com/watch?v=joRMS911Nc4 |
| 4 | Claude 기초 · 업무 활용 | Anthropic 공식 프롬프트 엔지니어링 튜토리얼 | GitHub · 실습형 9챕터 | https://github.com/anthropics/courses/blob/HEAD/prompt_engineering_interactive_tutorial/README.md |
| 5 | GitHub · Git 입문 | 생활코딩 — GitHub.com 입문 수업 | 유튜브 · 생활코딩 (1시간 내) | https://www.youtube.com/watch?v=tocFib6Ytls |
| 6 | GitHub · Git 입문 | 얄코의 제대로 파는 Git & GitHub (무료 파트) | 유튜브 · 얄팍한 코딩사전 | https://www.youtube.com/watch?v=0TEPC1UDGM0 |
| 7 | GitHub · Git 입문 | GitHub Skills — Introduction to GitHub | GitHub 공식 실습 (1시간 내) | https://github.com/skills/introduction-to-github |
| 8 | GitHub · Git 입문 | GitHub Learn — Introduction to GitHub | GitHub 공식 코스 (약 92분) | https://learn.github.com/courses/introductiontoGitHub |
| 9 | 업무 자동화 · 바이브코딩 실전 | [2시간 풀버전] 클로드코드 풀코스 — AI를 잘 쓰는 방법 | 유튜브 · 시현의 모험 (약 2시간) | https://www.youtube.com/watch?v=DDAKFq7zplY |
| 10 | 업무 자동화 · 바이브코딩 실전 | 초보자를 위한 클로드코드 바이브코딩 풀코스 | 유튜브 · 윤자동 | https://www.youtube.com/watch?v=5MOjn8V84i8 |
| 11 | 업무 자동화 · 바이브코딩 실전 | Claude Academy — Building with the Claude API | Anthropic 공식 무료 코스 | https://academy.claude.com/courses/building-with-the-claude-api |

### 권장 순서 (페이지 상단 안내)

1. **Claude 101** — 공식 코스로 기본 화면·프로젝트·아티팩트 감 잡기
2. **생활코딩 GitHub 입문** — 백업·공유가 무엇인지부터
3. **클로드코드 풀코스(2시간)** — 에이전트·스킬·MCP·Git·배포의 전체 구조

## 2. 화면 동작

- **카테고리 필터** — `전체 / 클로드 / 깃허브 / 자동화 실전` 칩. 선택한 카테고리만 보이고, 각 칩에 자료 개수가 붙습니다.
- **수강 완료 체크** — 카드 오른쪽 `완료` 체크박스. 체크하면 카드가 세이지 톤으로 바뀌고 번호 자리가 ✓ 로 바뀝니다.
- **진행률** — `n / 11 완료`, 퍼센트, 진행 바, 카테고리별 `클로드 n/4 · 깃허브 n/4 · 자동화 실전 n/3`.
- **진행 기록 지우기** — 확인 창을 거쳐 체크를 모두 해제합니다.

### 저장 위치

```
localStorage["pickle-office.ai-study.done.v1"] = ["claude-101", "opentutorials-github", ...]
```

- 값은 카드의 `data-id` 문자열 배열입니다. 브라우저에만 남고 **서버·RTDB·GitHub 로 전송하지 않습니다.**
- 기기를 바꾸면 진행률은 따라가지 않습니다(의도된 동작). 저장소를 못 쓰는 환경(사생활 보호 모드 등)에서는
  이번 화면에서만 체크가 유지됩니다.
- 링크를 눌러 원문을 여는 것만으로는 완료 처리되지 않습니다. **체크는 직접 눌렀을 때만** 저장됩니다.

## 3. 자료를 추가·수정할 때

1. `ai-study.html` 의 해당 카테고리 `.items` 안에 카드를 하나 더 넣습니다.
   - `data-cat` 은 `claude` · `github` · `auto` 중 하나, `data-id` 는 저장 키로 쓰이는 고유 문자열(영문·숫자·하이픈).
   - 체크박스의 `data-id` 와 카드의 `data-id` 를 **같은 값**으로 맞춥니다.
2. 개수를 바꿨다면 아래 세 곳을 함께 고칩니다.
   - 필터 칩의 `<span class="fc">` 숫자
   - 스크립트의 `var CATS = { claude: 4, github: 4, auto: 3 };` 와 `var total = 11;`
   - 카테고리 제목 옆 `n개`, 히어로의 `11개`
3. 카드에 적는 정보는 **원문에서 확인한 것만** 씁니다. 확인하지 못한 소요 시간·난이도·수료증 여부는 비워 둡니다.
4. 링크를 바꾸면 `curl -sL -o /dev/null -w "%{http_code}"` 로 200 응답을 확인한 뒤 커밋합니다.
5. 이 문서의 표와 권장 순서도 같이 고칩니다.

## 4. 지키는 선

- **무료 기준** — 2026-11-29 확인. 유료 전환·회원 전용으로 바뀌면 목록에서 빼거나 표시를 고칩니다.
- **개인정보 없음** — 공개 저장소이므로 대표님 개인 메모, 계정, 수강 기록, 회사 내부 수치를 넣지 않습니다.
- **기존 화면 무영향** — `index.html` 에서 바꾼 것은 상단 링크(`.top-link`, `ai-study.html`)와 그 CSS 한 줄뿐입니다.
  `#board` · `#chat` · `#learning` 뷰와 RTDB 인증·실시간 구독 코드는 손대지 않았습니다.
- **인증 없음** — 이 페이지는 Firebase·Google 로그인을 쓰지 않습니다. 정적 HTML + `localStorage` 만 씁니다.
