# 포로리 적용 패키지 (PACKAGE)

`node integration/scripts/build-package.mjs` 로 만드는 ZIP 입니다. 두 가지 프로필이 있습니다.

| 프로필 | 파일 | 내용 | 검증 |
| --- | --- | --- | --- |
| **public** (포로리 우선 전달) | `pickle-integration-public-v1.0.0.zip` | 계약·ID 확정표·적합성·GAP4 가드·실행 계약·문서·공개 UI 연결에 필요한 모듈/화면 | 통합 4파일 `exit 0` |
| **full** (검증용) | `pickle-integration-package-v1.0.0.zip` | public + `integration/auth/**`(서버 검증·Apps Script·규칙 제안) + 인증 테스트 + 전체 회귀 | 41파일 `exit 0` |

둘 다 **자체 완결**입니다 — 압축을 풀면 그 자체로 테스트가 돌아갑니다(QA-01). 인증 폴더는 public 에 들어가지 않으므로 공개 구조·합성 데모 통합을 먼저 진행할 수 있습니다.

## 구성 (full 118항목 / public 110항목 = payload + MANIFEST.json + APPLY.md)

| 묶음 | 내용 |
| --- | --- |
| 계약 | `contracts/shared-contract.mjs` · `shared-schema.json` · `README.md` |
| 통합 | `integration/conformance.mjs` · `README.md` · `PACKAGE.md` |
| ID 확정표 | `integration/contract/mapping.mjs` · `scene-scan.mjs` |
| 연결·GAP4 | `integration/link/office-push-guard.mjs` (반환 스키마 제한 포함) |
| 인증 | `integration/auth/id-token.mjs` · `private-gate.mjs` · `rules.proposal.json` · `appsscript/Code.gs` · `appsscript.json` |
| 실행 | `integration/execution/task-flow.mjs` |
| 패치 | `integration/patches/0001-office-mapping-flag.patch` |
| 스크립트 | `sync-schema` · `verify-patch` · `check-gs` · `run-tests` · `build-package` |
| 문서 | `integration/docs/*.md` 7종 + `docs/office-integration.md` + `docs/data-integration/*` |
| 테스트 | `tests/integration` 7 · `tests/data` 16 · `tests/contracts` 1 · `tests/office` 17 · 픽스처 |
| 모듈·화면 | `modules/data/**`(동결 12608d3) · `modules/office/**`(8dc3ce1) · `village.html` · `index.html` · `.gitignore` |

## 무결성과 재현

- `MANIFEST.json`: 패키지 버전, 기준 커밋(Office `8dc3ce1` · Data `12608d3` · 브랜치 `bfab72b`), 파일별 **bytes·sha256**.
- `APPLY.md`: 6줄 적용 요약.
- 독립 재현: 압축 해제 → `node integration/scripts/run-tests.mjs --all` → **41파일 exit 0**(Node v20.18.1).
- 빌드 시 **프라이버시 게이트**: 이메일 원문·시트 ID·서비스 계정 키·전화번호 0건이 아니면 빌드가 실패합니다.

## 포함하지 않는 것

- 비공개 데이터(`private-data/`, `mandalart_*private*.json`) · 시크릿 · 이미지 자산 · 빌드 산출물(ZIP 자신)
- 화면의 새 기능(포로리 작업) — 이 패키지는 계약·인터페이스·검증만 나릅니다.

## 다시 만들기

```bash
node integration/scripts/build-package.mjs                     # 전체(full)
node integration/scripts/build-package.mjs --profile public    # 공개·합성(인증 제외)
node integration/scripts/build-package.mjs --out /path/x.zip   # 위치 지정
```
