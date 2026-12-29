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
const NONE = {};
export const equip = id => E[id] || NONE;
export const rcsOf = s => (E[s.id]?.rcs ?? (s.kind === 'airliner' ? 1.8 : s.kind === 'light' ? .7 : 1));
// What the menu says about it
export const gear = id => { const e = equip(id), L = []; if (e.radar) L.push(['Radar', `${e.radar[0]}, about ${e.radar[1]} km`]); if (e.rwr) L.push(['Radar warning', 'Yes']); if (e.maw) L.push(['Missile warning', 'Yes']); return L; };
