# INVESTMENT-CENTER v3.2 — 포로리 파트 (검증·구현)

명세 v3.2(주식연구소 최종 구현 명세) 중 **포로리 담당 범위**를 코드와 실측으로 고정한 모듈입니다.
기존 `investment-center` v1(시트 직결 7화면)은 그대로 두고, v3.2 는 **이전 후 독립 운영** 모델로 병렬 추가했습니다.

| 파일 | 역할 | 명세 |
| --- | --- | --- |
| `trades.mjs` | 거래·보유 스키마, 평균단가·실현손익, §6 검증 계산식, 수정·취소 | §5 · §6 · §9 |
| `migration.mjs` | 시트 1회 이전(B2:J7 · A19:K34)과 원본 대조 보고서 | §2 · §6 |
| `parser.mjs` | 자연어 매수·매도·수정·취소·관심종목·질문 파서와 즉시 반영 | §5 |
| `feeds.mjs` | 무료 시세(네이버→야후)·DART 공시·구글뉴스 RSS 어댑터 | §3③ · §4 |
| `screener.mjs` | 우량주 단타 후보 필터(최대 5) | §3② |
| `store.mjs` | 비공개 저장 경로·최소 변경 쓰기·공개 산출물 가드 | §9 |
| `revenue-link.mjs` | 수익관리센터에 **실현손익만** 연동, 평가손익 분리 | §9 |
| `index.mjs` | `createStockLab(...)` — 3탭 데이터 파사드 | §3 |

원칙: 값이 없으면 `null`(0 아님), 확인되지 않은 날짜·수수료·시세를 만들지 않음, 네트워크는 주입된 `request` 로만.

## 1. 데이터 모델

```
opening positions (시트에서 1회 이전한 현재 보유 스냅샷)
  + trades[] (이후 기록: 매수·매도, 수정은 superseded, 취소는 canceled)
  → buildLedger() → positions(이동평균), realized(실현손익)
  + quotes{} (워커가 저장한 무료 시세) → pricePositions() → 평가손익
  → buildSummary() (실현·평가 분리, 누적수익률은 계산하지 않음)
```

- 거래 ID: `날짜·구분·코드·수량·가격` 해시 → 같은 입력은 같은 ID → **중복 입력 자동 차단**.
- 수정: 원본을 `superseded` 로 남기고 새 행 추가(이력 보존). 취소: `canceled` 로 상태만 변경.
- 실현손익 = `순매도금액 − 매입금액 − 수수료`. 수익률 = `실현손익 ÷ 매입금액`.
- 전체 투자자산 누적수익률은 투자원금·입출금 정보가 없으므로 `null` + `CAPITAL_FLOW_UNKNOWN`.

## 2. 이전 결과와 §6 오류 대조

`buildMigration({ holdingsValues, realizedValues })` 는 원본 값을 `recorded` 에 보존하고 검증값을 따로 냅니다.

- `FEE_MISSING` — 수수료 칸이 빈 행(손익이 수수료를 반영하지 않았을 수 있음)
- `FEE_IN_PROCEEDS` — 매도금액이 `단가×수량` 과 다름(수수료가 금액에 내장)
- `PNL_MISMATCH` — 기록 손익 ≠ 검증 손익 (`detail.pnlDelta`)
- `RATE_DENOMINATOR_FIXED` — 수익률 분모가 매입금액이 아님 (`recorded.returnRate` vs `verified.returnRate`)
- `DATE_MISSING` — 거래일 셀이 빔 → **날짜를 만들지 않고 null**
- 합계 셀은 `sheetTotals` 로만 참조(원본 보존, 내부 합계는 거래에서 재계산)

실제 시트 대조 결과(2026-12-04, 비공개): 보유 3종·실현 11건 이전 확인, 오류 4건 재현·재계산 완료.
개인 실데이터는 저장소에 두지 않으며 `/workspace/work/stock-lab-migration-check.json` 같은 **비공개 경로**에서만 다룹니다.

## 3. 무료 연동 실측 결과 (2026-12-04)

| 경로 | 서버측 | 브라우저 직접 | 비고 |
| --- | --- | --- | --- |
| 네이버 금융 폴링 API | 200, 다건 조회 | **403 `Invalid CORS request`** | 키 없음, 국내 종목 |
| 야후 파이낸스 차트 API | 200 | **ACAO 헤더 없음** | 대체 경로 |
| DART 공시검색 `detailSearch.ax` (POST) | 200, 목록 파싱 | ACAO 없음 | 키 없음 |
| 구글뉴스 RSS | 302→200, 파싱 | ACAO 없음 | 키 없음 |
| CORS 프록시(allorigins·codetabs) | 500·522 | — | 의존 부적합 |

→ **화면은 외부 API를 직접 부르지 않습니다.** 워커(서버)가 읽어 비공개 저장소에 쓰고, 화면은 저장된 값만 읽습니다.
`BROWSER_DIRECT` 상수에 이 판정과 근거가 값으로 들어 있습니다.

## 4. 저장 위치와 권한

- 경로: `village/stockLab/{meta,holdings,trades,watchlist,quotes,feed,briefings,analysisRequests}`
- 이미 `/village` 읽기 규칙(허용 계정)이 있어 **새 규칙·권한 변경 없이** 화면이 읽습니다. 쓰기는 서버(서비스 계정)만.
- 공개 GitHub Pages·HTML·JS·공개 JSON 에는 개인 값 금지 → `publicStub()` 만 공개 가능, `assertPublicSafe()` 로 검사.
- 변경 저장은 `buildPatch(prev, next)` — 바뀐 최상위 노드만, 삭제는 `null`.

## 5. 인계 (뭉치 · 꼬미)

### 뭉치 (3탭 UI · 자연어 입력창)
```js
import { createStockLab } from '../../integration/investment-center/v32/index.mjs';
const lab = createStockLab({ migration, trades, quotes, feed });
lab.getHoldings();  // ① 내 종목: headline(지표) + rows(종목별) + quoteCoverage
lab.getSwing();     // ② 단타 후보: picked(≤5)·rejected·missing
lab.getFeed();      // ③ 공시·뉴스: rows(certainty=fact, impactSource)
lab.input('테스트전자 27만원에 5주 매수했어.');  // {parsed, events, questions}
```
- 종목별 `issueLine`·`nextCheckLine` 은 **확인된 정보가 없으면 null** 입니다. 임의 문장을 넣지 마세요.
- `questions` 가 비어 있으면 바로 저장, 있으면 화면에서 질문으로만 표시합니다.
- 지연 시세에는 항상 `priceAsOf`·`priceSource`·`priceDelay` 를 함께 표시하세요(실시간 매매 신호 금지).

### 꼬미 (통합 · GitHub)
- 커밋 대상: `integration/investment-center/v32/**`, `tests/investment-center/v32-*.test.mjs` 만.
- 워커 실행 순서: `createFreeQuoteFetcher({request}).fetchMany(codes)` → `buildSnapshot()` → `buildPatch()` → 비공개 저장소 PATCH.
- `main` 병합·정식 배포·Firebase 권한 변경은 별도 승인 사항입니다(이 브랜치에서는 하지 않음).

### 테스트
```bash
node integration/scripts/run-tests.mjs --all     # tests/investment-center/v32-* 포함
```

---

## 6. 2026-12-06 main 통합 메모 (장부/시세 분리 확정)

이 파트를 `main` 에 합치면서 저장 위치를 **채티 검증본의 분리 계약**으로 확정했습니다.

| 데이터 | 경로 | 권한 |
| --- | --- | --- |
| 개인 장부(거래·이전 스냅샷) | `investmentPrivate/{uid}/ledger` | **소유자 uid 만** read/write (`private-ledger-store.mjs`, ETag `If-Match`) |
| 시세·공시·뉴스·후보 입력·수수료율 | `village/stockLab/*` | 허용 계정 read · write 없음(워커만 씀) |

- 이 README 의 4절에 적힌 `village/stockLab/{holdings,trades,watchlist}` 는 **더 이상 쓰지 않습니다**
  (개인 값이 캐시 노드에 섞이지 않도록 장부를 떼어 냈습니다).
- 화면·서비스 진입점: `../stocklab-service.mjs` → `../three-tabs.mjs` → `../ui/mount.mjs`.
- 두 버전 판정(당일 단타 / 1주 스윙)은 `../modes.mjs` 가 담당하고, 이 폴더의 `screener.mjs` 는
  스윙 판정의 기본 규칙(`DEFAULT_CRITERIA`·`STAGE`)으로 계속 쓰입니다.
