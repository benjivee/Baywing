// A flight on the real Earth: gets the place of departure ready, moves the chart along with the aircraft, keeps the sun, the
// clock, the compass and the weather right for where it is, and follows the route.
import * as T from 'three';
import { declination } from '../../vendor/geomagnetism/geomagnetism.js';
import { setMagvar } from '../instruments.js';
import { KT, FT, DEG, isa, wrapPi } from '../physics.js';
import { alt, spd, U } from '../units.js';
import { ownWeather, weatherOf, climate } from '../conditions.js';
import { goldenAt, Leg, near, mercX, mercY, RAD, place, wrap } from './geo.js';
import { codeOf, known } from './field.js';
import { DB } from './earth.js';
import { farEnds } from './field.js';
import { liveWeather } from './weather.js';
import { Perf, cruiseOf, meanWind } from './perf.js';
import { makeRoute, endsOf, rank, unplaced, near as span } from './plan.js';
import { Guide } from './guide.js';
import { inWorld } from './routeview.js';
import { check, checkEnd } from './compat.js';
import { weights, configOf } from '../loadout.js';
export { cruiseOf };
const { min, max, abs, hypot, sin, cos, atan2, PI, round, floor } = Math, clamp = (x, a, b) => min(b, max(a, x)), smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const hm = s => { s = max(0, round(s / 60)); return s >= 60 ? `${floor(s / 60)} h ${String(s % 60).padStart(2, '0')} min` : `${s} min`; };
export const clock = d => `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
const bare = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const short = a => { const n = a.name.replace(/ (International Airport|Airport|International|Airfield|Air Base)$/i, ''), c = typeof a.city === 'string' ? a.city.replace(/ *[(,/].*/, '') : ''; return a.type === 'L' && c && !bare(n).includes(bare(c)) && c.length < 16 ? `${c} ${n}` : n; };
// Climate by latitude, height of the year and season: rough averages, for weather that is not live
export function climeAt(lat, date, lon = 0) {
  const d = lat / RAD, o = wrap(lon) / RAD, a = abs(d), day = (date - Date.UTC(date.getUTCFullYear(), 0, 1)) / 864e5, on = (q, l, r, e) => smooth(l - e, l + e, q) * smooth(r + e, r - e, q), N = smooth(25, 42, d);
  // Warm seas west of Europe and North America, cold winters in the middle and east of the continents
  const eu = on(o, -30, 14, 12) * N, am = on(o, -110, -58, 8) * N, pac = on(o, -150, -119, 5) * N, asia = on(o, 40, 150, 14) * N, mean = 28 - .0078 * d * d + 4.5 * eu - 3.5 * am + 2 * pac - 2 * asia, amp = a * .23 * (d < 0 ? .5 : 1 - .42 * eu + .3 * am - .4 * pac + .35 * asia);
  const t = mean - cos((day - 20) / 365.25 * 2 * PI) * Math.sign(d || 1) * amp; return { dT: t - 15, snow: smooth(-1, -8, t), ice: smooth(1, -9, t) * .5 };
}
// The best runway of a list of ends: long enough for this aircraft and into the wind. dir: true direction the wind comes from (rad), n: scene heading of north
export function bestEnd(L, s, wind, dir, n = 0) { const need = clamp(s.v.ref ** 2 * .16 + 300, 500, 3000); let b = null, bs = -1e9; for (const e of L) { const q = min(1, (e.len || 0) / need) * 60 + min(8, (e.len || 0) / 500) + (e.soft && s.kind !== 'light' ? -25 : 0) + wind * cos(e.crs - n - dir) * 2; if (q > bs) { bs = q; b = e; } } return b; }

export const dist = v => `${(v * U.dist).toLocaleString('en', { maximumFractionDigits: v * U.dist < 20 ? 1 : 0 })} ${U.distU}`;
const dist2 = v => spd(v);
export class EarthFlight {
  // o: getters and functions of main.js
  constructor(o) { this.o = o; this.t = 0; this.sunT = 0; this.skyT = 0; this.i = 0; this.stops = []; this.legs = []; this.nav = null; this.lift = 0; this.on = false; }
  get w() { return this.o.world; }
  get P() { const p = this.o.prefs; return p.earth ||= {}; }
  // ---- The plan ----
  // Places of the trip: airports by their id, other places as [latitude, longitude] in degrees
  static place(air, q) { return Array.isArray(q) ? { id: `P${q[0].toFixed(3)},${q[1].toFixed(3)}`, name: q[2] || place(q[0] * RAD, q[1] * RAD), lat: q[0] * RAD, lon: q[1] * RAD, free: true, rw: [] } : air?.get(q) || null; }
  trip() { const A = this.o.air, P = this.P; return [P.from, ...(P.solo ? [] : [...(P.via || []), P.to])].map(q => q && EarthFlight.place(A, q)).filter(Boolean); }
  plan() { this.stops = this.trip(); this.passed = new Set(); this.i = 0; this.nav = null; this.route = this.guide = null; this.phase = 'climb'; this.rounds = this.laps = 0; this.landing = false; this.over = null; this.wrong = new Set(); this.told = new Set(); }
  // What the flight goes to now: the trip from the menu, or the runway of an automatic landing that was asked for on the way
  get T() { return this.over || (this.P.solo ? { via: [], to: '', land: '' } : this.P); }
  // The stops, the destination or the runway were changed: a new route from where the aircraft is now
  replan() { this.over = null; const A = this.w.air, P = this.T, last = this.last; this.wrong.clear(); this.told.clear(); this.rounds = this.laps = 0; this.w.ahead([A.get(this.P.from), P.to && !Array.isArray(P.to) ? A.get(P.to) : null]); if (this.landing) { const a = this.o.f.ap; this.landing = false; if (a.lat === 'APP') { a.lat = 'HDG'; a.loc = a.gs = a.flare = false; } } this.make(); if (!this.nav) this.follow = false; else if (last?.id !== this.last?.id) this.ask(); }

  // ---- The route: see plan.js ----
  perf(s = this.o.f.s, mass) { return new Perf(s, mass); }
  // Weather that is known for a place. Live weather is asked for once in a quarter of an hour, and only when it is switched on
  wxAt_(a) { const P = this.P, o = this.o; if (P.live) return this.far?.get(a.id)?.w || (this.on && o.f && a !== this.last ? this.live : null); return this.on && o.sky.w && this.w.live ? o.sky.w : weatherOf(o.prefs, this.crs0 || 0); }
  ask(a = this.last, then) { if (!this.P.live || !a) return; const M = this.far ||= new Map(), q = M.get(a.id), t = performance.now(); if (q && t - q.t < 9e5) return; const e = { t, w: q?.w || null }; M.set(a.id, e); liveWeather(a.lat, a.lon).then(w => { e.w = w; then?.(); }, () => { e.t = t - 8.4e5; }); }
  // ---- Does an airport suit the aircraft? See compat.js ----
  weight(s) { const p = this.o.prefs; return this.on && this.w.live && this.o.f?.s === s ? Math.ceil(this.o.f.mass / s.mass.max * 40) / 40 * s.mass.max : weights(s.id, configOf(s.id, p.cfg?.[s.id])).total; }
  // The state of the air and the runway at an airport: live weather where it is known, else the chosen weather on top of the usual climate
  air_(a) { const P = this.P, w = P.live ? this.far?.get(a.id)?.w : weatherOf(this.o.prefs, 0); if (P.live && w) return { dT: w.dT, wet: w.wet, ice: w.ice, qnh: w.qnh }; const c = climeAt(a.lat, this.day || new Date(), a.lon); return { dT: (w?.dT || 0) + c.dT, wet: Math.max(w?.wet || 0, c.ice > .1 ? .25 : 0), ice: w?.ice || 0 }; } // in winter runways are cleared: slippery like wet ones
  fitOf(s, role = 'from') { const p = this.o.prefs, P = this.P, d = this.day = this.w?.live && this.w.date || new Date(); return { mass: this.weight(s), role, cond: a => this.air_(a), stamp: P.live ? a => this.far?.get(a.id)?.w || 0 : null, tag: `${P.live ? 'live' : p.weather === 'own' ? JSON.stringify(p.wx) : p.weather}|${d.getUTCMonth()}.${d.getUTCDate() >> 3}` }; }
  suits(a, s, role) { return check(a, s, this.fitOf(s, role)); }
  // Runway ends of an airport from best to worst for an aircraft, with the wind on each. Ends that do not suit it come last (fit). wind: null when it is not known
  runways(a, S, want, role = 'to') { if (!a || a.free) return { L: [], wind: null }; const wx = this.wxAt_(a), wind = wx ? meanWind(wx, a.elev || 0, 10) : null, cond = this.air_(a), L = rank(endsOf(a, known), S, wind || [0, 0], want).map(q => ({ ...q, fit: checkEnd(q.e, a, S.s, { mass: S.mass, role, cond, wind: wind || [0, 0] }) })).sort((x, y) => y.fit.ok - x.fit.ok); return { L, wind }; }
  // The runway to land on: the one the pilot chose, else the best one that has no high ground in the way
  target(S, from) { const a = this.last, P = this.T; if (!a || a.free) return null; const { L } = this.runways(a, S, from ? span(from.lat, from.lon, a.lat, a.lon) > 3000 ? Math.atan2(sin(wrap(a.lon - from.lon)) * cos(a.lat), cos(from.lat) * sin(a.lat) - sin(from.lat) * cos(a.lat) * cos(wrap(a.lon - from.lon))) : from.trk : undefined), own = L.find(q => q.e.id === P.land && (q.fit.ok || this.over)), G = L.filter(q => q.fit.ok); this.own = !!own; return own || G.find(q => !this.wrong?.has(q.e.id)) || G[0] || null; }
  // For the menu: the route as it will be flown, for the aircraft that is chosen. The last one is kept until something changes
  preview(s = this.o.plane, share = .5) {
    const o = this.o, P = this.P, T_ = this.stops = this.trip(); if (T_.length < 2) return null; const wx0 = this.wxAt_(T_[0]), key = JSON.stringify([s.id, P.from, P.via, P.to, P.land, o.prefs.runway, share, o.prefs.weather, o.prefs.weather === 'own' && o.prefs.wx, P.live && [wx0?.wind, wx0?.dir, this.wxAt_(T_.at(-1))?.dir], T_[0].rwx?.length, T_.at(-1).rwx?.length]); if (this.pre?.key === key) return this.pre;
    const S = new Perf(s, s.mass.empty + s.mass.payload + s.mass.fuel * share), a = T_[0], r = { key, S, P: null }; this.pre = r; try { const { L } = this.runways(a, S, new Leg(a.lat, a.lon, T_[1].lat, T_[1].lon).start, 'from'), e = (L.find(q => q.e.id === o.prefs.runway && q.fit.ok) || L[0])?.e, land = this.target(S, T_.at(-2)), l = new Leg(a.lat, a.lon, T_[1].lat, T_[1].lon); r.start = e; r.land = land; r.P = makeRoute({ perf: S, from: e && !s.drop && !s.sea_ ? { end: e } : { lat: a.lat, lon: a.lon, trk: l.start, y: (a.elev || 0) + 1000, v: S.tas(S.speed('climb', 1000), 1000) }, stops: T_.slice(1, -1), to: T_.at(-1), land: s.gear.none ? null : land?.e || null, wx: wx0 }); } catch (e) { console.warn('Route', e); } return r;
  }
  // Extra length that a path over high ground is counted with, so that the other way round is taken when there is one
  rough(L, e) { const W = this.w; let c = 0; for (const [la, lo] of L) { const p = W.chart.xz(la, lo); if (hypot(p[0] - this.o.f.pos.x, p[1] - this.o.f.pos.z) > 1.5e5) continue; const h = W.height(p[0], p[1]) + 300 - Math.max(e.elev || 0, 0) - this.S.gateH; if (h > 0) c += 3000 + h * 30; } return c; }
  // Plans from where the aircraft is now. why: what made it necessary, for the message
  make(why = '', opt = {}) {
    const o = this.o, W = this.w, f = o.f, P = this.T, from0 = this.P.from, s = f.s, p = f.pos, g = this.g = [...W.ll(p.x, p.z)], n = W.chart.north(p.x, p.z), A = W.air; const places = [...(P.via || []).filter(q => !this.passed?.has(JSON.stringify(q))), P.to].filter(Boolean).map(q => EarthFlight.place(A, q)).filter(Boolean); this.made = this.t;
    if (!places.length || !P.to) { this.stops = []; this.route = this.guide = this.nav = null; this.paint = null; return false; } const here = { id: `here${this.made}`, name: 'Here', lat: g[0], lon: g[1], trk: f.track - n, free: true, rw: [] }, own = f.onGround ? this.startGeo() : null; this.stops = [own && A.get(from0) && own.ap === codeOf(A.get(from0)) ? A.get(from0) : here, ...places]; this.S = new Perf(s, f.mass); const land = this.target(this.S, places.length > 1 ? places.at(-2) : here); this.land_ = land;
    const close = !own && land && places.length < 2 && near(g[0], g[1], land.e.lat, land.e.lon) < 60000; // near the runway already: no climb first
    const from = own ? { end: own } : { lat: g[0], lon: g[1], trk: f.track - n, y: p.y, v: max(f.gs, this.S.ref * .8) }; let R; try { R = makeRoute({ perf: this.S, from, stops: places.slice(0, -1), to: places.at(-1), land: s.gear.none ? null : land?.e || null, wx: o.sky.w, rough: this.on && !own ? (L, e) => this.rough(L, e) : null, top: close ? max(p.y, land.e.elev + this.S.gateH + 250) : Infinity, ...opt }); } catch (e) { console.warn('Route', e); this.route = this.guide = this.nav = null; return false; }
    if (this.route && this.guide) { (this.behind ||= []).push(...this.trace()); if (this.behind.length > 900) this.behind = this.behind.filter((_, i) => i % 2); } this.route = R; this.guide = new Guide(R, this.S); this.wx0 = meanWind(o.sky.w, 0, 400); this.m0 = f.mass; this.i = 0; this.ilsOn = false; this.paint = null; this.warned = false; this.track(0); if (why) o.say(why, 5); return true;
  }
  // The runway that a take-off from here would use: the one the flight began on, or the best of the airport the aircraft stands on
  startGeo() { const o = this.o, W = this.w, id = o.startEnd?.id, g = this.g, a0 = W.air.get(this.P.from), q = a0 && near(g[0], g[1], a0.lat, a0.lon) < 9000 ? endsOf(a0, known).find(e => e.id === id) : null; if (q) return q; const a = W.air.near(g[0], g[1], 9000, a => endsOf(a, known).length)[0]?.[1]; return a ? this.runways(a, new Perf(o.f.s, o.f.mass), undefined, 'from').L[0]?.e || null : null; }
  // Pieces of the path that have been flown, for the map
  trace() { const R = this.route, out = []; for (const q of R.n) { if (q.d > this.guide.d) break; out.push([q.lat, q.lon]); } if (this.guide.d > 0) out.push(R.at(this.guide.d)); return out; }

  // Ways to begin that this aircraft can use here
  starts(s) { const a = s.heli && DB.air?.get(this.P.from); if (a?.pads && known(a).length) return ['pad', 'park', 'hangar', 'final', 'air', 'emer', 'cruise']; return s.drop ? (s.gear.none ? ['drop'] : ['drop', 'final']) : ['takeoff', ...(s.gear.none ? [] : ['park', 'hangar']), ...(s.sea ? ['water'] : []), 'final', 'air', 'emer', 'cruise', ...(s.limits.Mmo > 1.1 ? ['fast'] : [])]; }
  // In the menu: the airport of departure stands ready without its scenery
  home_() { const W = this.w, a = W.air?.get(this.P.from) || W.air?.get('CYYZ'); if (!a) return; this.on = false; this.plan(); if (W.moves !== this.home || near(W.chart.lat, W.chart.lon, a.lat, a.lon) > 1) { W.place(a.lat, a.lon); this.home = W.moves; } W.ahead([a, this.last]); const id = codeOf(a), L = W.ends.filter(e => e.ap === id); if (!L.length) { const e = W.nowhere(a); W.ends.unshift(e); W.data.airports[id] ||= { name: a.name, x: 0, z: 0, a }; L.push(e); } if (!L.some(e => e.id === this.o.prefs.runway)) this.o.prefs.runway = ''; W.map.first = (L.find(e => e.id === this.o.prefs.runway) || this.bestOf(L, a, this.o.plane)).id; W.map.name = 'Earth'; W.map.sea = null; this.clock(); }
  // The best end of a list from the scene for a take-off: long enough, into the wind, and in the direction of the route when there is little wind
  bestOf(L, a, s) { const S = new Perf(s, this.weight(s)), b = this.stops[1], q = this.runways(a, S, b ? new Leg(a.lat, a.lon, b.lat, b.lon).start : undefined, 'from').L; for (const r of q) { const e = L.find(k => k.id === r.e.id); if (e) return e; } return bestEnd(L, s, 0, 0); }
  get goal() { return this.stops[this.i + 1] || null; }
  get last() { return this.stops.length > 1 ? this.stops.at(-1) : null; }

  // ---- Before the start ----
  // Chart, runways, ground and weather for the place where the flight begins. say(share, text)
  async prepare(say, start) {
    const o = this.o, W = this.w, P = this.P, A = W.air, a = A.get(P.from) || A.get('CYYZ'), s = o.plane, S = W.store; P.from = a.id; this.on = true; this.plan(); W.live = false; W.vel = null; const alive = Symbol(); this.run = alive; const go = () => this.run === alive;
    say(.05, `Finding ${a.name}`); for (const f of W.fields.values()) f.keep = f.a === a; if (near(W.chart.lat, W.chart.lon, a.lat, a.lon) > 1 || W.moves !== this.home) { W.place(a.lat, a.lon); this.home = W.moves; } W.ahead([a, this.last]); W.route_ = () => this.line(); W.plan_ = () => this.scene(); W.setHourFor?.(); this.clock();
    let live = null; const wx = P.live ? liveWeather(a.lat, a.lon).then(w => { live = w; }, () => { this.noLive = true; }) : null; this.noLive = false;
    const f = W.field(a); f.keep = true; const t0 = performance.now(); W.prefetch(a.lat, a.lon); while (f.state === 'load' && go()) { S.tick(); say(.08 + .5 * min(1, (performance.now() - t0) / 9000), `Building ${a.name}`); await new Promise(r => setTimeout(r, 25)); } if (!go()) return null;
    if (wx) await Promise.race([wx, new Promise(r => setTimeout(r, 7000))]); this.live = live; if (live) (this.far ||= new Map()).set(a.id, { t: performance.now(), w: live }); if (P.live && !live) this.noLive = true; W.list(); W.map.clim = live ? {} : climeAt(a.lat, W.date, a.lon); W.map.name = `Earth, ${a.name}`; const w = live || weatherOf(o.prefs, 0), L = W.ends.filter(e => e.ap === f.id); this.key = f.id;
    if (L.length && !s.gear.none && !s.drop) { const { L: q } = this.runways(a, new Perf(s, this.weight(s)), undefined, 'from'), bad = new Set(q.filter(r => !r.fit.ok).map(r => r.e.id)), good = L.filter(e => !bad.has(e.id)); if (bad.has(o.prefs.runway)) o.prefs.runway = ''; L.splice(0, L.length, ...good); } // runways that do not suit the aircraft are not used
    if (!L.length) { const e = W.nowhere(a); W.ends.unshift(e); L.push(e); } const e0 = L.find(e => e.id === o.prefs.runway) || (L.some(e => e.none) ? L[0] : this.bestOf(L, a, s)) || bestEnd(L, s, w.wind || 0, (w.dir || 0) * DEG) || L[0]; W.map.first = e0.id; this.auto = e0.id !== o.prefs.runway; if (this.auto) o.prefs.runway = '';
    // Where flights in the air begin: beside the airport, already on the way when there is somewhere to go
    this.crs0 = e0.crs; const b0 = this.stops[1], leg = b0 && new Leg(a.lat, a.lon, b0.lat, b0.lon), crs = leg?.length > 3000 ? leg.start + W.chart.north(0, 0) : e0.crs, side = [a.lat, a.lon], p = W.chart.xz(...side), q = [p[0] + sin(crs) * 3000, p[1] - cos(crs) * 3000]; W.map.air = W.map.high = [q[0], q[1], crs / DEG]; W.map.drop = [e0.x - sin(e0.crs) * 42000, e0.z + cos(e0.crs) * 42000, e0.crs / DEG]; W.map.land = this.flat(e0); W.map.range = W.map.land;
    const ground = /^(takeoff|pad|park|hangar|water)$/.test(start), pad = start === 'pad' && W.padStand(f.id, s, e0), far = start === 'final' || start === 'emer' ? 9000 : 0, at = pad ? [pad.x, pad.z] : ground ? [e0.x, e0.z] : far ? [e0.x - sin(e0.crs) * far, e0.z + cos(e0.crs) * far] : start === 'drop' ? W.map.drop : q; W.map.sea = s.sea ? this.water(e0) : null;
    await this.settle(at, ground ? 12 : 700, e0.crs, go, k => say(.6 + .4 * k, 'Loading the ground around you'), ground ? 25000 : 14000); return go() ? e0 : null;
  }
  // Loads what can be seen from scene point p
  async settle(p, up, crs, go, say, most = 20000) {
    const W = this.w, c = this.cam ||= new T.PerspectiveCamera(70, 16 / 9, 1, 3e5), t0 = performance.now(), g = W.ll(...p); W.prefetch(g[0], g[1]); let calm = 0; while (go() && performance.now() - t0 < most) { const y = W.height(p[0], p[1]) + up; c.position.set(p[0], y, p[1]); c.rotation.set(-.06, -crs, 0, 'YXZ'); c.far = W.far(c); c.updateProjectionMatrix(); c.updateMatrixWorld(); W.warm = true; W.update(c, .02); calm = W.settled ? calm + 1 : 0; if (calm > 6 && performance.now() - t0 > 400) break; say?.(min(1, (performance.now() - t0) / 6000)); await new Promise(r => setTimeout(r, 16)); }
  }
  // Level open land for exercises, 8 to 15 km from the runway
  flat(e) { const W = this.w; let b = [e.x + sin(e.crs + 1) * 11000, e.z - cos(e.crs + 1) * 11000], bs = 1e9; for (let r = 9000; r < 16000; r += 2200) for (let a = 0; a < 6.2; a += .45) { const x = e.x + sin(a) * r, z = e.z - cos(a) * r; let lo = 1e9, hi = -1e9, wet = 0; for (const [i, j] of [[0, 0], [600, 0], [-600, 0], [0, 600], [0, -600]]) { const h = W.height(x + i, z + j); lo = min(lo, h); hi = max(hi, h); if (W.surface(x + i, z + j) === 'water') wet++; } const q = hi - lo + wet * 300 + r * .001; if (q < bs) { bs = q; b = [x, z]; } } return b.map(round); }
  // Open water for a seaplane
  water(e) { const W = this.w; for (let r = 300; r < 14000; r += 500) for (let a = 0; a < 6.2; a += .4) { const x = e.x + sin(a) * r, z = e.z - cos(a) * r; if (W.surface(x, z) !== 'water') continue; for (let h = 0; h < 3.1; h += .5) { let ok = true; for (let d = 0; d <= 1500 && ok; d += 150) for (const s of [-50, 0, 50]) if (W.surface(x + sin(h) * d + cos(h) * s, z - cos(h) * d + sin(h) * s) !== 'water') { ok = false; break; } if (ok) return { x, z, hdg: h }; } } return null; }
  // Date and time at the start: now, or the chosen hour of sun time there
  clock() { const o = this.o, W = this.w, P = this.P, a = W.air.get(P.from); if (P.now) W.date = new Date(); else if (o.prefs.golden) W.date = goldenAt(a.lat, a.lon); else W.setHour(+o.prefs.time, a.lon); this.sun(true); }
  sun(all) {  const W = this.w, sky = this.o.sky, p = this.on && this.o.f && all !== true ? this.o.f.pos : { x: 0, z: 0 }, was = (this.s0 ||= new T.Vector3()).copy(sky.sun); W.sunAt(p.x, p.z, sky.sun); const g = W.ll(p.x, p.z); sky.hour = W.hourAt(g[1]); if (all || was.distanceTo(this.sD ||= new T.Vector3(9, 9, 9)) > .004) { (this.sD ||= new T.Vector3()).copy(sky.sun); sky.lastAlt = -1; } }
  // Weather when the flight begins
  weather() { return climate(this.live || weatherOf(this.o.prefs, this.w.ends.find(e => e.id === this.w.map.first)?.crs || 0), this.w.map.clim); }

  // ---- During the flight ----
  begin() { const o = this.o, W = this.w; this.lift = 0; this.on = true; W.live = true; this.sun(true); this.compass(); this.i = 0; this.phase = 'climb'; this.nav = null; this.follow = false; this.landing = false; this.over = null; this.t = 0; this.behind = []; this.passed = new Set(); this.wrong = new Set(); this.told = new Set(); this.rounds = this.laps = 0; this.wxAt = [...W.ll(o.f.pos.x, o.f.pos.z)]; this.wxT = 0; this.raise(true); this.make(); this.ask(); o.training.id ? o.traffic.stop() : o.traffic.start(); }
  // The compass: scene heading of magnetic north
  compass() { const W = this.w, p = this.o.f.pos, g = this.g = [...W.ll(p.x, p.z)]; W.north = W.chart.north(p.x, p.z); this.decl = declination(g[0] / RAD, g[1] / RAD, p.y / 1000, W.date) * RAD; setMagvar(W.north + this.decl); }
  // Clouds lie above the ground, not above the sea
  raise(now) { const W = this.w, sky = this.o.sky, wx = this.o.wx, c = this.o.cam.position, h = max(0, W.height(this.o.f.pos.x, this.o.f.pos.z)), t = h > 150 ? h * .92 : 0; const L = now ? t : this.lift + clamp(t - this.lift, -4, 4), d = L - this.lift; if (abs(d) < .01) return; this.lift = L; const S = new Set([sky.w, wx.go?.a, wx.go?.b].filter(Boolean)); for (const w of S) { w.base += d; w.top += d; } void c; }
  step(dt) {
    const o = this.o, W = this.w, f = o.f, p = f.pos; W.date = new Date(W.date.getTime() + dt * 1000); W.vel = f.vel; this.t += dt; o.traffic.step(dt);
    const r = hypot(p.x, p.z); if (!o.training.id && !(o.combat.planes?.length > 1) && (r > 60000 && f.agl > 600 || r > 160000)) this.shift(p.x, p.z);
    if ((this.sunT -= dt) < 0) { this.sunT = 2; this.sun(); this.compass(); this.raise(); }
    if ((this.navT = (this.navT || 0) - dt) < 0) { const q = .25 - this.navT; this.navT = .25; this.track(q); if (this.follow) this.steer(); if ((this.revT = (this.revT || 0) - q) < 0) { this.revT = 1.5; this.review(); } }
    if ((this.wxT += dt) > 20) { this.wxT = 0; const g = this.g, d = near(g[0], g[1], ...this.wxAt); if (d > (this.live ? 1.4e5 : 3e5) && o.wx.kind === 'none' && !o.wx.go) { this.wxAt = [...g]; W.map.clim = this.live ? {} : climeAt(g[0], W.date, g[1]); if (this.live) liveWeather(g[0], g[1]).then(w => { if (this.on && W === this.w) { this.live = w; this.lift = 0; o.wx.to(w, 60, 'live'); this.raise(true); } }, () => {}); else { this.lift = 0; o.wx.to(weatherOf(o.prefs, 0), 90, o.prefs.weather); this.raise(true); } } }
  }
  // Everything in the scene moves by (-x, -z), and the ground with it, so that nothing is seen to move
  shift(x, z) {
    const o = this.o, W = this.w, f = o.f, v = q => { if (q) { q.x -= x; q.z -= z; } }, id = o.startEnd?.id, il = f.ap.ils; W.move(x, z); o.traffic.shift(x, z); o.ramp?.shift(x, z); this.home = -1; v(f.pos); v(o.cam.position); v(o.rig.fly); v(o.rig.imp?.c); v(o.rig.imp?.l); v(o.rig.weap?.p); o.cam.updateMatrixWorld();
    const smoke = S => { for (const q of S.L) v(q); for (const q of S.bits) v(q); }, trail = t => { for (const q of t.p) v(q.v); }; smoke(o.combat.smoke); if (o.fx.smoke !== o.combat.smoke) smoke(o.fx.smoke); o.fx.trails.forEach(trail); o.combat.trails.forEach(trail);
    const C = o.combat; for (const k of ['bullets', 'missiles', 'bombs', 'flares', 'fires']) for (const q of C[k]) { v(q.p); if (q.s?.position && q.s.position !== q.p) v(q.s.position); } for (const q of C.planes) if (q.f !== f) { v(q.f.pos); v(q.root?.position); } for (const q of C.targets) { v(q.c); v(q.root?.position); }
    const R = o.wreck; for (const d of R.P) v(d.o.position); for (const c of R.C) { v(c.p); } for (const q of R.S) v(q); for (const k in R.last) v(R.last[k]); o.taxi.set(null); o.service.clear(); o.env.slope.clear(); o.sky.shift(x, z); o.rep.shift(x, z); o.log.shift(x, z);
    const e = W.ends.find(q => q.id === id); if (e) o.startEnd = e; if (il) { const q = W.ends.find(k => k.id === il.id); if (q) Object.assign(il, { x: q.x, z: q.z, crs: q.crs, elev: q.elev, len: q.len }); else v(il); } this.shifts = (this.shifts || 0) + 1;
  }
  // Close to the destination time runs slower, so that the airport is there in time
  get near_() { const n = this.nav; return !!n && !!this.last && !this.last.free && n.all < 60000 && this.w.fields.get(codeOf(this.last))?.state !== 'on'; }
  // Where the aircraft is on its route
  track(dt = .25) {
    const o = this.o, f = o.f, W = this.w, p = f.pos, g = this.g = [...W.ll(p.x, p.z)], R = this.route, G = this.guide; if (!R) { this.nav = null; return; } G.update(f, g, W.chart.north(p.x, p.z), dt); const V = R.fix.filter(q => q.type === 'via'), passed = V.filter(q => q.d <= G.d + 1).length; if (passed > this.i && !f.onGround) { const b = this.stops[this.i + 1]; this.passed.add(JSON.stringify(b.free ? [b.lat / RAD, b.lon / RAD, b.name] : b.id)); for (const v of this.T.via || []) if (Array.isArray(v) && EarthFlight.place(W.air, v).id === b.id) this.passed.add(JSON.stringify(v)); this.i = passed; o.say(`${short(b)} is behind you. Next: ${short(this.goal)}.`, 6); }
    const nx = V[this.i], tn = R.val(G.d, 't'), taxi = f.onGround ? 900 : 0, d = (nx ? nx.d : R.length) - G.d, n = G.next; this.phase = G.phase;
    this.nav = { to: this.goal, d, all: R.length - G.d, brg: G.crs, xt: G.xt, crs: G.crs + G.north, eta: G.nav.t + taxi, etaNext: ((nx ? nx.t : R.time) - tn) * G.rate(f) + taxi, done: G.d, next: n, nextD: G.nav.d, nextT: G.nav.tn };
  }
  // Every second and a half: does the route still fit the flight? It is planned again only for a reason, and not again and again
  review() {
    const o = this.o, f = o.f, G = this.guide, R = this.route, S = this.S, W = this.w; if (!R || f.onGround || f.crashed || o.training.id) return; const a = f.ap, e = R.land, last = this.last, wait = this.t - (this.made || 0), left = G.left, k = R.kind(G.d), close = !!e && left < S.gate + S.steady, turns = !!e && left > S.gate + S.steady + 3 * R.R2 + 4000, calm = this.follow || abs(f.phi) < 14 * DEG;
    if (last && !last.free && left < 120000 && !W.fields.get(codeOf(last))) W.field(last).keep = true; if (left < 5e5) this.ask();
    if (this.landing) { if (!a.on || a.lat !== 'APP') this.landing = false; else { if (f.ra > 60 && !a.hov && !S.s.vtol) { const why = G.judge(f); this.sick = why ? (this.sick || 0) + 1 : 0; if (this.sick > 2) this.goAround(why); } return; } }
    // The runways once they are built: a runway with high ground before it is left out, unless the pilot chose it
    const F = last && W.fields.get(codeOf(last)); if (e && F?.state === 'on' && left < 70000 && !this.told.has('free ' + e.id)) { this.told.add('free ' + e.id); const q = W.ends.find(v => v.id === e.id); if (q && o.free(q) < 4500) { this.wrong.add(e.id); const t = !this.own && this.target(S); if (t && !this.wrong.has(t.e.id)) return this.make(`High ground before runway ${e.rwy}. The route now goes to runway ${t.e.rwy}.`); o.say(`High ground before runway ${e.rwy}. Fly the last part by hand.`, 7, true); } }
    if (!e && last && !last.free && !S.s.gear.none && F?.state === 'on' && endsOf(last, known).length) return this.make(`Runways of ${short(last)} found on the map. The approach is planned.`);
    // Wind: another runway when the one in the plan has become the wrong one, and new turns when the wind is a different one
    if (e && turns && wait > 20) { const w = this.runways(last, S).L, c = w.find(q => q.e.id === e.id), b = w.find(q => q.fit.ok && !this.wrong.has(q.e.id)); if (c && b && b.e.id !== c.e.id && b.q > c.q + 9 && (c.head < -1.5 || c.side)) { if (!this.own) return this.make(`The wind has changed. The route now goes to runway ${b.e.rwy}.`); if (c.tail && !this.told.has('tail')) { this.told.add('tail'); o.say(`Runway ${e.rwy} has ${dist2(-c.head)} of tailwind. Runway ${b.e.rwy} would be better.`, 7); } } const v = meanWind(o.sky.w, 0, 400); if (hypot(v[0] - this.wx0[0], v[1] - this.wx0[1]) > 5) return this.make(); }
    if (wait > 60 && e && left < 4e5 && turns && f.mass < this.m0 * .95) return this.make(); // lighter by now: slower and tighter
    if (G.off > (this.follow ? 5 : 12) && calm && wait > 15) return this.make(this.follow || close ? 'New route from here' : '');
    if (G.hot > 5 && wait > 20 && calm) return this.make(this.follow ? 'You are fast, so the route now has wider turns' : '');
    if (e && G.phase !== 'final' && k !== 'hold' && left < 2.5e5 && R.tod !== null && G.d > R.tod && f.pos.y - G.y > 350 + max(0, left - S.gate) * .008) { this.high = (this.high || 0) + 1; if (this.high > 5 && wait > 30) { this.high = 0; if (++this.laps > 2) { if (this.told.has('laps')) return; this.told.add('laps'); const on = this.follow; this.follow = false; if (on) { a.hdg = f.hdg; a.alt = max(f.pos.y, this.clear() + 100); o.syncAP(); } return o.say(`High ground or height keeps you above the approach to runway ${e.rwy}. ${on ? 'The autopilot now holds heading and height. ' : ''}Fly it by hand, or choose another runway or airport on the map (M).`, 9, true); } return this.make('You are too high for the planned descent. The route is longer now.'); } } else this.high = 0;
    if (!this.follow && e && left < S.gate * .75 && left > 1200 && f.vs < 0 && !this.warned && !a.on) { const why = G.judge(f); if (why && why !== 'too low') { this.warned = true; o.say(`This approach is ${why}. The 2 key flies a go-around.`, 7, true); } }
    if (!this.follow && e && left < 700 && f.ra > 150) { this.rounds = this.laps = 0; return this.make('New route from here for another approach'); }
  }
  // The approach is given up: straight ahead and up, then round for another one with room enough
  goAround(why = '') {
    const o = this.o, f = o.f, a = f.ap, e = this.route?.land; if (!e) return; this.landing = false; this.sick = 0; this.rounds++; a.loc = a.gs = a.flare = a.rollout = false; a.lat = 'HDG'; f.spoiler = f.spoilerArm = this.sb = false; const G = this.guide, on = abs(wrapPi(f.track - G.north - e.crs)) < 25 * DEG; const S = this.S, ok = this.make('', { missed: on ? max(G.left + 600, 1500) : max(f.gs * 8, 600), top: max(e.elev + S.gateH + 250, f.pos.y) }); if (!ok) return; if (!a.on) o.toggleAP(true); if (!a.on) return; this.follow = true; this.track(); this.steer(); o.syncAP(); o.say(`${why ? `The approach is ${why}. ` : ''}Going around for another approach${this.rounds > 2 ? '. If this one does not work out either, choose another runway on the map (M)' : ''}.`, 6, !!why); return true;
  }
  // The autopilot flies the route: along its arcs and lines, up and down its slopes and at the speed for each part (guide.js)
  steer() {
    const o = this.o, f = o.f, a = f.ap, G = this.guide; if (!a.on || a.lat !== 'HDG' || f.onGround) { this.follow = false; return; } if (!this.nav) { this.follow = false; return o.say('The route has no destination. Choose one on the map (M).', 5); }
    const r = G.steer(f, this.clear()); if (r === 'end') { this.follow = false; const g = this.last; return o.say(g.free ? `You are at ${g.name}. The autopilot holds the heading.` : f.s.gear.none ? `You are over ${short(g)}. This aircraft has no landing gear.` : `You are over ${short(g)}. No runway with a known position, so fly on by hand.`, 8, !g.free); }
    if (r?.bad) { if (f.s.glide || this.wrong.has(G.P.land.id)) { this.follow = false; return o.say(`The approach is ${r.bad}. Fly on by hand.`, 7, true); } return this.goAround(r.bad); } if (r === 'final') this.arrive(); else if (G.S.s.glide && G.P.land && G.left < 24000) { this.follow = false; o.say('A glider lands by hand, or with J when height and line are right.', 7); }
  }
  // Safe height over the ground ahead, along the path and not only straight on
  clear() { const f = this.o.f, W = this.w, G = this.guide, R = this.route; if ((this.clT = (this.clT || 0) - 1) > 0) return this.cl; this.clT = 8; let m = 0; for (let k = 0; k < 26; k++) { const d = G.d + k * max(400, f.gs * 4); if (R.land && d > R.length - this.S.gate - this.S.steady) break; const p = W.chart.xz(...R.at(d)); m = max(m, W.height(p[0], p[1])); } const near_ = R.land && G.left < 60000; return this.cl = m + (near_ ? 300 : f.s.kind === 'light' ? 450 : 750); }
  // On the centreline and at the glide path: the automatic landing takes over
  arrive() {
    const o = this.o, W = this.w, f = o.f, e = this.route.land, q = W.ends.find(k => k.id === e.id); if (!q) { this.follow = false; return o.say(`Runway ${e.rwy} is not there. Fly on by hand.`, 8, true); } if (o.free(q) <= 4500) { this.follow = false; return o.say(`High ground around ${short(this.last)}. Fly this approach by hand.`, 8, true); }
    f.ap.ils = o.ilsFrom(q); this.follow = false; f.ap.lat = 'HDG'; o.approach(true); this.landing = f.ap.on && f.ap.lat === 'APP'; this.sick = 0; return true;
  }
  // Another runway to land on. id: '' leaves the choice to the wind
  runway(id) { const P = this.T; P.land = id || ''; if (this.on && this.w.live) { this.told.clear(); this.wrong.clear(); this.rounds = this.laps = 0; const was = this.landing; if (was) { this.landing = false; const a = this.o.f.ap; a.lat = 'HDG'; a.loc = a.gs = a.flare = false; } const ok = this.make(); if (ok && was) this.follow = true; if (ok && this.route.land) this.o.say(`Runway ${this.route.land.rwy}: new route from here`, 4); } }
  // J: automatic landing on the runway that is set in the autopilot. The way there is planned like every other route
  land() {
    const o = this.o, f = o.f, a = f.ap, i = a.ils, A = this.w.air; if (f.onGround || f.s.gear.none || f.s.glide || !i || i.id === 'carrier' || a.on && a.lat === 'APP') { this.landing = false; return o.approach(true); } const F = [...this.w.fields.values()].find(q => q.id === i.id.split(' ')[0]), ap = F?.a || (this.last && codeOf(this.last) === i.id.split(' ')[0] ? this.last : codeOf(A.get(this.P.from) || {rw: []}) === i.id.split(' ')[0] ? A.get(this.P.from) : null), e = ap && endsOf(ap, known).find(q => q.id === i.id); if (!e) return o.approach(true);
    this.over = { to: ap.id, via: [], land: e.id }; this.w.ahead([A.get(this.P.from), ap]); this.told.clear(); this.wrong.clear(); this.rounds = this.laps = 0; 
    // Already lined up, as at the start on final approach: straight in, without another circuit
    const straight = i.valid && i.along > (f.s.heli ? 1600 : 3500) && i.along < 22000 && abs(i.loc) < 4 * DEG && abs(wrapPi(f.track - i.crs)) < 25 * DEG && i.gsd < .6 * DEG && i.gsd > -1.2 * DEG;
    if (!this.make('', straight ? { direct: true } : {})) return o.approach(true); if (!a.on) o.toggleAP(true); if (!a.on) return; a.lat = 'HDG';
    if (straight) { this.track(); if (this.arrive() && this.landing) return; }
    this.follow = true; this.track(); this.steer(); o.syncAP(); if (this.follow) o.say(`Flying you to runway ${e.rwy} for an automatic landing, ${dist(this.route.length)}`, 5);
  }
  toggle() { const o = this.o, f = o.f; if (this.landing && f.ap.on && f.ap.lat === 'APP') return this.goAround(); if (!this.nav) return o.say('Choose a destination first: M opens the map.', 5); if (this.follow) { this.follow = false; o.say('The autopilot holds the heading and height you have now.', 4); f.ap.hdg = f.hdg; f.ap.alt = f.pos.y; return o.syncAP(); } if (f.onGround || f.ra < 60) return o.say(f.onGround ? 'Take off first. Then the 2 key follows the route.' : 'Climb a little higher first. Then the 2 key follows the route.', 4); const G = this.guide; if (G.P.land && G.left < this.S.gate + 1500) { const why = G.judge(f); if (why) return this.goAround(why); } else if (G.off > 0) this.make(); if (!f.ap.on || f.ap.lat !== 'HDG') { f.ap.lat = 'HDG'; if (!f.ap.on) o.toggleAP(true); } if (!f.ap.on) return; this.laps = 0; this.told.delete('laps'); this.follow = true; this.steer(); this.follow && o.say(`Following the route to ${short(this.last)}`, 4); o.syncAP(); }
  // How far one can jump ahead on this leg, in metres: not past a stop, and not into the descent
  room() { const n = this.nav, f = this.o.f, R = this.route, H = f.s.heli; if (!n || f.onGround || f.agl < (H ? 200 : 1200) || this.o.training.id || this.o.combat.planes?.length > 1) return 0; const nx = R.fix.find(q => q.type === 'via' && q.d > n.done), stop = nx ? nx.d - (nx.over ? 0 : nx.R * abs(nx.turn) / 2) - (H ? 6000 : 30000) : H ? min(R.tod || R.length, R.length - 12000) - 4000 : min(R.tod || R.length, R.length - (R.land ? 60000 : 40000)) - 30000; return max(0, stop - n.done); }
  // Jumps ahead on the route: time passes and fuel burns as if it had been flown
  async skip(m, say) {
    const o = this.o, W = this.w, f = o.f, n = this.nav, d = min(m, this.room()); if (d < (f.s.heli ? 5000 : 20000)) return false; const v = max(f.s.heli ? 30 : 60, f.gs), t = d / v, c = cruiseOf(f.s), flow = o.flow() || c.kgs, burn = f.infiniteFuel ? 0 : flow * t; if (burn > f.fuel * .97) { o.say(`There is not enough fuel left for that: it needs about ${round(burn).toLocaleString('en')} kg.`, 6, true); return false; }
    const R = this.route, at = R.at(n.done + d), tc = R.crs(n.done + d); this.guide.d = n.done + d; f.fuel -= burn; o.burnt?.(); W.date = new Date(W.date.getTime() + t * 1000); o.log.t += t; o.log.way += d;
    const y = f.pos.y, x = f.pos.x, z = f.pos.z; W.place(at[0], at[1], wrap(tc - f.track)); this.home = -1; this.clearAll(x, z); f.pos.set(0, y, 0); if (il(f)) { const q = W.ends.find(k => k.id === f.ap.ils.id); if (q) Object.assign(f.ap.ils, { x: q.x, z: q.z, crs: q.crs }); } o.startEnd = W.ends.find(e => e.id === o.startEnd?.id) || o.startEnd;
    W.vel = f.vel; await this.settle([0, 0], max(50, y - W.height(0, 0)), f.track, () => true, say, 9000); const h = W.height(0, 0); { const lo = h + (f.s.heli ? 300 : 600); if (f.pos.y < lo) f.pos.y = lo; } f.ground = h; this.wxT = 1e3; this.wxAt = [0, 0]; this.sun(true); this.compass(); this.paint = null; this.track(); W.warm = true; o.rig.reset(f); if (this.follow) this.steer(); return true;
  }
  // After a jump nothing that was in the air before is still there
  clearAll(x, z) { const o = this.o; o.traffic.clear(); o.combat.smoke.clear(); o.fx.smoke.clear?.(); for (const t of [...o.fx.trails, ...o.combat.trails]) t.p.length = 0; for (const m of [...o.combat.missiles, ...o.combat.bombs]) m.t = 1e9; o.taxi.set(null); o.service.clear(); o.env.slope.clear(); o.rep.clear(); o.sky.shift(x, z); o.log.shift(x, z); }
  end() { this.o.traffic.stop(); this.on = false; this.follow = false; this.run = null; if (this.w.earth) this.w.live = false; }

  // ---- What the pilot sees ----
  // rows for the corner (short) or for the map (everything)
  info(all) {
    const f = this.o.f, g = this.g || [0, 0], n = this.nav, W = this.w, L = [], o = W.date, G = this.guide, R = this.route, S = this.S; if (all || !n) { L.push(['Position', place(g[0], g[1])]); L.push(['Time', `${clock(o)} UTC, sun time ${clock(new Date(o.getTime() + g[1] / RAD / 15 * 36e5))}`]); L.push(['Ground', alt(max(0, f.ground))]); }
    if (n) {
      const q = n.next, air = !f.onGround, mag = v => `${String((round(wrapPi(v - this.decl) / DEG) + 360) % 360 || 360).padStart(3, '0')}°`; L.push(['Next', q.name]); L.push(['', `${dist(n.nextD)}, ${hm(n.nextT)}`]); L.push(['Heading', mag(this.need())]); L.push(['Height', `${alt(this.landing || !air ? G.y : G.want ?? this.wantY())}${air && !this.follow && !this.landing ? this.wantY() - f.pos.y > 150 ? ', climb' : this.wantY() - f.pos.y < -150 ? ', descend' : '' : ''}`]); L.push(['Speed', spd(min(S.tas(G.speed(f.pos.y), f.pos.y), 1e4))]);
      if (R.tod && G.d < R.tod) L.push(['Descent in', `${dist(R.tod - G.d)}`]); if (all && this.i + 1 < this.stops.length - 1) L.push(['Next stop', `${n.to.iata || short(n.to)}, ${dist(n.d)}, ${hm(n.etaNext)}`]); L.push(['To', `${this.last.iata || short(this.last)}, ${dist(n.all)}`]); L.push(['Arrival', air ? `${hm(n.eta)}, ${clock(new Date(o.getTime() + n.eta * 1000))} UTC` : `about ${hm(n.eta)} of flying`]); if (R.land) L.push(['Runway', `${R.land.rwy}, ${mag(R.land.crs)}${R.land.src === 'map' ? ' (from map)' : ''}`]); if (all && abs(n.xt) > 500 && air) L.push(['Off the route', `${dist(abs(n.xt))} ${n.xt > 0 ? 'right' : 'left'}`]);
    } return L;
  }
  // Heading to fly now: the course of the path, a little towards it when beside it, corrected for the wind
  need() { const f = this.o.f, G = this.guide; if (f.onGround) return this.route.land || this.route.n.length ? this.route.crs(1) : f.hdg - G.north; return G.crs + clamp(-G.xt / max(1500, f.gs * 25), -.8, .8) + clamp(wrapPi(f.hdg - f.track), -.6, .6); }
  // Height to be at now
  wantY() { const G = this.guide; return /climb|takeoff|cruise/.test(G.phase) ? this.route.top : G.y; }
  // The next part of the route in the view. In the cockpit only what is above the panel, and not when the pilot switched it off
  draw(g, W, H, cam, view) { const G = this.guide, f = this.o.f; if (!G || !this.nav || this.P.hide || this.o.training.id || view === 'bomb') return; const p = this.S; inWorld(g, W, H, cam, this.scene(), { d: G.d, gs: max(f.gs, 40), next: G.next, left: G.left, gate: p.gate, bottom: view === 'cockpit' ? H * .56 : H * .9 }); }
  // Points of the route within a distance, for the displays
  line(far = 4e5) { return this.scene().seg.flatMap(q => q.p); }
  // The route around the aircraft in the scene: pieces { k: done, climb, route, down or final, p: points }, the marked places and the
  // runway. Worked out again when the chart moved, when a new route was made or when the aircraft has flown on
  scene() {
    const R = this.route, W = this.w, G = this.guide; if (!R || !G) return { seg: [], fix: [] }; const c = this.paint; if (c && c.m === W.moves && c.R === R && abs(c.d - G.d) < max(150, this.o.f.gs * 1.2)) return c; const C = W.chart, d0 = G.d, a = max(0, d0 - 1.2e5), b = min(R.length, d0 + 3.2e5), seg = [], at = (d, y) => { const g = R.at(d), p = C.xz(g[0], g[1]); return [p[0], p[1], y ?? R.val(d, 'y'), d]; }, cls = (q, d) => d <= d0 ? 'done' : q.p === 'final' || q.p === 'approach' ? 'final' : q.p === 'descent' ? 'down' : q.p === 'climb' || q.p === 'takeoff' ? 'climb' : 'route'; let cur = null; const put = (k, p) => { if (!cur || cur.k !== k) { const l = cur?.p.at(-1); seg.push(cur = { k, p: l ? [l] : [] }); } cur.p.push(p); };
    put(a < d0 ? 'done' : 'route', at(a)); for (let i = max(1, R.idx(a)); i < R.n.length; i++) { const q = R.n[i], o = R.n[i - 1]; if (q.d <= a) continue; if (o.d < d0 && q.d > d0) put('done', at(d0)); const m = Math.ceil((q.d - max(o.d, a)) / 9000); for (let j = 1; j <= m; j++) { const d = max(o.d, a) + (q.d - max(o.d, a)) * j / m; if (d > b) break; put(cls(q, d), at(d)); } if (q.d > b) break; }
    const fix = R.fix.filter(q => q.d > a && q.d < b).map(q => { const p = C.xz(q.lat, q.lon); return { x: p[0], z: p[1], y: q.y, name: q.name, type: q.type, d: q.d, on: q === G.next }; }); let run = null; const e = R.land; if (e && R.length - d0 < 2.5e5) { const p = C.xz(e.lat, e.lon), h = e.crs + C.north(p[0], p[1]); run = { x: p[0], z: p[1], crs: h, len: e.len, w: e.w || 30, elev: e.elev, rwy: e.rwy }; } return this.paint = { m: W.moves, R, d: d0, seg, fix, run };
  }
}
const il = f => f.ap.ils && f.ap.ils.id !== 'carrier';
void mercX; void mercY; void farEnds; void ownWeather; void isa; void KT; void FT; void unplaced;
