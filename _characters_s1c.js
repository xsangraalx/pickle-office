/* ============================================================
   S1-C 캐릭터 — 확정 조직도 6명 · NAV/앵커 기반 이동 · 업무 연출
   ※ 여기서 표시하는 업무 상태는 화면 연출용 더미이며 실제 업무 데이터가 아니다.
     (라벨·패널에 '연출' 배지를 붙여 실제 상태로 오인되지 않게 한다)
   ============================================================ */
const ACTOR_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.04, envMapIntensity: 0.7 });
ACTOR_MAT.userData.envBase = 0.7;
const ACTOR_SPEED = 1.25;
const ACTOR_INSIDE_Y = GROUND_Y + B0 + 0.21;
const ACTOR_OUTSIDE_Y = GROUND_Y + 0.06;

/* 캐릭터 앵커가 없는 건물은 문 앞까지만 이동한다 */
const ACTOR_ROUTINE = {
  gomdeng: [
    { a: 'hq.ceo.desk.1', act: 'SIT', label: 'CEO실 · 결재' },
    { a: 'meeting.seat.1', act: 'MEET', label: '전략 회의' },
    { a: 'cafe.sofa.1', act: 'SIT', label: '카페 · 티타임' },
    { a: 'hq.lobby.reception.1', act: 'SIT', label: '리셉션 확인' }
  ],
  mungchi: [
    { a: 'hq.lobby.sofa.1', act: 'SIT', label: '운영 점검' },
    { a: 'automation.console.1', act: 'SIT', label: '시스템 관제' },
    { a: 'revenue.desk.1', act: 'SIT', label: '정산 확인' },
    { a: 'residence.sofa.1', act: 'SIT', label: '대기 휴게' }
  ],
  chati: [
    { a: 'hq.meeting.seat.1', act: 'MEET', label: '전략 회의' },
    { a: 'learning.desk.1', act: 'READ', label: '자료 학습' },
    { a: 'investment.desk.1', act: 'READ', label: '리서치 공유' },
    { a: 'meeting.seat.2', act: 'MEET', label: '브리핑' }
  ],
  kkoomi: [
    { a: 'automation.desk.1', act: 'TYPE', label: '콘텐츠 제작' },
    { a: 'poniq.pack.1', act: 'STAND', label: '제품 · 출고 확인' },
    { a: 'cafe.bar.1', act: 'DRINK', label: '카페 · 커피' },
    { a: 'automation.desk.1', act: 'TYPE', label: '배포 점검' }
  ],
  porori: [
    { a: 'learning.desk.2', act: 'READ', label: '러닝센터 집필' },
    { a: 'poniq.desk.1', act: 'SIT', label: '포니크 사업 관리' },
    { a: 'investment.seat.1', act: 'READ', label: '복기 노트' },
    { a: 'cafe.terrace.1', act: 'SIT', label: '카페 테라스' }
  ],
  buffett: [
    { a: 'investment.desk.1', act: 'READ', label: '투자 리서치' },
    { a: 'learning.desk.3', act: 'READ', label: '데이터 학습' },
    { a: 'life.deck.1', act: 'SIT', label: '기록 정리' },
    { a: 'meeting.seat.3', act: 'MEET', label: '리서치 공유' }
  ]
};

const ACTORS = [];
let actorsVisible = true;

function makeActorMesh(staff) {
  const base = new THREE.Color(staff.color);
  const light = base.clone().lerp(new THREE.Color(0xffffff), 0.42);
  const deep = base.clone().lerp(new THREE.Color(0x2A2018), 0.42);
  const skin = new THREE.Color(0xF6E2CE);
  const ink = new THREE.Color(0x2A241E);
  const parts = [];
  const add = (geo, color, p = {}) => {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(p.x || 0, p.y || 0, p.z || 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx || 0, p.ry || 0, p.rz || 0)),
      new THREE.Vector3(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1)
    );
    const g = geo.clone().applyMatrix4(m);
    bakeVertexColor(g, color);
    ensureIndexed(g);
    parts.push(g);
    geo.dispose();
  };
  /* 다리 · 발 */
  add(new THREE.BoxGeometry(0.1, 0.26, 0.11), deep, { x: -0.085, y: 0.15 });
  add(new THREE.BoxGeometry(0.1, 0.26, 0.11), deep, { x: 0.085, y: 0.15 });
  add(rboxGeo(0.13, 0.07, 0.19, 0.03), deep, { x: -0.085, y: 0.035, z: 0.035 });
  add(rboxGeo(0.13, 0.07, 0.19, 0.03), deep, { x: 0.085, y: 0.035, z: 0.035 });
  /* 몸통 · 배 패치 */
  add(rboxGeo(0.36, 0.42, 0.3, 0.12, 3), base, { y: 0.52 });
  add(rboxGeo(0.2, 0.2, 0.03, 0.06, 2), light, { y: 0.5, z: 0.152 });
  /* 팔 */
  add(rboxGeo(0.09, 0.28, 0.1, 0.04, 2), base, { x: -0.21, y: 0.53, rz: 0.14 });
  add(rboxGeo(0.09, 0.28, 0.1, 0.04, 2), base, { x: 0.21, y: 0.53, rz: -0.14 });
  /* 목 · 머리 */
  add(new THREE.CylinderGeometry(0.07, 0.08, 0.08, 10), skin, { y: 0.75 });
  add(new THREE.SphereGeometry(0.185, 20, 16), base, { y: 0.9 });
  add(new THREE.SphereGeometry(0.115, 18, 14), skin, { y: 0.865, z: 0.115, sy: 0.86 });
  /* 귀 */
  add(new THREE.SphereGeometry(0.062, 12, 10), deep, { x: -0.145, y: 1.055, z: -0.01, sy: 1.15 });
  add(new THREE.SphereGeometry(0.062, 12, 10), deep, { x: 0.145, y: 1.055, z: -0.01, sy: 1.15 });
  /* 눈 · 코 */
  add(new THREE.SphereGeometry(0.026, 10, 8), ink, { x: -0.066, y: 0.925, z: 0.155 });
  add(new THREE.SphereGeometry(0.026, 10, 8), ink, { x: 0.066, y: 0.925, z: 0.155 });
  add(new THREE.SphereGeometry(0.022, 8, 8), deep, { y: 0.888, z: 0.2 });
  /* 목걸이(소속 표식) */
  add(new THREE.CylinderGeometry(0.155, 0.155, 0.035, 16), deep, { y: 0.72 });
  const geo = mergeGeometries(parts, false);
  parts.forEach(g => g.dispose());
  const mesh = new THREE.Mesh(geo, ACTOR_MAT);
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  return mesh;
}

function anchorById(id) {
  return ANCHORS.find(a => a.anchorId === id) || null;
}
function anchorWorldPos(anchor) {
  const b = buildingById[anchor.buildingId];
  const l = anchor.localPosition;
  return toWorld(b, l.x, 0, l.z);
}
function doorWorld(b) {
  return toWorld(b, 0, 0, b.d / 2 + 1.55);
}
function plazaEdge(x, z) {
  const bearing = Math.atan2(x, z);
  return { x: Math.sin(bearing) * 9.8, z: Math.cos(bearing) * 9.8 };
}

function actorPath(actor, anchor) {
  const b = buildingById[anchor.buildingId];
  const pts = [];
  const cur = actor.pos;
  if (actor.insideId) {
    const out = doorWorld(buildingById[actor.insideId]);
    pts.push({ x: out.x, z: out.z, y: ACTOR_OUTSIDE_Y });
  }
  if (actor.insideId !== anchor.buildingId) {
    const door = doorWorld(b);
    const p1 = plazaEdge(pts.length ? pts[0].x : cur.x, pts.length ? pts[0].z : cur.z);
    const p2 = plazaEdge(door.x, door.z);
    pts.push({ x: p1.x, z: p1.z, y: ACTOR_OUTSIDE_Y });
    pts.push({ x: p2.x, z: p2.z, y: ACTOR_OUTSIDE_Y });
    pts.push({ x: door.x, z: door.z, y: ACTOR_OUTSIDE_Y });
  }
  const target = anchorWorldPos(anchor);
  const approach = anchor.approachPosition ? toWorld(b, anchor.approachPosition.x, 0, anchor.approachPosition.z) : target;
  pts.push({ x: approach.x, z: approach.z, y: ACTOR_INSIDE_Y });
  if (Math.abs(approach.x - target.x) > 0.01 || Math.abs(approach.z - target.z) > 0.01) {
    pts.push({ x: target.x, z: target.z, y: ACTOR_INSIDE_Y });
  }
  return pts;
}

function buildActorLabels() {
  const root = el('labels');
  if (!root) return;
  const css = document.createElement('style');
  css.textContent = `
  .clabel{position:absolute;transform:translate(-50%,-100%);z-index:5;display:flex;align-items:center;gap:3px;
    font:800 9px/1.2 Pretendard,system-ui,sans-serif;color:#3F3A32;background:rgba(255,253,248,.94);
    border:1px solid #E3D6C2;border-radius:7px;padding:2px 5px;white-space:nowrap;pointer-events:none;
    box-shadow:0 2px 6px -4px rgba(60,45,25,.8)}
  .clabel .cn{font-weight:800}
  .clabel i{font-style:normal;font-size:7.5px;font-weight:800;color:#A5743F;border:1px solid #E8D6B8;
    border-radius:4px;padding:0 3px;background:#FFF8EA}
  @media (max-width:900px){.clabel{font-size:8px;padding:1px 4px}.clabel i{display:none}}
  `;
  document.head.appendChild(css);
}

function spawnActors() {
  buildActorLabels();
  const root = el('labels');
  Object.values(STAFF).forEach((staff) => {
    const mesh = makeActorMesh(staff);
    const group = new THREE.Group();
    group.name = 'actor-' + staff.id;
    group.userData.staffId = staff.id;
    group.add(mesh);
    const first = ACTOR_ROUTINE[staff.id] && anchorById(ACTOR_ROUTINE[staff.id][0].a);
    const home = buildingById[staff.home] || buildingById.hq;
    const start = first ? anchorWorldPos(first) : doorWorld(home);
    group.position.set(start.x, ACTOR_INSIDE_Y, start.z);
    world.add(group);
    let labelEl = null;
    if (root) {
      labelEl = document.createElement('div');
      labelEl.className = 'clabel';
      labelEl.innerHTML = `<span class="cn">${staff.name}</span><span class="ca">대기</span><i>연출</i>`;
      root.appendChild(labelEl);
    }
    const actor = {
      id: staff.id, staff, group, mesh, labelEl,
      pos: new THREE.Vector3(start.x, ACTOR_INSIDE_Y, start.z),
      dir: 0, targetDir: 0,
      path: [], idx: 0, walking: false,
      stopIdx: first ? 0 : -1, act: 'STAND', actLabel: '대기',
      insideId: first ? first.buildingId : null,
      timer: 2 + Math.random() * 3, bob: Math.random() * 6.28
    };
    ACTORS.push(actor);
    if (first) {
      actor.pos.set(start.x, ACTOR_INSIDE_Y, start.z);
      actor.act = ACTOR_ROUTINE[staff.id][0].act;
      actor.actLabel = ACTOR_ROUTINE[staff.id][0].label;
      actor.timer = 6 + Math.random() * 6;
      actor.insideId = first.buildingId;
    }
  });
}

function actorNextStop(actor) {
  const list = ACTOR_ROUTINE[actor.id] || [];
  if (!list.length) return null;
  actor.stopIdx = (actor.stopIdx + 1) % list.length;
  const stop = list[actor.stopIdx];
  const anchor = anchorById(stop.a);
  if (!anchor) return null;
  actor.act = stop.act;
  actor.actLabel = stop.label;
  actor.path = actorPath(actor, anchor);
  actor.idx = 0;
  actor.walking = true;
  actor.insideId = null;
  return stop;
}

function actorTickActors(dt, now) {
  if (!actorsVisible) return;
  for (const a of ACTORS) {
    if (a.timer > 0) a.timer -= dt;
    if (!a.walking && a.timer <= 0) actorNextStop(a);
    if (a.walking && a.path.length) {
      let move = ACTOR_SPEED * dt;
      let guard = 0;
      while (move > 0 && a.idx < a.path.length && guard++ < 12) {
        const p = a.path[a.idx];
        const dx = p.x - a.pos.x, dz = p.z - a.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.08) {
          a.pos.x = p.x; a.pos.z = p.z;
          a.pos.y = lerp(a.pos.y, p.y, 0.55);
          a.idx++;
          continue;
        }
        const step = Math.min(move, d);
        a.pos.x += (dx / d) * step;
        a.pos.z += (dz / d) * step;
        a.pos.y = lerp(a.pos.y, p.y, Math.min(1, step / 0.5));
        a.targetDir = Math.atan2(dx, dz);
        move -= step;
      }
      a.bob += dt * 9.4;
      if (a.idx >= a.path.length) {
        a.walking = false;
        a.timer = 12 + Math.random() * 10;
        const stop = (ACTOR_ROUTINE[a.id] || [])[a.stopIdx];
        const anchor = stop ? anchorById(stop.a) : null;
        if (anchor) {
          a.insideId = anchor.buildingId;
          const b = buildingById[anchor.buildingId];
          a.targetDir = b.ry + ((anchor.localRotation && anchor.localRotation.y) || 0);
          a.pos.y = ACTOR_INSIDE_Y;
        }
      }
    }
    /* 부드러운 회전 */
    let diff = a.targetDir - a.dir;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    a.dir += diff * Math.min(1, dt * 7);
    const sitting = !a.walking && (a.act === 'SIT' || a.act === 'MEET' || a.act === 'READ' || a.act === 'DRINK');
    const bobY = a.walking ? Math.abs(Math.sin(a.bob)) * 0.035 : Math.sin(now * 0.0018 + a.bob) * 0.012;
    const y = a.pos.y - (sitting ? 0.17 : 0) + bobY;
    a.group.position.set(a.pos.x, y, a.pos.z);
    a.group.rotation.y = a.dir;
    a.mesh.rotation.x = sitting ? -0.06 : (a.walking ? 0.02 : 0);
    /* 라벨 */
    if (a.labelEl) {
      const v = new THREE.Vector3(a.pos.x, a.pos.y + 1.28, a.pos.z);
      const dist = camera.position.distanceTo(v);
      const inFront = v.clone().applyMatrix4(camera.matrixWorldInverse).z < -1.5;
      v.project(camera);
      const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
      const x = (v.x * 0.5 + 0.5) * w, y2 = (-v.y * 0.5 + 0.5) * h;
      if (!inFront || dist > 130 || x < 4 || x > w - 4 || y2 < 60 || y2 > h - 40) {
        a.labelEl.style.display = 'none';
      } else {
        a.labelEl.style.display = 'flex';
        a.labelEl.style.left = x + 'px';
        a.labelEl.style.top = y2 + 'px';
        a.labelEl.style.opacity = dist > 70 ? '0.55' : '1';
        const span = a.labelEl.querySelector('.ca');
        if (span && span.textContent !== (a.walking ? '이동 중' : a.actLabel)) span.textContent = (a.walking ? '이동 중' : a.actLabel);
      }
    }
  }
}

function actorStatusText(id) {
  const a = ACTORS.find(x => x.id === id);
  if (!a) return '대기';
  return a.walking ? '이동 중' : a.actLabel;
}
function refreshActorPanel() {
  document.querySelectorAll('[data-act]').forEach(node => {
    const txt = actorStatusText(node.dataset.act);
    if (node.textContent !== txt) node.textContent = txt;
  });
}
spawnActors();

