// Checks the aircraft cards and the configuration of every aircraft: facts present, loads within limits, choices kept apart.
import { FLEET } from '../js/fleet.js';
import { ARMS, GUNS } from '../js/arms.js';
import { specOf, figures, COUNTRY, CLASS } from '../js/specs.js';
import { options, defaults, configOf, preset, presetsOf, armsFor, weights, paints } from '../js/loadout.js';
let bad = 0; const no = (id, t) => { bad++; console.log(`  FAIL ${id}: ${t}`); }, ids = Object.keys(FLEET);
if (ids.length !== 101) no('fleet', `${ids.length} aircraft instead of 101`);
for (const id of ids) {
  const s = FLEET[id], k = specOf(id), f = figures(s); if (!COUNTRY[k.country] || !CLASS[k.cls] || !k.type || !k.engine) no(id, 'card is not complete');
  for (const q of ['load', 'ceiling', 'g', 'roll']) if (!(f[q] > 0)) no(id, `no figure for ${q}`); if (!s.vtol && !(f.stall > 10 && f.stall < 160)) no(id, `stalling speed ${f.stall}`);
  const o = options(id); if (!!o !== !!ARMS[id]) no(id, 'weapons offered do not match the aircraft'); if (!paints(id).length || paints(id)[0][1] !== null) no(id, 'first paint must be its own');
  if (!o) { if (Object.keys(armsFor(id, defaults(id))).length) no(id, 'unarmed aircraft got weapons'); continue; }
  const u = armsFor(id, defaults(id)); for (const q of ['ir', 'rd', 'ag', 'rk', 'b']) if (JSON.stringify(u[q]) !== JSON.stringify(ARMS[id][q])) no(id, `usual load differs: ${q}`); for (const g of u.guns) if (!GUNS[g[0]]) no(id, 'unknown gun');
  for (const p of presetsOf(id)) { const w = weights(id, { ...defaults(id), ...preset(id, p) }); if (w.over > 0) no(id, `${p} is ${Math.round(w.over)} kg too heavy with half tanks`); }
  const c = configOf(id, { b: 999, bt: 99, ir: -4, rd: 999, junk: 1 }), a = armsFor(id, c); for (const q of ['ir', 'rd', 'ag', 'rk', 'b']) if (a[q] && a[q][1] > o.w[q][c[q + 't'] || 0][1]) no(id, `can load too many: ${q}`);
}
console.log(bad ? `${bad} problems` : `cards and loads of ${ids.length} aircraft are fine`); process.exit(bad ? 1 : 0);
