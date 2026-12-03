/* ============================================================
   중앙 광장 — 본사 앞(중앙 전면)의 둥근 마당 (V1.4 디오라마)
   ============================================================ */
/* PLAZA 는 광장 기하·산책로·캐릭터 동선·미니맵이 함께 쓰는 단일 기준점이다. */
const PLAZA = { x: 0, z: 8.0, r: 5.2, walk: 6.6 };
const PLAZA_TOP = GROUND_Y + 0.27;
batchEnvironment.add(new THREE.CylinderGeometry(PLAZA.r + 0.55, PLAZA.r + 0.8, 0.26, 64), stoneMat, { x: PLAZA.x, y: GROUND_Y + 0.12, z: PLAZA.z });
batchEnvironment.add(new THREE.CylinderGeometry(PLAZA.r, PLAZA.r, 0.28, 64), M(0xF8F0DF, { rough: 0.92 }), { x: PLAZA.x, y: GROUND_Y + 0.13, z: PLAZA.z });
(function plazaRings() {
  [PLAZA.r - 0.4, 2.5].forEach((r) => {
    batchEnvironment.add(new THREE.TorusGeometry(r, 0.08, 6, 72), M(0xE3D3B8, { rough: 0.9 }), { x: PLAZA.x, y: GROUND_Y + 0.29, z: PLAZA.z, rx: Math.PI / 2 });
  });
  /* 광장 마당의 8갈래 포장 이음새 */
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    batchEnvironment.add(new THREE.BoxGeometry(0.12, 0.03, PLAZA.r - 0.5), M(0xEDE0C9, { rough: 0.95 }),
      { x: PLAZA.x + Math.sin(a) * (PLAZA.r - 0.5) / 2, y: GROUND_Y + 0.29, z: PLAZA.z + Math.cos(a) * (PLAZA.r - 0.5) / 2, ry: a });
  }
})();

/* ============================================================
   산책로 — 원형 둘레길 대신 **건물 사이를 잇는 마을길** (V1.4 디오라마)
   ------------------------------------------------------------
   · 길마다 제어점(월드 X,Z)을 따로 두고 Catmull-Rom 으로 부드럽게 잇는다.
     닫힌 고리는 하나도 없다 — 입구 → 광장 → 좌우 큰길 → 건물 앞 → 뒷길.
   · 길 폭은 2.0~3.2m 로 길마다 다르고, 끝은 둥근 캡으로 마감한다.
   · 기존 pathMat/stoneMat2 재질 그대로 batchEnvironment 에 구워 draw call 증가 0.
   · 건물·문·장식물과의 거리는 tests/integration/village-layout.test.mjs 가
     아래 PATHS-CORE 블록을 그대로 실행해 검사한다.
   ============================================================ */
/* PATHS-CORE:BEGIN — 순수 계산(three 무관). 테스트가 이 블록을 그대로 실행해 검사한다. */
const PATHS = [
  { name: '입구길',        w: 3.2, pts: [[0, 20.6], [0, 17.4], [0, 13.4]] },
  { name: '서측 진입로',   w: 2.8, pts: [[0, 13.4], [-4.8, 12.4], [-8.6, 11.6], [-11.4, 10.9]] },
  { name: '동측 진입로',   w: 2.8, pts: [[0, 13.4], [4.8, 12.4], [8.6, 11.6], [11.4, 10.9]] },
  { name: '서측 큰길',     w: 2.6, pts: [[-7.0, 11.4], [-7.3, 6.0], [-7.8, 0.6], [-9.0, -3.2], [-9.4, -9.0], [-9.4, -14.0], [-8.6, -16.9]] },
  { name: '동측 큰길',     w: 2.6, pts: [[7.0, 11.4], [7.3, 6.0], [7.8, 0.6], [9.0, -3.2], [9.4, -9.0], [9.4, -14.0], [8.6, -16.9]] },
  { name: '포니크 앞길',   w: 2.2, pts: [[-9.0, -3.2], [-13.2, -2.4], [-16.6, -2.9]] },
  { name: '주식연구소 앞길', w: 2.2, pts: [[9.0, -3.2], [13.2, -2.4], [16.6, -2.9]] },
  { name: '자동화 앞길',   w: 2.2, pts: [[-9.4, -13.6], [-12.0, -12.4], [-14.2, -12.6]] },
  { name: '수익관리 앞길', w: 2.2, pts: [[9.4, -13.6], [12.0, -12.4], [14.2, -12.6]] },
  { name: '뒷길',          w: 2.6, pts: [[-8.6, -16.9], [-4.4, -17.5], [0, -17.6], [4.4, -17.5], [8.6, -16.9]] },
  { name: '본사 진입로',   w: 2.8, pts: [[0, 2.6], [0, -0.6]] },
  { name: '기숙사 앞길',   w: 2.0, pts: [[-0.6, -17.5], [-4.2, -18.6], [-7.6, -19.4]] },
  { name: 'Life House 앞길', w: 2.0, pts: [[0.2, -17.5], [0.8, -20.2]] },
  { name: '카페 앞길',     w: 2.0, pts: [[4.8, -17.4], [7.6, -18.6], [9.6, -19.2]] }
];
/* 열린 Catmull-Rom — 제어점을 지나는 부드러운 곡선 점을 만든다 */
function pathCurve(pts, perSeg = 8) {
  const P = pts.map(p => [p[0], p[1]]);
  const n = P.length;
  if (n < 2) return P;
  const get = (i) => P[Math.max(0, Math.min(n - 1, i))];
  const out = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    for (let k = 0; k < perSeg; k++) {
      const t = k / perSeg;
      const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push([P[n - 1][0], P[n - 1][1]]);
  return out;
}
/* 길 샘플 — 중심선·접선·법선·반폭 */
function pathSamples(path, step = 0.45) {
  const curve = pathCurve(path.pts, 10);
  const out = [];
  let carry = 0;
  for (let i = 0; i < curve.length - 1; i++) {
    const a = curve[i], b = curve[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6;
    const tx = (b[0] - a[0]) / len, tz = (b[1] - a[1]) / len;
    let d = carry;
    while (d < len) {
      const t = d / len;
      out.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, nx: tz, nz: -tx, tx, tz, hw: path.w / 2 });
      d += step;
    }
    carry = d - len;
  }
  const last = curve[curve.length - 1];
  const prev = curve[curve.length - 2] || last;
  const lx = last[0] - prev[0], lz = last[1] - prev[1];
  const ll = Math.hypot(lx, lz) || 1;
  out.push({ x: last[0], z: last[1], nx: lz / ll, nz: -lx / ll, tx: lx / ll, tz: lz / ll, hw: path.w / 2 });
  return out;
}
/* 어떤 점에서 가장 가까운 길 가장자리까지의 거리 — 길 위면 음수 */
function pathClearance(x, z) {
  let best = Infinity;
  for (const p of PATHS) {
    for (const s of p.samples) {
      const d = Math.hypot(x - s.x, z - s.z) - s.hw;
      if (d < best) best = d;
    }
  }
  return best;
}
/* 어떤 점에서 가장 가까운 길 중심선까지의 거리 */
function pathDistance(x, z) {
  let best = Infinity;
  for (const p of PATHS) {
    for (const s of p.samples) {
      const d = Math.hypot(x - s.x, z - s.z);
      if (d < best) best = d;
    }
  }
  return best;
}
/* PATHS-CORE:END */
PATHS.forEach(p => { p.samples = pathSamples(p); });

/* 길 메시 — 폭이 일정한 띠 + 흙 테두리 + 둥근 끝. 재질 2개로 합쳐 draw call 2 */
(function buildPaths() {
  const ribbon = (p, grow, mat, y) => {
    const ss = p.samples;
    const pos = [], uv = [], idx = [];
    ss.forEach((s, i) => {
      pos.push(s.x + s.nx * (s.hw + grow), y, s.z + s.nz * (s.hw + grow));
      pos.push(s.x - s.nx * (s.hw + grow), y, s.z - s.nz * (s.hw + grow));
      uv.push(i / ss.length, 0, i / ss.length, 1);
      if (i < ss.length - 1) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        idx.push(a, c, b, b, c, d);
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    batchEnvironment.add(geo, mat, {});
    /* 둥근 끝 — 시작·끝이 뾰족하게 잘리지 않게 */
    [ss[0], ss[ss.length - 1]].forEach((s) => {
      batchEnvironment.add(new THREE.CircleGeometry(s.hw + grow, 14), mat,
        { x: s.x, y: y + 0.001, z: s.z, rx: -Math.PI / 2 });
    });
  };
  PATHS.forEach((p) => {
    ribbon(p, 0.24, stoneMat2, GROUND_Y + 0.012);
    ribbon(p, 0, pathMat, GROUND_Y + 0.026);
  });
})();

