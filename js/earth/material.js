// How the real Earth is painted: satellite pictures with fine ground detail up close, and the same moving sea as on the other maps.
// The land and water parts follow the terrain material in world.js, but read their colours from map tiles.
import * as T from 'three';
import { WIDE_GLSL } from '../gfx.js';
import { mirU, WET_GLSL } from '../mirror.js';
export const LIFT = `float lift_(vec2 p){float d=distance(p,cameraPosition.xz);return d*d/12742000.*(1.-smoothstep(26000.,60000.,d));}`;
const V4 = (...a) => ({ value: new T.Vector4(...a) }), N = v => ({ value: v });
// u: uniforms of the whole world. E: uniforms of the whole Earth (uLod, uOff, tCoast)
export function groundMat(u, E, white, black, low) {
  const m = new T.MeshLambertMaterial({ color: 0xffffff }), own = { map0: N(white), map1: N(white), uUv0: V4(1, 1, 0, 0), uUv1: V4(1, 1, 0, 0), uF: N(1), uBase: N(new T.Vector2(1, 1)), uPh: N(new T.Vector2(0, 0)), uUp: N(new T.Vector3(0, 1, 0)), uMo: N(0), uAge: N(0), uTile: V4(0, 0, 1, 1), uIce: N(0), tMk: N(black), uMk: V4(1, 1, 0, 0), uMkOn: N(0), tRd: N(black), uRd: V4(1, 1, 0, 0), uRdOn: N(0) }; m.userData.own = own;
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u, E, own, mirU);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
varying vec3 vW;varying vec2 vU;varying float vAlt;attribute vec2 aH;uniform vec3 uUp;uniform float uMo,uLod,uAge;float lft;
${LIFT}`).replace('#include <begin_vertex>', `vec3 transformed=position;vU=uv;{vec3 w0=(modelMatrix*vec4(position,1.)).xyz;float E=uMo*uLod,k=uMo>0.?max(1.-uAge,smoothstep(.72*E,.96*E,distance(w0,cameraPosition))):0.;transformed+=uUp*(aH.y-aH.x)*k;vAlt=mix(aH.x,aH.y,k);vW=(modelMatrix*vec4(transformed,1.)).xyz;lft=lift_(vW.xz);vW.y+=lft;}`)
      .replace('#include <project_vertex>', 'vec4 mvPosition=modelViewMatrix*vec4(transformed,1.);mvPosition.xyz+=mat3(viewMatrix)*vec3(0.,lft,0.);gl_Position=projectionMatrix*mvPosition;')
      .replace('#include <worldpos_vertex>', '#if defined(USE_SHADOWMAP)||defined(USE_ENVMAP)||NUM_SPOT_LIGHT_COORDS>0\nvec4 worldPosition=vec4(vW,1.);\n#endif');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vW;varying vec2 vU;varying float vAlt;uniform vec4 uUv0,uUv1,uTile,uMk,uRd,uCloud;uniform vec2 uBase,uPh,uOff;uniform vec3 uRockA,uRockB,uSandC;uniform float uF,uIce,uMkOn,uRdOn,uTime,uNight,uWet,uSnow,uWind,uCov;uniform vec3 uSunDir,uSunCol,uZen,uHor;uniform sampler2D map0,map1,tMk,tRd,tCoast,uDet,tLut,tWea,tWav;uniform highp sampler2DArray tSurf;
${WIDE_GLSL}
vec3 skyAt(vec3 d){float e=asin(clamp(d.y,0.,1.))/1.5708;return texture2D(tLut,vec2(atan(d.x,-d.z)/6.28318+.5,.5+.5*sqrt(e))).rgb;}
vec3 pic(sampler2D t,vec4 q,float b){
#ifdef LOW
vec3 c=texture2D(t,vU*q.xy+q.zw).rgb;
#else
vec3 c=texture2D(t,vU*q.xy+q.zw,-.5).rgb;
#endif
return mix(c,pow(c,vec3(.80))*.92,b);}
float wWater,edge_,coast_;vec3 wGlow,wN;vec4 mk_;vec2 PW;float road_;
#ifndef LOW
${WET_GLSL}
#endif`)
      .replace('#include <map_fragment>', `
road_=0.;
PW=vW.xz+uOff;float dist=distance(vW,cameraPosition),ph=mix(uPh.x,uPh.y,uF);vec3 c=uF>=1.?pic(map1,uUv1,uBase.y):mix(pic(map0,uUv0,uBase.x),pic(map1,uUv1,uBase.y),uF);
vec4 co=texture2D(tCoast,(uTile.xy+vU)*uTile.z);coast_=(co.r*255.-128.)*2.;vec3 mk=vec3(0.);
// Water: from the map of the coasts and lakes where it is here, else from the outline of the continents, the height and the colour
float blue=smoothstep(.0,.02,c.b-max(c.r,c.g))*step(dot(c,vec3(.33)),.12),est=max(smoothstep(6.,-6.,coast_)*step(vAlt,3.),step(vAlt,.8)*smoothstep(24.,4.,coast_)*.9*blue);mk.r=est;
if(uMkOn>.5){vec2 q=vU*uMk.xy+uMk.zw;vec4 t=texture2D(tMk,q);mk=t.rgb;mk.r=max(mk.r,smoothstep(-3.,-14.,coast_)*step(vAlt,1.));
 // The world picture shows islands and coasts smaller than its points as sea. Where the map has land they get the colour of dry grass and earth
 float bs=mix(uBase.x,uBase.y,uF);if(bs>0.){float sb=smoothstep(-.004,.01,c.b-max(c.r,c.g*.96))*(1.-smoothstep(.42,.58,mk.r));c=mix(c,mix(vec3(.085,.098,.046),vec3(.13,.105,.07),smoothstep(100.,900.,vAlt))*(1.-.45*mk.g),bs*sb);}}
if(uIce>.5){c=vec3(.62,.67,.72);mk=vec3(0.);}mk_=vec4(mk,1.);bool open=vAlt<3.&&coast_<2.;
wWater=smoothstep(.42,.58,mk.r);wGlow=vec3(0.);wN=inverseTransformDirection(normalize(vNormal),viewMatrix);
if(wWater<.99){
 float n2=texture2D(uDet,PW/97.).r,n3=texture2D(uDet,PW/613.).r,steep=1.-wN.y;
 float dry=smoothstep(-.012,.03,c.r-c.g+.02*(n2-.5)),wood=smoothstep(.28,.55,mk.g+(n2-.5)*.2),town=smoothstep(.3,.75,mk.b),white=smoothstep(.28,.5,min(c.r,min(c.g,c.b))),sandy=smoothstep(.10,.22,c.r-c.b)*smoothstep(.14,.3,c.r),rock=smoothstep(.18,.38,steep+(n2-.5)*.16)*(1.-white*.7),sand=max(sandy*.9,smoothstep(.10,.34,mk.r+(n2-.5)*.1)*smoothstep(9.,3.,vAlt)*.6);
 float A=wood>.5?2.:dry>.5?1.:0.;if(town>.6)A=5.;float w=max(rock,sand),B=rock>sand?3.:4.;
 // A photo shows this detail itself: less of it is made up
 float mk1=1.-.72*ph;float kn=exp(-dist/190.)*(1.-.35*ph),km=exp(-dist/3000.)*mk1,kf=exp(-dist/16000.)*mk1;vec2 q=PW/4.3,q2=(PW*mat2(.8,.6,-.6,.8))/61.;
#ifdef LOW
 vec4 mid=texture(tSurf,vec3(q2,w>.5?B:A));
#else
 vec4 mid=mix(texture(tSurf,vec3(q2,A)),texture(tSurf,vec3(q2,B)),w);
#endif
 vec2 bump=(mid.rg-.5)*km*(.6+.9*max(rock,wood));float l=(mid.b-.5)*km*1.45;
#ifndef LOW
 vec4 far=texture(tSurf,vec3(PW.yx/690.,rock>.5?3.:1.));bump+=(far.rg-.5)*kf*(.10+.75*rock);l+=(far.b-.5)*kf*.45;
#endif
 if(kn>.02){w=smoothstep(.35,.65,w+(mid.a-.5)*.5);
#ifdef LOW
 vec4 s=texture(tSurf,vec3(q,w>.5?B:A));
#else
 vec4 s=mix(texture(tSurf,vec3(q,A)),texture(tSurf,vec3(q,B)),w);
#endif
 bump+=(s.rg-.5)*kn*1.1;l+=(s.b-.5)*kn*1.25;}
 vec3 base=mix(vec3(dot(c,vec3(.3,.6,.1))),c,1.06);base=pow(max(base,0.),vec3(.9));float lum=dot(base,vec3(.3,.6,.1));
 base=mix(base,mix(uRockA,uRockB,n3)*(.6+lum*2.6),rock*.30*km);
 vec3 gc=mix(vec3(.085,.085,.08),mix(vec3(.09,.115,.045),vec3(.17,.14,.09),n3),smoothstep(.42,.55,n2));base=mix(base,mix(gc,base,.5),town*exp(-dist/2600.)*.7*(1.-ph));
 float gk=(1.-rock)*(1.-sand)*(1.-town)*(1.-white);base*=mix(vec3(1.),mix(vec3(.88,.95,.84),vec3(1.14,1.05,.86),smoothstep(.36,.64,n2*.5+n3*.5)),gk*.7*kf);
#ifndef NOROAD
 if(uRdOn>.5&&dist<9000.){vec4 r=texture2D(tRd,vU*uRd.xy+uRd.zw);base=mix(base,r.rgb/max(r.a,.01)*.62*(.85+.3*n2),r.a*.92*(1.-ph)*smoothstep(9000.,5000.,dist));road_=smoothstep(.35,.7,r.a);}
#endif
 diffuseColor.rgb=base*max(1.+l*1.1*(1.-.6*white),.12)*(1.-.4*uWet);wN=normalize(wN+vec3(bump.x,0.,bump.y)*1.4*(1.-.5*white));
 if(uSnow>.01){float sk=smoothstep(.55,.32,1.-wN.y+(n2-.5)*.18+(1.-uSnow)*.5)*(1.-.45*wood*(1.-.5*uSnow))*(1.-.4*town)*smoothstep(-.35,.25,.3-l+uSnow*.3)*smoothstep(.45,.05,mk.r);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.78,.84)*(.9+.12*l)*mix(1.,clamp(.5+2.4*sqrt(lum)*.62,.45,1.1),.8),sk*(1.-.18*ph));wN=normalize(mix(wN,normalize(wN+vec3(0.,1.2,0.)),sk*.5));}
 if(uNight>.01){float ub=max(mk.b,co.g*.9*(1.-uMkOn));float near_=exp(-dist/6000.);vec2 cell=floor(PW/38.),f=fract(PW/38.)-.5;float h=fract(sin(dot(cell,vec2(12.98,78.23)))*43758.5),h2=fract(h*57.3);vec2 o=(vec2(h,h2)-.5)*.5;float px=dist/900.,pt=smoothstep(.11+px*.02,.0,length(f-o))*step(.35,h),lod=exp(-dist/3500.);
 wGlow=uNight*ub*near_*(mix(.018*(.3+1.4*step(.55,h)),pt*1.5,lod)*mix(vec3(1.,.62,.28),vec3(.9,.95,1.),step(.72,h2))+(.5+n3)*.008*vec3(1.,.66,.34));
 // From high up: the lights that satellites see, broken into grains
 float g2=texture2D(uDet,PW/2100.).r*.6+texture2D(uDet,PW/430.).r*.6;wGlow+=uNight*co.g*co.g*.55*smoothstep(.42,.80,g2)*(1.-near_)*vec3(1.,.70,.38);}
}
diffuseColor.rgb=mix(diffuseColor.rgb,c*.6+vec3(.001,.004,.005),wWater);wN=normalize(mix(wN,vec3(0.,1.,0.),wWater*exp(-dist/60000.)));`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize((viewMatrix*vec4(wN,0.)).xyz);vec3 nonPerturbedNormal=normal;')
      .replace('#include <aomap_fragment>', `float cs=wcs(vW),lit=1.;
#ifdef LOW
if(wWater<.99)
#endif
lit*=wsh0(vW,vec3(0.,1.,0.));
reflectedLight.directDiffuse*=cs*uLS*lit;`)
      .replace('#include <opaque_fragment>', `
if(wWater>.01){vec3 V=normalize(cameraPosition-vW);float U=open?uWind:uWind*.35;
float gust=texture2D(uDet,PW/1900.+uTime*.0006).r+.6*(texture2D(uDet,PW.yx/430.-uTime*.002).r-.5),sg=sqrt(.0022+.0046*U)*(.72+.56*smoothstep(.25,.75,gust));
vec2 wq=PW+(vec2(texture2D(uDet,PW/2300.,5.).r,texture2D(uDet,PW.yx/2700.+.4,5.).r)-.5)*170.;vec4 wa=texture2D(tWav,wq/260.),wb=texture2D(tWav,vec2(PW.x*.79-PW.y*.61,PW.x*.61+PW.y*.79)/41.);float fa=exp(-dist/2300.),fb=exp(-dist/330.),fc=exp(-dist/9000.);vec2 sl=(wa.xy*.72*fa+mat2(.79,-.61,.61,.79)*wb.xy*.58*fb)*sg;
#ifndef LOW
vec4 wd=texture2D(tWav,vec2(wq.x*.946+wq.y*.326,-wq.x*.326+wq.y*.946)/187.);sl+=((mat2(.946,.326,-.326,.946)*wd.xy)*.51-wa.xy*.21)*sg*fa;wa.z=wa.z*.7+wd.z*.7;
vec4 wc=texture2D(tWav,vec2(PW.x*.5+PW.y*.866,-PW.x*.866+PW.y*.5)/1370.);sl+=mat2(.5,-.866,.866,.5)*wc.xy*.34*sg*fc;float var=(max(wa.a-dot(wa.xy,wa.xy)*fa*fa,0.)*.52+max(wb.a-dot(wb.xy,wb.xy)*fb*fb,0.)*.34+max(wc.a-dot(wc.xy,wc.xy)*fc*fc,0.)*.12)*sg*sg+.0006+.00022*U;
#else
float var=(max(wa.a-dot(wa.xy,wa.xy)*fa*fa,0.)*.52+max(wb.a-dot(wb.xy,wb.xy)*fb*fb,0.)*.34)*sg*sg+.001+.00022*U;
#endif
vec2 mq=vU*uMk.xy+uMk.zw;float shal=0.,edge=0.;if(uMkOn>.5){shal=1.-textureLod(tMk,mq,4.6).r;edge=1.-textureLod(tMk,mq,2.).r;}else shal=smoothstep(-26.,2.,coast_)*.5;sl*=1.-.55*smoothstep(.2,.6,edge);vec3 N=normalize(vec3(-sl.x,1.,-sl.y));float nv=max(dot(N,V),.015),rg=sqrt(var*2.);
float F=.02+.98*pow(1.-nv,5.*exp(-2.69*rg))/(1.+22.7*pow(rg,1.5));vec3 R=reflect(-V,N);R.y=abs(R.y)*(1.-rg*.6)+rg*.42;R=normalize(R);vec3 sk=mix(uHor,uZen,pow(clamp(R.y,0.,1.),.45));
#ifndef LOW
sk=mix(sk,skyAt(R),.75);
if(uCov>.01){vec2 q=vW.xz+R.xz/max(R.y,.09)*uCloud.x+uCloud.zw;float b=textureLod(tWea,q/96000.,0.).r+(textureLod(tWea,q/11000.,0.).b-.5)*.2;sk=mix(sk,uSunCol*.24+uZen*.9,smoothstep(.95-uCov,1.35-uCov,b)*.42*smoothstep(.05,.3,R.y));}
#endif
float up=max(uSunDir.y,0.);vec3 amb=uSunCol*up*.25*cs+uZen*.5;
vec3 body=mix(outgoingLight,amb*vec3(.010,.040,.060),open?.55:.35);body=mix(body,amb*mix(vec3(.010,.072,.086),vec3(.085,.185,.170),smoothstep(.18,.55,shal)),smoothstep(.02,.42,shal)*(open?.6:.25));if(open)body=mix(body,amb*vec3(.42,.42,.30)*(.8+.25*wb.z),smoothstep(.36,.60,mix(edge,1.-mk_.r,.5))*.6);
body+=vec3(.010,.044,.042)*uSunCol*cs*(.25+up)*(pow(max(dot(-V.xz,uSunDir.xz),0.),3.)*1.3+.2)*max(wa.z*.5+wb.z*.2+.1,0.)*exp(-dist/2500.);
float foam=0.;if(open){float fz=texture2D(uDet,PW/17.+sl*.6+uTime*.004).r,fy=texture2D(uDet,PW.yx/61.-uTime*.003).r;if(edge>.03){float ph=edge*21.-uTime*.55+fy*7.,roll=pow(.5+.5*sin(ph),5.);foam=roll*smoothstep(.05,.22,edge)*smoothstep(.36,.62,fz*.6+fy*.55)*.85;foam=max(foam,smoothstep(.62,.50,mk_.r+(fz-.5)*.16)*smoothstep(.34,.55,fz+.16*sin(uTime*.7+fy*9.)));foam*=min(1.,.35+U*.07)*exp(-dist/7000.);}
if(U>5.){float cap=smoothstep(1.85-U*.045,2.7-U*.045,wa.z*.9+wb.z*.35+(gust-.5)*1.6)*smoothstep(.40,.66,fz);foam=max(foam,cap*smoothstep(5.,15.,U)*.9*exp(-dist/4200.));foam+=smoothstep(7.,18.,U)*.035*smoothstep(1500.,5000.,dist)*gust;}}
vec3 H=normalize(V+uSunDir);vec2 zh=-H.xz/H.y,dz=zh-sl;float D=exp(-dot(dz,dz)/(2.*var))/(6.28318*var),Fh=.02+.98*pow(1.-max(dot(V,H),0.),5.);vec3 spec=uSunCol*min(D*Fh/(4.*pow(H.y,4.)*max(nv,.09)),70.)*.30*smoothstep(-.01,.05,uSunDir.y)*cs*lit;
vec3 wat=mix(body,sk,F)+spec;wat=mix(wat,uSunCol*(.16*up+.012)*cs+uZen*.6,clamp(foam,0.,1.)*.85);outgoingLight=mix(outgoingLight,wat,wWater);}
outgoingLight+=wGlow;
#ifndef LOW
#ifndef NOROAD
if(road_>.02&&uWet>.04&&wWater<.5)outgoingLight=mix(outgoingLight,wetGround(outgoingLight,vW,PW,puddle(PW)),road_);
#endif
#endif
#include <opaque_fragment>`); };
  if (low) m.defines = { ...m.defines, LOW: 1 }; m.customProgramCacheKey = () => 'earth'; return m;
}
