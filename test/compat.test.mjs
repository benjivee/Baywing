// Which aircraft may use which airport: js/earth/compat.js with the figures of js/earth/profiles.js and the real airport list
import fs from 'node:fs';
import { Airports } from '../js/earth/airports.js';
import { FLEET } from '../js/fleet.js';
import { PROFILES } from '../js/earth/profiles.js';
import * as C from '../js/earth/compat.js';
let bad = 0; const is = (t, v, more = '') => { if (!v) bad++; console.log(`${v ? 'ok  ' : 'FAIL'} ${t}${v ? '' : ` ${more}`}`); };
const A = await new Airports().load(async f => fs.readFileSync(new URL(`../assets/earth/${f}`, import.meta.url), 'utf8')), g = c => A.get(c) || A.all.find(a => a.icao === c);
const ask = (id, ap, o = {}) => C.checkAirport(g(ap), FLEET[id], o);
// [aircraft, airport, role, suits, what the reasons must speak of]
for (const [id, ap, role, ok, why, what] of [
  ['b77w', 'EGLL', 'from', true, null, 'large airliner at a major airport'], ['b77w', 'EGHR', 'from', false, /long/, 'large airliner at a small airfield'], ['b77w', 'EGLC', 'from', false, /long/, 'large airliner at a small city airport'], ['a388', 'EGNX', 'from', false, null, 'A380 at a regional airport'],
  ['conc', 'EGLL', 'from', true, null, 'Concorde at Heathrow'], ['conc', 'LFPG', 'from', true, null, 'Concorde at Paris Charles de Gaulle'], ['conc', 'EGHI', 'from', false, /Concorde really used/, 'Concorde at a small regional airport'], ['conc', 'YSSY', 'from', false, /Concorde really used/, 'Concorde in Sydney: long runway, wrong history'], ['conc', 'KJFK', 'from', false, /destination/, 'Concorde starting in New York'], ['conc', 'KJFK', 'to', true, null, 'Concorde flying to New York'],
  ['dhc2', 'PAMR', 'from', true, null, 'small propeller aircraft at a strip in Alaska'], ['pc6', 'VNLK', 'from', true, null, 'PC-6 with little fuel at Lukla'], ['c172', 'EGLL', 'from', false, /slot/i, 'light aircraft at a full hub'],
  ['f16', 'KLUF', 'from', true, null, 'fighter at its air base'], ['f16', 'CYYZ', 'from', false, /military/, 'fighter at an airline hub'], ['f16', 'KTUS', 'from', true, null, 'fighter at a civil airport with a fighter wing'],
  ['b52', 'KBAD', 'from', true, null, 'heavy bomber at its base'], ['b52', 'EGLC', 'from', false, /long/, 'heavy bomber at a short runway'],
]) { const S = FLEET[id], q = ask(id, ap, { role, mass: id === 'pc6' ? S.mass.empty + S.mass.payload + S.mass.fuel * .4 : 0 }); is(`${what} (${id} ${ap} ${role}): ${ok ? 'suits' : 'does not'}`, q.ok === ok && (ok ? q.yes.length : q.no.length) && (!why || why.test(q.no.join(' '))), JSON.stringify(q.no)); }
{ const q = ask('conc', 'YSSY'); is('runway and history are judged apart', q.runway.ok && !q.past.ok); }
{ const S = FLEET.b77w, d = (o = {}) => C.distances(S, o).to, n = d(); is('height, heat, weight, tailwind and a climb lengthen the takeoff', d({ elev: 2000 }) > n && d({ cond: { dT: 25 } }) > n && d({ mass: C.fullMass(S) * .8 }) < n && d({ head: -5 }) > n && d({ head: 8 }) < n && d({ slope: .02 }) > n); is('low pressure lengthens it', d({ cond: { qnh: 980 } }) > n); is('rain and ice lengthen the landing', C.distances(S, { cond: { wet: 1 } }).ld > C.distances(S).ld && C.distances(S, { cond: { ice: .5 } }).ld > C.distances(S, { cond: { wet: 1 } }).ld); }
{ const S = FLEET.b738, L = C.suggest(A, g('EGLC'), S, {}, 4); is('alternatives near an unsuitable airport suit', L.length === 4 && L.every(([d, a]) => d < 3e5 && C.checkAirport(a, S).ok)); }
{ const r = { len: 3000, w: 45, s: 'a', cond: 'x' }; is('a failed surface is refused', !C.checkRunway(r, FLEET.b738).ok); is('grass is refused to an airliner', !C.checkRunway({ len: 3000, w: 45, s: 'g' }, FLEET.b738).ok); is('an unlisted length is never guessed', !C.checkRunway({ len: 0, w: 45, s: 'a' }, FLEET.b738).ok); }
// Every aircraft has its own line, every code in it exists, and there are airports for it
const ids = Object.keys(FLEET); is('every aircraft has a profile', ids.every(i => PROFILES[i])); is('no profile without an aircraft', Object.keys(PROFILES).every(i => FLEET[i]));
{ const lost = []; for (const i of ids) { const p = C.profileOf(FLEET[i]); for (const k of [...(p.only || []), ...(p.home || []), ...Object.keys(p.also || {}), ...Object.keys(p.away || {})]) if (!g(k)) lost.push(`${i} ${k}`); } is('every airport code in the profiles exists', !lost.length, lost.join(', ')); }
{ const none = ids.filter(i => !C.suggest(A, g('EGLL'), FLEET[i], { mass: FLEET[i].mass.empty + FLEET[i].mass.payload + FLEET[i].mass.fuel * .7 }, 1).length); is('every aircraft has at least one airport', !none.length, none.join()); const same = new Set(ids.map(i => { const p = PROFILES[i]; return JSON.stringify([p.to, p.ld, p.w, p.home, p.only, p.cc]); })); is('profiles are not copies of one another', same.size > ids.length * .95, String(same.size)); }
{ let e = ''; for (const i of ids) try { const q = C.describe(FLEET[i], A); if (!q.rows.length || q.rows.some(r => !r[1] || /undefined|NaN/.test(r[1]))) e += ` ${i}`; } catch (x) { e += ` ${i} ${x.message}`; } is('the aircraft page can describe all of them', !e, e); }
is('a new aircraft without a line gets estimated distances', C.profileOf({ ...FLEET.c172, id: 'new' }).to > 0);
console.log(bad ? `${bad} failed` : 'All airport checks passed'); process.exit(bad ? 1 : 0);
