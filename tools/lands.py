"""Makes the other environments with the generator of the Tarrow Isles (isles.py). All of them are fictional places.
Usage: python3 lands.py OUT_DIR NAME [terrain layout paint tiles]    NAME: euro winter desert alps jungle med tropic arctic
Each map gives its own land shape, airfields, towns, colours and plants. Units: metres, x east, z south."""
import sys, os, math, numpy as np
out, name = sys.argv[1], sys.argv[2]; sys.argv = ['isles.py', out, *sys.argv[3:]]
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import isles as I
from isles import S, sm, fbm, ridged, vnoise
I.TMP = '/tmp/w/' + name; os.makedirs(I.TMP, exist_ok=True)
gauss = lambda X, Z, x, z, rx, rz=None, a=0.: (lambda c, s: np.exp(-(((X - x) * c + (Z - z) * s) / rx) ** 2 - (((Z - z) * c - (X - x) * s) / (rz or rx)) ** 2))(math.cos(a), math.sin(a))
def line(X, Z, P):  # distance to a line through points, and how far along it the nearest place is (0 to 1)
    d = np.full(X.shape, 1e9, np.float32); t = np.zeros(X.shape, np.float32); n = len(P) - 1
    for i in range(n):
        (a, b), (c, e) = P[i], P[i + 1]; dx, dz = c - a, e - b; k = np.clip(((X - a) * dx + (Z - b) * dz) / (dx * dx + dz * dz), 0, 1); q = np.hypot(X - a - k * dx, Z - b - k * dz); m = q < d; d = np.where(m, q, d); t = np.where(m, (i + k) / n, t)
    return d, t
def warp(X, Z, size, amp, seed, o=5): return X + (fbm(X, Z, size, o, seed) - .5) * amp, Z + (fbm(X, Z, size, o, seed + 13) - .5) * amp
rough = lambda X, Z, a=12: (fbm(X, Z, 420, 4, 71) - .5) * a
sea = lambda E, h, deep=120: np.where(E > 0, np.maximum(h, .5), E * deep)

def carved(X, Z, up, base, peak, K=8., talus=.9, soft=.3, steps=190, amp=60):  # hills or mountains shaped by rivers. up: how fast each place rises, base: water and valley floors, which stay at 0
    from scipy.ndimage import zoom, gaussian_filter as gf
    q = slice(None, None, 4); b = base[q, q]; h = np.where(b, 0, 5 + amp * fbm(X[q, q], Z[q, q], 2500, 5, 8)).astype(np.float32); h, A = I.rivers(h, (np.clip(up[q, q], .004, 3) * 25).astype(np.float32), b, steps, K, talus, 128., soft)
    h = np.maximum(zoom(gf(h, .5), X.shape[0] / h.shape[0], order=3), 0) * peak / np.percentile(h, 99.95); return np.where(base, 0, h)
crags = lambda X, Z, h, a=.09: h * (1 + a * (ridged(X, Z, 900, 4, 81) - .4))  # rocks and gullies between the points of the coarse shape

# ---- Western European countryside: low hills, small fields with hedges, a river that widens to the sea in the south ----
def euro(X, Z):
    x, z = warp(X, Z, 9000, 9000, 11); E = (18500 - z) / 9000; d, t = line(X + (fbm(X, Z, 2600, 3, 7) - .5) * 2600, Z + (fbm(X, Z, 3000, 4, 9) - .5) * 1500, [(8000, -34000), (4500, -22000), (6000, -14000), (3500, -7000), (6500, -1000), (1500, 6000), (3500, 12000), (2000, 24000)]); w = 30 + 900 * np.clip(t * 1.6 - .6, 0, 1) ** 4; E = np.minimum(E, (d - w) / 6000 + sm(.72, .60, t)); hills = fbm(X, Z, 3600, 6, 61)
    up = .10 + .5 * sm(.35, .8, fbm(X, Z, 9000, 4, 33)) + 1.5 * gauss(X, Z, -23000, -20000, 9000, 6500, .4) + 1.1 * gauss(X, Z, 23000, -24000, 8000, 5000, -.3); base = (E <= 0) | (d < 260)
    return sea(E, 5 + 34 * sm(.75, .1, t) * sm(0, .3, E) + carved(X, Z, up * sm(200, 3500, d), base, 470, talus=.6) + 14 * hills * sm(0, .2, E) + rough(X, Z, 7)), hills
# ---- Eastern European winter: a wide plain with forests, lakes and rivers under snow, and a cold sea in the north-west ----
def winter(X, Z):
    x, z = warp(X, Z, 9000, 11000, 111); E = (z + .55 * x + 33500) / 11000; hills = fbm(X, Z, 5200, 5, 161); land = sm(0, .3, E); d, t = line(X + (fbm(X, Z, 3600, 3, 117) - .5) * 5000, Z + (fbm(X, Z, 3600, 4, 119) - .5) * 4000, [(34000, 4000), (22000, 1000), (12000, 7000), (3000, 3000), (-5000, 11500), (-15000, 10500), (-24000, 1000), (-34000, -3000)])
    pits = sm(.60, .70, fbm(X, Z, 3100, 4, 171)); up = .12 + .5 * sm(.4, .8, fbm(X, Z, 11000, 3, 133)) + 1.2 * gauss(X, Z, 25000, 22000, 9000, 7000); E = np.minimum(E, (d - 130 - 260 * t) / 9000)
    return sea(E, np.maximum(6 + 26 * land + carved(X, Z, up * sm(200, 4000, d), (E <= 0) | (d < 500), 260, talus=.5) + 16 * hills - 24 * pits * sm(1500, 3500, d) * land + rough(X, Z, 4), 3)), hills
# ---- Desert: a sea of dunes in the south, stony plains, table mountains and dry valleys in the north, a gulf in the east ----
def desert(X, Z):
    x, z = warp(X, Z, 8000, 8000, 211); E = (21500 - x) / 8000; hills = fbm(X, Z, 4200, 5, 261); land = sm(0, .5, E); h = 5 + land * (60 + 90 * hills) + 210 * sm(12000, -30000, X) * land
    dune = sm(4000, 12000, z + .25 * x) * sm(.1, .6, E); u, v = warp(X, Z, 2600, 1700, 221, 3); q = u * .82 + v * .57; p = (q / 1150) % 1; wave = np.where(p < .72, p / .72, (1 - p) / .28); wave = wave * wave * (3 - 2 * wave); fine = np.abs(((q * .9 + v * .5) / 260) % 1 - .5) * 2
    h = h + dune * ((28 + 95 * sm(.35, .8, fbm(X, Z, 5200, 3, 231))) * wave + 5 * fine)
    m = fbm(X, Z, 6400, 6, 241); far = sm(3000, -7000, z + .2 * x) * sm(.35, .9, E); cliff = lambda a, H: H * sm(a, a + .022, m); h = h + far * (cliff(.55, 120) + cliff(.60, 110) + cliff(.66, 130)) * (.94 + .12 * hills); g = gauss(x, z, -30000, -14000, 8500, 17000, .1)
    return sea(E, h + crags(X, Z, carved(X, Z, g, g < .10, 1350)) + rough(X, Z, 7) * land * (1 - dune)), hills
# ---- Mountains: high peaks with glaciers around green valleys, lakes in the valley floor. No sea ----
VAL = [[(-34000, 9000), (-24000, 7500), (-14000, 11500), (-4000, 9000), (6000, 12500), (16000, 9500), (34000, 13000)], [(-4000, 9000), (-6500, 0), (-1500, -9000), (-4500, -18000), (-2000, -34000)], [(16000, 9500), (19500, 0), (17000, -9000), (22000, -18000), (34000, -21000)], [(-14000, 11500), (-19000, 20000), (-15000, 34000)], [(6000, 12500), (9000, 22000), (5000, 34000)]]
def alps(X, Z):
    x, z = warp(X, Z, 6500, 3800, 311); d = np.min([line(x, z, v)[0] for v in VAL], 0); hills = fbm(X, Z, 3000, 5, 361); wide = 1150 + 350 * sm(6000, 11000, Z); up = (.35 + 1.3 * fbm(X, Z, 7000, 5, 303)) * sm(900, 4000, d)
    h = 560 + 22 * hills + .02 * np.minimum(d, 1500) - .0035 * (Z - 10000) + crags(X, Z, carved(X, Z, up, d < wide, 3150)) - 65 * sm(1000, 300, np.hypot((X - 6500) / 5.2, Z - 12300)) - 55 * sm(800, 200, np.hypot((X + 5200) / .9, (Z - 1500) / 5.))
    return h, hills
# ---- Jungle: a brown river winds through a low green basin to a muddy coast in the west, cloud forest in the east ----
def jungle(X, Z):
    x, z = warp(X, Z, 7000, 8000, 411); E = (x + 23500) / 9000; d, t = line(X + (fbm(X, Z, 3600, 3, 421) - .5) * 5200, Z + (fbm(X, Z, 3600, 3, 423) - .5) * 9000, [(34000, -6000), (22000, -2000), (14000, -8500), (6000, 500), (-3000, -5000), (-11000, 3500), (-20000, -500), (-34000, 1500)]); d2, t2 = line(X + (fbm(X, Z, 2600, 3, 431) - .5) * 5600, Z + (fbm(X, Z, 2600, 3, 433) - .5) * 4600, [(9000, 34000), (7000, 22000), (-1000, 14000), (-3500, 4000), (-6000, -1500)])
    w = 170 + 330 * t + 900 * sm(.86, 1, t); E = np.minimum(E, np.minimum((d - w) / 7000, (d2 - 60 - 90 * t2) / 7000)); hills = fbm(X, Z, 2800, 6, 461); k = sm(300, 6000, np.minimum(d, d2)); land = sm(0, .1, E)
    mt = sm(5000, 26000, X - .25 * Z + 9000 * (hills - .5)) + .8 * gauss(X, Z, -10000, -25000, 9000, 6000, .2) + .5 * gauss(X, Z, -14000, 23000, 6000, 5000)
    return sea(E, 3 + land * (5 + 16 * hills) + crags(X, Z, carved(X, Z, (.035 + 1.2 * mt) * k, (E <= 0) | (k < .03), 2050)) + rough(X, Z, 6) * land), hills
# ---- Mediterranean coast: pale limestone hills, terraces with olive trees, deep blue bays and islands ----
def med(X, Z):
    x, z = warp(X, Z, 7000, 15000, 511, 6); E = (5500 - z - .32 * x) / 9000; hills = fbm(X, Z, 3000, 6, 561)
    for cx, cz, rx, rz, a in [(-16500, 19500, 5200, 2300, .5), (4000, 23000, 3600, 1900, -.3), (-3500, 14500, 1500, 1000, .2), (15000, 15500, 2100, 1300, .9), (24000, 21000, 3300, 2300, .1), (-26000, 26500, 1700, 1100, 0), (11000, 28500, 1200, 800, 0)]:
        c, s = math.cos(a), math.sin(a); u, v = ((x - cx) * c + (z - cz) * s) / rx, ((z - cz) * c - (x - cx) * s) / rz; E = np.maximum(E, (1 - np.sqrt(u * u + v * v)) * rz / 9000)
    up = (.13 + 1.0 * sm(.25, 2.2, E) + .3 * sm(6000, 12000, Z + .32 * X)) * (.3 + 1.3 * fbm(X, Z, 6000, 4, 531)); return sea(E, 4 + sm(0, .1, E) * 24 * hills + crags(X, Z, carved(X, Z, up, E <= 0, 1420)) + rough(X, Z, 9) * sm(0, .1, E), 200), hills
# ---- Tropical islands: old volcanoes under forest, white beaches, lagoons behind reefs, flat coral islands ----
ISL = [(-9000, 6500, 8200, 1450), (9500, -8500, 7000, 1120), (13500, 14500, 5200, 760), (-17000, -13500, 5200, 640), (-22000, 19500, 3600, 420), (2500, 24500, 3000, 330), (24500, 1500, 2800, 380), (-4000, -24000, 3400, 300)]
ATOLL = [(1800, 3500, 2600), (23000, -21000, 3400), (-25500, 3500, 2700), (17500, 26500, 2400), (-13000, 28000, 2300)]
def tropic(X, Z):
    x, z = warp(X, Z, 4600, 6200, 611, 6); E = np.full(X.shape, -1., np.float32); up = 0; hills = fbm(X, Z, 2400, 6, 661)
    for cx, cz, r, H in ISL: d = np.hypot(x - cx, z - cz) / r; E = np.maximum(E, (1 - d) * r / 6000); up = up + H / 1450 * np.exp(-(d / .42) ** 2)
    old = E <= 0
    for i, (cx, cz, r) in enumerate(ATOLL): d = np.hypot(x - cx, (z - cz) * 1.25); E = np.maximum(E, .05 - np.abs(d - r * .8) / 6000 - .055 * sm(.55, .68, fbm(X, Z, 1800, 3, 641 + i)))
    return sea(E, 1.5 + sm(.02, .3, E) * 22 * hills + crags(X, Z, carved(X, Z, up * 1.3, old | (E < .05), 1450, talus=1.1, soft=.2), .06) + rough(X, Z, 6) * sm(.1, .3, E), 100), hills
# ---- Arctic: ice caps and bare rock cut by fjords, floes on the sea in the north ----
FJ = [[(-34000, -2000), (-20000, -3500), (-9000, 2500), (2000, 1000), (11000, 6000)], [(-34000, 17000), (-22000, 15500), (-12000, 19500), (-2000, 17500)], [(-9000, 2500), (-7000, -8000), (0, -13000)], [(6000, -34000), (9000, -22000), (5500, -12500)], [(24000, -34000), (21000, -20000), (24500, -8000)]]
def arctic(X, Z):
    x, z = warp(X, Z, 8000, 13000, 711, 6); E = np.minimum((x + 21500 + 4500 * np.sin(Z / 5200)) / 7000, (z + 22000) / 7000); hills = fbm(X, Z, 3400, 6, 761); u, v = warp(X, Z, 5000, 5600, 721); near = np.full(X.shape, 1e9, np.float32)
    for P in FJ: d, t = line(u, v, P); near = np.minimum(near, d - 1150 * (1 - .72 * t))
    flat = np.full(X.shape, 1e9, np.float32)
    for f in I.FIELDS: a = math.radians(f[4]); q = f[5] / 2 + 3600; dx, dz = math.sin(a) * q, -math.cos(a) * q; flat = np.minimum(flat, line(X + (hills - .5) * 2600, Z + (fbm(X, Z, 3000, 4, 771) - .5) * 2600, [(f[2] - dx, f[3] - dz), (f[2] + dx, f[3] + dz)])[0])
    E = np.minimum(E, near / 5000); cap = sm(.45, .75, fbm(X, Z, 13000, 3, 731)) * sm(4000, 11000, np.minimum(near, flat)); h = crags(X, Z, carved(X, Z, (.3 + 1.2 * fbm(X, Z, 7000, 4, 743)) * sm(800, 3500, flat), (E <= 0) | (flat < 1000), 1380)); ice_ = 620 + 380 * hills
    h = h + np.maximum(ice_ - h, 0) * cap * .85; return sea(E, 4 + 26 * hills * sm(0, .1, E) + h + rough(X, Z, 8) * sm(0, .1, E), 200), hills

def dunes(c, x):  # sand, gravel and salt in the desert
    C, mix = x['C'], x['mix']; f1, f2, f3, f4 = x['f1'], x['f2'], x['f3'], x['f4']; du = sm(4000, 12000, x['Z'] + .25 * x['X'] + f4 * 900) * sm(20000, 14000, x['X'] + f4 * 500); c = mix(c, C(203, 158, 104) + (f1 * 3 + f3 * 4)[..., None], du); c = mix(c, C(214, 176, 124), du * sm(.02, .16, x['s']) * .6)
    c = mix(c, C(150, 116, 84), (1 - du) * sm(.2, 1.4, f4 + f3 * .5) * .55); return mix(c, C(214, 204, 184), (1 - du) * sm(1.3, 2.0, f4 * .8 + f3 * .3) * sm(.03, .01, x['s']) * .8)
def oases(c, wood, x):  # palms only where water lies near: along dry rivers and around towns
    k = np.clip(sm(.25, .6, x['rv']) * sm(.1, .7, x['f3'] + x['f4'] * .8) * sm(.08, .03, x['s']) + x['urb'] * .25 * sm(0, 1, x['f3']), 0, 1); k = k * (x['keep'] < .25); du = sm(4000, 12000, x['Z'] + .25 * x['X'] + x['f4'] * 900) * sm(20000, 14000, x['X']); c = x['mix'](c, x['C'](196, 148, 94), du * .85 * (x['urb'] < .05) * sm(.25, .4, x['s'])); return x['mix'](c, x['C'](88, 100, 56), k * .75), k * .7
def bands(c, wood, x):  # layers of rock in the desert cliffs
    c, wood = oases(c, wood, x); k = sm(.3, .6, x['s']) * (.5 + .5 * np.sin(x['h'] / 9 + x['f3'] * .8)); return x['mix'](c, x['C'](122, 72, 48), k * .5), wood
def fields_white(c, wood, x): return x['mix'](c, x['C'](222, 227, 234), .42 * (1 - wood) * (.8 + .2 * sm(-1, 1, x['f3']))), wood
def ice(c, wood, x):  # snow and glaciers, bare rock where it is steep, floes in the north
    C, mix = x['C'], x['mix']; c = mix(c, C(226, 233, 241), sm(.62, .3, x['s'] + x['f2'] * .03) * sm(25, 160, x['h'] + x['f3'] * 30) * .95); c = mix(c, C(168, 200, 220), sm(300, 700, x['h']) * sm(.05, .12, x['s']) * sm(.3, .16, x['s']) * sm(.5, 1.5, x['f4']) * .5); return c, wood
def floe(x):
    a = I.tn(x['X'], x['Z'], 46, 1, 11) + .5 * x['f3']; return sm(.1, .35, a + 1.3 * sm(-17000, -27000, x['Z'] + x['f4'] * 1500) - 1.25) * sm(-60, -260, x['ds']) * sm(-15500, -18500, x['Z'] + x['f4'] * 900)
def lagoon(m, x):  # the blue channel says how shallow the water is
    d = x['ds'] + x['f3'] * 40; n = 512; k = sm(-1050, -420, d) * sm(-20, -90, d) * (.75 + .25 * np.clip(x['f4'], -1, 1)); m = m.copy(); m[..., 2] = np.maximum(m[..., 2], k * sm(.9, 1, m[..., 0])); return m
def frozen(m, x): m = m.copy(); m[..., 0] *= 1 - floe(x); return m

F, T_ = 'fields', 'towns'
MAPS = dict(
 euro=dict(name='Lowmark', shape=euro, seed=21, clear=True, approach=(.03, 9000), lakes=(5, 1800), river=5200, coast=.045,
  fields=[('ELAB', 'Aldermere Air Base', -14500, 9800, 84, 3400, 60, 46, 'blue', 1), ('ELWE', 'Westhaven International', 13800, 8800, 62, 3500, 60, 38, 'blue', 0), ('ELHO', 'Holmbury Airfield', -5500, -12500, 38, 1500, 45, 78, 'none', 0), ('ELCR', 'Cranbeck Air Base', 17500, -11500, 104, 2400, 45, 84, 'blue', 1), ('ELTH', 'Thornley Field', -22500, -4500, 12, 1300, 45, 92, 'none', 0)],
  towns=[(6500, 13800, 2000, 1., 'Westhaven'), (-9800, 4200, 1400, .9, 'Aldermere'), (4300, -3800, 1100, .8, 'Marbridge'), (-1500, -8200, 800, .7, 'Holmbury'), (12500, -5000, 900, .7, 'Cranbeck'), (-17500, -8200, 700, .6, 'Thornley'), (22500, 2000, 800, .6, 'Eastry'), (-22500, 3500, 700, .6, 'Lenham'), (-13500, 14800, 700, .6, 'Port Isel'), (24500, -15500, 600, .5, 'Harrow Wold'), (10500, -19500, 700, .5, 'Netherby'), (-8500, -20500, 600, .5, 'Stanwick'), (500, 1500, 500, .5, 'Ferrying'), (-25500, -13500, 500, .5, 'Wold End')],
  farmhouses=9000, farm=.75, farmtop=(330, 220), hedges=.12, wood=-.42, plot=(80, 150, 130, 260), crops=[(176, 166, 92), (150, 142, 78), (88, 122, 52), (72, 106, 44), (116, 98, 70), (104, 134, 58), (128, 142, 70), (190, 182, 84)], cropmix=(.58, (112, 124, 76)), shoal=(78, 116, 106), deep=(16, 46, 62), grass=[(88, 116, 50), (108, 124, 62)], north=(100, 116, 66), patch=(126, 130, 78)),
 winter=dict(name='Veresk Plain', shape=winter, seed=22, approach=(.03, 9000), lakes=(16, 16000), river=4200, coast=.03,
  fields=[('UVER', 'Veresk Air Base', 500, 14500, 78, 3500, 60, 74, 'none', 1), ('UBOR', 'Borovichi Lake Airport', 13500, -7500, 112, 3200, 60, 82, 'none', 0), ('UKAL', 'Kalinovka Airfield', -17500, 15500, 55, 2200, 45, 66, 'none', 1), ('USOS', 'Sosnovy Field', 19500, 13500, 20, 1600, 45, 104, 'none', 0), ('UMOR', 'Morskaya Air Base', -9500, -10500, 64, 2400, 45, 40, 'none', 1)],
  towns=[(7200, 2500, 2100, 1., 'Veresk'), (17500, -12500, 1300, .8, 'Borovichi'), (-12500, 19500, 900, .7, 'Kalinovka'), (-15500, -6500, 900, .7, 'Morskaya'), (23500, 8500, 800, .6, 'Sosnovy'), (1500, -13500, 700, .6, 'Lipovka'), (-22500, 6500, 600, .5, 'Dubrava'), (4500, 22500, 800, .6, 'Zarechye'), (24500, -2500, 500, .5, 'Olkhovo'), (-3500, 26500, 500, .5, 'Berezino'), (13500, 17500, 500, .5, 'Kamenka')],
  farmhouses=3600, farm=.25, wood=-.12, hedges=.62, plot=(260, 420, 420, 900), crops=[(206, 209, 214), (150, 140, 118), (190, 190, 188), (212, 216, 222), (118, 104, 86), (176, 172, 160)], cropmix=(.85, (190, 190, 190)), grass=[(186, 186, 180), (204, 206, 208)], north=(200, 203, 208), patch=(166, 160, 144), woods=[(58, 66, 50), (44, 58, 46)], hedge=(84, 80, 66), beach=(170, 166, 156), urban=(128, 128, 124), field=(150, 150, 138), stream=(120, 136, 146), lake=(150, 166, 176), shoal=(74, 100, 108), deep=(18, 40, 56), blocks=[(140, 140, 130), (128, 126, 122), (136, 134, 132), (134, 134, 126), (142, 140, 130)], roofs=[(176, 178, 182), (150, 146, 144), (128, 126, 126), (182, 184, 188)], tops=[(180, 182, 186), (150, 150, 152), (190, 192, 196), (160, 160, 162)], tree=(66, 68, 54), after=fields_white),
 desert=dict(name='Qasira', shape=desert, seed=23, approach=(.035, 6000), river=3600, lakes=False, drops=260000, coast=.02, ground=dunes, after=bands,
  fields=[('OQAS', 'Qasira Air Base', -2500, -2500, 96, 3900, 60, 210, 'blue', 1), ('OGUL', 'Port Hamra International', 12500, 3500, 40, 3600, 60, 92, 'none', 0), ('OMES', 'Tell Akra Airstrip', 5500, -19500, 70, 1800, 45, 178, 'none', 1), ('OWAD', 'Wadi Suhl Airfield', -16500, 6500, 165, 2200, 45, 300, 'none', 1), ('ODUN', 'Bir Nakhla Strip', -7000, 20500, 85, 1500, 45, 215, 'none', 0)],
  towns=[(17000, 7500, 1700, 1., 'Port Hamra'), (-6500, 1800, 900, .9, 'Qasira'), (9500, -15500, 500, .8, 'Tell Akra'), (-14300, 3800, 500, .8, 'Wadi Suhl'), (-3500, 18000, 350, .8, 'Bir Nakhla'), (15500, -9500, 600, .8, 'Ras Emin'), (17500, -23500, 500, .7, 'Khor Daba')],
  farmhouses=260, trees=.22, farm=-9, wood=-9, hedges=2, grass=[(186, 150, 110), (172, 136, 98)], north=(168, 128, 92), patch=(196, 166, 126), alp=(5000, 6000), rock=(140, 96, 68), rocks=(.34, .6), snow=(5000, 6000), beach=(214, 190, 148), urban=(178, 150, 118), field=(184, 152, 114), road=(120, 112, 104), stream=(166, 128, 92), shoal=(84, 160, 150), deep=(12, 64, 92), deepw=1700, blocks=[(150, 146, 96), (168, 148, 122), (172, 154, 130), (170, 148, 118), (176, 150, 116)], roofs=[(206, 184, 150), (196, 172, 138), (214, 198, 170), (182, 156, 122)], tops=[(200, 184, 158), (184, 164, 136), (212, 202, 184), (172, 152, 126)], tree=(66, 82, 40)),
 alps=dict(name='Karrhorn Range', shape=alps, seed=24, approach=(.05, 3600), lakes=(9, 9000), river=5200, coast=.06, drops=900000,
  fields=[('LKAR', 'Karrtal Air Base', -9000, 10400, 74, 2900, 60, 570, 'blue', 1), ('LSEE', 'Seeblick Airport', 19800, 10700, 82, 2500, 60, 572, 'none', 0), ('LOBE', 'Oberau Airfield', -2800, -6200, 158, 1500, 45, 622, 'none', 0), ('LNOR', 'Nordegg Air Base', 18200, -5000, 14, 2100, 45, 640, 'blue', 1), ('LSUD', 'Sudbach Field', -17900, 18300, 28, 1300, 45, 612, 'none', 0)],
  towns=[(-2500, 10200, 1000, .9, 'Karrtal'), (13400, 10200, 1100, .9, 'Seeblick'), (-3800, -11000, 600, .7, 'Oberau'), (18300, 1900, 600, .7, 'Nordegg'), (-20500, 8800, 700, .7, 'Westried'), (-17500, 23000, 500, .6, 'Sudbach'), (26000, 11500, 600, .6, 'Ostheim'), (7600, 18500, 400, .6, 'Lindau'), (-3500, -20500, 400, .6, 'Gletsch'), (21000, -14500, 500, .6, 'Fernstein')],
  farmhouses=3800, farm=.35, farmtop=(760, 660), hedges=.7, wood=-.12, treeline=(1980, 1650), plot=(90, 120, 160, 240), crops=[(96, 130, 58), (104, 138, 62), (88, 122, 52), (124, 142, 74), (150, 146, 84)], cropmix=(.75, (100, 130, 62)), grass=[(92, 122, 56), (112, 130, 70)], north=(100, 122, 66), patch=(124, 134, 80), woods=[(42, 60, 36), (34, 52, 36)], alp=(1700, 2200), alpc=(118, 122, 84), rock=(128, 124, 120), rocks=(.55, .85), snow=(2350, 2850), lake=(30, 84, 98), stream=(84, 120, 124), field=(104, 130, 66), roofs=[(98, 72, 56), (112, 84, 64), (90, 84, 82), (124, 72, 54)]),
 jungle=dict(name='Tamaru Basin', shape=jungle, seed=25, clear=True, approach=(.035, 6000), lakes=(6, 1500), river=5200, coast=.02,
  fields=[('SBTA', 'Tamaru International', -10500, 9500, 66, 3000, 60, 24, 'none', 0), ('SBJA', 'Jacare Air Base', 6000, -14500, 98, 2800, 60, 52, 'blue', 1), ('SBRI', 'Rio Preto Strip', 6800, 8500, 20, 1200, 45, 30, 'none', 0), ('SBCO', 'Costa Verde Field', -19500, -9500, 172, 1600, 45, 14, 'none', 0), ('SBSE', 'Serra Alta Strip', 3500, 20500, 140, 1200, 45, 58, 'none', 1)],
  towns=[(-14500, 4200, 1500, .9, 'Tamaru'), (3500, -11500, 700, .7, 'Jacare'), (10800, 700, 450, .7, 'Rio Preto'), (-17500, -4800, 600, .7, 'Costa Verde'), (400, 17500, 400, .7, 'Serra Alta'), (-3500, 9500, 350, .6, 'Sao Lino'), (20500, -4500, 300, .6, 'Cachoeira'), (-18500, 15500, 400, .6, 'Porto Lima')],
  farmhouses=700, farm=-1.15, farmtop=(160, 90), hedges=.4, wood=1.3, treeline=(2600, 2200), grass=[(96, 118, 44), (118, 122, 58)], north=(98, 116, 52), patch=(140, 110, 68), crops=[(112, 134, 54), (134, 116, 72), (96, 126, 46), (150, 128, 84)], cropmix=(.75, (104, 124, 54)), woods=[(40, 64, 26), (30, 54, 28)], hedge=(44, 66, 30), rock=(104, 96, 82), rocks=(.75, 1.05), snow=(5000, 6000), beach=(186, 166, 126), beachw=(45, 15), urban=(134, 116, 84), field=(112, 124, 60), road=(158, 108, 72), stream=(112, 92, 58), lake=(74, 78, 52), shoal=(124, 106, 68), deep=(34, 74, 72), deepw=2600, blocks=[(84, 110, 48), (126, 112, 92), (128, 120, 108), (120, 110, 82), (112, 116, 66)], roofs=[(150, 154, 156), (134, 84, 60), (112, 96, 80), (168, 170, 172)], tree=(36, 62, 24)),
 med=dict(name='Calanera Coast', shape=med, seed=26, clear=True, approach=(.04, 4500), lakes=(1, 900), river=7000, coast=.09,
  fields=[('LGCA', 'Calanera International', -11500, 2800, 72, 3400, 60, 36, 'none', 0), ('LGSO', 'Monte Sol Air Base', 11500, -6500, 96, 3000, 60, 64, 'blue', 1), ('LGIS', 'Isola Bianca', -16500, 19800, 118, 1700, 45, 24, 'none', 0), ('LGPA', 'Porto Asti Airfield', 22500, -8200, 72, 1500, 45, 60, 'none', 0), ('LGVA', 'Valdora Field', -26500, 8200, 78, 1800, 45, 42, 'none', 1)],
  towns=[(-5200, 4300, 1700, 1., 'Calanera'), (6000, -500, 1100, .9, 'Santa Lucia'), (-19800, 17900, 500, .9, 'Isola Bianca'), (17500, -5000, 900, .9, 'Porto Asti'), (-18500, -5500, 600, .8, 'Valdora'), (4200, 22800, 450, .8, 'San Teo'), (24500, 20500, 500, .8, 'Capri Minore'), (6500, -11500, 500, .8, 'Monte Sol'), (-19500, 6500, 700, .9, 'Marina Vecchia'), (-7500, -13500, 450, .7, 'Roccalta')],
  farmhouses=4200, farm=.35, farmtop=(340, 240), hedges=.75, wood=-.55, treeline=(1100, 800), plot=(60, 90, 90, 170), crops=[(178, 158, 104), (156, 140, 88), (118, 124, 72), (142, 130, 84), (164, 128, 88), (186, 172, 120)], cropmix=(.72, (150, 140, 92)), grass=[(142, 134, 86), (160, 148, 100)], north=(146, 138, 96), patch=(172, 156, 112), woods=[(74, 86, 48), (62, 78, 48)], hedge=(84, 90, 54), alp=(600, 1000), alpc=(166, 156, 132), rock=(188, 178, 160), rocks=(.34, .62), snow=(5000, 6000), beach=(222, 206, 168), beachw=(38, 12), urban=(170, 156, 130), field=(150, 146, 94), road=(176, 166, 146), shoal=(58, 156, 160), deep=(8, 48, 88), deepw=560, blocks=[(96, 108, 60), (150, 140, 124), (164, 152, 134), (156, 144, 118), (150, 140, 100)], roofs=[(176, 98, 66), (190, 112, 76), (164, 88, 60), (214, 206, 190)], tops=[(214, 204, 186), (184, 108, 74), (222, 214, 200), (196, 182, 160)], tree=(70, 82, 46)),
 tropic=dict(name='Maluhi Islands', shape=tropic, seed=27, approach=(.04, 4000), lakes=(2, 300), river=2600, coast=.06, water=lagoon,
  fields=[('NTMA', 'Maluhi International', -9500, 13400, 80, 3000, 60, 9, 'none', 0), ('NTOR', 'Orohena Air Base', 9200, -1700, 96, 2700, 60, 9, 'blue', 1), ('NTAT', 'Coral Atoll Strip', 3300, 5000, 35, 1300, 45, 4, 'none', 0), ('NTPA', 'Paea Field', 13800, 18700, 74, 1500, 45, 8, 'none', 0), ('NTNO', 'Motu Nui Air Base', -15500, -17300, 108, 1900, 45, 9, 'blue', 1)],
  towns=[(-14800, 11200, 1000, .9, 'Maluhi'), (13500, -3600, 700, .8, 'Orohena'), (9800, 16900, 400, .8, 'Paea'), (-19800, -11500, 400, .8, 'Motu Nui'), (-3800, 1500, 400, .7, 'Hana Bay'), (4600, -12500, 350, .7, 'Tiaro')],
  farmhouses=500, farm=-1.0, farmtop=(120, 70), wood=.35, treeline=(1500, 1200), hedges=.6, grass=[(104, 128, 50), (128, 134, 64)], north=(104, 126, 54), patch=(142, 128, 78), crops=[(110, 138, 54), (132, 142, 66), (96, 128, 48)], woods=[(46, 78, 30), (36, 64, 30)], hedge=(54, 80, 34), rock=(92, 80, 68), rocks=(.8, 1.15), snow=(5000, 6000), beach=(240, 228, 196), beachw=(90, 40), urban=(150, 140, 106), field=(126, 140, 72), road=(176, 160, 130), shoal=(104, 206, 196), deep=(8, 66, 112), deepw=1150, blocks=[(92, 124, 52), (140, 132, 112), (148, 142, 126), (134, 132, 92), (118, 132, 68)], roofs=[(156, 116, 78), (186, 190, 190), (150, 80, 58), (206, 204, 196)], tree=(44, 76, 28)),
 arctic=dict(name='Skarnes', shape=arctic, seed=28, approach=(.04, 4500), lakes=(8, 3000), river=9000, coast=.12, after=ice, water=frozen,
  fields=[('ENSK', 'Skarnes Air Base', -8200, 8800, 78, 2900, 60, 26, 'blue', 1), ('ENHA', 'Havnes Airport', 7500, 10500, 58, 2400, 60, 42, 'none', 0), ('ENIS', 'Isfjell Strip', -3500, -4800, 24, 1400, 45, 48, 'none', 0), ('ENNO', 'Nordkapp Station', 15000, -16500, 84, 1800, 45, 60, 'blue', 1), ('ENSO', 'Sorvik Field', -7500, 24500, 96, 1500, 45, 40, 'none', 0)],
  towns=[(-2500, 5500, 700, .8, 'Skarnes'), (12000, 9200, 500, .8, 'Havnes'), (-11500, 22500, 350, .7, 'Sorvik'), (-6500, -4500, 250, .7, 'Isfjell'), (17000, -19000, 200, .8, 'Nordkapp')],
  farmhouses=160, trees=.12, farm=-9, wood=-9, hedges=2, grass=[(124, 118, 100), (142, 134, 116)], north=(136, 130, 118), patch=(150, 144, 130), alp=(300, 600), alpc=(134, 130, 126), rock=(96, 94, 96), rocks=(.36, .62), snow=(420, 640), beach=(112, 110, 108), urban=(132, 130, 126), field=(150, 148, 142), road=(140, 136, 130), stream=(110, 134, 146), lake=(150, 180, 196), shoal=(52, 92, 104), deep=(12, 34, 50), blocks=[(150, 150, 146), (128, 128, 128), (138, 138, 138), (136, 136, 132), (146, 144, 138)], roofs=[(150, 48, 40), (66, 74, 88), (170, 172, 176), (156, 116, 56)], tree=(70, 72, 60)),
)
if name in MAPS:
    m = MAPS[name]; I.FIELDS[:] = [f[:9] for f in m['fields']]; I.TOWNS[:] = m['towns']; mil = {f[0]: f[9] for f in m['fields']}; I.CFG.update({k: v for k, v in m.items() if k not in (F, T_)}, isles=False)
    if __name__ == '__main__':
        for step in (sys.argv[2:] or ['terrain', 'layout', 'paint', 'tiles']):
            getattr(I, step)()
            if step == 'layout':
                import json; p = out + '/world.json'; w = json.load(open(p))
                for k in w['airports']: w['airports'][k]['mil'] = mil[k]
                json.dump(w, open(p, 'w'), separators=(',', ':'))
