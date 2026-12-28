// Automatic landings in every kind of weather, with the wind, gusts, thermals, temperature and runway state of the game.
// Usage: node test/weather.test.mjs [part/parts]
import { FLEET } from '../js/fleet.js'; import { Flight, KT, DEG, wrapPi } from '../js/physics.js'; import { Air, PRESETS, weatherFor } from '../js/weather.js';
const [pi, pn] = (process.argv[2] || '1/1').split('/').map(Number), dt = 1 / 240, cl = v => Math.max(-1, Math.min(1, v)), IDS = ['c172', 'sr22', 'dc3', 'spit', 'b738', 'a320', 'b744', 'cj4', 'c130', 'f16', 'f15', 'm2000', 'a10', 'conc']; let bad = 0, k = 0;
const world = { height: () => 0, surface: () => 'runway', hit: () => null };
for (const id of IDS) for (const w in PRESETS) {
  if (k++ % pn !== pi - 1) continue; const s = FLEET[id], W = weatherFor(w, 0), env = new Air({ w: Math.cos(W.dir * DEG) < 0 ? { ...W, dir: W.dir + 180 } : W, sun: { y: .6 } }, () => world), f = new Flight(s, env, { assist: true }); let L = null, stop = 0;
  f.flap = s.ldFlap; f.place({ x: 0, z: 13000, y: 620, hdg: 0, speed: (f.vRef + 5) * KT }); Object.assign(f.ap, { on: true, at: true, lat: 'APP', spd: (f.vRef + 5) * KT, alt: 620, hdg: 0, ils: { x: 0, z: 0, crs: 0, len: 3500, elev: 0 } });
  for (let i = 0; i < 240 * 800 && !f.crashed; i++) { env.step(dt); f.step(dt); const l = f.events.find(e => e.land !== undefined); if (l && !L) L = { x: f.pos.x, z: f.pos.z }; f.events.length = 0; if (L && f.gs < 5) { stop = L.z - f.pos.z; break; } if (L) { f.in.brake = .4; f.in.yaw = cl(-f.pos.x * .03 - wrapPi(f.track) * 2.5 - wrapPi(f.hdg - f.track) * .5) * Math.min(.6, 30 / Math.max(1, f.gs)); } }
  const good = !f.crashed && L && Math.abs(L.x) < 25; if (!good) { bad++; console.log(`FAIL ${id} ${w}: ${f.crashed || (L ? `touched down ${L.x.toFixed(0)} m off centre` : 'did not land')}`); } else if (process.env.V) console.log(`ok ${id} ${w}: ${L.x.toFixed(1)} m off centre, stopped in ${stop | 0} m`);
}
console.log(bad ? `${bad} failed` : 'all landed'); process.exit(bad ? 1 : 0);
