#!/usr/bin/env python3
"""V1.5 언덕 단차 — 2단계: 산책로를 지형 높이에 맞추고, 언덕 단차 마감(돌턱·디딤돌)을 붙인다."""
import io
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


# ---------------------------------------------------------------- 1) 산책로 데이터
rep("""  { name: '서측 진입로',   w: 2.4, cap: false, pts: [[-2.6, 12.9], [-8.4, 12.4], [-11.4, 11.2], [-13.0, 9.0]] },
  { name: '동측 진입로',   w: 2.4, cap: false, pts: [[2.6, 12.9], [8.4, 12.4], [11.4, 11.2], [13.0, 9.0]] },""",
    """  { name: '서측 진입로',   w: 2.4, cap: false, pts: [[-2.6, 12.9], [-8.4, 12.4], [-11.4, 11.2], [-13.0, 9.4]] },
  { name: '동측 진입로',   w: 2.4, cap: false, pts: [[2.6, 12.9], [8.4, 12.4], [11.4, 11.2], [13.0, 9.4]] },""")

rep("""  { name: '포니크 앞길',   w: 1.9, pts: [[-9.0, -3.2], [-13.6, -2.2], [-17.6, -3.1], [-19.4, -3.7]] },
  { name: '주식연구소 앞길', w: 1.9, pts: [[9.0, -3.2], [13.6, -2.2], [17.6, -3.1], [19.4, -3.7]] },""",
    """  /* [V1.5] 중간 언덕 위 건물 — 큰길이 이미 1.7m 단에 올라와 있어 앞길은 단 위 평지로만 난다 */
  { name: '포니크 앞길',   w: 1.9, pts: [[-9.4, -9.0], [-13.2, -7.4], [-17.0, -6.2], [-19.6, -5.8]] },
  { name: '주식연구소 앞길', w: 1.9, pts: [[9.4, -9.0], [13.2, -7.4], [17.0, -6.2], [19.6, -5.8]] },""")

rep("""  { name: '기숙사 앞길',   w: 2.0, pts: [[-0.6, -17.5], [-4.6, -19.4], [-7.4, -23.2]] },
  { name: 'Life House 앞길', w: 2.0, pts: [[0.2, -17.5], [0.8, -21.0], [1.0, -24.4]] },
  { name: '카페 앞길',     w: 2.0, pts: [[4.8, -17.4], [7.8, -20.0], [9.8, -23.4]] }""",
    """  /* [V1.5] 상단 언덕(3.6m) 세 동 — 뒷길에서 단차를 올라 문 앞까지 계단형 경사로 */
  { name: '기숙사 앞길',   w: 2.0, pts: [[-0.6, -17.5], [-4.2, -19.6], [-7.0, -22.6], [-8.2, -25.6], [-8.7, -28.2]] },
  { name: 'Life House 앞길', w: 2.0, pts: [[0.2, -17.5], [0.8, -21.0], [1.0, -24.6], [1.0, -27.2], [1.0, -29.3]] },
  { name: '카페 앞길',     w: 2.0, pts: [[4.8, -17.4], [7.8, -20.0], [9.6, -23.4], [10.4, -26.6], [10.7, -28.2]] }""")

# ---------------------------------------------------------------- 2) 길 메시가 지형을 따라간다
rep("""  const ribbon = (p, grow, mat, y) => {
    const ss = p.samples;
    const pos = [], uv = [], idx = [];
    ss.forEach((s, i) => {
      pos.push(s.x + s.nx * (s.hw + grow), y, s.z + s.nz * (s.hw + grow));
      pos.push(s.x - s.nx * (s.hw + grow), y, s.z - s.nz * (s.hw + grow));
      uv.push(i / ss.length, 0, i / ss.length, 1);""",
    """  const ribbon = (p, grow, mat, lift) => {
    const ss = p.samples;
    const pos = [], uv = [], idx = [];
    ss.forEach((s, i) => {
      /* [V1.5] 길은 지형 높이를 따라간다 — 양쪽 가장자리 높이를 따로 계산해 경사를 만든다 */
      const ax = s.x + s.nx * (s.hw + grow), az = s.z + s.nz * (s.hw + grow);
      const bx = s.x - s.nx * (s.hw + grow), bz = s.z - s.nz * (s.hw + grow);
      pos.push(ax, GROUND_Y + terrainHeight(ax, az) + lift, az);
      pos.push(bx, GROUND_Y + terrainHeight(bx, bz) + lift, bz);
      uv.push(i / ss.length, 0, i / ss.length, 1);""")

rep("""    if (p.cap !== false) {
      [ss[0], ss[ss.length - 1]].forEach((s) => {
        batchEnvironment.add(new THREE.CircleGeometry(s.hw * 0.92 + grow * 0.5, 12), mat,
          { x: s.x, y: y + 0.001, z: s.z, rx: -Math.PI / 2 });
      });
    }
  };
  PATHS.forEach((p) => {
    ribbon(p, 0.17, stoneMat2, GROUND_Y + 0.012);
    ribbon(p, 0, pathMat, GROUND_Y + 0.026);
  });
})();""",
    """    if (p.cap !== false) {
      [ss[0], ss[ss.length - 1]].forEach((s) => {
        /* 경사면에 놓인 원판은 땅에 파묻히거나 떠 보인다 — 평평한 곳에서만 덮는다 */
        const gx = terrainHeight(s.x + 0.6, s.z) - terrainHeight(s.x - 0.6, s.z);
        const gz = terrainHeight(s.x, s.z + 0.6) - terrainHeight(s.x, s.z - 0.6);
        if (Math.hypot(gx, gz) > 0.12) return;
        batchEnvironment.add(new THREE.CircleGeometry(s.hw * 0.92 + grow * 0.5, 12), mat,
          { x: s.x, y: GROUND_Y + terrainHeight(s.x, s.z) + lift + 0.001, z: s.z, rx: -Math.PI / 2 });
      });
    }
  };
  PATHS.forEach((p) => {
    ribbon(p, 0.17, stoneMat2, 0.035);
    ribbon(p, 0, pathMat, 0.05);
  });
})();

/* ============================================================
   [V1.5] 언덕 단차 마감 — 단 아래 돌턱(옹벽) + 경사로 디딤돌
   ------------------------------------------------------------
   · 기존 stoneMat2 / 눈 재질만 재사용하고 batchEnvironment 에 구워 draw call 증가 0.
   · 산책로가 단차를 오르는 구간에만 디딤돌을 놓는다(평지·건물 앞은 그대로).
   ============================================================ */
(function buildHillTrim() {
  const rectGap = (x, z, b) => {
    const dx = x - b.x, dz = z - b.z;
    const lx = dx * Math.cos(b.ry) - dz * Math.sin(b.ry), lz = dx * Math.sin(b.ry) + dz * Math.cos(b.ry);
    return Math.hypot(Math.max(0, Math.abs(lx) - b.w / 2), Math.max(0, Math.abs(lz) - b.d / 2));
  };
  const snowLip = M(0xF7FBFE, { rough: 0.82 });
  /* ① 중간 언덕 앞 가장자리 — 안뜰에서 날개로 휘어지는 곡선을 따라 낮은 돌턱 */
  const wingRun = (side) => {
    let i = 0;
    for (let ax = 6.6; ax <= 26.6; ax += 1.6, i++) {
      const x = ax * side, z = hillEdgeZ(x) + 0.22;
      if (pathClearance(x, z) < 1.2) { continue; }
      if (BUILDINGS.some(b => rectGap(x, z, b) < 1.0)) continue;
      const x2 = (ax + 1.6) * side, z2 = hillEdgeZ(x2) + 0.22;
      const ry = Math.atan2(x2 - x, z2 - z);
      const gy = GROUND_Y + terrainHeight(x, z);
      batchEnvironment.add(new THREE.BoxGeometry(0.46, 0.66, 1.78), stoneMat2, { x, y: gy + 0.18, z, ry });
      if (i % 2 === 0) batchEnvironment.add(new THREE.BoxGeometry(0.6, 0.1, 1.84), snowLip, { x, y: gy + 0.53, z, ry });
    }
  };
  wingRun(-1); wingRun(1);
  /* ② 상단 언덕 앞 가장자리 — 1.7m 단에서 3.6m 단으로 오르는 옹벽 */
  for (let x = -26; x <= 26; x += 1.7) {
    const z = HILL.topEdgeZ + 0.2;
    if (pathClearance(x, z) < 1.3) continue;
    if (BUILDINGS.some(b => rectGap(x, z, b) < 1.0)) continue;
    const gy = GROUND_Y + terrainHeight(x, z);
    batchEnvironment.add(new THREE.BoxGeometry(1.84, 0.94, 0.5), stoneMat2, { x, y: gy + 0.25, z });
    batchEnvironment.add(new THREE.BoxGeometry(1.9, 0.1, 0.62), snowLip, { x, y: gy + 0.76, z });
  }
  /* ③ 산책로가 단차를 오르는 구간의 디딤돌 */
  PATHS.forEach(p => {
    const ss = p.samples;
    for (let i = 1; i < ss.length - 1; i += 2) {
      const a = ss[i - 1], b2 = ss[i + 1];
      const dist = Math.hypot(b2.x - a.x, b2.z - a.z) || 1e-6;
      const dh = terrainHeight(b2.x, b2.z) - terrainHeight(a.x, a.z);
      if (Math.abs(dh) / dist < 0.09) continue;
      const sm = ss[i];
      const ry = Math.atan2(b2.x - a.x, b2.z - a.z);
      batchEnvironment.add(new THREE.BoxGeometry(sm.hw * 2, 0.15, 0.52), stoneMat2,
        { x: sm.x, y: GROUND_Y + terrainHeight(sm.x, sm.z) + 0.075, z: sm.z, ry });
    }
  });
})();""")

io.open(P, 'w', encoding='utf-8').write(s)
print('patch2 ok')
