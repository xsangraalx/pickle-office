# 포로리 적용 패키지 (PACKAGE)

`node integration/scripts/build-package.mjs` 로 만드는 ZIP 입니다. 기본 출력은 `downloads/pickle-integration-package-v1.0.0.zip`(저장소 밖).

## 구성 (29개 항목 = 파일 27 + MANIFEST.json + APPLY.md)

| 묶음 | 파일 |
| --- | --- |
| 계약 | `contracts/shared-contract.mjs`, `contracts/shared-schema.json`, `contracts/README.md` |
| 통합 | `integration/conformance.mjs`, `integration/README.md`, `integration/PACKAGE.md` |
| ID 확정표 | `integration/contract/mapping.mjs`, `integration/contract/scene-scan.mjs` |
| 연결·GAP4 | `integration/link/office-push-guard.mjs` |
| 인증 | `integration/auth/id-token.mjs`, `private-gate.mjs`, `rules.proposal.json`, `appsscript/Code.gs`, `appsscript/appsscript.json` |
| 실행 | `integration/execution/task-flow.mjs` |
| 패치 | `integration/patches/0001-office-mapping-flag.patch` |
| 스크립트 | `sync-schema.mjs`, `verify-patch.mjs`, `check-gs.mjs`, `run-tests.mjs`, `build-package.mjs` |
| 문서 | `integration/docs/*.md` 6종 |
| 테스트 | `tests/integration/*.test.mjs` 6종 |

## 무결성

- `MANIFEST.json`: 패키지 버전, 기준 커밋(Office `8dc3ce1` · Data `12608d3`), 파일별 **bytes·sha256**.
- `APPLY.md`: 5줄 적용 요약.
- 확인: `sha256sum -c` 대신 `node -e "…"` 없이, MANIFEST 의 sha256 과 실제 파일을 비교하면 됩니다. 빌드 로그에도 ZIP 전체 sha256 이 찍힙니다.

## 포함하지 않는 것

- `modules/data/**`(동결) · `modules/office/**`(곰뎅 담당) · `index.html` · `village.html`(포로리 화면)
- 비공개 데이터(`private-data/`, `mandalart_*private*.json`) · 시크릿 · 빌드 산출물(ZIP 자신)
- 이전 ZIP·임시 폴더

## 왜 Office·화면 파일을 넣지 않나

패키지는 **계약·인터페이스·검증**을 나르고, 화면·Office 구현은 각 소유자의 브랜치에 있습니다.
포로리는 자기 화면(`village.html`)을 그대로 두고 `view` 필드만 연결하면 됩니다([`docs/INTEGRATION-GUIDE.md`](docs/INTEGRATION-GUIDE.md) 2-4).

## 다시 만들기

```bash
node integration/scripts/build-package.mjs
# 또는 위치 지정
node integration/scripts/build-package.mjs --out /path/pickle-integration-package-v1.0.0.zip
```
