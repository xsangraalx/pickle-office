  /* 1. 광장 대형 트리 — [V1.4] 본사 앞 **중앙 전면 광장** 한가운데.
     [2026-12-03 대표님 지시] 기존(9.2m)의 **50%** 인 4.6m. 광장 상판 위(PLAZA_TOP)에 세우고
     기둥·수관 접합부 절단/공극은 xmasTree 가 열린 원뿔 띠로 처리한다.
     분수대는 12월 동안만 숨긴다(xmasApply). */
  const TREE_X = PLAZA.x, TREE_Z = PLAZA.z;
  const TREE_BASE_H = 4.6;
  const TREE_SCALE = 1;
  const TREE_H = TREE_BASE_H * TREE_SCALE;
  const treeTop = xmasTree(matteList, brightList, warmList, TREE_X, TREE_Z, TREE_H, true, PLAZA_TOP);
  /* 트리 하단 선물 상자 — 광장 상판 위에 놓는다(바닥에 파묻히지 않게) */
  const gifts = [
    [1.30, 1.05, 0.62, XMAS_COLOR.red, 0.4],
    [-1.15, 0.95, 0.52, XMAS_COLOR.gold, -0.6],
    [0.15, 1.85, 0.70, XMAS_COLOR.cream, 0.2],
    [1.95, 0.55, 0.44, XMAS_COLOR.mint, 1.1],
    [-1.85, 0.35, 0.50, XMAS_COLOR.pink, -0.3],
    [-0.45, 2.25, 0.38, XMAS_COLOR.blue, 0.8],
    [2.55, 1.85, 0.34, XMAS_COLOR.berry, -1.2],
    [-2.45, 1.60, 0.30, XMAS_COLOR.gold, 0.9]
  ];
  gifts.forEach(([dx, dz, s, color, ry]) => {
    const x = TREE_X + dx, z = TREE_Z + dz;
    const gy = PLAZA_TOP + s * 0.4;
    xmasPush(matteList, new THREE.BoxGeometry(s, s * 0.8, s), color, { x, y: gy, z, ry });
    xmasPush(matteList, new THREE.BoxGeometry(s * 0.16, s * 0.82, s * 1.02), XMAS_COLOR.cream, { x, y: gy, z, ry });
    xmasPush(matteList, new THREE.BoxGeometry(s * 1.02, s * 0.82, s * 0.16), XMAS_COLOR.cream, { x, y: gy, z, ry });
  });
  /* 2. 건물 주변 작은 트리 4개 — 입구 좌우와 좌우 큰길가(길·건물을 비킨 자리) */
  [[-4.2, 17.4, 2.9], [4.2, 17.4, 2.7], [-13.3, -8.86, 2.8], [13.3, -8.86, 2.6]].forEach(([x, z, h]) => {
    xmasTree(matteList, brightList, warmList, x, z, h);
  });
  /* 3. 눈사람 4종 — 길에서 1.5m 물러선 잔디 자리(앞 좌우 · 뒤 좌우) */
  const snowmen = [
    [-9.24, 14.43, 'plain', XMAS_COLOR.red],
    [9.24, 14.43, 'rabbit', XMAS_COLOR.pink],
    [-3.58, -20.87, 'shiba', XMAS_COLOR.mint],
    [6.77, -20.80, 'bear', XMAS_COLOR.gold]
  ];
  snowmen.forEach(([x, z, kind, scarf], i) => {
    xmasSnowman(matteList, brightList, x, z, kind, scarf, i % 2 ? 1 : -1);
  });
  /* 4. 건물 입구 리스·전구 */
  BUILDINGS.forEach(b => xmasEntrance(matteList, brightList, b));
  /* 5. 산책로 가장자리 은은한 조명 — 길 가장자리에서 0.95m 밖, 건물·길 위 회피 */
  function rectDistance(x, z, b) {
    const dx = x - b.x, dz = z - b.z;
    const lx = dx * Math.cos(b.ry) - dz * Math.sin(b.ry);
    const lz = dx * Math.sin(b.ry) + dz * Math.cos(b.ry);
    const qx = Math.max(0, Math.abs(lx) - b.w / 2), qz = Math.max(0, Math.abs(lz) - b.d / 2);
    return Math.hypot(qx, qz);
  }
  PATHS.forEach((p) => {
    const ss = p.samples;
    for (let i = 4; i < ss.length - 4; i += 10) {
      const s0 = ss[i];
      const side = (i / 10) % 2 ? 1 : -1;
      const x = s0.x + s0.nx * side * (s0.hw + 0.95);
      const z = s0.z + s0.nz * side * (s0.hw + 0.95);
      if (pathClearance(x, z) < 0.6) continue;
      if (BUILDINGS.some(b => rectDistance(x, z, b) < 1.2)) continue;
      xmasPush(matteList, new THREE.CylinderGeometry(0.045, 0.06, 0.6, 5), XMAS_COLOR.trunk, { x, y: GROUND_Y + 0.3, z });
      xmasPush(warmList, new THREE.SphereGeometry(0.11, 6, 5), 0xFFE3B4, { x, y: GROUND_Y + 0.66, z });
    }
  });
