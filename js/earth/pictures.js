// Puts the picture of one square of ground together, in the worker. n x n small tiles become one sharp picture. Aerial photos get
// the colours of the world picture under them, so that there is no edge between countries, years and seasons.
import { IMAGERY } from './sources.js';
import { photoOf } from './photos.js';
const canvas = (w, h) => typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : new OffscreenCanvas(w, h), RAW = { colorSpaceConversion: 'none' };
const late = (signal, ms = 15000) => { try { const t = AbortSignal.timeout(ms); return signal ? AbortSignal.any([signal, t]) : t; } catch { return signal; } };
const load = async (url, signal) => { let r; try { r = await fetch(url, { signal }); } catch (e) { throw Object.assign(e, { off: true }); } if (!r.ok) throw Object.assign(new Error(`${r.status} ${url}`), { status: r.status, off: r.status >= 500 || r.status === 429 || r.status === 401 }); return createImageBitmap(await r.blob(), RAW); };
const pads = new Map(), pad = (k, w) => { let p = pads.get(k); if (!p) { const c = canvas(w, w); pads.set(k, p = { c, g: c.getContext('2d', { willReadFrequently: true }), w }); } if (p.w !== w) { p.c.width = p.c.height = p.w = w; } return p.g; };
// Makes edges clearer: adds the difference between a point and the points r further on
export function crisp(d, w, r, k) {
  const L = new Float32Array(w * w); for (let i = 0, j = 0; i < L.length; i++, j += 4) L[i] = d[j] * .3 + d[j + 1] * .59 + d[j + 2] * .11;
  for (let y = 0, i = 0; y < w; y++) { const u = Math.max(0, y - r) * w, v = Math.min(w - 1, y + r) * w; for (let x = 0; x < w; x++, i++) { const a = Math.max(0, x - r), b = Math.min(w - 1, x + r), m = (L[u + x] + L[v + x] + L[y * w + a] + L[y * w + b]) * .15 + (L[u + a] + L[u + b] + L[v + a] + L[v + b]) * .1; let e = (L[i] - m) * k; e = e > 22 ? 22 : e < -16 ? -16 : e; const j = i * 4; d[j] += e; d[j + 1] += e; d[j + 2] += e; } }
}
// Colours of a photo compared with the world picture, over a zoom-13 tile (3 to 5 km): three factors, or null. Fields change their
// colour with the season, so only the mean of a wide area counts, and it changes gently from one tile to the next
const tones = new Map(), small = async (url, signal) => { const b = await load(url, late(signal)), g = pad('t', 32); g.clearRect(0, 0, 32, 32); g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, 32, 32); b.close(); return g.getImageData(0, 0, 32, 32).data; };
// p: photo, w: world picture, 32 x 32 points. Water is left out: it has another colour every day. The brightness is taken over in full, the hue by half
export function compare(p, w) { const a = [0, 0, 0], b = [0, 0, 0]; let n = 0; for (let i = 0; i < p.length; i += 4) if (!plain(p, i) && !(w[i] < 48 && w[i + 2] > Math.max(w[i], w[i + 1]) - 4)) { for (let c = 0; c < 3; c++) { a[c] += p[i + c]; b[c] += w[i + c]; } n++; } if (n < 60) return null; const f = a.map((v, c) => (b[c] / n + 5) / (v / n + 5)), l = f[0] * .3 + f[1] * .59 + f[2] * .11; return f.map(v => Math.min(1.6, Math.max(.5, l + (v - l) * .5))); }
const tone = (P, S, x, y, signal) => { const k = `${P.id} ${x} ${y}`; let t = tones.get(k); if (!t) { if (tones.size > 500) tones.delete(tones.keys().next().value); t = Promise.all([small(P.url(P.tz || 13, x, y), signal), small(S.url(P.tz || 13, x, y), signal)]).then(([p, w]) => compare(p, w), () => { tones.delete(k); return null; }); tones.set(k, t); } return t; };
// d: photo of the square z, x, y
async function match(d, w, P, S, z, x, y, signal) {
  if (P.tone) { for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] *= P.tone[c]; return; } const k = 2 ** ((P.tz || 13) - z), X = x * k - .5, Y = y * k - .5, x0 = Math.floor(X), y0 = Math.floor(Y), G = await Promise.all([[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => tone(P, S, x0 + i, y0 + j, signal))), ok = G.filter(Boolean); signal?.throwIfAborted(); if (!ok.length) return; const mid = [0, 1, 2].map(c => ok.reduce((s, g) => s + g[c], 0) / ok.length), [A, B, C, D] = G.map(g => g || mid);
  for (let j = 0, i = 0; j < w; j++) { const v = Y - y0 + (j + .5) / w * k; for (let c = 0; c < 3; c++) { const l = A[c] * (1 - v) + C[c] * v, r = B[c] * (1 - v) + D[c] * v, u0 = X - x0; let q = l + (r - l) * (u0 + .5 / w * k); const st = (r - l) * k / w; for (let a = 0, o = i + c; a < w; a++, o += 4) { d[o] *= q; q += st; } } i += w * 4; }
}
// Points without a photo: clear, or a large patch of the plain white or black that fills the edge of a photo. White roofs are smaller.
// Gives null when hardly any are missing, else a mark for every point, with n = how many
const plain = (d, i) => d[i + 3] < 128 || d[i] > 251 && d[i + 1] > 251 && d[i + 2] > 251 || d[i] < 4 && d[i + 1] < 4 && d[i + 2] < 4;
export function holes(d, w) {
  const C = w >> 4, M = new Uint8Array(C * C); let n = 0; for (let b = 0; b < C; b++) for (let a = 0; a < C; a++) { let all = 1; for (let y = b * 16; all && y < b * 16 + 16; y++) for (let x = a * 16; x < a * 16 + 16; x++) if (!plain(d, (y * w + x) * 4)) { all = 0; break; } M[b * C + a] = all; n += all; } if (n < C * C * .1) return null;
  const H = new Uint8Array(w * w); let m = 0; for (let b = 0; b < C; b++) for (let a = 0; a < C; a++) { let near = 0; for (let j = Math.max(0, b - 1); j <= Math.min(C - 1, b + 1); j++) for (let i = Math.max(0, a - 1); i <= Math.min(C - 1, a + 1); i++) near |= M[j * C + i]; if (near) for (let y = b * 16; y < b * 16 + 16; y++) for (let x = a * 16; x < a * 16 + 16; x++) if (plain(d, (y * w + x) * 4)) { H[y * w + x] = 1; m++; } } H.n = m; return H;
}
// z, x, y: the square. n: tiles on a side (1, 2, 4). src: world picture. ids: photos to try, first the best. Gives {b: picture, photo, down}
export async function picture([z, x, y, n, src, ids], signal) {
  const S = IMAGERY[src], up = Math.log2(n), pz = z + up, w = 256 * n, down = [], good = [];
  // Gives the tiles and the errors that remain after a third try. A missing tile (404) is not tried again
  const tiles = async (url, whole, sig = () => signal) => {
    let J = whole ? [[x, y, z, w, 0, 0]] : []; const got = []; if (!whole) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) J.push([x * n + i, y * n + j, pz, 256, i * 256, j * 256]);
    for (let turn = 0; ; turn++) { const R = await Promise.allSettled(J.map(([a, b, c, q, l, t]) => load(url(c, a, b, q), sig()).then(m => { got.push([m, l, t, q, q]); }))); signal?.throwIfAborted(); const e = R.filter(r => r.status === 'rejected').map(r => r.reason); if (turn > 1 || !e.some(q => q.off)) return { got, e }; J = J.filter((_, i) => R[i].status === 'rejected'); await new Promise(r => setTimeout(r, 500 + 1500 * turn)); }
  };
  // The canvases are shared by all squares in the works, so from here to the finished points nothing may wait
  const lay = (k, got) => { const g = pad(k, w); g.clearRect(0, 0, w, w); for (const q of got) { g.drawImage(...q); q[0].close(); } return g; };
  if (!ids.length && pz <= S.max) { if (n === 1) return { b: await load(S.url(z, x, y), signal), photo: 0, down, good }; const { got, e } = await tiles(S.url); if (e.length) throw e[0]; const g = lay('a', got); if (S.fine && pz >= 13) { const D = g.getImageData(0, 0, w, w); crisp(D.data, w, 1, pz === 14 ? .55 : .35); g.putImageData(D, 0, 0); } return { b: await createImageBitmap(g.canvas, RAW), photo: 0, down, good }; }
  // The world picture under this square, from its finest tile
  const m = Math.min(z, S.max), k = 2 ** (z - m), W = 256 / k; const under = () => load(S.url(m, Math.floor(x / k), Math.floor(y / k)), signal), at = [(x % k) * W, (y % k) * W, W, W];
  let D = null, first = null, hole = null;
  for (const id of ids) {
    const P = photoOf(id); if (pz > P.max) continue; const { got, e } = await tiles(P.url, P.whole, () => late(signal, P.whole ? 25000 : 15000)); if (e.some(q => q.off)) { down.push(id); if (e.length === (P.whole ? 1 : n * n)) continue; }
    const d = lay('p', got).getImageData(0, 0, w, w), a = d.data, H = holes(a, w); if (H && H.n > w * w * .985) continue; good.push(id); if (!D) { D = d; first = id; hole = H; if (!H) break; } else { let left = 0; for (let i = 0, j = 0; i < hole.length; i++, j += 4) if (hole[i]) { if (H?.[i]) { left++; continue; } D.data[j] = a[j]; D.data[j + 1] = a[j + 1]; D.data[j + 2] = a[j + 2]; D.data[j + 3] = 255; hole[i] = 0; } if (!left) { hole = null; break; } }
  }
  if (!D && z > S.max) return { b: null, photo: 0, down, good };
  // Colours first, so that the world picture fits into the holes
  if (D) { await match(D.data, w, photoOf(first), S, z, x, y, signal); if (!hole) { const o = pad('o', w); o.putImageData(D, 0, 0); return { b: await createImageBitmap(o.canvas, RAW), photo: 1, down, good, id: first }; } }
  const wide = await under().catch(q => { signal?.throwIfAborted(); if (!D) throw q; }), g = pad('u', w); g.clearRect(0, 0, w, w); g.imageSmoothingQuality = 'high'; if (wide) g.drawImage(wide, ...at, 0, 0, w, w); wide?.close(); const U = g.getImageData(0, 0, w, w), u = U.data;
  if (!D) { if (S.fine && n > 1) crisp(u, w, n, .7); g.putImageData(U, 0, 0); return { b: await createImageBitmap(g.canvas, RAW), photo: 0, down, good }; }
  for (let i = 0, j = 0, d = D.data; i < hole.length; i++, j += 4) if (hole[i]) { d[j] = u[j]; d[j + 1] = u[j + 1]; d[j + 2] = u[j + 2]; d[j + 3] = 255; }
  const o = pad('o', w); o.putImageData(D, 0, 0); return { b: await createImageBitmap(o.canvas, RAW), photo: 1, down, good, id: first };
}
