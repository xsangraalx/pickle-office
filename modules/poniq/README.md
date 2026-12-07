# 포니크 사업관 읽기 모델 (`modules/poniq`)

2026-12-07 · 포로리 · **격리 브랜치 전용** (main 병합·배포는 대표 승인 사항)

## 무엇인가

AI 마을 `포니크 사업관`이 원본 구글 시트(`[소싱] 마그네틱속눈썹`)의 **요약 스냅샷**을 읽어
KPI·제품 단계·재고를 표시하기 위한 순수 함수 모델이다. 지금 화면은 PONIQ 4개 KPI가 전부
리터럴 `미연동`이고 데이터 섹션이 `보류`로 고정돼 있다. 이 모델을 연결하면 아래가 실제 값이 된다.

| 화면 | 지금(3728b6c) | 이 모델 연결 후 |
| --- | --- | --- |
| KPI 매출 | 리터럴 `미연동` | `미연동` (판매·정산 원본 없음 — 그대로 정직 표시) |
| KPI 재고 | 리터럴 `미연동` | `0개` + `이동 중 2,000개(재고 아님)` |
| KPI 런칭 진행률 | 리터럴 `미연동` | `20%` (1/5단계 · 계산값) |
| KPI 발주 | 리터럴 `미연동` | `속눈썹 2,000 · 뷰러 2,000` |
| 데이터 연동 | `보류` 고정(계약 확정 전 문구) | `부분 연결` + 스냅샷 기준 시각·오래됨 표시 |
| 제품 스냅샷(신규) | 없음 | `CT10-2..9`: 배대지·수입 진행 중, 3PL 입고 전 |

## 쓰는 법

```
import { buildPoniqView, validatePublicSnapshot } from './modules/poniq/read-model.mjs';

const raw = await loadSnapshot();            // 아래 A 또는 B
const check = validatePublicSnapshot(raw);   // 비공개 키가 있으면 여기서 거부
const view = buildPoniqView(check.ok ? raw : null, { error: !check.ok });
```

`view.kpis.{sales,stock,launchProgress,order}` → `buildingKpiSection()` `case 'poniq'`
`view.connection` → `dataSection()` 의 hold 분기 대체
`view.products` → 5탭 중 `제품` 탭(출시·운영 트랙)
`view.tasks` → `업무` 탭(마감일이 있는 항목만)

## 스냅샷 공급 경로 (셋 중 하나, A를 권장)

- **A. 정적 요약 JSON** — 시트를 읽은 쪽(포로리·꼬미)이 `modules/poniq/snapshot.json`(또는
  `data/poniq-summary.json`)을 갱신·커밋. 공개 저장소에 올라가도 되는 값만 담는다.
  서버·Firebase·시트 권한 변경이 필요 없다. 갱신 지연은 `observedAt`·`오래됨`으로 정직하게 드러난다.
- **B. 소유자 전용 엔드포인트** — `/private/poniq/summary`(소유자 UID 읽기 전용)에 서버측
  동기화가 쓴다. 실시간에 가깝지만 **Firebase 규칙·워커 변경 = 별도 승인**이고, 현행 후보에는
  승인된 `/private/poniq` 계약이 없다(닷 `HOST_NOT_AVAILABLE` 판정과 같은 이유).
- **C. 브라우저에서 Sheets API 직접 호출 — 금지.** 시트 접근 토큰·시트 ID가 공개 페이지로
  나가고, 원가·잔금 행까지 같은 권한으로 노출된다.

## 지키는 규칙 (테스트로 고정)

1. **미입고는 재고가 아니다** — `onHand = receivedQty - soldQty`. 배대지에서 출고돼 3PL 검수 전인
   물량은 `inTransit` 으로만 표시한다. 현재 속눈썹 2,000개는 전부 `inTransit`, `onHand` 는 0.
2. **없는 값은 0이 아니다** — 스냅샷 없음 → `미연동`, 읽기 실패 → `연동 오류`,
   입고 수량 미확인 → `미연동`(0 아님).
3. **4,000개 단일 표기 금지** — 발주 KPI는 속눈썹/뷰러를 나눠 적는다(과거 픽서 합산 오기 재발 방지).
4. **비공개 키 거부** — `unitPrice`·`cost`·`margin`·`balance`·`sheetId`·`spreadsheetId`·
   `trackingNo`·`recipient`·`ownerEmail`·`phone`·`account`·`token` 이 스냅샷에 있으면
   `validatePublicSnapshot` 이 실패한다.
5. **신선도 표시** — `observedAt`(스냅샷 기준)과 `source.updatedAt`(시트 수정)을 화면까지 넘긴다.
   24시간이 지나면 `오래됨`.

## 테스트

```
node --test tests/poniq/
```

13건: 미입고/재고 분리, 0 vs 미연동, 4,000개 금지, 진행률 계산, 오래됨, 비공개 키 거부, 5단계 순서.
