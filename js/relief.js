// Fine relief for the mountains: ridges and gullies laid over the coarse height map wherever the ground is steep.
import * as T from 'three';
const N = 512; export const TILE = 1792; // metres after which the relief repeats
let one = null;
function make() {
  const R = (i, j, s) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1274126177); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967295; }, tab = f => { const g = new Float32Array(f * f * 2); for (let k = 0; k < f * f; k++) { const a = R(k % f, k / f | 0, f) * 6.2832; g[k * 2] = Math.cos(a); g[k * 2 + 1] = Math.sin(a); } return g; };
  const fs = [4, 8, 16, 32, 64, 128], tabs = fs.map(tab), P = (o, u, v) => { const f = fs[o], g = tabs[o]; let x = u * f, y = v * f; const i = Math.floor(x), j = Math.floor(y); x -= i; y -= j; const a = (i % f + f) % f, b = (j % f + f) % f, c = (a + 1) % f, d = (b + 1) % f, s = x * x * x * (x * (x * 6 - 15) + 10), t = y * y * y * (y * (y * 6 - 15) + 10), q = (p, r, X, Y) => { const k = (r * f + p) * 2; return g[k] * X + g[k + 1] * Y; }; return (q(a, b, x, y) * (1 - s) + q(c, b, x - 1, y) * s) * (1 - t) + (q(a, d, x, y - 1) * (1 - s) + q(c, d, x - 1, y - 1) * s) * t; };
  const h = new Float32Array(N * N); for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) { const u = i / N, v = j / N, wx = P(1, u, v) * .05, wy = P(1, u + .37, v + .61) * .05; let s = 0, a = 1, w = 1; for (let o = 0; o < 6; o++) { let n = 1 - Math.min(1, Math.abs(P(o, u + wx, v + wy)) * 2.4); n *= n; s += a * n * w; w = Math.min(1, n * 1.5 + .12); a *= .52; } h[k] = s / 1.55 - .42; }
  const d = new Uint8Array(N * N * 4), e = TILE / N; for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) { const gx = (h[j * N + (i + 1) % N] - h[j * N + (i + N - 1) % N]) / (2 * e), gz = (h[(j + 1) % N * N + i] - h[(j + N - 1) % N * N + i]) / (2 * e); d.set([127.5 + gx * 2600, 127.5 + gz * 2600, 127.5 + h[k] * 160, 255].map(v => Math.max(0, Math.min(255, v))), k * 4); }
  const t = new T.DataTexture(d, N, N); t.wrapS = t.wrapT = T.RepeatWrapping; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = 8; t.needsUpdate = true; return { h, t };
}
export class Relief {
  // free(x, z): 0 where the ground has to stay as it is, such as towns, water and airfields
  constructor(h, n, S, free) {
    const o = one ||= make(); this.h = o.h; this.tex = o.t; this.n = n; this.S = S; const c = S / (n - 1), a = this.a = new Uint8Array(n * n);
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i, s = Math.hypot(h[k + 1] - h[k - 1], h[k + n] - h[k - n]) / (2 * c); if (s < .14) continue; const t = Math.min(1, (s - .14) / .62); a[k] = 255 * t * (.35 + .65 * Math.min(1, h[k] / 900)) * free((i / (n - 1) - .5) * S, (j / (n - 1) - .5) * S); }
    this.amp = new T.DataTexture(a, n, n, T.RedFormat); this.amp.unpackAlignment = 1; this.amp.minFilter = T.LinearMipmapLinearFilter; this.amp.magFilter = T.LinearFilter; this.amp.generateMipmaps = true; this.amp.needsUpdate = true;
  }
  at(x, z, i, j, u, v) { // i, j, u, v: the cell of the height map and the place in it
    const a = this.a, n = this.n, k = j * n + i, A = (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + n] * (1 - u) + a[k + n + 1] * u) * v; if (A < 1) return 0;
    let p = x / TILE, q = z / TILE; p = (p - Math.floor(p)) * N; q = (q - Math.floor(q)) * N; const I = p | 0, J = q | 0, h = this.h, s = p - I, t = q - J, i0 = I % N, i1 = (I + 1) % N, j0 = J % N * N, j1 = (J + 1) % N * N; return A / 255 * MAX * ((h[j0 + i0] * (1 - s) + h[j0 + i1] * s) * (1 - t) + (h[j1 + i0] * (1 - s) + h[j1 + i1] * s) * t);
  }
  dispose() { this.amp.dispose(); }
}
export const MAX = 95; // metres between the deepest gully and the highest ridge
// Slope that the relief adds at p, for shading
export const RELIEF_GLSL = `uniform sampler2D tRel,tAmp;vec2 relief(vec2 p,vec2 g){float a=texture2D(tAmp,g).r;if(a<.004)return vec2(0.);return (texture2D(tRel,p/${TILE}.).rg-.5)*a*${(MAX * 255 / 2600).toFixed(3)};}`;
