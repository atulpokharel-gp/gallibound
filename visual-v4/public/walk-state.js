const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export const WALK_LIMITS=Object.freeze({minX:6.12,maxX:8.02,minZ:-32,maxZ:134,radius:.28});
export const WEST_WALK_LIMITS=Object.freeze({minX:-8.02,maxX:-6.12,minZ:-32,maxZ:134,radius:.28});
export const WORLD_WALK_LIMITS=Object.freeze({minX:-8.02,maxX:8.02,minZ:-32,maxZ:134,radius:.28});
export const greeting=(name)=>'Namaste, '+sanitizeName(name)+'! Welcome to the bazaar.';
export function sanitizeName(raw){const v=String(raw??'').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} .'-]/gu,'').trim().replace(/\s+/g,' ').slice(0,24);return v||'Traveler';}
export function canStand(x,z,obstacles=[],other=null,l=WALK_LIMITS){if(!Number.isFinite(x)||!Number.isFinite(z)||x<l.minX||x>l.maxX||z<l.minZ||z>l.maxZ)return false;for(const o of obstacles){const h=o.heading??0,c=Math.cos(h),s=Math.sin(h),dx=x-o.x,dz=z-o.z,lx=dx*c-dz*s,lz=dx*s+dz*c,cx=clamp(lx,-o.w/2,o.w/2),cz=clamp(lz,-o.d/2,o.d/2);if(Math.hypot(lx-cx,lz-cz)<l.radius)return false;}const people=Array.isArray(other)?other:other?[other]:[];return people.every(p=>Math.hypot(x-p.x,z-p.z)>=.68);}
export function stepPerson(p,dx,dz,dt,obstacles,other,speed=1.05,limits=WALK_LIMITS){dt=clamp(dt||0,0,.1);const mag=Math.hypot(dx,dz);if(mag>1){dx/=mag;dz/=mag;}const x=p.x,z=p.z,tx=clamp(x+dx*speed*dt,limits.minX,limits.maxX),tz=clamp(z+dz*speed*dt,limits.minZ,limits.maxZ);if(canStand(tx,z,obstacles,other,limits))p.x=tx;if(canStand(p.x,tz,obstacles,other,limits))p.z=tz;const moved=Math.hypot(p.x-x,p.z-z);if(moved>1e-5)p.heading=Math.atan2(p.x-x,p.z-z);p.speed=dt>0?moved/dt:0;return p;}
export const localVoices=(voices)=>Array.from(voices??[]).filter(v=>v.localService===true);
export function pickLocalVoice(voices,language='en',characterId=''){const code=String(language??'en').toLowerCase().split('-')[0];if(!['en','hi','ne','es'].includes(code))return null;const matches=localVoices(voices).filter(v=>String(v.lang??'').toLowerCase().split('-')[0]===code).sort((a,b)=>String(a.voiceURI??a.name).localeCompare(String(b.voiceURI??b.name)));if(!matches.length)return null;const index=Array.from(String(characterId)).reduce((h,c)=>(h*31+c.codePointAt(0))>>>0,0)%matches.length;return matches[index];}

export class GreetingGate {constructor(){this.reset();}reset(){this.armed=true;this.last=-Infinity;}tryGreeting(distance,now,manual=false){if(distance>4)this.armed=true;if(distance>3.2||now-this.last<12000||(!manual&&!this.armed))return false;this.armed=false;this.last=now;return true;}}
import {residentProfile} from './residents.js';
export const NPC_PROFILES=Object.freeze([
 {id:'inspector-maya',name:'Maya',role:'police',voice:'cedar',kind:'female',z:-10,behavior:'Patrol',range:3,speed:.95,greet:'Watch where you are going! Stay clear of traffic.'},
 {id:'raju',name:'Raju',role:'thief',voice:'ash',kind:'male',z:4,behavior:'Wary walk',range:3,speed:1.12,greet:'What are you staring at? Keep your hands to yourself.'},
 {id:'biraj',name:'Biraj',role:'thug',voice:'echo',kind:'male',z:18,behavior:'Watchful stance',range:0,speed:0,greet:'Back off, friend. I am not in the mood today.'},
 {id:'anita',name:'Anita',role:'shopkeeper',voice:'marin',kind:'female',z:32,behavior:'Tend shop',range:1,speed:.55,greet:'Welcome to the shops. Have a look around.'},
 {id:'dinesh',name:'Dinesh',role:'driver',voice:'verse',kind:'male',z:46,behavior:'Await ride',range:0,speed:0,greet:'The road gets busy. Watch out for vehicles.'},
 {id:'sunita',name:'Sunita',role:'pedestrian',voice:'coral',kind:'female',z:60,behavior:'Stroll',range:5,speed:1.02,greet:'Lovely afternoon for a stroll.'},
 {id:'kiran',name:'Kiran',role:'mechanic',voice:'sage',kind:'male',z:74,behavior:'Check workbench',range:.8,speed:.55,greet:'I can tell you about the vehicle workshop.'},
 {id:'kamala',name:'Kamala',role:'vendor',voice:'shimmer',kind:'female',z:88,behavior:'Tend market',range:1.1,speed:.65,greet:'Fresh goods here! Come and say hello.'},
 {id:'nabin',name:'Nabin',role:'office_worker',voice:'ballad',kind:'male',z:-23,behavior:'Hurrying',range:2,speed:1.15,greet:'Sorry, I am late for a meeting.'},
 {id:'sushma',name:'Sushma',role:'resident',voice:'alloy',kind:'female',z:-22,behavior:'Relaxed walk',range:1.5,speed:.78,greet:'Good to see you in the neighborhood.'},
 {id:'prakash',name:'Prakash',role:'commuter',voice:'verse',kind:'male',z:-21,behavior:'Impatient commute',range:2.5,speed:1.1,greet:'I have somewhere to be. Please make room.'},
 {id:'arjun',name:'Arjun',role:'guard',voice:'cedar',kind:'male',z:-20,behavior:'Watchful',range:1.5,speed:.8,greet:'Hold on. What are you doing here?'},
 {id:'rekha',name:'Rekha',role:'manager',voice:'marin',kind:'female',z:-19,behavior:'Focused walk',range:1.7,speed:1.12,greet:'I am on a schedule. Make it quick.'},
 {id:'tara',name:'Tara',role:'nurse',voice:'coral',kind:'female',z:-18,behavior:'Steady walk',range:1.5,speed:.90,greet:'Hello. Take care and stay safe.'},
 {id:'bikash',name:'Bikash',role:'businessman',voice:'cedar',kind:'male',z:-17,behavior:'Business errands',range:2,speed:1.04,greet:'Time is tight, friend. What do you need?'},
 {id:'asha',name:'Asha',role:'it_worker',voice:'ballad',kind:'female',z:-16,behavior:'Office commute',range:2,speed:1.1,greet:'Just finished debugging a project. What is up?'},
 {id:'alex',name:'Alex',role:'tourist',voice:'marin',kind:'male',z:-15,behavior:'Sightseeing',range:2.2,speed:.88,greet:'This bazaar is fascinating. Which street should I explore?'},
 {id:'ramesh',name:'Ramesh',role:'tempo_driver',voice:'echo',kind:'male',z:-14,behavior:'Awaiting passengers',range:.8,speed:.65,greet:'The tempo leaves soon. Make it quick.'},
 {id:'laxmi',name:'Laxmi',role:'rickshaw_driver',voice:'shimmer',kind:'female',z:-13,behavior:'Short route errands',range:1,speed:.75,greet:'Need directions around the market?'},
 {id:'gopal',name:'Gopal',role:'bus_driver',voice:'sage',kind:'male',z:-12,behavior:'Waiting for route',range:.7,speed:.55,greet:'I know the road, but my bus has a schedule.'},
 {id:'milan',name:'Milan',role:'bike_driver',voice:'ash',kind:'male',z:-11,behavior:'Quick commute',range:1.7,speed:1.06,greet:'Watch the road! It gets crowded this time of day.'}
]);
export function localRoleReply(profile,name,message=''){const clean=sanitizeName(name);if(/^(hi|hello|namaste|hey)[ !.]*$/i.test(message.trim()))return 'Namaste, '+clean+'! '+profile.greet;return clean+', '+profile.greet+' I can share local street tips; this is scripted dialogue.';}

export const CHAT_RANGE=3.2,WAIT_RANGE=4.8;
export function npcWait(distance,now,state,engaged=false){if(engaged||distance<=WAIT_RANGE){state.waitUntil=now+3000;return true;}return now<(state.waitUntil??0);}

export const ENTER_RANGE=1.15;
export function planExit(snapshot,obstacles=[],people=[],dimensions=null,doorSide=1,world=null){
 const p=snapshot?.position,q=snapshot?.rotation;
 if(!p||!q||!Number.isFinite(snapshot.speedMps)||Math.abs(snapshot.speedMps)>.25||Math.abs(snapshot.velocity?.y??0)>.35)return{ok:false,reason:'Stop the car completely before exiting.'};
 if(1-2*(q.x*q.x+q.z*q.z)<.90||p.y-(world?.height(p.x,p.z)??0)>Math.max(1.7,Number(dimensions?.height??0)*.8+.5))return{ok:false,reason:'The vehicle must be upright and settled.'};
 const heading=Math.atan2(2*(q.x*q.z+q.w*q.y),1-2*(q.x*q.x+q.y*q.y)),c=Math.cos(heading),s=Math.sin(heading);
 const w=Number.isFinite(dimensions?.width)?dimensions.width:2.18,d=Number.isFinite(dimensions?.length)?dimensions.length:4.15;
 const body={x:p.x,z:p.z,w,d,heading};
 const side=(w/2+.48)*(doorSide===-1?-1:1),seatZ=snapshot.preset==='motorcycle'||snapshot.preset==='rickshaw'||snapshot.preset==='tempo'?0:snapshot.preset==='bus'?d*.25:dimensions?(-d*.12-.28):.48;
 const exit={x:p.x+side*c+seatZ*s,z:p.z-side*s+seatZ*c,heading:heading+(doorSide===-1?-1:1)*Math.PI/2,speed:0};
 const limits=world?.limits??WORLD_WALK_LIMITS;
 const clear=[...obstacles,body];if(!canStand(exit.x,exit.z,clear,people,limits))return{ok:false,reason:'Driver-side exit blocked. Park with room beside the car.'};
 return {ok:true,exit,body,heading,limits,preset:snapshot.preset,position:{...p},rotation:{...q},damage:snapshot.damage?structuredClone(snapshot.damage):null};
}
export function canReenter(player,park,obstacles=[],people=[]){if(!park?.ok)return false;const d=Math.hypot(player.x-park.exit.x,player.z-park.exit.z);if(d>ENTER_RANGE)return false;const all=[...obstacles,park.body];for(let i=0;i<=10;i++){const t=i/10;if(!canStand(player.x+(park.exit.x-player.x)*t,player.z+(park.exit.z-player.z)*t,all,people,park.limits??WORLD_WALK_LIMITS))return false;}return true;}
// Find the nearest clear, stopped vehicle seat without teleporting the pedestrian.
export function vehicleEntryPlan(vehicle){
 if(!vehicle||!Number.isFinite(vehicle.x)||!Number.isFinite(vehicle.z)||!Number.isFinite(vehicle.heading)||!Number.isFinite(vehicle.speed)||Math.abs(vehicle.speed)>.15)return null;
 const heading=vehicle.heading,q={x:0,y:Math.sin(heading/2),z:0,w:Math.cos(heading/2)};
 const snap={position:{x:vehicle.x,y:vehicle.y??1,z:vehicle.z},rotation:q,speedMps:vehicle.speed,velocity:{y:0},preset:vehicle.type};const primary=planExit(snap,[],[],vehicle);return primary.ok?primary:planExit(snap,[],[],vehicle,-1);
}
export function selectEntryVehicle(player,vehicles=[],obstacles=[],people=[]){
 let best=null;
 for(const vehicle of vehicles){if(!vehicle?.id)continue;const plan=vehicle.plan??vehicleEntryPlan(vehicle);if(!plan?.ok||Math.abs(vehicle.speed??0)>.15)continue;
 const others=obstacles.filter(o=>o.id!==vehicle.id),plans=[plan];
 // Both actual side doors are possible when clear. Open motorcycle seats can
 // additionally be reached along the short saddle rather than one exact point.
 const h=plan.heading,c=Math.cos(h),s=Math.sin(h),side=plan.body.w/2+.48,dx=plan.exit.x-plan.body.x,dz=plan.exit.z-plan.body.z;
 const along=dx*s+dz*c,positions=vehicle.type==='motorcycle'?[-.32,0,.32]:[along];
 for(const lateral of [-1,1])for(const forward of positions)plans.push({...plan,exit:{...plan.exit,x:plan.body.x+lateral*side*c+forward*s,z:plan.body.z-lateral*side*s+forward*c,heading:h+lateral*Math.PI/2}});
 for(const candidate of plans){if(!canReenter(player,candidate,others,people)||!doorSweepClear(vehicle,doorSideAt(vehicle,candidate.exit),others,people,candidate.limits))continue;
 const distance=Math.hypot(player.x-candidate.exit.x,player.z-candidate.exit.z);
 if(!best||distance<best.distance||(distance===best.distance&&vehicle.id<best.vehicle.id))best={vehicle,plan:candidate,distance};}
 }return best;
}
// Fictional occupant may step through a clear side door only. Do not move a vehicle or create a person on an occupied surface.
export function planOccupantExit(vehicle,player,obstacles=[],people=[]){
 const plan=vehicleEntryPlan(vehicle);if(!plan||!player)return null;
 const selected=selectEntryVehicle(player,[vehicle],obstacles,people);if(!selected)return null;
 const {body,heading}=plan,c=Math.cos(heading),s=Math.sin(heading),side=body.w/2+.48;
 const base=vehicle.type==='bus'?body.d*.25:vehicle.type==='motorcycle'||vehicle.type==='rickshaw'||vehicle.type==='tempo'?0:-body.d*.12-.28;
 const all=[...obstacles.filter(o=>o.id!==vehicle.id),body],persons=[...people,player],reserved=[...persons,selected.plan.exit];
 // Side-door alternatives remain adjacent to the actual cabin, not an arbitrary waypoint.
 for(const sign of [1,-1])for(const offset of [0,-.82,.82,-1.14,1.14]){
 const along=Math.max(-body.d*.42,Math.min(body.d*.42,base+offset));
 const x=body.x+sign*side*c+along*s,z=body.z-sign*side*s+along*c;
 if(canStand(x,z,all,reserved,WORLD_WALK_LIMITS)){const mouthZ=vehicle.type==='bus'?body.d*.335:hasHingedDoor(vehicle.type)?body.d*.025:0,mouthX=body.x+sign*(body.w/2+.30)*c+mouthZ*s,mouthWorldZ=body.z-sign*(body.w/2+.30)*s+mouthZ*c;let clear=true;for(let i=0;i<=6;i++){const t=i/6;if(!canStand(mouthX+(x-mouthX)*t,mouthWorldZ+(z-mouthWorldZ)*t,all,persons,WORLD_WALK_LIMITS)){clear=false;break;}}if(clear&&doorSweepClear(vehicle,sign,obstacles,people)&&selectEntryVehicle(player,[{...vehicle,occupied:false}],obstacles,[...people,{x,z}]))return {x,z,heading:heading+sign*Math.PI/2,speed:0};}
 }return null;
}
const DRIVER_NAMES=['Hari','Sanjay','Meena','Niraj','Rita','Suman','Sabina','Dipak','Pema','Rabin','Nisha','Roshan','Ishani','Sagar','Kavita'];
const DRIVER_LINES=['All right. I will wait here.','Fine, but please drive carefully.','I just stopped! Give me some room, please.','Okay, take the vehicle. I will walk.'];
export function driverProfile(vehicle){const n=Math.max(0,(Number(String(vehicle.id).match(/(\d+)$/)?.[1])||1)-1),role=({bus:'bus_driver',motorcycle:'bike_driver',tempo:'tempo_driver',rickshaw:'rickshaw_driver'})[vehicle.type]??'driver';return {id:'alighted-'+vehicle.id,name:vehicle.id==='curb-taxi'?'Anil':DRIVER_NAMES[n%DRIVER_NAMES.length],role,kind:n%3===2?'female':'male',temperament:['calm','assertive','annoyed','cooperative'][n%4],greet:DRIVER_LINES[n%4],range:0,speed:.8,localOnly:true};}
// Door presentation uses the same vehicle-local coordinates as the driver-side seat.
export const hasHingedDoor=type=>!['motorcycle','rickshaw','tempo'].includes(type);
const ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
export function doorSideAt(vehicle,point){const dx=point.x-vehicle.x,dz=point.z-vehicle.z;return dx*Math.cos(vehicle.heading)-dz*Math.sin(vehicle.heading)>=0?1:-1;}
export function doorSweepClear(vehicle,side,obstacles=[],people=[],limits=WORLD_WALK_LIMITS){
 if(!hasHingedDoor(vehicle.type))return true;
 const c=Math.cos(vehicle.heading),s=Math.sin(vehicle.heading),hinge=vehicle.length*(vehicle.type==='bus'?.43:vehicle.id==='player-initial'?.27:.17),span=vehicle.length*(vehicle.type==='bus'?.19:vehicle.id==='player-initial'?.28:.29);
 const others=obstacles.filter(o=>o.id!==vehicle.id),bounds={...limits,radius:.11};
 for(let a=0;a<=8;a++){const angle=a/8*1.14;for(let t=1;t<=6;t++){const length=span*t/6,lx=side*(vehicle.width/2+length*Math.sin(angle)),lz=hinge-length*Math.cos(angle),x=vehicle.x+lx*c+lz*s,z=vehicle.z-lx*s+lz*c;
 if(!canStand(x,z,others,people,bounds))return false;}}
 return true;
}
export function makeDoorMotion(vehicle,exit,start,kind){
 if(!vehicle||!exit||!['enter','exit','driver-exit'].includes(kind))return null;
 const side=doorSideAt(vehicle,exit),h=vehicle.heading,c=Math.cos(h),s=Math.sin(h),dx=exit.x-vehicle.x,dz=exit.z-vehicle.z,bike=vehicle.type==='motorcycle',hinged=hasHingedDoor(vehicle.type),lz=hinged?vehicle.length*(vehicle.type==='bus'?.335:.025):bike?0:dx*s+dz*c;
 const x=vehicle.x+side*(bike?vehicle.width*.14:vehicle.width/2-.05)*c+lz*s,z=vehicle.z-side*(bike?vehicle.width*.14:vehicle.width/2-.05)*s+lz*c,threshold={x,z,heading:bike?h:h+side*Math.PI/2};
 const entry=kind==='enter',from=start?{...start}:{...exit},approach=entry?Math.min(1.35,Math.hypot(from.x-exit.x,from.z-exit.z)/1.05):0,opening=hinged?.70:.12,stepping=hinged?.97:bike?1.12:.90,closing=hinged?.63:.16;
 return {kind,vehicleId:vehicle.id,side,hinged,bike,heading:h,start:from,exit:{...exit},threshold,approach,opening,stepping,closing,duration:approach+opening+stepping+closing};
}
const angleDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
export function sampleDoorMotion(motion,seconds){
 const t=clamp(seconds,0,motion.duration),enter=motion.kind==='enter',approachEnd=motion.approach,openEnd=approachEnd+motion.opening,moveEnd=openEnd+motion.stepping;
 const approach=t<approachEnd,opening=t>=approachEnd&&t<openEnd,stepping=t>=openEnd&&t<moveEnd;
 const doorOpen=motion.hinged?(approach?0:opening?ease((t-approachEnd)/motion.opening):stepping?1:1-ease((t-moveEnd)/motion.closing)):0;
 const a=approach?motion.start:enter?motion.exit:motion.threshold,b=approach?motion.exit:enter?motion.threshold:motion.exit;
 const u=approach?clamp(t/Math.max(.001,motion.approach),0,1):clamp((t-openEnd)/motion.stepping,0,1),progress=ease(u),dx=b.x-a.x,dz=b.z-a.z;
 const yaw=Math.atan2(dx,dz),walkYaw=approach?yaw:enter?motion.heading-motion.side*Math.PI/2:motion.heading+motion.side*Math.PI/2;
 const heading=motion.bike&&!approach?(enter?walkYaw+angleDelta(walkYaw,motion.heading)*progress:motion.heading+angleDelta(motion.heading,walkYaw)*progress):walkYaw;
 const lift=motion.bike&&!approach?.20*Math.sin(Math.PI*progress):0,tilt=motion.bike&&!approach?motion.side*.16*Math.sin(Math.PI*progress):0;
 return {phase:approach?'approaching':opening?'opening':stepping?(motion.bike?(enter?'mounting':'dismounting'):'stepping'):'closing',seat:motion.bike?0:stepping?(enter?progress:1-progress):!approach&&!opening===enter?1:0,doorOpen,visible:enter?t<moveEnd-.03:t>=openEnd,occupied:enter?t>=moveEnd-.03:t<openEnd,position:{x:a.x+dx*progress,z:a.z+dz*progress,heading,lift,tilt,speed:(approach||stepping)?Math.hypot(dx,dz)*6*u*(1-u)/(approach?Math.max(.001,motion.approach):motion.stepping):0},done:t>=motion.duration-1e-8};
}
export function groundHeight(x,z){if(Math.abs(x)>5.8&&Math.abs(x)<=8.45)return .025;if(Math.abs(x)<=5.45&&[23,96].some(v=>Math.abs(z-v)<.285))return .11;return .005;}

// Wait for a real rig before releasing the driver from the still-preserved car.
export async function awaitRigReady(rig,{timeoutMs=30000,now=()=>performance.now(),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){const start=now();while(rig?.info?.state==='loading'&&now()-start<timeoutMs)await sleep(120);return rig?.info?.state==='ready';}

export function keyTargetIsText(target){const tag=String(target?.tagName??'').toUpperCase(),type=String(target?.type??'text').toLowerCase();return Boolean(target?.isContentEditable||tag==='TEXTAREA'||tag==='SELECT'||tag==='INPUT'&&!['button','checkbox','radio','range','submit','reset','color','file','image','hidden'].includes(type));}
export function cameraRelativeMovement(yaw,forward,right){const fx=-Math.sin(yaw),fz=-Math.cos(yaw);return {x:fx*forward-fz*right,z:fz*forward+fx*right};}
export function orbitUpdate(orbit,{yaw=0,pitch=0}={}){return {yaw:Math.atan2(Math.sin(orbit.yaw+yaw),Math.cos(orbit.yaw+yaw)),pitch:clamp(orbit.pitch+pitch,.12,.85)};}
export const TASK_LIMITS=Object.freeze({wait:20,follow:90,guide:180,maxSeparation:14,blockedAfter:8});
const dist2=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const sideBounds=p=>p.x<0?WEST_WALK_LIMITS:WALK_LIMITS;
export function taskDestination(destination,npc){const side=npc.x<0?-1:1,spot=destination==='market'?25:destination==='office'?63:destination==='road'?59.5:destination==='home'?(npc.z<61?-18:108):null;return spot===null?null:{x:side*6.23,z:spot};}
export function createTask(id,intent,npc,player){if(!['follow','wait','guide'].includes(intent?.kind)||dist2(npc,player)>CHAT_RANGE)return null;const goal=intent.kind==='guide'?taskDestination(intent.destination,npc):null;if(intent.kind==='guide'&&!goal)return null;return {actorId:id,kind:intent.kind,destination:intent.destination??null,status:'active',goal,side:npc.x<0?-1:1,elapsed:0,lostTime:0,blockedTime:0,totalMoved:0,bestGoalDistance:Infinity,waypoint:null,message:'Task accepted.'};}
export function cancelTask(task,message='Task cancelled.'){if(task?.status==='active'){task.status='cancelled';task.message=message;}return task;}
export function taskTarget(task,npc,player,dt){if(!task||task.status!=='active')return null;dt=clamp(dt||0,0,.1);task.elapsed+=dt;const d=dist2(npc,player);
 if(task.kind==='wait'){if(task.elapsed>=TASK_LIMITS.wait){task.status='completed';task.message='Waited here for 20 game seconds.';}else task.message='Waiting here • '+Math.ceil(TASK_LIMITS.wait-task.elapsed)+' s';return null;}
 if(task.elapsed>TASK_LIMITS[task.kind]){task.status='expired';task.message='Time expired. Try a shorter trip.';return null;}
 if(d>TASK_LIMITS.maxSeparation){task.lostTime+=dt;task.message='Too far away • return to your companion.';if(task.lostTime>=12){task.status='expired';task.message='Companion lost. Task ended.';}return null;}task.lostTime=0;
 if(task.kind==='guide'&&dist2(npc,task.goal)<=1.0){if(dist2(player,task.goal)<=2.5){task.status='completed';task.message='Arrived together at '+task.destination+'!';}else task.message='Destination reached • come closer to finish.';return null;}
 if(task.kind==='guide'&&d>4.4){task.message='Companion waiting • stay close.';return null;}
 if(task.kind==='follow'&&d<1.8){task.message='Following • lead the way.';return null;}
 if(task.kind==='follow'&&player.x*task.side < 0){task.message='I will stay on this sidewalk. Come back.';return null;}
 const limits=sideBounds(npc);const target=task.kind==='guide'?task.goal:{x:clamp(player.x,limits.minX+.04,limits.maxX-.04),z:player.z-Math.sign(player.z-npc.z)*1.2};
 task.message=task.kind==='guide'?'Guiding you to '+task.destination+' • follow on the same sidewalk.':'Following you along this sidewalk.';return target;
}
function segmentClear(from,to,obstacles,people,limits){const n=Math.max(1,Math.ceil(dist2(from,to)/.12));for(let i=1;i<=n;i++){const t=i/n;if(!canStand(from.x+(to.x-from.x)*t,from.z+(to.z-from.z)*t,obstacles,people,limits))return false;}return true;}
export function moveTaskNpc(task,npc,target,dt,obstacles,people,speed=1.05){if(!target||task.status!=='active')return 0;const limits=sideBounds(npc),before={x:npc.x,z:npc.z},len=dist2(npc,target);
 if(len<.05){npc.speed=0;return 0;}
 const dZ=target.z-npc.z,dir=Math.sign(dZ)||1,advance=Math.min(1.2,len);const direct={x:npc.x+(target.x-npc.x)*advance/len,z:npc.z+dZ*advance/len};
 let aim=task.waypoint;if(aim&&(!segmentClear(npc,aim,obstacles,people,limits)||dist2(npc,aim)<.16)){task.waypoint=null;aim=null;}
 if(!aim){if(segmentClear(npc,direct,obstacles,people,limits))aim=direct;else{
 const lanes=[limits.minX+.07,limits.minX+.45,(limits.minX+limits.maxX)/2,limits.maxX-.45,limits.maxX-.07];
 let candidates=lanes.flatMap(x=>[.7,.3,0,-.3].map(dz=>({x,z:clamp(npc.z+dir*dz,limits.minZ,limits.maxZ)}))).filter(c=>dist2(npc,c)>.12&&segmentClear(npc,c,obstacles,people,limits)&&segmentClear(c,{x:c.x,z:clamp(c.z+dir*.55,limits.minZ,limits.maxZ)},obstacles,people,limits));
 candidates.sort((a,b)=>dist2(a,target)+.45*dist2(a,npc)-(dist2(b,target)+.45*dist2(b,npc)));aim=candidates[0];if(aim)task.waypoint=aim;
 }}
 if(aim){let dx=aim.x-npc.x,dz=aim.z-npc.z,m=Math.hypot(dx,dz);if(m>.03)stepPerson(npc,dx/m,dz/m,dt,obstacles,people,Math.min(speed,m/Math.max(dt,.001)),limits);else npc.speed=0;}
 else npc.speed=0;
 const moved=dist2(npc,before);task.totalMoved+=moved;const afterDist=dist2(npc,target);let progress=false;if(task.kind==='guide'){if(afterDist<task.bestGoalDistance-.045){task.bestGoalDistance=afterDist;progress=true;}}else progress=dist2(before,target)-afterDist>.005;if(progress)task.blockedTime=0;else{task.blockedTime+=dt;if(moved<.002)task.message='Path blocked • waiting for clearance.';if(task.blockedTime>TASK_LIMITS.blockedAfter){task.status='blocked';task.message='Path stayed blocked. Task ended safely.';}}return moved;
}


// Original in-game lane assistance, using only simulated world geometry and actual
// Rapier controls. It deliberately stops before the small loop's U-turns.
export const DEFAULT_AUTO_ROAD=Object.freeze({laneX:2.55,turnSouth:-30,turnNorth:128,crosswalkZ:63,stopOffset:3.5,speedLimit:30/3.6,wetLimit:24/3.6,bumpLimit:3.4,speedBumps:[23,96],roadHalfWidth:5.75});
const angleWrap=v=>Math.atan2(Math.sin(v),Math.cos(v));
const vehicleYaw=q=>Math.atan2(2*(q.x*q.z+q.w*q.y),1-2*(q.x*q.x+q.y*q.y));
function autoPose(snapshot){
 const p=snapshot?.position,q=snapshot?.rotation,d=snapshot?.dimensions;
 if(!p||!q||!d||![p.x,p.z,q.x,q.y,q.z,q.w,snapshot.speedMps,d.width,d.length].every(Number.isFinite))return null;
 return {x:p.x,z:p.z,heading:vehicleYaw(q),upright:1-2*(q.x*q.x+q.z*q.z),speed:Math.abs(snapshot.speedMps),width:d.width,length:d.length,backwards:(snapshot.velocity?.x??0)*Math.sin(vehicleYaw(q))+(snapshot.velocity?.z??0)*Math.cos(vehicleYaw(q))<-.25};
}
export function engageAutoDrive(snapshot,road=DEFAULT_AUTO_ROAD){
 const p=autoPose(snapshot);
 if(!p||snapshot.damage?.breakdown||p.upright<.90||p.backwards)return {enabled:false,reason:'Stop upright with a working vehicle.'};
 const direction=Math.cos(p.heading)>=0?1:-1,nominal=direction===1?0:Math.PI;
 if(Math.abs(p.x)>road.roadHalfWidth-p.width/2-.35||p.z<road.turnSouth+2||p.z>road.turnNorth-2||Math.abs(angleWrap(p.heading-nominal))>.65||p.speed>road.speedLimit+.3)return {enabled:false,reason:'Align with a straight road at a safe speed first.'};
 return {enabled:true,direction,laneX:direction*road.laneX,reason:'Following the local lane',targetSpeed:0};
}
function obstacleExtent(v){
 const w=Number.isFinite(v.width)?v.width:Number.isFinite(v.w)?v.w:.65,l=Number.isFinite(v.length)?v.length:Number.isFinite(v.depth)?v.depth:Number.isFinite(v.d)?v.d:.65;
 const h=Number.isFinite(v.heading)?v.heading:0,c=Math.abs(Math.cos(h)),s=Math.abs(Math.sin(h));
 return {x:w/2*c+l/2*s,z:w/2*s+l/2*c};
}
export function autoDriveControl(mode,snapshot,{road=DEFAULT_AUTO_ROAD,vehicles=[],obstacles=[],pedestrians=[],signal=null,wet=false}={}){
 const stop=(reason,disengage=false)=>({throttle:0,steer:0,brake:true,targetSpeed:0,reason,disengage});
 if(!mode?.enabled)return {throttle:0,steer:0,brake:false,targetSpeed:0,reason:'Manual',disengage:false};
 const p=autoPose(snapshot);if(!p||snapshot.damage?.breakdown||p.upright<.90||p.backwards)return stop('Vehicle unavailable — take control',true);
 const direction=mode.direction,nominal=direction===1?0:Math.PI;
 if(Math.abs(p.x)>road.roadHalfWidth-p.width/2-.20||p.z<road.turnSouth+1||p.z>road.turnNorth-1||Math.abs(angleWrap(p.heading-nominal))>.85)return stop('Off route — take control',true);
 const lane=mode.laneX,yawError=angleWrap(nominal+direction*Math.atan2(lane-p.x,Math.max(7,p.speed*2.0))-p.heading);
 let steer=clamp(yawError*1.45,-.52,.52);
 const decel=wet?1.35:2.0,limit=Math.min(wet?road.wetLimit:road.speedLimit,wet?4.2:5.6);
 let target=limit,reason='Following the local lane',gap=Infinity,emergency=false;
 const lower=(value,why)=>{if(value<target){target=Math.max(0,value);reason=why;}};
 const stopFor=(distance,why,lead=0)=>{if(distance<0){if(distance>-p.length)emergency=true;distance=0;}gap=Math.min(gap,distance);lower(Math.sqrt(Math.max(0,2*decel*(distance-2.0)+lead*lead)),why);lower(Math.max(0,lead+(distance-3.5)/1.35),why);if(distance<2.3||p.speed*p.speed/(2*decel)+1.0>=distance)emergency=true;};
 // During a lane merge, use the entire swept x corridor, not only the target lane.
 const correction=Math.abs(lane-p.x),minX=Math.min(p.x,lane)-p.width/2-.22,maxX=Math.max(p.x,lane)+p.width/2+.22;
 for(const [items,label] of [[vehicles,'Vehicle ahead'],[obstacles,'Road obstacle'],[pedestrians,'Pedestrian ahead']]){
  for(const v of items){if(!Number.isFinite(v?.x)||!Number.isFinite(v?.z))continue;const ex=obstacleExtent(v);if(v.x+ex.x<minX||v.x-ex.x>maxX)continue;
   const longitudinal=direction*(v.z-p.z);if(longitudinal+ex.z<-p.length/2-.2)continue;
   const d=longitudinal-ex.z-p.length/2;
   const lead=label==='Vehicle ahead'&&Math.cos(v.heading??0)*direction>.8?Math.max(0,Number(v.speed)||0):0;
   if(d<42)stopFor(d,label,lead);
  }
 }
 const cross=road.crosswalkZ,stopZ=cross-direction*road.stopOffset,line=direction*(stopZ-p.z)-p.length/2;
 if((!signal||signal.phase!=='green'||signal.pedestrianWalk===true)&&direction*(cross-p.z)>p.length/2&&line<55)stopFor(Math.max(0,line),'Waiting at signal');
 const endZ=direction===1?road.turnNorth-2:road.turnSouth+2,endGap=direction*(endZ-p.z)-p.length/2;
 if(endGap<55)stopFor(Math.max(0,endGap),'Route end — take control');
 for(const bump of road.speedBumps??[]){const d=direction*(bump-p.z)-p.length/2;if(d>=-p.length&&d<12)lower(Math.sqrt(road.bumpLimit**2+2*decel*Math.max(0,d)),'Speed bump');}
 if(correction>1.25)lower(2.2,'Merging into lane');
 if(emergency||target<.25||p.speed>target+.35)return {throttle:0,steer:p.speed>.25?steer:0,brake:true,targetSpeed:target,reason,gap,disengage:false};
 const throttle=clamp((target-p.speed)*.52,0,.58);return {throttle,steer,brake:false,targetSpeed:target,reason,gap,disengage:false};
}

// A hold/release turn owns one capture and one explicitly sent message only.
export class LiveVoiceTurn {
 constructor({mic,valid,send,cancelOutput,status}){Object.assign(this,{mic,valid,send,cancelOutput,status});this.phase='idle';this.target=null;this.sequence=0;}
 get busy(){return this.phase!=='idle';}
 show(phase,reason=''){this.phase=phase;this.status?.(phase,reason,this.target);}
 async start(target){if(this.busy||this.mic.state!=='idle'||!target||!this.valid(target))return false;const seq=++this.sequence;this.target=target;this.show('requesting','Waiting for microphone permission');const started=await this.mic.start();if(seq!==this.sequence)return false;if(!started||!this.valid(target)){this.cancel('Microphone unavailable or interrupted');return false;}if(this.phase==='requesting')this.show('recording','Release V to send');return true;}
 micState(state,reason){if(this.phase==='requesting'&&state==='recording')this.show('recording','Release V to send');else if(this.phase==='recording'&&state==='ready')this.cancel('8-second limit reached. Nothing sent.');else if((this.phase==='recording'||this.phase==='requesting')&&state==='idle')this.cancel(reason||'Recording stopped. Nothing sent.');}
 async release(){if(this.phase==='requesting'){this.cancel('Released before permission. Nothing sent.');return false;}if(this.phase!=='recording')return false;const target=this.target,seq=this.sequence;if(!this.valid(target)){this.cancel('Conversation interrupted. Nothing sent.');return false;}this.show('releasing');if(!this.mic.finish()){this.cancel('Recording too short. Nothing sent.');return false;}const pcm=this.mic.take();if(!pcm||!this.valid(target)||seq!==this.sequence){this.cancel('Recording discarded. Nothing sent.');return false;}this.show('sending','Waiting for reply');try{await this.send(pcm,target,seq);}catch{}finally{if(seq===this.sequence&&this.phase==='sending')this.complete();}return true;}
 respond(seq){if(seq!==this.sequence||this.phase!=='sending'||!this.valid(this.target))return false;this.show('responding','Reply playing');return true;}
 complete(){this.target=null;this.show('idle');}
 cancel(reason='Voice stopped'){if(!this.busy)return false;const owns=['requesting','recording','releasing'].includes(this.phase);if(this.phase==='sending')reason+=' · turn may already have reached OpenAI.';++this.sequence;this.target=null;this.show('idle',reason);if(owns)this.mic.discard(reason);this.cancelOutput?.();return true;}
 tick(){if(this.busy&&!this.valid(this.target))this.cancel('Conversation interrupted');}
}

// Local, opt-in fictional identity/NPC dialogue pairs. No audio or provider credentials are accepted.
export const MEMORY_STORAGE_KEY='monsoon-roads:npc-memory:v1', MEMORY_PAIR_CAP=4, MEMORY_TEXT_CAP=300, MEMORY_CONTEXT_CAP=60, MEMORY_TTL_MS=30*24*60*60*1000;
const memoryNpcIds=new Set(NPC_PROFILES.map(p=>p.id));
const canRemember=id=>memoryNpcIds.has(id)||!!residentProfile(id);
const memoryName=name=>sanitizeName(name).normalize('NFC');
function memoryText(value){if(typeof value!=='string')return null;const text=value.trim();if(!text||/\b(?:sk-[a-z0-9_-]{12,}|bearer\s+[a-z0-9._-]{12,}|(?:password|api[ _-]?key|secret|access[ _-]?token)\s*(?:[:=]|is\b)|\d{3}-\d{2}-\d{4})/i.test(text)||/\b(?:\d[ -]?){13,19}\b/.test(text))return null;return text.slice(0,MEMORY_TEXT_CAP).replace(/[\uD800-\uDBFF]$/u,'');}
function memoryPair(value){const user=memoryText(value?.user),assistant=memoryText(value?.assistant);return user&&assistant?{user,assistant}:null;}
function memoryEntry(value){if(!value||typeof value.player!=='string'||value.player!==memoryName(value.player)||!canRemember(value.npc)||!Number.isFinite(value.updatedAt)||value.updatedAt<0||!Array.isArray(value.turns)||value.turns.length>MEMORY_PAIR_CAP)return null;const turns=value.turns.map(memoryPair);return turns.every(Boolean)?{player:value.player,npc:value.npc,updatedAt:value.updatedAt,turns}:null;}
export class LocalNpcMemory {
 constructor(storage,now=()=>Date.now()){this.storage=storage;this.now=now;this.generation=0;this.available=true;}
 read(){try{const raw=this.storage.getItem(MEMORY_STORAGE_KEY);if(raw===null){this.available=true;return{raw,entries:[],revision:0};}if(raw.length>500000)throw Error('limit');const obj=JSON.parse(raw);if(obj?.version!==1||!Number.isSafeInteger(obj.revision)||obj.revision<0||!Array.isArray(obj.entries)||obj.entries.length>MEMORY_CONTEXT_CAP)throw Error('shape');const entries=obj.entries.map(memoryEntry);if(entries.some(e=>!e)||new Set(entries.map(e=>JSON.stringify([e.player,e.npc]))).size!==entries.length)throw Error('invalid');this.available=true;return{raw,entries:entries.filter(e=>e.updatedAt<=this.now()&&this.now()-e.updatedAt<=MEMORY_TTL_MS),revision:obj.revision};}catch{this.available=false;return null;}}
 get(name,npc){const state=this.read();if(!state)return null;return state.entries.find(e=>e.player===memoryName(name)&&e.npc===npc)?.turns.map(t=>({...t}))??[];}
 invalidate(){this.generation++;}
 begin(name,npc,enabled){if(!enabled||!canRemember(npc))return null;const state=this.read();if(!state)return null;const player=memoryName(name),turns=state.entries.find(e=>e.player===player&&e.npc===npc)?.turns??[];return{generation:this.generation,raw:state.raw,player,npc,turns:turns.map(t=>({...t}))};}
 write(entries,revision){try{this.storage.setItem(MEMORY_STORAGE_KEY,JSON.stringify({version:1,revision,entries}));this.available=true;return true;}catch{this.available=false;return false;}}
 save(token,user,assistant){if(!token||token.generation!==this.generation)return{saved:false,reason:'Conversation memory changed.'};const pair=memoryPair({user,assistant});if(!pair)return{saved:false,reason:'Transcript unavailable or potentially sensitive text; not saved.'};const current=this.read();if(!current||current.raw!==token.raw)return{saved:false,reason:'Local memory changed or unavailable; not saved.'};const entries=current.entries.filter(e=>!(e.player===token.player&&e.npc===token.npc));entries.push({player:token.player,npc:token.npc,updatedAt:this.now(),turns:[...token.turns,pair].slice(-MEMORY_PAIR_CAP)});return this.write(entries.slice(-MEMORY_CONTEXT_CAP),current.revision+1)?{saved:true,count:Math.min(MEMORY_PAIR_CAP,token.turns.length+1)}:{saved:false,reason:'Browser storage unavailable; not saved.'};}
 clear(name,npc){this.invalidate();const state=this.read();if(!state)return false;return this.write(state.entries.filter(e=>!(e.player===memoryName(name)&&e.npc===npc)),state.revision+1);}
 clearAll(){this.invalidate();const state=this.read();return this.write([],state?state.revision+1:1);}
}

// Attended conversation context lives only in this page, never in browser storage.
export class NpcConversation {
 constructor(now=()=>Date.now()){this.now=now;this.generation=0;this.clear();}
 clear(){this.generation++;this.actor=null;this.name=null;this.turns=[];this.count=0;this.language=null;this.expires=0;}
 start(actor,name,language){this.clear();this.actor=actor;this.name=name;this.language=language;this.expires=this.now()+120000;return this.generation;}
 valid(actor,name){return !!this.actor&&this.actor===actor&&this.name===name&&this.now()<this.expires&&this.count<8;}
 begin(actor,name){return this.valid(actor,name)?{generation:this.generation,turns:this.turns.map(t=>({...t})),language:this.language}:null;}
 record(token,user,assistant,language){if(!token||token.generation!==this.generation||!this.valid(this.actor,this.name))return false;this.count++;this.language=language||this.language;this.expires=this.now()+120000;const pair=memoryPair({user,assistant});if(pair)this.turns=[...this.turns,pair].slice(-MEMORY_PAIR_CAP);return !!pair;}
}

// Share the active driving world's colliders. Query a small neighbourhood for
// movement, camera and door sweeps instead of testing every building per step.
export function createWalkWorld(place,terrain,boxes,streetProps=[]){
 const district=place.id!=='street',half=place.half-.4;
 const limits={minX:-half,maxX:half,minZ:-half,maxZ:half,radius:.28};
 const height=district?(x,z)=>(terrain?.height(x,z)??0)+.055:
  (x,z)=>Math.abs(x)<8.5&&z>=-35&&z<=136?groundHeight(x,z):.04;
 const walls=boxes.filter(b=>b.height>.2).map(b=>({
  x:b.x,z:b.z,w:b.width,d:b.depth,heading:b.yaw??0
 }));
 if(!district){
  walls.push(...streetProps);
  for(const [x,z] of place.trees??[])walls.push({x,z,w:.44,d:.44});
 }
 const grid=new Map(),cell=n=>Math.floor(n/16);
 for(const wall of walls){
  const r=Math.hypot(wall.w,wall.d)/2+10;
  for(let i=cell(wall.x-r);i<=cell(wall.x+r);i++)for(let j=cell(wall.z-r);j<=cell(wall.z+r);j++){
   const key=i+','+j;
   if(!grid.has(key))grid.set(key,[]);
   grid.get(key).push(wall);
  }
 }
 const nearby=({x,z})=>grid.get(cell(x)+','+cell(z))??[];
 function adjustCamera(eye,focus){
  const walls=nearby(focus),dx=eye.x-focus.x,dz=eye.z-focus.z,dy=eye.y-focus.y;
  const bounds={...limits,radius:.16};
  for(let i=1;i<=32;i++){
   const t=i/32,x=focus.x+dx*t,z=focus.z+dz*t;
   if(canStand(x,z,walls,null,bounds)&&focus.y+dy*t>=height(x,z)+.25)continue;
   const k=(i-1)/32;
   eye.set(focus.x+dx*k,focus.y+dy*k,focus.z+dz*k);break;
  }
 }
 return {place:place.id,streets:[...(place.roads??[]),...(place.paths??[])],district,limits,height,nearby,adjustCamera};
}
