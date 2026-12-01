/**
 * Pickle AI Village — 표정 파츠 빌더
 * VILLAGE-CHARACTER-DESIGN | v1.0.0
 *
 * 같은 얼굴 리그로 5가지 표정(기본·기쁨·집중·졸림·인사)을 만든다.
 * 표정은 '눈/눈썹/입/볼터치' 파츠의 visible 과 미세 회전만 바꾼다(메시 재생성 없음).
 */

import * as THREE from 'three';
import { add, sphereGeo, capsuleGeo, torusGeo, blushMat, glossyMat, furMat } from './character-kit.mjs';

const EYE_DARK = '#2A1D16';
const EYE_IRIS = '#4A3226';
const MOUTH_IN = '#9C5252';
const TONGUE = '#E6838C';

/**
 * @param {object} def 캐릭터 정의
 * @param {THREE.Group} head 머리 그룹(원점 = 머리 중심)
 * @returns {object} 표정 파츠 참조
 */
export function buildFace(def, head) {
  const r = def.head.r;
  const f = def.face;
  const pal = def.palette;

  const g = new THREE.Group();
  g.name = 'face';
  head.add(g);

  const eyeSize = f.eyeSize;
  const eyeY = f.eyeY * r;
  const eyeGap = f.eyeGap * r;
  const mouthY = eyeY - eyeSize * 2.9;
  const mouthZ = Math.sqrt(Math.max(0.01, r * r - mouthY * mouthY)) * 0.985;

  const parts = {
    eyes: [],
    brows: [],
    mouth: {},
    blush: [],
    openEyes: [],
    happyEyes: [],
    closedEyes: [],
    sleepyLids: []
  };

  /* ---------- 눈 ---------- */
  for (const side of [-1, 1]) {
    const x = side * eyeGap;
    const z = Math.sqrt(Math.max(0.01, r * r - x * x - eyeY * eyeY)) * 0.965;
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(x, eyeY, z);
    eyeGroup.name = `eye-${side < 0 ? 'L' : 'R'}`;
    g.add(eyeGroup);

    /* 뜬 눈 */
    const open = new THREE.Group();
    open.name = 'open';
    eyeGroup.add(open);

    if (f.eyeShape === 'owl') {
      add(open, sphereGeo(1, 20, 16), glossyMat(pal.inner, 0.3), {
        pos: [0, 0, 0], scale: [eyeSize * 0.86, eyeSize * 0.86, eyeSize * 0.5]
      });
      add(open, sphereGeo(1, 16, 14), glossyMat('#1B1712', 0.1), {
        pos: [0, 0, eyeSize * 0.3], scale: [eyeSize * 0.6, eyeSize * 0.66, eyeSize * 0.42]
      });
      add(open, sphereGeo(1, 10, 10), glossyMat('#FFFFFF', 0.05), {
        pos: [side * -eyeSize * 0.2, eyeSize * 0.26, eyeSize * 0.62], scale: [eyeSize * 0.2, eyeSize * 0.22, eyeSize * 0.16], cast: false
      });
    } else {
      add(open, sphereGeo(1, 20, 16), glossyMat(EYE_DARK, 0.2), {
        scale: [eyeSize * 0.96, eyeSize * 1.16, eyeSize * 0.5]
      });
      // 하이라이트 두 개 — 위·왼쪽 큰 점 + 아래 작은 점
      add(open, sphereGeo(1, 12, 10), glossyMat('#FFFFFF', 0.04), {
        pos: [side * -eyeSize * 0.22, eyeSize * 0.38, eyeSize * 0.44],
        scale: [eyeSize * 0.26, eyeSize * 0.28, eyeSize * 0.16], cast: false
      });
      add(open, sphereGeo(1, 10, 8), glossyMat('#FFFFFF', 0.05), {
        pos: [side * eyeSize * 0.36, -eyeSize * 0.36, eyeSize * 0.4],
        scale: [eyeSize * 0.12, eyeSize * 0.13, eyeSize * 0.1], cast: false
      });
    }
    parts.openEyes.push(open);

    /* 기쁨 눈 — ∩ 모양 아치 */
    const happy = new THREE.Group();
    happy.name = 'happy';
    happy.visible = false;
    eyeGroup.add(happy);
    add(happy, torusGeo(eyeSize * 0.92, eyeSize * 0.2, Math.PI, 8, 16), glossyMat(EYE_DARK, 0.3), {
      pos: [0, -eyeSize * 0.1, 0]
    });
    parts.happyEyes.push(happy);

    /* 감은 눈 — 가는 선 */
    const closed = new THREE.Group();
    closed.name = 'closed';
    closed.visible = false;
    eyeGroup.add(closed);
    add(closed, capsuleGeo(eyeSize * 0.13, eyeSize * 1.5, 4, 10), glossyMat(EYE_DARK, 0.35), {
      pos: [0, 0, 0], rot: [0, 0, Math.PI / 2], scale: [1, 1, 0.6]
    });
    parts.closedEyes.push(closed);

    /* 졸린 눈 — 위쪽 눈꺼풀 */
    const lid = new THREE.Group();
    lid.name = 'lid';
    lid.visible = false;
    eyeGroup.add(lid);
    add(lid, sphereGeo(1, 18, 14), furMat(pal.body), {
      pos: [0, eyeSize * 0.62, eyeSize * 0.16],
      scale: [eyeSize * 1.35, eyeSize * 0.85, eyeSize * 0.62]
    });
    add(lid, capsuleGeo(eyeSize * 0.12, eyeSize * 1.25, 4, 10), glossyMat(EYE_DARK, 0.4), {
      pos: [0, -eyeSize * 0.16, eyeSize * 0.42], rot: [0, 0, Math.PI / 2], scale: [1, 1, 0.7]
    });
    parts.sleepyLids.push(lid);

    /* 눈썹 */
    if (f.brow > 0) {
      const brow = add(g, capsuleGeo(eyeSize * 0.09, eyeSize * 0.62, 4, 8), furMat(pal.bodyDark), {
        pos: [x, eyeY + eyeSize * 1.42, z * 0.99],
        rot: [0, 0, Math.PI / 2 + side * 0.06],
        scale: [1, 1, 0.45]
      });
      brow.userData.baseZ = Math.PI / 2 + side * 0.06;
      parts.brows.push(brow);
    }

    parts.eyes.push({ group: eyeGroup, open, happy, closed, lid, side });
  }

  /* ---------- 입 ---------- */
  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(0, mouthY, mouthZ);
  g.add(mouthGroup);

  const smile = new THREE.Group();
  smile.name = 'smile';
  mouthGroup.add(smile);
  add(smile, torusGeo(f.mouth * 0.62, f.mouth * 0.09, Math.PI, 6, 16), glossyMat(EYE_DARK, 0.4), {
    pos: [0, f.mouth * 0.18, 0], rot: [0, 0, Math.PI]
  });

  const openMouth = new THREE.Group();
  openMouth.name = 'open';
  openMouth.visible = false;
  mouthGroup.add(openMouth);
  add(openMouth, sphereGeo(1, 18, 14), glossyMat(MOUTH_IN, 0.5), {
    pos: [0, f.mouth * 0.02, 0], scale: [f.mouth * 0.42, f.mouth * 0.42, f.mouth * 0.3]
  });
  add(openMouth, sphereGeo(1, 12, 10), glossyMat(TONGUE, 0.45), {
    pos: [0, -f.mouth * 0.2, f.mouth * 0.14], scale: [f.mouth * 0.24, f.mouth * 0.16, f.mouth * 0.14]
  });

  const flatMouth = new THREE.Group();
  flatMouth.name = 'flat';
  flatMouth.visible = false;
  mouthGroup.add(flatMouth);
  add(flatMouth, capsuleGeo(f.mouth * 0.08, f.mouth * 0.7, 4, 8), glossyMat(EYE_DARK, 0.4), {
    rot: [0, 0, Math.PI / 2], scale: [1, 1, 0.6]
  });

  const oMouth = new THREE.Group();
  oMouth.name = 'o';
  oMouth.visible = false;
  mouthGroup.add(oMouth);
  add(oMouth, sphereGeo(1, 14, 12), glossyMat(MOUTH_IN, 0.45), {
    scale: [f.mouth * 0.26, f.mouth * 0.32, f.mouth * 0.24]
  });

  /* 고양이 입 — ω */
  const catMouth = new THREE.Group();
  catMouth.name = 'cat';
  catMouth.visible = false;
  mouthGroup.add(catMouth);
  for (const s of [-1, 1]) {
    add(catMouth, torusGeo(f.mouth * 0.26, f.mouth * 0.07, Math.PI, 6, 12), glossyMat(EYE_DARK, 0.4), {
      pos: [s * f.mouth * 0.26, f.mouth * 0.08, 0], rot: [0, 0, Math.PI]
    });
  }

  parts.mouth = { group: mouthGroup, smile, open: openMouth, flat: flatMouth, o: oMouth, cat: catMouth };

  /* ---------- 볼터치 ---------- */
  for (const side of [-1, 1]) {
    const x = side * eyeGap * 1.42;
    const y = eyeY - eyeSize * 1.35;
    const z = Math.sqrt(Math.max(0.01, r * r - x * x - y * y)) * 0.95;
    const b = add(g, sphereGeo(1, 14, 10), blushMat('#F2919B', 0.5), {
      pos: [x, y, z], scale: [eyeSize * 1.25, eyeSize * 0.7, eyeSize * 0.2], cast: false
    });
    parts.blush.push(b);
  }

  parts.group = g;
  return parts;
}

/**
 * 로봇 바이저 — 유리 패널 + 발광 눈/입.
 * 다른 캐릭터의 얼굴 파츠와 같은 인터페이스(eyes/mouth 그룹)를 돌려준다.
 */
export function buildVisorFace(def, head) {
  const r = def.head.r;
  const f = def.face;
  const pal = def.palette;

  const g = new THREE.Group();
  g.name = 'face';
  head.add(g);

  const visorZ = r * 1.0;
  const visor = add(g, sphereGeo(1, 30, 22), glossyMat(pal.nose, 0.16), {
    pos: [0, r * 0.05, r * 0.53],
    scale: [r * 0.80, r * 0.60, r * 0.50]
  });
  visor.name = 'visor';

  // 유리 반사 하이라이트
  add(g, sphereGeo(1, 16, 12), glossyMat('#FFFFFF', 0.05), {
    pos: [-r * 0.22, r * 0.26, visorZ * 0.94],
    scale: [r * 0.22, r * 0.06, r * 0.04], rot: [0, 0, 0.42], cast: false
  });

  const eyeSize = f.eyeSize;
  const eyeY = r * 0.13;
  const eyeGap = f.eyeGap * r * 1.12;
  const parts = { eyes: [], brows: [], mouth: {}, blush: [], openEyes: [], happyEyes: [], closedEyes: [], sleepyLids: [], visor };

  for (const side of [-1, 1]) {
    const x = side * eyeGap;
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(x, eyeY, visorZ * 0.985);
    g.add(eyeGroup);

    const open = new THREE.Group();
    open.visible = true;
    eyeGroup.add(open);
    add(open, sphereGeo(1, 16, 12), glossyMat(pal.inner, 0.15), {
      scale: [eyeSize * 0.62, eyeSize * 0.92, eyeSize * 0.22], cast: false
    });

    const happy = new THREE.Group();
    happy.visible = false;
    eyeGroup.add(happy);
    add(happy, torusGeo(eyeSize * 0.7, eyeSize * 0.17, Math.PI, 6, 14), glossyMat(pal.inner, 0.2), {
      pos: [0, -eyeSize * 0.1, 0], cast: false
    });

    const closed = new THREE.Group();
    closed.visible = false;
    eyeGroup.add(closed);
    add(closed, capsuleGeo(eyeSize * 0.11, eyeSize * 1.3, 4, 8), glossyMat(pal.inner, 0.25), {
      rot: [0, 0, Math.PI / 2], cast: false
    });

    const lid = new THREE.Group();
    lid.visible = false;
    eyeGroup.add(lid);
    add(lid, sphereGeo(1, 14, 10), glossyMat(pal.nose, 0.3), {
      pos: [0, eyeSize * 0.75, eyeSize * 0.1], scale: [eyeSize * 1.1, eyeSize * 0.6, eyeSize * 0.25], cast: false
    });

    parts.eyes.push({ group: eyeGroup, open, happy, closed, lid, side });
    parts.openEyes.push(open);
    parts.happyEyes.push(happy);
    parts.closedEyes.push(closed);
    parts.sleepyLids.push(lid);
  }

  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(0, -eyeSize * 1.9, visorZ * 0.95);
  g.add(mouthGroup);

  const smile = new THREE.Group();
  mouthGroup.add(smile);
  add(smile, torusGeo(eyeSize * 0.78, eyeSize * 0.11, Math.PI, 5, 16), glossyMat(pal.inner, 0.2), {
    pos: [0, eyeSize * 0.16, 0], rot: [0, 0, Math.PI], cast: false
  });

  const openMouth = new THREE.Group();
  openMouth.visible = false;
  mouthGroup.add(openMouth);
  add(openMouth, sphereGeo(1, 14, 10), glossyMat(pal.inner, 0.25), {
    scale: [eyeSize * 0.34, eyeSize * 0.4, eyeSize * 0.2], cast: false
  });

  const flatMouth = new THREE.Group();
  flatMouth.visible = false;
  mouthGroup.add(flatMouth);
  add(flatMouth, capsuleGeo(eyeSize * 0.07, eyeSize * 0.5, 4, 8), glossyMat(pal.inner, 0.25), {
    rot: [0, 0, Math.PI / 2], cast: false
  });

  const oMouth = new THREE.Group();
  oMouth.visible = false;
  mouthGroup.add(oMouth);
  add(oMouth, torusGeo(eyeSize * 0.2, eyeSize * 0.07, Math.PI * 2, 5, 14), glossyMat(pal.inner, 0.25), { cast: false });

  parts.mouth = { group: mouthGroup, smile, open: openMouth, flat: flatMouth, o: oMouth, cat: openMouth };

  return parts;
}
