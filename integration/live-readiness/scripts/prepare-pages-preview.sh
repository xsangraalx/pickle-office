#!/usr/bin/env bash
# GitHub Pages RC 테스트 경로 — 안 A (main 안의 격리 폴더) 준비 스크립트
#
#   bash integration/live-readiness/scripts/prepare-pages-preview.sh [커밋]
#
# - `preview-rc1/` 폴더를 **작업 트리에만** 만듭니다(커밋·푸시·배포 없음).
# - `index.html`·`village.html`·`main` 은 건드리지 않습니다(폴더 추가만).
# - 승인 후 아래 두 줄을 실행하면 RC1이 Pages 주소에서 열립니다:
#     git add preview-rc1 && git commit -m "chore(pages): RC1 검수용 preview-rc1 (승인 후 삭제)"
#     git push origin main
# - 테스트가 끝나면 폴더를 지우는 커밋 한 번으로 원상복구됩니다.
#
# 주의: Firebase Auth 허용 도메인은 `xsangraalx.github.io` 입니다(rawcdn.githack.com 아님).
#       그래서 같은 호스트의 하위 경로에서만 실제 Google 로그인 검수가 됩니다.
set -euo pipefail

SOURCE_COMMIT="${1:-HEAD}"
REPO_ROOT="$(git rev-parse --show-toplevel)"
DEST="${REPO_ROOT}/preview-rc1"

cd "${REPO_ROOT}"

if [ -z "${SOURCE_COMMIT}" ] || ! git rev-parse --verify "${SOURCE_COMMIT}^{commit}" >/dev/null 2>&1; then
  echo "usage: $0 [commit]" >&2
  exit 2
fi
if [ -e "${DEST}" ]; then
  echo "preview-rc1 already exists — remove it first (git clean -fd preview-rc1)" >&2
  exit 3
fi

mkdir -p "${DEST}"

# 런타임에 실제로 불리는 것만 담습니다: 화면 1개 + 번들/스타일 + 3D 에셋 + 패널 CSS 2개
# + `js/village-access-boot.js` 가 동적으로 import 하는 `integration/access-control/*.mjs` (로그인 게이트 필수)
git archive "${SOURCE_COMMIT}" village-s0.html js assets modules/data/mandalart.mjs | tar -x -C "${DEST}"
ACCESS_MJS="$(git ls-tree -r --name-only "${SOURCE_COMMIT}" integration/access-control | grep '\.mjs$' | grep -v '/scripts/')"
if [ -n "${ACCESS_MJS}" ]; then
  # shellcheck disable=SC2086
  git archive "${SOURCE_COMMIT}" ${ACCESS_MJS} | tar -x -C "${DEST}"
fi
git archive "${SOURCE_COMMIT}" \
  integration/functional-upgrade/panel/panel.css \
  integration/investment-center/interior/interior.css \
  modules/p1/p1.css | tar -x -C "${DEST}"

# 소유자 UID 주입 — 저장소 소스에는 값을 두지 않고, 배포 산출물에만 넣는다.
#   OWNER_UID=<firebase-uid> bash prepare-pages-preview.sh <커밋>
# 값이 없으면 config.mjs 의 자리표시자(null) 그대로 = 소유자 미설정(fail-closed).
OWNER_UID="${OWNER_UID:-}"
if [ -n "${OWNER_UID}" ]; then
  python3 - "${DEST}/integration/access-control/config.mjs" "${OWNER_UID}" <<'PY'
import re, sys
path, uid = sys.argv[1], sys.argv[2]
text = open(path, encoding="utf-8").read()
pattern = r"(export const OWNER_SCOPE = Object\.freeze\(\{\s*\n\s*uid: )null"
new, count = re.subn(pattern, lambda m: m.group(1) + repr(uid), text, count=1)
if count != 1:
    sys.exit("OWNER_SCOPE 주입 실패 — config.mjs 형식이 바뀌었는지 확인하세요")
open(path, "w", encoding="utf-8").write(new)
print(f"owner uid injected into preview-rc1 config (uid len {len(uid)})")
PY
else
  echo "owner uid: 자리표시자 그대로(개인 영역 미개방)"
fi

# 무결성 기록 — 승인 요청서에 이 값을 적습니다.
(
  cd "${DEST}"
  find . -type f ! -name MANIFEST.sha256 -print0 | sort -z | xargs -0 sha256sum > MANIFEST.sha256
)

echo "preview-rc1 ready from ${SOURCE_COMMIT} ($(git rev-parse --short "${SOURCE_COMMIT}"))"
echo "  files : $(find "${DEST}" -type f | wc -l | tr -d ' ')"
echo "  size  : $(du -sh "${DEST}" | cut -f1)"
echo "  url   : https://xsangraalx.github.io/pickle-office/preview-rc1/village-s0.html"
echo
echo "커밋·푸시는 대표님 승인 후에만:"
echo "  git add preview-rc1 && git commit -m \"chore(pages): RC1 검수용 preview-rc1 (승인 후 삭제)\""
echo "  git push origin main"
