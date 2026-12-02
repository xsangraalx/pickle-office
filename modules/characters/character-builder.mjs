/**
 * Pickle AI Village — 캐릭터 조립기
 * VILLAGE-CHARACTER-DESIGN | v1.0.0
 *
 * 종(species) + 의상(outfit) + 표정(expression) + 소품(prop) 을 하나의 리그로 조립한다.
 * 화면은 이 함수가 돌려주는 API 만 쓰면 되고, 내부 구조는 바뀌어도 된다.
 */

import * as THREE from 'three';
import { buildSpecies } from './species.mjs';
import { buildOutfit, buildProp } from './character-wardrobe.mjs';
import { makeContactShadow } from './character-kit.mjs';

/* ---------- 표정 ---------- */
const EXPR = {
  default: { eyes: 'open', mouth: 'smile', brow: 0, browY: 0, blush: 0.45, eyeScale: 1 },
  happy: { eyes: 'happy', mouth: 'open', brow: -0.16, browY: -0.004, blush: 0.85, eyeScale: 1 },
  focus: { eyes: 'open', mouth: 'flat', brow: 0.34, browY: 0.004, blush: 0.35, eyeScale: 0.84 },
  sleepy: { eyes: 'lid', mouth: 'o', brow: -0.1, browY: 0.002, blush: 0.5, eyeScale: 1 },
  greet: { eyes: 'open', mouth: 'cat', brow: -0.22, browY: -0.005, blush: 0.7, eyeScale: 1.04 }
};

export function applyExpression(face, name) {
  const e = EXPR[name] ?? EXPR.default;
  for (const eye of face.eyes) {
    eye.open.visible = e.eyes === 'open';
    eye.happy.visible = e.eyes === 'happy';
    eye.closed.visible = e.eyes === 'closed';
    eye.lid.visible = e.eyes === 'lid';
    if (e.eyes === 'open') eye.open.scale.set(e.eyeScale, e.eyeScale, 1);
  }
  const m = face.mouth;
  m.smile.visible = e.mouth === 'smile';
  m.open.visible = e.mouth === 'open';
  m.flat.visible = e.mouth === 'flat';
  m.o.visible = e.mouth === 'o';
  m.cat.visible = e.mouth === 'cat';
  for (const b of face.brows) {
    b.rotation.z = (b.userData.baseZ ?? 0) + (b.position.x < 0 ? -e.brow : e.brow);
    b.position.y += e.browY;
  }
  for (const bl of face.blush) bl.material.opacity = e.blush;
  return e;
}

/**
 * @param {object} def character-defs 의 한 항목
 * @param {object} opt { outfit, expression, prop }
 */
export function createCharacter(def, opt = {}) {
  const rig = buildSpecies(def);

  const root = new THREE.Group();
  root.name = def.id;
  root.add(rig.root);
  root.scale.setScalar(def.scale ?? 1);

  // 접지 그림자 — 그림자 맵 없이도 발밑에 무게를 준다
  const shadow = makeContactShadow(rig.dims.chestR * 1.25);
  rig.root.add(shadow);

  // 소품 앵커 — 배 앞쪽
  // 소품은 오른손에 쥔다 — 팔을 움직이면 소품도 같이 따라온다
  const handAnchor = rig.armR?.userData?.hand;
  const propAnchor = new THREE.Group();
  propAnchor.position.set(0.005, -0.005, 0.035);
  (handAnchor ?? rig.bodyPivot).add(propAnchor);

  let currentOutfit = null;
  let currentProp = null;
  let currentExpression = opt.expression ?? 'default';

  const api = {
    def,
    root,
    rig,
    propAnchor,
    shadow,
    species: def.species,
    totalHeight: rig.totalHeight * (def.scale ?? 1),

    get outfit() { return currentOutfit?.outfit?.id ?? null; },
    get propName() { return currentProp?.name ?? null; },
    get expression() { return currentExpression; },

    setOutfit(id) {
      if (currentOutfit) {
        currentOutfit.group.removeFromParent();
        currentOutfit.headGear?.removeFromParent();
      }
      currentOutfit = buildOutfit(rig, def, id);
      currentOutfit.outfit.id = id;
      return currentOutfit;
    },

    setExpression(name) {
      currentExpression = name;
      applyExpression(rig.face, name);
      return EXPR[name] ?? EXPR.default;
    },

    setProp(name) {
      if (currentProp) {
        currentProp.removeFromParent();
        currentProp = null;
      }
      if (!name) return null;
      const g = buildProp(name, def);
      g.scale.setScalar(0.62);            // V2.2 손 크기에 맞춰 소품을 줄인다
      g.name = name;
      propAnchor.add(g);
      currentProp = g;
      return g;
    },

    dispose() {
      root.removeFromParent();
    }
  };

  api.setOutfit(opt.outfit ?? 'office');
  api.setExpression(opt.expression ?? 'default');
  if (opt.prop) api.setProp(opt.prop);

  return api;
}
