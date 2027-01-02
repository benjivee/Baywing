// Speed limits and lasting top speed: no aircraft may pass its limits at its own published top speed, and the SR-71 must be able to climb to
// Mach 3.18 inside them. The game gives no overspeed warning and speed alone breaks nothing; the last test dives every aircraft to prove it. Usage: node test/limits.test.mjs [--part 1/4 | ids]
import { FLEET, CRUISE } from '../js/fleet.js'; import { Flight, KT, FT, isa } from '../js/physics.js'; import { REF } from './reference.mjs'; import { defaults, weights } from '../js/loadout.js';
const A = process.argv.slice(2), part = A[0] === '--part' ? A[1].split('/').map(Number) : null, mine = o => Object.keys(o).filter((k, i) => part ? i % part[1] === part[0] - 1 : !A.length || A.includes(k));
const env = { height: () => 0, surface: () => 'water', wind: () => [0, 0, 0], turb: 0 }, dt = 1 / 120; let bad = 0;
const ok = (c, m) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); };
const mk = (s, y, v) => { const f = new Flight(s, env, { assist: true, fuel: .5, infiniteFuel: true }); f.gearDown = false; f.place({ x: 0, z: 0, y, hdg: 0, speed: v }); f.in.throttle = 1; f.gHold = 0; return f; };
// Past the air pressure limit, or past the top Mach number
const over = f => { const l = f.s.limits; return f.ias / KT > f.vmo + 5 ? 'air' : !l.slow && f.mach > l.Mmo + (l.Mmo > 1 ? .025 * l.Mmo : .01) ? 'mach' : ''; };
let n = 0; for (const id of mine(FLEET)) {
  const s = FLEET[id], t = s.row?.top; if (!t || s.row.rocket || s.row.scram) continue; const y = Math.max(1000, t[1]) * FT, a = isa(y).a, M = t[0] > 4 ? t[0] * KT / a : t[0], f = mk(s, y, M * a * .97); if (s.row.dryTop && s.eng.ab) f.in.throttle = .85;
  let o = ''; for (let T = 0; T < 110 && Math.abs(f.pos.y - y) < 1500; T += dt) { f.step(dt); o ||= over(f); } n++; if (o || f.torn) ok(false, `${id} warns (${o}) at its published top speed: M${f.mach.toFixed(2)} at ${y | 0} m`);
}
console.log(`${n} aircraft flown at their published top speed`);
// Supersonic aircraft must hold their published top speed in level flight, not just touch it
for (const id of mine(FLEET)) { const s = FLEET[id], r = REF[id]; if (!(s.limits.Mmo > 1) || s.drop || !r?.vmax) continue; const v = r.vmax[0] / 3.6, f = mk(s, r.vmax[1], v * .97); if (r.dry) f.in.throttle = .85; for (let t = 0; t < 300; t += dt) f.step(dt); ok(Math.abs(f.tas / v - 1) < .02, `${id} holds ${Math.round(f.tas * 3.6)} km/h at ${Math.round(f.pos.y)} m (published ${r.vmax[0]})`); }
const s = FLEET.sr71, warnAt = y => { const a = isa(y).a; for (let M = .4; M < 3.4; M += .01) { const f = mk(s, y, M * a); f.derive(0); if (over(f)) return M; } return 9; };
ok(warnAt(0) < .85 && warnAt(6000) < 1.2, `SR-71 warns at Mach ${warnAt(0).toFixed(2)} at sea level and ${warnAt(6000).toFixed(2)} at 6,000 m`); ok(warnAt(24384) > 3.2, `SR-71 free to Mach ${warnAt(24384).toFixed(2)} at 24,400 m`);
const f = mk(s, 2000, 200); let t = 0, w = 0; for (; t < 900 && f.mach < 3.18 && !f.crashed; t += dt) { f.step(dt); const e = f.tas * Math.sqrt(f.at.rho / 1.225) / KT; f.in.pitch = Math.max(-.3, Math.min(.3, (Math.max(-.03, Math.min(.5, (e - 440) * .006)) - f.gamma) * 2)); if (over(f)) w += dt; }
ok(f.mach >= 3.18 && !w && !f.torn, `SR-71 climbs from 2,000 m to Mach ${f.mach.toFixed(2)} at ${f.pos.y | 0} m in ${(t / 60).toFixed(0)} min, ${w.toFixed(0)} s of warnings`);
// From the runway to top speed the way a person flies it, weaving and not quite on speed: the usual fuel must be enough
for (const id of mine(FLEET)) {
  const s = FLEET[id], T = s.row?.top; if (!(s.limits.Mmo > 1) || s.drop) continue; const mach = T?.[0] < 5, Y = (mach ? T[1] : Math.min(40000, s.limits.ceiling * .8)) * FT, Mt = (mach ? T[0] : s.limits.Mmo) * .93, fuel = defaults(id).fuel;
  const f = new Flight(s, { ...env, surface: () => 'runway' }, { assist: true, fuel: fuel / 100 }); f.flap = s.toFlap; f.place({ x: 0, z: 0, hdg: 0, ground: true }); f.park = false; f.in.throttle = 1; let t = 0;
  for (; t < 3000 && f.fuel > 0 && !f.crashed && !f.torn; t += dt) {
    f.step(dt); if (f.onGround) { f.in.pitch = f.ias > f.vRot * KT ? .4 : 0; continue; } if (f.ra > 30) f.gearDown = false; if (f.ra > 150) f.flap = 0;
    let g = (f.ias / KT - f.vmo * .7) * .006; if (f.pos.y < 9000) g = Math.max(g, (f.mach - .88) * 4); if (f.mach > Mt) g = Math.max(g, .03); g = Math.max(f.pos.y < 1500 ? .03 : -.03, Math.min(.35, g)) + .05 * Math.sin(t / 9); if (f.pos.y > Y) g = Math.min(g, -.002 * (f.pos.y - Y) / 50); else if (Y - f.pos.y < 600) g = Math.min(g, .03);
    f.in.pitch = Math.max(-.3, Math.min(.3, (g - f.gamma) * 2)); f.in.roll = Math.max(-1, Math.min(1, (.5 * Math.sin(t / 25) - f.phi) * 1.5)); if (f.mach >= Mt && Math.abs(f.pos.y - Y) < Y * .12) break;
  }
  const left = f.fuel / s.mass.fuel * 100; ok(f.mach >= Mt && left > 12, `${id} on ${fuel}% fuel: Mach ${f.mach.toFixed(2)} at ${Math.round(f.pos.y)} m after ${(t / 60).toFixed(1)} min, ${left.toFixed(0)}% left, ${(f.fuel / f.ff / 60).toFixed(0)} min at that burn`);
}
{ const f = mk(s, 24400, 940); for (let t = 0; t < 200; t += dt) f.step(dt); const lb = f.ff * 3600 / .4536; ok(lb > 33000 && lb < 46000, `SR-71 burns ${Math.round(lb)} lb an hour at Mach ${f.mach.toFixed(2)} (published 36,000 to 44,000)`); }
// Every other aircraft: climb to its normal cruise on the usual fuel, then hold the cruise speed. Fuel burn, time left and warnings are checked.
for (const id of mine(CRUISE)) {
  const s = FLEET[id], c = CRUISE[id], Y = c[0] * FT, at = isa(Y), v = c[1] < 5 ? c[1] * at.a : c[1] * KT, w = weights(id, defaults(id)), f = new Flight(s, env, { assist: true, fuel: defaults(id).fuel / 100 - .01 }); f.gearDown = false; f.place({ x: 0, z: 0, y: 60, hdg: 0, speed: s.v.climb * KT }); f.in.throttle = 1; let t = 0, warn = 0;
  for (; t < 5400 && f.fuel > 0 && !f.crashed && !f.torn && f.pos.y < Y * .97; t += dt) {
    f.step(dt); const V = Math.min(s.v.climb, c[1] < 5 ? 999 : c[1] * Math.sqrt(isa(f.pos.y).sigma) * .97), e = f.ias / KT - V; let g = e * .006; if (c[1] < 5) g = Math.max(g, (f.mach - c[1] * .97) * 3); g = Math.max(f.pos.y < 300 ? .02 : -.03, Math.min(.3, g)) + .02 * Math.sin(t / 9); f.in.throttle = Math.max(0, Math.min(s.eng.ab ? .85 : 1, 1 - (e - 12) * .04, c[1] < 5 ? 1 - (f.mach - c[1]) * 30 : 1));
    f.in.pitch = Math.max(-.3, Math.min(.3, (g - f.gamma) * 2)); f.in.roll = Math.max(-1, Math.min(1, (.3 * Math.sin(t / 25) - f.phi) * 1.5)); if (over(f)) warn += dt;
  }
  const h = mk(s, Y, v); let I = h.in.throttle = .8, b = 0, n = 0; for (let q = 0; q < 200; q += dt) { const e = v - h.tas; I = Math.max(0, Math.min(1, I + e * .006 * dt)); h.in.throttle = s.heli ? .5 : Math.max(0, Math.min(1, I + e * .03)); h.step(dt); if (over(h)) warn += dt; if (q > 130) { b += h.ff * 3600; n++; } } b /= n; const min = f.fuel / b * 60;
  ok(f.pos.y >= Y * .97 && !f.torn && !f.crashed && !warn && Math.abs(h.tas / v - 1) < .02 && min > 30 && w.over <= 0 && (!c[2] || Math.abs(b / c[2] - 1) < .08), `${id} on ${defaults(id).fuel}% fuel: ${Math.round(f.pos.y)} m in ${(t / 60).toFixed(0)} min, ${Math.round(f.fuel / s.mass.fuel * 100)}% left for ${Math.round(min)} min, holds ${Math.round(h.tas * 3.6)} km/h on ${Math.round(b)} kg/h${c[2] ? ` (real about ${c[2]})` : ''}${warn ? `, warned ${warn.toFixed(0)} s` : ''}${w.over > 0 ? ', overweight' : ''}`);
}
// Far past the limits: full power at 1.5 times the airspeed limit, low down. Nothing may break and the numbers must stay sound.
{ let c = 0; for (const id of mine(FLEET)) { const s = FLEET[id], f = mk(s, 1500, s.limits.Vmo * KT * 1.5); let m = 0; for (let t = 0; t < 20 && !f.crashed; t += dt) { f.in.pitch = Math.max(-.3, Math.min(.3, -f.gamma * 2)); f.step(dt); m = Math.max(m, f.ias / (f.vmo * KT)); } c++; if (f.torn || f.crashed || f.body.lost.size || !Number.isFinite(f.tas + f.pos.y) || m < 1.3 && !s.drop) ok(false, `${id} at ${m.toFixed(2)} times its limit: torn ${f.torn}, crashed ${f.crashed}, lost ${[...f.body.lost]}, strain ${f.strain.toFixed(2)}`); } console.log(`${c} aircraft flown far past their speed limit`); }
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
