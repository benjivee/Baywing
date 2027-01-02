// One real airport. Runways come from OurAirports; taxiways, aprons, terminals and hangars from OpenStreetMap through Overture Maps.
// It is built by the same code as the airports of the other maps, on a flat chart of its own, and then set into the scene.
import * as T from 'three';
import { World } from '../world.js';
import { Airfields } from '../airfield.js';
import { Chart, mercX, mercY, offMap, unX, unY, RAD, near } from './geo.js';
import { padOf } from './store.js';
import { codeOf } from './airports.js';
export { codeOf };
const { hypot, PI, sin, cos, atan2, abs, max, min, floor, round } = Math, clamp = (x, a, b) => min(b, max(a, x)), rest = () => new Promise(r => setTimeout(r));
const SOFT = /^[gdvsw]$/, CORE = { L: [500, 1400], M: [250, 800], S: [60, 300], W: [60, 300] };
// Runways of an airport that can be used: with surveyed ends in OurAirports
export const known = a => a.rw.filter(r => r.ok && r.s !== 'w' && r.len > 250);
const wid = r => r.w > 5 ? min(80, r.w) : r.len > 2400 ? 45 : r.len > 1200 ? 30 : SOFT.test(r.s) ? 25 : 18;
// Light runway ends for airports that are far away: only what navigation and the autopilot need. chart: where they are in the scene
export function farEnds(a, chart) {
  const id = codeOf(a), L = []; for (const r of a.rwx || known(a)) for (const k of [0, 1]) { const [p, q, n, el, d] = k ? [r.b, r.a, r.he, r.eb, r.db] : [r.a, r.b, r.le, r.ea, r.da]; const P = chart.xz(...p), Q = chart.xz(...q), l = hypot(Q[0] - P[0], Q[1] - P[1]) || 1, ux = (Q[0] - P[0]) / l, uz = (Q[1] - P[1]) / l, at = (t, s) => [P[0] + ux * t - uz * s, P[1] + uz * t + ux * s], th = at(d || 0, 0); L.push({ id: `${id} ${n}`, ap: id, rwy: n, x: th[0], z: th[1], sx: P[0], sz: P[1], crs: atan2(ux, -uz), len: l - (d || 0), full: l, w: wid(r), elev: el ?? a.elev ?? 0, big: wid(r) > 40, far: true, soft: SOFT.test(r.s), off: s => at(s, 0), at: (t, s) => at(t + (d || 0), s) }); } return L;
}
// Shapes of the airport from the map tiles around it, with pieces of neighbouring tiles
const got = (e, S) => new Promise(ok => { if (!e || e.ok) return ok(e?.got || null); if (e.bad) return ok(null); const t0 = performance.now(), n = setInterval(() => { e.used = S.frame; if (e.bad || performance.now() - t0 > 40000) end(null); }, 40), end = r => { clearInterval(n); ok(r); }; (e.then_ ||= []).push(end); });

export class Field {
  constructor(earth, a) { this.e = earth; this.a = a; this.id = codeOf(a); this.state = 'load'; this.group = new T.Group(); this.group.name = this.id; this.group.matrixAutoUpdate = false; this.chart = new Chart(a.lat, a.lon, 0); earth.group.add(this.group); this.ends = []; this.made = []; }
  // Reads the maps, makes the ground level and builds everything in small steps, so that flying goes on smoothly
  async load(maps) {
    const { a, e, chart } = this, S = e.store, m = 2 * PI * 6378137 * cos(a.lat), [core, out] = CORE[a.type] || CORE.S; let R = known(a), air = [], big = []; const rad = max(a.type === 'L' ? 3600 : a.type === 'M' ? 2200 : 1100, ...R.flatMap(r => [r.a, r.b].map(p => near(a.lat, a.lon, ...p) + 500)));
    const polar = offMap(a.lat), tiles = (z, r) => { if (polar) return []; const n = 2 ** z, x = mercX(a.lon), y = mercY(a.lat), q = r / m, L = []; for (let j = floor((y - q) * n); j <= floor((y + q) * n); j++) for (let i = floor((x - q) * n); i <= floor((x + q) * n); i++) if (j >= 0 && j < n) L.push([z, ((i % n) + n) % n, j]); return L; };
    const wait = async L => { const t = performance.now(); for (;;) { const q = L.map(([z, x, y]) => S.height(z, x, y, .2)); if (q.every(h => h?.d || h?.bad)) return true; if (this.gone || performance.now() - t > 40000) return false; await new Promise(r => setTimeout(r, 60)); } };
    const H = tiles(13, rad + 600), [, G, B] = await Promise.all([wait(H), Promise.all(tiles(13, rad).map(t => maps ? got(e.mask(...t, .3), S) : null)), Promise.all(tiles(14, rad).map(t => maps && a.type !== 'S' ? got(e.block(...t, .4), S) : null))]); if (this.gone) return;
    const seen = new Set(); for (const g of G) for (const f of g?.air || []) { const k = f.id + '|' + f.g.map(q => q.slice(0, 4).map(v => v.toFixed(7)).join()).join(); if (!seen.has(k)) { seen.add(k); air.push(f); } } for (const b of B) if (b) big.push(...b.big.filter(q => q.kind !== 0 || /terminal|transport|hangar|airport/.test(q.c)));
    this.mapped = air.length > 0; const P = (x, y) => chart.xz(unY(y), unX(x)), inside = p => hypot(p[0], p[1]) < rad + 900;
    // Runways without surveyed ends: taken from the map if they are drawn there as lines
    if (!R.length || a.rw.some(r => !r.ok)) { const L = this.lines(air.filter(f => f.k === 'runway' && f.t === 2 && !f.disp), P), have = R.map(r => [...chart.xz(...r.a), ...chart.xz(...r.b)]); for (const l of L) { const q = l.p, len = hypot(q[2] - q[0], q[3] - q[1]); if (len < 250 || !inside(q) || have.some(h => { const lh = hypot(h[2] - h[0], h[3] - h[1]), ux = (h[2] - h[0]) / lh, uz = (h[3] - h[1]) / lh, mx = (q[0] + q[2]) / 2 - h[0], mz = (q[1] + q[3]) / 2 - h[1]; return abs(mx * uz - mz * ux) < 45 && mx * ux + mz * uz > -200 && mx * ux + mz * uz < lh + 200; })) continue; const ref = (l.ref || '').split('/'), crs = (atan2(q[2] - q[0], -(q[3] - q[1])) / RAD + 360) % 360, num = c => String(round(c / 10) % 36 || 36).padStart(2, '0'); let [n1, n2] = ref.length === 2 ? ref : [num(crs), num(crs + 180)]; const c1 = +n1.replace(/\D/g, '') * 10; if (abs(((c1 - crs + 540) % 360) - 180) > 90) [n1, n2] = [n2, n1]; const row = a.rw.find(r => !r.ok && (r.le === n1 || r.he === n1 || r.le === n2)); const s = /grass|ground|dirt|earth|sand/.test(l.s) ? 'g' : /gravel|compact|unpaved/.test(l.s) ? 'v' : row?.s && row.s !== 'u' ? row.s : /asphalt|concrete|paved/.test(l.s) ? 'a' : a.type === 'S' && len < 900 ? 'g' : 'a'; if (s === 'w') continue; have.push(q); R = [...R, { le: n1.trim(), he: n2.trim(), len, w: l.w || row?.w || 0, s, lit: row?.lit || false, a: chart.ll(q[0], q[1]), b: chart.ll(q[2], q[3]), ea: null, eb: null, da: 0, db: 0, drawn: true }]; } }
    if (!R.length) { this.state = 'none'; return; } a.rwx = R;
    // Heights of the ends: as published, else from the other end or the ground itself
    const dem = p => e.groundAt(p); const hs = R.map(r => [r.ea ?? r.eb ?? a.elev ?? dem(r.a), r.eb ?? r.ea ?? a.elev ?? dem(r.b)]); R = R.map((r, i) => { let [ea, eb] = hs[i]; if (r.ea === null && r.eb === null) { ea = dem(r.a); eb = dem(r.b); if (abs(ea - eb) > .03 * r.len) ea = eb = (ea + eb) / 2; } return { ...r, ea, eb, w: wid(r) }; });
    if (!polar && !this.pad && !a.padded) { a.padded = true; S.addPad(padOf(a.lat, R, core, out), true); } await rest(); if (this.gone) return;
    // The plan of the airport in metres, in the form that the other maps use
    const id = this.id, W = { size: 1e6, airports: { [id]: { name: a.name, x: 0, z: 0, r: max(6200, rad * 2.1), mil: a.mil } }, runways: R.map(r => ({ ap: id, a: chart.xz(...r.a), b: chart.xz(...r.b), na: r.le, nb: r.he, da: r.da < r.len * .4 ? r.da : 0, db: r.db < r.len * .4 ? r.db : 0, ea: r.ea, eb: r.eb, w: r.w, s: r.s, lit: r.lit })), pads: this.pads = (a.pads || []).map(p => { const q = chart.xz(p.lat, p.lon); return { x: q[0], z: q[1], r: clamp(p.size || 18, 7, 30) / 2, h: p.hdg === null ? 0 : p.hdg * RAD, s: p.s }; }), taxi: [], apron: [], ex: [], cells: [] };
    for (const l of this.lines(air.filter(f => /^(taxiway|taxilane)$/.test(f.k) && f.t === 2), P, false)) for (const q of l.parts) if (inside(q)) { const way = l.k === 'taxiway'; W.taxi.push([way && l.w && l.w < 20 || a.type !== 'L' ? 1 : 0, way ? 1 : 0, ...q]); }
    for (const f of air) if (f.t === 3 && f.k === 'apron') { const q = f.g[0].flatMap((v, i) => i % 2 ? [] : P(v, f.g[0][i + 1])); if (q.length >= 8 && inside(q)) W.apron.push(q[0] === q[q.length - 2] && q[1] === q[q.length - 1] ? q.slice(0, -2) : q); }
    for (const b of big) { const q = b.g.flatMap((v, i) => i % 2 ? [] : P(v, b.g[i + 1])); if (hypot(q[0], q[1]) < rad) W.ex.push([b.h, ...q]); } this.hangars = big.filter(b => b.kind === 6 || /hangar/.test(b.c || '')).map(b => b.g.flatMap((v, i) => i % 2 ? [] : P(v, b.g[i + 1]))); this.gates = air.filter(f => f.t === 1 && /gate|stand/.test(f.k)).map(f => ({ n: f.ref, p: P(...f.g[0]) }));
    const w = this.w = Object.create(World.prototype), u = e.u; Object.assign(w, { u, q: e.q, look: e.look, wide: e.wide, r: e.r, map: { gen: false }, scene: e.scene, group: this.group, data: W, S: 1e6, beacons: [], airfield: this });
    // Land that is not on any paving counts as grass, water stays water
    const back = p => { const g = chart.ll(p[0], p[1], this.t ||= [0, 0]); return g; }; w.height = (x, z) => { return e.groundAt(back([x, z])); }; w.surface = (x, z) => { for (const p of w.paved || []) { const i = (x - p.x) / p.r + .5, j = (z - p.z) / p.r + .5; if (i > 0 && i < 1 && j > 0 && j < 1 && p.d[floor(j * p.n) * p.n + floor(i * p.n)]) return 'runway'; } return e.wetAt(back([x, z])) ? 'water' : 'grass'; };
    this.t0 = performance.now(); w.buildAirports(); await rest(); if (this.gone) return this.drop(); w.fields = new Airfields(w, true); for (const s of ['atlas', 'graph', 'real', 'runways']) { w.fields[s](); await rest(); if (this.gone) return this.drop(); } w.fields.finish(w.fields.ap[id]); await rest(); if (this.gone) return this.drop(); w.buildLights(); w.lights.material.uniforms = e.lightU; this.stops = w.fields.ap[id].park;
    this.group.traverse(o => { o.updateMatrix(); }); this.set(); this.state = 'on'; this.rad = rad; e.scenery?.near(this.x, this.z, rad + 1500);
  }
  // Pieces of a line that was cut at the edges of map tiles are put together again
  lines(L, P, join = true) {
    if (!join) return L.map(f => ({ ...f, parts: f.g.map(g => g.flatMap((v, i) => i % 2 ? [] : P(v, g[i + 1]))) })); const by = new Map(); for (const f of L) { const k = f.id; if (!by.has(k)) by.set(k, { ...f, pts: [] }); by.get(k).pts.push(...f.g.flatMap(g => g.flatMap((v, i) => i % 2 ? [] : [P(v, g[i + 1])]))); }
    // several stretches with the same name are one runway
    const refs = new Map(), out = []; for (const f of by.values()) { if (f.ref && refs.has(f.ref)) refs.get(f.ref).pts.push(...f.pts); else { out.push(f); if (f.ref) refs.set(f.ref, f); } } return out.map(f => { let b = [0, 0, 0]; for (const p of f.pts) for (const q of f.pts) { const d = hypot(p[0] - q[0], p[1] - q[1]); if (d > b[0]) b = [d, p, q]; } return b[0] ? { ...f, p: [...b[1], ...b[2]] } : null; }).filter(Boolean);
  }
  // Puts the airport where it belongs on the chart of the flight
  set() {
    const c = this.e.chart, p = c.xz(this.a.lat, this.a.lon), n = this.n = c.north(p[0], p[1]); this.x = p[0]; this.z = p[1]; this.c = cos(n); this.s = sin(n); this.group.position.set(p[0], 0, p[1]); this.group.rotation.set(0, -n, 0); this.group.updateMatrix(); this.group.updateMatrixWorld(true);
    if (!this.w) return; const W = this.w; W.ends.forEach((e, i) => { const q = this.ends[i] ||= { off: s => this.out(e.off(s)), at: (t, s) => this.out(e.at(t, s)), field: this }, a = this.out([e.x, e.z]), b = this.out([e.sx, e.sz]); Object.assign(q, { id: e.id, ap: e.ap, rwy: e.rwy, x: a[0], z: a[1], sx: b[0], sz: b[1], crs: atan2(sin(e.crs + n), cos(e.crs + n)), len: e.len, full: e.full, w: e.w, elev: e.elev, big: e.big, soft: e.soft }); }); this.runways = W.data.runways.map(r => ({ ap: r.ap, a: this.out(r.a), b: this.out(r.b), w: r.w }));
  }
  out(p) { return [this.x + p[0] * this.c - p[1] * this.s, this.z + p[0] * this.s + p[1] * this.c]; }
  in(x, z) { x -= this.x; z -= this.z; return [x * this.c + z * this.s, -x * this.s + z * this.c]; }
  update(dt, cam, env, all) {
    if (this.state !== 'on') return; const q = this.in(cam.position.x, cam.position.z), c = this.lc ||= { position: new T.Vector3() }, v = this.env ||= Object.assign(Object.create(env), { wind: (a, y, x, z) => { const p = this.out([x, z]), w = env.wind(a, y, ...p), o = this.wv ||= [0, 0, 0]; o[0] = w[0] * this.c + w[2] * this.s; o[1] = w[1]; o[2] = -w[0] * this.s + w[2] * this.c; return o; } }); c.position.set(q[0], cam.position.y - (this.a.elev || 0) * .3, q[1]); this.group.visible = hypot(...q) < 60000; if (!this.group.visible) return; this.w.fields.update(dt, c, v, all); c.position.y = cam.position.y; this.w.updateLights(c);
  }
  drop() { this.gone = true; this.state = 'gone'; this.group.removeFromParent(); const keep = new Set(); const f = this.w?.fields; this.group.traverse(o => { const still = o.parent === f?.ap?.[this.id]?.air; if (!still && !o.isInstancedMesh) o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); for (const m of [o.material].flat()) if (m && !still && !keep.has(m) && !m.userData.shared && !o.isInstancedMesh) { m.map?.dispose(); if (m !== this.e.lightMat) m.dispose(); keep.add(m); } }); }
}
