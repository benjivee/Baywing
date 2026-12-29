// People: ground crew at the stands and the coloured shirts on a carrier deck. Standing figures are part of the shared still
// objects; an Actor is one figure whose legs and arms move, so that it can walk, wave, point and salute. Metres, facing -z.
import * as T from 'three';
import { Kit, PROPS, propMat } from './props.js';
const V = (x, y, z) => new T.Vector3(x, y, z), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const SHIRT = { yellow: '#d8b11a', green: '#2f7a3b', brown: '#6b4526', blue: '#2553a0', purple: '#66358f', red: '#a8231b', white: '#dcdcd6', olive: '#4d543b', hi: '#e0641c' };
const TROUSER = { navy: '#25303d', olive: '#3f4534', grey: '#3b4046' };
// The trunk: chest, vest, neck, head, helmet with ear cups
function trunk(k, shirt, trouser, y = 0, helmet = shirt) {
  k.cyl(.17, .22, 0, y + .94, 0, trouser, 'y', 10, .185); k.cyl(.185, .46, 0, y + 1.24, 0, shirt, 'y', 10, .215); k.box(.44, .3, .27, 0, y + 1.13, 0, shirt); k.box(.45, .045, .275, 0, y + 1.22, 0, '#d9dc8a'); k.cyl(.06, .1, 0, y + 1.51, 0, '#b98563', 'y', 8);
  k.ball(.105, 0, y + 1.63, -.01, '#c08e6b', 1.18); k.ball(.122, 0, y + 1.675, .012, helmet, 1); for (const s of [-1, 1]) k.cyl(.048, .05, s * .118, y + 1.64, .01, '#23272a', 'x', 8); k.box(.19, .05, .06, 0, y + 1.62, -.1, '#15181a'); return k;
}
const arm = (k, s, to, shirt, y = 0) => { const a = [s * .235, y + 1.42, 0], m = [s * .235 + (to[0] - s * .235) * .5, y + 1.42 + (to[1] - 1.42) * .5, to[2] * .5]; k.rod(a, m, .055, shirt, 7); k.rod(m, [to[0], y + to[1], to[2]], .046, shirt, 7); k.ball(.052, to[0], y + to[1], to[2], '#2b2b28'); };
const leg = (k, s, foot, trouser) => { const a = [s * .1, .92, 0], m = [s * .11, foot[1] / 2 + .46, foot[2] * .35 - .02]; k.rod(a, m, .078, trouser, 7); k.rod(m, [s * .11, foot[1] + .08, foot[2]], .062, trouser, 7); k.box(.1, .1, .27, s * .11, foot[1], foot[2] - .05, '#1d1b19'); };
const figure = (shirt, trouser, L, R) => k => { trunk(k, SHIRT[shirt], TROUSER[trouser]); leg(k, -1, [0, 0, .03], TROUSER[trouser]); leg(k, 1, [0, 0, -.04], TROUSER[trouser]); arm(k, -1, L, SHIRT[shirt]); arm(k, 1, R, SHIRT[shirt]); };
const kneeling = (shirt, trouser) => k => { const t = TROUSER[trouser], s = SHIRT[shirt]; trunk(k, s, t, -.42); k.rod([-.1, .5, 0], [-.12, .5, -.4], .078, t, 7); k.rod([-.12, .5, -.4], [-.12, .08, -.4], .062, t, 7); k.box(.1, .1, .27, -.12, 0, -.45, '#1d1b19'); k.rod([.1, .5, 0], [.12, .08, .06], .078, t, 7); k.rod([.12, .08, .06], [.12, .09, .46], .062, t, 7); arm(k, -1, [-.2, 1.0, -.38], s, -.42); arm(k, 1, [.26, 1.02, -.36], s, -.42); };
const down = s => [s * .31, .86, .02], hips = s => [s * .2, 1.04, -.08], tool = s => [s * .16, 1.08, -.4];
for (const c of ['yellow', 'green', 'brown', 'blue', 'purple', 'red', 'white']) { PROPS['deck_' + c] = figure(c, 'navy', down(-1), hips(1)); PROPS['deckK_' + c] = kneeling(c, 'navy'); }
Object.assign(PROPS, { crewStand: figure('hi', 'grey', hips(-1), down(1)), crewWork: figure('hi', 'grey', tool(-1), tool(1)), crewKneel: kneeling('hi', 'grey'), milStand: figure('olive', 'olive', down(-1), hips(1)), milWork: figure('olive', 'olive', tool(-1), tool(1)), milKneel: kneeling('olive', 'olive') });

const cache = {};
const parts = (shirt, trouser) => cache[shirt + trouser] ||= (() => { const s = SHIRT[shirt], t = TROUSER[trouser], one = f => { const k = new Kit(); f(k); return k.done(); }; return {
  body: one(k => trunk(k, s, t)), leg: one(k => { k.rod([0, 0, 0], [0, -.45, 0], .078, t, 7); }), shin: one(k => { k.rod([0, 0, 0], [0, -.4, 0], .062, t, 7); k.box(.1, .1, .27, 0, -.47, -.05, '#1d1b19'); }), arm: one(k => { k.rod([0, 0, 0], [0, -.28, 0], .055, s, 7); }), fore: one(k => { k.rod([0, 0, 0], [0, -.28, 0], .046, s, 7); k.ball(.052, 0, -.3, 0, '#2b2b28'); }) }; })();
// Poses: [left shoulder forward, left shoulder out, left elbow, right shoulder forward, right shoulder out, right elbow, crouch]
const POSE = { idle: [.05, .12, .2, .05, .12, .2, 0], work: [.7, .1, .8, .7, .1, .8, 0], kneel: [.8, .1, .6, .8, .1, .6, 1], salute: [.05, .1, .1, 1.0, .75, 2.25, 0], point: [.05, .1, .1, 1.55, .05, 0, 0], launch: [.2, .1, .5, 1.6, .1, 0, 1], up: [.05, .1, .1, 0, 2.9, .1, 0], cross: [2.6, -.35, .3, 2.6, -.35, .3, 0], hold: [0, 1.5, 0, 0, 1.5, 0, 0], come: [1.9, .35, 1.1, 1.9, .35, 1.1, 0] };
export class Actor {
  constructor(shirt, trouser = 'navy') {
    const P = parts(shirt, trouser), m = propMat(), mesh = (g, up, x, y) => { const e = new T.Mesh(g, m); e.castShadow = true; e.position.set(x, y, 0); up.add(e); return e; }; this.root = new T.Group(); this.top = new T.Group(); this.root.add(this.top); mesh(P.body, this.top, 0, 0);
    this.leg = [-1, 1].map(s => { const a = mesh(P.leg, this.top, s * .1, .92); return [a, mesh(P.shin, a, 0, -.45)]; }); this.arm = [-1, 1].map(s => { const a = mesh(P.arm, this.top, s * .235, 1.42); a.rotation.order = 'ZXY'; return [a, mesh(P.fore, a, 0, -.28)]; });
    this.x = this.z = 0; this.y = 0; this.h = 0; this.to = null; this.pose = 'idle'; this.now = [...POSE.idle]; this.t = Math.random() * 9; this.walk = 0; this.v = 1.7;
  }
  at(x, z, h = this.h, y = this.y) { this.x = x; this.z = z; this.h = h; this.y = y; this.to = null; return this; }
  go(x, z, h, pose = 'idle', v = 1.8) { this.to = [x, z, h]; this.next = pose; this.v = v; return this; }
  get here() { return !this.to; }
  // ground(x, z): the height under the feet
  step(dt, ground) {
    this.t += dt; let v = 0; if (this.to) { const dx = this.to[0] - this.x, dz = this.to[1] - this.z, d = Math.hypot(dx, dz); if (d < Math.max(.12, this.v * dt)) { this.x = this.to[0]; this.z = this.to[1]; if (this.to[2] !== undefined) this.h = this.to[2]; this.to = null; this.pose = this.next; } else { const want = Math.atan2(dx, -dz), e = Math.atan2(Math.sin(want - this.h), Math.cos(want - this.h)); this.h += clamp(e, -5 * dt, 5 * dt); v = this.v * clamp(1.3 - Math.abs(e), .1, 1); this.x += dx / d * v * dt; this.z += dz / d * v * dt; } }
    this.walk += (Math.min(1, v / 1.5) - this.walk) * Math.min(1, dt * 6); if (ground) this.y = ground(this.x, this.z); this.pace = (this.pace || 0) + v * dt * 4.1;
    const P = POSE[this.to ? 'idle' : this.pose] || POSE.idle, N = this.now, k = Math.min(1, dt * 6); for (let i = 0; i < 7; i++) N[i] += (P[i] - N[i]) * k; const s = Math.sin(this.pace) * .62 * this.walk, w = this.pose === 'work' && !this.to ? Math.sin(this.t * 3.1) * .18 : this.pose === 'come' && !this.to ? Math.sin(this.t * 5) * .4 : 0, c = N[6];
    this.root.position.set(this.x, this.y - c * .42, this.z); this.root.rotation.y = -this.h; const [A, B] = this.arm, [L, R] = this.leg;
    A[0].rotation.set(N[0] - s * .8 + w, 0, -N[1]); A[1].rotation.x = N[2] + this.walk * .4 + (this.pose === 'come' ? w : 0); B[0].rotation.set(N[3] + s * .8 - w, 0, N[4]); B[1].rotation.x = N[5] + this.walk * .4 + (this.pose === 'come' ? w : 0);
    L[0].rotation.x = s + c * 1.5; L[1].rotation.x = -Math.max(0, -Math.cos(this.pace)) * .9 * this.walk - c * 1.5; R[0].rotation.x = -s - c * .1; R[1].rotation.x = -Math.max(0, Math.cos(this.pace)) * .9 * this.walk - c * 1.45; this.top.rotation.x = -.04 * this.walk;
  }
}
