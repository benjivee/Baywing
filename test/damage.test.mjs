// Damage, flown by the physics alone: node test/damage.test.mjs [part/parts]
// Every aircraft is hit, set on fire, torn and overstressed. Each kind of damage has to change how the aircraft flies.
import { FLEET } from '../js/fleet.js'; import { Flight, KT, DEG } from '../js/physics.js'; import { modelOf, strike, shrapnel, lower, ignite, extinguish, loseSurface, cutControl, alerts, health, beaten, hpOf, snap, unsnap } from '../js/damage.js'; import { breakWing, breakEngine } from '../js/contact.js';
const dt = 1 / 240, [n, of] = (process.argv[2] || '1/1').split('/').map(Number), calm = { height: () => 0, surface: () => 'runway', wind: () => [0, 0, 0], turb: 0 };
let bad = 0, done = 0; const ok = (t, c, d = '') => { done++; if (!c) { bad++; console.log(`FAIL ${t} ${d}`); } };
// The same dice every run
let seed = 7; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
export function fly(id, act, o = {}) {
  const s = FLEET[id], f = new Flight(s, calm, { assist: o.assist ?? true, fuel: o.fuel ?? .6 }); f.gearDown = false; f.place({ x: 0, z: 0, y: o.y || 3000, hdg: 0, speed: o.v || Math.max(f.vRef * KT * (o.kv || 1.7), 45), throttle: o.thr ?? .7 }); const R = { f, s, bank: 0, roll: 0, nz: 0, ev: [] };
  for (let t = 0; t < 1; t += dt) f.step(dt); act?.(f); const w0 = f.w[0] || 0; for (let t = 0; t < (o.T || 6); t += dt) { o.each?.(f, t); f.step(dt); R.ev.push(...f.events.splice(0)); if (Math.abs(f.phi) > R.bank) R.bank = Math.abs(f.phi); if (f.crashed) break; } R.bad = ![...f.pos.toArray(), ...f.vel.toArray(), ...Object.values(f.body.hp), ...f.eng.flatMap(e => [e.n1, e.temp])].every(Number.isFinite); R.thr = f.thr; return R;
}
const ids = Object.keys(FLEET), cap = (f, id) => modelOf(f.s).cap[id];
for (const id of ids.filter((_, i) => i % of === n - 1)) {
  const s = FLEET[id], M = modelOf(s), motor = !s.eng.none && s.eng.n > 0;
  ok(`${id} has a sound model`, [...M.has].every(k => M.cap[k] > 0 && M.at[k]?.every(Number.isFinite)));
  const base = fly(id, null, { T: 4 }); ok(`${id} is healthy untouched`, !base.f.body.sys.on && !alerts(base.f).length && Object.values(health(base.f)).every(v => v > .99), JSON.stringify(health(base.f)));
  // every part can be hit, gets worse and stays finite
  const f = new Flight(s, calm, { assist: true, fuel: .6 }); f.place({ x: 0, z: 0, y: 3000, hdg: 0, speed: 150, throttle: .6 }); for (const k of M.has) { const a = hpOf(f, k); lower(f, k, M.cap[k] * .3); if (!f.body.lost.has(k)) ok(`${id} ${k} loses strength`, hpOf(f, k) < a, `${a} ${hpOf(f, k)}`); }
  const shot = fly(id, f => { for (let i = 0; i < 12; i++) strike(f, [...M.has][i * 5 % M.has.size], M.cap.fuse * .12); shrapnel(f, ...M.at.wR1, M.cap.fuse * .5, 6); }, { T: 5 }); ok(`${id} stays finite when shot up`, !shot.bad); ok(`${id} shows a warning when shot up`, alerts(shot.f).length > 0 || beaten(shot.f));
  // a lost wing rolls the aircraft, much more than flying whole
  const wing = fly(id, f => breakWing(f, 1, .3), { T: 6 }); ok(`${id} rolls without a wing`, s.heli || wing.bank > Math.max(.5, base.bank + .4), `${(wing.bank / DEG).toFixed(0)} deg`); ok(`${id} stays finite without a wing`, !wing.bad);
  if (motor) { const dead = fly(id, f => f.eng.forEach((_, i) => breakEngine(f, i, false)), { T: 6 }); ok(`${id} has no thrust with dead engines`, dead.thr <= Math.max(1, base.thr * .02), `${dead.thr.toFixed(0)} of ${base.thr.toFixed(0)}`);
    if (s.eng.n > 1) { const one = fly(id, f => breakEngine(f, 0, false), { T: 6 }); ok(`${id} keeps flying on the other engines`, (s.heli || one.thr > base.thr * .25) && !one.f.crashed, `${one.thr.toFixed(0)} of ${base.thr.toFixed(0)}`); }
    const burn = fly(id, f => ignite(f, 0, .6), { T: 5 }); ok(`${id} engine fire burns or goes out`, !burn.bad && (burn.ev.length > 0 || burn.f.eng[0].fire > 0 || M.cool === 'electric')); }
  // saved and restored for the replay
  const S = snap(shot.f), g = new Flight(s, calm, {}); unsnap(g, S); ok(`${id} damage survives a replay`, g.eng.every((e, i) => e.fire === shot.f.eng[i].fire && e.oilLeak === shot.f.eng[i].oilLeak && g.body.eng[i] === shot.f.body.eng[i]) && 'LCR'.split('').every(k => g.body.sys.leak[k] === shot.f.body.sys.leak[k]) && ['ailL', 'ailR'].every(k => Math.abs(hpOf(g, k) - hpOf(shot.f, k)) < .02));
  shot.f.repair(); ok(`${id} repair restores everything`, [...M.has].every(k => hpOf(shot.f, k) === 1) && !shot.f.body.lost.size && !alerts(shot.f).length, alerts(shot.f).map(a => a.t).join());
}
if (n === 1) {
  const all = fly('b738', f => { f.in.throttle = 1; }, { T: 25 }), hot = fly('b738', f => { lower(f, 'eng0', cap(f, 'eng0') * .6); f.in.throttle = 1; }, { T: 25 }); ok('a hurt engine gives less thrust', hot.thr < all.thr * .9, `${hot.thr} ${all.thr}`);
  const cool = fly('p51', f => { f.eng[0].coolLeak = .6; f.body.sys.on = true; }, { T: 150 }); ok('a coolant leak overheats the engine', cool.f.eng[0].temp > 1 || cool.f.eng[0].fail || cool.f.body.eng[0] < .9, cool.f.eng[0].temp);
  const oil = fly('fw190', f => { f.eng[0].oilLeak = .8; f.body.sys.on = true; }, { T: 200 }); ok('an oil leak ruins the engine', oil.f.body.eng[0] < .8 || oil.f.eng[0].fail, oil.f.body.eng[0]);
  const leak = fly('b738', f => { f.body.sys.leak.L = 1; f.body.sys.on = true; }, { T: 60 }), full = fly('b738', null, { T: 60 }); ok('a holed tank loses fuel', leak.f.fuel < full.f.fuel * .99, `${leak.f.fuel.toFixed(0)} ${full.f.fuel.toFixed(0)}`);
  const pull = { T: 12, kv: 2.6, thr: 1, each: f => { f.in.pitch = 1; } }; for (const id of ['spit', 'c172', 'b744']) { const w = fly(id, null, pull), h = fly(id, f => lower(f, 'wR0', cap(f, 'wR0') * .85), pull); ok(`${id} whole wing holds in a pull`, !w.f.body.lost.has('wingR'), w.f.body.log); ok(`${id} shot wing breaks in the same pull`, h.f.body.lost.has('wingR'), h.f.body.log); }
  const roll = o => { const r = fly('b738', o, { T: 2.5, each: f => { f.in.roll = 1; } }); return Math.abs(r.f.phi); }, r0 = roll(), r1 = roll(f => { loseSurface(f, 'ailL'); loseSurface(f, 'ailR'); }), r2 = roll(f => { for (let i = 0; i < 4; i++) cutControl(f, 'a', 'cut'); }); ok('no ailerons means little roll', r1 < r0 * .6, `${r1.toFixed(2)} ${r0.toFixed(2)}`); ok('cut aileron controls mean little roll', r2 < r0 * .5, `${r2.toFixed(2)} ${r0.toFixed(2)}`);
  const hyd = fly('f16', f => { f.body.sys.hydLeak = 1; f.body.sys.on = true; }, { T: 60 }); ok('a jet warns about lost hydraulics', alerts(hyd.f).some(a => /HYDR|CONTROL/.test(a.t)), alerts(hyd.f).map(a => a.t));
  let out = 0; for (let i = 0; i < 12; i++) { const r = fly('b738', f => { ignite(f, 0, .3); extinguish(f); }, { T: 6 }); if (!r.f.eng[0].fire) out++; } ok('extinguishers usually work on airliners', out >= 6, out);
  const w = id => modelOf(FLEET[id]).cap, t = (a, b, k) => ok(`${a} is tougher than ${b}`, w(a)[k] > w(b)[k], `${w(a)[k]} ${w(b)[k]}`); t('a10', 'f16', 'wL0'); t('a10', 'c172', 'wL0'); t('b17', 'a6m', 'wL0'); t('fw190', 'a6m', 'wL0'); t('b738', 'c172', 'fuse');
  ok('aircraft do not share values', new Set(ids.map(i => ['wL0', 'fuse', 'tankC'].map(k => w(i)[k]?.toFixed(2)).join())).size > 85);
}
console.log(`${done - bad} of ${done} damage checks passed`); if (bad) process.exit(1);
