/**
 * INVESTMENT-CENTER | 주식연구소 인테리어 모델
 *
 * 외부는 기존 숲속 리조트 그대로(건물은 바꾸지 않음). **내부만** 증권사 스타일로 바꿉니다.
 *  - 팔레트: 딥네이비 · 차콜 · 화이트 · 우드 · 그레이 타일 · 간접조명
 *  - 4대 구역: ① 대형 증시 전광판 ② 버핏 트레이딩 데스크 ③ 투자전략 회의 공간 ④ 투자 리서치 자료실
 *  - 오브젝트 9종: ID · 데이터 매핑 · 클릭 이벤트
 *
 * 3D 씬(포로리 `village.html`)은 건드리지 않습니다. 이 모델은 **독립 미리보기와 패널**이 함께 쓰는
 * 계약이며, 3D 쪽에서 같은 ID 로 오브젝트를 찾아 붙일 수 있게 앵커(상대 좌표)를 제공합니다.
 */

export const INTERIOR_VERSION = '1.0.0';
export const INTERIOR_OBJECT_EVENT = 'investment.object.click';

export const ZONE = Object.freeze({
  BIGBOARD: 'bigboard',
  DESK: 'desk',
  STRATEGY: 'strategy',
  RESEARCH: 'research'
});

export const ZONES = Object.freeze([
  Object.freeze({
    id: ZONE.BIGBOARD,
    name: '대형 증시 전광판',
    en: 'Market Board',
    purpose: 'KOSPI · KOSDAQ · NASDAQ · USD-KRW 지수와 등락률, 장 상태, 기준시각',
    anchor: Object.freeze({ x: 0.5, y: 0.72, z: 0.0 })
  }),
  Object.freeze({
    id: ZONE.DESK,
    name: '버핏 트레이딩 데스크',
    en: 'Buffett Trading Desk',
    purpose: '멀티모니터 · 보유 종목 모니터 · 좌석 앵커',
    anchor: Object.freeze({ x: 0.42, y: 0.0, z: 0.46 })
  }),
  Object.freeze({
    id: ZONE.STRATEGY,
    name: '투자전략 회의 공간',
    en: 'Strategy Room',
    purpose: '투자 목표 · 수익률 · 만다라트 투자 KPI 회의',
    anchor: Object.freeze({ x: -0.46, y: 0.0, z: 0.42 })
  }),
  Object.freeze({
    id: ZONE.RESEARCH,
    name: '투자 리서치 자료실',
    en: 'Research Library',
    purpose: '리서치 보고서 · 공시 · 투자 일지',
    anchor: Object.freeze({ x: 0.92, y: 0.0, z: 0.5 })
  })
]);

export const INTERIOR_PALETTE = Object.freeze({
  navy: '#0b1526',
  navyDeep: '#070f1c',
  charcoal: '#1b2028',
  charcoal2: '#262d38',
  white: '#f2f5f9',
  wood: '#8a6440',
  woodDark: '#5c4229',
  tile: '#3a424e',
  tileLight: '#4a5361',
  glass: '#7fb4d8',
  glowBlue: '#3f8fd8',
  glowCyan: '#48c7d8',
  up: '#e2564a',
  down: '#4a7fe2',
  amber: '#d9a35f'
});

/** 9종 오브젝트 — 요구사항 8번의 목록 그대로. */
export const INTERIOR_OBJECTS = Object.freeze([
  Object.freeze({
    id: 'board-kospi',
    label: '코스피 전광판',
    zone: ZONE.BIGBOARD,
    kind: 'board',
    anchor: Object.freeze({ x: -0.27, y: 0.62, z: 0.02 }),
    data: Object.freeze({ domain: 'market.indices', key: 'KOSPI', field: 'value' }),
    view: Object.freeze({ open: 'investment', section: 'market', focus: 'kospi' }),
    requiresApproval: false
  }),
  Object.freeze({
    id: 'board-kosdaq',
    label: '코스닥 전광판',
    zone: ZONE.BIGBOARD,
    kind: 'board',
    anchor: Object.freeze({ x: -0.09, y: 0.62, z: 0.02 }),
    data: Object.freeze({ domain: 'market.indices', key: 'KOSDAQ', field: 'value' }),
    view: Object.freeze({ open: 'investment', section: 'market', focus: 'kosdaq' }),
    requiresApproval: false
  }),
  Object.freeze({
    id: 'board-nasdaq',
    label: '나스닥 전광판',
    zone: ZONE.BIGBOARD,
    kind: 'board',
    anchor: Object.freeze({ x: 0.09, y: 0.62, z: 0.02 }),
    data: Object.freeze({ domain: 'market.indices', key: 'NASDAQ', field: 'value' }),
    view: Object.freeze({ open: 'investment', section: 'market', focus: 'nasdaq' }),
    requiresApproval: false
  }),
  Object.freeze({
    id: 'board-usdkrw',
    label: '원·달러 환율 전광판',
    zone: ZONE.BIGBOARD,
    kind: 'board',
    anchor: Object.freeze({ x: 0.27, y: 0.62, z: 0.02 }),
    data: Object.freeze({ domain: 'market.indices', key: 'USDKRW', field: 'value' }),
    view: Object.freeze({ open: 'investment', section: 'market', focus: 'usdkrw' }),
    requiresApproval: false
  }),
  Object.freeze({
    id: 'monitor-holdings',
    label: '보유 종목 모니터',
    zone: ZONE.DESK,
    kind: 'monitor',
    anchor: Object.freeze({ x: 0.36, y: 0.28, z: 0.44 }),
    data: Object.freeze({ domain: 'holdings.rows', key: 'all', field: 'value' }),
    view: Object.freeze({ open: 'investment', section: 'holdings' }),
    // 개인 보유종목 — 승인 계정만. 아니면 잠금 화면.
    requiresApproval: true
  }),
  Object.freeze({
    id: 'desk-buffett',
    label: '버핏 책상',
    zone: ZONE.DESK,
    kind: 'desk',
    anchor: Object.freeze({ x: 0.5, y: 0.16, z: 0.56 }),
    data: Object.freeze({ domain: 'reports.items', key: 'pre_market', field: 'latest' }),
    view: Object.freeze({ open: 'investment', section: 'reports', focus: 'pre_market' }),
    requiresApproval: false
  }),
  Object.freeze({
    id: 'character-buffett',
    label: '버핏 캐릭터',
    zone: ZONE.DESK,
    kind: 'character',
    anchor: Object.freeze({ x: 0.62, y: 0.1, z: 0.6 }),
    data: Object.freeze({ domain: 'staff', key: 'buffett', field: 'status' }),
    // 버핏은 예약 직원 — 조회·자문만(매매 권한 없음).
    view: Object.freeze({ open: 'staff', staffId: 'buffett' }),
    requiresApproval: false
  }),
  Object.freeze({
    id: 'table-strategy',
    label: '회의 테이블',
    zone: ZONE.STRATEGY,
    kind: 'table',
    anchor: Object.freeze({ x: -0.44, y: 0.12, z: 0.5 }),
    data: Object.freeze({ domain: 'performance', key: 'annualTarget', field: 'rate' }),
    view: Object.freeze({ open: 'investment', section: 'performance' }),
    requiresApproval: false
  }),
  Object.freeze({
    id: 'shelf-research',
    label: '책장',
    zone: ZONE.RESEARCH,
    kind: 'shelf',
    anchor: Object.freeze({ x: 0.88, y: 0.3, z: 0.52 }),
    data: Object.freeze({ domain: 'reports.items', key: 'research', field: 'count' }),
    view: Object.freeze({ open: 'investment', section: 'research' }),
    requiresApproval: false
  })
]);

export const OBJECT_COUNT = INTERIOR_OBJECTS.length;

export function objectById(id) {
  return INTERIOR_OBJECTS.find(object => object.id === id) ?? null;
}

export function objectsByZone(zoneId) {
  return INTERIOR_OBJECTS.filter(object => object.zone === zoneId);
}

/** 오브젝트가 읽는 값 → 화면 표시용(없으면 null 유지). */
export function resolveObjectData(object, context = {}) {
  const { market = null, holdings = null, performance = null, reports = null, staff = null } = context;
  if (!object) return null;
  const { domain, key } = object.data;
  if (domain === 'market.indices') {
    const row = (market?.indices ?? []).find(index => index.ticker === key);
    if (!row) return null;
    return { label: row.label, value: row.value, change: row.change, changeRate: row.changeRate, status: row.status, delay: row.delayLabel, asOf: row.asOf, source: row.source };
  }
  if (domain === 'holdings.rows') {
    if (!holdings || holdings.status !== 'OK') return null;
    return { count: holdings.rows.length, value: holdings.totals.value, pnl: holdings.totals.pnl, rate: holdings.totals.rate };
  }
  if (domain === 'performance') {
    if (!performance) return null;
    return { target: performance.annualTarget?.target ?? null, achieved: performance.annualTarget?.achieved ?? null, rate: performance.annualTarget?.rate ?? null, status: performance.annualTarget?.status ?? 'NOT_CONNECTED' };
  }
  if (domain === 'reports.items') {
    if (!reports) return null;
    const list = reports.list?.({ type: key === 'research' ? null : key, limit: 1 }) ?? [];
    return { count: reports.counts?.().total ?? 0, latest: list[0] ?? null };
  }
  if (domain === 'staff') {
    return staff?.[key] ?? null;
  }
  return null;
}

/**
 * 클릭 이벤트 payload — 3D 쪽과 패널이 같은 형식을 씁니다.
 * 승인 계정이 아니면 보유종목 모니터는 잠금 상태를 돌려줍니다(값 없음).
 */
export function clickPayload(objectId, { approved = false, at = new Date().toISOString() } = {}) {
  const object = objectById(objectId);
  if (!object) return { type: INTERIOR_OBJECT_EVENT, ok: false, reason: 'UNKNOWN_OBJECT', objectId };
  if (object.requiresApproval && !approved) {
    return {
      type: INTERIOR_OBJECT_EVENT,
      ok: false,
      reason: 'APPROVAL_REQUIRED',
      objectId: object.id,
      label: object.label,
      zone: object.zone,
      locked: true,
      at
    };
  }
  return {
    type: INTERIOR_OBJECT_EVENT,
    ok: true,
    objectId: object.id,
    label: object.label,
    zone: object.zone,
    view: { ...object.view },
    data: { ...object.data },
    at
  };
}

/** 3D 씬(포로리)에 넘길 배치표 — 같은 ID 로 오브젝트를 찾게 합니다. */
export function scenePlacement() {
  return {
    version: INTERIOR_VERSION,
    event: INTERIOR_OBJECT_EVENT,
    objects: INTERIOR_OBJECTS.map(object => ({
      id: object.id,
      zone: object.zone,
      anchor: { ...object.anchor },
      label: object.label,
      requiresApproval: object.requiresApproval
    }))
  };
}
