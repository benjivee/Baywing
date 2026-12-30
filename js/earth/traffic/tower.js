// The controllers of one airport: which runways are in use, who lands when, who may line up and take off, and what is said on the
// radio. The player counts like everybody else: on the runway, waiting at it, or on the approach.
import { Chart, wrap, near } from '../geo.js';
import { endsOf, windOn } from '../plan.js';
import { known, codeOf } from '../field.js';
import { hash, strHash } from './schedule.js';
const { min, max, abs, sin, cos, hypot, round, PI } = Math;
// Seconds between two landings on one runway, by the wake of the one in front and the one behind
const SEP = (a, b) => a === 'J' ? b === 'L' ? 210 : 160 : a === 'H' ? b === 'L' ? 170 : b === 'M' ? 125 : 100 : b === 'L' && a === 'M' ? 120 : a === 'L' && b === 'L' ? 65 : 85;
const GAP = (a, b) => a === 'J' || a === 'H' ? b === 'H' || b === 'J' ? 90 : 120 : a === 'L' ? 45 : 65; // the same for take-offs
const WORD = { 0: 'zero', 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'niner', L: ' left', R: ' right', C: ' centre' };
export const said = r => [...r].map(c => WORD[c] ?? c).join(' ').replace(/ {2,}/g, ' ');

export class Port {
  constructor(M, a) { this.M = M; this.a = a; this.id = codeOf(a); this.seed = strHash(this.id); this.arr = new Set(); this.queue = []; this.out = []; this.busy = []; this.read(); }
  // The runways, and which of them get in each other's way
  read() {
    const L = endsOf(this.a, known), C = new Chart(this.a.lat, this.a.lon, 0); this.n = L.length; this.rw = []; for (let i = 0; i + 1 < L.length; i += 2) { const a = L[i], b = L[i + 1], p = C.xz(...a.start), q = C.xz(...a.stop); this.rw.push({ ends: [a, b], p, q, m: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], crs: Math.atan2(q[0] - p[0], p[1] - q[1]), len: a.full, last: null, k: this.rw.length }); }
    const side = (p, a, b) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]), ext = r => { const l = hypot(r.q[0] - r.p[0], r.q[1] - r.p[1]) || 1, x = (r.q[0] - r.p[0]) / l * 900, z = (r.q[1] - r.p[1]) / l * 900; return [[r.p[0] - x, r.p[1] - z], [r.q[0] + x, r.q[1] + z]]; };
    for (const r of this.rw) { r.cross = new Set(); r.near = new Set([r]); } for (const r of this.rw) for (const s of this.rw) { if (r === s) continue; const [a, b] = ext(r), [c, d] = ext(s); if (side(a, c, d) * side(b, c, d) < 0 && side(c, a, b) * side(d, a, b) < 0) { r.cross.add(s); r.near.add(s); } else { const w = abs((s.m[0] - r.m[0]) * cos(r.crs) + (s.m[1] - r.m[1]) * sin(r.crs)); if (abs(sin(r.crs - s.crs)) < .1 && w < 700) r.near.add(s); } } this.use();
  }
  // Runways in use for the wind. They are kept until there is a real tailwind on them
  use() {
    const w = this.M.wind(this.a.elev || 0), big = max(...this.rw.map(r => r.len), 0); let best = null; for (const r of this.rw) for (const e of r.ends) { const { head, cross } = windOn(e, w), q = head * 2 - abs(cross) + r.len / 900 - (e.soft ? 2 : 0) + cos(e.crs - 1) * .3; if (!best || q > best.q) best = { q, e }; } if (!best) return; if (this.main && windOn(this.main, w).head > -3) return; this.main = best.e;
    for (const r of this.rw) { r.e = cos(r.ends[0].crs - this.main.crs) >= cos(r.ends[1].crs - this.main.crs) ? r.ends[0] : r.ends[1]; const c = windOn(r.e, w); r.ok = r.len > big * .35 && c.head > -4 && abs(c.cross) < 12; r.main = abs(cos(r.crs - this.main.crs)) > .85; } const M = this.rw.filter(r => r.ok && r.main).sort((a, b) => b.len - a.len); this.mix = M.length < 2; M.forEach((r, i) => { r.role = this.mix ? 'both' : (i + (hash(this.seed, 3) < .5 ? 1 : 0)) % 2 ? 'land' : 'start'; });
  }
  get wx() { return this.M.wx; }
  // Runways for a type, best first
  list(S, land) { const w = this.M.wind(this.a.elev || 0), L = this.rw.filter(r => r.e && (!r.e.soft || S.s.kind === 'light' || S.s.eng.type === 'prop')); return (L.length ? L : this.rw).map(r => { const c = windOn(r.e, w), long = min(1, r.len / S.need); return { r, e: r.e, q: long * 60 + (r.ok ? 12 : 0) + (r.main ? 6 : 0) + min(3, r.len / 1500) - max(0, abs(c.cross) - S.cross * .6) * 3 + (r.role === (land ? 'land' : 'start') ? 14 : 0) - (S.s.kind === 'light' && this.rw.length > 1 && r.len > 2500 ? 8 : 0) - (this.M.me.on && this.M.me.rw === r && this.rw.length > 1 ? 30 : 0) - this.out.concat(this.queue).filter(p => p.rw === r).length * (land ? 0 : 2) }; }).filter(x => x.r.len > S.need * .62).sort((a, b) => b.q - a.q); }
  // The landing time that is free for an aircraft that could be there at t. Later is possible, earlier hardly
  slot(p, r, t) { const L = [...this.arr].filter(o => o !== p && o.slot && r.near.has(o.rw)).sort((a, b) => a.slot - b.slot), w = p.t.wake, more = r.role === 'both' && this.a.type !== 'S' ? 55 : 0; let s = t; for (const o of L) { const before = SEP(w, o.t.wake) + more, after = SEP(o.t.wake, w) + more; if (s <= o.slot - before) break; if (s < o.slot + after) s = o.slot + after; } return s; }
  book(p, r, t) { p.port = this; p.rw = r; p.slot = this.slot(p, r, t); p.cleared = false; p.told = 0; this.arr.add(p); return p.slot; }
  leave(p) { this.arr.delete(p); this.queue = this.queue.filter(q => q !== p); this.out = this.out.filter(q => q !== p); for (const r of this.rw) if (r.last?.p === p) r.last.p = null; }
  // Small fields have no controller: pilots there say what they do, to everybody who listens
  get ctl() { return this.a.type !== 'S' || this.a.mil; }
  say(p, text, alone) { if (this.ctl) this.M.radio(this, p, text); else if (p && alone) this.M.radio(this, p, `${this.short} traffic, ${p.fl.spoken}, ${alone}.`); }

  // Who is on a runway now, or has only just left it. For: the aircraft that asks
  taken(r, me, fly = true) {
    for (const p of this.M.at(this)) { if (p === me) continue; if (p.rw === r && (p.phase === 'lineup' || p.phase === 'roll' || p.phase === 'rollout' || p.phase === 'flare')) return p; if (p.strip === r) return p; if (fly && r.cross.has(p.rw) && (p.phase === 'roll' || p.phase === 'rollout' || p.phase === 'flare')) return p; }
    const y = this.M.me; if (me !== y && y.port === this && y.on && (y.rw === r || fly && r.cross.has(y.rw) && y.v > 15)) return y; return null;
  }
  // The next one to land there: seconds until it is over the threshold
  next(r, me) { let b = 1e9, w = null; for (const p of this.arr) { if (p === me || p.on || !(p.rw === r || r.cross.has(p.rw)) || p.phase === 'gone') continue; const t = p.eta / (p.kv || 1); if (t < b) { b = t; w = p; } } const y = this.M.me; if (me !== y && y.port === this && !y.on && y.eta < b && (y.rw === r || r.cross.has(y.rw))) { b = y.eta; w = y; } return { t: b, p: w }; }

  step(now) {
    if ((this.slowT = (this.slowT || 0) - 1) < 0) { this.slowT = 120; if (!this.arr.size || !this.main) this.use(); }
    // ---- Landings ----
    // The order stays, the times follow from how far everybody has come: nobody sooner than it can be, or closer than its wake allows
    { const key = p => p.left < p.S.gate + 9000 ? now + p.eta : p.slot, L = [...this.arr].filter(p => !p.on && p.slot && p.phase !== 'gone').sort((a, b) => key(a) - key(b)); for (let i = 0; i < L.length; i++) { const p = L[i], more = p.rw.role === 'both' && this.a.type !== 'S' ? 55 : 0; let s = now + p.eta * (p.left > p.S.gate + 1500 ? .955 : 1); for (let j = 0; j < i; j++) if (p.rw.near.has(L[j].rw)) s = max(s, L[j].slot + SEP(L[j].t.wake, p.t.wake) + more); p.slot = s; } }
    for (const p of [...this.arr]) {
      if (p.on || p.phase === 'gone') continue; const eta = p.eta, r = p.rw, S = p.S, d = p.left; if (p.phase === 'flare') continue; p.kv = 1; if (d > S.gate + 1500 && p.slot) { const rest = p.slot - now; p.kv = rest > 5 ? min(1.05, max(.8, eta / rest)) : 1; if (eta / rest < .78 && eta > 420 && !p.held) this.M.wait(p, rest - eta / .88); }
      if (p.told < 1 && d < S.gate + 26000) { p.told = 1; this.say(p, `${this.word()} approach, ${p.fl.spoken}, descending, for runway ${said(p.end.rwy)}.`, `on the approach to runway ${said(p.end.rwy)}`); this.say(null, `${p.fl.spoken}, ${this.name}, cleared approach runway ${said(p.end.rwy)}.`); }
      if (d > S.gate + 6000) continue; const by = this.taken(r, p); if (!p.cleared) { const front = this.front(p); if (!by && !(front && front.left > 0) && eta < 130) { p.cleared = true; this.say(null, `${p.fl.spoken}, runway ${said(p.end.rwy)}, cleared to land${this.windy()}.`); this.say(p, `Cleared to land runway ${said(p.end.rwy)}, ${p.fl.spoken}.`, `on final for runway ${said(p.end.rwy)}`); } else if (by && eta < 75 && p.told < 2) { p.told = 2; this.say(null, `${p.fl.spoken}, continue approach, ${by === this.M.me || by.on ? 'traffic on the runway' : 'number two'}.`); } }
      // Broken off when the runway is not free in time
      const late = S.s.kind === 'light' || !S.jet ? 9 : 13; if (by && eta < late && eta > 2 && p.y - p.ground > 12 && !(by.phase === 'rollout' && by.v < 22 && by.d > by.P?.length + 1200 && eta > 6)) this.M.around(p, by); else { const f = this.front(p); if (f && f.left > 0 && p.left - f.left < max(1100, p.v * 22) && d < S.gate && d > 1200) this.M.around(p, f); }
    }
    // ---- Take-offs: first come, first served, one at a time ----
    const seen = new Set(); for (const p of [...this.queue]) {
      const r = p.rw; if (seen.has(r)) continue; seen.add(r); const by = this.taken(r, p), nx = this.next(r, p), roll = p.S.s.kind === 'light' ? 36 : 52, need = (p.phase === 'hold' ? roll + p.lineT + 6 : roll) + (p.opp ? 210 : 0); // against the landing direction: only into an empty approach
      if (this.M.me.port === this && this.M.me.line === r && p.phase === 'hold' && !this.M.me.passed) continue;
      if (p.phase === 'hold') { const wait = max(0, this.wake(r, p, now) - p.lineT); if (!by && nx.t > need + 12 + wait) { p.phase = 'line'; p.strip = r; const go = nx.t > need + 25; this.say(null, `${p.fl.spoken}, runway ${said(p.depEnd.rwy)}, ${go && this.wake(r, p, now) <= 0 ? `cleared for take-off${this.windy()}` : 'line up and wait'}.`); this.say(p, `${go && this.wake(r, p, now) <= 0 ? 'Cleared for take-off' : 'Lining up'}, ${p.fl.spoken}.`, `taking off from runway ${said(p.depEnd.rwy)}`); p.clear = go && this.wake(r, p, now) <= 0; } else if (nx.p && nx.t < need && p.told !== nx.p) { p.told = nx.p; this.say(null, `${p.fl.spoken}, hold short of runway ${said(p.depEnd.rwy)}, traffic on final.`); } }
      else if (p.phase === 'lineup') { if (!by && (nx.t > need || nx.t > 27 && !p.opp) && this.wake(r, p, now) <= (nx.t < need + 25 ? 25 : 0)) { // already on the runway with somebody behind: go now rather than stand in the way
        if (!p.clear) { this.say(null, `${p.fl.spoken}, runway ${said(p.depEnd.rwy)}, cleared for take-off${this.windy()}.`); this.say(p, `Cleared for take-off, ${p.fl.spoken}.`); } p.go = true; r.last = { t: now, w: p.t.wake, p }; this.queue = this.queue.filter(q => q !== p); this.out.push(p); } }
    }
    for (const p of [...this.out]) if (!p.on && p.d > 6000) { this.out = this.out.filter(q => q !== p); p.port = p.fl.to === this.a ? p.port : null; if (!p.fl.local) this.say(null, `${p.fl.spoken}, contact departure. Good day.`); }
  }
  wake(r, p, now) { let w = 0; for (const s of r.near) if (s.last && (s === r || !r.cross.has(s) || s.last.p?.phase === 'roll')) w = max(w, s.last.t + (s === r ? GAP(s.last.w, p.t.wake) : 40) - now); return w; }
  // The one in front on the same approach, the player included
  front(p) { let b = null; for (const o of this.arr) if (o !== p && !o.on && r2(o, p) && o.left < p.left && !(o.slot > p.slot) && (!b || o.left > b.left)) b = o; const y = this.M.me; if (y.port === this && !y.on && y.rw === p.rw && y.left < p.left && (!b || y.left > b.left)) b = y; return b; }
  get name() { return `${this.short} tower`; }
  get short() { if (this.nm) return this.nm; const c = typeof this.a.city === 'string' ? this.a.city.replace(/ *[(,/].*/, '') : '', n = this.a.name.replace(/ *[(/].*/, '').replace(/( International)? Airport - .*/, '').replace(/( (International|Intl|Regional|Municipal|County|Airport|Airfield|Aerodrome|Aeropark|Air Base|Air Force Base|Field|Airpark|Air Park))+$/i, ''), own = c && n.startsWith(c + ' ') ? n.slice(c.length + 1).replace(/^[-–] */, '') : n; return this.nm = this.a.type === 'L' && c && (own.length > 14 || own.length < 4) ? c : own.length > 3 ? own : n; }
  word() { return this.short; }
  windy() { const w = this.M.wind(this.a.elev || 0), v = hypot(...w); if (v < 1.6) return ', wind calm'; const d = (round(Math.atan2(-w[0], -w[1]) * 18 / PI + 36 - (this.M.decl || 0) * 18 / PI) % 36 || 36) * 10; return `, wind ${String(d).padStart(3, '0')} degrees ${round(v / .5144)} knots`; }
  drop() { this.arr.clear(); this.queue = []; this.out = []; }
}
const r2 = (o, p) => o.rw === p.rw; void wrap; void near; void sin;
