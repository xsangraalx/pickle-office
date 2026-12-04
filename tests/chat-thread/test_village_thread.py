#!/usr/bin/env python3
"""단위·통합 테스트 — AI Village 실시간 지시 사진·답장 (js/village-chat-thread.js + 번들 패치)

Node 가 없는 환경이라 QuickJS 로 실제 출하 파일을 실행합니다.
  ① js/village-chat-thread.js 의 순수 함수(splitTextMedia·safeImageSrc·oneLine)
  ② js/village-final.js(번들) 패치가 살아 있는지 — 말풍선 data-key, url 사진, replyTo 스냅숏
  ③ village.html · village-s0.html 동기화와 모듈 로드
사용: python3 tests/chat-thread/test_village_thread.py
"""
import json
import re
import sys
from pathlib import Path

import quickjs

ROOT = Path(__file__).resolve().parents[2]
MODULE = ROOT / "js" / "village-chat-thread.js"
BUNDLE = ROOT / "js" / "village-final.js"
SRC = ROOT / "js" / "village-final.src.js"
PAGES = [ROOT / "village.html", ROOT / "village-s0.html"]

failures = []


def check(name, cond, detail=""):
    if cond:
        print("  ok   %s" % name)
    else:
        failures.append(name)
        print("  FAIL %s %s" % (name, detail))


def module_tests():
    code = MODULE.read_text(encoding="utf-8")
    code = re.sub(r"^export\s+", "", code, flags=re.M)
    # 브라우저 전용 꼬리(boot)가 실행되지 않도록 window/document 를 주지 않습니다.
    ctx = quickjs.Context()
    ctx.eval(code + "\n;globalThis.__vd = { safeImageSrc: safeImageSrc, splitTextMedia: splitTextMedia, oneLine: oneLine };")
    result = ctx.eval(r"""
(function () {
  var A = globalThis.__vd;
  var out = [];
  function t(name, fn) { try { out.push([name, !!fn()]); } catch (e) { out.push([name, false, String(e)]); } }

  t("safeImageSrc: http 통과", function () { return A.safeImageSrc("https://x.test/a.png") === "https://x.test/a.png"; });
  t("safeImageSrc: javascript: 차단", function () { return A.safeImageSrc("javascript:alert(1)") === ""; });
  t("safeImageSrc: svg data 차단", function () { return A.safeImageSrc("data:image/svg+xml;base64,AAA") === ""; });

  t("splitTextMedia: 사진 줄을 덜어낸다", function () {
    var r = A.splitTextMedia("현황판입니다\n![](https://x.test/a.png)\n확인해 주세요");
    return r.media.length === 1 && r.text === "현황판입니다\n확인해 주세요";
  });
  t("splitTextMedia: 글 안에 섞인 사진", function () {
    var r = A.splitTextMedia("앞 ![샷](https://x.test/a.png) 뒤");
    return r.media.length === 1 && r.text === "앞  뒤";
  });
  t("splitTextMedia: 일반 주소는 그대로", function () {
    var r = A.splitTextMedia("https://docs.google.com/x");
    return r.media.length === 0 && r.text === "https://docs.google.com/x";
  });
  t("oneLine: 길이 제한", function () { return A.oneLine("가나다라마", 3) === "가나다…"; });

  return JSON.stringify(out);
})()
""")
    for row in json.loads(result):
        check(row[0], row[1], row[2] if len(row) > 2 else "")


def bundle_tests():
    bundle = BUNDLE.read_text(encoding="utf-8")
    check("번들: 말풍선에 push 키(data-key)가 실린다", 'class="vd-msg${y?" is-mine":""}" data-key="${ne(N.key||"")}"' in bundle)
    check("번들: 첨부가 url/src(공개 주소)를 받는다", "ok(_.url)||ok(_.src)" in bundle)
    check("번들: 원격 사진을 썸네일로 그린다", "referrerpolicy=\\\"no-referrer\\\"" in bundle or "referrerpolicy=\"no-referrer\"" in bundle)
    check("번들: 스냅숏에 replyToSender 를 넘긴다", 'replyToSender:R.replyToSender??""' in bundle)

    src = SRC.read_text(encoding="utf-8")
    check("소스: normalizeAttachments 가 url 을 받는다", "pick(file.url) || pick(file.src)" in src)
    check("소스: attachmentHtml 이 원격 주소를 그린다", "const remote = /^https?:\\/\\//i.test(dataUrl);" in src)
    check("소스: messageHtml 이 data-key 를 넣는다", 'data-key="${esc(message.key || \'\')}"' in src)
    check("소스: buildLiveDirective 가 replyTo 를 넘긴다", "replyTo = '', clock" in src)
    check("소스: send 가 options.replyTo 를 넘긴다", "replyTo: typeof options.replyTo === 'string'" in src)

    # 문법: 번들은 ES 모듈이므로 export 키워드만 벗겨 파싱합니다.
    stripped = re.sub(r"\bexport\s+(?=(default|function|const|var|let|class|async)\b)", "", bundle)
    stripped = re.sub(r"\bexport\s*\{[^}]*\};?", "", stripped)
    ctx = quickjs.Context()
    try:
        ctx.eval("(function(){" + stripped + "\n})")
        check("번들: 문법 통과(파싱)", True)
    except Exception as exc:
        check("번들: 문법 통과(파싱)", False, str(exc)[:200])

    ctx2 = quickjs.Context()
    try:
        ctx2.eval("(function(){" + re.sub(r"\bexport\s+(?=(default|function|const|var|let|class|async)\b)", "", MODULE.read_text(encoding="utf-8")) + "\n})")
        check("모듈: 문법 통과(파싱)", True)
    except Exception as exc:
        check("모듈: 문법 통과(파싱)", False, str(exc)[:200])


def page_tests():
    a, b = PAGES[0].read_text(encoding="utf-8"), PAGES[1].read_text(encoding="utf-8")
    check("village.html · village-s0.html 동일", a == b)
    for page, path in zip(PAGES, ["village.html", "village-s0.html"]):
        text = page.read_text(encoding="utf-8")
        check("%s: 답장 모듈 로드" % path, 'js/village-chat-thread.js?v=' in text)
        check("%s: 번들 URL에 캐시 버전이 있음" % path,
              re.search(r"village-final\.js\?v=[0-9]{8}[A-Za-z0-9._-]+['\"]", text) is not None)
        check("%s: CSS 캐시 갱신" % path, "village-final.css?v=20261204c" in text)


def main():
    print("· js/village-chat-thread.js 순수 함수")
    module_tests()
    print("· 번들·소스 패치")
    bundle_tests()
    print("· 페이지")
    page_tests()
    print("")
    if failures:
        print("FAILED %d" % len(failures))
        return 1
    print("PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
