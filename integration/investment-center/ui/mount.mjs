/**
 * INVESTMENT-CENTER v3.2 | 3탭 화면 그리기 (DOM)
 *
 * `three-tabs.mjs` 가 만든 값(모델)만 그립니다. 판정·계산은 모델에서 끝났으므로
 * 이 파일에는 숫자를 만드는 코드가 없습니다.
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

function noteNode(item) {
  return el('p', { class: 'sl3-note', dataset: { tone: item.tone ?? 'info' }, text: item.text });
}

/**
 * 3탭 화면 하나를 만듭니다.
 *
 * @param {object} options
 * @param {object} options.source              데이터·동작 공급자(아래 shape)
 * @param {Function} [options.clock]
 */
export function createStockLabScreen({ source, clock = () => Date.now() } = {}) {
  if (!source || typeof source.load !== 'function') throw new Error('SOURCE_REQUIRED');

  let view = buildThreeTabsView({});
  let mode = MODE.DAY;
  let tab = TAB.HOLDINGS;
  let expanded = new Set();
  let busy = false;
  let destroyed = false;

  /* ---------------------------------------------------------------- DOM */
  const closeBtn = el('button', { class: 'sl3-close', type: 'button', text: '닫기' });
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

  const sheet = el('section', { class: 'sl3-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': '주식연구소 3탭' }, [
    el('header', { class: 'sl3-head' }, [el('div', {}, [headTitle, headSub]), closeBtn]),
    tabBar,
    body,
    addBtn,
    inputSheet,
    live
  ]);
  const root = el('div', { class: 'sl3', dataset: { open: 'false' } }, [el('div', { class: 'sl3-backdrop' }), sheet]);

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

  function setTab(next) {
    tab = TABS.some(entry => entry.id === next) ? next : TAB.HOLDINGS;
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

  function paintTabs() {
    tabBar.replaceChildren(...view.tabs.map(entry => el('button', {
      class: 'sl3-tab',
      type: 'button',
      role: 'tab',
      'aria-selected': entry.id === tab ? 'true' : 'false',
      dataset: { tab: entry.id },
      onclick: () => setTab(entry.id)
    }, [
      el('span', {}, [entry.label, Number.isFinite(entry.count) && entry.count > 0 ? el('span', { class: 'sl3-count', text: String(entry.count) }) : null]),
      el('small', { text: entry.hint })
    ])));
  }

  function paintMetrics() {
    return el('dl', { class: 'sl3-metrics' }, view.holdings.metrics.map(metric => el('div', { class: 'sl3-metric', dataset: { metric: metric.id } }, [
      el('dt', { text: metric.label }),
      el('dd', {
        class: metric.value === null ? 'is-empty' : metric.tone === 'up' ? 'is-up' : metric.tone === 'down' ? 'is-down' : '',
        text: metric.text
      }),
      metric.note ? el('p', { class: 'sl3-sub', text: metric.note }) : null
    ])));
  }

  function paintHoldings() {
    const parts = [paintMetrics()];
    if (view.holdings.banner.length > 0) parts.push(el('div', { class: 'sl3-banner' }, view.holdings.banner.map(noteNode)));

    if (view.holdings.empty) {
      parts.push(el('div', { class: 'sl3-empty' }, [
        el('b', { text: view.holdings.empty.title }),
        el('p', { text: view.holdings.empty.body }),
        el('code', { text: view.holdings.empty.example })
      ]));
    } else {
      parts.push(el('div', { class: 'sl3-cards' }, view.holdings.cards.map(card => {
        const isOpen = expanded.has(card.ticker);
        const head = el('button', {
          class: 'sl3-card-head',
          type: 'button',
          'aria-expanded': isOpen ? 'true' : 'false',
          onclick: () => {
            if (expanded.has(card.ticker)) expanded.delete(card.ticker); else expanded.add(card.ticker);
            paint();
          }
        }, [
          el('span', {}, [el('b', { text: card.name }), el('span', { class: 'sl3-qty', text: `${card.quantity}주` })]),
          el('span', {
            class: `sl3-price ${card.quote.text === '시세 미확인' ? 'is-empty' : card.detail.pnl > 0 ? 'is-up' : card.detail.pnl < 0 ? 'is-down' : ''}`,
            text: card.quote.text
          })
        ]);
        const lines = el('ul', { class: 'sl3-lines' }, card.lines.map(line => el('li', { class: 'sl3-line' }, [
          el('span', { class: 'sl3-no', text: line.no }),
          el('span', { class: 'sl3-label', text: line.label }),
          el('span', {
            class: `sl3-text${line.no === '①' && !line.detail ? ' is-muted' : line.no === '③' && !line.detail ? ' is-muted' : ''}`,
            text: line.text
          })
        ])));
        const detail = el('div', { class: 'sl3-detail' }, [
          el('div', {}, [el('span', { text: '평가금액' }), el('b', { text: card.detail.value === null ? '—' : card.quote.text === '시세 미확인' ? '시세 미확인' : `${Math.round(card.detail.value).toLocaleString('ko-KR')}원` })]),
          el('div', {}, [el('span', { text: '평가손익' }), el('b', { text: `${card.detail.pnlText} (${card.detail.returnText})` })]),
          el('div', {}, [el('span', { text: '매입금액' }), el('b', { text: Number.isFinite(card.detail.cost) ? `${Math.round(card.detail.cost).toLocaleString('ko-KR')}원` : '—' })]),
          el('div', {}, [el('span', { text: '수량' }), el('b', { text: `${card.quantity}주` })]),
          el('p', { class: 'sl3-fine', text: card.quote.note ? `${card.quote.note} · ${card.detail.priceSource ?? '출처 미확인'}` : '시세가 없어 평가손익을 계산하지 않았습니다.' })
        ]);
        return el('article', { class: 'sl3-card', dataset: { ticker: card.ticker ?? '', expanded: isOpen ? 'true' : 'false' } }, [head, lines, detail]);
      })));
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
        el('div', { class: 'sl3-card-head' }, [
          el('span', {}, [
            el('b', { text: card.name }),
            card.stage ? el('span', { class: 'sl3-stage', text: card.stage }) : null
          ]),
          el('span', { class: card.price === null ? 'sl3-price is-empty' : 'sl3-price', text: card.priceText })
        ]),
        el('ul', { class: 'sl3-lines' }, [
          el('li', { class: 'sl3-line' }, [el('span', { class: 'sl3-no', text: '①' }), el('span', { class: 'sl3-label', text: '선정 이유' }), el('span', { class: 'sl3-text', text: card.reason ?? '값 없음' })]),
          el('li', { class: 'sl3-line' }, [el('span', { class: 'sl3-no', text: '②' }), el('span', { class: 'sl3-label', text: '참고 기준선' }), el('span', { class: 'sl3-text', text: card.bandText ?? '현재가 없어 계산하지 않음' })]),
          el('li', { class: 'sl3-line' }, [el('span', { class: 'sl3-no', text: '③' }), el('span', { class: 'sl3-label', text: '확인할 것' }), el('span', { class: 'sl3-text', text: card.materialLine ?? card.newsLine ?? '확인된 재료 없음' })])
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

  function paintFeed() {
    if (view.feed.rows.length === 0) {
      panelFeed.replaceChildren(el('div', { class: 'sl3-empty' }, [
        el('b', { text: view.feed.status === 'OK' ? '새 공시·기사가 없습니다' : '아직 수집되지 않았습니다' }),
        el('p', { text: view.feed.emptyNote ?? '보유·관심 종목의 공시와 기사를 워커가 모아 오면 여기에 쌓입니다.' })
      ]));
      return;
    }
    panelFeed.replaceChildren(el('div', { class: 'sl3-feed' }, view.feed.rows.map(row => {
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
    })));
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
  closeBtn.addEventListener('click', () => close());
  root.querySelector('.sl3-backdrop').addEventListener('click', () => close());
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
      else close();
    }
  }
  document.addEventListener('keydown', onKeydown);

  function open() {
    root.dataset.open = 'true';
    document.body.append(root);
    refresh({ force: true }).then(() => { try { closeBtn.focus({ preventScroll: true }); } catch (error) { /* 무시 */ } });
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
