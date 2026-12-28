// Keeps the last part of the flight, for watching it again from outside.
import { Vector3, Quaternion } from 'three';
const STEP = .05, KEEP = 45, mix = (a, b, t) => a + (b - a) * t;
const COPY = ['flapPos', 'gearPos', 'spoilerPos', 'noz', 'hb', 'fuel', 'nzF', 'mach', 'cl', 'qbar', 'tas', 'ias', 'gs', 'agl', 'ra', 'thr', 'shake', 'alpha', 'vs'];
export class Replay {
  constructor() { this.on = false; this.clear(); }
  clear() { this.L = []; this.acc = 0; this.on = false; this.after = null; }
  get length() { return this.L.length * STEP; }
  record(f, dt, planes) {
    this.acc += dt; if (this.acc < STEP) return; this.acc %= STEP; const n = {}; for (const k of COPY) n[k] = f[k]; const L = this.L;
    L.push({ n, p: f.pos.toArray(), q: f.q.toArray(), v: f.vel.toArray(), s: [f.surf.e, f.surf.a, f.surf.r], e: f.eng.map(e => [e.n1, e.ab, e.rev, e.fail]), c: f.contacts.map(c => [c.d, c.on]), g: f.onGround, y: f.in.yaw, o: planes.map(P => [P, P.f.pos.toArray(), P.f.q.toArray()]) }); if (L.length > KEEP / STEP) L.shift();
  }
  start(f, crashed) { if (this.L.length < 20) return false; this.on = true; this.t = 0; this.rate = 1; const a = this.actor = Object.create(f); a.pos = new Vector3(); a.q = new Quaternion(); a.vel = new Vector3(); a.r = new Vector3(); a.u = new Vector3(); a.f = new Vector3(); a.surf = { e: 0, a: 0, r: 0 }; a.eng = f.eng.map(e => ({ ...e })); a.contacts = f.contacts.map(c => ({ ...c })); a.in = { ...f.in }; Object.defineProperty(a, 'crashed', { value: null, writable: true }); this.end = crashed; this.show(0); return true; }
  stop() { this.on = false; }
  step(dt) { this.t += dt * this.rate; if (this.t >= (this.L.length - 1) * STEP) this.t = 0; this.show(this.t); }
  show(t) {
    const L = this.L, i = Math.min(L.length - 2, Math.floor(t / STEP)), k = Math.min(1, t / STEP - i), A = L[i], B = L[i + 1], a = this.actor, q = this.tq ||= new Quaternion(), v = this.tv ||= new Vector3();
    for (const n of COPY) a[n] = mix(A.n[n] ?? 0, B.n[n] ?? 0, k); a.pos.fromArray(A.p).lerp(v.fromArray(B.p), k); a.vel.fromArray(A.v).lerp(v.fromArray(B.v), k); a.q.fromArray(A.q).slerp(q.fromArray(B.q), k);
    a.surf.e = mix(A.s[0], B.s[0], k); a.surf.a = mix(A.s[1], B.s[1], k); a.surf.r = mix(A.s[2], B.s[2], k); a.eng.forEach((e, n) => { const x = A.e[n], y = B.e[n]; e.n1 = mix(x[0], y[0], k); e.ab = mix(x[1], y[1], k); e.rev = mix(x[2], y[2], k); e.fail = x[3]; }); a.contacts.forEach((c, n) => { c.d = mix(A.c[n][0], B.c[n][0], k); c.on = A.c[n][1]; }); a.onGround = A.g; a.in.yaw = A.y;
    a.axes(); a.hdg = Math.atan2(a.f.x, -a.f.z); a.theta = Math.asin(Math.min(1, Math.max(-1, a.f.y))); a.phi = Math.atan2(-a.r.y, a.u.y); a.track = a.gs > 2 ? Math.atan2(a.vel.x, -a.vel.z) : a.hdg;
    for (const [P, p, r] of A.o) if (P.root) { P.root.position.fromArray(p); P.root.quaternion.fromArray(r); }
  }
}
