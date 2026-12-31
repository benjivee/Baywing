// Figures for the moving systems of each aircraft: how long the gear takes and what airbrakes it really has. No graphics here, so the tests can use it too.
import { pick } from './fleet/all.js';

// Seconds from locked up to locked down, doors included. Estimates from type and size.
const GEAR_T = { be35: 4, b738: 9, b38m: 9, p8: 9, a320: 10, a21x: 10, a223: 9, b744: 13, b748: 13, b77w: 13, b779: 13, b77f: 13, b789: 12, b76f: 11, a333: 12, a339: 12, a332f: 12, a359: 12, a35k: 13, a388: 15, conc: 12, ovt: 11, f16: 5, f15: 5, f22: 5, f35: 5.5, f18: 5.5, f14: 6, ef2k: 5, raf: 5, gripen: 5, su57: 5.5, su35: 5.5, mig29: 5, mig31: 7, j20: 5.5, m2000: 5, b2: 10, b21: 10, b1b: 10, x47b: 6, a10: 6, su25: 6, tor: 6, f111: 7, a1: 7, av8b: 6, b52: 10, c130: 12, c17: 12, c5: 18, a400: 11, a124: 14, a225: 14, c23: 7, spit: 8, bf109: 8, p51: 9, a6m: 9, fw190: 8, hurri: 9, dc3: 12, b17: 13, lanc: 13, moss: 11, sr71: 8, u2: 8, e3: 10, e2: 7, v22: 7, v280: 7, be200: 9, cl415: 9, do31: 9, x15: 3, x1: 4, x37b: 5, x59: 5, xb70: 12, prot: 8, joby: 6 };
Object.assign(GEAR_T, pick('gs'));
export const gearTime = s => GEAR_T[s.id] || (s.cat === 'biz' ? 6 : s.kind === 'airliner' ? 9 : 5);

// Airbrakes. cd: drag of the open brake, on the wing area   cl: lift lost   t: seconds to open fully   q: air pressure in kPa above which the air pushes it part of the way shut
//   n: what it is, for the player   surf: no airbrake panels, the flight computer spreads the control surfaces instead (2: only the rudders)
// Drag comes from the size of the panels and about 1.1 times their frontal area. Pressures and times are estimates.
const SP = (cd, cl = -.3, t = 1.2, q = 15) => ({ cd, cl, t, q, n: 'Wing spoilers' });
const BRAKE = {
  f16: { cd: .045, t: 1.3, q: 45, n: 'Split airbrakes beside the nozzle' }, f15: { cd: .052, t: 2, q: 26, n: 'Dorsal airbrake' }, f14: { cd: .04, t: 1.6, q: 32, n: 'Airbrakes above and below the tail' }, ef2k: { cd: .036, t: 1.8, q: 28, n: 'Dorsal airbrake' }, gripen: { cd: .036, t: 1.4, q: 32, n: 'Airbrakes on the rear fuselage' },
  mig29: { cd: .04, t: 1.6, q: 30, n: 'Airbrakes above and below the tail' }, mig31: { cd: .03, t: 1.8, q: 30, n: 'Airbrakes under the intakes' }, m2000: { cd: .03, t: 1.2, q: 38, n: 'Airbrakes above and below the wing' }, su25: { cd: .055, t: 1.6, q: 24, n: 'Split wingtip pods' }, a10: { cd: .11, cl: -.06, t: 1.6, q: 17, n: 'Split ailerons' }, av8b: { cd: .032, t: 1.5, q: 28, n: 'Airbrake under the fuselage' },
  tor: { cd: .055, t: 1.6, q: 32, n: 'Airbrakes beside the fin' }, f111: { cd: .05, t: 2.2, q: 24, n: 'Airbrake under the fuselage' }, a1: { cd: .085, t: 2.2, q: 16, n: 'Dive brakes on the rear fuselage' },
  b2: { cd: .03, t: 1.8, q: 18, n: 'Split drag rudders' }, b21: { cd: .03, t: 1.8, q: 18, n: 'Split drag rudders' }, x47b: { cd: .034, t: 1.3, q: 28, n: 'Upper and lower wing panels' }, b52: SP(.038, -.28, 1.6, 14), b1b: SP(.03, -.2, 1.4, 22), u2: { cd: .035, cl: -.1, t: 2, q: 8, n: 'Airbrakes on the rear fuselage' },
  f22: { cd: .03, t: 1, q: 30, surf: 1, n: 'Spread control surfaces' }, f35: { cd: .032, t: 1, q: 30, surf: 1, n: 'Spread control surfaces' }, su57: { cd: .03, t: 1, q: 30, surf: 1, n: 'Spread control surfaces' }, su35: { cd: .032, t: 1, q: 30, surf: 2, n: 'Spread rudders' }, j20: { cd: .03, t: 1, q: 30, surf: 1, n: 'Spread control surfaces' }, f18: { cd: .036, t: 1, q: 28, surf: 2, n: 'Spread rudders and small spoilers' },
  b738: SP(.05, -.35), a320: SP(.048, -.35), b744: SP(.042), c17: SP(.05, -.35, 1.1), c5: SP(.045), a400: SP(.04, -.25), a124: SP(.045), a225: SP(.042), hdjt: { cd: .035, t: 1.5, q: 18, n: 'Split tailcone' },
  x15: { cd: .09, t: 1.6, q: 60, n: 'Split fins' }, x37b: { cd: .09, t: 1.8, q: 20, n: 'Dorsal airbrake' },
};
for (const [id, b] of Object.entries(pick('br'))) if (b) BRAKE[id] = Array.isArray(b) ? SP(...b) : b;
// These have none: the Rafale lost its airbrakes before production, and the others never had any or steer their descent with propellers, drag or a glide
const NONE = new Set(['raf', 'c130', 'c23', 'e2', 'v22', 'v280', 'joby', 'cl415', 'do31', 'sr71', 'conc', 'xb70', 'x1', 'x43', 'x59', 'prot', 'ovt', ...Object.entries(pick('br')).filter(q => !q[1]).map(q => q[0])]);
export const brakeOf = s => { if (BRAKE[s.id]) return BRAKE[s.id]; if (NONE.has(s.id) || s.cat === 'ga' || s.cat === 'his' || s.kind !== 'airliner' || s.eng.type === 'prop') return null; return s.cat === 'biz' ? SP(.042, -.28, 1.1, 16) : SP(.045); };
// Puts the figures on an aircraft
export function fitSystems(s) { s.gear.time = gearTime(s); const b = s.brake = brakeOf(s); s.spoilerCD = b?.cd || 0; s.spoilerCL = b?.cl || 0; return s; }
