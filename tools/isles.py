"""Makes the fictional Tarrow Isles map: terrain, erosion, rivers, fields, towns, roads and airfields.
Usage: python3 isles.py OUT_DIR    World frame: x east, z south, metres, origin at the centre."""
import sys, json, math, os, heapq, numpy as np, numba as nb
from PIL import Image
from scipy.ndimage import gaussian_filter as gf, zoom, distance_transform_edt as edt, map_coordinates
from skimage.graph import route_through_array
OUT = sys.argv[1]; TMP = '/tmp/w'; S = 65536.; N = 2049; rng = np.random.default_rng(7)
os.makedirs(OUT + '/img', exist_ok=True); os.makedirs(OUT + '/bld', exist_ok=True)
# What the other maps change (see lands.py). These are the values of the Tarrow Isles.
CFG = dict(name='Tarrow Isles', isles=True, seed=3, drops=700000, river=6500, lakes=True, approach=(.028, 1e9), coast=.06, farmhouses=5200, trees=1., shape=None, water=None, ground=None, after=None,
    grass=[(98, 112, 58), (126, 124, 74)], north=(112, 110, 78), patch=(146, 134, 92), crops=[(184, 164, 102), (162, 142, 88), (92, 118, 58), (74, 100, 48), (124, 102, 74), (108, 128, 68), (142, 136, 80), (196, 184, 92)], cropmix=(.62, (116, 122, 74)), plot=(110, 170, 200, 320), farm=.3, farmtop=(230, 130), hedges=.3,
    wood=-.45, treeline=(1150, 850), woods=[(50, 66, 34), (38, 56, 38)], hedge=(52, 68, 36), alp=(700, 1300), alpc=(134, 128, 104), rock=(122, 114, 104), rocks=(.42, .72), snow=(1350, 1650), beach=(196, 180, 142), beachw=(75, 25), urban=(118, 118, 98), field=(108, 120, 66), road=(150, 144, 130), stream=(44, 70, 66), lake=(26, 58, 72), shoal=(66, 132, 128), deep=(14, 50, 74), deepw=900,
    blocks=[(88, 112, 54), (116, 112, 104), (126, 124, 120), (112, 114, 92), (104, 120, 68)], roofs=[(118, 100, 88), (134, 92, 70), (104, 102, 100), (128, 118, 104)], tops=[(150, 148, 142), (122, 120, 118), (168, 164, 156), (134, 122, 110)], tree=(44, 60, 30))
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

# ---- Airfields: code, name, centre x z, heading, length, width, elevation, side ----
FIELDS = [('TMRN', 'Merrin Air Base', -6000, 20800, 92, 3800, 60, 24, 'blue'), ('TPEL', 'Pellin International', 13500, 23200, 74, 3600, 60, 18, 'blue'),
          ('TASH', 'Ashmoor Field', -18500, 12800, 58, 2000, 45, 38, 'blue'), ('TSKL', 'Skerral Island', 2600, 900, 101, 2000, 45, 16, 'none'),
          ('VKOR', 'Korvane Air Base', 5200, -20600, 88, 3600, 60, 30, 'red'), ('VDRA', 'Dravik Field', -15500, -15800, 112, 2200, 45, 42, 'red'), ('VIST', 'Isterhold', 20500, -13800, 63, 1900, 45, 34, 'red')]
# Towns: x, z, radius, density, name
TOWNS = [(-10500, 14900, 1900, 1., 'Port Merrin'), (15800, 18000, 1700, .9, 'Pellin'), (-20800, 18600, 1000, .7, 'Ashmoor'), (3800, 15600, 900, .7, 'Cawdry'), (22800, 26000, 900, .6, 'Lowe'), (-1500, 26300, 800, .6, 'Tansley'), (-19500, 26500, 700, .5, 'Orrin'),
         (5700, 3300, 800, .8, 'Skerral'), (-12500, -900, 450, .5, 'Brack'), (17500, 2500, 500, .5, 'Hollin'),
         (9000, -14600, 1800, 1., 'Korvane'), (-10500, -14000, 1100, .8, 'Dravik'), (24000, -17500, 900, .7, 'Isterhold'), (-3800, -17200, 800, .6, 'Velm'), (14600, -21800, 700, .5, 'Tarn'), (-21500, -17500, 700, .5, 'Osk')]

def grid(n): v = np.linspace(-S / 2, S / 2, n, dtype=np.float32); return np.meshgrid(v, v)
def vnoise(X, Z, cell, seed):
    x, z = X / cell + 1000, Z / cell + 1000; i, j = np.floor(x).astype(np.int64), np.floor(z).astype(np.int64); a, b = x - i, z - j
    def H(i, j): k = (i * 374761393 + j * 668265263 + seed * 1274126177) & 0xffffffff; k = ((k ^ (k >> 13)) * 1274126177) & 0xffffffff; return ((k ^ (k >> 16)) & 0xffff).astype(np.float32) / 65535
    f = lambda t: t * t * t * (t * (t * 6 - 15) + 10)
    def G(i, j, u, v): t = H(i, j) * 2 * np.pi; return np.cos(t) * u + np.sin(t) * v
    p, q = f(a), f(b); return (((G(i, j, a, b) * (1 - p) + G(i + 1, j, a - 1, b) * p) * (1 - q) + (G(i, j + 1, a, b - 1) * (1 - p) + G(i + 1, j + 1, a - 1, b - 1) * p) * q) * .72 + .5).astype(np.float32)
def fbm(X, Z, cell, o, seed, g=.5): 
    t = 0; w = 0; a = 1.
    for k in range(o): t = t + a * vnoise(X * .8 + Z * .6 + k * 91, Z * .8 - X * .6 - k * 57, cell / 2 ** k, seed + k); X, Z = X * .8 + Z * .6, Z * .8 - X * .6; w += a; a *= g
    return t / w
def ridged(X, Z, cell, o, seed):
    t = 0; w = 0; a = 1.; pr = 1.
    for k in range(o): n = 1 - np.abs(2 * vnoise(X * .6 + Z * .8 + k * 77, Z * .6 - X * .8 + k * 31, cell / 2 ** k, seed + k) - 1) * 1.5; n = np.clip(n, 0, 1) ** 2; X, Z = X * .6 + Z * .8, Z * .6 - X * .8; t = t + a * n * pr; w += a; pr = np.clip(n * 1.6, 0, 1); a *= .5
    return t / w

@nb.njit(cache=True)
def erode(h, n, drops, seed):
    np.random.seed(seed); R = 3; bw = []; tot = 0.
    for dy in range(-R, R + 1):
        for dx in range(-R, R + 1):
            w = max(0., R - math.sqrt(dx * dx + dy * dy)); 
            if w > 0: bw.append((dy, dx, w)); tot += w
    for _ in range(drops):
        x = np.random.random() * (n - 3) + 1; y = np.random.random() * (n - 3) + 1; dx = dy = 0.; v = 1.; wa = 1.; sed = 0.
        for _s in range(90):
            i, j = int(x), int(y); u, w = x - i, y - j; a, b, c, d = h[j, i], h[j, i + 1], h[j + 1, i], h[j + 1, i + 1]
            if a <= 0: break
            gx = (b - a) * (1 - w) + (d - c) * w; gy = (c - a) * (1 - u) + (d - b) * u; dx = dx * .1 - gx * .9; dy = dy * .1 - gy * .9; l = math.sqrt(dx * dx + dy * dy)
            if l < 1e-6: break
            dx /= l; dy /= l; h0 = a * (1 - u) * (1 - w) + b * u * (1 - w) + c * (1 - u) * w + d * u * w; x += dx; y += dy
            if x < 1 or y < 1 or x >= n - 3 or y >= n - 3: break
            I, J = int(x), int(y); U, W = x - I, y - J; h1 = h[J, I] * (1 - U) * (1 - W) + h[J, I + 1] * U * (1 - W) + h[J + 1, I] * (1 - U) * W + h[J + 1, I + 1] * U * W; dh = h1 - h0
            cap = max(-dh, .15) * v * wa * 3.
            if sed > cap or dh > 0:
                q = min(dh, sed) if dh > 0 else (sed - cap) * .25; sed -= q; h[j, i] += q * (1 - u) * (1 - w); h[j, i + 1] += q * u * (1 - w); h[j + 1, i] += q * (1 - u) * w; h[j + 1, i + 1] += q * u * w
            else:
                q = min((cap - sed) * .28, -dh); sed += q
                for (ey, ex, ew) in bw:
                    p, r = j + ey, i + ex
                    if 0 <= p < n and 0 <= r < n: h[p, r] -= q * ew / tot
            v = math.sqrt(max(.01, v * v - dh * .12)); v = min(v, 6.); wa *= .985
@nb.njit(cache=True)
def flow(h, order, n):
    A = np.ones(n * n, np.float32); to = np.full(n * n, -1, np.int64)
    for k in order:
        j, i = k // n, k % n; best = 0.; t = -1
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                y, x = j + dy, i + dx
                if (dy or dx) and 0 <= y < n and 0 <= x < n:
                    s = (h[j, i] - h[y, x]) / math.sqrt(dx * dx + dy * dy)
                    if s > best: best = s; t = y * n + x
        to[k] = t
        if t >= 0: A[t] += A[k]
    return A, to
@nb.njit(cache=True)
def rivers(h, up, base, steps, K, talus, cell, soft=.12):
    # Land that rises while rivers cut into it: gives branching valleys that all lead down to the base, which stays where it is
    n = h.shape[0]; h = h.copy(); to = np.zeros(n * n, np.int64); A = np.ones(n * n, np.float32)
    for _ in range(steps):
        done = base.copy(); out = base.copy(); w = h.copy(); heap = [(h[0, 0], 0)]; heap.pop(); order = np.zeros(n * n, np.int64); m = 0
        for j in range(n):
            for i in range(n):
                if base[j, i]:
                    e = False
                    for y, x in ((j - 1, i), (j + 1, i), (j, i - 1), (j, i + 1)):
                        if 0 <= y < n and 0 <= x < n and not base[y, x]: e = True
                    if e: heap.append((h[j, i], j * n + i))
        heapq.heapify(heap)
        while len(heap):
            v, k = heapq.heappop(heap); j, i = k // n, k % n
            if not base[j, i]:
                order[m] = k; m += 1; w[j, i] = v; best = -1e9 # down the steepest way among the places that already drain
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        y, x = j + dy, i + dx
                        if (dy or dx) and 0 <= y < n and 0 <= x < n and out[y, x]:
                            s = (v - w[y, x]) / (1.4142 if dy and dx else 1.) + 1e-4 * ((k * 7919 + dy * 31 + dx * 17) % 97)
                            if s > best: best = s; to[k] = y * n + x
            out[j, i] = True
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    y, x = j + dy, i + dx
                    if 0 <= y < n and 0 <= x < n and not done[y, x]: done[y, x] = True; heapq.heappush(heap, (max(v, h[y, x]), y * n + x))
        A[:] = 1
        for q in range(m - 1, -1, -1): A[to[order[q]]] += A[order[q]]
        for q in range(m):
            k = order[q]; r = to[k]; j, i, y, x = k // n, k % n, r // n, r % n; L = cell * (1.4142 if j != y and i != x else 1.); F = K * math.sqrt(A[k]) / L; h[j, i] = min((h[j, i] + up[j, i] + F * h[y, x]) / (1 + F), h[y, x] + talus * L)
        w[:] = h
        for j in range(1, n - 1):
            for i in range(1, n - 1):
                if not base[j, i]: h[j, i] += soft * ((w[j - 1, i] + w[j + 1, i] + w[j, i - 1] + w[j, i + 1]) * .25 - w[j, i])
    return h, A.reshape(n, n)
def fill(h):  # raise pits so that water always finds a way out
    from skimage.morphology import reconstruction
    s = h.copy(); s[1:-1, 1:-1] = np.where(h[1:-1, 1:-1] <= 0, h[1:-1, 1:-1], h.max()); f = reconstruction(s, h, method='erosion'); return f

def shape(X, Z):
    wx = (fbm(X, Z, 8000, 7, 11, .58) - .5) * 15000; wz = (fbm(X, Z, 8000, 7, 23, .58) - .5) * 15000; x, z = X + wx, Z + wz
    E = np.full(X.shape, -1., np.float32)
    # land masses: centre, radii, rotation; the south is low and green, the north is steep
    for cx, cz, rx, rz, a in [(-9000, 20500, 21000, 9000, .05), (13500, 22800, 15500, 7600, -.12), (-23500, 18500, 7500, 9500, .3), (2500, 1700, 5400, 3300, .15), (-13000, -900, 2300, 1500, .5), (18200, 2300, 3000, 1800, -.4), (-5200, 5600, 1300, 800, 0), (10500, -3600, 1200, 900, .3), (-20500, 3600, 1500, 1000, .8),
                              (-9500, 3300, 700, 500, 0), (12800, 5600, 900, 500, .6), (24500, -3500, 1100, 700, 1), (-2500, -5800, 900, 600, .5), (-27000, -4500, 900, 1300, 0),
                              (3500, -20800, 21000, 8600, .04), (-18500, -18800, 11500, 7600, -.2), (22300, -17600, 9000, 8200, .3), (-4000, -26000, 17000, 5000, 0)]:
        c, s = math.cos(a), math.sin(a); u, v = ((x - cx) * c + (z - cz) * s) / rx, ((z - cz) * c - (x - cx) * s) / rz; E = np.maximum(E, 1 - np.sqrt(u * u + v * v))
    edge = np.minimum(S / 2 - np.abs(X), S / 2 - np.abs(Z)); E = np.minimum(E, (edge - 2600) / 9000 + (fbm(X, Z, 5000, 4, 5) - .5) * .3); land = sm(0., .16, E)
    for cx, cz, r in [(1500, 13500, 2600), (-14500, -12200, 2400), (15500, -13500, 2800), (8000, 29000, 2500)]: E = E - .5 * np.exp(-((x - cx) ** 2 + (z - cz) ** 2) / r ** 2) # bays
    for f in FIELDS: E = np.maximum(E, .3 - np.hypot(X - f[2], Z - f[3]) / (f[5] * .5 + 900) * .3 + .1)
    land = sm(0., .16, E)
    B = lambda cx, cz, rx, rz, a=0.: (lambda c, s: np.exp(-(((X - cx) * c + (Z - cz) * s) / rx) ** 2 - (((Z - cz) * c - (X - cx) * s) / rz) ** 2))(math.cos(a), math.sin(a))
    mt = 1.0 * B(-1500, -26500, 13000, 3300, .05) + .95 * B(-24000, -23000, 5000, 4200) + .8 * B(20500, -22500, 6500, 3800, .3) + .55 * B(-4500, -21500, 2600, 3200) + .75 * B(-25500, 21000, 3600, 6500, .2) + .4 * B(5000, 25500, 5200, 2300) + .42 * B(24500, 21000, 2600, 3500) + .26 * B(2200, 3000, 2000, 1000) + .4 * B(-13000, -900, 1300, 800) + .4 * B(18200, 2300, 1500, 900) + .5 * B(-5200, 5600, 700, 500) + .5 * B(10500, -3600, 700, 500) + .5 * B(-20500, 3600, 800, 600) + .3 * B(-15500, 24500, 4000, 2200)
    mt = np.clip(mt * (.75 + .5 * fbm(X, Z, 7000, 4, 31)), 0, 1.1); R = ridged(X + wx * .2, Z + wz * .2, 5200, 7, 41); hills = fbm(X + wx * .2, Z, 3400, 6, 61)
    h = land * (7 + 95 * sm(.35, .8, hills) * (.35 + E) + 26 * sm(.05, .5, E)) + land * mt * (260 + 2150 * R * (.45 + .7 * mt)) + (fbm(X, Z, 420, 4, 71) - .5) * 12 * land
    h = np.where(E > 0, np.maximum(h, .5), E * 120).astype(np.float32)
    return h, hills
def settle(X, Z, h):  # the other maps give no height for an airfield: it takes that of the land it stands on
    if CFG['isles']: return
    for i, f in enumerate(FIELDS): a = math.radians(f[4]); t = np.linspace(-.6, .6, 25) * f[5]; y = map_coordinates(h, [(f[3] - math.cos(a) * t + S / 2) / 32, (f[2] + math.sin(a) * t + S / 2) / 32], order=1); FIELDS[i] = (*f[:7], round(max(float(np.median(y)), 4.5)), f[8])
def terrain():
    X, Z = grid(N); h, hills = (CFG['shape'] or shape)(X, Z); settle(X, Z, h)
    for code, name, cx, cz, hd, L, w, el, side in FIELDS:
        d = (math.sin(math.radians(hd)), -math.cos(math.radians(hd))); ap = np.abs((X - cx) * d[0] + (Z - cz) * d[1]) - L / 2; lat = np.abs((X - cx) * d[1] - (Z - cz) * d[0]); lim = el + np.maximum(ap - 300, 0) * CFG['approach'][0] + np.maximum(ap - CFG['approach'][1], 0) * .45 + (np.maximum(lat - 500 - ap.clip(0) * .1, 0) * .012) ** 2 * 4 * (.6 + .8 * hills) + 25 * hills
        q = 60.; h = np.where(h > 1, np.maximum(-q * np.logaddexp(-h / q, -np.maximum(lim, 4) / q), np.minimum(h, 1.)), h) # soft minimum
    h = np.where(h > 3400, 3400 + 600 * np.tanh((h - 3400) / 600), h).astype(np.float32); g = h.copy(); erode(g, N, CFG['drops'], CFG['seed']); h = np.where(h > 0, np.maximum(g, .4), h); h = np.where(h > 0, .75 * h + .25 * gf(h, .8), h)
    # rivers follow the largest streams
    f = fill(h.astype(np.float64)); f += np.linspace(0, 1e-4, N * N).reshape(N, N); order = np.argsort(-f.ravel()).astype(np.int64); A, to = flow(f, order, N); A = A.reshape(N, N); sea = h <= 0
    gy, gx = np.gradient(gf(h, 2)); sl = np.hypot(gx, gy) / (S / (N - 1)); rv = np.clip((np.log(A) - math.log(CFG['river'])) / 2.6, 0, 1) * (~sea) * (sl < .3); lake = ((f - h) > 3.5) & ~sea & bool(CFG['lakes'])
    from skimage.measure import label, regionprops
    lb = label(lake); keep = np.zeros(lb.max() + 1, bool)
    for p in regionprops(lb): keep[p.label] = p.area > 60
    if CFG['lakes'] is not True and CFG['lakes']: # so many lakes of a fitting size, away from towns and airfields. Other hollows become level ground
        n_, top = CFG['lakes']; ps = sorted((p for p in regionprops(lb) if p.area > 60), key=lambda p: -p.area); keep[:] = False; k = 0
        for p in ps:
            z_, x_ = (p.centroid[0] * 32 - S / 2, p.centroid[1] * 32 - S / 2); r_ = math.sqrt(p.area / 3.14) * 32
            if k < n_ and p.area < top and all(math.hypot(t[0] - x_, t[1] - z_) > r_ * 1.5 + t[2] for t in TOWNS) and all(math.hypot(t[2] - x_, t[3] - z_) > r_ * 1.5 + t[5] * .5 + 900 for t in FIELDS): keep[p.label] = True; k += 1
    lake = keep[lb]; h = np.where(lake, f, h if CFG['lakes'] is True else np.maximum(h, f - 2.5)).astype(np.float32)
    # airfields sit on level ground
    keepout = np.zeros(h.shape, np.float32); settle(X, Z, h)
    for code, name, cx, cz, hd, L, w, el, side in FIELDS:
        d = np.array([math.sin(math.radians(hd)), -math.cos(math.radians(hd))]); t = np.clip((X - cx) * d[0] + (Z - cz) * d[1], -L / 2, L / 2); D = np.hypot(X - cx - t * d[0], Z - cz - t * d[1])
        big = w > 50; k = sm(1900 if big else 1000, 750 if big else 420, D); h = h * (1 - k) + el * k
        keepout = np.maximum(keepout, k)
    lake &= keepout < .05; rv = rv * (keepout < .3); sea = h <= 0; dl = edt(~sea) * 32 if sea.any() else np.full(h.shape, 1e6, np.float32); h = np.where(sea, 0, np.where(keepout > .3, h, np.minimum(h, 1.2 + dl * .05 + np.maximum(0, dl - 60) ** 1.35 * CFG['coast']))); h = np.maximum(h, 0)
    if CFG.get('clear'):  # nothing sticks out into the glide path of a runway (freeOf in js/main.js asks for the same)
        for code, name, cx, cz, hd, L, w, el, side in FIELDS:
            d = (math.sin(math.radians(hd)), -math.cos(math.radians(hd))); ap = np.abs((X - cx) * d[0] + (Z - cz) * d[1]) - L / 2; lat = np.abs((X - cx) * d[1] - (Z - cz) * d[0]); p = ap.clip(0)
            lim = el + np.maximum(1.5, (p + 300) * .0524 - 43 - np.minimum(35, p * .01)) + (np.maximum(lat - 260 - p * .06, 0)) * .3 + np.maximum(p - 14500, 0) * .5; h = np.where(sea | lake | (keepout > .9), h, np.minimum(h, np.maximum(lim, .6))).astype(np.float32)
    np.savez(TMP + '/t.npz', h=h.astype(np.float32), rv=rv.astype(np.float32), lake=lake, keep=keepout, sea=sea, el=np.array([f[7] for f in FIELDS])); print('land', 1 - sea.mean(), 'max', h.max(), 'lakes', lake.sum())
    q = np.round((h + 10) * 16).astype(np.uint16); a = np.zeros(q.shape + (3,), np.uint8); a[..., 0] = q >> 8; a[..., 1] = q & 255; Image.fromarray(a).save(OUT + '/height.png')
    gy, gx = np.gradient(h, 32.); l = np.clip(.55 - gx * .5 + gy * .5, 0, 1); p = np.stack([l * (90 + h * .06), l * (120 + h * .04), l * (60 + h * .07)], 2); p[sea] = (30, 60, 90); p[lake] = (60, 120, 180); p[rv > .1] = (60, 120, 200); im = Image.fromarray(np.clip(p, 0, 255).astype(np.uint8)); 
    from PIL import ImageDraw
    d = ImageDraw.Draw(im); c = lambda v: (v + S / 2) / 32
    for f_ in FIELDS: a = math.radians(f_[4]); q = f_[5] / 2; d.line([c(f_[2] - math.sin(a) * q), c(f_[3] + math.cos(a) * q), c(f_[2] + math.sin(a) * q), c(f_[3] - math.cos(a) * q)], (255, 0, 0), 5)
    for t in TOWNS: r = t[2] / 32; d.ellipse([c(t[0]) - r, c(t[1]) - r, c(t[0]) + r, c(t[1]) + r], outline=(255, 255, 0))
    im.resize((1200, 1200)).save(TMP + '/prev.png')

M = 8192; PX = S / M; TILE = None
def tilenoise():  # wrapped noise tiles, cheap to sample at any scale
    global TILE
    if TILE is None: r = np.random.default_rng(3); TILE = []; [TILE.append((lambda g: ((g - g.mean()) / g.std()).astype(np.float32))(gf(r.standard_normal((1024, 1024)), s, mode='wrap'))) for s in (1, 3)]
    return TILE
def tn(X, Z, scale, k=1, o=0): return map_coordinates(tilenoise()[k], [((Z / scale) + 37.3 * o) % 1024, ((X / scale) + 91.7 * o) % 1024], order=1, mode='wrap')
def th(*a):  # integer hash to 0..1
    k = 17
    for i, v in enumerate(a): k = (k * 374761393 + v.astype(np.int64) * (668265263 + i * 2246822519)) & 0xffffffff
    k = ((k ^ (k >> 13)) * 1274126177) & 0xffffffff; return ((k ^ (k >> 16)) & 0xffff) / 65535.

def isles_sites(group, put):
    group('red', 900, -100, ['tank', 'tank', 'aa', 'tank', 'truck', 'tank', 'truck', 'aa', 'tank'], 120, 150); group('red', 4700, 1900, ['tank', 'gun', 'aa', 'gun', 'truck'], 110, 180)
    group('red', 6200, -13600, ['fuel', 'fuel', 'depot', 'fuel', 'aa', 'depot', 'sam', 'depot'], 150, 90); group('red', -7800, -11800, ['bunker', 'gun', 'gun', 'aa', 'gun', 'bunker'], 150, 180); group('red', 15800, -9400, ['radar', 'aa', 'sam', 'truck', 'depot'], 130, 180); group('red', -17800, -12500, ['tank', 'truck', 'tank', 'tank', 'aa', 'truck'], 110, 160)
    group('red', 5200, -19800, ['aa', 'aa', 'sam', 'fuel'], 420, 90); group('red', -15300, -15300, ['aa', 'aa'], 400, 90); put('radar', 'red', 11000, -3700)
    for i, (k, x, z) in enumerate([('destroyer', 9500, -8300), ('cargo', 8200, -8900), ('cargo', 10800, -9000), ('destroyer', -3500, -8800), ('cargo', -5000, -9400), ('cargo', -2200, -9600)]): put(k, 'red', x, z, 265 if i < 3 else 95, True)
    group('blue', -5600, 20000, ['aa', 'aa', 'fuel'], 420, 0); group('blue', -18200, 13700, ['aa', 'aa'], 300, 0); group('blue', 14000, 22300, ['aa', 'aa'], 400, 0); put('destroyer', 'blue', -9000, 8800, 80, True); put('destroyer', 'blue', 7500, 9200, 280, True); group('blue', 3400, 2700, ['tank', 'tank', 'aa', 'tank', 'truck'], 110, 330)
def layout():
    T = np.load(TMP + '/t.npz'); FIELDS[:] = [(*f[:7], float(e) if e % 1 else int(e), f[8]) for f, e in zip(FIELDS, T['el'])]; h, sea, lake, rv, keep = T['h'], T['sea'], T['lake'], T['rv'], T['keep']; wat = sea | lake; r = np.random.default_rng(5)
    H = lambda x, z: map_coordinates(h, [[(z + S / 2) / 32], [(x + S / 2) / 32]], order=1)[0]
    gy, gx = np.gradient(gf(h, 1), 32.); sl = np.hypot(gx, gy); at = lambda a, x, z: a[int(np.clip((z + S / 2) / 32, 0, N - 1)), int(np.clip((x + S / 2) / 32, 0, N - 1))]
    # airfield pavement
    rw = []; taxi = []; apron = []; ex = []; ap = {}
    for code, name, cx, cz, hd, L, w, el, side in FIELDS:
        a = math.radians(hd); d = (math.sin(a), -math.cos(a)); n = (math.cos(a), math.sin(a)); P = lambda t, s: (round(cx + d[0] * t + n[0] * s, 1), round(cz + d[1] * t + n[1] * s, 1)); big = w > 50; sd = 1 if side != 'red' else -1; off = sd * (210 if big else 130)
        num = lambda v: '%02d' % (round(((v - 13) % 360) / 10) or 36); q = L / 2; ap[code] = dict(name=name, x=cx, z=cz, side=side)
        rw.append(dict(ap=code, w=w, surf='ASP', a=P(-q, 0), b=P(q, 0), na=num(hd), nb=num(hd + 180), ea=el, eb=el, da=0, db=0)); fl = [0, 1 if big else 0]; J = lambda *p: sum((list(P(*k)) for k in p), [])
        taxi.append(fl + J((-q + 25, off), (q - 25, off))); xs = [-q + 25, -q * .45, 0, q * .45, q - 25] if big else [-q + 25, 0, q - 25]
        for x in xs: taxi.append(fl + J((x, 0), (x, off)))
        A, B = (420, 230) if big else (190, 120); o = off + sd * 20; apron.append(J((-A, o), (A, o), (A, o + sd * B), (-A, o + sd * B)))
        hw, hl, hh = (62, 50, 17) if big else (36, 30, 10)
        for x in np.arange(-A + hw * .7, A - hw * .5, hw * 1.35): y = o + sd * (B + 6); ex.append([hh] + J((x - hw / 2, y), (x + hw / 2, y), (x + hw / 2, y + sd * hl), (x - hw / 2, y + sd * hl)))
        x = A + 50; y = o + sd * 60; ex.append([26 if big else 15] + J((x, y), (x + 9, y), (x + 9, y + sd * 9), (x, y + sd * 9))); ex.append([7] + J((x + 14, y - 5), (x + 60, y - 5), (x + 60, y + sd * 22), (x + 14, y + sd * 22)))
    # roads along gentle ground
    g = 512; hh_ = h[:2048:4, :2048:4]; cost = 1 + 60 * np.clip(sl[:2048:4, :2048:4], 0, 1) + 400 * (wat[:2048:4, :2048:4]) + 60 * (keep[:2048:4, :2048:4] > .97) + 30 * (rv[:2048:4, :2048:4] > .3); ix = lambda x, z: (int(np.clip((z + S / 2) / 128, 0, g - 1)), int(np.clip((x + S / 2) / 128, 0, g - 1))); pts = [(t[0], t[1]) for t in TOWNS] + [(f[2] + 700, f[3] + (500 if f[8] != 'red' else -500)) for f in FIELDS]; roads = []
    grp = [[i for i, p in enumerate(pts) if p[1] > 9000], [i for i, p in enumerate(pts) if p[1] < -9000], [7, len(TOWNS) + 3]]
    if not CFG['isles']: from skimage.measure import label; lb = label(~sea); c_ = [at(lb, *p) for p in pts]; grp = [[i for i, q in enumerate(c_) if q == k] for k in sorted(set(c_)) if k]
    for G_ in grp:
        E = sorted((math.dist(pts[a], pts[b]), a, b) for a in G_ for b in G_ if a < b); par = {i: i for i in G_}
        def fnd(i):
            while par[i] != i: i = par[i]
            return i
        for L, a, b in E:
            if fnd(a) != fnd(b) or L < 9500 and r.random() < .35:
                par[fnd(a)] = fnd(b); path, _ = route_through_array(cost, ix(*pts[a]), ix(*pts[b]), geometric=True); q = np.array(path, float)[:, ::-1] * 128 + 64 - S / 2
                if len(q) > 6: q = np.stack([gf(np.repeat(q[:, k], 4), 5, mode='nearest') for k in (0, 1)], 1)
                roads.append(q)
    # towns: a grid of streets bent by the land, blocks that differ by district, and buildings that stand along the streets
    big = []; small = []; streets = []; trees = []; blocks = []; urb = np.zeros((2048, 2048), np.float32); q_ = r; r = np.random.default_rng(12)
    ok = lambda x, z, s=.16: abs(x) < S / 2 - 200 and abs(z) < S / 2 - 200 and not at(wat, x, z) and at(sl, x, z) < s and at(h, x, z) > 1.5 and at(keep, x, z) < .6 and at(rv, x, z) < .25
    rd = np.concatenate(roads); wv = lambda x, z, k: math.sin(x / 610 + k * 1.7) + .6 * math.sin(z / 370 + k * 2.9 + x / 900) + .4 * math.sin(x / 210 - z / 260 + k)
    free = {} # trees and houses keep off each other: a 6 m grid of what is taken
    def take(x, z, R): 
        for i in range(int((x - R) // 6), int((x + R) // 6) + 1):
            for j in range(int((z - R) // 6), int((z + R) // 6) + 1): free[i, j] = 1
    isfree = lambda x, z: (int(x // 6), int(z // 6)) not in free
    def tree(x, z, sz): 
        if ok(x, z, .25) and isfree(x, z) and (CFG['trees'] >= 1 or r.random() < CFG['trees']): trees.append((x, z, sz)); free[int(x // 6), int(z // 6)] = 1
    for tx, tz, R, dens, nm in TOWNS:
        a = r.random() * 1.5; ca, sa = math.cos(a), math.sin(a); city = R > 1500; bu, bv = 96, 150; n_ = int(R * 1.25 / bu) + 2; m_ = int(R * 1.25 / bv) + 2; fac = r.random() * 6.28; dw = 85 if city else 45; cut = {}
        W = lambda u, v: (lambda x, z: (x + dw * wv(x, z, 1), z + dw * wv(z, x, 5)))(tx + u * ca - v * sa, tz + u * sa + v * ca)
        us = np.cumsum(np.r_[-n_ * bu, r.choice([72, 88, 96, 110, 130], 2 * n_)]); vs = np.cumsum(np.r_[-m_ * bv, r.choice([110, 140, 165, 190], 2 * m_)]); edge = lambda i, j: R * (.86 + .22 * math.sin(3 * math.atan2(vs[j], us[i]) + a * 9) + .12 * math.sin(7 * math.atan2(vs[j], us[i]) + a * 5))
        inn = {(i, j) for i in range(2 * n_) for j in range(2 * m_) if math.hypot(us[i] + bu / 2, vs[j] + bv / 2) < edge(i, j) and all(ok(*W(us[i + p], vs[j + q])) for p in (0, 1) for q in (0, 1))}
        for i, j in sorted(inn):
            C = np.array([W(us[i], vs[j]), W(us[i + 1], vs[j]), W(us[i + 1], vs[j + 1]), W(us[i], vs[j + 1])]); c = C.mean(0); u, v = (us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2; d = math.hypot(u, v) / R; an = abs((math.atan2(v, u) - fac + 3.14159) % 6.28318 - 3.14159)
            for (p, q) in (((0, 0), (1, 0)), ((0, 0), (0, 1)), ((1, 0), (1, 1)), ((0, 1), (1, 1))):
                k = (i + p[0], j + p[1], i + q[0], j + q[1])
                if k not in cut: cut[k] = 1; main = (p[0] == q[0] and (k[0] - n_) % 5 == 0) or (p[1] == q[1] and (k[1] - m_) % 4 == 0); P = [W(us[k[0]] + (us[k[2]] - us[k[0]]) * t / 4, vs[k[1]] + (vs[k[3]] - vs[k[1]]) * t / 4) for t in range(5)]; streets.append((15. if main and d < .75 else 11. if main else 7.5, P))
            urb[int((c[1] + S / 2) / 32), int((c[0] + S / 2) / 32)] += 1.
            x = r.random(); kind = 'park' if x < (.05 if d > .15 else .10) and R > 500 else 'factory' if an < .5 and .35 < d and R > 1000 else 'centre' if d < (.17 if city else .10) * dens ** .5 + .03 * x else 'flats' if d < (.46 if city else .26) * dens and x < .93 else 'homes'
            blocks.append((kind, C))
            if kind == 'park':
                for _ in range(70): k = r.random(2); t = C[0] + (C[1] - C[0]) * k[0] + (C[3] - C[0]) * k[1]; tree(*t, 9 + 7 * r.random())
                continue
            if kind == 'factory':
                L = max(math.dist(C[0], C[1]) - 34, 24); D = max(math.dist(C[0], C[3]) - 34, 30); ra = math.atan2(*(C[1] - C[0])[::-1]); n = r.integers(1, 4)
                for k in range(n): t = C[0] + (C[1] - C[0]) * .5 + (C[3] - C[0]) * (k + .5) / n; w_, l_ = L * (.6 + .4 * r.random()), D / n * .72; big.append((*t, w_, l_, ra, 8 + 7 * r.random())); take(*t, max(w_, l_) * .5)
                continue
            # the four sides of the block: a row of plots each, front doors to the street
            for e in range(4):
                A_, B_ = C[e], C[(e + 1) % 4]; L = math.dist(A_, B_); t_ = (B_ - A_) / L; nn = np.array([-t_[1], t_[0]]); nn = nn if (c - A_) @ nn > 0 else -nn; ra = math.atan2(t_[1], t_[0])
                if kind == 'homes':
                    if e % 2 == 0 and L < 100: 
                        for s_ in np.arange(16, L - 14, 15): tree(*(A_ + t_ * s_ + nn * 7), 6 + 4 * r.random())
                        continue
                    s_ = 24.; gap = 17 + 13 * d
                    while s_ < L - 22:
                        w_ = 8 + 5 * r.random(); l_ = 9 + 6 * r.random(); st = 13 + 5 * r.random() + l_ / 2; q = A_ + t_ * s_ + nn * st
                        if r.random() < .97 - .22 * d and isfree(*q): small.append((*q, w_, l_, ra + (math.pi / 2 if r.random() < .35 else 0) + r.normal() * .03, 6 + 3.5 * r.random())); take(*q, max(w_, l_) * .55)
                        if r.random() < .35: q2 = A_ + t_ * (s_ + 5) + nn * (st + 15 + 6 * r.random()); isfree(*q2) and (small.append((*q2, 3.5 + 2 * r.random(), 5 + 2 * r.random(), ra, 3.2)), take(*q2, 3))
                        if r.random() < .5: tree(*(A_ + t_ * (s_ + gap / 2) + nn * 8.5), 6 + 4 * r.random())
                        for _ in range(3): tree(*(A_ + t_ * (s_ + r.normal() * 8) + nn * (st + 9 + 22 * r.random())), 5 + 6 * r.random())
                        s_ += gap * (.85 + .3 * r.random())
                elif kind == 'flats':
                    dp = 12 + 3 * r.random(); s_ = 9. if e % 2 else 9. + dp + 2; end = L - s_
                    while s_ < end - 9:
                        w_ = min(15 + 18 * r.random(), end - s_); hh = 9 + 3.2 * int(r.random() * (4.5 if city else 2.5) + (1 - d) * 1.5); q = A_ + t_ * (s_ + w_ / 2) + nn * (9 + dp / 2)
                        if r.random() < .9 and isfree(*q): big.append((*q, w_ - .4, dp, ra, hh)); take(*q, dp * .5)
                        elif r.random() < .6: tree(*q, 8)
                        s_ += w_ + (0 if r.random() < .7 else 6)
                    for s_ in np.arange(10, L - 8, 14): r.random() < .5 and tree(*(A_ + t_ * s_ + nn * 5.2), 6 + 2 * r.random())
            if kind == 'flats':
                for _ in range(8): k = .3 + .4 * r.random(2); tree(*(C[0] + (C[1] - C[0]) * k[0] + (C[3] - C[0]) * k[1]), 7 + 5 * r.random())
            if kind == 'centre':
                e0, e1 = C[1] - C[0], C[3] - C[0]; ra = math.atan2(e0[1], e0[0]); L, D = np.hypot(*e0) - 26, np.hypot(*e1) - 26; n = 1 if r.random() < .25 else 2; m = 2 if D > 95 else 1; top = 85 if city else 26
                for p in range(n):
                    for q in range(m): t = C[0] + e0 * ((p + .5) / n * .82 + .09) + e1 * ((q + .5) / m * .84 + .08); hh = (14 + top * r.random() ** 1.7 * (1.25 - d * 3 if city else 1)); big.append((*t, max(L / n - 5, 12), max(D / m - 6, 12), ra, max(hh, 11))); take(*t, 14)
                for e in range(4):
                    A_, B_ = C[e], C[(e + 1) % 4]; L = math.dist(A_, B_); t_ = (B_ - A_) / L; nn = np.array([-t_[1], t_[0]]); nn = nn if (c - A_) @ nn > 0 else -nn
                    for s_ in np.arange(12, L - 10, 12): r.random() < .6 and tree(*(A_ + t_ * s_ + nn * 9.5), 6 + 2 * r.random())
    r = q_
    for _ in range(CFG['farmhouses']):  # farms, mostly near roads
        q = rd[r.integers(len(rd))]; s_ = 60 + abs(r.normal()) * 900; b = r.random() * 6.28; x, z = q[0] + math.cos(b) * s_, q[1] + math.sin(b) * s_
        if ok(x, z, .12) and at(h, x, z) < 320:
            a = r.random() * 3
            if not isfree(x, z) or any(math.dist((x, z), t[:2]) < t[2] * 1.05 for t in TOWNS): continue
            small.append((x, z, 10, 13, a, 6.5)); take(x, z, 8); [tree(x + r.normal() * 26, z + r.normal() * 26, 8 + 6 * r.random()) for _ in range(5)]
            if r.random() < .6: small.append((x + 26 * math.cos(a), z + 26 * math.sin(a), 11, 24, a, 7))
    # military sites: kind, side, x, z, heading
    sites = []
    def put(kind, side, x, z, hd=0, water=False):
        for k in range(400):
            q = 14 * math.sqrt(k) * 3; b = k * 2.4; X, Z_ = x + q * math.cos(b), z + q * math.sin(b)
            if (at(sea, X, Z_) if water else (not at(wat, X, Z_) and at(sl, X, Z_) < .14 and at(rv, X, Z_) < .15 and at(h, X, Z_) > 2 and all(math.dist((X, Z_), s[2:4]) > 45 for s in sites))): sites.append([kind, side, round(X, 1), round(Z_, 1), hd]); return
    def group(side, x, z, kinds, sp=130, hd=0):
        for i, k in enumerate(kinds): c = math.ceil(math.sqrt(len(kinds))); put(k, side, x + (i % c - c / 2) * sp + r.normal() * 22, z + (i // c - c / 2) * sp + r.normal() * 22, hd + round(r.normal() * 14))
    if CFG['isles']: isles_sites(group, put)
    keepf = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../assets/isles/world.json') # sites were balanced in play, so they stay where they are
    if CFG['isles'] and os.path.exists(keepf): sites = json.load(open(keepf))['sites']
    print('trees', len(trees), 'streets', len(streets), 'big', len(big), 'small', len(small), 'roads', len(roads), 'sites', len(sites))
    def pack(raw, name): b = np.frombuffer(np.uint32(len(raw)).tobytes() + raw, np.uint8); w = max(16, int(math.ceil(math.sqrt(len(b) / 3)))); k = int(math.ceil(len(b) / 3 / w)); a = np.zeros(w * k * 3, np.uint8); a[:len(b)] = b; Image.fromarray(a.reshape(k, w, 3)).save(name)
    # roads: count, then width in decimetres, number of points and the points themselves. Trees: x, z, height.
    q16 = lambda v: np.clip((np.asarray(v, float) + S / 2) / S * 65535, 0, 65535).astype(np.uint16); R_ = [(9., p) for p in roads] + streets; pack(np.uint32(len(R_)).tobytes() + b''.join(np.uint16([int(w * 10), len(p)]).tobytes() + q16(p).tobytes() for w, p in R_), OUT + '/bld/roads.png')
    t_ = np.array(trees); D = np.zeros(len(t_), dtype=[('x', '<u2'), ('z', '<u2'), ('s', '<u2')]); D['x'], D['z'], D['s'] = q16(t_[:, 0]), q16(t_[:, 1]), t_[:, 2] * 100; pack(D.tobytes(), OUT + '/bld/trees.png')
    b = np.array([v for v in big if ok(v[0], v[1], .2)]); a = np.c_[(b[:, :2] + S / 2) / S * 65535, b[:, 2] * 10, b[:, 3] * 10, (b[:, 4] % math.pi) / math.pi * 65535, b[:, 5] * 10]; pack(np.clip(a, 0, 65535).astype(np.uint16).tobytes(), OUT + '/bld/big.png')
    c = np.array([v for v in small if ok(v[0], v[1], .2)]); cell = S / 16; ij = np.floor((c[:, :2] + S / 2) / cell).astype(int); D = np.zeros(len(c), dtype=[('x', '<u2'), ('z', '<u2'), ('w', 'u1'), ('l', 'u1'), ('r', 'u1'), ('h', 'u1')]); f = ((c[:, :2] + S / 2) / cell - ij) * 65535; D['x'], D['z'] = np.clip(f, 0, 65535).T; D['w'] = c[:, 2] * 2; D['l'] = c[:, 3] * 2; D['r'] = (c[:, 4] % math.pi) / math.pi * 255; D['h'] = c[:, 5] * 4; cells = []
    for y in range(16):
        row = []
        for x in range(16): q = (ij[:, 0] == x) & (ij[:, 1] == y); t = r.permutation(D[q]).tobytes() if q.any() else b''; row.append(t); t and cells.append(f'{x}_{y}')
        if any(row): pack(np.array([len(t) // 8 for t in row], np.uint32).tobytes() + b''.join(row), f'{OUT}/bld/r{y}.png')
    json.dump(dict(size=S, name=CFG['name'], airports=ap, runways=rw, taxi=taxi, apron=apron, ex=ex, cells=cells, sites=sites, towns=[[t[4], t[0], t[1]] for t in TOWNS]), open(OUT + '/world.json', 'w'), separators=(',', ':'))
    np.savez(TMP + '/l.npz', roads=np.array([len(q) for q in roads]), rp=rd, sw=np.array([w for w, _ in streets], np.float32), st=np.array([p for _, p in streets], np.float32), bk=np.array([['park', 'factory', 'centre', 'flats', 'homes'].index(k) for k, _ in blocks]), bc=np.array([c for _, c in blocks], np.float32), big=b, small=c, tr=np.array(trees, np.float32), urb=np.clip(gf(urb, 1.6) * 5.5, 0, 1))

def strip(k):
    from PIL import ImageDraw
    G = CFG; n = 1024; T = np.load(TMP + '/t.npz'); Lz = np.load(TMP + '/l.npz'); v = (np.arange(M) + .5) * PX - S / 2; X, Z = np.meshgrid(v, v[k * n:(k + 1) * n]); X = X.astype(np.float32); Z = Z.astype(np.float32); co = [(Z + S / 2) / 32, (X + S / 2) / 32]; up = lambda a, o=1: map_coordinates(a.astype(np.float32), co, order=o, mode='nearest', prefilter=o > 1)
    f1 = tn(X, Z, 9, 0); f2 = tn(X, Z, 31, 1, 1); f3 = tn(X, Z, 120, 1, 2); f4 = tn(X, Z, 420, 1, 3); f5 = tn(X, Z, 60, 1, 4)
    sea, lake = T['sea'], T['lake']; sd = lambda m: (edt(~m) - edt(m)).clip(-60, 60) * 32 if m.any() else np.full(m.shape, 1920., np.float32); ds = up(gf(sd(sea), .7)) + f2 * 7 + f3 * 5; dl = up(gf(sd(lake), .8)) + f2 * 5; h = up(T['h']); gy, gx = np.gradient(gf(T['h'], .7), 32.); s = up(np.hypot(gx, gy)) + f2 * .015; rv = up(T['rv']); keep = up(T['keep']) + (f3 * .1 + f4 * .16) * (up(T['keep']) < .97); urb = up(Lz['urb']) ; urb = np.clip(urb * (1 + f3 * .25) + f2 * .05 * (urb > .05), 0, 1); north = sm(4000, -9000, Z + f4 * 900)
    C = lambda *c: np.array(c, np.float32); mix = lambda a, b, t: a + (b - a) * t[..., None]
    c = mix(C(*G['grass'][0]) + 0 * f1[..., None], C(*G['grass'][1]), sm(-.6, 1.3, f3 + f5 * .4)); c = mix(c, C(*G['north']), north * .6); c = mix(c, C(*G['patch']), sm(.8, 2, f5) * .5)
    x_ = dict(X=X, Z=Z, h=h, s=s, f1=f1, f2=f2, f3=f3, f4=f4, f5=f5, ds=ds, dl=dl, rv=rv, keep=keep, urb=urb, C=C, mix=mix)
    if G['ground']: c = G['ground'](c, x_)
    # farmland: patches of rotated plots
    cs = 2100.; ci, cj = np.floor(X / cs), np.floor(Z / cs); bd = np.full(X.shape, 1e9, np.float32); bid = np.zeros(X.shape, np.float64); 
    for a in (-1, 0, 1):
        for b in (-1, 0, 1): i, j = ci + a, cj + b; d = (X + f3 * 60 - (i + .15 + .7 * th(i, j)) * cs) ** 2 + (Z + f5 * 40 - (j + .15 + .7 * th(j, i + 99)) * cs) ** 2; q = d < bd; bd = np.where(q, d, bd); bid = np.where(q, i * 1009 + j, bid)
    an = th(bid) * 3.14; fw = G['plot'][0] + G['plot'][1] * th(bid + 7); fl = G['plot'][2] + G['plot'][3] * th(bid + 13); u = (X * np.cos(an) + Z * np.sin(an)) / fw; iu = np.floor(u); w = (Z * np.cos(an) - X * np.sin(an)) / fl + th(iu, bid) ; iw = np.floor(w); crop = th(iu, iw, bid); e = np.minimum(np.minimum(u - iu, 1 - u + iu) * fw, np.minimum(w - iw, 1 - w + iw) * fl)
    pal = np.array(G['crops'], np.float32); pal = pal * G['cropmix'][0] + np.array(G['cropmix'][1]) * (1 - G['cropmix'][0]); fc = pal[np.minimum((crop * (len(pal) - .75)).astype(int), len(pal) - 1)] * (.93 + .14 * th(iw, iu)[..., None]); fc = fc + (np.sin((X * np.cos(an) + Z * np.sin(an)) * .32) * 3)[..., None]
    fm = sm(.1, .055, s) * sm(*G['farmtop'], h) * sm(120, 260, ds) * sm(40, 90, dl) * (1 - sm(.1, .5, urb)) * sm(-.55, -.25, f4 + G['farm'] - north * .75) * (keep < .35); fm = (fm > .5).astype(np.float32); hedge = sm(9, 4, e) * fm * (th(iu, bid) > G['hedges'])
    forest = sm(.12, .5, tn(X, Z, 260, 1, 7) + f3 * .45 + f5 * .2 + sm(.07, .22, s) * 1.1 + north * .15 + G['wood']) * sm(*G['treeline'], h + f3 * 60) * sm(.85, .6, s) * sm(40, 90, ds) * sm(5, 25, dl) * (1 - sm(.05, .3, urb)) * (keep < .25) * (1 - fm)
    c = mix(c, fc, fm); c = mix(c, C(*G['hedge']), hedge * .8); fcx = mix(C(*G['woods'][0]) + 0 * f1[..., None], C(*G['woods'][1]), north); c = mix(c, fcx + (f1 * 7 + f2 * 5)[..., None], forest)
    al = sm(*G['alp'], h + f3 * 80); c = mix(c, C(*G['alpc']), al * .8 * (1 - forest)); rock = sm(*G['rocks'], s + f2 * .05 + f1 * .02 + al * .12); c = mix(c, C(*G['rock']) + (f1 * 9 + f2 * 9)[..., None], rock); snow = sm(*G['snow'], h + f3 * 110 + f2 * 40) * sm(1.15, .75, s); c = mix(c, C(236, 240, 246), snow * .95)
    c = mix(c, C(*G['beach']), sm(*G['beachw'], ds + f2 * 12) * sm(.3, .12, s) * (1 - rock) * .95); c = mix(c, C(*G['urban']) + (f1 * 10 + f2 * 8)[..., None], sm(.15, .8, urb) * .6); c = mix(c, C(*G['field']), sm(.4, 1., keep) * .8)
    if G['after']: c, forest = G['after'](c, forest, x_)
    # roads and streets, drawn at double size for clean edges
    im = Image.new('L', (M, n)); d = ImageDraw.Draw(im); q = lambda p: ((p[0] + S / 2) / PX, (p[1] + S / 2) / PX - k * n); a = 0
    for L in Lz['roads']: d.line([q(p) for p in Lz['rp'][a:a + L]], 255, 2); a += L
    # towns seen from the air, at double size: ground of each block, streets, roofs and trees
    tw = Image.new('RGBA', (M * 2, n * 2)); d2 = ImageDraw.Draw(tw); q2 = lambda p: (lambda c: (c[0] * 2, c[1] * 2))(q(p)); near = lambda z, r: -r < (z + S / 2) / PX - k * n < n + r; ur = Image.new('L', (M, n)); d3 = ImageDraw.Draw(ur); rr = np.random.default_rng(k)
    for kd, c4 in zip(Lz['bk'], Lz['bc']):
        if near(c4[0][1], 60): v = int(rr.integers(-8, 9)); g = G['blocks'][kd]; d2.polygon([q2(p) for p in c4], fill=(g[0] + v, g[1] + v, g[2] + v, [235, 235, 240, 220, 150][kd])); d3.polygon([q(p) for p in c4], fill=[0, 235, 255, 200, 95][kd])
    for w_, P in zip(Lz['sw'], Lz['st']):
        if near(P[0][1], 60): d2.line([q2(p) for p in P], (92, 91, 90, 255), 5 if w_ > 12 else 4 if w_ > 9 else 3)
    for A_, pal2 in ((Lz['small'], G['roofs']), (Lz['big'], G['tops'])):
        for x, z, w_, l_, r_, h_ in A_[:, :6]:
            if near(z, 30): cs, sn = math.cos(r_), math.sin(r_); d2.polygon([q2((x + cs * i * w_ / 2 - sn * j * l_ / 2, z + sn * i * w_ / 2 + cs * j * l_ / 2)) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))], fill=pal2[int(abs(x * 7 + z * 3)) % 4] + (255,))
    for x, z, h_ in Lz['tr']:
        if near(z, 9): i, j = q2((x, z)); e = h_ * .09; v = int(x * 13) % 14; d2.ellipse([i - e, j - e, i + e, j + e], fill=(G['tree'][0] + v, G['tree'][1] + v, G['tree'][2] + v // 2, 235))
    tw = np.asarray(tw, np.float32); al = tw[..., 3:] / 255; tw = np.concatenate([tw[..., :3] * al, al], 2).reshape(n, 2, M, 2, 4).mean((1, 3)); ta = tw[..., 3]; ur = gf(np.asarray(ur, np.float32) / 255, 1.5)
    dry = (ds > 8) & (dl > 4) & (rv < .8); tw = tw * dry[..., None]; c = c * (1 - tw[..., 3:]) + tw[..., :3]; urb = ur * dry; c = mix(c, C(*G['road']), np.array(im) / 255. * .85 * (keep < .9) * (ds > 0))
    c = c * (1 + f1 * .035 + f2 * .03 + f4 * .02)[..., None]; river = sm(.25, .6, rv + f2 * .04) * (ds > 0); c = mix(c, C(*G['stream']), river); c = mix(c, C(*G['lake']), sm(3, -6, dl))
    deep = sm(0, -G['deepw'], ds + f3 * 90); wc = mix(C(*G['shoal']) + 0 * f1[..., None], C(*G['deep']), deep ** .55); c = mix(c, wc, sm(4, -8, ds)); np.save(TMP + f'/c{k}.npy', np.clip(c, 0, 255).astype(np.uint8))
    m = np.stack([np.maximum(sm(4, -4, ds), np.maximum(sm(3, -3, dl), river * (s < .12) * sm(.35, .6, rv) * (G['lakes'] is not False))), np.clip(forest * .95 + hedge * .5, 0, 1) * dry, np.clip(urb * 1.2, 0, 1) * dry], 2)
    if G['water']: m = G['water'](m, x_)
    np.save(TMP + f'/m{k}.npy', (m.reshape(n // 2, 2, M // 2, 2, 3).mean((1, 3)) * 255).astype(np.uint8))
def paint():
    from multiprocessing import Pool
    tilenoise()
    with Pool(3) as p: p.map(strip, range(8), chunksize=1)
def _save(j): L, x, y = j; a = np.load(TMP + f'/lv{L}.npy', mmap_mode='r'); Image.fromarray(np.array(a[y * 1024:y * 1024 + 1024, x * 1024:x * 1024 + 1024])).save(f'{OUT}/img/{L}_{x}_{y}.webp', quality=([84, 82, 78, 70] if CFG['isles'] else [84, 80, 70, 58])[L], method=4)
def tiles():
    from multiprocessing import Pool
    a = np.concatenate([np.load(TMP + f'/c{k}.npy') for k in range(8)]); Image.fromarray(np.concatenate([np.load(TMP + f'/m{k}.npy') for k in range(8)])).save(OUT + '/mask.webp', quality=86, method=4)
    for L in (3, 2, 1, 0):
        np.save(TMP + f'/lv{L}.npy', a); n = len(a) // 2; a = a.reshape(n, 2, n, 2, 3).astype(np.uint16).sum((1, 3)); a = (a // 4).astype(np.uint8)
    with Pool(4) as p: p.map(_save, [(L, x, y) for L in range(4) for x in range(1 << L) for y in range(1 << L)])
if __name__ == '__main__':
    for step in (sys.argv[2:] or ['terrain', 'layout', 'paint', 'tiles']): globals()[step]()
