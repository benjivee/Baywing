// The career of the pilot: totals of all flights, records, achievements and rank. Everything is counted from real flights and kept in this browser.
import { FLEET } from './fleet.js';
import { DRILLS, GROUPS } from './training.js';
import { ROLES, roleOf } from './specs.js';
import { spd, alt, dist } from './units.js';
const NONE = { n: 0, t: 0, w: 0, k: 0, land: 0, hand: 0, crash: 0, wins: 0, by: {}, top: {} };
const all = Object.values(FLEET), byName = Object.fromEntries(all.map(a => [a.name, a.id])), num = v => Math.round(v).toLocaleString('en'), esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`), clamp = x => Math.min(1, Math.max(0, x));
export const hours = t => t < 60 ? 'under a minute' : t < 3600 ? `${Math.floor(t / 60)} min` : `${Math.floor(t / 3600)} h ${String(Math.floor(t % 3600 / 60)).padStart(2, '0')} min`;

// The totals. The first time they are filled from the logbook that already exists
export function pilot(prefs) {
  const p = prefs.pilot ||= {}; if (!p.by) { Object.assign(p, structuredClone(NONE), { since: Date.now(), ...p }); for (const b of prefs.book || []) { const id = byName[b.a]; p.n++; p.t += b.t || 0; p.w += b.w || 0; p.k += b.k || 0; if (b.l === 'Crashed') p.crash++; else if (/, \d+$/.test(b.l)) p.land++; p.since = Math.min(p.since, b.d || p.since); if (id) add(p, id, b.t || 0); if (b.g > 1) top(p, 'g', b.g, id); } }
  return p;
}
const add = (p, id, t) => { const q = p.by[id] ||= { n: 0, t: 0 }; q.n++; q.t += t; }, top = (p, k, v, id) => { if (v > (p.top[k]?.v ?? 0)) p.top[k] = { v, id, d: Date.now() }; };
// One flight has ended. log: the recorder, id: the aircraft
export function book(prefs, log, id) {
  const p = pilot(prefs), T = log.top, before = new Set(earned(prefs)); p.n++; p.t += log.t; p.w += log.way; p.k += log.ev.filter(e => e.kind === 'kill').length; add(p, id, log.t); if (log.end === 'Crashed') p.crash++;
  for (const l of log.landings) if (l.tone !== 'bad') { p.land++; if (!l.auto) { p.hand++; top(p, 'land', l.score, id); } }
  top(p, 'v', T.v, id); top(p, 'm', T.m, id); top(p, 'y', T.y, id); top(p, 'g', T.g, id); top(p, 't', log.t, id); top(p, 'w', log.way, id); return earned(prefs).filter(k => !before.has(k)).map(k => ACH.find(a => a[0] === k)[1]);
}
export const won = prefs => { pilot(prefs).wins++; };
export const flown = (prefs, id) => { prefs.recent = [id, ...(prefs.recent || []).filter(q => q !== id && FLEET[q])].slice(0, 12); };

// ---- Points and rank ----
const drills = prefs => new Set(Object.keys(prefs.best || {}).map(k => k.split(' ')[0]).filter(k => DRILLS.some(d => d.id === k)));
export const POINTS = [['Minutes in the air', 1, p => Math.floor(p.t / 60)], ['Safe landings', 5, p => p.land], ['Targets hit', 5, p => p.k], ['Battles won', 40, p => p.wins], ['Different aircraft flown', 10, p => Object.keys(p.by).length], ['Exercises with a result', 20, (p, prefs) => drills(prefs).size]];
export const RANKS = [[0, 'Student Pilot'], [60, 'Pilot'], [200, 'Senior Pilot'], [500, 'Flight Leader'], [1000, 'Captain'], [2000, 'Squadron Leader'], [4000, 'Wing Commander'], [8000, 'Master Pilot']];
export function rank(prefs) { const p = pilot(prefs), pts = POINTS.reduce((s, [, k, f]) => s + k * f(p, prefs), 0), i = RANKS.findLastIndex(r => pts >= r[0]); return { pts, i, name: RANKS[i][1], from: RANKS[i][0], next: RANKS[i + 1] || null }; }

// ---- Achievements: [key, name, what to do, how far] ----
const kinds = p => Object.keys(p.by).length, tops = (p, k) => p.top[k]?.v || 0;
const ACH = [
  ['first', 'First flight', 'Fly for at least 20 seconds', p => [p.n, 1]],
  ['down', 'Back on the ground', 'Land safely', p => [p.land, 1]],
  ['soft', 'Butter', 'Land by hand with 90 points or more', p => [tops(p, 'land'), 90]],
  ['ten', 'Ten good landings', 'Land safely ten times by hand', p => [p.hand, 10]],
  ['hour', 'One hour', 'Spend an hour in the air', p => [p.t / 60, 60, ' min']],
  ['hours', 'Ten hours', 'Spend ten hours in the air', p => [p.t / 3600, 10, ' h']],
  ['far', 'A thousand kilometres', 'Cover 1,000 km in all', p => [p.w / 1000, 1000, ' km']],
  ['round', 'Round the world', 'Cover 40,075 km in all, the length of the equator', p => [p.w / 1000, 40075, ' km']],
  ['sound', 'Faster than sound', 'Reach Mach 1', p => [tops(p, 'm'), 1.0001]],
  ['three', 'Mach 3', 'Reach three times the speed of sound', p => [tops(p, 'm'), 3]],
  ['high', 'Dark sky', 'Climb to 18,000 m', p => [tops(p, 'y'), 18000, ' m']],
  ['nine', 'Nine g', 'Pull 9 g', p => [tops(p, 'g'), 9, ' g']],
  ['hit', 'First hit', 'Destroy a target', p => [p.k, 1]],
  ['hits', 'Sharp eye', 'Destroy 50 targets', p => [p.k, 50]],
  ['win', 'Victory', 'Win a battle', p => [p.wins, 1]],
  ['types', 'Type collector', 'Fly ten different aircraft', p => [kinds(p), 10]],
  ['fleet', 'The whole hangar', `Fly all ${all.length} aircraft`, p => [kinds(p), all.length]],
  ['school', 'Good student', 'Get a result in ten exercises', (p, prefs) => [drills(prefs).size, 10]],
];
const earned = prefs => { const p = pilot(prefs); return ACH.filter(a => { const [v, m] = a[3](p, prefs); return v >= m; }).map(a => a[0]); };
export const count = prefs => [earned(prefs).length, ACH.length];

// ---- The pages ----
const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`, bar = (v, name) => `<i class="bar" role="img" aria-label="${name}" style="--v:${clamp(v)}"></i>`, short = id => FLEET[id]?.short || 'Unknown', day = d => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const logbook = L => `<table><thead><tr><th>Date</th><th>Aircraft</th><th>Where</th><th>Time</th><th>Distance</th><th>End</th></tr></thead><tbody>${L.map(b => `<tr><td>${b.d ? day(b.d) : ''}</td><td>${esc(b.a || '')}</td><td>${esc(b.m || '')}</td><td>${hours(b.t)}</td><td>${dist(b.w)}</td><td>${esc(b.l)}</td></tr>`).join('')}</tbody></table>`, none = t => `<p class="empty">${t}</p>`;
const rankCard = (prefs, r = rank(prefs)) => `<div class="rank"><small>Rank ${r.i + 1} of ${RANKS.length}</small><strong>${r.name}</strong>${bar(r.next ? (r.pts - r.from) / (r.next[0] - r.from) : 1, 'Way to the next rank')}<p>${num(r.pts)} points. ${r.next ? `${num(r.next[0] - r.pts)} more to become ${r.next[1]}.` : 'This is the highest rank.'}</p></div>`;
export const PAGES = {
  profile(prefs) {
    const p = pilot(prefs), [a, m] = count(prefs), fav = Object.entries(p.by).sort((x, y) => y[1].t - x[1].t)[0], L = prefs.book || [];
    return `<label class="line">Pilot name<input type="text" id="c-name" maxlength="24" autocomplete="off" spellcheck="false" placeholder="Your call sign" value="${esc(p.name || '')}"></label>${rankCard(prefs)}<dl class="figs">${row('Flights', num(p.n))}${row('In the air', p.t ? hours(p.t) : 'None yet')}${row('Distance', dist(p.w))}${row('Safe landings', num(p.land))}${row('Most flown', fav ? short(fav[0]) : 'None yet')}${row('Achievements', `${a} of ${m}`)}</dl><h3>Latest flights</h3>${L.length ? logbook(L.slice(0, 5)) : none('No flights yet. A flight counts after 20 seconds.')}<p class="note">Your career is kept in this browser only.</p>`;
  },
  stats(prefs) {
    const p = pilot(prefs), E = Object.entries(p.by).filter(([id]) => FLEET[id]).sort((x, y) => y[1].t - x[1].t), mx = E[0]?.[1].t || 1, R = {}; for (const [id, q] of E) { const k = roleOf(FLEET[id]); R[k] = (R[k] || 0) + q.t; } const K = Object.entries(R).sort((x, y) => y[1] - x[1]);
    return `<dl class="figs">${row('Flights', num(p.n))}${row('In the air', p.t ? hours(p.t) : 'None yet')}${row('Distance', dist(p.w))}${row('Average flight', p.n ? hours(p.t / p.n) : 'None yet')}${row('Safe landings', num(p.land))}${row('Crashes', num(p.crash))}${row('Targets hit', num(p.k))}${row('Battles won', num(p.wins))}</dl>${E.length ? `<h3>Time by kind of aircraft</h3><dl class="bars">${K.map(([k, t]) => `<div><dt>${ROLES[k][0]}</dt><dd>${hours(t)}</dd>${bar(t / K[0][1], ROLES[k][0])}</div>`).join('')}</dl><h3>Time by aircraft</h3><dl class="bars">${E.slice(0, 12).map(([id, q]) => `<div><dt>${short(id)}</dt><dd>${hours(q.t)}, ${q.n} flight${q.n > 1 ? 's' : ''}</dd>${bar(q.t / mx, short(id))}</div>`).join('')}</dl>` : none('Charts appear here after your first flight.')}`;
  },
  achievements(prefs) {
    const p = pilot(prefs), L = ACH.map(a => { const [v, m, u = ''] = a[3](p, prefs); return { a, v, m, u, ok: v >= m }; }), f = v => v >= 100 ? num(v) : String(Math.floor(v * 10) / 10);
    return `<p class="note">${L.filter(q => q.ok).length} of ${L.length} reached.</p><ul class="ach">${L.sort((x, y) => y.ok - x.ok).map(({ a, v, m, u, ok }) => `<li class="${ok ? 'ok' : ''}"><b>${a[1]}</b><span>${a[2]}</span>${ok ? '<em>Reached</em>' : `<em>${f(v)} of ${f(m)}${u}</em>${bar(v / m, a[1])}`}</li>`).join('')}</ul>`;
  },
  records(prefs, best) {
    const p = pilot(prefs), T = p.top, one = (k, name, f) => row(name, T[k] ? `${f(T[k].v)}${T[k].id ? `<small>${short(T[k].id)}${T[k].d ? `, ${day(T[k].d)}` : ''}</small>` : ''}` : 'None yet'), L = prefs.book || [], D = Object.keys(prefs.best || {}).map(k => k.split(' ')).filter(([d, a]) => DRILLS.some(q => q.id === d) && FLEET[a]);
    return `<h3>Personal bests</h3><dl class="figs two">${one('v', 'Highest speed', spd)}${one('m', 'Highest Mach number', v => v.toFixed(2))}${one('y', 'Greatest height', alt)}${one('g', 'Hardest pull', v => `${v.toFixed(1)} g`)}${one('land', 'Best landing by hand', v => `${v} of 100`)}${one('t', 'Longest flight', hours)}${one('w', 'Longest distance', dist)}</dl>${D.length ? `<h3>Best results in exercises</h3><table><thead><tr><th>Exercise</th><th>Aircraft</th><th>Best</th></tr></thead><tbody>${D.map(([d, a]) => `<tr><td>${DRILLS.find(q => q.id === d).name}</td><td>${short(a)}</td><td>${best(d, a)}</td></tr>`).join('')}</tbody></table>` : ''}<h3>Logbook</h3>${L.length ? logbook(L) : none('No flights yet. The logbook keeps your last 50.')}`;
  },
  progress(prefs) {
    const p = pilot(prefs), r = rank(prefs), done = drills(prefs), n = kinds(p);
    return `${rankCard(prefs, r)}<h3>Where your points come from</h3><table><thead><tr><th>For</th><th>Points each</th><th>Count</th><th>Points</th></tr></thead><tbody>${POINTS.map(([t, k, f]) => { const v = f(p, prefs); return `<tr><td>${t}</td><td>${k}</td><td>${num(v)}</td><td>${num(v * k)}</td></tr>`; }).join('')}</tbody></table><h3>Exercises with a result</h3><dl class="bars">${Object.entries(GROUPS).map(([g, t]) => { const L = DRILLS.filter(d => d.g === g), v = L.filter(d => done.has(d.id)).length; return `<div><dt>${t}</dt><dd>${v} of ${L.length}</dd>${bar(v / L.length, t)}</div>`; }).join('')}<div><dt>Aircraft flown</dt><dd>${n} of ${all.length}</dd>${bar(n / all.length, 'Aircraft flown')}</div></dl><h3>All ranks</h3><ol class="ranks">${RANKS.map(([v, t], i) => `<li class="${i === r.i ? 'now' : i < r.i ? 'ok' : ''}"><b>${t}</b><span>${num(v)} points</span></li>`).join('')}</ol>`;
  },
};
