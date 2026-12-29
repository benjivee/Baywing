# Makes assets/earth: the base picture of the Earth, the coast and night lights, airports, runways, cities and borders.
#   python3 tools/earth/bake.py SOURCES OUT
# SOURCES holds: airports.csv, runways.csv, countries.csv (OurAirports, public domain);
# ne_10m_populated_places_simple.json, ne_50m_admin_0_countries.json, land-10m.json (Natural Earth, public domain; the last from the npm package world-atlas);
# earth-blue-marble.jpg, earth-night.jpg (NASA Earth Observatory, from the npm package three-globe).
import csv, json, math, os, re, sys, collections
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
Image.MAX_IMAGE_PIXELS = None
S, O = sys.argv[1], sys.argv[2]; os.makedirs(O, exist_ok=True); P = lambda n: os.path.join(S, n)
N = 4096

# ---- Pictures: from equal steps of latitude to Web Mercator ----
def mercator(name, n):
    im = np.asarray(Image.open(P(name)).convert('RGB')).astype(np.float32); h, w, _ = im.shape
    y = (np.arange(n) + .5) / n; lat = np.pi / 2 - 2 * np.arctan(np.exp((y - .5) * 2 * np.pi)); v = np.clip((.5 - lat / np.pi) * h - .5, 0, h - 1.001); i = v.astype(int); f = (v - i)[:, None, None]
    rows = im[i] * (1 - f) + im[np.minimum(i + 1, h - 1)] * f
    return np.asarray(Image.fromarray(rows.clip(0, 255).astype(np.uint8)).resize((n, n), Image.LANCZOS))
Image.fromarray(mercator('earth-blue-marble.jpg', N)).save(os.path.join(O, 'base.webp'), quality=84, method=6)
night = mercator('earth-night.jpg', 2048).astype(np.float32); lum = (night @ np.array([.45, .45, .1])); lum = np.clip((lum - 42) * 1.35, 0, 255)

# ---- Distance to the coast: red is 128 at the coast, 2 km for each step, more on land ----
topo = json.load(open(P('land-10m.json'))); sx, sy = topo['transform']['scale']; tx, ty = topo['transform']['translate']; arcs = []
for a in topo['arcs']:
    q = np.cumsum(np.array(a), 0); arcs.append(np.stack([q[:, 0] * sx + tx, q[:, 1] * sy + ty], 1))
def ring(r):
    out = [arcs[i] if i >= 0 else arcs[~i][::-1] for i in r]; return np.concatenate([out[0]] + [o[1:] for o in out[1:]])
def px(q, n): s = np.sin(np.radians(np.clip(q[:, 1], -85.05, 85.05))); return np.stack([(q[:, 0] + 180) / 360 * n, (.5 - np.log((1 + s) / (1 - s)) / (4 * np.pi)) * n], 1)
M = 4096; land = Image.new('L', (M, M)); d = ImageDraw.Draw(land)
geo = []
def walk(g):
    if g['type'] == 'GeometryCollection': [walk(q) for q in g['geometries']]
    elif g['type'] == 'Polygon': geo.append(g['arcs'])
    elif g['type'] == 'MultiPolygon': geo.extend(g['arcs'])
for g in topo['objects'].values(): walk(g)
def flat(q): # rings that cross the date line are drawn whole, three times side by side
    q = q.copy(); q[:, 0] = np.degrees(np.unwrap(np.radians(q[:, 0]))); 
    if abs(q[-1, 0] - q[0, 0]) > 180: q = np.concatenate([q, [[q[-1, 0], -89.9], [q[0, 0], -89.9]]]) # round the pole
    return [[tuple(p) for p in px(q + [o, 0], M)] for o in (-360, 0, 360)]
for poly in geo:
    for q in flat(ring(poly[0])): d.polygon(q, fill=255)
    for hole in poly[1:]:
        for q in flat(ring(hole)): d.polygon(q, fill=0)
L = np.asarray(land) > 0
def edt(m, r): # distance in pixels up to r, by growing the area
    out = np.full(m.shape, r, np.float32); cur = Image.fromarray((m * 255).astype(np.uint8)); out[m] = 0
    for k in range(1, r): 
        cur = cur.filter(ImageFilter.MaxFilter(3)); q = (np.asarray(cur) > 0) & (out == r); out[q] = k
    return out
y = (np.arange(M) + .5) / M; lat = np.pi / 2 - 2 * np.arctan(np.exp((y - .5) * 2 * np.pi)); km = 40075 / M * np.cos(lat)[:, None]
dist = (edt(~L, 14) - edt(L, 14)) * km; red = np.clip(128 + dist / 2, 0, 255).astype(np.uint8); red = np.asarray(Image.fromarray(red).resize((2048, 2048), Image.BOX))
Image.fromarray(np.stack([red, lum.astype(np.uint8), lum.astype(np.uint8) * 0], 2)).save(os.path.join(O, 'mask.webp'), quality=88, method=6)

# ---- Airports and runways ----
rd = lambda n: list(csv.DictReader(open(P(n), encoding='utf-8'))); num = lambda v, dp=0: '' if v in ('', None) else (f'{float(v):.{dp}f}'.rstrip('0').rstrip('.') if dp else str(round(float(v))))
clean = lambda s: re.sub(r'[\t\r\n]+', ' ', s or '').strip()
MIL = re.compile(r'\bair ?base\b|air force|\bAFB\b|naval air|national guard|army air|army airfield|\bAAF\b|^RAF |\bRNAS\b|\bMCAS\b|marine corps|joint base|base a[eé]rea|base a[eé]rienne|\bmilitary\b|fliegerhorst|naval base|navy|\bAir Station\b|a[eé]rodrome militaire|\bBA \d', re.I)
def surf(s):
    s = s.upper()
    for k, w in (('w', r'WATER'), ('s', r'SNOW|ICE'), ('c', r'CON|PEM|^C$|BRICK|PAVED'), ('a', r'ASP|BIT|TAR|MAC|^A$|PSP|ASFAL'), ('v', r'GVL|GRAV|GRVL|GRE\b|CORAL|LATER|MUR'), ('g', r'TURF|GRS|GRA|^G$|SOD|HERB'), ('d', r'DIRT|EARTH|SAND|CLAY|SOIL|PI[CÇ]|TIERRA|TERRA|^S$|DUST')):
        if re.search(w, s): return k
    return 'u'
def far(a, b, c, e): p = math.radians; s = math.sin(p(c - a) / 2) ** 2 + math.cos(p(a)) * math.cos(p(c)) * math.sin(p(e - b) / 2) ** 2; return 12742000 * math.asin(min(1, math.sqrt(s)))
KIND = {'large_airport': 'L', 'medium_airport': 'M', 'small_airport': 'S', 'seaplane_base': 'W'}; AP = [a for a in rd('airports.csv') if a['type'] in KIND]; by = collections.defaultdict(list); drop = 0
for r in rd('runways.csv'): 
    if r['closed'] != '1' and not re.match(r'^H\d*$', r['le_ident']): by[r['airport_ident']].append(r)
order = 'LMSW'; AP.sort(key=lambda a: (order.index(KIND[a['type']]), a['scheduled_service'] != 'yes', a['ident'])); fa, fr, spots = [], [], 0
for a in AP:
    la, lo = float(a['latitude_deg']), float(a['longitude_deg']); rows = []
    for r in by[a['ident']]:
        c = [r['le_latitude_deg'], r['le_longitude_deg'], r['he_latitude_deg'], r['he_longitude_deg']]; L_ = float(r['length_ft'] or 0) * .3048; good = all(c)
        if good:
            c = [float(v) for v in c]; l = far(*c); good = 120 < l < 7000 and far(la, lo, (c[0] + c[2]) / 2, (c[1] + c[3]) / 2) < 12000 and (not L_ or .6 < l / L_ < 1.6)
            if not good: drop += 1
        end = [num(c[0], 6), num(c[1], 6), num(r['le_elevation_ft']), num(r['le_displaced_threshold_ft']), num(c[2], 6), num(c[3], 6), num(r['he_elevation_ft']), num(r['he_displaced_threshold_ft'])] if good else [''] * 8
        rows.append([a['ident'], clean(r['le_ident']).replace(' ', ''), clean(r['he_ident']).replace(' ', ''), num(r['length_ft']), num(r['width_ft']), surf(r['surface']), '1' if r['lighted'] == '1' else '', num(r['le_heading_degT'])] + end); spots += good
    if not rows and KIND[a['type']] == 'S' and not a['iata_code'] and a['scheduled_service'] != 'yes' and not a['elevation_ft']: continue
    fl = ('s' if a['scheduled_service'] == 'yes' else '') + ('m' if MIL.search(a['name']) else '')
    fa.append([a['ident'], KIND[a['type']], fl, clean(a['name']), clean(a['municipality']), a['iso_country'], a['iata_code'], a['icao_code'] if a['icao_code'] != a['ident'] else '', num(la, 5), num(lo, 5), num(a['elevation_ft']), str(len(rows))]); fr += rows
w = lambda n, rows: open(os.path.join(O, n), 'w', encoding='utf-8').write('\n'.join('\t'.join(r) for r in rows))
w('airports.tsv', fa); w('runways.tsv', fr); print(len(fa), 'airports', len(fr), 'runways', spots, 'with surveyed ends', drop, 'with ends that do not fit, left out')

# ---- Cities, countries and borders ----
C = []
for f in json.load(open(P('ne_10m_populated_places_simple.json')))['features']:
    q = f['properties']; C.append([q['name'], q['iso_a2'], round(q['latitude'], 3), round(q['longitude'], 3), int(q['scalerank']), int(max(q['pop_max'] or 0, 0)), 1 if q['adm0cap'] else 0])
C.sort(key=lambda c: (c[4], -c[5])); K = []; seen = set()
names = {r['code']: r['name'] for r in rd('countries.csv')}
feats = json.load(open(P('ne_50m_admin_0_countries.json')))['features']
for f in feats:
    q = f['properties']; iso = q.get('ISO_A2_EH') or q['ISO_A2']; K.append([q['NAME_LONG'] if len(q['NAME_LONG']) < 26 else q['NAME'], iso, round(q['LABEL_Y'], 2), round(q['LABEL_X'], 2), int(q['LABELRANK'])])
# Lines of the borders and coasts, thinned to about 5 km
def thin(p, tol):
    keep = [0]
    for i in range(1, len(p) - 1):
        if math.hypot((p[i][0] - p[keep[-1]][0]) * math.cos(math.radians(p[i][1])), p[i][1] - p[keep[-1]][1]) > tol: keep.append(i)
    return [p[i] for i in keep + [len(p) - 1]]
B = []
t5 = json.load(open(P('countries-50m.json'))); ax, ay = t5['transform']['scale']; bx, by_ = t5['transform']['translate']; use = collections.Counter()
def count(g):
    if g['type'] == 'Polygon': [use.update([i if i >= 0 else ~i for i in r]) for r in g['arcs']]
    elif g['type'] == 'MultiPolygon': [use.update([i if i >= 0 else ~i for i in r]) for p in g['arcs'] for r in p]
for g in t5['objects']['countries']['geometries']: count(g)
for i, a in enumerate(t5['arcs']):
    if use[i] < 2: continue
    q = np.cumsum(np.array(a), 0); B.append([v for p in thin([(x * ax + bx, y * ay + by_) for x, y in q], .06) for v in (round(p[0], 2), round(p[1], 2))])
json.dump({'cities': C, 'countries': K, 'names': names, 'borders': B}, open(os.path.join(O, 'places.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(C), 'cities', len(K), 'countries', len(B), 'border lines')
