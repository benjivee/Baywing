// The outline of the six aircraft that have a flight model of their own in aircraft.js. The 3D model and the damage model both read it.
const D = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// What six aircraft with a flight model of their own look like. g: wing area, span, sweep, taper, dihedral. nz: centre of gravity as a share of the length
export const LOOK = {
  b738: { nz: .458, L: 39.5, w: 3.76, h: 4, g: [124.6, 34.3, 25, .24, 6], r: { c: 'air', E: ['pod', [4.83], 1.06, 4.3], wl: 'blend', paint: ['liv', 5] } },
  a320: { nz: .437, L: 37.57, w: 3.95, h: 4.14, g: [122.6, 35.8, 25, .24, 5.1], r: { c: 'air', E: ['pod', [5.75], 1.22, 4.6], wl: 'blend', law: 'fbw', bus: 1, side: 1, paint: ['liv', 7] } },
  b744: { nz: .449, L: 69.3, w: 6.5, h: 7.0, g: [525, 63.4, 37.5, .25, 7], r: { c: 'air', E: ['pod', [11.7, 20.8], 1.38, 6], wl: 'blend', wheels: 4, hump: 1, paint: ['liv', 8] } },
  f16: { nz: .559, L: 14.5, w: 1.5, h: 1.6, g: [27.87, 9.45, 40, .23, 0], r: { c: 'fgt', tail: '', paint: ['mil', 'viper', 'us'] } },
  f22: { nz: .539, L: 18.92, w: 3.5, h: 1.7, g: [78.04, 13.56, 42, .17, -3], r: { c: 'fgt', tail: 'twin', stealth: 1, nozzle2d: 1, paint: ['mil', 'raptor', 'lo'] } },
  a10: { nz: .498, L: 16.26, w: 1.25, h: 1.8, g: [47, 17.53, 1, .65, 4], r: { c: 'bmb', tail: '', E: ['hog'], paint: ['mil', 'hog', 'lo'] } },
};
export function lookOf(o) {
  const id = o.id, K = LOOK[id]; if (!K) return o; const [S, b, sw, tr, di] = K.g, { L, w, h } = K, big = o.kind === 'airliner', cr0 = 2 * S / (b * (1 + tr)), mac = 2 / 3 * cr0 * (1 + tr + tr * tr) / (1 + tr), tanS = Math.tan(sw * D) + cr0 * (1 - tr) / (2 * b), wy = big ? -1 : .1, ymac = b / 6 * (1 + 2 * tr) / (1 + tr);
  return { ...o, L, w, h, b, cat: K.r.c, eng: { ...o.eng, blades: 0 }, gear: { ...o.gear, wr: big ? clamp(.17 * Math.pow(o.mass.max / 1000, .3), .24, .68) : id === 'a10' ? .46 : id === 'f22' ? .46 : .33 }, row: K.r, geo: { z0: -K.nz * L, z1: (1 - K.nz) * L, yw: wy * h * .4, zr: -(ymac * tanS + .25 * mac), cr0, tr, tanS, di, mac, trk: 2 } };
}
