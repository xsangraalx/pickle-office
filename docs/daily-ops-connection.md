# FINAL-K03 — AI Village 실사용 업무 데이터 연결 보고서

기준: `origin/feature/village-real-data-connection`(`94f4530`)에서 분기한 **`feature/village-daily-ops-data`**
· 2026-12-02 · 꼬미 피클 · 추가 비용 0원

> 이 문서에는 실제 시트 ID·이메일·전화번호·금액·문서 URL이 포함되지 않습니다.
> 실데이터 스냅샷은 `private-data/daily-ops/<시각>/daily-ops-snapshot.json`(저장소 밖, `.gitignore`)에만 저장됩니다.

---

## 1. 연결 범위 및 곰뎅(`FINAL-G02`)과의 역할 분담

- 곰뎅(`integration/real-data/` @ `94f4530`): 10개 대상 읽기 전용 수집·계약 브리지(`village-bridge.mjs`·`office-link.mjs`) 담당.
- 꼬미(`integration/daily-ops/` · `scripts/daily-ops/collect.py`): 사용자가 매일 확인하는 **5대 실사용 업무 데이터** 연결 및 중복 제거·CEO 브리핑 산출 담당.
- 원본 시트 수정 **0건**, 수익 관리 시트 수식 개편 **0건**, RTDB 쓰기/운영 배포 **0건**(FINAL-P07 3단계에서 `LIVE_DATA_APPROVED = true` — `/officeData` 읽기 전용만).

---

## 2. 5대 업무 데이터 실측 연결 결과 (2026-12-02 기준)

| 영역 | 세부 대상 | 연결 상태 | 실측 건수 | 비고 |
| --- | --- | --- | --- | --- |
| 1. 체험단 통합 마감 | 제품 / 방문 / 기자단 / 구매평 / 공동구매 / 브컨 / 기타 CRM (7종) | `connected` | 총 439건 (제품 138 · 방문 38 · 기자단 169 · 구매평 0 · 공구 75 · 브컨 17 · CRM 2) | 마감일·방문일·발행·제출 여부·원본 행 참조 연결 |
| 2. 콘텐츠 업무 현황 | 뷰티 / 리빙 / 교육 CRM(스픽·스터디파이) / 다원 / 브릿지웍스 (5채널) | `connected` (4) / `unconfirmed` (1) | 뷰티 204 · 리빙 105 · 교육 CRM 13 · 다원 48 · 브릿지웍스 0 | 브릿지웍스 대행 전용 시트 부재 → `unconfirmed`(미확인) 표시 |
| 3. 통합 일정 | Google Calendar 2계정 + 체험단·콘텐츠 마감 | `connected` | 원시 448건 → 중복 제거 후 439건 (**9건 중복 제거**) | 오늘 마감 3 · D-1 0 · D-3 2 · 기한 초과 6 · 이번 주 6 · 완료 417 |
| 4. 업무 결과 연결 | 원고 ID · 업무 ID · 원본 시트 · 보고 참조 | `connected` | `linkWorkResults()`로 업무 패널 항목 매핑 | `integration/daily-ops/adapters.mjs` |
| 5. CEO 브리핑 | 오늘 할 일 · 임박 마감 · 검수 필요 · 미완료 · 승인 대기 | `connected` | 오늘 할 일 3 · 임박 마감 11 · 검수 필요 84 | 추정치 없이 실제 정규화 데이터만 집계 |

---

## 3. 포로리(`[FINAL-P05]`) 공동 검증 연동 포인트

- `feature/village-final-integration`(`5c146d3`) 통합 시 `integration/daily-ops/{schema,adapters,briefing}.mjs`를 그대로 import해 업무 패널 및 브리핑 위젯에 연결할 수 있습니다.
- 공개 저장소에는 코드·문서·합성(`SYNTH`) 테스트만 두고, 실데이터 스냅샷은 `private-data/daily-ops/`로 분리되어 있습니다.

---

## 4. FINAL-K04 감사 지적 보완 (2026-12-02)

꼬미 `[FINAL-K04]` 전수 감사 지적 1~5번과, 그 위에서 남아 있던 중복 제거 매칭 미비를 보완했습니다. 새 기능은 없고 파서·매핑 정합성만 다룹니다.

| 지적 | 보완 | 위치 |
| --- | --- | --- |
| ① 연도 없는 `MM/DD`(`11/24(화)`, `12/2(수) 오후 18:30`) → `null` | 기준 연도(기본 현재 연도)로 파싱. 실시트에서 마감일을 잃던 방문·제품 행이 복구됨 | `normalizeDate()` / `norm_date()` |
| ② 다일 일정이 `start.date` 때문에 `overdue` | `end.date`(배타 종료 −1일) 기준으로 진행 중(`this_week`·`due_today`) 처리 | `classifyScheduleBucket()` / `classify_bucket()` |
| ② 캘린더 `[공구 콘텐츠 마감] 오페라 립틴트` ↔ 시트 긴 상품명 미매칭 | 접두사(선두 대괄호)만 걷어내고 제목 핵심어(토큰) 부분집합으로 같은 날짜 병합(완료 건 우선). 오병합 방지를 위해 한 단어 제목은 3자 이상만 인정 | `buildDedupKey()`·`buildDedupTokens()`·`mergeUnifiedSchedule()` |
| ② 취소·보류 항목 `overdue` 오탐 | 공구 취소/보류는 완료 취급, 콘텐츠 `보류`는 `hold` 상태로 두고 마감 집계·미완료 업무에서 제외 | `collect.py` 공동구매·`normalizeCampaignItems()`·`briefing.mjs` |
| ③ `원고완료`·`발행대기`·`보류`·`초안`·`예약완료` → `unconfirmed` | `drafted`/`scheduled`/`hold`/`planned`로 매핑(미확인 0건) | `CONTENT_STATUS_MAP`·`map_status` |
| ④ 이미지·검수 상태 열 누락 | 뷰티/리빙 이미지상태(17열)·자동체크(25열), 다원 출처 검수상태(16열)·이미지 구성, 교육 CRM 이미지/체크 열을 읽어 `imageStatus`·`reviewStatus`·`checkStatus`로 전달 | `collect_contents()`·`normalizeContentItems()` |
| ⑤ 제목·URL 없이 날짜만 있는 공란 행 | 기자단은 제목 없으면 URL로 대체, 둘 다 없으면 제외. 어댑터도 같은 규칙으로 한 번 더 거름 | `collect_campaigns()`·`normalize*Items()` |

검증(2026-12-02): `node tests/daily-ops/daily-ops.test.mjs` · `privacy.test.mjs` PASS, `run-tests.mjs --all` 95파일 exit 0, 프라이버시 스캔 0건. 실시트 대조에서 뷰티·리빙 상태 미확인 0건, 다원 `예약완료` 12건이 `scheduled`로, `11/24(화)` 형식 마감일 복구 2건을 확인했습니다.
- 교육 CRM 이미지/검수 열(14·16~19열)은 감사 시트 원본이 이 저장소에 없어 **열 위치가 실측되지 않았습니다**. 스픽 시트 사본으로 한 번 확인이 필요합니다.

---

## 5. FINAL-K05 통합 일정 고도화 · 키즈노트 · 감시 백업 (2026-12-02)

1. **통합 일정 10종 유형 분류 (`schema.mjs` · `adapters.mjs` · `briefing.mjs`)**
   - `[방문]`, `[꼬미]`, `[곰뎅]`, `[핏챌린저]`, `[기자단]`, `[공구]`, `[대행]`, `[정산]`, `[개인]`, `[유치원]` 공통 메타(`categoryKey`, `categoryTag`, `badge`, `ownerAgent`, `displayTitle`)를 통합 일정(`mergeUnifiedSchedule`), 마감센터(`buildDeadlineItems`), CEO 브리핑(`buildCeoBriefing`)에 동일 적용.
   - `classifyScheduleCategory()`는 원본 출처·캠페인 유형·채널·캘린더 계정·명시적 접두사만 근거로 분류하며, 확인 불가 시 `unconfirmed`(`categoryTag: null`)로 남겨 임의 추정을 차단.
2. **키즈노트 전담 관리 (`integration/daily-ops/kidsnote.mjs`)**
   - 공지 유형(`school`/`class`), 게시일, 행사일, 마감일, 준비물, 제출물, 신청서, 학부모 확인 필요 여부, 긴급 여부, 수정/취소 상태를 정규화.
   - 일정이 있는 공지는 통합 일정에 `[유치원]`으로 병합(기존 캘린더와 중복 제거), 날짜 없는 일반 공지는 CEO 브리핑 `kindergartenNotices`로 분리.
   - 자녀 개인정보·사진·상세 공지 원문은 공개 저장소에 저장하지 않고 정규화 단계에서도 차단.
3. **직원 응답 감시 1차 백업 (`integration/daily-ops/watch-backup.mjs`)**
   - 뭉치 감시 중단 시 1차 백업 인계, 뭉치 본인 무응답 포함 5분 초과 시 `delayed`, 실제 토큰 소진 확인 시에만 `token_exhausted`, `alreadyAlertedIds`로 중복 알림 방지, 뭉치 복귀 시 정상화.

---

## 6. VILLAGE-V1.1-K SNS · 체험단 · 수익 · 만다라트 · 감시 2차 인계 (2026-12-02)

1. **SNS 3계정 독립 관리 (`integration/daily-ops/sns.mjs`)**: `mirca1004`(솔직한꼬미)·`xsangraalx`(매력녀곰뎅)·`tatu1545`(핏챌린저) 분리, 블스피 실측/마지막 확인값만 표시, 중복 수집 차단.
2. **체험단 정렬·필터 (`adapters.mjs`)**: `filterAndSortCampaigns()`로 완료 건 기본 숨김, 마감일 순 정렬, 원본 링크 제공.
3. **수익관리센터 (`integration/daily-ops/revenue.mjs`)**: 원화 정수(`KRW`) 기준 목표/달성/남은금액/예상·확정·실입금/근로·사업·투자수익 정규화(원본 시트·수식 미변경).
4. **만다라트 지원 (`integration/daily-ops/mandalart-support.mjs`)**: 8대 영역·64목표·40버킷리스트 구조 유지, 비공개 JSON 부재 시 `unconfirmed` 표기.
5. **감시 2차 인계 (`watch-backup.mjs`)**: 뭉치 → 꼬미 → 포로리(`escalateToPorori`) 2차 백업 체인 반영.
