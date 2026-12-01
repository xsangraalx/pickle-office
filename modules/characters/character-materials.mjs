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

/** 회색조 높이맵 캔버스를 노말맵으로 바꾼다(울퉁불퉁한 결이 빛을 받아 도드라지게). */
function normalFromCanvas(cv, strength = 2.0) {
  const W = cv.width;
  const H = cv.height;
  const src = cv.getContext('2d').getImageData(0, 0, W, H).data;
  const out = new ImageData(W, H);
  const dst = out.data;
  const lum = (x, y) => {
    const xx = ((x % W) + W) % W;
    const yy = ((y % H) + H) % H;
    const i = (yy * W + xx) * 4;
    return (src[i] * 0.299 + src[i + 1] * 0.587 + src[i + 2] * 0.114) / 255;
  };
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const dx = (lum(x + 1, y) - lum(x - 1, y)) * strength;
      const dy = (lum(x, y + 1) - lum(x, y - 1)) * strength;
      const nx = -dx;
      const ny = dy;                    // 캔버스 y 는 아래로 → UV v 와 뒤집힘 보정
      const len = Math.sqrt(nx * nx + ny * ny + 1);
      const i = (y * W + x) * 4;
      dst[i] = ((nx / len) * 0.5 + 0.5) * 255;
      dst[i + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      dst[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      dst[i + 3] = 255;
    }
  }
  const ncv = document.createElement('canvas');
  ncv.width = W;
  ncv.height = H;
  ncv.getContext('2d').putImageData(out, 0, 0);
  const tex = new THREE.CanvasTexture(ncv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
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
let _furBumpCv = null;
let _furNormal = null;
/**
 * 털결 — 회색조 높이맵(범프).
 * 세 층으로 겹친다: ① 굵은 솜 뭉침(실루엣 울퉁불퉁) ② 중간 결 ③ 잔 털가닥(플러시 특유의 결).
 * V2.1 — 결을 더 촘촘하고 진하게(플라스틱 매끈함 제거).
 */
export function v2FurBump() {
  if (_furBump) return _furBump;
  const S = 512;
  const { cv, ctx } = canvas2d(S, S);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, S, S);
  const rnd = v2Rand(77);

  // ① 솜 뭉침 — 큰 덩어리로 명암을 흔든다
  for (let i = 0; i < 150; i += 1) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 14 + rnd() * 52;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const up = rnd() > 0.45;
    g.addColorStop(0, up ? 'rgba(186,186,186,0.20)' : 'rgba(74,74,74,0.18)');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // ② 잔 털가닥 — 짧고 촘촘하게, 방향을 조금씩 흐트러뜨린다
  ctx.lineCap = 'round';
  for (let i = 0; i < 26000; i += 1) {
    const x = rnd() * S;
    const y = rnd() * S;
    const ang = -Math.PI / 2 + (rnd() - 0.5) * 1.5;
    const len = 1.8 + rnd() * 4.4;
    const v = 76 + rnd() * 116;
    ctx.strokeStyle = `rgba(${v | 0},${v | 0},${v | 0},0.42)`;
    ctx.lineWidth = 0.7 + rnd() * 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  // ③ 아주 잔 결 — 가까이서 보이는 보풀
  for (let i = 0; i < 6000; i += 1) {
    const x = rnd() * S;
    const y = rnd() * S;
    const v = 150 + rnd() * 90;
    ctx.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},0.30)`;
    ctx.fillRect(x, y, 1.4, 1.4);
  }
  _furBumpCv = cv;
  _furBump = toTexture(cv, { repeat: [6, 6] });
  return _furBump;
}

/** 털 노말맵 — 범프보다 훨씬 또렷한 보풀 요철 */
export function v2FurNormal() {
  if (_furNormal) return _furNormal;
  if (!_furBumpCv) v2FurBump();
  _furNormal = normalFromCanvas(_furBumpCv, 1.5);
  _furNormal.wrapS = _furNormal.wrapT = THREE.RepeatWrapping;
  return _furNormal;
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
    sheen: opt.sheen ?? 0.85,
    sheenRoughness: 0.95,
    sheenColor: new THREE.Color(sheenColor),
    specularIntensity: 0.16,          // 매끈한 플라스틱 하이라이트 제거
    normalMap: v2FurNormal(),
    normalScale: new THREE.Vector2(0.45, 0.45),
    bumpMap: v2FurBump(),
    bumpScale: opt.bump ?? 0.018,
    envMapIntensity: 0.12
  });
  _furMats.set(key, m);
  return m;
}

/* ------------------------------------------------------------
   1b. 털 실루엣 셸 — 프레넬 림 + 잔털 노이즈로 가장자리를 보푸라기처럼
   ------------------------------------------------------------
   같은 지오메트리를 살짝 키워 겹치고, 가장자리(시선과 수직인 면)에서만
   반투명 털색이 보이게 한다. 매끈한 구·원통의 '비누방울' 윤곽을 지운다.
*/
const _shellMats = new Map();
export function v2FurShellMat(color, opt = {}) {
  const key = `shell|${color}|${opt.opacity ?? 0.62}|${opt.power ?? 2.1}|${opt.strand ?? 1}`;
  if (_shellMats.has(key)) return _shellMats.get(key);
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opt.opacity ?? 0.62 },
      uPower: { value: opt.power ?? 2.1 },
      uStrand: { value: opt.strand ?? 1 }
    },
    vertexShader: /* glsl */`
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        vP = position;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uPower;
      uniform float uStrand;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;

      float hash31(vec3 p) {
        p = fract(p * 0.3183099 + vec3(0.11, 0.71, 0.37));
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float vnoise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), f.x),
              mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
              mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y), f.z);
      }

      void main() {
        vec3 n = normalize(vN);
        float f = pow(1.0 - clamp(dot(n, normalize(vV)), 0.0, 1.0), uPower);
        float n1 = vnoise(vP * 62.0) - 0.5;         // 잔털 보풀
        float n2 = vnoise(vP * 21.0 + 5.3) - 0.5;    // 굵은 솜 뭉침
        float mask = clamp(f * 1.55 + n1 * 0.62 * uStrand + n2 * 0.34, 0.0, 1.0);
        mask = smoothstep(0.20, 0.82, mask);
        float a = uOpacity * mask;
        if (a < 0.012) discard;
        float lam = 0.74 + 0.26 * clamp(dot(n, normalize(vec3(0.42, 0.66, 0.62))), 0.0, 1.0);
        gl_FragColor = vec4(uColor * lam, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    toneMapped: true
  });
  _shellMats.set(key, m);
  return m;
}

/**
 * 털 셸 전역 스위치 — 저사양/대수 라인업에서 캐릭터당 draw call 을 줄일 때 끈다.
 * (마을 통합 단계에서 LOD 판단에 쓸 수 있게 열어 둔다)
 */
export let V2_FUR_SHELL = true;
export function setFurShell(on) { V2_FUR_SHELL = !!on; }

/** mesh 위에 털 셸을 덧씌운다(같은 지오메트리, 살짝 확대). */
export function addFurShell(parent, mesh, color, opt = {}) {
  if (!mesh || !V2_FUR_SHELL) return null;
  const s = new THREE.Mesh(mesh.geometry, v2FurShellMat(color, opt));
  s.position.copy(mesh.position);
  s.rotation.copy(mesh.rotation);
  s.scale.copy(mesh.scale).multiplyScalar(opt.scale ?? 1.028);
  s.castShadow = false;
  s.receiveShadow = false;
  s.renderOrder = 1;
  s.name = `${mesh.name || 'fur'}-shell`;
  parent.add(s);
  return s;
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
  const cols = 8;
  const w = S / cols;
  for (let i = 0; i < cols; i += 1) {
    const x = i * w;
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0.00, 'rgba(52,52,52,0.92)');
    g.addColorStop(0.34, 'rgba(198,198,198,0.95)');
    g.addColorStop(0.62, 'rgba(138,138,138,0.75)');
    g.addColorStop(1.00, 'rgba(44,44,44,0.92)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, w, S);
  }
  // 골 사이 잔 결
  const rnd = v2Rand(31);
  for (let i = 0; i < 900; i += 1) {
    const v = 110 + rnd() * 90;
    ctx.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},0.22)`;
    ctx.fillRect(rnd() * S, rnd() * S, 1.5, 3);
  }
  _ribBump = toTexture(cv, { repeat: [1, 1] });
  return _ribBump;
}

/* ---------- 짜임(V 스티치) ---------- */
function stitchGrid(ctx, W, H, cw, ch, opt = {}) {
  const rnd = v2Rand(opt.seed ?? 7);
  const light = opt.light ?? 0.10;
  const dark = opt.dark ?? 0.11;
  for (let row = 0; row * ch < H + ch; row += 1) {
    const off = row % 2 ? cw / 2 : 0;
    for (let col = -1; col * cw < W + cw; col += 1) {
      const x = col * cw + off;
      const y = row * ch;
      const l = 0.55 + rnd() * 0.45;
      // 위 실 — 밝은 하이라이트
      ctx.strokeStyle = `rgba(255,255,255,${(light * l).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.1, ch * 0.20);
      ctx.beginPath();
      ctx.moveTo(x + cw * 0.5, y + ch * 0.08);
      ctx.lineTo(x + cw * 0.04, y + ch * 0.94);
      ctx.moveTo(x + cw * 0.5, y + ch * 0.08);
      ctx.lineTo(x + cw * 0.96, y + ch * 0.94);
      ctx.stroke();
      // 아래 실 — 그림자
      ctx.strokeStyle = `rgba(58,36,26,${(dark * l).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.9, ch * 0.15);
      ctx.beginPath();
      ctx.moveTo(x + cw * 0.08, y + ch * 0.99);
      ctx.lineTo(x + cw * 0.5, y + ch * 0.30);
      ctx.lineTo(x + cw * 0.92, y + ch * 0.99);
      ctx.stroke();
    }
  }
}

/* ---------- 페어아일 모티프 ---------- */

/** 눈꽃 — 6갈래, 가지가 달린 페어아일 눈송이 */
function drawSnowflake(ctx, cx, cy, R, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1.6, R * 0.26);
  for (let i = 0; i < 6; i += 1) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -R); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -R * 0.52); ctx.lineTo(R * 0.28, -R * 0.76); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -R * 0.52); ctx.lineTo(-R * 0.28, -R * 0.76); ctx.stroke();
  }
  ctx.restore();
}

/** 지그재그 경계 띠 — 페어아일 스웨터의 위·아래 테두리 */
function drawZigzag(ctx, W, y, h, color) {
  const step = h * 2.0;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-step, y + h);
  for (let x = -step; x < W + step * 2; x += step) {
    ctx.lineTo(x + step * 0.5, y);
    ctx.lineTo(x + step, y + h);
  }
  ctx.lineTo(W + step * 2, y + h * 1.0);
  ctx.closePath();
  ctx.fill();
  // 띠 아래 점선(작은 마름모)
  const d = h * 0.42;
  for (let x = 0; x < W; x += step * 0.5) {
    ctx.beginPath();
    ctx.moveTo(x + d, y - d * 2.2);
    ctx.lineTo(x + d * 2, y - d * 3.0);
    ctx.lineTo(x + d * 3, y - d * 2.2);
    ctx.lineTo(x + d * 2, y - d * 1.4);
    ctx.closePath();
    ctx.fill();
  }
}

/**
 * 사슴 — 레퍼런스 스웨터의 큼직한 페어아일 순록.
 * 벡터로 그린 뒤 짜임을 덧씌워 '뜬 그림'으로 만든다.
 */
function drawDeer(ctx, bx, by, bw, bh, color, eyeColor) {
  const X = (t) => bx + t * bw;
  const Y = (t) => by + t * bh;
  const u = Math.min(bw, bh);
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 몸통
  ctx.beginPath();
  ctx.ellipse(X(0.60), Y(0.585), bw * 0.255, bh * 0.155, 0.03, 0, Math.PI * 2);
  ctx.fill();
  // 목 (가슴에서 머리로)
  ctx.lineWidth = u * 0.135;
  ctx.beginPath();
  ctx.moveTo(X(0.44), Y(0.56));
  ctx.lineTo(X(0.29), Y(0.27));
  ctx.stroke();
  // 머리
  ctx.beginPath();
  ctx.ellipse(X(0.255), Y(0.195), bw * 0.088, bh * 0.082, -0.25, 0, Math.PI * 2);
  ctx.fill();
  // 주둥이
  ctx.beginPath();
  ctx.ellipse(X(0.160), Y(0.238), bw * 0.056, bh * 0.040, -0.18, 0, Math.PI * 2);
  ctx.fill();
  // 귀
  ctx.beginPath();
  ctx.ellipse(X(0.312), Y(0.146), bw * 0.034, bh * 0.024, 0.55, 0, Math.PI * 2);
  ctx.fill();
  // 꼬리
  ctx.beginPath();
  ctx.ellipse(X(0.845), Y(0.520), bw * 0.042, bh * 0.034, -0.55, 0, Math.PI * 2);
  ctx.fill();

  // 다리 4개 — 앞다리 2, 뒷다리 2
  ctx.lineWidth = u * 0.062;
  const legs = [[0.415, 0.66, 0.405, 0.965], [0.505, 0.66, 0.520, 0.965],
    [0.680, 0.66, 0.665, 0.965], [0.755, 0.66, 0.775, 0.965]];
  for (const [x0, y0, x1, y1] of legs) {
    ctx.beginPath();
    ctx.moveTo(X(x0), Y(y0));
    ctx.lineTo(X(x1), Y(y1));
    ctx.stroke();
  }
  // 발굽
  ctx.lineWidth = u * 0.050;
  for (const [, , x1, y1] of legs) {
    ctx.beginPath();
    ctx.moveTo(X(x1 - 0.012), Y(y1));
    ctx.lineTo(X(x1 + 0.030), Y(y1));
    ctx.stroke();
  }

  // 뿔 — 두 갈래로 뻗은 큰 가지뿔
  ctx.lineWidth = u * 0.040;
  ctx.beginPath();
  ctx.moveTo(X(0.250), Y(0.130));
  ctx.lineTo(X(0.232), Y(0.010));
  ctx.moveTo(X(0.240), Y(0.086));
  ctx.lineTo(X(0.150), Y(0.030));
  ctx.moveTo(X(0.158), Y(0.030));
  ctx.lineTo(X(0.128), Y(0.062));
  ctx.moveTo(X(0.236), Y(0.056));
  ctx.lineTo(X(0.306), Y(0.004));
  ctx.moveTo(X(0.300), Y(0.030));
  ctx.lineTo(X(0.330), Y(0.030));
  ctx.stroke();

  // 눈 — 바탕색 점
  ctx.fillStyle = eyeColor;
  ctx.beginPath();
  ctx.arc(X(0.212), Y(0.186), u * 0.015, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 하트 — 꼬미 스웨터 */
function drawHeart(ctx, cx, cy, s, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.62);
  ctx.bezierCurveTo(cx - s * 1.25, cy - s * 0.12, cx - s * 0.52, cy - s * 0.98, cx, cy - s * 0.34);
  ctx.bezierCurveTo(cx + s * 0.52, cy - s * 0.98, cx + s * 1.25, cy - s * 0.12, cx, cy + s * 0.62);
  ctx.fill();
}

/** 케이블 — 세로 꽈배기 기둥 */
function drawCable(ctx, W, H, color, count) {
  const pitch = W / count;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = pitch * 0.17;
  for (let i = 0; i < count; i += 1) {
    const cx = pitch * (i + 0.5);
    for (let y = -pitch; y < H + pitch; y += pitch * 1.15) {
      ctx.beginPath();
      ctx.moveTo(cx - pitch * 0.20, y);
      ctx.bezierCurveTo(cx + pitch * 0.22, y + pitch * 0.28, cx - pitch * 0.22, y + pitch * 0.60, cx + pitch * 0.20, y + pitch * 0.88);
      ctx.stroke();
    }
  }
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
 * 니트 재질 — 스웨터 천에 그대로 감기는 페어아일.
 * @param {object} spec { base, pattern, motif:'deer'|'heart'|'dots'|'cable'|'plain',
 *                        repeatX, seed, circ, hs, stitch, band }
 *   circ   감기는 원통의 실제 둘레(로컬 단위) — 무늬가 찌그러지지 않게 캔버스 비율을 맞춘다
 *   hs     감기는 높이(로컬)
 *   stitch 한 코의 폭(로컬) — 몸통과 소매의 짜임 밀도를 같게 유지
 *   band   'plain' 소매 등에 넣는 곁무늬 { at: 0..1, h: 0..1 }
 */
export function v2KnitMat(spec) {
  const circ = spec.circ ?? 1.42;
  const hs = spec.hs ?? 0.36;
  const aspect = circ / Math.max(0.02, hs);
  const key = `v2knit|21|${spec.base}|${spec.pattern}|${spec.motif}|${spec.repeatX ?? 5}|${spec.seed ?? 3}|${aspect.toFixed(2)}|${spec.stitch ?? 0}`;
  if (_knitMats.has(key)) return _knitMats.get(key);

  const W = 1280;
  const H = Math.round(Math.max(150, Math.min(700, W / aspect)));
  const { cv, ctx } = canvas2d(W, H);
  const rnd = v2Rand(spec.seed ?? 3);
  void rnd;

  // 코 밀도 — 둘레에 몇 코가 들어가는지
  const stitches = Math.max(18, Math.round(circ / (spec.stitch ?? 0.0145)));
  const cw = W / stitches;
  const ch = cw * 0.92;

  // 바탕
  ctx.fillStyle = spec.base;
  ctx.fillRect(0, 0, W, H);

  // 바탕 짜임
  stitchGrid(ctx, W, H, cw, ch, { seed: spec.seed ?? 3, light: 0.075, dark: 0.08 });

  // ── 무늬 ───────────────────────────────────────────
  const Y = (v) => (1 - v) * H;      // v: 0=밑단, 1=어깨
  const X = (u) => u * W;

  if (spec.motif === 'deer') {
    // 위·아래 지그재그 테두리
    drawZigzag(ctx, W, Y(0.845), H * 0.030, spec.pattern);
    drawZigzag(ctx, W, Y(0.128), H * 0.030, spec.pattern);
    // 눈꽃 줄
    const flakes = Math.max(6, Math.round((spec.repeatX ?? 5) * 2));
    for (let i = 0; i < flakes; i += 1) {
      drawSnowflake(ctx, X((i + 0.5) / flakes), Y(0.890), H * 0.022, spec.pattern);
    }
    // 사슴 밴드
    const bandTop = 0.815;
    const bandBot = 0.205;
    const dh = (bandTop - bandBot) * H;
    const dw = dh * 1.30;
    const cells = spec.repeatX ?? 5;
    const cellW = W / cells;
    for (let i = 0; i < cells; i += 1) {
      const cx = cellW * (i + 0.5);
      drawDeer(ctx, cx - dw / 2, Y(bandTop) + (dh - dh) * 0, dw, dh, spec.pattern, spec.base);
      // 사슴 사이 눈꽃·마름모
      drawSnowflake(ctx, cx - cellW * 0.5, Y(0.340), H * 0.020, spec.pattern);
      drawSnowflake(ctx, cx - cellW * 0.5, Y(0.680), H * 0.016, spec.pattern);
    }
  } else if (spec.motif === 'heart') {
    drawZigzag(ctx, W, Y(0.860), H * 0.026, spec.pattern);
    drawZigzag(ctx, W, Y(0.130), H * 0.026, spec.pattern);
    const rows = [0.320, 0.590];
    const cols = Math.max(5, Math.round((spec.repeatX ?? 5) * 1.6));
    for (let r = 0; r < rows.length; r += 1) {
      for (let i = 0; i < cols; i += 1) {
        const off = r === 1 ? 0.5 : 0;
        drawHeart(ctx, X((i + off) / cols), Y(rows[r]), H * 0.050, spec.pattern);
        if (r === 0) drawSnowflake(ctx, X((i + 0.5 + off) / cols), Y(0.455), H * 0.012, spec.pattern);
      }
    }
    // 케이블 세로 기둥 — 하트 사이를 채워 '두툼한 니트'로
    ctx.globalAlpha = 0.14;
    drawCable(ctx, W, H, spec.pattern, Math.max(6, Math.round((spec.repeatX ?? 5) * 2)));
    ctx.globalAlpha = 1;
  } else if (spec.motif === 'dots') {
    drawZigzag(ctx, W, Y(0.850), H * 0.026, spec.pattern);
    drawZigzag(ctx, W, Y(0.125), H * 0.026, spec.pattern);
    const rows = [0.300, 0.500, 0.700];
    const cols = Math.max(8, Math.round((spec.repeatX ?? 5) * 2.2));
    for (let r = 0; r < rows.length; r += 1) {
      const off = r % 2 ? 0.5 : 0;
      for (let i = 0; i < cols; i += 1) {
        drawHeart(ctx, X((i + off) / cols), Y(rows[r]), H * 0.022, spec.pattern);
      }
    }
  } else if (spec.motif === 'cable') {
    drawCable(ctx, W, H, spec.pattern, Math.max(6, Math.round((spec.repeatX ?? 5) * 2)));
  } else if (spec.motif === 'plain' && spec.band) {
    // 소매 위 얇은 곁무늬 띠
    drawZigzag(ctx, W, Y(spec.band.at), H * spec.band.h, spec.pattern);
  }

  // 무늬 위에 짜임을 한 번 더 — 그림이 아니라 '뜬' 무늬로 보이게
  stitchGrid(ctx, W, H, cw, ch, { seed: (spec.seed ?? 3) + 11, light: 0.05, dark: 0.055 });

  const map = toTexture(cv, { srgb: true, repeat: [1, 1] });

  // ── 노말맵(도톰한 짜임) — 절반 해상도로 만들어 비용을 줄인다 ──────────
  const halfW = Math.max(160, Math.round(W / 2));
  const halfH = Math.max(60, Math.round(H / 2));
  const bump = canvas2d(halfW, halfH);
  bump.ctx.fillStyle = '#808080';
  bump.ctx.fillRect(0, 0, halfW, halfH);
  stitchGrid(bump.ctx, halfW, halfH, cw / 2, ch / 2, { seed: 5, light: 0.62, dark: 0.62 });
  const normalTex = normalFromCanvas(bump.cv, 1.35);

  const m = new THREE.MeshPhysicalMaterial({
    color: 0xFFFFFF,
    map,
    roughness: 0.97,
    metalness: 0,
    sheen: 0.45,
    sheenRoughness: 0.95,
    sheenColor: new THREE.Color('#FFF3E2'),
    specularIntensity: 0.22,
    normalMap: normalTex,
    normalScale: new THREE.Vector2(1.05, 1.05),
    envMapIntensity: 0.12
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
  ctx.fillStyle = spec.rim ?? '#12202E';
  ctx.fill();

  // 홍채 — 위는 짙은 네이비, 아래로 갈수록 맑은 딥블루(수정 같은 눈)
  const g = ctx.createLinearGradient(0, c - R * 0.95, 0, c + R * 0.95);
  g.addColorStop(0, spec.irisTop ?? '#101C2E');
  g.addColorStop(0.34, spec.irisTop ?? '#101C2E');
  g.addColorStop(0.68, spec.irisBottom ?? '#35597E');
  g.addColorStop(0.90, spec.irisBottom ?? '#35597E');
  g.addColorStop(1, spec.irisTop ?? '#101C2E');
  ctx.beginPath();
  ctx.arc(c, c, R * 0.925, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();

  // 홍채 결 — 중심에서 퍼지는 가는 방사선(살짝만)
  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, R * 0.925, 0, Math.PI * 2);
  ctx.clip();
  const rnd = v2Rand(19);
  for (let i = 0; i < 78; i += 1) {
    const a = (i / 78) * Math.PI * 2 + rnd() * 0.03;
    const r0 = R * (0.30 + rnd() * 0.06);
    const r1 = R * (0.74 + rnd() * 0.12);
    ctx.strokeStyle = rnd() > 0.5 ? 'rgba(120,168,214,0.13)' : 'rgba(6,12,22,0.16)';
    ctx.lineWidth = 1.0 + rnd() * 1.6;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    ctx.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
    ctx.stroke();
  }
  ctx.restore();

  // 아래쪽 반사광(물기)
  const gl = ctx.createRadialGradient(c, c + R * 0.40, R * 0.04, c, c + R * 0.40, R * 0.60);
  gl.addColorStop(0, 'rgba(196,228,255,0.38)');
  gl.addColorStop(1, 'rgba(196,228,255,0)');
  ctx.beginPath();
  ctx.arc(c, c, R * 0.925, 0, Math.PI * 2);
  ctx.fillStyle = gl;
  ctx.fill();

  // 동공 — 크고 부드러운 가장자리
  const pg = ctx.createRadialGradient(c, c + R * 0.04, R * 0.18, c, c + R * 0.04, R * 0.50);
  pg.addColorStop(0, spec.pupil ?? 'rgba(6,10,18,0.97)');
  pg.addColorStop(0.86, spec.pupil ?? 'rgba(6,10,18,0.97)');
  pg.addColorStop(1, 'rgba(6,10,18,0)');
  ctx.beginPath();
  ctx.arc(c, c + R * 0.04, R * 0.47, 0, Math.PI * 2);
  ctx.fillStyle = pg;
  ctx.fill();

  // 하이라이트 — 큰 사각 반사창(위-왼쪽) + 작은 점(아래-오른쪽) + 미세 점
  ctx.save();
  ctx.translate(c - R * 0.33, c - R * 0.37);
  ctx.rotate(-0.35);
  const hg = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.30);
  hg.addColorStop(0, 'rgba(255,255,255,0.98)');
  hg.addColorStop(0.62, 'rgba(255,255,255,0.92)');
  hg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.ellipse(0, 0, R * 0.235, R * 0.285, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(c + R * 0.28, c + R * 0.36, R * 0.105, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(c + R * 0.40, c - R * 0.30, R * 0.045, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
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
