import { WORK, moves } from './decode.js';
const on = new Map();
onmessage = async ({ data: m }) => { if (m.stop) return on.get(m.stop)?.abort(); const c = new AbortController(); on.set(m.id, c); try { const r = await WORK[m.k](m.a, c.signal); postMessage({ id: m.id, r }, moves(r)); } catch (e) { postMessage({ id: m.id, e: String(e?.message || e), status: e?.status || 0 }); } on.delete(m.id); };
