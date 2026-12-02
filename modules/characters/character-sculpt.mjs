/**
 * Pickle AI Village — 유기적 스컬프팅 (SDF 기반)
 * VILLAGE-CHARACTER-DESIGN-V2.2 | v2.2.0
 *
 * 왜 도형 조합을 버렸나
 * ─────────────────────
 * 구·원통을 붙여 만든 V2/V2.1 은 접합부에 이음매가 남고, 볼·주둥이·턱이
 * '붙인 공'으로 읽혀 저가 피규어처럼 보였다. V2.2 는 캐릭터를 **하나의 연속된
 * 곡면**으로 스컬프팅한다.
 *
 *  1) 형상을 SDF(부호 거리 함수)로 정의한다 — 타원체·캡슐을 smooth-union/빼기로 섞어
 *     볼살·주둥이·턱·눈두덩이 움푹 들어간 자리가 이음매 없이 이어진다.
 *  2) 중심에서 방사 방향으로 광선을 쏘아 표면까지의 거리를 풀어(spherical height field)
 *     실제 지오메트리를 만든다. UV 가 구면 격자 그대로라 털 노말맵이 감긴다.
 *  3) 법선은 SDF 기울기로 계산한다 — 이음매·파셋 없이 매끈한 셰이딩.
 *  4) 표면에 3D 노이즈를 더해 솜뭉치 실루엣을 만든다.
 *
 * 비용 0원 · 외부 에셋 0개 · 실행 시 생성 · 결정적(같은 시드 → 같은 형상).
 */

import * as THREE from 'three';

/* ============================================================
   1. SDF 프리미티브 (모두 '내부 음수' 규약)
   ============================================================ */

export function sdSphere(x, y, z, cx, cy, cz, r) {
  const dx = x - cx; const dy = y - cy; const dz = z - cz;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
}

/** 타원체 — iq 의 근사식(표면 부근에서 정확, 광선 추적에 충분) */
export function sdEllipsoid(x, y, z, cx, cy, cz, rx, ry, rz) {
  const px = (x - cx) / rx; const py = (y - cy) / ry; const pz = (z - cz) / rz;
  const k0 = Math.sqrt(px * px + py * py + pz * pz);
  const k1 = Math.sqrt((px * px) / (rx * rx) + (py * py) / (ry * ry) + (pz * pz) / (rz * rz));
  return (k0 * (k0 - 1)) / Math.max(1e-6, k1);
}

/** 캡슐 — 팔다리처럼 축을 가진 둥근 관 */
export function sdCapsule(x, y, z, ax, ay, az, bx, by, bz, r) {
  const pax = x - ax; const pay = y - ay; const paz = z - az;
  const bax = bx - ax; const bay = by - ay; const baz = bz - az;
  const denom = bax * bax + bay * bay + baz * baz;
  let h = denom < 1e-9 ? 0 : (pax * bax + pay * bay + paz * baz) / denom;
  h = h < 0 ? 0 : (h > 1 ? 1 : h);
  const dx = pax - bax * h; const dy = pay - bay * h; const dz = paz - baz * h;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
}

/** 부드러운 합집합 — 접합부를 뭉개 이음매를 지운다(k 가 클수록 부드럽다) */
export function smin(a, b, k) {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** 부드러운 빼기(a 에서 b 를 파낸다) */
export function ssub(a, b, k) {
  if (k <= 0) return Math.max(a, -b);
  const h = Math.max(0, k - Math.abs(a + b)) / k;
  return Math.max(a, -b) + h * h * k * 0.25;
}

/* ============================================================
   2. 값 노이즈 — 결정적, 셰이더와 같은 결
   ============================================================ */
function hash3(ix, iy, iz, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(iz, 1274126177) ^ Math.imul(seed, 2654435761);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function noise3(x, y, z, seed = 0) {
  const ix = Math.floor(x); const iy = Math.floor(y); const iz = Math.floor(z);
  const fx = x - ix; const fy = y - iy; const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx); const uy = fy * fy * (3 - 2 * fy); const uz = fz * fz * (3 - 2 * fz);
  const c000 = hash3(ix, iy, iz, seed); const c100 = hash3(ix + 1, iy, iz, seed);
  const c010 = hash3(ix, iy + 1, iz, seed); const c110 = hash3(ix + 1, iy + 1, iz, seed);
  const c001 = hash3(ix, iy, iz + 1, seed); const c101 = hash3(ix + 1, iy, iz + 1, seed);
  const c011 = hash3(ix, iy + 1, iz + 1, seed); const c111 = hash3(ix + 1, iy + 1, iz + 1, seed);
  const x00 = c000 + (c100 - c000) * ux; const x10 = c010 + (c110 - c010) * ux;
  const x01 = c001 + (c101 - c001) * ux; const x11 = c011 + (c111 - c011) * ux;
  const y0 = x00 + (x10 - x00) * uy; const y1 = x01 + (x11 - x01) * uy;
  return y0 + (y1 - y0) * uz;
}

/** 여러 옥타브 — 큰 솜뭉침 + 잔 결 */
function fbm3(x, y, z, seed, oct = 3) {
  let sum = 0; let amp = 1; let norm = 0; let f = 1;
  for (let i = 0; i < oct; i += 1) {
    sum += (noise3(x * f, y * f, z * f, seed + i * 37) - 0.5) * amp;
    norm += amp;
    amp *= 0.52;
    f *= 2.13;
  }
  return sum / norm;
}

/* ============================================================
   3. 방사 스컬프팅 — SDF → 실제 메시
   ============================================================ */

const _cache = new Map();

/**
 * 중심에서 방사 방향으로 표면까지 거리를 풀어 구면 격자 메시를 만든다.
 *
 * @param {object} o
 *   sdf      (x,y,z)=>number  내부 음수
 *   center   [x,y,z]          광선의 원점(형상 안쪽)
 *   rMax     광선 최대 거리
 *   seg/rings 구면 격자 해상도
 *   fur      { amp, freq, seed } 솜뭉치 변위
 *   key      캐시 키
 * @returns {THREE.BufferGeometry}  구면 UV · SDF 기울기 법선
 */
export function sculpt(o) {
  if (o.key && _cache.has(o.key)) return _cache.get(o.key);
  const seg = o.seg ?? 128;
  const rings = o.rings ?? 88;
  const center = o.center ?? [0, 0, 0];
  const rMax = o.rMax ?? 1;
  const rMin = o.rMin ?? 0.004;
  const steps = o.steps ?? 56;
  const sdf = o.sdf;
  const fur = o.fur ?? null;

  const g = new THREE.SphereGeometry(1, seg, rings);
  const pos = g.attributes.position;
  const nrm = g.attributes.normal;
  const uvs = g.attributes.uv;
  const count = pos.count;

  const px = new Float32Array(count);
  const py = new Float32Array(count);
  const pz = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    let dx = pos.getX(i); let dy = pos.getY(i); let dz = pos.getZ(i);
    const dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    dx /= dl; dy /= dl; dz /= dl;

    // ① 표면까지 거리 — 바깥으로 나가며 부호가 바뀌는 지점을 찾는다
    let r0 = rMin; let d0 = sdf(center[0] + dx * r0, center[1] + dy * r0, center[2] + dz * r0);
    let hit = -1;
    if (d0 > 0) {
      hit = rMin;
    } else {
      const step = (rMax - rMin) / steps;
      let prev = r0; let prevD = d0;
      for (let s = 1; s <= steps; s += 1) {
        const r = rMin + step * s;
        const d = sdf(center[0] + dx * r, center[1] + dy * r, center[2] + dz * r);
        if (d > 0) {
          // ② 이분법으로 6회 정밀화
          let lo = prev; let hi = r;
          for (let k = 0; k < 7; k += 1) {
            const mid = (lo + hi) * 0.5;
            const dm = sdf(center[0] + dx * mid, center[1] + dy * mid, center[2] + dz * mid);
            if (dm > 0) hi = mid; else lo = mid;
          }
          hit = (lo + hi) * 0.5;
          break;
        }
        prev = r; prevD = d;
      }
      void prevD;
    }
    if (hit < 0) hit = rMax;                 // 폐곡면이 아닌 방향 — 안전한 기본값

    // ③ 곱슬 변위 — 푸들 털의 '동글동글한 컬' (격자형 덩어리)
    if (fur && fur.curl) {
      const c = fur.curl;
      const pxc0 = center[0] + dx * hit; const pyc0 = center[1] + dy * hit; const pzc0 = center[2] + dz * hit;
      const mask = fur.mask ? fur.mask(pxc0, pyc0, pzc0) : 1;
      const pxc = center[0] + dx * hit; const pyc = center[1] + dy * hit; const pzc = center[2] + dz * hit;
      const f = c.freq ?? 26;
      const cell = Math.cos(pxc * f) * Math.cos(pyc * f) * Math.cos(pzc * f);
      const cell2 = Math.cos(pxc * f * 1.63 + 1.7) * Math.cos(pyc * f * 1.63) * Math.cos(pzc * f * 1.63 + 0.9);
      hit += c.amp * mask * (Math.pow(Math.max(0, cell), 0.75) * 0.78 + Math.pow(Math.max(0, cell2), 0.75) * 0.42);
    }
    // ④ 솜뭉치 변위 — 큰 결 + 잔 결
    if (fur && fur.amp) {
      const fq = fur.freq ?? 9;
      const sd = fur.seed ?? 1;
      const n = fbm3(dx * fq, dy * fq, dz * fq, sd, 3);
      const n2 = noise3(dx * fq * 3.7, dy * fq * 3.7, dz * fq * 3.7, sd + 11) - 0.5;
      hit += fur.amp * (n * 1.7 + n2 * 0.55);
    }

    px[i] = center[0] + dx * hit;
    py[i] = center[1] + dy * hit;
    pz[i] = center[2] + dz * hit;
  }

  // ④ 법선 — 변위(곱슬·솜)까지 반영한 격자 법선. SDF 기울기만 쓰면 변위가 셰이딩에 안 보인다.
  const eps = o.eps ?? 0.0022;
  const nx = new Float32Array(count);
  const ny = new Float32Array(count);
  const nz = new Float32Array(count);
  const W = seg + 1;
  const sample = (iy, ix) => {
    const yy = Math.max(0, Math.min(rings, iy));
    const xx = ((ix % seg) + seg) % seg;
    return yy * W + xx;
  };
  for (let i = 0; i < count; i += 1) {
    pos.setXYZ(i, px[i], py[i], pz[i]);
    const iy = Math.floor(i / W);
    const ix = i % W;
    const iL = sample(iy, ix - 1); const iR = sample(iy, ix + 1);
    const iD = sample(iy - 1, ix); const iU = sample(iy + 1, ix);
    // u 방향 / v 방향 접선
    const ux = px[iR] - px[iL]; const uy = py[iR] - py[iL]; const uz = pz[iR] - pz[iL];
    const vx = px[iU] - px[iD]; const vy = py[iU] - py[iD]; const vz = pz[iU] - pz[iD];
    let gx2 = uy * vz - uz * vy;
    let gy2 = uz * vx - ux * vz;
    let gz2 = ux * vy - uy * vx;
    let l2 = Math.sqrt(gx2 * gx2 + gy2 * gy2 + gz2 * gz2);
    if (l2 < 1e-9) {
      // 극점 — SDF 기울기로 대체
      const x = px[i]; const y = py[i]; const z = pz[i];
      gx2 = sdf(x + eps, y, z) - sdf(x - eps, y, z);
      gy2 = sdf(x, y + eps, z) - sdf(x, y - eps, z);
      gz2 = sdf(x, y, z + eps) - sdf(x, y, z - eps);
      l2 = Math.sqrt(gx2 * gx2 + gy2 * gy2 + gz2 * gz2) || 1;
    }
    nx[i] = gx2 / l2; ny[i] = gy2 / l2; nz[i] = gz2 / l2;
  }
  // 바깥 방향 보정 — SDF 기울기와 반대면 뒤집는다
  for (let i = 0; i < count; i += 1) {
    const x = px[i]; const y = py[i]; const z = pz[i];
    const gx = sdf(x + eps, y, z) - sdf(x - eps, y, z);
    const gy = sdf(x, y + eps, z) - sdf(x, y - eps, z);
    const gz = sdf(x, y, z + eps) - sdf(x, y, z - eps);
    if (nx[i] * gx + ny[i] * gy + nz[i] * gz < 0) {
      nx[i] = -nx[i]; ny[i] = -ny[i]; nz[i] = -nz[i];
    }
  }
  nrm.array.set(nx, 0); // placeholder, 아래에서 다시 채운다
  for (let i = 0; i < count; i += 1) {
    nrm.setXYZ(i, nx[i], ny[i], nz[i]);
  }
  void uvs;
  pos.needsUpdate = true;
  nrm.needsUpdate = true;
  g.computeBoundingSphere();
  if (o.key) _cache.set(o.key, g);
  return g;
}

/* ============================================================
   4. 병합 — 재질이 같은 정적 파츠를 메시 하나로
   ============================================================ */
export function mergeGeos(items) {
  let total = 0;
  const prepared = items.map((it) => {
    const g = it.geo.clone();
    if (it.matrix) g.applyMatrix4(it.matrix);
    if (!g.attributes.uv) {
      const n = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    }
    total += g.attributes.position.count;
    return g;
  });
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  let off = 0;
  for (const g of prepared) {
    const p = g.attributes.position; const n = g.attributes.normal; const u = g.attributes.uv;
    pos.set(p.array, off * 3);
    if (n) nor.set(n.array, off * 3);
    if (u) uv.set(u.array, off * 2);
    off += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

/** 표면 위의 점을 광선으로 찾는다 — 눈·입 부착 위치 계산용 */
export function surfaceAlong(sdf, center, dir, rMax = 1.2, steps = 64) {
  let dx = dir[0]; let dy = dir[1]; let dz = dir[2];
  const dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
  dx /= dl; dy /= dl; dz /= dl;
  let prev = 0.002;
  for (let s = 1; s <= steps; s += 1) {
    const r = 0.002 + ((rMax - 0.002) * s) / steps;
    const d = sdf(center[0] + dx * r, center[1] + dy * r, center[2] + dz * r);
    if (d > 0) {
      let lo = prev; let hi = r;
      for (let k = 0; k < 8; k += 1) {
        const mid = (lo + hi) * 0.5;
        const dm = sdf(center[0] + dx * mid, center[1] + dy * mid, center[2] + dz * mid);
        if (dm > 0) hi = mid; else lo = mid;
      }
      return [(lo + hi) * 0.5, dx, dy, dz];
    }
    prev = r;
  }
  return [rMax, dx, dy, dz];
}

/** SDF 기울기 = 표면 법선 */
export function normalAt(sdf, x, y, z, eps = 0.0022) {
  const gx = sdf(x + eps, y, z) - sdf(x - eps, y, z);
  const gy = sdf(x, y + eps, z) - sdf(x, y - eps, z);
  const gz = sdf(x, y, z + eps) - sdf(x, y, z - eps);
  const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
  return [gx / l, gy / l, gz / l];
}
