// The weather: one table that both the sky and the flight model read, and the moving air that every aircraft flies in.
import { DEG } from './physics.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
// cov, base, top, dens: cumulus or layer cloud, heights in metres. cirrus: high ice cloud. vis: visibility in km. fog: thickness of ground fog, height in metres.
// wind in m/s from dir. cross: the wind blows straight across the runway in use. gust: share of the wind that comes and goes. turb: rough air everywhere.
// fall: snowfall. snow: snow on the ground.
// lift: strength of rising and sinking air in m/s. dT: degrees warmer than standard. wet, ice, snow: state of the ground. rain, bolt: rainfall and lightning.
const P = (name, o) => ({ name, cov: 0, base: 1800, top: 2600, vis: 100, wind: 5, dir: 290, turb: .12, wet: 0, rain: 0, dens: 1, cirrus: 0, fog: 0, fogH: 100, gust: .1, lift: 0, dT: 0, ice: 0, snow: 0, fall: 0, bolt: 0, ...o });
export const PRESETS = {
  clear: P('Clear', { vis: 150, cirrus: .12, lift: .5 }),
  few: P('Fair weather cumulus', { cov: .45, base: 1300, top: 2700, vis: 95, wind: 9, turb: .4, cirrus: .35, gust: .15, lift: 2 }),
  high: P('High thin cloud', { vis: 90, wind: 7, turb: .15, cirrus: .85, alto: .35, lift: .6 }),
  broken: P('Broken clouds', { cov: .7, base: 1100, top: 2900, vis: 50, wind: 13, dir: 280, turb: .65, cirrus: .3, alto: .5, gust: .25, lift: 2.6 }),
  overcast: P('Overcast', { cov: .82, base: 900, top: 1700, vis: 28, wind: 8, dir: 250, turb: .3, dT: -3 }),
  low: P('Marine layer', { cov: .78, base: 260, top: 620, vis: 14, wind: 9, dir: 285, turb: .25, wet: .3, dens: 1.2 }),
  fog: P('Fog', { cov: 0, vis: 22, wind: 1.5, turb: .03, wet: .35, fog: .0042, fogH: 85, cirrus: .3, gust: 0, dT: -6 }),
  rain: P('Heavy rain', { cov: .84, base: 550, top: 3200, vis: 5.5, wind: 12, dir: 210, turb: .7, wet: 1, rain: 1, dens: 1.4, gust: .25, lift: 1.5, dT: -4 }),
  after: P('After the rain', { cov: .36, base: 1500, top: 3300, vis: 70, wind: 4, dir: 230, turb: .3, wet: .95, cirrus: .5, alto: .35, gust: .1, lift: 1.4 }),
  storm: P('Thunderstorm', { cov: .74, base: 650, top: 8600, vis: 11, wind: 15, dir: 190, turb: 1.7, wet: 1, rain: .8, dens: 1.6, gust: .38, lift: 7, dT: 3, bolt: 1 }),
  snow: P('Snow', { cov: .8, base: 480, top: 1500, vis: 4.5, wind: 9, dir: 20, turb: .45, wet: .25, dens: 1.1, gust: .2, ice: .8, snow: 1, fall: 1, dT: -19 }),
  winter: P('Clear winter day', { cov: .3, base: 1500, top: 2200, vis: 140, wind: 6, dir: 330, turb: .2, cirrus: .4, ice: .45, snow: .85, dT: -17 }),
  cross: P('Strong crosswind', { cov: .5, base: 1000, top: 2000, vis: 60, wind: 14, turb: .9, cirrus: .4, alto: .3, gust: .35, lift: 1.5, cross: 1 }),
  hot: P('Hot and hazy', { cov: .3, base: 2400, top: 4200, vis: 18, wind: 4, dir: 240, turb: .45, cirrus: .15, lift: 4, dT: 24 }),
};
// The preset, with its wind turned across the runway where it asks for that. crs is the runway heading in radians.
export const weatherFor = (key, crs = 0) => { const w = PRESETS[key] || PRESETS.few; return w.cross ? { ...w, dir: ((crs / DEG + 90) % 360 + 360) % 360 } : w; };

const h2 = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, z) => { const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b); return (h2(i, j) * (1 - s) + h2(i + 1, j) * s) * (1 - t) + (h2(i, j + 1) * (1 - s) + h2(i + 1, j + 1) * s) * t; };

// The air around every aircraft: wind that grows with height, gusts, air pushed up by hills, thermals and storm drafts.
export class Air {
  constructor(sky, world) { this.sky = sky; this.world = world; this.t = 0; this._w = [0, 0, 0]; this.slope = new Map(); this.of = null; }
  get dT() { return this.sky.w.dT || 0; } get wet() { return this.sky.w.wet || 0; } get ice() { return this.sky.w.ice || 0; }
  height(x, z) { return this.world().height(x, z); } surface(x, z) { return this.world().surface(x, z); } hit(p) { return this.other?.hit(p) || this.world().hit(p); }
  step(dt) { this.t += dt; }
  // Slope of the ground on a 160 m grid, each point worked out once
  grad(i, j) { const w = this.world(); if (this.of !== w || this.slope.size > 20000) { this.of = w; this.slope.clear(); } const k = i * 65536 + j; let g = this.slope.get(k); if (!g) { const x = i * 160, z = j * 160, d = 130; this.slope.set(k, g = [(w.height(x + d, z) - w.height(x - d, z)) / (2 * d), (w.height(x, z + d) - w.height(x, z - d)) / (2 * d)]); } return g; }
  wind(agl, y, x = 0, z = 0) {
    const w = this.sky.w, o = this._w, a = Math.max(0, agl), t = this.t, el = this.sky.sun.y;
    // Friction slows the wind near the ground and turns it a little; it blows harder high up
    let k = w.wind * (.55 + .45 * Math.pow(Math.min(1, a / 400), .35)) * (1 + Math.min(1.6, Math.max(0, y) / 6500)), dir = (w.dir + 180 + 14 * smooth(0, 1200, a) - 8) * DEG + (this.world().north || 0);
    if (w.gust) { const u = x / 340 - t * .23, v = z / 340 + t * .13, g = (noise(u, v) + noise(u * 2.7 + 9, v * 2.7) * .6 - .8) * 2; k *= 1 + w.gust * g * (1 - .6 * smooth(500, 3000, a)); dir += w.gust * .35 * (noise(v + 40, u) - .5); }
    o[0] = Math.sin(dir) * k; o[2] = -Math.cos(dir) * k; let up = 0;
    if (a < 1800 && w.wind > 3) { const u = x / 160, v = z / 160, i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j, A = this.grad(i, j), B = this.grad(i + 1, j), C = this.grad(i, j + 1), D = this.grad(i + 1, j + 1), gx = (A[0] * (1 - p) + B[0] * p) * (1 - q) + (C[0] * (1 - p) + D[0] * p) * q, gz = (A[1] * (1 - p) + B[1] * p) * (1 - q) + (C[1] * (1 - p) + D[1] * p) * q; up += clamp(o[0] * gx + o[2] * gz, -7, 7) * .8 * Math.exp(-a / 420) * smooth(0, 25, a); }
    if (w.lift) { const storm = w.bolt ? 1 : 0, day = storm || smooth(.05, .5, el), s = storm ? 2600 : 1150, wa = (w.dir + 180) * DEG, n = noise((x - Math.sin(wa) * w.wind * t) / s, (z + Math.cos(wa) * w.wind * t) / s), top = w.cov > .1 ? w.top : 2200, prof = smooth(0, 350, a) * (1 - smooth(top * .75, top * 1.05, y)); if (prof > 0) up += w.lift * day * prof * (n > .56 ? smooth(.56, .8, n) * 1.25 : -.42 * smooth(.56, .3, n)); }
    o[1] = up; return o;
  }
  // How rough the air is here: the weather itself, wind tumbling over the ground, and the inside of cumulus
  rough(p, agl) {
    const w = this.sky.w, a = Math.max(0, agl); let s = w.turb * (1 - .75 * smooth(3000, 9000, p.y));
    if (a < 700 && w.wind > 4) { const g = this.grad(Math.floor(p.x / 160), Math.floor(p.z / 160)); s += w.wind * .035 * (.4 + 4 * Math.min(.5, Math.hypot(g[0], g[1]))) * Math.exp(-a / 260); }
    if (w.cov > .2 && p.y > w.base - 100 && p.y < w.top) s += (w.bolt ? 1.6 : .7) * w.cov * clamp((w.top - w.base) / 1500, .3, 1.5);
    return s;
  }
}
