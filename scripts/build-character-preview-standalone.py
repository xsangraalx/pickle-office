#!/usr/bin/env python3
"""
character-preview.html + modules/characters/*.mjs 를 **단일 HTML** 로 묶는다.
목적: GitHub Pages가 main 만 서빙하는 저장소에서도 브랜치 시안을 열어볼 수 있게
      htmlpreview.github.io 같은 원격 정적 뷰어에 올리기 위해서다.
사용: python3 scripts/build-character-preview-standalone.py
출력: preview/character-preview.standalone.html (자동 생성물 — 직접 수정 금지)
"""
import re, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
ORDER = [
    "character-kit.mjs",
    "character-sculpt.mjs",
    "character-materials.mjs",
    "character-defs.mjs",
    "character-face.mjs",
    "character-face-v2.mjs",
    "species.mjs",
    "species-v2.mjs",
    "character-wardrobe.mjs",
    "character-builder.mjs",
    "character-animator.mjs",
    "behavior-map.mjs",
    "preview-app.mjs",
]

SEEN_IMPORTS = set()

def strip_module(src: str) -> str:
    # 로컬(상대경로) import 만 제거 — 'three' / 'three/addons/' 는 남긴다
    src = re.sub(r"import\s*\{[^}]*\}\s*from\s*'\./[^']+';\s*", "", src, flags=re.S)
    src = re.sub(r"import\s+\*\s+as\s+\w+\s+from\s*'\./[^']+';\s*", "", src, flags=re.S)
    src = re.sub(r"^\s*export\s+", "", src, flags=re.M)

    # 외부(three 등) import 는 중복 선언되면 SyntaxError — 처음 것만 남긴다
    def dedupe(m):
        line = m.group(0).strip()
        if line in SEEN_IMPORTS:
            return ""
        SEEN_IMPORTS.add(line)
        return m.group(0)
    src = re.sub(r"^import\s+.*?from\s+'[^']+';\s*$", dedupe, src, flags=re.M | re.S)
    return src

def main():
    parts = []
    for name in ORDER:
        p = ROOT / "modules" / "characters" / name
        body = strip_module(p.read_text(encoding="utf-8"))
        parts.append(f"/* ===================== {name} ===================== */\n{body}")
    bundle = "\n\n".join(parts)

    html = (ROOT / "character-preview.html").read_text(encoding="utf-8")
    html = html.replace(
        """<script type="module">
  import './modules/characters/preview-app.mjs';
</script>""",
        '<script type="module">\n/* 자동 생성 번들 — scripts/build-character-preview-standalone.py */\n'
        + bundle
        + "\n</script>",
    )
    if "자동 생성 번들" not in html:
        sys.exit("치환 실패: character-preview.html 의 스크립트 블록을 찾지 못했습니다")
    out = ROOT / "preview" / "character-preview.standalone.html"
    out.write_text(html, encoding="utf-8")
    print(f"wrote {out.relative_to(ROOT)} ({out.stat().st_size/1024:.1f} KB)")

if __name__ == "__main__":
    main()
