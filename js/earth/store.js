// Keeps the map tiles that are needed now: ground heights, satellite pictures and shapes. Asks for the nearest first, never for
// too many at once, and forgets the ones that were not used for longest.
import * as T from 'three';
import { Request, RequestScheduler, RequestState, RequestType } from '../../vendor/cesium/cesium.js';
import { ELEV, IMAGERY, S3, OVERTURE } from './sources.js';
import { WORK } from './decode.js';
import { photosAt, photoOf } from './photos.js';
import { A as RE, near, mercX, mercY, unX, unY, RAD } from './geo.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, keyOf = (z, x, y) => (z * 131072 + y) * 131072 + x;
RequestScheduler.maximumRequests = 28; RequestScheduler.maximumRequestsPerServer = 6;

// Work in a second thread. Without one (old browsers) it happens here.
class Crew {
  constructor(n = 2) { this.w = []; this.job = new Map(); this.id = 0; this.i = 0; try { for (let k = 0; k < n; k++) { const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.onmessage = ({ data: m }) => { const j = this.job.get(m.id); if (!j) return; this.job.delete(m.id); m.e ? j.no(Object.assign(new Error(m.e), { status: m.status })) : j.yes(m.r); }; w.onerror = () => { this.dead = true; for (const j of this.job.values()) j.no(new Error('worker')); this.job.clear(); }; this.w.push(w); } } catch { this.dead = true; } }
  run(k, a) { if (this.dead || !this.w.length) { const c = new AbortController(), p = WORK[k](a, c.signal); p.stop = () => c.abort(); return p; } const id = ++this.id, w = this.w[this.i++ % this.w.length], p = new Promise((yes, no) => this.job.set(id, { yes, no })); w.postMessage({ id, k, a }); p.stop = () => w.postMessage({ stop: id }); return p; }
  end() { for (const w of this.w) w.terminate(); for (const j of this.job.values()) j.no(new Error('ended')); this.job.clear(); }
}

export class Store {
  // limits: how many heights and pictures are kept, in megabytes
  constructor({ mem = 420, aniso = 4, quad = 1 } = {}) { this.quad = quad; this.areas = new Map(); this.lost = {}; this.seen = {}; this.crew = new Crew(); this.mem = mem; this.aniso = aniso; this.elev = new Map(); this.img = new Map(); this.vec = new Map(); this.frame = 0; this.wait = 0; this.src = 0; this.fails = IMAGERY.map(() => 0); this.good = IMAGERY.map(() => 0); this.got = { elev: 0, img: 0, vec: 0, fail: 0 }; this.pads = new Map(); this.changed = []; this.down = 0; }
  end() { this.over = true; this.crew.end(); for (const t of this.img.values()) t.tex?.dispose(); for (const c of this.vec.values()) c.drop?.(); this.elev.clear(); this.img.clear(); this.vec.clear(); }
  // One request, when there is room for it. pr: smaller is sooner
  ask(map, k, url, job, pr, done) {
    let e = map.get(k); if (e) { e.used = this.frame; e.pr = pr; return e; } e = { used: this.frame, pr, ok: false, k, pic: map === this.img }; map.set(k, e); this.retry(e, url, job, done); return e;
  }
  retry(e, url, job, done, n = 0) {
    const go = () => { if (this.over || e.gone) return; let run; const rq = new Request({ url, type: RequestType.IMAGERY, throttle: true, throttleByServer: true, priorityFunction: () => e.pr + (this.frame - e.used > 3 ? 1e3 : 0), requestFunction: () => { this.wait++; run = this.crew.run(...job); return run; }, cancelFunction: () => run?.stop?.() });
      const p = RequestScheduler.request(rq); e.rq = rq; if (!p) { e.held = go; return; } e.held = null; p.then(r => { this.wait--; if (this.over || e.gone) return r?.close?.(); e.ok = true; e.at = performance.now(); this.down = 0; done(r, e); }, er => { if (run) this.wait--; if (this.over || e.gone) return; if (er === undefined || rq.cancelled || rq.state === RequestState.CANCELLED || /abort|cancel/i.test(er?.message)) { e.held = go; return; } this.got.fail++; const none = er?.status === 404 || er?.status === 403 || er?.status === 400; if (!none) this.down++; if (none || n > (e.pic && !this.good[this.src] ? 0 : 4)) { e.bad = true; e.when = performance.now(); done(null, e); return; } setTimeout(() => this.retry(e, url, job, done, n + 1), 900 * 2 ** n); }); };
    go();
  }
  // Every frame: hands waiting requests to the network and clears the shelves
  tick() {
    this.frame++; const L = []; for (const m of [this.elev, this.img, this.vec]) for (const e of m.values()) if (e.held && this.frame - e.used < 4) L.push(e); L.sort((a, b) => a.pr - b.pr); for (const e of L.slice(0, 40)) e.held?.(); RequestScheduler.update(); if (this.frame % 60) return; this.queue = L.length;
    const trim = (m, max, drop) => { for (const [k, e] of m) if (e.held && this.frame - e.used > 600) { e.gone = true; m.delete(k); } if (m.size <= max) return; const O = [...m.entries()].filter(([, e]) => (e.ok || e.bad) && this.frame - e.used > 240).sort((a, b) => a[1].used - b[1].used); for (const [k, e] of O.slice(0, m.size - max)) { e.gone = true; drop(e); m.delete(k); } };
    trim(this.elev, Math.round(this.mem * .3 / .5), () => {}); let mb = 0; for (const e of this.img.values()) mb += e.mb || 0; this.mb = mb; const room = this.mem * (this.quad ? 1.5 : .55); trim(this.img, mb > room ? Math.floor(this.img.size * room / mb) : 1e9, e => { if (!e.tex) return; e.tex.gone = true; e.tex.image?.close?.(); e.tex.dispose(); }); trim(this.vec, Math.round(this.mem * .4), e => e.drop?.()); for (const m of [this.elev, this.img, this.vec]) for (const [k, e] of m) if (e.bad && !e.none && performance.now() - e.when > 60000) m.delete(k);
  }

  // ---- Heights ----
  // The raw tile with its airfields made level: 256 x 256 points, each the middle of a pixel
  height(z, x, y, pr = 0) { const n = 2 ** z; x = ((x % n) + n) % n; if (y < 0 || y >= n) return null; return this.ask(this.elev, keyOf(z, x, y), ELEV.url(z, x, y), ['elevation', [ELEV.url(z, x, y)]], pr, (d, e) => { e.z = z; e.x = x; e.y = y; if (d) { this.sea(d, z, x, y); e.raw = d; this.level(e); this.got.elev++; this.changed.push(e); } }); }
  // The sea bed is left out: water lies at zero. Land below the sea, such as the Dutch polders and the Dead Sea, keeps its height
  sea(d, z, x, y) { const s = 2 ** z * 256; let any = false; for (let i = 0; i < 65536 && !any; i += 7) any = d[i] < 0; if (!any && z > 6) for (let i = 0; i < 65536 && !any; i++) any = d[i] < 0; if (!any) return; const c = this.coast; for (let j = 0, k = 0; j < 256; j++) for (let i = 0; i < 256; i++, k++) if (d[k] < 0 && !(c && d[k] > -450 && c((x * 256 + i) / s, (y * 256 + j) / s) > 9)) d[k] = 0; }
  peek(z, x, y) { const n = 2 ** z, e = this.elev.get(keyOf(z, ((x % n) + n) % n, y)); if (e?.d) { e.used = this.frame; return e; } return null; }
  // Makes airfields level in a height tile. The real heights stay in raw
  level(e) {
    const { z, x, y } = e; if (z < 9) { e.d = e.raw; return; } const P = this.padsAt(z, x, y); if (!P.length) { e.d = e.raw; return; } const d = e.d = e.raw.slice(), s = 2 ** z * 256;
    for (const p of P) { const i0 = Math.max(0, Math.floor((p.x0 * s) - x * 256)), i1 = Math.min(255, Math.ceil((p.x1 * s) - x * 256)), j0 = Math.max(0, Math.floor((p.y0 * s) - y * 256)), j1 = Math.min(255, Math.ceil((p.y1 * s) - y * 256)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * 256 + i; d[k] = p.at((x * 256 + i + .5) / s, (y * 256 + j + .5) / s, d[k]); } }
  }
  // pad: {x0, x1, y0, y1 in map units, at(x, y, h)}. Kept by zoom-9 tile
  addPad(p, fresh) { p.keys = []; for (let j = Math.floor(p.y0 * 512); j <= Math.floor(p.y1 * 512); j++) for (let i = Math.floor(p.x0 * 512); i <= Math.floor(p.x1 * 512); i++) { const k = j * 512 + ((i % 512) + 512) % 512; let a = this.pads.get(k); if (!a) this.pads.set(k, a = []); a.push(p); } if (fresh) for (const e of this.elev.values()) if (e.raw && e.z >= 9) { const s = 2 ** e.z; if (p.x1 * s > e.x && p.x0 * s < e.x + 1 && p.y1 * s > e.y && p.y0 * s < e.y + 1) { this.level(e); this.changed.push(e); } } }
  padsAt(z, x, y) { const s = 2 ** (z - 9), a = this.pads.get(Math.floor(y / s) * 512 + Math.floor(x / s)) || []; const n = 2 ** z; return a.filter(p => p.x1 * n > x && p.x0 * n < x + 1 && p.y1 * n > y && p.y0 * n < y + 1); }

  // Height at a corner between four pixels (i, j count pixels over the whole map at zoom z). NaN when it is not here yet
  node(z, i, j) {
    const n = 2 ** z * 256; if (j <= 0) j = 1; if (j >= n) j = n - 1; i = ((i % n) + n) % n; const u = i & 255, v = j & 255, x = i >> 8, y = j >> 8;
    if (u && v) { const e = this.last?.z === z && this.last.x === x && this.last.y === y && !this.last.gone ? this.last : this.last = this.peek(z, x, y); if (!e) return NaN; const d = e.d, k = v * 256 + u; return (d[k] + d[k - 1] + d[k - 256] + d[k - 257]) / 4; }
    const px = (a, b) => { a = ((a % n) + n) % n; const e = this.peek(z, a >> 8, b >> 8); return e ? e.d[(b & 255) * 256 + (a & 255)] : NaN; }; return (px(i, j) + px(i - 1, j) + px(i, j - 1) + px(i - 1, j - 1)) / 4;
  }
  // Ground height at a map position, from the finest heights that are here. best: set to the zoom that was used
  at(mx, my, max = ELEV.max) { for (let z = max; z >= 0; z--) { const s = 2 ** z * 256, u = mx * s, v = my * s, i = Math.floor(u), j = Math.floor(v); if (!this.peek(z, ((i >> 8) % 2 ** z + 2 ** z) % 2 ** z, clamp(j >> 8, 0, 2 ** z - 1))) continue; const a = u - i, b = v - j, h = (this.node(z, i, j) * (1 - a) + this.node(z, i + 1, j) * a) * (1 - b) + (this.node(z, i, j + 1) * (1 - a) + this.node(z, i + 1, j + 1) * a) * b; if (h === h) { this.best = z; return h; } } this.best = -1; return 0; }

  // ---- Pictures ----
  key(z, x, y) { return keyOf(z, x, y); }
  get imagery() { return IMAGERY[this.src]; }
  // Pictures are twice as fine as the square of ground they cover (quad), except at low quality. top: finest square of the world picture
  get top() { const S = this.imagery; return S ? this.quad && !S.fine ? S.max - 1 : S.max : 0; }
  // Photos that cover the middle of a square, kept by zoom 14
  photos(z, x, y) { if (z < 14) return []; const s = 2 ** (z - 14), k = Math.floor(y / s) * 16384 + Math.floor(x / s); let L = this.areas.get(k); if (!L) { if (this.areas.size > 4000) this.areas.clear(); this.areas.set(k, L = photosAt(((k % 16384) + .5) / 16384 * 360 - 180, unY((Math.floor(k / 16384) + .5) / 16384) / RAD)); } return L.length ? L.filter(p => !this.lost[p.id]) : L; }
  // Photo services with a picture on the screen in the last seconds
  inUse() { const L = new Set(); for (const e of this.img.values()) if (e.id && this.frame - e.used < 200) L.add(e.id); return [...L].map(photoOf); }
  // Finest square that has a picture of its own here. early: while a flight loads, the world picture comes first and photos wait
  finest(z, x, y) { const t = this.top; if (this.early && z >= 14 && this.photos(z, x, y).length) return Math.min(z, t - this.quad); if (z <= t || this.src) return Math.min(z, t); let m = t; for (const p of this.photos(z, x, y)) m = Math.max(m, p.max - this.quad); return Math.min(z, m); }
  // close: four times as fine, for the ground right below
  image(z, x, y, pr, close) {
    const S = this.imagery; if (!S || y < 0 || y >= 2 ** z) return null; const up = close ? 2 : this.quad, src = this.src, L = z + up > S.max && !src ? this.photos(z, x, y).filter(p => p.max >= z + up).map(p => p.id) : []; if (z > this.top && !L.length) return null;
    const n = 2 ** up, P = L.length && photoOf(L[0]), url = P ? P.url(z + up, x * n, y * n) : S.url(z, x, y);
    return this.ask(this.img, keyOf(close ? z + 24 : z, x, y), url, ['picture', [z, x, y, n, src, L]], pr, (r, e) => {
      if (r) { for (const id of r.good) this.seen[id] = this.frame; for (const id of r.down) if (!this.seen[id] && (this.lost[id + '?'] = (this.lost[id + '?'] || 0) + 1) >= 4) this.lost[id] = true; } if (!r?.b) { if (r) { e.bad = true; e.none = !r.down.length; e.when = performance.now(); } else if (src === this.src && !this.good[src] && ++this.fails[src] >= 3) { this.src++; for (const [k, q] of this.img) if (!q.ok) { q.gone = true; this.img.delete(k); } } return; }
      this.good[src]++; this.got.img++; const b = r.b, t = e.tex = new T.Texture(b); e.mb = b.width * b.height * 5.4e-6; e.photo = r.photo; e.id = r.id; t.colorSpace = T.SRGBColorSpace; t.flipY = false; t.anisotropy = this.aniso; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.needsUpdate = true; t.onUpdate = () => { t.onUpdate = null; b.close?.(); }; e.src = src; });
  }
  hasImage(z, x, y) { const e = this.img.get(keyOf(z, x, y)); if (e?.tex) { e.used = this.frame; return e; } return null; }

  // ---- Shapes ----
  shapes(kind, z, x, y, args, pr, done) { return this.ask(this.vec, `${kind} ${z} ${x} ${y}`, `${OVERTURE}/${kind}/${z}/${x}/${y}`, [kind, [z, x, y, ...args]], pr, done); }
  get busy() { return this.wait + (this.queue || 0); }
}
void S3; void RE; void RAD; void near; void unX; void unY;

// ---- Level ground for airfields ----
// R: runways with ends a, b (radians) and heights ea, eb. core: metres around a runway that are level, out: where the real ground begins again
export function padOf(lat, R, core, out) {
  const m = 2 * Math.PI * RE * Math.cos(lat), L = R.map(r => { const x = mercX(r.a[1]) * m, y = mercY(r.a[0]) * m; let X = mercX(r.b[1]) * m; if (X - x > m / 2) X -= m; if (x - X > m / 2) X += m; const Y = mercY(r.b[0]) * m, l = Math.hypot(X - x, Y - y) || 1; return { x, y, ux: (X - x) / l, uy: (Y - y) / l, l, a: r.ea, b: r.eb, w: (r.w || 30) / 2 }; });
  let x0 = 1e18, x1 = -1e18, y0 = 1e18, y1 = -1e18; for (const r of L) for (const t of [0, r.l]) { const X = r.x + r.ux * t, Y = r.y + r.uy * t; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
  const e = out + 60; return { x0: (x0 - e) / m, x1: (x1 + e) / m, y0: (y0 - e) / m, y1: (y1 + e) / m, lat, R,
    at(mx, my, h) { const X = mx * m, Y = my * m; let s = 0, w = 0, dm = 1e9; for (const r of L) { let dx = X - r.x; if (dx > m / 2) dx -= m; else if (dx < -m / 2) dx += m; const dy = Y - r.y, t = dx * r.ux + dy * r.uy, v = Math.abs(dy * r.ux - dx * r.uy), k = clamp(t, 0, r.l), d = Math.max(0, Math.hypot(t - k, v) - r.w), q = 1 / (d * d + 25) ** 2; s += (r.a + (r.b - r.a) * k / r.l) * q; w += q; if (d < dm) dm = d; } if (dm > out) return h; const p = s / w, near_ = 1 - smooth(core, out, dm), hill = dm < 45 ? 1 : 1 - smooth(14, 50, Math.abs(h - p)) * smooth(45, 130, dm); return h + (p - h) * near_ * hill; } };
}
