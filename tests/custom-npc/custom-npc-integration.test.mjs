/**
 * 개인 커스텀 NPC — 화면 통합(정적) 테스트
 *
 *  · 마을 화면(village.html · village-s0.html)이 모듈을 실제로 부르는지,
 *    클릭·프레임·설정 드로어 훅이 기존 직원/건물 처리보다 먼저/뒤에 올바로 붙었는지 확인한다.
 *  · 공개 저장소에 특정 캐릭터 에셋·이름이 들어가지 않았는지, 네트워크·Firebase·AI 호출이 없는지 고정한다.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const village = read('village.html');
const s0 = read('village-s0.html');

/* ============================================================
   1. 원본과 공식 페이지가 같다 (승격 시 그대로 복사)
   ============================================================ */
assert.equal(village, s0, 'village.html 과 village-s0.html 은 같아야 한다');

/* ============================================================
   2. 모듈 부트 · 훅
   ============================================================ */
assert.match(village, /import\('\.\/modules\/custom-npc\/custom-npc\.mjs\?v=[^']+'\)/);
assert.match(village, /mod\.bootCustomNpc\(\)/);
assert.match(village, /window\.PAV_CUSTOM_NPC_HOST = \{/);
for (const key of ['scene:', 'camera,', 'groundY:', 'terrainHeight:', 'walkSpots:', 'restSpots:', 'startSpot:', 'walkRoute:', 'viewportRect:', 'blocked:', 'actors:']) {
  assert.ok(village.includes(key), `host 훅에 ${key} 가 있어야 한다`);
}
/* 훅은 길 그래프·지형만 넘긴다 — 업무/채팅 데이터를 넘기지 않는다 */
const hostBlock = village.slice(village.indexOf('window.PAV_CUSTOM_NPC_HOST = {'));
const hostSlice = hostBlock.slice(0, hostBlock.indexOf('};'));
assert.ok(!/messages|officeData|learningHub|auth|token/i.test(hostSlice), 'host 훅에 업무·채팅 데이터가 없어야 한다');

/* ============================================================
   3. 클릭 · 프레임 · 설정 드로어 배선
   ============================================================ */
const pickIndex = village.indexOf('window.PAV_CUSTOM_NPC.pick');
const staffIndex = village.indexOf('const staffId = actorAtPointer(e, rect);');
assert.ok(pickIndex > 0 && staffIndex > pickIndex, '커스텀 NPC 판별이 직원 판별보다 먼저 와야 한다');

assert.match(village, /window\.PAV_CUSTOM_NPC\.tick\(dt, now\)/);
const tickHook = village.indexOf('window.PAV_CUSTOM_NPC.tick(dt, now)');
const actorTick = village.indexOf('actorTickActors(dt, now);');
const render = village.indexOf('renderer.render(scene, camera);', tickHook);
assert.ok(tickHook > actorTick && tickHook < render, '커스텀 NPC tick 은 직원 tick 뒤·렌더 앞에 있어야 한다');

assert.match(village, /new CustomEvent\('pav:settings-open', \{ detail: \{ kind, body: el\('drBody'\) \} \}\)/);

/* ============================================================
   4. 모듈 파일 — 저장소·씬 분리, 네트워크 없음
   ============================================================ */
const core = read('modules/custom-npc/custom-npc-core.mjs');
const binding = read('modules/custom-npc/custom-npc.mjs');
const css = read('modules/custom-npc/custom-npc.css');

assert.match(core, /NPC_DB_NAME = 'pickle-village-custom-npc'/);
assert.match(core, /createNpcRepository/);
assert.match(binding, /indexedDB/);
assert.match(binding, /createWalker/);
assert.match(binding, /pickNearestNpc/);
assert.match(binding, /pav:settings-open/);
assert.match(css, /\.cnpc \{/);
assert.match(css, /\.cnpc-bubble \{/);

const all = [core, binding, css].join('\n');
for (const rule of [/my\s*melody/i, /마이멜로디/, /pikachu/i, /피카츄/, /diglett/i, /디그다/, /koffing/i, /또가스/, /pok[eé]mon/i, /포켓몬/i]) {
  assert.ok(!rule.test(all), `특정 캐릭터 이름이 코드에 없어야 한다: ${rule}`);
}
for (const [name, text] of [['core', core], ['binding', binding]]) {
  assert.ok(!/\bfetch\s*\(/.test(text), `${name} 은 fetch 를 쓰지 않는다`);
  assert.ok(!/XMLHttpRequest/.test(text), `${name} 은 XHR 을 쓰지 않는다`);
  assert.ok(!/firebaseio|firebase-app|databaseURL/i.test(text), `${name} 은 Firebase 에 붙지 않는다`);
  assert.ok(!/openai|anthropic|gemini|api\./i.test(text), `${name} 은 AI·외부 API 를 부르지 않는다`);
  assert.ok(!/GLTFLoader/.test(text) || name === 'binding', 'GLB 로더 코드는 배선 모듈에만 있다');
}
assert.ok(!/^import .*GLTFLoader/m.test(binding), 'GLB 로더는 정적 import 하지 않는다(등록할 때만)');
assert.match(binding, /await import\('three\/addons\/loaders\/GLTFLoader\.js'\)/);

/* ============================================================
   5. 커밋 산출물 — 모듈 폴더에는 코드·스타일만 (캐릭터 에셋 금지)
   ============================================================ */
const files = fs.readdirSync(path.join(root, 'modules/custom-npc')).sort();
assert.deepEqual(files, ['custom-npc-core.mjs', 'custom-npc.css', 'custom-npc.mjs']);
for (const file of files) {
  assert.ok(/\.(mjs|css)$/.test(file), `${file} 은 코드 또는 스타일이어야 한다`);
}
