/**
 * FINAL-G02 추가 | 교육 CRM 시트 열·상태 판독 (경계 계층)
 *
 * 원본 시트의 열 이름은 사람이 읽는 문장이라 띄어쓰기·가운뎃점·줄바꿈이 섞입니다.
 * 꼬미 DATA 모듈은 뷰티·리빙 계정에 고정돼 있어 교육 시트를 받을 자리가 없으므로,
 * **모듈을 고치지 않고** 이 계층에서 원본 모양만 읽어 집계합니다.
 *
 * 이 파일에는 시트 ID·URL·제휴사 이름·상태 값 목록이 없습니다.
 * 제휴사는 `affiliates.mjs` 가 시트 값/외부 설정에서 동적으로 찾습니다.
 */

/** 헤더 셀의 줄바꿈·중복 공백을 하나로 접습니다(원본 값은 바꾸지 않음). */
export function foldHeader(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : value;
}

export function foldHeaderRow(row) {
  return Array.isArray(row) ? row.map(foldHeader) : row;
}

export function cellText(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

function has(text, pattern) {
  return pattern.test(text);
}

/**
 * 열 역할 → 헤더 index. 같은 역할에 여러 열이 걸리면 **먼저 나온 열**을 씁니다.
 * `exclude` 는 부분 일치에서 빼야 하는 열(예: 제휴사 vs 제휴 링크)입니다.
 */
function findIndex(headers, includes, exclude = []) {
  for (let index = 0; index < headers.length; index += 1) {
    const name = cellText(headers[index]);
    if (!name) continue;
    if (exclude.some(pattern => has(name, pattern))) continue;
    if (includes.some(pattern => has(name, pattern))) return index;
  }
  return -1;
}

/** 운영가이드가 밝힌 발행 상태 흐름을 단계로 묶습니다. 모르는 값은 버리지 않습니다. */
export const STAGE = Object.freeze({
  PUBLISHED: 'published',
  READY: 'ready',
  REVIEW: 'review',
  IMAGES: 'images',
  DRAFTING: 'drafting',
  MATERIAL: 'material',
  PLANNED: 'planned',
  HELD: 'held',
  UNSPECIFIED: 'unspecified',
  OTHER: 'other'
});

export const STAGE_ORDER = Object.freeze([
  STAGE.PUBLISHED,
  STAGE.READY,
  STAGE.REVIEW,
  STAGE.IMAGES,
  STAGE.DRAFTING,
  STAGE.MATERIAL,
  STAGE.PLANNED,
  STAGE.HELD,
  STAGE.UNSPECIFIED,
  STAGE.OTHER
]);

/** 위에서부터 먼저 맞는 단계가 이깁니다(‘발행준비’가 ‘대기’로 떨어지지 않게). */
const STAGE_RULES = Object.freeze([
  Object.freeze({ stage: STAGE.PUBLISHED, patterns: [/발행\s*완료/, /게시\s*완료/, /^발행됨$/] }),
  Object.freeze({ stage: STAGE.READY, patterns: [/발행\s*준비/, /^예약\s*완료/, /^발행\s*예약$/] }),
  Object.freeze({ stage: STAGE.REVIEW, patterns: [/검수/] }),
  Object.freeze({ stage: STAGE.IMAGES, patterns: [/이미지\s*준비/, /이미지\s*작업/] }),
  Object.freeze({ stage: STAGE.DRAFTING, patterns: [/원고\s*작성/, /작성\s*중/, /^초안/] }),
  Object.freeze({ stage: STAGE.MATERIAL, patterns: [/자료\s*대기/, /경험\s*자료/] }),
  Object.freeze({ stage: STAGE.HELD, patterns: [/보류/, /중단/, /취소/] }),
  Object.freeze({ stage: STAGE.PLANNED, patterns: [/기획/, /예정/, /대기/, /후보/] })
]);

/** 원본 상태 문자열 → 단계. 빈 값은 `unspecified`, 모르는 값은 `other`(원문은 byStatus 에 남음). */
export function stageOf(raw) {
  const value = cellText(raw);
  if (value === '') return STAGE.UNSPECIFIED;
  for (const rule of STAGE_RULES) {
    if (rule.patterns.some(pattern => pattern.test(value))) return rule.stage;
  }
  return STAGE.OTHER;
}

/** 검수 열의 값 → 완료/미완료/빈칸/기타. 판정 어휘를 새로 만들지 않고 원문을 그대로 셉니다. */
export const REVIEW_STATE = Object.freeze({
  DONE: 'done',
  PENDING: 'pending',
  EMPTY: 'empty',
  OTHER: 'other'
});

const DONE_PATTERNS = Object.freeze([/^완료$/, /^검수\s*완료$/, /통과/, /^ok$/i, /^확인(됨)?$/, /^y(es)?$/i, /^o$/i, /✓/]);
const PENDING_PATTERNS = Object.freeze([/^미완료$/, /^미검수$/, /필요/, /대기/, /^x$/i, /^no$/i, /✗/]);

export function reviewStateOf(raw) {
  const value = cellText(raw);
  if (value === '') return REVIEW_STATE.EMPTY;
  if (DONE_PATTERNS.some(pattern => pattern.test(value))) return REVIEW_STATE.DONE;
  if (PENDING_PATTERNS.some(pattern => pattern.test(value))) return REVIEW_STATE.PENDING;
  return REVIEW_STATE.OTHER;
}

/** 콘텐츠관리(원고) 열 역할. 없는 역할은 -1 입니다. */
export function contentRoles(headers) {
  return Object.freeze({
    contentId: findIndex(headers, [/^(콘텐츠|원고)\s*id$/i, /(콘텐츠|원고)\s*id/i]),
    account: findIndex(headers, [/운영\s*계정/, /^블로그/, /블로그\s*\(/, /블로그$/], [/제휴/]),
    affiliate: findIndex(headers, [/제휴사/, /파트너사/, /제휴처/], [/링크/, /url/i, /주소/]),
    campaign: findIndex(headers, [/캠페인\s*id/i, /캠페인/]),
    linkId: findIndex(headers, [/^링크\s*id$/i]),
    status: findIndex(headers, [/발행\s*상태/, /^상태$/]),
    contentType: findIndex(headers, [/콘텐츠\s*유형/, /^유형$/]),
    target: findIndex(headers, [/^타깃$/]),
    publishUrl: findIndex(headers, [/발행\s*url/i]),
    publishPlanDate: findIndex(headers, [/발행\s*예정/]),
    publishActualDate: findIndex(headers, [/실제\s*발행/]),
    updatedAt: findIndex(headers, [/최종\s*수정/]),
    reviewColumns: headers
      .map((name, index) => ({ name: cellText(name), index }))
      .filter(column => column.name !== '' && /검수/.test(column.name))
  });
}

/** 키워드관리 열 역할. */
export function keywordRoles(headers) {
  return Object.freeze({
    account: findIndex(headers, [/운영\s*계정/, /^블로그/, /블로그\s*\(/]),
    contentId: findIndex(headers, [/^(콘텐츠|원고)\s*id$/i, /(콘텐츠|원고)\s*id/i]),
    keywordType: findIndex(headers, [/^구분$/]),
    keyword: findIndex(headers, [/키워드/], [/id/i]),
    priority: findIndex(headers, [/우선순위/]),
    target: findIndex(headers, [/타깃/]),
    validation: findIndex(headers, [/검증\s*상태/])
  });
}

/** 이미지라이브러리 열 역할. */
export function imageRoles(headers) {
  return Object.freeze({
    imageId: findIndex(headers, [/^이미지\s*id$/i]),
    contentId: findIndex(headers, [/^(콘텐츠|원고)\s*id$/i, /(콘텐츠|원고)\s*id/i]),
    imageType: findIndex(headers, [/^구분$/]),
    driveUrl: findIndex(headers, [/drive/i, /url/i]),
    usage: findIndex(headers, [/사용\s*상태/, /^상태$/])
  });
}

/** 운영가이드 열 역할. */
export function guideRoles(headers) {
  return Object.freeze({
    section: findIndex(headers, [/^구분$/, /^항목$/]),
    body: findIndex(headers, [/^내용$/, /설명/])
  });
}

/** 값 배열 → { 구분: 개수 } (빈 값은 `(미기입)`). */
export function countBy(rows, index, { emptyLabel = '(미기입)' } = {}) {
  const counts = {};
  for (const row of rows) {
    const value = cellText(Array.isArray(row) ? row[index] : '');
    const key = value === '' ? emptyLabel : value;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/** 단계 분포를 고정 순서로 채웁니다(0 인 단계도 드러남). */
export function emptyStageCounts() {
  return Object.fromEntries(STAGE_ORDER.map(stage => [stage, 0]));
}

export function addStage(counts, stage) {
  counts[stage] = (counts[stage] ?? 0) + 1;
  return counts;
}
