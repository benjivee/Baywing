// Clouds: the noise they are carved from, the map that places them, their density, and the shadow they lay over the world.
import * as T from 'three';
const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', cam0 = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
export const WEA = 96000;   // metres after which the cloud map repeats
export const CS_R = 26000;  // half the width of the cloud shadow map, in metres

// ---- Tiling 3D noise, painted once by the graphics chip ----
const NOISE = `precision highp float;precision highp int;varying vec2 vUv;uniform float uZ;
uvec3 h3(ivec3 c,int n){uvec3 v=uvec3((c%n+n)%n)*uvec3(1597334677u,3812015801u,2798796415u);uint h=(v.x^v.y^v.z)*1597334677u;h^=h>>15;v=uvec3(h,h*48271u,h*69621u);v^=v>>13;v*=uvec3(2654435761u);return v^(v>>16);}
vec3 r3(ivec3 c,int n){return vec3(h3(c,n)>>8)/16777215.;}
float wor(vec3 u,int n){vec3 p=u*float(n);ivec3 i=ivec3(floor(p));float d=9.;for(int z=-1;z<2;z++)for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ivec3 c=i+ivec3(x,y,z);vec3 o=vec3(c)+r3(c,n)-p;d=min(d,dot(o,o));}return 1.-min(1.,sqrt(d));}
float gr(ivec3 c,int n,vec3 f){return dot(r3(c,n)*2.-1.,f);}
float per(vec3 u,int n){vec3 p=u*float(n),f=fract(p),w=f*f*f*(f*(f*6.-15.)+10.);ivec3 i=ivec3(floor(p));
return mix(mix(mix(gr(i,n,f),gr(i+ivec3(1,0,0),n,f-vec3(1,0,0)),w.x),mix(gr(i+ivec3(0,1,0),n,f-vec3(0,1,0)),gr(i+ivec3(1,1,0),n,f-vec3(1,1,0)),w.x),w.y),mix(mix(gr(i+ivec3(0,0,1),n,f-vec3(0,0,1)),gr(i+ivec3(1,0,1),n,f-vec3(1,0,1)),w.x),mix(gr(i+ivec3(0,1,1),n,f-vec3(0,1,1)),gr(i+ivec3(1,1,1),n,f-vec3(1)),w.x),w.y),w.z);}
float wf(vec3 u,int n){return wor(u,n)*.625+wor(u,n*2)*.25+wor(u,n*4)*.125;}
float rm(float x,float a,float b){return clamp((x-a)/(b-a),0.,1.);}`;
function vol(r, n, main) {
  const t = new T.WebGL3DRenderTarget(n, n, n, { depthBuffer: false, type: T.UnsignedByteType, format: T.RGBAFormat }); const x = t.texture; x.minFilter = x.magFilter = T.LinearFilter; x.wrapS = x.wrapT = x.wrapR = T.RepeatWrapping; x.generateMipmaps = false;
  const m = new T.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms: { uZ: { value: 0 } }, fragmentShader: NOISE + `void main(){vec3 u=vec3(vUv,uZ);${main}}` }), s = new T.Scene(), q = new T.Mesh(new T.PlaneGeometry(2, 2), m); q.frustumCulled = false; s.add(q);
  const auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; for (let z = 0; z < n; z++) { m.uniforms.uZ.value = (z + .5) / n; r.setRenderTarget(t, z); r.render(s, cam0); } r.setRenderTarget(null); r.shadowMap.autoUpdate = auto; q.geometry.dispose(); m.dispose(); return t;
}
// r: billows, soft noise puffed up by cells. g: finer billows. b: threads for the edges.
const shape = (r, n) => vol(r, n, 'float p=0.,a=.55;int f=4;for(int i=0;i<4;i++){p+=a*per(u+float(i)*.13,f);a*=.5;f*=2;}p=p*.62+.5;float w=wf(u,4),w2=wf(u,8);float s=mix(rm(p,0.,1.),1.,w*.78)*rm(p+w*.9,.25,1.1);s=rm(s,(1.-w2)*.38,.94);gl_FragColor=vec4(s,w2,wf(u,12),rm(per(u,6)*.7+.5,0.,1.));');
const detail = (r, n) => vol(r, n, 'gl_FragColor=vec4(wf(u,3),wf(u,6),rm(per(u,8)*.6+.5+per(u,16)*.3,0.,1.),1.);');

// ---- Where clouds stand: evened out so that a cover of 0.4 really fills four tenths of the sky. r: place, g: how tall they grow, b: streaks ----
function weatherMap() {
  const n = 512, R = (i, j, s) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1274126177); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967295; };
  const vn = (x, y, f, s) => { x *= f; y *= f; const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), g = (p, q) => R(p % f, q % f, s); return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v; };
  const cell = (x, y, f, s) => { x *= f; y *= f; const i = Math.floor(x), j = Math.floor(y); let d = 9; for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const a = ((i + p) % f + f) % f, b = ((j + q) % f + f) % f, dx = i + p + R(a, b, s) - x, dy = j + q + R(a, b, s + 1) - y; d = Math.min(d, (dx * dx + dy * dy) / (.35 + .9 * R(a, b, s + 2))); } return 1 - Math.min(1, Math.sqrt(d)); };
  const c = [new Float32Array(n * n), new Float32Array(n * n), new Float32Array(n * n)];
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) { const x = i / n, y = j / n; c[0][k] = .55 * cell(x, y, 26, 5) + .22 * cell(x, y, 57, 11) + .42 * vn(x, y, 7, 21) + .24 * vn(x, y, 15, 31) + .12 * vn(x, y, 41, 41); c[1][k] = .6 * vn(x, y, 11, 51) + .4 * vn(x, y, 29, 61); c[2][k] = .5 * vn(x, y, 9, 71) + .3 * vn(x, y, 23, 81) + .2 * vn(x, y, 61, 91); }
  for (const a of c) { const o = Array.from(a.keys()).sort((p, q) => a[p] - a[q]); o.forEach((k, i) => { a[k] = i / (n * n - 1); }); }
  const d = new Uint16Array(n * n * 4), H = T.DataUtils.toHalfFloat; for (let k = 0; k < n * n; k++) { for (let q = 0; q < 3; q++) d[k * 4 + q] = H(c[q][k]); d[k * 4 + 3] = H(1); }
  const t = new T.DataTexture(d, n, n, T.RGBAFormat, T.HalfFloatType); t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; t.place = c[0]; return t;
}

// uCl: base, top, cover, thickness. uDr: how far the wind has carried them.
export const DENS = `uniform highp sampler3D tShp,tDet;uniform sampler2D tWea;uniform vec4 uCl;uniform vec2 uDr;uniform float uTime;
float ccov(vec2 q,out float tall){vec2 w=texture(tWea,q/${WEA}.).rg;float s=smoothstep(.64,.82,uCl.z);tall=mix(w.g,.45+.35*w.g,s);return max(clamp((w.r-1.+uCl.z)/mix(.34,.42,s),0.,1.),smoothstep(.72,.80,uCl.z)*(.45+.55*w.r));}
// lv 0: outline, 1: with billows cut in, 2: with the finest threads
float dens(vec3 p,int lv){float h=(p.y-uCl.x)/(uCl.y-uCl.x);if(h<0.||h>1.)return 0.;vec2 q=p.xz+uDr;float tall,c=ccov(q,tall);if(c<=0.)return 0.;
float s=smoothstep(.64,.82,uCl.z),H=uCl.y-uCl.x,big=clamp(H/3000.,.8,1.35);
float top=mix(clamp(.10+c*(.28+.85*tall),0.,1.),.62+.38*c,s);if(h>top)return 0.;float k=h/top;
float pr=smoothstep(0.,mix(.07,.16,s),h)*pow(max(1.-k*k,0.),mix(.75,.6,s));float need=1.-pr*mix(sqrt(c),.70+.30*c,s)*mix(.90,1.22,s);
vec3 w=vec3(q.x+h*H*.10,p.y,q.y)/(5600.*big);float n=texture(tShp,w).r;float d=n-need;if(d<=0.)return 0.;
if(lv>0){float g=texture(tShp,w*2.7+.2).g;d-=(1.-g)*mix(.34,.16,s)*(1.-smoothstep(.15,.7,d)*.45);if(d<=0.)return 0.;vec3 e=vec3(q.x,p.y-uTime*2.5,q.y);e+=(texture(tDet,e.yzx/2900.).rgb-.5)*mix(260.,120.,clamp(h*3.,0.,1.));vec2 r=texture(tDet,e/930.).rg;float x=r.r*.6+r.g*.4;
#ifdef FINE
if(lv>1)x=x*.66+texture(tDet,e.zxy/233.+.3).g*.34;
#endif
x=mix(1.-x,x,clamp(h*4.,0.,1.));d-=(1.-x)*mix(.46,.30,s)*(1.-smoothstep(.0,.6,d)*.45);if(d<=0.)return 0.;}
return min(d*mix(lv>0?7.:3.2,lv>0?4.5:2.6,s),1.)*(.55+.6*k)*uCl.w;}
`;
// cshade: sunlight left under the clouds at p, from the shadow map. uCS: map centre x z, cloud base, strength
export const CSHADE = `uniform sampler2D tCS;uniform vec4 uCS;
float cshade(vec3 p,vec3 s){if(uCS.w<.01||p.y>uCS.z+900.)return 1.;vec2 q=p.xz+s.xz/max(s.y,.07)*max(uCS.z-p.y,0.);vec2 u=(q-uCS.xy)/${2 * CS_R}.+.5;vec2 e=abs(u-.5);float f=max(e.x,e.y);float v=texture2D(tCS,clamp(u,0.,1.)).r;v=mix(v,texture2D(tCS,vec2(.5),9.).r,smoothstep(.42,.5,f));return mix(mix(1.,v,uCS.w),1.,smoothstep(uCS.z,uCS.z+900.,p.y));}
`;

export class Clouds {
  // Sunlight at p after the clouds, worked out without the graphics chip: for the lamp that lights the aircraft
  shade(p, s, D) {
    const c = D.uCl.value, d = D.uDr.value, w = this.su.uCS.value.w, top = Math.min(1, Math.max(0, (p.y - c.x) / 900)); if (!w || top >= 1 || c.z < .01) return 1; const t = Math.max(0, c.x - p.y) / Math.max(s.y, .07), n = 512, m = this.wea.place, u = ((p.x + s.x * t + d.x) / WEA % 1 + 1) % 1 * n - .5, v = ((p.z + s.z * t + d.y) / WEA % 1 + 1) % 1 * n - .5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, g = (x, y) => m[(y + n) % n * n + (x + n) % n];
    const r = (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b, k = Math.min(1, Math.max(0, (r - 1 + c.z) / .16 - .15)); return 1 - .82 * k * k * (3 - 2 * k) * w * (1 - top);
  }
  constructor(r, hi) {
    this.r = r; this.set = hi; this.wea = weatherMap(); this.det = detail(r, 48); this.shp = shape(r, hi ? 128 : 80);
    this.u = { tShp: { value: this.shp.texture }, tDet: { value: this.det.texture }, tWea: { value: this.wea } };
    this.cs = new T.WebGLRenderTarget(512, 512, { depthBuffer: false, format: T.RedFormat, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }); this.su = { tCS: { value: this.cs.texture }, uCS: { value: new T.Vector4(0, 0, 1000, 0) } }; this.n = 0; this.key = '';
  }
  // Looks along the sun through the cloud layer, for every point on the plane of the cloud base
  shadow(D, cam, force) {
    const c = D.uCl.value, S = this.su.uCS.value, up = D.uSun.value.y; this.n++; S.w = c.z > .01 && up > -.02 ? .92 * Math.min(1, (up + .02) * 14) * (1 - Math.min(1, Math.max(0, (c.z - .66) / .14))) : 0; if (!S.w) return; const x = Math.round(cam.position.x / 400) * 400, z = Math.round(cam.position.z / 400) * 400, key = [c.x, c.y, c.z, c.w].join(); if (!force && key === this.key && this.n % 14 && Math.hypot(x - S.x, z - S.y) < 2500) return; this.key = key;
    if (!this.sc) { this.m = new T.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms: { ...D, uAt: { value: new T.Vector2() } }, fragmentShader: `varying vec2 vUv;uniform vec2 uAt;uniform vec3 uSun;${DENS}void main(){vec3 s=normalize(vec3(uSun.x,max(uSun.y,.12),uSun.z));vec2 q=uAt+(vUv-.5)*${2 * CS_R}.;float H=uCl.y-uCl.x,L=min(H/s.y,9000.),o=0.;for(int i=0;i<9;i++){float t=(float(i)+.5)/9.*L;o+=dens(vec3(q.x,uCl.x,q.y)+s*t,0);}o*=L/9.*.011;gl_FragColor=vec4(.20+.80*exp(-o),0.,0.,1.);}` }); this.sc = new T.Scene(); const q = new T.Mesh(new T.PlaneGeometry(2, 2), this.m); q.frustumCulled = false; this.sc.add(q); }
    S.x = x; S.y = z; S.z = c.x; this.m.uniforms.uAt.value.set(x, z); const r = this.r, a = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.cs); r.render(this.sc, cam0); r.setRenderTarget(null); r.shadowMap.autoUpdate = a;
  }
}
