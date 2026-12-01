# 주식연구소 (INVESTMENT-CENTER v1.0.0)

## 1. 원본

**기존 Google Sheets `주식수익률` 탭**이 유일한 원본입니다(새 DB 금지).
탭은 행·열 번호가 고정되어 있지 않고 블록이 여러 개라, 파서는 **헤더 이름**으로 블록을 찾습니다.

확인된 블록(2026-12, 헤더만 확인)

1. 실보유 — `종목명 · 티거 · 매입가 · 수량 · 현재가(자동) · 매입금액 · 평가금액 · 평가손익 · 수익률` + 합계 줄
2. 관심종목 — 같은 줄 오른쪽에 나란히(빈 칸으로 구분)
3. `시뮬레이션` 제목 뒤 별도 블록 — 실제 보유와 **합산하지 않음**
4. `실현수익` 합계 줄 + 실현 거래 블록(`매도 가격 · 수수료`)

값이 비면 `null`(0 아님). 알 수 없는 열은 버리고, 빠진 값은 `issues` 에 이유를 남깁니다.

## 2. 화면

| 요구 | 화면 | 규칙 |
| --- | --- | --- |
| 7-1 | 투자 현황 | 총 평가액·투자원금·평가손익·누적 수익률·당일 평가손익(시세 필요)·월별 추이·연간 목표·달성률 |
| 7-2 | 보유 종목 | 시트에 있는 종목만. 현재가·평균매입·수량·금액·손익·수익률·비중·배당·차트/공시/보고서(연결 시) |
| 7-3 | 수익률·목표 | 실현/미실현 분리, 입출금 분리, 배당 별도, 연간 수익은 실현 기준 |
| 7-4 | 시장분석 | 코스피·코스닥·나스닥·원달러(지연·기준시각·출처) · 경제 일정 · 뉴스 · DART/KIND/IR 공시 · 위험 요인 |
| 7-5 | 버핏 보고 | 장전·장후·종목별·공시·위험·주간·월간·관심종목 열람(내용 생성 없음) |
| 7-6 | 추가 투자관리 | 관심종목·투자 일지·배당 캘린더·연도별 목표 자산·분석 요청·중요 공시 알림 |

## 3. 계산 규칙

```
investmentReturn = 실현손익 + 배당
annualReturn     = investmentReturn            (미실현 제외)
cumulativeRate   = investmentReturn / 순투입금
순투입금          = 입금 − 출금
unrealized       = 평가금액 − 매입금액          (별도 표시, 합산 금지)
```

- `reconciliation.realizedPlusUnrealized` 는 검산용이며 "총수익"이 아닙니다.
- 순투입금이 0 이하거나 없으면 수익률은 `null`.

## 4. 시세

`createQuoteProvider({ mode: 'live'|'demo'|'off', approved, fetchQuote })`

- `live` 는 승인 계정에서만. `demo` 는 `synthetic:true` 고정값.
- 실패 시 캐시된 마지막 정상값을 `stale` 로 돌려주고 `error` 코드를 붙입니다.
- 가격 0·출처 없음·기준시각 없음은 거부합니다.

## 5. 인테리어 · 오브젝트

- 4구역: 대형 증시 전광판 / 버핏 트레이딩 데스크 / 투자전략 회의 공간 / 투자 리서치 자료실
- 9오브젝트: `board-kospi` `board-kosdaq` `board-nasdaq` `board-usdkrw` `monitor-holdings`
  `desk-buffett` `character-buffett` `table-strategy` `shelf-research`
- 클릭 payload: `{ type:'investment.object.click', ok, objectId, view:{open:'investment'|'staff', section|staffId} }`
- `monitor-holdings` 는 승인 계정만(`APPROVAL_REQUIRED`).
- `scenePlacement()` 로 3D 씬에 같은 ID·앵커를 넘깁니다.

## 6. 미연결(승인 필요)

- 실제 `주식수익률` 읽기(Apps Script/시트 권한) · 실시간/무료 시세 제공자 선택 · DART/KIND 수집 ·
  만다라트 투자 KPI 연결 · 젠스파크 실연결 — 모두 **개발 완료 후 승인** 목록입니다.
