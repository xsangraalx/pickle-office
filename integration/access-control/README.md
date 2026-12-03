# AI Village 접근제어 (VILLAGE-ACCESS-CONTROL-FINAL)

기준: `feature/master-integration` @ `038dd78` · 브랜치 `feature/village-access-control` · 2026-12-01 · Node v20.18.1 · 꼬미 피클

> 목적: **AI Village 를 사무실 대시보드(`index.html`)와 똑같이, 미리 허용된 Google 계정으로 로그인한 사람만** 쓰게 합니다.
> 새 로그인·새 서비스·새 비용은 없습니다. 이미 쓰고 있는 Firebase Auth(Google)와 Realtime Database 규칙을 그대로 씁니다.

## 한눈에

| 무엇 | 어디 | 비고 |
| --- | --- | --- |
| 접근제어 모듈 | `integration/access-control/*.mjs` | 순수 로직 + 세션 + 잠금 화면 + 데모 차단 + 어댑터 |
| 브라우저 부트 | `js/village-access-boot.js` | 페이지에 한 줄 넣으면 동작 |
| Firebase 공개 설정 | `js/village-firebase-config.mjs` | `index.html` 과 같은 프로젝트(공개 식별자) |
| 포로리 적용 패치 | `integration/access-control/patches/0001-village-s0-access-gate.patch` | `village-s0.html` 에 **6줄 추가**(삭제 0) |
| 규칙 제안 | `integration/access-control/rules/village-rules.proposal.json` | `/village` 조각. `/private` 는 `integration/auth/rules.proposal.json` 이 정본 |
| 테스트 | `tests/access-control/*.test.mjs` | 12파일 110그룹 · `node integration/scripts/run-tests.mjs` 에 포함 |

## 포로리 적용 — 3단계

### 1. 파일 넣기

이 브랜치의 아래 경로를 그대로 복사합니다(다른 파일은 건드리지 않습니다).

```
integration/access-control/          (모듈 전체)
js/village-access-boot.js
```

### 2. 패치 적용

`village-s0.html` 이 있는 저장소 루트에서:

```bash
git apply --check integration/access-control/patches/0001-village-s0-access-gate.patch   # 먼저 확인
git apply         integration/access-control/patches/0001-village-s0-access-gate.patch
```

패치가 넣는 것은 세 줄입니다.

```html
<script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js"></script>
<script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js"></script>
<script type="module" src="js/village-access-boot.js"></script>
```

삽입 위치는 `importmap` **뒤**, 본문 모듈 스크립트 **앞**입니다. 모듈 스크립트는 문서 순서대로 실행되므로
게이트가 포로리 화면 코드보다 먼저 돌고, 운영 호스트에서 데모 파라미터를 닫습니다.
(그래서 `?demo=1` 자체를 고치지 않아도 됩니다.)

### 3. 화면 연결(선택 — 상태 표시만 붙일 때)

부트가 `window.VillageAccess` 를 만들어 둡니다. 파사드에서 아래처럼 위임하면 끝입니다.

```js
authState:    () => window.VillageAccess.authState(),      // { state, accessState, signedIn, uid, ... }
onAuthChange: (fn) => window.VillageAccess.onAuthChange(fn),
canAccess:    (area) => window.VillageAccess.canAccess(area), // 'mandalart' | 'revenue' | 'investment' | 'lifehouse'
```

`village-s0.html` 은 이미 `pickle:auth-cleared` 이벤트를 듣고 있습니다. 게이트가 로그아웃·만료·계정 전환 때
그 이벤트를 그대로 보내므로 열린 창이 닫히고 배지가 갱신됩니다(코드 수정 불필요).

## 되돌리기

```bash
git apply -R integration/access-control/patches/0001-village-s0-access-gate.patch
rm -rf integration/access-control js/village-access-boot.js
```

되돌리면 AI Village 는 **잠금 없이** 열립니다(원래 상태). 운영 배포 전에는 되돌리지 마세요.

## 동작 규칙

| 상황 | 결과 |
| --- | --- |
| 로그인 안 함 | 잠금 화면 + Google 로그인 버튼. 화면·데이터 진입 없음 |
| 허용 계정 로그인 | 통과. `index.html` 에서 로그인했다면 **재로그인 없음**(같은 출처·같은 Firebase 프로젝트·`LOCAL` 지속성) |
| 허용 목록 밖 계정 | 즉시 안내 → 자동 로그아웃 → 잠금. 비공개 상태 제거 |
| 이메일 미검증 계정 | 거부(`EMAIL_NOT_VERIFIED`) |
| 토큰 만료 | `expired` 로 닫고 비공개 상태 제거. 만료 1분 전 자동 갱신 시도 |
| 계정 전환 | 이전 계정의 메모리 값부터 제거 후 새 계정 판정 |
| 개인 전용 영역(만다라트·수익·주식·Life House) | 허용 계정이라도 **확정된 소유자 UID 1개**만(이메일·해시 대체 없음) |
| 소유자 미설정 | 개인 전용 영역은 **아무에게도** 열리지 않음(안전한 기본값) |
| `?demo=1` (운영 주소) | 주소에서 제거 + 데모 진입 차단. `localhost` 에서만 허용 |
| 해시 기능 없음 | 열지 않고 거부(`HASH_UNAVAILABLE`) — `index.html` 의 fail-open 과 다름 |

## 승인이 필요한 것(아직 하지 않음)

1. Firebase Realtime Database 규칙에 `/village` 조각 반영(콘솔 붙여넣기)
2. `/private` 규칙 반영 + `<OWNER_UID>` 교체(개인 전용 영역의 실제 차단)
3. 운영 주소에 `village-s0.html` + 게이트 배포
4. 소유자 UID(확정 단일 계정)를 배포 시 주입(저장소에는 넣지 않음)

> 화면 잠금은 인증의 **입구**일 뿐입니다. 최종 차단은 1·2의 규칙입니다. 규칙을 넣기 전에도
> 비로그인·미허용 계정은 기존 규칙(`.read: false` + 허용 목록)으로 이미 막혀 있습니다.

## 검증

```bash
node integration/scripts/run-tests.mjs        # 통합 + 접근제어
node integration/scripts/run-tests.mjs --all  # 기존 41파일 회귀 포함
node integration/access-control/scripts/check-privacy.mjs
```
