// The moving parts of helicopters: rotors with their masts and hubs, tail rotors, skids, and what hangs on the outside of each type.
// Everything turns with f.rpm and tilts with the disc from js/rotor.js. Body axes and metres as in airframe.js.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { V, M, loft, lathe, cyl } from './models.js';
import { rod, box } from './parts.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, PI = Math.PI;

// One blade along +x from the hub, twisted, with the leading edge towards -z (turning anticlockwise seen from above) and a coloured tip. sweep: how far the tip is swept back
function bladeG(R, c, { root = .14, twist = .16, sweep = 0, tip = '#d8b01c', col = '#1b1d1e', taper = 1, t = .11 } = {}) {
  const P = [], C = [], I = [], prof = [[-.25, 0], [-.18, .5], [0, .62], [.3, .42], [.75, 0], [.3, -.3], [0, -.42], [-.18, -.38]], N = 18, K = prof.length, a = new T.Color(col), e = new T.Color(tip), p = V();
  for (let i = 0; i <= N; i++) { const u = lerp(root, 1, i / N), cc = c * (u < root + .05 ? .55 : 1) * lerp(1, taper, u), th = twist * (.75 - u), back = sweep * c * Math.max(0, (u - .93) / .07), q = u > .955 ? e : a;
    for (const [z, y] of prof) { p.set(u * R, y * t * cc, z * cc).applyAxisAngle(V(1, 0, 0), th); P.push(p.x, p.y - R * .018 * u * u, p.z + back); C.push(q.r, q.g, q.b); }
    if (i < N) for (let k = 0; k < K; k++) { const m = i * K + k, n = i * K + (k + 1) % K; I.push(m, n, m + K, n, n + K, m + K); } }
  for (let k = 1; k < K - 1; k++) { const o = N * K; I.push(o, o + k, o + k + 1); I.push(0, k + 1, k); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
// What the eye sees of turning blades: each one smeared over the angle it covers while the picture is taken. The shade at a radius is the width of the blade over the length of the smear
const blur = (n, c, R) => new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { a: { value: 0 }, S: { value: .1 }, n: { value: n }, c: { value: c }, R: { value: R }, day: { value: 1 } },
  vertexShader: 'varying vec2 p;void main(){p=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'varying vec2 p;uniform float a,S,n,c,R,day;void main(){float r=length(p),w=6.2831853/n,t=mod(atan(p.y,p.x),w),s=min(S,w),e=s*.3;float k=smoothstep(0.,e,t)*(1.-smoothstep(s-e,s,t));float even=c*n/(6.2831853*r),one=min(1.,c/(r*s*.7))*k;float f=mix(one,even,.45);vec3 q=mix(vec3(.055),vec3(.35,.28,.05),step(R*.955,r));gl_FragColor=vec4(q*(.25+.75*day),min(.75,f*1.25)*a);}' });

// A whole rotor that turns about y. o.hub: what the middle looks like. Returns the group; set(rpm, angle, load) moves it
function rotor(b, R, n, c, o = {}) {
  const g = new T.Group(), m = (b.m.rblade ||= M(0xffffff, .55, .1, { vertexColors: true, transparent: true, side: T.DoubleSide })).clone(), metal = b.m.strut || (b.m.strut = M('#6d7275', .45, .6)), dark = b.m.rhub ||= M('#2c3032', .5, .4), B = [], G = bladeG(R, c, o), k = o.k || R * .03; if (o.cw) G.scale(1, 1, -1), G.index.array.reverse();
  const grip = []; // hub: a plate, a grip for each blade and a cap
  for (let i = 0; i < n; i++) { const h = new T.Group(), me = new T.Mesh(G, m); me.castShadow = true; h.rotation.y = i * 2 * PI / n; h.add(me); g.add(h); B.push(h); const q = new T.Matrix4().makeRotationY(h.rotation.y), x0 = k * .6, x1 = R * (o.root || .14) + c * .25, l = x1 - x0;
    grip.push(box(l, k * .5, k * .9, x0 + l / 2, 0, 0).applyMatrix4(q)); if (!o.tail) { grip.push(cyl(k * .34, k * .34, k * .9, 10).translate(x0 + l * .35, 0, 0).applyMatrix4(q)); if (n > 2) grip.push(cyl(k * .1, k * .1, l * .45, 6).rotateZ(PI / 2).translate(x0 + l * .7, k * .05, k * .75).applyMatrix4(q)); } }
  const mid = [cyl(k * 1.15, k * 1.15, k * .45, 20)]; if (!o.tail) mid.push(cyl(k * .5, k * .7, k * .8, 16).translate(0, k * .5, 0)); const add = (l, mt) => { const me = new T.Mesh(mergeGeometries(l), mt); me.castShadow = true; g.add(me); }; add(grip, dark); add(mid, metal);
  if (o.bar) { const L = R * .19, a = V(0, k * 1.1, -L), e = V(0, k * 1.1, L); add([rod(a, e, .022, 8), ...[-1, 1].map(q => cyl(.06, .06, .3, 10).rotateX(PI / 2).translate(0, k * 1.1, q * L))], metal); } // the stabilizer bar with its two weights
  const disc = new T.Mesh(new T.RingGeometry(R * (o.root || .14), R, 72, 1).rotateX(-PI / 2), blur(n, c, R)); disc.renderOrder = 27; g.add(disc);
  let ang = o.at ?? .4; g.userData.set = (v, om, dt, cone, gone) => { g.visible = !gone; ang = (ang + v * om * dt * (o.cw ? -1 : 1)) % (2 * PI); g.rotation.y = ang; const q = clamp((v - .12) * 5, 0, 1); m.opacity = 1 - q * .88; B.forEach(h => { if (h.children[0]) h.children[0].rotation.z = cone; /* a blade that broke off has left its holder */ }); disc.visible = q > .01; disc.material.uniforms.a.value = q; disc.material.uniforms.S.value = Math.max(.05, v * om / 55); disc.scale.z = o.cw ? -1 : 1; disc.position.y = R * cone * .6; };
  return g;
}

export function rotors(b, s, { z0, X, hh, lite }) {
  const H = s.heli, id = s.id, tip = s.row.c === 'ga' ? '#c23b2e' : '#d8b01c', k = H.stiff ? H.R * .034 : H.R * .03, sec = m => { const B = X.body; let i = 0; while (i < B.length - 2 && m > B[i + 1][0]) i++; const t = clamp((m - B[i][0]) / (B[i + 1][0] - B[i][0]), 0, 1); return j => lerp(B[i][j], B[i + 1][j], t); };
  const gone = (f, n) => f.body?.prop?.[n] === 0 || f.body?.prop?.[n] < .01, main = (y, z, n, o = {}) => { const sb = b.sub(0, y, z, (g, f, t, dt) => { g.rotation.x = f.fa || 0; g.rotation.z = -(f.fb || 0); const v = f.rpm ?? 0; G.userData.set(v, H.om, dt, clamp(v * 1.4 - .1, 0, 1) * (.02 + .03 * clamp(f.nz ?? 1, 0, 2)), gone(f, n)); }), G = rotor(sb, H.R, H.n, H.c, { k, root: H.n === 2 ? .1 : .15, tip, cw: o.cw, bar: id === 'uh1' || id === 'b47', sweep: /uh60|ah64|h145|tiger|lynx|ah1z|aw139/.test(id) ? .7 : 0, at: o.at }); G.position.set(0, y, z); sb.root.add(G); };
  const mast = (y0, y, z, r) => { b.add(cyl(r, r * 1.15, y - y0, 16).translate(0, (y + y0) / 2, z), 'metal'); b.add(cyl(k * 1.35, k * 1.35, .05, 24).translate(0, lerp(y0, y, .62), z), 'dark'); for (let i = 0; i < Math.min(H.n, 4); i++) { const a = i * 2 * PI / Math.min(H.n, 4) + .3; b.add(rod(V(Math.cos(a) * k * 1.25, lerp(y0, y, .62), z + Math.sin(a) * k * 1.25), V(Math.cos(a) * k * 1.1, y - .02, z + Math.sin(a) * k * 1.1), .014, 6), 'metal'); } };
  b.m.metal ||= M('#8f9698', .35, .8); const [hy, hz] = H.hub, tops = z => { let y = -9; const m = z - z0, [Y, , v] = [sec(m)(1), 0, sec(m)(3)]; y = Y + v; for (const o of X.lo) { const S = o.L; if (Math.abs(S[0][1]) > .05 || m < S[0][0] || m > S.at(-1)[0]) continue; let i = 0; while (i < S.length - 2 && m > S[i + 1][0]) i++; const t = (m - S[i][0]) / (S[i + 1][0] - S[i][0]); y = Math.max(y, lerp(S[i][2], S[i + 1][2], t) + lerp(S[i][4], S[i + 1][4], t)); } return y; };
  mast(tops(hz) - .15, hy, hz, H.R * .0135 + .02); main(hy, hz, 0, { cw: H.cw });
  if (H.hub2) { const [y, z] = H.hub2; if (H.coax) b.add(cyl(.15, .17, y - hy, 20).translate(0, (y + hy) / 2, z), 'metal'); else mast(tops(z) - .15, y, z, .14); main(y, z, 1, { cw: !H.cw, at: .4 + PI / H.n }); }
  if (H.tr) { const [x, y, z, r, n] = H.tr, sd = Math.sign(x) || 1, sb = b.sub(x, y, z, (g, f, t, dt) => G.userData.set(f.rpm ?? 0, H.om * H.R / r * .95, dt, 0, gone(f, 1))), c = H.fan ? r * .2 : r * (n > 3 ? .17 : .2), G = rotor(sb, r, n, c, { tail: 1, root: H.fan ? .3 : .16, k: r * .09, tip, twist: .1, at: .5 }), w = new T.Group(); w.add(G); w.rotation.z = PI / 2; if (/uh60|ch53/.test(id)) w.rotation.z = PI / 2 + Math.sign(x) * .35; w.position.set(x, y, z); sb.root.add(w);
    if (H.fan) { const pr = []; for (const [a, q] of [[-.2, r * 1.12], [-.13, r * 1.03], [.13, r * 1.03], [.2, r * 1.12], [.19, r * 1.3], [.1, r * 1.5], [-.1, r * 1.5], [-.19, r * 1.3], [-.2, r * 1.12]]) pr.push([a, q]); b.add(lathe(pr, 48).rotateY(PI / 2).translate(0, y, z), 'fin'); b.add(cyl(r * .27, r * .27, .3, 20).rotateZ(PI / 2).translate(0, y, z), 'dark'); for (let i = 0; i < 9; i++) { const a = i * .698; b.add(box(.1, r * .8, .03, 0, r * .62, 0).applyMatrix4(new T.Matrix4().makeRotationX(a)).translate(.12, y, z), 'dark'); } }
    else { b.add(cyl(.05, .06, Math.abs(x), 12).rotateZ(PI / 2).translate(x / 2, y, z), 'metal'); b.add(new T.SphereGeometry(r * .13, 14, 10).scale(1.1, 1, 1.5).translate(x - sd * .2, y, z), 'fin'); } }
  if (!lite) dress(b, s, { z0, X, hh });
}
const pipe = (b, x, y, z, r, l, rx, ry, m = 'hot') => b.add(new T.CylinderGeometry(r, r * .95, l, 18, 1, true).rotateX(PI / 2).applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, 0)).setPosition(x, y, z)), m);
const ball = (b, x, y, z, r, m = 'glassd') => b.add(new T.SphereGeometry(r, 20, 14).translate(x, y, z), m);
const gun = (b, x, y, z, r, l, m = 'dark') => b.add(cyl(r, r, l, 10).rotateX(PI / 2).translate(x, y, z - l / 2), m);
// Exhausts, sensors, guns and steps of each type
const DRESS = {
  r44(b, z) { b.add(loft([[z(2.14), 1.05, .03, .5], [z(2.3), 1.05, .11, .62], [z(2.62), 1.05, .12, .62], [z(2.95), 1.05, .02, .5]], { rings: 14, seg: 20 }), 'body2'); pipe(b, .3, -.72, z(3.1), .04, .3, .9, 0); },
  h145(b, z) { for (const q of [1, -1]) pipe(b, q * .42, 1.0, z(5.95), .16, .7, -.2, q * .5); ball(b, 0, -1.12, z(1.4), .1); },
  uh1(b, z) { pipe(b, 0, 1.05, z(7.25), .24, .6, -.15, 0); b.add(cyl(.02, .02, .5, 8).rotateX(PI / 2).translate(0, .95, z(1.9)), 'metal'); },
  uh60(b, z) { for (const q of [1, -1]) { pipe(b, q * 1.04, .84, z(7.15), .25, .6, 0, q * .35); b.add(box(.5, .05, .3, q * 1.3, -1.05, z(3.1)), 'dark'); } gun(b, .12, -1.12, z(.75), .03, .25); },
  ah64(b, z) { // night sights in the nose, the cannon under the cockpit, the radar dome over the rotor and boxed exhausts
    b.add(cyl(.19, .19, .34, 20).translate(0, -.1, z(.42)), 'body2'); ball(b, 0, .12, z(.42), .15, 'body2'); b.add(box(.16, .12, .04, 0, .12, z(.28)), 'glassd'); for (const q of [1, -1]) { b.add(box(.2, .32, .36, q * .24, -.5, z(.2)), 'body2'); b.add(box(.14, .2, .02, q * .24, -.48, z(.01)), 'glassd'); }
    b.add(cyl(.2, .24, .3, 16).translate(0, -1.0, z(2.5)), 'dark'); b.add(box(.2, .18, .9, 0, -1.2, z(2.55)), 'dark'); gun(b, 0, -1.2, z(2.1), .035, 1.3, 'metal'); b.add(cyl(.05, .05, .12, 12).rotateX(PI / 2).translate(0, -1.2, z(.86)), 'dark');
    b.add(cyl(.09, .12, .55, 14).translate(0, 2.2, z(4.9)), 'metal'); b.add(lathe([[-.2, .01], [-.19, .4], [-.1, .56], [.08, .58], [.18, .42], [.24, .2], [.26, .01]], 36).rotateX(-PI / 2).translate(0, 2.62, z(4.9)), 'body2');
    for (const q of [1, -1]) for (let i = 0; i < 3; i++) b.add(box(.3, .42, .16, q * 1.2, .78, z(6.75 + i * .24), 0, q * .5), 'hot'); },
  mi24(b, z) { for (const q of [1, -1]) { pipe(b, q * .95, 1.18, z(8.0), .27, .75, 0, q * 1.15); ball(b, q * .46, 1.28, z(3.82), .24, 'body2'); }
    b.add(loft([[z(.55), -1.16, .06, .06], [z(.7), -1.2, .18, .2], [z(1.5), -1.25, .18, .2], [z(1.75), -1.2, .06, .08]], { rings: 12, seg: 16 }).translate(.42, 0, 0), 'body2'); ball(b, .42, -1.2, z(.66), .13); b.add(loft([[z(.7), -1.1, .05, .05], [z(.85), -1.1, .1, .12], [z(1.5), -1.1, .1, .1]], { rings: 10, seg: 14 }).translate(-.42, 0, 0), 'body2'); // sight and guidance aerial
    b.add(new T.SphereGeometry(.25, 20, 12).translate(0, -1.14, z(.95)), 'body2'); for (let i = 0; i < 4; i++) gun(b, Math.cos(i * PI / 2 + .78) * .035, -1.22 + Math.sin(i * PI / 2 + .78) * .035, z(.78), .014, .75, 'metal'); b.add(cyl(.018, .025, 1.5, 8).rotateX(PI / 2).translate(.3, .15, z(.5)), 'metal'); },
  ch47(b, z) { for (const q of [1, -1]) pipe(b, q * 1.18, 1.35, z(14.45), .32, .6, 0, q * .2); b.add(cyl(.02, .03, 1.4, 8).rotateX(PI / 2).translate(.4, -.6, z(-.35)), 'metal'); },
  md5(b, z) { pipe(b, 0, .1, z(3.55), .13, .5, .1, 0); },
  b47(b, z) { b.add(cyl(.09, .11, 1.0, 14).translate(0, .95, z(2.6)), 'metal'); pipe(b, .3, .1, z(3.2), .05, .5, -.3, .5); for (const q of [1, -1]) b.add(rod(V(q * .5, .4, z(2.9)), V(q * .1, .0, z(2.9)), .02, 8), 'metal'); },
  b206(b, z) { for (const q of [1, -1]) pipe(b, q * .16, 1.02, z(3.75), .09, .35, -.9, q * .5); },
  h125(b, z) { pipe(b, 0, .9, z(5.6), .2, .7, -.15, 0); },
  aw139(b, z) { for (const q of [1, -1]) pipe(b, q * .55, 1.1, z(7.5), .18, .7, -.1, q * .5); ball(b, 0, -1.1, z(1.0), .15); },
  mi8(b, z) { for (const q of [1, -1]) pipe(b, q * .98, 1.3, z(7.4), .28, .7, 0, q * 1.1); b.add(cyl(.02, .03, 1.1, 8).rotateX(PI / 2).translate(.4, .5, z(.35)), 'metal'); b.add(loft([[z(13.2), .2, .05, .05], [z(13.4), .2, .35, .12, 3], [z(14.6), .28, .35, .12, 3], [z(14.8), .3, .05, .05]], { rings: 10, seg: 16 }), 'body2'); },
  ah1z(b, z) { ball(b, 0, -.42, z(.1), .24, 'body2'); b.add(box(.2, .18, .04, 0, -.42, z(-.13)), 'glassd'); b.add(cyl(.2, .24, .25, 18).translate(0, -.95, z(1.5)), 'body2'); for (let i = 0; i < 3; i++) gun(b, Math.cos(i * 2.09) * .04, -1.02 + Math.sin(i * 2.09) * .04, z(1.4), .017, 1.35, 'metal'); b.add(cyl(.065, .065, .06, 14).rotateX(PI / 2).translate(0, -1.02, z(.45)), 'dark'); for (const q of [1, -1]) pipe(b, q * .78, .96, z(7.95), .24, .6, 0, q * .5); },
  ch53(b, z) { for (const q of [1, -1]) pipe(b, q * 1.6, 1.35, z(10.1), .34, .7, 0, q * .5); pipe(b, -.75, 2.1, z(10.9), .32, .7, -.1, -.5); b.add(cyl(.05, .07, 2.6, 10).rotateX(PI / 2).translate(.95, -1.15, z(-.5)), 'metal'); b.add(cyl(.09, .09, .3, 12).rotateX(PI / 2).translate(.95, -1.15, z(-1.85)), 'metal'); },
  tiger(b, z) { b.add(box(.3, .3, .34, 0, 1.32, z(4.3)), 'body2'); b.add(box(.22, .18, .03, 0, 1.34, z(4.12)), 'glassd'); b.add(cyl(.17, .2, .25, 18).translate(0, -.92, z(1.5)), 'body2'); gun(b, 0, -1.0, z(1.5), .033, 1.5, 'metal'); b.add(cyl(.055, .055, .14, 12).rotateX(PI / 2).translate(0, -1.0, z(.02)), 'dark'); for (const q of [1, -1]) pipe(b, q * .78, .98, z(7.9), .22, .6, -.5, q * .6); },
  lynx(b, z) { for (const q of [1, -1]) pipe(b, q * .34, 1.02, z(6.5), .17, .6, -.2, q * .35); },
  s64(b, z) { for (const q of [1, -1]) pipe(b, q * .68, .98, z(9.2), .3, .7, 0, q * .5); b.add(box(.16, .22, .16, 0, -1.4, z(7.6)), 'dark'); b.add(box(.9, .7, .05, 0, -.75, z(3.42)), 'glassd'); },
  ka52(b, z) { for (const q of [1, -1]) pipe(b, q * 1.16, .76, z(7.9), .26, .6, 0, q * .7); ball(b, 0, -.9, z(1.15), .24); b.add(cyl(.2, .2, .14, 18).translate(0, -.78, z(1.15)), 'body2'); ball(b, 0, .46, z(1.35), .15);
    b.add(box(.34, .42, 1.5, 1.02, -.42, z(5.1)), 'body2'); gun(b, 1.08, -.46, z(4.4), .04, 1.9, 'metal'); b.add(cyl(.065, .065, .2, 12).rotateX(PI / 2).translate(1.08, -.46, z(2.5)), 'dark'); b.add(cyl(.2, .2, .12, 20).translate(0, 3.62, z(5.4)), 'dark'); },
  mi26(b, z) { for (const q of [1, -1]) pipe(b, q * 1.62, 2.65, z(11.3), .45, .9, 0, q * .8); for (const q of [1, -1]) b.add(cyl(.02, .03, 1.1, 8).rotateX(PI / 2).translate(q * .5, -.6, z(.2)), 'metal'); },
};
function dress(b, s, { z0 }) { b.m.hot ||= M('#3a342f', .7, .5, { side: T.DoubleSide }); DRESS[s.id]?.(b, m => z0 + m); }

// Two long tubes under two bent cross tubes, which spring a little under the weight
export function skids(b, s, o) {
  const G = s.gear, t = Math.abs(G.mains[0][0]), zf = G.mains[0][1], zr = G.nose[1], r = s.L > 12 ? .055 : .04, y = G.y + r, span = zr - zf, L = new T.Group(), list = [], foot = [], m = b.m; b.root.add(L);
  const path = (P, rr) => { const c = new T.CatmullRomCurve3(P, false, 'catmullrom', .35); return new T.TubeGeometry(c, 28, rr, 10); };
  for (const q of [1, -1]) { foot.push(path([V(q * t, y + .3, zf - .62), V(q * t, y + .1, zf - .42), V(q * t, y, zf - .12), V(q * t, y, zf + span * .5), V(q * t, y, zr), V(q * t, y, zr + .35)], r)); foot.push(box(.05, .03, span * .55, q * t, y - r, zf + span * .5)); }
  const top = (o.hh || .7) * -.72, at = [zf + span * .1, zf + span * .86]; for (const z of at) { const e = [V(-t, y, z), V(-t * .9, lerp(y, top, .55), z), V(-t * .45, top - .04, z), V(0, top, z), V(t * .45, top - .04, z), V(t * .9, lerp(y, top, .55), z), V(t, y, z)]; list.push(path(e, r * .95)); }
  for (const g of [...foot, ...list]) { const me = new T.Mesh(g, s.row.paint?.[0] === 'mil' ? m.body2 : m.strut || (m.strut = M('#6d7275', .45, .6))); me.castShadow = me.receiveShadow = true; L.add(me); }
  const E = { g: L, sl: L, n: 1, ns: [0, 1, 2], x: 0, z: zf, r: .05, v: 0 }; E.move = f => { const c = f.contacts; L.position.y = clamp(((c[0]?.d || 0) + (c[1]?.d || 0) + (c[2]?.d || 0)) / 3, 0, .12) * .8; }; (b.gear ||= []).push(E);
}
