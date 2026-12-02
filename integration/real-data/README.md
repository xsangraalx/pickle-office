# 실제 데이터 연결 계층 (FINAL-G02)

10개 연결 대상을 **읽기 전용**으로 수집해 꼬미의 DATA 모듈과 곰뎅의 Office 어댑터로 넘기는 계층입니다.
새 계산식·새 지표·새 저장소를 만들지 않고, 이미 동결된 계약·모듈을 그대로 통과시킵니다.

```
구글시트·캘린더·드라이브·노션·GitHub        (읽기 전용)
        │  integration/real-data/providers/read-only-provider.mjs
        ▼
대상별 읽기 어댑터 (integration/real-data/adapters/)
        │  modules/data/{blog,crm,revenue,...}.mjs  ← 꼬미 모듈 그대로
        ▼
createVillageDataBridge (modules/data/village-bridge.mjs)  ← 계약 입력만 통과
        ├─ 비공개 스냅샷 (private)
        └─ pushToOffice (modules/data/office-link.mjs → modules/office/data-bridge.mjs)
        ▼
private-data/real-data/<시각>/{connection-report,bridge-snapshot,office-push}.json   (.gitignore)
```

## 구성

| 파일 | 역할 |
| --- | --- |
| `catalog.mjs` | 대상 10개 정의(계약 소스 ID·건물 ID·읽기 함수)·상태 4개·사유 코드 |
| `config.mjs` | 소스 설정 해석(환경변수 `RD_SHEET_*` 또는 `private-data/real-sources.json`) |
| `providers/read-only-provider.mjs` | 명령 허용 목록·호출 간격·재시도·오류 고정 코드 |
| `adapters/readers.mjs` | 대상별 읽기 → 모듈 입력 |
| `adapters/structure.mjs` | 만다라트 9×9·로드맵·KPI 표 **구조만** 판독(값 생성 없음) |
| `collect.mjs` | 수집 → 브리지 → Office 푸시 → 산출물 |
| `sources.example.json` | 설정 예시(자리표시자만) |
| `scripts/real-data/collect.mjs` | 실행 CLI |

## 실행

```bash
# 설정 파일(저장소 밖, .gitignore)
#   private-data/real-sources.json : {"sheets": {...}, "calendar": {...}, "learning": {...}, "resources": [...]}
node scripts/real-data/collect.mjs                      # 실제 읽기
node scripts/real-data/collect.mjs --print               # 상태 요약(값 없음)
node scripts/real-data/collect.mjs --interval 3000       # 호출 간격(기본 1500ms)
node scripts/real-data/collect.mjs --no-office           # 브리지까지만
```

- 기본 출력 `private-data/real-data/<시각>/`. `private-data/` 는 `.gitignore` 대상이며
  `writeArtifacts()` 가 `private-data/` 밖(저장소 안) 경로를 거부합니다.
- `--print` 요약에는 상태·사유 코드·시각만 나갑니다. 금액·제목·키워드·ID 는 나가지 않습니다.

## 재사용한 꼬미 모듈 (수정 없음)

| 대상 | 모듈 | 쓰는 함수 |
| --- | --- | --- |
| 블로그 자동화 | `modules/data/blog.mjs` (DATA-03) | `normalizeBlogAccount` |
| CRM 대시보드 | `modules/data/crm.mjs` (DATA-04) | `normalizeLinks`·`normalizeSales`·`aggregateSales` |
| 전체 수익현황 | `modules/data/revenue.mjs` (DATA-05) | `buildRevenueReport` |
| 2027 만다라트 | `modules/data/mandalart.mjs` (DATA-06) | 계약 검사 기준만 참조(값 없음) |
| 로드맵·KPI | `modules/data/kpi.mjs` (DATA-07) | 계약 기준만 참조 |
| AI Learning Hub | `modules/data/learning.mjs` (DATA-08) | 계약 기준만 참조 |
| 주식 보유현황 | `integration/investment-center/schema.mjs` | `parseSheet` |
| 건물별 성과 | `modules/data/village-bridge.mjs`·`office-link.mjs` | `snapshot`·`pushToOffice` |

Data 모듈·Office 모듈·계약 파일은 **한 줄도 고치지 않았습니다.**

## 경계 보정 (BOUNDARY) — 모듈을 고치지 않고 원본 모양 차이를 흡수

| 코드 | 내용 | 이유 |
| --- | --- | --- |
| B1 | 헤더 셀의 줄바꿈·중복 공백을 하나로 접음 | 실제 `CRM링크` 헤더가 `수동확정\n키워드` 형태라 모듈의 `수동확정 키워드`와 불일치 |
| B2 | 분리된 시트에 섞인 다른 블로그 행 제외 | 리빙 시트 `콘텐츠관리`에 `생활건강` 행이 함께 있음 |
| B3 | 판매 실적은 `실적 유형`(L열)까지 읽음 | K열까지만 읽으면 직접/간접 구분 불가 |
| B4 | (제거) 공유 링크 표 가정 | 실제로는 계정별 시트에 각각 `CRM링크`가 있음 |
| B5 | `콘텐츠관리`를 A:L·N:AD 두 구간으로 나눠 읽음 | 본문(M열) 때문에 응답이 캡처 한도를 넘음 |
| B6 | CRM 대시보드는 파생 뷰로 보고 '최신 시각'만 사용 | 대시보드에 `CRM링크` 탭이 없고 IMPORTRANGE 뷰임 |

## 상태 어휘

계약의 연결 상태 4개만 씁니다: `connected` · `partial` · `error` · `not_connected`.
브리지는 `partial` 을 받지 않으므로(`connected|manual|not_connected|error`) 경계에서만 `manual` 로 옮기고,
**계약 입력이 실제로 만들어지지 않은 소스는 `not_connected`** 로 남깁니다(읽혔다≠넣었다).

행 단위 데이터 문제(예: 취소 행의 `취소일시` 가 `-`)는 `dataIssues` 로 분리해 **연결 상태를 바꾸지 않습니다.**

## 읽기 전용 보장

- 허용 명령 접두사만 실행: `gog --readonly sheets get|metadata`, `gog --readonly calendar events`,
  `gog --readonly drive get`, `gog --readonly drive search`, `notion search|pages inspect`, `gh repo view`.
  쓰기 명령은 목록에 없어 **실행 전에 거부**됩니다(`COMMAND_NOT_ALLOWED`).
- 큰 결과는 CLI 가 `data.saved_to` 파일로 넘기며, 그 파일을 읽기만 합니다.
- 원본 시트·노션·캘린더·드라이브 수정 0건. 공유 설정 변경 0건. Apps Script 배포 0건. RTDB 쓰기 0건.

## 테스트

```bash
node tests/real-data/catalog.test.mjs
node tests/real-data/provider.test.mjs
node tests/real-data/readers.test.mjs
node tests/real-data/collect.test.mjs
node tests/real-data/privacy.test.mjs
node integration/scripts/run-tests.mjs        # 전체(이 5개 포함)
```

픽스처는 모두 합성(`SYNTH`)이고, `privacy.test.mjs` 가 추가 파일에 시트 ID·문서 URL·이메일·금액이
들어가지 않았는지, `private-data/` 가 무시되는지 검사합니다.
