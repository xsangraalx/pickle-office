/*!
 * PICKLE AI VILLAGE — 개인 커스텀 NPC (core, DOM·Three 무관)
 *
 * 목적
 *  · 사용자가 **자기 브라우저에만** 이미지(PNG·WebP·JPG) 또는 3D 모델(GLB)을 등록해
 *    마을 산책로를 걷고 쉬는 관상용 캐릭터를 띄운다.
 *  · 공개 저장소·Firebase에 캐릭터 에셋을 올리지 않는다. 파일과 설정은 브라우저
 *    IndexedDB 에만 있고, 이 모듈은 네트워크를 전혀 쓰지 않는다(AI 호출 0).
 *  · AI 직원 관리·업무·결재·채팅과 완전히 분리한다. 직원 데이터·RTDB 경로를 읽지 않는다.
 *
 * 이 파일은 순수 계산만 담는다(검증·이름 정리·산책 상태기계·화면 좌표 판별·저장소).
 * Three.js 씬·IndexedDB·DOM 배선은 `custom-npc.mjs` 가 맡는다.
 */

/* ============================================================
   1. 상수 · 계약
   ============================================================ */
export const NPC_DB_NAME = 'pickle-village-custom-npc';
export const NPC_DB_VERSION = 1;
export const NPC_STORE = 'npcs';

export const NPC_LIMITS = Object.freeze({
  imageBytes: 4 * 1024 * 1024,
  glbBytes: 12 * 1024 * 1024,
  maxCount: 8,
  nameMaxLength: 24,
  scaleMin: 0.4,
  scaleMax: 2.5,
  minSeparation: 0.55,
  walkSpeed: 0.85,
  pickRadiusPx: 22
});

export const NPC_MODES = Object.freeze({ WALK: 'walk', FIXED: 'fixed' });

/** 화면에 보이는 행동 이름 — 이름·행동만 표시한다(업무 상태 아님). */
export const NPC_ACTIONS = Object.freeze({
  WALK: '산책 중',
  PAUSE: '잠시 쉬는 중',
  REST: '앉아서 쉬는 중',
  LOOK: '주변을 둘러보는 중',
  IDLE: '대기 중'
});

const IMAGE_MIMES = new Set(['image/png', 'image/webp', 'image/jpeg']);
const IMAGE_EXTS = new Set(['png', 'webp', 'jpg', 'jpeg']);
const MODEL_MIMES = new Set(['model/gltf-binary', 'application/octet-stream']);

/* ============================================================
   2. 입력 검증 — 파일 · 이름 · 크기 · 이동 여부
   ============================================================ */
function extOf(name) {
  const s = String(name || '').toLowerCase();
  const i = s.lastIndexOf('.');
  return i < 0 ? '' : s.slice(i + 1);
}

/** 등록 파일의 종류를 돌려준다. 지원하지 않으면 null. */
export function detectAssetKind(file) {
  if (!file) return null;
  const name = file.name || '';
  const type = String(file.type || '').toLowerCase();
  const ext = extOf(name);
  if (type === 'model/gltf-binary' || ext === 'glb') return 'glb';
  if (IMAGE_MIMES.has(type) || (IMAGE_EXTS.has(ext) && (!type || type.startsWith('image/')))) return 'image';
  if (MODEL_MIMES.has(type) && ext === 'glb') return 'glb';
  return null;
}

/**
 * 파일 등록 가능 여부.
 * @returns {{ok:boolean, kind:'image'|'glb'|null, reason:string|null, message:string}}
 */
export function validateAssetFile(file) {
  const kind = detectAssetKind(file);
  const size = Number(file && file.size) || 0;
  if (!file || !file.name) {
    return { ok: false, kind: null, reason: 'empty', message: '파일을 선택해 주세요.' };
  }
  if (!kind) {
    return {
      ok: false,
      kind: null,
      reason: 'unsupported',
      message: 'PNG · WebP · JPG 이미지 또는 GLB 3D 모델만 등록할 수 있습니다.'
    };
  }
  if (size <= 0) {
    return { ok: false, kind, reason: 'empty', message: '빈 파일은 등록할 수 없습니다.' };
  }
  const limit = kind === 'glb' ? NPC_LIMITS.glbBytes : NPC_LIMITS.imageBytes;
  if (size > limit) {
    return {
      ok: false,
      kind,
      reason: 'too_large',
      message: `${kind === 'glb' ? 'GLB' : '이미지'} 파일은 ${Math.round(limit / (1024 * 1024))}MB 이하만 등록할 수 있습니다.`
    };
  }
  return { ok: true, kind, reason: null, message: '' };
}

/** 이름 정리 — 제어문자·앞뒤 공백 제거, 24자 제한. 빈 값은 빈 문자열. */
export function sanitizeName(value) {
  const raw = String(value == null ? '' : value)
    .replace(/[\u0000-\u001F\u007F\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const chars = Array.from(raw);
  return chars.length > NPC_LIMITS.nameMaxLength
    ? chars.slice(0, NPC_LIMITS.nameMaxLength).join('').trim()
    : raw;
}

/** 배율 — 0.4~2.5, 소수 둘째 자리. 잘못된 값은 1. */
export function clampScale(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 1;
  const clamped = Math.min(NPC_LIMITS.scaleMax, Math.max(NPC_LIMITS.scaleMin, n));
  return Math.round(clamped * 100) / 100;
}

export function normalizeMode(value) {
  return value === NPC_MODES.FIXED ? NPC_MODES.FIXED : NPC_MODES.WALK;
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n}B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)}KB`;
  return `${(n / (1024 * 1024)).toFixed(1)}MB`;
}

/** 저장 레코드 정규화 — 저장소에 들어가기 전에 항상 거치는 관문. */
export function normalizeNpcRecord(input, { now = Date.now() } = {}) {
  const record = input || {};
  const kind = record.assetType === 'glb' ? 'glb' : record.assetType === 'image' ? 'image' : null;
  return {
    id: typeof record.id === 'string' && record.id ? record.id : null,
    name: sanitizeName(record.name) || '커스텀 NPC',
    scale: clampScale(record.scale),
    mode: normalizeMode(record.mode),
    assetType: kind,
    fileName: sanitizeName(record.fileName) || '',
    fileBytes: Number(record.fileBytes) || 0,
    blob: record.blob || null,
    createdAt: Number(record.createdAt) || now,
    updatedAt: Number(record.updatedAt) || now
  };
}

/* ============================================================
   3. 저장소 — 어댑터(IndexedDB) 위의 얇은 규칙 계층
   ============================================================ */
export function createNpcId(now = Date.now(), random = Math.random) {
  return `cnpc_${now.toString(36)}_${Math.floor(random() * 1e9).toString(36)}`;
}

/**
 * @param {{list:Function, get:Function, put:Function, remove:Function}} adapter
 */
export function createNpcRepository(adapter, { now = () => Date.now(), random = Math.random, maxCount = NPC_LIMITS.maxCount } = {}) {
  if (!adapter) throw new Error('NPC storage adapter is required');

  async function list() {
    const rows = (await adapter.list()) || [];
    return rows
      .map(row => normalizeNpcRecord(row, { now: now() }))
      .filter(row => !!row.id && !!row.blob)
      .sort((a, b) => a.createdAt - b.createdAt);
  }

  async function save(input) {
    const stamp = now();
    const rows = await list();
    const existing = input && input.id ? rows.find(row => row.id === input.id) : null;
    if (!existing && rows.length >= maxCount) {
      const error = new Error('NPC_LIMIT');
      error.code = 'NPC_LIMIT';
      throw error;
    }
    if (!input || !input.blob) {
      const error = new Error('NPC_ASSET_REQUIRED');
      error.code = 'NPC_ASSET_REQUIRED';
      throw error;
    }
    const record = normalizeNpcRecord({
      ...input,
      id: existing ? existing.id : (input.id || createNpcId(stamp, random)),
      createdAt: existing ? existing.createdAt : stamp,
      updatedAt: stamp
    }, { now: stamp });
    if (!record.assetType) {
      const error = new Error('NPC_ASSET_INVALID');
      error.code = 'NPC_ASSET_INVALID';
      throw error;
    }
    await adapter.put(record);
    return record;
  }

  async function remove(id) {
    if (!id) return false;
    await adapter.remove(id);
    return true;
  }

  return { list, save, remove };
}

/* ============================================================
   4. 산책 상태기계 — 걷기 · 잠시 멈춤 · 휴식 · 다른 캐릭터 피하기
   ============================================================ */
function dist(ax, az, bx, bz) {
  return Math.hypot(ax - bx, az - bz);
}

/**
 * 걷는 NPC 하나의 상태기계. route(from,to) 는 산책로를 따라가는 점 배열을 준다.
 * `random` 을 주입하면 테스트에서 결과를 고정할 수 있다.
 */
export function createWalker({
  start = { x: 0, z: 0 },
  spots = [],
  restSpots = [],
  route = (from, to) => [to],
  random = Math.random,
  speed = NPC_LIMITS.walkSpeed,
  others = () => [],
  blocked = () => false,
  id = null
} = {}) {
  const walkSpots = (spots || []).filter(Boolean);
  const seats = (restSpots || []).filter(Boolean);
  if (!walkSpots.length && !seats.length) throw new Error('NPC_WALK_SPOTS_REQUIRED');

  const state = {
    x: start.x,
    z: start.z,
    dir: Math.PI,
    phase: 'idle',
    action: NPC_ACTIONS.IDLE,
    moving: false,
    timer: 0,
    route: [],
    idx: 0,
    spot: null,
    lastSpot: null
  };

  function chooseSpot() {
    const pool = seats.length && random() < 0.34 ? seats : (walkSpots.length ? walkSpots : seats);
    if (pool.length === 1) return pool[0];
    let pick = pool[Math.floor(random() * pool.length)];
    let guard = 0;
    while (pick && state.lastSpot && pick === state.lastSpot && guard++ < 6) {
      pick = pool[Math.floor(random() * pool.length)];
    }
    return pick || pool[0];
  }

  function beginWalk() {
    const target = chooseSpot();
    state.spot = target;
    state.lastSpot = target;
    state.route = route({ x: state.x, z: state.z }, target) || [target];
    state.idx = 0;
    state.phase = 'walk';
    state.action = NPC_ACTIONS.WALK;
    state.moving = true;
  }

  function settle() {
    state.moving = false;
    const resting = seats.indexOf(state.spot) >= 0 || random() < 0.35;
    if (resting) {
      state.phase = 'rest';
      state.action = NPC_ACTIONS.REST;
      state.timer = 5 + random() * 6;
    } else {
      state.phase = 'pause';
      state.action = random() < 0.5 ? NPC_ACTIONS.PAUSE : NPC_ACTIONS.LOOK;
      state.timer = 1.6 + random() * 2.6;
    }
  }

  function step(dt) {
    const delta = Math.min(0.2, Math.max(0, Number(dt) || 0));
    if (state.phase === 'idle') beginWalk();
    if (state.phase === 'walk') {
      let remain = Math.max(0, speed) * delta;
      let guard = 0;
      while (remain > 0 && state.idx < state.route.length && guard++ < 16) {
        const point = state.route[state.idx];
        const dx = point.x - state.x;
        const dz = point.z - state.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.06) {
          state.x = point.x;
          state.z = point.z;
          state.idx++;
          continue;
        }
        const move = Math.min(remain, d);
        state.dir = Math.atan2(dx, dz);
        let nx = state.x + (dx / d) * move;
        let nz = state.z + (dz / d) * move;
        /* 다른 캐릭터와 겹치지 않게 옆으로 비켜선다(경량 회피) */
        for (const other of others() || []) {
          if (!other || other.id === id) continue;
          const od = dist(nx, nz, other.x, other.z);
          if (od > 0 && od < NPC_LIMITS.minSeparation) {
            const push = (NPC_LIMITS.minSeparation - od) / od;
            nx += (nx - other.x) * push;
            nz += (nz - other.z) * push;
          }
        }
        /* 밀어낸 결과가 다른 캐릭터와 너무 가깝거나 건물 발자국 안이면 이번 프레임은 멈춘다(관통 방지) */
        let blockedStep = false;
        for (const other of others() || []) {
          if (!other || other.id === id) continue;
          if (dist(nx, nz, other.x, other.z) < NPC_LIMITS.minSeparation * 0.5) { blockedStep = true; break; }
        }
        if (!blockedStep && blocked(nx, nz)) blockedStep = true;
        if (!blockedStep) {
          state.x = nx;
          state.z = nz;
        }
        remain -= move;
      }
      if (state.idx >= state.route.length) settle();
    } else {
      state.timer -= delta;
      if (state.timer <= 0) beginWalk();
    }
    return {
      x: state.x,
      z: state.z,
      dir: state.dir,
      action: state.action,
      moving: state.phase === 'walk',
      phase: state.phase
    };
  }

  return {
    state,
    step,
    beginWalk,
    actionLabel: () => state.action
  };
}

/** 고정 NPC — 한 자리에서 서서 가끔 둘러본다. */
export function createFixedNpc({ spot, start, random = Math.random, id = null } = {}) {
  const base = spot || start || { x: 0, z: 0 };
  const state = { x: base.x, z: base.z, phase: 'rest', action: NPC_ACTIONS.IDLE, timer: 2 + random() * 3, dir: random() * Math.PI * 2 };
  function step(dt) {
    state.timer -= Math.min(0.2, Math.max(0, Number(dt) || 0));
    if (state.timer <= 0) {
      state.action = state.action === NPC_ACTIONS.IDLE ? NPC_ACTIONS.LOOK : NPC_ACTIONS.IDLE;
      state.timer = 4 + random() * 6;
      state.dir += (random() - 0.5) * 0.9;
    }
    return { x: state.x, z: state.z, dir: state.dir, action: state.action, moving: false, phase: 'fixed' };
  }
  return { state, step, actionLabel: () => state.action };
}

/* ============================================================
   5. 화면 좌표 판별 · 표시 문자열
   ============================================================ */
/**
 * 화면에 투영된 후보들 중 누른 곳에서 가장 가까운 NPC.
 * @param {Array<{id:string, x:number, y:number, onScreen:boolean, dist:number}>} candidates
 */
export function pickNearestNpc(candidates, px, py, radius = NPC_LIMITS.pickRadiusPx) {
  let best = null;
  for (const c of candidates || []) {
    if (!c || !c.onScreen) continue;
    const d = Math.hypot(c.x - px, c.y - py);
    if (d > radius) continue;
    if (!best || d < best.distance || (d === best.distance && c.dist < best.depth)) {
      best = { id: c.id, distance: d, depth: c.dist };
    }
  }
  return best ? best.id : null;
}

export function npcBubbleText(record, action) {
  const name = sanitizeName(record && record.name) || '커스텀 NPC';
  return { title: name, action: String(action || NPC_ACTIONS.IDLE) };
}

export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function modeLabel(mode) {
  return normalizeMode(mode) === NPC_MODES.FIXED ? '고정' : '산책';
}

export function scaleLabel(scale) {
  return `${Math.round(clampScale(scale) * 100)}%`;
}

/**
 * 설정 드로어의 NPC 목록 HTML. 값은 모두 escape 한다.
 * 썸네일 이미지 주소는 배선(custom-npc.mjs)이 data-cnpc-thumb 에 채운다.
 */
export function npcListHtml(records, { editingId = null, confirmId = null } = {}) {
  return (records || []).map(record => {
    const id = escapeHtml(record.id);
    const editing = record.id === editingId;
    const confirm = record.id === confirmId;
    return `<li class="cnpc-item${editing ? ' is-editing' : ''}" data-cnpc-id="${id}">
      <span class="cnpc-thumb" data-cnpc-thumb="${id}" aria-hidden="true"></span>
      <span class="cnpc-meta"><b>${escapeHtml(record.name)}</b><small>${escapeHtml(modeLabel(record.mode))} · ${escapeHtml(scaleLabel(record.scale))} · ${escapeHtml(formatBytes(record.fileBytes))}</small></span>
      <span class="cnpc-item-actions">
        <button type="button" class="cnpc-mini" data-cnpc-edit="${id}">수정</button>
        <button type="button" class="cnpc-mini is-danger" data-cnpc-remove="${id}"${confirm ? ' data-confirm="1"' : ''}>${confirm ? '정말 삭제' : '삭제'}</button>
      </span>
    </li>`;
  }).join('');
}
