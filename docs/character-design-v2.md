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
