"""Makes a copy of the game for hosts that take only a few hundred files: every map made by tools/lands.py becomes one file.
Usage: python3 pack.py OUT_DIR"""
import base64, json, os, re, shutil, sys
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); OUT = sys.argv[1]; MAPS = 'euro winter desert alps jungle med tropic arctic'.split(); SKIP = ['earth']  # the real Earth needs map servers, which such hosts block
TYPE = {'png': 'image/png', 'webp': 'image/webp', 'json': 'application/json'}
for d in ('js', 'vendor', 'assets'): shutil.copytree(f'{ROOT}/{d}', f'{OUT}/{d}', dirs_exist_ok=True, ignore=lambda p, n: [x for x in n if os.path.basename(p) == 'assets' and x in MAPS + SKIP])
shutil.copy(f'{ROOT}/style.css', OUT); s = open(f'{ROOT}/index.html').read(); assert '<html lang="en">' in s; open(f'{OUT}/index.html', 'w').write(s.replace('<html lang="en">', '<html lang="en" data-packed="1">', 1))
for m in MAPS:
    A = f'{ROOT}/assets/{m}'; L = sorted(os.path.relpath(os.path.join(r, n), A) for r, _, f in os.walk(A) for n in f); os.makedirs(f'{OUT}/assets/{m}', exist_ok=True)
    with open(f'{OUT}/assets/{m}/pack.json', 'w') as o: o.write('[\n' + ',\n'.join(json.dumps([n, TYPE[n.rsplit('.', 1)[1]], base64.b64encode(open(f'{A}/{n}', 'rb').read()).decode()]) for n in L) + '\n]')
C = f'{OUT}/assets/hangar/cover'; I = re.search(r"IDS = '([^']*)'", open(f'{ROOT}/js/cover.js').read())[1].split(); shutil.rmtree(C); os.makedirs(C)  # the loading screen pictures, five to a file
for n in range(0, len(I), 5): json.dump({k: 'data:image/webp;base64,' + base64.b64encode(open(f'{ROOT}/assets/hangar/cover/{k}.webp', 'rb').read()).decode() for k in I[n:n + 5]}, open(f'{C}/{n // 5}.json', 'w'))
