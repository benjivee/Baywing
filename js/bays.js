// Bomb bays: holes cut out of the skin with their doors, and how the bombs hang inside, for the aircraft that carry bombs inside the body.
// Places are measured in metres from the nose and the centre line. Real aircraft without a bay have no entry and carry everything under the wings.
import * as T from 'three';
import { V, clamp, stroke, frame, patch, cut, leaf, well, hinged, outSign, ram } from './mech.js';
import { Kit, propMat } from './props.js';
const D = Math.PI / 180, F0 = () => frame(V(), V(0, 0, 1), V(0, -1, 0)); // t runs to the left

// t: seconds to open   ej: speed in m/s at which the rack pushes the bomb away   b: the bays: m from and to along the body, x from and to across (two: one on each side), d how deep
//   gap: half the width of the walkway in the middle   lay: most layers   set: hung in groups of this many side by side and behind each other   deg: how far the doors open   rot: heavy bombs hang on a turning launcher   max(kg): most bombs inside, the rest goes under the wings
// Sizes come from general knowledge of each type, made to fit between the wheel wells of the model. The B-21's bay is a guess, since the real one is secret
export const BAYS = {
  f22: { t: .8, ej: 4, b: [{ m: [6.3, 9.85], x: [.05, .93], two: 1, d: .62 }] },
  f35: { t: .9, ej: 4, b: [{ m: [5.2, 8.75], x: [.08, .7], two: 1, d: .62 }] },
  su57: { t: 1, ej: 4, b: [{ m: [5.3, 9.1], x: [-.62, .62], d: .75 }, { m: [9.7, 13.5], x: [-.62, .62], d: .5 }] },
  x47b: { t: 1.1, ej: 3, b: [{ m: [3.3, 6.72], x: [.25, 1.08], two: 1, d: .6 }] },
  b2: { t: 2, ej: 2, b: [{ m: [6.2, 11.2], x: [.05, 1.6], two: 1, d: 1.75, rot: 1 }] },
  b21: { t: 2, ej: 2, b: [{ m: [5.8, 10.0], x: [-1.3, 1.3], d: 1.65, rot: 1 }] },
  b1b: { t: 2, ej: 2, b: [{ m: [7.0, 11.6], x: [-.84, .84], d: 1.75, rot: 1 }, { m: [12.1, 16.7], x: [-.86, .86], d: 1.75, rot: 1 }, { m: [24.6, 29.2], x: [-.86, .86], d: 1.7, rot: 1 }] },
  b52: { t: 2.6, ej: 1, max: kg => kg > 800 ? 8 : 27, b: [{ m: [17.8, 26.3], x: [-1.12, 1.12], d: 1.95, rot: 1, set: 3 }] },
  b17: { t: 2.8, ej: 0, b: [{ m: [5.2, 8.3], x: [-.76, .76], d: 2.05, gap: .13, deg: 78 }] },
  lanc: { t: 2.6, ej: 0, b: [{ m: [3.2, 12.2], x: [-.78, .78], d: 1.0, lay: 1 }] },
  moss: { t: 1.8, ej: 0, max: () => 2, b: [{ m: [2.7, 5.75], x: [-.46, .46], d: .95, lay: 1 }] },
  p8: { t: 1.6, ej: 2, b: [{ m: [23.2, 26.6], x: [-.78, .78], d: 1.15 }] },
};
export const ejects = s => BAYS[s.id]?.ej ?? (s.eng.type === 'prop' ? 0 : 2.5);

export function buildBays(b, s, { z0 }) {
  const K = BAYS[s.id]; if (!K) return; const F = F0(), list = [], doors = [];
  b.m.primer ||= new T.MeshStandardMaterial({ color: 0xc9ccc6, roughness: .6, metalness: .1, side: T.DoubleSide, envMapIntensity: .4 }); b.m.well ||= new T.MeshStandardMaterial({ color: 0x5d625c, roughness: .85, metalness: .05, envMapIntensity: .18 });
  for (const o of K.b) for (const q of o.two ? [1, -1] : [1]) {
    const x0 = q > 0 ? o.x[0] : -o.x[1], x1 = q > 0 ? o.x[1] : -o.x[0], s0 = z0 + o.m[0], s1 = z0 + o.m[1], mid = (x0 + x1) / 2, N = patch(b, F, [s0 - .05, s1 + .05, -x1 - .05, -x0 + .05]), skin = (x, z) => { const k = N.out(z, -x); return k === undefined ? undefined : -k; };
    // The roof is flat. It stays under the upper skin of the thinnest place
    let low = 1e9, top = 1e9; for (let i = 0; i <= 8; i++) for (let j = 0; j <= 4; j++) { const x = x0 + .02 + (x1 - x0 - .04) * j / 4, z = s0 + .02 + (s1 - s0 - .04) * i / 8, y = skin(x, z), u = N.inn(z, -x, .3); if (y !== undefined) low = Math.min(low, y); if (u !== undefined && -u > y + .1) top = Math.min(top, -u); }
    const roof = Math.min(low + o.d, Math.max(low + .35, top - .05)), lim = () => -roof, rect = (a, c) => [[s0, -c], [s1, -c], [s1, -a], [s0, -a]], hole = rect(x0, x1), face = cut(b, F, hole, lim); if (!face.length) continue; b.add(well(b, F, face, hole, lim).geometry, 'well');
    const near = (z, x) => { let k = 0, m = 1e9; for (const f of face) for (const v of f.L) { const e = (v[8] - z) ** 2 + (v[9] + x) ** 2; if (e < m) { m = e; k = v[10]; } } return -k; };
    for (const e of [-1, 1]) { const h = e > 0 ? x1 : x0, A = V(h, near(s0, h), s0), B = V(h, near(s1, h), s1), g = leaf(b, F, face, e > 0 ? rect(mid, x1) : rect(x0, mid), { th: clamp((x1 - x0) * .02, .014, .03), hinge: [A, B] }); if (!g) continue;
      const { h: G, ax } = hinged(b.root, g, A, B), far = V(mid, (A.y + B.y) / 2, (s0 + s1) / 2), wd = (x1 - x0) / 2, max = (o.deg || (o.two && Math.abs(h) < mid * q ? 86 : 98)) * D; ax.multiplyScalar(outSign(A, ax, far, F.n)); g.userData.inner.visible = false; const R = [];
      // Rams at both ends of each door push it from the end walls
      for (const [z, dz] of [[s0, .09], [s1, -.09]]) { const y = near(z + dz, h), an = V(h - e * .05, Math.min(roof - .06, y + wd * .75), z + dz), a0 = V(h - e * wd * .45, near(z + dz, h - e * wd * .45) + .035, z + dz), l = an.distanceTo(a0), n = b.root.children.length, go = ram(b.root, b.m.strut, b.m.metal, clamp(wd * .035, .012, .03), l * .9, l * .95), M = b.root.children.slice(n); M.forEach(m => { m.visible = false; }); R.push({ go, an, a0: a0.sub(A), M }); }
      doors.push({ G, ax, max, A, R, inner: g.userData.inner });
    }
    if (o.gap) b.add(new T.BoxGeometry(o.gap * 1.5, .05, s1 - s0).translate(mid, low + .3, (s0 + s1) / 2), 'strut');
    list.push({ ...o, x0, x1, z0: s0, z1: s1, mid, roof, low, skin });
  }
  if (!list.length) return; const qd = new T.Quaternion(), tp = V();
  b.bays = { list, t: K.t, doors, load: null, k: 0, max: K.max, move(f) {
    const k = clamp(f.bayPos || 0, 0, 1); if (this.k === k) return; this.k = k; const on = k > .001, e = stroke(k); if (this.load) this.load.visible = on;
    for (const d of doors) { d.inner.visible = on; qd.setFromAxisAngle(d.ax, d.max * e); d.G.quaternion.copy(qd); for (const r of d.R) { for (const m of r.M) m.visible = on; if (on) r.go(r.an, tp.copy(r.a0).applyQuaternion(qd).add(d.A)); } }
  } };
}

// The bombs in the bays. g: shape of one bomb, r and L: its radius and length. over: how many did not fit
export class BayLoad {
  constructor(bays, n, kg, g, r, L) {
    this.root = new T.Group(); this.root.visible = bays.k > .001; bays.load = this.root; this.B = []; const want = Math.min(n, bays.max?.(kg) ?? n); let todo = want; const N = bays.list.length;
    bays.list.forEach((b, i) => { const c = Math.ceil(todo / (N - i)), S = b.rot && kg > 800 ? this.drum(b, c, g, r, L) : this.grid(b, c, g, r, L); todo -= S.n; if (S.n) this.B.push(S); });
    this.n = this.left = want - todo; this.over = n - this.n; this.g = g; this.at = 0;
  }
  mesh(g, n, to) { const m = new T.InstancedMesh(g, propMat(), n); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; to.add(m); return m; }
  steel(k, to) { if (!k.g.length) return; const m = new T.Mesh(k.done(), propMat()); m.receiveShadow = true; to.add(m); }
  // Side by side, one behind the other and in layers under the roof
  grid(b, want, g, r, L) {
    const W = b.x1 - b.x0 - .06, l = b.z1 - b.z0 - .1, p = r * 2.14, na = Math.max(1, Math.min(b.set || 99, Math.floor(l / (L * 1.04)))), half = W / 2 - (b.gap || 0), nc = b.gap ? 2 * Math.max(1, Math.floor(half / p)) : Math.max(1, Math.floor(W / p)), top = b.roof - .13 - r, layers = Math.min(b.lay || 9, Math.max(1, Math.floor((top - b.low - .03) / p) + 1)), slots = c => { const S = [], dx = b.gap ? half / (c / 2) : Math.min(W / c, r * 3.2); for (let k = 0; k < layers; k++) for (let i = 0; i < na; i++) for (let j = 0; j < c; j++) { const x = b.mid + (b.gap ? (j < c / 2 ? -1 : 1) * (b.gap + dx * ((j < c / 2 ? j : j - c / 2) + .5)) : (j - (c - 1) / 2) * dx), y = top - k * p, z = b.z0 + .05 + l * (i + .5) / na; let ok = true; for (const e of [-.8, 0, .8]) for (const w of [-.42, 0, .42]) { const u = b.skin(x + e * r, z + w * L); if (u !== undefined && u > y - r * Math.sqrt(1 - e * e) - .015) ok = false; } if (ok || !k && want === 1) S.push({ x, y, z, k }); } return S; };
    let c = b.gap ? 2 : Math.min(nc, b.set || 1), S = slots(c); while (S.length < want && c < nc) { c += b.gap ? 2 : 1; S = slots(c); } const zm = (b.z0 + b.z1) / 2; S.sort((a, e) => a.k - e.k || Math.abs(a.z - zm) - Math.abs(e.z - zm) || Math.abs(a.x) - Math.abs(e.x) || a.x - e.x); S = S.slice(0, want); const n = S.length; if (!n) return { n };
    // The lowest go first, from alternate sides
    S.sort((a, e) => e.k - a.k); const M = this.mesh(g, n, this.root), t = new T.Matrix4(), k = new Kit(); S.forEach((q, i) => { M.setMatrixAt(i, t.makeTranslation(q.x, q.y, q.z)); q.i = i; k.box(.09, .06, Math.min(.8, L * .4), q.x, q.y + r + .005, q.z, '#6f756f'); for (const e of [-.14, .14]) k.box(r * 1.5, .025, .03, q.x, q.y + r * .93, q.z + e * L, '#4c514d'); for (const e of q.k ? [-1, 1] : []) k.box(.022, p * q.k + .06, .05, q.x + e * r * .98, q.y + r * .6, q.z, '#6f756f'); if (!q.k) k.box(.07, Math.max(.02, b.roof - q.y - r - .06), Math.min(1, L * .5), q.x, q.y + r + .06, q.z, '#5f655f'); }); this.steel(k, this.root); let side = 0; const next = () => { const o = S.find(q => !q.gone); return S.find(q => !q.gone && q.k === o.k && Math.sign(q.x - b.mid) !== side) || o; };
    return { n, left: n, take: () => { const q = next(), p_ = V(q.x, q.y, q.z); q.gone = true; side = Math.sign(q.x - b.mid); M.setMatrixAt(q.i, t.makeScale(0, 0, 0)); M.instanceMatrix.needsUpdate = true; return p_; }, ready: () => true, step() {}, fill() { S.forEach(q => { q.gone = false; M.setMatrixAt(q.i, t.makeTranslation(q.x, q.y, q.z)); }); M.instanceMatrix.needsUpdate = true; } };
  }
  // Eight round a drum that turns the next one to the bottom
  drum(b, want, g, r, L) {
    const n = Math.min(8, want), R = r / Math.sin(22.5 * D) * 1.05, y = Math.max(b.roof - .06 - R - r, b.low + .05 + R + r), z = (b.z0 + b.z1) / 2, G = new T.Group(), k = new Kit(), a = i => i * Math.PI / 4, t = new T.Matrix4(), M = this.mesh(g, 8, G); G.position.set(b.mid, y, z); this.root.add(G); k.cyl(R * .42, L * .95, 0, 0, 0, '#8d9397', 'z', 16);
    for (let i = 0; i < 8; i++) { const s = Math.sin(a(i)), c = -Math.cos(a(i)), h = R - r; for (const e of [-.16, .16]) k.rod([s * R * .4, c * R * .4, e * L], [s * h, c * h, e * L], .035, '#6f756f'); } this.steel(k, G); const w = new Kit(); for (const e of [-1, 1]) w.box(.12, b.roof - y, .08, b.mid, y, z + e * L * .5, '#5f655f'); this.steel(w, this.root);
    // Slot i comes to the bottom when the drum has turned by its own angle
    const put = i => M.setMatrixAt(i, i < n ? t.makeTranslation(Math.sin(a(i)) * R, -Math.cos(a(i)) * R, 0) : t.makeScale(0, 0, 0)), O = { n, left: n, i: 0, want: 0, ang: 0 }; for (let i = 0; i < 8; i++) put(i);
    O.take = () => { M.setMatrixAt(O.i, t.makeScale(0, 0, 0)); M.instanceMatrix.needsUpdate = true; O.i++; O.want = O.i < n ? -a(O.i) : O.want; return V(b.mid, y - R, z); }; O.ready = () => Math.abs(O.want - O.ang) < 1e-3; O.step = dt => { if (O.ready()) return; const d = O.want - O.ang; O.ang += clamp(d, -dt * 1.5, dt * 1.5); G.rotation.z = O.ang; }; O.fill = () => { O.i = O.want = O.ang = 0; G.rotation.z = 0; for (let i = 0; i < 8; i++) put(i); M.instanceMatrix.needsUpdate = true; }; return O;
  }
  // The bay that lets go next: the fullest one, taken in turn
  next() { let b = null; for (let i = 0; i < this.B.length; i++) { const q = this.B[(this.at + i) % this.B.length]; if (q.left > 0 && (!b || q.left > b.left)) b = q; } return b; }
  ready() { const b = this.next(); return !b || b.ready(); }
  take() { const b = this.next(); if (!b) return null; this.at = (this.B.indexOf(b) + 1) % this.B.length; b.left--; this.left--; return b.take(); }
  step(dt) { for (const b of this.B) b.step(dt); }
  fill() { this.left = this.n; this.at = 0; for (const b of this.B) { b.left = b.n; b.fill(); } }
}
