/**
 * 📦 포니크 사업관 — 읽기 전용 뷰 모델 (2026-12-07)
 *
 * 원칙
 *  · 원본은 구글 시트 `[소싱] 마그네틱속눈썹` 하나다. 이 모듈은 그 시트에서 뽑은
 *    **공개 가능한 요약 스냅샷(JSON)** 만 받는다. 시트 ID·단가·잔금·운송장·수취인·
 *    계정 정보는 스냅샷에 들어오지 않으며, 들어오면 validatePublicSnapshot 이 거부한다.
 *  · 값이 없으면 0 이 아니라 `미연동`(또는 `확인 필요`)이다. 스냅샷을 못 읽으면
 *    `연동 오류`다. 0 은 "실제로 0으로 확인된 값"(예: 3PL 입고·검수 0개)에만 쓴다.
 *  · **이동 중 물량을 재고로 세지 않는다.** 재고(onHand)는 `receivedQty - soldQty`
 *    로만 계산하고, 배대지에서 출고돼 아직 3PL 검수 전인 물량은 `inTransit` 으로
 *    따로 표시한다.
 *  · 스냅샷 기준 시각(observedAt)·원본 수정 시각(sourceUpdatedAt)을 화면까지 넘겨
 *    "언제 값인지"를 숨기지 않는다.
 *
 * 화면 연결 지점
 *  · village.html `buildingKpiSection()` 의 `case 'poniq'` → `view.kpis`
 *  · village.html `dataSection()` 의 hold 분기 → `view.connection`
 *  · 5탭(요약·업무·제품·비용·문서) 중 공개 가능한 것은 요약·업무(마감)·제품뿐이고
 *    비용·문서는 `/private` 전용이다.
 */

/** 출시·운영 5단계 (기획 v2 §3-2 고정 순서). */
export const STAGES = Object.freeze([
  Object.freeze({ id: 'order', label: '발주·생산' }),
  Object.freeze({ id: 'import', label: '배대지·수입' }),
  Object.freeze({ id: 'threepl', label: '3PL' }),
  Object.freeze({ id: 'listing', label: '상세페이지·등록' }),
  Object.freeze({ id: 'sales', label: '판매·리뷰' })
]);

/** 공개 스냅샷에 절대 들어오면 안 되는 키(대소문자 무시, 부분 일치). */
export const FORBIDDEN_KEY_PATTERNS = Object.freeze([
  'sheetid', 'spreadsheetid', 'unitprice', 'cost', 'margin', 'balance',
  'trackingno', 'recipient', 'owneremail', 'phone', 'account', 'token'
]);

/** 필드 계약표 — 화면에 쓰는 모든 값의 출처·조회 가능 여부·갱신·표시를 한 곳에 둔다. */
export const FIELD_SPEC = Object.freeze([
  {
    field: 'products[].model',
    source: '[소싱] 마그네틱속눈썹 · 탭 `4. 제품 확정` A4:A7',
    availability: 'PASS (Sheets 읽기, 2026-12-07 16:52 KST)',
    refreshedAt: '2026-12-06 10:59 KST (시트 수정 시각)',
    display: 'CT10-2 · CT10-6 · CT10-7 · CT10-9',
    state: '연동'
  },
  {
    field: 'products[].orderedQty',
    source: '탭 `5. 마진 계산` B14:B17 · 탭 `1. 진행현황` 48행',
    availability: 'PASS',
    refreshedAt: '2026-12-06',
    display: '각 500개 · 합계 2,000개',
    state: '연동'
  },
  {
    field: 'products[].producedQty',
    source: '탭 `1. 진행현황` 48행(배대지 출고완료) → 양산 완료로 확인',
    availability: 'PASS (직접 표기는 없고 출고로 확인)',
    refreshedAt: '2026-12-06',
    display: '2,000개',
    state: '연동(추론)'
  },
  {
    field: 'products[].forwarderOutQty / departedAt',
    source: '탭 `1. 진행현황` 40·43·48행 (운송장·수취인은 비공개)',
    availability: 'PASS (비공개 원문)',
    refreshedAt: '2026-12-06',
    display: '12-06 배대지 출고 · 10박스 127kg · 입항 미확정',
    state: '연동 · 운송장/수취인 공개 제외'
  },
  {
    field: 'products[].receivedQty (3PL 입고·검수)',
    source: '3PL 업체 WMS — 시트에 입고 기록 없음',
    availability: '미연동 (WMS/입고 기록 접근 없음)',
    refreshedAt: '—',
    display: '입고 전 (0개)',
    state: '차단: 입고 전이므로 0이 맞고, 이후 WMS 연동 필요'
  },
  {
    field: 'products[].soldQty',
    source: '네이버 스마트스토어 판매·정산',
    availability: '미연동',
    refreshedAt: '—',
    display: '판매 기록 없음',
    state: '차단: 판매 채널 연동 없음'
  },
  {
    field: 'kpis.sales',
    source: '판매·정산(스마트스토어/브랜드커넥트)',
    availability: '미연동',
    refreshedAt: '—',
    display: '미연동',
    state: '차단 (0원으로 채우지 않음)'
  },
  {
    field: 'kpis.order',
    source: '탭 `5. 마진 계산` B14:B17 + 탭 `1. 진행현황` 42·48행',
    availability: 'PASS',
    refreshedAt: '2026-12-06',
    display: '속눈썹 2,000 · 뷰러 2,000 (분리 표기)',
    state: '연동 · 합계 4,000개 단일 표기 금지'
  },
  {
    field: 'kpis.launchProgress',
    source: '5단계 진행 상태에서 계산(고정값 아님)',
    availability: 'PASS (계산값)',
    refreshedAt: '2026-12-07',
    display: '20% (1/5 완료 · 배대지·수입 진행 중)',
    state: '연동'
  },
  {
    field: 'kpis.stock',
    source: 'receivedQty - soldQty (3PL 검수 기준)',
    availability: 'PASS (입고 전이라 0으로 확인)',
    refreshedAt: '2026-12-07',
    display: '0개 · 이동 중 2,000개 · 입고 예정 2,000개(뷰러)',
    state: '연동 · 이동 중 물량은 재고 아님'
  },
  {
    field: 'private.cost / balance',
    source: '탭 `5. 마진 계산` (총 18,260위안·계약금 7,968·잔금 10,292)',
    availability: 'PASS (비공개)',
    refreshedAt: '2026-12-06',
    display: '비공개 — 공개 화면에는 금액 없이 `잔금 미납` 상태만',
    state: '/private 전용'
  },
  {
    field: 'tasks[] (업무 탭)',
    source: '탭 `1. 진행현황` 결정 로그(마감·담당 열 없음)',
    availability: '부분 — 마감일·담당 체계 없음',
    refreshedAt: '2026-12-06',
    display: '상세페이지 1차 수정 마감 12-08(화)만 마감으로 사용',
    state: '일부 연동 · 나머지는 확인 필요'
  }
]);

const STALE_HOURS_DEFAULT = 24;

function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function walkKeys(value, out) {
  if (Array.isArray(value)) {
    value.forEach(v => walkKeys(v, out));
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      out.push(k);
      walkKeys(v, out);
    }
  }
}

/** 공개 스냅샷 검증 — 금지 키가 하나라도 있으면 통과시키지 않는다. */
export function validatePublicSnapshot(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: ['snapshot must be an object'] };
  }
  const errors = [];
  if (raw.schemaVersion !== 'poniq-public-1.0') errors.push('schemaVersion must be poniq-public-1.0');
  if (!Array.isArray(raw.products)) errors.push('products[] required');
  if (!raw.observedAt) errors.push('observedAt required');
  if (!raw.source || typeof raw.source !== 'object') errors.push('source{} required');

  const keys = [];
  walkKeys(raw, keys);
  const lowered = keys.map(k => k.toLowerCase());
  for (const pattern of FORBIDDEN_KEY_PATTERNS) {
    if (lowered.some(k => k.includes(pattern))) errors.push(`forbidden key: ${pattern}`);
  }
  return { ok: errors.length === 0, errors };
}

function unknownProductState(p) {
  return [
    !isNum(p.orderedQty),
    !isNum(p.producedQty),
    !isNum(p.forwarderOutQty),
    !isNum(p.receivedQty)
  ].some(Boolean);
}

/**
 * 제품 하나의 단계·재고·다음 행동을 계산한다.
 * 값이 없는 단계는 건너뛰지 않고 `확인 필요`로 남긴다.
 */
export function deriveProduct(p) {
  const ordered = isNum(p.orderedQty) ? p.orderedQty : null;
  const produced = isNum(p.producedQty) ? p.producedQty : null;
  const forwarderOut = isNum(p.forwarderOutQty) ? p.forwarderOutQty : null;
  const received = isNum(p.receivedQty) ? p.receivedQty : null;
  const sold = isNum(p.soldQty) ? p.soldQty : null;

  const soldKnown = isNum(sold);
  const onHand = (isNum(received) && soldKnown) ? received - sold : null;
  const inTransit = (isNum(forwarderOut) && isNum(received)) ? Math.max(0, forwarderOut - received) : null;

  const step1 = ordered != null && ordered > 0 && produced != null && produced > 0;
  const step2 = step1 && received != null && received > 0;
  const step3 = step2;
  const step4 = Boolean(p.listing && p.listing.registered === true);
  const step5 = soldKnown && sold > 0;
  const done = [step1, step2, step3, step4, step5];
  const completed = done.filter(Boolean).length;

  let stageIndex = done.findIndex(v => !v);
  if (stageIndex === -1) stageIndex = STAGES.length - 1;
  const stage = STAGES[stageIndex];
  const stageState = done[stageIndex] ? 'done' : (stageIndex === completed ? 'active' : 'pending');

  let nextAction;
  if (stage.id === 'order' && ordered == null) nextAction = '발주 수량 확인';
  else if (stage.id === 'order') nextAction = '양산 완료 여부 확인';
  else if (stage.id === 'import') nextAction = '입항·통관 확인 후 3PL 입고 1영업일 전 사전통지';
  else if (stage.id === 'threepl') nextAction = '3PL 입고·검수 확인(WMS)';
  else if (stage.id === 'listing') nextAction = '상세페이지 등록 상태 확인';
  else nextAction = '판매·리뷰 기록 연결';

  return {
    id: p.id || p.model,
    model: p.model,
    name: p.name || p.model,
    track: p.track === 'gift' ? 'gift' : 'launch',
    quantities: { ordered, produced, forwarderOut, received, sold, onHand, inTransit },
    stockLabel: stockLabelOf({ received, sold, onHand, inTransit, forwarderOut }),
    stage: { index: stageIndex, id: stage.id, label: stage.label, state: stageState, completedSteps: completed, totalSteps: STAGES.length },
    nextAction,
    needsCheck: unknownProductState(p)
  };
}

function stockLabelOf({ received, sold, onHand, inTransit, forwarderOut }) {
  if (received == null) return '입고 확인 미연동';
  if (!isNum(sold)) return `입고 ${received.toLocaleString('ko-KR')}개 · 판매 기록 미연동`;
  const parts = [`입고 재고 ${onHand.toLocaleString('ko-KR')}개`];
  if (isNum(inTransit) && inTransit > 0) parts.push(`이동 중 ${inTransit.toLocaleString('ko-KR')}개`);
  if (forwarderOut === 0 && received === 0) parts.push('배대지 미도착');
  return parts.join(' · ');
}

function kpi(label, value, status, note) {
  return { label, value, status, note: note || null };
}

const KPI_NONE = '미연동';
const KPI_ERROR = '연동 오류';

/**
 * 스냅샷 → 포니크 사업관 화면 모델.
 * @param {object|null} raw 공개 스냅샷 (없으면 미연동)
 * @param {{now?: Date|number|string, staleAfterHours?: number, error?: boolean}} [opts]
 */
export function buildPoniqView(raw, opts = {}) {
  const now = opts.now ? new Date(opts.now) : new Date();
  const staleAfterHours = isNum(opts.staleAfterHours) ? opts.staleAfterHours : STALE_HOURS_DEFAULT;

  if (opts.error) {
    return emptyView('error', KPI_ERROR, now);
  }
  if (!raw) {
    return emptyView('not_connected', KPI_NONE, now);
  }
  const check = validatePublicSnapshot(raw);
  if (!check.ok) {
    return { ...emptyView('error', KPI_ERROR, now), errors: check.errors };
  }

  const products = raw.products.map(deriveProduct);
  const launch = products.filter(p => p.track === 'launch');
  const gift = products.filter(p => p.track === 'gift');

  const sum = (arr, pick) => arr.reduce((acc, p) => acc + (pick(p.quantities) || 0), 0);
  const orderedLash = sum(launch, q => q.ordered);
  const orderedGift = sum(gift, q => q.ordered);
  const onHandKnown = products.every(p => p.quantities.onHand != null);
  const onHand = onHandKnown ? products.reduce((a, p) => a + p.quantities.onHand, 0) : null;
  const inTransit = products.every(p => p.quantities.inTransit != null)
    ? products.reduce((a, p) => a + p.quantities.inTransit, 0)
    : null;

  const progressSteps = launch.length
    ? Math.min(...launch.map(p => p.stage.completedSteps))
    : null;
  const progress = progressSteps == null ? null : Math.round((progressSteps / STAGES.length) * 100);

  const kpis = {
    // 판매·정산 원본이 연결되지 않았다. 0원으로 채우지 않는다.
    sales: kpi('매출', KPI_NONE, 'not_connected', '판매·정산 원본 미연동'),
    stock: onHand == null
      ? kpi('재고', KPI_NONE, 'not_connected', '입고·판매 수량 확인 필요')
      : kpi(
        '재고',
        `${onHand.toLocaleString('ko-KR')}개`,
        'connected',
        `3PL 입고·검수 기준${inTransit ? ` · 이동 중 ${inTransit.toLocaleString('ko-KR')}개(재고 아님)` : ''}`
      ),
    launchProgress: progress == null
      ? kpi('런칭 진행률', KPI_NONE, 'not_connected', '제품 단계 확인 필요')
      : kpi('런칭 진행률', `${progress}%`, 'connected', `${progressSteps}/${STAGES.length}단계 완료`),
    // 주문은 제품군별로 나눠 적는다. 4,000개 단일 표기는 과거 오기(픽서 합산)와 같은 실수다.
    order: orderedLash == null && orderedGift == null
      ? kpi('발주', KPI_NONE, 'not_connected', null)
      : kpi(
        '발주',
        [
          orderedLash != null ? `속눈썹 ${orderedLash.toLocaleString('ko-KR')}` : null,
          orderedGift != null ? `뷰러 ${orderedGift.toLocaleString('ko-KR')}` : null
        ].filter(Boolean).join(' · '),
        'connected',
        '제품군별 분리 표기'
      )
  };

  const observedAt = raw.observedAt;
  const ageHours = (now.getTime() - new Date(observedAt).getTime()) / 36e5;
  const freshness = !Number.isFinite(ageHours) ? 'unknown' : ageHours > staleAfterHours ? 'stale' : 'fresh';

  return {
    status: 'connected',
    connection: {
      state: 'partial',
      label: '부분 연결',
      detail: '구글 시트 요약 연동 · 판매·WMS 미연동',
      freshness,
      freshnessLabel: freshness === 'fresh' ? '최신' : freshness === 'stale' ? '오래됨' : '확인 불가',
      observedAt,
      sourceUpdatedAt: raw.source && raw.source.updatedAt ? raw.source.updatedAt : null,
      ageHours: Number.isFinite(ageHours) ? Math.round(ageHours * 10) / 10 : null
    },
    kpis,
    products,
    stages: STAGES.map((s, i) => ({
      id: s.id,
      label: s.label,
      state: launch.length && launch[0].stage.index === i
        ? launch[0].stage.state
        : (launch.length && launch[0].stage.index > i ? 'done' : 'pending')
    })),
    // 업무 탭: 원본 시트에 담당·마감 체계가 없어 마감일이 적힌 항목만 노출한다.
    tasks: Array.isArray(raw.tasks) ? raw.tasks.map(t => ({ ...t })) : [],
    notes: Array.isArray(raw.notes) ? raw.notes.slice() : []
  };
}

function emptyView(status, label, now) {
  const mk = k => kpi(k, label, status, null);
  return {
    status,
    connection: {
      state: status === 'error' ? 'error' : 'not_connected',
      label: status === 'error' ? '연동 오류' : '미연결',
      detail: status === 'error'
        ? '요약 스냅샷을 읽지 못했습니다. 값은 표시하지 않습니다.'
        : '포니크 요약 스냅샷이 아직 연결되지 않았습니다.',
      freshness: 'not_connected',
      freshnessLabel: '미연결',
      observedAt: null,
      sourceUpdatedAt: null,
      ageHours: null,
      checkedAt: now.toISOString()
    },
    kpis: { sales: mk('매출'), stock: mk('재고'), launchProgress: mk('런칭 진행률'), order: mk('발주') },
    products: [],
    stages: STAGES.map(s => ({ id: s.id, label: s.label, state: 'pending' })),
    tasks: [],
    notes: []
  };
}
