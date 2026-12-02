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

  // ① 아주 옅은 솜 뭉침 — 큰 얼룩은 최소화(오렌지 껍질 방지)
  for (let i = 0; i < 70; i += 1) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 10 + rnd() * 26;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const up = rnd() > 0.5;
    g.addColorStop(0, up ? 'rgba(178,178,178,0.10)' : 'rgba(82,82,82,0.09)');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // ② 빗은 털가닥 — 한 방향으로 흐르는 짧고 가는 선
  ctx.lineCap = 'round';
  for (let i = 0; i < 22000; i += 1) {
    const x = rnd() * S;
    const y = rnd() * S;
    const ang = -Math.PI / 2 + (rnd() - 0.5) * 0.55;
    const len = 4 + rnd() * 13;
    const v = 92 + rnd() * 84;
    ctx.strokeStyle = `rgba(${v | 0},${v | 0},${v | 0},0.30)`;
    ctx.lineWidth = 0.8 + rnd() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(ang) * len * 0.5 + (rnd() - 0.5) * 2.2,
      y + Math.sin(ang) * len * 0.5,
      x + Math.cos(ang) * len, y + Math.sin(ang) * len
    );
    ctx.stroke();
  }
  // ③ 보풀 점
  for (let i = 0; i < 5200; i += 1) {
    const v = 150 + rnd() * 80;
    ctx.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},0.22)`;
    ctx.fillRect(rnd() * S, rnd() * S, 1.3, 2.4);
  }
  _furBumpCv = cv;
  _furBump = toTexture(cv, { repeat: [3.5, 3.5] });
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

const _furMaps = new Map();
/** 털 알베도 — 바탕색에 아주 옅은 색 얼룩을 섞어 '천' 느낌을 준다 */
export function v2FurMap(color) {
  if (_furMaps.has(color)) return _furMaps.get(color);
  const S = 256;
  const { cv, ctx } = canvas2d(S, S);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, S, S);
  const rnd = v2Rand(311);
  const img = ctx.getImageData(0, 0, S, S);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * 13;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n * 0.97));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n * 0.92));
  }
  ctx.putImageData(img, 0, 0);
  // 큰 얼룩 몇 개(솜 뭉침의 색 차)
  for (let i = 0; i < 26; i += 1) {
    const x = rnd() * S; const y = rnd() * S; const r = 8 + rnd() * 26;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rnd() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(120,110,96,0.05)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = toTexture(cv, { srgb: true, repeat: [3, 3] });
  _furMaps.set(color, tex);
  return tex;
}

const _furMats = new Map();
/**
 * 플러시 털 재질 — roughness 1, metalness 0.
 * V2.2: 펠트/봉제인형 질감을 위해 광택 성분을 더 눌렀다(스펙큘러 0.05, sheen 0.35).
 * V1 의 furMat(roughness .94 + bump .09) 은 하이라이트가 남아 플라스틱처럼 보였고,
 * V2.1 은 sheen 1.0 이라 넓은 광택이 비쳐 '비닐 인형' 처럼 보였다.
 */
export function v2FurMat(color, opt = {}) {
  const sheenColor = opt.sheenColor ?? '#FFF6E9';
  const key = `v2fur|22|${color}|${opt.bump ?? 0.022}|${sheenColor}|${opt.sheen ?? 0.34}|${opt.normal ?? 0.62}`;
  if (_furMats.has(key)) return _furMats.get(key);
  const m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color),
    map: opt.map === false ? null : v2FurMap(color),
    roughness: 1,
    metalness: 0,
    sheen: opt.sheen ?? 0.34,
    sheenRoughness: 1,
    sheenColor: new THREE.Color(sheenColor),
    specularIntensity: 0.05,          // 매끈한 플라스틱 하이라이트 제거
    normalMap: v2FurNormal(),
    normalScale: new THREE.Vector2(opt.normal ?? 1.15, opt.normal ?? 1.15),
    bumpMap: v2FurBump(),
    bumpScale: opt.bump ?? 0.026,
    envMapIntensity: 0.06,
    // 봉제인형 털의 은은한 산란 — 그늘에서도 회색/초록으로 죽지 않게
    emissive: new THREE.Color(opt.emissive ?? '#FFF3E6'),
    emissiveIntensity: opt.emissiveIntensity ?? 0.045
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
/**
 * V2.2 털 셸 — 반투명 유리구 방식 폐기.
 *  · 정점을 법선 방향으로 노이즈만큼 밀어 올려 실루엣 자체를 보푸라기로 만든다.
 *  · 프래그먼트는 고주파 잔털 노이즈로 alpha-test → 반투명 겹침(뿌연 후광) 없이
 *    '가닥' 단위로 끊긴 윤곽이 생긴다.
 *  · 레이어 2~3장을 조금씩 다르게 겹쳐 두께 있는 파일(fur)이 된다.
 */
export function v2FurShellMat(color, opt = {}) {
  const key = `shell22b|${color}|${opt.layer ?? 0}|${opt.len ?? 0.012}|${opt.density ?? 0.5}|${opt.power ?? 1.6}|${opt.seed ?? 3.1}|${opt.clipY ?? -99}|${opt.soft ?? 0}|${opt.opacity ?? 0}`;
  if (_shellMats.has(key)) return _shellMats.get(key);
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uLen: { value: opt.len ?? 0.012 },
      uLayer: { value: opt.layer ?? 0 },
      uDensity: { value: opt.density ?? 0.5 },
      uPower: { value: opt.power ?? 1.6 },
      uSeed: { value: opt.seed ?? 3.1 },
      uClipY: { value: opt.clipY ?? -99 },
      uEyeA: { value: new THREE.Vector3(...(opt.eyeSkip?.[0] ?? [99, 99, 99])) },
      uEyeB: { value: new THREE.Vector3(...(opt.eyeSkip?.[1] ?? [99, 99, 99])) },
      uEyeR: { value: opt.eyeSkipR ?? 0 },
      uSoft: { value: opt.soft ? 1 : 0 },
      uOpacity: { value: opt.opacity ?? 0.34 }
    },
    vertexShader: /* glsl */`
      uniform float uLen;
      uniform float uLayer;
      uniform float uSeed;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      varying float vFade;
      varying float vLocalY;
      varying vec3 vLocal;

      float h31(vec3 p) {
        p = fract(p * 0.3183099 + vec3(0.11, 0.71, 0.37));
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float vn(vec3 x) {
        vec3 i = floor(x); vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x),
                       mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x),
                       mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      void main() {
        // 가닥마다 길이가 달라야 보푸라기가 된다
        float n = vn(position * 46.0 + uSeed) * 0.65 + vn(position * 121.0 - uSeed) * 0.35;
        float lift = uLen * (0.35 + uLayer * 0.8) * (0.25 + n);
        vec3 p = position + normal * lift;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        vP = p;
        vFade = n;
        vLocalY = position.y;
        vLocal = position;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      uniform float uDensity;
      uniform float uPower;
      uniform float uLayer;
      uniform float uSeed;
      uniform float uClipY;
      uniform vec3 uEyeA;
      uniform vec3 uEyeB;
      uniform float uEyeR;
      uniform float uSoft;
      uniform float uOpacity;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      varying float vFade;
      varying float vLocalY;
      varying vec3 vLocal;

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
        if (vLocalY < uClipY) discard;
        // 눈·코 주변은 털 셸을 깔지 않는다(눈알을 덮어 반달처럼 보이던 문제)
        if (uEyeR > 0.0) {
          if (distance(vLocal, uEyeA) < uEyeR) discard;
          if (distance(vLocal, uEyeB) < uEyeR) discard;
        }
        vec3 n = normalize(vN);
        float ndv = clamp(dot(n, normalize(vV)), 0.0, 1.0);
        float rim = pow(1.0 - ndv, uPower);
        float lam = 0.66 + 0.34 * clamp(dot(n, normalize(vec3(0.34, 0.72, 0.6))), 0.0, 1.0);
        lam += rim * 0.16;
        // 소프트 층 — 가장자리에 아주 옅은 보풀 안개(투명, 정렬 부담 없음)
        if (uSoft > 0.5) {
          float a = uOpacity * pow(rim, 2.4);
          if (a < 0.01) discard;
          gl_FragColor = vec4(uColor * (lam + 0.10), a);
        } else {
          // 가닥 층 — 아주 고주파 노이즈를 문턱으로 잘라 '가닥'만 남긴다
          float strands = vnoise(vP * 560.0 + uSeed) * 0.5 + vnoise(vP * 190.0 - uSeed) * 0.5;
          float keep = rim * 1.15 + strands * 0.62 - 0.98 + uDensity * 0.10;
          if (keep < 0.0) discard;
          gl_FragColor = vec4(uColor * lam, 1.0);
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: !!opt.soft,   // 가닥 층은 alpha-test, 소프트 층만 투명
    depthWrite: !opt.soft,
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
export let V2_FUR_SHELL = 1;                 // 0=끔, 1=기본(가닥 1장), 2~3=촘촘
export function setFurShell(on) {
  if (typeof on === 'number') V2_FUR_SHELL = Math.max(0, Math.min(3, on | 0));
  else V2_FUR_SHELL = on ? 2 : 0;
}
const SHELL_LAYERS = [0, 1, 2, 3];

/** mesh 위에 털 셸을 덧씌운다 — 레이어 수만큼 가닥 껍질을 겹친다. */
export function addFurShell(parent, mesh, color, opt = {}) {
  if (!mesh || !V2_FUR_SHELL) return [];
  const layers = opt.layers ?? V2_FUR_SHELL;
  const out = [];
  // ① 소프트 보풀 — 실루엣에 스며드는 옅은 털 안개
  if (opt.soft !== false) {
    const m = v2FurShellMat(color, {
      soft: true, layer: 0, len: opt.softLen ?? 0.014, opacity: opt.softOpacity ?? 0.26,
      power: opt.softPower ?? 3.2, seed: (opt.seed ?? 3.1) + 3.7,
      clipY: opt.clipY, eyeSkip: opt.eyeSkip, eyeSkipR: opt.eyeSkipR
    });
    const s0 = new THREE.Mesh(opt.geo ?? mesh.geometry, m);
    s0.position.copy(mesh.position);
    s0.rotation.copy(mesh.rotation);
    s0.scale.copy(mesh.scale);
    s0.castShadow = false;
    s0.receiveShadow = false;
    s0.renderOrder = 3;
    s0.name = `${mesh.name || 'fur'}-fuzz`;
    parent.add(s0);
    out.push(s0);
  }
  for (let i = 0; i < Math.min(layers, SHELL_LAYERS.length); i += 1) {
    const s = new THREE.Mesh(opt.geo ?? mesh.geometry, v2FurShellMat(color, {
      layer: i,
      len: opt.len ?? 0.010,
      density: opt.density ?? 0.5,
      power: opt.power ?? 1.6,
      seed: (opt.seed ?? 3.1) + i * 7.3,
      clipY: opt.clipY,
      eyeSkip: opt.eyeSkip,
      eyeSkipR: opt.eyeSkipR,
      soft: opt.soft,
      opacity: opt.opacity
    }));
    s.position.copy(mesh.position);
    s.rotation.copy(mesh.rotation);
    s.scale.copy(mesh.scale);
    s.castShadow = false;
    s.receiveShadow = false;
    s.renderOrder = 1;
    s.name = `${mesh.name || 'fur'}-fur${i}`;
    parent.add(s);
    out.push(s);
  }
  return out;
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
 * V2.2: 다리가 길고 목이 가늘어 '라마'처럼 보이던 비율을 고쳤다.
 *   몸통은 둥글고 크게, 머리는 크게, 목은 짧고 두껍게, 다리는 짧게.
 */
function drawDeer(ctx, bx, by, bw, bh, color) {
  const X = (t) => bx + t * bw;
  const Y = (t) => by + t * bh;
  const u = Math.min(bw, bh);
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 몸통 — 둥근 덩어리
  ctx.beginPath();
  ctx.ellipse(X(0.560), Y(0.610), bw * 0.300, bh * 0.185, 0.02, 0, Math.PI * 2);
  ctx.fill();
  // 가슴 앞쪽 살
  ctx.beginPath();
  ctx.ellipse(X(0.360), Y(0.585), bw * 0.110, bh * 0.150, -0.1, 0, Math.PI * 2);
  ctx.fill();
  // 목 — 짧고 두껍게
  ctx.lineWidth = u * 0.200;
  ctx.beginPath();
  ctx.moveTo(X(0.400), Y(0.590));
  ctx.lineTo(X(0.300), Y(0.445));
  ctx.stroke();
  // 머리
  ctx.beginPath();
  ctx.ellipse(X(0.268), Y(0.390), bw * 0.100, bh * 0.098, -0.20, 0, Math.PI * 2);
  ctx.fill();
  // 주둥이
  ctx.beginPath();
  ctx.ellipse(X(0.176), Y(0.430), bw * 0.070, bh * 0.052, -0.10, 0, Math.PI * 2);
  ctx.fill();
  // 귀
  ctx.beginPath();
  ctx.ellipse(X(0.330), Y(0.330), bw * 0.042, bh * 0.030, 0.60, 0, Math.PI * 2);
  ctx.fill();
  // 꼬리
  ctx.beginPath();
  ctx.ellipse(X(0.848), Y(0.540), bw * 0.050, bh * 0.048, -0.50, 0, Math.PI * 2);
  ctx.fill();

  // 다리 4개 — 짧고 굵게
  ctx.lineWidth = u * 0.085;
  const legs = [[0.420, 0.720, 0.408, 0.945], [0.510, 0.730, 0.516, 0.945],
    [0.660, 0.730, 0.650, 0.945], [0.740, 0.720, 0.756, 0.945]];
  for (const [x0, y0, x1, y1] of legs) {
    ctx.beginPath();
    ctx.moveTo(X(x0), Y(y0));
    ctx.lineTo(X(x1), Y(y1));
    ctx.stroke();
  }
  // 발굽
  ctx.lineWidth = u * 0.070;
  for (const [, , x1, y1] of legs) {
    ctx.beginPath();
    ctx.moveTo(X(x1 - 0.008), Y(y1));
    ctx.lineTo(X(x1 + 0.040), Y(y1));
    ctx.stroke();
  }

  // 뿔 — 짧은 가지뿔
  ctx.lineWidth = u * 0.050;
  ctx.beginPath();
  ctx.moveTo(X(0.262), Y(0.300));
  ctx.lineTo(X(0.250), Y(0.205));
  ctx.moveTo(X(0.256), Y(0.252));
  ctx.lineTo(X(0.196), Y(0.214));
  ctx.moveTo(X(0.254), Y(0.240));
  ctx.lineTo(X(0.312), Y(0.198));
  ctx.stroke();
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
  stitchGrid(ctx, W, H, cw, ch, { seed: spec.seed ?? 3, light: 0.14, dark: 0.15 });

  // ── 무늬 ───────────────────────────────────────────
  const Y = (v) => (1 - v) * H;      // v: 0=밑단, 1=어깨
  const X = (u) => u * W;

  if (spec.motif === 'deer') {
    // 사슴 밴드 — 넉넉한 한 줄, 위아래로 눈꽃·지그재그 테두리
    const bandTop = 0.760;
    const bandBot = 0.300;
    const dh = (bandTop - bandBot) * H;
    const dw = dh * 0.95;
    const cells = spec.repeatX ?? 5;
    const cellW = W / cells;
    for (let i = 0; i < cells; i += 1) {
      const cx = cellW * (i + 0.5);
      drawDeer(ctx, cx - dw / 2, Y(bandTop), dw, dh, spec.pattern);
      if (i < cells) drawSnowflake(ctx, cx, Y(0.272), H * 0.020, spec.pattern);
    }
    // 위 눈꽃 띠
    const flakes = Math.max(6, Math.round((spec.repeatX ?? 5) * 1.5));
    for (let i = 0; i < flakes; i += 1) {
      drawSnowflake(ctx, X((i + 0.5) / flakes), Y(0.812), H * 0.024, spec.pattern);
    }
    drawZigzag(ctx, W, Y(0.885), H * 0.028, spec.pattern);
    drawZigzag(ctx, W, Y(0.238), H * 0.026, spec.pattern);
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
  stitchGrid(ctx, W, H, cw, ch, { seed: (spec.seed ?? 3) + 11, light: 0.09, dark: 0.10 });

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

  // 바깥 테두리 — 털에 자연스럽게 묻히도록 방사형으로 풀린다
  const rimG = ctx.createRadialGradient(c, c, R * 0.55, c, c, R);
  rimG.addColorStop(0, spec.rim ?? '#12202E');
  rimG.addColorStop(0.78, spec.rim ?? '#12202E');
  rimG.addColorStop(1, 'rgba(26,30,40,0)');
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.fillStyle = rimG;
  ctx.fill();

  // 홍채 — 위는 짙은 네이비, 아래로 갈수록 맑은 딥블루
  const g = ctx.createLinearGradient(0, c - R * 0.95, 0, c + R * 0.95);
  g.addColorStop(0, spec.irisTop ?? '#16243A');
  g.addColorStop(0.30, spec.irisTop ?? '#16243A');
  g.addColorStop(0.72, spec.irisBottom ?? '#3D6B93');
  g.addColorStop(1, spec.irisBottom ?? '#3D6B93');
  ctx.beginPath();
  ctx.arc(c, c, R * 0.90, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();

  // 홍채 결 — 중심에서 퍼지는 가는 방사선
  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, R * 0.90, 0, Math.PI * 2);
  ctx.clip();
  const rnd = v2Rand(19);
  for (let i = 0; i < 64; i += 1) {
    const a = (i / 64) * Math.PI * 2 + rnd() * 0.04;
    const r0 = R * (0.34 + rnd() * 0.05);
    const r1 = R * (0.70 + rnd() * 0.16);
    ctx.strokeStyle = rnd() > 0.5 ? 'rgba(120,168,214,0.10)' : 'rgba(6,12,22,0.12)';
    ctx.lineWidth = 1.0 + rnd() * 1.4;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    ctx.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
    ctx.stroke();
  }
  ctx.restore();

  // 아래쪽 반사광(물기)
  const gl = ctx.createRadialGradient(c, c + R * 0.42, R * 0.03, c, c + R * 0.42, R * 0.52);
  gl.addColorStop(0, 'rgba(196,228,255,0.22)');
  gl.addColorStop(1, 'rgba(196,228,255,0)');
  ctx.beginPath();
  ctx.arc(c, c, R * 0.90, 0, Math.PI * 2);
  ctx.fillStyle = gl;
  ctx.fill();

  // 동공 — 크고 부드러운 가장자리
  const pg = ctx.createRadialGradient(c, c + R * 0.03, R * 0.16, c, c + R * 0.03, R * 0.46);
  pg.addColorStop(0, spec.pupil ?? 'rgba(6,10,18,0.97)');
  pg.addColorStop(0.88, spec.pupil ?? 'rgba(6,10,18,0.97)');
  pg.addColorStop(1, 'rgba(6,10,18,0)');
  ctx.beginPath();
  ctx.arc(c, c + R * 0.03, R * 0.44, 0, Math.PI * 2);
  ctx.fillStyle = pg;
  ctx.fill();

  // 캐치라이트 — 왼쪽 위 하나(작고 또렷) + 아주 작은 점
  ctx.save();
  ctx.translate(c - R * 0.32, c - R * 0.34);
  const hg = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.17);
  hg.addColorStop(0, 'rgba(255,255,255,1)');
  hg.addColorStop(0.58, 'rgba(255,255,255,0.96)');
  hg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.ellipse(0, 0, R * 0.115, R * 0.135, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(c + R * 0.30, c + R * 0.34, R * 0.045, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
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
    roughness: 0.52,
    metalness: 0,
    sheen: 0,
    specularIntensity: 0.12,
    clearcoat: 0.10,
    clearcoatRoughness: 0.55,
    envMapIntensity: 0.18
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

/**
 * 표면에 붙는 부드러운 색면(주둥이 패치·볼터치) — 광을 받는 데칼 재질.
 * alphaMap(방사형 그라데이션)으로 경계가 사라져 붙인 티가 나지 않는다.
 */
export function v2DecalMat(color = '#FCF3E4', opacity = 0.9) {
  return v2Cached(`v2decal|${color}|${opacity}`, () => new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    alphaMap: v2BlushTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
    roughness: 1,
    metalness: 0,
    envMapIntensity: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  }));
}

/**
 * 곡면에 감기는 원판 — 평면을 그대로 붙이면 가장자리가 피부에 파묻힌다.
 * radius R 인 구면을 따라 휘어 준다.
 */
export function v2CurvedPatch(curveR = 0.30, seg = 40) {
  const key = `patch|${curveR}|${seg}`;
  if (_geo.has(key)) return _geo.get(key);
  const g = new THREE.CircleGeometry(1, seg, 0, Math.PI * 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const r2 = x * x + y * y;
    const z = Math.sqrt(Math.max(0, curveR * curveR - r2)) - curveR;
    pos.setZ(i, z);
  }
  g.computeVertexNormals();
  g.computeBoundingSphere();
  _geo.set(key, g);
  return g;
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

/**
 * 눈알 돔 — 구면 캡에 홍채 원판 텍스처를 그대로 매핑한다.
 * flat 원판과 달리 털에 반쯤 박힌 '박음 단추' 같은 구슬이 된다.
 */
export function v2EyeDome(phiMax = 1.34, seg = 30, rings = 12) {
  const key = `eyedome|${phiMax}|${seg}|${rings}`;
  if (_geo.has(key)) return _geo.get(key);
  const pos = [];
  const uv = [];
  const idx = [];
  for (let i = 0; i <= rings; i += 1) {
    const t = i / rings;
    const phi = t * phiMax;
    const sp = Math.sin(phi); const cp = Math.cos(phi);
    for (let j = 0; j <= seg; j += 1) {
      const a = (j / seg) * Math.PI * 2;
      pos.push(sp * Math.cos(a), sp * Math.sin(a), cp);
      uv.push(0.5 + 0.5 * t * Math.cos(a), 0.5 + 0.5 * t * Math.sin(a));
    }
  }
  const row = seg + 1;
  for (let i = 0; i < rings; i += 1) {
    for (let j = 0; j < seg; j += 1) {
      const a = i * row + j; const b = a + row;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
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
