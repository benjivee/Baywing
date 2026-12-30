// The ground of an airport for the traffic: stands, taxi routes from the stands to the runways and back, and who may go first.
// Taxiways and stands are the real ones from OpenStreetMap, as the airport is built from them. Everything here is in metres on the
// airport's own flat map (Field.in and Field.out change to the scene and back).
import { FLEET } from '../../fleet.js';
const { min, max, abs, sin, cos, atan2, hypot, PI, floor, ceil, sqrt } = Math, clamp = (x, a, b) => min(b, max(a, x)), wrap = a => a - 2 * PI * Math.round(a / (2 * PI)), hdg = (dx, dz) => atan2(dx, -dz);

export class Taxi {
  constructor(field) {
    const w = field.w, F = this.F = w.fields; this.field = field; this.nodes = F.nodes; this.used = new Map(); this.planes = new Set(); const ap = this.ap = F.ap[field.id]; this.rw = w.ends.filter((e, i) => i % 2 === 0 || !w.ends.some(q => q !== e && abs(q.full - e.full) < 1 && w.ends.indexOf(q) < i && hypot(q.x - e.off(e.full)[0], q.z - e.off(e.full)[1]) < 200)); this.ends = w.ends;
    this.on = this.nodes.map(n => this.strip(n.x, n.z, 10)); this.ok = this.nodes.length > 6; this.stands = this.ok ? this.find() : [];
  }
  // Which runway a point is on (index), or -1. more: metres beside the paving that still count
  strip(x, z, more = 0) { for (let i = 0; i < this.rw.length; i++) { const e = this.rw[i], o = e.off(0), fx = sin(e.crs), fz = -cos(e.crs), t = (x - o[0]) * fx + (z - o[1]) * fz, s = (z - o[1]) * fx - (x - o[0]) * fz; if (t > -40 - more && t < e.full + 40 + more && abs(s) < e.w / 2 + more) return i; } return -1; }
  pairOf(id) { const e = this.ends.find(q => q.id === id); if (!e) return -1; let b = -1, bs = 1e9; this.rw.forEach((r, i) => { const m = r.off(r.full / 2), n = e.off(e.full / 2), d = hypot(m[0] - n[0], m[1] - n[1]); if (d < bs) { bs = d; b = i; } }); return b; }
  // Nearest point of a taxiway
  line(x, z, most = 260) { let b = null; for (const s of this.F.seg) { if (min(s.a[0], s.b[0]) - x > most || x - max(s.a[0], s.b[0]) > most || min(s.a[1], s.b[1]) - z > most || z - max(s.a[1], s.b[1]) > most) continue; const [t, d] = this.F.near(s, [x, z]); if (d < most && (!b || d < b.d)) b = { d, x: s.a[0] + (s.b[0] - s.a[0]) * t, z: s.a[1] + (s.b[1] - s.a[1]) * t, s }; } return b; }
  // Stands that are free of buildings and of the aircraft that stand there for show
  find() {
    const A = this.ap, W = this.field.w.data.ex, near = (x, z) => { let b = 1e9; for (const e of W) { if (abs(e[1] - x) > 500 || abs(e[2] - z) > 500) continue; let inn = false; for (let i = 1, j = e.length - 2; i < e.length; j = i, i += 2) { const x0 = e[j], z0 = e[j + 1], x1 = e[i], z1 = e[i + 1], dx = x1 - x0, dz = z1 - z0, t = clamp(((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz || 1), 0, 1); b = min(b, hypot(x0 + dx * t - x, z0 + dz * t - z)); if (z0 > z !== z1 > z && x < (x1 - x0) * (z - z0) / (z1 - z0) + x0) inn = !inn; } if (inn) return -1; } return b; }, out = [], G = [...(this.field.gates || []).map(g => ({ x: g.p[0], z: g.p[1], n: g.n })), ...A.park.map(p => ({ x: p.x, z: p.z, r: p.r, h: p.h, park: true }))], step = max(1, G.length / 140);
    for (let q = 0; q < G.length; q += step) { const g = G[floor(q)], l = this.line(g.x, g.z); if (!l || l.d < 6 || this.strip(g.x, g.z, 60) >= 0) continue; let ux = (g.x - l.x) / l.d, uz = (g.z - l.z) / l.d, d = l.d; const other = G.reduce((m, o) => o === g ? m : min(m, max(hypot(o.x - g.x, o.z - g.z), 1)), 90); let r = g.r || clamp(other * .5, 9, 36); if (d < r * 1.3 && !g.park) { const k = r * 1.3; void k; r = min(r, max(9, d / 1.3)); } let x = g.x, z = g.z; for (let i = 0; i < 12 && near(x, z) < r * .75; i++) { d -= 6; x = l.x + ux * d; z = l.z + uz * d; } if (d < r * 1.15 || near(x, z) < r * .6) continue;
      let c = 1e9; for (const s of A.stands) { const f = FLEET[s.id]; c = min(c, hypot(s.x - x, s.z - z) - max(f.b, f.L) / 2); } for (const o of out) c = min(c, hypot(o.x - x, o.z - z) - o.r); if (c < 9) continue; r = min(r, c - 1); out.push({ x, z, r, l, d, h: hdg(ux, uz), n: g.n || '', by: null, park: !!g.park }); } return out;
  }
  // Shortest way over the taxiways from a set of nodes. Runways cost extra, and so do pieces that somebody comes along the other way
  search(from, size) {
    const N = this.nodes, D = new Float64Array(N.length).fill(1e12), P = new Int32Array(N.length).fill(-1), Q = [], push = (n, d) => { let i = Q.push([d, n]) - 1; while (i) { const j = (i - 1) >> 1; if (Q[j][0] <= Q[i][0]) break; [Q[i], Q[j]] = [Q[j], Q[i]]; i = j; } }, pop = () => { const r = Q[0], l = Q.pop(); if (Q.length) { Q[0] = l; let i = 0; for (;;) { let j = i * 2 + 1; if (j >= Q.length) break; if (j + 1 < Q.length && Q[j + 1][0] < Q[j][0]) j++; if (Q[i][0] <= Q[j][0]) break; [Q[i], Q[j]] = [Q[j], Q[i]]; i = j; } } return r; }; void size;
    for (const [n, d] of from) if (d < D[n]) { D[n] = d; push(n, d); } while (Q.length) { const [d, n] = pop(); if (d > D[n]) continue; for (const [m, l] of N[n].e) { let c = l; if (this.on[n] >= 0 || this.on[m] >= 0) c = c * (this.on[n] === this.on[m] ? 6 : 1.5) + 60; if (this.used.get(`${m}>${n}`)) c += this.back ? 0 : 1800; if (this.back && this.used.get(`${n}>${m}`)) c += 1800; const t = d + c; if (t < D[m]) { D[m] = t; P[m] = n; push(m, t); } } } return { D, P };
  }
  ends_(l) { const out = []; this.nodes.forEach((n, i) => { const [, d] = this.F.near(l.s, [n.x, n.z]); if (d < 3) out.push([i, hypot(n.x - l.x, n.z - l.z)]); }); return out; }
  // From a stand to a runway end. Gives the way with its marks, or null. need: metres of runway that have to be left from where it joins
  out(st, e, r, need = 0) {
    this.back = false; const R = this.search(this.ends_(st.l), r), o = e.off(0), fx = sin(e.crs), fz = -cos(e.crs); let b = -1, bs = 1e9; for (let i = 0; i < this.nodes.length; i++) { if (R.D[i] > 1e11) continue; const n = this.nodes[i], t = (n.x - o[0]) * fx + (n.z - o[1]) * fz, s = abs((n.z - o[1]) * fx - (n.x - o[0]) * fz), q = max(0, t) + max(0, -t - 60) * 3 + max(0, s - e.w / 2) * 2.5 + R.D[i] * .05; if (t < e.full * .45 && (e.full - t > need || t < 200) && s < 160 && q < bs) { bs = q; b = i; } } if (b < 0) return null;
    const ids = []; for (let n = b; n >= 0; n = R.P[n]) ids.unshift(n); const L = ids.map(i => [this.nodes[i].x, this.nodes[i].z]), n = this.nodes[b], t = max(20, (n.x - o[0]) * fx + (n.z - o[1]) * fz), a = [st.l.x, st.l.z], nx = L.find(p => hypot(p[0] - a[0], p[1] - a[1]) > 8) || L.at(-1), dl = hypot(nx[0] - a[0], nx[1] - a[1]) || 1, back = min(45, r * 1.6), tail = [a[0] - (nx[0] - a[0]) / dl * back, a[1] - (nx[1] - a[1]) / dl * back];
    const push = this.smooth([[st.x, st.z], a, tail], r), way = this.smooth([tail, a, ...L, e.off(t + 40), e.off(t + 110)], r); way.push = push; way.ids = ids; this.mark(way, e, r); way.t0 = t + 110; return way;
  }
  // From a runway after landing to a stand. t: earliest place along the runway where it is slow enough to turn off
  into(e, t, st, r) {
    this.back = true; const R = this.search(this.ends_(st.l), r), o = e.off(0), fx = sin(e.crs), fz = -cos(e.crs), me = this.pairOf(e.id); let b = -1, bs = 1e9; for (let i = 0; i < this.nodes.length; i++) { if (this.on[i] !== me || R.D[i] > 1e11) continue; const n = this.nodes[i], k = (n.x - o[0]) * fx + (n.z - o[1]) * fz; if (k < t || k > e.full - 5) continue; const m = R.P[i] >= 0 ? this.nodes[R.P[i]] : null; if (m && this.on[R.P[i]] === me && hypot(m.x - n.x, m.z - n.z) > 12) continue; const turn = m ? abs(wrap(hdg(m.x - n.x, m.z - n.z) - e.crs)) : 0, q = R.D[i] + (k - t) * .6 + max(0, turn - 1.7) * 250; if (q < bs) { bs = q; b = i; } } this.back = false; if (b < 0) return null;
    const ids = []; for (let n = b; n >= 0; n = R.P[n]) ids.push(n); const L = ids.map(i => [this.nodes[i].x, this.nodes[i].z]), n = this.nodes[b], k = (n.x - o[0]) * fx + (n.z - o[1]) * fz, k0 = max(t - 60, k - 70), way = this.smooth([e.off(k0), e.off(max(k0 + 20, k - 25)), ...L, [st.l.x, st.l.z], [st.x, st.z]], r); way.ids = ids; way.t0 = k0; this.mark(way, e, r, true); return way;
  }
  // Rounds the corners and gives every point the speed it can be taxied at
  smooth(P, r) {
    const Q = [P[0]]; for (let i = 1; i < P.length; i++) if (hypot(P[i][0] - Q.at(-1)[0], P[i][1] - Q.at(-1)[1]) > 1.5) Q.push(P[i]); const X = [], Z = [], V = [], put = (x, z, v) => { const n = X.length; if (n && hypot(x - X[n - 1], z - Z[n - 1]) < .4) { V[n - 1] = min(V[n - 1], v); return; } X.push(x); Z.push(z); V.push(v); }, fast = r > 9 ? 9.5 : 7; put(...Q[0], fast);
    for (let i = 1; i < Q.length - 1; i++) { const a = Q[i - 1], b = Q[i], c = Q[i + 1], l1 = hypot(b[0] - a[0], b[1] - a[1]), l2 = hypot(c[0] - b[0], c[1] - b[1]), an = abs(wrap(hdg(b[0] - a[0], b[1] - a[1]) - hdg(c[0] - b[0], c[1] - b[1]))); if (an < .03) { put(...b, fast); continue; } const k = min(l1 * .48, l2 * .48, clamp(r * 1.6, 12, 42)), p = [b[0] + (a[0] - b[0]) / l1 * k, b[1] + (a[1] - b[1]) / l1 * k], q = [b[0] + (c[0] - b[0]) / l2 * k, b[1] + (c[1] - b[1]) / l2 * k], R = k / max(.05, Math.tan(an / 2)), v = clamp(sqrt(R * .7), 2.2, fast), n = max(2, ceil(an / .12)); for (let j = 0; j <= n; j++) { const t = j / n, u = 1 - t; put(u * u * p[0] + 2 * u * t * b[0] + t * t * q[0], u * u * p[1] + 2 * u * t * b[1] + t * t * q[1], v); } } put(...Q.at(-1), fast);
    const S = [0]; for (let i = 1; i < X.length; i++) S.push(S[i - 1] + hypot(X[i] - X[i - 1], Z[i] - Z[i - 1])); return { X, Z, V, S, len: S.at(-1) };
  }
  // Where the way meets runways: the last stop before its own one, and others that it crosses
  mark(w, e, r, inn) {
    const me = this.pairOf(e.id), runs = []; let cur = null; for (let s = 0; s <= w.len; s += 5) { const p = at(w, s), k = this.strip(p[0], p[1], 32); if (cur && cur.k === k) cur.b = s; else { if (cur) runs.push(cur); cur = k >= 0 ? { k, a: s, b: s } : null; } } if (cur) runs.push(cur); w.cross = []; const gap = r + 8; if (inn) { const f = runs[0]?.k === me ? runs.shift() : null; w.clear = f ? f.b + r : 0; } else { const f = runs.at(-1)?.k === me ? runs.pop() : null; w.hold = max(0, (f ? f.a : w.len - 150) - gap); } for (const q of runs) w.cross.push({ k: q.k, a: max(0, q.a - gap), b: q.b + r, ok: false });
  }
  // Books the pieces of a way, so that nobody is sent along them the other way
  book(p, w, on) { const M = this.used, I = w.ids; if (!I) return; for (let i = 1; i < I.length; i++) { const k = `${I[i - 1]}>${I[i]}`; const n = (M.get(k) || 0) + (on ? 1 : -1); if (n > 0) M.set(k, n); else M.delete(k); } void p; }
  // Does somebody use a piece of this way in the other direction?
  meets(w) { const I = w.ids || []; for (let i = 1; i < I.length; i++) if (this.used.get(`${I[i]}>${I[i - 1]}`)) return true; return false; }
  free(r, fn) { let b = null; for (const s of this.stands) if (!s.by && s.r >= r && (!fn || fn(s)) && (!b || s.r + (s.h_ || 0) < b.r + (b.h_ || 0))) b = s; return b; }
}
// Point of a way after s metres: x, z and heading
export function at(w, s) { const S = w.S; let i = 0, b = S.length - 1; while (b - i > 1) { const m = (i + b) >> 1; if (S[m] <= s) i = m; else b = m; } const l = S[i + 1] - S[i] || 1, k = clamp((s - S[i]) / l, 0, 1); return [w.X[i] + (w.X[i + 1] - w.X[i]) * k, w.Z[i] + (w.Z[i + 1] - w.Z[i]) * k, hdg(w.X[i + 1] - w.X[i], w.Z[i + 1] - w.Z[i]), min(w.V[i], w.V[i + 1])]; }
// The slowest speed that is wanted soon, so that braking begins in time
export function limit(w, s, v) { let m = at(w, s)[3]; for (let d = 6; d < 60 && s + d < w.len; d += 9) m = min(m, sqrt(at(w, s + d)[3] ** 2 + 2 * .7 * d)); return m; void v; }
