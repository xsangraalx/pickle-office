/* 테스트 전용 최소 DOM — panel.mjs 가 쓰는 API 만 흉내 냅니다.
 * 실제 브라우저가 아니라, 화면에 '어떤 글자가 그려졌는지'를 검사하기 위한 것입니다. */
export function createDom() {
  const doc = {
    createElement(tag) {
      const el = {
        tagName: String(tag).toUpperCase(),
        ownerDocument: doc,
        children: [],
        attributes: {},
        style: {},
        className: '',
        _text: '',
        disabled: false,
        href: null,
        title: '',
        type: '',
        target: '',
        rel: '',
        max: 0,
        value: 0,
        onclick: null,
        append(...nodes) { this.children.push(...nodes); },
        replaceChildren(...nodes) { this.children = [...nodes]; },
        remove() { this.children = []; },
        setAttribute(name, value) { this.attributes[name] = String(value); },
        getAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null; }
      };
      el.classList = {
        contains: name => String(el.className).split(/\s+/).includes(name),
        add: name => { if (!el.classList.contains(name)) el.className = (el.className ? el.className + ' ' : '') + name; }
      };
      Object.defineProperty(el, 'textContent', {
        get() {
          const own = el._text;
          const rest = el.children.map(child => child.textContent).join(' ');
          return [own, rest].filter(Boolean).join(' ');
        },
        set(value) { el._text = value == null ? '' : String(value); el.children = []; }
      });
      return el;
    },
    addEventListener() {},
    removeEventListener() {}
  };
  const root = doc.createElement('div');
  return { doc, root };
}

/* 트리 전체를 훑어 조건에 맞는 요소를 모읍니다. */
export function walk(el, visit) {
  visit(el);
  for (const child of el.children) walk(child, visit);
}

export function elements(root, predicate) {
  const out = [];
  walk(root, el => { if (predicate(el)) out.push(el); });
  return out;
}

/* 글자로 버튼(또는 탭)을 찾아 누릅니다. */
export function pressByText(root, text) {
  const target = elements(root, el => (el.tagName === 'BUTTON' || el.tagName === 'A') && el._text === text)[0];
  if (!target) throw new Error('누를 요소를 찾지 못했습니다: ' + text);
  target.onclick?.();
  return target;
}

export function tick() {
  return new Promise(resolve => setTimeout(resolve, 0));
}
