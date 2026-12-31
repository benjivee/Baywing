// Places on the real Earth (WGS84) and the flat piece of ground that the flight physics works on.
//
// The physics, the aircraft and every game system use a scene in metres: x to the right, z towards the viewer, y up. On the
// real Earth that scene is a chart: a flat map around one point (the anchor) where distance and direction from the anchor
// are true. A straight line through the anchor is a great circle. Before the aircraft is far from the anchor, the chart moves
// along (see Chart.moved), so that its errors stay below a few centimetres and no numbers get large.
//
// Angles here are in radians unless a name ends in D (degrees). Heights are above mean sea level, which is taken as the
// ellipsoid: the real difference, up to about 100 m, only shifts everything together.
import { Cartographic, EllipsoidGeodesic, Ellipsoid, JulianDate, Simon1994PlanetaryPositions, Transforms, Matrix3, Cartesian3 } from '../../vendor/cesium/cesium.js';
export const A = 6378137, F = 1 / 298.257223563, B = A * (1 - F), E2 = F * (2 - F), EP2 = E2 / (1 - E2), RAD = Math.PI / 180, R0 = 6371008.8;
const { sin, cos, sqrt, atan2, PI, abs, hypot } = Math;
export const wrap = a => a - 2 * PI * Math.round(a / (2 * PI)), wrapD = a => a - 360 * Math.round(a / 360);

// Latitude, longitude and height to a point in the Earth's own frame (ECEF, metres)
export function toEcef(lat, lon, h = 0, o = [0, 0, 0]) { const s = sin(lat), c = cos(lat), N = A / sqrt(1 - E2 * s * s); o[0] = (N + h) * c * cos(lon); o[1] = (N + h) * c * sin(lon); o[2] = (N * (1 - E2) + h) * s; return o; }
// Back again (Bowring, twice: exact to well below a millimetre from the deepest sea to space)
export function fromEcef(x, y, z, o = [0, 0, 0]) {
  const p = hypot(x, y); let t = atan2(z * A, p * B), lat = 0; for (let i = 0; i < 2; i++) { const s = sin(t), c = cos(t); lat = atan2(z + EP2 * B * s * s * s, p - E2 * A * c * c * c); t = atan2(B * sin(lat), A * cos(lat)); }
  const s = sin(lat), c = cos(lat), N = A / sqrt(1 - E2 * s * s); o[0] = lat; o[1] = atan2(y, x); o[2] = c > .5 ? p / c - N : z / s - N * (1 - E2); return o;
}

export class Chart {
  // turn: true bearing of the scene's -z direction at the anchor
  constructor(lat, lon, turn = 0) {
    this.lat = lat; this.lon = wrap(lon); this.turn = wrap(turn); const s = sin(lat), c = cos(lat), S = sin(lon), C = cos(lon); this.O = toEcef(lat, lon); const e = [-S, C, 0], n = [-s * C, -s * S, c], st = sin(turn), ct = cos(turn);
    this.U = [c * C, c * S, s]; this.X = e.map((v, i) => v * ct - n[i] * st); this.Z = e.map((v, i) => -v * st - n[i] * ct); // scene axes in the Earth's frame
    const w = 1 - E2 * s * s; this.M = A * (1 - E2) / (w * sqrt(w)); this.N = A / sqrt(w); this.e = [sin(turn), cos(turn)]; this.t = [0, 0, 0];
  }
  // Radius of the ground in the direction of scene point (x, z)
  rad(x, z, r) { const n = (-z * this.e[1] - x * this.e[0]) / r, a = n * n; return 1 / (a / this.M + (1 - a) / this.N); }
  // Scene point to latitude and longitude
  ll(x, z, o = [0, 0]) {
    const r = hypot(x, z); if (r < 1e-9) { o[0] = this.lat; o[1] = this.lon; return o; } const R = this.rad(x, z, r), q = r / R, a = sin(q) * R / r, h = -2 * R * sin(q / 2) ** 2, X = this.X, Z = this.Z, U = this.U, O = this.O;
    const g = fromEcef(O[0] + X[0] * x * a + Z[0] * z * a + U[0] * h, O[1] + X[1] * x * a + Z[1] * z * a + U[1] * h, O[2] + X[2] * x * a + Z[2] * z * a + U[2] * h, this.t); o[0] = g[0]; o[1] = g[1]; return o;
  }
  // Latitude and longitude to a scene point. True anywhere on Earth in distance (within 0.5%) and direction, exact nearby.
  xz(lat, lon, o = [0, 0]) {
    const p = toEcef(lat, lon, 0, this.t), O = this.O, X = this.X, Z = this.Z, U = this.U, a = p[0] - O[0], b = p[1] - O[1], c = p[2] - O[2], x = a * X[0] + b * X[1] + c * X[2], z = a * Z[0] + b * Z[1] + c * Z[2], u = a * U[0] + b * U[1] + c * U[2], r = hypot(x, z);
    if (r < 1e-9) { o[0] = o[1] = 0; if (u < -1e6) o[1] = PI * R0; return o; } const R = this.rad(x, z, r), d = R * atan2(r, R + u), k = d / r; o[0] = x * k; o[1] = z * k;
    if (d < 3e5) for (let i = 0; i < 2; i++) { const q = this.ll(o[0], o[1], this.t2 ||= [0, 0]), dn = (lat - q[0]) * this.M, de = wrap(lon - q[1]) * this.N * cos(lat); if (abs(dn) + abs(de) < 1e-6) break; const th = this.north(o[0], o[1]), s = sin(th), cc = cos(th); o[0] += dn * s + de * cc; o[1] += -dn * cc + de * s; } // the last fraction of a millimetre
    return o;
  }
  // Scene heading of true north at a point. A true bearing plus this is a scene heading.
  north(x, z) { const f = this.frame(x, z), lon = f.lon, lat = f.lat, s = sin(lat), n = [-s * cos(lon), -s * sin(lon), cos(lat)]; return atan2(n[0] * f.X[0] + n[1] * f.X[1] + n[2] * f.X[2], -(n[0] * f.Z[0] + n[1] * f.Z[1] + n[2] * f.Z[2])); }
  // The scene's axes carried along the ground to (x, z): where it is on Earth and how the scene stands there
  frame(x, z) {
    const g = this.ll(x, z, [0, 0]), O = toEcef(g[0], g[1]), r = hypot(x, z), U = [cos(g[0]) * cos(g[1]), cos(g[0]) * sin(g[1]), sin(g[0])]; let X = this.X, Z = this.Z;
    if (r > 1e-6) { // turn the axes by the rotation that takes the old up to the new one
      const u = this.U, v = [u[1] * U[2] - u[2] * U[1], u[2] * U[0] - u[0] * U[2], u[0] * U[1] - u[1] * U[0]], c = u[0] * U[0] + u[1] * U[1] + u[2] * U[2], k = 1 / (1 + c), rot = a => { const d = (a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) * k; return [a[0] * c + v[1] * a[2] - v[2] * a[1] + v[0] * d, a[1] * c + v[2] * a[0] - v[0] * a[2] + v[1] * d, a[2] * c + v[0] * a[1] - v[1] * a[0] + v[2] * d]; }; X = rot(X); Z = rot(Z);
    }
    return { lat: g[0], lon: g[1], O, X, Z, U };
  }
  // A new chart around scene point (x, z) whose axes point the same way there. Old point p is new point p - (x, z).
  moved(x, z) { const g = this.ll(x, z), n = this.north(x, z); return new Chart(g[0], g[1], -n); }
}

// ---- Long distances (Vincenty's method, from CesiumJS) ----
const c1 = new Cartographic(), c2 = new Cartographic(), ell = Ellipsoid.WGS84;
export class Leg {
  constructor(la1, lo1, la2, lo2) { Cartographic.fromRadians(la1 === undefined ? 0 : lo1, la1, 0, c1); Cartographic.fromRadians(lo2, la2, 0, c2); const same = abs(la1 - la2) + abs(wrap(lo1 - lo2)) < 1e-10; this.g = null; this.a = [la1, lo1]; this.b = [la2, lo2]; try { if (!same) this.g = new EllipsoidGeodesic(c1, c2, ell); } catch { this.g = null; } const far = !this.g && !same; this.length = this.g ? this.g.surfaceDistance : far ? PI * R0 : 0; if (!Number.isFinite(this.length)) { this.g = null; this.length = PI * R0; } this.start = this.g ? wrap(this.g.startHeading) : 0; this.end = this.g ? wrap(this.g.endHeading) : 0; }
  // Point at a distance from the start
  at(d) { if (!this.g) return [...this.a]; const p = this.g.interpolateUsingSurfaceDistance(Math.min(this.length, Math.max(0, d)), c1); return [p.latitude, p.longitude]; }
}
// Distance and true bearing between two points. Quick, for lists and the map (sphere, within 0.6%)
export function near(la1, lo1, la2, lo2) { const s = sin((la2 - la1) / 2), t = sin((lo2 - lo1) / 2), a = s * s + cos(la1) * cos(la2) * t * t; return 2 * R0 * Math.asin(Math.min(1, sqrt(a))); }
export const bearing = (la1, lo1, la2, lo2) => atan2(sin(lo2 - lo1) * cos(la2), cos(la1) * sin(la2) - sin(la1) * cos(la2) * cos(lo2 - lo1));

// ---- Sun ----
const jd = new JulianDate(), m3 = new Matrix3(), v3 = new Cartesian3();
// Direction to the sun in the Earth's frame at a moment (Date)
export function sunEcef(date) { JulianDate.fromDate(date, jd); const p = Simon1994PlanetaryPositions.computeSunPositionInEarthInertialFrame(jd, v3), M = Transforms.computeTemeToPseudoFixedMatrix(jd, m3); Matrix3.multiplyByVector(M, p, v3); const l = hypot(v3.x, v3.y, v3.z); return [v3.x / l, v3.y / l, v3.z / l]; }
// Declination of the sun, and the longitude where it is noon now (radians)
// The moment today when the evening sun stands 4.5 degrees high over a place (radians)
export function goldenAt(lat, lon, day = new Date()) { let t = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 18) - lon / RAD / 15 * 36e5; for (let i = 0; i < 4; i++) { const { dec, lon: s } = sunOver(new Date(t)), H = Math.acos(Math.min(1, Math.max(-1, (Math.sin(4.5 * RAD) - Math.sin(lat) * Math.sin(dec)) / Math.max(1e-6, Math.cos(lat) * Math.cos(dec))))); t += wrap(H - (lon - s)) / (2 * Math.PI) * 864e5; } return new Date(t); }
export function sunOver(date) { const s = sunEcef(date); return { dec: Math.asin(s[2]), lon: atan2(s[1], s[0]) }; }

// ---- Web Mercator tiles ----
export const LATM = 85.0511287798066 * RAD;
// Beyond this latitude the web map has no tiles. Around the poles a degree of longitude has hardly any width, so nothing there may be searched by map squares
export const offMap = lat => abs(lat) > LATM;
export const mercX = lon => .5 + wrap(lon) / (2 * PI), mercY = lat => { const s = sin(Math.max(-LATM, Math.min(LATM, lat))); return .5 - Math.log((1 + s) / (1 - s)) / (4 * PI); }, unX = x => (x - .5) * 2 * PI, unY = y => PI / 2 - 2 * Math.atan(Math.exp((y - .5) * 2 * PI));
export const dms = (v, p, n, dp = 0) => { const k = 10 ** dp, t = Math.round(abs(v) * 60 * k), d = Math.floor(t / (60 * k)), m = t / k - d * 60; return `${d}°${m.toFixed(dp).padStart(dp ? 3 + dp : 2, '0')}′${v < 0 && t ? n : p}`; }, place = (lat, lon, dp = 1) => `${dms(lat / RAD, 'N', 'S', dp)} ${dms(lon / RAD, 'E', 'W', dp)}`;
