// Can this aircraft use this airport? Three separate questions, each with its own answer and its own words:
//   runway   is there a runway long, wide, firm and low enough, at this weight and in this weather
//   use      is it the kind of airport such an aircraft goes to (airline airport, air base, airstrip)
//   history  did the type really fly there, or in that country
// The figures and lists are in profiles.js. This file knows nothing of the screen, so the tests run it as it is.
import { PROFILES, RULES, HUBS, MILITARY, MIL_NAME } from './profiles.js';
import { alt } from '../units.js';
const { min, max, pow, abs, sin, cos, round } = Math, clamp = (x, a, b) => min(b, max(a, x));
export const KIND = { hub: 'Slot-controlled hub', intl: 'Major airport', reg: 'Regional airport', ga: 'General aviation airport', strip: 'Unpaved airstrip', mil: 'Military airfield', sea: 'Seaplane base' };
const MANY = { hub: 'slot-controlled hubs', intl: 'major airports', reg: 'regional airports with airline flights', ga: 'general aviation airports', strip: 'unpaved airstrips', mil: 'military airfields', sea: 'seaplane bases' };
export const SURFACE = { a: 'asphalt', c: 'concrete', g: 'grass', d: 'earth', v: 'gravel', w: 'water', s: 'snow or ice', u: 'not listed' }, COND = { e: 'excellent', g: 'good', f: 'fair', p: 'poor', x: 'failed' };
export const the = (s, big) => s.id === 'conc' ? s.short : `${big ? 'The' : 'the'} ${s.short}`; // Concorde has no article
const PAVED = /^[ac]$/, SHORT = r => [r.le, r.he].filter(Boolean).join('/') || '?', and = (L, w = 'and') => L.length < 2 ? L.join('') : `${L.slice(0, -1).join(', ')} ${w} ${L.at(-1)}`, codeOf = a => a.icao || a.id;

// The full profile: the rules of the category, then the line of the aircraft. New aircraft without a line get estimated distances
const memo = {};
export function profileOf(s) {
  const c = memo[s.id]; if (c?.src === (PROFILES[s.id] || 0) && c.s === s) return c.p; const row = PROFILES[s.id] || { est: 1 }, base = RULES[s.cat] || RULES.spc, p = { ...base, ...row }, v = s.v.ref; p.ld ??= round(clamp(v * v * .1 + 200, 200, 3000)); if (p.to === undefined && !s.drop) p.to = round(clamp(v * v * .13 + 200, 200, 3500));
  p.at = p.at.split(' '); p.best = p.best.split(' ').filter(Boolean); for (const k of ['only', 'cc', 'not', 'home']) p[k + '_'] = p[k] && new Set(p[k]); p.none = !!s.gear?.none; memo[s.id] = { src: PROFILES[s.id] || 0, s, p }; return p;
}

// ---- Airports ----
export const military = a => a.mil || MILITARY.has(codeOf(a)) || MILITARY.has(a.id) || MIL_NAME.test(a.name);
export function kindsOf(a) {
  if (a.kinds) return a.kinds; const K = [], land = a.rw.filter(r => r.s !== 'w'), mil = military(a), paved = land.some(r => PAVED.test(r.s)); if (mil) K.push('mil');
  if (HUBS.has(codeOf(a))) K.push('hub'); else if (a.type === 'W') K.push('sea'); else if (a.type === 'L' && (!mil || a.sched)) K.push('intl'); else if (a.sched) K.push('reg'); else if (!mil) K.push(land.length && !paved && land.some(r => r.s !== 'u') ? 'strip' : 'ga'); return a.kinds = K;
}
// Length of a runway: as listed, else measured between its surveyed ends
const LEN = r => r.len || (r.ok && r.a && r.b ? 6371000 * Math.hypot(r.b[0] - r.a[0], (r.b[1] - r.a[1]) * cos(r.a[0])) : 0);

// ---- Distances ----
// Air at the runway. c: { dT degrees over standard, qnh hPa, wet 0..1, ice 0..1 }
export const airAt = (elev = 0, c = {}) => { const T0 = 288.15 - .0065 * elev, T = T0 + (c.dT || 0), p = pow(T0 / 288.15, 5.2559) * (c.qnh || 1013.25) / 1013.25; return { T: T - 273.15, p: p * 1013.25, sigma: p * 288.15 / T }; };
// How much the thin air of high or hot airports lengthens the takeoff run: propellers without supercharger suffer most
const thin = s => { const e = s.eng; return e.electric ? 1.3 : e.type === 'prop' ? e.turbine ? 2 : e.crit > 0 ? 1.7 : 2.8 : e.bypass === 'high' ? 2.3 : 1.9; };
export const landingMass = s => s.mref || s.mass.empty + s.mass.payload + .25 * s.mass.fuel;
// Weight that the takeoff figures of the profiles belong to: full internal fuel and the usual payload
export const fullMass = s => min(s.mass.max, s.mass.empty + s.mass.payload + s.mass.fuel);
// Runway needed in metres. o: { mass, elev, cond, s surface, slope (up is positive), slopeL the same for the landing, head headwind in m/s }
export function distances(s, o = {}) {
  const p = profileOf(s), c = o.cond || {}, { sigma } = airAt(o.elev, c), m = o.mass || fullMass(s), soft = o.s || 'a', h = o.head || 0, v = max(20, s.v.ref * .5144), wind = h >= 0 ? pow(max(.4, 1 - .5 * h / v), 1.9) : pow(1 - 1.5 * h / v, 1.9), tilt = q => clamp(q || 0, -.04, .04) * 100, hill = q => 1 + (q > 0 ? .1 : .07) * q, up = tilt(o.slope), upL = tilt(o.slopeL ?? o.slope), wet = c.wet > .2, ice = c.ice > .3 ? c.ice : 0;
  const to = p.to === undefined ? 0 : max(p.to, p.sim || 0) * pow(clamp(m / fullMass(s), .3, 1.5), 2.1) * pow(sigma, -thin(s)) * wind * hill(up) * ({ g: 1.2, v: 1.1, d: 1.1, s: 1.25 }[soft] || 1);
  const ld = p.ld * clamp(min(m, landingMass(s)) / landingMass(s), .8, 1) / sigma * wind * hill(-upL) * ({ g: 1.2, v: 1.2, d: 1.15, s: 1.6 }[soft] || 1) * (ice ? 1 + 1.2 * ice : wet ? soft === 'g' ? 1.35 : 1.15 : 1) * (p.full || p.min ? 1 : 1.15); // airliner figures hold their reserve already
  return { to: round(to), ld: round(ld), min: p.min || 0 };
}
// Landing distance at sea level for a weight, for the route planner
export const landingNeed = (s, mass) => { const d = distances(s, { mass: mass || landingMass(s) }); return max(200, d.ld, d.min); };

// ---- One runway ----
// e: runway of the list, or one end of it: { len, full, w, s, slope, elev, cond }. role: from (takeoff and landing) or to (landing, and leaving light)
export function checkRunway(e, s, { mass, cond = {}, role = 'from', elev = 0, head = 0, small = false } = {}) {
  const p = profileOf(s), no = [], warn = [], len = e.len || 0, full = e.full || len, w = e.w || 0, m = role === 'to' ? min(mass || 1e9, s.mass.empty + s.mass.payload + .3 * s.mass.fuel) : mass || fullMass(s), d = distances(s, { mass: m, elev, cond, s: e.s, slope: e.slope, slopeL: e.slopeL, head }); if (p.none) return { ok: true, no, warn, ...d };
  if (e.s === 'u') (small && !p.s.includes('g') || !p.s.includes('d') && small ? no : warn).push('its surface is not listed'); else if (!p.s.includes(e.s)) no.push(e.s === 'w' ? 'it is a water runway' : `${SURFACE[e.s]} surface, it needs ${and([...p.s].map(k => SURFACE[k]), 'or')}`);
  if (!len) no.push('its length is not listed'); else { const need = max(p.to && d.to || 0, 0); if (full < need) no.push(`${alt(full)} long, it needs ${alt(need)} to take off${role === 'to' ? ' again, even with little fuel' : ' at this weight'}`); if (len < d.ld) no.push(`${alt(len)} long, it needs ${alt(d.ld)} to land${cond.ice > .3 ? ' on ice' : cond.wet > .2 ? ' in the wet' : ''}`); if (full < d.min && full >= need && len >= d.ld) no.push(`${alt(full)} long, normal service asks for ${alt(d.min)}`); }
  if (e.s !== 'w') { if (!w) (small && p.w > 15 ? no : warn).push('its width is not listed'); else if (w < p.w - .8) no.push(`${alt(w)} wide, it needs ${alt(p.w)}`); }
  if (p.elev && elev > p.elev) no.push(`${alt(elev)} above the sea, the limit is ${alt(p.elev)}`); if (e.cond === 'x') no.push('its surface has failed'); else if (e.cond === 'p') (PAVED.test(e.s) && s.eng.type !== 'prop' ? no : warn).push('its surface is in poor condition'); return { ok: !no.length, no, warn, ...d };
}
// One end from plan.js (endsOf), in the wind that blows. The other end is opposite, so the slope and the wind change sign
export function checkEnd(e, a, s, o = {}) {
  const r = a.rw.find(r => r.le === e.rwy || r.he === e.rwy) || (a.rwx || []).find(r => r.le === e.rwy || r.he === e.rwy) || {}, flip = r.he === e.rwy, d = r.ea != null && r.eb != null ? (r.eb - r.ea) / max(300, e.full) * (flip ? -1 : 1) : 0, w = o.wind || [0, 0], q = checkRunway({ len: e.len, full: max(e.full, 0), w: r.w || 0, s: e.s, slope: d, cond: r.cond }, s, { ...o, elev: a.elev ?? e.elev ?? 0, head: -(w[0] * sin(e.crs) + w[1] * cos(e.crs)), small: isSmall(a) }); return q;
}
const isSmall = a => a.type === 'S' && !a.sched && !military(a);

// ---- One airport ----
// o: { mass, cond, role }. Answers { ok, runway: { ok, list }, use: { ok, text }, past: { ok, text }, no: reasons against, yes: reasons for, warn, best, kinds }
export function checkAirport(a, s, o = {}) {
  const p = profileOf(s), id = codeOf(a), role = o.role || 'from', K = kindsOf(a), elev = a.elev || 0, has = S => S && (S.has(id) || S.has(a.id)), pick = M => M && (M[id] || M[a.id]), why = pick(p.why), also = pick(p.also), away = pick(p.away), listed = has(p.only_) || !!also || role === 'to' && !!away, no = [], yes = [], warn = [];
  // The runways, without the help of any wind
  const drawn = (a.rwx || []).filter(r => r.drawn && !a.rw.some(q => q.len && (q.le === r.le || q.he === r.he))), list = [...a.rw, ...drawn].map(r => { const len = LEN(r), sl = r.ea != null && r.eb != null && len ? abs(r.eb - r.ea) / len : 0, hill = sl > .02 ? sl : 0, // steep strips are left downhill and landed on uphill
      q = [1, -1].map(k => checkRunway({ len: len - ((k > 0 ? r.da : r.db) || 0) * (((k > 0 ? r.da : r.db) || 0) < len * .4), full: len, w: r.w, s: r.s, slope: -hill, slopeL: hill, cond: r.cond }, s, { ...o, role, elev, small: isSmall(a) })).sort((x, y) => x.no.length - y.no.length)[0]; return { r, name: SHORT(r), len, ...q }; }), good = list.filter(q => q.ok).sort((x, y) => y.len - x.len), free = p.none || p.vert && !a.rw.length && (K.includes('ga') || K.includes('mil'));
  const runway = { ok: free || good.length > 0, list }; if (!runway.ok) { const near = list.slice().sort((x, y) => x.no.length - y.no.length || y.len - x.len)[0]; no.push(near ? `${list.length > 1 ? 'No runway fits. The closest is' : 'Runway'} ${near.name}: ${near.no.join('; ')}.` : 'No runway is listed here, so nothing can be checked.'); } else if (good.length) { const g = good[0], k = p.none ? 0 : max(g.to && p.to ? g.to : 0, g.ld, g.min); yes.push(p.none ? 'It needs no runway.' : `Runway ${g.name} is ${alt(g.len)} of ${SURFACE[g.r.s]}; it needs about ${alt(k)}.`); warn.push(...g.warn.map(t => `Runway ${g.name}: ${t}.`)); if (!good.some(q => q.r.ok || q.r.drawn)) warn.push('The position of the runway is not in the airport list. If the map does not show it, the flight begins in the air.'); }
  // The kind of airport
  const fits = K.filter(k => p.at.includes(k)), use = { ok: listed || fits.length > 0, text: '' }; if (!use.ok) no.push(use.text = K.includes('hub') && s.kind === 'light' ? 'Every slot at this hub is taken by airliners, so light aircraft are not accepted.' : `${KIND[K.at(-1)]}. ${the(s, 1)} uses ${and(p.at.map(k => MANY[k]))}.`);
  if (use.ok && !listed && (p.tower || p.big) && !K.includes('intl') && !K.includes('hub') && !(p.at.includes('mil') && K.includes('mil'))) { if (p.big) { use.ok = false; no.push(use.text = 'Too small for it: stands and taxiways for an aircraft of this size are only expected at major airports.'); } else if (p.w >= 45 && !(a.fac || '').includes('t')) { use.ok = false; no.push(use.text = 'No control tower is listed, and an airliner of this size needs a fully equipped airport.'); } }
  // Where the type belongs
  const past = { ok: true, text: '' }; if (!also) { if (p.not_?.has(a.cc)) past.text = `${the(s, 1)} does not fly to this country.`; else if (role === 'to' && away) past.text = ''; else if (p.only_ && !has(p.only_)) past.text = away ? `Only as a destination: ${away}. ${p.hist}` : p.hist; else if (p.cc_ && !p.only_ && !p.cc_.has(a.cc)) past.text = p.hist ? `Outside the countries where the type flew. ${p.hist}` : `No air force in this country flies or flew ${the(s)}, and it was not based here.`; if (past.text) { past.ok = false; no.push(past.text); } }
  const ok = runway.ok && use.ok && past.ok, t = also || role === 'to' && away || why; if (t) yes.unshift(`${t}.`); else if (use.ok && past.ok && fits.length) yes.push(`${KIND[fits.at(-1)]}, the kind it uses.`); if (past.ok && p.cc_ && !p.only_ && !also) yes.push(p.hist ? 'The type flew in this country.' : 'The type is or was flown in this country.');
  const best = ok && (has(p.home_) || !!also || !p.home_ && !!why || p.best.some(k => K.includes(k)) && good.some(q => q.len > 1.25 * max(q.to || 0, q.ld, q.min)) && (s.cat !== 'ga' || !K.includes('intl'))); return { ok, runway, use, past, no, yes, warn, best, home: ok && has(p.home_), kinds: K, good };
}
// The nearest airports that suit the aircraft: recommended ones first when they are not much farther away
export function suggest(air, at, s, o = {}, n = 4) {
  let L = []; for (const d of [3e5, 1e6, 3e6, 2.1e7]) { L = air.near(at.lat, at.lon, d, a => a !== at && a.rw.length > 0 && !(o.skip || []).includes(a.id) && check(a, s, o).ok); if (L.length >= n) break; } const rank = ([d, a]) => { const q = check(a, s, o); return (d + 3e4) * (q.home ? .4 : q.best ? .6 : 1) * (a.type === 'S' && s.cat !== 'ga' ? 1.6 : 1) * (q.good.some(g => g.r.ok) ? 1 : 1.8); }; return L.sort((x, y) => rank(x) - rank(y)).slice(0, n);
}
// The same answer again and again while the globe is drawn, so it is kept until the aircraft, its weight or the weather changes
let kept = new Map(), key = '';
export function check(a, s, o = {}) {
  const k = `${s.id}|${round((o.mass || 0) / 50)}|${o.role || 'from'}|${o.tag || ''}`; if (k !== key) { key = k; const old = store.get(k); kept = old || new Map(); if (!old) { if (store.size > 5) store.delete(store.keys().next().value); store.set(k, kept); } }
  // tag stands for the weather everywhere. stamp(a) changes when live weather for one airport comes in
  const w = o.stamp?.(a) || 0, e = kept.get(a); if (e && e.w === w && e.n === (a.rwx || a.rw).length) return e.q; const q = checkAirport(a, s, { ...o, cond: typeof o.cond === 'function' ? o.cond(a) : o.cond || {} }); kept.set(a, { w, n: (a.rwx || a.rw).length, q }); return q;
}
const store = new Map();
// What the aircraft page says
export function describe(s, air) {
  const p = profileOf(s), d = distances(s, {}), L = distances(s, { mass: landingMass(s) }), rows = [], find = k => air?.get(k) || air?.all.find(a => a.icao === k), home = (p.home || []).map(find).filter(Boolean); rows.push(['Kinds of airport', p.only ? 'Only the airports listed for it' : and(p.at.map(k => MANY[k])).replace(/^./, c => c.toUpperCase())]);
  if (p.none) rows.push(['Runway', 'None: it has no landing gear']); else { rows.push(['Takeoff, full fuel', p.to === undefined ? 'Dropped in the air' : p.sim > p.to * 1.1 ? `${alt(d.to)} here, about ${alt(p.to)} in reality` : alt(d.to)], ['Landing', alt(L.ld)]); if (p.min) rows.push(['Shortest in service', alt(p.min)]); rows.push(['Runway width', `${alt(p.w)} or more`], ['Surface', and([...p.s].map(k => SURFACE[k]), 'or').replace(/^./, c => c.toUpperCase())]); if (p.elev) rows.push(['Highest airport', alt(p.elev)]); }
  return { rows, home, p, countries: p.only ? null : p.cc || null, only: p.only?.map(find).filter(Boolean) || null, away: p.away ? Object.keys(p.away).map(find).filter(Boolean) : null };
}
