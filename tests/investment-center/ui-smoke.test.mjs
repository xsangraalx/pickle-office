/**
 * 3탭 화면 DOM 스모크 테스트 (jsdom)
 *
 * 실제 화면 코드(`ui/mount.mjs`)를 jsdom 에서 그려 보고, 탭 전환·토글·3줄 카드·
 * 거래 입력·공시 타임라인이 **오류 없이** 동작하는지 확인합니다.
 *
 * jsdom 은 이 저장소의 의존성이 아닙니다(QA 환경 모듈). 없으면 SKIP 하고 exit 0 입니다.
 *   JSDOM_MODULE=/path/to/jsdom/lib/api.js node tests/investment-center/ui-smoke.test.mjs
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

  const { createStockLabScreen } = await import('../../integration/investment-center/ui/mount.mjs');
  const { createDemoSource } = await import('../../integration/investment-center/ui/demo.mjs');

  const tick = () => new Promise(resolve => setTimeout(resolve, 20));

  test('3탭 화면이 오류 없이 그려지고 값이 채워진다', async () => {
    const source = await createDemoSourceLike();
    const screen = createStockLabScreen({ source });
    screen.open();
    await tick();
    await tick();

    const root = screen.root;
    assert.equal(root.dataset.open, 'true');

    const tabs = [...root.querySelectorAll('.sl3-tab')];
    assert.deepEqual(tabs.map(tab => tab.children[0].textContent), ['내 종목3', '단타 후보1', '공시·뉴스5']);
    assert.equal(tabs[0].getAttribute('aria-selected'), 'true');
    /* 컬러 알약 탭 — 내 종목 딥네이비 / 단타 후보 에메랄드 / 공시·뉴스 앰버 */
    assert.deepEqual(tabs.map(tab => tab.dataset.tone), ['navy', 'emerald', 'amber']);

    const metrics = [...root.querySelectorAll('.sl3-metric')];
    assert.equal(metrics.length, 3);
    assert.deepEqual(metrics.map(metric => metric.querySelector('dt').textContent), ['총 평가액', '오늘 손익', '실현손익']);
    assert.notEqual(metrics[0].querySelector('dd').textContent, '—');
    /* 지표 카드마다 아이콘 1개 */
    assert.equal(root.querySelectorAll('.sl3-metric-icon svg').length, 3);

    const holdingsPanel = root.querySelector('[data-panel="holdings"]');
    const cards = [...holdingsPanel.querySelectorAll('.sl3-card')];
    assert.equal(cards.length, 3, '보유 3종목');
    assert.match(cards[0].querySelector('.sl3-price').textContent, /원|시세 미확인/);
    assert.match(cards[0].querySelector('.sl3-rate b').textContent, /^[+-]?\d/);
    const lines = [...cards[0].querySelectorAll('.sl3-line')];
    assert.equal(lines.length, 3);
    assert.deepEqual(lines.map(line => line.querySelector('.sl3-no').textContent), ['①', '②', '③']);
    assert.equal(cards[0].querySelectorAll('.sl3-line-icon svg').length, 3);

    /* 역할별 컬러 액션 버튼 3개 */
    const actions = [...cards[0].querySelectorAll('.sl3-act')];
    assert.deepEqual(actions.map(button => button.textContent), ['+ 매수/매도 기록', '공시 보기', '상세 펼치기']);
    assert.deepEqual(actions.map(button => button.dataset.tone), ['indigo', 'teal', 'slate']);

    /* 카드 펼치기 */
    cards[0].querySelector('[data-action="detail"]').dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    const expanded = root.querySelector('[data-panel="holdings"]').querySelectorAll('.sl3-card')[0];
    assert.equal(expanded.dataset.expanded, 'true');
    assert.match(expanded.querySelector('[data-action="detail"]').textContent, /접기/);

    assert.equal(root.querySelector('.sl3-add').hidden, false);
    screen.destroy();
  });

  test('오늘 볼 것 배너의 컬러 칩이 해당 탭·토글로 이동한다', async () => {
    const source = await createDemoSourceLike();
    const screen = createStockLabScreen({ source });
    screen.open();
    await tick();
    await tick();
    const root = screen.root;

    const banner = root.querySelector('.sl3-today');
    assert.ok(banner, '오늘 볼 것 배너');
    assert.equal(banner.querySelector('.sl3-today-title b').textContent, '오늘 볼 것');
    const chips = [...banner.querySelectorAll('.sl3-quick')];
    assert.deepEqual(chips.map(chip => chip.dataset.chip), ['disclosure', 'day', 'swing']);
    assert.deepEqual(chips.map(chip => chip.textContent), ['새 공시 2건', '당일 단타 1종', '1주 스윙 2종']);

    /* 새 공시 칩 → 공시·뉴스 탭 */
    chips[0].dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    assert.equal(root.querySelector('[data-panel="feed"]').dataset.active, 'true');
    assert.ok(root.querySelectorAll('.sl3-feed-row').length >= 3);

    screen.setTab('holdings');
    /* 1주 스윙 칩 → 단타 후보 탭 + 1주 스윙 토글 */
    root.querySelector('[data-chip="swing"]').dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    await tick();
    await tick();
    assert.equal(root.querySelector('[data-panel="swing"]').dataset.active, 'true');
    assert.equal(root.querySelector('.sl3-toggle [data-mode="swing"]').getAttribute('aria-pressed'), 'true');

    screen.setTab('holdings');
    /* 당일 단타 칩 → 당일 단타 토글 */
    root.querySelector('[data-chip="day"]').dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    await tick();
    await tick();
    assert.equal(root.querySelector('[data-panel="swing"]').dataset.active, 'true');
    assert.equal(root.querySelector('.sl3-toggle [data-mode="day"]').getAttribute('aria-pressed'), 'true');
    screen.destroy();
  });

  test('카드 액션 — 매수/매도 기록은 종목명을 채우고, 공시 보기는 그 종목만 거른다', async () => {
    const source = await createDemoSourceLike();
    const screen = createStockLabScreen({ source });
    screen.open();
    await tick();
    await tick();
    const root = screen.root;
    const card = root.querySelector('[data-panel="holdings"] .sl3-card');

    card.querySelector('[data-action="record"]').dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    assert.equal(root.querySelector('.sl3-input').dataset.open, 'true');
    assert.match(root.querySelector('#sl3-natural').value, /^테스트전자/);
    root.querySelector('.sl3-input .sl3-close').dispatchEvent(new dom.window.Event('click', { bubbles: true }));

    card.querySelector('[data-action="disclosure"]').dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    const feedPanel = root.querySelector('[data-panel="feed"]');
    assert.equal(feedPanel.dataset.active, 'true');
    assert.match(feedPanel.querySelector('.sl3-feed-filter').textContent, /테스트전자/);
    const rows = [...feedPanel.querySelectorAll('.sl3-feed-row')];
    assert.ok(rows.length > 0);
    assert.ok(rows.every(row => row.textContent.includes('테스트전자')), '다른 종목 기사는 숨긴다');

    /* 전체 보기로 필터 해제 */
    feedPanel.querySelector('.sl3-feed-clear').dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    assert.ok(root.querySelectorAll('[data-panel="feed"] .sl3-feed-row').length > rows.length);
    screen.destroy();
  });

  test('탭을 바꾸면 단타 토글과 공시 타임라인이 나온다', async () => {
    const source = await createDemoSourceLike();
    const screen = createStockLabScreen({ source });
    screen.open();
    await tick();
    await tick();
    const root = screen.root;

    screen.setTab('swing');
    const toggle = [...root.querySelectorAll('.sl3-toggle button')];
    assert.deepEqual(toggle.map(button => button.textContent), ['당일 단타', '1주 스윙']);
    assert.equal(toggle[0].getAttribute('aria-pressed'), 'true');
    assert.match(root.querySelector('.sl3-order-note').textContent, /주문 기능이 없습니다/);
    assert.ok(root.querySelectorAll('.sl3-chip').length >= 3);
    assert.equal(root.querySelector('.sl3-add').hidden, true);

    /* 1주 스윙으로 전환 */
    toggle[1].dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    await tick();
    await tick();
    const after = [...root.querySelectorAll('.sl3-toggle button')];
    assert.equal(after[1].getAttribute('aria-pressed'), 'true');

    screen.setTab('feed');
    const rows = [...root.querySelectorAll('.sl3-feed-row')];
    assert.ok(rows.length >= 3);
    assert.ok(rows.some(row => row.textContent.includes('공시')));
    assert.ok(rows.some(row => row.textContent.includes('수급')));
    assert.ok(!rows.some(row => row.textContent.includes('리딩방')), '광고는 걸러진다');
    screen.destroy();
  });

  test('한 줄 입력으로 거래가 기록되고 지표가 갱신된다', async () => {
    const source = await createDemoSourceLike();
    const screen = createStockLabScreen({ source });
    screen.open();
    await tick();
    await tick();
    const root = screen.root;

    const before = root.querySelector('[data-metric="totalValue"] dd').textContent;
    root.querySelector('.sl3-add').dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    const input = root.querySelector('#sl3-natural');
    input.value = '테스트전자 10주 72,000원 매수';
    root.querySelector('.sl3-submit').dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    await tick();
    await tick();

    const result = root.querySelector('.sl3-result').textContent;
    assert.match(result, /기록 완료/);
    const after = root.querySelector('[data-metric="totalValue"] dd').textContent;
    assert.notEqual(after, before, '평가액이 다시 계산된다');
    screen.destroy();
  });

  test('확인되지 않은 종목은 코드를 묻고 저장하지 않는다', async () => {
    const source = await createDemoSourceLike();
    const screen = createStockLabScreen({ source });
    screen.open();
    await tick();
    await tick();
    const root = screen.root;

    root.querySelector('.sl3-add').dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    root.querySelector('#sl3-natural').value = '없는종목 5주 1,000원 매수';
    root.querySelector('.sl3-submit').dispatchEvent(new dom.window.Event('click', { bubbles: true }));
    await tick();
    await tick();
    const result = root.querySelector('.sl3-result').textContent;
    assert.match(result, /종목 코드|확인/);
    screen.destroy();
  });

  /** 데모 소스 — `js/village-stocklab.js` 의 createDemoSource 와 같은 역할(부트 부작용 없이). */
  async function createDemoSourceLike() {
    const demo = await import('../../integration/investment-center/ui/demo.mjs');
    const service = demo.createDemoService();
    await service.load();
    return {
      demo: true,
      status: () => 'DEMO',
      session: () => ({ authenticated: true, ownerVerified: true, demo: true }),
      policies: () => [],
      resolveTicker: name => (demo.demoDirectory().holdings.find(item => item.name === name) || {}).ticker ?? null,
      tradesForForm: () => service.trades(),
      saveAllTrades: trades => service.replaceAll(trades),
      mountVerifiedForm: null,
      async load() {
        const views = service.views();
        return {
          summary: views.summary,
          holdings: views.holdings,
          feed: views.feed,
          swingItems: demo.demoStockItems(),
          trades: service.trades().length,
          opening: 0,
          session: { authenticated: true, ownerVerified: true, demo: true },
          status: 'DEMO'
        };
      },
      record: text => service.record(text),
      addTrade: fields => service.addTrade(fields),
      onMode: async () => {},
      onClose: () => {}
    };
  }
}
