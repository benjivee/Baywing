// The two pictures of the whole Earth that come with the simulator: Blue Marble, and a map of the coasts and the lights at night
import * as T from 'three';
const ROOT = new URL('../../assets/earth/', import.meta.url).href; let got = null;
const load = async n => { const r = await fetch(ROOT + n); if (!r.ok) throw new Error(n); return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); };
// Returns the textures and coast(x, y): kilometres from the sea at a map position, more than zero on land
export const baseMaps = async (store) => {
  got ||= (async () => {
    const [c, m] = await Promise.all(['base.webp', 'mask.webp'].map(load)), tex = (b, srgb) => { const t = new T.Texture(b); t.flipY = false; t.wrapS = T.RepeatWrapping; t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.anisotropy = 8; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; };
    const N = m.width, o = new OffscreenCanvas(N, N), g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(m, 0, 0); const d = g.getImageData(0, 0, N, N).data, sea = new Uint8Array(N * N), at = (i, j) => sea[Math.min(N - 1, Math.max(0, j)) * N + (((i % N) + N) % N)]; for (let i = 0; i < N * N; i++) sea[i] = d[i * 4];
    const coast = (x, y) => { const u = x * N - .5, v = y * N - .5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j; return ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b - 128) * 2; }; return { base: { color: tex(c, true), mask: tex(m, false) }, coast };
  })().catch(e => { got = null; throw e; }); const r = await got; if (store) store.coast = r.coast; return r;
};
