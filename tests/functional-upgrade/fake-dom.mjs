/**
 * 테스트용 최소 DOM (의존성 0)
 *
 * 미리보기 번들·패널 마운트가 실제로 실행되는지 확인할 수 있을 만큼만 흉내 냅니다.
 * `innerHTML` 은 문자열로 보관하고, 자식 탐색은 등록된 요소에 대해서만 동작합니다.
 */

export function createElement(tagName = 'div') {
  const listeners = new Map();
  const attributes = {};
  const classes = new Set();
  const node = {
    tagName: String(tagName).toUpperCase(),
    style: { setProperty(name, value) { this[name] = value; } },
    dataset: {},
    children: [],
    attributes,
    textContent: '',
    innerHTML: '',
    hidden: false,
    id: '',
    className: '',
    parentNode: null,
    scrollTop: 0,
    focused: false,
    removed: false,
    appendChild(child) {
      child.parentNode = node;
      node.children.push(child);
      return child;
    },
    removeChild(child) {
      const index = node.children.indexOf(child);
      if (index >= 0) node.children.splice(index, 1);
      child.parentNode = null;
      return child;
    },
    remove() { node.parentNode?.removeChild(node); node.removed = true; },
    setAttribute(name, value) {
      attributes[name] = String(value);
      if (name.startsWith('data-')) {
        const key = name.slice(5).replace(/-([a-z])/g, (_, char) => char.toUpperCase());
        node.dataset[key] = String(value);
      }
      if (name === 'id') node.id = String(value);
      if (name === 'class') node.className = String(value);
    },
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(attributes, name) ? attributes[name] : null; },
    removeAttribute(name) { delete attributes[name]; },
    addEventListener(type, fn) {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type) ?? [];
      listeners.set(type, list.filter(item => item !== fn));
    },
    dispatch(type, event = {}) {
      const base = { type, target: node, preventDefault() {}, ...event };
      for (const fn of listeners.get(type) ?? []) fn(base);
      return base;
    },
    click() { return node.dispatch('click', { type: 'click' }); },
    focus() { node.focused = true; },
    blur() { node.focused = false; },
    matches(selector) { return matchesSelector(node, selector); },
    closest(selector) {
      let cursor = node;
      while (cursor) {
        if (matchesSelector(cursor, selector)) return cursor;
        cursor = cursor.parentNode;
      }
      return null;
    },
    querySelector(selector) { return find(node, selector); },
    querySelectorAll(selector) { return findAll(node, selector); },
    classList: {
      add(...names) { names.forEach(name => classes.add(name)); node.className = [...classes].join(' '); },
      remove(...names) { names.forEach(name => classes.delete(name)); node.className = [...classes].join(' '); },
      contains(name) { return classes.has(name); },
      toggle(name) { return classes.has(name) ? (classes.delete(name), false) : (classes.add(name), true); }
    }
  };
  return node;
}

function matchesSelector(node, selector) {
  if (!node) return false;
  if (selector.startsWith('#') && !selector.includes(' ')) return node.id === selector.slice(1);
  if (selector.startsWith('.') && !selector.includes(' ')) return node.classList?.contains(selector.slice(1)) ?? false;
  const attribute = /^\[([a-zA-Z0-9-]+)(?:="([^"]*)")?\]$/.exec(selector);
  if (attribute) {
    const [, name, value] = attribute;
    const has = Object.prototype.hasOwnProperty.call(node.attributes, name);
    return value === undefined ? has : has && node.attributes[name] === value;
  }
  return node.tagName === selector.toUpperCase();
}

function walk(node, visit) {
  for (const child of node.children ?? []) {
    visit(child);
    walk(child, visit);
  }
}

function find(node, selector) {
  let found = null;
  walk(node, child => { if (!found && matchesSelector(child, selector)) found = child; });
  return found;
}

function findAll(node, selector) {
  const out = [];
  walk(node, child => { if (matchesSelector(child, selector)) out.push(child); });
  return out;
}

export function createDocument({ width = 1280 } = {}) {
  const body = createElement('body');
  const documentElement = createElement('html');
  const registry = new Map();

  const document = {
    body,
    documentElement,
    visibilityState: 'visible',
    activeElement: null,
    createElement,
    getElementById(id) { return registry.get(id) ?? find(body, `#${id}`); },
    querySelector(selector) { return find(body, selector); },
    querySelectorAll(selector) { return findAll(body, selector); },
    addEventListener(type, fn) { (document._listeners ??= {})[type] = fn; },
    dispatch(type, event) { return document._listeners?.[type]?.({ type, target: body, ...event }); },
    _registry: registry
  };

  const window = {
    innerWidth: width,
    innerHeight: 900,
    devicePixelRatio: 1,
    _listeners: {},
    addEventListener(type, fn) { (window._listeners[type] ??= []).push(fn); },
    removeEventListener(type, fn) { window._listeners[type] = (window._listeners[type] ?? []).filter(item => item !== fn); },
    dispatch(type, event = {}) { for (const fn of window._listeners[type] ?? []) fn({ type, ...event }); },
    setTimeout(fn) { return fn(); },
    clearTimeout() {}
  };

  return { document, window };
}

/** `[data-*]` 요소를 만들고 body 에 붙입니다(미리보기 껍데기 재현). */
export function attachHost(document, { attributes = {}, tag = 'div', html = '' } = {}) {
  const element = createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.innerHTML = html;
  document.body.appendChild(element);
  return element;
}
