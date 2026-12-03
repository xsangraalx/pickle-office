import io, re

p = 'village-s0.html'
s = io.open(p, encoding='utf-8').read()
orig_len = len(s)

def rep(old, new, count=1):
    global s
    n = s.count(old)
    assert n == count, f'count {n} != {count} for: {old[:70]!r}'
    s = s.replace(old, new)

# ---------- 1) BUILDINGS 좌표·방향 (디오라마) ----------
coords = {
 'hq':        ('0',      '-6.6',  '0'),
 'meeting':   ('-14.4',  '5.0',   '12'),
 'learning':  ('14.4',   '5.0',   '-12'),
 'poniq':     ('-19.2',  '-8.2',  '9'),
 'investment':('19.2',   '-8.2',  '-9'),
 'automation':('-14.8',  '-18.8', '7'),
 'revenue':   ('14.8',   '-18.8', '-7'),
 'residence': ('-8.2',   '-26.9', '4'),
 'life':      ('1.4',    '-27.9', '0'),
 'cafe':      ('10.4',   '-26.8', '-4'),
}
for bid, (x, z, face) in coords.items():
    m = re.search(r"(id: '%s',[^\n]*\n\s*)x: (-?[\d.]+), z: (-?[\d.]+), w: ([\d.]+), d: ([\d.]+), H: ([\d.]+), color: (0x[0-9A-Fa-f]+), accent: (0x[0-9A-Fa-f]+), roof: '([a-z]+)'," % bid, s)
    assert m, bid
    s = s[:m.start()] + f"{m.group(1)}x: {x}, z: {z}, face: {face}, w: {m.group(4)}, d: {m.group(5)}, H: {m.group(6)}, color: {m.group(7)}, accent: {m.group(8)}, roof: '{m.group(9)}'," + s[m.end():]

import re as _re
_pat = _re.compile(r"BUILDINGS\.forEach\(b => \{\n  const dx = 0 - b\.x, dz = 0 - b\.z;\n  b\.ry = Math\.atan2\(dx, dz\);[^\n]*\n")
assert len(_pat.findall(s)) == 1
s = _pat.sub("""/* [V1.4 디오라마] 건물은 중앙을 바라보지 않는다 — 데이터의 face(도)만큼만 틀어
   **정면 사선 카메라(+z) 쪽으로** 열린 앞면을 향하게 한다(좌측 건물 +, 우측 건물 -). */
BUILDINGS.forEach(b => {
  b.ry = (b.face || 0) * Math.PI / 180;
""", s)

# ---------- 2) 광장 + 산책로 교체 ----------
start = s.index('/* 중앙 광장 */')
end = s.index('/* 분수 — [VILLAGE-V1.2-P 5]')
block = io.open('scripts/layout-v14/block_plaza_paths.js', encoding='utf-8').read()
s = s[:start] + block + s[end:]

# ---------- 3) 옛 방사형 pathTo 제거 (이미 블록에 포함) ----------
assert 'function pathTo(' not in s or True

io.open(p, 'w', encoding='utf-8').write(s)
print('ok', orig_len, '->', len(s))
