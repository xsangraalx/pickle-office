/**
 * INVESTMENT-CENTER v3.2 | 3탭 화면 그리기 (DOM)
 *
 * `three-tabs.mjs` 가 만든 값(모델)만 그립니다. 판정·계산은 모델에서 끝났으므로
 * 이 파일에는 숫자를 만드는 코드가 없습니다.
 *
 * 디자인(2026-12-06 승인 시안 `stock-lab-stylish-v2`)
 *  - 화이트 머리글 + 3색 컬러 알약 탭(내 종목 딥네이비 · 단타 후보 에메랄드 · 공시·뉴스 앰버)
 *  - 아이콘이 붙은 3지표 카드, `오늘 볼 것` 그라데이션 배너와 **누르면 이동하는 컬러 칩**
 *  - 종목 카드: 수익률 배지 + 3줄 아이콘 인사이트 + 역할별 컬러 액션 버튼 3개
 *  - 하단 퍼플→코랄 그라데이션 `+ 거래 기록`
 *
 * 안전 규칙
 *  - 공시·뉴스 제목처럼 **바깥에서 온 문자열은 textContent 로만** 넣습니다(innerHTML 금지).
 *  - 외부 링크는 `rel="noopener noreferrer"` + `target="_blank"`.
 *  - 주문 버튼은 만들지 않습니다(명세 §3 · 화면에 `주문 기능 없음` 상시 표시).
 */

import { TAB, TABS, buildThreeTabsView } from '../three-tabs.mjs';
import { MODE, MODE_META, normalizeMode } from '../modes.mjs';

const DATE_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });

function todayKST(clock = () => Date.now()) {
  return DATE_FMT.format(new Date(clock()));
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of [].concat(children)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

/* 아이콘 ------------------------------------------------------------------ */
const SVG_NS = 'http://www.w3.org/2000/svg';
const ICONS = {
  wallet: [
    ['rect', { x: '3', y: '6', width: '18', height: '13', rx: '3.2' }],
    ['path', { d: 'M3 10.5h18' }],
    ['circle', { cx: '17', cy: '15', r: '1.3' }]
  ],
  trend: [
    ['path', { d: 'M4 16.2l4.8-4.9 3.4 3.1L20 7' }],
    ['path', { d: 'M20 11.6V7h-4.6' }]
  ],
  coins: [
    ['ellipse', { cx: '9', cy: '7', rx: '5', ry: '2.6' }],
    ['path', { d: 'M4 7v3.8c0 1.4 2.2 2.6 5 2.6s5-1.2 5-2.6V7' }],
    ['ellipse', { cx: '16', cy: '14.4', rx: '4.4', ry: '2.3' }],
    ['path', { d: 'M11.6 14.4V18c0 1.3 2 2.3 4.4 2.3s4.4-1 4.4-2.3v-3.6' }]
  ],
  bulb: [
    ['path', { d: 'M9.4 18h5.2' }],
    ['path', { d: 'M10.4 21h3.2' }],
    ['path', { d: 'M12 3a6 6 0 0 0-3.4 10.9c.6.5.9 1.1 1 1.8h4.8c.1-.7.4-1.3 1-1.8A6 6 0 0 0 12 3z' }]
  ],
  target: [
    ['circle', { cx: '12', cy: '12', r: '7.2' }],
    ['circle', { cx: '12', cy: '12', r: '2.6' }],
    ['path', { d: 'M12 1.8v2.6M12 19.6v2.6M1.8 12h2.6M19.6 12h2.6' }]
  ],
  calendar: [
    ['rect', { x: '3.4', y: '5', width: '17.2', height: '15.4', rx: '3.2' }],
    ['path', { d: 'M8 3v4M16 3v4M3.4 10.4h17.2' }]
  ],
  glasses: [
    ['circle', { cx: '6.8', cy: '13.6', r: '3.6' }],
    ['circle', { cx: '17.2', cy: '13.6', r: '3.6' }],
    ['path', { d: 'M10.4 13.1h3.2M3.2 13.2 4 8.2h2.6M20.8 13.2 20 8.2h-2.6' }]
  ]
};

function icon(name, cls = 'sl3-icon') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', cls);
  for (const [tag, attrs] of ICONS[name] ?? []) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    svg.append(node);
  }
  return svg;
}

const METRIC_ICON = { totalValue: 'wallet', todayPnl: 'trend', realizedPnl: 'coins' };
const LINE_ICON = { '①': 'bulb', '②': 'target', '③': 'calendar' };
const TAB_TONE = { [TAB.HOLDINGS]: 'navy', [TAB.SWING]: 'emerald', [TAB.FEED]: 'amber' };

function noteNode(item) {
  return el('p', { class: 'sl3-note', dataset: { tone: item.tone ?? 'info' }, text: item.text });
}

function toneOf(value) {
  return value === null || value === undefined ? 'neutral' : value > 0 ? 'up' : value < 0 ? 'down' : 'neutral';
}

/**
 * 3탭 화면 하나를 만듭니다.
 *
 * @param {object} options
 * @param {object} options.source              데이터·동작 공급자(아래 shape)
 * @param {Element} [options.pageHost]   Set only for the dedicated workspace route.
 * @param {Function} [options.clock]
 */
export function createStockLabScreen({ source, pageHost = null, clock = () => Date.now() } = {}) {
  if (!source || typeof source.load !== 'function') throw new Error('SOURCE_REQUIRED');

  let view = buildThreeTabsView({});
  let mode = MODE.DAY;
  let tab = TAB.HOLDINGS;
  let expanded = new Set();
  let feedFilter = null;
  let busy = false;
  let destroyed = false;

  /* ---------------------------------------------------------------- DOM */
  const closeBtn = pageHost ? null : el('button', { class: 'sl3-close', type: 'button', text: '닫기' });
  const headTitle = el('b', { text: '주식연구소' });
  const headSub = el('small', { text: '기록·판정 전용 · 주문 기능 없음' });
  const tabBar = el('nav', { class: 'sl3-tabs', role: 'tablist', 'aria-label': '주식연구소 탭' });
  const panelHoldings = el('section', { class: 'sl3-panel', role: 'tabpanel', dataset: { panel: TAB.HOLDINGS } });
  const panelSwing = el('section', { class: 'sl3-panel', role: 'tabpanel', dataset: { panel: TAB.SWING } });
  const panelFeed = el('section', { class: 'sl3-panel', role: 'tabpanel', dataset: { panel: TAB.FEED } });
  const body = el('div', { class: 'sl3-body' }, [panelHoldings, panelSwing, panelFeed]);
  const addBtn = el('button', { class: 'sl3-add', type: 'button', text: '+ 거래 기록' });
  const live = el('p', { class: 'sl3-sr', 'aria-live': 'polite' });

  /* 입력 시트 ------------------------------------------------------------ */
  const textInput = el('textarea', {
    id: 'sl3-natural',
    placeholder: '예) 삼성전자 400주 7만원 매수',
    autocomplete: 'off',
    maxlength: '120'
  });
  const examples = el('div', { class: 'sl3-examples' });
  const resultBox = el('div', { class: 'sl3-result' });
  const naturalSubmit = el('button', { class: 'sl3-submit', type: 'button', text: '기록하기' });

  const manualOpen = el('button', { class: 'sl3-ghost', type: 'button', text: '직접 입력(날짜·종목·수량·단가)' });
  const manualFields = el('div', { class: 'sl3-manual', hidden: true });
  const dateInput = el('input', { id: 'sl3-date', type: 'date', value: todayKST(clock) });
  const tickerInput = el('input', { id: 'sl3-ticker', inputmode: 'numeric', placeholder: '6자리 코드', maxlength: '6', autocomplete: 'off' });
  const nameInput = el('input', { id: 'sl3-name', placeholder: '종목명(선택)', autocomplete: 'off' });
  const sideSelect = el('select', { id: 'sl3-side' }, [el('option', { value: 'buy', text: '매수' }), el('option', { value: 'sell', text: '매도' })]);
  const qtyInput = el('input', { id: 'sl3-qty', type: 'number', min: '1', step: '1', inputmode: 'numeric', placeholder: '수량(주)' });
  const priceInput = el('input', { id: 'sl3-price', type: 'number', min: '1', step: '1', inputmode: 'numeric', placeholder: '1주당 단가(원)' });
  const feeInput = el('input', { id: 'sl3-fee', type: 'number', min: '0', step: '1', inputmode: 'numeric', placeholder: '수수료(모르면 비움)' });
  const manualSubmit = el('button', { class: 'sl3-submit', type: 'button', text: '이 거래 기록' });
  const formSlot = el('div', { class: 'sl3-form-slot' });
  const inputSheet = el('div', { class: 'sl3-input', role: 'dialog', 'aria-label': '거래 기록', dataset: { open: 'false' } }, [
    el('div', { class: 'sl3-input-head' }, [
      el('div', {}, [el('b', { text: '거래 기록' }), el('small', { text: '이미 체결된 거래를 적는 곳입니다 · 주문이 아닙니다' })]),
      el('button', { class: 'sl3-close', type: 'button', text: '닫기', onclick: () => setInputOpen(false) })
    ]),
    el('div', { class: 'sl3-input-body' }, [
      el('label', { class: 'sl3-field', for: 'sl3-natural' }, [el('span', { text: '한 줄로 적기' }), textInput]),
      examples,
      naturalSubmit,
      resultBox,
      manualOpen,
      manualFields,
      formSlot
    ])
  ]);

  const sheet = el('section', { class: 'sl3-sheet', role: pageHost ? null : 'dialog', 'aria-modal': pageHost ? null : 'true', 'aria-label': '주식연구소 3탭' }, [
    el('header', { class: 'sl3-head' }, [
      el('div', { class: 'sl3-title' }, [headTitle, headSub]),
      tabBar,
      closeBtn
    ]),
    body,
    addBtn,
    inputSheet,
    live
  ]);
  const backdrop = pageHost ? null : el('div', { class: 'sl3-backdrop' });
  const root = el('div', { class: pageHost ? 'sl3 sl3--page' : 'sl3', dataset: { open: 'false' } }, [backdrop, sheet]);

  manualFields.append(
    el('div', { class: 'sl3-row' }, [
      el('label', { class: 'sl3-field', for: 'sl3-date' }, [el('span', { text: '거래일' }), dateInput]),
      el('label', { class: 'sl3-field', for: 'sl3-side' }, [el('span', { text: '구분' }), sideSelect])
    ]),
    el('div', { class: 'sl3-row' }, [
      el('label', { class: 'sl3-field', for: 'sl3-ticker' }, [el('span', { text: '종목코드' }), tickerInput]),
      el('label', { class: 'sl3-field', for: 'sl3-name' }, [el('span', { text: '종목명' }), nameInput])
    ]),
    el('div', { class: 'sl3-row' }, [
      el('label', { class: 'sl3-field', for: 'sl3-qty' }, [el('span', { text: '수량(주)' }), qtyInput]),
      el('label', { class: 'sl3-field', for: 'sl3-price' }, [el('span', { text: '1주당 단가(원)' }), priceInput])
    ]),
    el('label', { class: 'sl3-field', for: 'sl3-fee' }, [el('span', { text: '수수료(원) — 모르면 비워 두세요' }), feeInput]),
    manualSubmit
  );

  /* ---------------------------------------------------------------- 동작 */
  function announce(text) {
    live.textContent = String(text ?? '');
  }

  function setInputOpen(open) {
    inputSheet.dataset.open = open ? 'true' : 'false';
    inputSheet.setAttribute('aria-hidden', open ? 'false' : 'true');
    try { inputSheet.inert = !open; } catch (error) { /* 구형 브라우저 무시 */ }
    if (open) {
      try { textInput.focus({ preventScroll: true }); } catch (error) { /* 무시 */ }
    }
  }

  function setTab(next, { keepFilter = false } = {}) {
    tab = TABS.some(entry => entry.id === next) ? next : TAB.HOLDINGS;
    if (!keepFilter) feedFilter = null;
    view.activeTab = tab;
    paint();
  }

  function setMode(next) {
    mode = normalizeMode(next);
    announce(`${MODE_META[mode].label} 기준으로 다시 판정합니다.`);
    Promise.resolve(source.onMode ? source.onMode(mode) : null)
      .then(() => refresh({ keepMode: true }))
      .catch(error => announce(String(error?.message ?? error)));
  }

  /** 배너 컬러 칩 — 해당 탭(과 단타 기준)으로 바로 이동합니다. */
  function gotoQuick(chip) {
    feedFilter = null;
    if (chip.tab === TAB.FEED) {
      setTab(TAB.FEED);
      announce(chip.count === null ? '공시·뉴스 탭을 엽니다.' : `새 공시 ${chip.count}건을 봅니다.`);
      return;
    }
    setTab(TAB.SWING);
    if (chip.mode && chip.mode !== mode) setMode(chip.mode);
    else announce(`${MODE_META[mode].label} 후보를 봅니다.`);
  }

  function scrollToCards() {
    const target = panelHoldings.querySelector('.sl3-cards');
    if (target && typeof target.scrollIntoView === 'function') {
      try { target.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (error) { /* 무시 */ }
    }
  }

  function toggleDetail(ticker) {
    if (ticker === null || ticker === undefined) return;
    if (expanded.has(ticker)) expanded.delete(ticker); else expanded.add(ticker);
    paint();
  }

  /** 카드의 `+ 매수/매도 기록` — 종목명을 미리 채운 입력창을 엽니다. */
  function startRecordFor(card) {
    textInput.value = `${card.name} `;
    nameInput.value = card.name ?? '';
    tickerInput.value = card.ticker ?? '';
    manualFields.hidden = true;
    resultBox.replaceChildren();
    setInputOpen(true);
    try { textInput.setSelectionRange(textInput.value.length, textInput.value.length); } catch (error) { /* 무시 */ }
    announce(`${card.name} 거래를 기록합니다. 수량·단가·매수/매도를 이어 적어 주세요.`);
  }

  /** 카드의 `공시 보기` — 공시·뉴스 탭에서 그 종목만 걸러 봅니다. */
  function openDisclosure(card) {
    feedFilter = { ticker: card.ticker ?? null, name: card.name ?? null };
    setTab(TAB.FEED, { keepFilter: true });
    announce(`${card.name} 관련 공시·뉴스만 봅니다.`);
  }

  function paintTabs() {
    tabBar.replaceChildren(...view.tabs.map(entry => el('button', {
      class: 'sl3-tab',
      type: 'button',
      role: 'tab',
      'aria-selected': entry.id === tab ? 'true' : 'false',
      title: entry.hint,
      dataset: { tab: entry.id, tone: TAB_TONE[entry.id] ?? 'navy' },
      onclick: () => setTab(entry.id)
    }, [
      el('span', { class: 'sl3-tab-label' }, [
        entry.label,
        Number.isFinite(entry.count) && entry.count > 0 ? el('span', { class: 'sl3-count', text: String(entry.count) }) : null
      ]),
      el('small', { class: 'sl3-sr', text: entry.hint })
    ])));
  }

  function paintMetrics() {
    return el('dl', { class: 'sl3-metrics' }, view.holdings.metrics.map(metric => el('div', { class: 'sl3-metric', dataset: { metric: metric.id, tone: metric.tone } }, [
      el('div', { class: 'sl3-metric-top' }, [
        el('span', { class: 'sl3-metric-icon', dataset: { metric: metric.id } }, [icon(METRIC_ICON[metric.id] ?? 'wallet')]),
        el('dt', { text: metric.label })
      ]),
      el('dd', {
        class: metric.value === null ? 'is-empty' : metric.tone === 'up' ? 'is-up' : metric.tone === 'down' ? 'is-down' : '',
        text: metric.text
      }),
      metric.note ? el('p', { class: 'sl3-sub', text: metric.note }) : null
    ])));
  }

  function paintTodayBanner() {
    const banner = view.holdings.todayBanner;
    if (!banner) return null;
    return el('section', { class: 'sl3-today' }, [
      el('div', { class: 'sl3-today-head' }, [
        el('span', { class: 'sl3-today-icon' }, [icon('glasses')]),
        el('div', { class: 'sl3-today-title' }, [
          el('b', { text: banner.title }),
          el('small', { text: banner.subtitle })
        ])
      ]),
      el('div', { class: 'sl3-today-chips' }, banner.chips.map(chip => el('button', {
        class: 'sl3-quick',
        type: 'button',
        dataset: { tone: chip.tone, chip: chip.id },
        text: chip.text,
        onclick: () => gotoQuick(chip)
      }))),
      el('button', {
        class: 'sl3-today-more',
        type: 'button',
        'aria-label': '종목 카드로 이동',
        text: '›',
        onclick: scrollToCards
      }),
      banner.fine ? el('p', { class: 'sl3-today-fine', text: banner.fine }) : null,
      ...banner.notes.map(noteNode)
    ]);
  }

  function paintActions(card, isOpen) {
    return el('div', { class: 'sl3-actions' }, [
      el('button', {
        class: 'sl3-act',
        type: 'button',
        dataset: { tone: 'indigo', action: 'record' },
        text: '+ 매수/매도 기록',
        onclick: () => startRecordFor(card)
      }),
      el('button', {
        class: 'sl3-act',
        type: 'button',
        dataset: { tone: 'teal', action: 'disclosure' },
        text: '공시 보기',
        onclick: () => openDisclosure(card)
      }),
      el('button', {
        class: 'sl3-act',
        type: 'button',
        dataset: { tone: 'slate', action: 'detail' },
        'aria-expanded': isOpen ? 'true' : 'false',
        text: isOpen ? '상세 접기' : '상세 펼치기',
        onclick: () => toggleDetail(card.ticker)
      })
    ]);
  }

  function paintHoldingCard(card) {
    const isOpen = expanded.has(card.ticker);
    const priceTone = card.priceText === '시세 미확인' ? 'is-empty' : card.detail.pnl > 0 ? 'is-up' : card.detail.pnl < 0 ? 'is-down' : '';

    const top = el('div', { class: 'sl3-card-top' }, [
      el('span', { class: 'sl3-logo', dataset: { tone: card.changeTone }, 'aria-hidden': 'true', text: card.initial }),
      el('div', { class: 'sl3-ident' }, [
        el('div', { class: 'sl3-name' }, [
          el('b', { text: card.name }),
          card.code ? el('span', { class: 'sl3-code', text: card.code }) : null
        ]),
        el('span', { class: `sl3-price ${priceTone}`, text: card.priceText }),
        card.changeText ? el('span', { class: `sl3-change is-${card.changeTone}`, text: card.changeText }) : null
      ]),
      card.ratePill
        ? el('div', { class: `sl3-rate is-${card.ratePill.tone}`, dataset: { tone: card.ratePill.tone } }, [
          el('small', { text: card.ratePill.label }),
          el('b', { text: card.ratePill.text })
        ])
        : null
    ]);

    const lines = el('ul', { class: 'sl3-lines' }, card.lines.map(line => el('li', { class: 'sl3-line' }, [
      el('span', { class: 'sl3-line-icon' }, [icon(LINE_ICON[line.no] ?? 'bulb')]),
      el('span', { class: 'sl3-no sl3-sr', text: line.no }),
      el('span', { class: 'sl3-label', text: line.label }),
      el('span', {
        class: `sl3-text${line.no !== '②' && !line.detail ? ' is-muted' : line.no === '②' && line.detail?.tone ? ` is-${line.detail.tone}` : ''}`,
        text: line.text
      })
    ])));

    const detail = el('div', { class: 'sl3-detail' }, [
      el('div', {}, [el('span', { text: '평가금액' }), el('b', { text: card.detail.value === null ? '—' : card.quote.text === '시세 미확인' ? '시세 미확인' : `${Math.round(card.detail.value).toLocaleString('ko-KR')}원` })]),
      el('div', {}, [el('span', { text: '평가손익' }), el('b', { text: `${card.detail.pnlText} (${card.detail.returnText})` })]),
      el('div', {}, [el('span', { text: '매입금액' }), el('b', { text: Number.isFinite(card.detail.cost) ? `${Math.round(card.detail.cost).toLocaleString('ko-KR')}원` : '—' })]),
      el('div', {}, [el('span', { text: '보유 수량' }), el('b', { text: `${card.quantity}주` })]),
      el('div', {}, [el('span', { text: '평단' }), el('b', { text: Number.isFinite(card.detail.avgCost) ? `${Math.round(card.detail.avgCost).toLocaleString('ko-KR')}원` : '—' })]),
      el('div', {}, [el('span', { text: '현재가' }), el('b', { text: card.priceText })]),
      el('p', { class: 'sl3-fine', text: card.quote.note ? `${card.quote.note} · ${card.detail.priceSource ?? '출처 미확인'}` : '시세가 없어 평가손익을 계산하지 않았습니다.' })
    ]);

    return el('article', { class: 'sl3-card', dataset: { ticker: card.ticker ?? '', expanded: isOpen ? 'true' : 'false' } }, [
      el('div', { class: 'sl3-card-body' }, [top, lines]),
      paintActions(card, isOpen),
      detail
    ]);
  }

  function paintHoldings() {
    const parts = [paintMetrics()];
    const banner = paintTodayBanner();
    if (banner) parts.push(banner);

    if (view.holdings.empty) {
      parts.push(el('div', { class: 'sl3-empty' }, [
        el('b', { text: view.holdings.empty.title }),
        el('p', { text: view.holdings.empty.body }),
        el('code', { text: view.holdings.empty.example })
      ]));
    } else {
      parts.push(el('div', { class: 'sl3-cards' }, view.holdings.cards.map(paintHoldingCard)));
    }
    parts.push(el('p', {
      class: 'sl3-fine sl3-legacy',
      text: '기존 7개 화면(투자 현황·보유 종목·수익률·시장 분석·버핏 보고·추가 관리·인테리어)은 마을 화면의 `주식연구소 내부` 에서 그대로 열립니다.'
    }));
    panelHoldings.replaceChildren(...parts);
  }

  function paintSwing() {
    const meta = MODE_META[view.swing.mode];
    const toggle = el('div', { class: 'sl3-toggle', role: 'group', 'aria-label': '단타 기준 선택' }, view.swing.toggle.map(option => el('button', {
      type: 'button',
      'aria-pressed': option.active ? 'true' : 'false',
      dataset: { mode: option.id, target: option.bands.target },
      text: option.label,
      onclick: () => { if (option.id !== view.swing.mode) setMode(option.id); }
    })));

    const parts = [
      toggle,
      el('div', { class: 'sl3-mode-meta' }, [
        el('span', { class: 'sl3-chip', dataset: { tone: 'target' }, text: `목표 ${view.swing.bands.target}` }),
        el('span', { class: 'sl3-chip', dataset: { tone: 'stop' }, text: `손절 ${view.swing.bands.stop}` }),
        el('span', { class: 'sl3-chip', text: '관리종목·유상증자·적자 공시 자동 제외' })
      ]),
      el('p', { class: 'sl3-focus', text: `중심: ${meta.focus}` }),
      el('p', { class: 'sl3-order-note', text: view.swing.notice })
    ];

    if (view.swing.cards.length > 0) {
      parts.push(el('div', { class: 'sl3-cards' }, view.swing.cards.map(card => el('article', { class: 'sl3-card', dataset: { ticker: card.ticker ?? '' } }, [
        el('div', { class: 'sl3-card-body' }, [
          el('div', { class: 'sl3-card-top' }, [
            el('span', { class: 'sl3-logo', dataset: { tone: 'neutral' }, 'aria-hidden': 'true', text: String(card.name ?? card.ticker ?? '?').trim().slice(0, 1) || '?' }),
            el('div', { class: 'sl3-ident' }, [
              el('div', { class: 'sl3-name' }, [
                el('b', { text: card.name }),
                card.ticker ? el('span', { class: 'sl3-code', text: card.ticker }) : null,
                card.stage ? el('span', { class: 'sl3-stage', text: card.stage }) : null
              ]),
              el('span', { class: card.price === null ? 'sl3-price is-empty' : 'sl3-price', text: card.priceText })
            ])
          ]),
          el('ul', { class: 'sl3-lines' }, [
            el('li', { class: 'sl3-line' }, [el('span', { class: 'sl3-line-icon' }, [icon('bulb')]), el('span', { class: 'sl3-no sl3-sr', text: '①' }), el('span', { class: 'sl3-label', text: '선정 이유' }), el('span', { class: 'sl3-text', text: card.reason ?? '값 없음' })]),
            el('li', { class: 'sl3-line' }, [el('span', { class: 'sl3-line-icon' }, [icon('target')]), el('span', { class: 'sl3-no sl3-sr', text: '②' }), el('span', { class: 'sl3-label', text: '참고 기준선' }), el('span', { class: 'sl3-text', text: card.bandText ?? '현재가 없어 계산하지 않음' })]),
            el('li', { class: 'sl3-line' }, [el('span', { class: 'sl3-line-icon' }, [icon('calendar')]), el('span', { class: 'sl3-no sl3-sr', text: '③' }), el('span', { class: 'sl3-label', text: '확인할 것' }), el('span', { class: 'sl3-text', text: card.materialLine ?? card.newsLine ?? '확인된 재료 없음' })])
          ])
        ]),
        el('div', { class: 'sl3-detail' }, [
          el('p', { class: 'sl3-fine', text: card.quoteNote ? `${card.quoteNote} · 지연 시세는 매매 신호가 아닙니다.` : '시세 출처 미확인' })
        ])
      ]))));
    } else if (view.swing.emptyNote) {
      parts.push(el('div', { class: 'sl3-empty' }, [el('b', { text: '아직 후보를 계산하지 않았습니다' }), el('p', { text: view.swing.emptyNote })]));
    } else {
      parts.push(el('div', { class: 'sl3-empty' }, [
        el('b', { text: '오늘 기준을 넘은 후보가 없습니다' }),
        el('p', { text: view.swing.counts ? `판정 ${view.swing.counts.input}종목 · 제외 ${view.swing.counts.rejected} · 안전장치 ${view.swing.counts.safetyExcluded}` : '판정할 값이 없습니다.' })
      ]));
    }

    if (view.swing.safetyExcluded.length > 0) {
      parts.push(el('div', { class: 'sl3-banner' }, view.swing.safetyExcluded.slice(0, 5).map(item => noteNode({
        tone: 'warn',
        text: `${item.name ?? item.ticker} — ${item.reasons.join('·')} 제외`
      }))));
    }
    panelSwing.replaceChildren(...parts);
  }

  function matchesFilter(row, filter) {
    if (!filter) return true;
    const names = [filter.ticker, filter.name].filter(Boolean).map(value => String(value));
    if (names.length === 0) return true;
    const matched = Array.isArray(row.matched) ? row.matched.map(value => String(value)) : [];
    if (matched.some(value => names.includes(value))) return true;
    const title = String(row.title ?? '');
    return filter.name ? title.includes(String(filter.name)) : false;
  }

  function paintFeed() {
    const filterBar = feedFilter
      ? el('div', { class: 'sl3-feed-filter' }, [
        el('span', { text: `${feedFilter.name ?? feedFilter.ticker} 관련만` }),
        el('button', {
          class: 'sl3-feed-clear',
          type: 'button',
          text: '전체 보기',
          onclick: () => { feedFilter = null; paint(); }
        })
      ])
      : null;

    const rows = view.feed.rows.filter(row => matchesFilter(row, feedFilter));

    if (rows.length === 0) {
      const empty = el('div', { class: 'sl3-empty' }, [
        el('b', {
          text: feedFilter
            ? `${feedFilter.name ?? feedFilter.ticker} 관련 공시·뉴스가 없습니다`
            : view.feed.status === 'OK' ? '새 공시·기사가 없습니다' : '아직 수집되지 않았습니다'
        }),
        el('p', { text: view.feed.emptyNote ?? '보유·관심 종목의 공시와 기사를 워커가 모아 오면 여기에 쌓입니다.' })
      ]);
      panelFeed.replaceChildren(...[filterBar, empty].filter(Boolean));
      return;
    }

    const list = el('div', { class: 'sl3-feed' }, rows.map(row => {
      const content = [
        el('div', { class: 'sl3-feed-top' }, [
          el('span', { class: 'sl3-badge', dataset: { kind: row.badge.id }, text: row.badge.label }),
          el('span', { text: row.outlet ?? '' }),
          el('span', { text: row.at ? new Date(Date.parse(row.at) + 9 * 3600000).toISOString().slice(5, 16).replace('T', ' ') : '' })
        ]),
        el('span', { class: 'sl3-feed-title', text: row.title ?? '' }),
        row.impact && row.impactSource === 'inference' ? el('span', { class: 'sl3-feed-impact', text: `AI 추정: ${row.impact}` }) : null
      ];
      return row.url
        ? el('a', { class: 'sl3-feed-row', href: row.url, target: '_blank', rel: 'noopener noreferrer' }, content)
        : el('div', { class: 'sl3-feed-row' }, content);
    }));
    panelFeed.replaceChildren(...[filterBar, list].filter(Boolean));
  }

  function paint() {
    if (destroyed) return;
    paintTabs();
    guarded(paintHoldings, panelHoldings, '내 종목');
    guarded(paintSwing, panelSwing, '단타 후보');
    guarded(paintFeed, panelFeed, '공시·뉴스');
    for (const panel of [panelHoldings, panelSwing, panelFeed]) {
      panel.dataset.active = panel.dataset.panel === tab ? 'true' : 'false';
    }
    addBtn.hidden = tab !== TAB.HOLDINGS;
    headSub.textContent = '기록·판정 전용 · 주문 기능 없음';
  }

  function guarded(fn, panel, label) {
    try {
      fn();
    } catch (error) {
      panel.replaceChildren(el('div', { class: 'sl3-empty' }, [
        el('b', { text: `${label} 화면을 그리지 못했습니다` }),
        el('p', { text: String(error?.message ?? error) })
      ]));
    }
  }

  /** 데이터를 다시 읽어 화면을 갱신합니다. `force` 일 때만 저장소를 다시 읽습니다. */
  async function refresh({ keepMode = false, force = false } = {}) {
    if (busy) return view;
    busy = true;
    try {
      const data = await source.load({ mode, force });
      view = buildThreeTabsView({
        summary: data.summary,
        holdings: data.holdings,
        feed: data.feed,
        swingItems: data.swingItems ?? null,
        mode: keepMode ? mode : (data.mode ?? mode),
        tab,
        session: data.session ?? source.session?.() ?? null,
        status: data.status ?? source.status?.() ?? null,
        trades: data.trades ?? 0,
        opening: data.opening ?? 0
      });
      mode = view.swing.mode;
      paint();
      return view;
    } catch (error) {
      announce(`불러오지 못했습니다: ${error?.message ?? error}`);
      view = buildThreeTabsView({});
      paint();
      return view;
    } finally {
      busy = false;
    }
  }

  function showResult(result) {
    const nodes = [];
    if (result?.applied?.length) {
      const trade = result.applied[0].trade;
      nodes.push(noteNode({ tone: 'info', text: `${trade?.name ?? trade?.ticker ?? '거래'} ${trade?.quantity ?? ''}주 기록 완료` }));
    }
    for (const question of result?.questions ?? []) nodes.push(noteNode({ tone: 'warn', text: question.question ?? '확인이 필요합니다.' }));
    for (const issue of result?.issues ?? []) {
      if (issue.code === 'FEE_POLICY_UNKNOWN') nodes.push(noteNode({ tone: 'lock', text: `수수료: ${issue.note ?? '검증표가 없어 추정하지 않았습니다.'}` }));
      else if (issue.code === 'DATE_MISSING') nodes.push(noteNode({ tone: 'warn', text: '거래일을 확인해 주세요. 날짜를 만들지 않았습니다.' }));
      else if (issue.code === 'OVERSOLD') nodes.push(noteNode({ tone: 'warn', text: '보유 수량보다 많이 매도할 수 없습니다.' }));
      else if (issue.code === 'DUPLICATE_TRADE') nodes.push(noteNode({ tone: 'lock', text: '같은 거래가 이미 있습니다.' }));
    }
    if (nodes.length === 0) nodes.push(noteNode({ tone: 'info', text: '처리했습니다.' }));
    resultBox.replaceChildren(...nodes);
  }

  async function runRecord() {
    const text = textInput.value.trim();
    if (!text) { announce('기록할 내용을 한 줄로 적어 주세요.'); return; }
    naturalSubmit.disabled = true;
    try {
      const result = await source.record(text);
      showResult(result);
      if ((result?.applied ?? []).length > 0) {
        textInput.value = '';
        await refresh({ keepMode: true });
      }
    } catch (error) {
      resultBox.replaceChildren(noteNode({ tone: 'warn', text: `기록하지 못했습니다: ${error?.message ?? error}` }));
    } finally {
      naturalSubmit.disabled = false;
    }
  }

  async function runManual() {
    manualSubmit.disabled = true;
    try {
      const fields = {
        date: dateInput.value || null,
        ticker: tickerInput.value.trim() || null,
        name: nameInput.value.trim() || null,
        side: sideSelect.value,
        quantity: Number(qtyInput.value),
        price: Number(priceInput.value),
        fee: feeInput.value === '' ? null : Number(feeInput.value)
      };
      if (!fields.ticker && fields.name) fields.ticker = source.resolveTicker?.(fields.name) ?? null;
      if (!fields.ticker) {
        resultBox.replaceChildren(noteNode({ tone: 'warn', text: '6자리 종목코드를 확인해 주세요(코드를 만들지 않습니다).' }));
        return;
      }
      const result = await source.addTrade(fields);
      showResult(result);
      if (result?.ok) {
        qtyInput.value = '';
        priceInput.value = '';
        feeInput.value = '';
        await refresh({ keepMode: true });
      }
    } catch (error) {
      resultBox.replaceChildren(noteNode({ tone: 'warn', text: `기록하지 못했습니다: ${error?.message ?? error}` }));
    } finally {
      manualSubmit.disabled = false;
    }
  }

  /* 보조 폼 — 검증 수수료 폼(`trade-form.mjs`)은 수수료율 검증표가 있을 때만 엽니다. */
  let unmountForm = null;
  async function mountVerifiedForm() {
    if (!source.mountVerifiedForm) {
      formSlot.replaceChildren(noteNode({ tone: 'lock', text: '수수료율 검증표가 아직 없어 검증 폼은 잠겨 있습니다. 위 한 줄·직접 입력으로 기록할 수 있습니다.' }));
      return;
    }
    try {
      unmountForm = await source.mountVerifiedForm(formSlot);
    } catch (error) {
      formSlot.replaceChildren(noteNode({ tone: 'warn', text: `검증 폼을 열지 못했습니다: ${error?.message ?? error}` }));
    }
  }

  /* 이벤트 ---------------------------------------------------------------- */
  closeBtn?.addEventListener('click', () => close());
  backdrop?.addEventListener('click', () => close());
  addBtn.addEventListener('click', () => { setInputOpen(true); manualFields.hidden = true; });
  naturalSubmit.addEventListener('click', runRecord);
  textInput.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      runRecord();
    }
  });
  manualOpen.addEventListener('click', () => {
    manualFields.hidden = !manualFields.hidden;
    if (!manualFields.hidden && !formSlot.childElementCount) mountVerifiedForm();
  });
  manualSubmit.addEventListener('click', runManual);
  examples.addEventListener('click', event => {
    const button = event.target.closest('[data-example]');
    if (!button) return;
    textInput.value = button.dataset.example;
    try { textInput.focus(); } catch (error) { /* 무시 */ }
  });
  for (const sample of ['삼성전자 400주 7만원 매수', '보유 종목 10주 12,500원 매도', '관심종목에 삼성전자 추가']) {
    examples.append(el('button', { class: 'sl3-example', type: 'button', dataset: { example: sample }, text: sample }));
  }
  function onKeydown(event) {
    if (event.key === 'Escape') {
      if (inputSheet.dataset.open === 'true') setInputOpen(false);
      else if (!pageHost) close();
    }
  }
  document.addEventListener('keydown', onKeydown);

  function open() {
    root.dataset.open = 'true';
    feedFilter = null;
    if (pageHost) pageHost.replaceChildren(root);
    else document.body.append(root);
    refresh({ force: true }).then(() => { try { closeBtn?.focus({ preventScroll: true }); } catch (error) { /* 무시 */ } });
  }

  function close() {
    root.dataset.open = 'false';
    setInputOpen(false);
    if (typeof source.onClose === 'function') source.onClose();
  }

  function destroy() {
    destroyed = true;
    document.removeEventListener('keydown', onKeydown);
    if (typeof unmountForm === 'function') { try { unmountForm(); } catch (error) { /* 무시 */ } }
    root.remove();
  }

  return Object.freeze({
    root,
    open,
    close,
    destroy,
    refresh,
    setTab,
    setMode,
    getView: () => view,
    isOpen: () => root.dataset.open === 'true'
  });
}
