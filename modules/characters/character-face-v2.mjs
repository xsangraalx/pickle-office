/**
 * Pickle AI Village — DESIGN V2.2 표정 파츠 (곰뎅 · 꼬미)
 * VILLAGE-CHARACTER-DESIGN-V2.2 | v2.2.0
 *
 * V2.1 지적:
 *  · 눈이 지나치게 크고 부릅떠서 만화 스티커 같다
 *  · 입이 과장된 U자형 미소라 봉제인형이 아니라 이모티콘처럼 보인다
 *
 * V2.2 처리:
 *  · 눈 — 홍채 지름을 머리 폭의 ~14% 로 줄이고, 털에 반쯤 박힌 구슬(돔)로 앉힌다.
 *    작은 캐치라이트 하나. 눈썹은 짧고 부드러운 호, 눈꺼풀선은 얇게.
 *  · 입 — 코 바로 아래의 작은 'w' 두 호(폭 3% 대). 긴 코밑선·U자 미소 금지.
 *  · 볼 — 방사형 그라데이션(경계 없음)으로 은은하게.
 *
 * 인터페이스는 V1 그대로: { group, eyes:[{group,open,happy,closed,lid,side}], openEyes,
 *   happyEyes, closedEyes, sleepyLids, brows, mouth:{group,smile,open,flat,o,cat}, blush }
 */

import * as THREE from 'three';
import { add } from './character-kit.mjs';
import {
  v2FurMat, v2EyeMat, v2EyeDome, v2Tube, v2BlushMat, v2LineMat, v2FluffySphere, v2CurvedPatch
} from './character-materials.mjs';

/**
 * @param {object} def 캐릭터 정의
 * @param {THREE.Group} head 머리 그룹(원점 = 머리 중심)
 * @param {object} place { at(x, y) -> [THREE.Vector3 point, THREE.Vector3 normal] }
 */
export function buildFaceV2(def, head, place) {
  const f = def.face;
  const pal = def.palette;
  const at = place?.at ?? ((x, y) => [new THREE.Vector3(x, y, 0.25), new THREE.Vector3(0, 0, 1)]);

  const g = new THREE.Group();
  g.name = 'face';
  head.add(g);

  const eyeR = f.eyeSize;
  const eyeX = f.eyeGap * (f.headRx ?? def.head.r);
  const eyeY = f.eyeY ?? 0;

  const eyeSpec = def.eye ?? {
    irisTop: '#101C2E', irisBottom: '#3A6088', pupil: 'rgba(6,10,18,0.97)', rim: '#0E1A28'
  };
  const eyeMat = v2EyeMat(eyeSpec);
  const lineMat = v2LineMat(def.lineColor ?? '#4A342C');
  const furColor = pal.body;

  const parts = {
    eyes: [], brows: [], mouth: {}, blush: [],
    openEyes: [], happyEyes: [], closedEyes: [], sleepyLids: []
  };

  const orient = (obj, normal) => {
    obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal.clone().normalize());
  };

  /* ---------------- 눈 ---------------- */
  for (const side of [-1, 1]) {
    const [pt, nr] = at(side * eyeX, eyeY);
    const eyeGroup = new THREE.Group();
    // 털에 반쯤 박힌 구슬 — 돔 중심을 표면 안쪽으로 넣어 앞면만 보이게
    eyeGroup.position.copy(pt).addScaledVector(nr, -eyeR * 0.46);
    orient(eyeGroup, nr);
    eyeGroup.name = `eye-${side < 0 ? 'L' : 'R'}`;
    g.add(eyeGroup);

    const open = new THREE.Group();
    open.name = 'open';
    eyeGroup.add(open);
    const dome = new THREE.Mesh(v2EyeDome(1.30, 30, 12), eyeMat);
    dome.scale.setScalar(eyeR);
    dome.castShadow = false;
    open.add(dome);

    // 기쁨 눈 — 작은 ∩ 아치
    const happy = new THREE.Group();
    happy.name = 'happy';
    happy.visible = false;
    eyeGroup.add(happy);
    const arc = new THREE.Mesh(
      v2Tube([
        [-eyeR * 1.05, eyeR * 0.02, 0.004],
        [-eyeR * 0.55, eyeR * 0.62, 0.008],
        [0, eyeR * 0.78, 0.009],
        [eyeR * 0.55, eyeR * 0.62, 0.008],
        [eyeR * 1.05, eyeR * 0.02, 0.004]
      ], Math.max(0.0022, eyeR * 0.115), 20, 6),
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
      v2Tube([[-eyeR * 0.95, 0, 0.004], [0, -eyeR * 0.10, 0.007], [eyeR * 0.95, 0, 0.004]],
        Math.max(0.0016, eyeR * 0.07), 14, 6),
      lineMat
    );
    cl.castShadow = false;
    closed.add(cl);

    // 졸린 눈 — 위쪽 눈꺼풀(털색 반원)로 절반을 덮는다
    const lid = new THREE.Group();
    lid.name = 'lid';
    lid.visible = false;
    eyeGroup.add(lid);
    const lidMesh = new THREE.Mesh(new THREE.CircleGeometry(1, 26, 0, Math.PI),
      v2FurMat(furColor, { bump: 0.016, sheen: 0.3 }));
    lidMesh.scale.set(eyeR * 1.12, eyeR * 1.14, 1);
    lidMesh.position.set(0, eyeR * 0.34, eyeR * 0.10);
    lidMesh.castShadow = false;
    lid.add(lidMesh);

    parts.eyes.push({ group: eyeGroup, open, happy, closed, lid, side });
    parts.openEyes.push(open);
    parts.happyEyes.push(happy);
    parts.closedEyes.push(closed);
    parts.sleepyLids.push(lid);

    /* ---------------- 눈썹 ---------------- */
    if (f.brow > 0) {
      const [bp, bn] = at(side * eyeX * 1.02, eyeY + eyeR * 1.95);
      const holder = new THREE.Group();
      holder.position.copy(bp).addScaledVector(bn, 0.001);
      orient(holder, bn);
      head.add(holder);
      const inner = new THREE.Group();
      holder.add(inner);
      const browMesh = new THREE.Mesh(
        v2Tube([
          [-eyeR * 0.62, -eyeR * 0.10, 0.003],
          [-eyeR * 0.18, eyeR * 0.04, 0.005],
          [eyeR * 0.30, eyeR * 0.02, 0.004],
          [eyeR * 0.56, -eyeR * 0.06, 0.003]
        ], f.brow * 0.8, 14, 5),
        lineMat
      );
      browMesh.castShadow = false;
      browMesh.rotation.z = side * 0.10;   // 바깥쪽이 살짝 내려가는 순한 눈썹
      inner.add(browMesh);
      inner.userData.baseZ = 0;
      parts.brows.push(inner);
    }
  }

  /* ---------------- 입 ---------------- */
  const mouthY = f.mouthY ?? -0.10;
  const [mp, mn] = at(0, mouthY);
  const mouthGroup = new THREE.Group();
  mouthGroup.position.copy(mp).addScaledVector(mn, 0.002);
  orient(mouthGroup, mn);
  g.add(mouthGroup);
  const mw = f.mouth ?? 0.05;
  const mr = Math.max(0.0016, mw * 0.05);

  // 기본 — 작은 'w' 두 호: 가운데에서 살짝 내려갔다가 바깥으로 올라간다
  const smile = new THREE.Group();
  smile.name = 'smile';
  mouthGroup.add(smile);
  for (const s of [-1, 1]) {
    const arc = new THREE.Mesh(
      v2Tube([
        [0, 0.001, 0.003],
        [s * mw * 0.32, -mw * 0.22, 0.005],
        [s * mw * 0.66, -mw * 0.14, 0.005],
        [s * mw * 0.98, mw * 0.04, 0.003]
      ], mr, 16, 6),
      lineMat
    );
    arc.castShadow = false;
    smile.add(arc);
  }

  // 기쁨 — 작게 벌린 입
  const openMouth = new THREE.Group();
  openMouth.name = 'open';
  openMouth.visible = false;
  mouthGroup.add(openMouth);
  add(openMouth, v2FluffySphere(1, 18, 14, 0.02, 5), v2LineMat('#8B5350'), {
    pos: [0, -mw * 0.12, 0.001], scale: [mw * 0.26, mw * 0.22, mw * 0.07], cast: false
  });
  add(openMouth, new THREE.SphereGeometry(1, 14, 10), v2LineMat('#EBA0A2'), {
    pos: [0, -mw * 0.20, 0.006], scale: [mw * 0.15, mw * 0.075, mw * 0.04], cast: false
  });

  // 집중 — 짧은 일자 입
  const flatMouth = new THREE.Group();
  flatMouth.name = 'flat';
  flatMouth.visible = false;
  mouthGroup.add(flatMouth);
  const flatMesh = new THREE.Mesh(
    v2Tube([[-mw * 0.44, 0, 0.003], [0, -mw * 0.05, 0.005], [mw * 0.44, 0, 0.003]], mr * 0.9, 12, 6),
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
    scale: [mw * 0.13, mw * 0.15, mw * 0.07], cast: false
  });

  // 인사 — 작은 고양이 입(ω)
  const catMouth = new THREE.Group();
  catMouth.name = 'cat';
  catMouth.visible = false;
  mouthGroup.add(catMouth);
  for (const s of [-1, 1]) {
    const half = new THREE.Mesh(
      v2Tube([
        [s * mw * 0.03, 0.002, 0.003],
        [s * mw * 0.30, -mw * 0.26, 0.004],
        [s * mw * 0.62, 0.001, 0.003]
      ], mr, 10, 6),
      lineMat
    );
    half.castShadow = false;
    catMouth.add(half);
  }

  parts.mouth = { group: mouthGroup, smile, open: openMouth, flat: flatMouth, o: oMouth, cat: catMouth };

  /* ---------------- 코밑 세로선 (아주 짧게) ---------------- */
  if (f.philtrum !== false && f.noseY !== undefined) {
    const yTop = f.noseY - 0.007 - mp.y;
    const yBot = 0.002;
    if (yTop > yBot + 0.002) {
      const ph = new THREE.Mesh(
        v2Tube([[0, yTop, 0.002], [0, (yTop + yBot) / 2, 0.004], [0, yBot, 0.003]], mr * 0.8, 8, 5),
        lineMat
      );
      ph.castShadow = false;
      mouthGroup.add(ph);
    }
  }

  /* ---------------- 볼터치 ---------------- */
  const blushMat = v2BlushMat(def.blushColor ?? '#F2919B', 0.72).clone();
  for (const side of [-1, 1]) {
    const [bp, bn] = at(side * (eyeX * 1.5 + (f.blushOut ?? 0)), eyeY - eyeR * 2.1);
    const holder = new THREE.Group();
    holder.position.copy(bp).addScaledVector(bn, 0.011);
    orient(holder, bn);
    g.add(holder);
    const m = new THREE.Mesh(v2CurvedPatch((f.headRx ?? def.head.r) * 2.2, 28), blushMat);
    m.scale.set(eyeR * 2.3, eyeR * 1.6, 1);
    m.castShadow = false;
    m.renderOrder = 5;
    holder.add(m);
    parts.blush.push(m);
  }

  parts.group = g;
  return parts;
}
