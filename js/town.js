// Towns: roads and streets that lie on the land, and the shapes that buildings are put together from.
import { mirU, WET_GLSL } from './mirror.js';
import * as T from 'three';
import { WIDE_GLSL } from './gfx.js';
const hash = v => { const s = Math.sin(v * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// ---- Roads: ribbons laid over the ground, built cell by cell around the camera ----
const CELL = 4096;
export class Roads {
  constructor(world, v) {
    this.w = world; this.group = new T.Group(); world.group.add(this.group); this.cells = new Map(); const S = world.S, n = v.getUint32(0, true); let o = 4;
    for (let i = 0; i < n; i++) { const w = v.getUint16(o, true) / 10, c = v.getUint16(o + 2, true), P = []; o += 4; for (let k = 0; k < c; k++, o += 4) P.push([v.getUint16(o, true) / 65535 * S - S / 2, v.getUint16(o + 2, true) / 65535 * S - S / 2]); this.add(P, w, w === 9); }
    const mat = (walk) => { const m = new T.MeshLambertMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: walk ? -1.5 : -2.5, polygonOffsetUnits: walk ? -10 : -18 }), u = world.u; m.onBeforeCompile = s => { Object.assign(s.uniforms, { uDet: u.uDet, uWet: u.uWet, uSnow: u.uSnow, uNight: u.uNight, uHor: u.uHor, uSunDir: u.uSunDir, uSunCol: u.uSunCol, tLit: u.tLit, uS: u.uS, tSurf: u.tSurf, uTime: u.uTime, uZen: u.uZen }, mirU, world.wide.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iR;varying vec4 vR;varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=iR;vW=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vR;varying vec3 vW;uniform sampler2D uDet,tLit;uniform highp sampler2DArray tSurf;uniform float uWet,uSnow,uNight,uS;uniform vec3 uHor,uSunDir,uSunCol,uZen;uniform float uTime;vec3 glow;\n' + WIDE_GLSL + WET_GLSL).replace('#include <map_fragment>', `
float hw=abs(vR.z),s=abs(vR.x),d=distance(vW,cameraPosition),n1=texture2D(uDet,vW.xz/37.).r,n2=texture2D(uDet,vW.xz/5.3).r,px=fwidth(vR.x)*1.2+.01;bool town=vR.z>0.;float L=vR.w,ends=min(vR.y,L-vR.y);vec4 pv=mix(vec4(.5),texture(tSurf,vec3(vW.xz/2.3,5.)),exp(-d/60.));vec3 c;
${walk ? `c=mix(vec3(.27,.262,.245),vec3(.235,.23,.215),n1)*(.85+.3*n2);vec2 j=abs(fract(vR.xy/1.5)-.5)*1.5;c*=1.-.3*exp(-d/50.)*(1.-smoothstep(.02,.05,min(j.x,j.y)));if(!town){c=vec3(.21,.18,.13)*(.7+.6*n2);if(s>hw+.6+n1*2.2)discard;}else c*=1.-.5*smoothstep(.35,.0,abs(s-hw-.1));` : `c=mix(vec3(.066,.066,.068),vec3(.105,.103,.10),n1*.7+n2*.3);
// Darker where tyres run, patched here and there, and painted lines that stop before a crossing
c*=1.-.12*smoothstep(.9,.2,abs(abs(s-hw*.5)-.8));c*=step(.93,texture2D(uDet,floor(vW.xz/6.)/41.).g)*-.25+1.;float far=clamp(.16/px,0.,1.),in_=smoothstep(9.,11.,ends)+float(!town);
float ln=smoothstep(.09+px,.09,abs(vR.x))*step(fract(vR.y/9.),.45);if(hw>5.)ln=max(ln*0.+smoothstep(.09+px,.09,abs(abs(vR.x)-.22)),smoothstep(.08+px,.08,abs(s-hw*.5))*step(fract(vR.y/9.),.4));if(!town||hw>5.)ln=max(ln,smoothstep(.08+px,.08,abs(s-hw+.35)));c=mix(c,vec3(.52,.51,.47),ln*far*min(in_,1.)*.85*(.6+.4*n2));
if(town&&hw>4.){float z=smoothstep(4.6,4.8,ends)*smoothstep(8.,7.8,ends)*step(.5,fract(vR.x/1.1));c=mix(c,vec3(.5),z*.8*clamp(.4/px,0.,1.));}`}
c*=1.+(pv.b-.5)*1.1;c*=1.-.45*uWet;c=mix(c,vec3(.66,.70,.76),uSnow*${walk ? '.85' : '.5*smoothstep(.35,.7,n1*.6+n2*.4+.2*smoothstep(.5,1.,s/hw))'});diffuseColor.rgb=c;
// Street lamps: a pool of light every 38 metres, on one side and then the other
float k=vR.y/38.,sd=mod(floor(k),2.)*2.-1.;vec2 q=vec2((fract(k)-.5)*38.,vR.x-sd*hw);glow=town?uNight*c*vec3(1.,.70,.38)*(1.5*exp(-dot(q,q)/70.)+.03):vec3(0.);`)
        .replace('#include <aomap_fragment>', 'vec2 li=texture2D(tLit,vW.xz/uS+.5).rg;reflectedLight.directDiffuse*=wsh(vW,vec3(0.,1.,0.))*li.r;reflectedLight.indirectDiffuse*=li.g;')
        .replace('#include <opaque_fragment>', '{vec3 V=normalize(cameraPosition-vW),H=normalize(V+uSunDir);float F=pow(1.-max(V.y,0.),5.);outgoingLight+=uHor*F*.08+uSunCol*pow(max(H.y,0.),40.)*.01*step(0.,uSunDir.y);}outgoingLight+=glow;outgoingLight=wetGround(outgoingLight,vW,vW.xz,puddle(vW.xz)' + (walk ? '*.45' : '') + ');\n#include <opaque_fragment>'); };
      m.customProgramCacheKey = () => 'road' + walk; return m; }; this.mat = [mat(true), mat(false)];
  }
  add(P, w, country) { const x = P[P.length >> 1], step = country ? 40 : 1e9; for (let i = 0; i < P.length - 1; i += country ? step : P.length - 1) { const q = P.slice(i, country ? i + step + 1 : undefined), m = q[q.length >> 1], k = Math.floor(m[0] / CELL) + '_' + Math.floor(m[1] / CELL); let c = this.cells.get(k); if (!c) this.cells.set(k, c = { x: (Math.floor(m[0] / CELL) + .5) * CELL, z: (Math.floor(m[1] / CELL) + .5) * CELL, list: [] }); c.list.push([q, w, country]); } void x; }
  build(c) {
    const Y = (x, z) => this.w.height(x, z), B = [[], []], A = [[], []], I = [[], []];
    for (const [P, w, country] of c.list) {
      const Q = []; let t = 0; for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 11)); for (let k = 0; k < n; k++) Q.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, t + l * k / n]); t += l; } Q.push([...P[P.length - 1], t]);
      for (const f of [0, 1]) { const W = f ? w / 2 : w / 2 + 3, k0 = B[f].length / 3; Q.forEach((p, i) => { const a = Q[Math.max(0, i - 1)], b = Q[Math.min(Q.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; for (const s of [-1, 1]) { const x = p[0] + nx * W * s, z = p[1] + nz * W * s; B[f].push(x, Math.max(Y(x, z), Y(p[0], p[1]) - .4) + (f ? .30 : .22), z); A[f].push(W * s, p[2], country ? -w / 2 : w / 2, t); } if (i) { const k = k0 + i * 2 - 2; I[f].push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }); }
    }
    c.m = [0, 1].map(f => { const g = new T.BufferGeometry(), n = B[f].length / 3, N = new Float32Array(n * 3); for (let i = 1; i < N.length; i += 3) N[i] = 1; g.setAttribute('position', new T.Float32BufferAttribute(B[f], 3)); g.setAttribute('normal', new T.BufferAttribute(N, 3)); g.setAttribute('iR', new T.Float32BufferAttribute(A[f], 4)); g.setIndex(I[f]); g.computeBoundingSphere(); const m = new T.Mesh(g, this.mat[f]); m.matrixAutoUpdate = false; m.receiveShadow = true; m.renderOrder = f + 1; this.group.add(m); return m; });
  }
  // Is there a street within 25 m of a point?
  near(x, z) { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const c = this.cells.get((Math.floor(x / CELL) + i) + '_' + (Math.floor(z / CELL) + j)); if (c) for (const [P] of c.list) for (let k = 1; k < P.length; k++) { const [ax, az] = P[k - 1], dx = P[k][0] - ax, dz = P[k][1] - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(ax + dx * t - x, az + dz * t - z) < 25) return true; } } return false; }
  update(p, R, warm) { let made = 0; for (const c of this.cells.values()) { const d = Math.hypot(Math.max(0, Math.abs(p.x - c.x) - CELL / 2), Math.max(0, Math.abs(p.z - c.z) - CELL / 2), Math.max(0, p.y - 2500)), on = d < R; if (on && !c.m) { if (!warm && made) continue; made++; this.build(c); } if (c.m) { if (d > R + 6000) { c.m.forEach(m => { m.removeFromParent(); m.geometry.dispose(); }); c.m = null; } else c.m.forEach(m => { m.visible = on; }); } } }
  dispose() { this.mat.forEach(m => m.dispose()); }
}

// ---- What one building is made of: boxes [dx, dz, foot, width, length, height, style] in its own frame ----
// Styles: 0 flats, 1 offices, 2 plain plant on the roof, 3 sheds, 4 glass towers
export function parts(x, z, w, l, h, simple) {
  const H = hash(x * .37 + z * 1.13), G = hash(H * 91), K = hash(G * 57), out = [], area = w * l, roof = (dx, dz, y, W, L) => { const n = area > 1500 ? 4 : area > 500 ? 2 : 1; for (let i = 0; i < n; i++) { const a = hash(H * 13 + i * 3.1), b = hash(G * 17 + i * 5.3), s = 2.5 + 4 * hash(a * 9); out.push([dx + (a - .5) * W * .66, dz + (b - .5) * L * .66, y, Math.min(s, W * .5), Math.min(s * (.7 + b), L * .5), 1.4 + 2 * b, 2]); } };
  if (h < 17 && area > 900) { out.push([0, 0, 0, w, l, h, 3]); if (!simple) { const n = 2 + (H * 5 | 0); for (let i = 0; i < n; i++) out.push([w * (hash(i + H) - .5) * .7, l * ((i + .5) / n - .5) * .8, h, 1.8, 1.8, 1.6, 2]); if (G < .25) out.push([w * .42, l * .36, 0, 3, 3, h + 14 + 18 * K, 2]); if (K < .5) out.push([w * .5 + 3, l * (H - .5) * .4, 0, 7, 14, h * .45, 1]); } return out; }
  const st = h > 40 ? (G < .5 ? 4 : 1) : area > 700 && G < .5 ? 1 : G > .93 ? 4 : 0; if (simple) return [[0, 0, 0, w, l, h, st]];
  if (h > 46 && Math.min(w, l) > 16) { const p = 7 + 9 * H, k = .68 + .16 * G, up = h * (.62 + .2 * K); out.push([0, 0, 0, w, l, p, 1]); out.push([0, 0, p, w * k, l * k, (H < .45 ? up : h) - p, st]); let W = w * k, L = l * k; if (H < .45) { W *= .72; L *= .72; out.push([0, 0, up, W, L, h - up, st]); } out.push([0, 0, h, W * .5, L * .5, 4, 2]); roof(0, 0, h, W, L); if (h > 62 && K > .5) out.push([0, 0, h + 4, .9, .9, 14 + 20 * G, 2]); return out; }
  if (Math.min(w, l) > 34 && H < .62) { const t = 13 + 4 * G, a = h * (.8 + .2 * K); // wings around a yard
    out.push([0, -(l - t) / 2, 0, w, t, h, st]); if (H < .42) out.push([0, (l - t) / 2, 0, w, t, a, st]); out.push([-(w - t) / 2, 0, 0, t, l - 2 * t + (H < .42 ? 0 : t), h, st]); if (H < .25) out.push([(w - t) / 2, 0, 0, t, l - 2 * t, a, st]); roof(0, -(l - t) / 2, h, w, t); return out; }
  out.push([0, 0, 0, w, l, h, st]); if (area > 90) roof(0, 0, h, w, l); if (h > 20 && area > 350 && K < .5) out.push([0, 0, h, w * .7, l * .6, 3.4, st]); return out;
}

// ---- A house: walls, a roof with eaves, a chimney and a porch. One unit wide, long and high. ----
export function houseGeo() {
  const v = [], quad = (a, b, c, d) => v.push(...a, ...b, ...c, ...a, ...c, ...d), tri = (a, b, c) => v.push(...a, ...b, ...c), box = (x0, x1, y0, y1, z0, z1) => { quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]); quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]); quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); };
  const e = .6, x = .46, z = .46; quad([-x, 0, z], [x, 0, z], [x, e, z], [-x, e, z]); quad([x, 0, -z], [-x, 0, -z], [-x, e, -z], [x, e, -z]); quad([x, 0, z], [x, 0, -z], [x, e, -z], [x, e, z]); quad([-x, 0, -z], [-x, 0, z], [-x, e, z], [-x, e, -z]); tri([-x, e, z], [x, e, z], [0, .955, z]); tri([x, e, -z], [-x, e, -z], [0, .955, -z]);
  const E = .545, y = .56, t = .03; for (const s of [1, -1]) { const p = (a, b) => s > 0 ? [a, b] : [b, a], L = [[s * E, y, .5], [s * E, y, -.5], [0, 1, -.5], [0, 1, .5]], D = L.map(q => [q[0], q[1] - t, q[2]]); s > 0 ? quad(...L) : quad(L[3], L[2], L[1], L[0]); s > 0 ? quad(D[3], D[2], D[1], D[0]) : quad(...D); const [a, b] = p(0, 1); quad(D[a], D[b], L[b], L[a]); void p; }
  box(.16, .25, .7, 1.12, -.2, -.1); box(-.12, .12, 0, .3, z, .5); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g;
}
