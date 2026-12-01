# 데이터 연동 모듈 (DATA-01~10)

포니크 운영과 Life Planner 2027 만다라트를 화면과 분리해 다루는 **독립 데이터 모듈**입니다.
모든 모듈은 순수 함수 또는 명시적 팩토리이며, 네트워크·자격증명·원본 쓰기가 없습니다.

| 단계 | 모듈 | 역할 | 문서 |
| --- | --- | --- | --- |
| DATA-01 | `registry.mjs` | 데이터 출처 레지스트리 | — |
| DATA-02 | `connector.mjs` | 읽기 전용 커넥터 | — |
| DATA-03 | `blog.mjs` | 블로그 운영 데이터 | — |
| DATA-04 | `crm.mjs` · `crm-products.mjs` · `crm-channels.mjs` | CRM 통합 | — |
| DATA-05 | `revenue.mjs` | 수익 관리 | — |
| DATA-06 | `mandalart.mjs` | 만다라트 v3.0 데이터 계층 | [mandalart-v3.md](mandalart-v3.md) |
| DATA-07 | `kpi.mjs` | KPI 관리 | [kpi-v3.md](kpi-v3.md) |
| DATA-08 | `learning.mjs` | 러닝센터 데이터 | [learning.md](learning.md) |
| DATA-09 | `validation.mjs` | 통합 데이터 검증 | [validation.md](validation.md) |
| DATA-10 | `village-bridge.mjs` | Village·Office 데이터 브리지 | [village-bridge.md](village-bridge.md) |
| DATA-TO-OFFICE | `office-link.mjs` | Data → Office 연결 계층(스냅샷 변환) | [office-link.md](office-link.md) |
| MASTER-INTEGRATION | `integration/` | 공통 계약 FINAL · ID 확정표 · GAP4 가드 · 인증 · 실행 계약 | [`integration/README.md`](../../integration/README.md) |

## 실행

Node 20 이상. 외부 패키지 의존성은 없습니다.

```bash
for f in tests/data/*.test.mjs; do node "$f" || exit 1; done
```

`tests/data/office-integration.test.mjs` 는 곰뎅 담당 OFFICE-INTEGRATION 어댑터의 무수정 참조 사본
(`tests/fixtures/office-ref/`, 출처 `3db726a`)으로 Data → Office → Village `data` 뷰까지 확인합니다.
`tests/data/office-gap.test.mjs` 는 `TASK: DATA-RC-FINAL` 기준(장애 보존·단위 기준 음수·원본 집계 기간·
건물 ID 매핑·고정 코드)을 현 어댑터 사본(`tests/fixtures/office-ref-rc/`, 출처 `8dc3ce1`)과
구 사본 두 세대로 고정합니다.
사본의 출처·sha256 은 [office-link.md](office-link.md) 7절과 각 사본의 `README.md` 에 있습니다.

모든 테스트는 합성 데이터만 사용합니다. 합격 기준은 각 파일의 마지막 줄
`ALL n TEST GROUPS PASSED`와 종료 코드 0입니다.

## 비공개 데이터

승인된 만다라트 JSON과 실제 운영 데이터는 이 저장소에 없습니다.
비공개 파일을 다룰 때는 저장소 밖 경로를 지정합니다.

```bash
MANDALART_PRIVATE_JSON=/path/to/private.json node scripts/mandalart/validate-private.mjs /path/to/private.json
```

`scripts/mandalart/validate-private.mjs`는 개수·상태만 출력하고 제목·금액은 출력하지 않습니다.

## 공개 경계

- 공개 뷰(`createPublicView`, `buildKpiPublicView`, `buildLearningPublicView`,
  `buildVillageDataBridge().snapshot({ audience: 'public' })`)는 개인 실적을 기본으로 숨깁니다.
- 공개 화면에는 합성 데이터 또는 미연동(`NOT_CONNECTED`) 상태만 둡니다.
- 테스트는 `tests/data/mandalart-privacy.test.mjs`가 저장소에 데이터셋이 들어오지 않았는지 검사합니다.
