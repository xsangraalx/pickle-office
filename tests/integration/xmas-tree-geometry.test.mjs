/**
 * 크리스마스 트리 기하 검사 — 2026-12-03 대표님 실물 피드백
 *
 *   · 트리 전체 높이·폭을 **현재의 50%** 로 (TREE_SCALE 2 → 1, 중심 0,0 유지)
 *   · **기둥(trunk)과 초록 수관(원뿔) 사이 절단/공극 제거** — 수관 밑면이 기둥 꼭대기와 겹쳐야 한다
 *
 * `village-s0.html` 의 실제 `xmasTree` 함수 본문을 그대로 실행해 좌표로 확인한다
 * (THREE 는 위치·크기만 기록하는 스텁). 화면 렌더 검사가 아니라 **기하 검사**다.
 *
 * 사용: node tests/integration/xmas-tree-geometry.test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const html = fs.readFileSync(path.join(repo, 'village-s0.html'), 'utf8');

let n = 0;
function check(name, ok, detail) {
  n += 1;
  if (!ok) { console.error(`FAIL ${name}${detail ? ' — ' + detail : ''}`); process.exit(1); }
  console.log(`ok ${String(n).padStart(2, '0')} ${name}`);
}

function block(startMarker) {
  const start = html.indexOf(startMarker);
  if (start < 0) throw new Error('not found: ' + startMarker);
  let depth = 0, i = html.indexOf('{', start);
  for (let j = i; j < html.length; j += 1) {
    if (html[j] === '{') depth += 1;
    else if (html[j] === '}') { depth -= 1; if (depth === 0) return html.slice(start, j + 1); }
  }
  throw new Error('unbalanced: ' + startMarker);
}

const colorSrc = block('const XMAS_COLOR = {').replace('const XMAS_COLOR', 'var XMAS_COLOR');
const groundSrc = (html.match(/const GROUND_Y = [0-9.]+;/) || [])[0];
if (!groundSrc) throw new Error('GROUND_Y not found');

class Geo {
  constructor(...args) { this.args = args; this.kind = new.target.name; }
  clone() { const g = new this.constructor(...this.args); return g; }
  applyMatrix4(m) { this.pos = m.pos; this.scl = m.scl; return this; }
  dispose() {}
}
const THREE = {
  CylinderGeometry: class extends Geo {}, ConeGeometry: class extends Geo {},
  SphereGeometry: class extends Geo {}, IcosahedronGeometry: class extends Geo {},
  BoxGeometry: class extends Geo {},
  Color: class { constructor(v) { this.v = v; } },
  Vector3: class { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } },
  Quaternion: class { setFromEuler() { return this; } },
  Euler: class { constructor() {} },
  Matrix4: class {
    compose(pos, quat, scl) { this.pos = pos; this.scl = scl; return this; }
  }
};
const xmasPush = (list, geo, color, p = {}) => {
  const g = geo.clone();
  g.pos = { x: p.x || 0, y: p.y || 0, z: p.z || 0 };
  g.scl = { x: p.sx ?? 1, y: p.sy ?? 1, z: p.sz ?? 1 };
  g.color = color;
  list.push(g);
};

const factory = new Function('THREE', 'xmasPush', `${groundSrc}\n${colorSrc}\n${block('function xmasTree(')}\nreturn { xmasTree, GROUND_Y };`);
const { xmasTree, GROUND_Y } = factory(THREE, xmasPush);

function measure(h, big) {
  const matte = [], bright = [], warm = [];
  const top = xmasTree(matte, bright, warm, 0, 0, h, big);
  const trunk = matte.find(g => g.kind === 'CylinderGeometry');
  const cones = matte.filter(g => g.kind === 'ConeGeometry');
  const trunkH = trunk.args[2];
  const trunkTop = trunk.pos.y + trunkH / 2;
  const cone = cones[0];
  const coneH = cone.args[1];
  const coneBase = cone.pos.y - coneH / 2;
  const coneR = cone.args[0];
  return { top, trunkTop, coneBase, gap: coneBase - trunkTop, coneR, cones: cones.length, trunkH };
}

/* 1. 기둥과 수관 사이 공극이 없어야 한다 (수관 밑면 ≤ 기둥 꼭대기) */
for (const [h, big, label] of [[9.2, true, '광장 대형 트리'], [2.9, false, '건물 주변 작은 트리']]) {
  const m = measure(h, big);
  check(`${label}(h=${h}) 기둥·수관 접합부에 공극 없음`, m.gap <= 0, `gap=${m.gap.toFixed(3)}m (trunkTop=${m.trunkTop.toFixed(2)}, coneBase=${m.coneBase.toFixed(2)})`);
  check(`${label}(h=${h}) 수관이 기둥을 4% 이상 덮는다`, m.gap <= -h * 0.04 + 1e-9, `gap=${m.gap.toFixed(3)} / 기준 ${(-h * 0.04).toFixed(3)}`);
  check(`${label}(h=${h}) 기둥이 수관 밑동보다 아래에서 시작`, m.trunkTop > m.coneBase && m.trunkH > 0);
  check(`${label}(h=${h}) 꼭대기 높이가 지면 기준 양수`, m.top > GROUND_Y);
}

/* 2. 광장 트리 크기 — 2배 확대(18.4m) 이전 값으로 복귀 */
const treeScale = (html.match(/const TREE_SCALE = (\d+);/) || [])[1];
const baseH = (html.match(/const TREE_BASE_H = ([0-9.]+);/) || [])[1];
check('TREE_SCALE 이 1 (기존 2배 → 50%)', Number(treeScale) === 1, `TREE_SCALE=${treeScale}`);
check('TREE_BASE_H 9.2 유지 (중심 0,0)', Number(baseH) === 9.2, `BASE_H=${baseH}`);
check('광장 트리 중심 좌표가 0,0 그대로', /const TREE_X = 0, TREE_Z = 0;/.test(html));

const big = measure(Number(baseH) * Number(treeScale), true);
const oldH = 9.2 * 2;
const oldBig = measure(oldH, true);
check('트리 전체 높이가 기존(2배)의 약 50%', big.top < oldBig.top * 0.55 && big.top > oldBig.top * 0.4,
  `new=${big.top.toFixed(2)}m / old=${oldBig.top.toFixed(2)}m`);
check('트리 폭(반지름)이 기존의 약 50%', Math.abs(big.coneR / oldBig.coneR - 0.5) < 1e-6,
  `newR=${big.coneR.toFixed(2)} / oldR=${oldBig.coneR.toFixed(2)}`);

/* 3. 선물 상자 확대값도 되돌아갔는지(나무만 작아지고 선물만 커 보이지 않게) */
check('선물 상자 확대 계수 제거', !/\[dx \* 1\.6, dz \* 1\.6, s \* 1\.35, color, ry\]/.test(html));

console.log(`\nXMAS-TREE-GEOMETRY: ${n} checks PASS (big top ${big.top.toFixed(2)}m, gap ${big.gap.toFixed(2)}m)`);
