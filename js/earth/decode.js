// Fetches map tiles and turns them into numbers and shapes. Runs in a worker, so that flying stays smooth (see worker.js).
import { PMTiles, VectorTile, PbfReader } from '../../vendor/pmtiles/vector.js';
import { OVERTURE } from './sources.js';
import { picture } from './pictures.js';
const canvas = (w, h) => typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : new OffscreenCanvas(w, h);
const get = async (url, signal) => { const r = await fetch(url, { signal }); if (!r.ok) throw Object.assign(new Error(`${r.status} ${url}`), { status: r.status }); return r.blob(); };
let ec, eg;
// Height in metres for each of 256 x 256 points
// The radar heights hold false peaks and pits next to still water, up to kilometres high (Tokyo Bay, Rio, Ha Long). A peak goes when
// it is narrower than five points, rises out of low land and has a pit beside it. Real rocks such as the Sugarloaf have no pit and stay
const W5 = 256, slide = (a, r, up) => { const t = new Float32Array(65536), o = new Float32Array(65536), f = up ? Math.max : Math.min; for (let j = 0; j < W5; j++) for (let i = 0; i < W5; i++) { let v = a[j * W5 + i]; for (let q = Math.max(0, i - r), e = Math.min(255, i + r); q <= e; q++) v = f(v, a[j * W5 + q]); t[j * W5 + i] = v; } for (let j = 0; j < W5; j++) for (let i = 0; i < W5; i++) { let v = t[j * W5 + i]; for (let q = Math.max(0, j - r), e = Math.min(255, j + r); q <= e; q++) v = f(v, t[q * W5 + i]); o[j * W5 + i] = v; } return o; };
export function despike(h, px) {
  let low = false; for (let i = 0; i < 65536 && !low; i++) low = h[i] < -8; if (!low) return 0; const op = slide(slide(h, 2, false), 2, true), cl = slide(slide(h, 2, true), 2, false), d = new Float32Array(65536), lim = Math.max(25, .8 * px); let any = false; for (let i = 0; i < 65536; i++) { d[i] = cl[i] - h[i]; if (h[i] - op[i] > lim && op[i] < 120) any = true; } if (!any) return 0; const pit = slide(d, 3, true); let n = 0;
  for (let i = 0; i < 65536; i++) if (h[i] - op[i] > lim && pit[i] > 30 && op[i] < 120) { h[i] = Math.max(0, op[i]); n++; } else if (d[i] > lim && h[i] < -5 && cl[i] < 120) h[i] = Math.max(0, op[i]); return n;
}
export async function elevation(url, signal) {
  const im = await createImageBitmap(await get(url, signal), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); if (!eg) { ec = canvas(256, 256); eg = ec.getContext('2d', { willReadFrequently: true }); } eg.drawImage(im, 0, 0); im.close(); const d = eg.getImageData(0, 0, 256, 256).data, o = new Float32Array(65536); for (let i = 0, k = 0; i < 65536; i++, k += 4) o[i] = d[k] * 256 + d[k + 1] + d[k + 2] / 256 - 32768; const [z, , y] = url.match(/(\d+)\/(\d+)\/(\d+)\.png/).slice(1).map(Number); if (z > 6) despike(o, 156543 / 2 ** z / Math.cosh(Math.PI * (1 - 2 * (y + .5) / 2 ** z))); return o;
}

// ---- Overture Maps: one file for each theme, read in pieces ----
let release; const files = {};
const newest = () => release ||= fetch(`${OVERTURE}/?list-type=2&prefix=tiles/&delimiter=/`).then(r => r.text()).then(t => { const L = [...t.matchAll(/<Prefix>tiles\/([\d.-]+)\/<\/Prefix>/g)].map(m => m[1]).sort(); if (!L.length) throw new Error('No map release found'); return L.at(-1); }).catch(e => { release = null; throw e; });
async function layers(theme, z, x, y) { const f = files[theme] ||= newest().then(r => new PMTiles(`${OVERTURE}/tiles/${r}/${theme}.pmtiles`)).catch(e => { files[theme] = null; throw e; }), t = await (await f).getZxy(z, x, y); return t ? new VectorTile(new PbfReader(new Uint8Array(t.data))).layers : {}; }
const shape = (g, f, k, ox = 0, oy = 0) => { g.beginPath(); for (const r of f.loadGeometry()) r.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p.x * k + ox, p.y * k + oy)); };
const js = s => { try { return JSON.parse(s || '{}'); } catch { return {}; } };

// The ground of one tile (zoom 13): what covers it, and everything that belongs to airports. n: size of the picture
export async function ground(z, x, y, n) {
  const L = await layers('base', z, x, y), c = canvas(n, n), g = c.getContext('2d', { willReadFrequently: true }), air = []; g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.globalCompositeOperation = 'lighter';
  const each = (l, fn) => { const a = L[l]; if (a) for (let i = 0; i < a.length; i++) { const f = a.feature(i); fn(f, f.properties, n / a.extent, a.extent); } }, paint = (f, k, col) => { shape(g, f, k); g.fillStyle = col; g.fill('evenodd'); };
  // Green: woods. Blue: built up. Red (last): water
  each('land_cover', (f, p, k) => { const s = p.subtype; if (f.type === 3 && (s === 'forest' || s === 'mangrove')) paint(f, k, '#00a000'); else if (s === 'urban') paint(f, k, '#0000a8'); else if (s === 'shrub') paint(f, k, '#002800'); });
  each('land', (f, p, k) => { if (f.type === 3 && p.subtype === 'forest') paint(f, k, '#00ff00'); }); each('land_use', (f, p, k) => { if (f.type === 3 && /residential|developed/.test(p.subtype)) paint(f, k, '#000060'); });
  g.globalCompositeOperation = 'multiply'; each('infrastructure', (f, p, k) => { if (f.type === 3 && p.subtype === 'airport' && /airport$|^airstrip$/.test(p.class)) paint(f, k, '#ffff00'); });
  g.globalCompositeOperation = 'source-over'; const poly = p => !/^(human_made|physical)$/.test(p.subtype) && !(p.level < 0) && !p.is_intermittent;
  each('water', (f, p, k) => { if (!poly(p)) return; if (f.type === 3) paint(f, k, '#ff0000'); else if (f.type === 2 && /^(river|canal)$/.test(p.class)) { shape(g, f, k); g.strokeStyle = '#ff0000'; g.lineWidth = Math.max(1.2, n / 512 * (p.class === 'river' ? 2.4 : 1.4)); g.stroke(); } });
  const s = 2 ** z; each('infrastructure', (f, p, k, E) => { if (p.subtype !== 'airport') return; const t = js(p.source_tags), G = f.loadGeometry().map(r => r.flatMap(q => [(x + q.x / E) / s, (y + q.y / E) / s])); air.push({ id: String(p.id || f.id), k: p.class, t: f.type, ref: t.ref || '', w: parseFloat(t.width) || 0, s: p.surface || t.surface || '', mil: /mil/.test(p.class) || t.military !== undefined, disp: t.runway === 'displaced_threshold', n: p['@name'] || '', g: G }); });
  const d = g.getImageData(0, 0, n, n).data, o = new Uint8Array(n * n * 4); for (let i = 0; i < o.length; i += 4) { o[i] = d[i]; o[i + 1] = d[i + 1]; o[i + 2] = d[i + 2]; o[i + 3] = 255; } return { mask: o, n, air };
}

// The narrowest rectangle around a building: centre, width, length and turn, in tile units
function around(P) {
  let best = null; const m = P.length; for (let i = 0; i < m; i++) { const a = P[i], b = P[(i + 1) % m], l = Math.hypot(b.x - a.x, b.y - a.y); if (l < 2) continue; const c = (b.x - a.x) / l, s = (b.y - a.y) / l; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const p of P) { const u = p.x * c + p.y * s, v = -p.x * s + p.y * c; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; } const A = (u1 - u0) * (v1 - v0); if (!best || A < best.A) best = { A, u: (u0 + u1) / 2, v: (v0 + v1) / 2, l: u1 - u0, w: v1 - v0, c, s }; }
  return best && { x: best.u * best.c - best.v * best.s, y: best.u * best.s + best.v * best.c, l: best.l, w: best.w, r: Math.atan2(best.s, best.c), A: best.A };
}
const area = P => { let a = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) a += (P[j].x + P[i].x) * (P[j].y - P[i].y); return Math.abs(a / 2); };
// Houses, blocks and towers of one tile (zoom 14) as [x, y in the tile 0 to 1, width, length in metres, turn, height, kind]. m: metres across the tile
export async function buildings(z, x, y, m) {
  const L = await layers('buildings', z, x, y), a = L.building, out = [], big = []; if (!a) return { list: new Float32Array(0), big }; const E = a.extent, k = m / E, s = 2 ** z;
  for (let i = 0; i < a.length; i++) {
    const f = a.feature(i), p = f.properties; if (f.type !== 3 || p.is_underground || p.class === 'roof') continue; const R = f.loadGeometry()[0]; if (!R || R.length < 4) continue; const P = R.slice(0, -1), b = around(P); if (!b || b.x < 0 || b.y < 0 || b.x >= E || b.y >= E) continue; const F = area(P) * k * k; if (F < 12) continue;
    const w = b.w * k, l = b.l * k, known = p.height || (p.num_floors ? p.num_floors * 3.2 + 1 : 0), q = Math.abs(Math.sin(b.x * 12.9898 + b.y * 78.233) * 43758.5453) % 1, h = Math.min(830, known || (F > 4000 ? 9 + q * 3 : F > 700 ? 8 + q * 6 : F > 260 ? 6.5 + q * 3 : 5 + q * 2)), sub = p.subtype || '', kind = p.class === 'hangar' ? 6 : /industrial|warehouse|agricult/.test(sub + p.class) || F > 2500 && h < 14 ? 3 : /commercial|service|civic|education|medical|transportation/.test(sub) ? 1 : 0;
    // Large or crooked ones keep their real outline
    if (F > 900 && F / (b.A * k * k) < .82 || F > 6000 || kind === 6 && F > 500) { big.push({ h, kind, c: p.class || '', g: P.flatMap(q => [(x + q.x / E) / s, (y + q.y / E) / s]) }); continue; } const fill = Math.sqrt(F / (b.A * k * k)); out.push(b.x / E, b.y / E, w * fill, l * fill, b.r, h, kind);
  }
  return { list: new Float32Array(out), big };
}
// Roads and railways of one tile (zoom 14), painted on a clear picture
const WIDE = { motorway: 22, trunk: 17, primary: 13, secondary: 10.5, tertiary: 8.5, residential: 6.5, unclassified: 6, living_street: 5.5, service: 4.2, track: 3, pedestrian: 4 };
export async function roads(z, x, y, m, n) {
  const L = await layers('transportation', z, x, y), a = L.segment, c = canvas(n, n), g = c.getContext('2d'); if (a) { const k = n / a.extent, px = n / m, R = []; g.lineCap = g.lineJoin = 'round'; for (let i = 0; i < a.length; i++) { const f = a.feature(i), p = f.properties; if (f.type !== 2 || /is_tunnel|is_indoor/.test(p.road_flags || '') || /is_tunnel/.test(p.rail_flags || '')) continue; if (p.subtype === 'rail') { if (/standard|narrow|light|unknown/.test(p.class)) R.push([f, 3.2, 'rgba(72,66,60,.8)', 0]); } else { const w = WIDE[p.class]; if (w) R.push([f, w, p.class === 'track' ? 'rgba(128,112,86,.55)' : w > 12 ? 'rgba(96,95,92,.95)' : 'rgba(104,102,98,.85)', w]); } } R.sort((p, q) => p[3] - q[3]);
    for (const [f, w, col] of R) { shape(g, f, k); g.strokeStyle = col; g.lineWidth = Math.max(1, w * px); g.stroke(); } for (const [f, w] of R) if (w > 12) { shape(g, f, k); g.strokeStyle = 'rgba(205,203,190,.6)'; g.lineWidth = Math.max(.6, .9 * px); g.stroke(); } }
  return createImageBitmap(c);
}
// The same roads as lines to drive along: [width, one way, number of points, x, y, ...] one after the other, in parts of the tile
export async function lanes(z, x, y) {
  const L = await layers('transportation', z, x, y), a = L.segment, out = []; if (a) for (let i = 0; i < a.length; i++) { const f = a.feature(i), p = f.properties; if (f.type !== 2 || p.subtype !== 'road' || /is_tunnel|is_indoor|is_bridge/.test(p.road_flags || '')) continue; const w = WIDE[p.class]; if (!w || w < 4.2) continue; let one = 0; try { one = (JSON.parse(p.access_restrictions || '[]') || []).some(r => r.access_type === 'denied' && r.when?.heading === 'backward') ? 1 : 0; } catch { /* no rule */ } if (p.class === 'service' && a.length > 1500) continue;
    for (const r of f.loadGeometry()) { if (r.length < 2) continue; out.push(one && w > 12 ? w * .6 : w, one, r.length); for (const q of r) out.push(q.x / a.extent, q.y / a.extent); } }
  return new Float32Array(out);
}
export const WORK = { lanes: a => lanes(...a), elevation: (a, s) => elevation(a[0], s), picture, ground: a => ground(...a), buildings: a => buildings(...a), roads: a => roads(...a) };
export const moves = r => r instanceof Float32Array ? [r.buffer] : r?.mask ? [r.mask.buffer] : r?.list ? [r.list.buffer] : r?.b ? [r.b] : typeof ImageBitmap !== 'undefined' && r instanceof ImageBitmap ? [r] : [];
