#!/usr/bin/env python3
"""V1.5 언덕 단차 — 1단계: 3단 테라스 지형 함수 + 건물 높이(tier) + 지형 메시.

페이지(village-s0.html)만 고친다. main·village.html 은 건드리지 않는다.
"""
import io
import re
import sys

P = 'village-s0.html'
s = io.open(P, encoding='utf-8').read()


def rep(old, new, n=1):
    global s
    c = s.count(old)
    if c != n:
        print('!! expected %d hit(s), got %d for: %r' % (n, c, old[:90]))
        sys.exit(1)
    s = s.replace(old, new)


# ---------------------------------------------------------------- 1) TIER_Y
rep("""const KST = 'Asia/Seoul';
const GROUND_Y = 0.14;""",
    """const KST = 'Asia/Seoul';
const GROUND_Y = 0.14;
/* [V1.5 언덕 단차] 마을을 3단으로 나눈다 — 평지 0m · 중간 언덕 1.7m · 상단 언덕 3.6m.
   지형 함수(TERRAIN-CORE)와 건물 배치(tier)가 이 값을 함께 쓴다. */
const TIER_Y = [0, 1.7, 3.6];""")

# ---------------------------------------------------------------- 2) 건물 tier + 좌표
tiers = {'hq': 0, 'meeting': 0, 'learning': 0,
         'poniq': 1, 'automation': 1, 'revenue': 1, 'investment': 1,
         'cafe': 2, 'residence': 2, 'life': 2}
for bid, t in tiers.items():
    m = re.search(r"(    id: '%s',[^\n]*?),\n" % bid, s)
    if not m:
        print('!! building line not found:', bid)
        sys.exit(1)
    s = s[:m.start()] + m.group(1) + ", tier: %d,\n" % t + s[m.end():]

# 좌표: 앞줄은 조금 앞으로(언덕 앞 경계 확보), 중간 언덕은 뒤로, 상단 언덕은 4m 뒤로
coord = {
    'meeting':    (-14.2, 3.6),
    'learning':   (14.2, 3.6),
    'poniq':      (-20.8, -10.8),
    'investment': (20.8, -10.8),
    'residence':  (-8.8, -33.6),
    'life':       (1.0, -34.6),
    'cafe':       (10.8, -33.2),
}
for bid, (x, z) in coord.items():
    pat = re.compile(r"(id: '%s',[^\n]*\n\s*)x: (-?[\d.]+), z: (-?[\d.]+), face: (-?\d+), w: ([\d.]+), d: ([\d.]+), H: ([\d.]+)," % bid)
    m = pat.search(s)
    if not m:
        print('!! coord line not found:', bid)
        sys.exit(1)
    s = s[:m.start()] + m.group(1) + 'x: %s, z: %s, face: %s, w: %s, d: %s, H: %s,' % (x, z, m.group(4), m.group(5), m.group(6), m.group(7)) + s[m.end():]

# ---------------------------------------------------------------- 3) b.y + TERRAIN-CORE
rep("""BUILDINGS.forEach(b => {
  b.ry = (b.face || 0) * Math.PI / 180;
  b.r = Math.hypot(b.x, b.z);
  b.front = new THREE.Vector3(Math.sin(b.ry), 0, Math.cos(b.ry));
  b.center = new THREE.Vector3(b.x, GROUND_Y, b.z);
});
""",
    """BUILDINGS.forEach(b => {
  b.ry = (b.face || 0) * Math.PI / 180;
  b.r = Math.hypot(b.x, b.z);
  b.y = TIER_Y[b.tier || 0] || 0;              /* [V1.5] 언덕 단차 높이 */
  b.front = new THREE.Vector3(Math.sin(b.ry), 0, Math.cos(b.ry));
  b.center = new THREE.Vector3(b.x, GROUND_Y + b.y, b.z);
});

/* ============================================================
   [V1.5 언덕 단차] 3단 테라스 지형 — 평지 0m · 중간 언덕 1.7m · 상단 언덕 3.6m
   ------------------------------------------------------------
   · 순수 계산 블록이다(three 무관). 테스트가 이 블록을 그대로 실행해
     건물 발자국의 평탄함(공중 부양·땅속 파묻힘 0)과 경로 높이를 검사한다.
   · 중간 언덕은 중앙 안뜰을 감싸는 ㄷ자다 — 좌우 날개는 z=-1.4 에서, 중앙
     (본사 뒤)은 z=-14.4 에서 오르기 시작해 1.7m 에서 평평해진다.
   · 상단 언덕은 z=-23.6 부터 오르기 시작해 3.6m 에서 평평하다.
   · 건물마다 발자국 + 0.9m 를 정확히 그 높이로 만드는 패드를 둔다 → 지붕·기단이
     땅에 파묻히거나 허공에 뜨지 않는다.
   ============================================================ */
/* TERRAIN-CORE:BEGIN */
const HILL = {
  L1: TIER_Y[1], L2: TIER_Y[2],
  wingEdgeZ: -1.4, courtEdgeZ: -14.4,     /* 중간 언덕이 오르기 시작하는 z */
  innerX: 6.2, outerX: 8.6,               /* 안뜰(|x|≤6.2) → 날개(|x|≥8.6) 전환 */
  band1: 3.4,                             /* 0 → 1.7m 경사 폭 */
  topEdgeZ: -23.6, band2: 4.0,            /* 1.7 → 3.6m 경사 폭 */
  padMargin: 0.9, padBlend: 1.4,
  landR0: 44, landR1: 60                  /* 마을 바깥에서 지형이 0m 로 잦아드는 구간 */
};
function smooth01(t) { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
const PADS = BUILDINGS.map(b => ({ x: b.x, z: b.z, w: b.w, d: b.d, ry: b.ry, y: b.y }));
/* 이 x 에서 중간 언덕이 시작하는 z */
function hillEdgeZ(x) {
  const ax = Math.abs(x);
  return HILL.courtEdgeZ + (HILL.wingEdgeZ - HILL.courtEdgeZ) * smooth01((ax - HILL.innerX) / (HILL.outerX - HILL.innerX));
}
function padDistance(x, z, pad) {
  const c = Math.cos(pad.ry), s = Math.sin(pad.ry);
  const dx = x - pad.x, dz = z - pad.z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  const qx = Math.max(0, Math.abs(lx) - (pad.w / 2 + HILL.padMargin));
  const qz = Math.max(0, Math.abs(lz) - (pad.d / 2 + HILL.padMargin));
  return Math.hypot(qx, qz);
}
function terraceHeight(x, z) {
  const t1 = smooth01((hillEdgeZ(x) - z) / HILL.band1);
  const t2 = smooth01((HILL.topEdgeZ - z) / HILL.band2) * t1;
  let h = HILL.L1 * t1 + (HILL.L2 - HILL.L1) * t2;
  const r = Math.hypot(x, z);
  return h * (1 - smooth01((r - HILL.landR0) / (HILL.landR1 - HILL.landR0)));
}
function terrainHeight(x, z) {
  let h = terraceHeight(x, z);
  for (let i = 0; i < PADS.length; i++) {
    const p = PADS[i];
    const d = padDistance(x, z, p);
    if (d <= 0) return p.y;
    const k = smooth01(1 - d / HILL.padBlend);
    if (k > 0) h = h * (1 - k) + p.y * k;
  }
  return h;
}
function groundY(x, z) { return GROUND_Y + terrainHeight(x, z); }
/* TERRAIN-CORE:END */
""")

# ---------------------------------------------------------------- 4) 지형 높이 조회
rep("""/* 지표면 높이 — M04는 전 구간이 평평하다 */
function landHeight() { return 0; }
function groundAt() { return GROUND_Y; }""",
    """/* 지표면 높이 — [V1.5] 3단 테라스 지형(TERRAIN-CORE)이 실제 높이를 준다 */
function landHeight(x, z) { return terrainHeight(x, z); }
function groundAt(x, z) { return GROUND_Y + terrainHeight(x, z); }""")

# ---------------------------------------------------------------- 5) 지형 메시
rep("""  /* 평지라 링을 성기게 둔다(삼각형 절감). 마을 안쪽만 촘촘하다. */
  const RING = [6, 12, 19, 26, 33, 39, 44, 52, 62, 76, 94, 118, 150, 196, 260, 350, 470, 640, 860, LAND_FAR];
  const SEG = 160;""",
    """  /* [V1.5] 언덕 단차를 읽으려면 마을 안쪽이 촘촘해야 한다 — 1.5m 링.
     바깥은 단(1.7/3.6m)이 잦아드는 구간까지만 촘촘하고 그 뒤는 성기게 둔다. */
  const RING = [];
  for (let r = 1.5; r <= 51; r += 1.5) RING.push(r);
  [54, 58, 63, 69, 76, 84, 93, 104, 117, 132, 150, 172, 198, 230, 270, 320, 385, 465, 565, 690, 840, 1020, LAND_FAR].forEach(r => RING.push(r));
  const SEG = 176;""")

rep("""  const put = (x, z) => {
    pos[k * 3] = x; pos[k * 3 + 1] = GROUND_Y; pos[k * 3 + 2] = z;""",
    """  const put = (x, z) => {
    pos[k * 3] = x; pos[k * 3 + 1] = GROUND_Y + terrainHeight(x, z); pos[k * 3 + 2] = z;""")

io.open(P, 'w', encoding='utf-8').write(s)
print('patch1 ok')
