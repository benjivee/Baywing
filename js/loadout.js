// What each aircraft can be fitted with, the choices saved for it, and the weapons that hang under its wings.
import { rowOf } from './airframe.js';
import * as T from 'three';
import { ARMS, GUNS } from './arms.js';
import { FLEET } from './fleet.js';
import { pick } from './fleet/all.js';
import { Kit, propMat } from './props.js';
import { equip, TANKS } from './equip.js';
import { BAYS, BayLoad, Missiles, packBays } from './bays.js';
const UP = new T.Vector3(0, 1, 0), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), V = (x, y, z) => new T.Vector3(x, y, z);

// Second choices of bombs and rockets besides the usual load in arms.js: [name, most it carries, kg each, dropped per press]
const BOMBS = {
  f16: [['Mk 84', 2, 907, 1]], f15: [['Mk 84', 3, 907, 1]], f22: [['GBU-39', 8, 113, 1]], f35: [['GBU-39', 8, 113, 1]], f18: [['Mk 83', 4, 454, 1], ['Mk 84', 4, 907, 1]], f14: [['Mk 84', 4, 907, 1]], ef2k: [['Mk 82', 6, 227, 1]], raf: [['Mk 82', 6, 227, 1]], gripen: [['Mk 84', 2, 907, 1]], su57: [['KAB-500', 2, 500, 1]], su35: [['FAB-500', 6, 500, 1]], mig29: [['FAB-500', 2, 500, 1]], m2000: [['Mk 84', 2, 907, 1]],
  b2: [['Mk 84', 16, 907, 2]], b21: [['Mk 84', 8, 907, 2]], b52: [['Mk 84', 18, 907, 3]], b1b: [['Mk 84', 24, 907, 3]], a10: [['Mk 84', 2, 907, 1]], su25: [['FAB-500', 4, 500, 1]], av8b: [['Mk 83', 4, 454, 1]], tor: [['Mk 82', 8, 227, 2]], f111: [['Mk 84', 4, 907, 1]], a1: [['AN-M65', 3, 454, 1], ['Mk 13 torpedo', 1, 1005, 1, 'torp']], p8: [['Mk 54 torpedo', 5, 276, 1, 'home']],
  spit: [['GP 500 lb', 1, 227, 1]], p51: [['AN-M65', 2, 454, 1]], bf109: [['SC 50', 4, 50, 2]], fw190: [['SC 500', 1, 500, 1]], hurri: [['GP 500 lb', 2, 227, 1]], b17: [['AN-M30', 24, 45, 4], ['AN-M65', 6, 454, 1]], lanc: [['MC 1000 lb', 12, 454, 2], ['HC 4000 lb', 1, 1814, 1]], moss: [['HC 4000 lb', 1, 1814, 1]], x47b: [['GBU-39', 8, 113, 1]],
};
const ROCKETS = { f16: ['Hydra 70', 38], f18: ['Zuni', 8], av8b: ['Hydra 70', 38], f111: ['Hydra 70', 38], mig29: ['S-8', 40], su35: ['S-8', 40], m2000: ['SNEB', 36], hurri: ['RP-3', 8], spit: ['RP-3', 4] };
Object.assign(BOMBS, pick('b2')); Object.assign(ROCKETS, pick('rk2'));
// Weapons carried inside the aircraft, so nothing shows on the wings
export const INSIDE = new RegExp(`^(f22|f35|su57|j20|b2|b21|b1b|b52|b17|lanc|moss|x47b${Object.keys(pick('bay')).map(k => '|' + k).join('')})$`);
// Ammunition belts. ap: change of armour penetration, dmg: change of damage, trace: share of shots that glow
export const BELTS = { std: { name: 'Standard', ap: 1, dmg: 1, trace: 1, note: 'Mixed belt with tracers' }, tracer: { name: 'Tracer', ap: .8, dmg: .92, trace: 1.7, note: 'Bright tracers that are easy to aim with' }, ap: { name: 'Armour-piercing', ap: 1.8, dmg: .85, trace: .7, note: 'For tanks, bunkers and ships' }, stealth: { name: 'Stealth', ap: 1, dmg: 1, trace: 0, note: 'No tracers, so nobody sees where it comes from' } };
export const RANGES = [200, 300, 400, 500, 600, 800, 900, 1000, 1200];
const KINDS = ['ir', 'rd', 'ag', 'rk', 'b'];
export const KIND_NAME = { ir: 'Heat-seeking missiles', rd: 'Radar missiles', ag: 'Ground attack missiles', rk: 'Rockets', b: 'Bombs' };

// Everything the aircraft supports. Unarmed aircraft return null.
export function options(id) {
  const a = ARMS[id]; if (!a) return null; const o = { guns: a.guns || [], fl: a.fl || 0, ch: equip(id).ch || 0, tk: TANKS[id] || null, w: {} };
  for (const k of ['ir', 'rd', 'ag']) if (a[k]) o.w[k] = [[a[k][0], a[k][1]]];
  const rk = [a.rk, ROCKETS[id]].filter(Boolean); if (rk.length) o.w.rk = rk; const b = [a.b, ...(BOMBS[id] || [])].filter(Boolean); if (b.length) o.w.b = b; return o;
}
// Usual fuel in percent where 45 is too little: enough to take off, climb by hand to top speed (or to the normal cruise) and have a useful amount left (test/limits.test.mjs)
const FUEL = { a10: 60, su25: 75, av8b: 60, spit: 60, bf109: 65, fw190: 60, hurri: 60, do31: 60, v22: 60, v280: 75, sr71: 65, xb70: 60, f16: 60, f18: 60, raf: 60, ef2k: 60, su57: 60, su35: 60, j20: 60, mig31: 60, x59: 60, tor: 70, f15: 75, f22: 75, f14: 75, f111: 75, gripen: 80, mig29: 80, m2000: 85 };
Object.assign(FUEL, pick('fu'));
export function defaults(id) {
  const a = ARMS[id], s = FLEET[id], c = { fuel: s.drop ? 100 : FUEL[id] || 45, paint: 0 }; if (!a) return c; Object.assign(c, { gun: 100, belt: 'std', conv: s.eng.type === 'prop' ? 400 : 900, fl: a.fl || 0, ch: equip(id).ch || 0, tk: 0, vert: false }); for (const k of KINDS) if (a[k]) c[k] = a[k][1]; return c;
}
// Saved choices on top of the usual ones, cleaned of anything the aircraft does not have
export function configOf(id, saved) { const d = defaults(id), c = { ...d, ...(saved || {}) }, o = options(id); if (o) for (const k of KINDS) { if (!o.w[k]) { delete c[k]; continue; } const t = o.w[k][c[k + 't'] || 0] || o.w[k][0]; if (!o.w[k][c[k + 't'] || 0]) c[k + 't'] = 0; c[k] = clamp(c[k] || 0, 0, t[1]); } if (o) { c.tk = o.tk ? clamp(c.tk || 0, 0, o.tk[1]) : 0; if (o.tk?.[1] === 1 && o.w.b && c.b && o.w.b[c.bt || 0][1] === 1) c.tk = 0; } return c; }
// A single tank and a single bomb want the same place under the body
export const tankBlocked = (o, c) => !!(o.tk?.[1] === 1 && o.w.b && c.b && o.w.b[c.bt || 0][1] === 1);
export const PRESETS_ = { usual: 'Usual load', air: 'Air combat', ground: 'Ground attack', guns: 'Guns only' };
export function preset(id, name) {
  const o = options(id), c = defaults(id); if (!o) return {}; const r = {}; for (const k of KINDS) if (o.w[k]) { r[k + 't'] = 0; r[k] = name === 'usual' ? c[k] || 0 : name === 'guns' ? 0 : name === 'air' ? (k === 'ir' || k === 'rd' ? o.w[k][0][1] : 0) : k === 'rd' ? 0 : o.w[k][0][1]; } return r;
}
export const presetsOf = id => { const o = options(id); if (!o) return []; const air = o.w.ir || o.w.rd, gnd = o.w.ag || o.w.rk || o.w.b; return ['usual', ...(air ? ['air'] : []), ...(gnd ? ['ground'] : []), ...(o.guns.length ? ['guns'] : [])]; };
// The same shape as a row of ARMS, holding just what is loaded
export function armsFor(id, cfg) {
  const a = ARMS[id]; if (!a) return {}; const o = options(id), r = { ...a, fl: cfg.fl ?? a.fl }; r.guns = (a.guns || []).map(g => { const q = [...g]; q[2] = Math.round(g[2] * (cfg.gun ?? 100) / 100); return q; });
  for (const k of KINDS) { delete r[k]; if (o.w[k] && cfg[k]) { const t = [...o.w[k][cfg[k + 't'] || 0]]; t[1] = cfg[k]; r[k] = t; } } r.belt = BELTS[cfg.belt] || BELTS.std; r.conv = cfg.conv; r.vert = !!cfg.vert; r.ch = cfg.ch ?? o.ch; if (cfg.tk && o.tk) { r.tk = [...o.tk]; r.tk[1] = cfg.tk; } return r;
}
const ROUND = { rifle: .025, hmg: .11, mg13: .08, h20: .25, m61: .26, c23: .33, c25: .5, c27: .52, c30: .83, gau8: .69, m230: .35, m197: .26, m781: .4, yakb: .13, c30h: .83 };
const small = a => /^(AGM-114|9M114|9K121 Vikhr)$/.test(a?.[0]); // tank missiles of helicopters, in packs of four
export function storesMass(id, a) { return (a.ir?.[1] || 0) * 90 + (a.rd?.[1] || 0) * 155 + (a.ag?.[1] || 0) * (id === 'p8' ? 520 : small(a.ag) ? 50 : 260) + (a.rk?.[1] || 0) * (a.rk?.[1] > 13 ? 14 : 45) + (a.b?.[1] || 0) * (a.b?.[2] || 0) + (a.guns || []).reduce((m, g) => m + g[2] * (ROUND[g[0]] || .2), 0); }
// Weights in kg for the summary. The payload in the aircraft data already holds the usual load.
export function weights(id, cfg) {
  const s = FLEET[id], a = armsFor(id, cfg), stores = ARMS[id] ? storesMass(id, a) : 0, usual = ARMS[id] ? storesMass(id, ARMS[id]) : 0, extra = Math.max(stores - usual, -.96 * s.mass.payload), tanks = a.tk ? a.tk[1] * a.tk[2] : 0, fuel = s.mass.fuel * cfg.fuel / 100, total = s.mass.empty + s.mass.payload + extra + fuel + tanks * 1.08; return { stores, extra, fuel, tanks, total, max: s.mass.max, over: total - s.mass.max };
}
export { GUNS };

// ---- Paint schemes ----
// Each entry is [name, paint row as in fleet.js]. The first is always the aircraft's own.
const MIL = [['Forest and tan', 'sea'], ['Olive', 'olive'], ['Grey-green', 'gr'], ['Navy grey', 'navy'], ['Light grey', 'grey'], ['Night black', 'black'], ['Winter white', 'whitex'], ['Bare metal', 'bare'], ['High visibility orange', 'orange'], ['Desert', 'desert'], ['Forest', 'forest'], ['Arctic', 'arctic'], ['Night', 'night'], ['Splinter', 'splinter'], ['Aggressor', 'aggressor']];
const LINES = ['Alcatra', 'Pacific Crown', 'Redwood', 'Sierra Air', 'Bluewater', 'Pacifica', 'Overture'];
// The later types fly only for the airlines (all invented) that had them, by number in LIV: propeller and early jet lines of their time and region
const NAMES = [...LINES, 'Meridian', 'Golden State', 'Transmeridian', 'Aeronord', 'Volga', 'Islander', 'British Crescent'], OPERATES = {
  comet: [13, 7], b707: [9, 8, 13, 7], vc10: [13, 7], caravelle: [7, 10], viscount: [13, 10, 12], constellation: [9, 8, 7], tu144: [11], b727: [2, 9, 8, 3], l1011: [9, 8, 13], md11: [1, 9, 4], b752: [0, 9, 8, 13], md82: [3, 10, 8, 2], a346: [12, 7, 13], e190: [4, 10, 6], crj9: [5, 2, 0], atr72: [12, 7, 4], dash8: [4, 10, 12, 5], bae146: [8, 13, 10],
};
const GA = [['Teal and gold', '#0f5c53', '#e0b13c'], ['Blue and red', '#1d4f91', '#c23b2e'], ['Burgundy and sand', '#7a1f2b', '#c8a24a'], ['Yellow and black', '#1a1a1a', '#1a1a1a', '#f2b21c'], ['Red and cream', '#a3241c', '#ffffff', '#f0ede4'], ['Green and amber', '#16613c', '#d9a441'], ['Black and red', '#22272c', '#c4161c']];
export function paints(id) {
  const r = rowOf(id), own = [['Factory finish', null]]; if (!r) return own; const p = r.paint || ['biz'], k = p[0];
  if (k === 'mil') { const mark = p[2]; return [...own, ...MIL.filter(m => m[1] !== p[1]).map(([n, c]) => [n, ['mil', c, mark]])]; }
  if (OPERATES[id]) return [...own, ...OPERATES[id].filter(i => i !== p[1]).map(i => [NAMES[i], ['liv', i]])];
  if (k === 'liv') return [...own, ...LINES.map((n, i) => [n, ['liv', i]]).filter((_, i) => i !== p[1])]; if (k === 'ga') return [...own, ...GA.filter(g => g[1] !== p[1] || g[2] !== p[2]).map(([n, ...c]) => [n, ['ga', ...c]])];
  if (k === 'frt') return [...own, ['Teal and orange', ['frt', '#0d5c63', '#e4572e']], ['Brown and gold', ['frt', '#5b3420', '#f2b21c']], ['Gold and red', ['frt', '#d8a200', '#c4161c']]].filter((q, i) => !i || q[1][1] !== p[1]); return own;
}

// ---- Weapons under the wings ----
const geo = {}, G = (key, f) => geo[key] ||= (() => { const k = new Kit(); f(k); return k.done(); })();
const missileG = (L, r, c, nose, fin = 2.6) => G(`m${L}${r}${c}`, k => { k.cyl(r, L * .86, 0, 0, L * .07, c, 'z', 14); k.cyl(r, L * .1, 0, 0, -L * .41, nose, 'z', 14, r * .82); k.cyl(r * .82, L * .05, 0, 0, -L * .485, nose, 'z', 14, r * .1); k.cyl(r * .7, .02, 0, 0, L * .505, 'black', 'z', 12); k.cyl(r * 1.01, .05, 0, 0, -L * .22, 'yellow', 'z', 14); for (let i = 0; i < 4; i++) for (const [z, s, l] of [[-L * .27, fin * .8, L * .05], [L * .42, fin, L * .1]]) { const a = Math.PI / 4 + i * Math.PI / 2, d = r * (1 + s / 2); k.put(new T.BoxGeometry(.012, r * s, l).rotateZ(-a).translate(Math.sin(a) * d, Math.cos(a) * d, z), c === 'white' ? '#c9ccca' : c); } });
const mk54G = G('mk54', k => { k.cyl(.162, 2.1, 0, 0, .05, '#4d5358', 'z', 20); k.put(new T.SphereGeometry(.162, 18, 10).scale(1, 1, 1.4).translate(0, 0, -1), '#c9a13a'); k.cyl(.162, .4, 0, 0, 1.3, '#3f4549', 'z', 20, .07); for (let i = 0; i < 4; i++) k.put(new T.BoxGeometry(.012, .22, .16).rotateZ(i * Math.PI / 2 + Math.PI / 4).translate(Math.sin(i * Math.PI / 2 + Math.PI / 4) * .1, Math.cos(i * Math.PI / 2 + Math.PI / 4) * .1, 1.38), '#3f4549'); });
// The British 4,000 lb blast bomb: a plain drum without fins
const cookieG = G('cookie', k => { k.cyl(.38, 2.5, 0, 0, 0, '#3f4a35', 'z', 28); k.cyl(.38, .12, 0, 0, -1.31, '#3f4a35', 'z', 28, .3); k.cyl(.34, .1, 0, 0, 1.3, '#33383c', 'z', 28); k.cyl(.384, .06, 0, 0, -.9, '#a92119', 'z', 28); for (const z of [-.45, .45]) k.cyl(.386, .03, 0, 0, z, '#2f3829', 'z', 28); });
const bombG = (kg, old) => G(`b${kg}${old}`, k => { const q = Math.cbrt(kg / 227), r = (old ? .178 : .136) * q, L = (old ? 1.35 : 2.0) * q, c = old ? '#5a5c3c' : 'olive', S = old ? [[-.5, .02], [-.44, .55], [-.3, .95], [.12, 1], [.3, .7], [.42, .3], [.5, .2]] : [[-.5, .05], [-.4, .5], [-.24, .92], [-.05, 1], [.12, .96], [.32, .6], [.5, .42]]; k.put(new T.LatheGeometry(S.map(([z, w]) => new T.Vector2(w * r, z * L)), 16).rotateX(Math.PI / 2), c); k.cyl(r * .93, .06, 0, 0, -L * .23, 'yellow', 'z', 16); for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; k.put(new T.BoxGeometry(.015, r * 1.25, L * .2).rotateZ(-a).translate(Math.sin(a) * r * .85, Math.cos(a) * r * .85, L * .4), c); } });
const podG = n => G('p' + n, k => { const r = n > 19 ? .26 : .2; k.cyl(r, 1.55, 0, 0, 0, '#8d9294', 'z', 20); k.cyl(r * .98, .12, 0, 0, -.82, '#6d7274', 'z', 20, r * .8); for (let i = 0; i < 7; i++) { const a = i * Math.PI / 3; k.cyl(.035, .02, i < 6 ? Math.cos(a) * r * .5 : 0, i < 6 ? Math.sin(a) * r * .5 : 0, -.885, 'black', 'z', 8); } });
const tankG = (r, L) => G(`t${r}${L}`, k => { k.put(new T.LatheGeometry([[-.5, .01], [-.46, .3], [-.36, .72], [-.2, .97], [0, 1], [.18, .96], [.34, .7], [.46, .28], [.5, .01]].map(([z, w]) => new T.Vector2(w * r, z * L)), 20).rotateX(Math.PI / 2), '#a7adb0'); for (const z of [-.2, .18]) k.cyl(r * .985, .03, 0, 0, z * L, '#7c8386', 'z', 20); if (L > 3) for (const q of [-1, 1]) k.put(new T.BoxGeometry(r * 1.5, .02, L * .08).translate(q * r * .9, 0, L * .42), '#8d9497'); });
const torpG = G('torp', k => { k.cyl(.285, 3.1, 0, 0, .1, '#4d5358', 'z', 20); k.put(new T.SphereGeometry(.285, 20, 12).scale(1, 1, 1.5).translate(0, 0, -1.45), '#8f2f22'); k.cyl(.285, .7, 0, 0, 1.95, '#3f4549', 'z', 20, .1); for (let i = 0; i < 4; i++) k.put(new T.BoxGeometry(.02, .42, .3).rotateZ(i * Math.PI / 2).translate(Math.sin(-i * Math.PI / 2) * .24, Math.cos(i * Math.PI / 2) * .24, 2.1), '#3f4549'); });
const railG = G('rail', k => { k.cyl(.04, 1.5, 0, 0, .1, '#4a4d48', 'z', 8); k.cyl(.075, .35, 0, 0, -.78, '#4f5139', 'z', 10, .02); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; k.put(new T.BoxGeometry(.01, .16, .25).rotateZ(a).translate(Math.sin(-a) * .1, Math.cos(a) * .1, .72), '#4a4d48'); } });

// Shape, radius and length of a bomb from a row of armsFor
export function bombOf(a, old) { const q = Math.cbrt(a[2] / 227); return a[4] === 'home' ? [mk54G, .162, 2.72] : a[4] ? [torpG, .285, 4] : old && a[2] > 1500 ? [cookieG, .38, 2.7] : [bombG(a[2], old), (old ? .178 : .136) * q, (old ? 1.35 : 2) * q]; }

export class Rack {
  // ac: from buildAircraft, before it has been moved. arms: from armsFor.
  constructor(ac, s, arms) {
    this.units = []; this.pivots = []; this.root = new T.Group(); ac.root.add(this.root); this.hide(ac); this.fit(ac, s, arms);
  }
  // Weapons that are part of the model make way for the chosen ones
  hide(ac) { const m = ac.m?.msl; if (m) ac.root.traverse(o => { if (o.isMesh && o.material === m) { o.visible = false; o.userData.off = true; } }); }
  fit(ac, s, a) {
    if (ac.bays) ac.bays.load = null; const bm = a.b, B = ac.bays, out = {}; if (B) {
      const make = bm && (o => { const [g, r, L] = bombOf(bm, s.eng.type === 'prop'); return new BayLoad(o, bm[1], bm[2], g, r, L); }), rg = missileG(3.66, .09, 'white', '#b9bdba', 1.2), load = B.load = new T.Group(); load.visible = B.k > .001; this.root.add(load); this.doors = B.t;
      if (B.mis) { const { load: q, slots } = packBays(B, a.rd?.[1] || 0, make, bm?.[1]); this.bay = q; this.mis = new Missiles(B, slots, rg, .09, a.ir?.[1] || 0, missileG(2.9, .064, 'white', 'dark', 1.5)); load.add(this.mis.root); for (const k of ['ir', 'rd']) if (a[k]?.[1] > this.mis[k].length) out[k] = [a[k][0], a[k][1] - this.mis[k].length]; } else if (make) this.bay = make(B); if (this.bay) { load.add(this.bay.root); this.bay.root.visible = true; } }
    // What does not fit inside hangs under the wings of the aircraft that really carry more there
    if (INSIDE.test(s.id)) { a = { tk: a.tk, ...out }; if (this.bay?.over && BAYS[s.id].max) a.b = [bm[0], this.bay.over, bm[2], bm[3]]; } if (s.id === 'p8') { a = { ...a }; delete a.b; } const old = s.eng.type === 'prop' && !s.heli, hb = s.b / 2, swing = s.row?.swing, side = [];
    // One unit is what hangs on one pylon: a missile, a pod or up to three bombs
    const add = (kind, n, per, g, r, L) => { let left = n; while (left > 0) { for (const q of [-1, 1]) { const c = Math.min(per, left); if (c <= 0) break; left -= c; (side[q > 0 ? 1 : 0] ||= []).push({ kind, c, g, r, L }); } } };
    if (a.tk) { const [, tn, , tr, tl] = a.tk; if (tn === 1) this.centre = { kind: 'tk', c: 1, g: tankG(tr, tl), r: tr, L: tl }; else add('tk', tn, 1, tankG(tr, tl), tr, tl); }
    if (a.ir) add('ir', a.ir[1], 1, missileG(2.9, .064, 'white', 'dark'), .064, 2.9); if (a.rd) add('rd', a.rd[1], 1, missileG(3.7, .09, 'white', '#b9bdba'), .09, 3.7); if (small(a.ag)) add('ag', a.ag[1], s.id === 'ka52' ? 6 : s.id === 'mi24' ? 2 : 4, missileG(1.63, .085, 'olive', 'black', 1.6), .085, 1.63); else if (a.ag) add('ag', a.ag[1], s.id === 'a10' ? 3 : 1, missileG(2.5, .15, s.id === 'p8' ? 'white' : 'olive', 'black', 1.7), .15, 2.5);
    if (a.rk) { if (a.rk[1] > 13) add('rk', a.rk[1], a.rk[1] > 28 ? 20 : 7, podG(a.rk[1] > 28 ? 20 : 7), .22, 1.6); else add('rk', a.rk[1], 1, railG, .06, 1.6); }
    if (a.b) { const kg = a.b[2], [g, r] = bombOf(a.b, old), n = a.b[1], many = s.id === 'b52' ? kg > 800 ? 5 : 9 : s.id === 'f111' ? kg > 400 ? 1 : 6 : kg > 400 || old ? 1 : Math.max(1, Math.min(3, Math.ceil(n / 4))); if (n === 1) this.centre = { kind: 'b', c: 1, g, r, L: 2 }; else add('b', n, many, g, r, bombOf(a.b, old)[2]); }
    const turn = s.id === 'f111' ? ac.wings.map(w => w.root.parent) : null, was = turn?.map(g => g.rotation.y); turn?.forEach(g => { g.rotation.y = 0; }); const hits = this.under(ac), pyl = new Kit(); let n = 0;
    const F = s.id === 'f111' ? [0, .62, .42] : s.id === 'moss' ? [.56] : s.id === 'b52' ? [.215, .215] : swing ? [.3, .24, .18, .12, .06] : s.id === 'p8' ? [.62, .5, .2] : s.heli ? [.94, .9, .56] : old ? [.8, .72, .64, .56, .48, .4, .32] : [.9, .74, .61, .49, .38, .28];
    for (const q of [0, 1]) { const L = side[q] || [], m = L.length; L.forEach((u, i) => { const f = m > 2 ? F[0] - (F[0] - F[F.length - 1]) * i / (m - 1) : F[Math.min(i + (old ? 0 : 1), F.length - 1)], x = (q ? 1 : -1) * hb * f, at = hits(x); if (!at) return; const drop = u.kind === 'ir' || old && u.kind === 'rk' ? .1 : .2, y = at.y - drop - u.r, z = at.z + at.c * .42; const big = u.c > 3; if (turn) { const h = new T.Group(), w = turn[q ? 0 : 1], k = new Kit(); k.box(.09, drop + .1, 1.7, 0, -drop, 0, '#7c8488'); const m = new T.Mesh(k.done(), propMat()); m.castShadow = true; h.add(m); this.root.add(h); this.pivots.push({ h, w, p: V(x, at.y, z).sub(w.position) }); h.position.set(x, at.y, z); this.hang(u, 0, -drop - u.r, 0, h); return n++; }
      pyl.box(.07, drop + .1, big ? 4.2 : Math.min(1.5, at.c * .6), x, at.y - drop, z, '#7c8488'); this.hang(u, x, y, z); n++; }); }
    if (this.centre) { const at = hits(0, true); if (at) { pyl.box(.1, .16, .9, 0, at.y - .13, 0, '#7c8488'); this.hang(this.centre, 0, at.y - .13 - this.centre.r, 0); n++; } }
    hits.done(); turn?.forEach((g, i) => { g.rotation.y = was[i]; }); if (pyl.g.length) { const p = this.pylons = new T.Mesh(pyl.done(), propMat()); p.castShadow = true; this.root.add(p); }
  }
  hang(u, x, y, z, to = this.root) {
    // Several on one pylon: three round a beam, and more of the same behind them
    const { r, L } = u, pack = u.L === 1.63, rows = pack ? 1 : Math.ceil(u.c / 3), off = pack ? Array.from({ length: u.c }, (_, i) => [(i % 2 ? 1 : -1) * r * 1.7, -r * .8 - (i >> 1) * r * 2.9, 0]) : u.c > 1 && u.kind !== 'rk' ? Array.from({ length: u.c }, (_, i) => { const n = Math.floor(i / 3), [dx, dy] = [[-r * 1.2, -r * .5], [r * 1.2, -r * .5], [0, -r * 2.5]][i % 3]; return [dx, dy, (n - (rows - 1) / 2) * L * 1.06]; }) : [[0, 0, 0]], M = off.slice(0, u.kind === 'rk' ? 1 : u.c).map(([dx, dy, dz]) => { const m = new T.Mesh(u.g, propMat()); m.position.set(x + dx, y + dy, z + dz); m.castShadow = true; to.add(m); return m; });
    // The rack stays behind when the bombs are gone: a beam and the arms that steady each bomb
    if (u.kind === 'b') { const k = new Kit(); if (u.c > 1) k.box(.1, r * 1.3, L * rows * .85, x, y - r * .3, z, '#5f655f'); for (const m of M) for (const e of [-.13, .13]) if (u.c > 1) k.rod([x, y + r * .2, m.position.z + e * L], [m.position.x, m.position.y + r * .8, m.position.z + e * L], .02, '#4c514d'); else k.box(r * 1.5, .025, .04, x, y + r * .93, z + e * L, '#4c514d'); const m = new T.Mesh(k.done(), propMat()); m.castShadow = true; to.add(m); }
    if (pack) { const k = new Kit(), h = Math.ceil(u.c / 2) * r * 2.9; k.box(.05, h, .9, x, y - h / 2 + r * .6, z, '#3f4549'); for (const m of M) k.box(r * 1.4, .03, 1.1, (x + m.position.x) / 2, m.position.y + r * 1.05, z, '#3f4549'); const m = new T.Mesh(k.done(), propMat()); m.castShadow = true; to.add(m); } // the launcher rails
    this.units.push({ kind: u.kind, n: u.c, left: u.c, M, to, g: u.g, side: Math.sign(x || to.position.x) });
  }
  // Finds the lower surface of the wing at a distance from the centre line: height, front edge and chord
  under(ac) {
    const L = [], b = new T.Box3(); ac.root.updateMatrixWorld(true); for (const o of [...ac.root.children, ...(ac.wings || []).flatMap(w => w.root.children)]) if (o.isMesh && o.castShadow && !o.material.transparent && !o.userData.off && o.geometry.attributes.position.count > 12) { L.push(o); b.expandByObject(o); }
    const ray = new T.Raycaster(), up = V(0, 1, 0), lo = b.min.y - 2, mem = {}; ray.near = 0; ray.far = b.max.y - lo + 5; for (const o of L) o.material.side_ = o.material.side, o.material.side = T.DoubleSide;
    const done = () => { for (const o of L) if (o.material.side_ !== undefined) { o.material.side = o.material.side_; delete o.material.side_; } };
    const f = (x, mid) => { const key = Math.abs(x).toFixed(2); if (mem[key]) return mem[key]; const N = 34, H = [], z0 = b.min.z + (b.max.z - b.min.z) * .12, z1 = b.max.z - (b.max.z - b.min.z) * .12; for (let i = 0; i <= N; i++) { const z = z0 + (z1 - z0) * i / N; ray.set(V(Math.abs(x) + 1e-3, lo, z), up); const h = ray.intersectObjects(L, false)[0]; H.push(h ? h.point.y : null); }
      const st = (z1 - z0) / N; if (mid) { const i = Math.round((0 - z0) / st), y = H[clamp(i, 0, N)]; return y === null ? null : { y, z: 0, c: 2 }; } let best = null, a = -1; for (let i = 0; i <= N + 1; i++) { const on = i <= N && H[i] !== null; if (on && a < 0) a = i; if (!on && a >= 0) { if (!best || i - a > best[1] - best[0]) best = [a, i]; a = -1; } } if (!best) return null; const c = (best[1] - best[0]) * st, m = clamp(Math.round(best[0] + (best[1] - best[0]) * .42), 0, N); return mem[key] = { y: H[m] ?? H[best[0]], z: z0 + best[0] * st, c }; };
    f.done = done; return f;
  }
  // Takes one weapon off and tells where it hung, in body axes, with its shape. Bombs under the wings go before those inside
  take(kind) {
    let u = null; for (const q of this.units) if (q.kind === kind && q.left > 0 && (!u || q.left / q.n > u.left / u.n || q.left / q.n === u.left / u.n && q.side !== this.last)) u = q; if (!u) { if (kind !== 'b') return this.mis?.take(kind) || null; if (!this.bay?.left) return null; const p = this.bay.take(); p.g = this.bay.g; return p; }
    this.last = u.side; u.left--; const m = u.M[kind === 'rk' ? 0 : u.left] || u.M[0], p = m.position.clone(); if (u.to !== this.root) p.add(u.to.position); if (kind !== 'rk' || !u.left && u.n < 3) m.visible = false; p.g = u.g; return p;
  }
  // The next bomb comes out of the bay, so the doors have to be open
  get inside() { return !!this.bay?.left && !this.units.some(q => q.kind === 'b' && q.left > 0); }
  // Where the next missile of a kind hangs: 'main' or 'side' for a bay, otherwise nothing
  bayOf(kind) { if (this.units.some(q => q.kind === kind && q.left > 0)) return; const q = this.mis?.next(kind); return q && (q.a ? q.a.q > 0 ? 'sideR' : 'sideL' : 'main'); }
  get ready() { return !this.inside || this.bay.ready(); }
  step(dt) { this.bay?.step(dt); for (const q of this.pivots) { const a = q.w.rotation.y; if (a !== q.a) { q.a = a; q.h.position.copy(q.p).applyAxisAngle(UP, a).add(q.w.position); } } }
  refill() { this.bay?.fill(); this.mis?.fill(); for (const u of this.units) { u.left = u.n; for (const m of u.M) m.visible = true; } }
}
