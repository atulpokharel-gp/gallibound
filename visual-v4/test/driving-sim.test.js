// The driving model as a driver meets it: each behaviour driven in the real 120 Hz simulation.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createVehicleSimulation,VEHICLE_PRESETS} from '../public/vehicle-physics.js';
import {DRIVETRAINS,topSpeed,gearTop} from '../public/powertrain.js';
import {wheelLoads,planeOnset} from '../public/tyre-model.js';
import {skidStrength} from '../public/road-relief.js';

const run=(s,n,input={},each=null)=>{let v;for(let i=0;i<n;i++){v=s.step(1/60,input);each?.(v);}return v;};
async function use(options,fn){const s=await createVehicleSimulation(options);try{run(s,150);return await fn(s);}finally{s.dispose();}}
const flat={height:()=>0,grip:()=>1};
// Brake from a speed and return the distance. Reaches it on the dry so every case starts alike.
const stopFrom=(s,speed,input)=>{let v=s.getSnapshot(),n=0;while(v.speedMps<speed&&n++<3000)v=s.step(1/60,{throttle:1});const z=v.position.z;n=0;while(v.speedMps>.1&&n++<3000)v=s.step(1/60,{brake:true,...input});return {distance:v.position.z-z,frames:n};};

test('the physics still steps at 120 Hz',async()=>use({},s=>{
 const a=s.step(1/60,{});assert.equal(a.fixedHz,120);assert.equal(a.frame.steps,2);
 const t=a.ticks;assert.equal(run(s,60).ticks-t,120);
}));

test('ABS keeps the wheels turning and stops shorter; without it they lock and the tyres mark the road',async()=>{
 const aided=await use({},s=>{let locked=false,abs=false;const r=stopFrom(s,20,{});return r;});
 const seen=await use({},s=>{
  let v=s.getSnapshot();while(v.speedMps<20)v=s.step(1/60,{throttle:1});
  let abs=false,worst=0;run(s,30,{brake:true},x=>{abs||=x.handling.abs;for(const w of x.wheels)worst=Math.min(worst,w.rollingSlipEstimate);});
  return {abs,worst};
 });
 assert.equal(seen.abs,true);assert.ok(seen.worst>-.13,'slip held at the peak: '+seen.worst);
 const locked=await use({},s=>{
  let v=s.getSnapshot();while(v.speedMps<20)v=s.step(1/60,{throttle:1});const z=v.position.z;
  let lock=false,abs=false,mark=0;
  run(s,70,{brake:true,abs:false},x=>{abs||=x.handling.abs;if(x.speedMps>6&&x.wheels.every(w=>w.locked&&w.spinRadS===0&&w.rollingSlipEstimate===-1))lock=true;mark=Math.max(mark,skidStrength(x.wheels[0],x.speedMps,0));});
  let n=0;while(v.speedMps>.1&&n++<3000)v=s.step(1/60,{brake:true,abs:false});
  assert.equal(v.handling.aids.abs,false);
  return {lock,abs,mark,distance:v.position.z-z};
 });
 assert.equal(locked.lock,true);assert.equal(locked.abs,false);
 assert.ok(locked.mark>.9,'a locked tyre marks the road by its own slip, brake input aside');
 assert.ok(locked.distance>aided.distance*1.08,locked.distance+' vs '+aided.distance);
});

test('traction control holds wheelspin on a wet launch; without it the driven wheels spin, rev the engine and mark',async()=>{
 const launch=tc=>use({},s=>{
  let spin=0,flag=false,mark=0,rpm=0;
  const v=run(s,120,{throttle:1,surface:'wet',tc},x=>{spin=Math.max(spin,x.wheels[0].rollingSlipEstimate);flag||=x.handling.tc;rpm=Math.max(rpm,x.engine.rpm);
   if(x.speedMps>2.5)mark=Math.max(mark,skidStrength(x.wheels[0],x.speedMps,0));assert.ok(Math.abs(x.wheels[2].rollingSlipEstimate)<.02,'the undriven rears only roll');});
  return {spin,flag,mark,rpm,distance:v.position.z,speed:v.speedMps};
 });
 const on=await launch(true),off=await launch(false);
 assert.equal(on.flag,true);assert.ok(on.spin<.15);assert.equal(on.mark,0);
 assert.equal(off.flag,false);assert.ok(off.spin>1,'wheelspin: '+off.spin);assert.ok(off.mark>.9);
 assert.ok(off.rpm>on.rpm+1500,'the engine follows the spinning wheels');
 assert.ok(on.distance>off.distance,'and the car with it on gets away faster');
 assert.ok(off.speed>2,'it still pulls away');
});

test('the handbrake locks the rear wheels only, slides the tail and holds the car at rest',async()=>{
 const turn=handbrake=>use({},s=>{
  let v=s.getSnapshot();while(v.speedMps<14)v=s.step(1/60,{throttle:1});
  let slip=0,rearLocked=false,frontLocked=false;
  run(s,50,{steer:.7,handbrake},x=>{slip=Math.max(slip,Math.abs(x.handling.rearSlipRad));rearLocked||=x.wheels[2].locked&&x.wheels[3].locked;frontLocked||=x.wheels[0].locked||x.wheels[1].locked;
   assert.ok(1-2*(x.rotation.x**2+x.rotation.z**2)>.9,'stays upright');});
  return {slip,rearLocked,frontLocked,on:s.getSnapshot().handling.handbrake};
 });
 const plain=await turn(false),pulled=await turn(true);
 assert.equal(pulled.rearLocked,true);assert.equal(pulled.frontLocked,false);assert.equal(pulled.on,true);assert.equal(plain.rearLocked,false);
 assert.ok(pulled.slip>plain.slip+.15,pulled.slip+' vs '+plain.slip);
 // At rest it holds against a little throttle through the driven front wheels.
 await use({preset:'van'},s=>{const v=run(s,120,{throttle:.25,handbrake:true});assert.ok(v.speedMps<.05,'rear-driven van held: '+v.speedMps);});
});

// A straight ramp rising to the north: the height, the triangle mesh and the pose on it.
function ramp(grade){
 const half=120,h=(x,z)=>grade*z,a=Math.atan(grade);
 return {half,min:-grade*half,max:grade*half,height:h,
  vertices:new Float32Array([-half,h(0,-half),-half,half,h(0,-half),-half,half,h(0,half),half,-half,h(0,half),half]),indices:new Uint32Array([0,2,1,0,3,2]),
  rotation:(x,z,heading)=>{const cy=Math.cos(heading/2),sy=Math.sin(heading/2),cx=Math.cos(-a/2),sx=Math.sin(-a/2)*Math.cos(heading);return {x:cy*sx,y:sy*cx,z:-sy*sx,w:cy*cx};}};
}
test('hill hold: the car does not roll back on a slope, standing or pulling away',async()=>{
 for(const preset of ['sedan','rickshaw','bus'])await use({preset,terrain:ramp(.14),ground:flat},s=>{
  const start=s.getSnapshot();assert.ok(start.wheels.every(w=>w.contact),preset);
  const stood=run(s,240);assert.ok(Math.abs(stood.position.z-start.position.z)<.03,preset+' crept '+(stood.position.z-start.position.z));
  assert.equal(stood.handling.hold,true);
  let back=0;const up=run(s,240,{throttle:1},x=>{back=Math.min(back,x.position.z-stood.position.z);});
  assert.ok(back>-.04,preset+' rolled back '+back);assert.ok(up.position.z>stood.position.z+3,preset+' climbs');assert.equal(up.handling.hold,false);
  // And facing down it, in reverse.
  const again=run(s,200,{brake:true}),rest=run(s,120);assert.ok(Math.abs(rest.position.z-again.position.z)<.03);
 });
});

test('weight transfer reaches the tyres: braking loads the front pair as the sums say',async()=>use({},s=>{
 const rest=s.getSnapshot(),spec=VEHICLE_PRESETS.sedan;
 let v=rest;while(v.speedMps<22)v=s.step(1/60,{throttle:1});
 const before=v;v=run(s,24,{brake:true});
 const decel=(before.speedMps-v.speedMps)/(24/60)*1.25; // the pedal takes a few ticks to come on
 const front=v.wheels[0].loadN+v.wheels[1].loadN,rear=v.wheels[2].loadN+v.wheels[3].loadN,front0=rest.wheels[0].loadN+rest.wheels[1].loadN;
 const sums=wheelLoads({mass:spec.massKg,height:.55,wheelbase:spec.dimensions.wheelbase,track:2*spec.halfTrack,frontShare:front0/(spec.massKg*9.81),ax:-decel});
 assert.ok(front>front0+2500&&rear<rest.wheels[2].loadN+rest.wheels[3].loadN-2500);
 assert.ok(Math.abs(front-(sums[0]+sums[1]))<.25*front,front+' vs '+(sums[0]+sums[1]));
 // More load, more retarding force from that pair.
 assert.ok(v.wheels[0].wheelForwardImpulseNs<v.wheels[2].wheelForwardImpulseNs*1.5&&v.wheels[0].wheelForwardImpulseNs<0);
}));

test('standing water: fine below the aquaplaning speed, very little grip above it; dirt and paving stop longer',async()=>{
 const water={...flat,water:()=>.03},opts=g=>({ground:g,groundSize:1200,spawn:{z:-500}});
 assert.ok(planeOnset(.03)>10&&planeOnset(.03)*1.3<24);
 const slowDry=await use(opts(flat),s=>stopFrom(s,10,{}).distance),slowWater=await use(opts(water),s=>stopFrom(s,10,{}).distance);
 assert.ok(Math.abs(slowWater-slowDry)<.6,'below the onset the water costs nothing more: '+slowWater+' '+slowDry);
 const fastDry=await use(opts(flat),s=>stopFrom(s,24,{}).distance),fastWater=await use(opts(water),s=>stopFrom(s,24,{}).distance);
 assert.ok(fastWater>fastDry*1.5,'aquaplaning: '+fastWater+' vs '+fastDry);
 const on=kind=>use(opts({...flat,surface:()=>kind}),s=>{const d=stopFrom(s,14,{}).distance;assert.ok(s.getSnapshot().wheels.every(w=>w.surface===kind));return d;});
 const asphalt=await on('asphalt'),paving=await on('paving'),dirt=await on('dirt');
 assert.ok(paving>asphalt*1.05&&dirt>paving*1.15,[asphalt,paving,dirt].join(' '));
});

test('fuel drains with the work done, an empty tank stops the engine, and a refill brings it back',async()=>{
 await use({},s=>{
  const full=s.getSnapshot().engine.fuel;assert.equal(full.unit,'L');assert.equal(full.capacity,DRIVETRAINS.sedan.tank);
  assert.ok(Math.abs(full.level-DRIVETRAINS.sedan.start)<.001);
  const idle=run(s,300).engine.fuel.amount,idled=full.amount-idle;
  const worked=idle-run(s,300,{throttle:1}).engine.fuel.amount;
  assert.ok(idled>0&&worked>idled*8,'five seconds flat out against five at idle: '+worked+' '+idled);
 });
 await use({fuel:.0004},s=>{
  let v=s.getSnapshot(),n=0;while(!v.engine.fuel.empty&&n++<2400)v=s.step(1/60,{throttle:1});
  assert.equal(v.engine.fuel.empty,true);assert.ok(v.speedMps>3,'it ran until the tank was dry');
  v=run(s,20,{throttle:1});assert.equal(v.engine.estimatedTorqueNm,0);assert.equal(v.engine.rpm,0);assert.equal(v.damage.breakdown,false);
  const coasting=run(s,240,{throttle:1});assert.ok(coasting.speedMps<v.speedMps);
  const state=s.exportVehicleState();assert.equal(state.fuel,0);
  const filled=s.refuel(10);assert.equal(filled.engine.fuel.amount,10);
  assert.ok(run(s,30,{throttle:1}).engine.estimatedTorqueNm>50);
  assert.equal(s.refuel().engine.fuel.level,1);
 });
 // The tank travels with a parked car.
 await use({restore:{preset:'sedan',position:{x:0,y:.9,z:0},rotation:{x:0,y:0,z:0,w:1},fuel:7.5}},s=>assert.ok(Math.abs(s.getSnapshot().engine.fuel.amount-7.5)<.01));
 await use({preset:'ev-sedan'},s=>{
  const f=s.getSnapshot().engine.fuel;assert.equal(f.unit,'kWh');
  const fast=run(s,240,{throttle:1}).engine.fuel.amount;assert.ok(fast<f.amount);
  const a=run(s,1,{}).engine.fuel.amount,b=run(s,60,{}).engine.fuel.amount;assert.ok(b>a,'lifting off at speed puts charge back');
 });
});

const damaged=(parts)=>({restore:{preset:'sedan',position:{x:0,y:.9,z:0},rotation:{x:0,y:0,z:0,w:1},damage:{parts}}});
test('damage shows in the handling: a bent wheel pulls to its side and a hurt engine is down on power',async()=>{
 const drift=options=>use(options,s=>{run(s,150,{throttle:1});return run(s,240,{}).position.x;});
 const straight=await drift({}),left=await drift(damaged({wheelFL:25})),right=await drift(damaged({wheelFR:25}));
 assert.ok(Math.abs(straight)<.05,'a sound car runs straight: '+straight);
 assert.ok(left<-.5,'front left damaged, pulls left: '+left);assert.ok(right>.5,'front right damaged, pulls right: '+right);
 const pace=options=>use(options,s=>run(s,180,{throttle:1}).speedMps);
 const sound=await pace({}),hurt=await pace(damaged({engine:45}));
 assert.ok(hurt<sound*.75&&hurt>2,hurt+' vs '+sound);
});

test('manual mode holds the gear to the limiter and changes only when asked',async()=>use({},s=>{
 const d=DRIVETRAINS.sedan,r=VEHICLE_PRESETS.sedan.dimensions.wheelRadius;
 let top=0;const held=run(s,420,{throttle:1,manual:true},x=>{top=Math.max(top,x.engine.rpm);assert.equal(x.engine.gear,1);});
 assert.equal(held.engine.manual,true);assert.ok(top>d.redline-250&&top<=d.redline);
 assert.ok(Math.abs(held.speedMps-gearTop(d,1,r))<1.2,'first gear runs out at '+gearTop(d,1,r)+', car at '+held.speedMps);
 s.step(1/60,{throttle:1,manual:true,shift:1});
 const second=run(s,30,{throttle:1,manual:true});assert.equal(second.engine.gear,2);
 s.step(1/60,{throttle:1,manual:true,shift:-1});
 assert.equal(run(s,30,{throttle:1,manual:true}).engine.gear,2,'a change down that would over-rev is refused');
 // Lugging in a high gear does not stall.
 for(let i=0;i<3;i++){s.step(1/60,{manual:true,shift:1});run(s,12,{manual:true});}
 const slow=run(s,400,{brake:true,manual:true});assert.equal(slow.engine.gear,5);assert.ok(slow.speedMps<.05);
 const off=run(s,240,{throttle:1,manual:true});assert.equal(off.engine.gear,5);assert.ok(off.speedMps>2&&off.engine.rpm>=d.idle);
 const auto=run(s,120,{manual:false});assert.equal(auto.engine.manual,false);assert.ok(auto.engine.gear<5);
}));

test('each type tops out where its drivetrain says, and coasting in gear slows more than drag alone',async()=>{
 for(const preset of ['rickshaw','tempo']){
  const d=DRIVETRAINS[preset],p=VEHICLE_PRESETS[preset],expected=topSpeed(d,{mass:p.massKg,radius:p.dimensions.wheelRadius}).speed;
  await use({preset,groundSize:2000,spawn:{z:-990}},s=>{
   let best=0;run(s,3600,{throttle:1},x=>{best=Math.max(best,x.speedMps);});
   assert.ok(Math.abs(best-expected)<expected*.06,preset+' '+best+' vs '+expected);
  });
 }
 await use({},s=>{
  let v=s.getSnapshot();while(v.speedMps<20)v=s.step(1/60,{throttle:1});
  const a=v.speedMps,b=run(s,120,{}).speedMps;
  const dragOnly=(.5*1.2*DRIVETRAINS.sedan.cdA*20*20+DRIVETRAINS.sedan.crr*1320*9.81)/1320*2;
  assert.ok(a-b>dragOnly*1.3&&a-b<6,'two seconds off the throttle lost '+(a-b)+' m/s; drag alone '+dragOnly);
 });
});

test('the distinct types keep their order: what pulls hardest, stops shortest and carries most speed',async()=>{
 const to40=preset=>use({preset,groundSize:1200,spawn:{z:-500}},s=>{let v=s.getSnapshot(),n=0;while(v.speedMps<40/3.6&&n++<4000)v=s.step(1/60,{throttle:1});return n/60;});
 const t={};for(const preset of ['sports','sedan','hatchback','van','bus','motorcycle','rickshaw'])t[preset]=await to40(preset);
 assert.ok(t.sports<t.sedan&&t.sedan<t.hatchback&&t.hatchback<t.van&&t.van<t.bus&&t.bus<t.rickshaw,JSON.stringify(t));
 const layout=p=>DRIVETRAINS[p].layout;
 assert.equal(layout('sedan'),'fwd');assert.equal(layout('van'),'rwd');assert.equal(layout('suv'),'awd');
 // The driven wheels are the ones that push.
 for(const [preset,driven] of [['sedan',[0,1]],['van',[2,3]],['tempo',[1,2]],['motorcycle',[1]]])await use({preset},s=>{
  const v=run(s,40,{throttle:.6});
  v.wheels.forEach((w,i)=>assert.equal(w.wheelForwardImpulseNs>1,driven.includes(i),preset+' wheel '+i+' '+w.wheelForwardImpulseNs));
 });
});

test('walking pace is calm: full lock and full throttle from rest never spins the car',async()=>{
 for(const preset of Object.keys(VEHICLE_PRESETS))for(const surface of ['dry','wet'])await use({preset},s=>{
  let worst=0,yawRate=0,last=null;
  run(s,150,{throttle:1,steer:1,surface},x=>{if(x.speedMps<6)worst=Math.max(worst,Math.abs(x.handling.rearSlipRad));});
  assert.ok(worst<.06,preset+' '+surface+' rear slip '+worst);
  const v=run(s,120,{brake:true,surface});assert.ok(v.speedMps<.3,preset+' stops');assert.ok(v.engine.rpm>=v.engine.idle,'no stall');
 });
});
