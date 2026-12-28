// The maps. Tarrow Isles is fictional and made by tools/isles.py. San Francisco Bay uses real elevation, imagery, runways and buildings.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeSurfaces, TerrainLight, WideShadow, WIDE, WIDE_GLSL, leafTexture, Grass } from './gfx.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ROOT = new URL('../assets/', import.meta.url).href;
export const MAPS = { isles: { name: 'Tarrow Isles', dir: 'isles/', isles: true, first: 'TMRN 08', sea: { x: -2000, z: 9500, hdg: 0 }, air: [-9500, 11500, 38], high: [-14000, 26000, 25], drop: [-20000, 52000, 25] }, bay: { name: 'San Francisco Bay', dir: '', first: 'KSFO 28R', sea: { x: 2300, z: 3000, hdg: 0 }, air: [-15500, -9500, 118], high: [-20000, 26000, 25], drop: [-20000, 30000, 25] } };
const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

async function pixels(url, w, h) {
  const b = await (await fetch(url)).blob(), im = await createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas'); c.width = w || im.width; c.height = h || im.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = !!w; g.drawImage(im, 0, 0, c.width, c.height); return { d: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
}
async function unpack(url) { // bytes stored in PNG colour channels
  const { d } = await pixels(url), n = d.length / 4 * 3, o = new Uint8Array(n); for (let i = 0, j = 0; i < d.length; i += 4) { o[j++] = d[i]; o[j++] = d[i + 1]; o[j++] = d[i + 2]; }
  const len = new DataView(o.buffer).getUint32(0, true); return new DataView(o.buffer.slice(4, 4 + len));
}
function noiseCanvas(n, seed, f = 8) {
  const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), im = g.createImageData(n, n), v = new Float32Array(n * n); let amp = 1, tot = 0;
  for (let o = f; o <= n / 2; o *= 2) { const L = new Float32Array(o * o).map((_, i) => hash(i + seed + o * 13)); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n * o, w = y / n * o, i = u | 0, j = w | 0, a = u - i, b = w - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), p = (I, J) => L[(J % o) * o + I % o]; v[y * n + x] += amp * ((p(i, j) * (1 - s) + p(i + 1, j) * s) * (1 - t) + (p(i, j + 1) * (1 - s) + p(i + 1, j + 1) * s) * t); } tot += amp; amp *= .72; }
  for (let i = 0; i < n * n; i++) { const x = i % n, y = i / n | 0, k = v[i] / tot, dx = v[y * n + (x + 1) % n] - v[i], dy = v[((y + 1) % n) * n + x] - v[i]; im.data.set([k * 255, 127.5 + dx * 380, 127.5 + dy * 380, 255], i * 4); }
  g.putImageData(im, 0, 0); const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; return t;
}

export class World {
  constructor(scene, quality, map = 'isles', renderer) { this.r = renderer; this.map = MAPS[map]; this.A = ROOT + this.map.dir; this.scene = scene; this.q = quality; this.group = new T.Group(); scene.add(this.group); this.u = { uTime: { value: 0 }, uNight: { value: 0 }, uSunDir: { value: new T.Vector3(0, 1, 0) }, uSunCol: { value: new T.Color(1, 1, 1) }, uZen: { value: new T.Color(.2, .4, .8) }, uHor: { value: new T.Color(.6, .7, .8) }, uWet: { value: 0 }, uSnow: { value: 0 }, uWind: { value: 5 }, uCov: { value: 0 }, uCloud: { value: new T.Vector4(1500, 2500, 0, 0) }, tVol: { value: null }, uDet: { value: null }, uMask: { value: null }, uS: { value: 109800 }, uIsle: { value: this.map.isles ? 1 : 0 }, tSurf: { value: null }, tNor: { value: null }, tLit: { value: null }, tLut: { value: null } }; this.wide = new WideShadow(renderer, scene, quality.wide); Object.assign(this.u, this.wide.u); }
  // Follows a change of the graphics setting (all) or of the automatic speed steps
  setQuality(all) {
    if (this.low !== !!this.q.low) { this.low = !!this.q.low; for (const m of this.ground || []) { this.low ? m.defines = { ...m.defines, LOW: 1 } : delete m.defines?.LOW; m.needsUpdate = true; } }
    if (all) { this.wide.resize(this.q.wide); if (this.tl) { this.grass?.dispose(); this.grass = this.q.grass ? new Grass(this.group, this.u, this.tl, this.S, this.q.grass) : null; } }
  }
  dispose() { this.scene.remove(this.group); this.group.traverse(o => { o.geometry?.dispose(); for (const m of [o.material].flat()) { m?.map?.dispose(); m?.dispose(); } }); for (const k in this.tiles) this.tiles[k].dispose?.(); this.u.uMask.value?.dispose(); this.u.uDet.value?.dispose(); this.tl?.dispose(); this.wide.dispose(); this.grass?.dispose(); this.gone = true; }

  async load(onP) {
    const A = this.A;
    let done = 0; const total = 9, tick = v => { onP(++done / total); return v; };
    const tl = new T.TextureLoader(), tex = (u, srgb) => tl.loadAsync(A + u).then(t => { t.flipY = false; if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = this.q.aniso; t.wrapS = t.wrapT = T.ClampToEdgeWrapping; t.needsUpdate = true; return t; }); this.tex = tex;
    const [W, H, M, mt, ...L] = await Promise.all([fetch(A + 'world.json').then(r => r.json()).then(tick), pixels(A + 'height.png').then(tick), pixels(A + 'mask.webp', 2048, 2048).then(tick), tex('mask.webp').then(tick), ...['0_0_0', '1_0_0', '1_1_0', '1_0_1', '1_1_1'].map(n => tex('img/' + n + '.webp', true).then(tick))]);
    this.data = W; this.S = W.size; this.u.uS.value = W.size; this.n = H.w; this.h = new Float32Array(H.w * H.h); for (let i = 0; i < this.h.length; i++) this.h[i] = (H.d[i * 4] * 256 + H.d[i * 4 + 1]) / 16 - 10;
    this.mask = new Uint8Array(2048 * 2048 * 3); for (let i = 0; i < 2048 * 2048; i++) { this.mask[i * 3] = M.d[i * 4]; this.mask[i * 3 + 1] = M.d[i * 4 + 1]; this.mask[i * 3 + 2] = M.d[i * 4 + 2]; }
    this.tiles = {}; ['0_0_0', '1_0_0', '1_1_0', '1_0_1', '1_1_1'].forEach((k, i) => this.tiles[k] = L[i]);
    this.u.uMask.value = mt; this.u.uDet.value = noiseCanvas(256, 3); this.u.tSurf.value = (World.surf ||= makeSurfaces(this.r)).texture; this.tl = new TerrainLight(this.r, this.h, this.n, this.S); this.u.tNor.value = this.tl.nor.texture; this.u.tLit.value = this.tl.lit.texture;
    this.makeMaterial(); this.buildAirports(); this.buildOuter(); this.beacons = []; if (!this.map.isles) this.buildBridges(); this.buildLights(); await this.buildBig(); this.initTrees(); if (this.q.grass) this.grass = new Grass(this.group, this.u, this.tl, this.S, this.q.grass);
    this.chunks = new Map(); this.cells = new Map(); this.cellSet = new Set(W.cells); this.queue = [];
  }

  height(x, z) {
    const n = this.n, S = this.S; let u = (x / S + .5) * (n - 1), v = (z / S + .5) * (n - 1); if (u < 0 || this.map.isles && (v < 0 || u > n - 1 || v > n - 1)) return 0;
    const m = n - 1.001, mir = t => { t = Math.abs(t) % (2 * m); return t > m ? 2 * m - t : t; }; u = mir(u); v = mir(v);
    const i = u | 0, j = v | 0, a = u - i, b = v - j, h = this.h, k = j * n + i; return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + n] * (1 - a) + h[k + n + 1] * a) * b;
  }
  maskAt(x, z, c) { const i = clamp((x / this.S + .5) * 2048 | 0, 0, 2047), j = clamp((z / this.S + .5) * 2048 | 0, 0, 2047); return this.mask[(j * 2048 + i) * 3 + c] / 255; }
  surface(x, z) {
    for (const a of this.paved) { const i = (x - a.x) / a.r + .5, j = (z - a.z) / a.r + .5; if (i > 0 && i < 1 && j > 0 && j < 1 && a.d[(j * a.n | 0) * a.n + (i * a.n | 0)]) return 'runway'; }
    return x < -this.S / 2 || this.map.isles && (x > this.S / 2 || Math.abs(z) > this.S / 2) || (this.maskAt(x, z, 0) > .55 && this.height(x, z) < 400) ? 'water' : 'grass';
  }

  makeMaterial() {
    const proto = this.protoOpts = {}; void proto;
    this.terrainMat = (map, scale, off, outer) => {
      const m = new T.MeshLambertMaterial({ map }); const own = { uUv: { value: new T.Vector4(scale, scale, off[0], off[1]) }, uOuter: { value: outer ? 1 : 0 } }; m.userData.own = own;
      m.onBeforeCompile = s => { Object.assign(s.uniforms, this.u, own);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vW;uniform vec4 uUv,uCloud;uniform float uOuter,uTime,uNight,uWet,uSnow,uWind,uCov,uS,uIsle;uniform vec3 uSunDir,uSunCol,uZen,uHor;uniform sampler2D uMask,uDet,tNor,tLit,tLut;uniform highp sampler3D tVol;uniform highp sampler2DArray tSurf;
${WIDE_GLSL}
float cshadow(vec3 p){if(uCov<.01||p.y>uCloud.x)return 1.;vec3 q=p+uSunDir*((uCloud.x*.7+uCloud.y*.3-p.y)/max(uSunDir.y,.08));q.xz+=uCloud.zw;
#ifdef LOW
float b=texture(tVol,vec3(q.xz/9000.,.31)).r*.62+.19;
#else
float b=texture(tVol,vec3(q.xz/9000.,.31)).r*.62+texture(tVol,vec3(q.xz/47000.,.6)).b*.38;
#endif
return 1.-.8*smoothstep(1.-uCov,1.-uCov+.22,b);}
vec3 skyAt(vec3 d){float e=asin(clamp(d.y,0.,1.))/1.5708;return texture2D(tLut,vec2(atan(d.x,-d.z)/6.28318+.5,.5+.5*sqrt(e))).rgb;}
float wWater;vec3 wGlow,wN;
#ifdef LOW
#define SWELL 2
#else
#define SWELL 4
#endif`)
          .replace('#include <map_fragment>', `
vec2 g=vW.xz/uS+.5;vec2 gm=1.-abs(mod(g,2.)-1.);if(uOuter<.5)gm=g;float dist=distance(vW,cameraPosition);
vec4 c=texture2D(map,gm*uUv.xy-uUv.zw);vec3 mk=texture2D(uMask,gm).rgb;bool sea=uOuter>.5&&(uIsle>.5||vW.x<-uS*.5);if(sea){mk=vec3(1,0,0);c.rgb=uIsle>.5?vec3(.0052,.0319,.0685):vec3(.006,.012,.026);}
wWater=smoothstep(.42,.58,mk.r);wGlow=vec3(0.);wN=inverseTransformDirection(normalize(vNormal),viewMatrix);
if(wWater<.99){
 if(uOuter<.5){vec2 b=texture2D(tNor,g).rg*2.-1.;wN=vec3(b.x,sqrt(max(1.-dot(b,b),.02)),b.y);}
 float n2=texture2D(uDet,vW.xz/97.).r,n3=texture2D(uDet,vW.xz/613.).r,steep=1.-wN.y;
 // Which surface lies here: meadow or grass by colour, forest and towns by the mask, rock where it is steep, sand by the sea
 float dry=smoothstep(-.012,.03,c.r-c.g+.02*(n2-.5)),wood=smoothstep(.28,.55,mk.g+(n2-.5)*.2),town=smoothstep(.3,.75,mk.b),rock=smoothstep(.13,.3,steep+(n2-.5)*.16+smoothstep(700.,1300.,vW.y)*.12),sand=smoothstep(.10,.34,mk.r+(n2-.5)*.1)*smoothstep(9.,3.,vW.y);
 float A=wood>.5?2.:dry>.5?1.:0.;if(town>.6)A=5.;float w=max(rock,sand),B=rock>sand?3.:4.;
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
 base=mix(base,mix(vec3(.155,.142,.122),vec3(.235,.215,.185),n3)*(.6+lum*2.6),rock*.62);base=mix(base,vec3(.40,.34,.235),sand*.55);
 vec3 gc=mix(vec3(.085,.085,.08),mix(vec3(.09,.115,.045),vec3(.17,.14,.09),n3),smoothstep(.42,.55,n2));base=mix(base,gc,town*exp(-dist/2600.)*.8);
 // Grass is not one green: warm and cool patches at two scales
 float gk=(1.-rock)*(1.-sand)*(1.-town);base*=mix(vec3(1.),mix(vec3(.86,.95,.80),vec3(1.17,1.06,.82),smoothstep(.36,.64,n2*.5+n3*.5)),gk*.8*kf);base*=mix(1.,.80,wood*.7);
 diffuseColor.rgb=base*max(1.+l*1.25,.12)*(1.-.4*uWet);wN=normalize(wN+vec3(bump.x,0.,bump.y)*1.5);
 // Snow lies on flat ground first, drifts into hollows and always caps the high peaks
 float sn=max(uSnow,smoothstep(1150.,1650.,vW.y+(n3-.5)*420.+(n2-.5)*160.)*.95);if(sn>.01){float sk=smoothstep(.55,.32,1.-wN.y+(n2-.5)*.18+(1.-sn)*.5)*(1.-.45*wood*(1.-.5*sn))*(1.-.4*town)*smoothstep(-.35,.25,.3-l+sn*.3)*smoothstep(.45,.05,mk.r);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.78,.84)*(.9+.12*l),sk);wN=normalize(mix(wN,normalize(wN+vec3(0.,1.2,0.)),sk*.5));}
 float ub=mk.b;vec2 cell=floor(vW.xz/38.),f=fract(vW.xz/38.)-.5;if(uNight>.01&&ub>.02){float h=fract(sin(dot(cell,vec2(12.98,78.23)))*43758.5),h2=fract(h*57.3);
 vec2 o=(vec2(h,h2)-.5)*.5;float px=dist/900.;float pt=smoothstep(.11+px*.02,.0,length(f-o))*step(.35,h);float road=smoothstep(.45,.5,abs(f.x))*step(.7,fract(cell.x*.25))+smoothstep(.45,.5,abs(f.y))*step(.7,fract(cell.y*.25));
 float lod=exp(-dist/3500.);wGlow=uNight*ub*(mix(.05,pt*1.9+road*.10,lod)+(.5+n3)*.02)*mix(vec3(1.,.62,.28),vec3(.9,.95,1.),step(.72,h2));}
}
diffuseColor.rgb=mix(diffuseColor.rgb,c.rgb*.6+vec3(.001,.004,.005),wWater);wN=normalize(mix(wN,vec3(0.,1.,0.),wWater));`)
          .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize((viewMatrix*vec4(wN,0.)).xyz);vec3 nonPerturbedNormal=normal;')
          .replace('#include <aomap_fragment>', `
float cs=cshadow(vW);vec2 li=uOuter>.5?vec2(1.):texture2D(tLit,g).rg;float lit=smoothstep(0.,1.,li.r);
#ifdef LOW
if(wWater<.99)
#endif
lit*=wsh(vW,vec3(0.,1.,0.));
reflectedLight.directDiffuse*=cs*lit;reflectedLight.indirectDiffuse*=li.g*li.g;`)
          .replace('#include <opaque_fragment>', `
if(wWater>.01){vec3 V=normalize(cameraPosition-vW);vec3 gdx=dFdx(vW),gdy=dFdy(vW);float k=exp(-dist/2600.),k2=exp(-dist/420.);vec2 w1=texture2D(uDet,vW.xz/37.+uTime*vec2(.011,.017)).gb-.5,w2=dist<2400.?textureGrad(uDet,vW.zx/9.3-uTime*vec2(.034,.021),gdx.zx/9.3,gdy.zx/9.3).gb-.5:vec2(0.),w3=texture2D(uDet,vW.xz/310.+uTime*vec2(.002,.003)).gb-.5,w4=texture2D(uDet,vW.zx/143.-uTime*vec2(.006,.004)).gb-.5;
float am=.085+.017*uWind;float kw=exp(-dist/9000.);vec2 ws=w1*mix(.12,1.,k)+w2*k2+w4*mix(.2,1.,kw)+w3*.8*mix(.3,1.,kw);
// Swell: long crests that travel with the wind, broken up by the noise
if(dist<2150.){vec2 a=vW.xz+w3*170.+w4*26.;float pk=.35+1.5*clamp(texture2D(uDet,vW.xz/530.-uTime*.0015).r-.2,0.,1.);for(int i=0;i<SWELL;i++){float f=float(i),L=83./pow(1.83,f),an=.55+f*.47*(mod(f,2.)*2.-1.);vec2 wd=vec2(sin(an),-cos(an));float fw=smoothstep(L*26.,L*5.,dist);ws+=wd*cos(dot(a,wd)*6.2832/L-uTime*sqrt(61.6/L))*(.21-.03*f)*fw*pk*min(1.,.25+uWind*.06);}}
float shal=sea?0.:1.-textureLod(uMask,gm,4.6).r;vec3 N=normalize(vec3(ws.x*am,1.,ws.y*am));float nv=max(dot(N,V),.02);float F=.02+.98*pow(1.-nv,5.)*.72;vec3 R=reflect(-V,N);R.y=abs(R.y)*.9+.06;vec3 sk=mix(uHor,uZen,pow(clamp(R.y,0.,1.),.45));
#ifndef LOW
sk=mix(sk,skyAt(normalize(R)),.75);
if(uCov>.01){vec2 q=vW.xz+R.xz/max(R.y,.07)*uCloud.x+uCloud.zw;float b=texture(tVol,vec3(q/9000.,.4)).r*.62+texture(tVol,vec3(q/47000.,.6)).b*.38;sk=mix(sk,uSunCol*.16+uZen*.9,smoothstep(1.-uCov-.08,1.-uCov+.3,b)*.32*smoothstep(.05,.2,R.y));}
#endif

vec3 H=normalize(V+uSunDir);float a=.05+.006*uWind+.05*(1.-k);float nh=max(dot(N,H),0.),d2=nh*nh*(a*a-1.)+1.;float D=min(a*a/(3.1416*d2*d2),60.);
// Light that comes back up through the crests, foam along the shore and white caps in strong wind
vec3 body=outgoingLight*(1.+(w1.x+w4.y)*1.1);body=mix(body,(uSunCol*max(uSunDir.y,0.)*.25*cs+uZen*.5)*mix(vec3(.012,.075,.085),vec3(.10,.20,.165),smoothstep(.25,.62,shal)),smoothstep(.02,.5,shal)*.85);body+=vec3(.010,.050,.046)*uSunCol*max(uSunDir.y,0.)*pow(max(dot(-V.xz,uSunDir.xz),0.),2.)*max(w4.x+w1.x+.12,0.)*cs;
float foam=0.,sh=sea?0.:1.-textureLod(uMask,gm,2.5).r;if(sh>.12||uWind>8.){float fz=texture2D(uDet,vW.xz/21.+w1*.25+uTime*.004).r,band=.5+.5*sin(sh*34.-uTime*.8+fz*5.);foam=smoothstep(.12,.5,sh)*smoothstep(.45,.72,fz+band*.24)*(.35+.65*band)*exp(-dist/5000.);foam=max(foam,smoothstep(.70,.80,fz*.55+texture2D(uDet,vW.zx/83.-uTime*.003).r*.5)*smoothstep(8.,18.,uWind)*.7*exp(-dist/2500.));}
vec3 wat=mix(body,sk,F)+uSunCol*D*(.02+.98*pow(1.-max(dot(V,H),0.),5.))*.22*max(uSunDir.y+.03,0.)/max(nv,.12)*cs*lit;wat=mix(wat,(uSunCol*.16*max(uSunDir.y,.0)*cs+uZen*.55),foam*.75);outgoingLight=mix(outgoingLight,wat,wWater);}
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
    const S = this.S, s = S / (1 << d), N = 64, x0 = -S / 2 + i * s, z0 = -S / 2 + j * s, st = s / N, W = N + 3, pos = new Float32Array(W * W * 3), nor = new Float32Array(W * W * 3), e = Math.max(st, S / 2048); let lo = 1e9, hi = -1e9;
    for (let b = 0, k = 0; b < W; b++) for (let a = 0; a < W; a++, k += 3) { const A_ = clamp(a - 1, 0, N), B = clamp(b - 1, 0, N), x = x0 + A_ * st, z = z0 + B * st; let h = this.height(x, z); const nx = this.height(x - e, z) - this.height(x + e, z), nz = this.height(x, z - e) - this.height(x, z + e), l = Math.hypot(nx, nz, 2 * e); lo = Math.min(lo, h); hi = Math.max(hi, h); if (a === 0 || b === 0 || a === W - 1 || b === W - 1) h -= st * .8 + 5; pos.set([x - x0, h, z - z0], k); nor.set([nx / l, 2 * e / l, nz / l], k); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3)); g.setAttribute('uv', new T.BufferAttribute(new Float32Array(W * W * 2), 2));
    if (!this.idx) { const q = []; for (let b = 0; b < W - 1; b++) for (let a = 0; a < W - 1; a++) { const k = b * W + a; q.push(k, k + W, k + 1, k + 1, k + W, k + W + 1); } this.idx = new T.BufferAttribute(new Uint16Array(q), 1); } g.setIndex(this.idx);
    g.boundingSphere = new T.Sphere(new T.Vector3(s / 2, (lo + hi) / 2, s / 2), Math.hypot(s * .71, (hi - lo) / 2 + 50));
    const mesh = new T.Mesh(g, this.terrainMat(this.tiles['0_0_0'], 1, [0, 0])); mesh.position.set(x0, 0, z0); mesh.receiveShadow = true; mesh.updateMatrixWorld(); mesh.matrixAutoUpdate = false; this.group.add(mesh); const c = { mesh, d, i, j, used: 0, stale: true }; this.setMap(c); return c;
  }
  buildOuter() {
    const S = this.S, mat = this.terrainMat(this.tiles['0_0_0'], 1, [0, 0], true);
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (i || j) { const g = new T.PlaneGeometry(S, S, 80, 80).rotateX(-Math.PI / 2), p = g.attributes.position; for (let k = 0; k < p.count; k++) p.setY(k, this.height(p.getX(k) + i * S, p.getZ(k) + j * S) - (Math.abs(Math.abs(p.getX(k) + i * S) - S / 2) < 1 || Math.abs(Math.abs(p.getZ(k) + j * S) - S / 2) < 1 ? 0 : 6)); g.computeVertexNormals(); const m = new T.Mesh(g, mat); m.position.set(i * S, 0, j * S); this.group.add(m); }
  }

  update(cam, dt) {
    this.frame = (this.frame || 0) + 1; this.u.uTime.value += dt; const S = this.S, p = cam.position, want = []; let built = 0; const budget = this.warm ? 400 : 3;
    const visit = (d, i, j) => {
      const s = S / (1 << d), cx = -S / 2 + (i + .5) * s, cz = -S / 2 + (j + .5) * s, dx = Math.max(0, Math.abs(p.x - cx) - s / 2), dz = Math.max(0, Math.abs(p.z - cz) - s / 2), dist = Math.hypot(dx, dz, Math.max(0, p.y - 600)), key = `${d}_${i}_${j}`;
      let kids = d < 5 && dist < s * this.q.lod; if (kids) { for (let k = 0; k < 4; k++) { const K = `${d + 1}_${i * 2 + (k & 1)}_${j * 2 + (k >> 1)}`; if (!this.chunks.has(K)) { if (built < budget) { built++; this.chunks.set(K, this.makeChunk(d + 1, i * 2 + (k & 1), j * 2 + (k >> 1))); } else kids = false; } } }
      if (kids) { for (let k = 0; k < 4; k++) { this.chunks.get(`${d + 1}_${i * 2 + (k & 1)}_${j * 2 + (k >> 1)}`).used = this.frame; visit(d + 1, i * 2 + (k & 1), j * 2 + (k >> 1)); } }
      else { let c = this.chunks.get(key); if (!c) { c = this.makeChunk(d, i, j); this.chunks.set(key, c); } want.push(c); }
    };
    visit(0, 0, 0); const vis = new Set(want); for (const [k, c] of this.chunks) { c.mesh.visible = vis.has(c); if (c.mesh.visible) { c.used = this.frame; if (c.stale) this.setMap(c); } else if (this.frame - c.used > 900) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh.material.dispose(); this.chunks.delete(k); } }
    this.updateCells(p); this.updateTrees(p); this.updateLights(cam);
  }

  // Light that is worked out ahead of drawing: mountain shadows, the wide shadow map and grass
  light(cam, sky, warm) { const p = cam.position, g = Math.max(0, this.height(p.x, p.z)); this.tl.update(sky.sun); if (this.q.wide) this.wide.update(cam, sky.sun, g, warm); this.grass?.update(cam, p.y - g, this, sky.dir, sky.hemi); this.u.tLut.value = sky.lut.texture; }

  // ---- Airports ----
  buildAirports() {
    const W = this.data, Y = (x, z) => this.height(x, z), geo = { asphalt: [], conc: [], white: [], yellow: [], shoulder: [], rubber: [] }; this.paved = []; this.ends = [];
    const strip = (list, x0, z0, x1, z1, w, y, step = 40) => { const l = Math.hypot(x1 - x0, z1 - z0); if (l < .05) return; const n = Math.max(1, Math.ceil(l / step)), dx = (x1 - x0) / l, dz = (z1 - z0) / l, P = [], U = [], I = []; for (let i = 0; i <= n; i++) { const t = i / n * l, x = x0 + dx * t, z = z0 + dz * t; for (const s of [-1, 1]) { const X = x - dz * s * w / 2, Z = z + dx * s * w / 2; P.push(X, Y(X, Z) + y, Z); U.push(s * w / 2, t); } if (i < n) { const k = i * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex(I); list.push(g); };
    const mat = (color, off, o = {}) => new T.MeshLambertMaterial({ color, polygonOffset: true, polygonOffsetFactor: -off, polygonOffsetUnits: -off * 8, ...o });
    const add = (list, m, ro) => { if (!list.length) return; const g = mergeGeometries(list), n = new Float32Array(g.attributes.position.count * 3); for (let i = 1; i < n.length; i += 3) n[i] = 1; g.setAttribute('normal', new T.BufferAttribute(n, 3)); const me = new T.Mesh(g, m); me.receiveShadow = true; me.renderOrder = ro; me.matrixAutoUpdate = false; this.group.add(me); return me; };
    const detail = (m, k, pave = '0.') => { m.onBeforeCompile = s => { Object.assign(s.uniforms, { uDet: this.u.uDet, uWet: this.u.uWet, uSnow: this.u.uSnow, tSurf: this.u.tSurf, uHor: this.u.uHor, uSunDir: this.u.uSunDir, uSunCol: this.u.uSunCol }, this.wide.u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;uniform sampler2D uDet;uniform float uWet,uSnow;uniform vec3 uHor,uSunDir,uSunCol;uniform highp sampler2DArray tSurf;vec4 pv;\n' + WIDE_GLSL).replace('#include <map_fragment>', `float a=texture2D(uDet,vW.xz/3.1).r,b=texture2D(uDet,vW.xz/41.).r,c=texture2D(uDet,vW.xz/260.).r;float d=distance(vW,cameraPosition);pv=mix(vec4(.5),texture(tSurf,vec3(vW.xz/2.2,5.)),exp(-d/70.));
float seam=0.;if(d<900.){vec2 j=abs(fract(vW.xz/vec2(7.5))-.5)*7.5,w=fwidth(vW.xz);seam=(1.-smoothstep(.03,.03+max(w.x,w.y)*1.3,min(j.x,j.y)))*clamp(.09/max(w.x,w.y),0.,1.)*${pave};}
diffuseColor.rgb*=max(.2,1.+(pv.b-.5)*1.7+(a-.5)*.35*exp(-d/90.)+(b-.5)*${k}+(c-.5)*.35)*(1.-.4*uWet)*(1.-seam*.4);if(uSnow>0.)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.66,.70,.76),uSnow*.75*smoothstep(.42,.68,b*.6+c*.45+(a-.5)*.2));`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(normal+(viewMatrix*vec4((pv.r-.5)*.9,0.,(pv.g-.5)*.9,0.)).xyz);')
      .replace('#include <aomap_fragment>', 'reflectedLight.directDiffuse*=wsh(vW,vec3(0.,1.,0.));')
      .replace('#include <opaque_fragment>', `{vec3 V=normalize(cameraPosition-vW),H=normalize(V+uSunDir);float F=pow(1.-max(V.y,0.),5.);outgoingLight+=uHor*F*(.12+.5*uWet)+uSunCol*pow(max(H.y,0.),40.+80.*uWet)*(.02+.10*uWet+F*.25)*step(0.,uSunDir.y);}
#include <opaque_fragment>`); }; m.customProgramCacheKey = () => 'pave' + k + pave; return m; };
    for (const r of W.runways) {
      const L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]), dx = (r.b[0] - r.a[0]) / L, dz = (r.b[1] - r.a[1]) / L; r.len = L; r.dx = dx; r.dz = dz; const at = (t, s) => [r.a[0] + dx * t - dz * s, r.a[1] + dz * t + dx * s], S = (list, t0, t1, s, w, y, st) => { const p = at(t0, s), q = at(t1, s); strip(list, ...p, ...q, w, y, st); };
      S(geo.shoulder, -60, L + 60, 0, r.w + 16, .03); S(geo.asphalt, 0, L, 0, r.w, .06);
      const big = r.w > 40; S(geo.white, 0, L, r.w / 2 - .9, .9, .09); S(geo.white, 0, L, -r.w / 2 + .9, .9, .09); const d0 = r.da, d1 = L - r.db;
      for (let t = d0 + 80; t < d1 - 100; t += 60.96) S(geo.white, t, t + 36.6, 0, .9, .09, 40);
      for (const [end, name, disp, el] of [[0, r.na, r.da, r.ea], [1, r.nb, r.db, r.eb]]) {
        const T_ = t => end ? L - t : t, G = (list, t0, t1, s, w, y) => S(list, T_(t0), T_(t1), s, w, y), nS = big ? (r.w > 55 ? 8 : 6) : 4;
        for (let k = 0; k < nS; k++) for (const sd of [-1, 1]) G(geo.white, disp + 6, disp + (big ? 51.7 : 30), sd * (2.6 + k * (r.w / 2 - 5) / nS), Math.min(1.75, r.w / 2 / nS * .55), .09);
        if (big && L > 1500) { for (const sd of [-1, 1]) { G(geo.white, disp + 311, disp + 357, sd * 14, 9, .09); for (const [t, n] of [[152, 3], [457, 2], [610, 2], [762, 1], [914, 1]]) if (disp + t < L / 2 - 200) for (let k = 0; k < n; k++) G(geo.white, disp + t, disp + t + 22.9, sd * (11.8 + k * 3.3), 1.8, .09); } for (let k = 0; k < 9; k++) G(geo.rubber, disp + 150 + k * 60, disp + 700 + k * 35, (k % 3 - 1) * 4.6 + (k - 4) * .5, 5.5, .10); }
        if (disp > 60) for (let t = 25; t < disp - 40; t += 60) { G(geo.white, t, t + 25, 0, .9, .09); }
        // Runway number
        const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'); g.scale(4, 4); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; const num = name.replace(/\D/g, ''), let_ = name.replace(/\d/g, ''); g.font = '900 170px Arial, sans-serif'; g.save(); g.translate(128, let_ ? 74 : 128); g.scale(.92, .78); g.fillText(num, 0, 0); g.restore(); if (let_) { g.save(); g.translate(128, 194); g.scale(.92, .78); g.fillText(let_, 0, 0); g.restore(); }
        const tx = new T.CanvasTexture(c); tx.anisotropy = 8; const w = big ? 22 : 13, hh = big ? 44 : 26, p = at(T_(disp + (big ? 62 : 36) + hh / 2), 0), pl = new T.PlaneGeometry(w, hh).rotateX(-Math.PI / 2), dir = end ? -1 : 1, me = new T.Mesh(pl, mat(0xd8d8d2, 5, { map: tx, transparent: true, depthWrite: false })); me.rotation.y = -Math.atan2(dx * dir, -dz * dir); me.position.set(p[0], Y(...p) + .11, p[1]); me.renderOrder = 6; me.receiveShadow = true; this.group.add(me);
        const th = at(T_(disp), 0), crs = Math.atan2(dx * dir, -dz * dir), st = at(T_(0), 0); this.ends.push({ id: r.ap + ' ' + name, ap: r.ap, rwy: name, x: th[0], z: th[1], sx: st[0], sz: st[1], crs, len: L - disp, full: L, w: r.w, elev: Y(...th), big, off: s => at(T_(s), 0), at: (t, s) => at(T_(t + disp), s * dir) });
      }
    }
    for (const t of W.taxi) { const w = t[1] ? (t[0] ? 18 : 23) : 12; for (let i = 2; i + 3 < t.length; i += 2) { strip(geo.conc, t[i], t[i + 1], t[i + 2], t[i + 3], w, .045, 25); strip(geo.yellow, t[i], t[i + 1], t[i + 2], t[i + 3], .32, .1, 25); } for (let i = 4; i + 1 < t.length - 1; i += 2) { const g = new T.CircleGeometry(w / 2, 12).rotateX(-Math.PI / 2); g.translate(t[i], Y(t[i], t[i + 1]) + .045, t[i + 1]); geo.conc.push(g); } }
    for (const a of W.apron) { const pts = []; for (let i = 0; i < a.length; i += 2) pts.push(new T.Vector2(a[i], -a[i + 1])); const g = new T.ShapeGeometry(new T.Shape(pts)).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, Y(p.getX(i), p.getZ(i)) + .035); g.deleteAttribute('normal'); (geo.apron ||= []).push(g.index ? g : g); }
    for (const k in geo) geo[k].forEach(g => g.deleteAttribute('normal'));
    add(geo.apron || [], detail(mat(0x7d7b74, 1), '.35', '1.'), 1); add(geo.shoulder, detail(mat(0x615f59, 1.5), '.3'), 2); add(geo.conc, detail(mat(0x66645e, 2), '.3', '1.'), 3); add(geo.asphalt, detail(mat(0x5b5a57, 3), '.35'), 4); add(geo.rubber, mat(0x111111, 4, { transparent: true, opacity: .13, depthWrite: false }), 5); add(geo.white, mat(0xd8d8d2, 5), 6); add(geo.yellow, mat(0xc79a1e, 5), 6);
    // Pavement lookup
    for (const k in W.airports) { const a = W.airports[k], n = 1400, r = 6200, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true }), X = v => ((v - a.x) / r + .5) * n, Z = v => ((v - a.z) / r + .5) * n, s = n / r; g.lineCap = 'round'; const ln = (p, w) => { g.lineWidth = w * s; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(X(p[i]), Z(p[i + 1])); g.stroke(); }; W.taxi.forEach(t => ln(t.slice(2), (t[1] ? 23 : 12) + 6)); W.apron.forEach(p => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(X(p[i]), Z(p[i + 1])); g.fill(); }); g.lineCap = 'butt'; W.runways.forEach(q => { const e = 60; ln([q.a[0] - q.dx * e, q.a[1] - q.dz * e, q.b[0] + q.dx * e, q.b[1] + q.dz * e], q.w + 16); }); const d = g.getImageData(0, 0, n, n).data, o = new Uint8Array(n * n); for (let i = 0; i < o.length; i++) o[i] = d[i * 4 + 3] > 100 ? 1 : 0; this.paved.push({ x: a.x, z: a.z, r, n, d: o }); }
    // Terminals and hangars
    const ex = []; this.hits = new Map(); for (const e of W.ex) { const pts = [], h = e[0]; let y = 1e9, cx = 0, cz = 0; for (let i = 1; i < e.length; i += 2) { pts.push(new T.Vector2(e[i], -e[i + 1])); y = Math.min(y, Y(e[i], e[i + 1])); cx += e[i]; cz += e[i + 1]; } cx /= pts.length; cz /= pts.length; const g = new T.ExtrudeGeometry(new T.Shape(pts), { depth: h + 1, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y - 1, 0), n = g.attributes.position.count, col = new Float32Array(n * 3), k = .42 + hash(cx) * .3, nn = g.attributes.normal; for (let i = 0; i < n; i++) { const r = nn.getY(i) > .5; col.set(r ? [k * 1.1, k * 1.1, k * 1.08] : [k, k * .98, k * .94], i * 3); } g.setAttribute('color', new T.BufferAttribute(col, 3)); ex.push(g.index ? g.toNonIndexed() : g); this.addHit(cx, cz, 30, y + h); }
    const m = new T.Mesh(mergeGeometries(ex), this.buildingMat(false)); m.receiveShadow = true; m.matrixAutoUpdate = false; m.layers.enable(WIDE); this.group.add(m); this.exMesh = m;
  }
  addHit(x, z, r, top) { const k = Math.floor(x / 200) + '_' + Math.floor(z / 200); let a = this.hits.get(k); if (!a) this.hits.set(k, a = []); a.push([x, z, r, top]); }
  hit(p) { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const a = this.hits.get((Math.floor(p.x / 200) + i) + '_' + (Math.floor(p.z / 200) + j)); if (a) for (const b of a) if (p.y < b[3] && Math.abs(p.x - b[0]) < b[2] && Math.abs(p.z - b[1]) < b[2]) return true; } return false; }

  // ---- Buildings ----
  buildingMat(inst, house) {
    const m = new T.MeshLambertMaterial({ color: 0xffffff, vertexColors: !inst });
    m.onBeforeCompile = s => { Object.assign(s.uniforms, { uNight: this.u.uNight, uSnow: this.u.uSnow, uZen: this.u.uZen, uHor: this.u.uHor, uSunDir: this.u.uSunDir, uSunCol: this.u.uSunCol, tLit: this.u.tLit, uS: this.u.uS }, this.wide.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${inst ? 'attribute vec4 iA;attribute vec3 iB;' : ''}varying vec3 vP,vN,vC,vQ,vR;varying float vH;`)
        .replace('#include <beginnormal_vertex>', inst ? 'float cr=cos(iA.w),sr=sin(iA.w);vec3 nn=normalize(normal/iB.xzy);vec3 objectNormal=vec3(cr*nn.x-sr*nn.z,nn.y,sr*nn.x+cr*nn.z);vN=nn;' : 'vec3 objectNormal=normal;vN=normal;')
        .replace('#include <begin_vertex>', inst ? `vec3 q=position*iB.xzy;vP=vec3(abs(normal.x)>.5?q.z:q.x,position.y*iB.z,position.y);vec3 transformed=vec3(cr*q.x-sr*q.z,q.y,sr*q.x+cr*q.z)+iA.xyz;vQ=transformed;vR=vec3(cr*vN.x-sr*vN.z,vN.y,sr*vN.x+cr*vN.z);vH=fract(sin(dot(iA.xz,vec2(12.9,78.2)))*43758.5);vC=vec3(iB.z);` : 'vec3 transformed=position;vQ=position;vR=vN;vP=vec3(abs(normal.x)>.5?position.z:position.x,position.y,.5);vH=.4;vC=vec3(12.);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP,vN,vC,vQ,vR;varying float vH;uniform float uNight,uSnow;uniform vec3 uZen,uHor,uSunDir,uSunCol;uniform sampler2D tLit;uniform float uS;vec3 bG;float bW=0.;\n' + WIDE_GLSL)
        .replace('#include <color_fragment>', `#include <color_fragment>
float h1=vH,h2=fract(vH*37.7),h3=fract(vH*91.3);bG=vec3(0.);bool roof=vN.y>.3;
${house ? `vec3 wall=mix(vec3(.62,.58,.50),vec3(.74,.72,.68),h2)*mix(vec3(1),vec3(.95,.9,.78),h3);vec3 rf=h1<.45?vec3(.16,.15,.145):h1<.75?vec3(.26,.20,.16):h1<.88?vec3(.36,.17,.10):vec3(.33,.32,.31);diffuseColor.rgb=roof?rf*(.8+.4*h3):wall*.47;
vec2 w=vec2(vP.x/3.2,vP.y/2.9),f=fract(w);if(!roof){float win=step(.3,f.x)*step(f.x,.7)*step(.35,f.y)*step(f.y,.8);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05,.06,.07),win*.8);float r=fract(sin(dot(floor(w)+h1*91.,vec2(12.9,78.2)))*43758.5);bG=win*step(.55,r)*vec3(1.,.66,.32)*uNight*1.1;}`
        : `vec3 base=h2<.3?vec3(.50,.47,.42):h2<.55?vec3(.36,.36,.37):h2<.75?vec3(.58,.56,.52):h2<.9?vec3(.33,.25,.20):vec3(.20,.25,.30);${inst ? 'diffuseColor.rgb=roof?vec3(.36+.3*h3):base*.85;' : ''}
float glass=${inst ? 'step(.62,h3)*step(40.,vC.x)' : '0.'};vec2 w=vec2(vP.x/(2.2+h1*1.6),vP.y/3.6),f=fract(w);vec2 fw=fwidth(w);float lod=clamp(1.-max(fw.x,fw.y)*1.4,0.,1.);if(!roof){float win=mix(step(.2,f.x)*step(f.x,.8)*step(.3,f.y)*step(f.y,.82),step(.05,f.x)*step(.12,f.y),glass);float wa=mix(mix(.31,.83,glass),win,lod);diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.045,.055,.065),vec3(.05,.08,.10),glass),wa*.85);bW=wa*(.35+.65*glass);
float r=fract(sin(dot(floor(w)+h1*91.,vec2(12.9,78.2)))*43758.5);bG=mix(.022,win*step(.72,r),lod)*mix(vec3(1.,.72,.42),vec3(.8,.9,1.),h2)*uNight*1.3;}`}
if(roof)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.78,.84),uSnow*.85);`)
        .replace('#include <aomap_fragment>', 'vec2 li=texture2D(tLit,vQ.xz/uS+.5).rg;reflectedLight.directDiffuse*=li.r*wsh(vQ,normalize(vR)*1.6);reflectedLight.indirectDiffuse*=li.g*mix(.5,1.,smoothstep(0.,9.,vP.y));')
        .replace('#include <opaque_fragment>', `if(bW>0.){vec3 V=normalize(vQ-cameraPosition),R=reflect(V,normalize(vR));float F=.06+.94*pow(1.-abs(dot(V,vR)),4.);vec3 sk=mix(uHor,uZen,sqrt(clamp(R.y,0.,1.)))*(.75+.5*fract(sin(dot(floor(vP.xy/vec2(2.6,3.6)),vec2(12.9,78.2)))*43758.5));outgoingLight+=(sk*F*.9+uSunCol*pow(max(dot(R,uSunDir),0.),350.)*2.)*bW;}outgoingLight+=bG;
#include <opaque_fragment>`); };
    m.customProgramCacheKey = () => 'bld' + inst + house; return m;
  }
  instGeo(base, A_, B_, n) { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', base.attributes.position); g.setAttribute('normal', base.attributes.normal); if (base.index) g.setIndex(base.index); g.setAttribute('iA', new T.InstancedBufferAttribute(A_, 4)); g.setAttribute('iB', new T.InstancedBufferAttribute(B_, 3)); g.instanceCount = n; return g; }
  async buildBig() {
    const box = new T.BoxGeometry(1, 1, 1).translate(0, .5, 0); { const ix = []; const s = box.index.array; for (let i = 0; i < 36; i += 6) if (i !== 18) ix.push(...s.slice(i, i + 6)); box.setIndex(ix); } this.box = box;
    const v = await unpack(this.A + 'bld/big.png'), n = v.byteLength / 12, S = this.S, by = new Map(); for (let i = 0; i < n; i++) { const o = i * 12, x = v.getUint16(o, true) / 65535 * S - S / 2, z = v.getUint16(o + 2, true) / 65535 * S - S / 2, k = Math.floor(x / 7000) + '_' + Math.floor(z / 7000); let a = by.get(k); if (!a) by.set(k, a = []); a.push([x, z, v.getUint16(o + 4, true) / 10, v.getUint16(o + 6, true) / 10, v.getUint16(o + 8, true) / 65535 * Math.PI, v.getUint16(o + 10, true) / 10]); }
    const mat = this.buildingMat(true, false); this.big = []; for (const a of by.values()) { const N = a.length, IA = new Float32Array(N * 4), IB = new Float32Array(N * 3); let cx = 0, cz = 0; a.forEach(([x, z, w, l, r, h], i) => { const y = this.height(x, z) - 3; IA.set([x, y, z, r], i * 4); IB.set([w, l, h + 3], i * 3); cx += x / N; cz += z / N; this.addHit(x, z, Math.min(w, l) * .4, y + h + 3); }); const g = this.instGeo(box, IA, IB, N); g.boundingSphere = new T.Sphere(new T.Vector3(cx, 100, cz), 5600); const m = new T.Mesh(g, mat); m.matrixAutoUpdate = false; m.receiveShadow = false; m.layers.enable(WIDE); this.group.add(m); this.big.push(m); }
  }
  async houseRow(i, j) { const R = this.rows ||= {}, v = await (R[j] ||= unpack(this.A + `bld/r${j}.png`)); let o = 64; for (let k = 0; k < i; k++) o += v.getUint32(k * 4, true) * 8; return new DataView(v.buffer, v.byteOffset + o, v.getUint32(i * 4, true) * 8); }
  updateCells(p) {
    const cs = this.S / 16, R = this.q.houses, low = p.y - this.height(p.x, p.z) < 4500; for (const m of this.big) { const c = m.geometry.boundingSphere.center; m.visible = Math.hypot(c.x - p.x, c.z - p.z) < 48000 && p.y < 14000; }
    if (!this.houseMat) { this.houseMat = this.buildingMat(true, true); const P = [[-.5, 0, -.5], [.5, 0, -.5], [.5, 0, .5], [-.5, 0, .5], [-.5, .66, -.5], [.5, .66, -.5], [.5, .66, .5], [-.5, .66, .5], [0, 1, -.5], [0, 1, .5]], F = [[0, 4, 5], [0, 5, 1], [4, 8, 5], [2, 6, 7], [2, 7, 3], [6, 9, 7], [1, 5, 6], [1, 6, 2], [3, 7, 4], [3, 4, 0], [4, 7, 9], [4, 9, 8], [5, 8, 9], [5, 9, 6]], v = []; F.forEach(f => f.forEach(i => v.push(...P[i]))); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); this.houseGeo = g; }
    for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) { const k = i + '_' + j; if (!this.cellSet.has(k)) continue; const cx = (i + .5) * cs - this.S / 2, cz = (j + .5) * cs - this.S / 2, d = Math.hypot(Math.max(0, Math.abs(p.x - cx) - cs / 2), Math.max(0, Math.abs(p.z - cz) - cs / 2)); let c = this.cells.get(k);
      if (d < R && low && R) { if (!c) { this.cells.set(k, c = { state: 0 }); this.houseRow(i, j).then(v => { c.v = v; c.state = 1; }, () => { c.state = 9; }); }
        if (c.state === 1 && !this.didCell) { this.didCell = 1; const v = c.v, n = v.byteLength / 8, IA = new Float32Array(n * 4), IB = new Float32Array(n * 3), x0 = i * cs - this.S / 2, z0 = j * cs - this.S / 2; for (let q = 0; q < n; q++) { const o = q * 8, x = x0 + v.getUint16(o, true) / 65535 * cs, z = z0 + v.getUint16(o + 2, true) / 65535 * cs; let w = v.getUint8(o + 4) / 2, l = v.getUint8(o + 5) / 2, r = v.getUint8(o + 6) / 256 * Math.PI; if (w > l) { [w, l] = [l, w]; r += Math.PI / 2; } const h = v.getUint8(o + 7) / 4; IA.set([x, this.height(x, z) - 1.5, z, r], q * 4); IB.set([w, l, h * 1.15 + 1.5], q * 3); } const g = this.instGeo(this.houseGeo, IA, IB, n); g.boundingSphere = new T.Sphere(new T.Vector3(cx, 150, cz), cs * .75); c.n = n; c.m = new T.Mesh(g, this.houseMat); c.m.matrixAutoUpdate = false; c.m.layers.enable(WIDE); this.group.add(c.m); c.v = null; c.state = 2; }
        if (c.m) { c.m.visible = true; c.m.geometry.instanceCount = Math.floor(c.n * clamp(1.15 - d / R, .08, 1) * this.q.houseFrac); } }
      else if (c?.m) { c.m.visible = false; if (d > R + 9000) { this.group.remove(c.m); c.m.geometry.dispose(); this.cells.delete(k); } } }
    this.didCell = 0;
  }

  // ---- Trees ----
  initTrees() {
    // Trees are built from cards of leaves or needles. Normals point out from the crown, so that light wraps around it.
    const build = cards => { const P = [], N = [], U = [], C = [], I = []; for (const { p, uv, n, c } of cards) { const k = P.length / 3; p.forEach((v, i) => { P.push(...v); N.push(...n[i]); U.push(...uv[i]); C.push(...c[i]); }); I.push(k, k + 1, k + 2, k, k + 2, k + 3); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I); return g; };
    const unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }, low = this.q.low, trunk = (w, h, c) => [0, 1].map(k => { const d = k ? [0, 0, w] : [w, 0, 0], q = [0, -.05, 0]; return { p: [[-d[0], q[1], -d[2]], [d[0], q[1], d[2]], [d[0] * .6, h, d[2] * .6], [-d[0] * .6, h, -d[2] * .6]], uv: [[-9, 0], [-9, 0], [-9, 0], [-9, 0]], n: [[0, .3, 1], [1, .3, 0], [1, .3, 0], [0, .3, 1]], c: [c, c, c, c] }; });
    const oakCards = [], nO = low ? 12 : 20; for (let i = 0; i < nO; i++) { // a round crown: cards spread evenly over a sphere, each facing outward with some tilt
      const y = 1 - (i + .5) / nO * 1.62, r = Math.sqrt(1 - y * y), a = i * 2.39996, d = [Math.cos(a) * r, y, Math.sin(a) * r], L = [[0, .62, 0, .25], [.17, .47, .08, .2], [-.13, .45, .15, .21], [-.05, .50, -.18, .2]][i % 4], c = [L[0] + d[0] * L[3], L[1] + d[1] * L[3] * .95, L[2] + d[2] * L[3]], f = unit([d[0] + (hash(i) - .5) * .9, d[1] + (hash(i + 9) - .5) * .7, d[2] + (hash(i + 5) - .5) * .9]), u = unit([f[2], 0, -f[0]]), v = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]], s = .17 + hash(i + 3) * .08;
      const p = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => [0, 1, 2].map(k => c[k] + (u[k] * x + v[k] * z) * s)); oakCards.push({ p, uv: [[0, 0], [1, 0], [1, 1], [0, 1]], n: p.map(q => unit([(q[0] - L[0]) * 1.3 + q[0] * .5, q[1] - L[1] + .08, (q[2] - L[2]) * 1.3 + q[2] * .5])), c: p.map(q => { const k = .42 + .95 * clamp((q[1] - .25) / .6, 0, 1); return [.080 * k, .104 * k, .040 * k]; }) }); }
    const conCards = [], tiers = low ? 4 : 6, seg = low ? 4 : 5; for (let t = 0; t < tiers; t++) for (let i = 0; i < seg; i++) { const y1 = .30 + .72 * (t + 1) / tiers, r = .27 * (1 - t / tiers * .82), y0 = y1 - .30 * (1 - t / tiers * .35), a = (i + t * .5) / seg * 6.2832, b = (i + 1 + t * .5) / seg * 6.2832, A = [Math.cos(a), Math.sin(a)], B = [Math.cos(b), Math.sin(b)], in_ = .12;
      const p = [[A[0] * r, y0, A[1] * r], [B[0] * r, y0, B[1] * r], [B[0] * r * in_, y1, B[1] * r * in_], [A[0] * r * in_, y1, A[1] * r * in_]], k = .62 + .5 * t / tiers; conCards.push({ p, uv: [[i / seg, 1], [(i + 1) / seg, 1], [(i + 1) / seg, 0], [i / seg, 0]], n: p.map(q => unit([q[0], .12 + q[1] * .12, q[2]])), c: [k * 1.25, k * 1.25, k * .5, k * .5].map(m => [.048 * m, .080 * m, .038 * m]) }); }
    this.treeGeo = [build([...conCards, ...trunk(.018, .4, [.06, .045, .03])]), build([...oakCards, ...trunk(.03, .5, [.075, .06, .042])])];
    this.treeMat = [1, 0].map(kind => { const m = new T.MeshLambertMaterial({ vertexColors: true, map: (World.leaf ||= {})[kind] ||= leafTexture(kind), alphaTest: .4, side: T.DoubleSide });
      m.onBeforeCompile = s => { Object.assign(s.uniforms, { uSunDir: this.u.uSunDir, uSnow: this.u.uSnow, tLit: this.u.tLit, uS: this.u.uS, uTime: this.u.uTime, uWind: this.u.uWind }, this.wide.u);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vT;varying float vHt;uniform float uTime,uWind;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHt=position.y;vT=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;transformed.x+=sin(uTime*1.3+vT.x*.06+vT.z*.05)*.0011*uWind*position.y*position.y;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vT;varying float vHt;uniform vec3 uSunDir;uniform sampler2D tLit;uniform float uS,uSnow;\n' + WIDE_GLSL)
          .replace('#include <map_fragment>', '{vec4 t=vMapUv.x<-1.?vec4(.6,.6,.6,1.):texture2D(map,vMapUv);t.a*=1.+.35*max(0.,log2(max(length(dFdx(vMapUv)),length(dFdy(vMapUv)))*256.));diffuseColor*=vec4(t.rgb*1.7,t.a);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.66,.72),uSnow*smoothstep(.0,.8,normalize(vNormal).y*.5+vHt*.6)*.72);}')
          .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;')
          .replace('#include <aomap_fragment>', 'vec2 li=texture2D(tLit,vT.xz/uS+.5).rg;float ws=li.r*wsh(vT+uSunDir*1.5,vec3(0.,1.,0.));vec3 VV=normalize(vT-cameraPosition);reflectedLight.directDiffuse*=ws*.92;reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.,1.05,.5)*directLight.color*pow(max(dot(VV,uSunDir),0.),3.)*.22*ws;reflectedLight.indirectDiffuse*=li.g*mix(.55,1.1,smoothstep(.1,.9,vHt));'); };
      m.customProgramCacheKey = () => 'tree'; return m; }); this.patches = new Map();
  }
  updateTrees(p) {
    const s = 420, R = this.q.trees; if (!R) return; const lo = p.y - this.height(p.x, p.z) < 2200, ci = Math.floor(p.x / s), cj = Math.floor(p.z / s), n = Math.ceil(R / s); let made = 0;
    if (lo) for (let r = 0; r <= n; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const k = (ci + i) + '_' + (cj + j); if (this.patches.has(k)) continue; if (made++ > (this.warm ? 999 : 2)) break; this.patches.set(k, this.makePatch(ci + i, cj + j, s)); }
    for (const [k, c] of this.patches) { const d = Math.max(Math.abs(c.i - ci), Math.abs(c.j - cj)); if (d > n + 2) { c.m.forEach(m => { this.group.remove(m); m.dispose(); }); this.patches.delete(k); } else c.m.forEach(m => { m.visible = lo && d <= n; m.count = Math.floor(m.userData.n * clamp(1.6 - 1.3 * d / n, .2, 1)); }); }
  }
  makePatch(i, j, s) {
    const lists = [[], []], x0 = i * s, z0 = j * s, st = 14, o = new T.Object3D(); if (Math.abs(x0) < this.S / 2 - s && Math.abs(z0) < this.S / 2 - s) for (let a = 0; a < s; a += st) for (let b = 0; b < s; b += st) { const h1 = hash(x0 + a * 1.31 + (z0 + b) * 7.7), h2 = hash(h1 * 999 + 1), h3 = hash(h2 * 777 + 3), x = x0 + a + h1 * st, z = z0 + b + h2 * st, g = this.maskAt(x, z, 1), u = this.maskAt(x, z, 2); if (h3 > g * .85 + u * .06 || (u > .5 && h3 > .13) || this.maskAt(x, z, 0) > .3 || this.surface(x, z) === 'runway') continue; const con = g > .6 && this.height(x, z) > 90 && (x < 22000 || this.map.isles), sz = con ? 14 + h1 * 16 : 7 + h2 * 8; o.position.set(x, this.height(x, z) - .4, z); o.rotation.y = h1 * 6.3; o.scale.set(sz * (.9 + h2 * .4), sz, sz * (.9 + h1 * .4)); o.updateMatrix(); lists[con ? 0 : 1].push([h3, o.matrix.clone(), .75 + h1 * .6]); }
    const m = []; lists.forEach((l, t) => { if (!l.length) return; const me = new T.InstancedMesh(this.treeGeo[t], this.treeMat[t], l.length), c = new T.Color(); l.forEach(([, M, k], q) => { me.setMatrixAt(q, M); me.setColorAt(q, c.setRGB(k, k, k * .95)); }); me.userData.n = l.length; me.computeBoundingSphere(); me.matrixAutoUpdate = false; me.layers.enable(WIDE); this.group.add(me); m.push(me); }); return { i, j, m };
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
    for (const e of this.ends) { const Y = (x, z) => this.height(x, z) + .5, half = e.w / 2 + 1.5; for (let k = -half; k <= half + .1; k += e.big ? 3 : 4) { let p = e.at(-1, k); add(p[0], Y(...p), p[1], G, 1.1); p = e.at(e.len + 1, k); add(p[0], Y(...p), p[1], R, .8); }
      if (e.crs > 0 || !this.ends.some(q => q !== e && q.crs > 0 && Math.hypot(q.x - e.x, q.z - e.z) < e.full + 900 && q.ap === e.ap && Math.abs(Math.abs(q.crs - e.crs) - Math.PI) < .02 && Math.abs(q.sx + q.x - e.x - e.sx) < 1)) for (let t = 0; t <= e.len; t += 60) for (const s of [-half, half]) { const p = e.at(t, s); add(p[0], Y(...p), p[1], W, .7); }
      if (e.big) { for (let t = 15; t < e.len; t += 15) { const p = e.at(t, .5); add(p[0], this.height(...p) + .1, p[1], e.len - t < 300 ? R : W, .32); } for (let t = 30; t < 900; t += 30) for (const s of [-12, -10.5, -9, 9, 10.5, 12]) { const p = e.at(t, s); add(p[0], this.height(...p) + .1, p[1], W, .35); }
        for (let t = 30; t <= 720; t += 30) { const y = e.elev + 1 + t * .008; for (const s of t === 300 ? [-14, -11, -8, -5, -2, 0, 2, 5, 8, 11, 14] : [-2, -1, 0, 1, 2]) { const p = e.at(-t, s); add(p[0], Math.max(y, this.height(...p) + .6), p[1], W, 1.25); } if (t < 300) for (const s of [-13, -11.5, -10, 10, 11.5, 13]) { const p = e.at(-t, s); add(p[0], Math.max(y, this.height(...p) + .6), p[1], R, 1); } } }
      for (let k = 0; k < 4; k++) { const p = e.at(e.big ? 330 : 230, -(e.w / 2 + 15 + (3 - k) * 9)); this.papi.push({ e, i: P.length / 3, a: [2.5, 2.84, 3.17, 3.5][k], x: p[0], y: Y(...p) + .4, z: p[1] }); add(p[0], Y(...p) + .4, p[1], W, 1.8); } }
    for (const t of this.data.taxi) if (t[1]) for (let i = 2; i + 3 < t.length; i += 2) { const dx = t[i + 2] - t[i], dz = t[i + 3] - t[i + 1], l = Math.hypot(dx, dz); for (let q = 20; q < l; q += 45) for (const s of [-12.5, 12.5]) { const x = t[i] + dx * q / l - dz / l * s, z = t[i + 1] + dz * q / l + dx / l * s; if (!this.ends.some(e => { const u = (x - e.x) * Math.sin(e.crs) - (z - e.z) * Math.cos(e.crs), v = (x - e.x) * Math.cos(e.crs) + (z - e.z) * Math.sin(e.crs); return u > 0 && u < e.len && Math.abs(v) < e.w / 2 + 4; })) add(x, this.height(x, z) + .4, z, B, .42); } }
    for (const b of this.beacons) add(...b, R, 2);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setAttribute('size', new T.Float32BufferAttribute(Z, 1));
    this.lightU = { uInt: { value: 1 }, uH: { value: 800 }, uFar: { value: 30000 }, uDay: { value: 1 } }; this.lightMat = new T.ShaderMaterial({ uniforms: this.lightU, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
      vertexShader: `attribute vec3 color;attribute float size;varying vec3 vC;uniform float uH,uInt,uFar;void main(){vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_Position.z-=.0006*gl_Position.w;float d=-m.z;float dy=smoothstep(.9,.2,uInt);float px=size*mix(1.1,.34,dy)*uH/d;gl_PointSize=clamp(px,mix(2.2,1.5,dy),26.);float f=min(1.,px/2.2);vC=color*size*uInt*max(f,.16*min(1.,9000./d))*exp(-d/uFar);}`,
      fragmentShader: `varying vec3 vC;void main(){float r=length(gl_PointCoord-.5)*2.;float a=exp(-r*r*3.5)-.03;if(a<=0.)discard;gl_FragColor=vec4(vC*a*2.4,0.);}` });
    this.lights = new T.Points(g, this.lightMat); this.lights.frustumCulled = false; this.lights.renderOrder = 20; this.group.add(this.lights);
  }
  updateLights(cam) { const c = this.lights.geometry.attributes.color, p = cam.position; let ch = false; for (const l of this.papi) { const d = Math.hypot(p.x - l.x, p.z - l.z); if (d > 16000) continue; const a = Math.atan2(p.y - l.y, d) * 57.2958, k = clamp((a - l.a) * 14 + .5, 0, 1); if (l.k !== k) { l.k = k; c.setXYZ(l.i, 1, .06 + .84 * k, .03 + .75 * k); ch = true; } } if (ch) c.needsUpdate = true; }
}
