// Redraws assets/hangar/cover/<aircraft>.webp, the loading screen pictures: every aircraft at the same spot on runway 08 of
// Merrin Air Base, the camera as far away as it takes to fill the same part of the picture.
// Needs Playwright and a server at the root of the project: python3 -m http.server 8000, then node tools/covers.mjs http://localhost:8000 [part/of] [ids]
// Without ids it draws the aircraft that have no picture yet. It also writes the list in js/cover.js.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright'), [base = 'http://localhost:8000', share = '1/1', ...only] = process.argv.slice(2), [part, of] = share.split('/').map(Number);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] }), page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on('pageerror', e => { console.error(e); process.exit(1); });
await page.addInitScript(p => localStorage.setItem('baywing', p), JSON.stringify({ plane: 'f16', map: 'isles', play: 'train', control: 'keys', quality: 'high', weather: 'few', golden: false, time: 17.3, fuel2: true, tf: 1, globe: 2, snd: false }));
await page.goto(base, { waitUntil: 'commit' }); await page.waitForFunction(() => window.contrail?.state === 'menu' && contrail.ui, null, { timeout: 180000 });
await page.evaluate(() => { window.requestAnimationFrame = () => 0; }); // only the steps below draw
const all = await page.evaluate(async () => { const { FLEET } = await import('/js/fleet.js'); return Object.keys(FLEET).filter(k => !FLEET[k].gear.none); });
mkdirSync('assets/hangar/cover', { recursive: true });
const file = k => `assets/hangar/cover/${k}.webp`, ids = only.length ? only : all.filter(k => !existsSync(file(k)));
writeFileSync('js/cover.js', readFileSync('js/cover.js', 'utf8').replace(/const IDS = '[^']*'/, `const IDS = '${all.join(' ')}'`));
for (let i = part - 1; i < ids.length; i += of) {
  const id = ids[i], t0 = Date.now(), r = await page.evaluate(async id => {
    const T = await import('/vendor/three.module.js').catch(() => import('three')), c = contrail, V = (...a) => new T.Vector3(...a); c.prefs.plane = id; c.prefs.start = 'takeoff'; c.fly(); c.setView('chase'); c.setLoop(true); c.fx.update = () => {}; // no dust from rotors
    const f = c.f, end = c.app.rwyOf(), spot = end.off(87), hdg = end.crs, cam = c.cam, el = -.168, fov = 40, q = new T.Quaternion().setFromEuler(new T.Euler(el, 2.18 - hdg, 0, 'YXZ')), box = [445, 1197, 256, 525]; f.gearDown = true; f.gearPos = 1; f.place({ x: spot[0], z: spot[1], hdg, ground: true }); f.park = true;
    let pos = null; c.rig.chaseBody = () => { cam.quaternion.copy(q); cam.position.copy(pos || f.pos.clone().add(V(0, 0, 40).applyQuaternion(q))); return fov; }; c.rig.ease = c.rig.shakeAll = () => {};
    if (f.s.heli) { f.rpm = 0; for (const e of f.eng) { e.fail = true; e.n1 = 0; } } // a turning rotor is nearly invisible, so it stands still here
    c.ticks(1.5); c.tick(.016);
    // Corners of the aircraft, seen along the camera
    const P = [], v = V(), inv = q.clone().invert(); c.ac.root.updateMatrixWorld(true); c.ac.root.traverse(o => { if (!o.isMesh || !o.geometry.attributes.position) return; for (let p = o; p; p = p.parent) if (!p.visible) return; const m = [o.material].flat()[0]; if (m.blending === T.AdditiveBlending) return; const a = o.geometry.attributes.position; for (let i = 0; i < a.count; i += 5) P.push(v.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld).sub(f.pos).applyQuaternion(inv).clone()); });
    const F = 450 / Math.tan(fov * Math.PI / 360), at = (x, y, d) => { const b = [1e9, -1e9, 1e9, -1e9]; for (const p of P) { const z = d - p.z, X = 800 + (p.x - x) / z * F, Y = 450 - (p.y - y) / z * F; b[0] = Math.min(b[0], X); b[1] = Math.max(b[1], X); b[2] = Math.min(b[2], Y); b[3] = Math.max(b[3], Y); } return b; };
    let x = 0, y = 0, d = 60, b; for (let n = 0; n < 60; n++) { b = at(x, y, d); d *= Math.max((b[1] - b[0]) / (box[1] - box[0]), (b[3] - b[2]) / (box[3] - box[2])) ** .7; b = at(x, y, d); x += ((b[0] + b[1]) / 2 - (box[0] + box[1]) / 2) * d / F; y += (box[3] - b[3]) * d / F; }
    pos = V(x, y, d).applyQuaternion(q).add(f.pos); for (let n = 0; n < 3; n++) c.tick(.05);
    return { url: document.getElementById('view').toDataURL('image/webp', .8), box: at(x, y, d).map(Math.round), d: Math.round(d), h: +(pos.y - f.pos.y).toFixed(1), id: f.s.id, hdg: f.hdg, g: f.onGround, t: c.prefs.time };
  }, id);
  writeFileSync(file(id), Buffer.from(r.url.split(',')[1], 'base64')); delete r.url; console.log(id, Math.round((Date.now() - t0) / 1000) + ' s', JSON.stringify(r));
}
await browser.close();
