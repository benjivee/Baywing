// Everything that happens when an aircraft touches something: tyres, struts and brakes, the airframe on runway, soil and water,
// buildings, and what breaks. Forces come first; damage follows from the load on a part and the energy it had to take up.
import { strut } from './gear.js';
import { an, climb, spd } from './units.js';
import { freshHp, freshSys, cascade, cascadeTail, loseSurface, jolt, ignite } from './damage.js';
const G = 9.80665, DEG = Math.PI / 180, clamp = (x, a, b) => x < a ? a : x > b ? b : x, smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const least = (a, b) => a * b <= 0 ? 0 : Math.abs(a) < Math.abs(b) ? a : b;

// The state of the airframe. 1 is whole, 0 is gone. cut: how much of each wing is left, from the root out.
export const whole = s => ({ v: 0, cut: [1, 1], hp: { nose: 1, fuse: 1, tail: 1, roof: 1, fin: 1, ...freshHp() }, sys: freshSys(), dirty: true, eng: s.eng.y.map(() => 1), prop: s.heli ? [1, 1] : s.eng.y.map(() => 1), lost: new Set(), pts: (s.body || []).map(() => ({ E: 0, crush: 0, gone: false, on: false })), flood: 0, wet: 0, fire: 0, hitCD: 0, log: [] });
export const newWheel = () => ({ d: 0, on: false, spin: 0, skid: 0, hp: 1, gone: false, om: 0, wear: 0, flat: false, px: 0, N: 0, lock: false });

const part = { nose: 'the nose', fuse: 'the fuselage', tail: 'the tail', roof: 'the cabin roof', fin: 'the fin', wingL: 'the left wing', wingR: 'the right wing', eng: 'an engine', prop: 'a propeller' };
const note = (f, t) => { if (!f.body.log.includes(t)) f.body.log.push(t); };
const wheelName = (s, n) => n === 0 ? s.gear.nose[1] > 0 ? 'Tailwheel' : 'Nose gear' : s.gear.mains.length === 2 && Math.abs(s.gear.mains[0][0]) > .3 ? `${s.gear.mains[n - 1][0] < 0 ? 'Left' : 'Right'} main gear` : 'Main gear';

export function breakLeg(f, n, why = 'load') { const C = f.contacts[n], L = f.s.legs?.[n]; if (!C || !L || C.gone) return; C.gone = true; C.hp = 0; C.on = false; C.d = 0; f.body.v++; const name = wheelName(f.s, n); note(f, `${name} ${why === 'load' ? 'collapsed' : 'torn off'}`); f.events.push({ broke: 'gear', n, name, x: L.x, y: L.y, z: L.z, gs: f.gs }); }
// Breaks a wing at a share of its length. Whatever sits further out goes with it.
export function breakWing(f, side, at, quiet) {
  const B = f.body, w = side < 0 ? 0 : 1, s = f.s; at = Math.max(.12, at); if (B.cut[w] <= at + .02) return; const from = B.cut[w]; B.cut[w] = at; B.tw ??= f.t; B.v++; const x = at * s.b / 2, name = `${w ? 'Right' : 'Left'} wing`;
  s.body.forEach((p, i) => { if (p.x * side > x && Math.abs(p.x) > .5) B.pts[i].gone = true; }); s.eng.y.forEach((y, n) => { if (y * side > x && Math.abs(y) > s.w * .8) breakEngine(f, n, true); }); s.legs?.forEach((L, n) => { if (L.main && L.x * side > x + .1) breakLeg(f, n, 'wing'); });
  B.lost.add(w ? 'wingR' : 'wingL'); cascade(f, w, at); note(f, at < .5 ? `${name} torn off` : `${name}tip torn off`); f.events.push({ broke: 'wing', side, at, from, name, quiet, x: side * (x + from * s.b / 2) / 2, y: 0, z: 0, gs: f.gs });
}
export function breakTail(f) { const B = f.body; if (B.lost.has('tail')) return; B.lost.add('tail'); B.hp.tail = B.hp.fin = 0; cascadeTail(f); B.v++; f.s.body.forEach((p, i) => { if (p.part === 'tail' || p.part === 'fin') B.pts[i].gone = true; }); note(f, 'Tail torn off'); f.events.push({ broke: 'tail', name: 'Tail', x: 0, y: 0, z: f.s.L * .42, gs: f.gs }); }
export function breakEngine(f, n, off) { const B = f.body, s = f.s; if (B.lost.has('eng' + n) || !off && f.eng[n].broken) return; B.eng[n] = 0; f.eng[n].fail = f.eng[n].broken = true; B.sys.on = true; B.v++; if (off) { f.eng[n].fire = f.eng[n].oilLeak = f.eng[n].coolLeak = 0; B.lost.add('eng' + n); s.body.forEach((p, i) => { if (p.n === n) B.pts[i].gone = true; }); } note(f, s.eng.n > 1 ? `Engine ${n + 1} ${off ? 'torn off' : 'destroyed'}` : 'Engine destroyed'); f.events.push({ broke: 'eng', n, off, name: `Engine ${n + 1}`, x: s.eng.y[n], y: 0, z: 0, gs: f.gs }); }
export const rotorName = (s, n) => s.heli.tandem ? n ? 'Rear rotor' : 'Front rotor' : s.heli.coax ? n ? 'Upper rotor' : 'Lower rotor' : n ? 'Tail rotor' : 'Main rotor';
const turning = (f, n) => f.s.heli ? f.rpm > .12 : f.eng[n].n1 > 12;
export function breakProp(f, n) { const B = f.body; if (!B.prop[n]) return; B.prop[n] = 0; B.sys.on = true; const H = f.s.heli; if (!H) f.eng[n].fail = f.eng[n].broken = true; B.v++; f.s.body.forEach((p, i) => { if (p.part === 'prop' && p.n === n) B.pts[i].gone = true; }); if (H) { const name = rotorName(f.s, n), p = n ? H.hub2 ? [0, ...H.hub2] : H.tr : [0, ...H.hub]; note(f, `${name} destroyed`); f.events.push({ broke: 'prop', n, name, x: p[0], y: p[1], z: p[2], gs: f.gs }); return; }
  note(f, f.s.eng.n > 1 ? `Propeller ${n + 1} destroyed` : 'Propeller destroyed'); f.events.push({ broke: 'prop', n, name: 'Propeller', x: f.s.eng.y[n], y: 0, z: f.s.eng.n > 1 ? 0 : -f.s.L * .45, gs: f.gs }); }
// Can it still fly? Used to decide whether a flight can go on
export const flyable = f => { const B = f.body, s = f.s; return !f.crashed && B.cut[0] > .8 && B.cut[1] > .8 && !B.lost.has('tail') && B.hp.fuse > .35 && B.hp.nose > .3 && (s.eng.type === 'rocket' || s.glide || f.eng.some(e => !e.broken)) && !f.contacts.some(c => c.gone) && B.flood < .05; };
// The damage in plain words, without the steps that led to it
export function tidy(log) { if (log.includes('Aircraft destroyed')) return ['Aircraft destroyed']; const end = / (collapsed|torn off|destroyed|gave way|damaged|tyre burst)$/, worst = {}; for (const t of log) { const k = t.replace(end, '').replace('wingtip', 'wing'), w = /damaged$/.test(t) ? 1 : /burst$/.test(t) ? 2 : 3; if (!worst[k] || w >= worst[k][0]) worst[k] = [w, t]; } let L = Object.values(worst).map(q => q[1]); if (L.some(t => /^Engine \d/.test(t))) L = L.filter(t => t !== 'Engine damaged'); if (L.includes('Left main gear collapsed') && L.includes('Right main gear collapsed')) L = [L.includes('Nose gear collapsed') ? 'Landing gear collapsed' : 'Main gear collapsed', ...L.filter(t => !/gear collapsed/.test(t) || t === 'Nose gear collapsed' && !L.includes('Nose gear collapsed'))]; if (L.includes('Left wing torn off') && L.includes('Right wing torn off')) L = ['Both wings torn off', ...L.filter(t => !/wing torn off/.test(t))]; return L; }
export const partWord = (f, b) => part[b];

// Slope of the ground under the aircraft. A step, such as the edge of a deck, is not a slope.
function slope(f) { if ((f.slN = (f.slN || 0) + 1) % 4 !== 1 && f.sl) return f.sl; const e = f.env, p = f.pos, h = f.ground, o = f.sl ||= [0, 0], r = 3; o[0] = clamp(least(e.height(p.x + r, p.z) - h, h - e.height(p.x - r, p.z)) / r, -4, 4); o[1] = clamp(least(e.height(p.x, p.z + r) - h, h - e.height(p.x, p.z - r)) / r, -4, 4); if (Math.abs(o[0]) + Math.abs(o[1]) < .012) o[0] = o[1] = 0; return o; }

// Tyre on the ground. Gives the force along the wheel and across it, and turns the wheel.
function tyre(f, L, C, N, vl, vt, soft, br, dt) {
  const s = f.s, e = f.env, wet = e.wet || 0, ice = e.ice || 0, jet = s.kind === 'fighter' && s.eng.type !== 'prop', sp = Math.abs(vl), aqua = wet > .5 ? 1 - .5 * smooth(35, 75, sp) : 1;
  const top = (L.skid ? s.heli ? .32 : .42 : .78) * (1 - .55 * soft) * (1 - .5 * wet) * (1 - .78 * ice) * aqua, slide = top * (.74 - .14 * smooth(20, 70, sp)), roll = L.skid ? s.heli ? .28 : .38 : .014 + soft * (.045 + .02 * Math.min(2, s.mass.max / 1e5)) + (C.flat ? .12 : 0);
  const nominal = L.share * f.mass * G; let want = br * L.brake * nominal * 1.08; if (L.abs || f.ap.on || f.landedAuto) want = Math.min(want, .9 * top * N); // anti-skid eases the brake before the wheel stops turning
  let fl; const slip = vl - C.om; C.lock = false; if (L.abs && C.slide) want = 0;
  if (sp < 1.5) { C.om = vl; fl = -(roll * N + Math.min(want, top * N)) * clamp(vl / .35, -1, 1); C.slide = false; }
  else if (Math.abs(slip) > .18 * sp || want > top * N) { // the rubber slides: the wheel is still spinning up, or the brake holds it
    const F = slide * N * (Math.abs(slip) > .02 * sp ? Math.sign(slip) : Math.sign(vl)), dv = (F - Math.sign(C.om || vl) * want) / L.mw * dt; let om = C.om + dv; if (want < slide * N && (om - vl) * (C.om - vl) < 0) om = vl; if (want > slide * N && om * vl < 0) om = 0; C.om = om; fl = -F - roll * N * Math.sign(vl); C.slide = true; C.lock = Math.abs(om) < .15 * sp;
    if (C.lock && !L.skid && !soft && wet < .3) { C.wear += sp * dt * Math.min(1.5, N / nominal); if (C.wear > 75 && !C.flat) { C.flat = true; f.events.push({ burst: L.n, name: wheelName(s, L.n) }); note(f, `${wheelName(s, L.n)} tyre burst`); } }
  } else { C.om = vl * (1 - .1 * want / Math.max(1, top * N)); fl = -(want + roll * N) * Math.sign(vl); C.slide = false; }
  // Across the wheel. Whatever the tyre spends on braking is missing here, and a locked wheel hardly steers at all.
  const side = (jet ? .56 - .18 * smooth(25, 58, f.gs) : .72 - .25 * smooth(25, 58, f.gs)) * (1 - .35 * wet) * (1 - .55 * ice) * (1 - .15 * soft) * (C.flat ? .55 : 1), used = Math.min(1, Math.abs(fl) / Math.max(1, top * N)), left = C.lock ? .35 : Math.sqrt(1 - .75 * used * used);
  return [fl, -N * side * left * Math.tanh(vt / (.45 + .085 * sp))];
}

// Landing gear, wing tips, belly and everything else against ground and water. arm(x,y,z,fx,fy,fz) applies a force, pt(x,y,z) gives a
// point of the airframe with its speed. Returns how many points carry weight.
export function contact(f, dt, arm, pt) {
  const s = f.s, g = s.gear, env = f.env, i = f.in, B = f.body, m = f.mass; let wow = 0, load = 0, hard = 0; f.gearN = 0; const [gx, gz] = slope(f), nl = 1 / Math.hypot(1, gx, gz), yaw = i.yaw;
  if (f.gearPos > .85 && s.legs) {
    const L0 = s.legs[0], wb_ = Math.abs(g.mains[0][1] - g.nose[1]), ns = L0.share, fx = f.f.x, fz = f.f.z, l = Math.hypot(fx, fz) || 1, held = f.park || f.crashed, tail = g.nose[1] > 0 && g.rest > 0 && !held;
    // not sharper than the wheels can hold, or than a narrow track can take, at this speed
    const lim = Math.atan(Math.min(3.6, 5.2 * Math.abs(g.mains[0][0] / g.y) * (1 - ns)) * wb_ / Math.max(9, f.gs * f.gs)), st = clamp(yaw * g.steer * clamp(1 - (f.gs - 4) / 45, .07, 1), -lim, lim) * (g.nose[1] > 0 ? -1 : 1);
    for (const L of s.legs) {
      const C = f.contacts[L.n]; C.N = 0; if (C.gone) continue; const o = pt(L.x, L.y, L.z), h = env.height(o.x, o.z); let d = h - o.y - (C.flat ? L.r * .3 : 0); if (d <= 0) { C.on = false; C.d = 0; C.skid = 0; C.px = 0; C.om *= 1 - dt * .15; C.slide = C.lock = false; continue; }
      const kind = env.surface(o.x, o.z), soft = kind === 'runway' ? 0 : 1, vn = -(o.vy - gx * o.vx - gz * o.vz);
      if (kind === 'water') { wade(f, L, C, o, d, arm, dt); continue; }
      if (soft) { const q = Math.min(1, f.gs / 12) * .012 * (1 + L.r); d = Math.max(.001, d + q * (Math.sin(o.x * 1.31 + o.z * .77) + Math.sin(o.z * 1.73 - o.x * .41))); if (f.gs > 8) f.shake = Math.max(f.shake, .35); } // grass is never flat
      if (!C.on) { C.touch = vn; C.skid = Math.min(1, Math.abs(f.gs - C.om) / 60); f.events.push(L.main ? 'touch' : 'nose'); f.td0 = f.td0 ?? f.t; }
      C.on = true; C.d = Math.min(d, L.stroke); wow++;
      const N = Math.max(0, strut(L, Math.min(d, L.stroke * 1.6)) + (vn > 0 ? L.cc : L.cr) * vn), a = L.main ? 0 : st, dx = (fx * Math.cos(a) - fz * Math.sin(a)) / l, dz = (fz * Math.cos(a) + fx * Math.sin(a)) / l, vl = o.vx * dx + o.vz * dz, vt = -o.vx * dz + o.vz * dx;
      let br = L.main ? Math.max(i.brake * (f.fx?.brake ?? 1), held ? 1 : 0) : 0; if (br > .05 && L.side && !held && !f.ap.on && Math.abs(yaw) > .15) br *= yaw * L.side >= 0 ? 1 : 1 - .85 * Math.abs(yaw); // one brake more than the other turns the aircraft
      if (tail && br && f.assist) br *= smooth(.3, .75, f.theta / g.rest); // a tailwheel aircraft goes over on its nose if the brakes are held hard, so the helper eases them as the tail comes up
      const [fl, ft] = tyre(f, L, C, N, vl, vt, soft, br, dt); arm(L.x, L.y, L.z, dx * fl - dz * ft, N, dz * fl + dx * ft); C.N = N; load += N; f.gearN += N;
      C.skid = C.slide ? 1 : Math.max(0, C.skid - dt * 1.6);
      // What the leg has to carry: weight, side load and drag together. Past its limit it bends, past its ultimate load it folds.
      const all = Math.hypot(N, 1.3 * ft, .9 * fl), weak = .45 + .55 * C.hp, x = (all / weak - L.lim) / (L.ult - L.lim); if (all < L.lim * .6) C.px = 0; if (x > C.px) { C.hp -= (x - C.px) * .8; C.px = x; if (C.hp < .85 && !C.bent) { C.bent = true; note(f, `${wheelName(s, L.n)} damaged`); f.events.push({ strained: L.n, name: wheelName(s, L.n) }); } if (x >= 1 || C.hp <= 0) { breakLeg(f, L.n); f.shake = 1; } }
    }
  } else f.contacts.forEach(c => { c.on = false; c.d = 0; c.N = 0; });
  // Wheels that are still on their way down are not locked: they give way as soon as weight comes on them
  if (f.gearPos > .25 && f.gearPos <= .85 && s.legs && !g.fixed) for (const L of s.legs) { const C = f.contacts[L.n]; if (C.gone) continue; const e = clamp((f.gearPos - .17) / .62, 0, 1), o = pt(L.x, L.y * (.35 + .65 * e), L.z), h = env.height(o.x, o.z), d = h - o.y; if (d <= 0 || env.surface(o.x, o.z) === 'water') continue; const N = Math.min(.3 * L.share * m * G, 4 * d * L.share * m * G); arm(L.x, L.y, L.z, -Math.sign(o.vx) * N * .3, N, -Math.sign(o.vz) * N * .3); if (d > .18) breakLeg(f, L.n); }
  if (s.sea && f.gearPos < .15 && B.flood < .5) wow += float(f, dt, arm, pt, wow);
  let slide = 0, wetN = 0; const top = Math.max(f.ground + 5, f.ground + (Math.abs(gx) + Math.abs(gz)) * f.reach), pts = s.body;
  for (let n = 0; n < pts.length; n++) {
    const p = pts[n], P = B.pts[n]; if (P.gone) continue; const o = pt(p.x, p.y, p.z); if (o.y > top) { P.on = false; continue; } const h = env.height(o.x, o.z), d0 = h - o.y; if (d0 <= 0) { P.on = false; continue; }
    const kind = env.surface(o.x, o.z), sp = Math.hypot(o.vx, o.vy, o.vz);
    if (kind === 'water') { if (s.sea && f.gearPos < .15 && B.flood < .05 && p.part !== 'nose' && p.part !== 'roof') continue; wetN++; splash(f, p, P, o, d0, sp, arm, dt); continue; }
    const vn = -(o.vy - gx * o.vx - gz * o.vz) * nl, d = d0 * nl - P.crush, first = !P.on; P.on = true; if (d <= 0) continue; wow++;
    if (first && vn > 1) f.events.push({ knock: p.part, v: vn, sp, x: o.x, y: h, z: o.z, soft: kind !== 'runway' });
    if (p.part === 'prop') { if (turning(f, p.n) || vn > 1) breakProp(f, p.n); else P.gone = true; continue; }
    if (!first ? false : vn > 16 + 3.5 * Math.min(4, s.h) && /nose|fuse|roof|tail/.test(p.part)) return smash(f, o, vn, sp, kind);
    let N = p.k * d * (1 - .65 * smooth(0, .5, -vn)) + p.c * vn; /* bent metal does not spring back */ if (P.crush > p.crush) N *= 6; const Y = P.crush > p.crush ? p.yield * 7 : p.yield;
    if (N > Y) { N = Y; if (vn > 0) { P.crush += vn * dt; harm(f, p, P, Y * vn * dt, vn, sp, kind); if (P.gone) continue; } } if (N <= 0) continue;
    // Metal on concrete slides, soil gives way and digs in
    const tx = o.vx - gx * nl * vn, ty = o.vy + nl * vn, tz = o.vz - gz * nl * vn, tv = Math.max(.6, Math.hypot(tx, ty, tz)), mu = kind === 'runway' ? .42 : .5 + .25 * Math.min(1, P.crush * 2 + d) * smooth(4, 30, sp), T = -N * mu / tv; load += N; slide = Math.max(slide, tv);
    if (kind === 'runway' ? tv > 6 : tv > 9) harm(f, p, P, N * tv * dt * (kind === 'runway' ? .0016 : .004), 0, sp, kind); // skin wears away while it slides
    arm(p.x, p.y, p.z, -gx * nl * N + T * tx, nl * N + T * ty, -gz * nl * N + T * tz);
    if (!f.scrape) f.events.push(p.part === 'tail' && f.gearPos > .8 && !f.contacts.some(c => c.gone) ? 'tailstrike' : 'scrape'); f.scrape = .5; f.scr = P; (f.scrapes ||= []).length < 8 && f.scrapes.push(n); f.shake = Math.max(f.shake, Math.min(1, .25 + tv / 60));
  }
  if (wow && !f.crashed && (B.cut[0] < .5 || B.cut[1] < .5 || B.lost.has('tail'))) wreck(f, `${B.lost.has('tail') ? 'The tail' : B.cut[0] < .5 && B.cut[1] < .5 ? 'Both wings' : B.cut[0] < .5 ? 'The left wing' : 'The right wing'} came off and the aircraft broke up on the ground at ${spd(f.gs)}.`);
  f.slide = slide; f.onWater = wetN; if (wetN) wow++;
  if (f.scrape) f.scrape = Math.max(0, f.scrape - dt);
  hard = load / (m * G); f.hitG = (f.hitG || 0) + (hard - (f.hitG || 0)) * Math.min(1, dt * 60); f.gearG = f.gearN / (m * G);
  if (f.hitG > 27 && !f.crashed) wreck(f, `The impact was too violent to survive: about ${Math.round(f.hitG)} g.`);
  if (f.pos.y < f.ground - 1 - s.h * .5 && env.surface(f.pos.x, f.pos.z) !== 'water') return smash(f, f.pos, Math.max(25, -f.vel.y), f.vel.length(), 'ground');
  if (B.fire <= 0 && f.fuel > 0 && f.slide > 12 && (B.hp.fuse < .55 || B.cut[0] < .6 || B.cut[1] < .6) && Math.random() < dt * .5) { B.fire = 1; note(f, 'Fuel fire'); ignite(f, B.cut[0] < .6 ? 'L' : B.cut[1] < .6 ? 'R' : 'C', .4); f.events.push({ fire: 1 }); }
  return wow;
}

// What the ground does to a point of the airframe shows on the part of the damage model it belongs to
function hurtPart(B, k, p, h) { B.sys.on = B.dirty = true; h = Math.max(0, h); const low = id => { if (B.hp[id] > h) B.hp[id] = h; }; if (k === 'wingL' || k === 'wingR') { const n = `w${k[4]}`; if (p.at === 1) low(n + 2); else { low(n + 0); low(n + 1); } } else if (k in B.hp) low(k); }
// Energy goes into a part until it gives way. What happens then depends on the part.
export function harm(f, p, P, E, vn, sp, kind) {
  const B = f.body, s = f.s, k = p.part, was = P.E; P.E += E / p.cap; const h = 1 - P.E; hurtPart(B, k, p, h); if (E / p.cap > .0004 && /nose|fuse|tail|wing/.test(k)) jolt(f, E / p.cap * .9); if (p.n !== undefined && k === 'eng') B.eng[p.n] = Math.min(B.eng[p.n], h);
  if (was < .12 && P.E >= .12 && P.E < 1) { note(f, `${part[k].replace(/^(the|an|a) /, '').replace(/^./, c => c.toUpperCase())} damaged`); B.v++; } if (P.E < 1) return;
  if (k === 'wingL' || k === 'wingR') { breakWing(f, k === 'wingL' ? -1 : 1, p.at === 1 ? clamp(.86 - sp / 160, .45, .82) : .26); P.gone = true; } else if (k === 'tail' || k === 'fin') { if (k === 'fin') { P.gone = true; loseSurface(f, 'fin'); } else breakTail(f); }
  else if (k === 'eng') breakEngine(f, p.n, true); else if (!f.crashed) { const nose = k === 'nose'; if (sp > 18 && vn > 6) split(f); wreck(f, kind === 'water' ? `${nose ? 'The nose dug into the water' : 'The fuselage broke'} at ${spd(sp)}.` : nose ? `The aircraft hit nose first at ${spd(sp)} and the cockpit was crushed.` : k === 'roof' ? 'The aircraft came to rest upside down and the cabin was crushed.' : `The fuselage broke on impact at ${spd(sp)}, sinking at ${climb(Math.max(vn, f.td?.v || 0))}.`); }
}
const split = f => { if (f.body.lost.has('tail')) return; breakTail(f); };
// The flight is over, but the wreck goes on moving until it has spent its energy
export function wreck(f, why) { f.crash(why); }
// So much speed into the ground that nothing holds together
export function smash(f, o, vn, sp, kind) { const s = f.s, dive = Math.asin(clamp(-f.vel.y / Math.max(1, f.vel.length()), -1, 1)) / DEG; f.body.log.push('Aircraft destroyed'); f.events.push({ smash: vn, sp, x: o.x, y: Math.max(o.y, f.ground), z: o.z, water: kind === 'water' }); f.gone = true; if (!f.crashed) f.crash(kind === 'water' ? `You hit the water at ${spd(sp)}. At that speed it is as hard as rock.` : f.torn || f.t - (f.body.tw ?? f.t) > 1 ? `The aircraft fell out of control and hit the ground at ${spd(sp)}.` : dive > 25 ? `You dived into the ground at ${spd(sp)}.` : Math.abs(f.phi) > 60 * DEG ? `You hit the ground on your side at ${spd(sp)}.` : `You flew into the ground at ${spd(sp)}.`); void s; return 1; }

// A wheel that goes through the water drags hard. That is why a landplane with its gear down noses over.
function wade(f, L, C, o, d, arm, dt) { C.on = false; C.d = 0; const sp = Math.hypot(o.vx, o.vy, o.vz); if (sp < .3) return; const A = L.r * L.r * 1.5 * Math.min(1, d / L.r) * (L.main ? 1.4 : 1), F = Math.min(500 * A * sp * sp, .25 * L.share * f.mass * sp / dt); arm(L.x, L.y, L.z, -F * o.vx / sp, -F * o.vy / sp * .5, -F * o.vz / sp); if (F > L.lim * 1.1) breakLeg(f, L.n, 'water'); if (!f.body.wet) f.events.push({ ditch: -f.vs, gs: f.gs, wheels: true }); f.body.wet = 1; }

// Airframe in the water: slam, lift from skimming, drag and what is left of the buoyancy
function splash(f, p, P, o, d, sp, arm, dt) {
  const B = f.body, s = f.s, vn = -o.vy, w = Math.min(1, d / .35), tip = p.part[0] === 'w' || p.part === 'fin', hs = Math.hypot(o.vx, o.vz), first = !P.on; P.on = true;
  if (!B.wet) { f.events.push({ ditch: -f.vs, gs: f.gs }); } B.wet = 1; if (first && vn > 1.5) f.events.push({ plunge: vn, sp, x: o.x, z: o.z });
  if (first && (vn > 20 + 3 * Math.min(4, s.h) || sp > 125 && vn > 9) && !tip) return smash(f, o, vn, sp, 'water');
  if (p.part === 'prop') { if (turning(f, p.n)) breakProp(f, p.n); return; }
  const A = p.A, slam = vn > 0 ? 650 * A * vn * vn * w : 0, skim = tip ? 0 : 500 * A * (p.part === 'nose' ? .13 : .07) * hs * hs * w * smooth(-.3, .06, f.theta), vol = f.mass / 1000 * 2.3 / f.wetPts * (1 - B.flood), buoy = 1000 * G * vol * clamp(d / (s.h * .5), 0, 1.2), drag = .22 * skim + 500 * A * (tip ? .5 : .1 + .55 * Math.max(0, -f.theta - .06)) * w * Math.min(1, d) * hs * hs;
  let N = Math.min(slam + skim, .3 * p.m * Math.abs(vn) / dt + p.m * G * 4); if (N > p.yield) { harm(f, p, P, p.yield * vn * dt, vn, sp, 'water'); N = p.yield; if (P.gone) return; } if (p.part === 'eng' && hs > 25 && d > .5) { breakEngine(f, p.n, true); return; } if (tip && hs > 18 && d > .5) harm(f, p, P, Math.min(drag, p.yield) * hs * dt * .4, vn, sp, 'water'); if (P.gone) return;
  const D = Math.min(drag, .25 * p.m * hs / dt, p.m * G * 9), l = Math.max(.5, hs); arm(p.x, tip ? p.y : p.y * .35, p.z, -D * o.vx / l - o.vx * p.m * .25, N + buoy - o.vy * p.m * (vn < 0 ? 2.2 : 1.2), -D * o.vz / l - o.vz * p.m * .25); f.shake = Math.max(f.shake, Math.min(1, sp / 50)); if (tip) return; B.flood = Math.min(1, B.flood + dt / f.wetPts * (.022 + .1 * (1 - B.hp.fuse) + .08 * (1 - B.hp.nose) + (B.lost.has('tail') ? .12 : 0)));
}
// Hull and floats of a seaplane
function float(f, dt, arm, pt, wow0) {
  const s = f.s, env = f.env, m = f.mass, i = f.in, r = f.w[2]; let wow = 0; for (const c of s.sea.pts) {
    const o = pt(c[0], c[1], c[2]), d = env.height(o.x, o.z) - o.y; if (d <= 0 || env.surface(o.x, o.z) !== 'water') continue; const vn = -o.vy, sp = Math.hypot(o.vx, o.vz);
    if (!f.onGround && !wow && !wow0 && f.air > .9) f.events.push('splash'); if (vn > 5.5) { f.body.hp.fuse = Math.min(f.body.hp.fuse, .5); note(f, 'Hull burst'); f.body.flood = Math.max(f.body.flood, .1); f.body.v++; if (vn > 8) wreck(f, `You hit the water too hard, at ${climb(vn)}, and the hull burst.`); }
    wow++; const K = c[3] * s.mass.max * G / .55, N = clamp(K * Math.min(d, 1.6) + .9 * Math.sqrt(K * c[3] * m) * vn, 0, m * G * 3), l = Math.max(.6, sp), D = N * (.05 + .05 * Math.min(1, sp / 12) * (sp < 25 ? 1 : 25 / sp)) + (i.reverse ? N * .1 : 0), lat = o.vx * f.r.x + o.vz * f.r.z;
    arm(c[0], c[1], c[2], -D * o.vx / l - f.r.x * N * .5 * Math.tanh(lat / 2), N, -D * o.vz / l - f.r.z * N * .5 * Math.tanh(lat / 2)); if (sp > 1) f.seaN += i.yaw * N * .03 * s.b * Math.min(1, 6 / sp) - r * s.I[2] * .3;
  } return wow;
}

const q3 = { x: 0, y: 0, z: 0 };
// Two aircraft touch. Both get the same push, so the lighter one moves more, and speed and weight decide what breaks
function clash(f, n, p, o, h) {
  const B = f.body, s = f.s, v = f.vel, rx = o.vx - h.v.x, ry = o.vy - h.v.y, rz = o.vz - h.v.z, sp = Math.hypot(rx, ry, rz); if (sp < .4) return false; let dx = h.p.x - o.x, dz = h.p.z - o.z; const l = Math.hypot(dx, dz) || 1; dx = dx / l * .4 + rx / sp; dz = dz / l * .4 + rz / sp; let dy = Math.max(-.2, ry / sp) + .16; const q = Math.hypot(dx, dy, dz); dx /= q; dy /= q; dz /= q; const vn = rx * dx + ry * dy + rz * dz; if (vn < .3) return false;
  const J = 1.2 * vn / (1 / p.m + 1 / h.m), felt = vn * Math.min(1, 2 * h.m / (h.m + p.m)), at = new f.vel.constructor(o.x, o.y, o.z), push = at.clone().set(dx * J, dy * J, dz * J), tip = p.part === 'wingL' || p.part === 'wingR'; h.push(push, at, vn * Math.min(1, 2 * p.m / (h.m + p.m)));
  f.events.push({ knock: p.part, v: vn, sp, x: o.x, y: o.y, z: o.z, metal: true }); f.shake = Math.max(f.shake, Math.min(1, felt / 15)); f.struck = h.name; v.x -= dx * J / f.mass; v.y -= dy * J / f.mass * .5; v.z -= dz * J / f.mass; f.w[2] += Math.sign(p.x) * Math.min(.9, Math.abs(p.x) * J / s.I[2]); f.w[0] += Math.sign(p.x) * Math.min(.5, Math.abs(p.x) * J * .15 / s.I[0]);
  if (felt < 5) return true; if (tip) { breakWing(f, p.x < 0 ? -1 : 1, p.at === 1 ? .7 : .24); return true; } if (p.part === 'eng') { breakEngine(f, p.n, true); return true; } if (p.part === 'fin') { B.pts[n].gone = true; loseSurface(f, 'fin'); return true; } if (p.part === 'tail' && felt > 12) { breakTail(f); return true; }
  if (felt > 55) { f.body.log.push('Aircraft destroyed'); f.events.push({ smash: sp, sp, x: o.x, y: o.y, z: o.z, wall: true }); f.gone = true; if (!f.crashed) f.crash(`You hit another aircraft, ${an(h.name)}, at ${spd(sp)}.`); return true; }
  B.hp.nose = Math.min(B.hp.nose, 1 - felt / 45); B.v++; note(f, 'Nose damaged'); if (s.eng.type === 'prop' && Math.abs(s.eng.y[0]) < .3) breakProp(f, 0); if (felt > 24 && !f.crashed) wreck(f, `You hit another aircraft, ${an(h.name)}, at ${spd(sp)}.`); return true;
}
// Buildings and other solid things. Checked for the nose, the tail and both wing tips.
export function structures(f, pt) {
  const B = f.body, s = f.s; if (!f.env.hit || (B.hitCD -= 1) > 0) return; B.hitCD = 4; const P = s.body, sp = f.vel.length();
  for (let n = 0; n < P.length; n++) { const p = P[n]; if (B.pts[n].gone || p.part === 'prop' && !(s.heli && f.rpm > .12) || p.part === 'roof') continue; const o = pt(p.x, p.y, p.z); q3.x = o.x; q3.y = o.y; q3.z = o.z; const other = f.env.hit(q3); if (!other) continue; if (other.push) { if (clash(f, n, p, o, other)) return; continue; } const v = f.vel, tip = p.part === 'wingL' || p.part === 'wingR';
    f.events.push({ knock: p.part, v: sp, sp, x: o.x, y: o.y, z: o.z, wall: true }); f.shake = 1; if (p.part === 'prop') { breakProp(f, p.n); continue; }
    if (tip && sp > 9) { breakWing(f, p.x < 0 ? -1 : 1, p.at === 1 ? .6 : .2); const k = p.at === 1 ? .06 : .16; v.multiplyScalar(1 - k); f.w[2] += Math.sign(p.x) * k * sp * p.m / f.mass * 1.6 / Math.max(4, s.b * .3) * 4; return; }
    if (p.part === 'eng' && sp > 9) { breakEngine(f, p.n, true); v.multiplyScalar(.92); return; } if (p.part === 'fin' && sp > 9) { B.pts[n].gone = true; loseSurface(f, 'fin'); return; }
    if (sp > 34) { const w = `You flew into a structure at ${spd(sp)}.`; f.body.log.push('Aircraft destroyed'); f.events.push({ smash: sp, sp, x: o.x, y: o.y, z: o.z, wall: true }); f.gone = true; if (!f.crashed) f.crash(w); return; }
    // slow: it stops there, with a crushed nose
    B.hp.nose = Math.min(B.hp.nose, 1 - sp / 24); if (sp > 3) { B.v++; note(f, 'Nose damaged'); } v.multiplyScalar(-.12); f.w[0] *= .3; f.w[1] *= .3; f.w[2] *= .3; for (let k = 0; k < (s.heli ? 2 : f.eng.length); k++) if (s.eng.type === 'prop' && sp > 3) breakProp(f, k); if (sp > 20 && !f.crashed) wreck(f, `You hit a structure at ${spd(sp)}.`); return; }
}

// Rudder that keeps an aircraft on the centreline while it slows down after an automatic landing, in side wind too.
// L: the runway, { x, z, crs }. It asks for a small angle towards the line, damps the swing, and learns what the wind takes.
const wrapPi = a => Math.atan2(Math.sin(a), Math.cos(a));
export function keepLine(f, L, dt) {
  const x = (f.pos.x - L.x) * Math.cos(L.crs) + (f.pos.z - L.z) * Math.sin(L.crs), V = Math.max(8, f.gs), want = clamp(-x / (V * 6), -.06, .06), t = wrapPi(f.track - L.crs), h = wrapPi(f.hdg - L.crs), e = want - t * .6 - h * .4, lim = Math.min(.8, 45 / Math.max(1, f.gs));
  f.lineI = clamp((f.lineI || 0) + (Math.abs(e) < .07 ? e : 0) * dt, -.35, .35); return clamp(e * 5 + f.lineI - f.w[2] * 5, -lim, lim);
}
