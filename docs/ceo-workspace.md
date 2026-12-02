# CEO WORKSPACE (W0~W2) — 일정·마감·브리핑·직원 병목

`village-s0.html`에 기존 RTDB(`/officeData`)의 일정·마감·승인·루틴을 **읽기 전용**으로 승계하고,
매일 보는 3종 뷰(마감 센터·통합 수신함·직원 병목)를 붙인 작업입니다.
기준: `feature/village-master-integration` (base `e7f27c4`, MASTER-INTEGRATION 적용 뒤)

- 결정: 채티 2026-12-01 21:2x (W0~W2 즉시·W3 이후 후속), 대표님 추가 승인(직원 8상태·병목·저장 분리)
- 제한: `main`·`index.html` 무수정, `/officeData` 쓰기 금지, 운영 규칙 변경 금지, 추가 비용 0원

## 1. 파일

| 파일 | 역할 |
| --- | --- |
| `js/village-office-data.src.js` | `/officeData` 모양 읽기 레이어 + 합성 fixture. 기본 `live`(FINAL-P07 3단계 승인, 읽기 전용), `?demo=1` 합성. 세션 ID 토큰이 없으면 값을 만들지 않음 |
| `js/village-ceo.src.js` | 순수 계산 — D-day 3구간, 마감 정규화·합성, 직원 8상태, 병목(장시간·순환·인계 제안), 브리핑, 수신함, `/village` 설계 |
| `js/village-integration.src.js` | 파사드. `officeData`·`schedule`·`deadlines`·`ceoBriefing`·`inbox`·`staffBoard`·`bottlenecks`·`villageStore` 노출 |
| `js/village-integration.js` | esbuild 번들(재생성 대상) |
| `village-s0.html` | 헤더 통합 칩 1개, 브리핑 실데이터·접기, 통합 일정 모달, 드로어 탭 마감·수신함, 직원 병목 |
| `tests/integration/ceo-workspace.test.mjs` | 계산 규칙 16그룹 |

## 2. 데이터 저장 구조 (분리 승인, 쓰기는 꺼짐)

```
/officeData   ← 자동화가 PUT 전체 교체하는 원본. 화면은 읽기만 한다.
/village      ← 사용자 생성 데이터·업무 기록 예정 영역. 지금은 설계만(writeEnabled:false)
/village/tasks/{id} · /village/ideas/{id} · /village/notes/{id} · /village/meta
```

- `/officeData` 아래에 사용자 데이터를 두지 않는다(다음 파트 푸시에서 사라짐).
- 규칙 반영·쓰기 활성화는 **대표님 승인 후**. 그 전에는 이 화면이 아무것도 쓰지 않는다(`villageStorePlan()`).

## 3. 정직성 규칙 (화면에 고정)

| 규칙 | 구현 |
| --- | --- |
| 확인되지 않은 토큰·진행률을 만들지 않는다 | `quota.tokenBalance`는 항상 `null`. 토큰은 `quota_status`(담당자 보고)만 표시 |
| 직원 보고와 실측을 구분한다 | `evidence`: `보고` / `실측` / `오래된 보고` / `미확인` 배지 |
| 오래된 상태를 최신으로 쓰지 않는다 | 보고 6시간 초과 → `stale`, 상태는 `unknown`으로 두지 않되 근거를 `오래된 보고`로 표기 |
| 일정 제목으로 건물을 추측하지 않는다 | 일정은 본사 전체 1곳에서만, 건물별 필터는 확인된 담당자(마감·승인·루틴)에만 |
| 캘린더에 쓰지 않는다 | 마감은 화면에서 합성. 숨김은 브라우저 로컬(실연결 후 기존 숨김 저장소 사용) |
| 승인은 실행이 아니다 | 수신함은 `index.html` 승인함 확인·문구 복사 안내만 |

## 4. 직원 8상태

`업무 진행 중 · 토큰 소진 · 다른 담당자 산출물 대기 · 사용자 승인 대기 · 기술 오류 · 업무 완료 · 휴식 중 · 상태 미확인`

판정 우선순위: 토큰 소진(보고) → 기술 오류(`blockers`) → 승인 대기(pending 승인) → 산출물 대기(업무의 `waitingOn`) → 휴식/대기(보고)
→ 진행 중(업무 스토어) → 오늘 완료 → 미확인.
중단(`blocked`)됐는데 `waitingOn`이 없으면 **대기 상대를 지어내지 않고** `상태 미확인`으로 둔다.

병목: ① 토큰 소진 → 인계 후보 제안(승인 후 실행) ② 산출물 대기 → 독립 가능 업무 제안 ③ 승인 대기 → 대표님 승인 필요
④ 기술 오류 → 원인 확인 ⑤ 6시간 초과는 `장시간 대기` ⑥ A↔B 서로 기다리면 `순환 대기` 1건으로 표시.

## 5. 화면 배치 (새 크롬 최소)

| 요소 | 위치 | 모바일 390 |
| --- | --- | --- |
| 일정·마감 통합 칩 | 헤더 `#socChip` 1개 (`일정 2건 · 마감 1건`) | `mobilebar` 3번째 칩(`오늘 2건 · 마감 1`) |
| 브리핑 5줄·신선도·병목 | 우측 패널 `CEO 모닝 브리핑` 탭, 상세 접기 | 하단 시트, **자동 오픈 없음** |
| 통합 일정 | 모달(주간 7일 + 마감 합성 + 완료 숨김/복원) | 전체 높이 시트 |
| 마감 센터 · 통합 수신함 | 드로어 탭 추가(`알림`·`승인` 옆) | 드로어 92vw, 탭 4개(166px) |
| 직원 병목 | `건물·직원` 탭 안 `직원 상태 · 병목` | 동일 |

3D: DOM만 추가 — 캔버스에 그린 것 없음, 새 건물 0, 독 버튼 수 그대로(모바일 5열 유지).

## 6. 검증

| 항목 | 결과 |
| --- | --- |
| `node integration/scripts/run-tests.mjs --all` | **40파일 exit 0** |
| `node scripts/village-integration-selftest.mjs` | **28/28** |
| `tests/integration/ceo-workspace.test.mjs` | 16그룹 PASS (D-day·미분류·stale·순환·인계·수신함·저장 분리) |
| PC 1920×993 (demo/public) | 콘솔 오류 0, 문서폭 1920(넘침 0), 칩·브리핑·모달·드로어·패널 동작 |
| 모바일 390×844 (`preview/mobile390-ceo.html`) | 콘솔 오류 0, 문서폭 390, mobilebar 3칩 합계 281px, 드로어 탭 166px, 독 5열×2행 |

## 7. 아직 연결하지 않은 것 (승인·데이터 대기)

1. 실제 인증·`/officeData` GET (Google 로그인 재사용 — 꼬미 인증 모듈과 중복 구현하지 않고 adapter 주입만 준비)
2. `/village` 규칙 반영·쓰기 활성화
3. `/private` 규칙·Apps Script 배포·허용 UID·첫 시트 읽기
4. 완료 숨김의 RTDB 반영(`weeklyScheduleHidden` PATCH) — 지금은 브라우저 로컬
5. 수익·입금(원장 파이프라인, W4c) · 아이디어 보관함(W3) · 전사 칸반(W4b) · 퇴근 브리핑 자동 게시(W4a)
6. 마감 `kind`·`projectKey`의 파트 JSON 원본 반영(소유자 협의 후)

## 8. Office 패치 0001 적용 (2026-12-01, 채티 기술 승인)

채티 판정에 따라 **공통 계약 FINAL이 적용된 이 통합 브랜치에서만** Office 패치 0001을 적용했습니다
(곰뎅 원본 브랜치 `8dc3ce1`은 동결 유지, 중복 적용 없음).

- 변경: `modules/office/village-view.mjs` — 하드코딩 `buildingMappingStatus: "pending"` → 계약 값 `BUILDING_MAPPING_STATUS` 읽기
- 검증: 계약 `contracts/shared-schema.json`의 `buildingMappingStatus = confirmed` + 확정표(`integration/contract/mapping.mjs`)에서 건물 10개가 모두 매핑(`life`→`lifehouse`)임을 확인 → `confirmed`가 사실과 일치
- 적합성: KNOWN **2 → 1** (남은 1건은 Data 미러 `12608d3` 동결의 `pending`, 꼬미 소관)
- 테스트 갱신: `tests/integration/conformance.test.mjs`(KNOWN 1·플래그 confirmed·이미 적용 상태 검사), `tests/office/office-integration.test.mjs`(confirmed)
- `integration/scripts/verify-patch.mjs`: 이미 적용된 트리에서는 `PATCH-ALREADY-APPLIED OK`로 통과
- 되돌리기: `git apply -R integration/patches/0001-office-mapping-flag.patch` (테스트 2곳의 기대값도 함께 원복)
