// Other aircraft on the ground and around the airfields. Parked ones have mass and stand on springs: a hit, a blast or gunfire rocks
// them, tips them over, tears parts off and sets them on fire. On the maps without air traffic of their own, some of them
// taxi to the runway, fly a circuit, land and come back.
import * as T from 'three';
import { still } from './airfield.js';
import { FLEET } from './fleet.js';
import { strut } from './gear.js';
import { explode, boomed } from './fx.js';
import { paintU } from './models.js';
const { min, max, abs, sin, cos, tan, atan, atan2, asin, sqrt, hypot, floor, ceil, PI, sign, random } = Math, clamp = (x, a, b) => min(b, max(a, x)), rnd = (a, b) => a + random() * (b - a), V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), wrap = a => atan2(sin(a), cos(a)), smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const G = 9.81, A = V(), B = V(), C = V(), D = V(), E = V(), NN = V(), Q = new T.Quaternion(), Q2 = new T.Quaternion(), EU = new T.Euler(0, 0, 0, 'YXZ'), M = new T.Matrix4(), ZERO = new T.Matrix4().makeScale(0, 0, 0), X1 = V(1, 0, 0);
// How many aircraft move at the airfield near the camera
const MOVE = { low: 1, medium: 2, high: 3, ultra: 4 };
export const massOf = s => s.mass.empty + .4 * s.mass.fuel;

// Which part of an aircraft is at a point of its own frame (x right, y up, z back), or null
export function partAtPoint(s, x, y, z) {
  const q = s.geo || {}, z0 = q.z0 ?? -s.L * .52, z1 = q.z1 ?? s.L * .48, hw = s.w / 2, ax = abs(x), hb = s.b / 2; if (z < z0 - .2 || z > z1 + .2 || ax > hb) return null;
  if (ax < hw && abs(y) < s.h * .55) return z < z0 + s.L * .12 ? 'nose' : z > z1 - s.L * .2 ? 'tail' : 'fuse';
  const tip = s.hull[3], tz = tip[2], yw = q.yw ?? min(tip[1], -s.h * .2), k = ax / hb, c = s.c * (1.35 - .8 * k), zm = q.tanS !== undefined ? ax * q.tanS + (q.zr ?? 0) + (q.cr0 || s.c) * .5 * (1 - k * .5) : tz * k; if (ax > hw * .8 && abs(y - (yw + (tip[1] - yw) * k)) < .7 + s.h * .06 && abs(z - zm) < c * .62) return x < 0 ? 'wingL' : 'wingR';
  const top = s.h * .5 + min(s.L * .13, s.b * .22) * 1.5; if (z > z1 - s.L * .2 && (ax < .6 && y > 0 && y < top || ax < hb * .4 && abs(y - s.h * .3) < .8)) return 'fin';
  for (const p of s.hull.slice(5)) if (abs(x - p[0]) < 1.2 && y > p[1] - .3 && y < p[1] + 2.4 && z > p[2] - 2.5 && z < p[2] + 3) return 'eng'; return null;
}
// Corners of a route rounded off, then a point every step metres
export function rounded(R, step, r = 24) {
  R = R.filter((p, i) => !i || hypot(p[0] - R[i - 1][0], p[1] - R[i - 1][1]) > 2); const L = [R[0]]; for (let i = 1; i < R.length - 1; i++) { const a = R[i - 1], b = R[i], c = R[i + 1], l1 = hypot(b[0] - a[0], b[1] - a[1]), l2 = hypot(c[0] - b[0], c[1] - b[1]), q = min(r, l1 / 2, l2 / 2); for (let k = 0; k <= 8; k++) { const t = k / 8, u = 1 - t, p = j => u * u * (b[j] + (a[j] - b[j]) * q / l1) + 2 * u * t * b[j] + t * t * (b[j] + (c[j] - b[j]) * q / l2); L.push([p(0), p(1)]); } } L.push(R.at(-1));
  const P = [L[0]]; let d = step; for (let i = 1; i < L.length; i++) { const [x0, z0] = L[i - 1], [x1, z1] = L[i], l = hypot(x1 - x0, z1 - z0); while (d <= l) { P.push([x0 + (x1 - x0) * d / l, z0 + (z1 - z0) * d / l]); d += step; } d -= l; } if (hypot(P.at(-1)[0] - R.at(-1)[0], P.at(-1)[1] - R.at(-1)[1]) > 1) P.push([...R.at(-1)]); return P;
}

// The whole trip of one aircraft: stand, runway, circuit, landing and back. Points with place, height, speed and what goes on there.
// a: the airfield, p: its stand, e: runway end, back: the far end, W: the map. Null where hills, water or other aircraft are in the way
export function trip(F, W, p, e, back, s, busy = []) {
  const light = s.kind === 'light', jet = s.eng.type !== 'prop', st = { x: p.x, z: p.z, h: p.h, r: max(s.L, 12) }, r1 = F.route(st, e), r2 = r1 && F.route(st, back); if (!r2) return null; r1.unshift([p.x, p.z]); r2.unshift([p.x, p.z]);
  const vr = s.v.ref * .5144, R0 = light ? 9 : 24, out = rounded(r1, 4, R0), home = rounded(r2, 4, R0).reverse(), ux = sin(e.crs), uz = -cos(e.crs), along = q => (q[0] - e.x) * ux + (q[1] - e.z) * uz, off = q => (q[0] - e.x) * uz * -1 + (q[1] - e.z) * ux;
  const clear = L => L.every(q => !busy.some(o => o !== p && hypot(o.x - q[0], o.z - q[1]) < (s.b + max(o.s.b, o.s.L)) * .42) && W.surface(q[0], q[1]) !== 'water'); if (!clear(out) || !clear(home)) return null;
  const edge = e.w / 2 + s.L * .6 + 14; let hold = out.findIndex(q => abs(off(q)) < edge && along(q) > -400 && along(q) < e.len + 400); if (hold < 3) return null; const a0 = along(out.at(-1)), run = clamp(vr * vr / (2 * (light ? 1.6 : jet ? 2.6 : 1.9)), 120, 2600), land = light ? 120 : 330, stop = vr * vr / 4.2; if (a0 + run > e.len - 100 || land + stop > e.len - 60) return null;
  // Beside the runway there and back again, with a half circle at each end
  const v = vr * 1.32, R = v * v / (G * tan((light ? 20 : 24) * PI / 180)), top = light ? 260 : 460, grade = light ? .075 : jet ? .13 : .1, sl = tan(3.2 * PI / 180), fin = (light ? 700 : 2600), turn = e.len + (light ? 250 : 900), at = (al, o) => [e.x + ux * al - uz * o, e.z + uz * al + ux * o]; let best = null;
  for (const side of [1, -1]) {
    const L = [], put = (al, o) => L.push(at(al, o * side)); for (let al = a0; al < turn; al += 20) put(al, 0); const n = ceil(PI * R / 20); for (let i = 0; i < n; i++) put(turn + sin(i / n * PI) * R, R - cos(i / n * PI) * R); for (let al = turn; al > -fin; al -= 20) put(al, 2 * R); for (let i = 0; i < n; i++) put(-fin - sin(i / n * PI) * R, R + cos(i / n * PI) * R); for (let al = -fin; al < land; al += 20) put(al, 0); const m = L.length; put(land, 0);
    const need = L.map(([x, z], i) => { const far = min(i * 20 - run, (m - i) * 20); return far > 0 ? W.height(x, z) - 4 + min(light ? 90 : 130, far * .034) : -1e9; }); const y0 = W.height(...at(a0 + run, 0)), y1 = W.height(...at(land, 0)); let ok = null; for (const up of [0, 120, 260, 420]) { const y = L.map((_, i) => min(e.elev + top + up, i * 20 < run ? 0 + y0 : y0 + (i * 20 - run) * grade, y1 + (m - i) * 20 * sl)); if (y.every((q, i) => q >= need[i])) { ok = y; break; } } if (ok && (!best || ok.length < best.y.length)) best = { L, y: ok, m };
  }
  if (!best) return null;
  const P = [], add = (q, k, y) => P.push({ x: q[0], z: q[1], k, y, d: P.length ? P.at(-1).d + hypot(q[0] - P.at(-1).x, q[1] - P.at(-1).z) : 0 }); out.slice(0, -1).forEach(q => add(q, 'taxi')); const lift0 = P.length + ceil(run / 20); best.L.forEach((q, i) => add(q, i * 20 < run ? 'roll' : i < best.m ? 'air' : 'land', best.y[i])); const touch = P.length - 1, a1 = along(home[0]); for (let al = land + 8; al < a1 - 4; al += 8) add(at(al, 0), al < land + stop ? 'land' : 'back'); home.forEach(q => add(q, 'back'));
  // Speeds: slow in turns, and never more than what can be braked away in time
  const tx = light ? 7 : 11, n = P.length; for (let i = 0; i < n; i++) { const q = P[i], a = P[max(0, i - 2)], b = P[min(n - 1, i + 2)], h1 = atan2(q.x - a.x, -(q.z - a.z)), h2 = atan2(b.x - q.x, -(b.z - q.z)), l = (b.d - a.d) / 2 || 1; q.c = i && i < n - 1 ? wrap(h2 - h1) / l : 0; q.v = q.k === 'air' ? (P[touch].d - q.d < 2500 ? vr * 1.04 + (v - vr * 1.04) * smooth(1200, 2500, P[touch].d - q.d) : v) : q.k === 'roll' ? vr * 1.1 : q.k === 'land' ? vr : clamp(sqrt(.9 / max(1e-4, abs(q.c))), 2.4, tx); } P[n - 1].v = 0; P[0].v = 1;
  for (let i = n - 2; i >= 0; i--) P[i].v = min(P[i].v, sqrt(P[i + 1].v ** 2 + 2 * (P[i].k === 'land' ? 2.1 : P[i].k === 'air' ? .8 : .8) * (P[i + 1].d - P[i].d)));
  return { P, hold, lift: lift0, touch, clear: P.findIndex((q, i) => i > touch && q.k === 'back' && abs(off([q.x, q.z])) > edge), acc: light ? 1.6 : jet ? 2.6 : 1.9, vr, e, L: P[n - 1].d, again: P.findIndex((q, i) => i > lift0 && along([q.x, q.z]) > e.len * .75) };
}

export class Ramp {
  // o: scene, cam, sky, combat, wreck, world(), f(), q(), battle(), say(text), busy(): the player needs the runway
  constructor(o) {
    this.o = o; this.root = new T.Group(); this.root.name = 'ramp'; o.scene.add(this.root); this.sites = new Map(); this.loose = []; this.near = []; this.t = 0; this.scan = 0; this.stay = null; this.wait = 6; boomed.f = (p, s) => this.blast(p, s);
    const g = new T.BufferGeometry(), at = (k, n) => { const a = new T.BufferAttribute(new Float32Array(240 * n), n); a.setUsage(T.DynamicDrawUsage); g.setAttribute(k, a); }; at('position', 3); at('c', 4); this.lamps = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, uniforms: { uH: { value: 800 } }, vertexShader: 'attribute vec4 c;varying vec3 k;uniform float uH;void main(){vec4 m=viewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_Position.z-=.002*gl_Position.w;k=c.rgb;gl_PointSize=clamp(c.a*uH/-m.z,2.2,46.);}', fragmentShader: 'varying vec3 k;void main(){float r=length(gl_PointCoord-.5)*2.;float a=exp(-r*r*9.)*1.5+exp(-r*r*2.5)*.15-.012;if(a<=0.)discard;gl_FragColor=vec4(k*a,0.);}' })); this.lamps.frustumCulled = false; this.lamps.renderOrder = 31; this.lamps.visible = false; o.scene.add(this.lamps);
  }
  // Puts every aircraft back on its stand
  clear() { for (const p of [...this.loose]) this.back(p); this.loose.length = 0; this.sites.clear(); this.near = []; this.scan = 0; this.stay = null; this.wait = 6; this.lock = null; }
  back(p) { if (p.g) { this.root.remove(p.g); this.o.wreck.mend(p.g); for (const m of p.own || []) m.dispose(); p.g = null; } this.show(p, true); }
  show(p, on) { p.out = !on; for (const me of p.q.set || []) { me.setMatrixAt(p.q.i, on ? p.q.m4 : ZERO); me.instanceMatrix.needsUpdate = true; } p.shown = p.q.set?.length || 0; }
  // The real Earth moves its zero point along with the flight
  shift(x, z) { for (const p of this.loose) { p.x -= x; p.z -= z; if (p.b) { p.b.p.x -= x; p.b.p.z -= z; } } this.scan = 0; for (const s of this.sites.values()) s.fresh = false; }

  // ---- Who stands where ----
  // Every airfield with aircraft in reach. On the real Earth each has a chart of its own, so places go through its matrix
  site(af) {
    let S = this.sites.get(af); if (!S) { S = { af, L: [], fresh: false }; for (const id in af.ap) for (const q of af.ap[id].stands) { const s = FLEET[q.id]; if (s) S.L.push({ q, s, ap: af.ap[id], m: massOf(s), hp: 1, r: max(s.b, s.L) / 2 }); } this.sites.set(af, S); }
    if (!S.fresh) { S.fresh = true; af.root.updateWorldMatrix(true, false); const m = af.root.matrixWorld, n = atan2(m.elements[2], m.elements[0]); for (const p of S.L) if (!p.out) { A.set(p.q.x, 0, p.q.z).applyMatrix4(m); p.x = A.x; p.z = A.z; p.h = p.q.h - n; p.y = null; } } return S;
  }
  // Looks round for aircraft near the camera and the player. Those too far away need no thought
  look(c, f) {
    const W = this.o.world(), L = this.near = []; const sites = W.earth ? [...W.fields.values()].filter(F => F.state === 'on' && F.w?.fields?.ap).map(F => F.w.fields) : W.fields?.ap ? [W.fields] : []; for (const af of sites) for (const p of this.site(af).L) { const d = min(hypot(p.x - c.x, p.z - c.z), f ? hypot(p.x - f.x, p.z - f.z) : 1e9); if (d > 3000 && !p.mv && !p.b) continue; if (p.y === null) this.settle(p, W); L.push(p); } for (const S of this.sites.keys()) if (!sites.includes(S)) this.sites.delete(S);
  }
  lift(s) { return -s.gear.y - .33 * s.gear.travel; }
  settle(p, W) { p.y = W.height(p.x, p.z) + this.lift(p.s); p.th = p.s.gear.rest || 0; p.ph = 0; p.v = p.v || V(); }
  quat(p, q = Q) { return p.b ? q.copy(p.b.q) : q.setFromEuler(EU.set(p.th, -p.h, -p.ph, 'YXZ')); }

  // Takes an aircraft off the shared picture and gives it a body of its own
  free(p) {
    if (p.g) return p.g; const o = still(p.s.id, this.o.env), g = p.g = new T.Group(), inn = p.down = new T.Group(); inn.rotation.x = -(p.s.gear.rest || 0); for (const [geo, m] of o.parts) { const me = new T.Mesh(geo, m); me.castShadow = me.receiveShadow = true; inn.add(me); } g.add(inn); this.root.add(g); this.show(p, false); if (!this.loose.includes(p)) this.loose.push(p); this.pose(p); return g;
  }
  pose(p) { const g = p.g; if (!g) return; if (p.b) { g.position.copy(p.b.p); g.quaternion.copy(p.b.q); } else { g.position.set(p.x, p.y, p.z); this.quat(p, g.quaternion); } g.updateMatrixWorld(true); }

  // ---- Hits ----
  // What the player's aircraft touches at a point: an object with the mass and speed of the other aircraft
  hit(q) {
    for (const p of this.near) { const dx = q.x - p.x, dz = q.z - p.z; if (dx * dx + dz * dz > p.r * p.r * 1.2 || abs(q.y - (p.b ? p.b.p.y : p.y)) > p.r) continue; this.quat(p, Q2).invert(); A.set(dx, q.y - (p.b ? p.b.p.y : p.y), dz).applyQuaternion(Q2); const part = partAtPoint(p.s, A.x, A.y, A.z); if (!part || p.lost?.has(part)) continue; return { m: p.m, part, p, name: p.s.name, v: this.speed(p, q, V()), push: (J, at, v) => this.knock(p, J, at, v, part) }; } return false;
  }
  speed(p, q, o) { if (!p.b) return p.v ? o.copy(p.v) : o.set(0, 0, 0); return o.copy(p.b.w).cross(B.set(q.x, q.y, q.z).sub(p.b.p)).add(p.b.v); }
  // J: push in N s at world point P. v: how fast the parts met (m/s), which decides what breaks
  knock(p, J, P, v = 0, part = null, rock = false) {
    if (!p.b) {
      this.free(p); const s = p.s; if (p.mv) this.end(p); p.b = { p: V(p.x, p.y, p.z), q: this.quat(p, new T.Quaternion()), v: V().copy(p.v || A.set(0, 0, 0)), w: V(), I: V(s.I[1], s.I[2], s.I[0]), t: 0, rest: 0, puff: 0, leg: s.legs?.map(() => ({ d: .33 * s.gear.travel, ok: true })) || [], pts: s.body.map(() => 0) };
    }
    const b = p.b; b.rest = 0; b.v.addScaledVector(J, 1 / p.m); this.spin(b, E.copy(P).sub(b.p).cross(J)); if (b.w.length() > 5) b.w.setLength(5); if (rock) return; p.hp -= clamp(v * .012, 0, .9); if (v > 7 && part) this.lose(p, part, P, v); if (v > 3) this.crunch(p, P, v);
  }
  spin(b, L) { Q.copy(b.q).invert(); L.applyQuaternion(Q).divide(b.I).applyQuaternion(b.q); b.w.add(L); }
  give(b, m, r, n) { C.copy(r).cross(n); Q.copy(b.q).invert(); C.applyQuaternion(Q); return 1 / m + C.x * C.x / b.I.x + C.y * C.y / b.I.y + C.z * C.z / b.I.z; }
  // What wreck.js needs to know to tear a part off
  flight(p) { const b = p.b, r = V(1, 0, 0).applyQuaternion(b.q), u = V(0, 1, 0).applyQuaternion(b.q), f = V(0, 0, -1).applyQuaternion(b.q); return { s: p.s, vel: b.v, r, u, f, q: b.q, pos: b.p, fuel: p.s.mass.fuel * .4, onGround: true, gs: b.v.length(), w: [b.w.dot(f), b.w.dot(r), -b.w.dot(u)] }; }
  lose(p, part, P, v) {
    const s = p.s, W = this.o.wreck, L = p.lost ||= new Set(); if (L.has(part) || p.hp > .97) return; this.pose(p); const ev = { x: 0, y: 0, z: 0, gs: v }; if (part === 'wingL' || part === 'wingR') { const k = part === 'wingL' ? -1 : 1; A.copy(P).sub(p.b.p).applyQuaternion(Q.copy(p.b.q).invert()); const at = clamp(abs(A.x) / (s.b / 2) - .12, .24, .85); W.part(null, p.g, this.flight(p), { ...ev, broke: 'wing', side: k, at }); } else if (part === 'fin' || part === 'tail') { if (v < 10) return; W.part(null, p.g, this.flight(p), { ...ev, broke: part }); if (part === 'tail') L.add('fin'); } else if (part === 'eng') p.hp -= .3; else return; L.add(part); for (const [i, q] of s.body.entries()) if (q.part === part && (part[0] !== 'w' || q.at === 1)) p.b.pts[i] = 1; if (s.mass.fuel > 0 && random() < .5 && part[0] === 'w') p.hp -= .35;
  }
  crunch(p, P, v) { if (this.t < (p.said || 0)) return; p.said = this.t + .25; this.o.combat.onCrunch?.(D.copy(P), p.b.v, clamp(v / 25, .4, 1.3)); }

  // ---- A loose aircraft: gravity, springs and tyres, and metal on concrete ----
  fall(p, dt) {
    const b = p.b, s = p.s, W = this.o.world(), m = p.m; b.t += dt; b.puff -= dt; if (b.rest > 1 && !b.fire) { if (p.hp < .4 && b.t < 60 && b.puff < 0) { b.puff = .18; this.puff(p, .6); } return; } const n = clamp(ceil(dt * 240), 1, 24), h = dt / n; let touch = 0, scr = 0, sx = 0, sy = 0, sz = 0;
    for (let k = 0; k < n; k++) {
      b.v.y -= G * h; b.p.addScaledVector(b.v, h); Q.set(b.w.x * h / 2, b.w.y * h / 2, b.w.z * h / 2, 0).multiply(b.q); b.q.set(b.q.x + Q.x, b.q.y + Q.y, b.q.z + Q.z, b.q.w + Q.w).normalize(); const g0 = W.height(b.p.x, b.p.z); if (b.p.y - g0 > p.r * 2) continue; const gx = (W.height(b.p.x + 3, b.p.z) - g0) / 3, gz = (W.height(b.p.x, b.p.z + 3) - g0) / 3, N = NN.set(-gx, 1, -gz).normalize(), up = A.set(0, 1, 0).applyQuaternion(b.q).y;
      const push = (r, Jn, mu, roll) => { // normal push Jn at r from the middle, then friction against what is left of the slip
        b.v.addScaledVector(N, Jn / m); this.spin(b, E.copy(r).cross(A.copy(N).multiplyScalar(Jn))); B.copy(b.w).cross(r).add(b.v); B.addScaledVector(N, -B.dot(N)); if (roll !== undefined) { A.set(0, 0, -1).applyQuaternion(b.q); A.addScaledVector(N, -A.dot(N)).normalize(); const l = B.dot(A); B.addScaledVector(A, -l * (1 - roll)); } const sl = B.length(); if (sl < .005) return sl; B.divideScalar(sl); const jt = min(mu * Jn, sl / this.give(b, m, r, B)); b.v.addScaledVector(B, -jt / m); this.spin(b, E.copy(r).cross(A.copy(B).multiplyScalar(-jt))); return sl; };
      if (s.legs && !s.gear.none) for (const L of s.legs) { const g = b.leg[L.n]; if (!g.ok) continue; const r = V(L.x, L.y, L.z).applyQuaternion(b.q), pen = g0 + gx * r.x + gz * r.z - (b.p.y + r.y); if (pen <= 0 || up < .3) { g.d = 0; continue; } touch++; B.copy(b.w).cross(r).add(b.v); const vn = -B.dot(N), F = max(0, strut(L, min(pen, L.stroke * 1.5)) + sign(vn) * min(abs(L.cc * vn), abs(vn) * .4 / (h * this.give(b, m, r, N)))), side = abs(B.dot(A.set(1, 0, 0).applyQuaternion(b.q))); if (pen > L.stroke * 1.35 || F > L.ult * 1.15 || side > 7 + 2 * random() && b.t > .1) { g.ok = false; this.crunch(p, C.copy(r).add(b.p), 6); p.hp -= .06; this.o.wreck.part(null, (this.pose(p), p.g), this.flight(p), { broke: 'leg', x: L.x, y: L.y, z: L.z, gs: 20 }); continue; } push(r, min(F, L.ult * 1.2) * h, .8 * (this.wet ? .6 : 1), .35); }
      for (let i = 0; i < s.body.length; i++) { const q = s.body[i]; if (b.pts[i] || q.part === 'prop') continue; const r = V(q.x, q.y, q.z).applyQuaternion(b.q), pen = g0 + gx * r.x + gz * r.z - (b.p.y + r.y); if (pen <= 0) continue; touch++; B.copy(b.w).cross(r).add(b.v); const vn = B.dot(N), K = this.give(b, m, r, N), Jn = max(0, (-(vn < -1.5 ? 1.12 : 1) * vn + min(2, pen * 6)) / K) * .8; if (vn < -2.5) { p.hp += vn * .008; if (vn < -5.5) { const part = q.part; this.crunch(p, C.copy(r).add(b.p), -vn); if (/wing|fin|tail/.test(part)) { p.hp -= .05; this.lose(p, part, V().copy(r).add(b.p), -vn * 1.5); if (b.pts[i]) continue; } } } const sl = push(r, Jn, W.surface(b.p.x, b.p.z) === 'runway' ? .42 : .6); if (sl > scr) { scr = sl; sx = b.p.x + r.x; sy = b.p.y + r.y; sz = b.p.z + r.z; } }
      if (b.w.lengthSq() > 64) b.w.setLength(8); if (touch) b.w.multiplyScalar(1 - .35 * h);
    }
    p.x = b.p.x; p.z = b.p.z; p.v = b.v; const sp = b.v.length(); b.rest = touch && sp < .12 && b.w.length() < .03 ? b.rest + dt : 0; if (b.rest > 1) { b.v.set(0, 0, 0); b.w.set(0, 0, 0); }
    if (W.surface(p.x, p.z) === 'water' && b.p.y < 1) { b.v.multiplyScalar(1 - min(1, dt * 2)); b.w.multiplyScalar(1 - min(1, dt * 2)); b.p.y = max(b.p.y, -.5 * s.h); }
    const c = this.o.cam.position; if (scr > 3 && hypot(p.x - c.x, p.z - c.z) < 1500) { A.set(sx, sy + .1, sz); if (W.surface(sx, sz) === 'runway') this.o.wreck.spark(A, b.v, 3 + floor(min(9, scr / 3)), 2 + scr * .05); this.o.wreck.mark('ramp' + p.q.x, A, 1, .4); if (b.puff < 0) { b.puff = .05; this.o.combat.smoke.add(A, B.copy(b.v).multiplyScalar(.25), 1.1, 1.3, this.wet ? [.75, .79, .83] : [.55, .53, .5], 3, .3, 1, 1.4, .4); } }
    if (b.fire) { b.fire -= dt; if (b.puff < 0) { b.puff = .06; this.puff(p, 1, true); } if (b.fire <= 0) b.fire = 0; } else if (p.hp < .4 && b.puff < 0) { b.puff = .1; this.puff(p, .8); } if (p.hp < 0 && !p.burnt) this.burn(p);
  }
  puff(p, k, fire) { const s = p.s, S = this.o.combat.smoke, z = sqrt(s.size / 11); A.set(rnd(-.3, .3) * s.w + rnd(-.06, .06) * s.b, s.h * .2, rnd(-.12, .12) * s.L).applyQuaternion(p.b.q).add(p.b.p); if (fire) S.add(A, B.set(rnd(-.5, .5), rnd(2, 4), rnd(-.5, .5)), 1.3 * z, rnd(.5, .9), [5.5, 2.3, .55], 1.2, .85, 0, .8, 3); if (!fire || random() < .5) S.add(A, B.set(rnd(-.6, .6), rnd(2, 4), rnd(-.6, .6)), 1.1 * z, rnd(3, 6), fire ? [.045, .043, .042] : [.35, .35, .36], 4.5, .5 * k, 1, .5, 1.2); }
  burn(p) {
    p.burnt = true; const b = p.b, s = p.s, big = clamp(s.size / 14, .5, 3); b.fire = 45; p.own = []; const swap = new Map(); p.g.traverse(o => { if (!o.isMesh || !o.material || o.userData.debris) return; let c = swap.get(o.material); if (!c) { c = o.material.clone(); if (o.material.userData.paint) paintU.copy(c, o.material); c.color.multiplyScalar(.12); c.envMapIntensity = .15; if (c.clearcoat) c.clearcoat = 0; c.userData = { ...c.userData, burn: { value: 1 } }; swap.set(o.material, c); p.own.push(c); } o.material = c; });
    this.quiet = true; explode(this.o.combat.smoke, A.copy(b.p), big, b.v, 'ground', b.p.distanceTo(this.o.cam.position)); this.quiet = false; this.o.wreck.shards(V().copy(b.p), b.v, 26, .4 + big * .1, [.12, .12, .13], 18, 1); this.crunch(p, b.p, 25); b.v.y += 2.2 / sqrt(big); b.w.addScaledVector(V(rnd(-1, 1), 0, rnd(-1, 1)), .8 / big); b.rest = 0; this.blast(V().copy(b.p), big * .7, p);
  }
  // An explosion pushes and lifts what stands near it, light aircraft most
  blast(P, s = 1, not = null) {
    if (this.quiet) return; const R = 11 + 13 * sqrt(s); for (const p of [...this.near]) { const y = p.b ? p.b.p.y : p.y, d = hypot(p.x - P.x, y - P.y, p.z - P.z) - p.s.w * .5; if (p === not || d > R + p.r * .6) continue; const k = clamp(1 - max(0, d - p.r * .25) / (R + p.r * .35), 0, 1), dv = k * k * 15 * s ** .45 * min(1.3, (4500 / p.m) ** .42), dir = A.set(p.x - P.x, 0, p.z - P.z); if (dir.lengthSq() < .1) dir.set(1, 0, 0); dir.normalize(); const J = V(dir.x * dv, dv * .55, dir.z * dv).multiplyScalar(p.m), at = V(p.x - dir.x * p.r * .35, y - p.s.h * .4, p.z - dir.z * p.r * .35); this.knock(p, J, at, 0, null, dv < .8); if (dv < .8) continue; p.hp -= k * k * 1.5 * s ** .5 * min(1.2, (9000 / p.m) ** .35); if (k > .55 && s > .6) { this.quat(p, Q2).invert(); C.copy(P).sub(B.set(p.x, y, p.z)).applyQuaternion(Q2); this.lose(p, C.z > p.s.L * .3 ? 'tail' : C.x < 0 ? 'wingL' : 'wingR', V().copy(P).lerp(p.b.p, .3), 20); } }
  }
  // Gunfire and rockets near the ground. b: the bullet, step: its way in this moment. The point where it hits, or false
  shot(b, step) {
    if (!this.near.length) return false; for (const p of this.near) { const y = p.b ? p.b.p.y : p.y; if (hypot(b.p.x - p.x, b.p.y - y, b.p.z - p.z) > p.r * 1.2 + step.length()) continue; const n = clamp(ceil(step.length() / 1.2), 1, 24); this.quat(p, Q2).invert(); for (let i = 1; i <= n; i++) { B.copy(b.p).addScaledVector(step, i / n); A.set(B.x - p.x, B.y - y, B.z - p.z).applyQuaternion(Q2); const part = partAtPoint(p.s, A.x, A.y, A.z); if (!part || p.lost?.has(part)) continue; const P = V().copy(B); p.hp -= (b.dmg || 10) * .0045 * min(2.5, (12000 / p.m) ** .4); this.o.wreck.spark(P, C.copy(b.v).multiplyScalar(.05), 5, 5); if (b.rocket) return P; if (p.hp < .75 || p.b) this.knock(p, V().copy(b.v).setLength(p.m * .02), P, 0, part, true); if (p.hp < .15 && part[0] === 'w' && random() < .2) this.lose(p, part, P, 12); return P; } } return false;
  }
  // Loose aircraft run into the ones beside them
  shove(p) {
    const b = p.b; if (b.v.lengthSq() < 1.5 || (p.cool || 0) > this.t) return; for (const o of this.near) { if (o === p || hypot(o.x - p.x, o.z - p.z) > o.r + p.r) continue; const y = o.b ? o.b.p.y : o.y; this.quat(o, Q2).invert(); for (const [i, q] of p.s.body.entries()) { if (b.pts[i] || q.part === 'prop') continue; const w = V(q.x, q.y, q.z).applyQuaternion(b.q).add(b.p); A.set(w.x - o.x, w.y - y, w.z - o.z).applyQuaternion(Q2); const part = partAtPoint(o.s, A.x, A.y, A.z); if (!part || o.lost?.has(part)) continue; const rel = this.speed(p, w, V()).sub(this.speed(o, w, V())), sp = rel.length(); if (sp < .8) continue; const dir = V(o.x - p.x, 0, o.z - p.z).normalize().multiplyScalar(.4).addScaledVector(rel, 1 / sp).normalize(), vn = max(0, rel.dot(dir)), J = dir.clone().multiplyScalar(vn * 1.15 / (1 / min(p.m, q.m) + 1 / o.m)); this.knock(o, J, w, vn, part); this.knock(p, J.clone().negate(), w, vn, q.part); this.o.wreck.spark(w, b.v, 20, 5); p.cool = this.t + .12; return; } }
  }

  // ---- Taxiing and flying round ----
  wind() { const w = this.o.sky.w || {}, d = ((w.dir || 0)) * PI / 180; return [sin(d) * (w.wind || 0), -cos(d) * (w.wind || 0)]; } // where it comes from
  send(ap, first) {
    const W = this.o.world(), F = W.fields, S = this.site(F), wd = this.wind(), ends = W.ends.filter(e => e.ap === ap.id), L = S.L.filter(p => p.ap === ap && !p.mv && !p.b && !p.trips && p.s.legs && p.s.eng.type !== 'rocket'); if (!L.length) return false; if (L[0].y === null || L[0].y === undefined) for (const p of S.L) if (p.y == null) this.settle(p, W);
    for (let n = 0; n < 3; n++) { const p = L[floor(random() * L.length)], E_ = ends.map(e => [e, ends.find(o => o !== e && abs(abs(wrap(o.crs - e.crs)) - PI) < .05 && hypot(o.x - e.x, o.z - e.z) < e.full + 300 && abs((o.x - e.x) * cos(e.crs) + (o.z - e.z) * sin(e.crs)) < 12)]).filter(q => q[1]).sort((a, b) => (sin(b[0].crs) * wd[0] - cos(b[0].crs) * wd[1]) - (sin(a[0].crs) * wd[0] - cos(a[0].crs) * wd[1])).slice(0, 2); for (const [e, o] of E_) { p.trips = (p.trips || 0); const t = trip(F, W, p, e, o, p.s, S.L.filter(q => !q.mv || q.mv.i < 2)); if (!t) continue; this.free(p); if (!p.air) this.wings(p); p.mv = { ...t, seq: this.seq = (this.seq || 0) + 1, d: 0, i: 0, v: 0, go: first ? rnd(1, 6) : rnd(8, 20), dy: 0, pit: 0, vp: 0, hev: 0, vh: 0, bank: 0, acc0: 0, ap: ap.id }; return true; } p.trips = 1; } return false;
  }
  // The same aircraft with its wheels up, its propellers and its lamps
  wings(p) { const o = still(p.s.id, this.o.env, true), u = p.air = new T.Group(); if (!p.s.gear.fixed) for (const [geo, m] of o.parts) { const me = new T.Mesh(geo, m); me.castShadow = me.receiveShadow = true; u.add(me); } u.visible = false; p.g.add(u); this.discM ||= new T.MeshBasicMaterial({ color: 0x2a2c30, transparent: true, opacity: .2, side: T.DoubleSide, depthWrite: false }); this.discG ||= new T.RingGeometry(.1, 1, 28, 1); p.discs = new T.Group(); for (const d of o.discs || []) { const me = new T.Mesh(this.discG, this.discM); me.position.set(d[0], d[1], d[2]); me.scale.setScalar(d[3]); me.renderOrder = 27; p.discs.add(me); } p.g.add(p.discs); p.lights = o.lights || []; }
  end(p) { if (this.lock === p) this.lock = null; const m = p.mv; p.mv = null; p.air?.removeFromParent(); p.air = null; p.discs?.removeFromParent(); p.discs = null; p.down.visible = true; void m; }
  // Does the player need this runway?
  taken(e) { const f = this.o.f(); if (!f || f.crashed) return false; const x = f.pos.x - e.x, z = f.pos.z - e.z, al = x * sin(e.crs) - z * cos(e.crs), of = abs(x * cos(e.crs) + z * sin(e.crs)), h = f.pos.y - e.elev; return h < 60 && of < e.w / 2 + 25 && al > -200 && al < e.len + 200 || h < 420 && of < 900 && al > -7000 && al < e.len + 2500 && !f.onGround; }
  // Is something at x, z (span b, length l) on the next bit of its way?
  ahead(p, x, z, b, l) { const m = p.mv, P = m.P, s = p.s, r = (s.b + max(b, l * .8)) * .46 + 1; if (hypot(x - p.x, z - p.z) > r + s.L + l + 30) return false; const end = min(P.length - 1, m.i + ceil((s.L * .5 + l * .3 + 10) / 4)); for (let i = min(end, m.i + ceil(s.L * .25 / 4)); i <= end; i++) if (hypot(P[i].x - x, P[i].z - z) < r) return true; return false; }
  move(p, dt) {
    const m = p.mv, W = this.o.world(), P = m.P, s = p.s, n = P.length; if (m.go > 0) { if (m.go > dt || this.loose.every(o => !o.mv || o.mv.go > 0 || o.mv.i < o.mv.lift || o.mv.i < o.mv.touch && (P0(o.mv, 'touch') - o.mv.d) / 60 > P[m.hold].d / 8 + 40)) m.go -= dt; return; } if (m.turn !== undefined) { const q = min(m.turn, dt * .16); m.turn -= q; p.h += q; this.pose(p); if (m.turn <= 0) { this.end(p); p.trips = 0; } return; }
    while (m.i < n - 2 && P[m.i + 1].d <= m.d) m.i++; const a = P[m.i], b = P[m.i + 1], l = b.d - a.d || 1, k = clamp((m.d - a.d) / l, 0, 1), hold = P[m.hold].d, air = m.i >= m.lift && m.i < m.touch, e = m.e;
    let vt = a.v + (b.v - a.v) * k, ac = air ? 1.2 : a.k === 'roll' ? m.acc : .8;
    if (m.i < m.hold && !m.ok) { const left = hold - m.d; if (left < 3 && !this.taken(e) && (!this.lock || this.lock === p || this.lock.mv && this.lock.mv.i > this.lock.mv.lift + 60 )) { this.lock = p; m.ok = true; } vt = min(vt, sqrt(max(0, 1.4 * (left - 1)))); }
    // Someone ahead on the taxiway, or the player's aircraft: wait
    if (!air && a.k !== 'roll' && a.k !== 'land') { const f = this.o.f(); if (f && f.onGround && this.ahead(p, f.pos.x, f.pos.z, f.s.b, f.s.L) || this.near.some(o => o !== p && (o.b || o.mv && !(o.mv.go > 0)) && o.y < W.height(o.x, o.z) + 9 && this.ahead(p, o.x, o.z, o.s.b, o.s.L) && !(o.mv && o.mv.turn === undefined && m.seq < o.mv.seq && this.ahead(o, p.x, p.z, s.b, s.L)))) { vt = 0; ac = 1.8; } }
    // The runway is not free: once more round
    if (m.i > m.lift && m.i < m.touch && P[m.touch].d - m.d < 900 && P[m.touch].d - m.d > 350 && (this.taken(e) && this.o.f().onGround || this.loose.some(o => o !== p && o.mv && !(o.mv.go > 0) && (o.mv.i < o.mv.lift + 10 || o.mv.i >= o.mv.touch && o.mv.i < o.mv.clear)))) { const G0 = m.again, z1 = P[G0], n1 = G0 - m.lift - 1, l1 = hypot(z1.x - p.x, z1.z - p.z), y0 = p.y - this.lift(s); m.P = P.slice(); for (let j = 0; j < n1; j++) { const t = j / n1; m.P[m.lift + 1 + j] = { ...z1, c: 0, x: p.x + (z1.x - p.x) * t, z: p.z + (z1.z - p.z) * t, y: y0 + (z1.y - y0) * t * t, d: z1.d - l1 * (1 - t) }; } m.base = m.i = m.lift + 1; m.d = m.P[m.i].d; m.dy = 0; return; }
    if (m.i === m.clear && this.lock === p) this.lock = null; const v0 = m.v; m.v = m.v < vt ? min(vt, m.v + ac * dt) : max(vt, m.v - (a.k === 'land' ? 2.4 : 2) * dt); const acc = dt ? (m.v - v0) / dt : 0; m.d += m.v * dt; const fade = Math.exp(-dt * .22); m.dy *= fade;
    const x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k, g = W.height(x, z), at = d => { let i = m.i; while (i < n - 2 && P[i + 1].d <= d) i++; while (i > (m.base || 0) && P[i].d > d) i--; const u = P[i], w = P[i + 1], t = clamp((d - u.d) / (w.d - u.d || 1), -1, 2); return [u.x + (w.x - u.x) * t, u.z + (w.z - u.z) * t]; }, wb = air ? 25 : s.L * .28, q0 = at(max(0, m.d - wb)), q1 = at(min(m.L, m.d + wb)), h = atan2(q1[0] - q0[0], -(q1[1] - q0[1]));
    const dh = wrap(h - p.h); p.h += air || m.v > .3 ? dh * min(1, dt * (air ? 1.6 : 2.2) + (m.v < 1 ? 0 : .02)) : 0; let y = g + this.lift(s), th = s.gear.rest || 0, c = 0; const lifted = P[m.lift].d, td = P[m.touch].d;
    if (air) { const yp = (a.y + (b.y - a.y) * k) + this.lift(s) + m.dy, up = m.d - lifted, dn = td - m.d; y = max(y, yp); const slope = m.d > 0 ? (b.y - a.y) / l : 0; m.sl = (m.sl || 0) + (slope - (m.sl || 0)) * min(1, dt * .9); if (dn < 160) y = max(g + this.lift(s), g + this.lift(s) + (dn * .056) * (.25 + .75 * dn / 160)); th = atan(m.sl) + (s.kind === 'fighter' ? .1 : .055) * (1 - .4 * smooth(m.vr, m.vr * 1.3, m.v)); if (dn < 160) th = .07 * (1 - .2 * dn / 160); if (up < 60) th = max(th, .1); const R = m.i + 2; for (let j = -2; j <= 6; j++) c += (P[clamp(R + j, 0, n - 1)].c || 0) / 9; if (abs(c) < 4e-5) c = 0; m.was = true; }
    else { if (a.k === 'roll') { const near = lifted - m.d; if (near < m.v * 1.6) th = .1 * (1 - near / (m.v * 1.6)); else if (s.gear.rest) th *= 1 - smooth(m.vr * .35, m.vr * .6, m.v); } else if (a.k === 'land') { if (m.was) { m.was = false; m.vh = -1.1; m.vp = -.05; this.tyres(p, 1); } const t = max(0, m.d - td); th = s.gear.rest ? s.gear.rest * (1 - smooth(m.vr * .3, m.vr * .6, m.v)) : .07 * (1 - smooth(0, m.v * 2.2, t)); if (this.wet && m.v > 14) this.tyres(p, .3); } }
    // Springs: the nose dips under the brakes, the body leans out of turns and bounces on touchdown
    const wn = 5.5, z_ = .28, want = air ? 0 : clamp(acc * .012, -.028, .028); m.vp += ((want - m.pit) * wn * wn - 2 * z_ * wn * m.vp) * dt; m.pit += m.vp * dt; m.vh += (-m.hev * 60 - 2 * .3 * 7.7 * m.vh) * dt; m.hev = clamp(m.hev + m.vh * dt, -s.gear.travel * .5, s.gear.travel * .4); const roll = air ? atan(m.v * m.v * c / G) : -clamp(m.v * m.v * (b.c || 0) / G * .35, -.05, .05); m.bank += (roll - m.bank) * min(1, dt * 1.3);
    m.th ??= th; m.th += clamp((th - m.th) * 2.2, -.09, .09) * dt; (p.v ||= V()).set((x - p.x) / (dt || 1), (y - p.y) / (dt || 1), (z - p.z) / (dt || 1)); if (p.v.length() > m.v + 30) p.v.set(sin(p.h) * m.v, 0, -cos(p.h) * m.v); p.x = x; p.z = z; p.y = y + (air ? 0 : m.hev); p.th = m.th + (air ? 0 : m.pit); p.ph = m.bank; const high = air && p.y - g > 45 + this.lift(s) && td - m.d > 2600 && !s.gear.fixed; p.air.visible = high; p.down.visible = !high; p.discs.visible = true; this.pose(p);
    if (m.d >= m.L - .6 || m.i >= n - 2 && m.v < .05) { p.v.set(0, 0, 0); m.turn = PI; m.v = 0; p.discs.visible = false; }
  }
  tyres(p, k) { const c = this.o.cam.position; if (hypot(p.x - c.x, p.z - c.z) > 2500) return; const wet = this.wet, s = p.s, big = s.kind === 'airliner' ? 1.6 : 1; this.quat(p, Q2); for (const L of s.legs) if (L.main) for (let i = 0; i < (k < 1 ? random() < .5 ? 1 : 0 : 8); i++) { A.set(L.x + rnd(-.3, .3), L.y + .3, L.z + rnd(0, 1)).applyQuaternion(Q2); A.x += p.x; A.y += p.y; A.z += p.z; this.o.combat.smoke.add(A, B.copy(p.v).multiplyScalar(rnd(.1, .4)).add(C.set(rnd(-1.5, 1.5), rnd(.5, wet ? 4 : 1.6), rnd(-1.5, 1.5))), rnd(.35, .8) * big, rnd(.8, 1.9), wet ? [.88, .91, .95] : [.72, .72, .74], 4.5, .32, 1, 1.4); } }
  traffic(dt, c) {
    const W = this.o.world(); if (W.earth || !W.fields?.ap || this.o.battle()) return; const F = W.fields; if (this.stay && hypot(this.stay.x - c.x, this.stay.z - c.z) > 14000) this.stay = null; if (!this.stay) { let b = null, bd = 9000; for (const id in F.ap) { const a = F.ap[id], d = hypot(a.x - c.x, a.z - c.z); if (a.stands.length && d < bd) { bd = d; b = a; } } this.stay = b; }
    const L = this.loose.filter(p => p.mv); if (!this.stay) return; for (const p of L) if (p.mv.ap !== this.stay.id && hypot(p.x - c.x, p.z - c.z) > 9000) { this.end(p); this.loose.splice(this.loose.indexOf(p), 1); this.back(p); A.set(0, 0, 0); this.sites.delete(F); this.scan = 0; } if ((this.wait -= dt) < 0) { const first = !L.length; this.wait = L.length < MOVE[this.o.q()] - 1 ? rnd(6, 14) : rnd(25, 50); if (L.length < (MOVE[this.o.q()] ?? 2)) this.send(this.stay, first); }
  }
  // Lamps of the aircraft that are under way
  shine(H) { const g = this.lamps.geometry.attributes, c = this.o.cam.position, night = this.o.sky.night || 0; let n = 0; for (const p of this.loose) if (p.mv && p.lights && !(p.mv.go > 0)) { this.quat(p, Q2); D.set(sin(p.h), 0, -cos(p.h)); const d = max(1, hypot(p.x - c.x, p.y - c.y, p.z - c.z)), face = -(D.x * (p.x - c.x) + D.z * (p.z - c.z)) / d, beam = clamp((face - .1) / .8, 0, 1), ph = (this.t + (p.seed ??= random())) % 1.15, fl = ph < .05 || ph > .13 && ph < .17 ? 1 : 0; for (const l of p.lights) { if (n >= 240) break; const w = l[3] === 'nav' ? .25 + night * .9 : l[3] === 'strobe' ? fl * 3 : l[3] === 'land' ? beam * (.8 + night * 1.6) : 0; if (!w) continue; A.set(l[0], l[1], l[2]).applyQuaternion(Q2); g.position.setXYZ(n, A.x + p.x, A.y + p.y, A.z + p.z); g.c.setXYZW(n++, l[4] * w, l[5] * w, l[6] * w, l[3] === 'land' ? 1.6 : .55); } } this.lamps.visible = n > 0; this.lamps.geometry.setDrawRange(0, n); if (n) g.position.needsUpdate = g.c.needsUpdate = true; this.lamps.material.uniforms.uH.value = H; }

  // ---- Every frame ----
  update(dt, cam, H = 800) {
    const o = this.o, W = o.world(), f = o.f(); if (!W) return; this.wet = (o.sky.w?.wet || 0) > .4; if (dt > 0) { this.t += dt; if ((this.scan -= dt) <= 0) { this.scan = .5; this.look(cam.position, f?.pos); } this.traffic(dt, cam.position); const d = min(dt, .1); for (const p of [...this.loose]) { if (p.out && p.shown !== (p.q.set?.length || 0)) this.show(p, false); if (p.mv) this.move(p, d); if (p.b) { this.fall(p, d); this.shove(p); this.pose(p); } } } this.shine(H);
  }
}
const P0 = (m, k) => m.P[m[k]].d;
void E; void X1; void M; void tan; void sign; void asin;
