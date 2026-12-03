"""A* 산책로 생성 — 건물을 피해 광장에서 각 건물 문까지 (설계용 계산기)"""
import math, heapq, json
from design import B, PLAZA, door, rect_dist, GROUND

STEP = 0.5
X0, X1 = -30.0, 30.0
Z0, Z1 = -38.0, 24.0
CLEAR = 1.35   # 건물 외곽에서 최소 여유

def cell(x, z):
    return (round((x - X0) / STEP), round((z - Z0) / STEP))

def world(ci, cj):
    return (X0 + ci * STEP, Z0 + cj * STEP)

NX = int((X1 - X0) / STEP) + 1
NZ = int((Z1 - Z0) / STEP) + 1

def blocked(x, z):
    for b in B:
        d, inside = rect_dist(x, z, b)
        if d < CLEAR:
            return True
    return False

BLOCK = [[blocked(*world(i, j)) for j in range(NZ)] for i in range(NX)]

def nearest_free(c):
    ci, cj = c
    if not BLOCK[ci][cj]:
        return c
    for r in range(1, 12):
        for di in range(-r, r + 1):
            for dj in range(-r, r + 1):
                i, j = ci + di, cj + dj
                if 0 <= i < NX and 0 <= j < NZ and not BLOCK[i][j]:
                    return (i, j)
    raise RuntimeError('no free cell')

def astar(a, b):
    a, b = nearest_free(cell(*a)), nearest_free(cell(*b))
    openq = [(0, a)]
    came = {}
    gscore = {a: 0}
    seen = set()
    while openq:
        _, cur = heapq.heappop(openq)
        if cur in seen:
            continue
        seen.add(cur)
        if cur == b:
            break
        ci, cj = cur
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                if di == 0 and dj == 0:
                    continue
                ni, nj = ci + di, cj + dj
                if not (0 <= ni < NX and 0 <= nj < NZ) or BLOCK[ni][nj]:
                    continue
                # 모서리 끼기 방지
                if di and dj and (BLOCK[ci + di][cj] or BLOCK[ci][cj + dj]):
                    continue
                ng = gscore[cur] + (1.4142 if di and dj else 1.0)
                if ng < gscore.get((ni, nj), 1e9):
                    gscore[(ni, nj)] = ng
                    came[(ni, nj)] = cur
                    h = math.hypot(ni - b[0], nj - b[1])
                    heapq.heappush(openq, (ng + h, (ni, nj)))
    if b not in came and b != a:
        return None
    path = [b]
    while path[-1] != a:
        path.append(came[path[-1]])
    path.reverse()
    return [world(*c) for c in path]

def los(a, b, clear=CLEAR - 0.1):
    n = max(2, int(math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2))
    for k in range(n + 1):
        t = k / n
        x, z = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
        for bb in B:
            if rect_dist(x, z, bb)[0] < clear:
                return False
    return True

def smooth(pts, keep=()):
    out = [pts[0]]
    i = 0
    while i < len(pts) - 1:
        j = len(pts) - 1
        while j > i + 1 and not los(pts[i], pts[j]):
            j -= 1
        out.append(pts[j])
        i = j
    # keep 지점(경유지)은 유지
    res = [pts[0]]
    for p in out[1:]:
        res.append(p)
    return res

def route(waypoints, name):
    """waypoints 사이를 A* 로 잇고, 각 구간을 단순화"""
    full = []
    for k in range(len(waypoints) - 1):
        seg = astar(waypoints[k], waypoints[k + 1])
        if seg is None:
            print('!! no route', name, k, waypoints[k], waypoints[k + 1])
            return None
        seg = smooth(seg)
        if full:
            seg = seg[1:]
        full += seg
    return full

ROUTES = {
  'west': [(-4.4, 6.6), (-7.9, 9.8), (-12.4, 9.7), (-14.6, 4.4), (-17.2, -2.4), (-17.8, -8.2), (-16.6, -13.4), (-14.9, -15.6)],
  'east': [(4.4, 6.6), (7.9, 9.8), (12.4, 9.7), (14.6, 4.4), (17.2, -2.4), (17.8, -8.2), (16.6, -13.4), (14.9, -15.6)],
  'north': [(0, 2.2), (0, 0.6)],
  'rear_w': [(-14.9, -15.6), (-13.2, -19.8), (-10.4, -22.6), (-8.6, -23.4)],
  'rear_m': [(-8.6, -23.4), (-4.0, -24.2), (1.0, -24.2), (5.6, -23.8), (8.2, -22.6)],
  'rear_e': [(8.2, -22.6), (11.4, -21.0), (13.6, -18.0), (14.9, -15.6)],
  'entry': [(0, 15.6), (0, 20.0)],
}

if __name__ == '__main__':
    out = {}
    for name, wps in ROUTES.items():
        r = route(wps, name)
        out[name] = r
        if r:
            print(name, len(r), [(round(x, 1), round(z, 1)) for x, z in r])
    with open('routes.json', 'w') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
