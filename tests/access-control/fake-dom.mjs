/**
 * 테스트용 최소 DOM — 의존성 0(jsdom 없음).
 * `dom-gate`·`clear-private` 가 실제로 쓰는 API 만 흉내 냅니다.
 */
export function createFakeDocument() {
  const all = [];

  function makeElement(tagName) {
    const listeners = {};
    const node = {
      tagName: String(tagName).toUpperCase(),
      style: { setProperty(name, value) { this[name] = value; } },
      children: [],
      attributes: {},
      textContent: '',
      hidden: false,
      id: '',
      className: '',
      parentNode: null,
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
      remove() {
        if (node.parentNode) node.parentNode.removeChild(node);
        node.removed = true;
      },
      setAttribute(name, value) { node.attributes[name] = String(value); },
      getAttribute(name) { return Object.hasOwn(node.attributes, name) ? node.attributes[name] : null; },
      removeAttribute(name) { delete node.attributes[name]; },
      addEventListener(type, fn) { listeners[type] = fn; },
      dispatch(type, event = {}) { if (listeners[type]) return listeners[type](event); return undefined; },
      click() { return node.dispatch('click', { type: 'click' }); },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      classList: {
        add() {},
        remove() {},
        toggle() {},
        contains() { return false; }
      }
    };
    all.push(node);
    return node;
  }

  const documentElement = makeElement('html');
  const body = makeElement('body');
  const events = [];

  const document = {
    body,
    documentElement,
    visibilityState: 'visible',
    createElement: makeElement,
    getElementById(id) { return all.find((node) => node.id === id && !node.removed) || null; },
    querySelectorAll(selector) {
      const attribute = /^\[([a-zA-Z-]+)(?:="([^"]*)")?\]$/.exec(selector);
      if (!attribute) return [];
      const [, name, value] = attribute;
      return all.filter((node) => {
        if (node.removed) return false;
        if (!Object.hasOwn(node.attributes, name)) return false;
        return value === undefined ? true : node.attributes[name] === value;
      });
    },
    dispatchEvent(event) { events.push(event); return true; },
    addEventListener(type, fn) { (document._listeners || (document._listeners = {}))[type] = fn; },
    events,
    _all: all
  };

  return document;
}

export function createFakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  const store = {
    get length() { return map.size; },
    key(index) { const keys = [...map.keys()]; return index >= 0 && index < keys.length ? keys[index] : null; },
    getItem(key) { return map.has(String(key)) ? map.get(String(key)) : null; },
    setItem(key, value) { map.set(String(key), String(value)); },
    removeItem(key) { map.delete(String(key)); },
    clear() { map.clear(); },
    dump() { return Object.fromEntries(map); }
  };
  return store;
}

export function createFakeEvent() {
  return (name, detail) => ({ type: name, detail });
}
