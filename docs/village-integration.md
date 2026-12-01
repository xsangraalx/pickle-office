# VILLAGE-INTEGRATION — Office · Data 모듈 연동

`village-s0.html`(3D 마을)와 Office 모듈(`modules/office`, 곰뎅) · Data 모듈(`modules/data`, 꼬미)을 잇는 계층.
화면은 **`js/village-integration.js` 파사드 하나**만 호출하고, 모듈 내부는 건드리지 않는다.

- 소스: `js/village-integration.src.js`
- 번들: `js/village-integration.js` (esbuild, ESM, 외부 의존 0)
- 자체 점검: `node scripts/village-integration-selftest.mjs` → 15/15
- 기준 커밋: `9a3d8e7` (S1-B~D) 위에서 작업, `main`·`village.html` 무수정

```bash
# 번들 재생성 (소스 수정 시)
npx esbuild js/village-integration.src.js --bundle --format=esm --target=es2020 --minify \
  --outfile=js/village-integration.js
```

## 1. 건물 ID 매핑 (`BUILDING_ID_MAP`)

공통 계약 `contracts/shared-schema.json`의 `buildingIds` 10개와 3D 화면 `BUILDINGS` 10개를 대조했다.
9개는 그대로 일치하고, Life House만 다르다.

| 3D 화면 ID | 계약 ID | 상태 |
| --- | --- | --- |
| `hq` | `hq` | 일치 |
| `meeting` | `meeting` | 일치 |
| `poniq` | `poniq` | 일치 |
| `automation` | `automation` | 일치 |
| `revenue` | `revenue` | 일치 |
| `learning` | `learning` | 일치 |
| `investment` | `investment` | 일치 |
| `cafe` | `cafe` | 일치 |
| `residence` | `residence` | 일치 |
| `life` | `lifehouse` | **매핑** (3D ID `life` → 계약 `lifehouse`) |

3D 화면 ID는 그대로 두고 파사드에서 매핑한다(기존 앵커·NAV·저장된 선택 상태 보존).
Data 브리지의 `BUILDING_MODULES`는 계약 ID 기준으로 조회한다.

## 2. 직원 ID 매핑 (`STAFF_ID_MAP`)

| 3D 화면 ID | 계약 직원 ID | 상태 |
| --- | --- | --- |
| `gomdeng` (곰뎅) | `gomdeng` | 연결 |
| `chati` (채티) | `chatty` | 연결 |
| `kkoomi` (꼬미) | `kkomi` | 연결 |
| `porori` (포로리) | `porori` | 연결 |
| `mungchi` (뭉치) | — | **미연결** (계약 직원 ID 미등록) |
| `buffett` (버핏) | — | **미연결** (계약 예약 ID `reservedStaffIds`) |

계약 미등록 캐릭터는 Office 상태를 만들지 않고 `미연결`로만 표기한다. 3D 캐릭터는 계속 움직인다(연출).

## 3. Office 연결

| 기능 | 연결 방식 | 공개 모드 | 합성 데모(`?demo=1`) |
| --- | --- | --- | --- |
| 직원 현황 | `staffStore` → `bridge.getCharacters()` | 상태 미확인 / 미연결 | 합성 보고 상태 + `합성` 배지 |
| 실제 업무 상태 | `staff.status_reported` 보고 기반 | `unknown` | 보고 상태(합성) |
| 업무 지시 | `taskStore.create` + `ready` | 전송 안 함(연동 대기) | 인메모리 업무 생성(저장 없음) |
| 승인 대기 | `approvalStore.request` / `bridge.getSnapshot().approvals` | `—` | 대기 건수(합성) |
| 알림 | `notificationStore` | 연동 대기 | 알림 목록(합성) |
| 모닝 브리핑 | `briefingService.generate()` | 값 없음(연동 대기) | 합성 요약 |
| 활동 기록 | `activityLog` (bridge가 이벤트로 기록) | 표시 안 함 | 최근 기록(합성) |

우측 패널(건물·직원 / CEO 모닝 브리핑), 알림 드로어, 승인 드로어, 하단 독(활동 기록)을 그대로 재사용한다.

## 4. Data 연결

| 건물 | 모듈 | 화면 |
| --- | --- | --- |
| `hq` | registry · validation · kpi · revenue | 연결 상태·출처만, 값 비공개 |
| `meeting` | kpi · validation | 연결 상태·출처만 |
| `poniq` | kpi | **보류** (계약 전까지 데이터 미연결) |
| `automation` | blog | 연결 상태·출처만 |
| `revenue` | revenue · crm | 연결 상태·출처만 |
| `learning` | learning | 연결 상태·출처만 |
| `investment` | investment | 읽기 전용 표기 |
| `cafe` · `residence` | — | `NO_PERFORMANCE_LINK` |
| `life` → `lifehouse` | mandalart · kpi | 연결 상태·출처만 (매핑 표기) |

공개 화면은 Data 브리지의 `snapshot({audience:'public'})`만 쓴다 — 값은 항상 `null`, 연결·최신성 상태만 온다.
합성 데모는 `demoData`(고정 스칼라)로만 값을 넣고 `{synthetic:true}`로 표시한다. 실제 데이터에서 만들지 않는다.

## 5. 실제 상태 vs 캐릭터 연출

- 3D 캐릭터 라벨·행동은 항상 `연출` 배지가 붙은 더미다(`ACTOR_ROUTINE`, `dummy:true`).
- 패널의 `화면 연출` 값과 `업무 상태(Office)` 값을 분리해 표시한다.
- 캐릭터 행동은 `activityLog`에 기록하지 않는다 — 연출은 실적이 아니다.
- Office 상태가 `unknown`이면 `상태 미확인`으로 표기하고, 임의의 진행률을 만들지 않는다.

## 6. 보안 경계

- 공개 모드: 업무 제목·건수·알림·승인·수익 값은 파사드가 화면으로 내보내지 않는다(`null`).
- 비공개 전송(`PRIVATE_AUTH_TRANSPORT`)과 서버 인증은 아직 없다 → 값은 `비공개 · 전송 대기`.
- 합성 데모 값은 코드에 고정된 상수이며 개인정보·금액·토큰을 포함하지 않는다.
- 화면은 `localStorage`에 데모 업무를 저장하지 않는다(새로고침 시 초기화).
- 포니크 데이터는 보류 상태로만 표시한다.

## 7. 검증 (실측)

커밋 `9101d76` 기준.

### 자체 점검
- `node scripts/village-integration-selftest.mjs` → **15/15 PASS**
  (건물 매핑 10, 계약 ID 중복 없음·`lifehouse` 포함, 직원 매핑 6/연결 4, 미연결 unknown,
  데모 업무·승인·알림·활동 기록, 공개 값 없음, 지시 차단/생성, 민감 키 없음, 비공개 전송 대기)
- 브라우저에서 `PAV_SYSTEM.selfTest()`도 15/15.

### 기존 모듈 회귀
- `tests/contracts` 1 + `tests/office` 15 + `tests/data` 13 = **29파일 전부 exit 0**

### 브라우저 E2E (PC 1920×993 · 모바일 390×844)
| 항목 | 공개 모드(`village-s0.html`) | 합성 데모(`?demo=1`) |
| --- | --- | --- |
| 콘솔 오류(`window.__pavErrors`) | 0건 | 0건 |
| 시스템 칩 / 배지 | `Office·Data 연동 대기` | `합성 데모` |
| 승인 배지 | `—` | `1` (툴팁: 대기 1건 · 합성 데모) |
| 직원 업무 상태 | 상태 미확인 / 미연결 | 업무 중·검토 중·업무 중단 + `합성` |
| 업무 건수 | `— · 연동 대기` | 진행 2 · 전체 2 (본사 기준) |
| 알림 | 연동 대기 안내 | 3건(마감 초과·승인·중단) |
| 활동 기록 | 연동 대기 안내 | 8건(모듈 이벤트) |
| 데이터 연결 | 미연결 · 출처별 – | 미연결 + `합성 데모 값` |
| 업무 지시 | 전송 안 함(토스트) | 업무 1건 생성(4→5, 저장 없음) |
| 3D 클릭 → 패널 | 러닝센터 정상 | 정상 |
| 보기 전환(마을/내부/외관·밤) | 정상 | 정상 |
| `?dev=1` 컨트롤·계측 | draw 73(내부)/113(마을) · tri 117.7k/136.4k | 동일 |

- 건물별 확인: `poniq` → **보류**, `life` → `lifehouse` 매핑 표기 + 만다라트·KPI, `cafe` → `NO_PERFORMANCE_LINK`(성과 데이터 없음).
- 모바일 390: 가로 넘침 없음(`scrollWidth 390`), 시트가 하단 독 위에서 열리고 내부 스크롤로 Office·Data 섹션 확인.
- `main`·`village.html` 무수정, 추가 비용 0원(무료 CDN·정적 호스팅만 사용).

## 8. 남은 것 (CONTRACT_PENDING / BLOCKERS)

- `PRIVATE_AUTH_TRANSPORT` — 비공개 데이터 전송·서버 인증 없음. 실제 값 표시 불가.
- `buildingMappingStatus` — 이 문서의 매핑표로 3D↔계약 ID를 확정했으나, 계약 원본의 상태 값은 `pending`(계약 소유자 갱신 필요).
- Data→Office 어댑터(`office-link.mjs`, 꼬미 보고 dca8047)는 현재 원격 브랜치에 없어 연결하지 않았다. Data 브리지 공개 스냅샷과 Office 브리지를 화면에서 각각 연결했다.
- 예약 이벤트(`office_05` 브리핑, `system_monitor`, `data_integration source.checked`)는 어댑터 계약 전까지 비활성.

## 9. 최신 모듈 동기화 (VILLAGE-FINAL-SYNC, 커밋 d55d163)

채티 판정(CONDITIONAL PASS)의 병목 지적에 따라 원격을 다시 fetch해 최신 커밋을 병합하고 파사드 내부를 단일 경로로 바꿨다.

| 모듈 | 병합한 원격 | 내용 |
| --- | --- | --- |
| Data | `origin/feature/village-data-integration` **dca8047** | DATA-FIX-04(F18 고정 스키마), 공통 계약 미러(e2dbb24), Data→Office 어댑터(`office-link.mjs`) |
| Office | `origin/feature/village-office-system` **3db726a** | SC-02-A-FIX-02, OFFICE-INTEGRATION(`integration.mjs`·`data-bridge.mjs`·`village-view.mjs`) |

- 파사드는 이제 `createIntegratedOffice()`(Office 통합 진입점)로 업무·상태·승인·알림·브리핑·활동을 한 번에 묶고,
  `pushToOffice(office.dataBridge, dataBridge, {audience:'public'})`로 **Data → Office 단일 연결 경로**를 사용한다.
- 합성 데모 값은 F18 규칙대로 `PUBLIC_DEMO_FIXTURE`(고정 스키마)만 사용한다. 임의 객체는 브리지가 거부한다.
- 번들 재생성: `js/village-integration.js` (179KB).
- 테스트: `tests/contracts` 1 + `tests/office` 18 + `tests/data` 15 = 34파일 중 **33 통과**.
  `tests/office/office-integration.test.mjs` 1건은 **곰뎅 브랜치 3db726a 자체에서도 동일하게 실패**한다
  (`승인 요청 알림이 뷰에 보인다` assert). 통합 병합으로 생긴 문제가 아니며, Office 담당 수정 대상이다.
- 브라우저 재검증(커밋 d55d163): 공개 모드·합성 데모 양쪽 콘솔 오류 0건, 승인 배지 `—`/`1`,
  `dataOfficeLink accepted=true`, 자체 점검 15/15, draw 73(내부).

## 10. 최종 판정 (채티, RELEASE-CANDIDATE / FINAL-BLOCKER-CLEARANCE)

- **담당 범위 PASS / 최종 통합 대기** (통합 커밋 `d405708`).
- 사용자 조작 검수 전 항목 PASS로 인정: 통합 검색·건물 이동, 건물 선택·정보 패널, 직원 정보, 업무 지시(합성 데모), CEO 모닝 브리핑(합성 데모), 알림센터(합성 데모), 활동 기록(합성 데모), 만다라트 진입(경로만).
- 동일 버전 반복 테스트는 불필요. 남은 병목은 곰뎅(RC-01·GAP1·2), 꼬미(GAP1~4), 채티(공통 계약 건물 ID 확정·비공개 인증 구조) 담당이며, 그 수정 커밋이 원격에 올라오면 포로리가 병합→번들 재생성→34파일 회귀→브라우저 통합 테스트를 수행한다(RC-07).
- 원격 재확인(19:05 KST): Data `dca8047`, Office `3db726a`, 통합 브랜치 `d405708` — 새 수정 커밋 없음.

## 11. MASTER-INTEGRATION 적용 (MASTER-INTEGRATION-SECURITY-FINAL, 2026-12-01)

채티 승인(2026-12-01 21:2x)에 따라 `feature/master-integration`(HEAD `038dd78`)의 **public 패키지**를
`feature/village-phase1-1-s1a`(`e7f27c4`) 위에 적용했다. `index.html`·`village.html`은 덮어쓰지 않았고
(대표님 지시), 3D·Life Planner 작업물(`e7f27c4`)은 그대로 보존했다.

| 항목 | 내용 |
| --- | --- |
| 계약 | `contracts/shared-contract.mjs`·`shared-schema.json` **교체** (V1.0.0 FINAL, `UID_NOT_ALLOWED` 포함) |
| 통합 | `integration/**` 신규 — 적합성(`conformance.mjs`)·확정표(`contract/mapping.mjs`·`scene-scan.mjs`)·GAP4 가드(`link/office-push-guard.mjs`)·실행 계약(`execution/task-flow.mjs`)·패치 `0001`(미적용)·검증 스크립트·문서 |
| 모듈 | `modules/data/**`(12608d3 동결)·`modules/office/**`(8dc3ce1) 이식 — **수정 없음** |
| 회귀 | `node integration/scripts/run-tests.mjs --all` → **39파일 exit 0** (public 패키지 기준, 인증 테스트 3파일 제외) |

### 11-1. ID 매핑은 확정표 하나에서 만든다

파사드가 손으로 들고 있던 두 표를 지우고, `integration/contract/mapping.mjs`에서 **생성**한다.
표가 둘로 갈라져 어긋나는 일을 구조적으로 막는다.

- `BUILDING_ID_MAP` ← `BUILDING_MAP` (건물 10개) — `life` → `lifehouse`만 `mapped`, 나머지 `match`
- `STAFF_ID_MAP` ← `STAFF_MAP` (직원 6명) — `kind: 'staff'`만 계약 ID, `scene_only`(mungchi)·`reserved`(buffett)는 `null`
- 목표·버킷 규격은 `GOAL_ID_SPEC`(연도 2자리·8×8=64)·`BUCKET_ID_SPEC`(B01–B40)으로 함께 노출

### 11-2. Office 로 나가는 길목에 GAP4·SEC-01 가드를 둔다

`pushToOffice()` 직접 호출을 `guardedPush(office.dataBridge, dataBridge, { audience: 'public' })`로 바꿨다.
허용 목록 밖 코드는 원문을 버리고 `INTERNAL_ERROR`로 바뀌며, 반환 객체는 `GUARD_RESULT_KEYS` 스키마 밖으로 나가지 않는다.
`systemInfo().dataOfficeLink`에 `guardVersion`·`codeSource`·`stage`가 함께 남는다.

### 11-3. 로그아웃·인증 만료 시 비공개 화면·메모리 제거 — **연결만 준비**

`integration/session/auth-lifecycle.mjs`(신규)가 세션 수명을 관리한다.
**로그인을 수행하지 않으며**, 세션을 주지 않으면 상태는 언제나 `signed_out`이다.

- `setSession({uid, expiresAt})` — 이미 인증된 세션을 받아 기억만 한다(만료 시각이 지났으면 즉시 `expired`)
- `expire()`·`signOut()` — 비공개 메모리를 지우고 `uid`·만료 시각까지 비운 뒤 구독자에게 알린다
- `setPrivate`/`getPrivate` — 로그인 상태가 아니면 저장은 `AUTH_REQUIRED`, 조회는 언제나 `null`
- 화면: `document`에 `pickle:auth-cleared` 이벤트를 보내고, `village-s0.html`은 열린 창을 닫고 상태 배지를 갱신한다
- 실제 인증 활성화(Firebase 규칙·Apps Script 배포·허용 UID·첫 시트 읽기)는 **승인 전 미실행**

검증: `tests/integration/auth-lifecycle.test.mjs` 8그룹 — 기본 `signed_out`, 저장 거부, 로그아웃·만료 시 메모리 제거,
만료 세션 재사용 불가, 잘못된 세션 거부.

## 12. CEO WORKSPACE (W0~W2) — 일정·마감·브리핑·직원 병목

채티 승인(2026-12-01)과 대표님 추가 승인에 따라 기존 RTDB `/officeData`의 일정·마감·승인·루틴을
읽기 전용으로 승계하고 마감 센터·통합 수신함·직원 병목(8상태)을 붙였습니다.
설계·규칙·검증은 [`docs/ceo-workspace.md`](ceo-workspace.md) 한 곳에 정리했습니다.

- 새 파일: `js/village-office-data.src.js`(데이터 소스·합성 fixture), `js/village-ceo.src.js`(계산),
  `tests/integration/ceo-workspace.test.mjs`
- 파사드 API 추가: `officeData` `schedule` `deadlines` `ceoBriefing` `inbox` `staffBoard` `bottlenecks` `villageStore`
- 저장: `/officeData` 읽기 전용 · `/village` 설계만(`writeEnabled:false`)
- 미연결: 실제 인증·`/officeData` GET(승인 전), `/village` 규칙·쓰기, 완료 숨김의 RTDB 반영, 수익·입금 파이프라인
