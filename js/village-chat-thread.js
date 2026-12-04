/**
 * AI Village — 실시간 지시: 사진 답변 · 카톡식 답장(인용) — 2026-12-04 대표님 지시
 *
 * 대표님 지시(`-P80AQdEFnDmz_EDyyYm`):
 *  "이 창에서 피클들하고 대화하는데 피클 답변이 사진인 경우는 내가 볼 수가 없네? 볼 수 있게 해주고
 *   대화를 꾹 눌렀을 때 카톡처럼 대댓글로 내용을 언급하고 대화가 이어지게 해줘."
 *
 * 이 파일은 `js/village-final.js`(esbuild 번들)를 다시 빌드하지 않고 그 화면에 얹는 얇은 층입니다.
 *  - 화면(번들)은 그대로 두고, 렌더된 말풍선에 **원문 인용 박스 · 답장 버튼 · 길게 누르기 메뉴**를 붙입니다.
 *  - 보내기 직전 `fetch` 한 곳만 감싸서 `replyTo`(+ 화면용 스냅숏)를 메시지에 더합니다.
 *    (번들의 `buildMessage` 는 이미 `replyTo` 를 계약대로 받습니다 — docs/chat-room.md)
 *  - 사진은 번들이 그리는 `attachments`(base64·공개 주소)와, 본문에 섞여 온 마크다운 `![](주소)` 둘 다
 *    말풍선 안 썸네일로 그리고 누르면 번들의 라이트박스(`data-vd-lightbox`)로 크게 봅니다.
 *
 * 안전: 사용자 글은 textContent 로만 넣고, 사진 주소는 http(s)·data:image(래스터)만 받습니다.
 */
const DB_MESSAGES_POST = 'https://gomdeng-pickle-office-default-rtdb.asia-southeast1.firebasedatabase.app/messages.json';
const CHAT_ROOT_ID = 'sbChat';
const PRESS_MS = 450;

const IMG_MARK_RE = /!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
const IMG_LINE_RE = /^(https?:\/\/[^\s"'<>]+\.(?:png|jpe?g|webp|gif|avif|bmp)(?:\?[^\s"'<>]*)?)$/i;

const state = {
  messages: new Map(),
  reply: null,
  root: null,
  bar: null,
  menu: null,
  pressTimer: null,
  pressEl: null,
  pressFrom: null,
  observer: null,
  shellObserver: null
};

export function safeImageSrc(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return '';
  if (/^data:image\/(png|jpe?g|webp|gif|avif|bmp);base64,/i.test(text)) return text;
  if (/^https?:\/\/[^\s"'<>]+$/i.test(text)) return text;
  return '';
}

export function looksLikeImageUrl(src) {
  return /^https?:\/\//i.test(src) && /\.(png|jpe?g|webp|gif|avif|bmp)(\?[^\s"'<>]*)?(#.*)?$/i.test(src);
}

/**
 * 본문에 섞여 온 사진 — 마크다운 `![](주소)` 와 '사진 주소만 있는 줄'을 덜어냅니다.
 * 사진만 있던 줄은 통째로 빼고, 글 안에 섞인 사진은 그 자리만 비웁니다.
 * @returns {{text: string, media: Array<{src: string, name: string}>}}
 */
const IMG_ONLY_LINE_RE = /^!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)$/;

export function splitTextMedia(text) {
  const body = String(text == null ? '' : text);
  const media = [];
  if (!body) return { text: body, media };
  const keep = [];
  body.split('\n').forEach(line => {
    const trimmed = line.trim();
    if (!trimmed) { keep.push(line); return; }
    const only = trimmed.match(IMG_ONLY_LINE_RE);
    if (only) {
      const safe = safeImageSrc(only[2]);
      if (safe) { media.push({ src: safe, name: String(only[1] || '사진').slice(0, 80) || '사진' }); return; }
    }
    if (IMG_LINE_RE.test(trimmed)) {
      const safe = safeImageSrc(trimmed);
      if (safe) { media.push({ src: safe, name: '사진' }); return; }
    }
    keep.push(line.replace(IMG_MARK_RE, (whole, alt, src) => {
      const safe = safeImageSrc(src);
      if (!safe) return whole;
      media.push({ src: safe, name: String(alt || '사진').slice(0, 80) || '사진' });
      return '';
    }).replace(/[ \t]+$/, ''));
  });
  let out = keep.join('\n');
  if (media.length) out = out.replace(/\n{3,}/g, '\n\n').replace(/^\s*\n+|\n+\s*$/g, '');
  return { text: out, media };
}

export function oneLine(text, max) {
  const text2 = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  return text2.length > max ? text2.slice(0, max) + '…' : text2;
}

/* ---------------- 화면에 얹기 ---------------- */

function logEl() {
  return state.root ? state.root.querySelector('[data-vd="log"]') : null;
}

function firstImage(message) {
  const list = Array.isArray(message && message.attachments) ? message.attachments : [];
  const found = list.find(file => file && (file.kind === 'image' || looksLikeImageUrl(String(file.dataUrl || ''))));
  return found ? { src: String(found.dataUrl || ''), name: String(found.name || '사진') } : null;
}

/* 원문 — 지금 들고 있는 대화에서 먼저, 없으면 메시지에 함께 저장된 스냅숏 */
function quoteOf(message) {
  const original = message && message.replyTo ? state.messages.get(message.replyTo) : null;
  if (original) {
    return {
      found: true,
      sender: original.sender || '',
      text: oneLine(original.text, 1000),
      image: firstImage(original)
    };
  }
  return {
    found: false,
    sender: message.replyToSender || '',
    text: oneLine(message.replyToExcerpt, 1000),
    image: message.replyToHasImage === true ? { src: '', name: '사진' } : null
  };
}

function buildQuote(message) {
  const quote = quoteOf(message);
  const box = document.createElement('button');
  box.type = 'button';
  box.className = 'vd-quote';
  box.setAttribute('data-vd-quote', String(message.replyTo || ''));
  box.title = '원문으로 이동';
  const who = document.createElement('b');
  who.textContent = quote.sender || '원문';
  box.appendChild(who);
  const line = document.createElement('span');
  if (quote.text) {
    line.textContent = (quote.image ? '🖼 ' : '') + (quote.text.length > 120 ? quote.text.slice(0, 120) + '…' : quote.text);
  } else if (quote.image) {
    line.textContent = '🖼 사진';
  } else {
    line.textContent = quote.found ? '(본문 없음)' : '원문을 찾을 수 없습니다';
    box.classList.add('is-miss');
  }
  box.appendChild(line);
  box.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    jumpToOriginal(String(message.replyTo || ''));
  });
  return box;
}

/* 인용 박스 → 원문 위치로 이동 + 잠깐 강조 (번들이 다시 그려도 동작) */
function jumpToOriginal(key) {
  if (!key) return;
  const log = logEl();
  if (!log) return;
  const esc = (window.CSS && CSS.escape) ? CSS.escape(key) : String(key).replace(/"/g, '\\"');
  const target = log.querySelector('.vd-msg[data-key="' + esc + '"]');
  if (!target) {
    flashNote('원문이 지금 불러온 대화(최근 200건)에 없습니다.');
    return;
  }
  try { target.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (error) { /* 무시 */ }
  target.classList.add('is-jump');
  setTimeout(() => target.classList.remove('is-jump'), 2200);
}

function flashNote(text) {
  const note = state.root && state.root.querySelector('[data-vd="note"]');
  if (!note) return;
  const previous = note.textContent;
  note.textContent = text;
  setTimeout(() => { if (note.textContent === text) note.textContent = previous; }, 2600);
}

/* 메시지 한 건에 답장 버튼·인용 박스·본문 사진을 붙입니다(이미 붙였으면 건너뜀). */
function decorate(messageEl) {
  if (!messageEl || messageEl.getAttribute('data-vd-thread') === '1') return;
  const key = messageEl.getAttribute('data-key') || '';
  if (!key) return;
  const message = state.messages.get(key);
  if (!message) return; /* 스냅숏이 아직 없으면 다음 갱신 때 */
  messageEl.setAttribute('data-vd-thread', '1');

  const bubble = messageEl.querySelector('.vd-bubble');
  if (bubble && message.replyTo && !bubble.querySelector('.vd-quote')) {
    const meta = bubble.querySelector('.vd-meta');
    const quote = buildQuote(message);
    if (meta && meta.nextSibling) bubble.insertBefore(quote, meta.nextSibling);
    else if (meta) bubble.appendChild(quote);
    else bubble.insertBefore(quote, bubble.firstChild);
  }

  const meta = messageEl.querySelector('.vd-meta');
  if (meta && !meta.querySelector('.vd-reply-btn')) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'vd-reply-btn';
    button.textContent = '↩';
    button.title = '이 메시지에 답장 — 원문을 인용해 이어서 이야기합니다';
    button.setAttribute('aria-label', (message.sender || '메시지') + '에 답장');
    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      armReply(message);
    });
    meta.appendChild(button);
  }

  /* 본문에 섞여 온 사진(마크다운·사진 주소만 있는 줄)
     번들은 줄바꿈을 <br> 로 그리기 때문에 textContent 만 보면 줄이 붙어 버립니다 — <br> 을 개행으로 읽습니다. */
  const textEl = bubble && bubble.querySelector('.vd-text');
  if (textEl) {
    const parsed = splitTextMedia(readRichText(textEl));
    if (parsed.media.length) {
      textEl.textContent = '';
      parsed.text.split('\n').forEach((line, index) => {
        if (index) textEl.appendChild(document.createElement('br'));
        if (line) textEl.appendChild(document.createTextNode(line));
      });
      parsed.media.forEach(item => textEl.appendChild(imageButton(item)));
    }
  }

  bindPress(messageEl, message);
}

/* DOM 의 글로 된 본문을 줄바꿈까지 살려 읽습니다(우리가 넣은 사진 버튼은 제외). */
function readRichText(el) {
  const parts = [];
  const walk = (node) => {
    Array.from(node.childNodes || []).forEach(child => {
      if (child.nodeType === 3) { parts.push(child.nodeValue || ''); return; }
      if (child.nodeType !== 1) return;
      const tag = child.tagName;
      if (tag === 'BR') { parts.push('\n'); return; }
      if (child.getAttribute && child.getAttribute('data-vd-lightbox')) return;
      if (child.classList && child.classList.contains('vd-inline-img-err')) return;
      walk(child);
    });
  };
  walk(el);
  return parts.join('');
}

function imageButton(item) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'vd-att-img-btn vd-inline-img';
  button.setAttribute('data-vd-lightbox', item.src);
  button.setAttribute('data-vd-name', item.name || '사진');
  button.setAttribute('aria-label', (item.name || '사진') + ' 크게 보기');
  const img = document.createElement('img');
  img.className = 'vd-att-img';
  img.src = item.src;
  img.alt = item.name || '사진';
  img.loading = 'lazy';
  img.referrerPolicy = 'no-referrer';
  img.addEventListener('error', () => {
    const fallback = document.createElement('a');
    fallback.className = 'vd-inline-img-err';
    fallback.href = item.src;
    fallback.target = '_blank';
    fallback.rel = 'noopener noreferrer';
    fallback.textContent = '🖼 사진을 불러오지 못했습니다 · 새 창에서 열기';
    if (button.parentNode) button.parentNode.replaceChild(fallback, button);
  }, { once: true });
  button.appendChild(img);
  return button;
}

function decorateLog() {
  const log = logEl();
  if (!log) return;
  Array.from(log.querySelectorAll('.vd-msg[data-key]')).forEach(decorate);
}

/* ---------------- 길게 누르기 · 우클릭 메뉴 ---------------- */
function cancelPress() {
  if (state.pressTimer) { clearTimeout(state.pressTimer); state.pressTimer = null; }
  if (state.pressEl) { state.pressEl.classList.remove('is-pressing'); state.pressEl = null; }
  state.pressFrom = null;
}

function bindPress(el, message) {
  el.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    cancelPress();
    state.pressFrom = { x: Number(event.clientX) || 0, y: Number(event.clientY) || 0 };
    state.pressEl = el;
    el.classList.add('is-pressing');
    state.pressTimer = setTimeout(() => {
      state.pressTimer = null;
      if (state.pressEl) state.pressEl.classList.remove('is-pressing');
      state.pressEl = null;
      try { el.dataset.pressed = '1'; setTimeout(() => { delete el.dataset.pressed; }, 800); } catch (error) { /* 무시 */ }
      openMenu(message, el);
    }, PRESS_MS);
  });
  const stop = event => {
    if (state.pressFrom && event && event.type === 'pointermove') {
      const dx = Math.abs((Number(event.clientX) || 0) - state.pressFrom.x);
      const dy = Math.abs((Number(event.clientY) || 0) - state.pressFrom.y);
      if (dx < 10 && dy < 10) return;
    }
    cancelPress();
  };
  ['pointerup', 'pointercancel', 'pointerleave', 'pointermove'].forEach(type => el.addEventListener(type, stop, { passive: true }));
  el.addEventListener('click', event => {
    if (el.dataset.pressed === '1') { event.preventDefault(); event.stopPropagation(); }
  }, true);
  el.addEventListener('contextmenu', event => {
    event.preventDefault();
    cancelPress();
    openMenu(message, el);
  });
}

function closeMenu() {
  if (state.menu && state.menu.parentNode) state.menu.parentNode.removeChild(state.menu);
  state.menu = null;
  document.removeEventListener('pointerdown', menuOutside, true);
  document.removeEventListener('keydown', menuKey, true);
}
function menuOutside(event) { if (state.menu && !state.menu.contains(event.target)) closeMenu(); }
function menuKey(event) { if (event.key === 'Escape') closeMenu(); }

function openMenu(message, el) {
  closeMenu();
  const box = document.createElement('div');
  box.className = 'vd-msg-menu';
  box.setAttribute('role', 'menu');
  const add = (label, run, key) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'menuitem');
    if (key) button.setAttribute('data-mm', key);
    button.textContent = label;
    button.addEventListener('click', () => { closeMenu(); run(); });
    box.appendChild(button);
  };
  add('↩ 답장', () => armReply(message));
  const image = firstImage(message);
  if (image) {
    add('🖼 사진 크게 보기', () => openLightbox(image.src, image.name));
  }
  add('✕ 닫기', () => { /* 닫기만 */ }, 'cancel');
  document.body.appendChild(box);
  const rect = el.getBoundingClientRect();
  const width = box.offsetWidth || 150;
  const height = box.offsetHeight || 110;
  const left = Math.min(Math.max(8, rect.left + Math.min(rect.width * 0.5, 40)), Math.max(8, window.innerWidth - width - 8));
  const top = Math.min(Math.max(8, rect.top + 6), Math.max(8, window.innerHeight - height - 8));
  box.style.left = Math.round(left) + 'px';
  box.style.top = Math.round(top) + 'px';
  state.menu = box;
  setTimeout(() => {
    document.addEventListener('pointerdown', menuOutside, true);
    document.addEventListener('keydown', menuKey, true);
    const first = box.querySelector('button:not([hidden])');
    if (first) { try { first.focus({ preventScroll: true }); } catch (error) { /* 무시 */ } }
  }, 0);
}

/* 번들 라이트박스 재사용 — 루트에 위임된 [data-vd-lightbox] 클릭을 그대로 태웁니다. */
function openLightbox(src, name) {
  if (!src) return;
  const host = state.root || document;
  const proxy = document.createElement('button');
  proxy.type = 'button';
  proxy.setAttribute('data-vd-lightbox', src);
  proxy.setAttribute('data-vd-name', name || '사진');
  proxy.style.display = 'none';
  host.appendChild(proxy);
  proxy.click();
  setTimeout(() => { if (proxy.parentNode) proxy.parentNode.removeChild(proxy); }, 0);
}

/* ---------------- 답장 배너 ---------------- */
function ensureBar() {
  if (state.bar && state.bar.isConnected) return state.bar;
  const compose = state.root && state.root.querySelector('.vd-compose');
  if (!compose) return null;
  const bar = document.createElement('div');
  bar.className = 'vd-replybar';
  bar.hidden = true;
  bar.setAttribute('aria-live', 'polite');
  const icon = document.createElement('span');
  icon.className = 'vd-replybar-ico';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = '↩';
  const body = document.createElement('div');
  body.className = 'vd-replybar-body';
  const to = document.createElement('b');
  to.className = 'vd-replybar-to';
  const preview = document.createElement('span');
  preview.className = 'vd-replybar-prev';
  body.appendChild(to);
  body.appendChild(preview);
  const thumb = document.createElement('img');
  thumb.className = 'vd-replybar-thumb';
  thumb.alt = '';
  thumb.hidden = true;
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'vd-replybar-x';
  cancel.setAttribute('aria-label', '답장 취소');
  cancel.textContent = '✕';
  cancel.addEventListener('click', () => { clearReply(); const input = state.root.querySelector('[data-vd="input"]'); if (input) input.focus(); });
  bar.appendChild(icon);
  bar.appendChild(body);
  bar.appendChild(thumb);
  bar.appendChild(cancel);
  compose.parentNode.insertBefore(bar, compose);
  state.bar = bar;
  return bar;
}

function paintBar() {
  const bar = ensureBar();
  if (!bar) return;
  const reply = state.reply;
  if (!reply) {
    bar.hidden = true;
    const thumb = bar.querySelector('.vd-replybar-thumb');
    if (thumb) { thumb.hidden = true; thumb.removeAttribute('src'); }
    return;
  }
  bar.hidden = false;
  bar.querySelector('.vd-replybar-to').textContent = (reply.sender || '원문') + '에게 답장';
  bar.querySelector('.vd-replybar-prev').textContent = reply.excerpt || (reply.imageSrc ? '🖼 사진' : '(본문 없음)');
  const thumb = bar.querySelector('.vd-replybar-thumb');
  if (thumb) {
    if (reply.imageSrc) { thumb.src = reply.imageSrc; thumb.hidden = false; }
    else { thumb.hidden = true; thumb.removeAttribute('src'); }
  }
}

function armReply(message) {
  if (!message || !message.key) return;
  const image = firstImage(message);
  state.reply = {
    key: String(message.key),
    sender: message.sender || '원문',
    senderId: message.senderId || '',
    excerpt: oneLine(message.text, 120),
    imageSrc: image ? image.src : ''
  };
  paintBar();
  selectTargetFor(message.senderId || '');
  const input = state.root && state.root.querySelector('[data-vd="input"]');
  if (input) { input.focus(); try { input.setSelectionRange(input.value.length, input.value.length); } catch (error) { /* 무시 */ } }
}

function clearReply() {
  state.reply = null;
  paintBar();
}

/* 답장 상대가 실행 직원이면 대상 칩을 눌러 대상도 함께 맞춥니다(번들은 대상이 없으면 전송하지 않음). */
const STAFF_ALIAS = { kkoomi: 'kkomi', chati: 'chatty', porori: 'porori', gomdeng: 'gomdeng', mungchi: 'mungchi' };
function selectTargetFor(senderId) {
  const targets = state.root && state.root.querySelector('[data-vd="targets"]');
  if (!targets || !senderId) return;
  const ids = [senderId, STAFF_ALIAS[senderId]].filter(Boolean);
  for (const id of ids) {
    const chip = targets.querySelector('[data-vd-staff="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
    if (!chip) continue;
    if (chip.getAttribute('aria-pressed') !== 'true') chip.click();
    return;
  }
}

/* ---------------- 보내기 — replyTo 를 메시지에 더한다 ---------------- */
function installSendHook(win) {
  if (!win || win.__vdReplySendHook) return;
  const original = win.fetch ? win.fetch.bind(win) : null;
  if (!original) return;
  win.__vdReplySendHook = true;
  win.fetch = async function patchedFetch(input, init) {
    try {
      const url = String((input && input.url) || input || '');
      const options = init || (input && typeof input === 'object' ? input : null);
      const method = String((options && options.method) || 'GET').toUpperCase();
      if (state.reply && method === 'POST' && url.indexOf('/messages.json') >= 0 && options && typeof options.body === 'string') {
        const payload = JSON.parse(options.body);
        if (payload && typeof payload === 'object' && !payload.replyTo) {
          payload.replyTo = state.reply.key;
          payload.replyToSender = state.reply.sender || '';
          payload.replyToSenderId = state.reply.senderId || '';
          payload.replyToExcerpt = state.reply.excerpt || '';
          payload.replyToHasImage = !!state.reply.imageSrc;
          const answer = await original(input, Object.assign({}, options, { body: JSON.stringify(payload) }));
          if (answer && answer.ok) clearReply();
          return answer;
        }
      }
    } catch (error) { /* 원래 요청을 그대로 보냅니다 */ }
    return original(input, init);
  };
}

/* ---------------- 스냅숏 구독 · 화면 관찰 ---------------- */
function rememberSnapshot(detail) {
  if (!detail || !Array.isArray(detail.messages)) return;
  const next = new Map();
  detail.messages.forEach(message => { if (message && message.key) next.set(String(message.key), message); });
  state.messages = next;
  decorateLog();
}

function attach(root) {
  if (!root || root === state.root) return;
  state.root = root;
  ensureBar();
  decorateLog();
  /* 로그가 다시 그려질 때마다(새 메시지·폴링) 말풍선 장식을 다시 붙입니다. */
  if (state.observer && typeof state.observer.observe === 'function') {
    try { state.observer.disconnect(); state.observer.observe(root, { childList: true, subtree: true }); } catch (error) { /* 무시 */ }
  }
}

function boot(win, doc) {
  installSendHook(win);
  doc.addEventListener('pav:chat-updated', event => rememberSnapshot(event && event.detail));
  doc.addEventListener('keydown', event => { if (event.key === 'Escape') closeMenu(); }, true);

  /* 관찰자는 #sbChat 을 찾기 전에 만들어 둡니다(attach 가 그 위에 걸어 둡니다). */
  if (typeof win.MutationObserver === 'function') state.observer = new win.MutationObserver(() => { decorateLog(); });

  const findRoot = () => doc.getElementById(CHAT_ROOT_ID);
  attach(findRoot());

  /* 패널은 번들이 나중에 그립니다 — 생길 때까지 문서를 한 번만 관찰합니다. */
  if (!state.root && typeof win.MutationObserver === 'function') {
    state.shellObserver = new win.MutationObserver(() => {
      const root = findRoot();
      if (!root) return;
      attach(root);
      if (state.shellObserver) { state.shellObserver.disconnect(); state.shellObserver = null; }
    });
    state.shellObserver.observe(doc.body, { childList: true, subtree: true });
  }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => boot(window, document));
  else boot(window, document);
}
