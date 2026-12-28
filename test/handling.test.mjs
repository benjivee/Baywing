// Checks that aircraft behave differently for physical reasons: sustained turns, zoom and energy, stalls and spins,
// engine failure, hot days, wet and icy runways, damage and overstress.
// Usage: node test/handling.test.mjs [section ...]   sections: turn stall systems
import { FLEET } from '../js/fleet.js'; import { Flight, KT, FT, DEG, G, isa, wrapPi } from '../js/physics.js';
const base = { height: () => 0, surface: () => 'runway', wind: () => [0, 0, 0], turb: 0 }, dt = 1 / 240, clamp = (x, a, b) => Math.min(b, Math.max(a, x)); let bad = 0;
const want = process.argv.slice(2), on = k => !want.length || want.includes(k), ok = (c, m) => { if (!c) bad++; console.log(`  ${c ? 'ok  ' : 'FAIL'} ${m}`); };
const mk = (id, y, v, o = {}, env = base) => { const s = FLEET[id], f = new Flight(s, env, { assist: true, fuel: .5, infiniteFuel: true, ...o }); f.gearDown = !!s.gear.fixed; f.flap = 0; f.place({ x: 0, z: 0, y, hdg: 0, speed: v }); return f; };
const run = (f, T, cb) => { for (let t = 0; t < T; t += dt) { f.step(dt); if (cb && cb(t)) return t; if (f.crashed) return -1; } return T; };

// Best level turn: bank and pull are set so that speed and height both hold. Solved from the same force model the game flies.
function sustained(id, y = 300, ab = true) {
  const s = FLEET[id], at = isa(y); let best = { t: 1e9 };
  for (let v = 60; v < 330; v += 4) {
    const f = mk(id, y, v); f.in.throttle = ab ? 1 : .85; let lo = 1, hi = s.limits.nz[1];
    const M = v / at.a, qS = .5 * at.rho * v * v * s.S, T = f.maxDry(at, M) * (ab && s.eng.ab ? s.eng.ab / s.eng.mil * (1 + .12 * M) : 1);
    for (let k = 0; k < 18; k++) { const n = (lo + hi) / 2, CL = n * f.mass * G / qS; let a = 0; for (let j = 0; j < 12; j++) a = clamp(a - (f.attached(a, 0) - CL) / (s.aero.CLa + 2 * (s.aero.Kv || 0) * Math.abs(a)), 0, 1);
      const jet = s.kind === 'fighter' && s.eng.type !== 'prop', ki = s.aero.K * CL * CL, cd = s.aero.CD0 + ki + Math.max(0, CL * Math.tan(a) - ki) * (jet ? .5 : .12) * clamp((a / s.aero.aStall - .4) / .55, 0, 1) ** 2; const good = cd * qS < T * Math.cos(a) && a < s.aero.aStall * .92; if (good) lo = n; else hi = n; }
    if (lo > 1.05) { const t = 2 * Math.PI * v / (G * Math.sqrt(lo * lo - 1)); if (t < best.t) best = { t, v, n: lo }; }
  } return best;
}
if (on('turn')) {
  console.log('Sustained turn near sea level, seconds for a full circle (commonly quoted figures in brackets)');
  const Q = { a6m: [13.5, 18], spit: [16, 20.5], hurri: [16.5, 21], bf109: [18.5, 23], fw190: [20, 25], p51: [19.5, 25], f16: [16, 21], f15: [16, 23], mig29: [15.5, 21], su35: [14, 21], ef2k: [13.5, 20], raf: [14, 20], f18: [17, 24], f22: [12.5, 19], m2000: [18, 27], a10: [21, 33], su25: [21, 36], f14: [16, 25] }, T = {};
  for (const id in Q) { const b = sustained(id); T[id] = b.t; ok(b.t > Q[id][0] && b.t < Q[id][1], `${id.padEnd(6)} ${b.t.toFixed(1)} s at ${(b.v / KT) | 0} kt, ${b.n.toFixed(1)} g  (${Q[id].join('-')})`); }
  ok(T.a6m < T.spit && T.spit < T.bf109 && T.bf109 < T.p51, 'order: Zero, Spitfire, Bf 109, P-51');
}
if (on('climb')) for (const id of ['a6m', 'spit', 'bf109', 'fw190', 'p51', 'hurri', 'f15', 'f16', 'c172', 'sr22', 'b738', 'a10']) { const s = FLEET[id], f = mk(id, 300, s.v.climb * KT); const at = isa(300); let m = 0; for (let v = 30; v < 330; v += 3) { const qS = .5 * at.rho * v * v * s.S, CL = f.mass * G / qS; if (CL > 1.3) continue; const T = f.maxDry(at, v / at.a) * (s.eng.ab ? s.eng.ab / s.eng.mil : 1); m = Math.max(m, (T - (s.aero.CD0 + s.aero.K * CL * CL) * qS) * v / (f.mass * G)); } console.log(id, 'climb', m.toFixed(1), 'm/s'); }
if (on('stall')) {
  console.log('Stall with the nose held up and no correction for six seconds: how far does a wing drop, and does letting go recover?');
  const R = {}; for (const id of ['pa28', 'c172', 'spit', 'hurri', 'p51', 'fw190', 'b17', 'b738']) { let mx = 0, spun = 0, rec = 0, lost = 0; const N = 6; for (let n = 0; n < N; n++) { const s = FLEET[id], f = mk(id, 3500, (s.v.ref + 15) * KT, { assist: false }); f.in.throttle = 0; run(f, 90, t => { f.in.pitch = Math.min(1, t * .04); if (f.sep < .5) f.in.roll = clamp(-f.phi * 2, -1, 1); return f.sep > .5; }); f.in.roll = 0; let b = 0; run(f, 6, () => { b = Math.max(b, Math.abs(f.phi)); if (Math.abs(f.phi) > 1.2) spun++; }); mx += b / N / DEG; const y = f.pos.y; f.in.pitch = -.15; const t = run(f, 20, () => { if (f.sep < .2) { f.in.pitch = 0; f.in.roll = clamp(-f.phi * 1.5 - f.w[0], -1, 1); f.in.throttle = .7; } f.in.yaw = clamp(-f.w[2] * 2, -1, 1); return f.sep < .1 && Math.abs(f.phi) < .3 && f.vs > -4; }); if (t < 20 && t > 0) rec++; lost += (y - f.pos.y) / N; } R[id] = mx; ok(rec >= 5, `${id.padEnd(6)} wing drop ${mx.toFixed(0)} deg, recovered ${rec}/6, ${lost | 0} m lost`); }
  ok(R.pa28 < R.p51 && R.spit < R.fw190, 'docile types drop a wing less than the Mustang and the Fw 190');
}
if (on('systems')) {
  console.log('Engine failure, weather, damage and overstress');
  for (const id of ['b738', 'dc3', 'moss', 'a10']) { const s = FLEET[id], f = mk(id, 1500, s.v.climb * KT, { assist: false }); f.in.throttle = .85; run(f, 3); f.eng[0].fail = true; f.trim += 0; run(f, 4, () => { f.in.roll = clamp(-f.phi * 2, -1, 1); }); const h = wrapPi(f.hdg) / DEG; ok(Math.abs(f.beta) > .8 * DEG || Math.abs(h) > 1.5, `${id}: engine 1 out, nose swings ${h.toFixed(1)} deg, sideslip ${(f.beta / DEG).toFixed(1)} deg`); }
  const roll = (id, env) => { const s = FLEET[id], f = new Flight(s, { ...base, ...env }, { assist: true, fuel: .5 }); f.flap = s.toFlap; f.place({ x: 0, z: 0, hdg: 0, ground: true }); f.park = false; f.in.throttle = 1; run(f, 90, () => { f.in.pitch = f.ias > f.vRot * KT ? .45 : 0; return f.ra > 11; }); return -f.pos.z; };
  for (const id of ['c172', 'b738']) { const a = roll(id, {}), b = roll(id, { dT: 25 }), c = roll(id, { wind: () => [0, 0, 8] }); ok(b > a * 1.08 && c < a * .9, `${id}: takeoff ${a | 0} m, 25 degrees warmer ${b | 0} m, 16 kt headwind ${c | 0} m`); }
  const stop = env => { const f = new Flight(FLEET.b738, { ...base, ...env }, { assist: true }); f.flap = 3; f.place({ x: 0, z: 0, hdg: 0, ground: true }); f.park = false; f.vel.z = -70; f.in.brake = 1; f.spoiler = true; run(f, 120, () => f.gs < 2); return -f.pos.z; };
  { const a = stop({}), b = stop({ wet: 1 }), c = stop({ wet: .4, ice: 1 }); ok(b > a * 1.25 && c > b * 1.2, `737 stops from 136 kt in ${a | 0} m dry, ${b | 0} m wet, ${c | 0} m on snow and ice`); }
  { const f = mk('p51', 2000, 150, { assist: false }); f.dmg = { wl: .6, wr: 1, eng: 1, drag: .01, tail: 1 }; run(f, 2); ok(f.phi < -.15, `lost 40% of the left wing's lift: rolls ${(f.phi / DEG).toFixed(0)} deg in 2 s`); }
  { const f = mk('c172', 1500, 60, { assist: false }); f.flap = 3; f.flapPos = 3; f.place({ x: 0, z: 0, y: 1500, hdg: 0, speed: 66 }); let e = false; run(f, 5, () => { e ||= f.events.includes('flapoff'); }); ok(e, 'Cessna 172: flaps tear off far above their limit speed'); }
  { let br = 0; const f = mk('p51', 1500, 210, { assist: false }); f.s.stiff && 0; run(f, 3, () => { f.nzF = 13; br ||= f.torn; }); ok(br, 'P-51: wing fails past 1.5 times its limit load'); }
  { const f = mk('hurri', 2000, 110, { assist: false }), g = mk('bf109', 2000, 110, { assist: false }); const lo = h => { let t = 1e9; h.in.throttle = 1; run(h, 2.5, () => { h.in.pitch = -.8; t = Math.min(t, h.thr); }); return t; }; const a = lo(f), b = lo(g); ok(a < b * .5, `negative g: Hurricane thrust falls to ${a | 0} N, Bf 109 keeps ${b | 0} N`); }
  { const s = FLEET.p51, r = v => { const f = mk('p51', 1000, v, { assist: false }); f.in.roll = 1; let p = 0; run(f, 1.4, () => { p = Math.max(p, f.w[0]); }); return p / DEG; }; const a = r(75), b = r(130), c = r(205); ok(b > a * 1.15 && c < b * .9, `P-51 roll rate: ${a | 0} deg/s at 146 kt, ${b | 0} at 253, ${c | 0} at 398 (stick gets heavy)`); }
}
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
