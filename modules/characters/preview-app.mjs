/**
 * Pickle AI Village — 캐릭터 미리보기 앱
 * VILLAGE-CHARACTER-DESIGN | v1.0.0
 *
 * 이 페이지는 마을(village.html)과 완전히 독립된 검토용 화면이다.
 * - 라인업: 6종을 한 줄로 세워 실루엣 차이를 바로 비교
 * - 개별: 360° 회전 + 의상 4종 · 표정 5종 · 동작 11종 · 소품 전환
 * - 의상 비교: 한 캐릭터를 4벌로 나란히
 *
 * URL 파라미터(스크린샷·공유용): view, id, outfit, expr, anim, prop, chrome, shot, rot
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CHARACTERS, OUTFITS, EXPRESSIONS, ANIMATIONS, byId } from './character-defs.mjs';
import { BEHAVIOR_MAP, OFFICE_STATUS, STATUS_LABEL_KO, MOVEMENT_RULES, COMMON_SEATS, resolveVisual, seatFor } from './behavior-map.mjs';
import { createCharacter } from './character-builder.mjs';
import { CharacterAnimator } from './character-animator.mjs';

const params = new URLSearchParams(location.search);
const P = {
  view: params.get('view') ?? 'lineup',
  id: params.get('id') ?? 'gomdeng',
  outfit: params.get('outfit') ?? 'office',
  expr: params.get('expr') ?? 'default',
  anim: params.get('anim') ?? 'idle',
  prop: params.get('prop') ?? 'sig',
  chrome: params.get('chrome') !== '0',
  shot: params.get('shot') === '1',
  rot: Number(params.get('rot') ?? 0)
};

window.__err = [];
window.addEventListener('error', (e) => window.__err.push(String(e.message || e.error)));
window.addEventListener('unhandledrejection', (e) => window.__err.push('promise: ' + String(e.reason)));

/* ------------------------------------------------------------
   캔버스 · 렌더러
   ------------------------------------------------------------ */
const canvas = document.getElementById('stage-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
camera.position.set(0, 1.15, 6.4);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = !P.shot;
controls.dampingFactor = 0.08;
controls.rotateSpeed = 0.7;
controls.minDistance = 1.4;
controls.maxDistance = 12;
controls.maxPolarAngle = Math.PI * 0.52;
controls.target.set(0, 0.85, 0);

/* ------------------------------------------------------------
   조명 — 부드러운 하이라이트 + 따뜻한 반사광
   ------------------------------------------------------------ */
scene.add(new THREE.HemisphereLight(0xFFF7E9, 0xA9BC9C, 0.85));

const key = new THREE.DirectionalLight(0xFFF2DC, 2.35);
key.position.set(3.4, 5.2, 4.6);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.camera.near = 1;
key.shadow.camera.far = 18;
key.shadow.camera.left = -6;
key.shadow.camera.right = 6;
key.shadow.camera.top = 5;
key.shadow.camera.bottom = -3;
key.shadow.bias = -0.0012;
key.shadow.radius = 3;
key.shadow.blurSamples = 12;
scene.add(key);

const fill = new THREE.DirectionalLight(0xDCE8FF, 0.55);
fill.position.set(-4.5, 2.6, 3.2);
scene.add(fill);

const rim = new THREE.DirectionalLight(0xFFE6C4, 1.1);
rim.position.set(-1.5, 3.4, -5.2);
scene.add(rim);

/* ------------------------------------------------------------
   스테이지(바닥 · 받침대)
   ------------------------------------------------------------ */
const stage = new THREE.Group();
scene.add(stage);

const floorMat = new THREE.MeshStandardMaterial({ color: 0xE7EEDF, roughness: 1, metalness: 0 });
const floor = new THREE.Mesh(new THREE.CircleGeometry(14, 64), floorMat);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
stage.add(floor);

// 중앙의 따뜻한 빛 웅덩이 — 캐릭터를 살짝 띄워 보이게
const poolCanvas = document.createElement('canvas');
poolCanvas.width = poolCanvas.height = 256;
{
  const ctx = poolCanvas.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,246,226,0.95)');
  g.addColorStop(0.55, 'rgba(246,238,214,0.45)');
  g.addColorStop(1, 'rgba(240,236,220,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
}
const poolTex = new THREE.CanvasTexture(poolCanvas);
poolTex.colorSpace = THREE.SRGBColorSpace;
const pool = new THREE.Mesh(
  new THREE.PlaneGeometry(13, 13),
  new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false })
);
pool.rotation.x = -Math.PI / 2;
pool.position.y = 0.002;
stage.add(pool);

// 개별 보기 받침대
const pedestal = new THREE.Group();
{
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.78, 0.84, 0.09, 48),
    new THREE.MeshStandardMaterial({ color: 0xF6EADA, roughness: 0.9 })
  );
  body.position.y = 0.045;
  body.receiveShadow = true;
  body.castShadow = true;
  pedestal.add(body);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.78, 0.016, 8, 64),
    new THREE.MeshStandardMaterial({ color: 0xC9A24B, roughness: 0.35, metalness: 0.7 })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.092;
  pedestal.add(ring);
}
pedestal.visible = false;
stage.add(pedestal);

/* ------------------------------------------------------------
   캐릭터 배치
   ------------------------------------------------------------ */
const LINEUP_GAP = 1.34;
let entries = [];       // { char, animator, label, baseX }
const labelsEl = document.getElementById('labels');

function clearScene() {
  for (const e of entries) {
    e.char.dispose();
    e.label?.remove();
  }
  entries = [];
}

function propFor(def) {
  if (P.prop === 'none') return null;
  if (P.prop === 'sig' || P.prop === '') return def.props.signature;
  return def.props.alt.includes(P.prop) || P.prop === def.props.signature ? P.prop : def.props.signature;
}

function makeLabel(def, cls = '') {
  const el = document.createElement('div');
  el.className = `tag ${cls}`;
  const v2 = def.design === 'v2' ? '<span class="tag-v2">V2</span>' : '';
  el.innerHTML = `
    <span class="tag-dot" style="--c:${def.color}"></span>
    <span class="tag-name">${def.name}<em>${def.role}</em>${v2}</span>
    <span class="tag-sub">${def.animalEmoji} ${def.animal}</span>`;
  labelsEl.appendChild(el);
  return el;
}

function setBadge(entry, vis) {
  if (!entry.label) return;
  let b = entry.label.querySelector('.tag-badge');
  if (!b) {
    b = document.createElement('span');
    b.className = 'tag-badge';
    entry.label.appendChild(b);
  }
  b.dataset.kind = vis.isUnknown ? 'unknown' : (vis.badge || 'idle');
  b.textContent = vis.isUnknown ? '미확인' : vis.displayText;
}

function place(view) {
  clearScene();
  labelsEl.innerHTML = '';

  if (view === 'lineup') {
    pedestal.visible = false;
    // 좁은 화면에서는 3명씩 두 줄로 — 6명이 작아지지 않게
    const cols = window.innerWidth < 760 ? 3 : CHARACTERS.length;
    const gap = window.innerWidth < 760 ? 1.05 : LINEUP_GAP;
    CHARACTERS.forEach((def, i) => {
      const char = createCharacter(def, { outfit: 'office', expression: 'default', prop: null });
      const row = Math.floor(i / cols);
      const col = i % cols;
      const inRow = Math.min(cols, CHARACTERS.length - row * cols);
      const x = (col - (inRow - 1) / 2) * gap;
      char.root.position.set(x, 0, row * 0.95);
      char.root.rotation.y = 0.16 * (i % 2 === 0 ? 1 : -1);
      scene.add(char.root);
      const animator = new CharacterAnimator(char);
      animator.setState('idle', true);
      animator.t = 0.4 + i * 0.55;
      const label = makeLabel(def);
      entries.push({ char, animator, label, baseX: x });
    });
    fitRigid(pedestal, { pad: 1.1, lift: 0.42, tilt: 0.1 });
    controls.minDistance = 2.6;
    controls.maxDistance = 14;
    controls.maxPolarAngle = Math.PI * 0.48;
  } else if (view === 'detail') {
    pedestal.visible = true;
    const def = byId(P.id);
    const char = createCharacter(def, { outfit: P.outfit, expression: P.expr, prop: propFor(def) });
    char.root.position.set(0, 0.09, 0);
    char.root.rotation.y = (P.rot * Math.PI) / 180;
    scene.add(char.root);
    const animator = new CharacterAnimator(char);
    animator.setState(P.anim, true);
    const label = makeLabel(def, 'single');
    entries.push({ char, animator, label, baseX: 0 });
    fitRigid(char.root, { pad: 1.35, lift: 0.5, tilt: 0.08 });
    controls.minDistance = 1.4;
    controls.maxDistance = 8;
    controls.minPolarAngle = 0.1;
    controls.maxPolarAngle = Math.PI * 0.52;
  } else if (view === 'behavior') {
    pedestal.visible = false;
    CHARACTERS.forEach((def, i) => {
      const char = createCharacter(def, { outfit: 'office', expression: 'default', prop: null });
      const x = (i - (CHARACTERS.length - 1) / 2) * LINEUP_GAP;
      char.root.position.set(x, 0, 0);
      scene.add(char.root);
      const animator = new CharacterAnimator(char);
      const label = makeLabel(def);
      const entry = { char, animator, label, baseX: x, simStatus: 'unknown' };
      entries.push(entry);
      applyBehavior(entry, def);
    });
    fitRigid(pedestal, { pad: 1.12, lift: 0.46, tilt: 0.1 });
    controls.minDistance = 2.6;
    controls.maxDistance = 14;
    controls.maxPolarAngle = Math.PI * 0.48;
  } else if (view === 'outfits') {
    pedestal.visible = false;
    const def = byId(P.id);
    OUTFITS.forEach((o, i) => {
      const char = createCharacter(def, { outfit: o.id, expression: P.expr, prop: null });
      const x = (i - (OUTFITS.length - 1) / 2) * 1.24;
      char.root.position.set(x, 0, 0);
      char.root.rotation.y = 0.18;
      scene.add(char.root);
      const animator = new CharacterAnimator(char);
      animator.setState('idle', true);
      animator.t = 0.5 + i * 0.4;
      const el = document.createElement('div');
      el.className = 'tag outfit-tag';
      el.innerHTML = `<span class="tag-name">${o.name}<em>${o.en}</em></span><span class="tag-sub">${o.hint}</span>`;
      labelsEl.appendChild(el);
      entries.push({ char, animator, label: el, baseX: x });
    });
    fitRigid(pedestal, { pad: 1.1, lift: 0.42, tilt: 0.1 });
  }

  applyChrome();
  resize();
}

function applyBehavior(entry, def) {
  const vis = resolveVisual({ status: entry.simStatus, mode: 'demo' });
  entry.char.setExpression(vis.expression);
  entry.animator.setState(vis.animation, true);
  setBadge(entry, vis);
  return vis;
}

/* ------------------------------------------------------------
   카메라 자동 프레이밍 — 화면 비율이 달라도 6종이 잘리지 않게
   ------------------------------------------------------------ */
let fitBox = null;
let fitOpt = { pad: 1.1, lift: 0.44, tilt: 0.1 };
function fitRigid(_ref, opt = {}) {
  fitOpt = { ...fitOpt, ...opt };
  fitBox = new THREE.Box3();
  for (const e of entries) {
    e.char.root.updateMatrixWorld(true);
    const sh = e.char.shadow;
    const holder = sh?.parent;
    if (sh && holder) holder.remove(sh);          // 접지 그림자는 프레이밍에서 제외
    fitBox.union(new THREE.Box3().setFromObject(e.char.root));
    if (sh && holder) holder.add(sh);
  }
  if (fitBox.isEmpty()) fitBox.setFromCenterAndSize(new THREE.Vector3(0, 0.8, 0), new THREE.Vector3(2, 1.6, 1));
  applyFit();
}

function applyFit() {
  if (!fitBox) return;
  const size = fitBox.getSize(new THREE.Vector3());
  const center = fitBox.getCenter(new THREE.Vector3());
  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.6, camera.aspect));
  const dist = Math.max(
    (size.y * fitOpt.pad) / 2 / Math.tan(vFov / 2),
    (size.x * fitOpt.pad) / 2 / Math.tan(hFov / 2)
  ) + size.z / 2;
  const tilt = fitOpt.tilt;
  controls.target.set(center.x, center.y - size.y * (0.5 - fitOpt.lift), center.z);
  camera.position.set(center.x, controls.target.y + dist * tilt, center.z + dist);
  camera.lookAt(controls.target);
  controls.update();
}

/* ------------------------------------------------------------
   이름표 투영
   ------------------------------------------------------------ */
const tmpV = new THREE.Vector3();
function updateLabels() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  for (const e of entries) {
    if (!e.label) continue;
    tmpV.set(0, 0.02, 0);
    e.char.root.localToWorld(tmpV);
    tmpV.project(camera);
    const x = (tmpV.x * 0.5 + 0.5) * w;
    const y = (-tmpV.y * 0.5 + 0.5) * h;
    const depth = tmpV.z;
    e.label.style.transform = `translate(-50%, 0) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    e.label.style.opacity = depth < 1 ? '1' : '0';
    const scale = THREE.MathUtils.clamp(1.15 - depth * 0.45, 0.7, 1.1);
    e.label.style.setProperty('--s', scale.toFixed(3));
  }
}

/* ------------------------------------------------------------
   렌더 루프
   ------------------------------------------------------------ */
const clock = new THREE.Clock();
let frames = 0;
function resize() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  applyFit();
}
window.addEventListener('resize', resize);
// 레이아웃(폰트·카드 줄바꿈)이 늦게 확정되면 캔버스 크기가 바뀐다 — 그때도 다시 맞춘다
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => resize()).observe(canvas);
}
window.addEventListener('load', () => resize());

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (P.shot) {
    // 스크린샷 모드: 시간을 고정해 결과가 매번 같게 만든다
    for (const e of entries) {
      e.animator.update(1 / 60, 0);
      e.animator.t = 0.7;
    }
  } else {
    for (const e of entries) e.animator.update(dt, clock.elapsedTime);
  }
  controls.update();
  renderer.render(scene, camera);
  updateLabels();
  frames += 1;
  if (frames === 3) window.__ready = true;
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------
   UI
   ------------------------------------------------------------ */
const rosterEl = document.getElementById('roster');
const panelEl = document.getElementById('panel-body');
const hudEl = document.getElementById('hud');

function applyChrome() {
  document.body.classList.toggle('no-chrome', !P.chrome);
}

function buildRoster() {
  rosterEl.innerHTML = '';
  for (const def of CHARACTERS) {
    const b = document.createElement('button');
    b.className = 'card';
    b.dataset.id = def.id;
    b.style.setProperty('--c', def.color);
    b.innerHTML = `
      <span class="card-avatar">${def.animalEmoji}</span>
      <span class="card-txt">
        <b>${def.name}</b>
        <i>${def.role} · ${def.animal}</i>
      </span>
      <span class="card-go">→</span>`;
    b.addEventListener('click', () => { if (P.view === 'behavior') { P.id = def.id; highlightCard(); renderPanel(); } else { goDetail(def.id); } });
    rosterEl.appendChild(b);
  }
  highlightCard();
}

function highlightCard() {
  for (const b of rosterEl.querySelectorAll('.card')) {
    b.classList.toggle('is-active', P.view === 'detail' && b.dataset.id === P.id);
  }
}

function chips(colors) {
  return colors.map((c) => `<span class="chip" style="--c:${c}"></span>`).join('');
}

function renderPanel() {
  if (P.view === 'lineup') {
    panelEl.innerHTML = `
      <h2>6종 비교표</h2>
      <p class="panel-lede">한 줄로 세워도 실루엣이 겹치지 않게 설계했습니다. 카드를 누르면 개별 검토 화면으로 넘어갑니다.</p>
      <table class="cmp">
        <thead><tr><th>캐릭터</th><th>실루엣</th></tr></thead>
        <tbody>
          ${CHARACTERS.map((d) => `
            <tr>
              <td><span class="cmp-name" style="--c:${d.color}">${d.name}</span><small>${d.role} · ${d.animal}</small></td>
              <td>${d.silhouette}</td>
            </tr>`).join('')}
        </tbody>
      </table>
      <div class="note">
        <b>읽는 법</b> — 머리 2~2.5등신, 짧은 팔다리, 둥근 곡선을 6종 공통 규칙으로 두고
        귀·꼬리·털·소품만 캐릭터별로 다르게 했습니다.
      </div>`;
    return;
  }

  if (P.view === 'behavior') {
    const def = byId(P.id);
    const entry = entries.find((e) => e.char.def.id === def.id);
    const vis = entry ? resolveVisual({ status: entry.simStatus, mode: 'demo' }) : resolveVisual({ status: 'unknown' });
    const seat = vis.seat ?? (def.id ? seatFor(def.id, Object.keys(SEATS_FOR(def))[0]) : null);
    panelEl.innerHTML = `
      <h2>상태 → 행동 매핑</h2>
      <div class="mode-card">
        <b>데모 시뮬레이션</b>
        <span>이 화면의 상태는 손으로 고른 값입니다. 실제 Office 연결 시에는
        <code>modules/office/staff-status.mjs</code> 의 effectiveStatus 를 그대로 쓰고,
        보고가 없거나 오래되면 <b>확인되지 않음</b>으로 표시합니다.</span>
      </div>

      <section class="block">
        <h3>누구를 시뮬레이션할까요</h3>
        <div class="btn-row" id="sim-row">
          ${CHARACTERS.map((d) => `<button data-sim="${d.id}" class="${d.id === def.id ? 'is-on' : ''}">${d.name}</button>`).join('')}
        </div>
      </section>

      <section class="block">
        <h3>Office 상태 <small>${OFFICE_STATUS.length}종</small></h3>
        <div class="btn-row wrap" id="status-row">
          ${OFFICE_STATUS.map((st) => `<button data-status="${st}" class="${entry && entry.simStatus === st ? 'is-on' : ''}">${STATUS_LABEL_KO[st]}</button>`).join('')}
        </div>
      </section>

      <section class="block result-card">
        <h3>${def.name} · ${vis.displayText}</h3>
        <dl>
          <dt>동작</dt><dd>${vis.animation}</dd>
          <dt>표정</dt><dd>${vis.expression}</dd>
          <dt>좌석 규칙</dt><dd>${seatRuleText(vis.seatRule)}</dd>
          <dt>좌석</dt><dd>${vis.seat ? `${vis.seat.buildingId} · ${vis.seat.room ?? vis.seat.seatId}` : '배정 정보 없음(이동하지 않음)'}</dd>
          <dt>미세 동작</dt><dd>${vis.micro}</dd>
        </dl>
        ${vis.isUnknown ? '<p class="warn">근거 없는 상태는 업무 중으로 표시하지 않습니다.</p>' : ''}
      </section>

      <section class="block">
        <h3>이동·유지 규칙</h3>
        <ul class="rules">${MOVEMENT_RULES.map((r) => `<li>${r}</li>`).join('')}</ul>
      </section>

      <section class="block">
        <h3>전체 매핑표</h3>
        <table class="cmp">
          <thead><tr><th>상태</th><th>동작 / 표정</th></tr></thead>
          <tbody>
            ${OFFICE_STATUS.map((st) => `<tr><td><b>${STATUS_LABEL_KO[st]}</b><small>${st}</small></td>
              <td>${BEHAVIOR_MAP[st].animation} · ${BEHAVIOR_MAP[st].expression}${BEHAVIOR_MAP[st].moving ? ' · 이동' : ''}</td></tr>`).join('')}
          </tbody>
        </table>
      </section>`;

    panelEl.querySelectorAll('[data-sim]').forEach((b) => b.addEventListener('click', () => {
      P.id = b.dataset.sim;
      highlightCard();
      renderPanel();
    }));
    panelEl.querySelectorAll('[data-status]').forEach((b) => b.addEventListener('click', () => {
      const e = entries.find((x) => x.char.def.id === P.id);
      if (e) { e.simStatus = b.dataset.status; applyBehavior(e, e.char.def); }
      renderPanel();
    }));
    return;
  }

  if (P.view === 'outfits') {
    const def = byId(P.id);
    panelEl.innerHTML = `
      <h2>${def.name} 의상 4종</h2>
      <p class="panel-lede">${def.tagline}</p>
      <ul class="outfit-list">
        ${OUTFITS.map((o) => {
          const spec = def.outfits[o.id];
          return `<li><span class="chip" style="--c:${spec.color}"></span><b>${o.name}</b><small>${o.hint} · 머리장식 ${spec.head ? spec.head : '없음'}</small></li>`;
        }).join('')}
      </ul>`;
    return;
  }

  const def = byId(P.id);
  const o = def.outfits[P.outfit] ?? def.outfits.office;
  panelEl.innerHTML = `
    <div class="who">
      <div class="who-emoji">${def.animalEmoji}</div>
      <div>
        <h2>${def.name} <span class="role">${def.role}</span></h2>
        <p class="dept">${def.dept} · ${def.roleKo}</p>
      </div>
    </div>
    <p class="tagline">“${def.tagline}”</p>

    <section class="block">
      <h3>의상 <small>${OUTFITS.length}종</small></h3>
      <div class="btn-row" id="outfit-row">
        ${OUTFITS.map((x) => `<button data-outfit="${x.id}" class="${x.id === P.outfit ? 'is-on' : ''}">${x.name}</button>`).join('')}
      </div>
    </section>

    <section class="block">
      <h3>표정 <small>${EXPRESSIONS.length}종</small></h3>
      <div class="btn-row" id="expr-row">
        ${EXPRESSIONS.map((x) => `<button data-expr="${x.id}" class="${x.id === P.expr ? 'is-on' : ''}">${x.name}</button>`).join('')}
      </div>
    </section>

    <section class="block">
      <h3>동작 <small>${ANIMATIONS.length}종</small></h3>
      <div class="btn-row wrap" id="anim-row">
        ${ANIMATIONS.map((x) => `<button data-anim="${x.id}" class="${x.id === P.anim ? 'is-on' : ''}">${x.name}</button>`).join('')}
      </div>
    </section>

    <section class="block">
      <h3>소품</h3>
      <div class="btn-row" id="prop-row">
        <button data-prop="sig" class="${P.prop === 'sig' ? 'is-on' : ''}">${def.propLabel}</button>
        ${def.props.alt.map((a) => `<button data-prop="${a}" class="${P.prop === a ? 'is-on' : ''}">${PROP_KO[a] ?? a}</button>`).join('')}
        <button data-prop="none" class="${P.prop === 'none' ? 'is-on' : ''}">없음</button>
      </div>
    </section>

    <section class="block spec">
      <h3>설계 메모</h3>
      <dl>
        <dt>실루엣</dt><dd>${def.silhouette}</dd>
        <dt>시그니처</dt><dd>${def.signature}</dd>
        <dt>담당</dt><dd>${def.note}</dd>
        <dt>좋아하는 것</dt><dd>${def.likes}</dd>
        <dt>대표색</dt><dd class="chips">${chips([def.color, def.palette.body, def.palette.belly, o.color, o.trim])}</dd>
      </dl>
    </section>`;

  panelEl.querySelectorAll('[data-outfit]').forEach((b) => b.addEventListener('click', () => {
    P.outfit = b.dataset.outfit;
    rebuild();
  }));
  panelEl.querySelectorAll('[data-expr]').forEach((b) => b.addEventListener('click', () => {
    P.expr = b.dataset.expr;
    entries.forEach((e) => e.char.setExpression(P.expr));
    syncButtons();
  }));
  panelEl.querySelectorAll('[data-anim]').forEach((b) => b.addEventListener('click', () => {
    P.anim = b.dataset.anim;
    entries.forEach((e) => e.animator.setState(P.anim));
    syncButtons();
  }));
  panelEl.querySelectorAll('[data-prop]').forEach((b) => b.addEventListener('click', () => {
    P.prop = b.dataset.prop;
    entries.forEach((e) => e.char.setProp(propFor(def)));
    syncButtons();
  }));
}

const PROP_KO = { clipboard: '클립보드', tablet: '태블릿', cup: '커피', camera: '카메라', phone: '스마트폰', book: '노트', acorn: '도토리', chart: '차트', magnifier: '돋보기', stamp: '도장', briefcase: '가방' };

function seatRuleText(rule) {
  return ({
    own: '담당 건물 좌석 유지',
    meeting: '회의센터로 이동 후 착석',
    lounge: '카페 라운지로 이동',
    bed: '기숙사로 이동',
    neighbor: '인계 대상 좌석 옆으로 이동',
    hold: '자리 유지 · 이동 없음'
  })[rule] ?? rule;
}

function SEATS_FOR(def) {
  return { [def.id]: true };
}

function syncButtons() {
  const map = [['data-outfit', P.outfit], ['data-expr', P.expr], ['data-anim', P.anim], ['data-prop', P.prop]];
  for (const [attr, val] of map) {
    panelEl.querySelectorAll(`[${attr}]`).forEach((b) => b.classList.toggle('is-on', b.getAttribute(attr) === val));
  }
}

function goDetail(id) {
  P.view = 'detail';
  P.id = id;
  P.outfit = byId(id).outfits[P.outfit] ? P.outfit : 'office';
  P.prop = 'sig';
  rebuild();
}

function rebuild() {
  place(P.view);
  buildRoster();
  renderPanel();
  syncViewButtons();
  if (!P.shot) history.replaceState(null, '', buildUrl());
}

function syncViewButtons() {
  document.querySelectorAll('[data-view]').forEach((b) => {
    b.classList.toggle('is-on', b.dataset.view === P.view);
  });
}

function buildUrl() {
  const q = new URLSearchParams();
  if (P.view !== 'lineup') q.set('view', P.view);
  if (P.view !== 'lineup') q.set('id', P.id);
  if (P.outfit !== 'office') q.set('outfit', P.outfit);
  if (P.expr !== 'default') q.set('expr', P.expr);
  if (P.anim !== 'idle') q.set('anim', P.anim);
  if (P.prop !== 'sig') q.set('prop', P.prop);
  const s = q.toString();
  return s ? `?${s}` : location.pathname;
}

/* 상단 버튼 */
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
  P.view = b.dataset.view;
  if (P.view === 'lineup') { P.prop = 'none'; }
  rebuild();
}));

const rotateBtn = document.getElementById('btn-rotate');
let autoRotate = false;
rotateBtn?.addEventListener('click', () => {
  autoRotate = !autoRotate;
  controls.autoRotate = autoRotate;
  controls.autoRotateSpeed = 1.6;
  rotateBtn.classList.toggle('is-on', autoRotate);
});

document.getElementById('btn-reset')?.addEventListener('click', () => {
  place(P.view);
});

/* HUD: 프레임·draw call — 모바일 성능 근거를 화면에서 바로 확인 */
let hudTick = 0;
function updateHud() {
  if (!P.chrome) return;
  hudTick += 1;
  const info = renderer.info;
  hudEl.textContent = `${info.render.calls} draw · ${(info.render.triangles / 1000).toFixed(0)}k tri`;
}

/* 시작 */
resize();
place(P.view);
buildRoster();
renderPanel();
syncViewButtons();
if (P.shot) {
  document.body.classList.add('shot');
}
setInterval(updateHud, 500);
frame();

window.__perf = () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs?.length ?? null });
// 검토용 디버그 훅(읽기 전용) — 파츠별 draw call·재질 확인
window.__scene = scene;
window.__THREE = THREE;
window.__stats = () => ({
  calls: renderer.info.render.calls,
  tris: renderer.info.render.triangles,
  programs: renderer.info.programs?.length ?? 0,
  textures: renderer.info.memory.textures,
  geometries: renderer.info.memory.geometries
});
window.__dbg = () => ({ camPos: camera.position.toArray().map(n=>+n.toFixed(2)), target: controls.target.toArray().map(n=>+n.toFixed(2)), fov: camera.fov, aspect: +camera.aspect.toFixed(3), box: fitBox ? [fitBox.min.toArray().map(n=>+n.toFixed(2)), fitBox.max.toArray().map(n=>+n.toFixed(2))] : null });
window.__preview = {
  setView: (v) => { P.view = v; rebuild(); },
  goDetail,
  setOutfit: (o) => { P.outfit = o; rebuild(); },
  setExpr: (e) => { P.expr = e; entries.forEach((x) => x.char.setExpression(e)); syncButtons(); },
  setAnim: (a) => { P.anim = a; entries.forEach((x) => x.animator.setState(a)); syncButtons(); },
  state: () => ({ view: P.view, id: P.id, outfit: P.outfit, expr: P.expr, anim: P.anim, entries: entries.length, errors: window.__err })
};
