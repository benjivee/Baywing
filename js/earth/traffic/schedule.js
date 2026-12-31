// The timetable of the simulated traffic: who flies where and when, all over the Earth. It is worked out and never stored: the same
// date always gives the same flights, so an aircraft that was left behind is where it should be when the player comes back.
// Airline routes are real ones (OpenFlights, 2014), the times and flight numbers are not. No airline is named, because none of these
// flights exists: an airline flight has only its number. Everything here is simulated.
import { TYPES, perfOf } from './types.js';
import { RAD, R0, wrap, near } from '../geo.js';
import { known } from '../field.js';
const { sin, cos, min, max, floor, ceil, abs, acos, sqrt, hypot, PI } = Math, clamp = (x, a, b) => min(b, max(a, x)), DAY = 86400;
// A number from 0 to 1 that is always the same for the same three numbers
export const hash = (a, b = 0, c = 0) => { let h = Math.imul(a | 0, 0x9E3779B1) ^ Math.imul((b | 0) + 0x7F4A7C15, 0x85EBCA6B) ^ Math.imul((c | 0) + 0x165667B1, 0xC2B2AE35); h = Math.imul(h ^ h >>> 15, 0x2C1B3C6D); h = Math.imul(h ^ h >>> 12, 0x297A2D39); return ((h ^ h >>> 15) >>> 0) / 4294967296; };
export const strHash = s => { let h = 7; for (let i = 0; i < s.length; i++) h = Math.imul(h, 31) + s.charCodeAt(i) | 0; return h; };
export const DENSITY = [['Very low', .1, 40], ['Low', .25, 90], ['Medium', .5, 160], ['High', 1, 260], ['Very high', 1.5, 400]]; // name, share of the traffic of the real world (estimated), most aircraft near the player
const MOST = 1.5;
// Hour of the local day (0 to 1) at which a share q of all flights has left. Airlines start at six, cargo flies at night, pleasure flights by day
const CURVE = { P: [0, .235, .27, .30, .345, .39, .44, .49, .54, .585, .63, .675, .715, .755, .795, .84, .90, .985], C: [0, .03, .06, .09, .12, .15, .19, .25, .35, .5, .65, .75, .81, .85, .89, .92, .96, 1], B: [.2, .30, .33, .36, .39, .42, .45, .48, .51, .54, .57, .60, .63, .66, .69, .73, .78, .92], L: [.28, .34, .37, .39, .41, .43, .45, .47, .49, .52, .55, .57, .60, .62, .65, .68, .71, .78] };
const when = (k, q) => { const c = CURVE[k] || CURVE.B, i = clamp(q, 0, .99999) * (c.length - 1), j = floor(i); return c[j] + (c[j + 1] - c[j]) * (i - j); };
const vec = (la, lo) => [cos(la) * cos(lo), cos(la) * sin(lo), sin(la)];
const NAMES = { biz: 'Executive', tp: 'King', prop: 'Skylane', cargo: 'Cargo', fighter: 'Falcon', bomber: 'Titan', transport: 'Atlas', tanker: 'Texan', recon: 'Sentinel', trainer: 'Cadet' };
// Aircraft of the air bases by country. Rough: what each air force is known for, not which unit is based where
const AIR = { US: ['F16', 'F15', 'F22', 'F35', 'F18S', 'A10'], CA: ['F18S'], GB: ['EUFI', 'F35'], DE: ['EUFI', 'THWK'], IT: ['EUFI', 'THWK', 'F35'], ES: ['EUFI', 'F18S'], FR: ['RFAL', 'MIR2'], SE: ['SB39'], CZ: ['SB39'], HU: ['SB39'], BR: ['SB39'], RU: ['SU35', 'MG29', 'MG31'], CN: ['J20', 'SU35'], IN: ['RFAL', 'MG29', 'MIR2'], JP: ['F15', 'F35'], KR: ['F15', 'F16', 'F35'], AU: ['F35', 'F18S'], NO: ['F35'], FI: ['F18S'], SA: ['F15', 'EUFI', 'THWK'], GR: ['RFAL', 'MIR2', 'F16'], AE: ['MIR2', 'F16'], IL: ['F15', 'F16', 'F35'] };
const SPECIAL = { KBAD: ['B52', 2], KMIB: ['B52', 2], KDYS: ['B1', 2], KRCA: ['B1', 2], KSZL: ['B2', 1.5], KIAB: ['K46', 5], KSKA: ['K46', 4], KGSB: ['K46', 3], RODN: ['K46', 3], EGVN: ['MRTT', 4], LFMI: ['MRTT', 3], YAMB: ['MRTT', 3], KTIK: ['E3TF', 3], ETNG: ['E3TF', 3], KNIP: ['P8', 4], KNUW: ['P8', 4], EGQS: ['P8', 3], KBAB: ['U2', 1.5], KNGU: ['E2', 4], KAFF: ['T53', 40], KRND: ['T16', 14], KDLF: ['T16', 14], KCBM: ['T16', 12], EGYD: ['T53', 12] };
const GA = { US: 1, CA: .6, GB: .7, DE: .7, FR: .7, CH: .7, AT: .5, NL: .5, BE: .5, IT: .4, ES: .3, AU: .5, NZ: .5, ZA: .3, SE: .3, NO: .25, DK: .4, FI: .25, CZ: .5, PL: .3, BR: .25, AR: .2, MX: .15 };

export class Timetable {
  // air: the airports of the world. text: assets/earth/traffic.txt
  constructor(air, text) {
    const [head, ids, lines, types, ...rows] = text.split('\n'); if (!/^Contrail traffic 1/.test(head)) throw new Error('traffic list'); this.air = air; this.head = head; this.ports = ids.split(' ').map(i => air.get(i)); this.lines = lines.split(';').map(l => { return { icao: l.split('|')[0] }; }); this.kinds = types.split(' ').map(t => TYPES[t]); this.locals_ = new Map();
    const V = this.ports.map(a => a ? vec(a.lat, a.lon) : [0, 0, 1]), r36 = s => parseInt(s, 36); let n = 0; for (const r of rows) for (let i = 0; i < r.length; i++) if (r.charCodeAt(i) === 32) n++; n += rows.length;
    const F = this.from = new Uint16Array(n), T = this.to = new Uint16Array(n), L = this.line = new Int16Array(n), C = this.code = new Uint8Array(n), N = this.n3 = new Float32Array(n * 3), M = this.m3 = new Float32Array(n * 3), D = this.len = new Float32Array(n), ty = this.ty = []; const dep = [], rt = [], u = [], pr = [], dur = []; let k = 0;
    rows.forEach((row, a) => { if (!row || !this.ports[a]) return; for (const q of row.split(' ')) {
      const [to, by, tt, f] = q.split(','), b = r36(to); if (!this.ports[b]) continue; const code = by === 'C' || by === 'B' || by === 'M' ? by : 'P', A = V[a], B = V[b]; F[k] = a; T[k] = b; L[k] = code === 'P' ? r36(by) : -1; C[k] = code.charCodeAt(0); ty.push(tt.split('.').map(r36)); let x = A[1] * B[2] - A[2] * B[1], y = A[2] * B[0] - A[0] * B[2], z = A[0] * B[1] - A[1] * B[0]; const l = hypot(x, y, z) || 1; N[k * 3] = x / l; N[k * 3 + 1] = y / l; N[k * 3 + 2] = z / l; x = A[0] + B[0]; y = A[1] + B[1]; z = A[2] + B[2]; const m = hypot(x, y, z) || 1; M[k * 3] = x / m; M[k * 3 + 1] = y / m; M[k * 3 + 2] = z / m; const d = D[k] = acos(clamp(A[0] * B[0] + A[1] * B[1] + A[2] * B[2], -1, 1)) * R0;
      // Its departures of a day, each with a share of the days on which it goes
      const day = r36(f) / 20 * MOST, c = max(1, ceil(day)), h = strHash(this.ports[a].id + this.ports[b].id) + k, lon = this.ports[a].lon / (2 * PI), kind = d > 5.5e6 && code === 'P' ? 'C' : code; for (let i = 0; i < c; i++) { const t = ((when(kind, (i + hash(h, i, 1)) / c) - lon) % 1 + 1) % 1; dep.push(t * DAY); rt.push(k); u.push(hash(h, i, 2) * MOST); pr.push(day / c); const y = this.kinds[ty[k][floor(hash(h, i, 3) * ty[k].length)]]; dur.push(this.guess(y, d)); } k++; } });
    this.count = k; this.dep = Float32Array.from(dep); this.rt = Uint32Array.from(rt); this.u = Float32Array.from(u); this.pr = Float32Array.from(pr); this.dur = Float32Array.from(dur); this.first = new Uint32Array(k + 1); for (let i = 0; i < rt.length; i++) this.first[rt[i] + 1] = i + 1; for (let i = 1; i <= k; i++) this.first[i] = max(this.first[i], this.first[i - 1]);
  }
  // About how long a flight takes, from the cruise and the time that climb and approach cost
  guess(t, d) { const S = perfOf(t), c = this.v_ ||= new Map(); let v = c.get(t.fly); if (!v) c.set(t.fly, v = S.cruise.v); return d / v + (t.group === 'prop' ? 240 : 540); }
  typeOf(i) { const k = this.rt[i], L = this.ty[k], h = strHash(this.ports[this.from[k]].id + this.ports[this.to[k]].id) + k; return this.kinds[L[floor(hash(h, i - this.first[k], 3) * L.length)]]; }
  // One flight of departure number i on a day (counted from 1970)
  flight(i, day) {
    const k = this.rt[i], t = this.typeOf(i), l = this.line[k], L = l >= 0 ? this.lines[l] : null, num = L ? 7000 + floor(hash(i, 5) * 2900) : 10 + floor(hash(i, 5) * 980), from = this.ports[this.from[k]], to = this.ports[this.to[k]], w = NAMES[t.group] || 'Charter';
    return { id: `s${i}.${day}`, i, day, sim: true, type: t, cls: t.cls, from, to, stops: [], dep: day * DAY + this.dep[i], dur: this.dur[i], u: this.u[i], len: this.len[k], call: L ? `${num}` : `${w} ${num}`, spoken: L ? `Flight ${num}` : `${w} ${num}`, operator: L ? 'Airline' : t.mil ? 'Military' : t.group === 'cargo' ? 'Cargo operator' : 'Private', heavy: t.wake === 'H' || t.wake === 'J', real: !!L };
  }
  runs(i, day) { return hash(i, day, 9) < this.pr[i]; }
  // Every flight in the air (or a little before or after) at a time, in the whole world. fn(i, day, how far along 0 to 1). part: [from, to] of the list
  aloft(t, dens, fn, a = 0, b = this.rt.length, pre = 0, post = 0) { const D = floor(t / DAY), s = t - D * DAY; for (let i = a; i < b; i++) { if (this.u[i] >= dens) continue; for (let j = 0; j < 2; j++) { const x = s + j * DAY - this.dep[i]; if (x < -pre || x > this.dur[i] + post) continue; if (this.runs(i, D - j)) fn(i, D - j, clamp(x / this.dur[i], 0, 1)); } } }
  // Flights that are or will soon be within a distance of a place. The route has to pass there, and the aircraft has to be about there now
  around(lat, lon, r, t, dens, pre = 1500, post = 300) {
    const p = vec(lat, lon), out = [], q = sin(min(1.5, r / R0)), N = this.n3, M = this.m3, D = floor(t / DAY), s = t - D * DAY, V = this.pv ||= this.ports.map(a => vec(a.lat, a.lon)), cr = cos(min(PI, r / R0));
    for (let k = 0; k < this.count; k++) {
      if (abs(p[0] * N[k * 3] + p[1] * N[k * 3 + 1] + p[2] * N[k * 3 + 2]) > q) continue; if (p[0] * M[k * 3] + p[1] * M[k * 3 + 1] + p[2] * M[k * 3 + 2] < cos(min(PI, this.len[k] / 2 / R0 + r / R0))) continue; const A = V[this.from[k]], B = V[this.to[k]];
      for (let i = this.first[k]; i < this.first[k + 1]; i++) { if (this.u[i] >= dens) continue; for (let j = 0; j < 2; j++) { const x = s + j * DAY - this.dep[i]; if (x < -pre || x > this.dur[i] + post || !this.runs(i, D - j)) continue; const f = this.along(x, this.dur[i], this.len[k]), w = this.len[k] / R0, sw = sin(w) || 1, a = sin((1 - f) * w) / sw, b = sin(f * w) / sw, c = (A[0] * a + B[0] * b) * p[0] + (A[1] * a + B[1] * b) * p[1] + (A[2] * a + B[2] * b) * p[2]; if (c > cr) out.push(Object.assign(this.flight(i, D - j), { near: acos(min(1, c)) * R0 })); } }
    } return out;
  }
  // Share of the way after x seconds: slower in the climb and on the approach
  along(x, dur, len) { const e = min(.2, 420 / dur), f = clamp(x / dur, 0, 1), k = 1 - e; return f < e ? f * f / (2 * e) / k : f > 1 - e ? 1 - (1 - f) ** 2 / (2 * e) / k : (f - e / 2) / k; }
  // Place on the great circle. o: [latitude, longitude, course]
  spot(i, day, t, o) { const k = this.rt[i], V = this.pv ||= this.ports.map(a => vec(a.lat, a.lon)), A = V[this.from[k]], B = V[this.to[k]], w = this.len[k] / R0, sw = sin(w) || 1, f = this.along(t - day * DAY - this.dep[i], this.dur[i], this.len[k]), a = sin((1 - f) * w) / sw, b = sin(f * w) / sw, x = A[0] * a + B[0] * b, y = A[1] * a + B[1] * b, z = A[2] * a + B[2] * b, N = this.n3, h = hypot(x, y) || 1e-9; o[0] = Math.atan2(z, h); o[1] = Math.atan2(y, x); const e = [N[k * 3 + 1] * z - N[k * 3 + 2] * y, N[k * 3 + 2] * x - N[k * 3] * z, N[k * 3] * y - N[k * 3 + 1] * x]; o[2] = Math.atan2((-y * e[0] + x * e[1]) / h, (-z * x * e[0] - z * y * e[1]) / h + h * e[2]); return o; }

  // ---- Flights that come back to where they began: lessons and trips at small airfields, sorties, tankers and patrols of air bases ----
  local(a, day) {
    const key = a.id + day; let L = this.locals_.get(key); if (L) return L; if (this.locals_.size > 3000) this.locals_.clear(); L = []; this.locals_.set(key, L); const R = known(a), long = R.reduce((m, r) => max(m, r.len), 0); if (!long || a.type === 'W') return L; const h = strHash(a.id), sp = SPECIAL[a.id], lon = a.lon / (2 * PI), put = (t, n, dist, legs, name) => { const c = max(1, ceil(n * MOST)), p = n * MOST / c; for (let i = 0; i < c; i++) { const j = L.length; if (hash(h, day * 64 + j, 1) >= p) { L.push(null); continue; }
      const T = TYPES[t(hash(h, j, day + 2))], t0 = ((when('L', (i + hash(h, j, day + 3)) / c) - lon) % 1 + 1) % 1 * DAY, D = dist * (.5 + hash(h, j, day + 4)), b0 = hash(h, j, day + 5) * 2 * PI, stops = [], S = perfOf(T); let len = 0, la = a.lat, lo = a.lon; const go = (br, d) => { const A = a.lat + cos(br) * d / R0, B = wrap(a.lon + sin(br) * d / R0 / max(.1, cos(a.lat))); len += near(la, lo, A, B); la = A; lo = B; stops.push({ lat: A, lon: B, name: 'Turning point' }); }; if (legs > 3) for (let q = 0; q < legs; q++) go(b0 + (q % 2 ? .5 : 0), D * (q % 2 ? 1.35 : 1)); else { go(b0, D); if (legs > 2) go(b0 + .5, D * 1.1); go(b0 + .9, D * .8); } len += near(la, lo, a.lat, a.lon); if (max(...stops.map(s => abs(s.lat))) > 1.45) continue;
      const num = 10 + floor(hash(h, j, 7) * 89), nm = name || NAMES[T.group]; L.push({ id: `l${a.id}.${j}.${day}`, day, sim: true, local: true, type: T, cls: T.cls, from: a, to: a, stops, dep: day * DAY + t0, dur: len / S.cruise.v + 420, u: hash(h, j, 8) * MOST, len, call: `${nm} ${num}`, spoken: `${nm} ${num}`, operator: T.mil ? 'Military' : 'Private', heavy: T.wake === 'H', real: false }); } }, one = L => q => L[floor(q * L.length)];
    if (a.mil) { if (sp) { const g = TYPES[sp[0]].group; put(() => sp[0], sp[1], g === 'trainer' ? 4e4 : g === 'bomber' ? 5e5 : 2.6e5, g === 'tanker' || g === 'recon' ? 8 : 3); } if (long > 2000 && (!sp || TYPES[sp[0]].group === 'tanker')) { const F = AIR[a.cc] || (long > 2300 ? ['F16'] : null); if (F) put(one(a.cc === 'US' ? [F[floor(hash(h, 11) * F.length)]] : F), a.type === 'S' ? 1.5 : 6, 1.6e5, 3); } if (a.cc === 'US' && long > 2400 && hash(h, 12) < .12) put(() => 'K46', 2, 2.6e5, 8); }
    else { const g = GA[a.cc] ?? .06, soft = R.every(r => /^[gdvs]$/.test(r.s)), n = g * (a.type === 'L' ? 3 : a.type === 'M' ? long > 1200 ? 22 : 12 : soft ? 1.1 : long > 900 ? 7 : 3), K = soft || long < 600 ? ['PA18', 'C172', 'C152', 'DHC2'] : ['C172', 'C172', 'P28A', 'C152', 'SR22', 'DA40', 'BE35']; if (n > .05) put(one(K), n, 2.6e4, 3); } return L;
  }
  localsAround(lat, lon, r, t, dens, pre = 900) { const out = [], D = floor(t / DAY); for (const [d, a] of this.air.near(lat, lon, r + 1e5, a => a.rw.length > 0 && a.type !== 'W')) for (const day of [D, D - 1]) for (const f of this.local(a, day)) if (f && f.u < dens && t > f.dep - pre && t < f.dep + f.dur + 300) { if (d > r && !a.mil) continue; f.near = min(d, 1e6); out.push(f); } return out; }
}
void sqrt; void RAD;
