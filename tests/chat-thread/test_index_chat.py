#!/usr/bin/env python3
"""단위 테스트 — 실시간 지시(#chat, index.html) 사진·답장 순수 함수

Node 가 없는 이 환경에서도 실제 출하 코드(index.html 의 채팅 스크립트)를 그대로 꺼내
QuickJS 로 실행해 검사합니다. DOM 은 최소 스텁이라 init() 이 하는 일은 무해하게 지나갑니다.
사용: python3 tests/chat-thread/test_index_chat.py
"""
import json
import re
import sys
from pathlib import Path

import quickjs

ROOT = Path(__file__).resolve().parents[2]
INDEX = ROOT / "index.html"

EXPORTS = [
    "safeMediaSrc", "looksImageUrl", "splitTextMedia", "mediaFieldsOf",
    "normalizeAttachments", "collectAttachments", "oneLine", "quoteSource", "replyDraft",
]


def extract_chat_block(html: str) -> str:
    blocks = re.findall(r"<script(?P<attrs>[^>]*)>(?P<body>.*?)</script>", html, re.S)
    for attrs, body in blocks:
        if 'src=' in attrs:
            continue
        if "실시간 지시 — Firebase Realtime Database 채팅방" in body and "function normalizeAttachments" in body:
            return body
    raise SystemExit("chat script block not found")


def main() -> int:
    html = INDEX.read_text(encoding="utf-8")
    body = extract_chat_block(html)

    marker = 'if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);'
    if marker not in body:
        print("FAIL: init tail marker not found")
        return 1
    export_line = "window.__chatTest = { %s };\n  " % ", ".join(EXPORTS)
    body = body.replace(marker, export_line + "try { " + marker)
    body = body.replace("else init();\n})();", "else init(); } catch (e) { window.__chatInitError = String(e && e.stack || e); }\n})();")
    # init() 실패는 테스트 대상이 아닙니다 — 함수 정의만 확인합니다.

    stub = r"""
var elStub = null;
function makeElement() {
  var e = {
    textContent: "", value: "", hidden: false, checked: false, disabled: false,
    scrollTop: 0, scrollHeight: 0, clientHeight: 0, offsetWidth: 0, offsetHeight: 0,
    children: [], files: [], style: {}, dataset: {},
    classList: { add: function () {}, remove: function () {}, toggle: function () {}, contains: function () { return false; } },
    setAttribute: function () {}, getAttribute: function () { return null; }, removeAttribute: function () {},
    appendChild: function (c) { this.children.push(c); return c; }, insertBefore: function (c) { this.children.push(c); return c; },
    removeChild: function (c) { return c; }, replaceChild: function (c) { return c; }, remove: function () {},
    addEventListener: function () {}, removeEventListener: function () {},
    querySelector: function () { return makeElement(); }, querySelectorAll: function () { return []; },
    closest: function () { return null; }, focus: function () {}, click: function () {},
    getBoundingClientRect: function () { return { left: 0, top: 0, width: 100, height: 40 }; },
    setSelectionRange: function () {}, scrollIntoView: function () {}, isConnected: true,
    dispatchEvent: function () { return true; }
  };
  return e;
}
elStub = makeElement();
var store = {};
var document = {
  readyState: "complete",
  querySelector: function () { return makeElement(); },
  querySelectorAll: function () { return []; },
  getElementById: function () { return makeElement(); },
  createElement: function () { return makeElement(); },
  createDocumentFragment: function () { return makeElement(); },
  createTextNode: function (t) { return { textContent: t }; },
  addEventListener: function () {}, removeEventListener: function () {},
  body: makeElement(), documentElement: makeElement(), visibilityState: "visible", hidden: false
};
var window = {
  document: document,
  location: { hash: "", href: "https://example.test/" },
  localStorage: { getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; }, setItem: function (k, v) { store[k] = String(v); }, removeItem: function (k) { delete store[k]; } },
  matchMedia: function () { return { matches: false, addEventListener: function () {} }; },
  addEventListener: function () {}, removeEventListener: function () {},
  dispatchEvent: function () { return true; }, CustomEvent: function () {},
  requestAnimationFrame: function (f) { f(); return 1; }, setTimeout: function (f) { return 1; }, clearTimeout: function () {},
  navigator: { clipboard: null, userAgent: "test" },
  fetch: function () { return Promise.resolve({ ok: true, json: function () { return {}; } }); },
  innerWidth: 390, innerHeight: 844,
  JSON: JSON, Math: Math, Date: Date, Number: Number, String: String, Array: Array, Object: Object, RegExp: RegExp, Error: Error
};
var navigator = window.navigator;
var location = window.location;
var localStorage = window.localStorage;
var setTimeout = window.setTimeout, clearTimeout = window.clearTimeout;
var setInterval = function () { return 1; }, clearInterval = function () {};
var requestAnimationFrame = window.requestAnimationFrame;
var CustomEvent = window.CustomEvent;
"""

    failures = []

    def check(name, cond, detail=""):
        if cond:
            print("  ok   %s" % name)
        else:
            failures.append(name)
            print("  FAIL %s %s" % (name, detail))

    js = stub + "\n" + body + "\n;globalThis.__done = true;"

    ctx = quickjs.Context()
    try:
        ctx.eval(js)
    except Exception as exc:  # pragma: no cover
        print("FAIL: chat script did not load: %s" % str(exc)[:400])
        return 1

    # quickjs 는 프록시 객체를 그대로 돌려주므로 JS 쪽에서 검사식을 실행합니다.
    def run(expr):
        return ctx.eval(expr)

    if ctx.eval("!!(window.__chatTest)"):
        pass
    else:
        print("FAIL: chat helpers were not exported (%s)" % ctx.eval("String(window.__chatInitError||\"\")")[:300])
        return 1

    checks = r"""
(function () {
  var out = [];
  function t(name, fn) { try { out.push([name, fn() ? true : false]); } catch (e) { out.push([name, false, String(e)]); } }
  var A = window.__chatTest;

  t("safeMediaSrc: http 사진 주소 통과", function () { return A.safeMediaSrc("https://x.test/a.png") === "https://x.test/a.png"; });
  t("safeMediaSrc: javascript: 차단", function () { return A.safeMediaSrc("javascript:alert(1)") === ""; });
  t("safeMediaSrc: svg data 차단", function () { return A.safeMediaSrc("data:image/svg+xml;base64,AAAA") === ""; });
  t("safeMediaSrc: webp data 통과", function () { return A.safeMediaSrc("data:image/webp;base64,AAAA") !== ""; });

  t("splitTextMedia: 마크다운 사진을 덜어낸다", function () {
    var r = A.splitTextMedia("현황판입니다\n![](https://x.test/a.png)\n확인해 주세요");
    return r.media.length === 1 && r.media[0].src === "https://x.test/a.png" && r.text === "현황판입니다\n확인해 주세요";
  });
  t("splitTextMedia: 사진 주소만 있는 줄", function () {
    var r = A.splitTextMedia("완료했습니다\nhttps://x.test/done.jpg");
    return r.media.length === 1 && r.text === "완료했습니다";
  });
  t("splitTextMedia: 일반 링크는 그대로", function () {
    var r = A.splitTextMedia("문서 https://docs.google.com/x");
    return r.media.length === 0 && r.text.indexOf("docs.google.com") > 0;
  });
  t("splitTextMedia: alt 를 이름으로", function () {
    var r = A.splitTextMedia("![현황판](https://x.test/a.png)");
    return r.media[0].name === "현황판";
  });

  t("normalizeAttachments: url 사진", function () {
    var l = A.normalizeAttachments([{ name: "shot.png", url: "https://x.test/s.png" }]);
    return l.length === 1 && l[0].kind === "image" && l[0].src === "https://x.test/s.png" && l[0].remote === true;
  });
  t("normalizeAttachments: dataUrl 사진", function () {
    var l = A.normalizeAttachments([{ dataUrl: "data:image/webp;base64,AAAA" }]);
    return l.length === 1 && l[0].kind === "image" && l[0].remote === false;
  });
  t("normalizeAttachments: 주소 없는 항목은 버린다", function () {
    return A.normalizeAttachments([{ name: "x" }]).length === 0;
  });
  t("normalizeAttachments: 문자열 배열도 받는다", function () {
    var l = A.normalizeAttachments(["https://x.test/a.gif"]);
    return l.length === 1 && l[0].kind === "image";
  });
  t("normalizeAttachments: 원격 파일은 내려받기 아님", function () {
    var l = A.normalizeAttachments([{ name: "a.pdf", url: "https://x.test/a.pdf", type: "application/pdf" }]);
    return l.length === 1 && l[0].kind === "file" && l[0].remote === true;
  });

  t("collectAttachments: 메시지 단위 image 필드", function () {
    var l = A.collectAttachments({ attachments: [], text: "", image: "https://x.test/a.png" });
    return l.length === 1 && l[0].kind === "image";
  });
  t("collectAttachments: 같은 사진은 한 번만", function () {
    var l = A.collectAttachments({ attachments: [{ url: "https://x.test/a.png" }], text: "![](https://x.test/a.png)" });
    return l.length === 1;
  });

  t("oneLine: 공백 정리·길이 제한", function () {
    return A.oneLine("  가   나  ", 20) === "가 나" && A.oneLine("가나다라마", 3) === "가나다…";
  });

  return JSON.stringify(out);
})()
"""
    result = run(checks)
    result_rows = json.loads(result)
    for row in result_rows:
        check(row[0], row[1], row[2] if len(row) > 2 else "")

    print("· #chat 초기화(스텁 DOM)에서 예외 없음")
    init_error = ""
    try:
        init_error = str(run('String(window.__chatInitError || "")'))
    except Exception as exc:
        init_error = str(exc)
    check("#chat 스크립트 init 예외 없음", init_error.strip() == "", init_error[:300])

    print("")
    total = len(result_rows) + 1  # + init 예외 검사
    if failures:
        print("FAILED %d / %d" % (len(failures), total))
        return 1
    print("PASS all %d" % total)
    return 0


if __name__ == "__main__":
    sys.exit(main())
