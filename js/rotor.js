// Helicopter flight: main rotor, tail rotor, engines on a governor, and the help that holds attitude, height and speed.
// The rotor is one disc. Its thrust comes from blade pitch against inflow, its power from momentum theory plus the drag of the blades,
// so ground effect, translational lift, vortex ring state, rotor speed that droops and autorotation all follow from the same sums.
// Body axes as in physics.js: p rolls right, q lifts the nose, r turns right. Tandem rotors are treated as one disc with a stronger grip in pitch.
import { isa, powerLeft, wrapPi, G, KT, DEG } from './physics.js';
import { effects, systems } from './damage.js';
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const SLOPE = 5.7, CD0 = .0088, KAPPA = 1.12, REST = -.0087; // lift slope of a blade, its drag, extra induced power of a real disc, lowest blade pitch

// Downwash of a disc that moves up at x times its hover downwash, as a share of that downwash. Between 0 and -2 it is measured, not theory:
// the rotor works in its own wash there, which is the vortex ring state.
const axial = x => x >= 0 ? -x / 2 + Math.sqrt(x * x / 4 + 1) : x > -2 ? 1 - 1.125 * x - 1.372 * x * x - 1.718 * x ** 3 - .655 * x ** 4 : -x / 2 - Math.sqrt(x * x / 4 - 1);
// vh: downwash in the hover, vn: speed of the disc along its axis, vx: speed across it
export function inflow(vh, vn, vx) {
  if (vh < .05) return 0; const a = vh * axial(clamp(vn / vh, -12, 12)), k = smooth(.5, 1.3, vx / vh); if (k <= 0) return a;
  let v = vh * vh / Math.max(vh, vx); for (let i = 0; i < 6; i++) v += (vh * vh / Math.hypot(vx, vn + v) - v) * .5; return a + (v - a) * k;
}
// Share of the downwash that is left near the ground. z: height of the hub
const cushion = (H, z, vx, vi) => 1 - Math.min(.5, (H.R / (4 * Math.max(z, .5 * H.R))) ** 2 * 1.35 / (1 + (vx / Math.max(1, vi)) ** 2 * .6));
// Power the blades need against their own drag, in watts. cts: blade loading, mu: advance ratio
const profile = (H, rho, tip, mu, cts) => { const over = Math.max(0, cts - H.cts(mu) * .86), mach = Math.max(0, tip * (1 + mu) / 335 - .88); return rho * H.A * tip ** 3 * H.sig / 8 * (CD0 + .6 * cts * cts + 9 * over * over + 2.4 * mach * mach) * (1 + 4.65 * mu * mu); };
// Power for level flight at v metres per second with weight W (newtons), for the menus and for matching published speeds
export function levelPower(H, rho, W, v, flat = H.flat) {
  const D = .5 * rho * v * v * flat, T = Math.hypot(W, D), vh = Math.sqrt(T / (2 * rho * H.A)), vn = v * D / T, vx = v * W / T, tip = H.om * H.R, vi = inflow(vh, vn, vx);
  const main = T * (vn + KAPPA * vi) + profile(H, rho, tip, vx / tip, T / (rho * H.A * H.sig * tip * tip)); return (main * (H.two ? 1.02 : 1.02 + .07 * (1 - .55 * smooth(12, 45, v)))) / .97;
}
// Power the engines can give together, limited by the gearbox. live: share of the engines that run
export const shaft = (s, at, live = 1) => Math.min(s.heli.box, s.eng.n * s.eng.power * live * powerLeft(s.eng, at));

// Completes a helicopter after fleet.js has worked out the ordinary figures. q: see js/fleet/helis.js
export function fitHeli(s, r, q) {
  const z = m => m - q.cg, R = q.d / 2, A = Math.PI * R * R * (q.tandem ? 1.85 : q.coax || 1), n = q.n * (q.hub2 ? 2 : 1), hub = [q.hub[0], z(q.hub[1])], hub2 = q.hub2 && [q.hub2[0], z(q.hub2[1])], tr = q.tr && [q.tr[0], q.tr[1], z(q.tr[2]), q.tr[3], q.tr[4]];
  const H = s.heli = { ...q, hub, hub2, tr, R, A, om: q.rpm * Math.PI / 30, dir: q.cw ? -1 : 1, sig: n * q.c * R / A, box: q.box * 1000, two: !!hub2, arm: tr ? tr[2] : (s.L - q.cg) * .85, span: hub2 ? hub2[1] - hub[1] : 0, J: n * q.bm * R * R / 3, flat: 1 };
  H.cts = mu => .165 - .11 * Math.min(.5, mu); // highest blade loading. It falls with speed, because the blade that runs away from the air stalls
  const M = s.mref = s.mass.empty + s.mass.payload + .5 * s.mass.fuel, W = M * G, at = isa(0), v = r.top[0] * KT, P = shaft(s, at);
  let lo = .2, hi = 50; for (let i = 0; i < 30; i++) { const f = (lo + hi) / 2; if (levelPower(H, at.rho, W, v, f) < P) lo = f; else hi = f; } H.flat = Math.min(lo, .3 * W / (.5 * at.rho * v * v)) * (q.dk || 1); H.slow = lo > H.flat * 1.3; H.vt = v; // drag area that gives the published top speed with the power there is
  const k = q.tandem ? [.45, .27, .26] : [.42, .18, .17]; s.I = [M * (k[0] * Math.max(s.w, 1.6)) ** 2, M * (k[1] * s.L) ** 2, M * (k[2] * s.L) ** 2];
  H.K = q.stiff * W * R * .02; // a hub with stiff blades turns the body by itself. Two-bladed rotors hang on a hinge and only pull
  H.thMax = 3 * (2 * .15 / SLOPE) + 1.5 * Math.sqrt(H.sig * .15 / 2); H.side = s.L * s.h * .42; H.top = s.L * s.w * .45; H.Tt = tr ? 2 * levelPower(H, 1.225, s.mass.max * G, 0) / H.om / H.arm : 0; // the tail rotor can push twice as hard as a hover needs
  s.vtol = { prop: 1, heli: 1, rate: 15 }; s.vsL = Math.min(10, H.climb || 9); s.supersonic = false; s.stiff = 0; s.hud = false; s.steam = !!r.steam; s.bank = 0; s.autoFlap = false; const g = s.gear, [gh, mn, mm, tk, ny] = q.gear;
  Object.assign(g, { y: -gh, noseY: -(ny ?? gh), nose: [0, z(q.skid ? mm : mn)], mains: [-tk, tk].map(x => [x, z(q.skid ? mn : mm)]), travel: q.skid ? .14 : .34, fixed: !q.up, brake: q.skid ? 0 : .35, wr: q.wheel || .05, steer: 40 * DEG, vsMax: 4 }); /* skids stand on both front ends and the middle of the back, so that a sliding landing does not trip them */ g.rest = ny ? Math.atan((gh - ny) / (z(mn) - z(mm))) : 0;
  Object.assign(s, { gearCD: 0, flaps: [['UP', 0, 0, 0]], flapVmo: [999], toFlap: 0, ldFlap: 0, cam: Math.max(s.L, q.d) * .6 + gh + 4, size: q.d, hull: [[0, -.25 * s.h, s.geo.z0 + .1], [0, tr ? .3 : 0, s.geo.z1 - .1], [-s.b / 2, 0, .2], [s.b / 2, 0, .2], [0, -s.h * .48, 0]] });
  s.limits = { ...s.limits, nz: [-.3, q.g || 3], bank: 60 * DEG, p: (q.roll || 60) * DEG, q: 40 * DEG, slow: true }; s.v = { r: 0, ref: q.vy, climb: q.vy, cruise: Math.round(r.top[0] * .9) };
  H.rim = q.tandem ? [[0, hub[0], hub[1] - R], [-R, hub[0], hub[1]], [R, hub[0], hub[1]], [0, hub2[0], hub2[1] + R]] : [[0, -1], [0, 1], [-1, 0], [1, 0]].map(([a, c]) => [a * R, hub[0], hub[1] + c * R]);
}
// Points of the blades for contact.js. 0 is the main rotor (the front one of a tandem), 1 the tail rotor or the rear one
export const rotorPoints = s => { const H = s.heli, L = H.rim.map((p, i) => [p, H.tandem && i === 3 ? 1 : 0]); if (H.coax) L.push([[0, H.hub2[0], H.hub2[1] - H.R], 1], [[0, H.hub2[0], H.hub2[1] + H.R], 1]); if (H.tr) L.push([[H.tr[0], H.tr[1] - (H.fan ? 0 : H.tr[3] * .95), H.tr[2]], 1]); return L; };

// Called from Flight.place: a rotor at full speed and a trimmed attitude. Returns the pitch angle
export function placeHeli(f, { speed = 0, ground = false, throttle, y = 0 }) {
  const s = f.s, H = s.heli, W = f.mass * G, rho = isa(y, f.env.dT).rho, D = .5 * rho * speed * speed * H.flat;
  f.rpm = 1; f.hb = 1; f.noz = f.nozCmd = 90; f.fa = f.fb = 0; f.tailX = 0; f.over = 0; f.stall = f.ring = 0; f.load = .5; f.need = 0; f.ask = { I: [0, 0, 0] }; f.trim = 0; f.eng.forEach(e => { e.n1 = 85; });
  f.vi = ground ? 0 : inflow(Math.sqrt(W / (2 * rho * H.A)), 0, speed); const tip = H.om * H.R, mu = speed / tip, th = ground ? REST : (2 * W / (rho * H.A * H.sig * tip * tip * SLOPE) + f.vi / tip / 2 + mu * D / W / 2) / (1 / 3 + mu * mu / 2); f.col = th;
  f.in.throttle = ground ? 0 : throttle !== undefined && f.assist ? throttle : f.assist ? .5 : lever(H, th); return ground ? s.gear.rest : speed > 3 ? -Math.atan(D / W) : 0;
}
const lever = (H, th) => clamp((th - REST) / (H.thMax - REST), 0, 1);

// What the pilot wants, worked out from the stick, the mouse or the autopilot: pitch (th), bank (ph), turn rate (r) and climb (vs).
// Hands off, the help keeps the speed it has, or stands still when that is almost nothing.
function want(f, c, dt, { V, live }) {
  const s = f.s, H = s.heli, i = f.in, a = f.ap, on = f.onGround, L = s.limits, sh = Math.sin(f.hdg), ch = Math.cos(f.hdg), gu = f.vel.x * sh - f.vel.z * ch, gv = f.vel.x * ch + f.vel.z * sh, hm = f.hov && !a.on, slow = hm ? 1 - smooth(16, 26, V) : 1 - smooth(9, 20, V), vh = Math.sqrt(f.mass * G / (2 * f.at.rho * H.A));
  const down = (H.nose || 24) * DEG * (1 - f.over), turn = ph => G / Math.max(9, V) * Math.tan(ph) * smooth(5, 16, V), slip = V > 8 ? clamp(f.beta, -.4, .4) * smooth(8, 20, V) * 1.2 : 0; let key = null;
  // Keeps a forward speed by pitch. The integral learns how far the nose must hang at this speed
  const hold = (v, k = .55) => { const e = clamp(v - gu, -9, 9); c.i = clamp((c.i ?? f.theta) - e * dt * .022, -down, .2); return clamp(c.i - e * k / G, -down, .24); }, still = (x = 0) => { const e = clamp(x - gv, -4, 4); c.j = clamp((c.j || 0) + e * dt * .012, -.12, .12); return clamp(.6 * e / G + c.j, -.3, .3); };
  if (a.on && a.hov && f.hc) { Object.assign(c, f.hc); c.v0 = null; c.i = f.theta; return; }
  if (a.on) {
    if (a.point) { const dx = a.point[0] - f.pos.x, dz = a.point[1] - f.pos.z, k = .22, m = 8; c.th = hold(clamp((dx * sh - dz * ch) * k, -m, m)); c.ph = still(clamp((dx * ch + dz * sh) * k, -m, m)); c.r = clamp(wrapPi(a.hdg - f.hdg), -.35, .35); }
    else { const e = a.spd - f.ias; c.v0 = null; c.th = hold(gu + clamp(e, -6, 6)); c.ph = clamp(f.apBank || 0, -.5, .5); c.r = slow * clamp(wrapPi(a.hdg - f.hdg), -.3, .3) + (1 - slow) * (turn(f.phi) + slip); if (slow > .01) c.ph = c.ph * (1 - slow) + still() * slow; }
    c.vs = clamp(Math.sin(f.apGamma || 0) * Math.max(s.kind === 'light' ? 22 : 40, V), -8, 10) ; if (c.vs > 0) c.vs *= 1 - f.over; c.vs = Math.max(c.vs, -Math.max(2.5, slow > .5 ? .4 * vh : 9)); return;
  }
  const aim = f.aim, pk = Math.abs(i.pitch) > .03 ? i.pitch : null, rk = Math.abs(i.roll) > .03 ? i.roll : null, yk = Math.abs(i.yaw) > .03 ? i.yaw : null;
  // Hover mode, as in War Thunder: the stick asks for a walking speed ahead, back or to a side, and let go the helicopter stops and stays over its spot
  let go = 0, across = 0; if (hm) {
    const idle = pk === null && rk === null; if (!idle || on || Math.hypot(gu, gv) > 6) f.spot = null; else if (!f.spot && Math.hypot(gu, gv) < .6) f.spot = [f.pos.x, f.pos.z];
    if (f.spot) { const dx = f.spot[0] - f.pos.x, dz = f.spot[1] - f.pos.z; go = clamp((dx * sh - dz * ch) * .25, -2, 2); across = clamp((dx * ch + dz * sh) * .25, -2, 2); } else { go = -(pk || 0) * 10; across = (rk || 0) * 7; }
  } else f.spot = null;
  // Pitch: the nose goes to the mark, or as far as the stick says
  if (hm) { c.v0 = null; c.th = hold(go); }
  else if (pk !== null) { c.th = clamp(pk * .42, -down, .38); c.v0 = null; c.i = f.theta; }
  else if (aim && Math.abs(aim.y) < .05 && Math.abs(gu) < 7 && !on) { if (c.v0 !== 0) { c.v0 = 0; c.i = 0; } c.th = hold(0); } // a level mark at walking pace: stand still
  else if (aim) { c.th = clamp(Math.asin(clamp(aim.y, -1, 1)), -down, .45); c.v0 = null; c.i = f.theta; }
  else { if (c.v0 == null) { c.v0 = Math.abs(gu) < 5 ? 0 : gu; if (c.v0 === 0) c.i = 0; } c.th = hold(c.v0); }
  if (H.slow && V > H.vt - 5 && !(c.v0 != null && c.v0 < H.vt) && !f.eng.every(e => e.fail)) c.th = Math.max(c.th, hold(H.vt)); // some could pull themselves faster than they are allowed to go
  // Bank and turn
  const most = L.bank * .8; c.ph = hm ? still(across) * slow : rk !== null ? rk * most : slow > 0 ? still() * slow : 0; c.r = yk !== null ? yk * (.9 * slow + .25) : 0; if (V > (hm ? 20 : 9)) c.r += turn(f.phi) + (yk === null ? slip : 0);
  if (aim && yk === null) { // below walking pace the tail rotor turns the nose, at speed the helicopter banks into the turn
    const e = wrapPi(Math.atan2(aim.x, -aim.z) - f.hdg), rr = clamp(e * 1.9, -.9, .9), b = clamp(Math.atan(rr * V / G), -most, most); if (hm) { c.ph = b * (1 - slow) + still(across) * slow; c.r = rr * slow + (1 - slow) * (turn(f.phi) + slip * .5); } else if (rk === null) { c.ph = b * (1 - slow) + still() * slow * (Math.abs(aim.y) < .97 ? 1 : 0); c.r = rr * slow + (1 - slow) * (turn(f.phi) + clamp(e, -.12, .12) * 1.8 + slip * .5); } else c.r = rr * slow + (1 - slow) * turn(f.phi);
  }
  if (on && i.throttle < .45 && yk === null) c.r = 0;
  // Climb: the middle of the lever holds the height
  const x = (clamp(i.throttle, 0, 1) - .5) * 2, k = Math.abs(x) < .1 ? 0 : (x - Math.sign(x) * .1) / .9; c.vs = k > 0 ? k * (H.climb || 9) * (1 - f.over) : k * (slow > .5 ? Math.max(2.5, .45 * vh) : 9); if (f.ra < 12 && c.vs < 0) c.vs = Math.max(c.vs, -(.7 + f.ra * .25)); if (on && x < -.05) c.vs = -2; if (on && pk === null && c.vs <= .05) { c.th = s.gear.rest; c.i = 0; } // stands as its wheels stand
  // No engine: the rotor lives on the air that comes from below. The help keeps the best speed, flares near the ground and spends the rotor's speed on a soft landing
  if (live < .2 && on && f.gs < 30 && !H.skid) i.brake = Math.max(i.brake, .7);
  if (live < .2 && !on) { c.auto = true; const flare = c.fl = f.ra < 60 && (c.fl || f.ra < (gu * .6 - f.vs * .9) * (s.L > 30 ? 1.2 : 1)); if (pk === null && !aim) { c.v0 = null; c.th = f.ra < (s.L > 20 ? 8 : 6) ? .05 : flare ? clamp((gu - 3) * .035, -.02, .36) : Math.max(-.2, hold(H.vy * KT)); } c.soft = f.ra < 24; c.vs = -Math.min(14, 1 + f.ra * .5); } else c.auto = c.fl = false;
}

// One step of the flight. Works out forces and moments, then Flight.settle adds the ground and moves the aircraft
export function heliStep(f, dt) {
  const s = f.s, H = s.heli, i = f.in, B = f.body, dg = effects(f), sy = B.sys; f.t += dt; f.derive(dt); if ((f.sysT = (f.sysT || 0) + dt) > .0665) { systems(f, f.sysT); f.sysT = 0; if (f.gone) return; }
  const pres = 1 - (dg.dry || 0); if (s.gear.fixed) f.gearDown = true; if (!sy.gearJam) f.gearPos = clamp(f.gearPos + (f.gearDown ? dt * Math.max(pres, .3) : -dt * pres) / s.gear.time, 0, 1);
  f.hb = 1; f.noz = 90; f.sonic = false; f.sb = null; const m = f.mass, W = m * G, rho = f.at.rho, [p, q, r] = f.w, I = f.I, on = f.onGround, c = f.ask, help = f.assist || f.ap.on || !!f.aim, TD = H.tandem, two = H.two;
  // Share of each rotor that is still there
  const r0 = B.prop[0] ?? 1, r1 = (B.prop[1] ?? 1) * (!two && B.lost.has('tail') ? 0 : 1), lift = two ? (r0 + r1) / 2 : r0, u = f.av.dot(f.f), v = f.av.dot(f.r), w = f.av.dot(f.u), V = f.tas;
  f.autopilot(dt);
  // ---- Engines. The governor gives the power that keeps the rotor at its speed, as far as there is any ----
  const live = f.eng.reduce((a, e) => a + (e.fail || f.fuel <= 0 ? 0 : e.pw * smooth(40, 60, e.n1)), 0) / s.eng.n, most = shaft(s, f.at, live) * dg.eng, om = Math.max(.5, f.rpm * H.om), tip = Math.max(6, om * H.R);
  f.load = clamp(f.load + (clamp(f.need + 1.5 * H.J * H.om * H.om * (1 - f.rpm), 0, on && f.rpm < .93 ? Math.min(most, f.need + H.J * H.om * H.om / 20) : most) / H.box - f.load) * Math.min(1, dt / (s.eng.turbine ? .3 : .18)), 0, most / H.box); const P = f.load * H.box * .97; let ff = 0;
  const share = clamp(f.load * H.box / Math.max(1, s.eng.n * s.eng.power * Math.max(.1, live)), 0, 1);
  for (const e of f.eng) { const dead = e.fail || f.fuel <= 0, go = dead ? 0 : 68 + 32 * share; e.n1 += (go - e.n1) * Math.min(1, dt / (dead ? 2.5 : e.n1 < 60 ? 3 : .5)); e.ab = e.rev = e.thrust = 0; e.dead = dead ? (e.dead || 0) + dt : 0; e.ff = dead ? 0 : (.12 + .88 * share) * s.eng.power * s.eng.sfc; ff += e.ff; }
  f.thr = f.hT = 0; f.ff = ff; if (!f.infiniteFuel) { if (f.ext > 0) f.ext = Math.max(0, f.ext - ff * dt); else f.fuel = Math.max(0, f.fuel - ff * dt); }
  f.over = clamp(f.over + (live > .2 ? Math.max((f.need / Math.max(1, most) - .97) * 1.5, (.985 - f.rpm) * 14) : -1) * dt, 0, 1); // near full power the help stops asking for more speed or climb
  if (help) want(f, c, dt, { V, live });
  // ---- Thrust. The disc is tilted by the flapping of its blades: fa backward, fb to the right ----
  const vn = w - u * f.fa + v * f.fb, vx = Math.hypot(u, v), mu = vx / tip, kT = .5 * rho * H.A * H.sig * tip * tip * SLOPE * lift, g1 = 1 / 3 + mu * mu / 2, hub = Math.max(1, f.agl + H.hub[0]); let th;
  if (help) { // the blade pitch for the climb that is wanted. It gives way when the rotor slows down: with dead engines that is an autorotation
    const idle = on && c.vs <= .05, T0 = idle ? .05 * W : c.auto && !c.soft ? W / Math.max(.5, f.u.y) * clamp(1 + 2.5 * (f.rpm - 1) + 4 * (f.rpm - (c.rp ?? f.rpm)) / dt, .5, 1.5) : m * (G + clamp(1.7 * (c.vs - f.vs), -4.5, 5)) / Math.max(.5, f.u.y) - (f.wl || 0), low = live < .2 && f.ra < 11 ? .66 : .95; c.rp = f.rpm; c.T = (c.T ?? T0) + (T0 - (c.T ?? T0)) * Math.min(1, dt * (idle ? 2 : 7));
    th = (c.T / Math.max(1, kT) + (vn + f.vi) / tip / 2) / g1 - .25 * Math.max(0, low - f.rpm) * (on ? 0 : 4);
  } else th = REST + (H.thMax - REST) * clamp(i.throttle, 0, 1);
  f.col += clamp(clamp(th, REST, H.thMax) - f.col, -dt * .6, dt * .6);
  let T = kT * (f.col * g1 - (vn + f.vi) / tip / 2); const lim = Math.max(1, H.cts(mu) * rho * H.A * H.sig * tip * tip * lift); f.stall = on ? 0 : smooth(.86, 1.08, T / lim); if (T > lim * .8) T = lim * (.8 + .2 * Math.tanh((T / lim - .8) / .2)); T = Math.max(T, -.3 * W); // blades that stall stop giving more
  const vh = Math.sqrt(Math.max(0, T) / (2 * rho * H.A)), vg = inflow(vh, vn, vx) * cushion(H, hub, vx, vh), sink = -vn / Math.max(1, vh); f.vi += (vg - f.vi) * Math.min(1, dt * 9); f.ring = on ? 0 : smooth(.5, .85, sink) * (1 - smooth(1.4, 1.8, sink)) * (1 - smooth(.5, 1.1, vx / Math.max(1, vh)));
  const spin = Math.min(1, f.rpm * 4), Pr = T * (vn + f.vi + (KAPPA - 1) * vg) + profile(H, rho, tip, mu, Math.abs(T) / Math.max(1, rho * H.A * H.sig * tip * tip * Math.max(.1, lift))) * spin * (two ? 1.02 : 1), Q = Pr / om, tw = Math.abs(f.tailX), Pt = two ? 0 : H.fan === 1 || r1 ? tw * (1.3 * Math.sqrt(tw / (2 * rho * Math.PI * H.tr[3] ** 2)) * (1 - .55 * smooth(12, 45, V)) + 3) : 0;
  f.need = Math.max(0, Pr + Pt + .02 * H.box * f.rpm); f.rpm = Math.min(1.2, Math.sqrt(Math.max(0, H.om * H.om * f.rpm * f.rpm + 2 * (P - Pr - Pt - .02 * H.box * f.rpm) * dt / H.J)) / H.om); if (!lift) f.rpm = 0; else if (live < .2 && on) f.rpm = Math.max(0, f.rpm - dt * .035);
  // ---- Cyclic: the disc is tilted, the hub pulls the body after it. Speed blows the disc back, and it lags behind a turning body ----
  const turn = Math.min(1, f.rpm * f.rpm), gr = Math.max(1, Math.abs(T) * H.hub[0] + H.K * turn), gp = TD ? Math.max(1, gr + .55 * Math.max(W * .3, T) * H.span / 2) : gr, blow = clamp(mu * (8 / 3 * f.col - 2 * (vn + f.vi) / tip), -.12, .12) * (TD ? .25 : 1), slug = Math.min(.6, 16 / (9 * om)), X = f.fx?.auth ?? 1, mx = .21 * X, N3 = c.I; let ca, cb;
  if (help) { const k = on ? live < .2 ? .9 : c.vs <= .05 && f.gs < 3 ? .04 : .3 : 1, rq = clamp(2.6 * (c.th - f.theta), -.6, .6), rp = clamp(2.8 * (c.ph - f.phi), -s.limits.p, s.limits.p), yaw = G / Math.max(12, V) * Math.sin(f.phi) * Math.tan(f.phi) * smooth(8, 16, V), e1 = rq + yaw - q, e2 = rp - p; if (on) N3[0] = N3[1] = 0; else { N3[0] = clamp(N3[0] + e1 * dt * 1.2, -.6, .6); N3[1] = clamp(N3[1] + e2 * dt * 1.2, -.6, .6); }
    ca = k * I[1] * (4 * e1 + 2 * N3[0]) / gp - blow + slug * q; cb = k * I[0] * (5 * e2 + 2 * N3[1]) / gr + slug * p; }
  else { f.trim = clamp(f.trim + i.trimRate * dt * .25, -1, 1); ca = .13 * clamp(i.pitch, -1, 1) + .1 * f.trim - 1.2 * q * I[1] / gp; cb = .09 * clamp(i.roll, -1, 1) - 1.6 * p * I[0] / gr; } // by hand the stick moves the disc itself. A little damping is left on, as in most helicopters
  if (sy.on) { ca *= sy.cut.e; cb *= sy.cut.a; if (sy.jam.e) ca = sy.jam.e.v * .15; if (sy.jam.a) cb = sy.jam.a.v * .15; }
  ca = clamp(ca, -mx, mx); cb = clamp(cb, -mx, mx); const lag = Math.min(1, dt * Math.max(2, om * .5)); f.fa += (ca + blow - slug * q - f.fa) * lag; f.fb += (cb - slug * p - f.fb) * lag; f.surf.e = ca / .21; f.surf.a = cb / .21;
  let Lm = gr * turn * f.fb, Mm = gp * turn * f.fa + (TD ? T * .5 * (r0 - r1) * H.span / 2 : 0), Nm = 0;
  // ---- Turning. The body wants to turn against the rotor, and the tail rotor pushes sideways to stop it ----
  const fin = .5 * rho * V * H.fin * H.arm * 2.4 * dg.fin, push = H.Tt * r1 * turn * rho / 1.225; let M;
  if (help) { const e = clamp(c.r - r, -1, 1); N3[2] = on ? 0 : clamp(N3[2] + e * dt * 1.2, -.4, .4); M = I[2] * (3 * e + 2 * N3[2]) * (on ? .5 : 1) - fin * v; } else M = I[2] * (1.3 * i.yaw - .8 * r);
  if (sy.on) { M *= sy.cut.r; if (sy.jam.r) M = I[2] * 1.3 * sy.jam.r.v; }
  if (two) { const g = (TD ? .05 * H.span : .035 * H.R) * Math.max(0, T) * Math.min(r0, r1) * X; M = clamp(M, -g, g); f.tailX = 0; f.surf.r = g > 1 ? M / g : 0; Nm += M + Q * (r0 - r1) * .5; }
  else { const tq = Q * H.dir, back = help ? tq : (tq + (f.tq0 ??= levelPower(H, 1.225, W, 0) / H.om * .8) * H.dir) / 2; f.tailX += (clamp((back - M) / H.arm, -push * (H.dir > 0 ? .5 : 1), push * (H.dir > 0 ? 1 : .5)) - f.tailX) * Math.min(1, dt * 12); f.surf.r = clamp(-(f.tailX - back / H.arm) / Math.max(1, H.Tt * .5), -1, 1); Nm += (on && T < .3 * W ? .5 : 1) * (tq - f.tailX * H.arm); }
  Nm += fin * v - .5 * rho * H.side * (s.L / 2) ** 3 * .12 * r * Math.abs(r) - fin * H.arm * r * .5; Mm -= .5 * rho * V * (H.stab || 1) * H.arm * H.arm * 2 * q; Lm += .5 * rho * V * H.fin * -v * .4;
  // ---- Body ----
  const F = f.F.set(0, -W, 0), k = .5 * rho * V, dr = H.flat * (1 + dg.drag * 8) + f.storeCD * s.S + (s.gear.fixed ? 0 : .5 * f.gearPos) + (B.lost.has('door') ? .3 : 0), wing = H.wing ? .5 * rho * u * Math.abs(u) * H.wing * clamp(.25 + 4 * Math.atan2(-w, Math.max(5, u)), -1, 1.1) * smooth(8, 20, u) * (dg.d[0] + dg.d[5]) / 2 : 0; f.wl = wing * f.u.y;
  F.addScaledVector(f.f, -k * dr * u - T * f.fa).addScaledVector(f.r, -k * H.side * v + T * f.fb + f.tailX).addScaledVector(f.u, -k * H.top * w * (1 - .7 * smooth(8, 35, V)) + T + wing);
  const tb = f.turb; Lm += tb[3] * I[0] * .05; Mm += tb[4] * I[1] * .04; Nm += tb[5] * I[2] * .04; f.nzA = f.nz; f.cl = f.cd = f.sep = f.buffet = f.strain = 0; f.Fay = 0;
  let vib = (r0 < 1 || r1 < 1) && f.rpm > .2 ? .25 + .5 * (2 - r0 - r1) : 0; for (const e of f.eng) vib = Math.max(vib, e.vib || 0); f.vib = vib; if (vib) { const j = vib * Math.sin(f.t * om * .7) * .6; Mm += I[1] * j; Lm += I[0] * j; }
  if (f.ring > .05) { const j = f.ring * .5; Lm += I[0] * j * Math.sin(f.t * 5.1); Mm += I[1] * j * Math.sin(f.t * 3.7 + 1); }
  f.shake = Math.max(f.stall * .5, f.ring * .45, vib * .7, .16 * smooth(6, 12, V) * (1 - smooth(14, 22, V)) * (on ? 0 : 1), f.shake - dt * 2); // the shudder on the way from hover to forward flight is real
  f.settle(dt, Lm, Mm, Nm);
}
