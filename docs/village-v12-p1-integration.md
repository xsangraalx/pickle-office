# VILLAGE-V1.2-P1 통합 기록 (P0 + P1 최종)

- 브랜치: `feature/village-final-integration`
- P0 완료본 `1841f3e` 위에 P1 `feature/village-v12-p1`(`caaf75e`)을 병합 → 병합 커밋 `1219b76`
- 통합: `js/village-final.src.js` → `js/village-final.js` 재번들(esbuild 0.28.2, ESM·minify)

## 1. 병합

| 항목 | 결과 |
| --- | --- |
| 충돌 | `.gitignore` 1건 — 두 브랜치의 만다라트 비공개 패턴을 **합집합**으로 남김(더 넓게 막는 쪽) |
| 나머지 | 자동 병합(전부 추가 파일) |
| P1 파일 | `modules/p1/**`(19) · `tests/p1/**`(12) · `integration/daily-ops/{education-center,trend-radar,freedom-simulator}.mjs` · `docs/` |

`modules/p1/*.mjs` 와 `integration/daily-ops/*` 는 번들에 정적으로 들어가므로 `preview-rc1/` 에는
**`modules/p1/p1.css` 한 파일만** 추가로 들어간다(코드·JSON 은 들어가지 않는다).

## 2. 화면 연결 — `bootstrapP1()`

`mountVillageFinal()` 이 1.2초 뒤 `loadPrivateData()` → `initP1()` 순서로 P1 을 붙인다.

| 연결 지점 | P1 섹션 |
| --- | --- |
| 본사 오피스 `hq` 패널 본문 | 사업 기회 · 의사결정 기록 · AI CEO 자문 |
| 수익관리센터 `revenue` 패널 본문 | 경제적 자유 |
| 러닝센터 `learning` 패널 본문 | 주제 검색 · 영상/요약 · 세컨드 브레인 |
| 자동화 스튜디오 `automation` 패널 본문 | 콘텐츠 트렌드 · 발행 후보 |
| Life House `lifehouse` 패널 본문 | 시간 가계부 · 비전보드 · 사주(소유자) · 건강 루틴(소유자) |
| 바닥 `brief` (`#tab-brief`) | 전략 자문 · 오늘의 운세(소유자 브리핑) |
| 바닥 `staff` (`#staffBody`) | 학습 → 업무지시(초안) |
| 바닥 `sns` (`#snsBody`) | 발행 후보 |
| 바닥 `life` (`#planner .pl-body`, 'Life Planner' 탭) | 시간 가계부 · 비전보드 · 사주 · 루틴 |

- 어댑터는 **하나**이고, 지금 열린 화면 안쪽으로 옮겨 붙는다(우선순위: 건물 패널 → 직원 → SNS → Life Planner → 브리핑).
- 패널이 `innerHTML` 로 다시 그려지면 `MutationObserver`(childList + hidden/class/style)와 마이크로태스크로 다시 붙는다.
- P1 스타일은 `village-s0.html` 의 `<link href="modules/p1/p1.css">` 한 줄로만 들어간다. **마크업·스크립트·로그인 로직은 화면 HTML 에 넣지 않았다.**
- 공식 `village.html`·`index.html` 은 건드리지 않았다.

## 3-1. 소유자 UID 연결 (2026-12-03 확정)

- **2026-12-03 대표님 확정: 소유자는 `xsangraalx` 단일 계정 1개**입니다. `poniq2027` 은 허용 업무 영역만 사용하며 소유자가 아닙니다.
- 소유자 판정은 **실제 로그인 세션의 Firebase UID 일치** 기준입니다(이메일 원문·해시 단독/대체 허용 없음, 허용 계정 폴백 없음).
- 저장소 소스의 `integration/access-control/config.mjs` 는 `OWNER_SCOPE.uid = null`(자리표시자) 그대로 둡니다.
  UID 를 소스·번들·문서에 박지 않습니다(프라이버시 검사 `PV-06` 유지).
- 대신 **배포 산출물**을 만들 때만 주입합니다:
  `OWNER_UID=<uid> bash integration/live-readiness/scripts/prepare-pages-preview.sh <커밋>`
  → `preview-rc1/integration/access-control/config.mjs` 의 `OWNER_SCOPE.uid` 한 곳만 채웁니다.
- `js/village-access-boot.js` 가 `owner: config.OWNER_SCOPE` 를 `createVillageAccessControl` 에 넘깁니다.
  이 연결이 없으면 RTDB `/private` 규칙을 열어도 `policy.mjs` 가 `PRIVATE_AREA_IDS` 를 `OWNER_SCOPE_UNCONFIGURED` 로 막습니다.
- 값이 비면 예전처럼 fail-closed(누구에게도 개인 영역이 열리지 않음).
- 확인: `node tests/access-control/owner-scope.test.mjs`(14검사) — 같은 UID만 통과·이메일 단독 거부·부트 전달·주입 경로.

## 3. 개인정보·정직 표시

- `/private` 는 **소유자로 확인된 세션에서만** 읽는다(`readPrincipal().ownerMode === 'owner_verified'`). 아니면 리더를 넘기지 않고 `미연동`.
- RTDB 규칙이 아직 `private: false` 라 **지금 라이브는 401 → `미연동`** 으로 표시된다(0원·0건 대체 없음).
- 원본 만다라트는 화면 뷰로만 쓰고 저장·전송하지 않는다. `p1.mandalart()` 는 상태·건수·사유만 돌려준다.
- 타인 만세력은 `persisted:false`(무저장), 오늘의 운세는 `owner_briefing` 채널에서만 — P1 모듈 원칙 그대로.
- 업무지시는 `pav:directive`(`dispatch:'draft'`)로 **초안만** 넘어가 기존 지시 창 입력창을 채운다(전송은 사용자가 누를 때).

## 4. 검증

| 검사 | 결과 |
| --- | --- |
| `node integration/scripts/run-tests.mjs --all` | 99 파일 PASS |
| `node tests/daily-ops/daily-ops.test.mjs` | PASS |
| `tests/p1/*.test.mjs` (11파일) | 전부 PASS |
| `node tests/integration/village-final-wiring.test.mjs` | 52 검사 PASS(P1 11개 추가) |
| 프라이버시/누출 스캔 3종 | 0 violations |
| 실화면(스텁 인증) PC 1920 · 모바일 390 | 27/27 PASS, 콘솔 오류 0건 (`/private` 401 · 합성 v3.0 두 모드) |

## 5. 남은 것

1. **RTDB `/private` 규칙** — Firebase 콘솔에서 `private` 노드를 소유자 UID 로 열어야 P1·Life Planner·수익·SNS 가 실제 값으로 산다(서비스 계정은 규칙 쓰기 401). 데이터는 이미 적재됨.
2. P1 섹션은 각 패널 본문 **맨 아래**에 붙는다 — 긴 패널에서는 스크롤이 필요하다(새 대시보드를 만들지 않기 위한 선택).
3. 삼성 헬스·유튜브 검색은 P1 문서대로 `미연동`(권한·무료 할당량 필요).
