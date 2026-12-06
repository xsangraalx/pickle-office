# 주식연구소 3탭 · 매매 입력 (INVESTMENT-CENTER v3.2)

2026-12-06 통합 문서. 마을 화면의 주식연구소가 **7개 화면**에서 **3탭 + 매매 기록**으로 바뀌고,
기존 7개 화면은 그대로 남아 상세로 들어갑니다.

## 1. 화면

| 탭 | 내용 |
| --- | --- |
| **내 종목** | 상단 3지표(`총 평가액` · `오늘 손익` · `실현손익`) + `오늘 볼 것` 배너 + 종목별 3줄 카드(① 오늘 움직인 이유 ② 내 평단 위치 ③ 다음 체크 일정, 누르면 상세) + `+ 거래 기록` |
| **단타 후보** | 상단 `[당일 단타 \| 1주 스윙]` 토글 · 기준선(`+2~4% / -1.5~2%`, `+5~10% / -3~5%`) · 관리종목·유상증자·적자 공시 자동 제외 · **주문 기능 없음** 상시 표시 |
| **공시·뉴스** | 보유·관심 종목 DART 공시와 기사 타임라인. 뱃지 `공시` · `수급` · `업황` · `뉴스`, 광고·중복 제거 |

여는 방법

- 마을에서 **주식연구소** 건물 선택 → 정보 패널의 **`주식연구소 3탭`** 버튼
- 주소에 `?stocklab=1` (바로 열기) · `?stocklab=demo` (합성 데모, RTDB 읽기 0)
- 합성 데모만 보기: [`preview/stocklab.html`](../preview/stocklab.html)

기존 7개 화면(투자 현황·보유 종목·수익률/목표·시장 분석·버핏 보고·추가 관리·인테리어)은
`integration/investment-center/index.mjs`(`createInvestmentCenter`)와 `panel-view.mjs`에 그대로 있고,
마을 번들에서 `주식연구소 내부` → 구역 오브젝트로 열립니다. 3탭은 그 위에 얹는 **첫 화면**입니다.

## 2. 매매 입력

**한 줄 입력** — `"삼성전자 400주 7만원 매수"` 처럼 이미 체결된 거래를 적습니다.

- 파서: `v32/parser.mjs` (AI 없이 정규식·사전으로 해석, 매수/매도/수정/취소/관심종목/질문)
- 종목명은 **확인된 곳(장부·관심·시세 캐시)에 있는 이름만** 코드로 바꿉니다. 모르면 6자리 코드를 묻습니다(코드를 만들지 않음).
- 같은 거래(날짜·구분·코드·수량·단가)는 ID가 같아 **중복 입력이 자동 차단**됩니다.

**직접 입력** — 날짜·코드·이름·구분·수량·단가·수수료. 수수료를 비우면 **0으로 만들지 않고 비워 둡니다.**

**검증 수수료 폼** — `trade-form.mjs`(채티 검증본)는 **수수료율 검증표(`village/stockLab/rates`)가 있을 때만** 열립니다.
검증표가 없으면 미리보기·저장이 닫히고 화면이 그 이유를 보여 줍니다(수수료·세금을 추정하지 않는 규칙).

기록하면 평단·실현손익이 **거래 전체를 다시 계산**해 즉시 갱신됩니다(`v32/trades.mjs` `buildLedger`).

## 3. 저장 위치 — 장부와 시세의 분리 계약

| 노드 | 내용 | 권한 |
| --- | --- | --- |
| `investmentPrivate/{uid}/ledger` | `{schemaVersion, trades:[...]}` — 개인 장부 | **소유자 uid 만 read/write** |
| `investmentPrivate/{uid}/ledger/opening` | 이전 스냅샷(선택) `[{ticker,name,quantity,cost}]` | 같은 소유자 |
| `village/stockLab/quotes` | 무료 시세 캐시(워커가 씀) | 허용 계정 read · write 없음 |
| `village/stockLab/feed` | 공시·뉴스 캐시 | 허용 계정 read · write 없음 |
| `village/stockLab/swing` | 단타 후보 판정 입력(다른 수집기가 넘긴 값) | 허용 계정 read · write 없음 |
| `village/stockLab/rates` | 수수료율 검증표(선택) | 허용 계정 read · write 없음 |
| `village/stockLab/meta` | 마지막 시세 갱신 시각·성공/실패 수 | 허용 계정 read · write 없음 |

- 화면은 **외부 API를 직접 부르지 않습니다**(네이버·야후·DART·구글뉴스 모두 브라우저 CORS 불가 — `v32/feeds.mjs` `BROWSER_DIRECT` 참고).
  워커가 읽어 캐시에 쓰고, 화면은 저장된 값만 읽습니다.
- 쓰기는 `private-ledger-store.mjs`의 **ETag + If-Match**(낙관적 동시성)로만 합니다. 다른 기기가 먼저 저장했으면(412) 덮어쓰지 않고 화면이 알립니다.
- **전체 교체(PUT)에서 초기 보유를 지우지 않습니다**: `ledger` 노드는 저장 시 통째로 바뀌므로, `load()` 가 읽은 `trades` 외 형제 값(`opening` 포함)을 그대로 되돌려 함께 씁니다. 한 번도 읽지 않은 상태의 저장은 거부합니다(fail-closed). `opening` 은 거래로 옮기지 않고 계산에만 더합니다(`buildLedger(..., {opening})`).
- `opening` 만 있고 거래가 0건인 상태는 빈 장부가 아니라 **정상 보유 화면(OK)** 입니다. 화면에는 기준 안내 한 줄(`OPENING_BASELINE`)만 남습니다.
- 읽기는 화면을 열 때 한 번, 60초 캐시 안에서만 다시 읽습니다(무료 한도 보호). 폴링하지 않습니다.

### RTDB 규칙 (대표님이 Firebase 콘솔에 추가)

전체 사본은 [`docs/rtdb-rules.json`](./rtdb-rules.json). 기존 `rules` 안에 아래 두 노드를 더하면 됩니다.

```json
"investmentPrivate": {
  "$uid": {
    ".read": "auth != null && auth.uid === $uid",
    ".write": "auth != null && auth.uid === $uid"
  }
},
"village": {
  ".read": "auth != null && auth.token.email_verified === true && (auth.token.email === '<ALLOWED_EMAIL_1>' || auth.token.email === '<ALLOWED_EMAIL_2>' || auth.token.email === '<ALLOWED_EMAIL_3>')",
  ".write": false,
  "stockLab": {
    ".read": "auth != null && auth.token.email_verified === true && (auth.token.email === '<ALLOWED_EMAIL_1>' || auth.token.email === '<ALLOWED_EMAIL_2>' || auth.token.email === '<ALLOWED_EMAIL_3>')",
    ".write": false
  }
}
```

> `village` 노드는 이 저장소 사본에 없던 것입니다. 콘솔의 현재 규칙에 `/village` 읽기 규칙이 이미 있으면
> 그대로 두고 `stockLab` 자식만 확인하세요. `<ALLOWED_EMAIL_1..3>` 은 기존과 같은 자리입니다.

## 4. 시세 워커

```bash
node scripts/stocklab-live-quotes.mjs --uid <owner-uid>                    # 계획만(쓰기 없음)
STOCKLAB_TOKEN=<ID 토큰> node scripts/stocklab-live-quotes.mjs --uid <owner-uid> --apply
STOCKLAB_TOKEN=... node scripts/stocklab-live-quotes.mjs --uid <owner-uid> --apply --swing-file work/swing.json
```

- 장부에서 **종목코드만** 읽어 무료 시세(네이버 → 야후)로 `village/stockLab/quotes` 를 PATCH 합니다.
- 실패한 종목은 이전 값을 지우지 않고 `meta.lastErrors` 에만 남깁니다.
- 스크리너 입력(`swing`)은 **계산해서 만들지 않습니다** — 거래대금 20일 평균·이동평균·DART 재료는
  별도 수집기가 넘긴 파일(`--swing-file`)만 올립니다(값을 추정하지 않는 원칙).
- 예약 실행(스케줄)은 아직 등록하지 않았습니다.

## 5. 파일

```
integration/investment-center/
  index.mjs panel-view.mjs …            기존 7화면(마을 번들 소스 복원)
  v32/                                  포로리 파트 — 이전·파서·무료 연동·저장 가드
    index.mjs feeds.mjs parser.mjs screener.mjs trades.mjs migration.mjs store.mjs revenue-link.mjs
  trade-ledger.mjs trade-form.mjs private-ledger-store.mjs ledger-service.mjs   채티 파트(검증본)
  stocklab-service.mjs                  두 파트를 잇는 장부 서비스(저장·정산·재계산)
  modes.mjs                             당일 단타 / 1주 스윙 판정 + 안전장치
  three-tabs.mjs                        3탭 화면 모델(순수 함수, 테스트 대상)
  ui/mount.mjs ui/three-tabs.css ui/demo.mjs
js/village-stocklab.js                  마을 화면 부트(건물 패널 버튼 · ?stocklab 플래그)
preview/stocklab.html                   합성 데모 미리보기
scripts/stocklab-live-quotes.mjs        무료 시세 워커
```

## 6. 테스트

```bash
node integration/scripts/run-tests.mjs --all
```

- `tests/investment-center/v32-*` (포로리 파트 92그룹) · `modes` (13) · `three-tabs` (12)
- `tests/integration/trade-ledger` (6) · `stocklab-service` (18) · 기존 7화면 테스트(54그룹)
- 프라이버시: `tests/integration/stocklab-privacy.test.mjs` — 새 파일에 이메일·API 키·절대경로·실데이터 형태가 없는지 검사

## 7. 확인되지 않은 것

- **실제 RTDB 쓰기**는 규칙이 콘솔에 반영되기 전이라 라이브에서 검증하지 못했습니다(401). 규칙 반영 후 `investmentPrivate` 읽기/쓰기 1회 확인이 필요합니다.
- **수수료율 검증표**가 아직 없어 검증 폼과 수수료·세금 계산은 잠겨 있습니다(수수료는 비워 둠).
- **단타 후보**는 판정 입력(거래대금·이동평균·DART 재료)을 모으는 수집기가 없어 `NOT_COLLECTED` 로 표시됩니다.
- **오늘 손익**은 전일 종가 대비 변동으로 계산하며, 한 종목이라도 시세가 없으면 값을 만들지 않고 `—` 로 둡니다.
