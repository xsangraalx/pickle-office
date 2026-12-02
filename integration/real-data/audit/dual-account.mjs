/**
 * FINAL-G02-R1 | A6 — 생활건강 계정과 리빙 계정의 데이터 소스 관계
 *
 * 확인해야 하는 것: 생활건강 블로그가 **리빙과 같은 시트/탭**인가, **별도 시트**인가.
 * 답이 "같은 시트의 다른 계정"이면 별도 데이터 소스로 등록해서는 안 됩니다(같은 표를 두 번 읽음).
 *
 * 2026-12-02 실측(리빙 자동화 시트):
 *  - 탭 `블로그설정` 2~3행에 `리빙`, `생활건강` 두 블로그가 같은 규칙 표로 정의됨
 *  - 탭 `콘텐츠관리`의 `블로그` 열 값이 `리빙` / `생활건강` 두 가지
 *  → **같은 스프레드시트, 같은 탭, 다른 블로그 계정**입니다. 별도 시트 등록 = 중복.
 *
 * 이 모듈은 그 판정을 설정·실측 라벨만으로 계산합니다(값 없음).
 */

export const SPLIT_VERSION = '1.0.0';

/**
 * @param {object} input
 * @param {string} input.sheetKey            이 시트를 가리키는 설정 키(예: living_blog)
 * @param {string|null} input.spreadsheetId  그 키의 시트 ID
 * @param {Record<string, number>} input.labels  원본 `블로그` 열 값별 행 수
 * @param {string[]} input.configuredLabels   이 시트에서 DATA-03 계정으로 쓰는 라벨
 * @param {Record<string, string|null>} [input.registeredSheets] 설정 키 → 시트 ID 전체
 */
export function checkAccountSplit({
  sheetKey,
  spreadsheetId = null,
  labels = {},
  configuredLabels = [],
  registeredSheets = {}
} = {}) {
  const labelNames = Object.keys(labels).filter(name => name !== '' && name !== '(빈칸)');
  const configured = new Set(configuredLabels);
  const unconfigured = labelNames.filter(name => !configured.has(name));
  const excludedRows = unconfigured.reduce((sum, name) => sum + (labels[name] ?? 0), 0);

  // 같은 시트 ID를 가리키는 다른 설정 키가 있으면 중복 등록입니다.
  const duplicates = Object.entries(registeredSheets)
    .filter(([key, id]) => key !== sheetKey && spreadsheetId && id === spreadsheetId)
    .map(([key]) => key);

  const verdict = labelNames.length > 1 ? 'SHARED_SHEET_MULTI_ACCOUNT' : 'SINGLE_ACCOUNT';

  return Object.freeze({
    splitVersion: SPLIT_VERSION,
    sheetKey,
    verdict,
    sameSheet: labelNames.length > 1,
    labels: { ...labels },
    accountCount: labelNames.length,
    configuredLabels: [...configured],
    unconfiguredLabels: unconfigured,
    excludedRows,
    duplicateRegistrations: duplicates,
    duplicateRisk: duplicates.length > 0,
    actions: [
      ...(duplicates.length > 0 ? [{ code: 'DUPLICATE_SHEET_REGISTRATION', keys: duplicates }] : []),
      ...(unconfigured.length > 0
        ? [{ code: 'ACCOUNT_NOT_IN_DATA03', labels: unconfigured, rows: excludedRows, note: 'DATA-03 계정 추가는 꼬미 모듈 변경이므로 이 브랜치에서 하지 않습니다.' }]
        : []),
      { code: 'DO_NOT_REGISTER_AS_SEPARATE_SOURCE', note: '같은 시트를 다른 키로 또 등록하면 쿼터만 두 배로 쓰고 중복 집계 위험이 생깁니다.' }
    ],
    note: '생활건강은 리빙 자동화 시트의 같은 `콘텐츠관리` 탭 안에서 `블로그` 열로만 구분되는 별도 계정입니다.'
  });
}

/** 결과 → 값 없는 요약. */
export function summarizeAccountSplit(result) {
  return {
    verdict: result.verdict,
    accountCount: result.accountCount,
    configuredLabels: result.configuredLabels,
    unconfiguredLabels: result.unconfiguredLabels,
    excludedRows: result.excludedRows,
    duplicateRegistrations: result.duplicateRegistrations,
    actions: result.actions.map(action => action.code)
  };
}
