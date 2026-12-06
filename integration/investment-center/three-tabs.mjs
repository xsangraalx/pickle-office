/**
 * INVESTMENT-CENTER v3.2 | 3탭 화면 모델 (§3)
 *
 * 첫 화면을 **모바일 3초 판단형 3탭**으로 만듭니다.
 *   [내 종목]   상단 3지표(총 평가액 · 오늘 손익 · 실현손익) + `오늘 볼 것` 배너
 *              + 종목별 3줄 카드(① 오늘 움직인 이유 ② 내 평단 위치 ③ 다음 체크 일정) + `+ 거래 기록`
 *   [단타 후보] [당일 단타 | 1주 스윙] 토글 + 기준선·안전장치 안내 + `주문 기능 없음`
 *   [공시·뉴스] 보유·관심 종목 타임라인 + 뱃지(공시/수급/업황)
 *
 * 이 파일은 **DOM 을 만지지 않습니다.** 값만 만들고, 그리기는 `ui/mount.mjs` 가 합니다.
 * 그래서 이 모델은 node 테스트에서 그대로 검증됩니다.
 *
 * 원칙: 값이 없으면 `null` 과 이유를 함께 둡니다(0·추정 문장으로 채우지 않음).
 */

import { MODE, MODE_META, normalizeMode, screenByMode, ORDER_NOTICE } from './modes.mjs';
import { DELAY } from './v32/feeds.mjs';

export const TAB = Object.freeze({ HOLDINGS: 'holdings', SWING: 'swing', FEED: 'feed' });

export const TABS = Object.freeze([
  Object.freeze({ id: TAB.HOLDINGS, label: '내 종목', hint: '보유·평단·실현손익' }),
  Object.freeze({ id: TAB.SWING, label: '단타 후보', hint: '당일 단타·1주 스윙' }),
  Object.freeze({ id: TAB.FEED, label: '공시·뉴스', hint: 'DART·기사 타임라인' })
]);

export const METRIC = Object.freeze({
  TOTAL_VALUE: 'totalValue',
  TODAY_PNL: 'todayPnl',
  REALIZED_PNL: 'realizedPnl'
});

/**
 * `오늘 볼 것` 배너의 컬러 칩 — 누르면 그 탭(과 단타 기준)으로 바로 이동합니다.
 * 값이 확인되지 않으면 숫자를 만들지 않고 이름만 남깁니다(추정 금지).
 */
export const QUICK_CHIPS = Object.freeze([
  Object.freeze({ id: 'disclosure', label: '새 공시', tone: 'mint', tab: TAB.FEED, mode: null, unit: '건' }),
  Object.freeze({ id: 'day', label: '당일 단타', tone: 'sky', tab: TAB.SWING, mode: 'day', unit: '종' }),
  Object.freeze({ id: 'swing', label: '1주 스윙', tone: 'violet', tab: TAB.SWING, mode: 'swing', unit: '종' })
]);

/** 종목 카드 하단의 컬러 액션 버튼 3개(역할 고정). */
export const CARD_ACTIONS = Object.freeze([
  Object.freeze({ id: 'record', label: '+ 매수/매도 기록', tone: 'indigo' }),
  Object.freeze({ id: 'disclosure', label: '공시 보기', tone: 'teal' }),
  Object.freeze({ id: 'detail', label: '상세 펼치기', tone: 'slate' })
]);

/**
 * 배너 칩 만들기.
 * @param {{feed?:object|null, swingCounts?:{day:object, swing:object}|null}} input
 */
export function buildQuickChips({ feed = null, swingCounts = null } = {}) {
  const counts = {
    disclosure: Number.isFinite(feed?.counts?.disclosures) ? feed.counts.disclosures : null,
    day: Number.isFinite(swingCounts?.day?.picked) ? swingCounts.day.picked : null,
    swing: Number.isFinite(swingCounts?.swing?.picked) ? swingCounts.swing.picked : null
  };
  return QUICK_CHIPS.map(chip => {
    const count = counts[chip.id];
    return {
      id: chip.id,
      tone: chip.tone,
      tab: chip.tab,
      mode: chip.mode,
      count,
      text: count === null ? chip.label : `${chip.label} ${count}${chip.unit}`
    };
  });
}

const WON = new Intl.NumberFormat('ko-KR');

/** 원 단위 표기 — 억/만 단위로 줄입니다. 값이 없으면 `—`. */
export function formatMoney(value, { sign = false } = {}) {
  if (!Number.isFinite(value)) return '—';
  const rounded = Math.round(value);
  const prefix = sign && rounded > 0 ? '+' : rounded < 0 ? '-' : '';
  const abs = Math.abs(rounded);
  if (abs >= 100000000) {
    const eok = abs / 100000000;
    const text = eok >= 100 ? WON.format(Math.round(eok)) : String(Math.round(eok * 100) / 100);
    return `${prefix}${text}억원`;
  }
  if (abs >= 10000) return `${prefix}${WON.format(Math.round(abs / 10000))}만원`;
  return `${prefix}${WON.format(abs)}원`;
}

export function formatPercent(ratio, digits = 2) {
  if (!Number.isFinite(ratio)) return '—';
  const value = Math.round(ratio * 100 * 10 ** digits) / 10 ** digits;
  return `${value > 0 ? '+' : ''}${value.toFixed(digits)}%`;
}

function quoteLabel(row) {
  if (!row || !Number.isFinite(row.price)) return { text: '시세 미확인', note: null };
  const money = `${WON.format(row.price)}원`;
  const rate = Number.isFinite(row.changeRate) ? ` ${formatPercent(row.changeRate / 100)}` : '';
  const when = typeof row.priceAsOf === 'string' && row.priceAsOf
    ? `${new Date(Date.parse(row.priceAsOf) + 9 * 3600000).toISOString().slice(5, 16).replace('T', ' ')} KST`
    : '기준시각 미확인';
  const delayNote = row.priceDelay === DELAY.REALTIME ? '거래소 기준가' : '지연 시세';
  return { text: `${money}${rate}`, note: `${delayNote} · ${when}` };
}

/**
 * 상단 3지표. `오늘 손익` 은 전일 종가 대비 변동(change × 수량)이며,
 * 한 종목이라도 시세가 없으면 **계산하지 않고 null** 로 둡니다.
 */
export function buildMetrics({ summary = {}, holdings = {}, trades = null } = {}) {
  const rows = Array.isArray(holdings.rows) ? holdings.rows : [];
  const coverage = holdings.quoteCoverage ?? null;
  const withChange = rows.filter(row => Number.isFinite(row.changeRate) && Number.isFinite(row.price));
  const todayComplete = rows.length > 0 && withChange.length === rows.length;
  let todayPnl = null;
  if (todayComplete) {
    todayPnl = rows.reduce((sum, row) => {
      const change = Number.isFinite(row.changeRate) ? row.changeRate / 100 : null;
      if (change === null || !Number.isFinite(row.price)) return sum;
      const prevClose = row.price / (1 + change);
      return sum + (row.price - prevClose) * row.quantity;
    }, 0);
    todayPnl = Math.round(todayPnl);
  }
  /* 거래가 한 건도 없으면 0원이 아니라 `—` 로 둡니다(0 은 '실현한 손익이 0'이라는 뜻이 됨). */
  const realizedValue = trades === 0 && rows.length === 0
    ? null
    : (Number.isFinite(summary.realizedPnl) ? summary.realizedPnl : null);

  const todayBase = todayComplete && Number.isFinite(summary.totalValue)
    ? rows.reduce((sum, row) => {
      const change = row.changeRate / 100;
      return sum + row.price / (1 + change) * row.quantity;
    }, 0)
    : null;

  return [
    {
      id: METRIC.TOTAL_VALUE,
      label: '총 평가액',
      value: Number.isFinite(summary.totalValue) ? summary.totalValue : null,
      text: formatMoney(summary.totalValue),
      note: coverage && Number.isFinite(coverage.total)
        ? coverage.quoted === coverage.total ? null : `시세 미확인 ${coverage.total - coverage.quoted}종목`
        : null,
      tone: 'neutral'
    },
    {
      id: METRIC.TODAY_PNL,
      label: '오늘 손익',
      value: todayPnl,
      text: formatMoney(todayPnl, { sign: true }),
      note: Number.isFinite(todayPnl) && Number.isFinite(todayBase) && todayBase > 0
        ? `${formatPercent(todayPnl / todayBase)} · 전일 종가 대비`
        : rows.length === 0 ? '보유 종목 없음' : '일부 종목 시세 없음',
      tone: !Number.isFinite(todayPnl) ? 'neutral' : todayPnl > 0 ? 'up' : todayPnl < 0 ? 'down' : 'neutral'
    },
    {
      id: METRIC.REALIZED_PNL,
      label: '실현손익',
      value: realizedValue,
      text: formatMoney(realizedValue, { sign: true }),
      note: Number.isFinite(summary.realizedReturnRate) && realizedValue !== null
        ? `${formatPercent(summary.realizedReturnRate)} · 누적 매도 기준`
        : trades === 0 ? '기록된 거래 없음'
          : summary.cumulativeReturnReason === 'CAPITAL_FLOW_UNKNOWN' ? '투자원금·입출금 미확인' : null,
      tone: realizedValue === null ? 'neutral' : realizedValue > 0 ? 'up' : realizedValue < 0 ? 'down' : 'neutral'
    }
  ];
}

const SUPPLY_PATTERN = /(외국인|기관|순매수|순매도|공매도|수급|프로그램\s*매매|연기금)/;
const CYCLE_PATTERN = /(실적|영업이익|매출|전망|업황|수주|출하|가격\s*인상|반도체|감산|증설)/;

/** 기사 제목의 낱말로만 뱃지를 고릅니다(공시는 DART 사실). */
export function feedBadge(row) {
  if (!row) return { id: 'news', label: '뉴스' };
  if (row.kind === 'disclosure') return { id: 'disclosure', label: '공시' };
  const title = String(row.title ?? '');
  if (SUPPLY_PATTERN.test(title)) return { id: 'supply', label: '수급' };
  if (CYCLE_PATTERN.test(title)) return { id: 'cycle', label: '업황' };
  return { id: 'news', label: '뉴스' };
}

function feedRowsFor(rows, subject) {
  if (!subject) return [];
  const names = [subject.ticker, subject.name].filter(Boolean).map(value => String(value));
  return (rows ?? []).filter(row => {
    const haystack = `${row.matched?.join(' ') ?? ''} ${row.title ?? ''}`;
    return names.some(name => haystack.includes(name));
  });
}

/**
 * 종목별 3줄 카드.
 *  ① 오늘 움직인 이유 — 확인된 공시·기사가 있을 때만. 없으면 null(문장을 만들지 않음).
 *  ② 내 평단 위치   — 평단과 현재가의 차이.
 *  ③ 다음 체크 일정 — 워커가 넣어 준 값이 있을 때만.
 */
export function buildHoldingCards({ holdings = {}, feed = null } = {}) {
  const rows = Array.isArray(holdings.rows) ? holdings.rows : [];
  const feedRows = Array.isArray(feed?.rows) ? feed.rows : [];
  return rows.map(row => {
    const related = feedRowsFor(feedRows, row);
    const first = related[0] ?? null;
    const reasonLine = first
      ? { text: first.title ?? null, badge: feedBadge(first), source: first.outlet ?? first.source ?? null, at: first.publishedAt ?? null, url: first.url ?? null }
      : null;

    const quote = quoteLabel(row);
    const change = Number.isFinite(row.changeRate) && Number.isFinite(row.price) ? row.changeRate / 100 : null;
    const prevClose = change !== null && change > -1 ? row.price / (1 + change) : null;
    const changeAmount = prevClose === null ? null : Math.round(row.price - prevClose);
    const changeTone = change === null ? 'neutral' : change > 0 ? 'up' : change < 0 ? 'down' : 'neutral';
    const signedWon = value => `${value > 0 ? '+' : value < 0 ? '-' : ''}${WON.format(Math.abs(value))}원`;
    const diff = Number.isFinite(row.price) && Number.isFinite(row.avgCost) && row.avgCost > 0
      ? (row.price - row.avgCost) / row.avgCost
      : null;
    const costLine = {
      avgCost: Number.isFinite(row.avgCost) ? row.avgCost : null,
      text: Number.isFinite(row.avgCost)
        ? `평단 ${WON.format(Math.round(row.avgCost))}원 · ${diff === null ? '시세 미확인' : formatPercent(diff)}`
        : '평단 미확인',
      diff,
      tone: diff === null ? 'neutral' : diff > 0 ? 'up' : diff < 0 ? 'down' : 'neutral'
    };

    const nextLine = row.nextCheckLine
      ? { text: String(row.nextCheckLine) }
      : related.find(item => item.scheduledAt)
        ? { text: String(related.find(item => item.scheduledAt).scheduledAt) }
        : null;

    return {
      ticker: row.ticker ?? null,
      name: row.name ?? row.ticker ?? null,
      code: row.ticker ?? null,
      initial: String(row.name ?? row.ticker ?? '?').trim().slice(0, 1) || '?',
      quantity: row.quantity,
      priceText: Number.isFinite(row.price) ? `${WON.format(row.price)}원` : '시세 미확인',
      changeText: change === null
        ? null
        : `${formatPercent(change)}${changeAmount === null ? '' : ` ${signedWon(changeAmount)}`}`,
      changeTone,
      ratePill: change === null
        ? null
        : { label: '오늘 수익률', text: formatPercent(change), tone: changeTone },
      actions: CARD_ACTIONS,
      lines: [
        { no: '①', label: '오늘 움직인 이유', text: reasonLine ? reasonLine.text : '확인된 공시·기사 없음', detail: reasonLine },
        { no: '②', label: '내 평단 위치', text: costLine.text, detail: costLine },
        { no: '③', label: '다음 체크 일정', text: nextLine ? nextLine.text : '예정 없음', detail: nextLine }
      ],
      quote,
      detail: {
        quantity: row.quantity,
        avgCost: row.avgCost,
        cost: row.cost,
        price: row.price,
        value: row.value,
        pnl: row.pnl,
        returnRate: row.returnRate,
        pnlText: formatMoney(row.pnl, { sign: true }),
        returnText: formatPercent(row.returnRate),
        priceAsOf: row.priceAsOf ?? null,
        priceSource: row.priceSource ?? null,
        priceDelay: row.priceDelay ?? null
      }
    };
  });
}

/** `오늘 볼 것` 배너 — 확인된 것만 한 줄로 모읍니다. */
export function buildBanner({ session, status, holdings, feed, swing, trades = 0, opening = 0 } = {}) {
  const items = [];
  if (session && session.ownerVerified === false) {
    items.push({ tone: 'lock', text: '승인 계정에서만 개인 장부를 엽니다. 로그인 계정을 확인해 주세요.', code: 'OWNER_REQUIRED' });
  }
  const ownerRequired = items.some(item => item.code === 'OWNER_REQUIRED');
  if (status === 'RULES_NOT_DEPLOYED') {
    items.push({ tone: 'warn', text: 'Firebase 규칙에 investmentPrivate 노드가 아직 없습니다. 대표님이 콘솔에 규칙을 붙여 넣으면 열립니다.', code: 'RULES_NOT_DEPLOYED' });
  } else if (status === 'AUTH_REQUIRED' && !ownerRequired) {
    items.push({ tone: 'lock', text: '장부를 읽으려면 로그인이 필요합니다.', code: 'AUTH_REQUIRED' });
  } else if (status === 'STORAGE_UNAVAILABLE') {
    items.push({ tone: 'warn', text: '비공개 저장소에 연결하지 못했습니다. 잠시 뒤 다시 열어 주세요.', code: 'STORAGE_UNAVAILABLE' });
  } else if (status === 'CONCURRENT_UPDATE') {
    items.push({ tone: 'warn', text: '다른 기기에서 먼저 저장했습니다. 새로 고친 뒤 다시 기록해 주세요.', code: 'CONCURRENT_UPDATE' });
  }

  const rows = Array.isArray(holdings?.rows) ? holdings.rows : [];
  const coverage = holdings?.quoteCoverage ?? null;
  if (rows.length === 0 && items.length === 0) {
    items.push({
      tone: 'info',
      /* 초기 보유(opening)만 있는 상태는 빈 장부가 아닙니다 — 경고가 아니라 기준 안내만 남깁니다. */
      text: opening > 0
        ? `이전 스냅샷 ${opening}종목이 기준입니다. 거래를 기록하면 평단·실현손익이 다시 계산됩니다.`
        : '아직 기록된 거래가 없습니다. + 거래 기록으로 시작하세요.',
      code: opening > 0 ? 'OPENING_BASELINE' : 'EMPTY'
    });
  }
  if (coverage && Number.isFinite(coverage.total) && coverage.quoted < coverage.total) {
    items.push({ tone: 'warn', text: `시세 미확인 ${coverage.total - coverage.quoted}종목 — 평가액이 일부 비어 있습니다.`, code: 'QUOTE_GAP' });
  }
  const disclosures = feed?.counts?.disclosures ?? null;
  if (Number.isFinite(disclosures) && disclosures > 0) {
    items.push({ tone: 'info', text: `새 공시 ${disclosures}건 · 기사 ${feed.counts.news ?? 0}건`, code: 'FEED' });
  }
  if (swing?.counts) {
    items.push({
      tone: 'info',
      text: `단타 후보 ${swing.counts.picked}개 · 제외 ${swing.counts.safetyExcluded}개(관리종목·유상증자·적자)`,
      code: 'SWING'
    });
  }
  if (trades > 0 && items.length === 0) {
    items.push({ tone: 'info', text: `오늘 확인할 것은 없습니다. 기록된 거래 ${trades}건.`, code: 'QUIET' });
  }
  if (trades === 0 && opening > 0 && rows.length > 0 && items.length === 0) {
    /* 거래 0건 + 초기 보유만 있는 정상 화면 — 보유는 그대로 보이고, 기준만 한 줄로 알립니다. */
    items.push({
      tone: 'info',
      text: `이전 스냅샷 ${opening}종목 기준으로 보는 중입니다. 거래를 기록하면 평단·실현손익이 다시 계산됩니다.`,
      code: 'OPENING_BASELINE'
    });
  }
  return items.slice(0, 4);
}

/** 단타 후보 카드 — 기준선은 확인된 현재가가 있을 때만 계산됩니다. */
export function buildSwingCards(swing = {}) {
  return (swing.picked ?? []).map(entry => ({
    ticker: entry.ticker,
    name: entry.name ?? entry.ticker,
    stage: entry.stage ?? null,
    reason: entry.selectionReason ?? null,
    price: Number.isFinite(entry.price) ? entry.price : null,
    priceText: Number.isFinite(entry.price) ? `${WON.format(entry.price)}원` : '시세 미확인',
    quoteNote: Number.isFinite(entry.price)
      ? `${entry.priceSource ?? '출처 미확인'} · ${entry.priceDelay === DELAY.REALTIME ? '거래소 기준가' : '지연 시세'}`
      : null,
    band: entry.referenceBand ?? null,
    bandText: entry.referenceBand
      ? `목표 ${WON.format(Math.round(entry.referenceBand.target[0]))}~${WON.format(Math.round(entry.referenceBand.target[1]))}원 · 손절 ${WON.format(Math.round(entry.referenceBand.stop[0]))}~${WON.format(Math.round(entry.referenceBand.stop[1]))}원`
      : null,
    openingSupport: entry.openingSupport ?? null,
    pullback: entry.pullback ?? null,
    newsLine: entry.newsLine ?? null,
    materialLine: entry.materialLine ?? null
  }));
}

/**
 * 3탭 전체 모델.
 * @param {object} input
 * @param {object} input.summary   장부 요약
 * @param {object} input.holdings  `getHoldings()` 결과
 * @param {object|null} input.feed `getFeed()` 결과(없으면 NOT_COLLECTED)
 * @param {Array} [input.swingItems] 단타 후보 판정 입력
 * @param {string} [input.mode]     'day' | 'swing'
 * @param {string} [input.tab]      기본 탭
 * @param {object} [input.session]  { authenticated, ownerVerified }
 * @param {string} [input.status]   장부 저장소 상태
 */
export function buildThreeTabsView({
  summary = {},
  holdings = {},
  feed = null,
  swingItems = null,
  mode = MODE.DAY,
  tab = TAB.HOLDINGS,
  session = null,
  status = null,
  trades = 0,
  opening = 0
} = {}) {
  const selectedMode = normalizeMode(mode);
  const swing = swingItems === null
    ? {
      mode: selectedMode,
      meta: MODE_META[selectedMode],
      picked: [],
      rejected: [],
      safetyExcluded: [],
      counts: null,
      notice: ORDER_NOTICE,
      missing: 'NOT_COLLECTED'
    }
    : screenByMode(swingItems, { mode: selectedMode });

  /* 배너 칩의 두 단타 기준은 지금 고른 기준과 별개로 각각 셉니다(순수 계산). */
  const swingCounts = swingItems === null
    ? null
    : {
      day: screenByMode(swingItems, { mode: MODE.DAY }).counts,
      swing: screenByMode(swingItems, { mode: MODE.SWING }).counts
    };

  const metrics = buildMetrics({ summary, holdings, trades });
  const cards = buildHoldingCards({ holdings, feed });
  const banner = buildBanner({ session, status, holdings, feed, swing, trades, opening });
  const chips = buildQuickChips({ feed, swingCounts });
  const fineParts = [];
  if (Number.isFinite(feed?.counts?.news)) fineParts.push(`기사 ${feed.counts.news}건`);
  if ((swing.safetyExcluded ?? []).length > 0) fineParts.push(`안전장치 제외 ${swing.safetyExcluded.length}개`);
  const feedRows = (feed?.rows ?? []).map(row => ({
    badge: feedBadge(row),
    title: row.title ?? null,
    outlet: row.outlet ?? row.source ?? null,
    at: row.publishedAt ?? null,
    url: row.url ?? null,
    certainty: row.certainty ?? 'fact',
    impact: row.impact ?? null,
    impactSource: row.impactSource ?? 'none',
    matched: row.matched ?? []
  }));

  const activeTab = TABS.some(entry => entry.id === tab) ? tab : TAB.HOLDINGS;

  return {
    activeTab,
    tabs: TABS.map(entry => ({
      ...entry,
      count: entry.id === TAB.HOLDINGS ? cards.length
        : entry.id === TAB.SWING ? (swing.picked ?? []).length
          : feedRows.length
    })),
    holdings: {
      metrics,
      banner,
      todayBanner: {
        title: '오늘 볼 것',
        subtitle: '놓치면 아까운 오늘의 핵심 체크포인트',
        chips,
        fine: fineParts.join(' · ') || null,
        /* 칩으로 옮긴 두 줄(공시·단타 요약)은 배너 안내에서 빼 중복을 만들지 않습니다. */
        notes: banner.filter(item => item.code !== 'FEED' && item.code !== 'SWING')
      },
      cards,
      addLabel: '+ 거래 기록',
      empty: cards.length === 0
        ? {
          title: opening > 0 ? '이전 스냅샷 기준 보유' : '보유 종목이 없습니다',
          body: opening > 0
            ? '이전 스냅샷 종목이 기준입니다. 거래를 기록하면 평단과 실현손익이 다시 계산됩니다.'
            : '증권사에서 체결한 거래를 한 줄로 적으면 평단·실현손익이 자동으로 계산됩니다.',
          example: '예) 삼성전자 400주 7만원 매수'
        }
        : null
    },
    swing: {
      mode: selectedMode,
      toggle: [MODE.DAY, MODE.SWING].map(id => ({
        id,
        label: MODE_META[id].label,
        active: id === selectedMode,
        focus: MODE_META[id].focus,
        bands: MODE_META[id].bands
      })),
      bands: MODE_META[selectedMode].bands,
      focus: MODE_META[selectedMode].focus,
      cards: buildSwingCards(swing),
      safetyExcluded: swing.safetyExcluded ?? [],
      rejected: (swing.rejected ?? []).slice(0, 10).map(entry => ({
        ticker: entry.ticker,
        name: entry.name ?? entry.ticker,
        reasons: entry.reasons ?? [],
        missing: entry.missing ?? []
      })),
      counts: swing.counts ?? null,
      notice: ORDER_NOTICE,
      status: swing.missing === 'NOT_COLLECTED' || (swing.counts === null)
        ? 'NOT_COLLECTED'
        : (swing.counts.input === 0 ? 'EMPTY' : 'OK'),
      emptyNote: swing.missing === 'NOT_COLLECTED'
        ? '후보 판정 값(거래대금·거래량·이동평균·DART 재료)이 아직 수집되지 않았습니다. 워커가 값을 올리면 자동으로 계산됩니다.'
        : null
    },
    feed: {
      rows: feedRows,
      counts: feed?.counts ?? null,
      status: feed ? 'OK' : 'NOT_COLLECTED',
      emptyNote: feed ? null : '공시·뉴스가 아직 수집되지 않았습니다.',
      distinction: feed?.distinction ?? null
    },
    notice: ORDER_NOTICE
  };
}
