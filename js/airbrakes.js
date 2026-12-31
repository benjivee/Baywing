// Airbrakes, spoilers and split control surfaces, each where the real aircraft has them. The panels are cut out of the skin, so they
// carry its paint, lie flush when shut and turn about a hinge line on the airframe. Places are measured in metres from the nose and the centre line.
import * as T from 'three';
import { V, clamp, frame, patch, inset, cut, leaf, well, hinged, outSign, ram, bar } from './mech.js';
import { pick } from './fleet/all.js';
const D = Math.PI / 180, lerp = (a, b, t) => a + (b - a) * t;

// on: the side the panel lies on (u upper, d lower, s both flanks)   m: from and to along the fuselage   w: from and to across, for s the height
//   two: one on each side   max: degrees when fully open   deep: the panel is a whole half of a hollow tail, not a door over a well   tp: narrower at the free end
//   wing: [from, to] in metres of span and [from, to] of the chord
const AT = {
  f16: [{ on: 'u', m: [13.12, 14.36], w: [.6, .985], two: 1, max: 58, deep: 1, y: -.02 }, { on: 'd', m: [13.12, 14.36], w: [.6, .985], two: 1, max: 58, deep: 1, y: -.02 }],
  f15: [{ on: 'u', m: [8.1, 10.7], w: [-.52, .52], max: 45, tp: .8 }],
  f14: [{ on: 'u', m: [15.7, 17.3], w: [-.56, .56], max: 58 }, { on: 'd', m: [15.7, 17.3], w: [.06, .56], two: 1, max: 58 }],
  ef2k: [{ on: 'u', m: [6.9, 8.75], w: [-.38, .38], max: 52, tp: .85 }],
  gripen: [{ on: 's', m: [11.35, 12.4], w: [.05, .5], max: 55, cap: 1.2 }],
  mig29: [{ on: 'u', m: [14.2, 15.35], w: [-.42, .42], max: 56 }, { on: 'd', m: [14.2, 15.35], w: [-.42, .42], max: 60 }],
  mig31: [{ on: 'd', m: [8.0, 9.4], w: [1.15, 1.72], two: 1, max: 42 }],
  m2000: [{ on: 'u', wing: [[1.15, 1.6], [.2, .34]], two: 1, max: 62 }, { on: 'd', wing: [[1.15, 1.6], [.2, .34]], two: 1, max: 62 }],
  su25: [{ on: 'u', m: [8.7, 10.25], w: [6.9, 7.34], two: 1, max: 55, deep: 1, y: .28 }, { on: 'd', m: [8.7, 10.25], w: [6.9, 7.34], two: 1, max: 55, deep: 1, y: .28 }],
  av8b: [{ on: 'd', m: [9.9, 10.95], w: [-.27, .27], max: 66 }],
  tor: [{ on: 'u', m: [11.6, 13.2], w: [.3, .82], two: 1, max: 50 }],
  f111: [{ on: 'd', m: [8.4, 10.2], w: [-.62, .62], max: 70 }],
  a1: [{ on: 's', m: [5.55, 7.0], w: [-.28, .3], max: 72 }, { on: 'd', m: [5.55, 6.9], w: [-.2, .2], max: 72 }],
  x47b: [{ on: 'u', wing: [[3.2, 4.1], [.5, .64]], two: 1, max: 60 }, { on: 'd', wing: [[3.2, 4.1], [.5, .64]], two: 1, max: 60 }],
  u2: [{ on: 's', m: [11.3, 12.7], w: [-.3, .34], max: 50, cap: .9 }],
  x15: [{ on: 's', m: [13.75, 15.05], w: [.8, 2.05], max: 32, deep: 1, noram: 1 }, { on: 's', m: [13.75, 15.05], w: [-1.28, -.78], max: 32, deep: 1, noram: 1 }],
  x37b: [{ on: 'u', m: [7.0, 8.2], w: [-.3, .3], max: 55 }],
  hdjt: [{ on: 's', m: [12.0, 12.95], w: [-.5, .9], max: 50, deep: 1, noram: 1, beam: .38 }],
  f18: [{ on: 'u', m: [8.7, 9.35], w: [.98, 1.22], two: 1, max: 60 }],
};
// Wing spoilers: how many panels on each wing, which part of the span they take, and which only open on the ground (counted from the fuselage)
const ROW = {
  b738: { n: 6, g: [0, 5], a: .15, b: .62 }, b38m: { n: 6, g: [0, 5], a: .15, b: .62 }, p8: { n: 6, g: [0, 5], a: .15, b: .62 }, a320: { n: 5, g: [0, 4], a: .16, b: .74 }, a21x: { n: 5, g: [0, 4], a: .16, b: .74 }, a223: { n: 5, g: [0], a: .16, b: .72 },
  b744: { n: 6, g: [0, 5], a: .17, b: .68 }, b748: { n: 6, g: [0, 5], a: .17, b: .68 }, b77w: { n: 7, g: [0, 1], a: .14, b: .7 }, b779: { n: 7, g: [0, 1], a: .14, b: .66 }, b77f: { n: 7, g: [0, 1], a: .14, b: .7 }, b789: { n: 7, g: [0, 1], a: .14, b: .7 }, b76f: { n: 6, g: [0], a: .15, b: .68 },
  a333: { n: 6, g: [0], a: .15, b: .72 }, a339: { n: 6, g: [0], a: .15, b: .7 }, a332f: { n: 6, g: [0], a: .15, b: .72 }, a359: { n: 7, g: [0], a: .15, b: .72 }, a35k: { n: 7, g: [0], a: .15, b: .72 }, a388: { n: 8, g: [0, 1], a: .14, b: .72 }, e3: { n: 4, a: .18, b: .58 },
  c17: { n: 4, a: .18, b: .64 }, c5: { n: 6, g: [0, 1], a: .16, b: .68 }, a400: { n: 5, a: .2, b: .66 }, a124: { n: 8, g: [0, 1], a: .16, b: .72 }, a225: { n: 8, g: [0, 1], a: .22, b: .74 }, be200: { n: 4, a: .18, b: .6 },
  b52: { n: 7, a: .2, b: .6, gap: 3, max: 50 }, b1b: { n: 4, a: .16, b: .72, h: [.58, .74], max: 55 }, u2: { n: 2, a: .36, b: .52, max: 55 },
  cj4: { n: 3, g: [0], a: .2, b: .56 }, cx: { n: 5, g: [0], a: .18, b: .62 }, g75: { n: 3, g: [0], a: .2, b: .6 }, g650: { n: 3, g: [0], a: .2, b: .6 }, g700: { n: 3, g: [0], a: .2, b: .6 }, f7x: { n: 3, a: .2, b: .6 }, e55p: { n: 2, a: .22, b: .54 }, lj75: { n: 1, a: .28, b: .5 }, pc24: { n: 2, g: [0], a: .2, b: .56 },
};
Object.assign(AT, pick('at')); Object.assign(ROW, pick('row'));
// Control surfaces that open like a pair of jaws
const JAWS = { a10: ['ail', 55], b2: ['ail', 48], b21: ['ail', 48] };

const qd = new T.Quaternion(), tp = V();
// One panel. P: corners as points above each other along the frame, the first two at the hinge
function panel(b, own, o) {
  const F = frame(V(), V(0, 0, 1), o.n); F.cap = o.cap ?? Infinity; F.plain = !!o.deep; const at = p => F.st(p.x, p.y, p.z).slice(0, 2), poly = inset(o.P.map(at), 0), S = poly.map(p => p[0]), Q = poly.map(p => p[1]), s0 = Math.min(...S), s1 = Math.max(...S), t0 = Math.min(...Q), t1 = Math.max(...Q), H = [at(o.P[0]), at(o.P[1])], same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-3;
  const e = poly.findIndex((p, i) => { const q = poly[(i + 1) % poly.length]; return same(p, H[0]) && same(q, H[1]) || same(p, H[1]) && same(q, H[0]); }), N = patch(own, F, [s0 - .02, s1 + .02, t0 - .02, t1 + .02]), l = Math.max(.05, Math.hypot(poly[(e + 2) % 4][0] - poly[(e + 1) % 4][0], poly[(e + 2) % 4][1] - poly[(e + 1) % 4][1]));
  const mid = F.st(o.c?.x || 0, o.c?.y || 0, 0)[2], want = o.depth || clamp(l * .3, .05, .5), sm = N.out((s0 + s1) / 2, (t0 + t1) / 2) ?? 0, body = o.deep ? () => mid : (s, t) => { const u = N.out(s, t); if (u === undefined || Math.abs(u - sm) > l) return sm - .02; const i = N.inn(s, t) ?? u - want; return u - Math.min(want, Math.max(.02, (u - i) * .55)); };
  // On a wing the skin is nearly flat, so the floor of the well is a plane under it
  let lim = body; if (o.wing) { const mx = f => poly.map(p => [0, 1].map(k => p[k] + (poly.reduce((a, q) => a + q[k], 0) / 4 - p[k]) * f)), Z = mx(.15).map(([s, t]) => { const u = N.out(s, t); return u === undefined ? null : [s, t, u, u - (N.inn(s, t) ?? u)]; }).filter(Boolean); if (Z.length > 2) { const [A, B, C] = Z, d = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]), gs = ((B[2] - A[2]) * (C[1] - A[1]) - (C[2] - A[2]) * (B[1] - A[1])) / d, gt = ((B[0] - A[0]) * (C[2] - A[2]) - (C[0] - A[0]) * (B[2] - A[2])) / d, dp = Math.min(want, Math.max(.025, Math.min(...Z.map(z => z[3])) * .5)), k0 = Math.min(...Z.map(z => z[2] - gs * z[0] - gt * z[1])) - dp; lim = (s, t) => k0 + gs * s + gt * t; } }
  const th = o.deep ? .012 : clamp(l * .022, .01, .035), face = cut(own, F, poly, lim); if (!face.length) return null;
  const near = (s, t) => { let k = 0, m = 1e9; for (const f of face) for (const v of f.L) { const q = (v[8] - s) ** 2 + (v[9] - t) ** 2; if (q < m) { m = q; k = v[10]; } } return k; }, [p, q] = [poly[e], poly[(e + 1) % 4]], A = F.at(p[0], p[1], near(...p)), B = F.at(q[0], q[1], near(...q));
  const g = leaf(own, F, face, poly, { th, hinge: o.deep ? null : [A, B], rib: !o.deep, gap: o.gap ?? .003 }); if (!g) return null;
  const w = well(own, F, face, poly, lim, o.deep ? { edge: j => j === e, on: () => false, pipes: false } : { pipes: l > .5 }); own.add(w.geometry, 'well');
  const { h, ax } = hinged(own.root, g, A, B), r = [poly[(e + 2) % 4], poly[(e + 3) % 4]], far = F.at((r[0][0] + r[1][0]) / 2, (r[0][1] + r[1][1]) / 2, near((r[0][0] + r[1][0]) / 2, (r[0][1] + r[1][1]) / 2)), hid = [g.userData.inner]; ax.multiplyScalar(outSign(A, ax, far, F.n));
  // The ram that pushes it
  let arm = null, a0, an; if (l > .3 && !o.noram) { const M = f => { const s = lerp((p[0] + q[0]) / 2, (r[0][0] + r[1][0]) / 2, f), t = lerp((p[1] + q[1]) / 2, (r[0][1] + r[1][1]) / 2, f); return [s, t, near(s, t)]; }, [s, t, k] = M(.62), [u, v, k2] = M(.16), dp = Math.max(.03, Math.min(want * .8, k2 - lim(u, v) - .02)); a0 = F.at(s, t, k - th * 1.5); an = F.at(u, v, o.deep ? lerp(mid, k2, .25) : k2 - dp); const d = an.distanceTo(a0), rr = clamp(l * .022, .012, .05), n = own.root.children.length; arm = ram(own.root, own.m.strut, own.m.metal, rr, d * .9, d * .92); hid.push(...own.root.children.slice(n)); a0 = a0.clone().sub(A); }
  const M = { h, ax, A, max: (o.max || 45) * D, ground: !!o.ground, side: o.side || 0, me: h, move(f) {
    let k = o.ground ? clamp((f.spoilerPos - 1) / .4, 0, 1) * 1.35 : f.spoilerPos; const roll = o.roll && !f.onGround ? Math.max(0, f.surf.a * o.side) * .4 : 0; k = Math.max(k, roll); if (k === M.k) return; M.k = k; const v = k > .0005; for (const x of hid) x.visible = v; qd.setFromAxisAngle(ax, M.max * k); h.quaternion.copy(qd); if (arm && v) arm(an, tp.copy(a0).applyQuaternion(qd).add(A));
  } }; (b.brakes ||= []).push(M); return M;
}
// A control surface split along its middle into an upper and a lower half
function jaws(b, kind, max) {
  for (const a of b.anim) { if (a.kind !== kind) continue; const src = a.me, G = new T.Group(), k = a.ax.y / (a.ax.x || 1e-6); G.position.copy(src.position); const halves = [1, -1].map(u => { const g = src.geometry.clone(), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const m = P.getX(i) * k; if ((P.getY(i) - m) * u < .002) P.setY(i, m + u * .002); } g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere(); const me = new T.Mesh(g, src.material); me.castShadow = me.receiveShadow = true; const h = new T.Group(); h.add(me); const inn = new T.Mesh(g, b.m.jaw ||= new T.MeshStandardMaterial({ color: 0x8d9a80, roughness: .6, metalness: .1, side: T.BackSide })); inn.visible = false; h.add(inn); G.add(h); return { h, u, inn }; });
    src.removeFromParent(); b.root.add(G); a.me = G; const ax = a.ax.clone(); if (ax.x < 0) ax.negate(); const M = { me: G, side: a.side, move(f) { const p = f.spoilerPos; if (p === M.k) return; M.k = p; for (const { h, u, inn } of halves) { inn.visible = p > .001; h.quaternion.setFromAxisAngle(ax, -u * max * D * p); } } }; (b.brakes ||= []).push(M); }
}

export function buildBrakes(b, s, { WS, z0, hb }) {
  if (!s.brake || s.brake.surf && !AT[s.id]) return; const m = b.m; m.primer ||= new T.MeshStandardMaterial({ color: 0xc9ccc6, roughness: .6, metalness: .1, side: T.DoubleSide, envMapIntensity: .4 }); m.well ||= new T.MeshStandardMaterial({ color: 0x5d625c, roughness: .85, metalness: .05, envMapIntensity: .18 });
  if (JAWS[s.id]) return jaws(b, ...JAWS[s.id]);
  const at = x => { let i = 1; while (i < WS.length - 1 && x > WS[i].p.x) i++; const A = WS[i - 1], B = WS[i], t = (x - A.p.x) / (B.p.x - A.p.x || 1); return [lerp(A.p.z, B.p.z, t), lerp(A.c, B.c, t), lerp(A.p.y, B.p.y, t)]; }; // leading edge, chord and height of the wing
  for (const o of AT[s.id] || []) for (const q of o.on === 's' || o.two ? [1, -1] : [1]) {
    const n = o.on === 's' ? V(q, 0, 0) : V(0, o.on === 'u' ? 1 : -1, 0), base = { ...o, n, side: o.two || o.on === 's' ? q : 0 };
    if (o.wing) { const [[x0, x1], [h0, h1]] = o.wing, c = (x, h) => { const [l, w, y] = at(x); return V(q * x, y, l + w * h); }; panel(b, b, { ...base, P: [c(x0, h0), c(x1, h0), c(x1, h1), c(x0, h1)] }); continue; }
    const [m0, m1] = o.m, [w0, w1] = o.w, t = o.tp || 1, k = (w0 + w1) / 2, d = (w1 - w0) / 2, c = (w, z) => o.on === 's' ? V(0, w, z0 + z) : V(o.two ? q * w : w, 0, z0 + z); panel(b, b, { ...base, c: V(0, o.y || 0, 0), P: [c(w0, m0), c(w1, m0), c(k + d * t, m1), c(k - d * t, m1)] });
  }
  const B = (AT[s.id] || []).find(o => o.beam); if (B) b.add(bar(V(0, .18, z0 + B.m[0] - .05), V(0, B.beam, z0 + B.m[1] + .02), .035, 8), 'strut');
  const R = ROW[s.id]; if (!R || !WS) return; const [h0, h1] = R.h || [.6, .722], N = R.n + (R.gap ? .6 : 0), W = b.wings, x0 = hb * R.a, x1 = hb * R.b;
  for (let i = 0; i < R.n; i++) { const j = i + (R.gap && i >= R.gap ? .6 : 0), u = lerp(x0, x1, j / N) + .02, v = lerp(x0, x1, (j + 1) / N) - .02, ground = !!R.g?.includes(i), roll = !ground && i >= R.n / 2 - .5;
    for (const q of [1, -1]) { const own = W ? W[q > 0 ? 0 : 1] : b, c = (x, h) => { const [l, w, y] = at(x); return V(q * x, y, l + w * h); }; panel(b, own, { wing: 1, n: V(0, 1, 0), P: [c(u, h0), c(v, h0), c(v, h1), c(u, h1)], max: R.max || 37, ground, roll, side: q, depth: clamp(at(u)[1] * .03, .04, .22), gap: .004 }); } }
}
