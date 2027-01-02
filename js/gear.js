// What stands between each aircraft and the ground: landing gear legs, tyres and brakes, and the points of the airframe that can
// touch something, with their strength. All of it is worked out from data the aircraft already has: weight, balance, where the
// wheels are, what it was built for and when.
import { specOf, CARRIER } from './specs.js';
import { having, pick } from './fleet/all.js';
import { rotorPoints } from './rotor.js';
const G = 9.80665, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// Legs that are a sprung bar of steel or composite, or rubber cord, in place of an oil and gas strut. They give the landing back.
const SPRUNG = new Set(['c172', 'c152', 'pa18', 'da40', 'sr22', 'pc6', ...having('spr')]);
// Sink rate the gear is built to take again and again, in m/s. Civil rules ask for 10 ft/s, naval jets are built for about 24.
const SINK = { c17: 4.6, c130: 3.6, a400: 3.6, pa18: 3.6, dhc2: 3.6, m7: 3.6, pc6: 3.8, c23: 3.4, a1: 5.5, a6m: 4.6, x15: 4.6, u2: 2.6, v22: 4.6, v280: 4.6, av8b: 4.3, ...pick('sink') };

// Force of the strut when pressed in by d metres: gas gets stiffer the more it is squeezed, then the strut hits its stop
export const strut = (L, d) => L.k * d * (1 + 2.5 * (d / L.stroke) ** 2) + (d > L.stroke ? L.k * 14 * (d - L.stroke) : 0);
// Highest load on a leg that lands with a sink rate v while the wing carries the weight. m: mass on the leg
export function dropTest(L, m, v) { let d = 0, top = 0; for (let i = 0; i < 900 && (v > 0 || i < 2); i++) { const N = strut(L, d) + L.cc * v; top = Math.max(top, N); v -= N / m / 1200; d += v / 1200; } return top; }

export function groundData(s) {
  const g = s.gear, spec = specOf(s.id), ga = s.kind === 'light', jet = s.kind === 'fighter' && s.eng.type !== 'prop', navy = CARRIER.has(s.id) && !s.vtol?.prop && s.id !== 'av8b', max = s.mass.max, tw = !g.none && g.nose[1] > 0;
  g.none || (() => {
    if (navy && jet) g.travel = .46; const nm = g.mains.length, wb = g.mains[0][1] - g.nose[1], ns = clamp(g.mains[0][1] / wb, .05, .45), land = Math.max(s.mref || 0, .78 * max), old = !spec.year || spec.year < 1958;
    const vD = SINK[s.id] ?? (navy ? 6.8 : ga ? 3.1 : s.steam && s.eng.type === 'prop' ? 3.8 : 3.2);
    s.legs = [g.nose, ...g.mains].map((c, n) => {
      const share = n ? (1 - ns) / nm : ns, m = share * land, k = share * max * .8 * G / (g.travel * .38), q = Math.sqrt(k * share * max * .8), soft = SPRUNG.has(s.id) || tw && !n, L = { n, x: c[0], y: n ? g.y : g.noseY ?? g.y, z: c[1], main: n > 0, side: Math.sign(c[0]), share, stroke: g.travel, k, cc: q * (soft ? .42 : .95), cr: q * (soft ? .3 : 1.25), sprung: soft, r: g.wr || (jet ? .4 : s.kind === 'airliner' ? .56 : .24) };
      L.sink = vD; L.lim = Math.max(dropTest(L, m, vD), (n ? 2.1 : tw ? 5 : 4.2) * share * max * G); L.ult = L.lim * 1.5; // rules ask for half as much again before it breaks
      L.mw = clamp(.0065 * share * max, 2, 1e4); L.abs = !ga && !old; L.brake = n || s.row?.bike ? g.brake : 0; if (s.row?.skid && n || s.heli?.skid) L.skid = true; // the X-15 lands on two steel skids
      return L;
    });
    if (!tw) { const N = s.legs[0]; N.lim = Math.max(N.lim, .8 * s.legs[1].lim * nm / 2 * (ga ? 1.15 : .8)); N.ult = N.lim * 1.5; } s.navy = navy;
  })();
  s.body = airframe(s, tw);
}

// Points of the airframe. m: mass that the point feels when it is pushed up, crush: metres of structure that can fold,
// yield: force at which it starts to fold, cap: energy that destroys the part. at: how far out along the wing, 1 is the tip.
function airframe(s, tw) {
  const H = s.hull, h = s.h, L = s.L, q = s.geo || {}, z0 = q.z0 ?? -L * .52, z1 = q.z1 ?? L * .48, M = s.mref || s.mass.empty + s.mass.payload + .45 * s.mass.fuel, I = s.I, P = [], none = s.gear.none, gy = none ? -99 : s.gear.y + s.gear.travel, gz = none ? 0 : s.gear.mains[0][1], rest = Math.tan(s.gear.rest || 0);
  const add = (part, x, y, z, v, a, crush, o = {}) => { if (!none && !o.keep) y = Math.max(y, gy + .12 - (z - gz) * rest * (z > 0 ? -1 : 1) * (tw ? 1 : 0)); const m = 1 / (1 / M + z * z / I[1] + x * x / I[0]); P.push({ part, x, y, z, m, k: m * 170, c: m * 7, yield: m * a, cap: .5 * m * v * v, crush, A: s.w * L * .09, ...o }); };
  const [nose, tail, tl, tr] = H, mid = H[4] || [0, -h * .48, 0], line = z => none ? -99 : gy + (tail[1] - gy) * clamp((z - gz) / (tail[2] - gz), 0, 1);
  add('nose', ...nose, 13, 150, h * .4, { keep: 1 }); add('fuse', 0, -h * .46, z0 * .5, 15, 140, h * .3); add('fuse', ...mid, 16, 150, h * .3, { keep: 1 }); { const z = z1 * .45; add('fuse', 0, Math.max(mid[1] * .92, line(z) + .15), z, 15, 130, h * .3); } add('tail', ...tail, 9, 90, h * .3, { keep: 1, A: s.w * L * .03 });
  for (const sd of [-1, 1]) for (const z of [z0 * .5, z1 * .4]) add('fuse', sd * s.w * .5, 0, z, 14, 130, s.w * .3, { side: sd }); // the flanks, for an aircraft that comes to lie on its side
  add('roof', 0, h * .55, z0 * .4, 11, 110, h * .35); add('fin', 0, h * .5 + Math.min(L * .13, s.b * .22), z1 - L * .08, 5, 45, h * .5, { A: L * L * .004 });
  const yr = q.yw ?? Math.min(tl[1], -h * .2), wing = (t, sd, at, v, a) => { const x = Math.abs(t[0]) * at, k = at === 1 ? 1 : at; add(sd < 0 ? 'wingL' : 'wingR', sd * x, yr + (t[1] - yr) * k - (at < 1 ? .1 : 0), t[2] * k, v, a, .5, { keep: at === 1, at, A: s.S * .05 }); }; if (!s.heli || s.heli.wing) for (const [t, sd] of [[tl, -1], [tr, 1]]) { wing(t, sd, 1, 6.5, 55); wing(t, sd, .5, 9, 80); }
  if (s.heli) { for (const [[x, y, z], n] of rotorPoints(s)) add('prop', x, y, z, 1.5, 25, .6, { n, A: .05, keep: 1, rim: 1 }); return P; }
  const E = s.eng, prop = E.type === 'prop' && E.dia && !E.electric, lay = s.row?.E?.[0]; H.slice(5).forEach(p => { const n = E.y.reduce((b, y, i) => Math.abs(y - p[0]) < Math.abs(E.y[b] - p[0]) ? i : b, 0); add('eng', ...p, 7, 70, 1, { keep: 1, n }); });
  if (prop && lay !== 'tilt' && lay !== 'joby') E.y.forEach((x, n) => add('prop', x, (Math.abs(x) > .3 ? (q.yw ?? 0) : 0) - E.dia * .48, Math.abs(x) > .3 ? -s.c * .9 : z0 + .2, 1.5, 25, .6, { n, A: .05 }));
  return P;
}
