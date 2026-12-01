/**
 * 미리보기 진입점 — 주식연구소 인테리어 + 기능
 *
 * 왼쪽: 증권사 스타일 내부(4구역 · 9오브젝트). 오브젝트를 누르면 공통 패널이 해당 화면을 엽니다.
 * 오른쪽: 기능 화면(7-1~7-6). 모든 값은 합성 예시이며 값마다 '합성' 표시가 붙습니다.
 */

import { createInvestmentCenter } from '../index.mjs';
import { createInvestmentPanelView } from '../panel-view.mjs';
import { createFunctionalUpgrade } from '../../functional-upgrade/index.mjs';
import { DEMO_OFFICE, DEMO_INVESTMENT_INPUT } from '../../functional-upgrade/preview/preview-data.mjs';

export function start() {
  const state = { approved: false, mode: 'demo' };
  let center = null;
  let panelView = null;
  let upgrade = null;

  const interiorHost = document.querySelector('[data-interior]');
  const statusHost = document.querySelector('[data-status]');

  function build() {
    center = createInvestmentCenter({
      ...DEMO_INVESTMENT_INPUT,
      dataMode: state.mode,
      approved: state.approved
    });
    panelView = createInvestmentPanelView(center);
    if (!upgrade) {
      upgrade = createFunctionalUpgrade({
        office: DEMO_OFFICE,
        investment: panelView,
        dockHeight: 64
      });
      upgrade.attach(document, window);
    }
    renderInterior();
    renderStatus();
  }

  function renderInterior() {
    if (!interiorHost) return;
    interiorHost.innerHTML = center.getInterior({ asOf: DEMO_INVESTMENT_INPUT.sheetReadAt }).html;
    const legend = document.querySelector('[data-legend]');
    if (legend) legend.innerHTML = center.getInterior().legend;
  }

  function renderStatus() {
    if (!statusHost) return;
    const sheet = center.sheetStatus();
    statusHost.innerHTML = `
      <span class="pv-chip">데이터 모드 <b>${center.dataMode === 'demo' ? 'DEMO · 합성 예시' : 'LIVE'}</b></span>
      <span class="pv-chip">승인 계정 <b>${state.approved ? '예' : '아니오'}</b></span>
      <span class="pv-chip">주식수익률 탭 <b>${sheet.status === 'connected' ? '연결(예시)' : '미연결'}</b></span>
      <span class="pv-chip">매매 기능 <b>없음</b></span>`;
  }

  function toast(message) {
    const host = document.querySelector('[data-toast]');
    if (!host) return;
    host.textContent = message;
    host.hidden = false;
    window.setTimeout(() => { host.hidden = true; }, 2600);
  }

  document.addEventListener('click', event => {
    const objectEl = event.target.closest?.('[data-object-id]');
    if (objectEl) {
      const payload = center.click(objectEl.getAttribute('data-object-id'));
      if (!payload.ok) {
        toast(payload.reason === 'APPROVAL_REQUIRED'
          ? '승인 계정 전용입니다 — 오른쪽 위 "승인 계정"을 켜면 보유종목이 열립니다.'
          : `열 수 없음: ${payload.reason}`);
        return;
      }
      if (payload.view.open === 'staff') upgrade.openStaff(payload.view.staffId);
      else upgrade.openInvestment(payload.view.section);
      return;
    }

    const section = event.target.closest?.('[data-section]')?.getAttribute('data-section');
    if (section) { upgrade.openInvestment(section); return; }

    const action = event.target.closest?.('[data-action]')?.getAttribute('data-action');
    if (action === 'toggle-approval') {
      state.approved = !state.approved;
      build();
      toast(state.approved ? '승인 계정으로 표시했습니다(보유종목 모니터 열림)' : '승인 계정 해제 — 보유종목은 잠깁니다');
      return;
    }
    if (action === 'close-panel') { upgrade.close(); return; }
    if (action === 'open-summary') { upgrade.openInvestment('summary'); return; }
    if (action === 'request-analysis') {
      const request = center.requestAnalysis({ ticker: 'KRX:000001', name: '예시전자', question: '예시 분석 요청' });
      toast(`버핏 분석 요청 기록됨 · ${request.status} (매매 아님)`);
      return;
    }
    if (action === 'demo-quotes') {
      center.refreshQuotes(['KOSPI', 'KOSDAQ', 'NASDAQ', 'USDKRW']).then(board => {
        toast(`시세 갱신 · 성공 ${board.ok} · 실패/잠금 ${board.failed}`);
      });
      return;
    }
    const ivAction = event.target.closest?.('[data-iv-action]')?.getAttribute('data-iv-action');
    if (ivAction === 'request-analysis') {
      const request = center.requestAnalysis({ ticker: 'KRX:000001', name: '예시전자', question: '예시 분석 요청' });
      toast(`버핏 분석 요청 기록됨 · ${request.status} (매매 아님)`);
    }
  });

  const nav = document.querySelector('[data-nav]');
  if (nav) {
    nav.addEventListener('click', event => {
      const button = event.target.closest('[data-nav-section]');
      if (button) upgrade.openInvestment(button.getAttribute('data-nav-section'));
    });
  }

  build();
  window.__investmentPreview = { center: () => center, upgrade: () => upgrade };
  return { get center() { return center; } };
}
