import test from 'node:test';
import assert from 'node:assert/strict';
import {createVehicleSimulation} from '../public/vehicle-physics.js';
import {driveViews,speedEffect} from '../public/driving-view.js';

async function drive(fn){
 const sim=await createVehicleSimulation();
 try{
  const run=(frames,input={},hz=60)=>{
   let s;
   for(let i=0;i<frames;i++)s=sim.step(1/hz,input);
   return s;
  };
  run(90);
  return fn(run);
 }finally{sim.dispose();}
}

test('steering and brakes ramp up over multiple 120 Hz steps and release',()=>drive(run=>{
 const tap=run(1,{steer:1,throttle:1},120);
 assert.equal(tap.frame.steps,1);
 assert.ok(tap.handling.steering>0 && tap.handling.steering<.02);
 const held=run(20,{steer:1,throttle:1});
 assert.ok(held.handling.steering>.25);
 assert.ok(held.engine.estimatedTorqueNm>tap.engine.estimatedTorqueNm*10);
 const braking=run(1,{brake:true},120);
 assert.ok(braking.handling.brakePressure>0 && braking.handling.brakePressure<.2);
 assert.equal(run(12,{brake:true},120).handling.brakePressure,1);
 assert.equal(run(10,{},120).handling.brakePressure,0);
}));

test('a fast hard turn breaks rear traction in either direction, then countersteering recovers',async()=>{
 for(const sign of [-1,1])for(const surface of ['dry','wet']){
  await drive(run=>{
   const entry=run(260,{throttle:1});
   assert.ok(entry.speedMps>16);
   const slide=run(45,{throttle:1,steer:sign,surface});
   // Front-driven: on a wet road the nose pushes wide under power first, so the tail steps out less.
   assert.ok(-sign*slide.handling.rearSlipRad>(surface==='wet'?.15:.22));
   assert.ok(slide.wheels.every(w=>w.contact));
   run(18,{steer:-sign,surface});
   const recovered=run(90,{surface});
   assert.ok(Math.abs(recovered.handling.rearSlipRad)<.025);
   assert.ok(recovered.forwardSpeedMps>2);
   assert.equal(recovered.damage.condition,100);
  });
 }
});

test('parking turns and gentle bends retain grip, wet roads slide sooner',async()=>{
 const turn=(frames,steer,surface)=>drive(run=>{
  run(frames,{throttle:1});
  return Math.abs(run(45,{steer,surface}).handling.rearSlipRad);
 });
 assert.ok(await turn(55,1,'dry')<.035);
 assert.ok(await turn(260,.3,'dry')<.035);
 assert.ok(await turn(150,1,'wet')>await turn(150,1,'dry')+.075);
});

test('drift and braking reproduce across 30, 60 and 120 fps',async()=>{
 const trajectory=hz=>drive(run=>{
  run(hz*5,{throttle:1},hz);
  const slide=run(hz*.8,{throttle:1,steer:1},hz);
  const stopped=run(hz*2,{brake:true},hz);
  return [slide.position,slide.handling,stopped.position,stopped.ticks];
 });
 const reference=await trajectory(120);
 for(const hz of [30,60])assert.deepEqual(await trajectory(hz),reference);
});

test('camera sequence and bounded speed effect',()=>{
 assert.deepEqual(driveViews,['Chase','Hood','Cockpit','Movie']);
 assert.equal(speedEffect(0),0);
 assert.equal(speedEffect(5),0);
 assert.ok(speedEffect(10)>0 && speedEffect(10)<speedEffect(20));
 assert.equal(speedEffect(60),1);
});
