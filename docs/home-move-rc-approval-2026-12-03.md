# 홈 이동 최우선 — 최신 통합본 RC 확보 현황 · 공식 `village.html` 승격 승인 분리 제출 (2026-12-03)

> 작성: 포로리 · 2026-12-03 15:4x KST
> 지시: `xsangraalx/pickle-ops` Issue #2 `[사용자 우선순위 변경: 홈 이동 먼저]` (2026-12-03 14:37 KST)
> 기준: `feature/village-final-integration` **`7f6ee19072e29fa00b84fb6a3a8978547f9064a7`**
> 이 문서 작성 중 변경: `main` 0건 · `preview-rc1/` 푸시 0건 · 공식 `village.html` 0건 · RTDB 규칙 0건 (로컬 빌드만)

## 0. 결론

1. **집 버튼 링크는 정상입니다.** `main` `index.html` 1558행 `<a class="village-link" href="village.html">` — 2026-11-18 이후 유지(블롭 `611bdb8`). 링크를 고칠 필요가 없습니다.
2. **원인은 목적지 버전입니다.** `village.html`은 2026-12-01 `9d1be35` 빌드(Phase 1) 그대로이고, V1.2 통합본은 어떤 URL에서도 열리지 않습니다. 라이브 RC(`/preview-rc1/village-s0.html`)는 `ceabad5`(12-03 02:46 배포 02:47)로 지금 통합본보다 **22커밋 뒤**입니다.
3. 그래서 승인을 **두 개로 분리**했습니다.
   - **승인 ①** = `7f6ee19` RC를 `main` `preview-rc1/`에 올리기 → **11파일, 공식 홈·`index.html`·`village.html` 무변경**. 오늘 바로 접속 가능한 최신 RC가 생깁니다.
   - **승인 ②** = 공식 `village.html` 승격 → **독립 검수 2건(뭉치 재검수·실기기) + RTDB `/private` 규칙 1건 + OWNER_UID 주입 방침 1건**을 통과해야 합니다.

---

## 1. 지금 사용자가 보는 것 — 실제 접속 URL·버전 실측 (2026-12-03 15:35–15:38 KST)

`curl`로 받은 바이트를 저장소 블롭과 **SHA-256 전수 대조**했습니다(불일치 0). 즉 라이브 파일 = `main` 내용 그대로입니다.

| URL | HTTP | 크기 | 실측 SHA-256 | 대응 커밋/블롭 | 내용 |
| --- | --- | --- | --- | --- | --- |
| `/index.html` | 200 | 456,675 B | `1a3a1867…c594692` | `main` `efa54f8` · 블롭 `611bdb8` | Pickle Office 현황판. 1558행 집 버튼 `href="village.html"` **정상** |
| `/village.html` | 200 | 155,246 B | `e0ae55ec…a7fd745` | 마지막 변경 `9d1be35`(12-01) · 블롭 `86d64cb` | **Phase 1 빌드** (집 버튼이 여기로 옴) |
| `/preview-rc1/village-s0.html` | 200 | 492,928 B | `208da082…e146c85` | `main` `efa54f8` · 블롭 `38a0153` | RC 페이지(V1.2-P). HTML은 `7f6ee19`와 **동일 블롭** |
| `/preview-rc1/js/village-final.js` | 200 | 422,319 B | `c8424ba2…ab007c` | `ceabad5`와 동일 블롭 `2fd1846` | RC 번들 = `ceabad5` |
| `/preview-rc1/MANIFEST.sha256` | 200 | 10,112 B | `ed5396fc…60d438` | `main` `efa54f8` | RC 무결성 목록 |

- 화면 확인(브라우저 실접속):
  - 공식 `village.html` → 마을이 로그인 없이 렌더, 상단 라벨 **"숲속 AI 마을 · Phase 1"**, 푸터 7버튼(`기존 대시보드` 포함). 크리스마스 트리 없음.
  - `/preview-rc1/village-s0.html` → 제목 **"겨울 AI 마을"**, 승인 계정 전용 로그인 게이트가 화면 전체를 덮음(새 접근제어 부트). 로그인 전에는 마을이 보이지 않음.
  - 스크린샷: `browser/live-village-official-phase1-2026-12-03-153808.png`, `browser/live-rc-village-s0-2026-12-03-153825.png`
- 따라서 사용자가 지금 집 버튼을 누르면 **12-01 Phase 1 화면**이 열립니다(제보와 일치). 링크 오류가 아니라 **목적지가 구버전**인 상태입니다.
- RC 경로 특유의 결함 1건: `preview-rc1/` 안에는 `index.html`이 없어 RC 화면의 `기존 대시보드`·`현황판 열기` 링크 4곳이 `/preview-rc1/index.html` → **HTTP 404**입니다(실측). 공식 승격 시 루트에 `index.html`이 있어 자동 해소됩니다.

---

## 2. 최신 통합본 `7f6ee19` — 로컬 RC 빌드·검증 결과

빌드: `bash integration/live-readiness/scripts/prepare-pages-preview.sh 7f6ee19` (커밋·푸시 없음)

| 항목 | 값 |
| --- | --- |
| 파일 | **100개** · 4.2 MB (라이브 RC와 파일 수 동일) |
| MANIFEST SHA-256 (OWNER_UID 자리표시자) | `15b7245c26be1bcfd3f57cd3d038ff57b29eba939c3f61b463259c8e858f6a4c` |
| MANIFEST SHA-256 (OWNER_UID 주입) | `6ace221acc0f66828913d2b88be53baf8e9e5797205c702a56784519fe184728` |
| 번들 `js/village-final.js` | **469,629 B** (라이브 422,319 B) |
| 번들 재현성 | 소스에서 esbuild 0.28.2 `--bundle --format=esm --target=es2020 --minify` 재번들 → **바이트 동일** `0cf6275b…b0c0df` (소스↔번들 불일치 0) |

**라이브 RC(`ceabad5`) 대비 변경분 — 10파일만 다르고 나머지 90개는 바이트 동일**(3D 자산 56개 포함):

| 파일 | 크기 변화 | 내용 |
| --- | --- | --- |
| `js/village-final.js` | 422,319 → 469,629 | 재번들 |
| `js/village-final.src.js` | 101,270 → 111,148 | P0 세션가드·직원상태 unknown·지시 카운터 |
| `js/village-directive-status.mjs` | 4,386 → 6,503 | `sent` 지시 제외·답장 대조·24시간 stale |
| `js/village-office-data.src.js` | 13,878 → 14,346 | 신선도 = 실제 관측 시각(`pushedAt`/`observedAt`) |
| `modules/p1/p1.css` | 6,049 → 12,200 | NIGHT-M Life House 5영역 |
| `js/village-final.css` · `js/village-p11.css` | +110 · +201 | 위 UI 보조 |
| `integration/access-control/policy.mjs` | 12,037 → 11,743 | 소유자 판정 **UID 단일**(이메일 해시 폴백 제거, fail-closed) |
| `integration/access-control/config.mjs` | 5,747 → 5,895 | `OWNER_SCOPE = { uid: null }` 자리표시자(배포 시 주입) |
| `MANIFEST.sha256` | — | 무결성 목록 |

**검증 (전부 이 환경에서 실제 실행, Node v22.11.0)**

| 검사 | 결과 |
| --- | --- |
| `node integration/scripts/run-tests.mjs` | **87파일 · exit 0** |
| `node integration/scripts/run-tests.mjs --all` | **121파일 · FAIL 0 · exit 0** |
| `scan-preview-rc1.mjs preview-rc1` (빌드 산출물) | **PASS** — 30 텍스트 파일, 프라이버시 위반 0, 전화번호·주민번호·카드번호·비공개 참조 0 |
| 같은 스캔 (OWNER_UID 주입 빌드) | **PASS** — 0 violations (UID는 이미 `main` RC에 공개된 값) |
| `check-privacy.mjs` | 112파일 · **0 violations** PASS |
| `check-index-auth.mjs` | **OK** 10검사 · 경고 3건(기존 3건 그대로: 화면 허용목록 fail-open 경고·`말하는 사람` UI·답장 경로는 워커 담당) |
| `build-rules-proposal.mjs --check` | **IN SYNC** |
| 접근제어 런타임 실측(주입 빌드) | 소유자 UID → `allowed` / 다른 UID → `OWNER_SCOPE_DENIED` / 미로그인 → `AUTH_REQUIRED` / 자리표시자 → `OWNER_SCOPE_UNCONFIGURED` (**fail-closed**) |

---

## 3. 승인 ① — `7f6ee19` RC를 `main` `preview-rc1/`에 올리기 (최소 범위)

**목적**: 검수된 최신 RC를 **접속 가능한 URL**로 확보. 공식 홈은 그대로 둡니다.

| 항목 | 내용 |
| --- | --- |
| 바뀌는 것 | `main`의 `preview-rc1/` 폴더 안 **11파일**(위 10파일 + `MANIFEST.sha256`) |
| 안 바뀌는 것 | `index.html`(블롭 `611bdb8`) · `village.html`(블롭 `86d64cb`) · `README.md` · `assets/` · RTDB 규칙·데이터 · 다른 브랜치 |
| 결과 URL | `https://xsangraalx.github.io/pickle-office/preview-rc1/village-s0.html` (지금과 같은 주소, 내용만 최신) |
| 빌드 방식 | `OWNER_UID=<확정 UID> bash integration/live-readiness/scripts/prepare-pages-preview.sh 7f6ee19` — **현재 라이브 RC와 같은 주입 상태**(UID는 이미 `main`에 공개된 값) |
| 되돌리기 | `preview-rc1/` 갱신 커밋 1개 revert → 이전 라이브 RC(`ceabad5` 내용)로 복귀 |
| 남는 위험 | ① `main`에 커밋 1개가 쌓임(정식 배포 아님, 홈 진입점 무변경) ② RC 안에서 `기존 대시보드` 링크 4곳 404(위 1절, 승격 시 해소) ③ 실기기 미검증(아래 5절) |

> 승인 ①만으로는 **집 버튼이 여전히 Phase 1로 갑니다.** 집 버튼이 최신 화면으로 가려면 승인 ②가 필요합니다.

---

## 4. 승인 ② — 공식 `village.html` 승격에 필요한 최소 검수/승인 사항

### 4-1. 선행 검수 2건 (아직 없음)
| # | 항목 | 현재 상태 |
| --- | --- | --- |
| ②-a | **뭉치 독립 재검수 `984169b` → `7f6ee19`** — 변경 10파일 중 화면 영향 3개(`js/village-final.src.js`·`js/village-directive-status.mjs`·`js/village-final.js`) | **미도착.** Issue #5 마지막 댓글은 14:04 KST **포로리의 재검수 요청**이고 뭉치 응답 없음. `984169b`까지는 뭉치 QA 63/63·P0 7/7 PASS |
| ②-b | **실기기 터치·핀치·캐릭터 탭** | **NOT_TESTED** (지금까지 전부 데스크톱 크로미움 에뮬레이션. 뭉치도 에뮬레이션 63/63) |

### 4-2. RTDB `/private` 최소권한 규칙 (별도 승인 — 문서 준비됨)
- 제출안: `docs/private-minimum-rules-approval-2026-12-03.md` — `"private": { ".read": auth.uid === 확정 UID, ".write": false }` **한 노드 교체**, 하위 `false` 오버라이드 제거(상위 상속으로 효력 0), 롤백·시뮬레이터·REST 401·`PUT` 403 테스트 계획 포함.
- 현재 라이브 규칙은 `/private` 전부 `false` — 승격해도 **데이터는 그대로 닫혀** 있고, 화면은 개인 영역을 `owner_required`로 표시합니다(오류 아님).

### 4-3. `OWNER_UID` 주입 방침 (결정 1건)
| 방안 | 결과 |
| --- | --- |
| (가) 승격 시점에 **주입** | 지금 RC와 동일 동작. 단 규칙 승인 전에는 UI가 소유자로 인정해도 RTDB가 401 → `owner_required` |
| (나) **자리표시자로 승격** (권장) | 개인 영역이 `OWNER_SCOPE_UNCONFIGURED`로 닫힘. 규칙 승인과 **같은 커밋**에서 주입 — 문서 4절의 "규칙+주입 한 세트"와 일치 |

### 4-4. 승격 범위 (파일 실측)
- `village.html` ← `village-s0.html` **교체**(현재 155,246 B → 492,928 B)
- 루트에 **신규 44파일**: `js/` 14 · `integration/access-control/` 10 · `assets/3d/kaykit-furniture/` 14 · `modules/p1/p1.css` · `modules/data/mandalart.mjs` · `integration/functional-upgrade/panel/panel.css` · `integration/investment-center/interior/interior.css` · `village-s0.html`(선택, 원본 경로 유지용)
- `assets/` 기존 56파일은 **이미 동일** → 변경 0
- `index.html` **무수정**(집 버튼 링크 그대로) — 지시대로 링크 중복 수정 안 함
- 되돌리기: `village.html` 1파일 revert + 신규 44파일 삭제 커밋

### 4-5. 권장하지 않는 우회
- `village.html`을 RC로 **리다이렉트/iframe** — 미검수 RC 강제 연결 금지 지시에 어긋나고, 주소가 `preview-rc1`으로 노출됩니다.
- 집 버튼 `href`를 `preview-rc1/village-s0.html`로 변경 — 금지 항목(링크 자체 중복 수정).

---

## 5. 아직 검증하지 못한 것 (NOT_TESTED)

1. **소유자 실제 로그인 E2E** — 이 환경에는 자격증명이 없어 Google 로그인 후 `/private` 200·만다라트 64목표 표시는 미확인. (스텁 인증 E2E는 PC 1920·모바일 390 `/private` 31/31로 PASS 기록 있음)
2. **실기기(iPhone/Android) 터치·핀치·더블탭** — 미검증.
3. `7f6ee19` 화면 변경분에 대한 **뭉치 독립 재검수** — 요청만 남김.
4. 승격 후 Pages 캐시 반영 시점(GitHub Pages 빌드 1~2분) — 배포 후 실측 필요.

---

## 6. 승인 선택지 (대표님)

- [ ] **①만 승인** — 최신 RC를 열 수 있게 (`preview-rc1/` 11파일). 공식 홈·집 버튼은 그대로 Phase 1. 걸리는 시간 ~5분.
- [ ] **① + ② 동시 승인** — 위 4-1 검수 2건이 끝나는 대로 공식 `village.html` 승격. 집 버튼이 최신 화면으로 연결됨.
- [ ] **②만/보류** — RC 갱신도 하지 않고 대기.
- 부속 결정: 4-3 `OWNER_UID` 주입 방안 (가)/(나) — 권장 **(나) 자리표시자로 승격, 규칙 승인과 동시 주입**.
