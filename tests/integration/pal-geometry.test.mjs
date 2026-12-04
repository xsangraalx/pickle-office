/**
 * AI 마을 친구들(피카츄 · 디그다 · 또가스) 기하 검사 — [PAL-01] (2026-12-04 대표님 지시)
 *
 * 대표님 지시: "우리 AI마을에 피카츄, 디그다, 또가스 넣어줘. 개인 환경이라 저작권은
 * 상관없는 방향으로 해줘." → 알아보기 쉬운 형태(색·실루엣)로 만들되 공식 모델·이미지 파일은
 * 쓰지 않는다. 이 검사는 `village-s0.html` 의 실제 빌더 함수를 그대로 실행해 다음을 본다.
 *
 *  1) 피카츄 — 노란 몸, 볼 빨강 2개, 귀 끝 검정 2개, 지그재그 번개 꼬리, 높이 ≈ 1m
 *  2) 디그다 — 흙더미 + 갈색 원통 몸, 분홍 코, 눈 2개, 흙더미가 눈 위에 얹힌다
 *  3) 또가스 — 보라 구체 + 돌기(표면에만 붙음: 떠 있는 돌기 0), 큰 입, 해골·엇갈린 뼈,
 *     지면에서 떠 있고 연기 메시가 따로 있다
 *  4) 세 마리 모두 정점 색 1메시로 합쳐지고 raycast 대상이 아니다(건물 클릭 방해 0)
 *  5) 새 모델·텍스처·외부 에셋 파일을 추가하지 않았다
 *
 * 사용: node tests/integration/pal-geometry.test.mjs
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

/* ---------- 페이지 조각 ---------- */
const colorSrc = html.slice(html.indexOf('const PAL_COLOR = {'), html.indexOf('};', html.indexOf('const PAL_COLOR = {')) + 2)
  .replace('const PAL_COLOR', 'var PAL_COLOR');
check('PAL_COLOR 팔레트 정의', colorSrc.includes('fur') && colorSrc.includes('cheek') && colorSrc.includes('gas'));

const fnStart = html.indexOf('function palBuildPikachu(');
const fnEnd = html.indexOf('const PALS = {');
check('친구들 빌더 블록 존재', fnStart > 0 && fnEnd > fnStart);
const buildSrc = html.slice(fnStart, fnEnd);

/* ---------- 스텁 ---------- */
class Geo {
  constructor(...args) { this.args = args; this.kind = new.target.name; }
  clone() { const g = new this.constructor(...this.args); if (this._kind) g.kind = this._kind; return g; }
  applyMatrix4(m) { this.pos = m.pos; return this; }
  dispose() { }
}
const THREE = {
  CylinderGeometry: class extends Geo { }, ConeGeometry: class extends Geo { },
  SphereGeometry: class extends Geo { }, IcosahedronGeometry: class extends Geo { },
  TorusGeometry: class extends Geo { }, BoxGeometry: class extends Geo { },
  Color: class { constructor(v) { this.v = v; } },
  Vector3: class {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; this.x /= l; this.y /= l; this.z /= l; return this; }
    multiplyScalar(k) { this.x *= k; this.y *= k; this.z *= k; return this; }
  },
  Quaternion: class { setFromEuler() { return this; } },
  Euler: class { constructor() { } },
  Matrix4: class { compose(p) { this.pos = p; return this; } },
  MeshStandardMaterial: class { constructor(o = {}) { Object.assign(this, o); } },
  Mesh: class { constructor(geo, mat) { this.geometry = geo; this.material = mat; this.name = ''; } },
};
const mergeGeometries = list => ({ merged: list.slice() });
const parts = [];
const palPart = (list, geo, color, p = {}) => {
  const g = geo.clone();
  g.pos = { x: p.x || 0, y: p.y || 0, z: p.z || 0 };
  g.scale = { x: p.sx ?? 1, y: p.sy ?? 1, z: p.sz ?? 1 };
  g.rot = { x: p.rx || 0, y: p.ry || 0, z: p.rz || 0 };
  g.color = color;
  list.push(g);
  parts.push({ name: geo.kind, color, pos: g.pos, scale: g.scale, rot: g.rot });
};
const palMesh = (list, name) => { const mesh = { name, parts: list.slice(), castShadow: true, raycast: null }; list.length = 0; return mesh; };
const rboxGeo = (w, h, d, r = 0.02) => { const g = new Geo(w, h, d, r); g._kind = 'RoundedBoxGeometry'; g.kind = 'RoundedBoxGeometry'; return g; };

const factory = new Function('THREE', 'palPart', 'palMesh', 'rboxGeo', 'mergeGeometries', 'PAL_MAT', `${colorSrc}\n${buildSrc}\nreturn { palBuildPikachu, palBuildDiglett, palBuildKoffing, palBuildKoffingSmoke, PAL_COLOR };`);
const PAL = factory(THREE, palPart, palMesh, rboxGeo, mergeGeometries, { vertexColors: true });
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;

/* ---------- 1) 피카츄 ---------- */
{
  parts.length = 0;
  const mesh = PAL.palBuildPikachu();
  const P = mesh.parts;
  const c = PAL.PAL_COLOR;
  check('피카츄: 정점 색 1메시로 합쳐진다(파츠 20개 이상)', P.length >= 20, `${P.length} parts`);
  const top = Math.max(...P.map(g => g.pos.y + (g.kind === 'CylinderGeometry' ? g.args[2] / 2 : 0)));
  check('피카츄: 키가 0.9~1.25m (액터 약 1.2m 옆에서 읽히는 크기)', top >= 0.9 && top <= 1.25, `${top.toFixed(2)}m`);
  check('피카츄: 노란 몸통·머리', P.filter(g => g.color === c.fur && g.kind === 'SphereGeometry').length >= 2);
  check('피카츄: 볼 빨강 2개', P.filter(g => g.color === c.cheek).length === 2);
  check('피카츄: 귀 2쌍(귀 + 검정 끝)', P.filter(g => g.kind === 'CylinderGeometry' && g.color === c.fur).length === 2 &&
    P.filter(g => g.color === c.earTip).length === 2);
  const ears = P.filter(g => g.color === c.earTip);
  check('피카츄: 귀 끝이 머리보다 위에 있다', ears.every(g => g.pos.y > 0.9), ears.map(g => g.pos.y.toFixed(2)).join(', '));
  const tail = P.filter(g => g.kind === 'RoundedBoxGeometry' && g.color === c.fur && g.pos.z < -0.15);
  check('피카츄: 번개 꼬리 3마디 이상(지그재그)', tail.length >= 3, `${tail.length}마디`);
  const tailRot = tail.map(g => Math.sign(g.rot.z));
  check('피카츄: 꼬리 마디가 번갈아 꺾인다', new Set(tailRot).size === 2);
  check('피카츄: 눈 2개 · 코', P.filter(g => g.color === c.ink && g.kind === 'SphereGeometry' && g.pos.z > 0.1).length >= 2);
  check('피카츄: 발 2개', P.filter(g => g.color === c.furDark).length === 2);
}

/* ---------- 2) 디그다 ---------- */
{
  parts.length = 0;
  const mesh = PAL.palBuildDiglett();
  const P = mesh.parts;
  const c = PAL.PAL_COLOR;
  check('디그다: 정점 색 1메시로 합쳐진다', mesh.parts.length >= 10, `${P.length} parts`);
  const mound = P.filter(g => g.kind === 'CylinderGeometry' && g.color === c.dirt && g.pos.y < 0.15);
  const head = P.filter(g => g.kind === 'CylinderGeometry' && g.color === c.dirt && g.pos.y >= 0.15);
  check('디그다: 흙더미 1개 + 갈색 원통 몸 1개', mound.length === 1 && head.length === 1);
  check('디그다: 몸이 흙더미 위에서 시작(틈 없음)', head[0] && mound[0] &&
    head[0].pos.y - head[0].args[2] / 2 <= mound[0].pos.y + mound[0].args[2] / 2 + 0.01,
    `bodyBase ${(head[0].pos.y - head[0].args[2] / 2).toFixed(2)} / moundTop ${(mound[0].pos.y + mound[0].args[2] / 2).toFixed(2)}`);
  check('디그다: 분홍 코 1개', P.filter(g => g.color === c.nose).length === 1);
  const eyes = P.filter(g => g.color === c.ink && g.kind === 'SphereGeometry');
  check('디그다: 눈 2개 (코보다 위)', eyes.length === 2 && eyes.every(g => g.pos.y > P.find(x => x.color === c.nose).pos.y),
    eyes.map(g => g.pos.y.toFixed(2)).join(', '));
  const top = Math.max(...P.map(g => g.pos.y + (g.kind === 'SphereGeometry' ? g.args[0] * g.scale.y : 0)));
  check('디그다: 키가 0.5~0.65m (액터 무릎 높이)', top >= 0.5 && top <= 0.65, `${top.toFixed(2)}m`);
  check('디그다: 흙더미 둘레 눈 조각 3개 이상', P.filter(g => g.color === c.snow).length >= 3);
}

/* ---------- 3) 또가스 ---------- */
{
  parts.length = 0;
  const mesh = PAL.palBuildKoffing();
  const P = mesh.parts;
  const c = PAL.PAL_COLOR;
  const body = P.find(g => g.kind === 'SphereGeometry' && g.color === c.gas && g.args[0] > 0.25);
  check('또가스: 보라 구체 몸통 1개', !!body);
  const CY = body.pos.y;
  check('또가스: 지면에서 떠 있다(중심 0.9m 이상)', CY >= 0.9, `${CY.toFixed(2)}m`);
  const bumps = P.filter(g => g.color === c.gasLight);
  check('또가스: 돌기 6개 이상', bumps.length >= 6, `${bumps.length}개`);
  /* 돌기 중심이 몸통 표면(반지름 0.255)에 있다 — 떠 있는 돌기 0 */
  const off = bumps.filter(g => {
    const d = Math.hypot(g.pos.x, g.pos.y - CY, g.pos.z);
    return Math.abs(d - 0.255) > 0.03;
  });
  check('또가스: 돌기가 모두 몸통 표면에 붙어 있다(떠 있는 돌기 0)', off.length === 0,
    off.map(g => Math.hypot(g.pos.x, g.pos.y - CY, g.pos.z).toFixed(3)).join(', '));
  check('또가스: 분출구 3개', P.filter(g => g.color === c.gasVent).length === 3);
  const whites = P.filter(g => g.color === c.eyeGlint);
  check('또가스: 눈 2개(흰자)', whites.length === 2);
  check('또가스: 동공 2개', P.filter(g => g.color === c.gasInk && g.kind === 'SphereGeometry' && g.args[0] >= 0.03 && g.args[0] < 0.05).length === 2);
  check('또가스: 해골 눈구멍 2개', P.filter(g => g.color === c.gasInk && g.kind === 'SphereGeometry' && g.args[0] < 0.03).length === 2);
  check('또가스: 큰 입 1개', P.filter(g => g.color === c.gasInk && g.args[0] >= 0.1).length === 1);
  const bones = P.filter(g => g.color === c.bone);
  check('또가스: 해골 1 + 이빨 2 + 엇갈린 뼈 2', bones.length === 5, `${bones.length}개`);
  const crossed = bones.filter(g => g.kind === 'BoxGeometry' && g.args[0] > 0.05);
  check('또가스: 엇갈린 뼈가 서로 반대 방향으로 꺾였다', crossed.length === 2 && Math.sign(crossed[0].rot.z) !== Math.sign(crossed[1].rot.z));
  check('또가스: 이빨이 입 위쪽 모서리에 2개', bones.filter(g => g.kind === 'BoxGeometry' && g.args[0] <= 0.05).length === 2);
  check('또가스: 해골 표식이 얼굴(입) 아래에 있다',
    bones.every(g => g.kind !== 'SphereGeometry' || g.pos.y < CY - 0.1),
    bones.filter(g => g.kind === 'SphereGeometry').map(g => (g.pos.y - CY).toFixed(2)).join(', '));

  /* 연기 — 별도 투명 메시 */
  parts.length = 0;
  const smoke = PAL.palBuildKoffingSmoke();
  const puffs = parts.slice();
  check('또가스: 연기 메시가 따로 있고 3덩이 이상', smoke.name === 'pal-koffing-smoke' && puffs.length >= 3, `${puffs.length}덩이`);
  check('또가스: 연기가 몸통 위쪽에만 있다', puffs.every(g => g.pos.y > CY));
  check('또가스: 연기는 반투명·그림자 없음', smoke.material.transparent === true && smoke.castShadow === false);
}

/* ---------- 4) 페이지 배선 ---------- */
check('세 친구가 마을 그룹(world)에 붙는다', html.includes('world.add(group);') && html.includes("group.name = 'pals';"));
check('raycast 무력화 — 건물 클릭·지면 확대 판정을 막지 않는다',
  (html.slice(html.indexOf('function palMesh('), fnEnd).match(/mesh\.raycast = function \(\) \{ \};/g) || []).length === 2);
check('마리당 1메시(정점 색) — PAL_MAT 하나로 그린다', (html.match(/new THREE\.Mesh\(geo, PAL_MAT\)/g) || []).length === 1);
check('대기 동작은 tick 루프에서만 돈다(palTickPals)', html.includes('palTickPals(now);'));
check('reduced-motion 이면 대기 동작을 멈춘다', /const calm = \(typeof reduceMotion !== 'undefined' && reduceMotion\);\s*\n\s*const s = calm \? 0 : 1;/.test(html));
check('접촉 그림자를 flush 직전에 넣는다', /flushStaticBatches\(world\);\s*\npalAddContactShadows\(\);\s*\nflushContactShadows\(world\);/.test(html));
check('검증용 창구 window.PAV_PALS', html.includes('window.PAV_PALS = {') && html.includes('spots: () => JSON.parse(JSON.stringify(PAL_SPOTS))'));
check('?pals=0 오버라이드(기본은 항상 켜짐)', html.includes("if (v === '0' || v === 'off') window.PAV_PALS.setEnabled(false);"));
check('친구들은 계절·월에 따라 사라지지 않는다(xmasApply 와 무관)', !/xmasApply[\s\S]{0,400}PALS\.group/.test(html));

/* ---------- 5) 새 에셋 없음 ---------- */
{
  const block = html.slice(html.indexOf('[PAL-01]'), html.indexOf('const B0 = 0.3;'));
  const assetRefs = block.match(/(\.gltf|\.glb|\.webp|\.png|\.jpg|\.jpeg|TextureLoader|GLTFLoader)/g) || [];
  check('새 모델·텍스처 파일을 쓰지 않는다(프리미티브만)', assetRefs.length === 0, assetRefs.join(', '));
  check('공식 이미지·로고를 넣지 않는다(캔버스 텍스처도 없음)', !block.includes('createElement(\'canvas\')'));
}

console.log(`\nPAL-GEOMETRY: ${n} checks PASS — 피카츄·디그다·또가스 기하·배선 검사`);
