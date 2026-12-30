import test from 'node:test';
import assert from 'node:assert/strict';
import {createVehicleSimulation,VEHICLE_PRESETS} from '../public/vehicle-physics.js';
import {createTrafficSimulation,TRAFFIC_TYPES} from '../public/traffic-sim.js';
import {vehicleEntryPlan,selectEntryVehicle,planOccupantExit,doorSweepClear,doorSideAt,makeDoorMotion,sampleDoorMotion,driverProfile,planExit} from '../public/walk-state.js';
const obsOf=v=>({id:v.id,x:v.x,z:v.z,w:v.width,d:v.length,heading:v.heading});
test('all thirteen actual stopped traffic donor identities can alight, transfer, physically drive and restore',async()=>{
 const t=createTrafficSimulation({count:13}),initial=t.snapshot().vehicles;
 assert.equal(initial.length,13);assert.deepEqual(initial.map(v=>v.type).sort(),TRAFFIC_TYPES.map(v=>v.type).sort());
 const names=new Set();
 for(const original of initial){
  const traffic=createTrafficSimulation({count:13}),vehicles=traffic.snapshot().vehicles.map(v=>({...v,occupied:true})),v=vehicles.find(v=>v.id===original.id),obstacles=vehicles.map(obsOf);
  const p=vehicleEntryPlan(v);assert.ok(p?.ok,v.type);const player=p.exit,entry=selectEntryVehicle(player,vehicles,obstacles);
  assert.equal(entry?.vehicle.id,v.id,v.type+' nearest actual donor');const driver=planOccupantExit(v,player,obstacles,[]);assert.ok(driver,v.type+' driver alight');
  const profile=driverProfile(v);assert.ok(!names.has(profile.name));names.add(profile.name);
  assert.ok(doorSweepClear(v,doorSideAt(v,driver),obstacles,[]));const m=makeDoorMotion(v,driver,null,'driver-exit');assert.equal(sampleDoorMotion(m,m.duration).doorOpen,0);
  const taken=traffic.takeVehicle(v.id,{x:player.x,z:player.z,maxDistance:4});assert.equal(taken?.id,v.id,v.type+' detach');assert.equal(taken.type,v.type);assert.equal(traffic.snapshot().vehicles.length,12);assert.equal(traffic.takeVehicle(v.id,player),null);
  const vacant={...v,occupied:false};const enter=selectEntryVehicle(player,[vacant],obstacles,[driver]);assert.equal(enter?.vehicle.id,v.id,v.type+' clear second F door');const boarding=makeDoorMotion(v,enter.plan.exit,player,'enter');assert.equal(sampleDoorMotion(boarding,boarding.duration).done,true);
  const sim=await createVehicleSimulation({preset:v.type,spawn:{x:v.x,z:v.z,y:VEHICLE_PRESETS[v.type].dimensions.restY,heading:v.heading}});
  let saved;
  try{let s=sim.getSnapshot();assert.ok(Math.abs(s.position.x-v.x)<1e-5&&Math.abs(s.position.z-v.z)<1e-5);for(let i=0;i<120;i++)sim.step(1/60,{brake:true});for(let i=0;i<120;i++)sim.step(1/60,{throttle:v.z< -22&&Math.cos(v.heading)<0?-.65:.65});for(let i=0;i<180;i++)s=sim.step(1/60,{brake:true});assert.ok(Math.hypot(s.position.x-v.x,s.position.z-v.z)>1,v.type+' actually drove');assert.ok(s.speedMps<.15,v.type+' stopped');assert.ok(planExit(s,[],[],s.dimensions).ok,v.type+' exit');saved=sim.exportVehicleState();}finally{sim.dispose();}
  const restored=await createVehicleSimulation({preset:v.type,restore:saved});try{const s=restored.getSnapshot();for(const k of ['x','z'])assert.ok(Math.abs(s.position[k]-saved.position[k])<1e-5);assert.deepEqual(s.damage.parts,saved.damage.parts);assert.equal(s.preset,v.type);}finally{restored.dispose();}
  assert.equal(traffic.restoreVehicle(taken),true);assert.equal(traffic.snapshot().vehicles.length,13);
 }
});
