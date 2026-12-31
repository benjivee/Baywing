// What makes each aircraft fly like itself. The tail volumes, damping, stall pattern and inertia are worked out
// from the outline in shapes.js; roll rates and stall habits that are well documented come from the table below.
import { shapeOf } from './shapes.js';
import { pick } from './fleet/all.js';
const D = Math.PI / 180, KT = .514444, G = 9.80665, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

// roll: best roll rate in degrees per second (published or commonly quoted, rounded).
// sharp: how suddenly the wing lets go, 1 normal, above 1 more abrupt. drop: how unevenly the two wings stall. warn: how early the buffet starts.
// rv: speed in knots where that rate is reached; beyond it the pilot's arms can no longer move the ailerons fully. k: induced drag trim to match quoted turn times.
// slat: automatic slats hold the outer wing. carb: float carburettor, the engine cuts out under negative g. vort: vortex lift share.
const HABITS = {
  c172: { roll: 55, sharp: .7, drop: .4 }, c152: { roll: 60, sharp: .8, drop: .7 }, pa28: { roll: 55, sharp: .55, drop: .3 }, be35: { roll: 75, sharp: 1, drop: .9 }, sr22: { roll: 85, sharp: .8, drop: .3 }, da40: { roll: 70, sharp: .7, drop: .4 }, pa18: { roll: 55, sharp: .55, drop: .3 }, dhc2: { roll: 40, sharp: .7, drop: .5 }, pc6: { roll: 38, sharp: .6, drop: .4 }, m7: { roll: 55, sharp: .7, drop: .5 },
  cj4: { roll: 38 }, cx: { roll: 40 }, g75: { roll: 25 }, g650: { roll: 25 }, g700: { roll: 24 }, f7x: { roll: 34 }, e55p: { roll: 40 }, hdjt: { roll: 45 }, lj75: { roll: 52, sharp: 1.4, drop: 1.4 }, pc24: { roll: 38 },
  f15: { roll: 200, k: 1.12 }, f35: { roll: 200 }, f18: { roll: 200, vort: 1.1 }, f14: { roll: 150 }, ef2k: { roll: 240 }, raf: { roll: 270 }, gripen: { roll: 250 }, su57: { roll: 220 }, su35: { roll: 240 }, mig29: { roll: 160 }, mig31: { roll: 80 }, j20: { roll: 200 }, m2000: { roll: 270 },
  b2: { roll: 20 }, b21: { roll: 24 }, b52: { roll: 12 }, b1b: { roll: 40 }, a10: { roll: 95 }, su25: { roll: 100 }, av8b: { roll: 180 }, tor: { roll: 180 }, f111: { roll: 120 }, a1: { roll: 70, drop: .8 },
  c130: { roll: 26 }, c17: { roll: 24 }, c5: { roll: 13 }, a400: { roll: 30 }, a124: { roll: 12 }, a225: { roll: 9 }, c23: { roll: 32 },
  spit: { roll: 105, rv: 175, k: 1.1, sharp: .8, drop: .5, warn: 1.8 }, p51: { roll: 95, rv: 260, sharp: 1.6, drop: 1.5, warn: .7 }, bf109: { roll: 85, rv: 200, k: 1.06, sharp: .9, drop: .5, slat: 1 }, a6m: { roll: 90, rv: 160, k: 1.25, sharp: .8, drop: .4 }, fw190: { roll: 160, rv: 225, k: .85, sharp: 1.9, drop: 2.2, warn: .5 }, hurri: { roll: 75, rv: 190, sharp: .7, drop: .5, warn: 1.4, carb: 1 }, dc3: { roll: 22, sharp: 1.2, drop: 1.1 }, b17: { roll: 18, sharp: .7, drop: .3 }, lanc: { roll: 18, sharp: .7, drop: .4 }, moss: { roll: 80, rv: 220, sharp: 1.2, drop: 1.2 },
  sr71: { roll: 45 }, u2: { roll: 16, sharp: 1.5, drop: 1.2, warn: .6 }, e3: { roll: 18 }, e2: { roll: 34 }, cl415: { roll: 25 }, be200: { roll: 25 },
  ...pick('hb'),
};

// Area, arm and slope of the tail surfaces. Everything is measured from the centre of gravity.
function tailOf(s) {
  const X = shapeOf(s, true), cg = X.cg, o = { Sh: 0, Mh: 0, Mh2: 0, Sv: 0, Mv: 0, Mv2: 0 };
  for (const t of X.tail || []) {
    const S = t.S, off = S.some(q => Math.abs(q[0]) > .3), n = off ? 2 : 1;
    for (let i = 1; i < S.length; i++) {
      const [x0, y0, m0, c0] = S[i - 1], [x1, y1, m1, c1] = S[i], c = (c0 + c1) / 2, dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), l = Math.hypot(dx, dy), arm = (m0 + m1) / 2 + c * .25 - cg, A = c * l * n;
      const h = l ? (dx / l) ** 2 : 0, v = l ? (dy / l) ** 2 : 0; // a V-tail does some of both jobs
      if (arm > 0) { o.Sh += A * h; o.Mh += A * h * arm; o.Mh2 += A * h * arm * arm; o.Sv += A * v; o.Mv += A * v * arm; o.Mv2 += A * v * arm * arm; }
    }
  }
  return o;
}

// Fills in s.aero, s.I and s.strips. Runs once for each aircraft, after its published figures are in place.
export function characterise(s) {
  const A = s.aero, r = s.row, h = HABITS[s.id] || {}, kind = s.kind, big = kind === 'airliner', jet = kind === 'fighter' && s.eng.type !== 'prop', geo = s.geo || { f16: { tr: .23, tanS: .84, di: 0 }, f22: { tr: .17, tanS: .9, di: -3 }, a10: { tr: .65, tanS: .03, di: 4 } }[s.id] || { tr: .25, tanS: .5, di: 6 };
  const AR = s.b * s.b / s.S, tr = geo.tr, sweep = Math.atan(geo.tanS), tailless = r && (/^(d|n|twind)$/.test(r.tail || '')), keep = (v, k, lo = .55, hi = 1.8) => { const a = k * lo, b = k * hi; return clamp(v, Math.min(a, b), Math.max(a, b)); };
  s.habit = { sharp: h.sharp ?? 1, drop: h.drop ?? (jet ? .3 : big ? .2 : .6), warn: h.warn ?? 1, slat: h.slat, carb: h.carb };
  if (s.law === 'direct' && jet && !r?.vt && A.Cma > -.15) A.Cma = { mig29: -.2, x37b: -.2 }[s.id] ?? -.45; // flown without a computer that catches every wobble, so the shape itself has to be stable
  if (r) {
    const t = tailOf(s), av = 3, at = 3.8, Vh = t.Mh / (s.S * s.c), lh = t.Sh ? t.Mh2 / t.Mh : 0, Vv = t.Mv / (s.S * s.b), lv = t.Sv ? t.Mv2 / t.Mv : 0; s.tail = { Vh, Vv, lh, lv };
    if (!tailless && Vh > .05) {
      A.Cmq = keep(-2.2 * at * Vh * lh / s.c * (jet ? .75 : 1) - 1.5, A.Cmq); A.Cde = keep(at * Vh * (jet ? .32 : .52), A.Cde, .7, 1.6);
      if (s.id === 'su25') { A.Cma = -.85; A.Cmq = -14; } // straight wing and a long tail, as steady as an A-10
      else if (A.Cma < -.2) A.Cma = keep(A.Cma * Vh / (big ? 1.05 : kind === 'light' ? .62 : .5), A.Cma, .7, 1.35);
    }
    if (r.tail !== 'n' && Vv > .008) { A.Cnb = keep(av * Vv * (jet ? 1 : .95) - (big ? .07 : .035), A.Cnb, .7, 1.6); A.Cnr = keep(-2 * av * Vv * lv / s.b - .02, A.Cnr, .6, 1.8); A.Cdr = keep(av * Vv * .42, A.Cdr, .75, 1.5); A.Cyb = keep(-av * t.Sv / s.S - .25, A.Cyb, .6, 1.5); }
    A.Clp = keep(-A.CLa / 12 * (1 + 3 * tr) / (1 + tr) * .82, A.Clp, .55, 1.5);
    const wy = r.wy ?? (kind === 'fighter' && s.eng.type !== 'prop' ? .1 : -.8); A.Clb = clamp(-(r.g[5] * .0115 + (wy > .5 ? .045 : wy < -.5 ? -.025 : 0)), -.14, .03); if (r.tail === 'n') A.Clb = -.02;
    // Heavy engines out on the wing make an aircraft slow to start and stop a roll
    if (['pod', 'wprop', 'pair', 'tilt', 'joby'].includes(r.E?.[0]) || r.E?.[0] === 'set' && Math.max(...s.eng.y) > s.b * .1) { const m0 = s.mass.empty + s.mass.payload + .4 * s.mass.fuel, me = s.eng.type === 'prop' ? s.eng.power / 1000 * (r.electric ? .35 : .62) + 60 : s.eng.mil / (G * 5.4); s.I[0] = m0 * (s.b * .21 / 2) ** 2 + s.eng.y.reduce((a, y) => a + me * y * y, 0); s.I[2] = Math.max(s.I[2], s.I[0] * .55 + s.I[1] * .8); }
    if (h.roll) { s.limits.p = h.roll * D; }
    // Ailerons sized so that full stick gives the quoted roll rate at a typical fighting or cruising speed
    if (h.el) A.Cde *= h.el; if (h.k) A.K *= h.k; if (h.rv) s.stiff = .6125 * (h.rv * KT) ** 2;
    const Vr = h.rv ? h.rv * KT : (s.eng.type === 'prop' ? Math.min(s.v.cruise, 200) : s.v.cruise) * KT, need = Math.abs(A.Clp) * s.limits.p * s.b / (2 * Vr) * 1.12; if (!r.vt) A.Cda = clamp(need, A.Cda * .3, A.Cda * 2.4);
  }
  A.ClbCL = -.22 * Math.sin(2 * sweep) * (jet ? .6 : .75); A.Cnda = -.18 * (big ? .5 : jet ? .35 : 1); // swept wings roll away from a sideslip; a lowered aileron drags its wing back
  // Slender wings and leading-edge extensions roll up a vortex: less lift per degree at first, much more when pulled hard
  const Kv = h.vort ?? (sweep > 46 * D && s.supersonic ? 1.5 : r?.lerx || s.id === 'f16' ? .9 : sweep > 40 * D && s.supersonic ? .5 : 0); if (Kv && !/^x|shuttle/.test(r?.body || '')) { A.Kv = Kv; A.CLa -= Kv * .55 * s.limits.alpha; }
  // Wing in six strips, three a side. y in spans from the centreline; w: share of the lift; as: change of stalling angle.
  const c = y => 1 - (1 - tr) * y * 2, E = [.11, .28, .44], sum = E.reduce((a, y) => a + c(y), 0) * 2, tip = (tr - .45) * .075 - Math.sin(sweep) * .05 + (big ? .02 : .012), ym = E.reduce((a, y) => a + c(y) * y, 0) * 2 / sum;
  s.strips = [-1, 1].flatMap(q => E.map((y, i) => ({ q, y: q * y, w: c(y) / sum, as: tip * [-1, 0, 1][i] * (jet ? .4 : 1) + (h.slat && i === 2 ? .06 : 0) + (i === 0 ? 0 : q * (i / 2) * .004 * s.habit.drop), ail: [0, .35, 1][i], z: clamp(geo.tanS * (y - ym) * s.b / s.c, -.8, .8) })));
  s.rk = Math.min(1, Math.abs(A.Clp) / (2 * A.CLa * s.strips.reduce((a, k) => a + k.w * k.y * k.y, 0))); // strips take over from the damping figure only where the flow breaks away
  A.sepW = (kind === 'fighter' && jet ? .042 : .024) / s.habit.sharp;
  // Fuel: where it sits decides how it changes roll inertia and balance
  const wingTank = !jet && s.id !== 'spit' && s.id !== 'bf109'; s.tank = { x: ((wingTank ? .3 : .1) * s.b / 2) ** 2, y: (.1 * s.L) ** 2, cg: { p51: .06, spit: .02, f111: .03, conc: .02 }[s.id] ?? (jet ? .02 : .012) };
  // Without powered controls, the pilot's arms set the limit as the air load grows
  if (!s.stiff && s.law === 'direct' && (kind === 'light' && r?.c === 'ga' || s.steam && s.eng.type === 'prop')) s.stiff = .6125 * (s.limits.Vmo * KT * (big ? .8 : .85)) ** 2;
  s.gUlt = 1.5 * (s.limits.nz[1] || 2.5); // structure fails at one and a half times the limit load
  // A propeller is a gyroscope: its spin turns a pitch into a yaw
  if (s.eng.type === 'prop' && s.eng.dia && !r?.vt) { const R = s.eng.dia / 2, m = 2.6 * s.eng.blades * R ** 2.2 + (s.eng.turbine ? 0 : 3), om = s.eng.dia > 3 ? 1450 / 60 * 2 * Math.PI * (s.eng.turbine ? .75 : 1) : 2500 / 60 * 2 * Math.PI; s.eng.gyro = m * R * R / 3 * om; s.eng.om = om;
    // The ground crew bends small fixed tabs until the aircraft flies straight, hands off, in an easy cruise
    const V = s.v.climb * KT, qs = .6125 * V * V * s.S, CL = (s.mass.empty + s.mass.payload + .45 * s.mass.fuel) * G / qs, T = (A.CD0 + A.K * CL * CL) * qs; s.rig = { r: .8 * s.eng.torque * T * V / s.eng.eta / om / qs, y: s.eng.torque * T * s.eng.dia * (.035 * Math.max(0, 1 - V / 90) + .12 * Math.sin((CL - A.CL0) / A.CLa)) / qs }; }
}

// Lift curve and drag that change with the speed of sound: a supersonic wing drags much more when it pulls
export const indK = (A, M) => M <= .95 ? A.K : A.K + (Math.max(A.K, .26 * Math.sqrt(Math.max(.05, M * M - 1)) + .03) - A.K) * smooth(.95, 1.5, M);
export { smooth, clamp };
