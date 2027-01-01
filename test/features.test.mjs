// Special features in the Details panel: every aircraft has some, and those that are said to work in the game really belong to it
import assert from 'node:assert';
import { FLEET } from '../js/fleet.js';
import { FEATURES, WORKS, featuresOf } from '../js/features.js';
const ids = Object.keys(FLEET), bad = []; assert.deepEqual(Object.keys(FEATURES).filter(id => !FLEET[id]), [], 'unknown aircraft');
for (const id of ids) {
  const L = FEATURES[id], s = FLEET[id]; if (!L) { bad.push(`${id}: no features`); continue; } if (L.length < 2 || L.length > 5) bad.push(`${id}: ${L.length} features`); if (new Set(L.map(q => q.title)).size < L.length) bad.push(`${id}: a title twice`);
  for (const q of L) { if (q.title.length > 42 || q.text.length > 125) bad.push(`${id}: too long: ${q.title}`); if (/[#|]/.test(q.title + q.text)) bad.push(`${id}: leftover sign: ${q.title}`); if (q.key && !WORKS[q.key]?.[0](s)) bad.push(`${id}: does not have #${q.key}`); }
  for (const k of ['vtol', 'swing', 'tvc', 'hook', 'stealth', 'water', 'bay', 'drop']) { let on = 0; try { on = WORKS[k][0](s); } catch (e) { bad.push(`${id}: ${k}: ${e.message}`); } if (on && !L.some(q => q.key === k)) bad.push(`${id}: #${k} is missing`); }
  for (const a of [true, false]) for (const q of featuresOf(s, a)) assert(!/undefined|NaN/.test(q.how + q.text));
}
assert.deepEqual(bad, []); console.log(`features: ${ids.length} aircraft, ${ids.reduce((n, id) => n + FEATURES[id].length, 0)} features, ${ids.reduce((n, id) => n + FEATURES[id].filter(q => q.key).length, 0)} work in the game`);
