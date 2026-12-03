/**
 * 실시간 지시 — 소유자 인증 복구 · 계정 기능(로그아웃·계정 전환) · @직원명 대상 지정 회귀 검사
 * (2026-12-04 대표님 지시 -P7wRgGKFqnFTK2lrK97)
 *
 * 확인하는 것
 *  1) 소유자 판정이 **부트가 넘겨받는 스냅샷 모양**에서 UID 를 찾는가.
 *     2026-12-03 배포본은 `snapshot.uid` 만 보아(실제 값은 `account.uid`) 항상 조기 반환했고,
 *     그 결과 소유자(xsangraalx)까지 '이 계정은 대표님 이름으로 보낼 수 없습니다(소유자 전용)'으로 막혔다.
 *  2) 설정 패널의 네 가지 계정 기능 — 로그인 계정(이메일)·소유자 인증 상태·로그아웃·계정 전환.
 *  3) `@직원명` 직접 입력과 직원 선택 버튼이 같은 대상(mentions·target)으로 저장되는가.
 *  4) 기존 차단(비소유자·미로그인)은 그대로인가.
 *  5) 실제 번들(js/village-final.js)에 같은 판정이 들어 있는가.
 *
 * 사용: node tests/integration/chat-account-switch.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MENTION_ALL,
  OWNER_STATUS,
  createRealtimeDirectiveRoom,
  mentionOf,
  mentionPrefixFor,
  ownerStatusView,
  parseDirectiveText,
  readPrincipal,
  readSessionEmail,
  settingsPanelHtml,
  stripLeadingMentions,
  targetSpecFromText
} from '../../js/village-final.src.js';
import { setKnownExhausted } from '../../integration/daily-ops/staff-availability.mjs';
import { resolveSessionUid } from '../../integration/access-control/owner-verify.mjs';

setKnownExhausted([]); // 대상 라우팅 검사 — 소진표는 staff-availability.test.mjs 에서 따로 검증

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const clock = () => 1796334000000; // 2026-12-04 09:00 KST
const OWNER_UID = 'uid_owner_test_000000000000';

let count = 0;
const queued = [];
const test = (name, fn) => queued.push([name, fn]);

/* ---------------- 1. 소유자 판정 — 스냅샷 모양 ---------------- */
test('A01 부트가 넘기는 모양(account.uid)에서 UID 를 찾는다 — 2026-12-03 결함', () => {
  /* access.status() = 부트 paint() 가 넘기는 값. 최상위 uid 가 없다. */
  const viewShape = { state: 'signed_in', allowed: true, account: { uid: OWNER_UID, emailHashPrefix: 'abcdef12' } };
  assert.equal(resolveSessionUid(viewShape), OWNER_UID, 'account.uid 를 읽어야 한다');
  assert.equal(resolveSessionUid({ state: 'signed_in', account: { uid: '  ' } }), null);
  assert.equal(resolveSessionUid({ state: 'signed_out', account: null }), null);
  assert.equal(resolveSessionUid(null), null);
});

test('A02 authState() 모양(최상위 uid)도 그대로 받는다 — 기존 경로 유지', () => {
  assert.equal(resolveSessionUid({ state: 'signed_in', uid: OWNER_UID }), OWNER_UID);
  assert.equal(resolveSessionUid({ uid: '  ' + OWNER_UID + '  ' }), OWNER_UID, '공백은 정리한다');
});

test('A03 부트가 resolveSessionUid 를 쓰고, snapshot.uid 단독 판정으로 돌아가지 않는다', () => {
  const boot = fs.readFileSync(path.join(repo, 'js/village-access-boot.js'), 'utf8');
  assert.ok(boot.includes('verifyMod.resolveSessionUid(snapshot)'), '부트가 공용 UID 해석을 쓴다');
  assert.ok(!/!snapshot\.uid\)\s*\{\s*clearOwnerVerified/.test(boot), 'snapshot.uid 단독 조기 반환 금지');
});

test('A04 부트는 계정 전환·재확인 함수를 노출하고, 계정 선택창을 강제한다', () => {
  const boot = fs.readFileSync(path.join(repo, 'js/village-access-boot.js'), 'utf8');
  assert.ok(boot.includes("setCustomParameters({ prompt: 'select_account' })"), '계정 선택창(prompt=select_account)');
  assert.ok(boot.includes('global.PAV_SIGN_IN = function'), '계정 전환·재로그인 함수 노출');
  assert.ok(boot.includes('global.PAV_OWNER_RECHECK = function'), '소유자 인증 다시 확인 함수 노출');
  assert.ok(boot.includes('{ force: true }'), '재확인은 캐시된 성공을 건너뛴다');
  assert.ok(boot.includes("signInWithPopup(provider)") && boot.includes('signInWithRedirect(provider)'),
    '팝업 우선 + 모바일 리다이렉트 폴백');
  assert.ok(/global\.PAV_OWNER_VERIFY = null/.test(boot), '로그아웃·계정 전환 때 판정 근거도 지운다');
});

/* ---------------- 2. 설정 패널 — 네 가지 계정 기능 ---------------- */
test('B01 소유자 인증 상태는 세 가지로만 표시한다', () => {
  const verified = ownerStatusView({ authenticated: true, ownerMode: 'owner_verified', ownerVerify: { result: 'verified', detail: 'rule_allowed' } });
  assert.equal(verified.key, OWNER_STATUS.VERIFIED);
  assert.equal(verified.label, '소유자 인증됨');
  assert.equal(verified.canSendAsOwner, true);

  const notOwner = ownerStatusView({ authenticated: true, ownerMode: 'not_owner' });
  assert.equal(notOwner.key, OWNER_STATUS.NOT_OWNER);
  assert.equal(notOwner.label, '소유자 아님(읽기 전용)');
  assert.equal(notOwner.canSendAsOwner, false);

  const unknown = ownerStatusView({ authenticated: true, ownerMode: 'owner_unconfigured' });
  assert.equal(unknown.key, OWNER_STATUS.UNKNOWN);
  assert.equal(unknown.label, '미확인');
  assert.equal(unknown.canSendAsOwner, false);

  const signedOut = ownerStatusView({ authenticated: false, ownerMode: 'unauthenticated' });
  assert.equal(signedOut.label, '미확인');
  assert.equal(signedOut.canSendAsOwner, false);
});

test('B02 설정 패널 — 로그인 계정(이메일)·상태·로그아웃·계정 전환', () => {
  const html = settingsPanelHtml({
    principal: {
      authenticated: true,
      ownerMode: 'owner_unconfigured',
      email: 'owner.example@gmail.com',
      account: { emailHashPrefix: '24c3e5d5358140cf0dd70a3944acf9a4' },
      ownerVerify: { result: 'unknown', detail: 'network' }
    },
    counts: { open: 1 },
    messages: [{}, {}]
  });
  assert.ok(html.includes('owner.example@gmail.com'), '현재 로그인 계정(이메일) 표시');
  assert.ok(html.includes('data-vd="account-email"'));
  assert.ok(html.includes('소유자 인증'), '소유자 인증 행');
  assert.ok(html.includes('미확인'), '인증 상태 문구');
  assert.ok(html.includes('data-vd-switch'), '계정 전환 버튼');
  assert.ok(html.includes('data-vd-signout'), '로그아웃 버튼');
  assert.ok(html.includes('data-vd-reverify'), '소유자 인증 다시 확인(미확인일 때)');
  assert.ok(html.includes('서버 판정: unknown'), '판정 근거를 함께 보여 준다');
  assert.ok(!html.includes('<script'), '패널은 마크업만 만든다');
});

test('B03 소유자로 확인되면 다시 확인 버튼은 사라지고, 미로그인에는 계정 버튼이 없다', () => {
  const verified = settingsPanelHtml({
    principal: { authenticated: true, ownerMode: 'owner_verified', email: 'a@b.c', ownerVerify: { result: 'verified', detail: 'rule_allowed' } },
    counts: { open: 0 }, messages: []
  });
  assert.ok(verified.includes('소유자 인증됨'));
  assert.ok(!verified.includes('data-vd-reverify'), '확인된 뒤에는 다시 확인 버튼 없음');
  assert.ok(verified.includes('data-vd-signout') && verified.includes('data-vd-switch'));

  const signedOut = settingsPanelHtml({ principal: { authenticated: false, ownerMode: 'unauthenticated', email: null }, counts: {}, messages: [] });
  assert.ok(signedOut.includes('로그인 안 됨'));
  assert.ok(!signedOut.includes('data-vd-signout') && !signedOut.includes('data-vd-switch'));
});

test('B04 이메일은 세션에서만 읽고, 저장소에는 값이 없다', () => {
  const fakeUser = { email: 'session.only@example.com' };
  const win = { firebase: { auth: () => ({ currentUser: fakeUser }) } };
  assert.equal(readSessionEmail(win), 'session.only@example.com');
  assert.equal(readSessionEmail({ firebase: { auth: () => ({ currentUser: null }) } }), null);
  assert.equal(readSessionEmail(null), null);

  const src = fs.readFileSync(path.join(repo, 'js/village-final.src.js'), 'utf8');
  const boot = fs.readFileSync(path.join(repo, 'js/village-access-boot.js'), 'utf8');
  const verify = fs.readFileSync(path.join(repo, 'integration/access-control/owner-verify.mjs'), 'utf8');
  for (const [name, text] of [['village-final.src.js', src], ['village-access-boot.js', boot], ['owner-verify.mjs', verify]]) {
    assert.equal(/[A-Za-z0-9._%+-]+@gmail\.com/.test(text), false, `${name} 에 이메일 원문 없음`);
  }
  assert.equal(/['"]uid_[A-Za-z0-9]{20,}['"]/.test(src), false, '소유자 UID 하드코딩 없음');
});

/* ---------------- 3. @직원명 · 직원 선택 ---------------- */
test('C01 본문의 @직원명이 대상이 된다', () => {
  const single = targetSpecFromText('@꼬미 마감 정리해 줘');
  assert.deepEqual(single.spec, { type: 'staff', ids: ['kkomi'] });
  assert.deepEqual(single.mentions, ['@꼬미']);

  const multi = targetSpecFromText('@꼬미 @포로리 이번 주 원고 정리');
  assert.equal(multi.spec.type, 'staff');
  assert.deepEqual(multi.spec.ids.sort(), ['kkomi', 'porori']);

  assert.deepEqual(parseDirectiveText('@꼬미 @꼬미 중복').mentions, ['@꼬미'], '중복 멘션은 한 번');
});

test('C02 @전체·없는 이름·미연결 직원 구분', () => {
  assert.deepEqual(targetSpecFromText('@전체 공지').spec, { type: 'all' });
  const unknown = targetSpecFromText('@없는사람 안녕');
  assert.equal(unknown.spec, null);
  assert.deepEqual(unknown.blocked, ['@없는사람']);
  const unconnected = targetSpecFromText('@채티 검토해 줘');
  assert.equal(unconnected.spec, null, '실행 채널이 없는 직원은 대상이 아니다');
  assert.deepEqual(unconnected.blocked, ['@채티']);
});

test('C03 직원 선택 버튼 → 입력창 접두사가 같은 대상으로 맞춰진다', () => {
  assert.equal(mentionPrefixFor({ type: 'all' }), MENTION_ALL + ' ');
  assert.equal(mentionPrefixFor({ type: 'staff', ids: ['kkomi'] }), '@꼬미 ');
  assert.equal(mentionPrefixFor({ type: 'staff', ids: ['kkomi', 'porori'] }), '@꼬미 @포로리 ');
  assert.equal(mentionPrefixFor(null), '');
  assert.equal(stripLeadingMentions('@꼬미 @포로리 마감 정리'), '마감 정리');
  assert.equal(mentionOf('kkomi'), '@꼬미');
});

test('C04 입력창 멘션과 버튼 대상이 저장 메시지의 target·mentions 로 같다', async () => {
  /* 버튼 경로 */
  const byButton = await sendWith(fakeWindow(), '@꼬미 마감 정리', room => room.setTarget({ type: 'staff', ids: ['kkomi'] }, 'button'));
  assert.equal(byButton.ok, true);
  assert.equal(byButton.body.target, '@꼬미');
  assert.deepEqual(byButton.body.mentions, ['@꼬미']);

  /* 입력창 경로 — 같은 대상이면 같은 메시지가 된다 */
  const byText = await sendWith(fakeWindow(), '@꼬미 마감 정리', room => room.setTarget(targetSpecFromText('@꼬미 마감 정리').spec, 'text'));
  assert.equal(byText.body.target, byButton.body.target);
  assert.deepEqual(byText.body.mentions, byButton.body.mentions);
  assert.equal(byText.body.text, byButton.body.text, '본문 앞 멘션도 같은 모양으로 다시 붙는다');

  /* 복수 선택 */
  const both = await sendWith(fakeWindow(), '@꼬미 @포로리 정리', room => room.setTarget(targetSpecFromText('@꼬미 @포로리 정리').spec, 'text'));
  assert.deepEqual([...both.body.mentions].sort(), ['@꼬미', '@포로리']);
  assert.ok(String(both.body.text).includes('@꼬미') && String(both.body.text).includes('@포로리'),
    '복수 대상은 mentions + 본문 멘션으로 함께 전달된다(계약 형식)');

  /* @전체 */
  const all = await sendWith(fakeWindow(), '@전체 공지', room => room.setTarget({ type: 'all' }, 'button'));
  assert.ok(all.body.mentions.includes(MENTION_ALL));
  assert.equal(String(all.body.target).includes(MENTION_ALL), true);
});

/* ---------------- 4. 기존 차단은 그대로 ---------------- */
test('D01 비소유자·미로그인은 대표님 이름으로 보내지 못한다', async () => {
  const notOwner = fakeWindow({ ownerAllowed: false });
  const blocked = await sendWith(notOwner, '@꼬미 확인', room => room.setTarget({ type: 'staff', ids: ['kkomi'] }));
  assert.equal(blocked.ok, false);
  assert.equal(notOwner.calls.filter(call => call.method === 'POST').length, 0);

  const signedOut = fakeWindow({ signedIn: false });
  const denied = await sendWith(signedOut, '@꼬미 확인', room => room.setTarget({ type: 'staff', ids: ['kkomi'] }));
  assert.equal(denied.ok, false);
  assert.equal(signedOut.calls.filter(call => call.method === 'POST').length, 0);
});

test('D02 소유자 미확인(규칙 미반영)은 소유자로 승격하지 않는다', () => {
  const principal = readPrincipal({
    VillageAccess: {
      authState: () => ({ signedIn: true, state: 'signed_in', uid: OWNER_UID, account: { emailHashPrefix: 'abcdef12' } }),
      authorize: () => true,
      status: () => ({ owner: { configured: false } })
    }
  });
  assert.equal(principal.ownerMode, 'owner_unconfigured');
  assert.equal(principal.isOwner, false);
  assert.equal(ownerStatusView(principal).canSendAsOwner, false);
});

test('D03 계정을 바꾼 직후 이전 계정의 판정은 쓰지 않는다', () => {
  const access = {
    authState: () => ({ signedIn: true, state: 'signed_in', uid: 'UID_NEW', account: { emailHashPrefix: 'abcdef12' } }),
    authorize: () => true,
    status: () => ({ owner: { configured: false } })
  };
  /* 이전 계정(UID_OLD)의 성공 판정이 남아 있는 상태로 새 계정 세션을 읽는다. */
  const stale = readPrincipal({ VillageAccess: access, PAV_OWNER_VERIFIED: true, PAV_OWNER_VERIFY: { result: 'verified', detail: 'rule_allowed', uid: 'UID_OLD' } });
  assert.equal(stale.ownerMode, 'owner_unconfigured', '다른 계정의 판정으로 소유자가 되지 않는다');
  assert.equal(stale.isOwner, false);

  const same = readPrincipal({ VillageAccess: access, PAV_OWNER_VERIFIED: true, PAV_OWNER_VERIFY: { result: 'verified', detail: 'rule_allowed', uid: 'UID_NEW' } });
  assert.equal(same.ownerMode, 'owner_verified', '같은 계정의 판정은 그대로 쓴다');

  const boot = fs.readFileSync(path.join(repo, 'js/village-access-boot.js'), 'utf8');
  assert.ok(/uid !== ownerVerifyUid\) clearOwnerVerified\(\)/.test(boot), '부트도 계정 변경 순간 판정을 지운다');
});

test('D04 규칙 반영 여부를 공개 자식으로 가른다 — 소유자 아님 vs 미확인', async () => {
  const { probeOwnerVerifyDeployment } = await import('../../integration/access-control/owner-verify.mjs');
  const deployed = await probeOwnerVerifyDeployment({ databaseUrl: 'https://x.firebasedatabase.app', fetchImpl: async () => ({ ok: true, status: 200 }) });
  assert.equal(deployed.state, 'deployed');
  const missing = await probeOwnerVerifyDeployment({ databaseUrl: 'https://x.firebasedatabase.app', fetchImpl: async () => ({ ok: false, status: 401 }) });
  assert.equal(missing.state, 'missing');
  const offline = await probeOwnerVerifyDeployment({ databaseUrl: 'https://x.firebasedatabase.app', fetchImpl: async () => { throw new Error('offline'); } });
  assert.equal(offline.state, 'unknown');

  const access = {
    authState: () => ({ signedIn: true, state: 'signed_in', uid: 'UID_OTHER', account: { emailHashPrefix: 'abcdef12' } }),
    authorize: () => true,
    status: () => ({ owner: { configured: false } })
  };
  const deniedVerdict = { result: 'not_owner', detail: 'denied', uid: 'UID_OTHER' };
  const knownRules = readPrincipal({ VillageAccess: access, PAV_OWNER_RULES_DEPLOYED: true, PAV_OWNER_VERIFIED: false, PAV_OWNER_VERIFY: deniedVerdict });
  assert.equal(knownRules.ownerMode, 'not_owner', '규칙이 반영됐고 서버가 거부했으면 소유자 아님');
  assert.equal(ownerStatusView(knownRules).label, '소유자 아님(읽기 전용)');
  assert.equal(ownerStatusView(knownRules).canSendAsOwner, false);

  const unknownRules = readPrincipal({ VillageAccess: access, PAV_OWNER_RULES_DEPLOYED: false, PAV_OWNER_VERIFIED: false, PAV_OWNER_VERIFY: deniedVerdict });
  assert.equal(unknownRules.ownerMode, 'owner_unconfigured', '규칙 미반영이면 401 을 소유자 아님으로 단정하지 않는다');
  assert.equal(ownerStatusView(unknownRules).label, '미확인');
});

/* ---------------- 5. 번들 ---------------- */
test('E01 다시 구운 번들에 계정 기능·상태 문구가 들어 있다', () => {
  const bundle = fs.readFileSync(path.join(repo, 'js/village-final.js'), 'utf8');
  /* esbuild 는 한글을 \uXXXX 로 적습니다 — 같은 규칙으로 바꿔서 찾습니다. */
  const escaped = value => [...value].map(char => (char.charCodeAt(0) > 127
    ? '\\u' + char.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')
    : char)).join('');
  for (const marker of ['data-vd-switch', 'data-vd-signout', 'data-vd-reverify', 'account-email', 'pav:owner-checked']) {
    assert.ok(bundle.includes(marker), `번들에 ${marker} 포함`);
  }
  for (const label of ['소유자 인증됨', '소유자 아님(읽기 전용)', '계정 전환', '로그아웃']) {
    assert.ok(bundle.includes(escaped(label)), `번들에 '${label}' 문구 포함`);
  }
  const srcStamp = fs.statSync(path.join(repo, 'js/village-final.src.js')).mtimeMs;
  const bundleStamp = fs.statSync(path.join(repo, 'js/village-final.js')).mtimeMs;
  assert.ok(bundleStamp + 1000 >= srcStamp, 'esbuild 로 js/village-final.js 를 다시 만드세요');
});

/* ---------------- helpers ---------------- */
function fakeWindow({ signedIn = true, ownerAllowed = true, ownerConfigured = true } = {}) {
  const calls = [];
  const store = new Map();
  const win = {
    localStorage: {
      getItem: key => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => { store.set(key, String(value)); }
    },
    firebase: {
      apps: [{}],
      auth: () => ({ currentUser: { getIdToken: async () => 'test-token', email: 'session.only@example.com' } }),
      database: () => ({ ref: () => ({ orderByChild: () => ({ limitToLast: () => ({ on() {}, off() {} }) }) }) })
    },
    VillageAccess: {
      authState: () => (signedIn
        ? { state: 'signed_in', signedIn: true, uid: OWNER_UID, account: { emailHashPrefix: '04e7e8131c42126215258331e1b50860' } }
        : { state: 'signed_out', signedIn: false, uid: null, account: null }),
      authorize: () => signedIn && ownerAllowed,
      status: () => ({ owner: { configured: ownerConfigured } }),
      canAccess: () => ({ allowed: ownerAllowed })
    },
    fetch: async (url, options = {}) => {
      const method = options.method || 'GET';
      calls.push({ url, method, body: options.body ? JSON.parse(options.body) : null });
      if (method === 'GET') return { ok: true, json: async () => ({}) };
      return { ok: true, json: async () => ({ name: 'push-key' }) };
    },
    setInterval: () => 0,
    clearInterval: () => {},
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }
  };
  return { win, calls };
}

function fakeDoc() {
  return { visibilityState: 'visible', dispatchEvent: () => {}, addEventListener: () => {} };
}

async function sendWith({ win, calls }, text, prepare) {
  const room = createRealtimeDirectiveRoom({ win, doc: fakeDoc(), clock });
  if (typeof prepare === 'function') prepare(room);
  const out = await room.send(text);
  const posts = calls.filter(call => call.method === 'POST');
  return { ...out, body: posts.length ? posts[posts.length - 1].body : null };
}

for (const [name, fn] of queued) {
  await fn();
  count += 1;
  console.log(`ok ${String(count).padStart(2, '0')} ${name}`);
}
console.log(`\nCHAT-ACCOUNT-SWITCH: ALL ${count} TESTS PASSED`);
