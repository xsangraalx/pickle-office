# V2 디자인 시안 — 곰뎅 · 꼬미 (STEP 3)

- 브랜치: `feature/village-character-design` (V1 `e5e72e5` 위에 이어서)
- 범위: **곰뎅(하얀 아기 곰)·꼬미(화이트 푸들) 2종만** 다시 제작. 나머지 4종은 사용자 승인 전까지 V1 그대로.
- 추가 비용 0원 · 외부 이미지/모델 파일 0개 (모든 텍스처는 실행 시 canvas 로 생성).
- `main`, `feature/village-phase1-1-s1a`, `village-s0.html`, `index.html`, `modules/office`, `modules/data`, 인증 모듈 무수정.

## 1. V1 문제 → V2 처리

| V1 지적 | V2 처리 |
|---|---|
| 플라스틱 장난감 같은 광택 | 털 재질을 `roughness 1 · metalness 0` + **sheen(플러시 림라이트)** 으로 교체. 반사광이 남던 `bumpScale .09 / roughness .94` 조합 폐기 |
| 단순 도형 조립 같은 신체 | 몸통·다리·팔을 **하나의 라테 곡면**으로 뽑고 정점을 노이즈로 흔들어 솜뭉치 실루엣(`v2FluffyLathe`). 팔은 어깨 안쪽에 숨겨 관절 이음매 제거 |
| 획일적인 원통형 몸체 | 머리 2.4등신(머리 폭 ≈ 몸 폭 × 1.6), 큰 머리 + 작고 통통한 몸, 짧은 팔다리 |
| 과도하게 번쩍이는 검은 눈 | 홍채 그라데이션·동공·하이라이트를 **텍스처로 구운 볼록 렌즈**(`v2EyeMat`). 곰뎅은 블루, 꼬미는 웜 브라운 |
| 인위적인 U자형 웃음 | 가는 튜브 곡선의 자연스러운 미소선 + 코밑 세로선. 기쁨/집중/졸림/인사 표정도 같은 방식 |
| 얼굴 입체감 부족 | 머리 정점을 볼·턱 모양으로 밀어 만든 전용 지오메트리(`headGeo`) + 방사형 그라데이션 볼터치 |
| 개성 없는 제복 | 크림·코랄 **사슴 페어아일 니트**(곰뎅), 파스텔 핑크 **도트 니트**(꼬미) — 니트 짜임·무늬를 canvas 로 생성해 원통에서 찌그러지지 않게 보정 |

## 2. 구현 파일

```
modules/characters/character-materials.mjs   털/니트/눈/볼터치 재질 + 절차적 텍스처, 솜뭉치 지오메트리
modules/characters/character-face-v2.mjs     표정 파츠 V2 (V1 과 동일 인터페이스)
modules/characters/species-v2.mjs            곰뎅·꼬미 빌더 (dims.bodyRadius 로 옷 셸이 몸에 밀착)
modules/characters/species.mjs               buildSpecies 가 def.design==='v2' 이면 V2 빌더로 분기
modules/characters/character-wardrobe.mjs    buildKnitOutfit 추가(니트 1종) — V1 4종은 buildOutfitV1 로 보존
modules/characters/character-defs.mjs        곰뎅·꼬미 정의(하얀 털·니트 색·얼굴 파라미터)
```

유지된 인터페이스: 표정 5종, 동작 11종(`character-animator.mjs` 수정 없음), 의상 4종(색만 다른 니트),
`behavior-map.mjs` 좌석/이동 계약, `character-builder.mjs` 조립 API, 소품 앵커.

## 3. 성능 (헤드리스 Chromium, swiftshader, 1600×860)

| 화면 | V1 | V2 |
|---|---|---|
| 곰뎅 1명 (정면) | 51 draw · 19.8k tri | **33–36 draw · 18.9k tri** |
| 꼬미 1명 (정면) | 64 draw · 21.8k tri | **36–40 draw · 25.5k tri** |
| 라인업 6명 | 315 draw · 109k tri | **269 draw · 111.7k tri** |

- 정적 장식(잔털·곱슬·니트 장식)은 재질별 `Batch` 병합, 텍스처·재질은 키로 캐시.
- 라인업 수치는 V1 4종이 그대로 포함된 값이다(2종만 V2).

## 4. 검증

- 콘솔 에러 0건 (라인업 / 개별 / 의상 4종 / 상태 연결 / 표정 5종 / 동작 11종 전수 렌더).
- 스크린샷: `downloads/character-v2-step3/` (`v1-*`, `v2-*`, `expr-*`, `v2check-*`).
- 미리보기: `character-preview.html` · `preview/character-preview.standalone.html`(생성물).

## 5. 남은 일 (승인 후)

1. 승인되면 포로리·채티·뭉치·버핏에 같은 품질 기준 적용(`species-v2.mjs`에 빌더 추가).
2. `village.html` 통합 시 좌석 anchor·LOD·전체 렌더 예산은 포로리 담당 범위.
3. 니트 의상 3종(일상·잠옷·계절)은 색만 다르게 유지 중 — 개별 디자인 고도화는 보류.

---

# V2.1 — 봉제인형 실루엣·니트 전면 재수정 (2026-12-02)

레퍼런스 `downloads/ref-white-baby-bear.png` 를 기준으로 `90f84fe` V2 시안을 다시 지었다.
대표님 불승인 사유 4가지를 그대로 겨냥했다.

| 지적 | V2 (90f84fe) | V2.1 처리 |
|---|---|---|
| **목 없는 통통한 일체형 실루엣** | 머리와 몸 사이 틈·얇은 목 고리, 팔다리가 원통 | 머리 아래를 오므라드는 둥근 턱(`headGeo` jaw 0.17)으로 깎아 **두꺼운 골지 터틀넥(높이 0.14, 42골) 안에 파묻었다**. 턱이 목도리 위에 얹혀 목 틈 0. 몸통은 밑단이 넓은 달걀형(최대 반지름 0.273). |
| **니트 소매 & 큼직한 페어아일** | 몸통만 니트, 팔은 흰 원통+링 | **곰뎅**: 코랄 골지 목 시보리 + 어깨→손목을 덮는 긴 니트 소매 + 소매 끝 코랄 골지 커프 + 그 아래로만 살짝 보이는 앞발. 가슴 전체를 채우는 크림·코랄 사슴 페어아일(사슴 5마리/한 바퀴, 지그재그 경계 + 눈꽃). **꼬미**: 핑크 니트 긴 소매 + 하트/케이블 패턴. |
| **복슬복슬한 봉제인형 털** | 매끈한 구·원통, 플라스틱 하이라이트 | 털 재질을 `specularIntensity 0.16 · sheen 0.85` 로 눌러 광택 제거, **촘촘한 털 노말맵**(26,000가닥 + 솜 뭉침 3층) 적용. 머리·귀·주둥이·팔다리·꼬리에 **프레넬 림 털 셸**(값 노이즈로 보풀 끊기)을 덧씌워 윤곽을 보푸라기처럼. |
| **자연스럽고 순한 얼굴** | 하늘색 홍채로 부릅뜬 눈, 넓은 미소선 | 딥 네이비 홍채(`#101C2E→#3A6088`) + 방사 홍채 결 + 큰 사각 캐치라이트/작은 반사점 **이중 하이라이트**, 큰 동공. 도톰한 하얀 주둥이에 콧등이 넓은 코(1.2× 타원), **곰 미소(코밑선 + 두 아치)**, 방사형 볼터치. 꼬미는 웜 브라운 눈 + 정수리 곱슬 톱놋·처진 곱슬귀(머리 곡면을 따라 붙도록 재배치). |

## 1. 구현

```
character-materials.mjs  털 노말맵(height→normal), 프레넬 털 셸 셰이더(값 노이즈), 
                         페어아일 캔버스 재작성(사슴·눈꽃·지그재그·하트·케이블), 니트 노말맵, 눈 텍스처
species-v2.mjs           곰뎅·꼬미 실루엣 재작성(목도리/스웨터/소매 치수를 dims 로 넘김), 털 셸 적용
character-wardrobe.mjs   buildKnitOutfit — 몸통 셸 + 골지 터틀넥(실제 골 지오메트리) + 밑단 + 긴 소매 + 커프
                         + 암홀 마개(팔이 아니라 몸통에 붙어 팔을 들어도 구멍이 안 드러남)
character-face-v2.mjs    곰 미소(두 아치), 주둥이 곡면에 맞춘 입 위치, 볼터치 위치 보정
character-defs.mjs       곰뎅·꼬미 비율·눈 사양·니트 색 갱신
```

유지된 계약: 표정 5종 / 동작 11종 / 의상 4종 / 소품 / `behavior-map` 좌석 규칙 / `createCharacter` API.
`main`, `village.html`, `modules/office`, `modules/data`, 인증 모듈 무수정. 외부 이미지 파일 0개(모든 텍스처는 실행 시 canvas 생성, 추가 비용 0원).

## 2. 성능 (헤드리스 Chromium · swiftshader · 1000×1100)

| 화면 | V2 | V2.1 |
|---|---|---|
| 곰뎅 1명 | 33–36 draw · 18.9k tri | **52 draw · 42.5k tri** |
| 꼬미 1명 | 36–40 draw · 25.5k tri | **60 draw · 88.0k tri** (곱슬 곱슬 뭉치 3배) |
| 라인업 6명 | 269 draw · 111.7k tri | **312 draw · 197.9k tri** |

- 증가분은 대부분 **털 셸(캐릭터당 6~8 draw)** 과 곱슬 뭉치다.
- 저사양 대응: `setFurShell(false)` (character-materials.mjs) 한 줄로 셸을 끄면 캐릭터당 6~8 draw 가 빠진다.
  마을 통합 시 LOD 판단에 쓰도록 열어 두었다.

## 3. 검증

- 헤드리스 캡처 21컷: 정면·3/4·측면·후면(곰뎅), 정면·3/4·측면(꼬미), 표정 4종, 동작 3종(type/greet/sit), 라인업, 의상 4종×2 — **콘솔 에러 0**
- 스크린샷: `downloads/character-v2.1-step3/` (`v21-*`, `v21b-*`, `v21c-*`, `v21d-*`, `standalone-*`)
- 원격 미리보기(원격 브라우저에서 실제 렌더 확인): `https://raw.githack.com/xsangraalx/pickle-office/feature/village-character-design/preview/character-preview.standalone.html`
  (jsDelivr 는 .html 을 text/plain 으로 내려 소스가 보이므로 쓰지 않는다)
- 비교 이미지: `downloads/character-v2.1-step3/compare-v1-v2-v21.png` (레퍼런스 / V1 / V2 / V2.1),
  `compare-v2-v21-kkoomi.png`
- `preview/character-preview.standalone.html` 재빌드 후 동일 수치·에러 0 확인

## 4. 남은 한계 (정직하게)

- 실제 사진 수준의 파일 털은 절차적 프리미티브로는 한계가 있다. 실루엣 보풀은 셸+노말맵으로 근사했다.
- 카메라를 정면에서 크게 벗어나면(측면 90°) 목도리·어깨 접합이 단순한 원통으로 보인다. 마을 화면은 정면~3/4 위주라 우선순위를 낮췄다.
- 레퍼런스 대비 스웨터 두께감은 아직 얕다(셸 1겹). 필요하면 밑단·커프에 파일 파일(purl) 지오메트리를 더 넣을 수 있다.
