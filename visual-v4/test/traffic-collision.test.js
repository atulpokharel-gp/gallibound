import test from 'node:test';
import assert from 'node:assert/strict';
import {createVehicleSimulation,trafficSweepLimit} from '../public/vehicle-physics.js';
test('Rapier traffic body blocks player chassis and records physical frontal impact',async()=>{
 const sim=await createVehicleSimulation({spawn:{x:2.55,z:0,y:1.2,heading:0}});
 try{
 const trafficVehicles=[{id:'traffic-test',x:2.55,z:13,heading:0,width:1.8,length:4.2,height:1.45}];
 for(let i=0;i<60;i++)sim.step(1/60,{trafficVehicles});
 for(let i=0;i<360;i++)sim.step(1/60,{throttle:1,trafficVehicles});
 const s=sim.getSnapshot();
 assert.ok(s.position.z<10.5,`player penetrated traffic: ${s.position.z}`);
 assert.ok(s.damage.impactCount>0,`no impact reported: ${JSON.stringify(s.damage)}`);
 }finally{sim.dispose();}
});


// On foot the physics stands still while traffic drives on, passing the parked car. Back in the seat, each
// traffic body is far from its vehicle: it must be put there, not dragged through the car in one frame.
test('traffic that drove past while the physics stood still does not throw the parked car',async()=>{
 for(const frame of [1/60,1/20,.1])for(const lateral of [.3,1,1.7])for(const span of [6,9]){
  const sim=await createVehicleSimulation({spawn:{x:0,z:0,y:1.2,heading:0}});
  try{
   const at=z=>[{id:'taxi',x:lateral,z,heading:0,width:1.8,length:4.2,height:1.45}];
   for(let i=0;i<180;i++)sim.step(1/60,{brake:true,trafficVehicles:at(-span)});
   const parked=sim.getSnapshot();
   for(let i=0;i<Math.round(1/frame);i++)sim.step(frame,{brake:true,trafficVehicles:at(span)});
   const s=sim.getSnapshot(),moved=Math.hypot(s.position.x-parked.position.x,s.position.z-parked.position.z);
   assert.ok(moved<.02,`car moved ${moved.toFixed(2)} m (frame ${frame.toFixed(3)} s, ${lateral} m to the side, ${span} m behind then ahead)`);
   assert.equal(s.damage.impactCount,0);
  }finally{sim.dispose();}
 }
});

test('a traffic body is swept while it drives and placed when it has jumped; syncTraffic places them all',async()=>{
 assert.ok(trafficSweepLimit(1/60)>30/60&&trafficSweepLimit(1/60)<2.5,'a frame of driving is a sweep, a car length is a jump');
 const sim=await createVehicleSimulation({spawn:{x:0,z:0,y:1.2,heading:0}});
 try{
  // Driving: a taxi that runs into the stationary car at 6 m/s still shoves it (the body is swept, so it has speed).
  let z=-12;
  for(let i=0;i<150;i++){z+=6/60;sim.step(1/60,{trafficVehicles:[{id:'taxi',x:0,z,heading:0,width:1.8,length:4.2,height:1.45}]});}
  const hit=sim.getSnapshot();
  assert.ok(hit.position.z>.5,`a moving vehicle no longer pushes: z ${hit.position.z}`);
  // The same taxi, now reported 20 m ahead before the next step: placed there, and nothing is dragged along.
  sim.syncTraffic([{id:'taxi',x:0,z:hit.position.z+20,heading:0,width:1.8,length:4.2,height:1.45}]);
  for(let i=0;i<60;i++)sim.step(1/60,{brake:true,trafficVehicles:[{id:'taxi',x:0,z:hit.position.z+20,heading:0,width:1.8,length:4.2,height:1.45}]});
  const after=sim.getSnapshot();
  assert.equal(after.damage.impactCount,hit.damage.impactCount);
  for(let i=0;i<240;i++)sim.step(1/60,{throttle:1,trafficVehicles:[{id:'taxi',x:0,z:hit.position.z+20,heading:0,width:1.8,length:4.2,height:1.45}]});
  assert.ok(sim.getSnapshot().position.z<hit.position.z+17.5,'the placed body is solid where it now stands');
 }finally{sim.dispose();}
});
