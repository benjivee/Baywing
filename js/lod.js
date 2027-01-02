// Simpler copies of things that stand in large numbers, for the distance. Each copy is made once and kept.
import * as T from 'three';
const made = new WeakMap(), TIERS = [[0, 0], [260, .22], [900, .8]]; // from how many metres away, and how coarse in metres: about one pixel on the screen
// Gives every corner that is used more than once a number, so that it is worked out once. cell > 0 also moves corners onto one another that lie closer together than that, and leaves out what has shrunk to nothing.
export function shrink(g, cell = 0) {
  const src = g.index ? g.toNonIndexed() : g, P = src.attributes.position, n = P.count, names = Object.keys(src.attributes), A = names.map(k => src.attributes[k]), size = 1 << Math.ceil(Math.log2(Math.max(16, n * 2))), mask = size - 1, mix = (h, v) => Math.imul(h ^ v, 0x01000193) >>> 0, slot = new Int32Array(size).fill(-1), id = new Int32Array(n); let H = mix;
  const X = Float32Array.from({ length: n * 3 }, (_, i) => i % 3 ? i % 3 === 1 ? P.getY(i / 3 | 0) : P.getZ(i / 3 | 0) : P.getX(i / 3 | 0));
  if (cell) { const cx = new Int32Array(n * 3); for (let i = 0; i < n * 3; i++) cx[i] = Math.round(X[i] / cell); for (let i = 0; i < n; i++) { let h = H(H(H(0x811c9dc5, cx[i * 3]), cx[i * 3 + 1]), cx[i * 3 + 2]); h ^= h >>> 15; for (let s = h & mask; ; s = s + 1 & mask) { const j = slot[s]; if (j < 0) { slot[s] = i; id[i] = i; break; } if (cx[j * 3] === cx[i * 3] && cx[j * 3 + 1] === cx[i * 3 + 1] && cx[j * 3 + 2] === cx[i * 3 + 2]) { id[i] = j; break; } } } for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) X[i * 3 + k] = X[id[i] * 3 + k]; slot.fill(-1); }
  const V = new Float32Array(n * 11); let w = 0; for (let a = 0; a < A.length; a++) { const q = A[a], m = q.itemSize; for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) V[i * 11 + w + k] = names[a] === 'position' ? X[i * 3 + k] : q.getComponent(i, k); w += m; if (w > 11) throw new Error('too many attributes'); }
  const Q = new Int32Array(n * 11); for (let i = 0; i < Q.length; i++) Q[i] = Math.round(V[i] * (cell ? 200 : 4000)); const I = [], first = [], num = new Int32Array(n);
  const find = i => { let h = 0x811c9dc5; for (let k = 0; k < w; k++) h = H(h, Q[i * 11 + k]); h ^= h >>> 15; for (let s = h & mask; ; s = s + 1 & mask) { const j = slot[s]; if (j < 0) { slot[s] = i; num[i] = first.length; first.push(i); return num[i]; } let same = true; for (let k = 0; k < w && same; k++) same = Q[j * 11 + k] === Q[i * 11 + k]; if (same) return num[j]; } };
  for (let i = 0; i + 2 < n; i += 3) { if (cell && (id[i] === id[i + 1] || id[i] === id[i + 2] || id[i + 1] === id[i + 2])) continue; I.push(find(i), find(i + 1), find(i + 2)); }
  const out = new T.BufferGeometry(); w = 0; for (let a = 0; a < A.length; a++) { const m = A[a].itemSize, D = new Float32Array(first.length * m); first.forEach((i, r) => { for (let k = 0; k < m; k++) D[r * m + k] = V[i * 11 + w + k]; }); out.setAttribute(names[a], new T.BufferAttribute(D, m)); w += m; }
  out.setIndex(I); out.computeBoundingSphere(); out.computeBoundingBox(); return out;
}
// The whole shape is exact, the others are made when they are first needed
const tier = (g, k) => { let L = made.get(g); if (!L) made.set(g, L = []); return L[k] ||= shrink(k > 1 ? tier(g, k - 1) : g, TIERS[k][1]); };
export class Lod {
  constructor() { this.L = []; this.i = 0; }
  // me: an InstancedMesh. at: where its copies stand, in the same measure as the camera given to update
  add(me, at) { const g = me.geometry; if (Object.values(g.attributes).reduce((s, a) => s + a.itemSize, 0) > 11) return; const q = { me, g, at, k: -1 }; this.L.push(q); return q; }
  // A few are looked at in each picture. all: every one, behind the loading picture
  update(c, all) {
    if (all) for (const q of this.L) for (let k = 0; k < TIERS.length; k++) tier(q.g, k); // nothing is left to make while taxiing
    let work = 0; for (let n = all ? this.L.length : Math.min(6, this.L.length); n > 0; n--) { const q = this.L[this.i = (this.i + 1) % this.L.length]; let d = 1e9; for (const p of q.at) d = Math.min(d, Math.hypot(p[0] - c.x, p[1] - c.y, p[2] - c.z)); let k = 0; while (k + 1 < TIERS.length && d > TIERS[k + 1][0] * (k + 1 > q.k ? 1.08 : .95)) k++; q.me.castShadow = d < 260; if (k === q.k) continue; if (!made.get(q.g)?.[k] && !all && work++) continue; q.k = k; q.me.geometry = tier(q.g, k); }
  }
}
