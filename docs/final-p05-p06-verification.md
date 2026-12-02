# FINAL-P05 · FINAL-P06 — 뭉치·곰뎅·꼬미 통합과 실사용 검증 (2026-12-02)

브랜치 `feature/village-final-integration`. `main`·운영 `village.html`·실 RTDB 규칙·실데이터 쓰기는 건드리지 않았습니다.
추가 비용 0원.

## 1. 통합한 것

| 재료 | 커밋 | 방식 |
| --- | --- | --- |
| 뭉치 공간 디자인·카메라 UX | `db56e8e` (`feature/village-environment-design`) | merge — `village-s0.html`·`docs/village-environment-design.md`·`preview/design-v2*.html`만 반영(FINAL-K02 보안 작업 보존) |
| 곰뎅 읽기 전용 수집·검증 | `94f4530` → `dd18b82` (`feature/village-real-data-connection`) | merge 2회 — `integration/real-data/**`·`tests/real-data/**`(17파일) |
| 꼬미 일상 업무 데이터 | `6c2853c` (`feature/village-daily-ops-data`) | merge — `integration/daily-ops/**`·`scripts/daily-ops/**`·`tests/daily-ops/**`(7파일) |

곰뎅·꼬미 작업 파일은 겹치지 않습니다(교집합 0). 꼬미는 `integration/real-data/`를 import하지 않고 경계 원칙만 공유합니다.

## 2. 뭉치 통합에서 남아 있던 것 — 최소 수정 4건

`db56e8e`는 앞서 QA에서 지적한 4건 중 **카메라 확대·배율 유지 버그를 이미 고쳤습니다**(`focusBuilding` → `focusPoint` 전면 확대).
나머지는 그대로여서 아래만 고쳤습니다.

1. **히트박스 높이** `def.H + 3.4` → `def.H + 1.0` (위치 `(H+1.0)/2`). 확대 상태에서 이웃 건물 클릭이 앞 건물 투명 박스에 막히던 문제.
2. **모바일 시트 스크림 터치 가드** — `scrimOn()` 시각을 기록하고 450ms 안의 스크림 `click`을 무시. 탭 직후 후속 click 이 방금 연 시트를 닫던 문제(PC·모바일 공통 기존 버그).
3. **캐릭터 클릭** — `actorAtPointer()`(화면 좌표 16px 판별, 45m 이내) + 이름표(`.clabel`) 클릭 → 직원 프로필. 3D 몸통·이름표 모두 동작.
4. **누른 시간 측정** — `performance.now()` → 이벤트 `timeStamp`. 렌더가 느린 기기에서 짧은 탭이 '길게 누르기'(900ms)로 오인돼 선택이 무시되던 문제.

정적 검사도 실제 동작 기준으로 바꿨습니다 — `tests/integration/ui-ia.test.mjs`의 「기존 배율을 유지」 문자열 검사를 `focusBuilding → focusPoint·flyTo` + 히트박스 `H+1.0` 검사로 교체.

## 3. 지시 연동 보완 (FINAL-P06 2번)

건물·직원 패널(꼬미 기능 업그레이드)의 **지시 버튼이 대상을 채우지 않고 `전체 직원`으로 열리던 문제**를 이었습니다.

- `integration/functional-upgrade/panel/panel-mount.mjs` — `directive` 액션에서 `pav:directive` 이벤트(부서·직원 ID)를 문서에 보냄.
- `js/village-final.src.js` — `pav:directive`를 받아 기존 `pav:staff-board` 경로로 대상을 지정하고 지시 창을 연다.
- `js/village-final.js` 재번들(esbuild 0.28.2, ESM, minify — 재번들 전 바이트 동일 확인).

## 4. 검증 결과

### 4-1. 자동 테스트
`node integration/scripts/run-tests.mjs --all` → **94 files, 전부 PASS**(daily-ops 2파일 포함으로 91→94).

꼬미가 못 돌린 테스트를 이 환경에서 실행:
- `node tests/daily-ops/daily-ops.test.mjs` → **PASS** (assert 17건: 날짜 정규화 2·중복키 1·버킷 6·콘텐츠 상태 2·통합 일정 2·결과 연결 1·CEO 브리핑 3)
- `node tests/daily-ops/privacy.test.mjs` → **PASS** (파일 6개 × 금지패턴 4종 = 24건 + `.gitignore`의 `private-data/` 1건 = 25건)

### 4-2. 3D·카메라 7항목 (PC 1920×993 / 모바일 390×844)

| # | 항목 | PC | 모바일 | 실측 |
| --- | --- | --- | --- | --- |
| 1 | 건물 클릭 → 중심 이동·확대 | ○ | ○ | 조감 114.27m → 포니크 `dist 20.04m`(모바일 216.09→44.92m), target이 건물 좌표로 이동 |
| 2 | 내부 보기 지붕·앞면 개방 | ○ | ○ | 본사 roofFront/front `true→false` |
| 3 | 건물별 업무 패널 | ○ | ○ | `show-right`, 「포니크 사업관」·「이 건물의 직원」, 모바일 스크림 유지(닫히지 않음) |
| 4 | 캐릭터 클릭 → 프로필·업무 지시 | ○ | ○ | 이름표 클릭 → 「곰뎅 · CEO」 모달 + 「업무 지시」→ 대상 「곰뎅」 |
| 5 | 전체 보기 복귀 | ○ | ○ | WORLD, target (0,1.4,0), dist 복원 |
| 6 | PC·모바일 동작 일치 | ○ | ○ | 카메라·선택 로직 동일, 모바일은 세로 피트(44.92m) |
| 7 | 확대 상태에서 다른 건물 | ○ | ○ | PC: 20.04m에서 회의센터 클릭 → 선택·20.72m. 모바일: 이웃이 화면 밖이라 설계된 「마을 탐색」 목록으로 전환 |

가로 넘침 0px(1920·390), 콘솔 에러 0건.

### 4-3. 실사용 10항목 (PC·모바일 각 15/15 PASS)

1. **로그인 게이트** — 실제 `js/village-access-boot.js` 구동: 미로그인 상태에서 `village-access-gate`가 「승인된 계정 전용 · Google 계정으로 로그인」을 띄우고 3D 화면은 잠금. `authState = signed_out`. 허용 판정은 access-control 14파일·allowlist·session·dom-gate 테스트 통과.
2. **개별·복수·부서·전체 지시** — 칩 4+4, 부서 선택 `경영총괄실`, 복수 선택 `곰뎅 · 채티`(멘션 2).
3. **저장 vs 수신/수행 구분** — 저장 1·직원 수신 2·실행 3·회신 4단계 라벨과 진행 막대, 「회신 대기 3」 요약. 저장 본문은 `senderId:'boss'`·`status:'pending'`·`authorUid`·복수 멘션 확인.
4. **직원 간 인계** — 「업무 인계 · 승인 현황」 + 「인계는 제안만 하며 실행은 대표님 승인 후」.
5. **진행·대기·병목** — 「직원별 업무 현황」·「직원별 업무 보고 · 결과」·「토큰 사용량 · 병목」.
6. **결과물 열람** — 첨부 사진 클릭 → 라이트박스(이미지+닫기), 파일은 내려받기 링크.
7. **승인·반려·수정 요청** — 승인 대기 건수 + 「알림센터 승인 탭」 연결.
8. **알림·미확인** — 채팅을 닫은 뒤 새 직원 회신 → 하단 배지 `1`(unread 1).
9. **통합 일정·마감** — 「통합 일정 · 오늘 2건 · 마감 1」 → 7일 일정 모달(일정·마감 D-day, 읽기 전용 안내).
10. **PC·모바일 사용성** — 위 전부 두 화면 크기에서 통과, 콘솔 에러 0, 가로 넘침 0px.

### 4-4. FINAL-P06 운영 화면
CEO 브리핑(오늘의 핵심·핵심 업무 TOP 3·업무 보고), 수익관리센터·자동화 스튜디오·러닝센터·Life House 패널, 업무 상세(업무 ID·담당 직원·상태·마감·결과물·이력), 건물 패널 「지시」→ 해당 부서 대상 지시 창.

## 5. 데이터 검증 (읽기 전용 · 2026-12-01 시트 스냅샷 + 오늘 기준)

- **검수 필요 84건** — 뷰티 62 + 리빙 22 = **84로 일치**. 84건 전부 본문 보유. 발행일 기준 **과거 78건**(뷰티 57·리빙 21), **오늘 5건**, 날짜 없음 1건 → 대부분이 지난 발행일의 검수 대기 원고(과거 적체)입니다.
- **중복 제거** — 캠페인 시트 432건 중 날짜+제목 키 중복 **9건**(제품 6·기자단 3, 427행 → 418키). 꼬미가 보고한 448→439(9건 제거)와 제거 건수가 일치합니다.
- **기한 초과** — 12-01 스냅샷의 캠페인 기준 초과 1건(완료 증빙 없음). 꼬미의 6건은 두 캘린더 계정(448건 원시 일정) 스냅샷 기준이며, 이 환경에는 연결 캘린더가 1건뿐이라 재현·확인 불가입니다. 캘린더 유래 항목은 완료 필드가 없어 '미완료'로 계산되는 구조이므로, 6건의 실제 미완료 여부는 원본 스냅샷(`private-data/daily-ops/`)으로만 확정됩니다.
- **브랜치 충돌** — 곰뎅(`dd18b82`)·꼬미(`6c2853c`) 변경 파일 교집합 0, 병합 충돌 0.
- **비공개 접근 제어** — 공개 저장소에 시트 ID·이메일·전화·URL 없음(privacy 25건 통과), `private-data/` gitignore, `LIVE_DATA_APPROVED = false` 유지.
- **갱신 시각·실패 처리** — 수집 스냅샷에 `observedAt`·`sourceStatus`, 미연결 소스는 `unconfirmed`로 표시(브릿지웍스 대행 시트). 화면은 연동 전 `미연결`/`미확인`으로만 표기.

## 6. 남은 승인 항목

운영 `village.html` 교체, `preview-rc1` 갱신, RTDB R2 규칙 적용, 실데이터 라이브 연결(LIVE_DATA_APPROVED 해제) — 모두 대표님 승인 후.
