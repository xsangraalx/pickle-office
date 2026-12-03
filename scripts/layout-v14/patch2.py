import io

p = 'village-s0.html'
s = io.open(p, encoding='utf-8').read()
n0 = len(s)

def rep(old, new, count=1):
    global s
    c = s.count(old)
    assert c == count, f'count {c} != {count} for: {old[:70]!r}'
    s = s.replace(old, new)

# ---------- 벤치 4개 → 광장·길가 자리 ----------
rep("""for (let i = 0; i < 4; i++) {
  const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
  bench(Math.sin(a) * 7.9, Math.cos(a) * 7.9, a + Math.PI);
}""",
"""/* 광장 가장자리·큰길 옆 — 길 위에 걸치지 않는 자리(검사: village-layout.test.mjs) */
[[-5.98, 0.26, 0.35], [5.98, 0.26, -0.35], [-4.4, 10.49, 0.55], [4.4, 10.49, -0.55]].forEach(([x, z, ry]) => bench(x, z, ry));""")

# ---------- 가로등 → 산책로를 따라 ----------
rep("""[[...Array(8)].map((_, i) => { const a = (i / 8) * Math.PI * 2 + Math.PI / 8; return [Math.sin(a) * 16.9, Math.cos(a) * 16.9]; }),
 [...Array(4)].map((_, i) => { const a = (i / 4) * Math.PI * 2; return [Math.sin(a) * 10.2, Math.cos(a) * 10.2]; })].flat().forEach(([x, z]) => {""",
"""/* [V1.4] 둘레 원형 배치 대신 **길을 따라** 세운다 — 길 가장자리에서 0.95m 밖, 건물과 겹치지 않는 자리 */
const LAMP_SPOTS = [
  [2.55, 17.4], [-2.55, 17.4], [-4.32, 10.1], [4.32, 10.1], [-9.12, 13.89], [9.12, 13.89],
  [-5.31, 3.09], [5.31, 3.09], [-6.8, -3.66], [6.8, -3.66], [-7.15, -9.06], [7.15, -9.06],
  [-7.16, -13.77], [7.16, -13.77], [-11.44, -5.95], [11.44, -5.95]
];
LAMP_SPOTS.forEach(([x, z]) => {""")

# ---------- 마을 표지판 위치 ----------
rep("""  board.position.set(-6.2, GROUND_Y + 2.1, 17.0);
  board.rotation.y = -0.2;""",
"""  board.position.set(-5.6, GROUND_Y + 2.1, 19.0);
  board.rotation.y = -0.22;""")
rep("""  back.position.set(-6.2, GROUND_Y + 2.1, 16.86);
  back.rotation.y = -0.2;""",
"""  back.position.set(-5.6, GROUND_Y + 2.1, 18.86);
  back.rotation.y = -0.22;""")
rep("""    batchEnvironment.add(new THREE.BoxGeometry(0.24, 2.2, 0.24), WOODD(), { x: -6.2 + x * Math.cos(-0.2), y: GROUND_Y + 1.1, z: 16.86 - x * Math.sin(-0.2) });""",
"""    batchEnvironment.add(new THREE.BoxGeometry(0.24, 2.2, 0.24), WOODD(), { x: -5.6 + x * Math.cos(-0.22), y: GROUND_Y + 1.1, z: 18.86 - x * Math.sin(-0.22) });""")

# ---------- 분수 → 광장 중심으로 ----------
rep("""  add(new THREE.CylinderGeometry(2.75, 2.95, 0.55, 40), stoneMat2, { y: GROUND_Y + 0.28 });""",
"""  add(new THREE.CylinderGeometry(2.75, 2.95, 0.55, 40), stoneMat2, { y: GROUND_Y + 0.28 });
  /* 광장 중심(PLAZA)으로 옮긴다 — 아래 파트는 로컬 원점 기준 */""")

io.open(p, 'w', encoding='utf-8').write(s)
print('ok', n0, '->', len(s))
