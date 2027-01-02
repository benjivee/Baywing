// What an aircraft can do on a route: how tightly it turns, how it climbs and descends, and how fast it flies in each part of the
// flight. Everything is worked out from the same figures and formulas that the flight physics uses, so a route planned with these
// numbers can be flown. Speeds are in m/s, indicated unless the name says tas, angles in radians, heights in metres above sea level.
import { CRUISE } from '../fleet.js';
import { G, KT, FT, DEG, isa, maxDry, waveCD } from '../physics.js';
import { indK } from '../aero.js';
import { levelPower, shaft } from '../rotor.js';
import { landingNeed } from './compat.js';
const { min, max, sqrt, cos, tan, sin, acos, atan, PI } = Math, clamp = (x, a, b) => min(b, max(a, x));
const sup = s => s.supersonic ?? s.kind !== 'airliner';
export const GS = 3 * DEG; // the glide path that the automatic landing flies
const SLOW = 3050; // below this height jets keep to 250 knots

// Normal cruise of an aircraft: height, true speed, fuel per second and about how far it gets (with a reserve of a tenth)
export function cruiseOf(s, dry = 1) { const c = CRUISE[s.id], y = (c ? c[0] : min(36000, s.limits.ceiling * .75)) * FT, a = isa(y).a, v = c ? c[1] < 5 ? c[1] * a : c[1] * KT : (s.eng.type === 'prop' ? s.v.climb * 1.4 * KT : .8 * a), kgs = c?.[2] ? c[2] / 3600 : 0; return { y, v, kgs, range: kgs ? s.mass.fuel * dry * .9 / kgs * v : 0 }; }

// Mean wind that the weather gives at a height: [towards east, towards north]. The same rule as Air.wind, without its gusts
export function meanWind(w, y, agl = y) { if (!w?.wind) return [0, 0]; const a = max(0, agl), t = clamp(a / 1200, 0, 1), k = w.wind * (.55 + .45 * Math.pow(min(1, a / 400), .35)) * (1 + min(1.6, max(0, y) / 6500)), d = (w.dir + 180 + 14 * t * t * (3 - 2 * t) - 8) * DEG; return [sin(d) * k, cos(d) * k]; }

export class Perf {
  // s: a row of the fleet. mass in kg (default: a normal landing weight)
  constructor(s, mass) {
    this.s = s; const m = s.mass; this.ref0 = s.mref || m.empty + m.payload + .45 * m.fuel; this.mass = mass || this.ref0; const A = s.aero, W = this.mass * G, war = s.kind === 'fighter' && s.eng.type === 'prop', big = m.max > 180000;
    this.ref = s.v.ref * KT * max(1, sqrt(this.mass / this.ref0)); // approach speed grows with weight
    const cl = a => A.CL0 + A.CLa * a + (A.Kv || 0) * a * a, a = min(A.aStall, (s.limits.alpha || 9)) * .94, d = s.flaps.at(-1)[1] || 0; this.stallClean = sqrt(2 * W / (1.225 * s.S * cl(a))); this.stallLand = min(this.ref / 1.15, sqrt(2 * W / (1.225 * s.S * (cl(a * .9) + d))));
    if (s.heli) this.stallClean = this.stallLand = 8; // no wing that could stall
    // Bank that is planned for turns, what the autopilot allows and what the aircraft allows. The gap leaves room for wind and corrections
    this.bank = (s.kind === 'light' || big ? 20 : s.kind === 'airliner' ? 22 : war ? 27 : 30) * DEG; this.bankAP = (s.kind === 'fighter' ? 40 : 25) * DEG; this.bankMax = min(s.limits.bank, acos(1 / s.limits.nz[1]));
    this.roll = min(this.bank / (s.limits.p * .5) + 1.2, 6); // seconds until the bank is there
    this.vsMax = s.vsL ?? (s.kind === 'airliner' ? 11 : 30); this.climbMax = min(this.vsMax * .8, s.heli ? s.heli.climb * .8 : 99); // what the autopilot asks for
    this.cruise = cruiseOf(s); this.jet = s.eng.type !== 'prop'; this.lift = d; this.climbs = new Map();
    this.cruise.burner = s.eng.ab > 0 && this.excess(this.cruise.y, this.cruise.v, 0) < 0; // needs the afterburner to cruise
    this.man = max(min(this.ref * 1.5, s.limits.Vmo * KT * .8), this.stallClean * 1.22); // speed for turning on to the approach, flaps up
    // The final approach: how high and how far out it begins. Slow aircraft fly a short one, fast ones get about the same time on it
    this.gateH = s.heli ? 180 : clamp(this.ref / KT * 5, 300, 760); this.gate = this.gateH / tan(GS) - 300; this.can = !s.gear.none && !s.glide;
    // Length of runway that is wanted for landing, from the profile of the aircraft (profiles.js)
    this.need = landingNeed(s, this.mass); this.cross = s.kind === 'light' ? 8 : 14; this.est = true;
  }
  tas(ias, y) { return min(ias / sqrt(isa(y).sigma), max(1.02 * this.cruise.v, 340 * this.s.limits.Mmo)); }
  // Thrust left over in level flight, as a share of the weight. idle: thrust at idle and airbrakes at this share instead
  excess(y, v, gam = 0, idle) { const s = this.s, at = isa(y); if (s.heli) return ((idle === undefined ? shaft(s, at) * .95 : 0) - levelPower(s.heli, at.rho, this.mass * G, v)) / (max(5, v) * this.mass * G); const M = v / at.a, q = .5 * at.rho * v * v * s.S, cl = this.mass * G * cos(gam) / q, D = (s.aero.CD0 + waveCD(s.aero, M, sup(s), cl) + indK(s.aero, M) * cl * cl + (idle === undefined ? 0 : (s.spoilerCD || 0) * idle)) * q, T = maxDry(s.eng, at, M) * (idle !== undefined ? .035 : this.burn && s.eng.ab ? 1 + .55 * (s.eng.ab / s.eng.mil - 1) : 1); return (T - D) / (this.mass * G); }
  get burn() { return !!this.cruise?.burner; }
  // Indicated speed to fly. ph: climb, cruise or descent. left: distance to the runway, if there is one ahead
  speed(ph, y, left = 1e9) {
    const s = this.s, at = isa(max(0, y)), r = sqrt(at.sigma), climb = min(s.v.climb * KT * (this.jet ? 1.05 : 1), s.limits.Mmo * at.a * .9 * r), cr = min(this.cruise.v * r, s.limits.Vmo * KT * .95); let v = ph === 'cruise' ? cr : ph === 'climb' ? min(climb, cr) : y > 3000 ? min(cr, climb * 1.05) : climb;
    if (this.burn && ph === 'climb' && y > 9000) v = max(v, min(cr, .5 * s.limits.Vmo * KT + .5 * climb)); if (y < SLOW && this.jet) v = min(v, max(250 * KT, this.ref * 1.35)); return max(min(v, left < this.slow ? this.man : 1e9), this.ref * 1.25, this.stallClean * 1.12);
  }
  // Distance from the runway at which the aircraft is down to manoeuvring speed
  get slow() { return this.gate + this.steady + this.decel + 1000; }
  // Straight and level flight before the glide path: to settle on the centreline, slow down and lower gear and flaps
  get steady() { return this.steady_ ??= this.man * 25 + (this.man ** 2 - this.ref ** 2) / (2 * this.brakeAt(this.man * .85, 600, .012)); }
  // Room for slowing down from the descent to manoeuvring speed
  get decel() { if (this.decel_ !== undefined) return this.decel_; const v = this.tas(max(this.man, this.jet ? min(250 * KT, this.s.v.climb * KT) : this.s.v.climb * KT), 1500), m = this.tas(this.man, 1500); return this.decel_ = max(0, (v * v - m * m) / (2 * this.brakeAt((v + m) / 2, 1500, 0))) * 1.15; }
  // How quickly the aircraft loses speed in level flight at idle (m/s²). cd: extra drag of flaps
  brakeAt(v, y, cd) { const q = .5 * isa(y).rho * v * v * this.s.S; return clamp(-this.excess(y, v, 0, 0) * G + cd * q / this.mass, .12, 2.5); }
  // Bank to plan with at a speed: the usual one, less when the wing has little lift to spare
  bankAt(ias) { const n = (ias / (1.15 * this.stallClean)) ** 2; return max(8 * DEG, min(this.bank, n > 1 ? acos(1 / n) : 0)); }
  // Radius of a turn over the ground: speed² / (g · tan bank). A tailwind makes it wider, so the wind counts in full
  radius(tas, ias, wind = 0) { return (tas + wind) ** 2 / (G * tan(this.bankAt(ias))); }
  // Climb rate at a height, from the thrust left over, within what the autopilot asks for
  climb(y) { const k = Math.round(y / 300); let c = this.climbs.get(k); if (c === undefined) { const v = this.tas(this.speed('climb', y), y); c = clamp(this.excess(y, v, .04) * v * .85, 0, this.climbMax); this.climbs.set(k, c); } return c; }
  // Steepest descent that is planned: three degrees, or less for aircraft that glide too well or fly too fast for it
  slope(y, wind = 0) { const v = this.tas(this.speed('descent', y), y), g = atan(max(.02, -this.excess(y, v, .04, this.s.spoilerCD ? .45 : 0))); return min(GS, g * .92, atan(this.vsMax * .85 / max(30, v + wind))); }
  // The highest height at which it still climbs a little, for the top of the route
  get top() { if (this.top_) return this.top_; let y = this.cruise.y; while (y > 1500 && this.climb(y - 300) < .35) y -= 300; return this.top_ = y; }
  // For the flight plan: the figures as text can be made from
  sheet() { const v = this.cruise.v, y = min(this.top, this.cruise.y), k = this.cruise.v * sqrt(isa(y).sigma), g = this.slope(y); return { bank: this.bank, bankMax: this.bankMax, ref: this.ref, stall: this.stallLand, cruise: v, y, turnApp: this.radius(this.tas(this.man, 600), this.man), turnCruise: this.radius(v, k), climb: this.climb(1000), descent: tan(g) * this.tas(this.speed('descent', y), y), slope: g, climbSlope: atan(this.climb(1000) / this.tas(this.speed('climb', 1000), 1000)) }; }
}
void PI;
