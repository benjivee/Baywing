// The airports of the world (OurAirports) with their runways, and the search over airports, cities and countries.
import { RAD, near, mercX, mercY } from './geo.js';
const FT = .3048, G = 256, ROOT = new URL('../../assets/earth/', import.meta.url).href;
export const TYPES = { L: 'Large airport', M: 'Regional airport', S: 'Small airfield', W: 'Seaplane base' }, SURF = { a: 'asphalt', c: 'concrete', g: 'grass', d: 'earth', v: 'gravel', w: 'water', s: 'snow or ice', u: 'surface not known' };
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’'.]/g, '').replace(/[-–/(),]/g, ' ');
export class Airports {
  // read(name) returns the text of a file, so that the tests can use it without a browser
  async load(read = n => fetch(ROOT + n).then(r => { if (!r.ok) throw new Error(n); return r.text(); })) {
    const [a, r, p, extra, pads] = await Promise.all([...['airports.tsv', 'runways.tsv', 'places.json'].map(read), read('facilities.tsv').catch(() => ''), read('helipads.tsv').catch(() => '')]), n = v => v === '' ? null : +v; this.all = []; this.by = new Map(); this.grid = new Map();
    for (const l of a.split('\n')) { const c = l.split('\t'), o = { id: c[0], type: c[1], sched: c[2].includes('s'), mil: c[2].includes('m'), name: c[3], city: c[4], cc: c[5], iata: c[6], icao: c[7] || (/^[A-Z]{4}$/.test(c[0]) ? c[0] : ''), lat: +c[8] * RAD, lon: +c[9] * RAD, elev: c[10] === '' ? null : +c[10] * FT, rw: [] }; this.all.push(o); this.by.set(o.id, o); }
    for (const l of r.split('\n')) { const c = l.split('\t'), o = this.by.get(c[0]); if (!o) continue; const ok = c[8] !== ''; o.rw.push({ le: c[1], he: c[2], len: (n(c[3]) || 0) * FT, w: (n(c[4]) || 0) * FT, s: c[5], lit: c[6] === '1', hdg: n(c[7]), ok, a: ok ? [+c[8] * RAD, +c[9] * RAD] : null, b: ok ? [+c[12] * RAD, +c[13] * RAD] : null, ea: c[10] === '' ? null : +c[10] * FT, eb: c[14] === '' ? null : +c[14] * FT, da: (n(c[11]) || 0) * FT, db: (n(c[15]) || 0) * FT }); }
    // Towers, radio and the published condition of the runways (tools/earth/facilities.py). fac: letters t, a, i, n. r.cond: e, g, f, p or x
    for (const l of extra.split('\n')) { const [id, f, c] = l.split('\t'), o = this.by.get(id); if (!o) continue; o.fac = f; for (const q of c ? c.split(',') : []) { const [le, k] = q.split(':'), w = o.rw.find(v => v.le === le); if (w) w.cond = k; } }
    // Helipads (tools/earth/helipads.py). size in metres, 0 when it is not known. hdg: direction of a side in degrees, null for a round one
    for (const l of pads ? pads.split('\n') : []) { const [id, q] = l.split('\t'), o = this.by.get(id); if (o && q) o.pads = q.split(';').map(v => { const c = v.split(','); return { lat: +c[0] * RAD, lon: +c[1] * RAD, size: +c[2], s: c[3], hdg: n(c[4]), name: c[5] }; }); }
    for (const o of this.all) { const k = this.key(mercX(o.lon), mercY(o.lat)); let g = this.grid.get(k); if (!g) this.grid.set(k, g = []); g.push(o); }
    const P = JSON.parse(p); this.names = P.names; this.cities = P.cities.map(c => ({ city: 1, name: c[0], cc: c[1], lat: c[2] * RAD, lon: c[3] * RAD, rank: c[4], pop: c[5], cap: c[6] })); this.countries = P.countries.map(c => ({ country: 1, name: c[0], cc: c[1], lat: c[2] * RAD, lon: c[3] * RAD, rank: c[4] })); this.borders = P.borders; return this;
  }
  key(x, y) { return Math.floor(Math.min(.999999, Math.max(0, y)) * G) * G + Math.floor(((x % 1) + 1) % 1 * G); }
  land(a) { return this.names[a.cc] || a.cc; }
  get(id) { return this.by.get(id) || null; }
  // Airports within a distance in metres, nearest first
  near(lat, lon, d, use = () => true) { const x = mercX(lon), y = mercY(lat), k = d / (40075016 * Math.max(.05, Math.cos(lat))) * 1.02, out = [], n = Math.min(G / 2, Math.ceil(k * G)), i0 = Math.floor(x * G), j0 = Math.floor(y * G); for (let j = Math.max(0, j0 - n); j <= Math.min(G - 1, j0 + n); j++) for (let i = i0 - n; i <= i0 + n - (2 * n >= G ? 1 : 0); i++) for (const o of this.grid.get(j * G + ((i % G) + G) % G) || []) if (use(o)) { const q = near(lat, lon, o.lat, o.lon); if (q <= d) out.push([q, o]); } return out.sort((a, b) => a[0] - b[0]); }
  // Everything whose name or code fits the words
  search(text, max = 40, use = () => true) {
    const q = plain(text).trim(), w = q.split(/\s+/); if (!q) return []; const C = q.toUpperCase().replace(/\s/g, ''), out = [], T = { L: 0, M: 2, S: 4, W: 5 };
    for (const o of this.all) { let s; if (o.id === C || o.icao === C || o.iata && o.iata === C) s = -20; else { const n = o.pn ||= plain(o.name), c = o.pc ||= plain(o.city), hay = o.ph ||= ` ${o.id.toLowerCase()} ${o.iata.toLowerCase()} ${n} ${c} ${plain(this.names[o.cc] || '')} `; if (!w.every(v => hay.includes(' ' + v) || v === 'st' && hay.includes(' saint'))) { if (q.length < 3 || !hay.includes(q)) continue; s = 6; } else s = c === q ? -3 : n.startsWith(q) ? -2 : c.startsWith(q) ? -1 : 1; } if (use(o)) out.push([s + T[o.type] - (o.sched ? 1 : 0) + (o.rw.some(r => r.ok) ? 0 : 1), o]); }
    for (const o of this.cities) { const n = o.pn ||= plain(o.name); if (n.startsWith(q)) out.push([(n === q ? -6 : 0) + o.rank * .5, o]); } for (const o of this.countries) { const n = o.pn ||= plain(o.name); if (n.startsWith(q) || n.includes(' ' + q)) out.push([n === q ? -9 : -1, o]); }
    return out.sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length).slice(0, max).map(r => r[1]);
  }
}
export const codeOf = a => a.icao || a.id;
