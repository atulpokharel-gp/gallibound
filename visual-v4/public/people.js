// People who look and move like different people ('people', 'alive'), on the two rigged bodies the game has.
//   people   every level. A look per person from their id (people-look.js): one of the four outfit layers each
//            body carries, tints, skin tone matched across head and arms, hair colour and greying and facial hair
//            through a mask on the head texture, a build (garments let out along their normals, head size,
//            shoulder width, stature), and small attached pieces (tunic hem, sari skirt and pallu, dupatta,
//            shawl, apron, tie, bun, braid, cloth bag, umbrella, cup, phone, plate, cane stool) drawn as one
//            instanced batch per kind, so pieces cost the same draw calls for one person or thirty.
//            Walking whose feet keep up with the ground, walk and run mixed in one cycle, turning on the spot,
//            the things people do (clips the bodies carry, or poses laid over standing), and reactions: stepping
//            back from a car that passes close, flinching at a horn, looking at a crash, being knocked over and
//            getting up, an umbrella or a hunch in rain.
//   alive    Detail and up, only for the few nearest the camera: blinking, eyes and head that follow who they are
//            looking at, breathing, weight shifting from foot to foot, a mouth that follows the line being
//            spoken, expressions, and feet placed on the ground under them (two-bone leg IK).
// Nothing here moves anyone: positions, speeds and what people decide belong to place-life.js and walking.js.
// T is handed in and nothing else is imported from the page, so the skeleton maths runs under node:test.
import {personLook,skinTint} from './people-look.js';
import {GAIT,gait,strideSpeed,contactPhase,turnInPlace,speechTrack,timeOfChar,mouthAt,babble,startFall,stepFall,fallPose,closePass,ACTIVITY,activityOf,POSES,FACES,blink,lookSplit,angle} from './people-motion.js';

// The one set of people effects for the page; place-mode.js and walking.js find it here (null: as before).
export const peopleHub={fx:null};
export const PEOPLE={near:{low:0,balanced:0,detail:4,cinematic:6},range:12,batch:32,over:3,hornRange:14,crashRange:26,belly:{male:1.07,female:1.09}};
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v,mix=(a,b,t)=>a+(b-a)*t,smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
const bare=n=>n.replace(/^mixamorig[:_]?/i,'').replace(/[\s_]/g,'');
const UPPER=/^(Spine1|Spine2|Neck|Head|(Left|Right)(Shoulder|Arm|ForeArm|Hand.*))$/;
const SHOWN={tee:['Top_tee','Skin_tee','Trousers','Shoes'],shirt:['Top_shirt','Skin_shirt','Trousers','Shoes'],formal:['Outfit_formal','Skin_formal'],original:['Outfit_original','Skin_original']};
const MOUTH=['jawOpen','mouthFunnel','mouthPucker','mouthStretchLeft','mouthStretchRight','mouthClose','mouthPressLeft','mouthPressRight'];
const FACE_KEYS=[...new Set(['eyeBlinkLeft','eyeBlinkRight',...MOUTH,...Object.values(FACES).flatMap(f=>Object.keys(f))])];

// ---- Skeleton maths (exported for the tests) ----
export function createRigMath(T){
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),d=new T.Vector3(),f=new T.Vector3(),n=new T.Vector3(),qp=new T.Quaternion(),q1=new T.Quaternion(),q2=new T.Quaternion(),id=new T.Quaternion();
 // Rotate a bone by a rotation given in the world.
 function world(bone,q){bone.parent.getWorldQuaternion(qp);q2.copy(qp).invert().multiply(q).multiply(qp);bone.quaternion.premultiply(q2);}
 function turn(bone,axis,ang){q1.setFromAxisAngle(axis,ang);world(bone,q1);}
 // Point the bone at its child along `dir` (world, unit), by weight.
 function aim(bone,child,dir,w=1){bone.getWorldPosition(a);child.getWorldPosition(b);b.sub(a).normalize();q1.setFromUnitVectors(b,dir);if(w<1)q1.slerp(id.identity(),1-w);world(bone,q1);}
 // Two bones and an end: bend the middle joint and swing the upper one so the end reaches `target` (world).
 // The joint keeps bending the way it already bends; `hint` (world) decides for a straight limb.
 function reach(up,mid,end,target,hint){
  up.getWorldPosition(a);mid.getWorldPosition(b);end.getWorldPosition(c);
  const lab=a.distanceTo(b),lcb=b.distanceTo(c),lat=clamp(a.distanceTo(target),.02,lab+lcb-1e-4);
  const ac=d.copy(c).sub(a).normalize(),ab=b.sub(a).normalize();
  n.crossVectors(ac,ab);if(n.lengthSq()<1e-8)n.crossVectors(ac,hint);n.normalize();
  const bc=c.sub(a).sub(f.copy(ab).multiplyScalar(lab)).normalize();   // c - b, with b rebuilt from a + ab*lab
  const acab0=Math.acos(clamp(ac.dot(ab),-1,1)),babc0=Math.acos(clamp(-ab.dot(bc),-1,1));
  const acab1=Math.acos(clamp((lcb*lcb-lab*lab-lat*lat)/(-2*lab*lat),-1,1)),babc1=Math.acos(clamp((lat*lat-lab*lab-lcb*lcb)/(-2*lab*lcb),-1,1));
  turn(up,n,acab1-acab0);turn(mid,n,babc1-babc0);
  end.getWorldPosition(c);up.getWorldPosition(a);
  q1.setFromUnitVectors(c.sub(a).normalize(),d.copy(target).sub(a).normalize());world(up,q1);
 }
 return {world,turn,aim,reach};
}

// ---- Shapes of the attached pieces ----
// All in the wearer's own frame, metres, about the joint they hang from.
function pieceShapes(T){
 const v=(x,y,z)=>new T.Vector3(x,y,z);
 function plain(g){const o=g.index?g.toNonIndexed():g;o.computeVertexNormals();return o;}
 function merge(list){
  const parts=list.map(plain),pos=[],nor=[];
  for(const g of parts){pos.push(...g.attributes.position.array);nor.push(...g.attributes.normal.array);}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));return g;
 }
 // A strip of cloth along a line: rows of [x,y,z, width, normal x,y,z] smoothed into `steps` spans.
 function ribbon(rows,steps=18){
  const curve=new T.CatmullRomCurve3(rows.map(r=>v(r[0],r[1],r[2]))),pos=[],idx=[],t=v(),s=v(),nn=v();
  for(let i=0;i<=steps;i++){
   const u=i/steps,f=u*(rows.length-1),k=Math.min(rows.length-2,Math.floor(f)),w=f-k,A=rows[k],B=rows[k+1],p=curve.getPoint(u);
   curve.getTangent(u,t);nn.set(mix(A[4],B[4],w),mix(A[5],B[5],w),mix(A[6],B[6],w)).normalize();s.crossVectors(t,nn).normalize().multiplyScalar(mix(A[3],B[3],w)/2);
   pos.push(p.x-s.x,p.y-s.y,p.z-s.z,p.x+s.x,p.y+s.y,p.z+s.z);
   if(i){const j=2*i;idx.push(j-2,j-1,j,j-1,j+1,j);}
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();return g;
 }
 const lathe=(pts,seg,deep)=>{const g=new T.LatheGeometry(pts.map(p=>new T.Vector2(p[0],p[1])),seg);g.scale(1,1,deep);return g;};
 const at=(g,x,y,z)=>{g.translate(x,y,z);return g;};
 return {
  // Hangs from the waist: one unit long, let out to length per wearer. A tunic's hem, or a sari's skirt.
  hem:lathe([[.15,0],[.168,-.16],[.184,-.52],[.205,-1]],18,.76),
  // Over the left shoulder from the right hip, and down the back.
  pallu:ribbon([[-.14,-.3,.1,.2,-.3,0,1],[-.04,-.1,.135,.19,0,.2,1],[.09,.13,.1,.16,.4,.5,.8],[.15,.215,0,.15,.5,1,0],[.15,.08,-.115,.17,.3,.2,-1],[.16,-.2,-.135,.2,.2,0,-1],[.17,-.5,-.13,.22,.1,0,-1]],26),
  // A long scarf behind the neck with both ends down the front.
  dupatta:ribbon([[.125,-.48,.125,.13,.2,0,1],[.12,-.1,.13,.11,.2,.1,1],[.125,.2,.03,.1,.5,1,.1],[0,.175,-.095,.1,0,.6,-1],[-.125,.2,.03,.1,-.5,1,.1],[-.12,-.1,.13,.11,-.2,.1,1],[-.125,-.4,.125,.13,-.2,0,1]],28),
  shawl:lathe([[.1,.2],[.17,.19],[.226,.12],[.24,0],[.232,-.1]],20,.7),
  apron:ribbon([[0,.3,.118,.2,0,.2,1],[0,.12,.142,.3,0,0,1],[0,-.12,.15,.34,0,0,1],[0,-.42,.135,.36,0,-.1,1]],10),
  tie:ribbon([[0,.13,.118,.05,0,0,1],[0,0,.132,.058,0,0,1],[0,-.2,.134,.07,0,0,1],[0,-.25,.13,.01,0,0,1]],8),
  bun:at(new T.SphereGeometry(.058,10,8),0,.085,-.1),
  braid:at(new T.CylinderGeometry(.03,.016,.36,8),0,-.14,-.118),
  // A cloth bag on two handles, hanging from the hand.
  jhola:merge([at(new T.BoxGeometry(.25,.27,.075),0,-.34,0),at(new T.BoxGeometry(.012,.2,.012).rotateZ(.5),-.055,-.1,0),at(new T.BoxGeometry(.012,.2,.012).rotateZ(-.5),.055,-.1,0)]),
  umbrella:merge([at(new T.ConeGeometry(.56,.17,10,1,true),0,.78,0),at(new T.CylinderGeometry(.008,.008,.86,5),0,.4,0),at(new T.CylinderGeometry(.014,.014,.1,6),0,-.02,0)]),
  cup:at(new T.CylinderGeometry(.034,.026,.075,10),0,.02,0),
  phone:new T.BoxGeometry(.07,.145,.009),
  plate:at(new T.CylinderGeometry(.105,.08,.018,14),0,0,0),
  // A woven cane stool.
  stool:lathe([[0,.43],[.17,.43],[.18,.4],[.13,.22],[.185,.03],[.19,0],[0,0]],14,1),
 };
}
// piece -> the bone it follows, or how else it is placed. Those not listed follow a bone's bind frame.
const HANGS={hem:'hips',skirt:'hips',pallu:'Spine2',dupatta:'Spine2',shawl:'Spine2',apron:'Spine',tie:'Spine2',bun:'Head',braid:'Head',jhola:'hand',umbrella:'hand',cup:'hand',phone:'hand',plate:'hand',stool:'ground'};
const SHAPE_OF={skirt:'hem'},SHADOW=new Set(['hem','umbrella','stool','shawl']);

export function createPeople({T,gfx,renderer=null,now=()=>performance.now(),document:doc=globalThis.document}={}){
 const M=createRigMath(T),group=new T.Group();group.name='people-pieces';
 const persons=new Set(),byRig=new WeakMap(),cal={},masks={},upper={},batches={};
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),e=new T.Vector3(),ax=new T.Vector3(),X=new T.Vector3(),Y=new T.Vector3(),Z=new T.Vector3(),rq=new T.Quaternion(),q1=new T.Quaternion(),q2=new T.Quaternion(),m1=new T.Matrix4(),m2=new T.Matrix4(),UP=new T.Vector3(0,1,0),col=new T.Color(),cam=new T.Vector3(),mouth={jaw:0,round:0,wide:0,close:0};
 const tracked=new Map();
 const stat={ms:0,nearMs:0,frames:0,drawn:0,near:0,pieces:0,falls:0,sum:0,nearSum:0};let broken='',time=0,carNow=null,carWas=null,rain=0,events=[],frameNo=0,testCam=null;
 const on=()=>!broken&&gfx.on('people'),liveCount=()=>gfx.on('alive')?PEOPLE.near[gfx.level]??0:0;

 // ---- Pieces: one instanced batch per kind ----
 let shapes=null;
 function batch(kind){
  let B=batches[kind];if(B)return B;
  shapes??=pieceShapes(T);const geo=shapes[SHAPE_OF[kind]??kind];if(!geo)return null;
  const mat=new T.MeshStandardMaterial({roughness:kind==='cup'||kind==='phone'?.35:.86,metalness:kind==='cup'?.6:0,side:T.DoubleSide});
  const mesh=new T.InstancedMesh(geo,mat,PEOPLE.batch);mesh.name=kind==='umbrella'?'people-parasol':'people-'+kind;mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;mesh.castShadow=SHADOW.has(SHAPE_OF[kind]??kind);mesh.receiveShadow=true;
  mesh.setColorAt(0,col.set(0xffffff));group.add(mesh);
  return batches[kind]={mesh,n:0};
 }

 // ---- The head: skin, hair and facial hair through one mask ----
 // R hair · G where a beard grows · B the moustache · A what is neither (eyes, teeth). Made once per body from
 // its own head texture: hair is what is darker than the skin outside the face.
 const HEAD={male:{dark:.17,below:.43},female:{dark:.37,below:1}};
 function headMask(kind,image){
  if(masks[kind]!==undefined)return masks[kind];
  masks[kind]=null;
  try{
   const N=256,cv=doc.createElement('canvas');cv.width=cv.height=N;const g=cv.getContext('2d',{willReadFrequently:true});
   g.drawImage(image,0,0,N,N);const src=g.getImageData(0,0,N,N).data;
   g.globalCompositeOperation='source-over';g.fillStyle='#000';g.fillRect(0,0,N,N);g.globalCompositeOperation='lighter';g.filter='blur(3px)';
   const oval=(x,y,rx,ry,fill)=>{g.fillStyle=fill;g.beginPath();g.ellipse(x*N,y*N,rx*N,ry*N,0,0,Math.PI*2);g.fill();};
   oval(.5,.475,.118,.066,'#0f0');oval(.5,.44,.13,.03,'#0f0');for(const s of [-1,1])oval(.5+s*.118,.4,.022,.07,'#0f0');   // chin, jaw line, sideburns
   oval(.5,.388,.052,.0125,'#00f');for(const s of [-1,1])oval(.5+s*.05,.398,.014,.016,'#00f');   // moustache, a little past the corners of the mouth
   g.filter='none';g.globalCompositeOperation='destination-out';oval(.5,.408,.036,.011,'#000');g.globalCompositeOperation='source-over';   // the lips stay clear
   const zone=g.getImageData(0,0,N,N),z=zone.data,cfg=HEAD[kind]??HEAD.male,sum=[0,0,0];let count=0;
   const lin=v=>{v/=255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);};
   for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const i=4*(y*N+x),u=x/N,w=y/N,lum=(.3*src[i]+.5*src[i+1]+.2*src[i+2])/255;
    const spare=u<.37&&w>.6,face=((u-.5)/.19)**2+((w-.37)/.215)**2<1;
    const hair=spare||face||w>cfg.below?0:smooth((cfg.dark*1.2-lum)/(cfg.dark*.4));
    if(hair>.9&&lum>.02){sum[0]+=lin(src[i]);sum[1]+=lin(src[i+1]);sum[2]+=lin(src[i+2]);count++;}
    z[i]=Math.round(hair*255);z[i+3]=spare?255:0;
   }
   g.putImageData(zone,0,0);
   // putImageData keeps alpha but the canvas stores colour premultiplied: carry the bytes in a data texture instead.
   const tex=new T.DataTexture(new Uint8Array(z.buffer.slice(0)),N,N,T.RGBAFormat);tex.magFilter=tex.minFilter=T.LinearFilter;tex.flipY=false;tex.needsUpdate=true;tex.name='people-head-mask-'+kind;
   const hair=count?sum.map(s=>s/count):[.02,.016,.013];
   masks[kind]={tex,hair,lum:.3*hair[0]+.5*hair[1]+.2*hair[2]};
  }catch(err){console.warn('Head mask unavailable',err);}
  return masks[kind];
 }
 const HEAD_GLSL=`
#ifdef USE_MAP
{vec4 gbK=texture2D(gbMask,vMapUv);vec3 gbT=diffuseColor.rgb;float gbL=dot(gbT,vec3(.3,.5,.2))/max(gbHairL,1e-4);
float gbG=gbHair.a*smoothstep(.5,1.5,gbL+gbHair.a*1.1-.55);
vec3 gbH=mix(gbT*gbHair.rgb,vec3(.42,.43,.45)*(.3+.55*gbL),gbG);
vec3 gbC=mix(gbT*gbSkin,gbH,gbK.r);
float gbF=clamp(gbK.g*gbFace.x+gbK.b*gbFace.y,0.,.96)*(1.-gbK.r);
gbC=mix(gbC,gbFaceC*(.75+.5*fract(sin(dot(floor(vMapUv*900.),vec2(12.9898,78.233)))*43758.5453)),gbF);
diffuseColor.rgb=mix(gbC,gbT,gbK.a);}
#endif
`;
 const FAT_GLSL='\ntransformed+=normal*(gbFat.x+gbFat.y*exp(-pow((position.y-gbFat.z)*gbFat.w,2.)));\n';
 // Chain, never overwrite (see gfx-surface.js): whatever the material already had runs first.
 function patch(material,cfg){
  const before=material.onBeforeCompile,ownKey=material.customProgramCacheKey!==T.Material.prototype.customProgramCacheKey?material.customProgramCacheKey:null,beforeKey=before.toString();
  material.onBeforeCompile=function(sh,r){
   before.call(this,sh,r);Object.assign(sh.uniforms,cfg.uniforms);
   if(broken)return;
   try{
    if(cfg.head&&sh.fragmentShader.includes('#include <map_fragment>'))sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D gbMask;uniform vec3 gbSkin;uniform vec4 gbHair;uniform float gbHairL;uniform vec4 gbFace;uniform vec3 gbFaceC;').replace('#include <map_fragment>','#include <map_fragment>'+HEAD_GLSL);
    if(cfg.fat&&sh.vertexShader.includes('#include <begin_vertex>'))sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nuniform vec4 gbFat;').replace('#include <begin_vertex>','#include <begin_vertex>'+FAT_GLSL);
   }catch(err){console.warn('People patch skipped',err);}
  };
  material.customProgramCacheKey=function(){return (ownKey?ownKey.call(this):beforeKey)+(broken?'':'|gb'+(cfg.head?'h':'')+(cfg.fat?'f':''));};
  material.userData.gbPeople=cfg;material.needsUpdate=true;return material;
 }
 // A patched shader that will not compile must not leave a person undrawn: drop the patches, recompile plain.
 if(renderer){const earlier=renderer.debug.onShaderError;
  renderer.debug.onShaderError=(gl,program,vs,fs)=>{
   if(!broken&&/gbMask|gbFat/.test((gl.getShaderSource(fs)||'')+(gl.getShaderSource(vs)||''))){
    console.error('People shader failed to compile',gl.getProgramInfoLog(program),gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs));broken='shader failed to compile';
    for(const p of persons){for(const m of p.mats.values()){m.needsUpdate=true;}if(p.look)tint(p);}
    say();return;}
   earlier?.(gl,program,vs,fs);
  };}

 // ---- A person ----
 function adopt(rig,root){
  if(!rig?.model||!rig.mixer||rig.info?.state!=='ready')return null;
  const bones={},morphs=[],meshes={};
  rig.model.traverse(o=>{if(o.isBone)bones[bare(o.name)]=o;if(o.isSkinnedMesh){meshes[o.name]=o;if(o.morphTargetDictionary&&o.morphTargetInfluences)morphs.push({mesh:o,index:FACE_KEYS.map(k=>o.morphTargetDictionary[k]??-1)});}});
  if(!bones.Hips||!bones.Head||!bones.LeftFoot)return null;
  root.updateWorldMatrix(true,false);bones.Hips.parent.updateWorldMatrix(true,false);
  const p={rig,root,bones,morphs,meshes,kind:rig.info.kind,look:null,id:null,mats:new Map(),saved:[],savedN:0,t:Math.random()*20,seed:Math.random(),
   acts:new Map(),phase:Math.random(),v:0,turn:{},poseA:null,poseB:null,poseW:0,poseBW:0,gaze:[0,0,0,0],glance:{at:0,x:0,y:0},blink:{},face:new Float32Array(FACE_KEYS.length),faceOn:false,
   speech:null,fall:null,dodge:{x:0,z:0,off:0,until:0,u:0},startle:0,lookUntil:0,lookAt:new T.Vector3(),flinch:0,effort:0,ik:[0,0,0],live:false,dist:1e9,inst:[],instN:0,pieces:[],idleClip:null,idleUntil:0,
   unit:1,shoulder:{L:bones.LeftShoulder?.position.x??0,R:bones.RightShoulder?.position.x??0},headScale:1,act:null,clipName:'',upperW:0};
  a.setFromMatrixScale(bones.Hips.parent.matrixWorld);b.setFromMatrixScale(root.matrixWorld);p.unit=b.y/(a.y||1);
  byRig.set(rig,p);persons.add(p);calibrate(p);
  // Nobody stands in step with their neighbour.
  const idle=rig.actions.idle;if(idle)idle.time=Math.random()*idle.getClip().duration;
  return p;
 }
 // The ground speed of each locomotion clip, and where in its cycle the left foot lands: measured by playing it.
 function calibrate(p){
  if(cal[p.kind])return cal[p.kind];
  const out={},{rig,root,bones}=p;
  for(const o of Object.values(rig.actions))o.stop();
  for(const name of ['walk','run']){
   const act=rig.actions[name];if(!act)continue;
   const clip=act.getClip(),n=30,z=[],y=[];act.reset().play();act.setEffectiveWeight(1);
   for(let i=0;i<n;i++){act.time=clip.duration*i/n;rig.mixer.update(0);bones.LeftFoot.getWorldPosition(a);root.worldToLocal(a);z.push(a.z);y.push(a.y);}
   act.stop();
   const speed=strideSpeed(z,y,clip.duration);
   const TRY=new URLSearchParams(globalThis.location?.search??'');if(TRY.get('gaithigh'))GAIT.high=+TRY.get('gaithigh');
   out[name]={speed:TRY.get('gaitroot')&&name==='walk'?rig.info.walkSpeed*rig.model.scale.y:speed>.2?speed:name==='run'?3.4:1.25,duration:clip.duration,contact:contactPhase(z),measured:speed,root:name==='run'?rig.info.runSpeed:rig.info.walkSpeed,scale:rig.model.scale.y,z:z.map(v=>+v.toFixed(3)),y:y.map(v=>+v.toFixed(3))};
  }
  rig.current=null;   // the controller's own idea of what is playing no longer holds
  return cal[p.kind]=out;
 }
 function action(p,name){
  let entry=p.acts.get(name);if(entry)return entry;
  let act=null;
  if(name==='idle'||name==='walk'||name==='run')act=p.rig.actions[name]??null;
  else{
   // An activity's clip plays on the chest, arms and head only, over whatever the legs are doing.
   const key=p.kind+':'+name;let clip=upper[key];
   if(clip===undefined){const src=p.rig.clips?.find(k=>k.name===name),whole=src&&p.rig.prep?p.rig.prep(src):null;
    clip=upper[key]=whole?new T.AnimationClip('upper:'+name,whole.duration,whole.tracks.filter(t=>UPPER.test(bare(t.name.slice(0,t.name.lastIndexOf('.')))))):null;}
   if(clip)act=p.rig.mixer.clipAction(clip);
  }
  entry={act,w:0,playing:false};p.acts.set(name,entry);return entry;
 }

 // ---- Dressing ----
 function own(p,mesh){
  let m=p.mats.get(mesh.name);
  if(!m){m=mesh.material.clone();p.mats.set(mesh.name,m);mesh.material=m;
   const head=mesh.name==='Body',cloth=/^(Top|Trousers|Outfit)/.test(mesh.name);
   if(head||cloth){
    const mask=head&&m.map?.image?headMask(p.kind,m.map.image):null;
    const uniforms=head?{gbMask:{value:mask?.tex??null},gbSkin:{value:new T.Vector3(1,1,1)},gbHair:{value:new T.Vector4(1,1,1,0)},gbHairL:{value:mask?.lum??.02},gbFace:{value:new T.Vector4(0,0,0,0)},gbFaceC:{value:new T.Vector3(.02,.016,.013)}}:{gbFat:{value:new T.Vector4(0,0,PEOPLE.belly[p.kind]??1.07,3.4)}};
    if(!head||mask)patch(m,{head,fat:!head,uniforms});
   }
  }
  return m;
 }
 function tint(p){
  const look=p.look,{kind}=p,grey=look.grey;
  for(const [name,mesh] of Object.entries(p.meshes)){
   if(!mesh.visible)continue;
   const m=own(p,mesh),cfg=m.userData.gbPeople;
   if(name==='Body'){
    const s=skinTint(kind,'head',look.tone),mask=masks[kind];
    if(cfg?.head&&!broken){
     m.color.setRGB(1,1,1);cfg.uniforms.gbSkin.value.set(s[0],s[1],s[2]);
     const base=mask.hair;cfg.uniforms.gbHair.value.set(look.hair[0]/Math.max(base[0],.004),look.hair[1]/Math.max(base[1],.004),look.hair[2]/Math.max(base[2],.004),grey);
     const f=look.facial;cfg.uniforms.gbFace.value.set(f==='beard'?.95:f==='stubble'?.42:0,f==='beard'||f==='moustache'?.95:f==='stubble'?.42:0,0,0);
     const g=f==='stubble'?0:grey*.8;cfg.uniforms.gbFaceC.value.set(mix(look.hair[0]*.55,.3,g),mix(look.hair[1]*.55,.3,g),mix(look.hair[2]*.55,.31,g));
    }else m.color.setRGB(Math.min(s[0],1.8),Math.min(s[1],1.8),Math.min(s[2],1.8));   // no mask: the hair is tinted with the skin, so only a little
   }else if(name==='Hair'){
    const lum=.3*look.hair[0]+.5*look.hair[1]+.2*look.hair[2],to=[mix(look.hair[0],.36+lum,grey),mix(look.hair[1],.37+lum,grey),mix(look.hair[2],.39+lum,grey)];
    m.color.setRGB(to[0]/.0302,to[1]/.0161,to[2]/.0094);   // over the hair card's own brown, measured from its texture
   }else if(name.startsWith('Skin_')){const s=skinTint(kind,name.slice(5),look.tone);m.color.setRGB(s[0],s[1],s[2]);}
   else if(name.startsWith('Top_')||name.startsWith('Outfit_')){m.color.setHex(look.top);m.roughness=.86;}
   else if(name==='Trousers'){m.color.setHex(look.bottom);m.roughness=.86;}
   else if(name==='Shoes')m.color.setHex(look.shoes===0xffffff?0xffffff:look.shoes).lerp(col.set(0xffffff),.45);
   if(cfg?.fat){const B=look.build,bulk=name==='Trousers'?(B.hips-1)*.16:(B.chest-1)*.14;cfg.uniforms.gbFat.value.set(broken?0:bulk,broken?0:name==='Trousers'?(B.hips-1)*.1:(B.belly-1)*.24,PEOPLE.belly[kind]??1.07,3.4);}
  }
 }
 // Give the rig standing at `root` the look of `id`. Returns the look (its `hat`, `pack` are the caller's to show).
 function dress(rig,root,id,profile){
  const p=byRig.get(rig)??adopt(rig,root);if(!p)return null;
  if(p.id===id&&p.look)return p.look;
  const look=p.look=personLook(id,profile?.kind?profile:{...profile,kind:p.kind});p.id=id;
  p.fall=null;p.speech=null;p.turn={};p.dodge.off=p.dodge.u=p.dodge.until=0;p.flinch=p.startle=p.lookUntil=0;p.v=0;p.idleClip=null;p.idleUntil=0;
  const shown=new Set(['Body','Hair',...SHOWN[look.outfit]]);
  for(const [name,mesh] of Object.entries(p.meshes)){mesh.visible=shown.has(name);if(mesh.visible){mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;}}
  tint(p);
  root.scale.setScalar(look.stature);
  const B=look.build,{bones}=p;
  if(bones.LeftShoulder)bones.LeftShoulder.position.x=p.shoulder.L*B.shoulders;if(bones.RightShoulder)bones.RightShoulder.position.x=p.shoulder.R*B.shoulders;
  bones.Head.scale.setScalar(B.head);p.headScale=B.head;
  p.pieces=look.pieces.map(x=>({...x}));p.seed=(parseInt(String(look.age),10)*.137+look.stature*7.3)%1;p.t=p.seed*30;
  const idle=rig.actions.idle;if(idle)idle.time=p.seed*idle.getClip().duration;
  // Where each bone-hung piece sits: the bone's bind frame seen from the wearer, turned back upright.
  root.updateWorldMatrix(true,false);rig.model.updateWorldMatrix(true,false);
  const skel=p.meshes.Body?.skeleton;
  for(const piece of p.pieces){
   const bone=bones[HANGS[piece.piece]];if(!bone||!skel)continue;
   const i=skel.bones.indexOf(bone);if(i<0)continue;
   m1.copy(root.matrixWorld).invert().multiply(rig.model.matrixWorld).multiply(m2.copy(skel.boneInverses[i]).invert());   // the bone at bind, in the wearer's frame
   m1.setPosition(0,0,0);piece.fit=m1.clone().invert();
  }
  return look;
 }

 // ---- Each frame, each person ----
 const keep=(p,bone,pos=false)=>{let s=p.saved[p.savedN++];if(!s)p.saved.push(s={bone:null,q:new T.Quaternion(),v:new T.Vector3(),pos:false});s.bone=bone;s.q.copy(bone.quaternion);s.pos=pos;if(pos)s.v.copy(bone.position);};
 // The mixer only rewrites a bone when its clip value changes, so last frame's poses are undone first.
 function restore(p){for(let i=p.savedN-1;i>=0;i--){const s=p.saved[i];s.bone.quaternion.copy(s.q);if(s.pos)s.bone.position.copy(s.v);}p.savedN=0;}
 const turn=(p,bone,axis,ang)=>{if(!bone||!(Math.abs(ang)>1e-4))return;keep(p,bone);M.turn(bone,axis,ang);};
 const dirOf=(out,side,d)=>out.set(side*d[0],d[1],d[2]).normalize().applyQuaternion(rq);
 function lower(p,metres){if(!(Math.abs(metres)>1e-4))return;keep(p,p.bones.Hips,true);p.bones.Hips.position.y-=metres*p.unit;}
 function applyPose(p,pose,w){
  if(!pose||!(w>.003))return;
  const {bones}=p;
  if(pose.drop){if(pose.leg)lower(p,pose.drop*w);else p.dip+=pose.drop*w;}
  if(pose.lean){turn(p,bones.Spine,X,pose.lean*.5*w);turn(p,bones.Spine1,X,pose.lean*.5*w);}
  if(pose.roll){turn(p,bones.Spine,Z,pose.roll*.5*w);turn(p,bones.Spine1,Z,pose.roll*.5*w);}
  if(pose.twist){turn(p,bones.Spine,Y,pose.twist*.4*w);turn(p,bones.Spine2,Y,pose.twist*.6*w);}
  for(const [limb,upName,midName,endName,wt] of [['leg','UpLeg','Leg','Foot',pose.legW??1],['arm','Arm','ForeArm','Hand',pose.armW??1]]){
   const set=pose[limb];if(!set)continue;
   for(const s of ['L','R']){
    const d=set[s];if(!d)continue;
    const side=s==='L'?'Left':'Right',up=bones[side+upName],mid=bones[side+midName],end=bones[side+endName];if(!up||!mid||!end)continue;
    keep(p,up);M.aim(up,mid,dirOf(e,s==='L'?1:-1,d[0]),wt*w);keep(p,mid);M.aim(mid,end,dirOf(e,s==='L'?1:-1,d[1]),wt*w);
   }
  }
  if(pose.head){const hw=(pose.headW??.6)*w;turn(p,bones.Head,X,pose.head[0]*hw);turn(p,bones.Head,Y,pose.head[1]*hw);}
  if(pose.eyes)p.shut=Math.max(p.shut,pose.eyes*w);
  if(pose.chew)p.chew=Math.max(p.chew,pose.chew*w);
 }
 function weights(p,want,dt){
  // Legs first: their three weights always add up to one, or the mixer blends in the rest pose.
  const k=1-Math.exp(-dt*9);let total=0;
  for(const name of ['idle','walk','run']){const en=action(p,name);en.w+=((want[name]??0)-en.w)*k;total+=en.act?en.w:0;}
  for(const [name,en] of p.acts){
   if(!en.act)continue;
   const base=name==='idle'||name==='walk'||name==='run';
   if(!base)en.w+=((want[name]??0)-en.w)*(1-Math.exp(-dt*5));
   const w=base?en.w/(total||1):en.w;
   if(w>.004){if(!en.playing){en.act.reset().play();en.playing=true;if(name==='walk'||name==='run')en.act.timeScale=0;else if(!base)en.act.time=((p.seed*7.31+time*.013)%1)*en.act.getClip().duration;else en.act.time=p.seed*en.act.getClip().duration;}en.act.setEffectiveWeight(w);}
   else if(en.playing){en.act.stop();en.playing=false;en.w=0;}
  }
 }
 function place(p,kind,color){
  const B=batch(kind);if(!B)return null;
  let it=p.inst[p.instN++];if(!it)p.inst.push(it={B:null,m:new T.Matrix4(),color:0});
  it.B=B;it.color=color;return it.m;
 }
 const handOf=(p,side,out)=>{const h=p.bones[side+'HandMiddle1']??p.bones[side+'Hand'];return h?h.getWorldPosition(out):null;};
 function pieces(p,st,S,held){
  p.instN=0;const {bones}=p,sway=Math.sin(p.phase*Math.PI*4)*Math.min(1,p.v)*.035;
  for(const piece of p.pieces){
   const how=HANGS[piece.piece];
   if(how==='hips'){
    const skirt=piece.piece==='skirt',len=(piece.long??(skirt?.86:.3))*S,wide=(skirt?1.16:1.04)*(1+(p.look.build.hips-1)*.8)*S,m=place(p,piece.piece,piece.color);if(!m)continue;
    bones.Hips.getWorldPosition(a);a.addScaledVector(Y,.105*S);
    // Cloth trails a walker and swings with the step.
    q1.setFromAxisAngle(X,-Math.min(.1,p.v*.045)*(skirt?1:.6)).premultiply(q2.setFromAxisAngle(Z,sway)).premultiply(rq);
    m.compose(a,q1,e.set(wide,len,wide*(skirt?1.12:1)));
   }else if(piece.fit){
    const bone=bones[how],m=place(p,piece.piece,piece.piece==='bun'||piece.piece==='braid'?hairHex(p):piece.color);if(!m)continue;
    bone.updateWorldMatrix(true,false);m.copy(bone.matrixWorld).multiply(piece.fit);
    if(piece.piece==='braid'||piece.piece==='bun')m.multiply(m2.makeScale(1/p.headScale,1/p.headScale,1/p.headScale));
   }
  }
  for(const h of held){
   const m=place(p,h.kind,h.color);if(!m)continue;
   if(h.kind==='stool'){a.copy(p.root.position);a.y=st.groundY??a.y;m.compose(a.addScaledVector(Z,-.03*S),rq,e.set(S,S*.98,S));continue;}
   if(!handOf(p,h.side??'Right',a))continue;
   if(h.kind==='phone'){bones.Head.getWorldPosition(b);m.lookAt(a,b,UP).setPosition(a);m.scale(e.set(S,S,S));continue;}
   if(h.kind==='umbrella')q1.setFromAxisAngle(X,.1).premultiply(rq);else if(h.kind==='jhola')q1.setFromAxisAngle(X,sway*2.4).premultiply(q2.setFromAxisAngle(UP,p.root.rotation.y));else q1.copy(rq);
   m.compose(a,q1,e.set(S,S,S));
  }
 }
 const hairHex=p=>{const h=p.look.hair,g=p.look.grey,lum=.3*h[0]+.5*h[1]+.2*h[2];return col.setRGB(mix(h[0],.34+lum,g),mix(h[1],.35+lum,g),mix(h[2],.37+lum,g)).getHex();};

 function animate(rig,root,st={},dt=0){
  if(!on())return false;
  const p=byRig.get(rig)??adopt(rig,root);if(!p)return false;
  const t0=now();
  restore(p);dt=clamp(dt,0,.1);p.t+=dt;p.dip=0;p.shut=0;p.chew=0;
  const {bones,look}=p,S=look?.stature??(root.scale.y||1),c0=cal[p.kind];
  const live=p.live||st.live===true,car=st.car===undefined?carNow:st.car;
  // Knocked over by the player's car, or stepping back from it.
  if(car&&st.reacts&&!p.fall){
   const near=closePass(car,root.position);
   if(near?.hit){
    p.fall=startFall({speed:car.speed,dirX:near.x*.7+Math.sin(car.heading)*car.dir,dirZ:near.z*.7+Math.cos(car.heading)*car.dir,facing:st.heading??root.rotation.y,seed:p.seed});
    stat.falls++;if(st.actor){st.actor.fallen=true;st.actor.speed=0;}p.startle=p.t+1;
   }else if(near){p.dodge.x=near.x;p.dodge.z=near.z;p.dodge.u=Math.max(p.dodge.u,near.urgency);p.dodge.until=p.t+.8;p.startle=p.t+1.1;p.lookAt.set(car.x,(st.groundY??root.position.y)+1,car.z);p.lookUntil=p.t+1.8;}
  }
  let fp=null;
  if(p.fall){stepFall(p.fall,dt);fp=fallPose(p.fall);if(st.actor){st.actor.fallen=!p.fall.done&&p.fall.phase!=='walkback';st.actor.speed=0;}if(p.fall.done){p.fall=null;fp=null;}}
  // Horns and crashes nearby.
  for(const ev of events){
   if(ev.seen.has(p))continue;const d=Math.hypot(ev.x-root.position.x,ev.z-root.position.z);
   if(d>(ev.type==='horn'?PEOPLE.hornRange:PEOPLE.crashRange))continue;
   ev.seen.add(p);p.lookAt.set(ev.x,root.position.y+(ev.type==='horn'?1:.8),ev.z);p.lookUntil=p.t+(ev.type==='horn'?2.2:4.5);p.startle=p.t+(ev.type==='horn'?.9:1.8);
   if(ev.type==='horn'&&d<PEOPLE.hornRange*.6&&!st.player)p.flinch=p.t+.55;
  }
  // What they are doing.
  let name=fp?null:st.talk?'talk':activityOf(st.activity);
  if(name==='walk')name=null;
  const raining=(st.rain??rain)>.25&&st.outdoors!==false&&!st.player&&look;
  if(!name&&raining)name=look.umbrella?'umbrella':'shelter';
  if(!name&&look?.carry&&!fp)name='carry';
  const act=name?ACTIVITY[name]:null;
  // Legs.
  const speed=fp?fp.walking:act?.still?0:Math.max(0,st.speed??0);
  p.v+=clamp(speed-p.v,-7*dt,5*dt);   // nobody starts or stops in a frame
  const g=gait(p.v/S,c0,look?.steps??1),heading=st.heading??root.rotation.y,tn=fp?{yaw:p.turn.yaw??heading,twist:0,shuffle:0}:turnInPlace(p.turn,heading,p.v,dt);
  if(st.pitch===undefined)root.rotation.set(0,tn.yaw,0);else root.rotation.y=tn.yaw;
  const want={idle:g.idle,walk:g.walk,run:g.run};
  if(tn.shuffle&&g.walk<.4){want.walk=.4*tn.shuffle;want.idle=1-want.walk;want.run=0;}
  if(p.dodge.until>p.t&&g.walk<.45){want.walk=.45;want.idle=.55;want.run=0;}
  p.phase=(p.phase+Math.max(g.cycle,tn.shuffle||p.dodge.until>p.t?1.25/(c0.walk?.duration??1.2):0)*dt)%1;
  p.effort=clamp(p.effort+(p.v>2.6?dt*.3:-dt*.06));
  // An activity's clip, or now and then a small one while waiting.
  let clip=act?.clip??null;
  if(Array.isArray(clip))clip=clip[Math.floor(p.seed*clip.length+Math.floor(p.t/9))%clip.length];
  if(!clip&&act?.idle&&!fp){if(p.t>p.idleUntil){p.idleClip=p.idleClip?null:act.idle[Math.floor(Math.random()*act.idle.length)];p.idleUntil=p.t+(p.idleClip?3.2:act.every*(.6+Math.random()*.8));}clip=p.idleClip;}
  if(clip&&!action(p,clip).act)clip=null;
  for(const [n] of p.acts)if(n!=='idle'&&n!=='walk'&&n!=='run')want[n]=n===clip?PEOPLE.over:0;
  if(clip)want[clip]=PEOPLE.over;
  weights(p,want,dt);
  for(const n of ['walk','run']){const en=p.acts.get(n),cc=c0[n];if(en?.playing&&cc)en.act.time=((p.phase+cc.contact)%1)*cc.duration;}
  rig.mixer.update(dt);
  rig.info.clip=clip?'talk':g.run>.5?'run':g.walk>.35?'walk':'idle';
  // The body's own axes, then where it is.
  root.updateWorldMatrix(true,false);
  if(p.dodge.until>p.t||p.dodge.off>.002){p.dodge.off+=((p.dodge.until>p.t?p.dodge.u*.38:0)-p.dodge.off)*(1-Math.exp(-dt*(p.dodge.until>p.t?9:3)));root.position.x+=p.dodge.x*p.dodge.off;root.position.z+=p.dodge.z*p.dodge.off;if(p.dodge.off<.003)p.dodge.u=0;}
  if(fp){
   root.position.x+=fp.x;root.position.z+=fp.z;
   if(fp.tilt>.001){ax.set(Math.cos(fp.dir),0,-Math.sin(fp.dir));root.quaternion.setFromAxisAngle(UP,tn.yaw).premultiply(q1.setFromAxisAngle(ax,fp.tilt));root.position.y+=.11*Math.sin(fp.tilt)*S;}
  }
  root.updateWorldMatrix(true,false);root.getWorldQuaternion(rq);X.set(1,0,0).applyQuaternion(rq);Y.set(0,1,0).applyQuaternion(rq);Z.set(0,0,1).applyQuaternion(rq);
  // Poses over the clips: the activity (fading from the last one), then whatever has just happened to them.
  const poseName=fp?null:st.pose??act?.pose??null;
  if(poseName!==p.poseA){p.poseB=p.poseA;p.poseBW=p.poseW;p.poseA=poseName;p.poseW=0;}
  p.poseW+=(1-p.poseW)*(1-Math.exp(-dt*5));p.poseBW+=(0-p.poseBW)*(1-Math.exp(-dt*6));
  if(tn.twist)applyPose(p,{twist:tn.twist},1);
  if(p.poseB&&p.poseBW>.01)applyPose(p,POSES[p.poseB]?.(p.t,st.poseArg),p.poseBW);
  if(p.poseA)applyPose(p,POSES[p.poseA]?.(p.t,st.poseArg),p.poseW);
  if(p.dodge.off>.01)applyPose(p,{roll:0,lean:-.12,...POSES.wary()},clamp(p.dodge.off/.3));
  if(p.flinch>p.t)applyPose(p,POSES.flinch(),smooth((p.flinch-p.t)/.25));
  if(fp){if(fp.flail>.01)applyPose(p,POSES.flail(p.t),fp.flail);if(fp.limp>.01)applyPose(p,POSES.limp(),fp.limp);if(fp.crouch>.01)applyPose(p,POSES.crouch(),fp.crouch);}
  if(st.fallen){const f=st.fallen;if(f.flail>.01)applyPose(p,POSES.flail(p.t),f.flail);if(f.limp>.01)applyPose(p,POSES.limp(),f.limp);if(f.crouch>.01)applyPose(p,POSES.crouch(),f.crouch);}
  const down=!!fp?.down||!!st.fallen;
  // Looking.
  const looking=p.lookUntil>p.t?p.lookAt:st.look??null;let yaw=0,nod=0,seen=false;
  if(looking&&!down){bones.Head.getWorldPosition(a);const dx=looking.x-a.x,dz=looking.z-a.z;yaw=angle(Math.atan2(dx,dz),tn.yaw+tn.twist);nod=-Math.atan2((looking.y??a.y)-a.y,Math.hypot(dx,dz));seen=true;}
  else if(Number.isFinite(st.lookYaw)&&!down){yaw=st.lookYaw;seen=Math.abs(yaw)>.01;}
  const split=seen?lookSplit(yaw,nod):null,gz=p.gaze,kh=1-Math.exp(-dt*5.5),ke=1-Math.exp(-dt*16);
  gz[0]+=((split?.on?split.head[0]:0)-gz[0])*kh;gz[1]+=((split?.on?split.head[1]:0)-gz[1])*kh;
  if(Math.abs(gz[0])>.004||Math.abs(gz[1])>.004){turn(p,bones.Neck,Y,gz[0]*.35);turn(p,bones.Head,Y,gz[0]*.65);turn(p,bones.Head,X,gz[1]);}
  const startled=p.startle>p.t;
  if(live){
   const t1=now();
   // Eyes: on what they are looking at, else small glances of their own.
   if(p.t>p.glance.at){p.glance.at=p.t+.8+Math.random()*2.6;p.glance.x=(Math.random()-.5)*.3;p.glance.y=(Math.random()-.5)*.12;}
   gz[2]+=((split?.on?split.eye[0]:p.glance.x)-gz[2])*ke;gz[3]+=((split?.on?split.eye[1]:p.glance.y)-gz[3])*ke;
   for(const eye of [bones.LeftEye,bones.RightEye]){turn(p,eye,Y,gz[2]);turn(p,eye,X,gz[3]);}
   // Breath, faster after a run.
   const breath=Math.sin(p.t*(1.5+p.seed*.5+p.effort*3.2));
   turn(p,bones.Spine2,X,-(.012+.02*p.effort)*breath);bones.Spine2.scale.setScalar(1+(.008+.012*p.effort)*breath);
   // Face.
   const f=p.face;let i=0;
   const expr=FACES[down?'hurt':startled?'startled':st.face??act?.face??'neutral']??FACES.neutral,kf=1-Math.exp(-dt*(startled?16:6));
   const open=p.shut>0?p.shut:Math.max(blink(p.blink,dt),expr.eyeBlinkLeft??0);
   let mo=null;
   if(p.speech){p.speech.t+=dt;if(p.speech.t>p.speech.track.duration+.2)p.speech=null;else mo=mouthAt(p.speech.track,p.speech.t,mouth);}
   if(!mo&&(act?.mouth==='talk'||st.talk))mo=babble(p.t,p.seed*40,mouth);
   if(!mo&&p.chew>0){mouth.jaw=p.chew*(.12+.16*(Math.sin(p.t*9)*.5+.5));mouth.round=0;mouth.wide=0;mouth.close=0;mo=mouth;}
   for(const key of FACE_KEYS){
    let v=expr[key]??0;
    if(key==='eyeBlinkLeft'||key==='eyeBlinkRight')v=open;
    else if(mo){if(key==='jawOpen')v=Math.max(v,mo.jaw*.62);else if(key==='mouthFunnel')v=mo.round*.7;else if(key==='mouthPucker')v=mo.round*.35;else if(key==='mouthStretchLeft'||key==='mouthStretchRight')v=Math.max(v,mo.wide*.45);else if(key==='mouthClose')v=mo.close*.25;else if(key==='mouthPressLeft'||key==='mouthPressRight')v=Math.max(v,mo.close*.55);}
    f[i]=key.startsWith('eyeBlink')||mo&&MOUTH.includes(key)?v:f[i]+(v-f[i])*kf;i++;
   }
   for(const mm of p.morphs){if(!mm.mesh.visible)continue;const inf=mm.mesh.morphTargetInfluences;for(let k=0;k<f.length;k++)if(mm.index[k]>=0)inf[mm.index[k]]=f[k];}
   p.faceOn=true;
   // Weight from foot to foot while standing, and feet on the ground they are over.
   const standing=g.idle>.92&&!poseName&&!fp&&!down;
   feet(p,st,S,standing?Math.sin(p.t*(.5+p.seed*.25)+p.seed*9)*.022*S:0,dt);
   stat.nearSum+=now()-t1;
  }else{
   if(p.faceOn){p.faceOn=false;p.face.fill(0);for(const mm of p.morphs){const inf=mm.mesh.morphTargetInfluences;for(const k of mm.index)if(k>=0)inf[k]=0;}bones.Spine2.scale.setScalar(1);}
   if(p.dip>0)feet(p,st,S,0,dt);
  }
  // What they hold, and what hangs on them.
  const held=[];
  if(act?.prop&&!fp&&(p.poseW>.5||act.clip))held.push({kind:act.prop,color:act.prop==='umbrella'?look?.umbrellaColor??0x1d1f26:act.prop==='jhola'?look?.accent2??0x8a6a4c:act.prop==='cup'?0xcfd2d6:act.prop==='stool'?0xb08a4e:act.prop==='plate'?0xd9d6cf:0x15161a,side:act.prop==='plate'?'Left':'Right'});
  if(look||held.length)pieces(p,st,S,held);else p.instN=0;
  p.dist=cam.distanceToSquared(root.position);p.seen=frameNo;
  stat.sum+=now()-t0;
  return true;
 }
 // Hips shifted sideways and/or dropped, with each foot kept where the ground is under it.
 const GY=(st,x,z)=>st.ground?st.ground(x,z):null;
 function feet(p,st,S,shift,dt){
  const {bones}=p,g0=GY(st,p.root.position.x,p.root.position.z),dip=p.dip*S,k=1-Math.exp(-dt*14);
  const L=bones.LeftFoot,R=bones.RightFoot;let dl=0,dr=0;
  if(g0!==null&&!st.air){L.getWorldPosition(a);R.getWorldPosition(b);dl=GY(st,a.x,a.z)-g0;dr=GY(st,b.x,b.z)-g0;if(!(Math.abs(dl)<.45&&Math.abs(dr)<.45))dl=dr=0;}
  p.ik[0]+=(dl-p.ik[0])*k;p.ik[1]+=(dr-p.ik[1])*k;p.ik[2]+=(shift-p.ik[2])*k;
  const low=clamp(Math.min(p.ik[0],p.ik[1]),-.3,.22)-dip,side=p.ik[2];
  if(Math.abs(low)<.004&&Math.abs(side)<.003&&Math.abs(p.ik[0])<.004&&Math.abs(p.ik[1])<.004)return;
  L.getWorldPosition(a).y+=p.ik[0];R.getWorldPosition(b).y+=p.ik[1];L.getWorldQuaternion(q1);R.getWorldQuaternion(q2);
  ta.copy(a);tb.copy(b);qa.copy(q1);qb.copy(q2);
  const hips=bones.Hips;keep(p,hips,true);hips.getWorldPosition(c);c.addScaledVector(UP,low).addScaledVector(X,side);hips.parent.worldToLocal(c);hips.position.copy(c);
  for(const [side2,target,q] of [['Left',ta,qa],['Right',tb,qb]]){
   const up=bones[side2+'UpLeg'],mid=bones[side2+'Leg'],end=bones[side2+'Foot'];keep(p,up);keep(p,mid);keep(p,end);
   M.reach(up,mid,end,target,X);
   // The foot keeps the angle it had, tipped to the slope under it.
   end.parent.getWorldQuaternion(rqTemp);end.quaternion.copy(rqTemp.invert().multiply(q));
   if(g0!==null){const slope=(GY(st,target.x+Z.x*.12,target.z+Z.z*.12)-GY(st,target.x-Z.x*.08,target.z-Z.z*.08))/.2;if(Math.abs(slope)>.02&&Math.abs(slope)<.6)M.turn(end,X,-Math.atan(slope));}
  }
 }
 const rqTemp=new T.Quaternion(),ta=new T.Vector3(),tb=new T.Vector3(),qa=new T.Quaternion(),qb=new T.Quaternion();

 function say(){
  const n=Math.max(1,stat.frames);
  gfx.report('people',{ready:on(),people:stat.drawn,pieces:stat.pieces,batches:Object.values(batches).filter(B=>B.mesh.visible).length,ms:+(stat.sum/n).toFixed(3),falls:stat.falls,...(broken?{why:broken}:{})});
  gfx.report('alive',{ready:liveCount()>0,near:stat.near,of:liveCount(),ms:+(stat.nearSum/n).toFixed(3)});
  stat.sum=stat.nearSum=stat.frames=0;
 }
 say();gfx.onLevel(say);

 const api={
  group,on,dress,animate,
  person:rig=>byRig.get(rig)??null,
  // Once a frame, before drawing: who is near enough to be alive next frame, and the pieces everyone wears.
  frame(camera){
   frameNo++;time=now()/1000;
   if(testCam&&camera){camera.position.set(testCam[0],testCam[1],testCam[2]);camera.lookAt(testCam[3],testCam[4],testCam[5]);camera.updateMatrixWorld();}
   if(camera)cam.copy(camera.position);
   for(const k in batches)batches[k].n=0;
   const shown=[];let pieceCount=0;
   for(const p of persons){
    let o=p.root,vis=p.seen>=frameNo-2;for(let i=0;vis&&o&&i<4;i++,o=o.parent)vis=o.visible;
    if(!vis){p.live=false;continue;}
    shown.push(p);
    for(let i=0;i<p.instN;i++){const it=p.inst[i],B=it.B;if(B.n>=PEOPLE.batch)continue;B.mesh.setMatrixAt(B.n,it.m);B.mesh.setColorAt(B.n,col.setHex(it.color));B.n++;pieceCount++;}
   }
   for(const k in batches){const B=batches[k];B.mesh.count=B.n;B.mesh.visible=B.n>0;if(B.n){B.mesh.instanceMatrix.needsUpdate=true;if(B.mesh.instanceColor)B.mesh.instanceColor.needsUpdate=true;}}
   const want=liveCount(),range=PEOPLE.range*PEOPLE.range;
   shown.sort((u,v)=>u.dist-v.dist);shown.forEach((p,i)=>{p.live=i<want&&p.dist<range;});
   stat.drawn=shown.length;stat.near=shown.filter(p=>p.live).length;stat.pieces=pieceCount;stat.frames++;
   events=events.filter(ev=>time-ev.at<1.2);
   if(frameNo%30===0)say();
  },
  // The player's car this frame (null on foot): people keep clear of it, or are knocked over by it.
  car(body,dt){
   if(!body){carNow=carWas=null;return;}
   const speed=carWas&&dt>0?Math.min(40,Math.hypot(body.x-carWas.x,body.z-carWas.z)/dt):0;
   const dir=carWas&&(body.x-carWas.x)*Math.sin(body.heading)+(body.z-carWas.z)*Math.cos(body.heading)<0?-1:1;
   carNow={x:body.x,z:body.z,heading:body.heading,width:body.width,length:body.length,dir,speed:carNow?mix(carNow.speed,speed,.5):speed};carWas={x:body.x,z:body.z};
  },
  weather(r){rain=r??0;},
  // Something everyone nearby notices: 'horn' or 'crash' at x, z.
  event(type,x,z){if(events.length<8&&!events.some(ev=>ev.type===type&&time-ev.at<.5))events.push({type,x,z,at:time,seen:new WeakSet()});},
  // A line being spoken by whoever `rig` is. rate: the voice's speed (1 = ordinary).
  speak(rig,text,{rate=1}={}){const p=byRig.get(rig);if(p)p.speech={track:speechTrack(text,{cps:14*rate}),t:-.12};},
  // The speech engine has reached this letter of the line.
  speakAt(rig,charIndex){const p=byRig.get(rig);if(p?.speech)p.speech.t=timeOfChar(p.speech.track,charIndex);},
  hush(rig){const p=byRig.get(rig);if(p)p.speech=null;},
  // ---- For checks (tools/check-people.py) ----
  // Whoever is drawn says so, with or without the feature, so a check can find them and aim a camera.
  track(id,root,rig){tracked.set(id,{root,rig,feet:null});},
  list(){const out=[];for(const [id,t] of tracked){let o=t.root,vis=true;for(let i=0;vis&&o&&i<4;i++,o=o.parent)vis=o.visible;if(!vis||t.rig?.info?.state!=='ready')continue;
    t.feet??=['LeftFoot','RightFoot','LeftToeBase','RightToeBase'].map(n=>{let f=null;t.rig.model.traverse(b=>{if(b.isBone&&bare(b.name)===n)f=b;});return f;});
    out.push({id,x:t.root.position.x,y:t.root.position.y,z:t.root.position.z,yaw:t.root.rotation.y,clip:t.rig.info.clip,jaw:+(byRig.get(t.rig)?.face[FACE_KEYS.indexOf('jawOpen')]??0).toFixed(2),speech:!!byRig.get(t.rig)?.speech,fall:byRig.get(t.rig)?.fall?.phase??null,live:!!byRig.get(t.rig)?.live,feet:t.feet.map(f=>f?f.getWorldPosition(new T.Vector3()).toArray().map(v=>+v.toFixed(4)):null)});}
   return {car:carNow,people:out};},
  // Park the camera: six world numbers, or {id, eye:[left,up,ahead], at:[left,up,ahead]} in that person's own frame, fixed where they stand now.
  testCamera(v){
   if(Array.isArray(v)&&v.length===6){testCam=v;return true;}
   const t=v&&tracked.get(v.id);if(!t){testCam=null;return false;}
   const yaw=v.yaw??t.root.rotation.y,s=Math.sin(yaw),c2=Math.cos(yaw),p=t.root.position,w=q=>[p.x+q[0]*c2+q[2]*s,p.y+q[1],p.z-q[0]*s+q[2]*c2];
   testCam=[...w(v.eye),...w(v.at)];return true;},
  // The same calls a spoken line and a collision make, for a person picked by a check.
  testSay(id,text){const t=tracked.get(id),p=t&&byRig.get(t.rig);if(!p)return false;api.speak(t.rig,text);p.lookAt.copy(cam);p.lookUntil=p.t+text.length/12+1;return true;},
  testHit(id,speed=6,yaw=0){const t=tracked.get(id),p=t&&byRig.get(t.rig);if(!p)return false;p.fall=startFall({speed,dirX:Math.sin(yaw),dirZ:Math.cos(yaw),facing:t.root.rotation.y,seed:p.seed});stat.falls++;return true;},
  snapshot(){return {cal,people:[...persons].filter(p=>p.seen>=frameNo-2).map(p=>({id:p.id,kind:p.kind,live:p.live,x:+p.root.position.x.toFixed(2),y:+p.root.position.y.toFixed(2),z:+p.root.position.z.toFixed(2),yaw:+p.root.rotation.y.toFixed(2),v:+p.v.toFixed(2),phase:+p.phase.toFixed(3),clip:p.rig.info.clip,pose:p.poseA,fall:p.fall?.phase??null,garb:p.look?.garb,age:p.look?.age,pieces:p.pieces.map(x=>x.piece),outfit:p.look?.outfit,
    feet:['LeftFoot','RightFoot'].map(n=>{const w=p.bones[n].getWorldPosition(new T.Vector3());return [+w.x.toFixed(3),+w.y.toFixed(3),+w.z.toFixed(3)];})}))};},
 };
 return api;
}
