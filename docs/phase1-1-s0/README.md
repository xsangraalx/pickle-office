# Phase 1.1 S0 — 테스트 페이지 안내

- **테스트 페이지**: 저장소 루트 `village-s0.html` (브랜치 `feature/village-phase1-1-s0`)
- **운영 페이지**: `village.html` (main, 수정하지 않음)
- 기준 커밋: `6e9bf5e`

## 열어 보는 방법

1. 로컬: 저장소 루트에서 `python3 -m http.server 8765` 실행 후 `http://localhost:8765/village-s0.html`
2. 공개 미리보기(커밋 고정): `preview/live.html`을 rawcdn.githack.com의 커밋 경로로 열면 항상 최신 `village-s0.html`을 불러옵니다.

## 화면 조작 (하단 S0 바)

| 그룹 | 값 | 설명 |
|---|---|---|
| 보기 | 마을 / 내부 / 외관 | `VIEW_WORLD` / `VIEW_INTERIOR` / `VIEW_EXTERIOR` (본사 기준) |
| 시간 | 낮 / 노을 / 밤 | DAY / EVENING / NIGHT 프리셋 |
| 품질 | 낮음 / 보통 / 높음 | DPR·그림자·접촉그림자·실내등 |
| 노출 | 0.85 / 1.00 / 1.15 | 톤매핑 노출 비교 |
| 톤매핑 | ACES / AgX / Linear | 비교용 (기본 ACES) |

## 계측 API (`window.PAV_S0`)

```js
PAV_S0.state()            // 설정·조명·그림자·자원·오류 요약
PAV_S0.setView('WORLD'); PAV_S0.setTime('NIGHT'); PAV_S0.setQuality('low')
PAV_S0.measureStart(10);  // 10초 계측
PAV_S0.measureResult()    // { medianMs, p95Ms, avgMs, samples }
PAV_S0.sweepFacade(180)   // 외벽 자동 숨김 전환 횟수(깜빡임 검사)
PAV_S0.phase2             // 앵커·충돌체·NAV·설계 12항목
```

`PAV_S0._scene` / `_camera`는 검증용 디버그 참조입니다.

## 검증 자료

- 검증 보고서: `validation-report.md`
- 계측: `metrics.json`, `metrics.csv`
- 전후 화면: `screenshots/`
- 외부 에셋: `assets-kaykit.md`
- Phase 2 구조: `phase2-schema.json`
