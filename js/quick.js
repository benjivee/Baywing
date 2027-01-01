// What the flight menu changes without going back to the hangar: weather, rules, repair, and what other modules add.
// With Esc the flight stands still meanwhile, with Tab it goes on (main.js shows the menu around it). Sections are plain functions that return HTML; buttons and fields name what they do in data-q.
import { PRESETS, weatherFor } from './weather.js';
import { U } from './units.js';
import { LEVELS } from './combat.js';
import { CHANGE, OWN, ownWeather } from './conditions.js';
const opt = (L, v) => L.map(([k, t]) => `<option value="${k}"${String(k) === String(v) ? ' selected' : ''}>${t}</option>`).join('');
export const hhmm = t => { const h = Math.floor(t); return `${h}:${String(Math.round((t - h) * 60)).padStart(2, '0')}`; };
export class Quick {
  constructor(o) {
    this.o = o; this.open = false; this.t = 0; this.box = o.el('quick'); this.tab = 'flight'; this.extra = {};
    // [name, what it draws, what is refreshed twice a second]
    this.tabs = { flight: ['Flight', () => this.flight()], sky: ['Weather', () => this.sky(), b => this.rows(b, 'air', () => { const f = this.o.flight, w = f.windV || [0, 0, 0], v = Math.hypot(w[0], w[2]); return [['Wind at the aircraft', `${U.metric ? `${v.toFixed(1)} m/s` : `${Math.round(v * 1.944)} kt`} from ${String(Math.round((Math.atan2(-w[0], w[2]) * 57.3 + 360) % 360) || 360).padStart(3, '0')}°`], ['Air temperature', `${Math.round(f.at.T - 273.15)} °C`], ['Visibility', `${this.o.sky.w.vis.toFixed(0)} km`], ['Rising air', `${(w[1] || 0).toFixed(1)} m/s`]]; })] };
    this.box.addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (b && b.tagName === 'BUTTON') this.run(b.dataset.q, b.dataset.v); });
    this.box.addEventListener('input', e => { const t = e.target; if (t.dataset.q) this.run(t.dataset.q, t.type === 'checkbox' ? t.checked : t.value, t); });
  }
  // Another module adds a tab: draw() returns HTML, live() refreshes parts of it, on(name, value) handles its own fields
  add(id, name, draw, on, live) { this.tabs[id] = [name, draw, live]; this.extra[id] = on; }
  show(on = !this.open) { if (on && !this.o.ready()) return; if (on === this.open) return; this.open = on; this.o.open(on); }
  // Back to the flight, also when it was paused: for things that happen in the view
  leave() { this.show(false); this.o.fly(); }
  draw() {
    if (!this.tab || this.box.hidden) return; const keep = document.activeElement?.closest?.('#quick') && document.activeElement.dataset, body = this.tabs[this.tab][1]();
    this.box.innerHTML = body;
    if (keep?.q) [...this.box.querySelectorAll(`[data-q="${keep.q}"]`)].find(e => e.dataset.v === keep.v)?.focus({ preventScroll: true });
  }
  step(dt) { if (this.open && !this.o.ready()) this.show(false); if (!this.tab || this.box.hidden || !this.o.ready()) return; if ((this.t += dt) < .3) return; this.t = 0; this.tabs[this.tab][2]?.(this.box); }
  rows(box, id, get) { const e = box.querySelector(`[data-live="${id}"]`); if (e) e.innerHTML = get().map(([a, b, c]) => `<div${c ? ` class="${c}"` : ''}><dt>${a}</dt><dd>${b}</dd></div>`).join(''); }
  check(q, on, text, off) { return `<label class="check"><input type="checkbox" data-q="${q}"${on ? ' checked' : ''}${off ? ' disabled' : ''}><span>${text}</span></label>`; }
  select(q, name, L, v, off) { return `<label class="line">${name}<select data-q="${q}"${off ? ' disabled' : ''}>${opt(L, v)}</select></label>`; }
  btn(q, text, v, cls = '') { return `<button type="button" data-q="${q}"${v !== undefined ? ` data-v="${v}"` : ''}${cls ? ` class="${cls}"` : ''}>${text}</button>`; }

  flight() {
    const p = this.o.prefs, c = this.o.combat, lone = !c.scored, tr = this.o.training.id;
    return `<div class="picks">${lone ? this.btn('repair', 'Repair') + this.btn('rearm', 'Rearm') + this.btn('refuel', 'Refuel') + this.btn('airborne', 'Put me in the air') : ''}</div>${lone ? '' : '<p class="note">In a battle, land at a friendly airfield to repair and rearm.</p>'}
      <h3>Rules</h3>${lone ? this.check('ufuel', p.ufuel, 'Unlimited fuel') + this.check('uammo', p.uammo, 'Unlimited ammunition') + this.check('tdmg', p.tdmg, 'Enemy fire damages your aircraft') : ''}
      ${this.select('skill', 'Enemy skill', Object.entries(LEVELS), p.skill)}${tr ? '<p class="note">Changes to the rules also apply to the exercise you are flying.</p>' : ''}`;
  }
  sky() {
    const p = this.o.prefs, L = Object.entries(PRESETS).map(([k, w]) => [k, w.name]); if (p.wx) L.push([OWN, 'Your own weather']);
    return `${this.select('weather', 'Weather', L, this.o.wx.key)}${this.select('change', 'From now on', Object.entries(CHANGE), this.o.wx.kind)}<label class="line">Time<span class="range"><input type="range" data-q="time" min="5" max="22" step="0.25" value="${this.o.sky.hour}"><output>${hhmm(this.o.sky.hour)}</output></span></label><p class="note">New weather moves in over about 15 seconds.</p><dl class="live" data-live="air"></dl>`;
  }
  run(q, v, el) {
    const o = this.o, p = o.prefs, f = o.flight, c = o.combat; 
    if (q === 'repair' || q === 'rearm' || q === 'refuel' || q === 'airborne') { o[q](); return; }
    if (q === 'ufuel') { p.ufuel = v; f.infiniteFuel = v; if (v && f.fuel < f.s.mass.fuel * .05) o.refuel(); } else if (q === 'uammo') { p.uammo = v; if (c.opt) c.opt.endless = v; } else if (q === 'tdmg') { p.tdmg = v; if (o.training.id || c.guarded) c.safe = !v; } else if (q === 'skill') { p.skill = v; c.level(v); } else if (q === 'assist') { p.assist = v; f.assist = v === '1'; }
    else if (q === 'weather') { p.weather = v; o.wx.to(v === OWN ? ownWeather(p.wx) : weatherFor(v, o.start()?.crs), 15, v); } else if (q === 'change') { p.change = v; o.wx.kind = v; o.wx.wait = 5; } else if (q === 'time') { p.time = +v; o.sky.set(+v, o.sky.w); o.sky.envT = 0; el.nextElementSibling.textContent = hhmm(+v); }
    else return this.extra[this.tab]?.(q, v, el); o.save();
  }
}
