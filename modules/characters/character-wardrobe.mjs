/**
 * Pickle AI Village — 의상 4종 · 머리장식 · 직무 소품
 * VILLAGE-CHARACTER-DESIGN | v1.0.0
 *
 * 의상은 6종 캐릭터가 같은 리그(dims)를 공유하므로 한 벌의 패턴으로 만들고,
 * 색/스타일/머리장식만 캐릭터별로 바꾼다. 갈아입기는 그룹 교체만 한다(재생성 비용 작음).
 */

import * as THREE from 'three';
import {
  add, sphereGeo, capsuleGeo, cylinderGeo, coneGeo, torusGeo, boxGeo,
  clothMat, furMat, metalMat, glowMat, glossyMat, shade
} from './character-kit.mjs';
import { v2KnitMat, v2RibMat } from './character-materials.mjs';

/* 몸통 반지름 근사 — 의상 셸·무늬 배치용 */
function radiusAt(dims, y) {
  const pts = [
    [dims.torsoBottom, dims.waistR * 0.92],
    [dims.torsoBottom + (dims.torsoTop - dims.torsoBottom) * 0.35, dims.chestR],
    [dims.torsoBottom + (dims.torsoTop - dims.torsoBottom) * 0.72, dims.chestR * 0.94],
    [dims.torsoTop, dims.chestR * 0.62]
  ];
  if (y <= pts[0][0]) return pts[0][1];
  if (y >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  for (let i = 0; i < pts.length - 1; i += 1) {
    const [y0, r0] = pts[i];
    const [y1, r1] = pts[i + 1];
    if (y >= y0 && y <= y1) return r0 + (r1 - r0) * ((y - y0) / (y1 - y0));
  }
  return dims.chestR;
}

function shellGeometry(dims, yBot, yTop, pad = 0.018, flare = 1.02) {
  const pts = [];
  const steps = 6;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const y = yBot + (yTop - yBot) * t;
    const r = radiusAt(dims, Math.min(yTop, Math.max(yBot, y))) * flare + pad;
    pts.push([Math.max(0.02, r), y]);
  }
  pts.unshift([0.001, yBot]);
  pts.push([0.001, yTop]);
  return new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 30);
}

/* ============================================================
   DESIGN V2 — 니트 스웨터 (기본 의상 1종, 색·무늬만 교체)
   ============================================================ */
function knitShellGeo(dims, yBot, yTop, pad = 0.020) {
  const steps = 20;
  const pts = [];
  const at = (y) => (dims.bodyRadius ? dims.bodyRadius(y) : radiusAt(dims, y));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const y = yBot + (yTop - yBot) * t;
    // 밑단·어깨는 살짝 조이고 가슴은 넉넉하게(몸통 곡선을 그대로 따른다)
    const ease = pad * (0.55 + 0.45 * Math.min(1, Math.abs(t - 0.5) * 3.2 + 0.35));
    pts.push([Math.max(0.02, at(y) + ease), y]);
  }
  return new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 44);
}

export function buildKnitOutfit(rig, def, outfitId) {
  const out = def.outfits[outfitId] ?? def.outfits.office;
  const knit = out.knit ?? def.outfits.office.knit;
  const dims = rig.dims;

  const g = new THREE.Group();
  g.name = `outfit-${outfitId}`;
  rig.torso.add(g);

  const shellMat = v2KnitMat(knit);
  shellMat.side = THREE.DoubleSide;          // 목·밑단 안쪽이 비쳐 보이지 않게
  const ribMat = v2RibMat(out.rib ?? knit.pattern);

  const yBot = dims.torsoBottom - 0.008;
  const yTop = (dims.neckY ?? dims.torsoTop) - 0.012;
  const at = (y) => (dims.bodyRadius ? dims.bodyRadius(y) : radiusAt(dims, y));
  // 몸통 둘레/높이 비율 — 니트 무늬가 원통에서 찌그러지지 않게 텍스처에 전달
  const circ = 2 * Math.PI * at(yBot + (yTop - yBot) * 0.55);
  const spec = { ...knit, aspect: circ / Math.max(0.05, yTop - yBot) };
  const knitMat = v2KnitMat(spec);
  knitMat.side = THREE.DoubleSide;

  const shell = new THREE.Mesh(knitShellGeo(dims, yBot, yTop, knit.pad ?? 0.020), knitMat);
  shell.castShadow = true;
  shell.receiveShadow = false;
  g.add(shell);

  /* 고무단 — 밑단 · 목 */
  const hemY = yBot + 0.004;
  const hemR = Math.max(0.05, at(yBot + 0.040) + 0.016);
  add(g, torusGeo(hemR, 0.023, Math.PI * 2, 10, 44), ribMat, {
    pos: [0, hemY, 0], rot: [Math.PI / 2, 0, 0]
  });
  add(g, torusGeo(Math.max(0.055, at(yTop) + 0.012), 0.032, Math.PI * 2, 10, 40), ribMat, {
    pos: [0, yTop + 0.004, 0], rot: [Math.PI / 2, 0, 0]
  });

  /* 소매 — 니트 조끼라 소매는 없다. 어깨에 고무단을 둘러 암홀을 마감한다. */
  for (const arm of [rig.armL, rig.armR]) {
    if (!arm) continue;
    const holder = arm.userData?.inner ?? arm;
    add(holder, torusGeo(0.056, 0.017, Math.PI * 2, 10, 26), ribMat, {
      pos: [0, -0.020, 0], rot: [Math.PI / 2, 0, 0]
    });
  }

  return { group: g, headGear: null, outfit: out };
}

/* ============================================================
   의상 (V1 4종 — 그대로 보존)
   ============================================================ */
export function buildOutfit(rig, def, outfitId) {
  // DESIGN V2 — 니트 한 벌로 간다(기본 업무복 집중). V1 코드는 buildOutfitV1 에 보존.
  if (def.design === 'v2') return buildKnitOutfit(rig, def, outfitId);
  return buildOutfitV1(rig, def, outfitId);
}

export function buildOutfitV1(rig, def, outfitId) {
  const out = def.outfits[outfitId] ?? def.outfits.office;
  const dims = rig.dims;
  const g = new THREE.Group();
  g.name = `outfit-${outfitId}`;
  rig.torso.add(g);

  const main = clothMat(out.color);
  const trim = clothMat(out.trim);
  const yBot = dims.torsoBottom + (out.style === 'coat' ? -0.10 : -0.01);
  const yTop = dims.torsoTop - 0.02;
  const style = out.style;

  if (style === 'coat') {
    g.add(new THREE.Mesh(shellGeometry(dims, Math.max(0.06, yBot), yTop, 0.016, 1.02), main));
    // 코트 깃
    for (const s of [-1, 1]) {
      add(g, boxGeo(0.075, 0.11, 0.03), trim, { pos: [s * 0.075, yTop - 0.03, radiusAt(dims, yTop) * 0.98], rot: [0.2, 0, s * 0.35] });
    }
    // 벨트
    const beltY = dims.torsoBottom + (dims.torsoTop - dims.torsoBottom) * 0.38;
    add(g, torusGeo(radiusAt(dims, beltY) + 0.03, 0.022, Math.PI * 2, 8, 30), trim, { pos: [0, beltY, 0], rot: [Math.PI / 2, 0, 0] });
    add(g, boxGeo(0.07, 0.05, 0.03), metalMat('#D8B45A', 0.35), { pos: [0, beltY, radiusAt(dims, beltY) + 0.03] });
    // 단추
    for (let i = 0; i < 3; i += 1) {
      add(g, sphereGeo(0.016, 10, 8), metalMat('#D8B45A', 0.3), { pos: [0.06, yTop - 0.12 - i * 0.10, radiusAt(dims, yTop - 0.12 - i * 0.10) * 1.0] });
    }
  } else if (style === 'hoodie') {
    g.add(new THREE.Mesh(shellGeometry(dims, yBot, yTop, 0.018, 1.02), main));
    // 후드 — 목 뒤 반원
    add(g, sphereGeo(1, 24, 18), main, {
      pos: [0, yTop + 0.03, -0.07], scale: [dims.chestR * 1.02, 0.115, dims.chestR * 0.78]
    });
    // 앞 주머니
    add(g, boxGeo(dims.chestR * 0.95, 0.10, 0.05), shade(out.color, 0.94), {
      pos: [0, dims.torsoBottom + 0.16, radiusAt(dims, dims.torsoBottom + 0.16) + 0.005], rot: [0.12, 0, 0]
    });
    // 끈
    for (const s of [-1, 1]) {
      add(g, capsuleGeo(0.008, 0.09, 3, 6), trim, { pos: [s * 0.055, yTop - 0.03, radiusAt(dims, yTop) * 0.95] });
    }
  } else if (style === 'pajama') {
    g.add(new THREE.Mesh(shellGeometry(dims, yBot, yTop, 0.02, 1.03), main));
    // 잠옷 깃
    for (const s of [-1, 1]) {
      add(g, boxGeo(0.055, 0.13, 0.022), trim, { pos: [s * 0.055, yTop - 0.06, radiusAt(dims, yTop - 0.06)], rot: [0.15, 0, s * 0.16] });
    }
    // 별 무늬
    const starMat = glowMat(out.trim, 0.25);
    for (let i = 0; i < 9; i += 1) {
      const y = yBot + 0.10 + Math.random() * (yTop - yBot - 0.18);
      const a = Math.random() * Math.PI * 2;
      const r = radiusAt(dims, y) + 0.03;
      add(g, sphereGeo(0.014, 8, 6), starMat, { pos: [Math.sin(a) * r, y, Math.cos(a) * r], cast: false });
    }
    // 소매·발 커프스
    add(g, torusGeo(radiusAt(dims, yBot + 0.02) + 0.03, 0.016, Math.PI * 2, 6, 26), trim, { pos: [0, yBot + 0.02, 0], rot: [Math.PI / 2, 0, 0] });
  } else if (style === 'vest') {
    g.add(new THREE.Mesh(shellGeometry(dims, dims.torsoBottom + 0.03, yTop - 0.01, 0.018, 1.01), main));
    // 셔츠 깃
    add(g, torusGeo(dims.chestR * 0.55, 0.022, Math.PI * 2, 8, 26), clothMat('#FCF8F1'), { pos: [0, yTop + 0.005, 0.01], rot: [Math.PI / 2, 0, 0] });
    for (const s of [-1, 1]) {
      add(g, boxGeo(0.06, 0.07, 0.02), clothMat('#FCF8F1'), { pos: [s * 0.045, yTop - 0.02, radiusAt(dims, yTop - 0.02)], rot: [0.2, 0, s * 0.5] });
    }
    for (let i = 0; i < 2; i += 1) {
      const y = yTop - 0.13 - i * 0.085;
      add(g, sphereGeo(0.013, 10, 8), metalMat('#E9D9A6', 0.3), { pos: [0.01, y, radiusAt(dims, y) + 0.022] });
    }
  } else if (style === 'overalls') {
    // 셔츠 위에 멜빵
    g.add(new THREE.Mesh(shellGeometry(dims, yBot, yTop - 0.02, 0.016, 1.01), clothMat(out.trim)));
    add(g, boxGeo(dims.chestR * 1.25, (dims.torsoTop - dims.torsoBottom) * 0.5, 0.05), main, {
      pos: [0, dims.torsoBottom + (dims.torsoTop - dims.torsoBottom) * 0.36, radiusAt(dims, dims.torsoBottom + 0.2) - 0.01]
    });
    for (const s of [-1, 1]) {
      add(g, boxGeo(0.05, 0.30, 0.035), main, { pos: [s * 0.10, dims.torsoTop - 0.16, radiusAt(dims, dims.torsoTop - 0.16) - 0.005], rot: [0.16, 0, 0] });
      add(g, sphereGeo(0.016, 10, 8), metalMat('#E9D9A6', 0.3), { pos: [s * 0.10, dims.torsoTop - 0.30, radiusAt(dims, dims.torsoTop - 0.30) + 0.02] });
    }
  } else if (style === 'jacket') {
    g.add(new THREE.Mesh(shellGeometry(dims, yBot, yTop, 0.018, 1.02), main));
    // 안쪽 셔츠 V
    // 라펠 — 얇게
    for (const s of [-1, 1]) {
      add(g, boxGeo(0.045, 0.17, 0.024), trim, { pos: [s * 0.07, yTop - 0.10, radiusAt(dims, yTop - 0.10) + 0.014], rot: [0.1, 0, s * 0.2] });
    }
    // 칼라
    add(g, boxGeo(0.10, 0.035, 0.02), clothMat('#FCF8F1'), { pos: [0, yTop - 0.015, radiusAt(dims, yTop) + 0.02] });
  } else { // blazer
    g.add(new THREE.Mesh(shellGeometry(dims, yBot, yTop, 0.018, 1.02), main));
    // 깃 — 목선을 따라 얇게
    add(g, torusGeo(dims.chestR * 0.42, 0.02, Math.PI * 1.1, 8, 24), clothMat('#FCF8F1'), {
      pos: [0, yTop + 0.005, 0.012], rot: [Math.PI / 2, 0, Math.PI * 0.95]
    });
    // 넥타이 — 좁은 strip
    add(g, boxGeo(0.032, 0.11, 0.018), clothMat(out.trim), {
      pos: [0, yTop - 0.10, radiusAt(dims, yTop - 0.10) + 0.026], rot: [0.08, 0, 0]
    });
    add(g, boxGeo(0.042, 0.026, 0.022), clothMat(out.trim), { pos: [0, yTop - 0.038, radiusAt(dims, yTop - 0.038) + 0.028] });
    for (let i = 0; i < 2; i += 1) {
      const y = dims.torsoBottom + 0.30 - i * 0.10;
      add(g, sphereGeo(0.016, 10, 8), metalMat(out.trim, 0.3), { pos: [0.055, y, radiusAt(dims, y) + 0.036] });
    }
  }

  // 소매 — 팔 pivot 에 붙여 팔과 함께 움직인다
  const sleeveMat = clothMat(out.color);
  const cuffMat = clothMat(out.trim);
  const armLen = def.species === 'robot' ? 0.18 : def.arms.len * 0.92;
  for (const [arm, s] of [[rig.armL, -1], [rig.armR, 1]]) {
    if (!arm) continue;
    const len = def.species === 'robot' ? 0.10 : Math.max(0.11, def.arms.len * 0.7);
    add(arm, sphereGeo(def.arms.r * 1.08, 18, 14), sleeveMat, { pos: [0, -len * 0.1, 0], scale: [1, 1.05, 1] });
    add(arm, cylinderGeo(def.arms.r * 1.32, def.arms.r * 1.44, len, 18), sleeveMat, { pos: [0, -len * 0.46, 0] });
    add(arm, sphereGeo(def.arms.r * 1.32, 16, 12), sleeveMat, { pos: [0, -len * 0.92, 0], scale: [1, 0.7, 1] });
    if (style === 'coat' || style === 'blazer' || style === 'jacket' || style === 'vest') {
      add(arm, torusGeo(def.arms.r * 1.36, 0.011, Math.PI * 2, 6, 18), cuffMat, { pos: [0, -len * 0.98, 0], rot: [Math.PI / 2, 0, 0] });
    }
  }
  void armLen;

  // 머리장식
  const headGear = out.head ? buildHeadGear(out.head, rig, def) : null;
  if (headGear) rig.head.add(headGear);

  return { group: g, headGear, outfit: out };
}

/* ============================================================
   머리장식
   ============================================================ */
export function buildHeadGear(kind, rig, def) {
  const r = def.head.r;
  const g = new THREE.Group();
  g.name = `head-${kind}`;
  const pal = def.palette;
  const accent = def.outfits[Object.keys(def.outfits).find((k) => def.outfits[k].head === kind)]?.color ?? pal.accent;

  if (kind === 'beanie') {
    add(g, sphereGeo(1, 24, 18), clothMat(accent), { pos: [0, r * 0.72, -0.01], scale: [r * 0.92, r * 0.62, r * 0.9] });
    add(g, torusGeo(r * 0.86, 0.035, Math.PI * 2, 8, 28), clothMat(shade(accent, 0.9)), { pos: [0, r * 0.62, -0.01], rot: [Math.PI / 2, 0, 0] });
    add(g, sphereGeo(0.05, 14, 12), clothMat('#FCF8F1'), { pos: [0, r * 1.28, -0.01], cast: false });
  } else if (kind === 'nightcap') {
    add(g, coneGeo(r * 0.7, r * 1.05, 18), clothMat(accent), { pos: [0.02, r * 1.05, -0.02], rot: [0, 0, -0.22] });
    add(g, sphereGeo(0.055, 14, 12), clothMat('#FCF8F1'), { pos: [-0.14, r * 1.42, -0.02], cast: false });
    add(g, torusGeo(r * 0.68, 0.03, Math.PI * 2, 8, 24), clothMat(shade(accent, 0.88)), { pos: [0.01, r * 0.60, -0.02], rot: [Math.PI / 2, 0, 0] });
  } else if (kind === 'earmuffs') {
    add(g, torusGeo(r * 0.98, 0.026, Math.PI, 8, 26), clothMat(accent), { pos: [0, 0.02, -0.02], rot: [0, 0, 0] });
    for (const s of [-1, 1]) {
      add(g, sphereGeo(1, 18, 14), clothMat(accent), { pos: [s * r * 0.94, 0.02, 0], scale: [0.075, 0.10, 0.10] });
      add(g, sphereGeo(1, 14, 10), furMat('#FCF8F1'), { pos: [s * r * 0.94, 0.02, 0.02], scale: [0.05, 0.07, 0.065], cast: false });
    }
  } else if (kind === 'ribbon') {
    for (const s of [-1, 1]) {
      add(g, sphereGeo(1, 16, 12), clothMat(accent), { pos: [r * 0.42 + s * 0.055, r * 0.66, 0.02], scale: [0.06, 0.045, 0.03], rot: [0, 0, s * 0.5] });
    }
    add(g, sphereGeo(0.028, 12, 10), clothMat(shade(accent, 0.9)), { pos: [r * 0.42, r * 0.66, 0.03], cast: false });
  } else if (kind === 'cap') {
    add(g, sphereGeo(1, 24, 16), clothMat(accent), { pos: [0, r * 0.66, -0.02], scale: [r * 0.88, r * 0.5, r * 0.86] });
    add(g, boxGeo(r * 1.0, 0.03, r * 0.55), clothMat(shade(accent, 0.92)), { pos: [0, r * 0.52, r * 0.72], rot: [0.08, 0, 0] });
  } else if (kind === 'glasses') {
    for (const s of [-1, 1]) {
      add(g, torusGeo(def.face.eyeSize * 1.22, 0.0085, Math.PI * 2, 8, 24), metalMat('#8A6A3E', 0.4), {
        pos: [s * def.face.eyeGap * r, def.face.eyeY * r, Math.sqrt(Math.max(0.01, r * r - (def.face.eyeGap * r) ** 2)) * 0.99]
      });
    }
    add(g, boxGeo(def.face.eyeGap * r * 0.72, 0.009, 0.009), metalMat('#8A6A3E', 0.4), {
      pos: [0, def.face.eyeY * r, Math.sqrt(Math.max(0.01, r * r - (def.face.eyeY * r) ** 2)) * 0.99]
    });
  } else if (kind === 'headphones') {
    add(g, torusGeo(r * 0.95, 0.022, Math.PI, 8, 26), clothMat(accent), { pos: [0, 0.02, -0.01] });
    for (const s of [-1, 1]) {
      add(g, cylinderGeo(0.055, 0.055, 0.05, 16), clothMat(shade(accent, 0.85)), { pos: [s * r * 0.95, 0.0, 0], rot: [0, 0, Math.PI / 2] });
    }
  } else if (kind === 'sleepmask') {
    add(g, boxGeo(r * 1.25, 0.12, 0.10), clothMat('#8FA8D8'), { pos: [0, def.face.eyeY * r + 0.01, r * 0.80], rot: [0.08, 0, 0] });
    add(g, torusGeo(r * 0.98, 0.018, Math.PI * 2, 6, 24), clothMat('#8FA8D8'), { pos: [0, 0.03, -0.02], rot: [0, 0, 0] });
  }

  return g;
}

/* ============================================================
   직무 소품 — 손 앞에 들거나 책상에 놓이는 소품
   ============================================================ */
export const PROP_NAMES = {
  stamp: '결재 도장',
  briefcase: '서류 가방',
  clipboard: '클립보드',
  tablet: '태블릿',
  cup: '커피 컵',
  camera: '카메라',
  phone: '스마트폰',
  book: '노트',
  acorn: '도토리',
  chart: '차트',
  magnifier: '돋보기'
};

export function buildProp(name, def) {
  const g = new THREE.Group();
  g.name = `prop-${name}`;
  const accent = def.color;
  const wood = metalMat('#8A5A3B', 0.6);
  const paper = clothMat('#FCF8F1');

  switch (name) {
    case 'stamp':
      add(g, cylinderGeo(0.035, 0.045, 0.035, 18), wood, { pos: [0, 0, 0] });
      add(g, cylinderGeo(0.012, 0.012, 0.09, 12), wood, { pos: [0, 0.06, 0] });
      add(g, sphereGeo(0.028, 14, 12), clothMat(accent), { pos: [0, 0.115, 0], scale: [1, 0.8, 1] });
      break;
    case 'briefcase':
      add(g, boxGeo(0.20, 0.15, 0.07), metalMat('#7B5636', 0.55), {});
      add(g, boxGeo(0.21, 0.04, 0.075), metalMat('#7B5636', 0.45), { pos: [0, 0.05, 0] });
      add(g, torusGeo(0.042, 0.008, Math.PI, 5, 14), metalMat('#D8B45A', 0.3), { pos: [0, 0.09, 0] });
      break;
    case 'clipboard':
      add(g, boxGeo(0.17, 0.22, 0.016), paper, { rot: [-0.35, 0, 0] });
      add(g, boxGeo(0.10, 0.02, 0.03), metalMat('#B9C4D2', 0.3), { pos: [0, 0.10, 0.02], rot: [-0.35, 0, 0] });
      for (let i = 0; i < 3; i += 1) {
        add(g, boxGeo(0.10, 0.008, 0.004), clothMat('#C9CFD8'), { pos: [0, 0.05 - i * 0.035, 0.012], rot: [-0.35, 0, 0] });
      }
      break;
    case 'tablet':
      add(g, boxGeo(0.19, 0.14, 0.012), metalMat('#39424F', 0.35), { rot: [-0.45, 0, 0] });
      add(g, boxGeo(0.165, 0.115, 0.004), glowMat('#7FD3FF', 0.9), { pos: [0, 0, 0.008], rot: [-0.45, 0, 0], cast: false });
      break;
    case 'cup':
      add(g, cylinderGeo(0.042, 0.034, 0.10, 18), clothMat('#FCF8F1'), {});
      add(g, cylinderGeo(0.044, 0.044, 0.014, 18), clothMat(shade(accent, 0.9)), { pos: [0, 0.05, 0] });
      add(g, torusGeo(0.028, 0.009, Math.PI * 1.2, 5, 12), clothMat('#FCF8F1'), { pos: [0.045, 0, 0], rot: [0, Math.PI / 2, 0.4] });
      break;
    case 'camera':
      add(g, boxGeo(0.14, 0.10, 0.055), metalMat('#4B5563', 0.5), {});
      add(g, cylinderGeo(0.038, 0.042, 0.05, 18), metalMat('#2C3542', 0.35), { pos: [0, 0, 0.05], rot: [Math.PI / 2, 0, 0] });
      add(g, cylinderGeo(0.026, 0.026, 0.012, 16), glowMat('#8FD6FF', 0.5), { pos: [0, 0, 0.075], rot: [Math.PI / 2, 0, 0], cast: false });
      add(g, sphereGeo(0.012, 10, 8), clothMat(accent), { pos: [0.055, 0.045, 0] });
      break;
    case 'phone':
      add(g, boxGeo(0.075, 0.14, 0.012), metalMat('#39424F', 0.3), { rot: [-0.35, 0, 0] });
      add(g, boxGeo(0.065, 0.125, 0.004), glowMat('#BFE6FF', 0.8), { pos: [0, 0, 0.008], rot: [-0.35, 0, 0], cast: false });
      break;
    case 'book':
      add(g, boxGeo(0.16, 0.20, 0.03), clothMat(accent), { rot: [-0.5, 0, 0] });
      add(g, boxGeo(0.15, 0.19, 0.01), paper, { pos: [0, 0, 0.018], rot: [-0.5, 0, 0], cast: false });
      add(g, boxGeo(0.02, 0.20, 0.032), clothMat(shade(accent, 0.85)), { pos: [-0.07, 0, 0], rot: [-0.5, 0, 0] });
      break;
    case 'acorn':
      add(g, sphereGeo(0.05, 16, 14), wood, { scale: [1, 1.15, 1] });
      add(g, sphereGeo(0.052, 16, 12), clothMat('#8A5A3B'), { pos: [0, 0.035, 0], scale: [1, 0.6, 1] });
      add(g, cylinderGeo(0.008, 0.008, 0.04, 8), wood, { pos: [0, 0.07, 0] });
      break;
    case 'chart':
      add(g, cylinderGeo(0.045, 0.045, 0.18, 16), paper, { rot: [0, 0, Math.PI / 2] });
      add(g, cylinderGeo(0.048, 0.048, 0.012, 16), clothMat(accent), { pos: [-0.09, 0, 0], rot: [0, 0, Math.PI / 2] });
      add(g, boxGeo(0.012, 0.06, 0.012), glowMat('#7FD3FF', 0.6), { pos: [0.09, 0, 0] });
      break;
    case 'magnifier':
      add(g, torusGeo(0.045, 0.01, Math.PI * 2, 8, 20), metalMat('#D8B45A', 0.3), { rot: [0, Math.PI / 2, 0] });
      add(g, cylinderGeo(0.008, 0.008, 0.09, 8), metalMat('#8A5A3B', 0.5), { pos: [0, -0.07, 0] });
      add(g, cylinderGeo(0.04, 0.04, 0.004, 16), glossyMat('#BFE6FF', 0.1), { rot: [0, 0, Math.PI / 2], cast: false });
      break;
    default:
      add(g, boxGeo(0.1, 0.1, 0.1), clothMat(accent), {});
  }
  return g;
}
