// A moving environment probe for vehicles ('probe' in gfx.js): a small cube map drawn from the player's car, one
// face a frame, so paint, glass and chrome reflect the buildings, lamps and sky the car is actually next to.
//   configureProbe({T,gfx,renderer})              once, from drive.js
//   renderProbe(scene,{position,hide,camera,hdr}) every frame, before the frame's own scene render
//   PROBE_HEAD, probeSample(...)                  GLSL the vehicle shaders in gfx-paint.js splice in
// Faces are drawn into a back buffer and swapped in when a round is complete, so the six never show the street
// at different moments. Roughness reads a higher mip of a plain mip chain. Three's prefilter (PMREMGenerator) was
// measured beside it on a 128 px cube: about 1.1 ms a round against 0.6 ms, and its output needs the CubeUV lookup
// in place of one textureLod; on lacquer and glass, which read the top mips, the two look alike. Away from the
// probe, or with the feature off, the shaders keep the sky reflection they had.
// No Three.js import: configureProbe is handed it, which keeps the schedule below testable in node.
export const PROBE={size:128,near:.3,far:110,height:1.05,radius:18,reach:60,jump:22,floorEvery:4,small:.6,slowMs:2.6,fastMs:1.4,maxEvery:4};

// ---- Pure ----
// Which face to draw next. The four walls and the sky every round; the floor (the road under the car, which
// only the sills reflect) every `floorEvery` rounds. step counts faces drawn since the probe started.
// Returns {face, last}: face is the cube face index (+x,-x,+y,-y,+z,-z), last marks the end of a round.
const ROUND=[0,1,4,5,2],PER=ROUND.length*PROBE.floorEvery+1;
export function faceAt(step){
 const k=((step%PER)+PER)%PER;
 if(k<=ROUND.length)return k===ROUND.length?{face:3,last:true}:{face:ROUND[k],last:false}; // first round: all six
 const j=(k-ROUND.length-1)%ROUND.length;return {face:ROUND[j],last:j===ROUND.length-1};
}
// How strongly a point at `dist` metres from the probe reads it: full near the car, none past the radius.
export function probeWeight(dist,radius=PROBE.radius){const t=(dist-radius*.55)/(radius*.45);return t<=0?1:t>=1?0:1-t*t*(3-2*t);}
// The mip a surface of this roughness reads: mirror-smooth reads the faces themselves, matt the last few texels.
export function probeLod(roughness,topMip){return Math.min(topMip,Math.max(0,roughness*1.15*topMip-.15));}

// ---- Shader ----
// prbA = probe centre (world), strength. prbB = top mip, buffer coding (0 scene light, 1 sRGB, 2 sRGB under the
// ACES curve), 0.6/exposure, radius.
export const PROBE_HEAD=`uniform samplerCube prbMap;uniform vec4 prbA;uniform vec4 prbB;
// From what a frame on the canvas shows back to the light that made it (as rflScene in gfx-reflect.js).
vec3 prbScene(vec3 c){
 if(prbB.y<.5)return c;
 c=mix(c*.0773993808,pow(c*.9478672986+.0521327014,vec3(2.4)),step(.04045,c));
 if(prbB.y<1.5)return c;
 c=clamp(inverse(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602))*c,0.,.98);
 vec3 gA=.983729*c-1.,gB=.432951*c-.0245786,gC=.238081*c+.000090537;
 c=(-gB-sqrt(max(gB*gB-4.*gA*gC,0.)))/(2.*gA);
 return max(inverse(mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777))*c,0.)*prbB.z;
}
vec3 prbRead(vec3 view,vec3 n,float rough){
 vec3 r=normalize(mix(reflect(view,n),n,rough*rough));
 return prbScene(textureLod(prbMap,r,min(prbB.x,max(0.,rough*1.15*prbB.x-.15))).rgb);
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
const live=()=>!!S&&!S.broken&&S.gfx.on('probe');
export const probeLive=live;
export const probeUniforms=()=>S?.shared??null;
export const probeState=()=>S?{ready:live()&&S.strength>0,strength:S.strength,every:S.every,ms:S.ms}:null;

function release(){for(const t of S.targets)t?.dispose();S.targets=[null,null];S.shared.prbMap.value=null;S.shared.prbA.value.w=0;S.strength=0;S.filled=false;S.step=0;}
function fail(why,err){if(S.broken)return;S.broken=why;console.warn('Reflection probe unavailable: '+why,err??'');release();for(const fn of S.listeners)fn();say(true);}
function say(force=false){
 if(!force&&performance.now()-S.saidAt<400)return;
 const on=live(),info={ready:on&&S.filled,size:on?PROBE.size:undefined,buffer:on&&S.targets[0]?['scene light','canvas sRGB','canvas ACES'][S.code]:undefined,every:on?S.every:undefined,ms:on&&S.frames>12?Math.round(S.ms*100)/100:undefined,round:on&&S.frames>12?Math.round(S.roundMs):undefined,calls:on?S.calls:undefined,tris:on?S.tris:undefined,hidden:on?S.hidden.length:undefined,strength:on?Math.round(S.strength*100)/100:undefined,why:S.broken||undefined};
 const key=JSON.stringify(info),now=performance.now();
 S.saidAt=now;if(key!==S.said){S.said=key;S.gfx.report('probe',info);}
}
// fn runs when the probe comes or goes for good (level moved, pass failed), so shaders that splice it in can recompile.
export function onProbeChange(fn){S?.listeners.add(fn);}

export function configureProbe({T,gfx,renderer}){
 if(S)return;
 const rig=new T.CubeCamera(PROBE.near,PROBE.far,null);rig.coordinateSystem=renderer.coordinateSystem;rig.updateCoordinateSystem();
 S={T,gfx,renderer,rig,broken:'',targets:[null,null],code:0,step:0,filled:false,strength:0,every:1,base:1,wait:0,ms:0,frames:0,roundMs:0,roundAt:0,calls:0,tris:0,last:0,hidden:[],scanned:-1e9,children:-1,said:'',saidAt:-1e9,saidReady:null,listeners:new Set(),
  at:new T.Vector3(),centre:new T.Vector3(),
  shared:{prbMap:{value:null},prbA:{value:new T.Vector4()},prbB:{value:new T.Vector4(0,0,1,PROBE.radius)}}};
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
 S.targets=[0,1].map(()=>{
  const t=new T.WebGLCubeRenderTarget(PROBE.size,{type:float?T.HalfFloatType:T.UnsignedByteType,minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,generateMipmaps:true,depthBuffer:true});
  t.texture.mipmapsAutoUpdate=false; // built once a round, after the last face
  if(code){t.isXRRenderTarget=true;t.texture.colorSpace=r.outputColorSpace;}
  return t;
 });
 S.shared.prbB.value.x=Math.log2(PROBE.size)-1; // the last two mips are one colour per face: no use as a reflection
}
// Left out of the faces: rain and other point or line effects, sprites, contact-shade cards, people (skinned, and
// a few texels tall) and loose meshes too small to read at this size. Looked up now and then, not per frame.
const SKIP_NAMES=new Set(['contact-shade','walker-contact']);
function scan(scene,now){
 if(now-S.scanned<1500&&scene.children.length===S.children)return;
 S.scanned=now;S.children=scene.children.length;const list=[];
 const visit=o=>{
  if(SKIP_NAMES.has(o.name)||o.isPoints||o.isLine||o.isSprite||o.isSkinnedMesh||o.userData.noReflect){list.push(o);return;}
  if(o.isMesh&&!o.isInstancedMesh&&!o.isBatchedMesh&&!o.children.length){
   const g=o.geometry;if(g&&!g.boundingSphere)g.computeBoundingSphere();
   if(g?.boundingSphere&&g.boundingSphere.radius*o.matrixWorld.getMaxScaleOnAxis()<PROBE.small){list.push(o);return;}
  }
  for(const c of o.children)visit(c);
 };
 visit(scene);S.hidden=list;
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
  S.shared.prbB.value.set(S.shared.prbB.value.x,code,.6/S.renderer.toneMappingExposure,PROBE.radius);
  if(++S.wait<S.every&&S.filled){say();return;}
  S.wait=0;
  const r=S.renderer,rig=S.rig,back=S.targets[1],{face,last}=faceAt(S.step);
  // One position for the whole round: where the vehicle was when the round began.
  if(faceAt(S.step-1).last||S.step===0){rig.position.copy(S.at);rig.updateMatrixWorld(true);S.roundAt=now;}
  scan(scene,now);
  const t0=performance.now(),saved={target:r.getRenderTarget(),face:r.getActiveCubeFace(),mip:r.getActiveMipmapLevel(),auto:r.shadowMap.autoUpdate,needs:r.shadowMap.needsUpdate,xr:r.xr.enabled},off=[];
  for(const o of S.hidden)if(o.visible){o.visible=false;off.push(o);}
  for(const o of hide)if(o?.visible){o.visible=false;off.push(o);}
  try{
   // The shadow maps are this frame's own business: the faces read them as they stand and redraw nothing.
   r.shadowMap.autoUpdate=false;r.shadowMap.needsUpdate=false;r.xr.enabled=false;
   back.texture.mipmapsAutoUpdate=last;
   r.setRenderTarget(back,face);r.render(scene,rig.children[face]);
  }finally{
   back.texture.mipmapsAutoUpdate=false;
   r.setRenderTarget(saved.target,saved.face,saved.mip);r.shadowMap.autoUpdate=saved.auto;r.shadowMap.needsUpdate=saved.needs;r.xr.enabled=saved.xr;
   for(const o of off)o.visible=true;
  }
  S.calls=r.info.render.calls;S.tris=r.info.render.triangles;S.step++;
  if(last){
   S.targets.reverse();S.shared.prbMap.value=S.targets[0].texture;S.centre.copy(rig.position);
   if(!S.filled){S.filled=true;A.set(S.centre.x,S.centre.y,S.centre.z,0);S.saidAt=-1e9;}
   S.roundMs+=(now-S.roundAt-S.roundMs)*(S.frames>12?.2:1);
  }
  // Running mean past the first frames. A face that is dear (a crowded street on a slow machine) is drawn less often.
  if(++S.frames>12){
   S.ms+=(performance.now()-t0-S.ms)*.05;
   if(S.frames%60===0)S.every=S.ms>PROBE.slowMs?Math.min(PROBE.maxEvery,S.every+1):S.ms<PROBE.fastMs?Math.max(S.base,S.every-1):S.every;
  }
  say();
 }catch(err){fail('probe pass failed',err);}
}
// The slowest the faces are drawn when frames are on time: every frame at Cinematic, every other at Detail.
export function probeCadence(base){if(S){S.base=base;S.every=Math.max(S.every,base);}}
