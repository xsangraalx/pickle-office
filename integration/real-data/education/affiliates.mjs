/**
 * FINAL-G02 추가 | 제휴사 동적 인식·그룹핑 (코드 수정 없는 확장)
 *
 * 제휴사 이름은 이 파일에 없습니다. 우선순위대로 **데이터/설정에서** 찾습니다.
 *   1) 시트에 제휴사 열(제휴사·파트너사·제휴처)이 있으면 그 칸 값
 *   2) 없으면 외부 설정 JSON(`education.affiliateRules`)의 열·접두 규칙
 *      예: { "column": "캠페인 ID", "prefix": "SPEAK", "label": "..." }
 *   3) 그래도 없으면 캠페인 ID 접두(‘-’ 앞)를 그룹 키로 씀
 *   4) 아무 단서도 없으면 `미지정`
 *
 * 그래서 새 제휴사는 **시트에 행을 추가**하거나(제휴사 열이 있을 때)
 * **설정에 규칙 한 줄을 추가**하면 되고, 코드는 고치지 않습니다.
 * 설정에 표시 이름이 없으면 시트 원문 값을 그대로 쓰고 `unmapped: true` 로 표시합니다(가짜 이름 금지).
 */

import { cellText, contentRoles } from './columns.mjs';

export const AFFILIATE_SOURCE = Object.freeze({
  COLUMN: 'column',
  RULE: 'rule',
  CAMPAIGN_PREFIX: 'campaign_prefix',
  UNASSIGNED: 'unassigned'
});

export const AFFILIATE_LABEL_SOURCE = Object.freeze({
  SHEET: 'sheet',
  CONFIG: 'config',
  RAW: 'raw',
  NONE: 'none'
});

export const UNASSIGNED_KEY = 'unassigned';
export const UNASSIGNED_LABEL = '미지정';

/** 그룹 키 — 대소문자만 맞추고 원문 표기는 label 로 남깁니다. */
export function affiliateKey(value) {
  const text = cellText(value);
  return text === '' ? UNASSIGNED_KEY : text.toUpperCase();
}

function headerIndexByName(headers, name) {
  const target = cellText(name).toLowerCase();
  if (!target) return -1;
  return headers.findIndex(header => cellText(header).toLowerCase() === target);
}

/** 규칙의 열 지정 — 헤더 이름 또는 역할 별칭(`campaign`·`contentId`·`account`). */
function resolveRuleIndex(headers, roles, column) {
  const viaHeader = headerIndexByName(headers, column);
  if (viaHeader >= 0) return viaHeader;
  const alias = {
    campaign: roles.campaign,
    contentId: roles.contentId,
    account: roles.account,
    linkId: roles.linkId,
    affiliate: roles.affiliate
  };
  return Number.isInteger(alias[column]) ? alias[column] : -1;
}

function campaignPrefix(value) {
  const text = cellText(value);
  if (!text) return '';
  const head = text.split('-')[0].trim();
  return head || text;
}

/**
 * 설정에서 라벨을 찾습니다. 키는 대소문자 무시, 값은 원문 그대로.
 * `affiliateLabels` 객체 하나만 지원합니다(새 구조를 만들지 않음).
 */
function labelFromConfig(config, ...candidates) {
  const labels = config && typeof config.affiliateLabels === 'object' && config.affiliateLabels !== null
    ? config.affiliateLabels
    : {};
  const entries = Object.entries(labels);
  for (const candidate of candidates) {
    const key = cellText(candidate).toLowerCase();
    if (!key) continue;
    for (const [name, label] of entries) {
      if (cellText(name).toLowerCase() === key && cellText(label) !== '') {
        return cellText(label);
      }
    }
  }
  return null;
}

function normalizeRules(config) {
  const rules = Array.isArray(config?.affiliateRules) ? config.affiliateRules : [];
  const normalized = [];
  for (const rule of rules) {
    if (!rule || typeof rule !== 'object') continue;
    const column = cellText(rule.column);
    const prefix = cellText(rule.prefix);
    const equals = cellText(rule.equals);
    if (!column || (!prefix && !equals)) continue;
    normalized.push({
      column,
      prefix: prefix ? prefix.toUpperCase() : null,
      equals: equals ? equals.toUpperCase() : null,
      label: cellText(rule.label) || null
    });
  }
  return normalized;
}

/**
 * 행 배열 → 행별 제휴사 배정 + 그룹 집계.
 *
 * @param {object} input
 * @param {Array} input.headers    헤더 행(접힌 상태)
 * @param {Array<Array>} input.rows 데이터 행
 * @param {object} [input.config]  `education` 설정(제휴사 라벨·규칙)
 * @param {object} [input.roles]   콘텐츠관리 역할(없으면 헤더에서 계산)
 * @returns {{source: string, assignments: Array<{key: string, label: string, source: string, raw: string}>,
 *            groups: Array<{key: string, label: string, labelSource: string, unmapped: boolean, source: string, rows: number[]}>,
 *            issues: Array<{code: string, key: string}>}}
 */
export function resolveAffiliates({ headers, rows, config = null, roles = null }) {
  const headerRow = Array.isArray(headers) ? headers : [];
  const roleMap = roles ?? contentRoles(headerRow);
  const rules = normalizeRules(config);
  const affiliateIndex = roleMap.affiliate;
  const campaignIndex = roleMap.campaign;

  let defaultSource = AFFILIATE_SOURCE.UNASSIGNED;
  if (affiliateIndex >= 0) defaultSource = AFFILIATE_SOURCE.COLUMN;
  else if (rules.length > 0) defaultSource = AFFILIATE_SOURCE.RULE;
  else if (campaignIndex >= 0) defaultSource = AFFILIATE_SOURCE.CAMPAIGN_PREFIX;

  const assignments = [];
  const groups = new Map();
  const issues = [];

  rows.forEach((row, rowIndex) => {
    const line = Array.isArray(row) ? row : [];
    let resolved = null;

    if (affiliateIndex >= 0) {
      const raw = cellText(line[affiliateIndex]);
      if (raw !== '') {
        const configured = labelFromConfig(config, raw);
        resolved = {
          raw,
          label: configured ?? raw,
          source: AFFILIATE_SOURCE.COLUMN,
          labelSource: configured ? AFFILIATE_LABEL_SOURCE.CONFIG : AFFILIATE_LABEL_SOURCE.SHEET
        };
      }
    }

    if (!resolved && rules.length > 0) {
      for (const rule of rules) {
        const index = resolveRuleIndex(headerRow, roleMap, rule.column);
        if (index < 0) continue;
        const raw = cellText(line[index]);
        if (raw === '') continue;
        const upper = raw.toUpperCase();
        const matched = rule.equals !== null ? upper === rule.equals : upper.startsWith(rule.prefix);
        if (!matched) continue;
        const configured = rule.label ?? labelFromConfig(config, raw, campaignPrefix(raw));
        // 그룹 키는 행 값이 아니라 **제휴사를 가리키는 값**(규칙 라벨·접두)입니다.
        const groupRaw = rule.label ?? rule.prefix ?? rule.equals ?? raw;
        resolved = {
          raw: groupRaw,
          label: configured ?? groupRaw,
          source: AFFILIATE_SOURCE.RULE,
          labelSource: configured ? AFFILIATE_LABEL_SOURCE.CONFIG : AFFILIATE_LABEL_SOURCE.RAW
        };
        break;
      }
    }

    if (!resolved && campaignIndex >= 0) {
      const raw = cellText(line[campaignIndex]);
      if (raw !== '') {
        const prefix = campaignPrefix(raw);
        const configured = labelFromConfig(config, prefix, raw);
        resolved = {
          raw: prefix,
          label: configured ?? prefix,
          source: AFFILIATE_SOURCE.CAMPAIGN_PREFIX,
          labelSource: configured ? AFFILIATE_LABEL_SOURCE.CONFIG : AFFILIATE_LABEL_SOURCE.RAW
        };
      }
    }

    if (!resolved) {
      resolved = {
        raw: '',
        label: UNASSIGNED_LABEL,
        source: AFFILIATE_SOURCE.UNASSIGNED,
        labelSource: AFFILIATE_LABEL_SOURCE.NONE
      };
    }

    const key = affiliateKey(resolved.raw);
    const label = resolved.label || UNASSIGNED_LABEL;
    const labelSource = resolved.labelSource ?? AFFILIATE_LABEL_SOURCE.RAW;
    const unmapped = key !== UNASSIGNED_KEY && labelSource === AFFILIATE_LABEL_SOURCE.RAW;

    assignments.push({ key, label, source: resolved.source, raw: resolved.raw });

    const existing = groups.get(key);
    if (existing) {
      existing.rows.push(rowIndex);
      if (!existing.rawValues.includes(resolved.raw)) existing.rawValues.push(resolved.raw);
    } else {
      groups.set(key, {
        key,
        label,
        labelSource,
        unmapped,
        source: resolved.source,
        rawValues: resolved.raw === '' ? [] : [resolved.raw],
        rows: [rowIndex]
      });
    }
  });

  for (const group of groups.values()) {
    if (group.unmapped) issues.push({ code: 'AFFILIATE_LABEL_UNMAPPED', key: group.key });
  }

  return {
    source: defaultSource,
    assignments,
    groups: [...groups.values()],
    issues
  };
}

/** 설정 규칙만으로 한 행의 제휴사를 찾습니다(키워드·이미지 탭 보조용). 없으면 null. */
export function assignByRules({ headers, row, config = null, roles = null }) {
  const headerRow = Array.isArray(headers) ? headers : [];
  const roleMap = roles ?? contentRoles(headerRow);
  const rules = normalizeRules(config);
  const line = Array.isArray(row) ? row : [];
  for (const rule of rules) {
    const index = resolveRuleIndex(headerRow, roleMap, rule.column);
    if (index < 0) continue;
    const raw = cellText(line[index]);
    if (raw === '') continue;
    const upper = raw.toUpperCase();
    const matched = rule.equals !== null ? upper === rule.equals : upper.startsWith(rule.prefix);
    if (!matched) continue;
    const configured = rule.label ?? labelFromConfig(config, raw, campaignPrefix(raw));
    const groupRaw = rule.label ?? rule.prefix ?? rule.equals ?? raw;
    return {
      key: affiliateKey(groupRaw),
      label: configured ?? groupRaw,
      source: AFFILIATE_SOURCE.RULE,
      raw: groupRaw
    };
  }
  return null;
}

/**
 * 콘텐츠 ID → 제휴사 배정. 키워드·이미지처럼 제휴사 열이 없는 탭을
 * 콘텐츠관리와 같은 기준으로 묶기 위해 씁니다(값을 만들지 않고 참조만).
 */
export function affiliateByContentId(contentHeaders, contentRows, config = null, roles = null) {
  const headerRow = Array.isArray(contentHeaders) ? contentHeaders : [];
  const roleMap = roles ?? contentRoles(headerRow);
  const resolved = resolveAffiliates({ headers: headerRow, rows: contentRows, config, roles: roleMap });
  const map = new Map();
  if (roleMap.contentId < 0) return { map, roles: roleMap, resolved };
  contentRows.forEach((row, index) => {
    const id = cellText(Array.isArray(row) ? row[roleMap.contentId] : '');
    if (!id) return;
    const assignment = resolved.assignments[index];
    if (!map.has(id)) map.set(id, assignment);
  });
  return { map, roles: roleMap, resolved };
}
