// Overspeed limits and lasting top speed: no aircraft may warn at its own published top speed, and the SR-71 must be able to climb to
// Mach 3.18 without a warning while still being held back low down. Usage: node test/limits.test.mjs
import { FLEET } from '../js/fleet.js'; import { Flight, KT, FT, isa } from '../js/physics.js'; import { REF } from './reference.mjs';
const env = { height: () => 0, surface: () => 'water', wind: () => [0, 0, 0], turb: 0 }, dt = 1 / 120; let bad = 0;
const ok = (c, m) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); };
const mk = (s, y, v) => { const f = new Flight(s, env, { assist: true, fuel: .5, infiniteFuel: true }); f.gearDown = false; f.place({ x: 0, z: 0, y, hdg: 0, speed: v }); f.in.throttle = 1; f.gHold = 0; return f; };
let n = 0; for (const id in FLEET) {
  const s = FLEET[id], t = s.row?.top; if (!t || s.row.rocket || s.row.scram) continue; const y = Math.max(1000, t[1]) * FT, a = isa(y).a, M = t[0] > 4 ? t[0] * KT / a : t[0], f = mk(s, y, M * a * .97); if (s.row.dryTop && s.eng.ab) f.in.throttle = .85;
  let o = ''; for (let T = 0; T < 110 && Math.abs(f.pos.y - y) < 1500; T += dt) { f.step(dt); o ||= f.overspeed(); } n++; if (o || f.torn) ok(false, `${id} warns (${o}) at its published top speed: M${f.mach.toFixed(2)} at ${y | 0} m`);
}
console.log(`${n} aircraft flown at their published top speed`);
// Supersonic aircraft must hold their published top speed in level flight, not just touch it
for (const id in FLEET) { const s = FLEET[id], r = REF[id]; if (!(s.limits.Mmo > 1) || s.drop || !r?.vmax) continue; const v = r.vmax[0] / 3.6, f = mk(s, r.vmax[1], v * .97); if (r.dry) f.in.throttle = .85; for (let t = 0; t < 300; t += dt) f.step(dt); ok(Math.abs(f.tas / v - 1) < .02, `${id} holds ${Math.round(f.tas * 3.6)} km/h at ${Math.round(f.pos.y)} m (published ${r.vmax[0]})`); }
const s = FLEET.sr71, warnAt = y => { const a = isa(y).a; for (let M = .4; M < 3.4; M += .01) { const f = mk(s, y, M * a); f.derive(0); if (f.overspeed()) return M; } return 9; };
ok(warnAt(0) < .85 && warnAt(6000) < 1.2, `SR-71 warns at Mach ${warnAt(0).toFixed(2)} at sea level and ${warnAt(6000).toFixed(2)} at 6,000 m`); ok(warnAt(24384) > 3.2, `SR-71 free to Mach ${warnAt(24384).toFixed(2)} at 24,400 m`);
const f = mk(s, 2000, 200); let t = 0, w = 0; for (; t < 900 && f.mach < 3.18 && !f.crashed; t += dt) { f.step(dt); const e = f.tas * Math.sqrt(f.at.rho / 1.225) / KT; f.in.pitch = Math.max(-.3, Math.min(.3, (Math.max(-.03, Math.min(.5, (e - 440) * .006)) - f.gamma) * 2)); if (f.overspeed()) w += dt; }
ok(f.mach >= 3.18 && !w && !f.torn, `SR-71 climbs from 2,000 m to Mach ${f.mach.toFixed(2)} at ${f.pos.y | 0} m in ${(t / 60).toFixed(0)} min, ${w.toFixed(0)} s of warnings`);
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
