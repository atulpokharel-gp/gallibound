import test from 'node:test';
import assert from 'node:assert/strict';
import {createTrafficSimulation,trafficPose,trafficSignal,TRAFFIC_ROAD as R,TRAFFIC_LOOP_LENGTH as L} from '../public/traffic-sim.js';
function gap(v,w){return ((w.distance-v.distance+L)%L)-(v.length+w.length)/2;}
function intersects(v,w){
 const a=Math.cos(v.heading),b=Math.sin(v.heading),c=Math.cos(w.heading),d=Math.sin(w.heading);
 return [[a,-b],[b,a],[c,-d],[d,c]].every(([x,z])=>Math.abs((w.x-v.x)*x+(w.z-v.z)*z) <
 v.width/2*Math.abs(a*x-b*z)+v.length/2*Math.abs(b*x+a*z)+w.width/2*Math.abs(c*x-d*z)+w.length/2*Math.abs(d*x+c*z));
}
test('left-side lanes and continuous turns inside road',()=>{
 assert.deepEqual(trafficPose(10),{x:R.laneX,z:R.turnSouth+10,heading:0});
 const C=R.turnNorth-R.turnSouth, A=Math.PI*R.laneX;
 assert.equal(trafficPose(C+A+10).x,-R.laneX);
 for(let s=0;s<L;s+=.1){
   const a=trafficPose(s),b=trafficPose(s+.1);assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<=.101);
   assert.ok(Math.abs(a.x)<R.roadHalfWidth);
 }
});
test('signal green, amber, red then pedestrian interval',()=>{
 assert.equal(trafficSignal(0).phase,'green');
 assert.equal(trafficSignal(19).phase,'amber');
 assert.equal(trafficSignal(22).phase,'red');
 assert.equal(trafficSignal(24).pedestrianWalk,true);
 assert.equal(trafficSignal(32).pedestrianWalk,false);
 assert.equal(trafficSignal(34).phase,'green');
});
test('bounded multi-vehicle loop: no AI overlap, speed violations or small following gaps, stop/go',()=>{
 const sim=createTrafficSimulation({count:15});let stopCount=0,turnCount=0,movingCount=0;
 for(let i=0;i<30*180;i++){
   const {vehicles,signal}=sim.step(1/30);
   const list=[...vehicles].sort((a,b)=>a.distance-b.distance);
   assert.equal(vehicles.length,15);
   for(let j=0;j<list.length;j++){
     const v=list[j],w=list[(j+1)%list.length];
     assert.ok(v.speed<=R.speedLimit+1e-7);
     assert.ok(gap(v,w)>=2.09999);
     for(let k=j+1;k<list.length;k++)assert.equal(intersects(v,list[k]),false,`overlap tick ${i} ${v.id} ${list[k].id}`);
     if(v.reason==='red/amber signal'&&v.speed<.04&&signal.phase==='red')stopCount++;
     if(v.reason==='turn'&&v.speed>0)turnCount++;
     if(v.speed>5)movingCount++;
   }
 }
 assert.ok(stopCount>0);assert.ok(turnCount>0);assert.ok(movingCount>0);
});
test('player blocking the lane causes stop; removing obstacle allows progress',()=>{
 const sim=createTrafficSimulation({count:2});
 const player={x:R.laneX,z:20,width:1.85,depth:3.8,heading:0};let stopped;
 for(let i=0;i<30*18;i++){
   const {vehicles}=sim.step(1/30,{player});const v=vehicles.find(v=>v.id==='traffic-1');
   assert.equal(intersects(v,{...player,length:player.depth,heading:0}),false);
   if(v.reason==='player obstacle'&&v.speed<.04)stopped=v;
 }
 assert.ok(stopped);assert.ok(stopped.z<20);
 for(let i=0;i<30*8;i++)sim.step(1/30);
 assert.ok(sim.snapshot().vehicles.find(v=>v.id==='traffic-1').z>20);
});
test('occupied marked crossing yields before stop line even on green',()=>{
 const sim=createTrafficSimulation({count:2});let queued=false;
 // The longer loop starts traffic farther from the stop line. Watch the full approach.
 for(let i=0;i<30*16;i++){
   const {vehicles}=sim.step(1/30,{pedestrians:[{x:0,z:R.crosswalkZ}]});
   const v=vehicles.find(v=>v.id==='traffic-1');
   assert.ok(v.z+v.length/2<=R.crosswalkZ-R.stopOffset+.001);
   if(v.reason==='pedestrian crossing'&&v.speed<.04)queued=true;
 }
 assert.ok(queued);
});
test('frame partition equivalence, long frame cap, wet limit',()=>{
 const a=createTrafficSimulation(),b=createTrafficSimulation();
 for(let i=0;i<60*12;i++)a.step(1/60,{wet:true});
 for(let i=0;i<12;i++)b.step(1,{wet:true});
 for(const [i,v] of a.snapshot().vehicles.entries()){
   assert.ok(Math.abs(v.distance-b.snapshot().vehicles[i].distance)<1e-7);
   assert.ok(v.speed<=R.wetLimit);
 }
 const t=b.snapshot().time;
 b.step(100);assert.ok(Math.abs(b.snapshot().time-t-2)<1e-7);
 assert.equal(b.snapshot().droppedTime,98);
 assert.deepEqual(b.step(NaN),b.snapshot());
});


test('default mixed fleet includes all street vehicle types and timed pickup vehicles resume',()=>{
 const sim=createTrafficSimulation(),initial=sim.snapshot(), types=new Set(initial.vehicles.map(v=>v.type));
 assert.equal(initial.vehicles.length,13);
 for(const type of ['sedan','hatchback','taxi','suv','van','motorcycle','bus','tempo','rickshaw','ev-sedan','ev-suv','sports','luxury'])assert.ok(types.has(type),type);
 const stop=new Set(),resumed=new Set();
 const transit=new Set(['bus','tempo','rickshaw']);
 for(let i=0;i<180*30;i++){
   const {vehicles}=sim.step(1/30);
   for(const v of vehicles)if(transit.has(v.type)){
      if(v.pickupRemaining>0&&v.speed<.05)stop.add(v.type);
      if(stop.has(v.type)&&v.pickupRemaining===0&&v.speed>1)resumed.add(v.type);
   }
 }
 assert.deepEqual([...stop].sort(),[...transit].sort());
 assert.deepEqual([...resumed].sort(),[...transit].sort());
});



test('foot player late crossing creates exactly one actual swept contact, then fallen player remains protected',()=>{
 const s=createTrafficSimulation({count:2});
 for(let i=0;i<130;i++)s.step(1/30);
 const before=s.snapshot().vehicles[0];assert.ok(before.speed>5&&before.heading===0);
 // The pedestrian begins just clear of the vehicle's front-side corner and walks
 // into the path while the next real vehicle motion is already in progress.
 const foot={x:before.x-before.width/2-.13,z:before.z+before.length/2+.06,previousX:before.x-before.width/2-.40,previousZ:before.z+before.length/2+.06,radius:.32};
 const frame=s.step(1/30,{footPlayer:foot}),after=frame.vehicles[0];
 assert.equal(frame.contacts.length,1);const hit=frame.contacts[0];
 assert.equal(hit.vehicleId,before.id);assert.equal(hit.vehicleType,before.type);assert.equal(hit.playerId,'foot-player');
 assert.ok(hit.carSpeedMps>0&&hit.carSpeedMps<before.speed,'emergency braking did occur before contact');
 assert.ok(hit.speedMps>0&&Math.hypot(hit.normalX,hit.normalZ)>.99);
 assert.equal(after.speed,0);assert.equal(after.reason,'foot contact');
 assert.ok(after.z-before.z>0&&after.z-before.z<before.speed/30);
 assert.deepEqual(after.previous,{x:before.x,z:before.z,heading:before.heading,speed:before.speed});
 const sweep=frame.sweeps.find(v=>v.id===before.id);assert.equal(sweep.previous.z,before.z);assert.equal(sweep.current.z,after.z);assert.equal(sweep.current.speed,0);
 // Contact frame touches, rather than teleporting the car through the pedestrian.
 for(let i=0;i<180;i++){const f=s.step(1/30,{footPlayer:{x:hit.x,z:hit.z,radius:.32,fallen:true}});assert.equal(f.contacts.length,0);assert.ok(f.vehicles.find(v=>v.id===before.id).speed<.05);}
 // A later genuine crossing after recovery can register a different moving vehicle.
 let second;for(let i=0;i<60*30;i++){const f=s.step(1/30),v=f.vehicles.find(v=>v.id!==before.id);if(Math.abs(Math.sin(v.heading))<1e-8&&v.speed>5&&v.z>0&&v.z<100){second=v;break;}}
 assert.ok(second,'another moving traffic vehicle');
 const c=Math.cos(second.heading),b=Math.sin(second.heading);
 const toWorld=(x,z)=>({x:second.x+x*c+z*b,z:second.z-x*b+z*c});
 const a=toWorld(-second.width/2-.40,second.length/2+.06),d=toWorld(-second.width/2-.13,second.length/2+.06);
 const later=s.step(1/30,{footPlayer:{...d,previousX:a.x,previousZ:a.z,radius:.32}});
 assert.equal(later.contacts.length,1);assert.equal(later.contacts[0].vehicleId,second.id);assert.notEqual(later.contacts[0].id,hit.id);
});
test('visible foot player with sufficient stopping distance is safely avoided, and invalid teleport creates no hit',()=>{
 const s=createTrafficSimulation({count:2}),foot={x:R.laneX,z:21,radius:.32};
 for(let i=0;i<25*30;i++){
   const f=s.step(1/30,{footPlayer:foot});assert.equal(f.contacts.length,0);
   const v=f.vehicles[0];assert.ok(v.z+v.length/2+.32<foot.z+.001,'stopped outside actual footprint');
 }
 assert.equal(s.snapshot().vehicles[0].speed,0);
 const v=s.snapshot().vehicles[0];
 const tele=s.step(1/30,{footPlayer:{x:v.x,z:v.z,radius:.32,previousX:foot.x,previousZ:foot.z}});
 assert.equal(tele.contacts.length,0,'invalid discontinuity is not a collision event');
});
test('fixed-tick swept vehicle positions and frame-start trail are continuous',()=>{
 const s=createTrafficSimulation({count:13}),initial=s.snapshot(),next=s.step(.1);
 assert.equal(next.sweeps.length,13*3);
 for(const v of next.vehicles){
   const path=next.sweeps.filter(a=>a.id===v.id),before=initial.vehicles.find(a=>a.id===v.id);
   assert.deepEqual(v.previous,{x:before.x,z:before.z,heading:before.heading,speed:before.speed});
   for(let i=1;i<path.length;i++)assert.deepEqual(path[i-1].current,path[i].previous);
   assert.ok(Math.abs(path[2].current.x-v.x)<1e-7&&Math.abs(path[2].current.z-v.z)<1e-7);
   assert.ok(path.every(a=>Math.hypot(a.current.x-a.previous.x,a.current.z-a.previous.z)<=R.speedLimit/30+.00001));
 }
});


import {createParkedVehicleLifecycle,CURBSIDE_SLOTS,VEHICLE_LIFECYCLE as T,TRAFFIC_TYPES} from '../public/traffic-sim.js';
test('NPC donor replacement occurs only after gameplay time, distant clearance, and with fresh identity/type',()=>{
 const s=createTrafficSimulation({count:13}),initial=s.snapshot();
 const donor=initial.vehicles.find(v=>v.type==='ev-sedan');
 assert.ok(s.takeVehicle(donor.id,{x:donor.x,z:donor.z}));assert.equal(s.snapshot().vehicles.length,12);
 const center={x:0,z:51},south={x:0,z:-20},active={id:'player',x:0,z:-20,width:1.8,length:4.2};
 for(let i=0;i<30*29;i++){const f=s.step(1/30,{viewer:south,player:active});assert.equal(f.lifecycle.respawnedTotal,0);}
 // All straight replacement points are too close to this viewer; timer alone cannot force a pop-in.
 for(let i=0;i<30*5;i++)s.step(1/30,{viewer:center,player:active});
 assert.equal(s.snapshot().vehicles.length,12);
 for(let i=0;i<30*3;i++)s.step(1/30,{viewer:south,player:active,lifecyclePaused:true});
 assert.equal(s.snapshot().vehicles.length,12);
 let f;for(let i=0;i<30*12;i++){f=s.step(1/30,{viewer:south,player:active});if(f.lifecycle.respawnedTotal)break;}
 assert.equal(f.vehicles.length,13);assert.equal(f.lifecycle.respawnedTotal,1);
 const replacement=f.vehicles.find(v=>v.id===f.lifecycle.lastRespawn.id);
 assert.ok(replacement&&replacement.id!==donor.id&&replacement.type===donor.type);
 assert.ok(Math.hypot(replacement.x-south.x,replacement.z-south.z)>=T.distantRadius);
 assert.deepEqual(replacement.previous,{x:replacement.x,z:replacement.z,heading:replacement.heading,speed:0});
 assert.equal(f.sweeps.some(x=>x.id===replacement.id),false,'no fabricated spawn sweep');
 assert.equal(f.vehicles.filter(v=>v.id===replacement.id).length,1);
 const sorted=f.vehicles.slice().sort((a,b)=>a.distance-b.distance);
 for(let i=0;i<sorted.length;i++)assert.ok(gap(sorted[i],sorted[(i+1)%sorted.length])>=2.099);
 assert.equal(s.restoreVehicle(donor),false,'original cannot reappear after replacement');
});
test('NPC donor rollback cancels pending replacement; population cap blocks new vehicles',()=>{
 const s=createTrafficSimulation({count:2}),v=s.snapshot().vehicles[0],viewer={x:0,z:-30};
 const donor=s.takeVehicle(v.id,{x:v.x,z:v.z});assert.ok(donor);
 assert.equal(s.restoreVehicle(donor),true);assert.equal(s.snapshot().lifecycle.pending.length,0);
 assert.ok(s.takeVehicle(v.id,{x:v.x,z:v.z}));
 const parkedVehicles=Array.from({length:21},(_,i)=>({x:20+i,z:10,width:1.8,length:4.2,depth:4.2,heading:0}));
 for(let i=0;i<30*40;i++)s.step(1/30,{viewer,player:{x:0,z:-30,width:1.8,length:4.2},parkedVehicles});
 assert.equal(s.snapshot().vehicles.length,1);assert.equal(s.snapshot().lifecycle.respawnedTotal,0);
});
test('abandoned/wrecked parked vehicles retire only after threshold and away from active/viewer; original last-controlled protected',()=>{
 const life=createParkedVehicleLifecycle(),viewer={x:0,z:125},active={id:'last-controlled',x:0,z:125,width:1.8,length:4.2};
 const v=(id,x,z,condition=100,extra={})=>({id,vehicle:{id,x,z,width:1.8,length:4.2,occupied:false,condition,...extra}});
 const ordinary=v('ordinary',2,-20),wreck=v('wreck',2,-18,10),near=v('near',0,120),activeRec=v('last-controlled',0,-20),occupied=v('occupied',0,-20,10,{occupied:true});
 const seed=CURBSIDE_SLOTS.map(slot=>({id:slot.id,persistent:true,slotId:slot.id,vehicle:{...slot,width:1.5,length:3}}));
 const protectedDoor=v('door',0,-20,10);
 const records=[ordinary,wreck,near,activeRec,occupied,protectedDoor,...seed],opts={viewer,active,parked:records,protectedIds:['door']};
 assert.deepEqual(life.update({time:0,...opts}).retireIds,[]);
 assert.deepEqual(life.update({time:T.wreckSeconds-.1,...opts}).retireIds,[]);
 let out=life.update({time:T.wreckSeconds,...opts});assert.deepEqual(out.retireIds,['wreck']);
 const remaining=records.filter(r=>r.id!=='wreck');
 out=life.update({time:T.abandonedSeconds,...opts,parked:remaining});
 assert.deepEqual(out.retireIds,['ordinary']);
 assert.equal(out.telemetry.retiredTotal,2);
 assert.ok(!out.retireIds.includes(activeRec.id)&&!out.retireIds.includes(occupied.id)&&!out.retireIds.includes(near.id));
});
test('curb slot timer delays until distant clear slot and creates fresh persistent donor',()=>{
 const life=createParkedVehicleLifecycle(),viewer={x:0,z:125},active={id:'player',x:0,z:125,width:1.8,length:4.2};
 const slots=CURBSIDE_SLOTS.map(slot=>({id:slot.id,persistent:true,slotId:slot.id,vehicle:{...slot,width:1.4,length:3}}));
 life.update({time:0,viewer,active,parked:slots});
 const missing=slots.filter(r=>r.id!=='curb-bike'),base={viewer,active,parked:missing};
 life.update({time:1,...base});
 assert.equal(life.update({time:90,...base}).spawns.length,0);
 const occupied={x:CURBSIDE_SLOTS[0].x,z:CURBSIDE_SLOTS[0].z,width:2,length:5};
 assert.equal(life.update({time:91,...base,traffic:[occupied]}).spawns.length,0);
 assert.equal(life.update({time:92,...base,viewer:{x:0,z:-15}}).spawns.length,0);
 const out=life.update({time:93,...base});assert.equal(out.spawns.length,1);const bike=out.spawns[0];
 assert.equal(bike.type,'motorcycle');assert.notEqual(bike.id,'curb-bike');assert.equal(bike.slotId,'curb-bike');assert.equal(bike.persistent,true);
 assert.equal(life.update({time:200,...base,parked:[...missing,{id:bike.id,slotId:bike.slotId,persistent:true,vehicle:bike}]}).spawns.length,0);
});

