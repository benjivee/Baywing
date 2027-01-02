// The damage model: what every part of an aircraft is worth, what happens inside it when it is hit, and what that does to the flight.
// contact.js breaks things off, physics.js flies with what is left, scars.js draws it. Nothing in here draws, so it runs in tests too.
//
// Parts and their condition live in f.body.hp (1 whole, 0 gone): wL0 wL1 wL2 are the left wing from the root out, wR0.. the right one,
// then ailL flapL elevL stabL (and R), rud, fin, nose (with the cockpit), fuse, tail (the rear fuselage), tankL tankC tankR and elec.
// Engines, propellers and landing gear legs have their own lists: f.body.eng, f.body.prop and f.contacts, called eng0, prop0 and gear0 here.
// f.body.sys holds the systems: hydraulics, fires, leaks, jammed controls.
import { breakWing, breakTail, breakEngine, breakProp, breakLeg, rotorName } from './contact.js';
import { lookOf } from './looks.js';
import { engineSet } from './engines.js';
import { shapeOf } from './shapes.js';
import { specOf } from './specs.js';
import { having, pick as pickNew } from './fleet/all.js';
const KT = .514444, G = 9.80665, clamp = (x, a, b) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0];
export const SIDES = ['L', 'R'], SEG = [0, .4, .72, 1];

// ---- What each aircraft is made of ----
// tough: how much its structure takes, against others of its weight. rest: share of the strength that is left when a part is shot through.
// seal: how well its tanks close a hole. burn: how eagerly it burns. eng: how much the engines take. hyd: separate hydraulic systems.
// bottles: fire extinguisher shots per engine. ctl: 'cable' the pilot's own strength, 'boost' hydraulic, 'fbw' hydraulic and electric. back: control left without hydraulics
const TYPE = {
  ga: { tough: .95, rest: .2, seal: 0, burn: .9, eng: 1, hyd: 0, bottles: 0, ctl: 'cable', back: 1 },
  his: { tough: 1.15, rest: .24, seal: .7, burn: 1.1, eng: 1, hyd: 1, bottles: 0, ctl: 'cable', back: 1 },
  heavy: { tough: 1.35, rest: .34, seal: .7, burn: 1, eng: 1, hyd: 1, bottles: 1, ctl: 'cable', back: 1 },
  biz: { tough: 1, rest: .28, seal: 0, burn: .8, eng: 1, hyd: 2, bottles: 2, ctl: 'boost', back: .5 },
  air: { tough: 1.1, rest: .36, seal: 0, burn: .65, eng: 1.1, hyd: 3, bottles: 2, ctl: 'boost', back: .3 },
  crg: { tough: 1.3, rest: .38, seal: .4, burn: .6, eng: 1.15, hyd: 3, bottles: 2, ctl: 'boost', back: .4 },
  fgt: { tough: 1, rest: .26, seal: .5, burn: .85, eng: 1, hyd: 2, bottles: 0, ctl: 'boost', back: .12 },
  bmb: { tough: 1.1, rest: .32, seal: .5, burn: .7, eng: 1.05, hyd: 3, bottles: 1, ctl: 'boost', back: .3 },
  exp: { tough: .85, rest: .22, seal: 0, burn: 1.1, eng: .9, hyd: 2, bottles: 1, ctl: 'boost', back: .2 },
};
// What sets single aircraft apart. From their design history, turned into numbers by judgement: there are no published figures for this.
const OWN = {
  a10: { tough: 1.75, rest: .46, seal: .95, burn: .4, eng: 1.5, bottles: 1, back: .55, nose: 3.2 }, su25: { tough: 1.65, rest: .44, seal: .95, burn: .45, eng: 1.4, bottles: 1, back: .5, nose: 3 },
  b17: { tough: 1.5, rest: .42, eng: 1.35 }, lanc: { tough: 1.15, burn: 1.25 }, moss: { tough: .95, burn: 1.25, bottles: 1 }, dc3: { tough: 1.15, seal: 0, rest: .38, eng: 1.3 },
  a6m: { tough: .8, rest: .17, seal: 0, burn: 2.4, eng: 1.2 }, fw190: { tough: 1.25, rest: .28, eng: 1.45, ctl: 'cable', elecCtl: 1 }, p51: { rest: .25 }, spit: { rest: .22 }, bf109: { tough: 1.1, rest: .22 }, hurri: { tough: 1.2, rest: .28, burn: 1.35 }, a1: { tough: 1.4, rest: .34, seal: .8, eng: 1.45, bottles: 1, ctl: 'cable', back: 1 },
  f16: { hyd: 2, back: 0 }, m2000: { back: 0 }, gripen: { back: .1 }, f35: { tough: .95, burn: 1 }, f22: { tough: 1.05 }, f15: { tough: 1.2, rest: .4 }, f18: { tough: 1.1 }, f14: { tough: 1.15 }, mig29: { tough: 1.05 }, su35: { tough: 1.15, hyd: 2 }, su57: { tough: 1.05 }, mig31: { tough: 1.05, rest: .3 }, av8b: { burn: 1.1, eng: .95 }, tor: { bottles: 1 }, f111: { bottles: 1 },
  b52: { rest: .4, hyd: 4, ctl: 'boost', back: .5 }, b2: { rest: .4, hyd: 4 }, b21: { rest: .4, hyd: 4 }, sr71: { tough: .75, rest: .2, burn: .35, bottles: 0, hyd: 4, back: 0 }, u2: { tough: .55, rest: .12, burn: .8, hyd: 1, ctl: 'cable', back: 1 },
  b738: { back: .55, hyd: 3 }, b38m: { back: .55 }, p8: { back: .55 }, b744: { hyd: 4 }, b748: { hyd: 4 }, a388: { hyd: 2, back: .5 }, a359: { hyd: 2, back: .5 }, a35k: { hyd: 2, back: .5 }, conc: { rest: .26, burn: 1.05 }, c5: { hyd: 4 }, c17: { hyd: 4 }, c130: { tough: 1.45 }, c23: { hyd: 1, ctl: 'cable', back: 1 }, a225: { hyd: 4 }, a124: { hyd: 4 }, e2: { hyd: 2 }, cl415: { hyd: 2 },
  x1: { burn: 1.5, hyd: 1, ctl: 'cable', back: 1 }, x15: { burn: 1.6, bottles: 0 }, x43: { tough: .6, hyd: 0, ctl: 'cable', back: 1 }, prot: { tough: .8, rest: .18, hyd: 1, ctl: 'cable', back: 1 }, joby: { hyd: 0, seal: 1, burn: .8, ctl: 'cable', back: 1, bottles: 0 }, x47b: { hyd: 1 }, x37b: { hyd: 0, ctl: 'cable', back: 1 }, do31: { hyd: 2, burn: 1.2 },
  ...pickNew('dm'),
};
const RADIAL = new Set(['dhc2', 'a1', 'a6m', 'fw190', 'dc3', 'b17', ...having('rad')]), WATER = new Set(['spit', 'p51', 'bf109', 'hurri', 'lanc', 'moss', ...having('wat')]);
// Damage each part takes, in the same points as the guns in arms.js, for an airframe of five tonnes
const CAP = { w0: 74, w1: 52, w2: 32, ail: 15, flap: 20, elev: 15, stab: 32, rud: 15, fin: 34, nose: 46, fuse: 104, tail: 60, eng: 50, prop: 26, tank: 30, elec: 15, gear: 30 };

// Everything about one type, worked out once: where its parts are, how much they take, and what it has at all
export function modelOf(s) {
  if (s.dm) return s.dm; const w = lookOf(s), X = w.geo ? shapeOf(w) : {}, r = w.row || {}, q = w.geo, cg = -q.z0, hb = s.b / 2, prop = s.eng.type === 'prop', old = s.kind === 'fighter' && prop || r.c === 'his', cat = s.kind === 'light' && r.c !== 'exp' && prop ? 'ga' : r.c === 'his' ? s.kind === 'airliner' ? 'heavy' : 'his' : r.c === 'spc' ? s.kind === 'airliner' ? 'crg' : s.kind === 'light' ? 'biz' : 'fgt' : r.c;
  const M = { cat, ...(TYPE[cat] || TYPE.air), ...OWN[s.id] }; if (s.law === 'fbw' && M.ctl !== 'cable') M.ctl = 'fbw'; if ((s.eng.electric || r.electric)) M.electric = 1;
  M.cool = (s.eng.electric || r.electric) ? 'electric' : s.eng.type === 'rocket' || s.eng.type === 'scram' ? 'rocket' : WATER.has(s.id) ? 'liquid' : prop && !s.eng.turbine ? 'air' : 'turbine'; M.radial = RADIAL.has(s.id); if (s.gear.none) M.gear = 0;
  // Wing outline: [x, y, leading edge z, chord]
  const st = r.W ? r.W.map(([x, z, c]) => [x, q.yw, z, c]) : (Array.isArray(X.wing) ? X.wing : X.swing?.S || []).map(([x, y, m, c]) => [x, y, m - cg, c]);
  if (st.length < 2) for (const t of [0, 1]) st.push([hb * t, q.yw + Math.tan((q.di || 0) * Math.PI / 180) * hb * t, q.zr + hb * t * q.tanS, q.cr0 * lerp(1, q.tr, t)]);
  M.wing = st; M.front = s.eye ? clamp((s.eye[2] - q.z0) / s.L + .07, .2, .55) : .22; M.at = {}; M.has = new Set(['nose', 'fuse', 'tail', 'elec', 'tankC']); const at = M.at, wingAt = x => { let i = 1; while (i < st.length - 1 && x > st[i][0]) i++; const a = st[i - 1], b = st[i], t = clamp((x - a[0]) / Math.max(.01, b[0] - a[0]), 0, 1); return [lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)]; }; M.wingAt = wingAt;
  const on = (id, x, f) => { const [y, z, c] = wingAt(x); at[id] = [x, y, z + c * f]; M.has.add(id); };
  // Tail surfaces: flat ones and upright ones, the last pair on the body counts
  let flat = null, up = null, fore = null; for (const t of X.tail || []) { const S = t.S, a = S[0], b = S[S.length - 1], dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]), z = (a[2] + b[2]) / 2 + (a[3] + b[3]) / 4 - cg; if (dy > dx && t.k) { if (!up) up = t; } else if (dx >= dy && t.k) { if (z < 0) fore ||= t; else flat = t; } }
  M.canard = !flat && !!fore; const H = flat || fore, mid = (t, k, f) => { const a = t.S[0], b = t.S[t.S.length - 1]; return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k) - cg + lerp(a[3], b[3], k) * f]; }; M.flat = H?.S.map(([x, y, m, c]) => [x, y, m - cg, c]); M.up = up?.S.map(([x, y, m, c]) => [x, y, m - cg, c]); M.twin = !!up && Math.abs(up.S[0][0]) > .3; M.vee = !up && !!H;
  M.elevon = !H || M.canard; M.slab = H?.k === 'stab';
  const deck = X.body?.length ? X.body.map(([m, y, hw, hh]) => [m - cg, y, hw, hh]) : null; M.body = deck || [[q.z0, 0, s.w * .1, s.h * .1], [q.z0 + s.L * .2, 0, s.w * .4, s.h * .4], [0, 0, s.w * .5, s.h * .5], [q.z1 - s.L * .1, 0, s.w * .35, s.h * .3], [q.z1, 0, s.w * .1, s.h * .1]];
  for (const [n, sd] of [['L', -1], ['R', 1]]) {
    for (let i = 0; i < 3; i++) on(`w${n}${i}`, Math.max(s.w * .55, hb * [.24, .56, .86][i]), .42); on('ail' + n, hb * .8, .88); if (s.flaps.length > 1) on('flap' + n, Math.max(s.w * .6, hb * .4), .9); on('tank' + n, Math.max(s.w * .55, hb * .28), .4);
    if (M.elevon) on('elev' + n, Math.max(s.w * .5, hb * .38), .93); if (H) { at['stab' + n] = mid(H, .5, .35); M.has.add('stab' + n); if (!M.elevon) { at['elev' + n] = mid(H, .5, .88); M.has.add('elev' + n); } }
    for (const k in at) if (k.endsWith(n) || k.slice(0, 2) === 'w' + n) at[k][0] = Math.abs(at[k][0]) * sd;
  }
  if (M.slab && !M.elevon) for (const n of SIDES) { M.has.delete('elev' + n); delete at['elev' + n]; } // the whole tailplane turns, so there is no separate elevator
  if (up) { at.fin = mid(up, .45, .4); at.rud = mid(up, .45, .9); M.has.add('fin'); M.has.add('rud'); }
  at.nose = [0, 0, s.eye ? Math.max(s.eye[2] + .2, q.z0 + s.L * .06) : q.z0 + s.L * .12]; at.fuse = [0, 0, q.z0 * .1]; at.tankC = [0, 0, q.z1 * .12]; at.tail = [0, s.h * .1, q.z1 * .72]; at.elec = [0, 0, q.z0 * .55];
  // Engines
  const E = r.E?.[0]; M.eng = s.eng.y.map((x, n) => { const ax = Math.abs(x), [y, z, c] = wingAt(ax), nz = X.noz?.find(k => Math.abs(Math.abs(k[0]) - ax) < .4) || X.noz?.[0];
    if (s.heli) { const o = X.lo?.find(o => o.air)?.L, h = s.heli.hub; return o ? [(s.eng.n > 2 && !x ? 0 : Math.sign(x)) * o[1][1], o[1][2], q.z0 + (o[1][0] + o[2][0]) / 2, o[1][3], (o[2][0] - o[1][0]) * 1.2] : [s.eng.n > 1 ? Math.sign(x) * s.w * .2 : 0, h[0] * .5, h[1] + s.L * .09, s.w * .2, s.L * .12]; } // beside or behind the mast
    if (E === 'set') { const e = engineSet(r)[n], len = e.len || 1.2; return [e.x, e.y, e.m + (e.p === -1 ? -len / 2 : len / 2) + q.z0, e.r || .4, len]; } if (E === 'pod' || E === 'pair') return [x, y - r.E[2] * 1.15, z - r.E[3] * .12, r.E[2], r.E[3]]; if (E === 'wprop') return [x, y, z - r.E[3] * .1, r.E[2], r.E[3]]; if (E === 'over') return [x, s.h * .5, z + c, .5, 2.4]; if (E === 'top') return [x, y + 1.1, z + c * .3, r.E[2], r.E[3]]; if (E === 'under') return [x, y - 1, z + c * .45, .9, 6]; if (E === 'hog') return [x, s.h * .55, q.z1 * .35, .65, 3]; if (E === 'box' || E === 'box6') return [x, -s.h * .45, q.z1 * .35, .7, s.L * .14]; if (E === 'tilt') return [x, y, z + c * .4, .6, 3.4]; if (E === 'joby') return [x, y, z, .3, 1]; if (E === 'do31') return [x, y - .5, z + c * .3, .6, 3.4];
    if (nz) return [x, nz[1], nz[2] + nz[4] - cg - s.L * .13, nz[3] * 1.05, s.L * .24]; if (prop) return [x, 0, q.z0 + s.L * .09, s.w * .45, s.L * .15]; if (s.kind === 'airliner' && !/bwb|sst/.test(r.body || '')) return [x, s.h * .28, q.z1 * .42, Math.max(.4, s.w * .22), s.L * .12]; return [x, 0, q.z1 * (r.body === 'bwb' ? .1 : .7), s.w * .3, s.L * .2]; });
  M.eng.forEach((e, n) => { at['eng' + n] = e.slice(0, 3); M.has.add('eng' + n); if (prop && !s.heli) { at['prop' + n] = [e[0], e[1], ax0(e, q, s)]; M.has.add('prop' + n); } }); function ax0(e, q_, s_) { return s_.eng.n === 1 ? q_.z0 + .15 : e[2] - e[4] * .5; }
  if (s.heli) { const H = s.heli; at.prop0 = [0, ...H.hub]; at.prop1 = H.hub2 ? [0, ...H.hub2] : H.tr.slice(0, 3); M.has.add('prop0').add('prop1'); for (const k of ['ailL', 'ailR', 'flapL', 'flapR', 'elevL', 'elevR']) M.has.delete(k); }
  M.pod = !s.heli && /^(pod|pair|over|wprop|top|hog|tilt|joby)$/.test(E || '') || s.kind === 'airliner' && !prop && !/bwb|sst/.test(r.body || ''); M.onWing = /^(pod|pair|over|wprop|top|under|tilt|mid)$/.test(E || '');
  s.legs?.forEach(L => { at['gear' + L.n] = [L.x, L.y * .6, L.z]; M.has.add('gear' + L.n); });
  // How much each part takes: heavier aircraft are built of thicker metal
  const m = s.mass.empty, k = (Math.min(m, 15000) / 5000) ** .55 * Math.max(1, m / 15000) ** .28 * M.tough, own = M.nose || 1; M.cap = {}; for (const id of M.has) { const b = id.replace(/^w[LR]/, 'w').replace(/[LR]$/, '').replace(/(eng|prop|gear)\d+$/, '$1').replace('tankC', 'tank'); M.cap[id] = CAP[b] * k * (b === 'eng' || b === 'prop' ? M.eng.k || 1 : 1) * (b === 'nose' ? own / M.tough ** (own > 1 ? 1 : 0) : 1) * (/^(tank|elec)/.test(id) ? .55 + .45 / k : 1); }
  const TK = { ...TYPE[cat], ...OWN[s.id] }.eng ?? 1; for (const id in M.cap) if (id.startsWith('eng')) M.cap[id] *= TK * (s.eng.n > 2 ? .8 : 1) * (M.radial ? 1.1 : 1);
  // Fuel: share of the total in the left wing, the body and the right wing
  const wingFuel = s.kind === 'fighter' && !prop ? .25 : /^(spit|bf109|fw190|x1|x15)$/.test(s.id) ? .04 : cat === 'air' || cat === 'biz' || cat === 'crg' ? .4 : .38; M.tank = [wingFuel, 1 - 2 * wingFuel, wingFuel]; M.arm = hb * .3;
  // Heavier, slower aircraft pull fewer g, so the same loss of strength shows sooner. Limits come from the type's own figures.
  M.gUlt = s.gUlt || 1.5 * (s.limits.nz[1] || 2.5); M.big = clamp(s.mass.empty / 9000, .5, 6); M.year = specOf(s.id)?.year || 1970; return s.dm = M;
}

// ---- Fresh state ----
const HP = ['wL0', 'wL1', 'wL2', 'wR0', 'wR1', 'wR2', 'ailL', 'ailR', 'flapL', 'flapR', 'elevL', 'elevR', 'stabL', 'stabR', 'rud', 'tankL', 'tankC', 'tankR', 'elec'];
export const freshHp = () => Object.fromEntries(HP.map(k => [k, 1]));
export const freshSys = () => ({ on: false, hyd: 1, hydN: 0, hydLeak: 0, out: 0, jam: { a: null, e: null, r: null }, cut: { a: 1, e: 1, r: 1 }, leak: { L: 0, C: 0, R: 0 }, fire: { L: 0, C: 0, R: 0, E: 0 }, lost: { L: 0, R: 0 }, pilot: 1, over: {}, stress: 0, strain: {}, gearJam: false, flapJam: false, gearT: 0, jolt: 0, told: {}, by: null });
export function freshEngines(f) { const M = modelOf(f.s); for (const e of f.eng) Object.assign(e, { pw: 1, temp: .3, oil: 1, oilLeak: 0, press: 1, cool: 1, coolLeak: 0, fire: 0, vib: 0, shots: M.bottles, noise: 0 }); }

// ---- Names ----
const PART = { ail: 'aileron', flap: 'flap', elev: 'elevator', stab: 'tailplane', tank: 'wing tank' }, cap1 = t => t[0].toUpperCase() + t.slice(1), sideWord = c => c === 'L' ? 'left' : 'right';
export const engineName = (s, n) => s.eng.n === 1 ? 'engine' : s.eng.n === 2 ? `${s.eng.y[n] < 0 ? 'left' : 'right'} engine` : `engine ${n + 1}`;
const legName = (s, n) => n === 0 ? s.gear.nose[1] > 0 ? 'tailwheel' : 'nose gear' : s.gear.mains.length === 2 && Math.abs(s.gear.mains[0][0]) > .3 ? `${s.gear.mains[n - 1][0] < 0 ? 'left' : 'right'} main gear` : `main gear ${n}`;
export function nameOf(s, id) {
  if (/^w[LR]\d/.test(id)) return `${sideWord(id[1])} wing ${['root', 'middle', 'tip'][id[2]]}`; if (id.startsWith('eng')) return engineName(s, +id.slice(3)); if (id.startsWith('prop')) return s.heli ? rotorName(s, +id.slice(4)).toLowerCase() : s.eng.n === 1 ? 'propeller' : s.eng.n === 2 ? `${s.eng.y[+id.slice(4)] < 0 ? 'left' : 'right'} propeller` : `propeller ${+id.slice(4) + 1}`; if (id.startsWith('gear')) return legName(s, +id.slice(4));
  if (id === 'tankC') return 'fuselage tank'; if (id === 'rud') return 'rudder'; if (id === 'fin') return 'fin'; if (id === 'nose') return 'cockpit'; if (id === 'fuse') return 'fuselage'; if (id === 'tail') return 'rear fuselage'; if (id === 'elec') return 'electrics'; const M = s.dm; if (/^elev/.test(id) && M?.elevon) return `${sideWord(id[4])} elevon`; if (/^stab/.test(id) && M?.canard) return `${sideWord(id[4])} foreplane`; return `${sideWord(id[id.length - 1])} ${PART[id.slice(0, -1)]}`;
}
// Condition of a part, 1 whole to 0 gone
export function hpOf(f, id) { const B = f.body; if (id.startsWith('eng')) return B.lost.has(id) ? 0 : B.eng[+id.slice(3)]; if (id.startsWith('prop')) return B.prop[+id.slice(4)]; if (id.startsWith('gear')) { const c = f.contacts[+id.slice(4)]; return c.gone ? 0 : c.hp * (c.flat ? .7 : 1); } return B.hp[id]; }
const note = (f, t) => { if (!f.body.log.includes(t)) f.body.log.push(t); };
const tell = (f, t, warn = true, extra) => f.events.push({ sys: t, warn, ...extra });
const once = (f, key, t, warn) => { const S = f.body.sys; if (S.told[key]) return; S.told[key] = 1; tell(f, t, warn); };

// ---- Losing parts ----
// A moving surface or a tail surface comes off
export function loseSurface(f, id, quiet) {
  const B = f.body, M = modelOf(f.s); if (B.lost.has(id) || !M.has.has(id)) return; B.lost.add(id); B.hp[id] = 0; B.v++; const n = id[id.length - 1]; if (id.startsWith('stab') && !M.elevon) { B.hp['elev' + n] = 0; B.lost.add('elev' + n); } if (id === 'fin') { B.hp.rud = 0; B.lost.add('rud'); f.s.body.forEach((p, i) => { if (p.part === 'fin') B.pts[i].gone = true; }); }
  const name = cap1(nameOf(f.s, id)), [x, y, z] = M.at[id]; note(f, `${name} torn off`); f.events.push(id === 'fin' ? { broke: 'fin', name, x, y, z, gs: f.gs, quiet } : { broke: 'surf', id, name, x, y, z, gs: f.gs, quiet });
}
// Whatever sits on the part of a wing that is gone goes with it. Called by breakWing.
export function cascade(f, w, at) {
  const B = f.body, n = SIDES[w], h = B.hp; for (let i = 0; i < 3; i++) if (at <= SEG[i] + .06) h[`w${n}${i}`] = 0; else if (at < SEG[i + 1]) h[`w${n}${i}`] = Math.min(h[`w${n}${i}`], .5);
  if (at < .68) { h['ail' + n] = 0; B.lost.add('ail' + n); } if (at < .3) { h['flap' + n] = 0; B.lost.add('flap' + n); if (modelOf(f.s).elevon) { h['elev' + n] = 0; B.lost.add('elev' + n); } } if (at < .45) { h['tank' + n] = Math.min(h['tank' + n], .1); if (f.fuel > 0) B.sys.leak[n] = 1; } B.sys.on = true;
}
export function cascadeTail(f) { const h = f.body.hp, L = f.body.lost, M = modelOf(f.s); if (!M.canard) for (const n of SIDES) { h['stab' + n] = 0; L.add('stab' + n); if (!M.elevon) { h['elev' + n] = 0; L.add('elev' + n); } } h.rud = 0; L.add('rud'); f.body.sys.on = true; }

// Takes d points of damage off a part. Returns false when there was nothing left to hit.
export function lower(f, id, d) {
  const B = f.body, S = B.sys, M = modelOf(f.s); if (!(d > 0) || !M.has.has(id) || B.lost.has(id)) return false; S.on = true; const k = d / M.cap[id], was = hpOf(f, id), now = Math.max(0, was - k); B.dirty = true;
  if (id.startsWith('eng')) { const n = +id.slice(3); B.eng[n] = now; if (now <= 0 && was > 0) { breakEngine(f, n, false); f.eng[n].hot = 1; } }
  else if (id.startsWith('prop')) { const n = +id.slice(4); if (!B.prop[n]) return false; B.prop[n] = Math.max(.001, now); if (now <= 0) breakProp(f, n); }
  else if (id.startsWith('gear')) { const n = +id.slice(4), c = f.contacts[n]; if (c.gone) return false; c.hp = now; if (now <= 0) breakLeg(f, n, 'shot'); else if (f.gearPos < .9 && now < .5 && !S.gearJam && !f.s.gear.fixed && Math.random() < .5) S.gearJam = true; }
  else B.hp[id] = now;
  if (was >= .55 && now < .55 && !/^(eng|tank|elec)/.test(id) && now > 0) note(f, `${cap1(nameOf(f.s, id))} damaged`);
  if (now <= 0) { S.over[id] = (S.over[id] || 0) + Math.max(0, k - was); const o = S.over[id];
    if (/^(ail|flap|elev|rud)/.test(id)) loseSurface(f, id); else if (/^(stab|fin)/.test(id)) { if (o > .12) loseSurface(f, id); } else if (/^w[LR]/.test(id)) { if (o > .3) snapWing(f, id); } else if (id === 'tail') { if (o > .25) breakTail(f); }
    else if (id === 'nose' && !f.crashed) { S.pilot = 0; note(f, 'Cockpit destroyed'); f.crash(M.cat === 'air' || M.cat === 'crg' ? 'The cockpit was destroyed.' : 'The cockpit was hit and nobody was left to fly the aircraft.'); }
    else if (id === 'fuse' && o > .2) breakUp(f, 'The fuselage could take no more and broke apart.'); }
  return true;
}
function snapWing(f, id) { const i = +id[2], q = id[1] === 'L' ? -1 : 1; breakWing(f, q, [rnd(.16, .32), rnd(.43, .58), rnd(.74, .84)][i]); }
export function breakUp(f, why) { note(f, 'Fuselage destroyed'); f.body.hp.fuse = 0; breakTail(f); if (!f.crashed) f.crash(why); }

// ---- Being hit ----
// Which part is at this point of the airframe? x right, y up, z aft, in metres
export function partAt(s, x, y, z) {
  const M = modelOf(s), ax = Math.abs(x), n = x < 0 ? 'L' : 'R', q = lookOf(s).geo, k = (z - q.z0) / (q.z1 - q.z0);
  if (s.heli) { const H = s.heli; for (const [i, [X, Y, Z], R, h] of [[0, M.at.prop0, H.R, .3], [1, M.at.prop1, H.hub2 ? H.R : H.tr[3], H.hub2 ? .3 : .25]]) { const side = i && !H.hub2, d = side ? Math.hypot(y - Y, z - Z) : Math.hypot(x - X, z - Z), off = side ? Math.abs(x - X) : Math.abs(y - Y); if (d < R && off < h && (d < R * .12 || Math.random() < .25)) return 'prop' + i; } }
  for (let i = 0; i < M.eng.length; i++) { const e = M.eng[i], r = e[3] * 1.15 + .15; if (Math.abs(x - e[0]) < r && Math.abs(y - e[1]) < r * 1.05 && Math.abs(z - e[2]) < e[4] * .55) { if (s.eng.type === 'prop' && z < e[2] - e[4] * .42 && M.has.has('prop' + i)) return 'prop' + i; return M.pod || s.eng.type === 'prop' || Math.random() < .75 ? 'eng' + i : 'fuse'; } }
  if (M.up) { const a = M.up[0], b = M.up[M.up.length - 1], t = clamp((y - a[1]) / Math.max(.2, b[1] - a[1]), 0, 1), le = lerp(a[2], b[2], t), c = lerp(a[3], b[3], t); if (y > a[1] + .25 && y > s.h * .32 && z > le - .5 && z < le + c + .6 && Math.abs(ax - lerp(Math.abs(a[0]), Math.abs(b[0]), t)) < Math.max(.5, s.w * .2)) return z > le + c * .72 ? 'rud' : 'fin'; }
  if (M.flat) { const a = M.flat[0], b = M.flat[M.flat.length - 1], t = clamp((ax - a[0]) / Math.max(.2, b[0] - a[0]), 0, 1), le = lerp(a[2], b[2], t), c = lerp(a[3], b[3], t); if (ax > Math.max(.3, s.w * (M.canard ? .5 : .2)) && z > le - .5 && z < le + c + .5) return !M.elevon && !M.slab && z > le + c * .68 ? 'elev' + n : 'stab' + n; }
  if (ax > s.w * .52) { const [, le, c] = M.wingAt(ax), t = ax / (s.b / 2), u = (z - le) / c; if (k > .8 && M.flat && u > 1.3) return 'tail'; if (u > .7) { if (t > .62) return 'ail' + n; if (M.has.has('flap' + n) && t < .62) return 'flap' + n; if (M.elevon) return 'elev' + n; } return `w${n}${t < SEG[1] ? 0 : t < SEG[2] ? 1 : 2}`; }
  return k < M.front ? 'nose' : k > .74 ? 'tail' : 'fuse';
}
// One hit on a part: the skin takes most of it, and what lies behind takes some. d: damage points. o.fire: how likely it lights fuel, 1 for normal ammunition
export function strike(f, id, d, o = {}) {
  const s = f.s, M = modelOf(s), S = f.body.sys, L = f.body.lost, hot = o.fire ?? 1; if (!M.has.has(id) || L.has(id)) { const n = id[id.length - 1]; id = /^(ail|flap)/.test(id) ? `w${n}${id[0] === 'a' ? 2 : 1}` : /^(elev|stab|rud|fin)/.test(id) ? 'tail' : 'fuse'; if (L.has(id === 'tail' ? 'tail' : '')) id = 'fuse'; } S.on = true;
  if (/^w[LR]/.test(id)) while (+id[2] > 0 && f.body.cut[id[1] === 'L' ? 0 : 1] <= SEG[+id[2]] + .02) id = id.slice(0, 2) + (+id[2] - 1);
  const k = d / M.cap[id], p = q => Math.random() < q * clamp(k * 5, .25, 1.6); if (!lower(f, id, d * (o.skin ?? 1)) && !/^(eng|gear)/.test(id)) return id;
  if (/^w[LR]/.test(id)) { const n = id[1], i = +id[2]; if (i < 2 && p(M.tank[0] > .1 ? .3 : .04)) hitTank(f, n, d * .8, hot); if (p(.09)) lower(f, (i === 2 ? 'ail' : 'flap') + n, d * .5); if (p(.05)) cutControl(f, 'a'); if (i === 0) for (const g of s.legs || []) if (g.main && Math.sign(g.x) === (n === 'L' ? -1 : 1) && p(.1)) lower(f, 'gear' + g.n, d * .5); if (p(.05)) hitHyd(f, d); }
  else if (/^(ail|flap)/.test(id)) { if (p(.12)) cutControl(f, id[0] === 'a' ? 'a' : null); if (id[0] === 'f' && p(.06)) S.flapJam = true; }
  else if (/^(stab|elev)/.test(id)) { if (p(.1)) cutControl(f, 'e'); } else if (/^(rud|fin)/.test(id)) { if (p(.1)) cutControl(f, 'r'); }
  else if (id === 'tail') { if (p(.16)) cutControl(f, pick(['e', 'e', 'r'])); if (p(.1)) hitHyd(f, d); if (p(.06)) hitElec(f, d * .7); }
  else if (id === 'fuse') { if (p(M.tank[1] > .3 ? .26 : .08)) hitTank(f, 'C', d * .8, hot); if (p(.12)) hitHyd(f, d); if (p(.1)) hitElec(f, d * .7); if (p(.06)) cutControl(f, pick(['a', 'e', 'r'])); for (const g of s.legs || []) if (!g.main && p(.06) || g.main && Math.abs(g.x) < s.w && p(.05)) lower(f, 'gear' + g.n, d * .5); }
  else if (id === 'nose') { if (p(.16)) hitElec(f, d * .7); if (M.cat !== 'x' && p(.14) && !s.uav) { S.pilot = Math.max(.25, S.pilot - rnd(.15, .35)); if (!S.told.pilot) { S.told.pilot = 1; tell(f, 'You are wounded: the controls feel heavier'); } } }
  else if (id.startsWith('eng')) hitEngine(f, +id.slice(3), d, hot); else if (id.startsWith('gear')) { if (p(.35)) f.contacts[+id.slice(4)].flat = true; }
  return id;
}
export function hitTank(f, n, d, hot = 1) { const M = modelOf(f.s), S = f.body.sys, id = 'tank' + n; if (f.fuel <= 0 || M.electric && n !== 'C') return; lower(f, id, d); const h = f.body.hp[id]; S.leak[n] = Math.max(S.leak[n], clamp(1.1 - h, .12, 1)); if (Math.random() < hot * M.burn * (.05 + .16 * (1 - h)) * clamp(d / 14, .3, 2.2)) ignite(f, n); }
function hitHyd(f, d) { const M = modelOf(f.s), S = f.body.sys; if (!M.hyd) return; S.hydLeak = Math.min(1, S.hydLeak + .25 + d / 90); }
function hitElec(f, d) { const S = f.body.sys, was = f.body.hp.elec; lower(f, 'elec', d); const h = f.body.hp.elec; if (h > 0 && h < .75 && S.out <= 0 && Math.random() < .7) { S.out = rnd(6, 16); tell(f, 'Electrical failure: the backup is trying to reconnect'); } if (h <= 0 && was > 0) { note(f, 'Electrics destroyed'); tell(f, 'Electrical system destroyed'); if (Math.random() < .3 * modelOf(f.s).burn) ignite(f, 'E'); } }
// The run from the stick to a surface: cut for good, or jammed until it works free
export function cutControl(f, ax, how) { const S = f.body.sys, M = modelOf(f.s), w = { a: 'Ailerons', e: M.elevon ? 'Elevons' : 'Elevators', r: 'Rudder' }; if (!ax || !w[ax] || ax === 'r' && !M.has.has('rud')) return; S.on = true; how ??= Math.random() < .55 ? 'jam' : 'cut';
  if (how === 'jam') { if (S.jam[ax] !== null) return; S.jam[ax] = { v: clamp(f.surf[ax] + rnd(-.12, .12), -.5, .5), t: Math.random() < .7 ? rnd(7, 18) : 1e9 }; tell(f, `${w[ax]} jammed`); } else { const was = S.cut[ax]; S.cut[ax] = Math.max(0, was - rnd(.3, .6)); if (S.cut[ax] < .12) S.cut[ax] = 0; tell(f, S.cut[ax] ? `${w[ax]} control damaged` : `${w[ax]} control lost`); } }
function hitEngine(f, n, d, hot) {
  const M = modelOf(f.s), e = f.eng[n], k = clamp(d / M.cap['eng' + n], 0, 1); if (M.cool === 'electric') { if (Math.random() < k * .5) ignite(f, n); return; }
  if (M.cool === 'liquid' && Math.random() < .3 + k) e.coolLeak = Math.min(1, e.coolLeak + rnd(.2, .6)); if (M.cool !== 'rocket' && Math.random() < .2 + k * .9) e.oilLeak = Math.min(1, e.oilLeak + rnd(.15, .6)); if (Math.random() < hot * M.burn * (.03 + .5 * k * (1.3 - f.body.eng[n]))) ignite(f, n);
}
// Starts a fire. at: engine number, or L, C, R for a tank, E for the electrics
export function ignite(f, at, big = .3) { const S = f.body.sys, B = f.body; S.on = true; if (typeof at === 'number') { const e = f.eng[at]; if (e.fire > 0 || B.lost.has('eng' + at) || f.fuel <= 0 && !modelOf(f.s).electric) return; e.fire = big; tell(f, `${cap1(engineName(f.s, at))} is on fire`, true, { bell: 1 }); note(f, `${cap1(engineName(f.s, at))} fire`); return; } if (S.fire[at] > 0 || at !== 'E' && f.fuel <= 0) return; S.fire[at] = big; note(f, at === 'E' ? 'Electrical fire' : 'Fuel fire'); tell(f, at === 'E' ? 'Electrical fire' : `Fuel is burning in the ${at === 'C' ? 'fuselage' : sideWord(at) + ' wing'}`, true, { bell: 1 }); }
// Fires one extinguisher shot into every burning engine. Returns what to tell the player.
export function extinguish(f) {
  const M = modelOf(f.s), burning = f.eng.map((e, n) => n).filter(n => f.eng[n].fire > 0), tank = Object.values(f.body.sys.fire).some(v => v > 0); if (!burning.length) return tank ? 'The extinguishers only reach the engines. Cut the throttle and speed up, or land.' : 'No engine is on fire'; if (!M.bottles) return 'This aircraft has no engine extinguishers. Shut the engine down to starve the fire.';
  let used = 0, out = 0; for (const n of burning) { const e = f.eng[n]; if (e.shots <= 0) continue; e.shots--; used++; if (!e.broken) { e.fail = true; e.cut = true; } if (Math.random() < .85 - .45 * e.fire) { e.fire = 0; out++; } else e.fire *= .45; } return !used ? 'The extinguishers are empty' : out === burning.length ? `Fire out. ${f.s.eng.n > 1 ? 'The engine' : 'Your engine'} is shut down.` : 'The fire is smaller but still burning';
}
// Fragments of a warhead that went off at a point of the airframe's own axes. Nearer parts catch more of them.
export function shrapnel(f, x, y, z, d, n = 6) { const M = modelOf(f.s), L = [...M.has].filter(id => !f.body.lost.has(id) && !/^(tank|elec)/.test(id)), R = (Math.max(f.s.b, f.s.L) * .16) ** 2 + .5, out = [], w = L.map(id => { const a = M.at[id]; return 1 / ((a[0] - x) ** 2 + (a[1] - y) ** 2 + (a[2] - z) ** 2 + R) ** 1.5 * (/^(w|fuse|tail|nose|eng)/.test(id) ? 1.6 : .7); }), sum = w.reduce((a, b) => a + b, 0); for (let i = 0; i < n; i++) { let r = Math.random() * sum, j = 0; while (j < L.length - 1 && (r -= w[j]) > 0) j++; const id = L[j]; out.push(id); strike(f, id, d / n * rnd(.6, 1.4), { fire: 1.5 }); } return out; }
// A blow to the whole airframe, such as a hard landing: what is inside shakes loose. k: 0 to 1
export function jolt(f, k) { const S = f.body.sys; S.jolt += k; while (S.jolt > .35) { S.jolt -= .35; const M = modelOf(f.s), r = Math.random(); if (r < .22) hitHyd(f, 25); else if (r < .4) hitElec(f, M.cap.elec * .5); else if (r < .62) hitTank(f, pick(['L', 'C', 'R']), M.cap.tankC * .4, .8); else if (r < .8) lower(f, 'eng' + (Math.random() * f.eng.length | 0), M.cap.eng0 * .3); else cutControl(f, pick(['a', 'e', 'r'])); } }

// ---- What it does to the flight ----
const Y = [.11, .28, .44], CUT = [[0, .2], [.2, .36], [.36, .5]], NZ = { L: 0, R: 1 };
export function effects(f) {
  const o = f.fx ||= { d: [1, 1, 1, 1, 1, 1], ail: 1, elev: 1, stab: 1, stabRoll: 0, rud: 1, fin: 1, eng: 1, drag: 0, yaw: 0, flap: [1, 1], rate: 1, auth: 1, brake: 1, v: -1, n: 0 }, B = f.body; if (o.v === B.v && !B.dirty && ++o.n % 24 && o.of === B) return o; o.v = B.v; o.of = B; B.dirty = false;
  const d = f.dmg, h = B.hp, S = B.sys, M = modelOf(f.s), gone = B.lost.has('tail'); let drag = d?.drag ?? 0, yaw = 0;
  for (let n = 0; n < 6; n++) { const w = n < 3 ? 0 : 1, i = n % 3, q = w ? 1 : -1, c = clamp((B.cut[w] / 2 - CUT[i][0]) / (CUT[i][1] - CUT[i][0]), 0, 1), k = h[`w${SIDES[w]}${i}`], hurt = c * (1 - k); o.d[n] = c * (.48 + .52 * Math.pow(k, .8)) * (d ? w ? d.wr : d.wl : 1); const cd = hurt * .0042 + (c > 0 && c < 1 ? .006 : 0); drag += cd; yaw += q * Y[i] * cd; }
  const side = (id, w, a = .6, b = .3) => { const k = h[id]; return k <= 0 ? 0 : (.2 + .8 * k) * clamp((B.cut[w] - a) / b, 0, 1); }, AL = side('ailL', 0), AR = side('ailR', 1); o.ail = (AL + AR) / 2;
  const el = n => h['elev' + n] <= 0 ? 0 : (.2 + .8 * h['elev' + n]) * (M.elevon ? B.cut[NZ[n]] > .3 ? 1 : 0 : h['stab' + n] > 0 || !M.has.has('stab' + n) ? 1 : 0), sb = n => M.has.has('stab' + n) ? B.lost.has('stab' + n) ? 0 : .35 + .65 * h['stab' + n] : 1, tl = gone && !M.canard ? 0 : 1; o.stab = tl * (sb('L') + sb('R')) / 2 * (.5 + .5 * h.tail); o.stabRoll = tl * (sb('R') - sb('L')); // one half missing rolls the aircraft a little
  o.elev = (M.slab && !M.elevon ? (el('L') * sb('L') + el('R') * sb('R')) / 2 : (el('L') + el('R')) / 2) * (gone && !M.elevon ? 0 : .5 + .5 * h.tail) * (d?.tail ?? 1); o.fin = gone || B.lost.has('fin') ? M.has.has('fin') ? -.3 : 0 : .3 + .7 * h.fin; o.rud = M.has.has('rud') ? (h.rud <= 0 || gone ? 0 : .2 + .8 * h.rud) * (d?.tail ?? 1) : o.elev; if (M.elevon && M.canard) o.elev = o.elev * .7 + .3 * o.stab;
  o.flap[0] = h.flapL <= 0 ? 0 : .5 + .5 * h.flapL; o.flap[1] = h.flapR <= 0 ? 0 : .5 + .5 * h.flapR; o.eng = d?.eng ?? 1;
  drag += (1 - h.fuse) * .012 + (1 - h.nose) * .006 + (1 - h.tail) * .006 + (2 - B.cut[0] - B.cut[1]) * .015 + (gone ? .02 : 0) + (1 - h.fin) * .002 + (2 - sb('L') - sb('R')) * .002; o.drag = drag; o.yaw = yaw;
  // Muscles, hydraulics and electrics move the controls
  const dry = M.hyd ? S.hydN / M.hyd : 0; o.auth = M.ctl === 'cable' ? 1 : lerp(1, Math.max(M.back, .12), smooth(.7, 1, dry)); o.rate = (M.ctl === 'cable' ? 1 : lerp(1, .12, smooth(0, 1.02, dry))) * (.35 + .65 * S.pilot); const dark = S.out > 0 || h.elec <= 0; if (dark && (M.ctl === 'fbw' || M.elecCtl)) { o.rate *= .5; o.auth *= .8; } o.dark = dark; o.brake = M.hyd && dry >= .99 ? .3 : 1; o.dry = dry; return o;
}

// ---- Systems, fires and structure, fifteen times a second ----
export function systems(f, dt) {
  const B = f.body, S = B.sys, s = f.s, M = modelOf(s), prop = s.eng.type === 'prop', air = !f.onGround, ias = f.ias / (f.vmo * KT); let burn = 0;
  // Every engine has a temperature, hurt or not
  for (let n = 0; n < f.eng.length; n++) {
    const e = f.eng[n], hp = B.eng[n], load = clamp((e.n1 - 21) / 79, 0, 1), dead = e.fail || f.fuel <= 0, off = B.lost.has('eng' + n);
    if (S.on) {
      if (e.oilLeak) { e.oil = Math.max(0, e.oil - e.oilLeak * dt * (.25 + .75 * load) / 70); if (e.oil < .55) once(f, 'oil' + n, `${cap1(engineName(s, n))}: oil pressure is falling. Reduce power.`); } if (e.coolLeak) { e.cool = Math.max(0, e.cool - e.coolLeak * dt / 45); if (e.cool < .5) once(f, 'cool' + n, `${cap1(engineName(s, n))} is losing coolant and will overheat`); }
    }
    e.press = dead ? 0 : smooth(-.02, .4, e.oil); const want = dead ? .12 + .5 * e.fire : .45 + .42 * load + .05 * e.ab + .4 * (1 - hp) * load + .75 * (1 - smooth(-.02, .4, e.oil)) * (.25 + .75 * load) + .85 * (1 - smooth(0, .7, e.cool)) * (.3 + .7 * load) + .5 * e.fire; e.temp += (want - e.temp) * Math.min(1, dt / (want > e.temp ? prop ? 13 : 7 : 18));
    if (!S.on && hp >= 1) { e.pw = 1; e.vib = 0; continue; } const pr = s.heli ? 1 : B.prop[n];
    if (e.temp > 1.04 && !dead) { lower(f, 'eng' + n, M.cap['eng' + n] * (e.temp - 1.04) * .045 * dt); if (e.temp > 1.2 && Math.random() < dt * .035 * M.burn) ignite(f, n); if (e.temp > 1.1) once(f, 'hot' + n, `${cap1(engineName(s, n))} is overheating. Reduce power.`); }
    e.noise += (Math.random() - e.noise) * Math.min(1, dt * 6); const rough = clamp((.62 - hp) / .62, 0, 1); // a badly hurt engine surges and misfires
    e.pw = dead ? 1 : (hp >= 1 ? 1 : .2 + .8 * Math.pow(hp, .85)) * (1 - .4 * smooth(1.05, 1.45, e.temp)) * (1 - rough * .45 * e.noise); if (prop) e.pw *= .3 + .7 * Math.pow(pr, .8); e.vib = off ? 0 : clamp((1 - hp) * .5 + (prop ? (1 - pr) * 1.1 : 0), 0, 1) * (dead ? .15 * e.n1 / 30 : .25 + .75 * load); e.rough = rough;
    if (e.vib > .55 && !dead) lower(f, 'eng' + n, M.cap['eng' + n] * (e.vib - .5) * .02 * dt); // an unbalanced propeller shakes its engine to pieces
    if (e.fire > 0) { burn++; const fed = !dead && f.fuel > 0; e.fire += ((fed ? .03 * M.burn : -.045) - (air ? .05 * smooth(.7, 1.05, ias) : 0) + rnd(-.02, .02)) * dt * (M.electric ? .5 : 1); if (e.fire <= .02) { e.fire = 0; tell(f, `The fire in ${s.eng.n > 1 ? cap1(engineName(s, n)).replace(/^(Left|Right)/, (a) => 'the ' + a.toLowerCase()) : 'the engine'} is out`, false); continue; } e.fire = Math.min(1, e.fire);
      lower(f, 'eng' + n, M.cap['eng' + n] * e.fire * .02 * dt); const x = s.eng.y[n], sd = x < 0 ? 'L' : 'R'; if (e.fire > .35) { const near = M.onWing ? `w${sd}${Math.abs(x) > s.b * .2 ? 1 : 0}` : prop && s.eng.n === 1 ? 'nose' : 'tail'; lower(f, near, M.cap[near] * (e.fire - .3) * (near === 'nose' ? .012 : .022) * dt * Math.min(1.5, M.burn + .3)); const tk = M.onWing ? sd : 'C'; if (Math.random() < dt * .012 * e.fire * M.burn) ignite(f, tk); } if (M.pod && !B.eng[n] && !off && e.fire > .6 && Math.random() < dt * .03) breakEngine(f, n, true); }
  }
  if (!S.on) { if (!(B.fire > 0)) return; S.on = true; }
  // Fuel: leaks, self-sealing tanks, and the side that gets lighter
  for (const [i, n] of [[0, 'L'], [1, 'C'], [2, 'R']]) { if (!S.leak[n]) continue; if (f.fuel <= 0) { S.leak[n] = 0; continue; } if (M.seal && B.hp['tank' + n] > .15) S.leak[n] = Math.max(0, S.leak[n] - dt * M.seal * .05); const rate = S.leak[n] * s.mass.fuel * M.tank[i] * .0045; if (S.leak[n] < .02) { S.leak[n] = 0; tell(f, `The ${n === 'C' ? 'fuselage' : sideWord(n) + ' wing'} tank has sealed itself`, false); continue; } if (!f.infiniteFuel) { f.fuel = Math.max(0, f.fuel - rate * dt); if (n !== 'C') S.lost[n] = Math.min(s.mass.fuel * M.tank[i], S.lost[n] + rate * dt); } once(f, 'leak' + n, `Fuel is leaking from the ${n === 'C' ? 'fuselage' : sideWord(n) + ' wing'} tank`); }
  const uneven = Math.min(S.lost.L, S.lost.R); if (uneven) { S.lost.L -= uneven; S.lost.R -= uneven; } if (M.cat === 'air' || M.cat === 'crg' || M.cat === 'biz') for (const n of SIDES) S.lost[n] = Math.max(0, S.lost[n] - dt * s.mass.fuel * .0006); // pumps move fuel across
  S.tip = (S.lost.L - S.lost.R) * G * M.arm;
  // Fires in the airframe eat the structure they burn in
  for (const n of ['L', 'C', 'R', 'E']) { let v = S.fire[n]; if (!(v > 0)) continue; burn++; const el = n === 'E', wet = !el && f.fuel > 0 && !(n !== 'C' && B.cut[NZ[n]] < .12); v += ((el ? -.012 : wet ? .022 * M.burn - .012 : -.12) - (air ? .06 * smooth(.6, 1.1, ias) : 0) - (S.leak[n] < .1 && !el ? .02 : 0) + rnd(-.05, .05)) * dt; if (f.onWater) v -= dt * .4; if (v <= .02) { S.fire[n] = 0; tell(f, el ? 'The electrical fire is out' : 'The fuel fire is out', false); continue; } S.fire[n] = v = Math.min(1, v);
    const eat = (id, k) => lower(f, id, M.cap[id] * v * k * dt); if (el) { eat('elec', .02); eat('nose', .004); if (Math.random() < dt * .01) hitElec(f, 5); } else if (n === 'C') { eat('fuse', .019); eat('tail', .01); if (Math.random() < dt * .03 * v) hitHyd(f, 20); if (Math.random() < dt * .025 * v) cutControl(f, pick(['a', 'e', 'r'])); if (Math.random() < dt * .01 * v) ignite(f, pick(['L', 'R'])); } else { eat(`w${n}0`, .026); eat(`w${n}1`, .017); eat('flap' + n, .02); if (Math.random() < dt * .012 * v) ignite(f, 'C'); }
    if (wet && f.fuel > 0 && Math.random() < dt * .009 * v * M.burn * (1.6 - f.fuel / s.mass.fuel)) { f.events.push({ blow: 1, x: M.at['tank' + n][0], y: M.at['tank' + n][1], z: M.at['tank' + n][2] }); if (n === 'C') { lower(f, 'fuse', M.cap.fuse * 1.3); } else { lower(f, `w${n}0`, M.cap[`w${n}0`] * 1.6); } S.fire[n] = Math.min(1, v + .3); if (!f.crashed) tell(f, 'A fuel tank exploded'); } }
  if (B.fire > 0 && !f.onWater) { if (!S.fire.C && f.fuel > 0) S.fire.C = .5; if (f.onGround && !f.crashed && B.hp.fuse > 0) lower(f, 'fuse', M.cap.fuse * .012 * dt); } else if (B.fire > 0 && f.onWater) B.fire = 0;
  if (burn && f.crashed && f.onGround && !f.onWater && f.fuel > 0) B.fire = Math.max(B.fire, 1); if (B.hp.fuse <= 0 && burn && !f.crashed) breakUp(f, f.onGround ? 'The fire burned through the fuselage.' : 'The fire burned through the fuselage and the aircraft broke apart.');
  // Hydraulics: one system after the other runs dry
  if (S.hydLeak && S.hydN < M.hyd) { S.hyd -= S.hydLeak * dt / 22; if (S.hyd <= 0) { S.hydN++; S.hyd = S.hydN < M.hyd ? 1 : 0; S.hydLeak = S.hydN < M.hyd ? S.hydLeak * .45 : 0; if (S.hydLeak < .16) S.hydLeak = 0; B.dirty = true; if (S.hydN === M.hyd) { note(f, 'Hydraulics failed'); tell(f, M.ctl === 'cable' ? 'Hydraulic failure: gear drops by its own weight, flaps are stuck, weak brakes' : M.back > .3 ? 'Hydraulic failure: you are flying on muscle and trim, so move early' : 'Total hydraulic failure: the controls hardly move'); } else tell(f, `Hydraulic system ${S.hydN} of ${M.hyd} failed`); } }
  if (S.out > 0 && B.hp.elec > 0 && (S.out -= dt) <= 0) { S.out = 0; B.dirty = true; tell(f, 'Electrical power is back', false); } const dark = S.out > 0 || B.hp.elec <= 0; if (dark !== S.dark) { S.dark = dark; B.dirty = true; } if (dark && f.ap.on || f.ap.on && (f.fx?.rate ?? 1) < .5) { f.ap.on = f.ap.at = false; f.events.push({ sys: 'The autopilot has let go. You have control.', warn: true, ap: 1 }); }
  for (const a of ['a', 'e', 'r']) { const j = S.jam[a]; if (j && (j.t -= dt) <= 0) { S.jam[a] = null; tell(f, `${{ a: 'Ailerons', e: 'Elevators', r: 'Rudder' }[a]} free again`, false); } }
  if (air && f.air > .9 && !f.crashed || f.crashed && air) structure(f, dt, ias);
}
// Load against strength, part by part. A whole aircraft is judged by physics.js; this is about what damage has taken away.
function structure(f, dt, ias) {
  const B = f.body, S = B.sys, s = f.s, M = modelOf(s), h = B.hp, g = Math.abs(f.nzF) * f.mass / (s.mref || f.mass), q = ias * ias; let top = 0; const push = (id, R, fail) => { if (R > top) { top = R; S.weak = id; } if (R > .92) lower(f, id, M.cap[id] * Math.min(.5, (R - .9) * .25) * dt); const v = S.strain[id] = clamp((S.strain[id] || 0) + (R - 1) * (R > 1 ? 5 : 1.5) * dt, 0, 1); if (v >= 1) { S.strain[id] = 0; fail(); } };
  for (const w of [0, 1]) for (let i = 0; i < 3; i++) { const id = `w${SIDES[w]}${i}`, k = h[id]; if (k >= .97 || B.cut[w] <= SEG[i] + (i ? .03 : .3)) continue; const left = M.rest + (1 - M.rest) * k, out = i === 0 ? .55 + .45 * B.cut[w] : i === 1 ? .8 : .6; push(id, g * out / (M.gUlt * left) + .5 * q * (1 - k) + (S.fire[SIDES[w]] || 0) * .15, () => { tell(f, `The ${sideWord(SIDES[w])} wing failed under the load`); snapWing(f, id); }); }
  if (h.tail < .97 && !B.lost.has('tail')) { const left = M.rest + (1 - M.rest) * h.tail; push('tail', (g * .5 / M.gUlt + .35 * q * (Math.abs(f.surf.e) + .2)) / left + .25 * q * (1 - h.tail), () => breakTail(f)); }
  if (h.fuse < .5 && !f.crashed) { const left = M.rest + (1 - M.rest) * h.fuse; push('fuse', g * .75 / (M.gUlt * left) + .2 * q * (1 - h.fuse), () => breakUp(f, 'The damaged fuselage broke under the load.')); }
  for (const id of ['stabL', 'stabR', 'fin']) if (h[id] < .85 && !B.lost.has(id) && M.has.has(id)) push(id, q * (.35 + .5 * Math.abs(id === 'fin' ? f.surf.r : f.surf.e) + (id === 'fin' ? 3 * Math.abs(f.beta) : 0)) / (M.rest + (1 - M.rest) * h[id]), () => loseSurface(f, id));
  for (const id of ['ailL', 'ailR', 'elevL', 'elevR', 'rud', 'flapL', 'flapR']) if (h[id] < .7 && !B.lost.has(id) && M.has.has(id)) { const a = id[0] === 'a' ? f.surf.a : id[0] === 'e' ? f.surf.e : id[0] === 'r' ? f.surf.r : f.flapPos / Math.max(1, s.flaps.length - 1) * 2; push(id, q * (.3 + .7 * Math.abs(a)) / (.12 + 1.6 * h[id]), () => loseSurface(f, id)); }
  // An engine that hangs on burnt or shot mounts can fall off its pylon
  if (M.pod) for (let n = 0; n < f.eng.length; n++) if (B.eng[n] < .12 && !B.lost.has('eng' + n)) push('eng' + n, g * .8 / (M.gUlt * .5) + .2 * q + f.eng[n].fire * .3, () => breakEngine(f, n, true));
  S.stress = top; if (top > .85 && !f.crashed && (S.creak || 0) < f.t) { S.creak = f.t + 14; tell(f, `The ${nameOf(s, S.weak)} is close to breaking. Slow down and fly gently.`, true, { creak: 1 }); }
}

// ---- What the pilot is told ----
// The warnings that matter now, worst first. l: 2 needs action, 1 worth knowing
export function alerts(f) {
  const B = f.body, S = B.sys, s = f.s, M = modelOf(s), A = [], add = (t, l, id) => A.push({ t, l, id }), E = n => engineName(s, n).toUpperCase(); if (!S.on && !f.eng.some(e => e.fail)) return A;
  f.eng.forEach((e, n) => { if (e.fire > 0) add(`${s.eng.n > 1 ? E(n) + ' ' : 'ENGINE '}FIRE`, 2, 'f' + n); }); if (S.fire.L > 0 || S.fire.R > 0 || S.fire.C > 0 || B.fire > 0) add(S.fire.L > 0 && !(S.fire.C > 0) ? 'LEFT WING FIRE' : S.fire.R > 0 && !(S.fire.C > 0) ? 'RIGHT WING FIRE' : 'FUEL FIRE', 2, 'ff'); if (S.fire.E > 0) add('ELECTRICAL FIRE', 2, 'fe');
  if (S.stress > .8) add('STRUCTURAL LIMIT', 2, 'st'); const dead = f.eng.filter(e => e.fail && !f.off).length; if (dead && dead === f.eng.length && dead > 1) add('ALL ENGINES FAILED', 2, 'e'); else f.eng.forEach((e, n) => { if (B.lost.has('eng' + n)) add(`${E(n)} TORN OFF`, 2, 'e' + n); else if (e.fail && !f.off) add(e.cut ? `${E(n)} SHUT DOWN` : `${E(n)} FAILURE`, e.cut ? 1 : 2, 'e' + n); });
  const jam = ['a', 'e', 'r'].filter(a => S.jam[a] || !S.cut[a]); if (jam.length) add(jam.length > 1 ? 'CONTROL SYSTEM FAILURE' : `${{ a: 'AILERONS', e: 'ELEVATORS', r: 'RUDDER' }[jam[0]]} ${S.jam[jam[0]] ? 'JAMMED' : 'LOST'}`, 2, 'c' + jam);
  if (B.lost.has('tail')) add('TAIL LOST', 2, 't'); for (const [w, n] of [[0, 'LEFT'], [1, 'RIGHT']]) if (B.cut[w] < 1) add(`${n} WING LOST`, 2, 'w' + w); const surf = ['ailL', 'ailR', 'elevL', 'elevR', 'stabL', 'stabR', 'rud', 'fin', 'flapL', 'flapR'].filter(id => B.lost.has(id) && !(B.lost.has('tail') && /^(elev|stab|rud|fin)/.test(id)) && !(B.cut[id.endsWith('R') ? 1 : 0] < 1 && /^(ail|flap)/.test(id))); if (surf.length) add(surf.length > 1 ? 'CONTROL SURFACE FAILURE' : `${nameOf(s, surf[0]).toUpperCase()} LOST`, 2, 's' + surf.length);
  if (M.hyd && S.hydN === M.hyd) add('HYDRAULIC FAILURE', 2, 'h'); else if (S.hydN || S.hydLeak) add('HYDRAULIC PRESSURE LOW', 1, 'h' + S.hydN); if (S.out > 0 || B.hp.elec <= 0) add('ELECTRICAL FAILURE', 2, 'el');
  f.eng.forEach((e, n) => { if (e.fail) return; if (e.temp > 1.04) add(`${E(n)} OVERHEATING`, 2, 'o' + n); if (e.oil < .55) add(`${E(n)} OIL PRESSURE`, 2, 'p' + n); if (B.eng[n] < .6) add(`${E(n)} DAMAGED`, 1, 'd' + n); if (!s.heli && s.eng.type === 'prop' && B.prop[n] < .75) add('PROPELLER DAMAGED', 1, 'pr' + n); }); if (s.heli) B.prop.forEach((v, n) => { if (v < .75) add(`${rotorName(s, n).toUpperCase()} ${v > 0 ? 'DAMAGED' : 'LOST'}`, v > 0 ? 1 : 2, 'pr' + n); });
  if (S.leak.L || S.leak.C || S.leak.R) add('FUEL LEAK', 1, 'l'); if (Math.min(B.hp.fuse, B.hp.tail) < .45 && !B.lost.has('tail')) add('STRUCTURAL DAMAGE', B.hp.fuse < .25 ? 2 : 1, 'sd' + (B.hp.fuse < .25)); for (const [w, n] of [['L', 'LEFT'], ['R', 'RIGHT']]) { const v = Math.min(...[0, 1, 2].map(i => B.cut[w === 'L' ? 0 : 1] > SEG[i] + .06 ? B.hp[`w${w}${i}`] : 1)); if (v < .6) add(`${n} WING ${v < .25 ? 'CRITICAL' : 'DAMAGED'}`, v < .25 ? 2 : 1, 'wd' + w + (v < .25)); }
  if (S.gearJam || f.contacts.some(c => c.gone || c.hp < .6 || c.flat)) add('LANDING GEAR DAMAGED', 1, 'g'); if (!B.lost.size && B.hp.nose < .5) add('COCKPIT DAMAGED', 1, 'n'); return A.sort((a, b) => b.l - a.l);
}
// Shares used by the target display, by smoke and by the rules of the battle
export function health(f) { const B = f.body, h = B.hp, m = (...a) => Math.min(...a); return { body: m(h.fuse, h.nose), wingL: B.cut[0] < .7 ? 0 : m(h.wL0, h.wL1, h.wL2), wingR: B.cut[1] < .7 ? 0 : m(h.wR0, h.wR1, h.wR2), tail: B.lost.has('tail') ? 0 : h.tail, engine: Math.max(...B.eng.map((v, n) => f.eng[n].broken ? 0 : v)) }; }
// Is it still a fighting aircraft? Computer pilots bail out when it is not.
export const beaten = f => { const B = f.body; return B.cut[0] < .7 || B.cut[1] < .7 || B.lost.has('tail') || f.eng.every(e => e.broken) || !B.hp.nose || !B.hp.fuse || B.lost.has('stabL') && B.lost.has('stabR') || B.lost.has('fin'); };
export const burning = f => f.eng.some(e => e.fire > 0) || Object.values(f.body.sys.fire).some(v => v > 0);

// What the replay needs to show the same damage again
export const snap = f => { const S = f.body.sys; return S.on ? { e: f.eng.map((e, n) => [e.fire, f.body.eng[n], e.oilLeak * (e.oil > 0), e.coolLeak * (e.cool > 0), e.temp, e.rough || 0]), f: { ...S.fire }, l: { ...S.leak }, h: S.hydLeak, p: f.body.prop.slice(), s: HP.slice(6, 15).map(k => f.body.hp[k]) } : null; };
export function unsnap(a, q) { const S = a.body.sys; S.on = !!q; if (!q) { for (const e of a.eng) e.fire = e.oilLeak = e.coolLeak = e.rough = 0; Object.assign(S.fire, { L: 0, C: 0, R: 0, E: 0 }); Object.assign(S.leak, { L: 0, C: 0, R: 0 }); a.body.eng.fill(1); a.body.prop.fill(1); return; } q.e.forEach((v, n) => { const e = a.eng[n];[e.fire, a.body.eng[n], e.oilLeak, e.coolLeak, e.temp, e.rough] = v; }); Object.assign(S.fire, q.f); Object.assign(S.leak, q.l); S.hydLeak = q.h; a.body.prop = q.p; HP.slice(6, 15).forEach((k, i) => { a.body.hp[k] = q.s[i]; }); }
