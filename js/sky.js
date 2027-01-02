// Atmosphere: single-scattering sky, aerial perspective, ray-marched clouds, stars and tone mapping.
import { mirU } from './mirror.js';
import * as T from 'three';
import { PRESETS } from './weather.js';
import { SUN } from './fx.js';
import { FRONT, frontU, paintU } from './models.js';
import { Clouds, DENS, CSHADE } from './clouds.js';

// The film look of the flight camera. The hangar uses it too, so that an aircraft has the same colours in both.
export const FILM = `vec3 film(vec3 c){c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*c;c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081);return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.);}`;
T.ShaderChunk.tonemapping_pars_fragment = T.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `${FILM}
vec3 CustomToneMapping(vec3 color){vec3 c=film(color*toneMappingExposure*1.72*vec3(1.01,1.,.99));float L=dot(c,vec3(.25,.65,.10));c=max(mix(vec3(L),c,1.12),0.);return mix(c,c*c*(3.-2.*c),.24);}`);
const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const COMMON = `const float PI=3.14159265;
vec2 dir2uv(vec3 d){float e=asin(clamp(d.y,-1.,1.))/(PI*.5);return vec2(atan(d.x,-d.z)/(2.*PI)+.5,.5+.5*sign(e)*sqrt(abs(e)));}
vec3 uv2dir(vec2 u){float v=u.y*2.-1.;float e=sign(v)*v*v*PI*.5;float a=(u.x-.5)*2.*PI;return vec3(sin(a)*cos(e),sin(e),-cos(a)*cos(e));}`;
const quad = (mat) => { const s = new T.Scene(), m = new T.Mesh(new T.PlaneGeometry(2, 2), mat); m.frustumCulled = false; s.add(m); return s; };
const cam0 = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
// The evening hour at which the sun stands alt degrees high, at a latitude and with the sun over latitude dec (degrees). mid: when it is highest
export const goldenHour = (lat, dec, mid = 12.5, alt = 4.5) => { const r = Math.PI / 180, c = (Math.sin(alt * r) - Math.sin(lat * r) * Math.sin(dec * r)) / Math.max(1e-6, Math.cos(lat * r) * Math.cos(dec * r)); return mid + Math.acos(Math.min(1, Math.max(-1, c))) * 12 / Math.PI; };
export class Sky {
  constructor(renderer, scene, q) {
    this.r = renderer; this.scene = scene; this.q = q; this.sun = new T.Vector3(0, 1, 0); this.w = PRESETS.few; this.drift = new T.Vector2();
    this.dir = new T.DirectionalLight(0xffffff, 3); this.dir.castShadow = true; this.dir.shadow.mapSize.set(q.shadow, q.shadow); this.dir.shadow.bias = -.0004; this.dir.shadow.normalBias = .06; scene.add(this.dir, this.dir.target); this.hemi = new T.HemisphereLight(0x88aaff, 0x554433, 1); scene.add(this.hemi); for (const l of [this.dir, this.hemi]) { l.layers.enable(1); l.layers.enable(FRONT); }
    const rt = (w, h, o) => new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, depthBuffer: false, ...o }); this.lut = rt(256, 128, { wrapS: T.RepeatWrapping });
    this.lutMat = new T.ShaderMaterial({ depthTest: false, vertexShader: VS, uniforms: { uSun: { value: this.sun }, uAlt: { value: 0 }, uHaze: { value: 1 } }, fragmentShader: `varying vec2 vUv;uniform vec3 uSun;uniform float uAlt,uHaze;${COMMON}
const float R=6371e3,RA=6451e3;const vec3 BR=vec3(5.8,13.5,33.1)*1e-6;
float isph(vec3 o,vec3 d,float r){float b=dot(o,d),c=dot(o,o)-r*r,h=b*b-c;return h<0.?-1.:-b+sqrt(h);}
void od(vec3 p,vec3 d,out vec2 o){float t=isph(p,d,RA)/8.;o=vec2(0);for(int i=0;i<8;i++){float h=length(p+d*t*(float(i)+.5))-R;o+=vec2(exp(-h/8000.),exp(-h/1300.))*t;}}
void main(){vec3 d=uv2dir(vUv);d.y=max(d.y,-.02+.0*d.y);d=normalize(d);vec3 o=vec3(0,R+max(uAlt,50.),0);float b=dot(o,d),c=dot(o,o)-R*R,h=b*b-c;float tm=isph(o,d,RA);if(h>0.&&-b-sqrt(h)>0.)tm=min(tm,-b-sqrt(h)+2e4);float BM=21e-6*uHaze;
vec3 sR=vec3(0),sM=vec3(0);vec2 dep=vec2(0);const int N=28;float t0=0.;for(int i=0;i<N;i++){float t1=tm*pow(float(i+1)/float(N),2.),ds=t1-t0;vec3 p=o+d*(t0+ds*.5);t0=t1;float hh=length(p)-R;vec2 e=vec2(exp(-hh/8000.),exp(-hh/1300.))*ds;dep+=e;float gr=dot(p,uSun);float sh=smoothstep(-.02,.02,(gr<0.?length(p-uSun*gr)-R:1e5)/R*30.);vec2 l;od(p,uSun,l);vec3 a=exp(-((BR+vec3(.65,1.88,.085)*1.6e-6)*(dep.x+l.x)+BM*1.1*(dep.y+l.y)))*sh;sR+=e.x*a;sM+=e.y*a;}
float mu=dot(d,uSun),g=.76;float pR=3./(16.*PI)*(1.+mu*mu),pM=3./(8.*PI)*((1.-g*g)*(1.+mu*mu))/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5));
float tw=smoothstep(-.16,-.01,uSun.y)*(1.-smoothstep(.02,.3,uSun.y));vec3 ms=(sR*BR+sM*BM)*.05+tw*vec3(.0032,.0066,.0115)*(.7+.5*max(mu,0.));gl_FragColor=vec4((sR*BR*pR+sM*BM*pM+ms)*12.5,1.);}` }); this.lutS = quad(this.lutMat);
    const D = { tD: { value: null }, tLut: { value: this.lut.texture }, tVol: { value: null }, uInv: { value: new T.Matrix4() }, uCam: { value: new T.Vector3() }, uSun: { value: this.sun }, uSunC: { value: new T.Color() }, uAmb: { value: new T.Color() }, uCl: { value: new T.Vector4(1300, 2500, .5, 1) }, uDr: { value: this.drift }, uNF: { value: new T.Vector2(1, 1e5) }, uFrame: { value: 0 }, uHaze: { value: 0 }, uTime: { value: 0 }, uNight: { value: 0 }, uFlash: { value: 0 }, uOv: { value: 0 }, uSteps: { value: q.cloudSteps }, uFog: { value: new T.Vector2(0, 100) }, uCir: { value: 0 }, tAo: { value: null }, uAo: { value: 0 }, uPrev: { value: new T.Matrix4() }, tCur: { value: null }, tHis: { value: null }, tDp: { value: null }, uKeep: { value: 0 }, uAlto: { value: 0 } }; this.clouds = new Clouds(renderer, !q.low); Object.assign(D, this.clouds.u, this.clouds.su); this.D = D;
    const HELP = `varying vec2 vUv;uniform sampler2D tD,tLut;uniform highp sampler3D tVol;uniform mat4 uInv;uniform vec3 uCam,uSun,uSunC,uAmb;uniform vec4 uCl;uniform vec2 uDr,uNF;uniform vec2 uFog;uniform float uCir,uOv,uSteps,uFrame,uHaze,uTime,uNight,uFlash;${COMMON}
float ldist(float z){z=z*2.-1.;return 2.*uNF.x*uNF.y/(uNF.y+uNF.x-z*(uNF.y-uNF.x));}
vec3 ray(vec2 u){vec4 p=uInv*vec4(u*2.-1.,1.,1.);return normalize(p.xyz/p.w-uCam);}
vec3 skyc(vec3 d){vec3 c=texture2D(tLut,dir2uv(vec3(d.x,max(d.y,.0),d.z))).rgb;c.g=max(c.g,min(c.r,c.b)*.95);return c;}
void fogT(vec3 rd,float t,out vec3 tr){float y0=max(uCam.y,0.);float k=rd.y;float a1=abs(k)<1e-4?t*exp(-y0/1500.):exp(-y0/1500.)*(1.-exp(-k*t/1500.))/(k/1500.);float a2=abs(k)<1e-4?t*exp(-y0/8000.):exp(-y0/8000.)*(1.-exp(-k*t/8000.))/(k/8000.);float a3=uFog.x>0.?(abs(k)<1e-4?t*exp(-y0/uFog.y):exp(-y0/uFog.y)*(1.-exp(-k*t/uFog.y))/(k/uFog.y)):0.;tr=exp(-(uHaze*a1+uFog.x*a3+vec3(5.8,13.5,31.)*1e-6*.62*a2));}
vec3 fogC(vec3 rd){vec3 d=normalize(vec3(rd.x,max(rd.y,.02),rd.z));vec3 c=skyc(d)*mix(vec3(.66,.74,.86),vec3(1.),smoothstep(-.02,.16,rd.y));c=mix(c,vec3(dot(c,vec3(.36,.44,.20)))*vec3(.90,1.,1.10),.62*smoothstep(.02,-.12,rd.y)*smoothstep(1200.,8000.,uCam.y));return mix(c,vec3(dot(c,vec3(.33)))*(uFog.x>0.?vec3(.90,.94,1.):vec3(.42,.45,.5)),uOv);}`;
    this.cloudMat = new T.ShaderMaterial({ depthTest: false, vertexShader: VS, uniforms: D, defines: { STEPS: q.cloudSteps, ...(q.cloudSteps > 60 ? { FINE: 1 } : {}) }, fragmentShader: HELP.replace('uniform vec4 uCl;uniform vec2 uDr,uNF;', 'uniform vec2 uNF;').replace(',uTime', '') + DENS + CSHADE + `
layout(location=1) out highp vec4 oD;
float hg(float m,float g){return (1.-g*g)/pow(1.+g*g-2.*g*m,1.5);}
void main(){vec3 rd=ray(vUv);gl_FragColor=vec4(0.,0.,0.,1.);oD=vec4(0.);if(uCl.z<.01)return;float z=texture2D(tD,vUv).r;float tmax=z>=1.?1.2e5:ldist(z)/max(dot(rd,ray(vec2(.5))),.05);bool solid=tmax<1.2e5;if(tmax<250.)tmax=rd.y<-.002?clamp(uCam.y/-rd.y,tmax,1.2e5):1.2e5;
float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uFrame*.61803);float T=1.,td=0.,tw=0.;vec3 C=vec3(0);
float t0,t1;if(abs(rd.y)<1e-4){t0=0.;t1=uCam.y<uCl.x||uCam.y>uCl.y?-1.:4e4;}else{float a=(uCl.x-uCam.y)/rd.y,b=(uCl.y-uCam.y)/rd.y;t0=max(min(a,b),0.);t1=max(a,b);}t1=min(t1,min(tmax,t0+48000.));
if(t1>t0&&t0<95000.){float mu=dot(rd,uSun),H=uCl.y-uCl.x;
// Light is scattered many times inside a cloud. Three terms stand in for that: each one softer and reaching deeper than the last.
float p0=mix(hg(mu,.82),hg(mu,-.18),.42),p1=mix(hg(mu,.45),hg(mu,-.1),.42),p2=hg(mu,.12);vec3 up=uAmb,lo=uAmb*vec3(.50,.56,.62)+uSunC*max(uSun.y,0.)*vec3(.020,.022,.018);
float s0=5000.*log(1.+(t1-t0)/5000.)/uSteps*.62,t=t0,st=s0*(1.+t0/9000.);t+=st*n;int miss=9;for(int i=0;i<STEPS;i++){if(float(i)>=uSteps||t>t1||T<.015)break;st=s0*(1.+(t-t0)/5000.);vec3 p=uCam+rd*t;
if(miss>3){if(dens(p,0)>0.){t-=st*1.2;miss=0;t=max(t,t0);}else t+=st*2.4;continue;}
float d=dens(p,t<16000.?2:1);if(d<=.002){miss++;t+=st;continue;}miss=0;
float l=dens(p+uSun*35.,1)*45.+dens(p+uSun*110.,1)*100.+dens(p+uSun*270.,0)*210.+dens(p+uSun*620.,0)*430.
#ifdef FINE
+dens(p+uSun*1400.,0)*800.
#endif
;float od=l*.030*min(1.,uCl.w),h=(p.y-uCl.x)/H;
float e=exp(-od)*p0+.55*exp(-od*.28)*p1+.36*exp(-od*.075)*p2;float pw=mix(1.-exp(-d*7.-.10),1.,.45+.55*max(mu,0.));
vec3 S=uSunC*e*pw*.33+mix(lo,up*1.18,smoothstep(-.05,.85,h))*(.42+.58*exp(-dens(p+vec3(0.,140.,0.),0)*1.6))*.80+uFlash*vec3(.7,.8,1.)*5.*exp(-od*.05);
float a=1.-exp(-d*.042*st);C+=T*a*S;float w=T*a;td+=w*t;tw+=w;T*=1.-a;t+=st;}
if(tw>0.){td/=tw;oD.r=td/1000.;vec3 tr;fogT(rd,td,tr);C=C*tr+fogC(rd)*(1.-tr)*(1.-T);float far=smoothstep(100000.,55000.,td);C*=far;T=mix(1.,T,far);}}
#ifndef LOW
// Shafts: haze in the shade of a cloud glows less than haze in the sun
if(uCS.w>.01&&uCam.y<uCS.z+600.){float L=min(solid?tmax:26000.,26000.);if(rd.y>.001)L=min(L,(uCS.z-uCam.y)/rd.y);if(L>400.){float o=0.;for(int i=0;i<SHAFTS;i++){float f=(float(i)+n)/float(SHAFTS);o+=1.-cshade(uCam+rd*L*f*f,uSun);}o/=float(SHAFTS);vec3 tr;fogT(rd,L,tr);C-=fogC(rd)*(1.-tr)*o*.46*T*smoothstep(400.,3000.,L);}}
#endif
gl_FragColor=vec4(C,T);}` }); this.cloudMat.defines.SHAFTS = q.shafts || 8; if (q.low) this.cloudMat.defines.LOW = 1; this.cloudS = quad(this.cloudMat);
    // Clouds are smoothed over time: each frame adds to the last, moved to where the camera now looks
    this.accMat = new T.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms: D, fragmentShader: HELP + `uniform sampler2D tCur,tHis,tDp;uniform mat4 uPrev;uniform float uKeep;
void main(){vec2 px=1./vec2(textureSize(tCur,0));vec4 c=texture2D(tCur,vUv),m=vec4(0.),q=vec4(0.);for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec4 v=texture2D(tCur,vUv+vec2(x,y)*px);m+=v;q+=v*v;}m/=9.;q=sqrt(max(q/9.-m*m,0.));
vec3 rd=ray(vUv);float mid=mix(uCl.x,uCl.y,.35),t=clamp((mid-uCam.y)/(abs(rd.y)<1e-3?1e-3:rd.y),0.,40000.);if(t<=0.||(uCam.y>uCl.x&&uCam.y<uCl.y))t=6000.;float dd=0.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){float v=texture2D(tDp,vUv+vec2(x,y)*px*1.5).r;if(v>0.)dd=dd>0.?min(dd,v):v;}if(dd>0.)t=dd*1000.;vec4 p=uPrev*vec4(uCam+rd*t,1.);vec2 u=p.xy/p.w*.5+.5;
if(uKeep<.01||p.w<=0.||any(lessThan(u,vec2(0.)))||any(greaterThan(u,vec2(1.)))){gl_FragColor=mix(m,c,.4);return;}vec4 h=clamp(texture2D(tHis,u),m-q*1.3,m+q*1.3);gl_FragColor=mix(c,h,uKeep);}` }); this.accS = quad(this.accMat);
    // Contact shading: less light from the sky where surfaces meet, such as the root of a wing
    this.aoMat = new T.ShaderMaterial({ defines: { AON: q.aoN || 9 }, depthTest: false, depthWrite: false, vertexShader: VS, uniforms: D, fragmentShader: HELP + `vec3 at(vec2 u,out float z){z=ldist(texture2D(tD,u).r);vec3 r=ray(u);return r*z/max(dot(r,ray(vec2(.5))),.05);}
void main(){float z,s;if(texture2D(tD,vUv).r>=1.){gl_FragColor=vec4(1.);return;}vec3 p=at(vUv,z);if(z>420.){gl_FragColor=vec4(1.);return;}vec2 px=1./vec2(textureSize(tD,0))*2.;
vec3 r=at(vUv+vec2(px.x,0.),s),l=at(vUv-vec2(px.x,0.),s),u=at(vUv+vec2(0.,px.y),s),d=at(vUv-vec2(0.,px.y),s);vec3 dx=length(r-p)<length(p-l)?r-p:p-l,dy=length(u-p)<length(p-d)?u-p:p-d;vec3 n=normalize(cross(dx,dy));if(dot(n,p)>0.)n=-n;
float R=clamp(z*.05,.25,5.),a=6.2832*fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))),o=0.;vec2 sc=vec2(uInv[1][1]/uInv[0][0],1.);sc.x=float(textureSize(tD,0).y)/float(textureSize(tD,0).x);float k=.05*z>5.?5./z:.05;
for(int i=0;i<AON;i++){float f=(float(i)+.5)/float(AON),b=a+float(i)*2.39996;vec2 q=vUv+vec2(cos(b),sin(b))*f*k*1.15*sc;vec3 v=at(q,s)-p;float L=dot(v,v);o+=max(0.,dot(v,n)-.07*R)/(L+.02*R*R)*R*pow(max(0.,1.-L/(R*R*2.)),2.);}
gl_FragColor=vec4(pow(clamp(1.-o/float(AON)*1.15,0.,1.),1.3));}` }); this.aoS = quad(this.aoMat);
    this.compU = { ...D, tC: { value: null }, tCl: { value: null }, uRain: { value: 0 }, uSnow: { value: 0 }, uAir: { value: new T.Vector3(0, 9, 0) }, uRes: { value: new T.Vector2() } };
    // Puts the lit scene, air, sky and clouds together, still in full brightness range
    this.compMat = new T.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms: this.compU, fragmentShader: HELP + `uniform highp sampler3D tShp;uniform sampler2D tWea;uniform float uAlto;uniform sampler2D tC,tCl,tAo;uniform float uRain,uSnow,uAo;uniform vec3 uAir;uniform vec2 uRes;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 stars(vec3 d){if(d.y<0.)return vec3(0);vec3 a=abs(d);vec2 u=a.y>a.x&&a.y>a.z?d.xz/a.y:a.x>a.z?d.yz/a.x+7.:d.xy/a.z+13.;u*=170.;vec2 c=floor(u);float h=h21(c);if(h<.985)return vec3(0);vec2 o=vec2(h21(c+1.),h21(c+2.));float r=length(fract(u)-.2-.6*o);return vec3(.8,.88,1.)*smoothstep(.22,.0,r)*pow(h21(c+3.),4.)*1.3*smoothstep(0.,.25,d.y);}
void main(){vec3 rd=ray(vUv);vec4 s=texture2D(tC,vUv);float z=texture2D(tD,vUv).r,t=1e6;vec3 c=s.rgb;
// Along the skyline a pixel can hold some land and still count as sky. That land needs its haze too, or the ridge turns into steps.
if(z>=1.&&s.a>.003){vec2 e=1./vec2(textureSize(tD,0));for(int y=-1;y<2;y++)for(int x=-1;x<2;x++)z=min(z,texture2D(tD,vUv+e*vec2(x,y)).r);}
if(z<1.){t=ldist(z)/max(dot(rd,ray(vec2(.5))),.05);if(uAo>.5&&t<420.){vec2 a=1./vec2(textureSize(tAo,0));float o=(texture2D(tAo,vUv+a*vec2(-1.,-1.)).r+texture2D(tAo,vUv+a*vec2(1.,-1.)).r+texture2D(tAo,vUv+a*vec2(-1.,1.)).r+texture2D(tAo,vUv+a).r)*.15+(texture2D(tAo,vUv+a*vec2(2.3,.7)).r+texture2D(tAo,vUv+a*vec2(-.7,2.3)).r+texture2D(tAo,vUv+a*vec2(-2.3,-.7)).r+texture2D(tAo,vUv+a*vec2(.7,-2.3)).r)*.1;c*=mix(1.,o,smoothstep(420.,200.,t));}
vec3 tr,air=fogC(rd)+uNight*vec3(.0018,.0022,.004);
// On the outline of something near, a pixel holds a share of the far scene. That share gets the haze of its own distance.
vec2 e=1./vec2(textureSize(tD,0)),pf=vUv;float d0=ldist(z),dn=d0,df=d0;for(int i=0;i<4;i++){vec2 q=vUv+e*(i==0?vec2(1.,0.):i==1?vec2(-1.,0.):i==2?vec2(0.,1.):vec2(0.,-1.));float k=texture2D(tD,q).r;if(k>=1.)continue;k=ldist(k);dn=min(dn,k);if(k>df){df=k;pf=q;}}
if(df>dn*3.+60.){float r=1./max(dot(rd,ray(vec2(.5))),.05);vec3 F=texture2D(tC,pf).rgb,I=s.rgb,t2;float best=-1.;for(int y=-2;y<3;y++)for(int x=-2;x<3;x++){vec2 q=vUv+e*vec2(x,y);float k=texture2D(tD,q).r;if(k>=1.||ldist(k)>dn*1.6+5.)continue;vec3 g=texture2D(tC,q).rgb,h=g-F;float m=dot(h,h)/(1.+.25*float(x*x+y*y));if(m>best){best=m;I=g;}}vec3 d=F-I;float a=clamp(dot(s.rgb-I,d)/max(dot(d,d),1e-7),0.,1.);fogT(rd,dn*r,tr);fogT(rd,df*r,t2);c=c*tr+a*F*(t2-tr)+air*((1.-a)*(1.-tr)+a*(1.-t2))*s.a;}
else{fogT(rd,t,tr);c=c*tr+air*(1.-tr)*s.a;}}
if(s.a<.999){vec3 sky=fogC(rd);float mu=dot(rd,uSun);sky+=uSunC*(smoothstep(.99995,.99998,mu)*60.+pow(max(mu,0.),900.)*.5+pow(max(mu,0.),60.)*.035)*step(-.01,rd.y);if(uNight>.02){sky+=stars(rd)*uNight*uNight*uNight+vec3(.0025,.0035,.007)*uNight;{float g=dot(rd,vec3(.52,.36,.775)),k=texture(tShp,rd*.55+.2).g*.6+texture(tShp,rd*1.7).g*.4;sky+=vec3(.0062,.0060,.0072)*uNight*uNight*exp(-g*g*26.)*(.35+1.5*k*k)*(1.-.75*exp(-g*g*900.)*k*1.6)*smoothstep(0.,.22,rd.y);}
vec3 md=normalize(vec3(-uSun.x,abs(uSun.y)+.25,-uSun.z+.3));float mq=texture(tShp,rd*9.).g;sky+=uNight*vec3(1.,.97,.88)*(smoothstep(.99994,.99996,dot(rd,md))*(.62+.55*mq)+pow(max(dot(rd,md),0.),400.)*.012);}if(uAlto>.01&&rd.y>.015&&uCam.y<4900.){float ct=(5000.-uCam.y)/rd.y;vec2 p=uCam.xz+rd.xz*ct+uDr*1.5;float m=texture(tWea,p/70000.+.3).b,k=texture(tShp,vec3(p/7600.,.37)).g*.6+texture(tShp,vec3(p/3100.,.71)).g*.4;float a=smoothstep(1.02-uAlto*.55,1.30-uAlto*.45,m*.8+k*.62)*smoothstep(.015,.12,rd.y)*.9,th=smoothstep(.45,.75,k);sky=mix(sky,uSunC*(.11+.16*(1.-th)+.4*pow(max(mu,0.),14.))+uAmb*(.55-.12*th)+skyc(vec3(rd.x,.12,rd.z))*.35*(1.-smoothstep(.05,.3,uSun.y)),a);}
if(uCir>.01&&rd.y>.012&&uCam.y<9400.){float ct=(9600.-uCam.y)/rd.y;vec2 p=(uCam.xz+rd.xz*ct+uDr*2.2)*mat2(.86,.5,-.5,.86);vec2 wv=vec2(texture(tWea,p/140000.).b,texture(tWea,p/117000.+.4).g)-.5;p+=wv*vec2(1500.,1300.);
float k=texture(tWea,p/vec2(230000.,150000.)+.15).b,f=texture(tWea,p/vec2(210000.,34000.)+.6).b*.44+texture(tWea,p/vec2(93000.,11000.)+.1).b*.30+texture(tWea,p/vec2(51000.,7900.)).b*.17+texture(tWea,p/vec2(27000.,3900.)+.3).g*.09;
float a=smoothstep(1.02-uCir*.45,1.62-uCir*.45,f+k*.62)*(.30+.55*uCir)*smoothstep(.012,.14,rd.y);sky=mix(sky,sky*.5+uSunC*(.13+.42*pow(max(mu,0.),10.))+uAmb*.34,a);}c+=sky*(1.-s.a);}
vec2 px=1./uRes;vec4 cl=(texture2D(tCl,vUv+px*vec2(-.5,-.5))+texture2D(tCl,vUv+px*vec2(.5,-.5))+texture2D(tCl,vUv+px*vec2(-.5,.5))+texture2D(tCl,vUv+px*.5))*.25;cl=mix(vec4(0.,0.,0.,1.),cl,smoothstep(150.,250.,t)*(z<1.?1.:1.-s.a)); // smoke seen against the sky hides the clouds behind it
c=c*cl.a+cl.rgb;
if(uRain+uSnow>0.){float sp=length(uAir);vec3 a=uAir/sp,e1=normalize(cross(a,abs(a.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))),e2=cross(a,e1);float ct=dot(rd,a),st=max(sqrt(1.-ct*ct),.02),ph=atan(dot(rd,e1),dot(rd,e2))/6.28319,px1=1.3/(uRes.y*2.);float sum=0.;
for(int i=0;i<4;i++){float D=2.2*pow(2.1,float(i)),n=floor(D*(uSnow>0.?17.:21.)),L=max(uSnow>0.?1.6:2.6,sp*.09);float u=ph*n,id=floor(u),r0=h21(vec2(id,float(i)*7.+3.)),v=(D*(.75+.5*r0)*ct/st+uTime*sp)/L+r0*9.,iv=floor(v),r1=h21(vec2(id*1.7+iv*3.1,iv+float(i)*11.));if(r1<(uSnow>0.?.35:.45))continue;
float w=6.28319*D/n,dx=abs(fract(u)-.5-(r1-.72)*.9)*w,dy=abs(fract(v)-.5)*L,dd=D/st,wd=max(uSnow>0.?.014:.0022,dd*px1),ln=uSnow>0.?max(.014,sp*.0035):min(sp*.014,1.4);float k=smoothstep(wd,wd*.25,dx)*smoothstep(ln,ln*.4,dy)*min(1.,(uSnow>0.?.022:.004)/wd)*step(D*.6,t);sum+=k*exp(-dd*(uSnow>0.?.02:.03));}
c+=sum*(uAmb+uSunC*.012+.012*uNight)*(uSnow*.75+uRain*.5)*(1.-.45*smoothstep(60.,200.,sp));}
gl_FragColor=vec4(min(c,vec3(200.)),1.);}` }); this.compS = quad(this.compMat);
    // The last pass runs at the size of the screen: smooth edges, sharpen, glow, film curve
    this.finU = { tS: { value: null }, tBl: { value: null }, uExp: this.expU = { value: 1 }, uGrey: { value: 0 }, uSeed: { value: 0 }, uWarm: { value: 0 }, uSunP: { value: new T.Vector4(0, 0, 0, 1.8) }, uDrop: { value: new T.Vector3() }, uOut: { value: new T.Vector2(1, 1) } }; this.compU.uExp = this.expU; this.compU.uGrey = this.finU.uGrey;
    this.finMat = new T.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms: this.finU, fragmentShader: `varying vec2 vUv;uniform sampler2D tS,tBl;uniform float uExp,uGrey,uSeed,uWarm;uniform vec4 uSunP;uniform vec3 uDrop;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
${FILM}
uniform vec2 uOut;
#ifdef OVER
// More was drawn than is shown: average all of it, with very bright points held back so that they do not make steps on an edge
vec3 S(vec2 u){vec2 o=.25/uOut;vec3 s=vec3(0.);float w=0.;for(int i=0;i<4;i++){vec3 c=texture2D(tS,u+o*vec2(i<2?-1.:1.,i%2==0?-1.:1.)).rgb;float k=1./(1.+max(c.r,max(c.g,c.b))*uExp);s+=c*k;w+=k;}return s/w;}
#else
vec3 S(vec2 u){return texture2D(tS,u).rgb;}
#endif
float B(vec3 c){return sqrt(min(dot(c,vec3(.3,.6,.1))*uExp,1.5));}
vec3 clean(vec2 uv){vec2 px=max(1./vec2(textureSize(tS,0)),1./uOut);vec3 m=S(uv),A=S(uv+vec2(-.75,-.75)*px),C=S(uv+vec2(.75,-.75)*px),D=S(uv+vec2(-.75,.75)*px),E=S(uv+vec2(.75,.75)*px);float a=B(A),b=B(C),c=B(D),d=B(E),e=B(m),lo=min(e,min(min(a,b),min(c,d))),hi=max(e,max(max(a,b),max(c,d)));
vec3 mn=min(m,min(min(A,C),min(D,E))),mx=max(m,max(max(A,C),max(D,E)));float edge=smoothstep(max(.04,hi*.12),max(.09,hi*.26),hi-lo);
#ifdef STEADY
// The frames before have smoothed the edges already. Sharpen texture, but leave outlines soft.
vec3 sharp=clamp(m+(m-(A+C+D+E)*.25)*(1.1-.95*edge),mn,mx);edge*=.6;
#else
vec3 sharp=clamp(m+(m-(A+C+D+E)*.25)*.85,mn,mx);
#endif
if(edge<=0.)return sharp;
vec2 dir=vec2(c+d-a-b,a+c-b-d);dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+max((a+b+c+d)*.03,.008)),-6.,6.)*px;vec3 n=.5*(S(uv-dir/6.)+S(uv+dir/6.)),f=n*.5+.25*(S(uv-dir*.5)+S(uv+dir*.5));float q=B(f);return mix(sharp,q<lo||q>hi?n:f,edge);}
// Rain on the canopy: beads that creep up and back with the airflow and bend the view behind them
vec2 bead(vec2 u,float n,float sp){u.x*=uSunP.w;u*=n;u.y-=uDrop.y*sp;vec2 i=floor(u),f=fract(u)-.5;float r=h21(i+n);if(r>uDrop.x)return vec2(0.);vec2 o=(vec2(h21(i+3.),h21(i+7.))-.5)*.6;vec2 d=f-o;d.y*=mix(1.,.45,uDrop.z);float R=.10+.2*fract(r*37.),l=length(d);return l<R?d/R*sqrt(max(0.,1.-l/R))*.9:vec2(0.);}
void main(){vec2 uv=vUv;if(uDrop.x>0.){vec2 b=bead(vUv,9.,.35)+bead(vUv+.37,19.,.2)*.6+bead(vUv+.71,37.,0.)*.35;uv=clamp(vUv-b*.045,.001,.999);}vec3 c=clean(uv);
if(uSunP.z>0.){vec2 px=1./vec2(textureSize(tS,0));float v=0.;for(int i=0;i<5;i++){vec3 q=S(uSunP.xy+vec2(i==1?3.:i==2?-3.:0.,i==3?3.:i==4?-3.:0.)*px);v+=clamp(dot(q,vec3(.33))/6.-.15,0.,1.)*.2;}if(v>0.){vec2 d=(vUv-uSunP.xy)*vec2(uSunP.w,1.);float l=length(d),a=atan(d.y,d.x);vec3 sc=S(uSunP.xy);sc/=max(max(sc.r,sc.g),max(sc.b,1e-3));
float ray=.6+.4*pow(abs(sin(a*3.+.4)),9.)+.25*pow(abs(sin(a*7.+1.1)),14.);c+=sc*v*uSunP.z*(.55*exp(-l*5.5)*ray+.10*exp(-l*1.4)+1.6*exp(-l*22.));for(int i=0;i<4;i++){float k=i==0?.55:i==1?1.35:i==2?1.62:2.1,R=i==0?.035:i==1?.055:i==2?.022:.09;vec2 g=(vUv-(uSunP.xy+(vec2(.5)-uSunP.xy)*k))*vec2(uSunP.w,1.);float m=length(g)/R;c+=sc*(i==1?vec3(.5,.9,1.):i==2?vec3(1.,.8,.5):vec3(.8,1.,.7))*v*uSunP.z*.022*smoothstep(1.,.86,m)*(.35+.65*m*m);}}}
c=mix(c,texture2D(tBl,vUv).rgb*.40,.09);vec2 q=vUv-.5;c*=1.-dot(q,q)*.34;c=film(c*uExp*1.72*vec3(1.01+uWarm*.03,1.,.99-uWarm*.03));
float L=dot(c,vec3(.25,.65,.10));c=max(mix(vec3(L),c,1.12),0.);c=mix(c,c*c*(3.-2.*c),.24);float r=length(q)*1.42;c=mix(c,vec3(L),clamp(uGrey*1.3,0.,1.)*.9);c*=1.-smoothstep(1.35-uGrey*1.5,1.6-uGrey*1.1,r+uGrey*.25)*step(.01,uGrey);
c=mix(c*12.92,1.055*pow(max(c,vec3(1e-6)),vec3(1./2.4))-.055,step(.0031308,c));gl_FragColor=vec4(c+(h21(gl_FragCoord.xy+uSeed)-.5)/255.,1.);}` }); this.finS = quad(this.finMat);
    // The camera itself: blur of what rushes past, soft backgrounds in cinematic views, and hot air behind the engines
    this.cinU = { tS: { value: null }, tD: D.tD, uNF: D.uNF, uCam: D.uCam, uInv: D.uInv, uTime: D.uTime, uPv: { value: new T.Matrix4() }, uMb: { value: 0 }, uDof: { value: 0 }, uFoc: { value: new T.Vector4() }, uH: { value: [new T.Vector4(), new T.Vector4()] }, uHk: { value: [new T.Vector3(), new T.Vector3()] }, uAsp: { value: 1 } };
    this.cinMat = new T.ShaderMaterial({ depthTest: false, depthWrite: false, defines: { N: q.taps || 10 }, vertexShader: VS, uniforms: this.cinU, fragmentShader: `varying vec2 vUv;uniform sampler2D tS,tD;uniform mat4 uInv,uPv;uniform vec3 uCam;uniform vec4 uFoc,uH[2];uniform vec3 uHk[2];uniform vec2 uNF;uniform float uTime,uMb,uDof,uAsp;
float ldist(float z){z=z*2.-1.;return 2.*uNF.x*uNF.y/(uNF.y+uNF.x-z*(uNF.y-uNF.x));}
vec3 wp(vec2 u,float z){vec4 p=uInv*vec4(u*2.-1.,z*2.-1.,1.);return p.xyz/p.w;}
float h(vec2 v){return fract(sin(dot(v,vec2(12.9,78.2)))*43758.5);}float n(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){vec2 uv=vUv,A=vec2(uAsp,1.);float z=texture2D(tD,uv).r,t=ldist(z);
for(int i=0;i<2;i++){if(uHk[i].x<=0.||t<uHk[i].z)continue;vec2 b=(uH[i].zw-uH[i].xy)*A,a=(vUv-uH[i].xy)*A;float k=clamp(dot(a,b)/max(dot(b,b),1e-8),0.,1.),d=length(a-b*k)/(uHk[i].y*(1.+1.8*k));if(d>=1.)continue;float s=26./max(uHk[i].y*60.,.6);vec2 q=a*s*2.2/max(uHk[i].y*8.,.05)*.12;q-=normalize(b+1e-6)*uTime*7.;uv+=(vec2(n(q),n(q+19.))-.5)*uHk[i].x*(1.-d)*(1.-k)*min(uHk[i].y*.35,.012);}
if(uMb+uDof<=0.){gl_FragColor=texture2D(tS,uv);return;}
z=texture2D(tD,uv).r;t=ldist(z);vec3 P=wp(uv,min(z,.9999999));bool on=distance(P,uFoc.xyz)<uFoc.w;vec2 e=1./vec2(textureSize(tD,0));for(int i=0;i<8&&!on;i++){vec2 q=uv+e*(i<4?vec2(i==0?1.:i==1?-1.:0.,i==2?1.:i==3?-1.:0.):vec2(i%2==0?1.:-1.,i<6?1.:-1.));on=distance(wp(q,min(texture2D(tD,q).r,.9999999)),uFoc.xyz)<uFoc.w;}if(on){gl_FragColor=texture2D(tS,uv);return;}
vec4 c=uPv*vec4(P,1.);vec2 v=c.w>0.?(uv-(c.xy/c.w*.5+.5))*uMb:vec2(0.);float l=length(v);v*=min(1.,.035/max(l,1e-6));float f=distance(uFoc.xyz,uCam),C=uDof*min(abs(t-f)/t,1.)*.0055;
if(length(v)*900.<.8&&C*900.<.5){gl_FragColor=texture2D(tS,uv);return;}
float j=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))),w=0.;vec3 s=vec3(0.);
for(int i=0;i<N;i++){float k=(float(i)+j)/float(N),a=float(i)*2.39996+j*6.28;vec2 u=uv+v*(k-.5)+vec2(cos(a),sin(a))*sqrt(k)*C/A;float q=texture2D(tD,u).r,g=ldist(q)<min(t*.6,f+uFoc.w)&&t>f+uFoc.w?.02:1.;s+=min(texture2D(tS,u).rgb,vec3(30.))*g;w+=g;}
gl_FragColor=vec4(s/w,1.);}` }); this.cinS = quad(this.cinMat);
    // Each frame is drawn from a point shifted by a part of a pixel and added to the frames before it. Thin and distant things get many more samples that way.
    // Two motions are followed: the world past the camera, and the aircraft being flown (a sphere around it, uAc).
    this.taaU = { tS: { value: null }, tH: { value: null }, tD: D.tD, uNF: D.uNF, uRay: { value: new T.Matrix4() }, uNow: { value: new T.Matrix4() }, uWas: { value: new T.Matrix4() }, uWasA: { value: new T.Matrix4() }, uAc: { value: new T.Vector4() }, uKeepT: { value: 0 }, uExp: this.expU };
    this.taaS = quad(new T.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms: this.taaU, fragmentShader: `varying vec2 vUv;uniform sampler2D tS,tH,tD;uniform mat4 uRay,uNow,uWas,uWasA;uniform vec4 uAc;uniform float uKeepT,uExp;
vec3 pk(vec3 c){c=max(c,0.)*uExp;c/=1.+max(c.r,max(c.g,c.b));return vec3(dot(c,vec3(.25,.5,.25)),c.r-c.b,dot(c,vec3(-.25,.5,-.25)));}
vec3 up(vec3 y){float t=y.x-y.z;vec3 c=max(vec3(t+y.y*.5,y.x+y.z,t-y.y*.5),0.);return c/max(1.-max(c.r,max(c.g,c.b)),.004)/uExp;}
vec3 his(vec2 u,vec2 n){vec2 p=u*n,c=floor(p-.5)+.5,f=p-c,a=f*(-.5+f*(1.-.5*f)),b=1.+f*f*(-2.5+1.5*f),d=f*(.5+f*(2.-1.5*f)),e=f*f*(-.5+.5*f),m=b+d;vec2 A=(c-1.)/n,M=(c+d/m)/n,E=(c+2.)/n;
float w0=m.x*a.y,w1=a.x*m.y,w2=m.x*m.y,w3=e.x*m.y,w4=m.x*e.y;return max((texture2D(tH,vec2(M.x,A.y)).rgb*w0+texture2D(tH,vec2(A.x,M.y)).rgb*w1+texture2D(tH,M).rgb*w2+texture2D(tH,vec2(E.x,M.y)).rgb*w3+texture2D(tH,vec2(M.x,E.y)).rgb*w4)/(w0+w1+w2+w3+w4),0.);}
void main(){vec2 n=vec2(textureSize(tS,0)),px=1./n;vec3 c=pk(texture2D(tS,vUv).rgb);if(uKeepT<=0.){gl_FragColor=vec4(texture2D(tS,vUv).rgb,1.);return;}
vec3 m=vec3(0.),q=vec3(0.),lo=vec3(9.),hi=vec3(-9.);float z=1.;vec2 zu=vUv;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 u=vUv+vec2(x,y)*px;vec3 v=pk(texture2D(tS,u).rgb);m+=v;q+=v*v;lo=min(lo,v);hi=max(hi,v);float k=texture2D(tD,u).r;if(k<z){z=k;zu=u;}}
m/=9.;vec3 sd=sqrt(max(q/9.-m*m,0.));vec4 h=uRay*vec4(zu*2.-1.,min(z,.9999999)*2.-1.,1.);vec3 P=h.xyz/h.w;bool own=distance(P,uAc.xyz)<uAc.w;vec4 a=uNow*vec4(P,1.),b=(own?uWasA:uWas)*vec4(P,1.);vec2 mv=(a.xy/a.w-b.xy/b.w)*.5,u=vUv-mv;
if(b.w<=0.||any(lessThan(u,vec2(0.)))||any(greaterThan(u,vec2(1.)))){gl_FragColor=vec4(texture2D(tS,vUv).rgb,1.);return;}
vec3 H=pk(his(u,n)),e=max(sd*1.25,vec3(1e-4)),A=max(lo,m-e),B=min(hi,m+e),o=.5*(A+B),r=max(.5*(B-A),vec3(1e-5)),d=H-o,s=abs(d)/r;H=o+d/max(1.,max(s.x,max(s.y,s.z)));
float K=uKeepT*mix(1.,.9,smoothstep(2.,30.,length(mv*n)));gl_FragColor=vec4(up(mix(c,H,K)),1.);}` }));
    // Glow in five sizes: shrink step by step, then add each back onto the next larger
    this.blU = { t: { value: null }, uUp: { value: 0 } }; const bl = (blend) => quad(new T.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms: this.blU, ...(blend ? { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor } : {}), fragmentShader: `varying vec2 vUv;uniform sampler2D t;uniform int uUp;void main(){vec2 p=1./vec2(textureSize(t,0));vec3 c=vec3(0.);if(uUp==0){c=min(texture2D(t,vUv).rgb,vec3(60.))*.2;for(int i=0;i<4;i++)c+=min(texture2D(t,vUv+(vec2(float(i&1),float(i>>1))*2.-1.)*p).rgb,vec3(60.))*.2;}else{for(int y=-1;y<2;y++)for(int x=-1;x<2;x++)c+=texture2D(t,vUv+vec2(x,y)*p).rgb*float((2-abs(x))*(2-abs(y)))/16.;c*=.62;}gl_FragColor=vec4(c,1.);}` })); this.blS = bl(false); this.upS = bl(true);
  }
  // What the lens sees: F is the flight that the camera follows, ac its model. Called just before render.
  lens(F, ac, cam, view, dt) {
    this.own = F; this.shot = view;
    const u = this.cinU, q = this.q; this.cineOn = false; if (!q.cine || !F) return; const inside = view === 'cockpit', R = F.s.size * .62 + 1, d = cam.position.distanceTo(F.pos), film = /cinema|flyby|tower|orbit/.test(view);
    u.uFoc.value.set(F.pos.x, F.pos.y, F.pos.z, inside ? 0 : R); u.uMb.value = q.cine > 1 && dt > .001 ? .45 * Math.min(1, .0167 / dt) * (inside ? .6 : 1) : 0; u.uDof.value = q.cine > 1 && film && d < R * 9 ? (view === 'orbit' ? .22 : .8) * Math.min(1, Math.max(0, 1.6 - d / (R * 6))) : 0; u.uAsp.value = cam.aspect;
    const a = this.hv1 ||= new T.Vector3(), b = this.hv2 ||= new T.Vector3(), jets = ac?.burn?.length ? ac.burn : null; let any = 0; for (let i = 0; i < 2; i++) { const k = u.uHk.value[i], e = F.eng[Math.min(i, F.eng.length - 1)], y = F.s.eng.y; k.x = 0; if (inside || F.s.eng.type === 'prop' || F.fuel <= 0 || e.fail || d > 700 || i >= (jets ? jets.length : y.length)) continue; const r = jets ? .55 : F.s.size * .02 + .35; if (jets) a.copy(jets[i].position); else a.set(y[i], -.4, F.s.geo ? F.s.L * .12 : 5); b.copy(a); b.z += 10 + 16 * e.ab + r * 6; a.applyQuaternion(F.q).add(F.pos); b.applyQuaternion(F.q).add(F.pos); const near = a.distanceTo(cam.position), front = a.clone().sub(cam.position).dot(cam.getWorldDirection(this.sv2 ||= new T.Vector3())) > 1 && b.clone().sub(cam.position).dot(this.sv2) > 1; if (!front) continue; a.project(cam); b.project(cam); u.uH.value[i].set(a.x * .5 + .5, a.y * .5 + .5, b.x * .5 + .5, b.y * .5 + .5); k.set((.35 + .65 * Math.max(e.ab, Math.max(0, e.n1 - 25) / 75 * .7)) * 2.2, r * 1.5 / (2 * near * Math.tan(cam.fov * Math.PI / 360)), near * .92); any = 1; }
    this.cineOn = !!(any || u.uMb.value || u.uDof.value);
  }
  setQuality() { if (this.aoMat.defines.AON !== (this.q.aoN || 9)) { this.aoMat.defines.AON = this.q.aoN || 9; this.aoMat.needsUpdate = true; } if (this.cinMat.defines.N !== (this.q.taps || 10)) { this.cinMat.defines.N = this.q.taps || 10; this.cinMat.needsUpdate = true; } const d = this.cloudMat.defines, q = this.q; d.STEPS = q.cloudSteps; d.SHAFTS = q.shafts || 1; q.cloudSteps > 60 ? d.FINE = 1 : delete d.FINE; q.shafts ? delete d.LOW : d.LOW = 1; this.cloudMat.needsUpdate = true; }
  async load() {
    const b = await (await fetch(new URL('../assets/noise.png', import.meta.url))).blob(), im = await createImageBitmap(b, { colorSpaceConversion: 'none' }), c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, 512, 512).data, o = new Uint8Array(64 ** 3 * 4);
    for (let z = 0; z < 64; z++) for (let y = 0; y < 64; y++) { const s = (((z >> 3) * 64 + y) * 512 + (z & 7) * 64) * 4; o.set(d.subarray(s, s + 256), (z * 4096 + y * 64) * 4); }
    const t = new T.Data3DTexture(o, 64, 64, 64); t.format = T.RGBAFormat; t.minFilter = t.magFilter = T.LinearFilter; t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; this.D.tVol.value = t; return t;
  }
  resize(w, h, W = w, H = h) {
    this.finU.uOut.value.set(W, H); const over = w > W * 1.08; if (over !== !!this.finMat.defines.OVER) { if (over) this.finMat.defines.OVER = 1; else delete this.finMat.defines.OVER; this.finMat.needsUpdate = true; }
    if (!!this.q.taa !== !!this.finMat.defines.STEADY) { if (this.q.taa) this.finMat.defines.STEADY = 1; else delete this.finMat.defines.STEADY; this.finMat.needsUpdate = true; }
    const key = [w, h, this.q.msaa, this.q.cloudScale, this.q.ao, this.q.cine, this.q.taa].join(); if (key === this.key) return; this.key = key; for (const t of this.rts || []) t.dispose(); const L = this.rts = [], rt = (W, H, o) => { const t = new T.WebGLRenderTarget(Math.max(2, W | 0), Math.max(2, H | 0), { type: T.HalfFloatType, depthBuffer: false, ...o }); L.push(t); return t; };
    const dt = new T.DepthTexture(w, h, T.UnsignedIntType); dt.minFilter = dt.magFilter = T.NearestFilter; this.main = rt(w, h, { samples: Math.min(this.q.msaa, this.r.capabilities.maxSamples), depthBuffer: true, depthTexture: dt }); const small = this.r.extensions.has('EXT_color_buffer_float') ? { format: T.RGBFormat, type: T.UnsignedInt101111Type } : {}; this.scn = rt(w, h, small); this.scn2 = this.q.cine ? rt(w, h, small) : null; this.old = this.q.taa ? [rt(w, h), rt(w, h)] : null; this.was = null;
    this.bl = []; for (let k = 0, a = w / 2, b = h / 2; k < 5 && Math.min(a, b) > 4; k++, a /= 2, b /= 2) this.bl.push(rt(a, b, small));
    const s = this.q.cloudScale; this.cl = rt(w * s, h * s, { count: 2 }); this.his = [rt(w * s, h * s), rt(w * s, h * s)]; this.D.uKeep.value = 0; if (this.q.ao) this.ao = rt(w / 2, h / 2, { type: T.UnsignedByteType, format: T.RedFormat });
    this.D.tD.value = dt; this.compU.tC.value = this.main.texture; this.compU.uRes.value.set(this.cl.width, this.cl.height); this.finU.tS.value = this.scn.texture; this.finU.tBl.value = this.bl[0].texture;
  }
  // hour: local solar time. Latitude and season come from the map; without them 37.6 N, mid October to match the imagery.
  set(hour, w) { this.w = w; this.hour = hour; const [la, de] = this.place || [37.6, -10], dec = de * Math.PI / 180, lat = la * Math.PI / 180, H = (hour - 12.5) * Math.PI / 12, sy = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H), e = -Math.cos(dec) * Math.sin(H), n = Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(H); this.sun.set(e, sy, -n).normalize(); this.lastAlt = -1; }
  // Rain and snow fall towards the camera along the air that meets it. pilot: the flight, when the camera is in the cockpit.
  air(vel, pilot, dt) { const w = this.w, u = this.compU.uAir.value, a = (w.dir + 180) * Math.PI / 180, fall = w.fall ? 1.6 : 8.5; u.set(vel.x - Math.sin(a) * w.wind, vel.y + fall, vel.z + Math.cos(a) * w.wind); if (u.lengthSq() < 1) u.y = 1; const d = this.finU.uDrop.value, on = pilot && w.rain && pilot.pos.y < w.base + 800 ? 1 : 0, V = pilot ? pilot.tas : 0; d.x += ((on ? .62 - .34 * Math.min(1, V / 160) : 0) - d.x) * Math.min(1, dt * .8); if (d.x < .01 && !on) d.x = 0; d.y += dt * (.12 + Math.min(1.6, V * .012)); if (d.y > 400) d.y = 0; d.z = Math.min(1, V / 90); }
  update(dt, cam, world, focus) {
    SUN.copy(this.sun); const s = this.sun, w = this.w, el = s.y, sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }; this.night = 1 - sm(-.13, .06, el); const D = this.D; D.uTime.value += dt; D.uFrame.value++; D.uNight.value = this.night; D.uHaze.value = 3 / (w.vis * 1000);
    D.uFog.value.set(w.fog, w.fogH); D.uCir.value = w.cirrus; D.uAlto.value = w.alto || 0; if (w.bolt) { this.fl = (this.fl || 0) * Math.exp(-dt * 9); if (Math.random() < dt * .11) { this.fl = 1; this.thunder?.(); } D.uFlash.value = this.fl * (.5 + .5 * Math.random()); } else D.uFlash.value = 0;
    D.uOv.value = sm(.6, .8, w.cov) * (cam.position.y < w.top ? (w.rain || w.fall ? .9 : .55) : 0) + (w.fog ? .95 * Math.exp(-cam.position.y / (w.fogH * 4)) : 0);
    const wa = (w.dir + 180) * Math.PI / 180; this.drift.x -= Math.sin(wa) * w.wind * dt; this.drift.y += Math.cos(wa) * w.wind * dt;
    const m = 1 / (Math.max(el, 0) + .15 * Math.pow(Math.max(.1, 93.9 - Math.acos(Math.min(1, Math.max(el, -.02))) * 57.3), -1.25)), k = sm(-.03, .06, el), under = cam.position.y < w.base ? 1 : sm(w.top, w.base, cam.position.y), block = 1 - .93 * sm(.58, .8, w.cov) * under;
    // Aircraft and buildings get a more neutral sun than the land, so that paint keeps its colour as in the hangar. Low sun stays warm.
    const sc = [.042, .098, .24].map(t => Math.exp(-t * Math.min(m, 40) * 1.05) * k); this.sc = sc; D.uSunC.value.setRGB(...sc.map(v => v * 5)); { const g = sc[0] * .3 + sc[1] * .55 + sc[2] * .15, n = .7 * sm(.08, .4, el); this.dir.color.setRGB(...sc.map(v => v + (g * 1.02 - v) * n)); } this.dir.intensity = 4.9 * block; const moon = this.night * .035; if (k < .02) { this.dir.color.setRGB(.6, .75, 1); this.dir.intensity = moon * 1.5; }
    const day = sm(-.15, .35, el), z = [.180, .216, .292].map(v => v * (day * 1.15 + .003)), warm = sm(.35, .0, el) * sm(-.12, .02, el); z[0] += .045 * warm; z[1] += .02 * warm; if (w.cov > .6) { const g = (z[0] + z[1] + z[2]) / 3 * (w.rain ? .75 : 1.25), f = sm(.58, .8, w.cov) * under; for (let i = 0; i < 3; i++) z[i] += (g - z[i]) * f; } D.uAmb.value.setRGB(z[0] * 1.25 + this.night * .008, z[1] * 1.2 + this.night * .0095, z[2] * 1.05 + this.night * .014);
    this.hemi.color.setRGB(z[0] * 1.1 + .006 * this.night, z[1] * 1.1 + .008 * this.night, z[2] * 1.05 + .014 * this.night); this.hemi.groundColor.setRGB(.145 * day * block + .002, .14 * day * block + .002, .128 * day * block + .002); this.hemi.intensity = 2.75; this.dark = block;
    const f = focus, d = this.shR || 40; this.dir.target.position.copy(f); this.dir.position.copy(f).addScaledVector(k < .02 ? new T.Vector3(-s.x, Math.abs(s.y) + .3, -s.z).normalize() : new T.Vector3(s.x, Math.max(s.y, .04), s.z).normalize(), 400); const c = this.dir.shadow.camera; if (c.right !== d) { c.left = c.bottom = -d; c.right = c.top = d; c.near = 50; c.far = 900; c.updateProjectionMatrix(); }
    D.uCl.value.set(w.base, w.top, w.cov, w.dens); { const g = this.clouds.shade(focus, this.sun, D); this.ls = this.ls === undefined || dt < .002 ? g : this.ls + (g - this.ls) * Math.min(1, dt * 2.5); if (k >= .02) this.dir.intensity *= this.ls; } if (world) { const u = world.u; u.tVol.value = D.tVol.value; { const v = world.wide.u; v.tCS.value = D.tCS.value; v.uCS.value = D.uCS.value; v.uCSun.value.copy(s); v.uLS.value = k >= .02 ? 1 / this.ls : 1; u.tWea.value = D.tWea.value; } u.uNight.value = this.night; u.uSunDir.value.copy(s); u.uSunCol.value.setRGB(...sc.map(v => v * 5 * block)); u.uCov.value = w.cov > .75 ? 0 : w.cov; u.uCloud.value.set(w.base, w.top, this.drift.x, this.drift.y); u.uWet.value = w.wet; mirU.uRain.value = w.rain || 0; { const c = cam.position, in_ = c.y < w.top ? w.rain || 0 : 0, low = w.wet > .5 && !(w.snow > .3) && c.y - world.height(c.x, c.z) < 250 ? w.wet * .7 : 0, k = dt < .002 ? 1 : Math.min(1, dt * .5); paintU.rain.value = in_; paintU.wet.value += (Math.max(in_, low) - paintU.wet.value) * k; paintU.t.value += dt; } u.uSnow.value = w.snow; u.uWind.value = w.wind; u.uZen.value.setRGB(z[0] * .9, z[1] * .95, z[2]); u.uHor.value.setRGB(z[0] * 2.2, z[1] * 1.9, z[2] * 1.35); world.lightU.uInt.value = .12 + this.night * 1.1 + (1 - Math.min(1, w.vis / 20)) * .5; world.lightU.uFar.value = w.vis * 420; }
    this.finU.uWarm.value = warm - (1 - block) * 1.6; this.compU.uExp.value = 1.0 + this.night * 5 + warm * .5 + (1 - block) * .55; const under2 = cam.position.y < w.base + 800 ? 1 : 0; this.compU.uRain.value = w.rain * under2; this.compU.uSnow.value = (w.fall || 0) * under2;
    const alt = cam.position.y; if (this.lastAlt < 0 || Math.abs(alt - this.lastAlt) > 150 + this.lastAlt * .05) { this.lastAlt = Math.max(0, alt); this.lutMat.uniforms.uAlt.value = alt; this.lutMat.uniforms.uHaze.value = Math.min(4, 45 / w.vis); this.r.setRenderTarget(this.lut); this.r.render(this.lutS, cam0); this.r.setRenderTarget(null); this.envDirty = true; }
  }
  env() { // environment map for reflections on metal and glass
    if (!this.envDirty || (this.envT && performance.now() - this.envT < 4000)) return; this.envDirty = false; this.envT = performance.now(); if (!this.pm) { this.pm = new T.PMREMGenerator(this.r); this.envS = new T.Scene(); this.envM = new T.ShaderMaterial({ side: T.BackSide, uniforms: { tLut: { value: this.lut.texture }, uG: { value: new T.Color() }, uC: { value: new T.Color() }, uCv: { value: 0 } }, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 d;uniform sampler2D tLut;uniform vec3 uG,uC;uniform float uCv;${COMMON}float h(vec2 v){return fract(sin(dot(v,vec2(12.9,78.2)))*43758.5);}float N(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}void main(){vec3 n=normalize(d);vec3 s=texture2D(tLut,dir2uv(vec3(n.x,max(n.y,0.),n.z))).rgb;s=mix(s,vec3(dot(s,vec3(.3,.5,.2))),.58);if(n.y>0.){vec2 q=n.xz/(n.y+.12)*1.6;float c=.6*N(q+3.)+.4*N(q*2.3);s=mix(s,uC,smoothstep(.85-uCv*.6,1.05-uCv*.5,c)*smoothstep(0.,.12,n.y)*step(.01,uCv));}gl_FragColor=vec4(min(mix(uG,s,smoothstep(-.06,.04,n.y)),4.),1.);}` }); this.envS.add(new T.Mesh(new T.SphereGeometry(50, 32, 16), this.envM)); }
    this.envM.uniforms.uG.value.copy(this.hemi.groundColor).multiplyScalar(1.3); this.envM.uniforms.uCv.value = this.w.cov; this.envM.uniforms.uC.value.copy(this.D.uSunC.value).multiplyScalar(.13).add(this.D.uAmb.value); const old = this.envRT; this.envRT = this.pm.fromScene(this.envS); this.scene.environment = this.envRT.texture; old?.dispose();
  }
  // Canopy glass and propeller discs, over the finished sky and haze
  front(cam) {
    const r = this.r, S = this.scene, m = cam.layers.mask, mw = S.matrixWorldAutoUpdate; frontU.tFront.value = this.main.depthTexture; frontU.uFront.value = 1; frontU.uDay.value = 1 - this.night * .985; cam.layers.set(FRONT); S.matrixWorldAutoUpdate = false; r.setRenderTarget(this.scn); r.render(S, cam);
    S.matrixWorldAutoUpdate = mw; cam.layers.mask = m; frontU.uFront.value = 0; frontU.uDay.value = 1; frontU.tFront.value = null;
  }
  // The whole scene has moved by (-x, -z): clouds, their shadows and the last picture go with it
  shift(x, z) { this.drift.x += x; this.drift.y += z; const D = this.D, S = this.clouds.su.uCS.value, m = new T.Matrix4().makeTranslation(x, 0, z), W = this.was; S.x -= x; S.y -= z; D.uPrev.value.multiply(m); this.cinU?.uPv?.value.multiply(m); if (W) { W.c.x -= x; W.c.z -= z; if (W.pose) { W.pose.p.x -= x; W.pose.p.z -= z; } } }
  // Matrices for taaS, all measured from the camera so that they stay exact far from the middle of the map
  follow(cam) {
    const u = this.taaU, F = this.own, W = this.was, rot = new T.Matrix4().extractRotation(cam.matrixWorld), inv = rot.clone().transpose(), now = new T.Matrix4().multiplyMatrices(this.plain, inv), c = cam.position.clone();
    u.uRay.value.multiplyMatrices(rot, cam.projectionMatrixInverse); u.uNow.value.copy(now); const pose = F ? { p: F.pos.clone(), q: F.q.clone() } : null, fw = new T.Vector3(0, 0, -1).applyMatrix4(rot);
    const cut = !W || W.shot !== this.shot || W.F !== F || fw.dot(W.fw) < .8 || c.distanceTo(W.c) > 150; u.uKeepT.value = cut ? 0 : this.compU.uRain.value + this.compU.uSnow.value > 0 ? .8 : .9;
    if (!cut) { const m = new T.Matrix4(), d = c.clone().sub(W.c); u.uWas.value.copy(W.now).multiply(m.makeTranslation(d.x, d.y, d.z)); if (pose) { const a = c.clone().sub(pose.p), b = W.pose.p.clone().sub(W.c); u.uWasA.value.copy(W.now).multiply(m.makeTranslation(b.x, b.y, b.z)).multiply(m.makeRotationFromQuaternion(W.pose.q.clone().multiply(pose.q.clone().invert()))).multiply(m.makeTranslation(a.x, a.y, a.z)); u.uAc.value.set(-a.x, -a.y, -a.z, F.s.size * .62 + 1); } else u.uAc.value.w = 0; }
    this.was = { now, c, pose, fw, F, shot: this.shot };
  }
  // Lets go prepare surfaces for the picture that the scene is drawn into
  ready(cam, go) { this.r.setRenderTarget(this.main); try { return go(); } finally { this.r.setRenderTarget(null); } }
  render(cam, target = null) {
    const steady = this.old && !target; if (steady) { const n = this.jn = (this.jn || 0) % 16 + 1, hal = b => { let f = 1, v = 0, i = n; while (i) { f /= b; v += f * (i % b); i = Math.floor(i / b); } return v - .5; }; (this.plain ||= new T.Matrix4()).copy(cam.projectionMatrix); const e = cam.projectionMatrix.elements; e[8] += hal(2) * 2 / this.main.width; e[9] += hal(3) * 2 / this.main.height; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); }
    const r = this.r, D = this.D, go = (sc, to) => { r.setRenderTarget(to); r.render(sc, cam0); }, auto = r.shadowMap.autoUpdate; r.setRenderTarget(this.main); r.setClearColor(0, 0); r.clear(); r.render(this.scene, cam); r.shadowMap.autoUpdate = false;
    D.uCam.value.copy(cam.position); D.uInv.value.copy(cam.matrixWorld).multiply(cam.projectionMatrixInverse); D.uNF.value.set(cam.near, cam.far);
    D.uAo.value = this.q.ao ? 1 : 0; if (this.q.ao) { go(this.aoS, this.ao); D.tAo.value = this.ao.texture; }
    if (D.uCl.value.z > .01) { this.clouds.shadow(D, cam); go(this.cloudS, this.cl); const [a, b] = this.his; D.tCur.value = this.cl.textures[0]; D.tDp.value = this.cl.textures[1]; D.tHis.value = b.texture; go(this.accS, a); this.his = [b, a]; this.compU.tCl.value = a.texture; D.uKeep.value = .88; } else { if (D.uKeep.value !== -1) { D.uKeep.value = -1; go(this.cloudS, this.cl); } this.compU.tCl.value = this.cl.textures[0]; }
    // Where the sun stands on the screen, for glare
    { const g = this.finU.uSunP.value, v = this.sv ||= new T.Vector3(), up = this.sun.y; v.copy(this.sun).multiplyScalar(1000).add(cam.position); const front = v.sub(cam.position).dot(cam.getWorldDirection(this.sv2 ||= new T.Vector3())) > 0; v.copy(this.sun).multiplyScalar(1000).add(cam.position).project(cam); g.set(v.x * .5 + .5, v.y * .5 + .5, front && up > -.02 && Math.abs(v.x) < 1.02 && Math.abs(v.y) < 1.02 ? .9 : 0, cam.aspect); }
    D.uPrev.value.copy(cam.projectionMatrix).multiply(cam.matrixWorldInverse); go(this.compS, this.scn); this.front(cam); let out = this.scn; if (steady) { this.follow(cam); const [a, b] = this.old; this.taaU.tS.value = out.texture; this.taaU.tH.value = b.texture; go(this.taaS, a); this.old = [b, a]; out = a; } if (this.cineOn && this.scn2) { this.cinU.tS.value = out.texture; go(this.cinS, this.scn2); out = this.scn2; } this.cineOn = false; this.cinU.uPv.value.copy(D.uPrev.value);
    const B = this.bl, u = this.blU; u.uUp.value = 0; for (let k = 0; k < B.length; k++) { u.t.value = (k ? B[k - 1] : out).texture; go(this.blS, B[k]); } u.uUp.value = 1; for (let k = B.length - 1; k > 0; k--) { u.t.value = B[k].texture; go(this.upS, B[k - 1]); }
    this.finU.tS.value = out.texture; this.finU.uSeed.value = D.uTime.value % 10; go(this.finS, target); r.shadowMap.autoUpdate = auto; if (steady) { cam.projectionMatrix.copy(this.plain); cam.projectionMatrixInverse.copy(this.plain).invert(); }
  }
}
