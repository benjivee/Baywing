// Flies an aircraft along a planned path with its own autopilot, and says when the path no longer fits the flight.
// The autopilot takes a heading, a height and a speed. The path is flown by asking for the heading that gives the bank it needs.
import { KT, DEG, wrapPi } from '../physics.js';
import { locate, bankFor } from './plan.js';
import { GS } from './perf.js';
const { min, max, abs, tan, sin, cos, round, hypot, atan } = Math, clamp = (x, a, b) => min(b, max(a, x));

export class Guide {
  constructor(P, S) { this.P = P; this.S = S; this.d = 0; this.xt = 0; this.crs = P.crs(1); this.off = 0; this.hot = 0; this.hold = null; this.sb = false; this.flown = 0; }
  // Where the aircraft is on the path. geo: [latitude, longitude], north: heading of true north in the scene
  update(f, geo, north, dt = .25) {
    const P = this.P, v = f.gs, q = locate(P, geo[0], geo[1], this.d, v * max(3, dt * 3) + 500), S = this.S; this.north = north; this.geo = geo; if (q) { if (!f.onGround || q.d > this.d) this.d = max(this.d - 200, q.d); this.xt = q.xt; this.e = q.e; this.crs = q.crs; } this.left = P.length - this.d; const a = P.val(this.d, 'y'); this.y = a; this.phase = this.phaseAt(this.d);
    this.next = P.fix.find(k => k.d > this.d + max(30, v * 1.5) && k.type !== 'missed') || P.fix.at(-1); const nav = this.nav ||= {}; nav.d = this.next.d - this.d; const tp = P.val(this.d, 't'); nav.t = (P.time - tp) * this.rate(f); nav.tn = max(0, (this.next.t - tp) * this.rate(f));
    // How long the aircraft has been off the path, and too fast for the turns that are still ahead
    const lim = this.limit(f); this.off = !f.onGround && this.e > lim ? this.off + dt : 0; const r = P.tight(this.d, this.d + v * 45), t = r < 1e6 ? hypot(v, 0) ** 2 / (9.80665 * tan(min(S.bankAP, S.bankAt(max(f.ias, S.ref)) + 5 * DEG))) : 0; this.hot = !f.onGround && t > r * 1.12 ? this.hot + dt : 0; return this;
  }
  // The planned time, corrected by how much faster or slower the aircraft is now than the plan had it
  rate(f) { const p = this.P, i = p.val(this.d, 'v'); if (f.onGround || !i || this.phase !== 'cruise') return 1; return clamp(i / max(20, f.tas), .6, 1.7); }
  phaseAt(d) { const n = this.P.n; return n[min(n.length - 1, this.P.idx(d) + 1)].p; }
  // How far beside the path is still on it: close to the runway little, on a long leg more
  limit(f) { const k = this.P.kind(this.d); return k === 'final' ? 350 : k === 'level' || k === 'arrive' || k === 'hold' ? max(500, f.gs * 8) : max(1500, f.gs * 14, this.S.radius(f.tas, max(f.ias, this.S.ref)) * .35); }
  // Speed for this place, indicated
  speed(y) { const S = this.S, l = this.left - S.gate, ph = /final|approach/.test(this.phase) ? 'descent' : this.phase === 'takeoff' ? 'climb' : this.phase, v = S.speed(ph, y, this.P.land ? this.left : 1e9); return this.P.land && l < S.steady ? S.ref + 5 * KT + (v - S.ref - 5 * KT) * clamp(l / S.steady, 0, 1) : v; }
  // Sets the autopilot. clear: lowest safe height ahead. Returns 'final' when the automatic landing can take over,
  // 'end' at the end of a path without a runway, or { bad: reason } when the approach will not work out
  steer(f, clear = -1e9) {
    const P = this.P, S = this.S, s = S.s, a = f.ap, n = this.north, V = max(s.kind === 'light' ? 22 : 40, f.tas), y = f.pos.y, h = n, e = P.land, L = this.left, vx = f.vel.x * cos(h) + -f.vel.z * -sin(h), k = P.kind(this.d);
    const east = f.vel.x * cos(n) + f.vel.z * sin(n), north = f.vel.x * sin(n) - f.vel.z * cos(n); void vx; const b = this.bank = bankFor(P, S, this.geo[0], this.geo[1], east, north, this.d); a.lat = 'HDG'; a.vert = 'ALT'; a.point = null; a.hdg = wrapPi(f.hdg + b * 180 / (1.1 * V));
    // Height: up to the cruise at the best rate, down along the planned slope. Below the slope it flies level until it meets it
    const down = P.tod !== null && this.d > P.tod - 1; let t; if (this.phase === 'climb' || this.phase === 'takeoff' || k === 'missed') t = P.top; else if (!down) t = P.top; else { const q = min(P.length, this.d + max(200, f.gs * 4)), sl = (P.val(q, 'y') - this.y) / max(1, q - this.d); t = this.y + sl * f.gs / .12; const floor = e && L > S.gate ? e.elev + S.gateH : -1e9; if (this.y > y + 60) { this.hold ??= max(y, min(floor, this.y)); } else if (this.hold !== null && this.y <= this.hold + 5) this.hold = null; if (this.hold !== null) t = min(t, max(this.hold, floor)); }
    this.low = clear > t + 5 && !(e && (k === 'final' || k === 'level')); if (this.low) t = clear; a.alt = t; this.want = this.low ? clear : P.top && !down ? P.top : this.y;
    a.at = true; a.spd = this.speed(y); if (t > y + 60 && f.ra < 600) a.spd = min(a.spd, max(f.ias + 5, S.ref * 1.25)); // low down height comes before speed
    if (f.flap && f.flap > 0 && !(e && L < S.gate + S.steady * 1.5)) { const v = s.flapVmo[f.flap] || 999; if (f.ra > 120 && f.ias > max(S.ref * 1.12, S.stallClean * 1.08) || f.ias > v * KT) f.flap--; }
    if (f.gearDown && !s.gear.fixed && f.ra > 100 && L > S.gate + S.steady && f.vs > 1) f.gearDown = false;
    // Airbrakes when it is too fast or too high on the way down
    if (s.spoilerCD) { const fast = f.ias - a.spd, high = down ? y - this.y : 0; if (!f.spoiler && !f.spoilerArm && f.in.throttle < .25 && (fast > 7 || high > 160 && fast > 0)) { f.spoiler = true; this.sb = true; } else if (this.sb && (fast < 1 || !down && fast < 4)) { f.spoiler = false; this.sb = false; } }
    if (!e) return L < max(400, f.gs * 4) ? 'end' : null;
    // Flaps and gear on the last stretch before the glide path
    const st = clamp(1 - (L - S.gate) / S.steady, 0, 1); if (S.can && st > 0) { const want = round(s.ldFlap * min(1, st * 1.25)); if (f.flap < want && f.ias < ((s.flapVmo[f.flap + 1] || 999) - 3) * KT) f.flap++; if (st > .5 && !f.gearDown && f.ias < (s.gearVmo - 5) * KT) f.gearDown = true; }
    if (L < S.gate + f.gs * 2.5) { const i = this.judge(f); if (i) return { bad: i }; if (S.can) { if (this.sb) { f.spoiler = false; this.sb = false; } return 'final'; } }
    return null;
  }
  // What is wrong with an approach, or '' when it can go on. Allowed is less the closer the runway is
  judge(f) {
    const e = this.P.land, S = this.S, L = max(1, this.left); if (!e) return ''; const g = e.elev + (L + 300) * tan(GS), over = f.pos.y + S.s.gear.y - g, side = abs(this.xt); if (atan(over / (L + 300)) > .8 * DEG) return 'too high'; if (f.ias > max(S.ref * 1.35 + 5, S.ref + 24) + max(0, L - S.gate * .6) / 1000 * 2.4) return 'too fast'; if (atan(side / (L + 1500)) > 2.4 * DEG || abs(wrapPi(f.track - this.north - e.crs)) > 45 * DEG) return 'not lined up'; if (L > 1500 && atan(over / (L + 300)) < -1.1 * DEG) return 'too low'; return '';
  }
}
void sin;
