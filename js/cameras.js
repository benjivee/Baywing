// Every outside camera, and the pilot's head. Movement is eased with springs that do not depend on the frame rate.
import * as T from 'three';
import { DEG, wrapPi } from './physics.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), ease = (r, dt) => 1 - Math.exp(-dt * r);
export const VIEWS = ['chase', 'cockpit', 'bomb'], VNAME = { chase: 'Chase', cockpit: 'Cockpit', bomb: 'Bomb camera', free: 'Free', walk: 'Walk round', impact: 'Crash camera' };
const UP = V(0, 1, 0);
export class Cameras {
  constructor(cam, world) { this.cam = cam; this.world = world; this.free = { yaw: 0, pitch: .12, sy: 0, sp: .12 }; this.q = new T.Quaternion(); this.a = new T.Quaternion(); this.e = new T.Euler(0, 0, 0, 'YXZ'); this.v = V(); this.w = V(); this.head = V(); this.headV = V(); this.lag = V(); this.lookV = V(); this.zoom = 1; this.t = 0; this.bz = 1; this.reset(); }
  reset(f) { this.ok = false; this.bd = null; this.imp = null; this.lag.set(0, 0, 0); this.head.set(0, 0, 0); this.headV.set(0, 0, 0); this.pv = null; if (f) { this.free.yaw = this.free.sy = f.hdg - .5; this.free.pitch = this.free.sp = .14; } }
  // Smooth shaking: a few slow waves in place of random jumps
  shakeAt(k, n) { const t = this.t; return k * (Math.sin(t * 31.7 + n * 2.1) * .5 + Math.sin(t * 47.3 + n * 5.3) * .3 + Math.sin(t * 73.1 + n) * .2); }
  // How the aircraft's own acceleration pushes the camera and the pilot about
  feel(f, dt, zoom) {
    this.t += dt; this.zoom += (zoom - this.zoom) * ease(8, dt); if (!this.pv) this.pv = f.vel.clone(); if (dt > 0) { const v = this.v.copy(f.vel).sub(this.pv).divideScalar(Math.max(dt, .004)); this.pv.copy(f.vel); this.acc = (this.acc || 0) + (clamp(v.dot(f.f), -40, 40) - (this.acc || 0)) * ease(2.5, dt); this.side = (this.side || 0) + (clamp(v.dot(f.r), -30, 30) - (this.side || 0)) * ease(3, dt); }
  }
  // Behind the aircraft and above it, so that the tail does not hide the view ahead. dir is where the camera looks.
  chase(f, dir, b, dt, fixed) {
    const s = f.s, big = s.kind === 'airliner', d = b * 1.12 * this.zoom * (1 + clamp(this.acc * .006, -.08, .14) + .1 * Math.min(1.5, f.mach)), up = big ? .30 : .235, k = fixed ? 1 : .55; this.lag.x += (clamp(-f.w[2] * .16 - (f.beta || 0) * .4 * Math.min(1, f.gs / 40), -.22, .22) * Math.min(1, this.cam.aspect) * d * k - this.lag.x) * ease(3, dt); this.lag.y += (clamp(-f.w[1] * .10, -.12, .12) * d * k - this.lag.y) * ease(3, dt);
    const c = this.cam, sh = f.shake * .006 + (f.eng[0].ab || 0) * .0011 + (f.onGround ? Math.min(1, f.gs / 80) * .0012 : 0); c.position.copy(f.pos).add(this.v.set(this.lag.x, d * up + this.lag.y, d).applyQuaternion(dir)); c.quaternion.copy(dir).multiply(this.a.setFromEuler(this.e.set(-.045 + this.shakeAt(sh, 1), this.shakeAt(sh, 2), this.shakeAt(sh * .6, 3)))); return 52 + 7 * clamp((f.tas - 60) / 380, 0, 1);
  }
  chaseBody(f, orbit, b, dt) { const s = f.s; if (!this.ok) { this.q.copy(f.q); this.ok = true; } this.q.slerp(f.q, ease(s.kind === 'airliner' ? 2.2 : 3.6, dt)); const e = this.e.setFromQuaternion(this.q, 'YXZ'); e.z *= .55; this.a.setFromEuler(e); const dir = this.dq ||= new T.Quaternion(); dir.copy(this.a).multiply(this.a.setFromEuler(this.e.set(-orbit.pitch * .6 + .06, orbit.yaw - .6, 0))); return this.chase(f, dir, b, dt, true); }
  // Under the aircraft, looking down at the place where a bomb dropped now would hit. It keeps level while the aircraft banks. yaw and pitch: looking around
  bomb(f, hit, dt, yaw, pitch) {
    const c = this.cam, p = f.pos, h = f.gs > 5 ? f.track : f.hdg, x = hit ? (hit.x - p.x) * Math.sin(h) - (hit.z - p.z) * Math.cos(h) : 1, y = hit ? p.y - hit.y : .8, down = clamp(Math.atan2(y, Math.max(x, .01)), .05, Math.PI / 2), fov = clamp(36 * this.bz, 5, 70), B = this.bd ||= { h, down }, k = ease(5, dt); B.h += wrapPi(h - B.h) * k; B.down += (down - B.down) * k;
    c.position.copy(p); const sh = f.shake * .004 + (f.buffet || 0) * .002; c.quaternion.setFromEuler(this.e.set(clamp(-B.down + fov * DEG * .16 + pitch, -Math.PI / 2, 1.4) + this.shakeAt(sh, 1), -B.h + yaw, this.shakeAt(sh, 2))); return fov;
  }
  // Rides behind a missile, rocket or bomb. When it hits, the camera stays for a moment to show the result. False when that is over
  weapon(m, dt) {
    const c = this.cam, W = this.weap; if (!W || W.m !== m) this.weap = { m, p: m.p.clone(), v: m.v.clone(), after: 0 }; const w = this.weap; if (!m.gone) { w.p.copy(m.p); w.v.copy(m.v); } else if ((w.after += dt) > 3) { this.weap = null; return false; }
    const d = this.v.copy(w.v).normalize(), back = m.gone ? 60 + w.after * 25 : 11, p = this.w.copy(w.p).addScaledVector(d, -back); p.y += m.gone ? 18 + w.after * 6 : 2.2; w.c ||= p.clone(); w.c.lerp(p, m.gone ? ease(1.6, dt) : 1); c.position.copy(w.c); c.up.copy(UP); c.lookAt(this.lookV.copy(w.p).addScaledVector(d, m.gone ? 0 : 60)); return 58;
  }
  // Moves from the last picture to the new one in place of a hard cut. The old one keeps its place beside the aircraft
  ease(f, dt) { const B = this.blend; if (!B) return; if ((B.t += dt) >= .55) { this.blend = null; return; } const c = this.cam, k = 1 - Math.pow(1 - B.t / .55, 3), p = this.w.copy(B.p).add(f.pos); if (p.distanceToSquared(c.position) > 9e4) { this.blend = null; return; } c.position.lerpVectors(p, c.position, k); this.a.copy(B.q).slerp(c.quaternion, k); c.quaternion.copy(this.a); }
  from(f) { this.blend = { t: 0, p: this.cam.position.clone().sub(f.pos), q: this.cam.quaternion.clone() }; }
  look(p) { this.cam.up.copy(UP); this.cam.lookAt(p); }
  // Stands beside the place where it happens, slides along with the wreck and circles slowly. at: where the impact was, for a replay
  impact(f, b, dt, at) {
    const c = this.cam, W = this.world(), p = f.pos; if (!this.imp) { const l = Math.hypot(f.vel.x, f.vel.z), fx = l > 3 ? f.vel.x / l : Math.sin(f.hdg), fz = l > 3 ? f.vel.z / l : -Math.cos(f.hdg), sd = this.sd = -(this.sd || 1), o = at || p, a = Math.min(l * .5, b * 1.6), q = V(o.x + fx * a - fz * b * 1.5 * sd, 0, o.z + fz * a + fx * b * 1.5 * sd); q.y = Math.max(o.y + b * .32, W.height(q.x, q.z) + 2.5); this.imp = { c: q, l: at ? V().copy(p) : V().copy(p), sd, t: 0 }; }
    const S = this.imp; S.t += dt; S.l.lerp(p, ease(at ? 12 : 7, dt)); const dx = S.c.x - S.l.x, dz = S.c.z - S.l.z, d = Math.hypot(dx, dz) || 1, near = b * 1.35 * this.zoom, far = at && f.gs > 20 ? 1e9 : b * 2.6 * this.zoom, w = d > far ? far : d < near ? near : d, k = ease(1.3, dt), ang = S.sd * .10 * dt * (f.gs < 12 ? 1 : .3), nx = dx * Math.cos(ang) - dz * Math.sin(ang), nz = dx * Math.sin(ang) + dz * Math.cos(ang); S.c.x += (S.l.x + nx * w / d - S.c.x) * (w === d ? 1 : k); S.c.z += (S.l.z + nz * w / d - S.c.z) * (w === d ? 1 : k);
    const g = W.height(S.c.x, S.c.z) + 2.2, y = Math.max(g, S.l.y + b * .3); S.c.y += (Math.max(g, y) - S.c.y) * k; if (S.c.y < g) S.c.y = g; c.position.copy(S.c); this.look(S.l); return clamp(2 * Math.atan(b * .62 / Math.max(b * .8, c.position.distanceTo(S.l))) / DEG * 1.3, 4, 55);
  }
  // A blow is felt by every camera, less so far away
  jolt(k) { this.kick = Math.min(1.6, Math.max(this.kick || 0, k)); }
  shakeAll(dt) { const k = this.kick || 0; if (k < .005) return; this.kick = k * Math.exp(-dt * 2.6); const s = k * .035 * this.cam.fov / 55; this.cam.quaternion.multiply(this.a.setFromEuler(this.e.set(this.shakeAt(s, 4), this.shakeAt(s, 5), this.shakeAt(s * .7, 6)))); }
  // Turns freely about the aircraft and keeps its own direction while the aircraft manoeuvres
  freeView(f, b, dt) { const F = this.free, k = ease(12, dt), d = b * 1.35 * this.zoom; F.pitch = clamp(F.pitch, -1.45, 1.45); F.sy += wrapPi(F.yaw - F.sy) * k; F.sp += (F.pitch - F.sp) * k; const c = Math.cos(F.sp), p = f.pos; this.cam.position.set(p.x - Math.sin(F.sy) * c * d, p.y + Math.sin(F.sp) * d, p.z + Math.cos(F.sy) * c * d); this.look(p); return 50; }
  // The pilot's head leans with acceleration and g, tilts a little into turns, and shakes with the aircraft
  pilot(f, dt) { const h = this.head, v = this.headV, g = clamp(f.nzF - 1, -3, 8), want = this.w.set(clamp(-this.side * .0022, -.03, .03), -clamp(g * .0065, -.02, .045), clamp((this.acc || 0) * .0016, -.035, .035)); const n = Math.max(1, Math.ceil(dt / .02)), h_ = dt / n; for (let i = 0; i < n; i++) { v.x += ((want.x - h.x) * 90 - v.x * 14) * h_; v.y += ((want.y - h.y) * 90 - v.y * 14) * h_; v.z += ((want.z - h.z) * 70 - v.z * 13) * h_; h.addScaledVector(v, h_); } const c = Math.cos(f.theta); this.tilt = (this.tilt || 0) + (clamp(-f.phi * .10 * c, -.09, .09) - (this.tilt || 0)) * ease(2.5, dt); return h; }
}
