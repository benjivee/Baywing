// Gamepads and joysticks: which one is in use, what its sticks and buttons say, and how to walk through the menus with it.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), curve = v => Math.sign(v) * Math.pow(Math.abs(v), 1.5);
// Round dead zone in the middle, full deflection just before the rim, and no jump between the two
export function stick(x, y, dead = .12) { const l = Math.hypot(x, y); if (!(l > dead)) return [0, 0]; const k = Math.min(1, (l - dead) / (.97 - dead)) / l; return [curve(x * k), curve(y * k)]; }
const one = (v, dead = .1) => stick(v || 0, 0, dead)[0];
// Joysticks come in two layouts. With seven axes or more each axis has a fixed number (5 twist, 6 slider). With fewer they are simply counted (2 twist, 3 slider).
const STICK = /stick|hotas|flight|x-?5[26]|t\.?16000/i;
export function axes(g) { const a = g.axes, wide = a.length > 6; return wide ? { yaw: 5, thr: STICK.test(g.id) ? [6, 2] : [6] } : { yaw: a.length === 6 && !STICK.test(g.id) ? 5 : 2, thr: [3] }; }

export class Pad {
  constructor() { this.rest = new Map(); this.was = []; this.now = []; this.g = null; this.hold = {}; }
  // Several devices can be plugged in, and some are not gamepads at all. The one that was touched last counts.
  poll() {
    let L = []; try { L = navigator.getGamepads ? [...navigator.getGamepads()] : []; } catch { /* not allowed on this page */ } let best = null, cur = null;
    for (const g of L) { if (!g || !g.connected || g.axes.length < 2) continue; let r = this.rest.get(g.index); if (!r || r.id !== g.id) this.rest.set(g.index, r = { id: g.id, a: [...g.axes] }); if (g.index === this.i && g.id === this.id) cur = g; if (g.buttons.some(b => b.value > .5) || g.axes.some((v, i) => Math.abs(v - r.a[i]) > .4)) { r.a = [...g.axes]; best = g; } }
    const busy = cur && (cur.buttons.some(b => b.value > .3) || Math.hypot(cur.axes[0], cur.axes[1]) > .2), g = cur && (busy || !best) ? cur : best; if (g && (g.index !== this.i || g.id !== this.id)) { this.i = g.index; this.id = g.id; this.thr = null; this.was = this.now = []; }
    this.g = g; if (!g) { this.was = this.now = []; this.i = undefined; return false; } this.std = g.mapping === 'standard'; this.was = this.now; this.now = g.buttons.map(b => b.value > .5); return true;
  }
  b(n) { return this.g?.buttons[n]?.value || 0; }
  hit(n) { return !!this.now[n] && !this.was[n]; }
  up(n) { return !this.now[n] && !!this.was[n]; }
  fly() { const a = this.g.axes, [x, y] = stick(a[0], a[1]); if (this.std) { const [u, v] = stick(a[2] || 0, a[3] || 0, .14); return { x, y, yaw: u, u, v }; } return { x, y, yaw: one(a[axes(this.g).yaw], .14), u: 0, v: 0 }; }
  // The lever of a joystick: its place from 0 to 1 when it was moved, otherwise null. It takes over only after a clear movement, so a trembling lever changes nothing.
  lever() { if (this.std || !this.g) return null; const a = this.g.axes, T = this.thr ||= {}; for (const i of axes(this.g).thr) { if (a[i] === undefined) continue; const q = T[i] ??= { v: a[i], on: false }; if (Math.abs(a[i] - q.v) > (q.on ? .008 : .06)) { q.on = true; q.v = a[i]; return clamp((1 - a[i]) / 2, 0, 1); } } return null; }
  // One step in a menu: 'up', 'down', 'left' or 'right', repeated while it is held
  way(dt) { const a = this.g.axes, k = this.std ? (n => this.now[n]) : () => false, d = k(12) || a[1] < -.6 ? 'up' : k(13) || a[1] > .6 ? 'down' : k(14) || a[0] < -.6 ? 'left' : k(15) || a[0] > .6 ? 'right' : ''; const H = this.hold; if (!d) { H.d = ''; return ''; } if (d !== H.d) { H.d = d; H.t = .4; return d; } if ((H.t -= dt) > 0) return ''; H.t = .11; return d; }
}

// ---- Menus ----
const LIST = 'button,select,input:not([type=search]):not([type=text]),a[href],summary';
const seen = e => { if (e.disabled || e.closest('[hidden]')) return null; const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(e).visibility !== 'hidden' ? r : null; };
// Moves the focus to the nearest thing in that direction
export function step(root, d) {
  const L = [...root.querySelectorAll(LIST)].map(e => [e, seen(e)]).filter(q => q[1]), at = document.activeElement; if (!L.length) return;
  const R = root.contains(at) ? seen(at) : null, go = e => { e.focus({ preventScroll: true }); e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); };
  if (!R) return go((L.find(q => q[0].matches('[autofocus],.main,#fly,#again')) || L[0])[0]);
  const side = d === 'left' || d === 'right'; if (side && at.matches('select,input[type=range]')) return turn(at, d === 'right' ? 1 : -1);
  const s = d === 'up' || d === 'left' ? -1 : 1; let best = null, B = 1e9;
  for (const [e, r] of L) { if (e === at) continue; const fwd = side ? (s > 0 ? r.left - R.right : R.left - r.right) : s > 0 ? r.top - R.bottom : R.top - r.bottom; if (fwd < -4) continue; const off = side ? Math.max(0, r.top - R.bottom, R.top - r.bottom) : Math.max(0, r.left - R.right, R.left - r.right), mid = side ? Math.abs(r.top + r.bottom - R.top - R.bottom) / 2 : Math.abs(r.left + r.right - R.left - R.right) / 2, c = Math.max(0, fwd) + off * 3 + mid * .15; if (c < B) { B = c; best = e; } }
  if (best) go(best);
}
function turn(e, k) { if (e.tagName === 'SELECT') { let i = e.selectedIndex; do i += k; while (e.options[i]?.disabled); if (!e.options[i]) return; e.selectedIndex = i; } else { const v = e.value; k > 0 ? e.stepUp() : e.stepDown(); if (e.value === v) return; } for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); }
export function press(root) { const e = document.activeElement; if (!root.contains(e) || !seen(e)) return step(root, 'down'); if (e.tagName === 'SELECT') return turn(e, e.selectedIndex + 1 < e.options.length ? 1 : -e.selectedIndex); e.click(); }
