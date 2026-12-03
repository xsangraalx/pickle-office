"""V1.4 디오라마형 마을 배치 설계·검증 (좌표 계산 전용)

- 건물 10동 독립 X,Z + 정면 사선 카메라(43°)
- 산책로 폴리라인: 건물 침범 0, 문 연결 확인
- OBB 겹침/여유, 화면 구도(NDC), 문 가림(광선) 검사
"""
import math

GROUND = 0.14
PLAZA = {"x": 0.0, "z": 8.0, "r": 5.2, "walk": 6.3}

B = [
    dict(id="hq",         x=0.0,   z=-6.6,  w=10.6, d=8.6, H=4.5, ry=0.00, roof=2.8),
    dict(id="meeting",    x=-14.4, z=5.0,   w=9.4,  d=8.4, H=3.1, ry=0.22, roof=2.6),
    dict(id="learning",   x=14.4,  z=5.0,   w=9.4,  d=7.8, H=3.3, ry=-0.22, roof=2.4),
    dict(id="poniq",      x=-19.2, z=-8.2,  w=9.2,  d=7.8, H=3.2, ry=0.16, roof=1.9),
    dict(id="investment", x=19.2,  z=-8.2,  w=8.4,  d=7.6, H=3.2, ry=-0.16, roof=1.3),
    dict(id="automation", x=-14.8, z=-18.8, w=8.6,  d=7.4, H=3.2, ry=0.12, roof=2.1),
    dict(id="revenue",    x=14.8,  z=-18.8, w=8.4,  d=7.2, H=3.3, ry=-0.12, roof=1.0),
    dict(id="residence",  x=-8.2,  z=-26.9, w=8.6,  d=7.2, H=3.0, ry=0.06, roof=2.5),
    dict(id="life",       x=1.4,   z=-27.9, w=8.2,  d=7.2, H=3.1, ry=0.00, roof=2.3),
    dict(id="cafe",       x=10.4,  z=-26.8, w=9.2,  d=7.4, H=2.9, ry=-0.06, roof=1.7),
]
BY = {b["id"]: b for b in B}

def door(b):
    lz = b["d"] / 2 + 1.55
    return (b["x"] + math.sin(b["ry"]) * lz, b["z"] + math.cos(b["ry"]) * lz)

def front_face(b):
    lz = b["d"] / 2
    return (b["x"] + math.sin(b["ry"]) * lz, b["z"] + math.cos(b["ry"]) * lz)

def corners(b, scale=1.0):
    c, s = math.cos(b["ry"]), math.sin(b["ry"])
    w, d = b["w"] / 2 * scale, b["d"] / 2 * scale
    return [(b["x"] + sx * w * c + sz * d * s, b["z"] - sx * w * s + sz * d * c)
            for sx in (-1, 1) for sz in (-1, 1)]

def rect_dist(px, pz, b, inflate=0.0):
    c, s = math.cos(b["ry"]), math.sin(b["ry"])
    dx, dz = px - b["x"], pz - b["z"]
    lx = dx * c - dz * s
    lz = dx * s + dz * c
    hw, hd = b["w"] / 2 + inflate, b["d"] / 2 + inflate
    return (math.hypot(max(0, abs(lx) - hw), max(0, abs(lz) - hd)),
            abs(lx) <= hw and abs(lz) <= hd)

def segs(p1, p2, p3, p4):
    def ccw(a, b, c):
        return (c[0] - a[0]) * (b[1] - a[1]) - (b[0] - a[0]) * (c[1] - a[1])
    d1, d2 = ccw(p3, p4, p1), ccw(p3, p4, p2)
    d3, d4 = ccw(p1, p2, p3), ccw(p1, p2, p4)
    return ((d1 > 0) != (d2 > 0)) and ((d3 > 0) != (d4 > 0))

def obb_gap(a, b):
    if rect_dist(b["x"], b["z"], a)[1] or rect_dist(a["x"], a["z"], b)[1]:
        return -1.0
    ca, cb = corners(a) + [corners(a)[0]], corners(b) + [corners(b)[0]]
    for i in range(4):
        for j in range(4):
            if segs(ca[i], ca[i + 1], cb[j], cb[j + 1]):
                return -1.0
    best = min([rect_dist(p[0], p[1], b)[0] for p in corners(a)] +
               [rect_dist(p[0], p[1], a)[0] for p in corners(b)])
    return best

# ---------------- 산책로 ----------------
def pl(pts, width, name):
    return {"name": name, "pts": [tuple(p) for p in pts], "width": width}

PATHS = [
    pl([(0, 20.6), (0, 17.4), (0, 13.4)], 3.2, "입구"),
    pl([(0, 13.4), (-4.8, 12.4), (-8.6, 11.6), (-11.4, 10.9)], 2.8, "서측 진입로"),
    pl([(0, 13.4), (4.8, 12.4), (8.6, 11.6), (11.4, 10.9)], 2.8, "동측 진입로"),
    pl([(-7.0, 11.4), (-7.3, 6.0), (-7.8, 0.6), (-9.0, -3.2), (-9.4, -9.0),
        (-9.4, -14.0), (-8.6, -16.9)], 2.6, "서측 큰길"),
    pl([(7.0, 11.4), (7.3, 6.0), (7.8, 0.6), (9.0, -3.2), (9.4, -9.0),
        (9.4, -14.0), (8.6, -16.9)], 2.6, "동측 큰길"),
    pl([(-9.0, -3.2), (-13.2, -2.4), (-16.6, -2.9)], 2.2, "포니크 앞길"),
    pl([(9.0, -3.2), (13.2, -2.4), (16.6, -2.9)], 2.2, "주식연구소 앞길"),
    pl([(-9.4, -13.6), (-12.0, -12.4), (-14.2, -12.6)], 2.2, "자동화 앞길"),
    pl([(9.4, -13.6), (12.0, -12.4), (14.2, -12.6)], 2.2, "수익관리 앞길"),
    pl([(-8.6, -16.9), (-4.4, -17.5), (0, -17.6), (4.4, -17.5), (8.6, -16.9)], 2.6, "뒷길"),
    pl([(0, 2.6), (0, -0.6)], 2.8, "본사 진입로"),
    pl([(-0.6, -17.5), (-4.2, -18.6), (-7.6, -19.4)], 2.0, "기숙사 앞길"),
    pl([(0.2, -17.5), (0.8, -20.2)], 2.0, "Life House 앞길"),
    pl([(4.8, -17.4), (7.6, -18.6), (9.6, -19.2)], 2.0, "카페 앞길"),
]

def sample(pts, step=0.4):
    out = []
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / step))
        for k in range(n):
            t = k / n
            out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    out.append(pts[-1])
    return out

def all_path_points():
    out = []
    for p in PATHS:
        for q in sample(p["pts"]):
            out.append((q[0], q[1], p["width"], p["name"]))
    return out

# ---------------- 카메라 ----------------
FOV = 42.0
ELEV = 43.0
CAM_DIR = (0.0, math.sin(math.radians(ELEV)), math.cos(math.radians(ELEV)))
CAM_TGT = (0.0, 1.6, -2.0)

def project(points, dist, aspect, tgt=CAM_TGT, cdir=CAM_DIR):
    tx, ty, tz = tgt
    cx, cy, cz = tx + cdir[0] * dist, ty + cdir[1] * dist, tz + cdir[2] * dist
    fwd = (-cdir[0], -cdir[1], -cdir[2])
    right = (fwd[1] * 0 - fwd[2] * 1, fwd[2] * 0 - fwd[0] * 0, fwd[0] * 1 - fwd[1] * 0)
    rl = math.hypot(*right) or 1
    right = tuple(v / rl for v in right)
    up = (right[1] * fwd[2] - right[2] * fwd[1],
          right[2] * fwd[0] - right[0] * fwd[2],
          right[0] * fwd[1] - right[1] * fwd[0])
    f = 1 / math.tan(math.radians(FOV) / 2)
    out = []
    for p in points:
        v = (p[0] - cx, p[1] - cy, p[2] - cz)
        vz = (v[0] * fwd[0] + v[1] * fwd[1] + v[2] * fwd[2])
        vx = v[0] * right[0] + v[1] * right[1] + v[2] * right[2]
        vy = v[0] * up[0] + v[1] * up[1] + v[2] * up[2]
        if vz <= 0.05:
            out.append((0.0, 0.0, -1.0))
            continue
        out.append(((vx * f / aspect) / vz, (vy * f) / vz, vz))
    return out

def building_points(roof_frac=0.75):
    pts, owner = [], []
    for b in B:
        top = GROUND + b["H"] + b["roof"] * roof_frac
        for (x, z) in corners(b):
            for y in (GROUND, GROUND + b["H"], top):
                pts.append((x, y, z))
                owner.append(b["id"])
    return pts, owner

def fit_dist(aspect, margin=0.90, roof_frac=0.75):
    lo, hi = 5.0, 600.0
    pts, _ = building_points(roof_frac)
    for _ in range(60):
        mid = (lo + hi) / 2
        pr = project(pts, mid, aspect)
        ok = all(z > 0 for _, _, z in pr) and max(max(abs(x), abs(y)) for x, y, _ in pr) <= margin
        if ok:
            hi = mid
        else:
            lo = mid
    return hi

def ray_blocked(b):
    d = door(b)
    px, py, pz = d[0], GROUND + 1.3, d[1]
    far = 400.0
    cx = CAM_TGT[0] + CAM_DIR[0] * far
    cy = CAM_TGT[1] + CAM_DIR[1] * far
    cz = CAM_TGT[2] + CAM_DIR[2] * far
    dv = (px - cx, py - cy, pz - cz)
    hits = []
    for o in B:
        if o["id"] == b["id"]:
            continue
        c, s = math.cos(o["ry"]), math.sin(o["ry"])
        def loc(x, y, z):
            dx, dz = x - o["x"], z - o["z"]
            return (dx * c - dz * s, y - GROUND, dx * s + dz * c)
        ox, oy, oz = loc(cx, cy, cz)
        ddx, ddy, ddz = loc(cx + dv[0], cy + dv[1], cz + dv[2])
        ddx, ddy, ddz = ddx - ox, ddy - oy, ddz - oz
        tmin, tmax = 0.0, 1.0
        ok = True
        for axis, lo_, hi_ in ((0, -o["w"] / 2, o["w"] / 2), (1, 0.0, o["H"] + o["roof"] * 0.7), (2, -o["d"] / 2, o["d"] / 2)):
            oo = (ox, oy, oz)[axis]
            dd = (ddx, ddy, ddz)[axis]
            if abs(dd) < 1e-9:
                if not (lo_ <= oo <= hi_):
                    ok = False
                    break
            else:
                t1, t2 = (lo_ - oo) / dd, (hi_ - oo) / dd
                if t1 > t2:
                    t1, t2 = t2, t1
                tmin, tmax = max(tmin, t1), min(tmax, t2)
                if tmin > tmax:
                    ok = False
                    break
        if ok and tmin < 0.995:
            hits.append(o["id"])
    return hits

def report(aspect, label):
    d = fit_dist(aspect)
    print(f"\n== {label}  aspect {aspect:.3f}  dist {d:.1f} m")
    pts, owner = building_points()
    pr = project(pts, d, aspect)
    by = {}
    for (x, y, _z), o in zip(pr, owner):
        by.setdefault(o, []).append((x, y))
    for b in B:
        xs = [p[0] for p in by[b["id"]]]
        ys = [p[1] for p in by[b["id"]]]
        print(f"  {b['id']:<11} x {min(xs):+.2f}..{max(xs):+.2f}  y {min(ys):+.2f}..{max(ys):+.2f}")
    blocked = {b["id"]: ray_blocked(b) for b in B}
    bad = {k: v for k, v in blocked.items() if v}
    print("  문 가림:", bad or "없음")
    return d

def main():
    print("건물 겹침/여유")
    worst = (1e9, None)
    for i in range(len(B)):
        for j in range(i + 1, len(B)):
            g = obb_gap(B[i], B[j])
            if g < worst[0]:
                worst = (g, (B[i]["id"], B[j]["id"]))
    print("  최소 OBB 여유 %.2f m %s" % worst)
    bad_plaza = [(b["id"], rect_dist(PLAZA["x"], PLAZA["z"], b)[0] - PLAZA["walk"]) for b in B
                 if rect_dist(PLAZA["x"], PLAZA["z"], b)[0] < PLAZA["walk"] + 1.0]
    print("  광장 주변 여유(<1m):", bad_plaza or "없음")

    pth = all_path_points()
    print("\n산책로 → 건물")
    for b in B:
        inside = [p for p in pth if rect_dist(p[0], p[1], b)[1]]
        near = min(rect_dist(x, z, b)[0] - w / 2 for (x, z, w, n) in pth)
        who = min(((rect_dist(x, z, b)[0] - w / 2, n) for (x, z, w, n) in pth))[1]
        print(f"  {b['id']:<11} 침범 {len(inside):3d}  가장 가까운 길 가장자리 {near:+.2f} m ({who})")

    print("\n문 → 길 (음수면 길이 문 앞을 지난다)")
    for b in B:
        dx, dz = door(b)
        dmin = min(math.hypot(dx - x, dz - z) - w / 2 for (x, z, w, n) in pth)
        print(f"  {b['id']:<11} {dmin:+.2f} m")

    report(16 / 9, "PC 1600x900")
    report(390 / 844, "Mobile 390x844")

if __name__ == "__main__":
    main()
