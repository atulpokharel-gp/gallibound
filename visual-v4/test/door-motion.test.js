import assert from 'node:assert/strict';
import test from 'node:test';
import {makeDoorMotion,sampleDoorMotion,doorSweepClear,hasHingedDoor,doorSideAt,vehicleEntryPlan} from '../public/walk-state.js';
const v={id:'test-taxi',type:'taxi',x:0,z:0,heading:0,width:1.75,length:4.05,height:1.5,speed:0};
test('hinged door opens smoothly, actor transitions visibly, closes on complete',()=>{
 const exit=vehicleEntryPlan(v).exit,m=makeDoorMotion(v,exit,null,'exit');
 assert.equal(sampleDoorMotion(m,0).doorOpen,0);
 assert.equal(sampleDoorMotion(m,.35).doorOpen,.5);
 assert.equal(sampleDoorMotion(m,.7).doorOpen,1);
 const step=sampleDoorMotion(m,1.15);assert.equal(step.visible,true);assert.equal(step.doorOpen,1);
 assert.ok(step.position.x>m.threshold.x&&step.position.x<exit.x);
 const end=sampleDoorMotion(m,m.duration);assert.equal(end.doorOpen,0);assert.equal(end.done,true);assert.deepEqual({x:end.position.x,z:end.position.z},{x:exit.x,z:exit.z});
});
test('entry first follows verified door approach, then steps into threshold and hides before close',()=>{
 const exit=vehicleEntryPlan(v).exit,start={x:exit.x+.4,z:exit.z-.2},m=makeDoorMotion(v,exit,start,'enter');
 assert.equal(sampleDoorMotion(m,0).visible,true);
 assert.equal(sampleDoorMotion(m,m.approach/2).phase,'approaching');
 assert.equal(sampleDoorMotion(m,m.approach/2).doorOpen,0);
 assert.equal(sampleDoorMotion(m,m.approach+.9).doorOpen,1);
 assert.equal(sampleDoorMotion(m,m.duration-.2).visible,false);
 assert.equal(sampleDoorMotion(m,m.duration).done,true);
 assert.ok(Math.abs(sampleDoorMotion(m,m.duration).position.x-m.threshold.x)<1e-9);
});
test('door sweep checks actual outward arc, opposite side and obstacles; open-air has no invented door',()=>{
 assert.equal(doorSideAt(v,{x:2,z:0}),1);assert.equal(doorSideAt(v,{x:-2,z:0}),-1);
 assert.equal(doorSweepClear(v,1),true);
 assert.equal(doorSweepClear(v,1,[{x:1.55,z:.5,w:.5,d:.5}]),false);
 assert.equal(doorSweepClear(v,-1,[{x:1.55,z:.5,w:.5,d:.5}]),true);
 assert.equal(doorSweepClear(v,1,[],[{x:1.7,z:.6}]),false);
 for(const type of ['motorcycle','rickshaw','tempo']){assert.equal(hasHingedDoor(type),false);const d={...v,type};const m=makeDoorMotion(d,vehicleEntryPlan(d).exit,null,'exit');for(let t=0;t<=m.duration;t+=.1)assert.equal(sampleDoorMotion(m,t).doorOpen,0);}
});

test('motorcycle seat and separate rig never duplicate; mount/dismount interpolate toward seat and remain doorless',()=>{
 const bike={...v,type:'motorcycle',width:.78,length:2.2};const exit=vehicleEntryPlan(bike).exit;
 for(const kind of ['enter','exit','driver-exit']){const m=makeDoorMotion(bike,exit,kind==='enter'?{x:exit.x+.5,z:exit.z,heading:-Math.PI/2}:null,kind);assert.ok(m.bike);
 for(let t=0;t<=m.duration;t+=.02){const sample=sampleDoorMotion(m,t);assert.equal(sample.doorOpen,0);assert.notEqual(sample.visible,sample.occupied);assert.ok(Number.isFinite(sample.position.heading));assert.ok(sample.position.lift>=0&&sample.position.lift<=.201);}
 const middle=sampleDoorMotion(m,m.approach+m.opening+m.stepping*.5);assert.equal(middle.phase,kind==='enter'?'mounting':'dismounting');assert.ok(middle.position.lift>.15);
 const end=sampleDoorMotion(m,m.duration);assert.equal(end.done,true);assert.equal(end.occupied,kind==='enter');assert.ok(Math.abs(end.position.lift)<1e-8);}
});
