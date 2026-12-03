#!/usr/bin/env python3
"""V1.5 언덕 단차 — 3단계: 건물·장식·카메라·캐릭터를 새 지형 높이에 맞춘다."""
import io
import sys

P = 'village-s0.html'
s = io.open(P, encoding='utf-8').read()


def rep(old, new, n=1):
    global s
    c = s.count(old)
    if c != n:
        print('!! expected %d hit(s), got %d for: %r' % (n, c, old[:90]))
        sys.exit(1)
    s = s.replace(old, new)


# ---------------------------------------------------------------- 벤치
rep("""function bench(x, z, ry) {
  const B = batchEnvironment;
  B.add(new THREE.BoxGeometry(2.5, 0.14, 0.62), WOOD(), { x, y: GROUND_Y + 0.55, z, ry });
  B.add(new THREE.BoxGeometry(2.5, 0.55, 0.12), WOOD(), { x, y: GROUND_Y + 0.82, z: z - Math.cos(ry) * 0.26, ry, rx: -0.14 });
  [-0.95, 0.95].forEach(o => {
    B.add(new THREE.BoxGeometry(0.12, 0.5, 0.5), DARK(), { x: x + Math.cos(ry) * o, y: GROUND_Y + 0.28, z: z - Math.sin(ry) * o, ry });
  });
}""",
    """function bench(x, z, ry) {
  const B = batchEnvironment;
  const gy = groundY(x, z);            /* [V1.5] 지형 높이 위에 놓는다 */
  B.add(new THREE.BoxGeometry(2.5, 0.14, 0.62), WOOD(), { x, y: gy + 0.55, z, ry });
  B.add(new THREE.BoxGeometry(2.5, 0.55, 0.12), WOOD(), { x, y: gy + 0.82, z: z - Math.cos(ry) * 0.26, ry, rx: -0.14 });
  [-0.95, 0.95].forEach(o => {
    B.add(new THREE.BoxGeometry(0.12, 0.5, 0.5), DARK(), { x: x + Math.cos(ry) * o, y: gy + 0.28, z: z - Math.sin(ry) * o, ry });
  });
}""")

# ---------------------------------------------------------------- 가로등
rep("""LAMP_SPOTS.forEach(([x, z]) => {
  const B = batchEnvironment;
  B.add(new THREE.CylinderGeometry(0.09, 0.12, 2.1, 8), DARK(), { x, y: GROUND_Y + 1.05, z });
  B.add(new THREE.SphereGeometry(0.19, 12, 10), LAMP(), { x, y: GROUND_Y + 2.16, z });
  B.add(new THREE.CylinderGeometry(0.2, 0.14, 0.1, 10), DARK(), { x, y: GROUND_Y + 2.32, z });
  B.add(new THREE.CircleGeometry(1.15, 24), POOL_MAT, { x, y: GROUND_Y + 0.036, z, rx: -Math.PI / 2 });
});""",
    """LAMP_SPOTS.forEach(([x, z]) => {
  const B = batchEnvironment;
  const gy = groundY(x, z);            /* [V1.5] 지형 높이 위에 놓는다 */
  B.add(new THREE.CylinderGeometry(0.09, 0.12, 2.1, 8), DARK(), { x, y: gy + 1.05, z });
  B.add(new THREE.SphereGeometry(0.19, 12, 10), LAMP(), { x, y: gy + 2.16, z });
  B.add(new THREE.CylinderGeometry(0.2, 0.14, 0.1, 10), DARK(), { x, y: gy + 2.32, z });
  B.add(new THREE.CircleGeometry(1.15, 24), POOL_MAT, { x, y: gy + 0.036, z, rx: -Math.PI / 2 });
});""")

# ---------------------------------------------------------------- 눈사람 baseY
rep("""function xmasSnowman(matte, bright, x, z, kind, scarf, face = 0, scale = 1.28) {
  const y0 = GROUND_Y;""",
    """function xmasSnowman(matte, bright, x, z, kind, scarf, face = 0, scale = 1.28, baseY = GROUND_Y) {
  const y0 = baseY;""")

rep("""  const m = new THREE.Matrix4().makeTranslation(x, GROUND_Y, z)
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale))
    .multiply(new THREE.Matrix4().makeTranslation(-x, -GROUND_Y, -z));""",
    """  const m = new THREE.Matrix4().makeTranslation(x, y0, z)
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale))
    .multiply(new THREE.Matrix4().makeTranslation(-x, -y0, -z));""")

rep("""   [-22.0, 6.5, 2.6], [22.0, 6.5, 2.5]].forEach(([x, z, h]) => {
    xmasTree(matteList, brightList, warmList, x, z, h);
  });""",
    """   [-22.0, 6.5, 2.6], [22.0, 6.5, 2.5]].forEach(([x, z, h]) => {
    xmasTree(matteList, brightList, warmList, x, z, h, false, groundY(x, z));
  });""")

rep("""  snowmen.forEach(([x, z, kind, scarf], i) => {
    xmasSnowman(matteList, brightList, x, z, kind, scarf, i % 2 ? 1 : -1);
  });""",
    """  snowmen.forEach(([x, z, kind, scarf], i) => {
    xmasSnowman(matteList, brightList, x, z, kind, scarf, i % 2 ? 1 : -1, 1.28, groundY(x, z));
  });""")

rep("""      xmasPush(matteList, new THREE.CylinderGeometry(0.045, 0.06, 0.6, 5), XMAS_COLOR.trunk, { x, y: GROUND_Y + 0.3, z });
      xmasPush(warmList, new THREE.SphereGeometry(0.11, 6, 5), 0xFFE3B4, { x, y: GROUND_Y + 0.66, z });""",
    """      const gy = groundY(x, z);
      xmasPush(matteList, new THREE.CylinderGeometry(0.045, 0.06, 0.6, 5), XMAS_COLOR.trunk, { x, y: gy + 0.3, z });
      xmasPush(warmList, new THREE.SphereGeometry(0.11, 6, 5), 0xFFE3B4, { x, y: gy + 0.66, z });""")

# ---------------------------------------------------------------- 건물 배치
rep("""function toWorld(def, lx, ly, lz) {
  const c = Math.cos(def.ry), s = Math.sin(def.ry);
  return { x: def.x + lx * c + lz * s, y: GROUND_Y + ly, z: def.z - lx * s + lz * c };
}""",
    """function toWorld(def, lx, ly, lz) {
  const c = Math.cos(def.ry), s = Math.sin(def.ry);
  /* [V1.5] 건물이 선 단(0/1.7/3.6m)의 높이를 더한다 */
  return { x: def.x + lx * c + lz * s, y: GROUND_Y + (def.y || 0) + ly, z: def.z - lx * s + lz * c };
}""")

rep("""  const g = new THREE.Group();
  g.position.set(def.x, GROUND_Y, def.z);""",
    """  const g = new THREE.Group();
  g.position.set(def.x, GROUND_Y + (def.y || 0), def.z);""")

rep("""      csAddWorld(def.x + x * c + z * s, def.z - x * s + z * c, w, d, def.ry, GROUND_Y + B0 + (dy || 0) + 0.004);""",
    """      csAddWorld(def.x + x * c + z * s, def.z - x * s + z * c, w, d, def.ry, GROUND_Y + (def.y || 0) + B0 + (dy || 0) + 0.004);""")

rep("""  pick.position.set(def.x, GROUND_Y + (def.H + 1.0) / 2, def.z);""",
    """  pick.position.set(def.x, GROUND_Y + (def.y || 0) + (def.H + 1.0) / 2, def.z);""")

rep("""      m4.setPosition(b.x + lx * c + lz * sn, GROUND_Y + 0.02, b.z - lx * sn + lz * c);""",
    """      m4.setPosition(b.x + lx * c + lz * sn, GROUND_Y + (b.y || 0) + 0.02, b.z - lx * sn + lz * c);""")

rep("""  if (opts.fly !== false) focusBuilding(id, opts.dur ?? 0.95, opts);
  else selRing.position.set(b.x, GROUND_Y + 0.27, b.z);""",
    """  /* [V1.5] 선택 링도 건물이 선 단 높이로 옮긴다(언덕 위 건물에서 링이 바닥에 남지 않게) */
  selRing.position.set(b.x, GROUND_Y + (b.y || 0) + 0.27, b.z);
  selGlow.position.set(b.x, GROUND_Y + (b.y || 0) + 0.26, b.z);
  if (opts.fly !== false) focusBuilding(id, opts.dur ?? 0.95, opts);""")

rep("""  const tgt = new THREE.Vector3(b.x, GROUND_Y + b.H * 0.5, b.z);""",
    """  const tgt = new THREE.Vector3(b.x, GROUND_Y + (b.y || 0) + b.H * 0.5, b.z);""")

rep("""    const g = S0_GROUPS[b.id];
    let top = GROUND_Y + b.H + 2.6;""",
    """    const g = S0_GROUPS[b.id];
    let top = GROUND_Y + (b.y || 0) + b.H + 2.6;""")

rep("""      pts.push(new THREE.Vector3(x, GROUND_Y, z));
      pts.push(new THREE.Vector3(x, top, z));""",
    """      pts.push(new THREE.Vector3(x, GROUND_Y + (b.y || 0), z));
      pts.push(new THREE.Vector3(x, top, z));""")

rep("""    _v.set(b.x, GROUND_Y + b.H + 3.5, b.z);""",
    """    _v.set(b.x, GROUND_Y + (b.y || 0) + b.H + 3.5, b.z);""")

rep("""  const tgt = new THREE.Vector3(point.x, GROUND_Y + 0.4, point.z);   // target.y >= 0""",
    """  const tgt = new THREE.Vector3(point.x, GROUND_Y + terrainHeight(point.x, point.z) + 0.4, point.z);   // target.y >= 0""")

rep("""  interior.group.position.set(b.x, GROUND_Y, b.z);""",
    """  interior.group.position.set(b.x, GROUND_Y + (b.y || 0), b.z);""")

rep("""selRing.position.set(buildingById.hq.x, GROUND_Y + 0.27, buildingById.hq.z);
selGlow.position.set(buildingById.hq.x, GROUND_Y + 0.26, buildingById.hq.z);""",
    """selRing.position.set(buildingById.hq.x, GROUND_Y + (buildingById.hq.y || 0) + 0.27, buildingById.hq.z);
selGlow.position.set(buildingById.hq.x, GROUND_Y + (buildingById.hq.y || 0) + 0.26, buildingById.hq.z);""")

# ---------------------------------------------------------------- 캐릭터
rep("""function anchorWorldPos(anchor) {
  const b = buildingById[anchor.buildingId];
  const l = anchor.localPosition;
  return toWorld(b, l.x, 0, l.z);
}""",
    """function anchorWorldPos(anchor) {
  const b = buildingById[anchor.buildingId];
  const l = anchor.localPosition;
  return toWorld(b, l.x, 0, l.z);   /* toWorld 가 건물 단 높이(def.y)를 더한다 */
}""")

rep("""  if (actor.insideId) {
    const out = doorWorld(buildingById[actor.insideId]);
    pts.push({ x: out.x, z: out.z, y: ACTOR_OUTSIDE_Y });
  }""",
    """  if (actor.insideId) {
    const out = doorWorld(buildingById[actor.insideId]);
    pts.push({ x: out.x, z: out.z, y: ACTOR_OUTSIDE_Y + terrainHeight(out.x, out.z) });
  }""")

rep("""    walkRoute(start, door).forEach(q => pts.push({ x: q.x, z: q.z, y: ACTOR_OUTSIDE_Y }));""",
    """    walkRoute(start, door).forEach(q => pts.push({ x: q.x, z: q.z, y: ACTOR_OUTSIDE_Y + terrainHeight(q.x, q.z) }));""")

rep("""  pts.push({ x: approach.x, z: approach.z, y: ACTOR_INSIDE_Y + fy });
  if (Math.abs(approach.x - target.x) > 0.01 || Math.abs(approach.z - target.z) > 0.01) {
    pts.push({ x: target.x, z: target.z, y: ACTOR_INSIDE_Y + fy });
  }""",
    """  pts.push({ x: approach.x, z: approach.z, y: ACTOR_INSIDE_Y + (b.y || 0) + fy });
  if (Math.abs(approach.x - target.x) > 0.01 || Math.abs(approach.z - target.z) > 0.01) {
    pts.push({ x: target.x, z: target.z, y: ACTOR_INSIDE_Y + (b.y || 0) + fy });
  }""")

rep("""    const startY = ACTOR_INSIDE_Y + (first ? anchorFloorY(first) : 0);""",
    """    const startY = ACTOR_INSIDE_Y + (first ? (buildingById[first.buildingId].y || 0) + anchorFloorY(first) : 0);""")

rep("""        if (anchor) {
          a.insideId = anchor.buildingId;
          const b = buildingById[anchor.buildingId];
          a.targetDir = b.ry + ((anchor.localRotation && anchor.localRotation.y) || 0);
          a.pos.y = ACTOR_INSIDE_Y + anchorFloorY(anchor);
        }""",
    """        if (anchor) {
          a.insideId = anchor.buildingId;
          const b = buildingById[anchor.buildingId];
          a.targetDir = b.ry + ((anchor.localRotation && anchor.localRotation.y) || 0);
          a.pos.y = ACTOR_INSIDE_Y + (b.y || 0) + anchorFloorY(anchor);
        }""")

io.open(P, 'w', encoding='utf-8').write(s)
print('patch3 ok')
