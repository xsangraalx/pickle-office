# Office 통합 어댑터 참조 사본 — OFFICE-RC-FINAL (읽기 전용)

`tests/data/office-gap.test.mjs` 가 **곰뎅 담당 OFFICE-RC-FINAL 어댑터와 실제로 호환되는지**
확인하기 위해, 해당 브랜치의 파일 두 개를 **한 글자도 고치지 않고** 복사해 둔 참조본입니다.
테스트 픽스처이며 운영 코드가 아닙니다.

| 항목 | 값 |
| --- | --- |
| 출처 저장소 | `xsangraalx/pickle-office` |
| 출처 브랜치 | `feature/village-office-system` |
| 출처 커밋 | `8dc3ce1e652ed873ee220c0a3724c6185da9df16` (`fix(office): GAP2 unit 기준 음수 허용·GAP1 장애 중 최신성 분리 (OFFICE-RC-FINAL)`) |
| 복사한 파일 | `contracts/shared-contract.mjs`, `modules/office/data-bridge.mjs` |

| 파일 | git blob | sha256 |
| --- | --- | --- |
| `contracts/shared-contract.mjs` | `a9e6008dc921d1e57b1d6b21e584b5aca98be0ed` | `0e23d01b36ff151b62c684e93ba8e41e3674e830fc5e99ec2e1783e765048f12` |
| `modules/office/data-bridge.mjs` | `a3b4c9e685d2171312b081c5e4cd7e1904792abf` | `bebfa09af842138846754c447184e3fc8095b2b734056f2e64cd81024492522d` |

## 규칙

- **고치지 않습니다.** Office 코드의 수정은 곰뎅 담당입니다. 여기서 바뀐 것이 필요하면
  원본 브랜치에서 먼저 바뀌어야 합니다.
- 원본 브랜치가 바뀌면 이 사본도 같은 커밋에서 다시 복사하고 위 표를 갱신합니다.
  `tests/data/office-gap.test.mjs` 의 `RC-00` 이 sha256 을 검사하므로, 사본을 임의로
  손대면 테스트가 실패합니다.
- import 경로 호환을 위해 원본 저장소의 디렉터리 구조(`contracts/`, `modules/office/`)를
  그대로 유지합니다. `modules/office/data-bridge.mjs` 의 `../../contracts/shared-contract.mjs`
  상대 import 가 이 사본 안에서 해석됩니다.
- 이전 세대 사본(`3db726a`)은 `tests/fixtures/office-ref/` 에 그대로 남겨 두었습니다.
  `tests/data/office-integration.test.mjs` 가 그 사본으로 **기존 호환 경로**를 계속 검증합니다.
- 여기에는 네트워크·개인정보·비공개 데이터가 없습니다. 두 파일 모두 공개 저장소의 공개 코드입니다.

## 이 사본에서 확인하는 것

- `connection.status: "error"` 를 거부하지 않고 그대로 받는지(GAP1), 장애 중 마지막 정상 지표의
  `sourceObservedAt` 을 보존하면서 전체 최신성을 `unknown`/`stale` 로 낮추는지.
- 금액 단위(`krw`·`원`·`usd`)의 음수는 받고, 건수·시간·달성률·미등록 단위의 음수는
  `INVALID_METRIC_VALUE` 로 거부하는지(GAP2).
- `period` 는 여전히 문자열이어야 하므로, 미확인 기간은 연결 계층이 `"unknown"` 표식으로만
  전달하는지(GAP3).
