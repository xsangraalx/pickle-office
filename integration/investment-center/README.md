# INVESTMENT-CENTER (v1.0.0) — 주식연구소

버핏(CIO, **예약 직원**)이 조회·자문하는 증권사 스타일 주식연구소입니다.
원본은 **기존 Google Sheets `주식수익률` 탭**이고, 새 데이터베이스를 만들지 않습니다.
**매매·자동주문 기능은 없습니다.**

## 화면(7-1 ~ 7-6)

| 파일 | 요구사항 |
| --- | --- |
| `schema.mjs` | `주식수익률` 탭 파서(실보유·관심종목·시뮬레이션·실현 거래 블록, 열 이름 기반) |
| `quotes.mjs` | 무료 시세 어댑터(실시간/지연/종가 · 기준시각 · 출처 · 실패 시 마지막 정상값) |
| `holdings.mjs` · `performance.mjs` | 7-1 투자 현황 · 7-2 보유 종목 · 7-3 수익률·목표 |
| `market.mjs` · `reports.mjs` · `extra.mjs` | 7-4 시장분석 · 7-5 버핏 보고 · 7-6 추가 투자관리 |
| `interior/interior-model.mjs` | 내부 4구역 · 9오브젝트(데이터 매핑·클릭 이벤트·3D 배치표) |
| `interior/interior-render.mjs` · `.css` | CSS 3D 내부 장면(딥네이비·차콜·화이트·우드·타일·간접조명) |
| `panel-view.mjs` | 공통 패널 안의 투자 화면 |
| `index.mjs` | `createInvestmentCenter(...)` |

## 회계 규칙

- **입출금 ≠ 투자수익**: 입금·출금은 순투입(분모)에만. 수익에 더하지 않습니다.
- **실현 ≠ 미실현**: `annualReturn = 실현손익 + 배당`(미실현 제외). 미실현은 별도 칸으로만.
- **중복 집계 금지**: 실현+미실현 합계를 "총수익"으로 표시하지 않습니다(`reconciliation` 은 검산용).
- 값이 없으면 `null` 이며 0 으로 채우지 않습니다.

## 데이터 원칙(10번)

- 무료 시세 범위만. 값마다 `delay`(실시간/지연/종가) · `asOf` · `source` 표시.
- 갱신 실패 시 마지막 정상값 + 오류 상태(값을 지우지 않음). 임의 시세 생성 없음.
- 데모(`dataMode:'demo'`)는 `synthetic:true`, 실데이터(`live`)는 **승인 계정만** 개인 값.
- 개인 보유종목 모니터는 승인 전 `APPROVAL_REQUIRED` 로 잠깁니다(화면 숨김은 인증이 아님).

## 인테리어

| 구역 | 오브젝트 |
| --- | --- |
| ① 대형 증시 전광판 | `board-kospi` `board-kosdaq` `board-nasdaq` `board-usdkrw` (+상단 티커·장 상태) |
| ② 버핏 트레이딩 데스크 | `monitor-holdings`(승인 전용) `desk-buffett` `character-buffett` |
| ③ 투자전략 회의 공간 | `table-strategy` |
| ④ 투자 리서치 자료실 | `shelf-research` |

외부는 기존 숲속 리조트 그대로. 내부만 바뀝니다.

## 미리보기

```bash
node integration/functional-upgrade/scripts/build-preview.mjs
open integration/preview/investment-center-preview.html   # 파일로 바로 열림(외부 요청 없음)
```
