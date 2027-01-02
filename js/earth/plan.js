// The route planner. It turns a list of places and two runways into a flight path that one particular aircraft can fly: along the
// runway and straight ahead, round arcs of a radius that fits its speed and bank, along great circles, down at a slope it can
// hold, and in on the centreline of the runway. It knows nothing of the screen or of three.js, so the tests run it as it is.
//
// Bearings are true, in radians. Positions are latitude and longitude in radians, distances and heights in metres.
import { Chart, Leg, wrap, RAD, R0, A as RE, E2 } from './geo.js';
import { GS, meanWind } from './perf.js';
const { min, max, abs, hypot, sin, cos, tan, atan2, acos, sqrt, PI, ceil, floor, round } = Math, clamp = (x, a, b) => min(b, max(a, x)), T2 = 2 * PI, mod = a => ((a % T2) + T2) % T2;

// Distance and course at the start between two places on the ellipsoid. Quick for short pieces, exact for long ones
function to2(la1, lo1, la2, lo2) { const m = (la1 + la2) / 2, sm = sin(m), cm = cos(m), w = 1 - E2 * sm * sm, N = RE / sqrt(w), n = (la2 - la1) * N * (1 - E2) / w, dl = wrap(lo2 - lo1), e = dl * N * cm, d = hypot(n, e); if (d > 6e4 || cm < .02) { const l = new Leg(la1, lo1, la2, lo2); return [l.length, l.start]; } return [d, atan2(e, n) - dl * sm / 2]; }
export const near = (...a) => to2(...a)[0], bearing = (...a) => to2(...a)[1];

// ---- Runways ----
// Ends of the runways of an airport whose position is known. The direction comes from the surveyed ends, never from the number.
// src: survey (OurAirports) or map (drawn in OpenStreetMap). odd: the name of the runway does not fit its direction
export function endsOf(a, usable) {
  const id = a.icao || a.id, L = []; for (const r of a.rwx || usable(a)) { if (!r.a || !r.b) continue; const l = new Leg(...r.a, ...r.b), w = r.w > 5 ? min(80, r.w) : 0; for (const k of [0, 1]) { const p = k ? r.b : r.a, q = k ? r.a : r.b, d = (k ? r.db : r.da) || 0, disp = d < l.length * .4 ? d : 0, crs = k ? wrap(l.end + PI) : l.start, t = disp ? l.at(k ? l.length - disp : disp) : p, name = k ? r.he : r.le, n = parseInt(name, 10); L.push({ id: `${id} ${name}`, ap: id, rwy: name, lat: t[0], lon: t[1], start: p, stop: q, crs, len: l.length - disp, full: l.length, w, elev: (k ? r.eb : r.ea) ?? (k ? r.ea : r.eb) ?? a.elev ?? 0, noElev: (r.ea ?? r.eb ?? a.elev ?? null) === null, soft: /^[gdvsw]$/.test(r.s), s: r.s, src: r.drawn ? 'map' : 'survey', odd: n > 0 && n <= 36 && abs(wrap(n * 10 * RAD - crs)) > 60 * RAD && abs(a.lat) < 1.2 }); } } return L;
}
// Runways that are listed but whose position is not known. They are named to the pilot and never used for a path
export const unplaced = a => a.rw.filter(r => !r.ok && r.s !== 'w' && !(a.rwx || []).some(q => q.drawn && (q.le === r.le || q.he === r.le)));
// Headwind and crosswind (from the right) on a runway, in m/s
export function windOn(e, wind) { return { head: -(wind[0] * sin(e.crs) + wind[1] * cos(e.crs)), cross: -(wind[0] * cos(e.crs) - wind[1] * sin(e.crs)) }; }
// Runways from best to worst for this aircraft in this wind: long enough first, then into the wind with little crosswind
export function rank(L, perf, wind, want) {
  return L.map(e => { const { head, cross } = windOn(e, wind), len = e.len || 0, s = perf.s, short = len < perf.need, soft = e.soft && s.kind !== 'light' && !s.vtol; let q = min(1, len / perf.need) * 60 + min(8, len / 500) - (short ? 10 : 0) - (soft ? 25 : 0) + head * 2 - max(0, -head - 2.5) * 5 - max(0, abs(cross) - perf.cross * .5) * 2 - (e.w && e.w < s.gear.mains.at(-1)[0] * 5 ? 12 : 0); if (want !== undefined) q += 3 * cos(e.crs - want); return { e, q, head, cross, short, soft, tail: head < -5, side: abs(cross) > perf.cross }; }).sort((a, b) => b.q - a.q);
}

// ---- Turns in the plane ----
// Shortest paths of arcs and straight lines between two places with given headings (Dubins), in units of the radius.
// x and y as on graph paper, angles against the clock
function dubins(d, a, b) {
  const sa = sin(a), sb = sin(b), ca = cos(a), cb = cos(b), cab = cos(a - b), out = [], turn = v => { v = mod(v); return v > T2 - 1e-7 ? 0 : v; }, add = (w, t, p, q) => out.push({ w, t: turn(t), p, q: turn(q) });
  { const p2 = 2 + d * d - 2 * cab + 2 * d * (sa - sb), k = atan2(cb - ca, d + sa - sb); if (p2 >= 0) add('LSL', k - a, sqrt(p2), b - k); }
  { const p2 = 2 + d * d - 2 * cab + 2 * d * (sb - sa), k = atan2(ca - cb, d - sa + sb); if (p2 >= 0) add('RSR', a - k, sqrt(p2), k - b); }
  { const p2 = d * d - 2 + 2 * cab + 2 * d * (sa + sb); if (p2 >= 0) { const p = sqrt(p2), k = atan2(-ca - cb, d + sa + sb) - atan2(-2, p); add('LSR', k - a, p, k - b); } }
  { const p2 = d * d - 2 + 2 * cab - 2 * d * (sa + sb); if (p2 >= 0) { const p = sqrt(p2), k = atan2(ca + cb, d - sa - sb) - atan2(2, p); add('RSL', a - k, p, b - k); } }
  { const v = (6 - d * d + 2 * cab + 2 * d * (sa - sb)) / 8; if (abs(v) <= 1) { const p = T2 - acos(v), t = turn(a - atan2(ca - cb, d - sa + sb) + p / 2); add('RLR', t, p, a - b - t + p); } }
  { const v = (6 - d * d + 2 * cab + 2 * d * (sb - sa)) / 8; if (abs(v) <= 1) { const p = T2 - acos(v), t = turn(-a - atan2(ca - cb, d + sa - sb) + p / 2); add('LRL', t, p, b - a - t + p); } }
  return out;
}
// The pieces of such a path: [turn (-1 left, 0 straight, 1 right), length in metres]
const TURN = { L: -1, S: 0, R: 1 };
const parts = (d, R) => [d.t, d.p, d.q].map((v, i) => [TURN[d.w[i]], v * R]).filter(p => p[1] > .5);
const go = (x, y, h, t, l, R) => t ? [x + t * R * (cos(h) - cos(h + t * l / R)), y - t * R * (sin(h) - sin(h + t * l / R)), h + t * l / R] : [x + sin(h) * l, y + cos(h) * l, h];
// The same between places on the ground with headings of the compass (x east, y north). Each path is followed to see that it arrives
export function curves(x0, y0, h0, x1, y1, h1, R) {
  const th = atan2(y1 - y0, x1 - x0), d = hypot(x1 - x0, y1 - y0) / R; return dubins(d, mod(PI / 2 - h0 - th), mod(PI / 2 - h1 - th)).map(q => { const L = parts(q, R); let p = [x0, y0, h0]; for (const [t, l] of L) p = go(...p, t, l, R); return hypot(p[0] - x1, p[1] - y1) < R * .01 + 1 && abs(wrap(p[2] - h1)) < .02 ? { len: (q.t + q.p + q.q) * R, L, w: q.w } : null; }).filter(Boolean).sort((a, b) => a.len - b.len);
}

// ---- The path ----
const KM = 1000;
export class Path {
  constructor() { this.n = []; this.fix = []; this.length = 0; }
  // k: what this piece is. c: curvature, positive to the right (1/m)
  add(lat, lon, k, c = 0) { const p = this.n.at(-1); if (p) { const d = near(p.lat, p.lon, lat, lon); if (d < .5) { p.k = k; p.c = c || p.c; return p; } this.length += d; } const q = { lat, lon, k, c, d: this.length, y: 0, v: 0 }; this.n.push(q); return q; }
  mark(name, type, o = {}) { const f = { name, type, d: this.length, lat: this.n.at(-1).lat, lon: this.n.at(-1).lon, ...o }; this.fix.push(f); return f; }
  // Index of the last node at or before d
  idx(d) { const n = this.n; let a = 0, b = n.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (n[m].d <= d) a = m; else b = m; } return a; }
  at(d) { const n = this.n, i = this.idx(d), a = n[i], b = n[i + 1] || a, k = b.d > a.d ? clamp((d - a.d) / (b.d - a.d), 0, 1) : 0; if (b.d - a.d > 3e4) { const l = new Leg(a.lat, a.lon, b.lat, b.lon); return l.at(l.length * k); } return [a.lat + (b.lat - a.lat) * k, a.lon + wrap(b.lon - a.lon) * k]; }
  val(d, f) { const n = this.n, i = this.idx(d), a = n[i], b = n[i + 1] || a, k = b.d > a.d ? clamp((d - a.d) / (b.d - a.d), 0, 1) : 0; return a[f] + (b[f] - a[f]) * k; }
  // True course at d
  crs(d) { const n = this.n, i = min(n.length - 2, this.idx(d)), a = n[i], b = n[i + 1]; if (!b) return 0; if (b.d - a.d > 3e4) { const p = this.at(d), q = this.at(min(this.length, d + 500)); return d + 1 < b.d ? bearing(...p, ...q) : bearing(a.lat, a.lon, b.lat, b.lon); } return bearing(a.lat, a.lon, b.lat, b.lon) + (b.c || 0) * (d - (a.d + b.d) / 2); }
  kind(d) { return this.n[min(this.n.length - 1, this.idx(d) + 1)]?.k; }
  // Tightest turn between two distances (radius in metres)
  tight(a, b) { let c = 0; for (let i = this.idx(a); i < this.n.length && this.n[i].d < b; i++) c = max(c, abs(this.n[i].c)); return c ? 1 / c : Infinity; }
}
// A place with a direction, from which the path goes on
const pose = (lat, lon, h) => ({ lat, lon, h });
const ahead = (p, d) => { const c = new Chart(p.lat, p.lon, 0), q = c.ll(sin(p.h) * d, -cos(p.h) * d); return pose(q[0], q[1], d ? wrap(bearing(q[0], q[1], p.lat, p.lon) + (d > 0 ? PI : 0)) : p.h); };
// Lays pieces of a plane path on the ground, on a chart around the pose
function lay(P, p, L, R, k) {
  const C = new Chart(p.lat, p.lon, 0); let q = [0, 0, p.h]; for (const [t, l] of L) { const n = max(1, ceil(t ? max(l / R / .09, l / 4000) : l / 4000)); for (let i = 1; i <= n; i++) { const e = go(...q, t, l * i / n, R), g = C.ll(e[0], -e[1]); P.add(g[0], g[1], t ? k.turn : k.line, t / R); } q = go(...q, t, l, R); }
  const g = C.ll(q[0], -q[1]); return pose(g[0], g[1], wrap(q[2] - C.north(q[0], -q[1])));
}
// Turns on to the great circle to a place. Returns the turn: side, angle and where it ends
function aimAt(p, to, R) {
  let best = null; const C = new Chart(p.lat, p.lon, 0); for (const t of [1, -1]) { let th = mod(t * wrap(bearing(p.lat, p.lon, to.lat, to.lon) - p.h)), g = null, ok = false; for (let i = 0; i < 12; i++) { const e = go(0, 0, p.h, t, th * R, R); g = C.ll(e[0], -e[1]); const err = t * wrap(bearing(g[0], g[1], to.lat, to.lon) - (e[2] - C.north(e[0], -e[1]))); th += err; if (th < 0) { if (th < -.05) th += T2; else th = 0; } if (th > T2) th -= T2; if (abs(err) < 1e-4) { ok = true; break; } } const len = th * R + near(g[0], g[1], to.lat, to.lon); if (ok && (!best || len < best.len)) best = { t, th, g, len }; }
  return best;
}
// Step along a great circle: fine near both ends of the flight, where height and speed change
function great(P, a, b, k, tot) { const l = new Leg(a.lat, a.lon, b.lat, b.lon), s0 = P.length; for (let d = 0; d < l.length;) { const s = s0 + d, step = clamp(min(s, max(0, tot - s)) / 25, 500, 25000); d = l.length - d < step * 1.4 ? l.length : d + step; const g = l.at(d); P.add(g[0], g[1], k); } return pose(b.lat, b.lon, l.g ? l.end : a.h); }

// Makes the route.
// perf: what the aircraft can do. from: { end } on a runway, or { lat, lon, trk, y, v } in the air. stops: places on the way
// { lat, lon, name }. to: the last place { lat, lon, name, elev }. land: the runway end to land on, or null.
// wx: weather for the wind. rough(points): extra cost in metres for ground that is in the way. missed: begin with a go-around
export function makeRoute({ perf, from, stops = [], to, land = null, wx = null, rough = null, missed = null, top = Infinity, direct = false }) {
  const P = new Path(), S = perf, wind = y => meanWind(wx, y, 1500), W = y => hypot(...wind(y)), notes = []; let p, y0, v0; P.perf = perf; P.land = land; P.notes = notes; P.to = to;
  const all = [...stops, to], cr = min(S.top, S.cruise.y), Rat = (ph, y, v = 0) => { const i = S.speed(ph, y), t = max(v, S.tas(i, y)); return S.radius(t, max(i, v * .9), W(y)); };
  // ---- Departure ----
  if (from.end) {
    const e = from.end; y0 = e.elev; const s = S.s, need = S.need * .75, slope = S.sheet().climbSlope, run = s.vtol ? 60 : need, off = max(e.full, run + 160 / tan(max(.03, slope))) + S.tas(S.speed('climb', y0 + 200), y0) * 6; p = pose(...e.start, e.crs); P.add(p.lat, p.lon, 'takeoff'); P.mark(`Runway ${e.rwy}`, 'runway', { ap: e.ap, crs: e.crs }); P.off = off; P.run = run; v0 = 0;
    p = lay(P, p, [[0, min(e.full, off)]], 1, { line: 'takeoff' }); p = lay(P, p, [[0, off - e.full]], 1, { line: 'climb' }); P.mark('First turn', 'turn');
  } else { y0 = from.y; v0 = from.v; P.add(from.lat, from.lon, 'climb'); p = pose(from.lat, from.lon, from.trk); const lead = max(from.v * (S.roll * .6 + 1), 60); if (missed) { p = lay(P, p, [[0, missed]], 1, { line: 'missed' }); P.mark('Go around', 'missed'); } else p = lay(P, p, [[0, lead]], 1, { line: 'turn' }); }
  const R1 = from.end || missed ? Rat('climb', y0 + 600) : Rat(y0 > cr * .8 ? 'cruise' : 'climb', y0, v0); P.R1 = R1; let R = R1, tot = 0; { let q = p; for (const a of all) { tot += near(q.lat, q.lon, a.lat, a.lon); q = a; } tot += P.length; }
  // ---- Places on the way: the turn begins before the place, so that it ends on the next course ----
  const yAt = d => min(cr, y0 + d * .05, 900 + (tot - d) * .05); // rough height, for the speed in a turn
  const toward = (q, to_, R) => { const a = aimAt(q, to_, R); if (!a) return q; return a.th > 1e-4 ? lay(P, q, [[a.t, a.th * R]], R, { turn: 'turn' }) : q; };
  for (let i = 0; i < stops.length; i++) {
    const a = stops[i], b = all[i + 1], d0 = near(p.lat, p.lon, a.lat, a.lon); if (d0 < 200) { P.mark(a.name, 'via', { i }); continue; }
    if (d0 < 2.2 * R) { const h = bearing(p.lat, p.lon, a.lat, a.lon); if (abs(wrap(h - p.h)) > .6 && d0 < 2 * R * abs(sin(wrap(h - p.h)))) p = lay(P, p, [[0, 2.2 * R]], 1, { line: 'route' }); } // inside its own turning circle: fly on first
    p = toward(p, a, R); const yv = yAt(P.length + near(p.lat, p.lon, a.lat, a.lon)), Rv = Rat(yv > cr * .9 ? 'cruise' : 'climb', yv), l = new Leg(p.lat, p.lon, a.lat, a.lon), hin = l.g ? l.end : p.h, hout = bearing(a.lat, a.lon, b.lat, b.lon), dh = wrap(hout - hin), lead = Rv * tan(abs(dh) / 2), room = min(l.length * .9, near(a.lat, a.lon, b.lat, b.lon) * .45);
    if (abs(dh) < 115 * RAD && lead < room) { const s = l.at(l.length - lead); if (lead > 1) great(P, p, { lat: s[0], lon: s[1] }, 'route', tot); p = pose(s[0], s[1], lead > 1 ? wrap(bearing(s[0], s[1], a.lat, a.lon)) : p.h); const f = { name: a.name, type: 'via', i, lat: a.lat, lon: a.lon, d: P.length + Rv * abs(dh) / 2, turn: dh, R: Rv }; P.fix.push(f); if (abs(dh) > .002) p = lay(P, p, [[Math.sign(dh), abs(dh) * Rv]], Rv, { turn: 'turn' }); }
    else { p = great(P, p, a, 'route', tot); P.mark(a.name, 'via', { i, over: true, R: Rv, turn: dh }); } R = Rv;
  }
  // ---- Arrival ----
  if (!land) { const d0 = near(p.lat, p.lon, to.lat, to.lon); if (d0 > 300) { if (d0 < 2 * R * abs(sin(wrap(bearing(p.lat, p.lon, to.lat, to.lon) - p.h)))) p = lay(P, p, [[0, 2.2 * R]], 1, { line: 'route' }); p = toward(p, to, R); great(P, p, to, 'route', tot); } P.mark(to.name, 'to'); profile(P, { S, y0, v0, wind, end: null, top, cr }); return P; }
  const e = land, th = pose(e.lat, e.lon, e.crs), w = wind(e.elev + 500), tail = max(0, w[0] * sin(e.crs) + w[1] * cos(e.crs)), Rl = S.radius(S.tas(S.man, e.elev + S.gateH), S.man, W(e.elev + 600)); P.R2 = Rl; const gate = S.gate, base = gate + S.steady + tail * 25;
  // How far there is to fly at least: down to the glide path at a slope the aircraft can hold, and slow enough by then
  const low = e.elev + S.gateH, slow = v => { const m = S.tas(S.man, low); return v > m ? (v * v - m * m) / (2 * S.brakeAt((v + m) / 2, max(low, min(y0, 6000)), 0)) : 0; }, must = (y, v) => { let d = 0; for (let h = low; h < y; h += 300) d += min(300, y - h) / tan(S.slope(h, W(h))); return max(d + (d > 0 || v > S.tas(S.man, low) * 1.1 ? S.decel : 0), slow(v)); };
  const q0 = p, dist = near(p.lat, p.lon, th.lat, th.lon), fastNow = v0 && !stops.length, here = P.length, far = dist > 6 * (R + Rl) + base + 3e4; let best = direct ? { c: { L: [] }, J: ahead(th, -dist), R: Rl, loops: 0, len: 0 } : null; const lost = max(0, must(yAt(here) > y0 || !fastNow ? min(cr, max(y0, yAt(here))) : y0, fastNow ? v0 : 0));
  // Different lengths of the final are tried. Close in, the shortest path of arcs and lines that leaves enough room wins;
  // from far away it is a great circle, then one turn on to the final
  for (const more of direct ? [] : [0, .5, 1, 2, 3, 5, 8, 12]) { // direct: lined up already, so straight in
    const J = ahead(th, -(base + more * (1500 + Rl))); if (far) {
      for (const t of [1, -1]) { // from the turn back: the aircraft comes off its great circle and turns to the course of the runway
        let s = null, ang = 0, a = aimAt(q0, J, R); if (!a) continue; let hin = bearing(J.lat, J.lon, q0.lat, q0.lon) + PI; const C = new Chart(J.lat, J.lon, 0); for (let i = 0; i < 14; i++) { ang = mod(t * (J.h - hin)); if (ang > T2 - .02) ang = 0; const b = go(0, 0, J.h + PI, -t, ang * Rl, Rl), g = C.ll(b[0], -b[1]); s = { lat: g[0], lon: g[1] }; a = aimAt(q0, s, R) || a; const L = new Leg(a.g[0], a.g[1], s.lat, s.lon), n = C.north(b[0], -b[1]), h = L.end + n; if (abs(wrap(h - hin)) < 1e-5) { hin = h; break; } hin = h; }
        ang = mod(t * (J.h - hin)); if (ang > T2 - .02) ang = 0; if (ang > 1.45 * PI) continue; const pts = []; { let b = [0, 0, J.h + PI]; for (let i = 0; i <= 8; i++) { const c = go(...b, -t, ang * Rl * i / 8, Rl); pts.push(C.ll(c[0], -c[1], [0, 0])); } } const len = near(a.g[0], a.g[1], s.lat, s.lon) + ang * Rl + more * (1500 + Rl), cost = len + (rough ? rough(pts, th) : 0) + ang * Rl * .3; if (!best || cost < best.cost - 1) best = { cost, far: true, a, s, t, ang, J, len };
      } if (best && !rough) break; if (more >= 3) break; continue;
    }
    const C = new Chart(p.lat, p.lon, 0), j = C.xz(J.lat, J.lon), hj = J.h + C.north(j[0], j[1]), RR = max(Rl, fastNow ? R : min(R, Rl * 1.6)); for (const c of curves(0, 0, p.h, j[0], -j[1], hj, RR)) {
      const total = c.len + more * (1500 + Rl), lack = lost - total, loops = lack > 0 ? ceil(lack / (T2 * RR) - .08) : 0, pts = []; { let b = [0, 0, p.h]; for (const [t, l] of c.L) { for (let i = 1; i <= 6; i++) { const g = go(...b, t, l * i / 6, RR); pts.push(C.ll(g[0], -g[1], [0, 0])); } b = go(...b, t, l, RR); } } const cost = total + max(0, loops) * T2 * RR * 1.6 + (rough ? rough(pts, th) : 0); if (!best || cost < best.cost - 1) best = { cost, c, J, R: RR, loops: max(0, loops), len: total }; }
  }
  if (!best) throw new Error('no path to the runway');
  if (best.far) { P.arrive = best; p = best.a.th > 1e-4 ? lay(P, p, [[best.a.t, best.a.th * R]], R, { turn: 'turn' }) : p; p = great(P, p, best.s, 'route', P.length + near(p.lat, p.lon, best.s.lat, best.s.lon)); P.entry = P.length; if (best.ang > .01) { P.mark('Turn to final', 'arrival', { turn: best.t * best.ang, R: Rl }); p = lay(P, p, [[best.t, best.ang * Rl]], Rl, { turn: 'arrive' }); } }
  else { P.entry = P.length; if (best.loops) { const t = best.c.L.find(q => q[0])?.[0] || 1; P.mark(best.loops > 1 ? `Circle down, ${best.loops} turns` : 'Circle down', 'hold', { turn: t * T2 * best.loops, R: best.R }); p = lay(P, p, [[t, T2 * best.R * best.loops]], best.R, { turn: 'hold' }); notes.push(best.loops > 1 ? `Too high or too fast to go straight in: ${best.loops} full turns first.` : 'Too high or too fast to go straight in: one full turn first.'); } const n = best.c.L.length; best.c.L.forEach((q, i) => { if (q[0] && q[1] > best.R * .05) P.mark(i === n - 1 ? 'Turn to final' : i ? 'Turn' : 'Turn towards the runway', i === n - 1 ? 'arrival' : 'turn', { turn: q[0] * q[1] / best.R, R: best.R }); p = lay(P, p, [q], best.R, { turn: 'arrive', line: 'arrive' }); }); }
  // The rest is on the centreline. Its nodes come from the threshold outwards, so that they lie on it exactly
  const D = near(best.J.lat, best.J.lon, th.lat, th.lon), step = 500; P.join = P.length; for (let d = D - step; d > 0; d -= step) { if (d < gate && d + step >= gate) { const g = ahead(th, -gate); P.add(g.lat, g.lon, 'level'); P.gate = P.length; P.mark('Start of glide path', 'gate'); } const g = ahead(th, -d); P.add(g.lat, g.lon, d < gate ? 'final' : 'level'); } P.add(th.lat, th.lon, 'final'); P.mark(`Runway ${e.rwy}`, 'land', { ap: e.ap, crs: e.crs }); P.gate ??= max(0, P.length - gate); P.straight = best.J;
  profile(P, { S, y0, v0, wind, end: e, top, cr }); return P;
}

// ---- Heights, speeds and times along the path ----
function profile(P, { S, y0, v0, wind, end, top, cr }) {
  const n = P.n, N = n.length, D = P.length, along = (i, y) => { const w = wind(y), h = bearing(n[max(0, i - 1)].lat, n[max(0, i - 1)].lon, n[i].lat, n[i].lon); return i ? w[0] * sin(h) + w[1] * cos(h) : 0; }, elev = end ? end.elev : 0;
  // From the runway backwards: glide path, level flight to slow down, then the descent
  const dn = new Float64Array(N).fill(Infinity), gate = S.gate, level = end ? gate + S.steady + S.decel * .6 : 0; if (end) { let y = elev + 300 * tan(GS); for (let i = N - 1; i >= 0; i--) { const left = D - n[i].d; if (left <= gate) y = elev + (left + 300) * tan(GS); else if (left <= level) y = elev + S.gateH; else { const w = along(i + 1, y), g = S.slope(min(y, 25000), max(0, w)), a = max(level, D - n[i + 1].d); y += (left - a) * tan(g); } dn[i] = y; } }
  // From the start forwards: the climb
  const up = new Float64Array(N); { let y = y0; for (let i = 0; i < N; i++) { if (i) { const d = n[i].d - n[i - 1].d, s = max(0, min(d, n[i].d - (P.run || 0))), v = max(25, S.tas(S.speed('climb', y), y) + along(i, y)); y += s * S.climb(y) / v; } up[i] = y; } }
  // Cruise height: the usual one, lower when the route is short, so that part of it is level
  let c = min(cr, top); if (end) c = max(c, elev + S.gateH); if (end && D < 2e6) { let lo = min(y0, elev) + 300, hi = c; for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; let a = D, b = 0; for (let i = 0; i < N; i++) { if (up[i] >= m && n[i].d < a) a = n[i].d; if (dn[i] >= m) b = n[i].d; } if (b - a > .15 * D) lo = m; else hi = m; } c = min(c, max(lo, elev + S.gateH, y0 < c ? min(y0, c) : 0)); } else if (!end) c = min(c, max(y0, y0 + D * .03, 900)); c = max(300, c > 600 ? floor(c / 100) * 100 : c); if (y0 > c && v0) c = min(y0, max(c, y0)); P.top = c;
  let y = y0; for (let i = 0; i < N; i++) { const q = n[i]; if (i && y0 > dn[0] + 60 && v0) { const d = q.d - n[i - 1].d; y = max(min(dn[i], c), min(y, y - d * tan(S.slope(min(y, 25000), max(0, along(i, y)))))); } else y = min(up[i], dn[i], c); q.y = y; }
  // A climb that has begun does not wait: from a low start the path goes up at once, so nothing else is to do here
  const a = n.findIndex(q => q.y >= c - 1); let b = N - 1; while (b > 0 && n[b].y < c - 1) b--; P.toc = a > 0 ? n[a].d : null; P.tod = end && b < N - 1 ? n[b].d : null; if (P.toc !== null && a >= b) P.toc = null; if (y0 > dn[0] + 60 && v0) { P.tod = 0; P.toc = null; }
  let t = 0; for (let i = 0; i < N; i++) { const q = n[i], ph = P.toc !== null && q.d < P.toc ? 'climb' : P.tod !== null && q.d > P.tod ? 'descent' : 'cruise', left = end ? D - q.d : 1e9; q.p = q.k === 'takeoff' ? 'takeoff' : left <= gate + 1 ? 'final' : left <= level ? 'approach' : ph; let ias = S.speed(ph, q.y, left); if (left < gate + S.steady) ias = S.ref + 5 * .5144 + (ias - S.ref - 5 * .5144) * clamp((left - gate) / S.steady, 0, 1); q.i = ias; q.v = q.k === 'takeoff' ? max(5, S.tas(ias, q.y) * sqrt(clamp(q.d / (P.run || 1), 0, 1))) : S.tas(ias, q.y); if (i) { const d = q.d - n[i - 1].d, v = max(8, (q.v + n[i - 1].v) / 2 + along(i, q.y)); t += d / v; } q.t = t; }
  if (P.toc !== null) mark(P, 'Top of climb', 'toc', P.toc); if (P.tod) mark(P, 'Top of descent', 'tod', P.tod); P.time = t; P.gsp = P.time ? D / P.time : 0;
  for (const f of P.fix) { f.y = P.val(f.d, 'y'); f.v = P.val(f.d, 'v'); f.t = P.val(f.d, 't'); f.crs ??= P.crs(min(D, f.d + 1)); } P.fix.sort((a, b) => a.d - b.d);
}
function mark(P, name, type, d) { const g = P.at(d); P.fix.push({ name, type, d, lat: g[0], lon: g[1] }); }

// ---- Following it ----
// Where a place is on the path: how far along (d), how far beside it (xt, positive to the right) and the course there.
// The search goes on from the last place, so a path that crosses itself or circles is followed in order.
export function locate(P, lat, lon, last = 0, reach = 3000, all = false) {
  const n = P.n; let i = all ? 0 : P.idx(max(0, last - 1500)), b = null; const cl = cos(lat); for (; i < n.length - 1 && (all || n[i].d <= last + reach); i++) {
    const p = n[i], q = n[i + 1]; let ax = wrap(p.lon - lon) * cl * R0, ay = (p.lat - lat) * R0, bx = wrap(q.lon - lon) * cl * R0, by = (q.lat - lat) * R0, l = q.d - p.d; if (min(hypot(ax, ay), hypot(bx, by)) > 4e4 + l) { if (all) continue; if (l > 2e4 === false) continue; }
    let k, xt, crs; if (l > 4000) { // along a great circle
      const L = near(p.lat, p.lon, lat, lon) / R0, t = bearing(p.lat, p.lon, lat, lon) - bearing(p.lat, p.lon, q.lat, q.lon); xt = Math.asin(clamp(sin(L) * sin(t), -1, 1)) * R0; const al = atan2(sin(L) * cos(t), cos(L)) * R0; k = clamp(al / l, 0, 1); const o = k <= 0 ? al : k >= 1 ? al - l : 0, e = hypot(xt, o); crs = 0; if (!b || e < b.e - .01) b = { e, xt, d: p.d + k * l, i }; continue; }
    const dx = bx - ax, dy = by - ay, m = dx * dx + dy * dy || 1; k = clamp(-(ax * dx + ay * dy) / m, 0, 1); const X = ax + dx * k, Y = ay + dy * k, e = hypot(X, Y); xt = -(X * dy - Y * dx) / sqrt(m); void crs; if (!b || e < b.e - .01) b = { e, xt, d: p.d + k * l, i };
  }
  if (!b) return all ? null : locate(P, lat, lon, last, reach, true); b.crs = P.crs(b.d); return b;
}
// Bank that brings the aircraft on to the path and keeps it there, also round its arcs and in wind. It aims at a point of the path
// some seconds ahead; the bank that is asked for leads by the time the aircraft needs to roll.
// g: position, vx, vy: speed over the ground to the east and north
export function bankFor(P, S, lat, lon, vx, vy, d) {
  const V = max(20, hypot(vx, vy)), cl = cos(lat), tl = S.roll * .45, la = lat + vy * tl / R0, lo = lon + vx * tl / (R0 * cl), r = P.tight(d, d + V * 12), L = clamp(V * (S.s.kind === 'airliner' ? 14 : 10), 250, max(400, r * .8)), q = P.at(min(P.length, d + V * tl + L)); let X = wrap(q[1] - lo) * cl * R0, Y = (q[0] - la) * R0; if (d + V * tl + L > P.length) { const c = P.crs(P.length - 1), o = d + V * tl + L - P.length; X += sin(c) * o; Y += cos(c) * o; }
  const l = max(100, hypot(X, Y)), eta = wrap(atan2(X, Y) - atan2(vx, vy)), a = 2 * V * V * sin(clamp(eta, -PI / 2, PI / 2)) / l, lim = min(S.bankAP, S.bank + 6 * RAD, S.bankMax); return clamp(Math.atan(a / 9.80665), -lim, lim);
}
void KM; void round;
