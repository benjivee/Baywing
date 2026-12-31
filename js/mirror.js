// Wet ground: puddles that gather in the hollows of roads, aprons and runways, rings from falling rain, and a real reflection of
// what stands near the camera. The reflection is the scene drawn once more from below the ground, without the land itself.
import * as T from 'three';
const FRONT = 3; // the layer of glass and propellers (models.js)
export const mirU = { tMir: { value: null }, uMir: { value: new T.Matrix4() }, uMirK: { value: new T.Vector2(0, 0) }, uRain: { value: 0 } };
// Needs uDet, uWet, uSnow, uZen, uHor, uSunDir, uSunCol and uTime in the shader. P: place in the scene. G: the same place in ground coordinates that never jump
export const WET_GLSL = `uniform sampler2D tMir;uniform mat4 uMir;uniform vec2 uMirK;uniform float uRain;
float puddle(vec2 G){float n=texture2D(uDet,G/71.).r*.40+texture2D(uDet,G.yx/23.+.31).r*.42+texture2D(uDet,G/6.7).r*.18,lim=.585-.115*uWet;return smoothstep(lim,lim+.028,n)*smoothstep(.2,.65,uWet)*(1.-uSnow);}
vec2 ring(vec2 q,float t){vec2 c=floor(q),f=fract(q)-.5;float h=fract(sin(dot(c,vec2(12.98,78.23)))*43758.5),k=fract(t*(.9+.5*h)+h*7.);vec2 o=(vec2(h,fract(h*57.3))-.5)*.5,d=f-o;float l=length(d),w=l-k*.42;return d/max(l,.01)*sin(w*60.)*exp(-w*w*900.)*(1.-k);}
vec3 wetGround(vec3 lit,vec3 P,vec2 G,float pd){
if(uWet<.04)return lit;vec3 V=cameraPosition-P;float d=length(V);V/=d;
vec2 sl=(texture2D(uDet,G/1.7).gb-.5)*mix(.16,.010,pd)*exp(-d/140.)+(texture2D(uDet,G/13.+uTime*.004).gb-.5)*mix(.03,.012,pd);
if(uRain>.01&&d<70.)sl+=(ring(G*1.6,uTime)+ring(G.yx*2.3+3.7,uTime*1.2))*uRain*mix(.05,.22,pd)*exp(-d/22.);
vec3 N=normalize(vec3(sl.x,1.,sl.y));float nv=max(dot(N,V),.012),F=.025+.975*pow(1.-nv,mix(4.6,3.3,pd));vec3 R=reflect(-V,N);R.y=abs(R.y);
vec3 sky=mix(uHor,uZen,pow(clamp(R.y,0.,1.),.45));float su=max(dot(normalize(R*vec3(1.,.55,1.)),normalize(uSunDir*vec3(1.,.55,1.))),0.);sky+=uSunCol*(pow(su,mix(24.,420.,pd))*mix(.10,1.6,pd)+pow(su,6.)*.035)*step(0.,uSunDir.y);
if(uMirK.x>0.){vec4 q=uMir*vec4(P,1.);vec2 u=q.xy/q.w+N.xz*vec2(.35,.7);vec4 m=textureLod(tMir,u,mix(3.6,.6,pd)+min(2.,length(sl)*8.));float k=uMirK.x*(1.-smoothstep(2.,7.,abs(P.y-uMirK.y)))*step(0.,q.w)*smoothstep(0.,.03,min(min(u.x,1.-u.x),min(u.y,1.-u.y)));sky=sky*(1.-m.a*k)+m.rgb*k;}
return mix(lit*(1.-.45*pd*uWet),sky,clamp(F*mix(.42,1.,pd),0.,1.)*smoothstep(.04,.5,uWet)*(1.-.8*uSnow));}
`;
const V3 = () => new T.Vector3();
export class Mirror {
  constructor(renderer) { this.r = renderer; this.cam = new T.PerspectiveCamera(); this.cam.layers.enable(FRONT); this.plane = new T.Plane(); this.a = V3(); this.b = V3(); this.v4 = new T.Vector4(); this.q = new T.Vector4(); }
  size(w, h) { if (this.rt && this.rt.width === w && this.rt.height === h) return; this.rt?.dispose(); this.rt = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter }); mirU.tMir.value = this.rt.texture; }
  off() { mirU.uMirK.value.x = 0; }
  // y: height of the wet ground. k: size of the picture, as a share of the screen. hide: what is left out of it
  draw(scene, cam, y, k, w, h, hide) {
    const r = this.r, c = this.cam, p = cam.position; if (!k || p.y - y < .15) return this.off(); this.size(Math.max(64, Math.round(w * k)), Math.max(64, Math.round(h * k)));
    c.position.set(p.x, 2 * y - p.y, p.z); cam.getWorldDirection(this.a); this.a.y *= -1; this.b.set(0, 1, 0).applyQuaternion(cam.quaternion); this.b.y *= -1; c.up.copy(this.b).negate(); c.lookAt(this.a.add(c.position)); c.up.set(0, 1, 0);
    // A camera cannot turn left into right, so the picture comes out turned round and the matrix below undoes it
    c.near = cam.near; c.far = Math.min(cam.far, 2600); c.fov = Math.atan(Math.tan(cam.fov * Math.PI / 360) * 1.2) * 360 / Math.PI; c.aspect = cam.aspect; c.zoom = cam.zoom; c.updateProjectionMatrix(); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    mirU.uMir.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // Nothing below the ground may show: the near plane is laid into it
    this.plane.set(this.a.set(0, 1, 0), -y - .02).applyMatrix4(c.matrixWorldInverse); const P = this.v4.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant), e = c.projectionMatrix.elements, q = this.q; q.set((Math.sign(P.x) + e[8]) / e[0], (Math.sign(P.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); P.multiplyScalar(2 / P.dot(q)); e[2] = P.x; e[6] = P.y; e[10] = P.z + 1; e[14] = P.w; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const L = hide.filter(o => o?.visible), auto = r.shadowMap.autoUpdate, need = r.shadowMap.needsUpdate, mw = scene.matrixWorldAutoUpdate; for (const o of L) o.visible = false; r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false; mirU.uMirK.value.set(0, y); mirU.tMir.value = null; const t = r.getRenderTarget(); r.setRenderTarget(this.rt); r.setClearColor(0, 0); r.clear(); r.render(scene, c); r.setRenderTarget(t); for (const o of L) o.visible = true; r.shadowMap.autoUpdate = auto; r.shadowMap.needsUpdate = need; scene.matrixWorldAutoUpdate = mw; mirU.tMir.value = this.rt.texture; mirU.uMirK.value.set(1, y);
  }
}
