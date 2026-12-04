/**
 * 개인 커스텀 NPC — 순수 로직 단위 테스트
 *
 *  · 파일 검증·이름 정리·배율·저장 규칙·산책 상태기계·화면 좌표 판별을 Node 에서 실행한다.
 *  · 공개 저장소에 특정 캐릭터 에셋·이름이 들어가지 않는지(코드 수준)도 함께 고정한다.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  NPC_ACTIONS,
  NPC_LIMITS,
  NPC_MODES,
  clampScale,
  createFixedNpc,
  createNpcRepository,
  createWalker,
  detectAssetKind,
  escapeHtml,
  formatBytes,
  modeLabel,
  normalizeMode,
  normalizeNpcRecord,
  npcBubbleText,
  npcListHtml,
  pickNearestNpc,
  sanitizeName,
  scaleLabel,
  validateAssetFile
} from '../../modules/custom-npc/custom-npc-core.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

function fakeFile(name, type, size) {
  return { name, type, size };
}

function memoryAdapter(seed = []) {
  const rows = new Map(seed.map(row => [row.id, row]));
  return {
    rows,
    list: async () => [...rows.values()].map(row => ({ ...row })),
    get: async id => (rows.has(id) ? { ...rows.get(id) } : undefined),
    put: async record => { rows.set(record.id, { ...record }); return record.id; },
    remove: async id => { rows.delete(id); return true; }
  };
}

function blob(size = 10) {
  return { size, type: 'image/png', name: 'dummy.png' };
}

/* ============================================================
   1. 파일 검증
   ============================================================ */
{
  assert.equal(detectAssetKind(fakeFile('a.png', 'image/png', 10)), 'image');
  assert.equal(detectAssetKind(fakeFile('a.WEBP', 'image/webp', 10)), 'image');
  assert.equal(detectAssetKind(fakeFile('a.jpg', 'image/jpeg', 10)), 'image');
  assert.equal(detectAssetKind(fakeFile('a.jpeg', '', 10)), 'image');
  assert.equal(detectAssetKind(fakeFile('model.glb', '', 10)), 'glb');
  assert.equal(detectAssetKind(fakeFile('model.glb', 'model/gltf-binary', 10)), 'glb');
  assert.equal(detectAssetKind(fakeFile('a.gif', 'image/gif', 10)), null);
  assert.equal(detectAssetKind(fakeFile('a.html', 'text/html', 10)), null);
  assert.equal(detectAssetKind(null), null);

  assert.equal(validateAssetFile(fakeFile('a.png', 'image/png', 10)).ok, true);
  assert.equal(validateAssetFile(fakeFile('model.glb', 'model/gltf-binary', 10)).kind, 'glb');
  assert.equal(validateAssetFile(fakeFile('a.gif', 'image/gif', 10)).reason, 'unsupported');
  assert.equal(validateAssetFile(fakeFile('a.png', 'image/png', 0)).reason, 'empty');
  assert.equal(validateAssetFile(fakeFile('a.png', 'image/png', NPC_LIMITS.imageBytes + 1)).reason, 'too_large');
  assert.equal(validateAssetFile(fakeFile('a.glb', 'model/gltf-binary', NPC_LIMITS.glbBytes + 1)).reason, 'too_large');
  assert.match(validateAssetFile(fakeFile('a.png', 'image/png', NPC_LIMITS.imageBytes + 1)).message, /4MB/);
}

/* ============================================================
   2. 이름 · 배율 · 이동 여부
   ============================================================ */
{
  assert.equal(sanitizeName('  마을   친구  '), '마을 친구');
  assert.equal(sanitizeName('a\u0000b'), 'ab');
  assert.equal(sanitizeName(''), '');
  assert.equal(Array.from(sanitizeName('가'.repeat(40))).length, NPC_LIMITS.nameMaxLength);

  assert.equal(clampScale(1), 1);
  assert.equal(clampScale(0.1), NPC_LIMITS.scaleMin);
  assert.equal(clampScale(9), NPC_LIMITS.scaleMax);
  assert.equal(clampScale('1.234'), 1.23);
  assert.equal(clampScale('nope'), 1);

  assert.equal(normalizeMode('fixed'), NPC_MODES.FIXED);
  assert.equal(normalizeMode('walk'), NPC_MODES.WALK);
  assert.equal(normalizeMode('기타'), NPC_MODES.WALK);

  const record = normalizeNpcRecord({ name: '', scale: 99, mode: 'x', assetType: 'image', fileBytes: 123 }, { now: 1000 });
  assert.equal(record.name, '커스텀 NPC');
  assert.equal(record.scale, NPC_LIMITS.scaleMax);
  assert.equal(record.mode, NPC_MODES.WALK);
  assert.equal(record.createdAt, 1000);
  assert.equal(record.updatedAt, 1000);

  assert.equal(modeLabel('fixed'), '고정');
  assert.equal(modeLabel('walk'), '산책');
  assert.equal(scaleLabel(1.25), '125%');
  assert.equal(formatBytes(900), '900B');
  assert.equal(formatBytes(2048), '2KB');
  assert.equal(formatBytes(3 * 1024 * 1024), '3.0MB');
}

/* ============================================================
   3. 저장소 — 저장·목록·수정·삭제·개수 제한
   ============================================================ */
{
  const adapter = memoryAdapter();
  let clock = 5000;
  const repo = createNpcRepository(adapter, { now: () => clock++, random: () => 0.5, maxCount: 2 });

  const first = await repo.save({ name: '첫째', scale: 1, mode: 'walk', assetType: 'image', blob: blob(), fileName: 'a.png', fileBytes: 10 });
  assert.match(first.id, /^cnpc_/);
  assert.equal(first.name, '첫째');

  clock = 6000;
  const second = await repo.save({ name: '둘째', scale: 1.4, mode: 'fixed', assetType: 'glb', blob: blob(20), fileName: 'b.glb', fileBytes: 20 });
  assert.equal((await repo.list()).length, 2);
  assert.equal((await repo.list())[1].name, '둘째');

  /* 수정 — id·createdAt 유지, updatedAt 갱신 */
  const updated = await repo.save({ id: first.id, name: '첫째(수정)', scale: 2, mode: 'fixed', blob: blob(), assetType: 'image', createdAt: 99999 });
  assert.equal(updated.id, first.id);
  assert.equal(updated.createdAt, first.createdAt);
  assert.equal(updated.name, '첫째(수정)');
  assert.equal(updated.scale, 2);

  /* 개수 제한 */
  let limitError = null;
  try {
    await repo.save({ name: '셋째', assetType: 'image', blob: blob() });
  } catch (error) { limitError = error; }
  assert.equal(limitError && limitError.code, 'NPC_LIMIT');

  /* 자산 없는 저장 거부 */
  let assetError = null;
  try {
    await repo.save({ id: second.id, name: '자산없음', assetType: 'image' });
  } catch (error) { assetError = error; }
  assert.equal(assetError && assetError.code, 'NPC_ASSET_REQUIRED');

  await repo.remove(second.id);
  assert.equal((await repo.list()).length, 1);
  assert.equal((await repo.list())[0].id, first.id);
}

/* ============================================================
   4. 산책 상태기계 — 걷기 → 멈춤/휴식 → 다시 걷기
   ============================================================ */
{
  let seed = 1;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const spots = [{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 0, z: 5 }, { x: -4, z: 3 }];
  const restSpots = [{ x: 2, z: 2 }];
  const route = (from, to) => {
    const steps = [];
    const n = 8;
    for (let i = 1; i <= n; i++) steps.push({ x: from.x + ((to.x - from.x) * i) / n, z: from.z + ((to.z - from.z) * i) / n });
    return steps;
  };
  const walker = createWalker({ start: { x: 0, z: 0 }, spots, restSpots, route, random, speed: 1 });
  const phases = new Set();
  const actions = new Set();
  let travelled = 0;
  let prev = { x: 0, z: 0 };
  for (let i = 0; i < 4000; i++) {
    const next = walker.step(0.05);
    phases.add(next.phase);
    actions.add(next.action);
    travelled += Math.hypot(next.x - prev.x, next.z - prev.z);
    prev = next;
    /* 어느 순간에도 좌표가 유한하고 지도 밖으로 나가지 않는다 */
    assert.ok(Number.isFinite(next.x) && Number.isFinite(next.z));
    assert.ok(Math.abs(next.x) <= 12 && Math.abs(next.z) <= 12);
  }
  assert.deepEqual([...phases].sort(), ['pause', 'rest', 'walk']);
  for (const action of actions) assert.ok(Object.values(NPC_ACTIONS).includes(action));
  assert.ok(travelled > 20, '충분히 걸어야 한다');
}

/* ============================================================
   5. 다른 캐릭터 회피 — 같은 자리를 통과하지 않는다
   ============================================================ */
{
  const spots = [{ x: 6, z: 0 }];
  const route = (from, to) => {
    const out = [];
    for (let i = 1; i <= 24; i++) out.push({ x: from.x + ((to.x - from.x) * i) / 24, z: from.z + ((to.z - from.z) * i) / 24 });
    return out;
  };
  const blocker = { id: 'blocker', x: 3, z: 0 };
  const walker = createWalker({
    id: 'walker',
    start: { x: 0, z: 0 },
    spots,
    route,
    random: () => 0.9,
    speed: 1,
    others: () => [blocker]
  });
  let closest = Infinity;
  for (let i = 0; i < 600; i++) {
    const next = walker.step(0.05);
    closest = Math.min(closest, Math.hypot(next.x - blocker.x, next.z - blocker.z));
  }
  assert.ok(closest >= NPC_LIMITS.minSeparation * 0.5 - 1e-6, `가까워도 ${closest} 이상 떨어져야 한다`);
}

/* ============================================================
   5-1. 건물 발자국 회피 — 발자국 안으로 들어가지 않는다
   ============================================================ */
{
  const spots = [{ x: 8, z: 0 }];
  const route = (from, to) => {
    const out = [];
    for (let i = 1; i <= 32; i++) out.push({ x: from.x + ((to.x - from.x) * i) / 32, z: from.z + ((to.z - from.z) * i) / 32 });
    return out;
  };
  const walker = createWalker({
    start: { x: 0, z: 0 },
    spots,
    route,
    random: () => 0.9,
    speed: 1,
    /* x 3~5, z -1~1 이 건물 발자국이라고 가정 */
    blocked: (x, z) => x > 3 && x < 5 && Math.abs(z) < 1
  });
  let deepest = 0;
  for (let i = 0; i < 800; i++) {
    const next = walker.step(0.05);
    if (next.x > 3 && next.x < 5 && Math.abs(next.z) < 1) deepest = Math.max(deepest, next.x);
  }
  assert.equal(deepest, 0, '건물 발자국 안으로 들어가면 안 된다');
}

/* ============================================================
   6. 고정 NPC — 자리를 뜨지 않는다
   ============================================================ */
{
  const fixed = createFixedNpc({ spot: { x: 3, z: 4 }, random: () => 0.2 });
  const actions = new Set();
  for (let i = 0; i < 600; i++) {
    const next = fixed.step(0.1);
    assert.equal(next.x, 3);
    assert.equal(next.z, 4);
    assert.equal(next.moving, false);
    actions.add(next.action);
  }
  assert.ok(actions.size >= 2);
  assert.ok([...actions].every(action => [NPC_ACTIONS.IDLE, NPC_ACTIONS.LOOK].includes(action)));
}

/* ============================================================
   7. 화면 좌표 판별 · 표시 문자열
   ============================================================ */
{
  const candidates = [
    { id: 'far', x: 100, y: 100, onScreen: true, dist: 30 },
    { id: 'near', x: 108, y: 104, onScreen: true, dist: 12 },
    { id: 'off', x: 300, y: 300, onScreen: false, dist: 5 }
  ];
  assert.equal(pickNearestNpc(candidates, 105, 102, 22), 'near');
  assert.equal(pickNearestNpc(candidates, 400, 400, 22), null);
  assert.equal(pickNearestNpc([], 0, 0), null);
  /* 같은 거리면 카메라에 가까운 쪽 */
  assert.equal(pickNearestNpc([{ id: 'a', x: 10, y: 10, onScreen: true, dist: 20 }, { id: 'b', x: 10, y: 10, onScreen: true, dist: 8 }], 10, 10, 22), 'b');

  const bubble = npcBubbleText({ name: '  마을 친구 ' }, NPC_ACTIONS.WALK);
  assert.deepEqual(bubble, { title: '마을 친구', action: '산책 중' });
  assert.equal(npcBubbleText(null, '').title, '커스텀 NPC');

  assert.equal(escapeHtml('<b>"x"&\'y\'</b>'), '&lt;b&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/b&gt;');
  const html = npcListHtml([{ id: 'cnpc_1', name: '<script>alert(1)</script>', mode: 'walk', scale: 1, fileBytes: 2048 }], { confirmId: 'cnpc_1' });
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('정말 삭제'));
  assert.ok(html.includes('data-cnpc-edit="cnpc_1"'));
}

/* ============================================================
   8. 공개 저장소 위생 — 특정 캐릭터 이름·에셋이 없다
   ============================================================ */
{
  const files = [
    'modules/custom-npc/custom-npc-core.mjs',
    'modules/custom-npc/custom-npc.mjs',
    'modules/custom-npc/custom-npc.css'
  ];
  const banned = [
    /my\s*melody/i, /마이멜로디/, /pikachu/i, /피카츄/, /diglett/i, /디그다/, /koffing/i, /또가스/, /pok[eé]mon/i, /포켓몬/i
  ];
  for (const file of files) {
    const text = fs.readFileSync(path.join(here, '../../', file), 'utf8');
    for (const rule of banned) assert.ok(!rule.test(text), `${file} 에 금지된 캐릭터 이름이 있습니다: ${rule}`);
    /* 네트워크·Firebase·AI 호출 없음(주석의 설명 문구는 허용, 실제 연결 코드만 금지) */
    assert.ok(!/firebaseio|firebase-app|firebase\/app|FIREBASE_WEB_CONFIG|databaseURL/i.test(text), `${file} 은 Firebase 를 쓰지 않는다`);
    assert.ok(!/\bfetch\s*\(/.test(text), `${file} 은 fetch 를 쓰지 않는다`);
    assert.ok(!/XMLHttpRequest/.test(text), `${file} 은 XHR 을 쓰지 않는다`);
    assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(text), `${file} 에 외부 URL 이 없다`);
  }
}
