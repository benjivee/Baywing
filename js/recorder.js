// The flight recorder: one line of figures every second for the whole flight, what happened and when, and the report made from it.
import { KT, FT, DEG } from './physics.js';
import { U, spd, alt, dist, climb } from './units.js';
import { magHdg } from './instruments.js';
const MAX = 14400, clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, r = (v, n = 1) => +(+v || 0).toFixed(n), esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
export const KIND = { fly: ['Flight', '#8fc7ff'], arm: ['Weapon', '#ffce1f'], kill: ['Hit', '#57d977'], bad: ['Damage', '#ff6a5a'], info: ['Other', '#b9c1c7'] };
const COLS = [['t', 'time_s'], ['x', 'east_m'], ['z', 'south_m'], ['y', 'altitude_m'], ['agl', 'height_above_ground_m'], ['tas', 'true_airspeed_ms'], ['ias', 'indicated_airspeed_ms'], ['mach', 'mach'], ['hdg', 'heading_deg'], ['vs', 'climb_ms'], ['g', 'load_g'], ['aoa', 'angle_of_attack_deg'], ['thr', 'throttle_pct'], ['n1', 'engine_speed_pct'], ['fuel', 'fuel_kg'], ['ext', 'tank_fuel_kg'], ['gear', 'gear_down'], ['flap', 'flap_setting'], ['dmg', 'damage_entries'], ['wind', 'wind_ms'], ['from', 'wind_from_deg'], ['temp', 'air_temperature_c']];
export class Recorder {
  constructor() { this.clear({}); }
  // info: aircraft, map, weather, start, loadout and mission as text
  clear(info) { this.ox = this.oz = 0; this.rows = []; this.ev = []; this.info = info; this.acc = 1; this.way = 0; this.top = { y: -1e9, v: 0, m: 0, g: 1, low: 1 }; this.ground = null; this.landings = []; this.fuel0 = null; this.saved = false; this.last = {}; this.t = 0; }
  // The scene has moved by (-x, -z)
  shift(x, z) { this.ox += x; this.oz += z; }
  // every: do not repeat the same mark within this many seconds
  mark(kind, text, every = 0) { const l = this.last[text]; if (l !== undefined && this.t - l < every) return; this.last[text] = this.t; this.ev.push({ t: this.t, kind, text }); if (this.ev.length > 500) this.ev.splice(0, 1); }
  step(f, dt) {
    if (f.gone) return; this.t += dt; const T = this.top; this.way += f.gs * dt; this.fuel0 ??= f.fuel + (f.ext || 0); T.y = Math.max(T.y, f.pos.y); T.v = Math.max(T.v, f.tas); T.m = Math.max(T.m, f.mach); if (this.t > 1) { T.g = Math.max(T.g, f.nzF); T.low = Math.min(T.low, f.nzF); }
    if (this.ground === null) this.ground = f.onGround; if (f.onGround !== this.ground) { this.sw = (this.sw || 0) + dt; if (this.sw > (f.onGround ? .25 : 1.2)) { this.ground = f.onGround; if (!f.crashed) this.mark('fly', f.onGround ? 'Touchdown' : 'Takeoff', 3); this.sw = 0; } } else this.sw = 0;
    if ((this.acc += dt) < 1) return; this.acc = 0; const w = f.windV || [0, 0, 0]; this.rows.push({ t: r(this.t), x: r(f.pos.x + this.ox, 0), z: r(f.pos.z + this.oz, 0), y: r(f.pos.y), agl: r(f.agl), tas: r(f.tas), ias: r(f.ias), mach: r(f.mach, 3), hdg: +magHdg(f.hdg), vs: r(f.vs), g: r(f.nzF, 2), aoa: r(f.alpha / DEG), thr: Math.round(f.in.throttle * 100), n1: Math.round(f.eng.reduce((a, e) => a + e.n1, 0) / f.eng.length), fuel: Math.round(f.fuel), ext: Math.round(f.ext || 0), gear: r(f.gearPos, 0), flap: f.s.flaps[f.flap]?.[0] ?? 0, dmg: f.body.log.length, wind: r(Math.hypot(w[0], w[2])), from: Math.round((Math.atan2(-w[0], w[2]) / DEG + 360) % 360), temp: r(f.at.T - 273.15) }); if (this.rows.length > MAX) this.rows.shift();
  }
  csv() { const q = v => /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v; return [...Object.entries(this.info).map(([k, v]) => `# ${k}: ${String(v).replace(/\n/g, ' ')}`), COLS.map(c => c[1]).join(','), ...this.rows.map(o => COLS.map(([k]) => q(o[k])).join(',')), '', 'event_time_s,kind,event', ...this.ev.map(e => [r(e.t), KIND[e.kind][0], q(e.text)].join(','))].join('\n'); }
  // One line for the logbook
  entry() { const L = this.landings.at(-1), T = this.top; return { d: Date.now(), a: this.info.Aircraft, m: this.info.Map, t: Math.round(this.t), w: Math.round(this.way), g: r(T.g), k: this.ev.filter(e => e.kind === 'kill').length, l: this.end || (L ? `${L.grade}${L.score ? `, ${L.score}` : ''}` : 'Still flying') }; }
  // A line through one figure. Every chart has its own scale; the three share the time below
  chart(id, name, get, unit, dp = 0) {
    const R = this.rows, W = 640, H = 104, n = R.length, st = Math.max(1, Math.ceil(n / 420)), P = R.filter((_, i) => i % st === 0 || i === n - 1).map(o => [o.t, get(o)]); let lo = Math.min(...P.map(p => p[1])), hi = Math.max(...P.map(p => p[1])); if (hi - lo < 1e-6) hi = lo + 1; if (lo > 0 && lo < hi * .6) lo = 0; const t0 = P[0][0], t1 = P.at(-1)[0] || 1, X = t => (t - t0) / Math.max(1, t1 - t0) * W, Y = v => H - 4 - (v - lo) / (hi - lo) * (H - 12), f = v => v.toLocaleString('en', { maximumFractionDigits: dp, minimumFractionDigits: dp });
    return `<figure data-chart="${id}"><figcaption>${name} <span>${unit}</span></figcaption><div class="plot"><i>${f(hi)}</i><i>${f(lo)}</i><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${[Y(hi), Y((hi + lo) / 2), Y(lo)].map(y => `<path class="grid" d="M0 ${y.toFixed(1)}H${W}"/>`).join('')}${lo < 0 && hi > 0 ? `<path class="zero" d="M0 ${Y(0).toFixed(1)}H${W}"/>` : ''}<path class="line" d="${P.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('')}"/><path class="cross" d=""/></svg></div></figure>`;
  }
  // can(t): whether the replay still holds that moment
  html(can, book) {
    const R = this.rows, T = this.top, I = this.info, row = ([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`; if (R.length < 3) return '<p>Fly for a few seconds first. Then the recorder has something to show.</p>'; const used = Math.max(0, this.fuel0 - R.at(-1).fuel - R.at(-1).ext);
    return `<p class="sub">${esc(Object.values(I).filter(Boolean).join('. '))}.</p><dl class="stats">${[['Flight time', clock(this.t)], ['Distance', dist(this.way)], ['Highest', alt(T.y)], ['Fastest', `${spd(T.v)}${T.m > .5 ? `, Mach ${T.m.toFixed(2)}` : ''}`], ['Load', `${T.low.toFixed(1)} to ${T.g.toFixed(1)} g`], ['Fuel burned', `${Math.round(used).toLocaleString('en')} kg`], ['Targets destroyed', this.ev.filter(e => e.kind === 'kill').length], ['Landings', this.landings.length ? this.landings.map(l => `${l.grade}${l.score ? ` ${l.score}` : ''}`).join(', ') : 'None']].map(row).join('')}</dl>
      <div class="charts">${this.chart('y', 'Altitude', o => o.y * U.alt, U.altU)}${this.chart('v', 'Speed', o => o.tas * U.spd, U.spdU)}${this.chart('g', 'Load', o => o.g, 'g', 1)}<p class="axis"><span>0:00</span><output aria-live="off">Point at a chart to read it</output><span>${clock(R.at(-1).t)}</span></p></div>
      <h3>What happened</h3>${this.ev.length ? `<ol class="events">${this.ev.map(e => `<li><i style="background:${KIND[e.kind][1]}"></i><b>${clock(e.t)}</b><span>${esc(e.text)}</span>${can(e.t) ? `<button type="button" class="plain" data-watch="${e.t}">Watch</button>` : ''}</li>`).join('')}</ol>` : '<p class="note">Nothing special yet.</p>'}
      ${book.length ? `<h3>Earlier flights</h3><table><thead><tr><th>Aircraft</th><th>Where</th><th>Time</th><th>Distance</th><th>End</th></tr></thead><tbody>${book.map(b => `<tr><td>${esc(b.a)}</td><td>${esc(b.m)}</td><td>${clock(b.t)}</td><td>${dist(b.w)}</td><td>${esc(b.l)}</td></tr>`).join('')}</tbody></table>` : ''}`;
  }
  // Reading the charts with the pointer: one line through all three, the figures below
  hover(box) {
    const L = [...box.querySelectorAll('.plot svg')], out = box.querySelector('.axis output'); if (!L.length) return; const rows = this.rows, show = e => { const s = e.target.closest('.plot'); if (!s) return; const q = s.querySelector('svg').getBoundingClientRect(), k = Math.min(1, Math.max(0, (e.clientX - q.left) / q.width)), t = rows[0].t + k * (rows.at(-1).t - rows[0].t), o = rows.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a); for (const g of L) g.querySelector('.cross').setAttribute('d', `M${k * 640} 0V104`); out.textContent = `${clock(o.t)}   ${alt(o.y)}   ${spd(o.tas)}   ${o.g.toFixed(1)} g   ${climb(o.vs)}`; };
    const C = box.querySelector('.charts'); C.onpointermove = C.onpointerdown = show; C.onpointerleave = () => { for (const g of L) g.querySelector('.cross').setAttribute('d', ''); out.textContent = 'Point at a chart to read it'; };
  }
}
