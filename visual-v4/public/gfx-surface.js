// Three.js side of gfx-noise.js: the baked surface recipes as cached textures, and the material patches that
// use them.
//   dress(material,'concrete')      'maps':  fine normal + roughness detail, sampled triplanar in world (or
//                                            object) space, so boxes and merged meshes need no usable UVs.
//   applyMaps(material,'grass',…)   'maps':  plain normalMap / roughnessMap, for meshes whose UVs are in metres.
//   vary(material,{kind:'wall'})    'noise': large-scale tone, damp patches, grime near the ground and
//                                            sun-bleaching in world space, to break up flat colour and tiling.
//   shade(material,{kind:'wall'})   'ao':    contact shade for levels without the screen-space pass: walls darken
//                                            towards their foot, ground darkens beside whatever stands on it
//                                            (groundField) or towards the edge of a room (rect).
// Each patch is compiled out of the shader when its feature is off, so Low costs nothing.
import * as T from '/vendor/three.module.js';
import {RECIPES,bakeRecipe,bakeMacro} from '/gfx-noise.js';
import {AO,aoMode,onAoMode,occlusionField,footprintMask} from '/gfx-ao.js';

const SIZE=256,MACRO_SIZE=128;
const recipes=new Map(),queue=[],slots=new WeakMap(),patched=new Set(),mapped=new Set();
const stat={ms:0,macroMs:0,baked:0,fieldMs:0};
let gfx=null,broken='',pumping=false,reportQueued=false,neutral=null,macro=null,worker=null,workerOff=false,jobId=0;const waiting=new Map();
const live=key=>!!gfx&&!broken&&gfx.on(key);
const contactOn=()=>!!gfx&&!broken&&aoMode()==='contact';const fields=new Set();

function dataTexture(bytes,size){
 const t=new T.DataTexture(bytes,size,size,T.RGBAFormat);t.colorSpace=T.NoColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;
 t.magFilter=T.LinearFilter;t.minFilter=size>1?T.LinearMipmapLinearFilter:T.LinearFilter;t.generateMipmaps=size>1;t.anisotropy=size>1?4:1;t.needsUpdate=true;return t;
}
// Baking happens in a worker (about half a second of noise in all), so nothing hitches while the street or a
// district is being built. Without workers it runs here instead, one map per turn of the event loop. Until a
// map arrives its shaders read a 1x1 texture that means "flat, roughness unchanged".
function pump(){
 if(pumping)return;pumping=true;
 const step=()=>{const job=queue.shift();if(!job){pumping=false;report();return;}try{job();}catch(err){console.warn('Surface bake failed',err);}setTimeout(step,12);};
 setTimeout(step,0);
}
function workerFailed(err){
 console.warn('Surface worker unavailable, baking on the main thread',err?.message??err);workerOff=true;worker?.terminate();worker=null;
 for(const job of waiting.values())queue.push(()=>job.done({ms:0,...job.local()}));waiting.clear();pump();
}
// name '' bakes the macro variation texture. Resolves with {packed[,normal,rough,tile],ms}.
function bake(name,size){
 const local=()=>{const t0=performance.now(),out=name?bakeRecipe(name,size):{packed:bakeMacro(size)};return {...out,ms:performance.now()-t0};};
 return new Promise(done=>{
  if(!workerOff&&!worker){try{worker=new Worker('/gfx-noise-worker.js',{type:'module'});worker.onmessage=({data})=>{const job=waiting.get(data.id);waiting.delete(data.id);job?.done(data);};worker.onerror=workerFailed;}catch(err){workerOff=true;}}
  if(worker){const id=++jobId;waiting.set(id,{done,local});worker.postMessage({id,name,size});}
  else{queue.push(()=>done(local()));pump();}
 });
}
function recipe(name){
 let e=recipes.get(name);if(e)return e;
 if(!RECIPES[name])throw Error('Unknown surface recipe: '+name);
 neutral??=dataTexture(new Uint8Array([128,128,128,128]),1);
 e={name,uniform:{value:neutral},baked:null,packed:null,normal:null,rough:null,ready:null};
 e.ready=bake(name,SIZE).then(out=>{e.baked=out;e.packed=dataTexture(out.packed,SIZE);e.uniform.value=e.packed;stat.ms+=out.ms;stat.baked++;report();return e;});
 recipes.set(name,e);return e;
}
function macroUniform(){
 if(macro)return macro;
 neutral??=dataTexture(new Uint8Array([128,128,128,128]),1);
 macro={uniform:{value:neutral},texture:null};
 bake('',MACRO_SIZE).then(out=>{macro.texture=dataTexture(out.packed,MACRO_SIZE);macro.uniform.value=macro.texture;stat.macroMs=out.ms;report();});
 return macro;
}
// Ready-made textures for callers that set material maps themselves.
export async function surfaceTextures(name){
 const e=await recipe(name).ready;e.normal??=dataTexture(e.baked.normal,SIZE);e.rough??=dataTexture(e.baked.rough,SIZE);
 return {normalMap:e.normal,roughnessMap:e.rough,packed:e.packed,tile:e.baked.tile};
}

function report(){
 if(!gfx||reportQueued)return;reportQueued=true;
 queueMicrotask(()=>{reportQueued=false;
  let detail=0,varied=0,shaded=0;for(const m of patched){const c=slots.get(m);if(c.detail)detail++;if(c.macro)varied++;if(c.contact)shaded++;}
  if(aoMode()==='contact')gfx.report('ao',{size:undefined,radius:undefined,floor:undefined,intensity:undefined,blurTaps:undefined,maxDistance:undefined,msaa:undefined,materials:shaded,fields:[...fields].filter(f=>f.texture).length,fieldMs:Math.round(stat.fieldMs),wall:AO.contact.wall,ground:AO.contact.ground});
  const why=broken?{why:broken}:{};
  gfx.report('maps',{ready:live('maps'),textures:stat.baked,materials:detail+mapped.size,ms:Math.round(stat.ms),worker:!!worker,pending:waiting.size+queue.length,...why});
  gfx.report('noise',{ready:live('noise'),materials:varied,ms:Math.round(stat.macroMs),...why});
 });
}
function refresh(){
 for(const m of patched)m.needsUpdate=true;
 for(const item of mapped)sync(item);
 // Feature off: let go of the GPU copies. The bytes stay, so switching back on needs no second bake.
 if(!live('maps'))for(const e of recipes.values())for(const k of ['packed','normal','rough'])e[k]?.dispose();
 if(!live('noise'))macro?.texture?.dispose();
 // A shader that is already compiled is not patched again, so a map it reads has to be brought back here.
 for(const f of fields){if(!contactOn())f.release();else if(f.used)f.ensure();}
 report();
}

// drive.js calls this once. Without it every function here is a no-op, which is what the baseline profile wants.
export function configureSurfaces({gfx:switchboard,renderer}){
 gfx=switchboard;gfx.onLevel(refresh);onAoMode(refresh);
 // A patched shader that fails to compile must not leave surfaces undrawn: switch both features off and recompile plain.
 renderer.debug.onShaderError=(gl,program,vs,fs)=>{
  const ours=/gfxDetail|gfxMacro|gfxC\b/.test(gl.getShaderSource(fs)||'');
  console.error('Shader failed to compile',gl.getProgramInfoLog(program),gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs));
  if(ours&&!broken){broken='shader failed to compile';refresh();}
 };
 report();
}

// ---- Shader patch ----
const VERT_WORLD=`
{vec4 gW=vec4(transformed,1.);
#ifdef USE_BATCHING
gW=batchingMatrix*gW;
#endif
#ifdef USE_INSTANCING
gW=instanceMatrix*gW;
#endif
vGfxW=(modelMatrix*gW).xyz;}`;
// Object space, for things that move: the pattern must ride with the body. Instance scale is folded in so a
// stretched unit box still gets square texels.
const VERT_LOCAL=`
{vec3 gS=vec3(1.);mat3 gM=mat3(modelViewMatrix);
#ifdef USE_INSTANCING
gS=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));gM=gM*mat3(instanceMatrix);
#endif
vGfxL=position*gS;vGfxN=normal/gS;vGfxM=mat3(normalize(gM[0]),normalize(gM[1]),normalize(gM[2]));}`;
// Triplanar detail: three samples blended by the surface direction. R,G = tangent normal, B = roughness x2.
// Normals are combined with the "whiteout" blend, then taken back to view space.
function detailFragment(local,normalOn,roughOn){
 return `
{vec3 gP=${local?'vGfxL':'vGfxW'}*gfxD.x;
${local?`vec3 gN=dot(vGfxN,vGfxN)>1e-8?normalize(vGfxN):vec3(0.,1.,0.);
#ifdef DOUBLE_SIDED
gN*=faceDirection;
#endif`:'vec3 gN=inverseTransformDirection(normal,viewMatrix);'}
vec3 gB=abs(gN);gB*=gB;gB*=gB;gB/=gB.x+gB.y+gB.z;
vec4 gX=texture2D(gfxDetail,gP.zy),gY=texture2D(gfxDetail,gP.xz),gZ=texture2D(gfxDetail,gP.xy);
${roughOn?'roughnessFactor=clamp(roughnessFactor*mix(1.,2.*dot(vec3(gX.b,gY.b,gZ.b),gB),gfxD.z),.04,1.);':''}
${normalOn?`vec2 gTx=(gX.rg*2.-1.)*gfxD.y,gTy=(gY.rg*2.-1.)*gfxD.y,gTz=(gZ.rg*2.-1.)*gfxD.y;
vec3 gR=normalize(vec3(gTx+gN.zy,gN.x).zyx*gB.x+vec3(gTy+gN.xz,gN.y).xzy*gB.y+vec3(gTz+gN.xy,gN.z)*gB.z);
normal=normalize(${local?'vGfxM*gR':'(viewMatrix*vec4(gR,0.)).xyz'});`:''}}`;
}
// Two samples of the macro texture at unrelated scales and skews, so no wall direction lines up with either
// and the texture's own repeat never shows. gfxV = 1/scale1, 1/scale2, tone, damp. gfxH = grime, grime height,
// bleach, ground level (world) or metres per UV unit (uv). gfxS (walls with age) = rain streaks, lost render.
function macroFragment(kind,height,roughOn,aged=false){
 const y=height==='uv'?`
#ifdef USE_MAP
float gY=vMapUv.y*gfxH.w;
#else
float gY=gfxH.y*1.5;
#endif`:'float gY=vGfxW.y-gfxH.w;';
 return `
{vec3 gQ=vGfxW;
vec4 gA=texture2D(gfxMacro,(gQ.xz+gQ.y*vec2(.37,.61))*gfxV.x),gC=texture2D(gfxMacro,(vec2(gQ.z,-gQ.x)+gQ.y*vec2(-.53,.29))*gfxV.y);
float gTone=gA.r+gC.g-1.,gDamp=smoothstep(.56,.8,gA.b*.65+gC.b*.35)*gfxV.w;
diffuseColor.rgb*=(1.+gTone*gfxV.z)*(1.-gDamp*.3);
${roughOn?'roughnessFactor=clamp(roughnessFactor*(1.-gDamp*.45)+gTone*gfxV.z*.35,.04,1.);':''}
${kind==='wall'?`${y}
float gGrime=(1.-smoothstep(0.,gfxH.y,gY))*(.45+1.1*gC.a)*gfxH.x;
diffuseColor.rgb*=mix(vec3(1.),vec3(.66,.61,.55),clamp(gGrime,0.,1.));
float gBleach=smoothstep(gfxH.y*2.,gfxH.y*5.,gY)*(.4+1.2*gA.g)*gfxH.z;
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.59,.11)))*1.06,clamp(gBleach,0.,1.));${aged?`
// Age. Rain runs: the same texture read tall and narrow, so soot hangs in streaks, thicker where the wall holds
// damp. Lost render: the paint gone in blots low down and in the damp, down to grey cement.
float gU=gQ.x*.83+gQ.z*.56,gRun=texture2D(gfxMacro,vec2(gU*.61,gQ.y*.043)).a*.55+texture2D(gfxMacro,vec2(gU*1.73+.4,gQ.y*.071+.3)).r*.45;
float gStreak=smoothstep(.5,.78,gRun+(gA.g-.5)*.3)*gfxS.x*(.55+.45*smoothstep(gfxH.y,gfxH.y*3.,gY));
diffuseColor.rgb*=mix(vec3(1.),vec3(.6,.575,.54),gStreak);
float gLost=smoothstep(.66,.74,gC.r*.5+gA.a*.3+gDamp*.25+(1.-smoothstep(0.,gfxH.y*2.,gY))*.16)*gfxS.y;
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.32,.3)*(.75+.5*gC.a),gLost);
${roughOn?'roughnessFactor=clamp(roughnessFactor+gStreak*.08+gLost*.1,.04,1.);':''}`:''}`:''}}`;
}
// Contact shade, applied as Three applies an aoMap: fully to ambient light, partly to direct light (with no
// shadow map at night or on cheap levels, direct light would otherwise wash the crease out).
// gfxC = strength, 1/reach, ground level or metres per V, ceiling level.
function contactFragment(c){
 const wall=c.kind==='wall',h=c.height==='uv'?`
#ifdef USE_MAP
float gH=vMapUv.y*gfxC.z;
#else
float gH=9.;
#endif`:'float gH=vGfxW.y-gfxC.z;';
 return `
{float gAo=1.;
${wall?`${h}
gAo-=gfxC.x*exp(-max(gH,0.)*gfxC.y);${c.height==='world'&&c.top!==null?'gAo-=gfxC.x*.75*exp(-max(gfxC.w-vGfxW.y,0.)*gfxC.y);':''}`:''}
${c.field?'gAo-=gfxC.x*texture2D(gfxField,(vGfxW.xz-gfxF.xy)*gfxF.zw).r;':''}
${c.rect?'{float gE=min(min(vGfxW.x-gfxR.x,gfxR.z-vGfxW.x),min(vGfxW.z-gfxR.y,gfxR.w-vGfxW.z)),gT=clamp(1.-gE*gfxC.y,0.,1.);gAo-=gfxC.x*gT*gT;}':''}
gAo=clamp(gAo,0.,1.);float gDirect=mix(1.,gAo,.6);
reflectedLight.indirectDiffuse*=gAo;reflectedLight.indirectSpecular*=gAo;reflectedLight.directDiffuse*=gDirect;reflectedLight.directSpecular*=gDirect;}`;
}
const aged=v=>v.kind==='wall'&&(v.streak>0||v.flake>0);
function patch(sh,cfg){
 // Three keeps one uniform set per material but a program per variant, and only rebuilds the set on a first
 // compile. Every variant therefore carries every uniform this material has ever been given.
 Object.assign(sh.uniforms,cfg.uniforms);
 let d=cfg.detail&&live('maps')?cfg.detail:null,v=cfg.macro&&live('noise')?cfg.macro:null,c=cfg.contact&&contactOn()?cfg.contact:null;
 let vs=sh.vertexShader,fs=sh.fragmentShader;
 if(!vs.includes('#include <project_vertex>'))return;
 if(!fs.includes('#include <normal_fragment_maps>'))d=v=null;
 if(!fs.includes('#include <aomap_fragment>'))c=null;
 if(!d&&!v&&!c)return;
 const local=!!d&&d.space==='local',world=!!v||(!!d&&!local)||(!!c&&(c.height==='world'||!!c.field||!!c.rect)),roughOn=fs.includes('#include <roughnessmap_fragment>');
 const vary=(world?'varying vec3 vGfxW;\n':'')+(local?'varying vec3 vGfxL;varying vec3 vGfxN;varying mat3 vGfxM;\n':'');
 sh.vertexShader=vs.replace('#include <common>','#include <common>\n'+vary).replace('#include <project_vertex>','#include <project_vertex>'+(world?VERT_WORLD:'')+(local?VERT_LOCAL:''));
 sh.fragmentShader=fs.replace('#include <common>','#include <common>\n'+vary+(d?'uniform sampler2D gfxDetail;uniform vec3 gfxD;\n':'')+(v?'uniform sampler2D gfxMacro;uniform vec4 gfxV;uniform vec4 gfxH;'+(aged(v)?'uniform vec2 gfxS;':'')+'\n':'')+(c?'uniform vec4 gfxC;'+(c.field?'uniform sampler2D gfxField;uniform vec4 gfxF;':'')+(c.rect?'uniform vec4 gfxR;':'')+'\n':''))
  .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>'+(d?detailFragment(local,d.normal>0,roughOn&&d.rough>0):'')+(v?macroFragment(v.kind,v.height,roughOn,aged(v)):''))
  .replace('#include <aomap_fragment>','#include <aomap_fragment>'+(c?contactFragment(c):''));
 const own=cfg.uniforms;
 if(d){own.gfxDetail=recipe(d.name).uniform;own.gfxD={value:new T.Vector3(1/d.tile,d.normal,d.rough)};}
 if(v){own.gfxMacro=macroUniform().uniform;own.gfxV={value:new T.Vector4(1/v.scale,1/v.scale2,v.tone,v.damp)};own.gfxH={value:new T.Vector4(v.grime,v.grimeHeight,v.bleach,v.base)};if(aged(v))own.gfxS={value:new T.Vector2(v.streak,v.flake)};}
 if(c){own.gfxC={value:new T.Vector4(c.strength,1/c.reach,c.base,c.top??0)};
  if(c.field){c.field.used=true;c.field.ensure();own.gfxField=c.field.uniform;own.gfxF={value:c.field.rect};}
  if(c.rect)own.gfxR={value:new T.Vector4(...c.rect)};}
 Object.assign(sh.uniforms,own);
}
// Programs are shared by structure only; scales and strengths are uniforms.
function keyFor(cfg){
 const d=cfg.detail&&live('maps')?cfg.detail:null,v=cfg.macro&&live('noise')?cfg.macro:null,c=cfg.contact&&contactOn()?cfg.contact:null;
 return 'gfx'+(d?':d'+d.space[0]+(d.normal>0?'n':'')+(d.rough>0?'r':''):'')+(v?':v'+v.kind[0]+v.height[0]+(aged(v)?'a':''):'')+(c?':c'+c.kind[0]+c.height[0]+(c.top!==null?'t':'')+(c.field?'f':'')+(c.rect?'r':''):'');
}
function slot(material){
 let cfg=slots.get(material);if(cfg)return cfg;
 cfg={material,detail:null,macro:null,contact:null,uniforms:{}};slots.set(material,cfg);
 // Keep whatever patch the material already had, and its place in the program cache.
 const before=material.onBeforeCompile,ownKey=material.customProgramCacheKey!==T.Material.prototype.customProgramCacheKey?material.customProgramCacheKey:null,beforeKey=before.toString();
 material.onBeforeCompile=function(sh,renderer){before.call(this,sh,renderer);try{patch(sh,cfg);}catch(err){console.warn('Surface patch skipped',err);}};
 material.customProgramCacheKey=function(){return (ownKey?ownKey.call(this):beforeKey)+'|'+keyFor(cfg);};
 patched.add(material);material.addEventListener('dispose',()=>{patched.delete(material);report();});
 return cfg;
}

// Fine surface detail. space 'local' for anything that moves; tile is metres (or object units) per repeat;
// normal and rough scale the two effects, 0 leaves that one to the material's own map.
export function dress(material,name,{space='world',tile=RECIPES[name]?.tile,normal=1,rough=1}={}){
 if(!gfx||!material?.isMaterial||!RECIPES[name])return material;
 slot(material).detail={name,space,tile,normal,rough};material.needsUpdate=true;report();return material;
}
// Large-scale variation. kind 'ground' (tone + damp patches) or 'wall' (adds grime low down and bleaching
// higher up; height:'uv' measures that from the facade's own V coordinate, base metres per V unit).
// streak and flake age a wall whose photograph is clean: soot runs down it, and render lost in blots.
export function vary(material,{kind='ground',scale=23,scale2=5.3,tone=.12,damp=.5,grime=.6,grimeHeight=1.3,bleach=.18,height='world',base=0,streak=0,flake=0}={}){
 if(!gfx||!material?.isMaterial)return material;
 slot(material).macro={kind,scale,scale2,tone,damp,grime,grimeHeight,bleach,height,base,streak,flake};material.needsUpdate=true;report();return material;
}

// Contact shade (see contactFragment). kind 'wall': darker towards the foot, measured like vary()'s grime, and
// towards `top` (a ceiling, world height only). kind 'ground': darker where `field` says something stands,
// or towards the edges of `rect` = [minX,minZ,maxX,maxZ] for a room's floor.
export function shade(material,{kind='wall',height='world',base=0,top=null,field=null,rect=null,
  strength=kind==='wall'?AO.contact.wall:AO.contact.ground,reach=kind==='wall'?AO.contact.wallReach:AO.contact.groundReach}={}){
 if(!gfx||!material?.isMaterial)return material;
 slot(material).contact={kind,height,base,top,field,rect,strength,reach};material.needsUpdate=true;report();return material;
}
// A top-down map of what stands on the ground, as a texture: 1 at a wall's foot fading to 0 `reach` metres out.
// rect = {minX,minZ,maxX,maxZ}; polys = footprints as [[x,z],…], or a function returning them. Baked the first time a shader needs it
// (about 20 ms), let go of when contact shade is switched off, and gone for good after dispose().
export function groundField(rect,polys,{size=1024,reach=AO.contact.groundReach}={}){
 const span=Math.max(rect.maxX-rect.minX,rect.maxZ-rect.minZ),w=Math.max(8,Math.round(size*(rect.maxX-rect.minX)/span)),h=Math.max(8,Math.round(size*(rect.maxZ-rect.minZ)/span));
 const f={rect:new T.Vector4(rect.minX,rect.minZ,1/(rect.maxX-rect.minX),1/(rect.maxZ-rect.minZ)),uniform:{value:null},texture:null,gone:false,used:false,
  ensure(){
   if(f.texture||f.gone)return;const t0=performance.now();
   const bytes=occlusionField(footprintMask(typeof polys==='function'?polys():polys,rect,w,h),w,h,reach*w/(rect.maxX-rect.minX));
   // Sampling clamps to the edge, so the rim must read "nothing here".
   for(let x=0;x<w;x++)bytes[x]=bytes[(h-1)*w+x]=0;for(let y=0;y<h;y++)bytes[y*w]=bytes[y*w+w-1]=0;
   const t=new T.DataTexture(bytes,w,h,T.RedFormat);t.colorSpace=T.NoColorSpace;t.magFilter=t.minFilter=T.LinearFilter;t.needsUpdate=true;
   f.texture=f.uniform.value=t;stat.fieldMs+=performance.now()-t0;report();
  },
  release(){f.texture?.dispose();f.texture=f.uniform.value=null;},
  dispose(){f.release();f.gone=true;fields.delete(f);},
 };
 fields.add(f);return f;
}

// Plain texture maps, for flat meshes whose UVs already run in metres. Only fills the slots that are empty.
function drop(item){
 const m=item.material;let changed=false;
 for(const k of ['normalMap','roughnessMap']){const t=item.mine[k];if(!t)continue;if(m[k]===t){m[k]=null;changed=true;}t.dispose();}
 if(item.mine.scale)m.normalScale.copy(item.mine.scale);
 item.mine={};if(changed)m.needsUpdate=true;
}
function sync(item){
 if(!live('maps')){drop(item);return;}
 if(item.mine.done)return;
 surfaceTextures(item.name).then(set=>{
  if(!mapped.has(item)||!live('maps')||item.mine.done)return;
  const m=item.material,own=k=>{const t=set[k].clone();t.repeat.set(...item.repeat);t.needsUpdate=true;m[k]=item.mine[k]=t;};
  if(!m.normalMap){own('normalMap');item.mine.scale=m.normalScale.clone();m.normalScale.setScalar(item.normalScale);}
  if(!m.roughnessMap&&'roughness' in m)own('roughnessMap');
  item.mine.done=true;m.needsUpdate=true;
 });
}
export function applyMaps(material,name,{repeat=[1,1],normalScale=1}={}){
 if(!gfx||!material?.isMaterial||!RECIPES[name])return material;
 const item={material,name,repeat,normalScale,mine:{}};mapped.add(item);
 material.addEventListener('dispose',()=>{drop(item);mapped.delete(item);report();});
 sync(item);report();return material;
}
