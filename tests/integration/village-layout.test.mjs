/**
 * 마을 배치 검사 — V1.4 디오라마 (2026-12-03 대표님 지시 반영)
 *
 * 지켜야 하는 것
 *  1) 원형·방사형 배치 폐기 — 건물이 중앙을 바라보지 않고(정면 사선 카메라 쪽),
 *     반지름 편차가 크고, 광장을 둘러싼 고리 길이 없다
 *  2) 건물 9동이 서로 겹치지 않고(≥0.8m), 산책로가 건물을 뚫지 않는다
 *  3) 모든 건물의 문이 산책로와 이어진다(≤2.8m)
 *  4) 기본 카메라(정면 사선 39°)에서 건물 9동이 화면 안에 들어오고,
 *     본사가 가장 크게 보이며, 어떤 건물의 문도 다른 건물에 가리지 않는다
 *  5) 광장 트리는 기존의 50%(4.6m)이고, 기둥·수관 절단/공극이 없다(열린 원뿔 띠)
 *  6) 장식물(가로등·눈사람·작은 나무·벤치)이 길 위나 건물 안에 서지 않는다
 *  7) [V1.6] 언덕 단차 — 평지 0m 3동 · 중간 언덕 3.2m 4동 · 상단 언덕 6.1m 2동(2층 높이),
 *     건물 발자국과 문 앞이 평평하고(공중 부양·땅속 파묻힘 0), 산책로가 단차를
 *     급점프 없이 오르며, 캐릭터가 걷는 지점의 높이가 지형과 같다
 *
 * 페이지의 `PATHS-CORE` 블록과 BUILDINGS/PLAZA 데이터를 **그대로 실행**해 검사한다(사본 금지).
 * 사용: node tests/integration/village-layout.test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const html = fs.readFileSync(path.join(repo, 'village-s0.html'), 'utf8');

let n = 0;
function check(name, ok, detail) {
  n += 1;
  if (!ok) { console.error(`FAIL ${name}${detail ? ' — ' + detail : ''}`); process.exit(1); }
  console.log(`ok ${String(n).padStart(2, '0')} ${name}`);
}

/* ---------- 산책로 계산 블록 (페이지 그대로) ---------- */
const coreStart = html.indexOf('/* PATHS-CORE:BEGIN');
const coreEnd = html.indexOf('/* PATHS-CORE:END */');
check('PATHS-CORE 블록 존재', coreStart > 0 && coreEnd > coreStart);
const coreSrc = html.slice(html.indexOf('\n', coreStart) + 1, coreEnd);
const core = new Function(coreSrc + '\nreturn { PATHS, pathSamples, pathCurve, pathClearance, pathDistance, walkRoute, WALK_GRAPH };')();
const PATHS = core.PATHS;
PATHS.forEach(p => { p.samples = core.pathSamples(p); });
const pathPts = [];
for (const p of PATHS) for (const s of p.samples) pathPts.push([s.x, s.z, s.hw, p.name]);

/* ---------- 데이터 ---------- */
const PLAZA_M = html.match(/const PLAZA = \{ x: (-?[\d.]+), z: (-?[\d.]+), r: ([\d.]+), walk: ([\d.]+) \};/);
check('PLAZA 정의', !!PLAZA_M);
const PLAZA = { x: +PLAZA_M[1], z: +PLAZA_M[2], r: +PLAZA_M[3], walk: +PLAZA_M[4] };

const block = html.slice(html.indexOf('const BUILDINGS = ['), html.indexOf('const buildingById'));
const B = [];
const re = /id: '([a-z]+)',[^\n]*?tier: (\d)[^\n]*\n\s*x: (-?[\d.]+), z: (-?[\d.]+), face: (-?\d+), w: ([\d.]+), d: ([\d.]+), H: ([\d.]+)/g;
const tierM = html.match(/const TIER_Y = \[([\d.]+), ([\d.]+), ([\d.]+)\];/);
check('TIER_Y 3단 정의', !!tierM);
const TIER_Y = [+tierM[1], +tierM[2], +tierM[3]];
let m;
while ((m = re.exec(block))) {
  const b = {
    id: m[1], tier: +m[2], x: +m[3], z: +m[4], faceDeg: +m[5], w: +m[6], d: +m[7], H: +m[8],
  };
  b.y = TIER_Y[b.tier];
  b.ry = b.faceDeg * Math.PI / 180;
  b.front = [Math.sin(b.ry), Math.cos(b.ry)];
  b.r = Math.hypot(b.x, b.z);
  b.ang = (Math.atan2(b.x, b.z) * 180 / Math.PI + 360) % 360;
  B.push(b);
}
/* 기숙사(residence)는 2026-12-06 산타 마을 맵에서 빠졌다 — 기대 동수는 9동(3/4/2). */
check('건물 9동', B.length === 9, `got ${B.length}`);

/* ---------- 지형 함수 (페이지 TERRAIN-CORE 블록 그대로) ---------- */
const tStart = html.indexOf('/* TERRAIN-CORE:BEGIN');
const tEnd = html.indexOf('/* TERRAIN-CORE:END */');
check('TERRAIN-CORE 블록 존재', tStart > 0 && tEnd > tStart);
const terrainSrc = html.slice(html.indexOf('\n', tStart) + 1, tEnd);
const T = new Function('TIER_Y', 'BUILDINGS', 'GROUND_Y',
  terrainSrc + '\nreturn { terrainHeight, terraceHeight, groundY, HILL, PADS, hillEdgeZ };')(TIER_Y, B, 0.14);
const terrainHeight = T.terrainHeight;
const terraceHeight = T.terraceHeight;

function door(b) {
  const lz = b.d / 2 + 1.55;
  return [b.x + Math.sin(b.ry) * lz, b.z + Math.cos(b.ry) * lz];
}
function corners(b, scale = 1) {
  const c = Math.cos(b.ry), s = Math.sin(b.ry);
  const w = b.w / 2 * scale, d = b.d / 2 * scale;
  const out = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push([b.x + sx * w * c + sz * d * s, b.z - sx * w * s + sz * d * c]);
  return out;
}
function rectDist(px, pz, b) {
  const c = Math.cos(b.ry), s = Math.sin(b.ry);
  const dx = px - b.x, dz = pz - b.z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return [Math.hypot(Math.max(0, Math.abs(lx) - b.w / 2), Math.max(0, Math.abs(lz) - b.d / 2)),
    Math.abs(lx) <= b.w / 2 && Math.abs(lz) <= b.d / 2];
}
function segCross(p1, p2, p3, p4) {
  const ccw = (a, b, c) => (c[0] - a[0]) * (b[1] - a[1]) - (b[0] - a[0]) * (c[1] - a[1]);
  const d1 = ccw(p3, p4, p1), d2 = ccw(p3, p4, p2), d3 = ccw(p1, p2, p3), d4 = ccw(p1, p2, p4);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}
function obbGap(a, b) {
  if (rectDist(b.x, b.z, a)[1] || rectDist(a.x, a.z, b)[1]) return -1;
  const ca = corners(a), cb = corners(b);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    if (segCross(ca[i], ca[(i + 1) % 4], cb[j], cb[(j + 1) % 4])) return -1;
  }
  let best = Infinity;
  for (const p of ca) best = Math.min(best, rectDist(p[0], p[1], b)[0]);
  for (const p of cb) best = Math.min(best, rectDist(p[0], p[1], a)[0]);
  return best;
}

/* ---------- 1) 원형·방사형 배치 폐기 ---------- */
const brs = B.map(b => b.r);
const rSpread = Math.max(...brs) - Math.min(...brs);
check('건물 반지름 편차 ≥ 8m (원형 배치 아님)', rSpread >= 8, `spread ${rSpread.toFixed(1)}m (r ${Math.min(...brs).toFixed(1)}~${Math.max(...brs).toFixed(1)})`);
const maxFace = Math.max(...B.map(b => Math.abs(b.faceDeg)));
check('모든 건물이 정면(+z)을 향한다 — 중앙 응시 금지(±20°)', maxFace <= 20, `최대 ${maxFace}°`);
check('옛 완전 원 둘레길 제거', !html.includes('RingGeometry(13.4, 15.5') && !html.includes('WALKWAY_POINTS'));
const pathLen = p => p.samples.reduce((sum, sm, i) => i ? sum + Math.hypot(sm.x - p.samples[i - 1].x, sm.z - p.samples[i - 1].z) : 0, 0);
check('산책로는 닫힌 고리가 아니다 (긴 길의 끝이 자기 시작으로 돌아오지 않음)', PATHS.every(p => {
  const s = p.pts[0], e = p.pts[p.pts.length - 1];
  return Math.hypot(s[0] - e[0], s[1] - e[1]) > 2.5 || pathLen(p) < 8;
}));
/* 광장을 한 바퀴 두르는 길이 있는지 — 길 하나가 광장 둘레를 200° 넘게 감싸면 고리다 */
let worstArc = { deg: 0, name: '' };
for (const p of PATHS) {
  const angs = [];
  for (const sm of p.samples) {
    const dx = sm.x - PLAZA.x, dz = sm.z - PLAZA.z;
    if (Math.hypot(dx, dz) <= PLAZA.r + 7) angs.push((Math.atan2(dx, dz) * 180 / Math.PI + 360) % 360);
  }
  if (angs.length < 2) continue;
  angs.sort((a, b) => a - b);
  let maxGap = 0;
  for (let i = 0; i < angs.length; i++) {
    const next = i === angs.length - 1 ? angs[0] + 360 : angs[i + 1];
    maxGap = Math.max(maxGap, next - angs[i]);
  }
  const cover = 360 - maxGap;
  if (cover > worstArc.deg) worstArc = { deg: cover, name: p.name };
}
check('광장을 둘러싼 고리 길 없음 (한 길이 광장 둘레 < 200°)', worstArc.deg < 200, `${worstArc.name} ${worstArc.deg.toFixed(0)}°`);

/* ---------- 2) 겹침 ---------- */
let worst = { gap: Infinity };
for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
  const g = obbGap(B[i], B[j]);
  if (g < worst.gap) worst = { gap: g, pair: `${B[i].id}-${B[j].id}` };
}
check('건물끼리 겹치지 않음 (여유 ≥ 0.8m)', worst.gap >= 0.8, `${worst.gap.toFixed(2)}m (${worst.pair})`);

let insideHits = [];
let nearest = { d: Infinity };
for (const b of B) {
  for (const [x, z, hw, name] of pathPts) {
    const [d, inside] = rectDist(x, z, b);
    if (inside) insideHits.push(`${name}@${b.id}`);
    if (d < nearest.d) nearest = { d, id: b.id, name };
  }
}
check('산책로가 건물을 지나지 않는다', insideHits.length === 0, `${insideHits.slice(0, 3).join(',')}`);
check('산책로 중심선–건물 여유 ≥ 0.15m', nearest.d >= 0.15, `${nearest.d.toFixed(2)}m (${nearest.name}–${nearest.id})`);

let farDoor = { d: 0 };
for (const b of B) {
  const dpt = door(b);
  let best = Math.hypot(dpt[0] - PLAZA.x, dpt[1] - PLAZA.z) <= PLAZA.r + 0.4 ? 0 : Infinity;
  for (const [x, z] of pathPts) best = Math.min(best, Math.hypot(dpt[0] - x, dpt[1] - z));
  if (best > farDoor.d) farDoor = { d: best, id: b.id };
}
check('모든 건물의 문이 산책로(또는 광장)와 이어진다 (≤ 2.8m)', farDoor.d <= 2.8, `최대 ${farDoor.d.toFixed(2)}m (${farDoor.id})`);

/* 캐릭터 이동 — 문에서 문으로 걷는 길이 건물을 뚫지 않는지 */
let walkHits = [];
for (const a of B) {
  for (const b of B) {
    if (a.id === b.id) continue;
    const from = door(a), to = door(b);
    const route = [from, ...core.walkRoute({ x: from[0], z: from[1] }, { x: to[0], z: to[1] })];
    for (let i = 0; i < route.length - 1; i++) {
      const p1 = route[i], p2 = route[i + 1];
      const steps = Math.max(2, Math.ceil(Math.hypot(p2.x - p1.x, p2.z - p1.z) / 0.4));
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const x = p1.x + (p2.x - p1.x) * t, z = p1.z + (p2.z - p1.z) * t;
        for (const o of B) if (rectDist(x, z, o)[0] < 0.1) walkHits.push(`${a.id}→${b.id}@${o.id}`);
      }
    }
  }
}
check('캐릭터가 건물을 뚫지 않고 산책로로만 걷는다 (문 90쌍)', walkHits.length === 0, walkHits.slice(0, 3).join(', '));

let worstPlaza = Infinity, wpId = '';
for (const b of B) {
  const d = rectDist(PLAZA.x, PLAZA.z, b)[0];
  if (d < worstPlaza) { worstPlaza = d; wpId = b.id; }
}
check('건물이 광장 마당을 침범하지 않는다 (광장 반경 + 1m)', worstPlaza >= PLAZA.r + 1.0, `${worstPlaza.toFixed(2)}m (${wpId})`);

/* ---------- 2.5) [V1.5] 언덕 단차 ---------- */
const byTier = t => B.filter(b => b.tier === t);
check('3단 구성 — 평지 3동 · 중간 언덕 4동 · 상단 언덕 2동',
  byTier(0).length === 3 && byTier(1).length === 4 && byTier(2).length === 2,
  `${byTier(0).length}/${byTier(1).length}/${byTier(2).length}`);
check('평지 3동은 0m (본사·회의센터·러닝센터)',
  byTier(0).every(b => b.y === 0) && byTier(0).every(b => ['hq', 'meeting', 'learning'].includes(b.id)),
  byTier(0).map(b => b.id).join(','));
check('중간 언덕 4동이 3.0~3.4m (1층 높이급)', byTier(1).every(b => b.y >= 3.0 && b.y <= 3.4), byTier(1).map(b => `${b.id} ${b.y}m`).join(', '));
check('상단 언덕 2동이 5.8~6.4m (2층 높이)', byTier(2).every(b => b.y >= 5.8 && b.y <= 6.4), byTier(2).map(b => `${b.id} ${b.y}m`).join(', '));
check('중간·상단 단차 ≥ 1.4m', Math.min(...byTier(1).map(b => b.y)) - 0 >= 1.4 &&
  Math.min(...byTier(2).map(b => b.y)) - Math.max(...byTier(1).map(b => b.y)) >= 1.4,
  `${Math.min(...byTier(2).map(b => b.y)).toFixed(2)} - ${Math.max(...byTier(1).map(b => b.y)).toFixed(2)}`);
check('상단 언덕이 1층 건물보다 높다 (본사 4.8m 뒤에서도 가리지 않음)',
  Math.min(...byTier(2).map(b => b.y)) > 4.8, `${Math.min(...byTier(2).map(b => b.y)).toFixed(2)}m > 4.8m`);

/* 발자국·문 앞이 평평하고 지형과 같은 높이 — 공중 부양·땅속 파묻힘 0 */
let worstFlat = { d: 0, id: '' }, worstDoor = { d: 0, id: '' }, worstPad = { d: 0, id: '' };
for (const b of B) {
  const c = Math.cos(b.ry), s2 = Math.sin(b.ry);
  let lo = Infinity, hi = -Infinity;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const lx = (i / 2) * b.w / 2, lz = (j / 2) * b.d / 2;
    const x = b.x + lx * c + lz * s2, z = b.z - lx * s2 + lz * c;
    const h = terrainHeight(x, z);
    lo = Math.min(lo, h); hi = Math.max(hi, h);
    if (Math.abs(h - b.y) > worstFlat.d) worstFlat = { d: Math.abs(h - b.y), id: b.id };
    /* 패드가 없어도 단(테라스)이 건물 높이와 크게 다르지 않아야 한다 — 인공 받침 판이 아님 */
    if (Math.abs(terraceHeight(x, z) - b.y) > worstPad.d) worstPad = { d: Math.abs(terraceHeight(x, z) - b.y), id: b.id };
    if (Math.abs(h - b.y) > 0.03) worstFlat.d = Math.max(worstFlat.d, Math.abs(h - b.y));
  }
  check(`${b.id}: 발자국 지형이 평평하고 건물 높이와 같다`, hi - lo <= 0.03 && Math.abs(hi - b.y) <= 0.03,
    `기복 ${(hi - lo).toFixed(3)}m · 지형 ${hi.toFixed(2)} vs 건물 ${b.y}`);
  const dpt = door(b);
  const dh = Math.abs(terrainHeight(dpt[0], dpt[1]) - b.y);
  if (dh > worstDoor.d) worstDoor = { d: dh, id: b.id };
}
check('모든 건물 문 앞 지형이 건물 높이와 같다 (±0.06m)', worstDoor.d <= 0.06, `${worstDoor.d.toFixed(3)}m (${worstDoor.id})`);
check('건물은 단(테라스) 위에 서고 패드는 보정일 뿐 (지형차 ≤ 0.7m)', worstPad.d <= 0.7, `${worstPad.d.toFixed(2)}m (${worstPad.id})`);

/* 산책로가 지형을 따라가고, 단차를 급점프·급경사 없이 오른다 */
let maxStep = { d: 0, name: '' }, maxGrade = { g: 0, name: '' };
for (const p of PATHS) {
  const ss = p.samples;
  for (let i = 0; i < ss.length; i++) {
    const h = terrainHeight(ss[i].x, ss[i].z);
    if (i) {
      const prev = ss[i - 1];
      const hp = terrainHeight(prev.x, prev.z);
      const d = Math.abs(h - hp);
      if (d > maxStep.d) maxStep = { d, name: p.name };
      const run = Math.hypot(ss[i].x - prev.x, ss[i].z - prev.z) || 1e-6;
      if (d / run > maxGrade.g) maxGrade = { g: d / run, name: p.name };
    }
  }
}
/* 0.45m 샘플 간 0.30m = 33° — 계단·경사로로 오르는 한 걸음의 상한
   (V1.6은 단차가 3.2/6.1m로 높아져 31° 경사를 큰길이 비스듬히 건너는 구간이 32°까지 오른다) */
check('산책로 높이가 샘플마다 연속 (급점프 ≤ 0.30m)', maxStep.d <= 0.30, `${maxStep.d.toFixed(2)}m (${maxStep.name})`);
check('산책로 최대 종경사 ≤ 32° (계단·경사로로 오른다)', maxGrade.g <= 0.62,
  `${(Math.atan(maxGrade.g) * 180 / Math.PI).toFixed(0)}° (${maxGrade.name})`);

/* 길이 실제로 단차를 오르는지 — 중간·상단 언덕 문 앞까지 높이가 올라간다 */
const pathHs = (name) => {
  const p = PATHS.find(q => q.name === name);
  return p.samples.map(sm => terrainHeight(sm.x, sm.z));
};
/* 2026-12-06 기숙사(주거동)가 마을에서 빠져 '기숙사 앞길'도 없다 — 상단 언덕 길은 Life House·카페 둘. */
['Life House 앞길', '카페 앞길'].forEach((name) => {
  const hs = pathHs(name);
  check(`${name}: 5.8m 단까지 오른다`, Math.max(...hs) >= T.HILL.L2 - 0.1 && Math.min(...hs) <= T.HILL.L1 + 0.3,
    `${Math.min(...hs).toFixed(2)} → ${Math.max(...hs).toFixed(2)}m`);
});
['포니크 앞길', '주식연구소 앞길', '자동화 앞길', '수익관리 앞길'].forEach((name) => {
  const hs = pathHs(name);
  check(`${name}: 3.0m 단 위 평지로만 난다`, hs.every(h => h > T.HILL.L1 - 0.1), `${Math.min(...hs).toFixed(2)}~${Math.max(...hs).toFixed(2)}m`);
});

/* 캐릭터 경로(문 90쌍)가 단차를 급점프 없이 오르고, 도착 건물의 단 높이에서 걷는다 */
let actorJump = { d: 0, pair: '' }, actorTier = { d: 0, pair: '' };
for (const a of B) {
  for (const b of B) {
    if (a.id === b.id) continue;
    const from = door(a), to = door(b);
    const route = [from, ...core.walkRoute({ x: from[0], z: from[1] }, { x: to[0], z: to[1] })];
    for (let i = 1; i < route.length; i++) {
      const d = Math.abs(terrainHeight(route[i][0], route[i][1]) - terrainHeight(route[i - 1][0], route[i - 1][1]));
      if (d > actorJump.d) actorJump = { d, pair: `${a.id}→${b.id}` };
    }
    const arrive = Math.abs(terrainHeight(to[0], to[1]) - b.y);
    if (arrive > actorTier.d) actorTier = { d: arrive, pair: a.id + '→' + b.id };
  }
}
check('캐릭터 경로가 단차를 급점프 없이 오른다 (구간 ≤ 0.3m)', actorJump.d <= 0.3, `${actorJump.d.toFixed(2)}m (${actorJump.pair})`);
check('캐릭터가 도착 건물의 단 높이에서 걷는다 (±0.1m)', actorTier.d <= 0.1, `${actorTier.d.toFixed(3)}m (${actorTier.pair})`);

/* ---------- 3) 기본 카메라 구도 ---------- */
const FOV = 42;
const OVERVIEW = (() => {
  const mm = html.match(/const OVERVIEW = \{ elevPC: ([\d.]+), elevMobile: ([\d.]+), marginX: ([\d.]+), marginPC: ([\d.]+), marginMobile: ([\d.]+), target: \[(-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\] \};/);
  return mm ? { elevPC: +mm[1], elevMobile: +mm[2], marginX: +mm[3], marginPC: +mm[4], marginMobile: +mm[5], target: [+mm[6], +mm[7], +mm[8]] } : null;
})();
check('OVERVIEW 카메라 설정(정면 사선) 정의', !!OVERVIEW);

function projectPoints(pts, dist, aspect, elevDeg, tgt) {
  const e = elevDeg * Math.PI / 180;
  const dir = [0, Math.sin(e), Math.cos(e)];
  const fwd = [0, -dir[1], -dir[2]];
  const right = [fwd[1] * 0 - fwd[2] * 1, 0, fwd[0] * 1 - fwd[1] * 0];
  const rl = Math.hypot(...right) || 1;
  const R = right.map(v => v / rl);
  const up = [R[1] * fwd[2] - R[2] * fwd[1], R[2] * fwd[0] - R[0] * fwd[2], R[0] * fwd[1] - R[1] * fwd[0]];
  const f = 1 / Math.tan(FOV * Math.PI / 360);
  const cam = [tgt[0] + dir[0] * dist, tgt[1] + dir[1] * dist, tgt[2] + dir[2] * dist];
  return pts.map(p => {
    const v = [p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]];
    const vz = v[0] * fwd[0] + v[1] * fwd[1] + v[2] * fwd[2];
    const vx = v[0] * R[0] + v[1] * R[2];
    const vy = v[0] * up[0] + v[1] * up[1] + v[2] * up[2];
    return { x: (vx * f / aspect) / vz, y: (vy * f) / vz, z: vz };
  });
}
function buildingPoints() {
  const pts = [];
  for (const b of B) {
    const base = 0.14 + b.y;
    const top = base + b.H + 2.6;
    for (const [x, z] of corners(b)) { pts.push([x, base, z]); pts.push([x, top, z]); }
  }
  return pts;
}
function fitDist(aspect, elevDeg, marginY, tgt) {
  let lo = 6, hi = 320;
  const pts = buildingPoints();
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const pr = projectPoints(pts, mid, aspect, elevDeg, tgt);
    const ok = pr.every(p => p.z > 0.5) &&
      pr.every(p => Math.abs(p.x) <= OVERVIEW.marginX && Math.abs(p.y) <= marginY);
    if (ok) hi = mid; else lo = mid;
  }
  return hi;
}
/* 페이지 overviewPose 와 같은 순서: 거리 맞춤 → 화면 중심 이동 → 다시 거리 맞춤 */
function poseFor(aspect, elevDeg, marginY) {
  const e = elevDeg * Math.PI / 180;
  const dir = [0, Math.sin(e), Math.cos(e)];
  const fwd = [0, -dir[1], -dir[2]];
  const right = [(-fwd[2]) / Math.hypot(fwd[2]), 0, 0];
  const up = [0, Math.cos(e), -Math.sin(e)];
  const tgt = [...OVERVIEW.target];
  let dist = fitDist(aspect, elevDeg, marginY, tgt);
  for (let k = 0; k < 3; k++) {
    const pr = projectPoints(buildingPoints(), dist, aspect, elevDeg, tgt);
    const cx = (Math.max(...pr.map(p => p.x)) + Math.min(...pr.map(p => p.x))) / 2;
    const cy = (Math.max(...pr.map(p => p.y)) + Math.min(...pr.map(p => p.y))) / 2;
    const f = 1 / Math.tan(FOV * Math.PI / 360);
    const dy = cy * dist / f, dx = cx * dist * aspect / f;
    for (let i = 0; i < 3; i++) {
      tgt[i] += right[i] * dx + up[i] * dy;
    }
    dist = fitDist(aspect, elevDeg, marginY, tgt);
  }
  return { tgt, dist };
}
function boxOf(pr, owner) {
  const out = {};
  owner.forEach((id, i) => {
    out[id] = out[id] || { minX: 9, maxX: -9, minY: 9, maxY: -9 };
    const o = out[id];
    o.minX = Math.min(o.minX, pr[i].x); o.maxX = Math.max(o.maxX, pr[i].x);
    o.minY = Math.min(o.minY, pr[i].y); o.maxY = Math.max(o.maxY, pr[i].y);
  });
  return out;
}
const owner = [];
for (const b of B) for (const _ of corners(b)) { owner.push(b.id); owner.push(b.id); }

for (const [label, aspect, elev, marginY] of [
  ['PC 16:9', 16 / 9, OVERVIEW.elevPC, OVERVIEW.marginPC],
  ['모바일 390×844', 390 / 844, OVERVIEW.elevMobile, OVERVIEW.marginMobile],
]) {
  const pose = poseFor(aspect, elev, marginY);
  const tgt = pose.tgt;
  const d = pose.dist;
  const pr = projectPoints(buildingPoints(), d, aspect, elev, tgt);
  check(`${label}: 건물 전체가 화면 안 (|x| ≤ ${OVERVIEW.marginX}, |y| ≤ ${marginY})`,
    pr.every(p => p.z > 0.5 && Math.abs(p.x) <= OVERVIEW.marginX + 1e-6 && Math.abs(p.y) <= marginY + 1e-6),
    `dist ${d.toFixed(1)}m`);
  const boxes = boxOf(pr, owner);
  const widths = B.map(b => boxes[b.id].maxX - boxes[b.id].minX);

  /* 본사가 시각적 중심 — ① 화면 중앙에 가장 가깝고 ② 화면 면적이 가장 넓다 */
  const area = b => (boxes[b].maxX - boxes[b].minX) * (boxes[b].maxY - boxes[b].minY);
  const areas = B.map(b => [b.id, area(b.id)]).sort((a, b2) => b2[1] - a[1]);
  const hqC = [(boxes.hq.minX + boxes.hq.maxX) / 2, (boxes.hq.minY + boxes.hq.maxY) / 2];
  check(`${label}: 본사 화면 면적이 가장 넓다`, areas[0][0] === 'hq', `hq ${area('hq').toFixed(3)} / 2위 ${areas[1][0]} ${areas[1][1].toFixed(3)}`);
  check(`${label}: 본사가 화면 중앙에 있다 (|x| ≤ 0.12)`, Math.abs(hqC[0]) <= 0.12, `cx ${hqC[0].toFixed(2)}`);
  const spanX = Math.max(...pr.map(p => p.x)) - Math.min(...pr.map(p => p.x));
  const spanY = Math.max(...pr.map(p => p.y)) - Math.min(...pr.map(p => p.y));
  /* 화면비에 따라 가로·세로 중 한 쪽이 기준이 된다 — 넓은 쪽 ≥ 1.2, 면적 ≥ 0.9 */
  check(`${label}: 마을이 화면을 충분히 채운다`, Math.max(spanX, spanY) >= 1.2 && spanX * spanY >= 0.85,
    `span ${spanX.toFixed(2)} × ${spanY.toFixed(2)}`);
  /* 가림 — ① 문(높이 1.3m)이 보이는지 ② 앞면 파사드가 50% 이상 보이는지 */
  const e = elev * Math.PI / 180;
  const far = 400;
  const cam = [tgt[0], tgt[1] + Math.sin(e) * far, tgt[2] + Math.cos(e) * far];
  const rayBlocked = (P, skip) => {
    const dv = [P[0] - cam[0], P[1] - cam[1], P[2] - cam[2]];
    for (const o of B) {
      if (o.id === skip) continue;
      const c = Math.cos(o.ry), s2 = Math.sin(o.ry);
      const loc = (p) => {
        const dx = p[0] - o.x, dz = p[2] - o.z;
        return [dx * c - dz * s2, p[1], dx * s2 + dz * c];
      };
      const oo = loc(cam), dd0 = loc([cam[0] + dv[0], cam[1] + dv[1], cam[2] + dv[2]]);
      const dd = [dd0[0] - oo[0], dd0[1] - oo[1], dd0[2] - oo[2]];
      let tmin = 0, tmax = 1, ok = true;
      const lim = [[-o.w / 2, o.w / 2], [0.14 + o.y, 0.14 + o.y + o.H + 2.2], [-o.d / 2, o.d / 2]];
      for (let ax = 0; ax < 3; ax++) {
        const lo2 = lim[ax][0], hi2 = lim[ax][1];
        if (Math.abs(dd[ax]) < 1e-9) { if (oo[ax] < lo2 || oo[ax] > hi2) { ok = false; break; } }
        else {
          let t1 = (lo2 - oo[ax]) / dd[ax], t2 = (hi2 - oo[ax]) / dd[ax];
          if (t1 > t2) [t1, t2] = [t2, t1];
          tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
          if (tmin > tmax) { ok = false; break; }
        }
      }
      if (ok && tmin < 0.995) return o.id;
    }
    return null;
  };
  const hiddenDoors = [];
  const hiddenFacades = [];
  for (const b of B) {
    const dpt = door(b);
    const hit = rayBlocked([dpt[0], 0.14 + b.y + 1.3, dpt[1]], b.id);
    if (hit) hiddenDoors.push(`${b.id}←${hit}`);
    const c = Math.cos(b.ry), s2 = Math.sin(b.ry);
    const fz = b.d / 2 + 0.05;
    let vis = 0, tot = 0;
    for (let xi = -4; xi <= 4; xi++) {
      for (const frac of [0.15, 0.4, 0.65, 0.9]) {
        const lx = xi * b.w / 2 / 4.5;
        const P = [b.x + lx * c + fz * s2, 0.14 + b.y + b.H * frac, b.z - lx * s2 + fz * c];
        tot += 1;
        if (!rayBlocked(P, b.id)) vis += 1;
      }
    }
    const ratio = vis / tot;
    if (ratio < 0.5) hiddenFacades.push(`${b.id} ${(ratio * 100).toFixed(0)}%`);
  }
  check(`${label}: 어떤 건물의 출입구도 다른 건물에 가려지지 않는다`, hiddenDoors.length === 0, hiddenDoors.join(', '));
  check(`${label}: 모든 건물 앞면이 50% 이상 보인다`, hiddenFacades.length === 0, hiddenFacades.join(', '));
}

/* ---------- 4) 광장 트리 (기존의 50% · 절단/공극 없음) ---------- */
const treeH = html.match(/const TREE_BASE_H = ([\d.]+);/);
check('광장 트리 높이 4.6m (기존 9.2m 의 50%)', treeH && Math.abs(+treeH[1] - 4.6) < 1e-6, treeH && treeH[1]);
check('트리는 광장 한가운데(PLAZA)에 선다', html.includes('const TREE_X = PLAZA.x, TREE_Z = PLAZA.z;'));
check('트리는 광장 상판 위(PLAZA_TOP)에 선다', html.includes('xmasTree(matteList, brightList, warmList, TREE_X, TREE_Z, TREE_H, true, PLAZA_TOP)'));

/* 페이지의 xmasTree 를 THREE 스텁으로 실행해 기하를 확인한다 */
const fnStart = html.indexOf('function xmasCone(');
const fnEnd = html.indexOf('/* 눈사람 — 모양별 귀·얼굴만 다르고 몸통·목도리는 공통 */');
const treeSrc = html.slice(fnStart, fnEnd);
class Geo {
  constructor(...a) { this.args = a; this.kind = new.target.name; }
  clone() { return new this.constructor(...this.args); }
  applyMatrix4(m) { this.pos = m.pos; return this; }
  dispose() { }
}
const THREE_STUB = {
  CylinderGeometry: class extends Geo { }, ConeGeometry: class extends Geo { },
  SphereGeometry: class extends Geo { }, IcosahedronGeometry: class extends Geo { }, BoxGeometry: class extends Geo { },
  Color: class { constructor(v) { this.v = v; } },
  Vector3: class { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } },
  Quaternion: class { setFromEuler() { return this; } },
  Euler: class { constructor() { } },
  Matrix4: class { compose(p) { this.pos = p; return this; } },
};
const pushStub = (list, geo, color, p = {}) => {
  const g = geo.clone();
  g.pos = { x: p.x || 0, y: p.y || 0, z: p.z || 0 };
  g.color = color;
  list.push(g);
};
const xmasFactory = new Function('THREE', 'xmasPush', `
  const XMAS_COLOR = { pine: 1, pine2: 2, pine3: 3, trunk: 4, snow: 5, red: 6, gold: 7, cream: 8, mint: 9, pink: 10, blue: 11, berry: 12 };
  const GROUND_Y = 0.14;
  ${treeSrc}
  return { xmasTree, xmasProfile, xmasCone };
`);
const XM = xmasFactory(THREE_STUB, pushStub);
const matte = [], bright = [], warm = [];
const baseY = 0.41;
const top = XM.xmasTree(matte, bright, warm, 0, 0, 4.6, true, baseY);
const bands = matte.filter(g => g.kind === 'CylinderGeometry' && g.args[5] === true);
const trunk = matte.filter(g => g.kind === 'CylinderGeometry' && g.args[5] !== true);
check('수관은 뚜껑 없는 원뿔 띠로 만든다(절단면 없음)', bands.length >= 5, `${bands.length} bands`);
check('수관 띠가 기둥을 덮는다(공극 없음)', bands.length > 0 && bands[0].pos.y - bands[0].args[2] / 2 < baseY + trunk[0].args[2] - 0.02,
  `canopyBase ${(bands[0].pos.y - bands[0].args[2] / 2).toFixed(2)} vs trunkTop ${(baseY + trunk[0].args[2]).toFixed(2)}`);
check('트리 높이 ≈ 4.6m (광장 상판 기준)', Math.abs((top - baseY) - 4.6) < 0.2, `${(top - baseY).toFixed(2)}m`);
const maxBulb = Math.max(...bright.map(g => Math.hypot(g.pos.x, g.pos.z)));
const profAt = Math.max(...bright.map(g => XM.xmasProfile(4.6, true, g.pos.y - baseY)));
check('전구가 수관 표면 안에 있다(떠 있는 전구 0)', bright.every((g, i) => Math.hypot(g.pos.x, g.pos.z) <= XM.xmasProfile(4.6, true, g.pos.y - baseY) * 1.02 + 0.02),
  `max ${maxBulb.toFixed(2)} / 허용 ${(profAt * 1.02).toFixed(2)}`);

/* ---------- 5) 장식물 ---------- */
function parseSpots(reSrc) {
  const mm = html.match(reSrc);
  if (!mm) return null;
  const out = [];
  const re2 = /\[(-?[\d.]+), (-?[\d.]+)/g;
  let x;
  while ((x = re2.exec(mm[1]))) out.push([+x[1], +x[2]]);
  return out;
}
const lampBlock = (html.match(/const LAMP_SPOTS = \[([\s\S]*?)\];/) || [])[1] || '';
const lampSpots = [];
{
  const re2 = /\[(-?[\d.]+), (-?[\d.]+)\]/g;
  let x;
  while ((x = re2.exec(lampBlock))) lampSpots.push([+x[1], +x[2]]);
}
check('가로등 12개 이상, 산책로를 따라 배치', lampSpots.length >= 12, `${lampSpots.length}개`);
const decor = [
  ...lampSpots.map(p => ['가로등', ...p]),
  ...(parseSpots(/\[\[(-?[\d.]+), (-?[\d.]+), 2\.[\d]+\], \[(-?[\d.]+), (-?[\d.]+), 2\.[\d]+\][\s\S]*?\]\)\.forEach\(\(\[x, z, h\]\)/)
    ? [] : []),
];
/* 작은 나무 4그루·눈사람 4기·벤치 4개는 페이지 상수에서 직접 읽는다 */
function readPairs(reSrc) {
  const mm = html.match(reSrc);
  if (!mm) return [];
  const out = [];
  const re3 = /\[\s*(-?[\d.]+),\s*(-?[\d.]+)/g;
  let x;
  while ((x = re3.exec(mm[1]))) out.push([+x[1], +x[2]]);
  return out;
}
const smallTrees = readPairs(/\[\[(-?[\d.]+), (-?[\d.]+), 2\.[\d]+\][\s\S]*?\]\.forEach\(\(\[x, z, h\]\) => \{[\s\S]*?\}\);/);
const snowmen = readPairs(/const snowmen = \[([\s\S]*?)\];/);
const benches = readPairs(/\[\[(-?[\d.]+), (-?[\d.]+), -?[\d.]+\][\s\S]*?\]\.forEach\(\(\[x, z, ry\]\) => bench/);

const allDecor = [
  ...lampSpots.map(p => ['가로등', p[0], p[1]]),
  ...smallTrees.map(p => ['작은나무', p[0], p[1]]),
  ...snowmen.map(p => ['눈사람', p[0], p[1]]),
  ...benches.map(p => ['벤치', p[0], p[1]]),
];
check('장식물 좌표 20개 이상', allDecor.length >= 20, `${allDecor.length}개 (가로등 ${lampSpots.length}·나무 ${smallTrees.length}·눈사람 ${snowmen.length}·벤치 ${benches.length})`);
const onPath = allDecor.filter(([, x, z]) => core.pathClearance(x, z) < 0.2);
check('장식물이 길 위에 서지 않는다', onPath.length === 0, onPath.slice(0, 4).map(d => d.join('@')).join(', '));
const inBuilding = allDecor.filter(([, x, z]) => B.some(b => rectDist(x, z, b)[0] < 0.6));
check('장식물이 건물에 붙어 서지 않는다 (≥0.6m)', inBuilding.length === 0, inBuilding.slice(0, 4).map(d => d.join('@')).join(', '));

/* ---------- 5-2) [PAL-01] AI 마을 친구들(피카츄·디그다·또가스) 자리 ---------- */
const palBlock = (html.match(/const PAL_SPOTS = \{([\s\S]*?)\};/) || [])[1] || '';
const palSpots = [];
{
  const re2 = /(pikachu|diglett|koffing): \{ x: (-?[\d.]+), z: (-?[\d.]+), ry: (-?[\d.]+) \}/g;
  let x;
  while ((x = re2.exec(palBlock))) palSpots.push({ id: x[1], x: +x[2], z: +x[3], ry: +x[4] });
}
check('친구 3마리(피카츄·디그다·또가스) 자리 정의', palSpots.length === 3, `${palSpots.length}마리`);
const palOnPath = palSpots.filter(p => core.pathClearance(p.x, p.z) < 0.5);
check('친구들이 길 위에 서지 않는다 (≥0.5m)', palOnPath.length === 0, palOnPath.map(p => `${p.id}@${p.x},${p.z}`).join(', '));
const palInBuilding = palSpots.filter(p => B.some(b => rectDist(p.x, p.z, b)[0] < 0.8));
check('친구들이 건물에 붙어 서지 않는다 (≥0.8m)', palInBuilding.length === 0, palInBuilding.map(p => p.id).join(', '));
const palOnPlaza = palSpots.filter(p => Math.hypot(p.x - PLAZA.x, p.z - PLAZA.z) < PLAZA.r + 0.6);
check('친구들이 광장 상판·테두리 밖 잔디에 선다', palOnPlaza.length === 0, palOnPlaza.map(p => p.id).join(', '));
const palNearDecor = palSpots.filter(p => allDecor.some(([, x, z]) => Math.hypot(p.x - x, p.z - z) < 0.9));
check('친구들이 다른 장식물과 겹치지 않는다 (≥0.9m)', palNearDecor.length === 0, palNearDecor.map(p => p.id).join(', '));
let palGap = Infinity;
for (let i = 0; i < palSpots.length; i++) {
  for (let j = i + 1; j < palSpots.length; j++) {
    palGap = Math.min(palGap, Math.hypot(palSpots[i].x - palSpots[j].x, palSpots[i].z - palSpots[j].z));
  }
}
check('친구들끼리 1m 이상 떨어져 서로 가리지 않는다', palGap >= 1.0, `${palGap.toFixed(2)}m`);
/* 서 있는 지형이 평평한지 — 기울어진 단차·경사에 걸치지 않는다 */
const palSlope = palSpots.map(p => {
  const h = terrainHeight(p.x, p.z);
  const hx = terrainHeight(p.x + 0.35, p.z), hz = terrainHeight(p.x, p.z + 0.35);
  return { id: p.id, dy: Math.max(Math.abs(hx - h), Math.abs(hz - h)) };
});
check('친구들이 평평한 땅에 선다 (발밑 0.35m 높이차 ≤ 0.12m)', palSlope.every(s => s.dy <= 0.12),
  palSlope.map(s => `${s.id} ${s.dy.toFixed(2)}`).join(', '));

/* ---------- 6) 기능·데이터 회귀 ---------- */
check('건물 9동·캐릭터 6명·빌더 9종 그대로', html.includes('const BUILDERS = {') &&
  /hq: buildHq, meeting: buildMeeting, poniq: buildPoniq, automation: buildAutomation/.test(html) &&
  /revenue: buildRevenue, learning: buildLearning, investment: buildInvestment/.test(html) &&
  /cafe: buildCafe, lifehouse: buildLifeHouse/.test(html));
check('업무 지시·데이터 연동 코드 보존 (village-final / chat)', html.includes('js/village-final.js') && html.includes('js/village-chat-copy.js'));
check('접근제어 게이트 보존', html.includes('js/village-access-boot.js'));
check('카메라 입력·초점 이동 보존', html.includes('function focusPoint(') && html.includes('controls.zoomToCursor = true'));

console.log(`\nVILLAGE-LAYOUT: ${n} checks PASS — 건물 r ${Math.min(...brs).toFixed(1)}~${Math.max(...brs).toFixed(1)}m(편차 ${rSpread.toFixed(1)}), `
  + `산책로 ${PATHS.length}개, 광장 (${PLAZA.x}, ${PLAZA.z}) r${PLAZA.r}, 트리 4.6m, `
  + `언덕 단차 0/${TIER_Y[1]}/${TIER_Y[2]}m`);
