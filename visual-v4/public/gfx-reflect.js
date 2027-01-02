// Planar reflection for wet roads and still water ('reflect' in gfx.js).
//   configureReflect({T,gfx,renderer})        once, from drive.js, after configureSurfaces
//   reflective(material,{kind:'road'})        wet asphalt or paving: puddles mirror the street, damp patches blur it
//   reflective(material,{kind:'water',…})     a pond: mirrors whenever it is the chosen plane
//   renderReflection(scene,camera,{…})        every frame, before the frame's own scene render
// One mirrored scene pass a frame (every other frame when it is dear) at half resolution, about one horizontal
// plane: the ground under the player, or a nearby pond's surface. A surface away from that height fades back
// to the sky reflection it had before, so sloping district roads and ponds at another level lose the mirror
// rather than show a shifted one.
// The shader patch is chained like the ones in gfx-surface.js and compiled out when the feature is off.
// No Three.js import: configureReflect is handed it, which keeps the maths below testable in node.
import {fbm,warp} from './gfx-noise.js';

export const REFLECT={scale:.5,maxWidth:960,clip:.03,nearFade:.12,farFade:.5,distort:.06,tile:14,waterReach:26,waterFar:130,waterHold:700,idleMs:4000,slowMs:3,fastMs:1.8};
export const WET={riseBase:.012,rise:.075,dry:1/110,manual:1/1.2,rainWet:.3};
const clamp01=v=>v<0?0:v>1?1:v,PUDDLE_SIZE=128;

// ---- Pure ----
// How wet a steady rain ends up making the road: drizzle leaves it damp with a few puddles.
export const wetTarget=rain=>clamp01(rain*2.4);
// One step of the wetness amount. It climbs with the rain and dries slowly. `wet` is the game's wet-road flag:
// when it is on without rain behind it, someone pressed the button, and the road floods at once.
export function stepWetness(w,dt,{rain=0,wet=false}={}){
 const manual=wet&&rain<=WET.rainWet,target=manual?1:wetTarget(rain);
 if(target>w)return Math.min(target,w+dt*(manual?WET.manual:WET.riseBase+WET.rise*rain));
 return Math.max(target,w-dt*WET.dry);
}
// Oblique near plane (Lengyel): the projection's near plane becomes the mirror plane, so nothing under it is
// drawn. e: 16 column-major projection elements, changed in place. The plane is in camera space with the
// camera on its negative side.
export function obliqueNear(e,px,py,pz,pw){
 const qx=(Math.sign(px)+e[8])/e[0],qy=(Math.sign(py)+e[9])/e[5],qw=(1+e[10])/e[14],s=2/(px*qx+py*qy-pz+pw*qw);
 e[2]=px*s;e[6]=py*s;e[10]=pz*s+1;e[14]=pw*s;return e;
}
// Which level to mirror about. ground: the road under the player. water: the nearest pond {y,gap} (gap = metres
// from the camera to its bank), or null. A pond wins when the road is dry, when both are at one level anyway,
// or when the camera stands at its bank.
export function choosePlane(ground,water,wetness){
 const road=wetness>.02;
 if(water&&(!road||Math.abs(water.y-ground)<REFLECT.nearFade||water.gap<REFLECT.waterReach))return {y:water.y,mode:'water'};
 return road?{y:ground,mode:'road'}:null;
}
// The mirror is worth drawing only from above the plane, looking at least slightly down at it, and not from a
// room (rooms sit far underground).
// A pond counts while some of it has reached the screen within the last `waterHold` ms (lastShown: when a query
// last said so). The hold keeps a lamp post or a passing bus from switching the mirror off and on.
export const waterShown=(lastShown,now)=>now-lastShown<REFLECT.waterHold;
export function planeInView(cameraY,planeY,lowestRayY){return cameraY>planeY+.05&&lowestRayY<-.01&&cameraY>-20;}
// Puddle heights as RGBA bytes, tileable. R: broad hollows, G: small ones. Each channel is spread evenly over
// 0..255, so "the lowest 40%" is a plain threshold and the flooded share of the road follows the wetness.
// step(ms) works for about that long and returns true once bytes is complete, so the game can bake it a few
// milliseconds a frame.
const LAYERS=[[5,warp((x,y)=>fbm(x,y,5,5,811,4,.5),.55,5,5,907)],[6,warp((x,y)=>fbm(x,y,6,6,353,3,.55),.4,6,6,419)]];
export function puddleBaker(size=128){
 const n=size*size,bytes=new Uint8Array(n*4).fill(255),field=new Float32Array(n);let c=0,y=0;
 return {bytes,step(ms=Infinity){
  const t0=performance.now();
  for(;c<LAYERS.length;c++,y=0){
   const [p,fn]=LAYERS[c];
   for(;y<size;y++){if(performance.now()-t0>ms)return false;for(let x=0;x<size;x++)field[y*size+x]=fn(x/size*p,y/size*p);}
   const order=new Uint32Array(n);for(let i=0;i<n;i++)order[i]=i;
   order.sort((a,b)=>field[a]-field[b]);
   for(let r=0;r<n;r++)bytes[order[r]*4+c]=Math.round(r/(n-1)*255);
  }
  return true;
 }};
}
export function bakePuddles(size=128){const b=puddleBaker(size);b.step();return b.bytes;}

// ---- Shader patch ----
const VERT_HEAD='uniform mat4 rflMatrix;varying vec4 vRflP;varying vec3 vRflW;\n';
const VERT=`
{vec4 rW=vec4(transformed,1.);
#ifdef USE_BATCHING
rW=batchingMatrix*rW;
#endif
#ifdef USE_INSTANCING
rW=instanceMatrix*rW;
#endif
rW=modelMatrix*rW;vRflW=rW.xyz;vRflP=rflMatrix*rW;}`;
// rflA = wetness, rain, seconds, plane height. rflB = mirror strength (0 when not drawn), top mip, -, distortion.
// rflC (per material) = flooded share when soaked, 1/metres per mask tile, damp albedo, -.
// rflE = how the mirror buffer is coded (0 scene light, 1 sRGB, 2 sRGB under the ACES curve), 0.6/exposure.
const FRAG_HEAD=`uniform sampler2D rflMap;uniform sampler2D rflPuddle;uniform vec4 rflA;uniform vec4 rflB;uniform vec4 rflC;uniform vec2 rflE;
varying vec4 vRflP;varying vec3 vRflW;
float rflDamp=0.,rflPud=0.,rflRough=.9;
// From what a frame on the canvas shows back to the light that made it: undo sRGB, then Three's ACES curve
// (matrices and fit as in its tonemapping chunk; the fit is a quadratic in the light, solved per channel).
vec3 rflScene(vec3 c){
 if(rflE.x<.5)return c;
 c=mix(c*.0773993808,pow(c*.9478672986+.0521327014,vec3(2.4)),step(.04045,c));
 if(rflE.x<1.5)return c;
 c=clamp(inverse(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602))*c,0.,.98);
 vec3 gA=.983729*c-1.,gB=.432951*c-.0245786,gC=.238081*c+.000090537;
 c=(-gB-sqrt(max(gB*gB-4.*gA*gC,0.)))/(2.*gA);
 return max(inverse(mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777))*c,0.)*rflE.y;
}
// A raindrop ring per cell: it grows, fades and starts again somewhere else in the cell.
vec2 rflRing(vec2 p,float t){
 vec2 c=floor(p);float h=fract(sin(dot(c,vec2(127.1,311.7)))*43758.5453),gT=t*(.8+.5*h)+h*7.,ph=fract(gT);
 if(fract(h*5.3+floor(gT)*.371)>rflA.y*1.5+.1)return vec2(0.); // light rain: most cells sit a cycle out
 vec2 d=fract(p)-.5-(vec2(fract(h*13.7),fract(h*29.3))-.5)*.4;float r=length(d)+1e-4,e=r-ph*.3;
 return d/r*sin(e*42.)*smoothstep(.05,0.,abs(e))*(1.-ph);
}
`;
// Before the lighting model reads them: a damp film darkens the asphalt and halves its roughness; a puddle is
// flat, smooth water over it. The mask is sampled twice, turned and at unrelated scales, so its repeat never shows.
// R is the roughness the material's own shader goes on to use, or ours where it has none (Lambert).
const wetSurface=R=>`
{float gW=rflA.x;
if(gW>.004){
 vec2 gQ=vRflW.xz;
 float gH=texture2D(rflPuddle,gQ*rflC.y).r*.64+texture2D(rflPuddle,vec2(gQ.y,-gQ.x)*rflC.y*2.71+.37).g*.36;
#ifdef ROAD_RELIEF
 gH+=roadLow; // gfx-road.js: potholes are the lowest ground, so they fill first and drain last
#endif
 float gT=mix(.14,rflC.x,gW),gIn=smoothstep(0.,.1,gW),gPud=(1.-smoothstep(gT-.035,gT+.012,gH))*gIn;
 rflPud=gPud;rflDamp=max(gPud,(1.-smoothstep(gT+.15,gT+.55,gH))*gIn);
 rflDamp=max(rflDamp,smoothstep(.04,.3,rflA.y)*gIn); // while it rains nothing stays dry; the dry patches come back as it dries
 diffuseColor.rgb*=mix(1.,rflC.z,rflDamp)*mix(1.,.8,gPud);
 ${R}=mix(mix(${R},${R}*.5,rflDamp),.03,gPud);
 vec2 gR=vec2(0.);
 if(rflA.y>.02&&gPud>.02)gR=(rflRing(gQ*2.3,rflA.z)+rflRing(gQ*3.7+11.3,rflA.z*1.13+.4))*min(1.,rflA.y*1.6)*.32;
#ifdef ROAD_RELIEF
 if(gPud>.02)gR+=roadRipple(gQ); // rings and wake from tyres crossing the water
#endif
 normal=normalize(mix(normal,normalize((viewMatrix*vec4(gR.x,1.,gR.y,0.)).xyz),gPud));
}}`;
// After the sky reflection is looked up and before the lighting model weighs it (Fresnel, roughness): swap in
// the mirrored scene. Rougher surfaces read a higher mip and smear it up and down, which is what stretches a
// lamp into a streak on damp asphalt. Too rough, or away from the mirror's height, and the sky reflection stays.
// Standing water is given a little more mirror than plain physics (F0 .02) would: a puddle seen from a driver's
// height would otherwise show a few percent of the street. The old wet look did the same with metalness.
const FILM=`
material.specularColorBlended=max(material.specularColorBlended,vec3(mix(.04,${(.09).toFixed(2)},rflPud)));`;
// Where the mirror is not drawn (a sloping road, the pass still warming, a level without it) a wet road would
// reflect the open sky from the sky map, and seen low, from a driver's eye, Fresnel makes that the whole road:
// white. A street's low reflections are of the houses along it, so the sky map is dimmed towards the horizon.
export const HORIZON_GLSL=(wet)=>`radiance*=mix(1.,mix(.14,1.,smoothstep(.05,.6,inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix).y)),${wet});`;
const HORIZON=HORIZON_GLSL('rflDamp')+'\n';
// A material with no specular term of its own (Lambert) gets the mirror added with a plain Fresnel weight.
const mirror=(kind,pbr)=>`
{float gR=${pbr?'material.roughness':kind==='water'?'.06':'rflRough'};
float gK=rflB.x*${kind==='water'?'1.':'rflDamp'}*(1.-smoothstep(${REFLECT.nearFade.toFixed(3)},${REFLECT.farFade.toFixed(3)},abs(vRflW.y-rflA.w)))*(1.-smoothstep(.5,.8,gR));
${pbr&&kind==='road'?HORIZON:''}if(gK>.003&&vRflP.w>0.){
 vec3 gN=inverseTransformDirection(geometryNormal,viewMatrix);
 vec2 gUv=vRflP.xy/vRflP.w+gN.xz*rflB.w/(1.+length(vViewPosition)*.06);
 float gLod=min(rflB.y,gR*9.-.3),gS=gR*.1;
 vec3 gC=rflScene(textureLod(rflMap,gUv,gLod).rgb*.4+(textureLod(rflMap,gUv+vec2(0.,gS),gLod+.7).rgb+textureLod(rflMap,gUv-vec2(0.,gS),gLod+.7).rgb)*.3);
 ${pbr?'radiance=mix(radiance,gC,gK);':'reflectedLight.indirectDiffuse+=gC*gK*(.06+.94*pow(1.-saturate(dot(geometryNormal,geometryViewDir)),5.))*(1.-gR);'}
}}`;

// ---- Runtime ----
let S=null; // everything configureReflect sets up; null means every call here is a no-op
// gfx-road.js owns the wetness once it is running (rain fills it, sun dries it); until then stepWetness does.
let source=null;export function setWetnessSource(fn){source=fn;}
const entries=new Map();
const live=()=>!!S&&!S.broken&&S.gfx.on('reflect');

function patch(sh,entry){
 // Every variant carries the uniforms (see the same note in gfx-surface.js).
 Object.assign(sh.uniforms,S.shared,{rflC:entry.own});
 if(!live())return;
 const vs=sh.vertexShader,fs=sh.fragmentShader;
 const pbr=fs.includes('#include <lights_physical_fragment>'),model=pbr?'#include <lights_physical_fragment>':'#include <lights_lambert_fragment>';
 if(!vs.includes('#include <project_vertex>')||!fs.includes(model)||!fs.includes('#include <lights_fragment_end>'))return;
 sh.vertexShader=vs.replace('#include <common>','#include <common>\n'+VERT_HEAD).replace('#include <project_vertex>','#include <project_vertex>'+VERT);
 sh.fragmentShader=fs.replace('#include <common>','#include <common>\n'+FRAG_HEAD)
  .replace(model,(entry.kind==='road'?wetSurface(pbr?'roughnessFactor':'rflRough'):'')+'\n'+model+(pbr&&entry.kind==='road'?FILM:''))
  .replace('#include <lights_fragment_end>',pbr?mirror(entry.kind,true)+'\n#include <lights_fragment_end>':'#include <lights_fragment_end>\n'+mirror(entry.kind,false));
}
const look=m=>({roughness:m.roughness,metalness:m.metalness,color:m.color.getHex()});
const put=(m,v)=>{m.roughness=v.roughness;m.metalness=v.metalness;m.color.setHex(v.color);};
const differs=(m,v)=>m.roughness!==v.roughness||m.metalness!==v.metalness||m.color.getHex()!==v.color;

// kind 'road': cover = share of the surface under water when soaked, tile = metres per repeat of the puddle
// mask, damp = how much a wet film darkens it. kind 'water': bodies = outlines [[x,z],…] of the ponds this
// material draws and height(x,z) the ground under them, so the mirror can be set at a pond's own level.
export function reflective(material,{kind='road',cover=.44,tile=REFLECT.tile,damp=.6,bodies=null,height=null,lift=.02}={}){
 if(!S||!(material?.isMeshStandardMaterial||material?.isMeshLambertMaterial)||entries.has(material))return material;
 const entry={material,kind,seen:-9,pbr:!!material.isMeshStandardMaterial,own:{value:new S.T.Vector4(cover,1/tile,damp,0)},dry:look(material),alt:null,bodies:[]};
 for(const p of bodies??[]){
  if(p.length<3)continue;
  let x=0,z=0,y=0,r=0;for(const q of p){x+=q[0];z+=q[1];y+=height?.(q[0],q[1])??0;}x/=p.length;z/=p.length;y=y/p.length+lift;
  for(const q of p)r=Math.max(r,Math.hypot(q[0]-x,q[1]-z));
  entry.bodies.push({x,z,y,r,p,watch:undefined,pending:null,shown:-1e9});
 }
 entries.set(material,entry);
 // Keep whatever patch the material already had, and its place in the program cache.
 const before=material.onBeforeCompile,ownKey=material.customProgramCacheKey!==S.T.Material.prototype.customProgramCacheKey?material.customProgramCacheKey:null,beforeKey=before.toString();
 material.onBeforeCompile=function(sh,renderer){before.call(this,sh,renderer);try{patch(sh,entry);}catch(err){console.warn('Reflection patch skipped',err);}};
 material.customProgramCacheKey=function(){return (ownKey?ownKey.call(this):beforeKey)+(live()?'|rfl:'+kind:'');};   // off: the key it had before, so an unchanged shader is not built twice
 // Drawn in the last frame or not: a surface that is hidden, culled or in the other world asks for no mirror.
 const drawn=material.onBeforeRender;material.onBeforeRender=function(...args){entry.seen=S.frame;drawn.apply(this,args);};
 material.addEventListener('dispose',()=>{entries.delete(material);unwatch(entry);});
 material.needsUpdate=true;return material;
}

// ---- Is the pond on screen? ----
// A district's ponds are one mesh, and a bounding sphere inside the view says nothing about the houses in front
// of it: the mirror used to redraw the whole street for water nobody could see. So each pond gets a mesh of its
// own outline that writes neither colour nor depth and is drawn after everything solid, inside an occlusion
// query. Only a pond with a sample on screen may claim the mirror. Without queries (WebGL 1) the old sphere
// test stands.
const canQuery=gl=>typeof gl?.createQuery==='function'&&gl.ANY_SAMPLES_PASSED_CONSERVATIVE!==undefined;
function watch(scene,e){
 const T=S.T,gl=S.gl;
 for(const b of e.bodies){
  if(b.watch!==undefined){if(b.watch&&b.watch.parent!==scene)scene.add(b.watch);continue;}
  b.watch=null;
  try{
   const geo=new T.ShapeGeometry(new T.Shape(b.p.map(q=>new T.Vector2(q[0],-q[1]))));geo.rotateX(-Math.PI/2);
   S.watchMat??=new T.MeshBasicMaterial({colorWrite:false,depthWrite:false,transparent:true,side:T.DoubleSide,fog:false});
   const m=new T.Mesh(geo,S.watchMat);m.name='gfx-water-watch';m.position.y=b.y+.05;m.updateMatrix();m.matrixAutoUpdate=false;m.renderOrder=1e4;
   m.castShadow=m.receiveShadow=false;m.userData.noReflect=true;m.raycast=()=>{};m.visible=false;
   // Only the frame's own view asks, one pond at a time, and not while the last answer is still on its way.
   m.onBeforeRender=(r,sc,cam)=>{if(cam!==S.view||S.asking||b.pending)return;const q=gl.createQuery();if(!q)return;gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE,q);S.asking=b;b.asked=q;};
   m.onAfterRender=()=>{if(S.asking!==b)return;gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);S.asking=null;b.pending=b.asked;b.asked=null;};
   scene.add(m);b.watch=m;
  }catch(err){console.warn('Pond visibility check skipped',err);}
 }
}
function unwatch(e){
 for(const b of e.bodies){
  if(b.pending){try{S.gl.deleteQuery(b.pending);}catch{}b.pending=null;}
  if(b.watch){b.watch.removeFromParent();b.watch.geometry.dispose();}b.watch=undefined;b.shown=-1e9;
 }
}
function release(){S.target?.dispose();S.target=null;S.shared.rflMap.value=null;S.shared.rflB.value.x=0;}
function refresh(){
 for(const m of entries.keys())m.needsUpdate=true;
 S.warmKey=undefined; // the level moved, and with it the shaders the mirrored pass will need
 if(!live()){release();S.puddle?.dispose();S.puddle=null;S.shared.rflPuddle.value=S.neutral;for(const e of entries.values())for(const b of e.bodies)if(b.watch)b.watch.visible=false;}
 say();
}
function fail(why,err){if(S.broken)return;S.broken=why;console.warn('Planar reflection unavailable: '+why,err??'');refresh();}
function say(extra={}){
 const on=live(),info={ready:on,size:S.target?[S.target.width,S.target.height]:undefined,buffer:on&&S.target?['scene light','canvas sRGB','canvas ACES'][S.code]:undefined,wetness:Math.round(S.wetness*20)/20,surfaces:[...entries.values()].filter(e=>e.seen>=S.frame-2).length,mode:on?S.mode:undefined,ponds:on&&S.ponds?S.ponds:undefined,plane:on&&S.mode!=='idle'?Math.round(S.planeY*100)/100:undefined,hidden:on?S.hidden.length:undefined,ms:on&&S.frames>20?Math.round(S.ms*10)/10:undefined,warming:on&&S.warmKey!==undefined&&!S.warmed?true:undefined,every:on?S.every:undefined,first:on?S.first:undefined,calls:on?S.calls:undefined,tris:on?S.tris:undefined,why:S.broken||undefined,...extra};
 const key=JSON.stringify(info),now=performance.now();
 if(key!==S.said&&(now-S.saidAt>400||info.ready!==S.saidReady)){S.said=key;S.saidAt=now;S.saidReady=info.ready;S.gfx.report('reflect',info);}
}

export function configureReflect({T,gfx,renderer}){
 if(S)return;
 const neutral=new T.DataTexture(new Uint8Array([255,255,255,255]),1,1,T.RGBAFormat);neutral.needsUpdate=true; // "high ground": no puddles until the mask is baked
 S={T,gfx,renderer,gl:renderer.getContext(),view:null,asking:null,watchMat:null,ponds:'',broken:'',target:null,wetness:0,pinned:null,planeY:0,mode:'idle',last:0,frame:0,warmKey:undefined,warmed:false,warmQueue:null,warmSet:new Set(),warmAt:0,fade:0,every:1,first:undefined,calls:0,tris:0,seen:0,said:'',saidAt:-1e9,saidReady:null,ms:0,frames:0,hidden:[],scanned:-1e9,children:-1,puddle:null,baker:null,code:0,neutral,
  touched:new WeakSet(),worlds:new WeakMap(),worldId:0,camera:new T.PerspectiveCamera(),size:new T.Vector2(),a:new T.Vector3(),b:new T.Vector3(),c:new T.Vector3(),rot:new T.Matrix4(),frustum:new T.Frustum(),vp:new T.Matrix4(),sphere:new T.Sphere(),
  shared:{rflMap:{value:null},rflPuddle:{value:neutral},rflMatrix:{value:new T.Matrix4()},rflA:{value:new T.Vector4()},rflB:{value:new T.Vector4(0,0,0,REFLECT.distort)},rflE:{value:new T.Vector2(0,1)}}};
 // ?gfxwet=0.7 pins the wetness, for checks and screenshots.
 try{const q=new URLSearchParams(globalThis.location?.search??'').get('gfxwet');if(q!==null&&q!==''&&Number.isFinite(Number(q)))S.pinned=clamp01(Number(q));}catch{}
 gfx.onLevel(refresh);
 // A patched shader that fails to compile must not leave the road undrawn: compile the patch back out.
 const prior=renderer.debug.onShaderError;
 renderer.debug.onShaderError=(gl,program,vs,fs)=>{
  if(/rflMap/.test(gl.getShaderSource(fs)||'')){if(!prior)console.error('Shader failed to compile',gl.getProgramInfoLog(program),gl.getShaderInfoLog(fs));fail('shader failed to compile');}
  prior?.(gl,program,vs,fs);
 };
 say();
}

function puddles(){
 if(S.puddle)return true;const T=S.T;
 S.baker??=puddleBaker(PUDDLE_SIZE);if(!S.baker.step(3))return false;
 const t=new T.DataTexture(S.baker.bytes,PUDDLE_SIZE,PUDDLE_SIZE,T.RGBAFormat);t.colorSpace=T.NoColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;
 S.bytes=S.baker.bytes;S.baker=null;S.puddle=t;S.shared.rflPuddle.value=t;return true;
}
// Three builds a second set of shaders for anything drawn into a buffer (no tone curve, linear output), and
// swapping a material between the two sets twice a frame costs more than the mirrored pass itself. So when the
// frame goes straight to the canvas, the mirror is drawn the way the canvas is: its buffer is marked like the
// ones Three keeps for a headset, which take the canvas's tone curve and colour space, and the road shader
// undoes both when it reads it (rflScene). With the HDR chain (hdr), or a tone curve there is no inverse for
// here, the buffer holds scene light and the frame's own shaders are the buffer kind anyway.
function coding(hdr){
 const T=S.T,r=S.renderer;
 if(hdr||r.outputColorSpace!==T.SRGBColorSpace)return 0;
 return r.toneMapping===T.ACESFilmicToneMapping?2:r.toneMapping===T.NoToneMapping?1:0;
}
function ensureTarget(code){
 const T=S.T,r=S.renderer;r.getDrawingBufferSize(S.size);
 const k=Math.min(REFLECT.scale,REFLECT.maxWidth/S.size.x),w=Math.max(2,Math.round(S.size.x*k)),h=Math.max(2,Math.round(S.size.y*k));
 if(S.target&&S.target.width===w&&S.target.height===h&&S.code===code)return;
 S.target?.dispose();S.code=code;
 // Scene light needs a float buffer to keep a lit window's strength; what the canvas shows fits in bytes. Mips are the blur.
 const float=!code&&r.capabilities.isWebGL2!==false&&(r.extensions.has('EXT_color_buffer_float')||r.extensions.has('EXT_color_buffer_half_float'));
 S.target=new T.WebGLRenderTarget(w,h,{type:float?T.HalfFloatType:T.UnsignedByteType,minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,generateMipmaps:true,depthBuffer:true});
 if(code){S.target.isXRRenderTarget=true;S.target.texture.colorSpace=r.outputColorSpace;}
 S.shared.rflB.value.y=Math.max(0,Math.log2(Math.max(w,h))-3);
}
// Where the mirrored pass does need the buffer kind of shaders and the frame has not built them, building them
// on first use would freeze the game for seconds the moment rain starts. So they are built ahead, a few milliseconds a frame and linked in the background, and the mirror
// waits (the wet road shows its sky reflection meanwhile) until they are ready. key: the world being shown
// and whether shadows are on, since both change the shaders.
function warm(scene,key){
 const r=S.renderer,now=performance.now();
 if(S.warmKey!==key){S.warmKey=key;S.warmed=false;S.warmQueue=null;S.warmAt=now;S.warmSet=new Set();}
 if(S.warmed)return true;
 if(!S.warmQueue){
  // One object for each material and kind of mesh it is drawn on.
  const seen=new Set(),queue=S.warmQueue=[];
  const visit=o=>{
   if(!o.visible)return;
   if((o.isMesh||o.isPoints||o.isLine||o.isSprite)&&o.material){
    const g=o.geometry,kind=(o.isInstancedMesh?'i':'')+(o.instanceColor?'k':'')+(o.isSkinnedMesh?'s':'')+(o.isBatchedMesh?'b':'')+(g?.attributes?.color?'c':'')+(g?.attributes?.tangent?'t':'')+(g&&Object.keys(g.morphAttributes).length?'m':'');
    for(const m of [].concat(o.material))if(!seen.has(m.uuid+kind)){seen.add(m.uuid+kind);queue.push(o);break;}
   }
   for(const c of o.children)visit(c);
  };
  visit(scene);
 }
 const saved=r.getRenderTarget();
 // Only the shaders this pass will use are waited for: others being built meanwhile (a graphics level in
 // preparation, gfx-warm.js) are not the mirror's business and must not switch it off.
 try{r.setRenderTarget(S.target);while(S.warmQueue.length&&performance.now()-now<4)for(const m of r.compile(S.warmQueue.pop(),S.camera,scene)){const p=r.properties.get(m).currentProgram;if(p)S.warmSet.add(p);}}
 finally{r.setRenderTarget(saved);}
 if(S.warmQueue.length||(now-S.warmAt<20000&&![...S.warmSet].every(p=>p.isReady())))return false;
 // A linked program still looks up its uniforms the first time it is used: do that here too, in slices.
 for(const p of S.warmSet){
  if(S.touched.has(p))continue;
  if(performance.now()-now>4)return false;
  p.getUniforms();p.getAttributes();S.touched.add(p);
 }
 S.warmed=true;S.warmQueue=null;S.warmSet=new Set();return true;
}
// What the mirrored pass leaves out: rain, sparks and other point or line effects, sprites, the contact-shade
// cards, and loose meshes too small to read in a half-resolution puddle. Looked up now and then, not per frame.
const SKIP_NAMES=new Set(['contact-shade','walker-contact']);
function scan(scene,now){
 if(now-S.scanned<1500&&scene.children.length===S.children)return;
 S.scanned=now;S.children=scene.children.length;const list=[];
 const visit=o=>{
  if(SKIP_NAMES.has(o.name)||o.isPoints||o.isLine||o.isSprite||o.userData.noReflect){list.push(o);return;}
  if(o.isMesh&&!o.isInstancedMesh&&!o.isSkinnedMesh&&!o.isBatchedMesh&&!o.children.length){
   const g=o.geometry;if(g&&!g.boundingSphere)g.computeBoundingSphere();
   if(g?.boundingSphere&&g.boundingSphere.radius*o.matrixWorld.getMaxScaleOnAxis()<.3){list.push(o);return;}
  }
  for(const c of o.children)visit(c);
 };
 visit(scene);S.hidden=list;
}
const drawn=e=>e.seen>=S.frame-2;
function nearestWater(pos,scene,now){
 let best=null,near=0,shown=0;const gl=S.gl,ask=canQuery(gl);
 for(const e of entries.values()){
  const live=drawn(e);if(live&&ask)watch(scene,e);
  for(const b of e.bodies){
   const gap=Math.max(0,Math.hypot(b.x-pos.x,b.z-pos.z)-b.r),close=live&&gap<=REFLECT.waterFar;
   if(b.watch)b.watch.visible=close;
   if(b.pending&&gl.getQueryParameter(b.pending,gl.QUERY_RESULT_AVAILABLE)){if(gl.getQueryParameter(b.pending,gl.QUERY_RESULT))b.shown=now;gl.deleteQuery(b.pending);b.pending=null;}
   if(!close)continue;near++;
   S.sphere.center.set(b.x,b.y,b.z);S.sphere.radius=b.r;
   if(!S.frustum.intersectsSphere(S.sphere)||(b.watch&&!waterShown(b.shown,now)))continue;
   shown++;if(!best||gap<best.gap)best={y:b.y,gap};
  }
 }
 S.ponds=near?shown+' of '+near+' in sight':'';
 return best;
}

// Call once a frame before the frame's own render (plain or through cinematic.js). focus: the point the camera
// follows ({x,z}); terrain: the district's terrain or null; rain 0..1; wet: the game's wet-road flag; hdr: the
// frame is drawn through cinematic.js rather than straight to the canvas.
export function renderReflection(scene,camera,{focus=null,terrain=null,rain=0,wet=false,hdr=false}={}){
 if(!S)return;
 const now=performance.now(),dt=S.last?Math.min(.1,(now-S.last)/1000):0,on=live();S.last=now;S.frame++;
 S.wetness=S.pinned??source?.()??stepWetness(S.wetness,dt,{rain,wet});
 // With the mirror on, the shader makes the wet look from the wetness amount, so the on/off look the wet
 // toggle writes into the road material is set aside, and handed back if the feature goes off while wet.
 for(const e of entries.values()){
  if(e.kind!=='road'||!e.pbr)continue;const m=e.material;
  if(on){if(differs(m,e.dry)){if(wet){e.alt=look(m);put(m,e.dry);}else e.dry=look(m);}}
  else if(e.alt){if(wet)put(m,e.alt);e.alt=null;}
 }
 const A=S.shared.rflA.value,B=S.shared.rflB.value;B.x=0;
 if(!on)return;
 try{
  // The road stays dry-looking for the few frames the puddle mask takes to bake, then wets from there.
  A.set(puddles()?S.wetness:0,rain,(now/1000)%3600,S.planeY);
  camera.updateMatrixWorld();S.view=camera;
  const e=camera.matrixWorld.elements,pos=S.a.setFromMatrixPosition(camera.matrixWorld);
  S.frustum.setFromProjectionMatrix(S.vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  let road=false;for(const x of entries.values())if(x.kind==='road'&&drawn(x)){road=true;break;}
  const ground=(terrain?.height?.(focus?.x??pos.x,focus?.z??pos.z)??0)+.02,plane=choosePlane(ground,nearestWater(pos,scene,now),road?S.wetness:0);
  // The lowest ray of the view: forward tilted down by half the field of view.
  const half=Math.tan((camera.fov??50)*Math.PI/360),lowest=-e[9]-e[5]*half;
  if(!plane||!planeInView(pos.y,plane.y,lowest)){
   S.mode='idle';S.fade=0;if(S.target&&now-S.seen>REFLECT.idleMs)release(); // dry for a while: give the buffer back
   say();return;
  }
  S.mode=plane.mode;S.seen=now;
  // When the pass is dear (a crowded street on a slow machine) it is drawn every other frame. The frame between
  // keeps the last mirror and the matrix it was drawn with, so it still sits where it belongs in the world.
  if(S.every===2&&(S.frame&1)&&S.fade>0&&S.target&&S.code===coding(hdr)&&Math.abs(plane.y-S.planeY)<.05){B.x=S.fade;say();return;}
  S.planeY=A.w=plane.y;
  const code=coding(hdr);ensureTarget(code);scan(scene,now);
  // The mirrored camera: position, aim and up vector reflected in the plane, same lens.
  const v=S.camera,h=plane.y,fwd=S.b.set(0,0,-1).applyMatrix4(S.rot.extractRotation(camera.matrixWorld)),up=S.c.set(0,1,0).applyMatrix4(S.rot);
  v.position.set(pos.x,2*h-pos.y,pos.z);v.up.set(up.x,-up.y,up.z);v.lookAt(pos.x+fwd.x,2*h-pos.y-fwd.y,pos.z+fwd.z);
  v.near=camera.near;v.far=camera.far;v.layers.mask=camera.layers.mask;v.updateMatrixWorld();v.projectionMatrix.copy(camera.projectionMatrix);
  S.shared.rflMatrix.value.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
  const m=v.matrixWorld.elements;obliqueNear(v.projectionMatrix.elements,m[1],m[5],m[9],m[13]-(h-REFLECT.clip));
  v.projectionMatrixInverse.copy(v.projectionMatrix).invert();
  const world=terrain??scene;let id=S.worlds.get(world);if(id===undefined)S.worlds.set(world,id=++S.worldId);
  if(!warm(scene,id+(S.renderer.shadowMap.enabled?'s':'')+code)){S.fade=0;say();return;}
  // Draw it: without the reflecting surfaces themselves (they would read the buffer being written) and
  // without touching the shadow maps, then put every piece of renderer state back.
  const r=S.renderer,t0=performance.now(),saved={target:r.getRenderTarget(),auto:r.shadowMap.autoUpdate,needs:r.shadowMap.needsUpdate,xr:r.xr.enabled},off=[],mats=[];
  for(const o of S.hidden)if(o.visible){o.visible=false;off.push(o);}
  for(const mat of entries.keys())if(mat.visible){mat.visible=false;mats.push(mat);}
  S.shared.rflMap.value=null;
  try{
   r.shadowMap.autoUpdate=false;r.shadowMap.needsUpdate=false;r.xr.enabled=false;
   S.shared.rflE.value.set(code,.6/r.toneMappingExposure);
   r.setRenderTarget(S.target);r.render(scene,v);
  }finally{
   r.setRenderTarget(saved.target);r.shadowMap.autoUpdate=saved.auto;r.shadowMap.needsUpdate=saved.needs;r.xr.enabled=saved.xr;
   for(const o of off)o.visible=true;for(const mat of mats)mat.visible=true;
  }
  S.calls=r.info.render.calls;S.tris=r.info.render.triangles;
  S.shared.rflMap.value=S.target.texture;B.x=S.fade=Math.min(1,S.fade+dt*2.5); // eased in, so a mirror that had to wait does not pop
  S.first??=Math.round(performance.now()-t0);
  if(++S.frames>20){S.ms+=(performance.now()-t0-S.ms)*.05;S.every=S.ms>REFLECT.slowMs?2:S.ms<REFLECT.fastMs?1:S.every;} // running mean, past the frames that compile shaders
  say();
 }catch(err){fail('mirror pass failed',err);}
}
export const reflectState=()=>S?{wetness:S.wetness,mode:S.mode,planeY:S.planeY,live:live()&&!!S.puddle,patched:live()}:null;
// The puddle mask about as the road shader reads it (wetSurface) from a driver's distance, for code that has to
// know where the water is: 0 the lowest ground .. 1 the highest, or null until the mask is baked. The shader
// reads the mask through its mips, so this reads a quarter-size copy. tile: metres per repeat.
export function puddleRank(x,z,tile=REFLECT.tile){
 if(!S?.bytes)return null;
 const n=PUDDLE_SIZE/4;
 if(!S.small){S.small=new Float32Array(n*n*2);for(let j=0;j<n;j++)for(let i=0;i<n;i++)for(let c=0;c<2;c++){let sum=0;for(let v=0;v<4;v++)for(let u=0;u<4;u++)sum+=S.bytes[((j*4+v)*PUDDLE_SIZE+i*4+u)*4+c];S.small[(j*n+i)*2+c]=sum/(16*255);}}
 const b=S.small,tap=(u,v,c)=>{const fx=u*n-.5,fy=v*n-.5,x0=Math.floor(fx),y0=Math.floor(fy),tx=fx-x0,ty=fy-y0,at=(i,j)=>b[((((j%n)+n)%n)*n+((i%n)+n)%n)*2+c];
  return (at(x0,y0)*(1-tx)+at(x0+1,y0)*tx)*(1-ty)+(at(x0,y0+1)*(1-tx)+at(x0+1,y0+1)*tx)*ty;};
 return tap(x/tile,z/tile,0)*.64+tap(z/tile*2.71+.37,-x/tile*2.71+.37,1)*.36;
}
