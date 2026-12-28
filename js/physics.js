// Six-degree-of-freedom flight model: standard atmosphere, nonlinear lift and stall,
// compressibility, engine spool and lapse, landing gear struts, and flight control laws.
import { Vector3, Quaternion } from 'three';
import { climb } from './units.js';
export const G = 9.80665, KT = .514444, FT = .3048, DEG = Math.PI / 180;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, sq = x => x * x;
export const wrapPi = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

// 1976 standard atmosphere: base height, base temperature, lapse rate. Above 84.8 km it thins out exponentially.
const LAYERS = [[0, 288.15, -.0065], [11000, 216.65, 0], [20000, 216.65, .001], [32000, 228.65, .0028], [47000, 270.65, 0], [51000, 270.65, -.0028], [71000, 214.65, -.002], [84852, 186.95, 0]];
const layerP = []; LAYERS.reduce((P, [h, T, L], i) => { layerP.push(P); const n = LAYERS[i + 1]; if (!n) return P; const d = n[0] - h; return L ? P * Math.pow(1 + L * d / T, -.0341632 / L) : P * Math.exp(-.0341632 * d / T); }, 101325);
export function isa(h) {
  h = clamp(h, -500, 200000); let i = 0; while (i < 7 && h >= LAYERS[i + 1][0]) i++;
  const [h0, T0, L] = LAYERS[i], d = h - h0, T = T0 + L * d, P = L ? layerP[i] * Math.pow(T / T0, -.0341632 / L) : layerP[i] * Math.exp(-.0341632 * d / T0), rho = P / (287.053 * T);
  return { T, P, rho, sigma: rho / 1.225, a: Math.sqrt(1.4 * 287.053 * T) };
}

// Drag of the shock waves. It climbs steeply towards Mach 1, peaks just past it, then eases off: the sound barrier.
export function waveCD(A, M, sup) {
  const md = M - A.Mcrit, k = A.wave ?? 1; if (md <= 0) return 0;
  if (!sup) return Math.min(21 * md * md, .2) * k; // a shape that was never meant to go supersonic
  const near = Math.min(4.2 * md * md, .034), past = .026 / Math.sqrt(M * M / 1.3); return (near + (past - near) * smooth(1.06, 1.3, M)) * k;
}
const supersonic = s => s.supersonic ?? s.kind !== 'airliner';

// Full thrust without afterburner, all engines, in newtons. V is true airspeed.
export function maxDry(e, at, M, V = M * at.a) {
  switch (e.type) {
    case 'prop': { const c = isa(e.crit || 0).sigma, r = at.sigma / c, k = e.turbine ? Math.min(1, Math.pow(r, .8)) : r >= 1 ? 1 : Math.max(0, 1.132 * r - .132), P = e.power * k * e.eta * (e.vt ? 1 - .2 * (1 - smooth(.4 * e.vt, .9 * e.vt, V)) : 1) * (1 - .7 * smooth(.68, .9, M)), T0 = e.static * Math.pow(k * k * at.sigma, 1 / 3), V0 = P / Math.max(1, T0); return e.n * P / Math.cbrt(V * V * V + V0 * V0 * V0 + .01) * (e.fade ? 1 + (e.fade[2] - 1) * smooth(e.fade[0], e.fade[1], V) : 1); } // power-limited at speed, momentum-limited when slow. Blades lose bite in a slow climb and when their tips go supersonic
    case 'rocket': return e.n * e.mil;
    case 'scram': return e.n * e.mil * smooth(4, 6, M) * Math.max(0, 1 - Math.max(0, M - e.Mx) * 1.2) * Math.min(1.5, at.sigma / .0126);
  }
  const hot = 1 - .22 * smooth(.3, 1, M) * smooth(.45, .95, at.sigma); // thick warm air at speed heats the engine to its limit
  if (e.bypass === 'high') return e.n * e.mil * Math.pow(at.sigma, .85) * Math.max(.3, 1 - .72 * M + .36 * M * M);
  if (!e.Mx) return e.n * e.mil * hot * Math.pow(at.sigma, .72) * Math.min(1.55, 1 - .15 * M + .38 * M * M) * (M > 1.5 ? Math.max(.2, 1 - (M - 1.5) * .75) : 1);
  const r = M < .9 ? 1 - .15 * M + .38 * M * M : M < e.Mx ? 1.173 + (e.rMx - 1.173) * (M - .9) / (e.Mx - .9) : e.rMx * Math.max(.05, 1 - (M - e.Mx) * 3); // intake matched to its design Mach number
  return e.n * e.mil * hot * Math.pow(at.sigma, .72) * r;
}

const J_ = s => s.I[2], heavyRot = s => (s.kind === 'airliner' ? 9 : 14) * DEG;
export class Flight {
  constructor(spec, env, opt = {}) {
    this.s = spec; this.env = env;
    this.assist = opt.assist ?? true;
    this.fuel = spec.mass.fuel * (opt.fuel ?? .45); this.infiniteFuel = !!opt.infiniteFuel;
    this.pos = new Vector3(); this.vel = new Vector3(); this.q = new Quaternion(); this.w = [0, 0, 0];
    this.in = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0, reverse: false, trimRate: 0 };
    this.aim = null; this.aimKeys = { pitch: false, roll: false }; this.trim = 0; this.flap = 0; this.flapPos = 0; this.gearDown = true; this.gearPos = 1; this.spoiler = false; this.spoilerArm = false; this.spoilerPos = 0; this.park = false;
    this.surf = { e: 0, a: 0, r: 0 };
    this.eng = spec.eng.y.map(() => ({ n1: 21, ab: 0, thrust: 0, fail: false, rev: 0 }));
    this.noz = this.nozCmd = 0; this.hb = 0; this.hT = 0; this.sb = null; if (spec.gear.none) this.gearDown = false;
    this.contacts = [...[spec.gear.nose], ...spec.gear.mains].map(() => ({ d: 0, on: false, spin: 0, skid: 0 }));
    this.turb = [0, 0, 0, 0]; this.nz = 1; this.nzF = 1; this.nzA = 1; this.ny = 0; this.onGround = false; this.air = 0; this.t = 0; this.events = [];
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
  wash() { const e = this.s.eng; return e.type === 'prop' && !this.s.vtol && e.dia ? 1 + Math.min(1.2, .3 * Math.max(0, this.thr || 0) / (e.n * .785 * e.dia * e.dia) / Math.max(60, this.qbar)) : 1; }
  get mass() { return this.s.mass.empty + this.s.mass.payload + this.fuel; }
  axes() { this.r.set(1, 0, 0).applyQuaternion(this.q); this.u.set(0, 1, 0).applyQuaternion(this.q); this.f.set(0, 0, -1).applyQuaternion(this.q); }

  // Places the aircraft. hdg is true heading in radians.
  place({ x, y, z, hdg, speed = 0, gamma = 0, ground = false, throttle }) {
    const s = this.s, W = this.mass * G;
    let alpha = 0;
    this.gearPos = this.gearDown ? 1 : 0; this.flapPos = this.flap;
    if (!ground) {
      const at = isa(y), qS = .5 * at.rho * speed * speed * s.S, fl = this.flapData(this.flapPos);
      alpha = clamp((W * Math.cos(gamma) / qS - s.aero.CL0 - fl[0]) / s.aero.CLa, -.1, s.aero.aStall * .9);
      const cl = W / qS, cd = s.aero.CD0 + s.aero.K * cl * cl + fl[1] + s.gearCD * this.gearPos;
      const Tn = cd * qS + W * Math.sin(gamma), th = clamp(Tn / this.maxDry(at, speed / at.a), 0, 1);
      this.in.throttle = throttle ?? Math.pow(th, .55) * (s.eng.ab ? .85 : 1);
      this.trim = clamp(-(s.aero.Cm0 + s.aero.Cma * alpha + Tn * s.eng.arm / (qS * s.c)) / s.aero.Cde, -1, 1);
      this.eng.forEach(e => e.n1 = this.n1cmd());
      this.air = 1; this.gHold = gamma;
    } else { alpha = s.gear.rest || 0; y = this.env.height(x, z) - s.gear.y - .33 * s.gear.travel; if (ground === 'water') { y = this.env.height(x, z) + s.sea.draft; this.gearDown = false; this.gearPos = 0; alpha = 0; } if (s.vtol) this.noz = this.nozCmd = 90; this.in.throttle = 0; this.park = true; this.eng.forEach(e => e.n1 = 21); this.trim = this.toTrim(); gamma = 0; }
    this.pos.set(x, y, z);
    this.q.setFromAxisAngle(new Vector3(0, 1, 0), -hdg).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), alpha + gamma));
    const h = Math.cos(gamma) * speed; this.vel.set(Math.sin(hdg) * h, Math.sin(gamma) * speed, -Math.cos(hdg) * h);
    if (!ground) { const w = this.env.wind(y - this.env.height(x, z), y); this.vel.x += w[0]; this.vel.z += w[2]; }
    this.w = [0, 0, 0]; this.axes(); this.derive(0);
  }
  toTrim() { return this.s.toTrim ?? (this.s.kind === 'airliner' ? .06 : .05); }
  flapData(p) { const f = this.s.flaps, i = Math.min(Math.floor(p), f.length - 1), j = Math.min(i + 1, f.length - 1), k = p - i; return [1, 2, 3].map(n => f[i][n] + (f[j][n] - f[i][n]) * k); }
  maxDry(at, M) { return maxDry(this.s.eng, at, M); }
  // Approach and rotation speeds grow with the square root of weight.
  get kW() { const m = this.s.mass; return Math.sqrt(this.mass / (this.s.mref || m.empty + m.payload + .45 * m.fuel)); }
  get vRef() { return this.s.v.ref * this.kW; } get vRot() { return this.s.v.r * this.kW; }
  n1cmd() { const t = clamp(this.in.throttle / (this.s.eng.ab ? .85 : 1), 0, 1); return 21 + 79 * t; }

  derive(dt) {
    const p = this.pos, at = this.at = isa(p.y); this.ground = this.env.height(p.x, p.z); this.agl = p.y - this.ground; this.ra = Math.max(0, this.agl + this.s.gear.y + .3 * this.s.gear.travel);
    const wd = this.env.wind(this.agl, Math.min(p.y, 14000)), sg = this.env.turb || 0, tb = this.turb;
    if (dt) { const L = Math.max(60, Math.min(this.agl, 500)), V = Math.max(20, this.tas || 0), k = Math.min(1, dt * V / L), n = sg * Math.sqrt(2 * k) * .9; for (let i = 0; i < 4; i++) tb[i] += -tb[i] * k + n * (Math.random() + Math.random() + Math.random() - 1.5) * 2; }
    this.windV = wd;
    const ax = this.vel.x - wd[0] - tb[0], ay = this.vel.y - (wd[1] || 0) - tb[1] * .7 * smooth(3, 40, this.ra), az = this.vel.z - wd[2] - tb[2];
    this.av = this.av || new Vector3(); this.av.set(ax, ay, az);
    const u = this.av.dot(this.f), v = this.av.dot(this.r), w = -this.av.dot(this.u); this.tas = Math.hypot(u, v, w);
    this.alpha = this.tas > 3 ? Math.atan2(w, u) : 0; this.beta = this.tas > 3 ? Math.asin(clamp(v / this.tas, -1, 1)) : 0;
    this.mach = this.tas / at.a; this.qbar = .5 * at.rho * this.tas * this.tas;
    const Mm = sq(this.mach), qc = at.P * ((Mm > 1 ? 166.92 * Math.pow(Mm, 3.5) / Math.pow(7 * Mm - 1, 2.5) : Math.pow(1 + .2 * Mm, 3.5)) - 1); this.ias = 340.294 * Math.sqrt(5 * (Math.pow(qc / 101325 + 1, 2 / 7) - 1));
    this.gs = Math.hypot(this.vel.x, this.vel.z); this.vs = this.vel.y;
    this.theta = Math.asin(clamp(this.f.y, -1, 1)); this.phi = Math.atan2(-this.r.y, this.u.y);
    this.hdg = Math.atan2(this.f.x, -this.f.z); this.track = this.gs > 2 ? Math.atan2(this.vel.x, -this.vel.z) : this.hdg;
    this.gamma = this.tas > 5 ? Math.atan2(this.vel.y, Math.max(1, this.gs)) : 0;
  }

  autopilot(dt) {
    const a = this.ap, V = Math.max(this.s.kind === 'light' ? 22 : 40, this.tas); this.apBank = null; this.apGamma = null;
    if (a.ils) {
      const i = a.ils, dx = this.pos.x - i.x, dz = this.pos.z - i.z, sx = Math.sin(i.crs), cz = -Math.cos(i.crs);
      i.along = -(dx * sx + dz * cz); i.xt = dx * -cz + dz * sx; // along: distance to threshold, xt: right of centreline
      i.loc = Math.atan2(i.xt, Math.max(300, i.along + i.len + 300)); const d = i.along + 300; i.gsAlt = i.elev + Math.max(0, d) * Math.tan(3 * DEG);
      i.gsd = d > 150 ? Math.atan2(this.pos.y + this.s.gear.y - i.elev, d) - 3 * DEG : 0; i.dist = Math.hypot(dx, dz);
      i.valid = Math.abs(i.loc) < 35 * DEG && i.along > -i.len && i.dist < 46000;
    }
    if (a.at) {
      const err = a.spd - this.ias, acc = (this.ias - (this.lastIas ?? this.ias)) / dt; this.lastIas = this.ias; this.accF = (this.accF || 0) + (acc - (this.accF || 0)) * Math.min(1, dt * 1.5);
      if (a.flare && this.ra < 9) this.in.throttle = Math.max(0, this.in.throttle - dt * .25);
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
    const s = this.s, A = s.aero, L = s.limits, I = s.I, [p, q, r] = this.w, V = Math.max(s.kind === 'light' ? 15 : 45, this.tas), qS = Math.max(s.kind === 'light' ? 90 : 300, this.qbar) * s.S, W = this.mass * G, i = this.in, ap = this.ap.on;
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
      qc = clamp(qc, qk + 1.6 * (-L.alpha * .6 - this.alpha), qk + 1.6 * (L.alpha - this.alpha));
      if (s.kind === 'airliner' && !ap) { if (this.theta > 28 * DEG) qc = Math.min(qc, 0); if (this.theta < -15 * DEG) qc = Math.max(qc, .3 * DEG); }
      const sc = this.transonic(), blow = this.wash(), cm = A.Cm0 + this.cmA() + sc.cm + A.Cmq * hat2 * q + (this.thr || 0) * s.eng.arm / (qS * s.c) - this.flapData(this.flapPos)[0] * .03;
      const tv = s.eng.tvc ? (this.thr || 0) * s.eng.tvc * 6 / (qS * s.c) : 0;
      const ec = clamp((k * (qc - q) * I[1] / (qS * s.c) - cm) / (A.Cde * sc.ce * blow + tv), -1, 1);
      // Roll
      let pc = i.roll * L.p * Math.min(1, .35 + this.qbar / (s.kind === 'light' ? 1700 : 9000));
      if (ap && this.apBank !== null) pc = clamp((this.apBank - this.phi) * (s.kind === 'airliner' ? .8 : 1.6), -L.p * .5, L.p * .5);
      else if (L.bank < 2) { const soft = 33 * DEG; if (Math.abs(i.roll) < .03 && Math.abs(this.phi) > soft) pc = -Math.sign(this.phi) * (Math.abs(this.phi) - soft) * .6; pc = clamp(pc, (-L.bank - this.phi) * 1.2, (L.bank - this.phi) * 1.2); }
      if (want && !this.aimKeys.roll) pc = clamp(want.roll * (s.kind === 'airliner' ? .9 : 2.6), Math.max(-L.p, L.bank < 2 ? (-L.bank - this.phi) * 1.2 : -9), Math.min(L.p, L.bank < 2 ? (L.bank - this.phi) * 1.2 : 9));
      if (s.kind === 'fighter') pc *= clamp(1.25 - this.alpha / (40 * DEG), .25, 1);
      const ac = clamp((k * 1.2 * (pc - p) * I[0] / (qS * s.b) - A.Clb * this.beta - hatb * (A.Clp * p + A.Clr * r)) / (A.Cda * sc.ce), -1, 1);
      // Yaw: coordinate the turn, let the pedals command sideslip
      const bc = -clamp(i.yaw + (want ? want.yaw : 0), -1, 1) * (s.kind === 'airliner' ? 9 : 7) * DEG, rc = p * Math.tan(clamp(this.alpha, -.5, .7)) + G / V * Math.sin(this.phi) * Math.cos(this.theta) + (ap && this.ap.flare && this.ap.ils && this.ra < 6 ? 1.1 * wrapPi(this.ap.ils.crs - this.hdg) : this.beta - bc); // swing the nose straight just before touchdown
      const tvy = 0, rdc = clamp((k * .8 * (rc - r) * I[2] / (qS * s.b) - A.Cnb * this.beta - hatb * (A.Cnp * p + A.Cnr * r)) / (A.Cdr * sc.ce * blow + tvy), -1, 1);
      if (aim && !this.aimKeys.pitch) { const el = Math.asin(clamp(aim.y, -1, 1)); i.pitch = this.air < 1 && this.ias > (this.vRot - 6) * KT * .97 ? clamp((Math.min(el, heavyRot(s)) - this.theta) * 5, -.6, 1) : 0; }
      const m = this.air, lim = s.kind === 'airliner' && i.pitch > 0 ? clamp((9.5 * DEG - this.theta) / (4 * DEG), -.2, 1) : 1; e = clamp(i.pitch * .8 * lim + (s.kind === 'airliner' ? this.toTrim() : 0) - (s.L > 50 ? 9 : 1.5) * q * (1 - m), -1, 1) * (1 - m) + ec * m; a = clamp(a - this.phi * 3 - p * .8, -1, 1) * (1 - m) + ac * m; d = clamp(d - r * 1.5, -1, 1) * (1 - m) + rdc * m;
    }
    const rate = dt * (s.kind === 'airliner' ? 3 : s.kind === 'light' ? 6 : 9), S = this.surf;
    if (s.stiff) { const k = s.stiff / Math.max(1, this.qbar), lim = Math.min(1, k), le = Math.min(1, k * 1.7); a = clamp(a, -lim, lim); e = clamp(e, -le, le); } // no power assistance: the stick gets heavy at speed
    S.e += clamp(clamp(e, -1, 1) - S.e, -rate, rate); S.a += clamp(clamp(a, -1, 1) - S.a, -rate, rate); S.r += clamp(clamp(d, -1, 1) - S.r, -rate, rate);
  }
  cmA() { const A = this.s.aero, a = this.alpha; return A.Cma * clamp(a, -1, 1) - (this.sep || 0) * .22 * Math.sign(a); }

  step(dt) {
    if (this.crashed) return;
    const s = this.s, A = s.aero, i = this.in; this.t += dt; this.derive(dt);
    // Systems
    this.flapPos += clamp(this.flap - this.flapPos, -dt * .22, dt * .22);
    if (s.gear.fixed) this.gearDown = true; if (s.gear.none) this.gearDown = false; this.gearPos = clamp(this.gearPos + (this.gearDown ? dt : -dt) / (s.kind === 'airliner' ? 9 : 5), 0, 1);
    if (!(this.ap.on && this.ap.gs)) this.sb = null; this.spoilerPos += clamp((this.sb !== null && !this.onGround ? this.sb : this.spoiler ? (this.onGround && s.kind === 'airliner' ? 1.4 : 1) : 0) - this.spoilerPos, -dt * 1.5, dt * 1.5);
    this.trim = clamp(this.trim + i.trimRate * dt * .09, -1, 1);
    this.autopilot(dt); this.control(dt);
    // Engines
    const vt = s.vtol; if (vt) { let want = this.nozCmd; if ((this.assist || this.ap.on) && this.noz > 2 && !this.onGround) { const fd = this.flapData(this.flapPos), vs = Math.sqrt(2 * this.mass * G / (1.225 * s.S * (A.CL0 + fd[0] + A.CLa * 9 * DEG))); want = Math.max(want, 78 * (1 - smooth(.4 * vs, vs, this.ias))); } // keep enough lift from the nozzles until the wing can carry the weight
      this.noz += clamp(want - this.noz, -vt.rate * dt, vt.rate * dt); this.hb = smooth(35, 65, this.noz); }
    const M = this.mach, dry = this.maxDry(this.at, M) * (vt && vt.lift ? 1 + vt.lift * smooth(40, 75, this.noz) : 1) / s.eng.n, abOn = s.eng.ab && i.throttle > .86; let T = 0, yawT = 0, ff = 0;
    const revCmd = i.reverse && this.onGround && s.eng.rev ? 1 : 0;
    this.eng.forEach((e, n) => {
      const dead = e.fail || this.fuel <= 0, cmd = dead ? 8 : revCmd ? 85 : this.n1cmd(), tau = s.eng.spool * (e.n1 < 55 && cmd > e.n1 ? .42 : .24);
      e.n1 += (cmd - e.n1) * Math.min(1, dt / tau); e.ab += ((abOn && !dead && e.n1 > 95 ? (i.throttle - .86) / .14 * .7 + .3 : 0) - e.ab) * Math.min(1, dt * 3); e.rev += clamp(revCmd - e.rev, -dt * .8, dt * .8);
      const f = Math.pow(clamp((e.n1 - 21) / 79, 0, 1), 1.8), t = (dead ? 0 : (.035 + .965 * f) * dry * (1 + e.ab * (s.eng.ab / s.eng.mil - 1) * (1 + .12 * M))) * (e.rev > .5 ? -s.eng.rev : 1);
      e.thrust = t; T += t; yawT -= t * s.eng.y[n]; const w = s.eng.type === 'prop' ? (dead ? 0 : (.08 + .92 * f) * s.eng.power * s.eng.sfc) : s.eng.type === 'rocket' ? (f > .02 && !dead ? t * s.eng.tsfc : 0) : Math.abs(t) * s.eng.tsfc * (1 + .45 * M) * (1 + e.ab * 1.7) + (dead ? 0 : s.eng.mil * 1e-6); e.ff = dead ? 0 : w; ff += e.ff;
    });
    if (this.hb > 0 && (this.assist || this.ap.on)) { // height hold in the hover: half throttle stays level
      const hov = this.ap.on && this.ap.hov, c = (i.throttle - .5) * 2; let vc = hov ? this.hc.vs : Math.abs(c) < .06 ? 0 : c > 0 ? c * 6 : c * 5; if (!hov && this.ra < 9) vc = Math.max(vc, -1.4); const max = dry * s.eng.n * (this.fuel > 0 ? this.eng.filter(e => !e.fail).length / s.eng.n : 0);
      const up = Math.max(.35, this.u.y * Math.sin(this.noz * DEG) + this.f.y * Math.cos(this.noz * DEG)), idle = this.onGround && vc <= 0, want = idle ? 0 : clamp((this.mass * (G + 1.3 * (vc - this.vs)) - (this.Fay || 0)) / up, 0, max);
      this.hT += (want - this.hT) * Math.min(1, dt * (idle ? 1.5 : 4)); T += (this.hT - T) * this.hb; yawT *= 1 - this.hb; this.eng.forEach(e => { if (!e.fail) e.n1 += (21 + 79 * Math.pow(clamp(T / Math.max(1, max), 0, 1), .556) - e.n1) * this.hb; });
    } else this.hT = T;
    this.thr = T * (1 - this.hb); this.ff = ff; if (!this.infiniteFuel) this.fuel = Math.max(0, this.fuel - ff * dt);
    // Aerodynamics
    const sc = this.transonic(); if (this.mach >= 1 && !this.sonic) { this.sonic = true; this.events.push('mach1'); } else if (this.mach < .96) this.sonic = false;
    if (!s.row?.rocket && !s.row?.scram) { const ov = this.ias / (s.limits.Vmo * KT) - 1.12; this.strain = clamp(this.strain + (ov > 0 ? ov * 2.5 + .02 : -.12) * dt, 0, 1); if (this.strain >= 1 && !this.torn) { this.torn = Math.random() < .5 ? -1 : 1; this.events.push('wingoff'); } }
    const m = this.mass, qS = this.qbar * s.S, al = this.alpha, be = this.beta, V = Math.max(8, this.tas), fl = this.flapData(this.flapPos), [p, q, r] = this.w;
    const as = A.aStall - fl[2] * .25, pg = (M < .9 ? 1 / Math.sqrt(1 - .55 * M * M) : Math.max(.45, 1.34 - (M - .9) * .75)) * sc.cl, sep = this.sep = 1 / (1 + Math.exp(-(Math.abs(al) - as) / (s.kind === 'fighter' ? .045 : .022)));
    const hb = Math.max(.02, (this.agl + .5) / s.b), ge = sq(16 * hb) / (1 + sq(16 * hb)), att = (A.CL0 + fl[0] + A.CLa * al * pg) * (1 + .06 * (1 - ge)) + s.spoilerCL * this.spoilerPos * (this.onGround ? 1.8 : .7);
    const dg = this.dmg, cl = (att * (1 - sep) + (1.15 * Math.sin(2 * al) + fl[0] * .4 * Math.cos(al)) * sep) * (dg ? dg.lift : 1) * (this.torn ? .5 : 1), ki = A.K * cl * cl, suct = Math.max(0, cl * Math.tan(clamp(al, -.8, .8)) - ki) * (s.kind === 'fighter' && s.eng.type !== 'prop' ? .5 : s.kind === 'airliner' ? 0 : .12) * smooth(.4, .95, Math.abs(al) / as); // past moderate angles the leading edge stops pulling forward, so hard turns cost speed
    const cd = A.CD0 + waveCD(A, M, supersonic(s)) + suct * (1 - sep) + ki * (.45 + .55 * ge) * (1 - sep) + 1.8 * sq(Math.sin(al)) * sep + fl[1] + s.gearCD * this.gearPos + s.spoilerCD * this.spoilerPos + .8 * be * be + (dg ? dg.drag : 0);
    this.cl = cl; this.cd = cd; const F = this.F.set(0, -m * G, 0);
    if (this.tas > 1) F.addScaledVector(this.av, -cd * qS / this.tas);
    F.addScaledVector(this.u, Math.cos(al) * cl * qS).addScaledVector(this.f, Math.sin(al) * cl * qS).addScaledVector(this.r, A.Cyb * be * qS); this.Fay = F.y + m * G; if (vt && this.noz > 0) F.addScaledVector(this.f, T * Math.cos(this.noz * DEG)).addScaledVector(this.u, T * Math.sin(this.noz * DEG)); else F.addScaledVector(this.f, T);
    this.nzA = (cl * Math.cos(al) + cd * Math.sin(al)) * qS / (m * G);
    const S = this.surf, hc = s.c / (2 * V), hbb = s.b / (2 * V), eff = (1 - .45 * sep) * sc.ce, te = eff * this.wash() * (dg ? dg.tail : 1), rough = this.turb, sh = this.buffet = Math.max(sc.buf, .3 * smooth(.8, 1, Math.abs(al) / as) * Math.min(1, this.qbar / 5000) * (this.onGround ? 0 : 1)), jig = sh * (Math.sin(this.t * 37) + Math.sin(this.t * 53.7 + 1)) , spin = s.kind === 'airliner' || s.law === 'direct' || !this.assist ? smooth(.5, .95, sep) * this.air : 0; // spin: one wing stalls first, drops, and keeps going until the stick comes forward
    let Lm = qS * s.b * (A.Clb * be + hbb * (A.Clp * p * (1 - .7 * sep - .55 * spin) + A.Clr * r) + A.Cda * S.a * eff + spin * (.012 * Math.sin(this.t * 1.7) + .02 * clamp(p * 2 + be * 6 + r * 2, -1, 1)) + jig * .0012 + this.torn * .05 + rough[3] * .0011 + (dg ? dg.roll * cl : 0));
    let Mm = qS * s.c * (A.Cm0 + this.cmA() + sc.cm + jig * .0015 + hc * A.Cmq * q + A.Cde * S.e * te - fl[0] * .03) + this.thr * s.eng.arm + (s.eng.tvc ? T * s.eng.tvc * 6 * S.e : 0);
    let Nm = qS * s.b * (A.Cnb * be + hbb * (A.Cnp * p + A.Cnr * r) + A.Cdr * S.r * te + spin * .012 * clamp(p * 2, -1, 1)) + yawT;
    if (s.eng.torque && !this.assist && !this.ap.on) { const k = T * s.eng.dia; Nm -= k * .035 * s.eng.torque * Math.max(0, 1 - V / 90); Lm -= k * .03 * s.eng.torque; } // slipstream and torque pull left
    if (this.hb > 0) { // attitude hold in the hover
      const c = this.ap.on && this.ap.hov ? this.hc : { th: clamp(i.pitch, -1, 1) * .2, ph: clamp(i.roll, -1, 1) * .38, r: i.yaw * .55 }, h = this.hb * (this.onGround ? .25 : 1), J = s.I;
      Lm += (J[0] * clamp(3 * (clamp(1.6 * (c.ph - this.phi), -.6, .6) - p), -2, 2) - Lm) * h; Mm += (J[1] * clamp(3 * (clamp(1.6 * (c.th - this.theta), -.4, .4) - q), -1.5, 1.5) - Mm) * h; Nm += (J[2] * clamp(2.5 * (c.r - r), -1, 1) - Nm) * h; }
    // Landing gear and airframe contact
    this.shake = Math.max(sep * .6 * Math.min(1, this.qbar / 3000), sh, this.strain * .9, this.shake - dt * 2); const was = this.onGround; let wow = 0;
    const arm = (x, y, z, fx, fy, fz) => { // force in world axes at a body point
      const X = fx * this.r.x + fy * this.r.y + fz * this.r.z, Y = fx * this.u.x + fy * this.u.y + fz * this.u.z, Z = -(fx * this.f.x + fy * this.f.y + fz * this.f.z);
      Mm += y * Z - z * Y; Nm -= z * X - x * Z; Lm -= x * Y - y * X; F.x += fx; F.y += fy; F.z += fz;
    };
    const pt = (x, y, z) => { const o = this.tmp; o.set(this.pos.x + this.r.x * x + this.u.x * y - this.f.x * z, this.pos.y + this.r.y * x + this.u.y * y - this.f.y * z, this.pos.z + this.r.z * x + this.u.z * y - this.f.z * z); const wx = q, wy = -r, wz = -p, vx = wy * z - wz * y, vy = wz * x - wx * z, vz = wx * y - wy * x; o.vx = this.vel.x + this.r.x * vx + this.u.x * vy - this.f.x * vz; o.vy = this.vel.y + this.r.y * vx + this.u.y * vy - this.f.y * vz; o.vz = this.vel.z + this.r.z * vx + this.u.z * vy - this.f.z * vz; return o; };
    if (this.agl < s.cam) {
      const g = s.gear, all = [g.nose, ...g.mains], nm = g.mains.length, wb = g.mains[0][1] - g.nose[1], ns = clamp(g.mains[0][1] / wb, .05, .45);
      if (this.gearPos > .85) all.forEach((c, n) => {
        const gy = n ? g.y : g.noseY ?? g.y, o = pt(c[0], gy, c[1]), h = this.env.height(o.x, o.z), d = h - o.y, C = this.contacts[n]; if (d <= 0) { C.on = false; C.d = 0; C.skid = 0; return; }
        const kind = this.env.surface(o.x, o.z); if (kind === 'water') return this.crash(s.sea ? 'The wheels were down and dug into the water. Raise the gear for a water landing.' : 'You came down in the water.');
        const share = (n ? (1 - ns) / nm : ns), k0 = share * s.mass.max * .8 * G / (g.travel * .38), c0 = 1.15 * Math.sqrt(k0 * share * m), vn = -o.vy;
        if (!C.on) { if (vn > g.vsMax) return this.crash(`The gear collapsed. You hit the ground at ${climb(vn)}.`); C.touch = vn; C.spin = 0; C.skid = Math.min(1, this.gs / 60); this.events.push(n ? 'touch' : 'nose'); }
        C.on = true; C.d = Math.min(d, g.travel); wow++;
        let N = k0 * d + c0 * vn * (vn > 0 ? 1 : .7); if (d > g.travel) N += k0 * 7 * (d - g.travel); N = clamp(N, 0, s.mass.max * G * 4 * share);
        const fx = this.f.x, fz = this.f.z, st = n ? 0 : i.yaw * g.steer * (g.nose[1] > 0 ? -1 : 1) * clamp(1 - (this.gs - 4) / 45, .07, 1), l = Math.hypot(fx, fz) || 1, dx = (fx * Math.cos(st) - fz * Math.sin(st)) / l, dz = (fz * Math.cos(st) + fx * Math.sin(st)) / l;
        const vl = o.vx * dx + o.vz * dz, vt = -o.vx * dz + o.vz * dx, soft = kind === 'runway' ? 0 : 1, wet = this.env.wet || 0, br = n ? Math.max(i.brake, this.park ? 1 : 0) : 0;
        const mu = (.014 + .05 * soft + br * g.brake * (1 - .45 * wet) * (1 - .3 * soft)), fl_ = -N * mu * clamp(vl / .35, -1, 1), ft = -N * (.72 - .25 * wet) * Math.tanh(vt / (.45 + .085 * Math.abs(vl)));
        arm(c[0], gy, c[1], dx * fl_ - dz * ft, N, dz * fl_ + dx * ft);
        C.skid = Math.max(0, C.skid - dt * 1.6); if (soft && this.gs > 8) this.shake = Math.max(this.shake, .35);
      });
      if (s.sea && this.gearPos < .15) for (const c of s.sea.pts) { // hull and floats on the water
        const o = pt(c[0], c[1], c[2]), d = this.env.height(o.x, o.z) - o.y; if (d <= 0 || this.env.surface(o.x, o.z) !== 'water') continue; const vn = -o.vy, sp = Math.hypot(o.vx, o.vz);
        if (vn > 5.5) return this.crash('You hit the water too hard.'); if (!wow && !was && this.air > .9) this.events.push('splash'); wow++; const K = c[3] * s.mass.max * G / .55, N = clamp(K * Math.min(d, 1.6) + .9 * Math.sqrt(K * c[3] * m) * vn, 0, m * G * 3), l = Math.max(.6, sp), D = N * (.05 + .05 * Math.min(1, sp / 12) * (sp < 25 ? 1 : 25 / sp)) + (i.reverse ? N * .1 : 0), lat = o.vx * this.r.x + o.vz * this.r.z;
        arm(c[0], c[1], c[2], -D * o.vx / l - this.r.x * N * .5 * Math.tanh(lat / 2), N, -D * o.vz / l - this.r.z * N * .5 * Math.tanh(lat / 2)); if (sp > 1) Nm += i.yaw * N * .03 * s.b * Math.min(1, 6 / sp) - r * J_(s) * .3;
      }
      for (const c of s.hull) {
        const o = pt(c[0], c[1], c[2]), h = this.env.height(o.x, o.z), d = h - o.y; if (d <= 0) continue; const kind = this.env.surface(o.x, o.z), sp = Math.hypot(o.vx, o.vz);
        if (kind === 'water') { if (s.sea && this.gearPos < .15 && c[0] === 0 && -o.vy < 5) continue; return this.crash('You came down in the water.'); }
        if (-o.vy > 3.2 || (kind !== 'runway' && sp > 35) || Math.abs(this.phi) > 50 * DEG) return this.crash(c[0] ? 'A wing hit the ground.' : 'The aircraft hit the ground.');
        if (!this.scrape) this.events.push(c[0] === 0 && c[2] > 3 && this.gearPos > .8 ? 'tailstrike' : 'scrape'); this.scrape = .5; this.shake = .8; wow++;
        const N = Math.max(0, m * G * 5 * d - m * 2 * o.vy), l = Math.max(.6, sp); arm(c[0], c[1], c[2], -N * .45 * o.vx / l, N, -N * .45 * o.vz / l);
      }
      if (this.scrape) this.scrape = Math.max(0, this.scrape - dt);
      if (this.pos.y < this.ground - 1) return this.crash('The aircraft hit the ground.');
      if (this.env.hit && this.env.hit(this.pos)) return this.crash('You flew into a structure.');
    } else this.contacts.forEach(c => { c.on = false; c.d = 0; });
    this.onGround = wow > 0; this.wowTime = wow > 1 ? this.wowTime + dt : 0;
    if (this.onGround && !was && this.air > .9) { this.events.push({ land: this.vs, gs: this.gs, bank: this.phi, x: this.pos.x, z: this.pos.z }); if (this.spoilerArm) { this.spoiler = true; this.spoilerArm = false; } if (this.ap.on) this.ap.rollout = true; }
    this.air = clamp(this.air + (wow ? -dt * 3 : dt * 1.4), 0, 1);
    if (this.ap.rollout && this.wowTime > 1.2) { this.ap.on = false; this.ap.at = false; this.ap.rollout = false; this.ap.flare = this.ap.loc = this.ap.gs = false; this.in.throttle = 0; this.events.push('apoff'); }
    if (this.onGround && this.air < .5) { const tw = s.gear.nose[1] > 0; Nm -= r * s.I[2] * (tw ? 3.5 : .4); Lm -= p * s.I[0] * (tw ? 3 : .6); if (!tw && s.L > 50) Mm -= q * s.I[1] * 2.5; } // the pilot's feet: small brake and rudder corrections
    // Integrate
    const f = 1 / m; this.nz = (F.x * this.u.x + (F.y + m * G) * this.u.y + F.z * this.u.z) * f / G; this.nzF += (this.nz - this.nzF) * Math.min(1, dt * 6); this.ny = (F.x * this.r.x + (F.y + m * G) * this.r.y + F.z * this.r.z) * f / G;
    this.vel.addScaledVector(F, f * dt); this.pos.addScaledVector(this.vel, dt);
    const J = s.I, W = this.w, dp = (Lm + (J[1] - J[2]) * q * r) / J[0], dq = (Mm + (J[2] - J[0]) * p * r) / J[1], dr = (Nm + (J[0] - J[1]) * p * q) / J[2]; W[0] += dp * dt; W[1] += dq * dt; W[2] += dr * dt; for (let n = 0; n < 3; n++) W[n] = clamp(W[n], -7, 7);
    const ang = Math.hypot(...W) * dt; if (ang > 1e-9) { const k = Math.sin(ang / 2) / (ang / dt); this.dq = this.dq || new Quaternion(); this.dq.set(W[1] * k, -W[2] * k, -W[0] * k, Math.cos(ang / 2)); this.q.multiply(this.dq).normalize(); }
    this.axes(); if (!isFinite(this.pos.x + this.w[0])) this.crash('Simulation error.');
  }
  crash(why) { this.crashed = why; this.vel.set(0, 0, 0); this.events.push('crash'); }
  stallWarn() { return !this.onGround && this.hb < .5 && this.tas > (this.s.kind === 'light' ? 10 : 20) && this.alpha > (this.s.kind !== 'fighter' || this.s.law === 'direct' ? this.s.aero.aStall - this.flapData(this.flapPos)[2] * .25 - 2.5 * DEG : 1e9); }
}
