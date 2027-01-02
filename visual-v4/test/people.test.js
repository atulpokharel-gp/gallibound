import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../../visual-v2/node_modules/three/build/three.module.js';
import {personLook,skinTint,reachTone,SKIN_BASE,TONES,HAIR} from '../public/people-look.js';
import {gait,GAIT,strideSpeed,turnInPlace,TURN,speechTrack,timeOfChar,mouthAt,babble,startFall,stepFall,fallPose,clearOf,FALL,closePass,ACTIVITY,activityOf,POSES,FACES,blink,lookSplit,LOOK,angle} from '../public/people-motion.js';
import {createRigMath,createPeople,WRAPS} from '../public/people.js';

const crowd=(n,role)=>Array.from({length:n},(_,i)=>personLook('p-'+i,{role:role??['resident','vendor','shopkeeper','office_worker','nurse','mechanic'][i%6]}));

test('a look is the same on every visit and differs from person to person',()=>{
 assert.deepEqual(personLook('sita',{kind:'female',role:'vendor'}),personLook('sita',{kind:'female',role:'vendor'}));
 const all=crowd(300),key=l=>JSON.stringify([l.garb,l.top,l.bottom,l.tone,l.hair,l.facial,l.wrap]);
 assert.ok(new Set(all.map(key)).size>270);
 assert.ok(new Set(all.map(l=>l.garb)).size>=8);
 for(const t of TONES)assert.ok(all.some(l=>l.tone===t),'tone '+t);
});
test('build, height and hair stay in a believable range, and only older people go grey',()=>{
 for(const l of crowd(600)){
  assert.ok(l.stature>.85&&l.stature<1.08,l.stature);
  for(const k of ['belly','chest','hips','shoulders','head'])assert.ok(l.build[k]>.85&&l.build[k]<1.45,k+l.build[k]);
  assert.ok(HAIR.includes(l.hair));assert.ok(l.grey>=0&&l.grey<=1);
  if(l.age<36)assert.equal(l.grey,0);
  if(l.kind==='female')assert.equal(l.facial,'none');
 }
 const grey=crowd(900).filter(l=>l.age>62&&l.kind==='male');assert.ok(grey.length>10&&grey.every(l=>l.grey>.4));
});
test('every look can be drawn: pieces have a place, one wrap at a time, a sari has its skirt and pallu',()=>{
 for(const l of crowd(600)){
  for(const p of l.pieces)assert.ok(['hem','skirt','flap','bun','braid'].includes(p.piece),p.piece);
  if(l.wrap)assert.ok(WRAPS[l.wrap.kind],l.wrap.kind);
  if(l.garb==='sari'){assert.ok(l.pieces.some(p=>p.piece==='skirt'));assert.ok(['pallu','shawl'].includes(l.wrap.kind));assert.equal(l.kind,'female');}
  if(l.pieces.some(p=>p.piece==='flap'))assert.equal(l.wrap.kind,'apron');
  assert.equal(l.hairUp,l.pieces.some(p=>p.piece==='bun'||p.piece==='braid'));
 }
});
test('head and arms come out the same skin tone whatever texture each part has',()=>{
 for(const kind of ['male','female'])for(const tone of TONES){const want=reachTone(kind,tone);
  for(const part of Object.keys(SKIN_BASE[kind])){const t=skinTint(kind,part,tone);t.forEach((v,i)=>assert.ok(Math.abs(v*SKIN_BASE[kind][part][i]-want[i])<.002));}}
});

const CAL={walk:{speed:1.3,duration:1.1,contact:0},run:{speed:3.6,duration:.75,contact:0}};
test('feet cover the ground the body does, from a creep to a run',()=>{
 for(let v=.06;v<4.4;v+=.05){const g=gait(v,CAL);assert.ok(Math.abs(g.ground-v)<.02,v+' '+g.ground);assert.ok(Math.abs(g.idle+g.walk+g.run-1)<1e-9);}
 assert.equal(gait(0,CAL).idle,1);assert.equal(gait(1,CAL).run,0);assert.ok(gait(3.5,CAL).run>.9);
 const a=gait(1.6,CAL),b=gait(1.7,CAL);assert.ok(Math.abs(a.run-b.run)<.15,'no jump between walk and run');
 assert.ok(gait(1,CAL,.72).cycle>gait(1,CAL).cycle,'shorter steps come quicker');
});
test('stride speed is read from the foot while it is on the ground',()=>{
 const z=[],y=[];for(let i=0;i<20;i++){const on=i<10;z.push(on?.5-i*.1:-.5+(i-10)*.1);y.push(on?0:.15);}
 assert.ok(Math.abs(strideSpeed(z,y,2)-1)<.05);
});
test('turning on the spot: the chest first, then the feet, and never past the heading',()=>{
 const s={};turnInPlace(s,0,0,.016);let t=turnInPlace(s,.4,0,.016);assert.equal(t.yaw,0);assert.ok(Math.abs(t.twist-.4)<1e-9);
 t=turnInPlace(s,2,0,.016);assert.ok(t.shuffle>0);for(let i=0;i<200;i++)t=turnInPlace(s,2,0,.016);
 assert.ok(Math.abs(angle(2,t.yaw))<TURN.settle+.01);assert.equal(t.shuffle,0);
});
test('a mouth closes on m, b and p, opens on a, rounds on o, rests between sentences, in Nepali too',()=>{
 const at=(text,i)=>{const k=speechTrack(text);return {...mouthAt(k,timeOfChar(k,i)+1e-6)};};
 assert.ok(at('amo',1).close>.95);assert.ok(at('pa',1).jaw>.75);assert.ok(at('go',1).round>.7);assert.ok(at('a. b',1).jaw<.05);
 assert.ok(at('काम',1).jaw>.7);
 const k=speechTrack('Namaste');assert.equal(mouthAt(k,k.duration+1).jaw,0);assert.equal(mouthAt(k,-1).jaw,0);assert.equal(speechTrack(null).duration,0);assert.equal(timeOfChar(speechTrack(''),4),0);
 for(let i=0;i<200;i++){const b=babble(i*.05,3);for(const q of ['jaw','round','wide','close'])assert.ok(b[q]>=0&&b[q]<=1);}
});
test('a fall: over, still, up again, and back where they stood, however hard',()=>{
 for(const speed of [1,3,5,9,30])for(const dt of [1/120,1/20]){
  const s=startFall({speed,dirX:.3,dirZ:1}),seen=new Set();let t=0,far=0;
  while(!s.done&&t<20){stepFall(s,dt);t+=dt;seen.add(s.phase);far=Math.max(far,Math.hypot(s.x,s.z));assert.ok(s.tilt>=0&&s.tilt<=Math.PI/2+1e-9);const p=fallPose(s);for(const k of ['flail','limp','crouch'])assert.ok(p[k]>=0&&p[k]<=1,k+p[k]);}
  assert.ok(s.done,'finished at '+speed);assert.ok(far<=FALL.maxSlide+.01);assert.equal(s.x,0);assert.ok(t<12);
  assert.equal(seen.has('down'),speed>=FALL.stumbleBelow);
 }
});
test('a car does not come to rest on top of whoever it knocked over',()=>{
 const s=startFall({speed:8}),car={x:.3,z:0,heading:0,width:2,length:4.4,speed:8};
 for(let i=0;i<60;i++){stepFall(s,1/60);car.z+=8/60;clearOf(s,car,{x:0,z:1},1/60);}
 assert.ok(s.x<=-.7&&s.x>-2.5,'carried out to the side: '+s.x);
 const stood={...startFall({speed:8}),phase:'walkback',x:1,z:0};clearOf(stood,car,{x:0,z:car.z},.1);assert.equal(stood.x,1);
});
test('a passing car: step away from it, not into it, and only when it is close and coming',()=>{
 const car={x:0,z:0,heading:0,width:1.9,length:4.4,speed:8,dir:1};
 const l=closePass(car,{x:1.5,z:5}),r=closePass(car,{x:-1.5,z:5});assert.ok(l.x>0&&r.x<0&&!l.hit);assert.ok(l.urgency>0&&l.urgency<=1);
 assert.equal(closePass(car,{x:4,z:5}),null);assert.equal(closePass(car,{x:1.5,z:-5}),null);assert.equal(closePass({...car,speed:.5},{x:1.5,z:3}),null);
 assert.equal(closePass(car,{x:.2,z:2}).hit,true);assert.ok(closePass({...car,dir:-1},{x:1.5,z:-5}),'and when it backs up');
});
test('the activities the residents have all mean something, and an unknown or missing one changes nothing',()=>{
 const means={walking:null,working:'vend',sitting:'sit',eating:'eat',talking:'talk',phone:'phone',carrying:'carry',sheltering:'shelter',sleeping:'sleep'};
 for(const [name,want] of Object.entries(means)){const got=activityOf(name);if(want)assert.equal(got,want);else assert.ok(got===null||got==='walk');}
 for(const none of [undefined,null,'','juggling'])assert.equal(activityOf(none),null);
 for(const [name,a] of Object.entries(ACTIVITY)){if(a.pose)assert.ok(POSES[a.pose],name);if(a.face)assert.ok(FACES[a.face],name);}
});
test('poses are finite, and no limb is sent nowhere',()=>{
 for(const [name,make] of Object.entries(POSES))for(const t of [0,.7,3.3,41])for(const arg of [undefined,0,.5,1]){const p=make(t,arg);
  for(const limb of ['arm','leg'])for(const s of ['L','R'])for(const d of p[limb]?.[s]??[])assert.ok(Math.hypot(...d)>.3&&d.every(Number.isFinite),name+limb);
  for(const k of ['drop','lean','roll','twist'])assert.ok(p[k]===undefined||Number.isFinite(p[k])&&Math.abs(p[k])<1,name+k);}
});
test('blinks are quick and a few seconds apart; nobody looks behind them',()=>{
 const s={};let shut=0,times=0,last=0;for(let i=0;i<60*60;i++){const v=blink(s,1/60,()=>.5);assert.ok(v>=0&&v<=1);if(v>.5)shut++;if(v>0&&!last)times++;last=v;}
 assert.ok(times>=8&&times<=40,times);assert.ok(shut/3600<.08);
 assert.equal(lookSplit(3).on,false);const k=lookSplit(1,.1);assert.ok(k.on&&k.head[0]<=LOOK.head&&k.eye[0]<=LOOK.eye&&k.head[0]+k.eye[0]<=1.0001);
});

// ---- On a real skeleton ----
function leg(bend=.05){
 const root=new T.Group(),hip=new T.Bone(),knee=new T.Bone(),foot=new T.Bone();root.add(hip);hip.add(knee);knee.add(foot);
 root.position.set(3,0,-2);root.rotation.y=.8;root.scale.setScalar(1.1);hip.position.y=.9;knee.position.set(0,-.42,0);foot.position.set(0,-.4,0);hip.rotation.x=-bend;knee.rotation.x=bend*2;root.updateMatrixWorld(true);return {root,hip,knee,foot};
}
test('bone places and turns from local values agree with the matrices',()=>{
 const M=createRigMath(T),{root,foot,knee}=leg(.4);root.updateMatrixWorld(true);
 assert.ok(M.pos(foot,new T.Vector3()).distanceTo(foot.getWorldPosition(new T.Vector3()))<1e-9);
 assert.ok(M.rot(knee,new T.Quaternion()).angleTo(knee.getWorldQuaternion(new T.Quaternion()))<1e-6);
});
test('a leg reaches the kerb under its foot with the knee forward, straight or bent',()=>{
 const M=createRigMath(T);
 for(const bend of [0,.05,.5]){
  const {root,hip,knee,foot}=leg(bend),X=new T.Vector3(1,0,0).applyQuaternion(root.quaternion),Z=new T.Vector3(0,0,1).applyQuaternion(root.quaternion),hipAt=M.pos(hip,new T.Vector3());
  const target=M.pos(foot,new T.Vector3()).add(new T.Vector3(0,.16,0));M.reach(hip,knee,foot,target,X);
  assert.ok(M.pos(foot,new T.Vector3()).distanceTo(target)<.004,'bend '+bend);
  const mid=M.pos(knee,new T.Vector3()),line=hipAt.clone().add(target).multiplyScalar(.5);assert.ok(mid.sub(line).dot(Z)>.05,'knee forward, bend '+bend);
 }
});
test('switched off, people effects touch nobody and everything falls back to the plain rig',()=>{
 const gfx={on:()=>false,level:'low',onLevel(){},report(){}},fx=createPeople({T,gfx,document:null});
 assert.equal(fx.on(),false);assert.equal(fx.animate({model:{},mixer:{},info:{state:'ready'}},new T.Group(),{},.016),false);fx.frame(null);assert.equal(fx.group.children.length,0);
});
