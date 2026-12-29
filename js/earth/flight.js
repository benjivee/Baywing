// A flight on the real Earth: gets the place of departure ready, moves the chart along with the aircraft, keeps the sun, the
// clock, the compass and the weather right for where it is, and follows the route.
import * as T from 'three';
import { declination } from '../../vendor/geomagnetism/geomagnetism.js';
import { setMagvar } from '../instruments.js';
import { CRUISE } from '../fleet.js';
import { KT, FT, DEG, isa, wrapPi } from '../physics.js';
import { alt, U } from '../units.js';
import { ownWeather, weatherOf, climate } from '../conditions.js';
import { Leg, near, bearing, mercX, mercY, RAD, place, wrap } from './geo.js';
import { codeOf, known } from './field.js';
import { farEnds } from './field.js';
import { liveWeather } from './weather.js';
const { min, max, abs, hypot, sin, cos, atan2, PI, round, floor } = Math, clamp = (x, a, b) => min(b, max(a, x)), smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const hm = s => { s = max(0, round(s / 60)); return s >= 60 ? `${floor(s / 60)} h ${String(s % 60).padStart(2, '0')} min` : `${s} min`; };
export const clock = d => `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
const bare = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const short = a => { const n = a.name.replace(/ (International Airport|Airport|International|Airfield|Air Base)$/i, ''), c = typeof a.city === 'string' ? a.city.replace(/ *[(,/].*/, '') : ''; return a.type === 'L' && c && !bare(n).includes(bare(c)) && c.length < 16 ? `${c} ${n}` : n; };
// Normal cruise of an aircraft: height, true speed, fuel per second and about how far it gets (with a reserve of a tenth)
export function cruiseOf(s, dry = 1) { const c = CRUISE[s.id], y = (c ? c[0] : min(36000, s.limits.ceiling * .75)) * FT, a = isa(y).a, v = c ? c[1] < 5 ? c[1] * a : c[1] * KT : (s.eng.type === 'prop' ? s.v.climb * 1.4 * KT : .8 * a), kgs = c?.[2] ? c[2] / 3600 : 0; return { y, v, kgs, range: kgs ? s.mass.fuel * dry * .9 / kgs * v : 0 }; }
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
export class EarthFlight {
  // o: getters and functions of main.js
  constructor(o) { this.o = o; this.t = 0; this.sunT = 0; this.skyT = 0; this.i = 0; this.stops = []; this.legs = []; this.nav = null; this.lift = 0; this.on = false; }
  get w() { return this.o.world; }
  get P() { const p = this.o.prefs; return p.earth ||= {}; }
  // ---- The plan ----
  // Places of the trip: airports by their id, other places as [latitude, longitude] in degrees
  static place(air, q) { return Array.isArray(q) ? { id: `P${q[0].toFixed(3)},${q[1].toFixed(3)}`, name: q[2] || place(q[0] * RAD, q[1] * RAD), lat: q[0] * RAD, lon: q[1] * RAD, free: true, rw: [] } : air?.get(q) || null; }
  trip() { const A = this.o.air, P = this.P; return [P.from, ...(P.solo ? [] : [...(P.via || []), P.to])].map(q => q && EarthFlight.place(A, q)).filter(Boolean); }
  plan() { this.stops = this.trip(); this.legs = this.stops.slice(1).map((b, i) => { const a = this.stops[i]; return new Leg(a.lat, a.lon, b.lat, b.lon); }); this.i = 0; this.nav = null; this.along = 0; this.phase = 'climb'; this.gate = null; }
  // A new route from where the aircraft is now
  replan() { const g = this.g, A = this.w.air, P = this.P, rest = (P.solo ? [] : [...(P.via || []), P.to]).map(q => q && EarthFlight.place(A, q)).filter(Boolean), via = this.i; const here = { id: `here${performance.now() | 0}`, name: 'Here', lat: g[0], lon: g[1], free: true, rw: [] }; void via; this.stops = [here, ...rest]; this.legs = rest.map((b, i) => { const a = this.stops[i]; return new Leg(a.lat, a.lon, b.lat, b.lon); }); this.i = 0; this.nav = null; this.w.ahead([this.w.air.get(P.from), this.last]); this.track(); if (!this.nav) this.follow = false; }
  // Ways to begin that this aircraft can use here
  starts(s) { return s.drop ? (s.gear.none ? ['drop'] : ['drop', 'final']) : ['takeoff', ...(s.gear.none ? [] : ['park', 'hangar']), ...(s.sea ? ['water'] : []), 'final', 'air', 'emer', 'cruise', ...(s.limits.Mmo > 1.1 ? ['fast'] : [])]; }
  // In the menu: the airport of departure stands ready without its scenery
  home_() { const W = this.w, a = W.air?.get(this.P.from) || W.air?.get('CYYZ'); if (!a) return; this.on = false; this.plan(); if (W.moves !== this.home || near(W.chart.lat, W.chart.lon, a.lat, a.lon) > 1) { W.place(a.lat, a.lon); this.home = W.moves; } W.ahead([a, this.last]); const id = codeOf(a), L = W.ends.filter(e => e.ap === id); if (!L.length) { const e = W.nowhere(a); W.ends.unshift(e); W.data.airports[id] ||= { name: a.name, x: 0, z: 0, a }; L.push(e); } if (!L.some(e => e.id === this.o.prefs.runway)) this.o.prefs.runway = ''; W.map.first = (L.find(e => e.id === this.o.prefs.runway) || bestEnd(L, this.o.plane, 0, 0)).id; W.map.name = 'Earth'; W.map.sea = null; this.clock(); }
  get goal() { return this.stops[this.i + 1] || null; }
  get last() { return this.stops.length > 1 ? this.stops.at(-1) : null; }

  // ---- Before the start ----
  // Chart, runways, ground and weather for the place where the flight begins. say(share, text)
  async prepare(say, start) {
    const o = this.o, W = this.w, P = this.P, A = W.air, a = A.get(P.from) || A.get('CYYZ'), s = o.plane, S = W.store; P.from = a.id; this.on = true; this.plan(); W.live = false; W.vel = null; const alive = Symbol(); this.run = alive; const go = () => this.run === alive;
    say(.05, `Finding ${a.name}`); for (const f of W.fields.values()) f.keep = f.a === a; if (near(W.chart.lat, W.chart.lon, a.lat, a.lon) > 1 || W.moves !== this.home) { W.place(a.lat, a.lon); this.home = W.moves; } W.ahead([a, this.last]); W.route_ = () => this.line(); W.setHourFor?.(); this.clock();
    let live = null; const wx = P.live ? liveWeather(a.lat, a.lon).then(w => { live = w; }, () => { this.noLive = true; }) : null; this.noLive = false;
    const f = W.field(a); f.keep = true; const t0 = performance.now(); W.prefetch(a.lat, a.lon); while (f.state === 'load' && go()) { S.tick(); say(.08 + .5 * min(1, (performance.now() - t0) / 9000), `Building ${a.name}`); await new Promise(r => setTimeout(r, 25)); } if (!go()) return null;
    if (wx) await Promise.race([wx, new Promise(r => setTimeout(r, 7000))]); this.live = live; if (P.live && !live) this.noLive = true; W.list(); W.map.clim = live ? {} : climeAt(a.lat, W.date, a.lon); W.map.name = `Earth, ${a.name}`; const w = live || weatherOf(o.prefs, 0), L = W.ends.filter(e => e.ap === f.id); this.key = f.id;
    if (!L.length) { const e = W.nowhere(a); W.ends.unshift(e); L.push(e); } const e0 = L.find(e => e.id === o.prefs.runway) || bestEnd(L, s, w.wind || 0, (w.dir || 0) * DEG) || L[0]; W.map.first = e0.id; this.auto = e0.id !== o.prefs.runway; if (this.auto) o.prefs.runway = '';
    // Where flights in the air begin: beside the airport, already on the way when there is somewhere to go
    const leg = this.legs[0], crs = leg?.length > 3000 ? leg.start : e0.crs, side = [a.lat, a.lon], p = W.chart.xz(...side), q = [p[0] + sin(crs) * 3000, p[1] - cos(crs) * 3000]; W.map.air = W.map.high = [q[0], q[1], crs / DEG]; W.map.drop = [e0.x - sin(e0.crs) * 42000, e0.z + cos(e0.crs) * 42000, e0.crs / DEG]; W.map.land = this.flat(e0); W.map.range = W.map.land;
    const ground = /^(takeoff|park|hangar|water)$/.test(start), far = start === 'final' || start === 'emer' ? 9000 : 0, at = ground ? [e0.x, e0.z] : far ? [e0.x - sin(e0.crs) * far, e0.z + cos(e0.crs) * far] : start === 'drop' ? W.map.drop : q; W.map.sea = s.sea ? this.water(e0) : null;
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
  clock() { const o = this.o, W = this.w, P = this.P, a = W.air.get(P.from); if (P.now) W.date = new Date(); else W.setHour(+o.prefs.time, a.lon); this.sun(true); }
  sun(all) {  const W = this.w, sky = this.o.sky, p = this.on && this.o.f && all !== true ? this.o.f.pos : { x: 0, z: 0 }, was = (this.s0 ||= new T.Vector3()).copy(sky.sun); W.sunAt(p.x, p.z, sky.sun); const g = W.ll(p.x, p.z); sky.hour = W.hourAt(g[1]); if (all || was.distanceTo(this.sD ||= new T.Vector3(9, 9, 9)) > .004) { (this.sD ||= new T.Vector3()).copy(sky.sun); sky.lastAlt = -1; } }
  // Weather when the flight begins
  weather() { return climate(this.live || weatherOf(this.o.prefs, this.w.ends.find(e => e.id === this.w.map.first)?.crs || 0), this.w.map.clim); }

  // ---- During the flight ----
  begin() { const o = this.o, W = this.w; this.lift = 0; this.on = true; W.live = true; this.sun(true); this.compass(); this.i = 0; this.phase = 'climb'; this.nav = null; this.follow = false; this.t = 0; this.wxAt = [...W.ll(o.f.pos.x, o.f.pos.z)]; this.wxT = 0; this.raise(true); this.track(); }
  // The compass: scene heading of magnetic north
  compass() { const W = this.w, p = this.o.f.pos, g = this.g = [...W.ll(p.x, p.z)]; W.north = W.chart.north(p.x, p.z); this.decl = declination(g[0] / RAD, g[1] / RAD, p.y / 1000, W.date) * RAD; setMagvar(W.north + this.decl); }
  // Clouds lie above the ground, not above the sea
  raise(now) { const W = this.w, sky = this.o.sky, wx = this.o.wx, c = this.o.cam.position, h = max(0, W.height(this.o.f.pos.x, this.o.f.pos.z)), t = h > 150 ? h * .92 : 0; const L = now ? t : this.lift + clamp(t - this.lift, -4, 4), d = L - this.lift; if (abs(d) < .01) return; this.lift = L; const S = new Set([sky.w, wx.go?.a, wx.go?.b].filter(Boolean)); for (const w of S) { w.base += d; w.top += d; } void c; }
  step(dt) {
    const o = this.o, W = this.w, f = o.f, p = f.pos; W.date = new Date(W.date.getTime() + dt * 1000); W.vel = f.vel; this.t += dt;
    const r = hypot(p.x, p.z); if (!o.training.id && !(o.combat.planes?.length > 1) && (r > 60000 && f.agl > 600 || r > 160000)) this.shift(p.x, p.z);
    if ((this.sunT -= dt) < 0) { this.sunT = 2; this.sun(); this.compass(); this.raise(); }
    if ((this.navT = (this.navT || 0) - dt) < 0) { this.navT = .25; this.track(); if (this.follow) this.steer(); }
    if ((this.wxT += dt) > 20) { this.wxT = 0; const g = this.g, d = near(g[0], g[1], ...this.wxAt); if (d > (this.live ? 1.4e5 : 3e5) && o.wx.kind === 'none' && !o.wx.go) { this.wxAt = [...g]; W.map.clim = this.live ? {} : climeAt(g[0], W.date, g[1]); if (this.live) liveWeather(g[0], g[1]).then(w => { if (this.on && W === this.w) { this.live = w; this.lift = 0; o.wx.to(w, 60, 'live'); this.raise(true); } }, () => {}); else { this.lift = 0; o.wx.to(weatherOf(o.prefs, 0), 90, o.prefs.weather); this.raise(true); } } }
  }
  // Everything in the scene moves by (-x, -z), and the ground with it, so that nothing is seen to move
  shift(x, z) {
    const o = this.o, W = this.w, f = o.f, v = q => { if (q) { q.x -= x; q.z -= z; } }, id = o.startEnd?.id, il = f.ap.ils; W.move(x, z); this.home = -1; v(f.pos); v(o.cam.position); v(o.rig.fly); v(o.rig.imp?.c); v(o.rig.imp?.l); v(o.rig.weap?.p); o.cam.updateMatrixWorld();
    const smoke = S => { for (const q of S.L) v(q); for (const q of S.bits) v(q); }, trail = t => { for (const q of t.p) v(q.v); }; smoke(o.combat.smoke); if (o.fx.smoke !== o.combat.smoke) smoke(o.fx.smoke); o.fx.trails.forEach(trail); o.combat.trails.forEach(trail);
    const C = o.combat; for (const k of ['bullets', 'missiles', 'bombs', 'flares', 'fires']) for (const q of C[k]) { v(q.p); if (q.s?.position && q.s.position !== q.p) v(q.s.position); } for (const q of C.planes) if (q.f !== f) { v(q.f.pos); v(q.root?.position); } for (const q of C.targets) { v(q.c); v(q.root?.position); }
    const R = o.wreck; for (const d of R.P) v(d.o.position); for (const c of R.C) { v(c.p); } for (const q of R.S) v(q); for (const k in R.last) v(R.last[k]); o.taxi.set(null); o.service.clear(); o.env.slope.clear(); o.sky.shift(x, z); o.rep.shift(x, z); o.log.shift(x, z);
    const e = W.ends.find(q => q.id === id); if (e) o.startEnd = e; if (il) { const q = W.ends.find(k => k.id === il.id); if (q) Object.assign(il, { x: q.x, z: q.z, crs: q.crs, elev: q.elev, len: q.len }); else v(il); } this.shifts = (this.shifts || 0) + 1;
  }
  // Close to the destination time runs slower, so that the airport is there in time
  get near_() { const n = this.nav; return !!n && this.i + 1 >= this.legs.length && n.d < 60000 && this.w.fields.get(codeOf(this.last))?.state !== 'on'; }
  // Where the aircraft is on its route
  track() {
    const o = this.o, f = o.f, g = this.g = [...this.w.ll(f.pos.x, f.pos.z)], b = this.goal; this.gsS = this.gsS ? this.gsS + (f.gs - this.gsS) * .05 : f.gs; if (!b) { this.nav = null; return; }
    const l = this.legs[this.i], to = new Leg(g[0], g[1], b.lat, b.lon), rest = this.legs.slice(this.i + 1).reduce((n, q) => n + q.length, 0), done = clamp(l.length - to.length, 0, l.length), c = l.at(done), q = [...this.w.chart.xz(c[0], c[1])], n = l.at(min(l.length, done + 500)), m = this.w.chart.xz(n[0], n[1]), h = atan2(m[0] - q[0], -(m[1] - q[1])), dx = f.pos.x - q[0], dz = f.pos.z - q[1];
    const v = max(f.onGround ? 0 : 40, this.gsS, f.onGround ? cruiseOf(f.s).v : 0), taxi = f.onGround ? 900 : 0; this.nav = { to: b, d: to.length, all: to.length + rest, brg: to.start, xt: dx * cos(h) + dz * sin(h), crs: h, eta: (to.length + rest) / v + taxi, etaNext: to.length / v + taxi, done, leg: l };
    // Past a point on the way: on to the next one. The turn begins early enough
    const more = this.i + 1 < this.legs.length; if (more && (to.length < max(b.free ? 800 : 1500, this.gsS * 14) || done >= l.length - 1 && to.length < 20000)) { this.i++; o.say(`${short(b)} is behind you. Next: ${short(this.goal)}, ${dist(this.legs[this.i].length)}.`, 6); this.track(); }
  }
  // The autopilot flies the route: course over the ground on the great circle, height and speed for each part of the flight
  steer() {
    const o = this.o, f = o.f, a = f.ap, n = this.nav; if (!a.on || a.lat !== 'HDG' || f.onGround) { this.follow = false; return; } if (!n) { this.follow = false; return o.say('The route has no destination. Choose one on the map (F8).', 5); } const s = f.s, c = cruiseOf(s), wca = wrapPi(f.hdg - f.track), last = this.i + 1 >= this.legs.length, g = this.goal, elev = g.elev || 0;
    a.hdg = n.crs + clamp(-n.xt / 6000, -1, 1) * 40 * DEG + clamp(wca, -.6, .6); if (n.d < 9000) { const p = this.w.chart.xz(g.lat, g.lon); if (n.d > 2500) a.hdg = atan2(p[0] - f.pos.x, -(p[1] - f.pos.z)) + clamp(wca, -.6, .6); }
    const tot = this.legs.reduce((q, l) => q + l.length, 0), top = clamp(min(c.y, tot * .055 + 900), 900, c.y), down = last && !g.free ? n.d : n.all, ideal = elev + 900 + max(0, down - 22000) * .052, cl = max(this.clear(), elev + 750); let y = min(top, ideal); y = max(y, cl); a.vert = 'ALT'; const now = f.pos.y; this.phase = ideal < top && now > ideal - 400 ? 'descent' : now < top - 300 ? 'climb' : 'cruise'; a.alt = this.phase === 'descent' ? max(cl, ideal - 60) : round(y / 100) * 100;
    // Speed: limits near the ground, the usual climb, then the normal cruise
    const at = isa(max(0, now)), ias = v => v * Math.sqrt(at.sigma), jet = s.eng.type !== 'prop', climb = min(s.v.climb * KT * (jet ? 1.05 : 1), s.limits.Mmo * at.a * .9 * Math.sqrt(at.sigma)), cr = min(ias(c.v), s.limits.Vmo * KT * .95); let v = this.phase === 'cruise' ? cr : this.phase === 'climb' ? min(climb, cr) : now > 3000 ? min(cr, climb * 1.05) : climb; if (now < 3050 && jet) v = min(v, max(250 * KT, s.v.ref * 1.35 * KT)); if (last && n.d < 40000) v = min(v, s.v.ref * 1.5 * KT); if (this.free !== 'spd') { a.at = true; a.spd = max(v, s.v.ref * 1.25 * KT); }
    if (f.flap > 0 && f.ra > 120 && this.phase !== 'descent' && f.ias > s.v.ref * 1.12 * KT) f.flap = 0;
    if (this.phase === 'descent' && now > ideal + 500 && f.ias > a.spd + 8 && s.spoilerCD && !f.spoiler) { f.spoiler = true; this.sb = true; } else if (this.sb && (now < ideal + 150 || f.ias < a.spd)) { f.spoiler = false; this.sb = false; }
    if (last && !g.free && n.d < 120000 && !this.w.fields.get(codeOf(g))) this.w.field(g).keep = true;
    if (last && !g.free && n.d < 34000) this.arrive(); else if (last && g.free && n.d < 2500) { this.follow = false; o.say(`You are at ${g.name}. The autopilot holds the heading.`, 6); }
  }
  // Safe height over the ground ahead
  clear() { const f = this.o.f, W = this.w; if ((this.clT = (this.clT || 0) - 1) > 0) return this.cl; this.clT = 8; let m = 0; for (let k = 0; k < 26; k++) { const d = k * max(700, f.gs * 5); m = max(m, W.height(f.pos.x + sin(f.track) * d, f.pos.z - cos(f.track) * d)); } return this.cl = m + (f.s.kind === 'light' ? 450 : 750); }
  // Picks a runway at the destination and hands over to the automatic landing
  arrive() {
    const o = this.o, W = this.w, f = o.f, g = this.goal, id = codeOf(g), F = W.fields.get(id); if (!F) { const q = W.field(g); q.keep = true; return; } if (F.state === 'load') return; const L = W.ends.filter(e => e.ap === id && e.len > 0), w = o.sky.w, e = bestEnd(L.filter(q => o.free(q) > 4500), f.s, w.wind, (w.dir || 0) * DEG, W.north) || null; if (!e) { this.follow = false; return o.say(L.length ? `High ground around ${short(g)}. Fly this approach by hand.` : `${short(g)} has no runway with known data. Fly on by hand.`, 8, true); }
    if (f.ap.ils?.id !== e.id) { const u = L.find(q => q.id === f.ap.ils?.id); if (!u) f.ap.ils = o.ilsFrom(e); } this.follow = false; if (this.sb) { f.spoiler = false; this.sb = false; } o.approach(); this.landed = g; return true;
  }
  toggle() { const o = this.o, f = o.f; if (!this.nav) return o.say('Choose a destination first: F8 opens the map.', 5); if (this.follow) { this.follow = false; o.say('The autopilot holds the heading and height you have now.', 4); f.ap.hdg = f.hdg; return o.syncAP(); } if (f.onGround || f.ra < 60) return o.say(f.onGround ? 'Take off first. Then F9 follows the route.' : 'Climb a little higher first. Then F9 follows the route.', 4); if (!f.ap.on || f.ap.lat !== 'HDG') { f.ap.lat = 'HDG'; if (!f.ap.on) o.toggleAP(true); } if (!f.ap.on) return; this.follow = true; if (f.gearDown && !f.s.gear.fixed && f.ra > 100) f.gearDown = false; this.steer(); this.follow && o.say(`Following the route to ${short(this.last)}`, 4); o.syncAP(); }
  // How far one can jump ahead on this leg, in metres
  room() { const n = this.nav, f = this.o.f; if (!n || f.onGround || f.agl < 1200 || this.o.training.id || this.o.combat.planes?.length > 1) return 0; const stop = this.i + 1 >= this.legs.length ? 130000 + max(0, f.pos.y - 3000) * 14 : 30000; return max(0, n.d - stop); }
  // Jumps ahead on the route: time passes and fuel burns as if it had been flown
  async skip(m, say) {
    const o = this.o, W = this.w, f = o.f, n = this.nav, d = min(m, this.room()); if (d < 20000) return false; const v = max(60, f.gs), t = d / v, c = cruiseOf(f.s), flow = o.flow() || c.kgs, burn = f.infiniteFuel ? 0 : flow * t; if (burn > f.fuel * .97) { o.say(`There is not enough fuel left for that: it needs about ${round(burn).toLocaleString('en')} kg.`, 6, true); return false; }
    const L = n.leg, at = L.at(n.done + d), ah = L.at(min(L.length, n.done + d + 1000)), tc = bearing(at[0], at[1], ah[0], ah[1]); f.fuel -= burn; W.date = new Date(W.date.getTime() + t * 1000); o.log.t += t; o.log.way += d;
    const y = f.pos.y, x = f.pos.x, z = f.pos.z; W.place(at[0], at[1], wrap(tc - f.track)); this.home = -1; this.clearAll(x, z); f.pos.set(0, y, 0); if (il(f)) { const q = W.ends.find(k => k.id === f.ap.ils.id); if (q) Object.assign(f.ap.ils, { x: q.x, z: q.z, crs: q.crs }); } o.startEnd = W.ends.find(e => e.id === o.startEnd?.id) || o.startEnd;
    W.vel = f.vel; await this.settle([0, 0], max(50, y - W.height(0, 0)), f.track, () => true, say, 9000); const h = W.height(0, 0); if (f.pos.y < h + 600) f.pos.y = h + 600; f.ground = h; this.wxT = 1e3; this.wxAt = [0, 0]; this.sun(true); this.compass(); this.track(); W.warm = true; o.rig.reset(f); if (this.follow) this.steer(); return true;
  }
  // After a jump nothing that was in the air before is still there
  clearAll(x, z) { const o = this.o; o.combat.smoke.clear(); o.fx.smoke.clear?.(); for (const t of [...o.fx.trails, ...o.combat.trails]) t.p.length = 0; for (const m of [...o.combat.missiles, ...o.combat.bombs]) m.t = 1e9; o.taxi.set(null); o.service.clear(); o.env.slope.clear(); o.rep.clear(); o.sky.shift(x, z); o.log.shift(x, z); }
  end() { this.on = false; this.follow = false; this.run = null; if (this.w.earth) this.w.live = false; }

  // ---- What the pilot sees ----
  info() {
    const f = this.o.f, g = this.g || [0, 0], n = this.nav, W = this.w, L = []; L.push(['Position', place(g[0], g[1])]); const o = W.date; L.push(['Time', `${clock(o)} UTC, sun time ${clock(new Date(o.getTime() + g[1] / RAD / 15 * 36e5))}`]); L.push(['Ground', alt(max(0, f.ground))]);
    if (n) { const last = this.last; if (this.i + 1 < this.legs.length) L.push(['Next', `${n.to.iata || short(n.to)}, ${dist(n.d)}, ${hm(n.etaNext)}`]); L.push(['To', short(last)]); L.push(['Distance', dist(n.all)]); L.push(['Bearing', `${String((round((wrapPi(n.brg - this.decl)) / DEG) + 360) % 360 || 360).padStart(3, '0')}°`]); L.push(['Arrival', f.onGround ? `about ${hm(n.eta)} of flying` : `${hm(n.eta)}, ${clock(new Date(o.getTime() + n.eta * 1000))} UTC`]); if (abs(n.xt) > 2000 && !f.onGround) L.push(['Off the route', `${dist(abs(n.xt))} ${n.xt > 0 ? 'right' : 'left'}`]); } return L;
  }
  // Points of the route within a distance, for the displays
  line(far = 4e5) { const n = this.nav; if (!n) return []; const C = this.w.chart, out = [], a = max(0, n.done - far); for (let d = a; d <= min(n.leg.length, n.done + far); d += far / 40) out.push([...C.xz(...n.leg.at(d))]); return out; }
}
const il = f => f.ap.ils && f.ap.ils.id !== 'carrier';
void mercX; void mercY; void farEnds; void known; void ownWeather;
