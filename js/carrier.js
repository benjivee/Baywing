// The aircraft carrier: the ship itself, its deck as solid ground for the physics, four catapults, four arresting wires and the
// landing light. It lies with its bow into the wind. Ship axes: x to starboard, z towards the stern, the deck at y = H. Metres.
import * as T from 'three';
import { Kit, scatter, prop, propMat } from './props.js';
import { still } from './airfield.js';
import { FLEET } from './fleet.js';
import { makeTarget } from './ground.js';
import { WIDE } from './gfx.js';
const PI = Math.PI, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), H = 19.5, A = 9 * PI / 180;
const DECK = [[-15, -166], [15, -166], [21, -95], [27, -62], [38, -42], [39, 112], [31, 150], [22, 166], [-12, 166], [-19, 140], [-31, 60], [-42, -18], [-43, -58], [-21, -78], [-19, -100]];
const RAMP = [5, 166], WIRES = [52, 64, 76, 88], CATS = [[11, -38, -.035], [-9.5, -38, .01], [-22, 14, -.13], [-31.5, 22, -.13]], STROKE = 94;
const inside = (x, z) => { let c = false; for (let i = 0, j = DECK.length - 1; i < DECK.length; j = i++) { const a = DECK[i], b = DECK[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };

function deckTex() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 3584; const g = c.getContext('2d'), k = 1024 / 100, X = x => (x + 50) * k, Z = z => (z + 171) * 3584 / 342; let s = 9; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#3d4042'; g.fillRect(0, 0, 1024, 3584); for (let i = 0; i < 1500; i++) { g.fillStyle = rnd() < .5 ? `rgba(20,20,20,${rnd() * .14})` : `rgba(120,118,112,${rnd() * .1})`; const x = rnd() * 1024, y = rnd() * 3584, r = 6 + rnd() * 60; g.beginPath(); g.ellipse(x, y, r, r * (.6 + rnd() * 3), 0, 0, 7); g.fill(); }
  const line = (a, b, w, col, dash) => { g.strokeStyle = col; g.lineWidth = w * k; g.setLineDash(dash ? dash.map(q => q * k) : []); g.beginPath(); g.moveTo(X(a[0]), Z(a[1])); g.lineTo(X(b[0]), Z(b[1])); g.stroke(); g.setLineDash([]); };
  const L = (d, o) => [RAMP[0] - Math.sin(A) * d + Math.cos(A) * o, RAMP[1] - Math.cos(A) * d - Math.sin(A) * o];
  for (let i = 0; i < 90; i++) { const o = (rnd() - .5) * 13; line(L(35 + rnd() * 60, o), L(110 + rnd() * 110, o * .9), .5, `rgba(14,14,14,${.12 + rnd() * .2})`); }
  for (const o of [-12.5, 12.5]) line(L(0, o), L(236, o), .9, '#d8d8d2'); line(L(0, 0), L(236, 0), .9, '#d8d8d2', [9, 5]); for (let i = 0; i < 9; i++) line(L(0, -10 + i * 2.5), L(9, -10 + i * 2.5), 1.1, i % 2 ? '#a82a1e' : '#d8d8d2');
  line([16, 60], [28, -70], .35, '#c9a01e'); line([-15.5, -80], [-15.5, -150], .3, '#a82a1e', [2, 2]); line([22, 158], [18, 60], .4, '#a82a1e', [3, 2]);
  for (const [x, z, a] of CATS) { const e = [x + Math.sin(a) * 100, z - Math.cos(a) * 100]; line([x, z], e, 1.7, '#2a2c2d'); line([x, z], e, .35, '#8d9295'); line([x - 6, z + 3], [x + 6, z + 3], .3, '#d8d8d2'); }
  g.strokeStyle = '#1c1d1e'; g.lineWidth = .3 * k; for (const [x, z, w, l] of [[29, -28, 18, 24], [29, 4, 18, 24], [30, 92, 18, 24], [-30, 96, 16, 22]]) { g.strokeRect(X(x - w / 2), Z(z - l / 2), w * k, l * k); g.strokeStyle = '#c9a01e'; g.setLineDash([10, 10]); g.strokeRect(X(x - w / 2) + 6, Z(z - l / 2) + 6, w * k - 12, l * k - 12); g.setLineDash([]); g.strokeStyle = '#1c1d1e'; }
  g.fillStyle = '#d8d8d2'; g.font = `900 ${17 * k}px "Arial Narrow",Arial,sans-serif`; g.textAlign = 'center'; g.save(); g.translate(X(-1), Z(-138)); g.fillText('81', 0, 0); g.restore(); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t;
}
function hull() {
  // Half widths at the water, at mid height and under the deck, from bow to stern
  const S = [[-160, .4, 2, 15], [-150, 3, 6, 17], [-120, 10, 13, 19], [-80, 16, 17.5, 21], [-40, 20, 20.5, 26], [40, 20.5, 21, 28], [110, 20, 20.5, 27], [150, 17, 19, 22], [162, 15, 18, 18]], Y = [-6, 0, 9, H - 2.6], P = [], I = [], C = [], c = new T.Color();
  S.forEach(([z, w, m, d]) => { for (const sd of [-1, 1]) Y.forEach((y, i) => { P.push(sd * [w * .8, w, m, d][i], y, z + (z < -140 ? [9, 4, -2, -5][i] : 0)); c.set(['#5e2620', '#24282b', '#7c848a', '#767e84'][i]); C.push(c.r, c.g, c.b); }); });
  for (let k = 0; k < S.length - 1; k++) for (const sd of [0, 1]) for (let i = 0; i < 3; i++) { const a = k * 8 + sd * 4 + i, b = a + 1, d = a + 8, e = d + 1; sd ? I.push(a, d, b, b, d, e) : I.push(a, b, d, b, e, d); } const q = (S.length - 1) * 8; for (let i = 0; i < 3; i++) I.push(q + i, q + i + 1, q + 4 + i, q + i + 1, q + 5 + i, q + 4 + i); for (let i = 0; i < 3; i++) I.push(i, 4 + i, i + 1, i + 1, 4 + i, 5 + i);
  let g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I); g = g.toNonIndexed(); g.computeVertexNormals(); return g;
}
function topside() {
  const k = new Kit(), G = '#7b8389', D = '#666e74';
  for (let i = 0; i < DECK.length; i++) { const a = DECK[i], b = DECK[(i + 1) % DECK.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), r = Math.atan2(b[0] - a[0], b[1] - a[1]); k.box(1.2, 2.4, l + .4, (a[0] + b[0]) / 2 * .985, H - 2.55, (a[1] + b[1]) / 2, D, [0, r, 0]); k.box(1.6, .15, l, (a[0] + b[0]) / 2 * 1.02, H - 1.4, (a[1] + b[1]) / 2 * 1.004, 'dark', [0, r, 0]); }
  // Sponsons and open lift bays under the deck
  for (const [x, z, w, l] of [[-30, -10, 18, 80], [-26, 60, 12, 50], [31, 40, 14, 150], [27, 135, 10, 26]]) k.wedge(w, 7, l, x, H - 9.6, z, G, [1.25, 1.1]); for (const z of [-28, 4, 92]) { k.box(.3, 7, 21, 27.8, 9.5, z, 'black'); }
  // Island
  const ix = 33, iz = 48; k.box(8.5, 8, 34, ix, H, iz, G); k.box(8, 4, 25, ix, H + 8, iz - 2, G); k.box(9.6, 3.4, 15, ix - .3, H + 12, iz - 6, G); k.box(9.8, 1.3, 15.2, ix - .3, H + 13.3, iz - 6, 'glass'); k.box(9.2, 3.2, 12, ix - .6, H + 15.6, iz - 5, G); k.box(9.4, 1.4, 12.2, ix - .6, H + 16.7, iz - 5, 'glass'); k.box(10.4, .4, 14, ix - .6, H + 18.8, iz - 5, D); for (let i = 0; i < 4; i++) k.box(.15, 1.3, 1.6, ix - 4.3, H + 2 + (i % 2) * 3, iz - 12 + i * 7, 'glass');
  k.cyl(.8, 26, ix, H + 31, iz - 1, G, 'y', 8, .4); k.box(9, .3, .4, ix, H + 27, iz - 1, G); k.box(7, .3, .4, ix, H + 33, iz - 1, G); k.box(6.5, 3, .5, ix, H + 23.5, iz - 4, 'dark'); k.box(5, 5, .5, ix, H + 21, iz + 9, D, [-.2]); k.box(.8, 6, .8, ix, H + 15, iz + 9, G); k.ball(1.7, ix - 2, H + 21, iz + 3, 'white'); k.ball(1.2, ix + 2.5, H + 20.5, iz + 3, 'white'); k.cyl(2.2, 6, ix + .5, H + 12, iz + 13, D, 'y', 14);
  k.box(.15, 6, 4.6, ix - 4.36, H + 2, iz + 9, '#7b8389'); for (const s of [-24, 118]) { k.cyl(1.1, 2, 36, H - 1, s, 'white', 'y', 12); k.ball(1.1, 36, H + .2, s, 'white'); k.rod([36, H, s], [38.5, H + .6, s], .18, 'dark'); }
  // Landing light on the port side, wires, safety nets
  k.box(1.2, 2.6, .8, -30.5, H - .2, 72, 'dark'); for (const [x, z, a] of CATS) k.box(1, .25, 2.4, x, H, z, 'steel', [0, -a, 0]);
  for (const d of WIRES) { const p = o => [RAMP[0] - Math.sin(A) * d + Math.cos(A) * o, H + .1, RAMP[1] - Math.cos(A) * d - Math.sin(A) * o]; k.rod(p(-14), p(14), .045, 'black'); for (const o of [-14, 14]) k.cyl(.5, .3, p(o)[0], H + .12, p(o)[2], 'yellow', 'y', 10); } return k.done();
}

export class Carrier {
  constructor(env, getWorld) {
    // The deck is ground for everything that asks the air model: wheels, hull contacts and structures
    this.w = getWorld; const h = env.height.bind(env), s = env.surface.bind(env), hit = env.hit.bind(env); this.env = env; env.height = (x, z) => this.on && this.over(x, z) ? H : h(x, z); env.surface = (x, z) => this.on && this.over(x, z) ? 'runway' : s(x, z); env.hit = p => { if (this.on && this.near(p)) { const [x, z] = this.local(p.x, p.z); if (x > 28 && x < 38 && z > 30 && z < 66 && p.y < H + 20 || Math.abs(x - 33) < 2 && Math.abs(z - 47) < 2 && p.y < H + 44) return true; } return hit(p); };
    this.on = false; this.L = [0, 0]; this.wire = 0;
  }
  near(p) { return Math.abs(p.x - this.x) < 200 && Math.abs(p.z - this.z) < 200; }
  local(x, z) { const a = x - this.x, b = z - this.z; this.L[0] = a * this.c + b * this.s; this.L[1] = b * this.c - a * this.s; return this.L; }
  world(x, z) { return [this.x + x * this.c - z * this.s, this.z + x * this.s + z * this.c]; }
  over(x, z) { if (Math.abs(x - this.x) > 175 || Math.abs(z - this.z) > 175) return false; const l = this.local(x, z); return inside(l[0], l[1]); }
  // Puts the ship on the current map with its bow into the wind
  place(windFrom) {
    const w = this.w(), P = w.map.ship; this.h = windFrom; this.c = Math.cos(this.h); this.s = Math.sin(this.h); this.x = P[0]; this.z = P[1]; this.on = true; this.cat = this.shot = null; this.trap = null; this.last = null; this.wire = 0;
    if (this.of !== w) { this.of = w; this.build(); w.group.add(this.root); } this.root.position.set(this.x, 0, this.z); this.root.rotation.y = -this.h; this.root.updateMatrixWorld(true);
    const d = 76, a = this.h - A, t = this.world(RAMP[0] - Math.sin(A) * d, RAMP[1] - Math.cos(A) * d); this.aim = t; this.crs = a; this.ils = { id: 'carrier', x: t[0] - Math.sin(a) * 300, z: t[1] + Math.cos(a) * 300, crs: a, len: 200, elev: H };
  }
  build() {
    const r = this.root = new T.Group(); r.name = 'carrier'; r.add(new T.Mesh(hull(), new T.MeshStandardMaterial({ vertexColors: true, roughness: .7, metalness: .15, side: T.DoubleSide })), new T.Mesh(topside(), propMat()));
    const s = new T.Shape(DECK.map(p => new T.Vector2(p[0], -p[1]))), g = new T.ShapeGeometry(s).rotateX(-PI / 2).translate(0, H, 0), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, (p.getX(i) + 50) / 100, 1 - (p.getZ(i) + 171) / 342); r.add(new T.Mesh(g, new T.MeshStandardMaterial({ map: deckTex(), roughness: .85, metalness: .05 })));
    const put = (n, ...at) => r.add(scatter(n, at)); put('deckTug', [24, H, 20, .4], [25, H, 74, 2], [-14, H, 100, 1.2], [20, H, -6, 3]); put('crane', [25, H, 100, .3]); put('missileCart', [21, H, 48, 1.4], [22, H, 55, 1.4]); put('bombCart', [23, H, 62, 1.2]); put('fireTruck', [27, H, 118, .2, .7]);
    this.jbd = CATS.map(([x, z, a]) => { const m = new T.Mesh(prop('jbd'), propMat()); m.position.set(x - Math.sin(a) * 15, H - .1, z + Math.cos(a) * 15); m.rotation.y = -a; r.add(m); return m; });
    r.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.layers.enable(WIDE); } });
    // Aircraft along the edges of the deck, noses inboard
    const park = [['f18', 29, -46, -2.2], ['f18', 28, -20, -2.0], ['f18', 28, 86, -1.9], ['f18', 27, 134, -1.2], ['f18', 21, 150, -.9], ['f18', 30, 68, -1.7], ['e2', 25, 6, -1.6], ['f35', -30, 108, 1.0], ['f35', -26, 126, .9]]; for (const id of ['f18', 'e2', 'f35']) { const o = still(id, this.env), L = park.filter(q => q[0] === id), d = new T.Object3D(); for (const [g2, m] of o.parts) { const me = new T.InstancedMesh(g2, m, L.length); L.forEach((q, i) => { d.position.set(q[1], H + o.lift, q[2]); d.rotation.y = -q[3]; d.updateMatrix(); me.setMatrixAt(i, d.matrix); }); me.castShadow = me.receiveShadow = true; me.computeBoundingSphere(); r.add(me); } }
    this.parked = park.map(q => [q[1], q[2], (FLEET[q[0]].b + 6) / 4]);
    // Two escorts
    for (const [x, z, a] of [[-900, -500, .05], [1100, 700, -.04]]) { const m = makeTarget('destroyer'); m.root.position.set(x, 0, z); m.root.rotation.y = -a; m.root.traverse(o => o.layers.enable(WIDE)); r.add(m.root); }
    // The landing light: a green line and an amber ball that climbs above it when you are too high
    const lamp = (c, x, y, s) => { const m = new T.Mesh(new T.CircleGeometry(s, 12), new T.MeshBasicMaterial({ color: c, fog: false })); m.position.set(x, y, 0); return m; }; const L = this.light = new T.Group(); for (let i = 1; i < 6; i++) for (const q of [-1, 1]) L.add(lamp(new T.Color(.2, 2.6, .7), q * (.5 + i * .55), 0, .2)); this.ball = lamp(new T.Color(3, 1.7, .2), 0, 0, .3); L.add(this.ball); L.position.set(-30.5, H + 2.2, 72.5); r.add(L);
    // Deck edge and centre line lights after dark
    const P = [], C = [], Z = [], add = (x, z, c, k) => { P.push(x, H + .25, z); C.push(...c); Z.push(k); }; DECK.forEach((a, i) => { const b = DECK[(i + 1) % DECK.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 9); for (let j = 0; j < n; j++) add(a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n, [.15, .3, 1], .4); }); for (let d = 0; d < 236; d += 9) for (const o of [-12.5, 0, 12.5]) add(RAMP[0] - Math.sin(A) * d + Math.cos(A) * o, RAMP[1] - Math.cos(A) * d - Math.sin(A) * o, [1, .93, .78], .5); P.push(33, H + 45, 47); C.push(1, .1, .05); Z.push(1.6); const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.Float32BufferAttribute(P, 3)); pg.setAttribute('color', new T.Float32BufferAttribute(C, 3)); pg.setAttribute('size', new T.Float32BufferAttribute(Z, 1)); const pts = new T.Points(pg, this.of.lightMat); pts.renderOrder = 20; r.add(pts);
  }
  // Puts the aircraft on a catapult, or on a free spot when it can rise straight up
  ready(f) { const s = f.s, v = !!s.vtol, c = v ? [2, 30, 0] : CATS[0], g = s.gear, back = v ? 0 : Math.max(...[g.nose[1], ...g.mains.map(m => m[1])].map(Math.abs)) * .2; const p = this.world(c[0], c[1] + back); f.flap = s.toFlap; f.place({ x: p[0], z: p[1], hdg: this.h + c[2], ground: true }); if (!v) this.cat = { i: 0, c, x: p[0], z: p[1], run: 0, v: 0, end: f.vRot * .5144 * 1.16 + 4 }; }
  // Runs with every physics step. Returns a word when something happens.
  step(f, dt) {
    if (!this.on) return; const c = this.cat; let out;
    if (c) { const a = this.h + c.c[2], fx = Math.sin(a), fz = -Math.cos(a);
      if (!c.go) { f.park = true; if (f.in.throttle > .75 && f.eng[0].n1 > 88 && !f.eng[0].dead) { c.t = (c.t || 0) + dt; if (c.t > .9) { c.go = true; f.park = false; c.v = 0; out = 'launch'; } } else c.t = 0; }
      else { const w = this.env.wind(5, H, f.pos.x, f.pos.z), want = Math.max(30, c.end + (w[0] * fx + w[2] * fz)), acc = want * want / (2 * STROKE); c.v = Math.max(c.v + acc * dt, f.vel.x * fx + f.vel.z * fz); f.vel.x = fx * c.v; f.vel.z = fz * c.v; c.run += c.v * dt; f.w[0] *= .9; f.w[1] *= .9; f.park = false; if (c.run >= STROKE) { this.cat = null; f.landed = null; out = 'away'; } } }
    // Wires: the first one the hook passes while the wheels are on the deck stops the aircraft in about 90 m
    if (!c && !this.trap && !f.s.vtol && f.pos.y < H + 9 && this.near(f.pos)) { const l = this.local(f.pos.x, f.pos.z), dx = l[0] - RAMP[0], dz = RAMP[1] - l[1], al = dx * -Math.sin(A) + dz * Math.cos(A) - f.s.L * .3, xt = dx * Math.cos(A) + dz * Math.sin(A); if (this.last !== null && f.contacts?.some((q, i) => i && q.on) && f.gs > 18 && Math.abs(xt) < 13) { const i = WIRES.findIndex(d => this.last < d && al >= d); if (i >= 0 && !(f.hookPos > .7)) { if (!this.bolt) { this.bolt = true; out = 'nohook'; } } else if (i >= 0) { this.trap = { v: f.gs, d: 0, i }; this.wire = i + 1; out = 'trap'; } else if (al > WIRES[3] + 15 && !this.bolt) { this.bolt = true; out = 'bolter'; } } this.last = al; if (al < 0) this.bolt = false; } else this.last = null;
    const t = this.trap; if (t) { const v = Math.hypot(f.vel.x, f.vel.z), a = t.v * t.v / (2 * 92); if (v > .4 && !t.done) { const n = Math.max(0, t.v0 !== undefined ? Math.min(v, t.v0 - a * dt) : v - a * dt); t.v0 = n; f.vel.x *= n / v; f.vel.z *= n / v; } else if (!t.done) { t.done = true; f.park = true; f.in.throttle = 0; out = 'stopped'; } else if (f.in.throttle > .3) { this.trap = null; f.park = false; f.hook = false; } }
    if (f.onGround && !c && this.parked && f.gs > 1 && this.near(f.pos)) { const l = this.local(f.pos.x, f.pos.z); for (const [x, z, r] of this.parked) if (Math.hypot(l[0] - x, l[1] - z) < r) f.crash('You hit a parked aircraft.'); } return out;
  }
  update(cam, dt) {
    if (!this.on) return; const p = cam.position, d = Math.hypot(p.x - this.x, p.z - this.z); this.root.visible = d < 30000; if (d > 12000) return;
    this.jbd.forEach((m, i) => { const up = this.cat && i === 0 ? 1 : .02; m.scale.y += (up - m.scale.y) * Math.min(1, dt * 3); });
    const a = Math.hypot(p.x - this.aim[0], p.z - this.aim[1]), e = Math.atan2(p.y - H - 3, a) - 3.5 * PI / 180, k = clamp(a / 700, 1, 5); this.light.scale.setScalar(k); this.light.position.y = H + 2.2 * k * .7; this.ball.position.y = clamp(e / (.75 * PI / 180), -1, 1) * 1.6; this.light.rotation.y = -A * -1; this.ball.material.color.setRGB(...(e < -.6 * PI / 180 ? [3, .15, .05] : [3, 1.7, .2]));
  }
}
