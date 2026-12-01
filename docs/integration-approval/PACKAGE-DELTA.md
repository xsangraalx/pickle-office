# 패키지 변경분 (81bbaf2 → fe0ee28)

> 이 문서와 `AUTH-ACTIVATION-APPROVAL.md` 는 **저장소 전용 인수인계 문서**입니다(패키지에 넣지 않아 승인된 ZIP 해시가 바뀌지 않습니다).

포로리에게는 **최신 공개 패키지**와 이 변경분만 전달하면 됩니다. 전체를 다시 할 필요는 없습니다.

| 항목 | 값 |
| --- | --- |
| 코드 동결 커밋 | `fe0ee28` |
| 공개 패키지 | `pickle-integration-public-v1.0.0.zip` · 110항목 · **sha256 `4212e0210ee7499963aa31480196761e292c5317097db89ab30db3f52bb2b18b`** |
| 전체 패키지 | `pickle-integration-package-v1.0.0.zip` · 119항목 · **sha256 `696cc0411f6eaed25cad238946a5712894eee87cb013a7a07a25c2c79d9e5326`** |
| 이전 승인본 | `81bbaf2` · public `168e439a…`(110항목) · full `f550f3e3…`(118항목) |

## 1. 공개 패키지에 들어가는 변경 (5개 파일)

| 파일 | 변경 | 포로리 조치 |
| --- | --- | --- |
| `contracts/shared-contract.mjs` | 오류 코드 허용 목록에 `UID_NOT_ALLOWED` 1개 추가 | 교체 |
| `contracts/shared-schema.json` | 위와 같은 내용(바이트 동일) | 교체 |
| `integration/README.md` | 문서 갱신 | 교체(선택) |
| `integration/docs/DEPLOYMENT-CHECKS.md` | 과금 방지·인증 실패 10 시나리오 추가 | 교체(선택) |
| `integration/docs/PRIVATE-AUTH-SPEC.md` | UID 이중 확인·규칙 조각 설명 | 교체(선택) |

계약 변경은 **오류 코드 1개 추가뿐**입니다. 기존 필드·함수 동작·이벤트 카탈로그는 그대로이므로 포로리 코드 수정은 필요 없습니다.

## 2. 공개 패키지에 들어가지 않는 변경 (인증 전용, 전체 패키지만)

| 파일 | 변경 |
| --- | --- |
| `integration/auth/appsscript/Code.gs` | `ALLOWED_UIDS` 필수(이메일 해시 + UID 이중 확인) |
| `integration/auth/rules.proposal.json` | 전체 규칙 → `private` 조각만(기존 운영 규칙 보존) |
| `integration/auth/appsscript/cors-check.html` | 신규 — CORS 진단 페이지 |
| `tests/integration/appsscript.test.mjs` | UID 검증 테스트 추가(11그룹) |
| `tests/integration/security.test.mjs` | 규칙 조각 검사로 갱신 |

## 3. 확인 명령 (포로리)

```bash
# 무결성
sha256sum pickle-integration-public-v1.0.0.zip   # 4212e021…
# 압축 해제 후
node integration/scripts/run-tests.mjs            # 4파일 exit 0
```

`integration/scripts/build-package.mjs` 는 빌드 시각을 고정해 **같은 내용이면 같은 sha256** 이 나옵니다. 그래서 위 해시로 재현 여부를 확인할 수 있습니다.

## 4. 주의

- 패키지의 `index.html`·`village.html` 로 포로리의 최신 작업물을 **덮어쓰지 마세요**(채티 지시).
- `modules/data/**` 는 `12608d3` 동결, `modules/office/**` 는 `8dc3ce1` — 수정 금지.
- Office 패치 `0001` 은 소유자 수정본과 중복 적용하지 마세요.
