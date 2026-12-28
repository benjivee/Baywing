// Atmosphere: single-scattering sky, aerial perspective, ray-marched clouds, stars and tone mapping.
import * as T from 'three';
import { PRESETS } from './weather.js';
import { Clouds, DENS, CSHADE } from './clouds.js';
const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const COMMON = `const float PI=3.14159265;
vec2 dir2uv(vec3 d){float e=asin(clamp(d.y,-1.,1.))/(PI*.5);return vec2(atan(d.x,-d.z)/(2.*PI)+.5,.5+.5*sign(e)*sqrt(abs(e)));}
vec3 uv2dir(vec2 u){float v=u.y*2.-1.;float e=sign(v)*v*v*PI*.5;float a=(u.x-.5)*2.*PI;return vec3(sin(a)*cos(e),sin(e),-cos(a)*cos(e));}`;
const quad = (mat) => { const s = new T.Scene(), m = new T.Mesh(new T.PlaneGeometry(2, 2), mat); m.frustumCulled = false; s.add(m); return s; };
const cam0 = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
export class Sky {
  constructor(renderer, scene, q) {
    this.r = renderer; this.scene = scene; this.q = q; this.sun = new T.Vector3(0, 1, 0); this.w = PRESETS.few; this.drift = new T.Vector2();
    this.dir = new T.DirectionalLight(0xffffff, 3); this.dir.castShadow = true; this.dir.shadow.mapSize.set(q.shadow, q.shadow); this.dir.shadow.bias = -.0004; this.dir.shadow.normalBias = .06; scene.add(this.dir, this.dir.target); this.hemi = new T.HemisphereLight(0x88aaff, 0x554433, 1); scene.add(this.hemi); this.dir.layers.enable(1); this.hemi.layers.enable(1);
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
vec3 skyc(vec3 d){return texture2D(tLut,dir2uv(vec3(d.x,max(d.y,.0),d.z))).rgb;}
void fogT(vec3 rd,float t,out vec3 tr){float y0=max(uCam.y,0.);float k=rd.y;float a1=abs(k)<1e-4?t*exp(-y0/1500.):exp(-y0/1500.)*(1.-exp(-k*t/1500.))/(k/1500.);float a2=abs(k)<1e-4?t*exp(-y0/8000.):exp(-y0/8000.)*(1.-exp(-k*t/8000.))/(k/8000.);float a3=uFog.x>0.?(abs(k)<1e-4?t*exp(-y0/uFog.y):exp(-y0/uFog.y)*(1.-exp(-k*t/uFog.y))/(k/uFog.y)):0.;tr=exp(-(uHaze*a1+uFog.x*a3+vec3(5.8,13.5,33.1)*1e-6*.75*a2));}
vec3 fogC(vec3 rd){vec3 d=normalize(vec3(rd.x,max(rd.y,.02),rd.z));vec3 c=skyc(d)*mix(vec3(.66,.74,.86),vec3(1.),smoothstep(-.02,.16,rd.y));return mix(c,vec3(dot(c,vec3(.33)))*(uFog.x>0.?vec3(.90,.94,1.):vec3(.42,.45,.5)),uOv);}`;
    this.cloudMat = new T.ShaderMaterial({ depthTest: false, vertexShader: VS, uniforms: D, defines: { STEPS: q.cloudSteps, ...(q.cloudSteps > 60 ? { FINE: 1 } : {}) }, fragmentShader: HELP.replace('uniform vec4 uCl;uniform vec2 uDr,uNF;', 'uniform vec2 uNF;').replace(',uTime', '') + DENS + CSHADE + `
layout(location=1) out highp vec4 oD;
float hg(float m,float g){return (1.-g*g)/pow(1.+g*g-2.*g*m,1.5);}
void main(){vec3 rd=ray(vUv);gl_FragColor=vec4(0.,0.,0.,1.);oD=vec4(0.);if(uCl.z<.01)return;float z=texture2D(tD,vUv).r;float tmax=z>=1.?1.2e5:ldist(z)/max(dot(rd,ray(vec2(.5))),.05);bool solid=tmax<1.2e5;if(tmax<250.)tmax=1.2e5;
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
    this.aoMat = new T.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms: D, fragmentShader: HELP + `vec3 at(vec2 u,out float z){z=ldist(texture2D(tD,u).r);vec3 r=ray(u);return r*z/max(dot(r,ray(vec2(.5))),.05);}
void main(){float z,s;if(texture2D(tD,vUv).r>=1.){gl_FragColor=vec4(1.);return;}vec3 p=at(vUv,z);if(z>420.){gl_FragColor=vec4(1.);return;}vec2 px=1./vec2(textureSize(tD,0))*2.;
vec3 r=at(vUv+vec2(px.x,0.),s),l=at(vUv-vec2(px.x,0.),s),u=at(vUv+vec2(0.,px.y),s),d=at(vUv-vec2(0.,px.y),s);vec3 dx=length(r-p)<length(p-l)?r-p:p-l,dy=length(u-p)<length(p-d)?u-p:p-d;vec3 n=normalize(cross(dx,dy));if(dot(n,p)>0.)n=-n;
float R=clamp(z*.05,.25,5.),a=6.2832*fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))),o=0.;vec2 sc=vec2(uInv[1][1]/uInv[0][0],1.);sc.x=float(textureSize(tD,0).y)/float(textureSize(tD,0).x);float k=.05*z>5.?5./z:.05;
for(int i=0;i<9;i++){float f=(float(i)+.5)/9.,b=a+float(i)*2.39996;vec2 q=vUv+vec2(cos(b),sin(b))*f*k*1.15*sc;vec3 v=at(q,s)-p;float L=dot(v,v);o+=max(0.,dot(v,n)-.02*R)/(L+.02*R*R)*R*pow(max(0.,1.-L/(R*R*2.)),2.);}
gl_FragColor=vec4(pow(clamp(1.-o/9.*1.15,0.,1.),1.3));}` }); this.aoS = quad(this.aoMat);
    this.compU = { ...D, tC: { value: null }, tCl: { value: null }, uRain: { value: 0 }, uSnow: { value: 0 }, uAir: { value: new T.Vector3(0, 9, 0) }, uRes: { value: new T.Vector2() } };
    // Puts the lit scene, air, sky and clouds together, still in full brightness range
    this.compMat = new T.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms: this.compU, fragmentShader: HELP + `uniform highp sampler3D tShp;uniform sampler2D tWea;uniform float uAlto;uniform sampler2D tC,tCl,tAo;uniform float uRain,uSnow,uAo;uniform vec3 uAir;uniform vec2 uRes;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 stars(vec3 d){if(d.y<0.)return vec3(0);vec3 a=abs(d);vec2 u=a.y>a.x&&a.y>a.z?d.xz/a.y:a.x>a.z?d.yz/a.x+7.:d.xy/a.z+13.;u*=170.;vec2 c=floor(u);float h=h21(c);if(h<.985)return vec3(0);vec2 o=vec2(h21(c+1.),h21(c+2.));float r=length(fract(u)-.2-.6*o);return vec3(.8,.88,1.)*smoothstep(.16,.0,r)*pow(h21(c+3.),4.)*1.6*smoothstep(0.,.25,d.y);}
void main(){vec3 rd=ray(vUv);vec4 s=texture2D(tC,vUv);float z=texture2D(tD,vUv).r,t=1e6;vec3 c=s.rgb;
if(z<1.){t=ldist(z)/max(dot(rd,ray(vec2(.5))),.05);if(uAo>.5&&t<420.){vec2 a=1./vec2(textureSize(tAo,0));float o=(texture2D(tAo,vUv+a*vec2(-1.,-1.)).r+texture2D(tAo,vUv+a*vec2(1.,-1.)).r+texture2D(tAo,vUv+a*vec2(-1.,1.)).r+texture2D(tAo,vUv+a).r)*.25;c*=mix(1.,o,smoothstep(420.,200.,t));}
vec3 tr;fogT(rd,t,tr);c=c*tr+(fogC(rd)+uNight*vec3(.0018,.0022,.004))*(1.-tr)*s.a;}
if(s.a<.999){vec3 sky=fogC(rd);float mu=dot(rd,uSun);sky+=uSunC*(smoothstep(.99995,.99998,mu)*60.+pow(max(mu,0.),900.)*.5+pow(max(mu,0.),60.)*.035)*step(-.01,rd.y);if(uNight>.02){sky+=stars(rd)*uNight*uNight*uNight+vec3(.0025,.0035,.007)*uNight;
vec3 md=normalize(vec3(-uSun.x,abs(uSun.y)+.25,-uSun.z+.3));sky+=uNight*vec3(1.,.97,.88)*(smoothstep(.99994,.99996,dot(rd,md))*.9+pow(max(dot(rd,md),0.),400.)*.012);}if(uAlto>.01&&rd.y>.015&&uCam.y<4900.){float ct=(5000.-uCam.y)/rd.y;vec2 p=uCam.xz+rd.xz*ct+uDr*1.5;float m=texture(tWea,p/70000.+.3).b,k=texture(tShp,vec3(p/7600.,.37)).g*.6+texture(tShp,vec3(p/3100.,.71)).g*.4;float a=smoothstep(1.02-uAlto*.55,1.30-uAlto*.45,m*.8+k*.62)*smoothstep(.015,.12,rd.y)*.9,th=smoothstep(.45,.75,k);sky=mix(sky,uSunC*(.11+.16*(1.-th)+.4*pow(max(mu,0.),14.))+uAmb*(.55-.12*th)+skyc(vec3(rd.x,.12,rd.z))*.35*(1.-smoothstep(.05,.3,uSun.y)),a);}
if(uCir>.01&&rd.y>.012&&uCam.y<9400.){float ct=(9600.-uCam.y)/rd.y;vec2 p=(uCam.xz+rd.xz*ct+uDr*2.2)*mat2(.86,.5,-.5,.86);vec2 wv=vec2(texture(tWea,p/140000.).b,texture(tWea,p/117000.+.4).g)-.5;p+=wv*vec2(1500.,1300.);
float k=texture(tWea,p/vec2(230000.,150000.)+.15).b,f=texture(tWea,p/vec2(210000.,34000.)+.6).b*.44+texture(tWea,p/vec2(93000.,11000.)+.1).b*.30+texture(tWea,p/vec2(51000.,7900.)).b*.17+texture(tWea,p/vec2(27000.,3900.)+.3).g*.09;
float a=smoothstep(1.02-uCir*.45,1.62-uCir*.45,f+k*.62)*(.30+.55*uCir)*smoothstep(.012,.14,rd.y);sky=mix(sky,sky*.5+uSunC*(.13+.42*pow(max(mu,0.),10.))+uAmb*.34,a);}c+=sky*(1.-s.a);}
vec2 px=1./uRes;vec4 cl=(texture2D(tCl,vUv+px*vec2(-.5,-.5))+texture2D(tCl,vUv+px*vec2(.5,-.5))+texture2D(tCl,vUv+px*vec2(-.5,.5))+texture2D(tCl,vUv+px*.5))*.25;cl=mix(vec4(0.,0.,0.,1.),cl,smoothstep(150.,250.,t));c=c*cl.a+cl.rgb;
if(uRain+uSnow>0.){float sp=length(uAir);vec3 a=uAir/sp,e1=normalize(cross(a,abs(a.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))),e2=cross(a,e1);float ct=dot(rd,a),st=max(sqrt(1.-ct*ct),.02),ph=atan(dot(rd,e1),dot(rd,e2))/6.28319,px1=1.3/(uRes.y*2.);float sum=0.;
for(int i=0;i<4;i++){float D=2.2*pow(2.1,float(i)),n=floor(D*(uSnow>0.?17.:21.)),L=max(uSnow>0.?1.6:2.6,sp*.09);float u=ph*n,id=floor(u),r0=h21(vec2(id,float(i)*7.+3.)),v=(D*(.75+.5*r0)*ct/st+uTime*sp)/L+r0*9.,iv=floor(v),r1=h21(vec2(id*1.7+iv*3.1,iv+float(i)*11.));if(r1<(uSnow>0.?.35:.45))continue;
float w=6.28319*D/n,dx=abs(fract(u)-.5-(r1-.72)*.9)*w,dy=abs(fract(v)-.5)*L,dd=D/st,wd=max(uSnow>0.?.014:.0022,dd*px1),ln=uSnow>0.?max(.014,sp*.0035):min(sp*.014,1.4);float k=smoothstep(wd,wd*.25,dx)*smoothstep(ln,ln*.4,dy)*min(1.,(uSnow>0.?.022:.004)/wd)*step(D*.6,t);sum+=k*exp(-dd*(uSnow>0.?.02:.03));}
c+=sum*(uAmb+uSunC*.012+.012*uNight)*(uSnow*.75+uRain*.5)*(1.-.45*smoothstep(60.,200.,sp));}
gl_FragColor=vec4(min(c,vec3(200.)),1.);}` }); this.compS = quad(this.compMat);
    // The last pass runs at the size of the screen: smooth edges, sharpen, glow, film curve
    this.finU = { tS: { value: null }, tBl: { value: null }, uExp: this.expU = { value: 1 }, uGrey: { value: 0 }, uSeed: { value: 0 }, uWarm: { value: 0 }, uSunP: { value: new T.Vector4(0, 0, 0, 1.8) }, uDrop: { value: new T.Vector3() } }; this.compU.uExp = this.expU; this.compU.uGrey = this.finU.uGrey;
    this.finMat = new T.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms: this.finU, fragmentShader: `varying vec2 vUv;uniform sampler2D tS,tBl;uniform float uExp,uGrey,uSeed,uWarm;uniform vec4 uSunP;uniform vec3 uDrop;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 film(vec3 c){c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*c;c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081);return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.);}
vec3 S(vec2 u){return texture2D(tS,u).rgb;}float B(vec3 c){return sqrt(min(dot(c,vec3(.3,.6,.1))*uExp,1.5));}
vec3 clean(vec2 uv){vec2 px=1./vec2(textureSize(tS,0));vec3 m=S(uv),A=S(uv+vec2(-.75,-.75)*px),C=S(uv+vec2(.75,-.75)*px),D=S(uv+vec2(-.75,.75)*px),E=S(uv+vec2(.75,.75)*px);float a=B(A),b=B(C),c=B(D),d=B(E),e=B(m),lo=min(e,min(min(a,b),min(c,d))),hi=max(e,max(max(a,b),max(c,d)));
vec3 mn=min(m,min(min(A,C),min(D,E))),mx=max(m,max(max(A,C),max(D,E)));float edge=smoothstep(max(.04,hi*.12),max(.09,hi*.26),hi-lo);vec3 sharp=clamp(m+(m-(A+C+D+E)*.25)*.85,mn,mx);if(edge<=0.)return sharp;
vec2 dir=vec2(c+d-a-b,a+c-b-d);dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+max((a+b+c+d)*.03,.008)),-6.,6.)*px;vec3 n=.5*(S(uv-dir/6.)+S(uv+dir/6.)),f=n*.5+.25*(S(uv-dir*.5)+S(uv+dir*.5));float q=B(f);return mix(sharp,q<lo||q>hi?n:f,edge);}
// Rain on the canopy: beads that creep up and back with the airflow and bend the view behind them
vec2 bead(vec2 u,float n,float sp){u.x*=uSunP.w;u*=n;u.y-=uDrop.y*sp;vec2 i=floor(u),f=fract(u)-.5;float r=h21(i+n);if(r>uDrop.x)return vec2(0.);vec2 o=(vec2(h21(i+3.),h21(i+7.))-.5)*.6;vec2 d=f-o;d.y*=mix(1.,.45,uDrop.z);float R=.10+.2*fract(r*37.),l=length(d);return l<R?d/R*sqrt(max(0.,1.-l/R))*.9:vec2(0.);}
void main(){vec2 uv=vUv;if(uDrop.x>0.){vec2 b=bead(vUv,9.,.35)+bead(vUv+.37,19.,.2)*.6+bead(vUv+.71,37.,0.)*.35;uv=clamp(vUv-b*.045,.001,.999);}vec3 c=clean(uv);
if(uSunP.z>0.){vec2 px=1./vec2(textureSize(tS,0));float v=0.;for(int i=0;i<5;i++){vec3 q=S(uSunP.xy+vec2(i==1?3.:i==2?-3.:0.,i==3?3.:i==4?-3.:0.)*px);v+=clamp(dot(q,vec3(.33))/6.-.15,0.,1.)*.2;}if(v>0.){vec2 d=(vUv-uSunP.xy)*vec2(uSunP.w,1.);float l=length(d),a=atan(d.y,d.x);vec3 sc=S(uSunP.xy);sc/=max(max(sc.r,sc.g),max(sc.b,1e-3));
float ray=.6+.4*pow(abs(sin(a*3.+.4)),9.)+.25*pow(abs(sin(a*7.+1.1)),14.);c+=sc*v*uSunP.z*(.55*exp(-l*5.5)*ray+.10*exp(-l*1.4)+1.6*exp(-l*22.));}}
c=mix(c,texture2D(tBl,vUv).rgb*.40,.09);vec2 q=vUv-.5;c*=1.-dot(q,q)*.34;c=film(c*uExp*1.72*vec3(1.01+uWarm*.03,1.,.99-uWarm*.03));
float L=dot(c,vec3(.25,.65,.10));c=max(mix(vec3(L),c,1.17),0.);c=mix(c,c*c*(3.-2.*c),.24);float r=length(q)*1.42;c=mix(c,vec3(L),clamp(uGrey*1.3,0.,1.)*.9);c*=1.-smoothstep(1.35-uGrey*1.5,1.6-uGrey*1.1,r+uGrey*.25)*step(.01,uGrey);
c=mix(c*12.92,1.055*pow(max(c,vec3(1e-6)),vec3(1./2.4))-.055,step(.0031308,c));gl_FragColor=vec4(c+(h21(gl_FragCoord.xy+uSeed)-.5)/255.,1.);}` }); this.finS = quad(this.finMat);
    // Glow in five sizes: shrink step by step, then add each back onto the next larger
    this.blU = { t: { value: null }, uUp: { value: 0 } }; const bl = (blend) => quad(new T.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VS, uniforms: this.blU, ...(blend ? { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor } : {}), fragmentShader: `varying vec2 vUv;uniform sampler2D t;uniform int uUp;void main(){vec2 p=1./vec2(textureSize(t,0));vec3 c=vec3(0.);if(uUp==0){c=min(texture2D(t,vUv).rgb,vec3(60.))*.2;for(int i=0;i<4;i++)c+=min(texture2D(t,vUv+(vec2(float(i&1),float(i>>1))*2.-1.)*p).rgb,vec3(60.))*.2;}else{for(int y=-1;y<2;y++)for(int x=-1;x<2;x++)c+=texture2D(t,vUv+vec2(x,y)*p).rgb*float((2-abs(x))*(2-abs(y)))/16.;c*=.62;}gl_FragColor=vec4(c,1.);}` })); this.blS = bl(false); this.upS = bl(true);
  }
  setQuality() { const d = this.cloudMat.defines, q = this.q; d.STEPS = q.cloudSteps; d.SHAFTS = q.shafts || 1; q.cloudSteps > 60 ? d.FINE = 1 : delete d.FINE; q.shafts ? delete d.LOW : d.LOW = 1; this.cloudMat.needsUpdate = true; }
  async load() {
    const b = await (await fetch(new URL('../assets/noise.png', import.meta.url))).blob(), im = await createImageBitmap(b, { colorSpaceConversion: 'none' }), c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, 512, 512).data, o = new Uint8Array(64 ** 3 * 4);
    for (let z = 0; z < 64; z++) for (let y = 0; y < 64; y++) { const s = (((z >> 3) * 64 + y) * 512 + (z & 7) * 64) * 4; o.set(d.subarray(s, s + 256), (z * 4096 + y * 64) * 4); }
    const t = new T.Data3DTexture(o, 64, 64, 64); t.format = T.RGBAFormat; t.minFilter = t.magFilter = T.LinearFilter; t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; this.D.tVol.value = t; return t;
  }
  resize(w, h) {
    const key = [w, h, this.q.msaa, this.q.cloudScale, this.q.ao].join(); if (key === this.key) return; this.key = key; for (const t of this.rts || []) t.dispose(); const L = this.rts = [], rt = (W, H, o) => { const t = new T.WebGLRenderTarget(Math.max(2, W | 0), Math.max(2, H | 0), { type: T.HalfFloatType, depthBuffer: false, ...o }); L.push(t); return t; };
    const dt = new T.DepthTexture(w, h, T.UnsignedIntType); dt.minFilter = dt.magFilter = T.NearestFilter; this.main = rt(w, h, { samples: this.q.msaa, depthBuffer: true, depthTexture: dt }); const small = this.r.extensions.has('EXT_color_buffer_float') ? { format: T.RGBFormat, type: T.UnsignedInt101111Type } : {}; this.scn = rt(w, h, small);
    this.bl = []; for (let k = 0, a = w / 2, b = h / 2; k < 5 && Math.min(a, b) > 4; k++, a /= 2, b /= 2) this.bl.push(rt(a, b, small));
    const s = this.q.cloudScale; this.cl = rt(w * s, h * s, { count: 2 }); this.his = [rt(w * s, h * s), rt(w * s, h * s)]; this.D.uKeep.value = 0; if (this.q.ao) this.ao = rt(w / 2, h / 2, { type: T.UnsignedByteType, format: T.RedFormat });
    this.D.tD.value = dt; this.compU.tC.value = this.main.texture; this.compU.uRes.value.set(this.cl.width, this.cl.height); this.finU.tS.value = this.scn.texture; this.finU.tBl.value = this.bl[0].texture;
  }
  // hour: local solar time. Latitude 37.6 N, mid October to match the imagery.
  set(hour, w) { this.w = w; this.hour = hour; const dec = -10 * Math.PI / 180, lat = 37.6 * Math.PI / 180, H = (hour - 12.5) * Math.PI / 12, sy = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H), e = -Math.cos(dec) * Math.sin(H), n = Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(H); this.sun.set(e, sy, -n).normalize(); this.lastAlt = -1; }
  // Rain and snow fall towards the camera along the air that meets it. pilot: the flight, when the camera is in the cockpit.
  air(vel, pilot, dt) { const w = this.w, u = this.compU.uAir.value, a = (w.dir + 180) * Math.PI / 180, fall = w.snow ? 1.6 : 8.5; u.set(vel.x - Math.sin(a) * w.wind, vel.y + fall, vel.z + Math.cos(a) * w.wind); if (u.lengthSq() < 1) u.y = 1; const d = this.finU.uDrop.value, on = pilot && w.rain && pilot.pos.y < w.base + 800 ? 1 : 0, V = pilot ? pilot.tas : 0; d.x += ((on ? .62 - .34 * Math.min(1, V / 160) : 0) - d.x) * Math.min(1, dt * .8); if (d.x < .01 && !on) d.x = 0; d.y += dt * (.12 + Math.min(1.6, V * .012)); if (d.y > 400) d.y = 0; d.z = Math.min(1, V / 90); }
  update(dt, cam, world, focus) {
    const s = this.sun, w = this.w, el = s.y, sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }; this.night = 1 - sm(-.13, .06, el); const D = this.D; D.uTime.value += dt; D.uFrame.value++; D.uNight.value = this.night; D.uHaze.value = 3 / (w.vis * 1000);
    D.uFog.value.set(w.fog, w.fogH); D.uCir.value = w.cirrus; D.uAlto.value = w.alto || 0; if (w.bolt) { this.fl = (this.fl || 0) * Math.exp(-dt * 9); if (Math.random() < dt * .11) { this.fl = 1; this.thunder?.(); } D.uFlash.value = this.fl * (.5 + .5 * Math.random()); } else D.uFlash.value = 0;
    D.uOv.value = sm(.6, .8, w.cov) * (cam.position.y < w.top ? (w.rain ? .9 : .55) : 0) + (w.fog ? .95 * Math.exp(-cam.position.y / (w.fogH * 4)) : 0);
    const wa = (w.dir + 180) * Math.PI / 180; this.drift.x -= Math.sin(wa) * w.wind * dt; this.drift.y += Math.cos(wa) * w.wind * dt;
    const m = 1 / (Math.max(el, 0) + .15 * Math.pow(Math.max(.1, 93.9 - Math.acos(Math.min(1, Math.max(el, -.02))) * 57.3), -1.25)), k = sm(-.03, .06, el), under = cam.position.y < w.base ? 1 : sm(w.top, w.base, cam.position.y), block = 1 - .93 * sm(.58, .8, w.cov) * under;
    const sc = [.042, .098, .24].map(t => Math.exp(-t * Math.min(m, 40) * 1.05) * k); this.sc = sc; D.uSunC.value.setRGB(...sc.map(v => v * 5)); this.dir.color.setRGB(...sc); this.dir.intensity = 4.9 * block; const moon = this.night * .035; if (k < .02) { this.dir.color.setRGB(.6, .75, 1); this.dir.intensity = moon * 1.5; }
    const day = sm(-.15, .35, el), z = [.180, .216, .292].map(v => v * (day * 1.15 + .003)), warm = sm(.35, .0, el) * sm(-.12, .02, el); z[0] += .045 * warm; z[1] += .02 * warm; if (w.cov > .6) { const g = (z[0] + z[1] + z[2]) / 3 * (w.rain ? .75 : 1.25), f = sm(.58, .8, w.cov) * under; for (let i = 0; i < 3; i++) z[i] += (g - z[i]) * f; } D.uAmb.value.setRGB(z[0] * 1.25 + this.night * .004, z[1] * 1.2 + this.night * .004, z[2] * 1.05 + this.night * .006);
    this.hemi.color.setRGB(z[0] * 1.1 + .006 * this.night, z[1] * 1.1 + .008 * this.night, z[2] * 1.05 + .014 * this.night); this.hemi.groundColor.setRGB(.16 * day * block + .002, .14 * day * block + .002, .11 * day * block + .002); this.hemi.intensity = 2.75; this.dark = block;
    const f = focus, d = this.shR || 40; this.dir.target.position.copy(f); this.dir.position.copy(f).addScaledVector(k < .02 ? new T.Vector3(-s.x, Math.abs(s.y) + .3, -s.z).normalize() : new T.Vector3(s.x, Math.max(s.y, .04), s.z).normalize(), 400); const c = this.dir.shadow.camera; if (c.right !== d) { c.left = c.bottom = -d; c.right = c.top = d; c.near = 50; c.far = 900; c.updateProjectionMatrix(); }
    D.uCl.value.set(w.base, w.top, w.cov, w.dens); { const g = this.clouds.shade(focus, this.sun, D); this.ls = this.ls === undefined || dt < .002 ? g : this.ls + (g - this.ls) * Math.min(1, dt * 2.5); if (k >= .02) this.dir.intensity *= this.ls; } if (world) { const u = world.u; u.tVol.value = D.tVol.value; { const v = world.wide.u; v.tCS.value = D.tCS.value; v.uCS.value = D.uCS.value; v.uCSun.value.copy(s); v.uLS.value = k >= .02 ? 1 / this.ls : 1; u.tWea.value = D.tWea.value; } u.uNight.value = this.night; u.uSunDir.value.copy(s); u.uSunCol.value.setRGB(...sc.map(v => v * 5 * block)); u.uCov.value = w.cov > .75 ? 0 : w.cov; u.uCloud.value.set(w.base, w.top, this.drift.x, this.drift.y); u.uWet.value = w.wet; u.uSnow.value = w.snow; u.uWind.value = w.wind; u.uZen.value.setRGB(z[0] * .9, z[1] * .95, z[2]); u.uHor.value.setRGB(z[0] * 2.2, z[1] * 1.9, z[2] * 1.35); world.lightU.uInt.value = .12 + this.night * 1.1 + (1 - Math.min(1, w.vis / 20)) * .5; world.lightU.uFar.value = w.vis * 420; }
    this.finU.uWarm.value = warm - (1 - block) * 1.6; this.compU.uExp.value = 1.0 + this.night * 5 + warm * .5 + (1 - block) * .55; const under2 = cam.position.y < w.base + 800 ? 1 : 0; this.compU.uRain.value = w.rain * under2; this.compU.uSnow.value = w.snow && w.cov > .6 ? under2 : 0;
    const alt = cam.position.y; if (this.lastAlt < 0 || Math.abs(alt - this.lastAlt) > 150 + this.lastAlt * .05) { this.lastAlt = Math.max(0, alt); this.lutMat.uniforms.uAlt.value = alt; this.lutMat.uniforms.uHaze.value = Math.min(4, 45 / w.vis); this.r.setRenderTarget(this.lut); this.r.render(this.lutS, cam0); this.r.setRenderTarget(null); this.envDirty = true; }
  }
  env() { // environment map for reflections on metal and glass
    if (!this.envDirty || (this.envT && performance.now() - this.envT < 4000)) return; this.envDirty = false; this.envT = performance.now(); if (!this.pm) { this.pm = new T.PMREMGenerator(this.r); this.envS = new T.Scene(); this.envM = new T.ShaderMaterial({ side: T.BackSide, uniforms: { tLut: { value: this.lut.texture }, uG: { value: new T.Color() }, uC: { value: new T.Color() }, uCv: { value: 0 } }, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 d;uniform sampler2D tLut;uniform vec3 uG,uC;uniform float uCv;${COMMON}float h(vec2 v){return fract(sin(dot(v,vec2(12.9,78.2)))*43758.5);}float N(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}void main(){vec3 n=normalize(d);vec3 s=texture2D(tLut,dir2uv(vec3(n.x,max(n.y,0.),n.z))).rgb;s=mix(s,vec3(dot(s,vec3(.3,.5,.2))),.3);if(n.y>0.){vec2 q=n.xz/(n.y+.12)*1.6;float c=.6*N(q+3.)+.4*N(q*2.3);s=mix(s,uC,smoothstep(.85-uCv*.6,1.05-uCv*.5,c)*smoothstep(0.,.12,n.y)*step(.01,uCv));}gl_FragColor=vec4(min(mix(uG,s,smoothstep(-.06,.04,n.y)),4.),1.);}` }); this.envS.add(new T.Mesh(new T.SphereGeometry(50, 32, 16), this.envM)); }
    this.envM.uniforms.uG.value.copy(this.hemi.groundColor).multiplyScalar(1.3); this.envM.uniforms.uCv.value = this.w.cov; this.envM.uniforms.uC.value.copy(this.D.uSunC.value).multiplyScalar(.13).add(this.D.uAmb.value); const old = this.envRT; this.envRT = this.pm.fromScene(this.envS); this.scene.environment = this.envRT.texture; old?.dispose();
  }
  render(cam, target = null) {
    const r = this.r, D = this.D, go = (sc, to) => { r.setRenderTarget(to); r.render(sc, cam0); }, auto = r.shadowMap.autoUpdate; r.setRenderTarget(this.main); r.setClearColor(0, 0); r.clear(); r.render(this.scene, cam); r.shadowMap.autoUpdate = false;
    D.uCam.value.copy(cam.position); D.uInv.value.copy(cam.matrixWorld).multiply(cam.projectionMatrixInverse); D.uNF.value.set(cam.near, cam.far);
    D.uAo.value = this.q.ao ? 1 : 0; if (this.q.ao) { go(this.aoS, this.ao); D.tAo.value = this.ao.texture; }
    if (D.uCl.value.z > .01) { this.clouds.shadow(D, cam); go(this.cloudS, this.cl); const [a, b] = this.his; D.tCur.value = this.cl.textures[0]; D.tDp.value = this.cl.textures[1]; D.tHis.value = b.texture; go(this.accS, a); this.his = [b, a]; this.compU.tCl.value = a.texture; D.uKeep.value = .88; } else { if (D.uKeep.value !== -1) { D.uKeep.value = -1; go(this.cloudS, this.cl); } this.compU.tCl.value = this.cl.textures[0]; }
    // Where the sun stands on the screen, for glare
    { const g = this.finU.uSunP.value, v = this.sv ||= new T.Vector3(), up = this.sun.y; v.copy(this.sun).multiplyScalar(1000).add(cam.position); const front = v.sub(cam.position).dot(cam.getWorldDirection(this.sv2 ||= new T.Vector3())) > 0; v.copy(this.sun).multiplyScalar(1000).add(cam.position).project(cam); g.set(v.x * .5 + .5, v.y * .5 + .5, front && up > -.02 && Math.abs(v.x) < 1.02 && Math.abs(v.y) < 1.02 ? .9 : 0, cam.aspect); }
    D.uPrev.value.copy(cam.projectionMatrix).multiply(cam.matrixWorldInverse); go(this.compS, this.scn);
    const B = this.bl, u = this.blU; u.uUp.value = 0; for (let k = 0; k < B.length; k++) { u.t.value = (k ? B[k - 1] : this.scn).texture; go(this.blS, B[k]); } u.uUp.value = 1; for (let k = B.length - 1; k > 0; k--) { u.t.value = B[k].texture; go(this.upS, B[k - 1]); }
    this.finU.uSeed.value = D.uTime.value % 10; go(this.finS, target); r.shadowMap.autoUpdate = auto;
  }
}
