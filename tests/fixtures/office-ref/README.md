# Office 통합 어댑터 참조 사본 (읽기 전용)

`tests/data/office-integration.test.mjs` 가 **곰뎅 담당 OFFICE-INTEGRATION 어댑터와 실제로
호환되는지** 확인하기 위해, 해당 브랜치의 파일 두 개를 **한 글자도 고치지 않고** 복사해 둔
참조본입니다. 테스트 픽스처이며 운영 코드가 아닙니다.

| 항목 | 값 |
| --- | --- |
| 출처 저장소 | `xsangraalx/pickle-office` |
| 출처 브랜치 | `feature/village-office-system` |
| 출처 커밋 | `3db726a3a0fb092546d8de3335529e6949db2300` (`feat(office): office x data integration entry and 3D view interface (OFFICE-INTEGRATION)`) |
| 복사한 파일 | `contracts/shared-contract.mjs`, `modules/office/data-bridge.mjs` |

| 파일 | git blob | sha256 |
| --- | --- | --- |
| `contracts/shared-contract.mjs` | `a9e6008dc921d1e57b1d6b21e584b5aca98be0ed` | `0e23d01b36ff151b62c684e93ba8e41e3674e830fc5e99ec2e1783e765048f12` |
| `modules/office/data-bridge.mjs` | `1f70babf4e1c76415c360020f78489fa5d580de7` | `4078c8103a61ee64e32fc13c35dac722d4f54c58096adf7886f72088134173f5` |

## 규칙

- **고치지 않습니다.** Office 코드의 수정은 곰뎅 담당입니다. 여기서 바뀐 것이 필요하면
  원본 브랜치에서 먼저 바뀌어야 합니다.
- 원본 브랜치가 바뀌면 이 사본도 같은 커밋에서 다시 복사하고 위 표를 갱신합니다.
  `tests/data/office-integration.test.mjs` 의 FIXTURE-01 이 sha256 을 검사하므로,
  사본을 임의로 손대면 테스트가 실패합니다.
- import 경로 호환을 위해 원본 저장소의 디렉터리 구조(`contracts/`, `modules/office/`)를
  그대로 유지합니다. `modules/office/data-bridge.mjs` 의 `../../contracts/shared-contract.mjs`
  상대 import 가 이 사본 안에서 해석됩니다.
- 여기에는 네트워크·개인정보·비공개 데이터가 없습니다. 두 파일 모두 공개 저장소의 공개 코드입니다.

## 범위

이 사본으로 확인하는 구간은 **Data 스냅샷 → Office `dataBridge.applySnapshot` →
3D 화면이 읽는 `data` 뷰(`getViewModel`)** 입니다. Office 전체 스택
(`createIntegratedOffice`, 업무·승인·브리핑 스토어)은 이 사본에 없으며 곰뎅 브랜치의
자체 테스트(`tests/office/office-integration.test.mjs`)가 담당합니다.
