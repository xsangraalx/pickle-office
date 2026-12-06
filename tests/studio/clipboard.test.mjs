import test from 'node:test';
import assert from 'node:assert/strict';
import {copyText} from '../../modules/studio/clipboard.mjs';

const area = () => {
  const el = { value: '', style: {}, attrs: {}, removed: false,
    setAttribute(k, v) { this.attrs[k] = v; }, select() { this.selected = true; }, remove() { this.removed = true; } };
  return el;
};

test('Clipboard API copies the manuscript body as-is', async () => {
  let written = null;
  const win = {
    isSecureContext: true,
    navigator: { clipboard: { writeText: async (text) => { written = text; } } },
    document: { createElement: () => area(), body: { append() {} } }
  };
  assert.equal(await copyText(win, '첫 줄\n둘째 줄'), 'copied');
  assert.equal(written, '첫 줄\n둘째 줄');
});

test('empty or whitespace text is not sent to the clipboard', async () => {
  let called = 0;
  const win = { isSecureContext: true, navigator: { clipboard: { writeText: async () => { called += 1; } } } };
  assert.equal(await copyText(win, ''), 'empty');
  assert.equal(await copyText(win, '   \n '), 'empty');
  assert.equal(await copyText(win, null), 'empty');
  assert.equal(called, 0);
});

test('a denied Clipboard API falls back to execCommand and reports the real result', async () => {
  const created = [];
  const makeWin = (ok) => ({
    isSecureContext: true,
    navigator: { clipboard: { writeText: async () => { throw new Error('denied'); } } },
    document: {
      createElement: () => { const el = area(); created.push(el); return el; },
      body: { append() {} },
      execCommand: (command) => command === 'copy' && ok
    }
  });
  assert.equal(await copyText(makeWin(true), '본문'), 'copied');
  assert.equal(created[0].value, '본문');
  assert.equal(created[0].removed, true);
  assert.equal(await copyText(makeWin(false), '본문'), 'failed');
});

test('no clipboard at all reports unsupported instead of copying silently', async () => {
  assert.equal(await copyText({ navigator: {} }, '본문'), 'unsupported');
  assert.equal(await copyText({}, '본문'), 'unsupported');
});
