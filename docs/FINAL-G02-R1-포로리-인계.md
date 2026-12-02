# FINAL-G02-R1 — 후속 마무리 결과 · 포로리 인계

2026-12-02 · 곰뎅 피클(@gomdeng3) · 브랜치 `feature/village-real-data-connection` (기준 `5c146d3`, 시작 `dd18b82`)

> **추가 비용 0원.** 원본 시트·노션·드라이브 수정 0건, 배포 0건, RTDB 쓰기 0건.
> 실제 값은 `private-data/real-data/<시각>/`(저장소 밖, `.gitignore`)에만 있고 이 문서에는 값이 없습니다.

---

## 0. 한눈에

| 항목 | 상태 | 핵심 결과 |
| --- | --- | --- |
| A1 만다라트 v3.0 대조 | 완료 | **판독 버그 정정**: 시트는 8영역 **64/64칸**(빈칸 0, 핵심 25·보조 39). 계약 필드 7종·목표 ID·버킷 링크는 없음 |
| A2 KPI·로드맵 매핑 | 완료 | 55줄 → 계획 레코드 40(분기 4·월 36). 월 12/12·분기 4/4 커버, KPI #1~#12 전부 연결. **목표 ID·계획 ID 열 없음** |
| A3 AI Learning Hub | 완료 | 허브 문서 읽힘, **학습·독서 기록 원천 없음 → not_connected**. AI 요약이 학습시간으로 새지 않음(가드 3/3) |
| A4 주식 | 완료 | 읽기 전용 연결. 보유 9행 중 **수량 미기입 2행 그대로 null**, 실현 15행 분리, 임의 보정 0 |
| A5 배포 준비 | 완료 | 사전 점검 19/19 통과. **배포·규칙 반영 0**. 포로리 인터페이스 요약 작성 |
| A6 생활건강 계정 | 완료 | **리빙과 같은 시트·같은 탭의 다른 계정**(블로그 열). 별도 소스 등록 = 중복 → 금지 |
| A7 쿼터 방어 | 완료 | 캐시(실행 내·실행 간)·변경분 수집·간격+지터·**지수 백오프**·범위 자동 분할. 429 3회 → 0회 |
| A8 교육 CRM 회귀 | 완료 | 교육 테스트 20/20, 수익 중복 방지 6/6 통과. 정산 1건 `matched`(중복 0) |
| A9 5개 건물 매핑 | 완료 | 연결 2(자동화·수익) / 미연결 3(러닝·주식·Life House) + 사유 코드 |
| A10 테스트·인계 | 완료 | 기준 6건 실패 원인·영향·조치 정리. 4단계 검증 표 |

전체 테스트: 기준 `5c146d3` **52파일 46통과/6실패** → 이 브랜치 **60파일 54통과/6실패**(같은 6건).

---

## 1. A1 — 2027 만다라트 v3.0 대조

### 1-1. 먼저 정정: "55개 목표·빈칸 9" 는 시트가 아니라 우리 판독 버그였습니다

- `integration/real-data/adapters/structure.mjs` 가 목표 칸을 `areaCol+dc+1` 로 읽어 **블록마다 한 열씩 오른쪽으로 밀려** 읽었습니다.
  (영역 라벨 C3, 목표 B~D 를 읽어야 하는데 C~E 를 읽음 → 오른쪽 끝 블록은 격자 밖 K·L열 → 5개만 잡힘)
- 그래서 55개·빈칸 9·핵심 21 로 집계됐고, 테스트 픽스처도 같은 오프셋으로 만들어져 **64를 기대하며 44가 나와 실패**하고 있었습니다.
- 수정: `cellAt(areaRow-1+dr, areaCol-1+dc)`, 픽스처도 같은 좌표로 정정 → `readers` 17그룹 통과.
- 회귀 방지 테스트 추가: 이웃 블록 열을 읽지 않는지, 슬롯 번호가 1~8로 붙는지.

### 1-2. 시트 실측(2026-12-02)

| 항목 | 값 |
| --- | --- |
| 영역 | 8/8 (제목 전부 있음) |
| 목표 칸 | **64/64**, 빈칸 0 |
| 마커 | ●핵심 25 · ○보조 39 · 마커 없음 0 |
| 요약표 L2:O10 | 8행, 격자 영역 순서와 **일치** |
| KPI | 정의 12개, 요약표가 #1~#12 **전부 참조**, 미참조 0 |

### 1-3. v3.0 계약 대비 불일치 (값 없음)

| # | 코드 | 내용 | 규모 |
| --- | --- | --- | --- |
| 1 | `GOAL_ID_COLUMN_MISSING` | `M27-aa-ss` 목표 ID 열이 없음(격자 순서 기반 '후보 ID'만 계산 가능) | 64 |
| 2 | `GOAL_CONTRACT_FIELD_MISSING` | 목표값·단위·판정기준·계산식·버킷 링크·기한·담당 7종 없음 | 7×64=448칸 |
| 3 | `BUCKET_TABLE_MISSING` | 2027 버킷 표 없음(`버킷/목표` 탭은 2026 기록, 시트 A12 각주가 2027 미참조를 명시) | 40 |
| 4 | `BUCKET_LINKS_MISSING` | 목표↔버킷 양방향 링크 | 0/40 |
| 5 | `DATASET_NOT_SUPPLIED` | 승인본 `mandalart_2027_v3_private.json` 없음 → 제목 1:1 대조 미실시 | — |

**판정: `STRUCTURE_OK_CONTRACT_FIELDS_MISSING`** (구조 불일치 0, 계약 필드만 없음)

승인본 JSON을 구한 경우: `node scripts/real-data/collect.mjs --v3 <경로>` 로 **슬롯 단위 제목·ID·버킷 대조**가 바로 실행됩니다
(모듈·테스트에 그 경로가 이미 들어 있음). 없는 상태에서 제목을 추정해 채우지 않았습니다.

---

## 2. A2 — KPI·로드맵 매핑 검증 (시트 무수정)

시트 `2027 실행 로드맵` 실측: 데이터 줄 **55** = 구역 제목 4 + 계획 시도 51.

| 분류 | 수 | DATA-07 계획 레코드 |
| --- | --- | --- |
| 연간(분기=`연간`) | 5 | 계약 기간 어휘 밖(`PLAN_PERIOD_NOT_IN_CONTRACT`) |
| 분기(Q1~Q4) | 4 | `2027-Qn` ✔ |
| 월(Qn + 1~12) | 36 | `2027-MM` ✔ |
| 주간 루틴/이번 주(기간 없음) | 6 | 계획 레코드 아님(`ROW_NOT_A_PLAN`) |

- 기간 커버리지: **월 12/12, 분기 4/4** — 달력은 비지 않았습니다.
- KPI: 정의 12개, 측정 지표 참조 **#1~#12 전부 정의와 일치**(미참조 0, 미지의 참조 0).
- 계약 필수: `period` ✔ / `goal_ids` ✘ / `id` ✘ → **`planContract.satisfied: false`**
- 제목이 목표 제목과 정확히 같은 행: **0** → 제목 유사도로 목표를 붙이지 않았습니다(추정 금지).
- 목표 ID 열이 생기면: `validateRoadmapMapping` 이 `M27-aa-ss` 형식·레지스트리 존재까지 **그대로 검증**합니다(테스트로 고정).

---

## 3. A3 — AI Learning Hub

| 원천 | 상태 | 코드 |
| --- | --- | --- |
| 허브 문서 | 있음·읽힘 | `OK` |
| 학습 세션 기록 | **없음** | `LEARNING_SESSIONS_SOURCE_MISSING` |
| 독서 기록 | **없음**(`bookSource: null`) | `BOOK_SOURCE_NOT_CONFIGURED` |

측정 가능한 원천이 0 → `learning` 소스는 **`not_connected`**(화면에 지표를 만들지 않음).

AI 요약 가드(합성 기록 3건으로 증명, 실제 실적 아님):

| 검사 | 결과 |
| --- | --- |
| `AI_SUMMARY_NOT_STUDY_TIME` — AI 요약·추천 120분 → 사용자 학습시간 0 | 통과 |
| `UNVERIFIED_EXCLUDED_FROM_MINUTES` — 미검증 사용자 기록 60분 → 합산 제외 | 통과 |
| `ACTIVITY_SPLIT_PRESENT` — 추천/요약/사용자학습/업무적용 4구분 유지 | 통과 |

---

## 4. A4 — 주식 보유현황·수익률

| 항목 | 실측 |
| --- | --- |
| 파서 | `integration/investment-center/schema.mjs` (수정 없음) |
| 블록 | 6 (실보유·시뮬·타 구성원·실현) |
| 보유 행 | 9 (실보유 4 + 그 외 5) · 시뮬 4 |
| 실현 거래 | 15행 (보유와 분리) |
| 수량 미기입 | **2행 — `QUANTITY_MISSING` 으로 남기고 null 유지** |
| 0으로 채운 행 | **0** (임의 보정 없음) |
| 미실현손익 | 보유 블록 `평가손익`만 |
| 실현수익 | 실현 블록만 (`매도 가격`·`수수료` 열 있는 블록) |

브리지 쪽 `investment` 소스는 계약에 `not_connected` 로 **고정**되어 있어 화면에는 붙이지 않았습니다(승인 A4-1).

---

## 5. A5 — 운영 배포 준비 (배포 0)

- 점검 스크립트 `node integration/real-data/deploy/preflight.mjs` → **19/19 PASS, "READY (배포는 승인 후)"**
  - 매니페스트: 읽기 전용 스코프 2개만 / 실행 계정 `USER_DEPLOYING` / V8
  - `Code.gs`: `tokeninfo` 검증, `ALLOWED_EMAIL_SHA256` 대조, 목록 비면 **fail-closed**, 쓰기·로그 호출 없음
  - `/private` 초안: `.read` = `auth.uid === '<OWNER_UID>'`, `.write: false`, 자식 3경로, 소유자 자리표시자 유지
  - 계약: `privateTransport: pending`, `privateAuth.status: designed_not_deployed`, `uiHidingIsNotAuth: true`
- 절차·롤백·포로리 인터페이스: `integration/real-data/deploy/README.md`
- 규칙 초안: `integration/real-data/deploy/rtdb-private.rules.draft.json` (기존 `integration/auth/rules.proposal.json` 과 동일)

---

## 6. A6 — 생활건강(`tatu1545`) 계정

**답: 리빙(`mirca1004`)과 같은 스프레드시트·같은 `콘텐츠관리` 탭의 다른 블로그 계정입니다. 별도 데이터 소스가 아닙니다.**

- 리빙 시트 `블로그설정` 2~3행: `리빙`, `생활건강` 두 블로그가 같은 규칙 표로 정의
- `콘텐츠관리` `블로그` 열 실측: **리빙 34행 · 생활건강 48행**
- 탭 목록: `콘텐츠관리` 하나 (계정별 탭 분리 없음), 나머지는 리빙 기준 탭
- ⇒ 별도 시트 키로 또 등록하면 **같은 표를 두 번 읽고 중복 집계 위험**. 현재 어댑터는 `블로그` 열 필터(B2)로 리빙 행만 넘깁니다 → 생활건강 48행은 집계에서 제외.
- 생활건강을 집계에 넣으려면 DATA-03 `ACCOUNT_CONFIG` 확장(꼬미 모듈 변경)이 필요합니다 — 이 브랜치에서 하지 않았습니다(승인 A6-1).

---

## 7. A7 — Sheets 쿼터 방어

`integration/real-data/quota.mjs` + provider 보강. **모든 리더가 같은 provider 를 지나므로 한 곳에서 적용됩니다.**

| 장치 | 구현 | 확인 |
| --- | --- | --- |
| 캐싱(실행 내) | 같은 (시트, 범위) 중복 호출 제거 | 2회차 호출 0회(테스트) |
| 캐싱(실행 간) | 파일 캐시, 원본 `modifiedTime` 같고 12h 이내일 때만 | 재실행 19범위 재사용 |
| 변경분 수집 | 대상별 `modifiedTime` 비교 → 이전 회차 결과 재사용(`DELTA_UNCHANGED`) | **5개 대상 재사용**, 네트워크 호출 16→10 |
| 배치 조회 | 같은 탭·같은 행의 가까운 범위 병합(`planBatchedRanges`) + **출력 한도 초과 시 열 자동 분할** | `N1:AD400` 한도 초과 → 반씩 나눠 병합 성공 |
| 요청 간격 | 최소 1.2초 + 0~20% 지터(환경변수 `RD_MIN_INTERVAL_MS`) | — |
| 429 | **지수 백오프 6s→12s→24s(상한 60s) + 지터**, 최대 3회 | 429 3회 → 최종 회차 0회 |

부수 발견 2건(둘 다 수정):
1. `gog` "output exceeded the capture limit" 이 **RATE_LIMITED 로 오분류** → `RESPONSE_TOO_LARGE` 로 분리하고 범위 분할로 해결. (뷰티 블로그가 계속 partial 이던 원인)
2. 2026 기록 탭 이름 변경: `전체 수익현황` → **`2026 수익현황`** (실측). 별칭 순서대로 읽고 `B8` 로 기록 → 수익현황이 partial → **connected** 로 회복.

---

## 8. A8 — 교육 CRM 회귀

- `tests/real-data/education.test.mjs` **20/20 통과**, `collect` 13/13 통과.
- 수익 중복 방지 6검사 전부 통과: `EDUCATION_REVENUE_EXCLUDED`, `EDUCATION_REVENUE_SOURCE_CRM`,
  `EDUCATION_REPORT_HAS_NO_MONEY`, `OFFICE_APPLIED_METRICS_EXCLUDE_EDUCATION`, `OFFICE_SNAPSHOT_EXCLUDES_EDUCATION`,
  `AUTOMATION_AREA_EDUCATION_REVENUE_POLICY` (`doubleCounted: false`).
- 제휴 정산 대조(이번 회차): 정산 1건 → **`matched` 1 · `unrecorded` 0 · `ambiguous` 0 · 중복 0**.
  (직전 회차의 `unrecorded` 가 `CRM_제휴성과` 월별 행과 맞아떨어져 이중 집계 없이 한 번으로 잡힘 — 승인 A8-1 은 해소)

---

## 9. A9 — 우선 5개 건물 매핑

| 건물 | 브리지 상태 | 대상 | 연결 | 사유 코드 |
| --- | --- | --- | --- | --- |
| `automation` 자동화 스튜디오 | connected | blog·education(+building) | 2/3 | — (교육 CRM 은 `AREA_EXTENSION`, 계약 소스 아님) |
| `revenue` 수익관리센터 | connected | crm·revenue(+building) | 2/3 | — |
| `learning` 러닝센터 | not_connected | learning | 0/2 | `SOURCE_NOT_CONNECTED`·`LEARNING_SOURCE_MISSING` |
| `investment` 주식연구소 | not_connected | investment | 1/2 | `SOURCE_NOT_CONNECTED`·**`CONTRACT_EXTENSION_REQUIRED`**(수집은 connected, 계약이 고정) |
| `lifehouse` Life House | not_connected | mandalart·kpi | 0/2 | `SOURCE_NOT_CONNECTED`(승인본 없음) |

- 5개 건물 모두 계약 건물 ID 10개 안에 있고, 쓰는 모듈은 브리지 `SOURCE_IDS` 안입니다(계약 수정 0).
- 교육 CRM 은 새 소스·새 지표를 만들지 않고 `automation` 의 영역 확장으로만 붙습니다.
- 브리지 소스: `registry`·`validation`·`revenue`·`blog`·`crm` connected / `mandalart`·`kpi`·`learning`·`investment` not_connected.

---

## 10. A10 — 기준 실패 6건 + 4단계 검증

### 10-1. 기준 브랜치(`5c146d3`)에서 이미 실패하던 6건

재현: `git worktree add` 로 `5c146d3` 체크아웃 → `node integration/scripts/run-tests.mjs` → **52파일 46통과/6실패**.
이 브랜치도 **같은 6건**(60파일 54통과/6실패). **회귀 아님.**

| # | 파일 | 실패 지점 | 원인 | 영향 | 조치(권고) |
| --- | --- | --- | --- | --- | --- |
| 1 | `tests/integration/ceo-workspace.test.mjs` | 로드 단계 `SyntaxError: Named export 'CEO_STATUS' not found` | 저장소에 `package.json`(`"type":"module"`)이 없어 `js/village-ceo.src.js` 가 CJS 로 해석됨 | CEO 워크스페이스 테스트 전체 미실행 | 포로리(js/ 소유): `package.json` 추가 또는 `.mjs` 전환 후 실행 |
| 2 | `tests/integration/village-live-contract.test.mjs` | `LIVE_CONTRACT_LAYER` named export 없음 |同上 (`js/village-final.src.js`) | 라이브 계약 테스트 미실행 | 同上 |
| 3 | `tests/integration/village-rc1-chat.test.mjs` | `createRealtimeDirectiveRoom` named export 없음 | 同上 | RC1 채팅 테스트 미실행 | 同上 |
| 4 | `tests/functional-upgrade/chat.test.mjs` | CH-07 `withTask.task.executed === true` 에서 false | `modules/office/tasks.mjs` 가 `globalThis.crypto.randomUUID()` 사용 — **Node 18.4 ESM 에서 WebCrypto 전역 없음** → 업무 생성 실패(`store_error`) | 채팅→업무 생성 경로 미검증 | CI/실행 Node **20+** 로 올리거나 `node:crypto` 폴백(Office 모듈 = 다른 담당자 영역, 제안만) |
| 5 | `tests/functional-upgrade/directives.test.mjs` | DR-04 `created` 기대, 실제 `store_error` | 4와 같은 원인 | 지시 생성 경로 미검증 | 4와 동일 |
| 6 | `tests/message-security/execution-path.test.mjs` | E-06 실측 정규식 `TARGETS = ("@꼬미", "@전체")` 불일치 | 저장소 **밖** `scheduled-actions/💬-실시간-지시-감시/check.sh` 상수가 `WATCH = ("@곰뎅", "@전체")` / `OTHERS = (...)` 로 바뀜(대상이 이 계정으로 전환) | E-06 1건만 실패(나머지 그룹 통과) | K02 소유자가 기대값을 현재 파일에 맞추거나 테스트가 파일에서 상수를 읽어 대조하도록 변경. **이 브랜치에서 수정하지 않음**(타 담당자 영역 + 저장소 밖 파일) |

> "기존 실패니까 PASS" 로 처리하지 않았습니다. 위 표가 그 6건의 원인·영향·조치입니다.

### 10-2. 4단계 검증 (2026-12-02 최종 회차)

| 대상 | 1 원본 읽기 | 2 정규화 | 3 브리지 | 4 인증 화면 |
| --- | --- | --- | --- | --- |
| 구글 캘린더 | pass | n/a(계약 지표 없음) | n/a | blocked |
| CRM 대시보드 | pass | pass | pass | blocked |
| 뷰티·리빙 블로그 | pass | pass | pass | blocked |
| 교육 CRM | pass | pass | n/a(영역 확장) | blocked |
| 전체 수익현황 | pass | pass | pass | blocked |
| 2027 만다라트 | pass | **fail**(승인본 없음→dataset 없음) | **fail** | blocked |
| 로드맵·KPI | pass | **fail**(계획 레코드 없음) | **fail** | blocked |
| AI Learning Hub | pass(허브 문서) | **fail**(기록 원천 없음) | **fail** | blocked |
| 주식 보유현황 | pass | pass | **fail**(계약 고정) | blocked |
| 업무 원본 링크 | pass | n/a | n/a | blocked |
| 건물별 성과(파생) | pass | n/a | n/a | blocked |

합계: **읽기 11/11 · 정규화 5 · 브리지 3 · 화면 0**(비공개 전송 `pending`).
4단계가 0인 이유는 데이터가 아니라 **인증 경로 미배포**입니다 — A5 승인 뒤 4단계가 열립니다.

---

## 11. 사용자 승인이 필요한 항목

| # | 요청 | 없으면 |
| --- | --- | --- |
| A1-1 | 승인본 `mandalart_2027_v3_private.json` 제공 | 제목·ID·버킷 1:1 대조 불가(현재 구조·필드만) |
| A1-2 | 목표 ID 부여 방식(시트 `목표 ID` 열 추가 vs 어댑터 순서 규칙) | 64개 목표가 계약 ID로 연결되지 않음 |
| A2-1 | 로드맵에 `목표 ID` 열 추가(또는 어댑터 매핑 규칙) | 계획 레코드 40건이 목표에 붙지 않음 |
| A3-1 | 학습 세션·독서 기록 **원천 지정**(어디에 기록할지) | 러닝센터 지표 없음 |
| A4-1 | `investment` 소스 계약 확장(읽기 전용 실적 허용) | 주식연구소 화면 실데이터 표시 불가 |
| A5-1 | **Apps Script 배포·RTDB `/private` 규칙 반영** | 4단계(화면) 가 계속 0 |
| A6-1 | DATA-03 에 생활건강 계정 추가(꼬미 모듈) | 생활건강 48행이 집계에서 제외 |
| A7-1 | 수집 주기·간격 운영안(현재 1.2초+지터, 캐시·변경분 기본 on) | 정기 수집 시 429 재발 가능 |

해소된 것: A8-1(교육 제휴 정산) — 이번 대조에서 `matched`(중복 0).

---

## 12. 포로리·꼬미 인계 요약

**포로리(3D 화면)**
1. 인증 인터페이스는 `integration/real-data/deploy/README.md` §3 — Firebase ID 토큰 → `Authorization: Bearer`, `/private` 경로, 실패 코드 4개.
2. 건물 5개 상태: 자동화·수익 connected / 러닝·주식·Life House not_connected(사유 코드 표 §9). 화면은 상태 그대로 표시.
3. `js/*.src.js` 3개 테스트가 모듈 해석 문제로 실행되지 않습니다 — `package.json`(`"type":"module"`) 결정 필요.
4. 4단계(화면)는 배포 승인 전까지 `blocked` — 데모/`not_connected` 로 두고 비공개 값으로 대체하지 않습니다.

**꼬미(DATA 모듈)**
1. `investment` 소스 계약 확장(A4-1) 승인 시 `village-bridge` 상태 고정을 풀어야 합니다 — 이 브랜치는 계약을 고치지 않았습니다.
2. 생활건강 계정은 DATA-03 `ACCOUNT_CONFIG` 확장으로만 들어갑니다(A6-1).
3. 만다라트/로드맵은 **승인본 JSON·목표 ID 규칙**이 있어야 브리지에 넣을 수 있습니다(A1-1·A1-2·A2-1). 그때 `--v3` 로 바로 대조·검증됩니다.
4. Node 18.4 에서 `globalThis.crypto.randomUUID` 가 없어 Office 업무 생성 테스트 2건이 실패합니다 — Node 20+ 권장.

---

## 13. 실행 명령

```bash
node scripts/real-data/collect.mjs --print                 # 11개 상태 + audit 요약(값 없음)
node scripts/real-data/collect.mjs --no-delta               # 전체 다시 읽기
node scripts/real-data/collect.mjs --v3 private-data/mandalart_2027_v3_private.json
node tests/real-data/catalog.test.mjs                       # 18
node tests/real-data/provider.test.mjs                      # 14
node tests/real-data/readers.test.mjs                       # 17
node tests/real-data/education.test.mjs                     # 20
node tests/real-data/collect.test.mjs                       # 13
node tests/real-data/privacy.test.mjs                       # 7
node tests/real-data/audit.test.mjs                         # 23 (A1~A4·A6·A9)
node tests/real-data/quota.test.mjs                         # 12 (A7)
node integration/real-data/deploy/preflight.mjs             # A5 사전 점검(배포 안 함)
node integration/scripts/run-tests.mjs                      # 전체 — 실패 6건은 기준 브랜치와 동일
```
