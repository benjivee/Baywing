// Contrail with live air traffic. The services that share live aircraft positions do not let web pages read them directly, so this small
// program asks them and passes the answers on. It needs nothing but Node 18 or newer:
//
//   node tools/relay.mjs          then open http://localhost:8080
//
// It also serves the game, so on your own computer that is all. On a server, other pages may use it too: list them in ORIGINS, and put the
// server's address into the game under Settings, Air Traffic, "Relay address".
//   PORT=8080 HOST=0.0.0.0 ORIGINS=https://benjivee.github.io node tools/relay.mjs
//
// It can ask the two services below for aircraft around a point and adsbdb.com for a route, and nothing else. The same question within a few
// seconds is answered from memory, and no service is asked more than once a second, which is what they allow.
import { createServer } from 'node:http'; import { readFile, stat } from 'node:fs/promises'; import { extname, resolve, sep } from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url))), PORT = +process.env.PORT || 8080, HOST = process.env.HOST || '127.0.0.1', ORIGINS = (process.env.ORIGINS || 'https://benjivee.github.io').split(',');
const ASK = { 'adsb.fi': (a, o, r) => `https://opendata.adsb.fi/api/v3/lat/${a}/lon/${o}/dist/${r}`, 'adsb.lol': (a, o, r) => `https://api.adsb.lol/v2/point/${a}/${o}/${r}` };
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8' };
const memory = new Map(), turn = new Map(); // answers of the last seconds, and when each service may be asked again
async function ask(service, url, keep) {
  const now = Date.now(); for (const [k, v] of memory) if (v.until < now) memory.delete(k); const old = memory.get(url); if (old) return old.job;
  const at = Math.max(now, turn.get(service) || 0); if (at - now > 5000) return { code: 429, body: '{"message":"busy"}', wait: 10 }; turn.set(service, at + 1100);
  const job = new Promise(r => setTimeout(r, at - now)).then(() => fetch(url, { headers: { accept: 'application/json', 'user-agent': 'flight-sim-relay' }, signal: AbortSignal.timeout(8000) })).then(async a => ({ code: a.status, body: await a.text(), wait: a.headers.get('retry-after') })).catch(() => ({ code: 502, body: '{"message":"no answer"}' })); memory.set(url, { until: at + keep, job }); return job;
}
const server = createServer(async (q, s) => {
  const url = new URL(q.url, 'http://x'), from = q.headers.origin, head = { 'x-content-type-options': 'nosniff', vary: 'Origin' }; if (from && ORIGINS.includes(from)) { head['access-control-allow-origin'] = from; head['access-control-expose-headers'] = 'retry-after'; head['access-control-allow-private-network'] = 'true'; }
  const end = (code, body = '', more = {}) => { s.writeHead(code, { ...head, ...more }); s.end(q.method === 'HEAD' ? undefined : body); };
  try {
    if (q.method === 'OPTIONS') return end(204, '', { 'access-control-allow-methods': 'GET' }); if (q.method !== 'GET' && q.method !== 'HEAD') return end(405);
    if (url.pathname.startsWith('/live/')) {
      if (from && !ORIGINS.includes(from) && new URL(from).host !== q.headers.host) return end(403); const m = url.pathname.match(/^\/live\/(adsb\.fi|adsb\.lol)\/(-?\d{1,2}(?:\.\d{1,3})?)\/(-?\d{1,3}(?:\.\d{1,3})?)\/(\d{1,3})$/), c = url.pathname.match(/^\/live\/route\/([A-Z0-9]{3,8})$/); let a;
      if (m && Math.abs(m[2]) <= 90 && Math.abs(m[3]) <= 180 && +m[4] <= 250) a = await ask(m[1], ASK[m[1]](m[2], m[3], m[4]), 5000); else if (c) a = await ask('route', `https://api.adsbdb.com/v0/callsign/${c[1]}`, 3.6e6); else return end(404);
      return end(a.code, a.body, { 'content-type': 'application/json', 'cache-control': 'no-store', ...(a.wait ? { 'retry-after': String(a.wait) } : {}) });
    }
    let f = resolve(ROOT, '.' + decodeURIComponent(url.pathname)); if (f !== ROOT && !f.startsWith(ROOT + sep) || f.slice(ROOT.length).split(sep).some(p => p.startsWith('.'))) return end(404); if ((await stat(f)).isDirectory()) f = resolve(f, 'index.html');
    end(200, await readFile(f), { 'content-type': TYPE[extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  } catch { end(404, 'Not found'); }
});
server.listen(PORT, HOST, () => console.log(`Contrail with live air traffic: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`.replace('127.0.0.1', 'localhost')));
