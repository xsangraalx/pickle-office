/**
 * Pickle AI Village — DESIGN V2 재질 · 절차적 텍스처
 * VILLAGE-CHARACTER-DESIGN-V2 | v2.0.0
 *
 * V1 의 '플라스틱 장난감' 질감을 없애기 위한 전용 도구 모음.
 *  - 털 : 매트 + sheen(벨벳/플러시 림라이트) + 미세 털결 범프. 광택 0.
 *  - 니트: 코바늘 짜임 + 페어아일(사슴·눈꽃) 패턴을 캔버스로 생성.
 *  - 눈 : 홍채 그라데이션 + 하이라이트를 텍스처로 구워 과한 반사(검은 유리구슬)를 제거.
 *  - 볼터치: 방사형 그라데이션 알파 — 딱딱한 타원 경계 없이 은은하게.
 *
 * 외부 이미지 파일 0개. 모든 텍스처는 실행 시 canvas 로 그린다(추가 비용 0원).
 * 재질/텍스처는 키로 캐시해 draw call 과 GPU 메모리를 공유한다.
 */

import * as THREE from 'three';

/* ------------------------------------------------------------
   0. 결정적 난수 — 같은 시드는 항상 같은 텍스처/배치(스크린샷 재현성)
   ------------------------------------------------------------ */
export function v2Rand(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas2d(w, h) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return { cv, ctx: cv.getContext('2d') };
}

function toTexture(cv, { srgb = false, repeat = [1, 1] } = {}) {
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------
   1. 털 텍스처 — 결(범프) 과 색 얼룩
   ------------------------------------------------------------ */
let _furBump = null;
/** 미세 털결 — 회색조 높이맵(범프). 짧은 털가닥을 방향을 조금씩 돌려 그린다. */
export function v2FurBump() {
  if (_furBump) return _furBump;
  const S = 256;
  const { cv, ctx } = canvas2d(S, S);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, S, S);
  const rnd = v2Rand(77);
  ctx.lineCap = 'round';
  for (let i = 0; i < 5200; i += 1) {
    const x = rnd() * S;
    const y = rnd() * S;
    const ang = -Math.PI / 2 + (rnd() - 0.5) * 1.1; // 대체로 아래로 흐르는 결
    const len = 2.2 + rnd() * 4.6;
    const v = 92 + rnd() * 92;
    ctx.strokeStyle = `rgba(${v | 0},${v | 0},${v | 0},0.5)`;
    ctx.lineWidth = 0.8 + rnd() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  // 큰 결(솜 뭉침) — 아주 옅게
  for (let i = 0; i < 90; i += 1) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 8 + rnd() * 26;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(160,160,160,0.16)');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  _furBump = toTexture(cv, { repeat: [3, 3] });
  return _furBump;
}

const _furMats = new Map();
/**
 * 플러시 털 재질 — roughness 1, metalness 0, sheen 으로 가장자리만 부드럽게 밝힌다.
 * V1 의 furMat(roughness .94 + bump .09) 은 하이라이트가 남아 플라스틱처럼 보였다.
 */
export function v2FurMat(color, opt = {}) {
  const sheenColor = opt.sheenColor ?? '#FFF6E9';
  const key = `v2fur|${color}|${opt.bump ?? 0.022}|${sheenColor}|${opt.sheen ?? 1}`;
  if (_furMats.has(key)) return _furMats.get(key);
  const m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color),
    roughness: 1,
    metalness: 0,
    sheen: opt.sheen ?? 1,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(sheenColor),
    bumpMap: v2FurBump(),
    bumpScale: opt.bump ?? 0.022,
    envMapIntensity: 0.25
  });
  _furMats.set(key, m);
  return m;
}

/* ------------------------------------------------------------
   2. 니트 — 짜임 + 페어아일 패턴 (캔버스)
   ------------------------------------------------------------ */
let _ribBump = null;
/** 고무단(rib) 세로 골 — 목·소매·밑단에 쓴다. */
export function v2RibBump() {
  if (_ribBump) return _ribBump;
  const S = 128;
  const { cv, ctx } = canvas2d(S, S);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, S, S);
  for (let x = 0; x < S; x += 8) {
    const g = ctx.createLinearGradient(x, 0, x + 8, 0);
    g.addColorStop(0, 'rgba(60,60,60,0.55)');
    g.addColorStop(0.45, 'rgba(150,150,150,0.5)');
    g.addColorStop(1, 'rgba(60,60,60,0.55)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 8, S);
  }
  _ribBump = toTexture(cv, { repeat: [1, 1] });
  return _ribBump;
}

/** 사슴 실루엣 — 작은 캔버스에 그리고 확대해 페어아일 특유의 각진 점묘로 만든다. */
let _deerSprite = null;
function deerSprite(color) {
  const key = `deer|${color}`;
  if (_deerSprite && _deerSprite.key === key) return _deerSprite.cv;
  const G = 22;
  const { cv, ctx } = canvas2d(G, G);
  ctx.clearRect(0, 0, G, G);
  ctx.fillStyle = color;
  const px = (x, y, w = 1, h = 1) => ctx.fillRect(Math.round(x), Math.round(y), w, h);
  // 뿔 (antler)
  px(13, 1); px(12, 2); px(14, 2); px(11, 1); px(15, 1);
  px(13, 3); px(14, 3); px(12, 3);
  px(10, 2); px(16, 2); px(9, 3); px(17, 3);
  // 머리 + 주둥이
  px(12, 4, 4, 3); px(11, 5, 1, 2); px(16, 5, 2, 1);
  // 목
  px(12, 7, 3, 2); px(11, 8, 1, 1);
  // 몸통
  px(6, 9, 9, 4); px(5, 10, 1, 3); px(15, 10, 2, 2);
  // 다리
  px(6, 13, 1, 5); px(8, 13, 1, 5); px(12, 13, 1, 5); px(14, 13, 1, 4);
  px(6, 17, 2, 1); px(12, 17, 2, 1);
  // 꼬리
  px(4, 9, 2, 1); px(4, 8, 1, 1);
  _deerSprite = { key, cv };
  return cv;
}

/** 눈꽃(작은 다이아몬드) — 페어아일 사이 장식 */
function sprinkleMotif(ctx, x, y, s, color) {
  ctx.fillStyle = color;
  const u = s / 5;
  ctx.fillRect(x + 2 * u, y, u, 5 * u);
  ctx.fillRect(x, y + 2 * u, 5 * u, u);
  ctx.fillRect(x + u, y + u, u, u);
  ctx.fillRect(x + 3 * u, y + u, u, u);
  ctx.fillRect(x + u, y + 3 * u, u, u);
  ctx.fillRect(x + 3 * u, y + 3 * u, u, u);
}

const _knitMats = new Map();

/**
 * 니트 재질.
 * @param {object} spec { base, pattern, motif:'deer'|'cable', repeatX, seed, aspect }
 *   base    바탕실 색
 *   pattern 무늬실 색
 *   motif   'deer' | 'cable'
 *   repeatX 몸통을 한 바퀴 도는 무늬 반복 수
 *   aspect  몸통 둘레 / 높이 — 캔버스에 그릴 때 무늬가 찌그러지지 않게 보정
 */
export function v2KnitMat(spec) {
  const key = `v2knit|${spec.base}|${spec.pattern}|${spec.motif}|${spec.repeatX ?? 4}|${spec.seed ?? 3}|${(spec.aspect ?? 3.6).toFixed(2)}`;
  if (_knitMats.has(key)) return _knitMats.get(key);

  const W = 512;
  const H = 512;
  const { cv, ctx } = canvas2d(W, H);
  const rnd = v2Rand(spec.seed ?? 3);
  const aspect = spec.aspect ?? 3.6;

  // 바탕
  ctx.fillStyle = spec.base;
  ctx.fillRect(0, 0, W, H);

  // 1) 짜임(V 스티치) — 한 줄씩 엇갈리게
  const cw = 8;   // 코 간격
  const ch = 7;   // 단 간격
  for (let row = 0; row * ch < H + ch; row += 1) {
    const off = row % 2 ? cw / 2 : 0;
    for (let col = -1; col * cw < W + cw; col += 1) {
      const x = col * cw + off;
      const y = row * ch;
      const l = 0.5 + rnd() * 0.5;
      ctx.strokeStyle = `rgba(255,255,255,${0.05 + 0.05 * l})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, y + ch * 0.85);
      ctx.lineTo(x + cw * 0.5, y + ch * 0.15);
      ctx.lineTo(x + cw, y + ch * 0.85);
      ctx.stroke();
      ctx.strokeStyle = `rgba(90,70,50,${0.05 + 0.05 * l})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 0.8, y + ch * 0.95);
      ctx.lineTo(x + cw * 0.5, y + ch * 0.25);
      ctx.stroke();
    }
  }

  const bandTop = H * 0.165;
  const bandBot = H * 0.520;
  const bandH = bandBot - bandTop;

  // 2) 위·아래 경계 점선
  const dotRow = (y) => {
    ctx.fillStyle = spec.pattern;
    for (let x = 0; x < W; x += 8) ctx.fillRect(x, y, 3.2, 3.2);
  };
  dotRow(bandTop - 9);
  dotRow(bandBot + 5);

  // 3) 무늬 밴드 — 원통에 감싸질 때 무늬가 찌그러지지 않도록
  //    '모델 비례' 캔버스(가로:둘레, 세로:밴드 높이)에 그린 뒤 늘여 붙인다.
  const Hb = bandH / H;                       // 텍스처 대비 밴드 높이
  const bw = 2048;
  const bh = Math.max(24, Math.round((bw * Hb) / aspect));
  const band = canvas2d(bw, bh);
  band.ctx.clearRect(0, 0, bw, bh);

  if (spec.motif === 'deer') {
    const sprite = deerSprite(spec.pattern);
    const repeats = spec.repeatX ?? 10;
    const cellW = bw / repeats;
    const deerH = bh * 0.90;
    const deerW = deerH;
    band.ctx.imageSmoothingEnabled = false;
    for (let i = 0; i < repeats; i += 1) {
      const cx = cellW * (i + 0.5);
      band.ctx.drawImage(sprite, cx - deerW / 2, (bh - deerH) * 0.5, deerW, deerH);
      sprinkleMotif(band.ctx, cx - cellW * 0.5 - 4, bh * 0.10, 9, spec.pattern);
      sprinkleMotif(band.ctx, cx - cellW * 0.5 - 4, bh * 0.74, 7, spec.pattern);
    }
  } else if (spec.motif === 'dots') {
    // 작은 마름모/하트 점무늬 — 잔잔한 페어아일
    const cols = Math.max(10, Math.round((spec.repeatX ?? 10) * 1.4));
    const pitch = bw / cols;
    for (let i = 0; i < cols; i += 1) {
      sprinkleMotif(band.ctx, pitch * (i + 0.5) - pitch * 0.18, bh * 0.16, pitch * 0.36, spec.pattern);
      sprinkleMotif(band.ctx, pitch * i - pitch * 0.18, bh * 0.62, pitch * 0.26, spec.pattern);
    }
  } else {
    const cols = Math.max(8, Math.round((spec.repeatX ?? 10) * 1.1));
    const pitch = bw / cols;
    band.ctx.lineWidth = pitch * 0.26;
    for (let i = 0; i < cols; i += 1) {
      const cx = pitch * (i + 0.5);
      band.ctx.strokeStyle = spec.pattern;
      for (let y = 4; y < bh - 4; y += 2) {
        const t = y / bh;
        const sway = Math.sin(t * Math.PI * 5 + i * 1.7) * pitch * 0.18;
        band.ctx.beginPath();
        band.ctx.moveTo(cx + sway, y);
        band.ctx.lineTo(cx - sway, y + 2);
        band.ctx.stroke();
      }
      // 하트
      const hy = bh * 0.5;
      band.ctx.fillStyle = spec.pattern;
      band.ctx.beginPath();
      band.ctx.arc(cx - pitch * 0.13, hy, pitch * 0.12, 0, Math.PI * 2);
      band.ctx.arc(cx + pitch * 0.13, hy, pitch * 0.12, 0, Math.PI * 2);
      band.ctx.fill();
      band.ctx.beginPath();
      band.ctx.moveTo(cx - pitch * 0.25, hy + pitch * 0.02);
      band.ctx.lineTo(cx, hy + pitch * 0.34);
      band.ctx.lineTo(cx + pitch * 0.25, hy + pitch * 0.02);
      band.ctx.closePath();
      band.ctx.fill();
    }
  }

  ctx.drawImage(band.cv, 0, bandTop, W, bandH);

  const map = toTexture(cv, { srgb: true, repeat: [1, 1] });
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xFFFFFF,
    map,
    roughness: 0.95,
    metalness: 0,
    sheen: 0.55,
    sheenRoughness: 0.85,
    sheenColor: new THREE.Color('#FFF3E2'),
    bumpMap: v2RibBump(),
    bumpScale: 0.012,
    envMapIntensity: 0.2
  });
  _knitMats.set(key, m);
  return m;
}

/** 고무단(rib) 단색 재질 — 목·소매·밑단 */
const _ribMats = new Map();
export function v2RibMat(color, opt = {}) {
  const key = `v2rib|${color}|${opt.rough ?? 0.96}`;
  if (_ribMats.has(key)) return _ribMats.get(key);
  const m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color),
    roughness: opt.rough ?? 0.96,
    metalness: 0,
    sheen: 0.7,
    sheenRoughness: 0.8,
    sheenColor: new THREE.Color('#FFF1E0'),
    bumpMap: v2RibBump(),
    bumpScale: 0.03,
    envMapIntensity: 0.2
  });
  _ribMats.set(key, m);
  return m;
}

/* ------------------------------------------------------------
   3. 얼굴 파츠 재질
   ------------------------------------------------------------ */
/** 코 — 가죽 느낌(광택은 아주 약하게) */
export function v2NoseMat(color = '#2A211D') {
  return v2Cached(`v2nose|${color}`, () => new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color),
    roughness: 0.42,
    metalness: 0,
    clearcoat: 0.35,
    clearcoatRoughness: 0.5,
    envMapIntensity: 0.4
  }));
}

/** 입·눈썹 선 — 무광 잉크색(광택 없는 실처럼) */
export function v2LineMat(color = '#4A342C') {
  return v2Cached(`v2line|${color}`, () => new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness: 0.75,
    metalness: 0
  }));
}

const _matBag = new Map();
function v2Cached(key, make) {
  if (!_matBag.has(key)) _matBag.set(key, make());
  return _matBag.get(key);
}

/* ------------------------------------------------------------
   4. 눈 텍스처 — 홍채 그라데이션 + 하이라이트를 구워 넣는다
   ------------------------------------------------------------ */
const _eyeTex = new Map();
/**
 * @param {object} spec { irisTop, irisBottom, pupil, rim, glow }
 * @returns {THREE.CanvasTexture}
 */
export function v2EyeTexture(spec) {
  const key = JSON.stringify(spec);
  if (_eyeTex.has(key)) return _eyeTex.get(key);
  const S = 256;
  const { cv, ctx } = canvas2d(S, S);
  const c = S / 2;
  const R = S * 0.5 - 2;

  // 바깥 테두리 — 눈꺼풀에 닿는 부드러운 어두운 선
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.fillStyle = spec.rim ?? '#2C3A45';
  ctx.fill();

  // 홍채 — 위는 짙고 아래는 맑은 색 (수정 같은 눈)
  const g = ctx.createLinearGradient(0, c - R, 0, c + R);
  g.addColorStop(0, spec.irisTop ?? '#2E4A60');
  g.addColorStop(0.42, spec.irisBottom ?? '#7FA8C4');
  g.addColorStop(0.78, spec.irisBottom ?? '#7FA8C4');
  g.addColorStop(1, spec.irisTop ?? '#2E4A60');
  ctx.beginPath();
  ctx.arc(c, c, R * 0.935, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();

  // 아래쪽 반사광(물기)
  const gl = ctx.createRadialGradient(c, c + R * 0.34, R * 0.05, c, c + R * 0.34, R * 0.62);
  gl.addColorStop(0, 'rgba(226,244,255,0.55)');
  gl.addColorStop(1, 'rgba(226,244,255,0)');
  ctx.beginPath();
  ctx.arc(c, c, R * 0.935, 0, Math.PI * 2);
  ctx.fillStyle = gl;
  ctx.fill();

  // 동공
  ctx.beginPath();
  ctx.arc(c, c + R * 0.06, R * 0.40, 0, Math.PI * 2);
  ctx.fillStyle = spec.pupil ?? 'rgba(18,24,32,0.92)';
  ctx.fill();

  // 하이라이트 2점 — 크고 또렷한 위쪽 + 작은 아래쪽
  ctx.beginPath();
  ctx.arc(c - R * 0.30, c - R * 0.34, R * 0.26, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(c + R * 0.22, c + R * 0.30, R * 0.12, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fill();
  // 작은 점
  ctx.beginPath();
  ctx.arc(c + R * 0.36, c - R * 0.40, R * 0.06, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fill();

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  _eyeTex.set(key, tex);
  return tex;
}

const _eyeMats = new Map();
export function v2EyeMat(spec) {
  const key = JSON.stringify(spec);
  if (_eyeMats.has(key)) return _eyeMats.get(key);
  const m = new THREE.MeshPhysicalMaterial({
    map: v2EyeTexture(spec),
    roughness: 0.30,
    metalness: 0,
    clearcoat: 0.6,
    clearcoatRoughness: 0.22,
    envMapIntensity: 0.55
  });
  _eyeMats.set(key, m);
  return m;
}

/* ------------------------------------------------------------
   5. 볼터치 — 방사형 그라데이션(경계 없이 은은하게)
   ------------------------------------------------------------ */
let _blushTex = null;
export function v2BlushTexture() {
  if (_blushTex) return _blushTex;
  const S = 128;
  const { cv, ctx } = canvas2d(S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.75)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  _blushTex = toTexture(cv, { srgb: true });
  return _blushTex;
}

export function v2BlushMat(color = '#F59AA6', opacity = 0.5) {
  return v2Cached(`v2blush|${color}|${opacity}`, () => new THREE.MeshBasicMaterial({
    color: new THREE.Color(color),
    map: v2BlushTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide
  }));
}

/* ------------------------------------------------------------
   6. 지오메트리 — 솜뭉치 실루엣(정점 변위) 과 곡면 눈알
   ------------------------------------------------------------ */
const _geo = new Map();

/**
 * 솜뭉치 구 — 정점을 노이즈로 밀어 완전한 구의 '비누방울' 느낌을 없앤다.
 * 큰 결(볼·이마)과 잔결을 겹쳐 털 인형 특유의 울퉁불퉁한 실루엣을 만든다.
 */
export function v2FluffySphere(r = 1, w = 40, h = 28, amp = 0.03, seed = 1) {
  const key = `fluff|${r}|${w}|${h}|${amp}|${seed}`;
  if (_geo.has(key)) return _geo.get(key);
  const g = new THREE.SphereGeometry(r, w, h);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i);
    const n = v.clone().normalize();
    const p = n.clone().multiplyScalar(r);
    const big =
      Math.sin(p.x * 7.1 + seed) * Math.sin(p.y * 5.7 + seed * 1.7) * Math.sin(p.z * 6.3 + seed * 2.3);
    const mid =
      Math.sin(p.x * 15.3 + seed * 3) * Math.sin(p.y * 13.1 + seed) * Math.sin(p.z * 14.7 + seed * 2);
    const fine = Math.sin(p.x * 33.1) * Math.sin(p.y * 29.7) * Math.sin(p.z * 31.3);
    const d = r * amp * (big * 0.75 + mid * 0.45 + fine * 0.18);
    v.addScaledVector(n, d);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  g.computeBoundingSphere();
  _geo.set(key, g);
  return g;
}

/** 라테(회전체) 프로필을 살짝 흔든다 — 몸통·팔다리의 매끈한 원통 느낌 제거 */
export function v2FluffyLathe(profile, seg = 32, amp = 0.012, seed = 1) {
  const key = `fluffL|${seg}|${amp}|${seed}|${profile.map((p) => p.join(':')).join(',')}`;
  if (_geo.has(key)) return _geo.get(key);
  const pts = profile.map(([rad, y]) => new THREE.Vector2(Math.max(0.0001, rad), y));
  const g = new THREE.LatheGeometry(pts, seg);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i);
    const rr = Math.hypot(v.x, v.z);
    if (rr < 1e-5) continue;
    const n = tmp.set(v.x / rr, 0, v.z / rr).clone();
    const d = Math.sin(v.y * 26 + seed) * Math.cos(Math.atan2(v.z, v.x) * 7 + seed) * amp
      + Math.sin(v.y * 58 + seed * 2) * amp * 0.35;
    v.x += n.x * d;
    v.z += n.z * d;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  g.computeBoundingSphere();
  _geo.set(key, g);
  return g;
}

/** 살짝 볼록한 원판 — 눈알(구슬이 아니라 눈꺼풀에 붙은 렌즈처럼) */
export function v2EyeDisc(seg = 32, bulge = 0.22) {
  const key = `eyedisc|${seg}|${bulge}`;
  if (_geo.has(key)) return _geo.get(key);
  const g = new THREE.CircleGeometry(1, seg);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const d = Math.min(1, Math.hypot(x, y));
    pos.setZ(i, bulge * (1 - d * d));
  }
  g.computeVertexNormals();
  _geo.set(key, g);
  return g;
}

/** 곡선 튜브 — 입·눈썹처럼 가는 선을 자연스럽게 */
export function v2Tube(points, radius = 0.004, seg = 24, radial = 6) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2] ?? 0)));
  return new THREE.TubeGeometry(curve, seg, radius, radial, false);
}

/** 캐시된 지오메트리 조회 (다른 모듈에서 재사용) */
export function v2Geo(key, make) {
  if (!_geo.has(key)) _geo.set(key, make());
  return _geo.get(key);
}
