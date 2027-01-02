// Light that goes into a surface and comes out somewhere else: skin, leaves and thin cloth ('sss').
// A material patch for the forward renderer, no extra pass. Each light's own shading is kept and three things
// are added to it:
//   wrap      light creeps past the terminator, further for the colours the profile lets travel (red, in skin);
//   through   back-light comes out of thin parts: a broad term facing away from the light plus a tight lobe when
//             the eye looks towards the light through the surface (after Barré-Brisebois and Bouchard);
//   sheen     a faint grazing-angle lift, the fuzz on skin and cloth.
// Everything is multiplied by the material's own albedo (texture x colour), so dark skin scatters dark and a
// tinted skin keeps its tint; nothing is emissive.
// Thickness: skin has no baked maps, so it is measured once per geometry by casting a ray inwards from every
// vertex to where it leaves the mesh (a few thousand vertices; milliseconds, done in slices). That gives real
// ears, fingers and nostrils, which curvature from screen-space derivatives cannot tell from a cheekbone, and it
// costs one vertex attribute. Leaves and cloth use one thickness for the whole material.
// Shadows: the far side of a thin thing lies in its own shadow, which would cancel all of this. The sun's shadow
// is therefore looked up a second time from a point lifted towards the sun by about the thing's own thickness:
// an ear or an awning clears itself, a wall still shades it.
// Pure parts (profileFor, bakeThinness, liftShadow) need no Three.js; createScatter(T,…) is handed it.

// wrap: how far past the terminator. shift: how far each colour travels (tints wrap and what comes through).
// back/lobe/power/distort: the two through terms. absorb: what depth does to each colour. thin: 0 solid … 1 a
// sheet (scales the baked value where baked). lift: metres towards the sun for the second shadow lookup.
export const PROFILES=Object.freeze({
 skin:   {wrap:.3,shift:[1,.42,.26],back:.3,lobe:1.3,power:5,distort:.35,absorb:[1,2.4,3.8],ambient:.18,sheen:.05,thin:1,lift:.1,baked:true},
 foliage:{wrap:.7,shift:[.78,1,.34],back:.4,lobe:.6,power:3,distort:.5,absorb:[1,1,1],ambient:.3,sheen:0,thin:.55,lift:3,baked:false},
 cloth:  {wrap:.25,shift:[1,1,1],back:.5,lobe:.45,power:4,distort:.3,absorb:[1,1,1],ambient:.22,sheen:.06,thin:.6,lift:.5,baked:false},
});
const SKIN=/^(body|head|face|hands?|skin([_\-. ].*)?)$/i,GARMENT=/^(top|trousers|outfit|shoes|hair)/i;
const FOLIAGE=/(^|[^a-z])(trees?|lea(f|ves)|foliage|flora|canopy|bush|hedge)([^a-z]|$)/i,CLOTH=/(^|[^a-z])(awning|prayer-?flags?|flags?|banner|tarp|parasol|lantern)([^a-z]|$)/i;
// Which profile a mesh gets, from its own name and its material's. Skin only on rigged characters (their
// meshes are 'Body', 'Skin_tee', 'Skin_shirt', …); clothes and hair are left alone.
export function profileFor(meshName='',materialName='',skinned=false){
 const mesh=String(meshName??''),mat=String(materialName??'');
 if(skinned)return !GARMENT.test(mesh)&&SKIN.test(mesh)?'skin':null;
 for(const name of [mat,mesh]){if(FOLIAGE.test(name))return 'foliage';if(CLOTH.test(name))return 'cloth';}
 return null;
}

// Thinness per vertex, 0 (solid) … 255 (a sheet): exp(-thickness/falloff), thickness being the distance from the
// vertex, going straight in, to where the ray leaves the mesh. Only exits count, so an eyeball behind a lid or
// teeth behind a lip do not read as a thin wall. scale = metres per unit of `position`.
export function bakeThinness(position,normal,index,{scale=1,reach=.1,falloff=.012,from=0,to=position.length/3,out=null,tris=null}={}){
 const count=position.length/3,n=index?index.length/3:count/3,ix=i=>index?index[i]:i;
 if(!tris){
  tris=new Float32Array(n*13);
  for(let t=0;t<n;t++){
   const a=ix(3*t)*3,b=ix(3*t+1)*3,c=ix(3*t+2)*3,o=t*13;
   const ax=position[a],ay=position[a+1],az=position[a+2],e1x=position[b]-ax,e1y=position[b+1]-ay,e1z=position[b+2]-az,e2x=position[c]-ax,e2y=position[c+1]-ay,e2z=position[c+2]-az;
   const cx=ax+(e1x+e2x)/3,cy=ay+(e1y+e2y)/3,cz=az+(e1z+e2z)/3;
   tris.set([ax,ay,az,e1x,e1y,e1z,e2x,e2y,e2z,cx,cy,cz,Math.sqrt(Math.max(e1x*e1x+e1y*e1y+e1z*e1z,e2x*e2x+e2y*e2y+e2z*e2z))],o);
  }
 }
 out??=new Uint8Array(count);
 const far=reach/scale,skip=.0005/scale;
 for(let v=from;v<to;v++){
  let dx=-normal[3*v],dy=-normal[3*v+1],dz=-normal[3*v+2];const len=Math.hypot(dx,dy,dz);
  if(!(len>1e-6)){out[v]=0;continue;}
  dx/=len;dy/=len;dz/=len;
  const ox=position[3*v]+dx*skip,oy=position[3*v+1]+dy*skip,oz=position[3*v+2]+dz*skip;let best=Infinity;
  for(let o=0;o<tris.length;o+=13){
   const rx=tris[o+9]-ox,ry=tris[o+10]-oy,rz=tris[o+11]-oz,lim=Math.min(best,far)+tris[o+12];
   if(rx*rx+ry*ry+rz*rz>lim*lim)continue;
   const e1x=tris[o+3],e1y=tris[o+4],e1z=tris[o+5],e2x=tris[o+6],e2y=tris[o+7],e2z=tris[o+8];
   // Leaving, not entering: the triangle's own normal points the way the ray goes.
   if((e1y*e2z-e1z*e2y)*dx+(e1z*e2x-e1x*e2z)*dy+(e1x*e2y-e1y*e2x)*dz<=0)continue;
   const px=dy*e2z-dz*e2y,py=dz*e2x-dx*e2z,pz=dx*e2y-dy*e2x,det=e1x*px+e1y*py+e1z*pz;
   if(Math.abs(det)<1e-14)continue;
   const inv=1/det,tx=ox-tris[o],ty=oy-tris[o+1],tz=oz-tris[o+2],u=(tx*px+ty*py+tz*pz)*inv;
   if(u<0||u>1)continue;
   const qx=ty*e1z-tz*e1y,qy=tz*e1x-tx*e1z,qz=tx*e1y-ty*e1x,w=(dx*qx+dy*qy+dz*qz)*inv;
   if(w<0||u+w>1)continue;
   const t=(e2x*qx+e2y*qy+e2z*qz)*inv;
   if(t>0&&t<best)best=t;
  }
  out[v]=best<far?Math.round(255*Math.exp(-(best+skip)*scale/falloff)):0;
 }
 return {out,tris};
}
// One pass of averaging along triangle edges: a low-poly ear otherwise shows its vertices.
export function smoothThinness(values,index){
 const sum=new Float32Array(values.length),num=new Uint16Array(values.length),n=index?index.length:values.length,ix=i=>index?index[i]:i;
 for(let t=0;t<n;t+=3){const a=ix(t),b=ix(t+1),c=ix(t+2);sum[a]+=values[b]+values[c];sum[b]+=values[a]+values[c];sum[c]+=values[a]+values[b];num[a]+=2;num[b]+=2;num[c]+=2;}
 const out=new Uint8Array(values.length);
 for(let i=0;i<values.length;i++)out[i]=num[i]?Math.round(.5*values[i]+.5*sum[i]/num[i]):values[i];
 return out;
}

// Rewrites Three's light loop so that, for directional lights with a shadow, the light's colour is also kept
// with the shadow looked up from the lifted point (gfxSssThru). Returns null when the loop no longer reads as
// expected; the patch then uses the ordinary shadowed colour, which only loses the glow where shadows are on.
const SHADOW_LINE=/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getShadow\( directionalShadowMap\[ i \],[^;]*?)vDirectionalShadowCoord\[ i \] \) : 1\.0;/;
export function liftShadow(chunk){
 if(typeof chunk!=='string'||!SHADOW_LINE.test(chunk))return null;
 return chunk.replace(SHADOW_LINE,(line,call)=>`gfxSssThru = directLight.color * ( ( directLight.visible && receiveShadow ) ? ${call}gfxSssLift( vDirectionalShadowCoord[ i ] ) ) : 1.0 );\n\t\t${line}`);
}

// The same for the cascaded sun (SunLight, gfx-shadows.js). Its sampler works from the world position, so the
// lifted lookup moves that position towards the sun for the length of one call (gfxSssSunOff, see liftSunPars).
const SUN_LINE=/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getSunShadow\( sunShadowMap\[ i \], sunLightShadow, UNROLLED_LOOP_INDEX \)) : 1\.0;/;
export function liftSunShadow(chunk){
 if(typeof chunk!=='string'||!SUN_LINE.test(chunk))return null;
 return chunk.replace(SUN_LINE,(line,call)=>`gfxSssSunOff = inverseTransformDirection( directLight.direction, viewMatrix ) * gfxSssLiftM;\n\t\tgfxSssThru = directLight.color * ( ( directLight.visible && receiveShadow ) ? ${call} : 1.0 );\n\t\tgfxSssSunOff = vec3( 0.0 );\n\t\t${line}`);
}
// The shadow declarations with every read of the sun shadow's world position shifted by gfxSssSunOff. Null when
// the chunk has no such read (then the cascaded sun gets no lift).
export function liftSunPars(chunk){
 if(typeof chunk!=='string'||!chunk.includes('vSunShadowWorldPosition.xyz'))return null;
 return chunk.replaceAll('vSunShadowWorldPosition.xyz','( vSunShadowWorldPosition.xyz + gfxSssSunOff )');
}

const LIT=[['lights_physical_pars_fragment','RE_Direct_Physical','PhysicalMaterial','material.diffuseContribution'],['lights_lambert_pars_fragment','RE_Direct_Lambert','LambertMaterial','material.diffuseColor'],['lights_phong_pars_fragment','RE_Direct_BlinnPhong','BlinnPhongMaterial','material.diffuseColor']];
function fragmentPars(base,struct,albedo,baked,split){
 const thin=baked?'vGfxThin*gfxSssB.w':'gfxSssB.w';
 return `
uniform vec4 gfxSssA;uniform vec4 gfxSssB;uniform vec3 gfxSssShift;uniform vec3 gfxSssAbsorb;uniform float gfxSssLiftZ;uniform float gfxSssLiftM;${split?'uniform float gfxSssSplit;':''}
${baked?'varying float vGfxThin;':''}
vec3 gfxSssThru=vec3(-1.),gfxSssSunOff=vec3(0.);
vec4 gfxSssLift(vec4 c){
#ifdef USE_REVERSED_DEPTH_BUFFER
c.z+=gfxSssLiftZ*c.w;
#else
c.z-=gfxSssLiftZ*c.w;
#endif
return c;}
vec3 gfxSssPass(){return pow(vec3(clamp(${thin},0.,1.)),gfxSssAbsorb)*gfxSssShift;}
void RE_Direct_Sss(const in IncidentLight directLight,const in vec3 geometryPosition,const in vec3 geometryNormal,const in vec3 geometryViewDir,const in vec3 geometryClearcoatNormal,const in ${struct} material,inout ReflectedLight reflectedLight){
${base}(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
vec3 gL=gfxSssThru.x<0.?directLight.color:gfxSssThru;gfxSssThru=vec3(-1.);
${split?'if(gl_FragCoord.x>gfxSssSplit)return;':''}
float gNl=dot(geometryNormal,directLight.direction),gLit=max(gNl,0.);
vec3 gW=gfxSssA.x*gfxSssShift,gWrap=max(clamp((gNl+gW)/(1.+gW),0.,1.)-gLit,0.)*(1.-gLit);
float gLobe=pow(saturate(dot(geometryViewDir,-normalize(directLight.direction+geometryNormal*gfxSssB.x))),gfxSssA.w)*gfxSssA.z;
reflectedLight.directDiffuse+=gL*${albedo}*RECIPROCAL_PI*(gWrap+gfxSssPass()*(saturate(-gNl)*gfxSssA.y+gLobe));
reflectedLight.directSpecular+=gL*(gfxSssB.z*RECIPROCAL_PI*pow(1.-saturate(dot(geometryNormal,geometryViewDir)),4.)*saturate(gNl*.5+.5));
}
#undef RE_Direct
#define RE_Direct RE_Direct_Sss
`;
}

// probe (for checks, from ?gfxsss=): 'show' draws what comes through instead of the lit surface; 'split' applies
// the effect to the left half of the picture only; 'toggle' lets a check switch it off and on in one session by
// sending window a 'gfxsss' event with detail 'off' or 'on'.
export function createScatter(T,{gfx,scene,sunlight=null,renderer=null,probe='',every=20}={}){
 const show=probe==='show',split=probe==='split',splitAt={value:0},size=split?new T.Vector2():null;let muted=false;
 const slots=new WeakMap(),patched=new Set(),seen=new WeakMap(),baked=new WeakSet(),jobs=[],lifted=new Map();
 const stat={bakeMs:0,geometries:0,scanMs:0,lift:false,sunLift:false};let broken='',frameNo=0,baking=false,reportQueued=false,wasLive=false;
 const live=()=>!broken&&!muted&&gfx.on('sss');
 // One set of uniforms per profile, shared by every material that has it.
 const uniforms={};
 for(const [name,p] of Object.entries(PROFILES))uniforms[name]={gfxSssA:{value:new T.Vector4(p.wrap,p.back,p.lobe,p.power)},gfxSssB:{value:new T.Vector4(p.distort,p.ambient,p.sheen,p.thin)},gfxSssShift:{value:new T.Vector3(...p.shift)},gfxSssAbsorb:{value:new T.Vector3(...p.absorb)},gfxSssLiftZ:{value:0},gfxSssLiftM:{value:p.lift},...(split?{gfxSssSplit:splitAt}:{})};
 function report(){
  if(reportQueued)return;reportQueued=true;
  queueMicrotask(()=>{reportQueued=false;const n={skin:0,foliage:0,cloth:0};for(const m of patched)n[slots.get(m).profile]++;
   gfx.report('sss',{ready:live(),...n,thickness:stat.geometries,bakeMs:Math.round(stat.bakeMs),scanMs:+stat.scanMs.toFixed(2),shadowLift:stat.lift,cascadeLift:stat.sunLift,...(broken?{why:broken}:{})});});
 }
 function patch(sh,cfg){
  // Every variant carries the uniforms (see gfx-surface.js: Three builds the set once per material).
  Object.assign(sh.uniforms,uniforms[cfg.profile]);
  if(!live())return;
  const fs=sh.fragmentShader,vs=sh.vertexShader,lit=LIT.find(l=>fs.includes('#include <'+l[0]+'>')),p=PROFILES[cfg.profile];
  if(!lit||!fs.includes('#include <lights_fragment_begin>')||!fs.includes('#include <lights_fragment_end>')||(p.baked&&!vs.includes('#include <project_vertex>')))return;
  const chunk=T.ShaderChunk.lights_fragment_begin;if(!lifted.has(chunk))lifted.set(chunk,liftShadow(chunk));
  let loop=lifted.get(chunk);stat.lift=!!loop;
  // The cascaded sun: only when both its line in the loop and its sampler's declarations can be rewritten.
  const pars=T.ShaderChunk.shadowmap_pars_fragment,sunLoop=liftSunShadow(loop??chunk),sunPars=sunLoop&&fs.includes('#include <shadowmap_pars_fragment>')?liftSunPars(pars):null;
  stat.sunLift=!!sunPars;if(sunPars)loop=sunLoop;
  if(p.baked)sh.vertexShader=vs.replace('#include <common>','#include <common>\nattribute float gfxThin;varying float vGfxThin;').replace('#include <project_vertex>','#include <project_vertex>\nvGfxThin=gfxThin;');
  let out=fs.replace('#include <'+lit[0]+'>','#include <'+lit[0]+'>'+fragmentPars(lit[1],lit[2],lit[3],p.baked,split))
   .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
#if defined( RE_IndirectDiffuse )
${split?'if(gl_FragCoord.x<=gfxSssSplit)':''}reflectedLight.indirectDiffuse+=irradiance*${lit[3]}*RECIPROCAL_PI*gfxSssPass()*gfxSssB.y;
#endif
`);
  if(loop)out=out.replace('#include <lights_fragment_begin>',loop);
  if(sunPars)out=out.replace('#include <shadowmap_pars_fragment>',sunPars);
  if(show&&out.includes('#include <opaque_fragment>'))out=out.replace('#include <opaque_fragment>','outgoingLight=gfxSssPass();\n#include <opaque_fragment>');
  sh.fragmentShader=out;
 }
 // Chain, never overwrite: whatever patch the material already has runs first and keeps its cache key.
 function scatter(material,profile){
  if(!material?.isMaterial||!PROFILES[profile]||!(material.isMeshStandardMaterial||material.isMeshLambertMaterial||material.isMeshPhongMaterial))return material;
  let cfg=slots.get(material);if(cfg){if(cfg.profile!==profile){cfg.profile=profile;material.needsUpdate=true;report();}return material;}
  cfg={profile};slots.set(material,cfg);
  const before=material.onBeforeCompile,ownKey=material.customProgramCacheKey!==T.Material.prototype.customProgramCacheKey?material.customProgramCacheKey:null,beforeKey=before.toString();
  material.onBeforeCompile=function(sh,r){before.call(this,sh,r);try{patch(sh,cfg);}catch(err){console.warn('Scatter patch skipped',err);}};
  material.customProgramCacheKey=function(){return (ownKey?ownKey.call(this):beforeKey)+(live()?'|sss:'+cfg.profile[0]+(PROFILES[cfg.profile].baked?'b':'')+(show?'!':split?'/':'')+(T.ShaderChunk.shadowmap_pars_fragment.includes('gfxSunShadow')?'c':''):'');};   // off: the key it had before, so no second copy of an unchanged shader is built
  patched.add(material);material.addEventListener('dispose',()=>{patched.delete(material);report();});
  material.needsUpdate=true;report();return material;
 }
 // Metres per unit of a skinned mesh's bind-pose geometry, from one bone: its world matrix, times its inverse
 // bind matrix, times the mesh's bind matrix, is what skinning does to a vertex.
 const m4=new T.Matrix4();
 function unitScale(mesh){
  const bone=mesh.skeleton?.bones[0];
  if(!bone)return Math.cbrt(Math.abs(mesh.matrixWorld.determinant()))||1;
  bone.updateWorldMatrix(true,false);
  const s=Math.cbrt(Math.abs(m4.multiplyMatrices(bone.matrixWorld,mesh.skeleton.boneInverses[0]).multiply(mesh.bindMatrix).determinant()));
  return s>1e-6&&isFinite(s)?s:1;
 }
 function pump(){
  if(baking)return;baking=true;
  const step=()=>{
   const job=jobs[0];if(!job||!live()){baking=false;return;}
   const t0=performance.now();
   try{
    const to=Math.min(job.count,job.from+160),r=bakeThinness(job.position,job.normal,job.index,{scale:job.scale,from:job.from,to,out:job.out,tris:job.tris});
    job.out=r.out;job.tris=r.tris;job.from=to;
    if(to>=job.count){jobs.shift();job.geometry.setAttribute('gfxThin',new T.BufferAttribute(smoothThinness(job.out,job.index),1,true));stat.geometries++;report();}
   }catch(err){console.warn('Thickness bake skipped',err);jobs.shift();}
   stat.bakeMs+=performance.now()-t0;setTimeout(step,4);
  };
  setTimeout(step,0);
 }
 const plain=a=>{const out=new Float32Array(a.count*3);for(let i=0;i<a.count;i++){out[3*i]=a.getX(i);out[3*i+1]=a.getY(i);out[3*i+2]=a.getZ(i);}return out;};
 function measure(mesh){
  const g=mesh.geometry;if(!g||baked.has(g))return;baked.add(g);
  const p=g.attributes.position,n=g.attributes.normal;if(!p||!n||g.attributes.gfxThin)return;
  jobs.push({geometry:g,position:plain(p),normal:plain(n),index:g.index?Array.from(g.index.array):null,scale:unitScale(mesh),count:p.count,from:0,out:null,tris:null});pump();
 }
 function adopt(o){
  if(!o.isMesh||seen.get(o)===o.material)return;seen.set(o,o.material);
  for(const m of Array.isArray(o.material)?o.material:[o.material]){
   const profile=m&&profileFor(o.name,m.name,!!o.isSkinnedMesh);if(!profile)continue;
   scatter(m,profile);if(PROFILES[profile].baked&&slots.has(m))measure(o);
  }
 }
 function refresh(){
  const on=live();if(on===wasLive)return;wasLive=on;
  for(const m of patched)m.needsUpdate=true;
  if(on){frameNo=0;if(jobs.length)pump();}
  report();
 }
 gfx.onLevel(refresh);
 if(probe==='toggle')globalThis.addEventListener?.('gfxsss',e=>{muted=e.detail==='off';refresh();});
 // A patched shader that will not compile must not leave a character undrawn: drop the feature, recompile plain.
 if(renderer){const earlier=renderer.debug.onShaderError;
  renderer.debug.onShaderError=(gl,program,vs,fs)=>{
   if(!broken&&/gfxSss/.test(gl.getShaderSource(fs)||'')){console.error('Scatter shader failed to compile',gl.getProgramInfoLog(program),gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs));broken='shader failed to compile';refresh();return;}
   earlier?.(gl,program,vs,fs);
  };}
 report();
 return {
  scatter,
  // Once a frame. Characters arrive late and swap materials (clothes, skin tint), so the scene is looked over
  // now and then for meshes not yet seen; nothing is touched while the feature is off.
  frame(){
   if(!live()){if(wasLive)refresh();return;}
   if(!wasLive)refresh();
   const cam=sunlight?.shadow?.camera,depth=cam?.isOrthographicCamera?1/Math.max(1e-3,cam.far-cam.near):0;
   for(const [name,p] of Object.entries(PROFILES))uniforms[name].gfxSssLiftZ.value=p.lift*depth;
   if(split)splitAt.value=renderer.getDrawingBufferSize(size).x/2;
   if(frameNo++%every)return;
   const t0=performance.now();scene.traverseVisible(adopt);stat.scanMs=performance.now()-t0;
  },
 };
}
