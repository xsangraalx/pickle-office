/**
 * Pickle AI Village — 6종 캐릭터 실루엣 빌더
 * VILLAGE-CHARACTER-DESIGN | v1.0.1
 *
 * 6종이 '한눈에' 구분되도록 몸의 뼈대(높이·폭·귀·꼬리)를 각기 다르게 만들고,
 * 표정과 의상·소품은 공용 리그 위에 얹는다.
 *  - 곰   : 넓은 배 + 동그란 귀 (묵직한 중심)
 *  - 토끼 : 긴 귀 + 홀쭉한 몸 (가장 키가 큼)
 *  - 로봇 : 안테나 + 호버(다리 없음)
 *  - 푸들 : 곱슬 뭉치 + 처진 귀 (가장 작음)
 *  - 다람쥐: 몸보다 큰 S 꼬리 + 뾰족 귀
 *  - 부엉이: 달걀 몸 + 얼굴 원판 + 날개
 *
 * 비율 규칙: 머리 2~2.5등신 · 짧고 통통한 팔다리 · 발이 보이는 다리 길이.
 */

import * as THREE from 'three';
import {
  add, sphereGeo, capsuleGeo, cylinderGeo, coneGeo, torusGeo, latheGeo,
  furMat, glossyMat, glowMat, metalMat, shellMat
} from './character-kit.mjs';
import { buildFace, buildVisorFace } from './character-face.mjs';
import { buildSpeciesV2 } from './species-v2.mjs';

/* ---------- 공통 부품 ---------- */
function limbPivot(parent, x, y, z, r, len, mat, opts = {}) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  parent.add(pivot);
  add(pivot, capsuleGeo(r, len, 6, 14), mat, { pos: [0, -len / 2 - r * 0.35, 0] });
  if (opts.hand !== false) {
    add(pivot, sphereGeo(r * 1.18, 16, 12), opts.handMat ?? mat, { pos: [0, -len - r * 0.75, 0] });
  }
  const hand = new THREE.Group();
  hand.position.set(0, -len - r * 0.75, 0.02);
  pivot.add(hand);
  pivot.userData.hand = hand;
  pivot.rotation.z = opts.spread ?? 0;
  return pivot;
}

function legPivot(parent, x, y, r, len, mat, footMat) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, 0);
  parent.add(pivot);
  add(pivot, capsuleGeo(r, len, 6, 12), mat, { pos: [0, -len / 2, 0] });
  add(pivot, sphereGeo(1, 16, 12), footMat ?? mat, {
    pos: [0, -len - r * 0.2, r * 0.55], scale: [r * 1.2, r * 0.62, r * 1.7]
  });
  return pivot;
}

/* ============================================================
   1. 곰 — 곰뎅
   ============================================================ */
function buildBear(def) {
  const p = def.palette;
  const body = furMat(p.body);
  const dark = furMat(p.bodyDark);
  const cream = furMat(p.belly);
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const hipY = 0.26;
  const torso = new THREE.Group();
  bodyPivot.add(torso);

  const profile = [[0.001, 0.20], [0.20, 0.22], [0.275, 0.34], [0.30, 0.48], [0.295, 0.62], [0.265, 0.74], [0.20, 0.84], [0.001, 0.85]];
  add(torso, latheGeo(profile, 32), body);
  add(torso, sphereGeo(1, 24, 18), cream, { pos: [0, 0.44, 0.17], scale: [0.19, 0.23, 0.14], cast: false });

  const legL = legPivot(bodyPivot, -0.135, hipY, 0.098, 0.22, body, dark);
  const legR = legPivot(bodyPivot, 0.135, hipY, 0.098, 0.22, body, dark);

  const armL = limbPivot(bodyPivot, -0.315, 0.72, 0, 0.086, 0.28, body, { spread: -0.12, handMat: cream });
  const armR = limbPivot(bodyPivot, 0.315, 0.72, 0, 0.086, 0.28, body, { spread: 0.12, handMat: cream });

  const tail = new THREE.Group();
  tail.position.set(0, 0.32, -0.27);
  bodyPivot.add(tail);
  add(tail, sphereGeo(0.07, 14, 12), cream);

  const neckY = 0.85;
  const headPivot = new THREE.Group();
  headPivot.position.set(0, neckY, 0);
  bodyPivot.add(headPivot);
  const head = new THREE.Group();
  head.position.set(0, 0.30, 0);
  headPivot.add(head);

  add(head, sphereGeo(def.head.r, 34, 28), body, { scale: [1.05, def.head.squashY, 0.98] });

  // 주둥이 · 코
  add(head, sphereGeo(1, 26, 20), cream, { pos: [0, -0.135, 0.245], scale: [0.165, 0.115, 0.125] });
  add(head, sphereGeo(1, 16, 12), glossyMat(p.nose, 0.18), { pos: [0, -0.105, 0.335], scale: [0.058, 0.044, 0.04] });

  // 귀
  const earL = new THREE.Group();
  const earR = new THREE.Group();
  for (const [g, s] of [[earL, -1], [earR, 1]]) {
    g.position.set(s * 0.235, 0.245, -0.03);
    head.add(g);
    add(g, sphereGeo(0.118, 20, 16), body, { scale: [1, 1, 0.6] });
    add(g, sphereGeo(0.072, 16, 12), furMat(p.inner), { pos: [0, 0, 0.042], scale: [1, 1, 0.36] });
  }

  // 목도리(시그니처)
  const scarf = new THREE.Group();
  scarf.position.set(0, neckY + 0.005, 0);
  bodyPivot.add(scarf);
  add(scarf, torusGeo(0.165, 0.072, Math.PI * 2, 12, 30), furMat(p.accent), { rot: [Math.PI / 2, 0, 0], pos: [0, 0.01, 0] });
  add(scarf, sphereGeo(1, 16, 14), furMat(p.accent), { pos: [0.085, -0.15, 0.15], scale: [0.075, 0.12, 0.055], rot: [0, 0, 0.18] });
  add(scarf, sphereGeo(1, 12, 10), furMat(p.accent), { pos: [0.06, -0.26, 0.14], scale: [0.065, 0.07, 0.05], cast: false });

  const face = buildFace(def, head);

  return {
    root, bodyPivot, torso, headPivot, head, face,
    armL, armR, legL, legR, tail,
    ears: [earL, earR],
    extras: { scarf },
    dims: { hipY, neckY, shoulderY: 0.72, shoulderX: 0.315, torsoTop: 0.85, torsoBottom: 0.20, chestR: 0.30, waistR: 0.275, headY: neckY + 0.30 },
    totalHeight: neckY + 0.30 + def.head.r * def.head.squashY
  };
}

/* ============================================================
   2. 토끼 — 뭉치
   ============================================================ */
function buildRabbit(def) {
  const p = def.palette;
  const body = furMat(p.body);
  const cream = furMat(p.belly);
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const hipY = 0.28;
  const torso = new THREE.Group();
  bodyPivot.add(torso);

  const profile = [[0.001, 0.22], [0.155, 0.24], [0.215, 0.36], [0.225, 0.50], [0.205, 0.64], [0.16, 0.76], [0.001, 0.775]];
  add(torso, latheGeo(profile, 30), body);
  add(torso, sphereGeo(1, 24, 18), cream, { pos: [0, 0.40, 0.13], scale: [0.15, 0.22, 0.12], cast: false });

  const legL = legPivot(bodyPivot, -0.095, hipY, 0.075, 0.25, body, body);
  const legR = legPivot(bodyPivot, 0.095, hipY, 0.075, 0.25, body, body);

  const armL = limbPivot(bodyPivot, -0.245, 0.64, 0, 0.064, 0.26, body, { spread: -0.14, handMat: cream });
  const armR = limbPivot(bodyPivot, 0.245, 0.64, 0, 0.064, 0.26, body, { spread: 0.14, handMat: cream });

  const tail = new THREE.Group();
  tail.position.set(0, 0.30, -0.21);
  bodyPivot.add(tail);
  add(tail, sphereGeo(0.072, 16, 14), cream);

  const neckY = 0.775;
  const headPivot = new THREE.Group();
  headPivot.position.set(0, neckY, 0);
  bodyPivot.add(headPivot);
  const head = new THREE.Group();
  head.position.set(0, 0.275, 0);
  headPivot.add(head);
  add(head, sphereGeo(def.head.r, 34, 28), body, { scale: [1.0, def.head.squashY, 0.98] });

  add(head, sphereGeo(1, 20, 16), cream, { pos: [0, -0.125, 0.225], scale: [0.10, 0.08, 0.08], cast: false });
  add(head, sphereGeo(1, 14, 10), glossyMat(p.nose, 0.18), { pos: [0, -0.10, 0.285], scale: [0.029, 0.023, 0.024] });

  // 긴 귀 — 한쪽은 살짝 접힘
  const earL = new THREE.Group();
  earL.position.set(-0.115, 0.235, -0.02);
  earL.rotation.z = 0.18;
  head.add(earL);
  add(earL, capsuleGeo(0.062, 0.30, 6, 14), body, { pos: [0, 0.20, 0], scale: [1, 1, 0.55] });
  add(earL, capsuleGeo(0.036, 0.25, 5, 12), furMat(p.inner), { pos: [0, 0.20, 0.028], scale: [1, 1, 0.32] });

  const earR = new THREE.Group();
  earR.position.set(0.125, 0.235, -0.02);
  earR.rotation.z = -0.34;
  head.add(earR);
  add(earR, capsuleGeo(0.062, 0.27, 6, 14), body, { pos: [0.04, 0.18, 0], rot: [0, 0, -0.3], scale: [1, 1, 0.55] });
  add(earR, capsuleGeo(0.036, 0.22, 5, 12), furMat(p.inner), { pos: [0.04, 0.18, 0.028], rot: [0, 0, -0.3], scale: [1, 1, 0.32] });

  const face = buildFace(def, head);

  return {
    root, bodyPivot, torso, headPivot, head, face,
    armL, armR, legL, legR, tail,
    ears: [earL, earR],
    extras: {},
    dims: { hipY, neckY, shoulderY: 0.64, shoulderX: 0.245, torsoTop: 0.775, torsoBottom: 0.22, chestR: 0.225, waistR: 0.21, headY: neckY + 0.275 },
    totalHeight: neckY + 0.275 + def.head.r + 0.30
  };
}

/* ============================================================
   3. 로봇 — 채티 (다리 없이 호버)
   ============================================================ */
function buildRobot(def) {
  const p = def.palette;
  const shell = shellMat(p.body);
  const shellDark = shellMat(p.bodyDark, { rough: 0.45 });
  const accent = shellMat(p.accent, { rough: 0.3 });
  const glow = glowMat(p.inner, 1.7);
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const torso = new THREE.Group();
  bodyPivot.add(torso);

  const profile = [[0.001, 0.14], [0.175, 0.16], [0.245, 0.30], [0.255, 0.46], [0.23, 0.62], [0.17, 0.74], [0.001, 0.755]];
  add(torso, latheGeo(profile, 30), shell);

  add(torso, torusGeo(0.095, 0.02, Math.PI * 2, 8, 28), accent, { pos: [0, 0.48, 0.212] });
  add(torso, sphereGeo(0.048, 16, 12), glow, { pos: [0, 0.48, 0.225], cast: false });
  add(torso, torusGeo(0.238, 0.02, Math.PI * 2, 8, 30), accent, { pos: [0, 0.24, 0], rot: [Math.PI / 2, 0, 0] });

  const base = new THREE.Group();
  base.position.set(0, 0.10, 0);
  bodyPivot.add(base);
  add(base, sphereGeo(1, 24, 16), shellDark, { scale: [0.215, 0.12, 0.215] });
  add(base, torusGeo(0.185, 0.026, Math.PI * 2, 8, 30), accent, { pos: [0, -0.05, 0], rot: [Math.PI / 2, 0, 0] });
  add(base, cylinderGeo(0.14, 0.175, 0.012, 26), glow, { pos: [0, -0.108, 0], cast: false });

  const legL = null;
  const legR = null;

  function robotArm(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.30, 0.62, 0);
    bodyPivot.add(pivot);
    add(pivot, sphereGeo(0.058, 14, 12), shellDark);
    add(pivot, capsuleGeo(0.042, 0.09, 5, 12), shell, { pos: [0, -0.095, 0] });
    add(pivot, sphereGeo(0.043, 12, 10), accent, { pos: [0, -0.165, 0] });
    add(pivot, capsuleGeo(0.037, 0.075, 5, 12), shell, { pos: [0, -0.23, 0] });
    add(pivot, sphereGeo(0.052, 14, 12), shellDark, { pos: [0, -0.30, 0] });
    const hand = new THREE.Group();
    hand.position.set(0, -0.30, 0.02);
    pivot.add(hand);
    pivot.userData.hand = hand;
    pivot.rotation.z = side * 0.18;
    return pivot;
  }
  const armL = robotArm(-1);
  const armR = robotArm(1);

  const neckY = 0.755;
  const headPivot = new THREE.Group();
  headPivot.position.set(0, neckY, 0);
  bodyPivot.add(headPivot);
  const head = new THREE.Group();
  head.position.set(0, 0.28, 0);
  headPivot.add(head);

  add(head, sphereGeo(def.head.r, 34, 28), shell, { scale: [1.04, def.head.squashY, 1.0] });
  // 바이저 테두리
  add(head, torusGeo(def.head.r * 0.78, 0.014, Math.PI * 2, 6, 44), accent, {
    pos: [0, 0.01, def.head.r * 0.52], rot: [0, 0, 0], scale: [1, 0.86, 1]
  });

  const earL = new THREE.Group();
  const earR = new THREE.Group();
  for (const [g, s] of [[earL, -1], [earR, 1]]) {
    g.position.set(s * def.head.r * 0.95, 0.0, 0);
    head.add(g);
    add(g, sphereGeo(0.08, 16, 12), shellDark, { scale: [0.6, 1, 1] });
    add(g, sphereGeo(0.042, 12, 10), glow, { pos: [s * 0.042, 0, 0], scale: [0.5, 1, 1], cast: false });
  }

  const antenna = new THREE.Group();
  antenna.position.set(0, def.head.r * 0.84, -0.02);
  head.add(antenna);
  add(antenna, cylinderGeo(0.011, 0.011, 0.18, 8), metalMat(0xB9C4D2, 0.3), { pos: [0, 0.09, 0] });
  add(antenna, sphereGeo(0.05, 16, 12), glow, { pos: [0, 0.20, 0], cast: false });

  const face = buildVisorFace(def, head);

  return {
    root, bodyPivot, torso, headPivot, head, face,
    armL, armR, legL, legR,
    tail: null,
    ears: [earL, earR],
    extras: { base, antenna, hover: true },
    dims: { hipY: 0.14, neckY, shoulderY: 0.62, shoulderX: 0.30, torsoTop: 0.755, torsoBottom: 0.14, chestR: 0.255, waistR: 0.24, headY: neckY + 0.28 },
    totalHeight: neckY + 0.28 + def.head.r * def.head.squashY
  };
}

/* ============================================================
   4. 푸들 — 꼬미
   ============================================================ */
function buildPoodle(def) {
  const p = def.palette;
  const body = furMat(p.body);
  const curl = furMat(p.bodyDark);
  const cream = furMat(p.belly);
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const hipY = 0.22;
  const torso = new THREE.Group();
  bodyPivot.add(torso);

  const profile = [[0.001, 0.16], [0.185, 0.18], [0.26, 0.30], [0.275, 0.44], [0.25, 0.58], [0.19, 0.68], [0.001, 0.695]];
  add(torso, latheGeo(profile, 30), body);
  add(torso, sphereGeo(1, 22, 16), cream, { pos: [0, 0.40, 0.16], scale: [0.16, 0.19, 0.11], cast: false });

  for (const [x, y, z, s] of [[-0.22, 0.50, 0.10, 0.062], [0.22, 0.50, 0.10, 0.062], [-0.245, 0.30, 0.04, 0.055], [0.245, 0.30, 0.04, 0.055], [0, 0.58, -0.19, 0.07]]) {
    add(torso, sphereGeo(1, 12, 10), curl, { pos: [x, y, z], scale: [s * 1.5, s * 1.1, s * 1.2], cast: false });
  }

  const legL = legPivot(bodyPivot, -0.115, hipY, 0.082, 0.19, body, body);
  const legR = legPivot(bodyPivot, 0.115, hipY, 0.082, 0.19, body, body);

  const armL = limbPivot(bodyPivot, -0.295, 0.60, 0, 0.075, 0.22, body, { spread: -0.2, handMat: cream });
  const armR = limbPivot(bodyPivot, 0.295, 0.60, 0, 0.075, 0.22, body, { spread: 0.2, handMat: cream });

  const tail = new THREE.Group();
  tail.position.set(0, 0.34, -0.24);
  bodyPivot.add(tail);
  add(tail, sphereGeo(0.062, 12, 10), curl, { scale: [1.2, 1.1, 1] });
  add(tail, sphereGeo(0.048, 12, 10), curl, { pos: [0, 0.065, 0.01], cast: false });

  const neckY = 0.695;
  const headPivot = new THREE.Group();
  headPivot.position.set(0, neckY, 0);
  bodyPivot.add(headPivot);
  const head = new THREE.Group();
  head.position.set(0, 0.275, 0);
  headPivot.add(head);
  add(head, sphereGeo(def.head.r, 32, 26), body, { scale: [1.03, def.head.squashY, 0.98] });

  // 정수리 곱슬 — 머리 위를 덮는 작은 뭉치
  const curls = [[0, 0.275, -0.02, 0.085], [-0.135, 0.245, 0.04, 0.068], [0.135, 0.245, 0.04, 0.068], [-0.07, 0.285, -0.14, 0.062], [0.07, 0.285, -0.14, 0.062]];
  for (const [x, y, z, s] of curls) {
    add(head, sphereGeo(1, 14, 12), curl, { pos: [x, y, z], scale: [s * 1.4, s * 1.2, s * 1.3], cast: false });
  }

  add(head, sphereGeo(1, 22, 16), cream, { pos: [0, -0.135, 0.225], scale: [0.115, 0.085, 0.09] });
  add(head, sphereGeo(1, 16, 12), glossyMat(p.nose, 0.18), { pos: [0, -0.108, 0.295], scale: [0.034, 0.028, 0.028] });

  // 처진 긴 귀
  const earL = new THREE.Group();
  const earR = new THREE.Group();
  for (const [g, s] of [[earL, -1], [earR, 1]]) {
    g.position.set(s * 0.265, 0.09, 0.02);
    head.add(g);
    add(g, capsuleGeo(0.068, 0.16, 6, 14), body, { pos: [s * 0.02, -0.09, 0], rot: [0, 0, s * 0.2], scale: [1, 1, 0.8] });
    add(g, sphereGeo(0.062, 14, 12), curl, { pos: [s * 0.055, -0.215, 0], scale: [1.1, 1.2, 1] });
    add(g, sphereGeo(0.042, 12, 10), curl, { pos: [s * 0.075, -0.265, 0.02], cast: false });
  }

  const face = buildFace(def, head);

  const collar = new THREE.Group();
  collar.position.set(0, neckY + 0.01, 0);
  bodyPivot.add(collar);
  add(collar, torusGeo(0.135, 0.028, Math.PI * 2, 8, 24), furMat('#4B8FD6'), { rot: [Math.PI / 2, 0, 0] });
  add(collar, sphereGeo(0.032, 12, 10), metalMat('#E7C86A', 0.3), { pos: [0, -0.02, 0.14] });

  return {
    root, bodyPivot, torso, headPivot, head, face,
    armL, armR, legL, legR, tail,
    ears: [earL, earR],
    extras: { collar },
    dims: { hipY, neckY, shoulderY: 0.60, shoulderX: 0.295, torsoTop: 0.695, torsoBottom: 0.16, chestR: 0.275, waistR: 0.26, headY: neckY + 0.275 },
    totalHeight: neckY + 0.275 + def.head.r * def.head.squashY
  };
}

/* ============================================================
   5. 다람쥐 — 포로리
   ============================================================ */
function buildSquirrel(def) {
  const p = def.palette;
  const body = furMat(p.body);
  const cream = furMat(p.belly);
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const hipY = 0.24;
  const torso = new THREE.Group();
  bodyPivot.add(torso);

  const profile = [[0.001, 0.19], [0.165, 0.21], [0.235, 0.32], [0.245, 0.44], [0.218, 0.56], [0.165, 0.65], [0.001, 0.665]];
  add(torso, latheGeo(profile, 30), body);
  add(torso, sphereGeo(1, 22, 16), cream, { pos: [0, 0.37, 0.13], scale: [0.145, 0.18, 0.11], cast: false });

  const legL = legPivot(bodyPivot, -0.095, hipY, 0.07, 0.21, body, cream);
  const legR = legPivot(bodyPivot, 0.095, hipY, 0.07, 0.21, body, cream);

  const armL = limbPivot(bodyPivot, -0.255, 0.56, 0, 0.058, 0.23, body, { spread: -0.18, handMat: cream });
  const armR = limbPivot(bodyPivot, 0.255, 0.56, 0, 0.058, 0.23, body, { spread: 0.18, handMat: cream });

  // S자 왕복 꼬리 — 몸 뒤에서 머리 위로
  const tail = new THREE.Group();
  tail.position.set(0, 0.26, -0.19);
  bodyPivot.add(tail);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.05, 0.28, -0.17),
    new THREE.Vector3(0.12, 0.62, -0.26),
    new THREE.Vector3(0.11, 0.95, -0.26),
    new THREE.Vector3(0.04, 1.10, -0.32)
  ]);
  const N = 12;
  for (let i = 0; i < N; i += 1) {
    const t = i / (N - 1);
    const pos = curve.getPoint(t);
    const rad = 0.075 + Math.sin(t * Math.PI) * 0.10;
    const tip = t > 0.82;
    add(tail, sphereGeo(1, 14, 12), tip ? cream : body, {
      pos: [pos.x, pos.y, pos.z], scale: [rad * 1.18, rad * 1.12, rad * 1.18]
    });
  }

  const neckY = 0.665;
  const headPivot = new THREE.Group();
  headPivot.position.set(0, neckY, 0);
  bodyPivot.add(headPivot);
  const head = new THREE.Group();
  head.position.set(0, 0.26, 0);
  headPivot.add(head);
  add(head, sphereGeo(def.head.r, 32, 26), body, { scale: [1.02, def.head.squashY, 0.98] });

  add(head, sphereGeo(1, 22, 16), cream, { pos: [0, -0.115, 0.205], scale: [0.135, 0.115, 0.10], cast: false });
  add(head, sphereGeo(1, 16, 12), glossyMat(p.nose, 0.18), { pos: [0, -0.085, 0.30], scale: [0.031, 0.025, 0.024] });
  add(head, sphereGeo(1, 10, 8), glossyMat('#FFFBF2', 0.3), { pos: [-0.017, -0.155, 0.275], scale: [0.017, 0.024, 0.012], cast: false });
  add(head, sphereGeo(1, 10, 8), glossyMat('#FFFBF2', 0.3), { pos: [0.017, -0.155, 0.275], scale: [0.017, 0.024, 0.012], cast: false });

  // 뾰족 귀
  const earL = new THREE.Group();
  const earR = new THREE.Group();
  for (const [g, s] of [[earL, -1], [earR, 1]]) {
    g.position.set(s * 0.175, 0.235, -0.02);
    g.rotation.z = -s * 0.2;
    head.add(g);
    add(g, coneGeo(0.082, 0.17, 14), body, { pos: [0, 0.065, 0] });
    add(g, coneGeo(0.038, 0.08, 12), furMat(p.inner), { pos: [0, 0.09, 0.04], scale: [1, 1, 0.5], cast: false });
  }

  const face = buildFace(def, head);

  return {
    root, bodyPivot, torso, headPivot, head, face,
    armL, armR, legL, legR, tail,
    ears: [earL, earR],
    extras: {},
    dims: { hipY, neckY, shoulderY: 0.56, shoulderX: 0.255, torsoTop: 0.665, torsoBottom: 0.19, chestR: 0.245, waistR: 0.23, headY: neckY + 0.26 },
    totalHeight: neckY + 0.26 + def.head.r * def.head.squashY
  };
}

/* ============================================================
   6. 부엉이 — 버핏 (동물 미정 → 시안 제안)
   ============================================================ */
function buildOwl(def) {
  const p = def.palette;
  const body = furMat(p.body);
  const cream = furMat(p.belly);
  const dark = furMat(p.bodyDark);
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const hipY = 0.18;
  const torso = new THREE.Group();
  bodyPivot.add(torso);

  const profile = [[0.001, 0.14], [0.17, 0.16], [0.285, 0.30], [0.315, 0.46], [0.30, 0.62], [0.255, 0.74], [0.23, 0.82], [0.001, 0.835]];
  add(torso, latheGeo(profile, 32), body);
  // 배 깃 — 겹친 비늘
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 3 - i; j += 1) {
      add(torso, sphereGeo(1, 14, 10), cream, {
        pos: [(j - (2 - i) / 2) * 0.08, 0.30 + i * 0.08, 0.225 - i * 0.012],
        scale: [0.048, 0.038, 0.028], cast: false
      });
    }
  }

  // 발톱
  const legL = new THREE.Group();
  const legR = new THREE.Group();
  for (const [g, s] of [[legL, -1], [legR, 1]]) {
    g.position.set(s * 0.105, hipY, 0.02);
    bodyPivot.add(g);
    add(g, capsuleGeo(0.045, 0.04, 5, 10), dark, { pos: [0, -0.03, 0] });
    for (const k of [-1, 0, 1]) {
      add(g, capsuleGeo(0.019, 0.04, 4, 8), metalMat(p.nose, 0.45), {
        pos: [k * 0.038, -0.078, 0.032], rot: [0.5, 0, k * 0.2]
      });
    }
  }

  function wing(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.325, 0.60, 0);
    bodyPivot.add(pivot);
    add(pivot, sphereGeo(1, 18, 14), dark, { pos: [side * 0.02, -0.15, 0], scale: [0.07, 0.20, 0.105], rot: [0, 0, side * 0.14] });
    add(pivot, sphereGeo(1, 14, 10), body, { pos: [side * 0.015, -0.28, 0.01], scale: [0.05, 0.09, 0.075], cast: false });
    const hand = new THREE.Group();
    hand.position.set(side * 0.015, -0.30, 0.02);
    pivot.add(hand);
    pivot.userData.hand = hand;
    pivot.rotation.z = side * 0.12;
    return pivot;
  }
  const armL = wing(-1);
  const armR = wing(1);

  const tail = new THREE.Group();
  tail.position.set(0, 0.18, -0.22);
  bodyPivot.add(tail);
  for (const k of [-1, 0, 1]) {
    add(tail, coneGeo(0.05, 0.18, 10), dark, { pos: [k * 0.05, 0.02, -0.04], rot: [-1.9, 0, k * 0.25], scale: [1, 1, 0.5] });
  }

  const neckY = 0.82;
  const headPivot = new THREE.Group();
  headPivot.position.set(0, neckY, 0);
  bodyPivot.add(headPivot);
  const head = new THREE.Group();
  head.position.set(0, 0.22, 0);
  headPivot.add(head);
  add(head, sphereGeo(def.head.r, 34, 28), body, { scale: [1.1, 0.94, 1.0] });

  // 얼굴 원판 — 두 개의 둥근 판이 겹친 하트형
  for (const s of [-1, 1]) {
    add(head, sphereGeo(1, 26, 20), cream, {
      pos: [s * 0.105, 0.015, 0.245], scale: [0.175, 0.195, 0.085], cast: false
    });
  }
  add(head, coneGeo(0.045, 0.085, 12), metalMat(p.nose, 0.35), { pos: [0, -0.075, 0.345], rot: [1.2, 0, 0] });

  // 귀깃
  const earL = new THREE.Group();
  const earR = new THREE.Group();
  for (const [g, s] of [[earL, -1], [earR, 1]]) {
    g.position.set(s * 0.215, 0.235, -0.02);
    g.rotation.z = -s * 0.3;
    head.add(g);
    add(g, coneGeo(0.065, 0.15, 12), body, { pos: [0, 0.055, 0] });
    add(g, coneGeo(0.034, 0.08, 10), dark, { pos: [0, 0.09, 0.02], cast: false });
  }

  const face = buildFace(def, head);

  return {
    root, bodyPivot, torso, headPivot, head, face,
    armL, armR, legL, legR, tail,
    ears: [earL, earR],
    extras: {},
    dims: { hipY, neckY, shoulderY: 0.60, shoulderX: 0.325, torsoTop: 0.835, torsoBottom: 0.14, chestR: 0.315, waistR: 0.285, headY: neckY + 0.22 },
    totalHeight: neckY + 0.22 + def.head.r * 0.94
  };
}

const BUILDERS = {
  bear: buildBear,
  rabbit: buildRabbit,
  robot: buildRobot,
  poodle: buildPoodle,
  squirrel: buildSquirrel,
  owl: buildOwl
};

export function buildSpecies(def) {
  // DESIGN V2 (곰뎅·꼬미) — 전용 빌더로 분기. V1 6종은 그대로 둔다.
  if (def.design === 'v2') return buildSpeciesV2(def);
  const fn = BUILDERS[def.species];
  if (!fn) throw new Error(`UNKNOWN_SPECIES:${def.species}`);
  return fn(def);
}
