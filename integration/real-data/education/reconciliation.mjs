/**
 * FINAL-G02 추가 | 교육 제휴 정산 대조 (중복 집계 방지)
 *
 * 교육 CRM 은 **원고 건수**만 셉니다. 실제 판매·수익은 `crm` 소스에서만 집계합니다.
 * 이 파일은 저장소 밖 설정에 적힌 제휴 정산 건(제휴 ID·기간·금액)을
 * 이미 수집한 수익 기록(2026 기록·2027 원장)과 **대조만** 합니다.
 *
 * - 시트·원장에 쓰지 않습니다(읽기 전용). 새 금액을 만들지 않습니다.
 * - 같은 기록을 두 정산 건이 가리키면 `DUPLICATE_RECORD` 로 표시합니다.
 * - 기록에 없으면 `unrecorded`(아직 수익 기록에 없음)로 남기고 0 으로 채우지 않습니다.
 * - 대조 방식은 `period_amount_exact`(같은 기간·같은 금액)입니다. 동명이금이 겹치면 `ambiguous`.
 */

export const RECONCILIATION_VERSION = '1.0.0';
export const RECONCILIATION_STATUS = Object.freeze({
  MATCHED: 'matched',
  UNRECORDED: 'unrecorded',
  AMBIGUOUS: 'ambiguous'
});

export const REVENUE_RECORDED_IN = 'crm';

/** 설정의 제휴 정산 건을 평평한 목록으로 폅니다(금액은 여기서만 다룸). */
export function settlementsFromConfig(educationConfig) {
  const affiliates = Array.isArray(educationConfig?.affiliates) ? educationConfig.affiliates : [];
  const settlements = [];
  for (const affiliate of affiliates) {
    for (const settlement of affiliate?.settlements ?? []) {
      settlements.push({
        affiliateKey: String(affiliate.key ?? affiliate.label ?? '').toUpperCase(),
        affiliateLabel: affiliate.label ?? null,
        affiliateId: affiliate.affiliateId ?? null,
        discountCode: affiliate.discountCode ?? null,
        unitCommission: Number.isFinite(affiliate.unitCommission) ? affiliate.unitCommission : null,
        period: settlement.period,
        amount: settlement.amount,
        paidAt: settlement.paidAt ?? null,
        recordedIn: settlement.recordedIn ?? REVENUE_RECORDED_IN
      });
    }
  }
  return settlements;
}

/**
 * 수익 리포트(브리지 `revenue` payload) → 대조 후보 기록.
 * 2026 기록은 월별 `recordedAmount`, 2027 원장은 `amount` 입니다.
 */
export function revenueRecordsFrom(revenueReport) {
  const records = [];
  const legacy = Array.isArray(revenueReport?.legacy?.records) ? revenueReport.legacy.records : [];
  for (const record of legacy) {
    if (!record?.period || !Number.isFinite(record.recordedAmount)) continue;
    records.push({ period: record.period, amount: record.recordedAmount, source: 'legacy', row: record.row ?? null });
  }
  const ledger = Array.isArray(revenueReport?.ledger?.records) ? revenueReport.ledger.records : [];
  for (const record of ledger) {
    if (!record?.period || !Number.isFinite(record.amount)) continue;
    records.push({ period: record.period, amount: record.amount, source: 'ledger', row: record.row ?? null });
  }
  return records;
}

/** `CRM_제휴성과` 월별 기록 → 대조 후보(발생 수수료 기준). */
export function affiliateRecordsFrom(affiliatePerformance) {
  const rows = Array.isArray(affiliatePerformance?.records) ? affiliatePerformance.records : [];
  return rows
    .filter(record => record?.period && Number.isFinite(record.commission))
    .map(record => ({
      period: record.period,
      amount: record.commission,
      source: 'crm_affiliate',
      row: null,
      affiliateId: record.affiliateId ?? null,
      salesAmount: Number.isFinite(record.salesAmount) ? record.salesAmount : null
    }));
}

/**
 * 정산 건 ↔ 수익 기록 대조.
 *
 * @param {object} input
 * @param {object|null} [input.educationConfig]  설정의 `education`(제휴 정산 포함)
 * @param {object|null} [input.revenueReport]    `buildRevenueReport` 결과
 * @param {object|null} [input.affiliatePerformance]  `CRM_제휴성과` 월별 기록
 * @returns {object} 대조 결과(집계는 하지 않음)
 */
export function reconcileAffiliateRevenue({ educationConfig = null, revenueReport = null, affiliatePerformance = null } = {}) {
  const settlements = settlementsFromConfig(educationConfig);
  const records = [...revenueRecordsFrom(revenueReport), ...affiliateRecordsFrom(affiliatePerformance)];

  const used = new Map();
  const entries = [];
  const issues = [];

  for (const settlement of settlements) {
    // 같은 돈이 수익현황과 제휴성과 두 곳에 보일 수 있습니다(같은 금액의 다른 뷰).
    // 그래서 **출처별로** 후보를 세고, 한 출처에서 정확히 하나면 matched 로 봅니다.
    const bySource = new Map();
    for (const record of records) {
      if (record.period !== settlement.period || record.amount !== settlement.amount) continue;
      if (!bySource.has(record.source)) bySource.set(record.source, []);
      bySource.get(record.source).push(record);
    }

    const single = [...bySource.entries()].find(([, list]) => list.length === 1) ?? null;
    const ambiguousSource = [...bySource.entries()].find(([, list]) => list.length > 1) ?? null;

    let status = RECONCILIATION_STATUS.UNRECORDED;
    let matchedSource = null;
    let candidateCount = 0;
    for (const list of bySource.values()) candidateCount += list.length;

    if (single) {
      status = RECONCILIATION_STATUS.MATCHED;
      matchedSource = single[0];
      const record = single[1][0];
      const key = `${record.source}|${record.row ?? ''}|${record.period}|${record.amount}`;
      if (used.has(key)) {
        issues.push({ code: 'DUPLICATE_RECORD', affiliateKey: settlement.affiliateKey, period: settlement.period });
        status = RECONCILIATION_STATUS.AMBIGUOUS;
      } else {
        used.set(key, settlement.affiliateKey);
      }
    } else if (ambiguousSource) {
      status = RECONCILIATION_STATUS.AMBIGUOUS;
    }

    entries.push({
      affiliateKey: settlement.affiliateKey,
      affiliateId: settlement.affiliateId,
      period: settlement.period,
      status,
      matchedSource,
      candidateCount,
      amount: settlement.amount,
      recordedIn: settlement.recordedIn,
      countedInEducation: false
    });
  }

  const count = status => entries.filter(entry => entry.status === status).length;

  return {
    version: RECONCILIATION_VERSION,
    source: 'private_config',
    revenueSource: REVENUE_RECORDED_IN,
    countedInEducation: false,
    method: 'period_amount_exact',
    totalSettlements: entries.length,
    matched: count(RECONCILIATION_STATUS.MATCHED),
    unrecorded: count(RECONCILIATION_STATUS.UNRECORDED),
    ambiguous: count(RECONCILIATION_STATUS.AMBIGUOUS),
    duplicateCount: issues.filter(issue => issue.code === 'DUPLICATE_RECORD').length,
    unitCommissions: (Array.isArray(educationConfig?.affiliates) ? educationConfig.affiliates : [])
      .filter(affiliate => Number.isFinite(affiliate?.unitCommission))
      .map(affiliate => ({
        affiliateKey: String(affiliate.key ?? affiliate.label ?? '').toUpperCase(),
        affiliateId: affiliate.affiliateId ?? null,
        unitCommission: affiliate.unitCommission,
        countedInEducation: false
      })),
    entries,
    issues
  };
}
