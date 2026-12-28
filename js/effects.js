// What the air and the ground show around an aircraft: contrails, vapour over the wings, dust, spray, tyre smoke and lightning.
// Every effect comes from the flight model or the weather: temperature, damp, lift per square metre, speed and surface.
import * as T from 'three';
import { Trail } from './models.js';
import { Tracers } from './fx.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, V = () => new T.Vector3(), rnd = (a, b) => a + Math.random() * (b - a);
const SOOT = new Set(['b52', 'e3', 'mig29', 'mig31', 'f111', 'tor', 'conc', 'su25', 'b707']); // older engines that leave a brown trail at high power
export class Effects {
  constructor(scene, smoke) { this.scene = scene; this.smoke = smoke; this.trails = []; this.p = V(); this.v = V(); this.a = 0; this.bolts = new Tracers(scene, 140); this.boltT = 0; this.boltL = []; this.acc = {}; }
  // Puffs of smoke or dust. Colours above 1 glow.
  emit(p, v, size, life, col, grow = 3, a = .5) { this.smoke.add(p, v, size * .5, life, col, grow, a, Math.max(...col) > 1 ? 0 : 1, 1.2); }
  fit(f) {
    this.trails.forEach(t => { this.scene.remove(t.me); t.g.dispose(); t.mat.dispose(); }); this.trails = []; const s = f.s, big = s.kind === 'airliner', tip = s.hull.find(h => Math.abs(h[0]) > s.b * .4) || [s.b / 2, 0, 2.5], jet = s.eng.type !== 'prop';
    for (const q of [-1, 1]) { const t = new Trail(this.scene, big ? .22 : .07, 60); t.off = [q * Math.abs(tip[0]), tip[1], tip[2] + (big ? 1 : .4)]; t.kind = 'tip'; this.trails.push(t); }
    if (jet || s.eng.power > 5e5) for (const x of s.eng.y) { const t = new Trail(this.scene, big ? 1.0 : .7, 110); t.off = [x, -.5, s.geo ? (Math.abs(x) > s.w ? s.L * .12 : s.geo.z1) : big ? 6 : 9]; t.kind = 'con'; this.trails.push(t); }
  }
  // rate per second, carried over between frames so that the look does not depend on the frame rate
  n(k, rate, dt) { const a = (this.acc[k] || 0) + rate * dt, n = Math.min(12, Math.floor(a)); this.acc[k] = a - Math.floor(a); return n; }
  at(f, x, y, z) { return this.p.set(x, y, z).applyQuaternion(f.q).add(f.pos); }
  update(f, dt, { sky, world, cam, show }) {
    const s = f.s, w = sky.w, big = s.kind === 'airliner', near = cam.position.distanceTo(f.pos) < 2500, L = .25 + sky.dir.intensity * .28, h = sky.hemi.color, d = sky.dir.color;
    // How damp the air is: near saturation in and under cloud, dry in clear air and high up
    const inCloud = w.cov > .3 && f.pos.y > w.base - 250 && f.pos.y < w.top + 100 ? 1 : 0, RH = this.RH = clamp(.42 + .28 * w.cov + .2 * (w.rain || w.fog || w.snow ? 1 : 0) + .25 * inCloud - f.pos.y / 45000 - (w.dT > 15 ? .12 : 0), .15, .98), load = Math.max(0, f.cl) * f.qbar, need = 27000 * (1 - RH) + 1200;
    const tips = f.onGround ? 0 : smooth(need * .8, need * 1.8, load) * .55, Tc = f.at.T - 273.15, con = Tc < -38 && f.at.P > 9000 ? smooth(-38, -46, Tc) : 0, lasts = 9 + 26 * clamp(w.cirrus + .3 * w.cov, 0, 1);
    for (const r of this.trails) { r.mat.uniforms.c.value.setRGB(h.r * 2 + d.r * L, h.g * 2 + d.g * L, h.b * 2 + d.b * L); if (!show) { r.me.visible = false; continue; } const tip = r.kind === 'tip', e = f.eng[tip ? 0 : Math.max(0, s.eng.y.indexOf(r.off[0]))], run = !e.fail && f.fuel > 0 ? 1 : 0; r.update(this.at(f, ...r.off), tip ? (f.body?.cut[r.off[0] < 0 ? 0 : 1] < 1 ? 0 : tips) : s.eng.type === 'rocket' ? run * .9 * smooth(25, 40, e.n1) : con * .75 * run * smooth(30, 60, e.n1), dt, cam, tip ? .035 : lasts > 15 ? .32 : .12, tip ? 1.2 + RH : lasts, tip ? .8 : .7); }
    if (!show || !near || dt <= 0) return; const S = this.smoke, v = this.v, c = [.96, .97, 1];
    // Hard pulls and the approach to Mach 1 squeeze a sheet of cloud out over the wing
    const sheet = f.onGround ? 0 : smooth(need * 1.15, need * 2.3, load) * smooth(60, 110, f.tas); if (sheet > .02) for (let i = this.n('sheet', 150 * sheet, dt); i > 0; i--) { const x = rnd(-.36, .36) * s.b, z = (s.geo ? Math.abs(x) * s.geo.tanS * .7 : 0) + rnd(-.1, .5) * s.c; S.add(this.at(f, x, s.h * .3 + rnd(.05, .35), z), v.copy(f.vel).multiplyScalar(.94), s.c * rnd(.22, .42), rnd(.1, .24), c, 1.2, .16 * sheet, 1, 0); }
    if (SOOT.has(s.id) && !f.onGround) { const pw = smooth(75, 98, f.eng[0].n1) * (1 - Math.min(1, f.eng[0].ab * 2)); if (pw > .05) for (let i = this.n('soot', 26 * pw * s.eng.n, dt); i > 0; i--) { const e = i % s.eng.n; S.add(this.at(f, s.eng.y[e], -.3, s.geo ? s.geo.z1 : s.L * .4), v.copy(f.vel).multiplyScalar(.15), .5, 1.6, [.09, .08, .07], 4, .16 * pw, 1, .5); } }
    // Close to the ground: dust, spray and snow thrown up by wheels, propellers and jets
    if (f.agl > 60) return; const kind = world.surface(f.pos.x, f.pos.z), wet = w.wet, snow = w.snow > .4, thr = clamp((f.thr || 0) / (f.mass * 9.8) * 4, 0, 1), gs = f.gs, g = world.height(f.pos.x, f.pos.z), hov = f.hb > .3 ? 1 : 0;
    if (f.onGround && kind !== 'water') { const m = s.gear.mains[Math.random() * s.gear.mains.length | 0];
      if (kind === 'runway') { if (wet > .5 && gs > 14) for (let i = this.n('spray', Math.min(70, gs * 1.1), dt); i > 0; i--) S.add(this.at(f, m[0] + rnd(-.3, .3), s.gear.y + .15, m[1] + .3), v.set(f.vel.x * .35 + rnd(-2, 2), rnd(1, 3.5) * Math.min(1, gs / 40), f.vel.z * .35 + rnd(-2, 2)), rnd(.25, .6) * (big ? 1.8 : 1), rnd(.5, 1.1), [.82, .86, .9], 3.2, .24, 1, 1.5); }
      else if (gs > 6) for (let i = this.n('dust', Math.min(60, gs * 1.4), dt); i > 0; i--) S.add(this.at(f, m[0] + rnd(-.4, .4), s.gear.y + .1, m[1] + .3), v.set(f.vel.x * .3 + rnd(-1.5, 1.5), rnd(.6, 2.6), f.vel.z * .3 + rnd(-1.5, 1.5)), rnd(.4, .9), rnd(1, 2.6), snow ? [.9, .93, .97] : wet ? [.2, .16, .12] : [.46, .39, .28], 3.6, wet && !snow ? .2 : .3, 1, 1.1); }
    const reach = 1 - smooth(6, hov ? 26 : 14, f.ra), wash = reach * (hov ? 1 : f.onGround ? thr * .8 : thr * smooth(14, 5, f.ra)) * (kind === 'runway' ? (snow || wet > .5 ? .5 : .06) : 1);
    if (wash > .05) for (let i = this.n('wash', 55 * wash, dt); i > 0; i--) { const a = rnd(0, 6.3), q = hov ? rnd(.2, .6) * s.b : rnd(0, s.b * .2), sp = hov ? rnd(8, 18) : 3; this.p.set(f.pos.x + Math.cos(a) * q - f.f.x * (hov ? 0 : s.L * .5), g + .3, f.pos.z + Math.sin(a) * q - f.f.z * (hov ? 0 : s.L * .5)); S.add(this.p, v.set(Math.cos(a) * sp - f.f.x * (hov ? 0 : 14), rnd(.8, 3.5), Math.sin(a) * sp - f.f.z * (hov ? 0 : 14)), rnd(.8, 1.8), rnd(.9, 2.2), kind === 'water' || snow || wet > .5 ? [.88, .92, .96] : [.48, .41, .3], 3, .22, 1, 1); }
    // Very low and fast over water, the wake lifts a plume behind the aircraft
    if (kind === 'water' && !f.onGround && f.ra < 16 && gs > 75) { const k = (1 - f.ra / 16) * smooth(75, 170, gs); for (let i = this.n('wake', 90 * k, dt); i > 0; i--) { const b = s.L * rnd(.6, 1.6), x = rnd(-.22, .22) * s.b; this.p.set(f.pos.x - f.f.x * b + f.r.x * x, g + .4, f.pos.z - f.f.z * b + f.r.z * x); S.add(this.p, v.set(f.vel.x * .12 + rnd(-3, 3), rnd(3, 9) * k + 1, f.vel.z * .12 + rnd(-3, 3)), rnd(.8, 2), rnd(.7, 1.5), [.9, .94, .97], 2.4, .32 * k, 1, 1.4); } }
    if (f.onGround && kind === 'water' && gs > 5) for (let i = this.n('hull', Math.min(80, gs * 2), dt); i > 0; i--) { const q = Math.random() < .5 ? -1 : 1; S.add(this.at(f, q * s.w * .5, s.gear.y * .35, rnd(-.1, .35) * s.L), v.set(f.vel.x * .4 + f.r.x * q * rnd(2, 6), rnd(1, 4.5) * Math.min(1, gs / 25), f.vel.z * .4 + f.r.z * q * rnd(2, 6)), rnd(.4, 1.1), rnd(.5, 1.1), [.92, .95, .98], 2.6, .35, 1, 1.5); }
  }
  // Tyres spin up from rest at touchdown: smoke on a dry runway, a burst of spray on a wet one
  touch(f, sky) { const s = f.s, wet = sky.w.wet > .5 || sky.w.snow > .4, k = clamp(f.gs / 70, .2, 1.2) * (s.kind === 'airliner' ? 1.6 : 1); if (f.gs < 15) return; for (const m of s.gear.mains) for (let i = 0; i < 9; i++) this.smoke.add(this.at(f, m[0] + rnd(-.3, .3), s.gear.y + .2, m[1] + rnd(0, 1)), this.v.set(f.vel.x * rnd(.1, .4) + rnd(-1, 1), rnd(.5, wet ? 4 : 1.6), f.vel.z * rnd(.1, .4) + rnd(-1, 1)), rnd(.35, .8) * k, rnd(.8, 2.2), wet ? [.88, .91, .95] : [.72, .72, .74], 4.5, .34, 1, 1.4); }
  // A lightning stroke between cloud and ground, 3 to 11 km away. Returns the distance for the thunder.
  strike(cam, sky, world) { const d = rnd(3000, 11000), a = rnd(0, 6.28), x = cam.position.x + Math.sin(a) * d, z = cam.position.z + Math.cos(a) * d, y1 = sky.w.base + 250, y0 = Math.max(0, world.height(x, z)), L = this.boltL = []; const run = (x, y, z, y0, n, w, side) => { for (let i = 0; i < n; i++) { const ny = y - (y - y0) / (n - i), nx = x + rnd(-1, 1) * 55 + side, nz = z + rnd(-1, 1) * 55; L.push([x, y, z, nx, ny, nz, w]); if (w > 2 && Math.random() < .16) run(nx, ny, nz, ny - rnd(150, 420), 6, 1.4, rnd(-60, 60)); x = nx; y = ny; z = nz; } }; run(x, y1, z, y0, 24, 4, 0); this.boltT = .34; return d; }
  render(dt, px) { this.boltT -= dt; const B = this.bolts; B.begin(); if (this.boltT > 0 && (this.boltT > .2 || this.boltT < .12)) { const k = 26 * Math.min(1, this.boltT * 6); for (const l of this.boltL) B.add(l[0], l[1], l[2], l[3], l[4], l[5], [k * .75, k * .82, k], l[6]); } B.end(px); }
}
