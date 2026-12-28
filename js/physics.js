// Six-degree-of-freedom flight model: standard atmosphere, nonlinear lift and stall,
// compressibility, engine spool and lapse, landing gear struts, and flight control laws.
import { Vector3, Quaternion } from 'three';
export const G = 9.80665, KT = .514444, FT = .3048, DEG = Math.PI / 180;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, sq = x => x * x;
export const wrapPi = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

export function isa(h) {
  h = clamp(h, -500, 25000);
  let T, P;
  if (h < 11000) { T = 288.15 - .0065 * h; P = 101325 * Math.pow(T / 288.15, 5.25588); }
  else { T = 216.65; P = 22632 * Math.exp(-(h - 11000) / 6341.6); }
  const rho = P / (287.053 * T);
  return { T, P, rho, sigma: rho / 1.225, a: Math.sqrt(1.4 * 287.053 * T) };
}

export class Flight {
  constructor(spec, env, opt = {}) {
    this.s = spec; this.env = env;
    this.assist = opt.assist ?? true;
    this.fuel = spec.mass.fuel * (opt.fuel ?? .45); this.infiniteFuel = !!opt.infiniteFuel;
    this.pos = new Vector3(); this.vel = new Vector3(); this.q = new Quaternion(); this.w = [0, 0, 0];
    this.in = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0, reverse: false, trimRate: 0 };
    this.trim = 0; this.flap = 0; this.flapPos = 0; this.gearDown = true; this.gearPos = 1; this.spoiler = false; this.spoilerArm = false; this.spoilerPos = 0; this.park = false;
    this.surf = { e: 0, a: 0, r: 0 };
    this.eng = spec.eng.y.map(() => ({ n1: 21, ab: 0, thrust: 0, fail: false, rev: 0 }));
    this.contacts = [...[spec.gear.nose], ...spec.gear.mains].map(() => ({ d: 0, on: false, spin: 0, skid: 0 }));
    this.turb = [0, 0, 0, 0]; this.nz = 1; this.nzF = 1; this.nzA = 1; this.ny = 0; this.onGround = false; this.air = 0; this.t = 0; this.events = [];
    this.crashed = null; this.gHold = null; this.shake = 0; this.wowTime = 0; this.maxG = 1;
    this.ap = { on: false, lat: 'HDG', vert: 'ALT', at: false, hdg: 0, alt: 1000, vs: 0, spd: 250 * KT, ils: null, loc: false, gs: false, int: 0, flare: false };
    this.r = new Vector3(); this.u = new Vector3(); this.f = new Vector3(); this.F = new Vector3(); this.tmp = new Vector3(); this.lift = new Vector3();
    this.axes(); this.derive(0);
  }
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
    } else { y = this.env.height(x, z) - s.gear.y - .33 * s.gear.travel; this.in.throttle = 0; this.park = true; this.eng.forEach(e => e.n1 = 21); this.trim = this.toTrim(); }
    this.pos.set(x, y, z);
    this.q.setFromAxisAngle(new Vector3(0, 1, 0), -hdg).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), alpha + gamma));
    const h = Math.cos(gamma) * speed; this.vel.set(Math.sin(hdg) * h, Math.sin(gamma) * speed, -Math.cos(hdg) * h);
    if (!ground) { const w = this.env.wind(y - this.env.height(x, z), y); this.vel.x += w[0]; this.vel.z += w[2]; }
    this.w = [0, 0, 0]; this.axes(); this.derive(0);
  }
  toTrim() { return this.s.toTrim ?? (this.s.kind === 'airliner' ? .06 : .05); }
  flapData(p) { const f = this.s.flaps, i = Math.min(Math.floor(p), f.length - 1), j = Math.min(i + 1, f.length - 1), k = p - i; return [1, 2, 3].map(n => f[i][n] + (f[j][n] - f[i][n]) * k); }
  maxDry(at, M) { const e = this.s.eng; return e.n * e.mil * (e.bypass === 'high' ? Math.pow(at.sigma, .85) * Math.max(.3, 1 - .72 * M + .36 * M * M) : Math.pow(at.sigma, .72) * Math.min(1.55, 1 - .15 * M + .38 * M * M) * (M > 1.5 ? Math.max(.2, 1 - (M - 1.5) * .75) : 1)); }
  n1cmd() { const t = clamp(this.in.throttle / (this.s.eng.ab ? .85 : 1), 0, 1); return 21 + 79 * t; }

  derive(dt) {
    const p = this.pos, at = this.at = isa(p.y); this.ground = this.env.height(p.x, p.z); this.agl = p.y - this.ground; this.ra = Math.max(0, this.agl + this.s.gear.y + .3 * this.s.gear.travel);
    const wd = this.env.wind(this.agl, p.y), sg = this.env.turb || 0, tb = this.turb;
    if (dt) { const L = Math.max(60, Math.min(this.agl, 500)), V = Math.max(20, this.tas || 0), k = Math.min(1, dt * V / L), n = sg * Math.sqrt(2 * k) * .9; for (let i = 0; i < 4; i++) tb[i] += -tb[i] * k + n * (Math.random() + Math.random() + Math.random() - 1.5) * 2; }
    this.windV = wd;
    const ax = this.vel.x - wd[0] - tb[0], ay = this.vel.y - (wd[1] || 0) - tb[1] * .7 * smooth(3, 40, this.ra), az = this.vel.z - wd[2] - tb[2];
    this.av = this.av || new Vector3(); this.av.set(ax, ay, az);
    const u = this.av.dot(this.f), v = this.av.dot(this.r), w = -this.av.dot(this.u); this.tas = Math.hypot(u, v, w);
    this.alpha = this.tas > 3 ? Math.atan2(w, u) : 0; this.beta = this.tas > 3 ? Math.asin(clamp(v / this.tas, -1, 1)) : 0;
    this.mach = this.tas / at.a; this.qbar = .5 * at.rho * this.tas * this.tas;
    const qc = at.P * (Math.pow(1 + .2 * sq(this.mach), 3.5) - 1); this.ias = 340.294 * Math.sqrt(5 * (Math.pow(qc / 101325 + 1, 2 / 7) - 1));
    this.gs = Math.hypot(this.vel.x, this.vel.z); this.vs = this.vel.y;
    this.theta = Math.asin(clamp(this.f.y, -1, 1)); this.phi = Math.atan2(-this.r.y, this.u.y);
    this.hdg = Math.atan2(this.f.x, -this.f.z); this.track = this.gs > 2 ? Math.atan2(this.vel.x, -this.vel.z) : this.hdg;
    this.gamma = this.tas > 5 ? Math.atan2(this.vel.y, Math.max(1, this.gs)) : 0;
  }

  autopilot(dt) {
    const a = this.ap, V = Math.max(40, this.tas); this.apBank = null; this.apGamma = null;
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
    if (this.s.id === 'a320' && this.alpha > 12.5 * DEG && this.ra > 30 && !this.onGround) { if (!this.afloor) this.events.push('afloor'); this.afloor = true; this.in.throttle = 1; } else if (this.alpha < 9 * DEG) this.afloor = false;
    if (!a.on) return;
    const maxB = this.s.kind === 'airliner' ? 25 * DEG : 40 * DEG, turn = e => clamp(e * V / 180 * 1.1, -maxB, maxB); let vsT;
    if (a.lat === 'APP' && a.ils) {
      const i = a.ils; if (!a.loc && i.valid && Math.abs(i.loc) < 2.2 * DEG && a.auto !== 'route' && i.along > 1500 && Math.abs(wrapPi(this.track - i.crs)) < 60 * DEG) { a.loc = true; this.events.push('loc'); }
      if (a.loc) this.apBank = clamp(turn(wrapPi(i.crs + clamp(-i.xt / Math.max(500, V * 14), -.6, .6) - this.track)), -maxB, maxB) * (this.ra < 15 ? .5 : 1);
      else this.apBank = turn(wrapPi(a.hdg - this.hdg));
      if (a.loc && !a.gs && Math.abs(i.gsd) < .25 * DEG) { a.gs = true; this.events.push('gs'); }
      if (a.gs) {
        if (this.ra < 14) a.flare = true;
        vsT = a.flare ? -(.55 + this.ra * .17) : -Math.tan(3 * DEG) * this.gs + clamp((i.gsAlt - (this.pos.y + this.s.gear.y)) * .22, -4, 3);
      }
    } else this.apBank = turn(wrapPi(a.hdg - this.hdg));
    if (vsT === undefined) {
      if (a.vert === 'VS') { vsT = a.vs; if (Math.abs(a.alt - this.pos.y) < Math.abs(this.vs) * 6 + 15 && (a.alt - this.pos.y) * a.vs >= 0) a.vert = 'ALT'; }
      else { const lim = this.s.kind === 'airliner' ? 11 : 30; vsT = clamp((a.alt - this.pos.y) * .12, -lim * .8, lim); }
      if (vsT > 0 && this.ias < a.spd - 8) vsT *= clamp((this.ias - a.spd + 22) / 14, 0, 1);
    }
    this.apGamma = Math.asin(clamp(vsT / V, -.4, .4));
  }

  // Flight control laws. Fly-by-wire inverts the aerodynamic model to track the commanded g, roll rate and sideslip.
  control(dt) {
    const s = this.s, A = s.aero, L = s.limits, I = s.I, [p, q, r] = this.w, V = Math.max(45, this.tas), qS = Math.max(300, this.qbar) * s.S, W = this.mass * G, i = this.in, ap = this.ap.on;
    const k = s.kind === 'airliner' ? (s.id === 'b744' ? 1.6 : 2.2) : 5, fbw = s.law === 'fbw' || this.assist || ap, hat2 = s.c / (2 * V), hatb = s.b / (2 * V);
    let e = i.pitch + (fbw ? 0 : this.trim), a = i.roll, d = i.yaw;
    if (!fbw) d += clamp(-r * 1.2 + (G / V) * Math.sin(this.phi) * 1.2, -.25, .25) * this.air; // yaw damper
    if (fbw) {
      const nza = Math.max(1.5, qS * A.CLa / W), cg = Math.cos(this.theta) * Math.cos(this.phi), qk = (this.nzA - cg) * G / V;
      const bankC = Math.min(Math.abs(this.phi), s.kind === 'airliner' ? 35 * DEG : 60 * DEG);
      let stick = ap ? 0 : i.pitch, level = Math.abs(this.phi) < 100 * DEG, base = level && Math.abs(this.theta) < 75 * DEG ? Math.cos(this.gamma) / Math.cos(bankC) : Math.cos(this.theta) * Math.cos(this.phi);
      if (Math.abs(stick) > .03 || !level || this.air < .5) this.gHold = null; else if (this.gHold === null) this.gHold = this.gamma;
      let gt = ap && this.apGamma !== null ? this.apGamma : this.gHold;
      if (gt !== null) base += clamp((gt - this.gamma) * V / G * (ap ? .55 : .4), ap ? -.45 : -.3, ap ? .5 : .3) ;
      const nzc = clamp(base + (stick > 0 ? stick * Math.max(.3, L.nz[1] - base) : stick * Math.max(.3, base - L.nz[0])), L.nz[0], L.nz[1]);
      const kn = s.kind === 'airliner' ? 1.1 : 2.6; this.nzI = this.air < .6 || s.kind === 'airliner' ? 0 : clamp((this.nzI || 0) + (nzc - this.nzA) * dt * 1.2, -.6, .6) * (1 - dt * .05);
      let qc = clamp(qk + kn * (nzc + this.nzI - this.nzA) / nza, -L.q, L.q);
      qc = clamp(qc, qk + 1.6 * (-L.alpha * .6 - this.alpha), qk + 1.6 * (L.alpha - this.alpha));
      if (s.kind === 'airliner' && !ap) { if (this.theta > 28 * DEG) qc = Math.min(qc, 0); if (this.theta < -15 * DEG) qc = Math.max(qc, .3 * DEG); }
      const cm = A.Cm0 + this.cmA() + A.Cmq * hat2 * q + (this.thr || 0) * s.eng.arm / (qS * s.c);
      const tv = s.eng.tvc ? (this.thr || 0) * s.eng.tvc * 6 / (qS * s.c) : 0;
      const ec = clamp((k * (qc - q) * I[1] / (qS * s.c) - cm) / (A.Cde + tv), -1, 1);
      // Roll
      let pc = i.roll * L.p * Math.min(1, .35 + this.qbar / 9000);
      if (ap && this.apBank !== null) pc = clamp((this.apBank - this.phi) * (s.kind === 'airliner' ? .8 : 1.6), -L.p * .5, L.p * .5);
      else if (L.bank < 2) { const soft = 33 * DEG; if (Math.abs(i.roll) < .03 && Math.abs(this.phi) > soft) pc = -Math.sign(this.phi) * (Math.abs(this.phi) - soft) * .6; pc = clamp(pc, (-L.bank - this.phi) * 1.2, (L.bank - this.phi) * 1.2); }
      if (s.kind === 'fighter') pc *= clamp(1.25 - this.alpha / (40 * DEG), .25, 1);
      const ac = clamp((k * 1.2 * (pc - p) * I[0] / (qS * s.b) - A.Clb * this.beta - hatb * (A.Clp * p + A.Clr * r)) / A.Cda, -1, 1);
      // Yaw: coordinate the turn, let the pedals command sideslip
      const bc = -i.yaw * (s.kind === 'airliner' ? 9 : 7) * DEG, rc = p * Math.tan(clamp(this.alpha, -.5, .7)) + G / V * Math.sin(this.phi) * Math.cos(this.theta) + 1.0 * (this.beta - bc);
      const tvy = 0, rdc = clamp((k * .8 * (rc - r) * I[2] / (qS * s.b) - A.Cnb * this.beta - hatb * (A.Cnp * p + A.Cnr * r)) / (A.Cdr + tvy), -1, 1);
      const m = this.air, lim = s.kind === 'airliner' && i.pitch > 0 ? clamp((9.5 * DEG - this.theta) / (4 * DEG), -.2, 1) : 1; e = clamp(i.pitch * .8 * lim + (s.kind === 'airliner' ? this.toTrim() : 0) - 1.5 * q * (1 - m), -1, 1) * (1 - m) + ec * m; a = clamp(a - this.phi * 3 - p * .8, -1, 1) * (1 - m) + ac * m; d = clamp(d - r * 1.5, -1, 1) * (1 - m) + rdc * m;
    }
    const rate = dt * (s.kind === 'airliner' ? 3 : 9), S = this.surf;
    S.e += clamp(clamp(e, -1, 1) - S.e, -rate, rate); S.a += clamp(clamp(a, -1, 1) - S.a, -rate, rate); S.r += clamp(clamp(d, -1, 1) - S.r, -rate, rate);
  }
  cmA() { const A = this.s.aero, a = this.alpha; return A.Cma * clamp(a, -1, 1) - (this.sep || 0) * .22 * Math.sign(a); }

  step(dt) {
    if (this.crashed) return;
    const s = this.s, A = s.aero, i = this.in; this.t += dt; this.derive(dt);
    // Systems
    this.flapPos += clamp(this.flap - this.flapPos, -dt * .22, dt * .22);
    this.gearPos = clamp(this.gearPos + (this.gearDown ? dt : -dt) / (s.kind === 'airliner' ? 9 : 5), 0, 1);
    this.spoilerPos += clamp((this.spoiler ? (this.onGround && s.kind === 'airliner' ? 1.4 : 1) : 0) - this.spoilerPos, -dt * 1.5, dt * 1.5);
    this.trim = clamp(this.trim + i.trimRate * dt * .09, -1, 1);
    this.autopilot(dt); this.control(dt);
    // Engines
    const M = this.mach, dry = this.maxDry(this.at, M) / s.eng.n, abOn = s.eng.ab && i.throttle > .86; let T = 0, yawT = 0, ff = 0;
    const revCmd = i.reverse && this.onGround && s.eng.rev ? 1 : 0;
    this.eng.forEach((e, n) => {
      const dead = e.fail || this.fuel <= 0, cmd = dead ? 8 : revCmd ? 85 : this.n1cmd(), tau = s.eng.spool * (e.n1 < 55 && cmd > e.n1 ? .42 : .24);
      e.n1 += (cmd - e.n1) * Math.min(1, dt / tau); e.ab += ((abOn && !dead && e.n1 > 95 ? (i.throttle - .86) / .14 * .7 + .3 : 0) - e.ab) * Math.min(1, dt * 3); e.rev += clamp(revCmd - e.rev, -dt * .8, dt * .8);
      const f = Math.pow(clamp((e.n1 - 21) / 79, 0, 1), 1.8), t = (dead ? 0 : (.035 + .965 * f) * dry * (1 + e.ab * (s.eng.ab / s.eng.mil - 1) * (1 + .12 * M))) * (e.rev > .5 ? -s.eng.rev : 1);
      e.thrust = t; T += t; yawT -= t * s.eng.y[n]; const w = Math.abs(t) * s.eng.tsfc * (1 + .45 * M) * (1 + e.ab * 1.7) + (dead ? 0 : s.eng.mil * 1e-6); e.ff = dead ? 0 : w; ff += e.ff;
    });
    this.thr = T; this.ff = ff; if (!this.infiniteFuel) this.fuel = Math.max(0, this.fuel - ff * dt);
    // Aerodynamics
    const m = this.mass, qS = this.qbar * s.S, al = this.alpha, be = this.beta, V = Math.max(8, this.tas), fl = this.flapData(this.flapPos), [p, q, r] = this.w;
    const as = A.aStall - fl[2] * .25, pg = M < .9 ? 1 / Math.sqrt(1 - .55 * M * M) : Math.max(.45, 1.34 - (M - .9) * .75), sep = this.sep = 1 / (1 + Math.exp(-(Math.abs(al) - as) / (s.kind === 'airliner' ? .022 : .045)));
    const hb = Math.max(.02, (this.agl + .5) / s.b), ge = sq(16 * hb) / (1 + sq(16 * hb)), att = (A.CL0 + fl[0] + A.CLa * al * pg) * (1 + .06 * (1 - ge)) + s.spoilerCL * this.spoilerPos * (this.onGround ? 1.8 : .7);
    const cl = att * (1 - sep) + (1.15 * Math.sin(2 * al) + fl[0] * .4 * Math.cos(al)) * sep, md = M - A.Mcrit, wave = md > 0 ? (M < 1.15 ? 6 * md * md * (s.kind === 'airliner' ? 3.5 : .7) : .026 / Math.sqrt(M * M / 1.3)) : 0;
    const cd = A.CD0 + Math.min(wave, s.kind === 'airliner' ? .2 : .034) + A.K * cl * cl * (.45 + .55 * ge) * (1 - sep) + 1.8 * sq(Math.sin(al)) * sep + fl[1] + s.gearCD * this.gearPos + s.spoilerCD * this.spoilerPos + .8 * be * be;
    this.cl = cl; this.cd = cd; const F = this.F.set(0, -m * G, 0);
    if (this.tas > 1) F.addScaledVector(this.av, -cd * qS / this.tas);
    F.addScaledVector(this.u, Math.cos(al) * cl * qS).addScaledVector(this.f, Math.sin(al) * cl * qS).addScaledVector(this.r, A.Cyb * be * qS).addScaledVector(this.f, T);
    this.nzA = (cl * Math.cos(al) + cd * Math.sin(al)) * qS / (m * G);
    const S = this.surf, hc = s.c / (2 * V), hbb = s.b / (2 * V), eff = 1 - .45 * sep, rough = this.turb;
    let Lm = qS * s.b * (A.Clb * be + hbb * (A.Clp * p * (1 - .7 * sep) + A.Clr * r) + A.Cda * S.a * eff + (s.kind === 'airliner' || s.law === 'direct' ? sep * .02 * Math.sin(this.t * 1.7) : 0) + rough[3] * .0011);
    let Mm = qS * s.c * (A.Cm0 + this.cmA() + hc * A.Cmq * q + A.Cde * S.e * eff - fl[0] * .03) + T * s.eng.arm + (s.eng.tvc ? T * s.eng.tvc * 6 * S.e : 0);
    let Nm = qS * s.b * (A.Cnb * be + hbb * (A.Cnp * p + A.Cnr * r) + A.Cdr * S.r * eff) + yawT;
    // Landing gear and airframe contact
    this.shake = Math.max(sep * .6 * Math.min(1, this.qbar / 3000), this.shake - dt * 2); const was = this.onGround; let wow = 0;
    const arm = (x, y, z, fx, fy, fz) => { // force in world axes at a body point
      const X = fx * this.r.x + fy * this.r.y + fz * this.r.z, Y = fx * this.u.x + fy * this.u.y + fz * this.u.z, Z = -(fx * this.f.x + fy * this.f.y + fz * this.f.z);
      Mm += y * Z - z * Y; Nm -= z * X - x * Z; Lm -= x * Y - y * X; F.x += fx; F.y += fy; F.z += fz;
    };
    const pt = (x, y, z) => { const o = this.tmp; o.set(this.pos.x + this.r.x * x + this.u.x * y - this.f.x * z, this.pos.y + this.r.y * x + this.u.y * y - this.f.y * z, this.pos.z + this.r.z * x + this.u.z * y - this.f.z * z); const wx = q, wy = -r, wz = -p, vx = wy * z - wz * y, vy = wz * x - wx * z, vz = wx * y - wy * x; o.vx = this.vel.x + this.r.x * vx + this.u.x * vy - this.f.x * vz; o.vy = this.vel.y + this.r.y * vx + this.u.y * vy - this.f.y * vz; o.vz = this.vel.z + this.r.z * vx + this.u.z * vy - this.f.z * vz; return o; };
    if (this.agl < s.cam) {
      const g = s.gear, all = [g.nose, ...g.mains], nm = g.mains.length, wb = g.mains[0][1] - g.nose[1], ns = clamp(g.mains[0][1] / wb, .06, .2);
      if (this.gearPos > .85) all.forEach((c, n) => {
        const o = pt(c[0], g.y, c[1]), h = this.env.height(o.x, o.z), d = h - o.y, C = this.contacts[n]; if (d <= 0) { C.on = false; C.d = 0; C.skid = 0; return; }
        const kind = this.env.surface(o.x, o.z); if (kind === 'water') return this.crash('You came down in the water.');
        const share = (n ? (1 - ns) / nm : ns), k0 = share * s.mass.max * .8 * G / (g.travel * .38), c0 = 1.15 * Math.sqrt(k0 * share * m), vn = -o.vy;
        if (!C.on) { if (vn > g.vsMax) return this.crash(`The gear collapsed. You hit the ground at ${Math.round(vn / FT * 60)} ft/min.`); C.touch = vn; C.spin = 0; C.skid = Math.min(1, this.gs / 60); this.events.push(n ? 'touch' : 'nose'); }
        C.on = true; C.d = Math.min(d, g.travel); wow++;
        let N = k0 * d + c0 * vn * (vn > 0 ? 1 : .7); if (d > g.travel) N += k0 * 7 * (d - g.travel); N = clamp(N, 0, s.mass.max * G * 4 * share);
        const fx = this.f.x, fz = this.f.z, st = n ? 0 : i.yaw * g.steer * clamp(1 - (this.gs - 4) / 45, .07, 1), l = Math.hypot(fx, fz) || 1, dx = (fx * Math.cos(st) - fz * Math.sin(st)) / l, dz = (fz * Math.cos(st) + fx * Math.sin(st)) / l;
        const vl = o.vx * dx + o.vz * dz, vt = -o.vx * dz + o.vz * dx, soft = kind === 'runway' ? 0 : 1, wet = this.env.wet || 0, br = n ? Math.max(i.brake, this.park ? 1 : 0) : 0;
        const mu = (.014 + .05 * soft + br * g.brake * (1 - .45 * wet) * (1 - .3 * soft)), fl_ = -N * mu * clamp(vl / .35, -1, 1), ft = -N * (.72 - .25 * wet) * Math.tanh(vt / (.45 + .085 * Math.abs(vl)));
        arm(c[0], g.y, c[1], dx * fl_ - dz * ft, N, dz * fl_ + dx * ft);
        C.skid = Math.max(0, C.skid - dt * 1.6); if (soft && this.gs > 8) this.shake = Math.max(this.shake, .35);
      });
      for (const c of s.hull) {
        const o = pt(c[0], c[1], c[2]), h = this.env.height(o.x, o.z), d = h - o.y; if (d <= 0) continue; const kind = this.env.surface(o.x, o.z), sp = Math.hypot(o.vx, o.vz);
        if (kind === 'water') return this.crash('You came down in the water.');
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
    // Integrate
    const f = 1 / m; this.nz = (F.x * this.u.x + (F.y + m * G) * this.u.y + F.z * this.u.z) * f / G; this.nzF += (this.nz - this.nzF) * Math.min(1, dt * 6); this.ny = (F.x * this.r.x + (F.y + m * G) * this.r.y + F.z * this.r.z) * f / G;
    this.vel.addScaledVector(F, f * dt); this.pos.addScaledVector(this.vel, dt);
    const J = s.I, W = this.w, dp = (Lm + (J[1] - J[2]) * q * r) / J[0], dq = (Mm + (J[2] - J[0]) * p * r) / J[1], dr = (Nm + (J[0] - J[1]) * p * q) / J[2]; W[0] += dp * dt; W[1] += dq * dt; W[2] += dr * dt; for (let n = 0; n < 3; n++) W[n] = clamp(W[n], -7, 7);
    const ang = Math.hypot(...W) * dt; if (ang > 1e-9) { const k = Math.sin(ang / 2) / (ang / dt); this.dq = this.dq || new Quaternion(); this.dq.set(W[1] * k, -W[2] * k, -W[0] * k, Math.cos(ang / 2)); this.q.multiply(this.dq).normalize(); }
    this.axes(); if (!isFinite(this.pos.x + this.w[0])) this.crash('Simulation error.');
  }
  crash(why) { this.crashed = why; this.vel.set(0, 0, 0); this.events.push('crash'); }
  stallWarn() { return !this.onGround && this.tas > 20 && this.alpha > (this.s.kind === 'airliner' || this.s.law === 'direct' ? this.s.aero.aStall - this.flapData(this.flapPos)[2] * .25 - 2.5 * DEG : 1e9); }
}
