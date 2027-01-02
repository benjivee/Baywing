// Conditions the player chooses: weather set by hand, weather that changes during a flight, and emergencies to start in.
import { PRESETS, weatherFor } from './weather.js';
import { hitTank, cutControl, ignite, lower, loseSurface, modelOf } from './damage.js';
import { DEG, FT } from './physics.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), rnd = (a, b) => a + Math.random() * (b - a);

// ---- Weather by hand ----
// What the sliders hold: wind in m/s and degrees, visibility in km, cloud and rain in percent, cloud base in metres, temperature at sea level in °C
export const OWN = 'own', WX = {
  wind: ['Wind', 0, 25, 1], dir: ['Wind from', 0, 350, 10], turb: ['Turbulence', 0, 100, 5], cov: ['Clouds', 0, 100, 5], base: ['Cloud base', 200, 3000, 100], vis: ['Visibility', 1, 150, 1], rain: ['Rain', 0, 100, 5], snow: ['Snow', 0, 100, 5], temp: ['Temperature', -40, 45, 1] };
export const wxFrom = key => { const w = PRESETS[key] || PRESETS.few; return { wind: Math.round(w.wind), dir: Math.round(w.dir / 10) * 10 % 360, turb: Math.min(100, Math.round(w.turb / 1.7 * 20) * 5), cov: Math.round(w.cov * 20) * 5, base: Math.round(w.base / 100) * 100, vis: Math.round(w.vis), rain: Math.round(w.rain * 20) * 5, snow: Math.round((w.fall || 0) * 20) * 5, temp: 15 + w.dT }; };
export function ownWeather(o) {
  const q = {}; for (const k in WX) q[k] = clamp(+(o?.[k] ?? wxFrom('few')[k]) || 0, WX[k][1], WX[k][2]);
  // Below freezing, rain comes down as snow. Nothing falls without a cloud to fall from.
  let rain = q.rain / 100, fall = q.snow / 100; if (q.temp < 0) { fall = Math.max(fall, rain); rain = 0; } else if (q.temp > 5) { rain = Math.max(rain, fall); fall = 0; } const wetSky = Math.max(rain, fall), cov = Math.max(q.cov / 100 * .86, wetSky ? .7 + .14 * wetSky : 0), turb = q.turb / 100 * 1.7, fog = q.vis < 3 && !wetSky && q.wind < 5;
  return { ...PRESETS.clear, name: 'Your own weather', wind: q.wind, dir: q.dir, turb, cov, base: q.base, top: q.base + 500 + 1900 * cov + 1500 * rain, dens: 1 + .5 * wetSky, vis: q.vis, cirrus: .2, alto: cov > .6 ? .3 : 0, rain, fall, wet: Math.max(rain, q.temp > 0 && fall ? .5 : 0), snow: fall ? clamp(.4 + fall, 0, 1) : q.temp < -12 ? .8 : 0, ice: q.temp < 1 ? clamp(.15 - q.temp / 25 + (fall ? .3 : 0), 0, .85) : 0, dT: q.temp - 15, gust: clamp(turb * .22, 0, .4), lift: clamp((q.temp - 5) / 8, 0, 4) * (cov < .75 ? 1 : .3), bolt: 0, fog: fog ? .004 : 0, fogH: 90 };
}
export const weatherOf = (prefs, crs) => prefs.weather === OWN ? ownWeather(prefs.wx) : weatherFor(prefs.weather, crs);
export const weatherName = prefs => prefs.weather === OWN ? 'Your own weather' : PRESETS[prefs.weather].name;
// The climate of a map: snow that lies there all the time, and how much warmer or colder it is than usual
export const climate = (w, c) => { if (!c) return w; const dT = w.dT + (c.dT || 0), cold = 15 + dT < -1, fall = cold ? Math.max(w.fall || 0, w.rain) : w.fall || 0; return { ...w, dT, vis: w.vis * (c.vis || 1), snow: c.dry ? 0 : Math.max(w.snow, c.snow || 0, fall), ice: Math.max(w.ice, c.ice || 0), fall: c.dry ? 0 : fall, rain: cold ? 0 : w.rain * (c.dry ? .35 : 1), wet: cold ? Math.min(.25, w.wet) : w.wet * (c.dry ? .4 : 1), lift: w.lift * (c.lift ?? 1) }; };

// ---- Weather that changes ----
export const CHANGE = { none: 'Stays the same', worse: 'Gets worse', better: 'Clears up', mixed: 'Keeps changing' };
const BAD = ['few', 'broken', 'overcast', 'rain', 'storm'], GOOD = ['storm', 'rain', 'broken', 'few', 'clear'], ANY = ['clear', 'few', 'high', 'broken', 'overcast', 'rain', 'cross', 'hot', 'low'];
const mix = (a, b, k) => { const o = { ...a }; for (const n in b) { const x = a[n], y = b[n]; if (n === 'dir') { const d = ((y - x + 540) % 360) - 180; o.dir = (x + d * k + 360) % 360; } else if (typeof y === 'number') o[n] = (typeof x === 'number' ? x : 0) + (y - (typeof x === 'number' ? x : 0)) * k; else o[n] = k < .5 ? x : y; } o.bolt = k < .7 ? (a.bolt && k < .3 ? a.bolt : 0) : b.bolt || 0; return o; };
export class Weather {
  // set(w) puts weather in the sky; clim() gives the climate of the map in use
  constructor(sky, clim) { this.sky = sky; this.clim = clim; this.kind = 'none'; this.go = null; this.t = 0; }
  begin(w, key, kind) { this.w = w; this.key = key; this.kind = kind || 'none'; this.go = null; this.wait = 40; this.t = 0; }
  // Moves from the weather now to w within a number of seconds
  to(w, sec, key) { this.go = { a: this.sky.w, b: climate(w, this.clim()), t: 0, sec: Math.max(.1, sec) }; this.key = key; this.t = .5; }
  next() { const L = this.kind === 'worse' ? BAD : this.kind === 'better' ? GOOD : null; if (!L) return ANY.filter(k => k !== this.key)[Math.random() * (ANY.length - 1) | 0]; const i = L.indexOf(this.key); return i < 0 ? L[this.kind === 'worse' ? 2 : 3] : L[i + 1]; }
  // Returns the name of the weather that is on its way, once
  step(dt, crs = 0) {
    let word; if (this.kind !== 'none' && !this.go && (this.wait -= dt) < 0) { const k = this.next(); this.wait = rnd(60, 150); if (k) { this.to(weatherFor(k, crs), rnd(70, 130), k); word = PRESETS[k].name; } else this.kind = 'none'; }
    const g = this.go; if (!g) return word; g.t += dt; if ((this.t += dt) < .25 && g.t < g.sec) return word; this.t = 0; const k = clamp(g.t / g.sec, 0, 1), s = this.sky; s.w = mix(g.a, g.b, k * k * (3 - 2 * k)); if (Math.abs(s.w.vis - (this.vis ?? 0)) > s.w.vis * .06 || k === 1) { this.vis = s.w.vis; s.lastAlt = -1; } if (k === 1) { s.w = g.b; this.go = null; } return word;
  }
}

// ---- Emergencies ----
// Each one is a real fault in the damage model, so the usual warnings, the condition panel and the repair button all apply.
export const EMERGENCY = {
  engine: { name: 'Engine failure', text: s => s.heli && s.eng.n === 1 ? 'The engine has failed. Keep about 110 km/h while the air turns the rotor, pull the nose up near the ground, and set it down.' : s.heli ? 'One engine has failed. Keep some speed, because hovering takes more power than flying, and land.' : s.eng.n > 1 ? 'One engine has failed. Keep your speed up, hold the aircraft straight with the rudder and land.' : 'The engine has failed. Glide to the runway ahead and land without power.', run: f => { const n = f.eng.length > 1 ? (Math.random() * f.eng.length | 0) : 0; f.eng[n].fail = f.eng[n].broken = true; f.body.eng[n] = 0; } },
  all: { name: 'Every engine fails', ok: s => s.eng.n > 1, text: s => s.heli ? 'All engines have failed. Keep about 120 km/h while the air turns the rotor, pull the nose up near the ground, and set it down.' : 'All engines have failed. Glide to the runway ahead.', run: f => { f.eng.forEach((e, n) => { e.fail = e.broken = true; f.body.eng[n] = 0; }); } },
  fire: { name: 'Engine fire', ok: s => s.eng.type !== 'rocket', text: () => 'An engine is on fire. Shut it down with its number key, press the key left of 1 for the extinguisher, then land.', run: f => ignite(f, Math.random() * f.eng.length | 0, .45) },
  hyd: { name: 'Hydraulic failure', ok: s => modelOf(s).hyd > 0, text: () => 'Hydraulic pressure is leaking away. Controls, flaps and gear will soon barely move. Lower the gear now and land straight ahead.', run: f => { const S = f.body.sys; S.hydN = modelOf(f.s).hyd - 1; S.hyd = 1; S.hydLeak = .17; } },
  gear: { name: 'Landing gear stuck up', ok: s => !s.gear.fixed && !s.gear.none, text: () => 'The landing gear will not come down. Burn or carry on, then land on the belly as slowly as you can.', run: f => { f.body.sys.gearJam = true; f.gearPos = 0; f.gearDown = false; } },
  flap: { name: 'Flaps stuck up', ok: s => s.flaps.length > 1, text: () => 'The flaps are stuck up. Come in faster than usual and use the whole runway.', run: f => { f.body.sys.flapJam = true; f.flapPos = 0; } },
  fuel: { name: 'Fuel leak', ok: s => s.mass.fuel > 10, text: () => 'Fuel is running out through a hole in the tank. Land before it is gone.', run: f => { f.fuel = Math.min(f.fuel, f.s.mass.fuel * .12); hitTank(f, 'C', modelOf(f.s).cap.tankC * .7, 0); } },
  wing: { name: 'Damaged wing', ok: s => !s.heli, text: () => 'One wing is badly damaged. Keep it up with the stick, avoid hard turns and land fast.', run: f => { const q = Math.random() < .5 ? 'L' : 'R', c = modelOf(f.s).cap; lower(f, `w${q}1`, (c[`w${q}1`] || 60) * (f.s.kind === 'light' ? .35 : .6)); lower(f, `w${q}2`, (c[`w${q}2`] || 40) * (f.s.kind === 'light' ? .45 : .75)); } },
  tail: { name: 'Elevator hit', text: s => s.heli ? 'The stick only answers in part when you push or pull. Make small moves and land.' : 'The elevator only answers in part. Use the throttle to climb and descend, and make small moves.', run: f => { const S = f.body.sys; S.cut.e = .35; } },
  rudder: { name: 'Rudder lost', ok: s => modelOf(s).has.has('rud'), text: () => 'The rudder is gone. Turn with bank alone and land on a runway without crosswind.', run: f => loseSurface(f, 'rud', true) },
};
export const emergenciesFor = s => Object.keys(EMERGENCY).filter(k => !EMERGENCY[k].ok || EMERGENCY[k].ok(s));
export const emergencyOf = (prefs, s) => { const L = emergenciesFor(s); return L.includes(prefs.emer) ? prefs.emer : L[0]; };
export function fault(f, k) { f.body.sys.on = true; EMERGENCY[k].run(f); }
// How far out and how high an emergency begins, so that the runway can be reached: without power that depends on how well the aircraft glides
export function emergencyPlace(s, k) { const dead = k === 'all' || k === 'engine' && s.eng.n === 1; if (s.heli) return { d: dead ? 1400 : 2500, h: dead ? 600 : 300, dead }; const ld = s.row?.ld || (s.kind === 'light' ? 9 : s.kind === 'airliner' ? 16 : 9), H = dead ? clamp(9000 / (ld * .5), 900, 2600) : s.kind === 'light' ? 500 : 900; return { d: s.kind === 'light' ? 6000 : 11000, h: Math.min(H * (s.kind === 'light' ? .75 : 1.1), s.limits.ceiling * FT * .6), dead }; }
