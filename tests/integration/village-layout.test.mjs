/**
 * 마을 배치(비원형) 검사 — 2026-12-03 V1.3 1차 시안
 *
 * 지켜야 하는 것
 *  1) 광장(r 9.2)·둘레 산책로(13.4~15.5)를 침범하지 않는다 → 건물 안쪽 면 ≥ 16.2
 *  2) 건물끼리 겹치지 않는다 (외접원 + 1.3m 여유)
 *  3) 건물 주변 작은 트리 4그루와 겹치지 않는다
 *  4) 카메라 기본 조망 예산: 중심에서 최대 28m
 *  5) **원형이 아니다** — 반지름 편차 ≥ 3m, 이웃 건물 사이 각도 간격 ≥ 20°
 *
 * 사용: node tests/integration/village-layout.test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const html = fs.readFileSync(path.join(repo, 'village-s0.html'), 'utf8');
const block = html.slice(html.indexOf('const BUILDINGS = ['), html.indexOf('const buildingById'));

let n = 0;
function check(name, ok, detail) {
  n += 1;
  if (!ok) { console.error(`FAIL ${name}${detail ? ' — ' + detail : ''}`); process.exit(1); }
  console.log(`ok ${String(n).padStart(2, '0')} ${name}`);
}

const buildings = [];
const re = /id: '([a-z]+)',[^}]*?x: (-?[\d.]+), z: (-?[\d.]+), w: ([\d.]+), d: ([\d.]+)/g;
let m;
while ((m = re.exec(block))) {
  const x = Number(m[2]), z = Number(m[3]), w = Number(m[4]), d = Number(m[5]);
  buildings.push({ id: m[1], x, z, w, d, r: Math.hypot(x, z), hd: Math.hypot(w, d) / 2, ang: (Math.atan2(x, z) * 180 / Math.PI + 360) % 360 });
}

check('건물 10동', buildings.length === 10, `got ${buildings.length}`);

const PLAZA_LIMIT = 16.2;
for (const b of buildings) {
  const inner = b.r - Math.max(b.w, b.d) / 2;
  check(`${b.id} 산책로 침범 없음 (안쪽 면 ${inner.toFixed(2)}m ≥ ${PLAZA_LIMIT})`, inner >= PLAZA_LIMIT);
}

let worstPair = Infinity, worstNames = '';
for (let i = 0; i < buildings.length; i += 1) {
  for (let j = i + 1; j < buildings.length; j += 1) {
    const a = buildings[i], c = buildings[j];
    const gap = Math.hypot(a.x - c.x, a.z - c.z) - (a.hd + c.hd);
    if (gap < worstPair) { worstPair = gap; worstNames = `${a.id}-${c.id}`; }
  }
}
check('건물 사이 최소 여유 ≥ 1.3m', worstPair >= 1.3, `최소 ${worstPair.toFixed(2)}m (${worstNames})`);

const TREES = [[4.2, 19.6], [18.3, 8.1], [-17.9, -1.9], [14.7, -16.3]];
let treeGap = Infinity, treeName = '';
for (const b of buildings) {
  for (const [tx, tz] of TREES) {
    const gap = Math.hypot(b.x - tx, b.z - tz) - b.hd;
    if (gap < treeGap) { treeGap = gap; treeName = b.id; }
  }
}
check('주변 트리와 겹치지 않음 (≥ 1.0m)', treeGap >= 1.0, `최소 ${treeGap.toFixed(2)}m (${treeName})`);

const maxR = Math.max(...buildings.map(b => b.r));
check('카메라 조망 예산 (최대 반지름 ≤ 28m)', maxR <= 28, `max ${maxR.toFixed(1)}m`);

/* 비원형 — 반지름이 한 값으로 몰려 있지 않고, 각도 간격도 균등하지 않다 */
const rs = buildings.map(b => b.r);
const spread = Math.max(...rs) - Math.min(...rs);
check('반지름 편차 ≥ 3m (원형 탈피)', spread >= 3, `spread ${spread.toFixed(1)}m`);
const angles = buildings.map(b => b.ang).sort((a, b) => a - b);
const gaps = angles.map((a, i) => (i === 0 ? a + 360 - angles[angles.length - 1] : a - angles[i - 1]));
const minGap = Math.min(...gaps);
check('이웃 각도 간격 ≥ 20° (건물 밀집 없음)', minGap >= 20, `min ${minGap.toFixed(1)}°`);
const evenness = Math.max(...gaps) - Math.min(...gaps);
check('각도 간격이 균등하지 않음 (편차 ≥ 10°)', evenness >= 10, `gap 편차 ${evenness.toFixed(1)}°`);

console.log(`\nVILLAGE-LAYOUT: ${n} checks PASS (r ${Math.min(...rs).toFixed(1)}~${maxR.toFixed(1)}m, 반지름 편차 ${spread.toFixed(1)}m, 각도 ${minGap.toFixed(0)}~${Math.max(...gaps).toFixed(0)}°)`);
