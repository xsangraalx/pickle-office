# P0 모바일 대화 승격 — 롤백 지점과 되돌리는 절차 (2026-12-03)

> 승격 커밋: `fix/p0-chat-mobile-load` **`94dc165`** (72b9331 기준 4커밋)
> 직전 공식 `main`: **`5f35cb5`** (VILLAGE-V1.2-P 통합본 `7f6ee19`)
> 승격 파일: `village.html` · `js/village-final.js` · `js/village-final.src.js` · `js/village-access-boot.js` · `integration/access-control/owner-verify.mjs`(신규 1개)

## 1. 롤백 지점 (GitHub에 이미 올라가 있음)

| 종류 | 이름 | 가리키는 커밋 |
| --- | --- | --- |
| 태그 | `rollback/pre-p0-2026-12-03` | `5f35cb5` |
| 브랜치 | `backup/main-pre-p0-2026-12-03` | `5f35cb5` |

```bash
# 확인
git fetch --tags origin
git rev-parse rollback/pre-p0-2026-12-03     # 5f35cb5…
git rev-parse backup/main-pre-p0-2026-12-03  # 5f35cb5…
```

## 2. 되돌리기 A — 이력 보존(권장, 새 커밋 1개)

```bash
git fetch origin main
git checkout main && git pull
git revert --no-edit <이 문서가 들어간 승격 커밋 SHA>
git push origin main
```

- 승격 커밋 하나만 되돌리므로 `village.html`·`js/*` 3개·`owner-verify.mjs`가 승격 전 상태로 돌아갑니다(`owner-verify.mjs`는 파일이 남지만 아무도 import하지 않음 — 무해).
- GitHub Pages가 1~2분 뒤 이전 화면(Phase 1 + V1.2-P `7f6ee19`)으로 복귀합니다.

## 3. 되돌리기 B — 즉시 원상복구(강제)

```bash
git fetch origin
git checkout main
git reset --hard rollback/pre-p0-2026-12-03
git push --force-with-lease origin main
```

- 이 승격 이후에 `main`에 쌓인 커밋이 있으면 함께 사라집니다. 다른 담당자가 `main`에 커밋한 뒤라면 A를 쓰세요.

## 4. 파일 단위 확인

```bash
# 승격 전과 같은지 (5개 파일)
git diff --stat rollback/pre-p0-2026-12-03 <승격커밋> -- village.html js/village-final.js js/village-final.src.js js/village-access-boot.js
# 라이브 확인
curl -s https://xsangraalx.github.io/pickle-office/village.html | sha256sum
```

## 5. 되돌리지 않아도 되는 것

- `preview-rc1/`는 이번 승격에서 **변경 0**(계속 `7f6ee19` 계열). 별도 갱신 대상입니다.
- RTDB 규칙·데이터·`index.html`·`assets/`는 이번 승격에서 **변경 0**이라 롤백 대상이 없습니다.
- `OWNER_UID`는 자리표시자로 승격했습니다(개인 영역 fail-closed). 규칙 승인 전까지는 소유자 판정만 `/ownerVerify` 읽기로 이뤄집니다.
