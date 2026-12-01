/**
 * Pickle AI Village — DESIGN V2.1 실루엣 빌더 (곰뎅 · 꼬미)
 * VILLAGE-CHARACTER-DESIGN-V2.1 | v2.1.0
 *
 * V2(90f84fe) 지적사항을 레퍼런스(downloads/ref-white-baby-bear.png)에 맞춰 다시 지었다.
 *  ① 목 없는 일체형 : 머리를 두꺼운 골지 터틀넥 안에 파묻고, 턱을 납작하게 눌러 목 틈을 없앤다.
 *  ② 니트 소매     : 팔 전체를 니트 소매가 덮고 끝에 코랄 골지 커프, 그 아래 앞발만 살짝.
 *  ③ 털 실루엣     : 프레넬 림 셸 + 촘촘한 플러시 범프로 매끈한 구/원통 윤곽을 지운다.
 *  ④ 순한 얼굴     : 딥 네이비 홍채 + 이중 캐치라이트, 도톰한 주둥이, 곰 미소(코밑선 + 두 아치).
 *
 * V1 6종과 인터페이스가 같아 표정 5종 · 동작 11종 · 의상 4종 · 좌석/이동 계약이 그대로 돈다.
 */

import * as THREE from 'three';
import { add, Batch } from './character-kit.mjs';
import {
  v2FurMat, v2FluffySphere, v2FluffyLathe, v2NoseMat, v2Rand, addFurShell
} from './character-materials.mjs';
import { buildFaceV2 } from './character-face-v2.mjs';

/* ------------------------------------------------------------
   공통 부품
   ------------------------------------------------------------ */

/** 라테 프로필을 높이로 보간해 실제 몸통 반지름을 돌려준다(옷 셸이 몸에 딱 붙게). */
function profileRadius(profile, y) {
  if (y <= profile[0][1]) return profile[0][0];
  for (let i = 0; i < profile.length - 1; i += 1) {
    const [r0, y0] = profile[i];
    const [r1, y1] = profile[i + 1];
    if (y >= y0 && y <= y1) {
      const t = y1 === y0 ? 0 : (y - y0) / (y1 - y0);
      return r0 + (r1 - r0) * t;
    }
  }
  return profile[profile.length - 1][0];
}

/**
 * 머리 전용 지오메트리.
 * 큰 공 그대로면 '공'처럼 보인다 — 볼을 앞·옆으로 도톰하게 밀고,
 * 아래 반구는 눌러 납작한 턱(터틀넥에 파묻히는 부분)을 만든다.
 */
const _headGeoCache = new Map();
function headGeo(r, seed, opt = {}) {
  const key = `hg2|${r}|${seed}|${opt.cheek ?? 0.10}|${opt.cheekY ?? -0.28}|${opt.chin ?? 0.02}|${opt.amp ?? 0.020}|${opt.squashBottom ?? 0.70}`;
  if (_headGeoCache.has(key)) return _headGeoCache.get(key);
  const g = v2FluffySphere(r, 56, 44, opt.amp ?? 0.020, seed).clone();
  const pos = g.attributes.position;
  const cheek = opt.cheek ?? 0.09;
  const cheekY = opt.cheekY ?? -0.28;
  const squash = opt.squashBottom ?? 0.86;
  const jaw = opt.jaw ?? 0.20;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = y / r;
    const nz = z / r;
    const c = Math.exp(-Math.pow((ny - cheekY) / 0.34, 2)) * Math.pow(Math.max(0, nz), 1.05);
    // 아래로 갈수록 오므라드는 둥근 턱 — 납작한 선반이 아니라 솜인형 턱
    const t = ny < 0 ? Math.pow(-ny, 1.35) : 0;
    const sx = (1 + cheek * c) * (1 - jaw * t);
    const sz = 1 - (jaw * 0.55) * t;
    pos.setX(i, x * sx);
    pos.setZ(i, z * sz);
    pos.setY(i, y * (ny < 0 ? squash : 1));
  }
  g.computeVertexNormals();
  g.computeBoundingSphere();
  _headGeoCache.set(key, g);
  return g;
}

/** 솜뭉치 목록을 재질별로 하나의 메시로 병합한다(장식용 정적 파츠). */
function puffBatch(parent, mat, items, castShadow = true) {
  const b = new Batch();
  for (const it of items) {
    b.add(v2FluffySphere(1, it.w ?? 14, it.h ?? 10, it.amp ?? 0.07, it.seed ?? 1), mat, {
      pos: it.pos, rot: it.rot, scale: it.scale
    });
  }
  return b.flush(parent, castShadow);
}

/** 병합 메시 위에 털 셸을 얹는다(한 번에 여러 메시). */
function shellAll(parent, meshes, color, opt = {}) {
  for (const m of meshes ?? []) addFurShell(parent, m, color, opt);
}

/* ============================================================
   1. 곰뎅 — 하얀 아기 곰 (CEO)
   ============================================================ */
function buildBearV2(def) {
  const p = def.palette;
  const fur = v2FurMat(p.body, { bump: 0.032 });
  const furSoft = v2FurMat(p.muzzle ?? p.belly, { bump: 0.020, sheen: 0.9 });
  const inner = v2FurMat(p.inner, { bump: 0.014, sheen: 0.85 });
  const toe = v2FurMat(p.bodyDark, { bump: 0.024, sheen: 0.8 });

  const r = def.head.r;
  const S = def.head.scale;
  const rx = r * S[0];
  const ry = r * S[1];
  const rz = r * S[2];

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const hipY = def.hipY;                 // 0.245
  const neckY = def.neckY;               // 0.600 — 목도리 안쪽(머리 회전축)
  const headLift = def.headLift;         // 0.230 → 머리 중심 0.830

  const torso = new THREE.Group();
  bodyPivot.add(torso);

  /* 몸통 — 스웨터 밖으로는 목도리·밑단·발만 보인다 */
  const bodyProfile = [
    [0.001, 0.232], [0.148, 0.236], [0.205, 0.260], [0.243, 0.302],
    [0.264, 0.356], [0.274, 0.412], [0.273, 0.468], [0.267, 0.520],
    [0.257, 0.566], [0.240, 0.604], [0.216, 0.634], [0.170, 0.656],
    [0.090, 0.670], [0.001, 0.676]
  ];
  const bodyMeshes = add(torso, v2FluffyLathe(bodyProfile, 48, 0.005, 3), fur);
  shellAll(torso, [bodyMeshes], p.body, { opacity: 0.45, scale: 1.018 });

  /* 다리 — 짧고 통통, 앞으로 나온 둥근 발 + 발가락 3개 */
  function leg(side) {
    const g = new THREE.Group();
    g.position.set(side * 0.112, hipY, 0.010);
    g.rotation.z = -side * 0.045;
    bodyPivot.add(g);
    const b = new Batch();
    b.add(v2FluffyLathe([
      [0.001, 0.080], [0.098, 0.070], [0.108, 0.020], [0.106, -0.040],
      [0.104, -0.100], [0.108, -0.150], [0.104, -0.180], [0.070, -0.200],
      [0.001, -0.206]
    ], 26, 0.004, 4), fur, {});
    // 발 — 앞으로 길게 나온 둥근 솜발
    b.add(v2FluffySphere(0.108, 22, 16, 0.034, 8), fur, {
      pos: [0, -0.166, 0.040], scale: [1.04, 0.60, 1.34]
    });
    for (const k of [-1, 0, 1]) {
      b.add(v2FluffySphere(0.022, 10, 8, 0.10, 9 + k), toe, {
        pos: [k * 0.036, -0.180, 0.140], scale: [1, 0.9, 1]
      });
    }
    const meshes = b.flush(g);
    shellAll(g, meshes, p.body, { opacity: 0.6, scale: 1.03 });
    return g;
  }
  const legL = leg(-1);
  const legR = leg(1);

  /* 팔 — 어깨에서 바깥으로 살짝 벌어진 짧은 팔. 소매가 팔을 다 덮는다. */
  function arm(side) {
    const g = new THREE.Group();                     // 애니메이션이 회전시키는 pivot
    g.position.set(side * def.armX, def.shoulderY, 0.006);
    bodyPivot.add(g);
    const inner = new THREE.Group();                  // 기본 자세(아주 살짝 앞·바깥)
    inner.rotation.set(-0.04, 0, side * 0.135);
    g.add(inner);
    const b = new Batch();
    b.add(v2FluffyLathe([
      [0.001, 0.010], [0.054, 0.004], [0.062, -0.060], [0.060, -0.140],
      [0.062, -0.190], [0.066, -0.225], [0.064, -0.246], [0.046, -0.262],
      [0.001, -0.270]
    ], 22, 0.004, 12), fur, {});
    // 앞발 — 소매 커프 아래로 살짝 보이는 둥근 덩어리
    b.add(v2FluffySphere(0.064, 18, 14, 0.040, 17), fur, {
      pos: [0, -0.248, 0.014], scale: [1.0, 0.96, 1.04]
    });
    const meshes = b.flush(inner);
    shellAll(inner, meshes, p.body, { opacity: 0.6, scale: 1.03 });
    const hand = new THREE.Group();
    hand.position.set(0, -0.256, 0.036);
    inner.add(hand);
    g.userData.hand = hand;
    g.userData.inner = inner;
    return g;
  }
  const armL = arm(-1);
  const armR = arm(1);

  /* 꼬리 */
  const tail = new THREE.Group();
  tail.position.set(0, 0.330, -0.245);
  bodyPivot.add(tail);
  add(tail, v2FluffySphere(0.052, 14, 10, 0.10, 6), fur);

  /* 머리 — 큰 둥근 머리 + 볼살 + 납작한 턱 (한 메시로 병합) */
  const headPivot = new THREE.Group();
  headPivot.position.set(0, neckY, 0);
  bodyPivot.add(headPivot);
  const head = new THREE.Group();
  head.position.set(0, headLift, 0);
  headPivot.add(head);

  const hb = new Batch();
  hb.add(headGeo(r, 5, {
    cheek: 0.09, cheekY: -0.24, jaw: 0.17, squashBottom: 0.88, amp: 0.016
  }), fur, { scale: [S[0], S[1], S[2]] });
  const headMeshes = hb.flush(head);
  shellAll(head, headMeshes, p.body, { opacity: 0.85, scale: 1.045 });

  /* 귀 — 크고 둥글게, 살짝 바깥으로. 안쪽은 분홍 파일 */
  const ears = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(s * 0.205, 0.232, -0.006);
    ear.rotation.set(-0.20, 0, s * 0.30);
    head.add(ear);
    const m = add(ear, v2FluffySphere(0.102, 22, 18, 0.024, 41 + s), fur, { scale: [1.0, 1.06, 0.82] });
    addFurShell(ear, m, p.body, { opacity: 0.75, scale: 1.035 });
    add(ear, v2FluffySphere(0.070, 16, 12, 0.02, 43 + s), inner, {
      pos: [0, 0.002, 0.050], scale: [0.96, 0.96, 0.22], cast: false
    });
    ears.push(ear);
  }

  /* 주둥이 · 코 — 도톰하고 폭 넓은 하얀 주둥이 */
  const muzzle = { y: -0.082, z: 0.212, r: 0.148, sx: 1.04, sy: 0.60, sz: 0.54 };
  add(head, v2FluffySphere(muzzle.r, 30, 22, 0.018, 51), furSoft, {
    pos: [0, muzzle.y, muzzle.z], scale: [muzzle.sx, muzzle.sy, muzzle.sz], cast: false
  });
  const noseY = -0.058;
  add(head, v2FluffySphere(0.037, 22, 18, 0.014, 53), v2NoseMat(p.nose), {
    pos: [0, noseY, 0.300], scale: [1.20, 0.78, 0.62], cast: false
  });

  /* 얼굴 파츠 — 눈·입 위치를 주둥이 곡면에 맞춰 넘긴다 */
  def.face.noseY = noseY;
  def.face.mouthSurfaceZ = muzzleSurfaceZ(muzzle);
  const face = buildFaceV2(def, head);

  return {
    root, bodyPivot, torso, headPivot, head, face,
    armL, armR, legL, legR, tail,
    ears,
    extras: {},
    dims: {
      hipY, neckY, shoulderY: def.shoulderY, shoulderX: def.armX,
      torsoTop: 0.658, torsoBottom: 0.232, chestR: 0.273, waistR: 0.243,
      headY: neckY + headLift,
      bodyRadius: (y) => profileRadius(bodyProfile, y),
      /* 니트 의상 제작용 — 스웨터·목도리·소매 치수 */
      sweaterBot: 0.268, sweaterTop: 0.646,
      collarBot: 0.584, collarTop: 0.730, collarR: 0.230, collarRTop: 0.218,
      sleeveTop: 0.030, sleeveCuff: -0.212, sleeveEnd: -0.262,
      sleeveR0: 0.108, sleeveR1: 0.082, cuffR: 0.079, cuffH: 0.048
    },
    totalHeight: neckY + headLift + ry + 0.02
  };
}

/** 주둥이 타원체 앞면의 z — 입·코밑선이 주둥이에 붙도록. */
function muzzleSurfaceZ(m) {
  return (y) => {
    const t = 1 - Math.pow((y - m.y) / (m.r * m.sy), 2);
    return m.z + m.r * m.sz * Math.sqrt(Math.max(0, t));
  };
}

/* ============================================================
   2. 꼬미 — 화이트 푸들 (CMO)
   ============================================================ */
function buildPoodleV2(def) {
  const p = def.palette;
  const fur = v2FurMat(p.body, { bump: 0.034, sheen: 1 });
  const curl = v2FurMat(p.curl ?? p.bodyDark, { bump: 0.048, sheen: 1 });
  const furSoft = v2FurMat(p.belly, { bump: 0.018, sheen: 0.9 });
  const inner = v2FurMat(p.inner, { bump: 0.014, sheen: 0.85 });
  const toe = v2FurMat(p.bodyDark, { bump: 0.024, sheen: 0.8 });

  const r = def.head.r;
  const S = def.head.scale;
  const ry = r * S[1];

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const hipY = def.hipY;
  const neckY = def.neckY;
  const headLift = def.headLift;

  const torso = new THREE.Group();
  bodyPivot.add(torso);

  /* 몸통 — 곰뎅보다 한 뼘 작은 체구 */
  const bodyProfile = [
    [0.001, 0.186], [0.120, 0.190], [0.168, 0.212], [0.198, 0.250],
    [0.218, 0.302], [0.227, 0.358], [0.226, 0.414], [0.220, 0.462],
    [0.208, 0.502], [0.188, 0.534], [0.150, 0.556], [0.090, 0.570],
    [0.001, 0.576]
  ];
  const bodyMeshes = add(torso, v2FluffyLathe(bodyProfile, 48, 0.005, 7), fur);
  shellAll(torso, [bodyMeshes], p.body, { opacity: 0.45, scale: 1.018 });

  /* 등·엉덩이 곱슬 뭉치 — 매끈한 배럴 느낌 제거 */
  const backCurls = puffBatch(torso, curl, [
    { pos: [-0.150, 0.330, -0.110], seed: 3, scale: [0.092, 0.086, 0.086] },
    { pos: [0.150, 0.330, -0.110], seed: 4, scale: [0.092, 0.086, 0.086] },
    { pos: [0, 0.352, -0.180], seed: 5, scale: [0.098, 0.090, 0.082] },
    { pos: [-0.132, 0.244, -0.128], seed: 6, scale: [0.082, 0.076, 0.076] },
    { pos: [0.132, 0.244, -0.128], seed: 7, scale: [0.082, 0.076, 0.076] }
  ]);
  shellAll(torso, backCurls, p.curl ?? p.bodyDark, { opacity: 0.22, scale: 1.03 });

  /* 다리 — 발목에 곱슬 링 */
  function leg(side) {
    const g = new THREE.Group();
    g.position.set(side * 0.094, hipY, 0.008);
    bodyPivot.add(g);
    const b = new Batch();
    b.add(v2FluffyLathe([
      [0.001, 0.070], [0.086, 0.060], [0.094, 0.014], [0.092, -0.042],
      [0.090, -0.096], [0.094, -0.140], [0.090, -0.166], [0.062, -0.186],
      [0.001, -0.192]
    ], 24, 0.004, 14), fur, {});
    b.add(v2FluffySphere(0.096, 22, 16, 0.038, 15), fur, {
      pos: [0, -0.152, 0.038], scale: [1.04, 0.58, 1.36]
    });
    for (const k of [-1, 0, 1]) {
      b.add(v2FluffySphere(0.020, 10, 8, 0.10, 16 + k), toe, {
        pos: [k * 0.032, -0.168, 0.124], scale: [1, 0.9, 1]
      });
    }
    const meshes = b.flush(g);
    shellAll(g, meshes, p.body, { opacity: 0.6, scale: 1.03 });
    const cuffs = puffBatch(g, curl, [
      { pos: [0, -0.030, 0.006], seed: 21, scale: [0.076, 0.038, 0.078] },
      { pos: [0, -0.052, -0.014], seed: 22, scale: [0.068, 0.034, 0.070] }
    ], false);
    shellAll(g, cuffs, p.curl ?? p.bodyDark, { opacity: 0.22, scale: 1.03 });
    return g;
  }
  const legL = leg(-1);
  const legR = leg(1);

  /* 팔 */
  function arm(side) {
    const g = new THREE.Group();
    g.position.set(side * def.armX, def.shoulderY, 0.010);
    bodyPivot.add(g);
    const inner2 = new THREE.Group();
    inner2.rotation.set(-0.05, 0, side * 0.185);
    g.add(inner2);
    const b = new Batch();
    b.add(v2FluffyLathe([
      [0.001, 0.006], [0.046, 0.000], [0.054, -0.056], [0.052, -0.120],
      [0.054, -0.165], [0.058, -0.196], [0.056, -0.212], [0.040, -0.228],
      [0.001, -0.235]
    ], 22, 0.004, 16), fur, {});
    b.add(v2FluffySphere(0.056, 18, 14, 0.045, 18), fur, {
      pos: [0, -0.214, 0.012], scale: [1.0, 0.96, 1.04]
    });
    const meshes = b.flush(inner2);
    shellAll(inner2, meshes, p.body, { opacity: 0.6, scale: 1.03 });
    const hand = new THREE.Group();
    hand.position.set(0, -0.220, 0.032);
    inner2.add(hand);
    g.userData.hand = hand;
    g.userData.inner = inner2;
    return g;
  }
  const armL = arm(-1);
  const armR = arm(1);

  /* 꼬리 — 폼폼 */
  const tail = new THREE.Group();
  tail.position.set(0, 0.268, -0.186);
  bodyPivot.add(tail);
  puffBatch(tail, curl, [
    { pos: [0, 0.015, 0], seed: 31, scale: [0.064, 0.062, 0.060] },
    { pos: [0.028, 0.044, -0.008], seed: 32, scale: [0.046, 0.044, 0.044] },
    { pos: [-0.026, 0.040, 0.004], seed: 33, scale: [0.044, 0.042, 0.042] }
  ]);

  /* 머리 */
  const headPivot = new THREE.Group();
  headPivot.position.set(0, neckY, 0);
  bodyPivot.add(headPivot);
  const head = new THREE.Group();
  head.position.set(0, headLift, 0);
  headPivot.add(head);

  const hb = new Batch();
  hb.add(headGeo(r, 9, {
    cheek: 0.08, cheekY: -0.24, jaw: 0.17, squashBottom: 0.88, amp: 0.016
  }), fur, { scale: [S[0], S[1], S[2]] });
  const headMeshes = hb.flush(head);
  shellAll(head, headMeshes, p.body, { opacity: 0.85, scale: 1.045 });

  // 정수리 곱슬 왕관 — 푸들 특유의 몽글몽글한 머리
  const crownItems = [];
  {
    const rnd = v2Rand(707);
    const RX = r * S[0];
    const RY = r * S[1];
    const RZ = r * S[2];
    // 머리 곡면 위의 방향(구면)에 곱슬을 붙인다 — 가발처럼 뜨지 않게
    for (let i = 0; i < 46; i += 1) {
      const phi = rnd() * Math.PI * 2;
      const theta = Math.sqrt(rnd()) * 0.95;      // 0(정수리)~0.95rad
      const nx = Math.sin(theta) * Math.cos(phi);
      const ny = Math.cos(theta);
      const nz = Math.sin(theta) * Math.sin(phi);
      if (nz > 0.35 && ny < 0.72) continue;        // 얼굴 앞은 비운다
      const k = 0.94;
      const scale = 0.044 + rnd() * 0.020;
      crownItems.push({
        pos: [nx * RX * k, ny * RY * k, nz * RZ * k],
        seed: 100 + i,
        scale: [scale, scale * 0.92, scale]
      });
    }
    // 이마 경계 — 앞머리는 살짝만 (이마를 덮지 않게)
    for (let i = 0; i < 9; i += 1) {
      const t = i / 8;
      const ang = -1.05 + t * 2.10;
      const k = 0.90;
      crownItems.push({
        pos: [Math.sin(ang) * RX * k, 0.80 * RY, Math.cos(ang) * RZ * k * 0.98],
        seed: 150 + i,
        scale: [0.040, 0.036, 0.036]
      });
    }
    // 정수리 톱놋 — 위로 솟은 곱슬 뭉치
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      crownItems.push({
        pos: [Math.cos(a) * 0.052, 0.98 * RY, Math.sin(a) * 0.046],
        seed: 170 + i,
        scale: [0.052, 0.048, 0.050]
      });
    }
  }
  const crown = puffBatch(head, curl, crownItems);
  shellAll(head, crown, p.curl ?? p.bodyDark, { opacity: 0.26, scale: 1.03 });

  // 볼 옆 곱슬 — 털 뭉치 실루엣
  const cheekCurls = puffBatch(head, curl, [
    { pos: [-0.208, -0.030, 0.084], seed: 81, scale: [0.060, 0.056, 0.058] },
    { pos: [0.208, -0.030, 0.084], seed: 82, scale: [0.060, 0.056, 0.058] },
    { pos: [-0.196, -0.098, 0.062], seed: 83, scale: [0.052, 0.048, 0.050] },
    { pos: [0.196, -0.098, 0.062], seed: 84, scale: [0.052, 0.048, 0.050] },
    { pos: [-0.176, -0.156, 0.046], seed: 85, scale: [0.044, 0.042, 0.042] },
    { pos: [0.176, -0.156, 0.046], seed: 86, scale: [0.044, 0.042, 0.042] }
  ], false);
  shellAll(head, cheekCurls, p.curl ?? p.bodyDark, { opacity: 0.22, scale: 1.03 });

  /* 귀 — 처진 긴 곱슬귀(뭉치 사슬) */
  const ears = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(s * 0.214, 0.068, -0.030);
    ear.rotation.z = s * 0.18;
    head.add(ear);
    const earItems = [];
    {
      const rnd = v2Rand(880 + s);
      for (let i = 0; i < 13; i += 1) {
        const t = i / 12;
        const yy = 0.010 - t * 0.250;
        const wide = 0.052 + Math.sin(t * Math.PI) * 0.016;
        earItems.push({
          pos: [s * (0.006 + t * 0.026) + (rnd() - 0.5) * 0.030, yy + (rnd() - 0.5) * 0.018,
            (rnd() - 0.5) * 0.040],
          seed: 200 + i,
          scale: [wide * (0.9 + rnd() * 0.35), wide * (0.86 + rnd() * 0.3), wide * (0.82 + rnd() * 0.3)]
        });
      }
    }
    const meshes = puffBatch(ear, curl, earItems);
    shellAll(ear, meshes, p.curl ?? p.bodyDark, { opacity: 0.26, scale: 1.03 });
    ears.push(ear);
  }

  /* 주둥이 · 코 */
  const muzzle = { y: -0.076, z: 0.196, r: 0.120, sx: 1.02, sy: 0.60, sz: 0.56 };
  add(head, v2FluffySphere(muzzle.r, 28, 20, 0.02, 91), furSoft, {
    pos: [0, muzzle.y, muzzle.z], scale: [muzzle.sx, muzzle.sy, muzzle.sz], cast: false
  });
  const noseY = -0.056;
  add(head, v2FluffySphere(0.029, 20, 16, 0.014, 93), v2NoseMat(p.nose), {
    pos: [0, noseY, 0.262], scale: [1.22, 0.82, 0.64], cast: false
  });

  def.face.noseY = noseY;
  def.face.mouthSurfaceZ = muzzleSurfaceZ(muzzle);
  const face = buildFaceV2(def, head);

  return {
    root, bodyPivot, torso, headPivot, head, face,
    armL, armR, legL, legR, tail,
    ears,
    extras: {},
    dims: {
      hipY, neckY, shoulderY: def.shoulderY, shoulderX: def.armX,
      torsoTop: 0.568, torsoBottom: 0.186, chestR: 0.226, waistR: 0.198,
      headY: neckY + headLift,
      bodyRadius: (y) => profileRadius(bodyProfile, y),
      sweaterBot: 0.222, sweaterTop: 0.538,
      collarBot: 0.500, collarTop: 0.664, collarR: 0.206, collarRTop: 0.194,
      sleeveTop: 0.026, sleeveCuff: -0.176, sleeveEnd: -0.216,
      sleeveR0: 0.090, sleeveR1: 0.070, cuffR: 0.068, cuffH: 0.042
    },
    totalHeight: neckY + headLift + ry + 0.03
  };
}

const BUILDERS_V2 = {
  bear: buildBearV2,
  poodle: buildPoodleV2
};

export function buildSpeciesV2(def) {
  const fn = BUILDERS_V2[def.species];
  if (!fn) throw new Error(`UNKNOWN_SPECIES_V2:${def.species}`);
  return fn(def);
}

export const V2_SPECIES = Object.keys(BUILDERS_V2);
