// Work on the ground: crews that drive up to refuel, rearm and repair, the engine start step by step, and the walk round the aircraft.
import * as T from 'three';
import { prop, propMat } from './props.js';
import { Actor } from './crew.js';
import { lidOf } from './equip.js';
import { having } from './fleet/all.js';
import { hpOf, nameOf, modelOf } from './damage.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), ease = t => t * t * (3 - 2 * t);
const MIL = s => !/^(ga|air|biz)$/.test(s.cat);

// ---- Refuelling, rearming and repairs. Everything takes time and stops when the aircraft moves ----
export const JOBS = { fuel: ['Refuel', 'Refuelling', 26], arms: ['Rearm', 'Loading weapons', 24], fix: ['Repair', 'Repairing', 28] };
export class Service {
  // o: scene, f, ground(x, z), surface(x, z), carrier, combat, say, fuelTo() the wanted fuel in kg, armed() can weapons be loaded, repair(), rearm(), thump()
  constructor(o) { this.o = o; this.root = new T.Group(); o.scene.add(this.root); this.cars = []; this.men = []; this.jobs = {}; this.on = false; this.leaving = 0; }
  get f() { return this.o.f; }
  why(k) { const f = this.f; if (f.crashed || f.gone) return 'The aircraft is beyond help'; if (!f.onGround || f.gs > .6) return 'Stop on the ground first'; if (this.o.surface(f.pos.x, f.pos.z) !== 'runway') return 'The crew can only reach you on an airfield or on the carrier'; if (k === 'arms' && !this.o.armed()) return 'This aircraft carries no weapons'; if (k === 'fuel' && f.fuel > this.o.fuelTo() - 5) return 'The tanks are as full as you chose'; if (k === 'fix' && !f.body.log.length && !f.body.sys.on && !f.contacts.some(c => c.hp < .99 || c.flat || c.gone) && (f.gearPos > .9 || f.s.gear.none || f.onWater)) return 'Nothing is broken'; return ''; }
  call(L) {
    L = L.filter(k => !this.jobs[k] && !this.why(k)); if (!L.length) return; const f = this.f, s = f.s, sh = this.o.carrier; if (this.leaving) this.clear(); f.in.throttle = 0; f.park = true;
    if (!this.on) { this.on = true; this.deck = sh.on && sh.over(f.pos.x, f.pos.z); const [x, z] = this.deck ? sh.local(f.pos.x, f.pos.z) : [f.pos.x, f.pos.z]; this.x = x; this.z = z; this.h = f.hdg - (this.deck ? sh.h : 0); this.root.position.set(0, 0, 0); this.y0 = f.ground; }
    const eng = f.eng.some(e => !e.fail); if (eng && s.eng.type !== 'rocket') { f.off = true; for (const e of f.eng) e.fail = true; this.o.say('Engines off, so that the crew can work', 4); } else this.o.say('The ground crew is on its way', 4);
    const mil = MIL(s), hb = s.b / 2, near = Math.min(hb + 3.5, 16);
    for (const k of L) {
      this.jobs[k] = { t: 0, d: JOBS[k][2] * (k === 'fuel' ? clamp((this.o.fuelTo() - f.fuel) / Math.max(1, s.mass.fuel), .25, 1) : k === 'fix' ? clamp(.5 + f.body.log.length * .12, .5, 1.8) : 1) * (s.mass.empty > 3e4 ? 1.5 : 1), from: f.fuel, ok: 0 };
      if (k === 'fuel') { this.car(this.deck ? 'deckTug' : mil || s.b < 40 ? 'bowser' : 'fuelTruck', k, -(hb + 4.5), s.L * .1, 0); this.man(this.deck ? 'purple' : mil ? 'olive' : 'hi', k, -(hb + 2.5), s.L * .1 - 2, [[-Math.min(hb * .45, near), 1.6, 0]], 'work'); }
      if (k === 'arms') { this.car('missileCart', k, hb + 4, -1, 0); this.car('bombCart', k, hb + 4.5, 5, .1); for (const q of [0, 1]) this.man(this.deck ? 'red' : mil ? 'olive' : 'hi', k, hb + 2.6, q * 3 - 2, [[hb * (q ? .55 : .38), q ? 1.4 : -.6, -1.4 + q], [hb + 2.2, q * 3 - 2, 1.4], [-hb * (q ? .38 : .55), .8, 1.4], [hb + 2.2, q * 3 - 2, 1.4]], q ? 'kneel' : 'work'); }
      if (k === 'fix') { this.car(this.deck ? 'deckTug' : 'van', k, s.w / 2 + 6.5, -s.L * .5 - 3, .5); const M = modelOf(s).at, bad = Object.keys(M).filter(id => { const h = hpOf(f, id); return h !== undefined && h < .97; }).slice(0, 6).map(id => [M[id][0] + (M[id][0] < 0 ? -.6 : .6), M[id][2] + .8, M[id][0] < 0 ? 1.4 : -1.4]); const L = bad.length ? bad : [[1.6, s.L * .2, -1.5], [-1.6, -s.L * .1, 1.5]]; for (const q of [0, 1]) this.man(this.deck ? 'green' : mil ? 'olive' : 'hi', k, s.w / 2 + 4, -s.L * .5 + q * 1.6, L.map((_, i) => L[(i + q * (L.length >> 1)) % L.length]), q ? 'work' : 'kneel'); }
    }
  }
  // Places are given beside the aircraft: x to the right, z to the back
  at(x, z) { const c = Math.cos(this.h), s = Math.sin(this.h), X = this.x + x * c - z * s, Z = this.z + x * s + z * c; return this.deck ? this.o.carrier.world(X, Z) : [X, Z]; }
  get turnH() { return this.h + (this.deck ? this.o.carrier.h : 0); }
  y(x, z) { return this.deck ? this.y0 : this.o.ground(x, z); }
  car(name, job, x, z, h) { const m = new T.Mesh(prop(name), propMat()); m.castShadow = true; this.root.add(m); const n = this.cars.length; this.cars.push({ m, job, x, z, h, k: -n * .12, sd: Math.sign(x) || 1 }); }
  man(shirt, job, x, z, spots, pose) { const a = new Actor(shirt, shirt === 'olive' ? 'olive' : shirt === 'hi' ? 'grey' : 'navy'); a.root.visible = false; this.root.add(a.root); this.men.push({ a, job, x, z, spots, pose, i: 0, w: 0 }); }
  hose() { if (this.tube || !this.jobs.fuel) return; const s = this.f.s, hb = s.b / 2, L = [[-(hb + 3.2), .9, s.L * .1 - 1], [-(hb + 1.5), .06, s.L * .1 - 1.6], [-Math.min(hb * .7, 14), .05, 1.6], [-Math.min(hb * .45, 15.6), .5, 1.2], [-Math.min(hb * .42, 15), Math.max(1.1, -s.gear.y * .8), .6]].map(p => V(...p)); this.tube = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(L), 40, .045, 6), this.dark ||= new T.MeshStandardMaterial({ color: 0x161616, roughness: .9 })); this.root.add(this.tube); }
  get busy() { return Object.values(this.jobs).some(j => !j.ok); }
  step(dt) {
    if (!this.on) return; const f = this.f, J = this.jobs; if (!this.leaving) { if (f.gs > 2 || f.crashed || !f.onGround) { if (this.busy) this.o.say('The crew had to stop, because the aircraft moved', 4, true); this.off(); } else f.park = true; }
    for (const c of this.cars) { c.k = clamp(c.k + (this.leaving ? -dt / 8 : dt / 9), -1, 1); const t = 1 - ease(clamp(c.k, 0, 1)), far = (this.deck ? 16 : 75) * t, [x, z] = this.at(c.x + c.sd * far * .35, c.z + far); c.m.visible = c.k > -.05 && (c.k > 0 || !this.leaving); c.m.position.set(x, this.y(x, z), z); c.m.rotation.y = -(this.turnH + c.h + c.sd * t * .3); }
    for (const m of this.men) { const a = m.a, j = J[m.job], car = this.cars.find(c => c.job === m.job); if (!m.out) { if (car.k < .97) continue; m.out = true; a.root.visible = true; a.at(m.x, m.z, 0); } if (this.leaving) { if (a.next !== 'gone') a.go(m.x, m.z, 0, 'gone', 3.4); if (a.here) a.root.visible = false; } else if (j.ok) { if (!m.home) { m.home = true; a.go(m.x, m.z, Math.PI / 2 * -Math.sign(m.x), 'up'); } } else if (a.here && (m.w -= dt) < 0) { const [x, z, h] = m.spots[m.i++ % m.spots.length]; a.go(x, z, h, m.i % 2 ? m.pose : 'work', 2.3); m.w = 4 + Math.random() * 2.5; }
      a.step(dt); const [x, z] = this.at(a.x, a.z); a.root.position.set(x, this.y(x, z) + a.root.position.y, z); a.root.rotation.y -= this.turnH; }
    if (this.tube) { const [x, z] = this.at(0, 0); this.tube.position.set(x, this.y(x, z), z); this.tube.rotation.y = -this.turnH; }
    if (this.leaving) { if ((this.leaving -= dt) <= 0) this.clear(); return; }
    for (const k in J) { const j = J[k]; if (j.ok || !this.men.some(m => m.job === k && m.out)) continue; j.t += dt; const p = clamp(j.t / j.d, 0, 1); if (k === 'fuel') { this.hose(); f.fuel = j.from + (this.o.fuelTo() - j.from) * p; } if (p >= 1) { j.ok = 1; if (k === 'arms') this.o.rearm(); if (k === 'fix') { const u = f.fuel; this.o.repair(); f.fuel = u; f.off = true; for (const e of f.eng) e.fail = true; } if (k === 'fuel') { this.tube?.removeFromParent(); this.tube?.geometry.dispose(); this.tube = null; } this.o.thump(); this.o.say(`${{ fuel: 'Refuelled', arms: 'Weapons loaded', fix: 'Repairs finished' }[k]}${this.busy ? '' : '. The crew is clearing the aircraft'}`, 4); } }
    if (!this.busy && (this.rest = (this.rest || 0) + dt) > 3) this.off();
  }
  off() { this.leaving = 9; this.rest = 0; this.jobs = Object.fromEntries(Object.entries(this.jobs).map(([k, j]) => [k, { ...j, ok: 1 }])); if (this.tube) { this.tube.removeFromParent(); this.tube.geometry.dispose(); this.tube = null; } }
  clear() { for (const e of [...this.root.children]) e.removeFromParent(); this.tube?.geometry.dispose(); this.tube = null; this.cars = []; this.men = []; this.jobs = {}; this.on = false; this.leaving = this.rest = 0; }
  status() { return this.on && !this.leaving ? Object.entries(this.jobs).map(([k, j]) => [JOBS[k][1], j.ok ? 'Done' : j.t ? `${Math.round(j.t / j.d * 100)}%` : 'On the way']) : []; }
}

// ---- Engine start, step by step ----
// Older jets need a cart with power and air; aircraft with their own small turbine start alone. Pistons are primed and cranked by battery
const TURBOPROP = /^(pc6|c130|a400|c23|e2|v22|v280|cl415)$/, CART = new Set(having('cart')), OLD_JET = /^(b52|sr71|x15|x1|xb70|do31|mig21|f4|a4|su25)$/;
export class Startup {
  constructor(o) { this.o = o; this.on = false; this.L = []; this.wave = 0; }
  static can(s) { return !/rocket|scram/.test(s.eng.type) && !s.drop; }
  // How this type is started
  static kind(s) { return modelOf(s).electric ? 'electric' : s.eng.type === 'prop' && !s.eng.turbine && !TURBOPROP.test(s.id) ? 'piston' : /^(pc6|c23|v280)$/.test(s.id) || s.eng.type === 'prop' && s.mass.max < 9000 ? 'battery' : OLD_JET.test(s.id) || CART.has(s.id) ? 'cart' : 'apu'; }
  begin(f) {
    const s = f.s, k = this.kind = Startup.kind(s), E = f.eng, ops = f.ops = { bat: false, pump: false, prime: false, air: 0, gen: false }, L = this.L = [], add = (id, name, run, ok, prog) => L.push({ id, name, run, ok, prog }); this.on = true; this.f = f; f.off = true; for (const e of E) { e.fail = true; e.n1 = 0; }
    add('park', 'Parking brake on', () => { f.park = true; }, () => f.park || !!ops.go); add('bat', k === 'electric' ? 'Main battery on' : 'Battery on', () => { ops.bat = true; }, () => ops.bat);
    if (k === 'apu') add('air', 'Start the auxiliary turbine (APU)', () => { ops.airOn = true; }, () => ops.air >= 1 || !!ops.airGone, () => ops.airOn && ops.air); if (k === 'cart') add('air', 'Connect the start cart', () => { ops.airOn = true; }, () => ops.air >= 1 || !!ops.airGone, () => ops.airOn && ops.air);
    if (k !== 'electric') add('pump', k === 'piston' ? 'Fuel on, mixture rich' : 'Fuel pumps on', () => { ops.pump = true; }, () => ops.pump); if (k === 'piston') add('prime', 'Prime the engine' + (E.length > 1 ? 's' : ''), () => { ops.prime = true; }, () => ops.prime);
    const n = E.length, by = n > 4 ? 2 : 1, up = i => !E[i].fail && E[i].n1 > 18.5; for (let i = 0; i < n; i += by) { const own = E.map((_, j) => j).slice(i, i + by); add('eng' + i, n === 1 ? 'Start the engine' : by > 1 ? `Start engines ${i + 1} and ${i + 2}` : `Start engine ${i + 1}`, () => { for (const j of own) if (!E[j].broken) { E[j].fail = E[j].cut = false; } f.off = false; }, () => own.every(j => up(j) || E[j].broken), () => own.some(j => !E[j].fail) && Math.min(...own.map(j => E[j].n1 / 18.6))); }
    if (k !== 'electric') add('gen', 'Generators on', () => { ops.gen = true; }, () => ops.gen); if (k === 'apu' || k === 'cart') add('airoff', k === 'apu' ? 'APU off' : 'Send the cart away', () => { ops.airOn = false; ops.airGone = true; }, () => !!ops.airGone);
    if (s.flaps.length > 1) add('flap', 'Flaps for takeoff', () => { f.flap = s.toFlap; }, () => f.flap === s.toFlap); add('ctl', 'Check stick and rudder', () => { this.wave = 5; }, () => !!ops.ctl, () => this.wave > 0 && 1 - this.wave / 5); if (lidOf(s.id)) { f.lid = true; f.lidPos = 1; add('lid', 'Close the canopy', () => { f.lid = false; }, () => !f.lid && f.lidPos < .03, () => !f.lid && 1 - f.lidPos); }
    add('go', 'Brake off, chocks away', () => { ops.go = true; f.park = false; }, () => !!ops.go); f.flap = 0; f.lightsOn = false; this.told = -1;
  }
  get next() { return this.on ? this.L.find(q => !q.ok()) : null; }
  // Runs the next step, or a chosen one when everything before it is done. Returns what to say
  press(id) { const n = this.next; if (!n) return ''; if (id && id !== n.id) { const q = this.L.find(x => x.id === id); return q?.ok() ? 'That is done already.' : `First: ${n.name.toLowerCase()}`; } if (n.prog?.()) return `${n.name}: under way`; n.run(); return n.name; }
  // Why an engine will not start yet, for the engine keys
  bar() { const n = this.next, o = this.f?.ops; if (!this.on || !n || !o) return ''; if (!o.bat || !o.pump && this.kind !== 'electric' || (this.kind === 'apu' || this.kind === 'cart') && o.air < 1 && !o.airGone || this.kind === 'piston' && !o.prime) return `First: ${n.name.toLowerCase()}. I does the next step.`; return ''; }
  step(dt, f) {
    if (!this.on || f !== this.f) { this.on = false; return; } const o = f.ops; o.air = clamp(o.air + (o.airOn ? dt / 11 : -dt / 6), 0, 1); if (this.wave > 0 && (this.wave -= dt) <= 0) o.ctl = true;
    if (!this.next || f.gs > 8) { this.on = false; f.ops = null; if (f.gs <= 8) this.o.say(`Ready to taxi. Follow the green lights to the runway.`, 6); }
  }
  // The control check moves the stick round all its stops
  stick() { if (this.wave <= 0) return null; const t = 5 - this.wave; return t < 1.7 ? [Math.sin(t / 1.7 * 2 * Math.PI), 0, 0] : t < 3.4 ? [0, Math.sin((t - 1.7) / 1.7 * 2 * Math.PI), 0] : [0, 0, Math.sin((t - 3.4) / 1.6 * 2 * Math.PI)]; }
}

// ---- Walk round the aircraft ----
export class Walk {
  constructor() { this.on = false; this.p = V(); this.l = V(); this.c = V(); this.t = V(); }
  begin(f, arms) {
    const s = f.s, hb = s.b / 2, L = s.L / 2, w = s.w / 2, y = s.gear.y, g = s.gear, M = modelOf(s).at, S = this.S = [], add = (name, eye, at, ids, more = []) => S.push({ name, eye, at, ids: ids.filter(id => M[id] !== undefined || /^gear/.test(id)), more }), eng = f.eng.map((_, i) => i), tip = Math.min(hb, 16), wh = i => i.map(n => 'gear' + n).filter((_, k) => f.contacts[i[k]]);
    add('Nose and cockpit', [-w - 3.4, .3, -L - 2.6], [0, 0, -L * .72], ['nose', 'pilot', 'elec']); if (!g.none) add('Nose wheel or tail wheel', [w + 2.6, y + 1.5, (g.nose?.[1] ?? -L * .6) - 2.4], [0, y + .6, g.nose?.[1] ?? -L * .6], wh([0]));
    add('Right wing', [hb + 2.5, 1.2, -4.5], [hb * .5, -.1, .5], ['wR0', 'wR1', 'wR2', 'ailR', 'flapR', 'tankR']); if (!g.none) add('Main wheels', [w + 4.4, y + 1.3, (g.mains?.[0]?.[1] ?? 0) - 3.6], [0, y + .5, g.mains?.[0]?.[1] ?? 0], wh(f.contacts.map((_, i) => i).slice(1)));
    add('Right side and engine', [w + 5.5, .8, L * .5], [0, 0, L * .15], ['fuse', ...eng.filter(i => s.eng.y[i] >= 0).map(i => 'eng' + i), ...eng.map(i => 'prop' + i)]); add('Tail', [-w - 3, 1.6, L + 4.5], [0, s.h * .25, L * .75], ['tail', 'fin', 'rud', 'stabL', 'stabR', 'elevL', 'elevR']);
    add('Left wing and weapons', [-Math.min(hb + 2.5, tip + 3), .9, -4.5], [-hb * .45, -.2, .5], ['wL0', 'wL1', 'wL2', 'ailL', 'flapL', 'tankL', ...eng.filter(i => s.eng.y[i] < 0).map(i => 'eng' + i)], arms); this.i = 0; this.on = true; this.cut = true;
  }
  go(d) { this.i = (this.i + d + this.S.length) % this.S.length; }
  // Condition of what stands in front of the camera
  rows(f) { return [...this.S[this.i].ids.map(id => { const h = hpOf(f, id); return h === undefined ? null : [nameOf(f.s, id).replace(/^./, c => c.toUpperCase()), h > .97 ? 'Good' : h > .6 ? 'Worn or holed' : h > .01 ? 'Badly damaged' : 'Gone', h > .97 ? '' : h > .6 ? 'fair' : 'bad']; }).filter(Boolean), ...this.S[this.i].more]; }
  camera(cam, f, dt, ground) { const q = this.S[this.i], k = this.cut ? 1 : 1 - Math.exp(-dt * 2.6); this.cut = false; this.p.lerp(this.t.set(...q.eye), k); this.l.lerp(this.t.set(...q.at), k); this.c.copy(this.p).applyQuaternion(f.q).add(f.pos); const g = ground(this.c.x, this.c.z) + 1.5; this.c.y = Math.max(g, this.c.y); cam.position.copy(this.c); cam.up.set(0, 1, 0); cam.lookAt(this.t.copy(this.l).applyQuaternion(f.q).add(f.pos)); return 52; }
}
