import test from 'node:test';
import assert from 'node:assert/strict';
import {createPageTransport, instructionKey, instructionStatusLabel} from '../../modules/studio/page-source.mjs';

function fakeWin(store) {
  const user = {uid: 'owner-1', getIdToken: async () => 'token'};
  return {
    VillageAccess: {
      authState: () => ({signedIn: true, uid: 'owner-1'}),
      authorize: () => true,
      status: () => ({owner: {configured: true}}),
      canAccess: () => ({allowed: true})
    },
    firebase: {auth: () => ({currentUser: user})},
    fetch: async (url, options = {}) => {
      const path = new URL(url).pathname;
      const method = options.method || 'GET';
      const json = (value, status = 200, headers = {}) => ({
        ok: status >= 200 && status < 300, status,
        headers: {get: name => headers[name] || headers[name.toLowerCase()] || null},
        json: async () => value, text: async () => JSON.stringify(value)
      });
      if (path.startsWith('/messages/')) {
        const key = path.slice('/messages/'.length, -'.json'.length);
        if (method === 'GET') return json(store.get(key) ?? null, 200, {ETag: store.has(key) ? '"v1"' : '"null"'});
        if (method === 'PUT') {
          if (store.has(key)) return json({error: 'exists'}, 412);
          store.set(key, JSON.parse(options.body));
          return json(store.get(key));
        }
        if (method === 'PATCH') {
          store.set(key, {...store.get(key), ...JSON.parse(options.body)});
          return json(store.get(key));
        }
      }
      if (path === '/meta.json' || path === '/meta/museMentions.json') return json({});
      return json(null, 404);
    }
  };
}

test('instruction key locks work id and stage', () => {
  assert.equal(instructionKey('1024', 4), 'auto-1024-s4');
  assert.equal(instructionKey('bad/id', 4), null);
  assert.equal(instructionKey('1024', 9), null);
  assert.equal(instructionStatusLabel('pending'), '수신 대기');
  assert.equal(instructionStatusLabel('working'), '착수함');
});

test('sendInstruction writes village chat queue once and reports duplicate', async () => {
  const store = new Map();
  const session = createPageTransport(fakeWin(store));
  const sent = await session.sendInstruction({
    key: 'auto-1024-s4', owner: '곰뎅', text: '@곰뎅 원고 1024 4단계 재시작',
    workId: '1024', stage: 4, channel: '뷰티', kind: 'restart'
  });
  assert.equal(sent.status, 'pending');
  assert.equal(sent.label, '수신 대기');
  assert.equal(store.get('auto-1024-s4').mentions[0], '@곰뎅');
  assert.equal(store.get('auto-1024-s4').automation.lockKey, 'auto-1024-s4');

  const again = await session.sendInstruction({
    key: 'auto-1024-s4', owner: '곰뎅', text: '@곰뎅 중복', workId: '1024', stage: 4, channel: '뷰티'
  });
  assert.equal(again.duplicate, true);
  assert.match(store.get('auto-1024-s4').text, /재시작/);

  store.get('auto-1024-s4').status = 'working';
  const status = await session.readInstruction('auto-1024-s4');
  assert.equal(status.label, '착수함');
});

test('error instruction can be retried through the same lock', async () => {
  const store = new Map([['auto-7-s2', {
    status: 'error', retryCount: 0, text: 'old',
    automation: {lockKey: 'auto-7-s2', owner: '채티'}
  }]]);
  const session = createPageTransport(fakeWin(store));
  const sent = await session.sendInstruction({
    key: 'auto-7-s2', owner: '채티', text: '@채티 원고 7 2단계 재시작', workId: '7', stage: 2, channel: '리빙'
  });
  assert.equal(sent.status, 'pending');
  assert.equal(store.get('auto-7-s2').retryCount, 1);
  assert.match(store.get('auto-7-s2').text, /재시작/);
});
