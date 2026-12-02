/**
 * Pickle AI Village — DESIGN V2.2 유기적 스컬프팅 빌더 (곰뎅 · 꼬미)
 * VILLAGE-CHARACTER-DESIGN-V2.2 | v2.2.0
 *
 * V2.1(구·원통 조합)의 한계를 인정하고 **형상 자체를 다시 만들었다**.
 *  · 머리·몸통·팔·다리·귀·꼬리·주둥이를 각각 SDF 로 스컬프팅(sculpt)해서
 *    이음매 없는 하나의 곡면으로 뽑는다. 볼살·턱·눈두덩이가 '붙인 공'이 아니라
 *    한 덩어리 천인형처럼 이어진다.
 *  · 표면에 3D 노이즈 변위 + 다층 잔털 셸(alpha-test)로 봉제인형 털 질감을 만든다.
 *  · 눈은 머리 폭의 15% 수준으로 줄이고 눈두덩이를 파서 앉힌다. 입은 작은 두 호.
 *
 * 유지된 계약(100%): 캐릭터 id/역할, 표정 5종, 동작 11종, 의상 4종, 좌석/이동 매핑,
 *   character-builder 의 createCharacter API, rig 필드(root/bodyPivot/torso/headPivot/head/
 *   face/armL/armR/legL/legR/tail/ears/dims/userData.hand).
 */

import * as THREE from 'three';
import { add, Batch } from './character-kit.mjs';
import {
  v2FurMat, v2NoseMat, v2FluffySphere, addFurShell, v2DecalMat
} from './character-materials.mjs';
import { buildFaceV2 } from './character-face-v2.mjs';
import {
  sculpt, mergeGeos, sdEllipsoid, sdSphere, sdCapsule, smin, ssub, surfaceAlong, normalAt
} from './character-sculpt.mjs';

/* ------------------------------------------------------------
   공통 헬퍼
   ------------------------------------------------------------ */

/** 라테 프로필 보간 — 옷 셸이 몸에 붙도록 */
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
 * 정면 배치기 — (x, y) 에서 -z 로 광선을 쏘아 얼굴 표면 점과 법선을 얻는다.
 * 방향 벡터 방식과 달리 눈·코·입의 높이를 로컬 좌표로 정확히 지정할 수 있다.
 */
function makeFacePlacer(sdf) {
  return (x, y) => {
    let prevZ = 0.75;
    for (let i = 1; i <= 90; i += 1) {
      const z = 0.75 - (0.75 * i) / 90;
      const d = sdf(x, y, z);
      if (d < 0) {
        let lo = z; let hi = prevZ;
        for (let k = 0; k < 9; k += 1) {
          const mid = (lo + hi) * 0.5;
          if (sdf(x, y, mid) < 0) lo = mid; else hi = mid;
        }
        const zz = (lo + hi) * 0.5;
        return [new THREE.Vector3(x, y, zz), new THREE.Vector3(...normalAt(sdf, x, y, zz))];
      }
      prevZ = z;
    }
    return [new THREE.Vector3(x, y, 0), new THREE.Vector3(0, 0, 1)];
  };
}

/** 표면 위 점 + 법선 → { point, quaternion } (face 모듈에 넘길 형태) */
function makePlacer(sdf, center) {
  return (dir) => {
    const [r, dx, dy, dz] = surfaceAlong(sdf, center, dir, 1.2);
    const p = [center[0] + dx * r, center[1] + dy * r, center[2] + dz * r];
    return [new THREE.Vector3(p[0], p[1], p[2]), new THREE.Vector3(...normalAt(sdf, p[0], p[1], p[2]))];
  };
}

/** SDF 수평 단면을 훑어 옷 셸용 반지름 프로필을 만든다(몸에 딱 맞는 스웨터). */
function makeProfile(sdf, y0, y1, n = 26) {
  const pts = [];
  for (let i = 0; i <= n; i += 1) {
    const y = y0 + (y1 - y0) * (i / n);
    let sum = 0; let cnt = 0;
    for (let a = 0; a < 10; a += 1) {
      const ang = (a / 10) * Math.PI * 2;
      const [r] = surfaceAlong(sdf, [0, y, 0], [Math.cos(ang), 0, Math.sin(ang)], 0.5);
      if (r < 0.49) { sum += r; cnt += 1; }
    }
    pts.push([cnt ? Math.max(0.004, sum / cnt) : 0.004, y]);
  }
  return pts;
}

/** 법선 방향으로 살짝 띄운 곡면 데칼(주둥이 패치 등) */
function decal(parent, geo, mat, point, normal, scale, lift = 0.003) {
  const holder = new THREE.Group();
  holder.position.copy(point).addScaledVector(normal, lift);
  holder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal.clone().normalize());
  parent.add(holder);
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(scale[0], scale[1], 1);
  m.castShadow = false;
  m.renderOrder = 1;
  holder.add(m);
  return holder;
}

/* ============================================================
   1. 곰뎅 — 하얀 아기 곰 (CEO)
   ============================================================ */
function buildBearV2(def) {
  const p = def.palette;
  const fur = v2FurMat(p.body, { bump: 0.030, normal: 0.72, sheen: 0.3 });
  const furMuzzle = v2FurMat(p.muzzle ?? p.belly, { bump: 0.022, normal: 0.6, sheen: 0.28 });
  const inner = v2FurMat(p.inner, { bump: 0.016, normal: 0.5, sheen: 0.3 });
  const toe = v2FurMat(p.bodyDark, { bump: 0.02, normal: 0.5, sheen: 0.25 });

  const rx = def.head.rx;
  const ry = def.head.ry;
  const rz = def.head.rz;

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const hipY = def.hipY;
  const neckY = def.neckY;
  const headLift = def.headLift;

  const torso = new THREE.Group();
  bodyPivot.add(torso);

  /* ---------- 몸통: 달걀형 한 덩어리 (엉덩이·가슴·어깨 smooth union) ---------- */
  const bodyCenter = [0, 0.430, 0];
  const bodySdf = (x, y, z) => {
    let d = sdEllipsoid(x, y, z, 0, 0.430, 0, 0.286, 0.200, 0.250);
    d = smin(d, sdEllipsoid(x, y, z, 0, 0.285, 0.006, 0.264, 0.140, 0.238), 0.080);
    d = smin(d, sdEllipsoid(x, y, z, 0, 0.575, 0, 0.222, 0.115, 0.204), 0.080);
    // 목 — 어깨 돔에서 목도리 안으로 이어지는 기둥
    d = smin(d, sdCapsule(x, y, z, 0, 0.580, 0, 0, 0.790, -0.004, 0.138), 0.07);
    return d;
  };
  const bodyGeo = sculpt({
    key: 'bear|body|v22c', sdf: bodySdf, center: bodyCenter, rMax: 0.52,
    seg: 96, rings: 68, fur: { amp: 0.0032, freq: 12, seed: 3 }
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, fur);
  bodyMesh.castShadow = true;
  bodyMesh.name = 'bear-body';
  torso.add(bodyMesh);
  // 몸통은 스웨터가 덮으므로 털 셸을 얹지 않는다(니트 위로 보풀이 뚫고 나오는 것 방지)

  /* ---------- 다리: 짧고 통통, 앞으로 나온 둥근 발 ---------- */
  function leg(side) {
    const g = new THREE.Group();
    g.position.set(side * 0.110, hipY, 0.006);
    g.rotation.z = -side * 0.02;
    bodyPivot.add(g);

    const legSdf = (x, y, z) => {
      let d = sdCapsule(x, y, z, 0, 0.040, 0, 0, -0.050, 0.004, 0.112);
      d = smin(d, sdEllipsoid(x, y, z, 0, -0.088, 0.046, 0.118, 0.078, 0.156), 0.060);
      return d;
    };
    const geo = sculpt({
      key: `bear|leg|v22c|${side}`, sdf: legSdf, center: [0, -0.048, 0.020], rMax: 0.26,
      seg: 52, rings: 38, fur: { amp: 0.0032, freq: 13, seed: 4 + side }
    });
    const m = new THREE.Mesh(geo, fur);
    m.castShadow = true;
    m.name = 'bear-leg';
    g.add(m);
    

    // 발가락 3개 — 발 앞면에 작은 솜 혹
    const b = new Batch();
    for (const k of [-1, 0, 1]) {
      b.add(v2FluffySphere(0.019, 10, 8, 0.09, 9 + k + side), toe, {
        pos: [k * 0.038, -0.106, 0.176], scale: [1, 0.95, 0.9]
      });
    }
    b.flush(g, false);
    return g;
  }
  const legL = leg(-1);
  const legR = leg(1);

  /* ---------- 팔: 어깨에서 내려오는 짧고 둥근 팔 ---------- */
  function arm(side) {
    const g = new THREE.Group();
    g.position.set(side * def.armX, def.shoulderY, 0.004);
    bodyPivot.add(g);
    const inner2 = new THREE.Group();
    inner2.rotation.set(-0.05, 0, side * 0.10);
    g.add(inner2);

    const armSdf = (x, y, z) => {
      let d = sdCapsule(x, y, z, 0, 0.040, 0, 0, -0.170, 0.014, 0.064);
      d = smin(d, sdSphere(x, y, z, 0, -0.212, 0.024, 0.062), 0.045);
      return d;
    };
    const geo = sculpt({
      key: `bear|arm|v22b|${side}`, sdf: armSdf, center: [0, -0.100, 0.014], rMax: 0.30,
      seg: 48, rings: 36, fur: { amp: 0.003, freq: 14, seed: 6 + side }
    });
    const m = new THREE.Mesh(geo, fur);
    m.castShadow = true;
    m.name = 'bear-arm';
    inner2.add(m);
    

    const hand = new THREE.Group();
    hand.position.set(0, -0.232, 0.052);
    inner2.add(hand);
    g.userData.hand = hand;
    g.userData.inner = inner2;
    return g;
  }
  const armL = arm(-1);
  const armR = arm(1);

  /* ---------- 꼬리 (스웨터 밖으로 나오지 않도록 몸 안쪽에 둔다) ---------- */
  const tail = new THREE.Group();
  tail.position.set(0, 0.300, -0.180);
  bodyPivot.add(tail);

  /* ---------- 머리: 볼살·턱·주둥이·눈두덩이를 한 곡면으로 ---------- */
  const eyeR = def.face.eyeSize;
  const eyeX = def.face.eyeGap * rx;
  const eyeY = (def.face.eyeY ?? 0) * ry;
  const headCenter = [0, 0, 0];

  const headSdf = (x, y, z) => {
    // 두개골 — 위는 살짝 좁고
    let d = sdEllipsoid(x, y, z, 0, 0.06 * ry, -0.02 * rz, rx * 0.93, ry * 0.96, rz * 0.96);
    // 볼·턱 — 아래쪽을 넓게 (하트형 실루엣)
    d = smin(d, sdEllipsoid(x, y, z, 0, -0.44 * ry, 0.06 * rz, rx * 0.86, ry * 0.56, rz * 0.90), 0.16);
    // 볼살 — 옆으로 도톰하게
    for (const s of [-1, 1]) {
      d = smin(d, sdSphere(x, y, z, s * 0.62 * rx, -0.30 * ry, 0.26 * rz, rx * 0.33), 0.17);
    }
    // 턱 — 볼 사이를 채우는 둥근 턱
    d = smin(d, sdEllipsoid(x, y, z, 0, -0.50 * ry, 0.30 * rz, rx * 0.46, ry * 0.34, rz * 0.62), 0.15);
    // 주둥이 — 가운데 아래로 부드럽게 솟은 덩어리
    d = smin(d, sdEllipsoid(x, y, z, 0, -0.52 * ry, 0.76 * rz, rx * 0.34, ry * 0.32, rz * 0.40), 0.070);
    // 이마·뒤통수
    d = smin(d, sdEllipsoid(x, y, z, 0, 0.30 * ry, -0.16 * rz, rx * 0.86, ry * 0.62, rz * 0.80), 0.20);
    return d;
  };

  const headFur = { amp: 0.0055, freq: 15, seed: 5 };
  const headGeo = sculpt({
    key: 'bear|head|v22d', sdf: headSdf, center: headCenter, rMax: 0.50,
    seg: 120, rings: 84, fur: headFur
  });
  // 털 셸용 저해상 복제 — 같은 형상, 1/4 폴리곤(성능)
  const headShellGeo = sculpt({
    key: 'bear|head|v22d|shell', sdf: headSdf, center: headCenter, rMax: 0.50,
    seg: 62, rings: 44, fur: headFur
  });

  const headPivot = new THREE.Group();
  headPivot.position.set(0, neckY, 0);
  bodyPivot.add(headPivot);
  const head = new THREE.Group();
  head.position.set(0, headLift, 0);
  headPivot.add(head);

  const headMesh = new THREE.Mesh(headGeo, fur);
  headMesh.castShadow = true;
  headMesh.name = 'bear-head';
  head.add(headMesh);
  addFurShell(head, headMesh, p.body, {
    geo: headShellGeo, len: 0.012, density: 0.60, layers: 2, clipY: -0.210,
    eyeSkip: [[-eyeX, eyeY, 0.20], [eyeX, eyeY, 0.20]], eyeSkipR: eyeR * 1.55
  });

  /* ---------- 귀: 둥글고 도톰, 안쪽 분홍 ---------- */
  const ears = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(s * 0.800 * rx, 0.560 * ry, -0.040);
    ear.rotation.set(-0.18, 0, s * 0.28);
    ear.userData.baseX = -0.14;
    head.add(ear);

    const earSdf = (x, y, z) => {
      // 살짝 파인 접시형 귀
      let d = sdEllipsoid(x, y, z, 0, 0, 0, 0.104, 0.112, 0.050);
      d = ssub(d, sdEllipsoid(x, y, z, 0, 0.004, 0.040, 0.074, 0.080, 0.030), 0.012);
      return d;
    };
    const eg = sculpt({
      key: `bear|ear|v22|${s}`, sdf: earSdf, center: [0, 0, -0.02], rMax: 0.20,
      seg: 38, rings: 28, fur: { amp: 0.0028, freq: 15, seed: 40 + s }
    });
    const em = new THREE.Mesh(eg, fur);
    em.castShadow = true;
    ear.add(em);
    

    // 안쪽 분홍 파일
    add(ear, v2FluffySphere(1, 20, 16, 0.02, 43 + s), inner, {
      pos: [0, 0.004, 0.023], scale: [0.072, 0.078, 0.030], cast: false
    });
    ears.push(ear);
  }

  /* ---------- 코 ---------- */
  const at = makeFacePlacer(headSdf);
  const noseY = -0.36 * ry;
  const [npt, nnr] = at(0, noseY);
  add(head, v2FluffySphere(1, 22, 18, 0.012, 53), v2NoseMat(p.nose), {
    pos: [0, noseY + 0.002, npt.z - 0.004],
    scale: [0.0275, 0.0190, 0.0170], cast: false
  });

  /* ---------- 얼굴 ---------- */
  def.face.noseY = noseY;
  def.face.headRx = rx;
  def.face.headRy = ry;
  const face = buildFaceV2(def, head, { at });

  /* ---------- 주둥이 패치(부드러운 색면) ---------- */
  const [mpt, mnr] = at(0, def.face.muzzleY);
  decal(head, new THREE.PlaneGeometry(1, 1), v2DecalMat(p.muzzle ?? '#F1DFC2', 1.0),
    mpt, mnr, [0.106, 0.074], 0.0045);

  const bodyProfile = makeProfile(bodySdf, 0.145, 0.786, 38);

  return {
    root, bodyPivot, torso, headPivot, head, face,
    armL, armR, legL, legR, tail,
    ears,
    extras: {},
    dims: {
      hipY, neckY, shoulderY: def.shoulderY, shoulderX: def.armX,
      torsoTop: 0.672, torsoBottom: 0.180, chestR: 0.286, waistR: 0.268,
      headY: neckY + headLift,
      bodyRadius: (y) => profileRadius(bodyProfile, y),
      sweaterBot: 0.132, sweaterTop: 0.690,
      collarBot: 0.616, collarTop: 0.752, collarR: 0.248, collarRTop: 0.226,
      sleeveTop: 0.050, sleeveCuff: -0.168, sleeveEnd: -0.214,
      sleeveR0: 0.076, sleeveR1: 0.070, cuffR: 0.071, cuffH: 0.038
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
  const fur = v2FurMat(p.body, { bump: 0.034, normal: 0.8, sheen: 0.32 });
  const curl = v2FurMat(p.curl ?? p.body, { bump: 0.042, normal: 0.95, sheen: 0.3 });
  const inner = v2FurMat(p.inner, { bump: 0.016, normal: 0.5, sheen: 0.3 });
  const toe = v2FurMat(p.bodyDark, { bump: 0.02, normal: 0.5, sheen: 0.25 });

  const rx = def.head.rx;
  const ry = def.head.ry;
  const rz = def.head.rz;

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const hipY = def.hipY;
  const neckY = def.neckY;
  const headLift = def.headLift;

  const torso = new THREE.Group();
  bodyPivot.add(torso);

  /* ---------- 몸통 ---------- */
  const bodySdf = (x, y, z) => {
    let d = sdEllipsoid(x, y, z, 0, 0.400, 0, 0.222, 0.180, 0.200);
    d = smin(d, sdEllipsoid(x, y, z, 0, 0.270, 0.004, 0.212, 0.098, 0.192), 0.07);
    d = smin(d, sdEllipsoid(x, y, z, 0, 0.512, 0, 0.176, 0.100, 0.164), 0.065);
    d = smin(d, sdCapsule(x, y, z, 0, 0.512, 0, 0, 0.680, -0.004, 0.108), 0.06);
    return d;
  };
  const bodyGeo = sculpt({
    key: 'poodle|body|v22b', sdf: bodySdf, center: [0, 0.400, 0], rMax: 0.46,
    seg: 92, rings: 66, fur: { amp: 0.0035, freq: 16, seed: 7, curl: { amp: 0.0075, freq: 86 } }
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, curl);
  bodyMesh.castShadow = true;
  torso.add(bodyMesh);

  /* ---------- 다리 ---------- */
  function leg(side) {
    const g = new THREE.Group();
    g.position.set(side * 0.090, hipY, 0.004);
    bodyPivot.add(g);
    const legSdf = (x, y, z) => {
      let d = sdCapsule(x, y, z, 0, 0.030, 0, 0, -0.060, 0.004, 0.086);
      d = smin(d, sdEllipsoid(x, y, z, 0, -0.086, 0.040, 0.092, 0.066, 0.124), 0.055);
      return d;
    };
    const geo = sculpt({
      key: `poodle|leg|v22|${side}`, sdf: legSdf, center: [0, -0.062, 0.016], rMax: 0.24,
      seg: 46, rings: 34, fur: { amp: 0.0058, freq: 17, seed: 8 + side, curl: { amp: 0.0060, freq: 92 } }
    });
    const m = new THREE.Mesh(geo, curl);
    m.castShadow = true;
    g.add(m);
    
    const b = new Batch();
    for (const k of [-1, 0, 1]) {
      b.add(v2FluffySphere(0.017, 10, 8, 0.09, 16 + k + side), toe, {
        pos: [k * 0.030, -0.104, 0.140], scale: [1, 0.95, 0.9]
      });
    }
    b.flush(g, false);
    return g;
  }
  const legL = leg(-1);
  const legR = leg(1);

  /* ---------- 팔 ---------- */
  function arm(side) {
    const g = new THREE.Group();
    g.position.set(side * def.armX, def.shoulderY, 0.004);
    bodyPivot.add(g);
    const inner2 = new THREE.Group();
    inner2.rotation.set(-0.03, 0, side * 0.075);
    g.add(inner2);
    const armSdf = (x, y, z) => {
      let d = sdCapsule(x, y, z, 0, 0.030, 0, 0, -0.130, 0.012, 0.054);
      d = smin(d, sdSphere(x, y, z, 0, -0.166, 0.020, 0.052), 0.04);
      return d;
    };
    const geo = sculpt({
      key: `poodle|arm|v22b|${side}`, sdf: armSdf, center: [0, -0.075, 0.012], rMax: 0.26,
      seg: 46, rings: 34, fur: { amp: 0.0030, freq: 17, seed: 10 + side, curl: { amp: 0.0055, freq: 96 } }
    });
    const m = new THREE.Mesh(geo, curl);
    m.castShadow = true;
    inner2.add(m);
    
    const hand = new THREE.Group();
    hand.position.set(0, -0.190, 0.044);
    inner2.add(hand);
    g.userData.hand = hand;
    g.userData.inner = inner2;
    return g;
  }
  const armL = arm(-1);
  const armR = arm(1);

  /* ---------- 꼬리 폼폼 ---------- */
  const tail = new THREE.Group();
  tail.position.set(0, 0.262, -0.170);
  bodyPivot.add(tail);
  add(tail, v2FluffySphere(0.058, 18, 14, 0.12, 31), curl);

  /* ---------- 머리: 이마 구슬 줄 대신, 곱슬 결이 흐르는 한 덩어리 ---------- */
  const eyeR = def.face.eyeSize;
  const eyeX = def.face.eyeGap * rx;
  const eyeY = (def.face.eyeY ?? 0) * ry;
  const headCenter = [0, 0, 0];

  const headSdf = (x, y, z) => {
    let d = sdEllipsoid(x, y, z, 0, 0, 0, rx * 0.975, ry * 0.975, rz * 0.975);
    d = smin(d, sdEllipsoid(x, y, z, 0, -0.40 * ry, 0.10 * rz, rx * 0.78, ry * 0.52, rz * 0.84), 0.10);
    d = smin(d, sdEllipsoid(x, y, z, 0, -0.48 * ry, 0.72 * rz, rx * 0.34, ry * 0.32, rz * 0.40), 0.065);
    for (const s of [-1, 1]) {
      d = smin(d, sdSphere(x, y, z, s * 0.56 * rx, -0.20 * ry, 0.32 * rz, rx * 0.27), 0.10);
    }
    d = smin(d, sdEllipsoid(x, y, z, 0, 0.26 * ry, -0.12 * rz, rx * 0.90, ry * 0.62, rz * 0.84), 0.15);
    return d;
  };
  const headGeo = sculpt({
    key: 'poodle|head|v22e', sdf: headSdf, center: headCenter, rMax: 0.46,
    seg: 120, rings: 84,
    fur: {
      amp: 0.0035, freq: 19, seed: 9, curl: { amp: 0.0145, freq: 58 },
      // 얼굴 앞면은 컬을 줄여 눈·코·입이 묻히지 않게
      mask: (x, y, z) => {
        const front = Math.max(0, z) / 0.27;
        const low = Math.max(0, -y) / 0.24;
        const dip = Math.min(1, Math.max(0, front * 1.15 + low * 0.75 - 0.45));
        return 1 - 0.78 * dip;
      }
    }
  });

  const headPivot = new THREE.Group();
  headPivot.position.set(0, neckY, 0);
  bodyPivot.add(headPivot);
  const head = new THREE.Group();
  head.position.set(0, headLift, 0);
  headPivot.add(head);
  const headShellGeo = sculpt({
    key: 'poodle|head|v22e|shell', sdf: headSdf, center: headCenter, rMax: 0.46,
    seg: 62, rings: 44, fur: { amp: 0.0035, freq: 19, seed: 9, curl: { amp: 0.0090, freq: 78 } }
  });
  const headMesh = new THREE.Mesh(headGeo, curl);
  headMesh.castShadow = true;
  head.add(headMesh);
  addFurShell(head, headMesh, p.body, {
    geo: headShellGeo, len: 0.014, density: 0.62, layers: 2, clipY: -0.180,
    eyeSkip: [[-eyeX, eyeY, 0.19], [eyeX, eyeY, 0.19]], eyeSkipR: eyeR * 1.55
  });

  /* ---------- 귀: 처진 곱슬 귀 — 곱슬 결이 이어지는 판 ---------- */
  const ears = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(s * 0.196, 0.062, -0.020);
    ear.rotation.z = s * 0.10;
    ear.userData.baseX = 0;
    head.add(ear);
    // 볼 옆으로 늘어진 긴 곱슬귀
    const earSdf = (x, y, z) => {
      let d = sdCapsule(x, y, z, s * -0.004, 0.030, 0.004, s * 0.030, -0.150, -0.010, 0.058);
      d = smin(d, sdCapsule(x, y, z, s * 0.028, -0.135, -0.008, s * 0.042, -0.240, -0.022, 0.046), 0.03);
      return d;
    };
    const eg = sculpt({
      key: `poodle|ear|v22c|${s}`, sdf: earSdf, center: [0, -0.100, 0], rMax: 0.34,
      seg: 48, rings: 38, fur: { amp: 0.0035, freq: 21, seed: 44 + s, curl: { amp: 0.0075, freq: 88 } }
    });
    const em = new THREE.Mesh(eg, curl);
    em.castShadow = true;
    ear.add(em);
    
    ears.push(ear);
  }

  /* ---------- 코 ---------- */
  const at = makeFacePlacer(headSdf);
  const noseY = -0.36 * ry;
  const [npt] = at(0, noseY);
  add(head, v2FluffySphere(1, 22, 18, 0.012, 93), v2NoseMat(p.nose), {
    pos: [0, noseY + 0.002, npt.z - 0.003],
    scale: [0.0225, 0.0155, 0.0140], cast: false
  });

  /* ---------- 얼굴 ---------- */
  def.face.noseY = noseY;
  def.face.headRx = rx;
  def.face.headRy = ry;
  const face = buildFaceV2(def, head, { at });

  const [mpt, mnr] = at(0, def.face.muzzleY);
  decal(head, new THREE.PlaneGeometry(1, 1), v2DecalMat(p.muzzle ?? '#F4E6CF', 1.0),
    mpt, mnr, [0.076, 0.053], 0.0035);

  const bodyProfile = makeProfile(bodySdf, 0.190, 0.676, 30);

  return {
    root, bodyPivot, torso, headPivot, head, face,
    armL, armR, legL, legR, tail,
    ears,
    extras: {},
    dims: {
      hipY, neckY, shoulderY: def.shoulderY, shoulderX: def.armX,
      torsoTop: 0.560, torsoBottom: 0.190, chestR: 0.222, waistR: 0.200,
      headY: neckY + headLift,
      bodyRadius: (y) => profileRadius(bodyProfile, y),
      sweaterBot: 0.168, sweaterTop: 0.600,
      collarBot: 0.516, collarTop: 0.640, collarR: 0.198, collarRTop: 0.180,
      sleeveTop: 0.018, sleeveCuff: -0.132, sleeveEnd: -0.176,
      sleeveR0: 0.082, sleeveR1: 0.068, cuffR: 0.069, cuffH: 0.040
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
export { muzzleSurfaceZ };
