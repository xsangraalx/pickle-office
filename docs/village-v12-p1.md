# VILLAGE-V1.2-P1 — 신규 확장 모듈 (병렬 구현)

- 브랜치: `feature/village-v12-p1` (분기 기준 `feature/village-final-integration` @ `cbc0f6b`)
- 범위: 기존 **건물 10개 패널**과 **하단 메뉴 4개** 안쪽에 붙는 P1 화면·데이터 모듈
- 하지 않은 것: 새 건물·새 대시보드, 가족 성장 아카이브, 유료 API·에셋, 곰뎅·버핏 업무 배정,
  `main`·`preview-rc1/`·`village.html`·`village-s0.html` 수정

## 1. 파일

### P1 모듈 (`modules/p1/`)

| 파일 | 내용 |
| --- | --- |
| `constants.mjs` | 연결 상태·`미연동`·5단계 학습 상태·분류·2031 목표 등 공통 값 |
| `privacy.mjs` | 소유자 전용 경계(`/private`), 공개 내보내기 금지, 민감 키 정리, 1회성 조회 표시 |
| `office-ceo.mjs` | 사업 기회 비교·의사결정 기록장(30/90일 회고)·AI CEO 전략 자문(규칙 신호) |
| `revenue-freedom.mjs` | 경제적 자유 어댑터 — 계산은 꼬미 K3, 여기서는 2031 목표·자유 지수·60개월 시뮬레이션 |
| `learning-center.mjs` | 교육센터 어댑터 — 수집·중복·요약 차단은 꼬미 K1, 여기서는 검색 계획·5단계 상태·지시 초안·세컨드 브레인 |
| `trend-radar.mjs` | 트렌드 레이더 어댑터 — 점수는 꼬미 K2, 여기서는 분야→계정·발행 후보 초안·미확인 표시 |
| `time-ledger.mjs` | 시간 가계부 — 분류별 주간 시간, 시간당 수익, 미기록 시간, 주 20시간 대비 |
| `vision-board.mjs` | 인생 비전보드 — 버킷 40·성취 기록·측정률·승인 전 배너 |
| `mandalart-private.mjs` | `/private/mandalart` 런타임 읽기·구조 검사(8·64·40·128)·출처 상태 |
| `life-routines.mjs` | 건강·생활 루틴 + 삼성 헬스 인터페이스(권한 전 수집 0건) |
| `saju/calendar.mjs` | 역법 계산 — 절기(황경)·일진·음양력·오행·십성·신살·대운·세운·월운 |
| `saju/fortune.mjs` | 해석 레이어 — 규칙 기반 오늘의 운세·캘린더, AI 요청서 분리, 소유자 브리핑 게이트, 타인 조회(무저장) |
| `index.mjs` | 모듈 묶음·마운트 지도·전체 뷰·CEO 브리핑 요약 |
| `render.mjs` | 패널 HTML(순수 문자열, 전부 escape) |
| `mount.mjs` | 기존 패널 마운트 어댑터(탭·이벤트·초안 전달) |
| `bootstrap.mjs` | 화면이 부르는 진입점 — `/private/mandalart` 1회 조회 → P1 뷰 → 어댑터 |
| `p1.css` | 패널 토큰을 따르는 최소 스타일 |

### 그대로 가져온 꼬미 모듈 (origin `760485c`, 원문 수정 없음)

| 파일 | 역할 |
| --- | --- |
| `integration/daily-ops/education-center.mjs` | 유튜브 ID 중복 방지·자막 미확인 시 요약 `null`·세컨드 브레인 변환 |
| `integration/daily-ops/trend-radar.mjs` | 뷰티·리빙·육아·AI 트렌드 + 키챌·CRM·발행 추천 연결 |
| `integration/daily-ops/freedom-simulator.mjs` | 월급 대체율·생활비 충당률·시간당 수익·실제값/가정값 분리·`buildCeoAdvisorySignals` |
| `docs/samsung-health-feasibility.md` | 삼성 헬스 기술 검토(정적 웹 직접 접근 불가·Health Connect 브릿지 또는 수동 내보내기·권한 전 0건) |

P1 모듈은 위 파일들을 **직접 import** 합니다. 같은 계산을 다시 만들지 않습니다.

## 2. 붙는 자리 (마운트 지도)

| 화면 | P1 섹션 |
| --- | --- |
| 본사 오피스 `hq` | 사업 기회 · 의사결정 기록 · AI CEO 자문 |
| 수익관리센터 `revenue` | 경제적 자유 (꼬미 K3) |
| 러닝센터 `learning` | **국비 혜택 · 무료·국비 강의**(`modules/p1/education-catalog.mjs`, 2026-12-04 공식 사이트 확인값) · 주제 검색 · 영상/요약 · 세컨드 브레인 (꼬미 K1) |
| 자동화 스튜디오 `automation` | 콘텐츠 트렌드 · 발행 후보 (꼬미 K2) |
| Life House `lifehouse` | 시간 가계부 · 비전보드 · 사주(소유자) · 건강 루틴(소유자) |
| 하단 `brief` | 전략 자문 · 오늘의 운세(소유자 브리핑에서만) |
| 하단 `staff` | 학습 → 업무지시 초안 |
| 하단 `sns` | 발행 후보 |
| 하단 `life` | 시간 가계부 · 비전보드 · 사주 · 루틴 |

건물 `meeting`·`poniq`·`investment`·`cafe`·`residence` 에는 P1 섹션이 없습니다(새 화면을 만들지 않음).
소유자 전용 섹션은 로그인 주체가 소유자가 아니면 **탭 자체를 만들지 않습니다.**

## 3. 개인정보

- 출생·건강·자산·개인 기록은 전부 `privacy.mjs` 의 `guardPrivate()` 를 통과해야 값이 나옵니다.
- 저장 위치는 `/private` 아래만 허용합니다(`checkStoragePath`). 공개 GitHub·공용 시트·공개 미리보기로의
  내보내기는 `checkExportTarget()` 이 막습니다.
- 공개 투영(`build*PublicView`)은 값 대신 개수·상태만 냅니다.
- 오늘의 운세는 `owner_briefing` 채널에서만 열립니다(`ownerBriefingGate`).
- 타인 만세력은 `lookupOtherPerson()` → `persisted:false`, `storagePath:null` (캐시 없음).

### 2027 만다라트 v3.0

- 원본은 **`/private/mandalart` 런타임 조회만** 사용합니다 (`createPrivateMandalartSource`).
- 공개 저장소·정적 번들·코드에 원본 JSON·목표 제목·버킷 원문을 넣지 않습니다. 모듈에는 스키마와 검사 규칙만 있습니다.
- 구조 검사: 8영역·64목표(고유 ID)·40버킷·양방향 연결·비교 이력 128건. 실패는 값이 아니라 사유로 돌려줍니다.
- 달성률은 **이미 계산된 `progress`** 만 표시합니다. 자연어 `formula` 를 실행하지 않습니다(명세 5장).
- `approval: "pending"` 이면 화면에 "사용자 최종 승인 전 — 배포하지 않습니다" 를 남깁니다.

## 4. 사주 계산 근거와 한계

- 태양 황경: Meeus *Astronomical Algorithms* 25장 저정밀식 → 절입 시각 오차 **±15분 이내**
  (2026년 24절기 한국천문연구원 값과 날짜 일치·시각 오차 12분 이내 확인).
- 일진: `(JDN + 49) mod 60` — 2026-12-03 辛亥, 1990-03-15 己卯 로 검증.
- 음양력: ECMAScript `Intl` `u-ca-chinese`(ICU 내장, 무료). 2026 설날·2025 윤6월 검증.
- 절입 ±15분 안에 태어난 경우 `boundary.ambiguous` 로 표시합니다(월주가 갈릴 수 있음).
- 해석은 두 갈래입니다.
  - 규칙 기반: `RULESET_ID = p1-saju-daily-v1` (일진 십성·지지 관계·오행 관계 점수) — 예측 아님.
  - AI 해석: 연결하지 않음(`NOT_CONNECTED`), 요청서만 만듭니다. 유료 API 호출 없음.
- 신살은 문헌 합의가 있는 항목만 넣었습니다(음간 양인 등 논쟁 항목 제외).
- 진태양시 보정은 `longitudeCorrectionMinutes` 로만 적용하며 기본값은 미보정입니다.

## 5. 테스트

```
node tests/p1/office-ceo.test.mjs
node tests/p1/freedom.test.mjs
node tests/p1/learning.test.mjs
node tests/p1/trend.test.mjs
node tests/p1/time-ledger.test.mjs
node tests/p1/vision-board.test.mjs
node tests/p1/routines.test.mjs
node tests/p1/saju-calendar.test.mjs
node tests/p1/saju-fortune.test.mjs
node tests/p1/privacy.test.mjs
node tests/p1/mount.test.mjs
```

실제 개인정보는 테스트에 쓰지 않습니다(합성 8·64·40·128 페이로드 포함).

## 6. 남은 연동 의존성 (값이 아니라 승인·연결이 필요한 것)

1. **유튜브 검색** — 무료 할당량 API 키가 없어 `미연동`. 지금은 URL 목록 붙여넣기(`manual_import`)만.
2. **비공개 만다라트 읽기** — `/private/mandalart` 리더(인증된 RTDB 읽기) 연결 필요. 원본 승인도 `pending`.
3. **원본 시트 연결** — `ledger`·`crm`·`content` 등은 `needs_binding`/`candidate_verified` 상태 그대로 표시.
4. **소유자 인증** — 화면 숨김이 아니라 서버/RTDB 규칙에서 최종 차단되어야 함.
5. **삼성 헬스** — 꼬미 검토 결론대로 Android 브릿지 또는 수동 내보내기. 별도 승인 전 수집 0건.
6. **AI CEO 자문 문장** — 규칙 신호까지 구현. 문장 생성은 연결된 AI에 요청서를 넘길 때만.
