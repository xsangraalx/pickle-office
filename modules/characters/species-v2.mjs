/**
 * Pickle AI Village — DESIGN V2 실루엣 빌더 (곰뎅 · 꼬미)
 * VILLAGE-CHARACTER-DESIGN-V2 | v2.0.0
 *
 * V1(species.mjs) 의 '원통 + 조립 관절 + 플라스틱' 을 버리고,
 * 큰 머리 · 작고 통통한 몸 · 짧은 팔다리 · 솜뭉치 실루엣으로 다시 지었다.
 * V1 6종과 인터페이스가 같아 표정 5종 · 동작 11종 · 의상 4종 · 좌석/이동 계약이 그대로 돈다.
 */

import * as THREE from 'three';
import { add, Batch } from './character-kit.mjs';
import {
  v2FurMat, v2FluffySphere, v2FluffyLathe, v2NoseMat, v2Rand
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
 * 머리 전용 지오메트리 — 구를 그대로 쓰면 '공'처럼 보인다.
 * 볼을 앞·옆으로 도톰하게 밀어내고 턱을 살짝 조여 아기 동물 얼굴의 단면을 만든다.
 */
const _headGeoCache = new Map();
function headGeo(r, seed, opt = {}) {
  const key = `hg|${r}|${seed}|${opt.cheek ?? 0.13}|${opt.cheekY ?? -0.33}|${opt.chin ?? 0.06}|${opt.amp ?? 0.024}|${opt.squashBottom ?? 0.78}`;
  if (_headGeoCache.has(key)) return _headGeoCache.get(key);
  const g = v2FluffySphere(r, 50, 38, opt.amp ?? 0.024, seed).clone();
  const pos = g.attributes.position;
  const cheek = opt.cheek ?? 0.13;
  const cheekY = opt.cheekY ?? -0.33;
  const chin = opt.chin ?? 0.06;
  const squash = opt.squashBottom ?? 0.78;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = y / r;
    const nz = z / r;
    const c = Math.exp(-Math.pow((ny - cheekY) / 0.30, 2)) * Math.pow(Math.max(0, nz), 1.1);
    const ch = Math.exp(-Math.pow((ny + 1.0) / 0.38, 2));
    // 턱 — 아래 반구를 눌러 납작하게: 머리가 목도리·어깨를 덮는 솜인형 머리 모양
    if (y < 0) y *= squash;
    pos.setX(i, x * (1 + cheek * c) * (1 - chin * ch));
    pos.setY(i, y);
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

/** 실루엣을 흐트러뜨리는 잔털 뭉치 — 정면 얼굴은 비운다. */function silhouetteTufts(count, rx, ry, rz, seed, sizeRange = [0.042, 0.075]) {
  const rnd = v2Rand(seed);
  const items = [];
  for (let i = 0; i < count; i += 1) {
    const az = rnd() * Math.PI * 2;
    const yy = rnd() * 2 - 1;
    const s = Math.sqrt(Math.max(0, 1 - yy * yy));
    const px = Math.sin(az) * s * rx;
    const py = yy * ry;
    const pz = Math.cos(az) * s * rz;
    if (pz > 0.42 * rz && Math.abs(px) < 0.74 * rx) continue;   // 얼굴 앞면 제외
    const size = sizeRange[0] + rnd() * (sizeRange[1] - sizeRange[0]);
    items.push({
      pos: [px, py, pz],
      scale: [size * (1.0 + rnd() * 0.25), size * (0.85 + rnd() * 0.2), size * (0.95 + rnd() * 0.25)],
      rot: [rnd() * 3, rnd() * 3, rnd() * 3],
      seed: i + 2,
      w: 12,
      h: 9,
      amp: 0.10
    });
  }
  return items;
}

/* ============================================================
   1. 곰뎅 — 하얀 아기 곰 (CEO)
   ============================================================ */
function buildBearV2(def) {
  const p = def.palette;
  const fur = v2FurMat(p.body, { bump: 0.026 });
  const furSoft = v2FurMat(p.belly, { bump: 0.016, sheen: 0.85 });
  const inner = v2FurMat(p.inner, { bump: 0.014, sheen: 0.8 });

  const r = def.head.r;
  const S = def.head.scale;
  const rx = r * S[0];
  const ry = r * S[1];
  const rz = r * S[2];

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const hipY = def.hipY ?? 0.24;
  const neckY = def.neckY ?? 0.585;
  const headLift = def.headLift ?? 0.27;

  const torso = new THREE.Group();
  bodyPivot.add(torso);

  /* 몸통 — 니트 밖으로 나오는 목·밑단만 보인다 */
  const bodyProfile = [
    [0.001, 0.238], [0.108, 0.242], [0.150, 0.262], [0.178, 0.300],
    [0.198, 0.356], [0.203, 0.420], [0.195, 0.470], [0.177, 0.512],
    [0.147, 0.548], [0.098, 0.575], [0.001, 0.592]
  ];
  add(torso, v2FluffyLathe(bodyProfile, 40, 0.006, 3), fur);

  /* 다리 — 짧고 통통, 발가락 3개 */
  function leg(side) {
    const g = new THREE.Group();
    g.position.set(side * 0.112, hipY, 0.010);
    bodyPivot.add(g);
    const b = new Batch();
    b.add(v2FluffyLathe([
      [0.001, 0.020], [0.072, 0.012], [0.084, -0.030], [0.082, -0.110],
      [0.078, -0.165], [0.076, -0.200], [0.046, -0.220], [0.001, -0.224]
    ], 22, 0.005, 4), fur, {});
    // 발 — 앞으로 나온 통통한 발
    b.add(v2FluffySphere(0.088, 20, 14, 0.055, 8), fur, {
      pos: [0, -0.168, 0.042], scale: [1.02, 0.62, 1.36]
    });
    for (const k of [-1, 0, 1]) {
      b.add(v2FluffySphere(0.020, 10, 8, 0.12, 9 + k), fur, {
        pos: [k * 0.030, -0.200, 0.112], scale: [1, 0.9, 1]
      });
    }
    b.flush(g);
    return g;
  }
  const legL = leg(-1);
  const legR = leg(1);

  /* 팔 — 어깨에서 앞·바깥으로 살짝 벌어진 짧은 팔, 끝은 둥근 앞발 */
  function arm(side) {
    const g = new THREE.Group();                     // 애니메이션이 회전시키는 pivot
    g.position.set(side * def.armX, def.shoulderY, 0.01);
    bodyPivot.add(g);
    const inner = new THREE.Group();                  // 기본 자세(아주 살짝 앞·바깥)
    inner.rotation.set(-0.12, 0, side * 0.14);
    g.add(inner);
    const b = new Batch();
    b.add(v2FluffyLathe([
      [0.001, -0.017], [0.050, -0.025], [0.058, -0.073], [0.056, -0.130],
      [0.060, -0.160], [0.068, -0.185], [0.070, -0.200], [0.058, -0.217],
      [0.032, -0.225], [0.001, -0.228]
    ], 22, 0.005, 12), fur, {});
    // 앞발 — 손목보다 도톰한 둥근 덩어리
    b.add(v2FluffySphere(0.070, 18, 14, 0.05, 17), fur, {
      pos: [0, -0.195, 0.012], scale: [1.0, 0.94, 1.02]
    });
    b.flush(inner);
    const hand = new THREE.Group();
    hand.position.set(0, -0.203, 0.030);
    inner.add(hand);
    g.userData.hand = hand;
    g.userData.inner = inner;
    return g;
  }
  const armL = arm(-1);
  const armR = arm(1);

  /* 꼬리 */
  const tail = new THREE.Group();
  tail.position.set(0, 0.30, -0.205);
  bodyPivot.add(tail);
  add(tail, v2FluffySphere(0.050, 14, 10, 0.12, 6), fur);

  /* 머리 — 큰 둥근 머리 + 볼살 + 잔털 (한 메시로 병합) */
  const headPivot = new THREE.Group();
  headPivot.position.set(0, neckY, 0);
  bodyPivot.add(headPivot);
  const head = new THREE.Group();
  head.position.set(0, headLift, 0);
  headPivot.add(head);

  const hb = new Batch();
  hb.add(headGeo(r, 5, { cheek: 0.12, cheekY: -0.30, chin: 0.04, squashBottom: 0.82 }), fur, { scale: [S[0], S[1], S[2]] });
  hb.flush(head);

  /* 귀 — 둥글고 살짝 바깥으로, 안쪽은 분홍 */
  const ears = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(s * 0.240, 0.228, -0.020);
    ear.rotation.z = s * 0.22;
    head.add(ear);
    add(ear, v2FluffySphere(0.098, 20, 16, 0.035, 41 + s), fur, { scale: [1, 1, 0.74] });
    add(ear, v2FluffySphere(0.060, 16, 12, 0.02, 43 + s), inner, {
      pos: [0, 0.002, 0.052], scale: [0.92, 0.92, 0.24], cast: false
    });
    ears.push(ear);
  }

  /* 주둥이 · 코 */
  add(head, v2FluffySphere(0.138, 26, 20, 0.024, 51), furSoft, {
    pos: [0, -0.095, 0.248], scale: [1.06, 0.64, 0.55], cast: false
  });
  const noseY = -0.072;
  add(head, v2FluffySphere(0.039, 20, 16, 0.02, 53), v2NoseMat(p.nose), {
    pos: [0, noseY, 0.312], scale: [1.04, 0.76, 0.58], cast: false
  });

  /* 얼굴 파츠 */
  def.face.noseY = noseY;
  const face = buildFaceV2(def, head);

  return {
    root, bodyPivot, torso, headPivot, head, face,
    armL, armR, legL, legR, tail,
    ears,
    extras: {},
    dims: {
      hipY, neckY, shoulderY: def.shoulderY, shoulderX: def.armX,
      torsoTop: 0.592, torsoBottom: 0.255, chestR: 0.203, waistR: 0.198,
      headY: neckY + headLift,
      bodyRadius: (y) => profileRadius(bodyProfile, y)
    },
    totalHeight: neckY + headLift + ry + 0.02
  };
}

/* ============================================================
   2. 꼬미 — 화이트 푸들 (CMO)
   ============================================================ */
function buildPoodleV2(def) {
  const p = def.palette;
  const fur = v2FurMat(p.body, { bump: 0.030, sheen: 1 });
  const curl = v2FurMat(p.curl ?? p.bodyDark, { bump: 0.042, sheen: 1 });
  const furSoft = v2FurMat(p.belly, { bump: 0.016, sheen: 0.85 });
  const inner = v2FurMat(p.inner, { bump: 0.014, sheen: 0.8 });

  const r = def.head.r;
  const S = def.head.scale;
  const rx = r * S[0];
  const ry = r * S[1];
  const rz = r * S[2];

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const hipY = def.hipY ?? 0.215;
  const neckY = def.neckY ?? 0.570;
  const headLift = def.headLift ?? 0.250;

  const torso = new THREE.Group();
  bodyPivot.add(torso);

  /* 몸통 — 곰뎅보다 한 뼘 작은 체구 */
  const bodyProfile = [
    [0.001, 0.222], [0.100, 0.226], [0.140, 0.248], [0.170, 0.288],
    [0.190, 0.345], [0.194, 0.405], [0.186, 0.452], [0.168, 0.495],
    [0.140, 0.532], [0.094, 0.560], [0.001, 0.578]
  ];
  add(torso, v2FluffyLathe(bodyProfile, 40, 0.006, 7), fur);

  /* 등·엉덩이 곱슬 뭉치 — 매끈한 배럴 느낌 제거 */
  puffBatch(torso, curl, [
    { pos: [-0.135, 0.325, -0.105], seed: 3, scale: [0.082, 0.076, 0.078] },
    { pos: [0.135, 0.325, -0.105], seed: 4, scale: [0.082, 0.076, 0.078] },
    { pos: [0, 0.345, -0.165], seed: 5, scale: [0.088, 0.080, 0.074] },
    { pos: [-0.120, 0.250, -0.120], seed: 6, scale: [0.072, 0.068, 0.068] },
    { pos: [0.120, 0.250, -0.120], seed: 7, scale: [0.072, 0.068, 0.068] }
  ]);

  /* 다리 — 발목에 곱슬 링 */
  function leg(side) {
    const g = new THREE.Group();
    g.position.set(side * 0.098, hipY, 0.010);
    bodyPivot.add(g);
    const b = new Batch();
    b.add(v2FluffyLathe([
      [0.001, 0.018], [0.064, 0.012], [0.076, -0.028], [0.074, -0.100],
      [0.070, -0.150], [0.068, -0.185], [0.042, -0.204], [0.001, -0.208]
    ], 22, 0.005, 14), fur, {});
    b.add(v2FluffySphere(0.080, 20, 14, 0.055, 15), fur, {
      pos: [0, -0.152, 0.040], scale: [1.02, 0.62, 1.32]
    });
    for (const k of [-1, 0, 1]) {
      b.add(v2FluffySphere(0.018, 10, 8, 0.12, 16 + k), fur, {
        pos: [k * 0.028, -0.184, 0.104], scale: [1, 0.9, 1]
      });
    }
    b.flush(g);
    puffBatch(g, curl, [
      { pos: [0, -0.026, 0.006], seed: 21, scale: [0.070, 0.034, 0.072] },
      { pos: [0, -0.048, -0.012], seed: 22, scale: [0.062, 0.030, 0.064] }
    ], false);
    return g;
  }
  const legL = leg(-1);
  const legR = leg(1);

  /* 팔 */
  function arm(side) {
    const g = new THREE.Group();
    g.position.set(side * def.armX, def.shoulderY, 0.01);
    bodyPivot.add(g);
    const inner2 = new THREE.Group();
    inner2.rotation.set(-0.12, 0, side * 0.15);
    g.add(inner2);
    const b = new Batch();
    b.add(v2FluffyLathe([
      [0.001, -0.019], [0.046, -0.027], [0.054, -0.071], [0.052, -0.123],
      [0.056, -0.151], [0.064, -0.175], [0.066, -0.189], [0.054, -0.205],
      [0.030, -0.213], [0.001, -0.216]
    ], 22, 0.005, 16), fur, {});
    b.add(v2FluffySphere(0.064, 18, 14, 0.05, 18), fur, {
      pos: [0, -0.185, 0.010], scale: [1.0, 0.94, 1.02]
    });
    b.flush(inner2);
    const hand = new THREE.Group();
    hand.position.set(0, -0.193, 0.028);
    inner2.add(hand);
    g.userData.hand = hand;
    g.userData.inner = inner2;
    return g;
  }
  const armL = arm(-1);
  const armR = arm(1);

  /* 꼬리 — 폼폼 */
  const tail = new THREE.Group();
  tail.position.set(0, 0.255, -0.170);
  bodyPivot.add(tail);
  puffBatch(tail, curl, [
    { pos: [0, 0.015, 0], seed: 31, scale: [0.058, 0.056, 0.054] },
    { pos: [0.026, 0.042, -0.008], seed: 32, scale: [0.042, 0.040, 0.040] },
    { pos: [-0.024, 0.038, 0.004], seed: 33, scale: [0.040, 0.038, 0.038] }
  ]);

  /* 머리 */
  const headPivot = new THREE.Group();
  headPivot.position.set(0, neckY, 0);
  bodyPivot.add(headPivot);
  const head = new THREE.Group();
  head.position.set(0, headLift, 0);
  headPivot.add(head);

  const hb = new Batch();
  hb.add(headGeo(r, 9, { cheek: 0.10, cheekY: -0.30, chin: 0.04, squashBottom: 0.82 }), fur, {
    scale: [S[0], S[1], S[2]]
  });
  hb.flush(head);

  // 정수리 곱슬 왕관 — 푸들 특유의 몽글몽글한 머리
  puffBatch(head, curl, [
    { pos: [0, 0.252, -0.010], seed: 71, scale: [0.104, 0.088, 0.100] },
    { pos: [-0.112, 0.222, 0.014], seed: 72, scale: [0.084, 0.076, 0.082] },
    { pos: [0.112, 0.222, 0.014], seed: 73, scale: [0.084, 0.076, 0.082] },
    { pos: [-0.062, 0.268, -0.086], seed: 74, scale: [0.072, 0.066, 0.070] },
    { pos: [0.062, 0.268, -0.086], seed: 75, scale: [0.072, 0.066, 0.070] },
    { pos: [0, 0.196, 0.190], seed: 76, scale: [0.062, 0.052, 0.050] },
    { pos: [-0.168, 0.168, 0.062], seed: 77, scale: [0.058, 0.052, 0.056] },
    { pos: [0.168, 0.168, 0.062], seed: 78, scale: [0.058, 0.052, 0.056] }
  ]);
  // 볼 옆 곱슬 — 털 뭉치 실루엣
  puffBatch(head, curl, [
    { pos: [-0.212, -0.052, 0.086], seed: 81, scale: [0.062, 0.058, 0.058] },
    { pos: [0.212, -0.052, 0.086], seed: 82, scale: [0.062, 0.058, 0.058] },
    { pos: [-0.196, -0.140, 0.052], seed: 83, scale: [0.050, 0.046, 0.048] },
    { pos: [0.196, -0.140, 0.052], seed: 84, scale: [0.050, 0.046, 0.048] }
  ], false);

  /* 귀 — 처진 긴 곱슬귀(뭉치 사슬) */
  const ears = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(s * 0.246, 0.062, -0.028);
    ear.rotation.z = s * 0.16;
    head.add(ear);
    puffBatch(ear, curl, [
      { pos: [s * 0.006, 0.004, 0], seed: 86 + s, scale: [0.086, 0.090, 0.080] },
      { pos: [s * 0.014, -0.052, 0.002], seed: 88 + s, scale: [0.086, 0.088, 0.078] },
      { pos: [s * 0.022, -0.108, 0.006], seed: 90 + s, scale: [0.082, 0.086, 0.074] },
      { pos: [s * 0.026, -0.160, 0.010], seed: 92 + s, scale: [0.074, 0.080, 0.066] },
      { pos: [s * 0.028, -0.208, 0.014], seed: 94 + s, scale: [0.062, 0.070, 0.056] },
      { pos: [s * 0.026, -0.248, 0.016], seed: 96 + s, scale: [0.046, 0.052, 0.042] }
    ]);
    ears.push(ear);
  }

  /* 주둥이 · 코 */
  add(head, v2FluffySphere(0.112, 24, 18, 0.03, 91), furSoft, {
    pos: [0, -0.092, 0.212], scale: [1.02, 0.64, 0.56], cast: false
  });
  const noseY = -0.068;
  add(head, v2FluffySphere(0.030, 18, 14, 0.02, 93), v2NoseMat(p.nose), {
    pos: [0, noseY, 0.268], scale: [1.05, 0.80, 0.60], cast: false
  });

  def.face.noseY = noseY;
  const face = buildFaceV2(def, head);

  return {
    root, bodyPivot, torso, headPivot, head, face,
    armL, armR, legL, legR, tail,
    ears,
    extras: {},
    dims: {
      hipY, neckY, shoulderY: def.shoulderY, shoulderX: def.armX,
      torsoTop: 0.578, torsoBottom: 0.240, chestR: 0.194, waistR: 0.190,
      headY: neckY + headLift,
      bodyRadius: (y) => profileRadius(bodyProfile, y)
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
