/*!
 * PICKLE AI VILLAGE — P08-12 메시지 전체 복사 (점진적 향상)
 *
 * 실시간 지시(#sbChat)의 말풍선을 그대로 복사한다.
 *  - 모바일: 말풍선을 길게 누르면(약 0.5초) 그 메시지 전체가 복사된다. 손가락이 움직이면(스크롤) 취소.
 *  - PC: 말풍선에 마우스를 올리면 메타 줄 오른쪽에 복사 아이콘이 나타난다.
 *  - 사용자(대표님) 메시지와 직원 회신 모두 같은 규칙. 줄바꿈은 원문 그대로, 링크는 주소까지 남긴다.
 *  - 복사하면 토스트로 알린다.
 *
 * 이 파일은 포로리 담당인 지시 엔진(`js/village-final.js`)을 고치지 않고,
 * 그 화면이 그리는 DOM(.vd-msg/.vd-bubble/.vd-text) 위에 이벤트만 얹는다.
 * (그래서 번들 재빌드가 필요 없고, 메시지 형식이 바뀌어도 화면이 깨지지 않는다)
 */
(function () {
  'use strict';

  var LONG_PRESS_MS = 520;
  var MOVE_TOLERANCE = 9;      // px — 이보다 움직이면 스크롤로 보고 길게 누르기를 취소한다
  var lastText = '';
  var toastTimer = null;
  var timer = null;
  var press = null;
  var suppressClickUntil = 0;
  var observer = null;
  var observedLog = null;

  function chatRoot() { return document.getElementById('sbChat'); }

  /* ---------- 1) 메시지 한 건의 전문 ---------- */
  function bodyText(node) {
    if (!node) return '';
    var clone = node.cloneNode(true);
    Array.prototype.forEach.call(clone.querySelectorAll('br'), function (br) {
      br.parentNode.replaceChild(document.createTextNode('\n'), br);
    });
    Array.prototype.forEach.call(clone.querySelectorAll('a[href]'), function (a) {
      var href = a.getAttribute('href') || '';
      var label = (a.textContent || '').trim();
      if (!href || href.indexOf('data:') === 0) return;
      var text = (label && label !== href) ? label + ' (' + href + ')' : (label || href);
      a.parentNode.replaceChild(document.createTextNode(text), a);
    });
    return (clone.textContent || '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]+$/gm, '')
      .trim();
  }

  function metaText(bubble) {
    var meta = bubble.querySelector('.vd-meta');
    if (!meta) return '';
    var name = meta.querySelector('b');
    var time = meta.querySelector('span');
    var parts = [];
    if (name) parts.push(name.textContent.trim());
    if (time) parts.push(time.textContent.trim());
    return parts.join(' ');
  }

  function attachmentNames(bubble) {
    var names = [];
    Array.prototype.forEach.call(bubble.querySelectorAll('.vd-atts-in .vd-att-file b'), function (b) {
      var n = b.textContent.trim();
      if (n) names.push(n);
    });
    Array.prototype.forEach.call(bubble.querySelectorAll('.vd-atts-in img.vd-att-img'), function (img) {
      var n = (img.getAttribute('alt') || '').trim();
      if (n && names.indexOf(n) === -1) names.push(n);
    });
    return names;
  }

  /* 메시지 전문 — '이름 시각' 첫 줄 + 본문 + 첨부 이름. 상태 표시(회신 대기 등)는 화면 정보라 넣지 않는다. */
  function messageText(bubble) {
    if (!bubble) return '';
    var head = metaText(bubble);
    var body = bodyText(bubble.querySelector('.vd-text'));
    var names = attachmentNames(bubble);
    var lines = [];
    if (head) lines.push(head);
    if (body) lines.push(body);
    names.forEach(function (n) { lines.push('첨부: ' + n); });
    return lines.join('\n').trim();
  }

  /* ---------- 2) 클립보드 · 토스트 ---------- */
  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0';
      (document.body || document.documentElement).appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      var ok = document.execCommand('copy');
      ta.parentNode.removeChild(ta);
      return ok;
    } catch (error) {
      return false;
    }
  }

  function toast(message) {
    if (typeof window.PAV_TOAST === 'function') { window.PAV_TOAST(message, 2200); return; }
    var node = document.getElementById('toast');
    if (!node) return;
    node.textContent = message;
    node.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { node.hidden = true; }, 2200);
  }

  function publish(text, ok) {
    lastText = text;
    try {
      document.dispatchEvent(new CustomEvent('pav:copy', { detail: { text: text, ok: ok } }));
    } catch (error) { /* CustomEvent 미지원 환경은 무시 */ }
  }

  function copyText(text) {
    if (!text) { toast('복사할 내용이 없습니다.'); publish('', false); return Promise.resolve(false); }
    var done = function (ok) {
      publish(text, ok);
      toast(ok ? '메시지를 복사했어요.' : '복사하지 못했어요. 길게 눌러 다시 시도해 주세요.');
      return ok;
    };
    if (navigator.clipboard && navigator.clipboard.writeText && (window.isSecureContext || location.protocol === 'https:')) {
      return navigator.clipboard.writeText(text).then(function () { return done(true); }, function () { return done(fallbackCopy(text)); });
    }
    return Promise.resolve(done(fallbackCopy(text)));
  }

  function flash(button) {
    if (!button) return;
    button.classList.add('is-done');
    setTimeout(function () { button.classList.remove('is-done'); }, 1200);
  }

  function copyBubble(bubble, button) {
    var text = messageText(bubble);
    flash(button);
    return copyText(text);
  }

  /* ---------- 3) PC — 호버 복사 버튼 ---------- */
  var COPY_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="9" y="9" width="11.2" height="11.2" rx="2.4"/><path d="M15 9V6.6A2.6 2.6 0 0 0 12.4 4H6.6A2.6 2.6 0 0 0 4 6.6v5.8A2.6 2.6 0 0 0 6.6 15H9"/></svg>';

  function decorate() {
    var root = chatRoot();
    if (!root) return 0;
    var added = 0;
    Array.prototype.forEach.call(root.querySelectorAll('.vd-msg .vd-bubble'), function (bubble) {
      if (bubble.querySelector('.vd-copy')) return;
      var meta = bubble.querySelector('.vd-meta');
      if (!meta) return;
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'vd-copy';
      button.setAttribute('data-vd-copy', '1');
      button.setAttribute('aria-label', '메시지 전체 복사');
      button.title = '메시지 전체 복사';
      button.innerHTML = COPY_ICON;
      meta.appendChild(button);
      added += 1;
    });
    return added;
  }

  function watchLog() {
    var root = chatRoot();
    if (!root || typeof MutationObserver !== 'function') return;
    var log = root.querySelector('[data-vd="log"]');
    if (!log || log === observedLog) return;
    if (observer) observer.disconnect();
    observedLog = log;
    observer = new MutationObserver(function () {
      /* render() 는 로그의 innerHTML 을 갈아끼운다 — 그때만 다시 붙인다.
         (버튼을 붙이는 변경은 로그의 직계 자식이 아니라 여기로 오지 않는다) */
      decorate();
    });
    observer.observe(log, { childList: true });
    decorate();
  }
  /* 지시 패널은 마운트가 늦다(포로리 모듈이 그린다) — 로그가 생기면 그때 붙인다. */
  function ensure() {
    var root = chatRoot();
    if (!root) return;
    if (root.querySelector('[data-vd="log"]')) watchLog();
    decorate();
  }

  /* ---------- 4) 모바일 — 길게 누르기 ---------- */
  function clearPress() {
    if (timer) clearTimeout(timer);
    timer = null;
    if (press && press.bubble) press.bubble.classList.remove('is-pressing');
    press = null;
  }

  function onPointerDown(event) {
    if (event.pointerType === 'mouse') return;       // PC 는 호버 버튼을 쓴다
    if (event.button !== undefined && event.button !== 0) return;
    var target = event.target;
    var bubble = target && target.closest ? target.closest('.vd-bubble') : null;
    if (!bubble) return;
    clearPress();
    press = { bubble: bubble, x: event.clientX, y: event.clientY, id: event.pointerId, t: event.timeStamp };
    bubble.classList.add('is-pressing');
    timer = setTimeout(function () {
      if (!press || press.bubble !== bubble) return;
      var button = bubble.querySelector('.vd-copy');
      suppressClickUntil = Date.now() + 700;
      bubble.classList.remove('is-pressing');
      copyBubble(bubble, button);
      if (navigator.vibrate) { try { navigator.vibrate(12); } catch (error) { /* 무시 */ } }
      press = null;
    }, LONG_PRESS_MS);
  }

  function onPointerMove(event) {
    if (!press || (press.id !== undefined && event.pointerId !== press.id)) return;
    if (Math.abs(event.clientX - press.x) > MOVE_TOLERANCE || Math.abs(event.clientY - press.y) > MOVE_TOLERANCE) {
      clearPress();                                   // 스크롤·이동이면 길게 누르기가 아니다
    }
  }

  function bind() {
    var root = chatRoot();
    if (!root || root.getAttribute('data-p08-copy') === '1') return;
    root.setAttribute('data-p08-copy', '1');

    root.addEventListener('pointerdown', onPointerDown, { passive: true });
    root.addEventListener('pointermove', onPointerMove, { passive: true });
    root.addEventListener('pointerup', clearPress, { passive: true });
    root.addEventListener('pointercancel', clearPress, { passive: true });
    root.addEventListener('pointerleave', clearPress, { passive: true });
    var log = root.querySelector('[data-vd="log"]');
    if (log) log.addEventListener('scroll', clearPress, { passive: true });

    root.addEventListener('click', function (event) {
      /* 길게 누른 직후 따라오는 클릭(첨부 확대·내려받기)은 실행하지 않는다 */
      if (Date.now() < suppressClickUntil) {
        suppressClickUntil = 0;
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      var button = event.target && event.target.closest ? event.target.closest('[data-vd-copy]') : null;
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      copyBubble(button.closest('.vd-bubble'), button);
    }, true);

    ensure();
    /* 패널이 나중에 그려지면(sbChat 안쪽 교체) 그때 다시 붙인다 */
    if (typeof MutationObserver === 'function') {
      var guard = false;
      new MutationObserver(function () {
        if (guard) return;
        guard = true;
        requestAnimationFrame(function () { guard = false; ensure(); });
      }).observe(root, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind, { once: true });
  else bind();
  window.addEventListener('load', bind, { once: true });
  /* 마운트가 늦는 경우를 대비해 한 번 더 */
  setTimeout(function () { if (chatRoot()) ensure(); }, 1500);

  /* ---------- 5) 검증 하네스 (?copytest=1) ----------
     실제 포인터 이벤트로 길게 누르기·이동 취소·복사 버튼을 확인하고 결과를 화면에 남긴다.
     이 플래그가 없으면 실행되지 않는다. */
  function selfTest() {
    var log = null, tries = 0;
    var sampleA = null, sampleB = null;
    var timer = setInterval(function () {
      tries += 1;
      if (!log) log = document.querySelector('#sbChat [data-vd="log"]');
      if (!log && tries < 40) return;
      clearInterval(timer);
      if (!log) { done({ ok: false, reason: 'no-log' }); return; }
      run();
    }, 500);

    function done(result) {
      window.PAV_CHAT_COPY.lastResult = result;
      /* 화면 확인용(?copytest=1&keep=1) — 표본을 남기고 복사 아이콘을 보이게 해 둔다 */
      try {
        if (/keep=1/.test(location.search) && log) {
          var style = document.createElement('style');
          style.textContent = '#sbChat .vd-copy{display:inline-grid!important} #sbChat .vd-bubble{outline:1px dashed #C9BFAE}';
          document.head.appendChild(style);
          var dock = document.querySelector('[data-dock="staff"]');
          if (dock) dock.click();
          setInterval(function () {
            if (!document.querySelector('#sbChat [data-copytest="1"]') && log) {
              log.appendChild(sampleA); log.appendChild(sampleB);
              decorate();
            }
          }, 900);
        }
      } catch (error) { /* 확인용 실패는 결과에 영향 없음 */ }
      var pre = document.getElementById('copytest-out');
      if (!pre) { pre = document.createElement('pre'); pre.id = 'copytest-out'; pre.style.cssText = 'position:fixed;left:8px;top:70px;z-index:99;max-width:560px;white-space:pre-wrap;background:#fff;border:1px solid #ddd;padding:8px;font:11px/1.4 monospace'; document.body.appendChild(pre); }
      pre.textContent = 'CHAT COPY SELF-TEST\n' + JSON.stringify(result, null, 1);
    }

    function run() {
      var out = {};
      var a = null, b = null;
      var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      var mk = function (mine, who, time, body, att) {
        var d = document.createElement('div');
        d.className = 'vd-msg' + (mine ? ' is-mine' : '');
        d.setAttribute('data-copytest', '1');
        d.innerHTML = '<div class="vd-bubble"><div class="vd-meta"><b>' + who + '</b><span>' + time + '</span></div><div class="vd-text">' + body + '</div>' + (att || '') + '</div>';
        return d;
      };
      var pe = function (type, x, y) {
        return new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', clientX: x, clientY: y, button: 0 });
      };
      log.querySelectorAll('[data-copytest="1"]').forEach(function (n) { n.remove(); });
      var a = mk(true, '대표님', '14:03', '첫 줄입니다<br>둘째 줄 링크 https://example.com/a <br>마지막 줄');
      var b = mk(false, '곰뎅', '14:05', '네, 확인했습니다.<br>오늘 오후에 정리해서 올리겠습니다.', '<div class="vd-atts-in"><a class="vd-att-file" href="data:text/plain;base64,AA==" download="보고서.txt"><b>보고서.txt</b><span>1.2KB · 내려받기</span></a></div>');
      sampleA = a; sampleB = b;
      log.appendChild(a); log.appendChild(b);
      decorate();
      out.buttons = log.querySelectorAll('.vd-copy').length;
      /* 앱이 5초마다 로그를 다시 그리므로, 주입한 표본의 추출 결과는 지금 즉시 잰다 */
      var aText = messageText(a.querySelector('.vd-bubble'));
      out.aText = aText;
      out.lineBreaks = aText.split('\n').length;
      out.linkKept = aText.indexOf('https://example.com/a') > -1;
      out.copyButtonsInMeta = log.querySelectorAll('.vd-meta .vd-copy').length === 2;
      out.hoverRule = (function () {
        try {
          return Array.prototype.some.call(document.styleSheets, function (sheet) {
            try { return Array.prototype.some.call(sheet.cssRules, function (rule) { return String(rule.selectorText || '').indexOf('.vd-bubble:hover .vd-copy') > -1; }); } catch (e) { return false; }
          });
        } catch (e) { return false; }
      })();
      var target = log.querySelectorAll('[data-copytest="1"]')[1];
      var bubble = target.querySelector('.vd-bubble');
      var r = bubble.getBoundingClientRect();
      var cx = r.left + 20, cy = r.top + 14;
      bubble.dispatchEvent(pe('pointerdown', cx, cy));
      out.pressingClass = bubble.classList.contains('is-pressing');
      sleep(650).then(function () {
        bubble.dispatchEvent(pe('pointerup', cx, cy));
        return sleep(120);
      }).then(function () {
        out.longPressText = window.PAV_CHAT_COPY.last();
        out.longPress = out.longPressText.indexOf('곰뎅 14:05') === 0 &&
          out.longPressText.indexOf('네, 확인했습니다.\n오늘 오후에 정리해서 올리겠습니다.') > -1 &&
          out.longPressText.indexOf('첨부: 보고서.txt') > -1 && out.longPressText.indexOf('회신') === -1;
        var toastEl = document.getElementById('toast');
        out.toast = toastEl ? toastEl.textContent : null;
        /* 이동하면 취소 */
        var before = window.PAV_CHAT_COPY.last();
        var aBubble = log.querySelector('[data-copytest="1"] .vd-bubble');
        var r2 = aBubble.getBoundingClientRect();
        aBubble.dispatchEvent(pe('pointerdown', r2.left + 20, r2.top + 14));
        aBubble.dispatchEvent(pe('pointermove', r2.left + 20, r2.top + 70));
        return sleep(650).then(function () {
          aBubble.dispatchEvent(pe('pointerup', r2.left + 20, r2.top + 70));
          out.scrollCancel = window.PAV_CHAT_COPY.last() === before;
          /* PC 버튼 클릭 */
          var btn = target.querySelector('.vd-copy');
          btn.click();
          return sleep(150);
        });
      }).then(function () {
        out.buttonClickText = window.PAV_CHAT_COPY.last();
        out.buttonClick = out.buttonClickText.indexOf('곰뎅 14:05') === 0;
        out.ok = out.buttons === 2 && out.longPress && out.scrollCancel && out.buttonClick &&
          out.lineBreaks === 4 && out.linkKept && out.copyButtonsInMeta && out.hoverRule; // 4줄 = 이름·시각 + 본문 3줄
        log.querySelectorAll('[data-copytest="1"]').forEach(function (n) { n.remove(); });
        done(out);
      }).catch(function (error) { done({ ok: false, reason: String(error && error.stack || error) }); });
    }
  }
  try {
    if (new URLSearchParams(location.search).get('copytest') === '1') {
      document.addEventListener('DOMContentLoaded', function () { setTimeout(selfTest, 800); }, { once: true });
      if (document.readyState !== 'loading') setTimeout(selfTest, 800);
    }
  } catch (error) { /* 주소를 못 읽으면 하네스를 돌리지 않는다 */ }

  /* 검증용 — 마지막으로 클립보드에 넘긴 전문과 추출 함수 */
  window.PAV_CHAT_COPY = {
    pressMs: LONG_PRESS_MS,
    tolerance: MOVE_TOLERANCE,
    last: function () { return lastText; },
    textOf: function (node) {
      var bubble = node && node.closest ? node.closest('.vd-bubble') : node;
      return messageText(bubble);
    },
    decorate: decorate,
    count: function () {
      var root = chatRoot();
      return root ? root.querySelectorAll('.vd-copy').length : 0;
    }
  };
})();
