// Six-degree-of-freedom flight model: standard atmosphere, nonlinear lift and stall,
// compressibility, engine spool and lapse, landing gear struts, and flight control laws.
import { Vector3, Quaternion } from 'three';
import { indK } from './aero.js';
import { whole, newWheel, contact, structures, breakWing, breakLeg } from './contact.js';
import { effects, systems, freshEngines, loseSurface, SIDES } from './damage.js';
import { strut } from './gear.js';
import { heliStep, placeHeli } from './rotor.js';
export const G = 9.80665, KT = .514444, FT = .3048, DEG = Math.PI / 180;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, sq = x => x * x;
export const wrapPi = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

// 1976 standard atmosphere: base height, base temperature, lapse rate. Above 84.8 km it thins out exponentially.
const LAYERS = [[0, 288.15, -.0065], [11000, 216.65, 0], [20000, 216.65, .001], [32000, 228.65, .0028], [47000, 270.65, 0], [51000, 270.65, -.0028], [71000, 214.65, -.002], [84852, 186.95, 0]];
const layerP = []; LAYERS.reduce((P, [h, T, L], i) => { layerP.push(P); const n = LAYERS[i + 1]; if (!n) return P; const d = n[0] - h; return L ? P * Math.pow(1 + L * d / T, -.0341632 / L) : P * Math.exp(-.0341632 * d / T); }, 101325);
// dT: how many degrees warmer than standard the day is. Warm air is thinner, so wings, propellers and engines all do less.
export function isa(h, dT = 0) {
  h = clamp(h, -500, 200000); let i = 0; while (i < 7 && h >= LAYERS[i + 1][0]) i++;
  const [h0, T0, L] = LAYERS[i], d = h - h0, T = T0 + L * d, P = L ? layerP[i] * Math.pow(T / T0, -.0341632 / L) : layerP[i] * Math.exp(-.0341632 * d / T0), Ta = T + dT, rho = P / (287.053 * Ta);
  return { T: Ta, P, rho, sigma: rho / 1.225, a: Math.sqrt(1.4 * 287.053 * Ta) };
}

// Drag of the shock waves. It climbs steeply towards Mach 1, peaks just past it, then eases off: the sound barrier.
export function waveCD(A, M, sup, cl = 0) { // a wing that works hard meets its shock waves sooner
  const md = M - A.Mcrit + .12 * Math.max(0, Math.abs(cl) - .55), k = A.wave ?? 1; if (md <= 0) return 0;
  if (!sup) return Math.min(21 * md * md, .2) * k; // a shape that was never meant to go supersonic
  const near = Math.min(4.2 * md * md, .034), past = .026 / Math.sqrt(M * M / 1.3); return (near + (past - near) * smooth(1.06, 1.3, M)) * k;
}
// Which wing gives way first: the one that has been hurt more
const weaker = f => { const h = f.body.hp, d = Math.min(h.wL0, h.wL1) - Math.min(h.wR0, h.wR1); return d < -.02 ? -1 : d > .02 ? 1 : Math.random() < .5 ? -1 : 1; };
const supersonic = s => s.supersonic ?? s.kind !== 'airliner';

// Share of its sea-level power a propeller engine still makes in thin air
export function powerLeft(e, at) { const c = isa(e.crit || 0).sigma, r = at.sigma / c; return e.turbine ? Math.min(1, Math.pow(r, .8)) : r >= 1 ? 1 : Math.max(0, 1.132 * r - .132); }
// Full thrust without afterburner, all engines, in newtons. V is true airspeed.
export function maxDry(e, at, M, V = M * at.a) {
  switch (e.type) {
    case 'prop': { const k = powerLeft(e, at), P = e.power * k * e.eta * (e.vt ? 1 - (e.bite ?? .2) * (1 - smooth(.4 * e.vt, .9 * e.vt, V)) : 1) * (1 - .7 * smooth(.68, .9, M)), T0 = e.static * Math.pow(k * k * at.sigma, 1 / 3), V0 = P / Math.max(1, T0); return e.n * P / Math.cbrt(V * V * V + V0 * V0 * V0 + .01) * (e.fade ? 1 + (e.fade[2] - 1) * smooth(e.fade[0], e.fade[1], V) : 1); } // power-limited at speed, momentum-limited when slow. Blades lose bite in a slow climb and when their tips go supersonic
    case 'rocket': return e.n * e.mil;
    case 'scram': return e.n * e.mil * smooth(4, 6, M) * Math.max(0, 1 - Math.max(0, M - e.Mx) * 1.2) * Math.min(1.5, at.sigma / .0126);
  }
  const mid = e.mid ? 1 + (e.mid - 1) * smooth(.12, .3, M) * smooth(.5, .85, at.sigma) : 1; // thrust in a low climb, matched to the published climb rate
  const hot = mid * (1 - .22 * smooth(.3, 1, M) * smooth(.45, .95, at.sigma)); // thick warm air at speed heats the engine to its limit
  if (e.bypass === 'high') return e.n * e.mil * mid * Math.pow(at.sigma, e.lap || .85) * Math.max(.3, 1 - .72 * M + .36 * M * M);
  if (!e.Mx) return e.n * e.mil * hot * Math.pow(at.sigma, e.lap || .72) * Math.min(1.55, 1 - .15 * M + .38 * M * M) * (M > 1.5 ? Math.max(.2, 1 - (M - 1.5) * .75) : 1);
  const r = M < .9 ? 1 - .15 * M + .38 * M * M : M < e.Mx ? 1.173 + (e.rMx - 1.173) * (M - .9) / (e.Mx - .9) : e.rMx * Math.max(.05, 1 - (M - e.Mx) * 3); // intake matched to its design Mach number
  return e.n * e.mil * hot * Math.pow(at.sigma, e.lap || .72) * r * (e.hi ? 1 + (e.hi - 1) * smooth(.75 * e.Mx, .98 * e.Mx, M) : 1); // hi: extra intake thrust near top speed, see TOP in fleet.js
}

const heavyRot = s => (s.kind === 'airliner' ? 9 : 14) * DEG;
export class Flight {
  constructor(spec, env, opt = {}) {
    this.s = spec; this.env = env;
    this.assist = opt.assist ?? true;
    this.fuel = spec.mass.fuel * (opt.fuel ?? .45); this.infiniteFuel = !!opt.infiniteFuel;
    this.pos = new Vector3(); this.vel = new Vector3(); this.q = new Quaternion(); this.w = [0, 0, 0];
    this.in = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0, reverse: false, trimRate: 0 };
    this.aim = null; this.aimKeys = { pitch: false, roll: false }; this.trim = 0; this.flap = 0; this.flapPos = 0; this.gearDown = true; this.gearPos = 1; this.spoiler = false; this.spoilerArm = false; this.spoilerPos = 0; this.bayPos = this.sideL = this.sideR = 0; this.bayHold = false; this.park = false;
    this.surf = { e: 0, a: 0, r: 0 };
    this.eng = spec.eng.y.map(() => ({ n1: 21, ab: 0, thrust: 0, fail: false, rev: 0 }));
    this.noz = this.nozCmd = 0; this.hb = 0; this.hT = 0; this.sb = null; if (spec.gear.none) this.gearDown = false;
    this.contacts = [...[spec.gear.nose], ...spec.gear.mains].map(newWheel); this.body = whole(spec); freshEngines(this); this.reach = Math.max(spec.b, spec.L) * .6; this.wetPts = (spec.body || []).filter(p => !/wing|fin|prop|roof/.test(p.part)).length || 1; this.hitG = this.gearG = this.gearN = this.slide = this.still = 0; this.gone = false;
    this.turb = [0, 0, 0, 0, 0, 0]; this.sepS = [0, 0, 0, 0, 0, 0]; this.sep = 0; this.cl = this.cd = 0; this.cmS = 0; this.mf = 1; this.mR = this.mY = 0; this.store = 0; this.storeCD = 0; this.flapT = 0; this.flapLost = false; this.I = spec.I.slice(); this.nz = 1; this.nzF = 1; this.nzA = 1; this.ny = 0; this.onGround = false; this.air = 0; this.t = 0; this.events = [];
    this.crashed = null; this.gHold = null; this.shake = 0; this.wowTime = 0; this.maxG = 1;
    this.ap = { on: false, lat: 'HDG', vert: 'ALT', at: false, hdg: 0, alt: 1000, vs: 0, spd: 250 * KT, ils: null, loc: false, gs: false, int: 0, flare: false };
    this.strain = 0; this.torn = 0; this.buffet = 0; this.sonic = false; this.r = new Vector3(); this.u = new Vector3(); this.f = new Vector3(); this.F = new Vector3(); this.tmp = new Vector3(); this.lift = new Vector3();
    this.axes(); this.derive(0);
  }
  // What the speed of sound does to the controls and the trim. ce: how well the control surfaces still bite,
  // cm: nose-down moment as the lift moves aft, cl: lift left, buf: shaking.
  transonic() {
    const s = this.s, A = s.aero, M = this.mach, o = this.tr ||= { ce: 1, cm: 0, cl: 1, buf: 0 }, m = A.Mcrit, load = Math.min(1, this.qbar / 12000);
    if (supersonic(s)) { const k = smooth(.92, 1.12, M); o.ce = 1 - .35 * k; o.cm = -.1 * k * A.CLa * clamp(this.alpha, -.5, .5); o.cl = 1; o.buf = .24 * Math.exp(-(((M - .97) / .035) ** 2)) * load; }
    else { const k = smooth(m + .02, m + .15, M); o.ce = 1 - .65 * k; o.cm = -.05 * k; o.cl = 1 - .3 * k; o.buf = .6 * smooth(m + .01, m + .1, M) * load; }
    return o;
  }
  // Tail in the propeller wash: rudder and elevator work before the aircraft is moving fast.
  wash() { const e = this.s.eng; return e.type === 'prop' && !this.s.vtol && e.dia ? 1 + (e.n > 1 ? .4 : 1) * Math.min(1.2, .3 * Math.max(0, this.thr || 0) / (e.n * .785 * e.dia * e.dia) / Math.max(60, this.qbar)) : 1; }
  // True airspeed over indicated. The flight model and its limits work in indicated speed; every readout shows true speed,
  // so limits, stall marks and the autothrottle target are multiplied by this before they are shown.
  get tk() { return this.ias > 15 ? this.tas / this.ias : 1 / Math.sqrt(this.at.sigma); }
  get mass() { const c = this.body.cut; return this.s.mass.empty * (1 - .07 * (2 - c[0] - c[1])) + this.s.mass.payload + this.fuel + (this.ext || 0) + this.store; }
  // Lift of the wing while the air still follows it. Slender wings add the pull of the vortex above them.
  attached(al, fl, pg = 1) { const A = this.s.aero; return A.CL0 + fl + A.CLa * al * pg + (A.Kv || 0) * al * Math.abs(al); }
  // Highest angle the flight computer allows now: flaps and high Mach numbers bring the stall closer.
  get aMax() { return this.s.limits.alpha * this.mf - (this.s.kind === 'fighter' && this.s.eng.type !== 'prop' ? 0 : this.flapData(this.flapPos)[2] * .25); }
  get aCrit() { return this.s.aero.aStall * this.mf - this.flapData(this.flapPos)[2] * .25; }
  axes() { this.r.set(1, 0, 0).applyQuaternion(this.q); this.u.set(0, 1, 0).applyQuaternion(this.q); this.f.set(0, 0, -1).applyQuaternion(this.q); }

  // Places the aircraft. hdg is true heading in radians.
  place({ x, y, z, hdg, speed = 0, gamma = 0, ground = false, throttle }) {
    const s = this.s, W = this.mass * G;
    let alpha = 0;
    if (s.gear.fixed) this.gearDown = true; this.gearPos = this.gearDown ? 1 : 0; this.flapPos = this.flap;
    if (s.heli) { alpha = placeHeli(this, { speed, ground, throttle, y }); this.air = ground ? 0 : 1; if (ground) { y = this.env.height(x, z) - s.gear.y - this.sag(); this.park = true; gamma = 0; } else this.gHold = null; }
    else if (!ground) {
      const at = isa(y, this.env.dT), qS = .5 * at.rho * speed * speed * s.S, fl = this.flapData(this.flapPos);
      alpha = clamp((W * Math.cos(gamma) / qS - s.aero.CL0 - fl[0]) / s.aero.CLa, -.1, s.aero.aStall * .9);
      if (s.aero.Kv) for (let i = 0; i < 6; i++) alpha = clamp(alpha - (this.attached(alpha, fl[0]) - W * Math.cos(gamma) / qS) / (s.aero.CLa + 2 * s.aero.Kv * Math.abs(alpha)), -.1, s.aero.aStall * .9);
      { const Mp = speed / at.a, pg = Mp < .9 ? 1 / Math.sqrt(1 - .55 * Mp * Mp) : Math.max(.45, 1.34 - (Mp - .9) * .75), want = W * Math.cos(gamma) / qS; for (let i = 0; i < 8; i++) alpha = clamp(alpha - (this.attached(alpha, fl[0], pg) - want) / (s.aero.CLa * pg + 2 * (s.aero.Kv || 0) * Math.abs(alpha)), -.1, s.aero.aStall * .9); } // air squeezes at speed: more lift per degree up to Mach 1, less past it
      const cl = W / qS, cd = s.aero.CD0 + s.aero.K * cl * cl + fl[1] + s.gearCD * this.gearPos;
      const Tn = cd * qS + W * Math.sin(gamma), th = clamp(Tn / this.maxDry(at, speed / at.a), 0, 1);
      this.in.throttle = throttle ?? Math.pow(th, .55) * (s.eng.ab ? .85 : 1);
      this.trim = clamp(-(s.aero.Cm0 + s.aero.Cma * alpha + Tn * s.eng.arm / (qS * s.c)) / s.aero.Cde, -1, 1);
      this.eng.forEach(e => e.n1 = this.n1cmd());
      this.air = 1; this.gHold = gamma; this.sonic = speed >= at.a;
    } else { alpha = s.gear.rest || 0; y = this.env.height(x, z) - s.gear.y - this.sag(); if (ground === 'water') { y = this.env.height(x, z) + s.sea.draft; this.gearDown = false; this.gearPos = 0; alpha = 0; } if (s.vtol) this.noz = this.nozCmd = 90; this.in.throttle = 0; this.park = true; this.eng.forEach(e => e.n1 = 21); this.trim = this.toTrim(); gamma = 0; }
    this.pos.set(x, y, z);
    this.q.setFromAxisAngle(new Vector3(0, 1, 0), -hdg).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), alpha + gamma));
    const h = Math.cos(gamma) * speed; this.vel.set(Math.sin(hdg) * h, Math.sin(gamma) * speed, -Math.cos(hdg) * h);
    if (!ground) { const w = this.env.wind(y - this.env.height(x, z), y, x, z); this.vel.x += w[0]; this.vel.z += w[2]; }
    this.w = [0, 0, 0]; this.axes(); this.derive(0);
  }
  // How far the struts give under the weight of the parked aircraft
  sag() { const L = this.s.legs?.[1]; if (!L) return .33 * this.s.gear.travel; let d = 0; const W = L.share * this.mass * G; for (let i = 0; i < 30; i++) d += (W - strut(L, d)) / (L.k * 2.5); return d; }
  // Makes everything whole again
  // An aircraft that lies on its belly or on a broken leg is lifted first and put back on its wheels
  repair() {
    const lift = this.onGround && !this.onWater && this.gs < 2 && !this.s.gear.none && (this.gearPos < .9 || this.contacts.some(c => c.gone)); this.body = whole(this.s); this.fx = null; freshEngines(this); this.contacts.forEach((c, n) => Object.assign(c, { ...newWheel(), d: c.d, on: c.on })); for (const e of this.eng) if (e.broken || e.cut) e.fail = e.broken = e.cut = false; this.torn = 0; this.flapLost = false; this.strain = 0;
    if (lift) { const th = this.in.throttle, n1 = this.eng.map(e => e.n1); this.gearDown = true; this.contacts.forEach(c => { c.d = 0; }); this.place({ x: this.pos.x, z: this.pos.z, hdg: this.hdg, ground: true }); this.in.throttle = th; this.eng.forEach((e, i) => { e.n1 = n1[i]; }); }
  }
  toTrim() { return this.s.toTrim ?? (this.s.kind === 'airliner' ? .06 : .05); }
  flapData(p) { const f = this.s.flaps, i = Math.min(Math.floor(p), f.length - 1), j = Math.min(i + 1, f.length - 1), k = p - i; return [1, 2, 3].map(n => f[i][n] + (f[j][n] - f[i][n]) * k); }
  maxDry(at, M) { return maxDry(this.s.eng, at, M); }
  // Approach and rotation speeds grow with the square root of weight.
  get kW() { const m = this.s.mass; return Math.sqrt(this.mass / (this.s.mref || m.empty + m.payload + .45 * m.fuel)); }
  get vRef() { return this.s.v.ref * this.kW; } get vRot() { return this.s.v.r * this.kW; }
  n1cmd() { const t = clamp(this.in.throttle / (this.s.eng.ab ? .85 : 1), 0, 1); return 21 + 79 * t; }

  derive(dt) {
    const p = this.pos, at = this.at = isa(p.y, this.env.dT); this.ground = this.env.height(p.x, p.z); this.agl = p.y - this.ground; this.ra = Math.max(0, this.agl + this.s.gear.y + .3 * this.s.gear.travel);
    const wd = this.env.wind(this.agl, Math.min(p.y, 14000), p.x, p.z), sg = this.env.rough ? this.env.rough(p, this.agl) : this.env.turb || 0, tb = this.turb;
    if (dt) { const L = Math.max(60, Math.min(this.agl, 500)), V = Math.max(20, this.tas || 0), k = Math.min(1, dt * V / L), n = sg * Math.sqrt(2 * k) * .9; for (let i = 0; i < 6; i++) tb[i] += -tb[i] * k + n * (Math.random() + Math.random() + Math.random() - 1.5) * 2; }
    this.windV = wd;
    const ax = this.vel.x - wd[0] - tb[0], ay = this.vel.y - (wd[1] || 0) - tb[1] * .7 * smooth(3, 40, this.ra), az = this.vel.z - wd[2] - tb[2];
    this.av = this.av || new Vector3(); this.av.set(ax, ay, az);
    const u = this.av.dot(this.f), v = this.av.dot(this.r), w = -this.av.dot(this.u); this.tas = Math.hypot(u, v, w);
    this.alpha = this.tas > 3 ? Math.atan2(w, u) : 0; this.beta = this.tas > 3 ? Math.asin(clamp(v / this.tas, -1, 1)) : 0;
    this.mach = this.tas / at.a; this.qbar = .5 * at.rho * this.tas * this.tas;
    const Mm = sq(this.mach), qc = at.P * ((Mm > 1 ? 166.92 * Math.pow(Mm, 3.5) / Math.pow(7 * Mm - 1, 2.5) : Math.pow(1 + .2 * Mm, 3.5)) - 1); this.ias = 340.294 * Math.sqrt(5 * (Math.pow(qc / 101325 + 1, 2 / 7) - 1));
    // Airspeed limit in calibrated knots. Where the real limit is equivalent airspeed (limits.eas), it is converted, which allows more at high Mach.
    const lim = this.s.limits; this.vmo = lim.Vmo * (lim.eas && this.tas > 30 ? Math.max(1, this.ias / (this.tas * Math.sqrt(at.rho / 1.225))) : 1);
    this.gs = Math.hypot(this.vel.x, this.vel.z); this.vs = this.vel.y;
    this.theta = Math.asin(clamp(this.f.y, -1, 1)); this.phi = Math.atan2(-this.r.y, this.u.y);
    this.hdg = Math.atan2(this.f.x, -this.f.z); this.track = this.gs > 2 ? Math.atan2(this.vel.x, -this.vel.z) : this.hdg;
    this.gamma = this.tas > 5 ? Math.atan2(this.vel.y, Math.max(1, this.gs)) : 0;
  }

  // Airbrakes move like something heavy on a ram: they gather speed, run, and slow down before the stop. Strong airflow holds them part of the way shut.
  airbrake(dt, pres) {
    const s = this.s, b = s.brake; if (!b) { this.spoilerPos = this.sbV = 0; return; } const top = this.onGround && s.kind === 'airliner' && b.cl < -.2 ? 1.4 : 1;
    this.sbMax = clamp(b.q * 1000 / Math.max(1, this.qbar), .3, 1); const want = Math.min(this.sb !== null && !this.onGround ? this.sb : this.spoiler ? top : 0, this.sbMax * top), d = want - this.spoilerPos, vm = 1.25 / b.t * (d > 0 ? pres : 1), ac = vm * 5 / b.t, v = clamp(Math.sign(d) * Math.sqrt(1.6 * ac * Math.abs(d)), -vm, vm);
    this.sbV = (this.sbV || 0) + clamp(v - (this.sbV || 0), -ac * dt, ac * dt); this.spoilerPos = clamp(this.spoilerPos + this.sbV * dt, 0, 1.4); if (Math.abs(d) < .002 && Math.abs(this.sbV) < .05 || (want - this.spoilerPos) * d < 0) { this.spoilerPos = want; this.sbV = 0; }
  }
  // Drag of the airbrakes. A panel that is only a little open stays mostly in the slow air along the skin
  brakeCD(M) { const s = this.s, p = this.spoilerPos; return p > 0 ? s.spoilerCD * (s.spoilerCL || s.glide ? p : p * (.45 + .55 * p)) * (1 + .25 * smooth(.75, 1.05, M) - .35 * smooth(1.2, 2.2, M)) : 0; }
  autopilot(dt) {
    const a = this.ap, V = Math.max(this.s.kind === 'light' ? 22 : 40, this.tas); this.apBank = null; this.apGamma = null;
    if (a.ils) {
      const i = a.ils, dx = this.pos.x - i.x, dz = this.pos.z - i.z, sx = Math.sin(i.crs), cz = -Math.cos(i.crs);
      i.along = -(dx * sx + dz * cz); i.xt = dx * -cz + dz * sx; // along: distance to threshold, xt: right of centreline
      i.loc = Math.atan2(i.xt, Math.max(300, i.along + i.len + 300)); const d = i.along + 300; i.gsAlt = i.elev + Math.max(0, d) * Math.tan(3 * DEG);
      i.gsd = d > 150 ? Math.atan2(this.pos.y + this.s.gear.y - i.elev, d) - 3 * DEG : 0; i.dist = Math.hypot(dx, dz);
      i.valid = Math.abs(i.loc) < 35 * DEG && i.along > -i.len && i.dist < 46000;
    }
    if (a.at && !this.s.heli) {
      const err = a.spd - this.ias, acc = (this.ias - (this.lastIas ?? this.ias)) / dt; this.lastIas = this.ias; this.accF = (this.accF || 0) + (acc - (this.accF || 0)) * Math.min(1, dt * 1.5);
      if (a.flare && this.ra < (this.vRef < 40 ? .6 : this.vRef < 50 ? 2.5 : 9)) this.in.throttle = Math.max(0, this.in.throttle - dt * .25);
      else { const want = clamp(err * .12, -1.2, 1.2); this.in.throttle = clamp(this.in.throttle + clamp((want - this.accF) * .09, -.16, .16) * dt * (this.s.eng.ab ? .7 : 1), 0, this.s.eng.ab ? .85 : 1); }
    } else this.lastIas = null;
    if (this.s.airbus && this.alpha > 12.5 * DEG && this.ra > 30 && !this.onGround) { if (!this.afloor) this.events.push('afloor'); this.afloor = true; this.in.throttle = 1; } else if (this.alpha < 9 * DEG) this.afloor = false;
    if (!a.on) { a.hov = a.desc = false; return; }
    const maxB = this.s.kind === 'fighter' ? 40 * DEG : 25 * DEG, turn = e => clamp(e * V / 180 * 1.1, -maxB, maxB); let vsT;
    if (a.lat === 'APP' && a.ils) {
      const i = a.ils; if (!a.loc && i.valid && Math.abs(i.loc) < 2.2 * DEG && a.auto !== 'route' && i.along > 1500 && Math.abs(wrapPi(this.track - i.crs)) < 60 * DEG) { a.loc = true; this.events.push('loc'); }
      const kt = this.s.glide ? .4 : .15; if (a.loc) this.apBank = clamp(wrapPi(i.crs + clamp(-i.xt / Math.max(300, V * (this.s.glide ? 7 : 15)), -.6, .6) - this.track) * V / G * kt, -maxB, maxB) * (this.ra < 15 ? .5 : 1); // a glider keeps slowing down, so the crosswind needs firmer corrections
      else this.apBank = turn(wrapPi(a.hdg - this.hdg));
      if (a.loc && !a.gs && Math.abs(i.gsd) < .25 * DEG) { a.gs = true; this.events.push('gs'); }
      if (a.loc && this.s.vtol && this.hoverLand(a, i, dt)) return;
      if (a.loc && this.s.glide) { a.gs = true; const g = this.s.glide, d = i.along + 250, w = 420, e = (d - g.inner) / w, k = Math.tan(g.angle * DEG) - .026, H = i.elev + Math.max(0, d) * .026 + k * w * (e > 30 ? e : Math.log(1 + Math.exp(e))); // steep glide, then a shallow final segment that bleeds off speed
        if (this.ra < 14) a.flare = true; vsT = a.flare ? Math.max(-(.55 + this.ra * .17), -.03 * this.gs) : -(.026 + k / (1 + Math.exp(-(e - this.gs * 2 / w)))) * this.gs + clamp((H - this.pos.y - this.s.gear.y) * .22, -14, 9); this.sb = d > g.inner ? clamp(.5 + (this.ias - g.v * KT) * .05, 0, 1) : this.ra > 14 && this.ias > (this.vRef + 25) * KT ? .6 : 0; }
      else if (a.gs) {
        if (this.ra < 14) a.flare = true;
        vsT = a.flare ? Math.max(-(.55 + this.ra * .17), -.056 * this.gs) : -Math.tan(3 * DEG) * this.gs + clamp((i.gsAlt - (this.pos.y + this.s.gear.y)) * .22, -4, 3);
      }
    } else this.apBank = turn(wrapPi(a.hdg - this.hdg));
    if (vsT === undefined) {
      if (a.vert === 'VS') { vsT = a.vs; if (Math.abs(a.alt - this.pos.y) < Math.abs(this.vs) * 6 + 15 && (a.alt - this.pos.y) * a.vs >= 0) a.vert = 'ALT'; }
      else { const lim = this.s.vsL ?? (this.s.kind === 'airliner' ? 11 : 30); vsT = clamp((a.alt - this.pos.y) * .12, -lim * .8, lim); }
      if (vsT > 0 && this.ias < a.spd - 8) vsT *= clamp((this.ias - a.spd + 22) / 14, 0, 1);
    }
    this.apGamma = Math.asin(clamp(vsT / V, -.5, .4));
  }
  // Automatic vertical landing: slow down along the glidepath, stop over the runway, then settle.
  hoverLand(a, i, dt) {
    const s = this.s, sx = Math.sin(i.crs), cz = -Math.cos(i.crs), va = this.vel.x * sx + this.vel.z * cz, vy = -this.vel.x * cz + this.vel.z * sx, dist = i.along + 120, dec = 1.0;
    if (!a.hov) { if (!a.gs || dist > va * va / (2 * dec) + va * 7) return false; a.hov = true; a.at = false; this.events.push('hover'); }
    this.nozCmd = 90; const vd = dist > 0 ? Math.min(va + 3, Math.sqrt(2 * dec * dist)) : dist * .3, close = dist < 90;
    const ax = clamp((close ? clamp(dist * .25, -6, 11) - va : vd - va) * .55 - (!close && vd < va + 2.9 ? dec : 0), -1.9, 1.2), ay = clamp(-i.xt * .06 - vy * .45, -1.5, 1.5);
    if (Math.abs(dist) < 12 && Math.abs(va) < 1.5 && Math.abs(vy) < 1) a.desc = true; const h = this.pos.y + s.gear.y, top = Math.max(i.gsAlt, i.elev + 16);
    this.hc = { th: clamp(-Math.atan(ax / G) + (90 - this.noz) * DEG * .5, -.12, .2), ph: Math.atan(ay / G), r: clamp(wrapPi(i.crs - this.hdg) * .7, -.3, .3), vs: a.desc ? (this.ra > 7 ? -2 : -.9) : clamp((top - h) * .35, -5, 3) }; this.apBank = 0; this.apGamma = 0; void dt; return true;
  }

  // Mouse aim: turns a wanted direction into the g and roll that swing the nose there. The wing's lift is pointed
  // along the acceleration needed, plus the part that holds the aircraft up.
  instruct(d) {
    if (this.s.kind !== 'fighter') { const el = Math.asin(clamp(d.y, -1, 1)), dh = wrapPi(Math.atan2(d.x, -d.z) - this.hdg), h = this.hdg + clamp(dh, -1, 1); d = (this.aimD ||= new Vector3()).set(Math.sin(h) * Math.cos(el), Math.sin(el), -Math.cos(h) * Math.cos(el)); } // long turns go round, never under
    const s = this.s, heavy = s.kind === 'airliner', V = Math.max(20, this.tas), dot = clamp(d.dot(this.f), -1, 1), E = Math.acos(dot), k = (heavy ? .42 : s.kind === 'light' ? .95 : 1.8) * V * E / Math.max(.02, Math.sin(E) || .02);
    const A = this.aimA ||= new Vector3(); A.copy(d).addScaledVector(this.f, -dot).multiplyScalar(k); const m = A.length(), cap = s.limits.nz[1] * G * 1.3; if (m > cap) A.multiplyScalar(cap / m);
    const fy = this.f.y; A.y += G * (1 - fy * fy); A.x -= G * fy * this.f.x; A.z -= G * fy * this.f.z; // hold the aircraft up
    let push = 0; if (heavy || E < .38) { const lo = (heavy ? .35 : .3) * G * (1 - fy * fy); if (A.y < lo) { push = heavy ? 0 : Math.max(A.y - lo, -1.3 * G); A.y = lo; } } // push the nose over for a small descent, do not roll upside down
    if (s.limits.bank < 2) { const h = Math.hypot(A.x, A.z), mx = Math.tan(s.limits.bank * .85) * Math.max(.5 * G, A.y); if (h > mx) { A.x *= mx / h; A.z *= mx / h; } } // staying up comes before turning
    // The last degree or two is flown with the rudder, so the wings do not rock while aiming.
    let yaw = 0; if (!heavy && this.ra > s.b) { const f = 1 - smooth(.02, .09, E); if (f > 0) { const side = d.dot(this.r); yaw = clamp(side * 9, -.55, .55) * f; const h = 1 - .6 * f; A.x *= h; A.z *= h; } }
    const x = A.dot(this.r), y = A.dot(this.u) + push; let roll = Math.atan2(x, y - push); const l = Math.hypot(x, y - push); if (l < .3 * G) roll *= l / (.3 * G);
    if (this.ra < s.b && Math.abs(this.phi) < 1.5) { const B = Math.asin(clamp((this.ra - 2) / (s.b / 2), .02, .96)); roll = clamp(this.phi + roll, -B, B) - this.phi; } // keep the wingtips off the ground
    return { nz: y / G, roll, yaw, e: d.dot(this.u), w: this.hb > 0 ? 0 : 1 - smooth(.03, .12, E) };
  }

  // Flight control laws. Fly-by-wire inverts the aerodynamic model to track the commanded g, roll rate and sideslip.
  control(dt) {
    const s = this.s, A = s.aero, L = s.limits, I = this.I, Clb = this.Clb ?? A.Clb, [p, q, r] = this.w, V = Math.max(s.kind === 'light' ? 15 : 45, this.tas), qS = Math.max(s.kind === 'light' ? 90 : 300, this.qbar) * s.S, W = this.mass * G, i = this.in, ap = this.ap.on;
    const k = s.k ?? (s.kind === 'airliner' ? 2.2 : 5), aim = !ap && this.aim, fbw = s.law === 'fbw' || this.assist || ap || !!aim, hat2 = s.c / (2 * V), hatb = s.b / (2 * V);
    let e = i.pitch + (fbw ? 0 : this.trim), a = i.roll, d = i.yaw;
    if (!fbw) d += clamp(-r * 1.2 + (G / V) * Math.sin(this.phi) * 1.2, -.25, .25) * this.air; // yaw damper
    if (fbw) {
      const nza = Math.max(1.5, qS * A.CLa / W), cg = Math.cos(this.theta) * Math.cos(this.phi), qk = (this.nzA - cg) * G / V;
      const bankC = Math.min(Math.abs(this.phi), s.kind === 'fighter' ? 60 * DEG : s.kind === 'light' ? 50 * DEG : 35 * DEG);
      let stick = ap ? 0 : i.pitch, level = Math.abs(this.phi) < 100 * DEG, base = level && Math.abs(this.theta) < 75 * DEG ? Math.cos(this.gamma) / Math.cos(bankC) : Math.cos(this.theta) * Math.cos(this.phi);
      if (Math.abs(stick) > .03 || !level || this.air < .5) this.gHold = null; else if (this.gHold === null) this.gHold = this.gamma;
      let gt = ap && this.apGamma !== null ? this.apGamma : this.gHold;
      if (gt !== null) base += clamp((gt - this.gamma) * V / G * (ap ? .55 : .4), ap ? -.45 : -.3, ap ? .5 : .3) ;
      const nzs = clamp(base + (stick > 0 ? stick * Math.max(.3, L.nz[1] - base) : stick * Math.max(.3, base - L.nz[0])), L.nz[0], L.nz[1]);
      let nzc = nzs; const want = aim && this.air > .5 ? this.instruct(aim) : null;
      if (want && !this.aimKeys.pitch) { nzc = clamp(want.nz, L.nz[0], L.nz[1]); this.gHold = null; }
      const kn = s.kind === 'airliner' ? 1.1 : 2.6; this.nzI = this.air < .6 || s.kind === 'airliner' ? 0 : clamp((this.nzI || 0) + (nzc - this.nzA) * dt * 1.2, -.6, .6) * (1 - dt * .05);
      let qc = clamp(qk + kn * (nzc + this.nzI - this.nzA) / nza, -L.q, L.q);
      if (want && want.w && !this.aimKeys.pitch) qc += (clamp((s.kind === 'airliner' ? .9 : 2.6) * want.e, (L.nz[0] - cg) * G / V, (L.nz[1] - cg) * G / V) - qc) * want.w; // close to the mark, hold the nose itself on it and let the flight path follow
      const aM = this.aMax; qc = clamp(qc, qk + 1.6 * (-aM * .6 - this.alpha), qk + 1.6 * (aM - this.alpha));
      if (s.kind === 'airliner' && !ap) { if (this.theta > 28 * DEG) qc = Math.min(qc, 0); if (this.theta < -15 * DEG) qc = Math.max(qc, .3 * DEG); }
      const sc = this.transonic(), blow = this.wash(), cm = A.Cm0 + this.cmA() + sc.cm + A.Cmq * hat2 * q + (this.thr || 0) * s.eng.arm / (qS * s.c) - this.flapData(this.flapPos)[0] * .03;
      const tv = s.eng.tvc ? (this.thr || 0) * s.eng.tvc * 6 / (qS * s.c) : 0;
      const ec = clamp((k * (qc - q) * I[1] / (qS * s.c) - cm) / (A.Cde * sc.ce * blow + tv), -1, 1);
      // Roll
      let pc = i.roll * L.p * Math.min(1, .35 + this.qbar / (s.kind === 'light' ? 1700 : 9000));
      if (ap && this.apBank !== null) pc = clamp((this.apBank - this.phi) * (s.kind === 'airliner' ? .8 : 1.6), -L.p * .5, L.p * .5);
      else if (L.bank < 2) { const soft = 33 * DEG; if (Math.abs(i.roll) < .03 && Math.abs(this.phi) > soft) pc = -Math.sign(this.phi) * (Math.abs(this.phi) - soft) * .6; pc = clamp(pc, (-L.bank - this.phi) * 1.2, (L.bank - this.phi) * 1.2); }
      if (!ap && this.vRef < 50 && Math.abs(i.roll) < .03 && Math.abs(this.phi) < 35 * DEG) pc = clamp(-this.phi * 1.2, -.06, .06); // the first aeroplanes had no stability of their own: hands off, the help keeps the wings level
      if (want && !this.aimKeys.roll) pc = clamp(want.roll * (s.kind === 'airliner' ? .9 : 2.6), Math.max(-L.p, L.bank < 2 ? (-L.bank - this.phi) * 1.2 : -9), Math.min(L.p, L.bank < 2 ? (L.bank - this.phi) * 1.2 : 9));
      if (s.kind === 'fighter') pc *= clamp(1.25 - this.alpha / (40 * DEG), .25, 1);
      const lost = this.body.sys.on, tl = s.law === 'fbw' ? .4 : .15; if (lost && this.air > .6) this.pI = clamp((this.pI || 0) + (pc - p) * dt * .8, -tl, tl); else this.pI = 0; // trims out what a hurt wing does, as far as it can. The rest is up to the pilot.
      const ac = clamp((lost ? this.pI : 0) + ((k * 1.2 * (pc - p) * I[0] - this.mR) / (qS * s.b) - Clb * this.beta - hatb * (A.Clp * p + A.Clr * r)) / (A.Cda * sc.ce), -1, 1);
      // Yaw: coordinate the turn, let the pedals command sideslip
      const bc = -clamp(i.yaw + (want ? want.yaw : 0), -1, 1) * (s.kind === 'airliner' ? 9 : 7) * DEG, rc = p * Math.tan(clamp(this.alpha, -.5, .7)) + G / V * Math.sin(this.phi) * Math.cos(this.theta) + (ap && this.ap.flare && this.ap.ils && this.ra < 6 ? 1.1 * wrapPi(this.ap.ils.crs - this.hdg) : this.beta - bc); // swing the nose straight just before touchdown
      const tvy = 0, rdc = clamp(((k * .8 * (rc - r) * I[2] - this.mY) / (qS * s.b) - (A.Cnda || 0) * A.Cda * this.cl * ac - A.Cnb * this.beta - hatb * (A.Cnp * p + A.Cnr * r)) / (A.Cdr * sc.ce * blow + tvy), -1, 1);
      if (aim && !this.aimKeys.pitch) { const el = Math.asin(clamp(aim.y, -1, 1)); i.pitch = this.air < 1 && this.ias > (this.vRot - 6) * KT * .97 ? clamp((Math.min(el, heavyRot(s)) - this.theta) * 5, -.6, 1) : 0; }
      if (s.gear.rest && this.onGround && i.brake > .1 && this.assist && i.throttle < .3) i.pitch = Math.max(i.pitch, .7 * (1 - smooth(.5, .72, this.ias / (this.vRef * KT)))); // stick back while braking keeps the tail down
      const m = this.air, lim = s.kind === 'airliner' && i.pitch > 0 ? clamp((9.5 * DEG - this.theta) / (4 * DEG), -.2, 1) : 1; e = clamp(i.pitch * .8 * lim + (s.kind === 'airliner' ? this.toTrim() : 0) - (s.L > 50 ? 9 : 1.5) * q * (1 - m), -1, 1) * (1 - m) + ec * m; a = clamp(a - this.phi * 3 - p * .8, -1, 1) * (1 - m) + ac * m; d = clamp(d - r * 1.5, -1, 1) * (1 - m) + rdc * m;
    }
    const X = this.fx, H = this.body.sys, rate = dt * (s.kind === 'airliner' ? 3 : s.kind === 'light' ? 6 : 9) * (X?.rate ?? 1), S = this.surf;
    if (H.on) { // hurt controls: a jammed run holds its surface, and without hydraulics only a little movement is left around the trim
      if (X && X.auth < 1) { const u = X.auth, T = H.trim ||= [S.e, S.a, S.r]; for (const [n, v] of [e, a, d].entries()) T[n] += clamp(clamp(v, -1, 1) - T[n], -dt * .025, dt * .025); e = clamp(e, T[0] - u, T[0] + u); a = clamp(a, T[1] - u, T[1] + u); d = clamp(d, T[2] - u, T[2] + u); } else H.trim = null;
      e = clamp(e, -1, 1) * H.cut.e; a = clamp(a, -1, 1) * H.cut.a; d = clamp(d, -1, 1) * H.cut.r; // a cut cable or line moves less, or nothing
      if (H.jam.e) e = H.jam.e.v; if (H.jam.a) a = H.jam.a.v; if (H.jam.r) d = H.jam.r.v;
    }
    if (s.stiff) { const k = s.stiff / Math.max(1, this.qbar), lim = Math.min(1, k), le = Math.min(1, k * 1.7); a = clamp(a, -lim, lim); e = clamp(e, -le, le); d = clamp(d, -le, le); } // no power assistance: the stick gets heavy at speed
    S.e += clamp(clamp(e, -1, 1) - S.e, -rate, rate); S.a += clamp(clamp(a, -1, 1) - S.a, -rate, rate); S.r += clamp(clamp(d, -1, 1) - S.r, -rate, rate);
  }
  cmA() { const A = this.s.aero, a = this.alpha; return (A.Cma + A.CLa * this.s.tank.cg * (this.fuel / this.s.mass.fuel - .45)) * clamp(a, -1, 1) - this.sep * (this.s.kind === 'airliner' ? .15 : .22) * Math.sign(a) + this.cmS; }

  step(dt) {
    if (this.crashed) { if (this.gone || this.still > 1.2) return; const i = this.in; i.pitch = i.roll = i.yaw = i.throttle = 0; i.reverse = false; i.brake = 0; this.aim = null; this.ap.on = this.ap.at = false; if (this.onGround || this.onWater) for (const e of this.eng) e.fail = true; }
    if (this.s.heli) return heliStep(this, dt);
    const s = this.s, A = s.aero, i = this.in, dg = effects(this), B = this.body, tk = s.tank, df = (this.fuel - .4 * s.mass.fuel); this.t += dt; this.derive(dt); const sy = B.sys, pres = 1 - (dg.dry || 0); if ((this.sysT = (this.sysT || 0) + dt) > .0665) { systems(this, this.sysT); this.sysT = 0; if (this.gone) return; }
    this.I[0] = s.I[0] + df * tk.x; this.I[1] = s.I[1] + df * tk.y; this.I[2] = s.I[2] + df * (tk.x + tk.y); // fuel in the wings makes a heavy aircraft slower to roll, and lighter ones livelier as it burns off
    // Systems
    if (!sy.flapJam) this.flapPos += clamp(this.flap - this.flapPos, -dt * .22, dt * .22) * pres;
    if (s.gear.fixed) this.gearDown = true; if (s.gear.none) this.gearDown = false; if (!sy.gearJam) this.gearPos = clamp(this.gearPos + (this.gearDown ? dt * Math.max(pres, .3) : -dt * pres) / s.gear.time, 0, 1); // without pressure the gear still falls down by its own weight, but cannot come up
    if (!(this.ap.on && this.ap.gs)) this.sb = null; this.airbrake(dt, pres);
    this.trim = clamp(this.trim + i.trimRate * dt * .09, -1, 1);
    this.autopilot(dt); this.control(dt);
    // Engines
    const vt = s.vtol; if (vt) { let want = this.nozCmd; if ((this.assist || this.ap.on) && this.noz > 2 && !this.onGround) { const fd = this.flapData(this.flapPos), vs = Math.sqrt(2 * this.mass * G / (1.225 * s.S * (A.CL0 + fd[0] + A.CLa * 9 * DEG))); want = Math.max(want, 78 * (1 - smooth(.4 * vs, vs, this.ias))); } // keep enough lift from the nozzles until the wing can carry the weight
      this.noz += clamp(want - this.noz, -vt.rate * dt, vt.rate * dt); this.hb = smooth(35, 65, this.noz); }
    const M = this.mach, dry = this.maxDry(this.at, M) * (vt && vt.lift ? 1 + vt.lift * smooth(40, 75, this.noz) : 1) / s.eng.n, abOn = s.eng.ab && i.throttle > .86; let T = 0, yawT = 0, ff = 0;
    const revCmd = i.reverse && this.onGround && s.eng.rev ? 1 : 0;
    this.eng.forEach((e, n) => {
      if (s.habit.carb && !n) { this.cut = this.nzA < -.05 && this.air > .9 ? Math.min(1.2, (this.cut || 0) + dt * 2) : Math.max(0, (this.cut || 0) - dt); } // a float carburettor starves when the aircraft is pushed over
      const dead = e.fail || this.fuel <= 0, mill = dead ? 8 + Math.min(22, this.tas * .12) : 0, cmd = (dead ? e.broken && !this.body.prop[n] ? 0 : mill : revCmd ? 85 : this.n1cmd()) - (e.rough ? e.rough * e.noise * 16 : 0), up = cmd > e.n1, prop = s.eng.type === 'prop', x = e.n1 / 100;
      // Turbines gather speed slowly from idle and faster near full power. Thin air makes them slower still.
      const tau = s.eng.spool * (prop || s.eng.type === 'rocket' ? (up && e.n1 < 55 ? .42 : .24) : up ? (.62 - .44 * x) * (1 + .5 * (1 - Math.min(1, this.at.sigma))) : .2 + .1 * (1 - x));
      e.n1 += (cmd - e.n1) * Math.min(1, dt / (!dead && e.n1 < 18 ? Math.max(tau, prop ? 2.2 : 5) : tau)); // an engine that starts from rest takes its time
      const lit = abOn && !dead && e.n1 > 95; e.lt = lit ? (e.lt || 0) + dt : 0; e.ab += ((e.lt > .35 ? (i.throttle - .86) / .14 * .7 + .3 : 0) - e.ab) * Math.min(1, dt * (lit ? 2.2 : 4)); e.rev += clamp(revCmd - e.rev, -dt * .8, dt * .8); // the burner takes a moment to light
      e.dead = dead ? (e.dead || 0) + dt : 0;
      const f = Math.pow(clamp((e.n1 - 21) / 79, 0, 1), 1.8); let t = (dead ? 0 : (.035 + .965 * f) * dry * dg.eng * e.pw * (1 - Math.min(1, this.cut || 0)) * (1 + e.ab * (s.eng.ab / s.eng.mil - 1) * (1 + .12 * M))) * (e.rev > .5 ? -s.eng.rev : 1);
      // A dead engine is a brake. A windmilling propeller drags hard until it is feathered.
      if (dead && s.eng.type !== 'rocket' && !(sy.on && B.lost.has('eng' + n))) { const D = this.qbar * (prop ? .785 * s.eng.dia ** 2 * (s.eng.n > 1 && e.dead > 4 || s.eng.electric ? .012 : .085) : s.eng.mil / 9e4 * .07) * (s.vtol ? .2 : 1); t -= D; }
      e.thrust = t; T += t; yawT -= t * s.eng.y[n]; const w = s.eng.type === 'prop' ? (dead ? 0 : (.08 + .92 * f * powerLeft(s.eng, this.at)) * s.eng.power * s.eng.sfc) : s.eng.type === 'rocket' ? (f > .02 && !dead ? t * s.eng.tsfc : 0) : Math.abs(t) * s.eng.tsfc * ((1 + .45 * Math.min(M, 1.35)) * (1 - e.ab) + e.ab * (2.7 - .1 * Math.min(M, 3))) + (dead ? 0 : s.eng.mil * (s.eng.idle || 1e-6)); e.ff = dead ? 0 : w; ff += e.ff;
    });
    if (this.hb > 0 && (this.assist || this.ap.on)) { // height hold in the hover: half throttle stays level
      const hov = this.ap.on && this.ap.hov, c = (i.throttle - .5) * 2; let vc = hov ? this.hc.vs : Math.abs(c) < .06 ? 0 : c > 0 ? c * 6 : c * 5; if (!hov && this.ra < 9) vc = Math.max(vc, -1.4); const max = dry * s.eng.n * (this.fuel > 0 ? this.eng.reduce((a, e) => a + (e.fail ? 0 : e.pw), 0) / s.eng.n : 0);
      const up = Math.max(.35, this.u.y * Math.sin(this.noz * DEG) + this.f.y * Math.cos(this.noz * DEG)), idle = this.onGround && vc <= 0, want = idle ? 0 : clamp((this.mass * (G + 1.3 * (vc - this.vs)) - (this.Fay || 0)) / up, 0, max);
      this.hT += (want - this.hT) * Math.min(1, dt * (idle ? 1.5 : 4)); T += (this.hT - T) * this.hb; yawT *= 1 - this.hb; this.eng.forEach(e => { if (!e.fail) e.n1 += (21 + 79 * Math.pow(clamp(T / Math.max(1, max), 0, 1), .556) - e.n1) * this.hb; });
    } else this.hT = T;
    this.thr = T * (1 - this.hb); this.ff = ff; if (!this.infiniteFuel) { if (this.ext > 0) this.ext = Math.max(0, this.ext - ff * dt); else this.fuel = Math.max(0, this.fuel - ff * dt); }
    // Aerodynamics
    const sc = this.transonic(); if (this.mach >= 1 && !this.sonic) { this.sonic = true; this.events.push('mach1'); } else if (this.mach < .96) this.sonic = false;
    this.strain = Math.max(0, this.strain - .12 * dt); // built up by too many g, further down. Speed alone never breaks an undamaged wing.
    const m = this.mass, qS = this.qbar * s.S, al = this.alpha, be = this.beta, V = Math.max(8, this.tas), fl = this.flapData(this.flapPos), [p, q, r] = this.w;
    if (this.flapLost) fl[0] = fl[1] = fl[2] = 0;
    // The wing is worked out in six strips. Each meets the air at its own angle, because a rolling wing goes down on one side
    // and up on the other, and each lets go and recovers in its own time. Wing drop, spins and pitch-up come out of that.
    const jet = s.kind === 'fighter' && s.eng.type !== 'prop', S = this.surf, X = this.sepS, tb = this.turb; this.mf = 1 - (jet ? .15 : .22) * smooth(jet ? .5 : .4, jet ? .95 : .8, M);
    const as = this.aCrit, pg = (M < .9 ? 1 / Math.sqrt(1 - .55 * M * M) : Math.max(.45, 1.34 - (M - .9) * .75)) * sc.cl, X6 = dg.d;
    let cw = 0, uneven = 0, sep = 0, roll = 0, yawD = 0, pit = 0, sd = 0, out = 0;
    for (let n = 0; n < 6; n++) {
      const k = s.strips[n], a = al + clamp(p * k.y * s.b / V, -.7, .7), as_ = as + k.as + k.q * S.a * k.ail * .05, x1 = 1 / (1 + Math.exp((as_ - Math.abs(a)) / A.sepW)), x = X[n] += (x1 - X[n]) * Math.min(1, dt * V / ((x1 > X[n] ? 4 : 9) * s.c));
      const fs = fl[0] * dg.flap[n < 3 ? 0 : 1], lin = this.attached(a, fs, pg), c = lin * (1 - x) + (1.15 * Math.sin(2 * a) + fl[0] * .4 * Math.cos(a)) * x, d = X6[n], w = 1.8 * sq(Math.sin(a)) * x;
      cw += k.w * c * d; sep += k.w * x; sd += k.w * w; roll -= k.w * k.y * ((c - lin) * s.rk + c * (d - 1) + (fs - fl[0]) * (1 - x)); yawD += k.w * k.y * w; pit -= k.w * k.z * (c - lin); if (k.ail === 1) out += x * .5; uneven += k.q * (1 - d) / 3;
    }
    this.sep = sep;
    const hb = Math.max(.02, (this.agl + .5) / s.b), ge = sq(16 * hb) / (1 + sq(16 * hb)); // near the ground the wingtip vortices are squashed: more lift, less drag, and the nose wants to drop
    const cl = cw * (1 + .06 * (1 - ge)) + s.spoilerCL * this.spoilerPos * (this.onGround ? 1.8 : .7) * (1 - sep), ki = indK(A, M) * cl * cl, suct = Math.max(0, cl * Math.tan(clamp(al, -.8, .8)) - ki) * (jet ? .5 : s.kind === 'airliner' ? 0 : .12) * smooth(.4, .95, Math.abs(al) / as); // past moderate angles the leading edge stops pulling forward, so hard turns cost speed
    this.cmS = clamp(pit * .5, -.12, .12) - (jet ? .02 : .3) * smooth(as, as + .4, Math.abs(al)) * Math.sign(al) - (this.onGround ? 0 : .035 * (1 - ge) * cl * (s.tail?.Vh > .1 ? 1 : 0));
    const cd = A.CD0 + this.storeCD + waveCD(A, M, supersonic(s), cl) + suct * (1 - sep) + ki * (.45 + .55 * ge) * (1 - sep) + sd + fl[1] + s.gearCD * (this.gearPos + (s.gear.fixed ? 0 : .5 * Math.sin(Math.PI * this.gearPos))) + this.brakeCD(M) + .8 * be * be + dg.drag;
    this.cl = cl; this.cd = cd; const F = this.F.set(0, -m * G, 0);
    if (this.tas > 1) F.addScaledVector(this.av, -cd * qS / this.tas);
    F.addScaledVector(this.u, Math.cos(al) * cl * qS).addScaledVector(this.f, Math.sin(al) * cl * qS).addScaledVector(this.r, A.Cyb * be * qS); this.Fay = F.y + m * G; if (vt && this.noz > 0) F.addScaledVector(this.f, T * Math.cos(this.noz * DEG)).addScaledVector(this.u, T * Math.sin(this.noz * DEG)); else F.addScaledVector(this.f, T);
    this.nzA = (cl * Math.cos(al) + cd * Math.sin(al)) * qS / (m * G);
    // Too many g: the structure gives way at one and a half times its limit
    if (Math.abs(this.nzF) > s.gUlt && !this.onGround && this.air > .9) { this.strain = clamp(this.strain + (Math.abs(this.nzF) / s.gUlt - .9) * 6 * dt, 0, 1); if (this.strain >= 1 && !this.torn) { this.torn = weaker(this); this.events.push('wingoff'); breakWing(this, this.torn, .22); } }
    // Flaps left out far above their limit bend and tear away
    const fv = s.flapVmo[Math.ceil(this.flapPos - .1)] || 999; this.flapT = this.flapPos > .15 && this.ias > fv * KT * 1.22 ? this.flapT + dt : Math.max(0, this.flapT - dt); if (this.flapT > 2 && !this.flapLost && this.air > .9) { this.flapLost = true; this.events.push('flapoff'); for (const n of SIDES) loseSurface(this, 'flap' + n, true); }
    const gv = s.gearVmo * KT * 1.5; if (this.gearPos > .3 && !s.gear.fixed && this.ias > gv && this.air > .9) { if ((this.gearT = (this.gearT || 0) + dt * (this.ias / gv) ** 4) > 4) { this.gearT = 2.5; const n = Math.random() * this.contacts.length | 0; if (!this.contacts[n].gone) breakLeg(this, n, 'air'); } } else this.gearT = 0; // wheels out far above their limit are torn off
    const hc = s.c / (2 * V), hbb = s.b / (2 * V), deep = smooth(as, as + .35, Math.abs(al)), eff = (1 - .45 * sep) * sc.ce, ea = (1 - .72 * out) * sc.ce * dg.ail, te = eff * this.wash() * dg.elev, tr = eff * this.wash() * dg.rud, fin = (1 - (jet ? .3 : .55) * deep) * dg.fin, damp = Math.max(0, fin), early = s.habit.warn * .1, Clb = this.Clb = clamp(A.Clb + A.ClbCL * cl, -.3, .05);
    const sh = this.buffet = Math.max(sc.buf, s.spoilerCL || s.brake?.surf ? 0 : .07 * this.spoilerPos * Math.min(1, this.qbar / 12000) * (this.onGround ? 0 : 1), .32 * smooth(.92 - early, 1.02, Math.abs(al) / as) * Math.min(1, this.qbar / 5000) * (this.onGround ? 0 : 1)), jig = sh * (Math.sin(this.t * 37) + Math.sin(this.t * 53.7 + 1));
    // Propeller: torque rolls the aircraft, the spiral slipstream and the harder-biting downgoing blade swing the nose left, and the disc is a gyroscope
    let pR = 0, pY = 0, pP = 0; if (s.eng.torque && s.eng.om) { const f = Math.max(0, T) * s.eng.dia, on = this.eng[0].dead ? 0 : 1; pR = -on * s.eng.torque * s.eng.power * Math.pow(clamp((this.eng[0].n1 - 21) / 79, 0, 1), 1.8) * Math.min(1, this.at.sigma * 1.3) / s.eng.om * (this.onGround ? .3 : .8); pY = -f * s.eng.torque * (.035 * Math.max(0, 1 - V / 90) + .12 * Math.sin(al) * (this.onGround ? .4 : 1)); const H = s.eng.gyro * clamp(this.eng[0].n1 / 100, 0, 1); pP = -r * H; pY += q * H; }
    const tab = s.eng.torque && s.eng.om ? s.rig : null; if (tab) { pR += tab.r * qS; pY += tab.y * qS; } // fixed tabs, bent on the ground so that the aircraft flies straight in a normal cruise
    const tip = sy.on && !this.onGround ? (sy.tip || 0) * this.nzF * .7 : 0; pR += tip; // one wing heavier with fuel than the other
    this.mR = pR - tip * .5; this.mY = pY + yawT * .9;
    const tl = dg.stab, cn = s.dm?.canard ? -.35 : 1; // without a tailplane nothing holds the nose. A lost foreplane only leaves it heavy.
    let vib = 0; if (sy.on) for (const e of this.eng) vib = Math.max(vib, e.vib); this.vib = vib; const jv = vib ? vib * (Math.sin(this.t * 71) + Math.sin(this.t * 113 + 2)) : 0;
    let Lm = qS * s.b * (Clb * be + hbb * (A.Clp * p + (.06 + .22 * cl) * r * (1 - sep)) + A.Cda * S.a * ea + roll * .75 + dg.stabRoll * (.02 * S.e - .012 * al) + jv * .0012 - .0011 * p * Math.abs(p) * sq(s.b / 8) * Math.min(1, 40 / V) * sep + jig * .0012 + tb[3] * .0011) + pR;
    let Mm = qS * s.c * (A.Cm0 + this.cmA() + sc.cm + jig * .0015 + jv * .003 + tb[4] * .0008 + hc * A.Cmq * (.25 + .75 * tl) * q + (1 - tl) * cn * ((s.tail?.Vh ?? 1) > .1 ? 2.2 * (s.tail?.Vh ?? (A.Cma < -.5 ? .9 : .3)) * clamp(al, -.6, .6) - .09 : 0) + A.Cde * S.e * te - fl[0] * .03) + this.thr * s.eng.arm + (s.eng.tvc ? T * s.eng.tvc * 6 * S.e : 0) + pP;
    let Nm = qS * s.b * (A.Cnb * fin * be + hbb * (A.Cnp * p + A.Cnr * damp * (1 + 1.6 * deep) * r) + (A.Cnda || 0) * A.Cda * cl * S.a * (1 + 1.5 * out) + dg.yaw + jv * .0006 + A.Cdr * S.r * tr * (.6 + .4 * damp) + yawD * .35 + uneven * .004 + tb[5] * .0007) + yawT + pY;
    if (this.hb > 0) { // attitude hold in the hover
      const c = this.ap.on && this.ap.hov ? this.hc : { th: clamp(i.pitch, -1, 1) * .2, ph: clamp(i.roll, -1, 1) * .38, r: i.yaw * .55 }, h = this.hb * (this.onGround ? .25 : 1), J = this.I;
      Lm += (J[0] * clamp(3 * (clamp(1.6 * (c.ph - this.phi), -.6, .6) - p), -2, 2) - Lm) * h; Mm += (J[1] * clamp(3 * (clamp(1.6 * (c.th - this.theta), -.4, .4) - q), -1.5, 1.5) - Mm) * h; Nm += (J[2] * clamp(2.5 * (c.r - r), -1, 1) - Nm) * h; }
    // Landing gear and airframe contact
    this.shake = Math.max(sep * .6 * Math.min(1, this.qbar / 3000), sh, this.strain * .9, vib * .8, sy.on ? smooth(.7, 1.1, sy.stress) * .6 : 0, this.shake - dt * 2); this.settle(dt, Lm, Mm, Nm);
  }
  // Second half of a step: the ground pushes back on F and on the moments about the three axes, then everything moves
  settle(dt, Lm, Mm, Nm) {
    const s = this.s, m = this.mass, F = this.F, [p, q, r] = this.w, was = this.onGround; let wow = 0;
    const arm = (x, y, z, fx, fy, fz) => { // force in world axes at a body point
      const X = fx * this.r.x + fy * this.r.y + fz * this.r.z, Y = fx * this.u.x + fy * this.u.y + fz * this.u.z, Z = -(fx * this.f.x + fy * this.f.y + fz * this.f.z);
      Mm += y * Z - z * Y; Nm -= z * X - x * Z; Lm -= x * Y - y * X; F.x += fx; F.y += fy; F.z += fz;
    };
    const pt = (x, y, z) => { const o = this.tmp; o.set(this.pos.x + this.r.x * x + this.u.x * y - this.f.x * z, this.pos.y + this.r.y * x + this.u.y * y - this.f.y * z, this.pos.z + this.r.z * x + this.u.z * y - this.f.z * z); const wx = q, wy = -r, wz = -p, vx = wy * z - wz * y, vy = wz * x - wx * z, vz = wx * y - wy * x; o.vx = this.vel.x + this.r.x * vx + this.u.x * vy - this.f.x * vz; o.vy = this.vel.y + this.r.y * vx + this.u.y * vy - this.f.y * vz; o.vz = this.vel.z + this.r.z * vx + this.u.z * vy - this.f.z * vz; return o; };
    if (!this.onGround) (this.td ||= { v: 0 }).v = -this.vs; this.seaN = 0; if (this.agl < 450) structures(this, pt); if (this.gone) return;
    if (this.agl < s.cam || this.agl < this.reach * 2 && this.slN && Math.abs(this.sl[0]) + Math.abs(this.sl[1]) > .3) { wow = contact(this, dt, arm, pt); Nm += this.seaN; if (this.gone) return; } else { if (this.contacts[0].on || this.onGround) this.contacts.forEach(c => { c.on = false; c.d = c.N = 0; }); this.contacts.forEach(c => { c.om *= 1 - dt * .15; }); this.slide = this.hitG = this.gearG = this.onWater = 0; if (this.scrape) this.scrape = Math.max(0, this.scrape - dt); }
    this.onGround = wow > 0; this.wowTime = wow > 1 ? this.wowTime + dt : 0;
    if (this.onGround && !was && this.air > .9) { this.events.push({ land: this.vs, gs: this.gs, bank: this.phi, x: this.pos.x, z: this.pos.z, belly: !this.contacts.some(c => c.on) }); if (this.spoilerArm) { this.spoiler = true; this.spoilerArm = false; } if (this.ap.on) this.ap.rollout = true; }
    this.air = clamp(this.air + (wow ? -dt * 3 : dt * 1.4), 0, 1);
    if (this.ap.rollout && this.wowTime > 1.2) { this.ap.on = false; this.ap.at = false; this.ap.rollout = false; this.ap.flare = this.ap.loc = this.ap.gs = false; this.in.throttle = 0; this.events.push('apoff'); }
    if (this.crashed) this.still = this.gs < .4 && Math.abs(this.vs) < .3 && (this.onGround || this.onWater) ? this.still + dt : 0;
    if (this.onGround && !this.crashed && this.air < .5 && this.contacts.some(c => c.on)) { const tw = s.gear.nose[1] > 0; Nm -= r * s.I[2] * (tw ? 3.5 : .4); Lm -= p * s.I[0] * (tw ? 3 : .6); if (!tw && s.L > 50) Mm -= q * s.I[1] * 2.5; } // the pilot's feet: small brake and rudder corrections
    // Integrate
    const f = 1 / m; this.nz = (F.x * this.u.x + (F.y + m * G) * this.u.y + F.z * this.u.z) * f / G; this.nzF += (this.nz - this.nzF) * Math.min(1, dt * 6); this.ny = (F.x * this.r.x + (F.y + m * G) * this.r.y + F.z * this.r.z) * f / G;
    this.vel.addScaledVector(F, f * dt); this.pos.addScaledVector(this.vel, dt);
    const J = this.I, W = this.w, dp = (Lm + (J[1] - J[2]) * q * r) / J[0], dq = (Mm + (J[2] - J[0]) * p * r) / J[1], dr = (Nm + (J[0] - J[1]) * p * q) / J[2]; W[0] += dp * dt; W[1] += dq * dt; W[2] += dr * dt; for (let n = 0; n < 3; n++) W[n] = clamp(W[n], -7, 7);
    const ang = Math.hypot(...W) * dt; if (ang > 1e-9) { const k = Math.sin(ang / 2) / (ang / dt); this.dq = this.dq || new Quaternion(); this.dq.set(W[1] * k, -W[2] * k, -W[0] * k, Math.cos(ang / 2)); this.q.multiply(this.dq).normalize(); }
    this.axes(); if (!isFinite(this.pos.x + this.w[0])) { this.gone = true; this.crash('Simulation error.'); }
  }
  // The flight ends here. The aircraft itself keeps moving, burning and breaking until it lies still.
  crash(why) { if (this.crashed) return; this.crashed = why; this.still = 0; this.crashT = this.t; this.events.push('crash'); }
  stallWarn() { return !this.onGround && this.hb < .5 && this.tas > (this.s.kind === 'light' ? 10 : 20) && this.alpha > (this.s.kind !== 'fighter' || this.s.law === 'direct' ? this.aCrit - (1.6 + 1.2 * this.s.habit.warn) * DEG : 1e9); }
}
