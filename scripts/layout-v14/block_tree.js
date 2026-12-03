/* 작은 나무 1그루(높이 h) — 기둥 위에 **열린 원뿔 띠**를 겹쳐 수관을 만든다.
   [2026-12-03 대표님 지적] 닫힌 원뿔을 층층이 쌓으면 밑면 원판이 '잘린 단면'처럼 보이고,
   전구가 수관 밖에 떠 있었다. 여기서는
     · 띠 = 뚜껑 없는 원뿔대(CylinderGeometry openEnded) → 절단면 자체가 없다
     · 띠마다 밑지름이 아래 띠보다 살짝 넓어 가지층이 겹쳐 보이고 틈이 없다
     · 전구·눈은 그 높이의 실제 수관 반지름 위에만 놓는다(떠 있는 장식 0)
   baseY 는 광장 상판처럼 지면보다 높은 바닥에 세울 때 쓴다. */
function xmasCone(h, big) {
  return { R0: h * (big ? 0.30 : 0.28), bands: big ? 6 : 4, yBase: h * (big ? 0.20 : 0.18) * 0.72 };
}
function xmasProfile(h, big, y) {
  const c = xmasCone(h, big);
  const top = h * 0.99;
  const t = Math.max(0, Math.min(1, (y - c.yBase) / (top - c.yBase)));
  return Math.max(0.02, c.R0 * Math.pow(1 - t, 0.86));
}
function xmasTree(matte, bright, warm, x, z, h, big = false, baseY = GROUND_Y) {
  const c = xmasCone(h, big);
  const y0 = baseY;
  const trunkH = h * (big ? 0.20 : 0.18);
  const trunkR = h * (big ? 0.045 : 0.05);
  /* 기둥 — 수관이 0.72 배 지점부터 덮으므로 접합부에 틈이 생기지 않는다 */
  xmasPush(matte, new THREE.CylinderGeometry(trunkR * 0.78, trunkR * 1.12, trunkH * 1.35, 9), XMAS_COLOR.trunk,
    { x, y: y0 + trunkH * 0.675, z });
  const topY = y0 + h * 0.99;
  const span = topY - (y0 + c.yBase);
  const step = span / c.bands;
  let prevR = Infinity;
  for (let i = 0; i < c.bands; i++) {
    const yb = y0 + c.yBase + step * i;
    const yt = yb + step * 1.55;                 /* 55% 겹침 — 층 사이 틈 없음 */
    const rb = i === 0 ? c.R0 : xmasProfile(h, big, yb) * 1.10;   /* 가지 끝이 살짝 내려온다 */
    const rt = Math.max(c.R0 * 0.03, xmasProfile(h, big, Math.min(yt, topY - 0.001)) * 1.02);
    xmasPush(matte, new THREE.CylinderGeometry(rt, rb, yt - yb, big ? 14 : 10, 1, true),
      i % 2 ? XMAS_COLOR.pine2 : XMAS_COLOR.pine, { x, y: (yb + yt) / 2, z });
    prevR = rb;
    /* 가지 밑단의 눈 — 띠 아래 테두리에만 얹는다 */
    const snowN = big ? 8 : 5;
    for (let k = 0; k < snowN; k++) {
      const a = (k / snowN) * Math.PI * 2 + i * 0.55;
      xmasPush(matte, new THREE.SphereGeometry(h * (big ? 0.032 : 0.045), 5, 4), XMAS_COLOR.snow, {
        x: x + Math.sin(a) * rb * 0.92, y: yb + h * 0.012, z: z + Math.cos(a) * rb * 0.92, sy: 0.5
      });
    }
  }
  /* 전구 — 수관 표면에만 (떠 있는 전구 금지) */
  const bulbs = big ? 20 : 7;
  const palette = [XMAS_COLOR.red, XMAS_COLOR.gold, XMAS_COLOR.blue, XMAS_COLOR.pink, XMAS_COLOR.cream];
  for (let i = 0; i < bulbs; i++) {
    const t = (i + 0.5) / bulbs;
    const yy = y0 + c.yBase + span * (0.08 + t * 0.84);
    const rr = xmasProfile(h, big, yy - y0) * 1.0;
    const a = i * 2.399963 + (big ? 0.4 : 1.1);        /* 황금각 — 한 줄로 늘어서지 않는다 */
    xmasPush(bright, new THREE.SphereGeometry(h * (big ? 0.024 : 0.036), 6, 4), palette[i % palette.length], {
      x: x + Math.sin(a) * Math.max(0.06, rr), y: yy, z: z + Math.cos(a) * Math.max(0.06, rr)
    });
  }
  /* 꼭대기 별빛 — 마지막 띠 위 */
  xmasPush(warm, new THREE.IcosahedronGeometry(h * (big ? 0.045 : 0.05), 0), XMAS_COLOR.gold, { x, y: topY + h * 0.02, z });
  return topY;
}
