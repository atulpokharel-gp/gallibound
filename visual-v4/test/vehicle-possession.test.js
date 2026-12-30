import test from 'node:test';
import assert from 'node:assert/strict';
import {createVehicleSimulation,VEHICLE_PRESETS} from '../public/vehicle-physics.js';
import {createTrafficSimulation,TRAFFIC_TYPES} from '../public/traffic-sim.js';
function steps(sim,n,input={}){for(let i=0;i<n;i++)sim.step(1/60,input);return sim.getSnapshot();}
test('all thirteen street types have distinct physical presets, wheel contacts, acceleration, steering and braking',async()=>{
 assert.deepEqual(Object.keys(VEHICLE_PRESETS).sort(),TRAFFIC_TYPES.map(x=>x.type).sort());
 for(const [preset,spec] of Object.entries(VEHICLE_PRESETS)){
   const sim=await createVehicleSimulation({preset,spawn:{x:0,z:0,y:spec.dimensions.restY}});
   try{
    const a=steps(sim,120);
    assert.equal(a.wheels.length,spec.dimensions.wheelCount,preset);
    assert.equal(a.wheels.filter(w=>w.contact).length,a.wheels.length,preset);
    assert.ok(Math.abs(a.position.y-spec.dimensions.restY)<.09,preset+' rest height');
    assert.ok(a.chassis.collider.halfWidth<=spec.dimensions.width/2+.05);
    assert.ok(a.chassis.collider.halfLength<=spec.dimensions.length/2+.05);
    const b=steps(sim,180,{throttle:1});assert.ok(b.speedMps>3&&b.position.z>5,preset+' acceleration');
    const c=steps(sim,100,{throttle:.35,steer:.6});assert.ok(Math.abs(c.rotation.y)>.08&&Math.abs(c.position.x)>1&&Math.abs(c.wheels[0].steering)>.03,preset+' steering');
    const d=steps(sim,180,{brake:true});assert.ok(d.speedMps<.15,preset+' brake');
    assert.equal(d.damage.condition,100,preset+' normal drive should not damage chassis');
   }finally{sim.dispose();}
 }
});
test('all types have colliders and parked snapshot restores exact physical pose and damage',async()=>{
 for(const [preset,spec] of Object.entries(VEHICLE_PRESETS)){
   const sim=await createVehicleSimulation({preset,spawn:{x:0,z:0,y:spec.dimensions.restY},obstacles:[{x:0,y:1.5,z:9,width:12,height:3,depth:1}]});
   let state;
   try{
     steps(sim,90);steps(sim,360,{throttle:1});const d=steps(sim,120,{brake:true});
     assert.ok(d.position.z<8.8,preset+' wall blocked');assert.ok(d.damage.impactCount>0,preset+' wall impact');
     state=sim.exportVehicleState();
   }finally{sim.dispose();}
   const restored=await createVehicleSimulation({preset,restore:state,surface:state.surface});
   try{
    const d=restored.getSnapshot();
    for(const k of ['x','y','z'])assert.ok(Math.abs(d.position[k]-state.position[k])<1e-5,preset+' exact parked position');
    assert.ok(Math.abs(d.rotation.y-state.rotation.y)<1e-5,preset+' orientation');
    assert.deepEqual(d.damage.parts,state.damage.parts,preset+' damage persists');
    assert.equal(d.damage.impactCount,state.damage.impactCount);
    assert.deepEqual(d.dimensions,state.dimensions);
   }finally{restored.dispose();}
 }
});
test('nearby stationary traffic donor can be taken once, rollback is exact and unsafe pickup denied',()=>{
 const t=createTrafficSimulation(),initial=t.snapshot(),v=initial.vehicles[0];
 assert.equal(t.takeVehicle(v.id,{x:v.x+10,z:v.z,maxDistance:4}),null);
 const donation=t.takeVehicle(v.id,{x:v.x,z:v.z});
 assert.deepEqual(donation,v);
 assert.equal(t.snapshot().vehicles.length,initial.vehicles.length-1);
 assert.equal(t.takeVehicle(v.id,{x:v.x,z:v.z}),null);
 assert.equal(t.restoreVehicle({...donation,x:100,z:100}),true);
 assert.deepEqual(t.snapshot().vehicles.find(w=>w.id===v.id),v);
 assert.equal(t.restoreVehicle(donation),false);
 t.step(1);
 const moving=t.snapshot().vehicles.find(w=>w.speed>.15);
 assert.ok(moving);
 assert.equal(t.takeVehicle(moving.id,{x:moving.x,z:moving.z}),null);
});
test('remaining single vehicle keeps moving; parked vehicle remains an obstacle',()=>{
 const t=createTrafficSimulation({count:2}),v=t.snapshot().vehicles[1];
 assert.ok(t.takeVehicle(v.id,{x:v.x,z:v.z}));
 const d=t.snapshot().vehicles[0];const parked={x:d.x,z:d.z+12,heading:0,width:1.9,depth:4.1};
 let sawStop=false;
 for(let i=0;i<30*12;i++){
  const a=t.step(1/30,{parkedVehicles:[parked]}).vehicles[0];
  if(a.reason==='parked vehicle'&&a.speed<.05)sawStop=true;
  assert.ok(a.z<parked.z-2);
 }
 assert.ok(sawStop);
 const before=t.snapshot().vehicles[0].z;
 for(let i=0;i<30*5;i++)t.step(1/30);
 assert.ok(t.snapshot().vehicles[0].z>before+3);
});


