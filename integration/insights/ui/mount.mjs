/**
 * 무작위 인사이트 — 화면 (DOM)
 *
 * `insights.mjs` 가 만든 값(유형·태그·카드)만 그립니다. 이 파일에는 분류·계산 코드가 없습니다.
 *
 * 디자인(2026-12-06 주식연구소 승인 시안 `stock-lab-stylish-v2` 통일)
 *  - 웜 오프화이트 배경 + 흰 카드(둥근 모서리·옅은 그림자)
 *  - 상단 3지표(전체 인사이트 · 이번 주 추가 · 적용 후보)
 *  - 누르면 걸리는 컬러 칩 필터(전체 · 명언 · 툴 · 지식 · 프롬프트 · 아이디어)
 *  - 의미별 컬러 알약 액션: 인디고(저장·실행) · 틸(조회·복사) · 앰버(적용 후보) · 슬레이트(삭제)
 *
 * 안전 규칙
 *  - 바깥에서 온 문자열은 전부 `textContent` 로만 넣습니다(innerHTML 금지).
 *  - 이미지는 크기를 줄여 data URL 로 보관합니다(원본 파일을 서버에 올리지 않음).
 */

import {
  FREE_META,
  METRIC_META,
  TYPE,
  TYPE_META,
  TYPE_ORDER,
  buildBoardView,
  classifyInsight,
  extractTags,
  extractUrl,
  findDuplicate,
  makeInsight
} from '../insights.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';

const ICONS = {
  stack: [
    ['rect', { x: '4', y: '4', width: '16', height: '6', rx: '2' }],
    ['rect', { x: '4', y: '13.5', width: '16', height: '6.5', rx: '2' }]
  ],
  spark: [
    ['path', { d: 'M12 3.5l1.9 4.6 4.6 1.9-4.6 1.9L12 16.5l-1.9-4.6L5.5 10l4.6-1.9z' }],
    ['path', { d: 'M17.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z' }]
  ],
  flag: [
    ['path', { d: 'M6 20.5V4.2' }],
    ['path', { d: 'M6 5h11.5l-1.6 3.6L17.5 12H6z' }]
  ],
  quote: [
    ['path', { d: 'M9.5 7.2C7 8.3 5.5 10.4 5.5 13.2c0 2 1.1 3.3 2.7 3.3 1.4 0 2.4-1 2.4-2.4 0-1.3-.9-2.2-2.1-2.2-.3 0-.6 0-.8.1.3-1.2 1.2-2.1 2.5-2.7z' }],
    ['path', { d: 'M18 7.2c-2.5 1.1-4 3.2-4 6 0 2 1.1 3.3 2.7 3.3 1.4 0 2.4-1 2.4-2.4 0-1.3-.9-2.2-2.1-2.2-.3 0-.6 0-.8.1.3-1.2 1.2-2.1 2.5-2.7z' }]
  ],
  tool: [
    ['path', { d: 'M14.5 4.5a4.5 4.5 0 0 0 5.6 6l-8.8 8.8a2.4 2.4 0 0 1-3.4-3.4z' }],
    ['path', { d: 'M6 18.2h.01' }]
  ],
  book: [
    ['path', { d: 'M4.5 5.6c2.6-.9 5.2-.9 7.5.6 2.3-1.5 4.9-1.5 7.5-.6v12c-2.6-.9-5.2-.9-7.5.6-2.3-1.5-4.9-1.5-7.5-.6z' }],
    ['path', { d: 'M12 6.2v12' }]
  ],
  prompt: [
    ['path', { d: 'M4 7h8.5M4 12h6M4 17h9' }],
    ['path', { d: 'M16 9.5l4 3.2-4 3.2' }]
  ],
  bulb: [
    ['path', { d: 'M9.4 18h5.2M10.4 21h3.2' }],
    ['path', { d: 'M12 3a6 6 0 0 0-3.4 10.9c.6.5.9 1.1 1 1.8h4.8c.1-.7.4-1.3 1-1.8A6 6 0 0 0 12 3z' }]
  ],
  copy: [
    ['rect', { x: '8.5', y: '8.5', width: '11', height: '11', rx: '2.4' }],
    ['path', { d: 'M15.5 5.5H6.4A1.9 1.9 0 0 0 4.5 7.4v9.1' }]
  ],
  open: [
    ['path', { d: 'M14 4h6v6' }],
    ['path', { d: 'M20 4l-8.5 8.5' }],
    ['path', { d: 'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5' }]
  ],
  image: [
    ['rect', { x: '3.5', y: '5', width: '17', height: '14', rx: '3' }],
    ['circle', { cx: '9', cy: '10', r: '1.6' }],
    ['path', { d: 'M4.5 17l4.6-4.3 3.2 2.8 3-2.6 4.2 4.1' }]
  ],
  check: [
    ['path', { d: 'M5 12.8l4.2 4.2L19 7' }]
  ]
};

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

function icon(name, cls = 'sins-i') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', cls);
  for (const [tag, attrs] of ICONS[name] || []) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    svg.append(node);
  }
  return svg;
}

function newId(now) {
  return `ins_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

async function copyText(value) {
  const text = String(value == null ? '' : value);
  if (!text) return false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (error) {
    /* 아래 예비 경로 */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand && document.execCommand('copy');
    area.remove();
    return Boolean(ok);
  } catch (error) {
    return false;
  }
}

/** 캡처 이미지 → 긴 변 900px·JPEG 0.72 data URL. 캔버스가 없으면 작은 원본만 통과시킵니다. */
async function shrinkImage(file, { maxSide = 900, quality = 0.72 } = {}) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('파일을 읽지 못했습니다.'));
    reader.readAsDataURL(file);
  });
  try {
    const image = await new Promise((resolve, reject) => {
      const node = new Image();
      node.onload = () => resolve(node);
      node.onerror = () => reject(new Error('이미지를 열지 못했습니다.'));
      node.src = dataUrl;
    });
    const canvas = document.createElement('canvas');
    const context = canvas.getContext && canvas.getContext('2d');
    if (!context) throw new Error('CANVAS_UNAVAILABLE');
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const shrunk = canvas.toDataURL('image/jpeg', quality);
    return { dataUrl: shrunk, width: canvas.width, height: canvas.height };
  } catch (error) {
    if (dataUrl.length <= 400_000) return { dataUrl, width: null, height: null };
    throw new Error('이미지가 너무 큽니다. 캡처를 한 장 더 작게 잘라 주세요.');
  }
}

/**
 * @param {object} options
 * @param {object} options.source  { load, put, remove, saveDismissed, seeds, onClose }
 * @param {Function} [options.clock]
 */
export function createInsightBoard({ source, clock = () => Date.now() } = {}) {
  if (!source || typeof source.load !== 'function') throw new Error('SOURCE_REQUIRED');

  const state = {
    items: [],
    dismissed: [],
    seeds: Array.isArray(source.seeds) ? source.seeds : [],
    filter: 'all',
    query: '',
    view: null,
    storage: { mode: 'local', label: '이 브라우저', note: '', writable: true },
    error: null,
    typeOverride: null,
    attached: null,
    duplicate: null,
    dupConfirmed: false,
    editingNote: null,
    noteDrafts: new Map(),
    busy: false,
    destroyed: false
  };

  /* --------------------------------------------------------------- DOM --- */
  const closeBtn = el('button', { class: 'sins-close', type: 'button', text: '닫기' });
  const headSub = el('small', { class: 'sins-head-sub', text: '유형은 알아서 나눕니다 · 저장 위치 확인 중' });
  const chipBar = el('nav', { class: 'sins-chips', 'aria-label': '유형 필터' });

  const metricsBox = el('dl', { class: 'sins-metrics' });

  const composerInput = el('textarea', {
    class: 'sins-input',
    id: 'sins-input',
    rows: '3',
    placeholder: '떠오른 것을 그대로 붙여넣으세요 — 명언, 툴 링크, 실무 팁, 프롬프트, 사업 아이디어',
    autocomplete: 'off',
    'aria-label': '인사이트 입력'
  });
  const detection = el('div', { class: 'sins-detect' });
  const typePicker = el('div', { class: 'sins-typepick', role: 'group', 'aria-label': '유형 직접 고르기' });
  const attachBtn = el('button', { class: 'sins-pill', type: 'button', dataset: { tone: 'teal' } }, [icon('image'), el('span', { text: '이미지 첨부' })]);
  const fileInput = el('input', { type: 'file', accept: 'image/*', hidden: true, 'aria-hidden': 'true' });
  const saveBtn = el('button', { class: 'sins-save', type: 'button', text: '저장' });
  const clearBtn = el('button', { class: 'sins-ghost', type: 'button', text: '지우기' });
  const attachPreview = el('div', { class: 'sins-attach', hidden: true });
  const composerStatus = el('p', { class: 'sins-status', 'aria-live': 'polite' });

  const listBox = el('div', { class: 'sins-list' });
  const finePrint = el('p', { class: 'sins-fine' });
  const bodyBox = el('div', { class: 'sins-body' });
  const fab = el('button', { class: 'sins-fab', type: 'button', text: '+ 인사이트' });
  const zoom = el('div', { class: 'sins-zoom', hidden: true, role: 'dialog', 'aria-label': '첨부 이미지' });
  const live = el('p', { class: 'sins-sr', 'aria-live': 'polite' });

  const composer = el('section', { class: 'sins-composer', 'aria-label': '인사이트 입력' }, [
    el('div', { class: 'sins-composer-label' }, [
      icon('spark'),
      el('b', { text: '지금 떠오른 것 던지기' }),
      el('span', { class: 'sins-composer-hint', text: '텍스트 · 링크 · 이미지 모두' })
    ]),
    composerInput,
    detection,
    typePicker,
    attachPreview,
    el('div', { class: 'sins-composer-actions' }, [attachBtn, fileInput, clearBtn, saveBtn]),
    composerStatus
  ]);

  const sheet = el('section', {
    class: 'sins-sheet',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': '무작위 인사이트'
  }, [
    el('header', { class: 'sins-head' }, [
      el('div', { class: 'sins-title' }, [
        el('b', { text: '무작위 인사이트' }),
        headSub
      ]),
      closeBtn
    ]),
    chipBar,
    bodyBox,
    fab,
    zoom,
    live
  ]);
  bodyBox.append(metricsBox, composer, listBox, finePrint);

  const root = el('div', { class: 'sins', dataset: { open: 'false' } }, [
    el('div', { class: 'sins-backdrop' }),
    sheet
  ]);

  /* ------------------------------------------------------------ 그리기 --- */
  function announce(text) {
    live.textContent = String(text || '');
  }

  function paintChips() {
    const filters = state.view ? state.view.filters : [];
    chipBar.replaceChildren(...filters.map(chip => el('button', {
      class: 'sins-chip',
      type: 'button',
      'aria-pressed': chip.active ? 'true' : 'false',
      dataset: { tone: chip.tone, filter: chip.id },
      onclick: () => setFilter(chip.id)
    }, [
      el('span', { text: chip.label }),
      el('span', { class: 'sins-chip-n', text: String(chip.count) })
    ])));
  }

  function paintMetrics() {
    const metrics = (state.view && state.view.metrics) || { total: 0, week: 0, today: 0, applied: 0, seeds: 0 };
    const value = { total: metrics.total, week: metrics.week, applied: metrics.applied };
    const note = {
      total: metrics.seeds ? `예시 ${metrics.seeds}건 포함` : (metrics.total ? '내가 담은 것만' : '아직 비어 있음'),
      week: metrics.today ? `오늘 +${metrics.today}건` : '최근 7일',
      applied: metrics.applied ? '지금 꺼내 쓸 것' : '카드에서 표시'
    };
    metricsBox.replaceChildren(...METRIC_META.map(meta => el('div', { class: 'sins-metric', dataset: { metric: meta.id } }, [
      el('div', { class: 'sins-metric-top' }, [
        el('span', { class: 'sins-metric-icon', dataset: { metric: meta.id } }, [icon(meta.icon)]),
        el('dt', { text: meta.label })
      ]),
      el('dd', { text: String(value[meta.id] ?? 0) }),
      el('p', { class: 'sins-metric-note', text: note[meta.id] })
    ])));
  }

  function duplicateNode() {
    if (!state.duplicate) return null;
    const title = state.duplicate.item && state.duplicate.item.title ? state.duplicate.item.title : '같은 항목';
    const on = state.duplicate.on === 'url' ? '같은 링크' : '같은 제목';
    return el('p', { class: 'sins-note', dataset: { tone: 'warn' }, text: `${on}가 이미 있습니다: ${title}` });
  }

  function paintDetection() {
    const text = composerInput.value.trim();
    const nodes = [];
    if (text || state.attached) {
      const verdict = classifyInsight({ text, url: extractUrl(text), type: state.typeOverride });
      const meta = TYPE_META[verdict.type];
      const tags = extractTags(`${text} ${extractUrl(text)}`.trim());
      nodes.push(el('div', { class: 'sins-detect-row' }, [
        el('span', { class: 'sins-badge', dataset: { tone: meta.tone }, text: meta.label }),
        el('span', { class: 'sins-detect-conf', text: verdict.confidence === 'high' ? '자동 분류 확실' : verdict.confidence === 'medium' ? '자동 분류 추정' : '자동 분류 약함' }),
        ...tags.map(tag => el('span', { class: 'sins-tag', text: `#${tag}` }))
      ]));
      const reason = verdict.reasons[0];
      if (reason) nodes.push(el('p', { class: 'sins-detect-why', text: reason }));
      if (!state.typeOverride) {
        nodes.push(el('p', { class: 'sins-detect-why', text: '다르게 보이면 아래에서 유형을 직접 고르세요.' }));
      }
    } else {
      nodes.push(el('p', { class: 'sins-detect-why', text: '붙여넣으면 유형·태그·중복을 먼저 살펴봅니다(저장 전).' }));
    }
    const dup = duplicateNode();
    if (dup) nodes.push(dup);
    detection.replaceChildren(...nodes);
  }

  function paintTypePicker() {
    typePicker.replaceChildren(
      el('span', { class: 'sins-typepick-label', text: '유형' }),
      ...TYPE_ORDER.map(type => el('button', {
        class: 'sins-typebtn',
        type: 'button',
        dataset: { tone: TYPE_META[type].tone, type },
        'aria-pressed': state.typeOverride === type ? 'true' : 'false',
        text: TYPE_META[type].short,
        onclick: () => {
          state.typeOverride = state.typeOverride === type ? null : type;
          state.dupConfirmed = false;
          paintTypePicker();
          paintDetection();
        }
      }))
    );
  }

  function paintAttach() {
    if (!state.attached) {
      attachPreview.hidden = true;
      attachPreview.replaceChildren();
      return;
    }
    attachPreview.hidden = false;
    attachPreview.replaceChildren(
      el('img', { src: state.attached.dataUrl, alt: '첨부한 이미지 미리보기', class: 'sins-thumb' }),
      el('button', {
        class: 'sins-ghost',
        type: 'button',
        text: '첨부 빼기',
        onclick: () => { state.attached = null; paintAttach(); }
      })
    );
  }

  function noteEditor(item) {
    const draft = state.noteDrafts.get(item.id) ?? item.note ?? '';
    const row = el('div', { class: 'sins-noteedit' }, [
      el('label', { class: 'sins-sr', for: `sins-note-${item.id}`, text: item.type === TYPE.QUOTE ? '한 줄 적용' : '메모' }),
      el('textarea', {
        class: 'sins-noteinput',
        id: `sins-note-${item.id}`,
        rows: '2',
        placeholder: item.type === TYPE.QUOTE ? '이 문장을 내 일에 어떻게 쓸지 한 줄로 적기' : '메모(선택)',
        oninput: event => state.noteDrafts.set(item.id, event.target.value)
      }),
      el('button', {
        class: 'sins-pill',
        type: 'button',
        dataset: { tone: 'indigo' },
        text: '한 줄 적용 저장',
        onclick: async () => {
          const value = state.noteDrafts.get(item.id) ?? '';
          await updateItem(item.id, { note: value });
          state.editingNote = null;
          state.noteDrafts.delete(item.id);
          paintList();
        }
      })
    ]);
    const area = row.querySelector('textarea');
    if (area) area.value = draft;
    return row;
  }

  function actionButton({ tone, label, iconName, onclick, pressed = null }) {
    return el('button', {
      class: 'sins-act',
      type: 'button',
      dataset: { tone },
      'aria-pressed': pressed === null ? null : String(pressed),
      onclick
    }, [iconName ? icon(iconName) : null, el('span', { text: label })]);
  }

  function paintCard(card) {
    const item = state.items.find(entry => entry.id === card.id) || state.seeds.find(entry => entry.id === card.id) || null;
    const head = el('div', { class: 'sins-card-head' }, [
      el('span', { class: 'sins-badge', dataset: { tone: card.tone } }, [icon(card.icon), el('span', { text: card.typeLabel })]),
      card.seed ? el('span', { class: 'sins-seed', text: '예시' }) : null,
      card.when ? el('span', { class: 'sins-when', text: card.when }) : null,
      card.applied ? el('span', { class: 'sins-applied', text: '적용 후보' }) : null
    ]);

    const parts = [head, el('h3', { class: 'sins-card-title', text: card.title })];

    if (card.quote) {
      parts.push(el('blockquote', { class: 'sins-quote', text: card.quote.original }));
      const noteText = card.quote.hasNote ? card.quote.note : '';
      parts.push(el('div', { class: 'sins-quote-note' }, [
        el('span', { class: 'sins-label', text: '한 줄 적용' }),
        el('p', { class: noteText ? 'sins-quote-note-text' : 'sins-quote-note-text is-empty', text: noteText || '아직 없음 — 내 일에 어떻게 쓸지 한 줄로 적어 두세요.' })
      ]));
    } else if (card.tool) {
      const free = FREE_META[card.tool.free] || FREE_META.unknown;
      parts.push(el('div', { class: 'sins-tool-row' }, [
        el('b', { class: 'sins-tool-name', text: card.tool.name }),
        el('span', { class: 'sins-badge', dataset: { tone: free.tone }, text: free.label }),
        card.tool.url ? el('a', {
          class: 'sins-link',
          href: card.tool.url,
          target: '_blank',
          rel: 'noopener noreferrer',
          text: card.host || card.tool.url
        }) : null
      ]));
      parts.push(el('p', { class: 'sins-summary', text: card.tool.use }));
    } else if (card.prompt) {
      parts.push(el('p', { class: 'sins-summary', text: card.prompt.summary }));
      parts.push(el('p', { class: 'sins-label', text: '원문 전체는 복사해서 씁니다' }));
    } else if (card.idea) {
      parts.push(el('p', { class: 'sins-summary', text: card.idea.summary }));
    } else if (card.knowledge) {
      parts.push(el('p', { class: 'sins-summary', text: card.knowledge.summary }));
    }

    if (card.note && card.type !== TYPE.QUOTE) {
      parts.push(el('p', { class: 'sins-card-note', text: `메모 · ${card.note}` }));
    }
    if (card.image) {
      parts.push(el('button', {
        class: 'sins-imagebtn',
        type: 'button',
        'aria-label': '첨부 이미지 크게 보기',
        onclick: () => openZoom(card.image)
      }, [el('img', { src: card.image, alt: '첨부 캡처', class: 'sins-thumb' })]));
    }
    if (card.tags.length) {
      parts.push(el('div', { class: 'sins-tags' }, card.tags.map(tag => el('span', { class: 'sins-tag', text: `#${tag}` }))));
    }

    const actions = [];
    if (card.tool && card.tool.url) {
      actions.push(actionButton({
        tone: 'teal',
        label: '열기',
        iconName: 'open',
        onclick: () => window.open(card.tool.url, '_blank', 'noopener,noreferrer')
      }));
    }
    if (card.prompt || card.knowledge) {
      const copyValue = card.prompt ? card.prompt.copyText : card.knowledge.copyText;
      actions.push(actionButton({
        tone: 'teal',
        label: '복사',
        iconName: 'copy',
        onclick: async () => {
          const ok = await copyText(copyValue);
          announce(ok ? '복사했습니다.' : '복사하지 못했습니다. 길게 눌러 직접 선택해 주세요.');
        }
      }));
    }
    if (card.quote) {
      actions.push(actionButton({
        tone: 'indigo',
        label: card.quote.hasNote ? '한 줄 적용 고치기' : '한 줄 적용 적기',
        iconName: 'check',
        onclick: () => { state.editingNote = state.editingNote === card.id ? null : card.id; paintList(); }
      }));
    }
    if (card.seed) {
      actions.push(actionButton({
        tone: 'indigo',
        label: '내 목록에 담기',
        onclick: () => adoptSeed(card.id)
      }));
    }
    actions.push(actionButton({
      tone: 'amber',
      label: card.applied ? '적용 후보 해제' : '적용 후보',
      iconName: 'flag',
      pressed: card.applied,
      onclick: () => toggleApplied(card.id)
    }));
    actions.push(actionButton({
      tone: 'slate',
      label: card.seed ? '예시 지우기' : '삭제',
      onclick: () => (card.seed ? dismissSeed(card.id) : removeItem(card.id, card.title))
    }));

    parts.push(el('div', { class: 'sins-actions' }, actions));
    if (state.editingNote === card.id && item) parts.push(noteEditor(item));

    return el('article', {
      class: 'sins-card',
      dataset: { type: card.type, applied: card.applied ? 'true' : 'false', seed: card.seed ? 'true' : 'false' }
    }, parts);
  }

  function paintList() {
    const view = state.view;
    if (!view) return;
    if (view.empty) {
      listBox.replaceChildren(el('div', { class: 'sins-empty' }, [
        el('b', { text: view.empty.title }),
        el('p', { text: view.empty.body })
      ]));
      return;
    }
    listBox.replaceChildren(...view.cards.map(paintCard));
  }

  function paintStorage() {
    const storage = state.storage || {};
    headSub.textContent = storage.mode === 'live'
      ? '유형은 알아서 나눕니다 · 비공개 저장소에 보관'
      : '유형은 알아서 나눕니다 · 이 브라우저에만 보관';
    const notes = [];
    if (storage.note) notes.push(storage.note);
    if (state.error) notes.push(`저장소 확인: ${state.error}`);
    finePrint.textContent = notes.join(' · ') || '로그인하면 비공개 저장소(RTDB)에 보관되고, 다른 기기에서도 같은 목록을 봅니다.';
  }

  function paint() {
    if (state.destroyed) return;
    paintChips();
    paintMetrics();
    paintList();
    paintStorage();
    paintTypePicker();
    paintAttach();
  }

  function rebuild() {
    state.view = buildBoardView({
      items: state.items,
      seeds: state.seeds,
      dismissed: state.dismissed,
      filter: state.filter,
      query: state.query,
      now: clock(),
      storage: state.storage,
      error: state.error
    });
    paint();
  }

  /* -------------------------------------------------------------- 동작 --- */
  function setFilter(next) {
    state.filter = next;
    rebuild();
    announce(`${next === 'all' ? '전체' : TYPE_META[next].label} ${state.view.cards.length}건을 봅니다.`);
  }

  function openZoom(src) {
    zoom.hidden = false;
    zoom.replaceChildren(
      el('img', { src, alt: '첨부 이미지', class: 'sins-zoom-img' }),
      el('button', { class: 'sins-close', type: 'button', text: '닫기', onclick: () => { zoom.hidden = true; } })
    );
  }

  async function updateItem(id, patch) {
    const current = state.items.find(item => item.id === id);
    if (!current) return;
    const next = { ...current, ...patch, updatedAt: new Date(clock()).toISOString() };
    state.items = state.items.map(item => (item.id === id ? next : item));
    const result = await source.put(next);
    if (!result || result.ok === false) {
      composerStatus.textContent = `저장하지 못했습니다: ${(result && result.error) || '알 수 없는 오류'}`;
    } else if (result.storage) {
      state.storage = result.storage;
    }
    if (result && result.warning === 'PERMISSION_DENIED') {
      composerStatus.textContent = '비공개 저장소 권한이 없어 이 브라우저에 보관했습니다.';
    }
    rebuild();
  }

  async function toggleApplied(id) {
    const current = state.items.find(item => item.id === id) || state.seeds.find(item => item.id === id);
    if (!current) return;
    if (current.seed) {
      announce('예시는 내 목록에 담은 뒤에 표시할 수 있습니다.');
      return;
    }
    await updateItem(id, { applied: !current.applied });
  }

  async function adoptSeed(id) {
    const seed = state.seeds.find(item => item.id === id);
    if (!seed) return;
    const now = clock();
    const copy = { ...seed, id: newId(now), seed: false, source: seed.source, createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString() };
    const result = await source.put(copy);
    if (result && result.ok === false) {
      composerStatus.textContent = `담지 못했습니다: ${result.error || '알 수 없는 오류'}`;
      return;
    }
    state.items = [copy, ...state.items];
    if (result && result.storage) state.storage = result.storage;
    rebuild();
    announce('내 목록에 담았습니다.');
  }

  async function dismissSeed(id) {
    state.dismissed = [...new Set([...state.dismissed, id])];
    rebuild();
    await source.saveDismissed(state.dismissed);
    announce('예시를 지웠습니다. 다시 나오지 않습니다.');
  }

  async function removeItem(id, title) {
    const ok = typeof window.confirm === 'function'
      ? window.confirm(`"${title}" 을(를) 지울까요? 되돌릴 수 없습니다.`)
      : true;
    if (!ok) return;
    const result = await source.remove(id);
    if (result && result.ok === false) {
      composerStatus.textContent = `지우지 못했습니다: ${result.error || '알 수 없는 오류'}`;
      return;
    }
    state.items = state.items.filter(item => item.id !== id);
    if (state.editingNote === id) state.editingNote = null;
    rebuild();
    announce('지웠습니다.');
  }

  function resetComposer() {
    composerInput.value = '';
    state.typeOverride = null;
    state.attached = null;
    state.duplicate = null;
    state.dupConfirmed = false;
    paintDetection();
    paintTypePicker();
    paintAttach();
  }

  async function save() {
    if (state.busy) return;
    const text = composerInput.value.trim();
    if (!text && !state.attached) {
      composerStatus.textContent = '내용을 먼저 적어 주세요.';
      return;
    }
    const candidate = makeInsight(
      { text: text || '(이미지 캡처)', url: extractUrl(text), type: state.typeOverride, image: state.attached },
      { now: clock() }
    );
    const duplicate = findDuplicate([...state.items, ...state.seeds.filter(seed => !state.dismissed.includes(seed.id))], candidate);
    if (duplicate && !state.dupConfirmed) {
      state.duplicate = duplicate;
      state.dupConfirmed = true;
      paintDetection();
      composerStatus.textContent = '같은 항목이 이미 있습니다. 한 번 더 누르면 그대로 저장합니다.';
      return;
    }
    state.busy = true;
    saveBtn.disabled = true;
    try {
      const result = await source.put(candidate);
      if (!result || result.ok === false) {
        composerStatus.textContent = `저장하지 못했습니다: ${(result && result.error) || '알 수 없는 오류'}`;
        return;
      }
      state.items = [candidate, ...state.items];
      if (result.storage) state.storage = result.storage;
      const meta = TYPE_META[candidate.type];
      const tags = candidate.tags.length ? ` · ${candidate.tags.map(tag => `#${tag}`).join(' ')}` : '';
      composerStatus.textContent = result.warning === 'PERMISSION_DENIED'
        ? `${meta.label}로 정리했습니다. 지금은 이 브라우저에만 저장됐습니다(비공개 저장소 권한 확인 필요).`
        : `${meta.label}로 정리해 저장했습니다${tags}`;
      resetComposer();
      rebuild();
      announce(composerStatus.textContent);
    } catch (error) {
      composerStatus.textContent = `저장하지 못했습니다: ${error && error.message ? error.message : error}`;
    } finally {
      state.busy = false;
      saveBtn.disabled = false;
    }
  }

  async function attachFile(file) {
    if (!file) return;
    if (!/^image\//.test(file.type || '')) {
      composerStatus.textContent = '이미지 파일만 붙일 수 있습니다.';
      return;
    }
    try {
      state.attached = await shrinkImage(file);
      paintAttach();
      composerStatus.textContent = '이미지를 붙였습니다. 저장하면 카드에 함께 남습니다.';
      paintDetection();
    } catch (error) {
      composerStatus.textContent = error && error.message ? error.message : '이미지를 붙이지 못했습니다.';
    }
  }

  async function refresh() {
    try {
      const data = await source.load();
      state.items = Array.isArray(data.items) ? data.items : [];
      state.dismissed = Array.isArray(data.dismissed) ? data.dismissed : [];
      state.storage = data.storage || state.storage;
      state.error = data.error || null;
      rebuild();
      return state.view;
    } catch (error) {
      state.error = error && error.message ? error.message : String(error);
      rebuild();
      return state.view;
    }
  }

  /* ------------------------------------------------------------ 이벤트 --- */
  let detectTimer = null;
  composerInput.addEventListener('input', () => {
    state.dupConfirmed = false;
    if (detectTimer) clearTimeout(detectTimer);
    detectTimer = setTimeout(() => {
      state.duplicate = null;
      paintDetection();
    }, 220);
  });
  composerInput.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      save();
    }
  });
  composerInput.addEventListener('paste', event => {
    const items = event.clipboardData && event.clipboardData.items ? [...event.clipboardData.items] : [];
    const imageItem = items.find(entry => entry.type && entry.type.startsWith('image/'));
    if (imageItem) {
      event.preventDefault();
      attachFile(imageItem.getAsFile());
    }
  });
  attachBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files && fileInput.files[0];
    attachFile(file);
    fileInput.value = '';
  });
  saveBtn.addEventListener('click', save);
  clearBtn.addEventListener('click', () => { resetComposer(); composerStatus.textContent = ''; composerInput.focus(); });
  closeBtn.addEventListener('click', () => close());
  root.querySelector('.sins-backdrop').addEventListener('click', () => close());
  fab.addEventListener('click', () => {
    composerInput.focus();
    try { composer.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (error) { /* 무시 */ }
  });

  function onKeydown(event) {
    if (event.key !== 'Escape') return;
    if (!zoom.hidden) { zoom.hidden = true; return; }
    if (state.editingNote) { state.editingNote = null; paintList(); return; }
    close();
  }
  document.addEventListener('keydown', onKeydown);

  function open() {
    root.dataset.open = 'true';
    if (!root.isConnected) document.body.append(root);
    refresh().then(() => {
      try { closeBtn.focus({ preventScroll: true }); } catch (error) { /* 무시 */ }
    });
  }

  function close() {
    root.dataset.open = 'false';
    zoom.hidden = true;
    if (typeof source.onClose === 'function') source.onClose();
  }

  function destroy() {
    state.destroyed = true;
    document.removeEventListener('keydown', onKeydown);
    root.remove();
  }

  return Object.freeze({
    root,
    open,
    close,
    destroy,
    refresh,
    setFilter,
    save,
    getView: () => state.view,
    isOpen: () => root.dataset.open === 'true'
  });
}
