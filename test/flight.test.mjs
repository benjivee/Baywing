// Headless flight tests: takeoff, level flight, turns, stall and autoland for every aircraft.
import { AIRCRAFT } from '../js/aircraft.js'; import { Flight, KT, FT, DEG, wrapPi } from '../js/physics.js';
for (const k in AIRCRAFT) AIRCRAFT[k].id = k;
const env = { height: () => 0, surface: () => 'runway', wind: () => [0, 0, 0], turb: 0 }, dt = 1 / 240; let bad = 0;
const run = (f, T, cb) => { for (let t = 0; t < T; t += dt) { f.step(dt); if (cb && cb(t)) return t; if (f.crashed) return -1; } return T; };
const ok = (c, m) => { if (!c) bad++; console.log(`  ${c ? 'ok  ' : 'FAIL'} ${m}`); };
const only = process.argv[2];
for (const id in AIRCRAFT) { if (only && id !== only) continue; const s = AIRCRAFT[id]; console.log(s.name);
  for (const assist of [true, false]) {
    if (!assist && s.law === 'fbw') continue;
    const f = new Flight(s, env, { assist }); f.flap = s.toFlap; f.place({ x: 0, z: 0, hdg: 1, ground: true }); run(f, 3); ok(Math.abs(f.vs) < .02 && f.onGround, `${assist ? 'assisted' : 'direct'}: rests on gear, pitch ${(f.theta / DEG).toFixed(2)}`);
    f.park = false; f.in.throttle = 1; let rot = 0, lift = 0, tl = 0; const x0 = f.pos.clone();
    run(f, 70, t => { if (f.ias > s.v.r * KT) { rot ||= t; f.in.pitch = f.theta < 11 * DEG ? .45 : 0; } if (rot && !f.onGround && f.ra > 11) { lift = f.pos.distanceTo(x0); tl = t; return true; } });
    ok(lift > 0 && lift < 3600 && !f.crashed, `takeoff to 35 ft in ${lift | 0} m, ${tl.toFixed(0)} s, IAS ${(f.ias / KT) | 0}, ${f.crashed || ''}`); const dx = f.pos.x - Math.sin(1) * f.pos.length(); ok(Math.abs(wrapPi(f.hdg - 1)) < .03, `stayed straight ${(wrapPi(f.hdg - 1) / DEG).toFixed(2)}`);
    f.in.pitch = 0; f.gearDown = false; run(f, 12); ok(f.vs > 3 && !f.crashed, `climbing ${(f.vs / FT * 60) | 0} fpm, theta ${(f.theta / DEG).toFixed(1)}`);
  }
  const mk = (alt, kt, o = {}) => { const f = new Flight(s, env, { assist: true, ...o }); f.gearDown = !!o.gear; f.flap = o.flap || 0; f.place({ x: 0, z: 0, y: alt * FT, hdg: 0, speed: kt * KT }); return f; };
  { const f = mk(5000, s.v.climb); run(f, 40); ok(Math.abs(f.pos.y / FT - 5000) < 250, `hands-off level: ${(f.pos.y / FT) | 0} ft, alpha ${(f.alpha / DEG).toFixed(1)} L/D ${(f.cl / f.cd).toFixed(1)}`); }
  if (s.law === 'direct') { const f = mk(5000, s.v.climb, { assist: false }); let mx = 0; run(f, 40, () => { mx = Math.max(mx, Math.abs(f.theta)); }); ok(mx < 15 * DEG && !f.crashed, `direct trimmed hands-off: ${(f.pos.y / FT) | 0} ft, max pitch ${(mx / DEG).toFixed(1)}`); }
  { const f = mk(5000, s.v.cruise); f.in.pitch = 1; let g = 0, a = 0; run(f, 2.5, () => { g = Math.max(g, f.nz); a = Math.max(a, f.alpha); }); ok(g < s.limits.nz[1] + .5, `full pull: ${g.toFixed(1)} g, alpha ${(a / DEG).toFixed(1)}`); }
  { const f = mk(5000, s.v.cruise); f.in.roll = 1; let p = 0; run(f, 1.5, () => { p = Math.max(p, f.w[0]); }); ok(p > s.limits.p * .5, `roll rate ${(p / DEG) | 0} deg/s`); f.in.roll = 0; run(f, 1.5); ok(Math.abs(f.w[0]) < 4 * DEG, 'roll stops'); }
  if (s.law === 'direct') { const f = mk(8000, s.v.ref + 25, { assist: false }); f.in.throttle = 0; let v = 999, a = 0; run(f, 45, t => { f.in.pitch = Math.min(.9, t * .025); v = Math.min(v, f.ias / KT); a = Math.max(a, f.alpha); return f.sep > .8; }); ok(f.sep > .5 && !f.crashed, `stalls at ${v | 0} kt clean, alpha ${(a / DEG).toFixed(1)}`); }
  { const f = mk(s.kind === 'airliner' ? 33000 : 30000, s.kind === 'airliner' ? 265 : 280); f.place({ x: 0, z: 0, y: (s.kind === 'airliner' ? 33000 : 30000) * FT, hdg: 0, speed: (id === 'a10' ? 330 : 450) * KT }); f.ap.on = true; f.ap.alt = f.pos.y; f.ap.at = true; f.ap.spd = f.ias; run(f, 60); ok(Math.abs(f.pos.y - f.ap.alt) < 40 && f.fuel > 0, `cruise M${f.mach.toFixed(2)}, N1 ${f.eng[0].n1 | 0}, fuel ${(f.ff * 3600) | 0} kg/h, L/D ${(f.cl / f.cd).toFixed(1)}`); }
  { const f = mk(s.id === 'a10' ? 2000 : 30000, 400); f.place({ x: 0, z: 0, y: f.pos.y, hdg: 0, speed: 200 }); f.in.throttle = 1; run(f, 220, () => f.pos.y < 100); console.log(`       top speed: M${f.mach.toFixed(2)}, ${(f.ias / KT) | 0} KIAS at ${(f.pos.y / FT) | 0} ft`); }
  for (const [label, w, tb] of [['calm', 0, 0], ['12 kt crosswind, turbulence', 6, .9]]) { const e = { ...env, wind: () => [w, 0, 0], turb: tb }, f = new Flight(s, e, { assist: false }); f.flap = s.ldFlap; f.spoilerArm = true; f.place({ x: 500, z: 13000, y: 600, hdg: 0, speed: (s.v.ref + 5) * KT });
    Object.assign(f.ap, { on: true, at: true, lat: 'APP', spd: (s.v.ref + 5) * KT, alt: 600, hdg: -5 * DEG, ils: { x: 0, z: 0, crs: 0, len: 3000, elev: 0 } }); let L = null; run(f, 300, () => { const l = f.events.find(e => e.land); if (l && !L) L = l; f.events.length = 0; return L && f.gs < 5 || (L && (f.in.brake = .6, false)); });
    ok(L && !f.crashed && L.land > -2.7 && Math.abs(L.x) < 12 && L.z < 0 && L.z > -1000, `autoland ${label}: ${f.crashed || ''} ${L ? `${(L.land / FT * 60) | 0} fpm, ${L.x.toFixed(1)} m off centre, ${-L.z | 0} m past threshold, stop ${-f.pos.z | 0} m` : 'no touchdown ' + f.pos.toArray().map(v => v | 0)}`); }
}
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
