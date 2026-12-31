// People who walk, run, stand and lie on the beach. All of them are one draw call: the legs, arms and knees move in the shader.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { signU } from './signs.js';
const C = c => new T.Color(c);
const SKIN = ['#f0c8a8', '#d9a074', '#a86f45', '#6f452a', '#4a2d1c'].map(C), SHIRT = ['#e8e6e0', '#1d2733', '#8d1f22', '#2c5b8a', '#c9a227', '#3c6b46', '#c46a86', '#6d6f73', '#d8713a', '#101113'].map(C), LEGS = ['#1b2230', '#33383f', '#5b4a38', '#0f1012', '#8a8273', '#27406b'].map(C), SWIM = ['#b23a48', '#2f6f9f', '#c9a13a', '#2f7f72', '#22252a', '#c96f45', '#d8d2c4', '#5a4b78'].map(C);
let geo, mat;
// aJ: 0 body, 1 and 2 right and left leg, 3 and 4 right and left arm. aK: 0 skin, 1 shirt, 2 trousers, 3 hair, 4 shoes. Fronts along -z, 1.76 m tall
function shape() {
  const L = [], put = (g, j, k) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count; g.setAttribute('aJ', new T.BufferAttribute(new Float32Array(n).fill(j), 1)); g.setAttribute('aK', new T.BufferAttribute(new Float32Array(n).fill(k), 1)); L.push(g); }, cap = (r0, r1, y0, y1, x, j, k, zs = 1, seg = 7) => { const g = new T.CylinderGeometry(r1, r0, y1 - y0, seg, 2).scale(1, 1, zs).translate(x, (y0 + y1) / 2, 0); put(g, j, k); };
  cap(.145, .155, .9, 1.14, 0, 0, 1, .66, 10); cap(.155, .182, 1.14, 1.37, 0, 0, 1, .62, 10); put(new T.SphereGeometry(.182, 10, 7).scale(1, .58, .64).translate(0, 1.37, 0), 0, 1); for (const s of [1, -1]) put(new T.SphereGeometry(.066, 7, 5).translate(s * .185, 1.39, 0), s > 0 ? 3 : 4, 1); cap(.165, .15, .8, .98, 0, 0, 2, .68, 9); cap(.05, .05, 1.44, 1.56, 0, 0, 0); put(new T.SphereGeometry(.105, 9, 7).scale(.86, 1.16, .98).translate(0, 1.645, 0), 0, 0); put(new T.SphereGeometry(.113, 9, 6, 0, 7, 0, 1.75).scale(.9, 1.1, 1.03).rotateX(-.35).translate(0, 1.665, .012), 0, 3);
  for (const s of [1, -1]) { const j = s > 0 ? 1 : 2, x = s * .09; cap(.062, .086, .46, .88, x, j, 2); cap(.045, .06, .08, .48, x, j, 5); put(new T.BoxGeometry(.09, .08, .25).translate(x, .04, -.05), j, 4); const X = s * .215; cap(.038, .052, 1.12, 1.4, X, j + 2, 1, 1, 6); cap(.03, .037, .86, 1.13, X, j + 2, 0, 1, 6); put(new T.SphereGeometry(.043, 6, 4).translate(X, .83, 0), j + 2, 0); }
  return mergeGeometries(L);
}
function material() {
  const m = new T.MeshStandardMaterial({ roughness: .85, metalness: 0 }); m.onBeforeCompile = s => { s.uniforms.uNight = signU.uNight;
    // iA: phase of the step, length of the step (0 stands, 1 walks, 2 runs), bare legs, pose (1 lies down, 2 sits). iS, iT, iU: skin, shirt, trousers
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute float aJ,aK;attribute vec4 iA;attribute vec3 iS,iT,iU;varying vec3 vCol;
vec3 rx(vec3 p,float a,float y,float z){float c=cos(a),s=sin(a);p.y-=y;p.z-=z;return vec3(p.x,p.y*c-p.z*s+y,p.y*s+p.z*c+z);}
vec3 rn(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(p.x,p.y*c-p.z*s,p.y*s+p.z*c);}
void limb(inout vec3 p,inout vec3 n){float g=iA.y,w=min(g,1.),run=max(g-1.,0.);bool leg=aJ>.5&&aJ<2.5,arm=aJ>2.5;float sd=(aJ==1.||aJ==4.)?0.:3.14159,ph=iA.x+sd;
if(iA.w>1.5){if(leg){if(p.y<.47){p=rx(p,-1.35,.47,0.);n=rn(n,-1.35);}p=rx(p,1.5,.88,0.);n=rn(n,1.5);}if(arm){p=rx(p,.55,1.42,0.);n=rn(n,.55);}p.y-=.80;return;}
if(leg){float k=(.12*w+.95*run+.65*w)*max(0.,sin(ph+1.9))*smoothstep(.53,.41,p.y);p=rx(p,-k,.47,0.);n=rn(n,-k);float a=sin(ph)*(.42*w+.42*run);p=rx(p,a,.88,0.);n=rn(n,a);}
if(arm){float k=(.12+.12*w+1.25*run)*smoothstep(1.18,1.06,p.y);p=rx(p,k,1.12,0.);n=rn(n,k);float a=sin(ph)*(.36*w+.5*run);p=rx(p,a,1.42,0.);n=rn(n,a);}
if(!leg&&run>0.){p=rx(p,-.16*run,.88,0.);}p.y+=abs(cos(iA.x))*(.03*w+.06*run)-.03*w;
if(iA.w>.5){p=vec3(p.x,.14-p.z,p.y-.88);n=vec3(n.x,-n.z,n.y);}}`).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 pp_=position;limb(pp_,objectNormal);').replace('#include <begin_vertex>', 'vec3 transformed=pp_;vCol=aK<.5?iS:aK<1.5?iT:aK<2.5?iU:aK<3.5?mix(vec3(.02,.013,.008),vec3(.22,.13,.05),fract(iA.x*.0+iS.r*7.3+iT.b*3.1)*.7):aK<4.5?mix(vec3(.03),iS,iA.z):mix(iU,iS,iA.z);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCol;uniform float uNight;').replace('#include <color_fragment>', 'diffuseColor.rgb=vCol;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vCol*uNight*vec3(1.,.74,.45)*.04;'); };
  m.customProgramCacheKey = () => 'people'; return m;
}
export class People {
  constructor(n) { geo ||= shape(); mat ||= material(); this.n = n; const g = new T.BufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); const a = (k, w) => { const v = new T.InstancedBufferAttribute(new Float32Array(n * w), w); v.setUsage(T.DynamicDrawUsage); g.setAttribute(k, v); return v; }; this.A = a('iA', 4); this.S = a('iS', 3); this.Tt = a('iT', 3); this.U = a('iU', 3); const m = this.m = new T.InstancedMesh(g, mat, n); m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.name = 'people'; m.count = this.k = 0; this.M = new T.Matrix4(); }
  // How somebody looks, from a number between 0 and 1
  static look(r, where) { const p = (L, k) => L[Math.floor((r * k % 1) * L.length)], beach = where === 'beach'; return { skin: p(SKIN, 97), shirt: where === 'staff' ? C(r < .5 ? '#d8e01a' : '#f06a12') : beach ? r * 31 % 1 < .5 ? p(SKIN, 97) : p(SWIM, 53) : p(SHIRT, 53), legs: beach ? p(SWIM, 71) : where === 'staff' ? LEGS[0] : p(LEGS, 71), bare: beach || where === 'town' && r * 17 % 1 < .22 ? 1 : 0, tall: .92 + .14 * (r * 41 % 1) }; }
  begin() { this.k = 0; }
  add(x, y, z, h, o, phase, gait, pose = 0) { if (this.k >= this.n) return; const i = this.k++, c = Math.cos(h) * o.tall, s = Math.sin(h) * o.tall, e = this.m.instanceMatrix.array, q = i * 16; e[q] = c; e[q + 1] = 0; e[q + 2] = s; e[q + 3] = 0; e[q + 4] = 0; e[q + 5] = o.tall; e[q + 6] = 0; e[q + 7] = 0; e[q + 8] = -s; e[q + 9] = 0; e[q + 10] = c; e[q + 11] = 0; e[q + 12] = x; e[q + 13] = y; e[q + 14] = z; e[q + 15] = 1; const A = this.A.array, S = this.S.array, U = this.U.array, V = this.Tt.array; A[i * 4] = phase; A[i * 4 + 1] = gait; A[i * 4 + 2] = o.bare; A[i * 4 + 3] = pose; o.skin.toArray(S, i * 3); o.shirt.toArray(V, i * 3); o.legs.toArray(U, i * 3); }
  end() { const m = this.m; m.count = this.k; m.visible = this.k > 0; for (const a of [m.instanceMatrix, this.A, this.S, this.Tt, this.U]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.k * a.itemSize); a.needsUpdate = true; } }
}
