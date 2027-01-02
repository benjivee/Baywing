// The aircraft added when the hangar grew to 200. Each one is a single entry with everything the game knows about it, so a new
// aircraft needs no change anywhere else: write the entry, and the tables in the other files pick it up from here.
//   r   the row of fleet.js: weights, sizes, power and published speeds      sh  the outline of shapes.js, in metres
//   d   [country, class, what it is, first flight, crew, engine] and mk the maker, for specs.js
//   tk main wheel track   cl climb   sp top speed   tp thrust near top speed   cr cruise: see the tables of the same meaning in fleet.js
//   hb  how it rolls and stalls (aero.js)   gt how the gear folds, fx fixed gear, tf fixed tailwheel (undercarriage.js)   gs seconds for the gear
//   br  airbrake: figures (systems.js), at and row its place (airbrakes.js); 0 it has none     dm toughness (damage.js), rad and wat its cooling
//   ar weapons (arms.js)  b2 and rk2 second choices (loadout.js)  eq radar and warning, dt drop tanks, lid canopy, hook (equip.js)
//   pl propeller blades, jl jet nacelles (airframe.js)   pi piston engine sound (audio.js)   sk paint seen from the seat, cp cockpit style (cockpit.js)
//   hel rotors and everything else that makes a helicopter: explained in helis.js
//   ap  the airports it belongs at (earth/profiles.js)   ref published figures that the tests compare with (test/reference.mjs)
import { FIGHTERS } from './fighters.js';
import { AIRLINERS } from './airliners.js';
import { BOMBERS } from './bombers.js';
import { TRANSPORTS } from './transports.js';
import { LIGHT } from './light.js';
import { TRAINERS } from './trainers.js';
import { HISTORIC } from './historic.js';
import { HELIS } from './helis.js';

export const NEW = { ...FIGHTERS, ...AIRLINERS, ...BOMBERS, ...TRANSPORTS, ...LIGHT, ...TRAINERS, ...HISTORIC, ...HELIS };
// One column of the table: { id: value } for every new aircraft that has it
export const pick = k => { const o = {}; for (const id in NEW) if (NEW[id][k] !== undefined) o[id] = NEW[id][k]; return o; };
export const having = k => Object.keys(NEW).filter(id => NEW[id][k]);

// The centre of gravity sits a little ahead of the middle of the lift, so it follows from the outline of the wing
for (const id in NEW) {
  const { r, sh } = NEW[id], W = sh.swing?.S || sh.wing; if (r.nz || !Array.isArray(W)) continue; let A = 0, Q = 0;
  for (const S of [W, ...(sh.fixed || []).filter(f => f.lift).map(f => f.S)]) for (let i = 1; i < S.length; i++) for (let k = 0; k < 20; k++) { const t = (k + .5) / 20, a = S[i - 1], b = S[i], c = a[3] + (b[3] - a[3]) * t, w = c * (b[0] - a[0]) / 20; A += w * c; Q += w * c * (a[2] + (b[2] - a[2]) * t + c * (r.cg ?? .26)); }
  r.nz = Q / A / r.g[2];
}
// The pilot's eyes: at the head of the pilot in the outline
for (const id in NEW) { const { r, sh } = NEW[id]; if (sh.pilot && !r.eye) r.eye = [-(sh.side || 0), sh.pilot[0] + .02, sh.pilot[1]]; }

// ---- The hangar's groups. Every aircraft is in exactly one of them. The class in fleet.js (c) is something else: it steers physics and looks ----
const W = t => t.split(' ');
export const GROUPS = {
  fighter: ['Fighters and Interceptors', [...W('f16 f15 f22 f35 f18 f14 ef2k raf gripen su57 su35 mig29 mig31 j20 m2000 spit p51 bf109 a6m fw190 hurri'), ...Object.keys(FIGHTERS)]],
  airliner: ['Commercial Passenger', [...W('b738 b38m b744 b748 b77w b779 b789 a223 a320 a21x a333 a339 a359 a35k a388 conc ovt'), ...Object.keys(AIRLINERS)]],
  bomber: ['Bombers and Attack', [...W('b2 b21 b52 b1b a10 su25 av8b tor f111 a1 b17 lanc moss'), ...Object.keys(BOMBERS)]],
  transport: ['Cargo and Military Transport', [...W('c130 c17 c5 a400 a124 a225 b76f b77f a332f c23 e3 e2 p8 v22 v280 be200 do31'), ...Object.keys(TRANSPORTS)]],
  prop: ['Propeller and General Aviation', [...W('c172 pa28 be35 sr22 da40 pa18 dhc2 pc6 m7 cl415 joby'), ...Object.keys(LIGHT)]],
  biz: ['Business Jets', W('cj4 cx g75 g650 g700 f7x e55p hdjt lj75 pc24')],
  trainer: ['Trainers and Aerobatic', ['c152', ...Object.keys(TRAINERS)]],
  historic: ['Historical', ['dc3', ...Object.keys(HISTORIC)]],
  heli: ['Helicopters', Object.keys(HELIS)],
  special: ['Experimental and Special', W('x15 x1 x47b x37b x59 xb70 x43 prot sr71 u2')],
};
export const TARGET = { fighter: 55, airliner: 35, bomber: 20, transport: 20, prop: 25, biz: 10, trainer: 15, historic: 10, heli: 20, special: 10 }, FULL = 220;
export const groupOf = id => { for (const k in GROUPS) if (GROUPS[k][1].includes(id)) return k; };
