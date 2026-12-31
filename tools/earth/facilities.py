# Makes assets/earth/facilities.tsv: what else OurAirports (public domain) says about an airport and its runways.
#   python3 -I tools/earth/facilities.py SOURCES assets/earth
# SOURCES holds airport-frequencies.csv, navaids.csv and runways.csv. One line per airport: ident, flags, runway conditions.
# Flags: t control tower, a approach control, i weather by radio (ATIS, AWOS or ASOS), n radio beacon (VOR, NDB, TACAN) at the airport.
# Conditions are the letters that American airports publish with the surface: e excellent, g good, f fair, p poor, x failed. Nothing is guessed.
import collections, csv, os, re, sys
S, O = sys.argv[1], sys.argv[2]; rd = lambda n: csv.DictReader(open(os.path.join(S, n), encoding='utf-8'))
have = {l.split('\t')[0] for l in open(os.path.join(O, 'airports.tsv'), encoding='utf-8')}; F = collections.defaultdict(set); C = collections.defaultdict(list)
for r in rd('airport-frequencies.csv'):
    t = r['type'].upper().strip()
    if re.match(r'TWR|TOWER', t): F[r['airport_ident']].add('t')
    elif re.match(r'APP|A/D|DEP', t): F[r['airport_ident']].add('a')
    elif re.match(r'ATIS|AWOS|ASOS', t): F[r['airport_ident']].add('i')
for r in rd('navaids.csv'):
    if r['associated_airport']: F[r['associated_airport']].add('n')
for r in rd('runways.csv'):
    m = re.search(r'-([EGFPX])$', r['surface'].upper().strip()) or re.search(r'-(EXCELLENT|GOOD|FAIR|POOR|FAILED)$', r['surface'].upper().strip())
    if m and r['closed'] != '1': C[r['airport_ident']].append(r['le_ident'].replace(' ', '') + ':' + {'EXCELLENT': 'e', 'GOOD': 'g', 'FAIR': 'f', 'POOR': 'p', 'FAILED': 'x'}.get(m[1], m[1].lower()))
L = ['\t'.join([k, ''.join(sorted(F[k])), ','.join(C[k])]) for k in sorted(have) if F.get(k) or C.get(k)]
open(os.path.join(O, 'facilities.tsv'), 'w', encoding='utf-8').write('\n'.join(L)); print(len(L), 'airports,', sum('t' in F[k] for k in have if k in F), 'with a tower,', sum(len(C[k]) for k in have if k in C), 'runways with a condition')
