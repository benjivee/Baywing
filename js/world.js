// The maps. Tarrow Isles and the eight environments are fictional and made by tools/isles.py and tools/lands.py. San Francisco Bay uses real elevation, imagery, runways and buildings.
import { mirU, WET_GLSL } from './mirror.js';
import { Airfields, addPads } from './airfield.js';
import * as T from 'three';
import { Roads, parts, houseGeo } from './town.js';
import { Relief, RELIEF_GLSL } from './relief.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAPS, EARTH, LOOK, HOUSES } from './maps.js';
export { MAPS, EARTH };
import { makeSurfaces, TerrainLight, WideShadow, WIDE, WIDE_GLSL, leafTexture, Grass, FarTrees, Waves } from './gfx.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ROOT = new URL('../assets/', import.meta.url).href;
const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

// A copy of the game made by tools/pack.py has all files of a map in one (data-packed on <html>), for hosts that take few files
const PACK = new Map(), blobOf = async url => PACK.get(url) || (await fetch(url)).blob();
async function openPack(A) {
  const o = await (await fetch(A + 'pack.json')).json(); for (const [n, type, data] of o) { const s = atob(data), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); PACK.set(A + n, new Blob([b], { type })); }
}
async function pixels(url, w, h) {
  const b = await blobOf(url), im = await createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas'); c.width = w || im.width; c.height = h || im.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = !!w; g.drawImage(im, 0, 0, c.width, c.height); return { d: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
}
async function unpack(url) { // bytes stored in PNG colour channels
  const { d } = await pixels(url), n = d.length / 4 * 3, o = new Uint8Array(n); for (let i = 0, j = 0; i < d.length; i += 4) { o[j++] = d[i]; o[j++] = d[i + 1]; o[j++] = d[i + 2]; }
  const len = new DataView(o.buffer).getUint32(0, true); return new DataView(o.buffer.slice(4, 4 + len));
}
export function noiseCanvas(n, seed, f = 8) {
  const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), im = g.createImageData(n, n), v = new Float32Array(n * n); let amp = 1, tot = 0;
  for (let o = f; o <= n / 2; o *= 2) { const L = new Float32Array(o * o).map((_, i) => hash(i + seed + o * 13)); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n * o, w = y / n * o, i = u | 0, j = w | 0, a = u - i, b = w - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), p = (I, J) => L[(J % o) * o + I % o]; v[y * n + x] += amp * ((p(i, j) * (1 - s) + p(i + 1, j) * s) * (1 - t) + (p(i, j + 1) * (1 - s) + p(i + 1, j + 1) * s) * t); } tot += amp; amp *= .72; }
  for (let i = 0; i < n * n; i++) { const x = i % n, y = i / n | 0, k = v[i] / tot, dx = v[y * n + (x + 1) % n] - v[i], dy = v[((y + 1) % n) * n + x] - v[i]; im.data.set([k * 255, 127.5 + dx * 380, 127.5 + dy * 380, 255], i * 4); }
  g.putImageData(im, 0, 0); const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; return t;
}

export class World {
  constructor(scene, quality, map = 'isles', renderer) { this.r = renderer; this.map = MAPS[map] || { ...EARTH }; this.look = { ...LOOK, ...this.map.look }; this.A = ROOT + this.map.dir; this.scene = scene; this.q = quality; this.group = new T.Group(); scene.add(this.group); this.u = { uTime: { value: 0 }, uNight: { value: 0 }, uSunDir: { value: new T.Vector3(0, 1, 0) }, uSunCol: { value: new T.Color(1, 1, 1) }, uZen: { value: new T.Color(.2, .4, .8) }, uHor: { value: new T.Color(.6, .7, .8) }, uWet: { value: 0 }, uSnow: { value: 0 }, uWind: { value: 5 }, uCov: { value: 0 }, uCloud: { value: new T.Vector4(1500, 2500, 0, 0) }, tVol: { value: null }, tWea: { value: null }, uDet: { value: null }, uMask: { value: null }, uS: { value: 109800 }, uIsle: { value: this.map.gen ? this.map.shore ? -1 : 1 : 0 }, uWhite: { value: this.look.white }, uLand: { value: new T.Vector4(this.look.dry, ...this.look.snow, this.look.lagoon) }, uRockA: { value: new T.Vector3(...this.look.rock[0]) }, uRockB: { value: new T.Vector3(...this.look.rock[1]) }, uSandC: { value: new T.Vector3(...this.look.sand) }, uFl: { value: new T.Vector4(this.look.hi, this.look.mix, this.look.size[0], this.look.size[1]) }, uFk: { value: new T.Vector2(...this.look.trees.map(k => /con|cypress/.test(k) ? 1 : 0)) }, uFa: { value: new T.Vector3(...this.look.leaf[0]) }, uFb: { value: new T.Vector3(...this.look.leaf[1]) }, tSurf: { value: null }, tNor: { value: null }, tLit: { value: null }, tLut: { value: null }, tRel: { value: null }, tWav: { value: null }, tAmp: { value: null } }; this.wide = new WideShadow(renderer, scene, quality.wide); Object.assign(this.u, this.wide.u); }
  // Follows a change of the graphics setting (all) or of the automatic speed steps
  setQuality(all) {
    if (this.low !== !!this.q.low) { this.low = !!this.q.low; for (const m of this.ground || []) { this.low ? m.defines = { ...m.defines, LOW: 1 } : delete m.defines?.LOW; m.needsUpdate = true; } }
    if (all) { this.wide.resize(this.q.wide); if (this.tl) { this.grass?.dispose(); this.grass = this.q.grass && this.look.grass ? new Grass(this.group, this.u, this.tl, this.S, this.q.grass) : null; this.farTrees(); } }
  }
  dispose() { this.scene.remove(this.group); this.group.traverse(o => { o.geometry?.dispose(); for (const m of [o.material].flat()) { m?.map?.dispose(); m?.dispose(); } }); for (const k in this.tiles) this.tiles[k].dispose?.(); this.u.uMask.value?.dispose(); this.u.uDet.value?.dispose(); this.tl?.dispose(); this.wide.dispose(); this.grass?.dispose(); this.relief?.dispose(); this.waves?.dispose(); this.roads?.dispose(); this.far?.dispose(); this.gone = true; }

  async load(onP) {
    const A = this.A; PACK.clear(); if (document.documentElement.dataset.packed && this.map.gen && !this.map.isles) await openPack(A);
    let done = 0; const total = 9, tick = v => { onP(++done / total); return v; };
    const tl = new T.TextureLoader(), tex = (u, srgb) => tl.loadAsync(PACK.has(A + u) ? URL.createObjectURL(PACK.get(A + u)) : A + u).then(t => { if (t.image.src.startsWith('blob:')) URL.revokeObjectURL(t.image.src); t.flipY = false; if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = this.q.aniso; t.wrapS = t.wrapT = T.ClampToEdgeWrapping; t.needsUpdate = true; return t; }); this.tex = tex;
    const [W, H, M, mt, ...L] = await Promise.all([blobOf(A + 'world.json').then(b => b.text()).then(JSON.parse).then(tick), pixels(A + 'height.png').then(tick), pixels(A + 'mask.webp', 2048, 2048).then(tick), tex('mask.webp').then(tick), ...['0_0_0', '1_0_0', '1_1_0', '1_0_1', '1_1_1'].map(n => tex('img/' + n + '.webp', true).then(tick))]);
    this.data = W; this.S = W.size; this.u.uS.value = W.size; this.n = H.w; this.h = new Float32Array(H.w * H.h); for (let i = 0; i < this.h.length; i++) this.h[i] = (H.d[i * 4] * 256 + H.d[i * 4 + 1]) / 16 - 10;
    if (!this.map.gen) this.bank(W);
    this.mask = new Uint8Array(2048 * 2048 * 3); for (let i = 0; i < 2048 * 2048; i++) { this.mask[i * 3] = M.d[i * 4]; this.mask[i * 3 + 1] = M.d[i * 4 + 1]; this.mask[i * 3 + 2] = M.d[i * 4 + 2]; }
    this.tiles = {}; ['0_0_0', '1_0_0', '1_1_0', '1_0_1', '1_1_1'].forEach((k, i) => this.tiles[k] = L[i]);
    this.u.uMask.value = mt; this.u.uDet.value = noiseCanvas(256, 3); this.u.tSurf.value = (World.surf ||= makeSurfaces(this.r)).texture; this.tl = new TerrainLight(this.r, this.h, this.n, this.S); this.u.tNor.value = this.tl.nor.texture; this.u.tLit.value = this.tl.lit.texture;
    this.waves = new Waves(this.r, this.q.low, !this.q.ao); this.u.tWav.value = this.waves.t.texture;
    this.relief = new Relief(this.h, this.n, this.S, (x, z) => { if (this.maskAt(x, z, 0) > .05 || this.maskAt(x, z, 2) > .08) return 0; let k = 1; for (const c in W.airports) { const a = W.airports[c]; k = Math.min(k, clamp((Math.hypot(x - a.x, z - a.z) - 3200) / 900, 0, 1)); } return k; }); this.u.tRel.value = this.relief.tex; this.u.tAmp.value = this.relief.amp;
    this.makeMaterial(); if (this.map.gen) addPads(this.data); this.buildAirports(); this.fields = new Airfields(this); this.buildOuter(); this.beacons = []; if (!this.map.gen) this.buildBridges(); this.buildLights(); await this.buildBig(); this.initTrees(); if (this.q.grass && this.look.grass) this.grass = new Grass(this.group, this.u, this.tl, this.S, this.q.grass); this.farTrees();
    if (this.map.gen) { this.roads = new Roads(this, await unpack(A + 'bld/roads.png')); await this.loadTrees(); }
    this.chunks = new Map(); this.cells = new Map(); this.cellSet = new Set(W.cells); this.queue = [];
  }

  // The height data is coarse, so the shore cuts into runways and taxiways beside the bay. The ground under them is raised to their level.
  bank(W) {
    const n = this.n, o = this.h.slice(), g = v => (v / this.S + .5) * (n - 1), go = (x, z, X, Z, w) => { const l = Math.hypot(X - x, Z - z) || 1, nx = -(Z - z) / l * w, nz = (X - x) / l * w;
      for (let t = 0; t <= l; t += 15) { const cx = x + (X - x) * t / l, cz = z + (Z - z) * t / l, i = Math.round(g(cx)), j = Math.round(g(cz)); if (i < 2 || j < 2 || i > n - 3 || j > n - 3) continue; let top = -9; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) top = Math.max(top, o[(j + b) * n + i + a]); if (top > 6 || top < .5) continue;
        for (const s of [-1, 0, 1]) { const u = g(cx + nx * s) | 0, v = g(cz + nz * s) | 0; for (const k of [v * n + u, v * n + u + 1, v * n + n + u, v * n + n + u + 1]) if (o[k] < top - .3) this.h[k] = Math.max(this.h[k], top); } } };
    for (const t of W.taxi) for (let i = 2; i + 3 < t.length; i += 2) go(t[i], t[i + 1], t[i + 2], t[i + 3], t[1] ? 20 : 9); for (const r of W.runways) go(...r.a, ...r.b, r.w / 2 + 8);
  }
  height(x, z) {
    const n = this.n, S = this.S; let u = (x / S + .5) * (n - 1), v = (z / S + .5) * (n - 1); if (!this.map.shore && (u < 0 || this.map.gen && (v < 0 || u > n - 1 || v > n - 1))) return 0;
    const m = n - 1.001, mir = t => { t = Math.abs(t) % (2 * m); return t > m ? 2 * m - t : t; }; u = mir(u); v = mir(v);
    const i = u | 0, j = v | 0, a = u - i, b = v - j, h = this.h, k = j * n + i; const y = (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + n] * (1 - a) + h[k + n + 1] * a) * b; return this.relief ? y + this.relief.at(x, z, i, j, a, b) : y;
  }
  maskAt(x, z, c) { const i = clamp((x / this.S + .5) * 2048 | 0, 0, 2047), j = clamp((z / this.S + .5) * 2048 | 0, 0, 2047); return this.mask[(j * 2048 + i) * 3 + c] / 255; }
  surface(x, z) {
    for (const a of this.paved) { const i = (x - a.x) / a.r + .5, j = (z - a.z) / a.r + .5; if (i > 0 && i < 1 && j > 0 && j < 1 && a.d[(j * a.n | 0) * a.n + (i * a.n | 0)]) return 'runway'; }
    if (this.map.shore) { const H = this.S / 2, m = v => (v = Math.abs((v + H) % (2 * this.S)), (v > this.S ? 2 * this.S - v : v) - H); return this.maskAt(m(x), m(z), 0) > .55 ? 'water' : 'grass'; }
    return x < -this.S / 2 || this.map.gen && (x > this.S / 2 || Math.abs(z) > this.S / 2) || (this.maskAt(x, z, 0) > .55 && (this.map.gen || this.height(x, z) < 400)) ? 'water' : 'grass';
  }

  makeMaterial() {
    const proto = this.protoOpts = {}; void proto;
    this.terrainMat = (map, scale, off, outer) => {
      const m = new T.MeshLambertMaterial({ map }); const own = { uUv: { value: new T.Vector4(scale, scale, off[0], off[1]) }, uOuter: { value: outer ? 1 : 0 }, uMo: { value: 0 }, uLod: this.uLod ||= { value: 2 } }; m.userData.own = own;
      m.onBeforeCompile = s => { Object.assign(s.uniforms, this.u, own);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;attribute float aP;uniform float uMo,uLod;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;if(uMo>0.){float E=uMo*uLod,k=smoothstep(.72*E,.96*E,length(vec3(vW.xz-cameraPosition.xz,max(0.,cameraPosition.y-600.))));transformed.y=vW.y=mix(position.y,aP,k);}');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vW;uniform vec4 uUv,uCloud;uniform vec4 uLand;uniform float uWhite;uniform vec3 uRockA,uRockB,uSandC;uniform float uOuter,uTime,uNight,uWet,uSnow,uWind,uCov,uS,uIsle;uniform vec3 uSunDir,uSunCol,uZen,uHor;uniform sampler2D uMask,uDet,tNor,tLit,tLut;uniform sampler2D tWea,tWav;uniform highp sampler2DArray tSurf;
${WIDE_GLSL}
${RELIEF_GLSL}
vec3 skyAt(vec3 d){float e=asin(clamp(d.y,0.,1.))/1.5708;return texture2D(tLut,vec2(atan(d.x,-d.z)/6.28318+.5,.5+.5*sqrt(e))).rgb;}
float wWater;vec3 wGlow,wN;`)
          .replace('#include <map_fragment>', `
vec2 g=vW.xz/uS+.5;vec2 gm=1.-abs(mod(g,2.)-1.);if(uOuter<.5)gm=g;float dist=distance(vW,cameraPosition);
vec4 c=texture2D(map,gm*uUv.xy-uUv.zw);vec3 mk=texture2D(uMask,gm).rgb;bool sea=uOuter>.5&&(uIsle>.5||uIsle>-.5&&vW.x<-uS*.5);if(sea){mk=vec3(1,0,0);c.rgb=uIsle>.5?vec3(.0052,.0319,.0685):vec3(.006,.012,.026);}
wWater=smoothstep(.42,.58,mk.r);wGlow=vec3(0.);wN=inverseTransformDirection(normalize(vNormal),viewMatrix);
if(wWater<.99){
 if(uOuter<.5){vec2 b=texture2D(tNor,g).rg*2.-1.;wN=vec3(b.x,sqrt(max(1.-dot(b,b),.02)),b.y);vec2 rl=relief(vW.xz,g);wN=normalize(wN/max(wN.y,.2)-vec3(rl.x,0.,rl.y));}
 float n2=texture2D(uDet,vW.xz/97.).r,n3=texture2D(uDet,vW.xz/613.).r,steep=1.-wN.y;
 // Which surface lies here: meadow or grass by colour, forest and towns by the mask, rock where it is steep, sand by the sea
 float dry=smoothstep(-.012,.03,c.r-c.g+.02*(n2-.5)),wood=smoothstep(.28,.55,mk.g+(n2-.5)*.2),town=smoothstep(.3,.75,mk.b),rock=smoothstep(.13,.3,steep+(n2-.5)*.16+smoothstep(700.,1300.,vW.y)*.12),sand=smoothstep(.10,.34,mk.r+(n2-.5)*.1)*smoothstep(9.,3.,vW.y);
 float A=wood>.5?2.:uLand.x>.5?4.:dry>.5?1.:0.;if(town>.6)A=5.;float w=max(rock,sand),B=rock>sand?3.:4.;
 float kn=exp(-dist/190.),km=exp(-dist/3000.),kf=exp(-dist/16000.);vec2 q=vW.xz/4.3,q2=(vW.xz*mat2(.8,.6,-.6,.8))/61.;
 
#ifdef LOW
 vec4 mid=texture(tSurf,vec3(q2,w>.5?B:A));
#else
 vec4 mid=mix(texture(tSurf,vec3(q2,A)),texture(tSurf,vec3(q2,B)),w);
#endif
 vec2 bump=(mid.rg-.5)*km*(.8+.9*max(rock,wood));float l=(mid.b-.5)*km*1.75;
#ifndef LOW
 vec4 far=texture(tSurf,vec3(vW.zx/690.,rock>.5?3.:1.));bump+=(far.rg-.5)*kf*(.16+.75*rock);l+=(far.b-.5)*kf*.8;
#endif
 if(kn>.02){w=smoothstep(.35,.65,w+(mid.a-.5)*.5);
#ifdef LOW
 vec4 s=texture(tSurf,vec3(q,w>.5?B:A));
#else
 vec4 s=mix(texture(tSurf,vec3(q,A)),texture(tSurf,vec3(q,B)),w);
#endif
 bump+=(s.rg-.5)*kn*1.1;l+=(s.b-.5)*kn*1.25;}
 vec3 base=mix(vec3(dot(c.rgb,vec3(.3,.6,.1))),c.rgb,mix(1.12,.92,smoothstep(.02,.06,c.g-c.b)))*vec3(1.06,1.07,1.06);float lum=dot(base,vec3(.3,.6,.1));
 base=mix(base,mix(uRockA,uRockB,n3)*(.6+lum*2.6),rock*.62);base=mix(base,uSandC,sand*.55);
 vec3 gc=mix(vec3(.085,.085,.08),mix(vec3(.09,.115,.045),vec3(.17,.14,.09),n3),smoothstep(.42,.55,n2));gc=mix(gc,uSandC*.72,uLand.x);base=mix(base,gc,town*exp(-dist/2600.)*.8);
 // Grass is not one green: warm and cool patches at two scales
 float gk=(1.-rock)*(1.-sand)*(1.-town)*(1.-uLand.x);base*=mix(vec3(1.),mix(vec3(.86,.95,.80),vec3(1.17,1.06,.82),smoothstep(.36,.64,n2*.5+n3*.5)),gk*.8*kf);base*=mix(1.,.80,wood*.7);
 diffuseColor.rgb=base*max(1.+l*1.25,.12)*(1.-.4*uWet);wN=normalize(wN+vec3(bump.x,0.,bump.y)*1.5);
 // Snow lies on flat ground first, drifts into hollows and always caps the high peaks
 float sn=max(uSnow,smoothstep(uLand.y,uLand.z,vW.y+(n3-.5)*420.+(n2-.5)*160.)*.95);if(sn>.01){float sk=smoothstep(.55,.32,1.-wN.y+(n2-.5)*.18+(1.-sn)*.5)*(1.-.45*wood*(1.-.5*sn))*(1.-.4*town)*smoothstep(-.35,.25,.3-l+sn*.3)*smoothstep(.45,.05,mk.r)*(1.-uWhite*(.62+.22*wood));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.78,.84)*(.9+.12*l),sk);wN=normalize(mix(wN,normalize(wN+vec3(0.,1.2,0.)),sk*.5));}
 float ub=mk.b;vec2 cell=floor(vW.xz/38.),f=fract(vW.xz/38.)-.5;if(uNight>.01&&ub>.02){float h=fract(sin(dot(cell,vec2(12.98,78.23)))*43758.5),h2=fract(h*57.3);
 vec2 o=(vec2(h,h2)-.5)*.5;float px=dist/900.;float pt=smoothstep(.11+px*.02,.0,length(f-o))*step(.35,h);
 float lod=exp(-dist/3500.);wGlow=uNight*ub*(mix(.018*(.3+1.4*step(.55,h)),pt*1.7,lod)+(.5+n3)*.008)*mix(vec3(1.,.62,.28),vec3(.9,.95,1.),step(.72,h2));}
}
diffuseColor.rgb=mix(diffuseColor.rgb,c.rgb*.6+vec3(.001,.004,.005),wWater);wN=normalize(mix(wN,vec3(0.,1.,0.),wWater));`)
          .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize((viewMatrix*vec4(wN,0.)).xyz);vec3 nonPerturbedNormal=normal;')
          .replace('#include <aomap_fragment>', `
float cs=wcs(vW);vec2 li=uOuter>.5?vec2(1.):texture2D(tLit,g).rg;float lit=smoothstep(0.,1.,li.r);
#ifdef LOW
if(wWater<.99)
#endif
lit*=wsh0(vW,vec3(0.,1.,0.));
reflectedLight.directDiffuse*=cs*uLS*lit;reflectedLight.indirectDiffuse*=li.g*li.g;`)
          .replace('#include <opaque_fragment>', `
if(wWater>.01){vec3 V=normalize(cameraPosition-vW);bool open=sea||vW.y<2.;float U=open?uWind:uWind*.35;
// Two sizes of the wave tile, turned against each other so that no pattern repeats, and gusts that roughen some patches more than others
float gust=texture2D(uDet,vW.xz/1900.+uTime*.0006).r+.6*(texture2D(uDet,vW.zx/430.-uTime*.002).r-.5),sg=sqrt(.0022+.0046*U)*(.72+.56*smoothstep(.25,.75,gust));
vec2 wq=vW.xz+(vec2(texture2D(uDet,vW.xz/2300.,5.).r,texture2D(uDet,vW.zx/2700.+.4,5.).r)-.5)*170.;vec4 wa=texture2D(tWav,wq/260.),wb=texture2D(tWav,vec2(vW.x*.79-vW.z*.61,vW.x*.61+vW.z*.79)/41.);float fa=exp(-dist/2300.),fb=exp(-dist/330.),fc=exp(-dist/9000.);vec2 sl=(wa.xy*.72*fa+mat2(.79,-.61,.61,.79)*wb.xy*.58*fb)*sg;
#ifndef LOW
vec4 wd=texture2D(tWav,vec2(wq.x*.946+wq.y*.326,-wq.x*.326+wq.y*.946)/187.);sl+=((mat2(.946,.326,-.326,.946)*wd.xy)*.51-wa.xy*.21)*sg*fa;wa.z=wa.z*.7+wd.z*.7;
vec4 wc=texture2D(tWav,vec2(vW.x*.5+vW.z*.866,-vW.x*.866+vW.z*.5)/1370.);sl+=mat2(.5,-.866,.866,.5)*wc.xy*.34*sg*fc;float var=(max(wa.a-dot(wa.xy,wa.xy)*fa*fa,0.)*.52+max(wb.a-dot(wb.xy,wb.xy)*fb*fb,0.)*.34+max(wc.a-dot(wc.xy,wc.xy)*fc*fc,0.)*.12)*sg*sg+.0006+.00022*U;
#else
float var=(max(wa.a-dot(wa.xy,wa.xy)*fa*fa,0.)*.52+max(wb.a-dot(wb.xy,wb.xy)*fb*fb,0.)*.34)*sg*sg+.001+.00022*U;
#endif
float shal=sea?0.:max(1.-textureLod(uMask,gm,4.6).r,max(uLand.w,0.)*textureLod(uMask,gm,1.).b*.62),edge=sea?0.:1.-textureLod(uMask,gm,2.).r;sl*=1.-.55*smoothstep(.2,.6,edge);vec3 N=normalize(vec3(-sl.x,1.,-sl.y));float nv=max(dot(N,V),.015),rg=sqrt(var*2.);
float F=.02+.98*pow(1.-nv,5.*exp(-2.69*rg))/(1.+22.7*pow(rg,1.5));vec3 R=reflect(-V,N);R.y=abs(R.y)*(1.-rg*.6)+rg*.42;R=normalize(R);vec3 sk=mix(uHor,uZen,pow(clamp(R.y,0.,1.),.45));
#ifndef LOW
sk=mix(sk,skyAt(R),.75);
if(uCov>.01){vec2 q=vW.xz+R.xz/max(R.y,.09)*uCloud.x+uCloud.zw;float b=textureLod(tWea,q/96000.,0.).r+(textureLod(tWea,q/11000.,0.).b-.5)*.2;sk=mix(sk,uSunCol*.24+uZen*.9,smoothstep(.95-uCov,1.35-uCov,b)*.42*smoothstep(.05,.3,R.y));}
#endif
float up=max(uSunDir.y,0.);vec3 amb=uSunCol*up*.25*cs+uZen*.5;
// Colour from below: deep blue, green over shoals, sand at the very edge, and light that shines through the crests
vec3 body=mix(outgoingLight,amb*vec3(.010,.040,.060),.35);body=mix(body,amb*mix(vec3(.010,.072,.086),vec3(.085,.185,.170),smoothstep(.18,.55,shal)),smoothstep(.02,.42,shal)*.85);float mud=0.;if(!sea){if(uLand.w>0.)body=mix(body,amb*vec3(.055,.36,.34),smoothstep(.12,.7,textureLod(uMask,gm,1.5).b)*.8*uLand.w);else if(uLand.w<0.){mud=smoothstep(.12,.45,1.-textureLod(uMask,gm,6.).r);body=mix(body,amb*vec3(.185,.135,.070),mud*.85);}}if(open)body=mix(body,amb*vec3(.42,.42,.30)*(.8+.25*wb.z),smoothstep(.36,.60,mix(edge,1.-mk.r,.5))*.75);
body+=vec3(.010,.044,.042)*uSunCol*cs*(.25+up)*(pow(max(dot(-V.xz,uSunDir.xz),0.),3.)*1.3+.2)*max(wa.z*.5+wb.z*.2+.1,0.)*exp(-dist/2500.);
// Foam: surf that rolls in along the shore, a white rim where it ends, and caps on the waves in wind
float foam=0.;if(open){float fz=texture2D(uDet,vW.xz/17.+sl*.6+uTime*.004).r,fy=texture2D(uDet,vW.zx/61.-uTime*.003).r;if(edge>.03){float ph=edge*21.-uTime*.55+fy*7.,roll=pow(.5+.5*sin(ph),5.);foam=roll*smoothstep(.05,.22,edge)*smoothstep(.36,.62,fz*.6+fy*.55)*.85;foam=max(foam,smoothstep(.62,.50,mk.r+(fz-.5)*.16)*smoothstep(.34,.55,fz+.16*sin(uTime*.7+fy*9.)));foam*=min(1.,.35+U*.07)*exp(-dist/7000.)*(1.-.85*mud);}
if(U>5.){float cap=smoothstep(1.85-U*.045,2.7-U*.045,wa.z*.9+wb.z*.35+(gust-.5)*1.6)*smoothstep(.40,.66,fz);foam=max(foam,cap*smoothstep(5.,15.,U)*.9*exp(-dist/4200.));foam+=smoothstep(7.,18.,U)*.035*smoothstep(1500.,5000.,dist)*gust;}}
vec3 H=normalize(V+uSunDir);vec2 zh=-H.xz/H.y,dz=zh-sl;float D=exp(-dot(dz,dz)/(2.*var))/(6.28318*var),Fh=.02+.98*pow(1.-max(dot(V,H),0.),5.);vec3 spec=uSunCol*min(D*Fh/(4.*pow(H.y,4.)*max(nv,.09)),70.)*.30*smoothstep(-.01,.05,uSunDir.y)*cs*lit;
vec3 wat=mix(body,sk,F)+spec;wat=mix(wat,uSunCol*(.16*up+.012)*cs+uZen*.6,clamp(foam,0.,1.)*.85);outgoingLight=mix(outgoingLight,wat,wWater);}
outgoingLight+=wGlow;
#include <opaque_fragment>`); };
      (this.ground ||= new Set()).add(m); m.addEventListener('dispose', () => this.ground.delete(m)); if (this.q.low) m.defines = { ...m.defines, LOW: 1 }; m.customProgramCacheKey = () => 'terrain'; return m;
    };
  }
  getTile(L, x, y) {
    const k = `${L}_${x}_${y}`; let t = this.tiles[k]; if (t && t !== 1) { t.used = this.frame; return [t, L, x, y]; }
    if (!t && (this.loading || 0) < 5) { this.tiles[k] = 1; this.loading = (this.loading || 0) + 1; this.tex('img/' + k + '.webp', true).then(t => { this.tiles[k] = t; this.loading--; for (const c of this.chunks.values()) if (c.want === k) c.stale = true; }, () => { this.loading--; delete this.tiles[k]; }); }
    return this.getTile(L - 1, x >> 1, y >> 1);
  }
  setMap(c) { const { d, i, j } = c, L = Math.min(d, this.q.imgLevel), s = d - L, x = i >> s, y = j >> s; c.want = `${L}_${x}_${y}`; const [t, l, X, Y] = this.getTile(L, x, y); c.stale = l !== L; c.mesh.material.map = t; c.mesh.material.userData.own.uUv.value.set(1 << l, 1 << l, X, Y); }
  makeChunk(d, i, j) {
    const S = this.S, s = S / (1 << d), N = 64, x0 = -S / 2 + i * s, z0 = -S / 2 + j * s, st = s / N, W = N + 3, pos = new Float32Array(W * W * 3), nor = new Float32Array(W * W * 3); let lo = 1e9, hi = -1e9;
    for (let b = 0, k = 0; b < W; b++) for (let a = 0; a < W; a++, k += 3) { const A_ = clamp(a - 1, 0, N), B = clamp(b - 1, 0, N), x = x0 + A_ * st, z = z0 + B * st; let h = this.height(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); if (a === 0 || b === 0 || a === W - 1 || b === W - 1) h -= st * .8 + 5; pos[k] = x - x0; pos[k + 1] = h; pos[k + 2] = z - z0; nor[k + 1] = 1; }
    // aP: height in the coarser mesh. Points slide to it with distance, so that a change of detail does not show.
    const aP = new Float32Array(W * W), Q = (a, b) => pos[(b * W + a) * 3 + 1]; for (let b = 0, k = 0; b < W; b++) for (let a = 0; a < W; a++, k++) { const i = a & 1 ? 0 : 1, j = b & 1 ? 0 : 1; aP[k] = a === 0 || b === 0 || a === W - 1 || b === W - 1 || !(i || j) ? Q(a, b) : i && j ? (Q(a + 1, b - 1) + Q(a - 1, b + 1)) / 2 : i ? (Q(a - 1, b) + Q(a + 1, b)) / 2 : (Q(a, b - 1) + Q(a, b + 1)) / 2; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3)); g.setAttribute('uv', new T.BufferAttribute(new Float32Array(W * W * 2), 2));
    if (!this.idx) { const q = []; for (let b = 0; b < W - 1; b++) for (let a = 0; a < W - 1; a++) { const k = b * W + a; q.push(k, k + W, k + 1, k + 1, k + W, k + W + 1); } this.idx = new T.BufferAttribute(new Uint16Array(q), 1); } g.setAttribute('aP', new T.BufferAttribute(aP, 1)); g.setIndex(this.idx);
    g.boundingSphere = new T.Sphere(new T.Vector3(s / 2, (lo + hi) / 2, s / 2), Math.hypot(s * .71, (hi - lo) / 2 + 50));
    const mesh = new T.Mesh(g, this.terrainMat(this.tiles['0_0_0'], 1, [0, 0])); mesh.position.set(x0, 0, z0); mesh.material.userData.own.uMo.value = d ? 2 * s : 0; mesh.receiveShadow = true; mesh.updateMatrixWorld(); mesh.matrixAutoUpdate = false; this.group.add(mesh); const c = { mesh, d, i, j, used: 0, stale: true }; this.setMap(c); return c;
  }
  buildOuter() {
    const S = this.S, mat = this.terrainMat(this.tiles['0_0_0'], 1, [0, 0], true);
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (i || j) { const g = new T.PlaneGeometry(S, S, 80, 80).rotateX(-Math.PI / 2), p = g.attributes.position; for (let k = 0; k < p.count; k++) p.setY(k, this.height(p.getX(k) + i * S, p.getZ(k) + j * S) - (Math.abs(Math.abs(p.getX(k) + i * S) - S / 2) < 1 || Math.abs(Math.abs(p.getZ(k) + j * S) - S / 2) < 1 ? 0 : 6)); g.computeVertexNormals(); const m = new T.Mesh(g, mat); m.position.set(i * S, 0, j * S); this.group.add(m); }
  }

  update(cam, dt) {
    this.frame = (this.frame || 0) + 1; if (this.uLod) this.uLod.value = this.q.lod; this.u.uTime.value += dt; const S = this.S, p = cam.position, want = []; let built = 0; const budget = this.warm ? 400 : 3;
    const visit = (d, i, j) => {
      const s = S / (1 << d), cx = -S / 2 + (i + .5) * s, cz = -S / 2 + (j + .5) * s, dx = Math.max(0, Math.abs(p.x - cx) - s / 2), dz = Math.max(0, Math.abs(p.z - cz) - s / 2), dist = Math.hypot(dx, dz, Math.max(0, p.y - 600)), key = `${d}_${i}_${j}`;
      let kids = d < (this.q.depth || 5) && dist < s * this.q.lod; if (kids) { for (let k = 0; k < 4; k++) { const K = `${d + 1}_${i * 2 + (k & 1)}_${j * 2 + (k >> 1)}`; if (!this.chunks.has(K)) { if (built < budget) { built++; this.chunks.set(K, this.makeChunk(d + 1, i * 2 + (k & 1), j * 2 + (k >> 1))); } else kids = false; } } }
      if (kids) { for (let k = 0; k < 4; k++) { this.chunks.get(`${d + 1}_${i * 2 + (k & 1)}_${j * 2 + (k >> 1)}`).used = this.frame; visit(d + 1, i * 2 + (k & 1), j * 2 + (k >> 1)); } }
      else { let c = this.chunks.get(key); if (!c) { c = this.makeChunk(d, i, j); this.chunks.set(key, c); } want.push(c); }
    };
    visit(0, 0, 0); const vis = new Set(want); for (const [k, c] of this.chunks) { c.mesh.visible = vis.has(c); if (c.mesh.visible) { c.used = this.frame; if (c.stale) this.setMap(c); } else if (this.frame - c.used > 900) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh.material.dispose(); this.chunks.delete(k); } }
    this.updateCells(p); this.roads?.update(p, this.q.houses * .9, this.warm); this.updateTrees(p); this.updateLights(cam);
  }

  // Light that is worked out ahead of drawing: mountain shadows, the wide shadow map and grass
  light(cam, sky, warm) { const p = cam.position, g = Math.max(0, this.height(p.x, p.z)); this.tl.update(sky.sun); if (this.q.wide) this.wide.update(cam, sky.sun, g, warm); this.grass?.update(cam, p.y - g, this, sky.dir, sky.hemi); this.far?.update(cam, p.y - g, this, sky.dir, sky.hemi); this.u.tLut.value = sky.lut.texture; if (p.y - g < 25000) this.waves.update(this.u.uTime.value, sky.w.dir, p.y - g); }

  // ---- Airports ----
  buildAirports() {
    const W = this.data, Y = (x, z) => this.height(x, z), geo = { asphalt: [], conc: [], white: [], yellow: [], shoulder: [], rubber: [], grass: [], earth: [], snow: [] }; this.paved = []; this.ends = [];
    const strip = (list, x0, z0, x1, z1, w, y, step = 40) => { const l = Math.hypot(x1 - x0, z1 - z0); if (l < .05) return; const n = Math.max(1, Math.ceil(l / step)), dx = (x1 - x0) / l, dz = (z1 - z0) / l, P = [], U = [], I = []; for (let i = 0; i <= n; i++) { const t = i / n * l, x = x0 + dx * t, z = z0 + dz * t; for (const s of [-1, 1]) { const X = x - dz * s * w / 2, Z = z + dx * s * w / 2; P.push(X, Y(X, Z) + y, Z); U.push(s * w / 2, t); } if (i < n) { const k = i * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex(I); list.push(g); };
    const mat = (color, off, o = {}) => new T.MeshLambertMaterial({ color, polygonOffset: true, polygonOffsetFactor: -off, polygonOffsetUnits: -off * 8, ...o });
    const add = (list, m, ro) => { if (!list.length) return; const g = mergeGeometries(list), n = new Float32Array(g.attributes.position.count * 3); for (let i = 1; i < n.length; i += 3) n[i] = 1; g.setAttribute('normal', new T.BufferAttribute(n, 3)); const me = new T.Mesh(g, m); me.receiveShadow = true; me.renderOrder = ro; me.matrixAutoUpdate = false; this.group.add(me); return me; };
    const detail = (m, k, pave = '0.') => { m.onBeforeCompile = s => { Object.assign(s.uniforms, { uDet: this.u.uDet, uWet: this.u.uWet, uSnow: this.u.uSnow, tSurf: this.u.tSurf, uHor: this.u.uHor, uSunDir: this.u.uSunDir, uSunCol: this.u.uSunCol, uZen: this.u.uZen, uTime: this.u.uTime }, mirU, this.wide.u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;varying vec2 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=position.xz;vW=(modelMatrix*vec4(position,1.)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;varying vec2 vL;uniform sampler2D uDet;uniform float uWet,uSnow;uniform vec3 uHor,uSunDir,uSunCol,uZen;uniform float uTime;uniform highp sampler2DArray tSurf;vec4 pv;\n' + WIDE_GLSL + WET_GLSL).replace('#include <map_fragment>', `float a=texture2D(uDet,vL/3.1).r,b=texture2D(uDet,vL/41.).r,c=texture2D(uDet,vL/260.).r;float d=distance(vW,cameraPosition);pv=mix(vec4(.5),texture(tSurf,vec3(vL/2.2,5.)),exp(-d/70.));
float seam=0.;if(d<900.){vec2 j=abs(fract(vL/vec2(7.5))-.5)*7.5,w=fwidth(vL);seam=(1.-smoothstep(.03,.03+max(w.x,w.y)*1.3,min(j.x,j.y)))*clamp(.09/max(w.x,w.y),0.,1.)*${pave};}
diffuseColor.rgb*=max(.2,1.+(pv.b-.5)*1.7+(a-.5)*.35*exp(-d/90.)+(b-.5)*${k}+(c-.5)*.35)*(1.-.4*uWet)*(1.-seam*.4);if(uSnow>0.)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.66,.70,.76),uSnow*.75*smoothstep(.42,.68,b*.6+c*.45+(a-.5)*.2));`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(normal+(viewMatrix*vec4((pv.r-.5)*.9,0.,(pv.g-.5)*.9,0.)).xyz);')
      .replace('#include <aomap_fragment>', 'reflectedLight.directDiffuse*=wsh(vW,vec3(0.,1.,0.));')
      .replace('#include <opaque_fragment>', `{vec3 V=normalize(cameraPosition-vW),H=normalize(V+uSunDir);float F=pow(1.-max(V.y,0.),5.);outgoingLight+=uHor*F*.12+uSunCol*pow(max(H.y,0.),40.)*(.02+F*.25)*step(0.,uSunDir.y);outgoingLight=wetGround(outgoingLight,vW,vL,puddle(vL));}
#include <opaque_fragment>`); }; m.customProgramCacheKey = () => 'pave' + k + pave; return m; };
    for (const r of W.runways) {
      const L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]), dx = (r.b[0] - r.a[0]) / L, dz = (r.b[1] - r.a[1]) / L; r.len = L; r.dx = dx; r.dz = dz; const at = (t, s) => [r.a[0] + dx * t - dz * s, r.a[1] + dz * t + dx * s], S = (list, t0, t1, s, w, y, st) => { const p = at(t0, s), q = at(t1, s); strip(list, ...p, ...q, w, y, st); };
      const soft = r.s && { g: 'grass', d: 'earth', v: 'earth', w: 'none', s: 'snow' }[r.s];
      if (soft) { S(geo[soft] || [], 0, L, 0, r.w, .05); for (const [end, name, disp] of [[0, r.na, r.da], [1, r.nb, r.db]]) { const dir = end ? -1 : 1, T_ = t => end ? L - t : t, th = at(T_(disp), 0), st = at(T_(0), 0); if (soft !== 'none') for (const t of [0, L / 3]) for (const sd of [-1, 1]) { S(geo.white, T_(t), T_(t + 9), sd * r.w / 2, .8, .09); } this.ends.push({ id: r.ap + ' ' + name, ap: r.ap, rwy: name, x: th[0], z: th[1], sx: st[0], sz: st[1], crs: Math.atan2(dx * dir, -dz * dir), len: L - disp, full: L, w: r.w, elev: Y(...th), big: false, soft: true, dark: !r.lit, off: s => at(T_(s), 0), at: (t, s) => at(T_(t + disp), s * dir) }); } continue; }
      S(geo.shoulder, -60, L + 60, 0, r.w + 16, .03); S(geo.asphalt, 0, L, 0, r.w, .06);
      const big = r.w > 40; S(geo.white, 0, L, r.w / 2 - .9, .9, .09); S(geo.white, 0, L, -r.w / 2 + .9, .9, .09); const d0 = r.da, d1 = L - r.db;
      for (let q = big ? 118 : 72, t = d0 + q; t + 36.6 < d1 - q; t += 60.96) S(geo.white, t, t + 36.6, 0, .9, .09, 40);
      for (const [end, name, disp, el] of [[0, r.na, r.da, r.ea], [1, r.nb, r.db, r.eb]]) {
        const T_ = t => end ? L - t : t, G = (list, t0, t1, s, w, y) => S(list, T_(t0), T_(t1), s, w, y), nS = big ? (r.w > 55 ? 8 : 6) : 4;
        for (let k = 0; k < nS; k++) for (const sd of [-1, 1]) G(geo.white, disp + 6, disp + (big ? 51.7 : 30), sd * (2.6 + k * (r.w / 2 - 5) / nS), Math.min(1.75, r.w / 2 / nS * .55), .09);
        if (big && L > 1500) { for (const sd of [-1, 1]) { G(geo.white, disp + 311, disp + 357, sd * 14, 9, .09); for (const [t, n] of [[152, 3], [457, 2], [610, 2], [762, 1], [914, 1]]) if (disp + t < L / 2 - 200) for (let k = 0; k < n; k++) G(geo.white, disp + t, disp + t + 22.9, sd * (11.8 + k * 3.3), 1.8, .09); } for (let k = 0; k < 9; k++) G(geo.rubber, disp + 150 + k * 60, disp + 700 + k * 35, (k % 3 - 1) * 4.6 + (k - 4) * .5, 5.5, .10); }
        if (disp > 60) for (let t = 25; t < disp - 40; t += 60) { G(geo.white, t, t + 25, 0, .9, .09); }
        // Runway number
        const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'); g.scale(4, 4); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; const num = name.replace(/\D/g, ''), let_ = name.replace(/\d/g, ''); g.font = '900 170px Arial, sans-serif'; g.save(); g.translate(128, let_ ? 74 : 128); g.scale(.58, .92); g.fillText(num, 0, 0); g.restore(); if (let_) { g.save(); g.translate(128, 194); g.scale(.58, .92); g.fillText(let_, 0, 0); g.restore(); }
        const tx = new T.CanvasTexture(c); tx.anisotropy = 16; const w = big ? 22 : 13, hh = big ? 44 : 26, p = at(T_(disp + (big ? 62 : 36) + hh / 2), 0), pl = new T.PlaneGeometry(w, hh).rotateX(-Math.PI / 2), dir = end ? -1 : 1, me = new T.Mesh(pl, mat(0xd8d8d2, 5, { map: tx, transparent: true, depthWrite: false })); me.rotation.y = -Math.atan2(dx * dir, -dz * dir); me.position.set(p[0], Y(...p) + .11, p[1]); me.renderOrder = 6; me.receiveShadow = true; this.group.add(me);
        const th = at(T_(disp), 0), crs = Math.atan2(dx * dir, -dz * dir), st = at(T_(0), 0); this.ends.push({ id: r.ap + ' ' + name, ap: r.ap, rwy: name, x: th[0], z: th[1], sx: st[0], sz: st[1], crs, len: L - disp, full: L, w: r.w, elev: Y(...th), big, dark: r.lit === false, off: s => at(T_(s), 0), at: (t, s) => at(T_(t + disp), s * dir) });
      }
    }
    // Taxiways beside the water get paved shoulders, where a large aircraft swings wide in the turns
    const shore = (x, z, X, Z, w) => { const l = Math.hypot(X - x, Z - z); if (l < 1) return; const ux = (X - x) / l, uz = (Z - z) / l; for (let q = 0; q < l; q += 25) { const e = Math.min(l, q + 25), wet = [-24, 24].some(o => this.surface(x + ux * (q + e) / 2 - uz * o, z + uz * (q + e) / 2 + ux * o) === 'water'); if (wet) { strip(geo.shoulder, x + ux * q, z + uz * q, x + ux * e, z + uz * e, w + 18, .03, 25); for (const o of [q, e]) { const g = new T.CircleGeometry(w / 2 + 9, 16).rotateX(-Math.PI / 2), X = x + ux * o, Z = z + uz * o; g.translate(X, Y(X, Z) + .03, Z); geo.shoulder.push(g); } } } };
    for (const t of W.taxi) { const w = t[1] ? (t[0] ? 18 : 23) : 12; for (let i = 2; i + 3 < t.length; i += 2) { strip(geo.conc, t[i], t[i + 1], t[i + 2], t[i + 3], w, .045, 25); if (t[1]) shore(t[i], t[i + 1], t[i + 2], t[i + 3], w); strip(geo.yellow, t[i], t[i + 1], t[i + 2], t[i + 3], .32, .1, 25); } for (let i = 4; i + 1 < t.length - 1; i += 2) { const g = new T.CircleGeometry(w / 2, 12).rotateX(-Math.PI / 2); g.translate(t[i], Y(t[i], t[i + 1]) + .045, t[i + 1]); geo.conc.push(g); } }
    for (const a of W.apron) { const pts = []; for (let i = 0; i < a.length; i += 2) pts.push(new T.Vector2(a[i], -a[i + 1])); const g = new T.ShapeGeometry(new T.Shape(pts)).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, Y(p.getX(i), p.getZ(i)) + .035); g.deleteAttribute('normal'); (geo.apron ||= []).push(g.index ? g : g); }
    // Helipads: a paved square with a white edge and an H
    for (const p of W.pads || []) { const c = Math.cos(p.h), s = Math.sin(p.h), at = (a, b) => [p.x + a * s + b * c, p.z - a * c + b * s], S = (list, a0, a1, b, w, y) => strip(list, ...at(a0, b), ...at(a1, b), w, y, 4), r = p.r, k = Math.min(1, r / 9), e = Math.min(.5, r * .05); if (p.s !== 'g') S(p.s === 'a' ? geo.asphalt : geo.conc, -r, r, 0, r * 2, .07); for (const d of [-1, 1]) { S(geo.white, -r, r, d * (r - e / 2), e, .1); S(geo.white, d * r, d * (r - e), 0, r * 2, .1); S(geo.white, -3 * k, 3 * k, d * 1.7 * k, .8 * k, .1); } S(geo.white, -.4 * k, .4 * k, 0, 2.7 * k, .1); }
    for (const k in geo) geo[k].forEach(g => g.deleteAttribute('normal'));
    add(geo.apron || [], detail(mat(0x7d7b74, 1), '.35', '1.'), 1); add(geo.shoulder, detail(mat(0x615f59, 1.5), '.3'), 2); add(geo.conc, detail(mat(0x66645e, 2), '.3', '1.'), 3); add(geo.asphalt, detail(mat(0x5b5a57, 3), '.35'), 4); add(geo.grass, detail(mat(0x5d6b34, 3), '.45'), 4); add(geo.earth, detail(mat(0x8d7452, 3), '.45'), 4); add(geo.snow, detail(mat(0xc9d2da, 3), '.2'), 4); add(geo.rubber, mat(0x111111, 4, { transparent: true, opacity: .13, depthWrite: false }), 5); add(geo.white, mat(0xd8d8d2, 5), 6); add(geo.yellow, mat(0xc79a1e, 5), 6);
    // Pavement lookup
    for (const k in W.airports) { const a = W.airports[k], n = 1400, r = a.r || 6200, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true }), X = v => ((v - a.x) / r + .5) * n, Z = v => ((v - a.z) / r + .5) * n, s = n / r; g.lineCap = 'round'; const ln = (p, w) => { g.lineWidth = w * s; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(X(p[i]), Z(p[i + 1])); g.stroke(); }; W.taxi.forEach(t => ln(t.slice(2), t[1] ? 41 : 18)); W.apron.forEach(p => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(X(p[i]), Z(p[i + 1])); g.fill(); }); g.lineCap = 'butt'; for (const p of W.pads || []) if (p.s !== 'g') ln([p.x - Math.sin(p.h) * p.r, p.z + Math.cos(p.h) * p.r, p.x + Math.sin(p.h) * p.r, p.z - Math.cos(p.h) * p.r], p.r * 2); W.runways.forEach(q => { const e = 60; ln([q.a[0] - q.dx * e, q.a[1] - q.dz * e, q.b[0] + q.dx * e, q.b[1] + q.dz * e], q.w + 16); }); const d = g.getImageData(0, 0, n, n).data, o = new Uint8Array(n * n); for (let i = 0; i < o.length; i++) o[i] = d[i * 4 + 3] > 100 ? 1 : 0; this.paved.push({ x: a.x, z: a.z, r, n, d: o }); }
    // Terminals and hangars
    const ex = []; this.hits = new Map(); for (const e of W.ex) { const pts = [], h = e[0]; let y = 1e9, cx = 0, cz = 0; for (let i = 1; i < e.length; i += 2) { pts.push(new T.Vector2(e[i], -e[i + 1])); y = Math.min(y, Y(e[i], e[i + 1])); cx += e[i]; cz += e[i + 1]; } cx /= pts.length; cz /= pts.length; const g = new T.ExtrudeGeometry(new T.Shape(pts), { depth: h + 1, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y - 1, 0), n = g.attributes.position.count, col = new Float32Array(n * 3), k = .42 + hash(cx) * .3, nn = g.attributes.normal; for (let i = 0; i < n; i++) { const r = nn.getY(i) > .5; col.set(r ? [k * 1.1, k * 1.1, k * 1.08] : [k, k * .98, k * .94], i * 3); } g.setAttribute('color', new T.BufferAttribute(col, 3)); ex.push(g.index ? g.toNonIndexed() : g); this.addHit(cx, cz, 30, y + h); }
    if (this.map.gen) return; // these fields get modelled buildings, see airfield.js
    if (!ex.length) return; const m = new T.Mesh(mergeGeometries(ex), this.buildingMat(false)); m.receiveShadow = true; m.matrixAutoUpdate = false; m.layers.enable(WIDE); this.group.add(m); this.exMesh = m;
  }
  addHit(x, z, r, top) { const k = Math.floor(x / 200) + '_' + Math.floor(z / 200); let a = this.hits.get(k); if (!a) this.hits.set(k, a = []); a.push([x, z, r, top]); }
  hit(p) { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const a = this.hits.get((Math.floor(p.x / 200) + i) + '_' + (Math.floor(p.z / 200) + j)); if (a) for (const b of a) if (p.y < b[3] && Math.abs(p.x - b[0]) < b[2] && Math.abs(p.z - b[1]) < b[2]) return true; } return false; }

  // ---- Buildings ----
  buildingMat(inst, house) {
    const m = new T.MeshLambertMaterial({ color: 0xffffff, vertexColors: !inst });
    m.onBeforeCompile = s => { Object.assign(s.uniforms, { uDet: this.u.uDet, uNight: this.u.uNight, uSnow: this.u.uSnow, uZen: this.u.uZen, uHor: this.u.uHor, uSunDir: this.u.uSunDir, uSunCol: this.u.uSunCol, tLit: this.u.tLit, uS: this.u.uS }, this.wide.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${inst ? 'attribute vec4 iA,iB;' : ''}varying vec3 vP,vN,vC,vQ,vR;varying float vH,vS;varying vec4 vF;`)
        .replace('#include <beginnormal_vertex>', inst ? 'float cr=cos(iA.w),sr=sin(iA.w);vec3 nn=normalize(normal/iB.xzy);vec3 objectNormal=vec3(cr*nn.x-sr*nn.z,nn.y,sr*nn.x+cr*nn.z);vN=nn;' : 'vec3 objectNormal=normal;vN=normal;')
        .replace('#include <begin_vertex>', inst ? `vec3 q=position*iB.xzy;vP=vec3(abs(normal.x)>.5?q.z:q.x,position.y*iB.z,position.y);vec3 transformed=vec3(cr*q.x-sr*q.z,q.y,sr*q.x+cr*q.z)+iA.xyz;vQ=(modelMatrix*vec4(transformed,1.)).xyz;vR=mat3(modelMatrix)*vec3(cr*vN.x-sr*vN.z,vN.y,sr*vN.x+cr*vN.z);vH=fract(iB.w);vS=floor(iB.w);vF=vec4(position.xz,iB.xy);if(vN.y>.5)vP=vec3(q.xz,1.);vC=vec3(iB.z);` : 'vec3 transformed=position;vQ=(modelMatrix*vec4(position,1.)).xyz;vR=mat3(modelMatrix)*vN;vP=vec3(abs(normal.x)>.5?position.z:position.x,position.y,.5);vH=.4;vS=1.;vF=vec4(0.,0.,99.,99.);vC=vec3(12.);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP,vN,vC,vQ,vR;varying float vH,vS;varying vec4 vF;uniform sampler2D uDet;uniform float uNight,uSnow;uniform vec3 uZen,uHor,uSunDir,uSunCol;uniform sampler2D tLit;uniform float uS;vec3 bG;float bW=0.;\n' + WIDE_GLSL)
        .replace('#include <color_fragment>', `#include <color_fragment>
float h1=vH,h2=fract(vH*37.7),h3=fract(vH*91.3),h4=fract(vH*173.9);bG=vec3(0.);bool roof=vN.y>.3;float bd=distance(vQ,cameraPosition),dt=texture2D(uDet,vec2(vP.x+vP.y*.3+h1*77.,vP.y+h2*55.)/19.).r,dt2=texture2D(uDet,(vQ.xz+vQ.y)/4.7).r;
${house ? `${HOUSES[this.look.house]}
float ty=vP.y*2.3,near=exp(-bd/160.);rf*=.82+.4*h3*.6+(dt-.5)*.7;rf*=1.-near*.35*(smoothstep(.75,1.,fract(ty*1.6))+.5*smoothstep(.85,1.,fract(vP.x*2.4+floor(ty*1.6)*.5)));diffuseColor.rgb=roof?rf:wall*.5*(.88+.3*(dt-.5)+.16*smoothstep(0.,2.,vP.y));
if(!roof){float bays=max(1.,floor(vC.y/3.1)),sx=vP.x/3.1+.5*step(.5,h3);vec2 w=vec2(sx,(vP.y-1.5)/2.75),f=fract(w);float in_=step(0.,w.y),win=step(.32,f.x)*step(f.x,.68)*step(.34,f.y)*step(f.y,.80)*in_,fr=step(.27,f.x)*step(f.x,.73)*step(.29,f.y)*step(f.y,.85)*in_,l=clamp(1.4-fwidth(w.x)*2.,0.,1.);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.52),fr*l*.8);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.035,.045,.055),win*mix(.5,.95,l));bW=win*.55;float r=fract(sin(dot(floor(w)+h1*91.,vec2(12.9,78.2)))*43758.5);bG=win*step(.66,r)*mix(vec3(1.,.62,.28),vec3(1.,.8,.5),fract(r*7.))*uNight*.42;}`
 : `vec3 base=h2<.22?vec3(.52,.48,.41):h2<.42?vec3(.40,.40,.40):h2<.60?vec3(.62,.60,.55):h2<.78?vec3(.34,.20,.145):h2<.9?vec3(.55,.42,.29):vec3(.30,.33,.36);if(vS>2.5&&vS<3.5)base=h2<.4?vec3(.50,.51,.51):h2<.6?vec3(.30,.38,.46):h2<.8?vec3(.52,.47,.39):vec3(.38,.42,.36);if(vS>1.5&&vS<2.5)base=vec3(.42);
${inst ? `base*=vec3(${this.look.tone.map(v => v.toFixed(3))});` : 'base=diffuseColor.rgb/.85;'}float edge=min((.5-abs(vF.x))*vF.z,(.5-abs(vF.y))*vF.w);
if(roof){vec3 g=mix(vec3(.20,.195,.185),vec3(.40,.39,.37),h3)*(.75+.5*dt)*(.85+.3*dt2);if(vS>2.5&&vS<3.5){g=mix(base*.85,vec3(.46),.4)*(.8+.4*dt);float rib=smoothstep(.3,.5,abs(fract(vP.x/1.2)-.5));g*=1.-.18*rib*exp(-bd/250.);vec2 sk=abs(fract(vP.xy/vec2(9.,13.))-.5);g=mix(g,vec3(.55,.60,.62),step(sk.x,.07)*step(sk.y,.32)*.8*step(.35,h4));}
else{g=mix(g,vec3(.10,.10,.105),.6*step(.6,h4));g*=1.-.45*smoothstep(1.6,.5,edge)*step(.45,edge);if(edge<.45)g=base*.95;}diffuseColor.rgb=${inst ? 'g' : 'g*1.1'};}
else if(vS>1.5&&vS<2.5){diffuseColor.rgb=base*(.6+.5*dt)*(1.-.3*step(.5,fract(vP.y*3.))*exp(-bd/80.));}
else if(vS>2.5&&vS<3.5){float rib=abs(fract(vP.x/.9)-.5);vec3 g=base*(.78+.35*dt)*(1.-.25*smoothstep(.2,.5,rib)*exp(-bd/200.))*(.8+.2*smoothstep(0.,3.,vP.y));vec2 q=vec2(fract(vP.x/11.+h1),vP.y-3.);float door=step(.3,q.x)*step(q.x,.66)*step(q.y,4.2);g=mix(g,vec3(.30,.31,.32)*(1.-.3*step(.6,fract(vP.y*1.6))),door);float strip=step(5.4,q.y)*step(q.y,6.6);g=mix(g,vec3(.05,.065,.075),strip*step(.4,h4));bW=strip*step(.4,h4)*.5;bG=strip*step(.4,h4)*uNight*vec3(.9,.95,1.)*.35*step(.45,h3);diffuseColor.rgb=g;}
else{float gl=step(3.5,vS),off=step(.5,vS)*(1.-gl);vec2 cw=gl>.5?vec2(1.5,3.7):off>.5?vec2(1.6+h1*1.8,3.7):vec2(2.9+h1*.9,3.2);float y=vP.y-3.;vec2 w=vec2(vP.x/cw.x,y/cw.y),f=fract(w);vec2 fw=fwidth(w);float lod=clamp(1.35-max(fw.x,fw.y)*1.5,0.,1.),ln=clamp(1.2-max(fw.x,fw.y)*4.,0.,1.);
vec4 b=gl>.5?vec4(.04,.97,.10,1.):off>.5?(h3<.45?vec4(-.1,1.1,.32,.84):vec4(.16,.84,.22,.86)):vec4(.28,.72,.30,.80);if(y<cw.y&&y>0.)b=vec4(.06,.94,.06,.80);float win=step(b.x,f.x)*step(f.x,b.y)*step(b.z,f.y)*step(f.y,b.w)*step(0.,y),cov=clamp(b.y-b.x,0.,1.)*(b.w-b.z);
float r=fract(sin(dot(floor(w)+h1*91.,vec2(12.9,78.2)))*43758.5),wa=mix(cov,win,lod);vec3 wl=base*(.80+.36*(dt-.5)+.14*smoothstep(0.,12.,vP.y));if(h2>=.60&&h2<.78)wl*=1.-.16*exp(-bd/60.)*step(.82,fract(vP.y*5.));wl*=1.-.28*ln*smoothstep(.93,1.,f.y)*(1.-gl);
// Balconies run in columns on blocks of flats: a pale front with shade above it
if(gl+off<.5&&h4>.45&&y>cw.y){float col=step(.5,fract(floor(w.x)*.5+.1));float ba=col*step(f.y,.34),sh=col*step(.34,f.y);wl=mix(wl,wl*1.25+.04,ba*lod);wl*=1.-.45*sh*lod*.8;win*=1.-ba;}
vec3 gc=mix(mix(vec3(.030,.038,.046),vec3(.03,.06,.075),gl),mix(vec3(.10,.10,.095),vec3(.05,.08,.10),gl),step(.62,r)*.8);diffuseColor.rgb=mix(wl,gc,wa);float recess=win*smoothstep(b.w-.12,b.w,f.y)*(1.-gl)*ln;diffuseColor.rgb*=1.-.6*recess;bW=wa*(.35+.65*gl)*(.8+.4*r);
bG=mix(.028,win*step(mix(.58,.70,off+gl),r),lod)*mix(mix(vec3(1.,.66,.34),vec3(1.,.82,.58),fract(r*9.)),vec3(.82,.92,1.),step(.6,fract(r*23.))*(off+gl))*uNight*.6;if(y<cw.y&&y>0.)bG=mix(bG,vec3(1.,.8,.55)*uNight*.7,win*lod*step(.35,r));}`}
if(roof)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.78,.84),uSnow*.85);`)
        .replace('#include <aomap_fragment>', 'vec2 li=texture2D(tLit,vQ.xz/uS+.5).rg;reflectedLight.directDiffuse*=li.r*wsh(vQ,normalize(vR)*1.6);reflectedLight.indirectDiffuse*=li.g*mix(.5,1.,smoothstep(0.,9.,vP.y));')
        .replace('#include <opaque_fragment>', `if(bW>0.){vec3 V=normalize(vQ-cameraPosition),R=reflect(V,normalize(vR));float F=.06+.94*pow(1.-abs(dot(V,vR)),4.);vec3 sk=mix(uHor,uZen,sqrt(clamp(R.y,0.,1.)))*(.75+.5*fract(sin(dot(floor(vP.xy/vec2(2.6,3.6)),vec2(12.9,78.2)))*43758.5));outgoingLight+=(sk*F*.9+uSunCol*pow(max(dot(R,uSunDir),0.),350.)*2.)*bW;}outgoingLight+=bG;
#include <opaque_fragment>`); };
    m.customProgramCacheKey = () => 'bld' + inst + house + this.look.house + this.look.tone; return m;
  }
  instGeo(base, A_, B_, n) { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', base.attributes.position); g.setAttribute('normal', base.attributes.normal); if (base.index) g.setIndex(base.index); g.setAttribute('iA', new T.InstancedBufferAttribute(A_, 4)); g.setAttribute('iB', new T.InstancedBufferAttribute(B_, B_.length / A_.length * 4)); g.instanceCount = n; return g; }
  async buildBig() {
    const box = new T.BoxGeometry(1, 1, 1).translate(0, .5, 0); { const ix = []; const s = box.index.array; for (let i = 0; i < 36; i += 6) if (i !== 18) ix.push(...s.slice(i, i + 6)); box.setIndex(ix); } this.box = box;
    const v = await unpack(this.A + 'bld/big.png'), n = v.byteLength / 12, S = this.S, by = new Map(); for (let i = 0; i < n; i++) { const o = i * 12, x = v.getUint16(o, true) / 65535 * S - S / 2, z = v.getUint16(o + 2, true) / 65535 * S - S / 2, k = Math.floor(x / 7000) + '_' + Math.floor(z / 7000); let a = by.get(k); if (!a) by.set(k, a = []); a.push([x, z, v.getUint16(o + 4, true) / 10, v.getUint16(o + 6, true) / 10, v.getUint16(o + 8, true) / 65535 * Math.PI, v.getUint16(o + 10, true) / 10]); }
    // Each building becomes several boxes: podium and tower, wings around a yard, plant on the roof
    for (const [k, a] of by) by.set(k, a.flatMap(([x, z, w, l, r, h]) => parts(x, z, w, l, h, this.q.low).map(([dx, dz, y, W, L, H, s], i) => [x, z, W, L, r, H, [dx, dz, y, i ? 0 : Math.min(w, l), h], s + Math.min(.999, hash(x * .7 + z))])));
    const mat = this.buildingMat(true, false); this.big = []; for (const a of by.values()) { const N = a.length, IA = new Float32Array(N * 4), IB = new Float32Array(N * 4); let cx = 0, cz = 0; a.forEach(([x, z, w, l, r, h, f, s], i) => { const y = this.height(x, z) - 3; if (f) { const c = Math.cos(r), n = Math.sin(r); IA.set([x + c * f[0] - n * f[1], y + (f[2] ? f[2] + 3 : 0), z + n * f[0] + c * f[1], r], i * 4); IB.set([w, l, h + (f[2] ? 0 : 3), s], i * 4); } cx += x / N; cz += z / N; if (!f || f[3]) this.addHit(x, z, f ? f[3] * .4 : Math.min(w, l) * .4, y + (f ? f[4] : h) + 3); }); const g = this.instGeo(box, IA, IB, N); g.boundingSphere = new T.Sphere(new T.Vector3(cx, 100, cz), 5600); const m = new T.Mesh(g, mat); m.matrixAutoUpdate = false; m.receiveShadow = false; m.layers.enable(WIDE); this.group.add(m); this.big.push(m); }
  }
  async houseRow(i, j) { const R = this.rows ||= {}, v = await (R[j] ||= unpack(this.A + `bld/r${j}.png`)); let o = 64; for (let k = 0; k < i; k++) o += v.getUint32(k * 4, true) * 8; return new DataView(v.buffer, v.byteOffset + o, v.getUint32(i * 4, true) * 8); }
  updateCells(p) {
    const cs = this.S / 16, R = this.q.houses, low = p.y - this.height(p.x, p.z) < 4500; for (const m of this.big) { const c = m.geometry.boundingSphere.center; m.visible = Math.hypot(c.x - p.x, c.z - p.z) < 48000 && p.y < 14000; }
    if (!this.houseMat) { this.houseMat = this.buildingMat(true, true); this.houseGeo = this.look.house === 'adobe' ? this.box : houseGeo(); }
    for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) { const k = i + '_' + j; if (!this.cellSet.has(k)) continue; const cx = (i + .5) * cs - this.S / 2, cz = (j + .5) * cs - this.S / 2, d = Math.hypot(Math.max(0, Math.abs(p.x - cx) - cs / 2), Math.max(0, Math.abs(p.z - cz) - cs / 2)); let c = this.cells.get(k);
      if (d < R && low && R) { if (!c) { this.cells.set(k, c = { state: 0 }); this.houseRow(i, j).then(v => { c.v = v; c.state = 1; }, () => { c.state = 9; }); }
        if (c.state === 1 && !this.didCell) { this.didCell = 1; const v = c.v, n = v.byteLength / 8, IA = new Float32Array(n * 4), IB = new Float32Array(n * 4), x0 = i * cs - this.S / 2, z0 = j * cs - this.S / 2; for (let q = 0; q < n; q++) { const o = q * 8, x = x0 + v.getUint16(o, true) / 65535 * cs, z = z0 + v.getUint16(o + 2, true) / 65535 * cs; let w = v.getUint8(o + 4) / 2, l = v.getUint8(o + 5) / 2, r = v.getUint8(o + 6) / 256 * Math.PI; if (w > l) { [w, l] = [l, w]; r += Math.PI / 2; } const h = v.getUint8(o + 7) / 4; IA.set([x, this.height(x, z) - 1.5, z, r], q * 4); IB.set([w * 1.08, l * 1.08, h * 1.15 + 1.5, Math.min(.999, hash(x * .7 + z))], q * 4); } const g = this.instGeo(this.houseGeo, IA, IB, n); g.boundingSphere = new T.Sphere(new T.Vector3(cx, 150, cz), cs * .75); c.n = n; c.m = new T.Mesh(g, this.houseMat); c.m.matrixAutoUpdate = false; c.m.layers.enable(WIDE); this.group.add(c.m); c.v = null; c.state = 2; }
        if (c.m) { c.m.visible = true; c.m.geometry.instanceCount = Math.floor(c.n * clamp(1.15 - d / R, .08, 1) * this.q.houseFrac); } }
      else if (c?.m) { c.m.visible = false; if (d > R + 9000) { this.group.remove(c.m); c.m.geometry.dispose(); this.cells.delete(k); } } }
    this.didCell = 0;
  }

  // ---- Trees ----
  initTrees() {
    // Trees are built from cards of leaves or needles. Normals point out from the crown, so that light wraps around it.
    const build = cards => { const P = [], N = [], U = [], C = [], I = []; for (const { p, uv, n, c } of cards) { const k = P.length / 3; p.forEach((v, i) => { P.push(...v); N.push(...n[i]); U.push(...uv[i]); C.push(...c[i]); }); I.push(k, k + 1, k + 2, k, k + 2, k + 3); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I); return g; };
    const unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }, low = this.q.low, trunk = (w, h, c) => [0, 1].map(k => { const d = k ? [0, 0, w] : [w, 0, 0], q = [0, -.05, 0]; return { p: [[-d[0], q[1], -d[2]], [d[0], q[1], d[2]], [d[0] * .6, h, d[2] * .6], [-d[0] * .6, h, -d[2] * .6]], uv: [[-9, 0], [-9, 0], [-9, 0], [-9, 0]], n: [[0, .3, 1], [1, .3, 0], [1, .3, 0], [0, .3, 1]], c: [c, c, c, c] }; });
    const oakCards = [], nO = low ? 12 : this.q.dense ? 54 : 34; for (let i = 0; i < nO; i++) { // a round crown: cards spread evenly over a sphere, each facing outward with some tilt
      const y = 1 - (i + .5) / nO * 1.42, r = Math.sqrt(1 - y * y), a = i * 2.39996, d = [Math.cos(a) * r, y, Math.sin(a) * r], L = [[0, .62, 0, .25], [.17, .47, .08, .2], [-.13, .45, .15, .21], [-.05, .50, -.18, .2]][i % 4], c = [L[0] + d[0] * L[3], L[1] + d[1] * L[3] * .95, L[2] + d[2] * L[3]], f = unit([d[0] + (hash(i) - .5) * .9, d[1] + (hash(i + 9) - .5) * .7, d[2] + (hash(i + 5) - .5) * .9]), u = unit([f[2], 0, -f[0]]), v = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]], s = low ? .17 + hash(i + 3) * .08 : this.q.dense ? .105 + hash(i + 3) * .075 : .14 + hash(i + 3) * .08;
      const p = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => [0, 1, 2].map(k => c[k] + (u[k] * x + v[k] * z) * s)); oakCards.push({ p, uv: [[0, 0], [1, 0], [1, 1], [0, 1]], n: p.map(q => unit([(q[0] - L[0]) * 1.3 + q[0] * .5, q[1] - L[1] + .08, (q[2] - L[2]) * 1.3 + q[2] * .5])), c: p.map(q => { const k = .78 + .56 * clamp((q[1] - .25) / .6, 0, 1); return [.070 * k, .094 * k, .040 * k]; }) }); }
    const conCards = [], tiers = low ? 4 : 6, seg = low ? 4 : 5; for (let t = 0; t < tiers; t++) for (let i = 0; i < seg; i++) { const y1 = .30 + .72 * (t + 1) / tiers, r = .27 * (1 - t / tiers * .82), y0 = y1 - .30 * (1 - t / tiers * .35), a = (i + t * .5) / seg * 6.2832, b = (i + 1 + t * .5) / seg * 6.2832, A = [Math.cos(a), Math.sin(a)], B = [Math.cos(b), Math.sin(b)], in_ = .12;
      const p = [[A[0] * r, y0, A[1] * r], [B[0] * r, y0, B[1] * r], [B[0] * r * in_, y1, B[1] * r * in_], [A[0] * r * in_, y1, A[1] * r * in_]], k = .62 + .5 * t / tiers; conCards.push({ p, uv: [[i / seg, 1], [(i + 1) / seg, 1], [(i + 1) / seg, 0], [i / seg, 0]], n: p.map(q => unit([q[0], .12 + q[1] * .12, q[2]])), c: [k * 1.25, k * 1.25, k * .5, k * .5].map(m => [.048 * m, .080 * m, .038 * m]) }); }
    // Palms: arching fronds around the top of a bare trunk. Birches in winter: bare twigs on crossed cards
    const palm = () => { const L = [], nF = low ? 8 : 13; for (let i = 0; i < nF; i++) { const a = i * 2.39996, up = .10 + .16 * hash(i + 2), r = .30 + .10 * hash(i + 4), D = [Math.cos(a), Math.sin(a)], S = [-D[1] * .085, D[0] * .085], P = [[0, .84], [r * .52, .84 + up], [r, .84 + up * .35 - .10], [r * 1.24, .60]], k = .75 + .5 * hash(i + 8); for (let q = 0; q < 3; q++) { const [x0, y0] = P[q], [x1, y1] = P[q + 1]; L.push({ p: [[D[0] * x0 - S[0], y0, D[1] * x0 - S[1]], [D[0] * x0 + S[0], y0, D[1] * x0 + S[1]], [D[0] * x1 + S[0], y1, D[1] * x1 + S[1]], [D[0] * x1 - S[0], y1, D[1] * x1 - S[1]]], uv: [[0, q / 3], [1, q / 3], [1, (q + 1) / 3], [0, (q + 1) / 3]], n: Array(4).fill(unit([D[0] * (.2 + q * .35), 1 - q * .25, D[1] * (.2 + q * .35)])), c: Array(4).fill([.078 * k, .112 * k, .040 * k]) }); } } return build([...L, ...trunk(.013, .87, [.105, .085, .062])]); };
    const birch = () => build([0, 1, 2].slice(0, low ? 2 : 3).map(i => { const a = i * Math.PI / (low ? 2 : 3), D = [Math.cos(a) * .36, Math.sin(a) * .36]; return { p: [[-D[0], 0, -D[1]], [D[0], 0, D[1]], [D[0], 1.02, D[1]], [-D[0], 1.02, -D[1]]], uv: [[0, 1], [1, 1], [1, 0], [0, 0]], n: [[-D[0], .5, -D[1]], [D[0], .5, D[1]], [D[0], .9, D[1]], [-D[0], .9, -D[1]]].map(unit), c: Array(4).fill([.135, .118, .100]) }; }));
    const con = () => build([...conCards, ...trunk(.018, .4, [.06, .045, .03])]), KIND = { con: [1, con, 13, 16, .95], cypress: [1, con, 9, 9, .46], oak: [0, () => build([...oakCards, ...trunk(.03, .5, [.075, .06, .042])]), 9, 9, 1.15], palm: [2, palm, 9, 8, 1], birch: [3, birch, 9, 8, 1] }, both = this.look.trees.length > 2 ? this.look.trees : [this.look.trees[1], this.look.trees[0]]; this.kind = both.map(k => KIND[k]); // [on high ground and mixed in, everywhere else]
    this.treeGeo = this.kind.map(k => k[1]());
    this.treeMat = this.kind.map(([kind]) => { const m = new T.MeshLambertMaterial({ vertexColors: true, map: (World.leaf ||= {})[kind] ||= leafTexture(kind), alphaTest: .4, side: T.DoubleSide });
      m.onBeforeCompile = s => { Object.assign(s.uniforms, { uSunDir: this.u.uSunDir, uSnow: this.u.uSnow, tLit: this.u.tLit, uS: this.u.uS, uTime: this.u.uTime, uWind: this.u.uWind }, this.wide.u);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vT;varying float vHt;uniform float uTime,uWind;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHt=position.y;vT=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;transformed.x+=sin(uTime*1.3+vT.x*.06+vT.z*.05)*.0011*uWind*position.y*position.y;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vT;varying float vHt;uniform vec3 uSunDir;uniform sampler2D tLit;uniform float uS,uSnow;float lf;\n' + WIDE_GLSL)
          .replace('#include <map_fragment>', '{vec4 t=vMapUv.x<-1.?vec4(.6,.6,.6,1.):texture2D(map,vMapUv);t.a*=1.+.35*max(0.,log2(max(length(dFdx(vMapUv)),length(dFdy(vMapUv)))*256.));diffuseColor*=vec4(t.rgb*1.7,t.a);lf=t.g;}')
          // Snow lies on top of the colour of the leaves, thickest on the lit side of the branches and near the tip
          .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.40,.43,.48),uSnow*(.05+.50*smoothstep(.30,.75,lf*.8+vHt*.22)));')
          .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;')
          .replace('#include <aomap_fragment>', 'vec2 li=texture2D(tLit,vT.xz/uS+.5).rg;float ws=li.r*wsh(vT+uSunDir*1.5,vec3(0.,1.,0.));vec3 VV=normalize(vT-cameraPosition);reflectedLight.directDiffuse*=ws*.92;reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.,1.05,.5)*directLight.color*(.05+pow(max(dot(VV,uSunDir),0.),3.)*.2)*ws;reflectedLight.indirectDiffuse*=li.g*mix(1.15,1.55,smoothstep(.1,.9,vHt));'); };
      m.customProgramCacheKey = () => 'tree'; return m; }); this.patches = new Map();
  }
  updateTrees(p) {
    const s = 420, R = this.q.trees; if (!R) return; const lo = p.y - this.height(p.x, p.z) < 2200, ci = Math.floor(p.x / s), cj = Math.floor(p.z / s), n = Math.ceil(R / s); let made = 0;
    if (lo) for (let r = 0; r <= n; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const k = (ci + i) + '_' + (cj + j); if (this.patches.has(k)) continue; if (made++ > (this.warm ? 999 : 2)) break; this.patches.set(k, this.makePatch(ci + i, cj + j, s)); }
    for (const [k, c] of this.patches) { const d = Math.max(Math.abs(c.i - ci), Math.abs(c.j - cj)); if (d > n + 2) { c.m.forEach(m => { this.group.remove(m); m.dispose(); }); this.patches.delete(k); } else c.m.forEach(m => { m.visible = lo && d <= n; m.count = Math.floor(m.userData.n * clamp(1.6 - 1.3 * d / n, .2, 1)); }); }
  }
  // Trees that were placed one by one: along streets, in gardens and in parks
  async loadTrees() { const v = await unpack(this.A + 'bld/trees.png'), n = v.byteLength / 6, S = this.S; this.placed = new Map(); for (let i = 0; i < n; i++) { const x = v.getUint16(i * 6, true) / 65535 * S - S / 2, z = v.getUint16(i * 6 + 2, true) / 65535 * S - S / 2, k = Math.floor(x / 420) + '_' + Math.floor(z / 420); let a = this.placed.get(k); if (!a) this.placed.set(k, a = []); a.push(x, z, v.getUint16(i * 6 + 4, true) / 100); } }
  farTrees() { const n = this.q.far; if ((this.far?.R || 0) === (n || 0)) return; this.far?.dispose(); this.far = n ? new FarTrees(this.group, this.u, this.tl, this.S, n, this.q.trees) : null; }
  makePatch(i, j, s) {
    const lists = [[], []], x0 = i * s, z0 = j * s, st = this.q.dense || 14, o = new T.Object3D(); if (Math.abs(x0) < this.S / 2 - s && Math.abs(z0) < this.S / 2 - s) for (let a = 0; a < s; a += st) for (let b = 0; b < s; b += st) { const h1 = hash(x0 + a * 1.31 + (z0 + b) * 7.7), h2 = hash(h1 * 999 + 1), h3 = hash(h2 * 777 + 3), x = x0 + a + h1 * st, z = z0 + b + h2 * st, g = this.maskAt(x, z, 1), u = this.maskAt(x, z, 2); if (h3 > g * .85 + (this.placed ? 0 : u * .06) || (u > .5 && h3 > .13) || this.maskAt(x, z, 0) > .3 || this.surface(x, z) === 'runway') continue; const con = g > .6 && this.height(x, z) > this.look.hi && (x < 22000 || this.map.gen) || hash(h2 * 555 + 7) < this.look.mix, K = this.kind[con ? 0 : 1], sz = (K[2] + (con ? h1 : h2) * K[3]) * this.look.size[con ? 1 : 0]; o.position.set(x, this.height(x, z) - .4, z); o.rotation.y = h1 * 6.3; { const f = K[0] ? K[4] : K[4] + .3 * g; o.scale.set(sz * (f + h2 * .4), sz, sz * (f + h1 * .4)); } o.updateMatrix(); lists[con ? 0 : 1].push([h3, o.matrix.clone(), .7 + h1 * .6, h2]); }
    const pl = this.placed?.get(i + '_' + j); if (pl) for (let k = 0; k < pl.length; k += 3) { const x = pl[k], z = pl[k + 1], h1 = hash(x + z * 3.7), con = h1 > (this.look.mix ? 1 - this.look.mix : .9) ? 0 : 1, f = this.kind[con][4] / (con ? 1.15 : .95), sz = pl[k + 2] * (this.kind[con][0] === 2 ? 1.35 : 1); o.position.set(x, this.height(x, z) - .3, z); o.rotation.y = h1 * 63; o.scale.set(sz * f * (.85 + h1 * .3), sz * (con ? 1 : 1.3), sz * f * (.85 + h1 * .3)); o.updateMatrix(); lists[con].push([h1, o.matrix.clone(), .8 + (h1 * 7 % 1) * .5]); }
    const m = []; lists.forEach((l, t) => { if (!l.length) return; const tint = this.look.tint[t ? 0 : 1]; const me = new T.InstancedMesh(this.treeGeo[t], this.treeMat[t], l.length), c = new T.Color(); l.sort((a, b) => a[0] - b[0]); l.forEach(([, M, k, h = .5], q) => { me.setMatrixAt(q, M); me.setColorAt(q, c.setRGB(k * (.82 + .42 * h * h) * tint[0], k * (.97 + .06 * h) * tint[1], k * (1.05 - .25 * h) * tint[2])); }); me.userData.n = l.length; me.computeBoundingSphere(); me.matrixAutoUpdate = false; me.layers.enable(WIDE); this.group.add(me); m.push(me); }); return { i, j, m };
  }

  // ---- Bridges ----
  buildBridges() {
    const red = 0x8e2f1d, grey = 0x8b8f92, white = 0xc9ccca, parts = {}; const box = (c, a, b, w, h) => { const A_ = new T.Vector3(...a), B = new T.Vector3(...b), L = A_.distanceTo(B), g = new T.BoxGeometry(w, h, L), m = new T.Matrix4().lookAt(A_, B, new T.Vector3(0, 1, 0)); g.applyMatrix4(m); g.translate((A_.x + B.x) / 2, (A_.y + B.y) / 2, (A_.z + B.z) / 2); (parts[c] ||= []).push(g); }, col = (c, x, z, y0, y1, w, d, r) => { const g = new T.BoxGeometry(w, y1 - y0, d).rotateY(r).translate(x, (y0 + y1) / 2, z); (parts[c] ||= []).push(g); }; this.beacons = [];
    const susp = (c, ends, towers, deck, top, width, cable = .95) => { const [a, b] = ends, L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, r = -Math.atan2(dz, dx), nx = -dz, nz = dx, W = width / 2; box(c, [a[0], deck, a[1]], [b[0], deck, b[1]], width, 7.5); box(0x3c3c3c, [a[0], deck + 4, a[1]], [b[0], deck + 4, b[1]], width - 3, .5);
      const nodes = [[a, deck + 5], ...towers.map(t => [t, top]), [b, deck + 5]]; for (const t of towers) { for (const s of [-1, 1]) { col(c, t[0] + nx * s * W, t[1] + nz * s * W, -5, deck, 11, 8, r); col(c, t[0] + nx * s * W, t[1] + nz * s * W, deck, deck + (top - deck) * .55, 8.5, 6.5, r); col(c, t[0] + nx * s * W, t[1] + nz * s * W, deck, top, 6.5, 5, r); this.beacons.push([t[0] + nx * s * W, top + 3, t[1] + nz * s * W]); } for (const f of [.28, .52, .76, .97]) col(c, t[0], t[1], deck + (top - deck) * f - 5, deck + (top - deck) * f + 3, 5, width, r); }
      for (let i = 0; i < nodes.length - 1; i++) { const [[x0, z0], y0] = nodes[i], [[x1, z1], y1] = nodes[i + 1], l = Math.hypot(x1 - x0, z1 - z0), main = i > 0 && i < nodes.length - 2, sag = main ? (top - deck - 5) : l * .035, n = Math.ceil(l / 32); for (const s of [-1, 1]) { let P; for (let k = 0; k <= n; k++) { const t = k / n, y = y0 + (y1 - y0) * t - 4 * sag * t * (1 - t), p = [x0 + (x1 - x0) * t + nx * s * W, y, z0 + (z1 - z0) * t + nz * s * W]; if (P) box(c, P, p, cable, cable); if (y > deck + 5) box(c, [p[0], deck, p[2] - .01], [p[0], y, p[2]], .22, .22); P = p; } } } };
    susp(red, [[-8874, -11724], [-9088, -14068]], [[-8917, -12318], [-9056, -13593]], 70, 227, 27);
    susp(grey, [[-997, -9565], [-111, -10588]], [[-815, -9761], [-347, -10309]], 62, 160, 22, .8); susp(grey, [[-111, -10588], [799, -11705]], [[140, -10887], [592, -11435]], 62, 160, 22, .8); col(white, -111, -10588, -5, 78, 30, 40, .86);
    const via = (c, pts, w) => { for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.ceil(l / (l > 5000 ? 90 : 60)); box(c, a, b, w, 2.6); for (let k = 0; k < n; k++) { const t = k / n, y = a[1] + (b[1] - a[1]) * t; col(c, a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t, -4, y, 3.5, w * .6, -Math.atan2(b[2] - a[2], b[0] - a[0])); } } };
    via(white, [[1234, 55, -12216], [1541, 52, -12508], [1931, 48, -12756], [2269, 42, -12928], [4144, 12, -13243], [4894, 6, -13393]], 50); col(white, 1541, -12508, 0, 160, 8, 8, .7); for (const s of [-1, 1]) for (const [ex, ez] of [[1300, -12280], [1870, -12716]]) for (let k = 1; k <= 8; k++) box(white, [1541, 158, -12508], [1541 + (ex - 1541) * k / 8 + s * 14, 52, -12508 + (ez + 12508) * k / 8 + s * 16], .5, .5); this.beacons.push([1541, 163, -12508]);
    via(white, [[10244, 8, 14268], [10900, 41, 13470], [11806, 41, 12378], [12217, 22, 12197], [13300, 9, 11780], [19943, 7, 9221]], 26);
    for (const c in parts) { const m = new T.Mesh(mergeGeometries(parts[c].map(g => { g.deleteAttribute('uv'); return g; })), new T.MeshLambertMaterial({ color: +c })); m.matrixAutoUpdate = false; this.group.add(m); }
  }

  // ---- Lights ----
  buildLights() {
    const P = [], C = [], Z = [], add = (x, y, z, c, s) => { P.push(x, y, z); C.push(...c); Z.push(s); }, W = [1, .93, .78], G = [.1, 1, .45], R = [1, .08, .04], B = [.12, .25, 1]; this.papi = [];
    for (const e of this.ends) { if (e.dark) continue; const Y = (x, z) => this.height(x, z) + .5, half = e.w / 2 + 1.5; for (let k = -half; k <= half + .1; k += e.big ? 3 : 4) { let p = e.at(-1, k); add(p[0], Y(...p), p[1], G, 1.1); p = e.at(e.len + 1, k); add(p[0], Y(...p), p[1], R, .8); }
      if (e.crs > 0 || !this.ends.some(q => q !== e && q.crs > 0 && Math.hypot(q.x - e.x, q.z - e.z) < e.full + 900 && q.ap === e.ap && Math.abs(Math.abs(q.crs - e.crs) - Math.PI) < .02 && Math.abs(q.sx + q.x - e.x - e.sx) < 1)) for (let t = 0; t <= e.len; t += 60) for (const s of [-half, half]) { const p = e.at(t, s); add(p[0], Y(...p), p[1], W, .7); }
      if (e.big) { for (let t = 15; t < e.len; t += 15) { const p = e.at(t, .5); add(p[0], this.height(...p) + .1, p[1], e.len - t < 300 ? R : W, .32); } for (let t = 30; t < 900; t += 30) for (const s of [-12, -10.5, -9, 9, 10.5, 12]) { const p = e.at(t, s); add(p[0], this.height(...p) + .1, p[1], W, .35); }
        for (let t = 30; t <= 720; t += 30) { const y = e.elev + 1 + t * .008; for (const s of t === 300 ? [-14, -11, -8, -5, -2, 0, 2, 5, 8, 11, 14] : [-2, -1, 0, 1, 2]) { const p = e.at(-t, s); add(p[0], Math.max(y, this.height(...p) + .6), p[1], W, 1.25); } if (t < 300) for (const s of [-13, -11.5, -10, 10, 11.5, 13]) { const p = e.at(-t, s); add(p[0], Math.max(y, this.height(...p) + .6), p[1], R, 1); } } }
      for (let k = 0; k < 4; k++) { const p = e.at(e.big ? 330 : 230, -(e.w / 2 + 15 + (3 - k) * 9)); this.papi.push({ e, i: P.length / 3, a: [2.5, 2.84, 3.17, 3.5][k], x: p[0], y: Y(...p) + .4, z: p[1] }); add(p[0], Y(...p) + .4, p[1], W, 1.8); } }
    for (const t of this.data.taxi) if (t[1]) for (let i = 2; i + 3 < t.length; i += 2) { const dx = t[i + 2] - t[i], dz = t[i + 3] - t[i + 1], l = Math.hypot(dx, dz); for (let q = 20; q < l; q += 45) for (const s of [-12.5, 12.5]) { const x = t[i] + dx * q / l - dz / l * s, z = t[i + 1] + dz * q / l + dx / l * s; if (!this.ends.some(e => { const u = (x - e.x) * Math.sin(e.crs) - (z - e.z) * Math.cos(e.crs), v = (x - e.x) * Math.cos(e.crs) + (z - e.z) * Math.sin(e.crs); return u > 0 && u < e.len && Math.abs(v) < e.w / 2 + 4; })) add(x, this.height(x, z) + .4, z, B, .42); } }
    for (const b of this.beacons) add(...b, R, 2); for (const [x, y, z, c] of this.fields.lamps) add(x, y, z, c === 'r' ? R : W, c === 'r' ? 1.6 : 2.6);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setAttribute('size', new T.Float32BufferAttribute(Z, 1));
    this.lightU = { uInt: { value: 1 }, uH: { value: 800 }, uFar: { value: 30000 }, uDay: { value: 1 } }; this.lightMat = new T.ShaderMaterial({ uniforms: this.lightU, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
      vertexShader: `attribute vec3 color;attribute float size;varying vec3 vC;uniform float uH,uInt,uFar;void main(){vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_Position.z-=.0006*gl_Position.w;float d=-m.z;float dy=smoothstep(.9,.2,uInt);float px=size*mix(1.1,.34,dy)*uH/d;gl_PointSize=clamp(px,mix(2.2,1.5,dy),26.);float f=min(1.,px/2.2);vC=color*size*uInt*max(f,.16*min(1.,pow(4500./d,1.7)))*exp(-d/uFar);}`,
      fragmentShader: `varying vec3 vC;void main(){float r=length(gl_PointCoord-.5)*2.;float a=exp(-r*r*3.5)-.03;if(a<=0.)discard;gl_FragColor=vec4(vC*a*2.4,0.);}` });
    this.lights = new T.Points(g, this.lightMat); this.lights.frustumCulled = false; this.lights.renderOrder = 20; this.group.add(this.lights);
  }
  updateLights(cam) { const c = this.lights.geometry.attributes.color, p = cam.position; let ch = false; for (const l of this.papi) { const d = Math.hypot(p.x - l.x, p.z - l.z); if (d > 16000) continue; const a = Math.atan2(p.y - l.y, d) * 57.2958, k = clamp((a - l.a) * 14 + .5, 0, 1); if (l.k !== k) { l.k = k; c.setXYZ(l.i, 1, .06 + .84 * k, .03 + .75 * k); ch = true; } } if (ch) c.needsUpdate = true; }
}
