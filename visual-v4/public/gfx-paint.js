// Vehicle finishes ('paint' in gfx.js), for the player's car and for traffic in both worlds.
//   configurePaint({T,gfx,renderer})     once, from drive.js, after configureReflect
//   coat(material,'paint')               layered paint over Three's own clearcoat: colour coat, metallic flakes,
//                                        pearl shift, orange peel in the lacquer. Also 'glass', 'lens', 'trim',
//                                        'chrome' and 'plain' (tyres, plastics: dirt only)
//   wear(vehicle) / stamp(mesh,i,w)      traffic-render.js: one vehicle's state into its instanced parts
//   paintFrame({...})                    every frame from present(): steps the weathering, feeds the player's
//                                        own car, and draws the reflection probe (gfx-probe.js)
// Weathering is game state, kept per vehicle: dust builds with the metres driven on a dry road, mud is thrown
// up onto the lower panels by a wet or unsealed surface, rain washes both off and beads on the body, and
// chipped paint follows the vehicle's own damage (vehicle-physics.js `damage.condition`).
// The patch is chained like the ones in gfx-surface.js and compiled out when its features are off.
// No Three.js import: configurePaint is handed it, which keeps the rules below testable in node.
import {fbm,warp,worley,valueNoise} from './gfx-noise.js';
import {reflectState} from './gfx-reflect.js';
import {configureProbe,renderProbe,probeLive,probeUniforms,probeCadence,onProbeChange,probeHold,PROBE_HEAD,probeSample} from './gfx-probe.js';

export const WEAR=Object.freeze({
 dustPerM:1/900,      // a dry road: fully dusty after about a kilometre (a game's kilometre, not a month's)
 unsealed:4,          // off the carriageway dust gathers this much faster
 mudPerM:1/260,       // soaked road, per unit of wetness
 mudUnsealed:1/70,    // soaked ground off the carriageway
 mudDryUnsealed:1/1500,
 wash:1/22,           // per second of full rain: dust
 washMud:1/70,        // mud clings
 beadIn:1/3,beadOut:1/45,blow:1/500, // beads form in seconds, dry in under a minute, sooner at speed (per m/s)
 dustWetCap:.25,      // what rain leaves behind is not spotless
});
const clamp01=v=>v<0?0:v>1?1:v,MAP_SIZE=128,TILE=.9,FLAKE=.0013;
export const FINISHES=Object.freeze(['solid','metallic','pearl']);

// ---- Pure ----
// A stable 0..1 number for a vehicle id, so its finish and how dirty it starts never change between frames.
export function seedOf(id){let h=2166136261;for(const c of String(id))h=Math.imul(h^c.charCodeAt(0),16777619);h=Math.imul(h^(h>>>15),2246822519);return ((h^(h>>>13))>>>0)/4294967296;}
// A third of traffic is plain enamel, nearly half metallic, the rest pearl. The shader applies the same cuts.
export const finishOf=seed=>seed<.34?'solid':seed<.8?'metallic':'pearl';
const FINISH_SEED={solid:.17,metallic:.57,pearl:.9};
// One step of a vehicle's weathering. w = {dust,mud,wet} (each 0..1). speed in m/s, rain and wetness (the road's) 0..1,
// unsealed: the wheels are off the carriageway.
export function stepWear(w,dt,{speed=0,rain=0,wetness=0,unsealed=false}={}){
 const m=Math.abs(speed)*dt,dry=1-clamp01(wetness);
 let dust=w.dust+m*WEAR.dustPerM*dry*(unsealed?WEAR.unsealed:1);
 let mud=w.mud+m*(unsealed?WEAR.mudUnsealed*wetness+WEAR.mudDryUnsealed*dry:WEAR.mudPerM*wetness);
 if(rain>.02){
  // Rain takes dust down to a film and no further; a vehicle still throwing up spray keeps its mud.
  if(dust>WEAR.dustWetCap)dust=Math.max(WEAR.dustWetCap,dust-dt*rain*WEAR.wash);
  mud-=dt*rain*WEAR.washMud*(1-.7*clamp01(Math.abs(speed)/8)*clamp01(wetness));
 }
 const target=rain>.02?clamp01(rain*1.7):0;
 let wet=w.wet;
 if(target>wet)wet=Math.min(target,wet+dt*WEAR.beadIn);else wet=Math.max(target,wet-dt*(WEAR.beadOut+Math.abs(speed)*WEAR.blow));
 return {dust:clamp01(dust),mud:clamp01(mud),wet:clamp01(wet)};
}
// Is (x,z) off every mapped carriageway? roads: [{w,p:[[x,z],…]}] as a district lists them; none means a sealed street.
export function offRoad(x,z,roads,margin=1.2){
 if(!roads?.length)return false;
 for(const r of roads){
  const lim=(r.w??6)/2+margin,p=r.p;
  for(let i=1;i<p.length;i++){
   const ax=p[i-1][0],az=p[i-1][1],dx=p[i][0]-ax,dz=p[i][1]-az,l2=dx*dx+dz*dz||1,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/l2));
   if(Math.hypot(x-ax-dx*t,z-az-dz*t)<=lim)return false;
  }
 }
 return true;
}
// ?gfxpaint=-flakes,-beads,-dirt,-peel   leave a layer out (for measuring what each costs)
//           finish:pearl,dust:.8,mud:.6,wet:1,damage:.5   start the player's vehicle in this state (wet and damage stay pinned)
//           mirror                 paint becomes a plain mirror, to check what the probe shows and which way round
//           ab:probe               switch one thing off and on every 1.5 s (paint, probe, both, or a layer) and report the
//                                  mean frame time in each state (middle 80%): a cost taken in one page, whatever else the machine is doing
export const PARTS=Object.freeze(['flakes','beads','dirt','peel']);
export function parsePaint(query=''){
 const off=new Set(),set={};
 for(const raw of String(query??'').toLowerCase().split(',')){
  const s=raw.trim();if(!s)continue;
  if(s[0]==='-'){if(PARTS.includes(s.slice(1)))off.add(s.slice(1));continue;}
  const [k,v]=s.split(':');
  if(k==='finish'&&FINISHES.includes(v))set.finish=v;
  else if(s==='mirror')set.mirror=true;
  else if(k==='ab'&&(['paint','probe','both'].includes(v)||PARTS.includes(v)))set.ab=v;
  else if(['dust','mud','wet','damage'].includes(k)&&Number.isFinite(Number(v))&&v!==''&&v!==undefined)set[k]=clamp01(Number(v));
 }
 return {off,set};
}
// The weathering masks as RGBA bytes, tileable. R: where mud lands first, G: dust blotches, B: where paint chips
// first, A: long scratches. R, B and A are spread evenly over 0..255, so "the worst 30%" is a plain threshold.
// step(ms) works for about that long and returns true once bytes is complete.
const LAYERS=[
 [true,(u,v)=>{const spot=worley(u*9,v*9,9,9,611);return .6*fbm(u*4,v*4,4,4,601,4,.55)+.4*Math.min(1,spot*1.6);}],
 [false,warp((x,y)=>fbm(x,y,3,3,621,4,.5),.6,3,3,622)],
 [true,(u,v)=>{const cell=worley(u*14,v*14,14,14,631);return .55*cell+.45*fbm(u*6,v*6,6,6,632,3,.5);}],
 [true,(u,v)=>1-Math.max(valueNoise(u*4,v*90,4,90,641),.8*valueNoise(u*110,v*5,110,5,642))],
];
export function coatBaker(size=MAP_SIZE){
 const n=size*size,bytes=new Uint8Array(n*4),field=new Float32Array(n);let c=0,y=0;
 return {bytes,step(ms=Infinity){
  const t0=performance.now();
  for(;c<LAYERS.length;c++,y=0){
   const [ranked,fn]=LAYERS[c],p=c===1?3:1;
   for(;y<size;y++){if(performance.now()-t0>ms)return false;for(let x=0;x<size;x++)field[y*size+x]=fn(x/size*p,y/size*p);}
   if(ranked){const order=new Uint32Array(n);for(let i=0;i<n;i++)order[i]=i;order.sort((a,b)=>field[a]-field[b]);for(let r=0;r<n;r++)bytes[order[r]*4+c]=Math.round(r/(n-1)*255);}
   else{let lo=1,hi=0;for(const v of field){lo=Math.min(lo,v);hi=Math.max(hi,v);}for(let i=0;i<n;i++)bytes[i*4+c]=Math.round((field[i]-lo)/(hi-lo||1)*255);}
  }
  return true;
 }};
}

// ---- Shader ----
// vCoatA = seed (finish), dust, mud, damage. vCoatB = beads, ground level under the vehicle, how hard the wind of
// its own speed pushes water back (0..1), -. Instanced parts carry both per instance; a single car takes uniforms.
// coatS = 1/metres per mask tile, seconds the water has been running, -, -.
const VARY='varying vec3 vCoatW;\n',VARY_BODY='varying vec3 vCoatP;varying vec3 vCoatN;varying mat3 vCoatM;varying vec4 vCoatA;varying vec4 vCoatB;\n';
const VERT_HEAD_BODY=`#ifdef USE_INSTANCING
attribute vec4 aCoatA;attribute vec4 aCoatB;
#else
uniform vec4 coatA;uniform vec4 coatB;
#endif
`;
const vertex=body=>`
{vec4 cW=vec4(transformed,1.);${body?'vec3 cS=vec3(1.);mat3 cM=mat3(modelViewMatrix);':''}
#ifdef USE_BATCHING
cW=batchingMatrix*cW;
#endif
#ifdef USE_INSTANCING
cW=instanceMatrix*cW;${body?'cS=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));cM=cM*mat3(instanceMatrix);vCoatA=aCoatA;vCoatB=aCoatB;':''}
#else
${body?'vCoatA=coatA;vCoatB=coatB;':''}
#endif
vCoatW=(modelMatrix*cW).xyz;${body?'vCoatP=position*cS;vCoatN=normal/cS;vCoatM=mat3(normalize(cM[0]),normalize(cM[1]),normalize(cM[2]));':''}}`;
// Water on the body. A bead is a small dome: the normal tilts outwards from its centre. Beads sit still; on
// upright panels, and everywhere once the vehicle is moving, some run (down, and back with the wind) and leave a
// short tail. Cells grow with distance in whole octaves, cross-faded, so a bead is never smaller than a few
// pixels: nothing to flicker.
const FRAG_BEADS=`
vec2 coatDrop(vec2 uv,float cell,float amount){
 vec2 g=uv/cell,id=floor(g);vec3 h=coatH3(vec3(id,cell*917.));
 vec2 c=fract(g)-.5-(h.xy-.5)*.5;float r=.11+.17*h.z;
 return c/r*(1.-smoothstep(r*.55,r,length(c)))*step(fract(h.x*7.31+h.y*3.17),amount);
}
vec2 coatRun(vec2 uv,vec2 dir,float amount,float t){
 vec2 across=vec2(dir.y,-dir.x),p=vec2(dot(uv,across)/.017,dot(uv,dir)/.11);
 float col=floor(p.x);vec3 h=coatH3(vec3(col,3.,11.));
 p.y-=t*(.9+2.2*h.x)+h.y*31.;
 vec3 k=coatH3(vec3(col,floor(p.y),5.));
 vec2 f=vec2(fract(p.x)-.5-(k.x-.5)*.45,(fract(p.y)-.5)*6.47),e=f-vec2(0.,2.);
 float head=1.-smoothstep(.16,.32,length(e)),tail=(1.-smoothstep(.03,.12,abs(f.x)))*smoothstep(-3.,-.4,f.y)*step(f.y,2.)*.5;
 vec2 o=(e/.32*head+vec2(f.x/.12*tail,0.))*step(fract(k.y*5.7+h.z),amount);
 return o.x*across+o.y*dir;
}
vec3 coatBeads(vec3 P,vec3 N,float px,float wet,float run,float t){
 vec3 a=abs(N),ex,ey;vec2 uv,dir;float flow;
 if(a.y>=a.x&&a.y>=a.z){uv=P.xz;ex=vec3(1.,0.,0.);ey=vec3(0.,0.,1.);dir=vec2(0.,-1.);flow=smoothstep(.15,.5,run);}
 else if(a.x>=a.z){uv=P.zy;ex=vec3(0.,0.,1.);ey=vec3(0.,1.,0.);dir=normalize(vec2(-1.6*run,-1.));flow=.4+.6*run;}
 else{uv=P.xy;ex=vec3(1.,0.,0.);ey=vec3(0.,1.,0.);dir=vec2(0.,-1.);flow=.4+.6*run;}
 float lv=clamp(log2(max(px*3.4/.011,1.)),0.,2.99),l0=floor(lv);
 vec2 o=mix(coatDrop(uv,.011*exp2(l0),wet*.7),coatDrop(uv,.022*exp2(l0),wet*.7),lv-l0)*(1.-smoothstep(2.3,2.99,lv));
 if(px<.0055)o+=coatRun(uv,dir,wet*.55*flow,t)*(1.-smoothstep(.0035,.0055,px));
 return ex*o.x+ey*o.y;
}
`;
const fragHead=(o)=>VARY+(o.body?VARY_BODY+`uniform sampler2D coatMap;uniform vec4 coatS;
vec3 coatH3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
`+(o.beads?FRAG_BEADS:''):'')+(o.probe?PROBE_HEAD:'');

// After the material's own colour, roughness and normal are known.
function surface(kind,o){
 const paint=kind==='paint',glass=kind==='glass',dirt=o.dirt,rough=o.rough;
 const R=rough?s=>s:()=>''; // Lambert and Basic have no roughness or metalness to write to
 return `
vec3 cP=vCoatP+vCoatA.x*vec3(37.,11.,23.),cN=dot(vCoatN,vCoatN)>1e-8?normalize(vCoatN):vec3(0.,1.,0.);
#ifdef DOUBLE_SIDED
cN*=faceDirection;
#endif
float cPx=max(length(dFdx(vCoatP)),length(dFdy(vCoatP)))+1e-6,cH=vCoatW.y-vCoatB.y,cNV=saturate(dot(normal,normalize(vViewPosition)));
float cGloss=1.,cHaze=0.,cDf=0.,cMf=0.,cChip=0.,cWet=vCoatB.x;vec3 cBead=vec3(0.);
${paint?R(`
// The finish: plain enamel keeps its colour in the pigment and its shine in the lacquer; metallic and pearl carry
// reflective flakes under it. Pearl drifts towards a second hue as the panel turns away.
float cMet=step(.34,vCoatA.x),cPearl=step(.8,vCoatA.x);
metalnessFactor*=mix(.1,mix(1.,.6,cPearl),cMet);roughnessFactor=max(roughnessFactor,mix(.42,.36,cMet));
diffuseColor.rgb=mix(diffuseColor.rgb,mix(diffuseColor.brg,vec3(.8,.88,1.),.35),cPearl*.6*pow(1.-cNV,1.5));`):''}
${glass?R(`
// Glass: dark, a dielectric mirror that strengthens towards grazing angles.
metalnessFactor*=.3;roughnessFactor=min(roughnessFactor,.07);diffuseColor.rgb*=.5;`)+(o.see?'diffuseColor.a=mix(.4,.97,pow(1.-cNV,2.5));':''):''}
${kind==='chrome'?R('metalnessFactor=max(metalnessFactor,.95);roughnessFactor=min(roughnessFactor,.16);'):''}
${kind==='trim'?R(`
// Bright grey parts of the shared trim batch are plated: grille bars, rails, handles, exhaust tips.
{float cL=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)),cMx=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)),cMn=min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b));
float cCh=smoothstep(.17,.25,cL)*(1.-smoothstep(.5,.6,cL))*(1.-smoothstep(.1,.24,(cMx-cMn)/max(cMx,1e-3)));
metalnessFactor=mix(metalnessFactor,1.,cCh);roughnessFactor=mix(roughnessFactor,.17,cCh);diffuseColor.rgb*=1.+1.1*cCh;}`):''}
${kind==='lens'?`
// A moulded lens: fine prisms over the lamp, brighter towards each prism's middle.
{float cK=1.-smoothstep(.001,.0028,cPx);vec3 cQ=cP*1570.;
normal=normalize(normal+vCoatM*(vec3(cos(cQ.x),cos(cQ.y)*.5,cos(cQ.z))*(.3*cK)));${R('roughnessFactor=min(roughnessFactor,.1);')}
totalEmissiveRadiance*=1.+cK*.45*cos(cQ.x)*cos(cQ.z+cQ.y);}`:''}
${dirt?`
{vec2 cU=(cP.xz+cP.y*vec2(.37,.61))*coatS.x;vec4 cT=texture2D(coatMap,cU),cT2=texture2D(coatMap,cU.yx*3.7+.31);
${paint?`
// Damage: chips down to dark primer (rusting where it has been open longest) in the patches that give first,
// and long scuffs that dull the lacquer without breaking it.
float cDmg=vCoatA.w,cScr=(1.-smoothstep(cDmg*.5,cDmg*.5+.08,cT.a))*smoothstep(0.,.05,cDmg);
cChip=(1.-smoothstep(cDmg*.22-.03,cDmg*.22+.01,cT.b*.7+cT2.b*.3))*smoothstep(0.,.05,cDmg);
diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.11,.105,.1),vec3(.2,.1,.05),cT2.g),cChip);${R('metalnessFactor=mix(metalnessFactor,.15,cChip);roughnessFactor=mix(roughnessFactor,.7,max(cChip,cScr*.45));')}
cHaze=cDmg*.2+cScr*.3;`:''}
// Dust lies thickest on what faces up and low down; mud is thrown up from the wheels and thins with height.
cDf=saturate(vCoatA.y*(.35+.5*smoothstep(-.3,.8,cN.y)+.55*(1.-smoothstep(.2,.9,cH)))*(.7+.6*cT.g)*(.75+.5*cT2.g))${glass?'*.35':''};
float cCov=vCoatA.z*(1.-smoothstep(.1+.5*vCoatA.z,.3+.8*vCoatA.z,cH));
cMf=(1.-smoothstep(cCov-.1,cCov+.02,cT.r*.65+cT2.r*.35))*smoothstep(0.,.06,cCov);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.5,.43,.33)*mix(1.,.55,cWet),cDf*.7);
diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.23,.17,.11),vec3(.09,.065,.04),cWet)*(.8+.4*cT2.g),cMf);
${R('metalnessFactor*=(1.-cDf*.9)*(1.-cMf);roughnessFactor=mix(mix(roughnessFactor,.92,cDf),mix(.95,.4,cWet),cMf);')}
${o.see?'diffuseColor.a=max(diffuseColor.a,max(cDf*.85,cMf));':''}
cGloss=(1.-cDf*.9)*(1.-cMf)*(1.-cChip);cHaze+=cDf*.3;}`:''}
${paint&&o.flakes&&rough?`
// Flakes: each cell of a grid fixed in the body tilts the colour coat its own way, so it catches the light at its
// own angle. The grid coarsens with distance in whole octaves, cross-faded, so a flake is never under two pixels.
{float cLv=log2(max(cPx*2.6/${FLAKE},1.)),cL0=floor(cLv),cK=cLv-cL0,cA=cMet*cGloss*(1.-smoothstep(5.5,7.5,cLv))*mix(1.,.5,smoothstep(2.,6.,cLv));
if(cA>.01){vec3 cQ=cP/(${FLAKE}*exp2(cL0)),cF0=coatH3(floor(cQ)),cF1=coatH3(floor(cQ*.5)+19.);
 normal=normalize(normal+vCoatM*((mix(cF0,cF1,cK)*2.-1.)*(.085*cA)));
 float cG=mix(step(.88,fract(cF0.x*13.+cF0.y*7.)),step(.88,fract(cF1.x*13.+cF1.y*7.)),cK)*cA;
 roughnessFactor*=1.-.45*cG;diffuseColor.rgb*=1.+cG*mix(.22,.1,cPearl);}}`:''}
${paint&&o.mirror&&rough?'metalnessFactor=1.;roughnessFactor=0.;diffuseColor.rgb=vec3(1.);cGloss=0.;':''}
${o.beads&&kind!=='plain'&&kind!=='trim'?`
if(cWet>.01){cBead=vCoatM*coatBeads(cP,cN,cPx,cWet,vCoatB.z,coatS.y)*.8;float cBm=min(1.,length(cBead));
 normal=normalize(normal+cBead);${R('roughnessFactor=mix(roughnessFactor,.05,cBm*.7);')}diffuseColor.rgb*=1.-.3*cBm*cDf;}`:''}
`;
}
// The lacquer's own surface: a slow waviness no pressed panel is free of, and orange peel close up.
const lacquer=o=>`
#ifdef USE_CLEARCOAT
{${o.peel?`float cK=1.-smoothstep(.0012,.0028,cPx);vec3 cQ=cP*900.,cR=cP*52.;
clearcoatNormal=normalize(clearcoatNormal+vCoatM*(vec3(cos(cQ.x+1.7*sin(cQ.y*.6)),cos(cQ.y*1.13+1.3*sin(cQ.z*.7)),cos(cQ.z*.91+1.5*sin(cQ.x*.8)))*(.03*cK)+vec3(cos(cR.x+sin(cR.z)),cos(cR.y+sin(cR.x)),cos(cR.z+sin(cR.y)))*.007)+cBead);`:'clearcoatNormal=normalize(clearcoatNormal+cBead);'}}
#endif`;
const finish=kind=>`
#ifdef USE_CLEARCOAT
material.clearcoat*=cGloss;material.clearcoatRoughness=min(1.,material.clearcoatRoughness+cHaze);
#endif
${kind==='glass'||kind==='lens'?'material.specularColorBlended=max(material.specularColorBlended,vec3(.07));':''}`;

// ---- Runtime ----
let S=null; // everything configurePaint sets up; null means every call here is a no-op
const coated=new Map(),records=new Map(),instanced=new WeakMap();
const live=()=>!!S&&!S.broken&&!S.hold&&S.gfx.on('paint');
const part=name=>!S.rule.off.has(name);
function options(entry){
 const body=live(),kind=entry.kind;
 return {body,probe:!S.broken&&probeLive()&&kind!=='plain',dirt:body&&part('dirt'),flakes:body&&part('flakes'),beads:body&&part('beads'),peel:body&&part('peel'),see:body&&entry.see,mirror:body&&!!S.rule.set.mirror};
}
function patch(sh,entry){
 // Every variant carries the uniforms (see the same note in gfx-surface.js).
 Object.assign(sh.uniforms,S.shared,probeUniforms()??{},entry.own);
 const o=options(entry);if(!o.body&&!o.probe)return;
 const vs=sh.vertexShader,fs=sh.fragmentShader,pbr=fs.includes('#include <lights_physical_fragment>');
 if(!vs.includes('#include <project_vertex>')||!fs.includes('#include <normal_fragment_maps>'))return;
 o.rough=pbr;if(!pbr)o.probe=false;
 if(!o.body&&!o.probe)return;
 sh.vertexShader=vs.replace('#include <common>','#include <common>\n'+VARY+(o.body?VARY_BODY+VERT_HEAD_BODY:'')).replace('#include <project_vertex>','#include <project_vertex>'+vertex(o.body));
 let out=fs.replace('#include <common>','#include <common>\n'+fragHead(o));
 if(o.body){
  out=out.replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>'+surface(entry.kind,o));
  if(pbr)out=out.replace('#include <clearcoat_normal_fragment_maps>','#include <clearcoat_normal_fragment_maps>'+lacquer(o)).replace('#include <lights_physical_fragment>','#include <lights_physical_fragment>'+finish(entry.kind));
 }
 if(o.probe)out=out.replace('#include <lights_fragment_end>',probeSample('vCoatW')+'\n#include <lights_fragment_end>');
 sh.fragmentShader=out;
}
// Nothing spliced in (feature off): no mark either, so the material shares the shader it had before it was coated
// and coming back down a level builds nothing.
function keyFor(entry){const o=options(entry);if(!o.body&&!o.probe)return '';return '|coat:'+entry.kind+(o.body?'b':'')+(o.probe?'p':'')+(o.dirt?'d':'')+(o.flakes?'f':'')+(o.beads?'w':'')+(o.peel?'o':'')+(o.see?'s':'')+(o.mirror?'m':'');}
// Glass you can see through: blended by how squarely it is looked at. The frame's alpha channel is left alone,
// because the film chain reads it as the wet road's film (cinematic.js).
function seeThrough(entry){
 const m=entry.material,T=S.T,on=live()&&entry.see;
 if(on&&!entry.saved){
  entry.saved={transparent:m.transparent,blending:m.blending,blendSrc:m.blendSrc,blendDst:m.blendDst,blendSrcAlpha:m.blendSrcAlpha,blendDstAlpha:m.blendDstAlpha};
  Object.assign(m,{transparent:true,blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor});
 }else if(!on&&entry.saved){Object.assign(m,entry.saved);entry.saved=null;}
}
// kind: 'paint' | 'glass' | 'lens' | 'trim' | 'chrome' | 'plain'. see: the glass is blended, so what is behind it shows.
export function coat(material,kind='paint',{see=false}={}){
 if(!S||!material?.isMaterial||coated.has(material))return material;
 const T=S.T,entry={material,kind,see,saved:null,own:{coatA:{value:new T.Vector4(FINISH_SEED.metallic,0,0,0)},coatB:{value:new T.Vector4()}}};
 coated.set(material,entry);material.userData.coat=kind;
 // Keep whatever patch the material already had, and its place in the program cache.
 const before=material.onBeforeCompile,ownKey=material.customProgramCacheKey!==T.Material.prototype.customProgramCacheKey?material.customProgramCacheKey:null,beforeKey=before.toString();
 material.onBeforeCompile=function(sh,renderer){before.call(this,sh,renderer);try{patch(sh,entry);}catch(err){console.warn('Paint patch skipped',err);}};
 material.customProgramCacheKey=function(){return (ownKey?ownKey.call(this):beforeKey)+keyFor(entry);};
 material.addEventListener('dispose',()=>{coated.delete(material);});
 seeThrough(entry);material.needsUpdate=true;return material;
}
function refresh(){
 for(const e of coated.values()){seeThrough(e);e.material.needsUpdate=true;}
 if(!live()){S.map?.dispose();S.map=null;S.shared.coatMap.value=S.neutral;for(const c of S.cars)if(c.cabin&&c.cabinShown){c.cabin.visible=false;c.cabinShown=false;}}
 probeCadence(S.gfx.level==='cinematic'?1:2);
 say();
}
function fail(why,err){if(S.broken)return;S.broken=why;console.warn('Vehicle paint unavailable: '+why,err??'');refresh();}
function say(){
 const on=live(),p=records.get(S.player),info={ready:on,materials:coated.size,vehicles:records.size,layers:on?PARTS.filter(part):undefined,
  ab:S.ab?{part:S.ab.name,onMs:middle(S.ab.on),offMs:middle(S.ab.off),frames:[S.ab.on.length,S.ab.off.length]}:undefined,
  player:p?{finish:finishOf(p.seed),dust:Math.round(p.dust*100)/100,mud:Math.round(p.mud*100)/100,beads:Math.round(p.wet*100)/100,damage:Math.round(p.damage*100)/100,unsealed:S.unsealed||undefined,metres:Math.round(p.metres)}:undefined,why:S.broken||undefined};
 const key=JSON.stringify(info),now=performance.now();
 if(key!==S.said&&(now-S.saidAt>400||info.ready!==S.saidReady)){S.said=key;S.saidAt=now;S.saidReady=info.ready;S.gfx.report('paint',info);}
}

export function configurePaint({T,gfx,renderer}){
 if(S)return;
 const neutral=new T.DataTexture(new Uint8Array([255,128,255,255]),1,1,T.RGBAFormat);neutral.needsUpdate=true; // "nothing lands here" until the masks are baked
 let query='';try{query=new URLSearchParams(globalThis.location?.search??'').get('gfxpaint')??'';}catch{}
 S={T,gfx,renderer,broken:'',hold:false,ab:null,rule:parsePaint(query),neutral,map:null,baker:null,bytes:null,cars:[],player:'',unsealed:false,roadAt:-1e9,last:0,flow:0,env:{rain:0,wetness:0},said:'',saidAt:-1e9,saidReady:null,swept:0,
  shared:{coatMap:{value:neutral},coatS:{value:new T.Vector4(1/TILE,0,0,0)}}};
 configureProbe({T,gfx,renderer});
 gfx.onLevel(refresh);onProbeChange(refresh);
 if(S.rule.set.ab)S.ab={name:S.rule.set.ab,out:false,until:0,settle:0,last:0,on:[],off:[]};
 // A patched shader that fails to compile must not leave a vehicle undrawn: compile the patch back out.
 const prior=renderer.debug.onShaderError;
 renderer.debug.onShaderError=(gl,program,vs,fs)=>{
  if(/vCoatW/.test(gl.getShaderSource(fs)||'')){if(!prior)console.error('Shader failed to compile',gl.getProgramInfoLog(program),gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs));fail('shader failed to compile');}
  prior?.(gl,program,vs,fs);
 };
 refresh();
}

// ?gfxpaint=ab:… (see parsePaint). Frames in the half second after each switch are left out: shaders are being swapped.
// The mean of the middle 80% of frame times is reported, so a hitch elsewhere on the machine counts for neither side.
const middle=list=>{if(!list.length)return 0;const s=Float64Array.from(list).sort(),a=Math.floor(s.length*.1),b=Math.max(a+1,Math.ceil(s.length*.9));let sum=0;for(let i=a;i<b;i++)sum+=s[i];return Math.round(sum/(b-a)*100)/100;};
function abStep(now){
 const ab=S.ab,dt=now-ab.last;ab.last=now;
 if(!ab.until){ab.until=now+6000;ab.settle=now+6000;return;} // let the world finish loading first
 if(now>ab.settle&&dt<100){const list=ab.out?ab.off:ab.on;if(list.length<40000)list.push(dt);}
 if(now<ab.until)return;
 ab.out=!ab.out;ab.until=now+1500;ab.settle=now+500;
 if(PARTS.includes(ab.name)){if(ab.out)S.rule.off.add(ab.name);else S.rule.off.delete(ab.name);}
 else{S.hold=ab.out&&ab.name!=='probe';probeHold(ab.out&&ab.name!=='paint');}
 refresh();
}
function masks(){
 if(S.map)return true;const T=S.T;
 if(!S.bytes){S.baker??=coatBaker(MAP_SIZE);if(!S.baker.step(3))return false;S.bytes=S.baker.bytes;S.baker=null;} // the bytes stay, so switching back on needs no second bake
 const t=new T.DataTexture(S.bytes,MAP_SIZE,MAP_SIZE,T.RGBAFormat);t.colorSpace=T.NoColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;
 S.map=t;S.shared.coatMap.value=t;return true;
}
// A vehicle's lasting state. Traffic starts as worn as a city's cars are: a seeded film of dust, a little mud.
function record(id,player=false){
 let r=records.get(id);
 if(!r){
  const seed=seedOf(id),k=seedOf(id+'#wear');
  r={seed:player&&id==='player-initial'?FINISH_SEED.metallic:seed,dust:player?0:.04+.3*k*k,mud:player?0:.22*seedOf(id+'#mud')**2,wet:0,damage:0,metres:0,at:0,seen:0,out:new Float32Array(8)};
  if(player){const s=S.rule.set;if(s.finish)r.seed=FINISH_SEED[s.finish];if(s.dust!==undefined)r.dust=s.dust;if(s.mud!==undefined)r.mud=s.mud;}
  records.set(id,r);
 }
 return r;
}
function advance(r,now,speed,unsealed){
 const dt=r.at?Math.min(.1,(now-r.at)/1000):0;r.at=now;r.seen=now;
 if(dt>0){const w=stepWear(r,dt,{speed,rain:S.env.rain,wetness:S.env.wetness,unsealed});r.dust=w.dust;r.mud=w.mud;r.wet=w.wet;r.metres+=Math.abs(speed)*dt;}
 const pin=S.rule.set;if(r===records.get(S.player)){if(pin.wet!==undefined)r.wet=pin.wet;if(pin.damage!==undefined)r.damage=pin.damage;}
}
function fill(r,ground,speed){
 // In coarse steps, so a part's numbers change now and then and its buffer is sent again only when they do.
 const o=r.out,q=v=>Math.round(v*200)/200;o[0]=r.seed;o[1]=q(r.dust);o[2]=q(r.mud);o[3]=q(r.damage);o[4]=q(r.wet);o[5]=Math.round(ground*50)/50;o[6]=Math.round(clamp01(Math.abs(speed)/18)*16)/16;o[7]=0;return o;
}
// traffic-render.js, once per vehicle it is about to draw: steps that vehicle's weathering and returns the
// eight numbers its parts carry, or null when the feature is off (then nothing is written at all).
export function wear(v){
 if(!live()||!v)return null;
 const id=v.id??'anon',now=performance.now(),mine=v.controlled===true,r=record(id,mine);
 // The player's own vehicle is stepped in paintFrame, from the simulation; here it is only read.
 if(!mine){advance(r,now,Number(v.speed)||0,false);r.damage=clamp01(1-(Number.isFinite(v.condition)?v.condition:100)/100);}
 return fill(r,Number.isFinite(v.groundY)?v.groundY:0,Number(v.speed)||0);
}
// One instanced part. The attributes are made the first time a mesh is stamped; a geometry shared by meshes of
// different sizes is copied, so each mesh owns its pair.
export function stamp(mesh,index,w){
 if(!w||!S)return;
 let st=instanced.get(mesh);
 if(!st){
  const T=S.T,n=mesh.instanceMatrix.count,m=mesh.material;
  if(!coated.has(m)&&m.userData.coat)coat(m,m.userData.coat); // a clone of a coated material (a door panel)
  if(mesh.geometry.userData.coatOwner&&mesh.geometry.userData.coatOwner!==mesh.uuid)mesh.geometry=mesh.geometry.clone();
  mesh.geometry.userData.coatOwner=mesh.uuid;
  st={a:new T.InstancedBufferAttribute(new Float32Array(n*4),4),b:new T.InstancedBufferAttribute(new Float32Array(n*4),4),n};
  st.a.setUsage(T.DynamicDrawUsage);st.b.setUsage(T.DynamicDrawUsage);
  mesh.geometry.setAttribute('aCoatA',st.a);mesh.geometry.setAttribute('aCoatB',st.b);instanced.set(mesh,st);
 }
 if(index>=st.n)return;
 const j=index*4,a=st.a.array,b=st.b.array;
 if(a[j]!==w[0]||a[j+1]!==w[1]||a[j+2]!==w[2]||a[j+3]!==w[3]){a[j]=w[0];a[j+1]=w[1];a[j+2]=w[2];a[j+3]=w[3];st.a.needsUpdate=true;}
 if(b[j]!==w[4]||b[j+1]!==w[5]||b[j+2]!==w[6]||b[j+3]!==w[7]){b[j]=w[4];b[j+1]=w[5];b[j+2]=w[6];b[j+3]=w[7];st.b.needsUpdate=true;}
}

// The player's own car when it is a loaded model rather than instanced parts: coat its materials by name.
function dress(root){
 const entry={root,id:'',mats:[],cabin:root.getObjectByName('door-cabin')??null,cabinShown:false},seen=new Set();
 root.traverse(o=>{
  const m=o.isMesh&&o.material;if(!m||Array.isArray(m)||seen.has(m))return;seen.add(m);
  const name=m.name??'',kind=/^Paint/.test(name)?'paint':/glass|window/i.test(name)?'glass':/^(Headlight|Brakelight|Signallight)$/.test(name)?'lens':/^Rim|^Mirror$|^Hardware$/.test(name)?'chrome':'plain';
  coat(m,kind,{see:kind==='glass'&&!!entry.cabin});const c=coated.get(m);
  if(c)entry.mats.push(c);
 });
 return entry;
}
// Every frame, from present(). car: the group the player's loaded model sits in (empty when the vehicle is drawn
// by traffic-render.js). id, speed, position, condition: the player's vehicle, from the simulation. roads: the
// district's carriageways, or null in the street. hide: what the probe must not see (the vehicle itself).
export function paintFrame(scene,camera,{car=null,id='',speed=0,position=null,condition=100,rain=0,terrain=null,roads=null,hide=[],hdr=false}={}){
 if(!S)return;
 const now=performance.now(),dt=S.last?Math.min(.1,(now-S.last)/1000):0;S.last=now;
 if(S.ab)abStep(now);
 const wetness=reflectState()?.wetness??(rain>.3?1:0);S.env.rain=rain;S.env.wetness=wetness;S.player=id;
 if(id&&position){
  if(now-S.roadAt>250){S.roadAt=now;S.unsealed=offRoad(position.x,position.z,roads);}
  const r=record(id,true);r.damage=clamp01(1-condition/100);advance(r,now,speed,S.unsealed);
  // Water runs faster the faster the vehicle goes; the clock is kept here so a change of speed cannot jump it.
  S.flow=(S.flow+dt*(1+3*clamp01(Math.abs(speed)/18)))%3600;S.shared.coatS.value.y=S.flow;
  if(live()||probeLive()){
   if(live())masks();
   const root=car?.children[0]??null;
   if(root&&!S.cars.some(c=>c.root===root)){S.cars=S.cars.filter(c=>c.root.parent?.parent);S.cars.push(dress(root));}
   const ground=(terrain?.height?.(position.x,position.z)??0);
   for(const c of S.cars){
    if(c.root.parent===car)c.id=id;
    const q=records.get(c.id);if(!q)continue;
    const o=fill(q,c.root.parent===car?ground:c.ground??ground,c.root.parent===car?speed:0);if(c.root.parent===car)c.ground=ground;
    for(const m of c.mats){m.own.coatA.value.set(o[0],o[1],o[2],o[3]);m.own.coatB.value.set(o[4],o[5],o[6],o[7]);}
    // With glass you can see through, the seats and dashboard have to be there to be seen.
    // Inside the body they cast no shadow of their own, and a puddle's mirror (gfx-reflect.js) can do without them.
    if(live()&&c.cabin&&!c.cabin.visible){c.cabin.visible=true;c.cabinShown=true;c.cabin.userData.noReflect=true;c.cabin.traverse(o=>{o.castShadow=false;});}
   }
  }
  // Vehicles that left the world are forgotten a minute later.
  if(now-S.swept>5000){S.swept=now;for(const [k,q] of records)if(k!==id&&now-q.seen>60000&&!S.cars.some(c=>c.id===k))records.delete(k);}
 }
 renderProbe(scene,{position,hide,camera,hdr});
 if(now-S.saidAt>400)say();
}
export const paintState=()=>S?{live:live(),records,env:S.env}:null;
