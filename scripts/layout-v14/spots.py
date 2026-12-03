import math
import design as D

def samples(path, step=0.4):
    pts = path["pts"]
    dense = []
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / step))
        for k in range(n):
            t = k / n
            dense.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    dense.append(pts[-1])
    return dense

def cle(x, z):
    best = 1e9
    for p in D.PATHS:
        for (sx, sz) in samples(p, 0.5):
            best = min(best, math.hypot(x - sx, z - sz) - p["width"] / 2)
    return best

def bmin(x, z):
    return min(D.rect_dist(x, z, b)[0] for b in D.B)

def cands(off, gapmin, stepm=2.0):
    out = []
    for p in D.PATHS:
        ss = samples(p, stepm)
        for i, (x, z) in enumerate(ss):
            if i == 0 or i == len(ss) - 1:
                continue
            a = ss[max(0, i - 1)]; b = ss[min(len(ss) - 1, i + 1)]
            tx, tz = b[0] - a[0], b[1] - a[1]
            L = math.hypot(tx, tz) or 1
            nx, nz = tz / L, -tx / L
            for s in (-1, 1):
                px, pz = x + nx * s * off, z + nz * s * off
                if cle(px, pz) < gapmin or bmin(px, pz) < 1.1:
                    continue
                if abs(px) > 26 or pz > 22 or pz < -32:
                    continue
                out.append((round(px, 2), round(pz, 2), p["name"], s, round(cle(px, pz), 2)))
    return out

def pick(list_, n, mind=3.4):
    out = []
    for c in list_:
        if all(math.hypot(c[0] - o[0], c[1] - o[1]) > mind for o in out):
            out.append(c)
        if len(out) == n:
            break
    return out

lamp = cands(1.55, 0.7, 2.4)
print("LAMPS", len(lamp))
for c in pick(lamp, 16, 4.2):
    print("  ", c)
snow = cands(2.35, 1.3, 3.0)
print("SNOWMEN")
for c in pick(snow, 6, 6.0):
    print("  ", c)
tree = cands(3.3, 2.2, 3.5)
print("TREES")
for c in pick(tree, 6, 7.0):
    print("  ", c)
print("BENCH cands")
for c in pick(cands(1.0, 0.2, 2.6), 8, 5.0):
    print("  ", c)
