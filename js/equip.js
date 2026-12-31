import { having, pick } from './fleet/all.js';
// Radar, warning and countermeasure equipment of each military aircraft. Names and fits are the usual published ones; ranges against
// a fighter-sized target are round figures, because the real ones are secret. An aircraft that is not listed has none of this.
// radar: [name, range km, half angle of the scan in degrees]   rwr: warns of radars that look at you   maw: sees any missile coming, heat-seekers too
// ch: chaff cartridges   rcs: how far away a radar sees it, compared with an ordinary fighter
const E = {
  f16: { radar: ['AN/APG-68', 80, 60], rwr: 1, ch: 60 }, f15: { radar: ['AN/APG-63', 120, 60], rwr: 1, ch: 120 }, f22: { radar: ['AN/APG-77', 180, 60], rwr: 1, maw: 1, ch: 60, rcs: .3 }, f35: { radar: ['AN/APG-81', 140, 70], rwr: 1, maw: 1, ch: 60, rcs: .3 },
  f18: { radar: ['AN/APG-73', 100, 70], rwr: 1, ch: 60 }, f14: { radar: ['AN/APG-71', 170, 65], rwr: 1, ch: 60 }, ef2k: { radar: ['Captor', 140, 70], rwr: 1, maw: 1, ch: 80, rcs: .7 }, raf: { radar: ['RBE2', 130, 60], rwr: 1, maw: 1, ch: 112, rcs: .7 },
  gripen: { radar: ['PS-05/A', 100, 60], rwr: 1, ch: 60, rcs: .7 }, su57: { radar: ['N036', 160, 90], rwr: 1, maw: 1, ch: 64, rcs: .5 }, su35: { radar: ['N035 Irbis-E', 180, 90], rwr: 1, maw: 1, ch: 64 }, mig29: { radar: ['N019', 65, 65], rwr: 1, ch: 60 },
  mig31: { radar: ['Zaslon', 180, 70], rwr: 1, ch: 60, rcs: 1.3 }, j20: { radar: ['AESA radar', 150, 60], rwr: 1, maw: 1, ch: 60, rcs: .45 }, m2000: { radar: ['RDY', 90, 60], rwr: 1, ch: 112 }, av8b: { radar: ['AN/APG-65', 70, 70], rwr: 1, maw: 1, ch: 60 },
  tor: { rwr: 1, ch: 60 }, f111: { rwr: 1, ch: 60, rcs: 1.2 }, a10: { rwr: 1, maw: 1, ch: 240 }, su25: { rwr: 1, ch: 128 },
  b2: { rwr: 1, rcs: .25 }, b21: { rwr: 1, rcs: .25 }, x47b: { rcs: .4 }, b1b: { rwr: 1, ch: 120, rcs: .9 }, b52: { rwr: 1, ch: 180, rcs: 1.8 }, p8: { radar: ['AN/APY-10', 160, 120], rwr: 1, maw: 1, ch: 60, rcs: 1.6 },
  sr71: { rwr: 1, rcs: .7 }, u2: { rwr: 1, rcs: .9 }, e3: { radar: ['AN/APY-1', 320, 180], rcs: 2 }, e2: { radar: ['AN/APS-145', 280, 180], rwr: 1, rcs: 1.5 }, c130: { rwr: 1, maw: 1, ch: 60, fl: 60, rcs: 1.6 }, c17: { rwr: 1, maw: 1, ch: 60, fl: 60, rcs: 2 }, a400: { rwr: 1, maw: 1, ch: 60, fl: 60, rcs: 1.7 }, v22: { rwr: 1, maw: 1, ch: 60, fl: 60, rcs: 1.2 },
};
Object.assign(E, pick('eq'));
const NONE = {};
export const equip = id => E[id] || NONE;
export const rcsOf = s => (E[s.id]?.rcs ?? (s.kind === 'airliner' ? 1.8 : s.kind === 'light' ? .7 : 1));
// What the menu says about it
export const gear = id => { const e = equip(id), L = []; if (e.radar) L.push(['Radar', `${e.radar[0]}, about ${e.radar[1]} km`]); if (e.rwr) L.push(['Radar warning', 'Yes']); if (e.maw) L.push(['Missile warning', 'Yes']); return L; };

// ---- Drop tanks ----
// [name, most, kg of fuel each, radius, length]. One tank hangs under the body, two under the wings.
export const TANKS = {
  f16: ['370-gallon tanks', 2, 1130, .33, 5.2], f15: ['610-gallon tanks', 2, 1860, .42, 6.2], f22: ['600-gallon tanks', 2, 1830, .42, 6.1], f18: ['480-gallon tanks', 2, 1460, .38, 5.6], f14: ['267-gallon tanks', 2, 815, .3, 5], ef2k: ['1,000-litre tanks', 2, 800, .33, 4.9], raf: ['2,000-litre tanks', 2, 1600, .42, 5.8],
  gripen: ['1,100-litre tanks', 2, 880, .33, 5], su35: ['2,000-litre tanks', 2, 1600, .4, 6.1], mig29: ['1,500-litre tank', 1, 1200, .38, 4.6], mig31: ['2,500-litre tanks', 2, 2000, .42, 6.4], m2000: ['2,000-litre tanks', 2, 1600, .41, 5.8], av8b: ['300-gallon tanks', 2, 910, .32, 4.8], tor: ['1,500-litre tanks', 2, 1200, .38, 5.3], su25: ['800-litre tanks', 2, 640, .28, 4.3],
  p51: ['75-gallon tanks', 2, 205, .24, 2.4], spit: ['45-gallon tank', 1, 147, .3, 1.9], bf109: ['300-litre tank', 1, 215, .3, 2.1], fw190: ['300-litre tank', 1, 215, .3, 2.1], a6m: ['330-litre tank', 1, 237, .3, 2.4], hurri: ['44-gallon tanks', 2, 144, .26, 2.2], a1: ['300-gallon tank', 1, 815, .34, 4.7],
  ...pick('dt'),
};

// ---- Canopies ----
// How it opens: back (hinged behind the pilot), front (hinged at the nose), side (to the right or left), slide (rolls back on rails)
const LID = { f16: 'back', f15: 'back', f22: 'back', f35: 'front', f18: 'back', f14: 'back', ef2k: 'back', raf: 'right', gripen: 'left', su57: 'slide', su35: 'back', mig29: 'back', mig31: 'back', j20: 'back', m2000: 'back', a10: 'back', su25: 'right', av8b: 'slide', tor: 'back', a1: 'slide', spit: 'slide', p51: 'slide', bf109: 'right', a6m: 'slide', fw190: 'slide', hurri: 'slide', sr71: 'back', u2: 'left', x15: 'back', x59: 'right', ...pick('lid') };
export const lidOf = id => LID[id];
// Fastest it may be open, in m/s: sliding hoods may be opened in slow flight, the others only while taxiing
export const lidMax = id => LID[id] === 'slide' && !/^(su57|av8b)$/.test(id) ? 75 : 28;
// Aircraft with a hook for the wires of a carrier
export const HOOK = new Set(['f18', 'f14', 'f35', 'raf', 'a6m', 'a1', 'e2', 'x47b', ...having('hook')]);
