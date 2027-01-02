# Makes assets/earth/helipads.tsv: the helipads at the airports of airports.tsv.
#   python3 -I tools/earth/helipads.py SOURCES assets/earth
# SOURCES holds air.parquet, the rows of Overture Maps (theme base, type infrastructure, subtype airport; from OpenStreetMap, ODbL) with the
# columns id, class, surface, source_tags, geometry, and runways.csv of OurAirports (public domain) for pads that are not on the map.
# One line per airport: ident, then lat,lon,size in metres,surface,heading of a side,name for each pad, split by semicolons. Size 0: not known.
# A pad counts when it lies inside the area of the airport, or close to one of its runways where no area is drawn. Pads on roofs are left out.
import collections, csv, math, os, re, sys
import pyarrow.parquet as pq
from shapely import STRtree, from_wkb
from shapely.affinity import scale
S, O = sys.argv[1], sys.argv[2]; num = lambda v: float(v) if v else None
def far(a, b, c, e): return math.hypot((a - c) * 111320, (b - e) * 111320 * math.cos(math.radians(a)))
lines = lambda n: [l.rstrip('\n').split('\t') for l in open(os.path.join(O, n), encoding='utf-8')]
AP = {a[0]: (float(a[8]), float(a[9]), a[1]) for a in lines('airports.tsv')}; RW = collections.defaultdict(list)
for r in lines('runways.tsv'):
    if r[8]: RW[r[0]].append((float(r[8]), float(r[9]), float(r[12]), float(r[13]), max(18, (num(r[4]) or 0) * .3048)))
def strip(la, lo, r): # metres from the middle line of a runway
    k = math.cos(math.radians(la)); X = lambda a, b: ((b - lo) * 111320 * k, (a - la) * 111320); (x, y), (p, q) = X(r[0], r[1]), X(r[2], r[3]); dx, dy = p - x, q - y; t = max(0, min(1, -(x * dx + y * dy) / (dx * dx + dy * dy or 1))); return math.hypot(x + dx * t, y + dy * t)
T = pq.read_table(os.path.join(S, 'air.parquet'), columns=['class', 'surface', 'source_tags', 'geometry']).to_pylist()
for r in T: r['g'] = from_wkb(r['geometry']); r['t'] = dict(r['source_tags'] or [])
areas = [r['g'] for r in T if r['class'] not in ('helipad', 'heliport') and r['g'].geom_type in ('Polygon', 'MultiPolygon')]; tree = STRtree(areas)
from shapely import points
ids = [k for k in AP if AP[k][2] != 'W']; pt = points([(AP[k][1], AP[k][0]) for k in ids]); own = collections.defaultdict(list)
for i, j in zip(*tree.query(pt, predicate='dwithin', distance=.004)): own[j].append(ids[i])
grid = collections.defaultdict(list)
for k in ids: grid[(math.floor(AP[k][0] * 10), math.floor(AP[k][1] * 10))].append(k)
def surf(s, t):
    s = (s or t.get('surface') or '').lower()
    for k, w in (('c', 'concrete|paving|sett'), ('g', 'grass'), ('v', 'gravel|compact|pebble'), ('d', 'dirt|ground|earth|sand|unpaved|soil'), ('a', 'asphalt|paved|tar'), ('m', 'metal|wood')):
        if re.search(w, s): return k
    return ''
out = collections.defaultdict(list); drop = collections.Counter()
for r in T:
    if r['class'] != 'helipad': continue
    t, g = r['t'], r['g']; c = g.centroid; la, lo = c.y, c.x
    if t.get('location') in ('roof', 'rooftop') or t.get('rooftop') == 'yes' or t.get('disused') == 'yes' or t.get('abandoned') == 'yes': drop['roof or closed'] += 1; continue
    near = {k for j in tree.query(c, predicate='within') for k in own.get(j, [])}
    if not near: near = {k for i in (-1, 0, 1) for j in (-1, 0, 1) for k in grid.get((math.floor(la * 10) + i, math.floor(lo * 10) + j), []) if any(strip(la, lo, q) < 200 for q in RW[k])}
    if not near: continue
    k = min(near, key=lambda k: min([strip(la, lo, q) for q in RW[k]] + [far(la, lo, *AP[k][:2])]))
    if far(la, lo, *AP[k][:2]) > 6000: drop['far'] += 1; continue
    if any(strip(la, lo, q) < q[4] / 2 + 8 for q in RW[k]): drop['on a runway'] += 1; continue
    size = hdg = 0
    if g.geom_type != 'Point':
        q = list(scale(g, math.cos(math.radians(la)) * 111320, 111320, origin=c).minimum_rotated_rectangle.exterior.coords) if g.area > 0 else []
        if q: a, b = math.dist(q[0], q[1]), math.dist(q[1], q[2]); size = min(a, b); hdg = round(math.degrees(math.atan2(q[1][0] - q[0][0], q[1][1] - q[0][1]))) % 90
        if size < 4 or size > 120: drop['size'] += 1; continue
        if len(g.geoms[0].exterior.coords if g.geom_type == 'MultiPolygon' else g.exterior.coords) > 6: hdg = ''  # round, or with cut corners
    L = out[k]
    if any(far(la, lo, q[0], q[1]) < 9 for q in L): drop['twice'] += 1; continue
    L.append((la, lo, round(size), surf(r['surface'], t), hdg, re.sub(r'[^\w /.-]', '', (t.get('ref') or ''))[:8].strip()))
m = 0
for r in csv.DictReader(open(os.path.join(S, 'runways.csv'), encoding='utf-8')):
    k = r['airport_ident']
    if k not in AP or AP[k][2] == 'W' or r['closed'] == '1' or not re.match(r'^H\w?$', r['le_ident']) or not r['le_latitude_deg'] or not r['le_longitude_deg']: continue
    la, lo = float(r['le_latitude_deg']), float(r['le_longitude_deg'])
    if far(la, lo, *AP[k][:2]) > 5000 or any(far(la, lo, q[0], q[1]) < 60 for q in out[k]) or any(strip(la, lo, q) < q[4] / 2 + 8 for q in RW[k]): continue
    out[k].append((la, lo, round(min(num(r['width_ft']) or 0, num(r['length_ft']) or 0) * .3048), 'c' if re.match('CON|PEM', r['surface'].upper()) else 'a' if r['surface'].upper().startswith('ASP') else '', '', r['le_ident'])); m += 1
F = [k + '\t' + ';'.join(','.join([f'{q[0]:.6f}'.rstrip('0'), f'{q[1]:.6f}'.rstrip('0'), str(q[2]), q[3], str(q[4]), q[5]]) for q in sorted(out[k], key=lambda q: far(q[0], q[1], *AP[k][:2]))[:40]) for k in sorted(out) if out[k]]
open(os.path.join(O, 'helipads.tsv'), 'w', encoding='utf-8').write('\n'.join(F)); print(len(F), 'airports,', sum(l.count(';') + 1 for l in F), 'pads,', m, 'only from OurAirports, left out:', dict(drop)); print(collections.Counter(AP[k][2] for k in out if out[k]))
