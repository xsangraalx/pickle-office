/**
 * 광장 트리 기하 검사 — V1.4 디오라마 (2026-12-03 대표님 두 번째 지시)
 *
 *   · 트리 전체 높이·폭을 **기존(9.2m)의 50%** 인 4.6m 로
 *   · **기둥과 수관의 절단 오류 제거** — 닫힌 원뿔을 쌓아 생기던 밑면 원판(잘린 단면)을
 *     없애고, 뚜껑 없는 원뿔 띠(open-ended)를 겹쳐 수관을 만든다
 *   · 기둥 꼭대기와 수관 밑동이 겹친다(공극 0), 전구·눈은 수관 표면 위에만 놓인다
 *   · 광장 상판(PLAZA_TOP) 위에 선다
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

const colorSrc = html.slice(html.indexOf('const XMAS_COLOR = {'), html.indexOf('};', html.indexOf('const XMAS_COLOR = {')) + 2)
  .replace('const XMAS_COLOR', 'var XMAS_COLOR');
const groundSrc = (html.match(/const GROUND_Y = [0-9.]+;/) || [])[0];
if (!groundSrc) throw new Error('GROUND_Y not found');

const fnStart = html.indexOf('function xmasCone(');
const fnEnd = html.indexOf('/* 눈사람 — 모양별 귀·얼굴만 다르고 몸통·목도리는 공통 */');
if (fnStart < 0 || fnEnd < fnStart) throw new Error('xmasTree block not found');
const treeSrc = html.slice(fnStart, fnEnd);

class Geo {
  constructor(...args) { this.args = args; this.kind = new.target.name; }
  clone() { return new this.constructor(...this.args); }
  applyMatrix4(m) { this.pos = m.pos; return this; }
  dispose() { }
}
const THREE = {
  CylinderGeometry: class extends Geo { }, ConeGeometry: class extends Geo { },
  SphereGeometry: class extends Geo { }, IcosahedronGeometry: class extends Geo { }, BoxGeometry: class extends Geo { },
  Color: class { constructor(v) { this.v = v; } },
  Vector3: class { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } },
  Quaternion: class { setFromEuler() { return this; } },
  Euler: class { constructor() { } },
  Matrix4: class { compose(p) { this.pos = p; return this; } },
};
const xmasPush = (list, geo, color, p = {}) => {
  const g = geo.clone();
  g.pos = { x: p.x || 0, y: p.y || 0, z: p.z || 0 };
  g.color = color;
  list.push(g);
};

const factory = new Function('THREE', 'xmasPush', `${groundSrc}\n${colorSrc}\n${treeSrc}\nreturn { xmasTree, xmasProfile, xmasCone, GROUND_Y };`);
const { xmasTree, xmasProfile, GROUND_Y } = factory(THREE, xmasPush);

const BASE_Y = 0.41;   /* PLAZA_TOP — 광장 상판 */
function measure(h, big, baseY) {
  const matte = [], bright = [], warm = [];
  const top = xmasTree(matte, bright, warm, 0, 0, h, big, baseY);
  const trunk = matte.find(g => g.kind === 'CylinderGeometry' && g.args[5] !== true);
  const bands = matte.filter(g => g.kind === 'CylinderGeometry' && g.args[5] === true);
  const trunkTop = trunk.pos.y + trunk.args[2] / 2;
  const canopyBase = Math.min(...bands.map(b => b.pos.y - b.args[2] / 2));
  return { top, trunkTop, canopyBase, bands, trunk, bright, warm, matte };
}

/* 1. 열린 원뿔 띠 — 뚜껑이 없어 '잘린 단면'이 생기지 않는다 */
for (const [h, big, label] of [[4.6, true, '광장 트리'], [2.9, false, '건물 주변 작은 트리']]) {
  const m = measure(h, big, big ? BASE_Y : GROUND_Y);
  check(`${label}(h=${h}) 수관 띠 4개 이상`, m.bands.length >= 4, `${m.bands.length}개`);
  check(`${label}(h=${h}) 수관 띠는 모두 뚜껑 없는 원뿔대`, m.bands.every(b => b.args[5] === true && b.args[0] > 0));
  check(`${label}(h=${h}) 기둥·수관 접합부 공극 없음 (수관 밑동 ≤ 기둥 꼭대기)`, m.canopyBase <= m.trunkTop,
    `canopy ${m.canopyBase.toFixed(2)} / trunkTop ${m.trunkTop.toFixed(2)}`);
  check(`${label}(h=${h}) 기둥이 지면(또는 상판)에서 시작`, m.trunk.pos.y - m.trunk.args[2] / 2 <= (big ? BASE_Y : GROUND_Y) + 0.01);
  check(`${label}(h=${h}) 꼭대기 높이가 기준면보다 높다`, m.top > (big ? BASE_Y : GROUND_Y) + h * 0.9);
  /* 띠 사이 틈 — 위 띠의 밑동이 아래 띠의 밑동보다 위, 꼭대기보다 아래에 있어야 겹친다 */
  let gapFree = true;
  for (let i = 1; i < m.bands.length; i++) {
    const below = m.bands[i - 1], cur = m.bands[i];
    const curBase = cur.pos.y - cur.args[2] / 2;
    if (curBase >= below.pos.y + below.args[2] / 2) gapFree = false;
  }
  check(`${label}(h=${h}) 층 사이 틈 없음 (띠가 55% 겹친다)`, gapFree);
  /* 전구·눈은 수관 반지름 안 */
  const rr = m.bright.map(g => Math.hypot(g.pos.x, g.pos.z));
  const allowed = m.bright.map(g => xmasProfile(h, big, g.pos.y - (big ? BASE_Y : GROUND_Y)) * 1.02 + 0.02);
  check(`${label}(h=${h}) 전구가 수관 표면 안에 있다`, rr.every((r, i) => r <= allowed[i]),
    `max ${Math.max(...rr).toFixed(2)}`);
}

/* 2. 광장 트리 = 기존의 50% */
const treeH = (html.match(/const TREE_BASE_H = ([\d.]+);/) || [])[1];
const treeScale = (html.match(/const TREE_SCALE = ([\d.]+);/) || [])[1];
check('TREE_BASE_H 4.6 (기존 9.2m 의 50%)', Number(treeH) === 4.6, `BASE_H=${treeH}`);
check('TREE_SCALE 1 (추가 확대 없음)', Number(treeScale) === 1, `scale=${treeScale}`);
check('트리는 광장 중심(PLAZA)에 선다', /const TREE_X = PLAZA\.x, TREE_Z = PLAZA\.z;/.test(html));
check('트리는 광장 상판(PLAZA_TOP)에 선다', /true, PLAZA_TOP\);/.test(html));
check('옛 닫힌 원뿔(ConeGeometry) 수관 제거', !/xmasPush\(matte, new THREE\.ConeGeometry\(/.test(treeSrc));

const big = measure(Number(treeH) * Number(treeScale), true, BASE_Y);
check('광장 트리 높이 4.6m (±0.2)', Math.abs((big.top - BASE_Y) - 4.6) <= 0.2, `${(big.top - BASE_Y).toFixed(2)}m`);
const oldH = 9.2;
const oldMeasure = measure(oldH, true, BASE_Y);
check('기존(9.2m) 대비 높이 50%', Math.abs((big.top - BASE_Y) / (oldMeasure.top - BASE_Y) - 0.5) < 0.02,
  `${(big.top - BASE_Y).toFixed(2)} / ${(oldMeasure.top - BASE_Y).toFixed(2)}`);
check('기존 대비 폭 50%', Math.abs(big.bands[0].args[1] / oldMeasure.bands[0].args[1] - 0.5) < 0.02,
  `r ${big.bands[0].args[1].toFixed(2)} / ${oldMeasure.bands[0].args[1].toFixed(2)}`);

console.log(`\nXMAS-TREE-GEOMETRY: ${n} checks PASS (top ${(big.top - BASE_Y).toFixed(2)}m, bands ${big.bands.length}, gap ${(big.canopyBase - big.trunkTop).toFixed(2)}m)`);
