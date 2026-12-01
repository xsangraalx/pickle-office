# 빌리지 캐릭터 6종 디자인 업그레이드 — 검토 결과 및 시안

- 브랜치: `feature/village-character-design` (기준 `origin/main` = `6e9bf5e`)
- 범위: 지시 1~4단계(구조 확인 → 방식 검토 → 시안 제작 → 독립 미리보기)
- **5~6단계(최종 모델·GLB 적용, 기존 빌리지 교체)는 대표님·채티 승인 후 진행**한다.
- 추가 비용 0원 · 외부 에셋 0개 · `main` / `village-s0.html` / `modules/office` / `modules/data` / 인증 모듈 무수정.

---

## 0. 한눈에

| 항목 | 결과 |
|---|---|
| 캐릭터 | 6종 (곰뎅·뭉치·채티·꼬미·포로리·버핏) |
| 제작 방식 | Three.js r161 **절차적 지오메트리** (외부 GLB/텍스처 없음) |
| 의상 | 4종 (업무복·일상복·잠옷·계절복) × 6명 |
| 표정 | 5종 (기본·기쁨·집중·졸림·인사) |
| 동작 | 11종 (대기·걷기·앉기·타이핑·독서·커피·회의·인사·휴식·수면·성취) |
| 미리보기 | `character-preview.html` (라인업 / 개별 360° / 의상 4종 / 상태 연결) |
| 성능(측정) | 라인업 6명 **315 draw · 109k tri**, 개별 1명 **54 draw · 20k tri** |
| 콘솔 에러 | 0건 (헤드리스 Chrome 렌더 검증) |

---

## 1. 1단계 — 기존 구조 확인

### 1.1 조직·캐릭터 (변경 없이 그대로 사용)

출처: `village.html` `STAFF` (main `6e9bf5e`), 동물 표기는 `index.html` `ACTORS.animal`.

| id | 이름 | 직급 | 부서 | 담당 | 대표색 | 소속 건물(home) | 동물 |
|---|---|---|---|---|---|---|---|
| `gomdeng` | 곰뎅 | CEO | 경영총괄실 | 전체 업무 총괄 · 내부 결재 | `#C98A4B` | `hq` | 곰 |
| `mungchi` | 뭉치 | COO | 운영지원실 | 업무 연속성 · 백업 · 시스템 운영 지원 | `#9C86D9` | `hq` | 토끼 |
| `chati` | 채티 | CSO | 전략기획실 | 사업전략 · 데이터 분석 · 콘텐츠 기획 | `#4B8FD6` | `hq` | 로봇 |
| `kkoomi` | 꼬미 | CMO | 콘텐츠마케팅부 | 콘텐츠 마케팅 실무 · 채널 운영 | `#E08AA6` | `automation` | 푸들 |
| `porori` | 포로리 | 팀장 | 콘텐츠사업부 | 러닝센터 · 생활건강 · 주식 · 포니크 · 토큰 소진 대행 | `#7FA86A` | `learning` | 다람쥐 |
| `buffett` | 버핏 | CIO | 주식연구소 | 투자 리서치 · 포트폴리오 (매매 권한 없음) | `#3F5FBF` | `investment` | **미정** |

- **버핏의 동물은 기존 데이터에 정의가 없다.** 이번 시안은 '부엉이'로 제안한다(`docs/character-behavior-mapping.md` §7 참고, 교체 비용 낮음).
- 이름·직급·부서·색은 기존 값을 그대로 썼다. 새 캐릭터나 새 직급을 만들지 않았다.

### 1.2 건물과 좌석(방) 정보

출처: `village.html` `BUILDINGS[].rooms`.

| 건물 id | 이름 | 배정된 방(rooms) |
|---|---|---|
| `hq` | 본사 오피스 | 곰뎅 CEO실 · 채티 전략기획실 · 뭉치 사업관리실 |
| `meeting` | 회의센터 | (공용) 대회의실 |
| `poniq` | 포니크 사업관 | 포로리 사업관리 데스크 · 꼬미 채널·정산(방문) |
| `automation` | 자동화 스튜디오 | 꼬미 콘텐츠 데스크 · 채티 대량 제작(방문) |
| `revenue` | 수익관리센터 | (공용) |
| `learning` | 러닝센터 | 포로리 러닝 데스크 |
| `investment` | 주식연구소 | 버핏 리서치 데스크 · 포로리 기록·브리핑(방문) |
| `cafe` | 카페 라운지 | (공용) 휴식 |
| `residence` | 기숙사 | (공용) 휴게·교대 |
| `life` | Life House | (비공개) |

### 1.3 지금 캐릭터가 그려지는 방식

| 위치 | 방식 | 비고 |
|---|---|---|
| `village.html` (3D 마을, Phase 1) | **건물만 3D**. 캐릭터 메시는 아직 없음 | 정보 패널·미니맵에서 `STAFF` 데이터만 사용 |
| `index.html` (2D 사무실) | `assets/char/*.webp` **2D 스프라이트** | 320×320 알파, 이동 4방향 + 서류 + 대화 + 휴식 포즈 |
| `assets/agents/*.webp` | 이름표·데스크 목록용 얼굴 아바타 5종 | |

→ 3D 마을에는 **캐릭터 레이어가 아직 없으므로**, 이번 시안은 마을을 건드리지 않고 독립 모듈로 만들었다.

### 1.4 Three.js r161 사용 방식

- `village.html`은 importmap으로 `three@0.161.0` + `three/addons/`를 jsDelivr CDN에서 불러온다. 이번 페이지도 **동일한 버전·동일한 CDN**을 쓴다(추가 의존성 없음).
- 모바일 대응: `setPixelRatio(min(dpr, 900px 미만 1.5 / 1600px 이상 1.4 / 그 외 1.7))`, `PCFSoftShadowMap`, 정적 지오메트리는 재질별 전역 병합으로 draw call 절감.
- 이번 시안도 같은 규칙(pixelRatio 상한, PCFSoft, 그림자 1개 방향광)을 따랐다.

### 1.5 Office 계약에서 가져다 쓸 상태 이름

`modules/office/staff-status.mjs` `ANIMATION_HINTS`, `village-bridge.mjs` `ANIMATION_MAP` (값 동일):

```
working → desk_work      reviewing → reading      meeting → meeting
waiting_approval → waiting   idle → idle_activity  blocked → blocked
resting → rest           quota_exhausted → return_home
offline → offline        unknown → neutral
```

`village-view.mjs`는 캐릭터마다 `{ staffId, name, department, effectiveStatus, statusLabel, animationHint, currentTaskId, buildingId, lastReportedAt }`를 돌려주고 `flags: { synthetic, liveAgentConnection: false }`로 데모 여부를 표시한다.

---

## 2. 2단계 — 제작 방식·라이선스·모바일 성능 검토

### 2.1 방식 비교

| 방식 | 장점 | 단점 | 판정 |
|---|---|---|---|
| **A. 절차적 Three.js** (채택) | 6명 모두 다른 실루엣을 코드로 제어, 의상·표정·동작 파라미터화, 파일 용량 0, 라이선스 문제 0, 색·비율 즉시 수정 | 모델러 없이 만드는 한계(디테일 상한), 초기 제작 비용 | **채택** — 이번 목표(시안 검토·빠른 수정)에 가장 맞음 |
| B. 무료 GLB 에셋 | 완성도 높은 조형 | 6종을 한 세트로 맞추기 어렵고 라이선스·저작자 표시 확인 부담, 의상 교체·표정 제어가 모델마다 달라 통합 비용 큼 | 보류 (5단계에서 '최종 모델' 대안으로 재검토) |
| C. 유료 에셋/구독 | 최고 완성도 | **추가 비용 발생 → 지시 위반** | 제외 |

### 2.2 라이선스

| 자산 | 라이선스 | 재배포 |
|---|---|---|
| Three.js r161 (CDN) | MIT | 가능 (기존 마을과 동일) |
| Jua / Noto Sans KR (Google Fonts) | OFL 1.1 | 가능 |
| 캐릭터·의상·소품·바닥 텍스처 | **이 저장소에서 코드로 생성** | 자체 제작, 제약 없음 |

외부 이미지·모델 파일을 하나도 포함하지 않았으므로 라이선스 고지 의무가 늘지 않는다.

### 2.3 성능 측정 (헤드리스 Chrome, 1600×1000)

| 화면 | draw calls | triangles | 비고 |
|---|---|---|---|
| 라인업 6명 | 315 | 109k | 그림자 패스 포함 |
| 개별 1명 | 54 | 20k | |
| 의상 4벌(1명) | 201 | 77k | |

**모바일 목표 예산**: 6명 동시 표시 시 draw call ≤ 180, 삼각형 ≤ 120k, 30fps 이상.
현재 315는 예산을 넘으므로 6단계 통합 시 다음을 적용한다.

1. 옷 장식·무늬·얼굴 정적 파츠를 재질별로 병합 (`character-kit.mjs`의 `Batch` 유틸 — 마을의 `mergeGeometries` 방식과 동일). 표정 파츠는 visible 토글이므로 병합 대상에서 제외.
2. 원거리 캐릭터는 `THREE.LOD`로 단순 메시(얼굴·옷 장식 제거) 사용.
3. 그림자는 캐릭터 1개만 실시간, 나머지는 접지 그림자(이미 구현된 `makeContactShadow`)로 대체.
4. 저사양/`prefers-reduced-motion`에서는 애니메이션 주기 1/2, 그림자 맵 1024 → 512.

---

## 3. 3단계 — 캐릭터 6종 시안

### 3.1 공통 규칙

- **비율**: 머리 2~2.5등신, 머리 폭 ≈ 몸통 폭 × 1.1~1.4, 짧고 통통한 팔다리, 발이 보이는 다리 길이.
- **얼굴**: 큰 눈(검은 눈 + 흰 하이라이트 2점), 작은 코, 곡선 입꼬리, 볼터치. 눈썹은 얇게.
- **촉감**: 플러시 범프 텍스처(절차 생성), 천은 옷감 결, 로봇만 광택 셸.
- **소품은 오른손에 쥔다** — 팔을 움직이면 소품이 함께 움직인다(별도 앵커 없음).
- **시그니처는 의상과 무관하게 유지**: 곰뎅 빨간 목도리, 꼬미 파란 목걸이.

### 3.2 캐릭터별 콘셉트

| 캐릭터 | 실루엣(구분점) | 체형 | 시그니처 | 소품 |
|---|---|---|---|---|
| **곰뎅** CEO | 동그란 귀 두 개 + 넓은 배 | 가장 넓고 묵직 | 빨간 니트 목도리 | 결재 도장 / 서류 가방 / 클립보드 |
| **뭉치** COO | 긴 귀(한쪽 접힘) + 홀쭉한 몸 | 가장 키가 큼 | 라벤더 반다나 · 둥근 안경 | 운영 체크 클립보드 / 태블릿 |
| **채티** CSO | 안테나 + **다리 없는 호버** + 파란 바이저 | 원통형, 떠 있음 | 파란 바이저 · 안테나 볼 | 데이터 태블릿 / 커피 |
| **꼬미** CMO | 곱슬 털 뭉치 + 처진 긴 귀 + 폼폼 꼬리 | 가장 작음 | 파란 목걸이 · 분홍 리본 | 카메라 / 스마트폰 |
| **포로리** 팀장 | 머리보다 큰 S자 다람쥐 꼬리 + 뾰족 귀 | 마름 | 연둣빛 니트 목도리 | 학습 노트 / 도토리 |
| **버핏** CIO | 달걀 몸 + 얼굴 원판 + 귀깃 + 날개 팔 | 둥글고 넓음 | 남색 깃 · 반달 안경 · 금색 눈 | 리서치 차트 / 돋보기 |

### 3.3 의상 4종 (색은 캐릭터별로 다름)

| id | 이름 | 구성 | 머리장식 예 |
|---|---|---|---|
| `office` | 업무복 | 블레이저 / 조끼 / 재킷 + 셔츠 깃 + 단추 | 안경(뭉치·버핏), 리본(꼬미) |
| `casual` | 일상복 | 후드 + 주머니 + 끈, 멜빵(꼬미) | 캡, 비니, 헤드폰 |
| `pajama` | 잠옷 | 느슨한 파자마 + 별 무늬 + 커프스 | 나이트캡, 수면 아이패치 |
| `season` | 계절복(12월) | 코트 + 벨트 + 목도리/귀마개 | 귀마개, 비니 |

### 3.4 표정 5종

| id | 이름 | 눈 | 입 | 쓰임 |
|---|---|---|---|---|
| `default` | 기본 | 또렷한 눈 | 작은 미소 | 대기·앉기 |
| `happy` | 기쁨 | ∩ 아치 눈 | 벌린 웃음 + 혀 | 성취·인사 응답 |
| `focus` | 집중 | 눈 축소 | 일자 입 | 타이핑·독서·막힘 |
| `sleepy` | 졸림 | 반쯤 감긴 눈꺼풀 | 작은 o | 휴식·수면 |
| `greet` | 인사 | 또렷한 눈(조금 크게) | 고양이 입(ω) | 인사·회의 |

### 3.5 동작 11종 (리그 회전만으로 구현 — 모델 재생성 없음)

`idle · walk · sit · type · read · coffee · meeting · greet · rest · sleep · happy`
착석 상태에서도 타이핑 손떨림, 독서 고개 스캔, 두리번 같은 **미세 애니메이션**이 계속 돈다.

---

## 4. 4단계 — 독립 미리보기 페이지

- 파일: `character-preview.html` + `modules/characters/*.mjs` (아래 파일 맵)
- 화면 4종: **라인업**(6명 비교) / **개별 보기**(360° 회전 + 의상·표정·동작·소품 전환) / **의상 4종**(한 명을 4벌로) / **상태 연결**(Office 상태 → 행동 매핑 시뮬레이션)
- URL 파라미터: `view`, `id`, `outfit`, `expr`, `anim`, `prop`, `chrome=0`(UI 숨김), `shot=1`(스크린샷 고정), `rot`
- 실행: `character-preview.html`을 정적 서버로 열면 된다(예: `python3 -m http.server`). 외부 의존은 Three.js CDN과 Google Fonts뿐이다.
- **공유용 단일 파일**: `preview/character-preview.standalone.html` — 모듈을 인라인으로 묶은 자동 생성물이다
  (`python3 scripts/build-character-preview-standalone.py`). GitHub Pages가 `main`만 서빙하는 동안에도
  htmlpreview 같은 원격 뷰어에서 브랜치 시안을 바로 열 수 있게 하려는 것이다.
  생성물이므로 직접 수정하지 말고 원본 모듈을 고친 뒤 다시 빌드한다.
- HUD에 현재 draw call·삼각형 수를 표시해 성능 예산을 눈으로 확인할 수 있게 했다.

### 파일 맵

```
character-preview.html                  페이지(레이아웃·CSS·importmap)
modules/characters/
  character-defs.mjs                    6종 정의(색·비율·의상·소품·표정 파라미터)
  character-kit.mjs                     재질·지오메트리·접지그림자·정적 병합(Batch)
  character-face.mjs                    표정 파츠(플러시형 / 로봇 바이저형)
  species.mjs                           6종 실루엣 빌더(곰·토끼·로봇·푸들·다람쥐·부엉이)
  character-wardrobe.mjs                의상 4종·머리장식·소품 11종
  character-builder.mjs                 종+의상+표정+소품 조립 API
  character-animator.mjs                동작 11종·깜빡임·Zzz·스파클
  behavior-map.mjs                      Office 상태 → 좌석/이동 → 동작 매핑 계약
  preview-app.mjs                       화면·카메라·UI
docs/character-design-upgrade.md        이 문서
docs/character-behavior-mapping.md      포로리 통합용 행동 매핑 명세
```

### 검증

- 헤드리스 Chrome(1600×1000 / 1000×1000 / 390×844)에서 렌더 확인, 콘솔 에러 0건.
- 라인업·개별·의상·상태 4개 뷰 모두 정상 렌더.
- 캐릭터 6명이 모두 다른 실루엣(귀·꼬리·체형·다리 유무)으로 구분됨.

---

## 5. 5~6단계(승인 후) 예정

1. `village.html`에 캐릭터 레이어 추가 — 기존 건물·조명·입력은 그대로 두고 장면에 그룹만 추가.
2. 좌석 좌표 확정 — `behavior-map.mjs`의 `SEATS.anchor`는 **제안값**이며, 실제 책상 메시 좌표로 교체.
3. Office 연결 — `modules/office`의 `getCharacters()` 결과를 `resolveVisual()`에 넣기만 하면 된다(새 상태 엔진 없음).
4. 성능 예산 맞추기 — §2.3의 4가지 적용 후 실기기 측정.
5. 교체 전 대표님·채티 승인.

## 6. 제약 준수 확인

- `main`(`6e9bf5e`), `village-s0.html`, `modules/office/`, `modules/data/`, 인증 모듈 **무수정**
- 새 브랜치 `feature/village-character-design`에서만 작업
- 추가 비용 0원 (유료 모델·에셋·구독 없음)
- 기존 `village.html`·`index.html`은 건드리지 않음
