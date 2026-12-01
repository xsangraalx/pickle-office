/**
 * Pickle AI Village — Character Kit
 * VILLAGE-CHARACTER-DESIGN | v1.0.0
 *
 * 6종 캐릭터를 절차적으로 만드는 공용 도구 모음.
 * - 외부 모델/텍스처 파일 없이 Three.js r161 기본 지오메트리만 사용한다(추가 비용 0원, 라이선스 이슈 없음).
 * - 표정·의상·소품이 같은 얼굴/사지 리그를 공유하도록 계약을 고정한다.
 *
 * 좌표 규약: 캐릭터는 +Z(정면)를 바라보고, y=0 이 바닥이다. 단위는 대략 1 = 1m(키 1.5 내외).
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* ------------------------------------------------------------
   0. 색
   ------------------------------------------------------------ */
export const C = (hex) => new THREE.Color(hex);

/** hex 를 밝기 배율만큼 조정한 새 색 */
export function shade(hex, k) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l * k)));
  return c;
}

export function mix(a, b, t) {
  return new THREE.Color(a).lerp(new THREE.Color(b), t);
}

/* ------------------------------------------------------------
   1. 절차적 텍스처 — 털/천의 결 (외부 이미지 없이 canvas 로 생성)
   ------------------------------------------------------------ */
let _plush = null;
let _weave = null;

function canvasTexture(draw, size = 256) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/** 털(니트/플러시) 요철 — 범프 전용 그레이스케일 */
export function plushBump() {
  if (_plush) return _plush;
  _plush = canvasTexture((ctx, s) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i += 1) {
      const x = Math.random() * s;
      const y = Math.random() * s;
      const r = 1.4 + Math.random() * 2.4;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const v = 118 + Math.random() * 70;
      g.addColorStop(0, `rgba(${v},${v},${v},0.85)`);
      g.addColorStop(1, 'rgba(128,128,128,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 256);
  return _plush;
}

/** 천 결 — 아주 옅은 범프 */
export function weaveBump() {
  if (_weave) return _weave;
  _weave = canvasTexture((ctx, s) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(150,150,150,0.5)';
    ctx.lineWidth = 1;
    for (let i = 0; i < s; i += 4) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, s); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(s, i); ctx.stroke();
    }
  }, 128);
  return _weave;
}

/* ------------------------------------------------------------
   2. 재질 — 재질 인스턴스는 캐시해서 draw call 과 메모리를 줄인다.
   ------------------------------------------------------------ */
const matCache = new Map();

function cached(key, make) {
  if (!matCache.has(key)) matCache.set(key, make());
  return matCache.get(key);
}

/** 플러시 인형 털 */
export function furMat(color, opts = {}) {
  const bump = opts.bump ?? 0.09;
  return cached(`fur|${color}|${bump}|${opts.emissive ?? 0}`, () => new THREE.MeshStandardMaterial({
    color: C(color),
    roughness: 0.94,
    metalness: 0,
    bumpMap: bump > 0 ? plushBump() : null,
    bumpScale: bump,
    emissive: new THREE.Color(opts.emissive ?? 0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? 0
  }));
}

/** 의상용 천 */
export function clothMat(color, opts = {}) {
  return cached(`cloth|${color}|${opts.rough ?? 0.86}`, () => new THREE.MeshStandardMaterial({
    color: C(color),
    roughness: opts.rough ?? 0.86,
    metalness: 0,
    bumpMap: weaveBump(),
    bumpScale: 0.018
  }));
}

/** 단추·안경테 같은 작은 금속 */
export function metalMat(color = 0xD8B45A, rough = 0.35) {
  return cached(`metal|${color}|${rough}`, () => new THREE.MeshStandardMaterial({
    color: C(color), roughness: rough, metalness: 0.85
  }));
}

/** 로봇 셸 */
export function shellMat(color, opts = {}) {
  return cached(`shell|${color}|${opts.rough ?? 0.34}`, () => new THREE.MeshPhysicalMaterial({
    color: C(color),
    roughness: opts.rough ?? 0.34,
    metalness: 0.18,
    clearcoat: 0.55,
    clearcoatRoughness: 0.28
  }));
}

/** 발광(바이저·랜턴) */
export function glowMat(color, intensity = 1.6) {
  return cached(`glow|${color}|${intensity}`, () => new THREE.MeshStandardMaterial({
    color: C(color),
    emissive: C(color),
    emissiveIntensity: intensity,
    roughness: 0.4,
    metalness: 0
  }));
}

/** 눈·코처럼 매끈하고 젖은 느낌 */
export function glossyMat(color, rough = 0.18) {
  return cached(`glossy|${color}|${rough}`, () => new THREE.MeshStandardMaterial({
    color: C(color), roughness: rough, metalness: 0.05
  }));
}

/** 반투명 볼터치 */
export function blushMat(color = 0xF08A93, opacity = 0.55) {
  return cached(`blush|${color}|${opacity}`, () => new THREE.MeshStandardMaterial({
    color: C(color),
    transparent: true,
    opacity,
    roughness: 0.9,
    depthWrite: false,
    emissive: C(color),
    emissiveIntensity: 0.18
  }));
}

/* ------------------------------------------------------------
   3. 지오메트리 헬퍼
   ------------------------------------------------------------ */
const geoCache = new Map();
function cachedGeo(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}

export const sphereGeo = (r = 1, w = 24, h = 18) =>
  cachedGeo(`s|${r}|${w}|${h}`, () => new THREE.SphereGeometry(r, w, h));

export const capsuleGeo = (r = 0.1, len = 0.2, cap = 6, rad = 14) =>
  cachedGeo(`c|${r}|${len}|${cap}|${rad}`, () => new THREE.CapsuleGeometry(r, len, cap, rad));

export const cylinderGeo = (rt = 1, rb = 1, h = 1, seg = 20) =>
  cachedGeo(`cy|${rt}|${rb}|${h}|${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));

export const boxGeo = (x = 1, y = 1, z = 1) =>
  cachedGeo(`b|${x}|${y}|${z}`, () => new THREE.BoxGeometry(x, y, z));

/** 라운드 박스 — RoundedBox 없이 근사: 구를 축별로 늘린 형태 + 모서리 */
export const torusGeo = (r = 1, tube = 0.1, arc = Math.PI * 2, rad = 8, tub = 24) =>
  cachedGeo(`t|${r}|${tube}|${arc}|${rad}|${tub}`, () => new THREE.TorusGeometry(r, tube, rad, tub, arc));

export const coneGeo = (r = 0.2, h = 0.4, seg = 16) =>
  cachedGeo(`co|${r}|${h}|${seg}`, () => new THREE.ConeGeometry(r, h, seg));

/** 프로필(Lathe) 로 만든 몸통 — [[반지름, 높이], ...] 오름차순 */
export function latheGeo(profile, seg = 28) {
  const key = `l|${seg}|${profile.map((p) => p.join(':')).join(',')}`;
  return cachedGeo(key, () => {
    const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y));
    return new THREE.LatheGeometry(pts, seg);
  });
}

/** 평평하게 눌린 구 — 볼·귀·덮개 등에 쓴다 */
export function squashed(geo, sx, sy, sz) {
  const g = geo.clone();
  g.scale(sx, sy, sz);
  return g;
}

/* ------------------------------------------------------------
   4. 배치 도우미
   ------------------------------------------------------------ */
export function add(parent, geo, mat, opt = {}) {
  const m = new THREE.Mesh(geo, mat);
  if (opt.pos) m.position.set(opt.pos[0], opt.pos[1], opt.pos[2]);
  if (opt.rot) m.rotation.set(opt.rot[0], opt.rot[1], opt.rot[2]);
  if (opt.scale) m.scale.set(opt.scale[0], opt.scale[1], opt.scale[2]);
  if (opt.name) m.name = opt.name;
  m.castShadow = opt.cast !== false;
  m.receiveShadow = opt.receive === true;
  parent.add(m);
  return m;
}

/**
 * 정적 장식(얼굴·무늬·옷 장식처럼 움직이지 않는 것)을 재질별로 하나의 메시로 합친다.
 * 캐릭터 1명당 draw call 을 크게 줄이는 장치 — 모바일 예산 근거는 docs 참고.
 */
export class Batch {
  constructor() {
    this.buckets = new Map();
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._v = new THREE.Vector3();
    this._s = new THREE.Vector3();
  }

  add(geo, mat, opt = {}) {
    const key = `${mat.uuid}`;
    if (!this.buckets.has(key)) this.buckets.set(key, { mat, geos: [] });
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    this._v.set(opt.pos?.[0] ?? 0, opt.pos?.[1] ?? 0, opt.pos?.[2] ?? 0);
    this._e.set(opt.rot?.[0] ?? 0, opt.rot?.[1] ?? 0, opt.rot?.[2] ?? 0);
    this._q.setFromEuler(this._e);
    this._s.set(opt.scale?.[0] ?? 1, opt.scale?.[1] ?? 1, opt.scale?.[2] ?? 1);
    this._m.compose(this._v, this._q, this._s);
    g.applyMatrix4(this._m);
    // mergeGeometries 는 속성 집합이 같은 것만 합친다 — uv/normal 이 없는 지오메트리는 통일
    if (!g.getAttribute('uv')) {
      const count = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    for (const name of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    }
    this.buckets.get(key).geos.push(g);
    return this;
  }

  /** 합친 결과를 parent 아래에 붙인다. 반환: 생성된 mesh 배열 */
  flush(parent, castShadow = true) {
    const meshes = [];
    for (const { mat, geos } of this.buckets.values()) {
      if (!geos.length) continue;
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = false;
      parent.add(mesh);
      meshes.push(mesh);
    }
    this.buckets.clear();
    return meshes;
  }
}

/** 구 표면 위의 한 점(정면 +Z 기준) — 얼굴 부품 배치용 */
export function onSphere(r, x, y, inset = 1) {
  const zz = Math.max(0, r * r - x * x - y * y);
  return [x, y, Math.sqrt(zz) * inset];
}

/* ------------------------------------------------------------
   5. 접지 그림자 — 그림자 맵을 못 쓰는 상황(모바일 저사양)에서도 무게감을 준다
   ------------------------------------------------------------ */
let _blob = null;
export function contactShadowTexture() {
  if (_blob) return _blob;
  const s = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(60,44,32,0.55)');
  g.addColorStop(0.55, 'rgba(60,44,32,0.22)');
  g.addColorStop(1, 'rgba(60,44,32,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  _blob = new THREE.CanvasTexture(cv);
  _blob.colorSpace = THREE.SRGBColorSpace;
  return _blob;
}

export function makeContactShadow(radius = 0.6) {
  const geo = new THREE.PlaneGeometry(radius * 2.6, radius * 2.6);
  const mat = new THREE.MeshBasicMaterial({
    map: contactShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.9
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'contact-shadow';
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.006;
  mesh.renderOrder = -1;
  return mesh;
}
