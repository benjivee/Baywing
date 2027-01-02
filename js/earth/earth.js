// The real Earth as one of the worlds that can be flown in. It gives the rest of the game what every map gives (height, surface,
// runways, light), but its ground comes from map tiles around the globe, and its flat chart moves along with the aircraft.
import * as T from 'three';
import { World } from '../world.js';
import { makeSurfaces, Waves } from '../gfx.js';
import { Store } from './store.js';
import { Ground } from './ground.js';
import { groundMat } from './material.js';
import { Airports, codeOf } from './airports.js';
import { baseMaps } from './base.js';
import { Field, farEnds, known } from './field.js';
import { Scenery } from './scenery.js';
import { Chart, Leg, mercX, mercY, offMap, unX, unY, near, sunEcef, wrap, RAD, R0 } from './geo.js';
import { noiseCanvas } from '../world.js';
import { onChart } from './routeview.js';
const { hypot, min, max, floor, abs, sqrt, PI } = Math, clamp = (x, a, b) => min(b, max(a, x)), one = (r, g, b) => { const t = new T.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; };
export const DB = { air: null, async load() { return this.air ||= await (this.p ||= new Airports().load().catch(e => { this.p = null; throw e; })); } };
let shared = null; export const storeOf = q => shared ||= new Store({ mem: q.mem || (q.low ? 220 : q.sharp ? 700 : 460), aniso: q.low ? 4 : Math.max(8, q.aniso || 8), quad: q.low ? 0 : 1 });

export class Earth extends World {
  constructor(scene, quality, map, renderer) { super(scene, quality, map, renderer); this.earth = true; this.S = 24e4; this.u.uS.value = 1; this.u.uIsle.value = 0; this.fields = new Map(); this.ends = []; this.paved = []; this.beacons = []; this.data = { size: this.S, airports: {}, runways: [], taxi: [], apron: [], ex: [], cells: [] }; this.extra = []; this.frame = 0; this.moves = 0; this.date = new Date(); this.E = { uLod: { value: 2 }, uOff: { value: new T.Vector2() }, tCoast: { value: null } }; this.t = [0, 0]; this.lightU = { uInt: { value: 1 }, uH: { value: 800 }, uFar: { value: 30000 }, uDay: { value: 1 } }; this.facade(); }
  async load(onP) {
    const step = k => onP(k); step(.05); const [air, B] = await Promise.all([DB.load(), baseMaps()]); step(.6); this.air = air; const S = this.store = storeOf(this.q); S.coast = this.coast = B.coast; this.E.tCoast.value = B.base.mask;
    this.u.uDet.value = noiseCanvas(256, 3); this.u.tSurf.value = (World.surf ||= makeSurfaces(this.r)).texture; this.u.tLit.value = one(255, 255, 255); this.waves = new Waves(this.r, this.q.low, !this.q.ao); this.u.tWav.value = this.waves.t.texture; const white = this.white = one(20, 34, 60); white.colorSpace = T.SRGBColorSpace; const black = this.black = one(0, 0, 0); step(.75);
    this.g = new Ground(S, this.group, () => groundMat(this.u, this.E, B.base.color, black, this.q.low), { max: 16 }); this.g.base = B.base.color; this.g.onTile = (t, o) => this.dress(t, o); this.initTrees(); this.scenery = new Scenery(this); step(.85);
    this.place(43.677 * RAD, -79.63 * RAD); step(1);
  }
  setQuality(all) { if (this.low !== !!this.q.low) { this.low = !!this.q.low; if (this.g) for (const m of [...this.g.tiles.values(), ...this.g.cap, ...this.g.pool].map(t => (t.mesh || t).material)) { this.low ? m.defines = { ...m.defines, LOW: 1 } : delete m.defines?.LOW; m.needsUpdate = true; } } if (all) this.wide.resize(this.q.wide); }
  dispose() { for (const f of this.fields.values()) f.drop(); this.fields.clear(); this.scenery?.dispose(); this.g?.dispose(); this.scene.remove(this.group); this.waves?.dispose(); this.wide.dispose(); this.u.uDet.value?.dispose(); this.gone = true; for (const a of this.air?.all || []) if (a.padded) a.padded = true; }

  // ---- Where the flight is ----
  // Starts a new chart at a place. Everything that was built for the old one is moved over or dropped
  place(lat, lon, turn = 0) { this.chart = new Chart(lat, lon, turn); this.E.uOff.value.set(0, 0); this.moves++; this.reset(); }
  // Moves the chart to scene point (x, z). Returns nothing: every other thing in the scene has to move by (-x, -z) as well
  move(x, z) { this.chart = this.chart.moved(x, z); const o = this.E.uOff.value; o.x += x; o.y += z; if (hypot(o.x, o.y) > 4e5) { o.x %= 59 * 1900; o.y %= 59 * 1900; } this.moves++; this.reset(); }
  reset() { for (const f of this.fields.values()) f.set(); this.scenery?.set(); this.wide.at.x = 1e9; this.rewarm = true; this.list(); }
  ll(x, z) { return this.chart.ll(x, z, this.t); }
  height(x, z) { return this.groundAt(this.chart.ll(x, z, this.t)); }
  // Ground height at [latitude, longitude], also around the poles
  groundAt(g) { return offMap(g[0]) ? Ground.capHeight(this.store, g[0], g[1]) : this.ground(mercX(g[1]), mercY(g[0])); }
  // Around the poles there is ice to land on
  wetAt(g) { return !offMap(g[0]) && this.wet(mercX(g[1]), mercY(g[0])); }
  // Ground height at a map position. Without height data yet, airfields still have their level ground
  ground(mx, my) { const S = this.store; let h = S.at(mx, my); if (S.best < 9) for (const p of S.padsAt(9, floor((((mx % 1) + 1) % 1) * 512), clamp(floor(my * 512), 0, 511))) h = p.at(mx, my, h); return h; }
  // Tiles that say what covers the ground. z 13 has everything, coarser ones serve far away
  mask(z, x, y, pr) { const S = this.store, n = 2 ** z; x = ((x % n) + n) % n; if (y < 0 || y >= n) return null; return S.shapes('ground', z, x, y, [z > 12 ? 512 : 256], pr, (r, e) => { e.got = r; if (r) { e.data = r.mask; e.n = r.n; const t = e.tex = new T.DataTexture(r.mask, r.n, r.n); t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; e.drop = () => t.dispose(); } (e.then_ || []).forEach(f => f(r)); e.then_ = null; }); }
  // Buildings of one tile (zoom 14)
  block(z, x, y, pr) { return this.store.shapes('buildings', z, x, y, [round2(2 * PI * 6378137 / 2 ** z * Math.cos(unY((y + .5) / 2 ** z)) * 100) / 100], pr, (r, e) => { e.got = r; (e.then_ || []).forEach(f => f(r)); e.then_ = null; }); }
  maskOf(mx, my, pr = 1) { return this.mask(13, floor(mx * 8192), floor(my * 8192), pr); }
  maskAt(mx, my, c) { const i = floor(mx * 8192), j = floor(my * 8192); let e = this.lm; if (!e || e.i !== i || e.j !== j || e.gone) { e = this.store.vec.get(`ground 13 ${((i % 8192) + 8192) % 8192} ${j}`); if (!e?.data) return 0; e.i = i; e.j = j; this.lm = e; } e.used = this.store.frame; const n = e.n; return e.data[(min(n - 1, floor((my * 8192 - j) * n)) * n + min(n - 1, floor((mx * 8192 - i) * n))) * 4 + c] / 255; }
  wet(mx, my) { const i = floor(mx * 8192), j = floor(my * 8192), e = this.store.vec.get(`ground 13 ${((i % 8192) + 8192) % 8192} ${j}`); if (e?.data) return this.maskAt(mx, my, 0) > .5; const c = this.coast(mx, my); return c < -3 || c < 4 && this.store.at(mx, my) < .3; }
  surface(x, z) { for (const f of this.fields.values()) if (f.state === 'on') { const q = f.in(x, z); if (abs(q[0]) < 8000 && abs(q[1]) < 8000) for (const p of f.w.paved) { const i = (q[0] - p.x) / p.r + .5, j = (q[1] - p.z) / p.r + .5; if (i > 0 && i < 1 && j > 0 && j < 1 && p.d[floor(j * p.n) * p.n + floor(i * p.n)]) return 'runway'; } } return this.wetAt(this.chart.ll(x, z, this.t)) ? 'water' : 'grass'; }
  hit(p) { for (const f of this.fields.values()) if (f.state === 'on') { const q = f.in(p.x, p.z); if (abs(q[0]) < 8000 && abs(q[1]) < 8000 && World.prototype.hit.call(f.w, { x: q[0], y: p.y, z: q[1] })) return true; } return this.scenery?.hit(p) || false; }

  // ---- Airports ----
  field(a) { const id = codeOf(a); let f = this.fields.get(id); if (!f) { f = new Field(this, a); this.fields.set(id, f); f.set(); f.ready = f.load(true).catch(e => { console.warn('Airport', id, e); f.state = 'bad'; }).then(() => { this.list(); return f; }); } return f; }
  // Runway ends in the scene: airports that are built, and those of the route however far they are
  list() { const E = [], A = {}, R = []; for (const f of this.fields.values()) if (f.state === 'on') { E.push(...f.ends); A[f.id] = { name: f.a.name, x: f.x, z: f.z, a: f.a }; R.push(...f.runways); } for (const a of this.extra) { const id = codeOf(a); if (A[id]) continue; const L = farEnds(a, this.chart), p = this.chart.xz(a.lat, a.lon); if (!L.length) continue; E.push(...L); A[id] = { name: a.name, x: p[0], z: p[1], a }; } this.ends = E; this.data.airports = A; this.data.runways = R; this.listed = (this.listed || 0) + 1; }
  ahead(L) { this.extra = L.filter(Boolean); this.list(); }
  // An airport without a known runway still is a place: flights there begin in the air
  nowhere(a) { const p = this.chart.xz(a.lat, a.lon), id = codeOf(a), h = a.elev || 0; return { id: `${id} --`, ap: id, rwy: 'none', x: p[0], z: p[1], sx: p[0], sz: p[1], crs: 0, len: 0, full: 0, w: 30, elev: h, none: true, off: s => [p[0], p[1] - s], at: (t, s) => [p[0] + s, p[1] - t] }; }
  // In front of the largest hangar door that opens to paved ground
  // The helipad for a helicopter: large enough, clear of buildings and parked aircraft, and near the chosen runway end e
  padStand(ap, s, e) {
    const q = this.fields.get(ap); if (q?.state !== 'on' || !q.pads?.length) return null; const R = s.size / 2, S = q.w.fields.ap[q.id]?.stands || []; let b = null;
    for (const p of q.pads) { const [x, z] = q.out([p.x, p.z]), y = this.height(x, z) + 2.5; if (this.surface(x, z) === 'water' || [[0, 0], [R, 0], [-R, 0], [0, R], [0, -R]].some(([i, j]) => this.hit({ x: x + i, y, z: z + j })) || S.some(t => hypot(t.x - p.x, t.z - p.z) < R + (t.r || 15))) continue; const k = hypot(x - e.x, z - e.z) + (p.r < R * .6 ? 1e5 - p.r * 1e3 : 0); if (!b || k < b[0]) b = [k, x, z, p.h + q.n]; }
    if (!b) return null; let h = b[3]; const d = wrap(e.crs - h); h += Math.round(d / (PI / 2)) * PI / 2; return { x: b[1], z: b[2], h };
  }
  hangarStand(ap, s) { const q = this.fields.get(ap); if (q?.state !== 'on' || !q.hangars?.length) return null; let b = null; for (const g of q.hangars) { const n = g.length / 2; let cx = 0, cz = 0; for (let i = 0; i < n; i++) { cx += g[i * 2] / n; cz += g[i * 2 + 1] / n; } for (let i = 0; i < n; i++) { const j = (i + 1) % n, x0 = g[i * 2], z0 = g[i * 2 + 1], dx = g[j * 2] - x0, dz = g[j * 2 + 1] - z0, l = hypot(dx, dz); if (l < s.b * .8) continue; const mx = x0 + dx / 2, mz = z0 + dz / 2; let nx = -dz / l, nz = dx / l; if ((mx - cx) * nx + (mz - cz) * nz < 0) { nx = -nx; nz = -nz; } const d = s.L / 2 + 5, x = mx + nx * d, z = mz + nz * d; if (q.w.surface(x, z) !== 'runway' || q.w.surface(mx + nx * (d + s.L * .7), mz + nz * (d + s.L * .7)) !== 'runway') continue; const k = l - abs(l - s.b * 1.4) * .5; if (!b || k > b[0]) b = [k, x, z, Math.atan2(nx, -nz)]; } } if (!b) return null; const o = q.out([b[1], b[2]]); return { x: o[0], z: o[1], h: b[3] + q.n, r: max(s.b, s.L) / 2 }; }
  // A small map around the aircraft: height, water, airports and the route
  get span() { return this.agl > 5000 ? 160000 : 40000; }
  chartOf(f) { const c = this.mini ||= Object.assign(document.createElement('canvas'), { width: 352, height: 352 }), p = f.pos, S = this.span; if (this.miniT-- > 0 && this.miniS === S && hypot(p.x - this.miniP[0], p.z - this.miniP[1]) < S / 60 && this.miniP[2] === this.moves && this.miniR === this.plan_?.().R) return c; this.miniR = this.plan_?.().R; this.miniT = 240; this.miniS = S; this.miniP = [p.x, p.z, this.moves]; const n = 88, g = c.getContext('2d'), s = this.miniC ||= Object.assign(document.createElement('canvas'), { width: n, height: n }), q = s.getContext('2d'), I = q.createImageData(n, n), H = new Float32Array(n * n), W = new Uint8Array(n * n), d = S / n; for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) { const l = this.chart.ll(p.x + (i + .5 - n / 2) * d, p.z + (j + .5 - n / 2) * d, this.t), mx = mercX(l[1]), my = mercY(l[0]), ice = offMap(l[0]); H[k] = ice ? this.groundAt(l) : this.store.at(mx, my, 11); W[k] = ice ? 2 : this.wet(mx, my) ? 1 : 0; } for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) { const h = H[k], l = clamp(1 + (H[min(n * n - 1, k + 1)] - h + H[min(n * n - 1, k + n)] - h) / d * -2.2, .55, 1.5), t = clamp(h / 2600, 0, 1), C = W[k] > 1 ? [150, 164, 176] : W[k] ? [38, 62, 84] : [(74 + 74 * t) * l, (92 + 22 * t) * l, (60 + 36 * t) * l]; I.data.set([...C, 255], k * 4); } q.putImageData(I, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(s, 0, 0, 352, 352); const X = v => [(v[0] - p.x) / S * 352 + 176, (v[1] - p.z) / S * 352 + 176], R = this.plan_?.(); if (R?.seg.length) onChart(g, R, X, { font: 19, w: 3.5 }); const L = this.chart.ll(p.x, p.z, [0, 0]); g.font = '600 19px "Barlow Condensed",sans-serif'; g.textBaseline = 'middle'; let m = 0; for (const [, a] of this.air.near(L[0], L[1], S * .7, a => a.type === 'L' || a.type === 'M' || S < 5e4 && a.rw.some(r => r.ok))) { if (m++ > 14) break; const [x, y] = X(this.chart.xz(a.lat, a.lon)); if (x < 0 || y < 0 || x > 352 || y > 352) continue; g.fillStyle = '#fff'; g.fillRect(x - 6, y - 2, 12, 4); g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 3; const t = a.iata || codeOf(a); g.strokeText(t, x + 9, y); g.fillText(t, x + 9, y); } return c; }
  route() { return this.route_?.() || []; }
  // What the rest of the game asks of the airfields
  facade() { const f = this.fields, on = id => { const q = f.get(id); return q?.state === 'on' ? q : null; }, W = this; f.stand = (ap, s) => { const q = on(ap), p = q?.w.fields.stand(ap, s); if (!p) return null; const o = q.out([p.x, p.z]); return { x: o[0], z: o[1], h: p.h + q.n, r: p.r }; }; f.route = (p, e) => { const q = e.field || on(e.ap); if (!q?.w) return null; const l = q.in(p.x, p.z), g = q.w.ends.find(v => v.id === e.id), r = g && q.w.fields.route({ x: l[0], z: l[1], h: p.h - q.n, r: p.r }, g); return r && r.map(v => q.out(v)); }; f.update = (dt, cam, env, all) => { for (const q of f.values()) q.update(dt, cam, env, all); void W; }; }
  // Loads airports that come near and lets go of the ones left behind
  scout(p, v) {
    if ((this.sc = (this.sc || 0) - 1) > 0) return; this.sc = 30; const g = [...this.chart.ll(p.x, p.z, this.t)], A = this.air, agl = p.y - this.height(p.x, p.z); let busy = 0; for (const [id, f] of this.fields) { if (f.state === 'load') busy++; const d = near(g[0], g[1], f.a.lat, f.a.lon); f.dist = d; if (d > 62000 && f.state !== 'load' && !f.keep) { f.drop(); this.fields.delete(id); this.list(); } }
    if (busy) return; const fast = hypot(v?.x || 0, v?.z || 0) * 60, L = A.near(g[0], g[1], agl > 6000 ? 26000 : 42000, a => (a.rw.some(r => r.ok && r.len > 300) || a.type === 'L' || a.type === 'M') && a.type !== 'W').filter(([d, a]) => d < (a.type === 'L' ? 45000 : a.type === 'M' ? 30000 : agl > 3000 ? 7000 : 13000) + min(12000, fast)); let n = 0; for (const [d, a] of L) { if (n++ > (this.q.low ? 5 : 10) && a.type !== 'L') break; const k = codeOf(a); if (!this.fields.has(k)) { this.field(a); break; } void d; }
  }

  // ---- Drawing ----
  // Water, woods and roads for one tile of ground
  dress(t, o) {
    const z = t.z; if (t.mkF && this.frame - t.mkF < 20 && t.mkDone) return; if (z < 7) { o.uMkOn.value = 0; return; } t.mkF = this.frame; const want = min(13, max(7, z - 1)); let e = null; const S = this.store; for (let q = want; q >= max(7, want - 4); q--) { const s = z - q, x = s >= 0 ? t.x >> s : t.x << -s, y = s >= 0 ? t.y >> s : t.y << -s; if (s < 0) continue; const m = q === want ? this.mask(q, x, y, (t.d || 0) / t.size + 1.2) : S.vec.get(`ground ${q} ${x} ${y}`); if (m?.tex) { m.used = S.frame; e = [m, q]; break; } }
    if (e) { const k = 2 ** -(z - e[1]); o.tMk.value = e[0].tex; o.uMk.value.set(k, k, t.x * k - floor(t.x * k), t.y * k - floor(t.y * k)); o.uMkOn.value = 1; t.mkDone = e[1] === want && (z < 15 || t.rd); } else { o.uMkOn.value = 0; o.tMk.value = this.black; }
    if (z >= 14 && !this.q.low) { const s = z - 14, x = t.x >> s, y = t.y >> s, w = t.size * 2 ** s, r = S.shapes('roads', 14, x, y, [round2(w), 1024], (t.d || 0) / t.size + 2, (b, e) => { e.got = b; if (!b) return; const q = e.tex = new T.Texture(b); q.colorSpace = T.SRGBColorSpace; q.flipY = false; q.premultiplyAlpha = false; q.generateMipmaps = true; q.minFilter = T.LinearMipmapLinearFilter; q.anisotropy = 4; q.needsUpdate = true; e.drop = () => { b.close?.(); q.dispose(); }; }); r.used = S.frame; if (r.tex) { const k = 2 ** -s; o.tRd.value = r.tex; o.uRd.value.set(k, k, t.x * k - floor(t.x * k), t.y * k - floor(t.y * k)); o.uRdOn.value = 1; t.rd = true; } else { o.uRdOn.value = 0; o.tRd.value = this.black; if (r.bad) t.rd = true; } } else o.uRdOn.value = 0;
  }
  // From the Earth's frame to the scene, for a camera above scene point (x, z): the ground under it lies level at its true height
  frameAt(x, z) { const f = this.fr = this.chart.frame(x, z), { X, Z, U, O } = f; return (this.F ||= new T.Matrix4()).set(X[0], X[1], X[2], x - (X[0] * O[0] + X[1] * O[1] + X[2] * O[2]), U[0], U[1], U[2], -(U[0] * O[0] + U[1] * O[1] + U[2] * O[2]), Z[0], Z[1], Z[2], z - (Z[0] * O[0] + Z[1] * O[1] + Z[2] * O[2]), 0, 0, 0, 1); }
  update(cam, dt) {
    this.frame++; const p = cam.position, S = this.store, F = this.frameAt(p.x, p.z), f = this.fr, eye = this.eye = [f.O[0] + f.U[0] * p.y, f.O[1] + f.U[1] * p.y, f.O[2] + f.U[2] * p.y], h = this.height(p.x, p.z), lod = this.q.lod * .95; this.agl = p.y - h; this.E.uLod.value = lod; this.u.uTime.value += dt; S.tick(); this.g.capUp();
    const fr = this.fru ||= new T.Frustum(); fr.setFromProjectionMatrix((this.pm ||= new T.Matrix4()).multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); if (S.changed.length) for (const t of S.changed) this.scenery.redo(t); this.g.update(eye, F, fr, lod, dt, { warm: this.warm, hg: max(0, h), budget: 5 });
    this.scenery.update(p, this.agl, this.warm, this.q); if (this.live) this.scout(p, this.vel);
    // The finest heights right under the aircraft come before anything else
    if (!offMap(this.chart.ll(p.x, p.z, this.t)[0])) { const g = this.t, x = mercX(g[1]) * 8192, y = mercY(g[0]) * 8192; if (this.agl < 6000) for (const [a, b] of [[0, 0], [.4, 0], [-.4, 0], [0, .4], [0, -.4]]) S.height(13, floor(x + a), floor(y + b), -1); if (this.vel && this.agl < 4000) { const q = this.chart.ll(p.x + this.vel.x * 25, p.z + this.vel.z * 25, this.t); S.height(13, floor(mercX(q[1]) * 8192), floor(mercY(q[0]) * 8192), -.5); } if (this.agl < 5000) this.mask(13, floor(x), floor(y), -.8); }
  }
  // Asks for the heights of all zooms around a place at once, instead of waiting for one level after the other
  prefetch(lat, lon) { if (offMap(lat)) return; const x = mercX(lon), y = mercY(lat); for (let z = 0; z <= 13; z++) { const n = 2 ** z, r = z > 11 ? 1 : 1; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) this.store.height(z, floor(x * n) + i, floor(y * n) + j, 13 - z + (i || j ? 14 : 0)); } }
  // How far there is something to see: beyond the horizon, up to the top of the highest mountains
  far(cam) { const h = max(10, cam.position.y); return min(3e6, max(3e5, sqrt(2 * R0 * h) * 1.05 + 25e4)); }
  light(cam, sky, warm) { const p = cam.position, g = max(0, this.height(p.x, p.z)); if (this.q.wide) this.wide.update(cam, sky.sun, g, warm || this.rewarm); this.rewarm = false; this.u.tLut.value = sky.lut.texture; if (p.y - g < 25000) this.waves.update(this.u.uTime.value, sky.w.dir, p.y - g); }
  updateLights() {}
  get tiles() { return {}; }
  set tiles(v) { void v; }
  // Everything the camera needs is here (or cannot be had)
  get settled() { return this.g.settled && !this.scenery.busy && ![...this.fields.values()].some(f => f.state === 'load'); }

  // ---- Sun and time ----
  // The sun over scene point (x, z) at this.date, as a direction in the scene
  sunAt(x, z, o = new T.Vector3()) { const s = sunEcef(this.date), f = this.chart.frame(x, z), d = a => a[0] * s[0] + a[1] * s[1] + a[2] * s[2]; return o.set(d(f.X), d(f.U), d(f.Z)).normalize(); }
  // Sets the date so that it is this hour of local solar time at a longitude, on the day that is given
  setHour(h, lon, day = new Date()) { const d = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate())); this.date = new Date(d.getTime() + (h - wrap(lon) / RAD / 15) * 36e5); return this.date; }
  hourAt(lon) { return (((this.date.getTime() / 36e5) % 24) + wrap(lon) / RAD / 15 + 48) % 24; }
}
const round2 = v => Math.round(v / 10) * 10;
export { codeOf, known, Leg };
void unX; void unY; void PI;
