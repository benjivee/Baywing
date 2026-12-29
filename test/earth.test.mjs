// The Earth: coordinates, charts and distances, checked against CesiumJS
import { Ellipsoid, Cartesian3, Cartographic, WebMercatorTilingScheme } from '../vendor/cesium/cesium.js';
import { Chart, Leg, toEcef, fromEcef, near, wrap, RAD, sunOver, mercX, mercY } from '../js/earth/geo.js';
let n = 0, bad = 0; const ok = (c, t) => { n++; if (!c) { bad++; console.log('FAIL', t); } }, D = RAD, rnd = (() => { let s = 7; return () => (s = s * 16807 % 2147483647) / 2147483647; })();
export const PLACES = { Toronto: [43.6767, -79.6306], 'New York': [40.6398, -73.7789], London: [51.4706, -.4619], Paris: [49.0128, 2.55], Tokyo: [35.5523, 139.7797], Sydney: [-33.9461, 151.1772], Rio: [-22.81, -43.2506], 'Saint Helena': [-15.9577, -5.6459], Lhasa: [29.2978, 90.9119], Atlantic: [45, -35], Longyearbyen: [78.2461, 15.4656], 'South Pole': [-89.99, 0], 'North Pole': [89.999, 120], Fiji: [-17.7554, 177.4434], 'Date line': [0, 179.9999] };
let e1 = 0, e2 = 0, e3 = 0, e4 = 0, e5 = 0, e6 = 0;
for (const k in PLACES) {
  const [la, lo] = PLACES[k].map(v => v * D);
  for (const h of [-400, 0, 12000, 80000]) { const p = toEcef(la, lo, h), c = Cartesian3.fromRadians(lo, la, h); e1 = Math.max(e1, Math.hypot(p[0] - c.x, p[1] - c.y, p[2] - c.z)); const g = fromEcef(...p); e2 = Math.max(e2, Math.abs(g[0] - la) * 6.4e6, Math.abs(wrap(g[1] - lo)) * 6.4e6 * Math.cos(la), Math.abs(g[2] - h)); }
  const ch = new Chart(la, lo, rnd() * 6);
  for (let i = 0; i < 40; i++) { const a = rnd() * 6.283, r = rnd() ** 2 * 120000, x = Math.sin(a) * r, z = Math.cos(a) * r, g = ch.ll(x, z), q = ch.xz(...g); e3 = Math.max(e3, Math.hypot(q[0] - x, q[1] - z)); if (r < 60000 && r > 100) { const L = new Leg(la, lo, ...g); e4 = Math.max(e4, Math.abs(L.length - r)); const br = Math.atan2(x, -z) + ch.turn; e5 = Math.max(e5, Math.abs(wrap(br - L.start)) * r); } }
  // The chart moves along: the aircraft stays exactly where it is, and what is near it moves by almost nothing
  const m = ch.moved(41000, -52000); for (let i = 0; i < 20; i++) { const x = (rnd() - .5) * 6000, z = (rnd() - .5) * 6000, a = ch.ll(41000 + x, -52000 + z), b = m.ll(x, z); e6 = Math.max(e6, near(...a, ...b)); }
}
ok(e1 < 1e-6, `to ECEF as Cesium: ${e1} m`); ok(e2 < 1e-4, `ECEF back: ${e2} m`); ok(e3 < 1e-3, `chart there and back: ${e3} m`); ok(e4 < .15, `distance from the anchor: ${e4} m`); ok(e5 < .3, `direction from the anchor: ${e5} m`); ok(e6 < .35, `after the chart moved: ${e6} m`);
console.log(`errors in metres: ECEF ${e1.toExponential(1)}, back ${e2.toExponential(1)}, chart ${e3.toExponential(1)}, distance within 60 km ${e4.toFixed(3)}, direction ${e5.toFixed(3)}, move of the chart ${e6.toFixed(3)}`);
// Published great circle distances (km)
for (const [a, b, km] of [['Toronto', 'London', 5703], ['London', 'Sydney', 17020], ['New York', 'Tokyo', 10899], ['Paris', 'Rio', 9170]]) { const L = new Leg(...PLACES[a].map(v => v * D), ...PLACES[b].map(v => v * D)); ok(Math.abs(L.length / 1000 - km) < km * .004, `${a} to ${b}: ${L.length / 1000}`); }
// A flight straight ahead on moving charts is a great circle, across the date line and over the pole
for (const [a, b] of [['Toronto', 'London'], ['Tokyo', 'New York'], ['Fiji', 'Sydney'], ['Longyearbyen', 'Tokyo'], ['Sydney', 'Rio']]) {
  const A = PLACES[a].map(v => v * D), B = PLACES[b].map(v => v * D), L = new Leg(...A, ...B); let ch = new Chart(...A, 0), x = 0, z = 0, h = L.start, left = L.length, jump = 0, moves = 0; while (left > 0) { const s = Math.min(1000, left); x += Math.sin(h) * s; z -= Math.cos(h) * s; left -= s; if (Math.hypot(x, z) > 60000) { const g = ch.ll(x, z), t = ch.moved(x, z), q = t.ll(0, 0); jump = Math.max(jump, near(...g, ...q)); ch = t; x = z = 0; moves++; } }
  const g = ch.ll(x, z), off = near(...g, ...B); ok(jump < 1e-3, `${a} to ${b}: position jumped ${jump} m`); ok(off < L.length * 1e-3, `${a} to ${b}: missed by ${off} m`); console.log(`${a} to ${b}: ${Math.round(L.length / 1000)} km, ${moves} chart moves, largest jump ${jump.toExponential(1)} m, arrives ${Math.round(off)} m from the target flying straight ahead`);
}
{ const t = new WebMercatorTilingScheme(), p = t.positionToTileXY(Cartographic.fromDegrees(-79.63, 43.68), 13), s = 2 ** 13; ok(p.x === Math.floor(mercX(-79.63 * D) * s) && p.y === Math.floor(mercY(43.68 * D) * s), 'tile numbers as Cesium'); }
{ const s = sunOver(new Date('2026-06-21T12:00:00Z')); ok(Math.abs(s.dec / D - 23.44) < .02, `solstice ${s.dec / D}`); ok(Math.abs(s.lon / D) < 1, `noon at Greenwich ${s.lon / D}`); const q = sunOver(new Date('2026-03-20T18:00:00Z')); ok(Math.abs(q.dec / D) < .3, 'equinox'); ok(Math.abs(q.lon / D + 88) < 1.5, `18 UTC ${q.lon / D}`); }
{ const { despike } = await import('../js/earth/decode.js'), h = new Float32Array(65536).fill(3), at = (x, y) => y * 256 + x; for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) h[at(196 + i, 196 + j)] = 400 - 60 * Math.hypot(i - 4, j - 4); h[at(60, 60)] = h[at(61, 60)] = 900; h[at(63, 61)] = -300; despike(h, 124); ok(h[at(60, 60)] < 10 && h[at(61, 60)] < 10, 'a false peak beside a pit goes'); ok(h[at(200, 200)] === 400, 'a real rock stays'); }
void Ellipsoid; console.log(`${n - bad} of ${n} checks passed`); if (bad) process.exit(1);
