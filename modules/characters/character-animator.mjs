/**
 * Pickle AI Village — 캐릭터 애니메이터
 * VILLAGE-CHARACTER-DESIGN | v1.0.0
 *
 * 마을의 11개 상태(대기·걷기·앉기·타이핑·독서·커피·회의·인사·휴식·수면·성취)를
 * 같은 리그의 관절 회전만으로 만든다. 모델을 다시 만들지 않으므로 전환이 즉각적이다.
 */

import * as THREE from 'three';
import { boxGeo, sphereGeo, glowMat, add } from './character-kit.mjs';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (cur, target, k, dt) => cur + (target - cur) * (1 - Math.exp(-k * dt));

function makeZzz(parent) {
  const g = new THREE.Group();
  g.visible = false;
  g.position.set(0.16, 0.10, 0.24);
  const mat = glowMat('#BFD4FF', 0.75);
  const letters = [];
  for (let i = 0; i < 3; i += 1) {
    const z = new THREE.Group();
    add(z, boxGeo(0.03, 0.006, 0.002), mat, { pos: [0, 0.028, 0], rot: [0, 0, 0.6], cast: false });
    add(z, boxGeo(0.006, 0.056, 0.002), mat, { pos: [-0.014, 0, 0], rot: [0, 0, 0.6], cast: false });
    add(z, boxGeo(0.03, 0.006, 0.002), mat, { pos: [0, -0.028, 0], rot: [0, 0, 0.6], cast: false });
    z.scale.setScalar(0.8 + i * 0.15);
    g.add(z);
    letters.push(z);
  }
  parent.add(g);
  return { group: g, letters, mat };
}

function makeSparkles(parent) {
  const g = new THREE.Group();
  g.visible = false;
  const mat = glowMat('#FFE28A', 1.1);
  const items = [];
  for (let i = 0; i < 4; i += 1) {
    const s = new THREE.Group();
    const geo = boxGeo(0.012, 0.055, 0.004);
    add(s, geo, mat, { cast: false });
    add(s, geo, mat, { rot: [0, 0, Math.PI / 2], cast: false });
    g.add(s);
    items.push(s);
  }
  parent.add(g);
  return { group: g, items, mat };
}

export class CharacterAnimator {
  constructor(char) {
    this.char = char;
    this.rig = char.rig;
    this.state = 'idle';
    this.t = 0;
    this.speed = 1;
    this.blinkTimer = 1.5 + Math.random() * 2;
    this.blinking = 0;
    this.expressionEyes = 1;

    this.pose = {
      y: 0, bodyX: 0, bodyY: 0, bodySY: 1, bodySX: 1,
      headX: 0, headY: 0, headZ: 0,
      armLX: 0, armLZ: 0, armRX: 0, armRZ: 0,
      legLX: 0, legRX: 0,
      tailZ: 0, tailX: 0, earZ: 0
    };
    this.target = { ...this.pose };

    const { armL, armR } = this.rig;
    this.baseLZ = armL ? armL.rotation.z : 0;
    this.baseRZ = armR ? armR.rotation.z : 0;

    this.zzz = makeZzz(this.rig.head);
    this.sparkles = makeSparkles(this.rig.head);
  }

  setState(name, instant = false) {
    if (!STATES[name]) return;
    this.state = name;
    if (instant) this.t = 0;
  }

  setSpeed(v) {
    this.speed = clamp(v, 0.2, 2.5);
  }

  /** 표정이 강제하는 눈 상태(감김)와 무관하게, 깜빡임을 위해 눈 스케일만 다룬다 */
  _blink(dt, pose) {
    this.blinkTimer -= dt;
    if (this.blinking > 0) {
      this.blinking -= dt;
    } else if (this.blinkTimer <= 0) {
      this.blinking = 0.09;
      this.blinkTimer = 2.2 + Math.random() * 3.4;
    }
    const closed = this.blinking > 0;
    const forced = ['sleep', 'rest'].includes(this.state);
    const openEyes = this.rig.face.openEyes;
    for (const e of openEyes) {
      const sy = closed || forced ? 0.12 : 1;
      e.scale.y = damp(e.scale.y, sy, 26, dt);
    }
  }

  update(dt, wallTime) {
    const sdt = dt * this.speed;
    this.t += sdt;
    const t = this.t;
    const fn = STATES[this.state] ?? STATES.idle;
    const p = this.target;
    fn(t, p, this);

    const k = 9;
    const cur = this.pose;
    for (const key of Object.keys(cur)) {
      cur[key] = damp(cur[key], p[key] ?? cur[key], k, dt);
    }

    const rig = this.rig;
    rig.bodyPivot.position.y = cur.bodyY;
    rig.bodyPivot.rotation.x = cur.bodyX;
    rig.bodyPivot.scale.set(cur.bodySX, cur.bodySY, cur.bodySX);

    rig.headPivot.rotation.set(cur.headX, cur.headY, cur.headZ);

    if (rig.armL) {
      rig.armL.rotation.x = cur.armLX;
      rig.armL.rotation.z = this.baseLZ + cur.armLZ;
    }
    if (rig.armR) {
      rig.armR.rotation.x = cur.armRX;
      rig.armR.rotation.z = this.baseRZ + cur.armRZ;
    }
    if (rig.legL) rig.legL.rotation.x = cur.legLX;
    if (rig.legR) rig.legR.rotation.x = cur.legRX;
    if (rig.tail) {
      rig.tail.rotation.z = cur.tailZ;
      rig.tail.rotation.x = cur.tailX;
    }
    if (rig.ears) {
      for (const [i, ear] of rig.ears.entries()) {
        ear.rotation.x = cur.earZ * (i === 0 ? 1 : -1) * 0.5 + (ear.userData.baseX ?? 0);
      }
    }

    // 접지 그림자는 앉으면 조금 작아진다
    if (this.char.shadow) {
      const sc = 1 + cur.bodyY * 1.4;
      this.char.shadow.scale.setScalar(clamp(sc, 0.8, 1.15));
    }

    this._blink(dt, cur);

    // Zzz
    const zzzOn = this.state === 'sleep' || this.state === 'rest';
    this.zzz.group.visible = zzzOn;
    if (zzzOn) {
      this.zzz.letters.forEach((z, i) => {
        const ph = (t * 0.5 + i * 0.45) % 1.6;
        z.position.set(0.03 * i + 0.12 * ph, 0.16 * ph, 0);
        z.rotation.z = -0.15 * ph;
        const s = 0.6 + i * 0.22 + ph * 0.3;
        z.scale.setScalar(s);
        z.children.forEach((c) => { c.material.opacity = clamp(1 - ph / 1.3, 0, 1); });
      });
    }

    // 성취 스파클
    const sparkOn = this.state === 'happy';
    this.sparkles.group.visible = sparkOn;
    if (sparkOn) {
      this.sparkles.items.forEach((s, i) => {
        const a = t * 1.6 + i * Math.PI * 0.5;
        const rad = 0.34 + 0.03 * Math.sin(t * 3 + i);
        s.position.set(Math.cos(a) * rad, 0.12 + Math.sin(a * 1.3) * 0.16, Math.sin(a) * 0.12);
        s.rotation.z = a;
        s.scale.setScalar(0.8 + 0.25 * Math.sin(t * 5 + i));
      });
    }

    this.rig.root.position.y = this._baseY(cur.y);
  }

  _baseY(extra) {
    return (this.rig.extras?.hover ? 0.05 + Math.sin(this.t * 1.4) * 0.022 : 0) + extra;
  }
}

/* ============================================================
   상태별 포즈 — t(초), p(목표 포즈), anim
   ============================================================ */
const STATES = {
  idle(t, p) {
    const b = Math.sin(t * 1.5);
    p.y = 0;
    p.bodyY = 0.008 * b;
    p.bodySY = 1 + 0.014 * b;
    p.bodySX = 1 - 0.008 * b;
    p.bodyX = 0.01 * b;
    p.headZ = 0.045 * Math.sin(t * 0.6);
    p.headY = 0.14 * Math.sin(t * 0.42);
    p.headX = 0.02 * b;
    p.armLX = 0.06 * b; p.armRX = -0.06 * b;
    p.armLZ = 0.02 * b; p.armRZ = -0.02 * b;
    p.legLX = 0; p.legRX = 0;
    p.tailZ = 0.12 * Math.sin(t * 1.1);
    p.tailX = 0;
    p.earZ = 0.05 * Math.sin(t * 0.9);
  },
  walk(t, p) {
    const w = t * 6.2;
    p.bodyY = Math.abs(Math.sin(w)) * 0.028 - 0.006;
    p.bodyX = 0.06;
    p.bodySY = 1 + 0.01 * Math.sin(w * 2);
    p.headX = 0.03;
    p.headY = 0.06 * Math.sin(w * 0.5);
    p.headZ = 0.03 * Math.sin(w);
    p.legLX = Math.sin(w) * 0.62;
    p.legRX = -Math.sin(w) * 0.62;
    p.armLX = -Math.sin(w) * 0.42;
    p.armRX = Math.sin(w) * 0.42;
    p.armLZ = 0.1; p.armRZ = -0.1;
    p.tailZ = 0.2 * Math.sin(w);
    p.earZ = 0.08 * Math.sin(w * 2);
  },
  sit(t, p) {
    const b = Math.sin(t * 1.3);
    p.bodyY = -0.085 + 0.005 * b;
    p.bodySY = 1 + 0.01 * b;
    p.legLX = -1.32; p.legRX = -1.32;
    p.armLX = -0.25; p.armRX = -0.25;
    p.armLZ = 0.14; p.armRZ = -0.14;
    p.headX = 0.04; p.headY = 0.1 * Math.sin(t * 0.5); p.headZ = 0.03 * b;
    p.bodyX = -0.02;
    p.tailZ = 0.1 * b;
  },
  type(t, p) {
    const k = t * 11;
    p.bodyY = -0.085;
    p.legLX = -1.3; p.legRX = -1.3;
    p.armLX = -1.02 + 0.09 * Math.sin(k);
    p.armRX = -1.02 + 0.09 * Math.sin(k + 1.7);
    p.armLZ = 0.26; p.armRZ = -0.26;
    p.headX = 0.16;
    p.headY = 0.04 * Math.sin(t * 0.8);
    p.bodyX = 0.05;
    p.bodySY = 1 + 0.008 * Math.sin(k * 0.5);
    p.tailZ = 0.06 * Math.sin(t * 2);
  },
  read(t, p) {
    p.bodyY = -0.085;
    p.legLX = -1.3; p.legRX = -1.3;
    p.armLX = -1.18; p.armRX = -1.18;
    p.armLZ = 0.34; p.armRZ = -0.34;
    p.headX = 0.2 + 0.03 * Math.sin(t * 0.9);
    p.headY = 0.07 * Math.sin(t * 0.55);
    p.bodyX = -0.03;
    p.bodySY = 1 + 0.01 * Math.sin(t * 1.4);
    p.tailZ = 0.05 * Math.sin(t * 0.7);
  },
  coffee(t, p) {
    const sip = Math.max(0, Math.sin(t * 0.8));
    p.bodyY = 0.004 * Math.sin(t * 1.4);
    p.armRX = -1.5 - 0.16 * sip;
    p.armRZ = -0.42 + 0.1 * sip;
    p.armLX = -0.1; p.armLZ = 0.1;
    p.headX = -0.06 * sip;
    p.headZ = -0.04 * sip;
    p.headY = 0.08 * Math.sin(t * 0.5);
    p.bodyX = -0.03;
    p.tailZ = 0.14 * Math.sin(t * 1.2);
  },
  meeting(t, p) {
    p.bodyY = 0.01;
    p.bodyX = -0.02;
    p.armRX = -0.85 + 0.12 * Math.sin(t * 2.4);
    p.armRZ = -0.55;
    p.armLX = -0.12; p.armLZ = 0.2;
    p.headY = 0.24 * Math.sin(t * 0.55);
    p.headX = -0.03;
    p.headZ = 0.03 * Math.sin(t * 1.1);
    p.legLX = 0; p.legRX = 0;
    p.tailZ = 0.08 * Math.sin(t * 1.5);
  },
  greet(t, p) {
    const w = t * 4.6;
    p.bodyY = 0.014 * Math.sin(w * 0.5);
    p.armRX = -1.85;
    p.armRZ = -0.55 + 0.45 * Math.sin(w);
    p.armLX = -0.08;
    p.headZ = -0.05 + 0.03 * Math.sin(w);
    p.headY = 0.05 * Math.sin(w * 0.5);
    p.headX = -0.04;
    p.tailZ = 0.2 * Math.sin(w * 0.7);
    p.bodySY = 1 + 0.02 * Math.sin(w);
  },
  rest(t, p) {
    const b = Math.sin(t * 1.0);
    p.bodyY = -0.095 + 0.006 * b;
    p.legLX = -1.28; p.legRX = -1.4;
    p.armLX = -0.16; p.armRX = -0.16;
    p.armLZ = 0.2; p.armRZ = -0.2;
    p.headX = 0.12;
    p.headZ = 0.12 * Math.sin(t * 0.3 + 1);
    p.headY = 0.06 * Math.sin(t * 0.4);
    p.bodyX = -0.04;
    p.tailZ = 0.06 * b;
  },
  sleep(t, p) {
    const b = Math.sin(t * 0.9);
    p.bodyY = -0.1 + 0.005 * b;
    p.legLX = -1.2; p.legRX = -1.2;
    p.armLX = -0.2; p.armRX = -0.2;
    p.armLZ = 0.24; p.armRZ = -0.24;
    p.headX = 0.42;
    p.headZ = 0.2;
    p.headY = 0.1;
    p.bodyX = 0.06;
    p.bodySY = 1 + 0.018 * b;
    p.tailZ = 0;
  },
  happy(t, p) {
    const j = Math.abs(Math.sin(t * 4.4));
    p.y = j * 0.10;
    p.bodyY = -0.02 + j * 0.02;
    p.bodySY = 1 + 0.03 * (1 - j);
    p.armLX = -2.3 + 0.15 * Math.sin(t * 9);
    p.armRX = -2.3 + 0.15 * Math.sin(t * 9 + 2);
    p.armLZ = 0.35; p.armRZ = -0.35;
    p.headX = -0.12;
    p.headZ = 0.04 * Math.sin(t * 6);
    p.legLX = -0.25 * j; p.legRX = -0.25 * j;
    p.tailZ = 0.3 * Math.sin(t * 7);
    p.bodyX = -0.05;
  }
};

export const STATE_NAMES = Object.keys(STATES);
