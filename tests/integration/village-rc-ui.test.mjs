/**
 * FINAL-G03-RC | [RC 실사용 개선 요청] 3건 회귀 검사 (2026-12-02)
 *
 * 화면 없이 확인할 수 있는 것만 봅니다.
 *  1. 실시간 지시창 — 과거→최신 정렬, 바닥 판정, '새 메시지' 알림, 입력창 하단 고정
 *  2. 좌측 마을 탐색 패널 — 목록/미니맵 한 스크롤, 목록 높이 우선, PC(1920)·모바일(390) 대응
 *  3. 로그인 상태 안내 — 정상 로그인(허용 계정)에서 '소유자 계정 확인 전' 문구가 남지 않음
 *     (인증·권한 검증 자체는 완화하지 않음)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { isNearBottom, readPrincipal, createRealtimeDirectiveRoom } from '../../js/village-final.src.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const read = relative => fs.readFileSync(path.join(repo, relative), 'utf8');
const html = read('village-s0.html');
const src = read('js/village-final.src.js');
const css = read('js/village-final.css');
const bundle = read('js/village-final.js');

let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log('ok ' + String(n).padStart(2, '0') + ' ' + name); };
const asyncTest = async (name, fn) => { await fn(); n += 1; console.log('ok ' + String(n).padStart(2, '0') + ' ' + name); };

/* ---------------- 1. 스크롤 판정 ---------------- */
test('바닥 판정 — 정확히 바닥', () => {
  assert.equal(isNearBottom({ scrollTop: 600, clientHeight: 400, scrollHeight: 1000 }), true);
});
test('바닥 판정 — 48px 안쪽은 바닥으로 본다', () => {
  assert.equal(isNearBottom({ scrollTop: 560, clientHeight: 400, scrollHeight: 1000 }), true);
  assert.equal(isNearBottom({ scrollTop: 500, clientHeight: 400, scrollHeight: 1000 }), false);
});
test('바닥 판정 — 과거 대화를 읽는 중이면 false', () => {
  assert.equal(isNearBottom({ scrollTop: 0, clientHeight: 400, scrollHeight: 2000 }), false);
});
test('바닥 판정 — 내용이 화면보다 짧으면 항상 true', () => {
  assert.equal(isNearBottom({ scrollTop: 0, clientHeight: 400, scrollHeight: 120 }), true);
  assert.equal(isNearBottom({}), true);
});

/* ---------------- 2. 지시창 — 정렬·알림·입력창 ---------------- */
test('메시지는 과거→최신 순으로 그린다', () => {
  assert.ok(/\.sort\(\(a, b\) => \(Number\(a\.createdAt\) \|\| 0\) - \(Number\(b\.createdAt\) \|\| 0\)\)/.test(src));
  assert.ok(src.includes('items.map(messageHtml).join(\'\')'));
});
test("'새 메시지' 알림 배지와 클릭 이동이 있다", () => {
  assert.ok(src.includes('data-vd="newmsg"'));
  assert.ok(src.includes('data-vd="newcount"'));
  assert.ok(src.includes("event.target.closest('[data-vd=\"newmsg\"]')"));
  assert.ok(src.includes('scrollLatest('));
  assert.ok(css.includes('.vd-newmsg'));
  assert.ok(css.includes('.vd-log-wrap{position:relative'));
  assert.ok(bundle.includes('vd-newmsg'));
});
test('바닥을 보고 있으면 새 메시지를 따라 내려간다', () => {
  assert.ok(src.includes('if (firstPaint || atBottom)'));
  assert.ok(src.includes("scrollLatest(firstPaint ? 'auto' : 'smooth')"));
});
test('패널을 열거나 탭을 열면 최신 대화부터 보인다', () => {
  assert.ok(src.includes("doc.addEventListener('pav:staff-board'"));
  assert.ok(/if \(chat\) \{[\s\S]{0,220}scrollLatest\('auto'\);/.test(src));
});
test('스크롤을 내리면 알림을 지운다', () => {
  assert.ok(src.includes("log.addEventListener('scroll'"));
  assert.ok(src.includes('clearNewBadge()'));
});
test('보낸 뒤에도 최신으로 이동한다', () => {
  assert.ok(/render\(\);\s*scrollLatest\('smooth'\);\s*clearNewBadge\(\);/.test(src));
});
test('업무지시 입력창은 하단 고정', () => {
  assert.ok(css.includes('.vd-compose{display:flex;gap:5px;flex:none;align-items:flex-end;position:sticky;bottom:0'));
  assert.ok(html.indexOf('<textarea data-vd="input"') === -1); // 입력창은 번들(src)이 만든다
  assert.ok(/<\/div>\s*<p class="vd-note"/.test(src)); // compose 다음에 안내문 — compose 가 마지막 컨트롤
});

/* ---------------- 3. 좌측 패널 ---------------- */
test('목록과 미니맵이 한 스크롤 영역에 있다', () => {
  assert.ok(/<div class="p-scroll" id="panelScroll">[\s\S]{0,600}<div class="zones" id="zoneList"><\/div>[\s\S]{0,600}<div class="minimap" id="minimap"><\/div>/.test(html));
});
test('패널 전체가 세로 스크롤된다', () => {
  assert.ok(/\.p-scroll\{[^}]*overflow-y:auto/.test(css === '' ? '' : html));
  assert.ok(/\.zones\{flex:none;overflow:visible/.test(html));
});
test('목록 높이를 먼저 준다 — 과도한 여백 축소', () => {
  assert.ok(/\.brow\{[^}]*padding:4px 7px/.test(html));
  assert.ok(/\.zone-head\{[^}]*padding:6px 8px 3px/.test(html));
  assert.ok(/\.brow \.sw\{width:18px;height:18px/.test(html));
});
test('미니맵은 줄이고 화면 높이에 반응한다', () => {
  assert.ok(/\.minimap\{display:block;width:min\(100%,206px\)/.test(html));
  assert.ok(html.includes('@media (max-height:820px)'));
  assert.ok(html.includes('@media (max-height:700px)'));
  assert.ok(/\.minimap\{width:min\(100%,212px\)/.test(html)); // 모바일 390 — P08-b 후속: 목록에 12px 더 주고 명칭은 3.3px로 판독 유지(뭉치 b9187d9)
});
test('기존 캐릭터 클릭·건물 이동 배선은 그대로', () => {
  assert.ok(/row\.addEventListener\('click', \(\) => selectBuilding\(row\.dataset\.b, \{ fly: true[^)]*\)\)/.test(html));
  assert.ok(html.includes("svg.querySelectorAll('.mm-b').forEach(r => {"));
  assert.ok(html.includes("el('minimap').appendChild(svg)"));
  assert.ok(html.includes("CustomEvent('pav:building-select'"));
});

/* ---------------- 4. 로그인 안내 문구 ---------------- */
test("'소유자 계정 확인 전' 문구는 화면에서 사라졌다", () => {
  assert.equal(src.includes('소유자 계정 확인 전'), false);
  assert.equal(html.includes('소유자 계정 확인 전'), false);
  assert.equal(bundle.includes('소유자 계정 확인 전'), false);
});
test('정상 로그인 표시는 유지된다', () => {
  assert.ok(src.includes('실시간 업무 지시 · 대표님(로그인 계정)으로 전송'));
  assert.equal(src.includes('allowlist_fallback'), false);
  assert.ok(src.includes("owner_unconfigured"));
  /* 2026-12-04 설정 패널 — 이메일·소유자 인증·로그아웃·계정 전환. 계정 확인 표시는 유지된다. */
  assert.ok(src.includes('data-vd="account-email"'), '로그인 계정(이메일) 표시');
  assert.ok(src.includes('허용 계정</span>'), '허용 계정 확인 표시');
});
test('권한 검증은 완화하지 않는다 — 소유자 아님·미로그인은 그대로 막는다', () => {
  assert.ok(src.includes("snap.principal.ownerMode !== 'owner_verified'"));
  assert.ok(src.includes('send.disabled = snap.sending || snap.blocked || !snap.principal.authenticated'));
  assert.ok(src.includes('access.authorize'));
  const allowed = readPrincipal({ VillageAccess: { authState: () => ({ signedIn: true, state: 'signed_in', uid: 'SYNTH', account: null }), authorize: () => false, status: () => ({ owner: { configured: false } }) } });
  assert.equal(allowed.authenticated, false);
  assert.equal(allowed.ownerMode, 'unauthenticated');
});
test('소유자 미설정이어도 발신자는 세션으로만 정해지고 소유자로 승격되지 않는다', () => {
  const principal = readPrincipal({
    VillageAccess: {
      authState: () => ({ signedIn: true, state: 'signed_in', uid: 'SYNTH-UID', account: { emailHashPrefix: 'abcdef12' } }),
      authorize: () => true,
      status: () => ({ owner: { configured: false } })
    }
  });
  assert.equal(principal.authenticated, true);
  assert.equal(principal.isOwner, false);
  assert.equal(principal.ownerMode, 'owner_unconfigured');
  assert.equal(principal.uid, 'SYNTH-UID');
});

/* ---------------- 5. 방 — 최신 정렬·전송 ---------------- */
await asyncTest('방 스냅샷은 과거→최신이다', async () => {
  const messages = {
    b: { sender: '포로리', senderId: 'porori', text: '둘째', createdAt: 2000, status: 'answered', target: { kind: 'all' }, mentions: ['@전체'] },
    a: { sender: '대표님', senderId: 'boss', text: '첫째', createdAt: 1000, status: 'pending', target: { kind: 'all' }, mentions: ['@전체'] }
  };
  const win = {
    fetch: async () => ({ ok: true, status: 200, json: async () => messages }),
    firebase: { auth: () => ({ currentUser: { getIdToken: async () => 'SYNTH-TOKEN' } }) },
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    CustomEvent: function () {},
    localStorage: null
  };
  const doc = { dispatchEvent: () => {}, addEventListener: () => {}, visibilityState: 'visible' };
  const room = createRealtimeDirectiveRoom({ win, doc, clock: () => 3000 });
  await room.refresh();
  assert.deepEqual(room.snapshot().messages.map(message => message.text), ['첫째', '둘째']);
  room.stop();
});

console.log(`\nVILLAGE-RC-UI: ALL ${n} TESTS PASSED`);
