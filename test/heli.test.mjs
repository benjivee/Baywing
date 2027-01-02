// Flies every helicopter without a browser: node test/heli.test.mjs [id ...]
import * as T from 'three';
import { FLEET } from '../js/fleet.js';
import { Flight, KT, DEG, wrapPi } from '../js/physics.js';
import { breakProp } from '../js/contact.js';
const env = { height: () => 0, surface: () => 'runway', wind: () => [0, 0, 0], turb: 0, dT: 0 }, ids = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(FLEET).filter(i => FLEET[i].heli); let bad = 0;
for (const id of ids) {
  const s = FLEET[id], H = s.heli, notes = [], ok = (c, t) => { if (!c) { bad++; notes.push('FAIL ' + t); } else notes.push(t); };
  const go = (p, t, fn, o = {}) => { const f = new Flight(s, env, { fuel: .5, ...o }); f.place({ x: 0, y: 300, z: 0, hdg: 0, speed: 0, ...p }); f.park = false; for (let i = 0; i < t * 120 && !f.gone; i++) { fn?.(f, i / 120); f.step(1 / 120); } return f; }, whole = f => !f.crashed && !f.gone && !f.body.log.length;
  let f = go({}, 20); ok(Math.abs(f.pos.y - 300) < 3 && f.gs < 1 && Math.hypot(f.pos.x, f.pos.z) < 15, `hovers hands off, ${(f.need / 1e3).toFixed(0)} of ${(H.box / 1e3).toFixed(0)} kW`);
  f = go({ ground: true, y: undefined }, 9); ok(f.onGround && whole(f) && f.gs < .3, 'stands still');
  let top = 0; f = go({ ground: true, y: undefined }, 55, (f, t) => { f.in.throttle = t < 2 ? 0 : t < 12 ? .8 : t < 18 ? .5 : .2; top = Math.max(top, f.pos.y); }); ok(top > 10 && f.onGround && whole(f), `takes off straight up, lands at ${Math.abs(f.events.find(e => e.land)?.land ?? 9).toFixed(1)} m/s`);
  f = go({ speed: H.vt * .9, y: 100 }, 50, f => { f.in.pitch = -1; }); ok(Math.abs(f.tas / H.vt - 1) < .04, `top speed ${(f.tas / KT).toFixed(0)} kt (published ${(H.vt / KT).toFixed(0)})`);
  f = go({ speed: H.vy * KT }, 25, f => { f.in.throttle = 1; }); ok(f.vs > H.climb * .7 && f.vs < H.climb * 1.3, `climbs ${f.vs.toFixed(1)} m/s (published ${H.climb})`);
  f = go({ speed: 40 }, 8, f => { f.in.roll = .7; }); ok(f.phi > 20 * DEG && f.w[2] > .05 && Math.abs(f.vs) < 3, 'turns at level height');
  f = go({}, 25, f => { f.aim = new T.Vector3(1, 0, 0); }); ok(Math.abs(wrapPi(f.hdg - Math.PI / 2)) < .1 && f.gs < 4, 'turns on the spot towards the mark');
  f = go({ speed: 40 }, 30, f => { f.aim = new T.Vector3(0, 0, 1); }); ok(Math.abs(wrapPi(f.hdg - Math.PI)) < .15 && Math.abs(f.pos.y - 300) < 40, 'banks round to the mark');
  f = go({ y: 400, speed: 40 }, 70, (f, t) => { if (t >= 2) f.eng.forEach(e => { e.fail = true; }); }); ok(f.onGround && whole(f), 'lands with dead engines from 400 m');
  if (s.eng.n > 1) { f = go({ speed: H.vy * KT }, 30, f => { f.eng[0].fail = true; }); ok(Math.abs(f.pos.y - 300) < 25, 'holds its height on one engine less'); }
  let at = null, far = 0; f = go({ speed: Math.min(50, H.vt * .8) }, 75, (f, t) => { f.hov = true; if (t > 60) { at ||= [f.pos.x, f.pos.z]; far = Math.max(far, Math.hypot(f.pos.x - at[0], f.pos.z - at[1])); } }); ok(f.gs < .5 && far < 3 && Math.abs(f.pos.y - 300) < 12, `hover mode stops it (${f.gs.toFixed(2)} m/s, moves ${far.toFixed(1)} m, ${(f.pos.y - 300).toFixed(0)} m)`);
  let v = 0, w = 0; f = go({}, 50, (f, t) => { f.hov = true; f.aim = new T.Vector3(Math.sin(f.hdg), 0, -Math.cos(f.hdg)); f.in.pitch = t < 12 ? -1 : 0; f.in.roll = t > 24 && t < 34 ? 1 : 0; if (t < 12) v = -f.vel.z; else if (t > 24 && t < 34) w = f.vel.x; }); ok(v > 7 && v < 12 && w > 4.5 && w < 8.5 && f.gs < .7 && Math.abs(f.pos.y - 300) < 12, `in hover mode ${v.toFixed(1)} m/s ahead, ${w.toFixed(1)} m/s to the side, then stops`);
  f = go({}, 4, null, { assist: false }); ok(Math.abs(f.pos.y - 300) < 8 && Math.abs(f.phi) < .2, 'without help it starts in balance');
  f = go({}, 8, (f, t) => { if (t === 2) breakProp(f, 1); }); ok(Math.abs(f.w[2]) > .8 || Math.abs(f.theta) > .5 || Math.abs(f.phi) > .5, H.two ? 'one rotor lost: out of control' : 'tail rotor lost: it spins');
  f = go({}, 6, (f, t) => { if (t === 2) { breakProp(f, 0); } }); ok(f.pos.y < 300 && (H.two || f.vs < -25), 'main rotor lost: it falls');
  console.log(`${notes.some(n => n.startsWith('FAIL')) ? 'FAIL' : 'ok  '} ${s.name || id}: ${notes.join('; ')}`);
}
if (bad) { console.log(`${bad} problems`); process.exit(1); } console.log('All helicopters passed');
