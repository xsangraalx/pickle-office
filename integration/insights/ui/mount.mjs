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
 *  - 사진은 **Google 드라이브**에 올리고 RTDB 에는 참조만 남깁니다. 드라이브를 쓸 수 없을 때(데모·비로그인)는
 *    이 브라우저(localStorage)에만 보관합니다. 어느 쪽이든 사진은 최대 10장입니다.
 */

import {
  FREE_META,
  MAX_IMAGES,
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
import { driveErrorText } from '../drive.mjs';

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

/** 캡처 이미지 → 긴 변 1000px·JPEG 0.78 (미리보기용 data URL + 드라이브 업로드용 blob).
 *  캔버스가 없으면(테스트·구형 브라우저) 작은 원본만 통과시킵니다. */
async function shrinkImage(file, { maxSide = 1000, quality = 0.78 } = {}) {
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
    const blob = await new Promise(resolve => {
      if (typeof canvas.toBlob !== 'function') { resolve(null); return; }
      try {
        canvas.toBlob(value => resolve(value), 'image/jpeg', quality);
      } catch (error) {
        resolve(null);
      }
    });
    return { dataUrl: shrunk, blob, width: canvas.width, height: canvas.height, mime: 'image/jpeg' };
  } catch (error) {
    if (dataUrl.length <= 1_600_000) return { dataUrl, blob: file, width: null, height: null, mime: file.type || 'image/jpeg' };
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
    attachments: [],
    driveState: 'unavailable',
    driveBusy: false,
    zoomImages: [],
    zoomIndex: 0,
    zoomObjectUrl: '',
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
  const attachBtn = el('button', { class: 'sins-pill', type: 'button', dataset: { tone: 'teal' } }, [icon('image'), el('span', { text: '사진 첨부 (최대 10장)' })]);
  const fileInput = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, 'aria-hidden': 'true' });
  const saveBtn = el('button', { class: 'sins-save', type: 'button', text: '저장' });
  const clearBtn = el('button', { class: 'sins-ghost', type: 'button', text: '지우기' });
  const attachPreview = el('div', { class: 'sins-attach', hidden: true });
  const composerStatus = el('p', { class: 'sins-status', 'aria-live': 'polite' });

  const listBox = el('div', { class: 'sins-list' });
  const finePrint = el('p', { class: 'sins-fine' });
  const bodyBox = el('div', { class: 'sins-body' });
  const fab = el('button', { class: 'sins-fab', type: 'button', text: '+ 인사이트' });
  const zoom = el('div', { class: 'sins-zoom', hidden: true, role: 'dialog', 'aria-label': '첨부 이미지 크게 보기' });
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
    if (text || state.attachments.length) {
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

  function driveAvailable() {
    return Boolean(source.drive && typeof source.drive.connect === 'function');
  }

  function paintAttach() {
    const list = state.attachments;
    if (!list.length) {
      attachPreview.hidden = true;
      attachPreview.replaceChildren();
      return;
    }
    attachPreview.hidden = false;
    const head = el('div', { class: 'sins-attach-head' }, [
      el('span', { class: 'sins-attach-count', text: `사진 ${list.length}/${MAX_IMAGES}` }),
      el('span', { class: 'sins-attach-where', text: state.driveState === 'ready'
        ? 'Google 드라이브에 올립니다'
        : state.driveState === 'needs-auth'
          ? '저장하면 Google 드라이브로 올립니다'
          : '이 브라우저에만 저장됩니다' }),
      ...(state.driveState === 'needs-auth' ? [el('button', {
        class: 'sins-pill',
        type: 'button',
        dataset: { tone: 'indigo' },
        text: state.driveBusy ? '드라이브 확인 중…' : 'Google 드라이브 연결',
        onclick: () => { connectDrive(); }
      })] : [])
    ]);
    const tiles = list.map((photo, index) => el('div', { class: 'sins-attach-tile' }, [
      el('img', { src: photo.dataUrl, alt: `${photo.name || '사진'} 미리보기`, class: 'sins-thumb' }),
      el('button', {
        class: 'sins-thumb-x',
        type: 'button',
        'aria-label': `${photo.name || `사진 ${index + 1}`} 빼기`,
        text: '×',
        onclick: () => {
          state.attachments = state.attachments.filter(entry => entry.key !== photo.key);
          if (!state.attachments.length) composerStatus.textContent = '';
          paintAttach();
          paintDetection();
        }
      })
    ]));
    attachPreview.replaceChildren(
      head,
      el('div', { class: 'sins-attach-grid' }, tiles),
      ...(list.length > 1 ? [el('button', {
        class: 'sins-ghost',
        type: 'button',
        text: '사진 모두 빼기',
        onclick: () => { state.attachments = []; composerStatus.textContent = ''; paintAttach(); paintDetection(); }
      })] : [])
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

  function galleryNode(images) {
    const shown = images.slice(0, 6);
    const fallback = () => el('span', { class: 'sins-shot-empty' }, [icon('image'), el('span', { text: '드라이브' })]);
    const tiles = shown.map((photo, index) => {
      const img = photo.src
        ? el('img', { src: photo.src, alt: photo.name || '첨부 사진', class: 'sins-shot-img', loading: 'lazy' })
        : null;
      if (img) {
        /* 썸네일 주소가 만료되는 경우가 있습니다 — 깨진 아이콘 대신 드라이브 표시로 바꿉니다. */
        img.addEventListener('error', () => { img.replaceWith(fallback()); });
      }
      return el('div', {
        class: 'sins-shot',
        dataset: { index: String(index) }
      }, [
        el('button', {
          class: 'sins-shot-btn',
          type: 'button',
          'aria-label': `${photo.name || '사진'} 크게 보기 (${index + 1}/${images.length})`,
          onclick: () => openZoom(images, index)
        }, [
          img || fallback(),
          photo.localOnly && photo.src ? el('span', { class: 'sins-shot-tag', text: '이 기기에만' }) : null,
          index === shown.length - 1 && images.length > shown.length
            ? el('span', { class: 'sins-shot-more', text: `+${images.length - shown.length}` })
            : null
        ])
      ]);
    });
    return el('div', { class: 'sins-gallery', dataset: { count: String(shown.length) } }, [
      el('div', { class: 'sins-gallery-grid' }, tiles),
      images.length > 1 ? el('span', { class: 'sins-gallery-note', text: `사진 ${images.length}장` }) : null
    ]);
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
    if (card.images && card.images.length) {
      parts.push(galleryNode(card.images));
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

  function closeZoom() {
    zoom.hidden = true;
    zoom.replaceChildren();
    if (state.zoomObjectUrl) {
      try { URL.revokeObjectURL(state.zoomObjectUrl); } catch (error) { /* 무시 */ }
    }
    state.zoomObjectUrl = '';
    state.zoomImages = [];
    state.zoomIndex = 0;
  }

  function zoomFrame(photo, index, total) {
    const src = photo.loadedSrc || photo.src;
    const caption = el('div', { class: 'sins-zoom-bar' }, [
      el('span', { class: 'sins-zoom-count', text: `${index + 1}/${total}` }),
      el('span', { class: 'sins-zoom-name', text: photo.name || `사진 ${index + 1}` }),
      photo.driveFileId ? el('a', {
        class: 'sins-zoom-link',
        href: photo.driveUrl || `https://drive.google.com/file/d/${photo.driveFileId}/view`,
        target: '_blank',
        rel: 'noopener noreferrer',
        text: '드라이브에서 열기'
      }) : null,
      el('button', { class: 'sins-close', type: 'button', text: '닫기', onclick: () => closeZoom() })
    ]);
    const stage = src
      ? el('img', { src, alt: photo.name || '첨부 사진', class: 'sins-zoom-img' })
      : el('div', { class: 'sins-zoom-empty' }, [icon('image'), el('p', { text: '이 사진은 드라이브에 있어 여기서 바로 보이지 않습니다.' })]);
    const nav = total > 1
      ? el('div', { class: 'sins-zoom-nav' }, [
        el('button', { class: 'sins-zoom-step', type: 'button', text: '‹', 'aria-label': '이전 사진', onclick: () => stepZoom(-1) }),
        el('button', { class: 'sins-zoom-step', type: 'button', text: '›', 'aria-label': '다음 사진', onclick: () => stepZoom(1) })
      ])
      : null;
    return [caption, stage, nav];
  }

  function paintZoom() {
    const total = state.zoomImages.length;
    if (!total) { closeZoom(); return; }
    const index = Math.max(0, Math.min(total - 1, state.zoomIndex));
    state.zoomIndex = index;
    const photo = state.zoomImages[index];
    zoom.hidden = false;
    zoom.replaceChildren(...zoomFrame(photo, index, total).filter(Boolean));
  }

  function stepZoom(delta) {
    const total = state.zoomImages.length;
    if (!total) return;
    state.zoomIndex = (state.zoomIndex + delta + total) % total;
    paintZoom();
  }

  /** 카드 사진을 크게 — 사진이 여러 장이면 좌우로 넘겨 봅니다. */
  async function openZoom(images, index = 0) {
    if (state.zoomObjectUrl) {
      try { URL.revokeObjectURL(state.zoomObjectUrl); } catch (error) { /* 무시 */ }
      state.zoomObjectUrl = '';
    }
    state.zoomImages = (Array.isArray(images) ? images : []).map(photo => ({ ...photo }));
    state.zoomIndex = index;
    paintZoom();
    const photo = state.zoomImages[index];
    /* 드라이브에만 있는 사진 — 토큰이 있으면 원본을 받아 보여 줍니다(실패하면 썸네일·링크). */
    if (photo && !photo.src && photo.driveFileId && source.drive && typeof source.drive.openImage === 'function') {
      const loaded = await source.drive.openImage(photo);
      if (loaded && loaded.ok && loaded.url) {
        state.zoomObjectUrl = loaded.url;
        photo.loadedSrc = loaded.url;
        paintZoom();
      }
    }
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
    state.attachments = [];
    state.duplicate = null;
    state.dupConfirmed = false;
    paintDetection();
    paintTypePicker();
    paintAttach();
  }

  /** 사진 1장을 드라이브에 올릴 수 있는 모양으로 바꿉니다(미리보기 data URL + 업로드 blob). */
  function toUploadPhoto(photo) {
    return {
      key: photo.key,
      name: photo.name || '사진',
      mime: photo.mime || 'image/jpeg',
      width: photo.width || null,
      height: photo.height || null,
      size: photo.size || null,
      bytes: photo.blob || null
    };
  }

  /** 로그인·드라이브 없이 저장하는 사진 — 이 브라우저(localStorage)에만 남습니다. */
  function toLocalPhoto(photo) {
    return {
      key: photo.key,
      name: photo.name || '사진',
      mime: photo.mime || 'image/jpeg',
      width: photo.width || null,
      height: photo.height || null,
      size: photo.size || null,
      dataUrl: photo.dataUrl,
      localOnly: true
    };
  }

  async function save() {
    if (state.busy) return;
    const text = composerInput.value.trim();
    if (!text && !state.attachments.length) {
      composerStatus.textContent = '내용을 먼저 적어 주세요.';
      return;
    }
    syncDriveState();
    const useDrive = driveAvailable() && state.driveState === 'ready' && state.attachments.length > 0;
    if (state.attachments.length && driveAvailable() && state.driveState === 'needs-auth') {
      composerStatus.textContent = '사진은 Google 드라이브에 보관합니다. 위의 「Google 드라이브 연결」을 한 번 눌러 주세요(같은 Google 계정으로 권한 동의).';
      paintAttach();
      return;
    }
    const probe = makeInsight({ text, url: extractUrl(text), type: state.typeOverride }, { now: clock() });
    const duplicate = findDuplicate(
      [...state.items, ...state.seeds.filter(seed => !state.dismissed.includes(seed.id))],
      probe
    );
    if (duplicate && !state.dupConfirmed) {
      state.duplicate = duplicate;
      state.dupConfirmed = true;
      paintDetection();
      composerStatus.textContent = '같은 항목이 이미 있습니다. 한 번 더 누르면 그대로 저장합니다.';
      return;
    }

    state.busy = true;
    saveBtn.disabled = true;
    let photos = [];
    let uploadFailed = 0;
    try {
      if (useDrive) {
        composerStatus.textContent = `사진 ${state.attachments.length}장을 Google 드라이브에 올리는 중…`;
        const uploaded = await source.drive.upload(state.attachments.map(toUploadPhoto));
        photos = uploaded && Array.isArray(uploaded.refs) ? uploaded.refs : [];
        uploadFailed = uploaded && Array.isArray(uploaded.failed) ? uploaded.failed.length : 0;
        if (!photos.length) {
          const code = uploaded && uploaded.failed && uploaded.failed[0] ? uploaded.failed[0].code : '';
          composerStatus.textContent = `사진을 올리지 못했습니다: ${driveErrorText(code)}`;
          return;
        }
      } else {
        photos = state.attachments.map(toLocalPhoto);
      }

      const candidate = makeInsight(
        { text: text || '(사진 캡처)', url: extractUrl(text), type: state.typeOverride, images: photos },
        { now: clock() }
      );
      const result = await source.put(candidate);
      if (!result || result.ok === false) {
        composerStatus.textContent = result && result.error === 'LOCAL_FULL'
          ? '브라우저 저장 공간이 가득 찼습니다. 사진 수를 줄이거나 오래된 항목을 지워 주세요.'
          : `저장하지 못했습니다: ${(result && result.error) || '알 수 없는 오류'}`;
        return;
      }
      state.items = [candidate, ...state.items];
      if (result.storage) state.storage = result.storage;
      const meta = TYPE_META[candidate.type];
      const tags = candidate.tags.length ? ` · ${candidate.tags.map(tag => `#${tag}`).join(' ')}` : '';
      const photoNote = photos.length ? ` · 사진 ${photos.length}장${useDrive ? '을 드라이브에' : ''}` : '';
      const localPhotoNote = photos.length && !useDrive ? ' (로그인 전이라 이 브라우저에만 보관)' : '';
      const failNote = uploadFailed ? ` (${uploadFailed}장은 올리지 못해 첨부에서 뺐습니다)` : '';
      composerStatus.textContent = result.warning === 'PERMISSION_DENIED'
        ? `${meta.label}로 정리했습니다. 지금은 이 브라우저에만 저장됐습니다(비공개 저장소 권한 확인 필요).`
        : `${meta.label}로 정리해 저장했습니다${tags}${photoNote}${localPhotoNote}${failNote}`;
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

  /** 이미 준비된 사진(테스트·끌어다 놓기)을 붙입니다. 10장을 넘으면 알려 주고 앞의 것만 둡니다. */
  function addAttachments(list) {
    const incoming = (Array.isArray(list) ? list : []).filter(photo => photo && photo.dataUrl);
    if (!incoming.length) return 0;
    const room = Math.max(0, MAX_IMAGES - state.attachments.length);
    const accepted = incoming.slice(0, room);
    for (const photo of accepted) {
      state.attachments.push({ ...photo, key: photo.key || newId(clock()) });
    }
    paintAttach();
    paintDetection();
    if (incoming.length > accepted.length) {
      composerStatus.textContent = `사진은 최대 ${MAX_IMAGES}장입니다 — ${accepted.length}장을 붙이고 ${incoming.length - accepted.length}장은 넣지 않았습니다.`;
    } else if (accepted.length) {
      composerStatus.textContent = `사진 ${accepted.length}장을 붙였습니다 (${state.attachments.length}/${MAX_IMAGES}).`;
    }
    return accepted.length;
  }

  async function attachFiles(files) {
    const list = [...(files || [])].filter(Boolean);
    if (!list.length) return 0;
    const room = MAX_IMAGES - state.attachments.length;
    if (room <= 0) {
      composerStatus.textContent = `사진은 최대 ${MAX_IMAGES}장입니다. 하나를 빼고 다시 붙여 주세요.`;
      return 0;
    }
    const prepared = [];
    const problems = [];
    for (const file of list.slice(0, room)) {
      if (!/^image\//.test(file.type || '')) { problems.push('이미지 파일만 붙일 수 있습니다.'); continue; }
      if (Number(file.size) > 15 * 1024 * 1024) { problems.push('한 장 15MB까지만 붙일 수 있습니다.'); continue; }
      try {
        const shrunk = await shrinkImage(file);
        prepared.push({
          key: newId(clock()),
          name: file.name || '사진',
          mime: shrunk.mime || 'image/jpeg',
          size: Number(file.size) || null,
          dataUrl: shrunk.dataUrl,
          blob: shrunk.blob || null,
          width: shrunk.width,
          height: shrunk.height
        });
      } catch (error) {
        problems.push(error && error.message ? error.message : '사진을 읽지 못했습니다.');
      }
    }
    addAttachments(prepared);
    if (problems.length) composerStatus.textContent = problems[0];
    return prepared.length;
  }

  /** 「Google 드라이브 연결」 — 같은 계정으로 한 번 재인증해 drive.file 토큰만 받습니다. */
  async function connectDrive() {
    if (!driveAvailable() || state.driveBusy) return;
    state.driveBusy = true;
    paintAttach();
    composerStatus.textContent = 'Google 드라이브 권한을 확인하는 중…';
    try {
      const result = await source.drive.connect();
      state.driveState = result && result.state ? result.state : 'ready';
      composerStatus.textContent = 'Google 드라이브에 연결했습니다. 저장하면 사진이 「Pickle Office - 무작위 인사이트」 폴더로 들어갑니다.';
    } catch (error) {
      const code = error && error.message ? error.message : String(error);
      composerStatus.textContent = driveErrorText(code);
    } finally {
      state.driveBusy = false;
      paintAttach();
    }
  }

  async function refresh() {
    try {
      const data = await source.load();
      state.items = Array.isArray(data.items) ? data.items : [];
      state.dismissed = Array.isArray(data.dismissed) ? data.dismissed : [];
      state.storage = data.storage || state.storage;
      state.error = data.error || null;
      syncDriveState();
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
    const files = items
      .filter(entry => entry.kind === 'file' && entry.type && entry.type.startsWith('image/'))
      .map(entry => (typeof entry.getAsFile === 'function' ? entry.getAsFile() : null))
      .filter(Boolean);
    if (files.length) {
      event.preventDefault();
      attachFiles(files);
    }
  });
  attachBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const files = fileInput.files ? [...fileInput.files] : [];
    attachFiles(files);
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
    if (event.key === 'Escape') {
      if (!zoom.hidden) { closeZoom(); return; }
      if (state.editingNote) { state.editingNote = null; paintList(); return; }
      close();
      return;
    }
    if (!zoom.hidden && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      stepZoom(event.key === 'ArrowLeft' ? -1 : 1);
    }
  }
  document.addEventListener('keydown', onKeydown);

  function syncDriveState() {
    if (!source.drive || typeof source.drive.state !== 'function') {
      state.driveState = 'unavailable';
      return;
    }
    try {
      state.driveState = source.drive.state();
    } catch (error) {
      state.driveState = 'unavailable';
    }
  }

  function open() {
    root.dataset.open = 'true';
    if (!root.isConnected) document.body.append(root);
    syncDriveState();
    paintAttach();
    refresh().then(() => {
      try { closeBtn.focus({ preventScroll: true }); } catch (error) { /* 무시 */ }
    });
  }

  function close() {
    root.dataset.open = 'false';
    closeZoom();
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
    addAttachments,
    attachFiles,
    openZoom,
    getView: () => state.view,
    getAttachments: () => state.attachments.slice(),
    isOpen: () => root.dataset.open === 'true'
  });
}
