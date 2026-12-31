// Flies a takeoff with full fuel for every aircraft and compares it with js/earth/profiles.js: node tools/earth/takeoff.mjs [part/parts]
// Where the game needs more runway than the published figure, the profile gets a sim figure, scaled to the weight that fullMass() gives.
import { FLEET } from '../../js/fleet.js'; import { Flight, KT } from '../../js/physics.js'; import { Air, PRESETS } from '../../js/weather.js'; import { PROFILES } from '../../js/earth/profiles.js'; import { fullMass } from '../../js/earth/compat.js';
const [k, n] = (process.argv[2] || '1/1').split('/').map(Number), world = { height: () => 0, surface: () => 'runway', hit: () => null, north: 0 }, dt = 1 / 120;
for (const id of Object.keys(FLEET).filter((_, i) => i % n === k - 1)) {
  const s = FLEET[id], p = PROFILES[id]; if (s.drop || s.vtol || p?.to === undefined) continue; const f = new Flight(s, new Air({ w: { ...PRESETS.clear, wind: 0, turb: 0, gust: 0, lift: 0 }, sun: { y: .6 } }, () => world), { assist: true, fuel: 1 }); f.flap = f.flapPos = s.toFlap; f.place({ x: 0, z: 0, hdg: 0, ground: true }); f.park = false; f.in.throttle = 1; let up = false, d = 0;
  for (let i = 0; i < 120 / dt && !f.crashed && d < 7000; i++) { f.in.pitch = f.ias > (f.vRot || s.v.r) * KT ? .5 : 0; f.step(dt); d = Math.hypot(f.pos.x, f.pos.z); up ||= !f.onGround && d > 5; if (up && f.agl > 14) break; }
  const got = Math.round(d * (Math.min(1, fullMass(s) / f.mass)) ** 2.1), want = Math.max(p.to, p.sim || 0); console.log(`${id.padEnd(7)} flown ${got} m, profile ${p.to}${p.sim ? ` (game ${p.sim})` : ''} m${f.crashed ? `, no result: ${f.crashed}` : got > want * 1.06 ? '  LONGER' : ''}`);
}
