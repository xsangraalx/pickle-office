/**
 * 마을 배치(비정형) 검사 — V1.3 (둘레길까지 곡선화)
 *
 * 지켜야 하는 것
 *  1) 광장(r 9.2)·캐릭터 동선(r≤9.8)을 침범하지 않는다 → 둘레길 안쪽 가장자리 ≥ 10.0
 *  2) 건물 10동이 둘레길을 침범하지 않고, 건물끼리도 겹치지 않는다 (여유 ≥ 1.3m)
 *  3) 건물 주변 작은 트리 4그루와 겹치지 않는다
 *  4) 카메라 기본 조망 예산: 중심에서 최대 28m
 *  5) **원형이 아니다** — 건물 반지름 편차 ≥ 3m, 이웃 각도 간격 편차 ≥ 10°,
 *     둘레길도 반지름 편차 ≥ 2m + 폭 변화 ≥ 1m (균일 트랙 금지)
 *  6) 둘레길이 스스로 접히지 않는다 — 곡률 반지름 > 최대 반폭
 *
 * 둘레길 계산은 페이지의 `WALKWAY-CORE` 블록을 **그대로 실행**해 검사한다(사본 금지).
 * 사용: node tests/integration/village-layout.test.mjs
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

/* ---------- 페이지의 둘레길 함수를 그대로 꺼내 실행 ---------- */
const coreStart = html.indexOf('/* WALKWAY-CORE:BEGIN');
const coreEnd = html.indexOf('/* WALKWAY-CORE:END */');
check('WALKWAY-CORE 블록 존재', coreStart > 0 && coreEnd > coreStart);
const coreSrc = html.slice(html.indexOf('\n', coreStart) + 1, coreEnd);
const core = new Function(coreSrc + '\nreturn { walkwaySamples, walkwayWidthAt, WALKWAY_POINTS, WALKWAY_WIDTH };')();

/* ---------- 건물 좌표 ---------- */
const block = html.slice(html.indexOf('const BUILDINGS = ['), html.indexOf('const buildingById'));
const buildings = [];
const re = /id: '([a-z]+)',[^}]*?x: (-?[\d.]+), z: (-?[\d.]+), w: ([\d.]+), d: ([\d.]+)/g;
let m;
while ((m = re.exec(block))) {
  const x = Number(m[2]), z = Number(m[3]), w = Number(m[4]), d = Number(m[5]);
  buildings.push({ id: m[1], x, z, w, d, r: Math.hypot(x, z), hd: Math.hypot(w, d) / 2, ang: (Math.atan2(x, z) * 180 / Math.PI + 360) % 360, ry: Math.atan2(-x, -z) });
}
check('건물 10동', buildings.length === 10, `got ${buildings.length}`);

/* ---------- 둘레길 ---------- */
const W = core.walkwaySamples(720);
check('둘레길 샘플 700개 이상', W.length >= 700, `got ${W.length}`);
const rs = W.map(s => s.r);
const spread = Math.max(...rs) - Math.min(...rs);
check('둘레길 반지름 편차 ≥ 2m (원 궤도 탈피)', spread >= 2, `spread ${spread.toFixed(2)}m (r ${Math.min(...rs).toFixed(1)}~${Math.max(...rs).toFixed(1)})`);
const widths = W.map(s => core.walkwayWidthAt(s.ang));
const widthRange = Math.max(...widths) - Math.min(...widths);
check('둘레길 폭 변화 ≥ 1m (균일 트랙 아님)', widthRange >= 1, `폭 ${Math.min(...widths).toFixed(1)}~${Math.max(...widths).toFixed(1)}m`);
check('옛 완전 원 트랙 제거', !html.includes('RingGeometry(13.4, 15.5'));
check('길 메시가 폭 변화 띠로 만들어진다', html.includes('function buildWalkway()') && html.includes('makeRibbon(0, pathMat'));

/* 가장자리 점 전체(안·밖)로 침범·겹침을 본다 */
const ribbon = [];
for (const s of W) {
  ribbon.push([s.x, s.z]);
  ribbon.push(s.e1, s.e2);
}
const minEdgeR = Math.min(...ribbon.map(p => Math.hypot(p[0], p[1])));
check('광장·캐릭터 동선 침범 없음 (안쪽 가장자리 ≥ 10.0m)', minEdgeR >= 10.0, `최소 ${minEdgeR.toFixed(2)}m`);

function rectDistance(px, pz, b) {
  const dx = px - b.x, dz = pz - b.z;
  const lx = dx * Math.cos(b.ry) - dz * Math.sin(b.ry);
  const lz = dx * Math.sin(b.ry) + dz * Math.cos(b.ry);
  const qx = Math.max(0, Math.abs(lx) - b.w / 2), qz = Math.max(0, Math.abs(lz) - b.d / 2);
  return { dist: Math.hypot(qx, qz), inside: Math.abs(lx) <= b.w / 2 && Math.abs(lz) <= b.d / 2 };
}

let worstPath = { dist: Infinity }, insideHits = 0;
for (const b of buildings) {
  for (const [px, pz] of ribbon) {
    const q = rectDistance(px, pz, b);
    if (q.inside) insideHits += 1;
    if (q.dist < worstPath.dist) worstPath = { dist: q.dist, id: b.id };
  }
}
check('건물이 둘레길을 침범하지 않음 (겹침 0건)', insideHits === 0, `${insideHits} points inside`);
check('건물–둘레길 최소 여유 ≥ 1.0m', worstPath.dist >= 1.0, `${worstPath.dist.toFixed(2)}m (${worstPath.id})`);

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

/* 트리·눈사람이 길 위에 서지 않는지 — 나무 반경 여유 0.9m */
let treeOnPath = Infinity;
for (const [tx, tz] of TREES) for (const [px, pz] of ribbon) treeOnPath = Math.min(treeOnPath, Math.hypot(tx - px, tz - pz));
check('주변 트리가 둘레길 밖 (≥ 1.0m)', treeOnPath >= 1.0, `최소 ${treeOnPath.toFixed(2)}m`);

/* 곡률 — 반폭보다 곡률 반지름이 커야 띠가 접히지 않는다 */
let minCurveR = Infinity, maxHalfW = 0;
for (let i = 0; i < W.length; i++) {
  const a = W[(i - 6 + W.length) % W.length], b = W[i], c = W[(i + 6) % W.length];
  const ab = Math.hypot(b.x - a.x, b.z - a.z), bc = Math.hypot(c.x - b.x, c.z - b.z), ca = Math.hypot(a.x - c.x, a.z - c.z);
  const area = Math.abs((b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z)) / 2;
  minCurveR = Math.min(minCurveR, area < 1e-9 ? Infinity : (ab * bc * ca) / (4 * area));
  maxHalfW = Math.max(maxHalfW, b.hw);
}
check('둘레길이 스스로 접히지 않음 (곡률 반지름 > 반폭)', minCurveR > maxHalfW + 1, `곡률 ${minCurveR.toFixed(2)}m > 반폭 ${maxHalfW.toFixed(2)}m`);

/* 건물 배치 — 비균일 */
const brs = buildings.map(b => b.r);
const bSpread = Math.max(...brs) - Math.min(...brs);
check('건물 반지름 편차 ≥ 3m (원형 탈피)', bSpread >= 3, `spread ${bSpread.toFixed(1)}m`);
const angles = buildings.map(b => b.ang).sort((a, b) => a - b);
const gaps = angles.map((a, i) => (i === 0 ? a + 360 - angles[angles.length - 1] : a - angles[i - 1]));
const minGap = Math.min(...gaps);
check('이웃 각도 간격 ≥ 20° (건물 밀집 없음)', minGap >= 20, `min ${minGap.toFixed(1)}°`);
check('각도 간격이 균등하지 않음 (편차 ≥ 10°)', Math.max(...gaps) - Math.min(...gaps) >= 10, `gap 편차 ${(Math.max(...gaps) - Math.min(...gaps)).toFixed(1)}°`);

const maxR = Math.max(...brs);
check('카메라 조망 예산 (최대 반지름 ≤ 28m)', maxR <= 28, `max ${maxR.toFixed(1)}m`);

/* 장식물 — 눈사람은 길 안쪽 잔디 띠, 조명은 길 바깥 */
check('눈사람·조명이 둘레길 가장자리 기준으로 배치된다', html.includes('walkwayEdgeAt(deg).inner - 1.1') && html.includes('walkwayEdgeAt(deg).outer + 0.7'));

console.log(`\nVILLAGE-LAYOUT: ${n} checks PASS — 건물 r ${Math.min(...brs).toFixed(1)}~${maxR.toFixed(1)}m(편차 ${bSpread.toFixed(1)}), 둘레길 r ${Math.min(...rs).toFixed(1)}~${Math.max(...rs).toFixed(1)}m(편차 ${spread.toFixed(1)}), 폭 ${Math.min(...widths).toFixed(1)}~${Math.max(...widths).toFixed(1)}m, 안쪽 여유 ${minEdgeR.toFixed(1)}m, 건물–길 ${worstPath.dist.toFixed(1)}m`);
