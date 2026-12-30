import test from 'node:test';
import assert from 'node:assert/strict';
import {planExit,canReenter,canStand,stepPerson,WORLD_WALK_LIMITS,groundHeight} from '../public/walk-state.js';
import {createVehicleSimulation} from '../public/vehicle-physics.js';
function run(s,n,input={}){for(let i=0;i<n;i++)s.step(1/60,input);return s.getSnapshot();}
const basic={position:{x:0,y:.9,z:12},rotation:{x:0,y:0,z:0,w:1},velocity:{x:0,y:0,z:0},speedMps:0,preset:'sedan'};
test('stopped driver exit follows yaw and refuses blocked, moving, tilted or out-of-world pose',()=>{
 const a=planExit(basic);assert.equal(a.ok,true);assert.ok(Math.abs(a.exit.x-1.57)<1e-6);assert.ok(Math.abs(a.exit.z-12.48)<1e-6);
 const rotated=planExit({...basic,rotation:{x:0,y:Math.SQRT1_2,z:0,w:Math.SQRT1_2}});assert.equal(rotated.ok,true);assert.ok(Math.abs(rotated.exit.x-.48)<1e-6);assert.ok(Math.abs(rotated.exit.z-10.43)<1e-6);
 assert.equal(planExit({...basic,speedMps:.5}).ok,false);assert.equal(planExit({...basic,rotation:{x:1,y:0,z:0,w:0}}).ok,false);assert.equal(planExit({...basic,position:{...basic.position,x:7.9}}).ok,false);
 assert.equal(planExit(basic,[{x:a.exit.x,z:a.exit.z,w:.3,d:.3}]).ok,false);assert.equal(planExit(basic,[],[a.exit]).ok,false);
});
test('near clear door required; parked body and rotated body remain solid for walking',()=>{
 const p=planExit(basic);assert.ok(canReenter(p.exit,p));assert.equal(canReenter({x:3,z:12},p),false);assert.equal(canReenter({x:0,z:12},p),false);assert.equal(canReenter({x:1.57,z:13.4},p,[{x:1.57,z:13,w:.3,d:.3}]),false);
 const player={...p.exit};for(let i=0;i<100;i++)stepPerson(player,-1,0,.1,[p.body],[],1.05,WORLD_WALK_LIMITS);assert.ok(player.x>=p.body.w/2+.28-1e-6);assert.equal(canStand(0,12,[p.body],[],WORLD_WALK_LIMITS),false);assert.equal(groundHeight(6.5,20),.025);assert.equal(groundHeight(0,23),.11);
});
for(const preset of ['sedan','suv','van'])test(preset+' actual physics stop, exit at moved pose, walk away/return and preserve damage/pose',async()=>{
 const sim=await createVehicleSimulation({preset,spawn:{x:0,y:1.2,z:-18,heading:0},obstacles:[{x:0,y:1,z:16,width:15,height:2,depth:.4}]});
 try{run(sim,120);const moving=run(sim,60,{throttle:1});assert.equal(planExit(moving).ok,false);run(sim,360,{throttle:1});const snapshot=run(sim,180,{brake:true});assert.ok(snapshot.speedMps<.25);assert.ok(snapshot.damage.condition<100);const park=planExit(snapshot);assert.ok(park.ok,park.reason);assert.ok(Math.hypot(park.exit.x-snapshot.position.x,park.exit.z-snapshot.position.z)<2);assert.ok(snapshot.position.z>-10);const player={...park.exit};for(let i=0;i<30;i++)stepPerson(player,1,0,.1,[park.body],[],1.05,WORLD_WALK_LIMITS);assert.ok(!canReenter(player,park));for(let i=0;i<30;i++)stepPerson(player,-1,0,.1,[park.body],[],1.05,WORLD_WALK_LIMITS);assert.ok(canReenter(player,park));assert.deepEqual(sim.getSnapshot(),snapshot);assert.deepEqual(park.damage,snapshot.damage);sim.step(1/60,{brake:true});assert.equal(sim.getSnapshot().damage.condition,snapshot.damage.condition);
 }finally{sim.dispose();}
});
