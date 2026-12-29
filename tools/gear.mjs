// Saves contact sheets of landing gear and airbrakes: node tools/gear.mjs http://localhost:8000 out.jpg "ids=f16,b738&k=0,.3,.6,1&view=low"
// More sheets can follow as further pairs of file and query. They are drawn at the same time.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright'), [base, ...A] = process.argv.slice(2), browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), jobs = []; for (let i = 0; i < A.length; i += 2) jobs.push([A[i], A[i + 1]]);
await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, async () => { while (jobs.length) { const [file, q] = jobs.shift(), page = await browser.newPage(); page.on('pageerror', e => console.error(q, e.message)); page.on('console', m => m.type() === 'error' && console.error(q, m.text().slice(0, 400))); await page.goto(`${base}/tools/gear.html?${q}`, { waitUntil: 'commit' }); const s = await (await page.waitForFunction(() => window.sheet, null, { timeout: 110000 })).jsonValue(); writeFileSync(file, Buffer.from(s.split(',')[1], 'base64')); await page.close(); } }));
await browser.close();
