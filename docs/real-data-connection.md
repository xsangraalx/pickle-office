# FINAL-G02 — AI Village 실데이터 연결 결과

기준: `feature/village-final-integration`(`5c146d3`)에서 분기한 **`feature/village-real-data-connection`**
· 2026-12-02 · 곰뎅 피클(@gomdeng3) · 대상 11개(교육 CRM 추가) · 추가 비용 0원

> 이 문서에는 실제 금액·계좌·개인정보·시트 ID·문서 URL이 없습니다.
> 실제 값은 `private-data/real-data/<시각>/`(저장소 밖, `.gitignore`)에만 있습니다.

---

## 0. 한 줄 요약

11개 대상 전부 **읽기 전용 경로를 구현하고 실제로 읽어 검증**했습니다.
그중 6개는 이번 회차에 `connected`(계약 입력까지 생성), 5개는 `partial`(구조는 읽혔으나 계약 필드가 없거나
이번 회차에 쿼터로 한 계정을 못 읽음)입니다. **원본 수정 0건 · 배포 0건 · RTDB 쓰기 0건 · 가짜 값 0건.**

| 결과 | 대상 |
| --- | --- |
| `connected` (6) | 구글 캘린더·통합 일정, 메인 CRM 대시보드, **CRM 교육 블로그 자동화(교육 CRM)**, 전체 수익현황, 주식 보유현황·수익률, 업무 원본 링크 |
| `partial` (5) | 뷰티·리빙 블로그 자동화, 2027 만다라트, 실행 로드맵·KPI, AI Learning Hub, 건물별 성과 |
| `error` / `not_connected` | 0 / 0 (설정은 6개 시트 모두 갖춰진 상태에서 실행) |

브리지 결과: `dataStatus: PARTIAL` · Office 푸시 `accepted: true`(`stage: apply`, `compatibility: adapter`, `attempts: 1`).
즉 **읽은 값이 계약을 통과해 Office 스냅샷으로 실제 적용되는 것까지 확인**했습니다.

---

## 1. 브랜치·커밋·재사용

| 항목 | 값 |
| --- | --- |
| 브랜치 | `feature/village-real-data-connection` (기준 `origin/feature/village-final-integration` `5c146d3`) |
| 새 코드 | `integration/real-data/**`, `scripts/real-data/collect.mjs`, `tests/real-data/**` |
| 수정한 기존 파일 | `.gitignore`(산출물 무시), `integration/scripts/run-tests.mjs`(테스트 목록에 5파일 추가) |
| 수정하지 않은 것 | `contracts/shared-contract.mjs` · `modules/data/*` · `modules/office/*` · `integration/contract/mapping.mjs` · `integration/investment-center/*` · `integration/functional-upgrade/*` |

재사용(무수정):

- `modules/data/blog.mjs` `normalizeBlogAccount` — 블로그
- `modules/data/crm.mjs` `normalizeLinks`·`normalizeSales`·`aggregateSales` — CRM
- `modules/data/revenue.mjs` `buildRevenueReport` — 수익(2027 원장 + 2026 기록)
- `modules/data/mandalart.mjs`·`kpi.mjs`·`learning.mjs` — 계약 기준 참조(값 없음)
- `integration/investment-center/schema.mjs` `parseSheet` — `주식수익률` 탭 4블록 파서
- `modules/data/village-bridge.mjs` → `modules/data/office-link.mjs` → `modules/office/data-bridge.mjs` — 스냅샷·푸시
- 건물·직원·목표·버킷 ID는 `integration/contract/mapping.mjs`와 계약 그대로(`life`→`lifehouse` 별칭 포함)

---

## 2. 연결 완료 (실제 조회 검증)

값은 전부 **원본이 준 그대로**입니다. 개수는 2026-12-02 수집 회차 기준이며, 금액·제목은 옮기지 않았습니다.

| # | 대상 | 계약 소스 | 상태 | 검증한 것 | 원본 최신 시각 |
| --- | --- | --- | --- | --- | --- |
| 1 | 구글 캘린더·통합 일정 | — (계약 지표 없음) | `connected` | 7일 창 이벤트 10건 · 일정 있는 날 6일 · 종일 4건 · 시간 배정 3,270분 | 수집 시각 |
| 2 | 메인 CRM 대시보드 | `crm` | `connected` | 두 계정 판매 실적 원본 정규화 · 활성 제품 179개 · 직접 실적 순수량 359 | 2026-12-01 04:18Z |
| 4 | 전체 수익현황 | `revenue` | `connected` | 2026 기록 132레코드 정규화 · 2027 원장 헤더 위치(130행) 일치 · **2027 거래 0건**(첫 거래 없음) | 2026-12-02 06:25Z |
| 8 | 주식 보유현황·수익률 | `investment` | `connected` | `주식수익률` 6블록 파서 통과 · 보유 9종목 · 수량 미기입 2행은 `QUANTITY_MISSING`으로 남김 | 2026-12-02 06:25Z |
| 9 | 업무 원본 링크 | — (계약 지표 없음) | `connected` | 드라이브 폴더·노션 페이지·GitHub 저장소·시트 4/4 읽기 가능 | 수집 시각 |

- CRM은 `[메인] CRM 대시보드`가 **IMPORTRANGE 파생 뷰**임을 확인(B6)하고, 링크 원장은 계정별 블로그 시트의
  `CRM링크`에서 읽었습니다. 대시보드 탭에는 `CRM링크`가 없어 초기 구현이 `HEADER_MISMATCH`로 실패했습니다.
- 실제 `CRM링크` 헤더가 `수동확정\n키워드`처럼 **줄바꿈을 포함**해 모듈의 `수동확정 키워드`와 불일치(B1).
  모듈을 고치지 않고 어댑터에서 헤더 공백만 접었습니다.
- 판매 실적은 `실적 유형`(L열)까지 읽어야 직접/간접이 갈립니다(B3). 처음엔 K열까지만 읽어 구분이 사라졌습니다.

---

## 3. 미연결·부분 연결 (사유)

| # | 대상 | 상태 | 사유(고정 코드) | 확인된 사실 |
| --- | --- | --- | --- | --- |
| 3 | 뷰티·리빙 블로그 자동화 | `partial` | `PARTIAL_TABS` / `RATE_LIMITED` | 리빙 시트 `콘텐츠관리` 정규화 완료(57행, 발행완료 14) · 뷰티 시트는 헤더·행 수(205행)까지 확인했으나 반복 검증으로 **Sheets 무료 쿼터(429) 소진** → 정규화 실행만 미완 |
| 5 | 2027 만다라트 | `partial` | `CONTRACT_FIELDS_MISSING` | 8영역·**64목표 칸(빈 칸 0)·핵심(●) 25·보조(○) 39** 확인. 단 **DATA-06 계약 필수 필드(목표값·단위·판정기준·수식·버킷 링크·기한·담당)가 시트에 없음** → 브리지에 넣지 않고 `not_connected` 유지. (직전 회차의 '55목표·빈 칸 9·핵심 21'은 어댑터 열 오프셋 버그였고 R1에서 정정 — `docs/FINAL-G02-R1-포로리-인계.md` §1) |
| 6 | 실행 로드맵·KPI | `partial` | `CONTRACT_FIELDS_MISSING` | 로드맵 55행(상태 분포 확인) · KPI 정의 32건 확인. **DATA-07 계획 레코드 계약(계획 ID·기간 유형·목표 ID)과 표 구조가 다름** → 값 없이 구조만 검증 |
| 7 | AI Learning Hub | `partial` | `PRIVATE_TRANSPORT_PENDING` | 허브 저장소 읽기 가능(비공개, `pushedAt` 확인). **학습 세션·독서 기록 원천이 아직 없음** → `learning` 소스는 `not_connected` 유지 |
| 10 | 건물별 실제 업무·성과 | `partial` | `OK` | 10개 건물 중 `revenue`만 `connected`, 나머지는 소스가 `partial`/미연결이라 건물도 그 상태 그대로. 새 지표를 만들지 않음 |

브리지 소스 상태(이번 회차): `crm`·`revenue` connected · `blog` manual(부분 수집) · `mandalart`·`kpi`·`learning` not_connected · `investment` not_connected(계약상 고정).

### 주식(투자)이 connected인데 브리지에서는 not_connected인 이유

`village-bridge.mjs`의 `investment` 소스는 `readOnly:true, trading:false, status:'not_connected'` 로 **코드에 고정**돼 있습니다.
수집기는 `주식수익률` 탭을 읽어 9종목을 검증했지만, 계약을 고치지 않고 화면에 붙이면 계약 위반이므로
**읽기 결과는 연결 보고서에만** 남기고 브리지 상태는 그대로 두었습니다. 화면 표시는 계약 확장 승인 뒤에 가능합니다.

---

## 3-b. 교육 CRM (`CRM 교육 블로그 자동화`, FINAL-G02 추가)

`automation` 건물 안에 기존 뷰티·리빙과 **별도 영역**(`education_crm`)으로 붙였습니다.
새 건물을 만들지 않았고, 공통 계약·꼬미 DATA·Office 모듈은 한 줄도 고치지 않았습니다
(`integration/real-data/education/*` + 어댑터의 `readEducation` + 수집기의 `buildingAreas`).

| 항목 | 실측(2026-12-02 수집 회차) |
| --- | --- |
| 연결 상태 | `connected` — 4탭 전부 읽힘 (`콘텐츠관리` 30열 · `키워드관리` 9열 · `운영가이드` 2열 · `이미지라이브러리` 9열) |
| 콘텐츠관리 | 13행 · ID 누락 0 · 중복 0 · 발행완료 0 · `기획` 8 · `(미기입)` 5 |
| 검수 5종 | 완료 0 · 미완료 8 · 빈칸 5 (광고 표기·실사용 사실·이미지·가격/수수료·최종) |
| 콘텐츠 유형 | 가이드 6 · 비교 3 · 루틴 4 |
| 운영계정 | 교육 계정 4행(전부 기획) · 생활 계정 9행(기획 4 · 미기입 5) |
| 제휴사 | 2곳 — 8행(전부 기획) / 5행(상태 미기입). 설정 규칙으로 묶였고 `unmapped` 0 |
| 키워드관리 | 14행 · 메인 2 · 확장 8 · 구매의도 4 · 1순위 2 · `미검증` 14 |
| 운영가이드 | 46행 채움 · 43개 구분 |
| 이미지라이브러리 | 6행 · 전부 `직접촬영` · 사용 상태 `예정` |
| 수익 | **집계하지 않음** — `revenueExcluded: true`, `revenueSource: 'crm'` |

### 신규 제휴사 확장 (코드 수정 없음)

`integration/real-data/education/affiliates.mjs` 는 제휴사 이름을 모릅니다. 우선순위대로 찾습니다.

1. 시트에 `제휴사`·`파트너사`·`제휴처` 열이 있으면 그 칸 값 (새 제휴사 = 행만 추가)
2. 없으면 저장소 밖 설정(`education.affiliateRules`)의 열·접두 규칙 (새 제휴사 = 규칙 한 줄)
3. 그래도 없으면 `캠페인 ID` 접두(‘-’ 앞)로 그룹
4. 단서가 없으면 `미지정`

표시 이름이 설정에 없으면 시트 원문을 그대로 쓰고 `unmapped: true` 로 드러냅니다(이름을 만들지 않음).
이번 시트에는 제휴사 열이 없어 2번(규칙)으로 묶었고, 규칙에 없는 새 제휴사는 3번(캠페인 접두)으로 자동 등장합니다.
제휴 ID·할인코드·건당 수수료·정산 실입금은 **저장소 밖 설정에만** 두며 코드·문서·테스트에 적지 않습니다.

### 수익 중복 방지

- 교육 리포트는 `content`·`keywords`·`images`·`guides` 개수만 셉니다. 금액 필드가 없습니다
  (`EDUCATION_REPORT_HAS_NO_MONEY`).
- Office로 가는 지표에는 교육 출처가 하나도 없습니다(`OFFICE_APPLIED_METRICS_EXCLUDE_EDUCATION`,
  `OFFICE_SNAPSHOT_EXCLUDES_EDUCATION`). 실제 수익은 `crm` 소스에서만 셉니다.
- 제휴 정산은 저장소 밖 설정의 정산 건을 **기존 기록과 대조만** 합니다(`reconciliation.mjs`).
  후보는 ① 2026 기록·2027 원장(`legacy`/`ledger`) ② CRM 대시보드 `CRM_제휴성과` 월별 성과(`crm_affiliate`)입니다.
  같은 돈이 두 뷰에 보이면 한 번으로 셉니다. 한 출처에 같은 금액이 여러 건이면 `ambiguous`,
  같은 기록을 두 정산 건이 가리키면 `DUPLICATE_RECORD` 로 남깁니다.
- 원고 건수와 실제 판매·수익은 리포트에서 분리됩니다(`separation.contentCounted=true`,
  `revenueCounted=false`). 정산 금액은 교육 리포트가 아니라 대조 산출물(`affiliateRevenue`)에만 있습니다.

### 이번 대조 결과

- 제휴 정산 1건을 대조: **기존 기록에서 같은 기간·금액 0건 → `unrecorded`**.
  즉 아직 어느 수익 기록에도 잡히지 않았으므로 **이중 집계 0건**이고, 반대로 **수동 기록이 필요한 상태**입니다
  (승인 요청 A8-1).
- 같은 금액이 수익현황과 제휴성과 두 곳에 보이는 경우는 `matched` 한 번으로 처리합니다(테스트로 고정).

---

## 4. 승인 요청 목록

| # | 요청 | 왜 필요한가 | 없으면 |
| --- | --- | --- | --- |
| A1 | 2027 만다라트 64목표의 **계약 필드 확정**(목표값·단위·판정기준·수식·버킷 40 링크·기한·담당) | 시트에 목표 문장만 있고 값·판정 필드가 없음. 추정으로 채우면 가짜 값 | 생활/본사 건물 목표 데이터 없음(현재 `not_connected`) |
| A2 | 2027 KPI·로드맵 시트를 **DATA-07 계획 레코드**로 옮기는 방식 결정(시트에 계획 ID 열 추가 또는 어댑터 측 매핑 규칙 승인) | 표 구조가 계약과 다름 | 회의센터·본사 계획/알림 없음 |
| A3 | **학습 세션·독서 기록 원천** 지정(어디에 무엇을 기록할지) | 원천 자체가 없음 | 러닝센터 지표 없음 |
| A4 | **투자 소스 계약 확장**(`investment` 를 읽기 전용 실적으로 허용) | 브리지가 `not_connected` 고정 | 주식연구소 화면에 실데이터 표시 불가 |
| A5 | **Apps Script 웹앱 배포·RTDB `/private` 규칙 반영**(비공개 전송 경로 개통) | 브리지·스냅샷은 로컬에서만 검증됨. 화면 전송은 인증 경로 필요 | 화면에는 계속 `not_connected`/데모만 |
| A6 | 블로그 **생활건강 계정**을 DATA-03 계정으로 추가할지 | 리빙 시트 `콘텐츠관리`에 `생활건강` 행이 섞여 있어 현재는 제외(B2) | 생활건강 발행 실적이 집계에서 빠짐 |
| A7 | Sheets 읽기 **쿼터 운영안**(수집 주기·호출 간격) | 이번 회차에 반복 검증으로 429 소진. 정기 수집은 간격·시간대 합의 필요 | 뷰티 시트 정규화가 회차마다 실패할 수 있음 |
| A8-1 | 교육 제휴 정산 1건을 **어느 기록에 넣을지** 결정(CRM 대시보드 `CRM_제휴성과` 월별 행 추가 vs 2026 수익현황) | 대조 결과 기존 기록에 같은 기간·금액이 0건(`unrecorded`). 지금은 어디에도 안 잡혀 있다 | 이중 집계는 없지만 실제 수익 집계에서도 빠져 있음 |
| A8-2 | 교육 CRM `키워드관리`·`이미지라이브러리`에 **제휴사 또는 콘텐츠 ID 연결 규칙** 유지 | 콘텐츠 ID가 빈 키워드 6행, `공용` 이미지 6행은 제휴사를 알 수 없어 `미지정`으로 남음 | 제휴사별 키워드·이미지 수치가 실제보다 적게 보임 |

승인 없이 이미 가능한 것: 위 5개 `connected` 대상의 **읽기 전용 수집·검증**(현재 구현), `--print` 상태 확인,
로컬 스냅샷 생성. 승인 없이 하지 않은 것: 배포, 규칙 변경, RTDB 쓰기, 공유 설정 변경, 원본 수정.

---

## 5. 실행·검증 명령

```bash
node scripts/real-data/collect.mjs --print          # 11개 상태 요약(값 없음)
node tests/real-data/catalog.test.mjs               # 18 그룹
node tests/real-data/provider.test.mjs              # 13 그룹 (쓰기 명령 거부·429 재시도 포함)
node tests/real-data/readers.test.mjs               # 17 그룹
node tests/real-data/education.test.mjs             # 20 그룹 (교육 CRM·제휴사 확장·수익 중복 방지)
node tests/real-data/collect.test.mjs               # 13 그룹
node tests/real-data/privacy.test.mjs               # 7 그룹
node integration/scripts/run-tests.mjs              # 통합 전체 — 실패 6건은 기준 브랜치에서도 동일
```

`run-tests.mjs` 결과: **60파일 중 54 통과 / 6 실패**. 6건은 이번 브랜치가 아니라
`origin/feature/village-final-integration`(`5c146d3`)에서도 **똑같이 실패**하는 기존 항목입니다
(`ceo-workspace`·`village-live-contract`·`village-rc1-chat`·`chat`·`directives`·`message-security/execution-path`).
각 실패의 원인·영향·조치는 `docs/FINAL-G02-R1-포로리-인계.md` §10-1.
---

## 6. 이번 회차에 하지 않은 것

- 원본 시트·노션·캘린더·드라이브 **수정 0건**, 공유 설정 변경 0건
- Apps Script **배포 0건**, RTDB `/officeData`·`/private` **쓰기 0건**, Firebase 규칙 변경 0건
- `main`·타 브랜치 병합·푸시 0건 (내 브랜치만 푸시)
- 유료 API·신규 계정·추가 비용 0원

---

## 7. R1 후속 마무리 (2026-12-02)

`[FINAL-G02-R1]` A1~A10 을 같은 브랜치에서 마쳤습니다. 상세는 `docs/FINAL-G02-R1-포로리-인계.md`.

| 항목 | 결과 |
| --- | --- |
| A1 만다라트 | 판독 버그 정정 → **8영역 64/64칸(빈칸 0, ●25·○39)**, 요약표 순서 일치, KPI 12/12 참조. 계약 필드 7종·목표 ID·버킷 40 링크는 없음 |
| A2 로드맵 | 55줄 → 계획 레코드 40(분기 4·월 36), 월 12/12·분기 4/4 커버, KPI #1~#12 일치. 목표 ID·계획 ID 열 없음 |
| A3 Learning | 허브만 읽힘, 학습·독서 원천 없음 → `not_connected`. AI 요약 가드 3/3 통과 |
| A4 주식 | 보유 9 · 실현 15 분리, 수량 미기입 2행 null 유지(보정 0) |
| A5 배포 준비 | `deploy/preflight.mjs` 19/19, **배포 0** |
| A6 생활건강 | 리빙과 **같은 시트·같은 탭의 다른 계정**(리빙 34·생활건강 48) → 별도 소스 등록 금지 |
| A7 쿼터 | 캐시·변경분(5대상 재사용)·간격+지터·지수 백오프·범위 자동 분할 → 429 3회→0회 |
| A8 교육 CRM | 테스트 20/20, 중복 방지 6/6, 정산 1건 `matched` |
| A9 5개 건물 | 자동화·수익 connected / 러닝·주식·Life House not_connected + 사유 코드 |
| A10 | 기준 실패 6건 원인·영향·조치 + 4단계 검증(읽기 11/11·정규화 5·브리지 3·화면 0) |

이번 회차에 발견해 고친 소스 변경 2건:
- 2026 기록 탭 이름 변경 `전체 수익현황` → **`2026 수익현황`** (별칭 순서로 읽고 `B8` 기록)
- `gog` 출력 캡처 한도 초과가 `RATE_LIMITED` 로 오분류 → `RESPONSE_TOO_LARGE` 로 분리하고 **범위 열 분할**로 읽기 성공
