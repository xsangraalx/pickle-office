# AI Village 접근제어 — 구현·검증 기록 (VILLAGE-ACCESS-CONTROL-FINAL)

기준: `feature/master-integration` @ `038dd78` → 브랜치 `feature/village-access-control` · 2026-12-01 · Node v20.18.1 · 꼬미 피클
관련: [`integration/access-control/README.md`](../access-control/README.md)(적용 가이드) · [`PRIVATE-AUTH-SPEC.md`](PRIVATE-AUTH-SPEC.md) · [`DEPLOYMENT-CHECKS.md`](DEPLOYMENT-CHECKS.md)

## 0. 한 줄 결론

**이미 쓰고 있는 Firebase Auth(Google) + RTDB 규칙을 그대로 재사용**해, AI Village 앞에 인증·접근제어 모듈을
독립 폴더(`integration/access-control/`)로 만들었습니다. 포로리 화면은 **6줄 추가 패치**(삭제 0)로 연결되고,
로그아웃·만료·계정 전환에서 비공개 상태를 지웁니다. **운영 규칙 반영·배포·소유자 UID 주입은 승인 전 미실행**입니다.

## 1. 9대 구현 범위 — 결과

| # | 요구 | 결과 | 산출물 |
| --- | --- | --- | --- |
| 1 | 기존 Google 로그인·Firebase 인증 재사용 | **재사용**. `index.html` 의 Firebase 웹 설정·`LOCAL` 지속성과 같은 값을 쓰고, 이미 초기화된 앱(`firebase.apps[0]`)이 있으면 **그 앱·인증 객체를 그대로** 씁니다 | `session.mjs` `resolveFirebaseSession()`, `config.mjs` |
| 2 | 기존 허용 계정 정책 확인·승계 | **승계**. `index.html` 의 `ALLOWED_EMAIL_SHA256`(SHA-256 앞 32자 3개)과 **같은 값**을 쓰고, 대조 테스트가 두 값이 갈라지면 실패합니다. 이메일 원문·UID는 번들에 없습니다 | `config.mjs`, `tests/access-control/allowlist.test.mjs` AC-01 |
| 3 | 비로그인·미허용 계정 차단 | **차단**. 로그인 전에는 화면 전체 잠금 패널 + 로그인 버튼. 미허용 계정은 즉시 로그아웃 + 잠금 + 값 제거 | `dom-gate.mjs`, `access-control.mjs`, `js/village-access-boot.js` |
| 4 | `index.html` 과 로그인 세션 공유 | **공유(코드 변경 0)**. 같은 출처(GitHub Pages) + 같은 Firebase 프로젝트 + `auth.setPersistence(LOCAL)` → 두 페이지가 같은 IndexedDB 세션을 읽습니다. 그래서 대시보드에서 로그인했으면 Village에서 재로그인하지 않습니다 | `session.mjs` S-01·S-04 |
| 5 | 개인 전용 영역은 소유자만(2단계) | **2단계**. 허용 계정이어도 `mandalart`·`revenue`·`investment`(주식)·`lifehouse` 는 **확정된 소유자 UID 1개**만(이메일·해시 대체 없음). 소유자 미설정이면 **아무에게도** 열리지 않음(fail-closed) | `policy.mjs` `canAccessArea()`·`createOwnerScope()` |
| 6 | 서버·Firebase 권한 검증 | **일관성 확인**. 같은 토큰·같은 허용 목록에서 화면 판정과 `integration/auth/id-token.mjs` 서버 판정이 같은 결론(5개 시나리오). 규칙은 `/village` 조각 제안 + `/private` 정본 재사용 | `rules.mjs`, `rules/village-rules.proposal.json`, `tests/access-control/server-gate.test.mjs` |
| 7 | 로그아웃·만료 시 비공개 데이터 제거 | **제거**. 메모리 값·등록된 정리(브리지 dispose·모달 닫기)·`pickle.village.*` 저장소 키·`[data-private]` 노드를 지우고 `pickle:auth-cleared` 를 보냅니다. 반환값에는 값이 아니라 개수·키 이름만 있습니다 | `clear-private.mjs` |
| 8 | 운영 화면 공개 데모 제거 | **차단**. 운영 호스트에서는 부트가 데모 파라미터를 주소에서 지우고(`history.replaceState`), 게이트가 데모 판독보다 먼저 실행됩니다. `localhost` 에서는 검증용으로 허용 | `demo-guard.mjs`, 패치 0001 |
| 9 | MASTER-INTEGRATION 인증 모듈 재사용 | **재사용**. `integration/auth/id-token.mjs`(서명·iss·aud·exp·이메일 검증)·`private-gate.mjs`(세션 게이트·`AUTH_REQUIRED`)·`contracts/shared-contract.mjs`(오류 코드·`privateAuth`)를 고치지 않고 가져다 씁니다. **Data 동결본 `12608d3` 무수정** | `import` 만, diff 0 |

## 2. 구조

```
[브라우저: AI Village (village-s0.html)]
  js/village-access-boot.js        ← 패치가 넣는 3줄(부트)
        │  ① 운영이면 데모 파라미터 제거
        │  ② 잠금 패널 즉시 표시
        ▼
  integration/access-control/
    access-control.mjs  ← 상태·영역 판정·clearPrivateState 조합
    session.mjs         ← Firebase 세션 재사용 + 만료·갱신·계정 전환
    policy.mjs          ← 허용 목록·소유자 스코프·영역 판정(순수 함수)
    clear-private.mjs   ← 메모리·저장소·DOM·이벤트 제거
    dom-gate.mjs        ← 잠금 화면
    demo-guard.mjs      ← 데모 진입 차단·운영 화면 감사
    village-adapter.mjs ← 포로리 파사드 연결(authState/onAuthChange/privateSnapshot)
        │  (통과한 세션만)
        ▼
  integration/auth/id-token.mjs   ← 서버 측 토큰 검증(재사용)
  Firebase RTDB 규칙              ← 최종 차단(/village·/private) — 승인 후 반영
```

## 3. 지금 상태에서 실제로 막히는 것 / 승인 뒤에 막히는 것

| 경로 | 지금(규칙 반영 전) | 승인 후(규칙 반영) |
| --- | --- | --- |
| 비로그인 `GET /messages.json` 등 기존 노드 | **401**(기존 규칙, 2026-12-01 20:32 실측) | 그대로 |
| 비로그인 `GET /village.json` | 루트 `.read:false` 로 **401** | 허용 계정만 200 |
| 비로그인 `GET /private/mandalart.json` | 루트 차단으로 **401** | 소유자 UID만 200 |
| 허용 계정 A가 개인 영역 접근 | 화면: 거부(값 없음) · 서버: `/private` 미반영이라도 루트 차단 유지 | 서버도 401(소유자 아님) |
| 화면 코드를 고쳐 잠금 해제 | **값은 여전히 규칙이 막음** | 그대로 |

> 화면 잠금은 입구이고, 값 차단은 규칙이 합니다. 규칙을 반영하기 전에도 `village`·`private` 노드는 루트 차단과
> 기존 규칙 때문에 **데이터가 새지 않습니다**. 다만 "소유자만" 이라는 2단계는 `/private` 규칙이 들어가야 서버에서 완성됩니다.

## 4. 검증 결과 (Node v20.18.1)

```
node integration/scripts/run-tests.mjs --all
  → 기존 41파일 + 접근제어 12파일 = 53파일 exit 0 (회귀 0)
node integration/access-control/scripts/check-privacy.mjs
  → 29파일 스캔 · 위반 0건 (공개 식별자 1건 허용, 예약 예제 주소 18건)
```

| 테스트 파일 | 그룹 | 고정하는 것 |
| --- | --- | --- |
| `allowlist.test.mjs` | 14 | 허용 목록이 `index.html` 과 동일, fail-closed, 이메일 원문 미노출, 거부 코드가 계약 코드로 매핑 |
| `session.test.mjs` | 14 | 앱·세션 재사용, 프로젝트 불일치 거부, `LOCAL` 지속성, 만료·갱신·계정 전환 경합 |
| `access-control.test.mjs` | 16 | 2단계 판정(소유자), 잠금→열림, 로그아웃·만료 시 값 제거, 수명 모듈 주입 |
| `clear-private.test.mjs` | 9 | 메모리·정리함수·저장소·DOM 제거, 이벤트, 반환값에 값 없음 |
| `dom-gate.test.mjs` | 8 | 잠금 패널·상태별 문구·버튼, DOM 없을 때 fail-closed |
| `demo-guard.test.mjs` | 9 | 운영 데모 차단, 개발 허용, 게이트가 판독보다 먼저, 운영 화면 감사 |
| `village-patch.test.mjs` | 5 | 실제 `village-s0.html` 에 깨끗이 적용, 추가 6줄·삭제 0, 중복 적용 거부 |
| `rules.test.mjs` | 8 | `/village`·`/private` 조각, 자리표시자, 덮어쓰기 금지, 멱등 병합 |
| `server-gate.test.mjs` | 5 | 화면·서버 판정 일치, 비공개 스냅샷 게이트, 공개 경계 |
| `adapter.test.mjs` | 9 | 포로리 파사드 호환 `authState`·`privateSnapshot`, 잠금 시 브리지 미호출 |
| `privacy.test.mjs` | 6 | 공개 저장소 비공개 정보 0건 |
| `boot.test.mjs` | 7 | 부트를 가짜 창에서 **실제 실행**(운영 데모 차단·잠금 시작·미허용 로그아웃·SDK 없음) |

합계 **110 그룹 / 12 파일**. 부트 테스트는 시나리오마다 새 프로세스로 돌려 실제 첫 진입과 같은 조건을 만듭니다.

## 5. 기존 동작과 다른 점(의도한 변경)

| 항목 | 기존 `index.html` | 이 모듈 | 이유 |
| --- | --- | --- | --- |
| 허용 검사 실패 시 | `catch(() => true)` = **열림** | **닫힘**(`HASH_UNAVAILABLE`) | 해시 기능이 없는 환경에서 잠금이 풀리면 안 됩니다 |
| 허용 목록 비교 | 화면 안내용 | 화면 + 서버 판정 일치 확인 | 화면 숨김을 인증으로 쓰지 않음 |
| 개인 영역 | 구분 없음 | 소유자 2단계 | 대표님 개인 목표·수익·주식·Life House |
| 데모 진입 | 운영에서도 `?demo=1` | 운영에서 닫힘 | 공개 데모는 개발·검증 전용 |

`index.html` 은 **수정하지 않았습니다**(패치도 없습니다). 4번(세션 공유)은 같은 출처·같은 프로젝트·`LOCAL` 지속성만으로
성립하므로 `index.html` 변경이 필요 없습니다.

## 6. 승인·배포가 필요한 항목(미실행)

| # | 항목 | 필요한 이유 | 되돌리기 |
| --- | --- | --- | --- |
| 1 | RTDB 규칙에 `/village` 조각 추가 | 허용 계정만 Village 노드 읽기(쓰기는 워커) | 콘솔 규칙 JSON 복원 |
| 2 | RTDB 규칙에 `/private` 조각 추가 + `<OWNER_UID>` 교체 | 개인 전용 영역의 **서버** 차단 | 콘솔 규칙 JSON 복원 |
| 3 | `village-s0.html` + 게이트 배포 | 화면 입구 차단 | 패치 `git apply -R` |
| 4 | 소유자 UID(확정 단일 계정) 주입 | 2단계 판정 활성화(저장소에는 null) | 값 제거 |

Apps Script 배포는 이 과업 범위가 아닙니다(시트 읽기 경로는 [`PRIVATE-AUTH-SPEC.md`](PRIVATE-AUTH-SPEC.md) §6).

## 7. 아직 검증하지 못한 것 (정직하게)

| 항목 | 왜 | 어떻게 확인할 것인가 |
| --- | --- | --- |
| 실제 Google 로그인 팝업 성공 | 승인 전 배포 금지, 실제 계정 사용 금지 | 배포 후 `localhost`/운영에서 허용 계정 1회 로그인 |
| 두 페이지 실제 세션 공유 | 위와 같음(같은 출처 배포 전) | `index.html` 로그인 → Village 새로 열기 → 로그인 창 없음 |
| `/village`·`/private` 401/200 | 규칙 미반영 | 규칙 반영 후 `DEPLOYMENT-CHECKS.md` §2-1 10건 |
| 잠금 패널의 실제 렌더(모바일 390px) | DOM 없이 로직만 검증 | 배포 후 390px 캡처 |
| 만료 자동 갱신 | 실제 토큰 수명(1시간) 대기 필요 | 배포 후 1시간 뒤 탭 복귀 |
