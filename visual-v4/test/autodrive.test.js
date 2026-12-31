import assert from 'node:assert/strict';
import test from 'node:test';
import {engageAutoDrive,autoDriveControl,DEFAULT_AUTO_ROAD as road} from '../public/walk-state.js';
import {createVehicleSimulation,VEHICLE_PRESETS} from '../public/vehicle-physics.js';
import {createTrafficSimulation,TRAFFIC_ROAD} from '../public/traffic-sim.js';
const base={position:{x:0,y:.9,z:-10},rotation:{x:0,y:0,z:0,w:1},dimensions:{width:1.8,length:4.2},velocity:{x:0,z:0},speedMps:0,damage:{breakdown:false}};
test('engage only straight road, centerline merges; reverse and breakdown refused',()=>{
 const enabled=engageAutoDrive(base);assert.equal(enabled.enabled,true);assert.equal(enabled.laneX,2.55);
 assert.ok(autoDriveControl(enabled,base,{signal:{phase:'green'}}).steer>0);
 assert.equal(engageAutoDrive({...base,damage:{breakdown:true}}).enabled,false);
 assert.equal(engageAutoDrive({...base,position:{...base.position,x:7}}).enabled,false);
 assert.equal(engageAutoDrive({...base,velocity:{x:0,z:-1}}).enabled,false);
 const south={...base,rotation:{x:0,y:1,z:0,w:0}};assert.equal(engageAutoDrive(south).laneX,-2.55);
});
test('obstacles, pedestrians, red/amber lights, wet road and short route end demand safe stops',()=>{
 const p={...base,position:{...base.position,x:2.55,z:54},speedMps:4},mode=engageAutoDrive(p);
 for(const phase of ['red','amber'])assert.equal(autoDriveControl(mode,p,{signal:{phase}}).brake,true);
 assert.equal(autoDriveControl(mode,p,{signal:{phase:'green'},vehicles:[{x:2.55,z:59,width:1.8,length:4,speed:0,heading:0}]}).brake,true);
 assert.equal(autoDriveControl(mode,p,{signal:{phase:'green'},pedestrians:[{x:2.55,z:58}]}).brake,true);
 const end={...p,position:{...p.position,z:122}};assert.equal(autoDriveControl(mode,end,{signal:{phase:'green'}}).brake,true);
 assert.ok(autoDriveControl(mode,base,{signal:{phase:'green'},wet:true}).targetSpeed<=road.wetLimit);
 assert.equal(autoDriveControl(mode,{...p,damage:{breakdown:true}},{signal:{phase:'green'}}).disengage,true);
});
async function drive(type,seconds,environment,spawn={x:0,z:-18,heading:0}) {
 const sim=await createVehicleSimulation({preset:type,spawn:{...spawn,y:VEHICLE_PRESETS[type].dimensions.restY}});
 try{for(let i=0;i<120;i++)sim.step(1/60,{brake:true});let state=sim.getSnapshot(),mode=engageAutoDrive(state),peak=0,all=[];
 assert.equal(mode.enabled,true,type);
 for(let i=0;i<seconds*60;i++){const c=autoDriveControl(mode,state,environment(state,i));state=sim.step(1/60,c);peak=Math.max(peak,state.speedMps);if(i%60===0)all.push({x:state.position.x,z:state.position.z,speed:state.speedMps,reason:c.reason});if(c.disengage)break;}
 return {state,peak,all};}finally{sim.dispose();}
}
test('actual Rapier EV sedan merges into lane then travels without direct pose injection',async()=>{
 const r=await drive('ev-sedan',16,()=>({signal:{phase:'green'}}));
 assert.ok(r.state.position.z>2);assert.ok(Math.abs(r.state.position.x-2.55)<.55);assert.ok(r.peak<=6.05);assert.equal(r.state.damage.condition,100);
});
test('actual Rapier taxi brakes before red stop line',async()=>{
 const r=await drive('taxi',14,()=>({signal:{phase:'red'}}),{x:2.55,z:37,heading:0});
 assert.ok(r.state.position.z>42);assert.ok(r.state.position.z+VEHICLE_PRESETS.taxi.dimensions.length/2<59.5);assert.ok(r.state.speedMps<.3);
});


test('full 13 AI traffic, parked fleet and road obstacles: EV stays within lane and safely stops at route end',async()=>{
 const parked=[{id:'curb-bike',type:'motorcycle',x:4.7,z:-13.5,heading:0,width:.78,length:2.15,height:1.65,speed:0},{id:'curb-rickshaw',type:'rickshaw',x:-4.65,z:-10,heading:Math.PI,width:1.15,length:2.7,height:1.75,speed:0},{id:'curb-taxi',type:'taxi',x:4.65,z:-19,heading:0,width:1.75,length:4.05,height:1.5,speed:0}];
 const obs=[...[-37,136].map(z=>({x:0,y:.65,z,width:11.5,height:1.3,depth:.6})),...[7,48,112].flatMap(z=>[-4.9,4.9].map(x=>({x,y:.45,z,width:.85,height:.9,depth:.85}))),...[23,96].map(z=>({x:0,y:.055,z,width:10.9,height:.11,depth:.55}))];
 const sim=await createVehicleSimulation({preset:'ev-sedan',spawn:{x:0,z:-18,y:VEHICLE_PRESETS['ev-sedan'].dimensions.restY},obstacles:obs});
 try{for(let i=0;i<120;i++)sim.step(1/60,{brake:true});let state=sim.getSnapshot(),mode=engageAutoDrive(state,TRAFFIC_ROAD),last,peak=0;const traffic=createTrafficSimulation({count:13});
 for(let i=0;i<3600;i++){const q=state.rotation,h=Math.atan2(2*(q.x*q.z+q.w*q.y),1-2*(q.x*q.x+q.y*q.y));const t=traffic.step(1/60,{player:{x:state.position.x,z:state.position.z,width:state.dimensions.width,depth:state.dimensions.length,heading:h},parkedVehicles:parked.map(v=>({...v,depth:v.length}))});last=autoDriveControl(mode,state,{road:TRAFFIC_ROAD,signal:t.signal,vehicles:[...t.vehicles,...parked],obstacles:obs.filter(o=>o.height>.2)});state=sim.step(1/60,{...last,trafficVehicles:[...t.vehicles,...parked]});peak=Math.max(peak,state.speedMps);assert.ok(Math.abs(state.position.x)<4,'stays in roadway');assert.equal(last.disengage,false);}
 assert.ok(state.position.z>105&&state.position.z<126);assert.ok(state.speedMps<.1);assert.match(last.reason,/Route end/);assert.ok(state.damage.condition>98);assert.ok(peak<6.1);
 }finally{sim.dispose();}
});
