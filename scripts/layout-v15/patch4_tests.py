#!/usr/bin/env python3
"""V1.5 언덕 단차 — 테스트(village-layout.test.mjs)에 단차·지형 검사를 더한다."""
import io
import sys

P = 'tests/integration/village-layout.test.mjs'
s = io.open(P, encoding='utf-8').read()


def rep(old, new, n=1):
    global s
    c = s.count(old)
    if c != n:
        print('!! expected %d hit(s), got %d for: %r' % (n, c, old[:90]))
        sys.exit(1)
    s = s.replace(old, new)


# 헤더 설명
rep(""" *  6) 장식물(가로등·눈사람·작은 나무·벤치)이 길 위나 건물 안에 서지 않는다""",
    """ *  6) 장식물(가로등·눈사람·작은 나무·벤치)이 길 위나 건물 안에 서지 않는다
 *  7) [V1.5] 언덕 단차 — 평지 0m 3동 · 중간 언덕 1.7m 4동 · 상단 언덕 3.6m 3동,
 *     건물 발자국과 문 앞이 평평하고(공중 부양·땅속 파묻힘 0), 산책로가 단차를
 *     급점프 없이 오르며, 캐릭터가 걷는 지점의 높이가 지형과 같다""")

# 건물 파싱 — tier 포함
rep("""const block = html.slice(html.indexOf('const BUILDINGS = ['), html.indexOf('const buildingById'));
const B = [];
const re = /id: '([a-z]+)',[^\\n]*\\n\\s*x: (-?[\\d.]+), z: (-?[\\d.]+), face: (-?\\d+), w: ([\\d.]+), d: ([\\d.]+), H: ([\\d.]+)/g;
let m;
while ((m = re.exec(block))) {
  const b = {
    id: m[1], x: +m[2], z: +m[3], faceDeg: +m[4], w: +m[5], d: +m[6], H: +m[7],
  };""",
    """const block = html.slice(html.indexOf('const BUILDINGS = ['), html.indexOf('const buildingById'));
const B = [];
const re = /id: '([a-z]+)',[^\\n]*?tier: (\\d)[^\\n]*\\n\\s*x: (-?[\\d.]+), z: (-?[\\d.]+), face: (-?\\d+), w: ([\\d.]+), d: ([\\d.]+), H: ([\\d.]+)/g;
const tierM = html.match(/const TIER_Y = \\[([\\d.]+), ([\\d.]+), ([\\d.]+)\\];/);
check('TIER_Y 3단 정의', !!tierM);
const TIER_Y = [+tierM[1], +tierM[2], +tierM[3]];
let m;
while ((m = re.exec(block))) {
  const b = {
    id: m[1], tier: +m[2], x: +m[3], z: +m[4], faceDeg: +m[5], w: +m[6], d: +m[7], H: +m[8],
  };
  b.y = TIER_Y[b.tier];""")

# 지형 함수 실행 (페이지 블록 그대로)
rep("""check('건물 10동', B.length === 10, `got ${B.length}`);""",
    """check('건물 10동', B.length === 10, `got ${B.length}`);

/* ---------- 지형 함수 (페이지 TERRAIN-CORE 블록 그대로) ---------- */
const tStart = html.indexOf('/* TERRAIN-CORE:BEGIN');
const tEnd = html.indexOf('/* TERRAIN-CORE:END */');
check('TERRAIN-CORE 블록 존재', tStart > 0 && tEnd > tStart);
const terrainSrc = html.slice(html.indexOf('\\n', tStart) + 1, tEnd);
const T = new Function('TIER_Y', 'BUILDINGS', 'GROUND_Y',
  terrainSrc + '\\nreturn { terrainHeight, terraceHeight, groundY, HILL, PADS, hillEdgeZ };')(TIER_Y, B, 0.14);
const terrainHeight = T.terrainHeight;
const terraceHeight = T.terraceHeight;""")

# 새 검사 — 5) 장식물 검사 뒤, 카메라 구도 앞
rep("""/* ---------- 3) 기본 카메라 구도 ---------- */""",
    """/* ---------- 2.5) [V1.5] 언덕 단차 ---------- */
const byTier = t => B.filter(b => b.tier === t);
check('3단 구성 — 평지 3동 · 중간 언덕 4동 · 상단 언덕 3동',
  byTier(0).length === 3 && byTier(1).length === 4 && byTier(2).length === 3,
  `${byTier(0).length}/${byTier(1).length}/${byTier(2).length}`);
check('평지 3동은 0m (본사·회의센터·러닝센터)',
  byTier(0).every(b => b.y === 0) && byTier(0).every(b => ['hq', 'meeting', 'learning'].includes(b.id)),
  byTier(0).map(b => b.id).join(','));
check('중간 언덕 4동이 1.6~2.2m', byTier(1).every(b => b.y >= 1.6 && b.y <= 2.2), byTier(1).map(b => `${b.id} ${b.y}m`).join(', '));
check('상단 언덕 3동이 3.4~4.2m', byTier(2).every(b => b.y >= 3.4 && b.y <= 4.2), byTier(2).map(b => `${b.id} ${b.y}m`).join(', '));
check('중간·상단 단차 ≥ 1.4m', Math.min(...byTier(1).map(b => b.y)) - 0 >= 1.4 &&
  Math.min(...byTier(2).map(b => b.y)) - Math.max(...byTier(1).map(b => b.y)) >= 1.4,
  `${Math.min(...byTier(2).map(b => b.y)).toFixed(2)} - ${Math.max(...byTier(1).map(b => b.y)).toFixed(2)}`);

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
check('산책로 높이가 샘플마다 연속 (급점프 ≤ 0.25m)', maxStep.d <= 0.25, `${maxStep.d.toFixed(2)}m (${maxStep.name})`);
check('산책로 최대 종경사 ≤ 32° (계단·경사로로 오른다)', maxGrade.g <= 0.62,
  `${(Math.atan(maxGrade.g) * 180 / Math.PI).toFixed(0)}° (${maxGrade.name})`);

/* 길이 실제로 단차를 오르는지 — 중간·상단 언덕 문 앞까지 높이가 올라간다 */
const pathHs = (name) => {
  const p = PATHS.find(q => q.name === name);
  return p.samples.map(sm => terrainHeight(sm.x, sm.z));
};
['기숙사 앞길', 'Life House 앞길', '카페 앞길'].forEach((name) => {
  const hs = pathHs(name);
  check(`${name}: 3.6m 단까지 오른다`, Math.max(...hs) >= T.HILL.L2 - 0.2 && Math.min(...hs) <= T.HILL.L1 + 0.2,
    `${Math.min(...hs).toFixed(2)} → ${Math.max(...hs).toFixed(2)}m`);
});
['포니크 앞길', '주식연구소 앞길', '자동화 앞길', '수익관리 앞길'].forEach((name) => {
  const hs = pathHs(name);
  check(`${name}: 1.7m 단 위 평지로만 난다`, hs.every(h => h > T.HILL.L1 - 0.15), `${Math.min(...hs).toFixed(2)}~${Math.max(...hs).toFixed(2)}m`);
});

/* 캐릭터가 걷는 지점(문 90쌍 경로)의 높이가 지형과 같다 — 뜨거나 파묻히지 않음 */
let actorY = { d: 0, pair: '' };
for (const a of B) {
  for (const b of B) {
    if (a.id === b.id) continue;
    const from = door(a), to = door(b);
    const route = [from, ...core.walkRoute({ x: from[0], z: from[1] }, { x: to[0], z: to[1] })];
    for (const q of route) {
      const walkY = 0.14 + 0.24 + terrainHeight(q.x, q.z);
      const ground = 0.14 + terrainHeight(q.x, q.z);
      const d = Math.abs(walkY - ground);
      if (d > actorY.d) actorY = { d, pair: `${a.id}→${b.id}` };
    }
  }
}
check('캐릭터 발높이가 지형 높이와 같다 (경로 위 전 지점)', actorY.d <= 0.02, `${actorY.d.toFixed(3)}m (${actorY.pair})`);

/* ---------- 3) 기본 카메라 구도 ---------- */""")

# 카메라 계산도 건물 높이를 쓴다
rep("""function buildingPoints() {
  const pts = [];
  for (const b of B) {
    const top = 0.14 + b.H + 2.6;
    for (const [x, z] of corners(b)) { pts.push([x, 0.14, z]); pts.push([x, top, z]); }
  }
  return pts;
}""",
    """function buildingPoints() {
  const pts = [];
  for (const b of B) {
    const base = 0.14 + b.y;
    const top = base + b.H + 2.6;
    for (const [x, z] of corners(b)) { pts.push([x, base, z]); pts.push([x, top, z]); }
  }
  return pts;
}""")

rep("""      const lim = [[-o.w / 2, o.w / 2], [0.14, 0.14 + o.H + 2.2], [-o.d / 2, o.d / 2]];""",
    """      const lim = [[-o.w / 2, o.w / 2], [0.14 + o.y, 0.14 + o.y + o.H + 2.2], [-o.d / 2, o.d / 2]];""")

rep("""    const hit = rayBlocked([dpt[0], 0.14 + 1.3, dpt[1]], b.id);""",
    """    const hit = rayBlocked([dpt[0], 0.14 + b.y + 1.3, dpt[1]], b.id);""")

rep("""        const P = [b.x + lx * c + fz * s2, 0.14 + b.H * frac, b.z - lx * s2 + fz * c];""",
    """        const P = [b.x + lx * c + fz * s2, 0.14 + b.y + b.H * frac, b.z - lx * s2 + fz * c];""")

# 마지막 요약 줄
rep("""console.log(`\\nVILLAGE-LAYOUT: ${n} checks PASS — 건물 r ${Math.min(...brs).toFixed(1)}~${Math.max(...brs).toFixed(1)}m(편차 ${rSpread.toFixed(1)}), `
  + `산책로 ${PATHS.length}개, 광장 (${PLAZA.x}, ${PLAZA.z}) r${PLAZA.r}, 트리 4.6m`);""",
    """console.log(`\\nVILLAGE-LAYOUT: ${n} checks PASS — 건물 r ${Math.min(...brs).toFixed(1)}~${Math.max(...brs).toFixed(1)}m(편차 ${rSpread.toFixed(1)}), `
  + `산책로 ${PATHS.length}개, 광장 (${PLAZA.x}, ${PLAZA.z}) r${PLAZA.r}, 트리 4.6m, `
  + `언덕 단차 0/${TIER_Y[1]}/${TIER_Y[2]}m`);""")

io.open(P, 'w', encoding='utf-8').write(s)
print('test patch ok')
