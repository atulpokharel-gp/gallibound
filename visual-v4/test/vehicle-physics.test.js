import test from 'node:test';
import assert from 'node:assert/strict';
import {createVehicleSimulation} from '../public/vehicle-physics.js';
function run(s,n,input={},dt=1/60){for(let i=0;i<n;i++)s.step(dt,input);return s.getSnapshot();}
function close(a,b,eps=1e-5){assert.ok(Math.abs(a-b)<eps,String(a)+' != '+String(b));}
async function use(fn,opts={}){const s=await createVehicleSimulation(opts);try{await fn(s);}finally{s.dispose();}}
test('rigid chassis settles vertically on four independent raycast wheel contacts',async()=>use(s=>{
 const a=run(s,180); assert.ok(a.position.y>.7&&a.position.y<1.1);assert.ok(a.wheels.every(w=>w.contact));
 assert.ok(a.wheels.every(w=>Math.abs(w.position.y-.35)<.03&&w.suspensionLength>0&&w.suspensionLength<.42));
 assert.ok(a.speedMps<.02);const b=run(s,180);close(a.position.y,b.position.y,.001);
}));
test('engine force accelerates, brake impulse stops, reverse drives negative Z',async()=>use(s=>{
 run(s,180);const a=run(s,180,{throttle:1});assert.ok(a.position.z>20&&a.speedMps>10&&a.speedMps<16);
 assert.ok(a.wheels.every(w=>w.rotation>45));assert.ok(Math.abs(a.wheels[0].suspensionLength-a.wheels[2].suspensionLength)>.01);
 const b=run(s,120,{brake:true});assert.ok(b.speedMps<.05);assert.ok(b.position.z-a.position.z<10);
 const c=run(s,180,{throttle:-1});assert.ok(c.forwardSpeedMps<-5&&c.position.z<b.position.z-10);
}));
test('front wheel steering causes chassis rotation and lateral displacement',async()=>use(s=>{
 run(s,180);const a=run(s,180,{throttle:1,steer:.8});assert.ok(a.position.x>10);assert.ok(Math.abs(a.rotation.y)>.5);
 assert.ok(a.wheels[0].steering>0&&a.wheels[1].steering>0);assert.equal(a.wheels[2].steering,0);
 assert.ok(a.wheels.every(w=>w.contact));
}));
test('CCD chassis blocked by static wall under sustained engine force',async()=>use(s=>{
 run(s,180); const a=run(s,360,{throttle:1});assert.ok(a.position.z<14.1&&a.position.z>13.5);assert.ok(a.speedMps<.2);
},{obstacles:[{x:0,y:1,z:16,width:15,height:2,depth:.4}]}));
test('clamps elapsed time and protects simulation against invalid inputs; reset restores starting world',async()=>use(s=>{
 const initial=s.getSnapshot();run(s,1,{steer:Infinity,throttle:NaN},NaN);assert.equal(s.getSnapshot().ticks,0);
 const a=s.step(100,{throttle:Infinity,steer:NaN,brake:'true'});assert.equal(a.fixedHz,120);assert.equal(a.ticks,12);assert.ok(Number.isFinite(a.position.y));
 run(s,120,{throttle:1});const b=s.reset();assert.equal(b.ticks,0);close(initial.position.y,b.position.y);close(initial.position.z,b.position.z);
 assert.ok(b.speedMps<.01);
}));
test('same fixed-step input stream reproduces trajectories across 30/60 Hz client frame batching',async()=>{
 const a=await createVehicleSimulation(),b=await createVehicleSimulation();
 try{
  run(a,180);run(b,90,{},1/30);
  const x=run(a,120,{throttle:.7,steer:.2}); const y=run(b,60,{throttle:.7,steer:.2},1/30);
  assert.equal(x.ticks,y.ticks);for(const axis of ['x','y','z'])close(x.position[axis],y.position[axis]);
  close(x.speedMps,y.speedMps);for(const axis of ['x','y','z','w'])close(x.rotation[axis],y.rotation[axis]);
 }finally{a.dispose();b.dispose();}
});

test('modeled front-biased mass causes rear load transfer on acceleration and gear upshift',async()=>use(s=>{
 const a=run(s,180);const front=a.wheels[0].loadN+a.wheels[1].loadN,rear=a.wheels[2].loadN+a.wheels[3].loadN;
 assert.ok(front>rear);assert.ok(Math.abs(front+rear-1320*9.81)<100);
 assert.equal(a.chassis.massKg,1320);assert.ok(a.chassis.centerOfMassLocal.y<0);
 const b=run(s,180,{throttle:1});assert.ok(b.wheels[2].loadN+b.wheels[3].loadN>rear+1000);
 assert.ok(b.wheels[0].loadN+b.wheels[1].loadN<front-1000);
 assert.ok(b.engine.rpm>3500&&b.engine.rpm<=6500);
 const c=run(s,300,{throttle:1});assert.ok(c.engine.gear>=2&&c.engine.rpm<=6500&&c.speedMps>18);
}));
test('wet grip requires greater braking distance from identical simulated entry speed',async()=>{
 const a=await createVehicleSimulation(),b=await createVehicleSimulation();
 try{
  run(a,180);run(b,180);const startA=run(a,180,{throttle:1}),startB=run(b,180,{throttle:1});close(startA.speedMps,startB.speedMps);
  function stop(s,surface,z){let v=s.getSnapshot(),steps=0;while(v.speedMps>=.1&&steps<600){v=s.step(1/60,{brake:true,surface});steps++;}assert.ok(v.speedMps<.1);return {distance:v.position.z-z,steps};}
  const dry=stop(a,'dry',startA.position.z),wet=stop(b,'wet',startB.position.z);
  assert.ok(dry.distance>5&&dry.distance<11);assert.ok(wet.distance>dry.distance*1.4&&wet.steps>dry.steps);
  assert.equal(b.getSnapshot().surface,'wet');assert.equal(b.reset().surface,'dry');
 }finally{a.dispose();b.dispose();}
});
test('Ackermann inside wheel angle, cornering slip and no rollover in tested dry/wet turn',async()=>{
 const a=await createVehicleSimulation(),b=await createVehicleSimulation();
 try{
  // Both enter at the same speed: two driven wheels find far less to pull with on a wet road.
  for(const s of [a,b]){run(s,180);run(s,120,{throttle:1});}
  function turn(s,surface){let v=s.getSnapshot(),minUp=1;for(let i=0;i<180;i++){v=s.step(1/60,{throttle:1,steer:.8,surface});minUp=Math.min(minUp,1-2*(v.rotation.x**2+v.rotation.z**2));}
    assert.ok(minUp>.9);assert.ok(v.wheels[1].steering>v.wheels[0].steering);
    assert.ok(v.wheels.every(w=>Number.isFinite(w.slipAngleRad)&&Number.isFinite(w.rollingSlipEstimate)&&w.loadN>0));return v;}
  // Traction control keeps the wet car far slower through the same turn, so its slip is compared with none, not with the dry car's.
  const dry=turn(a,'dry'),wet=turn(b,'wet');assert.ok(Math.abs(wet.wheels[0].slipAngleRad)>.05&&Math.abs(dry.wheels[0].slipAngleRad)>.05);assert.ok(dry.speedMps>wet.speedMps+2);
 }finally{a.dispose();b.dispose();}
});
test('single-side raised curb produces suspension response and rear recovery without rollover',async()=>use(s=>{
 const start=run(s,180);let maxHeight=start.position.y, minUp=1, maxTravel=0, asymmetric=false, v=start;
 for(let j=0;j<300;j++){
   v=s.step(1/60,{throttle:.35});
   maxHeight=Math.max(maxHeight,v.position.y);minUp=Math.min(minUp,1-2*(v.rotation.x**2+v.rotation.z**2));
   maxTravel=Math.max(maxTravel,Math.abs(v.wheels[0].suspensionLength-v.wheels[1].suspensionLength));
   if(Math.abs(v.wheels[0].loadN-v.wheels[1].loadN)>1000)asymmetric=true;
 }
 assert.ok(v.position.z>10&&minUp>.8);assert.ok(maxHeight>start.position.y+.01&&maxTravel>.03&&asymmetric);assert.ok(v.wheels.every(w=>w.contact));
},{obstacles:[{x:.91,y:.06,z:6,width:.9,height:.12,depth:2}]}));

test('three vehicle presets have distinct mass and durability; major actual frontal impact stops modeled engine',async()=>{
 const results=[];
 for(const preset of ['sedan','suv','van'])await use(s=>{
   const healthy=run(s,180);assert.equal(healthy.preset,preset);
   assert.ok(Object.values(healthy.damage.parts).every(p=>p===100));assert.equal(Object.keys(healthy.damage.parts).length,25);
   let hit=null;
   for(let j=0;j<720;j++){const v=s.step(1/60,{throttle:1});if(v.damage.impactCount){hit=v;break;}}
   assert.ok(hit);assert.equal(hit.damage.lastImpact.zone,'front');assert.ok(hit.damage.lastImpact.impulseNs>1000&&hit.damage.lastImpact.speedLoss>15);
   assert.equal(hit.damage.breakdown,true);assert.equal(hit.damage.smoke,true);
   assert.equal(hit.engine.estimatedTorqueNm,0);assert.equal(hit.engine.rpm,0);
   assert.ok(hit.damage.parts.engine<15&&hit.damage.parts.radiator<=12);
   assert.ok(hit.damage.parts.rearBumper===100&&hit.damage.parts.wheelRL===100);
   assert.ok(Object.values(hit.damage.parts).every(p=>p>=0&&p<=100));
   const later=run(s,300,{throttle:1});assert.equal(later.damage.impactCount,1);assert.equal(later.engine.estimatedTorqueNm,0);
   assert.ok(later.speedMps<1);
   const stopped=run(s,90,{brake:true});assert.ok(stopped.speedMps<.1);assert.equal(stopped.engine.estimatedTorqueNm,0);assert.equal(stopped.damage.impactCount,1);
   const repaired=s.repair();assert.deepEqual(repaired.position,stopped.position);assert.equal(repaired.damage.breakdown,false);
   assert.equal(repaired.damage.condition,100);assert.equal(repaired.damage.impactCount,0);
   assert.ok(run(s,60,{throttle:-1}).engine.estimatedTorqueNm>0);
   const reset=s.reset();assert.equal(reset.damage.condition,100);assert.equal(reset.damage.impactCount,0);
   results.push({mass:healthy.chassis.massKg,severity:hit.damage.lastImpact.severity});
 },{preset,obstacles:[{x:0,y:1,z:65,width:20,height:2,depth:.5}]});
 assert.equal(new Set(results.map(x=>x.mass)).size,3);assert.equal(new Set(results.map(x=>x.severity)).size,3);
});
test('gentle collision is cosmetic, resting wall contact does not chip by the tick, new impact accumulates',async()=>use(s=>{
 run(s,180);const a=run(s,480,{throttle:.1});assert.equal(a.damage.impactCount,1);
 assert.ok(a.damage.parts.frontBumper<100&&a.damage.parts.hood<100);assert.equal(a.damage.parts.engine,100);
 assert.equal(a.damage.parts.chassis,100);assert.equal(a.damage.breakdown,false);
 const b=run(s,120,{throttle:.1});assert.equal(b.damage.impactCount,1);assert.equal(b.damage.condition,a.damage.condition);
 const back=run(s,180,{throttle:-.3});assert.ok(back.position.z<0);
 const c=run(s,600,{throttle:.1});assert.equal(c.damage.impactCount,2);assert.ok(c.damage.parts.frontBumper<a.damage.parts.frontBumper);
},{obstacles:[{x:0,y:1,z:6,width:20,height:2,depth:.5}]}));
test('rear and right-body impacts use direction-specific durability, not front engine by default',async()=>{
 await use(s=>{run(s,180);const v=run(s,360,{throttle:-1});assert.equal(v.damage.lastImpact.zone,'rear');assert.ok(v.damage.parts.rearBumper<100&&v.damage.parts.transmission<100);assert.equal(v.damage.parts.frontBumper,100);assert.equal(v.damage.parts.engine,100);},{obstacles:[{x:0,y:1,z:-12,width:20,height:2,depth:.5}]});
 await use(s=>{run(s,180);run(s,120,{throttle:1});const v=run(s,180,{throttle:1,steer:.55});assert.ok(v.damage.events.some(e=>e.zone==='right'));assert.ok(v.damage.parts.rightBody<100);assert.equal(v.damage.parts.leftBody,100);},{obstacles:[{x:3,y:1,z:20,width:.5,height:2,depth:100}]});
});
test('raised right-side curb applies wheel/tyre/suspension damage to contacted wheels only',async()=>use(s=>{
 run(s,180);const v=run(s,360,{throttle:1});
 assert.ok(v.damage.events.some(e=>e.zone==='wheelFR')&&v.damage.events.some(e=>e.zone==='wheelRR'));
 assert.ok(v.damage.parts.suspensionFR<100&&v.damage.parts.tyreRR<100&&v.damage.parts.wheelFR<100);
 assert.equal(v.damage.parts.suspensionFL,100);assert.equal(v.damage.parts.wheelRL,100);
 assert.ok(v.wheels.every(w=>w.contact));assert.equal(v.damage.breakdown,false);
},{obstacles:[{x:.91,y:.06,z:12,width:.9,height:.12,depth:2}]}));
test('damage history deterministic across client render rates; input cannot inject health or repair',async()=>{
 await assert.rejects(createVehicleSimulation({preset:'arbitrary'}),/unknown vehicle preset/);
 const settings={obstacles:[{x:0,y:1,z:16,width:15,height:2,depth:.4}]};
 const a=await createVehicleSimulation(settings),b=await createVehicleSimulation(settings);
 try{run(a,180);run(b,90,{},1/30);const v1=run(a,360,{throttle:1,damage:{condition:100},repair:true}),v2=run(b,180,{throttle:1},1/30);assert.deepEqual(v1.damage,v2.damage);
  assert.ok(v1.damage.condition<100);const copy=a.getSnapshot();copy.damage.parts.engine=100;assert.equal(a.getSnapshot().damage.parts.engine,v1.damage.parts.engine);
 }finally{a.dispose();b.dispose();}
});

test('four added fictional vehicles have declared unique dimensions, hardware and game handling',async()=>{
 const expected={
  'ev-sedan':[1.86,4.65,1.48,1860,.34,2.88],
  'ev-suv':[1.98,4.8,1.75,2320,.36,2.96],
  sports:[1.94,4.4,1.26,1450,.32,2.62],
  luxury:[1.96,4.95,1.53,2010,.35,3.04]
 };
 const results=[];
 for(const [preset,[w,l,h,m,r,wb]] of Object.entries(expected))await use(s=>{
   const start=run(s,180),d=start.dimensions;
   assert.equal(d.width,w);assert.equal(d.length,l);assert.equal(d.height,h);assert.equal(d.wheelRadius,r);close(d.wheelbase,wb);
   assert.equal(start.chassis.massKg,m);assert.ok(start.wheels.every(x=>x.contact));assert.equal(start.wheels.length,4);
   assert.ok(Math.abs(start.position.y-d.restY)<.01,preset+' settled height');
   const accelerated=run(s,180,{throttle:1});assert.ok(accelerated.speedMps>10);
   const turned=run(s,100,{throttle:.35,steer:.6});assert.ok(Math.abs(turned.rotation.y)>.08&&Math.abs(turned.position.x)>1);
   const stopped=run(s,180,{brake:true});assert.ok(stopped.speedMps<.15);assert.equal(stopped.damage.condition,100);
   results.push({preset,speed:accelerated.speedMps,steering:turned.wheels[0].steering,mass:m});
 },{preset});
 const by=Object.fromEntries(results.map(r=>[r.preset,r]));
 assert.ok(by.sports.speed>by.luxury.speed&&by.luxury.speed>by['ev-sedan'].speed&&by['ev-sedan'].speed>by['ev-suv'].speed);
 assert.equal(new Set(results.map(r=>Math.round(r.steering*1000))).size,4);
});
test('EVs use fixed forward/reverse ratio, immediate simulated motor torque, zero rest RPM and regenerative lift-off',async()=>{
 for(const preset of ['ev-sedan','ev-suv'])await use(s=>{
  const start=run(s,180);assert.equal(start.engine.powertrain,'electric');assert.equal(start.engine.singleSpeed,true);assert.ok(start.engine.rpm<.1);
  const first=run(s,2,{throttle:1});assert.ok(first.engine.estimatedTorqueNm>100,preset+' torque available on launch');
  let maxRPM=0;
  for(let i=0;i<600;i++){
    const a=s.step(1/60,{throttle:1});assert.equal(a.engine.gear,1,preset+' no false upshift');assert.equal(a.engine.regenActive,false);
    assert.ok(a.engine.rpm>=0&&a.engine.rpm<=12000);maxRPM=Math.max(maxRPM,a.engine.rpm);
  }
  assert.ok(maxRPM>3000);
  const moving=s.getSnapshot(),coast=run(s,30,{});assert.ok(coast.speedMps<moving.speedMps);assert.equal(coast.engine.regenActive,true);assert.equal(coast.engine.estimatedTorqueNm,0);
  const stopped=run(s,300,{brake:true});assert.ok(stopped.speedMps<.15);assert.equal(stopped.engine.regenActive,false);
  const reverse=run(s,180,{throttle:-1});assert.equal(reverse.engine.gear,-1);assert.ok(reverse.forwardSpeedMps<-3);assert.equal(reverse.engine.powertrain,'electric');
  const reset=s.reset();assert.equal(reset.engine.rpm,0);assert.equal(reset.engine.gear,1);assert.equal(reset.engine.regenActive,false);
 },{preset,groundSize:1600,spawn:{z:-700}});
 await use(s=>{const x=run(s,180);assert.equal(x.engine.powertrain,'combustion');assert.equal(x.engine.singleSpeed,false);assert.equal(x.engine.rpm,850);assert.equal(x.engine.regenActive,false);},{preset:'sedan'});
});


// Motorcycle dynamics are fictional and balance-assisted, separate from actual vehicle calibration.
test('motorcycle has actual right/left chassis lean, two rolling contacts, front steer and upright recovery',async()=>{
 for(const direction of [-1,1])await use(s=>{
   const start=run(s,180);
   assert.equal(start.wheels.length,2);assert.deepEqual(start.wheels.map(w=>w.corner),['FL','RL']);
   assert.equal(start.motorcycle.balanceAssist,true);assert.equal(start.motorcycle.rearDrive,true);
   assert.ok(Math.abs(start.motorcycle.leanAngleRad)<.01);
   const driven=run(s,180,{throttle:1});assert.ok(driven.speedMps>7);
   assert.ok(driven.wheels.every(w=>w.rotation>10&&w.contact));
   assert.ok(Math.abs(driven.wheels[0].wheelForwardImpulseNs)<1);
   assert.ok(driven.wheels[1].wheelForwardImpulseNs>5);
   let largestLean=0,largestTarget=0,minContacts=2,sawFrontSteer=false;
   for(let i=0;i<180;i++){
     const v=s.step(1/60,{throttle:.6,steer:direction*.9});
     largestLean=Math.max(largestLean,v.motorcycle.leanAngleRad*direction);
     largestTarget=Math.max(largestTarget,v.motorcycle.targetLeanRad*direction);
     minContacts=Math.min(minContacts,v.wheels.filter(w=>w.contact).length);
     sawFrontSteer ||= v.wheels[0].steering*direction>.08;
     assert.equal(v.wheels[1].steering,0);
     assert.ok(Math.abs(v.motorcycle.leanAngleRad)<.8);
   }
   const turned=s.getSnapshot(),pose=s.getRenderPoses().current;
   assert.ok(largestLean>.15&&largestLean<.7);
   assert.ok(largestTarget>.2&&largestTarget<.6);
   assert.ok(sawFrontSteer);assert.equal(minContacts,2);
   assert.ok(turned.position.x*direction>3);
   assert.ok(Math.abs(turned.rotation.x)+Math.abs(turned.rotation.z)>.03,'lean is in the actual chassis quaternion');
   close(pose.leanAngleRad,turned.motorcycle.leanAngleRad);close(pose.rotation.z,turned.rotation.z);
   const recovered=run(s,120,{throttle:.3});assert.ok(Math.abs(recovered.motorcycle.leanAngleRad)<.025);
   const stopped=run(s,300,{brake:true});assert.ok(stopped.speedMps<.02&&Math.abs(stopped.motorcycle.leanAngleRad)<.02);
   assert.equal(stopped.damage.condition,100);assert.ok(stopped.wheels.every(w=>w.contact));
 },{preset:'motorcycle'});
});
test('motorcycle slow-speed assist, wet-road lean cap and actual front-biased brake impulse',async()=>{
 const dry=await createVehicleSimulation({preset:'motorcycle'}),wet=await createVehicleSimulation({preset:'motorcycle'});
 try{
  for(const s of [dry,wet]){
   const a=run(s,180);assert.ok(Math.abs(a.motorcycle.leanAngleRad)<.01);
   const hold=run(s,120,{steer:1});assert.ok(hold.speedMps<.05&&Math.abs(hold.motorcycle.targetLeanRad)<.01);
   run(s,180,{throttle:1});
  }
  const entry=dry.getSnapshot();
  const braking=dry.step(1/60,{brake:true});
  assert.ok(braking.wheels[0].wheelForwardImpulseNs<0&&braking.wheels[1].wheelForwardImpulseNs<0);
  assert.ok(Math.abs(braking.wheels[0].wheelForwardImpulseNs)>Math.abs(braking.wheels[1].wheelForwardImpulseNs));
  let a=braking,b=wet.getSnapshot(),dryDist=0,wetDist=0;
  for(let i=0;i<420&&a.speedMps>.1;i++)a=dry.step(1/60,{brake:true,surface:'dry'});
  for(let i=0;i<420&&b.speedMps>.1;i++)b=wet.step(1/60,{brake:true,surface:'wet'});
  dryDist=a.position.z-entry.position.z;wetDist=b.position.z-entry.position.z;
  assert.ok(a.speedMps<.1&&b.speedMps<.1);assert.ok(wetDist>dryDist*1.2);
  dry.reset();wet.reset();
  run(dry,180);run(wet,180);
  run(dry,180,{throttle:1,surface:'dry'});run(wet,180,{throttle:1,surface:'wet'});
  let dryLean=0,wetLean=0,wetTarget=0;
  for(let i=0;i<180;i++){
   const d=dry.step(1/60,{throttle:.6,steer:.9,surface:'dry'}),w=wet.step(1/60,{throttle:.6,steer:.9,surface:'wet'});
   dryLean=Math.max(dryLean,Math.abs(d.motorcycle.leanAngleRad));wetLean=Math.max(wetLean,Math.abs(w.motorcycle.leanAngleRad));
   wetTarget=Math.max(wetTarget,Math.abs(w.motorcycle.targetLeanRad));
   assert.ok(w.wheels.every(x=>x.contact));
  }
  assert.ok(dryLean>wetLean&&wetLean>.08);assert.ok(wetTarget<=.400001);
  dry.reset();run(dry,180);const reverse=run(dry,360,{throttle:-1});
  assert.ok(reverse.forwardSpeedMps<-1&&reverse.speedMps<3.5,'reverse walking-speed assist');
 }finally{dry.dispose();wet.dispose();}
});
test('motorcycle high-energy frontal crash damages actual front assembly, not nonexistent ghost wheels',async()=>use(s=>{
 run(s,180);
 let hit=null;
 for(let i=0;i<700;i++){const a=s.step(1/60,{throttle:1});if(a.damage.impactCount){hit=a;break;}}
 assert.ok(hit&&hit.damage.lastImpact.zone==='front');
 assert.ok(hit.damage.parts.frontBumper<100&&hit.damage.parts.wheelFL<100);
 assert.equal(hit.damage.parts.wheelFR,100);assert.equal(hit.damage.parts.tyreFR,100);assert.equal(hit.damage.parts.suspensionFR,100);
 assert.equal(hit.damage.parts.wheelRR,100);assert.equal(hit.damage.parts.tyreRR,100);assert.equal(hit.damage.parts.suspensionRR,100);
 assert.ok(Object.keys(hit.damage.lastImpact.parts).every(k=>!/(?:wheel|tyre|suspension)(?:FR|RR)$/.test(k)));
},{preset:'motorcycle',obstacles:[{x:0,y:1,z:42,width:20,height:2,depth:.5}]}));

