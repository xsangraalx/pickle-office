/*!
 * PICKLE AI VILLAGE — 개인 커스텀 NPC (화면·씬·IndexedDB 배선)
 *
 * 동작
 *  · 페이지가 시작되면 브라우저 IndexedDB(pickle-village-custom-npc)에서 등록 기록을 읽어
 *    마을 씬에 세운다. 등록한 브라우저에서만 보인다.
 *  · 이미지 → 카메라를 바라보는 스프라이트(빌보드), GLB → Three.js 모델(등록할 때만 로더를 동적 import).
 *  · 산책 NPC 는 마을 산책로(페이지가 주는 walkRoute)를 따라 걷고, 잠시 멈추고, 벤치·광장에서 쉰다.
 *    다른 캐릭터와 겹치지 않게 옆으로 비켜선다.
 *  · 클릭하면 이름과 지금 행동만 말풍선으로 보여 준다. 업무·결재·채팅과 연결하지 않는다.
 *  · 네트워크 요청 0 — 파일은 blob URL 로만 읽고, Firebase·AI·외부 API 를 부르지 않는다.
 *
 * 설정 드로어(⚙ 설정)의 「개인 커스텀 NPC」에서 등록·수정·삭제한다.
 */

import * as THREE from 'three';

import {
  NPC_ACTIONS,
  NPC_DB_NAME,
  NPC_DB_VERSION,
  NPC_LIMITS,
  NPC_MODES,
  NPC_STORE,
  clampScale,
  createFixedNpc,
  createNpcRepository,
  createWalker,
  escapeHtml,
  formatBytes,
  modeLabel,
  normalizeMode,
  pickNearestNpc,
  scaleLabel,
  sanitizeName,
  validateAssetFile
} from './custom-npc-core.mjs';

const CSS_HREF = new URL('./custom-npc.css', import.meta.url).href;
const BASE_HEIGHT = 1.5;

/* ============================================================
   1. IndexedDB 어댑터 — 브라우저 안에만 저장
   ============================================================ */
function createIndexedDbAdapter(factory) {
  let dbPromise = null;
  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!factory) { reject(new Error('INDEXEDDB_UNAVAILABLE')); return; }
      const request = factory.open(NPC_DB_NAME, NPC_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(NPC_STORE)) db.createObjectStore(NPC_STORE, { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('INDEXEDDB_OPEN_FAILED'));
      request.onblocked = () => reject(new Error('INDEXEDDB_BLOCKED'));
    });
    return dbPromise;
  }

  function run(mode, task) {
    return open().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction(NPC_STORE, mode);
      const store = tx.objectStore(NPC_STORE);
      let request;
      try { request = task(store); } catch (error) { reject(error); return; }
      tx.oncomplete = () => resolve(request ? request.result : undefined);
      tx.onerror = () => reject(tx.error || new Error('INDEXEDDB_TX_FAILED'));
      tx.onabort = () => reject(tx.error || new Error('INDEXEDDB_TX_ABORTED'));
    }));
  }

  return {
    list: () => run('readonly', store => store.getAll()),
    get: id => run('readonly', store => store.get(id)),
    put: record => run('readwrite', store => store.put(record)),
    remove: id => run('readwrite', store => store.delete(id))
  };
}

/* ============================================================
   2. 씬 오브젝트 — 이미지 빌보드 / GLB 모델
   ============================================================ */
function loadImageSize(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => resolve({ img, url, width: img.naturalWidth || 1, height: img.naturalHeight || 1 });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('IMAGE_DECODE_FAILED')); };
    img.src = url;
  });
}

async function buildImageObject(record) {
  const { img, url, width, height } = await loadImageSize(record.blob);
  const texture = new THREE.Texture(img);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, alphaTest: 0.02 });
  const sprite = new THREE.Sprite(material);
  const h = BASE_HEIGHT * record.scale;
  const w = h * (width / height);
  sprite.scale.set(w, h, 1);
  sprite.center.set(0.5, 0);
  const group = new THREE.Group();
  group.add(sprite);
  return { group, height: h, objectUrl: url, texture };
}

async function buildModelObject(record) {
  const mod = await import('three/addons/loaders/GLTFLoader.js');
  const loader = new mod.GLTFLoader();
  const buffer = await record.blob.arrayBuffer();
  const gltf = await new Promise((resolve, reject) => {
    loader.parse(buffer, '', resolve, reject);
  });
  const root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
  if (!root) throw new Error('GLB_EMPTY');
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  const h = BASE_HEIGHT * record.scale;
  const factor = size.y > 0 ? h / size.y : 1;
  root.scale.setScalar(factor);
  root.position.y = -box.min.y * factor;
  const group = new THREE.Group();
  group.add(root);
  return { group, height: h, objectUrl: null, texture: null };
}

/* ============================================================
   3. 패널 · 말풍선 DOM
   ============================================================ */
function ensureStyles(doc) {
  if (doc.getElementById('cnpcStyles')) return;
  const link = doc.createElement('link');
  link.id = 'cnpcStyles';
  link.rel = 'stylesheet';
  link.href = CSS_HREF;
  doc.head.appendChild(link);
}

function panelHtml() {
  return `<section class="cnpc" id="cnpcPanel" aria-label="개인 커스텀 NPC">
    <div class="cnpc-head"><b>개인 커스텀 NPC</b><span class="cnpc-badge">내 브라우저에만</span></div>
    <p class="cnpc-desc">직접 고른 이미지(PNG · WebP · JPG) 또는 3D 모델(GLB)을 마을에 세웁니다. 파일과 설정은 이 브라우저(IndexedDB)에만 저장되고 GitHub · Firebase로 전송되지 않습니다. AI 호출과 추가 비용은 없습니다.</p>
    <div class="cnpc-form">
      <label class="cnpc-file"><input type="file" id="cnpcFile" accept="image/png,image/webp,image/jpeg,.glb,model/gltf-binary"><span id="cnpcFileLabel">파일 선택</span></label>
      <div class="cnpc-preview" id="cnpcPreview" hidden><img alt="등록할 캐릭터 미리보기"></div>
      <label class="cnpc-field"><span>이름</span><input type="text" id="cnpcName" maxlength="24" placeholder="예: 마을 친구" autocomplete="off"></label>
      <label class="cnpc-field"><span>크기 <b id="cnpcScaleOut">100%</b></span><input type="range" id="cnpcScale" min="0.4" max="2.5" step="0.05" value="1"></label>
      <div class="cnpc-field"><span>이동</span><div class="cnpc-seg" id="cnpcMode" role="group" aria-label="이동 여부">
        <button type="button" data-mode="walk" aria-pressed="true">산책</button><button type="button" data-mode="fixed" aria-pressed="false">고정</button>
      </div></div>
      <div class="cnpc-actions"><button type="button" class="cnpc-save" id="cnpcSave">등록</button><button type="button" class="cnpc-cancel" id="cnpcCancel" hidden>취소</button></div>
      <p class="cnpc-status" id="cnpcStatus" role="status"></p>
    </div>
    <ul class="cnpc-list" id="cnpcList"></ul>
    <p class="cnpc-empty" id="cnpcEmpty" hidden>아직 등록한 캐릭터가 없습니다.</p>
    <p class="cnpc-foot">등록한 브라우저에서만 표시 · 다른 기기에서는 보이지 않습니다 · 최대 ${NPC_LIMITS.maxCount}개</p>
  </section>`;
}

/* ============================================================
   4. 매니저
   ============================================================ */
export function createCustomNpcManager({ host, doc = document, win = window } = {}) {
  if (!host) throw new Error('CUSTOM_NPC_HOST_REQUIRED');
  ensureStyles(doc);
  const adapter = createIndexedDbAdapter(win.indexedDB);
  const repository = createNpcRepository(adapter);

  const instances = [];
  const state = {
    records: [],
    editingId: null,
    confirmId: null,
    pendingFile: null,
    pendingPreviewUrl: null,
    mode: NPC_MODES.WALK,
    busy: false,
    panel: null,
    bubble: null,
    bubbleTimer: 0,
    storageError: null
  };

  /* ---------- 씬 ---------- */
  function addInstance(record, index) {
    const fixedSpots = host.restSpots() || [];
    const fixedSpot = fixedSpots.length ? fixedSpots[index % fixedSpots.length] : null;
    const instance = {
      record,
      group: null,
      height: BASE_HEIGHT * record.scale,
      objectUrl: null,
      texture: null,
      walker: null,
      action: record.mode === NPC_MODES.FIXED ? NPC_ACTIONS.IDLE : NPC_ACTIONS.WALK,
      dir: 0
    };
    const start = fixedSpot || host.startSpot(index);
    if (record.mode === NPC_MODES.FIXED) {
      instance.walker = createFixedNpc({ spot: fixedSpot || start, id: record.id, random: Math.random });
    } else {
      instance.walker = createWalker({
        id: record.id,
        start,
        spots: host.walkSpots(),
        restSpots: fixedSpots,
        route: host.walkRoute,
        others: () => instances.map(row => ({ id: row.record.id, x: row.walker.state.x, z: row.walker.state.z })),
        blocked: host.blocked,
        random: Math.random
      });
    }
    const create = record.assetType === 'glb' ? buildModelObject : buildImageObject;
    return create(record).then(built => {
      instance.group = built.group;
      instance.height = built.height;
      instance.objectUrl = built.objectUrl;
      instance.texture = built.texture;
      instance.group.name = 'custom-npc-' + record.id;
      instance.group.userData.customNpcId = record.id;
      host.scene.add(instance.group);
      instances.push(instance);
      position(instance, 1);
      return instance;
    }).catch(error => {
      win.__pavErrors = win.__pavErrors || [];
      win.__pavErrors.push('custom-npc:' + record.id + ':' + (error && error.message ? error.message : error));
      return null;
    });
  }

  function position(instance, dt) {
    if (!instance.group || !instance.walker) return;
    const next = instance.walker.step(dt);
    instance.action = next.action;
    const y = host.groundY() + host.terrainHeight(next.x, next.z) + 0.02;
    instance.group.position.set(next.x, y, next.z);
    if (instance.record.assetType === 'glb') {
      let diff = next.dir - instance.dir;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      instance.dir += diff * Math.min(1, dt * 7);
      instance.group.rotation.y = instance.dir;
    }
  }

  function disposeInstance(instance) {
    if (instance.group && instance.group.parent) instance.group.parent.remove(instance.group);
    if (instance.texture) instance.texture.dispose();
    if (instance.objectUrl) URL.revokeObjectURL(instance.objectUrl);
    instance.group && instance.group.traverse(node => {
      if (node.material && node.material.dispose) node.material.dispose();
      if (node.geometry && node.geometry.dispose) node.geometry.dispose();
    });
  }

  async function refresh() {
    const rows = await repository.list();
    state.records = rows;
    for (const instance of instances.slice()) disposeInstance(instance);
    instances.length = 0;
    for (let i = 0; i < rows.length; i++) await addInstance(rows[i], i);
    renderList();
    return rows.length;
  }

  /* ---------- 화면 ---------- */
  function status(message, tone = '') {
    if (!state.panel) return;
    const box = state.panel.querySelector('#cnpcStatus');
    if (!box) return;
    box.textContent = message || '';
    box.dataset.tone = tone;
  }

  function renderPreview() {
    if (!state.panel) return;
    const box = state.panel.querySelector('#cnpcPreview');
    const img = box ? box.querySelector('img') : null;
    if (!box || !img) return;
    if (state.pendingPreviewUrl) {
      img.src = state.pendingPreviewUrl;
      box.hidden = false;
    } else {
      img.removeAttribute('src');
      box.hidden = true;
    }
  }

  function renderList() {
    if (!state.panel) return;
    const list = state.panel.querySelector('#cnpcList');
    const empty = state.panel.querySelector('#cnpcEmpty');
    if (!list) return;
    list.innerHTML = state.records.length ? '' : '';
    for (const record of state.records) {
      const li = doc.createElement('li');
      li.className = 'cnpc-item' + (record.id === state.editingId ? ' is-editing' : '');
      li.dataset.cnpcId = record.id;
      const thumb = doc.createElement('span');
      thumb.className = 'cnpc-thumb';
      thumb.setAttribute('data-cnpc-thumb', record.id);
      if (record.assetType === 'image' && record.blob) {
        const url = URL.createObjectURL(record.blob);
        const img = doc.createElement('img');
        img.alt = '';
        img.src = url;
        img.onload = () => URL.revokeObjectURL(url);
        thumb.appendChild(img);
      } else {
        thumb.textContent = '3D';
      }
      const meta = doc.createElement('span');
      meta.className = 'cnpc-meta';
      meta.innerHTML = `<b>${escapeHtml(record.name)}</b><small>${escapeHtml(modeLabel(record.mode))} · ${escapeHtml(scaleLabel(record.scale))} · ${escapeHtml(formatBytes(record.fileBytes))}</small>`;
      const actions = doc.createElement('span');
      actions.className = 'cnpc-item-actions';
      const edit = doc.createElement('button');
      edit.type = 'button';
      edit.className = 'cnpc-mini';
      edit.dataset.cnpcEdit = record.id;
      edit.textContent = '수정';
      const remove = doc.createElement('button');
      remove.type = 'button';
      remove.className = 'cnpc-mini is-danger';
      if (record.id === state.confirmId) remove.dataset.confirm = '1';
      remove.dataset.cnpcRemove = record.id;
      remove.textContent = record.id === state.confirmId ? '정말 삭제' : '삭제';
      actions.append(edit, remove);
      li.append(thumb, meta, actions);
      list.appendChild(li);
    }
    if (empty) empty.hidden = state.records.length > 0;
  }

  function resetForm({ keepStatus = false } = {}) {
    state.editingId = null;
    state.pendingFile = null;
    if (state.pendingPreviewUrl) { URL.revokeObjectURL(state.pendingPreviewUrl); state.pendingPreviewUrl = null; }
    state.mode = NPC_MODES.WALK;
    state.confirmId = null;
    if (!state.panel) return;
    const file = state.panel.querySelector('#cnpcFile');
    const label = state.panel.querySelector('#cnpcFileLabel');
    const name = state.panel.querySelector('#cnpcName');
    const scale = state.panel.querySelector('#cnpcScale');
    const out = state.panel.querySelector('#cnpcScaleOut');
    const save = state.panel.querySelector('#cnpcSave');
    const cancel = state.panel.querySelector('#cnpcCancel');
    if (file) file.value = '';
    if (label) label.textContent = '파일 선택';
    if (name) name.value = '';
    if (scale) scale.value = '1';
    if (out) out.textContent = '100%';
    if (save) save.textContent = '등록';
    if (cancel) cancel.hidden = true;
    setModeButtons();
    renderPreview();
    if (!keepStatus) status('');
  }

  function setModeButtons() {
    if (!state.panel) return;
    state.panel.querySelectorAll('#cnpcMode [data-mode]').forEach(button => {
      const on = button.dataset.mode === state.mode;
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
      button.classList.toggle('is-on', on);
    });
  }

  async function handleFile(file) {
    const verdict = validateAssetFile(file);
    if (!verdict.ok) { status(verdict.message, 'warn'); return false; }
    state.pendingFile = file;
    if (state.pendingPreviewUrl) URL.revokeObjectURL(state.pendingPreviewUrl);
    state.pendingPreviewUrl = verdict.kind === 'image' ? URL.createObjectURL(file) : null;
    if (state.panel) {
      const label = state.panel.querySelector('#cnpcFileLabel');
      if (label) label.textContent = `${file.name} · ${formatBytes(file.size)}`;
      const name = state.panel.querySelector('#cnpcName');
      if (name && !name.value.trim()) {
        name.value = sanitizeName(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
      }
    }
    renderPreview();
    status(verdict.kind === 'glb' ? 'GLB 모델을 등록할 준비가 되었습니다.' : '이미지를 등록할 준비가 되었습니다.');
    return true;
  }

  async function save() {
    if (state.busy) return;
    const nameInput = state.panel && state.panel.querySelector('#cnpcName');
    const scaleInput = state.panel && state.panel.querySelector('#cnpcScale');
    const name = sanitizeName(nameInput ? nameInput.value : '') || '커스텀 NPC';
    const scale = clampScale(scaleInput ? scaleInput.value : 1);
    const existing = state.editingId ? state.records.find(row => row.id === state.editingId) : null;
    if (!existing && !state.pendingFile) { status('먼저 파일을 선택해 주세요.', 'warn'); return; }
    const verdict = state.pendingFile ? validateAssetFile(state.pendingFile) : null;
    if (verdict && !verdict.ok) { status(verdict.message, 'warn'); return; }
    state.busy = true;
    try {
      await repository.save({
        id: existing ? existing.id : null,
        name,
        scale,
        mode: state.mode,
        assetType: verdict ? verdict.kind : (existing ? existing.assetType : null),
        fileName: state.pendingFile ? state.pendingFile.name : (existing ? existing.fileName : ''),
        fileBytes: state.pendingFile ? state.pendingFile.size : (existing ? existing.fileBytes : 0),
        blob: state.pendingFile ? state.pendingFile : (existing ? existing.blob : null),
        createdAt: existing ? existing.createdAt : undefined
      });
      await refresh();
      resetForm({ keepStatus: true });
      status(existing ? '수정했습니다.' : '등록했습니다 — 마을에 나타납니다.', 'ok');
    } catch (error) {
      if (error && error.code === 'NPC_LIMIT') status(`최대 ${NPC_LIMITS.maxCount}개까지 등록할 수 있습니다.`, 'warn');
      else if (error && /INDEXEDDB/.test(String(error.message))) status('이 브라우저에서는 저장소를 쓸 수 없습니다(사생활 보호 모드일 수 있습니다).', 'warn');
      else status('저장하지 못했습니다. 다시 시도해 주세요.', 'warn');
    } finally {
      state.busy = false;
    }
  }

  function startEdit(id) {
    const record = state.records.find(row => row.id === id);
    if (!record) return;
    state.editingId = id;
    state.confirmId = null;
    state.pendingFile = null;
    if (state.pendingPreviewUrl) { URL.revokeObjectURL(state.pendingPreviewUrl); state.pendingPreviewUrl = null; }
    state.mode = normalizeMode(record.mode);
    if (state.panel) {
      const name = state.panel.querySelector('#cnpcName');
      const scale = state.panel.querySelector('#cnpcScale');
      const out = state.panel.querySelector('#cnpcScaleOut');
      const label = state.panel.querySelector('#cnpcFileLabel');
      const saveBtn = state.panel.querySelector('#cnpcSave');
      const cancel = state.panel.querySelector('#cnpcCancel');
      if (name) name.value = record.name;
      if (scale) scale.value = String(record.scale);
      if (out) out.textContent = scaleLabel(record.scale);
      if (label) label.textContent = '파일 유지 (바꾸려면 선택)';
      if (saveBtn) saveBtn.textContent = '수정 저장';
      if (cancel) cancel.hidden = false;
      setModeButtons();
      renderPreview();
      status('이름 · 크기 · 이동 여부를 바꾸고 저장하세요.');
    }
    renderList();
  }

  async function remove(id) {
    if (state.confirmId !== id) {
      state.confirmId = id;
      renderList();
      status('한 번 더 누르면 이 브라우저에서 삭제합니다.');
      setTimeout(() => {
        if (state.confirmId === id) { state.confirmId = null; renderList(); }
      }, 5000);
      return;
    }
    state.confirmId = null;
    try {
      await repository.remove(id);
      if (state.editingId === id) resetForm({ keepStatus: true });
      await refresh();
      status('삭제했습니다.', 'ok');
    } catch (error) {
      status('삭제하지 못했습니다. 다시 시도해 주세요.', 'warn');
    }
  }

  function bindPanel(panel) {
    panel.addEventListener('click', event => {
      const edit = event.target.closest('[data-cnpc-edit]');
      if (edit) { startEdit(edit.dataset.cnpcEdit); return; }
      const removeBtn = event.target.closest('[data-cnpc-remove]');
      if (removeBtn) { remove(removeBtn.dataset.cnpcRemove); return; }
      const modeBtn = event.target.closest('#cnpcMode [data-mode]');
      if (modeBtn) { state.mode = normalizeMode(modeBtn.dataset.mode); setModeButtons(); return; }
      if (event.target.closest('#cnpcSave')) { save(); return; }
      if (event.target.closest('#cnpcCancel')) { resetForm(); renderList(); }
    });
    panel.addEventListener('change', event => {
      if (event.target && event.target.id === 'cnpcFile') {
        const file = event.target.files && event.target.files[0];
        if (file) handleFile(file);
      }
    });
    panel.addEventListener('input', event => {
      if (event.target && event.target.id === 'cnpcScale') {
        const out = panel.querySelector('#cnpcScaleOut');
        if (out) out.textContent = scaleLabel(event.target.value);
      }
    });
  }

  function mountPanel(body) {
    if (!body) return;
    let panel = body.querySelector('#cnpcPanel');
    if (!panel) {
      const holder = doc.createElement('div');
      holder.innerHTML = panelHtml();
      panel = holder.firstElementChild;
      body.insertBefore(panel, body.firstChild);
      bindPanel(panel);
    }
    state.panel = panel;
    renderList();
    setModeButtons();
    if (state.storageError) status('이 브라우저에서는 저장소를 쓸 수 없습니다(사생활 보호 모드일 수 있습니다).', 'warn');
  }

  /* ---------- 말풍선 ---------- */
  function bubbleEl() {
    if (state.bubble && state.bubble.isConnected) return state.bubble;
    const node = doc.createElement('div');
    node.id = 'cnpcBubble';
    node.className = 'cnpc-bubble';
    node.hidden = true;
    node.setAttribute('role', 'status');
    doc.body.appendChild(node);
    state.bubble = node;
    return node;
  }

  function showBubble(instance, x, y) {
    const node = bubbleEl();
    node.innerHTML = `<b>${escapeHtml(instance.record.name)}</b><span>${escapeHtml(instance.action)}</span>`;
    node.style.left = `${Math.round(x)}px`;
    node.style.top = `${Math.round(y)}px`;
    node.hidden = false;
    clearTimeout(state.bubbleTimer);
    state.bubbleTimer = setTimeout(() => { node.hidden = true; }, 4500);
  }

  /* ---------- 프레임 · 클릭 ---------- */
  function tick(dt) {
    for (const instance of instances) position(instance, dt);
    if (state.bubble && !state.bubble.hidden) {
      /* 말풍선은 NPC 를 따라다니지 않는다 — 연 직후 위치에 고정한다(작업 최소화). */
    }
  }

  function pick(clientX, clientY) {
    if (!instances.length) return false;
    const rect = host.viewportRect();
    const camera = host.camera;
    const v = new THREE.Vector3();
    const candidates = [];
    for (const instance of instances) {
      if (!instance.group || !instance.group.parent) continue;
      instance.group.getWorldPosition(v);
      v.y += instance.height * 0.55;
      const depth = camera.position.distanceTo(v);
      if (v.clone().applyMatrix4(camera.matrixWorldInverse).z > -1.2) continue;
      if (depth > 60) continue;
      v.project(camera);
      const sx = rect.left + (v.x * 0.5 + 0.5) * rect.width;
      const sy = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
      const onScreen = sx >= rect.left + 2 && sx <= rect.right - 2 && sy >= rect.top + 2 && sy <= rect.bottom - 2;
      candidates.push({ id: instance.record.id, x: sx, y: sy, onScreen, dist: depth });
    }
    const hit = pickNearestNpc(candidates, clientX, clientY);
    if (!hit) {
      if (state.bubble) state.bubble.hidden = true;
      return false;
    }
    const instance = instances.find(row => row.record.id === hit);
    const candidate = candidates.find(row => row.id === hit);
    if (instance && candidate) showBubble(instance, candidate.x, candidate.y - 14);
    return true;
  }

  /* ---------- 시작 ---------- */
  doc.addEventListener('pav:settings-open', event => {
    if (event && event.detail && event.detail.kind !== 'settings') return;
    mountPanel(event && event.detail ? event.detail.body : doc.getElementById('drBody'));
  });
  doc.addEventListener('pointerdown', event => {
    if (state.bubble && !state.bubble.hidden && !(event.target && event.target.closest && event.target.closest('#cnpcBubble'))) {
      state.bubble.hidden = true;
    }
  }, true);

  const api = {
    tick,
    pick,
    mountPanel: () => mountPanel(doc.getElementById('drBody')),
    refresh: () => refresh().catch(() => 0),
    snapshot: () => {
      const rect = host.viewportRect();
      const v = new THREE.Vector3();
      return {
        count: instances.length,
        records: state.records.map(row => ({ id: row.id, name: row.name, mode: row.mode, scale: row.scale, assetType: row.assetType, fileBytes: row.fileBytes })),
        items: instances.map(row => {
          /* 검증·자동화가 화면 좌표로 누를 수 있게 위치를 같이 돌려준다(읽기 전용) */
          row.group.getWorldPosition(v);
          v.y += row.height * 0.55;
          v.project(host.camera);
          return {
            id: row.record.id,
            name: row.record.name,
            mode: row.record.mode,
            action: row.action,
            x: +row.walker.state.x.toFixed(2),
            z: +row.walker.state.z.toFixed(2),
            screen: {
              x: Math.round(rect.left + (v.x * 0.5 + 0.5) * rect.width),
              y: Math.round(rect.top + (-v.y * 0.5 + 0.5) * rect.height)
            }
          };
        }),
        bubble: state.bubble && !state.bubble.hidden ? state.bubble.textContent : null,
        panel: !!state.panel,
        storage: !!win.indexedDB
      };
    }
  };

  refresh().catch(error => {
    state.storageError = error;
    renderList();
  });

  return api;
}

/* ============================================================
   5. 페이지 부트 — 마을이 주는 host 훅에 붙는다
   ============================================================ */
export function bootCustomNpc({ doc = document, win = window } = {}) {
  const host = win.PAV_CUSTOM_NPC_HOST;
  if (!host) return null;
  if (win.PAV_CUSTOM_NPC && win.PAV_CUSTOM_NPC.__mounted) return win.PAV_CUSTOM_NPC;
  const manager = createCustomNpcManager({ host, doc, win });
  manager.__mounted = true;
  win.PAV_CUSTOM_NPC = manager;
  return manager;
}
