/**
 * FINAL-K02 | 로컬 규칙 시뮬레이터 — **생성된 규칙 문자열**을 그대로 평가합니다.
 *
 * 왜 필요한가
 *  - 판정기(`authorize`)는 사람이 쓴 JS 라, 규칙 문자열과 어긋날 수 있습니다.
 *  - 이 파일은 `docs/rtdb-rules-village-final.json` 의 실제 `.write`/`.validate` 문자열을 읽어
 *    (data, newData, auth) 로 평가합니다. 테스트가 **초안이 아니라 제출물**을 검사합니다.
 *
 * 재현하는 RTDB 의미
 *  - 쓰기 허용: 쓰기 경로와 **조상**의 `.write` 중 하나라도 true 면 통과(권한 상속).
 *  - 검증: 값이 있는 쓰기에서 쓰기 경로·조상의 `.validate` 가 모두 true 여야 통과.
 *  - 삭제: `.validate` 를 평가하지 않음.
 *  - `data` = 쓰기 전 값, `newData` = 쓰기 후 값. `data.parent()` / `newData.parent()` 지원.
 *  - 여러 필드 동시 쓰기(`PATCH`)는 **필드마다** 허용·검증을 따로 평가하고 모두 통과해야 합니다.
 *
 * 재현하지 못하는 것 (한계)
 *  - Firebase **벤더 에뮬레이터가 아닙니다.** 우리가 쓰는 표현식 부분집합만 평가하고,
 *    서버의 인덱스·쿼리·동시성·토큰 발급·규칙 배포 동작은 다루지 않습니다.
 *  - 그러므로 결과는 "규칙 논리가 맞다"는 증거이지 "Firebase 가 그렇게 동작한다"는 인증이 아닙니다.
 */

class RuleData {
  constructor(value, parent = null) {
    this.value = value === undefined ? null : value;
    this._parent = parent;
  }

  val() { return this.value; }
  exists() { return this.value !== null && this.value !== undefined; }
  isString() { return typeof this.value === 'string'; }
  isNumber() { return typeof this.value === 'number'; }
  isBoolean() { return typeof this.value === 'boolean'; }
  hasChildren() { return Boolean(this.value) && typeof this.value === 'object' && Object.keys(this.value).length > 0; }
  hasChild(name) { return this.exists() && typeof this.value === 'object' && name in this.value; }
  matches(expression) { return typeof this.value === 'string' && expression instanceof RegExp && expression.test(this.value); }
  child(name) {
    const next = this.exists() && typeof this.value === 'object' && !Array.isArray(this.value) ? this.value[name] : null;
    return new RuleData(next === undefined ? null : next, this);
  }
  parent() { return this._parent ?? new RuleData(null); }
}

const compiled = new Map();

/**
 * 규칙 언어의 문자열 메서드(`newData.val().matches(/…/)`)를 시뮬레이터의 RuleData 메서드로 옮깁니다.
 * (콘솔이 받아들이는 표기를 로컬에서 실행하기 위한 번역이며, 판정 대상 문자열 자체는 바꾸지 않습니다.)
 */
function translate(expression) {
  return String(expression)
    .replace(/(newData|data)\.val\(\)\.matches\(/g, '$1.matches(')
    .replace(/(newData|data)\.val\(\)\.contains\(/g, '$1.contains(');
}

function compile(expression) {
  const key = String(expression);
  if (compiled.has(key)) return compiled.get(key);
  // eslint-disable-next-line no-new-func
  const fn = new Function('newData', 'data', 'auth', 'root', 'now', `"use strict"; return (${translate(key)});`);
  compiled.set(key, fn);
  return fn;
}

function evaluate(expression, { newData, data, auth, root = null, now = Date.now() }) {
  if (expression === true || expression === false) return expression;
  try {
    return compile(expression)(newData, data, auth, root, now);
  } catch (error) {
    return { error: error.message };
  }
}

/** 경로 세그먼트를 따라 규칙 노드를 찾습니다(`$id` 같은 와일드카드 허용). */
function resolveNode(rules, segments) {
  let node = rules;
  for (const segment of segments) {
    if (!node || typeof node !== 'object') return null;
    if (Object.prototype.hasOwnProperty.call(node, segment) && !segment.startsWith('.')) node = node[segment];
    else {
      const wildcard = Object.keys(node).find(name => name.startsWith('$'));
      if (!wildcard) return null;
      node = node[wildcard];
    }
  }
  return node && typeof node === 'object' ? node : null;
}

function prefixes(segments) {
  return segments.map((_, index) => segments.slice(0, index + 1));
}

function valueAt(tree, path) {
  let value = tree;
  for (const segment of path) {
    if (value === null || value === undefined) return null;
    if (Array.isArray(value)) value = value[Number(segment)];
    else if (typeof value === 'object') value = value[segment];
    else return null;
    if (value === undefined) return null;
  }
  return value === undefined ? null : value;
}

/** 값 → 부모 사슬이 이어진 RuleData (`data.parent()` 가 실제 상위 노드를 보게). */
function ruleDataOf(tree, path = []) {
  if (path.length === 0) return new RuleData(tree, null);
  const parent = ruleDataOf(tree, path.slice(0, -1));
  const value = valueAt(tree, path);
  return new RuleData(value, parent);
}

/**
 * 메시지 한 건 쓰기 시뮬레이션.
 * @param {object} input
 * @param {object} input.rules `docs/rtdb-rules-village-final.json` 의 `rules`
 * @param {string} [input.id]
 * @param {'create'|'patch'|'delete'} input.op
 * @param {object|null} input.existing  지금 메시지 전체(create 면 null)
 * @param {object|null} input.patch     create 면 새 메시지 전체, patch 면 바꿀 필드만
 * @param {{token:{email:string,email_verified:boolean}, uid:string}|null} input.auth
 */
export function simulateMessageWrite({ rules, id = '-sim', op, existing = null, patch = null, auth = null, now = Date.now() }) {
  const base = ['messages', id];
  const oldTree = op === 'create' ? null : existing;
  const newTree = op === 'delete' ? null : (op === 'create' ? patch : { ...(existing ?? {}), ...(patch ?? {}) });
  const fieldPaths = op === 'patch'
    ? Object.keys(patch ?? {}).map(field => [...base, field])
    : [base];

  const writes = fieldPaths.map(path => {
    const grants = [];
    for (const prefix of prefixes(path)) {
      const node = resolveNode(rules, prefix);
      if (!node || !('.write' in node)) continue;
      const relative = prefix.slice(2);   // ['messages', id] 아래 = 메시지 객체부터
      const result = evaluate(node['.write'], {
        newData: ruleDataOf(newTree, relative),
        data: ruleDataOf(oldTree, relative),
        auth,
        now
      });
      grants.push({ path: `/${prefix.join('/')}`, granted: result === true, result: result === true ? true : result });
      if (result === true) break;
    }
    return { path: `/${path.join('/')}`, ok: grants.some(grant => grant.granted), grants };
  });

  const validations = [];
  if (op === 'delete') {
    // 삭제는 .validate 를 평가하지 않습니다.
  } else if (op === 'patch') {
    for (const path of fieldPaths) {
      const relative = path.slice(2);
      const node = resolveNode(rules, path);
      const rule = node?.['.validate'];
      if (rule === undefined) continue;
      const result = evaluate(rule, {
        newData: ruleDataOf(newTree, relative),
        data: ruleDataOf(oldTree, relative),
        auth,
        now
      });
      validations.push({ path: `/${path.join('/')}/.validate`, ok: result === true, result });
    }
  } else {
    validations.push(...validateSubtree(resolveNode(rules, base), [], new RuleData(null), new RuleData(newTree), auth, now, base));
  }

  const writeAllowed = writes.every(item => item.ok);
  const validateOk = validations.every(item => item.ok);
  return { ok: writeAllowed && validateOk, writeAllowed, validateOk, writes, validations };
}

/** 새 값의 하위 노드에 걸린 `.validate` 를 모두 평가합니다(생성 시 전체 검사). */
function validateSubtree(node, relativePath, oldData, newData, auth, now, basePath = ['messages']) {
  const results = [];
  if (!node) return results;
  const rule = node['.validate'];
  if (rule !== undefined) {
    const result = evaluate(rule, { newData, data: oldData, auth, now });
    results.push({ path: `/${[...basePath, ...relativePath].join('/')}/.validate`, ok: result === true, result });
  }

  const value = newData.val();
  if (value === null || value === undefined) return results;

  if (Array.isArray(value)) {
    const itemNode = node.$m ?? node.$i;
    if (!itemNode) return results;
    const oldArray = oldData.val();
    value.forEach((item, index) => {
      const newItem = new RuleData(item, newData);
      const oldItem = new RuleData(Array.isArray(oldArray) ? oldArray[index] ?? null : null, oldData);
      results.push(...validateSubtree(itemNode, [...relativePath, String(index)], oldItem, newItem, auth, now, basePath));
    });
    return results;
  }

  if (typeof value !== 'object') return results;
  for (const key of Object.keys(value)) {
    const childNode = node[key] ?? node[Object.keys(node).find(name => name.startsWith('$') && name !== '.write' && name !== '.validate' && name !== '.indexOn')];
    if (!childNode || typeof childNode !== 'object') continue;
    results.push(...validateSubtree(
      childNode,
      [...relativePath, key],
      oldData.child(key),
      newData.child(key),
      auth,
      now,
      basePath
    ));
  }
  return results;
}
