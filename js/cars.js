// Road and airport vehicles with real shapes: smooth bodies with bonnet, windows, wheel arches, lamps and trim, gloss paint under a
// clear coat, and wheels that stay on the road while the body rolls and dips on its springs. One draw call for each kind. Fronts along -z. Metres.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const C = new T.Color(), PI = Math.PI;
// What a corner is made of: the shader looks this number up
export const MAT = { matt: 0, paint: 1, glass: 2, metal: 3, head: 4, tail: 5, red: 6, blue: 7, sign: 8, amber: 9 };

class Body {
  constructor() { this.g = []; }
  put(g, m, c = '#ffffff', wheel = null) {
    if (!g.attributes.normal) g.computeVertexNormals(); g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new Float32Array(n).fill(MAT[m]), w = new Float32Array(n * 3); C.set(c);
    for (let i = 0; i < n; i++) { a[i * 3] = C.r; a[i * 3 + 1] = C.g; a[i * 3 + 2] = C.b; if (wheel) w.set(wheel, i * 3); } g.setAttribute('color', new T.BufferAttribute(a, 3)); g.setAttribute('aM', new T.BufferAttribute(k, 1)); g.setAttribute('aW', new T.BufferAttribute(w, 3)); this.g.push(g); return this;
  }
  box(w, h, l, x, y, z, m, c, rot) { const g = new T.BoxGeometry(w, h, l); if (rot) g.rotateX(rot); return this.put(g.translate(x, y + h / 2, z), m, c); }
  cyl(r, h, x, y, z, m, c, ax = 'x', seg = 14) { const g = new T.CylinderGeometry(r, r, h, seg); if (ax === 'x') g.rotateZ(PI / 2); if (ax === 'z') g.rotateX(PI / 2); return this.put(g.translate(x, y, z), m, c); }
  // A skin over rings of points. what(i, j): material of the patch between ring i and i + 1, point j and j + 1, or null for none
  skin(R, what) {
    const by = new Map(), n = R[0].length; for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < n - 1; j++) { const m = what(i, j); if (m) { if (!by.has(m)) by.set(m, []); by.get(m).push(i, j); } }
    const P = [], I = []; for (const r of R) for (const p of r) P.push(...p); for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j; I.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const N = g.attributes.normal;
    for (const [m, L] of by) { const q = [], v = []; for (let k = 0; k < L.length; k += 2) { const a = L[k] * n + L[k + 1]; for (const b of [a, a + 1, a + n, a + 1, a + n + 1, a + n]) { q.push(P[b * 3], P[b * 3 + 1], P[b * 3 + 2]); v.push(N.getX(b), N.getY(b), N.getZ(b)); } } const e = new T.BufferGeometry(); e.setAttribute('position', new T.Float32BufferAttribute(q, 3)); e.setAttribute('normal', new T.Float32BufferAttribute(v, 3)); const [kind, col] = m.split(' '); this.put(e, kind, col || '#ffffff'); }
    return this;
  }
  // The same on both sides: half rings run from the sill on the right (+x) up to the middle
  shell(H, what) { const n = H[0].length; return this.skin(H.map(r => [...r, ...r.slice(0, -1).reverse().map(([x, y, z]) => [-x, y, z])]), (i, j) => what(i, j < n - 1 ? j : 2 * n - 3 - j)); }
  wheels(tr, zs, r, w, rim = '#a9adb0') { for (const z of zs) for (const s of [-1, 1]) { const W = [r, z, r], x = s * (tr - w / 2); this.cyl(r, w, x, r, z, 'matt', '#111213', 'x', 18); this.g.at(-1).attributes.aW.array.forEach((_, i, a) => { a[i] = W[i % 3]; }); const o = x + s * w / 2; this.cyl(r * .66, .02, o, r, z, 'metal', '#24272a', 'x', 16); this.g.at(-1).attributes.aW.array.forEach((_, i, a) => { a[i] = W[i % 3]; }); for (let k = 0; k < 5; k++) { const a = k * PI * .4, g = new T.BoxGeometry(.03, r * .6, r * .16).translate(0, r * .32, 0).rotateX(a).translate(o + s * .012, r, z); this.put(g, 'metal', rim, W); } } return this; }
  done() { const g = mergeGeometries(this.g); g.computeBoundingBox(); return g; }
}
const lerp = (a, b, t) => a + (b - a) * t, smooth = t => t * t * (3 - 2 * t);
// Height of an outline [[z, y], ...] at z
const at = (O, z) => { if (z <= O[0][0]) return O[0][1]; for (let i = 1; i < O.length; i++) if (z <= O[i][0]) return lerp(O[i - 1][1], O[i][1], smooth((z - O[i - 1][0]) / (O[i][0] - O[i - 1][0]))); return O.at(-1)[1]; };

// L, W: length and width. top: outline of bonnet and boot. cab: foot of the windscreen, its top, end of the roof, foot of the rear window. roof: height
// axles: z of the wheels. r: wheel radius. sill: height of the underside
function car(o) {
  const { L, W, top, cab, roof, axles, r, sill = .2, nose = .82, tail = .86, tuck = .74, paint = 'paint', pillars = 1, tw = .24 } = o, b = new Body(), h = L / 2, w = W / 2;
  const zs = new Set([-h, -h + .06, -h + .18, -h + .42, h - .42, h - .18, h - .06, h, ...cab]); for (let z = -h + .7; z < h - .5; z += .3) zs.add(z); for (const a of axles) for (let k = -4; k <= 4; k++) zs.add(a + k * r * .3); const Z = [...zs].sort((p, q) => p - q).filter((z, i, A) => !i || z - A[i - 1] > .035);
  const wide = z => { const f = (z + h) / L, e = f < .2 ? lerp(nose, 1, Math.sqrt(f / .2)) : f > .8 ? lerp(tail, 1, Math.sqrt((1 - f) / .2)) : 1; return w * e; };
  // The underside rises over each wheel to make an arch
  const arch = z => { let y = sill + (z < -h + .2 ? .10 * (1 - (z + h) / .2) : z > h - .3 ? .16 * (1 - (h - z) / .3) : 0); for (const a of axles) { const d = Math.abs(z - a) / (r * 1.22); if (d < 1) y = Math.max(y, r + Math.sqrt(1 - d * d) * r * 1.2); } return y; };
  const R = Z.map(z => { const W_ = wide(z), y1 = at(top, z), y0 = Math.min(arch(z), y1 - .12), H = y1 - y0, end = Math.min(1, Math.min(z + h, h - z) / .18), u = z === -h || z === h ? .86 : .94 + .06 * end; return [[W_ * .93, y0, z], [W_ * u, y0 + H * .22, z], [W_, y0 + H * .5, z], [W_ * .985 * u, y0 + H * .78, z], [W_ * .9 * u, y0 + H * .95, z], [W_ * .55, y1 + .015 * end, z], [0, y1 + .03 * end, z]]; });
  b.shell(R, () => paint); for (const i of [0, Z.length - 1]) { const q = R[i], c = [0, (q[0][1] + q[6][1]) / 2, q[0][2]], P = [...q, ...q.slice(0, -1).reverse().map(([x, y, z]) => [-x, y, z])], v = []; for (let k = 0; k < P.length - 1; k++) i ? v.push(...c, ...P[k], ...P[k + 1]) : v.push(...c, ...P[k + 1], ...P[k]); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); b.put(g, paint); }
  // Dark wheel wells and floor
  for (const a of axles) b.box(W * .78, Math.min(r * 1.9, at(top, a) - sill - .1), r * 2.3, 0, sill + .02, a, 'matt', '#0a0b0c'); b.box(W * .86, .1, L * .9, 0, sill - .02, 0, 'matt', '#0c0d0e');
  // Glasshouse
  const [c0, c1, c2, c3] = cab, B = pillars ? (c1 + c2) / 2 + .05 : 0, cz = [c0, lerp(c0, c1, .5), c1, ...(pillars ? [B - .05, B + .05] : []), c2, lerp(c2, c3, .5), c3].sort((p, q) => p - q), y = z => z <= c0 || z >= c3 ? at(top, z) + .02 : z < c1 ? lerp(at(top, c0), roof, Math.pow((z - c0) / (c1 - c0), .8)) : z > c2 ? lerp(roof - .02, at(top, c3), Math.pow((z - c2) / (c3 - c2), 1.25)) : roof - .02 + .04 * Math.sin(PI * (z - c1) / (c2 - c1));
  const G = cz.map(z => { const yt = y(z), yb = Math.min(at(top, z), yt) - .015, k = (yt - yb) / (roof - at(top, (c1 + c2) / 2)), x0 = wide(z) * .9, x1 = lerp(x0, w * tuck, Math.min(1, k)); return [[x0, yb, z], [lerp(x0, x1, .82), lerp(yb, yt, .82), z], [x1 * .93, lerp(yb, yt, .965), z], [x1 * .62, yt, z], [0, yt + .01, z]]; }), n = cz.length;
  b.shell(G, (i, j) => { const z = (cz[i] + cz[i + 1]) / 2; if (z < c1 || z > c2) return j === 1 ? paint : 'glass #10161a'; return j ? j === 1 || !o.glassRoof ? paint : 'glass #0b0f12' : pillars && Math.abs(z - B) < .06 ? 'matt #0d0e0f' : 'glass #10161a'; });
  // Lamps, grille, bumpers, mirrors, plates and door handles
  const f = -h, t = h, yh = at(top, f + .1), lw = W * .17, fw = wide(f + .06), bw = wide(t - .06); for (const s of [-1, 1]) { b.box(lw, .1, .07, s * (fw - lw * .62), yh - .19, f + .02, 'head', '#e8edf0'); b.box(o.bar ? .01 : W * .19, .11, .06, s * (bw - W * .115), at(top, t - .1) - .2, t - .012, 'tail', '#7a0f0c'); b.box(.2, .12, .09, s * (wide(c0 + .3) + .06), at(top, c0) + .02, c0 + .34, paint === 'paint' ? 'paint' : 'matt', '#ffffff'); for (const z of pillars ? [B - .42, B + .62] : [.2]) b.box(.02, .025, .16, s * wide(z) * .992, at(top, z) - .16, z, 'metal', '#9aa0a3'); }
  if (o.bar) b.box(W * .78, .05, .05, 0, at(top, t - .1) - .16, t - .005, 'tail', '#8a120e'); b.box(fw * 1.05, .13, .05, 0, yh - .36, f + .005, 'matt', '#0b0c0d'); b.box(fw * 1.5, .07, .06, 0, sill + .13, f + .005, 'matt', '#0e0f10'); b.box(bw * 1.4, .1, .06, 0, sill + .14, t - .01, 'matt', '#121314'); for (const z of [f - .005, t + .012]) b.box(.48, .11, .02, 0, sill + (z < 0 ? .22 : .32), z, 'matt', '#cfd2ce');
  b.wheels(w * .985, axles, r, tw, o.rim); return b;
}
const saloon = o => car({ L: 4.7, W: 1.84, top: [[-2.35, .66], [-2.1, .78], [-.95, .95], [1.3, .98], [2.0, 1.02], [2.35, .95]], cab: [-1.05, -.3, 1.0, 1.75], roof: 1.45, axles: [-1.42, 1.38], r: .33, ...o });
const strobes = (b, y, z, w = 1.2) => { b.box(w, .05, .3, 0, y, z, 'matt', '#16181a'); b.box(w * .4, .12, .26, -w * .28, y + .05, z, 'red', '#b01010'); b.box(w * .4, .12, .26, w * .28, y + .05, z, 'blue', '#1030c0'); b.box(w * .14, .1, .2, 0, y + .05, z, 'metal', '#c9ced2'); };

export const CARS = {
  saloon: () => saloon(),
  hatch: () => car({ L: 4.05, W: 1.78, top: [[-2.02, .68], [-1.75, .84], [-.95, .99], [1.6, 1.04], [2.02, .98]], cab: [-1.08, -.38, 1.3, 1.9], roof: 1.49, axles: [-1.25, 1.24], r: .31 }),
  suv: () => { const b = car({ L: 4.75, W: 1.95, top: [[-2.37, .84], [-2.05, 1.02], [-.95, 1.14], [1.9, 1.18], [2.37, 1.12]], cab: [-1.05, -.42, 1.72, 2.22], roof: 1.76, axles: [-1.42, 1.42], r: .39, sill: .3, tuck: .8 }); for (const s of [-1, 1]) b.box(.04, .05, 2.0, s * .66, 1.78, .65, 'metal', '#8d9295'); return b; },
  // The low orange-red coupé
  coupe: () => { const b = car({ L: 4.55, W: 2.02, top: [[-2.27, .52], [-1.9, .68], [-1.0, .80], [.9, .88], [1.7, .97], [2.27, .90]], cab: [-1.15, -.1, .55, 1.85], roof: 1.2, axles: [-1.42, 1.36], r: .36, sill: .14, tuck: .62, pillars: 0, glassRoof: 1, bar: 1, tw: .3, rim: '#3a3e42' }); b.box(1.5, .03, .34, 0, .99, 2.02, 'matt', '#0c0d0e'); for (let i = 0; i < 4; i++) b.box(1.1, .015, .05, 0, 1.045 - i * .022, 1.18 + i * .17, 'matt', '#08090a'); return b; },
  taxi: () => { const b = saloon(); b.box(.62, .17, .22, 0, 1.47, .25, 'sign', '#ffe9a8'); for (const s of [-1, 1]) for (let i = 0; i < 12; i++) b.box(.012, .06, .1, s * .925, .74 + (i % 2) * .06, -.75 + i * .14, 'matt', '#101010'); return b; },
  police: () => { const b = saloon(); strobes(b, 1.46, .2); for (const s of [-1, 1]) { b.box(.014, .34, 1.9, s * .918, .5, .25, 'matt', '#1b2a52'); b.box(.016, .05, 3.1, s * .921, .86, .05, 'matt', '#c8a63a'); } b.box(1.1, .3, .05, 0, .3, -2.4, 'matt', '#141516'); return b; },
  pickup: () => { const b = car({ L: 5.6, W: 2.0, top: [[-2.8, .92], [-2.5, 1.08], [-1.3, 1.16], [.8, 1.18], [2.8, 1.16]], cab: [-1.4, -.75, .65, .82], roof: 1.84, axles: [-1.8, 1.75], r: .41, sill: .36, tuck: .8 }); b.box(1.6, .02, 1.75, 0, 1.2, 1.82, 'matt', '#101112'); for (const s of [-1, 1]) b.box(.12, .08, 1.9, s * .88, 1.17, 1.85, 'matt', '#17181a'); return b; },
  van: () => { const b = car({ L: 5.4, W: 2.05, top: [[-2.7, .8], [-2.45, 1.05], [-1.75, 1.3], [2.7, 1.3]], cab: [-1.95, -1.05, 2.6, 2.69], roof: 2.3, axles: [-1.75, 1.6], r: .35, sill: .28, tuck: .87, nose: .84, tail: .97, pillars: 0 }); for (const s of [-1, 1]) b.box(.04, .78, 3.35, s * .925, 1.36, .9, 'paint'); b.box(1.6, .8, .04, 0, 1.36, 2.69, 'paint'); return b; },
  apvan: () => { const b = CARS.van(); for (const s of [-1, 1]) { b.box(.012, .2, 5.0, s * 1.03, .72, 0, 'matt', '#e0a81c'); } b.cyl(.09, .18, 0, 2.4, -.6, 'amber', '#e08a18', 'y', 12); return b; },
  bus: () => { const b = new Body(), L = 11.8, w = 1.27, zs = [-5.9, -5.82, -5.5, -4.9, -3.6, -2.35, -1.1, .15, 1.4, 2.65, 3.9, 5.1, 5.75, 5.9], R = zs.map((z, i) => { const e = i === 0 || i === 13 ? .9 : i === 1 || i === 12 ? .97 : 1, q = i === 0 ? .12 : 0; return [[w * e, .34, z], [w * e, 1.0, z], [w * e, 1.12, z], [w * e * .985, 2.45 - q, z], [w * e * .97, 2.7 - q, z], [w * .82, 2.95 - q, z], [0, 3.0 - q, z]]; }); void L; b.shell(R, (i, j) => j === 2 && i > 0 && i < 12 ? 'glass #10161a' : 'paint');
    for (const i of [0, 13]) { const s = i ? 1 : -1, z = zs[i]; b.box(w * 1.8, 2.5, .04, 0, .36, z - s * .01, 'paint'); b.box(w * 1.66, i ? .9 : 1.45, .03, 0, i ? 1.5 : 1.0, z + s * .02, 'glass', '#10161a'); for (const q of [-1, 1]) b.box(.26, .16, .05, q * .85, .62, z + s * .02, i ? 'tail' : 'head', i ? '#7a0f0c' : '#e8edf0'); } b.box(1.4, .24, .04, 0, 2.5, -5.93, 'sign', '#ffb648'); for (let i = 3; i < 12; i++) for (const s of [-1, 1]) b.box(.03, 1.3, .1, s * 1.262, 1.13, zs[i], 'matt', '#0c0d0e'); b.box(1.9, .22, 3.4, 0, 2.96, 1.2, 'paint'); for (const z of [-3.7, 3.4]) b.box(2.5, .8, 1.1, 0, .3, z, 'matt', '#0a0b0c'); b.wheels(1.275, [-3.7, 3.4], .48, .28); return b; },
  lorry: () => { const b = truck(7.6); b.box(2.42, 2.5, 5.2, 0, 1.05, 1.05, 'matt', '#d8dbd9'); for (let i = 0; i < 9; i++) for (const s of [-1, 1]) b.box(.03, 2.4, .05, s * 1.22, 1.1, -1.3 + i * .6, 'metal', '#aeb3b5'); b.box(2.46, .12, 5.24, 0, 1.0, 1.05, 'metal', '#8b9093'); for (const s of [-1, 1]) b.box(.3, .14, .04, s * .95, .82, 3.7, 'tail', '#7a0f0c'); return b; },
  tanker: () => { const b = truck(8.6), g = new T.CylinderGeometry(1.12, 1.12, 5.9, 28).rotateX(PI / 2).scale(1.05, .9, 1).translate(0, 2.05, 1.3); b.put(g, 'paint'); b.box(2.42, .16, 5.7, 0, 1.95, 1.3, 'matt', '#a92119'); b.box(.9, .06, 5.2, 0, 3.05, 1.3, 'metal', '#8b9093'); for (const z of [-.4, 1.3, 3]) b.cyl(.24, .14, 0, 3.12, z, 'metal', '#777c80', 'y'); for (const s of [-1, 1]) b.box(.3, .14, .04, s * .95, .85, 4.25, 'tail', '#7a0f0c'); b.box(2.2, .7, .7, 0, .8, 3.9, 'matt', '#5e666b'); b.cyl(.09, .16, 0, 2.75, -3.1, 'amber', '#e08a18', 'y', 12); return b; },
  tug: () => { const b = new Body(), R = [-1.9, -1.8, -1.2, -.35, -.3, 1.7, 1.85].map(z => { const y = z < -.32 ? .98 + (z + 1.9) * .06 : .78, w = z === -1.9 || z === 1.85 ? .84 : .93; return [[w, .28, z], [w, .5, z], [w, y - .1, z], [w * .9, y, z], [0, y + .02, z]]; }); b.shell(R, () => 'paint'); for (const z of [-1.89, 1.84]) b.box(1.66, z < 0 ? .64 : .46, .04, 0, .3, z, 'matt', '#17181a'); b.box(1.5, .5, .5, 0, .8, .55, 'matt', '#1b1d1f'); b.box(1.5, .6, .14, 0, 1.2, .84, 'matt', '#1b1d1f', -.15); for (const s of [-1, 1]) { b.box(.06, 1.25, .06, s * .82, .85, -.3, 'matt', '#111'); b.box(.06, 1.3, .06, s * .82, .75, 1.3, 'matt', '#111'); b.box(.24, .14, .05, s * .62, .68, -1.92, 'head', '#e8edf0'); b.box(.2, .1, .04, s * .66, .5, 1.88, 'tail', '#7a0f0c'); } b.box(1.8, .07, 1.85, 0, 2.08, .5, 'paint'); b.box(1.5, .55, .03, 0, 1.45, -.3, 'glass', '#141b20', -.12); b.cyl(.08, .16, 0, 2.22, .5, 'amber', '#e08a18', 'y', 12); b.wheels(.97, [-1.2, 1.15], .37, .27);
    for (const z of [3.6, 6.7]) { b.box(1.5, .1, 2.5, 0, .42, z, 'matt', '#2c3135'); b.box(1.56, .05, 2.6, 0, 1.9, z, 'matt', '#2b4c74'); for (const s of [-1, 1]) for (const q of [-1.2, 1.2]) b.box(.05, 1.4, .05, s * .73, .5, z + q, 'metal', '#8d9397'); for (let i = 0; i < 7; i++) b.box(.42, .3 + (i % 3) * .06, .62, (i % 3 - 1) * .46, .52 + (i / 3 | 0) * .36, z - .7 + (i % 3) * .1 + (i / 3 | 0) * .55, 'matt', ['#2a2d33', '#6b2a24', '#3a4a5c', '#7b6a4c'][i % 4]); b.cyl(.04, 1.0, 0, .42, z - 1.6, 'matt', '#222', 'z', 6); b.wheels(.7, [z - .85, z + .85], .2, .14); } return b; },
};
// A lorry's cab on its frame: raked screen, sun visor, steps and mirrors
function truck(L) { const b = new Body(), f = -L / 2, R = [f, f + .05, f + .3, f + .75, f + 1.5, f + 1.95].map((z, i) => { const w = i ? i < 2 ? 1.16 : 1.21 : 1.08, y = [1.5, 2.5, 2.72, 2.84, 2.86, 2.8][i], m = [1.48, 1.62, 1.62, 1.62, 1.62, 1.62][i]; return [[w, .62, z], [w, 1.1, z], [w, m, z], [w * .96, Math.max(m, y - .22), z], [w * .8, y, z], [0, y + .02, z]]; });
  b.shell(R, (i, j) => i === 0 ? j === 2 ? 'glass #10161a' : j > 2 ? 'glass #10161a' : 'paint' : j === 2 && i > 1 && i < 4 ? 'glass #10161a' : 'paint'); b.box(2.1, .85, .05, 0, .64, f, 'paint'); b.box(2.3, 2.1, .04, 0, .65, f + 1.95, 'paint'); b.box(1.6, .32, .04, 0, 1.0, f - .03, 'matt', '#0c0d0e'); b.box(2.34, .3, .2, 0, .42, f + .04, 'matt', '#1a1c1e'); for (const s of [-1, 1]) { b.box(.34, .17, .05, s * .86, .68, f - .03, 'head', '#e8edf0'); b.box(.16, .5, .1, s * 1.36, 1.75, f + .2, 'matt', '#111213'); b.box(.1, .28, .9, s * 1.15, .4, f + 1.0, 'matt', '#17181a'); } b.box(2.1, .1, .28, 0, 2.5, f + .06, 'matt', '#17181a', .25);
  b.box(.95, .24, L - .4, 0, .62, .15, 'matt', '#191b1d'); b.box(2.1, .5, 1.1, 0, .45, .1, 'matt', '#1f2225'); b.wheels(1.2, [f + 1.15, L / 2 - 2.2, L / 2 - 1.1], .5, .32, '#8d9295'); return b; }

const PAINTS = ['#e9ebea', '#d9dcdd', '#b7bcc0', '#8a9096', '#4c5156', '#1a1c1f', '#101113', '#a01a16', '#7e1412', '#1d3a68', '#27518c', '#2f4a3a', '#6b5a45', '#c8b99a', '#c4551a'];
const PAINT = { taxi: ['#f0b010'], police: ['#eceeee'], coupe: ['#e8360a', '#c81a10', '#e8360a', '#f2c40e', '#101113'], apvan: ['#e9ebea'], bus: ['#c8d0d2', '#a8261c', '#2a5a8c', '#e6e7e2'], lorry: ['#e6e8e7', '#a32218', '#2a4a78', '#3d5c44'], tanker: ['#e6e8e7', '#cfd4d6'], tug: ['#d9a51c', '#e6e8e7'], van: ['#e9ebea', '#e9ebea', '#b7bcc0', '#27518c'] };
export const colourOf = (kind, k) => { const L = PAINT[kind] || PAINTS; return L[Math.floor(k * L.length) % L.length]; };

// A plain car for the distance, two units wide, high and long, that is stretched to the size of the real one
function far() {
  const b = new Body(), top = (g, k, z) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * z); } g.computeVertexNormals(); return g; };
  b.put(top(new T.BoxGeometry(2, .62, 2), .93, .97).translate(0, .62, 0), 'paint'); b.put(top(new T.BoxGeometry(1.8, .62, 1.16), .82, .74).translate(0, 1.24, .1), 'glass', '#10161a'); b.box(1.46, .06, .84, 0, 1.54, .1, 'paint', '#ffffff'); for (const z of [-.6, .6]) b.box(1.98, .46, .28, 0, 0, z, 'matt', '#111213');
  for (const s of [-1, 1]) { b.box(.36, .13, .03, s * .7, .66, -.985, 'head', '#e8edf0'); b.box(.36, .13, .03, s * .7, .68, .985, 'tail', '#7a0f0c'); } return b;
}
const cache = {}; export const shapeOfCar = kind => cache[kind] ||= (kind === 'far' ? far() : CARS[kind]()).done();
// Sizes: half width, half height, half length, and weight in kg
export const SIZE = { saloon: [.92, .72, 2.35, 1500], hatch: [.89, .74, 2.02, 1200], suv: [.98, .88, 2.37, 2100], coupe: [1.0, .6, 2.27, 1500], taxi: [.92, .75, 2.35, 1500], police: [.92, .78, 2.35, 1800], pickup: [1, .92, 2.8, 2300], van: [1.02, 1.15, 2.7, 2200], apvan: [1.02, 1.15, 2.7, 2200], bus: [1.27, 1.5, 5.9, 11000], lorry: [1.22, 1.75, 3.8, 9000], tanker: [1.22, 1.5, 4.3, 14000], tug: [.95, 1.05, 1.9, 3500] };

let mat; export const carU = { uNight: { value: 0 }, uTime: { value: 0 } };
export function carMat() {
  if (mat) return mat; mat = new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .5, metalness: 0, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1 });
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, carU);
    // iS: pitch, roll, heave of the body on its springs, turn of the wheels. iL: lamps on, brakes, beacons, a number of its own
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aM;attribute vec3 aW;attribute vec4 iS,iL;varying float vMat;varying vec4 vLm;vec3 spring(vec3 p){float cp=cos(iS.x),sp=sin(iS.x),cr=cos(iS.y),sr=sin(iS.y);p=vec3(p.x*cr-p.y*sr,p.x*sr+p.y*cr,p.z);return vec3(p.x,p.y*cp-p.z*sp,p.y*sp+p.z*cp);}vec3 roll_(vec3 p){float c=cos(iS.w),s=sin(iS.w);return vec3(p.x,p.y*c-p.z*s,p.y*s+p.z*c);}')
      .replace('#include <color_vertex>', 'vColor=color;if(abs(aM-1.)<.1)vColor*=instanceColor;vMat=aM;vLm=iL;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal=aW.z>0.?roll_(objectNormal):spring(objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nif(aW.z>0.){vec3 c=vec3(0.,aW.x,aW.y);transformed=c+roll_(transformed-c);}else{vec3 c=vec3(0.,.45,0.);transformed=c+spring(transformed-c)+vec3(0.,iS.z,0.);}');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vMat;varying vec4 vLm;uniform float uNight,uTime;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nint mt=int(vMat+.5);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mt==1?.42:mt==2?.04:mt==3?.28:mt==0?.82:.22;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mt==3?.9:mt==1?.18:mt==2?.25:0.;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat=mt==0||mt==3?0.:1.;')
      .replace('#include <emissivemap_fragment>', `float t_=uTime+vLm.w*7.;float on=vLm.x;
if(mt==4)totalEmissiveRadiance+=vec3(1.,.95,.82)*on*(.7+7.*uNight);if(mt==5)totalEmissiveRadiance+=vec3(1.,.05,.03)*(on*(.10+.9*uNight)+vLm.y*(1.4+1.2*uNight));
if(mt==6)totalEmissiveRadiance+=vec3(1.,.04,.03)*vLm.z*7.*step(.5,fract(t_*1.7))*step(.35,fract(t_*9.));if(mt==7)totalEmissiveRadiance+=vec3(.05,.18,1.)*vLm.z*9.*step(.5,fract(t_*1.7+.5))*step(.35,fract(t_*9.));
totalEmissiveRadiance+=diffuseColor.rgb*uNight*vec3(1.,.74,.45)*.035*(mt==1?1.6:1.);if(mt==8)totalEmissiveRadiance+=vColor*(.12+1.6*uNight)*on;if(mt==9)totalEmissiveRadiance+=vec3(1.,.45,.06)*4.*on*pow(max(sin(t_*6.5),0.),6.);`); };
  mat.customProgramCacheKey = () => 'car'; return mat;
}
// All vehicles of one kind
export class Fleet {
  constructor(kind, n) { this.kind = kind; this.n = n; const g = shapeOfCar(kind), q = new T.BufferGeometry(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); const a = k => { const v = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4); v.setUsage(T.DynamicDrawUsage); q.setAttribute(k, v); return v; }; this.S = a('iS'); this.L = a('iL'); const m = this.m = new T.InstancedMesh(q, carMat(), n); m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.name = 'cars ' + kind; m.count = this.k = 0; }
  begin() { this.k = 0; }
  add(M, col, s, l) { if (this.k >= this.n) return; const i = this.k++; M.toArray(this.m.instanceMatrix.array, i * 16); this.m.instanceColor.array.set(col, i * 3); this.S.array.set(s, i * 4); this.L.array.set(l, i * 4); }
  end() { const m = this.m; m.count = this.k; m.visible = this.k > 0; for (const a of [m.instanceMatrix, m.instanceColor, this.S, this.L]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.k * a.itemSize); a.needsUpdate = true; } }
}
