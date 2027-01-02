// Ground materials, baked terrain light, wide shadows and grass. The methods follow FRACTURE's renderer:
// materials painted once by the graphics chip, light worked out ahead of time, and far shadows redrawn only now and then.
import * as T from 'three';
import { CSHADE } from './clouds.js';

const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const cam0 = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
function draw(r, mat, target, layer = 0) {
  const s = new T.Scene(), m = new T.Mesh(new T.PlaneGeometry(2, 2), mat); m.frustumCulled = false; s.add(m);
  const auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; r.setRenderTarget(target, layer); r.render(s, cam0); r.setRenderTarget(null); r.shadowMap.autoUpdate = auto; m.geometry.dispose();
}

// ---- Surfaces: grass, meadow, forest, rock, sand, paving ----
// Each layer holds the slope of the surface (r, g), how light it is (b) and its height (a).
export function makeSurfaces(r, size = 512) {
  const t = new T.WebGLArrayRenderTarget(size, size, 6, { depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping });
  t.texture.anisotropy = 4;
  const m = new T.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms: { uL: { value: 0 }, uS: { value: size } }, fragmentShader: `varying vec2 vUv;uniform int uL;uniform float uS;
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p,float n){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 a=mod(i,n),b=mod(i+1.,n);return mix(mix(h2(a),h2(vec2(b.x,a.y)),f.x),mix(h2(vec2(a.x,b.y)),h2(b),f.x),f.y);}
float fb(vec2 u,float n){float s=0.,a=.5;for(int k=0;k<5;k++){s+=a*vn(u*n+float(k)*17.,n);n*=2.;a*=.5;}return s;}
vec3 cell(vec2 u,float n){vec2 p=u*n,i=floor(p);float a=9.,b=9.,id=0.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 c=i+vec2(x,y),m=mod(c,n);vec2 o=c+.15+.7*vec2(h2(m+3.1),h2(m+9.7))-p;float d=dot(o,o);if(d<a){b=a;a=d;id=h2(m+5.);}else if(d<b)b=d;}return vec3(sqrt(a),sqrt(b),id);}
float H(vec2 u){
 if(uL==0){float a=fb(u,8.),b=vn(vec2(u.x*96.,u.y*48.),96.)*.5+vn(u*160.,160.)*.5;return a*.55+b*.45;}
 if(uL==1){float a=fb(u,6.),b=vn(vec2(u.x*40.,u.y*120.),120.)*.6+vn(u*144.,144.)*.4;vec3 c=cell(u,14.);return a*.45+b*.35+.2*smoothstep(.45,.1,c.x)*step(.55,c.z);}
 if(uL==2){vec3 c=cell(u+.02*vec2(vn(u*24.,24.),vn(u*24.+7.,24.)),13.),d=cell(u,29.);return max((1.-c.x*1.05)*(.6+.4*c.z),(1.-d.x)*.62)*.85+fb(u,32.)*.18;}
 if(uL==3){vec2 w=u+.05*vec2(fb(u,5.),fb(u+.5,5.));vec3 c=cell(w,6.),d=cell(w,17.);float s=abs(vn(vec2(w.x*4.,w.y*22.),44.)-.5)*2.;return (c.y-c.x)*.35+(d.y-d.x)*.2+s*.2+fb(u,9.)*.42;}
 if(uL==4){float w=sin((u.y*14.+fb(u,4.)*1.6)*6.28318);return .4+.11*w+fb(u,10.)*.3+vn(u*190.,190.)*.12;}
 return .5+(fb(u,16.)-.5)*.35+(vn(u*200.,200.)-.5)*.35;}
void main(){float e=1./uS,h=H(vUv),x=H(vUv+vec2(e,0.)),y=H(vUv+vec2(0.,e));float k=uL==3?9.:uL==2?7.:5.;vec2 n=clamp(vec2(h-x,h-y)*k,-1.,1.);float l=uL==2?.18+h*.75:uL==3?.12+h*.85:h;gl_FragColor=vec4(n*.5+.5,clamp(l,0.,1.),h);}` });
  for (let i = 0; i < 6; i++) { m.uniforms.uL.value = i; m.uniformsNeedUpdate = true; draw(r, m, t, i); } m.dispose(); return t;
}

// ---- Terrain light: slopes of the whole map, the shadows that mountains cast, and light lost in valleys ----
export class TerrainLight {
  constructor(r, h, n, S) {
    this.r = r; this.h = new T.DataTexture(h, n, n, T.RedFormat, T.FloatType); this.h.needsUpdate = true;
    const rt = (w, f) => { const t = new T.WebGLRenderTarget(w, w, { depthBuffer: false, format: f, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }); t.texture.anisotropy = 4; return t; };
    this.nor = rt(2048, T.RGFormat); this.lit = rt(1024, T.RGFormat);
    const u = this.u = { tH: { value: this.h }, uN: { value: n }, uS: { value: S }, uSun: { value: new T.Vector3(0, 1, 0) } }, HEAD = `varying vec2 vUv;uniform highp sampler2D tH;uniform float uN,uS;uniform vec3 uSun;
float H(vec2 u){vec2 p=clamp(u,0.,1.)*(uN-1.),f=fract(p);ivec2 i=ivec2(p),m=ivec2(int(uN)-1);return mix(mix(texelFetch(tH,i,0).r,texelFetch(tH,min(i+ivec2(1,0),m),0).r,f.x),mix(texelFetch(tH,min(i+ivec2(0,1),m),0).r,texelFetch(tH,min(i+1,m),0).r,f.x),f.y);}`;
    const nm = new T.ShaderMaterial({ depthTest: false, vertexShader: VS, uniforms: u, fragmentShader: HEAD + 'void main(){float e=1./(uN-1.);vec3 n=normalize(vec3(H(vUv-vec2(e,0.))-H(vUv+vec2(e,0.)),2.*e*uS,H(vUv-vec2(0.,e))-H(vUv+vec2(0.,e))));gl_FragColor=vec4(n.xz*.5+.5,0.,1.);}' });
    draw(r, nm, this.nor); nm.dispose();
    this.mat = new T.ShaderMaterial({ depthTest: false, vertexShader: VS, uniforms: u, fragmentShader: HEAD + `void main(){float h=H(vUv)+2.;vec2 d=normalize(uSun.xz+1e-4);float el=max(uSun.y,.015)/max(length(uSun.xz),.05),t=45.,v=1.;
for(int i=0;i<44;i++){float q=h+t*el-H(vUv+d*t/uS);v=min(v,.5+q/(t*.035+8.));t*=1.13;}
float a=0.;for(int k=0;k<8;k++){float g=float(k)*.7854+.3;vec2 w=vec2(cos(g),sin(g));float m=0.;for(int i=0;i<5;i++){float s=60.*pow(2.1,float(i));m=max(m,(H(vUv+w*s/uS)-h)/s);}a+=m/sqrt(1.+m*m);}
gl_FragColor=vec4(clamp(v,0.,1.),clamp(1.-a/8.*1.25,0.,1.),0.,1.);}` }); this.sun = new T.Vector3(9, 9, 9); this.t = 0;
  }
  update(sun) { const now = performance.now(); if (this.sun.distanceTo(sun) < .004 || now - this.t < 160) return; this.t = now; this.sun.copy(sun); this.u.uSun.value.copy(sun); draw(this.r, this.mat, this.lit); }
  dispose() { this.h.dispose(); this.nor.dispose(); this.lit.dispose(); this.mat.dispose(); }
}

// ---- One wide shadow map for trees and buildings. It is redrawn only as the camera moves on. ----
export const WIDE = 1;            // the layer of everything that casts into it
export class WideShadow {
  constructor(r, scene, size) {
    this.r = r; this.scene = scene; this.R = 760; this.n = 0;
    this.cam = new T.OrthographicCamera(-this.R, this.R, this.R, -this.R, 10, 6000); this.cam.layers.set(WIDE); this.at = new T.Vector3(1e9, 0, 0); this.sun = new T.Vector3();
    this.u = { tWS: { value: null }, uWM: { value: new T.Matrix4() }, uWK: { value: new T.Vector3() }, tCS: { value: null }, uCS: { value: new T.Vector4() }, uCSun: { value: new T.Vector3(0, 1, 0) }, uLS: { value: 1 } }; this.resize(size); this.c = new T.Vector3(); this.v = new T.Vector3();
  }
  resize(size) {
    if (this.maps?.[0].width === size) return; this.dispose();
    this.maps = [0, 1].map(() => { const d = new T.DepthTexture(size, size, T.UnsignedIntType); d.compareFunction = T.LessEqualCompare; d.minFilter = d.magFilter = T.LinearFilter; return new T.WebGLRenderTarget(size, size, { depthTexture: d, generateMipmaps: false }); });
    for (const m of this.maps) { this.r.setRenderTarget(m); this.r.clear(); } this.r.setRenderTarget(null);
    this.at.x = 1e9; this.u.tWS.value = this.maps[1].depthTexture; this.u.uWK.value.set(0, 1 / size, 2 * this.R / size);
  }
  update(cam, sun, height, warm) {
    this.n++; const p = cam.position, on = sun.y > .03 && p.y - height < 1500; if (!on) { this.u.uWK.value.x = 0; this.at.x = 1e9; return; }
    const c = this.c; cam.getWorldDirection(this.v); this.v.y = 0; c.set(p.x, height, p.z).addScaledVector(this.v, this.R * .55); const moved = c.distanceTo(this.at);
    if (!warm && (this.n - this.last < 8 || moved < 60 && this.sun.distanceTo(sun) < .003 && this.n - this.last < 240)) return; this.last = this.n; this.at.copy(c); this.sun.copy(sun);
    const [back, front] = this.maps, s = this.cam; s.position.copy(c).addScaledVector(sun, 3000); s.up.set(0, 1, 0); s.lookAt(c); s.updateMatrixWorld();
    const r = this.r, auto = r.shadowMap.autoUpdate, bg = this.scene.background; r.shadowMap.autoUpdate = false; r.setRenderTarget(back); r.clear(); r.render(this.scene, s); r.setRenderTarget(null); r.shadowMap.autoUpdate = auto; this.scene.background = bg;
    this.maps = [front, back]; this.u.tWS.value = back.depthTexture; this.u.uWM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(s.projectionMatrix).multiply(s.matrixWorldInverse); this.u.uWK.value.x = 1;
  }
  dispose() { this.maps?.forEach(m => { m.depthTexture.dispose(); m.dispose(); }); }
}
// wsh: how much sun reaches a point past trees, buildings and clouds. n is the surface normal in world space.
// The lamp that stands for the sun is dimmed by the cloud over the aircraft (uLS), so that is taken out again for the ground.
export const WIDE_GLSL = CSHADE + `uniform vec3 uCSun;uniform float uLS;float wcs(vec3 p){return cshade(p,uCSun);}
uniform highp sampler2DShadow tWS;uniform mat4 uWM;uniform vec3 uWK;
float wsh0(vec3 p,vec3 n){if(uWK.x<.5)return 1.;vec4 q=uWM*vec4(p+n*uWK.z*1.6,1.);vec2 e=abs(q.xy-.5);float f=max(e.x,e.y);if(f>.495)return 1.;float a=6.2832*fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));vec2 o=vec2(cos(a),sin(a))*uWK.y*1.1;float z=q.z-.0004,s=texture(tWS,vec3(q.xy+o,z))+texture(tWS,vec3(q.xy-o,z));
#ifdef LOW
s*=2.;
#else
s+=texture(tWS,vec3(q.xy+vec2(-o.y,o.x),z))+texture(tWS,vec3(q.xy+vec2(o.y,-o.x),z));
#endif
return mix(s*.25,1.,smoothstep(.42,.495,f));}
float wsh(vec3 p,vec3 n){return wsh0(p,n)*wcs(p)*uLS;}`;

// ---- Leaves: textures for the cards that trees are built from ----
export function leafTexture(kind) {
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); let s = [31, 77, 45, 91][kind]; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  if (kind === 2) { // a palm frond: u across, v from the trunk to the tip
    for (let i = 0; i < 64; i++) { const y = (i + .5) / 64 * n, t = i / 64, L = n * .47 * Math.pow(Math.sin(Math.PI * (.10 + .86 * t)), .7); for (const q of [-1, 1]) { const v = 95 + R() * 120; g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 2.6; g.beginPath(); g.moveTo(n / 2, y); g.lineTo(n / 2 + q * L * (.85 + R() * .2), y + 16 + R() * 10); g.stroke(); } } g.strokeStyle = 'rgb(185,185,170)'; g.lineWidth = 6; g.beginPath(); g.moveTo(n / 2, 0); g.lineTo(n / 2, n); g.stroke();
  } else if (kind === 3) { // a whole bare tree: pale trunk, dark twigs
    const grow = (x, y, a, l, w, d) => { const X = x + Math.sin(a) * l, Y = y - Math.cos(a) * l, v = d > 4 ? 215 : 90 + d * 16 + R() * 40; g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke(); if (!d) return; const m = d > 4 ? 3 : 2 + (R() < .55); for (let i = 0; i < m; i++) grow(x + (X - x) * (.55 + .45 * R()), y + (Y - y) * (.55 + .45 * R()), a * .75 + (R() - .5) * 1.5, l * (.62 + R() * .18), Math.max(1.5, w * .62), d - 1); if (d > 3) grow(X, Y, a * .5 + (R() - .5) * .25, l * .82, w * .75, d - 1); };
    grow(n / 2, n, 0, n * .24, 8, 6);
  } else if (kind) { // needles: branches that reach out from the trunk, u across the branch ring and v from the trunk to the tips
    for (let i = 0; i < 26; i++) { const x = (i + R()) / 26 * n, L = n * (.72 + R() * .28); for (let k = 0; k < 74; k++) { const t = k / 74, y = t * L, w = (1 - t * .8) * 19; for (const q of [-1, 1]) { const v = 105 + R() * 120; g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 2.1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + q * w * (.6 + R() * .5), y + 9 + R() * 9); g.stroke(); } } }
  } else for (let i = 0; i < 820; i++) { const a = R() * 6.283, d = Math.pow(R(), .62) * n * (.34 + .11 * Math.sin(a * 5 + 1) * Math.sin(a * 3) + .06 * R()), x = n / 2 + Math.cos(a) * d, y = n / 2 + Math.sin(a) * d, v = 62 + R() * 118 + (1 - y / n) * 70; g.fillStyle = `rgb(${v},${v},${v * .94})`; g.beginPath(); g.ellipse(x, y, 3 + R() * 4.2, 1.8 + R() * 2.4, R() * 6.283, 0, 7); g.fill(); }
  // Fill the colour of empty texels, so that edges do not darken in the distance
  const im = g.getImageData(0, 0, n, n), d = im.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 128) { d[i] = d[i + 1] = d[i + 2] = 150; d[i + 3] = 0; } else d[i + 3] = 255;
  const t = new T.DataTexture(new Uint8Array(d.buffer.slice(0)), n, n); t.colorSpace = T.NoColorSpace; t.wrapS = T.RepeatWrapping; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// ---- Blades of grass around the camera, for take-off, landing and low flying ----
export class Grass {
  constructor(group, u, tl, S, n) {
    this.side = Math.round(Math.sqrt(n)); const N = this.side * this.side, g = this.g = new T.InstancedBufferGeometry(), P = [], I = [];
    for (let b = 0; b < 5; b++) { const k = P.length / 3; P.push(b, -1, 0, b, 1, 0, b, 0, 1); I.push(k, k + 1, k + 2); }
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); const id = new Float32Array(N * 2); for (let i = 0; i < N; i++) { id[i * 2] = i % this.side; id[i * 2 + 1] = i / this.side | 0; } g.setAttribute('iA', new T.InstancedBufferAttribute(id, 2)); g.instanceCount = N;
    this.u = { ...u, tH: { value: tl.h }, uN: { value: tl.u.uN.value }, uGS: { value: S }, uSide: { value: this.side }, uStep: { value: .72 }, tPave: { value: null }, uPave: { value: new T.Vector3(0, 0, 1) }, uCamP: { value: new T.Vector3() }, tMap: { value: null }, uAmb: { value: new T.Color() }, uSunL: { value: new T.Color() } };
    this.mat = new T.ShaderMaterial({ uniforms: this.u, side: T.DoubleSide, vertexShader: `attribute vec2 iA;uniform highp sampler2D tH;uniform sampler2D tPave,uMask,tMap;uniform float uN,uGS,uSide,uStep,uTime,uWind,uSnow;uniform vec3 uPave,uCamP;varying vec3 vC,vW;varying float vT;
float H(vec2 u){vec2 p=clamp(u,0.,1.)*(uN-1.),f=fract(p);ivec2 i=ivec2(p);return mix(mix(texelFetch(tH,i,0).r,texelFetch(tH,i+ivec2(1,0),0).r,f.x),mix(texelFetch(tH,i+ivec2(0,1),0).r,texelFetch(tH,i+1,0).r,f.x),f.y);}
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){vec2 c=floor(uCamP.xz/uStep-uSide*.5);vec2 k=c+mod(iA-c,uSide);float r=h2(k),r2=h2(k+41.);vec2 w=(k+vec2(r,r2))*uStep,g=w/uGS+.5;float R=uSide*uStep*.5,d=distance(w,uCamP.xz)/R;
vec2 pv=(w-uPave.xy)/uPave.z+.5;float ok=step(d,.97)*step(r2,1.15-d*.75);if(all(greaterThan(pv,vec2(0.)))&&all(lessThan(pv,vec2(1.))))ok*=step(textureLod(tPave,pv,0.).r,.02);vec3 mk=textureLod(uMask,g,0.).rgb;ok*=step(mk.r,.35)*step(mk.b,.7);if(ok<.5){gl_Position=vec4(0.,0.,2.,1.);return;}
float b=position.x,a=r*6.28+b*1.7;vec2 dir=vec2(cos(a),sin(a));float hh=(.15+.24*r2)*(1.-d*.35);vec2 o=dir*.42*fract(b*.618+r);float wv=sin(uTime*(1.6+.1*uWind)+w.x*.35+w.y*.22+r*2.)*.05*min(uWind,14.)*.18;vec3 p=vec3(w.x+o.x,H(g)-.03,w.y+o.y);vec2 sd=vec2(-dir.y,dir.x)*(.014+.075*d)*position.y*(1.-position.z);p.xz+=sd+(dir*.10+wv)*position.z*hh*2.2;p.y+=hh*position.z;
vT=position.z;vW=p;vec3 col=textureLod(tMap,g,0.).rgb;vC=col*(.75+.5*r)*mix(vec3(1.),vec3(1.25,1.12,.7),step(.82,r2)*.6);vC=mix(vC,vec3(.66,.70,.76),uSnow*.85*(.4+.6*position.z));gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader: `varying vec3 vC,vW;varying float vT;uniform vec3 uAmb,uSunL,uSunDir;${WIDE_GLSL}void main(){float s=wsh(vW,vec3(0.,1.,0.));vec3 V=normalize(vW-cameraPosition);float tr=pow(max(dot(V,uSunDir),0.),4.)*.8;gl_FragColor=vec4(vC*(uAmb+uSunL*s*(max(uSunDir.y,.0)*.9+.1+tr))*mix(.5,1.35,vT),1.);}` });
    this.m = new T.Mesh(g, this.mat); this.m.frustumCulled = false; this.m.visible = false; group.add(this.m);
  }
  update(cam, agl, world, sun, hemi) {
    const R = this.side * this.u.uStep.value * .5; this.m.visible = agl < R * .8 && world.u.uNight.value < .8; if (!this.m.visible) return; this.u.uCamP.value.copy(cam.position); this.u.tMap.value = world.tiles['0_0_0'];
    let a = null, bd = 1e12; for (const q of world.paved) { const d = (q.x - cam.position.x) ** 2 + (q.z - cam.position.z) ** 2; if (d < bd) { bd = d; a = q; } }
    if (a && this.a !== a) { this.a = a; this.pt?.dispose(); const t = this.pt = new T.DataTexture(a.d.map(v => v * 255), a.n, a.n, T.RedFormat); t.magFilter = T.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; this.u.tPave.value = t; this.u.uPave.value.set(a.x, a.z, a.r); }
    this.u.uAmb.value.copy(hemi.color).multiplyScalar(hemi.intensity / Math.PI); this.u.uSunL.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
  }
  dispose() { this.m.removeFromParent(); this.g.dispose(); this.mat.dispose(); this.pt?.dispose(); }
}

// ---- Forest in the distance: clumps of trees painted on cards that always face the camera, from the last real tree to far away ----
function clumps() {
  const n = 256, c = document.createElement('canvas'); c.width = n * 2; c.height = n; const g = c.getContext('2d'); let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (const k of [0, 1]) { const T_ = []; for (let i = 0; i < (k ? 9 : 11); i++) T_.push([.13 + .74 * R(), R()]); T_.sort((a, b) => b[1] - a[1]); for (const [x, d] of T_) { const X = (k + x) * n, h = n * (.62 + .3 * R()) * (1 - .25 * d), y0 = n * (1 - .16 * d); // back to front
    if (k) for (let i = 0; i < 260; i++) { const t = i / 260, y = y0 - h * t, w = (1 - t) * h * .20 + 2, q = (R() - .5) * 2, v = 60 + 95 * t + 40 * R() - 25 * Math.abs(q) - 20 * d; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.ellipse(X + q * w, y + Math.abs(q) * 9, 5, 3, 0, 0, 7); g.fill(); }
    else for (let i = 0; i < 300; i++) { const a = R() * 6.283, r = Math.sqrt(R()), w = h * .27, x1 = Math.cos(a) * r * w, y1 = Math.sin(a) * r * h * .36, v = 105 - y1 / h * 190 + 45 * R() - 20 * d; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.ellipse(X + x1, y0 - h * .55 + y1, 6 + R() * 6, 5 + R() * 4, 0, 0, 7); g.fill(); } } }
  const im = g.getImageData(0, 0, n * 2, n), d = im.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 110) { d[i] = d[i + 1] = d[i + 2] = 90; d[i + 3] = 0; } else d[i + 3] = 255;
  const t = new T.DataTexture(new Uint8Array(d.buffer.slice(0)), n * 2, n); t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.needsUpdate = true; return t;
}
export class FarTrees {
  constructor(group, u, tl, S, R, near) {
    this.R = R; const st = R > 8000 ? 30 : 27, side = this.side = Math.round(2 * R / st), N = side * side, g = this.g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const id = new Uint16Array(N * 2); for (let i = 0; i < N; i++) { id[i * 2] = i % side; id[i * 2 + 1] = i / side | 0; } g.setAttribute('iA', new T.InstancedBufferAttribute(id, 2)); g.instanceCount = N;
    this.u = { ...u, tH: { value: tl.h }, uN: { value: tl.u.uN.value }, uGS: { value: S }, uSide: { value: side }, uStep: { value: st }, uR: { value: new T.Vector2(near, R) }, uCamP: { value: new T.Vector3() }, uUp: { value: new T.Vector3() }, tCl: { value: FarTrees.tex ||= clumps() }, uAmb: { value: new T.Color() }, uSunL: { value: new T.Color() } };
    this.mat = new T.ShaderMaterial({ uniforms: this.u, side: T.DoubleSide, vertexShader: `attribute vec2 iA;uniform highp sampler2D tH;uniform sampler2D uMask,tLit;uniform float uN,uGS,uSide,uStep;uniform vec2 uR;uniform vec3 uCamP,uCSun,uFa,uFb;uniform vec4 uFl;uniform vec2 uFk;varying vec3 vC,vL,vW;varying vec2 vU;
float H(vec2 u){vec2 p=clamp(u,0.,1.)*(uN-1.),f=fract(p);ivec2 i=ivec2(p);return mix(mix(texelFetch(tH,i,0).r,texelFetch(tH,i+ivec2(1,0),0).r,f.x),mix(texelFetch(tH,i+ivec2(0,1),0).r,texelFetch(tH,i+1,0).r,f.x),f.y);}
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){gl_Position=vec4(0.,0.,2.,1.);vec2 c=floor(uCamP.xz/uStep-uSide*.5),k=c+mod(iA-c,uSide);float r=h2(k),r2=h2(k+41.),r3=h2(k+97.);vec2 w=(k+vec2(r,r2))*uStep,g=w/uGS+.5;float d=distance(w,uCamP.xz);if(d<uR.x*(.62+.36*r3)||d>uR.y*(1.-.25*r2)||g.x<.004||g.y<.004||g.x>.996||g.y>.996)return;
vec3 m=textureLod(uMask,g,0.).rgb;if(r3>m.g*1.25-.12||m.r>.3)return;float y=H(g);float con=max(step(.6,m.g)*step(uFl.x,y),step(fract(r2*7.3+r*3.1),uFl.y)),nd=con>.5?uFk.y:uFk.x;vec3 p=vec3(w.x,y-3.,w.y);float s=(nd>.5?24.:17.)*(con>.5?uFl.w:uFl.z)*(.8+.5*r2)*(1.+.25*smoothstep(4000.,9000.,d));vec3 V=normalize(cameraPosition-p),X=normalize(cross(vec3(0.,1.,0.),V)),Y=normalize(mix(vec3(0.,1.,0.),cross(V,X),.75));
vW=p+Y*s*.5;p+=X*position.x*s*(nd>.5?1.25:1.75)*(r>.5?1.:-1.)+Y*position.y*s;vU=vec2((position.x+.5+nd)*.5,1.-position.y);vC=(con>.5?uFb:mix(uFa,uFa*vec3(1.26,1.07,.94),r))*(.8+.45*r2);vec3 n=normalize(X*position.x+Y*(position.y*.9+.1)+vec3(0.,.5,0.)+V*.4);vec2 li=textureLod(tLit,g,0.).rg;vL=vec3(max(dot(n,uCSun),0.)*li.r,li.g*(.45+.6*position.y),pow(max(dot(-V,uCSun),0.),3.)*li.r*.25);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader: `varying vec3 vC,vL,vW;varying vec2 vU;uniform sampler2D tCl;uniform vec3 uAmb,uSunL;uniform float uSnow;${CSHADE}uniform vec3 uCSun;uniform float uLS;void main(){vec4 t=texture2D(tCl,vU);t.a*=1.+.3*max(0.,log2(max(length(dFdx(vU)),length(dFdy(vU)))*256.));if(t.a<.45)discard;vec3 c=mix(vC*t.r*2.3,vec3(.62,.66,.72)*t.r*1.4,uSnow*.55*(1.-vU.y));gl_FragColor=vec4(c*(uAmb*vL.y+uSunL*uLS*cshade(vW,uCSun)*(vL.x+vL.z*vec3(1.,1.05,.5))),1.);}` });
    this.m = new T.Mesh(g, this.mat); this.m.frustumCulled = false; this.m.visible = false; group.add(this.m);
  }
  update(cam, agl, world, sun, hemi) { this.m.visible = agl < 5200; if (!this.m.visible) return; this.u.uCamP.value.copy(cam.position); this.u.uR.value.x = agl < 2200 ? world.q.trees : 0; this.u.uAmb.value.copy(hemi.color).multiplyScalar(hemi.intensity / Math.PI); this.u.uSunL.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI); }
  dispose() { this.m.removeFromParent(); this.g.dispose(); this.mat.dispose(); }
}

// ---- The sea: a tile of waves, moved on every frame. r, g: slope, b: height, a: how rough, so that far water glitters as rough water should ----
const WAVES = `uniform float uTime;uniform vec2 uDirW;varying vec2 vUv;
float h1(float n){return fract(sin(n*91.345)*47453.5453);}
void main(){vec2 s=vec2(0.);float h=0.,v=0.;for(int i=0;i<NW;i++){float f=float(i),q=pow((f+h1(f)*.9+.5)/float(NW),1.35),K=2.+q*KMAX,a=(h1(f+7.)+h1(f+23.)+h1(f+51.)-1.5)*mix(1.1,2.3,q);vec2 d=mat2(cos(a),sin(a),-sin(a),cos(a))*uDirW;vec2 k=floor(d*K+.5);float kl=max(length(k),1.),A=pow(kl/6.,-1.05)*(.12+.88*smoothstep(2.,11.,kl));
float w=sqrt(9.81*6.28318*kl/TILE),p=6.28318*dot(k,vUv)-w*uTime+h1(f+91.)*6.28318,c=cos(p),e=sin(p);s+=k/kl*A*(c+.32*cos(2.*p));h+=A*e/kl;v+=A*A*.5;}
float n=1./sqrt(v);gl_FragColor=vec4(s*n,h*n*6.,dot(s,s)*n*n);}`;
export class Waves {
  constructor(r, low, mid) { this.r = r; this.n = 0; const N = low ? 256 : mid ? 384 : 512, t = this.t = new T.WebGLRenderTarget(N, N, { type: T.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping }); t.texture.anisotropy = low ? 2 : 8; this.low = low;
    this.m = new T.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, defines: { NW: low ? 20 : mid ? 40 : 56, KMAX: low ? '30.' : '74.', TILE: '260.' }, uniforms: { uTime: { value: 0 }, uDirW: { value: new T.Vector2(1, 0) } }, fragmentShader: WAVES }); this.s = new T.Scene(); const q = new T.Mesh(new T.PlaneGeometry(2, 2), this.m); q.frustumCulled = false; this.s.add(q); }
  // high: metres above the water. The waves are redrawn 30 times a second, and less often from high up, where they only shimmer
  update(t, dir, high = 0) { const gap = high < 700 ? 1 / 31 : high < 3000 ? 1 / 16 : 1 / 8; if (this.at !== undefined && t >= this.at && t - this.at < gap - .002) return; this.at = t; const u = this.m.uniforms, a = (dir + 180) * Math.PI / 180, r = this.r, auto = r.shadowMap.autoUpdate; if (this.dir === undefined) this.dir = a; u.uDirW.value.set(Math.sin(this.dir), -Math.cos(this.dir)); u.uTime.value = t; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.t); r.render(this.s, cam0); r.setRenderTarget(null); r.shadowMap.autoUpdate = auto; }
  dispose() { this.t.dispose(); this.m.dispose(); }
}
