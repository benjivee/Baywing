// Redraws assets/hangar/planes.webp and js/thumbs.js after an aircraft's shape changes.
// Needs Playwright and a server at the root of the project: python3 -m http.server 8000, then node tools/thumbs.mjs http://localhost:8000
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const url = `${process.argv[2] || 'http://localhost:8000'}/tools/thumbs.html`, parts = 4, browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
// Several pages each draw a share of the aircraft, then one page joins the sheets.
const sheets = await Promise.all(Array.from({ length: parts }, async (_, i) => {
  const page = await browser.newPage(); page.on('pageerror', e => { console.error(e); process.exit(1); });
  await page.goto(`${url}?part=${i}&of=${parts}`, { waitUntil: 'commit' }); return (await page.waitForFunction(() => window.thumbs, null, { timeout: 600000 })).jsonValue();
})), t = sheets[0], page = await browser.newPage();
t.webp = await page.evaluate(async L => { const c = document.createElement('canvas'), g = c.getContext('2d'); for (const s of L) { const i = new Image(); i.src = s; await i.decode(); if (!c.width || c.width !== i.width) { c.width = i.width; c.height = i.height; } g.drawImage(i, 0, 0); } return c.toDataURL('image/webp', .86); }, sheets.map(s => s.png)); await browser.close();
mkdirSync('assets/hangar', { recursive: true }); writeFileSync('assets/hangar/planes.webp', Buffer.from(t.webp.split(',')[1], 'base64'));
writeFileSync('js/thumbs.js', `// Made by tools/thumbs.mjs: where each aircraft sits in assets/hangar/planes.webp, row by row\nexport const COLS = ${t.cols}, ROWS = ${t.rows}, THUMBS = '${t.ids.join(' ')}'.split(' ');\n`);
console.log(t.ids.length, 'aircraft');
