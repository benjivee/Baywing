// Smoke, fire, flares and tracers, each drawn in one call.
import * as T from 'three'; import { FRONT, frontU } from './models.js';
const quad = () => { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
const inst = (g, name, n, k) => { const a = new T.InstancedBufferAttribute(new Float32Array(n * k), k); a.setUsage(T.DynamicDrawUsage); g.setAttribute(name, a); return a; };
// Where the sun stands, in world space. sky.js keeps it up to date.
export const SUN = new T.Vector3(0, 1, 0);
// Tiling noise for smoke: slopes in r and g, two sizes of billow in b and a
let noiseT = null; function noise() {
  if (noiseT) return noiseT; const n = 128, h = (x, y, s) => { const q = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return q - Math.floor(q); }, vn = (x, y, m, s) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), w = (a, b) => h((a % m + m) % m, (b % m + m) % m, s); return (w(i, j) * (1 - u) + w(i + 1, j) * u) * (1 - v) + (w(i, j + 1) * (1 - u) + w(i + 1, j + 1) * u) * v; };
  const fb = (x, y, m, s) => { let a = 0, k = .5; for (let o = 0; o < 4; o++) { a += k * (1 - Math.abs(vn(x * m, y * m, m, s + o) * 2 - 1)); m *= 2; k *= .5; } return a / .9375; }, A = new Float32Array(n * n), B = new Float32Array(n * n), d = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { A[y * n + x] = fb(x / n, y / n, 4, 1); B[y * n + x] = fb(x / n, y / n, 9, 9); }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, X = y * n + (x + 1) % n, Y = ((y + 1) % n) * n + x, c = v => Math.max(0, Math.min(255, 127.5 + v * 900)); d.set([c(A[i] - A[X] + (B[i] - B[X]) * .4), c(A[i] - A[Y] + (B[i] - B[Y]) * .4), A[i] * 255, B[i] * 255], i * 4); }
  noiseT = new T.DataTexture(d, n, n); noiseT.wrapS = noiseT.wrapT = T.RepeatWrapping; noiseT.magFilter = T.LinearFilter; noiseT.minFilter = T.LinearMipmapLinearFilter; noiseT.generateMipmaps = true; noiseT.needsUpdate = true; return noiseT;
}
export class Smoke {
  constructor(scene, n = 3200) {
    this.n = n; this.i = 0; this.L = Array.from({ length: n }, () => ({ t: 1, l: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 1, g: 1, a: 1, r: 1, G: 1, b: 1, lit: 1, rot: 0, drag: 1, up: 0 })); this.bits = []; this.pv = new T.Vector3(); this.pp = new T.Vector3(); const g = this.geo = quad(); this.A = inst(g, 'iA', n, 4); this.B = inst(g, 'iB', n, 4); this.C = inst(g, 'iC', n, 3); g.instanceCount = 0;
    this.u = { uLit: { value: new T.Color(1, 1, 1) }, uSunW: { value: SUN }, tN: { value: noise() }, uNear: { value: 900 }, tFront: frontU.tFront, uFront: frontU.uFront }; this.order = [];
    this.me = new T.Mesh(g, new T.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.OneFactor, blendDstAlpha: T.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 iA,iB;attribute vec3 iC;uniform vec3 uSunW;uniform float uFront,uNear;varying vec2 p;varying vec4 c;varying vec3 q,L;varying float bk,vz;varying vec3 pz;
void main(){p=position.xy;c=iB;pz=vec3(projectionMatrix[2][2],projectionMatrix[3][2],clamp(iA.w*.4,.15,5.));q=iC;float s=sin(iC.x),k=cos(iC.x);vec4 m=viewMatrix*vec4(iA.xyz,1.);vz=-m.z;if((vz<uNear)!=(uFront>0.)){gl_Position=vec4(0.,0.,2.,1.);return;}vec3 l=normalize((viewMatrix*vec4(uSunW,0.)).xyz);bk=max(dot(normalize(m.xyz),l),0.);L=vec3(k*l.x+s*l.y,-s*l.x+k*l.y,l.z);c.a*=smoothstep(iA.w*.3,iA.w*1.6+4.,-m.z);m.xy+=vec2(k*p.x-s*p.y,s*p.x+k*p.y)*iA.w;gl_Position=projectionMatrix*m;}`,
      // Each puff is a ball of billows: noise eats into its edge as it ages, the sun lights one side, and fire cools from white to red to soot.
      fragmentShader: `varying vec2 p;varying vec4 c;varying vec3 q,L;varying float bk,vz;varying vec3 pz;uniform vec3 uLit;uniform sampler2D tN;uniform highp sampler2D tFront;uniform float uFront;
void main(){float r=dot(p,p);if(r>1.)discard;float so=1.;if(uFront>0.){float zf=texelFetch(tFront,ivec2(gl_FragCoord.xy),0).r;if(gl_FragCoord.z>zf)discard;so=clamp((pz.y/(zf*2.-1.+pz.x)-vz)/pz.z,0.,1.);} // fades where it meets the ground
vec2 u=p*.23+q.xx*vec2(.37,.71);vec4 a0=texture2D(tN,u),a1=texture2D(tN,p*.52-q.xx*vec2(.53,.19)+q.z*.12);float d=a0.b*.62+a1.a*.38,e=1.-sqrt(r)-(1.-d)*(.58+(q.y<.5?.55:.26)*q.z);float a=smoothstep(-.02,.42,e)*c.a*so;if(a<.004)discard;
if(q.y<.5){float lum=max(c.r,max(c.g,c.b)),h=clamp(e*1.9+d*.5-.18-q.z*.75,0.,1.);vec3 f=mix(vec3(.9,.16,.02),vec3(1.,.46,.10),smoothstep(.08,.45,h));f=mix(f,vec3(1.,.82,.5),smoothstep(.45,.95,h));f*=lum*(.12+1.25*h*h);float soot=smoothstep(.30,.02,h);gl_FragColor=vec4(mix(f,vec3(.02),soot*.8)*a,a*mix(.35,.9,soot));return;}
vec3 n=normalize(vec3(p*1.05+(a0.rg-.5)*1.5+(a1.rg-.5)*.7,sqrt(1.-r)*.9+.12));float w=dot(n,L)*.5+.5,oc=.55+.6*d;vec3 col=c.rgb*uLit*(.42+.98*w*w)*oc;col*=1.+pow(bk,8.)*1.6*(1.-smoothstep(0.,.5,a));gl_FragColor=vec4(col*a,a);}` })); this.me.frustumCulled = false; this.me.renderOrder = 29; this.me.layers.enable(FRONT); scene.add(this.me); // far smoke is drawn with the scene and takes its haze. Near smoke is drawn late, or it would take the haze of whatever lies behind it
  }
  // col values above 1 glow. lit: 1 smoke that takes the daylight, 0 fire
  add(p, v, size, life, col, grow = 2, a = .6, lit = 1, drag = 1, up = 0) { const o = this.L[this.i++ % this.n]; o.x = p.x; o.y = p.y; o.z = p.z; o.vx = v.x; o.vy = v.y; o.vz = v.z; o.t = 0; o.l = life; o.s = size; o.g = grow; o.a = a; o.r = col[0]; o.G = col[1]; o.b = col[2]; o.lit = lit; o.rot = Math.random() * 6.28; o.drag = drag; o.up = up; }
  // A burning piece that falls and draws smoke behind it
  bit(p, vx, vy, vz, size, life, hot = 1) { if (this.bits.length < 60) this.bits.push({ x: p.x, y: p.y, z: p.z, vx, vy, vz, s: size, t: 0, l: life, e: 0, hot, g: p.y - 60 }); }
  update(dt, cam, lit, vis = 15) {
    this.u.uNear.value = Math.max(60, Math.min(900, vis * 60));
    this.u.uLit.value.copy(lit); const p = cam.position, O = this.order; O.length = 0;
    if (this.bits.length) { const v = this.pv, q = this.pp; let n = 0; for (const b of this.bits) { b.t += dt; if (b.t > b.l) continue; b.vy -= 9.8 * dt; const k = 1 - .25 * dt; b.vx *= k; b.vz *= k; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; this.bits[n++] = b; b.e += dt * 30; let i = 0; while (b.e > 1 && i++ < 4) { b.e--; const f = Math.random() * dt, w = 1 - b.t / b.l; q.set(b.x - b.vx * f, b.y - b.vy * f, b.z - b.vz * f); v.set(b.vx * .12, b.vy * .12, b.vz * .12); if (b.hot) this.add(q, v, b.s * .55, .16, [7 * w + 1, 3, .6], .5, .9, 0); this.add(q, v, b.s * .5, .9 + 1.1 * w, b.hot ? [.09, .085, .08] : [.24, .19, .13], 3, .5 * w + .08, 1, 1.5); } } this.bits.length = n; }
    for (const o of this.L) { if (o.t >= o.l) continue; o.t += dt; if (o.t >= o.l) continue; const k = Math.max(0, 1 - dt * o.drag); o.vx *= k; o.vy = o.vy * k + o.up * dt; o.vz *= k; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; o.d = (o.x - p.x) ** 2 + (o.y - p.y) ** 2 + (o.z - p.z) ** 2; O.push(o); }
    O.sort((a, b) => b.d - a.d); let n = 0; for (const o of O) { const k = o.t / o.l, f = Math.min(1, o.t * 14) * (o.lit < .5 ? (1 - k) * (1 - k * .3) : 1 - k * k * (1.6 - .6 * k)); this.A.setXYZW(n, o.x, o.y, o.z, o.s * (1 + o.g * Math.sqrt(k))); this.B.setXYZW(n, o.r, o.G, o.b, o.a * f); this.C.setXYZ(n, o.rot, o.lit, k); n++; }
    this.geo.instanceCount = n; this.me.visible = n > 0; for (const a of [this.A, this.B, this.C]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
  clear() { this.bits.length = 0; for (const o of this.L) o.t = o.l = 0; }
}
export class Tracers {
  constructor(scene, n = 900) { this.n = n; const g = this.geo = quad(); this.A = inst(g, 'iA', n, 3); this.B = inst(g, 'iB', n, 3); this.C = inst(g, 'iC', n, 4); this.u = { uPx: { value: .001 } }; this.k = 0;
    this.me = new T.Mesh(g, new T.ShaderMaterial({ uniforms: this.u, side: T.DoubleSide, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
      vertexShader: 'attribute vec3 iA,iB;attribute vec4 iC;varying vec2 p;varying vec3 c;uniform float uPx;void main(){p=position.xy;vec4 a=viewMatrix*vec4(iA,1.),b=viewMatrix*vec4(iB,1.);if(a.z>-.5&&b.z>-.5){gl_Position=vec4(0.,0.,2.,1.);return;}if(a.z>-.5)a=mix(b,a,(-.5-b.z)/(a.z-b.z));if(b.z>-.5)b=mix(a,b,(-.5-a.z)/(b.z-a.z));vec4 m=p.y>0.?b:a;vec3 d=normalize(b.xyz-a.xyz+vec3(1e-5));vec3 s=normalize(cross(d,normalize(m.xyz)));float w=max(iC.w,-m.z*uPx*1.3);c=iC.rgb*min(1.,iC.w/w*2.+.35);m.xyz+=s*p.x*w;gl_Position=projectionMatrix*m;}',
      fragmentShader: 'varying vec2 p;varying vec3 c;void main(){float a=pow(1.-p.x*p.x,2.)*smoothstep(-1.,.6,p.y);gl_FragColor=vec4(c*a,0.);}' })); this.me.frustumCulled = false; this.me.renderOrder = 30; scene.add(this.me); }
  begin() { this.k = 0; }
  add(x0, y0, z0, x1, y1, z1, c, w) { if (this.k >= this.n) return; this.A.setXYZ(this.k, x0, y0, z0); this.B.setXYZ(this.k, x1, y1, z1); this.C.setXYZW(this.k, c[0], c[1], c[2], w); this.k++; }
  end(px) { this.u.uPx.value = px; this.geo.instanceCount = this.k; this.me.visible = this.k > 0; for (const a of [this.A, this.B, this.C]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.k * a.itemSize); a.needsUpdate = true; } }
}

// A fuel and shrapnel explosion. s: size, 1 for a small aircraft. vel: speed carried on by the fireball. where: 'air', 'ground' or 'water'
// Told about every explosion: parked aircraft nearby are thrown about (ramp.js)
export const boomed = { f: null };
export function explode(S, p, s, vel, where, d = 0) {
  boomed.f?.(p, s, where);
  const n = d > 9000 ? .4 : 1, r = (a, b) => a + Math.random() * (b - a), v = S.pv2 ||= new T.Vector3(), q = S.pp2 ||= new T.Vector3(), k = Math.sqrt(s), cx = vel ? vel.x : 0, cy = vel ? vel.y : 0, cz = vel ? vel.z : 0, ball = () => { const a = r(0, 6.283), u = r(-1, 1), w = Math.sqrt(1 - u * u); return v.set(Math.cos(a) * w, u, Math.sin(a) * w); };
  if (where === 'water') { // a white column, a skirt of spray and falling drops
    for (let i = 0; i < 20 * n; i++) { q.set(p.x + r(-2, 2) * s, 1, p.z + r(-2, 2) * s); S.add(q, v.set(r(-3, 3) * s, r(14, 40) * k, r(-3, 3) * s), 2.2 * s, r(1.8, 3.4), [.86, .92, .95], 2.4, .8, 1, .9, -11); }
    for (let i = 0; i < 22 * n; i++) { const a = r(0, 6.283); q.set(p.x, .8, p.z); S.add(q, v.set(Math.cos(a) * r(12, 26) * k, r(2, 6), Math.sin(a) * r(12, 26) * k), 2 * s, r(1, 2.2), [.88, .94, .97], 2.8, .5, 1, 1.8, -3); } return;
  }
  S.add(p, v.set(cx, cy, cz), 9 * s, .13, [11, 7, 3.4], .8, .8, 0, 0); // flash
  for (let i = 0; i < 16 * n; i++) { ball(); q.copy(v).multiplyScalar(r(.4, 2.4) * s).add(p); if (where === 'ground') { v.y = Math.abs(v.y) * 1.3; q.y = Math.max(q.y, p.y); } v.multiplyScalar(r(7, 20) * k); v.x += cx * .55; v.y += cy * .55 + 3; v.z += cz * .55; S.add(q, v, r(2.2, 4.4) * s, r(.5, 1.35), [6.5, 2.4, .5], 1.5, .95, 0, 2.4, 6); }
  for (let i = 0; i < 20 * n; i++) { ball(); q.copy(v).multiplyScalar(r(1, 3.2) * s).add(p); if (where === 'ground') { v.y = Math.abs(v.y); q.y = Math.max(q.y, p.y + s); } v.multiplyScalar(r(4, 13) * k); v.x += cx * .4; v.y += cy * .4 + 2; v.z += cz * .4; const g = r(.03, .075); S.add(q, v, r(2.6, 4.8) * s, r(4, 9.5), where === 'ground' && i % 3 === 0 ? [.19, .15, .11] : [g, g * .96, g * .92], 2.5, .82, 1, 1.15, .9); }
  if (where === 'ground') { for (let i = 0; i < 26 * n; i++) { const a = r(0, 6.283), w = r(16, 34) * k; q.set(p.x + Math.cos(a) * s, p.y + .6, p.z + Math.sin(a) * s); S.add(q, v.set(Math.cos(a) * w, r(.5, 3), Math.sin(a) * w), 1.8 * s, r(1.6, 3.6), [.42, .35, .26], 3.2, .42, 1, 2.1); } for (let i = 0; i < 9 * n; i++) S.bit(p, r(-13, 13) * k, r(14, 34) * k, r(-13, 13) * k, .8 * s, r(1.2, 2.6), 0); }
  for (let i = 0; i < 9 * n; i++) { ball(); S.bit(p, v.x * r(18, 42) * k + cx * .7, Math.abs(v.y) * r(12, 34) * k + cy * .7, v.z * r(18, 42) * k + cz * .7, .7 * k, r(1.4, 3.4)); }
}
