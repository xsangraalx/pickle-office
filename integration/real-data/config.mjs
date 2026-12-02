/**
 * FINAL-G02 | 읽기 전용 소스 설정 로더
 *
 * 시트 ID·폴더 ID 같은 실제 값은 **환경변수** 또는 **저장소 밖 JSON**
 * (`private-data/real-sources.json`, .gitignore 대상)으로만 들어옵니다.
 * 저장소에는 예시 파일(`sources.example.json`)만 두고, ID 자리에는 `<...>` 를 씁니다.
 *
 * 설정은 "읽을 곳"만 담습니다. 쓰기 권한·토큰·비밀 값은 담지 않습니다.
 */

import fs from 'node:fs';
import path from 'node:path';
import { SHEET_ENV, SHEET_KEYS, REASON } from './catalog.mjs';

const ID_PATTERN = /^[A-Za-z0-9_-]{20,80}$/;

export const DEFAULT_CONFIG_PATH = 'private-data/real-sources.json';

/** Google 문서/시트/폴더 ID 모양인지(공백·URL·따옴표 거부). */
export function isDocumentId(value) {
  return typeof value === 'string' && ID_PATTERN.test(value.trim());
}

const MAX_AFFILIATE_ENTRIES = 50;
const MAX_SETTLEMENTS = 200;
const PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

function shortText(value, max = 60) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim().slice(0, max) : null;
}

/** 예시 파일의 `<...>` 자리표시자는 오류가 아니라 "아직 설정하지 않음" 입니다. */
function isPlaceholder(value) {
  return typeof value === 'string' && /^<[^>]*>$/.test(value.trim());
}

/**
 * 교육 CRM 설정 파싱 — 금액·제휴 ID·할인코드는 이 저장소 밖 JSON 에만 넣습니다.
 * 잘못된 항목은 쓰지 않고 `problems` 에 고정 코드로 남깁니다(조용히 버리지 않음).
 */
export function parseEducationConfig(raw = {}, problems = []) {
  const labels = {};
  if (raw.affiliateLabels && typeof raw.affiliateLabels === 'object' && !Array.isArray(raw.affiliateLabels)) {
    for (const [key, label] of Object.entries(raw.affiliateLabels).slice(0, MAX_AFFILIATE_ENTRIES)) {
      const name = shortText(key, 40);
      const text = shortText(label, 40);
      if (name && text) labels[name] = text;
      else problems.push({ code: 'INVALID_AFFILIATE_LABEL', key: String(key).slice(0, 40) });
    }
  }

  const rules = [];
  if (Array.isArray(raw.affiliateRules)) {
    for (const [index, rule] of raw.affiliateRules.slice(0, MAX_AFFILIATE_ENTRIES).entries()) {
      if (!rule || typeof rule !== 'object') {
        problems.push({ code: 'INVALID_AFFILIATE_RULE', index });
        continue;
      }
      const column = shortText(rule.column, 40);
      const prefix = shortText(rule.prefix, 40);
      const equals = shortText(rule.equals, 40);
      if (!column || (!prefix && !equals)) {
        problems.push({ code: 'INVALID_AFFILIATE_RULE', index });
        continue;
      }
      const entry = { column };
      if (prefix) entry.prefix = prefix;
      if (equals) entry.equals = equals;
      if (shortText(rule.label, 40)) entry.label = shortText(rule.label, 40);
      rules.push(entry);
    }
  }

  const affiliates = [];
  if (Array.isArray(raw.affiliates)) {
    for (const [index, item] of raw.affiliates.slice(0, MAX_AFFILIATE_ENTRIES).entries()) {
      if (!item || typeof item !== 'object') {
        problems.push({ code: 'INVALID_AFFILIATE_ENTRY', index });
        continue;
      }
      if (isPlaceholder(item.key) || isPlaceholder(item.affiliateId) || isPlaceholder(item.discountCode)) {
        continue;
      }
      const key = shortText(item.key, 40);
      const label = shortText(item.label, 40);
      if (!key && !label) {
        problems.push({ code: 'INVALID_AFFILIATE_ENTRY', index });
        continue;
      }
      const unitCommission = Number.isFinite(item.unitCommission) && item.unitCommission >= 0
        ? item.unitCommission
        : null;
      if (item.unitCommission !== undefined && unitCommission === null) {
        problems.push({ code: 'INVALID_AFFILIATE_COMMISSION', index });
      }
      const settlements = [];
      if (Array.isArray(item.settlements)) {
        for (const [settlementIndex, settlement] of item.settlements.slice(0, MAX_SETTLEMENTS).entries()) {
          const period = shortText(settlement?.period, 7);
          const amount = Number.isFinite(settlement?.amount) ? settlement.amount : null;
          if (isPlaceholder(settlement?.period)) continue;
          if (!period || !PERIOD_PATTERN.test(period) || amount === null) {
            problems.push({ code: 'INVALID_AFFILIATE_SETTLEMENT', index, settlementIndex });
            continue;
          }
          settlements.push({
            period,
            amount,
            paidAt: shortText(settlement?.paidAt, 10),
            recordedIn: shortText(settlement?.recordedIn, 20) ?? 'crm'
          });
        }
      }
      affiliates.push({
        key: key ?? label.toUpperCase(),
        label,
        affiliateId: shortText(item.affiliateId, 40),
        discountCode: shortText(item.discountCode, 40),
        unitCommission,
        settlements
      });
    }
  }

  return {
    affiliateLabels: labels,
    affiliateRules: rules,
    affiliates,
    configured: Object.keys(labels).length > 0 || rules.length > 0 || affiliates.length > 0
  };
}

function readJson(filePath) {
  const absolute = path.resolve(filePath);
  if (!fs.existsSync(absolute)) return null;
  try {
    return JSON.parse(fs.readFileSync(absolute, 'utf8'));
  } catch {
    return { __invalid: true };
  }
}

/**
 * 설정 해석 — 환경변수가 파일보다 우선합니다(한 번의 실행만 바꿀 때).
 * @param {object} [options]
 * @param {string} [options.configPath]  JSON 파일 경로(없으면 기본 경로 시도)
 * @param {object} [options.env]         환경변수(테스트용 주입)
 * @param {object} [options.inline]      메모리 설정(테스트용)
 */export function loadSourceConfig({ configPath = DEFAULT_CONFIG_PATH, env = process.env, inline = null } = {}) {
  const file = inline ?? readJson(configPath) ?? {};
  const fileSheets = file && typeof file.sheets === 'object' && file.sheets !== null ? file.sheets : {};
  const fileResources = Array.isArray(file.resources) ? file.resources : [];
  const fileCalendar = file && typeof file.calendar === 'object' && file.calendar !== null ? file.calendar : {};
  const fileLearning = file && typeof file.learning === 'object' && file.learning !== null ? file.learning : {};

  const problems = [];
  if (file.__invalid) problems.push({ code: 'CONFIG_UNREADABLE', path: configPath });

  const sheets = {};
  for (const key of SHEET_KEYS) {
    const fromEnv = env?.[SHEET_ENV[key]];
    const raw = fromEnv !== undefined && fromEnv !== '' ? fromEnv : fileSheets[key];
    if (raw === undefined || raw === null || raw === '') {
      sheets[key] = null;
      continue;
    }
    // 예시 파일의 자리표시자(`<...>`)는 오류가 아니라 "아직 설정하지 않음" 입니다.
    if (typeof raw === 'string' && /^<[^>]*>$/.test(raw.trim())) {
      sheets[key] = null;
      continue;
    }
    if (!isDocumentId(raw)) {
      sheets[key] = null;
      problems.push({ code: 'INVALID_SHEET_ID', key });
      continue;
    }
    sheets[key] = String(raw).trim();
  }

  const calendar = {
    calendarId: typeof fileCalendar.calendarId === 'string' && fileCalendar.calendarId.trim()
      ? fileCalendar.calendarId.trim()
      : 'primary',
    days: Number.isInteger(fileCalendar.days) && fileCalendar.days > 0 && fileCalendar.days <= 62
      ? fileCalendar.days
      : 7,
    enabled: fileCalendar.enabled !== false
  };

  const learning = {
    hubPage: typeof fileLearning.hubPage === 'string' ? fileLearning.hubPage.trim() : null,
    bookSource: typeof fileLearning.bookSource === 'string' ? fileLearning.bookSource.trim() : null
  };

  /**
   * 교육 CRM 설정 — 제휴사 이름·제휴 ID·할인코드·정산 조건은 **저장소 밖 설정**에만 둡니다.
   * 코드에는 제휴사 이름도 금액도 없습니다. 새 제휴사는 이 파일에 한 항목을 더하면 됩니다.
   */
  const fileEducation = file && typeof file.education === 'object' && file.education !== null ? file.education : {};
  const education = parseEducationConfig(fileEducation, problems);

  const resources = [];
  for (const [index, item] of fileResources.entries()) {
    if (!item || typeof item !== 'object') {
      problems.push({ code: 'INVALID_RESOURCE', index });
      continue;
    }
    const provider = String(item.provider ?? '').trim();
    const ref = String(item.ref ?? '').trim();
    if (!['drive', 'docs', 'sheets', 'notion', 'github'].includes(provider) || !ref) {
      problems.push({ code: 'INVALID_RESOURCE', index });
      continue;
    }
    resources.push({
      label: String(item.label ?? '').slice(0, 60),
      provider,
      ref,
      scope: String(item.scope ?? 'hq').slice(0, 20)
    });
  }

  const configured = SHEET_KEYS.filter(key => sheets[key] !== null);

  return Object.freeze({
    sheets: Object.freeze(sheets),
    calendar: Object.freeze(calendar),
    learning: Object.freeze(learning),
    education: Object.freeze(education),
    resources: Object.freeze(resources),
    configuredSheetCount: configured.length,
    problems: Object.freeze(problems)
  });
}

/** 대상별로 설정이 갖춰졌는지 — 없으면 not_connected(시도하지 않음)로 남깁니다. */
export function missingConfigurationFor(targetId, config) {
  const need = {
    blog_automation: ['beauty_blog', 'living_blog'],
    education_blog_automation: ['education_crm'],
    crm_dashboard: ['crm_dashboard', 'beauty_blog', 'living_blog'],
    revenue_overview: ['mandalart'],
    mandalart_2027: ['mandalart'],
    roadmap_kpi: ['mandalart'],
    investment_holdings: ['mandalart']
  }[targetId] ?? [];
  const missing = need.filter(key => !config?.sheets?.[key]);
  return Object.freeze({
    missing,
    reason: missing.length ? REASON.SOURCE_NOT_CONFIGURED : REASON.OK
  });
}
