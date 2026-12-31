import { pick } from './fleet/all.js';
// What each military aircraft carries. Loads are typical published fits, simplified for the game.
// guns: [type, barrels, total rounds, where: n nose, w wings, spacing m]   ir, rd, ag: heat-seeking, radar and ground-attack missiles [name, count]
// rk: rockets [name, count]   b: bombs [name, count, kg each, dropped per press]   fl: flares   tur: self-defence turrets
export const GUNS = { // v: muzzle speed m/s, rpm per barrel set, dmg per round, k: slowing per second, range: useful distance m, ap: share of damage that gets through armour
  rifle: { name: '.303 machine guns', v: 780, rpm: 1150, dmg: 1.5, k: .75, range: 500, ap: .02, col: [2.6, 2.1, 1.0] }, hmg: { name: '.50 machine guns', v: 890, rpm: 800, dmg: 4.2, k: .5, range: 750, ap: .06, col: [3.2, 1.9, .7] }, mg13: { name: '13 mm machine guns', v: 750, rpm: 900, dmg: 3.8, k: .6, range: 600, ap: .05, col: [3, 2, .8] },
  h20: { name: '20 mm cannon', v: 860, rpm: 650, dmg: 13, k: .55, range: 750, ap: .2, col: [3.4, 1.4, .5] }, m61: { name: '20 mm Vulcan', v: 1050, rpm: 6000, dmg: 9, k: .42, range: 1200, ap: .2, col: [3.6, 1.7, .6] }, c23: { name: '23 mm cannon', v: 715, rpm: 7000, dmg: 9, k: .5, range: 1000, ap: .25, col: [1.2, 3.2, .8] },
  c25: { name: '25 mm cannon', v: 1040, rpm: 3300, dmg: 14, k: .4, range: 1200, ap: .35, col: [3.6, 1.6, .6] }, c27: { name: '27 mm cannon', v: 1025, rpm: 1700, dmg: 21, k: .4, range: 1200, ap: .35, col: [3.6, 1.6, .6] }, c30: { name: '30 mm cannon', v: 890, rpm: 1700, dmg: 26, k: .4, range: 1200, ap: .5, col: [1.6, 3.4, 1.0] }, gau8: { name: '30 mm Avenger', v: 1010, rpm: 3900, dmg: 26, k: .3, range: 1800, ap: 1, col: [3.8, 1.5, .5] },
};
export const ARMS = {
  f16: { guns: [['m61', 1, 511, 'n', -.6]], ir: ['AIM-9X', 2], rd: ['AIM-120', 4], ag: ['AGM-65', 2], b: ['Mk 82', 4, 227, 1], fl: 60 }, f15: { guns: [['m61', 1, 940, 'n', 1.4]], ir: ['AIM-9X', 4], rd: ['AIM-120', 4], b: ['Mk 82', 6, 227, 1], fl: 60 },
  f22: { guns: [['m61', 1, 480, 'n', 1.2]], ir: ['AIM-9X', 2], rd: ['AIM-120', 6], b: ['GBU-32', 2, 454, 1], fl: 60 }, f35: { guns: [['c25', 1, 182, 'n', -1]], ir: ['AIM-9X', 2], rd: ['AIM-120', 4], b: ['GBU-31', 2, 907, 1], fl: 60 },
  f18: { guns: [['m61', 1, 412, 'n', 0]], ir: ['AIM-9X', 2], rd: ['AIM-120', 6], ag: ['AGM-65', 2], b: ['Mk 82', 4, 227, 1], fl: 60 }, f14: { guns: [['m61', 1, 676, 'n', -.8]], ir: ['AIM-9M', 2], rd: ['AIM-54', 4], b: ['Mk 82', 4, 227, 1], fl: 60 },
  ef2k: { guns: [['c27', 1, 150, 'n', .9]], ir: ['IRIS-T', 4], rd: ['Meteor', 4], b: ['Paveway', 4, 454, 1], fl: 60 }, raf: { guns: [['c30', 1, 125, 'n', .9]], ir: ['MICA IR', 2], rd: ['MICA EM', 4], ag: ['AS-30L', 2], b: ['AASM', 4, 250, 1], fl: 60 },
  gripen: { guns: [['c27', 1, 120, 'n', -.8]], ir: ['IRIS-T', 2], rd: ['Meteor', 4], b: ['Mk 82', 4, 227, 1], fl: 60 }, su57: { guns: [['c30', 1, 150, 'n', 1.2]], ir: ['R-74', 2], rd: ['R-77', 4], b: ['KAB-250', 4, 250, 1], fl: 64 },
  su35: { guns: [['c30', 1, 150, 'n', 1.2]], ir: ['R-73', 4], rd: ['R-77', 6], b: ['FAB-250', 4, 250, 1], fl: 64 }, mig29: { guns: [['c30', 1, 150, 'n', -1]], ir: ['R-73', 4], rd: ['R-27', 2], b: ['FAB-250', 4, 250, 1], fl: 60 },
  mig31: { guns: [['c23', 1, 260, 'n', 1.2]], ir: ['R-60', 4], rd: ['R-33', 4], fl: 60 }, j20: { ir: ['PL-10', 2], rd: ['PL-15', 4], fl: 60 }, m2000: { guns: [['c30', 2, 250, 'n', .6]], ir: ['Magic 2', 2], rd: ['MICA EM', 4], b: ['Mk 82', 4, 227, 1], fl: 60 },
  b2: { b: ['Mk 82', 40, 227, 5], fl: 0 }, b21: { b: ['Mk 82', 24, 227, 4], fl: 0 }, b52: { b: ['Mk 82', 45, 227, 5], fl: 120 }, b1b: { b: ['Mk 82', 48, 227, 6], fl: 120 },
  a10: { guns: [['gau8', 1, 1174, 'n', 0]], ir: ['AIM-9M', 2], ag: ['AGM-65', 6], rk: ['Hydra 70', 14], b: ['Mk 82', 6, 227, 1], fl: 120 }, su25: { guns: [['c30', 1, 250, 'n', -.4]], ir: ['R-60', 2], ag: ['Kh-25', 2], rk: ['S-8', 40], b: ['FAB-250', 4, 250, 1], fl: 128 },
  av8b: { guns: [['c25', 1, 300, 'n', -.8]], ir: ['AIM-9M', 2], ag: ['AGM-65', 2], b: ['Mk 82', 6, 227, 1], fl: 60 }, tor: { guns: [['c27', 2, 360, 'n', .7]], ir: ['AIM-9L', 2], b: ['Mk 83', 8, 454, 2], fl: 60 }, f111: { guns: [['m61', 1, 2000, 'n', 0]], ir: ['AIM-9L', 2], b: ['Mk 82', 24, 227, 4], fl: 60 },
  a1: { guns: [['h20', 4, 800, 'w', 3.2]], rk: ['HVAR', 12], b: ['AN-M64', 6, 227, 1] },
  spit: { guns: [['h20', 2, 240, 'w', 2.2], ['rifle', 4, 1400, 'w', 3.4]], b: ['GP 250 lb', 2, 113, 1] }, p51: { guns: [['hmg', 6, 1880, 'w', 2.4]], rk: ['HVAR', 6], b: ['AN-M64', 2, 227, 1] }, bf109: { guns: [['h20', 1, 200, 'n', 0], ['mg13', 2, 600, 'n', .3]], b: ['SC 250', 1, 250, 1] },
  a6m: { guns: [['h20', 2, 200, 'w', 2.4], ['rifle', 2, 1360, 'n', .3]], b: ['Type 97', 2, 60, 1] }, fw190: { guns: [['h20', 4, 780, 'w', 1.9], ['mg13', 2, 950, 'n', .3]], b: ['SC 250', 1, 250, 1] }, hurri: { guns: [['rifle', 8, 2660, 'w', 2.4]], b: ['GP 250 lb', 2, 113, 1] },
  b17: { guns: [['hmg', 2, 730, 'n', .3]], b: ['AN-M64', 12, 227, 2], tur: 'hmg' }, lanc: { guns: [['rifle', 2, 2000, 'n', .3]], b: ['MC 500 lb', 14, 227, 2], tur: 'rifle' }, moss: { guns: [['h20', 4, 600, 'n', .5], ['rifle', 4, 2000, 'n', .4]], rk: ['RP-3', 8], b: ['MC 500 lb', 4, 227, 2] },
  x47b: { b: ['GBU-32', 2, 454, 1], fl: 30 }, p8: { ag: ['Harpoon', 4], fl: 60 },
  ...pick('ar'),
};
// Who you meet, by the kind of aircraft you fly
const WAR = ['bf109', 'fw190', 'a6m', 'spit', 'p51', 'hurri'], SLOW = ['su25', 'a10', 'av8b'], JET = ['mig29', 'su35', 'm2000', 'f16', 'f15', 'gripen', 'ef2k', 'raf', 'f18'];
// rank: a chosen generation of opponents instead of the usual ones
export const RANKS = { auto: 'Matched to your aircraft', war: 'Second World War', attack: 'Attack jets', jet: 'Fourth-generation fighters', new: 'Newest fighters' };
const POOL = { war: WAR, attack: SLOW, jet: JET, new: ['f22', 'su57', 'j20', 'f35', 'ef2k', 'raf'] };
export function rivals(s, rank) { const pool = POOL[rank] || (s.eng.type === 'prop' ? WAR : /^(a10|su25|av8b)$/.test(s.id) ? [...SLOW, 'mig29'] : JET), L = pool.filter(i => i !== s.id), red = L.slice().sort(() => Math.random() - .5).slice(0, 2), ally = L.find(i => !red.includes(i)); return { red, blue: s.kind === 'fighter' && pool.includes(s.id) ? s.id : ally, war: pool === WAR }; }
