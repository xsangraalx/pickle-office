# VILLAGE-FINAL-INTEGRATION — 통합 기록 (2026-12-02)

브랜치 `feature/village-final-integration` · 기준 `f7d8f5f` (feature/village-phase1-1-s1a)
작업자 포로리 · 재료: 꼬미 접근제어 `b591326` · 기능 업그레이드+주식연구소 `55aae5c`

## 1. 무엇을 합쳤나

| 재료 | 반영 위치 | 비고 |
| --- | --- | --- |
| 접근제어 v1.0.0 (b591326) | `integration/access-control/**`, `integration/auth/**`, `js/village-access-boot.js`, `js/village-firebase-config.mjs` | `village-s0.html` 에 게이트 6줄(패치 0001) |
| 기능 업그레이드 + 주식연구소 v1.0.0 (55aae5c) | `integration/functional-upgrade/**`, `integration/investment-center/**`, `integration/preview/**`, `tests/{functional-upgrade,investment-center,access-control}/**` | `modules/office/village-view.mjs` 는 **덮지 않음**(패키지본이 구버전) |
| 화면 연결(포로리) | `js/village-final.src.js` → `js/village-final.js`(esbuild 번들), `js/village-final.css`, `village-s0.html` 이벤트 3곳·탭 마크업 | 새 전역·새 저장소 없음 |

체크섬: 두 ZIP 의 `MANIFEST.json` 129 + 36 파일 전수 검증(불일치 0). 원본 매니다.
`docs/integration-packages/` 에 APPLY·INTERFACE·MANIFEST 사본을 둔다.

## 2. 패키지에서 고친 것 (브라우저 부팅 버그 2건)

패키지는 Node 테스트만 통과했고 **브라우저에서는 게이트가 부팅하지 못했습니다.**
원인은 `node:crypto` 를 쓰는 서버 측 모듈이 브라우저 모듈 그래프에 정적으로 들어 있던 것입니다.

1. `integration/access-control/hash.mjs`
   - 전: `../auth/id-token.mjs`(node:crypto) 를 정적 import → 브라우저 모듈 로드 실패.
   - 후: 같은 SHA-256 을 **의존성 0 순수 JS** 로 이 파일에 둠. Node `crypto` 결과와 hex 동일(교차 확인).
2. `integration/access-control/village-adapter.mjs`
   - 전: `../auth/private-gate.mjs`(node:crypto) 정적 import → 같은 실패.
   - 후: Node 에서만 동적 import. 브라우저의 `privateSnapshot` 은 `SERVER_VERIFICATION_REQUIRED` +
     `snapshot:null` 을 돌려준다(서버 검증 전용 경로 — 승인 전에는 어차피 값이 없음).

두 수정 뒤 실제 브라우저에서 게이트가 `signed_out` 잠금 화면까지 정상 부팅한다(`downloads/village-rc1-screenshots/01·02`).
접근제어 테스트 12파일·어댑터 테스트는 수정 전후 모두 통과한다.

### 패키지 원본과 다른 파일 (3개, 의도된 것)

| 파일 | 차이 | 이유 |
| --- | --- | --- |
| `integration/access-control/hash.mjs` | node:crypto 제거·순수 JS SHA-256 | 브라우저 부팅 버그 수정(위 2절) |
| `integration/access-control/village-adapter.mjs` | private-gate Node 전용 동적 import | 같은 버그 수정 |
| `modules/office/village-view.mjs` | f7d8f5f 판 유지(패키지본 아님) | 패키지본이 `buildingMappingStatus` 를 `"pending"` 하드코딩한 **구버전**이라 계약 값(`BUILDING_MAPPING_STATUS`=confirmed)을 읽는 현재 판을 덮지 않음 |

`integration/preview/*.html` 2개는 테스트(`tests/functional-upgrade/preview.test.mjs`)가 빌드 시각 주석만 다시 쓰므로
테스트를 돌리면 작업 트리에 시각 차이만 남는다(내용 동일). 커밋은 패키지 원본 바이트로 되돌려 둔다.

## 3. 화면 연결 (village-s0.html)

- 상단: 잠금 게이트(Firebase compat → `js/village-access-boot.js`) → 기존 3D 모듈.
- `AI 직원 관리` 패널: **실시간 지시 / 직원 현황** 두 탭.
  - 실시간 지시 = 기존 `/messages` 방 그대로(REST, `?auth=<ID token>`, 5초 폴링, 탭 숨김 시 중단).
  - 발신자: 로그인 세션에서만(`resolveSender`). '말하는 사람' 선택 UI 없음.
  - 대상: `@전체` · 부서 · 직원 칩. 캐릭터/건물 진입 시 자동 선택.
  - 설정 안쪽: 로그인 계정(해시 앞 8자)·방 정보·대화 전체 삭제(2단계 확인).
- 건물 정보 패널: `건물 업무 패널` · `부서에 지시` · (주식연구소) `주식연구소 내부` 버튼.
- 직원 프로필: `프로필 · 4메뉴`(프로필/업무/보고/이력).
- 주식연구소: 꼬미 인테리어 HTML/CSS 그대로 4구역·9오브젝트, 오브젝트 클릭 → 해당 화면.
- 하단 독 3개·상단 보조 2개·알림 벨 1개·Life Planner 4탭은 그대로.

## 3-1. 실데이터 준비 코드(배포 안 함)

- `integration/auth/appsscript/Code.gs` · `appsscript.json` — 주식수익률 시트 **읽기 전용** 웹앱 템플릿
  (ID 토큰 검증 → 허용 이메일 해시 → 시트 읽기 → JSON). 시트 ID·탭·허용 해시는 **스크립트 속성에만** 둔다.
- `integration/auth/rules.proposal.json` · `integration/access-control/rules/village-rules.proposal.json` — RTDB 규칙 제안(미적용).
- `js/village-office-data.src.js` — `/officeData` 읽기 경로. FINAL-P07 3단계 승인으로 `LIVE_DATA_APPROVED=true`(읽기 전용, 세션 ID 토큰 필요).
- 배포·규칙 반영·시트 읽기는 **승인 후** 단계다: `downloads/village-final-approvals.md`.

## 4. 값의 정직성

- 실데이터 미연결(승인 전): 패널 값은 `미연결`/`미확인`/`—`. 진행률은 완료/전체만.
- `?demo=1`(개발 호스트만): 합성 fixture. 모든 값에 합성 표시.
- 실시간 지시는 데모에서도 **실제 방을 건드리지 않는 것이 기본**이며(로그인 없으면 `auth` 상태),
  화면 검증은 모의 서버 하네스로 했다(아래 6절).

## 5. 테스트

```
node integration/scripts/run-tests.mjs --all     # 71 files, exit 0
node integration/access-control/scripts/check-privacy.mjs   # 0 violations
node tests/integration/village-final-wiring.test.mjs        # 30/30
```

## 6. 브라우저 검증 방식

- 잠금 화면: 실제 게이트(스텁 없음)로 확인.
- 화면·상호작용: Playwright 에서 **게이트 세션만 고정(stub)** 하고, `/messages` 는 **모의 응답**으로 받았다.
  제품 코드에는 우회 플래그가 없다. 실제 Google 로그인·실 RTDB 는 승인 뒤에 확인한다.

## 7. 되돌리기

- 화면 연결만 되돌리기: `village-s0.html` 의 `village-final` 스크립트·탭 마크업·이벤트 3줄 제거 + `js/village-final.*` 삭제.
- 게이트 되돌리기: 패치 `git apply -R integration/access-control/patches/0001-village-s0-access-gate.patch` + 새 폴더 삭제.
- `main`·운영 `village.html` 은 건드리지 않았다.

## 8. RC1 보완 — 실제 업무 지시·회신 운영 준비 (2026-12-02)

채티 「AI Village 최종 개발·운영 전환 지시서」 2항(포로리)과 `#chat` `[FINAL-P01]`에 따라,
새 저장소·새 지시 엔진 없이 기존 `/messages` 방 위에서 아래를 마무리했다.

| 항목 | 결과 | 방식 |
| --- | --- | --- |
| 개별 지시 | 동작 | 직원 칩 · 캐릭터 '업무 지시' · 건물 '부서에 지시' → 같은 방 |
| **복수 직원 지시** | 동작 | 직원 칩을 여러 명 토글 → `mentions` 에 모두 기록(`@꼬미 @곰뎅 @채티`) |
| 부서 지시 | 동작 | 부서 칩 · 건물 선택 → 그 부서 실행 직원 멘션 |
| 전체 지시 | 동작 | `@전체` |
| 직원 선택 | 동작 | 캐릭터 클릭 → 프로필 '업무 지시'(pav:staff-board) / 건물 클릭(pav:building-select) / 칩 |
| 발신자 고정 | 동작 | '말하는 사람' 선택 없음. 세션에서만 `senderId` 결정. 소유자 스코프 설정 시 소유자만 `boss`, 비소유 허용 계정은 발신 거부(설정 전에는 화면에 `허용 계정 모드`로 표기) |
| 회신 수신 | 동작 | 5초 폴링(탭 숨김 중단) · 기존 워커가 PATCH 하는 `status` 를 그대로 읽음 |
| 대화 이력 | 보존 | 기존 방 전체(지시·회신·첨부)를 시간순으로 표시 |
| 알림 배지 | 동작 | 하단 'AI 직원 관리' 버튼에 새 회신 수(대시보드 `#chat-badge` 와 같은 기준). 닫아 둔 동안 20초 폴링 |
| 메시지 상태 | 4단계 | `js/village-directive-status.mjs` — 저장(`pending`) → 직원 수신(`received`·`seen`·`reading`) → 실행(`working`·`running`) → 회신(`answered`·`done`). 실패는 '오류' |
| 첨부 | 동작 | 기존 계약 그대로: 사진 Canvas 1280px·0.82(목표 640KB), 1건 합계 1.5MB·최대 3개, 📎·붙여넣기·끌어놓기. 받은 사진은 썸네일(원본 보기), 파일·결과물은 이름·용량·내려받기 링크 |
| 결과물 링크 | 표시 | 기존 대시보드가 `/messages/{id}/attachments` 에 남긴 dataUrl 첨부를 AI Village 이력에서도 그대로 열람 |

### 변경 파일

| 파일 | 변경 |
| --- | --- |
| `js/village-final.src.js` → `js/village-final.js` | 복수 선택·상태 막대·회신 대기 집계·배지·첨부 송수신·소유자 모드. 기존 파사드 구조 유지 |
| `js/village-directive-status.mjs` (신규) | 원본 `status` → 4단계 해석·집계·배지 계산 |
| `js/village-final.css` | 상태 칩·단계 막대·회신 대기 줄·첨부 미리보기/썸네일·라이트박스·배지 |
| `integration/functional-upgrade/directives/chat-bridge.mjs` | **추가형 2곳**: ① 복수 직원 멘션을 모두 남김(이전에는 첫 한 명) ② `attachments` 를 메시지에 포함하고 첨부만 있는 전송 허용(대시보드와 같은 계약) |
| `integration/access-control/rules/messages-validate.proposal.json` (신규) | `/messages` `.validate`·변조 제한 **제안**(미적용, 1차 승인 대상) |
| `tests/integration/village-rc1-chat.test.mjs` (신규) | 16개 검사 — 대상·발신자·상태·첨부·배지·REST 전송 |
| `tests/integration/village-final-wiring.test.mjs` | RC1 배선 9개 검사 추가(총 39) |

`main`·운영 `village.html`·실제 RTDB 규칙·데이터·배포는 건드리지 않았다.

### 검증 수치 (2026-12-02)

```
node integration/scripts/run-tests.mjs --all                 # 72 files, exit 0
node integration/access-control/scripts/check-privacy.mjs    # 85 files, 0 violations
node tests/integration/village-final-wiring.test.mjs         # 39/39
node tests/integration/village-rc1-chat.test.mjs             # 16/16
```

브라우저(Playwright, 게이트 세션 고정 + `/messages` 모의 응답):
PC 1920×993 · 모바일 390×844 — 콘솔 에러 0, 가로 넘침 0px.
개별 1명 / 복수 3명(`@꼬미 @곰뎅 @채티`) / 부서 / `@전체` 전송 본문 확인, 상태 4단계·회신 대기 집계·배지(3)·사진 썸네일·PDF 내려받기 링크·원본 보기 확인.
스크린샷: `downloads/village-rc1-final-screenshots/`.

### 아직 실측하지 않은 것 (승인 후)

- 실제 Google 로그인·허용/비허용 계정 차단·모바일 잠금: 브라우저 하네스는 게이트 세션을 **고정(stub)** 했다.
- 실제 RTDB `/messages` 왕복: 모의 응답으로 확인했다. 실계정 1회 왕복은 2차 승인 뒤.
- 실제 워커의 상태 전이(`received`→`working`→`answered`)와 실첨부 업로드: 실방에서 2차 확인.
- 물리 휴대폰 실기기 FPS·터치: 헤드리스 swiftshader 로만 측정.

---

## FINAL-K02 — 꼬미 live-readiness(`65309c9`) 통합 + 보안 보완 + Pages 경로 (2026-12-02)

대응: `#chat` `[FINAL-P02] 실제 운영 출시 및 로그인 병목 해결`(`-P7oM9mcQ4QR5KVv-UkN`),
꼬미 `[FINAL-K02]` 보안 회신.

### 1. `65309c9` 통합 — 파일 추가가 아니라 실행 경로에 연결

| 단계 | 내용 |
| --- | --- |
| 가져온 것 | `integration/live-readiness/**`(10), `scripts/live-readiness/**`(2), `tests/live-readiness/**`(6) — MANIFEST 23개 신규 전부 SHA-256 일치 |
| 바꾼 것 | `integration/scripts/run-tests.mjs` 한 줄(테스트 폴더 추가) — 원본이 의도한 유일한 변경 |
| 연결한 곳 | `js/village-final.src.js` → `js/village-final.js` 재번들(esbuild 0.28.2, ESM, minify) |
| 연결 내용 | ① `buildLiveDirective()` — 계약(`contract.mjs`) 검사를 통과해야 POST ② `authorUid`(로그인 UID) 첨부 ③ 브라우저는 `senderId:'boss'` 만 ④ `canRetry()` — `canTransition` 전이표 ⑤ 스냅샷에 `contract:{layer:'FINAL-K02',room,version,requires:'authorUid'}` |
| 보존 | 3D·패널 인터페이스, `village-s0.html` 마크업, 기존 72파일 테스트 전부 무수정 통과 |

`65309c9` 는 다른 계보(`feature/village-functional-upgrade` ← `b591326`)에서 나와 `village-s0.html` 이 없습니다.
그래서 병합(merge) 대신 **새 폴더만 가져오고 우리 실행 경로에 직접 연결**했습니다(기존 코드 보존).

### 2. 보안 보완 — 꼬미 `[FINAL-K02]` **단일 규칙안**을 그대로 채택

- `feature/village-message-security-final` @ `50f7523` 의 새 파일만 가져옴: `integration/message-security/**`, `tests/message-security/**`(5파일 54그룹), `docs/message-security-final.md`, `docs/rtdb-rules-village-final.json`, `docs/data-connection-readiness.md`
- **이후 R1(`71938b7`)·R2(`0fa5f40`, 최종 `1f6afd6`)로 갱신** — 아래 4절 참조.
- 규칙안은 **하나**입니다 — `docs/rtdb-rules-village-final.json`(생성기 `integration/message-security/rules-final.mjs`). K01 필드 표를 재사용해 K02 변경분만 덮어씁니다.
- 부모 `/messages/.write` → `false`, `$msgId` 로 이동, 업무 상태 6필드는 필드 단위로 허용 3계정. 브라우저는 `boss`+`대표님`+`authorUid=auth.uid` 만.
- 적용 지침(통합 측): `integration/live-readiness/docs/FINAL-K02-WRITE-SCOPE.md`
- 화면 패치(미적용, `git apply --check` 통과): `integration/message-security/patches/0002-chat-author-uid-boss-only.patch` — `authorUid` 추가·발신자 `boss` 고정·말하는 사람 선택기 숨김·대화 전체 삭제 차단
- 테스트 대조는 `tests/integration/village-live-contract.test.mjs` 의 K02-13~17 이 맡습니다.

### 3. Pages RC 테스트 경로

- `integration/live-readiness/scripts/prepare-pages-preview.sh` — `preview-rc1/` 83파일·3.6MB 생성(커밋·푸시 안 함)
- 검증: 같은 폴더 구조를 하위 경로(`/pickle-office/preview-rc1/`)로 서빙해 PC·모바일 PASS

### 검증 수치 (2026-12-02)

```
node integration/scripts/run-tests.mjs --all                 # 84 files, exit 0
node integration/live-readiness/scripts/check-privacy.mjs    # 0 violations
node integration/message-security/scripts/check-privacy.mjs  # 0 violations
node integration/message-security/scripts/build-rules-final.mjs --check  # 생성기와 일치
node integration/live-readiness/scripts/build-rules-proposal.mjs --check # IN SYNC
node tests/integration/village-live-contract.test.mjs        # 16/16
node tests/message-security/*.test.mjs                       # 54 그룹
```

브라우저(Playwright, 게이트 세션 stub + `/messages` 모의 + `authorUid` 있는 세션):
PC 1920×993 · 모바일 390×844 — 콘솔 에러 0, 가로 넘침 0px, 전송 payload `authorUid`·`senderId:'boss'`·`room`·`v` 확인,
UID 없는 세션은 POST 0건(전송 차단). 스크린샷 `downloads/final-p02-verify/`.

### 아직 실측하지 않은 것

- 실제 Google 로그인·규칙 v2 적용 후 왕복(승인 후).
- `preview-rc1/` 없음 — main 에 올리는 것은 승인 후(스크립트만 준비).
- index.html 패치 미적용(승인 후).

---

## FINAL-K02 R2 — R1(`71938b7`)·R2(`0fa5f40`) 반영 + Village 전체 삭제 제거 (2026-12-02)

근거: 꼬미 인계(`docs/FINAL-K02-포로리-인계.md`) · 공동검증 보고서(`docs/FINAL-K02-공동검증-보고서.md`) ·
최종 기준 **규칙 코드 `0fa5f40`(R2) · 인계 문서 `035cd4d` · 브랜치 tip `1f6afd6`**.

### 1. 무엇을 덮었나 (K02 `50f7523` → R2)

| 파일 | 상태 |
| --- | --- |
| `docs/rtdb-rules-village-final.json` | R2로 교체 — 삭제 분기 분리(`received` 제외·`assignedTo` 선점 확인), 브라우저 상태 쓰기는 재시도만 |
| `integration/message-security/rules-final.mjs` | R2 생성기·판정기 (같은 표에서 규칙과 판정이 나옴) |
| `integration/message-security/rule-simulator.mjs` + `tests/message-security/rule-simulator.test.mjs` | 신규 — **생성된 규칙 문자열**을 (data, newData, auth)로 평가 |
| `tests/message-security/send-paths.test.mjs` | 신규 — RTDB `/messages` 로 쓰는 화면이 `index.html` 하나임을 고정 |
| `tests/message-security/rules-final.test.mjs`·`security-scenarios.test.mjs` | R2 기대값(재시도 4필드·`read_only`·삭제 안전 상태)으로 갱신 |
| `docs/message-security-final.md`·`integration/message-security/README.md`·`integration/live-readiness/README.md` | R2 기준 문서로 갱신 |
| `docs/FINAL-K02-포로리-인계.md`·`docs/FINAL-K02-공동검증-보고서.md` | 인계 문서 원본 보관 |
| `integration/live-readiness/docs/FINAL-K02-WRITE-SCOPE.md` | R1·R2 확정 내용으로 정정(상태 6필드 → 재시도 4필드, 레거시 `browser_boss` → `read_only`) |

브랜치 병합(merge)이 아니라 **파일 내용 채택**입니다 — 두 계보가 달라 merge 하면 `village-s0.html`·`js/village-final.*` 등 이 브랜치 자산이 지워집니다.

### 2. 규칙 R2 요지 (실제 규칙 문자열로 확인)

```
$msgId .write = <허용3·verified> && (
   (!data.exists() && senderId=='boss' && sender=='대표님' && authorUid==auth.uid)   # 새 글
|| (authorUid==auth.uid && newData.exists()  && status ∈ {pending,received,error})  # 본문 수정
|| (authorUid==auth.uid && !newData.exists() && (status=='error' || (status=='pending' && !assignedTo)))
                                                                                    # 삭제: 끝난 실패, 또는 아무도 안 집은 지시
)
status.write   = <허용3> && newData.val()=='pending' && data.val()=='error'          # 재시도 한 방향
retryCount/retriedAt/errorReason.write = <허용3> && data.parent().child('status')=='error'
assignedTo·completedAtISO : .write 없음 + 값 변경 validate 거부 (워커 전용)
레거시(authorUid 없음) : 분기 없음 = read_only. 재시도(status 필드)만 열림
```

### 3. Village 전체 삭제 제거

| 항목 | 이전 | 지금 |
| --- | --- | --- |
| 설정 패널 버튼 | `data-vd="delete-all"` 2단계 확인 버튼 | **버튼 없음** — 안내문 "대화 전체 삭제는 보안 규칙으로 막혀 있어…" |
| `clearAll()` | `DELETE /messages.json` → R2 규칙에서 403 | **네트워크 호출 없이 `{ok:false, reason:'ROOM_CLEAR_DISABLED'}`** |
| 번들 | `js/village-final.js` | esbuild 0.28.2(ESM·minify) 재번들 — 원본 소스로 같은 명령을 돌리면 이전 번들과 **바이트 동일**임을 먼저 확인한 뒤 교체 |
| 회귀 검사 | — | `tests/integration/village-final-wiring.test.mjs` 40/40 (버튼 제거·`clearAll` 거부·번들 최신성) |

`village.html`(운영)·`index.html` 본문·`/messages` 실데이터·RTDB 규칙은 **무수정**입니다.

### 4. 검증 (2026-12-02, 이 브랜치)

```
node integration/scripts/run-tests.mjs --all                          # 86 files, exit 0
node tests/integration/village-live-contract.test.mjs                 # 17/17 (K02-15~17 R2 기대값)
node tests/integration/village-final-wiring.test.mjs                  # 40/40
node integration/message-security/scripts/build-rules-final.mjs --check  # 생성기와 일치
node integration/message-security/scripts/check-privacy.mjs           # 105 files, 0 violations
node integration/live-readiness/scripts/check-privacy.mjs             # 110 files, 0 violations
git apply --check integration/message-security/patches/0002-...patch  # 통과 (적용은 안 함)
```

규칙 시뮬레이터(생성된 JSON 문자열 평가) 26건: 재시도 4필드만 허용 / `pending→received`·`pending→done`·
`working→error`·`answered→pending`·`assignedTo`·`completedAtISO` 거부 / 삭제는 본인 + 미선점 `pending`·`error` 만 /
레거시 본문·삭제 거부·재시도 허용 / 생성은 `boss`+`대표님`+`authorUid` 만.

브라우저(Playwright, 게이트 stub + `/messages` 모의): PC 1920×993 · 모바일 390×844 —
콘솔 에러 **0**, 가로 넘침 0px, 전송 payload `authorUid`/`senderId:'boss'`/`room`/`v` 확인, UID 없는 세션 POST 0건,
설정 패널에 삭제 버튼 없음·DELETE 요청 0건. 스크린샷 `downloads/final-p02-verify/{pc,mobile}-settings.png`.

### 5. 아직 남은 것 (변경 없음)

- 콘솔 규칙 게시·화면 패치 `0002` 적용·실계정 왕복 — **승인 후**(`integration/live-readiness/docs/FINAL-K02-WRITE-SCOPE.md` §4).
- `data.parent()` 는 자체 시뮬레이터 검증까지. Firebase 공식 Emulator 확인은 게시 전 1회.
- 원자적 선점(ETag `If-Match`)·15분 재인계는 워커 변경이라 **별도 승인**.
