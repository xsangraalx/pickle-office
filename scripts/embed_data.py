#!/usr/bin/env python3
"""data/*.json 을 index.html 안에 다시 심습니다.

이 대시보드는 GitHub Pages 처럼 http(s) 로 열리면 data/ 폴더의 JSON 을 직접 읽습니다.
파일을 더블클릭해 file:// 로 열 때도 화면이 비지 않도록, 같은 JSON 사본을
index.html 의 <script type="application/json"> 블록에 함께 넣어 둡니다.
JSON 을 고친 뒤에는 이 스크립트를 한 번 돌려 주세요.

    python3 scripts/embed_data.py
"""
from pathlib import Path
import json
import re

ROOT = Path(__file__).resolve().parent.parent
TARGETS = {
    "office-data": ROOT / "data" / "office-state.json",
    "sns-data": ROOT / "data" / "sns-metrics.json",
}


def main() -> None:
    html_path = ROOT / "index.html"
    html = html_path.read_text(encoding="utf-8")

    for dom_id, path in TARGETS.items():
        data = json.loads(path.read_text(encoding="utf-8"))
        payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        payload = payload.replace("</", "<\\/")
        pattern = re.compile(
            r'(<script type="application/json" id="%s">)(.*?)(</script>)' % re.escape(dom_id),
            re.S,
        )
        if not pattern.search(html):
            raise SystemExit("marker not found: " + dom_id)
        html = pattern.sub(lambda m: m.group(1) + payload + m.group(3), html)
        print("embedded %-12s %6d bytes  <- %s" % (dom_id, len(payload), path.relative_to(ROOT)))

    html_path.write_text(html, encoding="utf-8")
    print("wrote", html_path.relative_to(ROOT))


if __name__ == "__main__":
    main()
