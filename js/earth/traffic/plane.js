// One aircraft of the simulated traffic in motion. It follows a path that the route planner made for its own type, so turns, climbs,
// descents and speeds are ones that this type can fly. On top of that it has mass: speed, climb and bank change only as fast as the
// real aircraft could. No aerodynamics are worked out here, which is why hundreds of them can fly at once.
import { G, isa, KT, DEG } from '../../physics.js';
import { Chart, Leg, wrap, R0 } from '../geo.js';
import { bearing, near } from '../plan.js';
const { min, max, abs, sin, cos, tan, atan, atan2, asin, hypot, sqrt, PI, sign } = Math, clamp = (x, a, b) => min(b, max(a, x)), to = (a, b, d) => a + clamp(b - a, -d, d);

// Flight phases that the pilot of the player's aircraft reads
export const SAY = { gate: 'At the gate', push: 'Pushing back', taxi: 'Taxiing to the runway', hold: 'Waiting at the runway', lineup: 'Lining up', roll: 'Taking off', climb: 'Climbing', cruise: 'Cruising', descent: 'Descending', approach: 'On approach', final: 'On final approach', flare: 'Landing', rollout: 'Slowing down on the runway', in: 'Taxiing to parking', parked: 'Parked', missed: 'Going around', holding: 'Holding', area: 'In its working area' };

export class Plane {
  // fl: the flight. P: its path. S: what the type can do. d: how far along it begins
  constructor(fl, S, P, d = 0) {
    this.fl = fl; this.id = fl.id; this.t = fl.type; this.S = S; this.sim = true; this.wind = [0, 0]; this.o = [0, 0, 0]; this.x = this.z = 0; this.lat = this.lon = 0; this.trk = this.hdg = 0; this.phi = 0; this.theta = 0; this.v = 0; this.tas = 0; this.vy = 0; this.y = 0; this.gear = 0; this.on = false; this.ground = 0; this.kv = 1; this.dy = this.dyT = 0; this.ox = this.oxT = this.vox = 0; this.age = 0; this.phase = 'cruise'; this.A = S.s.aero; this.flap = 0; this.take(P, d);
    const n = P.n[this.i], k = P.n[min(P.n.length - 1, this.i + 1)]; this.y = P.val(this.d, 'y'); if (P.n[0].k === 'takeoff' && d < (P.run || 0)) { this.on = true; this.phase = 'lineup'; this.v = 0; this.gear = 1; this.y = P.n[0].y; } else { this.v = max(20, P.val(this.d, 'v')); this.vy = (k.y - n.y) / max(1, k.d - n.d) * this.v; this.phase = this.named(); this.gear = P.land && P.length - this.d < S.gate ? 1 : 0; } this.place(); this.hdg = this.trk; this.tas = this.v; this.lean(9);
  }
  // Goes on along another path from here
  take(P, d = 0) { this.P = P; this.d = clamp(d, 0, P.length); this.i = P.idx(this.d); this.end = P.land || null; this.hold = P.holds?.at(-1) || null; }
  // Course of the path at a distance along it, starting the search at node i
  crs(d) { const n = this.P.n; let i = this.i; if (d <= n[0].d) i = 0; else { while (i > 0 && n[i].d > d) i--; while (i < n.length - 2 && n[i + 1].d <= d) i++; } if (d >= this.P.length) return this.end ? this.end.crs : this.P.crs(this.P.length); const a = n[i], b = n[i + 1], l = b.d - a.d; if (l > 3e4) { const L = a.leg ||= new Leg(a.lat, a.lon, b.lat, b.lon), p = L.at((d - a.d) / l * L.length); return bearing(p[0], p[1], b.lat, b.lon); } return (b.brg ??= bearing(a.lat, a.lon, b.lat, b.lon)) + (b.c || 0) * (d - (a.d + b.d) / 2); }
  // Where the aircraft is for its distance along the path and its offset beside it
  place() {
    const P = this.P, n = P.n, d = this.d; let la, lo; while (this.i < n.length - 2 && n[this.i + 1].d <= d) this.i++; const c = this.trk = wrap(this.crs(d)); if (d > P.length && this.end) { const e = this.end, k = (d - P.length) / e.len; la = e.lat + (e.stop[0] - e.lat) * k; lo = e.lon + wrap(e.stop[1] - e.lon) * k; }
    else { const a = n[this.i], b = n[this.i + 1], l = b.d - a.d, s = min(l, d - a.d), k = l > 0 ? s / l : 0; if (l > 3e4) { const L = a.leg ||= new Leg(a.lat, a.lon, b.lat, b.lon); [la, lo] = L.at(k * L.length); } else { la = a.lat + (b.lat - a.lat) * k; lo = a.lon + wrap(b.lon - a.lon) * k; } if (b.c) { const o = -b.c * s * (l - s) / 2; la -= sin(c) * o / R0; lo += cos(c) * o / (R0 * cos(la)); } }
    if (this.ox) { la -= sin(c) * this.ox / R0; lo += cos(c) * this.ox / (R0 * max(.02, cos(la))); } this.lat = la; this.lon = lo;
  }
  get left() { return this.P.length - this.d; }
  // Seconds to the threshold, as planned and with the speed it has been told to keep
  get eta() { return this.P.time - this.P.val(min(this.d, this.P.length), 't'); }
  named() { const q = this.P.n[min(this.P.n.length - 1, this.i + 1)], h = this.hold; if (h && this.d > h.a && this.d < h.b) return 'holding'; if (q.k === 'missed') return 'missed'; if (this.fl.local && this.fl.legs > 3 && q.p === 'cruise') return 'area'; return q.p === 'takeoff' ? 'climb' : q.p; }
  // wind(y): towards east and north. floor: height of the ground under the aircraft. go: may start the take-off run
  step(dt, wind, floor, go) {
    const S = this.S, P = this.P, s = S.s; this.age += dt; this.ground = floor; const w = this.wind = wind(this.y), c = this.trk, tail = w[0] * sin(c) + w[1] * cos(c), side = w[0] * cos(c) - w[1] * sin(c), jet = S.jet;
    if (this.on) {
      if (this.phase === 'lineup') { this.v = 0; this.y = floor; this.theta = to(this.theta, 0, 3 * DEG * dt); if (go) this.phase = 'roll'; else { this.place(); this.hdg = this.trk; return; } }
      if (this.phase === 'roll') { const vr = this.vr ||= S.tas(S.ref * (s.kind === 'fighter' ? 1.05 : 1.02), floor), run = this.run ||= max(180, (P.run || 900) * .86); this.v += clamp((vr - tail) ** 2 / (2 * run), .8, 7) * dt; const air = this.v - tail; this.flap = .45; if (air > vr * .94) this.theta = to(this.theta, 8 * DEG, 3.2 * DEG * dt); if (air > vr && this.theta > 5 * DEG) { this.on = false; this.phase = 'climb'; this.vy = 0; this.off = this.d; } }
      else { const stop = this.stop ?? 8, room = max(20, (this.exit ?? this.d + 900) - this.d), a = clamp((this.v * this.v - stop * stop) / (2 * room), .2, jet ? 3.4 : 2.6); this.v = max(stop, this.v - (this.v > stop ? a : 0) * dt); this.theta = to(this.theta, 0, 2 * DEG * dt); this.vy = 0; this.flap = 1; } // slowing down after the landing
      this.d += this.v * dt; this.place(); this.y = floor; this.phi = to(this.phi, 0, 6 * DEG * dt); this.hdg = this.trk + wrap(this.hdg - this.trk) * Math.exp(-dt * 2); this.tas = max(0, this.v - tail); this.gear = 1; return;
    }
    // ---- Along the path: speed ----
    const n = P.n, a = n[this.i], b = n[min(n.length - 1, this.i + 1)], l = b.d - a.d, k = l > 0 ? clamp((this.d - a.d) / l, 0, 1) : 1, left = this.left, e = this.end, fin = !!e && left < S.gate, agl = this.y - floor; let vt = (a.v + (b.v - a.v) * k) * (fin ? 1 : this.kv); if (this.off !== undefined && this.d < (P.run || 0) + 4000) { vt = max(vt, this.vr * 1.08); } if (this.off !== undefined && this.vr && this.d < this.off + 12000) vt = min(vt, this.vr * (1.14 + max(0, agl - (jet ? 400 : 120)) / (jet ? 900 : 400))); // height first, then speed if (e && left < 0) vt = S.tas(S.ref, this.y) * .97;
    vt = max(vt, S.tas(S.ref * 1.02, this.y) * (left < 0 ? .9 : 1)); const up = this.vy > 1 ? 1 - min(.7, this.vy / S.vsMax) : 1; this.v = to(this.v, max(15, vt + tail), (vt + tail > this.v ? (jet ? .9 : .7) * up : left < S.gate * 2.5 ? 1.1 : .7) * dt); this.tas = max(10, this.v - tail); this.d += this.v * dt;
    // ---- Height ----
    let yT = a.y + (b.y - a.y) * k, sl = l > 0 ? (b.y - a.y) / l : 0; if (e && left < 0) { yT = e.elev + (left + 300) * tan(3 * DEG); sl = -tan(3 * DEG); } const near_ = e && left < S.gate + 4000; if (near_) this.dyT = 0; this.dy = to(this.dy, this.dyT, (S.jet ? 7 : 3.5) * dt); yT += this.dy;
    let vy = sl * this.v + (yT - this.y) * (fin ? .22 : .09), ay = fin ? 1.6 : .9; const most = max(1.5, this.y > 200 + floor ? S.climb(this.y) * 1.1 : S.climbMax); vy = clamp(vy, -max(S.vsMax * 1.1, this.v * .06), most); if (this.off !== undefined && agl < (jet ? 420 : 130) && this.d < this.off + 9000) { vy = max(vy, min(most, this.v * (jet ? .11 : .08))); ay = 1.5; } else if (this.off !== undefined && yT < this.y && sl > .01 && this.d < this.off + 25000) vy = max(vy, sl * this.v * .6); // above the plan after a steep start: it goes on climbing, only slower
    const hf = S.s.kind === 'light' || !jet ? 7 : 14, land = e && left < 120 && agl < hf; if (land) { vy = -(.6 + max(0, agl) * .24); ay = 3; this.phase = 'flare'; } this.vy = to(this.vy, vy, ay * dt); this.y += this.vy * dt;
    if (land && this.y <= floor + .02) { this.y = floor; this.on = true; this.phase = 'rollout'; this.sink = this.vy; this.vy = 0; this.touch = this.d; } else if (!land && this.y < floor + 1) { this.y = floor + 1; this.vy = max(0, this.vy); }
    // ---- Beside the path ----
    if (this.ox || this.oxT) { const vx = clamp((this.oxT - this.ox) * .06, -this.v * .12, this.v * .12); this.vox = to(this.vox, vx, 1.1 * dt); this.ox += this.vox * dt; if (!this.oxT && abs(this.ox) < .5 && abs(this.vox) < .1) this.ox = this.vox = 0; }
    this.place(); if (this.vox) this.trk = wrap(this.trk + atan(this.vox / this.v));
    // ---- Attitude: bank from the turn that is flown, nose from the lift that is needed ----
    const sec = max(1, S.roll * .5), q = this.v * sec, turn = wrap(this.crs(min(P.length, this.d + q)) - this.crs(max(0, this.d - q))) / (2 * sec); let ph = atan(turn * this.v / G); if (this.vox || this.oxT) ph += clamp((clamp((this.oxT - this.ox) * .06, -this.v * .12, this.v * .12) - this.vox) * .12, -.12, .12); if (agl < 60) ph = clamp(ph, -5 * DEG, 5 * DEG); this.phi = to(this.phi, ph, max(4, S.bank / DEG / S.roll * 1.6) * DEG * dt);
    const crab = asin(clamp(-side / this.tas, -.5, .5)) * (land ? .25 : 1), h = this.trk + crab; this.hdg = wrap(this.hdg + clamp(wrap(h - this.hdg), -8 * DEG * dt - abs(turn) * dt, 8 * DEG * dt + abs(turn) * dt)); this.flap = to(this.flap, near_ ? clamp(1 - (left - S.gate) / 4000, 0, 1) : this.off !== undefined && agl < 500 ? .45 : 0, dt / 18); this.gear = to(this.gear, near_ && left < S.gate + 1500 || this.off !== undefined && agl < 25 ? 1 : 0, dt / 7); this.lean(dt, land); if (!land) this.phase = this.named();
  }
  lean(dt, land) { const A = this.A, S = this.S, q = .5 * isa(this.y).rho * this.tas * this.tas * S.s.S, cl = S.mass * G / max(1, q) / max(.5, cos(this.phi)), al = clamp((cl - A.CL0 - (S.lift || 0) * this.flap * .9) / A.CLa, -3 * DEG, 14 * DEG), gam = atan2(this.vy, this.v); this.theta = to(this.theta, clamp((land ? max(gam, -.01) + max(al, 3.5 * DEG) : gam + al), -12 * DEG, 20 * DEG), (land ? 2.5 : 2) * DEG * dt); }
  // A place on the path that was flown, so many metres back: [latitude, longitude, height]
  trail(back) { const d = this.d - back; if (d < (this.P.run || 0)) return null; const g = this.P.at(d); return [g[0], g[1], this.P.val(d, 'y') + this.dy]; }
}

// A holding pattern put into a path: turns to the right and straight legs that take just as long as the aircraft has to wait
export function addHold(P, S, at, wait) {
  let i = P.idx(at); const n = P.n; while (i < n.length - 2 && (n[i + 1].c || n[i].k !== 'route' && n[i].k !== 'arrive')) i++; const a = n[i], q = n[i + 1]; if (!q || i >= n.length - 3) return 0; const y = a.y, v = a.v, w = 12, R = S.radius(v, v * sqrt(isa(y).sigma), w), turn = 2 * PI * R / v, laps = max(1, Math.floor(wait / (turn + 130))), X = max(0, (wait / laps - turn) * v / 2), C = new Chart(a.lat, a.lon, 0), h0 = bearing(a.lat, a.lon, q.lat, q.lon), out = []; let x = 0, z = 0, h = h0, d = a.d; const put = (l, c) => { const p = C.ll(x, z, [0, 0]); d += l; out.push({ lat: p[0], lon: p[1], k: 'hold', c, d, y, v, i: a.i, p: 'cruise', t: a.t + (d - a.d) / v }); };
  const line = l => { const m = Math.ceil(l / 3000); for (let j = 0; j < m; j++) { x += sin(h) * l / m; z -= cos(h) * l / m; put(l / m, 0); } }, half = () => { const m = 36, s = PI / m; for (let j = 0; j < m; j++) { const c = 2 * R * sin(s / 2); x += sin(h + s / 2) * c; z -= cos(h + s / 2) * c; h += s; put(R * s, 1 / R); } };
  for (let k = 0; k < laps; k++) { half(); if (X > 1) line(X); half(); if (X > 1) line(X); } const D = d - a.d, dt = D / v; for (let j = i + 1; j < n.length; j++) { n[j].d += D; n[j].t += dt; } n.splice(i + 1, 0, ...out); P.length += D; P.time += dt; for (const k of ['gate', 'join', 'entry', 'tod', 'toc']) if (P[k] > a.d) P[k] += D; for (const f of P.fix) if (f.d > a.d) f.d += D; (P.holds ||= []).push({ a: a.d, b: d, lat: a.lat, lon: a.lon, y, laps }); P.holds.sort((p, q) => p.a - q.a); return dt;
}
void near; void hypot; void sign;
