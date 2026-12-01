/**
 * Pickle AI Village — DESIGN V2 표정 파츠
 * VILLAGE-CHARACTER-DESIGN-V2 | v2.0.0
 *
 * V1 의 문제(번쩍이는 검은 유리구슬 눈, 인위적인 U자 입)를 없애고,
 * 큰 맑은 홍채 + 자연스러운 미소선 + 은은한 볼터치로 다시 만들었다.
 * 인터페이스는 V1 과 동일하다(builder/animation 코드를 고치지 않기 위해):
 *   { group, eyes:[{group,open,happy,closed,lid,side}], openEyes, happyEyes, closedEyes,
 *     sleepyLids, brows, mouth:{group,smile,open,flat,o,cat}, blush }
 */

import * as THREE from 'three';
import { add } from './character-kit.mjs';
import {
  v2FurMat, v2EyeMat, v2EyeDisc, v2Tube, v2BlushMat, v2LineMat, v2FluffySphere
} from './character-materials.mjs';

/**
 * @param {object} def 캐릭터 정의
 * @param {THREE.Group} head 머리 그룹(원점 = 머리 중심)
 */
export function buildFaceV2(def, head) {
  const f = def.face;
  const pal = def.palette;
  const r = def.head.r;
  const S = def.head.scale ?? [1, 1, 1];
  const rx = r * S[0];
  const ry = r * S[1];
  const rz = r * S[2];

  /** 타원체 표면 위의 점과 바깥 법선 */
  const surf = (x, y, inset = 1) => {
    const t = 1 - (x / rx) ** 2 - (y / ry) ** 2;
    const z = rz * Math.sqrt(Math.max(0.0004, t)) * inset;
    return new THREE.Vector3(x, y, z);
  };
  const normalAt = (p) => new THREE.Vector3(p.x / (rx * rx), p.y / (ry * ry), p.z / (rz * rz)).normalize();
  const faceQuat = (p) => {
    const q = new THREE.Quaternion();
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normalAt(p));
    return q;
  };

  const g = new THREE.Group();
  g.name = 'face';
  head.add(g);

  const eyeR = f.eyeSize;
  const eyeX = f.eyeGap * rx;
  const eyeY = (f.eyeY ?? 0) * ry;
  const mouthY = f.mouthY ?? -0.16;
  const mouthZ = f.mouthZ ?? (f.mouthSurfaceZ ? f.mouthSurfaceZ(mouthY) + 0.002 : surf(0, mouthY, 1).z);
  const mouthW = f.mouth ?? 0.10;

  const eyeSpec = def.eye ?? {
    irisTop: '#2E4A60', irisBottom: '#7FA8C4', pupil: 'rgba(16,22,30,0.92)', rim: '#2C3A45'
  };
  const eyeMat = v2EyeMat(eyeSpec);
  const lineMat = v2LineMat(def.lineColor ?? '#4A342C');
  const furColor = pal.body;

  const parts = {
    eyes: [], brows: [], mouth: {}, blush: [],
    openEyes: [], happyEyes: [], closedEyes: [], sleepyLids: []
  };

  /* ---------------- 눈 ---------------- */
  for (const side of [-1, 1]) {
    const p = surf(side * eyeX, eyeY, 0.992);
    const eyeGroup = new THREE.Group();
    eyeGroup.position.copy(p);
    eyeGroup.quaternion.copy(faceQuat(p));
    eyeGroup.name = `eye-${side < 0 ? 'L' : 'R'}`;
    g.add(eyeGroup);

    // 뜬 눈 — 홍채 텍스처를 구운 볼록 렌즈
    const open = new THREE.Group();
    open.name = 'open';
    eyeGroup.add(open);
    const disc = new THREE.Mesh(v2EyeDisc(36, 0.10), eyeMat);
    disc.scale.set(eyeR, eyeR * 1.06, eyeR);
    disc.position.z = 0.006;
    disc.castShadow = false;
    open.add(disc);

    // 기쁨 눈 — 부드러운 ∩ 아치
    const happy = new THREE.Group();
    happy.name = 'happy';
    happy.visible = false;
    eyeGroup.add(happy);
    const arc = new THREE.Mesh(
      v2Tube([
        [-eyeR * 0.95, -eyeR * 0.06, 0.01],
        [-eyeR * 0.55, eyeR * 0.46, 0.012],
        [0, eyeR * 0.60, 0.012],
        [eyeR * 0.55, eyeR * 0.46, 0.012],
        [eyeR * 0.95, -eyeR * 0.06, 0.01]
      ], eyeR * 0.15, 20, 6),
      lineMat
    );
    arc.castShadow = false;
    happy.add(arc);

    // 감은 눈 — 짧은 선
    const closed = new THREE.Group();
    closed.name = 'closed';
    closed.visible = false;
    eyeGroup.add(closed);
    const cl = new THREE.Mesh(
      v2Tube([[-eyeR * 0.85, 0, 0.01], [0, -eyeR * 0.10, 0.012], [eyeR * 0.85, 0, 0.01]], eyeR * 0.13, 14, 6),
      lineMat
    );
    cl.castShadow = false;
    closed.add(cl);

    // 졸린 눈 — 위쪽 눈꺼풀(털색 반원)로 절반을 덮는다
    const lid = new THREE.Group();
    lid.name = 'lid';
    lid.visible = false;
    eyeGroup.add(lid);
    const lidGeo = new THREE.CircleGeometry(1, 26, 0, Math.PI);
    const lidMesh = new THREE.Mesh(lidGeo, v2FurMat(furColor, { bump: 0.014, sheen: 0.9 }));
    lidMesh.scale.set(eyeR * 1.06, eyeR * 1.10, 1);
    lidMesh.position.set(0, eyeR * 0.34, eyeR * 0.06);
    lidMesh.castShadow = false;
    lid.add(lidMesh);

    parts.eyes.push({ group: eyeGroup, open, happy, closed, lid, side });
    parts.openEyes.push(open);
    parts.happyEyes.push(happy);
    parts.closedEyes.push(closed);
    parts.sleepyLids.push(lid);

    /* ---------------- 눈썹 ---------------- */
    if (f.brow > 0) {
      const bp = surf(side * eyeX * 1.03, eyeY + eyeR * 1.55, 1.0);
      const holder = new THREE.Group();
      holder.position.copy(bp);
      holder.quaternion.copy(faceQuat(bp));
      head.add(holder);
      const inner = new THREE.Group();
      holder.add(inner);
      const browMesh = new THREE.Mesh(
        v2Tube([
          [-eyeR * 0.40, -eyeR * 0.03, 0.006],
          [0, eyeR * 0.07, 0.010],
          [eyeR * 0.40, -eyeR * 0.03, 0.006]
        ], f.brow * 0.82, 10, 5),
        lineMat
      );
      browMesh.castShadow = false;
      inner.add(browMesh);
      inner.userData.baseZ = 0;
      parts.brows.push(inner);
    }
  }

  /* ---------------- 입 ---------------- */
  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(0, mouthY, mouthZ);
  g.add(mouthGroup);
  const mw = mouthW / 2;
  const mr = Math.max(0.0032, mouthW * 0.045);

  // 기본 — 곰인형 미소: 가는 선이 양쪽으로 살짝 올라가는 두 아치
  const smile = new THREE.Group();
  smile.name = 'smile';
  mouthGroup.add(smile);
  for (const s of [-1, 1]) {
    const arc = new THREE.Mesh(
      v2Tube([
        [0, 0.002, 0.008],
        [s * mw * 0.34, -0.010, 0.010],
        [s * mw * 0.68, -0.004, 0.010],
        [s * mw * 0.94, 0.011, 0.006]
      ], mr * 0.95, 16, 6),
      lineMat
    );
    arc.castShadow = false;
    smile.add(arc);
  }

  // 기쁨 — 작게 벌린 입 + 혀
  const openMouth = new THREE.Group();
  openMouth.name = 'open';
  openMouth.visible = false;
  mouthGroup.add(openMouth);
  add(openMouth, v2FluffySphere(1, 18, 14, 0.02, 5), v2LineMat('#7A4446'), {
    pos: [0, -0.006, 0.002], scale: [mw * 0.82, mouthW * 0.56, mouthW * 0.20], cast: false
  });
  add(openMouth, new THREE.SphereGeometry(1, 14, 10), v2LineMat('#E48E96'), {
    pos: [0, -mouthW * 0.26, 0.016], scale: [mw * 0.52, mouthW * 0.20, mouthW * 0.10], cast: false
  });

  // 집중 — 짧은 일자 입
  const flatMouth = new THREE.Group();
  flatMouth.name = 'flat';
  flatMouth.visible = false;
  mouthGroup.add(flatMouth);
  const flatMesh = new THREE.Mesh(
    v2Tube([[-mw * 0.62, 0, 0.006], [0, -0.002, 0.008], [mw * 0.62, 0, 0.006]], mr, 12, 6),
    lineMat
  );
  flatMesh.castShadow = false;
  flatMouth.add(flatMesh);

  // 졸림 — 작은 o
  const oMouth = new THREE.Group();
  oMouth.name = 'o';
  oMouth.visible = false;
  mouthGroup.add(oMouth);
  add(oMouth, new THREE.SphereGeometry(1, 14, 12), v2LineMat('#7A4446'), {
    scale: [mouthW * 0.14, mouthW * 0.17, mouthW * 0.10], cast: false
  });

  // 인사 — 고양이 입(ω)
  const catMouth = new THREE.Group();
  catMouth.name = 'cat';
  catMouth.visible = false;
  mouthGroup.add(catMouth);
  for (const s of [-1, 1]) {
    const half = new THREE.Mesh(
      v2Tube([
        [s * mw * 0.04, 0.004, 0.008],
        [s * mw * 0.30, -0.026, 0.008],
        [s * mw * 0.60, 0.002, 0.006]
      ], mr, 10, 6),
      lineMat
    );
    half.castShadow = false;
    catMouth.add(half);
  }

  parts.mouth = { group: mouthGroup, smile, open: openMouth, flat: flatMouth, o: oMouth, cat: catMouth };

  /* ---------------- 코밑 세로선 ---------------- */
  if (f.philtrum !== false && f.noseY !== undefined) {
    // mouthGroup 원점 기준 좌표 (0 = 입 높이)
    const yTop = f.noseY - 0.010 - mouthY;
    const yBot = 0.006;
    if (yTop > yBot) {
      const ph = new THREE.Mesh(
        v2Tube([[0, yTop, 0.008], [0, (yTop + yBot) / 2, 0.014], [0, yBot, 0.011]], mr * 0.85, 10, 5),
        lineMat
      );
      ph.castShadow = false;
      mouthGroup.add(ph);
    }
  }

  /* ---------------- 볼터치 ---------------- */
  const blushMat = v2BlushMat(def.blushColor ?? '#F2919B', 0.72).clone();
  for (const side of [-1, 1]) {
    const bp = surf(side * eyeX * 1.34, eyeY - eyeR * 1.75, 1.0);
    bp.z += 0.008;                       // 턱 곡면에 묻히지 않게 살짝 띄운다
    const holder = new THREE.Group();
    holder.position.copy(bp);
    holder.quaternion.copy(faceQuat(bp));
    g.add(holder);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), blushMat);
    m.scale.set(eyeR * 2.9, eyeR * 1.9, 1);
    m.castShadow = false;
    m.renderOrder = 2;
    holder.add(m);
    parts.blush.push(m);
  }

  parts.group = g;
  return parts;
}
