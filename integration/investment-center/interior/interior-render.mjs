/**
 * INVESTMENT-CENTER | 주식연구소 내부 렌더러 (CSS 3D · 의존성 0)
 *
 * DOM 없이 HTML 문자열만 만듭니다. 브라우저에서는 그대로 넣고 `data-object-id` 클릭만 위임하면 됩니다.
 * 외부 라이브러리·CDN 없이 로컬 파일로 바로 열립니다.
 */

import { ZONES, INTERIOR_OBJECTS, INTERIOR_PALETTE, resolveObjectData, objectById } from './interior-model.mjs';

const P = INTERIOR_PALETTE;

const esc = value => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const num = (value, digits = 2) => {
  if (!Number.isFinite(value)) return null;
  return new Intl.NumberFormat('ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
};

function changeClass(change) {
  if (!Number.isFinite(change) || change === 0) return 'is-flat';
  return change > 0 ? 'is-up' : 'is-down';
}

function changeText(rate) {
  if (!Number.isFinite(rate)) return '—';
  const sign = rate > 0 ? '+' : '';
  return `${sign}${rate.toFixed(2)}%`;
}

function valueText(value, ticker) {
  if (!Number.isFinite(value)) return '—';
  if (ticker === 'USDKRW') return num(value, 2);
  return num(value, 2);
}

/* ---------------------------------------------------------------- *
 * 전광판 조각
 * ---------------------------------------------------------------- */
function boardTile(object, context) {
  const data = resolveObjectData(object, context);
  const name = object.label.replace(/ 전광판$/, '');
  const stateChip = !data
    ? '<span class="ic-chip" data-state="unlinked">미연결</span>'
    : `<span class="ic-chip" data-state="${esc(data.status ?? 'ok')}">${esc(data.delay ?? '')}</span>`;
  return `<button type="button" class="ic-board-tile ${data && Number.isFinite(data.change) ? changeClass(data.change) : ''}"
    data-object-id="${esc(object.id)}" aria-label="${esc(object.label)} 열기">
    <span class="ic-board-name">${esc(name)}</span>
    <b class="ic-board-value">${esc(valueText(data?.value, object.data.key))}</b>
    <span class="ic-board-change">${esc(changeText(data?.changeRate))}</span>
    ${stateChip}
    <span class="ic-board-asof">${esc(data?.asOf ? new Date(data.asOf).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false }) : '기준시각 —')}</span>
    <svg class="ic-spark" viewBox="0 0 100 24" aria-hidden="true"><polyline points="${sparkPoints(data)}" /></svg>
  </button>`;
}

function sparkPoints(data) {
  if (!data || !Array.isArray(data.series) || data.series.length < 2) return '0,18 100,8';
  const values = data.series.map(point => (Number.isFinite(point.value) ? point.value : (typeof point === 'number' ? point : null))).filter(Number.isFinite);
  if (values.length < 2) return '0,18 100,8';
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  return values.map((value, index) => `${(index / (values.length - 1)) * 100},${22 - ((value - min) / span) * 18}`).join(' ');
}

/* ---------------------------------------------------------------- *
 * 구역별 오브젝트
 * ---------------------------------------------------------------- */
function monitorPanel(object, context) {
  const data = resolveObjectData(object, context);
  if (!context.approved) {
    return `<button type="button" class="ic-monitor is-locked" data-object-id="${esc(object.id)}" aria-label="보유 종목 모니터 — 승인 계정 전용">
      <span class="ic-lock">🔒</span><b>승인 계정 전용</b><span class="ic-muted">개인 보유종목은 승인 계정에서만 표시됩니다.</span>
    </button>`;
  }
  if (!data) {
    return `<button type="button" class="ic-monitor" data-object-id="${esc(object.id)}" aria-label="보유 종목 모니터">
      <span class="ic-monitor-head">보유 종목</span><span class="ic-chip" data-state="unlinked">미연결</span>
      <span class="ic-muted">주식수익률 시트 연결 후 표시됩니다.</span>
    </button>`;
  }
  return `<button type="button" class="ic-monitor" data-object-id="${esc(object.id)}" aria-label="보유 종목 모니터 열기">
    <span class="ic-monitor-head">보유 종목 ${data.count}종목</span>
    <b>${data.value === null ? '—' : `₩${esc(num(data.value, 0))}`}</b>
    <span class="ic-monitor-pnl ${Number.isFinite(data.pnl) && data.pnl < 0 ? 'is-down' : 'is-up'}">
      ${data.pnl === null ? '—' : `${data.pnl < 0 ? '' : '+'}${esc(num(data.pnl, 0))}`}
      <span class="ic-muted">${data.rate === null ? '' : `${esc(data.rate.toFixed(2))}%`}</span>
    </span>
    <span class="ic-muted">시트 기준 · 클릭하면 상세</span>
  </button>`;
}

function desk(object, context) {
  const data = resolveObjectData(object, context);
  return `<button type="button" class="ic-desk" data-object-id="${esc(object.id)}" aria-label="버핏 책상 — 장전 보고">
    <span class="ic-desk-top">
      <span class="ic-screen back"><i class="ic-line"></i><i class="ic-line short"></i><i class="ic-line"></i></span>
      <span class="ic-screen main">
        <b>${esc(data?.latest?.title ?? '장전 보고')}</b>
        <i class="ic-line"></i><i class="ic-line short"></i>
      </span>
      <span class="ic-screen side"><i class="ic-line"></i><i class="ic-line"></i></span>
    </span>
    <span class="ic-desk-surface"></span>
    <span class="ic-seat" aria-hidden="true"></span>
    <span class="ic-label">버핏 트레이딩 데스크</span>
  </button>`;
}

function character(object, context) {
  const data = resolveObjectData(object, context);
  const status = data?.statusLabel ?? data?.status ?? '미확인';
  return `<button type="button" class="ic-character" data-object-id="${esc(object.id)}" aria-label="버핏 캐릭터 — 프로필">
    <span class="ic-head"></span><span class="ic-body"></span>
    <span class="ic-name">버핏 <b>CIO</b></span>
    <span class="ic-status">${esc(status)} · 매매 권한 없음</span>
  </button>`;
}

function strategyTable(object, context) {
  const data = resolveObjectData(object, context);
  const rate = Number.isFinite(data?.rate) ? `${data.rate}%` : '—';
  return `<button type="button" class="ic-table" data-object-id="${esc(object.id)}" aria-label="투자전략 회의 테이블 — 목표·수익률">
    <span class="ic-wall-screen">
      <span class="ic-wall-title">2027 투자 목표</span>
      <b>${esc(rate)}</b>
      <span class="ic-wall-sub">${data?.target === null || data?.target === undefined ? '목표 미연결' : `연간 목표 ₩${esc(num(data.target, 0))}`}</span>
    </span>
    <span class="ic-table-top"></span>
    <span class="ic-chair left"></span><span class="ic-chair right"></span>
    <span class="ic-label">투자전략 회의 공간</span>
  </button>`;
}

function researchShelf(object, context) {
  const data = resolveObjectData(object, context);
  return `<button type="button" class="ic-shelf" data-object-id="${esc(object.id)}" aria-label="투자 리서치 자료실 — 보고서·공시">
    <span class="ic-shelf-row">${'<i class="ic-book"></i>'.repeat(7)}</span>
    <span class="ic-shelf-row">${'<i class="ic-book alt"></i>'.repeat(6)}</span>
    <span class="ic-shelf-row">${'<i class="ic-book"></i>'.repeat(5)}<i class="ic-folder"></i></span>
    <span class="ic-shelf-count">${data?.count === undefined ? '리서치 미연결' : `자료 ${data.count}건`}</span>
    <span class="ic-label">투자 리서치 자료실</span>
  </button>`;
}

/* ---------------------------------------------------------------- *
 * 전체 장면
 * ---------------------------------------------------------------- */
export function renderInterior({
  market = null,
  holdings = null,
  performance = null,
  reports = null,
  staff = null,
  approved = false,
  tickerItems = null,
  asOf = null
} = {}) {
  const context = { market, holdings, performance, reports, staff, approved };
  const bigboard = ZONES.find(zone => zone.id === 'bigboard');
  const boards = INTERIOR_OBJECTS.filter(object => object.zone === 'bigboard');
  const deskObject = objectById('desk-buffett');
  const monitorObject = objectById('monitor-holdings');
  const characterObject = objectById('character-buffett');
  const tableObject = objectById('table-strategy');
  const shelfObject = objectById('shelf-research');

  const tickerRows = Array.isArray(tickerItems)
    ? tickerItems
    : INTERIOR_OBJECTS.filter(object => object.data.domain === 'market.indices').map(object => {
      const data = resolveObjectData(object, context);
      return {
        label: object.label.replace(/ 전광판$/, ''),
        value: data?.value ?? null,
        changeRate: data?.changeRate ?? null,
        status: data?.status ?? 'NOT_CONNECTED'
      };
    });

  return `<div class="ic-interior" data-approved="${approved ? 'true' : 'false'}" data-interior-version="1.0.0">
  <div class="ic-ticker" role="marquee" aria-label="지수 티커">
    <span class="ic-ticker-live">● 장 상태 ${esc(market?.marketState?.label ?? '미확인')}</span>
    <div class="ic-ticker-track">
      ${tickerRows.map(row => `<span class="ic-ticker-item ${Number.isFinite(row.changeRate) ? (row.changeRate > 0 ? 'is-up' : row.changeRate < 0 ? 'is-down' : '') : ''}">
        <b>${esc(row.label)}</b> ${esc(Number.isFinite(row.value) ? num(row.value, 2) : '—')} ${esc(changeText(row.changeRate))}
      </span>`).join('')}
      ${tickerRows.map(row => `<span class="ic-ticker-item" aria-hidden="true"><b>${esc(row.label)}</b> ${esc(Number.isFinite(row.value) ? num(row.value, 2) : '—')} ${esc(changeText(row.changeRate))}</span>`).join('')}
    </div>
    <span class="ic-ticker-asof">${esc(asOf ? new Date(asOf).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false }) : '기준시각 —')}</span>
  </div>

  <div class="ic-stage">
    <div class="ic-ceiling"><span class="ic-pendant p1"></span><span class="ic-pendant p2"></span><span class="ic-pendant p3"></span></div>
    <div class="ic-backwall">
      <div class="ic-window">
        <span class="ic-glass g1"></span><span class="ic-glass g2"></span><span class="ic-glass g3"></span>
        <span class="ic-city"></span>
      </div>
      <div class="ic-bigboard" aria-label="${esc(bigboard.name)}">
        <div class="ic-board-frame">
          <div class="ic-board-head">
            <b>MARKET BOARD</b>
            <span>${esc(market?.marketState?.label ?? '장 상태 미확인')}</span>
          </div>
          <div class="ic-board-grid">${boards.map(object => boardTile(object, context)).join('')}</div>
        </div>
      </div>
    </div>

    <div class="ic-floor"></div>

    <div class="ic-zone-label z-strategy">③ 투자전략 회의 공간</div>
    <div class="ic-zone-label z-desk">② 버핏 트레이딩 데스크</div>
    <div class="ic-zone-label z-research">④ 투자 리서치 자료실</div>

    <div class="ic-object pos-table">${strategyTable(tableObject, context)}</div>
    <div class="ic-object pos-desk">${desk(deskObject, context)}</div>
    <div class="ic-object pos-monitor">${monitorPanel(monitorObject, context)}</div>
    <div class="ic-object pos-character">${character(characterObject, context)}</div>
    <div class="ic-object pos-shelf">${researchShelf(shelfObject, context)}</div>
  </div>

  <p class="ic-note">숲속 리조트 외관은 그대로, 내부만 증권사 스타일입니다. 딥네이비 · 차콜 · 화이트 · 우드 · 그레이 타일 · 간접조명.
  지수·시세는 무료 지연 시세이며 값마다 기준시각과 출처를 표시합니다. 매매 기능은 없습니다.</p>
</div>`;
}

/** 오브젝트 목록(미리보기 좌측 범례·접근성). */
export function renderObjectLegend({ approved = false } = {}) {
  return `<ul class="ic-legend-list">${INTERIOR_OBJECTS.map(object => `
    <li><button type="button" data-object-id="${esc(object.id)}" ${object.requiresApproval && !approved ? 'data-locked="1"' : ''}>
      <span>${esc(object.label)}</span><code>${esc(object.id)}</code>
      <span class="ic-muted">${esc(object.data.domain)} · ${esc(object.data.key)}</span>
    </button></li>`).join('')}</ul>`;
}

export { ZONES, INTERIOR_OBJECTS, P };
