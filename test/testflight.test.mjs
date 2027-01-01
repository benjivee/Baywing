// The parts of the test flight that need no graphics: maps and their starting places, weather, emergencies, engine start for every
// aircraft, the flight recorder and the replay, and the lists of exercises.
// Usage: node test/testflight.test.mjs
import { readFileSync, existsSync } from 'node:fs'; import { inflateSync } from 'node:zlib';
import { FLEET } from '../js/fleet.js'; import { Flight, KT } from '../js/physics.js'; import { MAPS, HOUSES, LOOK } from '../js/maps.js';
import { ownWeather, climate, emergenciesFor, fault, emergencyPlace, wxFrom, Weather, EMERGENCY } from '../js/conditions.js'; import { PRESETS } from '../js/weather.js';
import { Startup } from '../js/service.js'; import { Recorder } from '../js/recorder.js'; import { Replay } from '../js/replay.js'; import { LESSONS } from '../js/nav.js'; import { EXTRA } from '../js/lessons.js'; import { equip, rcsOf } from '../js/equip.js';
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } }, env = { height: () => 0, surface: () => 'runway', wind: () => [0, 0, 0], turb: 0 }, finite = o => Object.entries(o).every(([, v]) => typeof v !== 'number' || Number.isFinite(v));
const root = new URL('../assets/', import.meta.url).pathname;

// ---- Maps ----
function png(file) { // 8 bit RGB, as the map tools write it
  const b = readFileSync(file), w = b.readUInt32BE(16), h = b.readUInt32BE(20), ch = b[25] === 6 ? 4 : 3, L = []; for (let p = 8; p < b.length;) { const len = b.readUInt32BE(p); if (b.toString('latin1', p + 4, p + 8) === 'IDAT') L.push(b.subarray(p + 8, p + 8 + len)); p += len + 12; }
  const d = inflateSync(Buffer.concat(L)), row = w * ch, o = new Uint8Array(row * h); for (let y = 0; y < h; y++) { const f = d[y * (row + 1)], s = y * (row + 1) + 1; for (let x = 0; x < row; x++) { const A = x >= ch ? o[y * row + x - ch] : 0, B = y ? o[(y - 1) * row + x] : 0, C = y && x >= ch ? o[(y - 1) * row + x - ch] : 0; let k = 0; if (f === 1) k = A; else if (f === 2) k = B; else if (f === 3) k = (A + B) >> 1; else if (f === 4) { const p = A + B - C, a = Math.abs(p - A), c = Math.abs(p - B), e = Math.abs(p - C); k = a <= c && a <= e ? A : c <= e ? B : C; } o[y * row + x] = d[s + x] + k; } }
  return { w, h, at: (x, y) => { const i = y * row + x * ch; return (o[i] * 256 + o[i + 1]) / 16 - 10; } };
}
ok(Object.keys(MAPS).length === 10, `ten maps, found ${Object.keys(MAPS).length}`);
for (const [k, m] of Object.entries(MAPS)) {
  const D = `${root}${m.dir}`, say = t => `${k}: ${t}`; ok(existsSync(`${D}world.json`), say('world.json')); ok(existsSync(`${root}maps/${k}.webp`), say('picture for the menu')); if (!existsSync(`${D}world.json`)) continue; const W = JSON.parse(readFileSync(`${D}world.json`)), S = 65536;
  const ends = W.runways.flatMap(r => [`${r.ap} ${r.na}`, `${r.ap} ${r.nb}`]); ok(m.first === undefined || ends.includes(m.first), say(`first runway ${m.first}`)); ok(m.kind && m.name && m.text, say('texts')); ok(!m.look?.house || HOUSES[m.look.house], say('houses')); if (m.look) ok(Object.keys(m.look).every(q => q in LOOK), say('look has only known entries'));
  if (!m.gen) continue; const P = png(`${D}height.png`), H = (x, z) => P.at(Math.min(P.w - 1, Math.max(0, Math.round((x + S / 2) / S * 2048))), Math.min(P.h - 1, Math.max(0, Math.round((z + S / 2) / S * 2048))));
  if (m.ship) for (const [dx, dz] of [[0, 0], [300, 0], [-300, 0], [0, 300], [0, -300]]) ok(H(m.ship[0] + dx, m.ship[1] + dz) < 1, say('the carrier lies on the sea')); if (m.range) ok(H(...m.range) < 1, say('sea range on the sea')); if (m.land) ok(H(...m.land) > 1, say('land range on land')); ok(Math.max(Math.abs(m.air[0]), Math.abs(m.air[1])) < S / 2, say('air start inside the map'));
  const s = m.sea; if (s) { const L = [0, 200, 400].map(d => H(s.x + Math.sin(s.hdg / 57.3) * d, s.z - Math.cos(s.hdg / 57.3) * d)); ok(Math.max(...L) - Math.min(...L) < 12, say(`flat water to start from ${L.map(Math.round)}`)); }
  for (const r of W.runways) for (const [x, z] of [r.a, r.b].filter(Boolean)) ok(Math.abs(H(x, z) - r.ea) < 6, say(`${r.ap} level with the land`));
  // Same rule as freeOf in js/main.js: the glide path clears the ground. Only the mountain map has approaches that must be flown by hand
  for (const r of W.runways) for (const [p, q, id] of [[r.a, r.b, r.na], [r.b, r.a, r.nb]]) { const L = Math.hypot(p[0] - q[0], p[1] - q[1]), ux = (p[0] - q[0]) / L, uz = (p[1] - q[1]) / L; let free = 14816; for (let d = 700; d < 15000 && free === 14816; d += 150) if (Math.max(0, H(p[0] + ux * d, p[1] + uz * d)) + 35 + Math.min(35, d * .01) > r.ea + (d + 300) * .0524) free = d - 600; ok(free >= 4500 || k === 'alps' && `${r.ap} ${id}` !== m.first, say(`approach to ${r.ap} ${id} is clear for ${free} m`)); }
}

// ---- Weather ----
for (const c of [undefined, ...Object.values(MAPS).map(m => m.clim)]) for (const k in PRESETS) { const w = climate(PRESETS[k], c); ok(finite(w) && w.vis > 0, `${k} in a climate`); if (c?.dT < -15) ok(w.rain === 0, `${k}: no rain in the frost`); if (c?.dry) ok(!w.fall && !w.snow, `${k}: no snow in the desert`); }
for (const o of [undefined, {}, { temp: -30, rain: 100 }, { temp: 35, snow: 100 }, { wind: 999, vis: -4 }]) { const w = ownWeather(o); ok(finite(w) && w.vis >= 1 && w.wind <= 25, 'own weather stays in range'); if (o?.temp === -30) ok(w.fall === 1 && !w.rain, 'rain becomes snow in the frost'); if (o?.temp === 35) ok(w.rain === 1 && !w.fall, 'snow becomes rain in the heat'); } for (const k in PRESETS) ok(finite(wxFrom(k)), `sliders from ${k}`);
{ const sky = { w: { ...PRESETS.clear } }, W = new Weather(sky, () => null); W.begin(sky.w, 'clear', 'worse'); let named = 0; for (let t = 0; t < 1200; t += .1) if (W.step(.1)) named++; ok(named >= 2 && sky.w.vis < PRESETS.clear.vis, `weather gets worse (${named} changes)`); }

// ---- Every aircraft: emergencies, engine start, sensors ----
for (const [id, s] of Object.entries(FLEET)) {
  const L = emergenciesFor(s); ok(L.length >= 3, `${id}: emergencies`); for (const k of L) { const f = new Flight(s, env, { assist: true }); f.place({ x: 0, z: 0, y: 1500, hdg: 0, speed: s.v.cruise * KT * .6 }); fault(f, k); for (let i = 0; i < 480; i++) f.step(1 / 120); ok(Number.isFinite(f.pos.y) && Number.isFinite(f.tas), `${id}: flies on after ${k}`); const p = emergencyPlace(s, k); ok(p.h > 200 && p.d > 1000 && EMERGENCY[k].text(s).length > 20, `${id}: place and text for ${k}`); }
  const e = equip(id); ok(!e.radar || e.radar[1] > 0 && e.radar[2] > 0 && e.radar[2] <= 180, `${id}: radar`); ok(rcsOf(s) > 0, `${id}: radar size`);
  if (!s.gear.none) { const f = new Flight(s, env, { assist: true }); f.gearDown = true; f.place({ x: 0, z: 0, hdg: 1, ground: true }); if (!s.gear.fixed) { f.gearDown = false; f.gearPos = 0; f.pos.y -= 1; } else { f.contacts[1].gone = true; f.body.sys.on = true; } for (let i = 0; i < 240 * 6; i++) f.step(1 / 240); f.vel.set(0, 0, 0); f.derive(0); f.repair(); for (let i = 0; i < 240 * 6; i++) f.step(1 / 240); ok(f.gearPos === 1 && !f.contacts.some(c => c.gone) && Math.abs(f.phi) < .05 && !f.crashed && f.gs < .3 && !f.body.log.length, `${id}: stands on its wheels again after a repair on the ground (${f.gearPos}, ${f.phi.toFixed(2)}, ${f.body.log[0]?.text || f.crashed || ''})`); }
  if (Startup.can(s)) { const f = new Flight(s, env, { assist: true }); f.place({ x: 0, z: 0, hdg: 0, ground: true }); const S = new Startup({ say() {} }); S.begin(f); let t = 0; const seen = new Set(); while (S.on && t < 400) { const q = S.next; if (q && !seen.has(q.id)) { seen.add(q.id); S.press(); } S.step(1 / 60, f); if (f.lid === false) f.lidPos = Math.max(0, (f.lidPos || 0) - 1 / 60 / 4); f.step(1 / 60); t += 1 / 60; } ok(!S.on && t < 400 && f.eng.every(q => !q.fail), `${id}: engine start finishes (${S.next?.id || 'done'}, ${t.toFixed(0)} s)`); }
}

// ---- Recorder and replay ----
{ const s = FLEET.f16, f = new Flight(s, env, { assist: true }), R = new Recorder(), P = new Replay(); R.clear({ Aircraft: s.name, Map: 'Test' }); f.place({ x: 0, z: 0, y: 2000, hdg: 0, speed: 220 }); f.gearDown = false; f.in.throttle = .8; const path = [];
  for (let i = 0; i < 360 * 60; i++) { f.step(1 / 60); R.step(f, 1 / 60); P.record(f, 1 / 60, [], { t: R.t }); if (i % 60 === 0) path.push([R.t, ...f.pos.toArray()]); if (i === 6000) R.mark('kill', 'A, "quoted" target'); }
  ok(Math.abs(R.rows.length - 360) < 3, `a line every second (${R.rows.length})`); ok(P.length > 295 && P.length < 302, `five minutes kept (${P.length.toFixed(0)} s)`); ok(!P.has(20) && P.has(200), 'the replay forgets the beginning'); const c = R.csv().split('\n'), head = c.find(l => l.startsWith('time_s')).split(',').length, row = c[c.findIndex(l => l.startsWith('time_s')) + 5]; ok(row.split(',').length === head && !/NaN|undefined/.test(c.join()), 'the file has a figure in every column'); ok(c.at(-1).includes('"A, ""quoted"" target"'), 'quotes in the file');
  ok(!/NaN|undefined/.test(R.html(t => P.has(t), [R.entry()])), 'the report has no gaps'); ok(P.start(f, false, 200), 'replay starts'); const a = P.actor = new Flight(s, env, { assist: true }); P.seek(P.at(200)); const q = path.reduce((x, y) => Math.abs(y[0] - 200) < Math.abs(x[0] - 200) ? y : x); ok(Math.hypot(a.pos.x - q[1], a.pos.y - q[2], a.pos.z - q[3]) < 60, 'the replay shows the place where the aircraft was'); }

// ---- Exercises ----
{ const text = readFileSync(new URL('../js/training.js', import.meta.url), 'utf8') + readFileSync(new URL('../js/lessons.js', import.meta.url), 'utf8'), ids = new Set([...text.matchAll(/\{ id: '([a-z0-9]+)', g:/gi)].map(m => m[1])); const all = LESSONS.flatMap(g => g[2]); for (const id of ids) ok(all.filter(k => k === id).length === 1, `exercise ${id} stands in one list of the menu`); for (const id of all) ok(ids.has(id), `exercise ${id} exists`); ok(new Set(EXTRA.map(e => e.id)).size === EXTRA.length, 'every exercise has its own id'); }
console.log(bad ? `${bad} of ${n} checks FAILED` : `${n} checks passed`); process.exit(bad ? 1 : 0);
