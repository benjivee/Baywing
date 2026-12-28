// Smoke, fire, flares and tracers, each drawn in one call.
import * as T from 'three';
const quad = () => { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
const inst = (g, name, n, k) => { const a = new T.InstancedBufferAttribute(new Float32Array(n * k), k); a.setUsage(T.DynamicDrawUsage); g.setAttribute(name, a); return a; };
export class Smoke {
  constructor(scene, n = 1500) {
    this.n = n; this.i = 0; this.L = Array.from({ length: n }, () => ({ t: 1, l: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 1, g: 1, a: 1, r: 1, G: 1, b: 1, lit: 1, rot: 0, drag: 1 })); const g = this.geo = quad(); this.A = inst(g, 'iA', n, 4); this.B = inst(g, 'iB', n, 4); this.C = inst(g, 'iC', n, 2); g.instanceCount = 0;
    this.u = { uLit: { value: new T.Color(1, 1, 1) } }; this.order = [];
    this.me = new T.Mesh(g, new T.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false,
      vertexShader: 'attribute vec4 iA,iB;attribute vec2 iC;varying vec2 p;varying vec4 c;varying float l,q;void main(){p=position.xy;c=iB;l=iC.y;q=iC.x;float s=sin(iC.x),k=cos(iC.x);vec4 m=viewMatrix*vec4(iA.xyz,1.);c.a*=smoothstep(iA.w*.3,iA.w*1.6+4.,-m.z);m.xy+=vec2(k*p.x-s*p.y,s*p.x+k*p.y)*iA.w;gl_Position=projectionMatrix*m;}',
      fragmentShader: `varying vec2 p;varying vec4 c;varying float l,q;uniform vec3 uLit;float h(vec2 v){return fract(sin(dot(v,vec2(12.9,78.2)))*43758.5);}float n(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){float r=length(p);if(r>1.)discard;float k=n(p*2.3+q*7.)*.65+n(p*5.1-q*3.)*.35;float a=smoothstep(1.,.15,r+(k-.5)*.9)*c.a;if(a<.004)discard;vec3 col=c.rgb*mix(vec3(1.),uLit*(.72+.5*k+.18*p.y),l);if(l<.5)col*=.55+k;gl_FragColor=vec4(col,a);}` })); this.me.frustumCulled = false; this.me.renderOrder = 29; scene.add(this.me);
  }
  // col values above 1 glow. lit: 1 smoke that takes the daylight, 0 fire
  add(p, v, size, life, col, grow = 2, a = .6, lit = 1, drag = 1) { const o = this.L[this.i++ % this.n]; o.x = p.x; o.y = p.y; o.z = p.z; o.vx = v.x; o.vy = v.y; o.vz = v.z; o.t = 0; o.l = life; o.s = size; o.g = grow; o.a = a; o.r = col[0]; o.G = col[1]; o.b = col[2]; o.lit = lit; o.rot = Math.random() * 6.28; o.drag = drag; }
  update(dt, cam, lit) {
    this.u.uLit.value.copy(lit); const p = cam.position, O = this.order; O.length = 0;
    for (const o of this.L) { if (o.t >= o.l) continue; o.t += dt; if (o.t >= o.l) continue; const k = Math.max(0, 1 - dt * o.drag); o.vx *= k; o.vy *= k; o.vz *= k; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; o.d = (o.x - p.x) ** 2 + (o.y - p.y) ** 2 + (o.z - p.z) ** 2; O.push(o); }
    O.sort((a, b) => b.d - a.d); let n = 0; for (const o of O) { const k = o.t / o.l, f = Math.min(1, o.t * 14) * (1 - k) * (1 - k * .3); this.A.setXYZW(n, o.x, o.y, o.z, o.s * (1 + o.g * Math.sqrt(k))); this.B.setXYZW(n, o.r, o.G, o.b, o.a * f); this.C.setXY(n, o.rot, o.lit); n++; }
    this.geo.instanceCount = n; this.me.visible = n > 0; for (const a of [this.A, this.B, this.C]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
  clear() { for (const o of this.L) o.t = o.l = 0; }
}
export class Tracers {
  constructor(scene, n = 900) { this.n = n; const g = this.geo = quad(); this.A = inst(g, 'iA', n, 3); this.B = inst(g, 'iB', n, 3); this.C = inst(g, 'iC', n, 4); this.u = { uPx: { value: .001 } }; this.k = 0;
    this.me = new T.Mesh(g, new T.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
      vertexShader: 'attribute vec3 iA,iB;attribute vec4 iC;varying vec2 p;varying vec3 c;uniform float uPx;void main(){p=position.xy;vec4 a=viewMatrix*vec4(iA,1.),b=viewMatrix*vec4(iB,1.);if(a.z>-.5&&b.z>-.5){gl_Position=vec4(0.,0.,2.,1.);return;}if(a.z>-.5)a=mix(b,a,(-.5-b.z)/(a.z-b.z));if(b.z>-.5)b=mix(a,b,(-.5-a.z)/(b.z-a.z));vec4 m=p.y>0.?b:a;vec3 d=normalize(b.xyz-a.xyz+vec3(1e-5));vec3 s=normalize(cross(d,normalize(m.xyz)));float w=max(iC.w,-m.z*uPx*1.3);c=iC.rgb*min(1.,iC.w/w*2.+.35);m.xyz+=s*p.x*w;gl_Position=projectionMatrix*m;}',
      fragmentShader: 'varying vec2 p;varying vec3 c;void main(){float a=pow(1.-p.x*p.x,2.)*smoothstep(-1.,.6,p.y);gl_FragColor=vec4(c*a,0.);}' })); this.me.frustumCulled = false; this.me.renderOrder = 30; scene.add(this.me); }
  begin() { this.k = 0; }
  add(x0, y0, z0, x1, y1, z1, c, w) { if (this.k >= this.n) return; this.A.setXYZ(this.k, x0, y0, z0); this.B.setXYZ(this.k, x1, y1, z1); this.C.setXYZW(this.k, c[0], c[1], c[2], w); this.k++; }
  end(px) { this.u.uPx.value = px; this.geo.instanceCount = this.k; this.me.visible = this.k > 0; for (const a of [this.A, this.B, this.C]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.k * a.itemSize); a.needsUpdate = true; } }
}
