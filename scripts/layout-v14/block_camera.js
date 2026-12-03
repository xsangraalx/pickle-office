/* ============================================================
   기본 카메라 — **정면 사선에서 내려다보는 디오라마 구도** (V1.4)
   ------------------------------------------------------------
   · 방향은 항상 +z 쪽 정면 사선(좌우 회전 0). 건물의 열린 앞면과 출입구가
     화면을 돌리지 않아도 보인다.
   · 거리는 건물 10동의 실제 지붕 높이까지 화면에 들어오는 **최소 거리**를
     계산해 정한다(건물이 작아 보이던 이전 조감 114m → 40m대).
   · 세로 화면(휴대폰)은 같은 방식으로 폭에 맞춰 조금 더 물러선다.
   ============================================================ */
const OVERVIEW = { elevPC: 43, elevMobile: 45, marginPC: 0.90, marginMobile: 0.92, target: [0, 1.6, -2.0] };
function overviewCorners() {
  const pts = [];
  BUILDINGS.forEach(b => {
    const top = GROUND_Y + b.H + 3.0;          /* 지붕(박공·돔)까지 여유 */
    const c = Math.cos(b.ry), s = Math.sin(b.ry);
    [-1, 1].forEach(sx => [-1, 1].forEach(sz => {
      const lx = sx * b.w / 2, lz = sz * b.d / 2;
      const x = b.x + lx * c + lz * s, z = b.z - lx * s + lz * c;
      pts.push(new THREE.Vector3(x, GROUND_Y, z));
      pts.push(new THREE.Vector3(x, top, z));
    }));
  });
  /* 광장 앞 입구까지 포함 */
  pts.push(new THREE.Vector3(0, GROUND_Y, 20.6), new THREE.Vector3(0, GROUND_Y + 2.4, 20.6));
  return pts;
}
function fitOverviewDistance(tgt, dir, aspect, margin) {
  const pts = overviewCorners();
  const vHalf = THREE.MathUtils.degToRad(camera.fov / 2);
  const f = 1 / Math.tan(vHalf);
  const up0 = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(dir, up0).normalize();
  const up = new THREE.Vector3().crossVectors(right, dir).normalize();
  const measure = (dist) => {
    const cam = tgt.clone().addScaledVector(dir, dist);
    let m = 0;
    for (const p of pts) {
      const v = p.clone().sub(cam);
      const vz = v.dot(dir);
      if (vz <= 0.5) return Infinity;
      m = Math.max(m, Math.abs(v.dot(right) * f / aspect / vz), Math.abs(v.dot(up) * f / vz));
    }
    return m;
  };
  let lo = 6, hi = 320;
  for (let i = 0; i < 34; i++) {
    const mid = (lo + hi) / 2;
    if (measure(mid) <= margin) hi = mid; else lo = mid;
  }
  return hi;
}
function overviewPose() {
  const aspect = Math.max(0.2, camera.aspect);
  const portrait = aspect < 0.9;
  const elev = THREE.MathUtils.degToRad(portrait ? OVERVIEW.elevMobile : OVERVIEW.elevPC);
  const dir = new THREE.Vector3(0, Math.sin(elev), Math.cos(elev));
  const tgt = new THREE.Vector3(OVERVIEW.target[0], OVERVIEW.target[1], OVERVIEW.target[2]);
  const dist = fitOverviewDistance(tgt, dir, aspect, portrait ? OVERVIEW.marginMobile : OVERVIEW.marginPC);
  return { pos: tgt.clone().addScaledVector(dir, dist), tgt };
}
