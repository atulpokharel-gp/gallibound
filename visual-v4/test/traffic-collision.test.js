import test from 'node:test';
import assert from 'node:assert/strict';
import {createVehicleSimulation} from '../public/vehicle-physics.js';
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

