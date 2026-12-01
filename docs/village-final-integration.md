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
- `js/village-office-data.src.js` — `/officeData` 읽기 경로가 `LIVE_DATA_APPROVED=false` 로 잠겨 있다(승인 뒤 해제).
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
