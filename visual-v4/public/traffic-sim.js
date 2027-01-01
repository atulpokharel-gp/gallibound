// Deterministic original traffic AI for the fictional GalliBound bazaar.
// Coordinates match drive.js. Distances are metres, speeds are metres/second.
export const TRAFFIC_ROAD=Object.freeze({
 laneX:2.55,turnSouth:-30,turnNorth:128,crosswalkZ:63,stopOffset:3.5,
 speedLimit:30/3.6,wetLimit:24/3.6,turnLimit:2.0,bumpLimit:3.4,
 speedBumps:Object.freeze([23,96]),roadHalfWidth:5.75
});
const R=TRAFFIC_ROAD,C=R.turnNorth-R.turnSouth,A=Math.PI*R.laneX,L=2*(C+A);
const mod=(x,n)=>((x%n)+n)%n,clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const dist=(s,t)=>mod(t-s,L);
const types=Object.freeze([
 {type:'sedan',length:4.2,width:1.8,height:1.45,cruise:7.7},
 {type:'hatchback',length:3.65,width:1.65,height:1.5,cruise:7.1},
 {type:'taxi',length:4.05,width:1.75,height:1.5,cruise:7.9},
 {type:'suv',length:4.45,width:1.9,height:1.78,cruise:7.25},
 {type:'van',length:4.65,width:1.9,height:2.15,cruise:6.4},
 {type:'motorcycle',length:2.15,width:.78,height:1.65,cruise:7.95},
 {type:'bus',length:5.5,width:2.05,height:2.65,cruise:5.6,dwell:3.2},
 {type:'tempo',length:3.25,width:1.35,height:1.9,cruise:5.8,dwell:2.1},
 {type:'rickshaw',length:2.7,width:1.15,height:1.75,cruise:4.6,dwell:1.4},
 {type:'ev-sedan',length:4.65,width:1.86,height:1.48,cruise:7.8},
 {type:'ev-suv',length:4.8,width:1.98,height:1.75,cruise:7.3},
 {type:'sports',length:4.4,width:1.94,height:1.26,cruise:8.1},
 {type:'luxury',length:4.95,width:1.96,height:1.53,cruise:7.5}
]);
export const TRAFFIC_TYPES=types;
export function trafficPose(s){
 s=mod(s,L);
 if(s<C)return {x:R.laneX,z:R.turnSouth+s,heading:0};
 if(s<C+A){const a=(s-C)/R.laneX;return {x:R.laneX*Math.cos(a),z:R.turnNorth+R.laneX*Math.sin(a),heading:-a};}
 if(s<2*C+A)return {x:-R.laneX,z:R.turnNorth-(s-C-A),heading:Math.PI};
 const a=(s-2*C-A)/R.laneX;return {x:-R.laneX*Math.cos(a),z:R.turnSouth-R.laneX*Math.sin(a),heading:Math.PI-a};
}
export function trafficSignal(t){
 const p=mod(t,34);
 if(p<18)return {phase:'green',remaining:18-p,pedestrianWalk:false};
 if(p<21)return {phase:'amber',remaining:21-p,pedestrianWalk:false};
 return {phase:'red',remaining:34-p,pedestrianWalk:p>=23&&p<31};
}
const stops=[R.crosswalkZ-R.stopOffset-R.turnSouth,C+A+R.turnNorth-R.crosswalkZ-R.stopOffset];
const pickups=[41-R.turnSouth,C+A+R.turnNorth-84];
const bumps=R.speedBumps.flatMap(z=>[z-R.turnSouth,C+A+R.turnNorth-z]);
function capApproach(s,target,limit,brake,lead=0){
 const d=dist(s,target)-lead;return d<25?Math.sqrt(limit*limit+2*brake*Math.max(0,d)):Infinity;
}
// A projected rectangular vehicle footprint; pedestrian footprints are small circles.
// Sample the near forward path to cover curved pockets, not just a single world-axis lane.
function obstacleGap(v,object){
 const {x,z}=object??{};if(!Number.isFinite(x)||!Number.isFinite(z))return Infinity;
 const width=clamp(Number.isFinite(object.width)?object.width:.7,.35,7);
 const depth=clamp(Number.isFinite(object.depth)?object.depth:.7,.35,9);
 const heading=Number.isFinite(object.heading)?object.heading:0;
 const c=Math.cos(heading),sn=Math.sin(heading);
 const p=trafficPose(v.s);
 function hits(q){
   // Separating-axis test for two horizontal oriented rectangles, plus clearance.
   const dx=x-q.x,dz=z-q.z, a=Math.cos(q.heading),b=Math.sin(q.heading);
   const hx=v.width*.5+.18,hz=v.length*.5+.2,ox=width*.5,oz=depth*.5;
   const axes=[[a,-b],[b,a],[c,-sn],[sn,c]];
   return axes.every(([ux,uz])=>Math.abs(dx*ux+dz*uz)<=
     hx*Math.abs(a*ux-b*uz)+hz*Math.abs(b*ux+a*uz)+ox*Math.abs(c*ux-sn*uz)+oz*Math.abs(sn*ux+c*uz));
 }
 if(Math.hypot(p.x-x,p.z-z)>37)return Infinity;
 if(hits(p)){
   // Never reverse into traffic. Allow forward departure if the overlap is already behind.
   const forward=(x-p.x)*Math.sin(p.heading)+(z-p.z)*Math.cos(p.heading);
   if(forward>=-.1)return 0;
   if(hits(trafficPose(v.s+1)))return 0;
 }
 for(let d=.5;d<=28;d+=.5){if(hits(trafficPose(v.s+d)))return Math.max(0,d-.5);}
 return Infinity;
}

// Closest point on the actual oriented body footprint. No expanded safety margin is
// used for contact accounting; radius is the fictional pedestrian collision capsule.
function footDistance(v,pose,foot){
 const c=Math.cos(pose.heading),s=Math.sin(pose.heading),dx=foot.x-pose.x,dz=foot.z-pose.z;
 const lx=dx*c-dz*s,lz=dx*s+dz*c,hx=v.width*.5,hz=v.length*.5;
 const bx=clamp(lx,-hx,hx),bz=clamp(lz,-hz,hz);
 let nx=lx-bx,nz=lz-bz,mag=Math.hypot(nx,nz);
 if(mag<1e-7){
   if(hx-Math.abs(lx)<hz-Math.abs(lz)){nx=Math.sign(lx)||1;nz=0;}else{nx=0;nz=Math.sign(lz)||1;}
   mag=1;
 }
 return {distance:Math.hypot(lx-bx,lz-bz)-foot.radius,normalX:(nx*c+nz*s)/mag,normalZ:(-nx*s+nz*c)/mag};
}
function interpolateFoot(foot,t){
 return {x:foot.from.x+(foot.to.x-foot.from.x)*t,z:foot.from.z+(foot.to.z-foot.from.z)*t,radius:foot.radius};
}
function actualFootContact(v,travel,foot){
 // A crossing already intersecting at tick start is not a new impact. This also
 // prevents generating an event from a teleported/invalid player position.
 const start=footDistance(v,trafficPose(v.s),interpolateFoot(foot,0));
 if(start.distance<=0)return {initial:true,fraction:0,...start};
 const samples=clamp(Math.ceil((travel+Math.hypot(foot.to.x-foot.from.x,foot.to.z-foot.from.z))/.035),4,32);
 for(let i=1;i<=samples;i++){
   const f=i/samples,p=trafficPose(v.s+travel*f),position=interpolateFoot(foot,f);
   const d=footDistance(v,p,position);
   if(d.distance>0)continue;
   // Find the first contact rather than moving to a frame's deeply overlapping end.
   let lo=(i-1)/samples,hi=f;
   for(let j=0;j<12;j++){const mid=(lo+hi)/2;if(footDistance(v,trafficPose(v.s+travel*mid),interpolateFoot(foot,mid)).distance<=0)hi=mid;else lo=mid;}
   const at=trafficPose(v.s+travel*hi),player=interpolateFoot(foot,hi);
   return {initial:false,fraction:hi,pose:at,player,...footDistance(v,at,player)};
 }
 return null;
}
function footSample(raw){
 if(!raw||!Number.isFinite(raw.x)||!Number.isFinite(raw.z)||Math.abs(raw.x)>1000||Math.abs(raw.z)>1000)return null;
 return {x:raw.x,z:raw.z,radius:clamp(Number.isFinite(raw.radius)?raw.radius:.32,.18,.55),fallen:raw.fallen===true};
}


export const VEHICLE_LIFECYCLE=Object.freeze({trafficRespawnSeconds:30,abandonedSeconds:90,wreckSeconds:45,curbRespawnSeconds:90,distantRadius:82,populationCap:22});
export const CURBSIDE_SLOTS=Object.freeze([
 Object.freeze({id:'curb-bike',type:'motorcycle',x:4.70,z:-13.5,heading:0,occupied:false}),
 Object.freeze({id:'curb-rickshaw',type:'rickshaw',x:-4.65,z:-10,heading:Math.PI,occupied:false}),
 Object.freeze({id:'curb-taxi',type:'taxi',x:4.65,z:-19,heading:0,occupied:true})
]);
const finitePose=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.z);
const radiusOf=o=>Math.hypot(Number(o.width)||Number(o.w)||.7,Number(o.length)||Number(o.depth)||Number(o.d)||.7)*.5;
const distant=(pose,viewer,active)=>finitePose(viewer)&&Math.hypot(pose.x-viewer.x,pose.z-viewer.z)>=VEHICLE_LIFECYCLE.distantRadius&&
 (!finitePose(active)||Math.hypot(pose.x-active.x,pose.z-active.z)>=VEHICLE_LIFECYCLE.distantRadius);
function worldClear(candidate,others,margin=.7){
 return others.every(o=>!finitePose(o)||Math.hypot(candidate.x-o.x,candidate.z-o.z)>=radiusOf(candidate)+radiusOf(o)+margin);
}
function routeReplacement(spec,viewer,active,vehicles,obstacles,serial){
 if(!finitePose(viewer))return null;
 // Deterministic rotated search, both lane directions, straight sections only.
 const candidates=[];
 for(const base of [0,C+A])for(let local=9;local<C-9;local+=3){
   const s=base+local,p=trafficPose(s);
   if(Math.abs(p.z-R.crosswalkZ)<8||R.speedBumps.some(z=>Math.abs(p.z-z)<6))continue;
   candidates.push({s,...p});
 }
 for(let i=0;i<candidates.length;i++){
   const c=candidates[(i+serial*17)%candidates.length],pose={...spec,...c};
   if(!distant(pose,viewer,active)||!worldClear(pose,[active,...obstacles],.85))continue;
   if(vehicles.some(v=>Math.min(dist(c.s,v.s),dist(v.s,c.s))<(spec.length+v.length)*.5+3.0))continue;
   if(!worldClear(pose,vehicles.map(v=>({...v,...trafficPose(v.s)})),.85))continue;
   return c;
 }
 return null;
}
// Pure parked manager. It does not mutate the game records or create meshes; the
// client atomically applies returned retire/spawn actions against its own fleet.
export function createParkedVehicleLifecycle(){
 let clock=0,serial=0,retiredTotal=0,spawnedTotal=0;
 const idleSince=new Map(),vacantSince=new Map();
 const slots=CURBSIDE_SLOTS;
 function update({time,viewer,active,parked=[],traffic=[],pedestrians=[],protectedIds=[],paused=false}={}){
   if(Number.isFinite(time))clock=Math.max(clock,time);
   const records=Array.isArray(parked)?parked:[];
   const protectedSet=new Set(protectedIds);if(active?.id)protectedSet.add(active.id);
   const presentIds=new Set(records.map(r=>r.id));for(const id of idleSince.keys())if(!presentIds.has(id))idleSince.delete(id);
   const retireIds=[];
   for(const r of records){
     const v=r.vehicle??r,id=r.id??v.id;
     if(!id||!finitePose(v)||v.occupied===true||protectedSet.has(id)||r.persistent===true||v.doorOpen>0){
       idleSince.delete(id);continue;
     }
     if(!idleSince.has(id))idleSince.set(id,clock);
     const wreck=r.state?.damage?.breakdown===true||v.breakdown===true||Number(v.condition)<20;
     const due=wreck?VEHICLE_LIFECYCLE.wreckSeconds:VEHICLE_LIFECYCLE.abandonedSeconds;
     if(!paused&&clock-idleSince.get(id)>=due&&distant(v,viewer,active)){
       retireIds.push(id);idleSince.delete(id);
     }
   }
   const remaining=records.filter(r=>!retireIds.includes(r.id));
   let population=remaining.length+(Array.isArray(traffic)?traffic.length:0)+(active?1:0);
   const spawns=[];
   for(const slot of slots){
     const occupied=remaining.some(r=>(r.slotId===slot.id||r.id===slot.id)&&Math.hypot((r.vehicle??r).x-slot.x,(r.vehicle??r).z-slot.z)<1.5);
     if(occupied){vacantSince.delete(slot.id);continue;}
     if(!vacantSince.has(slot.id))vacantSince.set(slot.id,clock);
     if(paused||clock-vacantSince.get(slot.id)<VEHICLE_LIFECYCLE.curbRespawnSeconds||population>=VEHICLE_LIFECYCLE.populationCap)continue;
     const spec=types.find(t=>t.type===slot.type),candidate={...spec,...slot};
     if(!distant(candidate,viewer,active)||!worldClear(candidate,[active,...traffic,...remaining.map(r=>r.vehicle??r),...pedestrians,...spawns],.8))continue;
     const id=slot.id+'-r'+(++serial);
     spawns.push({...candidate,id,slotId:slot.id,persistent:true,speed:0,travel:0,condition:100,reason:'parked'});population++;vacantSince.delete(slot.id);
   }
   retiredTotal+=retireIds.length;spawnedTotal+=spawns.length;
   return {retireIds,spawns,telemetry:{time:clock,retiredTotal,curbRespawns:spawnedTotal,pendingCurbslots:[...vacantSince.entries()].map(([id,since])=>({id,remaining:Math.max(0,VEHICLE_LIFECYCLE.curbRespawnSeconds-clock+since)})),pendingRetirements:[...idleSince.keys()],population}};
 }
 return {update};
}

export function createTrafficSimulation({count=13,seed=757}={}){
 count=clamp(Math.floor(Number.isFinite(count)?count:13),2,15);
 let state=seed>>>0;const rand=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
 // Initial positions are evenly spaced; add small deterministic variation but never spawn on a stop line.
 let vehicles=Array.from({length:count},(_,i)=>{
   const spec=types[i%types.length];
   return {...spec,colorIndex:i,id:'traffic-'+(i+1),s:mod(18+i*L/count+(rand()-.5)*3,L),
    travel:0,speed:0,braking:false,reason:'starting',pickupIndex:i%2,pickupRemaining:0,pickupServed:false};
 });
 let time=0,acc=0,droppedTime=0;
 const relinquished=new Map(),replacementQueue=new Map();
 let nextVehicleId=count,respawnedTotal=0,lastRespawn=null,nextSpawnCheck=0;
 let lastFoot=null,episodeSequence=0,lastContacts=[],lastSweeps=[];
 const contactEpisodes=new Map();
 const h=1/30,following=1.15,minGap=2.1;
 function tick(options,foot,stepContacts,stepSweeps){
   const wet=options.wet===true,brake=wet?1.65:2.65,emergency=wet?3.3:5.2;
   const signal=trafficSignal(time);
   const pedestrians=Array.isArray(options.pedestrians)?options.pedestrians.slice(0,32):[];
   const parked=Array.isArray(options.parkedVehicles)?options.parkedVehicles.slice(0,24):[];
   const crossingOccupied=[...pedestrians,foot?.to].some(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z)&&Math.abs(p.x)<R.roadHalfWidth+.25&&Math.abs(p.z-R.crosswalkZ)<1.8);
   const sorted=[...vehicles].sort((a,b)=>a.s-b.s),next=[];
   for(let i=0;i<sorted.length;i++){
     const v=sorted[i],lead=sorted[(i+1)%sorted.length],gap=sorted.length===1?L-v.length:dist(v.s,lead.s)-(v.length+lead.length)/2;
     let target=Math.min(v.cruise,wet?R.wetLimit:R.speedLimit),reason='cruise',hard=Infinity;
     const limit=(value,why)=>{if(value<target){target=Math.max(0,value);reason=why;}};
     // Reserve enough room to stop behind a queue; always cap swept movement as a last resort.
     limit(Math.max(0,(gap-minGap)/following),'following');
     limit(Math.sqrt(Math.max(0,lead.speed*lead.speed+2*brake*(gap-minGap))),'following');
     hard=Math.max(0,gap-minGap);
     let pickupRemaining=v.pickupRemaining,pickupIndex=v.pickupIndex,pickupServed=v.pickupServed;
     if(v.dwell){
       const room=dist(v.s,pickups[pickupIndex]);
       if(pickupRemaining>0){
         pickupRemaining=Math.max(0,pickupRemaining-h);limit(0,'passenger pickup');hard=0;
         if(pickupRemaining===0){pickupIndex=(pickupIndex+1)%pickups.length;pickupServed=false;}
       }else if(room<25){
         limit(Math.sqrt(2*brake*Math.max(0,room-.12)),'passenger pickup');hard=Math.min(hard,Math.max(0,room-.12));
         if(room<.18&&v.speed<.08&&!pickupServed){pickupRemaining=v.dwell;pickupServed=true;}
       }
     }
     const s=v.s,turning=(s>=C&&s<C+A)||(s>=2*C+A);
     const turnSpeed=v.type==='bus'?1.45:v.type==='rickshaw'?1.6:R.turnLimit;
     if(turning)limit(turnSpeed,'turn');
     else for(const entry of [C,2*C+A])limit(capApproach(s,entry,turnSpeed,brake,v.length*.5),'turn');
     for(const bump of bumps){
       if(dist(bump,s)<v.length*.5+1.0)limit(R.bumpLimit,'speed bump');
       limit(capApproach(s,bump,R.bumpLimit,brake,v.length*.5+1.0),'speed bump');
     }
     for(const stop of stops){
       const centerDistance=dist(s,stop);
       const room=centerDistance-v.length*.5-.35;
       // If the front has already entered the crossing, keep clearing it even when phase changes.
       if(room<-.002||centerDistance>32)continue;
       const stopRequired=crossingOccupied||signal.phase==='red'||(signal.phase==='amber'&&room>=v.speed*v.speed/(2*brake)+.25);
       if(stopRequired){
         limit(Math.sqrt(2*brake*Math.max(0,room)),crossingOccupied?'pedestrian crossing':'red/amber signal');
         hard=Math.min(hard,Math.max(0,room));
       }
     }
     for(const object of [options.player,...parked,...pedestrians]){
       const room=obstacleGap(v,object);if(!Number.isFinite(room))continue;
       const safe=Math.max(0,room-.7);
       limit(Math.sqrt(2*brake*safe),object===options.player?'player obstacle':parked.includes(object)?'parked vehicle':'pedestrian');
       hard=Math.min(hard,safe);
     }
     if(foot){
       const f={...foot.to,width:foot.radius*2,depth:foot.radius*2},room=obstacleGap(v,f);
       if(Number.isFinite(room)){
         const safe=Math.max(0,room-.7);
         limit(Math.sqrt(2*brake*safe),'foot player');
         // Keep ordinary safety margin at rest/fallen. A moving, sudden crossing must
         // obey braking dynamics; only actual footprint contact can stop it sooner.
         if(foot.fallen||v.speed<.16||contactEpisodes.get(v.id)?.touching)hard=Math.min(hard,safe);
       }
     }
     const delta=target-v.speed,rate=delta>=0?1.45:(target===0||reason==='player obstacle'||reason==='pedestrian'||reason==='foot player'?emergency:brake);
     let speed=clamp(v.speed+clamp(delta,-rate*h,rate*h),0,R.speedLimit);
     if(speed*h>hard)speed=hard/h;
     if(wet)speed=Math.min(speed,R.wetLimit);
     let travel=speed*h;
     const before=trafficPose(v.s),episode=contactEpisodes.get(v.id);
     if(foot){
       const separation=footDistance(v,before,interpolateFoot(foot,0)).distance;
       if(episode?.touching&&separation>.6&&time-episode.time>.9)episode.touching=false;
       if(!foot.fallen){
         const hit=actualFootContact(v,travel,foot);
         if(hit){
           const impactSpeed=speed;
           travel*=hit.fraction;speed=0;reason='foot contact';
           if(!hit.initial&&!foot.invalidSegment&&impactSpeed>.3&&!episode?.touching){
             const vx=Math.sin(hit.pose.heading)*impactSpeed,vz=Math.cos(hit.pose.heading)*impactSpeed;
             const px=(foot.to.x-foot.from.x)/h,pz=(foot.to.z-foot.from.z)/h;
             const closing=Math.max(0,(vx-px)*hit.normalX+(vz-pz)*hit.normalZ);
             if(closing>.20){
               const event={id:'traffic-contact-'+(++episodeSequence),vehicleId:v.id,vehicleType:v.type,playerId:'foot-player',
                 speedMps:closing,carSpeedMps:impactSpeed,x:hit.player.x,z:hit.player.z,heading:hit.pose.heading,
                 normalX:hit.normalX,normalZ:hit.normalZ,time:time+h*hit.fraction};
               stepContacts.push(event);contactEpisodes.set(v.id,{touching:true,time:event.time});
             }
           }
         }
       }else if(episode)episode.touching=true;
     }
     const nextS=mod(v.s+travel,L),after=trafficPose(nextS);
     stepSweeps.push({id:v.id,vehicleId:v.id,vehicleType:v.type,length:v.length,width:v.width,previous:{...before,speed:v.speed},current:{...after,speed},tickTime:time+h});
     // Standing behind a car left in the road: after a couple of seconds, the horn, and again every so often.
     const stuck=speed<.05&&(reason==='player obstacle'||reason==='parked vehicle')?(v.stuck??0)+h:0,sound=stuck>2.2&&time-(v.honked??-9)>5.5;
     next.push({...v,travel:v.travel+travel,pickupIndex,pickupRemaining,pickupServed,s:nextS,speed,braking:speed<v.speed-.005||(speed<.045&&reason!=='cruise'),reason,stuck,...(sound?{honk:time,honked:time}:{})});
   }
   vehicles=next.sort((a,b)=>Number(a.id.slice(8))-Number(b.id.slice(8)));
   time+=h;
   if(!options.lifecyclePaused&&replacementQueue.size&&time>=nextSpawnCheck&&finitePose(options.viewer)){
     nextSpawnCheck=time+.5;
     const population=vehicles.length+parked.length+(options.player?1:0);
     if(vehicles.length<count&&population<VEHICLE_LIFECYCLE.populationCap){
       const queued=[...replacementQueue.entries()].find(([,item])=>time>=item.due);
       if(queued){
         const [oldId,item]=queued,spec=types.find(t=>t.type===item.type),place=routeReplacement(spec,options.viewer,options.player,vehicles,[...parked,...pedestrians,foot?.to],nextVehicleId+1);
         if(place){
           const id='traffic-'+(++nextVehicleId),pose=trafficPose(place.s);
           vehicles.push({...spec,id,colorIndex:nextVehicleId-1,s:place.s,travel:0,speed:0,braking:false,reason:'replacement',pickupIndex:nextVehicleId%2,pickupRemaining:0,pickupServed:false,previous:{...pose,speed:0}});
           replacementQueue.delete(oldId);relinquished.delete(oldId);respawnedTotal++;lastRespawn={id,replaces:oldId,type:spec.type,x:pose.x,z:pose.z,time};
         }
       }
     }
   }
 }
 function view(v){const {s,cruise,...rest}=v;return {...rest,...trafficPose(s),distance:s,speedKph:v.speed*3.6};}
 function snapshot(){return {time,droppedTime,signal:trafficSignal(time),vehicles:vehicles.map(view),lifecycle:{target:count,pending:[...replacementQueue.entries()].map(([id,item])=>({id,type:item.type,remaining:Math.max(0,item.due-time)})),respawnedTotal,lastRespawn:lastRespawn?{...lastRespawn}:null},contacts:lastContacts.map(c=>({...c})),sweeps:lastSweeps.map(s=>({...s,previous:{...s.previous},current:{...s.current}}))};}
 function takeVehicle(id, near={}){
   const i=vehicles.findIndex(v=>v.id===id);if(i<0||!Number.isFinite(near.x)||!Number.isFinite(near.z))return null;
   const v=vehicles[i],p=trafficPose(v.s),maxDistance=clamp(Number.isFinite(near.maxDistance)?near.maxDistance:3,.25,4);
   if(v.speed>.15||Math.hypot(near.x-p.x,near.z-p.z)>maxDistance)return null;
   vehicles.splice(i,1);relinquished.set(id,{...v});replacementQueue.set(id,{type:v.type,due:time+VEHICLE_LIFECYCLE.trafficRespawnSeconds});return view(v);
 }
 function restoreVehicle(donor){
   const id=donor?.id,v=relinquished.get(id);if(!v||vehicles.some(w=>w.id===id))return false;
   // Restore only an original relinquished route position, never accept a caller-edited pose.
   if(vehicles.some(w=>Math.min(dist(v.s,w.s),dist(w.s,v.s))<(v.length+w.length)/2+minGap))return false;
   vehicles.push({...v});relinquished.delete(id);replacementQueue.delete(id);return true;
 }
 return {
   step(dt=0,options={}){
     if(!Number.isFinite(dt)||dt<=0)return snapshot();
     const used=Math.min(dt,2);droppedTime+=Math.max(0,dt-used);acc+=used;
     const raw=options.footPlayer,current=footSample(raw);lastContacts=[];lastSweeps=[];
     const start=current?(lastFoot??footSample({x:raw.previousX,z:raw.previousZ,radius:raw.radius,fallen:raw.fallen})??current):null;
     const ticks=Math.floor((acc+1e-9)/h);
     // Retain actual frame-start pose for consumers; fixed-tick sweeps expose finer detail.
     vehicles=vehicles.map(v=>({...v,previous:{...trafficPose(v.s),speed:v.speed}}));
     const invalidSegment=current&&start&&Math.hypot(current.x-start.x,current.z-start.z)>Math.max(.6,ticks*h*9+.2);
     for(let i=0;i<ticks;i++){
       const from=current?(invalidSegment?current:{x:start.x+(current.x-start.x)*i/ticks,z:start.z+(current.z-start.z)*i/ticks}):null;
       const to=current?(invalidSegment?current:{x:start.x+(current.x-start.x)*(i+1)/ticks,z:start.z+(current.z-start.z)*(i+1)/ticks}):null;
       const foot=current?{from,to,radius:current.radius,fallen:current.fallen,invalidSegment}:null;
       tick(options,foot,lastContacts,lastSweeps);acc-=h;
     }
     if(current){if(ticks>0)lastFoot=current;else if(!lastFoot)lastFoot=start;}
     else {lastFoot=null;contactEpisodes.clear();}
     return snapshot();
   },
   snapshot,takeVehicle,restoreVehicle
 };
}
export const TRAFFIC_LOOP_LENGTH=L;










