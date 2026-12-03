"""V1.4 디오라마 배치 평면도 — 페이지의 실제 좌표·산책로에서 그린다."""
import io, re, math
from PIL import Image, ImageDraw, ImageFont

s = io.open('village-s0.html', encoding='utf-8').read()
blk = s[s.index('const BUILDINGS = ['):s.index('const buildingById')]
B = []
for m in re.finditer(r"id: '([a-z]+)',[^\n]*?\n\s*x: (-?[\d.]+), z: (-?[\d.]+), face: (-?\d+), w: ([\d.]+), d: ([\d.]+), H: ([\d.]+), color: (0x[0-9A-Fa-f]+)", blk):
    B.append(dict(id=m.group(1), x=float(m.group(2)), z=float(m.group(3)), face=float(m.group(4)),
                  w=float(m.group(5)), d=float(m.group(6)), H=float(m.group(7)), color='#'+m.group(8)[2:]))
pm = re.search(r"const PLAZA = \{ x: (-?[\d.]+), z: (-?[\d.]+), r: ([\d.]+), walk: ([\d.]+) \};", s)
PLAZA = dict(x=float(pm.group(1)), z=float(pm.group(2)), r=float(pm.group(3)), walk=float(pm.group(4)))
pblock = s[s.index('const PATHS = ['):s.index('/* 열린 Catmull-Rom')]
P = []
for m in re.finditer(r"\{ name: '([^']+)',\s*w: ([\d.]+),(?: cap: false,)? pts: \[(.*?)\] \}", pblock, re.S):
    pts = [(float(a), float(b)) for a, b in re.findall(r'\[(-?[\d.]+), (-?[\d.]+)\]', m.group(3))]
    P.append((float(m.group(2)), pts))

# 카메라 기본 구도(39°)로 본 화면을 그대로 옮긴 평면 투영
W, H = 1600, 1100
SCALE = 21.0
CX, CZ = 0.0, -6.0

def proj(x, z, y=0.0):
    # 정면 사선(39°) — 뒤로 갈수록 위로 올라간다
    e = math.radians(39)
    return (W / 2 + (x - CX) * SCALE,
            H / 2 + (z - CZ) * math.cos(e) * SCALE - y * math.sin(e) * SCALE)

img = Image.new('RGB', (W, H), (250, 248, 242))
d = ImageDraw.Draw(img)
try:
    font = ImageFont.truetype('/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf', 21)
    font_s = ImageFont.truetype('/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf', 15)
except Exception:
    font = ImageFont.load_default(); font_s = font

# 바닥
d.rectangle([0, 0, W, H], fill=(246, 243, 235))

# 산책로
for w, pts in P:
    poly = [proj(x, z) for x, z in pts]
    d.line(poly, fill=(226, 200, 160), width=int(w * SCALE), joint='curve')
for w, pts in P:
    poly = [proj(x, z) for x, z in pts]
    d.line(poly, fill=(221, 193, 150), width=max(2, int(w * SCALE * 0.35)), joint='curve')

# 광장
cx, cy = proj(PLAZA['x'], PLAZA['z'])
d.ellipse([cx - PLAZA['r'] * SCALE, cy - PLAZA['r'] * SCALE * 0.78,
           cx + PLAZA['r'] * SCALE, cy + PLAZA['r'] * SCALE * 0.78],
          fill=(248, 240, 223), outline=(216, 196, 160), width=3)
# 트리
d.ellipse([cx - 8, cy - 26, cx + 8, cy + 4], fill=(47, 93, 69))

# 건물 — 바닥면 + 높이 기둥
order = sorted(B, key=lambda b: b['z'])
for b in order:
    c, s2 = math.cos(math.radians(b['face'])), math.sin(math.radians(b['face']))
    corners = []
    for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        lx, lz = sx * b['w'] / 2, sz * b['d'] / 2
        corners.append((b['x'] + lx * c + lz * s2, b['z'] - lx * s2 + lz * c))
    base = [proj(x, z, 0) for x, z in corners]
    top = [proj(x, z, b['H']) for x, z in corners]
    for i in range(4):
        j = (i + 1) % 4
        d.polygon([base[i], base[j], top[j], top[i]], fill=tuple(int(b['color'][k:k+2], 16) for k in (1, 3, 5)))
    d.polygon(top, fill=(255, 253, 248), outline=(190, 182, 168))
    mx = sum(p[0] for p in top) / 4
    my = sum(p[1] for p in top) / 4
    label = {'hq': '본사', 'meeting': '회의', 'poniq': '포니크', 'automation': '자동화',
             'revenue': '수익', 'learning': '러닝', 'investment': '주식', 'cafe': '카페',
             'residence': '기숙사', 'life': 'Life'}[b['id']]
    d.text((mx, my), label, font=font, anchor='mm', fill=(44, 35, 24))

d.text((40, 34), 'Pickle AI Village — 디오라마형 배치 V1.4 (정면 사선 39°)', font=font, fill=(44, 35, 24))
d.text((40, 66), '실제 좌표·산책로·건물 높이로 그린 확인용 투영도입니다. 최종 판정은 3D 렌더 스크린샷으로 합니다.', font=font_s, fill=(120, 108, 92))
img.save('docs/village-layout-v14-plan.png', optimize=True)
print('saved docs/village-layout-v14-plan.png')
