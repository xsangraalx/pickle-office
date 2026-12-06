/**
 * 무작위 인사이트 화면 DOM 스모크 테스트 (jsdom)
 *
 * 실제 화면 코드(`integration/insights/ui/mount.mjs`)를 jsdom 에서 그려 보고
 * 필터·저장·중복 안내·적용 후보·한 줄 적용이 오류 없이 동작하는지 확인합니다.
 *
 * jsdom 은 이 저장소의 의존성이 아닙니다(QA 환경 모듈). 없으면 SKIP 하고 exit 0 입니다.
 *   JSDOM_MODULE=/path/to/jsdom/lib/api.js node tests/insights/ui-smoke.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const JSDOM_MODULE = process.env.JSDOM_MODULE || '/workspace/tmp/jsdomenv/node_modules/jsdom/lib/api.js';

let JSDOM = null;
try {
  ({ JSDOM } = await import(JSDOM_MODULE));
} catch (error) {
  JSDOM = null;
}

if (!JSDOM) {
  test('jsdom 이 없어 DOM 스모크 테스트를 건너뜁니다', () => {
    console.log('SKIP UI-SMOKE: jsdom 을 찾지 못했습니다(JSDOM_MODULE 로 지정).');
  });
} else {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://example.test/' });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.Node = dom.window.Node;
  globalThis.HTMLElement = dom.window.HTMLElement;
  try { globalThis.navigator = dom.window.navigator; } catch (error) { /* Node 21+ 는 navigator 가 읽기 전용 */ }
  globalThis.Image = dom.window.Image;
  globalThis.FileReader = dom.window.FileReader;
  dom.window.confirm = () => true;

  const { createInsightBoard } = await import('../../integration/insights/ui/mount.mjs');
  const { SEED_ITEMS } = await import('../../integration/insights/seeds.mjs');
  const { TYPE } = await import('../../integration/insights/insights.mjs');

  const tick = () => new Promise(resolve => setTimeout(resolve, 25));
  const NOW = Date.parse('2026-12-06T12:00:00.000Z');

  function createSource({ items = [], dismissed = [] } = {}) {
    const state = { items: items.slice(), dismissed: dismissed.slice(), puts: [], removed: [] };
    return {
      state,
      seeds: SEED_ITEMS,
      async load() {
        return {
          items: state.items.slice(),
          dismissed: state.dismissed.slice(),
          storage: { mode: 'live', label: '비공개 저장소', note: '로그인한 계정에만 보입니다.', writable: true },
          error: null
        };
      },
      async put(item) {
        state.puts.push(item);
        state.items = [...state.items.filter(entry => entry.id !== item.id), item];
        return { ok: true, stored: 'live', storage: { mode: 'live', label: '비공개 저장소', note: '', writable: true } };
      },
      async remove(id) {
        state.removed.push(id);
        state.items = state.items.filter(entry => entry.id !== id);
        return { ok: true, stored: 'live' };
      },
      async saveDismissed(list) {
        state.dismissed = list.slice();
        return { ok: true, stored: 'live' };
      }
    };
  }

  async function openBoard(source) {
    const board = createInsightBoard({ source, clock: () => NOW });
    board.open();
    await tick();
    return board;
  }

  test('보드가 오류 없이 그려지고 예시 카드·3지표·필터가 채워진다', async () => {
    const board = await openBoard(createSource());
    const root = board.root;
    assert.equal(root.dataset.open, 'true');
    assert.equal(root.querySelectorAll('.sins-metric').length, 3);
    assert.equal(root.querySelectorAll('.sins-chip').length, 6);
    assert.equal(root.querySelectorAll('.sins-card').length, SEED_ITEMS.length);
    assert.match(root.querySelector('.sins-metric dd').textContent, new RegExp(String(SEED_ITEMS.length)));
    board.destroy();
  });

  test('필터 칩을 누르면 그 유형만 남는다', async () => {
    const board = await openBoard(createSource());
    const chip = board.root.querySelector(`.sins-chip[data-filter="${TYPE.TOOL}"]`);
    assert.ok(chip, '툴 칩이 있어야 합니다');
    chip.click();
    await tick();
    const cards = [...board.root.querySelectorAll('.sins-card')];
    assert.ok(cards.length > 0);
    assert.ok(cards.every(card => card.dataset.type === TYPE.TOOL));
    const active = board.root.querySelector(`.sins-chip[data-filter="${TYPE.TOOL}"]`);
    assert.equal(active.getAttribute('aria-pressed'), 'true');
    board.destroy();
  });

  test('입력 → 자동 분류 → 저장이 되고 카드가 늘어난다', async () => {
    const source = createSource();
    const board = await openBoard(source);
    const before = board.root.querySelectorAll('.sins-card').length;

    const input = board.root.querySelector('#sins-input');
    input.value = '표를 쓰면 AI가 읽기 쉽다 https://example.com/table-tip';
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 320));
    assert.match(board.root.querySelector('.sins-detect-row').textContent, /실무 지식|유용한 툴/);

    board.root.querySelector('.sins-save').click();
    await tick();
    await tick();

    assert.equal(source.state.puts.length, 1);
    const saved = source.state.puts[0];
    assert.ok(saved.id.startsWith('ins_'));
    assert.equal(saved.seed, false);
    assert.equal(input.value, '', '저장하면 입력창이 비워집니다');
    assert.equal(board.root.querySelectorAll('.sins-card').length, before + 1);
    board.destroy();
  });

  test('같은 링크를 또 넣으면 한 번 더 눌러야 저장된다', async () => {
    const source = createSource();
    const board = await openBoard(source);
    const input = board.root.querySelector('#sins-input');
    const save = board.root.querySelector('.sins-save');

    input.value = '중복 확인용 툴 https://example.com/dup-check 무료';
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 320));
    save.click();
    await tick();
    await tick();
    assert.equal(source.state.puts.length, 1);

    input.value = '중복 확인용 툴 https://example.com/dup-check 무료';
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    await tick();
    save.click();
    await tick();
    assert.equal(source.state.puts.length, 1, '첫 클릭은 중복 안내만');
    assert.match(board.root.querySelector('.sins-detect').textContent, /이미 있습니다/);

    save.click();
    await tick();
    await tick();
    assert.equal(source.state.puts.length, 2, '두 번째 클릭에서 저장');
    board.destroy();
  });

  test('예시를 내 목록에 담으면 seed=false 로 저장된다', async () => {
    const source = createSource();
    const board = await openBoard(source);
    const card = board.root.querySelector('.sins-card[data-seed="true"]');
    const adopt = [...card.querySelectorAll('.sins-act')].find(button => button.textContent.includes('내 목록에 담기'));
    assert.ok(adopt);
    adopt.click();
    await tick();
    await tick();
    assert.equal(source.state.puts.length, 1);
    assert.equal(source.state.puts[0].seed, false);
    const stored = board.root.querySelectorAll('.sins-card[data-seed="false"]');
    assert.ok(stored.length >= 1);
    board.destroy();
  });

  test('적용 후보를 누르면 저장 값이 applied=true 로 바뀐다', async () => {
    const { makeInsight } = await import('../../integration/insights/insights.mjs');
    const item = makeInsight({ text: '내 지식 메모', type: TYPE.KNOWLEDGE }, { now: NOW });
    const source = createSource({ items: [item] });
    const board = await openBoard(source);
    const card = board.root.querySelector(`.sins-card[data-type="${TYPE.KNOWLEDGE}"]`);
    const applied = [...card.querySelectorAll('.sins-act')].find(button => button.textContent.trim() === '적용 후보');
    assert.ok(applied);
    applied.click();
    await tick();
    await tick();
    assert.equal(source.state.puts.at(-1).applied, true);
    assert.ok(board.root.querySelector('.sins-applied'));
    board.destroy();
  });

  test('명언 카드에서 한 줄 적용을 적으면 note 로 저장된다', async () => {
    const { makeInsight } = await import('../../integration/insights/insights.mjs');
    const item = makeInsight({ text: '“기록이 자산이다.”', type: TYPE.QUOTE }, { now: NOW });
    const source = createSource({ items: [item] });
    const board = await openBoard(source);
    const card = board.root.querySelector(`.sins-card[data-type="${TYPE.QUOTE}"]`);
    const edit = [...card.querySelectorAll('.sins-act')].find(button => button.textContent.includes('한 줄 적용'));
    edit.click();
    await tick();
    const area = board.root.querySelector('.sins-noteinput');
    assert.ok(area, '메모 입력창이 열려야 합니다');
    area.value = '매일 저녁 원고 한 편 기록하기';
    area.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    const save = [...board.root.querySelectorAll('.sins-act, .sins-pill')].find(button => button.textContent.includes('한 줄 적용 저장'));
    save.click();
    await tick();
    await tick();
    assert.equal(source.state.puts.at(-1).note, '매일 저녁 원고 한 편 기록하기');
    board.destroy();
  });

  test('예시 지우기는 지운 목록을 저장하고 카드에서 뺀다', async () => {
    const source = createSource();
    const board = await openBoard(source);
    const before = board.root.querySelectorAll('.sins-card').length;
    const card = board.root.querySelector('.sins-card[data-seed="true"]');
    const drop = [...card.querySelectorAll('.sins-act')].find(button => button.textContent.trim() === '예시 지우기');
    drop.click();
    await tick();
    await tick();
    assert.equal(source.state.dismissed.length, 1);
    assert.equal(board.root.querySelectorAll('.sins-card').length, before - 1);
    board.destroy();
  });

  test('Escape 로 닫힌다', async () => {
    const board = await openBoard(createSource());
    document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape' }));
    assert.equal(board.root.dataset.open, 'false');
    board.destroy();
  });

  /* ------------------------------------------------------------ 사진 10장 */
  function prepared(count, prefix = '사진') {
    return Array.from({ length: count }, (_, index) => ({
      key: `${prefix}-${index}`,
      name: `${prefix} ${index + 1}.png`,
      mime: 'image/png',
      size: 1000 + index,
      dataUrl: 'data:image/png;base64,AAAA',
      width: 640,
      height: 480
    }));
  }

  test('사진은 10장까지 붙고 개별 삭제·개수 표시가 된다', async () => {
    const board = await openBoard(createSource());
    const accepted = board.addAttachments(prepared(12));
    await tick();
    assert.equal(accepted, 10);
    assert.equal(board.root.querySelectorAll('.sins-attach-tile').length, 10);
    assert.match(board.root.querySelector('.sins-attach-count').textContent, /사진 10\/10/);
    assert.match(board.root.querySelector('.sins-status').textContent, /최대 10장/);

    board.root.querySelector('.sins-thumb-x').click();
    await tick();
    assert.equal(board.root.querySelectorAll('.sins-attach-tile').length, 9);
    assert.match(board.root.querySelector('.sins-attach-count').textContent, /사진 9\/10/);
    board.destroy();
  });

  test('사진 3장과 글을 저장하면 카드에 썸네일 그리드가 나온다', async () => {
    const source = createSource();
    const board = await openBoard(source);
    board.addAttachments(prepared(3));
    const input = board.root.querySelector('#sins-input');
    input.value = '화면 캡처 모음 https://example.com/shots';
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 300));
    board.root.querySelector('.sins-save').click();
    await tick();
    await tick();

    assert.equal(source.state.puts.length, 1);
    const saved = source.state.puts[0];
    assert.equal(saved.images.length, 3);
    assert.match(saved.images[0].dataUrl, /^data:image/);
    assert.equal(board.root.querySelectorAll('.sins-attach-tile').length, 0, '저장하면 첨부칸이 비워집니다');

    const gallery = board.root.querySelector('.sins-card .sins-gallery');
    assert.ok(gallery, '카드에 갤러리가 있어야 합니다');
    assert.equal(gallery.querySelectorAll('.sins-shot').length, 3);
    assert.match(board.root.querySelector('.sins-gallery-note').textContent, /사진 3장/);
    board.destroy();
  });

  test('카드 사진을 누르면 라이트박스가 열리고 좌우로 넘긴다', async () => {
    const source = createSource();
    const board = await openBoard(source);
    board.addAttachments(prepared(3));
    board.root.querySelector('#sins-input').value = '넘기기 확인';
    board.root.querySelector('.sins-save').click();
    await tick();
    await tick();

    const shots = board.root.querySelectorAll('.sins-card .sins-shot-btn');
    shots[1].click();
    await tick();
    const zoom = board.root.querySelector('.sins-zoom');
    assert.equal(zoom.hidden, false);
    assert.match(zoom.querySelector('.sins-zoom-count').textContent, /^2\/3$/);

    zoom.querySelectorAll('.sins-zoom-step')[1].click();
    await tick();
    assert.match(zoom.querySelector('.sins-zoom-count').textContent, /^3\/3$/);

    document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape' }));
    await tick();
    assert.equal(zoom.hidden, true);
    board.destroy();
  });

  test('드라이브 계정이 없으면 사진은 이 브라우저에만 저장된다', async () => {
    const source = createSource();
    source.drive = {
      state: () => 'unavailable',
      connect: async () => { throw new Error('DRIVE_NO_ACCOUNT'); },
      upload: async () => ({ refs: [], failed: [] }),
      openImage: async () => ({ ok: false, code: '', url: '' })
    };
    const board = await openBoard(source);
    board.addAttachments(prepared(2));
    await tick();
    assert.match(board.root.querySelector('.sins-attach-where').textContent, /이 브라우저에만/);
    assert.equal([...board.root.querySelectorAll('.sins-attach .sins-pill')].some(button => button.textContent.includes('드라이브 연결')), false, '로그인 전에는 연결 버튼을 내지 않습니다');

    board.root.querySelector('#sins-input').value = '로그인 전 사진';
    board.root.querySelector('.sins-save').click();
    await tick();
    await tick();
    assert.equal(source.state.puts.length, 1);
    assert.match(source.state.puts[0].images[0].dataUrl, /^data:image/);
    assert.match(board.root.querySelector('.sins-status').textContent, /이 브라우저에만/);
    board.destroy();
  });

  test('드라이브를 쓸 수 있는 보드: 연결 전 안내 → 연결하면 참조로 저장', async () => {
    const source = createSource();
    let connected = false;
    let uploaded = [];
    source.drive = {
      state: () => (connected ? 'ready' : 'needs-auth'),
      connect: async () => { connected = true; return { ok: true, state: 'ready' }; },
      upload: async photos => {
        uploaded = photos;
        return {
          refs: photos.map((photo, index) => ({
            key: photo.key,
            name: photo.name,
            mime: 'image/jpeg',
            driveFileId: `file-${index + 1}`,
            driveUrl: `https://drive.google.com/file/d/file-${index + 1}/view`,
            thumbUrl: `https://lh3.googleusercontent.com/t${index + 1}=w800`
          })),
          failed: []
        };
      },
      openImage: async () => ({ ok: false, code: '', url: '' })
    };
    const board = await openBoard(source);
    board.addAttachments(prepared(2));
    await tick();
    const connectBtn = [...board.root.querySelectorAll('.sins-attach .sins-pill')].find(button => button.textContent.includes('드라이브 연결'));
    assert.ok(connectBtn, '드라이브 연결 버튼이 있어야 합니다');

    board.root.querySelector('#sins-input').value = '드라이브로 저장';
    board.root.querySelector('.sins-save').click();
    await tick();
    await tick();
    assert.equal(source.state.puts.length, 0, '연결 전에는 저장하지 않고 안내합니다');
    assert.match(board.root.querySelector('.sins-status').textContent, /드라이브/);

    connectBtn.click();
    await tick();
    board.root.querySelector('.sins-save').click();
    await tick();
    await tick();
    assert.equal(uploaded.length, 2, '두 장이 드라이브로 올라갑니다');
    assert.equal(source.state.puts.length, 1);
    const saved = source.state.puts[0];
    assert.equal(saved.images.length, 2);
    assert.equal(saved.images[0].driveFileId, 'file-1');
    assert.equal(saved.images[0].dataUrl, undefined, 'RTDB 로 가는 항목에 바이트 없음');

    const gallery = board.root.querySelector('.sins-card .sins-gallery');
    assert.ok(gallery);
    assert.equal(gallery.querySelectorAll('.sins-shot').length, 2);
    board.destroy();
  });
}
