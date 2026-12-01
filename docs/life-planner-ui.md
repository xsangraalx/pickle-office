# Life Planner · 2027 만다라트 화면 (VILLAGE-LIFE-PLANNER-UI)

포로리 담당 3D 마을 화면에 2027 만다라트 v3.0 구조 화면과 Life Planner 요약·기간 선택·버킷/로드맵·성장/성취 화면을 붙였다.
공개 화면에는 **목표 제목·목표값·실적을 넣지 않는다**. 합성 값은 `?demo=1`에서만, '합성' 표기와 함께 나온다.

- 파일: `village-s0.html` (CSS `.planner*`, JS `PL_STATE`~`bindPlannerLinks`), `modules/data/mandalart.mjs`(읽기 전용 재사용)
- 브랜치: `feature/village-phase1-1-s1a`
- `main`·`village.html` 무수정, 추가 비용 0원

## 1. 화면 구성

| 탭 | 내용 | 데이터 |
| --- | --- | --- |
| 만다라트 | 9×9 격자(8영역 × 8슬롯 = 64목표) + 중심 목표 칸, 목표 클릭 → 상세 모달 | 구조만. 목표 ID·슬롯 번호 표시, 제목·수치 없음 |
| Life Planner | 종합 달성률·측정률·성장 단계·데이터 상태 요약, 연도(2027~2031)·분기/월/주 선택, 8영역 목록 | `buildLifePlannerView()` 집계(전부 미측정 → `—`) |
| 버킷 · 로드맵 | B01–B40 버킷 칩, 12개월 로드맵 카드 | 구조만(제목·연결 미표시) |
| 성장 · 성취 | 성장 단계·산정 근거·검증 상태, 최근 성취/활동 목록 | `createPublicView().growth` + Office 활동 로그(데모) |

진입점: 독 `Life Planner`·`만다라트`·`성취 기록`, 통합 검색(자동 인덱스), 본사/러닝센터/Life House/회의센터 건물 패널의 **이 건물에서 여는 화면**, 직원 행 클릭 → 직원 프로필 모달.

## 2. 데이터 규칙

- 데이터 계층 `modules/data/mandalart.mjs`를 동적 import해 `buildLifePlannerView()`·`createPublicView()`를 그대로 쓴다. 로드되지 않아도 같은 구조를 화면에서 조립하므로 화면은 뜬다(계산만 생략).
- 공개 모드: `createPublicView()` 결과(영역 ID·개수·반올림 달성률만, `progressExposed:false`)를 쓰고 제목·목표값·실적은 만들지 않는다.
- `?demo=1`: `합성 NN`·`합성 NN-NN` 라벨의 고정 합성 데이터. 상세 모달·패널에 '합성 데모 값(실적 아님)' 표기.
- 연결 전 값은 `미연결`·`미측정`·`—`로 표시하고 0%나 임의 진행률을 만들지 않는다.
- 연도만 바꾸면 목표 ID가 `M28-…`로 바뀌고 같은 구조가 그려진다(2028년 이후 데이터 추가 대응).

## 3. 검증 (2026-12-01)

| 항목 | 결과 |
| --- | --- |
| 미리보기 | `https://rawcdn.githack.com/xsangraalx/pickle-office/ad24f29/village-s0.html?dev=1` (데모: `&demo=1`) |
| PC 1920×993 | 콘솔 오류 0건, 4탭·목표 모달·연도 변경·기간 선택·검색 진입·Esc 닫기 PASS |
| 모바일 390×844 | 콘솔 오류 0건, 가로 넘침 없음(390/390), 9×9 격자·탭 스크롤 PASS |
| 성능 | draw call 73 · tri 117.7k (기존과 동일, 증가 없음) |
| 회귀 | 좌우 패널·보기 전환·직원 프로필·건물 패널 링크 PASS, `main`·`village.html` 무변경 |

## 4. 남은 것 (포로리 범위 밖)

- 실제 목표 제목·목표값·실적: 비공개 인증·전송 확정 후(채티 산출물).
- 승인본 만다라트 JSON은 저장소에 넣지 않는다(`.gitignore` `private-data/`, `mandalart_*private*.json`).
- 최종 병합·배포는 채티/대표님 승인 후.
