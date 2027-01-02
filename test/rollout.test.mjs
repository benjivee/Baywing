// After an automatic landing the aircraft must stay on the runway until it stands, also in side wind from both sides.
// Usage: node test/rollout.test.mjs [id ...]   or   node test/rollout.test.mjs --part 1/4
import { FLEET } from '../js/fleet.js'; import { Flight, KT, DEG } from '../js/physics.js'; import { keepLine } from '../js/contact.js';
const dt = 1 / 120, args = process.argv.slice(2), part = args[0] === '--part' ? args[1].split('/').map(Number) : null; let bad = 0, n = 0;
const ids = Object.keys(FLEET).filter(k => !FLEET[k].heli && !FLEET[k].vtol && !FLEET[k].glide && !FLEET[k].gear.none).filter((k, i) => part ? i % part[1] === part[0] - 1 : !args.length || args.includes(k));
for (const id of ids) {
  const s = FLEET[id], out = []; let ok = true;
  for (const side of [-1, 1]) {
    const w = side * Math.min(7, s.v.ref * KT * .1), env = { height: () => 0, surface: () => 'runway', wind: () => [w, 0, 0], turb: 0 }, f = new Flight(s, env, { assist: true }), d = 2200, ils = { id: 't', x: 0, z: 0, crs: 0, len: 4000, elev: 0 };
    f.flap = s.ldFlap; f.gearDown = true; f.place({ x: 0, z: d, y: (d + 300) * Math.tan(3 * DEG) - s.gear.y, hdg: 0, speed: (s.v.ref + 5) * KT, gamma: -3 * DEG }); Object.assign(f.ap, { on: true, at: true, spd: (s.v.ref + 5) * KT, lat: 'APP', ils }); f.spoilerArm = true;
    let x = 0, auto = false, top = 0; for (let t = 0; t < 260; t += dt) { f.step(dt); for (const e of f.events.splice(0)) if (e === 'apoff') auto = true; if (auto) { f.in.brake = .5; f.in.reverse = !!s.eng.rev && f.gs > 35; f.in.yaw = keepLine(f, ils, dt); top = Math.max(top, Math.abs(f.phi)); } if (f.onGround) x = Math.max(x, Math.abs(f.pos.x)); if (f.crashed || auto && f.gs < 1) break; }
    const good = auto && !f.crashed && x < 18 && top < 12 * DEG && f.gs < 1; ok &&= good; out.push(`${w.toFixed(0)} m/s: ${x.toFixed(1)} m, bank ${(top / DEG).toFixed(0)}${good ? '' : ` ${f.crashed || ''} auto ${auto} ${f.gs.toFixed(0)} m/s`}`);
  }
  n++; if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${id}  ${out.join('  |  ')}`);
}
console.log(`${n - bad} of ${n} roll out straight`); process.exit(bad ? 1 : 0);
