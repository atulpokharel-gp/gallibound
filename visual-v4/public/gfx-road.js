// The road you drive on ('road' in gfx.js): worn asphalt, potholes you can feel, water that collects and dries,
// tyre marks. road-relief.js holds the numbers; this file draws them.
//   configureRoad({T,gfx,renderer})          once, from drive.js, after configureReflect
//   roadSurface(material,{kind})             'road' asphalt · 'pave' footway · 'ground' bare earth · 'paint' lane paint
//   createRoadFx({…,state})                  the per-frame side: the world's relief, wetness, marks and splashes
//   roadWater()                              {wet, mud, depthAt(x,z)} for other effects
// Levels: low and balanced get the potholes only, shaded flat (one texel read); detail and cinematic add the
// parallax, the worn/fresh blend, cracks, patches, oil, gravel and dust. Whatever is drawn, the wheels feel:
// the shader and vehicle-physics.js read the same grid, and if this feature is off both go flat together.
// Shader patches are chained like those in gfx-surface.js and gfx-reflect.js, and compiled out when off.
import {bakeMacro} from './gfx-noise.js';
import {surfaceTextures} from './gfx-surface.js';
import {setWetnessSource,reflectState,puddleRank} from './gfx-reflect.js';
import {due} from './gfx-particles.js';
import {kantiJunction} from './kanti-path.js';
import {CELL,RELIEF_GLSL,crackBaker,buildRelief,roadGround,stepWater,settleWater,wetTarget,sunAt,waterDepth,slopeRank,PUDDLE,skidStrength,createSkidBuffer,createSkidTrack,bakeRoadField} from './road-relief.js';

export const ROAD={depth:.075,micro:.006,near:14,far:26,edgeReach:1.8,vergeReach:2.4,texel:.4,fieldMax:2048,crack:512,markLife:50,markLift:.055,ripples:8,rippleLife:2.2};
const FULL=new Set(['detail','cinematic']),f=v=>v.toFixed(4);
let R=null; // everything configureRoad sets up; null means every call here is a no-op
const entries=new Map();
const live=()=>!!R&&!R.broken&&R.gfx.on('road');
const tier=()=>FULL.has(R.gfx.level)?'full':'flat';
// With the planar reflection running, its shader draws the puddles (and is told where the potholes are);
// without it this one fills the potholes itself.
const mirror=()=>!!reflectState()?.patched;

// ---- Shader patch ----
const VERT=`
{vec4 gW=vec4(transformed,1.);
#ifdef USE_BATCHING
gW=batchingMatrix*gW;
#endif
#ifdef USE_INSTANCING
gW=instanceMatrix*gW;
#endif
vRoadW=(modelMatrix*gW).xyz;}`;
// roadG: see RELIEF_GLSL. roadE = field min x, min z, 1/span x, 1/span z. roadW = wetness, mud, seconds, dust.
// roadRip[i] = x, z, second it started, strength. roadK (per material) = height limit for paint, -, -, -.
const HEAD=`
#define ROAD_RELIEF
uniform highp sampler2D roadGrid;uniform vec4 roadG;uniform sampler2D roadEdge;uniform vec4 roadE;
uniform sampler2D roadNoise;uniform sampler2D roadCrack;uniform sampler2D roadMicro;
uniform vec4 roadW;uniform vec4 roadRip[${ROAD.ripples}];uniform vec4 roadK;
varying vec3 vRoadW;
float roadLow=0.,roadH=0.,roadM=.5;vec2 roadQ=vec2(0.),roadGr=vec2(0.),roadUvS=vec2(0.);vec4 roadC=vec4(0.);
${RELIEF_GLSL}
// How far below the road plane the surface is at p, 0..1 of the deepest it goes: potholes, and the grain of the asphalt.
// Leaves what it read at p (cell, height, slope, grain) in the globals, so the last step need not be read twice.
float roadDepth(vec2 p,float lod){roadC=roadCellAt(p);roadH=roadHeight(roadC,p,roadGr)*roadG.w;roadGr*=roadG.w;roadM=textureLod(roadMicro,p*.62,lod).a;return clamp(((1.-roadM)*${f(ROAD.micro)}-roadH)/${f(ROAD.depth)},0.,1.);}
// Rings spreading from where a tyre (or a foot) went into the water.
vec2 roadRipple(vec2 p){
 vec2 r=vec2(0.);
 for(int i=0;i<${ROAD.ripples};i++){
  vec4 s=roadRip[i];float age=roadW.z-s.z;if(s.w<=0.||age<0.||age>${f(ROAD.rippleLife)})continue;
  vec2 d=p-s.xy;float l=length(d)+1e-4,e=l-age*.9-.1;
  r+=d/l*sin(e*34.)*(1.-smoothstep(0.,.2,abs(e)))*(1.-age/${f(ROAD.rippleLife)})*s.w;
 }
 return r*.5;
}
`;
// Before the colour map is read. Full: walk the view ray down into the surface (a few steps, then one
// interpolation) and carry on from where it lands, so a pothole has a far wall and a floor. The walk fades out
// with distance and at grazing angles, where a few steps would swim. Flat: just look the cell up.
const ENTER_FULL=`
{vec3 gV=cameraPosition-vRoadW;float gD=length(gV);gV/=gD;vec2 gP=vRoadW.xz,gAx=dFdx(gP),gAy=dFdy(gP);roadQ=gP;
#ifdef USE_MAP
 vec2 gUx=dFdx(vMapUv),gUy=dFdy(vMapUv);
#endif
 float gF=(1.-smoothstep(${f(ROAD.near)},${f(ROAD.far)},gD))*smoothstep(.07,.2,gV.y),gLod=clamp(log2(gD*.21),0.,6.),gL=0.;
 if(gF>.01){
  vec2 gS=-gV.xz/max(gV.y,.2)*${f(ROAD.depth)}*gF,gX=gP;float gPl=0.,gPd=0.,gDd=0.;
  for(int i=0;i<6;i++){gDd=roadDepth(gX,gLod);if(gL>=gDd)break;gPl=gL;gPd=gDd;gL+=.2;gX=gP+gS*gL;}
  float gA=gDd-gL,gB=gPd-gPl;roadQ=gP+gS*max(0.,gL-.2*clamp(gA/(gA-gB-1e-5),0.,1.));
#ifdef USE_MAP
  // The photographed texture follows: the shift in metres, taken into its own coordinates.
  vec2 gM=roadQ-gP;float gDet=gAx.x*gAy.y-gAx.y*gAy.x;
  if(abs(gDet)>1e-12){vec2 gJ=vec2(gM.x*gAy.y-gM.y*gAy.x,gAx.x*gM.y-gAx.y*gM.x)/gDet;roadUvS=gJ.x*gUx+gJ.y*gUy;}
#endif
 }
 if(gF<=.01||gL>0.)roadDepth(roadQ,gLod); // flat ground stops on its first step, and that read stands
}
#define vMapUv (vMapUv+roadUvS)
#define vNormalMapUv (vNormalMapUv+roadUvS)
#define vRoughnessMapUv (vRoughnessMapUv+roadUvS)
`;
const ENTER_FLAT=`
{roadQ=vRoadW.xz;roadC=roadCellAt(roadQ);roadH=roadHeight(roadC,roadQ,roadGr)*roadG.w;roadGr*=roadG.w;}
`;
// Water standing in a pothole is road-coloured soup: the deeper it is, the less of the floor shows through.
// MURK runs in both cases; POOL adds the flat, shiny surface when the reflection shader is not there to.
const LEVEL=`(mix(${f(PUDDLE.lo)},${f(PUDDLE.cover)},roadW.x)-.5)/${f(PUDDLE.rank)}-roadH`;
const MURK=`
if(roadW.x>.02&&roadH<-.002){float gMk=clamp((${LEVEL})/.02,0.,1.)*smoothstep(0.,.1,roadW.x);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.034,.03,.025),gMk*.88);}`;
const POOL=`
if(roadW.x>.02){float gPo=smoothstep(0.,.008,${LEVEL})*smoothstep(0.,.1,roadW.x);
 roughnessFactor=mix(roughnessFactor,.04,gPo);normal=normalize(mix(normal,normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz),gPo));}`;
// dot(viewMatrix[1].xyz, n) is how far a view-space normal points up in the world: the slope, for slopeRank.
const wetHook=own=>MURK+(own?POOL:`roadLow=roadH*${f(PUDDLE.rank)}+clamp((1.-dot(viewMatrix[1].xyz,nonPerturbedNormal))*${f(PUDDLE.slope)},0.,1.);`);
// The hole itself: darker and rougher towards the floor, lit by the slope of its wall.
const HOLE=`
float gDeep=clamp(-roadH/.03,0.,1.),gHole=smoothstep(.12,.42,gDeep+(roadM-.5)*.4*step(.001,gDeep)),gWall=gHole*(1.-smoothstep(.5,1.,gDeep));
normal=normalize(normal-(viewMatrix*vec4(roadGr.x,0.,roadGr.y,0.)).xyz*2.); // steeper than true: a 5 cm wall has to read from a driver's seat`;
const SURFACE={
 roadflat:own=>`
{${HOLE}
diffuseColor.rgb*=(1.-.4*gHole)*(1.-.55*gWall);roughnessFactor=mix(roughnessFactor,1.,gHole);
${wetHook(own)}}`,
 road:own=>`
{vec2 gQ=roadQ;vec4 gN1=texture2D(roadNoise,gQ*.043+vec2(.13,.71)),gN2=texture2D(roadNoise,vec2(gQ.y,-gQ.x)*.117+.37);
vec2 gE=texture2D(roadEdge,(gQ-roadE.xy)*roadE.zw).rg;float gEdge=sqrt(gE.r);
// Worn against fresh: traffic polishes the tops of the grains first, so the blend follows the height.
float gSp=texture2D(roadMicro,gQ*1.63+vec2(.3,.61)).a; // loose stones: the same speckle serves the rim and the edge
// A hard cut through that speckle is one stone a pixel from a few metres on, and under a lamp on a wet night it
// glittered along every kerb. The cut is as wide as a pixel sees, and the stones thin out into a band with distance.
float gSw=clamp(fwidth(gSp)*1.5,.03,.5),gSf=1./(1.+gSw*6.),gWetK=1.-.55*smoothstep(.05,.45,roadW.x);
float gWear=smoothstep(.4,.62,gN1.r*.6+gN2.a*.4+(roadM-.5)*.5);
diffuseColor.rgb*=mix(vec3(.74,.76,.8),vec3(1.14,1.11,1.05),gWear);roughnessFactor*=mix(1.06,.88,gWear);
float gIn=0.;
if(roadC.z>0.&&roadC.w>=1.){
 vec2 gD=gQ-roadC.xy;
 if(roadC.w>=2.){ // oil: a dark, slick blotch with a ragged edge
  float gO=(1.-smoothstep(.4,1.,length(gD)/roadC.z+(gN2.g-.5)*.8))*(roadC.w-2.);
  diffuseColor.rgb*=mix(1.,.38,gO);roughnessFactor=mix(roughnessFactor,.3,gO*.75);
 }else{ // a repair: a rectangle of newer, darker asphalt with a tar seam round it
  float gY=(roadC.w-1.)*3.1447;vec2 gA=vec2(sin(gY),cos(gY)),gB=abs(vec2(dot(gD,gA),dot(gD,vec2(gA.y,-gA.x))))-vec2(roadC.z,roadC.z*.62);
  float gS=max(gB.x,gB.y)+(gN2.a-.5)*.05;gIn=1.-smoothstep(-.015,.015,gS);
  float gSeam=1.-smoothstep(.012,.05,abs(gS+.02));
  diffuseColor.rgb*=mix(1.,.66,gIn)*(1.-.55*gSeam);roughnessFactor=mix(mix(roughnessFactor,min(1.,roughnessFactor*1.1),gIn),.42,gSeam*.7);
 }
}
// Cracks where the slab is tired; a repair has none yet.
float gCr=max(texture2D(roadCrack,gQ*.137).r*smoothstep(.45,.7,gN1.b),texture2D(roadCrack,vec2(gQ.y,-gQ.x)*.244+.5).r*smoothstep(.55,.8,gN2.b))*(1.-gIn);
diffuseColor.rgb*=1.-.7*gCr;roughnessFactor=mix(roughnessFactor,1.,gCr*.8);
${HOLE}
// A pothole is down to the base course: paler, stony, with loose chippings round the rim.
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.082,.066,.05)*(.45+1.1*roadM),gHole*.85)*(1.-.25*gHole)*(1.-.6*gWall);roughnessFactor=mix(roughnessFactor,1.,gHole);
float gRim=roadC.w<0.?(1.-smoothstep(1.,1.3,length(gQ-roadC.xy)/roadC.z))*(1.-gHole):0.;
diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.25*gRim),vec3(.17,.155,.135)*gWetK,gRim*smoothstep(.55-gSw,.55+gSw,gSp)*gSf*.85);
// Gravel washed to the edges, and the dust that settles there in dry weather.
float gGr=smoothstep(.6,.95,gEdge+(gN2.a-.5)*.4)*smoothstep(.42-gSw,.42+gSw,gSp)*gSf;
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.148,.128)*(.5+roadM)*gWetK,gGr*.8);roughnessFactor=mix(roughnessFactor,1.,gGr);
float gDust=roadW.w*(.07+.5*smoothstep(.3,.95,gEdge*.9+(gN1.g-.5)*.8));
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.2,.168,.125),gDust);roughnessFactor=mix(roughnessFactor,1.,gDust*.6);
${wetHook(own)}}`,
 // A footway: grime along the kerb and in the damp corners, slabs chipped where they meet the road, dust.
 pave:own=>`
{vec2 gQ=vRoadW.xz;vec4 gN1=texture2D(roadNoise,gQ*.043+vec2(.13,.71)),gN2=texture2D(roadNoise,vec2(gQ.y,-gQ.x)*.117+.37);
float gNear=sqrt(texture2D(roadEdge,(gQ-roadE.xy)*roadE.zw).g),gM=texture2D(roadMicro,gQ*.9).a;
float gGrime=smoothstep(.5,.8,gN1.b*.7+gN2.g*.3)*.4+smoothstep(.55,1.,gNear+(gN2.a-.5)*.5)*.3;
diffuseColor.rgb*=mix(vec3(1.),vec3(.6,.59,.53),gGrime);
float gChip=smoothstep(.8,.97,gNear*.72+gN2.a*.42+(gM-.5)*.3);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.075,.068,.06)*(.6+.8*gM),gChip*.85);roughnessFactor=mix(roughnessFactor,1.,gChip);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.2,.168,.125),roadW.w*(.05+.22*smoothstep(.4,.9,gN1.g)));
${own?'':`roadLow=clamp((1.-dot(viewMatrix[1].xyz,nonPerturbedNormal))*${f(PUDDLE.slope)},0.,1.);`}}`,
 // Bare earth: mud where water stands after rain, and the verge powdered by passing traffic when it is dry.
 ground:(own,rough)=>`
{vec2 gQ=vRoadW.xz;vec4 gN1=texture2D(roadNoise,gQ*.043+vec2(.13,.71)),gN2=texture2D(roadNoise,vec2(gQ.y,-gQ.x)*.117+.37);
float gNear=sqrt(texture2D(roadEdge,(gQ-roadE.xy)*roadE.zw).g);
float gMud=roadW.y*smoothstep(.42,.66,gN1.b*.55+gN2.g*.25+gNear*.3);
diffuseColor.rgb*=mix(vec3(1.),vec3(.4,.34,.28),gMud);${rough?'roughnessFactor=mix(roughnessFactor,.3,gMud*.8);':''}
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.2,.168,.125),roadW.w*gNear*.3);}`,
 // Lane paint: flaked away where tyres run, cracked with the road under it.
 paint:()=>`
{vec2 gQ=vRoadW.xz;float gA=texture2D(roadNoise,gQ*.37).a,gB=texture2D(roadNoise,vec2(gQ.y,-gQ.x)*1.31+.2).r;
float gGone=(smoothstep(.47,.64,gA*.6+gB*.4)*.8+texture2D(roadCrack,gQ*.137).r*.7)*step(vRoadW.y,roadK.x);
diffuseColor.rgb=mix(diffuseColor.rgb*mix(1.,.84+.3*gB,step(vRoadW.y,roadK.x)),vec3(.05,.05,.053),clamp(gGone,0.,.92));}`,
};

function patch(sh,entry){
 // Every variant carries the uniforms (see the same note in gfx-surface.js).
 Object.assign(sh.uniforms,R.shared,{roadK:entry.own});
 if(!live())return;
 const full=tier()==='full',kind=entry.kind;if(!full&&kind!=='road')return;
 const vs=sh.vertexShader,fs=sh.fragmentShader,rough=fs.includes('#include <roughnessmap_fragment>');
 if(!vs.includes('#include <project_vertex>')||!fs.includes('#include <normal_fragment_maps>')||!fs.includes('#include <map_fragment>'))return;
 if((kind==='road'||kind==='pave')&&!rough)return;
 const own=!mirror(),body=kind==='road'?(full?SURFACE.road(own):SURFACE.roadflat(own)):SURFACE[kind](own,rough);
 sh.vertexShader=vs.replace('#include <common>','#include <common>\nvarying vec3 vRoadW;').replace('#include <project_vertex>','#include <project_vertex>'+VERT);
 sh.fragmentShader=fs.replace('#include <common>','#include <common>\n'+HEAD)
  .replace('#include <map_fragment>',(kind==='road'?(full?ENTER_FULL:ENTER_FLAT):'')+'#include <map_fragment>')
  .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>'+body);
}
const keyFor=entry=>live()&&(tier()==='full'||entry.kind==='road')?'|road:'+entry.kind+tier()+(mirror()?'m':''):'';

// kind 'paint': only fragments below maxY are worn, for a material that is also used on things off the road.
export function roadSurface(material,{kind='road',maxY=1e9}={}){
 if(!R||!(material?.isMeshStandardMaterial||material?.isMeshLambertMaterial)||entries.has(material)||!SURFACE[kind])return material;
 const entry={material,kind,own:{value:new R.T.Vector4(maxY,0,0,0)}};entries.set(material,entry);
 // Keep whatever patch the material already had, and its place in the program cache.
 const before=material.onBeforeCompile,ownKey=material.customProgramCacheKey!==R.T.Material.prototype.customProgramCacheKey?material.customProgramCacheKey:null,beforeKey=before.toString();
 material.onBeforeCompile=function(sh,renderer){before.call(this,sh,renderer);try{patch(sh,entry);}catch(err){console.warn('Road patch skipped',err);}};
 material.customProgramCacheKey=function(){return (ownKey?ownKey.call(this):beforeKey)+keyFor(entry);};
 material.addEventListener('dispose',()=>{entries.delete(material);});
 material.needsUpdate=true;return material;
}

function refresh(){
 for(const m of entries.keys())m.needsUpdate=true;
 R.mirror=mirror();R.apply?.();
}
function fail(why,err){if(R.broken)return;R.broken=why;console.warn('Road surface unavailable: '+why,err??'');refresh();R.gfx.report('road',{ready:false,why});}

export function configureRoad({T,gfx,renderer}){
 if(R)return;
 const tex=(data,w,h,format,type=T.UnsignedByteType,smooth=true,mips=false)=>{const t=new T.DataTexture(data,w,h,format,type);t.colorSpace=T.NoColorSpace;t.wrapS=t.wrapT=smooth&&mips?T.RepeatWrapping:T.ClampToEdgeWrapping;t.magFilter=smooth?T.LinearFilter:T.NearestFilter;t.minFilter=mips?T.LinearMipmapLinearFilter:smooth?T.LinearFilter:T.NearestFilter;t.generateMipmaps=mips;t.unpackAlignment=1;if(mips)t.anisotropy=4;t.needsUpdate=true;return t;};
 const none={grid:tex(new Float32Array(4),1,1,T.RGBAFormat,T.FloatType,false),edge:tex(new Uint8Array(2),1,1,T.RGFormat),grey:tex(new Uint8Array([128,128,128,128]),1,1,T.RGBAFormat),black:tex(new Uint8Array(1),1,1,T.RedFormat)};
 R={T,gfx,renderer,tex,none,broken:'',mirror:false,apply:null,water:{wet:0,mud:0},depthAt:()=>0,
  shared:{roadGrid:{value:none.grid},roadG:{value:new T.Vector4(2,1/CELL,1,0)},roadEdge:{value:none.edge},roadE:{value:new T.Vector4(0,0,1,1)},roadNoise:{value:none.grey},roadCrack:{value:none.black},roadMicro:{value:none.grey},
   roadW:{value:new T.Vector4(0,0,0,0)},roadRip:{value:Array.from({length:ROAD.ripples},()=>new T.Vector4())}}};
 gfx.onLevel(refresh);
 // A patched shader that fails to compile must not leave the road undrawn: compile the patch back out, and
 // flatten the ground the wheels feel with it.
 const prior=renderer.debug.onShaderError;
 renderer.debug.onShaderError=(gl,program,vs,fs)=>{
  if(/roadGrid/.test(gl.getShaderSource(fs)||'')){if(!prior)console.error('Shader failed to compile',gl.getProgramInfoLog(program),gl.getShaderInfoLog(fs));fail('shader failed to compile');}
  prior?.(gl,program,vs,fs);
 };
 gfx.report('road',{ready:false});
}
// For other effects: how wet the world is, and the depth of water (metres) standing at a point on the road.
export const roadWater=()=>R?{wet:R.water.wet,mud:R.water.mud,depthAt:R.depthAt}:{wet:0,mud:0,depthAt:()=>0};

// The hand-built street's roads, as asan-city.js lays them; the first is the long plane drive.js makes itself
// (11.5 m x 176 m about z = 51). Its speed humps, crossing and bollards are left clear.
function streetWorld(quarter){
 return {id:'street',half:quarter.half,terrain:null,roads:quarter.roads.map((r,i)=>i?r:{...r,p:[[0,-37],[0,139]]}),
  avoid:[{x:0,z:23,r:7},{x:0,z:96,r:7},{x:0,z:63,r:6},...[7,48,112].flatMap(z=>[{x:-4.9,z,r:1.6},{x:4.9,z,r:1.6}])]};
}

const MARK_VERT=`
attribute vec3 mark;uniform float uTime;varying float vA;varying float vSide;varying float vDist;
void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;
 vA=mark.x*(1.-smoothstep(${f(ROAD.markLife*.5)},${f(ROAD.markLife)},uTime-mark.y));vSide=mark.z;vDist=-mv.z;}`;
const MARK_FRAG=`
uniform float uWet;varying float vA;varying float vSide;varying float vDist;
void main(){float s=abs(vSide),a=vA*uWet*(1.-smoothstep(45.,75.,vDist))*(1.-smoothstep(.72,1.,s))*(.78+.22*step(.28,s));
 if(a<.004)discard;gl_FragColor=vec4(.012,.012,.013,a*.8);}`;

// state(): {car, snap, driving, walk:{x,y,z}|null, place, weather:{rain,cloud}, wet, minutes, picked}
// picked: the rain of a weather chosen by hand, or null while the sky decides (settleWater in road-relief.js).
// particles(): the particle system (gfx-particles.js) or null. group: where the tyre marks go; it has to stay
// visible in every world.
export function createRoadFx({group,quarter=null,state,particles=()=>null,query=''}){
 if(!R)return {frame(){},dispose(){}};
 const {T,gfx,renderer,tex,none,shared}=R,asked=new URLSearchParams(query).get('gfxwet'),pinned=asked!==null&&asked!==''&&Number.isFinite(Number(asked))?Math.min(1,Math.max(0,Number(asked))):null;
 let world=null,relief=null,field=null,fieldBytes=null,fieldSize=0,fieldRect=null,gridTex=null,crack=null,crackTex=null,noiseTex=null;
 let last=0,clock=0,reportAt=0,begun=false,agree=null,fieldMs=0,fieldBakeMs=0,fieldWorker=false,ripple=0,rippleCount=0,failed='';
 const skid=createSkidBuffer(),tracks=[],wheels=[],walkRip={at:0,x:0,z:0},rnd=(()=>{let s=977;return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};})(),Rn=(a,b)=>a+(b-a)*rnd();
 if(pinned!==null)R.water.wet=R.water.mud=pinned;

 // Tyre marks: one mesh, its buffers written in place.
 const geo=new T.BufferGeometry(),posAttr=new T.BufferAttribute(skid.position,3).setUsage(T.DynamicDrawUsage),markData=new Float32Array(skid.segments*12),markAttr=new T.BufferAttribute(markData,3).setUsage(T.DynamicDrawUsage);
 geo.setAttribute('position',posAttr);geo.setAttribute('mark',markAttr);geo.setIndex(new T.BufferAttribute(skid.index,1));geo.setDrawRange(0,0);
 const markMat=new T.ShaderMaterial({vertexShader:MARK_VERT,fragmentShader:MARK_FRAG,uniforms:{uTime:{value:0},uWet:{value:1}},transparent:true,depthWrite:false,fog:false,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4});
 const marks=new T.Mesh(geo,markMat);marks.name='gfx-road-marks';marks.frustumCulled=false;marks.renderOrder=2;marks.castShadow=marks.receiveShadow=false;marks.userData.noReflect=true;marks.visible=false;group.add(marks);
 function lay(i){
  // The pure buffer keeps (strength, time) per vertex; the mesh also wants which edge of the tyre each one is.
  const m=i*8,d=i*12;for(let v=0;v<4;v++){markData[d+v*3]=skid.mark[m+v*2];markData[d+v*3+1]=skid.mark[m+v*2+1];markData[d+v*3+2]=v&1?-1:1;}
  posAttr.needsUpdate=markAttr.needsUpdate=true; // whole buffers (150 kB), and only on a frame that laid a mark
  geo.setDrawRange(0,Math.min(skid.laid,skid.segments)*6);
 }

 // What only the full surface reads is made the first time a level asks for it, so low and balanced never
 // pay for it: noise for the wear, stains and dust, the asphalt grain the parallax walks over, the crack
 // lines and the world's edge field (a fifth to a third of a second, once per world).
 let dressed=false,fieldFor=null;
 function cracked(bytes){if(crackTex||!R)return;crackTex=tex(bytes,ROAD.crack,ROAD.crack,T.RedFormat,T.UnsignedByteType,true,true);shared.roadCrack.value=crackTex;}
 function dressUp(){
  if(!dressed){dressed=true;
   // The crack lines take most of a second to work out: a worker does it, or failing that this thread, a
   // few milliseconds a frame.
   try{const w=new Worker('/gfx-road-worker.js',{type:'module'});w.onmessage=({data})=>{cracked(data);w.terminate();};w.onerror=()=>{w.terminate();crack??=crackBaker(ROAD.crack);};w.postMessage(ROAD.crack);}
   catch{crack=crackBaker(ROAD.crack);}
   try{noiseTex=tex(bakeMacro(128),128,128,T.RGBAFormat,T.UnsignedByteType,true,true);shared.roadNoise.value=noiseTex;}catch(err){console.warn('Road noise skipped',err);}
   surfaceTextures('asphalt').then(set=>{if(R&&set?.packed)shared.roadMicro.value=set.packed;}).catch(()=>{});
  }
  if(crack&&crack.step(3)){cracked(crack.bytes);crack=null;}
  if(world&&fieldFor!==world.id){fieldFor=world.id;bakeField(world);}
 }

 // Does the GPU's height agree with the physics'? Draw the shader's own function over each of a few features
 // and read it back. Worst difference in millimetres; null if it could not be read.
 function selfCheck(){
  const picks=[relief.features.find(x=>x.kind==='pothole'),relief.features.find(x=>x.kind==='heave'),relief.features.findLast(x=>x.kind==='pothole')].filter(Boolean);if(!picks.length)return null;
  const N=48,span=.16,target=new T.WebGLRenderTarget(N,N,{depthBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter}),cam=new T.OrthographicCamera(-1,1,1,-1,0,1),rect={value:new T.Vector4()};
  const mat=new T.ShaderMaterial({uniforms:{roadGrid:shared.roadGrid,roadG:shared.roadG,rect},depthTest:false,depthWrite:false,
   vertexShader:'varying vec2 vU;void main(){vU=uv;gl_Position=vec4(position.xy,0.,1.);}',
   fragmentShader:`uniform highp sampler2D roadGrid;uniform vec4 roadG;uniform vec4 rect;varying vec2 vU;${RELIEF_GLSL}
void main(){vec2 p=rect.xy+vU*rect.zw,g;float v=clamp((roadHeight(roadCellAt(p),p,g)+${f(span/2)})/${f(span)},0.,1.)*255.;gl_FragColor=vec4(floor(v)/255.,fract(v),0.,1.);}`});
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),mat),box=new T.Scene(),px=new Uint8Array(N*N*4),saved={target:renderer.getRenderTarget(),xr:renderer.xr.enabled,auto:renderer.shadowMap.autoUpdate};box.add(quad);
  let worst=0;
  try{
   renderer.xr.enabled=false;renderer.shadowMap.autoUpdate=false;
   for(const q of picks){
    const size=q.r*2.8;rect.value.set(q.x-size/2,q.z-size/2,size,size);
    renderer.setRenderTarget(target);renderer.render(box,cam);renderer.readRenderTargetPixels(target,0,0,N,N,px);
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){const k=(j*N+i)*4,gpu=(px[k]+px[k+1]/255)/255*span-span/2,x=q.x-size/2+(i+.5)/N*size,z=q.z-size/2+(j+.5)/N*size;worst=Math.max(worst,Math.abs(gpu-relief.height(x,z)));}
   }
  }catch(err){worst=null;}
  finally{renderer.setRenderTarget(saved.target);renderer.xr.enabled=saved.xr;renderer.shadowMap.autoUpdate=saved.auto;target.dispose();mat.dispose();quad.geometry.dispose();}
  return worst===null?null:Math.round(worst*1e5)/100;
 }

 // Inside a road and how near its edge (R), and how near a road from outside it (G): one top-down texture.
 function bakeField(w){
  // A worker works it out (it froze a frame for a fifth to a third of a second here); the road is drawn
  // without its edge wear for the moment that takes. Without workers, this thread does it as before.
  const t0=performance.now(),opts={texel:ROAD.texel,fieldMax:ROAD.fieldMax,edgeReach:ROAD.edgeReach,vergeReach:ROAD.vergeReach},roads=w.roads.map(r=>({w:r.w,h:r.h,p:r.p}));
  const use=({bytes,size,rect,span,ms},off)=>{
   if(!R||world?.id!==w.id||fieldFor!==w.id)return;   // the player has left for another map meanwhile
   const t1=performance.now();
   field?.dispose();field=tex(bytes,size,size,T.RGFormat);fieldBytes=bytes;fieldSize=size;fieldRect=rect;
   shared.roadEdge.value=field;shared.roadE.value.set(rect.minX,rect.minZ,1/span,1/span);
   fieldWorker=off;fieldBakeMs=Math.round(ms);fieldMs=Math.round(fieldMs+performance.now()-t1);
  };
  const here=()=>{const t=performance.now(),out=bakeRoadField(roads,w.half,opts);use({...out,ms:performance.now()-t},false);};
  try{
   const wk=new Worker('/gfx-road-worker.js',{type:'module'});
   wk.onmessage=({data})=>{wk.terminate();use(data,true);};wk.onerror=()=>{wk.terminate();here();};
   wk.postMessage({field:{id:w.id,roads,half:w.half,opts}});
  }catch{here();}
  fieldMs=Math.round(performance.now()-t0);
 }
 const onRoad=(x,z)=>{if(!fieldBytes)return false;const i=Math.floor((x-fieldRect.minX)/(fieldRect.maxX-fieldRect.minX)*fieldSize),j=Math.floor((z-fieldRect.minZ)/(fieldRect.maxZ-fieldRect.minZ)*fieldSize);return i>=0&&j>=0&&i<fieldSize&&j<fieldSize&&fieldBytes[(j*fieldSize+i)*2]<255;};
 // Water standing at a point of the road, in metres: what the shader floods, asked of the same numbers.
 function depthAt(x,z){
  const wet=R.water.wet;if(!relief||!(wet>.02)||!live())return 0;
  let rank=.5;
  if(R.mirror){
   if(!onRoad(x,z))return 0; // the mirror's puddles lie on the whole road; without it only potholes hold water
   const t=world.terrain;rank=(puddleRank(x,z)??.5)+(t?slopeRank(t.height(x+.5,z)-t.height(x-.5,z),t.height(x,z+.5)-t.height(x,z-.5)):0);}
  return waterDepth(wet,relief.height(x,z),rank);
 }
 R.depthAt=depthAt;
 // The feature going on or off (level, ?gfx=, a failed shader) takes the ground under the wheels with it.
 R.apply=()=>{const on=live()&&!!relief;shared.roadG.value.w=on?1:0;roadGround.relief=on?relief:null;roadGround.water=on?depthAt:null;marks.visible=live()&&skid.laid>0;};

 function survey(S){
  const id=S.place?S.place.place.id:'street';if(world?.id===id)return;
  const place=S.place?.place,at=S.snap?.position??S.car?.position;
  // A district's hand-built junction paints its own crossings and stop lines: no holes under those.
  const built=S.place?kantiJunction(place):null;
  world=S.place?{id,half:place.half,terrain:S.place.terrain??null,roads:place.roads,avoid:built?[{x:built.spawn.x,z:built.spawn.z,r:30}]:[]}:quarter?streetWorld(quarter):{id,half:250,terrain:null,roads:[],avoid:[]};
  relief=buildRelief({roads:world.roads,half:world.half,seed:id==='street'?7:[...id].reduce((h,c)=>(Math.imul(h,31)+c.charCodeAt(0))|0,11)&0xffff,spawn:at?{x:at.x,z:at.z}:null,avoid:world.avoid});
  gridTex?.dispose();gridTex=tex(relief.grid,relief.n,relief.n,T.RGBAFormat,T.FloatType,false);
  shared.roadGrid.value=gridTex;shared.roadG.value.set(world.half,1/CELL,relief.n,0);
  fieldFor=null;fieldBytes=null;fieldMs=0;shared.roadEdge.value=none.edge;skid.clear();geo.setDrawRange(0,0);for(const t of tracks)t.lift();wheels.length=0;
  for(const v of shared.roadRip.value)v.set(0,0,0,0);
  R.apply();agree=live()?selfCheck():null;
 }

 function addRipple(x,z,strength){shared.roadRip.value[ripple].set(x,z,clock,strength);ripple=(ripple+1)%ROAD.ripples;rippleCount++;}
 function tyres(dt,S,ground){
  const snap=S.snap,list=snap?.wheels;if(!S.driving||!list?.length||!snap.position){for(const t of tracks)t.lift();return;}
  const speed=snap.speedMps??0,brake=snap.handling?.brakePressure??0,pool=particles()?.pool,q=S.car?.quaternion;
  // The car's own right and forward, flat on the ground, to throw water out sideways and back.
  let fx=0,fz=1;if(q){fx=2*(q.x*q.z+q.w*q.y);fz=1-2*(q.x*q.x+q.y*q.y);const l=Math.hypot(fx,fz)||1;fx/=l;fz/=l;}
  const dir=Math.sign(snap.forwardSpeedMps??1)||1,damp=1-.65*Math.min(1,R.water.wet*1.5);
  list.forEach((w,i)=>{
   const p=w.position;if(!p)return;
   tracks[i]??=createSkidTrack(skid,{width:snap.dimensions?.wheelCount===2?.12:.2});
   const st=wheels[i]??={in:false,src:{},rip:0},gy=ground(p.x,p.z);
   const laid=tracks[i].step(p.x,gy+ROAD.markLift,p.z,skidStrength(w,speed,brake)*damp,clock);if(laid>=0)lay(laid);
   // Through standing water: spray thrown out and back, a ring where the tyre goes in, and a wake behind it.
   const d=w.contact?depthAt(p.x,p.z):0,inside=d>.004;
   if(inside&&speed>.8){
    const side=Math.sign((p.x-snap.position.x)*fz-(p.z-snap.position.z)*fx)||1,k=Math.min(1,speed/14),deep=Math.min(1,d/.03);
    if(!st.in||(st.rip-=dt)<=0){addRipple(p.x,p.z,Math.min(1,.45+k)*(.5+.5*deep));st.rip=.11;}
    if(pool){
     let n=due(st.src,(30+110*k)*(.4+.6*deep),dt)+(st.in?0:6+Math.round(10*k));
     for(;n>0;n--){
      const out=Rn(.6,1.5)+k*2.2,back=-dir*speed*Rn(.05,.3);
      pool.spawn(n%3?'spray':'splash',p.x+Rn(-.12,.12),gy+.08,p.z+Rn(-.12,.12),fz*side*out+fx*back,Rn(.9,1.8)+k*2.1,-fx*side*out+fz*back,gy,.7+k*.9,.6+.4*deep);
      if(k>.45&&n%4===0)pool.spawn('mist',p.x,gy+.2,p.z,fx*back*.5,Rn(.3,.8),fz*back*.5,gy,.8+k*.6,.5);
     }
    }
   }
   st.in=inside;
  });
 }

 function frame(){
  if(failed)return;
  const now=performance.now(),gap=last?(now-last)/1000:0;last=now;const dt=gap>.25?0:Math.min(gap,.05);clock+=dt;
  try{
   const S=state(),rain=S.weather?.rain??0,minutes=S.minutes??720;
   survey(S);
   // One wetness for the whole game: rain fills it, sun and clear sky empty it.
   // The day starts as its weather has left it: soaked if it is raining, dry if it is not.
   if(pinned===null&&!begun&&S.weather){begun=true;R.water.wet=R.water.mud=wetTarget(rain);}
   if(pinned===null&&!settleWater(R.water,dt,{picked:S.picked??null,rain}))stepWater(R.water,dt,{rain,sun:sunAt(minutes),cloud:S.weather?.cloud??0,manual:!!S.wet&&rain<=.3});
   const wet=R.water.wet,dusty=Math.max(0,1-2.2*R.water.mud);
   shared.roadW.value.set(wet,R.water.mud,clock,dusty*dusty*(3-2*dusty));
   if(R.mirror!==mirror())refresh(); // the reflection came or went: the puddle code moves with it
   const on=live();
   if(on&&tier()==='full')dressUp();
   if(on!==(roadGround.relief!==null))R.apply();
   marks.visible=on&&skid.laid>0;markMat.uniforms.uTime.value=clock;markMat.uniforms.uWet.value=1-.6*Math.min(1,wet*1.4);
   const terrain=S.place?.terrain,ground=terrain?(x,z)=>terrain.height(x,z):()=>0;
   if(on&&dt>0){
    tyres(dt,S,ground);
    // Someone walking through a puddle leaves rings too.
    const w=S.walk;if(w&&(walkRip.at-=dt)<=0&&Math.hypot(w.x-walkRip.x,w.z-walkRip.z)>.25){walkRip.x=w.x;walkRip.z=w.z;if(depthAt(w.x,w.z)>.004){addRipple(w.x,w.z,.5);walkRip.at=.3;}}
   }
   if(now>reportAt){
    reportAt=now+500;const c=relief?.count??{},at=S.snap?.position;
    // The nearest pothole to the car, as [east, south] metres from it: where a check should point its camera.
    let near;if(at&&relief){let best=1e9;for(const q of relief.features)if(q.kind==='pothole'){const d=Math.hypot(q.x-at.x,q.z-at.z);if(d<best){best=d;near=[Math.round((q.x-at.x)*10)/10,Math.round((q.z-at.z)*10)/10];}}}
    gfx.report('road',{ready:on,tier:on?tier():undefined,world:world?.id,near,potholes:c.pothole,heaves:c.heave,patches:c.patch,stains:c.oil,agreeMm:agree??undefined,puddles:on?(R.mirror?'reflect':'own'):undefined,
     wet:Math.round(wet*100)/100,mud:Math.round(R.water.mud*100)/100,underCarMm:at?Math.round(depthAt(at.x,at.z)*1000):undefined,marks:Math.min(skid.laid,skid.segments),ripples:rippleCount,fieldMs,fieldBakeMs,fieldWorker,cracks:!!crackTex,why:R.broken||undefined});
   }
  }catch(err){
   // Never let a bad frame here stop the game drawing: go flat and say why.
   failed=String(err?.message??err);console.warn('Road effects stopped',err);fail(failed);
  }
 }
 setWetnessSource(()=>R.water.wet);
 return {frame,get relief(){return relief;},dispose(){setWetnessSource(null);group.remove(marks);geo.dispose();markMat.dispose();gridTex?.dispose();field?.dispose();crackTex?.dispose();noiseTex?.dispose();roadGround.relief=roadGround.water=null;R.apply=null;}};
}
