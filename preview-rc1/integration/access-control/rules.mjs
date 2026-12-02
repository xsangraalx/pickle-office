/**
 * VILLAGE-ACCESS-CONTROL-FINAL | Realtime Database 규칙 **조각**(제안)
 *
 * 이 모듈은 규칙을 **적용하지 않습니다.** 콘솔에 넣을 조각을 데이터로 들고, 안전한 병합·검증만 합니다.
 *
 *  - `VILLAGE_RULES_FRAGMENT` — 이 과업에서 새로 필요한 `/village` 노드.
 *  - `PRIVATE_RULES_FRAGMENT` — 개인 전용 `/private` 노드. **`integration/auth/rules.proposal.json` 이 정본**이며
 *    여기서 복제하지 않고 같은 값을 가져옵니다(두 곳이 갈라지는 사고 방지).
 *  - `composeFragment()` — 두 조각을 합친 것(충돌하면 예외).
 *  - `mergeRulesFragment(current, fragment)` — 현재 규칙 JSON 에 **키를 덮어쓰지 않고** 추가.
 *  - `collectPlaceholders()` / `validateFragment()` — `<ALLOWED_EMAIL_n>`·`<OWNER_UID>` 자리, 열린 규칙(`true`) 없음 확인.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** JSON 사본(사람이 읽는 정본)과 코드가 갈라지지 않도록 같은 파일을 읽습니다. Node 전용 경로입니다. */
export function readVillageRulesProposal() {
  return JSON.parse(fs.readFileSync(path.join(here, 'rules/village-rules.proposal.json'), 'utf8'));
}

const ALLOWLIST_EXPR = "auth != null && auth.token.email_verified === true && (auth.token.email === '<ALLOWED_EMAIL_1>' || auth.token.email === '<ALLOWED_EMAIL_2>' || auth.token.email === '<ALLOWED_EMAIL_3>')";

/** `/village` — 허용 계정만 읽기, 쓰기는 워커(서비스 계정)만. */
export const VILLAGE_RULES_FRAGMENT = Object.freeze({
  village: Object.freeze({
    '.read': ALLOWLIST_EXPR,
    '.write': false,
    design: Object.freeze({ '.read': ALLOWLIST_EXPR, '.write': false }),
    meta: Object.freeze({ '.read': ALLOWLIST_EXPR, '.write': false })
  })
});

/** `/private` — 소유자 UID 만 읽기, 쓰기 금지(워커만). 정본은 `integration/auth/rules.proposal.json`. */
export function readPrivateRulesProposal() {
  const file = path.resolve(here, '../auth/rules.proposal.json');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** JSON 사본과 코드 상수가 같은지(문서·코드 불일치 방지). */
export function ruleFragmentsMatchJson() {
  const json = readVillageRulesProposal();
  const compare = (a, b) => JSON.stringify(sortDeep(a)) === JSON.stringify(sortDeep(b));
  return compare(json.village, VILLAGE_RULES_FRAGMENT.village);
}

function sortDeep(value) {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value && typeof value === 'object') {
    return Object.keys(value).sort().reduce((acc, key) => { acc[key] = sortDeep(value[key]); return acc; }, {});
  }
  return value;
}

/** 키 충돌을 허용하지 않는 깊은 병합 — 규칙은 덮어쓰면 조용히 열린다. */
export function mergeRulesFragment(current, fragment, trail = 'rules') {
  if (!fragment || typeof fragment !== 'object') throw new Error('INVALID_FRAGMENT');
  const base = current && typeof current === 'object' ? { ...current } : {};
  for (const [key, value] of Object.entries(fragment)) {
    if (key.startsWith('_')) continue;
    const here = `${trail}.${key}`;
    if (Object.hasOwn(base, key)) {
      if (value && typeof value === 'object' && base[key] && typeof base[key] === 'object') {
        base[key] = mergeRulesFragment(base[key], value, here);
        continue;
      }
      if (JSON.stringify(base[key]) !== JSON.stringify(value)) {
        throw new Error(`RULE_CONFLICT:${here}`);
      }
      continue;
    }
    base[key] = value && typeof value === 'object' ? mergeRulesFragment({}, value, here) : value;
  }
  return base;
}

/** 두 조각을 합칩니다(같은 키가 다르면 예외). */
export function composeFragment() {
  const privateProposal = readPrivateRulesProposal();
  if (!privateProposal || !privateProposal.private) throw new Error('PRIVATE_FRAGMENT_MISSING');
  return mergeRulesFragment(
    mergeRulesFragment({}, VILLAGE_RULES_FRAGMENT),
    { private: privateProposal.private }
  );
}

const PLACEHOLDER = /<[A-Z0-9_]+>/g;

export function collectPlaceholders(fragment) {
  const found = new Set();
  const walk = (node) => {
    if (typeof node === 'string') {
      const matches = node.match(PLACEHOLDER);
      if (matches) matches.forEach((item) => found.add(item));
      return;
    }
    if (node && typeof node === 'object') Object.values(node).forEach(walk);
  };
  walk(fragment);
  return Object.freeze([...found].sort());
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const JWT = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/;

/**
 * 조각 검증 — 공개 저장소에 넣어도 되는지, 열린 규칙이 없는지, 자리표시자가 남았는지.
 */
export function validateFragment(fragment) {
  const problems = [];
  const rules = [];
  const walk = (node, trail) => {
    if (node === null || typeof node === 'boolean') {
      if (node === true && /\.(read|write)$/.test(trail)) rules.push({ trail, value: 'true' });
      return;
    }
    if (typeof node === 'string') {
      if (node === 'true') rules.push({ trail, value: 'true' });
      if (EMAIL.test(node)) problems.push({ trail, code: 'EMAIL_LITERAL' });
      if (JWT.test(node)) problems.push({ trail, code: 'TOKEN_LITERAL' });
      if (/^[A-Za-z0-9]{28}$/.test(node)) problems.push({ trail, code: 'UID_LITERAL' });
      return;
    }
    if (typeof node === 'object') {
      for (const [key, value] of Object.entries(node)) walk(value, `${trail}.${key}`);
    }
  };
  for (const [key, value] of Object.entries(fragment || {})) {
    if (key.startsWith('_')) continue;
    walk(value, key);
  }
  const placeholders = collectPlaceholders(fragment);
  return Object.freeze({
    ok: problems.length === 0 && rules.length === 0,
    problems,
    openRules: rules,
    placeholders,
    hasOwnerPlaceholder: placeholders.includes('<OWNER_UID>'),
    hasEmailPlaceholders: placeholders.filter((item) => item.startsWith('<ALLOWED_EMAIL_')).length === 3
  });
}
