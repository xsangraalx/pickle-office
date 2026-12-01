/**
 * INVESTMENT-CENTER | 패널 화면(7-1~7-6)
 *
 * 공통 패널(integration/functional-upgrade/panel) 안에서 열리는 주식연구소 화면입니다.
 * 모든 숫자 옆에 출처·기준시각·상태를 붙이고, 없는 값은 `미연결`로 둡니다.
 */

import { escapeHtml as esc, formatMoney } from '../functional-upgrade/panel/panel-render.mjs';
import { REPORT_TYPE, REPORT_LABELS } from './reports.mjs';

export const INVESTMENT_SECTIONS = Object.freeze([
  Object.freeze({ id: 'summary', label: '투자 현황' }),
  Object.freeze({ id: 'holdings', label: '보유 종목' }),
  Object.freeze({ id: 'performance', label: '수익률·목표' }),
  Object.freeze({ id: 'market', label: '시장분석' }),
  Object.freeze({ id: 'reports', label: '버핏 보고' }),
  Object.freeze({ id: 'research', label: '리서치' }),
  Object.freeze({ id: 'extra', label: '관심·배당' })
]);

const STATE_TEXT = { unlinked: '미연결', unknown: '미확인', not_connected: '미연결', locked: '승인 계정 전용', error: '오류', stale: '지연' };

function badge(state) {
  const text = STATE_TEXT[String(state ?? '').toLowerCase()] ?? null;
  if (!text) return '';
  return `<span class="iv-badge" data-state="${esc(String(state).toLowerCase())}">${esc(text)}</span>`;
}

function pct(value) {
  if (!Number.isFinite(value)) return '—';
  return `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;
}

function money(value) {
  if (!Number.isFinite(value)) return '—';
  return formatMoney(value, 'krw');
}

function asOfText(value) {
  if (!value) return '기준시각 —';
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return '기준시각 —';
  return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(time));
}

function card(title, body, { state = null, note = null } = {}) {
  return `<section class="iv-card"><header><b>${esc(title)}</b>${state ? badge(state) : ''}</header>${body}${note ? `<p class="iv-note">${esc(note)}</p>` : ''}</section>`;
}

function summaryBody(view) {
  const t = view.totals ?? {};
  const target = view.annualTarget ?? {};
  return `
    ${card('총 평가액 · 투자원금', `
      <dl class="iv-kv">
        <dt>총 평가액</dt><dd>${money(t.value)}</dd>
        <dt>투자원금</dt><dd>${money(t.cost)}</dd>
        <dt>평가손익</dt><dd class="${Number.isFinite(t.pnl) && t.pnl < 0 ? 'is-down' : 'is-up'}">${money(t.pnl)}</dd>
        <dt>누적 수익률</dt><dd>${pct(t.cumulativeRate)}</dd>
        <dt>당일 평가손익</dt><dd>${Number.isFinite(t.dayPnl) ? money(t.dayPnl) : `— ${badge(t.dayPnlStatus)}`}</dd>
      </dl>`, { state: view.status === 'OK' ? null : view.status })}
    ${card('연간 목표 · 달성률', `
      <dl class="iv-kv">
        <dt>연간 목표 수익</dt><dd>${money(target.target)}</dd>
        <dt>달성</dt><dd>${money(target.achieved)}</dd>
        <dt>달성률</dt><dd>${pct(target.rate)}</dd>
      </dl>
      <p class="iv-note">${esc(view.totals?.currency === 'krw' ? '연간 수익은 실현손익 + 배당 기준입니다(미실현 제외).' : '')}</p>`, { state: target.status })}
    ${card('월별 추이', view.monthlyTrend?.status === 'OK'
      ? `<ol class="iv-bars">${view.monthlyTrend.points.map(point => `<li><span>${esc(point.period ?? '')}</span><i style="height:${Math.max(4, Math.min(100, Math.abs(Number(point.value) || 0) / 100))}%"></i><b>${money(Number(point.value))}</b></li>`).join('')}</ol>`
      : '<p class="iv-muted">월별 추이는 원본 이력 연결 후 표시됩니다.</p>', { state: view.monthlyTrend?.status })}
    <p class="iv-source">출처 ${esc(view.source ?? '—')} · ${esc(asOfText(view.asOf))}${view.synthetic ? ' · 합성 예시' : ''}</p>
  `;
}

function holdingsBody(view) {
  if (view.status === 'LOCKED') {
    return card('보유 종목', '<p class="iv-muted">개인 보유종목은 승인 계정에서만 표시됩니다. (화면 숨김은 인증이 아닙니다)</p>', { state: 'locked' });
  }
  if (view.status !== 'OK') {
    return card('보유 종목', '<p class="iv-muted">주식수익률 시트가 연결되면 종목이 표시됩니다. 종목을 미리 고정하지 않습니다.</p>', { state: view.status });
  }
  const rows = view.rows.map(row => `
    <tr>
      <td><b>${esc(row.name)}</b><span class="iv-code">${esc(row.ticker ?? '—')}</span></td>
      <td>${money(row.price)}${row.priceSource ? `<span class="iv-src">${esc(row.priceSource)}</span>` : ''}</td>
      <td>${money(row.avgCost)}</td>
      <td>${Number.isFinite(row.quantity) ? row.quantity : '—'}</td>
      <td>${money(row.cost)}</td>
      <td>${money(row.value)}</td>
      <td class="${Number.isFinite(row.pnl) && row.pnl < 0 ? 'is-down' : 'is-up'}">${money(row.pnl)}</td>
      <td class="${Number.isFinite(row.rate) && row.rate < 0 ? 'is-down' : 'is-up'}">${pct(row.rate)}</td>
      <td>${Number.isFinite(row.weight) ? `${row.weight}%` : '—'}</td>
      <td>${Number.isFinite(row.dividend) ? money(row.dividend) : '—'}</td>
      <td>${row.chart ? '<button class="iv-link" data-vfu-action="open-result" data-result-id="chart">차트</button>' : badge('unlinked')}</td>
      <td>${row.disclosures ? '<button class="iv-link" data-vfu-action="open-result" data-result-id="disclosure">공시</button>' : badge('unlinked')}</td>
      <td>${row.reports ? '<button class="iv-link" data-vfu-action="open-result" data-result-id="report">보고서</button>' : badge('unlinked')}</td>
    </tr>`).join('');
  return `${card(`보유 종목 ${view.rows.length}`, `
    <div class="iv-table-wrap"><table class="iv-table">
      <thead><tr><th>종목</th><th>현재가</th><th>평균매입</th><th>수량</th><th>매입금액</th><th>평가금액</th><th>손익</th><th>수익률</th><th>비중</th><th>배당금</th><th>차트</th><th>공시</th><th>보고서</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <p class="iv-note">${esc(view.note ?? '')}</p>`, { state: null })}
    <p class="iv-source">출처 Google Sheets ${esc(view.tab)} · ${esc(asOfText(view.readAt))}</p>`;
}

function performanceBody(view) {
  return `
    ${card('수익률', `
      <dl class="iv-kv">
        <dt>실현손익</dt><dd>${money(view.realized?.value)} ${badge(view.realized?.status)}</dd>
        <dt>미실현손익</dt><dd>${money(view.unrealized?.value)} ${badge(view.unrealized?.status)}</dd>
        <dt>배당금</dt><dd>${money(view.dividends?.total)} ${badge(view.dividends?.status)}</dd>
        <dt>입금 / 출금</dt><dd>${money(view.flows?.deposits)} / ${money(view.flows?.withdrawals)} ${badge(view.flows?.status)}</dd>
        <dt>투자수익(실현)</dt><dd>${money(view.investmentReturn)}</dd>
        <dt>누적 수익률</dt><dd>${pct(view.cumulativeReturnRate)}</dd>
      </dl>
      <p class="iv-note">${esc(view.reconciliation?.note ?? '')}</p>`, { state: view.status === 'OK' ? null : view.status })}
    ${card('자산 성장 · 연도 목표', `
      <dl class="iv-kv">
        <dt>현재 자산</dt><dd>${money(view.asset?.value)}</dd>
        <dt>성장률</dt><dd>${pct(view.asset?.growth)}</dd>
        <dt>연도 목표 자산</dt><dd>${money(view.asset?.yearlyTarget)}</dd>
      </dl>`, { state: view.asset?.status })}
    ${card('만다라트 투자 KPI', view.mandalaKpi?.status === 'OK'
      ? `<dl class="iv-kv"><dt>목표</dt><dd>${esc(view.mandalaKpi.title ?? view.mandalaKpi.goalId ?? '—')}</dd><dt>측정</dt><dd>${esc(view.mandalaKpi.measured ?? '—')}</dd><dt>진행</dt><dd>${pct(view.mandalaKpi.progress)}</dd></dl>`
      : '<p class="iv-muted">목표 레지스트리(64목표) 연결 후 표시됩니다. 목표·KPI 값은 이 모듈이 만들지 않습니다.</p>', { state: view.mandalaKpi?.status })}
    <p class="iv-source">${esc(view.annualReturnRule ?? '')} · ${esc(asOfText(view.asOf))}${view.synthetic ? ' · 합성 예시' : ''}</p>`;
}

function marketBody(view) {
  const rows = view.indices.map(row => `
    <tr>
      <td>${esc(row.label)}</td>
      <td>${Number.isFinite(row.value) ? row.value.toFixed(2) : '—'}</td>
      <td class="${Number.isFinite(row.change) && row.change < 0 ? 'is-down' : 'is-up'}">${pct(row.changeRate)}</td>
      <td>${esc(row.delayLabel)}${row.synthetic ? ' · 합성' : ''}</td>
      <td>${esc(asOfText(row.asOf))}</td>
      <td>${esc(row.source ?? '—')}</td>
    </tr>`).join('');
  return `
    ${card('지수 · 환율', `<div class="iv-table-wrap"><table class="iv-table"><thead><tr><th>구분</th><th>값</th><th>등락률</th><th>시세 구분</th><th>기준시각</th><th>출처</th></tr></thead><tbody>${rows}</tbody></table></div>`, { state: view.status })}
    ${card('장 상태', `<p class="iv-kv-inline"><b>${esc(view.marketState?.label ?? '미확인')}</b> <span class="iv-muted">${esc(view.marketState?.source ?? '')}</span></p>`, { state: view.marketState?.status })}
    ${card('경제 일정', view.calendar?.items?.length ? `<ul class="iv-rows">${view.calendar.items.map(item => `<li><span>${esc(item.date ?? '')}</span><b>${esc(item.title ?? '')}</b><span class="iv-muted">${esc(item.source ?? '')}</span></li>`).join('')}</ul>` : '<p class="iv-muted">일정 원본 연결 후 표시됩니다.</p>', { state: view.calendar?.status })}
    ${card('뉴스', view.news?.items?.length ? `<ul class="iv-rows">${view.news.items.map(item => `<li><b>${esc(item.title ?? '')}</b><span class="iv-muted">${esc(item.publisher ?? '')} · ${esc(asOfText(item.at))}</span></li>`).join('')}</ul>` : '<p class="iv-muted">뉴스 원본 연결 후 표시됩니다.</p>', { state: view.news?.status })}
    ${card('공시 · 실적', view.disclosures?.items?.length ? `<ul class="iv-rows">${view.disclosures.items.map(item => `<li><b>${esc(item.title ?? '')}</b><span class="iv-muted">${esc(item.company ?? '')} · ${esc(item.source ?? '')} · ${esc(asOfText(item.at))}</span></li>`).join('')}</ul>` : '<p class="iv-muted">DART · KIND · 공식 IR 연결 후 표시됩니다.</p>', { state: view.disclosures?.status })}
    ${card('위험 요인', view.risks?.items?.length ? `<ul class="iv-rows">${view.risks.items.map(item => `<li><b>${esc(item.title ?? '')}</b><span class="iv-muted">${esc(item.level ?? '')} ${esc(item.note ?? '')}</span></li>`).join('')}</ul>` : '<p class="iv-muted">위험 요인은 버핏 보고가 있을 때만 표시됩니다.</p>', { state: view.risks?.status })}
    <p class="iv-source">${esc(view.note ?? '')}</p>`;
}

function reportsBody(view) {
  return view.byType.map(group => card(`${group.label} (${group.items.length})`, group.items.length
    ? `<ul class="iv-rows">${group.items.map(item => `<li><b>${esc(item.title)}</b><span class="iv-muted">${esc(asOfText(item.at))}${item.symbol ? ` · ${esc(item.symbol)}` : ''}${item.unread ? ' · 안읽음' : ''}</span></li>`).join('')}</ul>`
    : '<p class="iv-muted">보고 없음</p>', { state: group.items.length ? null : 'unlinked' })).join('')
    + `<p class="iv-source">${esc(view.authorNote)}</p>`;
}

function researchBody(view, center) {
  const reports = center.getReports();
  const researchTypes = [REPORT_TYPE.PER_SYMBOL, REPORT_TYPE.DISCLOSURE, REPORT_TYPE.RISK, REPORT_TYPE.WEEKLY, REPORT_TYPE.MONTHLY];
  const groups = reports.byType.filter(group => researchTypes.includes(group.type));
  const journal = center.getExtra().journal;
  return `${groups.map(group => card(group.label, group.items.length
    ? `<ul class="iv-rows">${group.items.map(item => `<li><b>${esc(item.title)}</b><span class="iv-muted">${esc(asOfText(item.at))}</span></li>`).join('')}</ul>`
    : '<p class="iv-muted">자료 없음</p>', { state: group.items.length ? null : 'unlinked' })).join('')}
    ${card('투자 일지', journal.status === 'OK'
      ? `<ul class="iv-rows">${journal.items.map(item => `<li><b>${esc(item.title ?? item.ticker ?? '')}</b><span class="iv-muted">${esc(asOfText(item.at))} · ${esc(item.decision ?? '')}</span></li>`).join('')}</ul>`
      : '<p class="iv-muted">일지가 아직 없습니다.</p>', { state: journal.status })}`;
}

function extraBody(view, center) {
  const extra = center.getExtra();
  return `
    ${card('관심 종목', extra.watchlist.status === 'OK'
      ? `<div class="iv-chips">${extra.watchlist.items.map(item => `<span class="iv-chip">${esc(item.name ?? '')}<code>${esc(item.ticker ?? '')}</code></span>`).join('')}</div>
         <div class="iv-actions"><button class="iv-button" data-iv-action="request-analysis">선택 종목 버핏 분석 요청</button></div>`
      : '<p class="iv-muted">관심종목 블록이 비어 있습니다.</p>', { state: extra.watchlist.status })}
    ${card('배당금 캘린더', extra.dividendCalendar.status === 'OK'
      ? `<ul class="iv-rows">${extra.dividendCalendar.upcoming.map(event => `<li><b>${esc(event.name ?? event.ticker ?? '')}</b><span class="iv-muted">배당락 ${esc(event.exDate ?? '—')} · 지급 ${esc(event.payDate ?? '—')}</span></li>`).join('')}</ul>`
      : '<p class="iv-muted">배당 일정 원본이 연결되면 표시됩니다. 예상 배당을 계산해 채우지 않습니다.</p>', { state: extra.dividendCalendar.status })}
    ${card('연도별 목표 자산', extra.yearlyTargets.status === 'OK'
      ? `<ul class="iv-rows">${extra.yearlyTargets.items.map(item => `<li><b>${item.year}년</b><span>${money(item.target)}</span><span class="iv-muted">달성 ${pct(item.rate)}</span></li>`).join('')}</ul>`
      : '<p class="iv-muted">목표를 정하면 표시됩니다.</p>', { state: extra.yearlyTargets.status })}
    ${card('중요 공시 알림', extra.disclosureAlerts.status === 'OK'
      ? `<ul class="iv-rows">${extra.disclosureAlerts.items.map(item => `<li><b>${esc(item.title ?? '')}</b><span class="iv-muted">${esc(item.company ?? '')} · ${esc(item.source ?? '')}</span></li>`).join('')}</ul>`
      : '<p class="iv-muted">중요 공시 원본이 연결되면 표시됩니다.</p>', { state: extra.disclosureAlerts.status })}
    ${card('매매', `<p class="iv-muted">${esc(extra.trading.note)}</p>`, { state: 'locked' })}
    ${view ? '' : ''}`;
}

/**
 * @param {object} center createInvestmentCenter(...) 결과
 */
export function createInvestmentPanelView(center) {
  function view(section = 'summary') {
    const id = INVESTMENT_SECTIONS.some(item => item.id === section) ? section : 'summary';
    return {
      kind: 'investment',
      id,
      title: '주식연구소',
      subtitle: `버핏 CIO · ${center.dataMode === 'demo' ? '합성 예시(DEMO)' : '실데이터'} · 매매 기능 없음`,
      accent: '#3D6FD0',
      menus: INVESTMENT_SECTIONS.map(item => ({ ...item })),
      items: [],
      flags: { officeConnected: true, privateArea: true, approved: center.approved, dataMode: center.dataMode },
      checkedAt: new Date().toISOString()
    };
  }

  function body(section = 'summary') {
    if (!center) return '<p class="iv-muted">투자 센터가 연결되지 않았습니다.</p>';
    switch (section) {
      case 'holdings': return holdingsBody(center.getHoldings());
      case 'performance': return performanceBody(center.getPerformance());
      case 'market': return marketBody(center.getMarket());
      case 'reports': return reportsBody(center.getReports());
      case 'research': return researchBody(center.getReports(), center);
      case 'extra': return extraBody(null, center);
      case 'summary':
      default: return summaryBody(center.getSummary());
    }
  }

  return Object.freeze({ sections: INVESTMENT_SECTIONS, view, body });
}
