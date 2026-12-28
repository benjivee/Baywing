// Judges a landing from what the aircraft really did: how it met the ground, how it rolled out and what it cost.
import { DEG, KT, wrapPi } from './physics.js';
import { tidy } from './contact.js';
import { U, spd, climb } from './units.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const GRADES = [[95, 'Perfect'], [85, 'Excellent'], [72, 'Good'], [55, 'Acceptable'], [35, 'Hard'], [0, 'Dangerous']];
const deg = (v, a, b) => `${Math.abs(v / DEG).toFixed(1)}°${Math.abs(v) < .05 * DEG ? '' : v > 0 ? ' ' + a : ' ' + b}`, m = v => `${Math.round(Math.max(0, v) * U.alt).toLocaleString('en')} ${U.altU}`;

// The runway an aircraft is lined up with: distance to the threshold (al < 0 is before it) and to the centreline (xt > 0 is right of it)
export function runwayFor(f, ends, wide) {
  let best = null; for (const q of ends) { if (Math.abs(wrapPi(q.crs - f.track)) > (wide ? .7 : .5)) continue; const dx = f.pos.x - q.x, dz = f.pos.z - q.z, al = dx * Math.sin(q.crs) - dz * Math.cos(q.crs), xt = dx * Math.cos(q.crs) + dz * Math.sin(q.crs); if (al > q.len + 60 || al < (wide ? -9000 : -400) || Math.abs(xt) > (wide ? Math.max(300, -al * .35) : q.w / 2 + 60)) continue; const c = Math.abs(xt) + Math.max(0, -al) * .1; if (!best || c < best.c) best = { q, al, xt, c }; } return best;
}

export class Landing {
  constructor() { this.reset(); }
  reset() { this.air = 0; this.high = 0; this.now = null; this.last = null; this.done = null; }
  // One step of the physics. o: ends (runways), carrier, surface(x, z)
  step(f, dt, o) {
    const L = this.now, hit = f.onGround || f.onWater; if (!hit) { this.air += dt; this.high = Math.max(this.high, f.agl + f.s.gear.y); this.pre = f.vs; if (!L) this.a = this.look(f); }
    if (!L) { if (hit) { if (this.air > 2.5 && (this.high > 4 || f.crashed)) this.begin(f, o); this.air = 0; this.high = 0; } return; }
    L.t += dt; const deck = o.carrier?.on && o.carrier.over(f.pos.x, f.pos.z); if (hit) { if (L.up > .12) { L.bounces++; L.bounceH = Math.max(L.bounceH, L.top); L.vs2 = Math.max(L.vs2, -this.pre); } L.up = L.top = 0; } else { L.up += dt; L.top = Math.max(L.top, f.agl + f.s.gear.y - L.h0); }
    if (L.t < 1.2 || L.up || L.t - L.lastUp < .8) { L.gf += (f.nz - L.gf) * Math.min(1, dt * 22); L.g = Math.max(L.g, L.gf); } if (L.up) L.lastUp = L.t; L.bank = Math.max(L.bank, hit ? Math.abs(f.phi) : 0); if (hit && f.contacts[0].on && f.s.gear.nose[1] < 0 && L.noseT === null) L.noseT = L.t;
    if (hit && f.gs > 8 && !L.water) { const k = o.surface(f.pos.x, f.pos.z); if (L.en && k !== 'runway' && !L.out) L.out = f.gs; if (L.en) L.xt = Math.max(L.xt, Math.abs((f.pos.x - L.en.q.x) * Math.cos(L.en.q.crs) + (f.pos.z - L.en.q.z) * Math.sin(L.en.q.crs))); if (f.contacts.some(c => c.lock)) L.locked += dt; if (f.in.brake > .1) L.braked = true; }
    if (deck && o.carrier.wire) L.wire = o.carrier.wire;
    if (f.crashed) { if (f.gone || f.still > .4 || L.t > 14) return this.end(f, 'crash'); return; } if (L.up > 5 && f.ra > 6 || L.up && f.ra > 45) return this.end(f, 'away'); if (hit && f.gs < Math.min(15, L.gs * .33 + 1.5)) return this.end(f, 'stop');
  }
  look(f) { const a = this.a || {}; a.theta = f.theta; a.phi = f.phi; a.vs = f.vs; a.gs = f.gs; a.tas = f.tas; a.ias = f.ias; a.crab = wrapPi(f.hdg - f.track); a.path = Math.atan2(-f.vs, Math.max(1, f.gs)); a.auto = f.ap.on; return a; }
  begin(f, o) {
    const a = { ...(this.a || this.look(f)) }, water = o.surface(f.pos.x, f.pos.z) === 'water' && !(o.carrier?.on && o.carrier.over(f.pos.x, f.pos.z)), en = water ? null : runwayFor(f, o.ends), on = en && Math.abs(en.xt) < en.q.w / 2 + 6 && en.al > -90;
    this.done = null; this.now = { ...a, vs: Math.max(0, -a.vs), t: 0, up: 0, top: 0, h0: f.agl + f.s.gear.y, lastUp: 0, bounces: 0, bounceH: 0, vs2: 0, g: 1, gf: 1, bank: Math.abs(a.phi), noseT: null, water, en: on ? { q: en.q, al: en.al, xt: en.xt } : null, deck: !!(o.carrier?.on && o.carrier.over(f.pos.x, f.pos.z)), wire: 0, out: 0, xt: 0, locked: 0, braked: false, up0: f.gearPos < .5 && !f.s.gear.none, hov: f.hb > .4, was: f.body.log.length, x: f.pos.x, z: f.pos.z };
  }
  end(f, how) { const r = this.done = this.last = judge(f, this.now, how); this.now = null; this.air = 0; this.high = 0; this.fresh = true; return r; }
}

// Marks out of 100 with the reason for every loss, then limits: a landing that broke something is never a good one.
export function judge(f, L, how) {
  const s = f.s, B = f.body, why = [], lose = (n, t) => { if (n >= .5) { why.push([n, t]); score -= n; } }; let score = 100, top = 100; const cap = (n, t) => { if (n < top) { top = n; why.push([200 - n, t]); } };
  const sink = s.legs ? Math.min(...s.legs.filter(q => q.main).map(q => q.sink || 3)) : 3, soft = s.navy && L.deck ? 2.6 : s.kind === 'fighter' ? 1.05 : .85, v = Math.max(L.vs, L.vs2 * .9), vr = f.vRef * KT, over = (L.ias - vr) / vr;
  const sea = L.water && s.sea && L.up0 !== false && f.gearPos < .5, belly = !L.water && !s.gear.none && (L.up0 || f.contacts.every(c => !c.on && (c.gone || f.gearPos < .5))), legs = f.contacts.map((c, n) => c.gone ? n : -1).filter(n => n >= 0), hurt = tidy(B.log.slice(L.was)), fell = how === 'crash' && !L.deck && (L.path > 14 * DEG || Math.abs(L.phi) > 50 * DEG || over > .9);
  if (fell) return { score: 0, grade: hurt[0] === 'Aircraft destroyed' ? 'Destroyed' : 'Crashed', tone: 'bad', words: L.water ? 'Water impact' : 'Impact', how, auto: false, fell, why: [], hurt, L, rows: [['Speed', spd(Math.hypot(L.gs, L.vs))], ['Descent', climb(L.vs)], ['Angle to the ground', deg(L.path, '', '').trim()], ['Nose', deg(L.theta, 'up', 'down')], ['Bank', deg(L.phi, 'right', 'left')], ['Damage', hurt.join(', ') || 'None']] };
  lose(clamp((v - soft) / Math.max(1, sink * .82 - soft), 0, 1.6) * 42, `Touched down at ${climb(v)}`); if (v > sink) v > sink * 1.25 ? cap(30, 'Far too hard for the landing gear') : cap(50, 'Harder than the landing gear is built for');
  const dn = Math.abs(L.phi) / DEG, crab = Math.abs(L.crab) / DEG; lose(clamp(dn - 1.5, 0, 20) * 1.8, `Banked ${dn.toFixed(0)}°`); if (!L.hov) lose(clamp(crab - 2.5, 0, 20) * 1.6, `Pointing ${crab.toFixed(0)}° away from the direction of travel`); if (dn > 10) cap(34, 'Dangerous bank at touchdown');
  if (!L.hov && !sea && s.gear.nose[1] < 0 && L.theta < -.8 * DEG) { lose(14, 'The nose wheel touched first'); if (L.theta < -3 * DEG) cap(45, 'Landed on the nose wheel'); }
  if (!L.hov && !L.deck) { lose(clamp((over - .1) * 90, 0, 24), `Too fast by ${spd(Math.max(0, L.ias - vr))}`); if (over > .45) cap(54, 'Much too fast'); lose(clamp((-over - .14) * 120, 0, 18), 'Too slow, close to a stall'); }
  if (L.bounces) lose(Math.min(30, L.bounces * 4 + L.bounceH * 9), L.bounces > 1 ? `Bounced ${L.bounces} times` : 'Bounced'); if (L.bounceH > 3 || L.bounces > 4) cap(54, 'Bounced high');
  if (L.deck) { if (L.wire) lose([0, 14, 5, 0, 7][L.wire], `Caught wire ${L.wire}`); else if (!s.vtol) lose(20, 'Missed the wires'); }
  else if (L.en) { lose(clamp(Math.abs(L.en.xt) - 2, 0, 14) * 1.2, `${m(Math.abs(L.en.xt))} off the centreline`); if (!L.hov) { if (L.en.al < 0) { lose(22, 'Touched down before the runway'); cap(54, 'Landed short'); } const far = L.en.al / L.en.q.len; lose(clamp((far - .28) * 70, 0, 25), 'Touched down far along the runway'); } }
  else if (!L.water) { const field = s.kind === 'light' || s.v.ref < 80; lose(field ? 12 : 30, 'Landed off the runway'); cap(field ? 71 : 50, 'Landed off the runway'); }
  if (L.out) cap(L.out > 25 ? 28 : 45, `Left the runway at ${spd(L.out)}`); if (L.locked > .6 && !s.legs?.[1]?.abs) lose(Math.min(10, L.locked * 4), 'Wheels locked while braking'); if (L.bank > 12 * DEG && !L.water) cap(45, 'Unstable on the ground');
  if (L.g > 3 && !L.deck) cap(L.g > 4.5 ? 30 : 50, `${L.g.toFixed(1)} g on landing`);
  let name = null; if (hurt.length) cap(33, 'Damage to the aircraft'); if (how === 'crash') name = 'Crash landing'; else if (legs.length) name = 'Crash landing'; else if (belly) name = 'Crash landing'; else if (L.water && !sea) name = 'Crash landing'; else if (B.lost.size && hurt.some(t => /torn off/.test(t))) name = 'Crash landing';
  if (name) top = Math.min(top, 0); score = Math.round(clamp(Math.min(score, top), 0, 100)); const grade = name || GRADES.find(g => score >= g[0])[1], tone = name ? 'bad' : score >= 72 ? 'good' : score >= 55 ? 'fair' : 'bad';
  why.sort((a, b) => b[0] - a[0]); const words = L.deck ? 'Carrier landing' : L.water ? sea ? 'Water landing' : 'Ditching' : L.hov ? 'Vertical landing' : how === 'away' ? 'Touch and go' : belly ? 'Belly landing' : 'Landing', stay = L.water || L.deck ? null : !L.en ? 'Off the runway' : L.out ? `Left it at ${spd(L.out)}` : `Yes, within ${m(L.xt)} of the centreline`;
  const wear = f.contacts.map((c, n) => [c, s.legs?.[n]]).filter(([c]) => c.hp < .97 || c.flat || c.gone), gear = s.gear.none ? null : legs.length ? `${legs.length === f.contacts.length ? 'All legs' : legs.length === 1 ? 'One leg' : legs.length + ' legs'} collapsed` : L.up0 ? 'Up' : wear.some(([c]) => c.flat) ? 'Tyre burst' : wear.length ? 'Overstressed' : 'Undamaged';
  const rows = [['Speed at touchdown', spd(L.tas)], ['Descent at touchdown', climb(L.vs)], ['Peak load', `${Math.max(1, L.g).toFixed(1)} g`], ['Nose', deg(L.theta, 'up', 'down')], ['Bank', deg(L.phi, 'right', 'left')], ['Landing angle', deg(L.path, '', '').trim()], ...(L.deck ? [['Wire', L.wire ? `${L.wire} of 4` : 'None']] : L.en ? [['Centreline', `${m(Math.abs(L.en.xt))} ${L.en.xt > 0 ? 'right' : 'left'}`], ['Past the threshold', L.en.al < 0 ? `${m(-L.en.al)} short` : m(L.en.al)]] : []), ['Bounces', L.bounces ? String(L.bounces) : 'None'], ...(stay ? [['Stayed on the runway', stay]] : []), ...(gear ? [['Landing gear', gear]] : []), ['Braking', L.water || how === 'away' ? null : L.locked > .6 ? 'Wheels locked' : L.braked ? 'Even' : 'Not used'], ['Damage', hurt.length ? hurt.join(', ') : 'None']].filter(r => r[1] !== null);
  return { score, grade, tone, words, how, auto: L.auto, rows, why: why.filter((q, i, a) => a.findIndex(p => p[1] === q[1]) === i).slice(0, 3).map(q => q[1]), hurt, L };
}

export const resultHTML = r => `<header class="${r.tone}"><small>${r.words}${r.auto ? ', flown by the autopilot' : ''}</small><strong>${r.grade}</strong>${/Crash|Destroyed/.test(r.grade) ? '' : `<em>${r.score}<i>/100</i></em>`}</header><dl>${r.rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>${r.why.length ? `<p>${r.tone === 'good' ? 'To improve' : 'What went wrong'}: ${r.why.map((t, i) => i ? t[0].toLowerCase() + t.slice(1) : t).join('; ')}.</p>` : ''}`;
