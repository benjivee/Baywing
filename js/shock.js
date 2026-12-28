// The sound barrier as seen and heard: the vapour cone around Mach 1, and the boom that arrives with the Mach cone.
import * as T from 'three';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), N = 40;
export class Shock {
  constructor(scene) {
    // A flared skirt of cloud: thin where the air starts to expand, thickest at the shock that ends it. Unit size, z runs aft.
    const pts = Array.from({ length: 15 }, (_, i) => { const t = i / 14; return new T.Vector2(.2 + .8 * Math.pow(t, .85), t); }), g = new T.LatheGeometry(pts, N).rotateX(Math.PI / 2);
    this.u = { uA: { value: 0 }, uT: { value: 0 }, c: { value: new T.Color(1, 1, 1) } };
    this.me = new T.Mesh(g, new T.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: T.DoubleSide,
      vertexShader: 'varying float t,a;varying vec3 n,v;void main(){t=uv.y;a=uv.x*6.2832;vec4 m=modelViewMatrix*vec4(position,1.);v=m.xyz;n=normalMatrix*normal;gl_Position=projectionMatrix*m;}',
      fragmentShader: `varying float t,a;varying vec3 n,v;uniform float uA,uT;uniform vec3 c;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){vec2 q=vec2(cos(a),sin(a))*2.6;float k=ns(q+vec2(t*3.-uT*9.,3.))*.6+ns(q*2.7+vec2(7.,t*9.-uT*21.))*.4;
float edge=smoothstep(1.,.93,t),f=1.-abs(dot(normalize(n),normalize(v)));
float o=(.10*smoothstep(0.,.3,t)+.5*pow(t,3.))*edge*(.25+1.3*k)*(.5+.6*f)*uA;if(o<.004)discard;gl_FragColor=vec4(c*(.8+.35*k),min(o,.8));}` }));
    this.me.frustumCulled = false; this.me.renderOrder = 28; this.me.visible = false; scene.add(this.me); this.v = new T.Vector3(); this.w = new T.Vector3(); this.a = 0; this.reset();
  }
  reset() { this.inside = null; this.wait = 0; }
  // Damp air makes the cloud, so it is strongest low down and under cloud, and fades with height.
  update(f, on, dt, sky) {
    const s = f.s, m = f.mach, damp = clamp(1.15 - f.pos.y / 9000, .12, 1) * (.75 + .5 * Math.min(1, sky.w.cov || 0)), want = on && !f.onGround ? clamp((m - .93) / .05, 0, 1) * clamp((1.09 - m) / .06, 0, 1) * damp : 0;
    this.a += (want - this.a) * (1 - Math.exp(-dt * 5)); if (!on) this.a = 0; this.me.visible = this.a > .01; if (!this.me.visible) return;
    const L = .25 + sky.dir.intensity * .28, h = sky.hemi.color, d = sky.dir.color; this.u.c.value.setRGB(h.r * 1.9 + d.r * L, h.g * 1.9 + d.g * L, h.b * 1.9 + d.b * L); this.u.uA.value = this.a; this.u.uT.value += dt;
    const z0 = s.geo?.z0 ?? -s.L * .52, R = Math.max(s.w * 1.5, Math.min(s.b * .44, s.L * .3)), len = s.L * .46; // the shock moves aft as the speed builds
    this.me.quaternion.copy(f.q); this.me.scale.set(R, R, len); this.me.position.copy(f.pos).addScaledVector(f.f, -(z0 + s.L * (.2 + clamp((m - .95) * 1.6, 0, .2))));
  }
  // Is the listener inside the Mach cone? Outside it, a supersonic aircraft is silent. The moment the cone sweeps past is the boom.
  listen(f, cam, view, dt, snd) {
    this.wait -= dt; if (view === 'cockpit') { this.inside = true; return 1; } const m = f.mach; let inside = true;
    if (m > 1) { const v = this.v.copy(f.vel).normalize(), r = this.w.copy(cam.position).sub(f.pos), aft = -r.dot(v), side = Math.sqrt(Math.max(0, r.lengthSq() - aft * aft)); inside = aft > side * Math.sqrt(m * m - 1); }
    const was = this.inside, chase = view === 'chase' || view === 'orbit'; this.inside = inside; const d = Math.max(30, cam.position.distanceTo(f.pos));
    // The camera that flies along meets the cone as it forms, at Mach 1 itself.
    const met = chase ? m > 1 && this.m <= 1 && this.m > .5 : was === false && inside && m > .98; this.m = m;
    if (dt && met && this.wait <= 0) { this.wait = 4; snd.sonic(clamp(Math.pow(60 / d, .55) * Math.pow(f.s.L / 15, .4), .05, 1.3), f.s.L); if (d < 600) f.shake = Math.max(f.shake, .5); }
    return chase || inside ? 1 : 0;
  }
}
