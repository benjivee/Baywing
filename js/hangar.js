// The hangar: a lit 3D hall where the chosen aircraft stands and can be walked around. It has its own scene, camera and lights,
// so the outside world is not drawn while the menu is open. Three halls are built on demand, for small, medium and very large aircraft.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Kit, prop, propMat, scatter } from './props.js';
import { FRONT, detail } from './models.js';
const V = (x, y, z) => new T.Vector3(x, y, z), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), D = Math.PI / 180, wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const HALL = [{ S: 24, W: 54, L: 54, H: 14, door: 38 }, { S: 48, W: 104, L: 100, H: 27, door: 74 }, { S: 999, W: 184, L: 172, H: 42, door: 136 }];
// What the inspection buttons look at
export const SPOTS = [['all', 'Whole aircraft'], ['nose', 'Nose'], ['cockpit', 'Cockpit'], ['wings', 'Wings'], ['engines', 'Engines'], ['gear', 'Landing gear'], ['tail', 'Tail'], ['belly', 'Underside'], ['seat', 'Pilot\'s seat']];

const noise = (() => { let s = 3; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const tex = (c, srgb = true) => { const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };

// Painted concrete: slabs, stains, tyre marks, the yellow centre line and the red and white safety box round the aircraft
function floorMaps(h, big) {
  const N = big ? 2048 : 1024, [c, g] = canvas(N, N), [r, k] = canvas(N, N), X = x => (x / h.W + .5) * N, Z = z => (z / h.L + .5) * N, m = N / h.W;
  g.fillStyle = '#8f9493'; g.fillRect(0, 0, N, N); k.fillStyle = '#868686'; k.fillRect(0, 0, N, N);
  for (let i = 0; i < 900; i++) { const x = noise() * N, y = noise() * N, q = (.4 + noise() * 3.5) * m; g.fillStyle = noise() < .5 ? `rgba(60,62,62,${noise() * .06})` : `rgba(215,218,214,${noise() * .06})`; g.beginPath(); g.ellipse(x, y, q, q * (.4 + noise()), noise() * 3, 0, 7); g.fill(); k.fillStyle = `rgba(${noise() < .5 ? 160 : 20},0,0,.0)`; const v = Math.floor(noise() * 255); k.fillStyle = `rgba(${v},${v},${v},${noise() * .10})`; k.beginPath(); k.ellipse(x, y, q, q * (.4 + noise()), noise() * 3, 0, 7); k.fill(); }
  g.strokeStyle = 'rgba(38,40,40,.55)'; g.lineWidth = Math.max(1, .05 * m); const st = h.W > 90 ? 7.5 : 6; for (let v = 0; v <= h.W / 2; v += st) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(X(s * v), 0); g.lineTo(X(s * v), N); g.moveTo(0, Z(s * v)); g.lineTo(N, Z(s * v)); g.stroke(); }
  for (let i = 0; i < 26; i++) { const x = (noise() - .5) * h.W * .5, z = (noise() - .5) * h.L * .7; const q = g.createRadialGradient(X(x), Z(z), 0, X(x), Z(z), m * (.5 + noise() * 1.6)); q.addColorStop(0, 'rgba(28,26,24,.34)'); q.addColorStop(1, 'rgba(28,26,24,0)'); g.fillStyle = q; g.fillRect(X(x) - 3 * m, Z(z) - 3 * m, 6 * m, 6 * m); }
  g.strokeStyle = 'rgba(24,24,24,.16)'; g.lineWidth = .3 * m; for (let i = 0; i < 10; i++) { const x = (noise() - .5) * h.W * .28; g.beginPath(); g.moveTo(X(x), 0); g.bezierCurveTo(X(x), Z(-h.L * .2), X(x * .6), Z(0), X(x * .4 + (noise() - .5) * 5), Z(h.L * (.1 + noise() * .3))); g.stroke(); }
  const w = Math.max(.14, h.W * .0028) * m, line = (col, x0, z0, x1, z1, lw = w) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(X(x0), Z(z0)); g.lineTo(X(x1), Z(z1)); g.stroke(); k.strokeStyle = 'rgba(150,150,150,1)'; k.lineWidth = lw; k.beginPath(); k.moveTo(X(x0), Z(z0)); k.lineTo(X(x1), Z(z1)); k.stroke(); };
  line('#1c1d1d', 0, -h.L / 2, 0, h.L * .3, w * 2.2); line('#d3a01a', 0, -h.L / 2, 0, h.L * .3); line('#d3a01a', -h.W * .03, h.L * .3, h.W * .03, h.L * .3);
  const bx = h.W * .385, bz = h.L * .4, dash = (x0, z0, x1, z1) => { const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / (h.W * .022)); for (let i = 0; i < n; i++) line(i % 2 ? '#d9dad6' : '#a8281f', x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n, x0 + (x1 - x0) * (i + 1) / n, z0 + (z1 - z0) * (i + 1) / n, w * 1.2); }; dash(-bx, -bz, -bx, bz); dash(bx, -bz, bx, bz); dash(-bx, bz, bx, bz);
  g.save(); g.translate(X(-bx * .86), Z(bz * .9)); g.fillStyle = 'rgba(217,218,214,.85)'; g.font = `700 ${h.W * .05 * m}px "Barlow Condensed","Arial Narrow",sans-serif`; g.textAlign = 'left'; g.fillText('BAY 1', 0, 0); g.restore();
  const map = tex(c), rough = tex(r, false); return { map, rough };
}
// Ribbed steel sheet with a dark band at the bottom
function wallMat(h, dark) { const [c, g] = canvas(512, 512); g.fillStyle = dark ? '#4a5257' : '#b9bfc0'; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 32; i++) { const x = i * 16; const q = g.createLinearGradient(x, 0, x + 16, 0); q.addColorStop(0, 'rgba(0,0,0,.30)'); q.addColorStop(.28, 'rgba(255,255,255,.12)'); q.addColorStop(.6, 'rgba(255,255,255,.0)'); q.addColorStop(1, 'rgba(0,0,0,.22)'); g.fillStyle = q; g.fillRect(x, 0, 16, 512); } for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(50,44,36,${noise() * .09})`; const x = noise() * 512; g.fillRect(x, noise() * 400, 2 + noise() * 9, 40 + noise() * 200); } g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 508, 512, 4); const t = tex(c); t.wrapS = t.wrapT = T.RepeatWrapping; return new T.MeshStandardMaterial({ map: t, roughness: .55, metalness: .35, envMapIntensity: .7, side: T.DoubleSide }); }

export class Hangar {
  constructor(renderer, q) {
    this.r = renderer; this.q = q; this.halls = {}; this.cam = new T.PerspectiveCamera(36, 1, .1, 1200); this.cam.layers.enable(FRONT); this.scene = null; this.aim = { t: V(0, 2, 0), yaw: .75, pitch: .13, d: 20 }; this.now = { t: V(0, 2, 0), yaw: 1.5, pitch: .2, d: 40 }; this.spot = 'all'; this.idle = 9; this.time = 0; this.zoomK = 1;
    this.stage = { x: 0, y: 0, w: 1, h: 1 };
  }
  hall(i) { return this.halls[i] ||= this.build(HALL[i], i); }
  build(h, idx) {
    const s = new T.Scene(), { W, L, H, door } = h, steel = new Kit(), pale = new Kit(), z0 = -L / 2, z1 = L / 2, rise = H * .22, bay = W > 90 ? 12 : 9, k = W / 54;
    // Shell
    const wall = wallMat(h), dark = wallMat(h, true), plane = (w, hh, x, y, z, ry, m, rep = 6) => { const g = new T.PlaneGeometry(w, hh); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / rep, uv.getY(i) * hh / rep); g.rotateY(ry).translate(x, y, z); const me = new T.Mesh(g, m); me.receiveShadow = me.castShadow = true; s.add(me); return me; };
    const bh = Math.min(4, H * .2); for (const sd of [-1, 1]) { plane(L, H - bh, sd * W / 2, bh + (H - bh) / 2, 0, -sd * Math.PI / 2, wall); plane(L, bh, sd * W / 2, bh / 2, 0, -sd * Math.PI / 2, dark); }
    plane(W, H + rise - bh, 0, bh + (H + rise - bh) / 2, z1, Math.PI, wall); plane(W, bh, 0, bh / 2, z1, Math.PI, dark);
    const sideW = (W - door) / 2; for (const sd of [-1, 1]) plane(sideW, H, sd * (door / 2 + sideW / 2), H / 2, z0, 0, wall); const top = H * .84; plane(door, H + rise - top, 0, top + (H + rise - top) / 2, z0, 0, wall);
    for (const sd of [-1, 1]) { const w = Math.hypot(W / 2, rise), me = new T.Mesh(new T.BoxGeometry(w, .25, L), new T.MeshStandardMaterial({ color: 0x3c4347, roughness: .8, metalness: .2 })); me.position.set(sd * W / 4, H + rise / 2, 0); me.rotation.z = -sd * Math.atan2(rise, W / 2); me.castShadow = me.receiveShadow = true; s.add(me); }
    // Sliding doors, parked open in front of the side walls
    for (const sd of [-1, 1]) for (let i = 0; i < 2; i++) { const w = sideW * .62, x = sd * (door / 2 + sideW * (.3 + i * .32)); pale.box(w, top - .3, .28, x, .15, z0 - .5 - i * .45, i ? '#5d686e' : '#6b777d'); for (let j = 0; j < 4; j++) pale.box(w, .12, .34, x, .8 + j * top / 4, z0 - .5 - i * .45, 'dark'); }
    pale.box(door + 2, .06, .5, 0, 0, z0, 'dark'); for (const sd of [-1, 1]) { for (let i = 0; i < 10; i++) pale.box(.5 * k, top / 10, .5 * k, sd * (door / 2 + .25 * k), i * top / 10, z0 - .12, i % 2 ? 'black' : 'yellow'); }
    // Frames: a column on each side and a lattice girder across, every bay
    const n = Math.round(L / bay), t = .16 * Math.sqrt(k), gd = H * .11; for (let i = 0; i <= n; i++) { const z = clamp(z0 + .5 + i * (L - 1) / n, z0 + .5, z1 - .5); for (const sd of [-1, 1]) { const x = sd * (W / 2 - .5 * k); steel.box(.08 * k, H, .5 * k, x, 0, z, 'steel'); steel.box(.5 * k, H, .07 * k, x, 0, z - .25 * k, 'steel'); steel.box(.5 * k, H, .07 * k, x, 0, z + .25 * k, 'steel'); }
      const m = Math.round(W / (H * .16)) * 2, y = x => H + rise * (1 - Math.abs(x) / (W / 2)); for (const sd of [-1, 1]) { steel.rod([sd * W / 2, H - gd, z], [0, H + rise - gd, z], t, 'steel', 5); steel.rod([sd * W / 2, H - .2, z], [0, H + rise - .2, z], t, 'steel', 5); } for (let j = 0; j < m; j++) { const a = -W / 2 + j * W / m, b = a + W / m; steel.rod([a, y(a) - (j % 2 ? .2 : gd), z], [b, y(b) - (j % 2 ? gd : .2), z], t * .6, 'steel', 4); } }
    for (const f of [.2, .5, .8]) for (const sd of [-1, 1]) steel.box(.16 * k, .16 * k, L, sd * W / 2 * f, H + rise * (1 - f) - .4, 0, 'steel'); for (const y of [.35, .62]) for (const sd of [-1, 1]) steel.box(.14 * k, .2 * k, L, sd * (W / 2 - .15), H * y, 0, 'steel'); steel.box(W, .2 * k, .14 * k, 0, H * .5, z1 - .15, 'steel');
    // Ventilation duct, cable trays and a crane rail
    steel.cyl(.5 * k, L * .92, -W * .36, H * .84, 0, '#a7adaf', 'z', 18); for (let i = 0; i < 12; i++) steel.cyl(.54 * k, .12, -W * .36, H * .84, z0 + L * (i + 1) / 13, 'steel', 'z', 18); steel.box(W * .9, .5 * k, .45 * k, 0, H * .87, z1 * .45, 'yellow'); steel.box(1.6 * k, .7 * k, 1.1 * k, W * .22, H * .8, z1 * .45, 'yellow'); steel.rod([W * .22, H * .8, z1 * .45], [W * .22, H * .56, z1 * .45], .04 * k, 'black'); steel.box(.35 * k, .5 * k, .2 * k, W * .22, H * .53, z1 * .45, 'red');
    // An office with a balcony at the back
    { const w = 16, x = W / 2 - w / 2 - 2, z = z1 - 2.6; pale.box(w, 3, 5, x, 0, z, '#c9cdca'); pale.box(w, 3, 5, x, 3.2, z, '#c9cdca'); pale.box(w + 1, .2, 6.4, x, 3.0, z - .7, 'dark'); pale.box(w - 1.4, 1.5, .08, x, 4.1, z - 2.52, 'glass'); pale.box(1, 2.1, .08, x - 6, 0, z - 2.52, 'blue'); for (let i = 0; i < 3; i++) pale.box(2.4, 1.2, .08, x - 2.4 + i * 3.4, 1, z - 2.52, 'glass'); for (const y of [3.75, 4.25]) pale.box(w + 1, .05, .05, x, y, z - 3.85, 'yellow'); for (let i = 0; i < 9; i++) pale.box(.05, 1.1, .05, x - w / 2 - .4 + i * (w + .8) / 8, 3.2, z - 3.85, 'yellow'); for (let i = 0; i < 12; i++) pale.box(1.1, .06, .3, x - w / 2 - 1.2 - i * .28, 2.95 - i * .25, z - 3.1, 'yellow'); }
    const mat = propMat(), mk = K => { const m = new T.Mesh(K.done(), mat); m.castShadow = m.receiveShadow = true; s.add(m); return m; }; mk(steel); mk(pale);
    // Lamps: rows of bright discs under the girders
    const lamp = [], shade = [], rows = 4, cols = Math.max(4, Math.round(L / (bay * 1.15))); for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const x = (i - (rows - 1) / 2) * W * .22, z = z0 + L * (j + .5) / cols, y = H * .8 + rise * .5; lamp.push(new T.CylinderGeometry(.62 * k, .62 * k, .06, 20).translate(x, y - .3 * k, z)); shade.push(new T.CylinderGeometry(.25 * k, .7 * k, .5 * k, 20, 1, true).translate(x, y, z)); }
    s.add(new T.Mesh(mergeGeometries(lamp), new T.MeshBasicMaterial({ color: new T.Color(9, 8.6, 7.8) }))); const sh = new T.Mesh(mergeGeometries(shade), new T.MeshStandardMaterial({ color: 0x2c3134, roughness: .5, side: T.DoubleSide })); s.add(sh);
    // Name on the back wall
    { const [c, g] = canvas(1024, 256); g.fillStyle = '#1f2a33'; g.fillRect(0, 0, 1024, 256); g.fillStyle = '#d9dcd9'; g.font = '700 170px "Barlow Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('CONTRAIL', 512, 138); g.fillStyle = '#c8421f'; g.fillRect(0, 236, 1024, 20); const w = W * .34, me = new T.Mesh(new T.PlaneGeometry(w, w / 4), new T.MeshStandardMaterial({ map: tex(c), roughness: .8 })); me.position.set(-W * .12, H * .72, z1 - .3); me.rotation.y = Math.PI; s.add(me); }
    this.outside(s, h);
    // Equipment along the walls, clear of the wing tips
    const wx = W / 2 - 1.6, put = (name, ...at) => s.add(scatter(name, at)); put('cabinet', [-wx, 0, 2, Math.PI / 2], [-wx, 0, 4, Math.PI / 2], [-wx, 0, 9, Math.PI / 2], [wx, 0, -6, -Math.PI / 2], [wx, 0, -4.2, -Math.PI / 2]); put('bench', [-wx, 0, -4, Math.PI / 2], [-wx, 0, -8, Math.PI / 2], [wx, 0, 3, -Math.PI / 2]); put('shelf', [-wx + .2, 0, 14, Math.PI / 2], [-wx + .2, 0, 17.4, Math.PI / 2], [-W * .3, 0, z1 - 1.2, 0], [-W * .3 + 3.4, 0, z1 - 1.2, 0], [-W * .3 - 3.4, 0, z1 - 1.2, 0]);
    put('barrels', [wx - 1, 0, 9, 0], [-wx + .5, 0, -14, 1]); put('crates', [wx - 1.2, 0, 13, .3], [-W * .08, 0, z1 - 2, .1]); put('extPost', [-wx - .9, 0, -11, Math.PI / 2], [wx + .9, 0, 0, -Math.PI / 2], [W * .05, 0, z1 - .8, 0]);
    const e = W * .405; put('ladder', [e, 0, -L * .2, -.8], [-e, 0, L * .22, 2.1]); put('gpu', [-e, 0, -L * .16, 1.1]); put('tug', [e + 1, 0, L * .2, -.5]); put('towbar', [e - 2.5, 0, L * .24, -.5]); put('extinguisher', [e - 2, 0, -L * .33, 0], [-e + 1, 0, -L * .33, 0]); put('cone', [-door / 2 + 1, 0, z0 + 3], [door / 2 - 1, 0, z0 + 3], [-e, 0, L * .34], [e, 0, L * .34]); put('lightCart', [-e - 1, 0, L * .06, 2.4]);
    const mil = new T.Group(); mil.add(scatter('missileCart', [[e - 1, 0, 1, -1.2]]), scatter('bombCart', [[e - .5, 0, 6, -1.0]]), scatter('crateStack', [[e + 1, 0, 11, -1.4]])); s.add(mil); const civ = new T.Group(); civ.add(scatter(W > 90 ? 'stairs' : 'crates', [[e - 1, 0, 3, -1.2]]), scatter('baggage', [[e, 0, L * .1, .2]])); if (W < 90) civ.visible = false; s.add(civ);
    const stand = new T.Mesh((() => { const q = new Kit(); PROPSTAND(q); return q.done(); })(), mat); stand.castShadow = true; stand.visible = false; s.add(stand);
    // Lights
    const sun = new T.DirectionalLight(0xfff1dc, 5.2), dir = V(-.5, .72, -.78).normalize(); sun.position.copy(dir).multiplyScalar(L * 1.3); sun.castShadow = true; const c = sun.shadow.camera, R = Math.max(W, L) * .78; c.left = c.bottom = -R; c.right = c.top = R; c.near = 1; c.far = L * 3; sun.shadow.mapSize.setScalar(this.q.shadow >= 2048 ? 2048 : 1024); sun.shadow.bias = -.0006; sun.shadow.normalBias = .04 * k; s.add(sun);
    const spots = []; for (const [x, z, on] of [[W * .1, -L * .06, 1], [-W * .3, L * .3, 0], [W * .3, -L * .34, 0]]) { const l = new T.SpotLight(0xfff3e2, on ? 2.3 : 1.25, 0, on ? 1.12 : 1.0, .8, 0); l.position.set(x, H * .92, z); l.target.position.set(x * .15, 0, z * .15); if (on) { l.castShadow = true; l.shadow.mapSize.setScalar(this.q.shadow >= 2048 ? 2048 : 1024); l.shadow.camera.near = 1; l.shadow.camera.far = H * 2.4; l.shadow.radius = 6; l.shadow.bias = -.0004; l.shadow.normalBias = .03 * k; } s.add(l, l.target); spots.push(l); }
    s.add(new T.HemisphereLight(0xe8eef2, 0x8a8782, .75));
    const o = { h, s, mil, civ, stand, idx }; this.floor(o); s.updateMatrixWorld(true);
    // Everything shiny reflects this hall, lamps and open door included
    const g = new T.PMREMGenerator(this.r); o.env = g.fromScene(s, .01, .5, 1200, { position: V(0, Math.min(4, H * .25), 0) }); g.dispose(); s.environment = o.env.texture; s.environmentIntensity = .62; return o;
  }
  // Daylight behind the open doors: apron, a far row of hangars and trees, hazy sky
  outside(s, h) {
    const { L, W } = h, [c, g] = canvas(16, 512), q = g.createLinearGradient(0, 0, 0, 512); q.addColorStop(0, '#5f93c4'); q.addColorStop(.38, '#a9c6d8'); q.addColorStop(.5, '#dfe6e4'); q.addColorStop(1, '#c9ccc4'); g.fillStyle = q; g.fillRect(0, 0, 16, 512); const sky = new T.Mesh(new T.SphereGeometry(900, 24, 16), new T.MeshBasicMaterial({ map: tex(c), side: T.BackSide, color: new T.Color(2.1, 2.1, 2.1), fog: false })); s.add(sky);
    const [a, b] = canvas(512, 512); b.fillStyle = '#a5a49b'; b.fillRect(0, 0, 512, 512); for (let i = 0; i < 500; i++) { b.fillStyle = `rgba(${noise() < .5 ? '70,70,66' : '205,204,196'},${noise() * .10})`; b.fillRect(noise() * 512, noise() * 512, noise() * 90, noise() * 60); } b.strokeStyle = 'rgba(50,50,48,.7)'; b.lineWidth = 2; for (let i = 0; i <= 4; i++) { b.beginPath(); b.moveTo(i * 128, 0); b.lineTo(i * 128, 512); b.moveTo(0, i * 128); b.lineTo(512, i * 128); b.stroke(); } const t = tex(a); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(20, 14);
    const ap = new T.Mesh(new T.PlaneGeometry(600, 420).rotateX(-Math.PI / 2).translate(0, -.02, -L / 2 - 210), new T.MeshStandardMaterial({ map: t, roughness: .9 })); ap.receiveShadow = true; s.add(ap); const gr = new T.Mesh(new T.PlaneGeometry(1600, 600).rotateX(-Math.PI / 2).translate(0, -.3, -L / 2 - 700), new T.MeshStandardMaterial({ color: 0x5c6b40, roughness: 1 })); s.add(gr);
    const k = new Kit(), z = -L / 2 - 330; for (let i = 0; i < 7; i++) { const x = (i - 3) * 74; k.box(56, 15, 40, x, 0, z, i % 2 ? '#8d979b' : '#a3aaa8'); k.wedge(58, 5, 42, x, 15, z, '#59646a', [.04, 1, 0]); k.box(40, 11, .5, x, 0, z + 20.2, '#3a444a'); } k.box(9, 26, 9, 150, 0, z + 60, '#c3c6c1'); k.box(14, 5, 14, 150, 26, z + 60, 'glass'); k.box(15, 1, 15, 150, 31, z + 60, 'white'); for (let i = 0; i < 90; i++) { const x = (i - 45) * 15 + noise() * 9; k.ball(7 + noise() * 6, x, 5, z - 90 - noise() * 40, '#3b4a2c', .9); }
    const m = new T.Mesh(k.done(), propMat()); s.add(m); s.add(scatter('fuelTruck', [[W * .22, 0, -L / 2 - 42, 1.9]]), scatter('van', [[-W * .26, 0, -L / 2 - 60, -1.3]]), scatter('floodlight', [[-W * .7, 0, -L / 2 - 75], [W * .7, 0, -L / 2 - 75]]));
  }
  floor(o) {
    const { h, s } = o, big = this.q.shadow >= 2048, { map, rough } = floorMaps(h, big), mat = new T.MeshStandardMaterial({ map, roughnessMap: rough, roughness: 1, metalness: 0, envMapIntensity: .55 }), u = this.ru ||= { tR: { value: null }, uRM: { value: new T.Matrix4() }, uRK: { value: 0 } };
    mat.onBeforeCompile = p => { Object.assign(p.uniforms, u); p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uRM;varying vec4 vR;varying vec3 vWP;').replace('#include <project_vertex>', '#include <project_vertex>\nvec4 wq=modelMatrix*vec4(transformed,1.);vWP=wq.xyz;vR=uRM*wq;');
      p.fragmentShader = p.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tR;uniform float uRK;varying vec4 vR;varying vec3 vWP;').replace('#include <opaque_fragment>', 'if(uRK>0.){vec3 vd=normalize(cameraPosition-vWP);float fr=.07+.80*pow(1.-clamp(vd.y,0.,1.),3.4);vec2 q=vR.xy/vR.w;float l=.6+roughnessFactor*4.2;vec3 rc=textureLod(tR,q,l).rgb*.6+textureLod(tR,q,l+1.6).rgb*.4;outgoingLight=mix(outgoingLight,rc,fr*uRK*(1.-roughnessFactor*.55));}\n#include <opaque_fragment>'); };
    const me = new T.Mesh(new T.PlaneGeometry(h.W, h.L).rotateX(-Math.PI / 2), mat); me.receiveShadow = true; s.add(me); o.floor = me;
  }
  // Puts an aircraft in the hall that fits it
  show(ac, s, f, military) {
    const size = Math.max(s.b, s.L), i = HALL.findIndex(h => size < h.S), o = this.hall(i); if (this.o && this.o !== o) this.o.stand.visible = false; this.o = o; this.scene = o.s; this.ac = ac; this.s = s; this.f = f; detail(ac.root, 0); o.s.add(ac.root); o.mil.visible = military; o.civ.visible = !military && o.h.W > 90; o.stand.visible = !!s.gear.none; if (s.gear.none) o.stand.scale.setScalar(Math.max(.6, s.L / 4));
    const b = this.box = new T.Box3(), t = new T.Box3(), m = new T.Matrix4(); ac.root.updateMatrixWorld(true); m.copy(ac.root.matrixWorld).invert(); ac.root.traverse(q => { if (q.isMesh && q.castShadow && q.geometry && !q.material.transparent) { q.geometry.boundingBox || q.geometry.computeBoundingBox(); t.copy(q.geometry.boundingBox).applyMatrix4(q.matrixWorld).applyMatrix4(m); b.union(t); } });
    if (this.shown !== s.id) { this.shown = s.id; this.look('all', true); } this.settle();
  }
  // Heights come from the flight model, so tyres and struts sit as they do on the ground
  settle() { const f = this.f, s = this.s, y = s.gear.none ? this.o.stand.scale.x + s.h * .5 : f.pos.y - f.ground, r = this.ac.root; r.position.set(0, clamp(y, .2, 30), 0); r.rotation.set(f.theta || 0, 0, 0, 'YXZ'); }
  // World-size viewpoint of a part of the aircraft: where to look, from which side, and how much of it to show in metres
  look(name, jump) {
    const { s, ac, box: b } = this, mid = b.getCenter(V(0, 0, 0)), L = b.max.z - b.min.z, W = b.max.x - b.min.x, a = this.aim, find = list => list?.length ? list : null; this.spot = name; this.zoomK = 1; let t = mid.clone(), yaw = .72, pitch = .12, span = 0;
    if (name === 'nose') { t.set(0, s.gear.none ? mid.y : s.eye[1] * .35, b.min.z + L * .07); yaw = .5; pitch = .03; span = clamp(L * .2, 2.6, 14); }
    else if (name === 'belly') { t.set(0, Math.max(s.gear.none ? mid.y : b.min.y * .25, b.min.y + 1), mid.z - L * .12); yaw = .38; pitch = -.2; span = clamp(L * .55, 4, 40); }
    else if (name === 'cockpit') { t.set(0, s.eye[1] * .9, s.eye[2]); yaw = .95; pitch = .22; span = clamp(s.w * 2.3 + L * .06, 3.2, 17); }
    else if (name === 'wings') { t.set(W * .26, (s.geo?.yw ?? mid.y) + .2, s.geo ? s.geo.zr + s.geo.tanS * W * .22 + s.geo.cr0 * .4 : mid.z); yaw = 2.35; pitch = .34; span = W * .5; if (!s.geo) t.z += L * .06; }
    else if (name === 'engines') { const pr = find(ac.props), fan = find(ac.fans), nz = find(ac.noz); const p = (pr && pr[pr.length - 1].g.position) || (fan && fan[fan.length - 1].position), wp = p && V(p.x, p.y, p.z); if (wp && pr?.[pr.length - 1].g.parent !== ac.root && pr) { pr[pr.length - 1].g.getWorldPosition(wp); ac.root.worldToLocal(wp); } if (wp) { t.copy(wp); yaw = .5; pitch = .06; span = pr ? (s.eng.dia || 2.5) * 1.6 : clamp(L * .13, 3, 10); } else { t.set(Math.max(...s.eng.y) || 0, mid.y * .3, b.max.z - L * .05); yaw = 2.6; pitch = .1; span = clamp(s.w * 2.6, 2.5, 14); void nz; } }
    else if (name === 'gear') { const m = s.gear.mains[s.gear.mains.length - 1]; if (s.gear.none) t.set(0, b.min.y, 0); else t.set(Math.abs(m[0]) * .75, s.gear.y * .72, m[1] - Math.abs(m[1] - s.gear.nose[1]) * .12); yaw = .85; pitch = .03; span = clamp(Math.abs(m[0]) * 2 + Math.abs(s.gear.y) * 1.3, 2.4, 16); }
    else if (name === 'tail') { t.set(0, mid.y + (b.max.y - mid.y) * .35, b.max.z - L * .12); yaw = 2.5; pitch = .16; span = Math.max(b.max.y - b.min.y, L * .28) * 1.15; }
    a.t.copy(t); a.yaw = yaw; a.pitch = pitch; this.span = span; this.idle = name === 'all' ? 5 : 0; if (jump) { this.now.t.copy(t); this.now.d = 0; this.now.yaw = yaw - .5; this.now.pitch = pitch + .05; }
  }
  drag(dx, dy) { this.aim.yaw -= dx * .0065; this.aim.pitch = clamp(this.aim.pitch + dy * .0045, -.12, 1.25); this.idle = 0; if (this.spot === 'seat') { this.seat = this.seat || [0, 0]; this.seat[0] = clamp(this.seat[0] + dx * .004, -2.4, 2.4); this.seat[1] = clamp(this.seat[1] + dy * .004, -1.1, 1.2); } }
  zoom(k) { this.zoomK = clamp(this.zoomK * k, .28, 1.7); this.idle = 0; }
  // stage: the part of the window not covered by panels, in CSS pixels
  update(dt, W, H, stage) {
    if (!this.o) return; const { h } = this.o, a = this.aim, n = this.now, c = this.cam, s = this.s, st = this.stage, k = n.d ? 1 - Math.exp(-dt * 4.2) : 1; this.time += dt; this.idle += dt; if (this.idle > 6 && this.spot === 'all') a.yaw += dt * .06;
    for (const q of ['x', 'y', 'w', 'h']) st[q] += (stage[q] - st[q]) * (st.w < 2 ? 1 : 1 - Math.exp(-dt * 7)); this.settle(); this.tmp ||= V(0, 0, 0);
    if (this.spot === 'seat') { const e = s.eye, q = this.seat ||= [0, 0]; this.tmp.set(e[0], e[1], e[2]); this.ac.root.localToWorld(this.tmp); c.position.copy(this.tmp); c.rotation.set(q[1] + (this.f.theta || 0) + (this.eyePitch || 0), q[0], 0, 'YXZ'); c.fov = this.seatFov || 60; c.near = .5; c.clearViewOffset(); c.aspect = W / H; c.updateProjectionMatrix(); c.updateMatrixWorld(); this.st = null; return; }
    const px = 2 * Math.tan(18 * D) / H, full = Math.max(s.cam / (px * Math.min(st.w * 1.4, st.h * 1.95)), this.s.L * 1.0 / (px * st.w)); let d = (this.span ? this.span / (px * Math.min(st.w, st.h * 1.25)) : full) * this.zoomK; if (!this.span) d = Math.max(d, s.w + 3);
    n.t.lerp(a.t, k); n.yaw += (a.yaw - n.yaw) * k; n.pitch += (a.pitch - n.pitch) * k; n.d = n.d ? n.d + (d - n.d) * k : d * 1.25; const w = this.tmp.copy(n.t); this.ac.root.localToWorld(w); const cp = Math.cos(n.pitch);
    // Stay inside the hall and in front of the furniture
    let r = n.d; const dx = Math.sin(n.yaw) * cp, dz = -Math.cos(n.yaw) * cp, dy = Math.sin(n.pitch), lim = (o, v, lo, hi) => { if (v > 1e-4) r = Math.min(r, (hi - o) / v); else if (v < -1e-4) r = Math.min(r, (lo - o) / v); }; lim(w.x, dx, -h.W * .375, h.W * .375); lim(w.z, dz, -h.L * .47, h.L * .3); lim(w.y, dy, .45, h.H * .84); r = Math.max(r, 1.2);
    c.fov = r < n.d ? Math.min(80, 2 * Math.atan(Math.tan(18 * D) * n.d / r) / D) : 36; // no room to step back, so use a wider lens
    c.position.set(w.x + dx * r, Math.max(.45, w.y + dy * r), w.z + dz * r); c.up.set(0, 1, 0); c.lookAt(w); c.near = clamp(r * .04, .05, 1); c.aspect = W / H; c.setViewOffset(W, H, W / 2 - (st.x + st.w / 2), H / 2 - (st.y + st.h / 2), W, H); c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
  mirror() {
    const c = this.cam, u = this.ru, on = this.q.shadow >= 1024 && !this.q.low && this.spot !== 'seat'; if (!on) { u.uRK.value = 0; return; } const N = this.q.shadow >= 2048 ? 1024 : 512; if (!this.rt) this.rt = new T.WebGLRenderTarget(N, N, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter });
    const m = this.mc ||= new T.PerspectiveCamera(); m.layers.enable(FRONT); m.position.set(c.position.x, -c.position.y, c.position.z); c.getWorldDirection(this.tmp); m.up.set(0, -1, 0); m.up.set(0, 1, 0); m.lookAt(m.position.x + this.tmp.x, m.position.y - this.tmp.y, m.position.z + this.tmp.z); m.updateMatrixWorld(); m.projectionMatrix.copy(c.projectionMatrix); m.projectionMatrixInverse.copy(c.projectionMatrixInverse);
    // The mirrored view is upright, so the picture is only flipped top to bottom by the lookup below
    const p = m.projectionMatrix, e = p.elements; e[9] = -e[9]; m.projectionMatrixInverse.copy(p).invert(); u.uRM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(p).multiply(m.matrixWorldInverse);
    const f = this.o.floor, r = this.r, sm = r.shadowMap.autoUpdate; f.visible = false; r.shadowMap.autoUpdate = false; r.toneMapping = T.NoToneMapping; r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, m); r.setRenderTarget(null); f.visible = true; r.shadowMap.autoUpdate = sm; u.tR.value = this.rt.texture; u.uRK.value = 1;
  }
  render() { if (!this.o) return; const r = this.r; this.ru.uRK.value = 0; this.ac.root.visible = this.spot !== 'seat'; r.shadowMap.autoUpdate = true; this.mirror(); r.setRenderTarget(null); r.clear(); r.toneMapping = T.CustomToneMapping; r.toneMappingExposure = 1.2; r.render(this.scene, this.cam); r.toneMapping = T.NoToneMapping; }
}
const PROPSTAND = k => { for (const z of [-.8, .8]) { k.box(1.2, .1, .5, 0, 0, z, 'yellow'); for (const s of [-1, 1]) k.rod([s * .5, .08, z], [s * .16, 1, z], .05, 'yellow'); k.box(.5, .08, .2, 0, .95, z, 'dark'); } k.box(.12, .1, 1.8, 0, .06, 0, 'yellow'); };
void prop; void wrap;
