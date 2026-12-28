// Keeps the last part of the flight, for watching it again from outside.
import { Vector3, Quaternion } from 'three';
import { snap, unsnap } from './damage.js';
const STEP = .05, KEEP = 45, mix = (a, b, t) => a + (b - a) * t;
const COPY = ['flapPos', 'gearPos', 'spoilerPos', 'noz', 'hb', 'fuel', 'nzF', 'mach', 'cl', 'qbar', 'tas', 'ias', 'gs', 'agl', 'ra', 'thr', 'shake', 'alpha', 'vs'];
export class Replay {
  constructor() { this.on = false; this.clear(); }
  clear() { this.L = []; this.pre = []; this.ev = []; this.acc = 0; this.on = false; this.after = null; }
  // Everything that broke or hit something, so that the recording can show it again
  note(e, f) { this.ev.push({ e, p: f.pos.toArray(), q: f.q.toArray(), v: f.vel.toArray() }); }
  get length() { return this.L.length * STEP; }
  record(f, dt, planes) {
    this.acc += dt; if (this.acc < STEP) return; this.acc %= STEP; const n = {}; for (const k of COPY) n[k] = f[k]; const L = this.L;
    L.push({ n, p: f.pos.toArray(), q: f.q.toArray(), v: f.vel.toArray(), s: [f.surf.e, f.surf.a, f.surf.r], e: f.eng.map(e => [e.n1, e.ab, e.rev, e.fail]), c: f.contacts.map(c => [c.d, c.on, c.om, c.slide, c.gone, c.flat]), b: [f.body.cut.slice(), f.body.fire, f.agl < f.s.cam ? f.body.pts.map(p => p.on ? 1 : 0) : null, f.gone, f.onWater], x: this.ev.splice(0), g: f.onGround, y: f.in.yaw, d: snap(f), o: planes.map(P => [P, P.f.pos.toArray(), P.f.q.toArray()]) }); if (L.length > KEEP / STEP) { for (const e of L.shift().x) if (e.e.broke || e.e.hole) this.pre.push(e); const n = this.pre.filter(e => e.e.hole).length; if (n > 60) this.pre.splice(this.pre.findIndex(e => e.e.hole), 1); }
  }
  start(f, crashed) { if (this.L.length < 20) return false; this.on = true; this.rate = 1; this.hit = this.L.findIndex(n => n.x.some(q => q.e.crash)) * STEP; this.from = this.hit > 0 ? Math.max(0, this.hit - 9) : 0; this.t = this.from; this.i = -1; this.auto = this.hit > 0; { const n = this.L[Math.max(0, Math.round(this.hit / STEP))]; this.spot = this.hit > 0 ? new Vector3().fromArray(n.p) : null; } const a = this.actor = Object.create(f); a.pos = new Vector3(); a.q = new Quaternion(); a.vel = new Vector3(); a.r = new Vector3(); a.u = new Vector3(); a.f = new Vector3(); a.surf = { e: 0, a: 0, r: 0 }; a.eng = f.eng.map(e => ({ ...e })); a.contacts = f.contacts.map(c => ({ ...c })); a.in = { ...f.in }; const S = f.body.sys; a.body = { ...f.body, hp: { ...f.body.hp }, eng: f.body.eng.slice(), prop: f.body.prop.slice(), sys: { ...S, fire: { ...S.fire }, leak: { ...S.leak }, stress: 0 }, lost: new Set(), cut: [1, 1], fire: 0, pts: f.body.pts.map(() => ({ gone: false, on: false })) }; a.body.v = 1; a.gone = false; a.fuel = f.fuel; Object.defineProperty(a, 'crashed', { value: null, writable: true }); this.end = crashed; this.begin?.(a); this.show(this.t); return true; }
  stop() { this.on = false; }
  step(dt) { this.t += dt * this.pace(); if (this.t >= (this.L.length - 1) * STEP) { this.t = this.from; this.begin?.(this.actor); this.i = -1; } this.show(this.t); }
  // Slows down around the impact, until the watcher picks a speed
  pace() { const d = this.t - this.hit; return this.rate * (this.auto && d > -.25 && d < 1.1 ? .25 : 1); }
  show(t) {
    const L = this.L, i = Math.min(L.length - 2, Math.floor(t / STEP)), k = Math.min(1, t / STEP - i), A = L[i], B = L[i + 1], a = this.actor, q = this.tq ||= new Quaternion(), v = this.tv ||= new Vector3();
    for (const n of COPY) a[n] = mix(A.n[n] ?? 0, B.n[n] ?? 0, k); a.pos.fromArray(A.p).lerp(v.fromArray(B.p), k); a.vel.fromArray(A.v).lerp(v.fromArray(B.v), k); a.q.fromArray(A.q).slerp(q.fromArray(B.q), k);
    a.surf.e = mix(A.s[0], B.s[0], k); a.surf.a = mix(A.s[1], B.s[1], k); a.surf.r = mix(A.s[2], B.s[2], k); a.eng.forEach((e, n) => { const x = A.e[n], y = B.e[n]; e.n1 = mix(x[0], y[0], k); e.ab = mix(x[1], y[1], k); e.rev = mix(x[2], y[2], k); e.fail = x[3]; }); a.contacts.forEach((c, n) => { c.d = mix(A.c[n][0], B.c[n][0], k); [, c.on, c.om, c.slide, c.gone, c.flat] = A.c[n]; }); const b = a.body; b.cut[0] = A.b[0][0]; b.cut[1] = A.b[0][1]; b.fire = A.b[1]; b.pts.forEach((p, n) => { p.on = !!A.b[2]?.[n]; }); a.gone = A.b[3]; a.onWater = A.b[4]; if (this.i < 0) { this.i = i - 1; for (const e of this.pre) this.event?.(e, a, true); for (let j = 0; j < i; j++) for (const e of L[j].x) if (e.e.broke || e.e.hole) this.event?.(e, a, true); } while (this.i < i) for (const e of L[++this.i].x) this.event?.(e, a, false); a.onGround = A.g; a.in.yaw = A.y; unsnap(a, A.d);
    a.axes(); a.hdg = Math.atan2(a.f.x, -a.f.z); a.theta = Math.asin(Math.min(1, Math.max(-1, a.f.y))); a.phi = Math.atan2(-a.r.y, a.u.y); a.track = a.gs > 2 ? Math.atan2(a.vel.x, -a.vel.z) : a.hdg;
    for (const [P, p, r] of A.o) if (P.root) { P.root.position.fromArray(p); P.root.quaternion.fromArray(r); }
  }
}
