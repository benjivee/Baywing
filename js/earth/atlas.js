// The World section of the menu, the map during a flight on the real Earth and the small box with the position and the route.
import { Globe, COLOR } from './globe.js';
import { DB, storeOf } from './earth.js';
import { baseMaps } from './base.js';
import { TYPES, SURF, codeOf } from './airports.js';
import { known } from './field.js';
import { EarthFlight, cruiseOf, hm, clock, short, dist } from './flight.js';
import { Leg, near, bearing, place, RAD, R0, wrap } from './geo.js';
import { CREDIT, IMAGERY } from './sources.js';
import { PRESETS } from '../weather.js';
import { OWN, weatherName } from '../conditions.js';
import { alt } from '../units.js';
import { FT } from '../physics.js';
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`), { round, min, max } = Math, deg3 = r => String((round(r / RAD) + 360) % 360 || 360).padStart(3, '0');
const KINDS = [['', 'All airports'], ['air', 'With airline flights'], ['L', 'Large airports'], ['M', 'Regional airports'], ['S', 'Small airfields'], ['W', 'Seaplane bases'], ['mil', 'Military airfields']];
const fits = (a, k) => !k || (k === 'air' ? a.sched : k === 'mil' ? a.mil : a.type === k);

export class Atlas {
  constructor(o) { this.o = o; this.on = this.open = false; this.kind = ''; this.sel = null; this.boxT = 0; this.html(); }
  html() {
    const $ = this.o.$; $('p-world').innerHTML = `<h2>World</h2>
<div id="w-seek"><input id="w-find" type="search" placeholder="City, country, airport or code" aria-label="Search the world" autocomplete="off" spellcheck="false"><select id="w-kind" aria-label="Show">${KINDS.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select><div id="w-found" role="group" aria-label="Search results"></div></div>
<div id="w-route"><h3>Route</h3><div id="w-stops"></div><p class="note" id="w-sum"></p></div>
<div id="w-set"><h3>Start</h3><label class="line">Begin<select id="w-start"></select></label><label class="line" id="w-rwyrow">Runway<select id="w-rwy"></select></label><label class="line" id="w-altrow">Altitude<span class="range"><input type="range" id="w-alt" min="300" max="12000" step="100"><output id="w-altout"></output></span></label>
<h3>Time and weather</h3><label class="line">Time<select id="w-now"><option value="1">Now</option><option value="0">Choose the hour</option></select></label><label class="line" id="w-timerow">Hour<span class="range"><input type="range" id="w-time" min="0" max="23.75" step="0.25"><output id="w-timeout"></output></span></label><label class="line">Weather<select id="w-wx"></select></label><p class="note" id="w-note"></p></div>
<details><summary>Map data and licences</summary><ul>${CREDIT.map(([t, w, u]) => `<li><b>${t}</b> <a href="${u}" target="_blank" rel="noopener">${esc(w)}</a></li>`).join('')}</ul></details>`;
    const find = $('w-find'); find.addEventListener('input', () => this.search()); find.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('w-found').querySelector('button')?.click(); } e.stopPropagation(); });
    $('w-kind').onchange = e => { this.kind = e.target.value; this.search(); }; $('w-found').onclick = e => { const b = e.target.closest('button'); if (b) this.choose(this.found[+b.dataset.i], true); };
    $('w-stops').onclick = e => { const b = e.target.closest('button'); if (!b) return; const P = this.P, k = b.dataset.k, i = +b.dataset.i; if (k === 'x') { if (i === 99) { P.to = P.via?.length ? P.via.pop() : ''; } else P.via.splice(i, 1); this.changed(); } else if (k === 'swap') { [P.from, P.to] = [P.to, P.from]; P.via?.reverse(); this.o.prefs.runway = ''; this.changed(); } else this.choose(EarthFlight.place(DB.air, b.dataset.id), true); };
    $('w-start').onchange = e => { this.o.prefs.start = e.target.value; this.saved(); }; $('w-rwy').onchange = e => { this.o.prefs.runway = e.target.value; this.saved(); }; $('w-alt').oninput = e => { this.o.prefs.alt = +e.target.value; this.saved(); };
    $('w-now').onchange = e => { this.P.now = e.target.value === '1'; this.saved(); }; $('w-time').oninput = e => { this.o.prefs.time = +e.target.value; this.saved(); }; $('w-wx').onchange = e => { this.P.live = e.target.value === 'live'; if (!this.P.live) this.o.prefs.weather = e.target.value; this.saved(); };
    $('w-wx').innerHTML = `<option value="live">Live weather</option>${Object.entries(PRESETS).map(([k, w]) => `<option value="${k}">${w.name}</option>`).join('')}<option value="${OWN}">Your own weather</option>`;
    $('place').onclick = e => { const b = e.target.closest('button'); if (!b) return; const k = b.dataset.k, a = this.sel, P = this.P, id = a.free ? [a.lat / RAD, a.lon / RAD, a.name] : a.id; if (k === 'near') return this.choose(DB.air.get(b.dataset.id), true); if (k === 'from') { P.from = id; if (P.to === id) P.to = ''; P.via = (P.via || []).filter(v => v !== id); this.o.prefs.runway = ''; } else if (k === 'to') { if (P.from === id && !this.open) return; P.to = id; } else if (k === 'via') { if (!P.to) P.to = id; else (P.via ||= []).push(id); } this.changed(); if (!this.open && P.to && P.from) this.fit(); };
    $('m-close').onclick = () => this.flight(false); $('m-follow').onclick = () => { this.o.earth.toggle(); this.map(); }; $('m-skip').onclick = () => { const m = +$('m-far').value; this.o.skip(m); }; $('m-plane').onclick = () => { const g = this.o.earth.g; this.globe.look(g[0], g[1], min(this.globe.to.h, 6e5)); };
  }
  get P() { return this.o.prefs.earth ||= { from: 'CYYZ', to: 'EGLL', via: [] }; }
  saved() { this.o.save(); this.draw(); if (!this.open) this.o.changed(); }
  changed() { this.o.save(); if (this.open) this.o.earth.replan(); this.draw(); if (!this.open) this.o.changed(); }
  // Loads the airports and builds the globe, once
  async ready() {
    if (this.globe) return; return this.wait ||= (async () => { const o = this.o, S = storeOf(o.q), [air, { base }] = await Promise.all([DB.load(), baseMaps(S)]); this.globe = new Globe({ renderer: o.renderer, store: S, air, canvas: o.$('marks'), el: o.$('stage'), pick: a => this.choose(a), trip: () => this.open ? o.earth.stops : this.trip(), filter: a => fits(a, this.kind), me: () => this.open ? { lat: o.earth.g[0], lon: o.earth.g[1], hdg: o.f.hdg - o.world.north } : null }); this.globe.dress(base.color, base.mask); if (!this.sel) this.sel = air.get(this.P.from); this.globe.sel = this.sel; const a = this.trip(); if (a.length > 1) this.fit(); else this.globe.look(this.sel.lat, this.sel.lon, 9e6); this.draw(); })().catch(e => { this.wait = null; throw e; });
  }
  trip() { const P = this.P; return DB.air ? [P.from, ...(P.via || []), P.to].map(q => q && EarthFlight.place(DB.air, q)).filter(Boolean) : []; }
  fit() { const T = this.trip(); if (T.length > 1) this.globe.fit(T[0], T.at(-1)); }
  // ---- In the menu ----
  enter() { this.on = true; const $ = this.o.$; $('marks').hidden = $('place').hidden = false; this.ready().then(() => { if (!this.on) return; this.globe.attach($('stage'), $('marks')); this.globe.on = true; this.draw(); this.o.ui()?.show(); }).catch(e => { console.error(e); $('w-sum').textContent = 'The list of airports did not load. Check your connection and open this section again.'; }); this.draw(); }
  leave() { if (!this.on) return; this.on = false; if (this.globe) this.globe.on = false; this.o.$('marks').hidden = this.o.$('place').hidden = true; }
  menu(dt, W, H) { const g = this.globe; if (!g) { const r = this.o.renderer; r.setRenderTarget(null); r.setClearColor(0x0a0d11, 1); r.clear(); return; } const b = this.o.$('stage').getBoundingClientRect(); g.update(dt, W, H, { x: b.left, y: b.top, w: b.width || W, h: b.height || H }, this.when()); g.render(); }
  // The moment the flight will begin, for the light on the globe
  when() { const P = this.P, a = DB.air?.get(P.from), d = new Date(); if (P.now || !a) return d; return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + (+this.o.prefs.time - a.lon / RAD / 15) * 36e5); }
  search() {
    const $ = this.o.$, t = $('w-find').value, L = this.found = t.trim() && DB.air ? DB.air.search(t, 14, a => fits(a, this.kind)) : []; if (this.globe) this.globe.few = false;
    $('w-found').innerHTML = L.map((a, i) => `<button type="button" data-i="${i}"><b>${esc(a.name)}</b><small>${a.country ? 'Country' : a.city === 1 ? `${a.cap ? 'Capital' : 'City'} in ${esc(DB.air.land(a))}` : [codeOf(a) + (a.iata ? ` ${a.iata}` : ''), a.city && esc(a.city), esc(DB.air.land(a))].filter(Boolean).join(', ')}</small></button>`).join('') || (t.trim() && DB.air ? '<p class="note">Nothing found. Try a shorter word or show all airports.</p>' : '');
  }
  // An airport is selected; a city or country is shown with its airports
  choose(a, go) {
    if (!a) return; if (a.country || a.city === 1) { const n = DB.air.near(a.lat, a.lon, a.country ? 9e5 : 9e4, q => q.type === 'L' && q.sched || !a.country && q.type === 'M')[0]?.[1]; this.globe?.look(a.lat, a.lon, a.country ? 2.8e6 : 2.2e5); if (n && a.city === 1) { this.sel = n; if (this.globe) this.globe.sel = n; } return this.draw(); }
    this.sel = a; if (this.globe) { this.globe.sel = a; if (go) this.globe.look(a.lat, a.lon, min(this.globe.to.h, 6e5)); } this.draw();
  }
  fuelNote(s, d, share) { const c = cruiseOf(s, share), t = d / c.v; if (c.range && d > c.range && !this.o.prefs.ufuel) return `${s.short} gets about ${dist(c.range)} on ${round(share * 100)}% fuel, not enough for this route. Take more fuel, add a stop, or switch on unlimited fuel under Test Flight.`; return c.range || t < 3 * 3600 ? '' : ''; }
  draw() {
    const $ = this.o.$, P = this.P, A = DB.air, o = this.o; if (!A) { $('w-stops').innerHTML = '<p class="note">Loading the airports of the world.</p>'; return; } const T = this.open ? o.earth.stops : this.trip(), row = (a, l, i) => a ? `<div class="stop"><small>${l}</small><button type="button" data-id="${esc(a.id)}"${a.free ? ' disabled' : ''}><b>${esc(a.free ? a.name : short(a))}</b> ${a.free ? '' : a.iata || codeOf(a)}</button>${i === undefined ? '' : `<button type="button" class="x" data-k="x" data-i="${i}" aria-label="Remove ${esc(a.name)}">×</button>`}</div>` : '';
    const from = T[0], to = P.to && EarthFlight.place(A, P.to), via = (P.via || []).map(q => EarthFlight.place(A, q)); $('w-stops').innerHTML = row(from, 'From') + via.map((a, i) => row(a, `Stop ${i + 1}`, i)).join('') + (to ? row(to, 'To', 99) : '<p class="note">Pick an airport on the globe to fly to, or start without a destination.</p>') + (to && !this.open ? '<button type="button" class="plain" data-k="swap">Swap direction</button>' : '');
    let d = 0; for (let i = 1; i < T.length; i++) d += new Leg(T[i - 1].lat, T[i - 1].lon, T[i].lat, T[i].lon).length; const s = o.plane(), c = cruiseOf(s, o.fuel()), warn = !this.open && d ? this.fuelNote(s, d, o.fuel()) : ''; this.d = d; $('w-sum').textContent = d ? `${dist(d)}, about ${hm(d / c.v + 900)} in the ${s.short}. ${warn}` : ''; $('w-sum').classList.toggle('bad', !!warn);
    if (!this.open) { const L = o.startsOf(s), st = o.startOf(s), from_ = A.get(P.from); $('w-start').innerHTML = L.map(k => `<option value="${k}">${o.startName(s, k)}</option>`).join(''); $('w-start').value = st; const rw = known(from_).flatMap(r => [[r.le, r], [r.he, r]]); $('w-rwyrow').hidden = !/^(takeoff|park|hangar|final|emer)$/.test(st); $('w-rwy').innerHTML = '<option value="">Best for the wind</option>' + rw.map(([n, r]) => `<option value="${codeOf(from_)} ${n}">${n}, ${alt(r.len)}</option>`).join(''); $('w-rwy').value = rw.some(([n]) => `${codeOf(from_)} ${n}` === o.prefs.runway) ? o.prefs.runway : ''; $('w-altrow').hidden = st !== 'air'; const top = max(1000, round(s.limits.ceiling * FT * .92 / 100) * 100); $('w-alt').max = top; $('w-alt').value = o.prefs.alt; $('w-altout').textContent = alt(min(top, +o.prefs.alt || 2000)); $('w-now').value = P.now ? '1' : '0'; $('w-timerow').hidden = !!P.now; $('w-time').value = o.prefs.time; const t = +o.prefs.time; $('w-timeout').textContent = `${Math.floor(t)}:${String(round(t % 1 * 60)).padStart(2, '0')}`; $('w-wx').value = P.live ? 'live' : o.prefs.weather; const w = this.when(); $('w-note').textContent = `${P.now ? 'It is' : 'Hours follow the sun at the airport:'} ${clock(new Date(w.getTime() + from_.lon / RAD / 15 * 36e5))} by the sun there, ${clock(w)} UTC.${P.live ? ' Live weather comes from Open-Meteo.' : ''}`; }
    this.info();
  }
  info() {
    const $ = this.o.$, a = this.sel, A = DB.air, e = $('place'); if (!a) { e.innerHTML = ''; return; } const P = this.P, fly = this.open, R = a.rw.filter(r => r.len > 0 || r.ok), g = fly ? this.o.earth.g : (q => q && [q.lat, q.lon])(A.get(P.from)), d = g ? near(g[0], g[1], a.lat, a.lon) : 0, row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`, N = A.near(a.lat, a.lon, 2.5e5, q => q !== a && fits(q, this.kind) && (q.type === 'L' || q.type === 'M' || this.kind)).slice(0, 5), isFrom = P.from === a.id && !fly, isTo = P.to === a.id;
    const w = this.when(); e.innerHTML = `<p class="cat">${a.mil ? 'Military airfield' : TYPES[a.type] || 'Airport'}${a.sched ? ', airline flights' : ''}</p><h2>${esc(a.name)}</h2><p>${[a.city?.replace?.(/ *\(.*/, ''), A.land(a)].filter(Boolean).map(esc).join(', ')}</p>
<div class="act">${fly || isFrom ? '' : '<button type="button" data-k="from">Depart from here</button>'}${isTo || isFrom ? '' : '<button type="button" data-k="to">Fly to here</button>'}${isTo || isFrom || !P.to ? '' : '<button type="button" class="plain" data-k="via">Add as a stop</button>'}</div>
<dl>${row('ICAO', a.icao || (a.id.length < 8 ? a.id : 'None'))}${row('IATA', a.iata || 'None')}${row('Position', place(a.lat, a.lon))}${row('Elevation', a.elev === null ? 'Not known' : alt(a.elev))}${isFrom || !d ? '' : row(fly ? 'From you' : 'From departure', `${dist(d)}, ${deg3(bearing(g[0], g[1], a.lat, a.lon))}°`)}${row('Sun time', clock(new Date(w.getTime() + a.lon / RAD / 15 * 36e5)))}${row('Runways', R.length || 'None listed')}</dl>
${R.length ? `<table><thead><tr><th>Runway</th><th>Length</th><th>Width</th><th>Surface</th></tr></thead><tbody>${R.map(r => `<tr><td>${esc([r.le, r.he].filter(Boolean).join('/') || '?')}</td><td>${r.len ? alt(r.len) : '?'}</td><td>${r.w ? alt(r.w) : '?'}</td><td>${(SURF[r.s] || SURF.u)}${r.lit ? ', lit' : ''}</td></tr>`).join('')}</tbody></table>` : ''}${R.length && !R.some(r => r.ok) ? '<p class="note">The runway ends are not in the airport list. They are taken from OpenStreetMap when you fly there, if they are drawn there. Otherwise the flight begins in the air.</p>' : ''}
${N.length ? `<h3>Nearby</h3>${N.map(([q, b]) => `<button type="button" class="row" data-k="near" data-id="${esc(b.id)}"><b>${esc(short(b))}</b><small>${b.iata || codeOf(b)}, ${dist(q)}</small></button>`).join('')}` : ''}`;
  }
  // What the start bar of the menu says
  plan() { const T = this.trip(), o = this.o, P = this.P; if (!T.length) return ''; return `<b>${T.map(a => esc(short(a))).join(' to ')}</b><span>${[o.plane().short, ...(T.length > 1 ? [dist(this.d || 0)] : []), o.startName(o.plane(), o.startOf(o.plane())), P.live ? 'Live weather' : weatherName(o.prefs), P.now ? 'Time now' : ''].filter(Boolean).join('<em></em>')}</span>`; }

  // ---- In flight ----
  flight(on) {
    const $ = this.o.$; if (on === this.open) return; this.open = on; $('fmap').hidden = !on; $('marks').hidden = !on; $('flight').classList.toggle('mapped', on); if (on) { $('m-side').prepend($('w-seek'), $('w-route')); $('m-side').append($('place')); $('place').hidden = false; $('marks').classList.add('up'); const g = this.globe, go = () => { if (!this.open) return; this.globe.attach($('m-stage'), $('marks')); this.globe.on = true; const e = this.o.earth.g; this.globe.look(e[0], e[1], this.o.earth.nav ? min(9e6, max(3e5, this.o.earth.nav.all * 1.4)) : 8e5); this.draw(); this.map(); $('m-stage').focus(); }; g ? go() : this.ready().then(go); }
    else { $('p-world').querySelector('h2').after($('w-seek'), $('w-route')); $('go').before($('place')); $('place').hidden = true; $('marks').classList.remove('up'); if (this.globe) this.globe.on = false; this.o.close(); }
  }
  close() { this.flight(false); this.o.$('navbox').hidden = true; }
  // The buttons under the route
  map() { const $ = this.o.$, E = this.o.earth, r = E.room(); $('m-follow').textContent = E.follow ? 'Stop following the route' : 'Autopilot follows the route (F9)'; $('m-follow').disabled = !E.nav; const L = [[250e3, 'by 250 km'], [1e6, 'by 1,000 km'], [3e6, 'by 3,000 km']].filter(q => q[0] < r); if (r > 20000) L.push([r, `to ${dist(E.nav.d - r)} before ${E.nav.to.free ? 'the next point' : short(E.nav.to)}`]); const h = L.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join(''); if ($('m-far').dataset.h !== h) { $('m-far').dataset.h = h; $('m-far').innerHTML = h; } $('m-jump').hidden = !L.length; $('m-info').innerHTML = E.info().map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join(''); }
  tick(dt, W, H) { const g = this.globe; if (!g) return; const b = this.o.$('m-stage').getBoundingClientRect(); g.update(dt, W, H, { x: b.left, y: b.top, w: b.width, h: b.height }, this.o.world.date); g.render(); if ((this.mapT = (this.mapT || 0) - dt) < 0) { this.mapT = .5; this.map(); } }
  // The box in the corner of the flight view
  box(dt, busy) { if ((this.boxT -= dt) > 0 && !busy === !this.busy) return; this.busy = busy; this.boxT = .4; const $ = this.o.$, b = $('navbox'), E = this.o.earth, off = !E.on || busy || !$('landing').hidden || !$('tbox').hidden || !$('gbox').hidden || !$('dmg').hidden || this.o.f.crashed; b.hidden = off; if (off) return; const S = this.o.world.store; b.innerHTML = `<dl>${E.info().map(([a, c]) => `<div><dt>${a}</dt><dd>${esc(c)}</dd></div>`).join('')}</dl><p>${E.follow ? 'Autopilot follows the route' : 'F8 map, F9 follow the route'}</p><small>${S.down > 6 ? 'Map servers do not answer. The ground may stay coarse. ' : ''}${S.imagery?.id === 'eox' && S.good[0] ? 'EOxCloudless, ' : ''}© OpenStreetMap contributors, Overture Maps</small>`; }
}
void COLOR; void R0; void wrap; void IMAGERY;
