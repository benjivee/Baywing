// Units on every readout. War Thunder's metric set is the default; aviation units (knots, feet) are the other choice.
const KT = .514444, FT = .3048, SETS = {
  metric: { spd: 3.6, spdU: 'km/h', alt: 1, altU: 'm', vs: 1, vsU: 'm/s', dist: 1 / 1000, distU: 'km', spdStep: 10, altStep: 100, altRound: 1 },
  aviation: { spd: 1 / KT, spdU: 'kt', alt: 1 / FT, altU: 'ft', vs: 60 / FT, vsU: 'ft/min', dist: 1 / 1852, distU: 'nm', spdStep: 5, altStep: 500, altRound: 10 },
};
export const UNITS = { metric: 'War Thunder: km/h, metres, m/s', aviation: 'Aviation: knots, feet, ft/min' };
export const U = { ...SETS.metric, metric: true };
export function setUnits(k) { Object.assign(U, SETS[k] || SETS.metric, { metric: k !== 'aviation' }); }
const n = v => Math.round(v).toLocaleString('en');
// All take SI values: metres and metres per second.
export const spd = v => `${n(v * U.spd)} ${U.spdU}`, alt = v => `${n(Math.round(v * U.alt / U.altRound) * U.altRound)} ${U.altU}`, dist = v => `${(v * U.dist).toFixed(1)} ${U.distU}`;
export const climb = v => U.metric ? `${v.toFixed(1)} m/s` : `${n(Math.round(v * U.vs / 50) * 50)} ft/min`;
// A name with the right article in front: an F-15, a Su-25, an Airbus, a Eurofighter
export const an = n => `${/^([FHLMNRSX](?=[-A-Z0-9])|[AIO]|E(?!u))/.test(n) ? 'an' : 'a'} ${n}`;
