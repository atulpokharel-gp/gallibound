// A moving environment probe for vehicles ('probe' in gfx.js): a small cube map drawn from the player's car, one
// face a frame, so paint, glass and chrome reflect the buildings, lamps and sky the car is actually next to.
//   configureProbe({T,gfx,renderer})              once, from drive.js
//   renderProbe(scene,{position,hide,camera,hdr}) every frame, before the frame's own scene render; it draws a face
//                                                 only while a round is under way (see roundDue)
//   PROBE_HEAD, probeSample(...)                  GLSL the vehicle shaders in gfx-paint.js splice in
// Faces are drawn into a back buffer and swapped in when a round is complete, so the six never show the street
// at different moments; the shaders then ease from the round before to the new one over the time a round takes,
// so the reflection glides where it would otherwise step a few times a second. Roughness reads a higher mip of a plain mip chain. Three's prefilter (PMREMGenerator) was
// measured beside it on a 128 px cube: about 1.1 ms a round against 0.6 ms, and its output needs the CubeUV lookup
// in place of one textureLod; on lacquer and glass, which read the top mips, the two look alike. Away from the
// probe, or with the feature off, the shaders keep the sky reflection they had.
// No Three.js import: configureProbe is handed it, which keeps the schedule below testable in node.
export const PROBE={size:128,near:.3,far:100,height:1.05,radius:18,reach:60,jump:22,stride:1.5,restMs:1500,small:.6,budget:.8,maxEvery:4,
 many:32,around:60,keep:96,layer:3}; // instanced scenery of `many` copies or more: only the `keep` nearest within `around` metres are drawn into the faces

// ---- Pure ----
// Which face to draw next: the four walls, then the sky and the road. step counts faces drawn since the probe
// started. Returns {face, last}: face is the cube face index (+x,-x,+y,-y,+z,-z), last marks the end of a round.
const ROUND=[0,1,4,5,2,3];
export function faceAt(step){const k=((step%6)+6)%6;return {face:ROUND[k],last:k===5};}
// Frames from one face to the next, for a face that takes `faceMs` to draw.
export function cadence(faceMs,base=1){return Math.max(base,Math.min(PROBE.maxEvery,Math.ceil(faceMs/PROBE.budget)));}
// Is a new round due? One starts when the vehicle has moved `stride` metres since the last began, or, standing
// still, every `restMs` (traffic passes, the light changes). A parked car therefore costs next to nothing.
export function roundDue(movedMetres,sinceLastMs){return movedMetres>=PROBE.stride||sinceLastMs>=PROBE.restMs;}
// How far the shaders have eased from the round before to the newest one: 0 at the swap, 1 a round's length later.
export function probeBlend(sinceSwapMs,roundMs){return roundMs>0?Math.max(0,Math.min(1,sinceSwapMs/roundMs)):1;}
// Which copies of an instanced mesh the faces get: those within `around` metres of the probe, the nearest `keep`
// of them if there are more. centres: x,y,z per copy (world). Returns their indices, nearest first.
export function nearCopies(centres,count,x,y,z,around=PROBE.around,keep=PROBE.keep){
 const picks=[],r2=around*around;
 for(let i=0;i<count;i++){const dx=centres[i*3]-x,dy=centres[i*3+1]-y,dz=centres[i*3+2]-z,d=dx*dx+dy*dy+dz*dz;if(d<=r2)picks.push([d,i]);}
 picks.sort((a,b)=>a[0]-b[0]);if(picks.length>keep)picks.length=keep;
 return picks.map(p=>p[1]);
}
// How strongly a point at `dist` metres from the probe reads it: full near the car, none past the radius.
export function probeWeight(dist,radius=PROBE.radius){const t=(dist-radius*.55)/(radius*.45);return t<=0?1:t>=1?0:1-t*t*(3-2*t);}
// The mip a surface of this roughness reads: mirror-smooth reads the faces themselves, matt the last few texels.
export function probeLod(roughness,topMip){return Math.min(topMip,Math.max(0,roughness*1.15*topMip-.15));}

// ---- Shader ----
// prbA = probe centre (world), strength. prbB = top mip, buffer coding (0 scene light, 1 sRGB, 2 sRGB under the
// ACES curve), 0.6/exposure, radius. prbT = how far prbPrev (the round before) has given way to prbMap.
export const PROBE_HEAD=`uniform samplerCube prbMap;uniform samplerCube prbPrev;uniform vec4 prbA;uniform vec4 prbB;uniform float prbT;
// From what a frame on the canvas shows back to the light that made it (as rflScene in gfx-reflect.js).
vec3 prbScene(vec3 c){
 if(prbB.y<.5)return c;
 c=mix(c*.0773993808,pow(c*.9478672986+.0521327014,vec3(2.4)),step(.04045,c));
 if(prbB.y<1.5)return c;
 // (the two matrices are the inverses of the ones in Three's ACES chunk, worked out ahead)
 c=clamp(mat3(.643038,.059269,.005962,.311187,.931436,.063929,.045775,.009295,.930118)*c,0.,.98);
 vec3 gA=.983729*c-1.,gB=.432951*c-.0245786,gC=.238081*c+.000090537;
 c=(-gB-sqrt(max(gB*gB-4.*gA*gC,0.)))/(2.*gA);
 return max(mat3(1.764741,-.147028,-.036337,-.675778,1.160252,-.162436,-.088963,-.013224,1.198773)*c,0.)*prbB.z;
}
vec3 prbRead(vec3 view,vec3 n,float rough){
 vec3 r=normalize(mix(reflect(view,n),n,rough*rough));float l=min(prbB.x,max(0.,rough*1.15*prbB.x-.15));
 return prbScene(mix(textureLod(prbPrev,r,l).rgb,textureLod(prbMap,r,l).rgb,prbT));
}
`;
// Between the sky reflection being looked up and the lighting model weighing it. world: the varying holding the
// fragment's world position.
export const probeSample=world=>`
{float pK=prbA.w*(1.-smoothstep(prbB.w*.55,prbB.w,distance(${world},prbA.xyz)));
if(pK>.003){
 vec3 pV=normalize(${world}-cameraPosition);
 radiance=mix(radiance,prbRead(pV,inverseTransformDirection(geometryNormal,viewMatrix),material.roughness),pK);
#ifdef USE_CLEARCOAT
 clearcoatRadiance=mix(clearcoatRadiance,prbRead(pV,inverseTransformDirection(geometryClearcoatNormal,viewMatrix),material.clearcoatRoughness),pK);
#endif
}}`;

// ---- Runtime ----
let S=null; // everything configureProbe sets up; null means every call here is a no-op
const live=()=>!!S&&!S.broken&&!S.hold&&S.gfx.on('probe');
export const probeLive=live;
export const probeUniforms=()=>S?.shared??null;
export const probeState=()=>S?{ready:live()&&S.strength>0,strength:S.strength,every:S.every,ms:S.ms}:null;

function release(){dropNear();for(const t of S.targets)t?.dispose();S.targets=[null,null,null];S.shared.prbMap.value=S.shared.prbPrev.value=null;S.shared.prbA.value.w=0;S.strength=0;S.filled=false;S.step=0;}
function fail(why,err){if(S.broken)return;S.broken=why;console.warn('Reflection probe unavailable: '+why,err??'');release();for(const fn of S.listeners)fn();say(true);}
function say(force=false){
 if(!force&&performance.now()-S.saidAt<400)return;
 const on=live(),info={ready:on&&S.filled,size:on?PROBE.size:undefined,buffer:on&&S.targets[0]?['scene light','canvas sRGB','canvas ACES'][S.code]:undefined,every:on?S.every:undefined,rounds:on?S.rounds:undefined,ms:on&&S.frames>12?Math.round(S.ms*100)/100:undefined,round:on&&S.frames>12?Math.round(S.roundMs):undefined,calls:on?S.calls:undefined,tris:on?S.tris:undefined,hidden:on?S.hidden.length:undefined,nearCopies:on&&S.near.size?S.copies+' of '+[...S.near.keys()].reduce((n,o)=>n+o.count,0):undefined,strength:on?Math.round(S.strength*100)/100:undefined,why:S.broken||undefined};
 const key=JSON.stringify(info),now=performance.now();
 S.saidAt=now;if(key!==S.said){S.said=key;S.gfx.report('probe',info);}
}
// fn runs when the probe comes or goes for good (level moved, pass failed), so shaders that splice it in can recompile.
export function onProbeChange(fn){S?.listeners.add(fn);}
// For measuring: the probe stands aside (its shader part compiles out) without giving its buffers back.
export function probeHold(hold){if(S)S.hold=!!hold;}

export function configureProbe({T,gfx,renderer}){
 if(S)return;
 const rig=new T.CubeCamera(PROBE.near,PROBE.far,null);rig.coordinateSystem=renderer.coordinateSystem;rig.updateCoordinateSystem();for(const c of rig.children)c.layers.enable(PROBE.layer);
 S={T,gfx,renderer,rig,broken:'',hold:false,targets:[null,null,null],swapAt:0,span:0,rounds:0,code:0,step:0,filled:false,strength:0,every:1,base:1,wait:0,ms:0,frames:0,roundMs:0,roundAt:0,calls:0,tris:0,last:0,hidden:[],scanned:-1e9,children:-1,said:'',saidAt:-1e9,saidReady:null,listeners:new Set(),near:new Map(),one:new T.Matrix4(),copies:0,
  at:new T.Vector3(),centre:new T.Vector3(),
  shared:{prbMap:{value:null},prbPrev:{value:null},prbT:{value:1},prbA:{value:new T.Vector4()},prbB:{value:new T.Vector4(0,0,1,PROBE.radius)}}};
 gfx.onLevel(()=>{if(!live())release();say(true);});
 say(true);
}

// As gfx-reflect.js: drawn the way the frame is drawn, so no material needs a second set of shaders for it.
function coding(hdr){
 const T=S.T,r=S.renderer;
 if(hdr||r.outputColorSpace!==T.SRGBColorSpace)return 0;
 return r.toneMapping===T.ACESFilmicToneMapping?2:r.toneMapping===T.NoToneMapping?1:0;
}
function ensureTargets(code){
 const T=S.T,r=S.renderer;
 if(S.targets[0]&&S.code===code)return;
 for(const t of S.targets)t?.dispose();S.code=code;S.step=0;S.filled=false;S.strength=0;
 const float=!code&&(r.extensions.has('EXT_color_buffer_float')||r.extensions.has('EXT_color_buffer_half_float'));
 S.targets=[0,1,2].map(()=>{ // newest, the round before, and the one being drawn
  const t=new T.WebGLCubeRenderTarget(PROBE.size,{type:float?T.HalfFloatType:T.UnsignedByteType,minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,generateMipmaps:true,depthBuffer:true});
  t.texture.mipmapsAutoUpdate=false; // built once a round, after the last face
  if(code){t.isXRRenderTarget=true;t.texture.colorSpace=r.outputColorSpace;}
  return t;
 });
 S.shared.prbB.value.x=Math.log2(PROBE.size)-1; // the last two mips are one colour per face: no use as a reflection
}
// Left out of the faces: rain and other point or line effects, sprites, contact-shade cards, people (skinned, and
// a few texels tall), loose meshes too small to read at this size, and the small parts of traffic (trim, lamps,
// wheels: every one a draw call whichever way the face looks). Looked up now and then, not per frame.
const SKIP_NAMES=new Set(['contact-shade','walker-contact']);
function scan(scene,now){
 if(now-S.scanned<1500&&scene.children.length===S.children)return;
 S.scanned=now;S.children=scene.children.length;const list=[];
 const visit=o=>{
  if(o.userData.probeOnly)return;
  if(SKIP_NAMES.has(o.name)||o.isPoints||o.isLine||o.isSprite||o.isSkinnedMesh||o.userData.noReflect){list.push(o);return;}
  if(o.isInstancedMesh){const k=o.material?.userData?.coat;if((k&&k!=='paint'&&k!=='glass')||o.material?.isMeshBasicMaterial){list.push(o);return;}}
  if(o.isMesh&&!o.isInstancedMesh&&!o.isBatchedMesh&&!o.children.length){
   const g=o.geometry;if(g&&!g.boundingSphere)g.computeBoundingSphere();
   if(g?.boundingSphere&&g.boundingSphere.radius*o.matrixWorld.getMaxScaleOnAxis()<PROBE.small){list.push(o);return;}
  }
  // A district's trees, lamps or roof tanks are one instanced mesh each, drawn whole into every face however far
  // away most of them stand. The faces get a stand-in holding the nearest copies instead (fillNear).
  if(o.isInstancedMesh&&o.count>=PROBE.many&&!Array.isArray(o.material)&&o.parent){seen.add(o);if(!S.near.has(o))S.near.set(o,{twin:null,centres:null,version:-1,count:-1});list.push(o);return;}
  for(const c of o.children)visit(c);
 };
 const seen=new Set();visit(scene);S.hidden=list;
 for(const [o,e] of S.near)if(!seen.has(o)){e.twin?.removeFromParent();e.twin?.dispose();S.near.delete(o);}   // the world it belonged to has gone
}
function dropNear(){for(const e of S.near.values()){e.twin?.removeFromParent();e.twin?.dispose();}S.near.clear();S.scanned=-1e9;}
// Once a round: each stand-in is given the copies near the probe. It shares the geometry and material of the
// mesh it stands for, so it is the same shader and the same look, and sits on a layer only the faces see.
function fillNear(at){
 const T=S.T;let total=0;
 for(const [o,e] of S.near){
  if(!o.parent){continue;}
  const src=o.instanceMatrix.array;
  if(e.version!==o.instanceMatrix.version||e.count!==o.count){
   // Where each copy stands, worked out again only when the mesh was rewritten.
   e.centres=e.centres?.length===o.count*3?e.centres:new Float32Array(o.count*3);o.updateWorldMatrix(true,false);
   for(let i=0;i<o.count;i++){S.one.fromArray(src,i*16).premultiply(o.matrixWorld);e.centres[i*3]=S.one.elements[12];e.centres[i*3+1]=S.one.elements[13];e.centres[i*3+2]=S.one.elements[14];}
   e.version=o.instanceMatrix.version;e.count=o.count;
  }
  if(!e.twin||e.twin.geometry!==o.geometry||e.twin.material!==o.material||e.twin.parent!==o.parent){
   e.twin?.removeFromParent();e.twin?.dispose();
   const t=e.twin=new T.InstancedMesh(o.geometry,o.material,PROBE.keep);t.name='gfx-probe-near';t.userData.probeOnly=true;
   t.layers.set(PROBE.layer);t.castShadow=false;t.receiveShadow=o.receiveShadow;t.raycast=()=>{};t.matrixAutoUpdate=false;
   if(o.instanceColor)t.instanceColor=new T.InstancedBufferAttribute(new Float32Array(PROBE.keep*3),3);
   o.parent.add(t);
  }
  const t=e.twin,picks=nearCopies(e.centres,o.count,at.x,at.y,at.z),dst=t.instanceMatrix.array,col=o.instanceColor?.array,out=t.instanceColor?.array;
  t.matrix.copy(o.matrix);t.matrixWorld.copy(o.matrixWorld);
  for(let k=0;k<picks.length;k++){const i=picks[k]*16;for(let j=0;j<16;j++)dst[k*16+j]=src[i+j];if(col&&out){out[k*3]=col[picks[k]*3];out[k*3+1]=col[picks[k]*3+1];out[k*3+2]=col[picks[k]*3+2];}}
  t.count=picks.length;t.visible=picks.length>0;t.instanceMatrix.needsUpdate=true;if(t.instanceColor)t.instanceColor.needsUpdate=true;total+=picks.length;
  if(picks.length)t.computeBoundingSphere();   // so a face that looks away from all of them leaves it out
 }
 S.copies=total;
}

// position: where the player's vehicle is (world). hide: objects to leave out (the vehicle itself). camera: the
// frame's camera, only to tell how far away the viewer is. hdr: the frame is drawn through cinematic.js.
export function renderProbe(scene,{position=null,hide=[],camera=null,hdr=false}={}){
 if(!S)return;
 const now=performance.now(),dt=S.last?Math.min(.1,(now-S.last)/1000):0;S.last=now;
 const A=S.shared.prbA.value;
 if(!live()||!position){A.w=0;if(S.strength){S.strength=0;say();}return;}
 try{
  const away=camera?Math.hypot(camera.position.x-position.x,camera.position.z-position.z):0;
  // Nobody near enough to see a reflection, or the viewer is in a room underground: keep what there is, draw nothing.
  if(away>PROBE.reach||(camera&&camera.position.y<-20)){A.w=S.strength=Math.max(0,S.strength-dt*2);say();return;}
  const code=coding(hdr);ensureTargets(code);
  S.at.set(position.x,position.y+PROBE.height,position.z);
  // The vehicle was moved somewhere else (a gate, a respawn, another car taken): what the map shows is stale.
  if(S.filled&&S.centre.distanceTo(S.at)>PROBE.jump){S.filled=false;S.step=0;S.strength=0;}
  A.set(S.centre.x,S.centre.y,S.centre.z,S.filled?(S.strength=Math.min(1,S.strength+dt*2.5)):0);
  S.shared.prbB.value.set(S.shared.prbB.value.x,code,.6/S.renderer.toneMappingExposure,PROBE.radius);S.shared.prbT.value=probeBlend(now-S.swapAt,S.span);
  if(++S.wait<S.every&&S.filled){say();return;}
  const r=S.renderer,rig=S.rig,back=S.targets[2],{face,last}=faceAt(S.step);
  // One position for the whole round: where the vehicle was when the round began.
  if(faceAt(S.step-1).last||S.step===0){
   if(S.filled&&!roundDue(rig.position.distanceTo(S.at),now-S.roundAt)){say();return;}
   rig.position.copy(S.at);rig.updateMatrixWorld(true);S.roundAt=now;S.fill=true;
  }
  S.wait=0;
  scan(scene,now);if(S.fill){S.fill=false;fillNear(rig.position);}
  const t0=performance.now(),calls0=r.info.render.calls,tris0=r.info.render.triangles,saved={target:r.getRenderTarget(),face:r.getActiveCubeFace(),mip:r.getActiveMipmapLevel(),auto:r.shadowMap.autoUpdate,needs:r.shadowMap.needsUpdate,xr:r.xr.enabled,world:scene.matrixWorldAutoUpdate},off=[];
  for(const o of S.hidden)if(o.visible){o.visible=false;off.push(o);}
  for(const o of hide)if(o?.visible){o.visible=false;off.push(o);}
  try{
   // The shadow maps are this frame's own business: the faces read them as they stand and redraw nothing.
   // Nor is the whole scene's placement worked out again: where things stood at the last render is near enough here.
   r.shadowMap.autoUpdate=false;r.shadowMap.needsUpdate=false;r.xr.enabled=false;scene.matrixWorldAutoUpdate=false;
   back.texture.mipmapsAutoUpdate=last;
   r.setRenderTarget(back,face);r.render(scene,rig.children[face]);
  }finally{
   back.texture.mipmapsAutoUpdate=false;
   r.setRenderTarget(saved.target,saved.face,saved.mip);r.shadowMap.autoUpdate=saved.auto;r.shadowMap.needsUpdate=saved.needs;r.xr.enabled=saved.xr;scene.matrixWorldAutoUpdate=saved.world;
   for(const o of off)o.visible=true;
  }
  S.calls=r.info.autoReset?r.info.render.calls:r.info.render.calls-calls0;S.tris=r.info.autoReset?r.info.render.triangles:r.info.render.triangles-tris0;S.step++;   // this face's own, whether or not the counters are being kept for the whole frame

  if(last){
   const [cur,prev]=S.targets;S.targets=[back,cur,prev];S.centre.copy(rig.position);
   S.shared.prbMap.value=back.texture;S.shared.prbPrev.value=S.filled?cur.texture:back.texture; // nothing to ease from the first time
   S.swapAt=now;S.span=Math.min(1000,now-S.roundAt);S.rounds++;S.shared.prbT.value=S.filled?0:1;
   if(!S.filled){S.filled=true;A.set(S.centre.x,S.centre.y,S.centre.z,0);S.saidAt=-1e9;}
   S.roundMs+=(now-S.roundAt-S.roundMs)*(S.frames>12?.2:1);
  }
  // Running mean past the first frames. Faces are spaced so that, spread over the frames between them, one
  // costs about `budget` ms a frame: a dear face (a crowded street, a slow machine) is drawn less often.
  if(++S.frames>12){
   S.ms+=(Math.min(12,performance.now()-t0)-S.ms)*.05; // capped: a face that had to wait for a shader to compile says nothing about the next
   if(S.frames%30===0)S.every=cadence(S.ms,S.base);
  }
  say();
 }catch(err){fail('probe pass failed',err);}
}
// The slowest the faces are drawn when frames are on time: every frame at Cinematic, every other at Detail.
export function probeCadence(base){if(S){S.base=base;S.every=cadence(S.ms,base);}}
