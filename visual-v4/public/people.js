// People who look and move like different people ('people', 'alive'), on the two rigged bodies the game has.
//   people   every level. A look per person from their id (people-look.js): one of the four outfit layers each
//            body carries, tints, skin tone matched across head and arms, hair colour and greying and facial hair
//            through a mask on the head texture, a build (garments let out along their normals, head size,
//            shoulder width, stature); cloth worn over it (a sari's pallu, dupatta, shawl, apron, tie) drawn on
//            the garment's own surface and lifted off it, so it bends with the body and costs no draw call; and
//            attached pieces (tunic hem and sari skirt that open round the stride, apron front, bun, braid, cloth
//            bag, umbrella, cup, phone, plate, cane stool) as one instanced batch per kind, so pieces cost the
//            same draw calls for one person or thirty.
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
import {GAIT,gait,strideSpeed,contactPhase,turnInPlace,speechTrack,timeOfChar,mouthAt,babble,startFall,stepFall,fallPose,clearOf,closePass,ACTIVITY,activityOf,POSES,FACES,blink,lookSplit,angle} from './people-motion.js';

// The one set of people effects for the page; place-mode.js and walking.js find it here (null: as before).
export const peopleHub={fx:null};
export const PEOPLE={near:{low:0,balanced:0,detail:4,cinematic:6},range:12,batch:32,over:3,
 // How often someone is posed again, by how far off they are: [metres, seconds]. Nearer than the first, every frame.
 rest:{low:[[5,.024],[13,.036],[24,.055]],balanced:[[5,.024],[13,.036],[24,.055]],detail:[[14,.022],[24,.036]],cinematic:[[18,.022],[28,.036]]},hornRange:14,crashRange:26,belly:{male:1.07,female:1.09}};
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v,mix=(a,b,t)=>a+(b-a)*t,smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
const bare=n=>n.replace(/^mixamorig[:_]?/i,'').replace(/[\s_]/g,'');
const UPPER=/^(Spine1|Spine2|Neck|Head|(Left|Right)(Shoulder|Arm|ForeArm|Hand.*))$/;
const SHOWN={tee:['Top_tee','Skin_tee','Trousers','Shoes'],shirt:['Top_shirt','Skin_shirt','Trousers','Shoes'],formal:['Outfit_formal','Skin_formal'],original:['Outfit_original','Skin_original']};
const MOUTH=['jawOpen','mouthFunnel','mouthPucker','mouthStretchLeft','mouthStretchRight','mouthClose','mouthPressLeft','mouthPressRight'];
const FACE_KEYS=[...new Set(['eyeBlinkLeft','eyeBlinkRight',...MOUTH,...Object.values(FACES).flatMap(f=>Object.keys(f))])];

// ---- Skeleton maths (exported for the tests) ----
export function createRigMath(T){
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),d=new T.Vector3(),f=new T.Vector3(),n=new T.Vector3(),qp=new T.Quaternion(),q1=new T.Quaternion(),q2=new T.Quaternion(),id=new T.Quaternion();
 // Where a bone is and which way it is turned, from the local values alone: posing one arm asks a dozen times,
 // and rebuilding every matrix above it each time was most of the cost.
 function rot(o,out){out.copy(o.quaternion);for(let p=o.parent;p;p=p.parent)out.premultiply(p.quaternion);return out;}
 function pos(o,out){out.copy(o.position);for(let p=o.parent;p;p=p.parent)out.multiply(p.scale).applyQuaternion(p.quaternion).add(p.position);return out;}
 // Rotate a bone by a rotation given in the world.
 function world(bone,q){rot(bone.parent,qp);q2.copy(qp).invert().multiply(q).multiply(qp);bone.quaternion.premultiply(q2);}
 function turn(bone,axis,ang){q1.setFromAxisAngle(axis,ang);world(bone,q1);}
 // Point the bone at its child along `dir` (world, unit), by weight.
 function aim(bone,child,dir,w=1){pos(bone,a);pos(child,b);b.sub(a).normalize();q1.setFromUnitVectors(b,dir);if(w<1)q1.slerp(id.identity(),1-w);world(bone,q1);}
 // Two bones and an end: bend the middle joint and swing the upper one so the end reaches `target` (world).
 // The joint keeps bending the way it already bends; `hint` (world) is the hinge a straight limb bends about.
 function reach(up,mid,end,target,hint){
  pos(up,a);pos(mid,b);pos(end,c);
  const lab=a.distanceTo(b),lcb=b.distanceTo(c),lat=clamp(a.distanceTo(target),.02,lab+lcb-1e-4);
  const ac=d.copy(c).sub(a).normalize(),ab=b.sub(a).normalize();
  n.crossVectors(ac,ab);if(n.lengthSq()<1e-8)n.copy(hint).negate();n.normalize();
  const bc=c.sub(a).sub(f.copy(ab).multiplyScalar(lab)).normalize();   // c - b, with b rebuilt from a + ab*lab
  const acab0=Math.acos(clamp(ac.dot(ab),-1,1)),babc0=Math.acos(clamp(-ab.dot(bc),-1,1));
  const acab1=Math.acos(clamp((lcb*lcb-lab*lab-lat*lat)/(-2*lab*lat),-1,1)),babc1=Math.acos(clamp((lat*lat-lab*lab-lcb*lcb)/(-2*lab*lcb),-1,1));
  turn(up,n,acab1-acab0);turn(mid,n,babc1-babc0);
  pos(end,c);pos(up,a);
  q1.setFromUnitVectors(c.sub(a).normalize(),d.copy(target).sub(a).normalize());world(up,q1);
 }
 return {rot,pos,world,turn,aim,reach};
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
 const lathe=(pts,seg,deep)=>{const g=new T.LatheGeometry(pts.map(p=>new T.Vector2(p[0],p[1])),seg);g.scale(1,1,deep);return g;};
 // Cloth hanging round the legs: rows of [how far down 0..1, half width, half depth]. The vertex shader lets it out
 // to its length and pushes front and back clear of the knees and shins (HANG_GLSL); uv carries what it needs.
 function drape(rows,arc=Math.PI,seg=24,down=12){
  const pos=[],nor=[],uv=[],idx=[];
  for(let j=0;j<=down;j++){
   const t=j/down;let k=0;while(k<rows.length-2&&t>rows[k+1][0])k++;
   const A=rows[k],B=rows[k+1],u=clamp((t-A[0])/(B[0]-A[0])),rx=mix(A[1],B[1],u),rz=mix(A[2],B[2],u);
   for(let i=0;i<=seg;i++){const an=-arc+2*arc*i/seg,s=Math.sin(an),c=Math.cos(an),l=Math.hypot(s/rx,c/rz);pos.push(s*rx,-t,c*rz);nor.push(s/rx/l,.08,c/rz/l);uv.push(c,rz);}
  }
  for(let j=0;j<down;j++)for(let i=0;i<seg;i++){const q=j*(seg+1)+i;idx.push(q,q+seg+1,q+1,q+1,q+seg+1,q+seg+2);}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);return g;
 }
 const at=(g,x,y,z)=>{g.translate(x,y,z);return g;};
 return {
  // A tunic below the edge of the shirt it belongs to: starts just inside that edge.
  hem:drape([[0,.16,.112],[.05,.2,.164],[1,.213,.168]]),
  // A sari's skirt or a school one: from the waist, over the hips, straight down.
  skirt:drape([[0,.146,.112],[.045,.19,.166],[.18,.205,.174],[.6,.204,.166],[1,.214,.172]]),
  // The lower half of an apron: the front of a skirt.
  flap:drape([[0,.18,.15],[.12,.2,.178],[1,.212,.182]],1.2,14),
  bun:merge([at(new T.SphereGeometry(.036,10,8),0,.036,-.112),at(new T.TorusGeometry(.03,.019,8,16).rotateX(.25),0,.036,-.122),at(new T.TorusGeometry(.012,.013,6,10).rotateX(.25),0,.038,-.138)]),
  braid:merge(Array.from({length:10},(_,i)=>at(new T.SphereGeometry(mix(.027,.013,i/9),7,5).scale(1,1.15,.72),(i%2?1:-1)*.007,.19-i*.034,i<2?-.128-i*.014:-.149))),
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
// piece -> the bone it follows in its bind frame ('legs': hangs from the waist round the legs). What is held or
// stood on is placed by hand.
const HANGS={hem:'legs',skirt:'legs',flap:'legs',bun:'Head',braid:'Spine2'},SHADOW=new Set(['hem','skirt','umbrella','stool']);
// Where each hanging piece starts (up from the hip joint, forward of it) and how long it is, metres.
const DRAPE={male:{hem:[.118,.022,.3],flap:[.165,.018,.5]},female:{hem:[.014,-.018,.3],skirt:[.13,-.016,.86],flap:[.13,-.008,.5]}};
// Cloth worn over a garment, as regions of its surface in the bind pose: how far inside the region a point is.
// h is the height brought to the male body's, ax how far from the middle. Shawl, pallu, dupatta, apron, tie, waistcoat.
export const WRAPS={shawl:{n:1,lift:.016},pallu:{n:2,lift:.01},dupatta:{n:3,lift:.011},apron:{n:4,lift:.006},tie:{n:5,lift:.004},waistcoat:{n:6,lift:.007}};
const WRAP_GLSL=`
uniform vec4 gbWrap;
float gbCover(vec3 p){
float k=gbWrap.x;if(k<.5)return -1.;
float h=p.y*gbWrap.y,ax=abs(p.x),f=smoothstep(-.04,.04,p.z+gbWrap.w);
if(k<1.5){float low=h-(1.2-mix(.13,.05,f)*max(0.,1.-ax/.24));return min(low,mix(1.,ax-(h-1.37)*.42,f));}
if(k<2.5)return f>.5?.095-abs((p.x+.17)*.843-(h-1.)*.538):min(.08-abs(p.x-.115),.3);
if(k<3.5)return f>.5?min(.04-abs(ax-.1),h-1.):min(h-1.41,.19-ax);
if(k<4.5){float low=min(min(1.1-h,h-.62),.215-ax);float bib=min(min(.115-ax,1.37-h),h-1.);float front=max(low,bib);float strap=min(.013-abs(ax-.1),h-1.2);float back=max(.013-abs(ax-(h-1.06)*.24-.01),.014-abs(h-1.085));return f>.5?max(front,strap):back;}
if(k>5.5){float side=min(.212-ax,h-1.);return f>.5?min(side,ax-.007-max(0.,h-1.2)*.3):side;}
return f>.5?min(min(.018+.012*smoothstep(1.42,1.12,h)-ax,h-1.1),1.46-h):-1.;
}
`;
export function createPeople({T,gfx,renderer=null,now=()=>performance.now(),document:doc=globalThis.document}={}){
 const M=createRigMath(T),group=new T.Group();group.name='people-pieces';
 const persons=new Set(),byRig=new WeakMap(),cal={},masks={},upper={},batches={};
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),e=new T.Vector3(),ax=new T.Vector3(),X=new T.Vector3(),Y=new T.Vector3(),Z=new T.Vector3(),rq=new T.Quaternion(),q1=new T.Quaternion(),q2=new T.Quaternion(),m1=new T.Matrix4(),m2=new T.Matrix4(),UP=new T.Vector3(0,1,0),col=new T.Color(),cam=new T.Vector3(),mouth={jaw:0,round:0,wide:0,close:0};
 const tracked=new Map();
 const stat={ms:0,nearMs:0,frames:0,drawn:0,near:0,pieces:0,falls:0,sum:0,nearSum:0,mix:0};let broken='',time=0,carNow=null,carWas=null,rain=0,events=[],frameNo=0,testCam=null,follow=null,byFall=null;
 const aimCam=(v,p,yaw)=>{const s=Math.sin(yaw),c2=Math.cos(yaw),w=q=>[p.x+q[0]*c2+q[2]*s,p.y+q[1],p.z-q[0]*s+q[2]*c2];return [...w(v.eye),...w(v.at)];};
 const on=()=>!broken&&gfx.on('people'),liveCount=()=>gfx.on('alive')?PEOPLE.near[gfx.level]??0:0;

 // ---- Pieces: one instanced batch per kind ----
 let shapes=null;
 function batch(kind){
  let B=batches[kind];if(B)return B;
  shapes??=pieceShapes(T);const geo=shapes[kind];if(!geo)return null;
  const mat=new T.MeshStandardMaterial({roughness:kind==='cup'||kind==='phone'?.35:.86,metalness:kind==='cup'?.6:0,side:T.DoubleSide});
  const mesh=new T.InstancedMesh(geo,mat,PEOPLE.batch);mesh.name=kind==='umbrella'?'people-parasol':'people-'+kind;mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;mesh.castShadow=SHADOW.has(kind);mesh.receiveShadow=true;
  mesh.setColorAt(0,col.set(0xffffff));group.add(mesh);
  if(HANGS[kind]!=='legs')return batches[kind]={mesh,n:0};
  const leg=new T.InstancedBufferAttribute(new Float32Array(PEOPLE.batch*4),4),len=new T.InstancedBufferAttribute(new Float32Array(PEOPLE.batch*4),4);
  geo.setAttribute('gbLeg',leg);geo.setAttribute('gbLen',len);
  mat.onBeforeCompile=sh=>{sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute vec4 gbLeg;attribute vec4 gbLen;').replace('#include <begin_vertex>',HANG_GLSL);};
  mat.customProgramCacheKey=()=>'gb-hang';
  return batches[kind]={mesh,n:0,leg,len};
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
vec3 gbH=mix(gbT*gbHair.rgb,vec3(.36,.355,.35)*(.55+.3*min(gbL,1.7)),gbG);
vec3 gbC=mix(gbT*gbSkin,gbH,gbK.r);
float gbF=clamp(gbK.g*gbFace.x+gbK.b*gbFace.y,0.,.96)*(1.-gbK.r);
gbC=mix(gbC,gbFaceC*(.75+.5*fract(sin(dot(floor(vMapUv*900.),vec2(12.9898,78.233)))*43758.5453)),gbF);
diffuseColor.rgb=mix(gbC,gbT,gbK.a);}
#endif
`;
 // gbLeg: how far forward the knees and shins reach, then how far back. gbLen: length, depth of knee and ankle, width.
 const HANG_GLSL=`
float gbD=-position.y*gbLen.x,gbK=max(gbLen.y,.03),gbA=max(gbLen.z,gbK+.05),gbU=min(gbD/gbK,1.),gbV=clamp((gbD-gbK)/(gbA-gbK),0.,1.);
float gbFr=mix(mix(.1,gbLeg.x,gbU),gbLeg.y,gbV),gbBk=mix(mix(-.1,gbLeg.z,gbU),gbLeg.w,gbV),gbR=uv.y*gbLen.w;
vec3 transformed=vec3(position.x*gbLen.w,-gbD,position.z*gbLen.w);
transformed.y+=.085*smoothstep(.28,.45,gbLeg.x)*smoothstep(0.,.35,gbU)*(1.-gbV)*smoothstep(-.1,.5,uv.x);
transformed.z+=max(0.,gbFr-gbR)*smoothstep(0.,.75,uv.x)-max(0.,-gbBk-gbR)*smoothstep(0.,.75,-uv.x);
`;
 const FAT_GLSL='\ntransformed+=normal*(gbFat.x+gbFat.y*exp(-pow((position.y-gbFat.z)*gbFat.w,2.)))+normal*gbWrap.z*smoothstep(-.004,.016,gbCover(position));gbAt=position;\n';
 const WRAP_FS=`
{float gbC=gbCover(gbAt),gbE=max(fwidth(gbC),.0006),gbM=smoothstep(-gbE,gbE,gbC);
float gbY=clamp(dot(diffuseColor.rgb/max(gbBase,vec3(.02)),vec3(.333)),.5,1.25);
float gbFold=gbWrap.x>3.5?0.:sin((gbWrap.x<1.5?gbAt.y*1.3+abs(gbAt.x)*1.1:gbWrap.x<2.5?gbAt.x*.843-gbAt.y*.57:gbAt.x*2.2)*(gbWrap.x<1.5?70.:150.));
vec3 gbW=mix(gbTrim,gbWrapC,smoothstep(.011,.011+gbE,gbC))*gbY*(1.+.09*gbFold);
diffuseColor.rgb*=1.-.35*smoothstep(-.014,0.,gbC)*(1.-gbM);
diffuseColor.rgb=mix(diffuseColor.rgb,gbW,gbM);}
`;
 // The head carries a solid fall of hair down the back: taken up, it is drawn in against the neck.
 const UP_GLSL='if(gbUp>0.){float gbH=max(texture2D(gbMask,uv).r,smoothstep(-.115,-.135,position.z))*smoothstep(1.535,1.455,position.y)*gbUp;transformed.xz=mix(transformed.xz,vec2(transformed.x*.55,-.07+(transformed.z+.07)*.3),gbH);transformed.y=mix(transformed.y,max(transformed.y,1.45),gbH);}\n';
 // Hair taken up: what hangs below the nape is not drawn, and the strands in front of the ears end at the ear.
 const CUT_FS='\nif(gbAt.y<gbCut+.13*smoothstep(-.11,-.03,gbAt.z))discard;\n';
 // Chain, never overwrite (see gfx-surface.js): whatever the material already had runs first.
 function patch(material,cfg){
  const before=material.onBeforeCompile,ownKey=material.customProgramCacheKey!==T.Material.prototype.customProgramCacheKey?material.customProgramCacheKey:null,beforeKey=before.toString();
  material.onBeforeCompile=function(sh,r){
   before.call(this,sh,r);Object.assign(sh.uniforms,cfg.uniforms);
   if(broken)return;
   try{
    if(cfg.head&&sh.fragmentShader.includes('#include <map_fragment>'))sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D gbMask;uniform vec3 gbSkin;uniform vec4 gbHair;uniform float gbHairL;uniform vec4 gbFace;uniform vec3 gbFaceC;').replace('#include <map_fragment>','#include <map_fragment>'+HEAD_GLSL);
    if(cfg.head&&sh.vertexShader.includes('#include <begin_vertex>'))sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nuniform sampler2D gbMask;uniform float gbUp;').replace('#include <begin_vertex>','#include <begin_vertex>\n'+UP_GLSL);
    if(cfg.fat&&sh.vertexShader.includes('#include <begin_vertex>'))sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nuniform vec4 gbFat;varying vec3 gbAt;'+WRAP_GLSL).replace('#include <begin_vertex>','#include <begin_vertex>'+FAT_GLSL);
    if(cfg.fat&&sh.fragmentShader.includes('#include <map_fragment>'))sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform vec3 gbWrapC;uniform vec3 gbTrim;uniform vec3 gbBase;varying vec3 gbAt;'+WRAP_GLSL).replace('#include <map_fragment>','#include <map_fragment>'+WRAP_FS);
    if(cfg.cut){sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 gbAt;').replace('#include <begin_vertex>','#include <begin_vertex>\ngbAt=position;');sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform float gbCut;varying vec3 gbAt;').replace('#include <map_fragment>',CUT_FS+'#include <map_fragment>');}
   }catch(err){console.warn('People patch skipped',err);}
  };
  material.customProgramCacheKey=function(){return (ownKey?ownKey.call(this):beforeKey)+(broken?'':'|gb'+(cfg.head?'h':'')+(cfg.fat?'f':'')+(cfg.cut?'c':''));};
  material.userData.gbPeople=cfg;material.needsUpdate=true;return material;
 }
 // A patched shader that will not compile must not leave a person undrawn: drop the patches, recompile plain.
 if(renderer){const earlier=renderer.debug.onShaderError;
  renderer.debug.onShaderError=(gl,program,vs,fs)=>{
   if(!broken&&/gbMask|gbFat|gbCut|gbLeg/.test((gl.getShaderSource(fs)||'')+(gl.getShaderSource(vs)||''))){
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
  // Cloning gives every garment its own copy of the one skeleton, and each copy is worked out and sent to the
  // graphics card every frame. They share one here: a person costs one, not five.
  let one=null;for(const m of Object.values(meshes)){const s=m.skeleton;if(!one)one=s;else if(s!==one&&s.bones.length===one.bones.length&&s.bones.every((b,i)=>b===one.bones[i]&&s.boneInverses[i].equals(one.boneInverses[i]))){m.skeleton=one;s.dispose();}}
  root.updateWorldMatrix(true,false);bones.Hips.parent.updateWorldMatrix(true,false);
  const p={rig,root,bones,morphs,meshes,kind:rig.info.kind,look:null,id:null,mats:new Map(),saved:[],savedN:0,t:Math.random()*20,seed:Math.random(),
   acts:new Map(),phase:Math.random(),v:0,turn:{},poseA:null,poseB:null,poseW:0,poseBW:0,gaze:[0,0,0,0],glance:{at:0,x:0,y:0},blink:{},face:new Float32Array(FACE_KEYS.length),faceOn:false,
   speech:null,fall:null,dodge:{x:0,z:0,off:0,until:0,u:0},startle:0,lookUntil:0,lookAt:new T.Vector3(),flinch:0,effort:0,ik:[0,0,0],live:false,dist:1e9,inst:[],instN:0,pieces:[],idleClip:null,idleUntil:0,
   unit:1,shoulder:{L:bones.LeftShoulder?.position.x??0,R:bones.RightShoulder?.position.x??0},headScale:1,held:[],lag:0,px:0,py:0,pz:0};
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
   // The distance the body covers in the clip as recorded is the truth when there is one: in both walks the feet
   // stand still against it. Watching the foot reads a fifth slow, because the hips no longer surge with each step.
   const whole=(name==='run'?rig.info.runSpeed:rig.info.walkSpeed)*rig.model.scale.y*(root.scale.y||1),told=whole>speed*.8&&whole<speed*1.45;
   out[name]={speed:told?whole:speed>.2?speed:name==='run'?3.4:1.25,foot:speed,duration:clip.duration,contact:contactPhase(z)};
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
   const head=mesh.name==='Body',cloth=/^(Top|Trousers|Outfit|Skin)_?/.test(mesh.name);
   if(head||cloth){
    const mask=head&&m.map?.image?headMask(p.kind,m.map.image):null;
    const uniforms=head?{gbMask:{value:mask?.tex??null},gbSkin:{value:new T.Vector3(1,1,1)},gbHair:{value:new T.Vector4(1,1,1,0)},gbHairL:{value:mask?.lum??.02},gbFace:{value:new T.Vector4(0,0,0,0)},gbFaceC:{value:new T.Vector3(.02,.016,.013)},gbUp:{value:0}}:{gbFat:{value:new T.Vector4(0,0,PEOPLE.belly[p.kind]??1.07,3.4)},gbWrap:{value:new T.Vector4()},gbWrapC:{value:new T.Color()},gbTrim:{value:new T.Color()},gbBase:{value:new T.Color()}};
    if(!head||mask)patch(m,{head,fat:!head,uniforms});
   }else if(mesh.name==='Hair')patch(m,{cut:true,uniforms:{gbCut:{value:0}}});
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
     m.color.setRGB(1,1,1);cfg.uniforms.gbUp.value=look.hairUp?1:0;cfg.uniforms.gbSkin.value.set(s[0],s[1],s[2]);
     const base=mask.hair;cfg.uniforms.gbHair.value.set(look.hair[0]/Math.max(base[0],.004),look.hair[1]/Math.max(base[1],.004),look.hair[2]/Math.max(base[2],.004),grey);
     const f=look.facial;cfg.uniforms.gbFace.value.set(f==='beard'?.95:f==='stubble'?.42:0,f==='beard'||f==='moustache'?.88:f==='stubble'?.42:0,0,0);
     const g=f==='stubble'?0:grey*.8;cfg.uniforms.gbFaceC.value.set(mix(look.hair[0]*.55,.2,g),mix(look.hair[1]*.55,.18,g),mix(look.hair[2]*.55,.16,g));
    }else m.color.setRGB(Math.min(s[0],1.8),Math.min(s[1],1.8),Math.min(s[2],1.8));   // no mask: the hair is tinted with the skin, so only a little
   }else if(name==='Hair'){
    const lum=.3*look.hair[0]+.5*look.hair[1]+.2*look.hair[2],to=[mix(look.hair[0],.26+lum,grey),mix(look.hair[1],.255+lum,grey),mix(look.hair[2],.25+lum,grey)];
    cfg.uniforms.gbCut.value=look.hairUp?1.476:0;m.color.setRGB(to[0]/.0302,to[1]/.0161,to[2]/.0094);   // over the hair card's own brown, measured from its texture
   }else if(name.startsWith('Skin_')){const s=skinTint(kind,name.slice(5),look.tone);m.color.setRGB(s[0],s[1],s[2]);}
   else if(name.startsWith('Top_')||name.startsWith('Outfit_')){m.color.setHex(look.top);m.roughness=.86;}
   else if(name==='Trousers'){m.color.setHex(look.bottom);m.roughness=.86;}
   else if(name==='Shoes')m.color.setHex(look.shoes===0xffffff?0xffffff:look.shoes).lerp(col.set(0xffffff),.45);
   if(cfg?.fat){
    const u=cfg.uniforms,B=look.build,skin=name.startsWith('Skin_'),bulk=skin?0:name==='Trousers'?(B.hips-1)*.16:(B.chest-1)*.14,round=skin?0:name==='Trousers'?(B.hips-1)*.1:(B.belly-1)*.24;
    u.gbFat.value.set(broken?0:bulk,broken?0:round,PEOPLE.belly[kind]??1.07,3.4);u.gbBase.value.copy(m.color);
    const W=broken?null:WRAPS[look.wrap?.kind],wears=W&&(!skin||W.n===1);u.gbWrap.value.set(wears?W.n:0,kind==='female'?1.06:1,wears?W.lift:0,kind==='female'?.02:0);
    if(wears){u.gbWrapC.value.setHex(look.wrap.color);if(W.n===2)u.gbTrim.value.setRGB(.55,.36,.09);else u.gbTrim.value.copy(u.gbWrapC.value).multiplyScalar(W.n===1?.45:W.n===3?.6:1);}
   }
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
  p.pieces=look.pieces.map(x=>({...x}));p.ask=null;p.room=1+((B.chest-1)*.14+(B.belly-1)*.22)/.18;p.lag=0;p.instN=0;p.held=[];p.lag=p.seed*.03;p.seed=(parseInt(String(look.age),10)*.137+look.stature*7.3)%1;p.t=p.seed*30;
  const idle=rig.actions.idle;if(idle)idle.time=p.seed*idle.getClip().duration;
  // Where each bone-hung piece sits: the bone's bind frame seen from the wearer, turned back upright.
  root.updateWorldMatrix(true,false);rig.model.updateWorldMatrix(true,false);
  const skel=p.meshes.Body?.skeleton;
  for(const piece of p.pieces){
   const bone=bones[HANGS[piece.piece]];if(!bone||!skel)continue;
   const i=skel.bones.indexOf(bone);if(i<0)continue;
   m1.copy(root.matrixWorld).invert().multiply(rig.model.matrixWorld).multiply(m2.copy(skel.boneInverses[i]).invert());   // the bone at bind, in the wearer's frame
   m1.setPosition(0,0,0).invert().decompose(a,piece.fit=new T.Quaternion(),b);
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
  let it=p.inst[p.instN++];if(!it)p.inst.push(it={B:null,m:new T.Matrix4(),color:0,leg:[0,0,0,0],len:[0,0,0,1]});
  it.B=B;it.color=color;return it;
 }
 const handOf=(p,side,out)=>{const h=p.bones[side+'HandMiddle1']??p.bones[side+'Hand'];return h?M.pos(h,out):null;};
 function pieces(p,st,S,held){
  p.instN=0;const {bones}=p,sway=Math.sin(p.phase*Math.PI*4)*Math.min(1,p.v)*.035;let legs=null;
  for(const piece of p.pieces){
   const how=HANGS[piece.piece];
   if(how==='legs'){
    const D=DRAPE[p.kind]?.[piece.piece];if(!D)continue;const it=place(p,piece.piece,piece.color);if(!it)continue;
    M.pos(bones.Hips,a).addScaledVector(Y,D[0]*S).addScaledVector(Z,D[1]*S);it.m.compose(a,rq,e.set(S,S,S));
    // Where the knees and ankles are, seen from the waist.
    if(!legs){legs=[];for(const n of ['LeftLeg','RightLeg','LeftFoot','RightFoot']){M.pos(bones[n],b).sub(a);legs.push(b.dot(Z)/S+D[1],-b.dot(Y)/S-D[0]);}}
    const [lk,ld,rk,rd,lf,le,rf,re]=legs,kd=Math.min(ld,rd)+D[0],fd=Math.max(le,re)+D[0],g=it.leg,l=it.len;
    g[0]=Math.max(lk,rk)+.085-D[1];g[1]=Math.max(lf,rf)+.1-D[1];g[2]=Math.min(lk,rk)-.1-D[1];g[3]=Math.min(lf,rf)-.085-D[1];
    l[0]=Math.min(piece.long??D[2],piece.piece==='skirt'?fd:kd+.14);l[1]=kd;l[2]=fd;l[3]=p.room;
    if(piece.piece==='flap'){g[0]+=.022;g[1]+=.022;l[3]*=1.04;}   // over whatever else hangs there
   }else if(piece.fit){
    const bone=bones[how],it=place(p,piece.piece,hairHex(p));if(!it)continue;
    it.m.compose(M.pos(bone,a),M.rot(bone,q1).multiply(piece.fit),e.set(S,S,S));
   }
  }
  for(const h of held){
   const it=place(p,h.kind,h.color);if(!it)continue;const m=it.m;
   if(h.kind==='stool'){a.copy(p.root.position);a.y=st.groundY??a.y;m.compose(a.addScaledVector(Z,-.03*S),rq,e.set(S,S*.98,S));continue;}
   if(!handOf(p,h.side??'Right',a)){p.instN--;continue;}
   if(h.kind==='phone'){M.pos(bones.Head,b);m.lookAt(a,b,UP).setPosition(a);m.scale(e.set(S,S,S));continue;}
   if(h.kind==='umbrella')q1.setFromAxisAngle(X,.1).premultiply(rq);else if(h.kind==='jhola')q1.setFromAxisAngle(X,sway*2.4).premultiply(q2.setFromAxisAngle(UP,p.root.rotation.y));else q1.copy(rq);
   m.compose(a,q1,e.set(S,S,S));
  }
 }
 const hairHex=p=>{const h=p.look.hair,g=p.look.grey,lum=.3*h[0]+.5*h[1]+.2*h[2];return col.setRGB(mix(h[0],.2+lum,g),mix(h[1],.196+lum,g),mix(h[2],.19+lum,g)).getHex();};

 // The player's car near enough to matter to them this moment.
 const car0=(st,root)=>{const c=st.car===undefined?carNow:st.car;return !!c&&!!st.reacts&&c.speed>2&&Math.hypot(c.x-root.position.x,c.z-root.position.z)<16;};
 function animate(rig,root,st={},dt=0){
  if(!on())return false;
  const p=byRig.get(rig)??adopt(rig,root);if(!p)return false;
  const t0=now();
  // Far off, a few dozen poses a second are enough: the body keeps its place in the street, its limbs wait a turn.
  let rest=0;if(!(p.live||st.live||st.player||p.fall||st.fallen||p.dodge.off>.01||car0(st,root)))for(const [d,s] of PEOPLE.rest[gfx.level]??PEOPLE.rest.detail)if(p.dist>d*d)rest=s;
  if(rest&&p.lag+dt<rest&&p.turn.yaw!==undefined&&p.seen>=frameNo-2){
   p.lag+=dt;if(st.pitch===undefined)root.rotation.set(0,p.turn.yaw,0);else root.rotation.y=p.turn.yaw;
   const dx=root.position.x-p.px,dy=root.position.y-p.py,dz=root.position.z-p.pz;
   for(let i=0;i<p.instN;i++){const m=p.inst[i].m.elements;m[12]+=dx;m[13]+=dy;m[14]+=dz;}
   p.px+=dx;p.py+=dy;p.pz+=dz;p.seen=frameNo;p.dist=cam.distanceToSquared(root.position);stat.sum+=now()-t0;return true;
  }
  dt+=p.lag;p.lag=0;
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
  if(p.fall){stepFall(p.fall,dt);if(car)clearOf(p.fall,car,root.position,dt);fp=fallPose(p.fall);if(st.actor){st.actor.fallen=!p.fall.done&&p.fall.phase!=='walkback';st.actor.speed=0;}if(p.fall.done){p.fall=null;fp=null;}}
  // Horns and crashes nearby.
  for(const ev of events){
   if(ev.seen.has(p))continue;const d=Math.hypot(ev.x-root.position.x,ev.z-root.position.z);
   if(d>(ev.type==='horn'?PEOPLE.hornRange:PEOPLE.crashRange))continue;
   ev.seen.add(p);p.lookAt.set(ev.x,root.position.y+(ev.type==='horn'?1:.8),ev.z);p.lookUntil=p.t+(ev.type==='horn'?2.2:4.5);p.startle=p.t+(ev.type==='horn'?.9:1.8);
   if(ev.type==='horn'&&d<PEOPLE.hornRange*.6&&!st.player)p.flinch=p.t+.55;
  }
  // What they are doing.
  let name=fp?null:st.talk?'talk':activityOf(p.ask??st.activity);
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
  {const t2=now();rig.mixer.update(dt);stat.mix+=now()-t2;}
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
  if(looking&&!down){M.pos(bones.Head,a);const dx=looking.x-a.x,dz=looking.z-a.z;yaw=angle(Math.atan2(dx,dz),tn.yaw+tn.twist);nod=-Math.atan2((looking.y??a.y)-a.y,Math.hypot(dx,dz));seen=true;}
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
  const held=p.held;held.length=0;
  if(act?.prop&&!fp&&(p.poseW>.5||act.clip))held.push({kind:act.prop,color:act.prop==='umbrella'?look?.umbrellaColor??0x1d1f26:act.prop==='jhola'?look?.bag??0x8a6a4c:act.prop==='cup'?0xcfd2d6:act.prop==='stool'?0xb08a4e:act.prop==='plate'?0xd9d6cf:0x15161a,side:act.prop==='plate'?'Left':'Right'});
  if(look||held.length)pieces(p,st,S,held);else p.instN=0;
  p.dist=cam.distanceToSquared(root.position);p.seen=frameNo;p.px=root.position.x;p.py=root.position.y;p.pz=root.position.z;
  stat.sum+=now()-t0;
  return true;
 }
 // At the wheel of `car` (the one car whose seats can be seen): leaning back in the middle seat, legs to the pedals,
 // both hands on the rim wherever the steering has it. Sizes are that model's own, in the car's frame.
 const SEATED={scale:.85,hips:[0,-.45,.43],recline:.44,wheel:[0,-.14,.82],rim:.145},CX=new T.Vector3(),CY=new T.Vector3(),CZ=new T.Vector3();
 function drive(rig,root,car,steer=0,dt=0){
  if(!on()||!liveCount())return false;
  const p=byRig.get(rig)??adopt(rig,root);if(!p)return false;const t0=now();
  restore(p);p.instN=0;p.seen=-9;dt=clamp(dt,0,.1);p.t+=dt;p.dip=0;weights(p,{idle:1},1);rig.mixer.update(dt);rig.info.clip='idle';
  const {bones}=p,K=SEATED,up=p.hipUp??=M.pos(bones.Hips,a).sub(M.pos(root,b)).length()/(root.scale.y||1);
  root.scale.setScalar(K.scale);root.quaternion.copy(car.quaternion);rq.copy(car.quaternion);X.set(1,0,0).applyQuaternion(rq);Y.set(0,1,0).applyQuaternion(rq);Z.set(0,0,1).applyQuaternion(rq);
  const at=(out,x,y,z)=>out.copy(car.position).addScaledVector(X,x).addScaledVector(Y,y).addScaledVector(Z,z);
  at(root.position,K.hips[0],K.hips[1]-up*K.scale,K.hips[2]);
  turn(p,bones.Hips,X,-K.recline);turn(p,bones.Neck,X,K.recline*.5);turn(p,bones.Head,X,K.recline*.35);
  p.steer=(p.steer??0)+(clamp(steer*3.15,-1.04,1.04)-(p.steer??0))*(1-Math.exp(-dt*14));
  turn(p,bones.Head,Y,p.steer*.3);
  for(const [side,sg] of [['Left',1],['Right',-1]]){
   const leg=[bones[side+'UpLeg'],bones[side+'Leg'],bones[side+'Foot']],arm=[bones[side+'Arm'],bones[side+'ForeArm'],bones[side+'Hand']];
   keep(p,leg[0]);M.aim(leg[0],leg[1],e.set(sg*.13,.08,1).normalize().applyQuaternion(rq));keep(p,leg[1]);M.aim(leg[1],leg[2],e.set(0,-.3,1).normalize().applyQuaternion(rq));
   // The rim at this hand, then the wrist a hand's length short of it. Elbows hang: the arm starts from a low bend.
   const an=(sg>0?.3:Math.PI-.3)-p.steer;at(ta,K.wheel[0]+K.rim*Math.cos(an),K.wheel[1]+K.rim*Math.sin(an),K.wheel[2]-.045);
   keep(p,arm[0]);M.aim(arm[0],arm[1],e.set(sg*.35,-.8,.5).normalize().applyQuaternion(rq));keep(p,arm[1]);M.aim(arm[1],arm[2],e.set(0,.3,1).normalize().applyQuaternion(rq));
   M.reach(arm[0],arm[1],arm[2],ta,X);
   const mid=bones[side+'HandMiddle1'];if(mid){keep(p,arm[2]);M.aim(arm[2],mid,e.set(-sg*.25,.25,1).normalize().applyQuaternion(rq));}
  }
  stat.sum+=now()-t0;return true;
 }
 // Hips shifted sideways and/or dropped, with each foot kept where the ground is under it.
 const GY=(st,x,z)=>st.ground?st.ground(x,z):null;
 function feet(p,st,S,shift,dt){
  const {bones}=p,g0=GY(st,p.root.position.x,p.root.position.z),dip=p.dip*S,k=1-Math.exp(-dt*14);
  const L=bones.LeftFoot,R=bones.RightFoot;let dl=0,dr=0;
  if(g0!==null&&!st.air){M.pos(L,a);M.pos(R,b);dl=GY(st,a.x,a.z)-g0;dr=GY(st,b.x,b.z)-g0;if(!(Math.abs(dl)<.45&&Math.abs(dr)<.45))dl=dr=0;}
  p.ik[0]+=(dl-p.ik[0])*k;p.ik[1]+=(dr-p.ik[1])*k;p.ik[2]+=(shift-p.ik[2])*k;
  const low=clamp(Math.min(p.ik[0],p.ik[1]),-.3,.22)-dip,side=p.ik[2];
  if(Math.abs(low)<.004&&Math.abs(side)<.003&&Math.abs(p.ik[0])<.004&&Math.abs(p.ik[1])<.004)return;
  M.pos(L,ta).y+=p.ik[0];M.pos(R,tb).y+=p.ik[1];M.rot(L,qa);M.rot(R,qb);
  const hips=bones.Hips;keep(p,hips,true);M.pos(hips,c);c.addScaledVector(UP,low).addScaledVector(X,side);hips.parent.worldToLocal(c);hips.position.copy(c);
  for(const [side2,target,q] of [['Left',ta,qa],['Right',tb,qb]]){
   const up=bones[side2+'UpLeg'],mid=bones[side2+'Leg'],end=bones[side2+'Foot'];keep(p,up);keep(p,mid);keep(p,end);
   M.reach(up,mid,end,target,X);
   // The foot keeps the angle it had, tipped to the slope under it.
   M.rot(end.parent,rqTemp);end.quaternion.copy(rqTemp.invert().multiply(q));
   if(g0!==null){const slope=(GY(st,target.x+Z.x*.12,target.z+Z.z*.12)-GY(st,target.x-Z.x*.08,target.z-Z.z*.08))/.2;if(Math.abs(slope)>.02&&Math.abs(slope)<.6)M.turn(end,X,-Math.atan(slope));}
  }
 }
 const rqTemp=new T.Quaternion(),ta=new T.Vector3(),tb=new T.Vector3(),qa=new T.Quaternion(),qb=new T.Quaternion();

 function say(){
  const n=Math.max(1,stat.frames);
  gfx.report('people',{ready:on(),people:stat.drawn,pieces:stat.pieces,batches:Object.values(batches).filter(B=>B.mesh.visible).length,ms:+((stat.sum-stat.mix-stat.nearSum)/n).toFixed(3),clipMs:+(stat.mix/n).toFixed(3),falls:stat.falls,...(broken?{why:broken}:{})});
  gfx.report('alive',{ready:liveCount()>0,near:stat.near,of:liveCount(),ms:+(stat.nearSum/n).toFixed(3)});
  stat.sum=stat.nearSum=stat.mix=stat.frames=0;
 }
 say();gfx.onLevel(say);

 const api={
  group,on,dress,animate,drive,
  person:rig=>byRig.get(rig)??null,
  // Once a frame, before drawing: who is near enough to be alive next frame, and the pieces everyone wears.
  frame(camera){
   frameNo++;time=now()/1000;
   if(follow){const v=follow,o=v.falling?byFall??[...persons].find(p=>p.fall)?.root:tracked.get(v.id)?.root;if(o){if(v.falling&&!byFall){byFall=o;v.at0=o.position.clone();}testCam=aimCam(v,v.at0??o.position,v.yaw??o.rotation.y);}}
   if(testCam&&camera){camera.position.set(testCam[0],testCam[1],testCam[2]);camera.lookAt(testCam[3],testCam[4],testCam[5]);camera.updateMatrixWorld();}
   if(camera)cam.copy(camera.position);
   for(const k in batches)batches[k].n=0;
   const shown=[];let pieceCount=0;
   for(const p of persons){
    let o=p.root,vis=p.seen>=frameNo-2;for(let i=0;vis&&o&&i<4;i++,o=o.parent)vis=o.visible;
    if(!vis){p.live=false;continue;}
    shown.push(p);
    for(let i=0;i<p.instN;i++){const it=p.inst[i],B=it.B;if(B.n>=PEOPLE.batch)continue;B.mesh.setMatrixAt(B.n,it.m);if(B.leg){B.leg.set(it.leg,B.n*4);B.len.set(it.len,B.n*4);}B.mesh.setColorAt(B.n,col.setHex(it.color));B.n++;pieceCount++;}
   }
   for(const k in batches){const B=batches[k];B.mesh.count=B.n;B.mesh.visible=B.n>0;if(B.n){if(B.leg)B.leg.needsUpdate=B.len.needsUpdate=true;B.mesh.instanceMatrix.needsUpdate=true;if(B.mesh.instanceColor)B.mesh.instanceColor.needsUpdate=true;}}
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
  track(id,root,rig){if(tracked.get(id)?.rig===rig)return;for(const [k,t] of tracked)if(t.rig===rig)tracked.delete(k);tracked.set(id,{root,rig,feet:null});},
  list(){const out=[];for(const [id,t] of tracked){let o=t.root,vis=true;for(let i=0;vis&&o&&i<4;i++,o=o.parent)vis=o.visible;if(!vis||t.rig?.info?.state!=='ready')continue;
    t.feet??=['LeftFoot','RightFoot','LeftToeBase','RightToeBase'].map(n=>{let f=null;t.rig.model.traverse(b=>{if(b.isBone&&bare(b.name)===n)f=b;});return f;});
    out.push({id,x:t.root.position.x,y:t.root.position.y,z:t.root.position.z,yaw:t.root.rotation.y,clip:t.rig.info.clip,jaw:+(byRig.get(t.rig)?.face[FACE_KEYS.indexOf('jawOpen')]??0).toFixed(2),speech:!!byRig.get(t.rig)?.speech,fall:byRig.get(t.rig)?.fall?.phase??null,live:!!byRig.get(t.rig)?.live,feet:t.feet.map(f=>f?f.getWorldPosition(new T.Vector3()).toArray().map(v=>+v.toFixed(4)):null)});}
   return {car:carNow,people:out};},
  // Park the camera: six world numbers, or {id, eye:[left,up,ahead], at:[left,up,ahead]} in that person's own frame, fixed where they stand now, or moving with them (follow), or on the next one to fall (falling).
  testCamera(v){
   follow=byFall=null;if(Array.isArray(v)&&v.length===6){testCam=v;return true;}
   const t=v&&tracked.get(v.id);if(!t&&!v?.falling){testCam=null;return false;}
   if(v.falling){follow=v;testCam=null;return true;}if(v.follow)follow=v;if(t)testCam=aimCam(v,t.root.position,v.yaw??t.root.rotation.y);return true;},
  // The same calls a spoken line and a collision make, for a person picked by a check.
  testSay(id,text){const t=tracked.get(id),p=t&&byRig.get(t.rig);if(!p)return false;api.speak(t.rig,text);p.lookAt.copy(cam);p.lookUntil=p.t+text.length/12+1;return true;},
  // Show somebody doing something the day would not have them doing just now (null: as they were).
  testActivity(id,name){const t=tracked.get(id),p=t&&byRig.get(t.rig);if(!p)return false;p.ask=name;return true;},
  testHit(id,speed=6,yaw=0){const t=tracked.get(id),p=t&&byRig.get(t.rig);if(!p)return false;p.fall=startFall({speed,dirX:Math.sin(yaw),dirZ:Math.cos(yaw),facing:t.root.rotation.y,seed:p.seed});stat.falls++;return true;},
  snapshot(){return {cal,people:[...persons].filter(p=>p.seen>=frameNo-2).map(p=>({id:p.id,kind:p.kind,live:p.live,x:+p.root.position.x.toFixed(2),y:+p.root.position.y.toFixed(2),z:+p.root.position.z.toFixed(2),yaw:+p.root.rotation.y.toFixed(2),v:+p.v.toFixed(2),phase:+p.phase.toFixed(3),clip:p.rig.info.clip,pose:p.poseA,fall:p.fall?.phase??null,garb:p.look?.garb,age:p.look?.age,pieces:p.pieces.map(x=>x.piece),outfit:p.look?.outfit,
    feet:['LeftFoot','RightFoot'].map(n=>{const w=p.bones[n].getWorldPosition(new T.Vector3());return [+w.x.toFixed(3),+w.y.toFixed(3),+w.z.toFixed(3)];})}))};},
 };
 return api;
}
