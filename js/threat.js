// What the aircraft's own sensors know: the search radar, the radar warning receiver and the missile warning.
// Only aircraft that carry the equipment (equip.js) get any of it. Ground radars that track a target live in combat.js (track).
import { equip, rcsOf } from './equip.js';
const DEG = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
// Ground and sea radars that a warning receiver hears: [letter on the display, km]
const EMIT = { sam: ['S', 14], spaag: ['A', 6], radarv: ['E', 30], radar: ['E', 40], destroyer: ['N', 22], carrier: ['N', 30] };
export const RANGES = [20, 40, 80, 160];
export class Threat {
  constructor(c) { this.c = c; this.on = true; this.range = 1; this.reset(); }
  reset() { this.heard = new Map(); this.seen = new Map(); this.level = 0; this.t = 0; this.sweep = 0; this.tracked = 0; }
  get eq() { const P = this.c.player; return equip(P?.id); }
  // A radar needs power, and somebody to have switched it on
  get radar() { const e = this.eq, f = this.c.f; return e.radar && this.on && f && !f.fx?.dark && !f.crashed ? e.radar : null; }
  next() { const e = this.eq; if (!e.radar) return 'This aircraft has no search radar'; if (!this.on) { this.on = true; this.range = 0; } else if (++this.range >= RANGES.length || RANGES[this.range - 1] >= e.radar[1]) { this.on = false; return 'Radar off. Radar missiles cannot be used.'; } return `Radar range ${RANGES[this.range]} km`; }
  // Can the player's radar see this target now, or did it a moment ago?
  sees(t) { const s = this.seen.get(t); return !!s && s.age < 2.2; }
  step(dt) {
    this.sweep += dt; for (const s of this.seen.values()) s.age += dt; for (const h of this.heard.values()) h.age += dt; if ((this.t -= dt) > 0) return; this.t = .2;
    const c = this.c, f = c.f, P = c.player, e = this.eq, R = this.radar, dark = f.fx?.dark;
    if (R) { const max = R[1] * 1000, see = (t, p, v, rcs, ground) => { const dx = p.x - f.pos.x, dy = p.y - f.pos.y, dz = p.z - f.pos.z, d = Math.hypot(dx, dy, dz) || 1; if (d > max * rcs) return; const az = wrap(Math.atan2(dx, -dz) - f.hdg), el = Math.asin(dy / d); if (Math.abs(az) > R[2] * DEG || Math.abs(el - clamp(f.theta, -.6, .6)) > 1.05) return;
        // Looking down at something that flies across the beam, the radar cannot tell it from the ground
        const clo = ((f.vel.x - v.x) * dx + (f.vel.y - v.y) * dy + (f.vel.z - v.z) * dz) / d, own = (v.x * dx + v.y * dy + v.z * dz) / d; if (!ground && dy < -300 && Math.abs(own) < 30 && d > 6000) return; if (!c.clear(f.pos, p)) return; this.seen.set(t, { d, az, el, clo, age: 0, side: t.side, y: p.y, ground }); };
      for (const q of c.planes) if (q !== P && q.alive && !q.gone) see(q, q.f.pos, q.f.vel, rcsOf(q.f.s)); for (const g of c.targets) if (g.alive && g.d.ship) see(g, g.c, g.vel, 1, true); for (const q of c.others?.() || []) see(q, q.pos, q.vel, q.rcs); }
    for (const [t, s] of this.seen) if (s.age > 3 || !t.alive || t.gone) this.seen.delete(t);
    let level = 0; if (e.rwr && !dark && P.alive) {
      const hear = (k, p, sym, lv) => { const h = this.heard.get(k), az = wrap(Math.atan2(p.x - f.pos.x, -(p.z - f.pos.z)) - f.hdg), d = p.distanceTo(f.pos); if (!h) { c.snd.tone(1500, .05, .05, 'square'); } if (lv === 1 && (h?.lv || 0) < 1) [0, .12].forEach(t => setTimeout(() => c.snd.tone(1700, .07, .09, 'square'), t * 1000)); this.heard.set(k, { az, d, sym, lv, age: 0 }); level = Math.max(level, lv); };
      for (const g of c.targets) { const m = EMIT[g.kind]; if (!g.alive || g.side !== 'red' || !m || g.quiet) continue; const d = g.c.distanceTo(f.pos); if (d > m[1] * 1000 || !c.clear(g.c, f.pos)) continue; hear(g, g.c, m[0], g.b === P && g.trk > .15 ? 1 : 0); }
      for (const q of c.planes) { if (q.side !== 'red' || !q.alive || q.gone) continue; const r = equip(q.id).radar; if (!r) continue; const dx = f.pos.x - q.f.pos.x, dy = f.pos.y - q.f.pos.y, dz = f.pos.z - q.f.pos.z, d = Math.hypot(dx, dy, dz) || 1, on = (dx * q.f.f.x + dy * q.f.f.y + dz * q.f.f.z) / d; if (d > r[1] * 1200 || on < Math.cos(Math.min(r[2], 89) * DEG)) continue; hear(q, q.f.pos, 'F', q.ai?.tgt === P && d < 26000 && on > .85 ? 1 : 0); }
      for (const m of c.missiles) if (m.tgt === P && m.kind === 'rd') hear(m, m.p, 'M', 2); }
    for (const [k, h] of this.heard) if (h.age > 1.2) this.heard.delete(k); this.level = level; if (level) this.tracked += .2;
  }
  // The missile the crew is told about: radar missiles by the warning receiver, any missile by a missile warning system
  warned(m) { const e = this.eq; return !this.c.f.fx?.dark && (e.maw || e.rwr && m.kind === 'rd'); }

  // Round displays, nose up. s: diameter
  drawRWR(g, x, y, s) {
    const R = s / 2, cx = x + R, cy = y + R, col = this.level === 2 ? '#ff5a4d' : this.level ? '#ffce1f' : '#57d977'; this.disc(g, cx, cy, R, col); g.font = `600 ${Math.round(s * .1)}px "Barlow Condensed","Arial Narrow",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const h of this.heard.values()) { const k = h.lv === 2 ? .38 : h.lv ? .56 : .82, a = h.az - Math.PI / 2, px = cx + Math.cos(a) * R * k, py = cy + Math.sin(a) * R * k; if (h.lv === 2 && Math.floor(performance.now() / 140) % 2) continue; g.fillStyle = h.lv === 2 ? '#ff5a4d' : h.lv ? '#ffce1f' : '#9fe3a8'; g.fillText(h.sym, px, py + 1); if (h.lv) { g.strokeStyle = g.fillStyle; g.lineWidth = 1.5; g.beginPath(); g.arc(px, py, s * .075, 0, 7); g.stroke(); } }
    this.label(g, cx, y - 8, this.level === 2 ? 'MISSILE' : this.level ? 'TRACKED' : 'RADAR WARNING', col);
  }
  drawRadar(g, x, y, s, tgt) {
    const R = s / 2, cx = x + R, cy = y + R, r = this.radar, G = '#57d977', km = RANGES[this.range]; if (!r) return; this.disc(g, cx, cy, R, G); const half = r[2] * DEG; if (half < 3) { const w = Math.sin(this.sweep * 2.2) * half; g.strokeStyle = 'rgba(87,217,119,.35)'; g.lineWidth = 1; for (const a of [-half, half, w]) { g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.sin(a) * R, cy - Math.cos(a) * R); g.stroke(); } }
    for (const [t, q] of this.seen) { const k = q.d / (km * 1000); if (k > 1) continue; const px = cx + Math.sin(q.az) * R * k, py = cy - Math.cos(q.az) * R * k; g.globalAlpha = clamp(1.3 - q.age / 2.5, .2, 1); g.fillStyle = q.side === 'red' ? '#ff5a4d' : '#7cc4ff'; if (q.ground) g.fillRect(px - 3, py - 1.5, 6, 3); else { const h = t.f.hdg - this.c.f.hdg; g.save(); g.translate(px, py); g.rotate(h); g.beginPath(); g.moveTo(0, -5); g.lineTo(3.4, 4); g.lineTo(-3.4, 4); g.fill(); g.restore(); } if (t === tgt) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.strokeRect(px - 7, py - 7, 14, 14); } g.globalAlpha = 1; }
    const q = tgt && this.seen.get(tgt); this.label(g, cx, y - 8, q ? `${(q.d / 1000).toFixed(1)} km, ${q.clo > 0 ? 'closing' : 'opening'} ${Math.abs(Math.round(q.clo * 3.6 / 10) * 10)} km/h` : `RADAR ${km} km`, G);
  }
  disc(g, cx, cy, R, col) { g.fillStyle = 'rgba(8,14,12,.72)'; g.strokeStyle = col; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill(); g.stroke(); g.globalAlpha = .3; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, R * .5, 0, 7); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.stroke(); g.globalAlpha = 1; g.fillStyle = col; g.beginPath(); g.moveTo(cx, cy - 5); g.lineTo(cx + 3.5, cy + 4); g.lineTo(cx - 3.5, cy + 4); g.fill(); }
  label(g, x, y, t, c) { g.font = '600 12px "Barlow Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.6)'; g.strokeText(t, x, y); g.fillStyle = c; g.fillText(t, x, y); }
}
