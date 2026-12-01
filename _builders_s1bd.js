/* ============================================================
   S1-B 모던 리조트 공통 마감 — 아이보리 · 웜화이트 · 오크 · 대형 유리
   (모든 빌더가 같은 재질 언어를 쓰고, 용도별 개성은 가구·조명·앵커로 낸다)
   ============================================================ */
const OAKM = () => MAT('WOOD', 0xC79C6E, { rough: 0.6 });
const OAKLM = () => MAT('WOOD', 0xE1C8A4, { rough: 0.64 });
const WALM = () => MAT('WOOD', 0x6E4F38, { rough: 0.62 });
const IVOM = () => MAT('WALL', 0xF6EFE2, { rough: 0.9 });
const STONEM = () => MAT('WALL', 0xEBE1D0, { rough: 0.95 });
const LINEN = () => MAT('FABRIC', 0xEFE7D8, { rough: 0.98 });

/* 오크 마루 — 얇은 마감재라 이동 높이에는 영향이 없다 */
function oakFloor(ctx, o = {}) {
  const { W, D, box } = ctx;
  box(W - 0.46, 0.022, D - 0.46, OAKM(), { y: B0 + 0.2 });
  const n = Math.max(7, Math.round((D - 0.5) / 0.6));
  for (let i = 1; i < n; i++) {
    box(W - 0.5, 0.005, 0.022, WALM(), { y: B0 + 0.213, z: -D / 2 + 0.25 + i * (D - 0.5) / n });
  }
  if (o.skirt !== false) {
    box(W - 0.5, 0.12, 0.045, IVOM(), { y: B0 + 0.27, z: -D / 2 + 0.33 });
    box(0.045, 0.12, D - 0.5, IVOM(), { x: -W / 2 + 0.33, y: B0 + 0.27 });
    box(0.045, 0.12, D - 0.5, IVOM(), { x: W / 2 - 0.33, y: B0 + 0.27 });
  }
}

/* 앞면 상부 대형 유리 밴드 + 월넛 멀리언 */
function frontGlass(ctx, o = {}) {
  const { W, D, H, box } = ctx;
  const x0 = o.x0 ?? -W / 2 + 0.52, x1 = o.x1 ?? W / 2 - 0.52;
  const y0 = o.y0 ?? B0 + 2.02, y1 = o.y1 ?? B0 + H - 0.4;
  const z = D / 2 - 0.21;
  if (x1 - x0 < 0.3 || y1 - y0 < 0.15) return;
  box(x1 - x0, y1 - y0, 0.05, GLASS(), { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z });
  const n = Math.max(2, Math.round((x1 - x0) / 1.45));
  for (let i = 0; i <= n; i++) box(0.07, y1 - y0 + 0.06, 0.13, WALM(), { x: x0 + (x1 - x0) * i / n, y: (y0 + y1) / 2, z });
  box(x1 - x0 + 0.14, 0.1, 0.15, WALM(), { x: (x0 + x1) / 2, y: y1 + 0.02, z });
  box(x1 - x0 + 0.14, 0.12, 0.17, IVOM(), { x: (x0 + x1) / 2, y: y0 - 0.05, z });
}

/* 모서리 유리(사이드 라이트) */
function glassSide(ctx, side, o = {}) {
  const { W, D, H, box } = ctx;
  const x = side * (W / 2 - 0.2);
  const z0 = o.z0 ?? D / 2 - 3.0, z1 = o.z1 ?? D / 2 - 0.9;
  const y0 = o.y0 ?? B0 + 0.3, y1 = o.y1 ?? B0 + H - 0.5;
  box(0.05, y1 - y0, z1 - z0, GLASS(), { x, y: (y0 + y1) / 2, z: (z0 + z1) / 2 });
  box(0.1, y1 - y0 + 0.06, 0.08, WALM(), { x, y: (y0 + y1) / 2, z: z0 });
  box(0.1, y1 - y0 + 0.06, 0.08, WALM(), { x, y: (y0 + y1) / 2, z: z1 });
}

/* 입구 캐노피 — 오크 슬랩 + 매립형 라인 조명 */
function canopy(ctx, o = {}) {
  const { D, box } = ctx;
  const w = o.w ?? 3.4, z = o.z ?? D / 2 + 0.8, y = o.y ?? B0 + 2.58, x = o.x ?? 0;
  box(w, 0.14, 1.66, OAKM(), { x, y, z, rx: 0.05 });
  box(w + 0.08, 0.06, 0.1, WALM(), { x, y: y + 0.11, z: z - 0.78 });
  box(w * 0.62, 0.05, 0.1, LAMP(), { x, y: y - 0.1, z: z + 0.34 });
  [-w / 2 + 0.18, w / 2 - 0.18].forEach(dx => {
    box(0.08, y - B0 - 0.05, 0.08, WALM(), { x: x + dx, y: B0 + (y - B0) / 2, z: z + 0.72 });
  });
}

/* 평지붕 + 파라펫 + 오크 페시아 + 앞쪽 오크 루버(개방) */
function roofResort(ctx, o = {}) {
  const { W, D, H, box } = ctx;
  const y = B0 + H;
  const cover = o.cover ?? 0.56;
  const depth = D * cover;
  const cz = -(D - depth) / 2 - 0.06;
  box(W + 1.0, 0.24, depth, M(0xF4EEE3, { rough: 0.92 }), { y: y + 0.12, z: cz });
  box(W + 1.14, 0.17, 0.2, OAKM(), { y: y + 0.02, z: cz + depth / 2 - 0.05 });
  box(W + 1.1, 0.28, 0.12, IVOM(), { y: y + 0.32, z: cz - depth / 2 + 0.06 });
  box(0.12, 0.28, depth, IVOM(), { x: (W + 1.1) / 2 - 0.06, y: y + 0.32, z: cz });
  box(0.12, 0.28, depth, IVOM(), { x: -(W + 1.1) / 2 + 0.06, y: y + 0.32, z: cz });
  const fd = D - depth;
  const n = Math.max(4, Math.round(fd / 0.62));
  for (let i = 0; i < n; i++) {
    box(W + 1.0, 0.075, 0.1, OAKLM(), { y: y + 0.5, z: D / 2 - 0.12 - i * fd / n });
  }
  box(W + 1.02, 0.08, 0.1, WALM(), { y: y + 0.68, z: D / 2 - 0.1 });
  box(W + 1.02, 0.08, 0.1, WALM(), { y: y + 0.68, z: D / 2 - fd + 0.1 });
  box(0.09, 0.68, 0.09, WALM(), { x: -(W + 0.9) / 2, y: y + 0.34, z: D / 2 - 0.1 });
  box(0.09, 0.68, 0.09, WALM(), { x: (W + 0.9) / 2, y: y + 0.34, z: D / 2 - 0.1 });
}

/* 옥상 설비 — 실외기 · 화분 · 태양광 (용도별 개성) */
function roofKit(ctx, o = {}) {
  const { W, D, H, box } = ctx;
  const y = B0 + H + 0.24;
  const cz = -D * 0.28;
  if (o.ac) {
    box(1.15, 0.5, 0.72, M(0xE4DED2, { rough: 0.8 }), { x: W * 0.28, y: y + 0.26, z: cz });
    for (let i = 0; i < 4; i++) box(0.95, 0.03, 0.03, M(0x9BA0A6, { rough: 0.5 }), { x: W * 0.28, y: y + 0.1 + i * 0.09, z: cz + 0.34 });
  }
  if (o.planter) {
    box(1.7, 0.34, 0.6, STONEM(), { x: -W * 0.3, y: y + 0.18, z: cz });
    for (let i = 0; i < 4; i++) box(0.26, 0.3, 0.26, i % 2 ? LEAF2() : LEAF(), { x: -W * 0.3 - 0.6 + i * 0.4, y: y + 0.44, z: cz, sy: 0.8 });
  }
  if (o.solar) {
    for (let i = 0; i < 3; i++) box(1.5, 0.06, 0.95, M(0x4C5C6E, { rough: 0.35, metal: 0.3 }), { x: -W * 0.16 + i * 1.62, y: y + 0.42, z: cz, rx: -0.28 });
  }
}

/* 벽 조명 · 플로어 램프 */
function wallSconce(ctx, x, y, z, ry = 0) {
  ctx.box(0.1, 0.26, 0.07, WALM(), { x, y, z, ry });
  ctx.box(0.08, 0.2, 0.06, LAMP(), { x: x + Math.sin(ry) * 0.05, y, z: z + Math.cos(ry) * 0.05, ry });
}
function floorLamp(ctx, x, z, h = 1.5) {
  ctx.cyl(0.02, 0.02, h, M(0x4B443C, { rough: 0.6 }), { x, y: B0 + h / 2, z }, 8);
  ctx.cyl(0.16, 0.2, 0.2, LAMP(), { x, y: B0 + h + 0.06, z }, 12);
  ctx.cyl(0.2, 0.2, 0.03, M(0x4B443C, { rough: 0.6 }), { x, y: B0 + 0.02, z }, 12);
}

/* 오크 루버 파티션 */
function louverPanel(ctx, x, z, ry, w = 2.6, h = 1.9, n = 9) {
  ctx.box(w, 0.08, 0.09, WALM(), { x, y: B0 + h + 0.04, z, ry });
  for (let i = 0; i < n; i++) {
    const o = -w / 2 + (w / (n - 1)) * i;
    ctx.box(0.05, h, 0.09, OAKLM(), { x: x + o * Math.cos(ry), y: B0 + h / 2, z: z - o * Math.sin(ry), ry });
  }
  ctx.cs(x, z, w + 0.2, 0.5);
}

/* 유리 진열 케이스 · 카운터 공통 */
function counter(ctx, x, z, w, o = {}) {
  const d = o.d ?? 0.62, h = o.h ?? 0.95, ry = o.ry ?? 0;
  ctx.box(w, h, d, o.mat ?? OAKM(), { x, y: B0 + h / 2, z, ry });
  ctx.box(w + 0.08, 0.07, d + 0.08, o.top ?? IVOM(), { x, y: B0 + h + 0.035, z, ry });
  ctx.cs(x, z, w + 0.15, d + 0.15);
}

function buildMeeting(def) {
  const ctx = makeCtx(def);
  const { B, W, D, H } = ctx;
  const acc = M(def.accent ?? 0xD98C6A, { rough: 0.72 });
  const R = Math.min(W, D) / 2 + 0.15;
  const wallMat = new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.82, side: THREE.DoubleSide });
  const linerMat = new THREE.MeshStandardMaterial({ color: 0xFBF5E9, roughness: 0.94, side: THREE.DoubleSide });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xD9EDEE, transparent: true, opacity: 0.3, roughness: 0.12, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false });
  /* 기단 · 원형 마루 */
  B.add(new THREE.CylinderGeometry(R + 0.95, R + 1.1, 0.4, 44), STONEM(), { y: 0.06 });
  B.add(new THREE.CylinderGeometry(R + 0.6, R + 0.6, 0.18, 44), IVOM(), { y: 0.32 });
  B.add(new THREE.CylinderGeometry(R + 0.12, R + 0.12, 0.2, 44), OAKM(), { y: B0 + 0.06 });
  B.add(new THREE.CylinderGeometry(R - 0.02, R - 0.02, 0.02, 44), OAKLM(), { y: B0 + 0.17 });
  /* 유리 드럼 — 앞면 120° 개방 */
  B.add(new THREE.CylinderGeometry(R, R, H, 44, 1, true, Math.PI / 3, Math.PI * 4 / 3), wallMat, { y: B0 + H / 2 });
  B.add(new THREE.CylinderGeometry(R - 0.08, R - 0.08, H - 0.16, 44, 1, true, Math.PI / 3, Math.PI * 4 / 3), linerMat, { y: B0 + H / 2 });
  B.add(new THREE.CylinderGeometry(R + 0.02, R + 0.02, 1.05, 44, 1, true, Math.PI / 3, Math.PI * 4 / 3), glassMat, { y: B0 + H - 0.66 });
  /* 오크 수직 핀 — 드럼을 감싸는 리조트 리듬 */
  for (let i = 0; i < 26; i++) {
    const a = Math.PI / 3 + (Math.PI * 4 / 3) * (i / 25);
    ctx.box(0.08, H - 0.4, 0.14, OAKM(), { x: Math.sin(a) * (R + 0.07), y: B0 + (H - 0.4) / 2 + 0.1, z: Math.cos(a) * (R + 0.07), ry: a });
  }
  B.add(new THREE.TorusGeometry(R + 0.06, 0.11, 6, 56), IVOM(), { y: B0 + H, rx: Math.PI / 2 });
  B.add(new THREE.TorusGeometry(R + 0.06, 0.13, 6, 56), OAKM(), { y: B0 + H - 0.34, rx: Math.PI / 2 });
  B.add(new THREE.TorusGeometry(R + 0.05, 0.15, 6, 56), IVOM(), { y: B0 + 0.1, rx: Math.PI / 2 });
  /* 유리 돔 — 낮은 반구 */
  const domeGlass = new THREE.MeshStandardMaterial({ color: 0xD5EBEE, transparent: true, opacity: 0.2, roughness: 0.06, metalness: 0.12, side: THREE.DoubleSide, depthWrite: false });
  B.add(new THREE.SphereGeometry(1, 34, 16, 0, Math.PI * 2, 0, Math.PI / 2), domeGlass, { y: B0 + H + 0.02, sx: R + 0.5, sy: 1.55, sz: R + 0.5 });
  for (let i = 0; i < 8; i++) B.add(new THREE.TorusGeometry(R + 0.48, 0.045, 5, 20, Math.PI / 2), OAKM(), { y: B0 + H + 0.02, ry: (i / 8) * Math.PI * 2, sy: 1.55 / (R + 0.5) });
  B.add(new THREE.CylinderGeometry(0.11, 0.11, 0.22, 10), IVOM(), { y: B0 + H + 1.66 });
  B.add(new THREE.SphereGeometry(0.17, 12, 10), M(0xE0B368, { metal: 0.5, rough: 0.35 }), { y: B0 + H + 1.82 });
  /* 원형 회의 테이블(타원) + 10석 */
  B.add(new THREE.CylinderGeometry(1.62, 1.62, 0.1, 40), M(0xF8F1E3, { rough: 0.55 }), { y: B0 + 0.78, sx: 1.28 });
  B.add(new THREE.CylinderGeometry(1.55, 1.55, 0.06, 40), OAKM(), { y: B0 + 0.72, sx: 1.28 });
  B.add(new THREE.CylinderGeometry(0.2, 0.28, 0.7, 16), WALM(), { y: B0 + 0.4 });
  B.add(new THREE.CylinderGeometry(0.72, 0.78, 0.06, 24), WALM(), { y: B0 + 0.06 });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.16;
    chair(ctx, Math.sin(a) * 2.35 * 1.12, Math.cos(a) * 2.35, a + Math.PI, 0xE6DBC6);
  }
  /* 벽면 화면 · 사이드보드 · 커피 코너 */
  wallPanel(ctx, 0, B0 + 1.62, -R + 0.2, 0, 3.5, 1.5, 'MEETING', '전략 회의 · 협업 기록', '#D98C6A');
  counter(ctx, -R + 0.62, 1.75, 2.0, { h: 0.92, d: 0.6, ry: Math.PI / 2 });
  for (let i = 0; i < 3; i++) ctx.cyl(0.07, 0.06, 0.1, M(0xFFFFFF, { rough: 0.6 }), { x: -R + 0.62, y: B0 + 1.05, z: 1.15 + i * 0.3 }, 10);
  ctx.box(0.42, 0.34, 0.3, M(0x6B737A, { rough: 0.35, metal: 0.5 }), { x: -R + 0.62, y: B0 + 1.12, z: 2.55 });
  bookshelf(ctx, R - 0.72, -1.5, -Math.PI / 2, { w: 1.7, h: 1.55, color: 0xEFE3D1 });
  /* 흡음 패널 — 패브릭 */
  for (let i = 0; i < 3; i++) {
    ctx.box(0.9, 1.1, 0.07, MAT('FABRIC', [0xE7D6C6, 0xE2E5D8, 0xE8DFD2][i], { rough: 0.98 }), { x: -1.9 + i * 1.0, y: B0 + 1.55, z: -R + 0.28, ry: 0 });
  }
  plant(ctx, R - 0.85, 2.0, 1.0);
  plant(ctx, -R + 0.85, -2.2, 0.9);
  rug(ctx, 0, 0.2, 5.0, 3.6, 0xEDE3D2);
  pendant(ctx, -1.5, -1.6, B0 + H - 0.6);
  pendant(ctx, 1.5, -1.6, B0 + H - 0.6);
  pendant(ctx, 0, 1.6, B0 + H - 0.6);
  B.build(ctx.g);
  buildingSign(ctx);
}

function buildPoniq(def) {
  const ctx = makeCtx(def);
  const { box, B, W, D, H } = ctx;
  const acc = M(def.accent ?? 0xD6457F, { rough: 0.62 });
  const accL = M(0xF3B8CC, { rough: 0.7 });
  shell(ctx);
  oakFloor(ctx);
  frontGlass(ctx, { y0: B0 + 2.1, y1: B0 + H - 0.42 });
  glassSide(ctx, 1, { z0: 0.4, z1: D / 2 - 0.9, y0: B0 + 0.4, y1: B0 + H - 0.5 });
  canopy(ctx, { w: 3.2, x: 1.2 });
  /* 브랜드 진열 벽 — 백라이트 선반 */
  box(3.2, 2.1, 0.16, WALM(), { x: -W / 2 + 1.75, y: B0 + 1.15, z: -D / 2 + 0.42 });
  for (let r = 0; r < 4; r++) {
    box(3.0, 0.05, 0.34, OAKM(), { x: -W / 2 + 1.75, y: B0 + 0.55 + r * 0.5, z: -D / 2 + 0.62 });
    box(2.9, 0.03, 0.03, LAMP(), { x: -W / 2 + 1.75, y: B0 + 0.58 + r * 0.5, z: -D / 2 + 0.46 });
    for (let i = 0; i < 5; i++) {
      const cols = [0xD6457F, 0xF3B8CC, 0xFFFFFF, 0xE8CBD6, 0xC23A6E];
      box(0.26, 0.19, 0.22, M(cols[(i + r) % 5], { rough: 0.6 }), { x: -W / 2 + 0.55 + i * 0.56, y: B0 + 0.68 + r * 0.5, z: -D / 2 + 0.62 });
    }
  }
  /* 제품 스탠드(마네킹 헤드) — 마그네틱 속눈썹 라인 */
  [[-1.4, 1.5], [0.0, 1.5]].forEach(([x, z], i) => {
    B.add(new THREE.CylinderGeometry(0.34, 0.4, 0.62, 18), IVOM(), { x, y: B0 + 0.31, z });
    B.add(new THREE.SphereGeometry(0.3, 20, 16), M(0xF2E4D8, { rough: 0.55 }), { x, y: B0 + 0.95, z, sy: 1.12 });
    B.add(new THREE.BoxGeometry(0.06, 0.03, 0.02), acc, { x: x - 0.11, y: B0 + 1.05, z: z + 0.27 });
    B.add(new THREE.BoxGeometry(0.06, 0.03, 0.02), acc, { x: x + 0.11, y: B0 + 1.05, z: z + 0.27 });
    B.add(new THREE.BoxGeometry(0.26, 0.02, 0.02), accL, { x, y: B0 + 0.88, z: z + 0.29 });
  });
  /* 출고 · 패킹 테이블 + 롤링 랙 */
  desk(ctx, 2.0, -2.0, 0, { w: 2.8, monitors: 1, papers: true, mug: true, chairColor: 0xE8CBD6 });
  for (let i = 0; i < 3; i++) box(0.4, 0.26, 0.3, M(0xE9C3CF, { rough: 0.7 }), { x: 1.2 + i * 0.5, y: B0 + 0.94, z: -1.5 });
  for (const [x, z] of [[W / 2 - 1.2, -2.6], [W / 2 - 1.2, -1.5]]) {
    box(0.9, 0.05, 0.55, METAL(), { x, y: B0 + 1.15, z });
    box(0.9, 0.05, 0.55, METAL(), { x, y: B0 + 0.6, z });
    for (const dz of [-0.24, 0.24]) for (const dx of [-0.4, 0.4]) ctx.cyl(0.02, 0.02, 1.15, METAL(), { x: x + dx, y: B0 + 0.58, z: z + dz }, 6);
    box(0.5, 0.3, 0.4, M(0xF3DCE4, { rough: 0.8 }), { x, y: B0 + 1.34, z });
  }
  /* 계산 · 상담 카운터 */
  counter(ctx, 2.4, 1.4, 2.4, { h: 1.0, d: 0.66, ry: -0.1 });
  box(0.34, 0.24, 0.02, SCREEN(), { x: 2.1, y: B0 + 1.16, z: 1.2, ry: -0.1 });
  for (let i = 0; i < 3; i++) box(0.22, 0.3, 0.2, M([0xFFFFFF, 0xF3B8CC, 0xC23A6E][i], { rough: 0.6 }), { x: 2.9 + i * 0.28, y: B0 + 1.18, z: 1.62, ry: -0.1 });
  /* 포토 스튜디오 코너 */
  box(1.7, 2.0, 0.06, M(0xF1E7E9, { rough: 0.95 }), { x: -W / 2 + 1.2, y: B0 + 1.1, z: 2.4 });
  ctx.cyl(0.05, 0.05, 1.9, METAL(), { x: -W / 2 + 2.2, y: B0 + 0.95, z: 2.9 }, 8);
  B.add(new THREE.TorusGeometry(0.34, 0.06, 8, 20), M(0xFFF6E6, { emis: 0xFFE7C4, emisI: 0.8, rough: 0.5 }), { x: -W / 2 + 2.2, y: B0 + 1.9, z: 2.9 });
  wallPanel(ctx, 1.5, B0 + 1.9, -D / 2 + 0.34, 0, 2.6, 1.0, 'PONIQ', '제품 · 물류 · 상세페이지', '#D6457F');
  rug(ctx, 1.4, 0.4, 3.0, 1.8, 0xF1E4E6);
  plant(ctx, -W / 2 + 0.95, 3.2, 1.0);
  plant(ctx, W / 2 - 0.85, -3.2, 0.9);
  pendant(ctx, 2.0, -1.9, B0 + 2.5);
  pendant(ctx, -1.0, 1.4, B0 + 2.5);
  roofResort(ctx, { cover: 0.54 });
  roofKit(ctx, { ac: true, planter: true });
  B.build(ctx.g);
  buildingSign(ctx);
}

function buildAutomation(def) {
  const ctx = makeCtx(def);
  const { box, B, W, D, H } = ctx;
  const acc = M(def.accent ?? 0x128C7E, { rough: 0.6 });
  shell(ctx);
  oakFloor(ctx);
  frontGlass(ctx, { x0: -W / 2 + 2.9, x1: W / 2 - 0.52, y0: B0 + 2.05, y1: B0 + H - 0.42 });
  canopy(ctx, { w: 3.0, x: -1.4 });
  /* 서버 랙 + 케이블 트레이 */
  [-W / 2 + 1.0, -W / 2 + 1.85].forEach((x) => {
    serverRack(ctx, x, -D / 2 + 0.9, 0);
    serverRack(ctx, x, -D / 2 + 1.65, 0);
  });
  box(W - 1.2, 0.12, 0.3, WALM(), { y: B0 + H - 0.3, z: -D / 2 + 1.3 });
  for (let i = 0; i < 6; i++) box(0.05, 0.16, 0.26, M(0x2F3A42, { rough: 0.6 }), { x: -2.6 + i * 0.9, y: B0 + H - 0.2, z: -D / 2 + 1.3 });
  /* 컨베이어 + 로봇 암 */
  box(5.0, 0.16, 0.85, M(0x59636B, { rough: 0.6 }), { x: 0.5, y: B0 + 0.84, z: 2.0 });
  for (let i = 0; i < 9; i++) {
    B.add(new THREE.CylinderGeometry(0.12, 0.12, 0.88, 10), M(0x9AA3AA, { rough: 0.4, metal: 0.6 }), { x: -1.7 + i * 0.55, y: B0 + 0.86, z: 2.0, rz: Math.PI / 2 });
  }
  [-1.2, 2.2].forEach(x => [-0.32, 0.32].forEach(z => box(0.1, 0.84, 0.1, METAL(), { x, y: B0 + 0.42, z: 2.0 + z })));
  for (let i = 0; i < 4; i++) box(0.34, 0.2, 0.28, M([0xE8CBB6, 0xD7E3DA, 0xEAD7E4, 0xF0E3C8][i], { rough: 0.7 }), { x: -1.2 + i * 0.8, y: B0 + 1.04, z: 2.0 });
  const armMat = M(0xD6A13C, { rough: 0.45, metal: 0.35 });
  B.add(new THREE.CylinderGeometry(0.28, 0.38, 0.34, 14), armMat, { x: 2.8, y: B0 + 0.44, z: 1.4 });
  B.add(new THREE.CylinderGeometry(0.1, 0.1, 0.95, 10), armMat, { x: 2.8, y: B0 + 1.0, z: 1.4, rz: 0.35 });
  B.add(new THREE.CylinderGeometry(0.08, 0.08, 0.85, 10), armMat, { x: 3.08, y: B0 + 1.56, z: 1.4, rz: -0.5 });
  B.add(new THREE.BoxGeometry(0.2, 0.15, 0.28), DARK(), { x: 3.34, y: B0 + 1.88, z: 1.4 });
  /* 관제 데스크 — 3화면 */
  desk(ctx, 0.4, -1.5, 0, { w: 2.8, monitors: 2, papers: true, mug: true, chairColor: 0xCFE0DA });
  box(0.62, 0.38, 0.05, SCREEN(), { x: 1.45, y: B0 + 1.12, z: -1.72, ry: -0.5 });
  desk(ctx, 3.2, -1.7, -0.35, { w: 1.7, monitors: 1 });
  wallPanel(ctx, 0.8, B0 + 1.95, -D / 2 + 0.34, 0, 2.9, 1.15, 'AUTOMATION', '콘텐츠 제작 · 시스템 관제', '#128C7E');
  /* 상태 보드 — 루틴 신호등(연출, 수치 없음) */
  box(1.3, 0.8, 0.06, M(0x2B3238, { rough: 0.5 }), { x: W / 2 - 1.3, y: B0 + 1.9, z: -D / 2 + 0.4, ry: 0 });
  [0x7ECB9A, 0xE8C377, 0xD98C6A].forEach((c, i) => {
    B.add(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 12), M(c, { emis: c, emisI: 0.6, rough: 0.5 }), { x: W / 2 - 1.65 + i * 0.35, y: B0 + 2.05, z: -D / 2 + 0.36, rx: Math.PI / 2 });
  });
  box(0.06, 1.9, 2.0, GLASS(), { x: -0.9, y: B0 + 1.15, z: -2.45 });
  rug(ctx, 0.5, 0.3, 3.0, 1.6, 0xE1E9E2);
  plant(ctx, W / 2 - 0.85, 3.1, 1.05);
  plant(ctx, -W / 2 + 0.9, 3.1, 0.9);
  pendant(ctx, 0.4, -1.3, B0 + 2.45);
  pendant(ctx, 3.2, -1.5, B0 + 2.45);
  roofResort(ctx, { cover: 0.55 });
  roofKit(ctx, { ac: true, solar: true });
  B.build(ctx.g);
  buildingSign(ctx);
}

function buildRevenue(def) {
  const ctx = makeCtx(def);
  const { box, B, W, D, H } = ctx;
  const acc = M(def.accent ?? 0xE5A21C, { rough: 0.62 });
  shell(ctx);
  oakFloor(ctx);
  frontGlass(ctx, { y0: B0 + 2.1, y1: B0 + H - 0.42 });
  glassSide(ctx, -1, { z0: -0.6, z1: D / 2 - 0.9 });
  canopy(ctx, { w: 3.0, x: 0.6 });
  /* 대시보드 월 — 3분할 (수치는 연동 대기 표기) */
  wallPanel(ctx, -0.6, B0 + 1.85, -D / 2 + 0.34, 0, 2.1, 1.3, 'REVENUE', '수익 현황 · 연동 대기', '#E5A21C');
  wallPanel(ctx, 1.9, B0 + 1.85, -D / 2 + 0.34, 0, 1.7, 1.3, 'SETTLE', '정산 · 채널별 집계', '#D9A64C');
  /* 스탠딩 데스크 + 데스크 */
  box(2.6, 0.06, 0.85, OAKM(), { x: -1.2, y: B0 + 1.06, z: -1.5 });
  [-2.3, -0.1].forEach(x => [-0.3, 0.3].forEach(z => box(0.07, 1.03, 0.07, METAL(), { x, y: B0 + 0.52, z: -1.5 + z })));
  monitor(ctx, -1.6, B0 + 1.12, -1.7, 0, 1);
  monitor(ctx, -0.8, B0 + 1.12, -1.7, 0, 1);
  chair(ctx, -1.2, -0.6, Math.PI, 0xE6D8C1);
  desk(ctx, 2.2, -1.6, 0, { w: 2.0, monitors: 1, papers: true, chairColor: 0xE6D8C1 });
  /* 유리 회의 노ook */
  box(0.05, 1.9, 2.2, GLASS(), { x: W / 2 - 1.9, y: B0 + 1.15, z: -1.4 });
  tableRound(ctx, W / 2 - 0.95, 1.2, 0.66, 0.44, 0xF6EBD6);
  chair(ctx, W / 2 - 1.85, 1.2, Math.PI / 2, 0xE6D8C1);
  chair(ctx, W / 2 - 0.1, 1.2, -Math.PI / 2, 0xE6D8C1);
  /* 서류 월 · 집계 캐비닛 */
  for (let i = 0; i < 3; i++) box(0.7, 0.9, 0.42, IVOM(), { x: -W / 2 + 0.75, y: B0 + 0.66, z: -2.4 + i * 0.95 });
  rug(ctx, 0.2, 0.1, 3.2, 2.0, 0xF1E6CF);
  plant(ctx, -W / 2 + 0.9, 3.0, 1.0);
  plant(ctx, W / 2 - 0.95, 3.0, 0.9);
  pendant(ctx, -1.2, -1.3, B0 + 2.4);
  pendant(ctx, 2.2, -1.4, B0 + 2.4);
  roofResort(ctx, { cover: 0.58 });
  roofKit(ctx, { solar: true, planter: true });
  B.build(ctx.g);
  buildingSign(ctx);
}

function buildLearning(def) {
  const ctx = makeCtx(def);
  const { box, B, W, D, H } = ctx;
  const acc = M(def.accent ?? 0x3F9C6B, { rough: 0.68 });
  shell(ctx);
  oakFloor(ctx);
  frontGlass(ctx, { y0: B0 + 2.15, y1: B0 + H - 0.42 });
  canopy(ctx, { w: 3.6, x: 0.4 });
  /* 책장 벽 */
  [-2.4, -0.35, 1.7].forEach(x => bookshelf(ctx, x, -D / 2 + 0.5, 0, { w: 1.85, h: 2.25, color: 0xEFE0C8 }));
  /* 긴 학습 테이블 + 6석 */
  box(4.4, 0.08, 1.05, M(0xF8F1E4, { rough: 0.55 }), { x: -0.9, y: B0 + 0.78, z: 0.2 });
  box(4.4, 0.05, 0.06, WALM(), { x: -0.9, y: B0 + 0.72, z: 0.2 });
  [-2.9, 1.1].forEach(x => [-0.34, 0.34].forEach(z => box(0.09, 0.75, 0.09, WALM(), { x, y: B0 + 0.38, z: 0.2 + z })));
  [-2.5, -1.35, -0.2].forEach((x) => {
    monitor(ctx, x, B0 + 0.84, -0.05, 0, 0.78);
    chair(ctx, x, 1.05, Math.PI, 0xDCE3D6);
    box(0.22, 0.02, 0.28, M(0xFFFFFF, { rough: 0.9 }), { x: x + 0.36, y: B0 + 0.84, z: 0.28 });
  });
  /* 강의 · 협업 스텝 */
  B.add(new THREE.CylinderGeometry(0.8, 0.8, 0.28, 26), OAKM(), { x: 2.7, y: B0 + 0.14, z: 2.0 });
  tableRound(ctx, 2.7, 2.0, 0.72, 0.44, 0xF2E6CF);
  chair(ctx, 1.8, 2.0, Math.PI / 2, 0xDCE3D6);
  chair(ctx, 3.6, 2.0, -Math.PI / 2, 0xDCE3D6);
  whiteboard(ctx, -W / 2 + 1.1, -1.7, 0.65, 1.8, 1.0);
  /* 리딩 라운지 */
  sofa(ctx, 1.4, -2.5, Math.PI, { w: 1.8, color: 0xD8E0D2, color2: 0xE9EFE3 });
  tableRound(ctx, 1.4, -1.5, 0.36, 0.36, 0xF6EFE2);
  floorLamp(ctx, 2.6, -2.9, 1.45);
  rug(ctx, 1.4, -1.6, 2.6, 2.2, 0xE7EDDE);
  /* 앞 캐노피 아래 야외 학습 데크 */
  box(3.2, 0.16, 1.4, OAKLM(), { y: B0 + 0.06, z: D / 2 + 1.35 });
  plant(ctx, -W / 2 + 0.9, 3.1, 1.0);
  plant(ctx, W / 2 - 0.9, -3.2, 0.9);
  pendant(ctx, -1.8, 0.2, B0 + 2.55);
  pendant(ctx, 0.0, 0.2, B0 + 2.55);
  roomTag(ctx, '러닝 데스크', -0.9, B0 + 2.35, -D / 2 + 0.28, 0, 1.8);
  roofResort(ctx, { cover: 0.52 });
  roofKit(ctx, { planter: true, solar: false });
  B.build(ctx.g);
  buildingSign(ctx);
}

function buildInvestment(def) {
  const ctx = makeCtx(def);
  const { B, W, D, H } = ctx;
  const acc = M(def.accent ?? 0x3D6FD0, { rough: 0.62 });
  const R = Math.min(W, D) / 2 + 0.1;
  const wallMat = new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.8, side: THREE.DoubleSide });
  const linerMat = new THREE.MeshStandardMaterial({ color: 0xFBF5E9, roughness: 0.94, side: THREE.DoubleSide });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xD7E5F2, transparent: true, opacity: 0.3, roughness: 0.12, metalness: 0.15, side: THREE.DoubleSide, depthWrite: false });
  B.add(new THREE.CylinderGeometry(R + 0.95, R + 1.1, 0.4, 8), STONEM(), { y: 0.06, ry: Math.PI / 8 });
  B.add(new THREE.CylinderGeometry(R + 0.6, R + 0.6, 0.16, 8), IVOM(), { y: 0.32, ry: Math.PI / 8 });
  B.add(new THREE.CylinderGeometry(R + 0.1, R + 0.1, 0.2, 8), OAKM(), { y: B0 + 0.05, ry: Math.PI / 8 });
  B.add(new THREE.CylinderGeometry(R - 0.05, R - 0.05, 0.02, 8), OAKLM(), { y: B0 + 0.17, ry: Math.PI / 8 });
  B.add(new THREE.CylinderGeometry(R, R, H, 8, 1, true, Math.PI / 3, Math.PI * 4 / 3), wallMat, { y: B0 + H / 2, ry: Math.PI / 8 });
  B.add(new THREE.CylinderGeometry(R - 0.07, R - 0.07, H - 0.14, 8, 1, true, Math.PI / 3, Math.PI * 4 / 3), linerMat, { y: B0 + H / 2, ry: Math.PI / 8 });
  B.add(new THREE.CylinderGeometry(R + 0.03, R + 0.03, 0.9, 8, 1, true, Math.PI / 3, Math.PI * 4 / 3), glassMat, { y: B0 + H - 0.6, ry: Math.PI / 8 });
  B.add(new THREE.CylinderGeometry(R + 0.05, R + 0.05, 0.14, 8), IVOM(), { y: B0 + H - 0.02, ry: Math.PI / 8 });
  B.add(new THREE.CylinderGeometry(R + 0.05, R + 0.05, 0.12, 8), IVOM(), { y: B0 + 0.2, ry: Math.PI / 8 });
  /* 오크 수직 핀 — 8각 파사드 */
  for (let i = 0; i < 16; i++) {
    const a = Math.PI / 3 + (Math.PI * 4 / 3) * (i / 15) + Math.PI / 8;
    ctx.box(0.07, H - 0.5, 0.12, OAKM(), { x: Math.sin(a) * (R + 0.06), y: B0 + (H - 0.5) / 2 + 0.16, z: Math.cos(a) * (R + 0.06), ry: a });
  }
  /* 링 지붕 + 옥상 관측 돔 */
  B.add(new THREE.RingGeometry(R - 0.5, R + 0.34, 8, 1, Math.PI / 8), OAKM(), { y: B0 + H + 0.14, rx: -Math.PI / 2 });
  B.add(new THREE.TorusGeometry(R + 0.3, 0.06, 6, 8), IVOM(), { y: B0 + H + 0.36, rx: Math.PI / 2, ry: Math.PI / 8 });
  B.add(new THREE.SphereGeometry(0.8, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), M(0xEDE7DA, { rough: 0.85 }), { x: 1.0, y: B0 + H + 0.28, z: -1.2, sy: 0.75 });
  B.add(new THREE.SphereGeometry(0.55, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), M(0x9FB6C9, { rough: 0.3, metal: 0.3 }), { x: 1.0, y: B0 + H + 0.55, z: -1.2, sy: 0.8 });
  B.add(new THREE.CylinderGeometry(0.035, 0.035, 1.9, 8), METAL(), { x: -1.6, y: B0 + H + 0.95, z: -1.4 });
  B.add(new THREE.SphereGeometry(0.09, 8, 8), M(0xE0574A, { emis: 0xB33A2F, emisI: 0.5 }), { x: -1.6, y: B0 + H + 1.92, z: -1.4 });
  /* 차트 월 — 3면 (수치는 연동 대기) */
  wallPanel(ctx, 0, B0 + 1.78, -R + 0.3, 0, 2.4, 1.4, 'INVEST', '투자 리서치 · 복기 기록', '#3D6FD0');
  wallPanel(ctx, -1.9, B0 + 1.78, -R + 0.55, Math.PI / 4, 1.5, 1.1, 'CHART', '관심종목 · 연동 대기', '#6E8FD8');
  /* 멀티 모니터 데스크 2 */
  desk(ctx, 0, -1.5, 0, { w: 2.6, monitors: 2, papers: true, chairColor: 0xD5DDEA });
  desk(ctx, 2.2, 0.3, -0.85, { w: 1.8, monitors: 2, chairColor: 0xD5DDEA });
  /* 라운지 · 아카이브 */
  sofa(ctx, -2.4, 1.2, 0.5, { w: 1.7, color: 0xC9D3E8, color2: 0xDDE4F2 });
  tableRound(ctx, -1.4, 2.2, 0.46, 0.4, 0xF3EEE1);
  bookshelf(ctx, -R + 0.55, 1.9, Math.PI / 2, { w: 1.7, h: 1.7, color: 0xD9DFEA });
  rug(ctx, 0.3, 0.4, 3.0, 2.0, 0xE4E8EF);
  plant(ctx, R - 0.8, -0.9, 1.0);
  floorLamp(ctx, -R + 1.1, 0.2, 1.4);
  pendant(ctx, 0, -1.2, B0 + H - 0.55);
  pendant(ctx, 2.0, 0.2, B0 + H - 0.55);
  B.build(ctx.g);
  buildingSign(ctx);
}

function buildCafe(def) {
  const ctx = makeCtx(def);
  const { box, B, W, D, H } = ctx;
  const acc = M(def.accent ?? 0xE9735A, { rough: 0.66 });
  shell(ctx);
  oakFloor(ctx);
  frontGlass(ctx, { y0: B0 + 2.05, y1: B0 + H - 0.4 });
  canopy(ctx, { w: 3.2, x: -0.6, z: D / 2 + 0.8 });
  /* 바 카운터 — 오크 전면 + 대리석 상판 */
  box(4.2, 0.9, 0.66, OAKM(), { x: -0.9, y: B0 + 0.45, z: -2.6 });
  box(4.4, 0.08, 0.8, M(0xF7F1E6, { rough: 0.4 }), { x: -0.9, y: B0 + 0.94, z: -2.6 });
  box(4.0, 0.4, 0.5, WALM(), { x: -0.9, y: B0 + 0.22, z: -2.6 });
  /* 에스프레소 머신 · 그라인더 · 페이스트리 케이스 */
  box(0.6, 0.4, 0.42, M(0x6B737A, { rough: 0.35, metal: 0.55 }), { x: -2.35, y: B0 + 1.18, z: -2.58 });
  box(0.48, 0.07, 0.28, M(0xB9BEC4, { rough: 0.3, metal: 0.7 }), { x: -2.35, y: B0 + 1.0, z: -2.45 });
  ctx.cyl(0.1, 0.1, 0.28, M(0x3C444C, { rough: 0.5 }), { x: -1.85, y: B0 + 1.12, z: -2.6 }, 12);
  box(1.0, 0.42, 0.5, M(0xE9F1F2, { rough: 0.2, opacity: 0.55 }), { x: 0.2, y: B0 + 1.19, z: -2.55 });
  for (let i = 0; i < 3; i++) ctx.cyl(0.09, 0.09, 0.09, M(0xE8C9A8, { rough: 0.8 }), { x: -0.15 + i * 0.3, y: B0 + 1.06, z: -2.55 }, 10);
  /* 컵 선반 · 백바 */
  for (let r = 0; r < 2; r++) {
    box(2.6, 0.05, 0.3, OAKM(), { x: 0.6, y: B0 + 1.55 + r * 0.4, z: -D / 2 + 0.5 });
    for (let i = 0; i < 6; i++) B.add(new THREE.CylinderGeometry(0.065, 0.055, 0.09, 10), M([0xFFFFFF, 0xEFE6D6, 0xE4D7C4][i % 3], { rough: 0.6 }), { x: -0.5 + i * 0.42, y: B0 + 1.62 + r * 0.4, z: -D / 2 + 0.5 });
  }
  /* 라운지 소파 2 + 테이블 */
  sofa(ctx, -2.0, 0.9, 0.18, { w: 1.9, color: 0xEBD6C6, color2: 0xF8EADC });
  sofa(ctx, 1.7, 0.9, -0.18, { w: 1.9, color: 0xE3D3C2, color2: 0xF4E8DB });
  tableRound(ctx, -0.2, 1.85, 0.58, 0.42, 0xF8EFE0);
  rug(ctx, -0.2, 1.0, 3.4, 2.2, 0xF3E2D4);
  bookshelf(ctx, 2.6, -D / 2 + 0.5, 0, { w: 2.0, h: 1.7, color: 0xF0DCD0 });
  /* 야외 테라스 — 오크 데크 */
  box(6.0, 0.18, 3.2, OAKLM(), { x: -1.4, y: B0 + 0.06, z: D / 2 + 2.0 });
  for (let i = 0; i < 9; i++) box(0.05, 0.02, 3.2, WALM(), { x: -4.2 + i * 0.72, y: B0 + 0.17, z: D / 2 + 2.0 });
  [[-3.4, D / 2 + 1.5], [-1.8, D / 2 + 2.7], [-0.2, D / 2 + 1.6]].forEach(([x, z], i) => {
    B.add(new THREE.CylinderGeometry(0.05, 0.06, 1.9, 8), WALM(), { x, y: B0 + 1.0, z });
    B.add(new THREE.ConeGeometry(0.9, 0.4, 8), M(i % 2 ? 0xF7E7CF : 0xF0C9B4, { rough: 0.85 }), { x, y: B0 + 1.95, z });
    tableRound(ctx, x, z, 0.4, 0.4, 0xF9F0E2);
    chair(ctx, x - 0.75, z, Math.PI / 2, 0xEFE0CB);
    chair(ctx, x + 0.75, z, -Math.PI / 2, 0xEFE0CB);
  });
  for (let i = 0; i < 6; i++) B.add(new THREE.SphereGeometry(0.06, 8, 6), LAMP(), { x: -4.0 + i * 1.25, y: B0 + 2.15, z: D / 2 + 3.6 });
  plant(ctx, -W / 2 + 0.9, 2.9, 1.0);
  plant(ctx, W / 2 - 0.85, 2.9, 1.0);
  pendant(ctx, -1.8, 0.9, B0 + 2.1);
  pendant(ctx, 1.6, 0.9, B0 + 2.1);
  pendant(ctx, -0.2, 1.9, B0 + 2.1);
  roomTag(ctx, '카페 라운지', 0, B0 + 2.3, D / 2 + 0.02, 0, 1.9);
  roofResort(ctx, { cover: 0.5 });
  roofKit(ctx, { planter: true });
  B.build(ctx.g);
  buildingSign(ctx);
}

function buildResidence(def) {
  const ctx = makeCtx(def);
  const { box, B, W, D, H } = ctx;
  const acc = M(def.accent ?? 0x7A6BD0, { rough: 0.66 });
  shell(ctx);
  oakFloor(ctx);
  frontGlass(ctx, { x0: -W / 2 + 0.52, x1: 0.4, y0: B0 + 2.0, y1: B0 + H - 0.4 });
  canopy(ctx, { w: 2.8, x: 2.0 });
  /* 이층 침상 2조 */
  const bunk = (x) => {
    bed(ctx, x, -1.5, Math.PI / 2, 0xD9C9EA);
    box(2.0, 0.12, 0.12, WALM(), { x: x - 1.05, y: B0 + 1.9, z: -2.5 });
    box(2.0, 0.12, 0.12, WALM(), { x: x - 1.05, y: B0 + 1.9, z: -0.5 });
    box(0.12, 1.9, 2.0, WALM(), { x: x - 1.05, y: B0 + 0.95, z: -1.5 });
    bed(ctx, x - 1.05, -1.5, 0, 0xDCD0EA);
    ctx.cyl(0.05, 0.05, 1.9, WALM(), { x: x + 0.55, y: B0 + 0.95, z: -2.4 }, 8);
    ctx.cyl(0.05, 0.05, 1.9, WALM(), { x: x + 0.55, y: B0 + 0.95, z: -0.6 }, 8);
  };
  bunk(-W / 2 + 1.4);
  bunk(W / 2 - 1.5);
  /* 사물함 · 세탁기 */
  box(1.2, 1.75, 0.46, IVOM(), { x: 0.2, y: B0 + 0.9, z: -D / 2 + 0.45 });
  for (let i = 0; i < 4; i++) box(0.26, 0.46, 0.03, M(0xB9BCC2, { rough: 0.4, metal: 0.5 }), { x: -0.2 + i * 0.27, y: B0 + 1.3, z: -D / 2 + 0.24 });
  for (const [x, z] of [[1.7, -D / 2 + 0.6], [2.4, -D / 2 + 0.6]]) {
    box(0.62, 0.82, 0.6, M(0xF2F0EA, { rough: 0.5 }), { x, y: B0 + 0.42, z });
    B.add(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 16), M(0xB9C2C8, { rough: 0.3, metal: 0.4 }), { x, y: B0 + 0.45, z: z + 0.32, rx: Math.PI / 2 });
  }
  /* 소파 · 라운드 테이블 */
  sofa(ctx, 0.8, 2.1, Math.PI, { w: 1.9, color: 0xDCD5EA, color2: 0xEDE7F4 });
  tableRound(ctx, 0.8, 1.0, 0.42, 0.38, 0xF2EDE2);
  rug(ctx, 0.6, 0.9, 2.6, 2.2, 0xEDE4F0);
  plant(ctx, 0.0, 2.9, 0.95);
  floorLamp(ctx, 2.0, 2.9, 1.4);
  pendant(ctx, 0.9, 1.7, B0 + 2.3);
  roofResort(ctx, { cover: 0.6 });
  roofKit(ctx, { ac: true, planter: true });
  B.build(ctx.g);
  buildingSign(ctx);
}

function buildLifeHouse(def) {
  const ctx = makeCtx(def);
  const { box, B, W, D, H } = ctx;
  const acc = M(def.accent ?? 0x2FA3A8, { rough: 0.66 });
  shell(ctx);
  oakFloor(ctx);
  /* 대형 글레이징 — 앞 양쪽 */
  box(2.1, 2.3, 0.06, GLASS(), { x: -W / 2 + 1.5, y: B0 + 1.3, z: D / 2 - 0.18 });
  box(0.1, 2.45, 0.12, WALM(), { x: -W / 2 + 0.42, y: B0 + 1.3, z: D / 2 - 0.14 });
  box(0.1, 2.45, 0.12, WALM(), { x: -W / 2 + 2.58, y: B0 + 1.3, z: D / 2 - 0.14 });
  box(2.34, 0.1, 0.13, WALM(), { x: -W / 2 + 1.5, y: B0 + 2.5, z: D / 2 - 0.14 });
  box(2.1, 0.05, 0.09, WALM(), { x: -W / 2 + 1.5, y: B0 + 1.32, z: D / 2 - 0.2 });
  frontGlass(ctx, { x0: 0.6, x1: W / 2 - 0.52, y0: B0 + 2.05, y1: B0 + H - 0.4 });
  canopy(ctx, { w: 2.6, x: -2.6 });
  /* 벽난로 */
  box(1.9, 1.6, 0.44, STONEM(), { x: 1.9, y: B0 + 0.8, z: -D / 2 + 0.5 });
  box(0.9, 0.62, 0.08, M(0x3A2E24, { rough: 0.9 }), { x: 1.9, y: B0 + 0.56, z: -D / 2 + 0.74 });
  box(0.7, 0.12, 0.06, M(0xFFB25C, { emis: 0xFF9A3C, emisI: 1.1, rough: 0.6 }), { x: 1.9, y: B0 + 0.38, z: -D / 2 + 0.77 });
  box(2.1, 0.1, 0.56, OAKM(), { x: 1.9, y: B0 + 1.62, z: -D / 2 + 0.5 });
  /* 라운지 · 테이블 */
  sofa(ctx, 1.6, 0.5, Math.PI, { w: 2.2, color: 0xD8E3DC, color2: 0xEAF1EA });
  tableRound(ctx, 1.6, 1.8, 0.52, 0.36, 0xF6EFE2);
  rug(ctx, 1.4, 0.6, 3.0, 2.6, 0xE2E9E1);
  /* 기록 콘솔 · 책장 */
  counter(ctx, -W / 2 + 1.9, -D / 2 + 0.55, 2.2, { h: 0.72, d: 0.5 });
  ctx.box(0.5, 0.06, 0.36, M(0x2B3238, { rough: 0.5 }), { x: -W / 2 + 1.5, y: B0 + 0.82, z: -D / 2 + 0.55 });
  ctx.cyl(0.22, 0.22, 0.03, M(0x2B3238, { rough: 0.4 }), { x: -W / 2 + 2.3, y: B0 + 0.78, z: -D / 2 + 0.55 }, 18);
  bookshelf(ctx, -W / 2 + 0.5, 1.3, Math.PI / 2, { w: 2.0, h: 1.9, color: 0xE3D9C8 });
  floorLamp(ctx, -W / 2 + 1.2, 0.0, 1.5);
  plant(ctx, W / 2 - 1.0, 3.0, 0.95);
  /* 앞 데크 + 라운지 체어 */
  box(5.4, 0.18, 2.2, OAKLM(), { y: B0 + 0.06, z: D / 2 + 1.4 });
  [[-1.6], [1.4]].forEach(([x]) => {
    B.add(new THREE.BoxGeometry(0.7, 0.1, 1.4), M(0xF2E5D0, { rough: 0.9 }), { x, y: B0 + 0.34, z: D / 2 + 1.4, rx: -0.12 });
    B.add(new THREE.BoxGeometry(0.7, 0.46, 0.12), M(0xF2E5D0, { rough: 0.9 }), { x, y: B0 + 0.58, z: D / 2 + 2.06, rx: -0.3 });
    B.add(new THREE.BoxGeometry(0.08, 0.22, 0.5), M(0xCFB48F, { rough: 0.9 }), { x: x - 0.3, y: B0 + 0.24, z: D / 2 + 1.4 });
    B.add(new THREE.BoxGeometry(0.08, 0.22, 0.5), M(0xCFB48F, { rough: 0.9 }), { x: x + 0.3, y: B0 + 0.24, z: D / 2 + 1.4 });
  });
  roomTag(ctx, 'Life House · 비공개', 0, B0 + 2.4, D / 2 + 0.02, 0, 2.0);
  roofResort(ctx, { cover: 0.52 });
  roofKit(ctx, { planter: true });
  B.build(ctx.g);
  buildingSign(ctx);
}

